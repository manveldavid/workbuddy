(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const desktop = window.workBuddyDesktop;
  const BASE_W = 320;
  const BASE_H = 272;
  const DEFAULT_BG = '#ffd978';
  const cat = WorkBuddyCat.mount($('stage'), {
    coat: 'tuxedo', sleepMinutes: 5, autoDemo: false });
  if (!cat) {
    $('stage').textContent = 'WebGL is not available.';
    return;
  }
  const COATS_BY_ID = Object.fromEntries(WorkBuddyCat.COATS.map((c) => [c.id, c]));
  const customFields = ['fur', 'white', 'stripe', 'spotA', 'spotB', 'ear', 'tail', 'inner', 'eyeLeft', 'eyeRight'];
  const fieldFallbacks = {
    fur: '#a08a6c', white: '#f8f6ef', stripe: '#4d3d2b',
    spotA: '#e9973f', spotB: '#1d1c1a', ear: '#a08a6c',
    tail: '#a08a6c', inner: '#e6a6a0', eyeLeft: '#e2b93b', eyeRight: '#e2b93b',
  };
  const colorOverrideDefaults = {
    eyeColor: '#e2b93b',
    keyColor: '#ffffff',
    boardColor: '#22231f',
    mouseColor: '#f2b25c',
    mouseBodyColor: '#fbfbf3',
  };
  const colorOverrideKeys = Object.keys(colorOverrideDefaults);
  const behaviourDefaults = {
    showKeyboard: true,
    showMouse: true,
    keyLabels: true,
    capLetters: false,
    outline: false,
    holdKeys: true,
    leftMouse: false,
    followKeys: true,
  };
  const patternRows = [...document.querySelectorAll('#customSection .row[data-patterns]')];
  let appConfig = null;
  let customCoats = [];
  let activeSelection = {
    type: 'preset', id: 'tuxedo' };
  let activePattern = 'bicolor';
  let activeBaseId = 'tuxedo';
  let currentDefaultName = 'Tuxedo Custom';
  let editingCustomId = null;
  let menuTargetId = null;
  let renameTargetId = null;
  let suppressConfigSync = false;
  function buildPortableSettings() {
    const c = (appConfig && appConfig.cat) || {};
    const out = {
      coat: c.coat || 'tuxedo' };
    if (c.coat === 'custom' && c.customCoat) {
      out.customCoat = Object.assign({}, c.customCoat);
      if (c.customCoatName) out.customCoatName = c.customCoatName;
    }
    colorOverrideKeys.forEach((k) => {
      if (c[k]) out[k] = c[k]; });
    const bg = appConfig && appConfig.ui && appConfig.ui.bg;
    if (bg && bg.toLowerCase() !== DEFAULT_BG) out.bg = bg;
    Object.entries(behaviourDefaults).forEach(([k, def]) => {
      if (typeof c[k] === 'boolean' && c[k] !== def) out[k] = c[k];
    });
    out.sleepMinutes = c.sleepMinutes || 5;
    return out;
  }
  function refreshOut() {
    if (document.activeElement === $('out')) return;
    $('out').value = JSON.stringify(buildPortableSettings(), null, 2);
  }
  function forceRefreshOut() {
    $('out').value = JSON.stringify(buildPortableSettings(), null, 2);
  }
  function pushConfig(patch) {
    if (!appConfig) return;
    if (patch.overlay) Object.assign(appConfig.overlay, patch.overlay);
    if (patch.cat) Object.assign(appConfig.cat, patch.cat);
    if (patch.ui) Object.assign(appConfig.ui, patch.ui);
    if (Array.isArray(patch.customCoats)) appConfig.customCoats = patch.customCoats;
    if (typeof patch.startWithWindows === 'boolean') appConfig.startWithWindows = patch.startWithWindows;
    suppressConfigSync = true;
    desktop.updateConfig(patch).then((updated) => {
      appConfig = updated;
      suppressConfigSync = false;
      syncOverlayControls(updated);
    }).catch(() => {
      suppressConfigSync = false; });
  }
  function renderDisplays(displays) {
    const sel = $('ov-monitor');
    const prev = appConfig && appConfig.overlay ? appConfig.overlay.monitorId : null;
    sel.innerHTML = '';
    const autoOpt = document.createElement('option');
    autoOpt.value = '';
    autoOpt.textContent = 'Primary monitor';
    sel.appendChild(autoOpt);
    displays.forEach((d) => {
      const o = document.createElement('option');
      o.value = String(d.id);
      o.textContent = d.label;
      sel.appendChild(o);
    });
    sel.value = prev != null && displays.some((d) => d.id === prev) ? String(prev) : '';
  }
  function syncOverlayControls(cfg) {
    const ov = cfg.overlay;
    $('ov-enabled').checked = !!ov.enabled;
    $('ov-interactive').checked = !!ov.interactive;
    $('ov-interactive').disabled = !ov.enabled;
    $('ov-taskbar').checked = !!ov.allowOverTaskbar;
    $('ov-hoverFade').checked = !!ov.hoverFade;
    $('ov-startup').checked = !!cfg.startWithWindows;
    if (document.activeElement !== $('ov-ox')) $('ov-ox').value = ov.offsetX;
    if (document.activeElement !== $('ov-oy')) $('ov-oy').value = ov.offsetY;
    $('ov-scale').value = ov.scale;
    $('ov-scaleVal').textContent = ov.scale + '%';
    $('ov-sizeVal').textContent = `(${Math.round(BASE_W * ov.scale / 100)}×${Math.round(BASE_H * ov.scale / 100)})`;
$('ov-opacity').value = ov.opacity;
$('ov-opacityVal').textContent = ov.opacity + '%';
const sel = $('ov-monitor');
if (ov.monitorId == null) sel.value = '';
else if ([...sel.options].some((o) => o.value === String(ov.monitorId))) sel.value = String(ov.monitorId);
document.querySelectorAll('#anchorGrid .anchor-btn').forEach((b) => {
  b.classList.toggle('on', b.dataset.anchor === ov.anchor);
});
$('btnToggleOverlay').textContent = ov.enabled ? '📌 Hide Overlay' : '📌 Show Overlay';
$('btnToggleOverlay').classList.toggle('primary', !!ov.enabled);
$('btnDragMode').disabled = !ov.enabled;
$('btnDragMode').textContent = ov.interactive ? '🔒 Lock Overlay' : '✥ Drag Mode';
$('btnDragMode').classList.toggle('active-toggle', !!ov.interactive);
}
$('ov-enabled').addEventListener('change', () => {
  const enabled = $('ov-enabled').checked;
  pushConfig({
    overlay: {
      enabled, interactive: enabled ? appConfig.overlay.interactive : false } });
});
$('btnToggleOverlay').onclick = () => {
  const enabled = !appConfig.overlay.enabled;
  pushConfig({
    overlay: {
      enabled, interactive: enabled ? appConfig.overlay.interactive : false } });
};
$('ov-interactive').addEventListener('change', () => {
  pushConfig({
    overlay: {
      interactive: $('ov-interactive').checked } });
});
$('btnDragMode').onclick = () => {
  if (!appConfig.overlay.enabled) return;
  pushConfig({
    overlay: {
      interactive: !appConfig.overlay.interactive } });
};
$('ov-monitor').addEventListener('change', () => {
  const val = $('ov-monitor').value;
  pushConfig({
    overlay: {
      monitorId: val ? Number(val) : null } });
});
document.querySelectorAll('#anchorGrid .anchor-btn').forEach((b) => {
  b.onclick = () => {
    desktop.snapAnchor(b.dataset.anchor).then((updated) => {
      appConfig = updated;
      syncOverlayControls(updated);
    });
  };
});
$('ov-ox').addEventListener('input', () => {
  const n = parseInt($('ov-ox').value, 10);
  if (Number.isFinite(n)) pushConfig({
    overlay: {
      offsetX: n } });
});
$('ov-oy').addEventListener('input', () => {
  const n = parseInt($('ov-oy').value, 10);
  if (Number.isFinite(n)) pushConfig({
    overlay: {
      offsetY: n } });
});
$('ov-taskbar').addEventListener('change', () => {
  pushConfig({
    overlay: {
      allowOverTaskbar: $('ov-taskbar').checked } });
});
$('ov-scale').addEventListener('input', () => {
  const scale = Number($('ov-scale').value);
  $('ov-scaleVal').textContent = scale + '%';
  $('ov-sizeVal').textContent = `(${Math.round(BASE_W * scale / 100)}×${Math.round(BASE_H * scale / 100)})`;
pushConfig({
  overlay: {
    scale } });
});
document.querySelectorAll('[data-scale]').forEach((b) => {
  b.onclick = () => {
    const scale = Number(b.dataset.scale);
    $('ov-scale').value = scale;
    pushConfig({
      overlay: {
        scale } });
  };
});
$('ov-opacity').addEventListener('input', () => {
  const opacity = Number($('ov-opacity').value);
  $('ov-opacityVal').textContent = opacity + '%';
  pushConfig({
    overlay: {
      opacity } });
});
$('ov-hoverFade').addEventListener('change', () => {
  pushConfig({
    overlay: {
      hoverFade: $('ov-hoverFade').checked } });
});
$('ov-startup').addEventListener('change', () => {
  pushConfig({
    startWithWindows: $('ov-startup').checked });
});
function swatchForSpec(spec) {
  const fur = spec.fur || '#a08a6c';
  if (spec.pattern === 'calico') return [fur, spec.spotA || '#e9973f', spec.spotB || '#1d1c1a'];
  if (spec.pattern === 'tabbyWhite') return [fur, spec.stripe || '#c26a1f', spec.white || '#fbe8c9'];
  if (spec.pattern === 'tabby') return [fur, spec.stripe || '#4d3d2b'];
  if (spec.pattern === 'bicolor') return [fur, spec.white || '#f8f6ef'];
  return [fur, spec.eyeLeft || '#e2b93b'];
}
function dotBg(swatch) {
  return swatch.length > 2
  ? `conic-gradient(${swatch[0]} 0 40%, ${swatch[1]} 0 70%, ${swatch[2]} 0)`
: `linear-gradient(135deg, ${swatch[0]} 0 55%, ${swatch[1]} 55%)`;
}
function uniqueDefaultName(baseName, suffix) {
  const taken = new Set([
  ...WorkBuddyCat.COATS.map((c) => c.name.toLowerCase()),
  ...customCoats.map((c) => c.name.toLowerCase()),
  ]);
  const first = `${baseName} ${suffix}`.trim();
if (!taken.has(first.toLowerCase())) return first;
for (let n = 2;
n < 1000;
n++) {
  const candidate = `${first} ${n}`;
if (!taken.has(candidate.toLowerCase())) return candidate;
}
return first;
}
function updateVisibleColorRows(pattern) {
  patternRows.forEach((row) => {
    const allowed = row.dataset.patterns.split(/\s+/);
    row.hidden = !allowed.includes(pattern);
  });
}
function readSpecFromEditor() {
  const spec = {
    pattern: activePattern };
  customFields.forEach((f) => {
    const row = $('c-' + f).closest('.row');
    if (!row.hidden) spec[f] = $('c-' + f).value;
  });
  return spec;
}
function syncCustomEditor(spec, {
  name, defaultName, meta, editId }) {
  activePattern = spec.pattern || 'solid';
  editingCustomId = editId || null;
  currentDefaultName = defaultName;
  updateVisibleColorRows(activePattern);
  customFields.forEach((f) => {
    const fallback = (f === 'ear' || f === 'tail') ? (spec.fur || fieldFallbacks[f]) : fieldFallbacks[f];
    $('c-' + f).value = spec[f] || fallback;
  });
  $('c-name').value = name;
  $('c-name').placeholder = defaultName;
  $('c-meta').textContent = meta;
  $('saveCustom').textContent = editingCustomId ? 'Save changes' : 'Save as new coat';
  $('saveCopy').hidden = !editingCustomId;
  $('cancelEdit').hidden = !editingCustomId;
}
function renderCoatChips() {
  const container = $('coats');
  container.innerHTML = '';
  WorkBuddyCat.COATS.forEach((c) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'coat-chip';
    b.dataset.type = 'preset';
    b.dataset.id = c.id;
    const dot = document.createElement('span');
    dot.className = 'coat-dot';
    dot.style.background = dotBg(c.swatch);
    b.append(dot, c.name);
    b.onclick = () => chooseCoat(c.id, true);
    container.appendChild(b);
  });
  customCoats.forEach((c) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'coat-chip custom';
    b.dataset.type = 'custom';
    b.dataset.id = c.id;
    b.title = 'Right-click to rename or edit';
    const dot = document.createElement('span');
    dot.className = 'coat-dot';
    dot.style.background = dotBg(swatchForSpec(c.spec));
    b.append(dot, c.name);
    b.onclick = () => chooseCustomCoat(c.id, true);
    b.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      openCoatMenu(e.clientX, e.clientY, c.id);
    });
    container.appendChild(b);
  });
  updateActiveChip();
}
function updateActiveChip() {
  document.querySelectorAll('#coats .coat-chip').forEach((b) => {
    const on = activeSelection && b.dataset.type === activeSelection.type && b.dataset.id === activeSelection.id;
    b.classList.toggle('on', !!on);
  });
}
function chooseCoat(id, syncMain) {
  const preset = COATS_BY_ID[id] || WorkBuddyCat.COATS[0];
  cat.setCoat(preset.id);
  activeSelection = {
    type: 'preset', id: preset.id };
  activeBaseId = preset.id;
  const defName = uniqueDefaultName(preset.name, 'Custom');
  syncCustomEditor(preset.defaults, {
    name: defName,
    defaultName: defName,
    meta: `Editing copy of ${preset.name}`,
  editId: null,
});
updateActiveChip();
if (syncMain) {
  pushConfig({
    cat: {
      coat: preset.id, customCoat: null, customCoatName: '' } });
}
refreshOut();
}
function chooseCustomCoat(id, syncMain) {
  const item = customCoats.find((c) => c.id === id);
  if (!item) return chooseCoat('tuxedo', syncMain);
  cat.setCustomCoat(item.spec);
  activeSelection = {
    type: 'custom', id: item.id };
  activeBaseId = item.baseId || 'tuxedo';
  const defName = uniqueDefaultName(item.name, 'Copy');
  syncCustomEditor(item.spec, {
    name: defName,
    defaultName: defName,
    meta: `Based on "${item.name}" · right-click chip to edit it directly`,
  editId: null,
});
updateActiveChip();
if (syncMain) {
  pushConfig({
    cat: {
      coat: 'custom', customCoat: Object.assign({}, item.spec), customCoatName: item.name } });
}
refreshOut();
}
function startEditingCustomCoat(id) {
  const item = customCoats.find((c) => c.id === id);
  if (!item) return;
  cat.setCustomCoat(item.spec);
  activeSelection = {
    type: 'custom', id: item.id };
  activeBaseId = item.baseId || 'tuxedo';
  syncCustomEditor(item.spec, {
    name: item.name,
    defaultName: item.name,
    meta: `Editing "${item.name}"`,
  editId: item.id,
});
updateActiveChip();
pushConfig({
  cat: {
    coat: 'custom', customCoat: Object.assign({}, item.spec), customCoatName: item.name } });
refreshOut();
const sec = $('customSection');
sec.open = true;
sec.scrollIntoView({
  behavior: 'smooth', block: 'nearest' });
$('c-name').focus();
$('c-name').select();
}
function applyCustomPreview() {
  const spec = readSpecFromEditor();
  cat.setCustomCoat(spec);
  if (!editingCustomId) activeSelection = null;
  updateActiveChip();
  pushConfig({
    cat: {
      coat: 'custom', customCoat: spec, customCoatName: $('c-name').value.trim() } });
  refreshOut();
}
function saveAsNewCustomCoat() {
  const name = $('c-name').value.trim() || currentDefaultName;
  const item = {
    id: 'custom-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
    name,
    baseId: activeBaseId,
    spec: readSpecFromEditor(),
  };
  customCoats.push(item);
  renderCoatChips();
  pushConfig({
    customCoats, cat: {
      coat: 'custom', customCoat: Object.assign({}, item.spec), customCoatName: item.name } });
  chooseCustomCoat(item.id, false);
}
function saveEditedCustomCoat() {
  const item = customCoats.find((c) => c.id === editingCustomId);
  if (!item) return saveAsNewCustomCoat();
  item.name = $('c-name').value.trim() || item.name;
  item.spec = readSpecFromEditor();
  renderCoatChips();
  pushConfig({
    customCoats, cat: {
      coat: 'custom', customCoat: Object.assign({}, item.spec), customCoatName: item.name } });
  chooseCustomCoat(item.id, false);
}
customFields.forEach((f) => $('c-' + f).addEventListener('input', applyCustomPreview));
$('saveCustom').onclick = () => (editingCustomId ? saveEditedCustomCoat() : saveAsNewCustomCoat());
$('saveCopy').onclick = saveAsNewCustomCoat;
$('cancelEdit').onclick = () => {
  if (editingCustomId) chooseCustomCoat(editingCustomId, true); };
