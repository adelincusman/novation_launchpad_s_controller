const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const MidiService = require('./midi-service');
const LaunchpadDevice = require('./launchpad-device');
const MappingEngine = require('./mapping-engine');
const ProfileManager = require('./profile-manager');
const ActionExecutor = require('./action-executor');
const registry = require('./actions');
const { keyboard, Key } = require('@nut-tree-fork/nut-js');

let mainWindow = null;
let midi = null;
let device = null;
let engine = null;
let profiles = null;

function send(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 900,
    height: 700,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
}

function setupDevice() {
  midi = new MidiService();
  device = new LaunchpadDevice(midi);

  profiles = new ProfileManager(path.join(app.getPath('userData'), 'profiles'));
  profiles.init();
  const executor = new ActionExecutor(Object.assign(keyboard, { Key }));
  engine = new MappingEngine(device, registry, profiles, executor);

  // Wrap engine.cycle so hardware profile switches notify the renderer.
  const originalCycle = engine.cycle.bind(engine);
  engine.cycle = (dir) => { originalCycle(dir); send('profile:changed', profiles.getActive()); };

  device.on('press', (p) => send('press', p));
  device.on('release', (p) => send('release', p));

  midi.on('connected', (portName) => {
    engine.applyProfile();
    send('status', { connected: true, portName });
  });
  midi.on('disconnected', () => send('status', { connected: false, portName: null }));

  midi.connect();
  if (midi.connected) engine.applyProfile();
  midi.startMonitoring();
}

function registerIpc() {
  ipcMain.handle('get-status', () => {
    if (!midi) return { connected: false, portName: null };
    return { connected: midi.connected, portName: midi.portName };
  });

  ipcMain.handle('profile:list', () => profiles.list());
  ipcMain.handle('profile:active', () => profiles.getActive());
  ipcMain.handle('profile:activate', (_e, name) => {
    engine.activate(name);
    return profiles.activeName;
  });
  ipcMain.handle('profile:create', (_e, name) => {
    profiles.save({ name, version: 1, bindings: {} });
    return profiles.list();
  });
  ipcMain.handle('profile:rename', (_e, oldName, newName) => {
    const p = profiles.load(oldName);
    p.name = newName;
    profiles.save(p);
    fs.rmSync(path.join(app.getPath('userData'), 'profiles', `${oldName}.json`), { force: true });
    if (profiles.activeName === oldName) profiles.setActive(newName);
    return profiles.list();
  });
  ipcMain.handle('profile:duplicate', (_e, name, newName) => {
    const p = profiles.load(name);
    profiles.save({ ...p, name: newName });
    return profiles.list();
  });
  ipcMain.handle('profile:delete', (_e, name) => {
    if (profiles.list().length <= 1) return profiles.list(); // never delete the last profile
    fs.rmSync(path.join(app.getPath('userData'), 'profiles', `${name}.json`), { force: true });
    if (profiles.activeName === name) { engine.activate(profiles.list()[0]); }
    return profiles.list();
  });

  ipcMain.handle('mapping:set', (_e, key, binding) => {
    const p = profiles.getActive();
    p.bindings[key] = binding;
    profiles.save(p);
    engine.applyProfile();
    return p;
  });
  ipcMain.handle('mapping:delete', (_e, key) => {
    const p = profiles.getActive();
    delete p.bindings[key];
    profiles.save(p);
    engine.applyProfile();
    return p;
  });
}

app.whenReady().then(() => {
  registerIpc();
  createWindow();
  setupDevice();
});

app.on('window-all-closed', () => {
  if (midi && midi.connected) { device.reset(); }
  if (midi) midi.stopMonitoring();
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

app.on('before-quit', () => {
  if (midi && midi.connected) device.reset();
});
