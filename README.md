# Launchpad S Control

Aplicatie desktop (Electron) de management si control pentru Novation Launchpad S.

## Milestone 1 (actual)
Nucleu MIDI + grila vizuala live: conectare automata, mirror al apasarilor pe
ecran, control LED prin click, paleta de culori.

## Rulare
```bash
npm install
npm start
```

## Teste
```bash
npm test            # unit (layout, colors, MidiService, LaunchpadDevice)
node scripts/smoke-test.js   # smoke test cu hardware real
```

## Profiluri și mapare

Un **profil** este un set de binding-uri pad → acțiune, salvat ca fișier JSON în
`<userData>/profiles/` (directorul Electron `userData`, de regulă
`%APPDATA%/launchpad-s-control/profiles/` pe Windows).
La prima pornire se creează automat un profil `Default`.

### Tipuri de acțiuni

| Tip | Comportament |
|---|---|
| `staticColor` | LED aprins permanent la culoarea aleasă. |
| `toggle` | Alternează culoare on/off la fiecare apăsare. |
| `momentary` | LED aprins (culoare activă) cât tasta e ținută; stins la eliberare. |
| `sendKey` | Trimite un keystroke (ex. `F5`, `Ctrl+C`) prin nut.js și aprinde LED-ul. |
| `switchProfile` | Comută la profilul următor/anterior (`next`/`prev`). |
| `launch` | Deschide un fișier, dosar sau URL (`https://…`, `mailto:…`) prin Electron `shell`. Nu execută comenzi shell arbitrare. |
| `typeText` | Tastează un text predefinit în fereastra activă. |
| `runMacro` | Rulează o secvență de pași; LED-ul arată culoarea activă pe durata execuției și revine la culoarea de repaus la final. O nouă apăsare în timp ce macro-ul rulează este ignorată. |
| `claudeDevInstance` | Lansează (sau aduce în față) o instanță Claude Code într-un terminal, cu LED dinamic care reflectă starea instanței. Vezi secțiunea dedicată mai jos. |

### Macro-uri (`runMacro`)

Câmpul `steps` este o listă ordonată de pași; fiecare pas are exact unul din atributele:

| Atribut pas | Valoare | Efect |
|---|---|---|
| `key` | combinație de taste (ex. `Ctrl+C`, `Alt+F4`) | Apasă și eliberează combinația de taste. |
| `delay` | milisecunde (număr întreg) | Pauză înainte de pasul următor. |
| `text` | șir de caractere | Tastează șirul în fereastra activă. |

Exemplu binding JSON:
```json
{
  "action": "runMacro",
  "color": { "r": 1, "g": 3 },
  "activeColor": { "r": 3, "g": 2 },
  "steps": [
    { "key": "Ctrl+A" },
    { "delay": 100 },
    { "key": "Ctrl+C" }
  ]
}
```

Modelul de culoare este `{ r: 0–3, g: 0–3 }` (roșu + verde; Launchpad S nu are albastru).

### Editare mapare

1. Pornește aplicația (`npm start`) cu Launchpad conectat.
2. Activează modul editare cu butonul **Editare mapare**.
3. Click pe un pad din grilă — inspectorul din dreapta afișează binding-ul curent.
4. Alege tipul de acțiune și parametrii (culori, tastă, direcție).
5. Apasă **Aplică** pentru a salva; modificarea e persistată imediat pe disc.

### Comutare profil

- **Din UI:** selectează profilul din dropdown-ul din bara de sus.
- **De pe hardware:** atribuie unui pad acțiunea `switchProfile` (direction `next` sau
  `prev`) — apăsarea lui ciclează profilul activ; UI-ul reflectă schimbarea automat.

## Animații

Motorul de animații controlează întreaga grilă 8×8 a Launchpad-ului; butoanele
top/scene rămân stinse pe durata redării.

### Animații predefinite

Cinci animații incluse în aplicație:

| Nume | Descriere |
|---|---|
| `wave` | Undă de culoare care traversează grila. |
| `pulse` | Toată grila pulsează ritmic. |
| `rowSweep` | Rând activ care se deplasează de sus în jos. |
| `rainbow` | Ciclu de culori curcubeu pe întreagă grilă. |
| `sparkle` | Celule aleatorii se aprind și se sting. |

### Animații personalizate

Animațiile create de utilizator se salvează ca fișiere JSON în
`<userData>/animations/` (de ex. `%APPDATA%/launchpad-s-control/animations/` pe
Windows). Fiecare fișier respectă structura:

```json
{
  "name": "NumeAnimație",
  "version": 1,
  "loop": true,
  "frames": [
    { "grid": [/* 64 valori culoare */], "durationMs": 200 }
  ]
}
```

### Redare din UI

Panoul **Animații** din interfață listează atât animațiile predefinite, cât și
cele personalizate. Butoanele **Play** / **Stop** pornesc sau opresc animația
selectată. În timp ce o animație rulează, maparea pad-urilor este suspendată;
**orice apăsare de pad oprește animația** și repictează profilul activ.

### Acțiunea `playAnimation` (binding pe pad)

Un pad poate fi legat de o animație prin tipul de acțiune `playAnimation`:

```json
{
  "action": "playAnimation",
  "animationName": "wave",
  "color": { "r": 3, "g": 2 }
}
```

