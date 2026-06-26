// src/main/claude/instance-manager.js
const path = require('path');
const instanceId = require('./instance-id');

const SCRIPT = path.join(__dirname, 'open-instance.ps1');

class ClaudeInstanceManager {
  constructor(stateDir, runner) {
    this.stateDir = stateDir;
    this.runner = runner;
  }

  // Quote an argument for the cmd-shell command line; strip embedded double
  // quotes (dir/label/args are local config, not adversarial network input).
  _q(value) {
    return `"${String(value == null ? '' : value).replace(/"/g, '')}"`;
  }

  // Build the hidden wrapper invocation that focuses-or-launches the instance.
  buildOpenCommand({ id, dir, args, label, terminalCmd }) {
    return [
      'powershell', '-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass',
      '-File', this._q(SCRIPT),
      '-Id', this._q(id),
      '-Label', this._q(label || ''),
      '-Dir', this._q(dir || ''),
      '-ClaudeArgs', this._q(args || ''),
      '-TerminalCmd', this._q((terminalCmd || 'auto')),
      '-StateDir', this._q(this.stateDir),
    ].join(' ');
  }

  // Idempotent press action: foreground the instance window if it exists,
  // otherwise launch claude. Correct regardless of stale liveness state.
  open(padKeyOrId, params) {
    const id = instanceId(padKeyOrId);
    if (!/^[\w-]+$/.test(id)) throw new Error(`Invalid instance id: ${id}`);
    this.runner.spawn(this.buildOpenCommand({ id, ...params }));
  }
}

module.exports = ClaudeInstanceManager;
