# Launchpad S Core (Milestone 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O aplicație Electron care se conectează la Novation Launchpad S, oglindește apăsările pe o grilă pe ecran și aprinde LED-urile fizice la click.

**Architecture:** Main process (Node.js) deține logica MIDI: `MidiService` (porturi brute) și `LaunchpadDevice` (abstractizarea grilei + protocol). Renderer-ul afișează grila și trimite doar comenzi semantice prin IPC. Modulele pure (`layout`, `colors`) sunt testate cu TDD; restul cu mock-uri și smoke test manual.

**Tech Stack:** Electron 42, easymidi 3, Vitest 4, Node 22, CommonJS în surse, ESM în teste.

## Global Constraints

- Node.js ≥ 22 (instalat: v22.14.0).
- Electron `^42.5.0`, easymidi `^3.2.0`, Vitest `^4.1.9`.
- Surse în **CommonJS** (`module.exports` / `require`) — Electron + native addon easymidi.
- Fișiere de test în **ESM** (`import`), rulate cu Vitest; interop CJS prin import nominal.
- Canal MIDI în easymidi este 0-indexat: `channel: 0` = canalul 1 fizic.
- Reprezentarea culorii peste tot: obiect `{ r: 0..3, g: 0..3 }`.
- Encodare velocity Launchpad S: `velocity = 16*g + r + 12` (flag copy+clear = 12).
- Mapare grilă: `notă = 16*y + x` (y = rând 0..7 de sus în jos, x = coloană 0..7).
- Butoane scenă (dreapta): note `16*i + 8`. Butoane sus: CC `104 + i`.

---

### Task 1: Schelet proiect + fereastră Electron

**Files:**
- Create: `package.json`
- Create: `vitest.config.mjs`
- Create: `src/main/main.js`
- Create: `src/renderer/index.html`
- Create: `src/renderer/styles.css`

**Interfaces:**
- Consumes: nimic.
- Produces: aplicație lansabilă cu `npm start`; `npm test` rulează Vitest.

- [ ] **Step 1: Creează `package.json`**

```json
{
  "name": "launchpad-s-control",
  "version": "0.1.0",
  "description": "Aplicatie de management si control pentru Novation Launchpad S",
  "main": "src/main/main.js",
  "scripts": {
    "start": "electron .",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "devDependencies": {
    "electron": "^42.5.0",
    "vitest": "^4.1.9"
  },
  "dependencies": {
    "easymidi": "^3.2.0"
  }
}
```

- [ ] **Step 2: Instalează dependențele**

Run: `npm install`
Expected: `node_modules/` creat, fără erori fatale (easymidi compilează un addon native — necesită build tools; pe Windows vine cu prebuilds).

- [ ] **Step 3: Creează `vitest.config.mjs`**

```js
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.js'],
  },
});
```

- [ ] **Step 4: Creează `src/renderer/index.html`**

```html
<!DOCTYPE html>
<html lang="ro">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'self' 'unsafe-inline'" />
  <title>Launchpad S Control</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <header>
    <h1>Launchpad S Control</h1>
    <span id="status" class="status disconnected">Deconectat</span>
  </header>
  <main id="app">Se incarca...</main>
  <script src="renderer.js"></script>
</body>
</html>
```

- [ ] **Step 5: Creează `src/renderer/styles.css`**

```css
:root { --gap: 6px; --pad: 44px; }
* { box-sizing: border-box; }
body {
  font-family: system-ui, sans-serif;
  background: #1a1a1d; color: #eee; margin: 0; padding: 16px;
}
header { display: flex; align-items: center; gap: 16px; margin-bottom: 16px; }
h1 { font-size: 18px; margin: 0; }
.status { padding: 4px 10px; border-radius: 12px; font-size: 13px; }
.status.connected { background: #1d5e2a; }
.status.disconnected { background: #5e1d1d; }
```

- [ ] **Step 6: Creează `src/main/main.js`**

```js
const { app, BrowserWindow } = require('electron');
const path = require('path');

function createWindow() {
  const win = new BrowserWindow({
    width: 720,
    height: 640,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
```

- [ ] **Step 7: Verifică pornirea aplicației**

Run: `npm start`
Expected: se deschide o fereastră cu titlul "Launchpad S Control" și badge-ul roșu "Deconectat". Închide fereastra.

- [ ] **Step 8: Verifică rularea testelor (gol deocamdată)**

Run: `npm test`
Expected: Vitest pornește și raportează "No test files found" (sau exit 0) — confirmă că tooling-ul de test merge.

- [ ] **Step 9: Commit**

```bash
git add package.json package-lock.json vitest.config.mjs src/main/main.js src/renderer/index.html src/renderer/styles.css
git commit -m "feat: Electron scaffold with window and vitest setup"
```

