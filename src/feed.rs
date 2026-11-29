#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct KeyEvent {
    pub down: bool,
    pub vk: u32,
    pub scan: u32,
    pub injected: bool,
    pub ch: char,
    pub layout_id: u32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MouseButton {
    Left,
    Right,
    Middle,
}

#[derive(Clone, Copy, Debug)]
pub enum MouseEventKind {
    Move { x: i32, y: i32 },
    Button { button: MouseButton, down: bool },
    Wheel { delta: i32 },
}

#[derive(Clone, Copy, Debug)]
pub enum InputEvent {
    Key(KeyEvent),
    Mouse(MouseEventKind),
}

pub type EventCallback = Box<dyn FnMut(InputEvent) + Send + 'static>;

#[allow(dead_code)]
pub trait InputSource {
    fn start(&mut self, on_event: EventCallback) -> Result<(), String>;
    fn stop(&mut self);
}

use std::collections::BTreeSet;

use crate::vkmap::vk_to_code;

#[derive(Clone, Debug, PartialEq)]
pub struct InputState {
    pub keys: Vec<&'static str>,
    pub buttons: Vec<&'static str>,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct InputMove {
    pub nx: f64,
    pub ny: f64,
    pub inside: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct InputWheel {
    pub dir: i32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct InputChar {
    pub code: &'static str,
    pub ch: char,
    pub layout_id: u32,
}

#[derive(Clone, Debug, PartialEq)]
pub enum FeedMsg {
    State(InputState),
    Move(InputMove),
    Wheel(InputWheel),
    Char(InputChar),
}

pub struct FeedAggregator {
    keys: BTreeSet<&'static str>,
    buttons: BTreeSet<&'static str>,
}

impl FeedAggregator {
    pub fn new() -> Self {
        Self {
            keys: BTreeSet::new(),
            buttons: BTreeSet::new(),
        }
    }

    pub fn on_event(
        &mut self,
        event: InputEvent,
        bounds: (i32, i32, i32, i32),
        gate_buttons: bool,
    ) -> (Option<FeedMsg>, Option<FeedMsg>) {
        match event {
            InputEvent::Key(key) => {
                let Some(code) = vk_to_code(key.vk) else {
                    return (None, None);
                };
                if key.down {
                    self.keys.insert(code);
                } else {
                    self.keys.remove(code);
                }
                let ch = if key.down && key.ch != '\0' {
                    Some(FeedMsg::Char(InputChar {
                        code,
                        ch: key.ch,
                        layout_id: key.layout_id,
                    }))
                } else {
                    None
                };
                (Some(self.state()), ch)
            }
            InputEvent::Mouse(MouseEventKind::Button { button, down }) => {
                let name = button_name(button);
                if down {
                    if gate_buttons {
                        return (None, None);
                    }
                    self.buttons.insert(name);
                } else {
                    self.buttons.remove(name);
                }
                (Some(self.state()), None)
            }
            InputEvent::Mouse(MouseEventKind::Move { x, y }) => {
                let (bx, by, bw, bh) = bounds;
                let nx = ((x - bx) as f64 / bw.max(1) as f64) * 2.0 - 1.0;
                let ny = ((y - by) as f64 / bh.max(1) as f64) * 2.0 - 1.0;
                let inside = x >= bx && x <= bx + bw && y >= by && y <= by + bh;
                (
                    Some(FeedMsg::Move(InputMove { nx, ny, inside })),
                    None,
                )
            }
            InputEvent::Mouse(MouseEventKind::Wheel { delta }) => {
                if delta == 0 {
                    (None, None)
                } else {
                    (Some(FeedMsg::Wheel(InputWheel { dir: delta })), None)
                }
            }
        }
    }

    #[allow(dead_code)]
    pub fn reset(&mut self) {
        self.keys.clear();
        self.buttons.clear();
    }

    fn state(&self) -> FeedMsg {
        FeedMsg::State(InputState {
            keys: self.keys.iter().copied().collect(),
            buttons: self.buttons.iter().copied().collect(),
        })
    }
}

impl Default for FeedAggregator {
    fn default() -> Self {
        Self::new()
    }
}

fn button_name(button: MouseButton) -> &'static str {
    match button {
        MouseButton::Left => "left",
        MouseButton::Right => "right",
        MouseButton::Middle => "middle",
    }
}

#[cfg(test)]
mod feed_tests {
    use super::*;

