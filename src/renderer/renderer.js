const COLORS = {
  OFF: { r: 0, g: 0 }, RED: { r: 3, g: 0 }, GREEN: { r: 0, g: 3 },
  AMBER: { r: 3, g: 3 }, YELLOW: { r: 2, g: 3 },
};

// Culoare CSS pentru afisarea pe ecran a unei culori {r,g}
function cssColor({ r, g }) {
  if (r === 0 && g === 0) return '#2a2a2e';
  const red = Math.round((r / 3) * 255);
  const green = Math.round((g / 3) * 255);
  return `rgb(${red}, ${green}, 0)`;
}

let activeColor = COLORS.RED;

const app = document.getElementById('app');
const statusEl = document.getElementById('status');

// Paleta
const palette = document.createElement('div');
palette.className = 'palette';
palette.innerHTML = '<span>Culoare:</span>';
Object.entries(COLORS).forEach(([name, color]) => {
  const sw = document.createElement('div');
  sw.className = 'swatch' + (color === activeColor ? ' active' : '');
  sw.style.background = cssColor(color);
  sw.title = name;
  sw.addEventListener('click', () => {
    activeColor = color;
    document.querySelectorAll('.swatch').forEach((s) => s.classList.remove('active'));
    sw.classList.add('active');
  });
  palette.appendChild(sw);
});

// Rand de sus (8 butoane rotunde)
const topRow = document.createElement('div');
topRow.className = 'top-row';
const topButtons = [];
for (let i = 0; i < 8; i++) {
  const b = document.createElement('div');
  b.className = 'btn round';
  b.addEventListener('click', () => {
    b.style.background = cssColor(activeColor);
    window.api.setTop(i, activeColor);
  });
  topButtons.push(b);
  topRow.appendChild(b);
}

// Grila 8x8 + coloana de scena
const layout = document.createElement('div');
layout.className = 'layout';
const gridButtons = {}; // cheie "x,y"
const sceneButtons = [];
for (let y = 0; y < 8; y++) {
  const row = document.createElement('div');
  row.className = 'row';
  for (let x = 0; x < 8; x++) {
    const b = document.createElement('div');
    b.className = 'btn';
    b.addEventListener('click', () => {
      b.style.background = cssColor(activeColor);
      window.api.setPad(x, y, activeColor);
    });
    gridButtons[`${x},${y}`] = b;
    row.appendChild(b);
  }
  const scene = document.createElement('div');
  scene.className = 'btn round';
  scene.addEventListener('click', () => {
    scene.style.background = cssColor(activeColor);
    window.api.setScene(y, activeColor);
  });
  sceneButtons.push(scene);
  row.appendChild(scene);
  layout.appendChild(row);
}

app.innerHTML = '';
app.appendChild(palette);
app.appendChild(topRow);
app.appendChild(layout);

// Mirror live: evidentiaza butonul apasat fizic
function elementFor(p) {
  if (p.type === 'grid') return gridButtons[`${p.x},${p.y}`];
  if (p.type === 'scene') return sceneButtons[p.i];
  if (p.type === 'top') return topButtons[p.i];
  return null;
}
window.api.onPress((p) => { const el = elementFor(p); if (el) el.classList.add('pressed'); });
window.api.onRelease((p) => { const el = elementFor(p); if (el) el.classList.remove('pressed'); });

// Stare conexiune
function applyStatus({ connected, portName }) {
  statusEl.textContent = connected ? `Conectat: ${portName}` : 'Deconectat';
  statusEl.className = 'status ' + (connected ? 'connected' : 'disconnected');
}
window.api.onStatus(applyStatus);
window.api.getStatus().then(applyStatus);
