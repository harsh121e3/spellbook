//! Automatic Studio-Quality Game Cover, Hero Banner & Transparent Logo Fetcher.
//!
//! Fetches three dedicated art assets automatically for ANY game (Steam, Epic, Xbox, Riot,
//! console exclusives like Bloodborne, or custom `.exe` additions) with zero API key:
//! 1. `cover_data_url`: High-res vertical `2:3` studio box-art poster (`library_600x900_2x.jpg`
//!    or curated portrait box art from LaunchBox / SteamGridDB / PlayStation / IGDB / ArtStation / Pinterest).
//! 2. `hero_data_url`: Ultra-wide cinematic textless hero key art (`library_hero.jpg` / 4K key art).
//! 3. `logo_data_url`: Authentic transparent PNG game title logo (`logo.png` / verified alpha ClearLogo PNG).
//!
//! All three assets are cached persistently under `%APPDATA%\Spellbook\covers\v3_<key>_*.img`.

use std::collections::HashMap;
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::Command;
use std::sync::{LazyLock, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use serde_json::Value;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const CHROME_UA: &str =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

static LAST_PICKED_COVER: LazyLock<Mutex<HashMap<String, String>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));
static LAST_PICKED_HERO: LazyLock<Mutex<HashMap<String, String>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct GameArtBundle {
    pub cover_data_url: Option<String>,
    pub hero_data_url: Option<String>,
    pub logo_data_url: Option<String>,
}

fn covers_dir() -> PathBuf {
    let base = std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
    base.join("Spellbook").join("covers")
}

fn safe_cache_key(exe_name: &str, game_name: &str) -> String {
    let raw = if !exe_name.trim().is_empty() {
        exe_name.trim()
    } else {
        game_name.trim()
    };
    let clean: String = raw
        .to_ascii_lowercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '_' })
        .collect();
    if clean.is_empty() {
        "game".to_string()
    } else {
        clean
    }
}

fn cache_slot_path(key: &str, slot: &str) -> PathBuf {
    covers_dir().join(format!("v3_{key}_{slot}.img"))
}

