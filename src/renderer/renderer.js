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
// Resolve a padKey string ("top:i" / "grid:x,y" / "scene:i") to its DOM element.
function elementForKey(key) {
  const colon = key.indexOf(':');
  const type = key.slice(0, colon);
  const rest = key.slice(colon + 1);
  if (type === 'grid') { const [x, y] = rest.split(','); return gridButtons[`${x},${y}`]; }
  if (type === 'scene') return sceneButtons[Number(rest)];
  if (type === 'top') return topButtons[Number(rest)];
  return null;
}

// Paint a small per-type glyph badge on every pad that has a mapping.
function repaintBadges() {
  document.querySelectorAll('.pad-badge').forEach((b) => b.remove());
  const bindings = (activeProfile && activeProfile.bindings) || {};
  Object.keys(bindings).forEach((key) => {
    const el = elementForKey(key);
    if (!el) return;
    const badge = document.createElement('span');
    badge.className = 'pad-badge';
    badge.textContent = window.api.badgeGlyph(bindings[key].type);
    el.appendChild(badge);
  });
}

// Show the app version in the window title.
window.api.getAppVersion().then((v) => { document.title = `Launchpad S Control v${v}`; });

window.api.onPress((p) => { const el = elementFor(p); if (el) el.classList.add('pressed'); });
window.api.onRelease((p) => { const el = elementFor(p); if (el) el.classList.remove('pressed'); });

// LED mirror: reflect every LED the hardware receives onto the on-screen board.
const allPads = () => [...topButtons, ...Object.values(gridButtons), ...sceneButtons];
function ledCss(color) {
  if (!color || (color.r === 0 && color.g === 0)) return null; // off -> default pad
  return `rgb(${color.r * 85}, ${color.g * 85}, 0)`; // r/g 0..3 -> 0..255
}
function paintPad(el, color) {
  const css = ledCss(color);
  if (css) { el.style.background = css; el.classList.add('lit'); }
  else { el.style.background = ''; el.classList.remove('lit'); }
}
window.api.onLed((e) => {
  if (e.type === 'reset') { allPads().forEach((el) => paintPad(el, null)); return; }
  const el = elementFor(e);
  if (el) paintPad(el, e.color);
});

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
  repaintBadges();
  sel.value = activeProfile.name;
}

