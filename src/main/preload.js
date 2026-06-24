const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  setPad: (x, y, color) => ipcRenderer.invoke('set-pad', x, y, color),
  setScene: (i, color) => ipcRenderer.invoke('set-scene', i, color),
  setTop: (i, color) => ipcRenderer.invoke('set-top', i, color),
  reset: () => ipcRenderer.invoke('reset'),
  getStatus: () => ipcRenderer.invoke('get-status'),
  onPress: (cb) => ipcRenderer.on('press', (_e, payload) => cb(payload)),
  onRelease: (cb) => ipcRenderer.on('release', (_e, payload) => cb(payload)),
  onStatus: (cb) => ipcRenderer.on('status', (_e, payload) => cb(payload)),
});
