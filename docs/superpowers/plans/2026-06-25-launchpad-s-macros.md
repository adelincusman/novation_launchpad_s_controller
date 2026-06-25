# Launchpad S — Macro-uri PC — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Adaugă trei tipuri noi de acțiuni — `launch` (deschide app/fișier/URL), `typeText` (tastează un șir) și `runMacro` (secvență de pași taste/text/delay) — peste `ActionRegistry`-ul existent.

**Architecture:** Handlere noi în `ActionRegistry`. `ActionExecutor` capătă `typeText`. Un modul nou `SystemLauncher` peste Electron `shell` (injectat în `MappingEngine`, expus în `ctx.launcher`). `runMacro` orchestrează pașii async cu un guard de re-entrancy pe `state.running` și LED activ→idle. Un helper `sleep` pentru delay-uri. `LaunchpadDevice`, `MidiService`, `ProfileManager`, `colors`, `layout`, `pad-key` rămân neatinse.

**Tech Stack:** Node.js + Electron (`shell`), `@nut-tree-fork/nut-js` (taste/text), `vitest`.

## Global Constraints

- Test runner: `vitest`. Single file: `npx vitest run <path>`; full suite: `npm test`.
- Culoare = `{ r: 0..3, g: 0..3 }`.
- Handler = `{ onPress(ctx), onRelease(ctx), idleColor(params) }`. `ctx = { setLed, params, state, executor, profiles, engine, launcher }`. `setLed(color)` pictează pad-ul curent; `state` = obiect mutabil per-pad deținut de engine.
- Source modules: CommonJS `module.exports`; tests: vitest ESM `import`.
- Niciun test nu deschide app-uri reale, nu tastează real, nu așteaptă timpi reali — `shell`, `keyboard` și `sleep` se injectează/mock-uiesc.
- Tipurile noi sunt aditive; `version` profil rămâne `1`; bindings necunoscute sunt deja ignorate de engine.
- Commit după fiecare task verde. Mesaje engleză, prefix `feat:`/`test:`/`chore:`.
- **URL vs cale locală** în `SystemLauncher`: o țintă e tratată ca URL dacă se potrivește `^[a-zA-Z][a-zA-Z0-9+.-]+:` — minim 2 caractere înainte de `:`, ca să NU clasifice greșit drive letters Windows (`C:\...`) drept URL. Altfel e cale locală.

---

### Task 1: Execution primitives — `sleep` + `ActionExecutor.typeText`

**Files:**
- Create: `src/main/sleep.js`
- Modify: `src/main/action-executor.js`
- Test: `test/sleep.test.js`, `test/action-executor.test.js` (append)

**Interfaces:**
- Consumes: existing `ActionExecutor(keyboard)` with `keyboard.type(...)`.
- Produces:
  - `sleep(ms)` — returns a Promise resolving after `ms` (via `setTimeout`).
  - `ActionExecutor.typeText(text)` — `async`, calls `keyboard.type(text)`; catches backend errors (no throw).

- [ ] **Step 1: Write the failing test for sleep**

```javascript
// test/sleep.test.js
import { describe, it, expect, vi } from 'vitest';
import sleep from '../src/main/sleep.js';

describe('sleep', () => {
  it('resolves after the given delay', async () => {
    vi.useFakeTimers();
    let done = false;
    const p = sleep(100).then(() => { done = true; });
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(100);
    await p;
    expect(done).toBe(true);
    vi.useRealTimers();
  });
});
```

- [ ] **Step 2: Run it, verify it fails**

Run: `npx vitest run test/sleep.test.js`
Expected: FAIL — cannot resolve `../src/main/sleep.js`.

- [ ] **Step 3: Implement sleep**

```javascript
// src/main/sleep.js
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

module.exports = sleep;
```

- [ ] **Step 4: Write the failing test for typeText**

Append to `test/action-executor.test.js` (the file already imports `ActionExecutor` and defines a `fakeKeyboard()` helper with a `type: vi.fn()` — reuse it):

