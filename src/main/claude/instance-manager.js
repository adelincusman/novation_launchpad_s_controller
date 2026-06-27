// src/main/claude/instance-manager.js
const path = require('path');
const { EventEmitter } = require('events');
const instanceId = require('./instance-id');

const SPAWN_OPTS = { shell: true, detached: true, stdio: 'ignore', windowsHide: true };

// EventEmitter: emits 'state' { id, state } on launch ('done') and close ('off').
// deps = { spawn, fs } injected for testability (default to real modules).
class ClaudeInstanceManager extends EventEmitter {
  constructor(stateDir, deps = {}) {
    super();
    this.stateDir = stateDir;
    this._spawn = deps.spawn || require('child_process').spawn;
    this._fs = deps.fs || require('fs');
    this._procs = new Map(); // id -> child (present iff tracked & alive)
    this.on('error', () => {}); // default: never throw on spawn errors
  }

  _title(id, label) { return `Launchpad - ${label || id} - ${id}`; }
  _stateFile(id) { return path.join(this.stateDir, `${id}.state`); }
  _writeState(id, word) {
    try { this._fs.mkdirSync(this.stateDir, { recursive: true }); this._fs.writeFileSync(this._stateFile(id), word); } catch (e) { /* ignore */ }
  }
  _clearState(id) {
    try { this._fs.rmSync(this._stateFile(id), { force: true }); } catch (e) { /* ignore */ }
  }

  buildLaunchCommand({ id, dir, args, label, terminalCmd }) {
    const title = this._title(id, label);
    const claude = `claude ${args || ''}`.trim();
    const term = (terminalCmd || 'auto').toLowerCase();
    const ps =
      `$host.UI.RawUI.WindowTitle='${title}';` +
      `$env:CLAUDE_DEV_INSTANCE_ID='${id}';` +
      `$env:CLAUDE_DEV_STATE_DIR='${this.stateDir}';` +
      `Set-Location -LiteralPath '${dir}';` +
      `${claude}`;
    if (term === 'wt') {
      // wt launcher exits immediately; cannot be tracked. No start /wait.
      return `start "" wt new-tab --title "${title}" -d "${dir}" powershell -NoExit -Command "${ps}"`;
    }
    if (term === 'cmd') {
      // start /wait so the tracker process lives as long as the cmd window.
      return `start /wait /D "${dir}" "" cmd /k "title ${title} && set "CLAUDE_DEV_INSTANCE_ID=${id}" && set "CLAUDE_DEV_STATE_DIR=${this.stateDir}" && ${claude}"`;
    }
    // auto / powershell: trackable own window
    return `start /wait "" powershell -NoExit -Command "${ps}"`;
  }

  buildFocusCommand(id) {
    // Best-effort: find a window whose title contains the id, bring it to front.
    return [
      'powershell -NoProfile -WindowStyle Hidden -Command "',
      'Add-Type \'using System;using System.Runtime.InteropServices;public class W{[DllImport(\\"user32.dll\\")]public static extern bool SetForegroundWindow(IntPtr h);[DllImport(\\"user32.dll\\")]public static extern bool ShowWindow(IntPtr h,int n);}\';',
      `$p=Get-Process | Where-Object { $_.MainWindowTitle -like '*${id}*' } | Select-Object -First 1;`,
      'if($p){ [W]::ShowWindow($p.MainWindowHandle,9); [W]::SetForegroundWindow($p.MainWindowHandle) }"',
    ].join('');
  }

  isRunning(padKeyOrId) { return this._procs.has(instanceId(padKeyOrId)); }

  open(padKeyOrId, params = {}) {
    const id = instanceId(padKeyOrId);
    if (!/^[\w-]+$/.test(id)) throw new Error(`Invalid instance id: ${id}`);

    if (this._procs.has(id)) {
      const focusChild = this._spawn(this.buildFocusCommand(id), SPAWN_OPTS);
      focusChild.on('error', (e) => this.emit('error', e));
      focusChild.unref();
      return;
    }

    // launch: green baseline first so the pad shows idle immediately
    this._writeState(id, 'done');
    this.emit('state', { id, state: 'done' });

    const term = (params.terminalCmd || 'auto').toLowerCase();
    const child = this._spawn(this.buildLaunchCommand({ id, ...params }), SPAWN_OPTS);
    child.on('error', (e) => this.emit('error', e));
    if (term !== 'wt') {
      this._procs.set(id, child);
      child.on('exit', () => {
        this._procs.delete(id);
        this._clearState(id);
        this.emit('state', { id, state: 'off' });
      });
    }
    child.unref();
  }
}

module.exports = ClaudeInstanceManager;
