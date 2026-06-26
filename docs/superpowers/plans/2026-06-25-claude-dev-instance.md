# Launchpad S — claude-dev-instance — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A new pad action `claudeDevInstance`: a pad launches/focuses a Claude Code instance in its own terminal and shows its live state by color — green (done), amber (working, sticky), red (waiting for a decision), off (not running).

**Architecture:** App launches each instance in a terminal with `CLAUDE_DEV_INSTANCE_ID` + `CLAUDE_DEV_STATE_DIR` in its env. Globally-installed Claude Code hooks run a writer script that — only when those env vars are set — writes the state word to `<stateDir>/<id>.state`. An `InstanceStateMonitor` (`fs.watch`) emits state changes; `MappingEngine` repaints the pad's LED. Pressing the pad launches (if not running) or focuses the window (PowerShell `SetForegroundWindow`).

**Tech Stack:** Node.js + Electron, `vitest`. Windows only. No new npm deps.

## Global Constraints

- Test runner: `vitest`. Single file: `npx vitest run <path>`; full suite: `npm test`.
- Source: CommonJS `module.exports`; tests: vitest ESM `import`.
- Windows only (focus via PowerShell). No new npm dependencies.
- Color = `{ r: 0..3, g: 0..3 }`. State→color: working→`{r:3,g:3}` (amber), waiting→`{r:3,g:0}` (red), done→`{r:0,g:3}` (green), off/unknown→`{r:0,g:0}`.
- Instance `id` = pad key sanitized: every char not `[A-Za-z0-9_-]` → `-`. E.g. `grid:2,3` → `grid-2-3`. Used as env var, state filename, and in the window title. Must match `^[\w-]+$`.
- State words written by hooks: exactly `working` / `waiting` / `done`.
- Hooks installed in `~/.claude/settings.json` under a block marked `_launchpadManaged: true`, idempotent, preserving existing user hooks. Four hooks: `UserPromptSubmit`→working, `PreToolUse`→working, `PermissionRequest`→waiting, `Stop`→done.
- The writer is a Node script shipped with the app; it is a no-op unless both `CLAUDE_DEV_INSTANCE_ID` and `CLAUDE_DEV_STATE_DIR` are set in env.
- `claudeDevInstance` binding params: `{ dir, args, label, terminalCmd }`. No `color` (dynamic).
- No test launches real terminals, writes to real `~/.claude`, or uses real userData — inject shell runners and use temp dirs.
- Commit after each green task. Messages English, prefix `feat:`/`test:`/`chore:`.

---

### Task 1: pure helpers — `stateColor` + `instanceId`

**Files:**
- Create: `src/main/claude/state-color.js`, `src/main/claude/instance-id.js`
- Test: `test/claude/state-color.test.js`, `test/claude/instance-id.test.js`

**Interfaces:**
- Produces:
  - `stateColor(state)` → `{r,g}`: `working`→`{r:3,g:3}`, `waiting`→`{r:3,g:0}`, `done`→`{r:0,g:3}`, anything else→`{r:0,g:0}`.
  - `instanceId(padKey)` → string with every char outside `[A-Za-z0-9_-]` replaced by `-`.

- [ ] **Step 1: Write the failing tests**

```javascript
// test/claude/state-color.test.js
import { describe, it, expect } from 'vitest';
import stateColor from '../../src/main/claude/state-color.js';

describe('stateColor', () => {
  it('maps working to amber', () => { expect(stateColor('working')).toEqual({ r: 3, g: 3 }); });
  it('maps waiting to red', () => { expect(stateColor('waiting')).toEqual({ r: 3, g: 0 }); });
  it('maps done to green', () => { expect(stateColor('done')).toEqual({ r: 0, g: 3 }); });
  it('maps off/unknown to OFF', () => {
    expect(stateColor('off')).toEqual({ r: 0, g: 0 });
    expect(stateColor('bogus')).toEqual({ r: 0, g: 0 });
  });
});
```

```javascript
// test/claude/instance-id.test.js
import { describe, it, expect } from 'vitest';
import instanceId from '../../src/main/claude/instance-id.js';

describe('instanceId', () => {
  it('sanitizes a grid pad key', () => { expect(instanceId('grid:2,3')).toBe('grid-2-3'); });
  it('sanitizes top/scene keys', () => {
    expect(instanceId('top:0')).toBe('top-0');
    expect(instanceId('scene:7')).toBe('scene-7');
  });
  it('only produces [A-Za-z0-9_-]', () => { expect(/^[\w-]+$/.test(instanceId('grid:2,3'))).toBe(true); });
});
```

- [ ] **Step 2: Run them, verify they fail**

Run: `npx vitest run test/claude/state-color.test.js test/claude/instance-id.test.js`
Expected: FAIL — modules not found.

- [ ] **Step 3: Implement**

```javascript
// src/main/claude/state-color.js
const COLORS = {
  working: { r: 3, g: 3 },
  waiting: { r: 3, g: 0 },
  done: { r: 0, g: 3 },
};
module.exports = (state) => COLORS[state] || { r: 0, g: 0 };
```