    fn key(down: bool, vk: u32) -> InputEvent {
        InputEvent::Key(KeyEvent {
            down,
            vk,
            scan: 0,
            injected: false,
            ch: '\0',
            layout_id: 0,
        })
    }

    fn btn(button: MouseButton, down: bool) -> InputEvent {
        InputEvent::Mouse(MouseEventKind::Button { button, down })
    }

    fn mv(x: i32, y: i32) -> InputEvent {
        InputEvent::Mouse(MouseEventKind::Move { x, y })
    }

    fn wheel(delta: i32) -> InputEvent {
        InputEvent::Mouse(MouseEventKind::Wheel { delta })
    }

    fn state(keys: &[&'static str], buttons: &[&'static str]) -> Option<FeedMsg> {
        Some(FeedMsg::State(InputState {
            keys: keys.to_vec(),
            buttons: buttons.to_vec(),
        }))
    }

    const BOUNDS: (i32, i32, i32, i32) = (0, 0, 100, 100);

    #[test]
    fn key_down_adds_code_and_emits_state() {
        let mut feed = FeedAggregator::new();
        assert_eq!(
            feed.on_event(key(true, 0x41), BOUNDS, false).0,
            state(&["KeyA"], &[])
        );
    }

    #[test]
    fn repeated_key_down_emits_state_again() {
        let mut feed = FeedAggregator::new();
        assert!(feed.on_event(key(true, 0x41), BOUNDS, false).0.is_some());
        assert_eq!(
            feed.on_event(key(true, 0x41), BOUNDS, false).0,
            state(&["KeyA"], &[])
        );
    }

    #[test]
    fn key_up_removes_and_emits_state() {
        let mut feed = FeedAggregator::new();
        feed.on_event(key(true, 0x41), BOUNDS, false);
        assert_eq!(
            feed.on_event(key(false, 0x41), BOUNDS, false).0,
            state(&[], &[])
        );
    }

    #[test]
    fn key_up_without_down_still_emits_state() {
        let mut feed = FeedAggregator::new();
        assert_eq!(
            feed.on_event(key(false, 0x41), BOUNDS, false).0,
            state(&[], &[])
        );
    }

    #[test]
    fn unknown_key_is_ignored_without_growth() {
        let mut feed = FeedAggregator::new();
        assert_eq!(feed.on_event(key(true, 0xE7), BOUNDS, false).0, None);
        assert_eq!(feed.on_event(key(false, 0xE7), BOUNDS, false).0, None);
        assert_eq!(
            feed.on_event(key(true, 0x41), BOUNDS, false).0,
            state(&["KeyA"], &[])
        );
    }

    #[test]
    fn key_down_with_char_emits_char_after_state() {
        let mut feed = FeedAggregator::new();
        let event = InputEvent::Key(KeyEvent {
            down: true,
            vk: 0x5A,
            scan: 0x2C,
            injected: false,
            ch: 'ж',
            layout_id: 0x0419,
        });
        let (msg, extra) = feed.on_event(event, BOUNDS, false);
        assert_eq!(msg, state(&["KeyZ"], &[]));
        assert_eq!(
            extra,
            Some(FeedMsg::Char(InputChar {
                code: "KeyZ",
                ch: 'ж',
                layout_id: 0x0419
            }))
        );
    }

    #[test]
    fn key_without_char_or_unmapped_vk_emits_no_char() {
        let mut feed = FeedAggregator::new();
        let (msg, extra) = feed.on_event(key(true, 0x5A), BOUNDS, false);
        assert_eq!(msg, state(&["KeyZ"], &[]));
        assert_eq!(extra, None);
        assert_eq!(feed.on_event(key(true, 0xE7), BOUNDS, false), (None, None));
        let up = InputEvent::Key(KeyEvent {
            down: false,
            vk: 0x5A,
            scan: 0x2C,
            injected: false,
            ch: 'ж',
            layout_id: 0x0419,
        });
        let (msg, extra) = feed.on_event(up, BOUNDS, false);
        assert_eq!(msg, state(&[], &[]));
        assert_eq!(extra, None);
    }

    #[test]
    fn injected_keys_are_not_filtered() {
        let mut feed = FeedAggregator::new();
        let event = InputEvent::Key(KeyEvent {
            down: true,
            vk: 0x41,
            scan: 0,
            injected: true,
            ch: '\0',
            layout_id: 0,
        });
        assert_eq!(
            feed.on_event(event, BOUNDS, false).0,
            state(&["KeyA"], &[])
        );
    }

