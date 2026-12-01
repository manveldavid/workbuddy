# workbuddy.cfg — справочник конфигурации

## Расположение и жизненный цикл

- Путь: **рядом с exe** (`config_path()`); в dev-режиме — `target/debug/`.
- Создаётся при первом сохранении настроек; до этого файла нет.
- Запись атомарная: `workbuddy.cfg.tmp` → `rename`.
- Поле `interactive` всегда пишется и читается как `false` — защита от
  «залипшего» Drag-режима после падения.
- Hot-reload: poller в `main.rs` проверяет mtime раз в 200 мс; правки внешним
  редактором применяются на лету (подробности — [`src/main.md`](src/main.md)).
- Предполагается portable-использование из пользовательской папки: в
  Program Files запись в каталог exe может быть запрещена.

## Дефолтный файл

Совпадает с `Config::default()` в `config.rs`:

```json
{
  "overlay": {
    "enabled": true,
    "interactive": false,
    "monitorId": null,
    "anchor": "bottom-right",
    "offsetX": 16,
    "offsetY": 16,
    "allowOverTaskbar": false,
    "scale": 100,
    "opacity": 100,
    "hoverFade": true,
    "hoverOpacity": 20
  },
  "cat": {
    "coat": "tuxedo",
    "customCoat": null,
    "customCoatName": "",
    "eyeColor": "",
    "keyColor": "",
    "boardColor": "",
    "mouseColor": "",
    "mouseBodyColor": "",
    "showKeyboard": true,
    "showMouse": true,
    "keyLabels": true,
    "capLetters": false,
    "outline": false,
    "holdKeys": true,
    "leftMouse": false,
    "followKeys": true,
    "privacy": false,
    "sleepMinutes": 5
  },
  "ui": { "bg": "#ffd978", "autoDemo": false },
  "customCoats": []
}
```

## overlay

| Поле | Тип | Дефолт | Диапазон / значения | Смысл |
|---|---|---|---|---|
| `enabled` | bool | `true` | — | показывать overlay |
| `interactive` | bool | `false` | — | Drag-режим (отключает click-through); принудительно false при load/save |
| `monitorId` | i64 \| null | `null` | FNV-хэш имени монитора | `null` = primary |
| `anchor` | string | `bottom-right` | `top-left, top-center, top-right, bottom-left, bottom-center, bottom-right` | точка привязки |
| `offsetX` / `offsetY` | i32 | 16 / 16 | — | отступ от якоря, логические px |
| `allowOverTaskbar` | bool | `false` | — | использовать весь монитор вместо рабочей области |
| `scale` | i32 | 100 | 40–200 | масштаб, % (базовые 320×272) |
| `opacity` | i32 | 100 | 30–100 | общая прозрачность |
| `hoverFade` | bool | `true` | — | приглушать при наведении курсора (выключается только явным `false`) |
| `hoverOpacity` | i32 | 20 | 5–80 | прозрачность при hover |

## cat

| Поле | Тип | Дефолт | Смысл |
|---|---|---|---|
| `coat` | string | `tuxedo` | id окраса или `custom` |
| `customCoat` | object \| null | `null` | spec окраса (см. ниже); обязателен при `coat: "custom"` |
| `customCoatName` | string | `""` | имя кастомного окраса |
| `eyeColor` | hex \| `""` | `""` | перекраска глаз для любого окраса |
| `keyColor` | hex \| `""` | `""` | цвет подсветки нажатой клавиши |
| `boardColor` | hex \| `""` | `""` | цвет корпуса клавиатуры |
| `mouseColor` | hex \| `""` | `""` | акцент мыши (колесо) |
| `mouseBodyColor` | hex \| `""` | `""` | тело мыши |
| `showKeyboard` / `showMouse` | bool | `true` | видимость девайсов |
| `keyLabels` | bool | `true` | чипы с именами клавиш |
| `capLetters` | bool | `false` | буквы/символы на кейкапах |
| `outline` | bool | `false` | светлый контур (для тёмных фонов) |
| `holdKeys` | bool | `true` | держать лапу на зажатой клавише |
| `leftMouse` | bool | `false` | мышь слева от кота |
| `followKeys` | bool | `true` | лапы следуют за клавишами |
| `privacy` | bool | `false` | privacy-режим ([`src/workbuddycat.md`](src/workbuddycat.md)) |
| `sleepMinutes` | i32 | 5 | 1–120, минут без ввода до сна |

## ui

| Поле | Тип | Дефолт | Смысл |
|---|---|---|---|
| `bg` | hex | `#ffd978` | фон превью в настройках |
| `autoDemo` | bool | `false` | автопечать в превью настроек |

## customCoats

Массив `{id, name, spec}`. `spec` — объект `{pattern, fur, ...}`; состав полей
зависит от паттерна:

| Паттерн | Дополнительные поля |
|---|---|
| `solid` | — |
| `bicolor` | `white` |
| `tabby` | `stripe` |
| `tabbyWhite` | `white`, `stripe` |
| `calico` | `spotA`, `spotB` |

`ear / tail / inner / eyeLeft / eyeRight` допустимы всегда. При загрузке spec
санитизируется (`sanitize_spec`): невалидный паттерн → `solid`, невалидный hex →
поле выбрасывается, отсутствующий `fur` → `#a08a6c`.

## Прочее

Флаги `startWithWindows` и `autoCheckUpdates` удалены из проекта: чекбокс
«Start with Windows» убран за ненадобностью (автозапуск никогда не был
реализован), автообновление убрано из приложения намеренно. Старые конфиги
с этими полями загружаются без ошибок — поля просто игнорируются.

## Семантика мержа (`merge_config`)

Сознательно повторяет JS-поведение исходного прототипа:

- **bool**: любое непустое значение (`"true"`, `1`, `"x"`) → `true`; отсутствует
  → дефолт. Исключение: `hoverFade` выключается только явным `false`.
- **числа** парсятся как JS (`js_number`: числа, строки, bool, null) и
  округляются как JS (`js_round = (n + 0.5).floor()`), затем клампятся:
  `scale` 40–200, `opacity` 30–100, `hoverOpacity` 5–80, `sleepMinutes` 1–120.
- **anchor** валидируется по списку из 6 значений, невалид → `bottom-right`.
- **hex** (`normalize_hex`): только `#rrggbb` / `#rgb`; остальное → `""`.
- Частичный патч (например `{"overlay":{"scale":150}}`) не трогает остальные
  поля — мерж идёт поверх дефолта/текущего значения.

Патч от окна настроек проходит `apply_update(current, patch)`: секции
`overlay`/`cat`/`ui` мержатся поверх, `customCoats` заменяется целиком, затем
весь результат прогоняется через `merge_config`.
