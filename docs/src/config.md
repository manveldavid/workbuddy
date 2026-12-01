# config.rs — модель конфига

Модель, нормализация, сохранение/загрузка `workbuddy.cfg`.
Справочник полей файла — [`../config-reference.md`](../config-reference.md).

## Структура

```rust
Config {
    overlay: OverlayConfig,   // enabled, interactive, monitorId, anchor, offsets,
                              // allowOverTaskbar, scale, opacity, hoverFade, hoverOpacity
    cat:     CatConfig,       // coat, customCoat(+Name), цвета-оверрайды, поведение,
                              // privacy, sleepMinutes
    ui:      UiConfig,        // bg, autoDemo
    custom_coats: Vec<CustomCoat>,  // { id, name, spec: Value }
}
```

`CustomCoat.spec` хранится как `serde_json::Value`, но проходит `sanitize_spec`
при любом попадании в конфиг.

Поля `camelCase` в JSON ↔ `snake_case` в Rust (`#[serde(rename_all)]`).
Флаги `startWithWindows` (автозапуск не реализовывался) и `autoCheckUpdates`
(автообновление убрано из приложения намеренно) удалены из структуры; в файлах
старых версий эти поля просто игнорируются.

## Семантика мержа

`merge_config(base, raw) -> Config` — мердж секций поверх `base` с
JS-подобной семантикой (наследие прототипа):

- `js_truthy`: `null`/пустая строка/`0` → false, всё остальное → true;
  `hoverFade` — исключение: выключается только явным `Value::Bool(false)`.
- `js_number`: числа, строки (`"24"`), bool (`true` → 1), null → 0,
  непарсируемое → NaN; `js_number_or` заменяет NaN и 0 на fallback.
- `js_round(n) = (n + 0.5).floor()` — JS-стиль округления; `clamp_i32`
  округляет и зажимает: `scale` 40–200, `opacity` 30–100, `hoverOpacity`
  5–80, `sleepMinutes` 1–120.
- `anchor_of`: валидация по списку `VALID_ANCHORS` (6 значений), невалид →
  `bottom-right`.
- `display_id`: только конечное целое число.
- `string_of`: только настоящие строки, иначе значение из base.
- Секции мержатся «поле-за-полем» через `patched()` (base-секция, сериализованная
  в Map, поверх неё — поля патча), поэтому частичный патч не трогает остальные поля.

## Санитизация

- `normalize_hex(v)` — принимает `#rrggbb`/`#rgb` (регистр любой, пробелы
  допускаются), остальное → `""`; `#rgb` разворачивается удвоением цифр.
- `sanitize_spec(raw)` — нормализация spec кастомного окраса:
  - паттерн из whitelist `solid|bicolor|tabby|tabbyWhite|calico`, иначе `solid`;
  - поля по паттерну: базовые `fur, ear, tail, inner, eyeLeft, eyeRight` всегда;
    `white` — для `bicolor|tabbyWhite`; `stripe` — для `tabby|tabbyWhite`;
    `spotA/spotB` — для `calico`;
  - каждый hex проходит `normalize_hex`, пустые выбрасываются;
  - отсутствующий `fur` → `#a08a6c` (`FUR_FALLBACK`).

## Обновление из UI

`apply_update(current, patch)`:
1. сериализует `current` в JSON;
2. мержит секции `overlay`/`cat`/`ui` из патча поверх (поля заменяются);
3. `customCoats` (если массив) заменяется целиком;
4. прогоняет результат через `merge_config(&Config::default(), ...)` — все
   clamp'ы и санитизация применяются к итогу.

## Файл

- `config_path()` — `workbuddy.cfg` рядом с `current_exe()` (fallback — просто
  имя файла в cwd).
- `load(path)` — читает и мержит поверх дефолта; ошибка чтения/парсинга →
  дефолт. Всегда форсирует `overlay.interactive = false`.
- `save(path, config)` — клонирует конфиг, форсирует `interactive = false`,
  пишет pretty JSON в `workbuddy.cfg.tmp`, затем `rename` (атомарно).

## Юнит-тесты (13)

Дефолты; JS-клампы чисел (`numeric_clamps_follow_js`); strict-false
`hoverFade`; валидация якоря; частичный патч сохраняет остальные поля;
фильтрация и санитизация `customCoats`; `normalize_hex`; `sanitize_spec`;
`apply_update_preserves_untouched_fields`; загрузка полного «оригинального»
конфига (с форсированием `interactive = false`); битый/отсутствующий файл →
дефолты; roundtrip save→load; запись в путь-директорию → ошибка.
