// test/mapping-engine.test.js
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventEmitter } from 'events';
import MappingEngine from '../src/main/mapping-engine.js';

const RED = { r: 3, g: 0 };
const GREEN = { r: 0, g: 3 };
const OFF = { r: 0, g: 0 };

function fakeDevice() {
  const d = new EventEmitter();
  d.setPad = vi.fn();
  d.setTop = vi.fn();
  d.setScene = vi.fn();
  d.reset = vi.fn();
  return d;
}

const registry = {
  staticColor: { idleColor: (p) => p.color, onPress: vi.fn(), onRelease: vi.fn() },
  momentary: {
    idleColor: (p) => p.idle,
    onPress: (ctx) => ctx.setLed(ctx.params.active),
    onRelease: (ctx) => ctx.setLed(ctx.params.idle),
  },
};

let device, profiles, executor, engine, active;
beforeEach(() => {
  vi.clearAllMocks();
  device = fakeDevice();
  active = {
    name: 'P', version: 1,
    bindings: {
      'grid:1,2': { type: 'staticColor', params: { color: RED } },
      'top:0': { type: 'momentary', params: { active: GREEN, idle: OFF } },
    },
  };
  profiles = { getActive: vi.fn(() => active), cycle: vi.fn(), setActive: vi.fn() };
  executor = { tapKey: vi.fn() };
  engine = new MappingEngine(device, registry, profiles, executor);
});

describe('applyProfile', () => {
  it('resets then paints idle colors per binding to the right target', () => {
    engine.applyProfile();
    expect(device.reset).toHaveBeenCalled();
    expect(device.setPad).toHaveBeenCalledWith(1, 2, RED);
    expect(device.setTop).toHaveBeenCalledWith(0, OFF);
  });
});

describe('routing', () => {
  it('routes a grid press to the bound handler', () => {
    engine.applyProfile();
    device.emit('press', { type: 'grid', x: 1, y: 2 });
    expect(registry.staticColor.onPress).toHaveBeenCalled();
  });

  it('momentary press/release paints active then idle on the pad', () => {
    engine.applyProfile();
    device.setTop.mockClear();
    device.emit('press', { type: 'top', i: 0 });
    expect(device.setTop).toHaveBeenLastCalledWith(0, GREEN);
    device.emit('release', { type: 'top', i: 0 });
    expect(device.setTop).toHaveBeenLastCalledWith(0, OFF);
  });

  it('ignores presses on unmapped pads', () => {
    engine.applyProfile();
    device.setPad.mockClear();
    device.emit('press', { type: 'grid', x: 7, y: 7 });
    expect(device.setPad).not.toHaveBeenCalled();
  });
});

describe('cycle', () => {
  it('cycles the profile manager then re-applies', () => {
    const applySpy = vi.spyOn(engine, 'applyProfile');
    engine.cycle('next');
    expect(profiles.cycle).toHaveBeenCalledWith('next');
    expect(applySpy).toHaveBeenCalled();
  });
});

describe('activeProfile cache', () => {
  it('does not call getActive on each press after applyProfile', () => {
    engine.applyProfile(); // caches activeProfile; getActive called once here
    const callsAfterApply = profiles.getActive.mock.calls.length;
    // emit several presses on a mapped pad
    device.emit('press', { type: 'grid', x: 1, y: 2 });
    device.emit('press', { type: 'grid', x: 1, y: 2 });
    device.emit('press', { type: 'grid', x: 1, y: 2 });
    // getActive should NOT have been called again for the individual presses
    expect(profiles.getActive).toHaveBeenCalledTimes(callsAfterApply);
  });
});

describe('activate', () => {
  it('calls setActive then repaints', () => {
    const applySpy = vi.spyOn(engine, 'applyProfile');
    engine.activate('X');
    expect(profiles.setActive).toHaveBeenCalledWith('X');
    expect(applySpy).toHaveBeenCalled();
  });
});

describe('launcher injection', () => {
  it('passes launcher into the handler ctx', () => {
    const captured = {};
    const reg = { probe: { idleColor: () => ({ r: 0, g: 0 }), onPress: (ctx) => { captured.launcher = ctx.launcher; captured.sleep = ctx.sleep; } } };
    const prof = { getActive: () => ({ name: 'P', bindings: { 'grid:0,0': { type: 'probe', params: {} } } }) };
    const launcher = { open: () => {} };
    const dev = fakeDevice();
    const eng = new MappingEngine(dev, reg, prof, {}, launcher);
    eng.applyProfile();
    dev.emit('press', { type: 'grid', x: 0, y: 0 });
    expect(captured.launcher).toBe(launcher);
    expect(typeof captured.sleep).toBe('function');
  });
});
