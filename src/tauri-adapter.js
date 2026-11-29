(function () {
  'use strict';
  function subscribe(channel, fn) {
    let unlisten = null;
    let cancelled = false;
    window.__TAURI__.event.listen(channel, (e) => fn(e.payload)).then((u) => {
      if (cancelled) u();
      else unlisten = u;
    });
    return () => {
      if (unlisten) unlisten();
      else cancelled = true;
    };
  }
  window.workBuddyOverlay = {
    getState: () => window.__TAURI__.core.invoke('get_state'),
    onConfig: (fn) => subscribe('config:updated', fn),
    onHover: (fn) => subscribe('overlay:hover', fn),
    onInputState: (fn) => subscribe('input:state', fn),
    onInputMove: (fn) => subscribe('input:move', fn),
    onInputWheel: (fn) => subscribe('input:wheel', fn),
    onAction: (fn) => subscribe('cat:action', fn),
    dragStart: () => window.__TAURI__.core.invoke('drag_start'),
    dragMove: () => window.__TAURI__.core.invoke('drag_move'),
    dragEnd: () => window.__TAURI__.core.invoke('drag_end'),
    lockOverlay: () => window.__TAURI__.core.invoke('lock_overlay'),
    openSettings: () => window.__TAURI__.core.invoke('open_settings'),
  };
  subscribe('input:char', ({ code, char, layoutId }) => {
    const cat = window.WorkBuddyCat;
    if (cat && cat.instance) cat.instance.raw.setChar(code, char, layoutId);
  });
})();