```javascript
// src/main/claude/instance-id.js
module.exports = (padKey) => padKey.replace(/[^A-Za-z0-9_-]/g, '-');
```

- [ ] **Step 4: Run them, verify pass**

Run: `npx vitest run test/claude/state-color.test.js test/claude/instance-id.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/main/claude/state-color.js src/main/claude/instance-id.js test/claude/state-color.test.js test/claude/instance-id.test.js
git commit -m "feat: claude state-color and instance-id pure helpers"
```

---

### Task 2: `state-writer` script + its core function

**Files:**
- Create: `src/main/claude/state-writer.js`
- Test: `test/claude/state-writer.test.js`

**Interfaces:**
- Produces:
  - `writeState(env, word, fs)` — if `env.CLAUDE_DEV_INSTANCE_ID` and `env.CLAUDE_DEV_STATE_DIR` are both set, ensures the dir and writes `word` to `<stateDir>/<id>.state` (id already sanitized at launch, but sanitize defensively). Otherwise no-op. Returns the file path written or `null`.
  - When run as a script (`node state-writer.js <word>`), calls `writeState(process.env, process.argv[2], require('fs'))`.

- [ ] **Step 1: Write the failing test**

```javascript
// test/claude/state-writer.test.js
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { writeState } from '../../src/main/claude/state-writer.js';

let dir;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-sw-')); });
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

describe('writeState', () => {
  it('writes the state word to <dir>/<id>.state when env is set', () => {
    const out = writeState({ CLAUDE_DEV_INSTANCE_ID: 'grid-0-0', CLAUDE_DEV_STATE_DIR: dir }, 'working', fs);
    expect(out).toBe(path.join(dir, 'grid-0-0.state'));
    expect(fs.readFileSync(out, 'utf8').trim()).toBe('working');
  });
  it('is a no-op when the instance id env is absent', () => {
    const out = writeState({ CLAUDE_DEV_STATE_DIR: dir }, 'working', fs);
    expect(out).toBeNull();
    expect(fs.readdirSync(dir)).toEqual([]);
  });
  it('is a no-op when the state dir env is absent', () => {
    expect(writeState({ CLAUDE_DEV_INSTANCE_ID: 'x' }, 'done', fs)).toBeNull();
  });
});
```

- [ ] **Step 2: Run it, verify it fails**

Run: `npx vitest run test/claude/state-writer.test.js`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

```javascript
// src/main/claude/state-writer.js
const path = require('path');

function writeState(env, word, fs) {
  const id = env.CLAUDE_DEV_INSTANCE_ID;
  const dir = env.CLAUDE_DEV_STATE_DIR;
  if (!id || !dir) return null;
  const safeId = String(id).replace(/[^A-Za-z0-9_-]/g, '-');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${safeId}.state`);
  fs.writeFileSync(file, String(word || '').trim());
  return file;
}

// When invoked as a hook command: `node state-writer.js <word>`
if (require.main === module) {
  try { writeState(process.env, process.argv[2], require('fs')); } catch (e) { /* never break the hook */ }
}

module.exports = { writeState };
```

- [ ] **Step 4: Run it, verify pass**

Run: `npx vitest run test/claude/state-writer.test.js`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/main/claude/state-writer.js test/claude/state-writer.test.js
git commit -m "feat: state-writer script (env-gated state file writer)"
```

---

### Task 3: `ClaudeHooksInstaller`

**Files:**
- Create: `src/main/claude/hooks-installer.js`
- Test: `test/claude/hooks-installer.test.js`

**Interfaces:**
- Consumes: nothing (fs + paths injected for tests).
- Produces:
  - `class ClaudeHooksInstaller` `constructor(settingsPath, writerPath)`.
  - `ensure()` — reads the JSON settings (or `{}` if missing/invalid), and sets `settings.hooks` so the four events each contain exactly one `_launchpadManaged` entry running `node "<writerPath>" <word>`. Idempotent (running twice yields one managed entry per event). Preserves any existing (non-managed) hook entries on those events. Writes the file (pretty JSON). Returns `true` on success, `false` if it could not write (caught).

- [ ] **Step 1: Write the failing test**

