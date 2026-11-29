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
  window.workBuddyDesktop = {
    getState: () => window.__TAURI__.core.invoke('get_state'),
    getDisplays: () => window.__TAURI__.core.invoke('get_displays'),
    updateConfig: (patch) => window.__TAURI__.core.invoke('config_update', { patch }),
    snapAnchor: (anchor) => window.__TAURI__.core.invoke('snap_anchor', { anchor }),
    triggerAction: (action) => window.__TAURI__.core.invoke('trigger_action', { action }),
    onConfig: (fn) => subscribe('config:updated', fn),
    onDisplays: (fn) => subscribe('displays:updated', fn),
    onVisibility: (fn) => subscribe('settings:visibility', fn),
  };
  subscribe('input:state', ({ keys, buttons }) => {
    const cat = window.WorkBuddyCat;
    if (cat && cat.instance) cat.instance.raw.setInput(new Set(keys || []), new Set(buttons || []));
  });
  subscribe('input:char', ({ code, char, layoutId }) => {
    const cat = window.WorkBuddyCat;
    if (cat && cat.instance) cat.instance.raw.setChar(code, char, layoutId);
  });
})();
