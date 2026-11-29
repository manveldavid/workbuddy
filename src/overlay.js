(function () {
  'use strict';
  const root = document.getElementById('overlay-root');
  const stage = document.getElementById('stage');
  const api = window.workBuddyOverlay;
  const dummyTarget = document.createElement('div');
  const cat = WorkBuddyCat.mount(stage, {
    coat: 'tuxedo',
    sleepMinutes: 5,
    autoDemo: false,
    listenTo: dummyTarget,
  });
  if (!cat) return;
  cat.raw.setOptions({ everywhere: true });
  let currentConfig = null;
  let hovered = false;
  function updateOpacity() {
    if (!currentConfig) return;
    const ov = currentConfig.overlay;
    const base = Math.max(0.3, Math.min(1, (ov.opacity ?? 100) / 100));
    if (ov.interactive) {
      root.style.opacity = String(base);
    }
    else if (hovered && ov.hoverFade) {
      const fade = Math.max(0.05, Math.min(0.8, (ov.hoverOpacity ?? 20) / 100));
      root.style.opacity = String(Math.min(base, fade));
    }
    else {
      root.style.opacity = String(base);
    }
  }
  function applyConfig(cfg) {
    currentConfig = cfg;
    const ov = cfg.overlay || {};
    const c = cfg.cat || {};
    document.body.classList.toggle('interactive', !!ov.interactive);
    if (ov.interactive) hovered = false;
    updateOpacity();
    if (c.coat === 'custom' && c.customCoat) {
      cat.setCustomCoat(c.customCoat);
    }
    else {
      cat.setCoat(c.coat || 'tuxedo');
    }
    cat.set({
      eyeColor: c.eyeColor || '',
      keyColor: c.keyColor || '',
      boardColor: c.boardColor || '',
      mouseColor: c.mouseColor || '',
      mouseBodyColor: c.mouseBodyColor || '',
      showKeyboard: c.showKeyboard !== false,
      showMouse: c.showMouse !== false,
      keyLabels: c.keyLabels !== false,
      capLetters: !!c.capLetters,
      outline: !!c.outline,
      holdKeys: c.holdKeys !== false,
      leftMouse: !!c.leftMouse,
      followKeys: c.followKeys !== false,
      sleepMinutes: c.sleepMinutes || 5,
      everywhere: true,
    });
    cat.setPrivacy(!!c.privacy);
  }
  api.onConfig(applyConfig);
  api.onHover((isHov) => {
    hovered = !!isHov;
    updateOpacity();
  });
  api.onInputState(({ keys, buttons }) => {
    cat.raw.setInput(new Set(keys || []), new Set(buttons || []));
  });
  api.onInputMove(({ nx, ny, inside }) => {
    cat.raw.lookAt(nx, ny);
    if (!inside || !(currentConfig && currentConfig.overlay.interactive)) {
      cat.raw.mouseMoved();
    }
  });
  api.onInputWheel((dir) => {
    cat.raw.wheel(dir);
  });
  api.onAction((action) => {
    if (action === 'sleep') cat.sleep();
    else if (action === 'stare') cat.stare();
  });

  let dragging = false;
  let dragMoved = false;
  let startScreenX = 0;
  let startScreenY = 0;
  document.getElementById('btnLock').addEventListener('click', (e) => {
    e.stopPropagation();
    api.lockOverlay();
  });
  document.getElementById('btnGear').addEventListener('click', (e) => {
    e.stopPropagation();
    api.openSettings();
  });

  root.addEventListener('pointerdown', (e) => {
    if (!currentConfig || !currentConfig.overlay.interactive) return;
    if (e.button !== 0) return;
    if (e.target.closest('.bar-btn')) return;
    dragging = true;
    dragMoved = !!e.target.closest('#drag-handle');
    startScreenX = e.screenX;
    startScreenY = e.screenY;
    if (dragMoved) {
      document.body.classList.add('dragging');
      cat.raw.releasePet();
      api.dragStart();
    }
    try {
      root.setPointerCapture(e.pointerId);
    } catch {}
  });
  root.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dxTotal = e.screenX - startScreenX;
    const dyTotal = e.screenY - startScreenY;
    if (!dragMoved && Math.hypot(dxTotal, dyTotal) > 6) {
      dragMoved = true;
      document.body.classList.add('dragging');
      cat.raw.releasePet();
      api.dragStart();
    }
    if (dragMoved) {
      api.dragMove();
    }
  });
  function finishDrag(e) {
    if (!dragging) return;
    dragging = false;
    document.body.classList.remove('dragging');
    try {
      root.releasePointerCapture(e.pointerId);
    } catch {}
    if (dragMoved) api.dragEnd();
    dragMoved = false;
  }
  root.addEventListener('pointerup', finishDrag);
  root.addEventListener('pointercancel', finishDrag);
  api.getState().then(({ config }) => applyConfig(config));
})();
