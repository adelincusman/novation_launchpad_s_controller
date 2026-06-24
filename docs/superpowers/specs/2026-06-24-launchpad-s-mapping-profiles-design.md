# Launchpad S — Mapare configurabilă + profiluri (Milestone 2, sub-proiect 1)

**Dată:** 2026-06-24
**Status:** Design aprobat, gata de planificare
**Bază:** se construiește peste `LaunchpadDevice` din Milestone 1 (contract stabil, neatins).

## Context și scop

Milestone 1 a livrat fundația: conexiune MIDI, abstractizarea `LaunchpadDevice`
și o fereastră care oglindește grila live. Milestone 2 are trei direcții
independente — **mapare configurabilă + profiluri**, **macro-uri PC** și
**animații/jocuri** — fiecare cu propriul spec.

Acest spec acoperă **primul sub-proiect: maparea configurabilă + profiluri**.
Utilizatorul asociază pad-uri/butoane cu acțiuni, salvează și comută profiluri,
totul printr-un UI în aplicație. Include un set de acțiuni vizuale plus un macro
de probă (trimitere tastă) care validează că arhitectura suportă efecte externe
pe PC. Macro-urile PC complete și animațiile/jocurile rămân sub-proiecte
ulterioare, construite peste aceleași straturi.

### Decizii cheie (din brainstorming)

- **Acțiuni:** vizuale (`staticColor`, `toggle`, `momentary`) + un macro de probă
  `sendKey` + comutare profil `switchProfile`.
- **Editare:** UI complet în aplicație (selectezi pad, alegi acțiune + parametri,
  salvezi). Fără editare manuală de fișiere.
- **Profiluri:** multiple, comutabile **din UI și de pe hardware** (acțiune
  `switchProfile` pe un buton).
- **Simulare tastă:** bibliotecă nativă `@nut-tree-fork/nut-js` + `electron-rebuild`.
- **Persistență:** fișiere JSON în `app.getPath('userData')/profiles/`.

## Arhitectură

Tot codul nou stă în main process, **peste** `LaunchpadDevice`. `LaunchpadDevice`,
`MidiService`, `colors`, `layout` rămân neatinse.

### `MappingEngine` — inima sistemului
- Se abonează la `press`/`release` de la `LaunchpadDevice`.
- La fiecare eveniment calculează cheia pad-ului, caută acțiunea mapată în
  profilul activ și o execută prin handler-ul ei.
- Deține starea de runtime per pad (ex: starea unui `toggle`).
- `applyProfile()`: la activarea unui profil, face `device.reset()` apoi cere
  fiecărui handler `idleColor` și pictează LED-urile.

### `ActionRegistry` — dicționar `type → handler`
- Fiecare handler implementează `onPress(ctx)`, `onRelease(ctx)`, `idleColor(params)`.
- `ctx = { device, params, padKey, state, executor, profiles }`.
- Tipuri livrate: `staticColor`, `toggle`, `momentary`, `sendKey`, `switchProfile`.
- Fiecare handler e un fișier mic, izolat și testabil singur. Macro-urile viitoare
  = doar handlere noi în registry, zero atingeri în rest.

### `ProfileManager` — persistență
- `list()`, `load(name)`, `save(profile)`, `setActive(name)`, `next()`, `prev()`.
- Citește/scrie JSON în `userData/profiles/<name>.json`.
- Creează profil `Default` la prima pornire dacă nu există niciunul.
- Validează la încărcare: chei și tipuri necunoscute ignorate cu avertisment.

### `ActionExecutor` — efecte pe PC
- Abstracție subțire peste `nut.js` (`tapKey`, etc.).
- Izolat ca să fie mock-uit în teste — niciun test nu atinge tastatura reală.

### IPC bridge (extins)
- Comenzi noi: `profile:list`, `profile:activate`, `profile:create`,
  `profile:rename`, `profile:duplicate`, `profile:delete`, `mapping:set`,
  `mapping:delete`.
