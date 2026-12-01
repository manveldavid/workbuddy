#[cfg(windows)]
pub mod win32 {
    use std::cell::RefCell;
    use std::sync::mpsc;
    use std::thread::JoinHandle;

    use windows::core::Free;
    use windows::Win32::Foundation::{LPARAM, LRESULT, WPARAM};
    use windows::Win32::System::Threading::GetCurrentThreadId;
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        GetAsyncKeyState, GetKeyState, GetKeyboardLayout, ToUnicodeEx, VK_CAPITAL, VK_CONTROL,
        VK_MENU, VK_SHIFT,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        CallNextHookEx, GetForegroundWindow, GetMessageW, GetWindowThreadProcessId,
        PostThreadMessageW, SetWindowsHookExW, KBDLLHOOKSTRUCT, LLKHF_INJECTED, MSG,
        MSLLHOOKSTRUCT, WH_KEYBOARD_LL, WH_MOUSE_LL, WM_KEYDOWN, WM_KEYUP, WM_LBUTTONDOWN,
        WM_LBUTTONUP, WM_MBUTTONDOWN, WM_MBUTTONUP, WM_MOUSEMOVE, WM_MOUSEWHEEL, WM_QUIT,
        WM_RBUTTONDOWN, WM_RBUTTONUP, WM_SYSKEYDOWN, WM_SYSKEYUP,
    };

    use crate::feed::{EventCallback, InputEvent, InputSource, KeyEvent, MouseButton, MouseEventKind};

    thread_local! {
        static SENDER: RefCell<Option<mpsc::Sender<InputEvent>>> = const { RefCell::new(None) };
    }

    pub struct Win32InputSource {
        thread: Option<JoinHandle<()>>,
        feeder: Option<JoinHandle<()>>,
        thread_id: u32,
    }

    impl Win32InputSource {
        pub fn new() -> Self {
            Self {
                thread: None,
                feeder: None,
                thread_id: 0,
            }
        }
    }

    impl Default for Win32InputSource {
        fn default() -> Self {
            Self::new()
        }
    }

    impl InputSource for Win32InputSource {
        fn start(&mut self, on_event: EventCallback) -> Result<(), String> {
            if self.thread.is_some() {
                return Err("already running".to_string());
            }
            let (ready_tx, ready_rx) = mpsc::channel();
            let (tx, rx) = mpsc::channel::<InputEvent>();
            let feeder = std::thread::spawn(move || {
                let mut on_event = on_event;
                while let Ok(event) = rx.recv() {
                    let event = match event {
                        InputEvent::Key(mut key) if key.down => {
                            let (ch, layout_id) = resolve_char(key.vk, key.scan);
                            key.ch = ch;
                            key.layout_id = layout_id;
                            InputEvent::Key(key)
                        }
                        other => other,
                    };
                    on_event(event);
                }
            });
            let thread = std::thread::spawn(move || unsafe { run_hook(tx, ready_tx) });
            let thread_id = ready_rx
                .recv()
                .map_err(|error| format!("hook thread died: {error}"))?;
            if thread_id == 0 {
                let _ = thread.join();
                let _ = feeder.join();
                return Err("SetWindowsHookExW failed".to_string());
            }
            self.thread = Some(thread);
            self.feeder = Some(feeder);
            self.thread_id = thread_id;
            Ok(())
        }

        fn stop(&mut self) {
            if let Some(thread) = self.thread.take() {
                unsafe {
                    let _ = PostThreadMessageW(self.thread_id, WM_QUIT, WPARAM(0), LPARAM(0));
                }
                let _ = thread.join();
                if let Some(feeder) = self.feeder.take() {
                    let _ = feeder.join();
                }
                self.thread_id = 0;
            }
        }
    }

    unsafe fn run_hook(tx: mpsc::Sender<InputEvent>, ready: mpsc::Sender<u32>) {
        unsafe {
            SENDER.with_borrow_mut(|slot| *slot = Some(tx));
            let mut keyboard = SetWindowsHookExW(WH_KEYBOARD_LL, Some(hook_proc), None, 0);
            let mut mouse = SetWindowsHookExW(WH_MOUSE_LL, Some(hook_proc), None, 0);
            let installed = keyboard.is_ok() && mouse.is_ok();
            let thread_id = GetCurrentThreadId();
            let _ = ready.send(if installed { thread_id } else { 0 });
            if !installed {
                if let Ok(hook) = keyboard.as_mut() {
                    hook.free();
                }
                if let Ok(hook) = mouse.as_mut() {
                    hook.free();
                }
                SENDER.with_borrow_mut(|slot| *slot = None);
                return;
            }
            let mut message = MSG::default();
            while GetMessageW(&mut message, None, 0, 0).as_bool() {}
            keyboard.ok().unwrap().free();
            mouse.ok().unwrap().free();
            SENDER.with_borrow_mut(|slot| *slot = None);
        }
    }

    unsafe extern "system" fn hook_proc(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
        unsafe {
            if code >= 0 {
                if let Some(event) = decode(wparam.0 as u32, lparam.0 as *const core::ffi::c_void)
                {
                    SENDER.with_borrow_mut(|slot| {
                        if let Some(tx) = slot.as_ref() {
                            let _ = tx.send(event);
                        }
                    });
                }
            }
            CallNextHookEx(None, code, wparam, lparam)
        }
    }

    fn resolve_char(vk: u32, scan: u32) -> (char, u32) {
        unsafe {
            let hwnd = GetForegroundWindow();
            if hwnd.is_invalid() {
                return ('\0', 0);
            }
            let thread_id = GetWindowThreadProcessId(hwnd, None);
            let hkl = GetKeyboardLayout(thread_id);
            if hkl.0.is_null() {
                return ('\0', 0);
            }
            let mut state = [0u8; 256];
            for key in [VK_SHIFT, VK_CONTROL, VK_MENU] {
                if GetAsyncKeyState(key.0 as i32) as u16 & 0x8000 != 0 {
                    state[key.0 as usize] = 0x80;
                }
            }
            if GetKeyState(VK_CAPITAL.0 as i32) & 1 != 0 {
                state[VK_CAPITAL.0 as usize] = 0x01;
            }
            let mut buf = [0u16; 4];
            let n = ToUnicodeEx(vk, scan, &state, &mut buf, 0, Some(hkl));
            let mut ch = if n != 0 {
                char::from_u32(buf[0] as u32).unwrap_or('\0')
            } else {
                '\0'
            };
            // ToUnicodeEx translates non-printable keys (Backspace, Esc, ...) into ASCII
            // control codes; drop them so the UI keeps its text label ("backspace", "esc")
            // instead of drawing an unrenderable glyph box.
            if ch.is_control() {
                ch = '\0';
            }
            (ch, (hkl.0 as usize & 0xFFFF_FFFF) as u32)
        }
    }

    fn decode(message: u32, lparam: *const core::ffi::c_void) -> Option<InputEvent> {
        unsafe {
            match message {
                WM_KEYDOWN | WM_SYSKEYDOWN | WM_KEYUP | WM_SYSKEYUP => {
                    let info = &*(lparam as *const KBDLLHOOKSTRUCT);
                    let down = matches!(message, WM_KEYDOWN | WM_SYSKEYDOWN);
                    let (ch, layout_id) = ('\0', 0);
                    Some(InputEvent::Key(KeyEvent {
                        down,
                        vk: info.vkCode,
                        scan: info.scanCode,
                        injected: (info.flags & LLKHF_INJECTED).0 != 0,
                        ch,
                        layout_id,
                    }))
                }
                WM_MOUSEMOVE => {
                    let info = &*(lparam as *const MSLLHOOKSTRUCT);
                    Some(InputEvent::Mouse(MouseEventKind::Move {
                        x: info.pt.x,
                        y: info.pt.y,
                    }))
                }
                WM_LBUTTONDOWN | WM_LBUTTONUP => button(MouseButton::Left, message),
                WM_RBUTTONDOWN | WM_RBUTTONUP => button(MouseButton::Right, message),
                WM_MBUTTONDOWN | WM_MBUTTONUP => button(MouseButton::Middle, message),
                WM_MOUSEWHEEL => {
                    let info = &*(lparam as *const MSLLHOOKSTRUCT);
                    Some(InputEvent::Mouse(MouseEventKind::Wheel {
                        delta: (info.mouseData >> 16) as u16 as i16 as i32,
                    }))
                }
                _ => None,
            }
        }
    }

    fn button(button: MouseButton, message: u32) -> Option<InputEvent> {
        let down = matches!(message, WM_LBUTTONDOWN | WM_RBUTTONDOWN | WM_MBUTTONDOWN);
        Some(InputEvent::Mouse(MouseEventKind::Button { button, down }))
    }
}
