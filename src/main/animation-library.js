function blankGrid() {
  return Array.from({ length: 64 }, () => ({ r: 0, g: 0 }));
}

function solidGrid(color) {
  return Array.from({ length: 64 }, () => ({ ...color }));
}

// A vertical green column sweeping left→right.
function wave() {
  const frames = [];
  for (let x = 0; x < 8; x++) {
    const grid = blankGrid();
    for (let y = 0; y < 8; y++) grid[y * 8 + x] = { r: 0, g: 3 };
    frames.push({ grid, durationMs: 90 });
  }
  return { name: 'wave', version: 1, loop: true, frames };
}

// One green row at a time, top→bottom.
function rowSweep() {
  const frames = [];
  for (let y = 0; y < 8; y++) {
    const grid = blankGrid();
    for (let x = 0; x < 8; x++) grid[y * 8 + x] = { r: 0, g: 3 };
    frames.push({ grid, durationMs: 90 });
  }
  return { name: 'rowSweep', version: 1, loop: true, frames };
}

// Whole grid pulsing green through intensities.
function pulse() {
  const levels = [1, 2, 3, 2];
  const frames = levels.map((g) => ({ grid: solidGrid({ r: 0, g }), durationMs: 120 }));
  return { name: 'pulse', version: 1, loop: true, frames };
}

// Whole grid cycling red→amber→green→amber (r/g "rainbow").
function rainbow() {
  const colors = [{ r: 3, g: 0 }, { r: 3, g: 3 }, { r: 0, g: 3 }, { r: 3, g: 3 }];
  const frames = colors.map((c) => ({ grid: solidGrid(c), durationMs: 150 }));
  return { name: 'rainbow', version: 1, loop: true, frames };
}

// A few frames of pseudo-random lit cells.
function sparkle() {
  const frames = [];
  for (let f = 0; f < 6; f++) {
    const grid = blankGrid();
    for (let n = 0; n < 10; n++) {
      const idx = (f * 13 + n * 7) % 64; // deterministic spread
      grid[idx] = (idx + f) % 2 === 0 ? { r: 3, g: 0 } : { r: 0, g: 3 };
    }
    frames.push({ grid, durationMs: 100 });
  }
  return { name: 'sparkle', version: 1, loop: true, frames };
}

// Green droplets falling down each column with a fading tail (rain on the grid).
function raindrop() {
  const offsets = [0, 6, 2, 9, 4, 1, 7, 3]; // per-column start phase (deterministic)
  const CYCLE = 11; // 8 rows + 3-cell tail; frame count == cycle => seamless loop
  const tail = [3, 2, 1]; // head bright -> tail dim
  const frames = [];
  for (let f = 0; f < CYCLE; f++) {
    const grid = blankGrid();
    for (let x = 0; x < 8; x++) {
      const head = (f + offsets[x]) % CYCLE;
      for (let t = 0; t < tail.length; t++) {
        const y = head - t;
        if (y >= 0 && y < 8) grid[y * 8 + x] = { r: 0, g: tail[t] };
      }
    }
    frames.push({ grid, durationMs: 110 });
  }
  return { name: 'raindrop', version: 1, loop: true, frames };
}

// Audio VU meter: per-column bars dancing via phase-shifted sine, coloured
// green (low) -> amber (mid) -> red (peak) from the bottom up.
function vumeter() {
  const FRAMES = 18;
  const frames = [];
  for (let f = 0; f < FRAMES; f++) {
    const grid = blankGrid();
    const phase = (f / FRAMES) * Math.PI * 2; // full cycle => seamless loop
    for (let x = 0; x < 8; x++) {
      const raw = 4 + 3.4 * Math.sin(phase + x * 0.7);
      const height = Math.max(1, Math.min(8, Math.round(raw)));
      for (let level = 0; level < height; level++) {
        const y = 7 - level; // fill from the bottom row up
        let color;
        if (level <= 3) color = { r: 0, g: 3 };      // green — low
        else if (level <= 5) color = { r: 3, g: 3 }; // amber — mid
        else color = { r: 3, g: 0 };                 // red — peak
        grid[y * 8 + x] = color;
      }
    }
    frames.push({ grid, durationMs: 90 });
  }
  return { name: 'vumeter', version: 1, loop: true, frames };
}

const GENERATORS = { wave, rowSweep, pulse, rainbow, sparkle, raindrop, vumeter };

module.exports = {
  list: () => Object.keys(GENERATORS).sort(),
  get: (name) => (GENERATORS[name] ? GENERATORS[name]() : null),
};