---

### Task 2: Modul `layout` — mapare coordonate ↔ MIDI (pur, TDD)

**Files:**
- Create: `src/shared/layout.js`
- Test: `test/layout.test.js`

**Interfaces:**
- Consumes: nimic.
- Produces:
  - `gridToNote(x, y) -> number` (x,y ∈ 0..7)
  - `sceneToNote(i) -> number` (i ∈ 0..7)
  - `topToCC(i) -> number` (i ∈ 0..7)
  - `decodeNote(note) -> { type: 'grid', x, y } | { type: 'scene', i } | null`
  - `decodeCC(controller) -> { type: 'top', i } | null`

- [ ] **Step 1: Scrie testul care eșuează**

`test/layout.test.js`:
```js
import { describe, it, expect } from 'vitest';
import {
  gridToNote, sceneToNote, topToCC, decodeNote, decodeCC,
} from '../src/shared/layout.js';

describe('gridToNote', () => {
  it('colt stanga-sus = 0', () => expect(gridToNote(0, 0)).toBe(0));
  it('colt dreapta-sus din grila = 7', () => expect(gridToNote(7, 0)).toBe(7));
  it('rand 1 coloana 0 = 16', () => expect(gridToNote(0, 1)).toBe(16));
  it('colt dreapta-jos = 119', () => expect(gridToNote(7, 7)).toBe(119));
});

describe('sceneToNote', () => {
  it('scena 0 = 8', () => expect(sceneToNote(0)).toBe(8));
  it('scena 7 = 120', () => expect(sceneToNote(7)).toBe(120));
});

describe('topToCC', () => {
  it('top 0 = 104', () => expect(topToCC(0)).toBe(104));
  it('top 7 = 111', () => expect(topToCC(7)).toBe(111));
});

describe('decodeNote (invers)', () => {
  it('round-trip grila', () => {
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        expect(decodeNote(gridToNote(x, y))).toEqual({ type: 'grid', x, y });
      }
    }
  });
  it('round-trip scena', () => {
    for (let i = 0; i < 8; i++) {
      expect(decodeNote(sceneToNote(i))).toEqual({ type: 'scene', i });
    }
  });
});

describe('decodeCC', () => {
  it('CC 104 = top 0', () => expect(decodeCC(104)).toEqual({ type: 'top', i: 0 }));
  it('CC 111 = top 7', () => expect(decodeCC(111)).toEqual({ type: 'top', i: 7 }));
  it('CC necunoscut = null', () => expect(decodeCC(0)).toBeNull());
});
```

- [ ] **Step 2: Rulează testul ca să confirmi că eșuează**

Run: `npm test`
Expected: FAIL — modulul `src/shared/layout.js` nu există.

- [ ] **Step 3: Scrie implementarea minimă**

`src/shared/layout.js`:
```js
function gridToNote(x, y) {
  return 16 * y + x;
}

function sceneToNote(i) {
  return 16 * i + 8;
}

function topToCC(i) {
  return 104 + i;
}

function decodeNote(note) {
  const col = note % 16;
  const row = Math.floor(note / 16);
  if (col === 8) return { type: 'scene', i: row };
  if (col >= 0 && col <= 7) return { type: 'grid', x: col, y: row };
  return null;
}

function decodeCC(controller) {
  if (controller >= 104 && controller <= 111) {
    return { type: 'top', i: controller - 104 };
  }
  return null;
}

module.exports = { gridToNote, sceneToNote, topToCC, decodeNote, decodeCC };
```

- [ ] **Step 4: Rulează testele ca să confirmi că trec**

Run: `npm test`
Expected: PASS — toate testele din `layout.test.js`.

- [ ] **Step 5: Commit**

```bash
git add src/shared/layout.js test/layout.test.js
git commit -m "feat: layout module mapping coords to MIDI notes/CC"
```

---

### Task 3: Modul `colors` — encodare culoare (pur, TDD)

**Files:**
- Create: `src/shared/colors.js`
- Test: `test/colors.test.js`

**Interfaces:**
- Consumes: nimic.
- Produces:
  - `encodeColor({ r, g }) -> number` (velocity 0..63)
  - Constante: `OFF, RED, RED_LOW, GREEN, GREEN_LOW, AMBER, YELLOW` (fiecare `{ r, g }`)

- [ ] **Step 1: Scrie testul care eșuează**