```javascript
describe('ActionExecutor.typeText', () => {
  it('types the whole string', async () => {
    const kb = fakeKeyboard();
    const exec = new ActionExecutor(kb);
    await exec.typeText('Salut');
    expect(kb.type).toHaveBeenCalledWith('Salut');
  });

  it('does not throw when the backend fails', async () => {
    const kb = fakeKeyboard();
    kb.type.mockRejectedValueOnce(new Error('no display'));
    const exec = new ActionExecutor(kb);
    await expect(exec.typeText('x')).resolves.toBeUndefined();
  });
});
```

- [ ] **Step 5: Run it, verify it fails**

Run: `npx vitest run test/action-executor.test.js`
Expected: FAIL — `exec.typeText is not a function`.

- [ ] **Step 6: Implement typeText**

Add this method to the `ActionExecutor` class in `src/main/action-executor.js` (after `tapKey`):

```javascript
  async typeText(text) {
    try {
      await this.keyboard.type(text);
    } catch (e) {
      console.warn(`[ActionExecutor] typeText failed: ${e.message}`);
    }
  }
```

- [ ] **Step 7: Run both test files, verify pass**

Run: `npx vitest run test/sleep.test.js test/action-executor.test.js`
Expected: PASS (sleep 1 + action-executor existing 4 + new 2).

- [ ] **Step 8: Commit**

```bash
git add src/main/sleep.js src/main/action-executor.js test/sleep.test.js test/action-executor.test.js
git commit -m "feat: sleep helper and ActionExecutor.typeText"
```

---

### Task 2: `SystemLauncher`

**Files:**
- Create: `src/main/system-launcher.js`
- Test: `test/system-launcher.test.js`

**Interfaces:**
- Consumes: an Electron-`shell`-shaped object `{ openExternal(url), openPath(path) }` (both async; `openPath` resolves to `''` on success or an error string).
- Produces: `class SystemLauncher` with `constructor(shell)` and `async open(target)`. URL (matches `^[a-zA-Z][a-zA-Z0-9+.-]+:`) → `shell.openExternal`; else → `shell.openPath`, logging a non-empty error string. Never throws.

- [ ] **Step 1: Write the failing test**

```javascript
// test/system-launcher.test.js
import { describe, it, expect, vi } from 'vitest';
import SystemLauncher from '../src/main/system-launcher.js';

function fakeShell() {
  return {
    openExternal: vi.fn().mockResolvedValue(undefined),
    openPath: vi.fn().mockResolvedValue(''),
  };
}

describe('SystemLauncher.open', () => {
  it('opens an http URL externally', async () => {
    const shell = fakeShell();
    await new SystemLauncher(shell).open('https://example.com');
    expect(shell.openExternal).toHaveBeenCalledWith('https://example.com');
    expect(shell.openPath).not.toHaveBeenCalled();
  });

  it('opens a mailto URL externally', async () => {
    const shell = fakeShell();
    await new SystemLauncher(shell).open('mailto:a@b.com');
    expect(shell.openExternal).toHaveBeenCalledWith('mailto:a@b.com');
  });

  it('opens a Windows path locally (drive letter is not a URL)', async () => {
    const shell = fakeShell();
    await new SystemLauncher(shell).open('C:\\Program Files\\App\\App.exe');
    expect(shell.openPath).toHaveBeenCalledWith('C:\\Program Files\\App\\App.exe');
    expect(shell.openExternal).not.toHaveBeenCalled();
  });

  it('does not throw when openPath returns an error string', async () => {
    const shell = fakeShell();
    shell.openPath.mockResolvedValueOnce('No application is associated');
    await expect(new SystemLauncher(shell).open('C:\\missing')).resolves.toBeUndefined();
  });

  it('does not throw when the backend throws', async () => {
    const shell = fakeShell();
    shell.openExternal.mockRejectedValueOnce(new Error('boom'));
    await expect(new SystemLauncher(shell).open('https://x')).resolves.toBeUndefined();
  });
});
```

- [ ] **Step 2: Run it, verify it fails**