$('profile-select').addEventListener('change', async (e) => {
  await window.api.activateProfile(e.target.value);
  activeProfile = await window.api.getActiveProfile();
  repaintBadges();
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
  repaintBadges();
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
  else if (type === 'playAnimation') box.innerHTML = `<label>animație <input id='p-animation' value='${(params.animation || '').replace(/'/g, '&#39;')}'></label>` + colorSelect('color', params.color);
  else if (type === 'claudeDevInstance') box.innerHTML =
    `<label>director <input id='p-dir' value='${(params.dir || '').replace(/'/g, '&#39;')}'></label>` +
    `<label>argumente claude <input id='p-args' value='${(params.args || '').replace(/'/g, '&#39;')}'></label>` +
    `<label>etichetă <input id='p-label' value='${(params.label || '').replace(/'/g, '&#39;')}'></label>` +
    `<label>terminal <select id='p-term'>` +
      `<option value=''>auto</option><option ${params.terminalCmd === 'wt' ? 'selected' : ''}>wt</option>` +
      `<option ${params.terminalCmd === 'powershell' ? 'selected' : ''}>powershell</option>` +
      `<option ${params.terminalCmd === 'cmd' ? 'selected' : ''}>cmd</option></select></label>` +
    `<div class='legend'>🟢 gata · 🟡 lucrează · 🔴 așteaptă decizie</div>`;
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
  if (type === 'playAnimation') return { animation: $('p-animation').value, color: colorOf('color') };
  if (type === 'claudeDevInstance') return { dir: $('p-dir').value, args: $('p-args').value, label: $('p-label').value, terminalCmd: $('p-term').value };
  return {};
}

$('insp-apply').addEventListener('click', async () => {
  const type = $('insp-type').value;
  if (!type || !selectedKey) return;
  activeProfile = await window.api.setMapping(selectedKey, { type, params: collectParams(type) });
  repaintBadges();
});
$('insp-clear').addEventListener('click', async () => {
  if (!selectedKey) return;
  activeProfile = await window.api.deleteMapping(selectedKey);
  repaintBadges();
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

// ── Animation panel ───────────────────────────────────────────────────────────

async function refreshAnimations() {
  const { builtin, custom } = await window.api.listAnimations();
  const sel = $('anim-list');
  const opt = (n, tag) => `<option value='${n}'>${n} ${tag}</option>`;
  sel.innerHTML = custom.map((n) => opt(n, '(custom)')).join('') + builtin.map((n) => opt(n, '')).join('');
}
$('anim-play').addEventListener('click', async () => {
  const name = $('anim-list').value;
  if (!name) return;
  const ok = await window.api.playAnimation(name);
  $('anim-status').textContent = ok ? `rulează: ${name}` : 'necunoscut';
});
$('anim-stop').addEventListener('click', async () => {
  await window.api.stopAnimation();
  $('anim-status').textContent = '';
});
refreshAnimations();

// ── Frame editor ──────────────────────────────────────────────────────────────

const ANIM_PALETTE = [ { r: 0, g: 0 }, { r: 3, g: 0 }, { r: 0, g: 3 }, { r: 3, g: 3 }, { r: 2, g: 3 } ];
let animFrames = [blankAnimGrid()];
let animFrameIdx = 0;

function blankAnimGrid() { return Array.from({ length: 64 }, () => ({ r: 0, g: 0 })); }
function colorKey(c) { return `${c.r},${c.g}`; }
function cssForColor(c) {
  if (c.r === 0 && c.g === 0) return '#2a2a2e';
  if (c.g === 0) return `rgb(${60 + c.r * 65},0,0)`;
  if (c.r === 0) return `rgb(0,${60 + c.g * 65},0)`;
  return `rgb(${60 + c.r * 65},${60 + c.g * 65},0)`;
}
function nextColor(c) {
  const i = ANIM_PALETTE.findIndex((p) => colorKey(p) === colorKey(c));
  return ANIM_PALETTE[(i + 1) % ANIM_PALETTE.length];
}
function renderAnimGrid() {
  const host = $('anim-grid');
  host.innerHTML = '';
  const grid = animFrames[animFrameIdx];
  for (let i = 0; i < 64; i++) {
    const cell = document.createElement('div');
    cell.className = 'anim-cell';
    cell.style.background = cssForColor(grid[i]);
    cell.addEventListener('click', () => { grid[i] = nextColor(grid[i]); cell.style.background = cssForColor(grid[i]); });
    host.appendChild(cell);
  }
  $('anim-duration').value = animFrames[animFrameIdx].durationMs || 100;
  renderFrameStrip();
}
function renderFrameStrip() {
  const strip = $('anim-frames');
  strip.innerHTML = animFrames.map((f, i) => `<button class='frame-thumb ${i === animFrameIdx ? 'sel' : ''}' data-i='${i}'>${i + 1}</button>`).join('');
  strip.querySelectorAll('.frame-thumb').forEach((b) => b.addEventListener('click', () => { saveDuration(); animFrameIdx = Number(b.dataset.i); renderAnimGrid(); }));
}
function saveDuration() { animFrames[animFrameIdx].durationMs = Number($('anim-duration').value) || 100; }

$('anim-edit').addEventListener('change', (e) => {
  $('anim-editor').hidden = !e.target.checked;
  if (e.target.checked) renderAnimGrid();
});
// editorul de animație e activ implicit: sincronizează starea la pornire
if ($('anim-edit').checked) { $('anim-editor').hidden = false; renderAnimGrid(); }
$('anim-frame-add').addEventListener('click', () => { saveDuration(); const g = blankAnimGrid(); g.durationMs = 100; animFrames.splice(animFrameIdx + 1, 0, g); animFrameIdx++; renderAnimGrid(); });
$('anim-frame-del').addEventListener('click', () => { if (animFrames.length <= 1) return; animFrames.splice(animFrameIdx, 1); animFrameIdx = Math.max(0, animFrameIdx - 1); renderAnimGrid(); });
$('anim-frame-left').addEventListener('click', () => { if (animFrameIdx === 0) return; saveDuration(); [animFrames[animFrameIdx - 1], animFrames[animFrameIdx]] = [animFrames[animFrameIdx], animFrames[animFrameIdx - 1]]; animFrameIdx--; renderAnimGrid(); });
$('anim-frame-right').addEventListener('click', () => { if (animFrameIdx >= animFrames.length - 1) return; saveDuration(); [animFrames[animFrameIdx + 1], animFrames[animFrameIdx]] = [animFrames[animFrameIdx], animFrames[animFrameIdx + 1]]; animFrameIdx++; renderAnimGrid(); });

$('anim-save').addEventListener('click', async () => {
  saveDuration();
  const name = $('anim-name').value.trim();
  if (!name) { await uiAlert('Nume gol'); return; }
  const frames = animFrames.map((g) => ({ grid: g.map((c) => ({ r: c.r, g: c.g })), durationMs: g.durationMs || 100 }));
  const animation = { name, version: 1, loop: $('anim-loop').checked, frames };
  const result = await window.api.saveAnimation(animation);
  if (result && result.error) { await uiAlert(result.error); return; }
  await refreshAnimations();
});
$('anim-delete').addEventListener('click', async () => {
  const name = $('anim-name').value.trim();
  if (!name) return;
  if (await uiConfirm(`Ștergi animația ${name}?`)) {
    const result = await window.api.deleteAnimation(name);
    if (result && result.error) { await uiAlert(result.error); return; }
    await refreshAnimations();
  }
});

// reflect claude instance state changes (board already mirrors LEDs; this updates the inspector hint)
window.api.onInstanceState((e) => {
  const dot = document.getElementById('insp-state-dot');
  if (dot && window.__selectedInstanceId === e.id) dot.textContent = { working: '🟡', waiting: '🔴', done: '🟢' }[e.state] || '⚫';
});
