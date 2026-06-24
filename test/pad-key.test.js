import { describe, it, expect } from 'vitest';
import { eventToKey, parseKey } from '../src/shared/pad-key.js';

describe('eventToKey', () => {
  it('encodes grid events', () => {
    expect(eventToKey({ type: 'grid', x: 3, y: 5 })).toBe('grid:3,5');
  });
  it('encodes top events', () => {
    expect(eventToKey({ type: 'top', i: 2 })).toBe('top:2');
  });
  it('encodes scene events', () => {
    expect(eventToKey({ type: 'scene', i: 7 })).toBe('scene:7');
  });

  it('throws on grid event missing x', () => {
    expect(() => eventToKey({ type: 'grid', y: 2 })).toThrow('Invalid pad event');
  });
  it('throws on grid event missing y', () => {
    expect(() => eventToKey({ type: 'grid', x: 1 })).toThrow('Invalid pad event');
  });
  it('throws on top event missing i', () => {
    expect(() => eventToKey({ type: 'top' })).toThrow('Invalid pad event');
  });
  it('throws on scene event missing i', () => {
    expect(() => eventToKey({ type: 'scene' })).toThrow('Invalid pad event');
  });
  it('throws on unknown event type', () => {
    expect(() => eventToKey({ type: 'bogus' })).toThrow('Invalid pad event');
  });
});

describe('parseKey', () => {
  it('parses grid keys', () => {
    expect(parseKey('grid:3,5')).toEqual({ type: 'grid', x: 3, y: 5 });
  });
  it('parses top keys', () => {
    expect(parseKey('top:2')).toEqual({ type: 'top', i: 2 });
  });
  it('parses scene keys', () => {
    expect(parseKey('scene:7')).toEqual({ type: 'scene', i: 7 });
  });
  it('round-trips every grid cell', () => {
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const ev = { type: 'grid', x, y };
        expect(parseKey(eventToKey(ev))).toEqual(ev);
      }
    }
  });

  it('throws on unknown type "bogus:0"', () => {
    expect(() => parseKey('bogus:0')).toThrow('Invalid pad key: bogus:0');
  });
  it('throws on key with no colon "grid"', () => {
    expect(() => parseKey('grid')).toThrow('Invalid pad key: grid');
  });
  it('throws on grid key missing y "grid:3"', () => {
    expect(() => parseKey('grid:3')).toThrow('Invalid pad key: grid:3');
  });
  it('throws on non-string key', () => {
    expect(() => parseKey(42)).toThrow('Invalid pad key: 42');
  });
});
