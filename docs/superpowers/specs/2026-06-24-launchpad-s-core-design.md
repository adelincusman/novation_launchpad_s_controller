# Launchpad S — Nucleu + grilă vizuală live (Milestone 1)

**Dată:** 2026-06-24
**Status:** Design aprobat, gata de planificare

## Context și scop

Construim o aplicație desktop de management și control pentru controlerul
**Novation Launchpad S**. Viziunea pe termen lung: o platformă configurabilă cu
mapare de butoane, macro-uri pentru PC, animații și jocuri pe grilă, cu control
complet asupra feedback-ului luminos.

Acest spec acoperă **doar Milestone 1: fundația** — conexiunea MIDI,
abstractizarea dispozitivului și o fereastră UI care oglindește grila live.
Straturile viitoare (mapare configurabilă, macro-uri, animații, jocuri) se vor
construi peste interfața `LaunchpadDevice` definită aici și au fiecare propriul
spec separat.

### Hardware: ce trebuie știut

- **Conexiune:** USB MIDI class-compliant (fără driver).
- **Layout fizic:** grilă 8×8 (64 pad-uri) + 8 butoane rotunde sus + 8 butoane
  scenă pe coloana dreaptă.
- **LED-uri:** NU sunt RGB complet. Doar **roșu + verde**, 3 niveluri de
  intensitate fiecare. Culori posibile: off, roșu, verde, galben/amber și
  nuanțele intermediare. Velocity-ul Note On encodează culoarea.
- **Referință protocol:** *Launchpad S Programmer's Reference Guide* (Novation).
  Valorile exacte se confirmă din acest document în timpul implementării.

### Protocol MIDI (rezumat de lucru)

Valorile se validează față de Programmer's Reference la implementare, prin teste.

- **Grilă (pad-uri):** Note On/Off pe canalul 1. Mapare uzuală
  `notă = 16 × rând + coloană`, rândul 0 sus. Coloana de scenă (butoane rotunde
  dreapta) = notele `8, 24, 40, ... 120`.
- **Rândul de sus (butoane rotunde):** mesaje Control Change, CC `104–111`.
- **Culoare (velocity):** `velocity = 16 × verde + roșu + flags`, cu
  `verde ∈ {0..3}`, `roșu ∈ {0..3}`. Flag-ul de „copy + clear" (12) pune
  valoarea în ambele buffere ca să eviți pâlpâirea — default-ul nostru.
- **Reset:** CC 0 valoare 0 pe canalul 1 — stinge toate LED-urile.

## Stack tehnic

- **Electron + Node.js.**
- **`easymidi`** pentru I/O MIDI (wrapper peste RtMidi, API pe evenimente).
- **Main process** = logica dispozitivului (native MIDI + viitor acces sistem).
- **Renderer** = UI (HTML/CSS/JS), comunică prin IPC.

## Arhitectură

### Main process

**`MidiService`**
- Deschide porturile MIDI de intrare și ieșire.
- Găsește Launchpad-ul după potrivire de nume ("Launchpad S").
- Emite evenimente la mesaje primite (`noteon`, `noteoff`, `cc`).
- Trimite mesaje brute (note on/off, cc).
- Gestionează conectare/deconectare și hot-plug (polling pe lista de porturi).
- Nu cunoaște semantica Launchpad — doar MIDI brut.

**`LaunchpadDevice`** — *interfața centrală, contractul stabil al întregii aplicații*
- Construită peste `MidiService`.
- Traduce `(x, y)` ↔ note/CC MIDI în ambele sensuri.
- API de comandă:
  - `setPad(x, y, color)` — aprinde un pad din grilă (x,y ∈ 0..7).
  - `setTop(i, color)` — buton rotund de sus (i ∈ 0..7).
  - `setScene(i, color)` — buton scenă dreapta (i ∈ 0..7).
  - `reset()` — stinge tot.
- Evenimente:
  - `press` → `{ type: 'grid'|'top'|'scene', x, y, i }`
  - `release` → idem.
