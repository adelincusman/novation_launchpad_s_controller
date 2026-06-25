# Launchpad S — Motor de animații pe grilă — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un motor de animații pe grila 8×8: redă secvențe de cadre temporizate, cu animații built-in și custom (editor de cadre), pornite din UI și de pe un pad (`playAnimation`), oprite la orice apăsare cu revenire la profil.

**Architecture:** `AnimationPlayer` rulează loop-ul de randare (pictează cadre, `await sleep`). `AnimationLibrary` produce animații built-in (pure). `AnimationStore` persistă animații custom ca JSON. `MappingEngine` capătă un mod animație: `playAnimation` pornește un player și suspendă maparea; orice apăsare îl oprește și repictează profilul. Un nou handler `playAnimation` + UI cu listă/Play/Stop și editor de cadre.

**Tech Stack:** Node.js + Electron, `vitest`. Refolosește `sleep` (din macro-uri) și tiparul de persistență JSON din `ProfileManager`.

## Global Constraints

- Test runner: `vitest`. Single file: `npx vitest run <path>`; full suite: `npm test`.
- Culoare = `{ r: 0..3, g: 0..3 }`.
- Source modules: CommonJS `module.exports`; tests: vitest ESM `import`.
- Niciun test nu așteaptă timpi reali — `sleep` se injectează/mock-uiește; niciun test atinge `userData` real (dir temporar).
- Frame = `{ grid: [64 culori, row-major i = y*8 + x], durationMs }`. Animation = `{ name, version: 1, loop, frames }`.
- `AnimationPlayer._paint`: pentru `i` în 0..63 → `device.setPad(i % 8, Math.floor(i / 8), grid[i])`.
- Domeniu vizual = doar grila 8×8; top/scene stinse cât rulează (engine face `device.reset()` la pornire).
- Coliziune nume: custom (store) are prioritate față de built-in (library).
- Nume custom validate cu regula anti-traversal `^[\w .-]+$` (ca `ProfileManager`); fără `.`/`..`/separatori.
- Animație cu `frames` gol/lipsă → no-op cu avertisment (nu pornește).
- Commit după fiecare task verde. Mesaje engleză, prefix `feat:`/`test:`/`chore:`.

---

### Task 1: `AnimationLibrary` — built-in generators

**Files:**
- Create: `src/main/animation-library.js`
- Test: `test/animation-library.test.js`

**Interfaces:**
- Consumes: nothing (pure).
- Produces:
  - `list()` → sorted array of built-in names.
  - `get(name)` → `{ name, version: 1, loop, frames }` or `null` for unknown.
  - Each frame: `{ grid: Array(64) of {r,g}, durationMs: number > 0 }`.

- [ ] **Step 1: Write the failing test**

```javascript
// test/animation-library.test.js
import { describe, it, expect } from 'vitest';
import library from '../src/main/animation-library.js';

const NAMES = ['pulse', 'rainbow', 'rowSweep', 'sparkle', 'wave'];

describe('AnimationLibrary', () => {
  it('lists all built-in names sorted', () => {
    expect(library.list()).toEqual(NAMES);
  });

  it('returns null for an unknown name', () => {
    expect(library.get('nope')).toBeNull();
  });

  it.each(NAMES)('produces a well-formed animation: %s', (name) => {
    const anim = library.get(name);
    expect(anim.name).toBe(name);
    expect(anim.version).toBe(1);
    expect(typeof anim.loop).toBe('boolean');
    expect(anim.frames.length).toBeGreaterThan(0);
    for (const frame of anim.frames) {
      expect(frame.grid).toHaveLength(64);
      expect(frame.durationMs).toBeGreaterThan(0);
      for (const c of frame.grid) {
        expect(c.r).toBeGreaterThanOrEqual(0);
        expect(c.r).toBeLessThanOrEqual(3);
        expect(c.g).toBeGreaterThanOrEqual(0);
        expect(c.g).toBeLessThanOrEqual(3);
      }
    }
  });
});
```

- [ ] **Step 2: Run it, verify it fails**

Run: `npx vitest run test/animation-library.test.js`
Expected: FAIL — cannot resolve `../src/main/animation-library.js`.

- [ ] **Step 3: Implement the library**

