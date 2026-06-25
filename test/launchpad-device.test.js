import { describe, it, expect, vi } from 'vitest';
import { EventEmitter } from 'events';
import LaunchpadDevice from '../src/main/launchpad-device.js';
import { RED, GREEN } from '../src/shared/colors.js';

function makeFakeMidi() {
  const midi = new EventEmitter();
  midi.sent = [];
  midi.send = (type, msg) => midi.sent.push({ type, msg });
  return midi;
}

describe('comenzi LED', () => {
  it('setPad trimite noteon corect', () => {
    const midi = makeFakeMidi();
    const dev = new LaunchpadDevice(midi);
    dev.setPad(0, 0, RED);
    expect(midi.sent).toEqual([
      { type: 'noteon', msg: { note: 0, velocity: 15, channel: 0 } },
    ]);
  });
  it('setScene trimite noteon pe nota de scena', () => {
    const midi = makeFakeMidi();
    const dev = new LaunchpadDevice(midi);
    dev.setScene(0, GREEN);
    expect(midi.sent).toEqual([
      { type: 'noteon', msg: { note: 8, velocity: 60, channel: 0 } },
    ]);
  });
  it('setTop trimite cc', () => {
    const midi = makeFakeMidi();
    const dev = new LaunchpadDevice(midi);
    dev.setTop(0, RED);
    expect(midi.sent).toEqual([
      { type: 'cc', msg: { controller: 104, value: 15, channel: 0 } },
    ]);
  });
  it('reset trimite cc 0 0', () => {
    const midi = makeFakeMidi();
    const dev = new LaunchpadDevice(midi);
    dev.reset();
    expect(midi.sent).toEqual([
      { type: 'cc', msg: { controller: 0, value: 0, channel: 0 } },
    ]);
  });
});

describe('oglindire LED (eveniment led pentru UI)', () => {
  it('setPad emite led cu coordonatele și culoarea grilei', () => {
    const dev = new LaunchpadDevice(makeFakeMidi());
    const led = vi.fn();
    dev.on('led', led);
    dev.setPad(3, 5, RED);
    expect(led).toHaveBeenCalledWith({ type: 'grid', x: 3, y: 5, color: RED });
  });
  it('setScene emite led pentru butonul de scenă', () => {
    const dev = new LaunchpadDevice(makeFakeMidi());
    const led = vi.fn();
    dev.on('led', led);
    dev.setScene(2, GREEN);
    expect(led).toHaveBeenCalledWith({ type: 'scene', i: 2, color: GREEN });
  });
  it('setTop emite led pentru butonul de sus', () => {
    const dev = new LaunchpadDevice(makeFakeMidi());
    const led = vi.fn();
    dev.on('led', led);
    dev.setTop(1, RED);
    expect(led).toHaveBeenCalledWith({ type: 'top', i: 1, color: RED });
  });
  it('reset emite led de tip reset', () => {
    const dev = new LaunchpadDevice(makeFakeMidi());
    const led = vi.fn();
    dev.on('led', led);
    dev.reset();
    expect(led).toHaveBeenCalledWith({ type: 'reset' });
  });
});

describe('evenimente de intrare', () => {
  it('noteon cu velocity>0 emite press pe grila', () => {
    const midi = makeFakeMidi();
    const dev = new LaunchpadDevice(midi);
    const onPress = vi.fn();
    dev.on('press', onPress);
    midi.emit('noteon', { note: 0, velocity: 127 });
    expect(onPress).toHaveBeenCalledWith({ type: 'grid', x: 0, y: 0 });
  });
  it('noteon cu velocity 0 emite release', () => {
    const midi = makeFakeMidi();
    const dev = new LaunchpadDevice(midi);
    const onRelease = vi.fn();
    dev.on('release', onRelease);
    midi.emit('noteon', { note: 0, velocity: 0 });
    expect(onRelease).toHaveBeenCalledWith({ type: 'grid', x: 0, y: 0 });
  });
  it('noteoff emite release', () => {
    const midi = makeFakeMidi();
    const dev = new LaunchpadDevice(midi);
    const onRelease = vi.fn();
    dev.on('release', onRelease);
    midi.emit('noteoff', { note: 16, velocity: 0 });
    expect(onRelease).toHaveBeenCalledWith({ type: 'grid', x: 0, y: 1 });
  });
  it('cc top button emite press', () => {
    const midi = makeFakeMidi();
    const dev = new LaunchpadDevice(midi);
    const onPress = vi.fn();
    dev.on('press', onPress);
    midi.emit('cc', { controller: 104, value: 127 });
    expect(onPress).toHaveBeenCalledWith({ type: 'top', i: 0 });
  });
});