    #[test]
    fn multiple_keys_are_sorted_deterministically() {
        let mut feed = FeedAggregator::new();
        feed.on_event(key(true, 0x42), BOUNDS, false);
        assert_eq!(
            feed.on_event(key(true, 0x41), BOUNDS, false).0,
            state(&["KeyA", "KeyB"], &[])
        );
    }

    #[test]
    fn button_down_respects_gate() {
        let mut feed = FeedAggregator::new();
        assert_eq!(
            feed.on_event(btn(MouseButton::Left, true), BOUNDS, true).0,
            None
        );
        assert_eq!(
            feed.on_event(btn(MouseButton::Left, true), BOUNDS, false).0,
            state(&[], &["left"])
        );
    }

    #[test]
    fn button_up_is_ungated() {
        let mut feed = FeedAggregator::new();
        feed.on_event(btn(MouseButton::Left, true), BOUNDS, false);
        assert_eq!(
            feed.on_event(btn(MouseButton::Left, false), BOUNDS, true).0,
            state(&[], &[])
        );
    }

    #[test]
    fn button_up_without_down_still_emits_state() {
        let mut feed = FeedAggregator::new();
        assert_eq!(
            feed.on_event(btn(MouseButton::Right, false), BOUNDS, false).0,
            state(&[], &[])
        );
    }

    #[test]
    fn state_mixes_keys_and_buttons() {
        let mut feed = FeedAggregator::new();
        feed.on_event(key(true, 0x41), BOUNDS, false);
        feed.on_event(btn(MouseButton::Middle, true), BOUNDS, false);
        assert_eq!(
            feed.on_event(key(true, 0x42), BOUNDS, false).0,
            state(&["KeyA", "KeyB"], &["middle"])
        );
    }

    #[test]
    fn wheel_passes_nonzero_delta_only() {
        let mut feed = FeedAggregator::new();
        assert_eq!(
            feed.on_event(wheel(120), BOUNDS, false).0,
            Some(FeedMsg::Wheel(InputWheel { dir: 120 }))
        );
        assert_eq!(
            feed.on_event(wheel(-120), BOUNDS, false).0,
            Some(FeedMsg::Wheel(InputWheel { dir: -120 }))
        );
        assert_eq!(feed.on_event(wheel(0), BOUNDS, false).0, None);
    }

    #[test]
    fn move_normalizes_cursor_into_window() {
        let mut feed = FeedAggregator::new();
        assert_eq!(
            feed.on_event(mv(260, 336), (100, 200, 320, 272), false).0,
            Some(FeedMsg::Move(InputMove {
                nx: 0.0,
                ny: 0.0,
                inside: true
            }))
        );
        assert_eq!(
            feed.on_event(mv(100, 200), (100, 200, 320, 272), false).0,
            Some(FeedMsg::Move(InputMove {
                nx: -1.0,
                ny: -1.0,
                inside: true
            }))
        );
        assert_eq!(
            feed.on_event(mv(420, 472), (100, 200, 320, 272), false).0,
            Some(FeedMsg::Move(InputMove {
                nx: 1.0,
                ny: 1.0,
                inside: true
            }))
        );
        assert_eq!(
            feed.on_event(mv(260, 464), (100, 200, 320, 256), false).0,
            Some(FeedMsg::Move(InputMove {
                nx: 0.0,
                ny: 1.0625,
                inside: false
            }))
        );
    }

    #[test]
    fn zero_sized_bounds_do_not_divide_by_zero() {
        let mut feed = FeedAggregator::new();
        assert_eq!(
            feed.on_event(mv(50, 100), (100, 200, 0, 0), false).0,
            Some(FeedMsg::Move(InputMove {
                nx: -101.0,
                ny: -201.0,
                inside: false
            }))
        );
    }

    #[test]
    fn reset_clears_keys_and_buttons() {
        let mut feed = FeedAggregator::new();
        feed.on_event(key(true, 0x41), BOUNDS, false);
        feed.on_event(btn(MouseButton::Left, true), BOUNDS, false);
        feed.reset();
        assert_eq!(
            feed.on_event(key(false, 0x41), BOUNDS, false).0,
            state(&[], &[])
        );
        assert_eq!(
            feed.on_event(btn(MouseButton::Left, false), BOUNDS, false).0,
            state(&[], &[])
        );
    }
}
