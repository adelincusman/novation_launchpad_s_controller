# Launchpad S — Mapare configurabilă + profiluri — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Construiește un strat de mapare configurabilă peste `LaunchpadDevice`: utilizatorul leagă pad-uri de acțiuni (vizuale + un macro `sendKey` + comutare profil), salvează/comută profiluri din UI și de pe hardware.

**Architecture:** Un `MappingEngine` se abonează la evenimentele `press`/`release` ale `LaunchpadDevice` și rutează fiecare apăsare către un handler de acțiune înregistrat într-un `ActionRegistry`. Handler-ele sunt izolate de geometria device-ului prin `ctx.setLed(color)`. `ProfileManager` persistă profiluri ca JSON în `userData`. `ActionExecutor` izolează efectele pe PC (nut.js). `LaunchpadDevice`, `MidiService`, `colors`, `layout` rămân neatinse.

**Tech Stack:** Node.js + Electron, `easymidi` (existent), `@nut-tree-fork/nut-js` (nou, macro taste), `electron-rebuild` (nou, recompilează modulul nativ), `vitest` (teste, existent).

## Global Constraints

- Test runner: `vitest`. Rulează un fișier cu `npx vitest run <path>`; toată suita cu `npm test`.
- Culoare = obiect `{ r: 0..3, g: 0..3 }` peste tot (ca în `src/shared/colors.js`).
- `LaunchpadDevice` API: `setPad(x,y,color)`, `setTop(i,color)`, `setScene(i,color)`, `reset()`; evenimente `press`/`release` cu payload `{type:'grid',x,y}` / `{type:'top',i}` / `{type:'scene',i}`.
- Cheie pad (string): `"grid:x,y"`, `"top:i"`, `"scene:i"`.
- Handler de acțiune = obiect `{ onPress(ctx), onRelease(ctx), idleColor(params) }`. `ctx = { setLed, params, state, executor, profiles, engine }`. `setLed(color)` pictează pad-ul curent. `state` = obiect mutabil per-pad deținut de engine.
- Tipuri de acțiuni: `staticColor`, `toggle`, `momentary`, `sendKey`, `switchProfile`.
- Niciun test nu atinge tastatura reală sau directorul `userData` real — `ActionExecutor` și directorul de profiluri se injectează/mock-uiesc.
- Commit după fiecare task verde. Mesaje în engleză, prefix `feat:`/`test:`/`chore:`.

---

### Task 1: pad-key — mapare eveniment ↔ cheie pad

**Files:**
- Create: `src/shared/pad-key.js`
- Test: `test/pad-key.test.js`

**Interfaces:**
- Consumes: nimic (modul pur).
- Produces:
  - `eventToKey(decoded)` — `{type:'grid',x,y}` / `{type:'top',i}` / `{type:'scene',i}` → string `"grid:x,y"` / `"top:i"` / `"scene:i"`.
  - `parseKey(key)` — string → `{type:'grid',x,y}` / `{type:'top',i}` / `{type:'scene',i}`.

- [ ] **Step 1: Write the failing test**

```javascript
// test/pad-key.test.js
import { describe, it, expect } from 'vitest';
import { eventToKey, parseKey } from '../src/shared/pad-key.js';

describe('eventToKey', () => {
  it('encodes grid events', () => {
    expect(eventToKey({ type: 'grid', x: 3, y: 5 })).toBe('grid:3,5');
  });
  it('encodes top events', () => {
    expect(eventToKey({ type: 'top', i: 2 })).toBe('top:2');
  });
  it('encodes scene events', () => {
    expect(eventToKey({ type: 'scene', i: 7 })).toBe('scene:7');
  });
});

describe('parseKey', () => {
  it('parses grid keys', () => {
    expect(parseKey('grid:3,5')).toEqual({ type: 'grid', x: 3, y: 5 });
  });
  it('parses top keys', () => {
    expect(parseKey('top:2')).toEqual({ type: 'top', i: 2 });
  });
  it('parses scene keys', () => {
    expect(parseKey('scene:7')).toEqual({ type: 'scene', i: 7 });
  });
  it('round-trips every grid cell', () => {
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const ev = { type: 'grid', x, y };
        expect(parseKey(eventToKey(ev))).toEqual(ev);
      }
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/pad-key.test.js`
Expected: FAIL — `Failed to resolve import '../src/shared/pad-key.js'`.

- [ ] **Step 3: Write minimal implementation**

```javascript
// src/shared/pad-key.js
function eventToKey(decoded) {
  if (decoded.type === 'grid') return `grid:${decoded.x},${decoded.y}`;
  return `${decoded.type}:${decoded.i}`;
}

function parseKey(key) {
  const [type, rest] = key.split(':');
  if (type === 'grid') {
    const [x, y] = rest.split(',').map(Number);
    return { type: 'grid', x, y };
  }
  return { type, i: Number(rest) };
}

module.exports = { eventToKey, parseKey };
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/pad-key.test.js`
Expected: PASS (8 tests).

- [ ] **Step 5: Commit**

```bash
git add src/shared/pad-key.js test/pad-key.test.js
git commit -m "feat: pad-key event<->string mapping"
```

---

### Task 2: ActionExecutor — wrapper nut.js pentru taste

**Files:**
- Modify: `package.json` (adaugă dependențe + script rebuild)
- Create: `src/main/action-executor.js`
- Test: `test/action-executor.test.js`

**Interfaces:**
- Consumes: nimic (nut.js injectat în constructor pentru testare).
- Produces:
  - `class ActionExecutor` cu `constructor(keyboard)` (keyboard = API stil nut.js cu `type(...keys)` și obiectul `Key`).
  - `async tapKey(spec)` — spec ex. `"F5"`, `"Ctrl+C"`. Parsează modificatorii (`Ctrl`, `Shift`, `Alt`, `Meta`) + tasta finală și apelează `keyboard.type(...)`. Erorile sunt prinse și logate (no-op la eșec).

