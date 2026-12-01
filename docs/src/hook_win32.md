# hook_win32.rs — глобальный захват ввода (Windows)

Реализация `InputSource` на низкоуровневых хуках. Компилируется только под
`#[cfg(windows)]` (модуль `win32`).

## Потоки и запуск

`Win32InputSource { thread, feeder, thread_id }`, `start(on_event)`:

1. **hook-поток** — `run_hook`: `SetWindowsHookExW(WH_KEYBOARD_LL)` +
   `SetWindowsHookExW(WH_MOUSE_LL)`, затем message-loop `GetMessageW`.
   Обоим хукам `hMod = None` (замкнутый контекст, хук в собственном потоке).
   Остановка — `PostThreadMessageW(thread_id, WM_QUIT)` из `stop()`, после —
   `join` обоих потоков и `free()` хуков.
2. Готовность синхронизируется каналом `ready`: поток шлёт свой
   `GetCurrentThreadId()` или `0` при неудаче установки хуков.
3. **feeder-поток** — читает `InputEvent` из mpsc; для key-down вызывает
   `resolve_char` и заполняет `ch`/`layout_id`, затем отдаёт в `on_event`.
   Резолв символа делается здесь, а не в хуке, чтобы не замедлять ввод.

`hook_proc` только декодирует событие и кладёт его в канал, всегда вызывая
`CallNextHookEx` — ввод никогда не блокируется и не задерживается.

## Определение символа и раскладки — `resolve_char(vk, scan)`

Вызывается на каждое key-down в feeder-потоке:

1. `GetForegroundWindow()` → если окно нет — `('\0', 0)`;
2. `GetWindowThreadProcessId(hwnd)` → `GetKeyboardLayout(thread_id)` —
   **раскладка именно foreground-приложения**, а не процесса;
3. состояние модификаторов: Shift/Ctrl/Alt через `GetAsyncKeyState` (бит 0x8000),
   CapsLock через `GetKeyState` (бит toggle 0x01);
4. `ToUnicodeEx(vk, scan, &state, buf, 0, hkl)` → первый UTF-16-юнит → `char`
   (не удалось → `'\0'`);
5. возвращает `(символ, HKL как u32)` — HKL уходит в `input:char`, фронтенд
   берёт `layoutId & 0xffff` для бейджа раскладки
   ([`workbuddycat.md`](workbuddycat.md)).

Следствия:

- **любая системная раскладка работает без регистрации** (казахская,
  немецкая и т.д.) — символ приходит из ОС; отдельного списка раскладок в
  приложении нет;
- символы вне BMP (эмодзи) и multi-char результаты (мёртвые клавиши, IME)
  не попадают на чипы — берётся один UTF-16-юнит.

## Декодирование — `decode(message, lparam)`

| Сообщение | Событие |
|---|---|
| `WM_KEYDOWN` / `WM_SYSKEYDOWN` | `Key { down: true, vk, scan, injected }` |
| `WM_KEYUP` / `WM_SYSKEYUP` | `Key { down: false, ... }` |
| `WM_MOUSEMOVE` | `Mouse::Move { pt }` |
| `WM_LBUTTON*` / `WM_RBUTTON*` / `WM_MBUTTON*` | `Mouse::Button { Left/Right/Middle }` |
| `WM_MOUSEWHEEL` | `Mouse::Wheel { delta = HIWORD(mouseData) as i16 }` |

`injected` = бит `LLKHF_INJECTED` из `KBDLLHOOKSTRUCT.flags`; флаг
сохраняется, но фильтрации нет — программный ввод анимируется как настоящий.

## Прочее

- Канал `SENDER` — thread-local (`RefCell<Option<mpsc::Sender>>`), хук-процедура
  шлёт только если канал жив.
- Повторный `start()` на работающем источнике → `Err("already running")`.
- Неудача установки любого из хуков → освобождение второго и
  `Err("SetWindowsHookExW failed")`.
