use std::ffi::c_char;
use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;

use as_raw_xcb_connection::AsRawXcbConnection;
use x11::xlib::{XCloseDisplay, XFlush, XFree, XOpenDisplay, Display};
use x11::xrecord;
use x11rb::connection::Connection;
use x11rb::protocol::{Event, xkb as xkb_proto, xproto};
use x11rb::protocol::xkb::ConnectionExt as _;
use x11rb::xcb_ffi::XCBConnection;
use xkbcommon::xkb::x11 as xkb_x11;
use xkbcommon::xkb::{
    Context, Keycode, Keymap, State, CONTEXT_NO_FLAGS, KEYMAP_COMPILE_NO_FLAGS,
};

use crate::feed::{EventCallback, InputEvent, KeyEvent, InputSource, MouseButton, MouseEventKind};

/// WB_DEBUG_INPUT=1 logs every captured event to stderr.
fn debug_input() -> bool {
    static DEBUG: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
    *DEBUG.get_or_init(|| std::env::var("WB_DEBUG_INPUT").is_ok_and(|v| v == "1"))
}

/// Wraps the x11rb connection so libxkbcommon can build its keymap from the
/// same X server (the trait bridges a raw `xcb_connection_t` across crates).
struct XcbRef<'a>(&'a XCBConnection);

unsafe impl AsRawXcbConnection for XcbRef<'_> {
    fn as_raw_xcb_connection(&self) -> *mut as_raw_xcb_connection::xcb_connection_t {
        // The x11rb connection owns the libxcb connection, which outlives
        // this borrow.
        self.0.get_raw_xcb_connection().cast()
    }
}

/// xkbcommon `Keymap`/`State` are not `Send`, so keyboard translation lives
/// entirely inside the record thread: `HookInner` is only touched from the
/// XRecord callback, which runs on that thread.
struct HookInner {
    tx: mpsc::Sender<InputEvent>,
    xkb_context: Context,
    connection: XCBConnection,
    device_id: i32,
    keymap: Keymap,
    state: State,
    mods: (u32, u32, u32),
    groups: (u32, u32, u32),
    last_layout: u32,
}

fn mods_bits(mask: xproto::ModMask) -> u32 {
    u32::from(u16::from(mask))
}

fn group_bits(group: xkb_proto::Group) -> u32 {
    u32::from(u8::from(group))
}

fn group_i16(value: i16) -> u32 {
    value.max(0) as u32
}

