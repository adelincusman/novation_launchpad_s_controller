import { describe, it, expect } from 'vitest';
import badgeGlyph from '../src/shared/badge-glyph.js';

describe('badgeGlyph', () => {
  it('maps each known action type to its glyph', () => {
    expect(badgeGlyph('staticColor')).toBe('■');
    expect(badgeGlyph('toggle')).toBe('⇄');
    expect(badgeGlyph('momentary')).toBe('↧');
    expect(badgeGlyph('sendKey')).toBe('K');
    expect(badgeGlyph('switchProfile')).toBe('P');
    expect(badgeGlyph('launch')).toBe('L');
    expect(badgeGlyph('typeText')).toBe('T');
    expect(badgeGlyph('runMacro')).toBe('M');
    expect(badgeGlyph('playAnimation')).toBe('A');
    expect(badgeGlyph('claudeDevInstance')).toBe('C');
  });

  it('falls back to ● for unknown or empty type', () => {
    expect(badgeGlyph('bogus')).toBe('●');
    expect(badgeGlyph('')).toBe('●');
    expect(badgeGlyph(undefined)).toBe('●');
  });
});