`test/colors.test.js`:
```js
import { describe, it, expect } from 'vitest';
import {
  encodeColor, OFF, RED, GREEN, AMBER, YELLOW,
} from '../src/shared/colors.js';

describe('encodeColor', () => {
  it('off = 12 (flag copy+clear)', () => expect(encodeColor(OFF)).toBe(12));
  it('rosu plin = 15', () => expect(encodeColor(RED)).toBe(15));
  it('verde plin = 60', () => expect(encodeColor(GREEN)).toBe(60));
  it('amber plin = 63', () => expect(encodeColor(AMBER)).toBe(63));
  it('galben = 62', () => expect(encodeColor(YELLOW)).toBe(62));
  it('formula generala 16*g + r + 12', () => {
    expect(encodeColor({ r: 1, g: 2 })).toBe(16 * 2 + 1 + 12);
  });
});
```

- [ ] **Step 2: Rulează testul ca să confirmi că eșuează**

Run: `npm test`
Expected: FAIL — `src/shared/colors.js` nu există.

- [ ] **Step 3: Scrie implementarea minimă**

`src/shared/colors.js`:
```js
const COPY_CLEAR = 12;

function encodeColor({ r, g }) {
  return 16 * g + r + COPY_CLEAR;
}

const OFF = { r: 0, g: 0 };
const RED = { r: 3, g: 0 };
const RED_LOW = { r: 1, g: 0 };
const GREEN = { r: 0, g: 3 };
const GREEN_LOW = { r: 0, g: 1 };
const AMBER = { r: 3, g: 3 };
const YELLOW = { r: 2, g: 3 };

module.exports = {
  encodeColor, OFF, RED, RED_LOW, GREEN, GREEN_LOW, AMBER, YELLOW,
};
```

- [ ] **Step 4: Rulează testele ca să confirmi că trec**

Run: `npm test`
Expected: PASS — `layout.test.js` și `colors.test.js`.

- [ ] **Step 5: Commit**

```bash
git add src/shared/colors.js test/colors.test.js
git commit -m "feat: colors module with velocity encoding"
```

---

### Task 4: `MidiService` — wrapper porturi MIDI (DI + TDD)

**Files:**
- Create: `src/main/midi-service.js`
- Test: `test/midi-service.test.js`

**Interfaces:**
- Consumes: modulul `easymidi` (injectat pentru testare).
- Produces: clasă `MidiService extends EventEmitter`:
  - `constructor(midi = require('easymidi'), deviceName = 'Launchpad S')`
  - `findPort(ports: string[]) -> string | undefined`
  - `connect() -> boolean`
  - `disconnect() -> void`
  - `send(type, msg) -> void`
  - `startMonitoring(intervalMs)` / `stopMonitoring()`
  - Proprietate `connected: boolean`, `portName: string | null`
  - Emite: `'noteon'`, `'noteoff'`, `'cc'`, `'connected'`, `'disconnected'`

- [ ] **Step 1: Scrie testul care eșuează**

`test/midi-service.test.js`:
```js
import { describe, it, expect, vi } from 'vitest';
import { EventEmitter } from 'events';
import MidiService from '../src/main/midi-service.js';

function makeFakeMidi(inputs, outputs) {
  const inputInstances = [];
  const sent = [];
  class FakeInput extends EventEmitter {
    constructor(name) { super(); this.name = name; inputInstances.push(this); }
    close() { this.closed = true; }
  }
  class FakeOutput {
    constructor(name) { this.name = name; }
    send(type, msg) { sent.push({ type, msg }); }
    close() { this.closed = true; }
  }
  return {
    getInputs: () => inputs,
    getOutputs: () => outputs,
    Input: FakeInput,
    Output: FakeOutput,
    _inputInstances: inputInstances,
    _sent: sent,
  };
}

describe('findPort', () => {
  it('gaseste portul dupa nume partial', () => {
    const svc = new MidiService(makeFakeMidi([], []));
    expect(svc.findPort(['MIDI Thru', 'Launchpad S 1'])).toBe('Launchpad S 1');
  });
  it('undefined daca nu exista', () => {
    const svc = new MidiService(makeFakeMidi([], []));
    expect(svc.findPort(['Altceva'])).toBeUndefined();
  });
});

describe('connect', () => {
  it('false cand lipseste portul', () => {
    const svc = new MidiService(makeFakeMidi([], []));
    expect(svc.connect()).toBe(false);
    expect(svc.connected).toBe(false);
  });
  it('true cand exista portul si emite connected', () => {
    const midi = makeFakeMidi(['Launchpad S'], ['Launchpad S']);
    const svc = new MidiService(midi);
    const onConn = vi.fn();
    svc.on('connected', onConn);
    expect(svc.connect()).toBe(true);
    expect(svc.connected).toBe(true);
    expect(onConn).toHaveBeenCalledWith('Launchpad S');
  });
  it('retransmite noteon de la input', () => {
    const midi = makeFakeMidi(['Launchpad S'], ['Launchpad S']);
    const svc = new MidiService(midi);
    svc.connect();
    const onNote = vi.fn();
    svc.on('noteon', onNote);
    midi._inputInstances[0].emit('noteon', { note: 5, velocity: 127 });
    expect(onNote).toHaveBeenCalledWith({ note: 5, velocity: 127 });
  });
});

describe('send', () => {
  it('trimite prin output cand e conectat', () => {
    const midi = makeFakeMidi(['Launchpad S'], ['Launchpad S']);
    const svc = new MidiService(midi);
    svc.connect();
    svc.send('noteon', { note: 0, velocity: 15, channel: 0 });
    expect(midi._sent).toEqual([{ type: 'noteon', msg: { note: 0, velocity: 15, channel: 0 } }]);
  });
  it('nu arunca eroare cand e deconectat', () => {
    const svc = new MidiService(makeFakeMidi([], []));
    expect(() => svc.send('noteon', { note: 0 })).not.toThrow();
  });
});
```

