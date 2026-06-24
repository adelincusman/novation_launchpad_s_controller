import { describe, it, expect } from 'vitest';
import {
  encodeColor, OFF, RED, GREEN, AMBER, YELLOW,
} from '../src/shared/colors.js';

describe('encodeColor', () => {
  it('off = 12 (flag copy+clear)', () => expect(encodeColor(OFF)).toBe(12));
  it('rosu plin = 15', () => expect(encodeColor(RED)).toBe(15));
  it('verde plin = 60', () => expect(encodeColor(GREEN)).toBe(60));
  it('amber plin = 63', () => expect(encodeColor(AMBER)).toBe(63));
  it('galben = 62', () => expect(encodeColor(YELLOW)).toBe(62));
  it('formula generala 16*g + r + 12', () => {
    expect(encodeColor({ r: 1, g: 2 })).toBe(16 * 2 + 1 + 12);
  });
});
