import { describe, it, expect } from 'vitest';
import {
  gridToNote, sceneToNote, topToCC, decodeNote, decodeCC,
} from '../src/shared/layout.js';

describe('gridToNote', () => {
  it('colt stanga-sus = 0', () => expect(gridToNote(0, 0)).toBe(0));
  it('colt dreapta-sus din grila = 7', () => expect(gridToNote(7, 0)).toBe(7));
  it('rand 1 coloana 0 = 16', () => expect(gridToNote(0, 1)).toBe(16));
  it('colt dreapta-jos = 119', () => expect(gridToNote(7, 7)).toBe(119));
});

describe('sceneToNote', () => {
  it('scena 0 = 8', () => expect(sceneToNote(0)).toBe(8));
  it('scena 7 = 120', () => expect(sceneToNote(7)).toBe(120));
});

describe('topToCC', () => {
  it('top 0 = 104', () => expect(topToCC(0)).toBe(104));
  it('top 7 = 111', () => expect(topToCC(7)).toBe(111));
});

describe('decodeNote (invers)', () => {
  it('round-trip grila', () => {
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        expect(decodeNote(gridToNote(x, y))).toEqual({ type: 'grid', x, y });
      }
    }
  });
  it('round-trip scena', () => {
    for (let i = 0; i < 8; i++) {
      expect(decodeNote(sceneToNote(i))).toEqual({ type: 'scene', i });
    }
  });
  it('nota necunoscuta = null', () => expect(decodeNote(9)).toBeNull());
});

describe('decodeCC', () => {
  it('CC 104 = top 0', () => expect(decodeCC(104)).toEqual({ type: 'top', i: 0 }));
  it('CC 111 = top 7', () => expect(decodeCC(111)).toEqual({ type: 'top', i: 7 }));
  it('CC necunoscut = null', () => expect(decodeCC(0)).toBeNull());
});