```javascript
// src/main/animation-library.js
const OFF = { r: 0, g: 0 };

function blankGrid() {
  return Array.from({ length: 64 }, () => ({ r: 0, g: 0 }));
}

function solidGrid(color) {
  return Array.from({ length: 64 }, () => ({ ...color }));
}

// A vertical green column sweeping left→right.
function wave() {
  const frames = [];
  for (let x = 0; x < 8; x++) {
    const grid = blankGrid();
    for (let y = 0; y < 8; y++) grid[y * 8 + x] = { r: 0, g: 3 };
    frames.push({ grid, durationMs: 90 });
  }
  return { name: 'wave', version: 1, loop: true, frames };
}

// One green row at a time, top→bottom.
function rowSweep() {
  const frames = [];
  for (let y = 0; y < 8; y++) {
    const grid = blankGrid();
    for (let x = 0; x < 8; x++) grid[y * 8 + x] = { r: 0, g: 3 };
    frames.push({ grid, durationMs: 90 });
  }
  return { name: 'rowSweep', version: 1, loop: true, frames };
}

// Whole grid pulsing green through intensities.
function pulse() {
  const levels = [1, 2, 3, 2];
  const frames = levels.map((g) => ({ grid: solidGrid({ r: 0, g }), durationMs: 120 }));
  return { name: 'pulse', version: 1, loop: true, frames };
}

// Whole grid cycling red→amber→green→amber (r/g "rainbow").
function rainbow() {
  const colors = [{ r: 3, g: 0 }, { r: 3, g: 3 }, { r: 0, g: 3 }, { r: 3, g: 3 }];
  const frames = colors.map((c) => ({ grid: solidGrid(c), durationMs: 150 }));
  return { name: 'rainbow', version: 1, loop: true, frames };
}

// A few frames of pseudo-random lit cells.
function sparkle() {
  const frames = [];
  for (let f = 0; f < 6; f++) {
    const grid = blankGrid();
    for (let n = 0; n < 10; n++) {
      const idx = (f * 13 + n * 7) % 64; // deterministic spread
      grid[idx] = (idx + f) % 2 === 0 ? { r: 3, g: 0 } : { r: 0, g: 3 };
    }
    frames.push({ grid, durationMs: 100 });
  }
  return { name: 'sparkle', version: 1, loop: true, frames };
}

const GENERATORS = { wave, rowSweep, pulse, rainbow, sparkle };

module.exports = {
  list: () => Object.keys(GENERATORS).sort(),
  get: (name) => (GENERATORS[name] ? GENERATORS[name]() : null),
};

// OFF is exported implicitly via blankGrid; kept as a named const for clarity.
void OFF;
```

- [ ] **Step 4: Run it, verify pass**

Run: `npx vitest run test/animation-library.test.js`
Expected: PASS (2 + 5 parametrized).

- [ ] **Step 5: Commit**

```bash
git add src/main/animation-library.js test/animation-library.test.js
git commit -m "feat: AnimationLibrary with built-in grid animations"
```

---

### Task 2: `AnimationPlayer` — render loop

**Files:**
- Create: `src/main/animation-player.js`
- Test: `test/animation-player.test.js`

**Interfaces:**
- Consumes: `device` (`setPad(x, y, color)`), `sleep(ms)` (injected).
- Produces:
  - `class AnimationPlayer` `constructor(device, sleep)`.
  - `async play(animation, onDone)` — paints each frame's 64 cells via `setPad`, `await sleep(frame.durationMs)`, repeats while `animation.loop`, stops when `stop()` called; calls `onDone` on natural (non-loop, non-stopped) completion. Empty/missing `frames` → no paint, no throw.
  - `stop()` — sets internal stopped flag.

- [ ] **Step 1: Write the failing test**

```javascript
// test/animation-player.test.js
import { describe, it, expect, vi } from 'vitest';
import AnimationPlayer from '../src/main/animation-player.js';

const G = { r: 0, g: 3 };
function frame(durationMs = 10) {
  return { grid: Array.from({ length: 64 }, () => ({ ...G })), durationMs };
}
function fakeDevice() {
  return { setPad: vi.fn() };
}

describe('AnimationPlayer', () => {
  it('paints every cell of each frame in order, once, for a non-loop animation', async () => {
    const device = fakeDevice();
    const sleep = vi.fn().mockResolvedValue(undefined);
    const onDone = vi.fn();
    const player = new AnimationPlayer(device, sleep);
    await player.play({ name: 'a', loop: false, frames: [frame(), frame()] }, onDone);
    expect(device.setPad).toHaveBeenCalledTimes(128); // 2 frames × 64 cells
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('maps grid index to (x, y): index 9 → (1, 1)', async () => {
    const device = fakeDevice();
    const sleep = vi.fn().mockResolvedValue(undefined);
    const grid = Array.from({ length: 64 }, () => ({ r: 0, g: 0 }));
    grid[9] = { r: 3, g: 0 };
    await new AnimationPlayer(device, sleep).play({ loop: false, frames: [{ grid, durationMs: 5 }] });
    expect(device.setPad).toHaveBeenCalledWith(1, 1, { r: 3, g: 0 });
  });

  it('loops until stop() is called', async () => {
    const device = fakeDevice();
    const player = new AnimationPlayer(device, null);
    let calls = 0;
    // sleep stops the player after 3 frames
    player.sleep = vi.fn(async () => { if (++calls >= 3) player.stop(); });
    const onDone = vi.fn();
    await player.play({ loop: true, frames: [frame(), frame()] }, onDone);
    expect(calls).toBe(3);
    expect(onDone).not.toHaveBeenCalled(); // stopped, not natural completion
  });

  it('stops mid-run without painting further frames', async () => {
    const device = fakeDevice();
    const player = new AnimationPlayer(device, null);
    player.sleep = vi.fn(async () => { player.stop(); });
    await player.play({ loop: false, frames: [frame(), frame(), frame()] });
    expect(device.setPad).toHaveBeenCalledTimes(64); // only the first frame painted
  });

  it('does nothing for an empty frames array', async () => {
    const device = fakeDevice();
    const onDone = vi.fn();
    await new AnimationPlayer(device, vi.fn()).play({ loop: false, frames: [] }, onDone);
    expect(device.setPad).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledTimes(1); // empty non-loop completes naturally
  });
});
```

