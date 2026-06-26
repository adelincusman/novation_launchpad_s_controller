# Pad Mapping Badge Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show a small per-type glyph badge in the top-right corner of every pad that has a mapping in the active profile.

**Architecture:** A pure `badgeGlyph(type)` helper in `src/shared/` (unit-tested) maps an action type to a glyph. It is exposed to the sandboxed renderer through `preload.js` via `contextBridge`. The renderer paints/repaints `<span class="pad-badge">` elements on the on-screen pads whenever the active profile changes.

**Tech Stack:** Electron (contextIsolation on, nodeIntegration off), CommonJS shared modules, Vitest, plain DOM in renderer.

## Global Constraints

- Renderer runs with `contextIsolation: true, nodeIntegration: false` — the renderer CANNOT `require`; shared code reaches it only through `preload.js` `contextBridge`.
- Tests live in `test/` and match `test/**/*.test.js` (vitest, `environment: node`).
- Shared modules use CommonJS (`module.exports = ...`); tests import the default (`import x from '../src/...'`).
- Badge is always visible (normal mode and edit mode).
- Badge sits top-right, must not steal pad clicks (`pointer-events: none`).
- Glyph table is fixed (no per-user config — YAGNI).

---

### Task 1: `badgeGlyph` pure helper

**Files:**
- Create: `src/shared/badge-glyph.js`
- Test: `test/badge-glyph.test.js`

**Interfaces:**
- Consumes: nothing.
- Produces: `module.exports = (type: string) => string` — returns the glyph for a known action type, or the fallback `●` for unknown/empty input.

- [ ] **Step 1: Write the failing test**

Create `test/badge-glyph.test.js`:

```js
import { describe, it, expect } from 'vitest';
import badgeGlyph from '../src/shared/badge-glyph.js';

describe('badgeGlyph', () => {
  it('maps each known action type to its glyph', () => {
    expect(badgeGlyph('staticColor')).toBe('■');
    expect(badgeGlyph('toggle')).toBe('⇄');
    expect(badgeGlyph('momentary')).toBe('↧');
    expect(badgeGlyph('sendKey')).toBe('K');
    expect(badgeGlyph('switchProfile')).toBe('P');
    expect(badgeGlyph('launch')).toBe('L');
    expect(badgeGlyph('typeText')).toBe('T');
    expect(badgeGlyph('runMacro')).toBe('M');
    expect(badgeGlyph('playAnimation')).toBe('A');
    expect(badgeGlyph('claudeDevInstance')).toBe('C');
  });

  it('falls back to ● for unknown or empty type', () => {
    expect(badgeGlyph('bogus')).toBe('●');
    expect(badgeGlyph('')).toBe('●');
    expect(badgeGlyph(undefined)).toBe('●');
  });
});
```

- [ ] **Step 2: Run it, verify it fails**

Run: `npx vitest run test/badge-glyph.test.js`
Expected: FAIL — cannot resolve `../src/shared/badge-glyph.js` (module does not exist).

- [ ] **Step 3: Implement**

Create `src/shared/badge-glyph.js`:

```js
const GLYPHS = {
  staticColor: '■',
  toggle: '⇄',
  momentary: '↧',
  sendKey: 'K',
  switchProfile: 'P',
  launch: 'L',
  typeText: 'T',
  runMacro: 'M',
  playAnimation: 'A',
  claudeDevInstance: 'C',
};

module.exports = (type) => GLYPHS[type] || '●';
```

- [ ] **Step 4: Run it, verify pass**

Run: `npx vitest run test/badge-glyph.test.js`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add src/shared/badge-glyph.js test/badge-glyph.test.js
git commit -m "feat: badgeGlyph pure helper (type -> glyph)"
```

---

### Task 2: Expose via preload + paint badges in renderer + CSS

**Files:**
- Modify: `src/main/preload.js`
- Modify: `src/renderer/renderer.js`
- Modify: `src/renderer/styles.css`
- Test: `test/renderer-badges.test.js`

**Interfaces:**
- Consumes: `badgeGlyph` (Task 1); `window.api` (existing preload bridge); `activeProfile.bindings` (existing renderer state, `{ [padKey]: { type, params } }`); DOM maps `topButtons` / `gridButtons` / `sceneButtons` (existing in renderer).
- Produces: `window.api.badgeGlyph(type)` synchronous bridge; `repaintBadges()` renderer function; `.pad-badge` DOM elements.

- [ ] **Step 1: Write the failing test**

Create `test/renderer-badges.test.js` (source-text guard, consistent with `test/renderer-no-native-dialogs.test.js`):

```js
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => fs.readFileSync(path.join(here, '..', p), 'utf8');
const renderer = read('src/renderer/renderer.js');
const preload = read('src/main/preload.js');
const css = read('src/renderer/styles.css');