/// Physical (evdev) key name -> (web `KeyboardEvent.code`, Windows VK code).
/// VK codes keep `feed.rs`/`vkmap.rs` untouched: `vk_to_code` must resolve
/// each VK back to the same web code. Numpad Enter has no web code on the
/// Windows path (VK_RETURN covers both), so it maps to plain Enter.
fn physical_to_code(name: &str) -> Option<(&'static str, u32)> {
    Some(match name {
        "AE01" => ("Digit1", 0x31),
        "AE02" => ("Digit2", 0x32),
        "AE03" => ("Digit3", 0x33),
        "AE04" => ("Digit4", 0x34),
        "AE05" => ("Digit5", 0x35),
        "AE06" => ("Digit6", 0x36),
        "AE07" => ("Digit7", 0x37),
        "AE08" => ("Digit8", 0x38),
        "AE09" => ("Digit9", 0x39),
        "AE10" => ("Digit0", 0x30),
        "AE11" => ("Minus", 0xBD),
        "AE12" => ("Equal", 0xBB),
        "AD01" => ("KeyQ", 0x51),
        "AD02" => ("KeyW", 0x57),
        "AD03" => ("KeyE", 0x45),
        "AD04" => ("KeyR", 0x52),
        "AD05" => ("KeyT", 0x54),
        "AD06" => ("KeyY", 0x59),
        "AD07" => ("KeyU", 0x55),
        "AD08" => ("KeyI", 0x49),
        "AD09" => ("KeyO", 0x4F),
        "AD10" => ("KeyP", 0x50),
        "AD11" => ("BracketLeft", 0xDB),
        "AD12" => ("BracketRight", 0xDD),
        "AD13" | "BKSL" | "LSGT" => ("Backslash", 0xDC),
        "AC01" => ("KeyA", 0x41),
        "AC02" => ("KeyS", 0x53),
        "AC03" => ("KeyD", 0x44),
        "AC04" => ("KeyF", 0x46),
        "AC05" => ("KeyG", 0x47),
        "AC06" => ("KeyH", 0x48),
        "AC07" => ("KeyJ", 0x4A),
        "AC08" => ("KeyK", 0x4B),
        "AC09" => ("KeyL", 0x4C),
        "AC10" => ("Semicolon", 0xBA),
        "AC11" => ("Quote", 0xDE),
        "AB01" => ("KeyZ", 0x5A),
        "AB02" => ("KeyX", 0x58),
        "AB03" => ("KeyC", 0x43),
        "AB04" => ("KeyV", 0x56),
        "AB05" => ("KeyB", 0x42),
        "AB06" => ("KeyN", 0x4E),
        "AB07" => ("KeyM", 0x4D),
        "AB08" => ("Comma", 0xBC),
        "AB09" => ("Period", 0xBE),
        "AB10" => ("Slash", 0xBF),
        "AB11" => ("IntlRo", 0xE2),
        "BKSP" => ("Backspace", 0x08),
        "TAB" => ("Tab", 0x09),
        "CAPS" => ("CapsLock", 0x14),
        "ESC" => ("Escape", 0x1B),
        "SPCE" => ("Space", 0x20),
        "RTRN" | "KPEN" => ("Enter", 0x0D),
        "LCTL" => ("ControlLeft", 0xA2),
        "LFSH" => ("ShiftLeft", 0xA0),
        "LALT" => ("AltLeft", 0xA4),
        "LWIN" | "LMET" => ("MetaLeft", 0x5B),
        "RCTL" => ("ControlRight", 0xA3),
        "RTSH" => ("ShiftRight", 0xA1),
        "RALT" => ("AltRight", 0xA5),
        "RWIN" | "RMET" => ("MetaRight", 0x5C),
        "TLDE" => ("Backquote", 0xC0),
        "INS" => ("Insert", 0x2D),
        "HOME" => ("Home", 0x24),
        "PGUP" => ("PageUp", 0x21),
        "DELE" => ("Delete", 0x2E),
        "END" => ("End", 0x23),
        "PGDN" => ("PageDown", 0x22),
        "UP" => ("ArrowUp", 0x26),
        "LEFT" => ("ArrowLeft", 0x25),
        "RGHT" => ("ArrowRight", 0x27),
        "DOWN" => ("ArrowDown", 0x28),
        "NMLK" => ("NumLock", 0x90),
        "KP0" => ("Numpad0", 0x60),
        "KP1" => ("Numpad1", 0x61),
        "KP2" => ("Numpad2", 0x62),
        "KP3" => ("Numpad3", 0x63),
        "KP4" => ("Numpad4", 0x64),
        "KP5" => ("Numpad5", 0x65),
        "KP6" => ("Numpad6", 0x66),
        "KP7" => ("Numpad7", 0x67),
        "KP8" => ("Numpad8", 0x68),
        "KP9" => ("Numpad9", 0x69),
        "KPDV" => ("NumpadDivide", 0x6F),
        "KPMU" => ("NumpadMultiply", 0x6A),
        "KPSU" => ("NumpadSubtract", 0x6D),
        "KPAD" => ("NumpadAdd", 0x6B),
        "KPDL" => ("NumpadDecimal", 0x6E),
        "FK01" => ("F1", 0x70),
        "FK02" => ("F2", 0x71),
        "FK03" => ("F3", 0x72),
        "FK04" => ("F4", 0x73),
        "FK05" => ("F5", 0x74),
        "FK06" => ("F6", 0x75),
        "FK07" => ("F7", 0x76),
        "FK08" => ("F8", 0x77),
        "FK09" => ("F9", 0x78),
        "FK10" => ("F10", 0x79),
        "FK11" => ("F11", 0x7A),
        "FK12" => ("F12", 0x7B),
        _ => return None,
    })
}

