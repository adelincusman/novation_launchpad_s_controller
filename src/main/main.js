const { app, BrowserWindow, ipcMain, shell, Menu, Tray, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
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
const ClaudeHooksInstaller = require('./claude/hooks-installer');
const ClaudeInstanceManager = require('./claude/instance-manager');
const InstanceStateMonitor = require('./claude/state-monitor');

let mainWindow = null;
let midi = null;
let device = null;
let engine = null;
let profiles = null;
let animations = null;
let monitor = null;
let tray = null;
let trayHintShown = false; // show the "running in tray" balloon only once
app.isQuitting = false;
const startHidden = process.argv.includes('--hidden');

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
    show: !startHidden,
    icon: path.join(__dirname, '..', 'renderer', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      // The preload requires a local module (../shared/badge-glyph.js). A
      // sandboxed preload (Electron's default) can only require 'electron' and
      // a few Node built-ins, so a local require throws and crashes the preload
      // before contextBridge runs — leaving window.api undefined and breaking
      // the whole renderer. Disabling the sandbox lets the preload load local
      // modules. Safe here: local-only content, contextIsolation stays on and
      // nodeIntegration stays off, so the renderer's page still has no Node access.
      sandbox: false,
    },
  });
  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  mainWindow.on('close', (e) => {
    if (!app.isQuitting) {
      e.preventDefault();
      mainWindow.hide();
      // First time only: tell the user the app is still alive in the tray.
      if (tray && !trayHintShown) {
        trayHintShown = true;
        tray.displayBalloon({
          title: 'Launchpad S Control',
          content: 'Rulează în continuare în system tray. Click dreapta pe iconiță → Ieșire pentru a închide.',
        });
      }
    }
  });
}

function showWindow() {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function toggleWindow() {
  if (!mainWindow) return;
  if (mainWindow.isVisible() && !mainWindow.isMinimized()) mainWindow.hide();
  else showWindow();
}

function createTray() {
  // Load via nativeImage so the icon resolves reliably in the packaged app
  // (icon.ico is asarUnpack'd, see package.json build config).
  const iconPath = path.join(__dirname, '..', 'renderer', 'icon.ico');
  tray = new Tray(nativeImage.createFromPath(iconPath));
  tray.setToolTip('Launchpad S Control');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Deschide', click: () => showWindow() },
    { type: 'separator' },
    { label: 'Ieșire', click: () => { app.isQuitting = true; app.quit(); } },
  ]));
  tray.on('click', () => toggleWindow());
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
  const stateDir = path.join(app.getPath('userData'), 'claude-instances');
  // unpacked path: hooks invoke this with external `node`, which cannot read
  // inside app.asar (see unpacked-path.js).
  const writerPath = require('./claude/unpacked-path')(path.join(__dirname, 'claude', 'state-writer.js'));
  new ClaudeHooksInstaller(path.join(os.homedir(), '.claude', 'settings.json'), writerPath).ensure();
  const instances = new ClaudeInstanceManager(stateDir, { spawn, fs });
  monitor = new InstanceStateMonitor(stateDir);
  monitor.start();
  monitor.on('change', (e) => { send('instance:state', e); });
  engine = new MappingEngine(device, registry, profiles, executor, launcher, animations, undefined, instances, monitor);
  // Lifecycle LED: manager emits 'done' on launch and 'off' on window close.
  instances.on('state', (e) => { engine.setInstanceState(e.id, e.state); send('instance:state', e); });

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
  ipcMain.handle('app:version', () => app.getVersion());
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

  ipcMain.handle('instance:state-now', (_e, id) => (monitor ? monitor.readNow(id) : 'off'));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showWindow();
  });

  app.whenReady().then(() => {
    registerIpc();
    createWindow();
    createTray();
    setupDevice();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}

// Closing the window hides to tray (see createWindow); the app keeps running
// in the background. window-all-closed therefore only fires during a real
// quit — keep the app alive otherwise so the tray stays available.
app.on('window-all-closed', () => {
  if (app.isQuitting && process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  app.isQuitting = true;
  if (midi && midi.connected) device.reset();
  if (midi) midi.stopMonitoring();
});
