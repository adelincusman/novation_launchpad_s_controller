# Launchpad S — Macro-uri PC (Milestone 2, sub-proiect 2)

**Dată:** 2026-06-25
**Status:** Design aprobat, gata de planificare
**Bază:** se construiește peste `ActionRegistry` + `MappingEngine` din sub-proiectul 1 (mapare + profiluri), care la rândul lor stau peste `LaunchpadDevice` (Milestone 1). Toate rămân neatinse ca structură.

## Context și scop

Sub-proiectul 1 a livrat maparea configurabilă + profiluri cu acțiuni vizuale
(`staticColor`, `toggle`, `momentary`), un macro de probă (`sendKey`) și comutare
de profil (`switchProfile`). Acest sub-proiect adaugă **macro-uri PC reale** ca
tipuri noi de acțiuni, exact în modelul prevăzut: handlere noi în `ActionRegistry`,
fără a atinge restul.

Trei tipuri noi:
- **`launch`** — deschide o aplicație, un fișier/folder sau un URL.
- **`typeText`** — tastează un șir de text predefinit.
- **`runMacro`** — rulează o secvență ordonată de pași (taste, text, întârzieri).

### Decizii cheie (din brainstorming)

- **Lansare:** Electron `shell` — `openExternal` pentru URL-uri, `openPath` pentru
  căi locale. Fără `child_process`/shell, deci fără risc de injection.
- **Secvențe:** editor vizual de pași în inspector (adaugă/șterge/reordonează);
  pași de tip `key` / `delay` / `text`.
- **Re-entrancy:** cât timp un `runMacro` rulează, pad-ul e aprins într-o culoare
  „activă", apăsările noi sunt ignorate, iar la final revine la culoarea de repaus.
- **Control media/volum:** amânat (sub-proiect viitor).

## Arhitectură

Tot codul nou stă în main process, peste `ActionRegistry`. `ctx` capătă un câmp nou
`launcher`; restul contractului de handler rămâne identic
(`{ onPress(ctx), onRelease(ctx), idleColor(params) }`,
`ctx = { setLed, params, state, executor, profiles, engine, launcher }`).

### Handlere noi (`src/main/actions/`)
- `launch.js` — `idleColor → params.color`; `onPress` apelează
  `ctx.launcher.open(params.target)` apoi `ctx.setLed(params.color)`.
- `type-text.js` — `idleColor → params.color`; `onPress` apelează
  `ctx.executor.typeText(params.text)` apoi `ctx.setLed(params.color)`.