- Aici stă tot know-how-ul de protocol. Restul aplicației nu vede note MIDI.

**`colors`**
- Constante de culoare (`OFF`, `RED`, `GREEN`, `AMBER`, `YELLOW`, niveluri).
- Funcție pură de encodare `(roșu, verde) → velocity` cu flag copy+clear.
- Reprezentare culoare folosită în tot codul (ex: `{ r: 0..3, g: 0..3 }`).

**IPC bridge**
- Expune comenzile (`setPad`, etc.) și retransmite evenimentele dispozitivului
  către renderer. Renderer-ul trimite doar comenzi semantice, niciodată MIDI.

### Renderer (UI)

- Fereastră care **oglindește layout-ul fizic**: grila 8×8 + rândul de sus
  (8 butoane) + coloana de scenă (8 butoane).
- **Mirror live:** pad fizic apăsat → pad-ul corespunzător de pe ecran se aprinde.
- **Control invers:** click pe un pad de pe ecran → se aprinde LED-ul fizic, cu
  culoarea aleasă dintr-o **paletă** (off / roșu / verde / amber / niveluri).
- **Indicator de stare:** conectat / deconectat / numele portului.

## Flux de date

**Apăsare fizică → ecran:**
```
Pad fizic → MidiService (noteon/cc) → LaunchpadDevice traduce în (x,y,tip)
  → emite 'press' → IPC → Renderer aprinde pad-ul pe ecran
```

**Click pe ecran → LED fizic:**
```
Click pad → IPC → LaunchpadDevice.setPad(x,y,color) → encodează velocity
  → MidiService trimite noteon → LED fizic se aprinde
```

## Tratarea erorilor

- **Dispozitiv negăsit la pornire** → pornește în „mod virtual": grila de pe
  ecran funcționează ca demo, indicator „Deconectat". Nu crapă fără hardware.
- **Hot-plug** → polling periodic pe lista de porturi; conectare/deconectare
  automată cu actualizarea stării în UI.
- **La conectare** → `reset()` pentru stare curată.
- **La închiderea aplicației** → `reset()` ca să nu rămână LED-uri aprinse.
- **Eroare scriere MIDI** (deconectat în timpul folosirii) → excepția e prinsă,
  starea devine „deconectat", fără crash.

## Strategie de testare

**TDD pe modulele pure** (valori exacte, testele prind greșeli imediat):
- Mapare `(x,y) ↔ notă/CC` în ambele sensuri — teste round-trip pentru grilă,
  rândul de sus și coloana de scenă.
- Encodare culoare `(roșu, verde) → velocity` — valori cunoscute: roșu plin,
  verde plin, amber plin, off.

**`LaunchpadDevice` cu `MidiService` fals (mock):**
- `setPad(0,0, roșu)` produce mesajul MIDI corect.
- un `noteon` primit emite `press` cu coordonatele corecte.

**Hardware (manual):**
- Smoke test: aprinde toată grila și citește apăsările pe un Launchpad real.
- Hot-plug: conectare/deconectare în timpul rulării.

## Ce NU intră în Milestone 1 (YAGNI)

- Mapare configurabilă / profiluri salvate.
- Macro-uri / control PC.
- Motor de animații / jocuri.
- Double-buffering pentru animații fluide (folosim doar flag-ul copy+clear).

Aceste straturi se construiesc ulterior peste `LaunchpadDevice`, fiecare cu spec
propriu.

## Structură de fișiere propusă

```
launchpad_s/
  package.json
  src/
    main/
      main.js              # entry Electron, lifecycle, IPC
      midi-service.js      # MidiService
      launchpad-device.js  # LaunchpadDevice
      colors.js            # encodare culoare + constante
    renderer/
      index.html
      renderer.js          # UI grilă + paletă + stare
      styles.css
    shared/
      layout.js            # mapare (x,y) ↔ notă/CC (pur, testat)
  test/
    layout.test.js
    colors.test.js
    launchpad-device.test.js
  docs/superpowers/specs/
```
