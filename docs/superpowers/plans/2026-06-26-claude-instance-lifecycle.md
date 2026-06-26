# Claude Instance Lifecycle LED Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make a `claudeDevInstance` pad show green when its instance launches (idle), keep showing hook-driven working/waiting/done during the session, and go off when the instance window closes.

**Architecture:** The instance manager becomes an EventEmitter that tracks each instance's terminal process (`cmd /c start /wait …`, whose lifetime equals the window's). On launch it writes `done` (green) and emits a state event; on the tracked child's `exit` it clears state and emits `off`. The MappingEngine exposes `setInstanceState(id, state)` and paints `claudeDevInstance` pads by real running state on `applyProfile`.

**Tech Stack:** Node `child_process.spawn` (shell `start /wait` for trackable window lifetime), Node `EventEmitter`, Vitest with an injected fake `spawn`/`fs` and a fake child to simulate `exit`.

## Global Constraints

- State words and colors: `working`={r:3,g:3} 🟡, `waiting`={r:3,g:0} 🔴, `done`={r:0,g:3} 🟢, anything else (`off`)={r:0,g:0} stins (from `src/main/claude/state-color.js`).
- Lifecycle tracking (green-on-launch, off-on-close, reliable `isRunning`) applies to own-window shells: `auto`/`powershell`/`cmd`. For `wt`, the launcher process exits immediately (tab lives in WindowsTerminal), so it is **fire-and-forget**: green-on-launch only, NOT tracked, `isRunning` stays false (re-press relaunches). Documented limitation.
- Instance id sanitization is unchanged: `instanceId(padKey)` maps non `[A-Za-z0-9_-]` to `-`; an id that sanitizes to empty is rejected.
- Env passed to claude: `CLAUDE_DEV_INSTANCE_ID`, `CLAUDE_DEV_STATE_DIR`. Window title: `Launchpad - <label||id> - <id>`.
- Windows only. The renderer/main IPC channel `instance:state` carries `{ id, state }`.

---

### Task 1: InstanceManager — tracked lifecycle (EventEmitter)

**Files:**
- Rewrite: `src/main/claude/instance-manager.js`
- Rewrite: `test/claude/instance-manager.test.js`
- Delete: `src/main/claude/open-instance.ps1`
- Delete: `test/claude/open-instance-ps1.test.js`

**Interfaces:**
- Consumes: `instanceId` (`src/main/claude/instance-id.js`); injected `{ spawn, fs }`.
- Produces: `class ClaudeInstanceManager extends EventEmitter` with `buildLaunchCommand({id,dir,args,label,terminalCmd}) -> string`, `buildFocusCommand(id) -> string`, `isRunning(id) -> bool`, `open(padKeyOrId, params)`. Emits `'state'` with `{ id, state }` (`'done'` on launch, `'off'` on close).

- [ ] **Step 1: Write the failing test**

Replace the contents of `test/claude/instance-manager.test.js` with:

```js
// test/claude/instance-manager.test.js
import { describe, it, expect, vi } from 'vitest';
import { EventEmitter } from 'events';
import ClaudeInstanceManager from '../../src/main/claude/instance-manager.js';

function fakeChild() {
  const ch = new EventEmitter();
  ch.unref = vi.fn();
  return ch;
}
function fakeDeps() {
  const children = [];
  const spawn = vi.fn(() => { const ch = fakeChild(); children.push(ch); return ch; });
  const files = {};
  const fs = {
    mkdirSync: vi.fn(),
    writeFileSync: vi.fn((p, c) => { files[p] = String(c); }),
    rmSync: vi.fn((p) => { delete files[p]; }),
  };
  return { spawn, fs, children, files };
}

describe('ClaudeInstanceManager.buildLaunchCommand', () => {
  it('auto/powershell: trackable start /wait window with env, title, claude', () => {
    const d = fakeDeps();
    const m = new ClaudeInstanceManager('C:\\state', d);
    const cmd = m.buildLaunchCommand({ id: 'grid-0-0', dir: 'D:\\proj', args: '--model opus', label: 'API', terminalCmd: 'powershell' });
    expect(cmd).toContain('start /wait');
    expect(cmd).toContain('grid-0-0');
    expect(cmd).toContain('D:\\proj');
    expect(cmd).toContain('C:\\state');
    expect(cmd).toContain('claude --model opus');
    expect(cmd.toLowerCase()).toContain('api');
  });

  it('wt: not wrapped in start /wait (cannot be tracked)', () => {
    const m = new ClaudeInstanceManager('C:\\state', fakeDeps());
    const cmd = m.buildLaunchCommand({ id: 'grid-0-0', dir: 'D:\\p', args: '', label: 'x', terminalCmd: 'wt' });
    expect(cmd).toContain('wt');
    expect(cmd).not.toContain('start /wait');
  });
});

describe('ClaudeInstanceManager.open — launch path', () => {
  it('launches when not running: writes done, emits done, tracks the child', () => {
    const d = fakeDeps();
    const m = new ClaudeInstanceManager('C:\\state', d);
    const states = [];
    m.on('state', (e) => states.push(e));
    m.open('grid:0,0', { dir: 'D:\\p', args: '', label: 'x', terminalCmd: 'auto' });
    expect(d.spawn).toHaveBeenCalledTimes(1);
    expect(d.spawn.mock.calls[0][0]).toContain('start /wait'); // launch cmd
    expect(d.fs.writeFileSync).toHaveBeenCalled();             // wrote state
    expect(Object.values(d.files)[0]).toBe('done');            // green baseline
    expect(states).toEqual([{ id: 'grid-0-0', state: 'done' }]);
    expect(m.isRunning('grid:0,0')).toBe(true);
  });

  it('clears state and emits off when the tracked window closes', () => {
    const d = fakeDeps();
    const m = new ClaudeInstanceManager('C:\\state', d);
    const states = [];
    m.on('state', (e) => states.push(e));
    m.open('grid:0,0', { dir: 'D:\\p', args: '', label: 'x', terminalCmd: 'auto' });
    d.children[0].emit('exit', 0, null); // window closed
    expect(states).toContainEqual({ id: 'grid-0-0', state: 'off' });
    expect(d.fs.rmSync).toHaveBeenCalled();
    expect(m.isRunning('grid:0,0')).toBe(false);
  });
});

describe('ClaudeInstanceManager.open — focus path', () => {
  it('focuses (no relaunch) when already running', () => {
    const d = fakeDeps();
    const m = new ClaudeInstanceManager('C:\\state', d);
    m.open('grid:0,0', { dir: 'D:\\p', args: '', label: 'x', terminalCmd: 'auto' }); // launch
    d.spawn.mockClear();
    m.open('grid:0,0', { dir: 'D:\\p', args: '', label: 'x', terminalCmd: 'auto' }); // running -> focus
    expect(d.spawn).toHaveBeenCalledTimes(1);
    expect(d.spawn.mock.calls[0][0]).toContain('SetForegroundWindow');
  });
});

describe('ClaudeInstanceManager — wt is fire-and-forget', () => {
  it('does not track wt launches', () => {
    const d = fakeDeps();
    const m = new ClaudeInstanceManager('C:\\state', d);
    m.open('grid:0,0', { dir: 'D:\\p', args: '', label: 'x', terminalCmd: 'wt' });
    expect(m.isRunning('grid:0,0')).toBe(false); // not tracked
  });
});

describe('ClaudeInstanceManager.open — validation', () => {
  it('rejects an id that sanitizes to empty', () => {
    const m = new ClaudeInstanceManager('C:\\state', fakeDeps());
    expect(() => m.open('', {})).toThrow(/Invalid instance id/);
  });
});
```

- [ ] **Step 2: Run it, verify it fails**

Run: `npx vitest run test/claude/instance-manager.test.js`
Expected: FAIL — the new API (`open` emitting state, `EventEmitter`, fake-deps constructor) does not exist yet.

- [ ] **Step 3: Implement the manager**

Replace the contents of `src/main/claude/instance-manager.js` with:

```js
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
      return `start /wait "" cmd /k "title ${title} && set "CLAUDE_DEV_INSTANCE_ID=${id}" && set "CLAUDE_DEV_STATE_DIR=${this.stateDir}" && cd /d ${dir} && ${claude}"`;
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
      this._spawn(this.buildFocusCommand(id), SPAWN_OPTS).unref();
      return;
    }

    // launch: green baseline first so the pad shows idle immediately
    this._writeState(id, 'done');
    this.emit('state', { id, state: 'done' });

    const term = (params.terminalCmd || 'auto').toLowerCase();
    const child = this._spawn(this.buildLaunchCommand({ id, ...params }), SPAWN_OPTS);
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
```

Then delete the obsolete helper and its test:

```bash
git rm src/main/claude/open-instance.ps1 test/claude/open-instance-ps1.test.js
```

- [ ] **Step 4: Run it, verify pass**

Run: `npx vitest run test/claude/instance-manager.test.js`
Expected: PASS (all cases).

- [ ] **Step 5: Commit**

```bash
git add src/main/claude/instance-manager.js test/claude/instance-manager.test.js
git commit -m "feat: track claude instance lifecycle (green on launch, off on close)"
```

---

### Task 2: MappingEngine — public setInstanceState + running-aware applyProfile

**Files:**
- Modify: `src/main/mapping-engine.js`
- Modify: `test/mapping-engine.test.js`

**Interfaces:**
- Consumes: `instances.isRunning(id)` and `'state'` events (Task 1); `monitor.readNow(id)`; `stateColor` (`src/main/claude/state-color.js`).
- Produces: public `setInstanceState(id, state)`; `applyProfile` paints `claudeDevInstance` pads by running state.

