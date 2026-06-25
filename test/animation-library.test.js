import { describe, it, expect } from 'vitest';
import library from '../src/main/animation-library.js';

const NAMES = ['pulse', 'rainbow', 'raindrop', 'rowSweep', 'sparkle', 'vumeter', 'wave'];

const hasCell = (anim, pred) => anim.frames.some((f) => f.grid.some(pred));

describe('AnimationLibrary', () => {
  it('lists all built-in names sorted', () => {
    expect(library.list()).toEqual(NAMES);
  });

  it('returns null for an unknown name', () => {
    expect(library.get('nope')).toBeNull();
  });

  it('raindrop loops and lights green droplets', () => {
    const anim = library.get('raindrop');
    expect(anim.loop).toBe(true);
    expect(anim.frames.length).toBeGreaterThan(1);
    expect(hasCell(anim, (c) => c.g > 0 && c.r === 0)).toBe(true); // green drops
  });

  it('vumeter loops and spans green-to-red levels', () => {
    const anim = library.get('vumeter');
    expect(anim.loop).toBe(true);
    expect(anim.frames.length).toBeGreaterThan(1);
    expect(hasCell(anim, (c) => c.g === 3 && c.r === 0)).toBe(true); // green low levels
    expect(hasCell(anim, (c) => c.r === 3 && c.g === 0)).toBe(true); // red peaks
  });

  it('vumeter has a sharp bass kick, not a gentle wave', () => {
    const anim = library.get('vumeter');
    const colHeight = (fr, x) => fr.grid.filter((c, i) => i % 8 === x && (c.r || c.g)).length;
    let maxJump = 0;
    for (let i = 0; i < anim.frames.length; i++) {
      const a = colHeight(anim.frames[i], 0);
      const b = colHeight(anim.frames[(i + 1) % anim.frames.length], 0);
      maxJump = Math.max(maxJump, Math.abs(a - b));
    }
    expect(maxJump).toBeGreaterThanOrEqual(4); // a kick transient, not a smooth sine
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