$('c-name').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    $('saveCustom').click(); }
});
const coatMenu = $('coatMenu');
function closeCoatMenu() {
  coatMenu.hidden = true;
  menuTargetId = null; }
function openCoatMenu(x, y, id) {
  menuTargetId = id;
  coatMenu.hidden = false;
  const rect = coatMenu.getBoundingClientRect();
  coatMenu.style.left = Math.max(8, Math.min(x, innerWidth - rect.width - 8)) + 'px';
  coatMenu.style.top = Math.max(8, Math.min(y, innerHeight - rect.height - 8)) + 'px';
}
document.addEventListener('click', (e) => {
  if (!coatMenu.hidden && !coatMenu.contains(e.target)) closeCoatMenu(); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!coatMenu.hidden) closeCoatMenu();
    if (!$('renameDialog').hidden) closeRenameDialog();
  }
});
addEventListener('resize', closeCoatMenu);
$('panel').addEventListener('scroll', closeCoatMenu, {
  passive: true });
function openRenameDialog(id) {
  const item = customCoats.find((c) => c.id === id);
  if (!item) return;
  renameTargetId = id;
  $('renameInput').value = item.name;
  $('renameDialog').hidden = false;
  $('renameInput').focus();
  $('renameInput').select();
}
function closeRenameDialog() {
  $('renameDialog').hidden = true;
  renameTargetId = null; }
