// The only door between the page and the computer. Each entry does one thing and the main process checks every request again.
const { contextBridge, ipcRenderer, webUtils } = require('electron'),
  go =
    (n) =>
    (...a) =>
      ipcRenderer.invoke(n, ...a);
contextBridge.exposeInMainWorld('laqtaDesk', {
  version: '2.1.0',
  pathOf: (f) => webUtils.getPathForFile(f),
  join: (a, b) => a.replace(/[\\/]+$/, '') + (process.platform === 'win32' ? '\\' : '/') + b,
  saveAs: go('saveAs'),
  folder: go('folder'),
  open: go('open'),
  write: go('write'),
  close: go('close'),
  reveal: go('reveal'),
  exists: go('exists'),
  title: go('title'),
  theme: go('theme'),
  relative: go('relative'),
  resolve: go('resolve'),
  locate: go('locate'),
  setFiles: go('setFiles'),
  plugins: go('plugins'),
  ready: go('ready'),
  bye: go('bye'),
  busy: go('busy'),
  licences: go('licences'),
  onOpen: (f) => {
    ipcRenderer.on('open', (_, files) => f(files));
  },
  onBye: (f) => {
    ipcRenderer.on('bye', () => f());
  },
});