- [ ] **Step 2: Run it, verify it fails**

Run: `npx vitest run test/animation-player.test.js`
Expected: FAIL — cannot resolve `../src/main/animation-player.js`.

- [ ] **Step 3: Implement the player**

```javascript
// src/main/animation-player.js
class AnimationPlayer {
  constructor(device, sleep) {
    this.device = device;
    this.sleep = sleep;
    this.stopped = false;
  }

  _paint(grid) {
    for (let i = 0; i < 64; i++) {
      this.device.setPad(i % 8, Math.floor(i / 8), grid[i]);
    }
  }

  async play(animation, onDone) {
    this.stopped = false;
    const frames = animation.frames || [];
    do {
      for (const frame of frames) {
        if (this.stopped) break;
        this._paint(frame.grid);
        await this.sleep(frame.durationMs);
        if (this.stopped) break;
      }
    } while (animation.loop && !this.stopped);
    if (!this.stopped && onDone) onDone();
  }

  stop() {
    this.stopped = true;
  }
}

module.exports = AnimationPlayer;
```

- [ ] **Step 4: Run it, verify pass**

Run: `npx vitest run test/animation-player.test.js`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/main/animation-player.js test/animation-player.test.js
git commit -m "feat: AnimationPlayer render loop"
```

---

### Task 3: `AnimationStore` — custom animation persistence

**Files:**
- Create: `src/main/animation-store.js`
- Test: `test/animation-store.test.js`

**Interfaces:**
- Consumes: `constructor(dir)` — injected directory (in production `userData/animations`).
- Produces:
  - `list()` → sorted names, skipping files with invalid JSON (warn).
  - `load(name)` → animation object; throws if missing.
  - `save(animation)` → writes `<name>.json`; throws on invalid name.
  - `delete(name)` → removes `<name>.json` (force, no throw if absent).
  - Name validation: `^[\w .-]+$`, not `.`/`..`, no `/`/`\`.

- [ ] **Step 1: Write the failing test**

```javascript
// test/animation-store.test.js
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import AnimationStore from '../src/main/animation-store.js';

let dir;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-anim-')); });
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

const anim = (name) => ({ name, version: 1, loop: false, frames: [{ grid: Array(64).fill({ r: 0, g: 0 }), durationMs: 10 }] });

describe('AnimationStore', () => {
  it('round-trips a saved animation and lists it', () => {
    const store = new AnimationStore(dir);
    store.save(anim('My Anim'));
    expect(store.load('My Anim')).toEqual(anim('My Anim'));
    expect(store.list()).toEqual(['My Anim']);
  });

  it('lists names sorted and skips corrupt JSON', () => {
    const store = new AnimationStore(dir);
    store.save(anim('B'));
    store.save(anim('A'));
    fs.writeFileSync(path.join(dir, 'Broken.json'), '{ not json');
    expect(store.list()).toEqual(['A', 'B']);
  });

  it('deletes an animation', () => {
    const store = new AnimationStore(dir);
    store.save(anim('Gone'));
    store.delete('Gone');
    expect(store.list()).toEqual([]);
  });

  it('rejects an invalid name on save', () => {
    const store = new AnimationStore(dir);
    expect(() => store.save(anim('../evil'))).toThrow();
    expect(() => store.save(anim('a/b'))).toThrow();
    expect(() => store.save(anim(''))).toThrow();
  });
});
```

- [ ] **Step 2: Run it, verify it fails**

Run: `npx vitest run test/animation-store.test.js`
Expected: FAIL — cannot resolve `../src/main/animation-store.js`.

- [ ] **Step 3: Implement the store**

```javascript
// src/main/animation-store.js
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
    return JSON.parse(fs.readFileSync(this._file(name), 'utf8'));
  }

  save(animation) {
    validateName(animation.name);
    fs.mkdirSync(this.dir, { recursive: true });
    fs.writeFileSync(this._file(animation.name), JSON.stringify(animation, null, 2));
  }

  delete(name) {
    fs.rmSync(this._file(name), { force: true });
  }
}

module.exports = AnimationStore;
```

- [ ] **Step 4: Run it, verify pass**

Run: `npx vitest run test/animation-store.test.js`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/main/animation-store.js test/animation-store.test.js
git commit -m "feat: AnimationStore JSON persistence for custom animations"
```

---

### Task 4: `MappingEngine` animation mode

**Files:**
- Modify: `src/main/mapping-engine.js`
- Test: `test/mapping-engine.test.js` (append)

