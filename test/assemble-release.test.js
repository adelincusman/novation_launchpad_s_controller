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