- Evenimente noi către renderer: `profile:changed`.
- Mirror-ul live din M1 rămâne activ în paralel.

## Modelul de date

**Cheia unui pad** (string stabil):
- grilă: `"grid:x,y"` (x,y ∈ 0..7)
- buton sus: `"top:i"` (i ∈ 0..7)
- buton scenă: `"scene:i"` (i ∈ 0..7)

**Profil** — `userData/profiles/<name>.json`:
```json
{
  "name": "Default",
  "version": 1,
  "bindings": {
    "grid:0,0": { "type": "staticColor",  "params": { "color": { "r": 3, "g": 0 } } },
    "grid:1,0": { "type": "toggle",       "params": { "on": { "r": 0, "g": 3 }, "off": { "r": 0, "g": 0 } } },
    "grid:2,0": { "type": "momentary",    "params": { "active": { "r": 3, "g": 3 }, "idle": { "r": 0, "g": 0 } } },
    "top:0":    { "type": "sendKey",      "params": { "key": "F5", "color": { "r": 0, "g": 3 } } },
    "scene:7":  { "type": "switchProfile", "params": { "direction": "next", "color": { "r": 3, "g": 3 } } }
  }
}
```

**Comportamentul fiecărui tip:**

| Tip | onPress | onRelease | idleColor |
|-----|---------|-----------|-----------|
| `staticColor` | — | — | `params.color` |
| `toggle` | comută stare on/off, setează LED | — | `off` |
| `momentary` | LED → `active` | LED → `idle` | `idle` |
| `sendKey` | `executor.tapKey(params.key)`, feedback LED scurt | revine la culoarea de repaus | `params.color` |
| `switchProfile` | `ProfileManager.next/prev` → reîncarcă + repictează | — | `params.color` |

- Cheie nemapată = ignorată (LED stins la activarea profilului).
- `version` pentru migrări viitoare.
- Starea `toggle` e **runtime, nepersistată** — resetare la `off` la fiecare
  activare de profil (previzibil și simplu).

## Flux de date

**Apăsare pad mapat → efect:**
```
Pad fizic → LaunchpadDevice emite 'press' {type,x,y/i}
  → MappingEngine: padKey → caută binding în profilul activ
  → ActionRegistry[type].onPress(ctx)
      → setează LED (device) și/sau executor.tapKey / ProfileManager.next
  → starea runtime a pad-ului se actualizează
```

**Comutare profil (hardware sau UI):**
```
switchProfile.onPress  SAU  IPC 'profile:activate'
  → ProfileManager.setActive(name)
  → MappingEngine.applyProfile(): device.reset() → setează idleColor pentru fiecare binding
  → IPC 'profile:changed' → UI actualizează selectorul + oglindirea
```

**Editare în UI → persistență:**
```
UI: selectezi pad → tip+params → IPC 'mapping:set'
  → MappingEngine update in-memory + repaint pad → ProfileManager.save()
```

## UI (renderer)

Extinde fereastra din M1 (grilă + rând sus + coloană scenă rămân).

**Bara de profiluri (sus):**
- Listă/dropdown cu profilurile; selecția activează profilul.
- Butoane: `Nou`, `Redenumește`, `Duplică`, `Șterge`.
- Indicatorul de conexiune din M1 rămâne.