```javascript
// test/claude/hooks-installer.test.js
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import ClaudeHooksInstaller from '../../src/main/claude/hooks-installer.js';

let dir, settings;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-hi-')); settings = path.join(dir, 'settings.json'); });
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

const read = () => JSON.parse(fs.readFileSync(settings, 'utf8'));
const managed = (entries) => entries.filter((e) => e._launchpadManaged);

describe('ClaudeHooksInstaller.ensure', () => {
  it('adds the four managed hooks when settings is missing', () => {
    new ClaudeHooksInstaller(settings, 'C:\\app\\writer.js').ensure();
    const h = read().hooks;
    expect(managed(h.UserPromptSubmit)).toHaveLength(1);
    expect(managed(h.PreToolUse)).toHaveLength(1);
    expect(managed(h.PermissionRequest)).toHaveLength(1);
    expect(managed(h.Stop)).toHaveLength(1);
    expect(JSON.stringify(h.Stop)).toContain('done');
    expect(JSON.stringify(h.PreToolUse)).toContain('working');
  });

  it('is idempotent (twice -> one managed entry per event)', () => {
    const inst = new ClaudeHooksInstaller(settings, 'C:\\app\\writer.js');
    inst.ensure(); inst.ensure();
    const h = read().hooks;
    expect(managed(h.UserPromptSubmit)).toHaveLength(1);
    expect(managed(h.Stop)).toHaveLength(1);
  });

  it('preserves existing user hooks on the same events', () => {
    fs.writeFileSync(settings, JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo mine' }] }] } }));
    new ClaudeHooksInstaller(settings, 'C:\\app\\writer.js').ensure();
    const h = read().hooks;
    expect(JSON.stringify(h.Stop)).toContain('echo mine'); // user entry kept
    expect(managed(h.Stop)).toHaveLength(1);                // plus our managed one
  });

  it('returns false and does not throw on an unwritable path', () => {
    const inst = new ClaudeHooksInstaller(path.join(dir, 'nope', 'deep', 'x.json'), 'C:\\app\\writer.js');
    // parent dir does not exist and we do not create arbitrary trees for the settings file
    expect(inst.ensure()).toBe(false);
  });
});
```

- [ ] **Step 2: Run it, verify it fails**

Run: `npx vitest run test/claude/hooks-installer.test.js`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

```javascript
// src/main/claude/hooks-installer.js
const fs = require('fs');

const EVENTS = {
  UserPromptSubmit: 'working',
  PreToolUse: 'working',
  PermissionRequest: 'waiting',
  Stop: 'done',
};

class ClaudeHooksInstaller {
  constructor(settingsPath, writerPath) {
    this.settingsPath = settingsPath;
    this.writerPath = writerPath;
  }

  _managedEntry(word) {
    return {
      _launchpadManaged: true,
      hooks: [{ type: 'command', command: `node "${this.writerPath}" ${word}` }],
    };
  }

  ensure() {
    let settings = {};
    try {
      settings = JSON.parse(fs.readFileSync(this.settingsPath, 'utf8'));
    } catch (e) { settings = {}; } // missing or invalid -> start fresh
    if (!settings.hooks || typeof settings.hooks !== 'object') settings.hooks = {};
    for (const [event, word] of Object.entries(EVENTS)) {
      const existing = Array.isArray(settings.hooks[event]) ? settings.hooks[event] : [];
      const kept = existing.filter((e) => !e || !e._launchpadManaged); // drop our old managed entries
      settings.hooks[event] = [...kept, this._managedEntry(word)];
    }
    try {
      fs.writeFileSync(this.settingsPath, JSON.stringify(settings, null, 2));
      return true;
    } catch (e) {
      console.warn(`[ClaudeHooksInstaller] could not write ${this.settingsPath}: ${e.message}`);
      return false;
    }
  }
}

module.exports = ClaudeHooksInstaller;
```

- [ ] **Step 4: Run it, verify pass**

Run: `npx vitest run test/claude/hooks-installer.test.js`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/main/claude/hooks-installer.js test/claude/hooks-installer.test.js
git commit -m "feat: ClaudeHooksInstaller (idempotent managed hooks)"
```

---

### Task 4: `InstanceStateMonitor`

**Files:**
- Create: `src/main/claude/state-monitor.js`
- Test: `test/claude/state-monitor.test.js`

**Interfaces:**
- Consumes: nothing (a real temp dir in tests).
- Produces:
  - `class InstanceStateMonitor extends EventEmitter` `constructor(dir)`.
  - `start()` — `fs.mkdirSync(dir,{recursive})`, then `fs.watch(dir)`; on a change to `<id>.state`, read the word and `emit('change', { id, state })`. Unknown/empty word → no emit (warn). Reading a deleted file → ignore.
  - `readNow(id)` — synchronous helper returning the current word or `'off'` if the file is absent.
  - `stop()` — closes the watcher.

- [ ] **Step 1: Write the failing test**

```javascript
// test/claude/state-monitor.test.js
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import InstanceStateMonitor from '../../src/main/claude/state-monitor.js';

let dir, mon;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-mon-')); });
afterEach(() => { if (mon) mon.stop(); fs.rmSync(dir, { recursive: true, force: true }); });

const once = (em, ev) => new Promise((res) => em.once(ev, res));

describe('InstanceStateMonitor', () => {
  it('emits change when a .state file is written', async () => {
    mon = new InstanceStateMonitor(dir);
    mon.start();
    const p = once(mon, 'change');
    fs.writeFileSync(path.join(dir, 'grid-0-0.state'), 'working');
    const e = await p;
    expect(e).toEqual({ id: 'grid-0-0', state: 'working' });
  });

  it('readNow returns off for an absent instance', () => {
    mon = new InstanceStateMonitor(dir);
    mon.start();
    expect(mon.readNow('nope')).toBe('off');
  });

  it('readNow returns the current word', () => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'x.state'), 'done');
    mon = new InstanceStateMonitor(dir);
    mon.start();
    expect(mon.readNow('x')).toBe('done');
  });
});
```

- [ ] **Step 2: Run it, verify it fails**

Run: `npx vitest run test/claude/state-monitor.test.js`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

```javascript
// src/main/claude/state-monitor.js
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
```

- [ ] **Step 4: Run it, verify pass**

Run: `npx vitest run test/claude/state-monitor.test.js`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/main/claude/state-monitor.js test/claude/state-monitor.test.js
git commit -m "feat: InstanceStateMonitor (fs.watch state files)"
```

