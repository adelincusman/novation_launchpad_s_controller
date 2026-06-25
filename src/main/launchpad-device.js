const { EventEmitter } = require('events');
const { gridToNote, sceneToNote, topToCC, decodeNote, decodeCC } = require('../shared/layout');
const { encodeColor } = require('../shared/colors');

class LaunchpadDevice extends EventEmitter {
  constructor(midiService) {
    super();
    this.midi = midiService;
    this.midi.on('noteon', (m) => this._handleNote(m.note, m.velocity));
    this.midi.on('noteoff', (m) => this._handleNote(m.note, 0));
    this.midi.on('cc', (m) => this._handleCC(m.controller, m.value));
  }

  setPad(x, y, color) {
    this.midi.send('noteon', { note: gridToNote(x, y), velocity: encodeColor(color), channel: 0 });
    this.emit('led', { type: 'grid', x, y, color });
  }

  setScene(i, color) {
    this.midi.send('noteon', { note: sceneToNote(i), velocity: encodeColor(color), channel: 0 });
    this.emit('led', { type: 'scene', i, color });
  }

  setTop(i, color) {
    this.midi.send('cc', { controller: topToCC(i), value: encodeColor(color), channel: 0 });
    this.emit('led', { type: 'top', i, color });
  }

  reset() {
    this.midi.send('cc', { controller: 0, value: 0, channel: 0 });
    this.emit('led', { type: 'reset' });
  }

  _handleNote(note, velocity) {
    const decoded = decodeNote(note);
    if (!decoded) return;
    this.emit(velocity > 0 ? 'press' : 'release', decoded);
  }

  _handleCC(controller, value) {
    const decoded = decodeCC(controller);
    if (!decoded) return;
    this.emit(value > 0 ? 'press' : 'release', decoded);
  }
}

module.exports = LaunchpadDevice;
