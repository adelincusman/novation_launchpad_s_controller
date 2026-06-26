# Launchpad S — Badge pe pad-urile cu mapare — Design

## Scop

Pad-urile care au o mapare în profilul activ nu au în prezent niciun indicator
vizual: se aprind doar prin oglindirea LED-ului real, deci o mapare care se
aprinde abia la apăsare (ex. `sendKey`) arată „goală" în repaus. Acest feature
adaugă pe fiecare pad mapat un badge mic — o literă/iconiță în colțul
dreapta-sus — care arată că pad-ul e configurat și ce tip de acțiune are.

## Comportament

- Badge-ul apare pe **orice** pad cu mapare în profilul activ.
- **Mereu vizibil** — atât în modul normal, cât și în „Editare mapare".
- Se actualizează automat la:
  1. Încărcarea inițială a profilului.
  2. Schimbarea profilului (din dropdown sau eveniment `onProfileChanged`).
  3. Aplicarea unei mapări (`insp-apply`).
  4. Ștergerea unei mapări (`insp-clear`).
- Badge-ul stă în colțul dreapta-sus, semi-transparent, fără să acopere LED-ul
  și fără să se confunde cu culorile de stare (🔴 / 🟡 / 🟢).

## Glife per tip

| Tip acțiune | Badge |
|---|---|
| `staticColor` | `■` |
| `toggle` | `⇄` |
| `momentary` | `↧` |
| `sendKey` | `K` |
| `switchProfile` | `P` |
| `launch` | `L` |
| `typeText` | `T` |
| `runMacro` | `M` |
| `playAnimation` | `A` |
| `claudeDevInstance` | `C` |
| (tip necunoscut) | `●` (fallback) |

## Componente

### `badgeGlyph(type)` — funcție pură (`src/shared/`)

- Intrare: string `type`.
- Ieșire: glifa corespunzătoare din tabel; pentru tip necunoscut/gol → fallback `●`.
- Fără dependențe de DOM → testabilă unitar.

### Renderer (`src/renderer/renderer.js`)

- `elementForKey(padKey)` — parsează cheile `top:i` / `grid:x,y` / `scene:i`
  și întoarce elementul DOM corespunzător (refolosește mapările existente
  `topButtons` / `gridButtons` / `sceneButtons`).
- `repaintBadges()` — șterge badge-urile existente (`.pad-badge`) de pe toate
  pad-urile, apoi pentru fiecare cheie din `activeProfile.bindings` adaugă un
  `<span class="pad-badge">` cu `badgeGlyph(binding.type)` pe elementul aferent.
- Apelat din cele 4 momente de actualizare de mai sus.

### CSS (`src/renderer/styles.css`)

- `.btn { position: relative; }` (dacă nu e deja) — ancoră pentru badge.
- `.pad-badge` — poziționat absolut colț dreapta-sus, ~9px, font monospace,
  fundal semi-transparent, `pointer-events: none` (să nu fure click-urile de selecție).

## Testare

- Unit pe `badgeGlyph`: fiecare tip din tabel întoarce glifa corectă; tip
  necunoscut și string gol întorc fallback-ul `●`.
- Verificare manuală în app: mapează pad-uri de tipuri diferite, confirmă că
  badge-urile apar/dispar la aplicare/ștergere și la schimbarea profilului.

## Domeniu (out of scope)

- Nu se atinge logica MIDI / main / IPC — feature pur de renderer + shared helper.
- Fără configurare per-utilizator a glifelor (YAGNI).