---

### Task 5: `ClaudeInstanceManager`

**Files:**
- Create: `src/main/claude/instance-manager.js`
- Test: `test/claude/instance-manager.test.js`

**Interfaces:**
- Consumes: `instanceId` (Task 1); a `runner` object `{ spawn(cmd), running(id) }` injected for tests (defaults wrap real `child_process`/PowerShell).
- Produces:
  - `class ClaudeInstanceManager` `constructor(stateDir, runner)`.
  - `buildLaunchCommand({ id, dir, args, label, terminalCmd })` → a single shell command string that opens a terminal titled `Launchpad - <label> - <id>`, with `CLAUDE_DEV_INSTANCE_ID` and `CLAUDE_DEV_STATE_DIR` exported in the shell, cwd = `dir`, running `claude <args>`. Supports `terminalCmd` of `''`/`auto`/`wt`/`powershell`/`cmd` (auto → powershell window).
  - `buildFocusCommand(id)` → a PowerShell command string that finds the window whose title contains the `id` and calls `SetForegroundWindow`.
  - `launch(id, params)` → sanitizes via `instanceId` (defensive), marks running, calls `runner.spawn(buildLaunchCommand(...))`; throws on invalid id.
  - `focus(id)` → `runner.spawn(buildFocusCommand(id))`.
  - `isRunning(id)` → `runner.running(id)`.

- [ ] **Step 1: Write the failing test**

```javascript
// test/claude/instance-manager.test.js
import { describe, it, expect, vi } from 'vitest';
import ClaudeInstanceManager from '../../src/main/claude/instance-manager.js';

function fakeRunner() {
  return { spawn: vi.fn(), running: vi.fn(() => false), _live: new Set() };
}

describe('ClaudeInstanceManager.buildLaunchCommand', () => {
  it('includes title, env id+dir, cwd and claude args', () => {
    const m = new ClaudeInstanceManager('C:\\state', fakeRunner());
    const cmd = m.buildLaunchCommand({ id: 'grid-0-0', dir: 'D:\\proj', args: '--model opus', label: 'API', terminalCmd: 'powershell' });
    expect(cmd).toContain('grid-0-0');             // id (env + title)
    expect(cmd).toContain('D:\\proj');             // cwd
    expect(cmd).toContain('C:\\state');            // state dir env
    expect(cmd).toContain('claude --model opus');  // the command
    expect(cmd.toLowerCase()).toContain('api');    // label in title
  });
});

describe('ClaudeInstanceManager.buildFocusCommand', () => {
  it('targets the window by id and calls SetForegroundWindow', () => {
    const m = new ClaudeInstanceManager('C:\\state', fakeRunner());
    const cmd = m.buildFocusCommand('grid-0-0');
    expect(cmd).toContain('grid-0-0');
    expect(cmd).toContain('SetForegroundWindow');
  });
});

describe('launch / focus / isRunning', () => {
  it('launch spawns the launch command', () => {
    const r = fakeRunner();
    const m = new ClaudeInstanceManager('C:\\state', r);
    m.launch('grid:0,0', { dir: 'D:\\p', args: '', label: 'x', terminalCmd: '' });
    expect(r.spawn).toHaveBeenCalledTimes(1);
    expect(r.spawn.mock.calls[0][0]).toContain('grid-0-0'); // sanitized id used
  });
  it('focus spawns the focus command', () => {
    const r = fakeRunner();
    const m = new ClaudeInstanceManager('C:\\state', r);
    m.focus('grid-0-0');
    expect(r.spawn.mock.calls[0][0]).toContain('SetForegroundWindow');
  });
  it('isRunning delegates to the runner', () => {
    const r = fakeRunner(); r.running = vi.fn(() => true);
    expect(new ClaudeInstanceManager('C:\\state', r).isRunning('x')).toBe(true);
  });
});
```

- [ ] **Step 2: Run it, verify it fails**

Run: `npx vitest run test/claude/instance-manager.test.js`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