- [ ] **Step 1: Install dependencies**

Run:
```bash
npm install @nut-tree-fork/nut-js
npm install --save-dev electron-rebuild
```

Then add to `package.json` `"scripts"` (keep existing scripts):
```json
"rebuild": "electron-rebuild -f -w @nut-tree-fork/nut-js"
```

Expected: dependencies appear in `package.json`; `node_modules/@nut-tree-fork/nut-js` exists.

- [ ] **Step 2: Write the failing test**

```javascript
// test/action-executor.test.js
import { describe, it, expect, vi } from 'vitest';
import ActionExecutor from '../src/main/action-executor.js';

function fakeKeyboard() {
  return {
    type: vi.fn().mockResolvedValue(undefined),
    Key: { F5: 'F5', LeftControl: 'Ctrl', C: 'C', LeftShift: 'Shift', LeftAlt: 'Alt', LeftSuper: 'Meta' },
  };
}

describe('ActionExecutor.tapKey', () => {
  it('types a single key', async () => {
    const kb = fakeKeyboard();
    const exec = new ActionExecutor(kb);
    await exec.tapKey('F5');
    expect(kb.type).toHaveBeenCalledWith('F5');
  });

  it('types a key with modifiers in order', async () => {
    const kb = fakeKeyboard();
    const exec = new ActionExecutor(kb);
    await exec.tapKey('Ctrl+C');
    expect(kb.type).toHaveBeenCalledWith('Ctrl', 'C');
  });

  it('does not throw when the keyboard backend fails', async () => {
    const kb = fakeKeyboard();
    kb.type.mockRejectedValueOnce(new Error('no display'));
    const exec = new ActionExecutor(kb);
    await expect(exec.tapKey('F5')).resolves.toBeUndefined();
  });

  it('ignores an unknown key spec without throwing', async () => {
    const kb = fakeKeyboard();
    const exec = new ActionExecutor(kb);
    await expect(exec.tapKey('Nope+Zzz')).resolves.toBeUndefined();
    expect(kb.type).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run test/action-executor.test.js`
Expected: FAIL — cannot resolve `../src/main/action-executor.js`.

- [ ] **Step 4: Write minimal implementation**

```javascript
// src/main/action-executor.js
const MODIFIERS = { Ctrl: 'LeftControl', Shift: 'LeftShift', Alt: 'LeftAlt', Meta: 'LeftSuper' };

class ActionExecutor {
  constructor(keyboard) {
    this.keyboard = keyboard; // nut.js `keyboard` with a `Key` map
  }

  _resolve(token) {
    const Key = this.keyboard.Key;
    if (MODIFIERS[token] && Key[MODIFIERS[token]] !== undefined) return Key[MODIFIERS[token]];
    if (Key[token] !== undefined) return Key[token];
    return undefined;
  }

  async tapKey(spec) {
    try {
      const tokens = spec.split('+').map((t) => t.trim());
      const keys = tokens.map((t) => this._resolve(t));
      if (keys.some((k) => k === undefined)) {
        console.warn(`[ActionExecutor] unknown key spec: ${spec}`);
        return;
      }
      await this.keyboard.type(...keys);
    } catch (e) {
      console.warn(`[ActionExecutor] tapKey failed for ${spec}: ${e.message}`);
    }
  }
}

module.exports = ActionExecutor;
```

Note: the fake keyboard's `Key` maps `LeftControl: 'Ctrl'`, `C: 'C'`, `F5: 'F5'` so the asserted `type('Ctrl', 'C')` / `type('F5')` calls match. The real nut.js `Key` enum is wired in Task 8.

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run test/action-executor.test.js`
Expected: PASS (4 tests).

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json src/main/action-executor.js test/action-executor.test.js
git commit -m "feat: ActionExecutor wrapping nut.js key input"
```

---

### Task 3: ActionRegistry + visual handlers (staticColor, toggle, momentary)

**Files:**
- Create: `src/main/actions/static-color.js`
- Create: `src/main/actions/toggle.js`
- Create: `src/main/actions/momentary.js`
- Create: `src/main/actions/index.js`
- Test: `test/actions/visual.test.js`

**Interfaces:**
- Consumes: handler `ctx = { setLed, params, state }`.
- Produces:
  - `staticColor` handler: `idleColor(params) → params.color`; `onPress`/`onRelease` no-op.
  - `toggle` handler: `idleColor → params.off`; `onPress` flips `state.on`, `setLed(on?params.on:params.off)`.
  - `momentary` handler: `idleColor → params.idle`; `onPress` `setLed(params.active)`; `onRelease` `setLed(params.idle)`.
  - `registry` (from `actions/index.js`): object `{ staticColor, toggle, momentary }` (extended in Tasks 4–5).

- [ ] **Step 1: Write the failing test**

