# Launchpad S — Mapare „claude-dev-instance" (Milestone 3, sub-proiect 1)

**Dată:** 2026-06-25
**Status:** Design aprobat, gata de planificare
**Bază:** se construiește peste `ActionRegistry` + `MappingEngine` + `LaunchpadDevice` existente. O singură extensie la `MappingEngine` (culoare dinamică din starea instanței); restul e aditiv.

## Context și scop

Un nou tip de mapare: un pad reprezintă o **instanță Claude Code** care rulează
într-o fereastră de terminal proprie. Pad-ul își schimbă culoarea în funcție de
starea instanței, iar apăsarea pornește instanța sau o aduce în față.

- **verde** — instanța a terminat turul și nu așteaptă decizie (gata/idle)
- **galben** — lucrează (rulează tool-uri)
- **roșu** — așteaptă o decizie (cere permisiune/aprobare)
- **stins** — nepornită / oprită
- **apăsare** — dacă nu rulează, o lansează; dacă rulează, aduce fereastra în
  față (activă + topmost)

### Decizii cheie (din brainstorming)

- **Lansare:** app-ul lansează instanța; parametri configurabili per pad —
  director, argumente `claude`, etichetă, comandă terminal.
- **Detectarea stării:** prin **Claude Code hooks** (mecanism oficial). Galben
  **sticky**: `UserPromptSubmit` → working (marchează începutul lucrului) și
  `PreToolUse` → working (reîntărește); `PermissionRequest` → waiting; `Stop` →
  done. Astfel pad-ul rămâne galben de la prompt până la `Stop`/`PermissionRequest`,
  fără să clipească pe „done" între tool-uri. Hook-urile scriu starea în fișiere
  per-instanță; app-ul monitorizează (`fs.watch`).
- **Instalare hooks:** app-ul le instalează automat (o dată, idempotent) în
  `~/.claude/settings.json`, condiționate de `CLAUDE_DEV_INSTANCE_ID` (sesiunile
  `claude` normale rămân neafectate).
- **Focus fereastră:** PowerShell `SetForegroundWindow` după titlul unic (fără
  dependență nouă).
- **Platformă:** doar Windows în acest sub-proiect.

### Mecanismul confirmat (cercetare Claude Code)

Hook-urile primesc JSON pe stdin (`session_id`, `cwd`, `hook_event_name`, …) și
rulează în contextul procesului `claude` — deci moștenesc env-ul cu care a fost
lansat. Hook-urile NU se pot seta prin env/CLI, doar din `settings.json`;
hook-urile de proiect și de utilizator se cumulează (merge). `PermissionRequest`
e semnalul curat și specific pentru „așteaptă decizie" (distinct de notificări
generice).

## Arhitectură

Tot codul nou stă în main process, sub `src/main/claude/`. Un tip nou de acțiune
+ patru componente izolate + o extensie minimă la `MappingEngine`.

### `ClaudeHooksInstaller` (`src/main/claude/hooks-installer.js`)
- `ensure(settingsPath, writerCmd)` — citește `~/.claude/settings.json`, adaugă
  idempotent hook-urile `PreToolUse`/`PermissionRequest`/`Stop`, scrie înapoi.
- Hook-ul rulează scriptul writer livrat de app care, **doar dacă**
  `CLAUDE_DEV_INSTANCE_ID` e setat, scrie cuvântul de stare în
  `<userData>/claude-instances/<id>.state`; altfel iese fără efect.
- Blocul e marcat (`_launchpadManaged: true`) ca să nu se dupliceze și să poată
  fi re-instalat/curățat. Păstrează hook-urile existente ale utilizatorului.
- JSON invalid / fișier lipsă: gestionat fără a corupe; dacă nu poate scrie,
  app-ul pornește oricum (fără raportare de stare) cu avertisment.

### `ClaudeInstanceManager` (`src/main/claude/instance-manager.js`)
- `launch(id, { dir, args, label, terminalCmd })` — deschide o fereastră de
  terminal cu titlu unic (`Launchpad · <label> · <id>`), `cwd = dir`, env
  `CLAUDE_DEV_INSTANCE_ID = id`, rulând `claude <args>`. Reține procesul/PID.
- `focus(id)` — aduce fereastra în față + topmost (PowerShell
  `SetForegroundWindow`/`ShowWindow` după titlul unic).
- `isRunning(id)`, poll periodic care detectează procese moarte → emite `off`.
- Shell runner injectat (un `run(cmd)`), deci testabil fără a lansa terminale.
- `id` sanitizat strict (`^[\w-]+$`) înainte de orice folosire.

### `InstanceStateMonitor` (`src/main/claude/state-monitor.js`)
- `start(dir)` — `fs.watch`; la schimbarea unui `<id>.state` citește cuvântul și
  emite `change` cu `{ id, state }` (`working`/`waiting`/`done`).