Run: `npx vitest run test/system-launcher.test.js`
Expected: FAIL — cannot resolve `../src/main/system-launcher.js`.

- [ ] **Step 3: Implement SystemLauncher**

```javascript
// src/main/system-launcher.js
const URL_SCHEME = /^[a-zA-Z][a-zA-Z0-9+.-]+:/; // 2+ chars before ':' → not a Windows drive letter

class SystemLauncher {
  constructor(shell) {
    this.shell = shell;
  }

  async open(target) {
    try {
      if (URL_SCHEME.test(target)) {
        await this.shell.openExternal(target);
      } else {
        const err = await this.shell.openPath(target);
        if (err) console.warn(`[SystemLauncher] openPath: ${err}`);
      }
    } catch (e) {
      console.warn(`[SystemLauncher] open failed for ${target}: ${e.message}`);
    }
  }
}

module.exports = SystemLauncher;
```

- [ ] **Step 4: Run it, verify pass**

Run: `npx vitest run test/system-launcher.test.js`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/main/system-launcher.js test/system-launcher.test.js
git commit -m "feat: SystemLauncher over Electron shell"
```

---

### Task 3: `launch` + `typeText` handlers

**Files:**
- Create: `src/main/actions/launch.js`, `src/main/actions/type-text.js`
- Modify: `src/main/actions/index.js`
- Test: `test/actions/launch.test.js`, `test/actions/type-text.test.js`

**Interfaces:**
- Consumes: `ctx = { setLed, params, executor, launcher }`. `launcher.open(target)`, `executor.typeText(text)`.
- Produces: handlers `launch` and `typeText` added to `registry`.
  - `launch`: `idleColor → params.color`; `onPress` calls `launcher.open(params.target)` then `setLed(params.color)`; `onRelease` no-op.
  - `typeText`: `idleColor → params.color`; `onPress` calls `executor.typeText(params.text)` then `setLed(params.color)`; `onRelease` no-op.

- [ ] **Step 1: Write the failing tests**

```javascript
// test/actions/launch.test.js
import { describe, it, expect, vi } from 'vitest';
import registry from '../../src/main/actions/index.js';

const GREEN = { r: 0, g: 3 };

describe('launch', () => {
  it('idleColor returns its color', () => {
    expect(registry.launch.idleColor({ target: 'x', color: GREEN })).toEqual(GREEN);
  });
  it('opens the target once on press', () => {
    const launcher = { open: vi.fn() };
    const setLed = vi.fn();
    registry.launch.onPress({ setLed, launcher, params: { target: 'https://x', color: GREEN }, state: {} });
    expect(launcher.open).toHaveBeenCalledTimes(1);
    expect(launcher.open).toHaveBeenCalledWith('https://x');
  });
});
```

```javascript
// test/actions/type-text.test.js
import { describe, it, expect, vi } from 'vitest';
import registry from '../../src/main/actions/index.js';

const GREEN = { r: 0, g: 3 };

describe('typeText', () => {
  it('idleColor returns its color', () => {
    expect(registry.typeText.idleColor({ text: 'hi', color: GREEN })).toEqual(GREEN);
  });
  it('types the configured text once on press', () => {
    const executor = { typeText: vi.fn() };
    const setLed = vi.fn();
    registry.typeText.onPress({ setLed, executor, params: { text: 'Salut', color: GREEN }, state: {} });
    expect(executor.typeText).toHaveBeenCalledTimes(1);
    expect(executor.typeText).toHaveBeenCalledWith('Salut');
  });
});
```

- [ ] **Step 2: Run them, verify they fail**

Run: `npx vitest run test/actions/launch.test.js test/actions/type-text.test.js`
Expected: FAIL — `registry.launch`/`registry.typeText` undefined.

- [ ] **Step 3: Implement the handlers**

```javascript
// src/main/actions/launch.js
module.exports = {
  idleColor: (params) => params.color,
  onPress: (ctx) => {
    ctx.launcher.open(ctx.params.target);
    ctx.setLed(ctx.params.color);
  },
  onRelease: () => {},
};
```

```javascript
// src/main/actions/type-text.js
module.exports = {
  idleColor: (params) => params.color,
  onPress: (ctx) => {
    ctx.executor.typeText(ctx.params.text);
    ctx.setLed(ctx.params.color);
  },
  onRelease: () => {},
};
```

- [ ] **Step 4: Register them**

Update `src/main/actions/index.js` to:

```javascript
const staticColor = require('./static-color');
const toggle = require('./toggle');
const momentary = require('./momentary');
const sendKey = require('./send-key');
const switchProfile = require('./switch-profile');
const launch = require('./launch');
const typeText = require('./type-text');