**Interfaces:**
- Consumes: `AnimationPlayer` (Task 2), existing `MappingEngine(device, registry, profiles, executor, launcher)`, `sleep` (already required in the file).
- Produces:
  - `MappingEngine(device, registry, profiles, executor, launcher, animations, sleep = require('./sleep'))` — 6th arg `animations` (a resolver `{ get(name) }`) stored and exposed in `ctx.animations`; 7th arg `sleep` is injectable (default = the real sleep module) and stored as `this.sleep`, used both for `ctx.sleep` and for the animation player, so tests can supply a non-resolving sleep instead of waiting real time.
  - `this.animation` state (an `AnimationPlayer` or `null`).
  - `playAnimation(animation)` — no-op+warn if `!animation` or empty `frames`; stops a running one first; `device.reset()`; creates an `AnimationPlayer(device, sleep)`, calls `play(animation, () => this._onAnimationDone())`.
  - `stopAnimation()` — if running: `stop()` + `this.animation = null` + `applyProfile()`; else no-op.
  - `_onAnimationDone()` — `this.animation = null` + `applyProfile()`.
  - `_handle` — if `this.animation` is set, call `stopAnimation()` and `return` (do not route the press).

- [ ] **Step 1: Write the failing test**

Append to `test/mapping-engine.test.js`. Use the file's existing `fakeDevice()` helper (confirm its name at the top of the file; adapt if different).

```javascript
import AnimationPlayer from '../src/main/animation-player.js';

describe('animation mode', () => {
  const anim = { name: 'x', loop: false, frames: [{ grid: Array(64).fill({ r: 0, g: 3 }), durationMs: 5 }] };

  // A sleep that never resolves: the player paints the first frame then awaits
  // forever, so the animation stays "running" with no real timers, letting us
  // assert on engine state synchronously.
  const neverSleep = () => new Promise(() => {});

  function build() {
    const device = fakeDevice();
    const profiles = { getActive: () => ({ name: 'P', bindings: {} }), cycle: () => {}, setActive: () => {} };
    const animations = { get: (n) => (n === 'x' ? anim : null) };
    const engine = new MappingEngine(device, {}, profiles, {}, {}, animations, neverSleep);
    return { device, engine };
  }

  it('enters animation mode and exposes animations in ctx', () => {
    const { engine } = build();
    expect(engine.animation).toBeFalsy();
    // resolver is wired
    expect(engine.animations.get('x')).toBe(anim);
  });

  it('a press while animating stops the animation and repaints the profile, not routing the action', () => {
    const { device, engine } = build();
    engine.playAnimation(anim);
    expect(engine.animation).toBeTruthy();
    const stopSpy = vi.spyOn(engine.animation, 'stop');
    const applySpy = vi.spyOn(engine, 'applyProfile');
    device.emit('press', { type: 'grid', x: 0, y: 0 });
    expect(stopSpy).toHaveBeenCalled();
    expect(engine.animation).toBeNull();
    expect(applySpy).toHaveBeenCalled();
  });

  it('playAnimation is a no-op for an empty animation', () => {
    const { device, engine } = build();
    engine.playAnimation({ name: 'empty', loop: false, frames: [] });
    expect(engine.animation).toBeFalsy();
    expect(device.reset).not.toHaveBeenCalled();
  });

  it('starting a second animation stops the first', () => {
    const { engine } = build();
    engine.playAnimation(anim);
    const first = engine.animation;
    const stopSpy = vi.spyOn(first, 'stop');
    engine.playAnimation(anim);
    expect(stopSpy).toHaveBeenCalled();
  });
});
```

Note: `AnimationPlayer` is imported only so the test's intent is clear; the engine constructs its own player internally. The animation here has a `sleep`-less player but `play` is fire-and-forget and the frames are tiny — the test asserts on `engine.animation` state and spies, not on completion timing.

- [ ] **Step 2: Run it, verify it fails**

Run: `npx vitest run test/mapping-engine.test.js`
Expected: FAIL — `engine.animations` undefined / `engine.playAnimation` not a function.

- [ ] **Step 3: Implement**

In `src/main/mapping-engine.js`, add the require near the top (after `sleep`):

```javascript
const AnimationPlayer = require('./animation-player');
```

Change the constructor to accept and store `animations` + injectable `sleep`, and init `this.animation`:

```javascript
  constructor(device, registry, profiles, executor, launcher, animations, injectedSleep = sleep) {
    this.device = device;
    this.registry = registry;
    this.profiles = profiles;
    this.executor = executor;
    this.launcher = launcher;
    this.animations = animations;
    this.sleep = injectedSleep;
    this.state = new Map(); // padKey -> per-pad state object
    this.activeProfile = null; // cached; refreshed by applyProfile()
    this.animation = null; // active AnimationPlayer or null
    device.on('press', (ev) => this._handle(ev, 'onPress'));
    device.on('release', (ev) => this._handle(ev, 'onRelease'));
  }
```

(The module-level `const sleep = require('./sleep')` stays as the default value; `this.sleep` is what the engine actually uses from here on.)

Add `animations` and use `this.sleep` in the `_ctx` return object:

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
      animations: this.animations,
      sleep: this.sleep,
    };
  }
```

Add the animation methods (e.g. after `cycle`):

```javascript
  playAnimation(animation) {
    if (!animation || !animation.frames || animation.frames.length === 0) {
      console.warn('[MappingEngine] playAnimation: empty or missing animation');
      return;
    }
    if (this.animation) this.animation.stop();
    this.device.reset();
    this.animation = new AnimationPlayer(this.device, this.sleep);
    this.animation.play(animation, () => this._onAnimationDone());
  }

  _onAnimationDone() {
    this.animation = null;
    this.applyProfile();
  }

  stopAnimation() {
    if (!this.animation) return;
    this.animation.stop();
    this.animation = null;
    this.applyProfile();
  }
