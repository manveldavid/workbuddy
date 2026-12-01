# WorkBuddy

Десктоп-питомец: прозрачный always-on-top кот (three.js/WebGL) — следит глазами за
курсором и реагирует на клавиатуру: бьёт лапой по кейкапам, показывает нажатия чипами,
понимает раскладки RU/EN (кириллица на чипах и кейкапах, бейдж раскладки).
Tauri v2, один бинарь, portable, без трея — окно настроек единственная точка выхода.

## Возможности

- прозрачный overlay поверх всех окон, click-through; перетаскивание в Drag mode
- реакции на клавиши: лапа + чип с именем клавиши/символом
- Privacy: чипы (имена и символы) скрыты целиком, глаза остаются открытыми
- якоря по углам экрана, мультимонитор, hover-fade, таймер сна, Sleep/Stare
- портативность: ничего не устанавливает и не создаёт папок рядом с exe;
  конфиг `workbuddy.cfg` появляется рядом только при первом сохранении настроек,
  профиль WebView2 живёт в `%LOCALAPPDATA%\com.workbuddy.cat.desktop`

## Сборка

Требуется Rust (edition 2024, свежий stable).

Windows: тулчейн MSVC; рантайм WebView2 уже есть в Windows 10/11.

    cargo build --release

Бинарь: `target\release\workbuddy.exe`. Быстрый запуск в dev-режиме: `cargo run`.

Linux (X11): нужны пакеты webkit/gtk и X11-разработка (Ubuntu):

    sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev \
        libx11-dev libxkbcommon-dev libxkbcommon-x11-dev

    cargo build --release

Бинарь: `target/release/workbuddy`. Приложение само переключает GDK на X11
(`GDK_BACKEND=x11`, можно переопределить своей переменной окружения); в
Wayland-сессии глобальный захват ввода невозможен, поэтому X11 обязателен.
Конфиг `workbuddy.cfg`, как и в Windows, создаётся рядом с бинарем.

## Структура

Всё плоско в `src/`: Rust (main, config, vkmap, feed, hook_win32, hook_x11) и
ассеты webview (overlay/settings html+css+js, адаптеры, three.min.js,
workbuddy.js/css, workbuddycat.js — рендер кота). Конфиг `tauri.conf.json`,
capabilities и иконка — инлайном/в корне.

## Ограничения

Windows 10/11 — глобальный захват ввода сделан на Win32-хуках. Linux — на XRecord
(X11): нужен X11-сеанс, Wayland не поддерживается (композитор не отдаёт глобальный
ввод). WSLg для проверки захвата не годится: XWayland не отдаёт ввод в XRecord
(превью в настройках работает на локальных DOM-событиях и это не показатель).