module.exports = { staticColor, toggle, momentary, sendKey, switchProfile, launch, typeText };
```

- [ ] **Step 5: Run them, verify pass**

Run: `npx vitest run test/actions/launch.test.js test/actions/type-text.test.js`
Expected: PASS (2 + 2).

- [ ] **Step 6: Commit**

```bash
git add src/main/actions/launch.js src/main/actions/type-text.js src/main/actions/index.js test/actions/launch.test.js test/actions/type-text.test.js
git commit -m "feat: launch and typeText action handlers"
```

---

### Task 4: `runMacro` handler

**Files:**
- Create: `src/main/actions/run-macro.js`
- Modify: `src/main/actions/index.js`
- Test: `test/actions/run-macro.test.js`

**Interfaces:**
- Consumes: `ctx = { setLed, params, state, executor }`; `executor.tapKey(spec)`, `executor.typeText(text)`; `sleep(ms)` from `../sleep`.
- Produces: handler `runMacro` added to `registry`.
  - `idleColor → params.color`.
  - `onPress(ctx)` is `async`: if `state.running` return; else set `running`, `setLed(activeColor)`, run steps in order (`key→tapKey`, `text→typeText`, `delay→sleep`), unknown kind warned and skipped; `finally` resets `running` and `setLed(color)`.
  - `onRelease` no-op.

- [ ] **Step 1: Write the failing test**

The test mocks the `sleep` module so no real time passes.

```javascript
// test/actions/run-macro.test.js
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../src/main/sleep.js', () => ({ default: vi.fn().mockResolvedValue(undefined) }));
import sleep from '../../src/main/sleep.js';
import registry from '../../src/main/actions/index.js';

const ACTIVE = { r: 3, g: 3 };
const IDLE = { r: 0, g: 3 };

function makeCtx(steps, state = {}) {
  return {
    setLed: vi.fn(),
    executor: { tapKey: vi.fn().mockResolvedValue(undefined), typeText: vi.fn().mockResolvedValue(undefined) },
    state,
    params: { steps, activeColor: ACTIVE, color: IDLE },
  };
}

beforeEach(() => { vi.clearAllMocks(); });

describe('runMacro', () => {
  it('idleColor returns its color', () => {
    expect(registry.runMacro.idleColor({ color: IDLE })).toEqual(IDLE);
  });

  it('runs steps in order: key, text, delay', async () => {
    const ctx = makeCtx([
      { kind: 'key', value: 'Ctrl+C' },
      { kind: 'text', value: 'hi' },
      { kind: 'delay', value: 50 },
    ]);
    await registry.runMacro.onPress(ctx);
    expect(ctx.executor.tapKey).toHaveBeenCalledWith('Ctrl+C');
    expect(ctx.executor.typeText).toHaveBeenCalledWith('hi');
    expect(sleep).toHaveBeenCalledWith(50);
  });

  it('lights activeColor at start and idle color at end', async () => {
    const ctx = makeCtx([{ kind: 'key', value: 'A' }]);
    await registry.runMacro.onPress(ctx);
    expect(ctx.setLed).toHaveBeenNthCalledWith(1, ACTIVE);
    expect(ctx.setLed).toHaveBeenLastCalledWith(IDLE);
  });

  it('ignores a press while already running', async () => {
    const ctx = makeCtx([{ kind: 'key', value: 'A' }], { running: true });
    await registry.runMacro.onPress(ctx);
    expect(ctx.executor.tapKey).not.toHaveBeenCalled();
  });

  it('resets running and idle color even if a step throws', async () => {
    const ctx = makeCtx([{ kind: 'key', value: 'A' }]);
    ctx.executor.tapKey.mockRejectedValueOnce(new Error('device gone'));
    await registry.runMacro.onPress(ctx);
    expect(ctx.state.running).toBe(false);
    expect(ctx.setLed).toHaveBeenLastCalledWith(IDLE);
  });

  it('skips an unknown step kind and runs the rest', async () => {
    const ctx = makeCtx([{ kind: 'bogus', value: 1 }, { kind: 'key', value: 'B' }]);
    await registry.runMacro.onPress(ctx);
    expect(ctx.executor.tapKey).toHaveBeenCalledWith('B');
  });
});
```

- [ ] **Step 2: Run it, verify it fails**

Run: `npx vitest run test/actions/run-macro.test.js`
Expected: FAIL — `registry.runMacro` undefined.

- [ ] **Step 3: Implement the handler**

```javascript
// src/main/actions/run-macro.js
const sleep = require('../sleep');