```

Guard `_handle` at the very top:

```javascript
  _handle(ev, method) {
    if (this.animation) {
      // any press/release while animating stops it and returns to the profile
      this.stopAnimation();
      return;
    }
    const key = eventToKey(ev);
    if (!this.activeProfile) this.activeProfile = this.profiles.getActive();
    const profile = this.activeProfile;
    const binding = profile.bindings[key];
    if (!binding) return;
    const handler = this.registry[binding.type];
    if (!handler || typeof handler[method] !== 'function') return;
    handler[method](this._ctx(key, binding));
  }
```

- [ ] **Step 4: Run it, verify pass + full suite**

Run: `npx vitest run test/mapping-engine.test.js`
Expected: PASS (existing + new animation-mode tests).

Run: `npm test`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add src/main/mapping-engine.js test/mapping-engine.test.js
git commit -m "feat: animation mode in MappingEngine (play/stop/return-to-profile)"
```

---

### Task 5: `playAnimation` action handler

**Files:**
- Create: `src/main/actions/play-animation.js`
- Modify: `src/main/actions/index.js`
- Test: `test/actions/play-animation.test.js`

**Interfaces:**
- Consumes: `ctx = { setLed, params, engine, animations }`. `animations.get(name)`, `engine.playAnimation(animation)`.
- Produces: `playAnimation` handler added to `registry`.
  - `idleColor → params.color`.
  - `onPress` — `const a = ctx.animations.get(ctx.params.animation); if (a) ctx.engine.playAnimation(a);` then `ctx.setLed(ctx.params.color)`.
  - `onRelease` no-op.

- [ ] **Step 1: Write the failing test**

```javascript
// test/actions/play-animation.test.js
import { describe, it, expect, vi } from 'vitest';
import registry from '../../src/main/actions/index.js';

const GREEN = { r: 0, g: 3 };

describe('playAnimation', () => {
  it('idleColor returns its color', () => {
    expect(registry.playAnimation.idleColor({ animation: 'Wave', color: GREEN })).toEqual(GREEN);
  });

  it('resolves the animation by name and starts it on press', () => {
    const anim = { name: 'Wave', frames: [{}] };
    const animations = { get: vi.fn(() => anim) };
    const engine = { playAnimation: vi.fn() };
    const setLed = vi.fn();
    registry.playAnimation.onPress({ setLed, engine, animations, params: { animation: 'Wave', color: GREEN }, state: {} });
    expect(animations.get).toHaveBeenCalledWith('Wave');
    expect(engine.playAnimation).toHaveBeenCalledWith(anim);
    expect(setLed).toHaveBeenCalledWith(GREEN);
  });

  it('does not start anything when the animation name is unknown', () => {
    const animations = { get: vi.fn(() => null) };
    const engine = { playAnimation: vi.fn() };
    registry.playAnimation.onPress({ setLed: vi.fn(), engine, animations, params: { animation: 'Nope', color: GREEN }, state: {} });
    expect(engine.playAnimation).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run it, verify it fails**

Run: `npx vitest run test/actions/play-animation.test.js`
Expected: FAIL — `registry.playAnimation` undefined.

- [ ] **Step 3: Implement the handler and register it**

```javascript
// src/main/actions/play-animation.js
module.exports = {
  idleColor: (params) => params.color,
  onPress: (ctx) => {
    const animation = ctx.animations.get(ctx.params.animation);
    if (animation) ctx.engine.playAnimation(animation);
    else console.warn(`[playAnimation] unknown animation: ${ctx.params.animation}`);
    ctx.setLed(ctx.params.color);
  },
  onRelease: () => {},
};
```

Update `src/main/actions/index.js` to add `playAnimation`:

```javascript
const staticColor = require('./static-color');
const toggle = require('./toggle');
const momentary = require('./momentary');
const sendKey = require('./send-key');
const switchProfile = require('./switch-profile');
const launch = require('./launch');
const typeText = require('./type-text');
const runMacro = require('./run-macro');
const playAnimation = require('./play-animation');

module.exports = { staticColor, toggle, momentary, sendKey, switchProfile, launch, typeText, runMacro, playAnimation };
```

- [ ] **Step 4: Run it, verify pass**

Run: `npx vitest run test/actions/play-animation.test.js`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/main/actions/play-animation.js src/main/actions/index.js test/actions/play-animation.test.js
git commit -m "feat: playAnimation action handler"
```

---

### Task 6: Wire library + store into main process + IPC

**Files:**
- Modify: `src/main/main.js`
- Modify: `src/main/preload.js`