/// Layout id mirrors the Windows HKL low word so the cat's layout badge
/// (1049=РУ / 1033=EN) keeps working; the server gives group indexes, not
/// language ids, so the badge switches only on letters it can classify.
fn layout_id_for_char(ch: char) -> Option<u32> {
    if ch.is_ascii_alphanumeric() {
        Some(0x0409)
    } else if ('\u{0400}'..='\u{04FF}').contains(&ch) {
        Some(0x0419)
    } else {
        None
    }
}

impl HookInner {
    fn drain_xkb_events(&mut self) {
        while let Ok(Some(event)) = self.connection.poll_for_event() {
            match event {
                Event::XkbStateNotify(notify) => {
                    self.mods = (
                        mods_bits(notify.base_mods),
                        mods_bits(notify.latched_mods),
                        mods_bits(notify.locked_mods),
                    );
                    self.groups = (
                        group_i16(notify.base_group),
                        group_i16(notify.latched_group),
                        group_bits(notify.locked_group),
                    );
                }
                Event::XkbMapNotify(_) | Event::XkbNewKeyboardNotify(_) => {
                    self.rebuild_keymap();
                }
                _ => {}
            }
        }
    }

    fn rebuild_keymap(&mut self) {
        let connection = XcbRef(&self.connection);
        self.device_id = xkb_x11::get_core_keyboard_device_id(&connection);
        if self.device_id < 0 {
            return;
        }
        let keymap = xkb_x11::keymap_new_from_device(
            &self.xkb_context,
            &connection,
            self.device_id,
            KEYMAP_COMPILE_NO_FLAGS,
        );
        self.state = State::new(&keymap);
        self.keymap = keymap;
    }

    fn key_event(&mut self, down: bool, keycode: u8) {
        self.drain_xkb_events();
        let (depressed_mods, latched_mods, locked_mods) = self.mods;
        let (base_group, latched_group, locked_group) = self.groups;
        self.state.update_mask(
            depressed_mods,
            latched_mods,
            locked_mods,
            base_group,
            latched_group,
            locked_group,
        );
        let key = Keycode::new(u32::from(keycode));
        let mut ch = char::from_u32(self.state.key_get_utf32(key)).unwrap_or('\0');
        if ch.is_control() {
            ch = '\0';
        }
        let name = self
            .keymap
            .key_get_name(key)
            .map(|name| name.trim_matches(|c| c == '<' || c == '>'))
            .unwrap_or("");
        let Some((_code, vk)) = physical_to_code(name) else {
            if debug_input() {
                eprintln!("key {down} keycode={keycode} name={name:?} (unmapped)");
            }
            return;
        };
        if debug_input() && down {
            eprintln!("key down vk={vk:#04x} ch={ch:?} layout={:#04x}", self.last_layout);
        }
        if down {
            if let Some(lang) = layout_id_for_char(ch) {
                self.last_layout = lang;
            }
        }
        let _ = self.tx.send(InputEvent::Key(KeyEvent {
            down,
            vk,
            scan: u32::from(keycode),
            injected: false,
            ch: if down { ch } else { '\0' },
            layout_id: self.last_layout,
        }));
    }

    fn button_event(&mut self, down: bool, button: u8) {
        match button {
            1 | 2 | 3 => {
                let button = match button {
                    1 => MouseButton::Left,
                    2 => MouseButton::Middle,
                    _ => MouseButton::Right,
                };
                let _ = self
                    .tx
                    .send(InputEvent::Mouse(MouseEventKind::Button { button, down }));
            }
            4 | 5 => {
                // X wheel buttons map to the Windows WM_MOUSEWHEEL deltas
                // (+120 / -120) the renderer already understands.
                let delta = if button == 4 { 120 } else { -120 };
                let _ = self
                    .tx
                    .send(InputEvent::Mouse(MouseEventKind::Wheel { delta }));
            }
            _ => {}
        }
    }

    fn motion_event(&mut self, bytes: &[u8]) {
        // xMotionEvent: rootX at offset 20, rootY at 22, little-endian.
        let x = i16::from_le_bytes([bytes[20], bytes[21]]);
        let y = i16::from_le_bytes([bytes[22], bytes[23]]);
        if debug_input() {
            static COUNT: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
            let n = COUNT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
            if n % 50 == 0 {
                eprintln!("motion x={x} y={y} (#{n})");
            }
        }
        let _ = self.tx.send(InputEvent::Mouse(MouseEventKind::Move {
            x: i32::from(x),
            y: i32::from(y),
        }));
    }
}

