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

// Paleta (pastrata pentru referinta vizuala; direct-LED methods removed in Task 8)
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
  const padKey = `top:${i}`;
  b.addEventListener('click', () => {
    if (window.__isEditMode && window.__isEditMode()) {
      window.__selectPad(padKey);
      return;
    }
    // direct-LED methods (api.setTop) removed in Task 8; no-op outside edit mode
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
    const padKey = `grid:${x},${y}`;
    b.addEventListener('click', () => {
      if (window.__isEditMode && window.__isEditMode()) {
        window.__selectPad(padKey);
        return;
      }
      // direct-LED methods (api.setPad) removed in Task 8; no-op outside edit mode
    });
    gridButtons[`${x},${y}`] = b;
    row.appendChild(b);
  }
  const scene = document.createElement('div');
  scene.className = 'btn round';
  const scenePadKey = `scene:${y}`;
  scene.addEventListener('click', () => {
    if (window.__isEditMode && window.__isEditMode()) {
      window.__selectPad(scenePadKey);
      return;
    }
    // direct-LED methods (api.setScene) removed in Task 8; no-op outside edit mode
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

// ── Profile bar + edit mode + inspector ──────────────────────────────────────

let editMode = false;
let selectedKey = null;
let activeProfile = { name: '', bindings: {} };

const $ = (id) => document.getElementById(id);

async function refreshProfiles() {
  const names = await window.api.listProfiles();
  const sel = $('profile-select');
  sel.innerHTML = names.map((n) => `<option>${n}</option>`).join('');
  activeProfile = await window.api.getActiveProfile();
  sel.value = activeProfile.name;
}

$('profile-select').addEventListener('change', async (e) => {
  await window.api.activateProfile(e.target.value);
  activeProfile = await window.api.getActiveProfile();
});

$('profile-new').addEventListener('click', async () => {
  const name = prompt('Nume profil nou:');
  if (name) { await window.api.createProfile(name); await refreshProfiles(); }
});
$('profile-rename').addEventListener('click', async () => {
  const name = prompt('Nume nou:', activeProfile.name);
  if (name) { await window.api.renameProfile(activeProfile.name, name); await refreshProfiles(); }
});
$('profile-duplicate').addEventListener('click', async () => {
  const name = prompt('Nume copie:', activeProfile.name + ' copy');
  if (name) { await window.api.duplicateProfile(activeProfile.name, name); await refreshProfiles(); }
});
$('profile-delete').addEventListener('click', async () => {
  if (confirm(`Ștergi profilul ${activeProfile.name}?`)) { await window.api.deleteProfile(activeProfile.name); await refreshProfiles(); }
});

$('edit-mode').addEventListener('change', (e) => {
  editMode = e.target.checked;
  $('inspector').hidden = !editMode || !selectedKey;
});

window.api.onProfileChanged((p) => {
  activeProfile = p;
  $('profile-select').value = p.name;
});

// Inspector: render type-dependent params
const COLOR_OPTIONS = [
  ['off', { r: 0, g: 0 }], ['roșu', { r: 3, g: 0 }], ['verde', { r: 0, g: 3 }],
  ['amber', { r: 3, g: 3 }], ['galben', { r: 2, g: 3 }],
];
function colorSelect(id, value) {
  const opts = COLOR_OPTIONS.map(([label, c]) =>
    `<option value='${JSON.stringify(c)}' ${JSON.stringify(c) === JSON.stringify(value) ? 'selected' : ''}>${label}</option>`).join('');
  return `<label>${id} <select data-color='${id}'>${opts}</select></label>`;
}
function renderParams(type, params = {}) {
  const box = $('insp-params');
  if (type === 'staticColor') box.innerHTML = colorSelect('color', params.color);
  else if (type === 'toggle') box.innerHTML = colorSelect('on', params.on) + colorSelect('off', params.off);
  else if (type === 'momentary') box.innerHTML = colorSelect('active', params.active) + colorSelect('idle', params.idle);
  else if (type === 'sendKey') box.innerHTML = `<label>key <input id='p-key' value='${params.key || ''}'></label>` + colorSelect('color', params.color);
  else if (type === 'switchProfile') box.innerHTML = `<label>direction <select id='p-dir'><option ${params.direction === 'prev' ? 'selected' : ''}>prev</option><option ${params.direction !== 'prev' ? 'selected' : ''}>next</option></select></label>` + colorSelect('color', params.color);
  else box.innerHTML = '';
}
$('insp-type').addEventListener('change', (e) => renderParams(e.target.value));

function collectParams(type) {
  const colorOf = (id) => JSON.parse($('insp-params').querySelector(`[data-color='${id}']`).value);
  if (type === 'staticColor') return { color: colorOf('color') };
  if (type === 'toggle') return { on: colorOf('on'), off: colorOf('off') };
  if (type === 'momentary') return { active: colorOf('active'), idle: colorOf('idle') };
  if (type === 'sendKey') return { key: $('p-key').value, color: colorOf('color') };
  if (type === 'switchProfile') return { direction: $('p-dir').value, color: colorOf('color') };
  return {};
}

$('insp-apply').addEventListener('click', async () => {
  const type = $('insp-type').value;
  if (!type || !selectedKey) return;
  activeProfile = await window.api.setMapping(selectedKey, { type, params: collectParams(type) });
});
$('insp-clear').addEventListener('click', async () => {
  if (!selectedKey) return;
  activeProfile = await window.api.deleteMapping(selectedKey);
});

// Called by pad click handlers in edit mode with a padKey string.
function selectPad(key) {
  selectedKey = key;
  $('insp-key').textContent = key;
  $('inspector').hidden = false;
  const binding = activeProfile.bindings[key];
  $('insp-type').value = binding ? binding.type : '';
  renderParams(binding ? binding.type : '', binding ? binding.params : {});
}
window.__selectPad = selectPad;
window.__isEditMode = () => editMode;

refreshProfiles();
