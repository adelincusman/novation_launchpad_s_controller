# Background-Service Install (tray + autostart) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Launchpad S Control run in the background with a system-tray icon, auto-start at login, and ship a release bundle with idempotent PowerShell install/uninstall scripts that preserve user config on update.

**Architecture:** App-side changes add a single-instance lock, a system tray, close-to-tray, and a `--hidden` startup flag (main process). A release is built with electron-builder's `dir` target and assembled into a bundle that includes `install.ps1`/`uninstall.ps1`. The scripts install per-user to `%LOCALAPPDATA%`, register autostart via an HKCU Run key, and never touch the Electron `userData` config in `%APPDATA%`.

**Tech Stack:** Electron 42 (main process: Tray, single-instance lock), electron-builder (`dir` target), PowerShell 7 (`pwsh`) install scripts, Vitest (unit + PowerShell integration tests via `child_process`).

## Global Constraints

- Platform: **Windows**, per-user, **no administrator rights**.
- Install dir: `%LOCALAPPDATA%\LaunchpadSControl`.
- Config dir (Electron userData): `%APPDATA%\launchpad-s-control` — separate from install; **never touched** by install/update.
- Executable name: `LaunchpadSControl.exe` (from electron-builder `productName`).
- Autostart: HKCU `Software\Microsoft\Windows\CurrentVersion\Run`, value name `LaunchpadSControl`, command `"<exe>" --hidden`.
- System tray icon is **mandatory**; tray icon source is `src/renderer/icon.ico`.
- Install must be **idempotent**: re-running preserves config and only updates binaries.
- Build target: electron-builder `dir` (unpacked folder), **not** NSIS/MSI.
- Tests must run on Windows where `pwsh` is available; PowerShell tests are skipped on non-Windows and use temp dirs + a test registry hive (never the real Run key).

---

### Task 1: App tray + background behavior (main process)

**Files:**
- Modify: `src/main/main.js`
- Test: `test/main-tray.test.js`

**Interfaces:**
- Consumes: existing `createWindow()`, `registerIpc()`, `setupDevice()`, module-level `mainWindow`.
- Produces: a `--hidden` CLI flag (start minimized to tray), single-instance focus behavior, a `Tray` with a context menu (Deschide / Ieșire), and close-to-tray. Later tasks rely only on the exe accepting `--hidden`.

- [ ] **Step 1: Write the failing test**

Create `test/main-tray.test.js` (source-text guards, consistent with `test/renderer-no-native-dialogs.test.js`):

```js
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const main = fs.readFileSync(path.join(here, '..', 'src', 'main', 'main.js'), 'utf8');

describe('main process runs as a background tray app', () => {
  it('acquires a single-instance lock', () => {
    expect(main).toMatch(/requestSingleInstanceLock\(\)/);
    expect(main).toMatch(/second-instance/);
  });

  it('creates a system tray from the app icon', () => {
    expect(main).toMatch(/new Tray\(/);
    expect(main).toMatch(/icon\.ico/);
    expect(main).toMatch(/setContextMenu/);
  });

  it('supports a --hidden startup flag', () => {
    expect(main).toMatch(/--hidden/);
  });

  it('hides to tray on window close instead of quitting', () => {
    expect(main).toMatch(/isQuitting/);
    expect(main).toMatch(/\.hide\(\)/);
  });
});
```

- [ ] **Step 2: Run it, verify it fails**

Run: `npx vitest run test/main-tray.test.js`
Expected: FAIL — none of these strings exist in main.js yet.

- [ ] **Step 3a: Add Tray to the imports**

In `src/main/main.js` line 1, change:

```js
const { app, BrowserWindow, ipcMain, shell, Menu } = require('electron');
```
to:
```js
const { app, BrowserWindow, ipcMain, shell, Menu, Tray } = require('electron');
```

- [ ] **Step 3b: Add module-level tray state + startup flag**

In `src/main/main.js`, after the existing `let monitor = null;` line, add:

```js
let tray = null;
app.isQuitting = false;
const startHidden = process.argv.includes('--hidden');
```

- [ ] **Step 3c: Start hidden + close-to-tray in createWindow**

In `createWindow()`, add `show: !startHidden,` inside the `BrowserWindow({ ... })` options (e.g. right after `backgroundColor: '#0c0d10',`). Then, immediately after the existing `mainWindow.loadFile(...)` line, add:

```js
  mainWindow.on('close', (e) => {
    if (!app.isQuitting) {
      e.preventDefault();
      mainWindow.hide();
    }
  });
```