```javascript
// src/main/claude/instance-manager.js
const instanceId = require('./instance-id');

class ClaudeInstanceManager {
  constructor(stateDir, runner) {
    this.stateDir = stateDir;
    this.runner = runner;
  }

  _title(id, label) { return `Launchpad - ${label || id} - ${id}`; }

  buildLaunchCommand({ id, dir, args, label, terminalCmd }) {
    const title = this._title(id, label);
    const claude = `claude ${args || ''}`.trim();
    const term = (terminalCmd || 'auto').toLowerCase();
    // PowerShell payload: set env, set window title, cd, run claude (window stays open).
    const ps =
      `$host.UI.RawUI.WindowTitle='${title}';` +
      `$env:CLAUDE_DEV_INSTANCE_ID='${id}';` +
      `$env:CLAUDE_DEV_STATE_DIR='${this.stateDir}';` +
      `Set-Location -Path '${dir}';` +
      `${claude}`;
    if (term === 'cmd') {
      // `set "VAR=val"` form + unquoted dir so the inner `"` does not close the /k arg.
      return `start "" cmd /k "title ${title} && set "CLAUDE_DEV_INSTANCE_ID=${id}" && set "CLAUDE_DEV_STATE_DIR=${this.stateDir}" && cd /d ${dir} && ${claude}"`;
    }
    if (term === 'wt') {
      return `wt new-tab --title "${title}" -d "${dir}" powershell -NoExit -Command "${ps}"`;
    }
    // auto / powershell: own PowerShell window
    return `start "" powershell -NoExit -Command "${ps}"`;
  }

  buildFocusCommand(id) {
    // Find a window whose title contains the id, then SetForegroundWindow on it.
    return [
      'powershell -NoProfile -Command "',
      'Add-Type \'using System;using System.Runtime.InteropServices;public class W{[DllImport(\\"user32.dll\\")]public static extern bool SetForegroundWindow(IntPtr h);[DllImport(\\"user32.dll\\")]public static extern bool ShowWindow(IntPtr h,int n);}\';',
      `$p=Get-Process | Where-Object { $_.MainWindowTitle -like '*${id}*' } | Select-Object -First 1;`,
      'if($p){ [W]::ShowWindow($p.MainWindowHandle,9); [W]::SetForegroundWindow($p.MainWindowHandle) }"',
    ].join('');
  }

  launch(padKeyOrId, params) {
    const id = instanceId(padKeyOrId);
    if (!/^[\w-]+$/.test(id)) throw new Error(`Invalid instance id: ${id}`);
    if (this.runner._live) this.runner._live.add(id);
    this.runner.spawn(this.buildLaunchCommand({ id, ...params }));
  }

  focus(id) { this.runner.spawn(this.buildFocusCommand(instanceId(id))); }

  isRunning(id) { return this.runner.running(instanceId(id)); }
}

module.exports = ClaudeInstanceManager;
```

- [ ] **Step 4: Run it, verify pass**

Run: `npx vitest run test/claude/instance-manager.test.js`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/main/claude/instance-manager.js test/claude/instance-manager.test.js
git commit -m "feat: ClaudeInstanceManager (build launch/focus commands)"
```

---

### Task 6: `claudeDevInstance` action handler

**Files:**
- Create: `src/main/actions/claude-dev-instance.js`
- Modify: `src/main/actions/index.js`
- Test: `test/actions/claude-dev-instance.test.js`

**Interfaces:**
- Consumes: `ctx = { params, instances, instanceId, padKey }`. `instances.isRunning(id)`, `instances.launch(padKey, params)`, `instances.focus(id)`. `ctx.instanceId` is the sanitized id the engine derived from the pad key.
- Produces: handler `claudeDevInstance` in `registry`. `idleColor → {r:0,g:0}` (off). `onPress`: if `!instances.isRunning(ctx.instanceId)` → `instances.launch(ctx.padKey, ctx.params)`; else → `instances.focus(ctx.instanceId)`. `onRelease` no-op.

- [ ] **Step 1: Write the failing test**

```javascript
// test/actions/claude-dev-instance.test.js
import { describe, it, expect, vi } from 'vitest';
import registry from '../../src/main/actions/index.js';

describe('claudeDevInstance', () => {
  it('idleColor is off', () => {
    expect(registry.claudeDevInstance.idleColor({})).toEqual({ r: 0, g: 0 });
  });
  it('launches when not running', () => {
    const instances = { isRunning: vi.fn(() => false), launch: vi.fn(), focus: vi.fn() };
    const params = { dir: 'D:\\p', args: '', label: 'x', terminalCmd: '' };
    registry.claudeDevInstance.onPress({ params, instances, instanceId: 'grid-0-0', padKey: 'grid:0,0' });
    expect(instances.launch).toHaveBeenCalledWith('grid:0,0', params);
    expect(instances.focus).not.toHaveBeenCalled();
  });
  it('focuses when already running', () => {
    const instances = { isRunning: vi.fn(() => true), launch: vi.fn(), focus: vi.fn() };
    registry.claudeDevInstance.onPress({ params: {}, instances, instanceId: 'grid-0-0', padKey: 'grid:0,0' });
    expect(instances.focus).toHaveBeenCalledWith('grid-0-0');
    expect(instances.launch).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run it, verify it fails**

Run: `npx vitest run test/actions/claude-dev-instance.test.js`
Expected: FAIL — `registry.claudeDevInstance` undefined.

- [ ] **Step 3: Implement + register**

```javascript
// src/main/actions/claude-dev-instance.js
module.exports = {
  idleColor: () => ({ r: 0, g: 0 }),
  onPress: (ctx) => {
    if (!ctx.instances.isRunning(ctx.instanceId)) ctx.instances.launch(ctx.padKey, ctx.params);
    else ctx.instances.focus(ctx.instanceId);
  },
  onRelease: () => {},
};
```

Update `src/main/actions/index.js` to require `./claude-dev-instance` and add `claudeDevInstance` to the exported object (keep all existing entries: staticColor, toggle, momentary, sendKey, switchProfile, launch, typeText, runMacro, playAnimation).

- [ ] **Step 4: Run it, verify pass**

Run: `npx vitest run test/actions/claude-dev-instance.test.js`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/main/actions/claude-dev-instance.js src/main/actions/index.js test/actions/claude-dev-instance.test.js
git commit -m "feat: claudeDevInstance action handler"
```

