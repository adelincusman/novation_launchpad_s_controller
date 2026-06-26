// test/mapping-engine.test.js
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventEmitter } from 'events';
import MappingEngine from '../src/main/mapping-engine.js';
import AnimationPlayer from '../src/main/animation-player.js';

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

import { EventEmitter as EE2 } from 'events';
import instanceIdFn from '../src/main/claude/instance-id.js';

describe('claude-dev-instance state', () => {
  function build() {
    const device = fakeDevice();
    const active = { name: 'P', bindings: { 'grid:0,0': { type: 'claudeDevInstance', params: { dir: 'D:\\p' } } } };
    const profiles = { getActive: () => active, cycle: () => {}, setActive: () => {} };
    const registry = { claudeDevInstance: { idleColor: () => ({ r: 0, g: 0 }), onPress: () => {}, onRelease: () => {} } };
    const monitor = new EE2(); monitor.readNow = () => 'off';
    const instances = { isRunning: () => false };
    const engine = new MappingEngine(device, registry, profiles, {}, {}, null, undefined, instances, monitor);
    return { device, engine, monitor };
  }

  it('repaints the pad when the monitor reports a state change', () => {
    const { device, engine, monitor } = build();
    engine.applyProfile();
    device.setPad.mockClear();
    monitor.emit('change', { id: instanceIdFn('grid:0,0'), state: 'waiting' });
    expect(device.setPad).toHaveBeenCalledWith(0, 0, { r: 3, g: 0 }); // red
  });

  it('exposes instances + instanceId + padKey in ctx', () => {
    const device = fakeDevice();
    const captured = {};
    const registry = { probe: { idleColor: () => ({ r: 0, g: 0 }), onPress: (ctx) => { captured.id = ctx.instanceId; captured.key = ctx.padKey; captured.inst = ctx.instances; } } };
    const profiles = { getActive: () => ({ name: 'P', bindings: { 'grid:1,2': { type: 'probe', params: {} } } }) };
    const instances = { isRunning: () => false };
    const engine = new MappingEngine(device, registry, profiles, {}, {}, null, undefined, instances, null);
    engine.applyProfile();
    device.emit('press', { type: 'grid', x: 1, y: 2 });
    expect(captured.key).toBe('grid:1,2');
    expect(captured.id).toBe('grid-1-2');
    expect(captured.inst).toBe(instances);
  });
});

describe('claude-dev-instance lifecycle painting', () => {
  function buildEngine({ running, readNow }) {
    const painted = [];
    const device = { reset() {}, setPad: (x, y, c) => painted.push({ x, y, c }), setTop() {}, setScene() {}, on() {} };
    const profiles = { getActive: () => ({ name: 'p', bindings: { 'grid:0,0': { type: 'claudeDevInstance', params: {} } } }) };
    const registry = { claudeDevInstance: { idleColor: () => ({ r: 0, g: 0 }), onPress: () => {}, onRelease: () => {} } };
    const monitor = new EE2(); monitor.readNow = () => readNow;
    const instances = { isRunning: () => running };
    const engine = new MappingEngine(device, registry, profiles, {}, {}, null, undefined, instances, monitor);
    return { engine, painted };
  }

  it('applyProfile paints OFF when the instance is not running (ignores stale state file)', () => {
    const { engine, painted } = buildEngine({ running: false, readNow: 'working' });
    engine.applyProfile();
    const last = painted[painted.length - 1];
    expect(last.c).toEqual({ r: 0, g: 0 }); // off, not yellow
  });

  it('applyProfile paints the live state when the instance is running', () => {
    const { engine, painted } = buildEngine({ running: true, readNow: 'working' });
    engine.applyProfile();
    const last = painted[painted.length - 1];
    expect(last.c).toEqual({ r: 3, g: 3 }); // working = yellow
  });

  it('setInstanceState repaints the mapped pad', () => {
    const { engine, painted } = buildEngine({ running: true, readNow: 'done' });
    engine.applyProfile();
    painted.length = 0;
    engine.setInstanceState(instanceIdFn('grid:0,0'), 'off');
    expect(painted[painted.length - 1].c).toEqual({ r: 0, g: 0 });
  });
});

describe('animation mode', () => {
  const anim = { name: 'x', loop: false, frames: [{ grid: Array(64).fill({ r: 0, g: 3 }), durationMs: 5 }] };

  // A sleep that never resolves: the player paints the first frame then awaits
  // forever, so the animation stays "running" with no real timers, letting us
  // assert on engine state synchronously.
  const neverSleep = () => new Promise(() => {});

  function build() {
    const device = fakeDevice();
    const profiles = { getActive: () => ({ name: 'P', bindings: {} }), cycle: () => {}, setActive: () => {} };
    const animations = { get: (n) => (n === 'x' ? anim : null) };
    const engine = new MappingEngine(device, {}, profiles, {}, {}, animations, neverSleep);
    return { device, engine };
  }

  it('enters animation mode and exposes animations in ctx', () => {
    const { engine } = build();
    expect(engine.animation).toBeFalsy();
    // resolver is wired
    expect(engine.animations.get('x')).toBe(anim);
  });

  it('a press while animating stops the animation and repaints the profile, not routing the action', () => {
    const { device, engine } = build();
    engine.playAnimation(anim);
    expect(engine.animation).toBeTruthy();
    const stopSpy = vi.spyOn(engine.animation, 'stop');
    const applySpy = vi.spyOn(engine, 'applyProfile');
    device.emit('press', { type: 'grid', x: 0, y: 0 });
    expect(stopSpy).toHaveBeenCalled();
    expect(engine.animation).toBeNull();
    expect(applySpy).toHaveBeenCalled();
  });

  it('does not route a bound pad action while animating', () => {
    const device = fakeDevice();
    const probe = { idleColor: () => ({ r: 0, g: 0 }), onPress: vi.fn(), onRelease: vi.fn() };
    const profiles = { getActive: () => ({ name: 'P', bindings: { 'grid:0,0': { type: 'probe', params: {} } } }), cycle: () => {}, setActive: () => {} };
    const animations = { get: () => anim };
    const engine = new MappingEngine(device, { probe }, profiles, {}, {}, animations, neverSleep);
    engine.playAnimation(anim);
    device.emit('press', { type: 'grid', x: 0, y: 0 });
    expect(probe.onPress).not.toHaveBeenCalled(); // guard suppressed routing
    expect(engine.animation).toBeNull();
  });

  it('playAnimation is a no-op for an empty animation', () => {
    const { device, engine } = build();
    engine.playAnimation({ name: 'empty', loop: false, frames: [] });
    expect(engine.animation).toBeFalsy();
    expect(device.reset).not.toHaveBeenCalled();
  });

  it('starting a second animation stops the first', () => {
    const { engine } = build();
    engine.playAnimation(anim);
    const first = engine.animation;
    const stopSpy = vi.spyOn(first, 'stop');
    engine.playAnimation(anim);
    expect(stopSpy).toHaveBeenCalled();
  });

  it('applyProfile stops a running animation (profile switch / reconnect)', () => {
    const { engine } = build();
    engine.playAnimation(anim);
    const stopSpy = vi.spyOn(engine.animation, 'stop');
    engine.applyProfile();
    expect(stopSpy).toHaveBeenCalled();
    expect(engine.animation).toBeNull();
  });
});