unsafe extern "C" fn record_callback(
    closure: *mut c_char,
    data: *mut xrecord::XRecordInterceptData,
) {
    unsafe {
        if data.is_null() || closure.is_null() {
            return;
        }
        // SAFETY: the closure pointer is the `Box<HookInner>` living on the
        // record thread's stack for the whole duration of
        // `XRecordEnableContext`, and the callback is invoked synchronously
        // from that same thread.
        let inner = &mut *(closure as *mut HookInner);
        let record = &*data;
        // Only server-delivered core input events are interesting (32-byte
        // xEvent; motion events read up to offset 24).
        if record.category == xrecord::XRecordFromServer && record.data_len >= 24 {
            let bytes = std::slice::from_raw_parts(record.data, record.data_len as usize);
            match bytes[0] {
                2 => inner.key_event(true, bytes[1]),
                3 => inner.key_event(false, bytes[1]),
                4 => inner.button_event(true, bytes[1]),
                5 => inner.button_event(false, bytes[1]),
                6 => inner.motion_event(bytes),
                _ => {}
            }
        }
        xrecord::XRecordFreeData(data);
    }
}

pub struct X11InputSource {
    thread: Option<JoinHandle<()>>,
    record_display: usize,
    context_slot: Arc<Mutex<u64>>,
}

impl X11InputSource {
    pub fn new() -> Self {
        Self {
            thread: None,
            record_display: 0,
            context_slot: Arc::new(Mutex::new(0)),
        }
    }
}

impl Default for X11InputSource {
    fn default() -> Self {
        Self::new()
    }
}

impl InputSource for X11InputSource {
    fn start(&mut self, on_event: EventCallback) -> Result<(), String> {
        if self.thread.is_some() {
            return Err("already running".to_string());
        }
        unsafe {
            // Own display for teardown only; the record thread never closes it.
            let raw_display = XOpenDisplay(std::ptr::null());
            if raw_display.is_null() {
                return Err("XOpenDisplay failed".to_string());
            }
            let record_display = raw_display;
            let (ready_tx, ready_rx) = mpsc::channel();
            let (tx, rx) = mpsc::channel::<InputEvent>();
            let display_addr = record_display as usize;
            let context_slot = Arc::clone(&self.context_slot);
            let thread = std::thread::spawn(move || {
                run_record(tx, display_addr as *mut Display, ready_tx, context_slot);
            });
            let started = ready_rx
                .recv()
                .map_err(|error| format!("record thread died: {error}"))?;
            if let Err(error) = started {
                let _ = thread.join();
                XCloseDisplay(record_display);
                return Err(error);
            }
            self.thread = Some(thread);
            self.record_display = display_addr;
            spawn_feeder(on_event, rx);
            Ok(())
        }
    }

    fn stop(&mut self) {
        if let Some(thread) = self.thread.take() {
            unsafe {
                if self.record_display != 0 {
                    let display = self.record_display as *mut Display;
                    let context = *self.context_slot.lock().unwrap();
                    if context != 0 {
                        xrecord::XRecordDisableContext(display, context);
                        XFlush(display);
                    }
                }
            }
            let _ = thread.join();
            unsafe {
                if self.record_display != 0 {
                    XCloseDisplay(self.record_display as *mut Display);
                }
            }
            self.record_display = 0;
            *self.context_slot.lock().unwrap() = 0;
        }
    }
}

fn spawn_feeder(mut on_event: EventCallback, rx: mpsc::Receiver<InputEvent>) {
    std::thread::spawn(move || {
        while let Ok(event) = rx.recv() {
            on_event(event);
        }
    });
}

