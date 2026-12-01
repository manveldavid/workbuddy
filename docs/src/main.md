# main.rs — входная точка

Точка входа и «клей» приложения: builder Tauri, регистрация команд,
создание окон, запуск фоновых потоков. Общая картина —
[`../architecture.md`](../architecture.md).

## Состояние

```rust
struct AppState(
    Mutex<Config>,            // текущий конфиг
    Mutex<String>,            // «последний виденный» сериализованный снапшот (hot-reload)
    Mutex<bool>,              // курсор над overlay (hover)
    Mutex<Option<DragStart>>, // точка старта перетаскивания
);
```

`DragStart { cursor, x, y, w, h }` — позиция курсора и геометрия окна на момент
`drag_start`.

## Ключевые функции

- **`apply_bounds(app, config)`** — размер окна `320×272 × scale` и позиция по
  якорю/монитору/офсетам (формулы в [`../architecture.md`](../architecture.md)).
- **`apply_interaction_state`** — включить/выключить click-through
  (`set_ignore_cursor_events`); при блокировке сбрасывает hover и гасит
  `overlay:hover`.
- **`apply_overlay_visibility`** — показать/скрыть overlay по `overlay.enabled`.
- **`monitor_id(monitor)`** — стабильный ID: FNV-1a-хэш имени монитора,
  обрезанный до 53 бит (`0x1fffffffffffff`), чтобы влезать в f64 без потерь.
- **`displays_list(window)`** — список мониторов: id, label
  (`Display N (Primary) — W×H`), bounds и рабочая область.
- **`save_seen(state, config)`** — сохранить конфиг в файл + обновить снапшот в
  памяти одной операцией (всегда с `interactive = false`).

## Команды (invoke)

Полные таблицы команд и каналов — [`../architecture.md`](../architecture.md).
Особенности реализации:

- **`config_update(patch)`** — `apply_update` из `config.rs`, затем
  `save_seen` → `apply_bounds` → `apply_overlay_visibility` → broadcast
  `config:updated` в оба окна; возвращает новый конфиг.
- **`snap_anchor(anchor)`** — только валидные якоря; офсеты сбрасываются:
  center → `offsetX = 0`, иначе `offsetX = 16`; `offsetY = 16`.
- **`drag_*`** — разрешены только в `interactive`. `drag_end`: определяет
  монитор по центру окна (`monitor_from_point`), клампит позицию в рабочую
  область и **конвертирует позицию обратно в offsetX/offsetY относительно
  текущего якоря** (деление на scale-factor монитора).
- **`lock_overlay`** — принудительно `interactive = false` (кнопка Lock в
  overlay-панели).

## `on_window_event`

`CloseRequested` для окна `settings` → `app.exit(0)`. Трея нет, окно настроек —
единственная точка выхода.

## `setup` — окна и потоки

1. Загрузить конфиг (`config::load`), положить в `AppState` вместе со снапшотом.
2. Создать окно `main` (overlay): прозрачное, без декораций/тени, always-on-top,
   skip taskbar, `focusable(false)`, visible on all workspaces, затем сразу
   `set_ignore_cursor_events(true)`.
3. Создать окно `settings` (1020×760, min 740×540).
4. `apply_bounds` + `apply_overlay_visibility` по стартовому конфигу.
5. **input-поток** (`thread::spawn`): `Win32InputSource::start(callback)`;
   callback:
   - троттлит `Mouse(Move)` до одного события в 100 мс;
   - пропускает события, если окно `main` скрыто;
   - для `Move` передаёт bounds окна (позиция+размер) в агрегатор;
   - `FeedAggregator::on_event(event, bounds, gate_buttons=false)`;
   - рассылка: `input:state` (main+settings), `input:move` (main, hover-check с
     периодом 120 мс и эмитом `overlay:hover` при смене), `input:wheel` (main),
     `input:char` (main+settings);
   - засыпает на `thread::park()` — хуки держат поток сообщений живым.
6. **poller-поток**: цикл каждые 200 мс:
   - сериализует `displays_list`, сравнивает с прошлой сигнатурой; при изменении
     — `apply_bounds` по текущему конфигу + `displays:updated` в настройки;
   - сравнивает mtime `workbuddy.cfg`; при изменении читает файл, мержит
     (`merge_config(&Config::default(), &parsed)`), сверяет со снапшотом
     `AppState.1` (совпало → это собственная запись, пропустить), иначе
     обновляет состояние, применяет bounds/видимость и рассылает
     `config:updated`.

## Юнит-тесты

В самом `main.rs` тестов нет — логика вынесена в `config.rs` / `feed.rs` /
`vkmap.rs`, где она и покрывается.