- [ ] **Step 3d: Add tray helpers**

In `src/main/main.js`, add these functions right after `createWindow()`:

```js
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
  tray = new Tray(path.join(__dirname, '..', 'renderer', 'icon.ico'));
  tray.setToolTip('Launchpad S Control');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Deschide', click: () => showWindow() },
    { type: 'separator' },
    { label: 'Ieșire', click: () => { app.isQuitting = true; app.quit(); } },
  ]));
  tray.on('click', () => toggleWindow());
}
```

- [ ] **Step 3e: Single-instance lock + wire tray into startup**

Replace the existing block:

```js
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
```

with:

```js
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
```

- [ ] **Step 4: Run it, verify pass + full suite**

Run: `npx vitest run test/main-tray.test.js`
Expected: PASS (4 tests).
Run: `npm test`
Expected: all PASS.

- [ ] **Step 5: Manual verification**

Run `npm start`. Confirm: a tray icon appears; closing the window hides it to tray (app keeps running); the tray menu "Deschide" reshows the window; "Ieșire" quits; launching `npx electron . --hidden` starts with no visible window but a tray icon; launching a second `npm start` focuses the existing window instead of opening a second one.

- [ ] **Step 6: Commit**

```bash
git add src/main/main.js test/main-tray.test.js
git commit -m "feat: system tray, single-instance lock, close-to-tray, --hidden startup"
```

---

### Task 2: PowerShell install/uninstall scripts + integration test

**Files:**
- Create: `installer/install.ps1`
- Create: `installer/uninstall.ps1`
- Test: `test/installer.test.js`

**Interfaces:**
- Consumes: the `--hidden` flag (Task 1); exe name `LaunchpadSControl.exe`.
- Produces: `installer/install.ps1` and `installer/uninstall.ps1`, each accepting `-InstallRoot`, `-ConfigRoot`, `-RunKeyPath`, `-StartMenuDir`; install also `-Source`, `-NoLaunch`; uninstall also `-PurgeConfig`. Task 3 copies both scripts into the release bundle.

- [ ] **Step 1: Write the failing test**

Create `test/installer.test.js`:

```js
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.join(here, '..');
const installPs = path.join(repo, 'installer', 'install.ps1');
const uninstallPs = path.join(repo, 'installer', 'uninstall.ps1');
const isWin = process.platform === 'win32';

const RUN_KEY = 'HKCU:\\Software\\LaunchpadSControlTest\\Run';

let tmp, source, installRoot, configRoot, startMenu;

function pwsh(file, args) {
  return execFileSync('pwsh', ['-NoProfile', '-NonInteractive', '-File', file, ...args], { encoding: 'utf8' });
}
function runValue() {
  const out = execFileSync('pwsh', ['-NoProfile', '-Command',
    `(Get-ItemProperty -Path '${RUN_KEY}' -Name 'LaunchpadSControl' -ErrorAction SilentlyContinue).LaunchpadSControl`],
    { encoding: 'utf8' });
  return out.trim();
}

beforeAll(() => {
  if (!isWin) return;
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lpsi-'));
  source = path.join(tmp, 'win-unpacked');
  installRoot = path.join(tmp, 'install');
  configRoot = path.join(tmp, 'config');
  startMenu = path.join(tmp, 'startmenu');
  fs.mkdirSync(source, { recursive: true });
  fs.mkdirSync(configRoot, { recursive: true });
  fs.mkdirSync(startMenu, { recursive: true });
  // fake app payload + fake exe (so copy works; -NoLaunch avoids running it)
  fs.writeFileSync(path.join(source, 'app-marker.txt'), 'payload');
  fs.writeFileSync(path.join(source, 'LaunchpadSControl.exe'), '');
  // pre-existing user config that must survive install/update
  fs.writeFileSync(path.join(configRoot, 'profiles.json'), '{"keep":true}');
});

afterAll(() => {
  if (!isWin) return;
  try { execFileSync('pwsh', ['-NoProfile', '-Command',
    "Remove-Item -Path 'HKCU:\\Software\\LaunchpadSControlTest' -Recurse -Force -ErrorAction SilentlyContinue"]); } catch {}
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
});

const common = () => ['-InstallRoot', installRoot, '-ConfigRoot', configRoot, '-RunKeyPath', RUN_KEY, '-StartMenuDir', startMenu];

describe.skipIf(!isWin)('install.ps1 / uninstall.ps1', () => {
  it('fresh install copies binaries and sets idempotent autostart', () => {
    pwsh(installPs, [...common(), '-Source', source, '-NoLaunch']);
    expect(fs.existsSync(path.join(installRoot, 'app-marker.txt'))).toBe(true);
    expect(runValue()).toBe(`"${path.join(installRoot, 'LaunchpadSControl.exe')}" --hidden`);
    expect(fs.readFileSync(path.join(configRoot, 'profiles.json'), 'utf8')).toContain('keep');
  });

  it('re-running is idempotent and preserves config (update path)', () => {
    pwsh(installPs, [...common(), '-Source', source, '-NoLaunch']);
    expect(fs.existsSync(path.join(installRoot, 'app-marker.txt'))).toBe(true);
    expect(fs.readFileSync(path.join(configRoot, 'profiles.json'), 'utf8')).toContain('keep');
  });

  it('uninstall removes binaries + autostart but keeps config by default', () => {
    pwsh(uninstallPs, [...common()]);
    expect(fs.existsSync(installRoot)).toBe(false);
    expect(runValue()).toBe('');
    expect(fs.existsSync(path.join(configRoot, 'profiles.json'))).toBe(true);
  });

  it('uninstall -PurgeConfig also removes config', () => {
    // reinstall first so there is something to remove
    pwsh(installPs, [...common(), '-Source', source, '-NoLaunch']);
    pwsh(uninstallPs, [...common(), '-PurgeConfig']);
    expect(fs.existsSync(configRoot)).toBe(false);
  });
});
```

