import { describe, it, expect, vi } from 'vitest';
import registry from '../../src/main/actions/index.js';

const RED = { r: 3, g: 0 };
const GREEN = { r: 0, g: 3 };
const OFF = { r: 0, g: 0 };

describe('staticColor', () => {
  it('idleColor returns its color', () => {
    expect(registry.staticColor.idleColor({ color: RED })).toEqual(RED);
  });
  it('onPress does nothing', () => {
    const setLed = vi.fn();
    registry.staticColor.onPress({ setLed, params: { color: RED }, state: {} });
    expect(setLed).not.toHaveBeenCalled();
  });
});

describe('toggle', () => {
  it('idleColor returns off', () => {
    expect(registry.toggle.idleColor({ on: GREEN, off: OFF })).toEqual(OFF);
  });
  it('flips state and lights on then off across two presses', () => {
    const setLed = vi.fn();
    const state = {};
    const ctx = { setLed, params: { on: GREEN, off: OFF }, state };
    registry.toggle.onPress(ctx);
    expect(state.on).toBe(true);
    expect(setLed).toHaveBeenLastCalledWith(GREEN);
    registry.toggle.onPress(ctx);
    expect(state.on).toBe(false);
    expect(setLed).toHaveBeenLastCalledWith(OFF);
  });
});

describe('momentary', () => {
  it('idleColor returns idle', () => {
    expect(registry.momentary.idleColor({ active: RED, idle: OFF })).toEqual(OFF);
  });
  it('lights active on press and idle on release', () => {
    const setLed = vi.fn();
    const ctx = { setLed, params: { active: RED, idle: OFF }, state: {} };
    registry.momentary.onPress(ctx);
    expect(setLed).toHaveBeenLastCalledWith(RED);
    registry.momentary.onRelease(ctx);
    expect(setLed).toHaveBeenLastCalledWith(OFF);
  });
});
