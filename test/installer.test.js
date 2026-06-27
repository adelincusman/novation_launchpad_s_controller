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
    expect(fs.existsSync(path.join(installRoot, 'LaunchpadSControl.exe'))).toBe(true);
    expect(runValue()).toBe(`"${path.join(installRoot, 'LaunchpadSControl.exe')}" --hidden`);
    expect(fs.readFileSync(path.join(configRoot, 'profiles.json'), 'utf8')).toContain('keep');
  });

  it('re-running is idempotent and preserves config (update path)', () => {
    pwsh(installPs, [...common(), '-Source', source, '-NoLaunch']);
    expect(fs.existsSync(path.join(installRoot, 'app-marker.txt'))).toBe(true);
    expect(fs.readFileSync(path.join(configRoot, 'profiles.json'), 'utf8')).toContain('keep');
    expect(runValue()).toBe(`"${path.join(installRoot, 'LaunchpadSControl.exe')}" --hidden`);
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

// Regression: the release bundle is FLAT — app files sit next to install.ps1,
// with no win-unpacked subfolder. Running install.ps1 with no -Source must use
// the script's own folder as the source (this is exactly how a user runs it).
describe.skipIf(!isWin)('install.ps1 default -Source on a flat release bundle', () => {
  let bundle, targets, root2, cfg2, sm2;
  const RUN_KEY2 = 'HKCU:\\Software\\LaunchpadSControlTest2\\Run';

  beforeAll(() => {
    if (!isWin) return;
    bundle = fs.mkdtempSync(path.join(os.tmpdir(), 'lpsb-'));
    // Install targets live OUTSIDE the bundle (as on a real machine: %LOCALAPPDATA%).
    targets = fs.mkdtempSync(path.join(os.tmpdir(), 'lpst-'));
    root2 = path.join(targets, 'install');
    cfg2 = path.join(targets, 'config');
    sm2 = path.join(targets, 'sm');
    // Flat bundle: the real install.ps1 + app payload side by side (no win-unpacked).
    fs.copyFileSync(installPs, path.join(bundle, 'install.ps1'));
    fs.writeFileSync(path.join(bundle, 'LaunchpadSControl.exe'), '');
    fs.writeFileSync(path.join(bundle, 'app-marker.txt'), 'payload');
  });

  afterAll(() => {
    if (!isWin) return;
    try { execFileSync('pwsh', ['-NoProfile', '-Command',
      "Remove-Item -Path 'HKCU:\\Software\\LaunchpadSControlTest2' -Recurse -Force -ErrorAction SilentlyContinue"]); } catch {}
    try { fs.rmSync(bundle, { recursive: true, force: true }); } catch {}
    try { fs.rmSync(targets, { recursive: true, force: true }); } catch {}
  });

  it('copies the app from the script folder when -Source is omitted', () => {
    pwsh(path.join(bundle, 'install.ps1'),
      ['-InstallRoot', root2, '-ConfigRoot', cfg2, '-RunKeyPath', RUN_KEY2, '-StartMenuDir', sm2, '-NoLaunch']);
    expect(fs.existsSync(path.join(root2, 'app-marker.txt'))).toBe(true);
    expect(fs.existsSync(path.join(root2, 'LaunchpadSControl.exe'))).toBe(true);
  });
});
