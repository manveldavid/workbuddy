const DIGITS: [&str; 10] = ["Digit0", "Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9"];
const LETTERS: [&str; 26] = ["KeyA", "KeyB", "KeyC", "KeyD", "KeyE", "KeyF", "KeyG", "KeyH", "KeyI", "KeyJ", "KeyK", "KeyL", "KeyM", "KeyN", "KeyO", "KeyP", "KeyQ", "KeyR", "KeyS", "KeyT", "KeyU", "KeyV", "KeyW", "KeyX", "KeyY", "KeyZ"];
const FN: [&str; 12] = ["F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12"];
const NUMPAD: [&str; 10] = ["Numpad0", "Numpad1", "Numpad2", "Numpad3", "Numpad4", "Numpad5", "Numpad6", "Numpad7", "Numpad8", "Numpad9"];

pub fn vk_to_code(vk: u32) -> Option<&'static str> {
    match vk {
        0x08 => Some("Backspace"),
        0x09 => Some("Tab"),
        0x0D => Some("Enter"),
        0x1B => Some("Escape"),
        0x14 => Some("CapsLock"),
        0x20 => Some("Space"),
        0x21 => Some("PageUp"),
        0x22 => Some("PageDown"),
        0x23 => Some("End"),
        0x24 => Some("Home"),
        0x25 => Some("ArrowLeft"),
        0x26 => Some("ArrowUp"),
        0x27 => Some("ArrowRight"),
        0x28 => Some("ArrowDown"),
        0x2D => Some("Insert"),
        0x2E => Some("Delete"),
        0x30..=0x39 => Some(DIGITS[(vk - 0x30) as usize]),
        0x41..=0x5A => Some(LETTERS[(vk - 0x41) as usize]),
        0x5B => Some("MetaLeft"),
        0x5C => Some("MetaRight"),
        0x60..=0x69 => Some(NUMPAD[(vk - 0x60) as usize]),
        0x6A => Some("NumpadMultiply"),
        0x6B => Some("NumpadAdd"),
        0x6D => Some("NumpadSubtract"),
        0x6E => Some("NumpadDecimal"),
        0x6F => Some("NumpadDivide"),
        0x70..=0x7B => Some(FN[(vk - 0x70) as usize]),
        0x90 => Some("NumLock"),
        0x10 | 0xA0 => Some("ShiftLeft"),
        0xA1 => Some("ShiftRight"),
        0x11 | 0xA2 => Some("ControlLeft"),
        0xA3 => Some("ControlRight"),
        0x12 | 0xA4 => Some("AltLeft"),
        0xA5 => Some("AltRight"),
        0xBA => Some("Semicolon"),
        0xBB => Some("Equal"),
        0xBC => Some("Comma"),
        0xBD => Some("Minus"),
        0xBE => Some("Period"),
        0xBF => Some("Slash"),
        0xC0 => Some("Backquote"),
        0xDB => Some("BracketLeft"),
        0xDC => Some("Backslash"),
        0xDD => Some("BracketRight"),
        0xDE => Some("Quote"),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const CAT_KEYS: [&str; 66] = [
        "Backquote", "Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Digit0", "Minus", "Equal", "Backspace",
        "Tab", "KeyQ", "KeyW", "KeyE", "KeyR", "KeyT", "KeyY", "KeyU", "KeyI", "KeyO", "KeyP", "BracketLeft", "BracketRight", "Backslash",
        "CapsLock", "KeyA", "KeyS", "KeyD", "KeyF", "KeyG", "KeyH", "KeyJ", "KeyK", "KeyL", "Semicolon", "Quote", "Enter",
        "ShiftLeft", "KeyZ", "KeyX", "KeyC", "KeyV", "KeyB", "KeyN", "KeyM", "Comma", "Period", "Slash", "ShiftRight",
        "ControlLeft", "MetaLeft", "AltLeft", "Space", "AltRight", "MetaRight", "ControlRight",
        "Escape", "F1", "F2", "F3", "F4", "F5",
    ];

    #[test]
    fn every_cat_js_code_is_reachable() {
        let produced: Vec<&str> = (0u32..=0xFF).filter_map(vk_to_code).collect();
        for code in CAT_KEYS {
            assert!(produced.contains(&code), "{code} unreachable from any VK");
        }
    }

    #[test]
    fn spot_checks() {
        assert_eq!(vk_to_code(0x41), Some("KeyA"));
        assert_eq!(vk_to_code(0x31), Some("Digit1"));
        assert_eq!(vk_to_code(0x20), Some("Space"));
        assert_eq!(vk_to_code(0x0D), Some("Enter"));
        assert_eq!(vk_to_code(0xA1), Some("ShiftRight"));
        assert_eq!(vk_to_code(0xDE), Some("Quote"));
        assert_eq!(vk_to_code(0xE7), None);
        assert_eq!(vk_to_code(0x00), None);
        assert_eq!(vk_to_code(0x6C), None);
        assert_eq!(vk_to_code(0xFF), None);
    }

    #[test]
    fn function_keys_f1_f12() {
        for (i, code) in FN.iter().enumerate() {
            assert_eq!(vk_to_code(0x70 + i as u32), Some(*code));
        }
    }

    #[test]
    fn navigation_keys() {
        for (vk, code) in [
            (0x25, "ArrowLeft"), (0x26, "ArrowUp"), (0x27, "ArrowRight"), (0x28, "ArrowDown"),
            (0x2D, "Insert"), (0x2E, "Delete"), (0x24, "Home"), (0x23, "End"),
            (0x21, "PageUp"), (0x22, "PageDown"), (0x90, "NumLock"),
        ] {
            assert_eq!(vk_to_code(vk), Some(code));
        }
    }

    #[test]
    fn numpad_keys() {
        for (i, code) in NUMPAD.iter().enumerate() {
            assert_eq!(vk_to_code(0x60 + i as u32), Some(*code));
        }
        for (vk, code) in [
            (0x6A, "NumpadMultiply"), (0x6B, "NumpadAdd"), (0x6D, "NumpadSubtract"),
            (0x6E, "NumpadDecimal"), (0x6F, "NumpadDivide"),
        ] {
            assert_eq!(vk_to_code(vk), Some(code));
        }
    }

    #[test]
    fn digits_and_letters_ranges() {
        for (i, code) in DIGITS.iter().enumerate() {
            assert_eq!(vk_to_code(0x30 + i as u32), Some(*code));
        }
        for (i, code) in LETTERS.iter().enumerate() {
            assert_eq!(vk_to_code(0x41 + i as u32), Some(*code));
        }
    }

    #[test]
    fn left_right_modifier_pairs() {
        assert_eq!(vk_to_code(0x10), Some("ShiftLeft"));
        assert_eq!(vk_to_code(0xA0), Some("ShiftLeft"));
        assert_eq!(vk_to_code(0xA1), Some("ShiftRight"));
        assert_ne!(vk_to_code(0xA0), vk_to_code(0xA1));
        assert_eq!(vk_to_code(0x11), Some("ControlLeft"));
        assert_eq!(vk_to_code(0xA2), Some("ControlLeft"));
        assert_eq!(vk_to_code(0xA3), Some("ControlRight"));
        assert_ne!(vk_to_code(0xA2), vk_to_code(0xA3));
        assert_eq!(vk_to_code(0x12), Some("AltLeft"));
        assert_eq!(vk_to_code(0xA4), Some("AltLeft"));
        assert_eq!(vk_to_code(0xA5), Some("AltRight"));
        assert_ne!(vk_to_code(0xA4), vk_to_code(0xA5));
        assert_eq!(vk_to_code(0x5B), Some("MetaLeft"));
        assert_eq!(vk_to_code(0x5C), Some("MetaRight"));
        assert_ne!(vk_to_code(0x5B), vk_to_code(0x5C));
    }
}