**Interfaces:**
- Consumes: `AnimationLibrary`, `AnimationStore`, the existing `setupDevice()`/`registerIpc()`/`engine`.
- Produces:
  - An `animations` resolver passed as the 6th `MappingEngine` arg: `{ get(name) }` returning the custom animation (store) if present, else the built-in (library), else `null`.
  - IPC (`ipcMain.handle` unless noted):
    - `animation:list` → `{ builtin: string[], custom: string[] }`
    - `animation:play` `(name)` → resolves + `engine.playAnimation`, returns `true`/`false`
    - `animation:stop` → `engine.stopAnimation()`
    - `animation:save` `(animation)` → `store.save`, returns `{ error }` on invalid name else custom list
    - `animation:delete` `(name)` → `store.delete`, returns custom list
  - preload exposes matching `window.api` methods.

- [ ] **Step 1: Update main.js**

In `src/main/main.js`, add to the top-level requires:

```javascript
const AnimationLibrary = require('./animation-library');
const AnimationStore = require('./animation-store');
```

In `setupDevice()`, before constructing the engine, build the store + resolver and pass it in. Replace the engine construction line with:

```javascript
  const launcher = new SystemLauncher(shell);
  const animationStore = new AnimationStore(path.join(app.getPath('userData'), 'animations'));
  const animations = {
    get: (name) => {
      try { return animationStore.load(name); } catch (e) { /* not a custom one */ }
      return AnimationLibrary.get(name);
    },
    listAll: () => ({ builtin: AnimationLibrary.list(), custom: animationStore.list() }),
    store: animationStore,
  };
  engine = new MappingEngine(device, registry, profiles, executor, launcher, animations);
```

Add these IPC handlers inside `registerIpc()`:

```javascript
  ipcMain.handle('animation:list', () => (animations ? animations.listAll() : { builtin: [], custom: [] }));
  ipcMain.handle('animation:play', (_e, name) => {
    if (!engine) return false;
    const a = animations.get(name);
    if (!a) return false;
    engine.playAnimation(a);
    return true;
  });
  ipcMain.handle('animation:stop', () => { if (engine) engine.stopAnimation(); });
  ipcMain.handle('animation:save', (_e, animation) => {
    if (!animations) return { error: 'not ready' };
    try { animations.store.save(animation); } catch (e) { return { error: e.message }; }
    return animations.store.list();
  });
  ipcMain.handle('animation:delete', (_e, name) => {
    if (!animations) return [];
    animations.store.delete(name);
    return animations.store.list();
  });
```

Note: `animations` is constructed inside `setupDevice()`. To make it visible to `registerIpc()`, hoist it to a module-level `let animations = null;` (next to `let engine = null;`) and assign it (not redeclare) in `setupDevice()` — i.e. `animations = { ... }` without `const`. Make the same adjustment for the resolver reference used in the handlers.

- [ ] **Step 2: Update preload.js**

In `src/main/preload.js`, add to the `contextBridge` object:

```javascript
  listAnimations: () => ipcRenderer.invoke('animation:list'),
  playAnimation: (name) => ipcRenderer.invoke('animation:play', name),
  stopAnimation: () => ipcRenderer.invoke('animation:stop'),
  saveAnimation: (animation) => ipcRenderer.invoke('animation:save', animation),
  deleteAnimation: (name) => ipcRenderer.invoke('animation:delete', name),
```

- [ ] **Step 3: Verify no regression + boot**

Run: `npm test`
Expected: all PASS (no unit test depends on main.js).

Then manually: `npm start`. Expected: window opens, terminal shows no errors. Close it.

- [ ] **Step 4: Commit**

```bash
git add src/main/main.js src/main/preload.js
git commit -m "feat: wire AnimationLibrary/Store into main process and IPC"
```

---

### Task 7: Renderer — animation list, Play/Stop, frame editor, playAnimation inspector

**Files:**
- Modify: `src/renderer/index.html`
- Modify: `src/renderer/renderer.js`
- Modify: `src/renderer/styles.css`

**Interfaces:**
- Consumes: the `window.api` animation methods (Task 6); existing inspector (`renderParams`, `collectParams`, `colorSelect`, `$`).
- Produces: UI only (verified manually). Animation panel + frame editor; `playAnimation` type in the inspector.

- [ ] **Step 1: Add the animation panel markup**

In `src/renderer/index.html`, after the `#inspector` aside, add:

```html
<aside id="anim-panel">
  <h2>Animații</h2>
  <select id="anim-list" size="6"></select>
  <div>
    <button id="anim-play">Play</button>
    <button id="anim-stop">Stop</button>
    <span id="anim-status"></span>
  </div>
  <hr>
  <label><input type="checkbox" id="anim-edit"> Editor animație</label>
  <div id="anim-editor" hidden>
    <label>Nume <input id="anim-name"></label>
    <label><input type="checkbox" id="anim-loop"> loop</label>
    <div id="anim-grid"></div>
    <div id="anim-frames"></div>
    <label>durată (ms) <input id="anim-duration" type="number" value="100"></label>
    <div>
      <button id="anim-frame-add">+ Cadru</button>
      <button id="anim-frame-del">Șterge cadru</button>
      <button id="anim-frame-left">◀</button>
      <button id="anim-frame-right">▶</button>
    </div>
    <button id="anim-save">Salvează</button>
    <button id="anim-delete">Șterge animația</button>
  </div>
</aside>
```