fn encode_base64(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity((bytes.len() + 2) / 3 * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((triple >> 18) & 0x3F) as usize] as char);
        out.push(TABLE[((triple >> 12) & 0x3F) as usize] as char);
        if chunk.len() > 1 {
            out.push(TABLE[((triple >> 6) & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(TABLE[(triple & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
    }
    out
}

fn detect_mime(bytes: &[u8]) -> Option<&'static str> {
    if bytes.len() < 12 {
        return None;
    }
    if bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF {
        Some("image/jpeg")
    } else if bytes.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]) {
        Some("image/png")
    } else if bytes.starts_with(b"RIFF") && &bytes[8..12] == b"WEBP" {
        Some("image/webp")
    } else {
        None
    }
}

fn bytes_to_data_url(bytes: &[u8]) -> Option<String> {
    let mime = detect_mime(bytes)?;
    Some(format!("data:{mime};base64,{}", encode_base64(bytes)))
}

/// Parses `(width, height)` from PNG, JPEG, or WebP headers without external dependencies.
fn image_dimensions(bytes: &[u8]) -> Option<(u32, u32)> {
    // PNG: IHDR starts at byte 8 (4 len + 4 "IHDR" + 4 width + 4 height)
    if bytes.len() >= 24 && bytes.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]) {
        let w = u32::from_be_bytes([bytes[16], bytes[17], bytes[18], bytes[19]]);
        let h = u32::from_be_bytes([bytes[20], bytes[21], bytes[22], bytes[23]]);
        if w > 0 && h > 0 {
            return Some((w, h));
        }
    }
    // JPEG: walk markers until SOF0..SOF3 / SOF5..SOF7 / SOF9..SOF11 / SOF13..SOF15
    if bytes.len() > 4 && bytes[0] == 0xFF && bytes[1] == 0xD8 {
        let mut i = 2usize;
        while i + 4 < bytes.len() {
            if bytes[i] != 0xFF {
                i += 1;
                continue;
            }
            while i < bytes.len() && bytes[i] == 0xFF {
                i += 1;
            }
            if i >= bytes.len() {
                break;
            }
            let marker = bytes[i];
            i += 1;
            if marker == 0xD8 || marker == 0xD9 || marker == 0x01 || (0xD0..=0xD7).contains(&marker)
            {
                continue;
            }
            if i + 2 > bytes.len() {
                break;
            }
            let seg_len = u16::from_be_bytes([bytes[i], bytes[i + 1]]) as usize;
            if seg_len < 2 || i + seg_len > bytes.len() {
                break;
            }
            let is_sof = matches!(
                marker,
                0xC0 | 0xC1 | 0xC2 | 0xC3 | 0xC5 | 0xC6 | 0xC7 | 0xC9 | 0xCA | 0xCB | 0xCD | 0xCE | 0xCF
            );
            if is_sof && i + 7 < bytes.len() {
                let h = u16::from_be_bytes([bytes[i + 3], bytes[i + 4]]) as u32;
                let w = u16::from_be_bytes([bytes[i + 5], bytes[i + 6]]) as u32;
                if w > 0 && h > 0 {
                    return Some((w, h));
                }
            }
            i += seg_len;
        }
    }
    // WebP (VP8X / VP8L / VP8)
    if bytes.len() >= 30 && bytes.starts_with(b"RIFF") && &bytes[8..12] == b"WEBP" {
        if &bytes[12..16] == b"VP8X" {
            let w = 1 + (bytes[24] as u32 | ((bytes[25] as u32) << 8) | ((bytes[26] as u32) << 16));
            let h = 1 + (bytes[27] as u32 | ((bytes[28] as u32) << 8) | ((bytes[29] as u32) << 16));
            return Some((w, h));
        }
        if &bytes[12..16] == b"VP8L" && bytes[20] == 0x2F {
            let b0 = bytes[21] as u32;
            let b1 = bytes[22] as u32;
            let b2 = bytes[23] as u32;
            let b3 = bytes[24] as u32;
            let w = 1 + (b0 | ((b1 & 0x3F) << 8));
            let h = 1 + ((b1 >> 6) | (b2 << 2) | ((b3 & 0x0F) << 10));
            return Some((w, h));
        }
        if &bytes[12..16] == b"VP8 " && bytes.len() >= 30 {
            let w = (u16::from_le_bytes([bytes[26], bytes[27]]) & 0x3FFF) as u32;
            let h = (u16::from_le_bytes([bytes[28], bytes[29]]) & 0x3FFF) as u32;
            if w > 0 && h > 0 {
                return Some((w, h));
            }
        }
    }
    None
}

/// Checks if a PNG has genuine alpha transparency (`RGBA` color_type 6, `Grayscale+Alpha` 4,
/// or indexed palette with `tRNS` chunk), rejecting opaque white-box JPEGs/PNGs for logos.
fn is_transparent_png(bytes: &[u8]) -> bool {
    if bytes.len() < 29 || !bytes.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]) {
        return false;
    }
    let color_type = bytes[25];
    if color_type == 6 || color_type == 4 {
        return true;
    }
    // Indexed PNG (color_type == 3) or RGB with tRNS transparency chunk
    bytes.windows(4).take(4096).any(|w| w == b"tRNS")
}

fn load_slot(key: &str, slot: &str) -> Option<String> {
    let bytes = std::fs::read(cache_slot_path(key, slot)).ok()?;
    bytes_to_data_url(&bytes)
}

fn save_slot(key: &str, slot: &str, bytes: &[u8]) {
    let dir = covers_dir();
    let _ = std::fs::create_dir_all(&dir);
    let _ = std::fs::write(cache_slot_path(key, slot), bytes);
}