$('menuRename').onclick = () => {
  const id = menuTargetId;
  closeCoatMenu();
  openRenameDialog(id); };
$('menuEdit').onclick = () => {
  const id = menuTargetId;
  closeCoatMenu();
  startEditingCustomCoat(id); };
$('menuDelete').onclick = () => {
  const id = menuTargetId;
  closeCoatMenu();
  customCoats = customCoats.filter((c) => c.id !== id);
  renderCoatChips();
  const wasActive = editingCustomId === id || (activeSelection && activeSelection.type === 'custom' && activeSelection.id === id);
  if (wasActive) {
    pushConfig({
      customCoats, cat: {
        coat: 'tuxedo', customCoat: null, customCoatName: '' } });
    chooseCoat('tuxedo', false);
  }
  else {
    pushConfig({
      customCoats });
  }
};
$('renameCancel').onclick = closeRenameDialog;
$('renameDialog').addEventListener('click', (e) => {
  if (e.target === $('renameDialog')) closeRenameDialog(); });
$('renameForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const item = customCoats.find((c) => c.id === renameTargetId);
  const nextName = $('renameInput').value.trim();
  if (item && nextName) {
    item.name = nextName;
    renderCoatChips();
    const isActive = activeSelection && activeSelection.type === 'custom' && activeSelection.id === item.id;
    pushConfig(isActive ? {
      customCoats, cat: {
        customCoatName: nextName } } : {
      customCoats });
    if (editingCustomId === item.id) {
      $('c-name').value = nextName;
      $('c-meta').textContent = `Editing "${nextName}"`;
  }
  else if (isActive) {
    chooseCustomCoat(item.id, false);
  }
  refreshOut();
}
closeRenameDialog();
});
function applyBg(hex) {
  $('bg').value = hex;
  document.documentElement.style.setProperty('--bg', hex);
}
colorOverrideKeys.forEach((k) => {
  $(k).addEventListener('input', () => {
    cat.set({ [k]: $(k).value });
    pushConfig({
      cat: { [k]: $(k).value } });
    refreshOut();
  });
});
document.querySelectorAll('[data-reset]').forEach((b) => {
  b.onclick = () => {
    const k = b.dataset.reset;
    $(k).value = colorOverrideDefaults[k];
    cat.set({ [k]: '' });
    pushConfig({
      cat: { [k]: '' } });
    refreshOut();
  };
});
$('bg').addEventListener('input', () => {
  applyBg($('bg').value);
  pushConfig({
    ui: {
      bg: $('bg').value } });
  refreshOut();
});
Object.keys(behaviourDefaults).forEach((k) => {
  $(k).addEventListener('change', () => {
    cat.set({ [k]: $(k).checked });
    pushConfig({
      cat: { [k]: $(k).checked } });
    refreshOut();
  });
});
$('privacy').addEventListener('change', () => {
  cat.setPrivacy($('privacy').checked);
  pushConfig({
    cat: {
      privacy: $('privacy').checked } });
});
$('autoDemo').addEventListener('change', () => {
  $('autoDemo').checked ? cat.startDemo() : cat.stopDemo();
  pushConfig({
    ui: {
      autoDemo: $('autoDemo').checked } });
});
$('sleepMinutes').addEventListener('input', () => {
  const v = Number($('sleepMinutes').value);
  $('sleepVal').textContent = v;
  cat.set({
    sleepMinutes: v });
  pushConfig({
    cat: {
      sleepMinutes: v } });
  refreshOut();
});
$('btnSleep').onclick = () => {
  cat.sleep();
  desktop.triggerAction('sleep'); };
