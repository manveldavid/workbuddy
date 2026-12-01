# feed.rs — модель ввода и агрегатор

Транспортно-независимая модель ввода: общие типы для любой ОС и агрегатор,
превращающий поток событий в состояние «что нажато» + нормализованные движения.

## Типы

```rust
KeyEvent  { down, vk, scan, injected, ch, layout_id }
MouseEventKind::Move { x, y } | Button { button, down } | Wheel { delta }
InputEvent::Key(KeyEvent) | Mouse(MouseEventKind)
MouseButton::Left | Right | Middle
```

- `ch` / `layout_id` заполняет feeder-поток в `hook_win32.rs` (см.
  [`hook_win32.md`](hook_win32.md)); в событии из хука они нулевые.
- `injected` — флаг `LLKHF_INJECTED` (программный ввод); **не фильтруется**.

## Трейт InputSource

```rust
pub trait InputSource {
    fn start(&mut self, on_event: EventCallback) -> Result<(), String>;
    fn stop(&mut self);
}
```

Единственная реализация — `Win32InputSource`; точка расширения для будущего
порта на Linux/X11.

## FeedAggregator

`on_event(event, bounds, gate_buttons) -> (Option<FeedMsg>, Option<FeedMsg>)`
— основной плюс опциональный «extra» (символ клавиши):

| Событие | Основное сообщение | Extra |
|---|---|---|
| Key down/up (VK известен) | `State` — множество нажатых кодов | при down и `ch != '\0'` → `Char { code, ch, layout_id }` |
| Key (VK неизвестен) | `None` | — |
| Mouse button down (`gate_buttons=false`) | `State` (кнопки) | — |
| Mouse button down (`gate_buttons=true`) | `None` (release всегда проходит) | — |
| Mouse move | `Move { nx, ny, inside }` | — |
| Wheel (дельта ≠ 0) | `Wheel { dir }` | — |

Детали:

- Нажатые клавиши и кнопки держатся в `BTreeSet<&'static str>` —
  детерминированный (лексикографический) порядок в JSON-полезной нагрузке.
- `nx/ny` — позиция курсора, нормализованная в `[-1, 1]` относительно bounds
  окна overlay; `inside` — попадание в bounds. Деление защищено от нулевых
  bounds (`bw.max(1)`).
- Повторный key-down без up эмитит `State` снова (идемпотентно для множества).
- `reset()` очищает множества (например при потере фокуса).

`FeedMsg::State/Move/Wheel/Char` — то, что `main.rs` сериализует в каналы
`input:*`.

## Юнит-тесты (18)

Добавление/удаление клавиш, повторные down, key-up без down, unknown VK без
роста множества, символы (в т.ч. кириллица `ж` с `layout_id = 0x0419`),
injected не фильтруются, детерминированный порядок, gate кнопок (down gated,
up — нет), смешивание клавиш и кнопок, wheel (только ненулевая дельта),
нормализация move в окно и за его пределами, zero-sized bounds, reset.
