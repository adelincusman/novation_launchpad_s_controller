import { describe, it, expect, vi } from 'vitest';
import registry from '../../src/main/actions/index.js';

const GREEN = { r: 0, g: 3 };

describe('typeText', () => {
  it('idleColor returns its color', () => {
    expect(registry.typeText.idleColor({ text: 'hi', color: GREEN })).toEqual(GREEN);
  });
  it('types the configured text once on press', () => {
    const executor = { typeText: vi.fn() };
    const setLed = vi.fn();
    registry.typeText.onPress({ setLed, executor, params: { text: 'Salut', color: GREEN }, state: {} });
    expect(executor.typeText).toHaveBeenCalledTimes(1);
    expect(executor.typeText).toHaveBeenCalledWith('Salut');
    expect(setLed).toHaveBeenCalledWith(GREEN);
  });
});
