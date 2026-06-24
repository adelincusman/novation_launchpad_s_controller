import { describe, it, expect, vi } from 'vitest';
import { EventEmitter } from 'events';
import MidiService from '../src/main/midi-service.js';

function makeFakeMidi(inputs, outputs) {
  const inputInstances = [];
  const sent = [];
  class FakeInput extends EventEmitter {
    constructor(name) { super(); this.name = name; inputInstances.push(this); }
    close() { this.closed = true; }
  }
  class FakeOutput {
    constructor(name) { this.name = name; }
    send(type, msg) { sent.push({ type, msg }); }
    close() { this.closed = true; }
  }
  return {
    getInputs: () => inputs,
    getOutputs: () => outputs,
    Input: FakeInput,
    Output: FakeOutput,
    _inputInstances: inputInstances,
    _sent: sent,
  };
}

describe('findPort', () => {
  it('gaseste portul dupa nume partial', () => {
    const svc = new MidiService(makeFakeMidi([], []));
    expect(svc.findPort(['MIDI Thru', 'Launchpad S 1'])).toBe('Launchpad S 1');
  });
  it('undefined daca nu exista', () => {
    const svc = new MidiService(makeFakeMidi([], []));
    expect(svc.findPort(['Altceva'])).toBeUndefined();
  });
});

describe('connect', () => {
  it('false cand lipseste portul', () => {
    const svc = new MidiService(makeFakeMidi([], []));
    expect(svc.connect()).toBe(false);
    expect(svc.connected).toBe(false);
  });
  it('true cand exista portul si emite connected', () => {
    const midi = makeFakeMidi(['Launchpad S'], ['Launchpad S']);
    const svc = new MidiService(midi);
    const onConn = vi.fn();
    svc.on('connected', onConn);
    expect(svc.connect()).toBe(true);
    expect(svc.connected).toBe(true);
    expect(onConn).toHaveBeenCalledWith('Launchpad S');
  });
  it('retransmite noteon de la input', () => {
    const midi = makeFakeMidi(['Launchpad S'], ['Launchpad S']);
    const svc = new MidiService(midi);
    svc.connect();
    const onNote = vi.fn();
    svc.on('noteon', onNote);
    midi._inputInstances[0].emit('noteon', { note: 5, velocity: 127 });
    expect(onNote).toHaveBeenCalledWith({ note: 5, velocity: 127 });
  });
});

describe('send', () => {
  it('trimite prin output cand e conectat', () => {
    const midi = makeFakeMidi(['Launchpad S'], ['Launchpad S']);
    const svc = new MidiService(midi);
    svc.connect();
    svc.send('noteon', { note: 0, velocity: 15, channel: 0 });
    expect(midi._sent).toEqual([{ type: 'noteon', msg: { note: 0, velocity: 15, channel: 0 } }]);
  });
  it('nu arunca eroare cand e deconectat', () => {
    const svc = new MidiService(makeFakeMidi([], []));
    expect(() => svc.send('noteon', { note: 0 })).not.toThrow();
  });
});
