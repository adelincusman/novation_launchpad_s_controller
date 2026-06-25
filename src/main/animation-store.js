const fs = require('fs');
const path = require('path');

function validateName(name) {
  if (typeof name !== 'string' || name.length === 0) throw new Error(`Invalid animation name: ${name}`);
  if (name === '.' || name === '..') throw new Error(`Invalid animation name: ${name}`);
  if (name.includes('/') || name.includes('\\')) throw new Error(`Invalid animation name: ${name}`);
  if (!/^[\w .-]+$/.test(name)) throw new Error(`Invalid animation name: ${name}`);
}

class AnimationStore {
  constructor(dir) {
    this.dir = dir;
  }

  _file(name) {
    return path.join(this.dir, `${name}.json`);
  }

  list() {
    let entries;
    try {
      entries = fs.readdirSync(this.dir);
    } catch (e) {
      return [];
    }
    return entries
      .filter((f) => f.endsWith('.json'))
      .map((f) => f.slice(0, -5))
      .filter((name) => {
        try {
          JSON.parse(fs.readFileSync(this._file(name), 'utf8'));
          return true;
        } catch (e) {
          console.warn(`[AnimationStore] skipping corrupt animation: ${name}`);
          return false;
        }
      })
      .sort();
  }

  load(name) {
    validateName(name);
    return JSON.parse(fs.readFileSync(this._file(name), 'utf8'));
  }

  save(animation) {
    validateName(animation.name);
    fs.mkdirSync(this.dir, { recursive: true });
    fs.writeFileSync(this._file(animation.name), JSON.stringify(animation, null, 2));
  }

  delete(name) {
    validateName(name);
    fs.rmSync(this._file(name), { force: true });
  }
}

module.exports = AnimationStore;
