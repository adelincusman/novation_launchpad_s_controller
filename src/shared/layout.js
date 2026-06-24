function gridToNote(x, y) {
  return 16 * y + x;
}

function sceneToNote(i) {
  return 16 * i + 8;
}

function topToCC(i) {
  return 104 + i;
}

function decodeNote(note) {
  const col = note % 16;
  const row = Math.floor(note / 16);
  if (col === 8) return { type: 'scene', i: row };
  if (col >= 0 && col <= 7) return { type: 'grid', x: col, y: row };
  return null;
}

function decodeCC(controller) {
  if (controller >= 104 && controller <= 111) {
    return { type: 'top', i: controller - 104 };
  }
  return null;
}

module.exports = { gridToNote, sceneToNote, topToCC, decodeNote, decodeCC };