describe('pad mapping badges are wired', () => {
  it('preload exposes badgeGlyph from the shared helper', () => {
    expect(preload).toMatch(/badge-glyph/);
    expect(preload).toMatch(/badgeGlyph:/);
  });

  it('renderer defines and uses repaintBadges', () => {
    expect(renderer).toMatch(/function repaintBadges\(/);
    // repaintBadges must be invoked after every activeProfile assignment.
    const assigns = (renderer.match(/activeProfile = /g) || []).length;
    const calls = (renderer.match(/repaintBadges\(\)/g) || []).length;
    // one definition-site call is the function body's name; ensure it is
    // invoked at least as many times as activeProfile is assigned.
    expect(calls).toBeGreaterThanOrEqual(assigns);
  });

  it('renderer paints a pad-badge element via window.api.badgeGlyph', () => {
    expect(renderer).toMatch(/pad-badge/);
    expect(renderer).toMatch(/window\.api\.badgeGlyph/);
  });

  it('css styles .pad-badge and makes .btn a positioning anchor', () => {
    expect(css).toMatch(/\.pad-badge\s*\{/);
    expect(css).toMatch(/\.btn[^{]*\{[^}]*position:\s*relative/s);
  });
});
```

- [ ] **Step 2: Run it, verify it fails**

Run: `npx vitest run test/renderer-badges.test.js`
Expected: FAIL — `badge-glyph` / `repaintBadges` / `pad-badge` not found.

- [ ] **Step 3a: Expose badgeGlyph in preload**

In `src/main/preload.js`, add the require at the top (after the existing `const { contextBridge, ipcRenderer } = require('electron');` line):

```js
const badgeGlyph = require('../shared/badge-glyph.js');
```

Then add this entry inside the `exposeInMainWorld('api', { ... })` object (e.g. right after `deleteMapping`):

```js
  badgeGlyph: (type) => badgeGlyph(type),
```

- [ ] **Step 3b: Add elementForKey + repaintBadges in renderer**

In `src/renderer/renderer.js`, add after the existing `elementFor(p)` function (around line 70):

```js
// Resolve a padKey string ("top:i" / "grid:x,y" / "scene:i") to its DOM element.
function elementForKey(key) {
  const colon = key.indexOf(':');
  const type = key.slice(0, colon);
  const rest = key.slice(colon + 1);
  if (type === 'grid') { const [x, y] = rest.split(','); return gridButtons[`${x},${y}`]; }
  if (type === 'scene') return sceneButtons[Number(rest)];
  if (type === 'top') return topButtons[Number(rest)];
  return null;
}

// Paint a small per-type glyph badge on every pad that has a mapping.
function repaintBadges() {
  document.querySelectorAll('.pad-badge').forEach((b) => b.remove());
  const bindings = (activeProfile && activeProfile.bindings) || {};
  Object.keys(bindings).forEach((key) => {
    const el = elementForKey(key);
    if (!el) return;
    const badge = document.createElement('span');
    badge.className = 'pad-badge';
    badge.textContent = window.api.badgeGlyph(bindings[key].type);
    el.appendChild(badge);
  });
}
```

- [ ] **Step 3c: Call repaintBadges after every activeProfile assignment**

Add `repaintBadges();` immediately after each `activeProfile = ...` assignment in `src/renderer/renderer.js`:

1. In `refreshProfiles()` after `activeProfile = await window.api.getActiveProfile();`
2. In the `profile-select` `change` handler after `activeProfile = await window.api.getActiveProfile();`
3. In the `onProfileChanged` handler after `activeProfile = p;`
4. In the `insp-apply` click handler after `activeProfile = await window.api.setMapping(...);`
5. In the `insp-clear` click handler after `activeProfile = await window.api.deleteMapping(...);`

Example (handler 4):

```js
$('insp-apply').addEventListener('click', async () => {
  const type = $('insp-type').value;
  if (!type || !selectedKey) return;
  activeProfile = await window.api.setMapping(selectedKey, { type, params: collectParams(type) });
  repaintBadges();
});
```

- [ ] **Step 3d: Style the badge in CSS**

In `src/renderer/styles.css`, ensure `.btn` is a positioning anchor. Find the existing `.btn { ... }` rule and add `position: relative;` to it (if not already present). Then append a new rule:

```css
.pad-badge {
  position: absolute;
  top: 1px;
  right: 2px;
  font-family: monospace;
  font-size: 9px;
  line-height: 1;
  color: #e8e8e8;
  background: rgba(0, 0, 0, 0.55);
  border-radius: 3px;
  padding: 1px 2px;
  pointer-events: none;
}
```

- [ ] **Step 4: Run it, verify pass + full suite**

Run: `npx vitest run test/renderer-badges.test.js`
Expected: PASS (4 tests).

Run: `npm test`
Expected: all PASS (previous total + 6 new tests).

- [ ] **Step 5: Manual verification**

Run `npm start`. With a profile that has several mappings of different types:
- Each mapped pad shows its glyph in the top-right corner (e.g. `L`, `M`, `C`).
- Applying a new mapping (`insp-apply`) makes a badge appear immediately.
- Clearing a mapping (`insp-clear`) removes its badge.
- Switching profiles repaints badges to match the new profile.
- Badges are visible both in and out of "Editare mapare" mode.
- Clicking a pad still selects it (badge does not block clicks).

- [ ] **Step 6: Commit**

```bash
git add src/main/preload.js src/renderer/renderer.js src/renderer/styles.css test/renderer-badges.test.js
git commit -m "feat: per-type mapping badge on pads"
```

---

## Self-Review notes

- **Spec coverage:** glyph table + fallback (Task 1); always-visible badge, top-right, 4+ repaint triggers, pure helper exposed to renderer, CSS non-blocking (Task 2). All spec sections covered.
- **Type consistency:** `badgeGlyph(type)` signature identical across Task 1 (definition), preload bridge, and renderer call. `activeProfile.bindings[key].type` matches the shape used elsewhere in the renderer (`selectPad`, `collectParams`). `elementForKey` returns the same element objects as the existing `elementFor`.
- **Renderer testability note:** the renderer is sandboxed DOM code; following the existing `renderer-no-native-dialogs.test.js` pattern, Task 2 uses source-text guards plus a manual verification step. The behavioral logic that can be unit-tested in isolation (`badgeGlyph`) is fully covered in Task 1.