- [ ] **Step 2: Rulează testul ca să confirmi că eșuează**

Run: `npm test`
Expected: FAIL — `src/main/midi-service.js` nu există.

- [ ] **Step 3: Scrie implementarea minimă**

`src/main/midi-service.js`:
```js
const { EventEmitter } = require('events');

class MidiService extends EventEmitter {
  constructor(midi = require('easymidi'), deviceName = 'Launchpad S') {
    super();
    this.midi = midi;
    this.deviceName = deviceName;
    this.input = null;
    this.output = null;
    this.connected = false;
    this.portName = null;
    this.timer = null;
  }

  findPort(ports) {
    return ports.find((p) => p.includes(this.deviceName));
  }

  connect() {
    if (this.connected) return true;
    const inName = this.findPort(this.midi.getInputs());
    const outName = this.findPort(this.midi.getOutputs());
    if (!inName || !outName) return false;

    this.input = new this.midi.Input(inName);
    this.output = new this.midi.Output(outName);
    this.input.on('noteon', (m) => this.emit('noteon', m));
    this.input.on('noteoff', (m) => this.emit('noteoff', m));
    this.input.on('cc', (m) => this.emit('cc', m));

    this.connected = true;
    this.portName = inName;
    this.emit('connected', inName);
    return true;
  }

  disconnect() {
    if (!this.connected) return;
    try { this.input.close(); this.output.close(); } catch (e) { /* ignore */ }
    this.input = null;
    this.output = null;
    this.connected = false;
    this.portName = null;
    this.emit('disconnected');
  }

  send(type, msg) {
    if (!this.connected) return;
    try {
      this.output.send(type, msg);
    } catch (e) {
      this.disconnect();
    }
  }

  startMonitoring(intervalMs = 2000) {
    this.stopMonitoring();
    this.timer = setInterval(() => {
      const present = !!this.findPort(this.midi.getInputs());
      if (present && !this.connected) this.connect();
      else if (!present && this.connected) this.disconnect();
    }, intervalMs);
  }

  stopMonitoring() {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
  }
}

module.exports = MidiService;
```

- [ ] **Step 4: Rulează testele ca să confirmi că trec**

Run: `npm test`
Expected: PASS — toate testele anterioare + `midi-service.test.js`.

- [ ] **Step 5: Commit**

```bash
git add src/main/midi-service.js test/midi-service.test.js
git commit -m "feat: MidiService port wrapper with hot-plug monitoring"
```

---

### Task 5: `LaunchpadDevice` — abstractizarea dispozitivului (TDD cu mock)

**Files:**
- Create: `src/main/launchpad-device.js`
- Test: `test/launchpad-device.test.js`

**Interfaces:**
- Consumes: instanță `MidiService` (sau orice EventEmitter cu `send(type, msg)`); `src/shared/layout.js`; `src/shared/colors.js`.
- Produces: clasă `LaunchpadDevice extends EventEmitter`:
  - `constructor(midiService)`
  - `setPad(x, y, color) -> void`
  - `setScene(i, color) -> void`
  - `setTop(i, color) -> void`
  - `reset() -> void`
  - Emite `'press'` / `'release'` cu payload `{ type, x?, y?, i? }`

- [ ] **Step 1: Scrie testul care eșuează**

