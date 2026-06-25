# Launchpad S — Motor de animații pe grilă (Milestone 2, sub-proiect 3)

**Dată:** 2026-06-25
**Status:** Design aprobat, gata de planificare
**Bază:** se construiește peste `LaunchpadDevice` (M1), `MappingEngine` + `ProfileManager` + `ActionRegistry` (M2/sub-1) și refolosește `sleep` (M2/sub-2). Toate rămân neatinse ca structură, cu o singură extensie la `MappingEngine` (modul animație).

## Context și scop

„Animații și jocuri pe grilă" se descompune în două subsisteme: un **motor de
animații** (acest sub-proiect) și **jocuri** (sub-proiect viitor, peste motor).

Acest sub-proiect livrează motorul: un loop de randare temporizat care pictează
secvențe de cadre pe grila 8×8, un set de animații built-in, un editor de
animații custom, și integrarea cu sistemul de mapare (pornire din UI și de pe un
pad, oprire la orice apăsare cu revenire la profil).

### Decizii cheie (din brainstorming)

- **Tipuri:** set built-in (în cod) **și** animații custom (editor de cadre + persistență).
- **Control:** din UI (listă + Play/Stop) **și** de pe un pad (tip nou de acțiune `playAnimation`).
- **Oprire:** cât rulează o animație, ea controlează toată grila (maparea suspendată);
  **orice** apăsare fizică (sau Stop din UI) o oprește și repictează profilul activ.
- **Domeniu vizual:** doar grila 8×8 (64 pad-uri); butoanele de sus și scenă sunt
  stinse cât rulează animația.
- **Persistență custom:** JSON în `userData/animations/` (tiparul `ProfileManager`).

## Arhitectură

Componente noi în main process, peste arhitectura existentă.

### `AnimationPlayer` (`src/main/animation-player.js`)
- `constructor(device, sleep)` — `sleep` injectat (refolosit din macro-uri),
  testabil cu mock.
- `async play(animation, onDone)` — rulează loop-ul:
  ```
  this.stopped = false;
  do {
    for (const frame of animation.frames) {
      if (this.stopped) break;
      this._paint(frame.grid);              // 64 × device.setPad(x, y, color)
      await this.sleep(frame.durationMs);
      if (this.stopped) break;
    }
  } while (animation.loop && !this.stopped);
  if (!this.stopped && onDone) onDone();     // terminare naturală (non-loop)
  ```
  Animație cu `frames` gol/lipsă → nu pictează, fără throw.
- `stop()` — `this.stopped = true`; loop-ul iese la următoarea verificare.
- `_paint(grid)` — pentru fiecare index `i` din 0..63: `device.setPad(i % 8, Math.floor(i / 8), grid[i])`.

### `AnimationLibrary` (`src/main/animation-library.js`)
- Funcții pure care produc animații built-in cu forma `{ name, frames, loop }`:
  `wave`, `pulse`, `rowSweep`, `sparkle`, `rainbow` (nuanțe r/g — Launchpad S nu
  are albastru).
- `list()` → numele built-in (sortate); `get(name)` → animația generată sau `null`.

### `AnimationStore` (`src/main/animation-store.js`)
- Persistă animații custom ca JSON în `userData/animations/<name>.json`.
- `list()`, `load(name)`, `save(animation)`, `delete(name)`.
- Validare nume cu aceeași regulă anti-traversal ca `ProfileManager`
  (`^[\w .-]+$`, fără `.`/`..`/separatori de cale); JSON corupt sărit din `list()`
  cu avertisment.

### `MappingEngine` (extins — singura modificare la cod existent)
- Stare nouă `this.animation` (un `AnimationPlayer` activ sau `null`).
- `playAnimation(animation)`:
  - dacă `animation` lipsește sau `frames` e gol → avertisment, return (no-op);
  - dacă o animație rulează deja → `this.animation.stop()` întâi;
  - `device.reset()`; `this.animation = new AnimationPlayer(device, sleep)`;
  - `this.animation.play(animation, () => this._onAnimationDone())` (fire-and-forget).
