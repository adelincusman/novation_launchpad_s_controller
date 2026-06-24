const { EventEmitter } = require('events');

class MidiService extends EventEmitter {
  constructor(midi = require('easymidi'), deviceName = 'Launchpad S') {
    super();
    this.midi = midi;
    this.deviceName = deviceName;
    this.input = null;
    this.output = null;
    this.connected = false;
    this.portName = null;
    this.timer = null;
  }

  findPort(ports) {
    return ports.find((p) => p.includes(this.deviceName));
  }

  connect() {
    if (this.connected) return true;
    const inName = this.findPort(this.midi.getInputs());
    const outName = this.findPort(this.midi.getOutputs());
    if (!inName || !outName) return false;

    this.input = new this.midi.Input(inName);
    this.output = new this.midi.Output(outName);
    this.input.on('noteon', (m) => this.emit('noteon', m));
    this.input.on('noteoff', (m) => this.emit('noteoff', m));
    this.input.on('cc', (m) => this.emit('cc', m));

    this.connected = true;
    this.portName = inName;
    this.emit('connected', inName);
    return true;
  }

  disconnect() {
    if (!this.connected) return;
    try { this.input.removeAllListeners(); this.input.close(); this.output.close(); } catch (e) { /* ignore */ }
    this.input = null;
    this.output = null;
    this.connected = false;
    this.portName = null;
    this.emit('disconnected');
  }

  send(type, msg) {
    if (!this.connected) return;
    try {
      this.output.send(type, msg);
    } catch (e) {
      this.disconnect();
    }
  }

  startMonitoring(intervalMs = 2000) {
    this.stopMonitoring();
    this.timer = setInterval(() => {
      const present = !!this.findPort(this.midi.getInputs())
        && !!this.findPort(this.midi.getOutputs());
      if (present && !this.connected) this.connect();
      else if (!present && this.connected) this.disconnect();
    }, intervalMs);
  }

  stopMonitoring() {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
  }
}

module.exports = MidiService;