/// Loads previously cached v3 studio poster, hero banner & transparent logo from `%APPDATA%\Spellbook\covers\`.
pub fn load_cached_art_bundle(exe_name: &str, game_name: &str) -> GameArtBundle {
    let key = safe_cache_key(exe_name, game_name);
    GameArtBundle {
        cover_data_url: load_slot(&key, "cover"),
        hero_data_url: load_slot(&key, "hero"),
        logo_data_url: load_slot(&key, "logo"),
    }
}

/// Backwards-compatible helper returning the cached poster data URL.
pub fn load_cached_cover(exe_name: &str, game_name: &str) -> Option<String> {
    load_cached_art_bundle(exe_name, game_name).cover_data_url
}

fn url_encode_query(q: &str) -> String {
    let mut out = String::with_capacity(q.len() * 2);
    for b in q.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' => out.push(b as char),
            b' ' => out.push('+'),
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

fn clean_search_title(raw: &str) -> String {
    let mut s = raw.trim().to_string();
    if let Some(stripped) = s.strip_suffix(".exe").or_else(|| s.strip_suffix(".EXE")) {
        s = stripped.to_string();
    }
    // Split PascalCase names like HogwartsLegacy -> Hogwarts Legacy
    let mut spaced = String::with_capacity(s.len() + 6);
    let chars: Vec<char> = s.chars().collect();
    for (i, &c) in chars.iter().enumerate() {
        if i > 0 && c.is_uppercase() && chars[i - 1].is_lowercase() && !spaced.ends_with(' ') {
            spaced.push(' ');
        }
        spaced.push(if c == '_' || c == '-' { ' ' } else { c });
    }
    let noise = [
        "director's cut",
        "directors cut",
        "enhanced",
        "remastered",
        "definitive edition",
        "complete edition",
        "game of the year",
        "goty",
        "deluxe edition",
        "ultimate edition",
        "standard edition",
        "win64 shipping",
        "shipping",
    ];
    let mut lower = spaced.to_lowercase();
    for n in noise {
        if let Some(pos) = lower.find(n) {
            spaced.replace_range(pos..pos + n.len(), "");
            lower = spaced.to_lowercase();
        }
    }
    spaced
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn tokenize(s: &str) -> Vec<String> {
    s.to_ascii_lowercase()
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|w| !w.is_empty() && !matches!(*w, "the" | "of" | "and" | "edition" | "cut"))
        .map(|w| w.to_string())
        .collect()
}

fn curl_bytes(url: &str, timeout_secs: &str) -> Option<Vec<u8>> {
    let out = Command::new("curl.exe")
        .args(["-fsSL", "--max-time", timeout_secs, "-A", CHROME_UA, url])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;
    if !out.status.success() || out.stdout.is_empty() {
        return None;
    }
    Some(out.stdout)
}

fn curl_json(url: &str) -> Option<Value> {
    let bytes = curl_bytes(url, "8")?;
    serde_json::from_slice(&bytes).ok()
}

/// Resolves a game title to its authentic Steam AppID via Steam's public Store Search API,
/// applying strict title token matching so console exclusives (e.g. Bloodborne) never
/// accidentally match unrelated indie games or DLCs.
fn resolve_steam_appid(query: &str) -> Option<u64> {
    let enc = url_encode_query(query);
    let url = format!("https://store.steampowered.com/api/storesearch/?term={enc}&l=english&cc=US");
    let val = curl_json(&url)?;
    let items = val.get("items")?.as_array()?;
    let q_tokens = tokenize(query);
    if q_tokens.is_empty() {
        return None;
    }

    let mut best: Option<(i32, u64)> = None;
    for item in items.iter().take(10) {
        let Some(name) = item.get("name").and_then(|v| v.as_str()) else {
            continue;
        };
        let Some(id) = item.get("id").and_then(|v| v.as_u64()) else {
            continue;
        };
        let lower_name = name.to_ascii_lowercase();
        if (lower_name.contains("soundtrack")
            || lower_name.contains("artbook")
            || lower_name.contains(" ost")
            || lower_name.contains("demo")
            || lower_name.contains("bundle"))
            && !query.to_ascii_lowercase().contains("soundtrack")
        {
            continue;
        }
        let n_tokens = tokenize(name);
        if n_tokens.is_empty() {
            continue;
        }
        let matched = q_tokens
            .iter()
            .filter(|qt| n_tokens.iter().any(|nt| nt == *qt))
            .count();
        // Every query word must match (or >= 75% for 4+ word titles)
        let ratio = matched as f32 / q_tokens.len() as f32;
        if ratio < 0.75 || (q_tokens.len() <= 3 && matched < q_tokens.len()) {
            continue;
        }
        // Prefer closest token length (avoids picking sequels/DLC packs when base game matches)
        let extra = (n_tokens.len() as i32 - q_tokens.len() as i32).abs();
        let exact_bonus = if lower_name == query.to_ascii_lowercase() {
            50
        } else {
            0
        };
        let score = (matched as i32) * 30 - extra * 6 + exact_bonus;
        if best.map(|(bs, _)| score > bs).unwrap_or(true) {
            best = Some((score, id));
        }
    }
    best.map(|(_, id)| id)
}

fn is_blocked_url(lower: &str, allow_logo_word: bool) -> bool {
    const BLOCKED: &[&str] = &[
        "shutterstock",
        "istockphoto",
        "gettyimages",
        "alamy",
        "dreamstime",
        "123rf",
        "vecteezy",
        "ytimg.com",
        "youtube.com",
        "tiktok",
        "facebook.com",
        "fbsbx.com",
        "ebay",
        "amazon.com",
        "aliexpress",
        "etsy.com",
        "redbubble",
        "walmart",
        "target.com",
        "gamestop",
        "bestbuy",
        "mercari",
        "preview.redd.it",
        "encrypted-tbn",
        "cosplay",
        "screenshot",
        "gameplay",
        "walkthrough",
        "guide",
        "review",
        "250t.",
        "w_250",
        "w_300",
        "150x150",
        "avatar",
        ".gif",
        ".svg",
    ];
    if BLOCKED.iter().any(|b| lower.contains(b)) {
        return true;
    }
    if !allow_logo_word && (lower.contains("logo") || lower.contains("icon")) {
        return true;
    }
    false
}

fn score_poster_url(url: &str) -> Option<u8> {
    let lower = url.to_ascii_lowercase();
    if is_blocked_url(&lower, false) {
        return None;
    }
    // S-Tier: Dedicated game box-art databases & official store CDNs
    if lower.contains("steamstatic.com")
        || lower.contains("cdn2.steamgriddb.com")
        || lower.contains("images.launchbox-app.com")
        || lower.contains("images.igdb.com")
        || lower.contains("image.api.playstation.com")
        || lower.contains("cdn1.epicgames.com")
        || lower.contains("store-images.s-microsoft.com")
    {
        return Some(100);
    }
    // A-Tier: Clean high-res poster & art hosts
    if lower.contains("i.pinimg.com/originals/")
        || lower.contains("cdna.artstation.com")
        || lower.contains("cdnb.artstation.com")
        || lower.contains("mir-s3-cdn-cf.behance.net")
        || lower.contains("cdn.displate.com/artwork/")
        || lower.contains("upload.wikimedia.org")
    {
        return Some(90);
    }
    if lower.contains("i.pinimg.com/")
        || lower.contains("images-wixmp-")
        || lower.contains("m.media-amazon.com/images/")
        || lower.contains("images.alphacoders.com")
    {
        return Some(75);
    }
    Some(55)
}

fn score_hero_url(url: &str) -> Option<u8> {
    let lower = url.to_ascii_lowercase();
    if is_blocked_url(&lower, false) {
        return None;
    }
    if lower.contains("steamstatic.com")
        || lower.contains("cdn2.steamgriddb.com")
        || lower.contains("image.api.playstation.com")
        || lower.contains("cdn1.epicgames.com")
        || lower.contains("images.igdb.com")
        || lower.contains("w.wallhaven.cc/full/")
    {
        return Some(100);
    }
    if lower.contains("images.alphacoders.com")
        || lower.contains("cdna.artstation.com")
        || lower.contains("cdnb.artstation.com")
        || lower.contains("wallpapercave.com")
        || lower.contains("i.pinimg.com/originals/")
    {
        return Some(88);
    }
    Some(55)
}

fn score_logo_url(url: &str) -> Option<u8> {
    let lower = url.to_ascii_lowercase();
    if is_blocked_url(&lower, true) {
        return None;
    }
    if !lower.contains(".png") && !lower.contains("steamgriddb") && !lower.contains("launchbox") {
        return None;
    }
    if lower.contains("steamstatic.com")
        || lower.contains("cdn2.steamgriddb.com")
        || lower.contains("images.launchbox-app.com")
    {
        return Some(100);
    }
    if lower.contains("pngplay.com")
        || lower.contains("pngall.com")
        || lower.contains("nicepng.com")
        || lower.contains("1000logos.net")
        || lower.contains("logos-world.net")
        || lower.contains("upload.wikimedia.org")
        || lower.contains("cleanpng")
        || lower.contains("pngmart")
    {
        return Some(86);
    }
    Some(60)
}

fn collect_bing_urls(
    search_phrase: &str,
    qft: &str,
    scorer: fn(&str) -> Option<u8>,
    out: &mut Vec<(u8, String)>,
) {
    let enc = url_encode_query(search_phrase);
    let url = format!(
        "https://www.bing.com/images/async?q={enc}&first=1&count=24&adlt=strict&qft={qft}"
    );
    let Some(bytes) = curl_bytes(&url, "8") else {
        return;
    };
    let html = String::from_utf8_lossy(&bytes);
    const MARKER: &str = "murl&quot;:&quot;";
    let mut rest = html.as_ref();
    let mut added = 0usize;

    while let Some(pos) = rest.find(MARKER) {
        let after = &rest[pos + MARKER.len()..];
        let Some(end) = after.find("&quot;") else {
            break;
        };
        let raw_url = after[..end].replace("&amp;", "&");
        rest = &after[end + 6..];

        if raw_url.starts_with("http://") || raw_url.starts_with("https://") {
            if let Some(score) = scorer(&raw_url) {
                if !out.iter().any(|(_, existing)| existing == &raw_url) {
                    out.push((score, raw_url));
                    added += 1;
                    if added >= 20 {
                        break;
                    }
                }
            }
        }
    }
}

fn download_matching_image<F>(
    urls: Vec<String>,
    min_bytes: usize,
    max_bytes: usize,
    validator: F,
) -> Option<(String, Vec<u8>)>
where
    F: Fn(&[u8]) -> bool,
{
    for url in urls.into_iter().take(12) {
        if let Some(bytes) = curl_bytes(&url, "9") {
            if bytes.len() >= min_bytes && bytes.len() <= max_bytes && detect_mime(&bytes).is_some()
            {
                if validator(&bytes) {
                    return Some((url, bytes));
                }
            }
        }
    }
    None
}

fn pick_ordered_pool(
    mut scored: Vec<(u8, String)>,
    key: &str,
    shuffle: bool,
    last_map: &LazyLock<Mutex<HashMap<String, String>>>,
) -> Vec<String> {
    scored.sort_by(|a, b| b.0.cmp(&a.0));
    let pool: Vec<String> = scored.into_iter().take(16).map(|(_, u)| u).collect();
    if !shuffle || pool.len() <= 1 {
        return pool;
    }
    let prev = last_map.lock().ok().and_then(|m| m.get(key).cloned());
    let seed = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos() as usize)
        .unwrap_or(1);
    let start_idx = seed % pool.len();
    let mut ordered = Vec::with_capacity(pool.len());
    for i in 0..pool.len() {
        let u = &pool[(start_idx + i) % pool.len()];
        if prev.as_deref() == Some(u.as_str()) {
            continue;
        }
        ordered.push(u.clone());
    }
    if let Some(p) = prev {
        if !ordered.contains(&p) {
            ordered.push(p);
        }
    }
    ordered
}

