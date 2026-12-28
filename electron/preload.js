const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('studio', {
  info: () => ipcRenderer.invoke('info'),
  chooseRoot: () => ipcRenderer.invoke('settings:chooseRoot'),
  listSongs: () => ipcRenderer.invoke('songs:list'),
  createSong: (data) => ipcRenderer.invoke('songs:create', data),
  addDecision: (song, agent, text) => ipcRenderer.invoke('songs:decision', song, agent, text),
  addVersion: (song, v) => ipcRenderer.invoke('songs:version', song, v),
  setProgression: (song, prog, section) => ipcRenderer.invoke('songs:progression', song, prog, section),
  setCompositionType: (song, type) => ipcRenderer.invoke('songs:type', song, type),
  exportMidi: (req) => ipcRenderer.invoke('harmony:midi', req),
  checkVoices: (v) => ipcRenderer.invoke('harmony:voices', v),
  realizeSatb: (req) => ipcRenderer.invoke('harmony:satb', req),
  arrange: (req) => ipcRenderer.invoke('harmony:arrange', req),
  analyzeMidi: (song) => ipcRenderer.invoke('harmony:analyzeMidi', song),
  compareAudio: (req) => ipcRenderer.invoke('audio:compare', req),
  readFile: (p) => ipcRenderer.invoke('file:read', p),
  runTool: (cmd) => ipcRenderer.invoke('tools:run', cmd),
  importScore: (song) => ipcRenderer.invoke('score:import', song),
  scoreHarmony: (jsonPath) => ipcRenderer.invoke('score:harmony', jsonPath),
  scoreBbcso: (jsonPath, edition) => ipcRenderer.invoke('score:bbcso', jsonPath, edition),
  soundfont: () => ipcRenderer.invoke('soundfont:get'),
  pickSoundfont: (reset) => ipcRenderer.invoke('soundfont:pick', reset),
  pythonInfo: (again) => ipcRenderer.invoke('python:info', again),
  midiApps: () => ipcRenderer.invoke('midi:apps'),
  launchMidiApp: (which) => ipcRenderer.invoke('midi:launch', which),
  setForm: (song, form) => ipcRenderer.invoke('songs:form', song, form),
  bookPage: (book, page) => ipcRenderer.invoke('book:page', book, page),
  openBook: (book) => ipcRenderer.invoke('book:open', book),
  openReader: (book, page) => ipcRenderer.invoke('book:reader', book, page),
  analyze: (filePath) => ipcRenderer.invoke('audio:analyze', filePath),
  pickAudio: () => ipcRenderer.invoke('audio:pick'),
  pathForFile: (f) => webUtils.getPathForFile(f),
  usage: () => ipcRenderer.invoke('usage:list'),
  limits: () => ipcRenderer.invoke('usage:limits'),
  openPath: (p) => ipcRenderer.invoke('open:path', p),
  ask: (req) => ipcRenderer.invoke('agent:ask', req),
  claudeLogin: () => ipcRenderer.invoke('claude:login'),
  cancel: (id) => ipcRenderer.invoke('agent:cancel', id),
  detachScore: (song) => ipcRenderer.invoke('score:detach', song),
  dockScore: () => ipcRenderer.invoke('score:dock'),
  isScoreDetached: () => ipcRenderer.invoke('score:detached'),
  setFullScreen: (on) => ipcRenderer.invoke('window:fullscreen', on),
  onScoreEvent: (cb) => {
    const docked = () => cb('docked'), song = (_e, name) => cb('song', name);
    ipcRenderer.on('score:docked', docked); ipcRenderer.on('score:song', song);
    return () => { ipcRenderer.removeListener('score:docked', docked); ipcRenderer.removeListener('score:song', song); };
  },
  onAgentEvent: (cb) => {
    const h = (_e, id, ev) => cb(id, ev);
    ipcRenderer.on('agent:event', h);
    return () => ipcRenderer.removeListener('agent:event', h);
  },
});
