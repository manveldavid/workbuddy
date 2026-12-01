#![windows_subsystem = "windows"]

mod config;
mod feed;
#[cfg(windows)]
mod hook_win32;
#[cfg(target_os = "linux")]
mod hook_x11;
mod vkmap;

use std::fs;
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};

use serde_json::{Value, json};
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, WebviewUrl, WebviewWindowBuilder,
    WindowEvent,
};

use crate::config::{Config, apply_update, config_path, load, merge_config, save};
use crate::feed::{FeedAggregator, FeedMsg, InputEvent, InputSource, MouseEventKind};
#[cfg(windows)]
use crate::hook_win32::win32::Win32InputSource;
#[cfg(target_os = "linux")]
use crate::hook_x11::X11InputSource;

const BASE_W: f64 = 320.0;
const BASE_H: f64 = 272.0;

#[derive(Clone)]
struct DragStart {
    cursor: (i32, i32),
    x: i32,
    y: i32,
    w: i32,
    h: i32,
}

struct AppState(
    Mutex<Config>,
    Mutex<String>,
    Mutex<bool>,
    Mutex<Option<DragStart>>,
);

fn apply_bounds(app: &AppHandle, config: &Config) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let scale = config.overlay.scale.clamp(40, 200) as f64 / 100.0;
    let width = (BASE_W * scale).round();
    let height = (BASE_H * scale).round();
    let _ = window.set_size(LogicalSize::new(width, height));
    let Ok(monitors) = window.available_monitors() else {
        return;
    };
    let monitor = config
        .overlay
        .monitor_id
        .and_then(|id| monitors.iter().find(|m| monitor_id(m) == id).cloned())
        .or_else(|| window.primary_monitor().ok().flatten());
    let Some(monitor) = monitor else {
        return;
    };
    let factor = monitor.scale_factor();
    let position = monitor.position();
    let size = monitor.size();
    let area = if config.overlay.allow_over_taskbar {
        (position.x, position.y, size.width as i32, size.height as i32)
    } else {
        let wa = monitor.work_area();
        (
            wa.position.x,
            wa.position.y,
            wa.size.width as i32,
            wa.size.height as i32,
        )
    };
    let (ax, ay, aw, ah) = area;
    let pw = (width * factor).round() as i32;
    let ph = (height * factor).round() as i32;
    let ox = (config.overlay.offset_x as f64 * factor).round() as i32;
    let oy = (config.overlay.offset_y as f64 * factor).round() as i32;
    let anchor = config.overlay.anchor.as_str();
    let mut x = if anchor.ends_with("left") {
        ax + ox
    } else if anchor.ends_with("center") {
        ax + ((aw - pw) as f64 / 2.0 + 0.5).floor() as i32 + ox
    } else {
        ax + aw - pw - ox
    };
    let mut y = if anchor.starts_with("top") {
        ay + oy
    } else {
        ay + ah - ph - oy
    };
    x = x.clamp(ax, (ax + aw - pw).max(ax));
    y = y.clamp(ay, (ay + ah - ph).max(ay));
    let _ = window.set_position(PhysicalPosition::new(x, y));
}

fn apply_interaction_state(app: &AppHandle, config: &Config) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let interactive = config.overlay.interactive;
    let state = app.state::<AppState>();
    if !interactive {
        *state.3.lock().unwrap() = None;
    }
    let _ = window.set_ignore_cursor_events(!interactive);
    let mut hovered = state.2.lock().unwrap();
    if interactive && *hovered {
        *hovered = false;
        let _ = app.emit_to("main", "overlay:hover", false);
    }
}

fn apply_overlay_visibility(app: &AppHandle, config: &Config) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    if config.overlay.enabled {
        apply_interaction_state(app, config);
        let _ = window.show();
    } else {
        let _ = window.hide();
    }
}