- `run-macro.js` — `idleColor → params.color`; `onPress` async, orchestrează pașii
  cu guard de re-entrancy (vezi „Comportament runtime").

### `ActionExecutor` (extins, `src/main/action-executor.js`)
- Metodă nouă `async typeText(text)` — `await this.keyboard.type(text)` (nut.js
  acceptă un string întreg). Erorile prinse, no-op la eșec, ca `tapKey`.

### `SystemLauncher` (modul nou, `src/main/system-launcher.js`)
- `constructor(shell)` — Electron `shell` injectat (mock-uibil în teste).
- `async open(target)`:
  - dacă `target` se potrivește cu `^[a-zA-Z][a-zA-Z0-9+.-]+:` (schemă URL cu
    minim 2 caractere înainte de `:`, ex. `https:`, `mailto:`, `spotify:`) →
    `await shell.openExternal(target)`. Nota: `+` (nu `*`) e intenționat — exclude
    drive letters Windows cu o singură literă (`C:\...`), care sunt căi locale;
  - altfel → `const err = await shell.openPath(target)` (deschide fișier/folder/app
    local); dacă `err` e un string ne-gol, e logat ca avertisment.
  - Orice excepție e prinsă și logată; nu aruncă.
- Injectat în `MappingEngine` (constructor) și expus în `ctx.launcher`.

### `sleep` (helper, `src/main/sleep.js`)
- `sleep(ms)` → `new Promise((r) => setTimeout(r, ms))`. Injectat în handler-ul
  `runMacro` (sau importat) astfel încât testele să-l poată înlocui / folosi fake
  timers.

### `MappingEngine` (modificare minimă)
- Constructor primește `launcher` și îl pune în `ctx` (`_ctx`). Nimic altceva în
  logica de rutare nu se schimbă.

## Modelul de date

Trei tipuri noi de binding, în formatul existent `{ type, params }`:

**`launch`:**
```json
{ "type": "launch", "params": { "target": "C:\\Program Files\\Spotify\\Spotify.exe", "color": { "r": 0, "g": 3 } } }
```
`target` = cale locală (fișier/folder/app) SAU URL cu schemă (`https://…`,
`mailto:…`, `spotify:…`).

**`typeText`:**
```json
{ "type": "typeText", "params": { "text": "Cu stimă,\nAdelin", "color": { "r": 0, "g": 3 } } }
```

**`runMacro`:**
```json
{
  "type": "runMacro",
  "params": {
    "steps": [
      { "kind": "key",   "value": "Ctrl+C" },
      { "kind": "delay", "value": 100 },
      { "kind": "key",   "value": "Alt+Tab" },
      { "kind": "delay", "value": 50 },
      { "kind": "text",  "value": "Salut" }
    ],
    "activeColor": { "r": 3, "g": 3 },
    "color": { "r": 0, "g": 3 }
  }
}
```

**Comportament:**

| Tip | onPress | onRelease | idleColor |
|-----|---------|-----------|-----------|
| `launch` | `launcher.open(target)`, `setLed(color)` | — | `params.color` |
| `typeText` | `executor.typeText(text)`, `setLed(color)` | — | `params.color` |
| `runMacro` | dacă nu rulează: `running=true` → `setLed(activeColor)` → pași → `running=false` → `setLed(color)` | — | `params.color` |

- Pas `key`: `value` = spec tip `"Ctrl+C"` (aceeași sintaxă ca `sendKey`, via
  `executor.tapKey`). Pas `text`: `value` = șir (via `executor.typeText`). Pas
  `delay`: `value` = milisecunde (număr).
- `version` profilului rămâne `1` — tipurile sunt aditive; bindings necunoscute
  erau deja ignorate de engine, deci profilurile vechi rămân compatibile.

## Comportament runtime (`runMacro`)

`onPress(ctx)` este `async`:

```
if (ctx.state.running) return;              // ignoră reapăsările
ctx.state.running = true;
try {
  ctx.setLed(ctx.params.activeColor);
  for (const step of ctx.params.steps) {
    if (step.kind === 'key')   await ctx.executor.tapKey(step.value);
    else if (step.kind === 'text')  await ctx.executor.typeText(step.value);
    else if (step.kind === 'delay') await sleep(Math.max(0, Number(step.value) || 0));
    else console.warn(`[runMacro] unknown step kind: ${step.kind}`);  // sări, continuă
  }
} finally {
  ctx.state.running = false;                // resetat chiar și pe calea de eroare
  ctx.setLed(ctx.params.color);
}
```

- Guard-ul `state.running` (starea per-pad deja deținută de engine) previne
  suprapunerea și reapăsările cât timp macro-ul rulează.
- `finally` garantează că pad-ul nu rămâne blocat „activ" dacă un pas aruncă
  (ex. comandă LED pe device deconectat).
- Execuția e fire-and-forget din punctul de vedere al engine-ului (care nu
  await-ează handler-ele); la quit nu se așteaptă finalizarea macro-ului.

## UI (renderer / inspector)

Dropdown-ul „Tip acțiune" capătă trei opțiuni noi; fiecare cu panoul lui de
parametri (refolosind `colorSelect` existent):

- **`launch`:** câmp text `target` + selector culoare.
- **`typeText`:** `<textarea>` (multi-linie) + selector culoare.
- **`runMacro`:** editor vizual de pași —
  - listă de rânduri, fiecare cu: dropdown `kind` (`key`/`delay`/`text`), câmp
    `value` dependent de `kind` (text pentru key/text, număr pentru delay),
    butoane `↑`/`↓` (reordonare) și `✕` (șterge);
  - buton `+ Adaugă pas`;
  - două selectoare culoare: `activeColor` (cât rulează) și `color` (repaus).
  - La `Aplică`, pașii se colectează în ordinea din listă în
    `{ steps, activeColor, color }`.

Logica editorului de macro se extrage în funcții dedicate
(`renderMacroEditor(container, params)` + `collectMacroSteps(container)`) în
`renderer.js`, clar delimitate, ca să nu îngroașe restul. Restul UI (bară
profiluri, mod editare, mirror live, modale `uiPrompt`/`uiConfirm`/`uiAlert`)
rămâne neatins.

## Tratarea erorilor

- **`launch` cu țintă invalidă** → `shell.openPath` întoarce un string de eroare
  (nu aruncă); `SystemLauncher` îl loghează, fără crash. `openExternal` pe URL
  invalid → prins, avertisment.
- **`typeText` / pas `key` eșuat** (nut.js indisponibil) → prins în
  `ActionExecutor`, no-op cu avertisment.
- **Pas `delay` cu valoare invalidă** → tratat ca `0` (`Math.max(0, Number(v)||0)`).
- **Pas cu `kind` necunoscut** → sărit cu avertisment, restul macro-ului rulează.
- **`runMacro` întrerupt de deconectarea device-ului** → comenzile LED prind
  excepția existentă; `state.running` resetat în `finally`.
- **Macro lung + quit** → fire-and-forget; nu se așteaptă la închidere.

## Strategie de testare

**TDD pe unități pure, cu mock-uri (niciun test nu deschide app-uri reale, nu
tastează real, nu așteaptă timpi reali):**

- **`ActionExecutor.typeText`** — apelează `keyboard.type('text')`; prinde eroarea
  backend-ului fără să arunce.
- **`SystemLauncher.open`** — URL (`https://`, `mailto:`) → `shell.openExternal`;
  cale locală → `shell.openPath`; string de eroare returnat e logat, nu aruncat.
  (`shell` mock.)
- **handler `launch`** — `idleColor → color`; `onPress` apelează `launcher.open`
  o dată cu `target`.
- **handler `typeText`** — `onPress` apelează `executor.typeText` o dată cu `text`.
- **handler `runMacro`** — cu `executor` mock și `sleep` injectabil/fake:
  - pașii rulează în ordine: `key→tapKey`, `text→typeText`, `delay→sleep(ms)`;
  - `state.running` blochează a doua apăsare în timpul rulării;
  - `setLed(activeColor)` la start, `setLed(color)` la final, inclusiv pe calea de
    eroare (`finally`);
  - pas cu `kind` necunoscut e sărit, restul rulează.
- **`MappingEngine`** — verifică injectarea `launcher` în `ctx` (un handler stub
  primește `ctx.launcher`).

**Hardware (manual):** pad `launch` (deschide app/URL), pad `typeText` (tastează
într-un editor), pad `runMacro` (ex. Ctrl+C → delay → Alt+Tab → Ctrl+V) —
verifici efectul real + LED-ul activ cât rulează.

## Ce NU intră în acest sub-proiect (YAGNI / out of scope)

- Control media / volum (play/pause/next/prev/mute) — sub-proiect viitor.
- Macro-uri declanșate pe `release`.
- Bucle, condiții sau ramificări în secvențe.
- Înregistrare live de macro-uri.
- Animații / jocuri pe grilă — sub-proiect separat.

## Structură de fișiere propusă (adăugiri)

```
src/
  main/
    system-launcher.js         # SystemLauncher (Electron shell)
    sleep.js                   # sleep(ms) helper
    action-executor.js         # + typeText(text)
    actions/
      index.js                 # + launch, typeText, runMacro
      launch.js
      type-text.js
      run-macro.js
    mapping-engine.js          # + launcher în ctx
    main.js                    # instanțiază SystemLauncher, îl dă engine-ului
  renderer/
    renderer.js                # inspector: launch/typeText/runMacro + editor pași
test/
  action-executor.test.js      # + typeText
  system-launcher.test.js
  actions/launch.test.js
  actions/type-text.test.js
  actions/run-macro.test.js
  mapping-engine.test.js       # + launcher injection
```
