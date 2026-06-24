const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const MidiService = require('./midi-service');
const LaunchpadDevice = require('./launchpad-device');

let mainWindow = null;
let midi = null;
let device = null;

function send(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 720,
    height: 640,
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

  device.on('press', (p) => send('press', p));
  device.on('release', (p) => send('release', p));

  midi.on('connected', (portName) => {
    device.reset();
    send('status', { connected: true, portName });
  });
  midi.on('disconnected', () => send('status', { connected: false, portName: null }));

  midi.connect();
  midi.startMonitoring();
}

function registerIpc() {
  ipcMain.handle('set-pad', (_e, x, y, color) => device.setPad(x, y, color));
  ipcMain.handle('set-scene', (_e, i, color) => device.setScene(i, color));
  ipcMain.handle('set-top', (_e, i, color) => device.setTop(i, color));
  ipcMain.handle('reset', () => device.reset());
  ipcMain.handle('get-status', () => {
    if (!midi) return { connected: false, portName: null };
    return { connected: midi.connected, portName: midi.portName };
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

app.on('before-quit', () => {
  if (midi && midi.connected) device.reset();
});
