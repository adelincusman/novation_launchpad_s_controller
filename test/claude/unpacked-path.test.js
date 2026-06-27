import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import unpackedPath from '../../src/main/claude/unpacked-path.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => fs.readFileSync(path.join(here, '..', '..', p), 'utf8');

describe('unpackedPath', () => {
  it('rewrites an in-asar path to app.asar.unpacked (backslashes)', () => {
    expect(unpackedPath('C:\\app\\resources\\app.asar\\src\\main\\claude\\launch-instance.ps1'))
      .toBe('C:\\app\\resources\\app.asar.unpacked\\src\\main\\claude\\launch-instance.ps1');
  });

  it('rewrites an in-asar path (forward slashes)', () => {
    expect(unpackedPath('/app/resources/app.asar/src/main/claude/focus-instance.ps1'))
      .toBe('/app/resources/app.asar.unpacked/src/main/claude/focus-instance.ps1');
  });

  it('is a no-op when the path is not inside an asar (dev)', () => {
    expect(unpackedPath('D:\\dev\\launchpad_s\\src\\main\\claude\\state-writer.js'))
      .toBe('D:\\dev\\launchpad_s\\src\\main\\claude\\state-writer.js');
  });
});

describe('externally-invoked helper scripts are unpacked and path-rewritten', () => {
  it('package.json asarUnpack includes the ps1 helpers + state-writer', () => {
    const pkg = JSON.parse(read('package.json'));
    const unpack = (pkg.build.asarUnpack || []).join(' ');
    expect(unpack).toMatch(/launch-instance\.ps1/);
    expect(unpack).toMatch(/focus-instance\.ps1/);
    expect(unpack).toMatch(/state-writer\.js/);
  });

  it('instance-manager and main rewrite their helper paths via unpackedPath', () => {
    const im = read('src/main/claude/instance-manager.js');
    expect(im).toMatch(/unpackedPath\(path\.join\(__dirname, 'launch-instance\.ps1'\)\)/);
    expect(im).toMatch(/unpackedPath\(path\.join\(__dirname, 'focus-instance\.ps1'\)\)/);
    const main = read('src/main/main.js');
    expect(main).toMatch(/unpacked-path/);
    expect(main).toMatch(/state-writer\.js/);
  });
});
