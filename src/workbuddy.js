(function (global) {
  'use strict';
  const COATS = [
    ['tuxedo', 'Tuxedo', ['#151515', '#f8f6ef'], {
      pattern: 'bicolor', fur: '#151515', white: '#f8f6ef', ear: '#151515', tail: '#151515', inner: '#151515', eyeLeft: '#e2b93b', eyeRight: '#e2b93b' }],
    ['orange', 'Orange tabby', ['#e9973f', '#fbe8c9'], {
      pattern: 'tabbyWhite', fur: '#e9973f', white: '#fbe8c9', stripe: '#c26a1f', ear: '#e9973f', tail: '#e9973f', inner: '#e9973f', eyeLeft: '#5c8a3a', eyeRight: '#5c8a3a' }],
    ['tabby', 'Brown tabby', ['#a08a6c', '#4f4232'], {
      pattern: 'tabby', fur: '#a08a6c', stripe: '#4d3d2b', ear: '#a08a6c', tail: '#a08a6c', inner: '#d9a79a', eyeLeft: '#8fae4a', eyeRight: '#8fae4a' }],
    ['calico', 'Calico', ['#f8f6ef', '#e9973f', '#1d1c1a'], {
      pattern: 'calico', fur: '#f8f6ef', spotA: '#e9973f', spotB: '#1d1c1a', ear: '#f8f6ef', tail: '#1d1c1a', inner: '#f2b9b0', eyeLeft: '#c79a2e', eyeRight: '#c79a2e' }],
    ['siamese', 'Siamese', ['#e2d6c0', '#2e2521'], {
      pattern: 'bicolor', fur: '#e2d6c0', white: '#2e2521', ear: '#2e2521', tail: '#2e2521', inner: '#3a2f28', eyeLeft: '#8fbde8', eyeRight: '#8fbde8' }],
    ['black-gold', 'Black (gold eyes)', ['#101010', '#eab03c'], {
      pattern: 'solid', fur: '#101010', ear: '#101010', tail: '#101010', inner: '#101010', eyeLeft: '#eab03c', eyeRight: '#eab03c' }],
    ['black-green', 'Black (green eyes)', ['#101010', '#b9d36b'], {
      pattern: 'solid', fur: '#101010', ear: '#101010', tail: '#101010', inner: '#101010', eyeLeft: '#b9d36b', eyeRight: '#b9d36b' }],
    ['black-blue', 'Black (blue eyes)', ['#101010', '#74b9ec'], {
      pattern: 'solid', fur: '#101010', ear: '#101010', tail: '#101010', inner: '#101010', eyeLeft: '#74b9ec', eyeRight: '#74b9ec' }],
    ['white', 'White', ['#f8f6ef', '#e6e1d3'], {
      pattern: 'solid', fur: '#f8f6ef', ear: '#f8f6ef', tail: '#f8f6ef', inner: '#f2b9b0', eyeLeft: '#5aa9c9', eyeRight: '#5aa9c9' }],
    ['blue', 'Blue-gray', ['#8090a0', '#6b7a89'], {
      pattern: 'solid', fur: '#8090a0', ear: '#8090a0', tail: '#8090a0', inner: '#c59aa0', eyeLeft: '#e0a63a', eyeRight: '#e0a63a' }],
    ['gray-white', 'Gray & white', ['#77808b', '#f8f6ef'], {
      pattern: 'bicolor', fur: '#77808b', white: '#f8f6ef', ear: '#77808b', tail: '#77808b', inner: '#c59aa0', eyeLeft: '#e0a63a', eyeRight: '#e0a63a' }],
    ['orange-white', 'Orange & white', ['#e9973f', '#fbf3e4'], {
      pattern: 'bicolor', fur: '#e9973f', white: '#fbf3e4', ear: '#e9973f', tail: '#e9973f', inner: '#efb0a0', eyeLeft: '#5c9a3a', eyeRight: '#5c9a3a' }],
    ['tortie', 'Tortoiseshell', ['#24201d', '#c8692c'], {
      pattern: 'calico', fur: '#24201d', spotA: '#c8692c', spotB: '#8c4d22', ear: '#24201d', tail: '#24201d', inner: '#b98a80', eyeLeft: '#e2a83a', eyeRight: '#e2a83a' }],
    ['cream', 'Cream', ['#f2dcb3', '#faf0dc'], {
      pattern: 'tabbyWhite', fur: '#f2dcb3', white: '#faf0dc', stripe: '#e2bf8a', ear: '#f2dcb3', tail: '#f2dcb3', inner: '#eeaaa0', eyeLeft: '#c4722a', eyeRight: '#c4722a' }],
    ['silver', 'Silver', ['#d6dadd', '#9aa3aa'], {
      pattern: 'bicolor', fur: '#d6dadd', white: '#f1f2f2', ear: '#d6dadd', tail: '#d6dadd', inner: '#e6b6b6', eyeLeft: '#4aa868', eyeRight: '#4aa868' }],
  ].map(([id, name, swatch, defaults]) => ({
    id, name, swatch, defaults }));

  const PATTERNS = ['solid', 'bicolor', 'tabby', 'tabbyWhite', 'calico'];
  const DEMO_KEYS = ['KeyM', 'KeyE', 'KeyO', 'KeyW', 'Space', 'KeyM', 'KeyE', 'KeyO', 'KeyW', 'Period'];

  function mount(el, opts) {
    opts = opts || {};
    if (!global.THREE || !global.createCat) throw new Error('WorkBuddyCat: load three.min.js and cat.js first');
    el.classList.add('wb-cat');
    const cat = global.createCat(el, {
      sleepMinutes: opts.sleepMinutes, outline: opts.outline, holdKeys: opts.holdKeys });
    if (!cat) return null;
    const target = opts.listenTo || global;
    const keys = new Set();
    const buttons = new Set();
    let userTyped = false;
    let demoTimer = 0;
    let demoStep = 0;
    let demoOn = false;
    const cleanup = [];
    const push = () => cat.setInput(keys, buttons);
    const on = (type, fn, o) => {
      target.addEventListener(type, fn, o);
      cleanup.push(() => target.removeEventListener(type, fn, o)); };
    on('keydown', e => {
      if (e.metaKey || e.ctrlKey) return;
      userTyped = true;
      if (e.code === 'Space' && e.target === document.body) e.preventDefault();
      keys.add(e.code);
      push();
    });
    on('keyup', e => {
      keys.delete(e.code);
      push(); });
    on('blur', () => {
      keys.clear();
      buttons.clear();
      push(); });
    on('pointerdown', e => {
      if (e.pointerType === 'mouse' && !el.contains(e.target)) {
        buttons.add(e.button === 2 ? 'right' : e.button === 1 ? 'middle' : 'left');
        push();
      }
    });
    on('pointerup', () => {
      buttons.clear();
      push(); });
    on('pointermove', e => {
      if (e.pointerType === 'mouse' && !el.contains(e.target)) cat.mouseMoved(); });
    on('wheel', () => {
      userTyped = true;
    }, { passive: true });

    function demoTick() {
      if (!demoOn || userTyped) {
        demoOn = false;
        return; }
      const code = DEMO_KEYS[demoStep++ % DEMO_KEYS.length];
      keys.add(code);
      push();
      setTimeout(() => {
        keys.delete(code);
        push(); }, 110);
      demoTimer = setTimeout(demoTick, demoStep % DEMO_KEYS.length === 0 ? 2600 : 190 + Math.random() * 120);
    }
    function startDemo() {
      if (demoOn) return;
      userTyped = false;
      demoOn = true;
      demoTimer = setTimeout(demoTick, 600);
    }
    function stopDemo() {
      demoOn = false;
      clearTimeout(demoTimer); }

    const api = {
      raw: cat,
      set(o) {
        if (o && o.customCoat) o = Object.assign({}, o, {
          customCoat: normalizeCustom(o.customCoat) });
        cat.setOptions(o);
        return api;
      },
      setCoat(id) {
        cat.setOptions({ coat: id });
        return api;
      },
      setCustomCoat(coat) {
        cat.setOptions({ customCoat: normalizeCustom(coat), coat: 'custom' });
        return api;
      },
      state: () => cat.state(),
      sleep() {
        cat.fastForwardToSleep();
        return api;
      },
      stare() {
        cat.stare();
        return api;
      },
      setPrivacy(on) {
        cat.setSecure(!!on);
        return api;
      },
      press(code, ms) {
        keys.add(code);
        push();
        setTimeout(() => {
          keys.delete(code);
          push(); }, ms || 110);
        return api;
      },
      startDemo, stopDemo,
      pause(p) {
        cat.pause(p);
        return api;
      },
      destroy() {
        stopDemo();
        cleanup.forEach(f => f());
        cat.destroy();
        el.classList.remove('wb-cat');
      },
    };

    const init = Object.assign({ showKeyboard: true, showMouse: true, followKeys: true }, opts);
    ['sleepMinutes', 'outline', 'holdKeys', 'autoDemo', 'listenTo'].forEach(k => delete init[k]);
    if (init.customCoat) init.customCoat = normalizeCustom(init.customCoat);
    cat.setOptions(init);
    if (opts.autoDemo && !matchMedia('(prefers-reduced-motion: reduce)').matches) startDemo();
    global.WorkBuddyCat.instance = api;
    return api;
  }

  function normalizeCustom(c) {
    const out = {};
    for (const k in c) {
      let v = c[k];
      if (typeof v === 'string' && /^#[0-9a-f]{3}$/i.test(v)) v = '#' + v.slice(1).split('').map(x => x + x).join('');
      out[k] = v;
    }
    if (out.pattern && PATTERNS.indexOf(out.pattern) < 0) out.pattern = 'solid';
    return out;
  }

  global.WorkBuddyCat = {
    mount, COATS, PATTERNS };
})(window);
