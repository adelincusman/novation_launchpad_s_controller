const { contextBridge, ipcRenderer } = require('electron');
const badgeGlyph = require('../shared/badge-glyph.js');

contextBridge.exposeInMainWorld('api', {
  getStatus: () => ipcRenderer.invoke('get-status'),
  getAppVersion: () => ipcRenderer.invoke('app:version'),
  onPress: (cb) => ipcRenderer.on('press', (_e, payload) => cb(payload)),
  onRelease: (cb) => ipcRenderer.on('release', (_e, payload) => cb(payload)),
  onLed: (cb) => ipcRenderer.on('led', (_e, payload) => cb(payload)),
  onStatus: (cb) => ipcRenderer.on('status', (_e, payload) => cb(payload)),
  onProfileChanged: (cb) => ipcRenderer.on('profile:changed', (_e, payload) => cb(payload)),

  listProfiles: () => ipcRenderer.invoke('profile:list'),
  getActiveProfile: () => ipcRenderer.invoke('profile:active'),
  activateProfile: (name) => ipcRenderer.invoke('profile:activate', name),
  createProfile: (name) => ipcRenderer.invoke('profile:create', name),
  renameProfile: (oldName, newName) => ipcRenderer.invoke('profile:rename', oldName, newName),
  duplicateProfile: (name, newName) => ipcRenderer.invoke('profile:duplicate', name, newName),
  deleteProfile: (name) => ipcRenderer.invoke('profile:delete', name),
  setMapping: (key, binding) => ipcRenderer.invoke('mapping:set', key, binding),
  deleteMapping: (key) => ipcRenderer.invoke('mapping:delete', key),
  badgeGlyph: (type) => badgeGlyph(type),
  listAnimations: () => ipcRenderer.invoke('animation:list'),
  playAnimation: (name) => ipcRenderer.invoke('animation:play', name),
  stopAnimation: () => ipcRenderer.invoke('animation:stop'),
  saveAnimation: (animation) => ipcRenderer.invoke('animation:save', animation),
  deleteAnimation: (name) => ipcRenderer.invoke('animation:delete', name),
  onInstanceState: (cb) => ipcRenderer.on('instance:state', (_e, payload) => cb(payload)),
  instanceStateNow: (id) => ipcRenderer.invoke('instance:state-now', id),
});
