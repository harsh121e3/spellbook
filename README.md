# Spellbook

> **Vibe-coded from scratch in Rust + Tauri v2** — a lightweight (`~11.4 MB`), Armoury-Crate-free hardware control suite for **ASUS TUF Gaming** (and compatible ROG) laptops on Windows 10/11, modeled on the open-source ASUS ATKACPI / HID / PawnIO protocols pioneered by [seerge/g-helper](https://github.com/seerge/g-helper).

Built through iterative vibe-coding sessions with an AI coding agent (**Antigravity**), Spellbook started as a personal Armoury Crate replacement on an ASUS TUF Gaming A16 and evolved into a full native Windows control center with real hardware telemetry, custom 8-point fan curves, GPU Eco/MUX safety switching, per-game auto-boost, a full gamepad/macro tester, dynamic keyboard lighting, and a modular **Code-Drawn SVG Mage** theme studio.

- **Tiny footprint:** `~11.4 MB` standalone release binary, zero Armoury Crate bloat.
- **Full ASUS TUF lineup support:** Adapts dynamically across AMD & Intel CPUs, NVIDIA RTX/GTX & AMD Radeon dGPUs, and 2020–2026 TUF BIOS variants.
- **Honest disclaimer:** Because this was vibe-coded and primarily battle-tested on an ASUS TUF Gaming A16 (AMD + NVIDIA), please test carefully and open an issue if you hit a BIOS quirk on another TUF/ROG model!

## Screenshots

### Home HUD — Code-Drawn Animated Mage, Gauges & Live Telemetry
![Spellbook Home HUD (Arcane)](docs/screenshots/01-home-arcane.png)

| Performance & Cooling | Display, Live GPU Signal Path & HUD |
| :---: | :---: |
| ![Performance and Cooling](docs/screenshots/02-performance-cooling.png) | ![Display and GPU Routing](docs/screenshots/03-display-gpu-routing.png) |

| Interactive Keyboard RGB Studio | Power (Pro) Custom Theme & Code Mage Builder |
| :---: | :---: |
| ![Keyboard Light Studio](docs/screenshots/04-lighting-keyboard.png) | ![Theme Creator Studio](docs/screenshots/05-theme-studio-mage.png) |

## Supported ASUS TUF Laptops

| Series | CPU / GPU Combinations | Notes |
| --- | --- | --- |
| **TUF Gaming A14 / A15 / A16 / A17 / A18** | AMD Ryzen (Zen 2 → Strix Point/Halo) + NVIDIA RTX/GTX | Full ATKACPI, SPL/sPPT/fPPT, Ryzen SMU Curve Optimizer & package wattage via PawnIO, GPU Eco & MUX (2022+) |
| **TUF Gaming F15 / F16 / F17 & Dash F15** | Intel Core / Core Ultra + NVIDIA RTX/GTX | Full ATKACPI, PL1/PL2 (`PPT_APU` + `PPT_CPU_B0/B1`), live Intel RAPL package wattage via PawnIO, GPU Eco & MUX |
| **TUF Gaming A16 Advantage Edition** | AMD Ryzen + AMD Radeon RX 7600S / 7700S | Dynamic AMD SmartShift detection, ACPI GPU thermal telemetry, hides NVIDIA-only NVML controls |
| **2020–2021 TUF (FA506 / FX506 / FX516)** | AMD / Intel + GTX / RTX | Automatically disables unsupported BIOS MUX / Eco switches cleanly in the UI |

> Also works on most **ASUS ROG Strix / Zephyrus / Flow** laptops sharing the same `\\.\ATKACPI` and `0x0B05` USB HID interfaces.

## Key Features

- **Performance & Cooling:** Clean G-Helper-inspired Silent / Balanced / Turbo / Custom thermal modes, everyday CPU Boost & temperature limits, AMD Ryzen Curve Optimizer undervolt, collapsible Advanced Wattage Limits (SPL/sPPT/fPPT or Intel PL1/PL2, GPU Dynamic Boost & temp target), 1-click cooling presets, and 8-point interactive CPU/GPU fan curves — without risky NVML GPU clock meddling.
- **GPU Mode Control & Zero-Wake Eco Helper:** Live hardware-verified Eco, Standard (Hybrid), Optimized (AC Standard / Battery Eco), and Ultimate (BIOS MUX) switching with explicit reboot confirmation, Windows PnP `DEVPKEY_Device_PowerData` zero-wake dGPU sleep detection (never wakes a sleeping dGPU in Hybrid mode), and an on-demand **"Apps Keeping dGPU Awake"** inspector with 1-click **Close Apps & Switch Eco**.
- **Display & Floating HUD:** Balanced visual 2×2 studio with icon-badged GPU Mode tiles, verified panel refresh-rate switching (`CDS_TEST`), Panel Overdrive, MiniLED toggle, visual 9-card ASUS GameVisual (`AsusSplendid.exe`) & Kelvin colour temperature spectrum bar, and an interactive clickable corner monitor preview for the native click-through floating FPS HUD (`ETW` + `DWM`).
- **Battery Care:** Hardware charge caps (`40%–100%`), Charge Once to 100%, live mWh capacity, wear/health stats, and real-time discharge/charge wattage + runtime estimation.
- **Interactive Keyboard RGB Studio & Hotkeys:** Dynamic multi-ripple + hover-trail interactive TUF keyboard preview, custom in-app 2D RGB Colour Studio with manual `#HEX` / `R G B` code entry, **7 saved custom colour slots**, 14 Quick RGB Vibes + Random Colour/Vibe generator, TUF ACPI RGB + 23 ROG USB HID Aura PIDs, native WMI/HID Fn-key handling, and customizable global hotkeys.
- **Cinematic Game Launcher & Per-Game Auto-Boost:** Real game-launcher experience with hero artwork crossfade, keyboard `←` / `→` / `Enter` game picker, Steam / Epic / Xbox / custom `.exe` 1-click **Play** (including `.exe` / `.lnk` / `.bat` linking), **Hide / Unhide** library management, search & source filters, and automatic per-game performance/fan/refresh/lighting profiles that restore cleanly on exit.
- **Devices & Controller Tester:** USB/external drive monitor, ASUS background service toggle, and full-size interactive gamepad & macro button tester.
- **4 Home Dashboard Layouts, Self-Updater & Theme Ecosystem:** Choose between **Arcane Altar** (Classic), **G-Helper Focus** (Minimal), **Fantasy Grimoire** (RPG 2-page codex), and **Cyber Cockpit** (Futuristic HUD); enjoy 1-click self-updates with **in-app Release Notes**, a Simple & Power (Pro) Theme Studio, **Procedural Random Theme Engine**, **Awakened / Overdrive Code Mage**, and the 1-click **Community Theme Gallery** ([spellbook-themes](https://github.com/harsh121e3/spellbook-themes)).
- **Official ASUS BIOS & Driver Checker:** Queries official ASUS support feeds for your detected laptop model and compares against installed local drivers.

## Make It Yours — 8 Built-in Themes & Deep Customization

Spellbook ships with **8 unique built-in themes** — all compatible with **System / Dark / Light** mode (`Classic`, `Material`, `Liquid Glass`, **Neon Ronin**, **Arcane** with an anime Waifu Sorceress & Living Vines, reworked **Alabaster Wyrm** White Fantasy Dragon, **Abyssal Deep** Deep Water & Caustics, and **Crimson Nocturne** Vampire with Gothic/Serif/Velvet/Google Sans fonts) — plus full creative control via **Settings → Themes**:

- **In-App Community Theme Gallery ([harsh121e3/spellbook-themes](https://github.com/harsh121e3/spellbook-themes)):** Browse, filter, and 1-click install community `.spelltheme.json` themes directly inside Spellbook — complete with automatic CSS sanitization (`@import` and external remote URLs stripped for privacy).
- **Procedural Random Theme Engine & Shuffle on Launch:** Click **Random Theme** in **Settings → Themes** (or **Randomize** inside Theme Studio) to synthesize a fresh, color-harmonized theme with matching Code Mage, familiar, Overdrive form, particles & surface style — preview it live across Home, Games & Battery via the floating dock, hit **Roll Again**, **Customize**, or **Save Theme**, or set **Random Theme on Launch** (`Keep Current` / `Shuffle Saved` / `Fresh Random`).
- **Simple & Power (Pro) Theme Studio:** Customize accent/surface palettes, wallpaper overlays (auto-palette extraction from any image), animated PNG/SVG/GIF emblems, background particles, card shapes/blur/borders, custom labels, raw CSS overrides, and optional trimmed local/YouTube startup clips (`From → To` timestamp selector).
- **Hardware-Reactive Pure-Code SVG Mage & Familiars:** Morph the animated cursor-tracking centerpiece purely through theme tokens — pick Hair Style & Color, Headgear, Back Aura/Wings, Weapon/Relic, Face Marks, Dual Eye Colors, **Floating Familiars** (Arcane Wisp, Shadow Dragon, Spirit Fox, Holo-Drone, Mana Slime), **Expressions** (Auto, Calm, Fierce, Smug, Sleepy Idle Zzz), and an **Awakened / Overdrive Form** that triggers a transformation shockwave automatically when Turbo mode or heavy load kicks in!
- **Export & Share Your Theme Presets (`.spelltheme.json`):** Hit **Export** on any custom theme to bundle your setup into a shareable `.spelltheme.json`, or open a PR to [harsh121e3/spellbook-themes](https://github.com/harsh121e3/spellbook-themes) (or share in [GitHub Discussions](https://github.com/harsh121e3/spellbook/discussions)) so it appears in everyone's in-app gallery!

## Feedback & Contributions

Because Spellbook was **vibe-coded** and is actively evolving (`v1.3.0`), your feedback makes a huge difference!
- **Hit a bug or BIOS quirk on your TUF/ROG model?** Open an **[Issue](https://github.com/harsh121e3/spellbook/issues)** with your laptop model (e.g., `TUF F15 FX507`, `TUF A16 Advantage FA617`) and what happened.
- **Have UI ideas, feature requests, or theme presets to show off?** Start a thread in **[Discussions](https://github.com/harsh121e3/spellbook/discussions)** or send a Pull Request!

## Requirements

1. **Windows 10 or Windows 11 (64-bit)** with Microsoft Edge WebView2 Runtime (pre-installed on Windows 11).
2. **ASUS System Control Interface v3** (provides `\\.\ATKACPI` for thermal modes, fan curves, battery cap, GPU Eco/MUX, and TUF keyboard control).
3. **Administrator privileges** (requested automatically on release builds for ACPI/service/ETW FPS access).
4. **Optional Add-Ons (1-Click Install Inside Spellbook → Settings → System):**
   - **[PawnIO Driver](https://pawnio.eu/)** (`namazso.PawnIO`) — enables real hardware CPU package wattage (AMD Ryzen SMU & Intel RAPL MSR) and AMD Ryzen Curve Optimizer undervolting.
   - **`yt-dlp` + `FFmpeg`** (`yt-dlp.yt-dlp` & `Gyan.FFmpeg`) — enables the optional `From → To` YouTube startup clip trimmer for custom themes.

## Workspace Layout

- `crates/spellbook-core` — Pure-Rust hardware backend (`\\.\ATKACPI`, Aura HID/ACPI, AMD Ryzen SMU, Intel RAPL MSR, NVML, ETW FPS, WMI/HID Fn-events, ASUS Update API, automation & config).
- `crates/spellbook-hud` — Native Windows `WS_EX_LAYERED | WS_EX_TRANSPARENT` floating telemetry overlay.
- `src-tauri` — Tauri v2 desktop host, IPC commands, tray menu, and background watchers.
- `ui` — React + TypeScript + Vite frontend.

## Building from Source

Prerequisites: [Rust toolchain](https://rustup.rs/) (`stable-x86_64-pc-windows-msvc`) and [Node.js 20+](https://nodejs.org/).

```powershell
# 1. Build frontend
cd ui
npm install
npm run build

# 2. Run unit tests
cd ..
cargo test -p spellbook-core

# 3. Build release executable
cargo build --release -p spellbook

# 4. Install locally (per-user or elevated Program Files)
powershell -ExecutionPolicy Bypass -File .\install-spellbook.ps1
```

## License

Licensed under **GPL-3.0-or-later** (matching `Cargo.toml`).

## Credits & Open-Source Repositories

Spellbook stands on the shoulders of awesome open-source projects — huge credit to all of them:

- **[seerge/g-helper](https://github.com/seerge/g-helper)** — The pioneering lightweight ASUS ROG/TUF control tool whose `\\.\ATKACPI` endpoints, USB HID Aura packets, fan curves, GPU Eco/MUX control, Fn-key WMI/HID listeners, and ASUS driver update architecture our pure-Rust backend is modeled directly on.
- **[kanishka-wijesuriya/Arsenal](https://github.com/kanishka-wijesuriya/Arsenal)** — Open-source ASUS control center (built on G-Helper) that inspired our ETW kernel FPS monitor (`EtwFpsMonitor`), `AsusSplendid.exe` GameVisual integration, mic/audio helpers, and driver update matching.
- **[namazso/PawnIO](https://github.com/namazso/PawnIO) & [namazso/PawnIO.Modules](https://github.com/namazso/PawnIO.Modules)** — Signed sandboxed Windows kernel driver and embedded `RyzenSMU.bin` / `IntelMSR.bin` modules powering real hardware CPU wattage and AMD Ryzen Curve Optimizer undervolting.
- **Core Stack & Crates:** [tauri-apps/tauri](https://github.com/tauri-apps/tauri), [microsoft/windows-rs](https://github.com/microsoft/windows-rs), [GuillaumeGomez/sysinfo](https://github.com/GuillaumeGomez/sysinfo), [ruabmbua/hidapi-rs](https://github.com/ruabmbua/hidapi-rs), [lucide-icons/lucide](https://github.com/lucide-icons/lucide), [facebook/react](https://github.com/facebook/react), and [vitejs/vite](https://github.com/vitejs/vite).
- **Optional External Tools (user-supplied for optional trimmed intro clips):** [yt-dlp/yt-dlp](https://github.com/yt-dlp/yt-dlp) & [FFmpeg/FFmpeg](https://github.com/FFmpeg/FFmpeg).