- [ ] **Step 1: Write the failing test**

Append to `test/mapping-engine.test.js` (inside the existing file, after the `claude-dev-instance state` describe block — it already imports `MappingEngine`, `EE2`/EventEmitter, `instanceIdFn`, `registry`):

```js
describe('claude-dev-instance lifecycle painting', () => {
  function buildEngine({ running, readNow }) {
    const painted = [];
    const device = { reset() {}, setPad: (x, y, c) => painted.push({ x, y, c }), setTop() {}, setScene() {}, on() {} };
    const profiles = { getActive: () => ({ name: 'p', bindings: { 'grid:0,0': { type: 'claudeDevInstance', params: {} } } }) };
    const registry = { claudeDevInstance: { idleColor: () => ({ r: 0, g: 0 }), onPress: () => {}, onRelease: () => {} } };
    const monitor = new EventEmitter(); monitor.readNow = () => readNow;
    const instances = { isRunning: () => running };
    const engine = new MappingEngine(device, registry, profiles, {}, {}, null, undefined, instances, monitor);
    return { engine, painted };
  }

  it('applyProfile paints OFF when the instance is not running (ignores stale state file)', () => {
    const { engine, painted } = buildEngine({ running: false, readNow: 'working' });
    engine.applyProfile();
    const last = painted[painted.length - 1];
    expect(last.c).toEqual({ r: 0, g: 0 }); // off, not yellow
  });

  it('applyProfile paints the live state when the instance is running', () => {
    const { engine, painted } = buildEngine({ running: true, readNow: 'working' });
    engine.applyProfile();
    const last = painted[painted.length - 1];
    expect(last.c).toEqual({ r: 3, g: 3 }); // working = yellow
  });

  it('setInstanceState repaints the mapped pad', () => {
    const { engine, painted } = buildEngine({ running: true, readNow: 'done' });
    engine.applyProfile();
    painted.length = 0;
    engine.setInstanceState(instanceIdFn('grid:0,0'), 'off');
    expect(painted[painted.length - 1].c).toEqual({ r: 0, g: 0 });
  });
});
```

- [ ] **Step 2: Run it, verify it fails**

Run: `npx vitest run test/mapping-engine.test.js`
Expected: FAIL — `setInstanceState` is not a method and `applyProfile` still paints stale state when not running.

- [ ] **Step 3: Implement**

In `src/main/mapping-engine.js`:

(a) Constructor — change the monitor wiring line to call the public method:

Find:
```js
    if (monitor) monitor.on('change', (e) => this._onInstanceState(e));
```
Replace with:
```js
    if (monitor) monitor.on('change', (e) => this.setInstanceState(e.id, e.state));
```

(b) `applyProfile` — make the claude pad loop running-aware. Find:
```js
    this.instancePads = new Map();
    for (const [key, binding] of Object.entries(profile.bindings)) {
      if (binding.type !== 'claudeDevInstance') continue;
      const id = instanceId(key);
      this.instancePads.set(id, key);
      if (this.monitor) this._setLed(key, stateColor(this.monitor.readNow(id)));
    }
```
Replace with:
```js
    this.instancePads = new Map();
    for (const [key, binding] of Object.entries(profile.bindings)) {
      if (binding.type !== 'claudeDevInstance') continue;
      const id = instanceId(key);
      this.instancePads.set(id, key);
      const running = this.instances && this.instances.isRunning(id);
      const word = running && this.monitor ? this.monitor.readNow(id) : 'off';
      this._setLed(key, stateColor(word));
    }
```

(c) Replace the private `_onInstanceState` with a public `setInstanceState`. Find:
```js
  _onInstanceState({ id, state }) {
    const key = this.instancePads.get(id);
    if (key) this._setLed(key, stateColor(state));
  }
```
Replace with:
```js
  setInstanceState(id, state) {
    const key = this.instancePads.get(id);
    if (key) this._setLed(key, stateColor(state));
  }
```

- [ ] **Step 4: Run it, verify pass + full suite**

