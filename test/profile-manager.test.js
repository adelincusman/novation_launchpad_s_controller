// test/profile-manager.test.js
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import ProfileManager from '../src/main/profile-manager.js';

let dir;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-profiles-'));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('ProfileManager', () => {
  it('creates a Default profile on init when empty', () => {
    const pm = new ProfileManager(dir);
    pm.init();
    expect(pm.list()).toEqual(['Default']);
    expect(pm.getActive()).toEqual({ name: 'Default', version: 1, bindings: {} });
  });

  it('round-trips a saved profile', () => {
    const pm = new ProfileManager(dir);
    pm.init();
    const profile = { name: 'Coding', version: 1, bindings: { 'grid:0,0': { type: 'staticColor', params: { color: { r: 3, g: 0 } } } } };
    pm.save(profile);
    expect(pm.load('Coding')).toEqual(profile);
    expect(pm.list()).toEqual(['Coding', 'Default']);
  });

  it('cycles through profiles with wrap-around', () => {
    const pm = new ProfileManager(dir);
    pm.init();
    pm.save({ name: 'A', version: 1, bindings: {} });
    pm.save({ name: 'B', version: 1, bindings: {} });
    // list = ['A','B','Default'], active = 'Default'
    expect(pm.cycle('next')).toBe('A');
    expect(pm.cycle('next')).toBe('B');
    expect(pm.cycle('prev')).toBe('A');
  });

  it('skips a corrupt profile file in list and falls back to Default on setActive', () => {
    const pm = new ProfileManager(dir);
    pm.init();
    fs.writeFileSync(path.join(dir, 'Broken.json'), '{ not valid json');
    expect(pm.list()).toEqual(['Default']);
    pm.setActive('Broken');
    expect(pm.activeName).toBe('Default');
  });
});
