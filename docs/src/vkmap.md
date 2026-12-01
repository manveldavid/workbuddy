# vkmap.rs — виртуальные клавиши → KeyboardEvent.code

Одна функция: `vk_to_code(vk: u32) -> Option<&'static str>` — маппинг
виртуальных клавиш Windows в коды `KeyboardEvent.code` (те же имена, что
использует браузер и JS-часть кота).

## Покрытие (66 кодов)

| VK | Коды |
|---|---|
| `0x08, 0x09, 0x0D, 0x1B, 0x14, 0x20` | `Backspace, Tab, Enter, Escape, CapsLock, Space` |
| `0x21–0x24, 0x2D, 0x2E` | `PageUp, PageDown, End, Home, Insert, Delete` |
| `0x25–0x28` | стрелки `Arrow*` |
| `0x30–0x39` | `Digit0–9` |
| `0x41–0x5A` | `KeyA–KeyZ` |
| `0x5B, 0x5C` | `MetaLeft, MetaRight` (Win) |
| `0x60–0x69` | `Numpad0–9` |
| `0x6A–0x6F` | `NumpadMultiply/Add/Subtract/Decimal/Divide` |
| `0x70–0x7B` | `F1–F12` |
| `0x90` | `NumLock` |
| `0x10, 0xA0 / 0xA1` | `ShiftLeft` (обе) / `ShiftRight` |
| `0x11, 0xA2 / 0xA3` | `ControlLeft` (обе) / `ControlRight` |
| `0x12, 0xA4 / 0xA5` | `AltLeft` (обе) / `AltRight` |
| `0xBA–0xC0` | `Semicolon, Equal, Comma, Minus, Period, Slash, Backquote` |
| `0xDB–0xDE` | `BracketLeft, Backslash, BracketRight, Quote` |

Особенности:

- «Левые» VK-коды модификаторов (`0x10/0x11/0x12`) склеиваются с расширенными
  (`0xA0–0xA5`): общий VK без флага extended трактуется как левая клавиша.
- Неизвестный VK → `None`; агрегатор (`feed.rs`) такие события полностью
  игнорирует.

## Юнит-тесты (6)

- `every_cat_js_code_is_reachable` — каждый из 66 кодов, «знаемых» JS-моделью
  клавиатуры (`workbuddycat.js`), достижим хотя бы от одного VK: контракт
  синхронности Rust-таблицы и JS-клавиатуры.
- `spot_checks`, `function_keys_f1_f12`, `navigation_keys`, `numpad_keys`,
  `digits_and_letters_ranges`, `left_right_modifier_pairs` — точечные проверки,
  включая `vk_to_code(0xE7) == None` (неизвестный).
