import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import AnimationStore from '../src/main/animation-store.js';

let dir;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-anim-')); });
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

const anim = (name) => ({ name, version: 1, loop: false, frames: [{ grid: Array(64).fill({ r: 0, g: 0 }), durationMs: 10 }] });

describe('AnimationStore', () => {
  it('round-trips a saved animation and lists it', () => {
    const store = new AnimationStore(dir);
    store.save(anim('My Anim'));
    expect(store.load('My Anim')).toEqual(anim('My Anim'));
    expect(store.list()).toEqual(['My Anim']);
  });

  it('lists names sorted and skips corrupt JSON', () => {
    const store = new AnimationStore(dir);
    store.save(anim('B'));
    store.save(anim('A'));
    fs.writeFileSync(path.join(dir, 'Broken.json'), '{ not json');
    expect(store.list()).toEqual(['A', 'B']);
  });

  it('deletes an animation', () => {
    const store = new AnimationStore(dir);
    store.save(anim('Gone'));
    store.delete('Gone');
    expect(store.list()).toEqual([]);
  });

  it('rejects an invalid name on save', () => {
    const store = new AnimationStore(dir);
    expect(() => store.save(anim('../evil'))).toThrow();
    expect(() => store.save(anim('a/b'))).toThrow();
    expect(() => store.save(anim(''))).toThrow();
  });

  it('rejects traversal names on load and delete', () => {
    const store = new AnimationStore(dir);
    expect(() => store.load('../evil')).toThrow();
    expect(() => store.delete('a\\b')).toThrow();
  });

  it('load throws for a missing animation', () => {
    const store = new AnimationStore(dir);
    expect(() => store.load('Nope')).toThrow();
  });

  it('delete is a no-op for an absent animation', () => {
    const store = new AnimationStore(dir);
    expect(() => store.delete('Nope')).not.toThrow();
  });
});