fn monitor_id(monitor: &tauri::Monitor) -> i64 {
    let mut hash: u64 = 14695981039346656037;
    for byte in monitor.name().map(String::as_bytes).unwrap_or(&[]) {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(1099511628211);
    }
    (hash & 0x1fffffffffffff) as i64
}

fn displays_list(window: &tauri::WebviewWindow) -> Vec<Value> {
    let Ok(monitors) = window.available_monitors() else {
        return Vec::new();
    };
    let primary = window.primary_monitor().ok().flatten();
    monitors
        .iter()
        .enumerate()
        .map(|(idx, monitor)| {
            let position = monitor.position();
            let size = monitor.size();
            let work_area = monitor.work_area();
            let is_primary = primary
                .as_ref()
                .map(|p| p.name() == monitor.name())
                .unwrap_or(false);
            json!({
                "id": monitor_id(monitor),
                "label": format!(
                    "Display {}{} — {}×{}",
                    idx + 1,
                    if is_primary { " (Primary)" } else { "" },
                    size.width,
                    size.height
                ),
                "primary": is_primary,
                "bounds": {
                    "x": position.x,
                    "y": position.y,
                    "width": size.width,
                    "height": size.height
                },
                "workArea": {
                    "x": work_area.position.x,
                    "y": work_area.position.y,
                    "width": work_area.size.width,
                    "height": work_area.size.height
                }
            })
        })
        .collect()
}

fn save_seen(state: &tauri::State<AppState>, config: &Config) {
    let mut snapshot = config.clone();
    snapshot.overlay.interactive = false;
    let payload = serde_json::to_string(&snapshot).unwrap_or_default();
    let mut seen = state.1.lock().unwrap();
    let _ = save(&config_path(), &snapshot);
    *seen = payload;
}

#[tauri::command]
fn get_state(window: tauri::WebviewWindow, state: tauri::State<AppState>) -> Value {
    let config = state.0.lock().unwrap().clone();
    json!({
        "config": serde_json::to_value(config).unwrap_or(Value::Null),
        "displays": displays_list(&window),
        "isPackaged": true,
    })
}

#[tauri::command]
fn get_displays(window: tauri::WebviewWindow) -> Vec<Value> {
    displays_list(&window)
}

#[tauri::command]
fn config_update(app: tauri::AppHandle, state: tauri::State<AppState>, patch: Value) -> Value {
    let current = state.0.lock().unwrap().clone();
    let updated = apply_update(&current, &patch);
    *state.0.lock().unwrap() = updated.clone();
    save_seen(&state, &updated);
    apply_bounds(&app, &updated);
    apply_overlay_visibility(&app, &updated);
    let payload = serde_json::to_value(&updated).unwrap_or(Value::Null);
    let _ = app.emit_to("main", "config:updated", &payload);
    let _ = app.emit_to("settings", "config:updated", &payload);
    payload
}

#[tauri::command]
fn snap_anchor(app: tauri::AppHandle, state: tauri::State<AppState>, anchor: String) -> Value {
    const VALID: [&str; 6] = [
        "top-left",
        "top-center",
        "top-right",
        "bottom-left",
        "bottom-center",
        "bottom-right",
    ];
    let mut updated = state.0.lock().unwrap().clone();
    if VALID.contains(&anchor.as_str()) {
        updated.overlay.anchor = anchor;
        updated.overlay.offset_x = if updated.overlay.anchor.ends_with("center") { 0 } else { 16 };
        updated.overlay.offset_y = 16;
        apply_bounds(&app, &updated);
        *state.0.lock().unwrap() = updated.clone();
        save_seen(&state, &updated);
        let payload = serde_json::to_value(&updated).unwrap_or(Value::Null);
        let _ = app.emit_to("main", "config:updated", &payload);
        let _ = app.emit_to("settings", "config:updated", &payload);
        return payload;
    }
    serde_json::to_value(&updated).unwrap_or(Value::Null)
}

#[tauri::command]
fn trigger_action(app: tauri::AppHandle, action: String) {
    let _ = app.emit_to("main", "cat:action", action);
}