`test/launchpad-device.test.js`:
```js
import { describe, it, expect, vi } from 'vitest';
import { EventEmitter } from 'events';
import LaunchpadDevice from '../src/main/launchpad-device.js';
import { RED, GREEN } from '../src/shared/colors.js';

function makeFakeMidi() {
  const midi = new EventEmitter();
  midi.sent = [];
  midi.send = (type, msg) => midi.sent.push({ type, msg });
  return midi;
}

describe('comenzi LED', () => {
  it('setPad trimite noteon corect', () => {
    const midi = makeFakeMidi();
    const dev = new LaunchpadDevice(midi);
    dev.setPad(0, 0, RED);
    expect(midi.sent).toEqual([
      { type: 'noteon', msg: { note: 0, velocity: 15, channel: 0 } },
    ]);
  });
  it('setScene trimite noteon pe nota de scena', () => {
    const midi = makeFakeMidi();
    const dev = new LaunchpadDevice(midi);
    dev.setScene(0, GREEN);
    expect(midi.sent).toEqual([
      { type: 'noteon', msg: { note: 8, velocity: 60, channel: 0 } },
    ]);
  });
  it('setTop trimite cc', () => {
    const midi = makeFakeMidi();
    const dev = new LaunchpadDevice(midi);
    dev.setTop(0, RED);
    expect(midi.sent).toEqual([
      { type: 'cc', msg: { controller: 104, value: 15, channel: 0 } },
    ]);
  });
  it('reset trimite cc 0 0', () => {
    const midi = makeFakeMidi();
    const dev = new LaunchpadDevice(midi);
    dev.reset();
    expect(midi.sent).toEqual([
      { type: 'cc', msg: { controller: 0, value: 0, channel: 0 } },
    ]);
  });
});

describe('evenimente de intrare', () => {
  it('noteon cu velocity>0 emite press pe grila', () => {
    const midi = makeFakeMidi();
    const dev = new LaunchpadDevice(midi);
    const onPress = vi.fn();
    dev.on('press', onPress);
    midi.emit('noteon', { note: 0, velocity: 127 });
    expect(onPress).toHaveBeenCalledWith({ type: 'grid', x: 0, y: 0 });
  });
  it('noteon cu velocity 0 emite release', () => {
    const midi = makeFakeMidi();
    const dev = new LaunchpadDevice(midi);
    const onRelease = vi.fn();
    dev.on('release', onRelease);
    midi.emit('noteon', { note: 0, velocity: 0 });
    expect(onRelease).toHaveBeenCalledWith({ type: 'grid', x: 0, y: 0 });
  });
  it('noteoff emite release', () => {
    const midi = makeFakeMidi();
    const dev = new LaunchpadDevice(midi);
    const onRelease = vi.fn();
    dev.on('release', onRelease);
    midi.emit('noteoff', { note: 16, velocity: 0 });
    expect(onRelease).toHaveBeenCalledWith({ type: 'grid', x: 0, y: 1 });
  });
  it('cc top button emite press', () => {
    const midi = makeFakeMidi();
    const dev = new LaunchpadDevice(midi);
    const onPress = vi.fn();
    dev.on('press', onPress);
    midi.emit('cc', { controller: 104, value: 127 });
    expect(onPress).toHaveBeenCalledWith({ type: 'top', i: 0 });
  });
});
```

- [ ] **Step 2: Rulează testul ca să confirmi că eșuează**

Run: `npm test`
Expected: FAIL — `src/main/launchpad-device.js` nu există.

- [ ] **Step 3: Scrie implementarea minimă**

`src/main/launchpad-device.js`:
```js
const { EventEmitter } = require('events');
const { gridToNote, sceneToNote, topToCC, decodeNote, decodeCC } = require('../shared/layout');
const { encodeColor } = require('../shared/colors');

class LaunchpadDevice extends EventEmitter {
  constructor(midiService) {
    super();
    this.midi = midiService;
    this.midi.on('noteon', (m) => this._handleNote(m.note, m.velocity));
    this.midi.on('noteoff', (m) => this._handleNote(m.note, 0));
    this.midi.on('cc', (m) => this._handleCC(m.controller, m.value));
  }

  setPad(x, y, color) {
    this.midi.send('noteon', { note: gridToNote(x, y), velocity: encodeColor(color), channel: 0 });
  }

  setScene(i, color) {
    this.midi.send('noteon', { note: sceneToNote(i), velocity: encodeColor(color), channel: 0 });
  }

  setTop(i, color) {
    this.midi.send('cc', { controller: topToCC(i), value: encodeColor(color), channel: 0 });
  }

  reset() {
    this.midi.send('cc', { controller: 0, value: 0, channel: 0 });
  }

  _handleNote(note, velocity) {
    const decoded = decodeNote(note);
    if (!decoded) return;
    this.emit(velocity > 0 ? 'press' : 'release', decoded);
  }

  _handleCC(controller, value) {
    const decoded = decodeCC(controller);
    if (!decoded) return;
    this.emit(value > 0 ? 'press' : 'release', decoded);
  }
}

module.exports = LaunchpadDevice;
```