- [ ] **Step 2: Run it, verify it fails**

Run: `npx vitest run test/installer.test.js`
Expected: FAIL — `installer/install.ps1` does not exist (pwsh errors / file-not-found).

- [ ] **Step 3a: Implement `installer/install.ps1`**

Create `installer/install.ps1`:

```powershell
param(
  [string]$InstallRoot  = (Join-Path $env:LOCALAPPDATA 'LaunchpadSControl'),
  [string]$ConfigRoot   = (Join-Path $env:APPDATA 'launchpad-s-control'),
  [string]$RunKeyPath   = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run',
  [string]$StartMenuDir = (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'),
  [string]$Source       = (Join-Path $PSScriptRoot 'win-unpacked'),
  [switch]$NoLaunch
)
$ErrorActionPreference = 'Stop'
$ExeName = 'LaunchpadSControl.exe'
$RunValueName = 'LaunchpadSControl'
$ProcName = [System.IO.Path]::GetFileNameWithoutExtension($ExeName)

# 1. Stop a running instance so files can be replaced.
Get-Process -Name $ProcName -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue

$isUpdate = Test-Path $InstallRoot

# 2. Copy binaries (create or overwrite). Never touch $ConfigRoot.
New-Item -ItemType Directory -Force -Path $InstallRoot | Out-Null
Copy-Item -Path (Join-Path $Source '*') -Destination $InstallRoot -Recurse -Force

# 3. Idempotent autostart (HKCU Run key).
$ExePath = Join-Path $InstallRoot $ExeName
if (-not (Test-Path $RunKeyPath)) { New-Item -Path $RunKeyPath -Force | Out-Null }
$cmd = '"{0}" --hidden' -f $ExePath
New-ItemProperty -Path $RunKeyPath -Name $RunValueName -Value $cmd -PropertyType String -Force | Out-Null

# 4. Start Menu shortcut (best-effort).
try {
  if (-not (Test-Path $StartMenuDir)) { New-Item -ItemType Directory -Force -Path $StartMenuDir | Out-Null }
  $lnk = Join-Path $StartMenuDir 'Launchpad S Control.lnk'
  $sh = New-Object -ComObject WScript.Shell
  $s = $sh.CreateShortcut($lnk)
  $s.TargetPath = $ExePath
  $s.WorkingDirectory = $InstallRoot
  $s.Save()
} catch { Write-Warning "Nu am putut crea scurtatura: $_" }

# 5. Launch (hidden) unless suppressed (tests pass -NoLaunch).
if (-not $NoLaunch) { Start-Process -FilePath $ExePath -ArgumentList '--hidden' }

if ($isUpdate) { Write-Host 'Launchpad S Control: actualizat (config pastrat).' }
else           { Write-Host 'Launchpad S Control: instalat.' }
```

- [ ] **Step 3b: Implement `installer/uninstall.ps1`**

Create `installer/uninstall.ps1`:

```powershell
param(
  [string]$InstallRoot  = (Join-Path $env:LOCALAPPDATA 'LaunchpadSControl'),
  [string]$ConfigRoot   = (Join-Path $env:APPDATA 'launchpad-s-control'),
  [string]$RunKeyPath   = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run',
  [string]$StartMenuDir = (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'),
  [switch]$PurgeConfig
)
$ErrorActionPreference = 'Stop'
$ExeName = 'LaunchpadSControl.exe'
$RunValueName = 'LaunchpadSControl'
$ProcName = [System.IO.Path]::GetFileNameWithoutExtension($ExeName)

# 1. Stop a running instance.
Get-Process -Name $ProcName -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue

# 2. Remove autostart value (idempotent).
if (Test-Path $RunKeyPath) {
  Remove-ItemProperty -Path $RunKeyPath -Name $RunValueName -ErrorAction SilentlyContinue
}

# 3. Remove install dir + Start Menu shortcut.
if (Test-Path $InstallRoot) { Remove-Item -Path $InstallRoot -Recurse -Force }
$lnk = Join-Path $StartMenuDir 'Launchpad S Control.lnk'
if (Test-Path $lnk) { Remove-Item -Path $lnk -Force }

# 4. Config: keep by default.
if ($PurgeConfig -and (Test-Path $ConfigRoot)) {
  Remove-Item -Path $ConfigRoot -Recurse -Force
  Write-Host 'Launchpad S Control: dezinstalat (config sters).'
} else {
  Write-Host 'Launchpad S Control: dezinstalat (config pastrat).'
}
```

- [ ] **Step 4: Run it, verify pass**

Run: `npx vitest run test/installer.test.js`
Expected: PASS (4 tests on Windows; skipped elsewhere).

- [ ] **Step 5: Commit**

```bash
git add installer/install.ps1 installer/uninstall.ps1 test/installer.test.js
git commit -m "feat: idempotent per-user install/uninstall PowerShell scripts"
```

---

### Task 3: electron-builder config + release assembly

**Files:**
- Modify: `package.json`
- Create: `scripts/build-release.js`
- Test: `test/assemble-release.test.js`

**Interfaces:**
- Consumes: `installer/install.ps1`, `installer/uninstall.ps1` (Task 2).
- Produces: npm scripts `dist` (electron-builder `--dir`) and `release` (full bundle). `scripts/build-release.js` exports a pure `assembleRelease({ unpackedDir, installerDir, readmePath, outDir })` that copies the unpacked app + both scripts + README into `outDir`. Task 4 documents and runs it.

- [ ] **Step 1: Write the failing test**

Create `test/assemble-release.test.js`:

```js
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { assembleRelease } from '../scripts/build-release.js';

let tmp, unpacked, installer, readme, out;

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lpsa-'));
  unpacked = path.join(tmp, 'win-unpacked');
  installer = path.join(tmp, 'installer');
  out = path.join(tmp, 'release');
  fs.mkdirSync(unpacked, { recursive: true });
  fs.mkdirSync(installer, { recursive: true });
  fs.writeFileSync(path.join(unpacked, 'LaunchpadSControl.exe'), '');
  fs.writeFileSync(path.join(installer, 'install.ps1'), '# install');
  fs.writeFileSync(path.join(installer, 'uninstall.ps1'), '# uninstall');
  readme = path.join(tmp, 'README-release.md');
  fs.writeFileSync(readme, '# readme');
});

afterAll(() => { fs.rmSync(tmp, { recursive: true, force: true }); });

describe('assembleRelease', () => {
  it('copies the app, both scripts, and the README into the bundle', () => {
    assembleRelease({ unpackedDir: unpacked, installerDir: installer, readmePath: readme, outDir: out });
    expect(fs.existsSync(path.join(out, 'LaunchpadSControl.exe'))).toBe(true);
    expect(fs.existsSync(path.join(out, 'install.ps1'))).toBe(true);
    expect(fs.existsSync(path.join(out, 'uninstall.ps1'))).toBe(true);
    expect(fs.existsSync(path.join(out, 'README-release.md'))).toBe(true);
  });

  it('is idempotent (re-assembling does not throw)', () => {
    expect(() => assembleRelease({ unpackedDir: unpacked, installerDir: installer, readmePath: readme, outDir: out })).not.toThrow();
  });
});
```

- [ ] **Step 2: Run it, verify it fails**

Run: `npx vitest run test/assemble-release.test.js`
Expected: FAIL — `scripts/build-release.js` / `assembleRelease` does not exist.

