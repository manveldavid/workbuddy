# WorkBuddy — документация

Десктоп-питомец для Windows 10/11: прозрачный always-on-top кот (three.js/WebGL),
следит глазами за курсором, бьёт лапой по клавишам, показывает нажатия чипами с
именами клавиш или реально введёнными символами, показывает бейдж раскладки.
Tauri v2, один portable-бинарь, без установки и без трея — окно настроек
единственная точка выхода.

- **Версия:** 1.0.1 · **Стек:** Rust 2024 + Tauri 2.13 + WebView2, JS + three.js r128
- **Лицензия:** MIT (плейсхолдеры в `LICENSE.txt` не заполнены)

## Возможности

- прозрачный overlay поверх всех окон, click-through по умолчанию, перетаскивание в Drag mode
- реакции на клавиатуру: лапа + подсветка клавиши + чип с именем или введённым символом
- слежение глаз за курсором по всему экрану, «работа» за мышью, поглаживание по голове
- бейдж раскладки (~80 языков ISO-кодом, hex прочих); символы любой системной раскладки работают без регистрации
- Privacy-режим: чипы и символы скрываются целиком, глаза кота закрываются
- якоря по 6 позициям, выбор монитора, hot-plug мониторов, масштаб 40–200 %, прозрачность 30–100 %
- сон по таймеру (1–120 мин), Sleep/Stare, idle-анимации (потягивание, зевота, умывание…)
- 15 пресетов окрасов + конструктор кастомных с сохранением/переименованием/импортом JSON
- портативность: конфиг `workbuddy.cfg` создаётся рядом с exe при первом сохранении;
  hot-reload конфига опросом раз в 200 мс

## Сборка

Rust stable ≥ 1.85 (edition 2024), тулчейн MSVC; WebView2 уже есть в Win 10/11.

```bash
cargo build --release   # target\release\workbuddy.exe
cargo run               # dev-режим (target\debug\)
cargo test              # юнит-тесты config / vkmap / feed
```

Фронтенд-билда нет: `tauri.conf.json` указывает `frontendDist: "src"` — webview
грузит ассеты прямо из `src/`.

## Карта документации

```
docs/
├── README.md              — этот файл: обзор, сборка
├── architecture.md        — архитектура: процесс, потоки, окна, якоря, IPC (команды и события)
├── config-reference.md    — схема workbuddy.cfg: поля, дефолты, диапазоны, семантика мерджа
├── limitations.md         — известные ограничения и особенности
└── src/                   — по модулям кода (зеркало src/)
    ├── main.md            — main.rs: входная точка, окна, фоновые потоки
    ├── config.md          — config.rs: модель конфига, мерж, save/load, тесты
    ├── feed.md            — feed.rs: модель ввода и FeedAggregator
    ├── hook_win32.md      — hook_win32.rs: LL-хуки, определение символа и раскладки
    ├── vkmap.md           — vkmap.rs: виртуальные клавиши → KeyboardEvent.code
    ├── overlay.md         — overlay.html + overlay.js + tauri-adapter.js
    ├── settings.md        — settings.html/js/css + settings-adapter.js
    ├── workbuddy.md       — workbuddy.js: обёртка WorkBuddyCat, пресеты окрасов
    └── workbuddycat.md    — workbuddycat.js: ядро рендера кота
```

Порядок чтения для нового разработчика: `architecture.md` → `src/main.md` →
`src/workbuddycat.md` → `config-reference.md` → остальное по мере надобности.
