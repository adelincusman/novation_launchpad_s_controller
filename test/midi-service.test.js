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
  it('cand output.send arunca, triggereaza disconnect si nu arunca (M1)', () => {
    class ThrowingOutput {
      constructor(name) { this.name = name; }
      send() { throw new Error('MIDI write error'); }
      close() { this.closed = true; }
    }
    class ThrowingInput extends EventEmitter {
      constructor(name) { super(); this.name = name; }
      close() { this.closed = true; }
    }
    const throwingMidi = {
      getInputs: () => ['Launchpad S'],
      getOutputs: () => ['Launchpad S'],
      Input: ThrowingInput,
      Output: ThrowingOutput,
    };
    const svc = new MidiService(throwingMidi);
    svc.connect();
    expect(() => svc.send('noteon', { note: 0, velocity: 64, channel: 0 })).not.toThrow();
    expect(svc.connected).toBe(false);
  });
});

describe('disconnect', () => {
  it('seteaza connected=false, portName=null si emite disconnected (I1-1)', () => {
    const midi = makeFakeMidi(['Launchpad S'], ['Launchpad S']);
    const svc = new MidiService(midi);
    svc.connect();
    const onDisconn = vi.fn();
    svc.on('disconnected', onDisconn);
    svc.disconnect();
    expect(svc.connected).toBe(false);
    expect(svc.portName).toBeNull();
    expect(onDisconn).toHaveBeenCalledOnce();
  });

  it('inchide input si output (closed=true) (I1-2)', () => {
    const midi = makeFakeMidi(['Launchpad S'], ['Launchpad S']);
    const svc = new MidiService(midi);
    svc.connect();
    const inputInstance = midi._inputInstances[0];
    const outputInstance = svc.output;
    svc.disconnect();
    expect(inputInstance.closed).toBe(true);
    expect(outputInstance.closed).toBe(true);
  });

  it('dupa disconnect, noteon de la vechiul input nu se mai propaga (I1-3, I2)', () => {
    const midi = makeFakeMidi(['Launchpad S'], ['Launchpad S']);
    const svc = new MidiService(midi);
    svc.connect();
    const onNote = vi.fn();
    svc.on('noteon', onNote);
    svc.disconnect();
    midi._inputInstances[0].emit('noteon', { note: 5, velocity: 127 });
    expect(onNote).not.toHaveBeenCalled();
  });
});