**Mod editare (toggle „Editare mapare"):**
- Activ: click pe un pad îl **selectează** pentru mapare (nu trimite LED direct).
- Pad selectat evidențiat; se deschide panoul inspector.

**Panou inspector (pad selectat):**
- Dropdown `Tip acțiune`: `staticColor / toggle / momentary / sendKey / switchProfile / (gol)`.
- Câmpuri de parametri dependente de tip:
  - culori → selectoare din paleta r/g existentă.
  - `sendKey` → câmp pentru tastă (ex: `F5`, `Ctrl+C`).
  - `switchProfile` → `next` / `prev` / profil anume.
- `Aplică` → `mapping:set`, repictează pad, salvează. `Șterge maparea` → elimină binding.

**Mod rulare (editare oprit):**
- Mirror live + LED-uri reflectă profilul activ; apăsările execută acțiunile.

Două stări clare (rulare vs editare) evită confuzia „LED de test" vs „configurez acțiune".

## Tratarea erorilor

- **Profil corupt/JSON invalid** → sărit cu avertisment; nu blochează pornirea.
  Dacă profilul activ e corupt → fallback pe `Default`.
- **Binding cu tip necunoscut** → ignorat, restul profilului merge.
- **`nut.js` indisponibil / eroare `tapKey`** → prinsă; `sendKey` devine no-op cu
  avertisment, fără crash.
- **Dispozitiv deconectat** (hot-plug M1) → comenzile LED prind excepția
  existentă; la reconectare `applyProfile()` repictează.
- **Tastă invalidă în `sendKey`** → validare la salvare în UI; la execuție eroarea
  e prinsă și logată.
- **`userData/profiles/` lipsă** → creat la prima pornire; profil `Default` generat.

## Strategie de testare

**TDD pe unitățile pure** (cu `LaunchpadDevice` mock + `ActionExecutor` mock):

- **Action handlers** — fiecare tip:
  - `staticColor.idleColor` întoarce culoarea corectă.
  - `toggle.onPress` comută starea și setează LED-ul corect de două ori la rând.
  - `momentary.onPress/onRelease` setează `active` apoi `idle`.
  - `sendKey.onPress` apelează `executor.tapKey('F5')` exact o dată.
  - `switchProfile.onPress` apelează `ProfileManager.next` și `applyProfile`.
- **MappingEngine** — `press` pe pad mapat rutează către handler-ul corect; pad
  nemapat = no-op; `applyProfile` pictează exact bindingurile definite.
- **ProfileManager** — save→load round-trip; listare; profil corupt sărit;
  fallback la `Default`. Pe director temporar, fără atingerea `userData` real.
- **Validare profil** — chei/tipuri invalide filtrate.
- **`ActionExecutor`** mock-uit peste tot — niciun test nu atinge tastatura reală.

**Hardware (manual):** profil cu `staticColor` + `toggle` + `sendKey` (F5 într-un
editor) + `switchProfile` pe un buton scenă; verifici LED-uri, comutarea de profil
de pe hardware și că `F5` ajunge în aplicația activă.

## Ce NU intră în acest sub-proiect (YAGNI / out of scope)

- **Macro-uri PC complete** (lansare app-uri, control media/volum, secvențe de
  taste, întârzieri) — următorul sub-proiect, peste `ActionRegistry`.
- **Animații / jocuri** — sub-proiect separat.
- **Backlog tehnic M1** — test automat hot-plug, handler macOS `activate`,
  validare argumente IPC generică, unsubscribe în preload, teste null-guard
  `LaunchpadDevice` și CC release(value=0). Rămâne pentru un sub-proiect de
  cleanup separat.
- **Persistarea stării `toggle`** între activări de profil.
- **Editor vizual avansat** (drag-drop, copy-paste bindings) — peste UI-ul minim
  de aici dacă va fi nevoie.

## Structură de fișiere propusă (adăugiri)

```
src/
  main/
    mapping-engine.js          # MappingEngine
    profile-manager.js         # ProfileManager (persistență JSON)
    action-executor.js         # wrapper nut.js
    actions/
      index.js                 # ActionRegistry
      static-color.js
      toggle.js
      momentary.js
      send-key.js
      switch-profile.js
  shared/
    pad-key.js                 # (x,y/i,tip) ↔ "grid:x,y" etc. (pur, testat)
  renderer/
    ...                        # bara profiluri + panou inspector + mod editare
test/
  actions/*.test.js
  mapping-engine.test.js
  profile-manager.test.js
  pad-key.test.js
```
