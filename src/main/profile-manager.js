// src/main/profile-manager.js
const fs = require('fs');
const path = require('path');

const DEFAULT_PROFILE = { name: 'Default', version: 1, bindings: {} };

/**
 * Validate a profile name: must be non-empty, match ^[\w .-]+$,
 * must not be '.' or '..', and must contain no path separators.
 */
function validateName(name) {
  if (typeof name !== 'string' || name.length === 0) {
    throw new Error(`Invalid profile name: ${name}`);
  }
  if (!/^[\w .-]+$/.test(name)) {
    throw new Error(`Invalid profile name: ${name}`);
  }
  if (name === '.' || name === '..') {
    throw new Error(`Invalid profile name: ${name}`);
  }
  if (name.includes('/') || name.includes('\\')) {
    throw new Error(`Invalid profile name: ${name}`);
  }
}

class ProfileManager {
  constructor(dir) {
    this.dir = dir;
    this.activeName = null;
  }

  _file(name) {
    return path.join(this.dir, `${name}.json`);
  }

  init() {
    fs.mkdirSync(this.dir, { recursive: true });
    if (this.list().length === 0) {
      this.save(DEFAULT_PROFILE);
    }
    this.activeName = this.list()[0];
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
          console.warn(`[ProfileManager] skipping corrupt profile: ${name}`);
          return false;
        }
      })
      .sort();
  }

  load(name) {
    return JSON.parse(fs.readFileSync(this._file(name), 'utf8'));
  }

  save(profile) {
    validateName(profile.name);
    fs.mkdirSync(this.dir, { recursive: true });
    fs.writeFileSync(this._file(profile.name), JSON.stringify(profile, null, 2));
  }

  getActive() {
    try {
      return this.load(this.activeName);
    } catch (e) {
      this.activeName = 'Default';
      return this.load('Default');
    }
  }

  setActive(name) {
    try {
      this.load(name);
      this.activeName = name;
    } catch (e) {
      console.warn(`[ProfileManager] cannot activate ${name}, falling back to Default`);
      this.activeName = 'Default';
    }
    return this.activeName;
  }

  cycle(direction) {
    const names = this.list();
    const idx = names.indexOf(this.activeName);
    const delta = direction === 'prev' ? -1 : 1;
    const next = names[(idx + delta + names.length) % names.length];
    this.activeName = next;
    return next;
  }
}

module.exports = ProfileManager;
