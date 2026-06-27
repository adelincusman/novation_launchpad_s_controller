# Launchpad S — Ciclul de viață al instanței claude pe pad — Design

## Scop

LED-ul pad-ului `claudeDevInstance` trebuie să reflecte ciclul de viață al
instanței, nu doar evenimentele de hook:

1. **Verde la pornire:** când lansezi o instanță, pad-ul devine imediat verde
   (idle / „not doing something"), suprascriind orice stare veche rămasă pe disc.
   Azi pad-ul arată ultima stare scrisă (adesea `working` galben dacă sesiunea
   precedentă s-a închis în timpul unei ture) → bug „pornește galben".
2. **Stins la închidere:** când închizi fereastra instanței, pad-ul se stinge.
   Azi niciun hook nu se declanșează la închidere → pad-ul păstrează ultima
   stare (limitarea v1 „fără detecție de moarte").

În timpul sesiunii, stările working/waiting/done rămân conduse de hook-uri
(neschimbat).

## Cauza rădăcină (din investigația systematic-debugging)

Starea pad-ului e condusă exclusiv de fișierele `.state` scrise de hook-uri și
citite de `MappingEngine` (`monitor.readNow` la applyProfile, `monitor 'change'`
în timpul sesiunii). Nu există semnal de ciclu de viață: lansarea nu resetează
starea, iar închiderea ferestrei nu produce niciun eveniment.

## Decizie de mecanism

App-ul **urmărește procesul** fiecărei instanțe (ales față de polling-după-titlu,
nefiabil sub Windows Terminal, și față de hook de ieșire PowerShell, care ratează
închiderea cu X). Tracking-ul e event-driven și fiabil.

Pe Windows, un `spawn('powershell', { detached:true })` direct iese imediat
(DETACHED_PROCESS = fără consolă). Soluția care creează o fereastră vizibilă
persistentă ȘI urmăribilă: **`cmd /c start /wait "" <terminal> … claude`** —
procesul tracker (cmd) trăiește exact cât fereastra; la închidere `start /wait`
revine, cmd iese, iar Node primește evenimentul `exit`.

## Componente

### `InstanceManager` (EventEmitter) — `src/main/claude/instance-manager.js`

Constructor: `(stateDir, deps)` unde `deps = { spawn, fs }` injectate (testabil
cu un `spawn` fals ce întoarce un child fake EventEmitter).

- `_procs: Map<id, child>` — instanțele urmărite.
- `buildLaunchCommand({ id, dir, args, label, terminalCmd })` → string
  `start /wait "" …` pentru terminalul ales (auto/powershell/cmd/wt), cu env
  (`CLAUDE_DEV_INSTANCE_ID`, `CLAUDE_DEV_STATE_DIR`), titlu, `cd`, `claude`.
- `buildFocusCommand(id)` → string pentru aducerea ferestrei în prim-plan
  (best-effort după titlu, `SetForegroundWindow`), rulat ascuns.
- `isRunning(id)` → `true` dacă `_procs` are un child viu pentru `id`.
- `open(padKeyOrId, params)`:
  - `id = instanceId(padKey)`; respinge id gol/nesigur.
  - dacă `isRunning(id)` → `spawn(buildFocusCommand(id))` (ascuns), fără relansare.
  - altfel → **launch**:
    1. scrie `done` în `<stateDir>/<id>.state` (verde) și `emit('state', { id, state: 'done' })`.
    2. `child = spawn(buildLaunchCommand(...))` urmărit; `_procs.set(id, child)`.
    3. `child.on('exit', …)` → `_procs.delete(id)`, șterge fișierul `.state`,
       `emit('state', { id, state: 'off' })`.
- `dispose()` (opțional, la quit) — detașează listenerii.

Spawn-ul de tracking: `{ shell: true, detached: true, stdio: 'ignore', windowsHide: true }`
+ păstrează handle-ul și atașează `exit`, apoi `unref()` (app-ul poate ieși;
`exit` se livrează cât timp app-ul rulează). `windowsHide` ascunde doar cmd-ul
tracker — `start` creează fereastra vizibilă a claude.

### `MappingEngine` — `src/main/mapping-engine.js`

- Expune public `setInstanceState(id, state)` (mută logica din `_onInstanceState`):
  mapează `id → padKey` prin `instancePads` și pictează `stateColor(state)`.
  `stateColor('off')` = `{ r:0, g:0 }` = stins; `stateColor('done')` = verde.
- Wiring-ul existent `monitor 'change'` apelează `setInstanceState`.
- La `applyProfile`, un pad `claudeDevInstance` se pictează după **starea reală
  de rulare**: dacă `instances.isRunning(id)` → `stateColor(monitor.readNow(id))`;
  altfel **off**. Astfel, la pornirea app-ului (nimic urmărit) pad-urile claude
  sunt stinse, nu colorate de un fișier `.state` vechi; iar la comutarea de profil
  cu o instanță vie, pad-ul își reia starea curentă.

### `main.js`

- Construiește `new InstanceManager(stateDir, { spawn, fs })`.
- `instances.on('state', (e) => { engine.setInstanceState(e.id, e.state); send('instance:state', e); })`.
- Handler-ul `claudeDevInstance` rămâne: `onPress: (ctx) => ctx.instances.open(ctx.padKey, ctx.params)`.
- Se elimină `src/main/claude/open-instance.ps1` (decizia focus/launch revine în app).

## Flux de stare

| Moment | Sursă | Stare | LED |
|---|---|---|---|
| Lansare | manager | `done` | 🟢 verde |
| Prompt trimis / tool | hook → monitor | `working` | 🟡 galben |
| Cere decizie | hook → monitor | `waiting` | 🔴 roșu |
| Tură încheiată | hook → monitor | `done` | 🟢 verde |
| Fereastră închisă | manager (exit) | `off` | stins |

## Testare

- **Unit (vitest, spawn+fs false):**
  - `open` lansează când nu e urmărit: spawnează comanda de launch, scrie
    `done` în state, emite `{id, 'done'}`.
  - `open` focusează când e urmărit (child viu): spawnează focus, fără a 2-a lansare.
  - `child.emit('exit')` → `_procs` curățat, fișier state șters, emite `{id, 'off'}`.
  - `buildLaunchCommand` conține `start /wait`, env, titlu, `claude`, per terminal.
  - `isRunning` reflectă prezența unui child viu.
- **Engine:** `setInstanceState(id, state)` pictează `stateColor(state)` pe pad-ul mapat.
- **Manual (hardware/UI):** lansează → verde; lucrează → galben; închide fereastra
  → stins; reapasă → relansează → verde.

## Domeniu (out of scope)

- Focus-ul rămâne best-effort după titlul ferestrei (limitare sub Windows
  Terminal — tab-uri în aceeași fereastră); fiabilitatea `isRunning` nu depinde
  de titlu, ci de handle-ul procesului.
- Fără persistarea instanțelor între reporniri ale app-ului (la repornire,
  `_procs` e gol → prima apăsare relansează; fișierul `.state` vechi e curățat la
  următoarea lansare).