La apăsarea pad-ului animația pornește; o nouă apăsare (sau orice alt pad) o
oprește și restaurează profilul.

### Editorul de cadre

1. Deschide **Editor animații** din panoul Animații.
2. Introdu un **Nume** și bifează **Loop** dacă vrei redare continuă.
3. Adaugă cadre cu **+ Cadru**; fiecare cadru are o durată proprie (ms).
4. Click pe o celulă din grila 8×8 a cadrului ciclează culoarea celulei.
5. Reordonează sau șterge cadrele după necesitate.
6. Apasă **Salvează** — animația apare imediat în lista personalizată.
7. **Șterge** elimină animația din `userData/animations/` și din listă.

## Instanțe Claude Code (`claudeDevInstance`)

Maparea `claudeDevInstance` transformă un pad într-un buton pentru o instanță Claude Code
legată de un proiect, cu LED care reflectă în timp real starea instanței respective.

**Comportament la apăsare:**
- Dacă instanța nu rulează → deschide un terminal nou și pornește `claude` în directorul configurat.
- Dacă instanța rulează deja → aduce fereastra ei în prim-plan (focus), fără a porni una nouă.

**Codul de culori al LED-ului:**

| LED | Stare |
|---|---|
| 🟢 verde | `done` — tura s-a încheiat (Claude așteaptă un nou prompt). |
| 🟡 galben | `working` — lucrează; rămâne galben „sticky" pe toată durata, inclusiv între tool-calls. |
| 🔴 roșu | `waiting` — cere o decizie (permisiune / confirmare). |
| stins | instanța nu rulează (fereastra închisă sau încă nelansată). |

LED-ul urmărește ciclul de viață: **verde** imediat la lansare (idle), apoi
working/waiting/done din hook-uri în timpul sesiunii, și **stins** când închizi
fereastra instanței.

**Consolă clasică + titlu:** instanțele se deschid în **consola clasică Windows
(conhost)**, nu în Windows Terminal. Doar așa app-ul poate înregistra handle-ul
ferestrei (`<id>.hwnd`) și o poate aduce fiabil în prim-plan la o nouă apăsare —
sub Windows Terminal fereastra unui tab nu e accesibilă (ConPTY). Titlul ferestrei
e setat la **„Launchpad - <etichetă>"** și rămâne așa (claude nu îl mai suprascrie,
via `CLAUDE_CODE_DISABLE_TERMINAL_TITLE`). Opțiunea `terminalCmd: wt` rămâne
disponibilă, dar fără focus/stins-la-închidere garantat.

**Parametri configurabili (în inspector):**

| Parametru | Rol |
|---|---|
| `dir` (director) | Directorul de lucru în care pornește `claude`. |
| `args` (argumente claude) | Argumente adiționale pasate comenzii `claude`. |
| `label` (etichetă) | Nume afișat pentru instanță. |
| `terminalCmd` (terminal) | `auto` / `wt` (Windows Terminal) / `powershell` / `cmd`. |

**Hooks gestionate:** la pornire, aplicația instalează idempotent câteva hooks în
`~/.claude/settings.json` (`UserPromptSubmit` / `PreToolUse` / `PermissionRequest` / `Stop`).
Acestea sunt activate doar când variabila de mediu `CLAUDE_DEV_INSTANCE_ID` este setată (lucru
făcut automat de aplicație la lansarea instanței), deci **nu afectează sesiunile Claude obișnuite**.
Hooks-ul scrie starea curentă într-un fișier pe care aplicația îl monitorizează pentru a repicta LED-ul.

> Funcționalitate disponibilă doar pe **Windows**.

## Instalare ca aplicație de fundal (tray + autostart)

Aplicația poate rula în fundal cu iconiță în system tray și pornire automată
la login (per-utilizator, fără admin, Windows).

- Build release: `pwsh -File build-release.ps1` → cere nivelul de bump al versiunii
  (patch/minor/major), actualizează `package.json`, apoi produce
  `release/LaunchpadSControl.zip` (app-ul + `install.ps1` + `uninstall.ps1` + README).
  `-Bump patch|minor|major|none` sare peste prompt; `-SkipBuild` reasamblează din
  `dist/win-unpacked` existent (fără bump). Versiunea apare în titlul ferestrei
  („Launchpad S Control v<versiune>").
- Instalare/actualizare: dezarhivează zip-ul și rulează `install.ps1` (idempotent —
  păstrează configul din `%APPDATA%\launchpad-s-control`, actualizează doar binarele).
  Locație: binarele în **`%LOCALAPPDATA%\LaunchpadSControl`**, autostart prin cheia
  HKCU `Run`, scurtătură în Start Menu.
- Dezinstalare: `uninstall.ps1` (config păstrat; `-PurgeConfig` pentru ștergere).
- Tray: click = arată/ascunde fereastra; „Ieșire" din meniu = quit real;
  închiderea ferestrei o ascunde în tray.

## Arhitectura
- `src/main/midi-service.js` — porturi MIDI brute (easymidi) + hot-plug.
- `src/main/launchpad-device.js` — abstractizarea grilei (coordonate, culori, evenimente).
- `src/shared/layout.js`, `src/shared/colors.js` — mapari pure, testate.
- `src/renderer/` — UI.

## Urmatoarele milestone-uri
Mapare configurabila, macro-uri PC, animatii si jocuri — construite peste
`LaunchpadDevice`.
