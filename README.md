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

## Arhitectura
- `src/main/midi-service.js` — porturi MIDI brute (easymidi) + hot-plug.
- `src/main/launchpad-device.js` — abstractizarea grilei (coordonate, culori, evenimente).
- `src/shared/layout.js`, `src/shared/colors.js` — mapari pure, testate.
- `src/renderer/` — UI.

## Urmatoarele milestone-uri
Mapare configurabila, macro-uri PC, animatii si jocuri — construite peste
`LaunchpadDevice`.