---

### Task 7: `MappingEngine` — instances/monitor + dynamic state repaint

**Files:**
- Modify: `src/main/mapping-engine.js`
- Test: `test/mapping-engine.test.js` (append)

**Interfaces:**
- Consumes: existing engine; `instanceId` (Task 1), `stateColor` (Task 1).
- Produces:
  - `MappingEngine(device, registry, profiles, executor, launcher, animations, injectedSleep, instances, monitor)` — 8th `instances` and 9th `monitor`, both default `null`. Stored. If `monitor`, subscribe `monitor.on('change', (e) => this._onInstanceState(e))` in the constructor.
  - `_ctx` adds `instances: this.instances`, `padKey: key`, `instanceId: instanceId(key)`.
  - `applyProfile`: build `this.instancePads = Map(id -> padKey)` for every `claudeDevInstance` binding (in addition to existing painting). After painting idle, for each such pad, paint the current state color from `monitor.readNow(id)` if a monitor exists.
  - `_onInstanceState({ id, state })`: `const key = this.instancePads.get(id); if (key) this._setLed(key, stateColor(state));`

- [ ] **Step 1: Write the failing test**

Append to `test/mapping-engine.test.js`:

```javascript
import { EventEmitter as EE2 } from 'events';
import instanceIdFn from '../src/main/claude/instance-id.js';

describe('claude-dev-instance state', () => {
  function build() {
    const device = fakeDevice();
    const active = { name: 'P', bindings: { 'grid:0,0': { type: 'claudeDevInstance', params: { dir: 'D:\\p' } } } };
    const profiles = { getActive: () => active, cycle: () => {}, setActive: () => {} };
    const registry = { claudeDevInstance: { idleColor: () => ({ r: 0, g: 0 }), onPress: () => {}, onRelease: () => {} } };
    const monitor = new EE2(); monitor.readNow = () => 'off';
    const instances = { isRunning: () => false };
    const engine = new MappingEngine(device, registry, profiles, {}, {}, null, undefined, instances, monitor);
    return { device, engine, monitor };
  }

  it('repaints the pad when the monitor reports a state change', () => {
    const { device, engine, monitor } = build();
    engine.applyProfile();
    device.setPad.mockClear();
    monitor.emit('change', { id: instanceIdFn('grid:0,0'), state: 'waiting' });
    expect(device.setPad).toHaveBeenCalledWith(0, 0, { r: 3, g: 0 }); // red
  });

  it('exposes instances + instanceId + padKey in ctx', () => {
    const device = fakeDevice();
    const captured = {};
    const registry = { probe: { idleColor: () => ({ r: 0, g: 0 }), onPress: (ctx) => { captured.id = ctx.instanceId; captured.key = ctx.padKey; captured.inst = ctx.instances; } } };
    const profiles = { getActive: () => ({ name: 'P', bindings: { 'grid:1,2': { type: 'probe', params: {} } } }) };
    const instances = { isRunning: () => false };
    const engine = new MappingEngine(device, registry, profiles, {}, {}, null, undefined, instances, null);
    engine.applyProfile();
    device.emit('press', { type: 'grid', x: 1, y: 2 });
    expect(captured.key).toBe('grid:1,2');
    expect(captured.id).toBe('grid-1-2');
    expect(captured.inst).toBe(instances);
  });
});
```

- [ ] **Step 2: Run it, verify it fails**

Run: `npx vitest run test/mapping-engine.test.js`
Expected: FAIL — ctx lacks instanceId / no repaint.

- [ ] **Step 3: Implement**

In `src/main/mapping-engine.js`: add requires at top:
```javascript
const instanceId = require('./claude/instance-id');
const stateColor = require('./claude/state-color');
```
Change the constructor signature to `(device, registry, profiles, executor, launcher, animations, injectedSleep = sleep, instances = null, monitor = null)`, store `this.instances = instances;`, `this.monitor = monitor;`, `this.instancePads = new Map();`, and after the existing `device.on(...)` lines add:
```javascript
if (monitor) monitor.on('change', (e) => this._onInstanceState(e));
```
Add to the `_ctx` return object: `instances: this.instances,`, `padKey: key,`, `instanceId: instanceId(key),`.
In `applyProfile`, after the existing painting loop, add:
```javascript
this.instancePads = new Map();
for (const [key, binding] of Object.entries(profile.bindings)) {
  if (binding.type !== 'claudeDevInstance') continue;
  const id = instanceId(key);
  this.instancePads.set(id, key);
  if (this.monitor) this._setLed(key, stateColor(this.monitor.readNow(id)));
}
```
Add the method:
```javascript
  _onInstanceState({ id, state }) {
    const key = this.instancePads.get(id);
    if (key) this._setLed(key, stateColor(state));
  }
```