#[tauri::command]
fn drag_start(app: tauri::AppHandle, state: tauri::State<AppState>) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    if !state.0.lock().unwrap().overlay.interactive {
        return;
    }
    let Ok(cursor) = window.cursor_position() else {
        return;
    };
    let Ok(position) = window.outer_position() else {
        return;
    };
    let Ok(size) = window.outer_size() else {
        return;
    };
    *state.3.lock().unwrap() = Some(DragStart {
        cursor: (cursor.x.round() as i32, cursor.y.round() as i32),
        x: position.x,
        y: position.y,
        w: size.width as i32,
        h: size.height as i32,
    });
}

#[tauri::command]
fn drag_move(app: tauri::AppHandle, state: tauri::State<AppState>) {
    if !state.0.lock().unwrap().overlay.interactive {
        return;
    }
    let Some(start) = state.3.lock().unwrap().clone() else {
        return;
    };
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let Ok(cursor) = window.cursor_position() else {
        return;
    };
    let next_x = start.x + (cursor.x.round() as i32 - start.cursor.0);
    let next_y = start.y + (cursor.y.round() as i32 - start.cursor.1);
    let _ = window.set_position(PhysicalPosition::new(next_x, next_y));
}

#[tauri::command]
fn drag_end(app: tauri::AppHandle, state: tauri::State<AppState>) {
    let Some(window) = app.get_webview_window("main") else {
        *state.3.lock().unwrap() = None;
        return;
    };
    let start = state.3.lock().unwrap().take();
    let Ok(position) = window.outer_position() else {
        return;
    };
    let Ok(size) = window.outer_size() else {
        return;
    };
    let (w, h) = match start {
        Some(start) => (start.w, start.h),
        None => (size.width as i32, size.height as i32),
    };
    let mut updated = state.0.lock().unwrap().clone();
    let center_x = position.x as f64 + w as f64 / 2.0;
    let center_y = position.y as f64 + h as f64 / 2.0;
    let monitor = window
        .monitor_from_point(center_x, center_y)
        .ok()
        .flatten()
        .or_else(|| window.primary_monitor().ok().flatten());
    let Some(monitor) = monitor else {
        return;
    };
    updated.overlay.monitor_id = Some(monitor_id(&monitor));
    let area = if updated.overlay.allow_over_taskbar {
        let p = monitor.position();
        let s = monitor.size();
        (p.x, p.y, s.width as i32, s.height as i32)
    } else {
        let wa = monitor.work_area();
        (
            wa.position.x,
            wa.position.y,
            wa.size.width as i32,
            wa.size.height as i32,
        )
    };
    let (ax, ay, aw, ah) = area;
    let x = position.x.clamp(ax, (ax + aw - w).max(ax));
    let y = position.y.clamp(ay, (ay + ah - h).max(ay));
    let Ok(factor) = window.scale_factor() else {
        return;
    };
    let anchor = updated.overlay.anchor.clone();
    if anchor.ends_with("left") {
        updated.overlay.offset_x = ((x - ax) as f64 / factor).round() as i32;
    } else if anchor.ends_with("center") {
        let mid = ax + ((aw - w) as f64 / 2.0 + 0.5).floor() as i32;
        updated.overlay.offset_x = ((x - mid) as f64 / factor).round() as i32;
    } else {
        updated.overlay.offset_x = ((ax + aw - w - x) as f64 / factor).round() as i32;
    }
    if anchor.starts_with("top") {
        updated.overlay.offset_y = ((y - ay) as f64 / factor).round() as i32;
    } else {
        updated.overlay.offset_y = ((ay + ah - h - y) as f64 / factor).round() as i32;
    }
    *state.0.lock().unwrap() = updated.clone();
    save_seen(&state, &updated);
    apply_bounds(&app, &updated);
    let payload = serde_json::to_value(&updated).unwrap_or(Value::Null);
    let _ = app.emit_to("main", "config:updated", &payload);
    let _ = app.emit_to("settings", "config:updated", &payload);
}

