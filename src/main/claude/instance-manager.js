// src/main/claude/instance-manager.js
const path = require('path');
const { EventEmitter } = require('events');
const instanceId = require('./instance-id');
const unpackedPath = require('./unpacked-path');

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
  _clearHwnd(id) {
    try { this._fs.rmSync(path.join(this.stateDir, `${id}.hwnd`), { force: true }); } catch (e) { /* ignore */ }
  }

  buildLaunchCommand({ id, dir, args, label, terminalCmd }) {
    const term = (terminalCmd || 'auto').toLowerCase();
    if (term === 'wt') {
      // wt runs under ConPTY: the shell can't record the visible window handle
      // and the tab isn't a top-level window, so reliable focus isn't possible.
      // Kept as a best-effort, untracked option.
      const title = this._title(id, label);
      const claude = `claude ${args || ''}`.trim();
      const ps =
        `$host.UI.RawUI.WindowTitle='${title}';` +
        `$env:CLAUDE_DEV_INSTANCE_ID='${id}';` +
        `$env:CLAUDE_DEV_STATE_DIR='${this.stateDir}';` +
        `Set-Location -LiteralPath '${dir}';` +
        `${claude}`;
      return `start "" wt new-tab --title "${title}" -d "${dir}" powershell -NoExit -Command "${ps}"`;
    }
    // auto / powershell / cmd: classic console (conhost) via a helper that records
    // the window handle for reliable focus, then runs claude. start /wait keeps the
    // tracker process alive for the window's lifetime (close window -> pad off).
    const script = unpackedPath(path.join(__dirname, 'launch-instance.ps1'));
    return `start /wait "" conhost powershell -NoProfile -ExecutionPolicy Bypass -NoExit -File "${script}" -Id "${id}" -Dir "${dir}" -ClaudeArgs "${args || ''}" -Label "${label || ''}" -StateDir "${this.stateDir}"`;
  }

  buildFocusCommand(id) {
    // Raise the window by its recorded handle (launch-instance.ps1 wrote
    // <id>.hwnd). Title matching is unreliable because claude renames the title.
    // Run hidden so nothing flashes.
    const script = unpackedPath(path.join(__dirname, 'focus-instance.ps1'));
    return `powershell -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "${script}" -Id "${id}" -StateDir "${this.stateDir}"`;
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
        this._clearHwnd(id);
        this.emit('state', { id, state: 'off' });
      });
    }
    child.unref();
  }
}

module.exports = ClaudeInstanceManager;