```javascript
// test/actions/visual.test.js
import { describe, it, expect, vi } from 'vitest';
import registry from '../../src/main/actions/index.js';

const RED = { r: 3, g: 0 };
const GREEN = { r: 0, g: 3 };
const OFF = { r: 0, g: 0 };

describe('staticColor', () => {
  it('idleColor returns its color', () => {
    expect(registry.staticColor.idleColor({ color: RED })).toEqual(RED);
  });
  it('onPress does nothing', () => {
    const setLed = vi.fn();
    registry.staticColor.onPress({ setLed, params: { color: RED }, state: {} });
    expect(setLed).not.toHaveBeenCalled();
  });
});

describe('toggle', () => {
  it('idleColor returns off', () => {
    expect(registry.toggle.idleColor({ on: GREEN, off: OFF })).toEqual(OFF);
  });
  it('flips state and lights on then off across two presses', () => {
    const setLed = vi.fn();
    const state = {};
    const ctx = { setLed, params: { on: GREEN, off: OFF }, state };
    registry.toggle.onPress(ctx);
    expect(state.on).toBe(true);
    expect(setLed).toHaveBeenLastCalledWith(GREEN);
    registry.toggle.onPress(ctx);
    expect(state.on).toBe(false);
    expect(setLed).toHaveBeenLastCalledWith(OFF);
  });
});

describe('momentary', () => {
  it('idleColor returns idle', () => {
    expect(registry.momentary.idleColor({ active: RED, idle: OFF })).toEqual(OFF);
  });
  it('lights active on press and idle on release', () => {
    const setLed = vi.fn();
    const ctx = { setLed, params: { active: RED, idle: OFF }, state: {} };
    registry.momentary.onPress(ctx);
    expect(setLed).toHaveBeenLastCalledWith(RED);
    registry.momentary.onRelease(ctx);
    expect(setLed).toHaveBeenLastCalledWith(OFF);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/actions/visual.test.js`
Expected: FAIL — cannot resolve `../../src/main/actions/index.js`.

- [ ] **Step 3: Write the handlers**

```javascript
// src/main/actions/static-color.js
module.exports = {
  idleColor: (params) => params.color,
  onPress: () => {},
  onRelease: () => {},
};
```

```javascript
// src/main/actions/toggle.js
module.exports = {
  idleColor: (params) => params.off,
  onPress: (ctx) => {
    ctx.state.on = !ctx.state.on;
    ctx.setLed(ctx.state.on ? ctx.params.on : ctx.params.off);
  },
  onRelease: () => {},
};
```

```javascript
// src/main/actions/momentary.js
module.exports = {
  idleColor: (params) => params.idle,
  onPress: (ctx) => ctx.setLed(ctx.params.active),
  onRelease: (ctx) => ctx.setLed(ctx.params.idle),
};
```

```javascript
// src/main/actions/index.js
const staticColor = require('./static-color');
const toggle = require('./toggle');
const momentary = require('./momentary');

module.exports = { staticColor, toggle, momentary };
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/actions/visual.test.js`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add src/main/actions/ test/actions/visual.test.js
git commit -m "feat: action registry with staticColor/toggle/momentary handlers"
```

---

### Task 4: sendKey handler

**Files:**
- Create: `src/main/actions/send-key.js`
- Modify: `src/main/actions/index.js`
- Test: `test/actions/send-key.test.js`

**Interfaces:**
- Consumes: `ctx = { setLed, params, executor }`. `executor.tapKey(spec)`.
- Produces: `sendKey` handler added to `registry`. `idleColor → params.color`; `onPress` calls `executor.tapKey(params.key)` once and `setLed(params.color)`; `onRelease` no-op.

- [ ] **Step 1: Write the failing test**

```javascript
// test/actions/send-key.test.js
import { describe, it, expect, vi } from 'vitest';
import registry from '../../src/main/actions/index.js';

const GREEN = { r: 0, g: 3 };

