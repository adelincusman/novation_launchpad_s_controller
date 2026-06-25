import { describe, it, expect, vi } from 'vitest';
import registry from '../../src/main/actions/index.js';

const GREEN = { r: 0, g: 3 };

describe('launch', () => {
  it('idleColor returns its color', () => {
    expect(registry.launch.idleColor({ target: 'x', color: GREEN })).toEqual(GREEN);
  });
  it('opens the target once on press', () => {
    const launcher = { open: vi.fn() };
    const setLed = vi.fn();
    registry.launch.onPress({ setLed, launcher, params: { target: 'https://x', color: GREEN }, state: {} });
    expect(launcher.open).toHaveBeenCalledTimes(1);
    expect(launcher.open).toHaveBeenCalledWith('https://x');
    expect(setLed).toHaveBeenCalledWith(GREEN);
  });
});
