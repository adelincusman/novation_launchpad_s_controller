import { describe, it, expect, vi } from 'vitest';
import registry from '../../src/main/actions/index.js';

const GREEN = { r: 0, g: 3 };

describe('sendKey', () => {
  it('idleColor returns its color', () => {
    expect(registry.sendKey.idleColor({ key: 'F5', color: GREEN })).toEqual(GREEN);
  });
  it('taps the configured key exactly once on press', () => {
    const executor = { tapKey: vi.fn() };
    const setLed = vi.fn();
    registry.sendKey.onPress({ setLed, executor, params: { key: 'F5', color: GREEN }, state: {} });
    expect(executor.tapKey).toHaveBeenCalledTimes(1);
    expect(executor.tapKey).toHaveBeenCalledWith('F5');
  });
});