module.exports = {
  idleColor: (params) => params.color,
  onPress: async (ctx) => {
    if (ctx.state.running) return;
    ctx.state.running = true;
    try {
      ctx.setLed(ctx.params.activeColor);
      for (const step of ctx.params.steps) {
        if (step.kind === 'key') await ctx.executor.tapKey(step.value);
        else if (step.kind === 'text') await ctx.executor.typeText(step.value);
        else if (step.kind === 'delay') await sleep(Math.max(0, Number(step.value) || 0));
        else console.warn(`[runMacro] unknown step kind: ${step.kind}`);
      }
    } finally {
      ctx.state.running = false;
      ctx.setLed(ctx.params.color);
    }
  },
  onRelease: () => {},
};
```

- [ ] **Step 4: Register it**

Update `src/main/actions/index.js` to add `runMacro`:

```javascript
const staticColor = require('./static-color');
const toggle = require('./toggle');
const momentary = require('./momentary');
const sendKey = require('./send-key');
const switchProfile = require('./switch-profile');
const launch = require('./launch');
const typeText = require('./type-text');
const runMacro = require('./run-macro');

module.exports = { staticColor, toggle, momentary, sendKey, switchProfile, launch, typeText, runMacro };
```

- [ ] **Step 5: Run it, verify pass**

Run: `npx vitest run test/actions/run-macro.test.js`
Expected: PASS (6 tests).

- [ ] **Step 6: Commit**

```bash
git add src/main/actions/run-macro.js src/main/actions/index.js test/actions/run-macro.test.js
git commit -m "feat: runMacro action handler with re-entrancy guard"
```

---

### Task 5: Inject `launcher` into `MappingEngine`

**Files:**
- Modify: `src/main/mapping-engine.js`
- Test: `test/mapping-engine.test.js` (append)

**Interfaces:**
- Consumes: existing `MappingEngine(device, registry, profiles, executor)`.
- Produces: `MappingEngine(device, registry, profiles, executor, launcher)` — `launcher` stored and exposed in `ctx.launcher` from `_ctx`. The engine also exposes `sleep` (required from `../sleep`) in `ctx.sleep` so `runMacro` can `await ctx.sleep(ms)` (the macro handler takes sleep via ctx, not a module import — keeps the codebase CommonJS and avoids module-mock issues). All other behavior unchanged.

- [ ] **Step 1: Write the failing test**

Append to `test/mapping-engine.test.js`. The file already builds a fake device (`EventEmitter` with `setPad/setTop/setScene/reset` spies), a `registry`, a `profiles` stub, and constructs the engine in `beforeEach`. Add a test that the engine passes `launcher` into the ctx a handler receives. Because the existing `beforeEach` constructs the engine without a launcher, this test builds its own engine instance:

```javascript
describe('launcher injection', () => {
  it('passes launcher into the handler ctx', () => {
    const captured = {};
    const reg = { probe: { idleColor: () => ({ r: 0, g: 0 }), onPress: (ctx) => { captured.launcher = ctx.launcher; } } };
    const prof = { getActive: () => ({ name: 'P', bindings: { 'grid:0,0': { type: 'probe', params: {} } } }) };
    const launcher = { open: () => {} };
    const dev = fakeDevice(); // helper already defined in this file
    const eng = new MappingEngine(dev, reg, prof, {}, launcher);
    eng.applyProfile();
    dev.emit('press', { type: 'grid', x: 0, y: 0 });
    expect(captured.launcher).toBe(launcher);
  });
});
```

NOTE: if the existing helper that builds the fake device has a different name than `fakeDevice`, use that name. Check the top of `test/mapping-engine.test.js` and adapt.

- [ ] **Step 2: Run it, verify it fails**

Run: `npx vitest run test/mapping-engine.test.js`
Expected: FAIL — `captured.launcher` is `undefined` (engine doesn't pass it yet).

- [ ] **Step 3: Implement**

At the top of `src/main/mapping-engine.js`, add the sleep require (next to the existing pad-key require):

```javascript
const sleep = require('../sleep');
```

Change the constructor signature and store the launcher:

```javascript
  constructor(device, registry, profiles, executor, launcher) {
    this.device = device;
    this.registry = registry;
    this.profiles = profiles;
    this.executor = executor;
    this.launcher = launcher;
    this.state = new Map(); // padKey -> per-pad state object
    this.activeProfile = null; // cached; refreshed by applyProfile()
    device.on('press', (ev) => this._handle(ev, 'onPress'));
    device.on('release', (ev) => this._handle(ev, 'onRelease'));
  }
