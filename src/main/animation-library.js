const OFF = { r: 0, g: 0 };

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

const GENERATORS = { wave, rowSweep, pulse, rainbow, sparkle };

module.exports = {
  list: () => Object.keys(GENERATORS).sort(),
  get: (name) => (GENERATORS[name] ? GENERATORS[name]() : null),
};

// OFF is exported implicitly via blankGrid; kept as a named const for clarity.
void OFF;
