# Архитектура

Один процесс Tauri с двумя webview-окнами; ввод захватывается глобальными
Win32-хуками в фоновых потоках и рассылается в webview'ы событиями.

```
                ┌────────────────────────── один процесс Tauri ──────────────────────────┐
                │                                                                        │
 Win32 LL-хуки  │  hook-поток        feeder-поток        input-поток                     │
 keyboard+mouse │  WH_KEYBOARD_LL    ToUnicodeEx         FeedAggregator ── emit ──┐      │
      │         │  WH_MOUSE_LL   ─►  (ch, layoutId) ─►   состояние клавиш          │      │
      │         │  GetMessageW        mpsc              нормализация move          │      │
      ▼         │                                                   ▲              │      │
   система      │  poller-поток: мониторы + mtime workbuddy.cfg     │              ▼      │
                │  (опрос 200 мс, hot-reload конфига)               │      ┌────────────┐ │
                │                                                   │      │  webview   │ │
 Пользователь ──┼───────────────────────────────────────────────────┘      │  «main»    │ │
 (клавиши/мышь) │                                                          │ overlay.js │ │
                │  invoke: drag_*, config_update, snap_anchor,             └────────────┘ │
                │          lock_overlay, trigger_action, …                        ▲       │
                │                                                          ┌────────────┐ │
                │                                                          │  webview   │ │
                │                                                          │ «settings» │ │
                │                                                          │settings.js │ │
                │                                                          └────────────┘ │
                └────────────────────────────────────────────────────────────────────────┘
```

Подробности по каждому участнику — в модулях [`src/`](src/):
[`main.md`](src/main.md), [`hook_win32.md`](src/hook_win32.md),
[`feed.md`](src/feed.md), [`workbuddycat.md`](src/workbuddycat.md).

## Фоновые потоки

| Поток | Роль |
|---|---|
| hook | ставит `WH_KEYBOARD_LL` + `WH_MOUSE_LL`, крутит `GetMessageW`; события уходят в mpsc-канал, `CallNextHookEx` вызывается всегда — ввод никогда не блокируется и не тормозится |
| feeder | берёт key-down из канала и достаёт символ + ID раскладки foreground-окна (`ToUnicodeEx` + `GetKeyboardLayout`) |
| input | держит `FeedAggregator`, троттлит mouse-move до 100 мс, считает hover с периодом 120 мс, рассылает `input:*` / `overlay:hover`; спит на `thread::park()` |
| poller | раз в 200 мс: изменение списка мониторов → `apply_bounds` + `displays:updated`; изменение mtime `workbuddy.cfg` → перечитать конфиг, разослать `config:updated` |

Защита hot-reload от петли: каждая собственная запись конфига запоминает
сериализованный снапшот (`AppState.1`); если перечитанный файл совпал со
снапшотом — это своя запись, события не рассылаются.

## Окна

Оба окна создаются вручную в `setup` (в `tauri.conf.json` массив `windows` пуст).

| | `main` (overlay) | `settings` |
|---|---|---|
| URL | `overlay.html` | `settings.html` |
| Размер | 320×272 логических (× масштаб из конфига) | 1020×760, min 740×540 |
| Оформление | прозрачное, без рамки и тени, skip taskbar | обычное окно «WorkBuddy — Settings» |
| Поведение | always-on-top, visible on all workspaces, не фокусируемое | обычное фокусируемое |
| Курсор | click-through (`set_ignore_cursor_events(true)`), кроме Drag mode | — |

Закрытие окна настроек (`CloseRequested`) завершает приложение (`app.exit(0)`).
Трея нет — окно настроек единственная точка выхода.

## Якоря, мониторы и масштабирование

- Размер окна: логические `320×272 × scale`, физический = логический ×
  scale-factor монитора.
- Область привязки: весь монитор при `allowOverTaskbar`, иначе рабочая область
  (без таскбара).
- Позиция считается от выбранного угла/центра области + офсет × factor, затем
  клампится в область.
- `monitorId` — FNV-1a-хэш имени монитора (обрезан до 53 бит, чтобы без потерь
  влезать в f64/JSON): стабилен между запусками, но «слеп» к переименованию.
  Если монитор исчез — fallback на primary.
- Опрос мониторов раз в 200 мс: при изменении набора/разрешения конфиг
  переприменяется, в настройки уходит `displays:updated`.
- Ручное перетаскивание (`drag_end`) переключает `monitorId` на монитор, где
  оказался центр окна, клампит позицию и пересчитывает offsetX/offsetY
  относительно текущего якоря — якорь сохраняется, меняются только офсеты.

## IPC: Tauri-команды

Определены в `main.rs`, вызываются из JS через `invoke` (см.
[`src/overlay.md`](src/overlay.md), [`src/settings.md`](src/settings.md)).
Capabilities: только `core:event:default` — кастомные команды в Tauri v2 прав не требуют.

| Команда | Аргументы | Действие |
|---|---|---|
| `get_state` | — | `{config, displays, isPackaged: true}` — стартовое состояние |
| `get_displays` | — | актуальный список мониторов |
| `config_update` | `patch: Value` | мерж патча (`apply_update`), сохранение в файл, `apply_bounds` + видимость, broadcast `config:updated`; возвращает новый конфиг |
| `snap_anchor` | `anchor` | якорь из 6 валидных; сброс офсетов (center → x=0, иначе x=16; y=16); сохранение и broadcast |
| `trigger_action` | `action: "sleep" \| "stare"` | эмит `cat:action` в overlay |
| `drag_start` | — | зафиксировать курсор/позицию/размер окна (только в interactive) |
| `drag_move` | — | сдвинуть окно за курсором |
| `drag_end` | — | выбор монитора по центру окна, кламп, пересчёт офсетов, сохранить и broadcast |
| `lock_overlay` | — | `interactive = false`, применить и broadcast |
| `open_settings` | — | показать/фокуснуть окно настроек |

## IPC: каналы событий

Бэкенд → webview (`emit_to`):

| Канал | Окна | Payload |
|---|---|---|
| `config:updated` | main + settings | полный конфиг (после мерджа) |
| `displays:updated` | settings | список мониторов |
| `overlay:hover` | main | `bool` — курсор над overlay (для fade) |
| `input:state` | main + settings | `{keys: string[], buttons: string[]}` |
| `input:move` | main | `{nx, ny, inside}` — курсор нормализован к окну |
| `input:wheel` | main | `dir` (±120) |
| `input:char` | main + settings | `{code, char, layoutId}` |
| `cat:action` | main | `"sleep"` \| `"stare"` |

Подписка `settings:visibility` в `settings-adapter.js` — мёртвый канал:
бэкенд его никогда не эмитит (см. [limitations.md](limitations.md)).