- [ ] **Step 2: Add the `playAnimation` type to the inspector dropdown**

In `src/renderer/index.html`, inside `<select id="insp-type">`, after `runMacro`, add:

```html
        <option value="playAnimation">playAnimation</option>
```

In `src/renderer/renderer.js`, in `renderParams(type, params = {})`, add a branch before the final `else`:

```javascript
  else if (type === 'playAnimation') box.innerHTML = `<label>animație <input id='p-animation' value='${(params.animation || '').replace(/'/g, '&#39;')}'></label>` + colorSelect('color', params.color);
```

In `collectParams(type)`, add before the final `return {}`:

```javascript
  if (type === 'playAnimation') return { animation: $('p-animation').value, color: colorOf('color') };
```

- [ ] **Step 3: Add the animation list + play/stop logic**

In `src/renderer/renderer.js`, append:

```javascript
async function refreshAnimations() {
  const { builtin, custom } = await window.api.listAnimations();
  const sel = $('anim-list');
  const opt = (n, tag) => `<option value='${n}'>${n} ${tag}</option>`;
  sel.innerHTML = custom.map((n) => opt(n, '(custom)')).join('') + builtin.map((n) => opt(n, '')).join('');
}
$('anim-play').addEventListener('click', async () => {
  const name = $('anim-list').value;
  if (!name) return;
  const ok = await window.api.playAnimation(name);
  $('anim-status').textContent = ok ? `rulează: ${name}` : 'necunoscut';
});
$('anim-stop').addEventListener('click', async () => {
  await window.api.stopAnimation();
  $('anim-status').textContent = '';
});
refreshAnimations();
```

- [ ] **Step 4: Add the frame editor logic**

In `src/renderer/renderer.js`, append (uses the same `COLOR_OPTIONS` cycle as the inspector palette):

```javascript
const ANIM_PALETTE = [ { r: 0, g: 0 }, { r: 3, g: 0 }, { r: 0, g: 3 }, { r: 3, g: 3 }, { r: 2, g: 3 } ];
let animFrames = [blankAnimGrid()];
let animFrameIdx = 0;

function blankAnimGrid() { return Array.from({ length: 64 }, () => ({ r: 0, g: 0 })); }
function colorKey(c) { return `${c.r},${c.g}`; }
function cssForColor(c) {
  if (c.r === 0 && c.g === 0) return '#2a2a2e';
  if (c.g === 0) return `rgb(${60 + c.r * 65},0,0)`;
  if (c.r === 0) return `rgb(0,${60 + c.g * 65},0)`;
  return `rgb(${60 + c.r * 65},${60 + c.g * 65},0)`;
}
function nextColor(c) {
  const i = ANIM_PALETTE.findIndex((p) => colorKey(p) === colorKey(c));
  return ANIM_PALETTE[(i + 1) % ANIM_PALETTE.length];
}
function renderAnimGrid() {
  const host = $('anim-grid');
  host.innerHTML = '';
  const grid = animFrames[animFrameIdx];
  for (let i = 0; i < 64; i++) {
    const cell = document.createElement('div');
    cell.className = 'anim-cell';
    cell.style.background = cssForColor(grid[i]);
    cell.addEventListener('click', () => { grid[i] = nextColor(grid[i]); cell.style.background = cssForColor(grid[i]); });
    host.appendChild(cell);
  }
  $('anim-duration').value = animFrames[animFrameIdx].durationMs || 100;
  renderFrameStrip();
}
function renderFrameStrip() {
  const strip = $('anim-frames');
  strip.innerHTML = animFrames.map((f, i) => `<button class='frame-thumb ${i === animFrameIdx ? 'sel' : ''}' data-i='${i}'>${i + 1}</button>`).join('');
  strip.querySelectorAll('.frame-thumb').forEach((b) => b.addEventListener('click', () => { saveDuration(); animFrameIdx = Number(b.dataset.i); renderAnimGrid(); }));
}
function saveDuration() { animFrames[animFrameIdx].durationMs = Number($('anim-duration').value) || 100; }

$('anim-edit').addEventListener('change', (e) => {
  $('anim-editor').hidden = !e.target.checked;
  if (e.target.checked) renderAnimGrid();
});
$('anim-frame-add').addEventListener('click', () => { saveDuration(); const g = blankAnimGrid(); g.durationMs = 100; animFrames.splice(animFrameIdx + 1, 0, g); animFrameIdx++; renderAnimGrid(); });
$('anim-frame-del').addEventListener('click', () => { if (animFrames.length <= 1) return; animFrames.splice(animFrameIdx, 1); animFrameIdx = Math.max(0, animFrameIdx - 1); renderAnimGrid(); });
$('anim-frame-left').addEventListener('click', () => { if (animFrameIdx === 0) return; saveDuration(); [animFrames[animFrameIdx - 1], animFrames[animFrameIdx]] = [animFrames[animFrameIdx], animFrames[animFrameIdx - 1]]; animFrameIdx--; renderAnimGrid(); });
$('anim-frame-right').addEventListener('click', () => { if (animFrameIdx >= animFrames.length - 1) return; saveDuration(); [animFrames[animFrameIdx + 1], animFrames[animFrameIdx]] = [animFrames[animFrameIdx], animFrames[animFrameIdx + 1]]; animFrameIdx++; renderAnimGrid(); });