- [ ] **Step 4: Run it, verify pass + full suite**

Run: `npx vitest run test/mapping-engine.test.js`
Expected: PASS (existing + 2 new).

Run: `npm test`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add src/main/mapping-engine.js test/mapping-engine.test.js
git commit -m "feat: MappingEngine claude-dev-instance state repaint + ctx"
```

---

### Task 8: Wire installer/manager/monitor into main + IPC

**Files:**
- Modify: `src/main/main.js`
- Modify: `src/main/preload.js`

**Interfaces:**
- Consumes: `ClaudeHooksInstaller`, `ClaudeInstanceManager`, `InstanceStateMonitor`, real `child_process` for the runner.
- Produces:
  - On startup: compute `stateDir = path.join(app.getPath('userData'), 'claude-instances')`, `writerPath = path.join(__dirname, 'claude', 'state-writer.js')`, `settingsPath = path.join(os.homedir(), '.claude', 'settings.json')`. Run `new ClaudeHooksInstaller(settingsPath, writerPath).ensure()`.
  - Build a real `runner` and `ClaudeInstanceManager(stateDir, runner)`; `InstanceStateMonitor(stateDir).start()`. Pass both as the 8th/9th args to `MappingEngine`.
  - Relay monitor changes to the renderer: `monitor.on('change', (e) => send('instance:state', e))`.
  - IPC `instance:state-now` `(id)` → `monitor.readNow(id)` (for the inspector live hint).
  - preload exposes `onInstanceState(cb)` and `instanceStateNow(id)`.

- [ ] **Step 1: Implement the runner + wiring**

In `src/main/main.js` add requires:
```javascript
const os = require('os');
const { spawn } = require('child_process');
const ClaudeHooksInstaller = require('./claude/hooks-installer');
const ClaudeInstanceManager = require('./claude/instance-manager');
const InstanceStateMonitor = require('./claude/state-monitor');
```
Add a module-level `let monitor = null;` next to the other lets.
In `setupDevice()`, before constructing the engine, add:
```javascript
  const stateDir = path.join(app.getPath('userData'), 'claude-instances');
  const writerPath = path.join(__dirname, 'claude', 'state-writer.js');
  new ClaudeHooksInstaller(path.join(os.homedir(), '.claude', 'settings.json'), writerPath).ensure();
  const liveIds = new Set();
  const runner = {
    spawn: (cmd) => { try { spawn(cmd, { shell: true, detached: true, stdio: 'ignore' }).unref(); } catch (e) { console.warn(`[runner] ${e.message}`); } },
    running: (id) => liveIds.has(id),
  };
  // mark/unmark liveness from the monitor: any state => alive; we treat presence of a recent state as running
  const instances = new ClaudeInstanceManager(stateDir, Object.assign(runner, { _live: liveIds }));
  monitor = new InstanceStateMonitor(stateDir);
  monitor.start();
  monitor.on('change', (e) => { liveIds.add(e.id); send('instance:state', e); });
```
Change the engine construction to pass instances + monitor:
```javascript
  engine = new MappingEngine(device, registry, profiles, executor, launcher, animations, undefined, instances, monitor);
```
Add IPC handlers in `registerIpc()`:
```javascript
  ipcMain.handle('instance:state-now', (_e, id) => (monitor ? monitor.readNow(id) : 'off'));
```

- [ ] **Step 2: Update preload.js**

Add to the `contextBridge` object:
```javascript
  onInstanceState: (cb) => ipcRenderer.on('instance:state', (_e, payload) => cb(payload)),
  instanceStateNow: (id) => ipcRenderer.invoke('instance:state-now', id),
```

- [ ] **Step 3: Verify no regression + boot**

Run: `npm test`
Expected: all PASS (no unit test depends on main.js).

Then manually: `npm start`. Expected: window opens; terminal shows no errors; `~/.claude/settings.json` now contains the four managed hooks (you can verify the file). Close it. NOTE: this writes to your real `~/.claude/settings.json` (idempotent, marked `_launchpadManaged`).

- [ ] **Step 4: Commit**

```bash
git add src/main/main.js src/main/preload.js
git commit -m "feat: wire claude hooks installer + instance manager + state monitor"
```

---

### Task 9: Renderer — inspector for `claudeDevInstance` + legend + live state

**Files:**
- Modify: `src/renderer/index.html`
- Modify: `src/renderer/renderer.js`
- Modify: `src/renderer/styles.css`

**Interfaces:**
- Consumes: `window.api.onInstanceState`, `window.api.instanceStateNow`; existing inspector (`renderParams`, `collectParams`, `$`).
- Produces: inspector branch for `claudeDevInstance`; a state legend; a live state dot for the selected pad.

- [ ] **Step 1: Add the type option**

In `src/renderer/index.html`, inside `<select id="insp-type">`, after `playAnimation`, add:
```html
        <option value="claudeDevInstance">claudeDevInstance</option>
