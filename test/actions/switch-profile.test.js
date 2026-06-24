import { describe, it, expect, vi } from 'vitest';
import registry from '../../src/main/actions/index.js';

const AMBER = { r: 3, g: 3 };

describe('switchProfile', () => {
  it('idleColor returns its color', () => {
    expect(registry.switchProfile.idleColor({ direction: 'next', color: AMBER })).toEqual(AMBER);
  });
  it('cycles the engine in the configured direction on press', () => {
    const engine = { cycle: vi.fn() };
    registry.switchProfile.onPress({ engine, params: { direction: 'next', color: AMBER }, state: {} });
    expect(engine.cycle).toHaveBeenCalledWith('next');
  });
});