```

And in `_ctx`, add `launcher` and `sleep`:

```javascript
  _ctx(key, binding) {
    if (!this.state.has(key)) this.state.set(key, {});
    return {
      setLed: (color) => this._setLed(key, color),
      params: binding.params,
      state: this.state.get(key),
      executor: this.executor,
      profiles: this.profiles,
      engine: this,
      launcher: this.launcher,
      sleep,
    };
  }
```

- [ ] **Step 4: Run it, verify pass + full suite**

Run: `npx vitest run test/mapping-engine.test.js`
Expected: PASS (existing tests + new launcher test).

Run: `npm test`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add src/main/mapping-engine.js test/mapping-engine.test.js
git commit -m "feat: expose launcher in MappingEngine ctx"
```

---

### Task 6: Wire `SystemLauncher` into main process

**Files:**
- Modify: `src/main/main.js`

**Interfaces:**
- Consumes: `SystemLauncher`, Electron `shell`, existing `MappingEngine` construction in `setupDevice()`.
- Produces: a `SystemLauncher` built from Electron `shell`, passed as the 5th argument to `new MappingEngine(...)`.

- [ ] **Step 1: Add the require and construct the launcher**

In `src/main/main.js`, add to the top-level requires (alongside the others):

```javascript
const { app, BrowserWindow, ipcMain, shell } = require('electron');
const SystemLauncher = require('./system-launcher');
```

(Note: `shell` is added to the existing `electron` destructure; do not duplicate the `require('electron')` line.)

In `setupDevice()`, where the engine is currently constructed:

```javascript
  const executor = new ActionExecutor(Object.assign(keyboard, { Key }));
  const launcher = new SystemLauncher(shell);
  engine = new MappingEngine(device, registry, profiles, executor, launcher);
```

- [ ] **Step 2: Verify no unit regression + boot**

Run: `npm test`
Expected: all PASS (no unit test depends on main.js).

Then manually: `npm start`. Expected: window opens, terminal shows no errors about missing modules. Close it.

- [ ] **Step 3: Commit**

```bash
git add src/main/main.js
git commit -m "feat: construct SystemLauncher and pass it to MappingEngine"
```

---

### Task 7: Renderer inspector — launch / typeText / runMacro + step editor

