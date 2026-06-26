import { describe, it, expect } from 'vitest';
import stateColor from '../../src/main/claude/state-color.js';

describe('stateColor', () => {
  it('maps working to amber', () => { expect(stateColor('working')).toEqual({ r: 3, g: 3 }); });
  it('maps waiting to red', () => { expect(stateColor('waiting')).toEqual({ r: 3, g: 0 }); });
  it('maps done to green', () => { expect(stateColor('done')).toEqual({ r: 0, g: 3 }); });
  it('maps off/unknown to OFF', () => {
    expect(stateColor('off')).toEqual({ r: 0, g: 0 });
    expect(stateColor('bogus')).toEqual({ r: 0, g: 0 });
  });
});