Run: `npx vitest run test/mapping-engine.test.js`
Expected: PASS (existing `claude-dev-instance state` test still green — it drives `monitor.emit('change', …)` which now routes through `setInstanceState`).
Run: `npm test`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add src/main/mapping-engine.js test/mapping-engine.test.js
git commit -m "feat: engine paints claude pads by running state + public setInstanceState"
```

---

### Task 3: Wire lifecycle into main + IPC

**Files:**
- Modify: `src/main/main.js`

**Interfaces:**
- Consumes: `ClaudeInstanceManager` (Task 1, EventEmitter + `{spawn,fs}` deps); `engine.setInstanceState` (Task 2).
- Produces: live LED updates + renderer `instance:state` events on launch/close.

- [ ] **Step 1: Implement the wiring**

In `src/main/main.js`, replace the existing runner/instances/monitor block:

```js
  const runner = {
    // windowsHide: keep the hidden wrapper from flashing a console; the wrapper
    // (open-instance.ps1) itself launches the visible claude window via Start-Process.
    spawn: (cmd) => { try { spawn(cmd, { shell: true, detached: true, stdio: 'ignore', windowsHide: true }).unref(); } catch (e) { console.warn(`[runner] ${e.message}`); } },
  };
  const instances = new ClaudeInstanceManager(stateDir, runner);
  monitor = new InstanceStateMonitor(stateDir);
  monitor.start();
  monitor.on('change', (e) => { send('instance:state', e); });
  engine = new MappingEngine(device, registry, profiles, executor, launcher, animations, undefined, instances, monitor);
```

with:

```js
  const instances = new ClaudeInstanceManager(stateDir, { spawn, fs });
  monitor = new InstanceStateMonitor(stateDir);
  monitor.start();
  monitor.on('change', (e) => { send('instance:state', e); });
  engine = new MappingEngine(device, registry, profiles, executor, launcher, animations, undefined, instances, monitor);
  // Lifecycle LED: manager emits 'done' on launch and 'off' on window close.
  instances.on('state', (e) => { engine.setInstanceState(e.id, e.state); send('instance:state', e); });
```

(`spawn` is already imported at the top via `const { spawn } = require('child_process');`; `fs` is already imported via `const fs = require('fs');`.)

- [ ] **Step 2: Verify no regression + boot**

Run: `npm test`
Expected: all PASS.

Confirm there are no remaining references to the deleted helper:

Run: `grep -rn "open-instance\|buildOpenCommand\|isRunning\|\.launch(\|\.focus(" src/main/`
Expected: only `instances.isRunning(` (engine) and no `open-instance` / `buildOpenCommand` / `.launch(` / `.focus(` on the manager.

- [ ] **Step 3: Commit**

```bash
git add src/main/main.js
git commit -m "feat: wire claude instance lifecycle events into main + IPC"
```

---

### Task 4: Manual verification + spec note

**Files:**
- Modify: `README.md` (claudeDevInstance section: document the off-on-close + green-on-launch behavior)

- [ ] **Step 1: Manual end-to-end (hardware/UI)**

With the Launchpad connected and a pad mapped to `claudeDevInstance` (terminalCmd auto):
- Press → terminal opens with claude; pad turns **green** immediately (not yellow).
- Submit a prompt → pad **yellow** (working); on a permission request → **red**; turn ends → **green**.
- Close the claude window → pad goes **off** within a moment.
- Press again → claude relaunches; pad green again.
- Restart the app with the window closed → pad is off (not a stale color).

- [ ] **Step 2: Document in README**

In `README.md`, in the `## Instanțe Claude Code (claudeDevInstance)` section, update the LED table row for "stins" to: `| stins | instanța nu rulează (fereastra închisă sau încă nelansată). |` and add a sentence after the color table:

```markdown
LED-ul urmărește ciclul de viață: **verde** imediat la lansare (idle), apoi
working/waiting/done din hook-uri în timpul sesiunii, și **stins** când închizi
fereastra instanței. (Pentru terminalul `wt`, închiderea nu stinge automat
pad-ul — tab-ul trăiește în procesul Windows Terminal partajat.)
```

- [ ] **Step 3: Full suite + commit**

Run: `npm test`
Expected: all PASS.

```bash
git add README.md
git commit -m "docs: document claude instance lifecycle LED behavior"
```

---

## Self-Review notes

- **Spec coverage:** green-on-launch + state write (Task 1 `open`); off-on-close via tracked `exit` (Task 1); reliable `isRunning` via `_procs` (Task 1); `wt` fire-and-forget (Task 1, global constraint); `setInstanceState` public + running-aware `applyProfile` (Task 2); main wiring of `'state'` events + IPC (Task 3); docs + manual (Task 4). `cmd /c start /wait` mechanism is in `buildLaunchCommand` (Task 1). open-instance.ps1 removed (Task 1).
- **Type consistency:** `'state'` event payload `{ id, state }` matches `setInstanceState(id, state)` and the monitor's `{ id, state }`. `isRunning(padKeyOrId)` sanitizes via `instanceId` in both manager (Task 1) and engine call sites (Task 2). State words `done`/`off`/`working`/`waiting` consistent with `state-color.js`. `open(padKey, params)` matches the existing handler `ctx.instances.open(ctx.padKey, ctx.params)` (unchanged).
- **Testability:** lifecycle (launch/exit/focus/wt) fully unit-tested via injected fake `spawn`/`fs` + fake child `emit('exit')`; engine painting unit-tested with a fake device; real window tracking (`start /wait`) verified manually (Task 4).