**Files:**
- Modify: `src/renderer/index.html` (add the 3 options to `#insp-type`)
- Modify: `src/renderer/renderer.js`
- Modify: `src/renderer/styles.css`

**Interfaces:**
- Consumes: existing inspector (`renderParams(type, params)`, `collectParams(type)`, `colorSelect(id, value)`, `$`), `window.api.setMapping(key, binding)`.
- Produces: UI only (verified manually). New inspector branches for `launch`, `typeText`, `runMacro`, the last with a visual step editor.

- [ ] **Step 1: Add the three options to the type dropdown**

In `src/renderer/index.html`, inside `<select id="insp-type">`, after the `switchProfile` option, add:

```html
        <option value="launch">launch</option>
        <option value="typeText">typeText</option>
        <option value="runMacro">runMacro</option>
```

- [ ] **Step 2: Extend `renderParams` for the three new types**

In `src/renderer/renderer.js`, in `renderParams(type, params = {})`, add these branches before the final `else box.innerHTML = '';`:

```javascript
  else if (type === 'launch') box.innerHTML = `<label>target <input id='p-target' value='${(params.target || '').replace(/'/g, '&#39;')}'></label>` + colorSelect('color', params.color);
  else if (type === 'typeText') box.innerHTML = `<label>text <textarea id='p-text' rows='3'>${(params.text || '').replace(/</g, '&lt;')}</textarea></label>` + colorSelect('color', params.color);
  else if (type === 'runMacro') { box.innerHTML = ''; renderMacroEditor(box, params); }
```

- [ ] **Step 3: Add the macro step editor functions**

In `src/renderer/renderer.js`, add these functions (near `renderParams`):

```javascript
const STEP_KINDS = ['key', 'delay', 'text'];

function macroStepRow(step = { kind: 'key', value: '' }) {
  const row = document.createElement('div');
  row.className = 'macro-step';
  const kind = document.createElement('select');
  kind.className = 'step-kind';
  kind.innerHTML = STEP_KINDS.map((k) => `<option ${k === step.kind ? 'selected' : ''}>${k}</option>`).join('');
  const value = document.createElement('input');
  value.className = 'step-value';
  value.value = step.value !== undefined ? step.value : '';
  const up = document.createElement('button'); up.textContent = '↑'; up.type = 'button';
  const down = document.createElement('button'); down.textContent = '↓'; down.type = 'button';
  const del = document.createElement('button'); del.textContent = '✕'; del.type = 'button';
  up.addEventListener('click', () => { if (row.previousElementSibling) row.parentNode.insertBefore(row, row.previousElementSibling); });
  down.addEventListener('click', () => { if (row.nextElementSibling) row.parentNode.insertBefore(row.nextElementSibling, row); });
  del.addEventListener('click', () => row.remove());
  row.append(kind, value, up, down, del);
  return row;
}

function renderMacroEditor(box, params = {}) {
  const steps = document.createElement('div');
  steps.id = 'macro-steps';
  (params.steps || []).forEach((s) => steps.appendChild(macroStepRow(s)));
  const add = document.createElement('button');
  add.textContent = '+ Adaugă pas';
  add.type = 'button';
  add.addEventListener('click', () => steps.appendChild(macroStepRow()));
  box.append(steps, add);
  const colors = document.createElement('div');
  colors.innerHTML = colorSelect('activeColor', params.activeColor) + colorSelect('color', params.color);
  box.appendChild(colors);
}

function collectMacroSteps() {
  const rows = [...document.querySelectorAll('#macro-steps .macro-step')];
  return rows.map((row) => {
    const kind = row.querySelector('.step-kind').value;
    const raw = row.querySelector('.step-value').value;
    return { kind, value: kind === 'delay' ? Number(raw) : raw };
  });
}
```

- [ ] **Step 4: Extend `collectParams` for the new types**

In `src/renderer/renderer.js`, in `collectParams(type)`, add before the final `return {};`:

```javascript
  if (type === 'launch') return { target: $('p-target').value, color: colorOf('color') };
  if (type === 'typeText') return { text: $('p-text').value, color: colorOf('color') };
  if (type === 'runMacro') return { steps: collectMacroSteps(), activeColor: colorOf('activeColor'), color: colorOf('color') };
