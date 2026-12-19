const FILE_EXTENSION_BY_LANGUAGE = Object.freeze({
  html: 'html', htm: 'htm', css: 'css', js: 'js', javascript: 'js', jsx: 'jsx',
  ts: 'ts', typescript: 'ts', tsx: 'tsx', json: 'json', md: 'md', markdown: 'md',
  txt: 'txt', text: 'txt', py: 'py', python: 'py', lua: 'lua', luau: 'luau',
  xml: 'xml', yaml: 'yaml', yml: 'yml', toml: 'toml', sql: 'sql', csv: 'csv',
  ps1: 'ps1', powershell: 'ps1', sh: 'sh', bash: 'sh', shell: 'sh', svg: 'svg',
  java: 'java', cs: 'cs', csharp: 'cs', c: 'c', cpp: 'cpp', go: 'go', rust: 'rs', rs: 'rs',
});

export function createCodeFilePayload(language, code) {
  const key = String(language || '').toLowerCase();
  const extension = FILE_EXTENSION_BY_LANGUAGE[key] || 'txt';
  const content = String(code || '').replace(/\\s+$/, '');
  if (!content.trim()) throw new Error('Der Codeblock ist leer.');
  return { fileName: 'tasse-ai-code.' + extension, extension, content };
}

export function createAssistantFilePayload(markdown) {
  const text = String(markdown || '');
  const blocks = [...text.matchAll(/\x60{3}([a-z0-9+#.-]*)[ \t]*\r?\n([\s\S]*?)\r?\n\x60{3}/gi)];
  if (blocks.length === 1) {
    const language = String(blocks[0][1] || '').toLowerCase();
    const extension = FILE_EXTENSION_BY_LANGUAGE[language];
    const code = String(blocks[0][2] || '').replace(/\s+$/, '');
    if (extension && code.trim()) return { fileName: 'tasse-ai-datei.' + extension, extension, content: code };
  }
  return { fileName: 'tasse-ai-antwort.md', extension: 'md', content: text };
}

export { FILE_EXTENSION_BY_LANGUAGE };