$('btnStare').onclick = () => {
  cat.stare();
  desktop.triggerAction('stare'); };
$('btnCopy').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('out').value);
    $('btnCopy').textContent = 'Copied ✓'; }
  catch {
    $('out').select();
    document.execCommand && document.execCommand('copy');
    $('btnCopy').textContent = 'Copied ✓'; }
  setTimeout(() => {
    $('btnCopy').textContent = 'Copy'; }, 1500);
};
let statusTimer = 0;
function setJsonStatus(msg, isError) {
  clearTimeout(statusTimer);
  const el = $('jsonStatus');
  el.textContent = msg;
  el.classList.toggle('err', !!isError);
  if (msg && !isError) statusTimer = setTimeout(() => {
    el.textContent = ''; }, 2500);
}
function normalizeHex(v) {
  if (typeof v !== 'string') return '';
  const s = v.trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(s)) return ('#' + s.slice(1).split('').map((x) => x + x).join('')).toLowerCase();
  return '';
}
function sanitizeCustomSpec(raw) {
  const pattern = WorkBuddyCat.PATTERNS.includes(raw.pattern) ? raw.pattern : 'solid';
  const spec = {
    pattern };
  const allowed = new Set(['fur', 'ear', 'tail', 'inner', 'eyeLeft', 'eyeRight']);
  if (pattern === 'bicolor' || pattern === 'tabbyWhite') allowed.add('white');
  if (pattern === 'tabby' || pattern === 'tabbyWhite') allowed.add('stripe');
  if (pattern === 'calico') {
    allowed.add('spotA');
    allowed.add('spotB'); }
  customFields.forEach((f) => {
    if (!allowed.has(f)) return;
    const hex = normalizeHex(raw[f]);
    if (hex) spec[f] = hex;
  });
  if (!spec.fur) spec.fur = fieldFallbacks.fur;
  return spec;
}
function specsEqual(a, b) {
  const keysA = Object.keys(a).sort();
  const keysB = Object.keys(b).sort();
  if (keysA.length !== keysB.length) return false;
  return keysA.every((k, i) => k === keysB[i] && String(a[k]).toLowerCase() === String(b[k]).toLowerCase());
}
function applySettingsJson(text) {
  let data;
  try {
    data = JSON.parse(text); }
  catch (err) {
    setJsonStatus('Invalid JSON: ' + err.message, true);
    return false; }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    setJsonStatus('JSON must be an object (e.g. { "coat": "tuxedo" }).', true);
    return false;
  }
  const isBareCoat = !('coat' in data) && !('customCoat' in data) && ('fur' in data || 'pattern' in data);
  const customSpecRaw = isBareCoat ? data : (data.customCoat && typeof data.customCoat === 'object' ? data.customCoat : null);
  const catPatch = {};
  const uiPatch = {};
  if (customSpecRaw) {
    const spec = sanitizeCustomSpec(customSpecRaw);
    let existing = customCoats.find((c) => specsEqual(c.spec, spec));
    if (!existing) {
      const requestedName = typeof data.customCoatName === 'string' && data.customCoatName.trim()
      ? data.customCoatName.trim().slice(0, 32)
      : (typeof data.name === 'string' && data.name.trim() ? data.name.trim().slice(0, 32) : '');
      const name = requestedName || uniqueDefaultName('Imported', 'Coat');
      existing = {
        id: 'custom-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
        name,
        baseId: 'tuxedo',
        spec,
      };
      customCoats.push(existing);
      renderCoatChips();
    }
    catPatch.coat = 'custom';
    catPatch.customCoat = Object.assign({}, existing.spec);
    catPatch.customCoatName = existing.name;
    chooseCustomCoat(existing.id, false);
  }
  else if (typeof data.coat === 'string' && COATS_BY_ID[data.coat]) {
    catPatch.coat = data.coat;
    catPatch.customCoat = null;
    catPatch.customCoatName = '';
    chooseCoat(data.coat, false);
  }
  else if (!isBareCoat && 'coat' in data) {
    setJsonStatus(`Unknown coat "${data.coat}".`, true);
  return false;
}
if (!isBareCoat) {
  colorOverrideKeys.forEach((k) => {
    const hex = normalizeHex(data[k]);
    $(k).value = hex || colorOverrideDefaults[k];
    cat.set({ [k]: hex });
    catPatch[k] = hex;
  });
  const bgHex = normalizeHex(data.bg) || DEFAULT_BG;
  applyBg(bgHex);
  uiPatch.bg = bgHex;
  Object.entries(behaviourDefaults).forEach(([k, def]) => {
    const val = typeof data[k] === 'boolean' ? data[k] : def;
    $(k).checked = val;
    cat.set({ [k]: val });
    catPatch[k] = val;
  });
  if (typeof data.sleepMinutes === 'number' && Number.isFinite(data.sleepMinutes)) {
    const v = Math.max(1, Math.min(120, Math.round(data.sleepMinutes)));
    $('sleepMinutes').value = String(Math.min(30, v));
    $('sleepVal').textContent = v;
    cat.set({
      sleepMinutes: v });
    catPatch.sleepMinutes = v;
  }
}
pushConfig({
  customCoats, cat: catPatch, ui: uiPatch });
