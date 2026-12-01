# settings — окно «settings» (settings.html + settings.js + settings.css + settings-adapter.js)

Обычное окно настроек 1020×760. Закрытие окна завершает приложение (см.
[`main.md`](main.md)). Слева — живое превью кота (тот же `WorkBuddyCat.mount`),
получающее `input:state` / `input:char`, т.е. печатающее синхронно с
пользователем; под ним статус (`typing… / using the mouse / being patted /
asleep / idle`, опрос раз в 300 мс) и быстрые кнопки:
**Hide/Show Overlay**, **Drag Mode/Lock**, **Sleep**, **Stare**.

## settings-adapter.js — `window.workBuddyDesktop`

Invoke-обёртки: `getState`, `getDisplays`, `updateConfig(patch)`,
`snapAnchor(anchor)`, `triggerAction(action)`. Подписки: `config:updated`,
`displays:updated`, `settings:visibility` (**мёртвый канал** — бэкенд не эмитит;
см. [`../limitations.md`](../limitations.md)), плюс `input:state`/`input:char`
заводятся в кота-превью.

## settings.html — секции панели

1. **Overlay (Always On Top)** — включение overlay, Drag/Interact mode,
   монитор (`ov-monitor`), сетка якорей 3×2, офсеты X/Y, «поверх таскбара»,
   масштаб (слайдер + пресеты S/M/L/XL), прозрачность, fade при наведении.
   *(Чекбокс «Start with Windows» удалён — флаг вырезан из проекта.)*
2. **Coat** — чипы пресетов и сохранённых кастомных окрасов
   (рендерит `renderCoatChips`).
3. **Custom coat** — конструктор: имя, паттерн, цветовые поля
   (`data-patterns` определяет, какие строки видны), Save as new / Save as
   copy / Cancel.
4. **Colours** — перекраски поверх окраса (глаза, клавиши, корпус, акцент и
   тело мыши) с кнопками reset + фон превью.
5. **Behaviour** — клавиатура/мышь/чипы/кейкапы/контур/удержание лапы/мышь
   слева/следование лап/privacy/авто-демо/таймер сна.
6. **Settings (JSON)** — textarea + Copy / Paste / Apply (Ctrl+Enter).

Вне панели: контекстное меню окраса (`#coatMenu`: Rename / Edit / Delete) и
модалка переименования (`#renameDialog`).

## settings.js — механика

**Применение настроек (`pushConfig`)**: оптимистичный локальный мерж патча в
`appConfig` → `desktop.updateConfig(patch)` → в ответ обновить `appConfig` и
`syncOverlayControls`. Эхо-событие `config:updated` (бэкенд рассылает конфиг и
сюда) подавляется флагом `suppressConfigSync`, чтобы не дёргать контролы,
которые сейчас редактирует пользователь.

**Мониторы**: `renderDisplays` пересобирает `<select>` из `displays:updated` /
`get_state`; `monitorId` не из списка → сброс на primary.

**Окрасы**:

- пресеты — из `WorkBuddyCat.COATS` (см. [`workbuddy.md`](workbuddy.md));
- кастомные — из `cfg.customCoats`; клик → `chooseCustomCoat` (применить +
  подготовить редактор), правый клик → контекстное меню:
  **Rename** (модалка, уникальность имен не обязательна), **Edit**
  (`startEditingCustomCoat` — режим правки существующего), **Delete**
  (удаление активного окраса → откат на `tuxedo`).
- Редактор: поля по паттерну (`updateVisibleColorRows`), живой превью на каждый
  ввод (`applyCustomPreview`), имена по умолчанию уникализируются
  (`uniqueDefaultName`: «Tuxedo Custom», «Tuxedo Custom 2», …).
- Свотч чипа (`swatchForSpec` + `dotBg`) строится из spec: conic-gradient для
  трёхцветных, linear-gradient для двухцветных.

**JSON-импорт/экспорт**:

- `buildPortableSettings` — экспорт **только отличий от дефолтов** (удобные
  «пресеты кота» для обмена);
- `applySettingsJson` — принимает как полный экспорт, так и «голый окрас»
  (`{fur, pattern, ...}`) или `{customCoat: {...}}`: spec санитизируется
  (`sanitizeCustomSpec` — зеркало Rust'овского `sanitize_spec`), при точном
  совпадении с существующим (`specsEqual`) переиспользуется, иначе добавляется
  с именем из JSON или `Imported Coat N`; `sleepMinutes` клампится 1–120
  (UI-слайдер до 30);
- ошибки JSON/неизвестный окрас — в строку статуса `#jsonStatus`.

**Старт**: `getState` → `renderDisplays` + `hydrateFromConfig` (коаты, цвета,
поведение, privacy, слайдеры). Пауза рендера превью: `visibilitychange`
документа (`cat.pause`) — подписка на мёртвый `settings:visibility` ни на что
не влияет.
