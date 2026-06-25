const app = document.getElementById('app');
const statusEl = document.getElementById('status');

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

// Electron does not support the native window.prompt dialog; use in-app modals.
function uiModal(buildBody) {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    const box = document.createElement('div');
    box.className = 'modal-box';
    overlay.appendChild(box);
    const close = (val) => { document.body.removeChild(overlay); resolve(val); };
    buildBody(box, close);
    document.body.appendChild(overlay);
  });
}

function uiPrompt(message, defaultValue = '') {
  return uiModal((box, close) => {
    const msg = document.createElement('div');
    msg.className = 'modal-msg';
    msg.textContent = message;
    const input = document.createElement('input');
    input.type = 'text';
    input.value = defaultValue;
    const row = document.createElement('div');
    row.className = 'modal-buttons';
    const cancel = document.createElement('button');
    cancel.textContent = 'Anulează';
    const ok = document.createElement('button');
    ok.textContent = 'OK';
    row.append(cancel, ok);
    box.append(msg, input, row);
    input.focus();
    input.select();
    const submit = () => close(input.value.trim() || null);
    ok.addEventListener('click', submit);
    cancel.addEventListener('click', () => close(null));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') submit();
      else if (e.key === 'Escape') close(null);
    });
  });
}

function uiConfirm(message) {
  return uiModal((box, close) => {
    const msg = document.createElement('div');
    msg.className = 'modal-msg';
    msg.textContent = message;
    const row = document.createElement('div');
    row.className = 'modal-buttons';
    const no = document.createElement('button');
    no.textContent = 'Nu';
    const yes = document.createElement('button');
    yes.textContent = 'Da';
    row.append(no, yes);
    box.append(msg, row);
    yes.focus();
    yes.addEventListener('click', () => close(true));
    no.addEventListener('click', () => close(false));
  });
}

function uiAlert(message) {
  return uiModal((box, close) => {
    const msg = document.createElement('div');
    msg.className = 'modal-msg';
    msg.textContent = message;
    const row = document.createElement('div');
    row.className = 'modal-buttons';
    const ok = document.createElement('button');
    ok.textContent = 'OK';
    row.append(ok);
    box.append(msg, row);
    ok.focus();
    ok.addEventListener('click', () => close());
  });
}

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
  const name = await uiPrompt('Nume profil nou:');
  if (name) {
    const result = await window.api.createProfile(name);
    if (result && result.error) { await uiAlert(result.error); return; }
    await refreshProfiles();
  }
});
$('profile-rename').addEventListener('click', async () => {
  const name = await uiPrompt('Nume nou:', activeProfile.name);
  if (name) {
    const result = await window.api.renameProfile(activeProfile.name, name);
    if (result && result.error) { await uiAlert(result.error); return; }
    await refreshProfiles();
  }
});
$('profile-duplicate').addEventListener('click', async () => {
  const name = await uiPrompt('Nume copie:', activeProfile.name + ' copy');
  if (name) {
    const result = await window.api.duplicateProfile(activeProfile.name, name);
    if (result && result.error) { await uiAlert(result.error); return; }
    await refreshProfiles();
  }
});
$('profile-delete').addEventListener('click', async () => {
  if (await uiConfirm(`Ștergi profilul ${activeProfile.name}?`)) {
    const result = await window.api.deleteProfile(activeProfile.name);
    if (result && result.error) { await uiAlert(result.error); return; }
    await refreshProfiles();
  }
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
  else if (type === 'launch') box.innerHTML = `<label>target <input id='p-target' value='${(params.target || '').replace(/'/g, '&#39;')}'></label>` + colorSelect('color', params.color);
  else if (type === 'typeText') box.innerHTML = `<label>text <textarea id='p-text' rows='3'>${(params.text || '').replace(/</g, '&lt;')}</textarea></label>` + colorSelect('color', params.color);
  else if (type === 'runMacro') { box.innerHTML = ''; renderMacroEditor(box, params); }
  else box.innerHTML = '';
}
$('insp-type').addEventListener('change', (e) => renderParams(e.target.value));

const STEP_KINDS = ['key', 'delay', 'text'];

function macroStepRow(step = { kind: 'key', value: '' }) {
  const row = document.createElement('div');
  row.className = 'macro-step';
  const kind = document.createElement('select');
  kind.className = 'step-kind';
  kind.innerHTML = STEP_KINDS.map((k) => `<option ${k === step.kind ? 'selected' : ''}>${k}</option>`).join('');
  const value = document.createElement('input');
  value.className = 'step-value';
  value.value = step.value !== undefined ? step.value : '';
  const up = document.createElement('button'); up.textContent = '↑'; up.type = 'button';
  const down = document.createElement('button'); down.textContent = '↓'; down.type = 'button';
  const del = document.createElement('button'); del.textContent = '✕'; del.type = 'button';
  up.addEventListener('click', () => { if (row.previousElementSibling) row.parentNode.insertBefore(row, row.previousElementSibling); });
  down.addEventListener('click', () => { if (row.nextElementSibling) row.parentNode.insertBefore(row.nextElementSibling, row); });
  del.addEventListener('click', () => row.remove());
  row.append(kind, value, up, down, del);
  return row;
}

function renderMacroEditor(box, params = {}) {
  const steps = document.createElement('div');
  steps.id = 'macro-steps';
  (params.steps || []).forEach((s) => steps.appendChild(macroStepRow(s)));
  const add = document.createElement('button');
  add.textContent = '+ Adaugă pas';
  add.type = 'button';
  add.addEventListener('click', () => steps.appendChild(macroStepRow()));
  box.append(steps, add);
  const colors = document.createElement('div');
  colors.innerHTML = colorSelect('activeColor', params.activeColor) + colorSelect('color', params.color);
  box.appendChild(colors);
}

function collectMacroSteps() {
  const rows = [...document.querySelectorAll('#macro-steps .macro-step')];
  return rows.map((row) => {
    const kind = row.querySelector('.step-kind').value;
    const raw = row.querySelector('.step-value').value;
    return { kind, value: kind === 'delay' ? Number(raw) : raw };
  });
}

function collectParams(type) {
  const colorOf = (id) => JSON.parse($('insp-params').querySelector(`[data-color='${id}']`).value);
  if (type === 'staticColor') return { color: colorOf('color') };
  if (type === 'toggle') return { on: colorOf('on'), off: colorOf('off') };
  if (type === 'momentary') return { active: colorOf('active'), idle: colorOf('idle') };
  if (type === 'sendKey') return { key: $('p-key').value, color: colorOf('color') };
  if (type === 'switchProfile') return { direction: $('p-dir').value, color: colorOf('color') };
  if (type === 'launch') return { target: $('p-target').value, color: colorOf('color') };
  if (type === 'typeText') return { text: $('p-text').value, color: colorOf('color') };
  if (type === 'runMacro') return { steps: collectMacroSteps(), activeColor: colorOf('activeColor'), color: colorOf('color') };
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