- [ ] **Step 4: Rulează testele ca să confirmi că trec**

Run: `npm test`
Expected: PASS — toate testele.

- [ ] **Step 5: Commit**

```bash
git add src/main/launchpad-device.js test/launchpad-device.test.js
git commit -m "feat: LaunchpadDevice abstraction over MidiService"
```

---

### Task 6: Bridge IPC + preload

**Files:**
- Create: `src/main/preload.js`
- Modify: `src/main/main.js`

**Interfaces:**
- Consumes: `MidiService`, `LaunchpadDevice`.
- Produces: în renderer, `window.api`:
  - `api.setPad(x, y, color)`, `api.setScene(i, color)`, `api.setTop(i, color)`, `api.reset()`
  - `api.getStatus() -> Promise<{ connected, portName }>`
  - `api.onPress(cb)`, `api.onRelease(cb)`, `api.onStatus(cb)` — înregistrează callback-uri
- Notă: testat manual (Electron + IPC nu se testează unitar ușor); verificarea e în Task 8.

- [ ] **Step 1: Creează `src/main/preload.js`**

```js
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  setPad: (x, y, color) => ipcRenderer.invoke('set-pad', x, y, color),
  setScene: (i, color) => ipcRenderer.invoke('set-scene', i, color),
  setTop: (i, color) => ipcRenderer.invoke('set-top', i, color),
  reset: () => ipcRenderer.invoke('reset'),
  getStatus: () => ipcRenderer.invoke('get-status'),
  onPress: (cb) => ipcRenderer.on('press', (_e, payload) => cb(payload)),
  onRelease: (cb) => ipcRenderer.on('release', (_e, payload) => cb(payload)),
  onStatus: (cb) => ipcRenderer.on('status', (_e, payload) => cb(payload)),
});
```

- [ ] **Step 2: Rescrie `src/main/main.js` ca să lege device-ul + IPC**

```js
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const MidiService = require('./midi-service');
const LaunchpadDevice = require('./launchpad-device');

let mainWindow = null;
let midi = null;
let device = null;

function send(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 720,
    height: 640,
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

  device.on('press', (p) => send('press', p));
  device.on('release', (p) => send('release', p));

  midi.on('connected', (portName) => {
    device.reset();
    send('status', { connected: true, portName });
  });
  midi.on('disconnected', () => send('status', { connected: false, portName: null }));

  midi.connect();
  midi.startMonitoring();
}

function registerIpc() {
  ipcMain.handle('set-pad', (_e, x, y, color) => device.setPad(x, y, color));
  ipcMain.handle('set-scene', (_e, i, color) => device.setScene(i, color));
  ipcMain.handle('set-top', (_e, i, color) => device.setTop(i, color));
  ipcMain.handle('reset', () => device.reset());
  ipcMain.handle('get-status', () => ({
    connected: midi.connected,
    portName: midi.portName,
  }));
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

app.on('before-quit', () => {
  if (midi && midi.connected) device.reset();
});
```

- [ ] **Step 3: Verifică pornirea (fără regresie)**

Run: `npm start`
Expected: fereastra se deschide fără erori în consola main. Dacă nu e Launchpad conectat, rămâne "Deconectat" (UI încă din Task 1). Închide.

- [ ] **Step 4: Commit**

```bash
git add src/main/preload.js src/main/main.js
git commit -m "feat: IPC bridge wiring device events and commands to renderer"
```

---

### Task 7: UI renderer — grilă, paletă, stare

**Files:**
- Create: `src/renderer/renderer.js`
- Modify: `src/renderer/styles.css`

**Interfaces:**
- Consumes: `window.api` din Task 6.
- Produces: UI funcțional (mirror live + control click). Verificare vizuală + în Task 8.

- [ ] **Step 1: Adaugă stiluri pentru grilă și paletă în `src/renderer/styles.css`**

Adaugă la finalul fișierului:
```css
.layout { display: grid; grid-template-columns: repeat(8, var(--pad)) auto; gap: var(--gap); }
.row { display: contents; }
.btn {
  width: var(--pad); height: var(--pad); border-radius: 6px;
  background: #2a2a2e; border: 1px solid #3a3a3f; cursor: pointer;
  transition: background 0.05s;
}
.btn.round { border-radius: 50%; }
.btn.pressed { outline: 2px solid #fff; }
.top-row { display: grid; grid-template-columns: repeat(8, var(--pad)); gap: var(--gap); margin-bottom: var(--gap); }
.palette { display: flex; gap: 8px; margin: 16px 0; align-items: center; }
.swatch { width: 28px; height: 28px; border-radius: 6px; cursor: pointer; border: 2px solid transparent; }
.swatch.active { border-color: #fff; }
```