- Cuvânt necunoscut → avertisment, fără emisie (nu crapă).
- `stateColor(state)` — mapare pură către `{ r, g }`.

### Handler `claudeDevInstance` (`src/main/actions/claude-dev-instance.js`)
- `onPress(ctx)` — dacă `!ctx.instances.isRunning(id)` → `ctx.instances.launch(id, ctx.params)`;
  altfel → `ctx.instances.focus(id)`. (`id` derivat din `ctx` — vezi „Identificator".)
- `idleColor → off`. `onRelease` no-op.
- Adăugat în `ActionRegistry`; `ctx` capătă `instances` (managerul) și `padKey`.

### `MappingEngine` (extensie minimă)
- Constructor primește `instances` (manager) + `monitor`; expuse în `ctx`.
- `applyProfile`: pentru fiecare binding `claudeDevInstance`, înregistrează
  `padKey ↔ id` și pictează culoarea stării curente (sau `off`).
- La `monitor.change({ id, state })` și la `instances` „off": `setLed(padKey, stateColor(state))`
  — singurul mecanism prin care un LED se schimbă în afara apăsărilor.
- `_handle` are nevoie de `padKey` în `ctx` (deja disponibil intern) pentru a
  deriva `id`.

`LaunchpadDevice`, `ProfileManager`, restul handler-elor — neatinse. Board-ul UI
reflectă automat culorile de stare prin mirror-ul LED existent.

## Modelul de date

**Binding `claudeDevInstance`:**
```json
{
  "type": "claudeDevInstance",
  "params": {
    "dir": "D:\\DEVELOPMENT\\proiectul-meu",
    "args": "--model opus",
    "label": "API",
    "terminalCmd": "wt"
  }
}
```
- `dir` (obligatoriu), `args` (string către `claude`), `label` (titlu/organizare),
  `terminalCmd` (`wt`/`powershell`/`cmd`; gol → auto: Windows Terminal cu fallback
  PowerShell). Fără `color` — culoarea e dinamică.

**Identificator instanță (`id`):** derivat din cheia pad-ului, sanitizat:
`grid:2,3` → `grid-2-3`. Unic per pad. Folosit ca `CLAUDE_DEV_INSTANCE_ID`, nume
fișier de stare și în titlul ferestrei.

**Mapare stare → culoare:**

| Stare | Sursă (hook) | Culoare |
|-------|--------------|---------|
| `working` (sticky) | `UserPromptSubmit` + `PreToolUse` | amber `{ r:3, g:3 }` |
| `waiting` | `PermissionRequest` | roșu `{ r:3, g:0 }` |
| `done` | `Stop` | verde `{ r:0, g:3 }` |
| `off` (nepornit/oprit) | — | stins `{ r:0, g:0 }` |

**Fișier de stare:** `<userData>/claude-instances/<id>.state` — un singur cuvânt.
Scris de hook. La oprirea procesului, managerul decide `off` indiferent de fișier.

**Hook-uri în `~/.claude/settings.json`** (bloc `_launchpadManaged`):
```jsonc
"UserPromptSubmit":  [{ "hooks": [{ "type": "command", "command": "<writer> working" }] }],
"PreToolUse":        [{ "hooks": [{ "type": "command", "command": "<writer> working" }] }],
"PermissionRequest": [{ "hooks": [{ "type": "command", "command": "<writer> waiting" }] }],
"Stop":              [{ "hooks": [{ "type": "command", "command": "<writer> done" }] }]
```
`<writer>` = script livrat de app (cale fixă) care scrie cuvântul de stare în
fișierul instanței doar dacă `CLAUDE_DEV_INSTANCE_ID` e setat.

`version` profil rămâne `1` (aditiv).

## Flux de date și lifecycle

**Pornire app:**
```
app ready → ClaudeHooksInstaller.ensure()  (idempotent)
          → InstanceStateMonitor.start(<userData>/claude-instances)
          → MappingEngine primește manager + monitor
```

**Apăsare pad:**
```
press → handler.onPress
  !isRunning(id):  manager.launch(id, params)
                   → terminal: titlu unic, cwd=dir, env CLAUDE_DEV_INSTANCE_ID=id, `claude <args>`
  altfel:          manager.focus(id) → fereastra activă + topmost
```

**Raportare stare:**
```
User trimite prompt → hook UserPromptSubmit → "working" (galbenul devine sticky)
Claude rulează tool → hook PreToolUse → "working" (reîntărit)
Claude cere permisiune → hook PermissionRequest → "waiting"
Claude termină turul → hook Stop → "done"
   ↓ fs.watch
InstanceStateMonitor emite { id, state }
   → MappingEngine: setLed(padKey, stateColor(state))
   → LED fizic + mirror UI devin galben/roșu/verde
```

**Oprire (fereastra închisă):** poll proces → mort → `off` → pad stins.

**`applyProfile` / comutare profil:** reînregistrează `padKey↔id` și pictează
culoarea stării curente (sau `off`); instanțele continuă în fundal.

## UI (renderer / inspector)

Tipul `claudeDevInstance` în dropdown-ul „Tip acțiune", cu panou dedicat:
- `Director` (text, obligatoriu — validat la `Aplică`), `Argumente claude` (text),
  `Etichetă` (text), `Terminal` (dropdown: Auto / wt / PowerShell / cmd). Fără
  selector de culoare.
- **Indiciu de stare live:** un rând „Stare: ●" arătând starea instanței mapate
  pe pad-ul selectat, actualizat prin eveniment IPC nou `instance:state`.
- **Legendă** cod culori: 🟢 gata · 🟡 lucrează · 🔴 așteaptă decizie.

Logica se adaugă în `renderParams`/`collectParams` existente + un abonament la
`instance:state`. Board-ul (mirror LED) reflectă culorile automat, fără cod nou
pentru board.

## Tratarea erorilor

- `~/.claude/settings.json` lipsă/invalid → installer creează/raportează fără
  corupere; eșec de scriere → app pornește fără raportare + avertisment.
- `claude`/terminal negăsit → `launch` prinde eroarea; pad stins + mesaj.
- `dir` inexistent → validat la `Aplică` și la `launch`.
- Fereastra închisă manual → poll → `off`.
- `.state` corupt/cuvânt necunoscut → ignorat cu avertisment.
- Comutare profil cu instanțe active → reatașare mapare, instanțele rulează în
  fundal.

## Securitate

- `id` sanitizat (`^[\w-]+$`) înainte de nume fișier / env / titlu — fără traversal.
- `dir`/`args` = input local al utilizatorului (ca macro-urile `launch`); lansare
  cu `spawn` + argumente unde e posibil; `args` documentat ca input de încredere.
- Writer-ul e script livrat de app (cale fixă), nu cod din profil.
- Installer idempotent + marcat → reversibil, fără duplicate, păstrează hook-urile
  existente ale utilizatorului.

## Strategie de testare

**TDD pe unități pure, cu mock-uri — niciun test nu lansează terminale reale, nu
scrie în `~/.claude` real, nu folosește `userData` real:**

- **`stateColor`** — working→amber, waiting→roșu, done→verde, off/necunoscut→stins.
- **`ClaudeHooksInstaller`** (settings temporar) — adaugă cele 4 hook-uri
  (UserPromptSubmit/PreToolUse/PermissionRequest/Stop); idempotent (2× → un bloc);
  păstrează hook-urile existente; JSON invalid gestionat.
- **`InstanceStateMonitor`** (dir temporar) — scrierea `.state` emite `{id,state}`;
  cuvânt necunoscut nu emite; ștergere → `off`.
- **`ClaudeInstanceManager`** (shell runner mock) — `launch` construiește comanda
  corectă (titlu, env id, cwd, `claude args`, terminal ales); `focus` apelează
  comanda corectă cu titlul; `isRunning` reflectă mock-ul; `id` invalid respins.
- **handler `claudeDevInstance`** — lansează când oprită, focus când rulează;
  `idleColor`→off.
- **`MappingEngine`** — `monitor.change` repictează pad-ul corect; `applyProfile`
  înregistrează `padKey↔id`.

**Hardware (manual):** 2 pad-uri → 2 proiecte; apasă → terminale cu claude;
galben la lucru, roșu la decizie, verde la final; apasă din nou → fereastra în față.

## Ce NU intră în acest sub-proiect (YAGNI / out of scope)

- macOS / Linux (doar Windows; focus prin PowerShell).
- Oprirea instanței de la pad (doar pornire/focus).
- Istoric de stări, layout/tiling automat al ferestrelor, mai multe instanțe per pad.
- Dezinstalarea hook-urilor din UI (se pot șterge manual; blocul e marcat).

## Structură de fișiere propusă (adăugiri)

```
src/main/claude/
  hooks-installer.js     # instalează hook-urile în ~/.claude/settings.json
  instance-manager.js    # launch / focus / isRunning (shell runner injectat)
  state-monitor.js       # fs.watch + stateColor
  state-writer.js        # scriptul writer rulat de hook (scrie <id>.state din env)
src/main/actions/
  index.js               # + claudeDevInstance
  claude-dev-instance.js
src/main/mapping-engine.js  # + instances/monitor în ctx, repaint pe schimbare stare
src/main/main.js            # instanțiază installer/manager/monitor, IPC instance:state
src/renderer/renderer.js    # inspector claudeDevInstance + legendă + stare live
test/claude/
  hooks-installer.test.js
  state-monitor.test.js
  instance-manager.test.js
  state-color.test.js
test/actions/claude-dev-instance.test.js
test/mapping-engine.test.js  # + repaint pe stare
```
