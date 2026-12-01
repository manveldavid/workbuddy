# overlay — окно «main» (overlay.html + overlay.js + tauri-adapter.js)

Прозрачное окно-питомец. Все три файла образуют один слой:
`tauri-adapter.js` — мост к Tauri, `overlay.js` — логика окна, `overlay.html` —
разметка. Рендер кота — [`workbuddycat.md`](workbuddycat.md).

## overlay.html

- `#overlay-root` — контейнер с плавной прозрачностью (140 мс); в Drag mode —
  пунктирная рамка и курсор grab.
- `#drag-bar` — плавающая панель, видима только в Drag mode: `✥ Drag` (ручка),
  `Lock` (вернуть click-through), `⚙` (открыть настройки).
- `#stage` — контейнер для canvas кота.
- Скрипты в порядке: `three.min.js → workbuddycat.js → workbuddy.js →
  tauri-adapter.js → overlay.js`.

## tauri-adapter.js — `window.workBuddyOverlay`

Invoke-обёртки: `getState`, `dragStart/dragMove/dragEnd`, `lockOverlay`,
`openSettings`. Подписки: `config:updated`, `overlay:hover`, `input:state`,
`input:move`, `input:wheel`, `cat:action`. Отдельно подписан на `input:char`
и передаёт его в `WorkBuddyCat.instance.raw.setChar(...)` — чипы с символами и
бейдж раскладки.

`subscribe()` учитывает гонку: `listen()` асинхронен, и если подписка
отменена до resolve — unlisten вызывается сразу.

## overlay.js — логика окна

**Применение конфига (`applyConfig`)**: класс `interactive` на `<body>`,
окрас (`coat` / `customCoat`), все цвета и поведенческие флаги через
`cat.set(...)`, затем `cat.setPrivacy(privacy)`. Стартовый конфиг —
`api.getState().then(...)`, далее — подписка `config:updated`.

**Прозрачность (`updateOpacity`)**:

```
base  = clamp(opacity / 100, 0.3, 1)
fade  = clamp(hoverOpacity / 100, 0.05, 0.8)
итог  = interactive                    ? base
      : hovered && hoverFade           ? min(base, fade)
      : base
```

`hovered` приходит из `overlay:hover` (бэкенд, период проверки 120 мс); при
переходе в interactive hover сбрасывается.

**Перетаскивание**: `pointerdown` (только ЛКМ, только в interactive, не по
кнопкам панели) → ждём сдвиг > 6 px или сразу по ручке `✥ Drag` →
`document.body.dragging` + `cat.raw.releasePet()` (не смешивать поглаживание и
драг) + `api.dragStart()`; на каждый `pointermove` — `api.dragMove()`;
`pointerup/cancel` → `api.dragEnd()`. Вся геометрия считается на бэкенде
([`main.md`](main.md)); окно клампится в рабочую область монитора, офсеты
пересчитываются под текущий якорь.

**Кнопки панели**: `Lock` → `lock_overlay` (interactive=false),
`⚙` → `open_settings`.

**Мостик ввода в кота**:

- `input:state` → `cat.raw.setInput(new Set(keys), new Set(buttons))` —
  глобальный ввод с хуков;
- `input:move` → `cat.raw.lookAt(nx, ny)` (взгляд по всему экрану; работает
  только при `everywhere: true`); если курсор вне окна или не interactive —
  дополнительно `cat.raw.mouseMoved()` (вздрагивание ушей/мыши);
- `input:wheel` → `cat.raw.wheel(dir)`;
- `cat:action` (`sleep`/`stare` от кнопок настроек) → `cat.sleep()` /
  `cat.stare()`.
