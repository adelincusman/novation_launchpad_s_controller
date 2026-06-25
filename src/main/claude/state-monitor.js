const { EventEmitter } = require('events');
const fs = require('fs');
const path = require('path');

const KNOWN = new Set(['working', 'waiting', 'done']);

class InstanceStateMonitor extends EventEmitter {
  constructor(dir) {
    super();
    this.dir = dir;
    this.watcher = null;
  }

  start() {
    fs.mkdirSync(this.dir, { recursive: true });
    this.watcher = fs.watch(this.dir, (_event, filename) => {
      if (!filename || !filename.endsWith('.state')) return;
      const id = filename.slice(0, -'.state'.length);
      let word;
      try { word = fs.readFileSync(path.join(this.dir, filename), 'utf8').trim(); } catch (e) { return; }
      if (!KNOWN.has(word)) { console.warn(`[InstanceStateMonitor] unknown state '${word}' for ${id}`); return; }
      this.emit('change', { id, state: word });
    });
  }

  readNow(id) {
    try { return fs.readFileSync(path.join(this.dir, `${id}.state`), 'utf8').trim() || 'off'; }
    catch (e) { return 'off'; }
  }

  stop() { if (this.watcher) { this.watcher.close(); this.watcher = null; } }
}

module.exports = InstanceStateMonitor;