- [ ] **Step 3a: Implement `scripts/build-release.js`**

Create `scripts/build-release.js`:

```js
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

// Pure-ish: copy the unpacked app + installer scripts + README into outDir.
function assembleRelease({ unpackedDir, installerDir, readmePath, outDir }) {
  fs.mkdirSync(outDir, { recursive: true });
  fs.cpSync(unpackedDir, outDir, { recursive: true });
  fs.copyFileSync(path.join(installerDir, 'install.ps1'), path.join(outDir, 'install.ps1'));
  fs.copyFileSync(path.join(installerDir, 'uninstall.ps1'), path.join(outDir, 'uninstall.ps1'));
  fs.copyFileSync(readmePath, path.join(outDir, 'README-release.md'));
}

function main() {
  const repo = path.join(__dirname, '..');
  const unpackedDir = path.join(repo, 'dist', 'win-unpacked');
  const installerDir = path.join(repo, 'installer');
  const readmePath = path.join(repo, 'installer', 'README-release.md');
  const bundleDir = path.join(repo, 'release', 'LaunchpadSControl');
  const zipPath = path.join(repo, 'release', 'LaunchpadSControl.zip');

  console.log('› electron-builder --dir');
  execFileSync('npx', ['electron-builder', '--dir'], { cwd: repo, stdio: 'inherit', shell: true });

  if (!fs.existsSync(unpackedDir)) {
    throw new Error(`Build output not found: ${unpackedDir}`);
  }

  console.log('› assembling release bundle');
  fs.rmSync(bundleDir, { recursive: true, force: true });
  assembleRelease({ unpackedDir, installerDir, readmePath, outDir: bundleDir });

  console.log('› zipping');
  fs.rmSync(zipPath, { force: true });
  execFileSync('pwsh', ['-NoProfile', '-Command',
    `Compress-Archive -Path '${bundleDir}\\*' -DestinationPath '${zipPath}' -Force`],
    { stdio: 'inherit' });

  console.log(`✓ Release: ${zipPath}`);
}

if (require.main === module) main();

module.exports = { assembleRelease };
```

NOTE: the test imports `assembleRelease` via ESM `import` from a CommonJS module — Vitest's interop exposes named exports from `module.exports`, so `import { assembleRelease } from '../scripts/build-release.js'` works (same pattern the repo uses for default exports).

- [ ] **Step 3b: Add electron-builder config + scripts to `package.json`**

In `package.json`, add to `"scripts"`:

```json
    "dist": "electron-builder --dir",
    "release": "node scripts/build-release.js",
```

Add `"electron-builder": "^25.1.8"` to `devDependencies`.

Add a top-level `"build"` block:

```json
  "build": {
    "appId": "com.adelincusman.launchpad-s-control",
    "productName": "LaunchpadSControl",
    "directories": { "output": "dist" },
    "files": ["src/**/*", "package.json"],
    "win": {
      "target": "dir",
      "icon": "src/renderer/icon.ico"
    }
  },
```

Then install the new dev dependency:

Run: `npm install`
Expected: electron-builder added; lockfile updated.

- [ ] **Step 4: Run it, verify pass + full suite**

Run: `npx vitest run test/assemble-release.test.js`
Expected: PASS (2 tests).
Run: `npm test`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json scripts/build-release.js test/assemble-release.test.js
git commit -m "feat: electron-builder dir target + release assembly script"
```

---

### Task 4: Release README + end-to-end build verification

**Files:**
- Create: `installer/README-release.md`
- Modify: `README.md`

**Interfaces:**
- Consumes: everything above (Tasks 1-3).
- Produces: user-facing install docs in the bundle and a project README section.

- [ ] **Step 1: Write the release README**

Create `installer/README-release.md`:

```markdown
# Launchpad S Control — Instalare

Aplicație de fundal cu iconiță în system tray, pornire automată la login.
Instalare per-utilizator, fără drepturi de administrator. Windows only.

## Instalare / Actualizare

1. Dezarhivează `LaunchpadSControl.zip`.
2. Click dreapta pe `install.ps1` → „Run with PowerShell".
   Sau dintr-un terminal: `pwsh -ExecutionPolicy Bypass -File .\install.ps1`

Instalează în `%LOCALAPPDATA%\LaunchpadSControl` și pornește automat la login
(minimizat în tray). Rularea din nou **actualizează** binarele și **păstrează**
profilurile/maparile/animațiile din `%APPDATA%\launchpad-s-control`.

## Dezinstalare

