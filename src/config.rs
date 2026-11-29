use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

const VALID_ANCHORS: [&str; 6] = [
    "top-left",
    "top-center",
    "top-right",
    "bottom-left",
    "bottom-center",
    "bottom-right",
];
const PATTERNS: [&str; 5] = ["solid", "bicolor", "tabby", "tabbyWhite", "calico"];
const CUSTOM_FIELDS: [&str; 10] = [
    "fur", "white", "stripe", "spotA", "spotB", "ear", "tail", "inner", "eyeLeft", "eyeRight",
];
const BASE_FIELDS: [&str; 6] = ["fur", "ear", "tail", "inner", "eyeLeft", "eyeRight"];
const FUR_FALLBACK: &str = "#a08a6c";
const CONFIG_FILE_NAME: &str = "workbuddy.cfg";

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OverlayConfig {
    pub enabled: bool,
    pub interactive: bool,
    pub monitor_id: Option<i64>,
    pub anchor: String,
    pub offset_x: i32,
    pub offset_y: i32,
    pub allow_over_taskbar: bool,
    pub scale: i32,
    pub opacity: i32,
    pub hover_fade: bool,
    pub hover_opacity: i32,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatConfig {
    pub coat: String,
    pub custom_coat: Option<Value>,
    pub custom_coat_name: String,
    pub eye_color: String,
    pub key_color: String,
    pub board_color: String,
    pub mouse_color: String,
    pub mouse_body_color: String,
    pub show_keyboard: bool,
    pub show_mouse: bool,
    pub key_labels: bool,
    pub cap_letters: bool,
    pub outline: bool,
    pub hold_keys: bool,
    pub left_mouse: bool,
    pub follow_keys: bool,
    pub privacy: bool,
    pub sleep_minutes: i32,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UiConfig {
    pub bg: String,
    pub auto_demo: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct CustomCoat {
    pub id: String,
    pub name: String,
    pub spec: Value,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Config {
    pub overlay: OverlayConfig,
    pub cat: CatConfig,
    pub ui: UiConfig,
    pub custom_coats: Vec<CustomCoat>,
    pub start_with_windows: bool,
    pub auto_check_updates: bool,
}

impl Default for Config {
    fn default() -> Self {
        Config {
            overlay: OverlayConfig {
                enabled: true,
                interactive: false,
                monitor_id: None,
                anchor: "bottom-right".to_owned(),
                offset_x: 16,
                offset_y: 16,
                allow_over_taskbar: false,
                scale: 100,
                opacity: 100,
                hover_fade: true,
                hover_opacity: 20,
            },
            cat: CatConfig {
                coat: "tuxedo".to_owned(),
                custom_coat: None,
                custom_coat_name: String::new(),
                eye_color: String::new(),
                key_color: String::new(),
                board_color: String::new(),
                mouse_color: String::new(),
                mouse_body_color: String::new(),
                show_keyboard: true,
                show_mouse: true,
                key_labels: true,
                cap_letters: false,
                outline: false,
                hold_keys: true,
                left_mouse: false,
                follow_keys: true,
                privacy: false,
                sleep_minutes: 5,
            },
            ui: UiConfig {
                bg: "#ffd978".to_owned(),
                auto_demo: false,
            },
            custom_coats: Vec::new(),
            start_with_windows: false,
            auto_check_updates: true,
        }
    }
}

pub fn normalize_hex(v: &str) -> String {
    let body = match v.trim().strip_prefix('#') {
        Some(b) => b,
        None => return String::new(),
    };
    let lowered = body.to_ascii_lowercase();
    if lowered.len() == 6 && lowered.bytes().all(|b| b.is_ascii_hexdigit()) {
        return format!("#{}", lowered);
    }
    if lowered.len() == 3 && lowered.bytes().all(|b| b.is_ascii_hexdigit()) {
        let doubled: String = lowered.chars().flat_map(|c| [c, c]).collect();
        return format!("#{}", doubled);
    }
    String::new()
}

pub fn sanitize_spec(raw: &Value) -> Value {
    let src = raw.as_object();
    let pattern = src
        .and_then(|o| o.get("pattern"))
        .and_then(Value::as_str)
        .filter(|p| PATTERNS.contains(p))
        .unwrap_or("solid");
    let mut allowed: Vec<&str> = BASE_FIELDS.to_vec();
    if pattern == "bicolor" || pattern == "tabbyWhite" {
        allowed.push("white");
    }
    if pattern == "tabby" || pattern == "tabbyWhite" {
        allowed.push("stripe");
    }
    if pattern == "calico" {
        allowed.push("spotA");
        allowed.push("spotB");
    }
    let mut spec = Map::new();
    spec.insert("pattern".to_owned(), Value::String(pattern.to_owned()));
    for field in CUSTOM_FIELDS {
        if !allowed.contains(&field) {
            continue;
        }
        let hex = src
            .and_then(|o| o.get(field))
            .and_then(Value::as_str)
            .map(normalize_hex)
            .unwrap_or_default();
        if !hex.is_empty() {
            spec.insert(field.to_owned(), Value::String(hex));
        }
    }
    if !spec.contains_key("fur") {
        spec.insert("fur".to_owned(), Value::String(FUR_FALLBACK.to_owned()));
    }
    Value::Object(spec)
}

pub fn merge_config(base: &Config, raw: &Value) -> Config {
    let mut out = base.clone();
    let Some(top) = raw.as_object() else {
        return out;
    };
    if let Some(patch) = top.get("overlay").and_then(Value::as_object) {
        let m = patched(&out.overlay, patch);
        out.overlay.enabled = m.get("enabled").is_some_and(js_truthy);
        out.overlay.interactive = m.get("interactive").is_some_and(js_truthy);
        out.overlay.monitor_id = m.get("monitorId").and_then(display_id);
        out.overlay.anchor = anchor_of(&m);
        out.overlay.offset_x = js_round(js_number_or(m.get("offsetX"), 0.0)) as i32;
        out.overlay.offset_y = js_round(js_number_or(m.get("offsetY"), 0.0)) as i32;
        out.overlay.allow_over_taskbar = m.get("allowOverTaskbar").is_some_and(js_truthy);
        out.overlay.scale = clamp_i32(js_number_or(m.get("scale"), 100.0), 40, 200);
        out.overlay.opacity = clamp_i32(js_number_or(m.get("opacity"), 100.0), 30, 100);
        out.overlay.hover_fade = !matches!(m.get("hoverFade"), Some(Value::Bool(false)));
        out.overlay.hover_opacity = clamp_i32(js_number_or(m.get("hoverOpacity"), 20.0), 5, 80);
    }
    if let Some(patch) = top.get("cat").and_then(Value::as_object) {
        let m = patched(&out.cat, patch);
        out.cat.coat = string_of(&m, "coat", &out.cat.coat);
        out.cat.custom_coat = m.get("customCoat").cloned().filter(Value::is_object);
        out.cat.custom_coat_name = string_of(&m, "customCoatName", &out.cat.custom_coat_name);
        out.cat.eye_color = string_of(&m, "eyeColor", &out.cat.eye_color);
        out.cat.key_color = string_of(&m, "keyColor", &out.cat.key_color);
        out.cat.board_color = string_of(&m, "boardColor", &out.cat.board_color);
        out.cat.mouse_color = string_of(&m, "mouseColor", &out.cat.mouse_color);
        out.cat.mouse_body_color = string_of(&m, "mouseBodyColor", &out.cat.mouse_body_color);
        out.cat.show_keyboard = m.get("showKeyboard").is_some_and(js_truthy);
        out.cat.show_mouse = m.get("showMouse").is_some_and(js_truthy);
        out.cat.key_labels = m.get("keyLabels").is_some_and(js_truthy);
        out.cat.cap_letters = m.get("capLetters").is_some_and(js_truthy);
        out.cat.outline = m.get("outline").is_some_and(js_truthy);
        out.cat.hold_keys = m.get("holdKeys").is_some_and(js_truthy);
        out.cat.left_mouse = m.get("leftMouse").is_some_and(js_truthy);
        out.cat.follow_keys = m.get("followKeys").is_some_and(js_truthy);
        out.cat.privacy = m.get("privacy").is_some_and(js_truthy);
        out.cat.sleep_minutes = clamp_i32(js_number_or(m.get("sleepMinutes"), 5.0), 1, 120);
    }
    if let Some(patch) = top.get("ui").and_then(Value::as_object) {
        let m = patched(&out.ui, patch);
        out.ui.bg = string_of(&m, "bg", &out.ui.bg);
        out.ui.auto_demo = m.get("autoDemo").is_some_and(js_truthy);
    }
    if let Some(arr) = top.get("customCoats").and_then(Value::as_array) {
        out.custom_coats = arr.iter().filter_map(custom_coat_of).collect();
    }
    if let Some(v) = top.get("startWithWindows").and_then(Value::as_bool) {
        out.start_with_windows = v;
    }
    if let Some(v) = top.get("autoCheckUpdates").and_then(Value::as_bool) {
        out.auto_check_updates = v;
    }
    out
}

pub fn apply_update(current: &Config, patch: &Value) -> Config {
    let mut merged = match serde_json::to_value(current) {
        Ok(v) => v,
        Err(_) => Value::Null,
    };
    if let (Some(dst), Some(top)) = (merged.as_object_mut(), patch.as_object()) {
        for section in ["overlay", "cat", "ui"] {
            if let Some(src) = top.get(section).and_then(Value::as_object) {
                let slot = dst
                    .entry(section.to_owned())
                    .or_insert_with(|| Value::Object(Map::new()));
                if let Some(m) = slot.as_object_mut() {
                    for (k, v) in src {
                        m.insert(k.clone(), v.clone());
                    }
                }
            }
        }
        if let Some(arr) = top.get("customCoats").filter(|v| v.is_array()) {
            dst.insert("customCoats".to_owned(), arr.clone());
        }
        for key in ["startWithWindows", "autoCheckUpdates"] {
            if let Some(b) = top.get(key).filter(|v| v.is_boolean()) {
                dst.insert(key.to_owned(), b.clone());
            }
        }
    }
    merge_config(&Config::default(), &merged)
}

pub fn config_path() -> PathBuf {
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            return dir.join(CONFIG_FILE_NAME);
        }
    }
    PathBuf::from(CONFIG_FILE_NAME)
}

pub fn load(path: &Path) -> Config {
    let mut config = fs::read_to_string(path)
        .ok()
        .and_then(|text| serde_json::from_str::<Value>(&text).ok())
        .map(|parsed| merge_config(&Config::default(), &parsed))
        .unwrap_or_default();
    config.overlay.interactive = false;
    config
}

pub fn save(path: &Path, config: &Config) -> io::Result<()> {
    let mut snapshot = config.clone();
    snapshot.overlay.interactive = false;
    let text = serde_json::to_string_pretty(&snapshot)
        .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?;
    let mut tmp = path.as_os_str().to_os_string();
    tmp.push(".tmp");
    fs::write(Path::new(&tmp), text)?;
    fs::rename(Path::new(&tmp), path)
}

fn patched<T: Serialize>(base: &T, patch: &Map<String, Value>) -> Map<String, Value> {
    let mut m = match serde_json::to_value(base) {
        Ok(Value::Object(m)) => m,
        _ => Map::new(),
    };
    for (k, v) in patch {
        m.insert(k.clone(), v.clone());
    }
    m
}

fn js_truthy(v: &Value) -> bool {
    match v {
        Value::Null => false,
        Value::Bool(b) => *b,
        Value::Number(n) => n.as_f64().is_some_and(|f| f != 0.0),
        Value::String(s) => !s.is_empty(),
        Value::Array(_) | Value::Object(_) => true,
    }
}

fn js_number(v: Option<&Value>) -> f64 {
    match v {
        None => f64::NAN,
        Some(Value::Null) => 0.0,
        Some(Value::Bool(true)) => 1.0,
        Some(Value::Bool(false)) => 0.0,
        Some(Value::Number(n)) => n.as_f64().unwrap_or(f64::NAN),
        Some(Value::String(s)) => match s.trim().parse::<f64>() {
            Ok(n) => n,
            Err(_) if s.trim().is_empty() => 0.0,
            Err(_) => f64::NAN,
        },
        Some(Value::Array(_)) | Some(Value::Object(_)) => f64::NAN,
    }
}

fn js_number_or(v: Option<&Value>, fallback: f64) -> f64 {
    let n = js_number(v);
    if n.is_nan() || n == 0.0 {
        fallback
    } else {
        n
    }
}

fn js_round(n: f64) -> f64 {
    (n + 0.5).floor()
}

fn clamp_i32(n: f64, lo: i32, hi: i32) -> i32 {
    js_round(n).clamp(f64::from(lo), f64::from(hi)) as i32
}

fn display_id(v: &Value) -> Option<i64> {
    let n = v.as_f64()?;
    if n.is_finite() && n.fract() == 0.0 {
        Some(n as i64)
    } else {
        None
    }
}

fn anchor_of(m: &Map<String, Value>) -> String {
    m.get("anchor")
        .and_then(Value::as_str)
        .filter(|a| VALID_ANCHORS.contains(a))
        .unwrap_or("bottom-right")
        .to_owned()
}

fn string_of(m: &Map<String, Value>, key: &str, base: &str) -> String {
    m.get(key)
        .and_then(Value::as_str)
        .unwrap_or(base)
        .to_owned()
}

fn custom_coat_of(c: &Value) -> Option<CustomCoat> {
    let o = c.as_object()?;
    let id = o.get("id").and_then(Value::as_str)?.to_owned();
    let name = o.get("name").and_then(Value::as_str)?.to_owned();
    let spec = o.get("spec").filter(|s| s.is_object())?;
    Some(CustomCoat {
        id,
        name,
        spec: sanitize_spec(spec),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    const ORIGINAL: &str = r##"{
  "overlay": {
    "enabled": true,
    "interactive": true,
    "monitorId": 2540134960,
    "anchor": "bottom-left",
    "offsetX": 24,
    "offsetY": -8,
    "allowOverTaskbar": true,
    "scale": 150,
    "opacity": 70,
    "hoverFade": false,
    "hoverOpacity": 55
  },
  "cat": {
    "coat": "siamese",
    "customCoat": null,
    "customCoatName": "",
    "eyeColor": "#e2b93b",
    "keyColor": "#ffffff",
    "boardColor": "#22231f",
    "mouseColor": "#f2b25c",
    "mouseBodyColor": "#fbfbf3",
    "showKeyboard": true,
    "showMouse": false,
    "keyLabels": false,
    "capLetters": true,
    "outline": true,
    "holdKeys": false,
    "leftMouse": true,
    "followKeys": false,
    "privacy": true,
    "sleepMinutes": 30
  },
  "ui": {
    "bg": "#ffd978",
    "autoDemo": true
  },
  "customCoats": [
    {
      "id": "mint",
      "name": "Mint",
      "spec": { "pattern": "calico", "fur": "#88ccaa", "white": "#ffffff", "spotA": "#ee7733" }
    }
  ],
  "startWithWindows": false,
  "autoCheckUpdates": false
}"##;

    fn parse(s: &str) -> Value {
        serde_json::from_str(s).unwrap()
    }

    fn temp_path(tag: &str) -> PathBuf {
        std::env::temp_dir().join(format!("wb-core-test-{}-{}.cfg", std::process::id(), tag))
    }

    #[test]
    fn defaults_match_original_form() {
        let c = Config::default();
        assert!(c.overlay.enabled);
        assert!(!c.overlay.interactive);
        assert_eq!(c.overlay.monitor_id, None);
        assert_eq!(c.overlay.anchor, "bottom-right");
        assert_eq!(c.overlay.offset_x, 16);
        assert_eq!(c.overlay.offset_y, 16);
        assert!(!c.overlay.allow_over_taskbar);
        assert_eq!(c.overlay.scale, 100);
        assert_eq!(c.overlay.opacity, 100);
        assert!(c.overlay.hover_fade);
        assert_eq!(c.overlay.hover_opacity, 20);
        assert_eq!(c.cat.coat, "tuxedo");
        assert_eq!(c.cat.custom_coat, None);
        assert_eq!(c.cat.custom_coat_name, "");
        assert_eq!(c.cat.eye_color, "");
        assert_eq!(c.cat.key_color, "");
        assert_eq!(c.cat.board_color, "");
        assert_eq!(c.cat.mouse_color, "");
        assert_eq!(c.cat.mouse_body_color, "");
        assert!(c.cat.show_keyboard);
        assert!(c.cat.show_mouse);
        assert!(c.cat.key_labels);
        assert!(!c.cat.cap_letters);
        assert!(!c.cat.outline);
        assert!(c.cat.hold_keys);
        assert!(!c.cat.left_mouse);
        assert!(c.cat.follow_keys);
        assert!(!c.cat.privacy);
        assert_eq!(c.cat.sleep_minutes, 5);
        assert_eq!(c.ui.bg, "#ffd978");
        assert!(!c.ui.auto_demo);
        assert_eq!(c.custom_coats, Vec::new());
        assert!(!c.start_with_windows);
        assert!(c.auto_check_updates);
        assert_eq!(merge_config(&c, &Value::Null), c);
        assert_eq!(merge_config(&c, &parse("{}")), c);
    }

    #[test]
    fn numeric_clamps_follow_js() {
        let raw = parse(
            r##"{"overlay":{"scale":500,"opacity":5,"hoverOpacity":90,"offsetX":"24"},"cat":{"sleepMinutes":300}}"##,
        );
        let c = merge_config(&Config::default(), &raw);
        assert_eq!(c.overlay.scale, 200);
        assert_eq!(c.overlay.opacity, 30);
        assert_eq!(c.overlay.hover_opacity, 80);
        assert_eq!(c.overlay.offset_x, 24);
        assert_eq!(c.cat.sleep_minutes, 120);
        let raw = parse(
            r##"{"overlay":{"scale":"abc","opacity":null,"offsetY":"2.7"},"cat":{"sleepMinutes":0}}"##,
        );
        let c = merge_config(&Config::default(), &raw);
        assert_eq!(c.overlay.scale, 100);
        assert_eq!(c.overlay.opacity, 100);
        assert_eq!(c.overlay.offset_y, 3);
        assert_eq!(c.cat.sleep_minutes, 5);
        let raw = parse(r##"{"overlay":{"offsetX":40.4},"cat":{"sleepMinutes":-50}}"##);
        let c = merge_config(&Config::default(), &raw);
        assert_eq!(c.overlay.offset_x, 40);
        assert_eq!(c.cat.sleep_minutes, 1);
    }

    #[test]
    fn hover_fade_is_only_strict_false() {
        let cases = [
            (Value::Bool(false), false),
            (Value::Bool(true), true),
            (Value::Null, true),
            (parse("0"), true),
            (Value::String(String::new()), true),
        ];
        for (value, expected) in cases {
            let raw = serde_json::json!({ "overlay": { "hoverFade": value } });
            let c = merge_config(&Config::default(), &raw);
            assert_eq!(c.overlay.hover_fade, expected);
        }
    }

    #[test]
    fn anchor_validation() {
        let bad = merge_config(&Config::default(), &parse(r##"{"overlay":{"anchor":"left"}}"##));
        assert_eq!(bad.overlay.anchor, "bottom-right");
        let good = merge_config(
            &Config::default(),
            &parse(r##"{"overlay":{"anchor":"top-center"}}"##),
        );
        assert_eq!(good.overlay.anchor, "top-center");
    }

    #[test]
    fn partial_patch_keeps_other_fields() {
        let c = merge_config(&Config::default(), &parse(r##"{"overlay":{"scale":150}}"##));
        assert_eq!(c.overlay.scale, 150);
        assert_eq!(c.overlay.offset_x, 16);
        assert!(c.overlay.enabled);
        assert_eq!(c.cat.coat, "tuxedo");
        assert_eq!(c.cat.sleep_minutes, 5);
        assert_eq!(c.ui.bg, "#ffd978");
        assert!(c.auto_check_updates);
    }

    #[test]
    fn custom_coats_filter_and_sanitize() {
        let raw = parse(
            r##"{"customCoats":[
            {"id":"a","name":"A","spec":{"pattern":"calico","fur":"#AABBCC","white":"#ffffff"}},
            {"name":"NoId","spec":{"pattern":"solid"}},
            {"id":"b","spec":{"pattern":"solid"}},
            {"id":"c","name":"NoSpec","spec":"x"},
            {"id":"d","name":"D","spec":{"pattern":"weird","fur":"zzz"}}
        ]}"##,
        );
        let c = merge_config(&Config::default(), &raw);
        assert_eq!(c.custom_coats.len(), 2);
        assert_eq!(c.custom_coats[0].id, "a");
        assert_eq!(c.custom_coats[0].name, "A");
        assert_eq!(c.custom_coats[0].spec["pattern"], "calico");
        assert_eq!(c.custom_coats[0].spec["fur"], "#aabbcc");
        assert!(c.custom_coats[0].spec.get("white").is_none());
        assert_eq!(c.custom_coats[1].id, "d");
        assert_eq!(c.custom_coats[1].spec["pattern"], "solid");
        assert_eq!(c.custom_coats[1].spec["fur"], "#a08a6c");
    }

    #[test]
    fn startup_flags_require_strict_bool() {
        let c = merge_config(
            &Config::default(),
            &parse(r##"{"startWithWindows":"true","autoCheckUpdates":"false"}"##),
        );
        assert!(!c.start_with_windows);
        assert!(c.auto_check_updates);
        let c = merge_config(
            &Config::default(),
            &parse(r##"{"startWithWindows":true,"autoCheckUpdates":false}"##),
        );
        assert!(c.start_with_windows);
        assert!(!c.auto_check_updates);
    }

    #[test]
    fn normalize_hex_cases() {
        assert_eq!(normalize_hex("#AbC123"), "#abc123");
        assert_eq!(normalize_hex("#abc"), "#aabbcc");
        assert_eq!(normalize_hex("abc123"), "");
        assert_eq!(normalize_hex("  #12g  "), "");
        assert_eq!(normalize_hex(""), "");
        assert_eq!(normalize_hex("#12"), "");
    }

    #[test]
    fn sanitize_spec_cases() {
        let spec = sanitize_spec(&parse(r##"{"pattern":"dragon","fur":"#112233"}"##));
        assert_eq!(spec["pattern"], "solid");
        assert_eq!(spec["fur"], "#112233");
        let calico = sanitize_spec(
            &parse(
                r##"{"pattern":"calico","fur":"#111111","white":"#ffffff","stripe":"#222222","spotA":"#333333","ear":"#444444"}"##,
            ),
        );
        assert!(calico.get("white").is_none());
        assert!(calico.get("stripe").is_none());
        assert_eq!(calico["spotA"], "#333333");
        assert_eq!(calico["ear"], "#444444");
        let fallback = sanitize_spec(&parse(r##"{"pattern":"tabby","fur":"not-a-color"}"##));
        assert_eq!(fallback["fur"], "#a08a6c");
        assert!(fallback.get("stripe").is_none());
        let tabby = sanitize_spec(
            &parse(r##"{"pattern":"tabby","fur":"#abc","stripe":"#4d3d2b"}"##),
        );
        assert_eq!(tabby["fur"], "#aabbcc");
        assert_eq!(tabby["stripe"], "#4d3d2b");
    }

    #[test]
    fn apply_update_preserves_untouched_fields() {
        let current = merge_config(
            &Config::default(),
            &parse(
                r##"{"overlay":{"scale":150,"offsetX":40},"cat":{"coat":"siamese","sleepMinutes":30},"startWithWindows":true}"##,
            ),
        );
        let updated = apply_update(
            &current,
            &parse(r##"{"ui":{"bg":"#ffffff"},"overlay":{"opacity":60}}"##),
        );
        assert_eq!(updated.overlay.opacity, 60);
        assert_eq!(updated.overlay.scale, 150);
        assert_eq!(updated.overlay.offset_x, 40);
        assert_eq!(updated.cat.coat, "siamese");
        assert_eq!(updated.cat.sleep_minutes, 30);
        assert_eq!(updated.ui.bg, "#ffffff");
        assert!(updated.start_with_windows);
        let with_coats = apply_update(
            &updated,
            &parse(
                r##"{"customCoats":[{"id":"z","name":"Z","spec":{"pattern":"solid","fur":"#123456"}}]}"##,
            ),
        );
        assert_eq!(with_coats.custom_coats.len(), 1);
        assert_eq!(with_coats.custom_coats[0].spec["fur"], "#123456");
        assert_eq!(with_coats.overlay.scale, 150);
        assert_eq!(with_coats.ui.bg, "#ffffff");
        assert_eq!(with_coats.cat.coat, "siamese");
    }

    #[test]
    fn original_config_json_loads_and_forces_interactive_off() {
        let path = temp_path("original");
        fs::write(&path, ORIGINAL).unwrap();
        let c = load(&path);
        fs::remove_file(&path).unwrap();
        assert!(!c.overlay.interactive);
        assert_eq!(c.overlay.monitor_id, Some(2540134960));
        assert_eq!(c.overlay.anchor, "bottom-left");
        assert_eq!(c.overlay.scale, 150);
        assert!(!c.overlay.hover_fade);
        assert_eq!(c.overlay.hover_opacity, 55);
        assert_eq!(c.cat.coat, "siamese");
        assert!(c.cat.privacy);
        assert!(c.ui.auto_demo);
        assert_eq!(c.custom_coats.len(), 1);
        assert!(c.custom_coats[0].spec.get("white").is_none());
        assert_eq!(c.custom_coats[0].spec["spotA"], "#ee7733");
        assert!(!c.start_with_windows);
        assert!(!c.auto_check_updates);
    }

    #[test]
    fn broken_or_missing_file_yields_defaults() {
        let missing = load(&temp_path("missing"));
        assert_eq!(missing, Config::default());
        let path = temp_path("broken");
        fs::write(&path, "{ not json").unwrap();
        let broken = load(&path);
        fs::remove_file(&path).unwrap();
        assert_eq!(broken, Config::default());
    }

    #[test]
    fn save_writes_pretty_json_and_reloads_equal() {
        let mut c = Config::default();
        c.overlay.scale = 180;
        c.cat.sleep_minutes = 45;
        c.custom_coats.push(CustomCoat {
            id: "k".to_owned(),
            name: "K".to_owned(),
            spec: sanitize_spec(
                &parse(r##"{"pattern":"bicolor","fur":"#abcdef","white":"#f1f2f3"}"##),
            ),
        });
        let path = temp_path("save");
        save(&path, &c).unwrap();
        let text = fs::read_to_string(&path).unwrap();
        let reloaded = load(&path);
        fs::remove_file(&path).unwrap();
        assert!(!text.contains("interactive\": true"));
        assert!(text.contains("  \"scale\": 180"));
        assert_eq!(reloaded, c);
        assert!(!fs::exists(path.with_extension("cfg.tmp")).unwrap_or(false));
    }

    #[test]
    fn save_to_directory_path_is_error() {
        let dir = std::env::temp_dir().join(format!("wb-core-test-dir-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let result = save(&dir, &Config::default());
        fs::remove_dir(&dir).ok();
        assert!(result.is_err());
    }
}