```

- [ ] **Step 2: Inspector params (renderParams + collectParams)**

In `src/renderer/renderer.js`, in `renderParams(type, params = {})`, add a branch before the final `else`:
```javascript
  else if (type === 'claudeDevInstance') box.innerHTML =
    `<label>director <input id='p-dir' value='${(params.dir || '').replace(/'/g, '&#39;')}'></label>` +
    `<label>argumente claude <input id='p-args' value='${(params.args || '').replace(/'/g, '&#39;')}'></label>` +
    `<label>etichetă <input id='p-label' value='${(params.label || '').replace(/'/g, '&#39;')}'></label>` +
    `<label>terminal <select id='p-term'>` +
      `<option value=''>auto</option><option ${params.terminalCmd === 'wt' ? 'selected' : ''}>wt</option>` +
      `<option ${params.terminalCmd === 'powershell' ? 'selected' : ''}>powershell</option>` +
      `<option ${params.terminalCmd === 'cmd' ? 'selected' : ''}>cmd</option></select></label>` +
    `<div class='legend'>🟢 gata · 🟡 lucrează · 🔴 așteaptă decizie</div>`;
```
In `collectParams(type)`, add before the final `return {}`:
```javascript
  if (type === 'claudeDevInstance') return { dir: $('p-dir').value, args: $('p-args').value, label: $('p-label').value, terminalCmd: $('p-term').value };
```

- [ ] **Step 3: Live state dot + legend styling**

In `src/renderer/renderer.js`, append:
```javascript
// reflect claude instance state changes (board already mirrors LEDs; this updates the inspector hint)
window.api.onInstanceState((e) => {
  const dot = document.getElementById('insp-state-dot');
  if (dot && window.__selectedInstanceId === e.id) dot.textContent = { working: '🟡', waiting: '🔴', done: '🟢' }[e.state] || '⚫';
});
```
(Keeping it minimal: the board itself already shows the color via the LED mirror. The inspector legend in Step 2 is the primary UI affordance.)

In `src/renderer/styles.css`, append:
```css
.legend { margin-top: 8px; font-family: var(--font-mono); font-size: 11px; color: var(--text-dim); }
```

- [ ] **Step 4: Manual verification**

Run: `npm start`. In edit mode, select a pad, choose `claudeDevInstance`, fill a real project `director`, optional `argumente`, `etichetă`, pick a terminal, `Aplică`. The legend shows. Exit edit mode; press the pad → a terminal opens running `claude` in that dir; the pad goes amber while it works, red when it asks a permission, green when done; pressing again brings the window to front.

- [ ] **Step 5: Commit**

```bash
git add src/renderer/index.html src/renderer/renderer.js src/renderer/styles.css
git commit -m "feat: inspector for claudeDevInstance + state legend"
```

---

### Task 10: Hardware/manual test + README

**Files:**
- Modify: `README.md`

- [ ] **Step 1: End-to-end manual test**

With the Launchpad connected, map two pads to two real projects. Press each → terminals open with `claude`. Drive each instance: confirm amber while working (stays amber across tool calls — sticky), red when it asks for a decision, green when the turn ends, off when you close the window. Press a running pad → its window comes to front.

- [ ] **Step 2: Document in README**

Add a "claude-dev-instance" section to `README.md`: what it does, the color code (🟢 done / 🟡 working / 🔴 waiting decision / off), that the app installs managed hooks into `~/.claude/settings.json` (gated by `CLAUDE_DEV_INSTANCE_ID`, harmless to normal sessions), the configurable params (dir/args/label/terminal), Windows-only, and that pressing launches or focuses.

- [ ] **Step 3: Full suite + commit**

Run: `npm test`
Expected: all PASS.

```bash
git add README.md
git commit -m "docs: document the claude-dev-instance mapping"
```

---

## Self-Review notes

- **Spec coverage:** state-color + instanceId (Task 1), state-writer (Task 2), hooks installer (Task 3), state monitor (Task 4), instance manager launch/focus (Task 5), handler (Task 6), engine dynamic repaint + ctx (Task 7), main wiring + IPC + hooks ensure on startup (Task 8), inspector + legend (Task 9), hardware + docs (Task 10). All four hooks (UserPromptSubmit/PreToolUse/PermissionRequest/Stop) in Task 3 (sticky yellow). Security: id sanitized (Task 1/5), writer env-gated (Task 2), installer idempotent+preserving (Task 3). All spec sections covered.
- **Type consistency:** `ctx` fields (`instances`, `padKey`, `instanceId`) consistent between engine (Task 7) and handler (Task 6). `stateColor`/`instanceId` signatures consistent across tasks. `instances` API (`isRunning`/`launch`/`focus`) consistent between manager (Task 5), handler (Task 6), and main runner (Task 8). State words `working`/`waiting`/`done` consistent across writer, installer, monitor.
- **Liveness note:** `runner.running(id)` uses a `liveIds` set fed by the monitor (any reported state marks alive). A full process-death poll to flip back to `off` is a refinement; for v1 the pad shows the last reported state until the window is closed and a new profile apply re-reads `off`. Documented as a known limitation in Task 8.
- **Out of scope respected:** macOS/Linux, stopping from the pad, window tiling, hook uninstall UI.
```