`pwsh -ExecutionPolicy Bypass -File .\uninstall.ps1`

Păstrează configurările implicit. Pentru ștergere completă:
`pwsh -ExecutionPolicy Bypass -File .\uninstall.ps1 -PurgeConfig`

## Utilizare

Iconiță în tray: click pentru a arăta/ascunde fereastra; meniu contextual cu
„Deschide" și „Ieșire". Închiderea ferestrei o ascunde în tray (app-ul rămâne
pornit). Ieșire reală din meniul tray.
```

- [ ] **Step 2: Add a section to the project README**

In `README.md`, add this section right before `## Arhitectura`:

```markdown
## Instalare ca aplicație de fundal (tray + autostart)

Aplicația poate rula în fundal cu iconiță în system tray și pornire automată
la login (per-utilizator, fără admin, Windows).

- Build release: `npm run release` → produce `release/LaunchpadSControl.zip`
  (app-ul + `install.ps1` + `uninstall.ps1` + README).
- Instalare/actualizare: rulează `install.ps1` (idempotent — păstrează configul
  din `%APPDATA%\launchpad-s-control`, actualizează doar binarele).
- Dezinstalare: `uninstall.ps1` (config păstrat; `-PurgeConfig` pentru ștergere).
- Tray: click = arată/ascunde fereastra; „Ieșire" din meniu = quit real;
  închiderea ferestrei o ascunde în tray.

```

- [ ] **Step 3: End-to-end build verification (manual)**

Run: `npm run release`
Expected: electron-builder rebuilds native deps and produces `dist/win-unpacked/LaunchpadSControl.exe`; the script assembles `release/LaunchpadSControl/` containing the app plus `install.ps1`, `uninstall.ps1`, `README-release.md`; and writes `release/LaunchpadSControl.zip`.

If the native rebuild of `@nut-tree-fork/nut-js` fails under electron-builder, run `npm run rebuild` first, then retry `npm run release`; record the working sequence in `installer/README-release.md` if an extra step is needed.

Then verify the install round-trip against temp dirs (no system changes):

Run:
```
pwsh -NoProfile -File installer/install.ps1 -InstallRoot $env:TEMP\lp-it\install -ConfigRoot $env:TEMP\lp-it\config -RunKeyPath 'HKCU:\Software\LaunchpadSControlManual\Run' -StartMenuDir $env:TEMP\lp-it\sm -Source dist/win-unpacked -NoLaunch
```
Expected: `install` dir populated, prints "instalat". Re-run → prints "actualizat (config pastrat)".
Cleanup: `pwsh -NoProfile -File installer/uninstall.ps1 -InstallRoot $env:TEMP\lp-it\install -ConfigRoot $env:TEMP\lp-it\config -RunKeyPath 'HKCU:\Software\LaunchpadSControlManual\Run' -StartMenuDir $env:TEMP\lp-it\sm -PurgeConfig` and `Remove-Item 'HKCU:\Software\LaunchpadSControlManual' -Recurse -Force`.

- [ ] **Step 4: Full suite + commit**

Run: `npm test`
Expected: all PASS.

```bash
git add installer/README-release.md README.md
git commit -m "docs: release README + install instructions"
```

---

## Self-Review notes

- **Spec coverage:** tray + close-to-tray + single-instance + `--hidden` (Task 1); per-user idempotent install/uninstall, HKCU autostart, config preservation, `-PurgeConfig` (Task 2); electron-builder `dir` + release bundle with both scripts (Task 3); release/project docs + e2e build verification (Task 4). Spec's `src/shared/install-config.js` helper is intentionally dropped (see plan intro): it would be tested-but-unused since the PowerShell scripts cannot call it at install time; the autostart command + paths are verified directly on the real artifact by the Task 2 integration test.
- **Type consistency:** exe name `LaunchpadSControl.exe`, install dir `%LOCALAPPDATA%\LaunchpadSControl`, config dir `%APPDATA%\launchpad-s-control`, Run value name `LaunchpadSControl`, and autostart command `"<exe>" --hidden` are identical across main.js (Task 1), the scripts (Task 2), the build config (Task 3), and the docs (Task 4). `assembleRelease({ unpackedDir, installerDir, readmePath, outDir })` signature matches between implementation and test.
- **Testing reality:** main-process tray code and the electron-builder invocation are runtime/heavy and use source-text guards + manual verification (consistent with existing `renderer-*` tests); the genuinely automatable logic (install idempotency, release assembly) has real integration/unit tests.