- `_onAnimationDone()` — `this.animation = null; this.applyProfile();`.
- `stopAnimation()` — dacă rulează: `this.animation.stop(); this.animation = null; this.applyProfile();` (altfel no-op).
- `_handle(ev, method)` — la început: dacă `this.animation`, oprește animația
  (`stopAnimation()`) și `return` (apăsarea NU e rutată către handlere).

### Handler nou `playAnimation` (`src/main/actions/play-animation.js`)
- `idleColor → params.color`.
- `onPress` — rezolvă animația după nume (`params.animation`) prin
  `ctx.animations` (un resolver care caută întâi custom apoi built-in — vezi
  „coliziune nume") și cheamă `ctx.engine.playAnimation(animation)`.
- `onRelease` no-op.
- Adăugat în `ActionRegistry`; `ctx` capătă `animations` (resolver).

### IPC + main wiring
- `MappingEngine` primește un `animations` resolver (library + store) și `sleep`
  (deja în ctx). `main.js` construiește `AnimationLibrary` + `AnimationStore`.
- Canale IPC noi: `animation:list` (built-in + custom, marcate), `animation:play`
  `(name)`, `animation:stop`, `animation:save` `(animation)`, `animation:delete`
  `(name)`. Toate cu null-guard ca handler-ele existente.

## Modelul de date

**Culoare** = `{ r: 0..3, g: 0..3 }`.

**Frame:**
```json
{ "grid": [ {"r":0,"g":0}, {"r":3,"g":0}, "...64 culori, row-major (i = y*8 + x)..." ], "durationMs": 120 }
```

**Animation:**
```json
{
  "name": "Wave",
  "version": 1,
  "loop": true,
  "frames": [ { "grid": ["...64..."], "durationMs": 120 } ]
}
```

**Binding `playAnimation` în profil:**
```json
{ "type": "playAnimation", "params": { "animation": "Wave", "color": { "r": 0, "g": 3 } } }
```

- Custom pe disc; built-in generate programatic, aceeași formă.
- `version: 1` pentru migrări.
- **Coliziune nume built-in vs custom:** custom are prioritate (utilizatorul poate
  suprascrie un built-in). Resolverul caută întâi în store, apoi în library.
- Un frame cu `grid` care nu are exact 64 intrări e respins/sărit la validare cu
  avertisment; o animație fără frame-uri valide nu pornește.

## Flux de date

**Pornire (pad sau UI):**
```
playAnimation.onPress  /  IPC 'animation:play'
  → engine.playAnimation(animation)
      → (oprește animația curentă dacă există) → device.reset()
      → new AnimationPlayer(device, sleep).play(animation, onDone)  [async, fire-and-forget]
```

**Loop de randare:** vezi `AnimationPlayer.play` mai sus.

**Oprire (orice apăsare sau Stop):**
```
press fizic în timpul animației  /  IPC 'animation:stop'
  → engine.stopAnimation(): player.stop() → this.animation = null → applyProfile()
  (press-ul nu e rutat către handlere)
```

**Terminare naturală (non-loop):** `onDone` → `this.animation = null` → `applyProfile()`.

**Editare custom → persistență:**
```
UI editor → IPC 'animation:save'(animation) → AnimationStore.save → fișier JSON
```

## UI (renderer)

Secțiune nouă de animații, izolată în funcții dedicate (`renderAnimationEditor`,
`collectAnimation`) ca să nu îngroașe `renderer.js`.

**Listă + control:**
- Listă cu animațiile disponibile (built-in + custom, marcate distinct).
- `Play` (pe selecție) → `animation:play`; `Stop` → `animation:stop`. Indicator
  „rulează: <nume>".

**Editor de cadre custom** (mod separat, ca „Editare mapare"):
- Grilă 8×8 de editare: click pe o celulă ciclează culoarea din paletă
  (off → roșu → verde → amber → galben → …), desenând cadrul curent.
- Bandă de cadre: `+ Adaugă cadru` (duplică curentul sau gol), selectare,
  `Șterge cadru`, reordonare `◀ ▶`.
- Per cadru: `durationMs`. Per animație: nume, checkbox `loop`.
- `Salvează` → `animation:save`; `Șterge animația` → `animation:delete`;
  `Preview` → `animation:play`.

**Integrare mapare:** tipul `playAnimation` în dropdown-ul inspectorului —
selectezi un pad → `playAnimation` → alegi animația + culoarea de repaus.

Mirror live, modale, bara de profiluri, inspectorul existent rămân neatinse
(doar extinse aditiv).

## Tratarea erorilor

- **`frames` gol/lipsă** → `playAnimation`/`engine.playAnimation` no-op cu avertisment.
- **Frame cu `grid` ≠ 64** → sărit/respins la validare cu avertisment.
- **Animație custom JSON invalid** → sărită din `list()` cu avertisment.
- **Nume animație necunoscut** (binding către animație ștearsă) → no-op cu avertisment.
- **Device deconectat în timpul animației** → `setPad` prinde excepția existentă;
  la reconectare profilul e repictat.
- **`stop()` fără animație activă** → no-op.
- **Pornirea altei animații cât una rulează** → prima e oprită întâi.
- **Nume custom invalid la salvare** → respins cu eroare (regula anti-traversal).

## Strategie de testare

**TDD pe unități pure, cu mock-uri (niciun test nu așteaptă timpi reali; `sleep`
injectat; fără `userData` real):**

- **`AnimationLibrary`** — fiecare generator: `frames` ne-gol, fiecare `grid` cu
  exact 64 culori `{r,g}`, `durationMs` pozitiv; `list()`/`get()` corecte; `get`
  pe nume necunoscut → `null`.
- **`AnimationPlayer`** (device mock + sleep mock):
  - pictează cadrele în ordine (`setPad` per celulă per cadru);
  - `loop:false` rulează o dată și cheamă `onDone`; `loop:true` reia până la `stop()`;
  - `stop()` întrerupe (nu mai pictează după);
  - `frames` gol → nu pictează, fără throw.
- **`AnimationStore`** — save→load round-trip; `list()` sortat; JSON corupt sărit;
  nume invalid respins. (Dir temporar.)
- **`MappingEngine`** — `playAnimation` intră în mod animație; o apăsare cât rulează
  cheamă `stopAnimation` + `applyProfile` fără să ruteze acțiunea pad-ului; `onDone`
  revine la profil; pornirea unei a doua animații o oprește pe prima.
- **handler `playAnimation`** — `onPress` rezolvă animația după nume și cheamă
  `engine.playAnimation`.

**Hardware (manual):** pornește o animație built-in din UI și de pe un pad
`playAnimation`; verifică redarea, oprirea la orice apăsare + revenirea la profil;
creează o animație custom (2-3 cadre) în editor, salveaz-o, redă-o.

## Ce NU intră în acest sub-proiect (YAGNI / out of scope)

- Jocuri (Snake etc.) — sub-proiect următor, peste acest motor.
- Animații pe butoanele de sus / scenă (doar grila 8×8).
- Tranziții/blending între cadre.
- Sincronizare audio.
- Viteză globală reglabilă live (durata e per cadru).
- Control media/volum (rămas din sub-proiectul de macro-uri).

## Structură de fișiere propusă (adăugiri)

```
src/
  main/
    animation-player.js        # AnimationPlayer (loop de randare)
    animation-library.js       # built-in generators
    animation-store.js         # persistență JSON custom
    actions/
      index.js                 # + playAnimation
      play-animation.js
    mapping-engine.js          # + mod animație (animation state, stopAnimation)
    main.js                    # instanțiază library + store, IPC animație
  renderer/
    renderer.js                # listă animații + Play/Stop + editor cadre
test/
  animation-library.test.js
  animation-player.test.js
  animation-store.test.js
  actions/play-animation.test.js
  mapping-engine.test.js       # + mod animație
```
