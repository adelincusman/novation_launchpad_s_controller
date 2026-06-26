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