/// Fetches studio-grade vertical box art (`cover`), wide key art (`hero`), and official
/// transparent PNG title logo (`logo`) automatically for any game, with persistent local cache.
pub fn fetch_game_art_bundle(
    game_name: &str,
    exe_name: &str,
    shuffle: bool,
) -> Result<GameArtBundle, String> {
    let key = safe_cache_key(exe_name, game_name);
    let mut bundle = load_cached_art_bundle(exe_name, game_name);

    // Fast path: all 3 slots cached and user isn't shuffling
    if !shuffle
        && bundle.cover_data_url.is_some()
        && bundle.hero_data_url.is_some()
        && bundle.logo_data_url.is_some()
    {
        return Ok(bundle);
    }

    let query = clean_search_title(if !game_name.trim().is_empty() {
        game_name
    } else {
        exe_name
    });
    if query.is_empty() {
        return Err("Empty game name".to_string());
    }

    let steam_id = resolve_steam_appid(&query);
    if let Some(id) = steam_id {
        crate::append_log(&format!("Resolved Steam AppID {id} for '{query}'"));
    }

    // =========================================================================
    // 1) VERTICAL 2:3 STUDIO BOX-ART POSTER (`cover_data_url`)
    // =========================================================================
    if shuffle || bundle.cover_data_url.is_none() {
        let mut poster_candidates: Vec<(u8, String)> = Vec::new();
        if let Some(id) = steam_id {
            // Official 600x900 HD vertical Steam box art — always #1 on default load!
            let steam_score = if shuffle { 95 } else { 110 };
            poster_candidates.push((
                steam_score,
                format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{id}/library_600x900_2x.jpg"),
            ));
            poster_candidates.push((
                steam_score - 1,
                format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{id}/library_600x900.jpg"),
            ));
        }

        // For non-Steam exclusives (e.g. Bloodborne) OR when shuffling art, gather strictly vertical studio/fan posters
        if steam_id.is_none() || shuffle {
            collect_bing_urls(
                &format!("{query} official game cover box art poster"),
                "+filterui:imagesize-large+filterui:aspect-tall",
                score_poster_url,
                &mut poster_candidates,
            );
            if shuffle || poster_candidates.len() < 4 {
                collect_bing_urls(
                    &format!("{query} key art vertical poster steamgriddb artstation"),
                    "+filterui:imagesize-large+filterui:aspect-tall",
                    score_poster_url,
                    &mut poster_candidates,
                );
            }
        }

        let ordered = pick_ordered_pool(poster_candidates, &key, shuffle, &LAST_PICKED_COVER);
        // Require portrait aspect ratio (height >= width * 1.05) and decent resolution (width >= 260)
        let picked = download_matching_image(ordered.clone(), 16_000, 6_000_000, |bytes| {
            image_dimensions(bytes)
                .map(|(w, h)| w >= 260 && (h as f32) >= (w as f32) * 1.05)
                .unwrap_or(true)
        })
        .or_else(|| {
            // Graceful fallback if only square/4:3 cover exists for an obscure title
            download_matching_image(ordered, 14_000, 6_000_000, |bytes| {
                image_dimensions(bytes).map(|(w, h)| w >= 240 && h >= 240).unwrap_or(true)
            })
        });

        if let Some((url, bytes)) = picked {
            save_slot(&key, "cover", &bytes);
            if let Ok(mut map) = LAST_PICKED_COVER.lock() {
                map.insert(key.clone(), url.clone());
            }
            bundle.cover_data_url = bytes_to_data_url(&bytes);
            crate::append_log(&format!("Cached vertical poster for '{query}' -> {url}"));
        }
    }

    // =========================================================================
    // 2) WIDE CINEMATIC HERO BANNER (`hero_data_url`)
    // =========================================================================
    if shuffle || bundle.hero_data_url.is_none() {
        let mut hero_candidates: Vec<(u8, String)> = Vec::new();
        if let Some(id) = steam_id {
            let steam_score = if shuffle { 95 } else { 110 };
            hero_candidates.push((
                steam_score,
                format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{id}/library_hero_2x.jpg"),
            ));
            hero_candidates.push((
                steam_score - 1,
                format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{id}/library_hero.jpg"),
            ));
            hero_candidates.push((
                steam_score - 4,
                format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{id}/header.jpg"),
            ));
        }

        if steam_id.is_none() || shuffle {
            collect_bing_urls(
                &format!("{query} official key art wallpaper 4k"),
                "+filterui:imagesize-large+filterui:aspect-wide",
                score_hero_url,
                &mut hero_candidates,
            );
        }

        let ordered = pick_ordered_pool(hero_candidates, &key, shuffle, &LAST_PICKED_HERO);
        // Require landscape widescreen aspect (width >= height * 1.25) and wide resolution
        if let Some((url, bytes)) =
            download_matching_image(ordered, 22_000, 6_000_000, |bytes| {
                image_dimensions(bytes)
                    .map(|(w, h)| w >= 600 && (w as f32) >= (h as f32) * 1.25)
                    .unwrap_or(true)
            })
        {
            save_slot(&key, "hero", &bytes);
            if let Ok(mut map) = LAST_PICKED_HERO.lock() {
                map.insert(key.clone(), url.clone());
            }
            bundle.hero_data_url = bytes_to_data_url(&bytes);
            crate::append_log(&format!("Cached hero banner for '{query}' -> {url}"));
        }
    }

    // =========================================================================
    // 3) OFFICIAL TRANSPARENT PNG TITLE LOGO (`logo_data_url`)
    // =========================================================================
    if bundle.logo_data_url.is_none() {
        let mut logo_candidates: Vec<(u8, String)> = Vec::new();
        if let Some(id) = steam_id {
            logo_candidates.push((
                110,
                format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{id}/logo.png"),
            ));
            logo_candidates.push((
                108,
                format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{id}/library_logo.png"),
            ));
        }

        if steam_id.is_none() {
            collect_bing_urls(
                &format!("{query} video game logo png transparent clearlogo"),
                "+filterui:photo-transparent",
                score_logo_url,
                &mut logo_candidates,
            );
        }

        logo_candidates.sort_by(|a, b| b.0.cmp(&a.0));
        let ordered: Vec<String> = logo_candidates.into_iter().take(12).map(|(_, u)| u).collect();

        // Strictly require a genuine transparent PNG with sensible logo width
        if let Some((url, bytes)) =
            download_matching_image(ordered, 4_000, 3_000_000, |bytes| {
                if !is_transparent_png(bytes) {
                    return false;
                }
                image_dimensions(bytes)
                    .map(|(w, h)| w >= 160 && h >= 40 && (w as f32) >= (h as f32) * 0.7)
                    .unwrap_or(false)
            })
        {
            save_slot(&key, "logo", &bytes);
            bundle.logo_data_url = bytes_to_data_url(&bytes);
            crate::append_log(&format!("Cached transparent game logo for '{query}' -> {url}"));
        }
    }

    if bundle.cover_data_url.is_none() && bundle.hero_data_url.is_none() {
        return Err(format!("Could not fetch artwork for '{query}'"));
    }

    Ok(bundle)
}

/// Legacy single-URL entry point returning the studio poster cover.
pub fn fetch_game_cover(game_name: &str, exe_name: &str, shuffle: bool) -> Result<String, String> {
    let bundle = fetch_game_art_bundle(game_name, exe_name, shuffle)?;
    bundle
        .cover_data_url
        .or(bundle.hero_data_url)
        .ok_or_else(|| format!("No cover found for '{game_name}'"))
}
