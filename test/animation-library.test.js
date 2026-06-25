import { describe, it, expect } from 'vitest';
import library from '../src/main/animation-library.js';

const NAMES = ['pulse', 'rainbow', 'rowSweep', 'sparkle', 'wave'];

describe('AnimationLibrary', () => {
  it('lists all built-in names sorted', () => {
    expect(library.list()).toEqual(NAMES);
  });

  it('returns null for an unknown name', () => {
    expect(library.get('nope')).toBeNull();
  });

  it.each(NAMES)('produces a well-formed animation: %s', (name) => {
    const anim = library.get(name);
    expect(anim.name).toBe(name);
    expect(anim.version).toBe(1);
    expect(typeof anim.loop).toBe('boolean');
    expect(anim.frames.length).toBeGreaterThan(0);
    for (const frame of anim.frames) {
      expect(frame.grid).toHaveLength(64);
      expect(frame.durationMs).toBeGreaterThan(0);
      for (const c of frame.grid) {
        expect(c.r).toBeGreaterThanOrEqual(0);
        expect(c.r).toBeLessThanOrEqual(3);
        expect(c.g).toBeGreaterThanOrEqual(0);
        expect(c.g).toBeLessThanOrEqual(3);
      }
    }
  });
});