```

(`colorOf` is the helper already defined inside `collectParams`.)

- [ ] **Step 5: Style the step editor**

Append to `src/renderer/styles.css`:

```css
.macro-step { display: flex; gap: 4px; margin: 4px 0; align-items: center; }
.macro-step .step-kind { flex: 0 0 70px; }
.macro-step .step-value { flex: 1 1 auto; min-width: 0; }
.macro-step button { flex: 0 0 auto; padding: 2px 6px; }
#insp-params textarea { width: 100%; box-sizing: border-box; }
```

- [ ] **Step 6: Manual verification**

Run: `npm start`. In edit mode, select a pad and for each new type:
1. `launch` → target field + color appear; set a target, Aplică (no console error).
2. `typeText` → textarea + color appear; type text, Aplică.
3. `runMacro` → step editor appears; add steps (key/delay/text), reorder with ↑/↓, delete with ✕, set activeColor + color, Aplică. Re-select the pad and confirm the steps round-trip (reload from `activeProfile.bindings`).

Confirm no console errors and that the inspector still works for the original 5 types.

- [ ] **Step 7: Commit**

```bash
git add src/renderer/index.html src/renderer/renderer.js src/renderer/styles.css
git commit -m "feat: inspector support for launch/typeText/runMacro with step editor"
```

---

### Task 8: Hardware test + README

**Files:**
- Modify: `README.md`

**Interfaces:**
- Consumes: the full app.
- Produces: documented, hardware-verified macros.

- [ ] **Step 1: Build a test profile via the UI**

Run `npm start` with the Launchpad connected. In edit mode, bind:
- `grid:0,0` → `launch`, target a URL (e.g. `https://example.com`) or an app path
- `grid:1,0` → `typeText`, text `Salut din Launchpad`
- `grid:2,0` → `runMacro`, steps: `key Ctrl+A`, `delay 100`, `key Ctrl+C`; activeColor amber, color green

- [ ] **Step 2: Verify on hardware**

Confirm:
- `launch` opens the URL/app.
- `typeText` types the string into a focused text editor.
- `runMacro` runs the sequence; the pad shows the active color while running, then returns to idle; a second press while running is ignored.

- [ ] **Step 3: Document in README**

Add the new action types to the "Profiluri și mapare" section of `README.md`: `launch` (target = cale sau URL), `typeText` (text), `runMacro` (pași `key`/`delay`/`text`, culoare activă cât rulează). Note that launch uses Electron `shell` (no arbitrary shell commands).

- [ ] **Step 4: Full suite + commit**

Run: `npm test`
Expected: all PASS.

```bash
git add README.md
git commit -m "docs: document PC macro action types"
```

---

## Self-Review notes

- **Spec coverage:** `launch` (Task 3), `typeText` handler (Task 3) + `ActionExecutor.typeText` (Task 1), `runMacro` (Task 4), `SystemLauncher` (Task 2), `sleep` (Task 1), launcher in ctx (Task 5), main wiring (Task 6), UI inspector + step editor (Task 7), hardware + docs (Task 8), error handling (caught in each executor/launcher/handler), re-entrancy guard + finally (Task 4). All spec sections covered.
- **Deviation from spec (intentional, correctness):** URL-detection regex uses `+` (2+ chars before `:`) instead of the spec's `*`, so Windows drive letters (`C:\...`) are not misclassified as URLs. The spec text is corrected to match.
- **Type consistency:** `ctx` fields (`setLed/params/state/executor/profiles/engine/launcher`) consistent across handlers (Tasks 3–4) and engine (Task 5). Step shape `{ kind, value }` consistent between run-macro handler (Task 4) and the renderer step editor (Task 7). `SystemLauncher.open` / `ActionExecutor.typeText` / `sleep` signatures consistent across producer and consumer tasks.
- **Out of scope respected:** no media/volume, no release-triggered macros, no loops/conditions, no live recording.
```
