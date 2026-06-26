# Launchpad S — Instalare ca aplicație de fundal (tray + autostart) — Design

## Scop

Aplicația trebuie să poată fi „instalată ca serviciu": să pornească automat la
login și să ruleze în fundal, mereu disponibilă, cu o iconiță în system tray.
Trebuie livrat un build de release care include scripturi de instalare și
dezinstalare. Instalarea trebuie să fie idempotentă: dacă aplicația e deja
instalată, păstrează configurările și face doar actualizarea binarelor.

## Decizie de model (important)

Aceasta este o aplicație GUI Electron care trimite keystroke-uri în fereastra
activă (`typeText`/`sendKey`), aduce ferestre în prim-plan și citește MIDI. Un
serviciu Windows clasic rulează în *session 0*, headless, fără acces la
desktop-ul interactiv — keystroke-urile și focus-ul nu ar funcționa. De aceea
„serviciu" aici înseamnă **autostart la login + rulare în fundal minimizat în
system tray**, nu un serviciu Windows în session 0.

## Constrângeri globale

- Platformă: **Windows** (per-user, fără drepturi de administrator).
- Director de instalare: `%LOCALAPPDATA%\LaunchpadSControl`.
- Nume executabil: `LaunchpadSControl.exe` (derivat din `productName`); oprirea
  instanței și comanda de autostart se referă la acest nume.
- Director de configurare (userData Electron): `%APPDATA%\launchpad-s-control`
  — separat de instalare, **nu se atinge niciodată** la instalare/update.
- Autostart: cheie registry per-user `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`,
  valoare `LaunchpadSControl`, comanda pornind exe-ul cu flag `--hidden`.
- Iconiță în system tray: **cerință obligatorie**.
- Idempotență: re-rularea `install.ps1` nu strică o instalare existentă și
  păstrează configul.
- Build target: folder dezarhivat (electron-builder `dir`), NU NSIS — livrăm
  scripturile proprii de install/uninstall.

## Componente

### 1. Comportament de fundal + tray (main process)

Fișier: `src/main/main.js` (modificat).

- **Tray:** un `Tray` creat din `src/renderer/icon.ico`, tooltip
  „Launchpad S Control", meniu contextual cu:
  - **Deschide** → arată și focusează fereastra.
  - **Ieșire** → setează `app.isQuitting = true` și `app.quit()`.
  - Click stânga pe iconiță → toggle arată/ascunde fereastra.
- **Close-to-tray:** handler pe `window 'close'`: dacă `!app.isQuitting`,
  `event.preventDefault()` și `mainWindow.hide()` (rămâne în fundal). Ieșirea
  reală doar prin meniul tray.
- **Single-instance lock:** `app.requestSingleInstanceLock()`; dacă nu se
  obține, `app.quit()`. Pe `'second-instance'`, arată și focusează fereastra
  existentă.
- **Start ascuns:** dacă `process.argv` conține `--hidden`, fereastra se
  creează fără a fi arătată (`show: false` și nu se apelează `show()`);
  altfel se arată normal. (BrowserWindow se creează oricum; doar vizibilitatea
  inițială diferă.)

### 2. Helper pur testabil

Fișier: `src/shared/install-config.js` (CommonJS, nou).

Expune funcții pure folosite atât de cod cât și de teste (NU ating sistemul):

- `autostartCommand(exePath)` → string-ul comenzii pentru cheia Run, ex.
  `"<exePath>" --hidden` (cu ghilimele corecte pentru căi cu spații).
- `installPaths(env)` → `{ installRoot, configRoot }` derivate din variabilele
  de mediu (`LOCALAPPDATA`, `APPDATA`), pentru a centraliza convențiile de cale.

Acestea sunt singura logică ușor de testat unitar; restul e PowerShell/Electron.

### 3. Build / release tooling

- `electron-builder` adăugat ca devDependency.
- Configurare build (în `package.json` câmp `build` sau `electron-builder.yml`):
  - `appId`, `productName: "LaunchpadSControl"`, `win.target: dir`,
    `icon: src/renderer/icon.ico`, `directories.output: dist`.
  - Rebuild automat al dep-urilor native (`@nut-tree-fork/nut-js`, `easymidi`).
- Script `scripts/build-release.js` + npm script `release`:
  1. Rulează electron-builder (`--dir`) → `dist/win-unpacked/`.
  2. Asamblează `release/LaunchpadSControl/` cu: conținutul `win-unpacked` +
     `install.ps1` + `uninstall.ps1` + `README-release.md`.
  3. Arhivează `release/LaunchpadSControl.zip`.

### 4. Scripturi de instalare (PowerShell)

Fișiere: `installer/install.ps1`, `installer/uninstall.ps1`. Copiate în release.

**`install.ps1`** (parametri: `-InstallRoot`, `-ConfigRoot` pentru testare;
implicit derivate din `%LOCALAPPDATA%` / `%APPDATA%`):

1. Determină `Source` = folderul `win-unpacked` de lângă script (sau din bundle).
2. Oprește instanța care rulează (după numele exe-ului), dacă e pornită.
3. Dacă `InstallRoot` **există deja** → **update**: copiază/suprascrie binarele,
   NU atinge `ConfigRoot`.
   Dacă **nu** există → instalare nouă: creează `InstallRoot`, copiază binarele,
   creează scurtătură în Start Menu.
4. Setează (idempotent, overwrite) cheia autostart HKCU `Run` →
   `autostartCommand(<InstallRoot>\<exe>)`.
5. Pornește aplicația (cu `--hidden`) dacă nu rulează deja.
6. Mesaje clare „Instalat" / „Actualizat".

**`uninstall.ps1`** (parametri: `-InstallRoot`, `-ConfigRoot`, `-PurgeConfig`):

1. Oprește instanța care rulează.
2. Șterge valoarea autostart HKCU `Run`.
3. Șterge `InstallRoot` și scurtătura din Start Menu.
4. Dacă `-PurgeConfig` → șterge și `ConfigRoot`; altfel îl **păstrează**.

## Testare

- **Unit (vitest):** `src/shared/install-config.js` — `autostartCommand`
  (ghilimele/spații, flag `--hidden`) și `installPaths` (derivare din env).
- **Integrare PowerShell** (script de test rulat manual sau prin vitest care
  invocă `pwsh`):
  1. Pregătește un `win-unpacked` fals (un folder cu un fișier marker) +
     directoare temporare `InstallRoot`/`ConfigRoot`.
  2. Scrie un fișier de config fals în `ConfigRoot`.
  3. Rulează `install.ps1` o dată → verifică binarele copiate + cheia autostart
     (într-un hive de test, vezi mai jos).
  4. Rulează `install.ps1` a doua oară → verifică idempotența (fără erori,
     configul intact).
  5. Rulează `uninstall.ps1` fără `-PurgeConfig` → binarele șterse, configul
     păstrat; apoi cu `-PurgeConfig` → configul șters.

  Pentru a evita scrierea în registry-ul real în teste, scripturile acceptă un
  parametru `-RunKeyPath` (implicit `HKCU:\...\Run`) pe care testele îl
  redirecționează către o cheie de test sub `HKCU:\Software\LaunchpadSControlTest`.

## Domeniu (out of scope)

- Fără serviciu Windows real în session 0 (vezi „Decizie de model").
- Fără instalator NSIS/MSI (livrăm scripturi PowerShell).
- Fără instalare machine-wide / admin (doar per-user).
- Fără auto-update peste rețea (update = re-rulare `install.ps1` cu un build nou).
- Fără semnare de cod (out of scope pentru v1).