- [ ] **Step 2: Creează `src/renderer/renderer.js`**

```js
const COLORS = {
  OFF: { r: 0, g: 0 }, RED: { r: 3, g: 0 }, GREEN: { r: 0, g: 3 },
  AMBER: { r: 3, g: 3 }, YELLOW: { r: 2, g: 3 },
};

// Culoare CSS pentru afisarea pe ecran a unei culori {r,g}
function cssColor({ r, g }) {
  if (r === 0 && g === 0) return '#2a2a2e';
  const red = Math.round((r / 3) * 255);
  const green = Math.round((g / 3) * 255);
  return `rgb(${red}, ${green}, 0)`;
}

let activeColor = COLORS.RED;

const app = document.getElementById('app');
const statusEl = document.getElementById('status');

// Paleta
const palette = document.createElement('div');
palette.className = 'palette';
palette.innerHTML = '<span>Culoare:</span>';
Object.entries(COLORS).forEach(([name, color]) => {
  const sw = document.createElement('div');
  sw.className = 'swatch' + (color === activeColor ? ' active' : '');
  sw.style.background = cssColor(color);
  sw.title = name;
  sw.addEventListener('click', () => {
    activeColor = color;
    document.querySelectorAll('.swatch').forEach((s) => s.classList.remove('active'));
    sw.classList.add('active');
  });
  palette.appendChild(sw);
});

// Rand de sus (8 butoane rotunde)
const topRow = document.createElement('div');
topRow.className = 'top-row';
const topButtons = [];
for (let i = 0; i < 8; i++) {
  const b = document.createElement('div');
  b.className = 'btn round';
  b.addEventListener('click', () => {
    b.style.background = cssColor(activeColor);
    window.api.setTop(i, activeColor);
  });
  topButtons.push(b);
  topRow.appendChild(b);
}

// Grila 8x8 + coloana de scena
const layout = document.createElement('div');
layout.className = 'layout';
const gridButtons = {}; // cheie "x,y"
const sceneButtons = [];
for (let y = 0; y < 8; y++) {
  const row = document.createElement('div');
  row.className = 'row';
  for (let x = 0; x < 8; x++) {
    const b = document.createElement('div');
    b.className = 'btn';
    b.addEventListener('click', () => {
      b.style.background = cssColor(activeColor);
      window.api.setPad(x, y, activeColor);
    });
    gridButtons[`${x},${y}`] = b;
    row.appendChild(b);
  }
  const scene = document.createElement('div');
  scene.className = 'btn round';
  scene.addEventListener('click', () => {
    scene.style.background = cssColor(activeColor);
    window.api.setScene(y, activeColor);
  });
  sceneButtons.push(scene);
  row.appendChild(scene);
  layout.appendChild(row);
}

app.innerHTML = '';
app.appendChild(palette);
app.appendChild(topRow);
app.appendChild(layout);

// Mirror live: evidentiaza butonul apasat fizic
function elementFor(p) {
  if (p.type === 'grid') return gridButtons[`${p.x},${p.y}`];
  if (p.type === 'scene') return sceneButtons[p.i];
  if (p.type === 'top') return topButtons[p.i];
  return null;
}
window.api.onPress((p) => { const el = elementFor(p); if (el) el.classList.add('pressed'); });
window.api.onRelease((p) => { const el = elementFor(p); if (el) el.classList.remove('pressed'); });

// Stare conexiune
function applyStatus({ connected, portName }) {
  statusEl.textContent = connected ? `Conectat: ${portName}` : 'Deconectat';
  statusEl.className = 'status ' + (connected ? 'connected' : 'disconnected');
}
window.api.onStatus(applyStatus);
window.api.getStatus().then(applyStatus);
```

- [ ] **Step 3: Verifică UI-ul vizual**

Run: `npm start`
Expected: apare paleta de culori (cu roșu selectat), un rând de 8 butoane rotunde sus, o grilă 8×8 cu coloana de scenă pe dreapta. Click pe un pad îl colorează pe ecran. Închide.

- [ ] **Step 4: Commit**

```bash
git add src/renderer/renderer.js src/renderer/styles.css
git commit -m "feat: renderer UI with grid, palette, live mirror and status"
```

---

### Task 8: Integrare finală + smoke test hardware

**Files:**
- Create: `scripts/smoke-test.js`
- Create: `README.md`

**Interfaces:**
- Consumes: tot ce s-a construit.
- Produces: script de verificare manuală cu hardware real + documentație.

- [ ] **Step 1: Creează `scripts/smoke-test.js`**

