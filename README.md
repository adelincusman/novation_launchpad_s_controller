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

## Arhitectura
- `src/main/midi-service.js` — porturi MIDI brute (easymidi) + hot-plug.
- `src/main/launchpad-device.js` — abstractizarea grilei (coordonate, culori, evenimente).
- `src/shared/layout.js`, `src/shared/colors.js` — mapari pure, testate.
- `src/renderer/` — UI.

## Urmatoarele milestone-uri
Mapare configurabila, macro-uri PC, animatii si jocuri — construite peste
`LaunchpadDevice`.