/// Sets up the XKB keymap + XRecord context, reports readiness, then blocks
/// in `XRecordEnableContext` until the context is disabled.
fn run_record(
    tx: mpsc::Sender<InputEvent>,
    record_display: *mut Display,
    ready: mpsc::Sender<Result<(), String>>,
    context_slot: Arc<Mutex<u64>>,
) {
    let (connection, _screen) = match XCBConnection::connect(None) {
        Ok(pair) => pair,
        Err(error) => {
            let _ = ready.send(Err(format!("XCB connect failed: {error}")));
            return;
        }
    };
    let xkb_context = Context::new(CONTEXT_NO_FLAGS);
    let xcb_ref = XcbRef(&connection);
    let (ext_major, ext_minor, base_event, base_error) = (&mut 0u16, &mut 0u16, &mut 0u8, &mut 0u8);
    if !xkb_x11::setup_xkb_extension(
        &xcb_ref,
        xkb_x11::MIN_MAJOR_XKB_VERSION,
        xkb_x11::MIN_MINOR_XKB_VERSION,
        xkb_x11::SetupXkbExtensionFlags::NoFlags,
        ext_major,
        ext_minor,
        base_event,
        base_error,
    ) {
        let _ = ready.send(Err("XKB extension unavailable".to_string()));
        return;
    }
    let device_id = xkb_x11::get_core_keyboard_device_id(&xcb_ref);
    if device_id < 0 {
        let _ = ready.send(Err("no core keyboard device".to_string()));
        return;
    }
    let keymap = xkb_x11::keymap_new_from_device(
        &xkb_context,
        &xcb_ref,
        device_id,
        KEYMAP_COMPILE_NO_FLAGS,
    );
    let state = State::new(&keymap);
    let reply = match connection.xkb_get_state(u16::from(xkb_proto::ID::USE_CORE_KBD)) {
        Ok(cookie) => match cookie.reply() {
            Ok(reply) => reply,
            Err(error) => {
                let _ = ready.send(Err(format!("xkb get_state failed: {error}")));
                return;
            }
        },
        Err(error) => {
            let _ = ready.send(Err(format!("xkb get_state failed: {error}")));
            return;
        }
    };
    // Pushed notifications keep mods/group fresh without per-key round trips.
    let select_events = xkb_proto::EventType::from(u16::from(
        xkb_proto::EventType::NEW_KEYBOARD_NOTIFY,
    ) | u16::from(xkb_proto::EventType::MAP_NOTIFY)
        | u16::from(xkb_proto::EventType::STATE_NOTIFY));
    if connection
        .xkb_select_events(
            u16::from(xkb_proto::ID::USE_CORE_KBD),
            xkb_proto::EventType::default(),
            select_events,
            xkb_proto::MapPart::default(),
            xkb_proto::MapPart::default(),
            &xkb_proto::SelectEventsAux::default(),
        )
        .is_err()
    {
        let _ = ready.send(Err("xkb select_events failed".to_string()));
        return;
    }

    let mut inner = Box::new(HookInner {
        tx,
        xkb_context,
        connection,
        device_id,
        keymap,
        state,
        mods: (
            mods_bits(reply.base_mods),
            mods_bits(reply.latched_mods),
            mods_bits(reply.locked_mods),
        ),
        groups: (
            group_i16(reply.base_group),
            group_i16(reply.latched_group),
            group_bits(reply.locked_group),
        ),
        last_layout: 0x0409,
    });

    unsafe {
        let range = xrecord::XRecordAllocRange();
        if range.is_null() {
            let _ = ready.send(Err("XRecordAllocRange failed".to_string()));
            return;
        }
        // Core events: KeyPress=2 .. MotionNotify=6.
        (*range).device_events = xrecord::XRecordRange8 {
            first: 2,
            last: 6,
        };
        let mut clients = [xrecord::XRecordAllClients];
        let mut ranges = [range];
        let context = xrecord::XRecordCreateContext(
            record_display,
            xrecord::XRecordFromServerTime,
            clients.as_mut_ptr(),
            clients.len() as i32,
            ranges.as_mut_ptr(),
            ranges.len() as i32,
        );
        XFree(range.cast());
        if context == 0 {
            let _ = ready.send(Err("XRecordCreateContext failed".to_string()));
            return;
        }
        *context_slot.lock().unwrap() = u64::from(context);
        let closure = inner.as_mut() as *mut HookInner as *mut c_char;
        let _ = ready.send(Ok(()));
        xrecord::XRecordEnableContext(record_display, context, Some(record_callback), closure);
        xrecord::XRecordFreeContext(record_display, context);
        *context_slot.lock().unwrap() = 0;
    }
}