describe('sendKey', () => {
  it('idleColor returns its color', () => {
    expect(registry.sendKey.idleColor({ key: 'F5', color: GREEN })).toEqual(GREEN);
  });
  it('taps the configured key exactly once on press', () => {
    const executor = { tapKey: vi.fn() };
    const setLed = vi.fn();
    registry.sendKey.onPress({ setLed, executor, params: { key: 'F5', color: GREEN }, state: {} });
    expect(executor.tapKey).toHaveBeenCalledTimes(1);
    expect(executor.tapKey).toHaveBeenCalledWith('F5');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/actions/send-key.test.js`
Expected: FAIL — `registry.sendKey` is undefined.

- [ ] **Step 3: Write the handler and register it**

```javascript
// src/main/actions/send-key.js
module.exports = {
  idleColor: (params) => params.color,
  onPress: (ctx) => {
    ctx.executor.tapKey(ctx.params.key);
    ctx.setLed(ctx.params.color);
  },
  onRelease: () => {},
};
```

```javascript
// src/main/actions/index.js
const staticColor = require('./static-color');
const toggle = require('./toggle');
const momentary = require('./momentary');
const sendKey = require('./send-key');

module.exports = { staticColor, toggle, momentary, sendKey };
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/actions/send-key.test.js`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add src/main/actions/send-key.js src/main/actions/index.js test/actions/send-key.test.js
git commit -m "feat: sendKey action handler"
```

---

### Task 5: switchProfile handler

**Files:**
- Create: `src/main/actions/switch-profile.js`
- Modify: `src/main/actions/index.js`
- Test: `test/actions/switch-profile.test.js`

**Interfaces:**
- Consumes: `ctx = { params, engine }`. `engine.cycle(direction)` (direction `'next'`/`'prev'`).
- Produces: `switchProfile` handler added to `registry`. `idleColor → params.color`; `onPress` calls `engine.cycle(params.direction)`; `onRelease` no-op.

- [ ] **Step 1: Write the failing test**

```javascript
// test/actions/switch-profile.test.js
import { describe, it, expect, vi } from 'vitest';
import registry from '../../src/main/actions/index.js';

const AMBER = { r: 3, g: 3 };

describe('switchProfile', () => {
  it('idleColor returns its color', () => {
    expect(registry.switchProfile.idleColor({ direction: 'next', color: AMBER })).toEqual(AMBER);
  });
  it('cycles the engine in the configured direction on press', () => {
    const engine = { cycle: vi.fn() };
    registry.switchProfile.onPress({ engine, params: { direction: 'next', color: AMBER }, state: {} });
    expect(engine.cycle).toHaveBeenCalledWith('next');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/actions/switch-profile.test.js`
Expected: FAIL — `registry.switchProfile` is undefined.

- [ ] **Step 3: Write the handler and register it**

```javascript
// src/main/actions/switch-profile.js
module.exports = {
  idleColor: (params) => params.color,
  onPress: (ctx) => ctx.engine.cycle(ctx.params.direction),
  onRelease: () => {},
};
```

```javascript
// src/main/actions/index.js
const staticColor = require('./static-color');
const toggle = require('./toggle');
const momentary = require('./momentary');
const sendKey = require('./send-key');
const switchProfile = require('./switch-profile');

module.exports = { staticColor, toggle, momentary, sendKey, switchProfile };
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/actions/switch-profile.test.js`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add src/main/actions/switch-profile.js src/main/actions/index.js test/actions/switch-profile.test.js
git commit -m "feat: switchProfile action handler"
```

---

### Task 6: ProfileManager — persistență JSON

**Files:**
- Create: `src/main/profile-manager.js`
- Test: `test/profile-manager.test.js`

**Interfaces:**
- Consumes: `constructor(dir)` — directorul de profiluri (injectat; în producție `userData/profiles`).
- Produces:
  - `init()` — creează `dir` dacă lipsește; dacă nu există niciun profil, scrie `Default` gol (`{ name:'Default', version:1, bindings:{} }`); setează profilul activ pe primul (alfabetic).
  - `list()` → array de nume (sortate).
  - `load(name)` → obiect profil; aruncă dacă lipsește.
  - `save(profile)` → scrie `<name>.json`.
  - `getActive()` → obiectul profilului activ.
  - `activeName` (proprietate).
  - `setActive(name)` → schimbă activ; dacă profilul e corupt/lipsă, fallback pe `Default`.
  - `cycle(direction)` → mută `activeName` la următorul/precedentul din `list()` (wrap-around), întoarce noul nume.
  - Profil cu JSON invalid: `list()` îl sare; `load` al unui fișier corupt aruncă; `setActive` prinde și cade pe `Default`.

- [ ] **Step 1: Write the failing test**

```javascript
// test/profile-manager.test.js
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import ProfileManager from '../src/main/profile-manager.js';

let dir;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-profiles-'));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('ProfileManager', () => {
  it('creates a Default profile on init when empty', () => {
    const pm = new ProfileManager(dir);
    pm.init();
    expect(pm.list()).toEqual(['Default']);
    expect(pm.getActive()).toEqual({ name: 'Default', version: 1, bindings: {} });
  });

  it('round-trips a saved profile', () => {
    const pm = new ProfileManager(dir);
    pm.init();
    const profile = { name: 'Coding', version: 1, bindings: { 'grid:0,0': { type: 'staticColor', params: { color: { r: 3, g: 0 } } } } };
    pm.save(profile);
    expect(pm.load('Coding')).toEqual(profile);
    expect(pm.list()).toEqual(['Coding', 'Default']);
  });

  it('cycles through profiles with wrap-around', () => {
    const pm = new ProfileManager(dir);
    pm.init();
    pm.save({ name: 'A', version: 1, bindings: {} });
    pm.save({ name: 'B', version: 1, bindings: {} });
    // list = ['A','B','Default'], active = 'Default'
    expect(pm.cycle('next')).toBe('A');
    expect(pm.cycle('next')).toBe('B');
    expect(pm.cycle('prev')).toBe('A');
  });

  it('skips a corrupt profile file in list and falls back to Default on setActive', () => {
    const pm = new ProfileManager(dir);
    pm.init();
    fs.writeFileSync(path.join(dir, 'Broken.json'), '{ not valid json');
    expect(pm.list()).toEqual(['Default']);
    pm.setActive('Broken');
    expect(pm.activeName).toBe('Default');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/profile-manager.test.js`
Expected: FAIL — cannot resolve `../src/main/profile-manager.js`.

- [ ] **Step 3: Write the implementation**

```javascript
// src/main/profile-manager.js
const fs = require('fs');
const path = require('path');

const DEFAULT_PROFILE = { name: 'Default', version: 1, bindings: {} };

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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/profile-manager.test.js`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/main/profile-manager.js test/profile-manager.test.js
git commit -m "feat: ProfileManager JSON persistence with corrupt-file fallback"
```

---

### Task 7: MappingEngine — routing + applyProfile

**Files:**
- Create: `src/main/mapping-engine.js`
- Test: `test/mapping-engine.test.js`

**Interfaces:**
- Consumes:
  - `LaunchpadDevice` (`setPad/setTop/setScene/reset`, emits `press`/`release`).
  - `registry` (Task 3–5).
  - `ProfileManager` (Task 6: `getActive`, `cycle`).
  - `ActionExecutor` (Task 2).
  - `eventToKey`, `parseKey` (Task 1).
- Produces:
  - `class MappingEngine` `constructor(device, registry, profiles, executor)`. Subscribes to `device` `press`/`release`.
  - `applyProfile()` — `device.reset()`, clears per-pad state, paints `idleColor` for each binding via the correct `device.set*`.
  - `cycle(direction)` — `profiles.cycle(direction)` then `applyProfile()`.
  - `activate(name)` — `profiles.setActive(name)` then `applyProfile()`.
  - `_setLed(key, color)` — paints one pad by parsing the key.
  - Routing: a `press`/`release` whose `padKey` has a binding invokes `registry[type].onPress/onRelease(ctx)`; unmapped pads are no-ops.

- [ ] **Step 1: Write the failing test**

```javascript
// test/mapping-engine.test.js
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventEmitter } from 'events';
import MappingEngine from '../src/main/mapping-engine.js';

const RED = { r: 3, g: 0 };
const GREEN = { r: 0, g: 3 };
const OFF = { r: 0, g: 0 };

function fakeDevice() {
  const d = new EventEmitter();
  d.setPad = vi.fn();
  d.setTop = vi.fn();
  d.setScene = vi.fn();
  d.reset = vi.fn();
  return d;
}

const registry = {
  staticColor: { idleColor: (p) => p.color, onPress: vi.fn(), onRelease: vi.fn() },
  momentary: {
    idleColor: (p) => p.idle,
    onPress: (ctx) => ctx.setLed(ctx.params.active),
    onRelease: (ctx) => ctx.setLed(ctx.params.idle),
  },
};

let device, profiles, executor, engine, active;
beforeEach(() => {
  device = fakeDevice();
  active = {
    name: 'P', version: 1,
    bindings: {
      'grid:1,2': { type: 'staticColor', params: { color: RED } },
      'top:0': { type: 'momentary', params: { active: GREEN, idle: OFF } },
    },
  };
  profiles = { getActive: () => active, cycle: vi.fn(), setActive: vi.fn() };
  executor = { tapKey: vi.fn() };
  engine = new MappingEngine(device, registry, profiles, executor);
});

describe('applyProfile', () => {
  it('resets then paints idle colors per binding to the right target', () => {
    engine.applyProfile();
    expect(device.reset).toHaveBeenCalled();
    expect(device.setPad).toHaveBeenCalledWith(1, 2, RED);
    expect(device.setTop).toHaveBeenCalledWith(0, OFF);
  });
});

describe('routing', () => {
  it('routes a grid press to the bound handler', () => {
    engine.applyProfile();
    device.emit('press', { type: 'grid', x: 1, y: 2 });
    expect(registry.staticColor.onPress).toHaveBeenCalled();
  });

  it('momentary press/release paints active then idle on the pad', () => {
    engine.applyProfile();
    device.setTop.mockClear();
    device.emit('press', { type: 'top', i: 0 });
    expect(device.setTop).toHaveBeenLastCalledWith(0, GREEN);
    device.emit('release', { type: 'top', i: 0 });
    expect(device.setTop).toHaveBeenLastCalledWith(0, OFF);
  });

  it('ignores presses on unmapped pads', () => {
    engine.applyProfile();
    device.setPad.mockClear();
    device.emit('press', { type: 'grid', x: 7, y: 7 });
    expect(device.setPad).not.toHaveBeenCalled();
  });
});

describe('cycle', () => {
  it('cycles the profile manager then re-applies', () => {
    const applySpy = vi.spyOn(engine, 'applyProfile');
    engine.cycle('next');
    expect(profiles.cycle).toHaveBeenCalledWith('next');
    expect(applySpy).toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/mapping-engine.test.js`
Expected: FAIL — cannot resolve `../src/main/mapping-engine.js`.

- [ ] **Step 3: Write the implementation**

```javascript
// src/main/mapping-engine.js
const { eventToKey, parseKey } = require('../shared/pad-key');

class MappingEngine {
  constructor(device, registry, profiles, executor) {
    this.device = device;
    this.registry = registry;
    this.profiles = profiles;
    this.executor = executor;
    this.state = new Map(); // padKey -> per-pad state object
    device.on('press', (ev) => this._handle(ev, 'onPress'));
    device.on('release', (ev) => this._handle(ev, 'onRelease'));
  }

  _setLed(key, color) {
    const t = parseKey(key);
    if (t.type === 'grid') this.device.setPad(t.x, t.y, color);
    else if (t.type === 'top') this.device.setTop(t.i, color);
    else if (t.type === 'scene') this.device.setScene(t.i, color);
  }

  _ctx(key, binding) {
    if (!this.state.has(key)) this.state.set(key, {});
    return {
      setLed: (color) => this._setLed(key, color),
      params: binding.params,
      state: this.state.get(key),
      executor: this.executor,
      profiles: this.profiles,
      engine: this,
    };
  }

  applyProfile() {
    this.device.reset();
    this.state.clear();
    const profile = this.profiles.getActive();
    for (const [key, binding] of Object.entries(profile.bindings)) {
      const handler = this.registry[binding.type];
      if (!handler) {
        console.warn(`[MappingEngine] unknown action type: ${binding.type}`);
        continue;
      }
      this._setLed(key, handler.idleColor(binding.params));
    }
  }

  _handle(ev, method) {
    const key = eventToKey(ev);
    const profile = this.profiles.getActive();
    const binding = profile.bindings[key];
    if (!binding) return;
    const handler = this.registry[binding.type];
    if (!handler || typeof handler[method] !== 'function') return;
    handler[method](this._ctx(key, binding));
  }

  activate(name) {
    this.profiles.setActive(name);
    this.applyProfile();
  }

  cycle(direction) {
    this.profiles.cycle(direction);
    this.applyProfile();
  }
}

module.exports = MappingEngine;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/mapping-engine.test.js`
Expected: PASS (5 tests).

- [ ] **Step 5: Run the full suite**

Run: `npm test`
Expected: all prior tests + new ones PASS.

- [ ] **Step 6: Commit**

```bash
git add src/main/mapping-engine.js test/mapping-engine.test.js
git commit -m "feat: MappingEngine routing and profile painting"
```

---

### Task 8: Wire engine into main process + IPC + nut.js

**Files:**
- Modify: `src/main/main.js`
- Modify: `src/main/preload.js`

**Interfaces:**
- Consumes: `MappingEngine`, `ProfileManager`, `ActionExecutor`, nut.js `keyboard`/`Key`.
- Produces (IPC, `ipcMain.handle` unless noted):
  - `profile:list` → `string[]`
  - `profile:active` → `{ name, bindings }` (active profile object)
  - `profile:activate` `(name)` → activates + repaints, returns new active name
  - `profile:create` `(name)` → saves empty profile, returns list
  - `profile:rename` `(oldName, newName)` → returns list
  - `profile:duplicate` `(name, newName)` → returns list
  - `profile:delete` `(name)` → returns list
  - `mapping:set` `(key, binding)` → updates active profile binding, saves, repaints that pad, returns active profile
  - `mapping:delete` `(key)` → removes binding, saves, repaints (off), returns active profile
  - Event to renderer: `profile:changed` with active profile object (emitted after hardware `switchProfile` cycles).

- [ ] **Step 1: Rebuild nut.js for Electron**

Run: `npm run rebuild`
Expected: completes without error (recompiles `@nut-tree-fork/nut-js` against Electron's ABI).

- [ ] **Step 2: Update main.js**

Replace the contents of `src/main/main.js` with:

```javascript
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const MidiService = require('./midi-service');
const LaunchpadDevice = require('./launchpad-device');
const MappingEngine = require('./mapping-engine');
const ProfileManager = require('./profile-manager');
const ActionExecutor = require('./action-executor');
const registry = require('./actions');
const { keyboard, Key } = require('@nut-tree-fork/nut-js');

let mainWindow = null;
let midi = null;
let device = null;
let engine = null;
let profiles = null;

function send(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 900,
    height: 700,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
}

function setupDevice() {
  midi = new MidiService();
  device = new LaunchpadDevice(midi);

  profiles = new ProfileManager(path.join(app.getPath('userData'), 'profiles'));
  profiles.init();
  const executor = new ActionExecutor(Object.assign(keyboard, { Key }));
  engine = new MappingEngine(device, registry, profiles, executor);

  // Wrap engine.cycle so hardware profile switches notify the renderer.
  const originalCycle = engine.cycle.bind(engine);
  engine.cycle = (dir) => { originalCycle(dir); send('profile:changed', profiles.getActive()); };

  device.on('press', (p) => send('press', p));
  device.on('release', (p) => send('release', p));

  midi.on('connected', (portName) => {
    engine.applyProfile();
    send('status', { connected: true, portName });
  });
  midi.on('disconnected', () => send('status', { connected: false, portName: null }));

  midi.connect();
  if (midi.connected) engine.applyProfile();
  midi.startMonitoring();
}

function registerIpc() {
  ipcMain.handle('get-status', () => {
    if (!midi) return { connected: false, portName: null };
    return { connected: midi.connected, portName: midi.portName };
  });

  ipcMain.handle('profile:list', () => profiles.list());
  ipcMain.handle('profile:active', () => profiles.getActive());
  ipcMain.handle('profile:activate', (_e, name) => {
    engine.activate(name);
    return profiles.activeName;
  });
  ipcMain.handle('profile:create', (_e, name) => {
    profiles.save({ name, version: 1, bindings: {} });
    return profiles.list();
  });
  ipcMain.handle('profile:rename', (_e, oldName, newName) => {
    const p = profiles.load(oldName);
    p.name = newName;
    profiles.save(p);
    require('fs').rmSync(path.join(app.getPath('userData'), 'profiles', `${oldName}.json`), { force: true });
    if (profiles.activeName === oldName) profiles.setActive(newName);
    return profiles.list();
  });
  ipcMain.handle('profile:duplicate', (_e, name, newName) => {
    const p = profiles.load(name);
    profiles.save({ ...p, name: newName });
    return profiles.list();
  });
  ipcMain.handle('profile:delete', (_e, name) => {
    require('fs').rmSync(path.join(app.getPath('userData'), 'profiles', `${name}.json`), { force: true });
    if (profiles.activeName === name) { profiles.activeName = profiles.list()[0]; engine.applyProfile(); }
    return profiles.list();
  });

  ipcMain.handle('mapping:set', (_e, key, binding) => {
    const p = profiles.getActive();
    p.bindings[key] = binding;
    profiles.save(p);
    engine.applyProfile();
    return p;
  });
  ipcMain.handle('mapping:delete', (_e, key) => {
    const p = profiles.getActive();
    delete p.bindings[key];
    profiles.save(p);
    engine.applyProfile();
    return p;
  });
}

app.whenReady().then(() => {
  registerIpc();
  createWindow();
  setupDevice();
});

app.on('window-all-closed', () => {
  if (midi && midi.connected) { device.reset(); }
  if (midi) midi.stopMonitoring();
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

app.on('before-quit', () => {
  if (midi && midi.connected) device.reset();
});
```

- [ ] **Step 3: Update preload.js**

Replace the contents of `src/main/preload.js` with:

```javascript
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getStatus: () => ipcRenderer.invoke('get-status'),
  onPress: (cb) => ipcRenderer.on('press', (_e, payload) => cb(payload)),
  onRelease: (cb) => ipcRenderer.on('release', (_e, payload) => cb(payload)),
  onStatus: (cb) => ipcRenderer.on('status', (_e, payload) => cb(payload)),
  onProfileChanged: (cb) => ipcRenderer.on('profile:changed', (_e, payload) => cb(payload)),

  listProfiles: () => ipcRenderer.invoke('profile:list'),
  getActiveProfile: () => ipcRenderer.invoke('profile:active'),
  activateProfile: (name) => ipcRenderer.invoke('profile:activate', name),
  createProfile: (name) => ipcRenderer.invoke('profile:create', name),
  renameProfile: (oldName, newName) => ipcRenderer.invoke('profile:rename', oldName, newName),
  duplicateProfile: (name, newName) => ipcRenderer.invoke('profile:duplicate', name, newName),
  deleteProfile: (name) => ipcRenderer.invoke('profile:delete', name),
  setMapping: (key, binding) => ipcRenderer.invoke('mapping:set', key, binding),
  deleteMapping: (key) => ipcRenderer.invoke('mapping:delete', key),
});
```

- [ ] **Step 4: Verify main process boots and IPC is wired**

Run: `npm test` (ensure no unit test regressed).
Expected: all PASS.

Then manually: `npm start`. Expected: window opens, no console errors in the terminal about missing modules or `nut.js`. Close the window.

- [ ] **Step 5: Commit**

```bash
git add src/main/main.js src/main/preload.js
git commit -m "feat: wire MappingEngine + ProfileManager + nut.js into main process and IPC"
```

---

### Task 9: Renderer UI — profile bar, edit mode, inspector

**Files:**
- Modify: `src/renderer/index.html`
- Modify: `src/renderer/renderer.js`
- Modify: `src/renderer/styles.css`

**Interfaces:**
- Consumes: the `window.api` surface from Task 8 (profiles + mapping + events).
- Produces: UI behavior only — no exported module. Verified manually.

- [ ] **Step 1: Add the profile bar + inspector markup**

In `src/renderer/index.html`, inside `<header>` (after the status indicator), add the profile bar:

```html
<div id="profile-bar">
  <select id="profile-select"></select>
  <button id="profile-new">Nou</button>
  <button id="profile-rename">Redenumește</button>
  <button id="profile-duplicate">Duplică</button>
  <button id="profile-delete">Șterge</button>
  <label><input type="checkbox" id="edit-mode"> Editare mapare</label>
</div>
```

After the existing `#app` grid container, add the inspector panel:

```html
<aside id="inspector" hidden>
  <h2>Pad: <span id="insp-key">—</span></h2>
  <label>Tip acțiune
    <select id="insp-type">
      <option value="">(gol)</option>
      <option value="staticColor">staticColor</option>
      <option value="toggle">toggle</option>
      <option value="momentary">momentary</option>
      <option value="sendKey">sendKey</option>
      <option value="switchProfile">switchProfile</option>
    </select>
  </label>
  <div id="insp-params"></div>
  <button id="insp-apply">Aplică</button>
  <button id="insp-clear">Șterge maparea</button>
</aside>
```

- [ ] **Step 2: Add renderer logic for profiles + edit mode**

In `src/renderer/renderer.js`, append (keep existing mirror/status logic; if existing click handlers call `api.setPad` directly, gate them behind `!editMode` — see Step 3):

```javascript
let editMode = false;
let selectedKey = null;
let activeProfile = { name: '', bindings: {} };

const $ = (id) => document.getElementById(id);

async function refreshProfiles() {
  const names = await window.api.listProfiles();
  const sel = $('profile-select');
  sel.innerHTML = names.map((n) => `<option>${n}</option>`).join('');
  activeProfile = await window.api.getActiveProfile();
  sel.value = activeProfile.name;
}

$('profile-select').addEventListener('change', async (e) => {
  await window.api.activateProfile(e.target.value);
  activeProfile = await window.api.getActiveProfile();
});

$('profile-new').addEventListener('click', async () => {
  const name = prompt('Nume profil nou:');
  if (name) { await window.api.createProfile(name); await refreshProfiles(); }
});
$('profile-rename').addEventListener('click', async () => {
  const name = prompt('Nume nou:', activeProfile.name);
  if (name) { await window.api.renameProfile(activeProfile.name, name); await refreshProfiles(); }
});
$('profile-duplicate').addEventListener('click', async () => {
  const name = prompt('Nume copie:', activeProfile.name + ' copy');
  if (name) { await window.api.duplicateProfile(activeProfile.name, name); await refreshProfiles(); }
});
$('profile-delete').addEventListener('click', async () => {
  if (confirm(`Ștergi profilul ${activeProfile.name}?`)) { await window.api.deleteProfile(activeProfile.name); await refreshProfiles(); }
});

$('edit-mode').addEventListener('change', (e) => {
  editMode = e.target.checked;
  $('inspector').hidden = !editMode || !selectedKey;
});

window.api.onProfileChanged((p) => {
  activeProfile = p;
  $('profile-select').value = p.name;
});

// Inspector: render type-dependent params
const COLOR_OPTIONS = [
  ['off', { r: 0, g: 0 }], ['roșu', { r: 3, g: 0 }], ['verde', { r: 0, g: 3 }],
  ['amber', { r: 3, g: 3 }], ['galben', { r: 2, g: 3 }],
];
function colorSelect(id, value) {
  const opts = COLOR_OPTIONS.map(([label, c]) =>
    `<option value='${JSON.stringify(c)}' ${JSON.stringify(c) === JSON.stringify(value) ? 'selected' : ''}>${label}</option>`).join('');
  return `<label>${id} <select data-color='${id}'>${opts}</select></label>`;
}
function renderParams(type, params = {}) {
  const box = $('insp-params');
  if (type === 'staticColor') box.innerHTML = colorSelect('color', params.color);
  else if (type === 'toggle') box.innerHTML = colorSelect('on', params.on) + colorSelect('off', params.off);
  else if (type === 'momentary') box.innerHTML = colorSelect('active', params.active) + colorSelect('idle', params.idle);
  else if (type === 'sendKey') box.innerHTML = `<label>key <input id='p-key' value='${params.key || ''}'></label>` + colorSelect('color', params.color);
  else if (type === 'switchProfile') box.innerHTML = `<label>direction <select id='p-dir'><option ${params.direction === 'prev' ? 'selected' : ''}>prev</option><option ${params.direction !== 'prev' ? 'selected' : ''}>next</option></select></label>` + colorSelect('color', params.color);
  else box.innerHTML = '';
}
$('insp-type').addEventListener('change', (e) => renderParams(e.target.value));

function collectParams(type) {
  const colorOf = (id) => JSON.parse($('insp-params').querySelector(`[data-color='${id}']`).value);
  if (type === 'staticColor') return { color: colorOf('color') };
  if (type === 'toggle') return { on: colorOf('on'), off: colorOf('off') };
  if (type === 'momentary') return { active: colorOf('active'), idle: colorOf('idle') };
  if (type === 'sendKey') return { key: $('p-key').value, color: colorOf('color') };
  if (type === 'switchProfile') return { direction: $('p-dir').value, color: colorOf('color') };
  return {};
}

$('insp-apply').addEventListener('click', async () => {
  const type = $('insp-type').value;
  if (!type || !selectedKey) return;
  activeProfile = await window.api.setMapping(selectedKey, { type, params: collectParams(type) });
});
$('insp-clear').addEventListener('click', async () => {
  if (!selectedKey) return;
  activeProfile = await window.api.deleteMapping(selectedKey);
});

// Called by existing pad click handlers (see Step 3) with a padKey string.
function selectPad(key) {
  selectedKey = key;
  $('insp-key').textContent = key;
  $('inspector').hidden = false;
  const binding = activeProfile.bindings[key];
  $('insp-type').value = binding ? binding.type : '';
  renderParams(binding ? binding.type : '', binding ? binding.params : {});
}
window.__selectPad = selectPad;
window.__isEditMode = () => editMode;

refreshProfiles();
```

- [ ] **Step 3: Gate existing pad clicks behind edit mode**

In `src/renderer/renderer.js`, find where a UI pad's `click` handler currently calls `window.api.setPad(...)` (the Milestone 1 inverse-control behavior). Wrap it so that in edit mode it selects the pad instead. The pad element must know its key — use the same `grid:x,y` / `top:i` / `scene:i` convention. Example shape (adapt to existing code):

```javascript
// inside the existing click handler, padKey is the pad's key string:
if (window.__isEditMode && window.__isEditMode()) {
  window.__selectPad(padKey);
  return; // do NOT send a direct LED command while editing
}
// ...existing M1 behavior (send LED) stays here...
```

If the existing handler does not yet compute a `padKey`, derive it from the pad's coordinates/type already used for `setPad`/`setTop`/`setScene`.

- [ ] **Step 4: Style the new UI**

In `src/renderer/styles.css`, append:

```css
#profile-bar { display: flex; gap: 8px; align-items: center; margin-top: 8px; flex-wrap: wrap; }
#inspector { position: fixed; right: 0; top: 0; width: 240px; height: 100%; background: #1c1c1c; color: #eee; padding: 16px; box-sizing: border-box; overflow: auto; }
#inspector label { display: block; margin: 8px 0; }
#inspector h2 { font-size: 14px; }
#inspector button { margin-top: 8px; margin-right: 6px; }
```

- [ ] **Step 5: Manual verification**

Run: `npm start`. Verify:
1. Profile bar shows `Default`.
2. `Nou` creates a profile; the dropdown updates; switching the dropdown works.
3. Toggle `Editare mapare`; click a pad → inspector opens with the pad key.
4. Choose `staticColor` + roșu, `Aplică` → the pad LED lights red on hardware (if connected) and persists after switching profiles and back.
5. Uncheck edit mode → clicking pads no longer opens the inspector (M1 behavior resumes).

- [ ] **Step 6: Commit**

```bash
git add src/renderer/index.html src/renderer/renderer.js src/renderer/styles.css
git commit -m "feat: renderer profile bar, edit mode and action inspector"
```

---

### Task 10: Hardware integration test + smoke update

**Files:**
- Modify: `scripts/smoke-test.js` (optional: leave as-is; this task is mostly manual)
- Modify: `README.md` (document profiles)

**Interfaces:**
- Consumes: the full app.
- Produces: a documented, hardware-verified flow.

- [ ] **Step 1: Build a test profile via the UI**

Run `npm start` with the Launchpad connected. In edit mode, build a profile with:
- `grid:0,0` → `staticColor` roșu
- `grid:1,0` → `toggle` (on verde / off off)
- `grid:2,0` → `momentary` (active amber / idle off)
- `top:0` → `sendKey` key `F5`, color verde
- `scene:7` → `switchProfile` direction `next`, color amber

- [ ] **Step 2: Verify on hardware**

Confirm:
- LED-urile se pictează corect la activarea profilului.
- `grid:1,0` comută verde/off la apăsări succesive.
- `grid:2,0` se aprinde amber cât e ținut, se stinge la eliberare.
- Cu o fereastră de editor text în focus, apăsarea `top:0` trimite `F5`.
- Apăsarea `scene:7` comută profilul (creează un al doilea profil întâi); UI-ul reflectă schimbarea.

- [ ] **Step 3: Document in README**

Add a short "Profiluri și mapare" section to `README.md` describing: ce sunt profilurile, unde se salvează (`userData/profiles`), tipurile de acțiuni și comutarea de pe hardware.

- [ ] **Step 4: Full suite + commit**

Run: `npm test`
Expected: all PASS.

```bash
git add README.md scripts/smoke-test.js
git commit -m "docs: document profiles and mapping; hardware-verified milestone 2 sub-project 1"
```

---

## Self-Review notes

- **Spec coverage:** acțiuni vizuale (Task 3), sendKey (Task 4), switchProfile (Task 5), profiluri+persistență (Task 6), engine routing+applyProfile (Task 7), comutare UI+hardware (Tasks 7–9), UI editor+selector (Task 9), tratare erori profil corupt (Task 6) și nut.js indisponibil (Task 2). Toate secțiunile spec-ului au task corespunzător.
- **Out of scope respectat:** macro-uri PC complete, animații/jocuri, backlog tehnic M1 — neincluse (cu excepția handler-ului `activate` macOS adăugat oportun în Task 8, fiind o linie în fișierul oricum rescris).
- **Type consistency:** `ctx.setLed/params/state/executor/profiles/engine` identic în handler-e (Task 3–5) și engine (Task 7); `cycle(direction)`, `applyProfile()`, `activate(name)` consistente între engine, ProfileManager și IPC.
```
