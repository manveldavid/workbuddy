# workbuddy.js — обёртка WorkBuddyCat

Тонкий слой над `createCat` ([`workbuddycat.md`](workbuddycat.md)), общий для
обеих страниц. Экспортирует `window.WorkBuddyCat = { mount, COATS, PATTERNS }`
и хранит последний экземпляр в `WorkBuddyCat.instance` (адаптеры используют его
для `setChar`).

## COATS — 15 пресетов окрасов

`tuxedo, orange, tabby, calico, siamese, black-gold, black-green, black-blue,
white, blue, gray-white, orange-white, tortie, cream, silver`.

Каждый пресет: `{ id, name, swatch (для чипа в настройках), defaults (spec) }`.
Это **UI-имена**; внутренние имена окрасов в `workbuddycat.js` — на китайском
(наследие исходного прототипа), соответствие по `id`.

`PATTERNS = ['solid', 'bicolor', 'tabby', 'tabbyWhite', 'calico']` — whitelist
паттернов кастомных окрасов (зеркало `sanitize_spec` в `config.rs`).

## mount(el, opts)

- Требует `THREE` и `createCat`; при недоступности WebGL возвращает `null`
  (настройки показывают «WebGL is not available»).
- Если `listenTo` передан (превью настроек) — вешает **локальные** DOM-слушатели
  вместо глобального ввода: `keydown` (игнорируя Ctrl/Meta-комбо),
  `keyup`, `blur` (сброс), `pointerdown/up/move` вне элемента, `wheel`.
  В overlay `listenTo` не передаётся — источник истины глобальные хуки
  через `setInput`.
- `autoDemo: true` (и нет `prefers-reduced-motion`) — запускает демо-печать
  случайных клавиш из `DEMO_KEYS` с паузой, как только пользователь сам
  что-то нажал.
- Прокидывает `sleepMinutes / outline / holdKeys` в `createCat` при маунте,
  остальное — через `setOptions`.

## API экземпляра

| Метод | Действие |
|---|---|
| `set(o)` | `setOptions` с нормализацией `customCoat` (`normalizeCustom`: `#rgb` → `#rrggbb`, неизвестный паттерн → `solid`) |
| `setCoat(id)` / `setCustomCoat(spec)` | пресет / кастомный окрас |
| `setPrivacy(on)` | `cat.setSecure(on)` — privacy-режим |
| `press(code, ms)` | эмулировать нажатие (демо) |
| `sleep()` / `stare()` | форсировать сон / пристальный взгляд |
| `startDemo()` / `stopDemo()` | демо-печать |
| `pause(bool)` | пауза рендер-цикла (скрытая вкладка/окно) |
| `state()` | строка состояния: `sleeping / petting / typing / mouse / idle` |
| `destroy()` | полная очистка (listeners, canvas, dispose) |
