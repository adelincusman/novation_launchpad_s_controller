const { app, BrowserWindow, ipcMain, shell, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const MidiService = require('./midi-service');
const LaunchpadDevice = require('./launchpad-device');
const MappingEngine = require('./mapping-engine');
const ProfileManager = require('./profile-manager');
const ActionExecutor = require('./action-executor');
const SystemLauncher = require('./system-launcher');
const AnimationLibrary = require('./animation-library');
const AnimationStore = require('./animation-store');
const registry = require('./actions');
const { keyboard, Key } = require('@nut-tree-fork/nut-js');

let mainWindow = null;
let midi = null;
let device = null;
let engine = null;
let profiles = null;
let animations = null;

function send(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function createWindow() {
  Menu.setApplicationMenu(null); // dedicated-app look: no default File/Edit/View menu
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 880,
    minWidth: 1040,
    minHeight: 720,
    backgroundColor: '#0c0d10',
    icon: path.join(__dirname, '..', 'renderer', 'icon.ico'),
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
  const launcher = new SystemLauncher(shell);
  const animationStore = new AnimationStore(path.join(app.getPath('userData'), 'animations'));
  animations = {
    get: (name) => {
      try { return animationStore.load(name); } catch (e) { /* not a custom one */ }
      return AnimationLibrary.get(name) ?? null;
    },
    listAll: () => ({ builtin: AnimationLibrary.list(), custom: animationStore.list() }),
    store: animationStore,
  };
  engine = new MappingEngine(device, registry, profiles, executor, launcher, animations);

  // Wrap engine.cycle so hardware profile switches notify the renderer.
  const originalCycle = engine.cycle.bind(engine);
  engine.cycle = (dir) => { originalCycle(dir); send('profile:changed', profiles.getActive()); };

  device.on('press', (p) => send('press', p));
  device.on('release', (p) => send('release', p));
  device.on('led', (e) => send('led', e)); // mirror every LED change to the UI board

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

  ipcMain.handle('profile:list', () => {
    if (!profiles) return [];
    return profiles.list();
  });

  ipcMain.handle('profile:active', () => {
    if (!profiles) return {};
    return profiles.getActive();
  });

  ipcMain.handle('profile:activate', (_e, name) => {
    if (!engine) return { error: 'not ready' };
    engine.activate(name);
    return profiles.activeName;
  });

  ipcMain.handle('profile:create', (_e, name) => {
    if (!profiles) return { error: 'not ready' };
    if (profiles.list().includes(name)) return { error: `Profile already exists: ${name}` };
    try {
      profiles.save({ name, version: 1, bindings: {} });
      return profiles.list();
    } catch (e) {
      return { error: e.message };
    }
  });

  ipcMain.handle('profile:rename', (_e, oldName, newName) => {
    if (!profiles) return { error: 'not ready' };
    try {
      const p = profiles.load(oldName);
      p.name = newName;
      profiles.save(p); // throws if newName is invalid
      fs.rmSync(path.join(app.getPath('userData'), 'profiles', `${oldName}.json`), { force: true });
      if (profiles.activeName === oldName) profiles.setActive(newName);
      return profiles.list();
    } catch (e) {
      return { error: e.message };
    }
  });

  ipcMain.handle('profile:duplicate', (_e, name, newName) => {
    if (!profiles) return { error: 'not ready' };
    if (profiles.list().includes(newName)) return { error: `Profile already exists: ${newName}` };
    try {
      const p = profiles.load(name);
      profiles.save({ ...p, name: newName }); // throws if newName is invalid
      return profiles.list();
    } catch (e) {
      return { error: e.message };
    }
  });

  ipcMain.handle('profile:delete', (_e, name) => {
    if (!profiles) return { error: 'not ready' };
    if (profiles.list().length <= 1) return profiles.list(); // never delete the last profile
    fs.rmSync(path.join(app.getPath('userData'), 'profiles', `${name}.json`), { force: true });
    if (profiles.activeName === name) { engine.activate(profiles.list()[0]); }
    return profiles.list();
  });

  ipcMain.handle('mapping:set', (_e, key, binding) => {
    if (!profiles || !engine) return { error: 'not ready' };
    const p = profiles.getActive();
    p.bindings[key] = binding;
    profiles.save(p);
    engine.applyProfile();
    return p;
  });

  ipcMain.handle('mapping:delete', (_e, key) => {
    if (!profiles || !engine) return { error: 'not ready' };
    const p = profiles.getActive();
    delete p.bindings[key];
    profiles.save(p);
    engine.applyProfile();
    return p;
  });

  ipcMain.handle('animation:list', () => (animations ? animations.listAll() : { builtin: [], custom: [] }));
  ipcMain.handle('animation:play', (_e, name) => {
    if (!engine || !animations) return false;
    const a = animations.get(name);
    if (!a) return false;
    engine.playAnimation(a);
    return true;
  });
  ipcMain.handle('animation:stop', () => { if (engine) engine.stopAnimation(); });
  ipcMain.handle('animation:save', (_e, animation) => {
    if (!animations) return { error: 'not ready' };
    try { animations.store.save(animation); } catch (e) { return { error: e.message }; }
    return animations.store.list();
  });
  ipcMain.handle('animation:delete', (_e, name) => {
    if (!animations) return [];
    try { animations.store.delete(name); } catch (e) { return { error: e.message }; }
    return animations.store.list();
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