forceRefreshOut();
setJsonStatus('Applied ✓', false);
return true;
}
$('btnApply').onclick = () => applySettingsJson($('out').value);
$('btnPaste').onclick = async () => {
  try {
    const text = await navigator.clipboard.readText();
    if (!text.trim()) {
      setJsonStatus('Clipboard is empty.', true);
      return; }
    $('out').value = text;
    applySettingsJson(text);
  }
  catch {
    $('out').focus();
    $('out').select();
    setJsonStatus('Press Ctrl+V to paste JSON here.', false);
  }
};
$('out').addEventListener('paste', () => {
  setTimeout(() => applySettingsJson($('out').value), 0); });
$('out').addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    applySettingsJson($('out').value);
  }
});
function hydrateFromConfig(cfg) {
  appConfig = cfg;
  customCoats = Array.isArray(cfg.customCoats) ? cfg.customCoats.map((c) => Object.assign({}, c)) : [];
  renderCoatChips();
  syncOverlayControls(cfg);
  const c = cfg.cat || {};
  if (c.coat === 'custom' && c.customCoat) {
    const match = customCoats.find((x) => specsEqual(x.spec, c.customCoat));
    if (match) {
      chooseCustomCoat(match.id, false);
    }
    else {
      cat.setCustomCoat(c.customCoat);
      activeSelection = null;
      const defName = c.customCoatName || uniqueDefaultName('Custom', 'Coat');
      syncCustomEditor(c.customCoat, {
        name: defName,
        defaultName: defName,
        meta: 'Custom coat (unsaved)',
        editId: null,
      });
      updateActiveChip();
    }
  }
  else {
    chooseCoat(c.coat || 'tuxedo', false);
  }
  colorOverrideKeys.forEach((k) => {
    $(k).value = c[k] || colorOverrideDefaults[k];
    cat.set({ [k]: c[k] || '' });
  });
  applyBg((cfg.ui && cfg.ui.bg) || DEFAULT_BG);
  Object.entries(behaviourDefaults).forEach(([k, def]) => {
    const val = typeof c[k] === 'boolean' ? c[k] : def;
    $(k).checked = val;
    cat.set({ [k]: val });
  });
  $('privacy').checked = !!c.privacy;
  cat.setPrivacy(!!c.privacy);
  const demo = !!(cfg.ui && cfg.ui.autoDemo);
  $('autoDemo').checked = demo;
  demo ? cat.startDemo() : cat.stopDemo();
  const sm = c.sleepMinutes || 5;
  $('sleepMinutes').value = String(Math.min(30, sm));
  $('sleepVal').textContent = sm;
  cat.set({
    sleepMinutes: sm });
  forceRefreshOut();
}
desktop.onVisibility((visible) => {
  cat.pause(!visible);
});
document.addEventListener('visibilitychange', () => cat.pause(document.hidden));
desktop.onConfig((cfg) => {
  appConfig = cfg;
  if (!suppressConfigSync) {
    syncOverlayControls(cfg);
  }
});
desktop.onDisplays(renderDisplays);
const labels = {
  typing: 'typing…', mouse: 'using the mouse', petting: 'being patted 💛', sleeping: 'asleep 💤', idle: 'idle' };
setInterval(() => {
  $('state').textContent = labels[cat.state()] || ''; }, 300);
desktop.getState().then(({
  config, displays }) => {
  appConfig = config;
  renderDisplays(displays);
  hydrateFromConfig(config);
});
})();
