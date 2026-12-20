undefined

test('voice mode uses local offline Whisper transcription instead of Chromium SpeechRecognition', () => {
  const view = read('src/views/ChatView.jsx');
  const main = read('electron/main.cjs');
  const preload = read('electron/preload.cjs');
  const service = read('electron/clip-studio.cjs');
  assert.match(view, /navigator\.mediaDevices\.getUserMedia/);
  assert.match(view, /window\.MediaRecorder/);
  assert.match(view, /transcribeVoice\(/);
  assert.doesNotMatch(view, /SpeechRecognition|webkitSpeechRecognition/);
  assert.match(main, /tasse:voice:transcribe/);
  assert.match(preload, /transcribeVoice:/);
  assert.match(service, /async transcribeVoiceAudio\(input\)/);
  assert.match(service, /whisper\.cpp/);
  assert.match(service, /voice-temp/);
});


test('local Whisper voice conversation records through MediaRecorder and transcribes through guarded IPC', () => {
  const view = read('src/views/ChatView.jsx');
  const main = read('electron/main.cjs');
  const preload = read('electron/preload.cjs');
  const clip = read('electron/clip-studio.cjs');
  assert.match(view, /navigator\.mediaDevices\.getUserMedia/);
  assert.match(view, /window\.MediaRecorder/);
  assert.match(view, /transcribeVoice\(/);
  assert.doesNotMatch(view, /SpeechRecognition|webkitSpeechRecognition/);
  assert.match(main, /tasse:voice:transcribe/);
  assert.match(preload, /transcribeVoice:/);
  assert.match(clip, /whisper\.cpp/);
  assert.match(clip, /voice-temp/);
});


test('Electron microphone permissions allow only audio for Tasse AI main window', () => {
  const main = read('electron/main.cjs');
  assert.match(main, /session\.defaultSession\.setPermissionCheckHandler/);
  assert.match(main, /session\.defaultSession\.setPermissionRequestHandler/);
  assert.match(main, /permission === 'media'/);
  assert.match(main, /mediaTypes\.includes\('audio'\) && !mediaTypes\.includes\('video'\)/);
  assert.match(main, /details\?\.isMainFrame === true/);
  assert.match(main, /webContents !== mainWindow\?\.webContents/);
  assert.match(main, /requested\.protocol === 'file:'/);
});
