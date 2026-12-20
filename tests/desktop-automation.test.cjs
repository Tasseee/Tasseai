const test = require('node:test');
const assert = require('node:assert/strict');

const {
  validateDesktopAutomationRequest,
  requiresExplicitDesktopApproval,
  desktopClickPattern,
  selectPcActionHandler,
  executeDesktopAutomation,
  executeApprovedCommand,
} = require('../electron/services.cjs');

test('desktop automation only accepts a small set of explicit, addressable actions', () => {
  assert.deepEqual(validateDesktopAutomationRequest('list_windows'), { operation: 'list_windows' });
  assert.deepEqual(
    validateDesktopAutomationRequest('inspect_window', { process_id: 123, window_title: 'Chrome' }),
    { operation: 'inspect_window', process_id: 123, window_title: 'Chrome' },
  );
  assert.throws(() => validateDesktopAutomationRequest('inspect_window', { process_id: 123 }), /exakten Fenstertitel/i);
  assert.throws(() => validateDesktopAutomationRequest('click', {
    process_id: 123, window_title: 'Chrome', element_name: 'Open', control_type: 'Text',
  }), /nicht automatisch betätigt/i);
  assert.throws(() => validateDesktopAutomationRequest('click', {
    process_id: 123, window_title: 'Chrome', control_type: 'Button',
  }), /Automation-ID oder seinen exakten Namen/i);
  assert.deepEqual(
    validateDesktopAutomationRequest('click', {
      process_id: 123, window_title: 'Chrome', automation_id: 'new-tab', element_name: 'New tab', control_type: 'Button',
    }),
    { operation: 'click', process_id: 123, window_title: 'Chrome', automation_id: 'new-tab', element_name: 'New tab', control_type: 'Button', control_pattern: 'InvokePattern' },
  );
});

test('desktop text entry is bounded and always targets a normal Edit control', () => {
  assert.deepEqual(
    validateDesktopAutomationRequest('type_text', {
      process_id: 456, window_title: 'Notepad', automation_id: 'content', text: 'Hallo',
    }),
    { operation: 'type_text', process_id: 456, window_title: 'Notepad', automation_id: 'content', element_name: '', control_type: 'Edit', text: 'Hallo' },
  );
  assert.throws(() => validateDesktopAutomationRequest('type_text', {
    process_id: 456, window_title: 'Notepad', automation_id: 'content', text: '',
  }), /1 und 1.000 Zeichen/i);
  assert.throws(() => validateDesktopAutomationRequest('type_text', {
    process_id: 456, window_title: 'Notepad', automation_id: 'content', text: 'x'.repeat(1001),
  }), /1 und 1.000 Zeichen/i);
  assert.equal(validateDesktopAutomationRequest('type_text', {
    process_id: 456, window_title: 'Notepad', automation_id: 'pwd-field', text: 'Hallo', control_type: 'Password',
  }).control_type, 'Edit', 'the backend always resolves a regular Edit field and checks IsPassword itself');
});

test('desktop automation uses risk-aware confirmation for unknown and sensitive actions', () => {
  assert.equal(requiresExplicitDesktopApproval('click', 'Open'), false);
  assert.equal(requiresExplicitDesktopApproval('click', 'Weiter'), false);
  assert.equal(requiresExplicitDesktopApproval('click', 'Delete account'), true);
  assert.equal(requiresExplicitDesktopApproval('click', 'Buy now'), true);
  assert.equal(requiresExplicitDesktopApproval('click', 'Unknown action'), true);
  assert.equal(requiresExplicitDesktopApproval('type_text', 'Search', 'Tasse AI'), false);
  assert.equal(requiresExplicitDesktopApproval('type_text', 'E-Mail', 'user@example.test'), true);
  assert.equal(requiresExplicitDesktopApproval('type_text', 'Password', 'secret'), true);
});

test('desktop window automation clearly refuses non-Windows platforms', async () => {
  if (process.platform !== 'win32') {
    assert.throws(() => executeDesktopAutomation('list_windows'), /nur unter Windows/i);
  }
});


test('fixed allow-listed project checks honour cancellation before a process starts', async () => {
  const controller = new AbortController();
  controller.abort();
  const result = await executeApprovedCommand('node --version', process.cwd(), 60000, controller.signal);
  assert.equal(result.cancelled, true);
  assert.equal(result.exitCode, null);
  assert.match(result.stderr, /abgebrochen/i);
});

test('project check execution rejects commands outside the fixed allow-list', async () => {
  assert.throws(
    () => executeApprovedCommand('powershell -Command Remove-Item *', process.cwd()),
    /nicht freigegeben/i,
  );
});


test('PC tools are exposed to the local model only after explicit PC-mode selection', () => {
  const handler = () => ({ ok: true });
  assert.equal(selectPcActionHandler(false, handler), undefined);
  assert.equal(selectPcActionHandler(undefined, handler), undefined);
  assert.equal(selectPcActionHandler(true, handler), handler);
  assert.equal(selectPcActionHandler(true, null), undefined);
});

test('Windows UI Automation maps each clickable control to its supported pattern', () => {
  assert.equal(desktopClickPattern('Button'), 'InvokePattern');
  assert.equal(desktopClickPattern('MenuItem'), 'InvokePattern');
  assert.equal(desktopClickPattern('Hyperlink'), 'InvokePattern');
  assert.equal(desktopClickPattern('TabItem'), 'SelectionItemPattern');
  assert.equal(desktopClickPattern('RadioButton'), 'SelectionItemPattern');
  assert.equal(desktopClickPattern('CheckBox'), 'TogglePattern');
  assert.throws(() => desktopClickPattern('Text'), /nicht automatisch betätigt/i);
});