```js
// Smoke test fara Electron: aprinde toata grila verde, apoi citeste apasarile.
// Rulare: node scripts/smoke-test.js  (cu Launchpad S conectat)
const MidiService = require('../src/main/midi-service');
const LaunchpadDevice = require('../src/main/launchpad-device');
const { GREEN, OFF } = require('../src/shared/colors');

const midi = new MidiService();
if (!midi.connect()) {
  console.error('Launchpad S negasit. Verifica conexiunea USB.');
  process.exit(1);
}
console.log('Conectat la', midi.portName);
const dev = new LaunchpadDevice(midi);

dev.reset();
for (let y = 0; y < 8; y++) {
  for (let x = 0; x < 8; x++) dev.setPad(x, y, GREEN);
}
console.log('Toata grila ar trebui sa fie verde. Apasa pad-uri (Ctrl+C pentru iesire).');

dev.on('press', (p) => console.log('PRESS', p));
dev.on('release', (p) => console.log('RELEASE', p));

process.on('SIGINT', () => {
  dev.reset();
  midi.disconnect();
  console.log('\nGata.');
  process.exit(0);
});
```

- [ ] **Step 2: Rulează smoke test-ul (cu hardware)**

Run: `node scripts/smoke-test.js`
Expected (cu Launchpad S conectat): toată grila devine verde; apăsarea pad-urilor afișează `PRESS {type:'grid',x,y}` și `RELEASE ...` cu coordonatele corecte. Fără hardware: mesaj "negasit" și exit 1.

- [ ] **Step 3: Verifică aplicația completă end-to-end (cu hardware)**

Run: `npm start`
Expected (cu Launchpad S conectat): badge "Conectat: Launchpad S". Apăsarea unui pad fizic evidențiază pad-ul pe ecran (contur alb). Click pe un pad de pe ecran aprinde LED-ul fizic în culoarea selectată. La închidere, LED-urile se sting.

- [ ] **Step 4: Creează `README.md`**

```markdown
# Launchpad S Control

Aplicatie desktop (Electron) de management si control pentru Novation Launchpad S.

## Milestone 1 (actual)
Nucleu MIDI + grila vizuala live: conectare automata, mirror al apasarilor pe
ecran, control LED prin click, paleta de culori.

## Rulare
\`\`\`bash
npm install
npm start
\`\`\`

## Teste
\`\`\`bash
npm test            # unit (layout, colors, MidiService, LaunchpadDevice)
node scripts/smoke-test.js   # smoke test cu hardware real
\`\`\`

## Arhitectura
- \`src/main/midi-service.js\` — porturi MIDI brute (easymidi) + hot-plug.
- \`src/main/launchpad-device.js\` — abstractizarea grilei (coordonate, culori, evenimente).
- \`src/shared/layout.js\`, \`src/shared/colors.js\` — mapari pure, testate.
- \`src/renderer/\` — UI.

## Urmatoarele milestone-uri
Mapare configurabila, macro-uri PC, animatii si jocuri — construite peste
\`LaunchpadDevice\`.
```

- [ ] **Step 5: Commit**

```bash
git add scripts/smoke-test.js README.md
git commit -m "feat: smoke test script and README for Milestone 1"
```

---

## Self-Review

**1. Spec coverage:**
- MidiService (porturi, hot-plug, evenimente) → Task 4. ✓
- LaunchpadDevice (API + protocol + evenimente) → Task 5. ✓
- colors (encodare velocity) → Task 3. ✓
- layout / mapare (x,y)↔MIDI → Task 2. ✓
- IPC bridge → Task 6. ✓
- Renderer mirror + paletă + stare → Task 7. ✓
- Flux apăsare→ecran și click→LED → Task 6 + 7, verificat Task 8. ✓
- Erori: dispozitiv negăsit (mod virtual) → Task 4 (`connect` false) + Task 6 (UI rămâne deconectat). ✓
- Hot-plug → Task 4 `startMonitoring`. ✓
- Reset la conectare și la închidere → Task 6 (`midi.on('connected')`, `before-quit`, `window-all-closed`). ✓
- Testare module pure + mock → Task 2,3,4,5; smoke test → Task 8. ✓
- Structura de fișiere din spec → respectată (`src/main`, `src/renderer`, `src/shared`, `test`). ✓

**2. Placeholder scan:** Niciun TBD/TODO; tot codul e complet în fiecare pas. ✓

**3. Type consistency:** Reprezentarea culorii `{r,g}` consistentă în colors, LaunchpadDevice, renderer. `decodeNote`/`decodeCC` returnează aceeași formă consumată în LaunchpadDevice și `elementFor` din renderer. Numele canalelor IPC (`set-pad`, `press`, `release`, `status`, `get-status`) identice între preload, main și renderer. ✓