#[tauri::command]
fn lock_overlay(app: tauri::AppHandle, state: tauri::State<AppState>) {
    let updated = {
        let mut current = state.0.lock().unwrap();
        current.overlay.interactive = false;
        current.clone()
    };
    apply_bounds(&app, &updated);
    apply_overlay_visibility(&app, &updated);
    let payload = serde_json::to_value(&updated).unwrap_or(Value::Null);
    let _ = app.emit_to("main", "config:updated", &payload);
    let _ = app.emit_to("settings", "config:updated", &payload);
}

#[tauri::command]
fn open_settings(app: tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("settings") {
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn main() {
    #[cfg(target_os = "linux")]
    {
        // The overlay (click-through, skip-taskbar) and the global XRecord
        // input capture both require the X11 backend; a bare Wayland session
        // can provide neither. GDK picks X11 only when told explicitly.
        if std::env::var_os("GDK_BACKEND").is_none() {
            // SAFETY: runs before any GTK/tao initialization, single-threaded.
            unsafe { std::env::set_var("GDK_BACKEND", "x11") };
        }
    }
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            get_state,
            get_displays,
            config_update,
            snap_anchor,
            trigger_action,
            drag_start,
            drag_move,
            drag_end,
            lock_overlay,
            open_settings
        ])
        .on_window_event(|window, event| {
            if window.label() == "settings" && matches!(event, WindowEvent::CloseRequested { .. }) {
                window.app_handle().exit(0);
            }
        })
        .setup(|app| {
            let config = load(&config_path());
            let last_seen = serde_json::to_string(&config).unwrap_or_default();
            app.manage(AppState(
                Mutex::new(config.clone()),
                Mutex::new(last_seen),
                Mutex::new(false),
                Mutex::new(None),
            ));
            let main_window = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("overlay.html".into()))
                .title("")
                .inner_size(BASE_W, BASE_H)
                .transparent(true)
                .decorations(false)
                .shadow(false)
                .always_on_top(true)
                .skip_taskbar(true)
                .focusable(false)
                .visible(true)
                .resizable(true)
                .minimizable(false)
                .maximizable(false)
                .visible_on_all_workspaces(true)
                .build()?;
            main_window.set_ignore_cursor_events(true)?;
            WebviewWindowBuilder::new(
                app,
                "settings",
                WebviewUrl::App("settings.html".into()),
            )
            .title("WorkBuddy — Settings")
            .inner_size(1020.0, 760.0)
            .min_inner_size(740.0, 540.0)
            .visible(true)
            .resizable(true)
            .build()?;
            let handle = app.handle().clone();
            apply_bounds(&handle, &config);
            apply_overlay_visibility(&handle, &config);
            thread::spawn(move || {
                let mut feed = FeedAggregator::new();
                let mut last_hover_check = Instant::now();
                let mut last_move_emit = Instant::now();
                #[cfg(windows)]
                let mut source = Win32InputSource::default();
                #[cfg(target_os = "linux")]
                let mut source = X11InputSource::default();
                let started = source
                    .start(Box::new(move |event| {
                        if matches!(event, InputEvent::Mouse(MouseEventKind::Move { .. })) {
                            if last_move_emit.elapsed() < Duration::from_millis(100) {
                                return;
                            }
                            last_move_emit = Instant::now();
                        }
                        let Some(window) = handle.get_webview_window("main") else {
                            return;
                        };
                        if !window.is_visible().unwrap_or(false) {
                            return;
                        }
                        let bounds = match event {
                            InputEvent::Mouse(MouseEventKind::Move { .. }) => {
                                let Ok(position) = window.outer_position() else {
                                    return;
                                };
                                let Ok(size) = window.outer_size() else {
                                    return;
                                };
                                (position.x, position.y, size.width as i32, size.height as i32)
                            }
                            _ => (0, 0, 0, 0),
                        };
                        let (message, extra) = feed.on_event(event, bounds, false);
                        for message in [message, extra].into_iter().flatten() {
                            let (channel, payload) = match &message {
                                FeedMsg::State(state) => (
                                    "input:state",
                                    json!({ "keys": state.keys, "buttons": state.buttons }),
                                ),
                                FeedMsg::Move(m) => {
                                    if last_hover_check.elapsed() >= Duration::from_millis(120) {
                                        last_hover_check = Instant::now();
                                        let state = handle.state::<AppState>();
                                        let next = {
                                            let config = state.0.lock().unwrap();
                                            !config.overlay.interactive
                                                && config.overlay.hover_fade
                                                && m.inside
                                        };
                                        let mut hovered = state.2.lock().unwrap();
                                        if next != *hovered {
                                            *hovered = next;
                                            let _ = handle.emit_to("main", "overlay:hover", next);
                                        }
                                    }
                                    (
                                        "input:move",
                                        json!({ "nx": m.nx, "ny": m.ny, "inside": m.inside }),
                                    )
                                }
                                FeedMsg::Wheel(wheel) => ("input:wheel", json!(wheel.dir)),
                                FeedMsg::Char(c) => (
                                    "input:char",
                                    json!({ "code": c.code, "char": c.ch, "layoutId": c.layout_id }),
                                ),
                            };
                            let _ = handle.emit_to("main", channel, payload.clone());
                            if matches!(message, FeedMsg::State(_) | FeedMsg::Char(_)) {
                                let _ = handle.emit_to("settings", channel, payload);
                            }
                        }
                    }))
                    .map(|()| true)
                    .unwrap_or_else(|error| {
                        eprintln!("workbuddy: input capture unavailable ({error})");
                        false
                    });
                if !started {
                    return;
                }
                loop {
                    thread::park();
                }
            });
            let poller = app.handle().clone();
            thread::spawn(move || {
                let path = config_path();
                let mut last_mtime = fs::metadata(&path)
                    .ok()
                    .and_then(|meta| meta.modified().ok());
                let mut last_displays = poller
                    .get_webview_window("main")
                    .map(|window| serde_json::to_string(&displays_list(&window)).unwrap_or_default())
                    .unwrap_or_default();
                loop {
                    thread::sleep(Duration::from_millis(200));
                    let displays = poller
                        .get_webview_window("main")
                        .map(|window| displays_list(&window))
                        .unwrap_or_default();
                    let signature = serde_json::to_string(&displays).unwrap_or_default();
                    if signature != last_displays {
                        last_displays = signature;
                        let state = poller.state::<AppState>();
                        let config = state.0.lock().unwrap().clone();
                        apply_bounds(&poller, &config);
                        let _ = poller.emit_to("settings", "displays:updated", displays);
                    }
                    let mtime = fs::metadata(&path)
                        .ok()
                        .and_then(|meta| meta.modified().ok());
                    if mtime.is_none() || mtime == last_mtime {
                        continue;
                    }
                    let Ok(text) = fs::read_to_string(&path) else {
                        continue;
                    };
                    let Ok(parsed) = serde_json::from_str::<Value>(&text) else {
                        last_mtime = None;
                        continue;
                    };
                    let loaded = merge_config(&Config::default(), &parsed);
                    let serialized = serde_json::to_string(&loaded).unwrap_or_default();
                    let state = poller.state::<AppState>();
                    let mut seen = state.1.lock().unwrap();
                    if *seen == serialized {
                        last_mtime = mtime;
                        continue;
                    }
                    *seen = serialized;
                    drop(seen);
                    *state.0.lock().unwrap() = loaded.clone();
                    last_mtime = mtime;
                    apply_bounds(&poller, &loaded);
                    apply_overlay_visibility(&poller, &loaded);
                    let _ = poller.emit_to("main", "config:updated", &loaded);
                    let _ = poller.emit_to("settings", "config:updated", &loaded);
                }
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