$('anim-save').addEventListener('click', async () => {
  saveDuration();
  const name = $('anim-name').value.trim();
  if (!name) { await uiAlert('Nume gol'); return; }
  const frames = animFrames.map((g) => ({ grid: g.map((c) => ({ r: c.r, g: c.g })), durationMs: g.durationMs || 100 }));
  const animation = { name, version: 1, loop: $('anim-loop').checked, frames };
  const result = await window.api.saveAnimation(animation);
  if (result && result.error) { await uiAlert(result.error); return; }
  await refreshAnimations();
});
$('anim-delete').addEventListener('click', async () => {
  const name = $('anim-name').value.trim();
  if (!name) return;
  if (await uiConfirm(`Ștergi animația ${name}?`)) { await window.api.deleteAnimation(name); await refreshAnimations(); }
});
```

Note on `durationMs` storage: this code stores `durationMs` as a property on the grid array object (`g.durationMs`). That is intentional and simple; the `frames.map` in save reads `g.durationMs`. Do not refactor into a parallel array.

- [ ] **Step 5: Style the panel + grid**

Append to `src/renderer/styles.css`:

```css
#anim-panel { position: fixed; right: 0; bottom: 0; width: 240px; background: #1c1c1c; color: #eee; padding: 12px; box-sizing: border-box; max-height: 60%; overflow: auto; }
#anim-panel h2 { font-size: 14px; }
#anim-grid { display: grid; grid-template-columns: repeat(8, 1fr); gap: 2px; margin: 8px 0; }
.anim-cell { width: 100%; aspect-ratio: 1; border-radius: 3px; cursor: pointer; }
#anim-frames { display: flex; flex-wrap: wrap; gap: 4px; margin: 6px 0; }
.frame-thumb { padding: 2px 8px; cursor: pointer; }
.frame-thumb.sel { outline: 2px solid #fff; }
#anim-panel button { margin: 2px; cursor: pointer; }
```

- [ ] **Step 6: Manual verification**

Run: `npm start`. Verify:
1. The animation list shows built-ins (wave, pulse, etc.). Select one, Play → grid animates on hardware (if connected); Stop returns to the profile; pressing any pad also stops it.
2. Toggle "Editor animație"; the 8×8 editor appears. Click cells to cycle colors; add/delete/reorder frames; set durations; name it; Save. It appears in the list as `(custom)`. Play it.
3. In the mapping inspector, `playAnimation` type appears; bind a pad to an animation name + color; pressing that pad starts the animation.

- [ ] **Step 7: Commit**

```bash
git add src/renderer/index.html src/renderer/renderer.js src/renderer/styles.css
git commit -m "feat: renderer animation panel, frame editor, playAnimation inspector"
```

---

### Task 8: Hardware test + README

**Files:**
- Modify: `README.md`

**Interfaces:**
- Consumes: the full app.
- Produces: documented, hardware-verified animation engine.

- [ ] **Step 1: Verify on hardware**

Run `npm start` with the Launchpad connected. Confirm:
- A built-in animation (e.g. `wave`) plays on the grid from the UI; Stop returns to the active profile; pressing any pad stops it too.
- A pad bound to `playAnimation` starts its animation on press.
- A custom animation built in the editor (2-3 frames) saves, lists as custom, and plays.

- [ ] **Step 2: Document in README**

Add an "Animații" section to `README.md`: built-in vs custom (stored in `userData/animations`), Play/Stop from UI and via the `playAnimation` pad action, the frame editor, and that any press stops a running animation and returns to the profile. Note grid-only (8×8) scope.

- [ ] **Step 3: Full suite + commit**

Run: `npm test`
Expected: all PASS.

```bash
git add README.md
git commit -m "docs: document the grid animation engine"
```

---

## Self-Review notes

- **Spec coverage:** AnimationLibrary built-ins (Task 1), AnimationPlayer loop (Task 2), AnimationStore persistence (Task 3), MappingEngine animation mode + press-to-stop + return-to-profile (Task 4), playAnimation handler (Task 5), main wiring + resolver (custom-over-builtin) + IPC (Task 6), UI list/play/stop + frame editor + inspector type (Task 7), hardware + docs (Task 8). All spec sections covered.
- **Type consistency:** Frame `{ grid:[64], durationMs }` and Animation `{ name, version, loop, frames }` consistent across library, player, store, engine, renderer. `ctx.animations` resolver `{ get(name) }` consistent between engine `_ctx` (Task 4), handler (Task 5), and main wiring (Task 6). `engine.playAnimation(animation)`/`stopAnimation()` consistent across engine, handler, and IPC. `_paint` index→(x,y) mapping matches the spec constraint.
- **Out of scope respected:** no games, no top/scene animation, no transitions/audio, no live global speed.
- **Note on resolver shape:** the resolver in Task 6 has `get`, `listAll`, `store` — `get` is what the engine ctx/handler use; `listAll`/`store` are used only by the IPC handlers. The engine only depends on `get`, matching the Task 4 interface.
```
