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
- **GPU Mode Control, Lively Wallpaper Auto-Pin & Zero-Wake Eco Helper:** Live hardware-verified Eco, Standard (Hybrid), Optimized (AC Standard / Battery Eco), and Ultimate (BIOS MUX) switching with explicit reboot confirmation, automatic Lively Wallpaper iGPU pinning + clean suspend/resume across Eco ↔ dGPU transitions, G-Helper-style NVIDIA Display Container service refresh after Eco wake, Windows PnP `DEVPKEY_Device_PowerData` zero-wake dGPU sleep detection, and an on-demand **"Apps Using dGPU"** inspector with 1-click **Close Apps & Switch Eco**.
- **Display & Floating HUD:** Balanced visual 2×2 studio with icon-badged GPU Mode tiles, verified panel refresh-rate switching (`CDS_TEST`), Panel Overdrive, MiniLED toggle, visual 9-card ASUS GameVisual (`AsusSplendid.exe`) & Kelvin colour temperature spectrum bar, and an interactive clickable corner monitor preview for the native click-through floating FPS HUD (`ETW` + `DWM`).
- **Battery Care:** Hardware charge caps (`40%–100%`), Charge Once to 100%, live mWh capacity, wear/health stats, and real-time discharge/charge wattage + runtime estimation.
- **Interactive Keyboard RGB Studio & Hotkeys:** Dynamic multi-ripple + hover-trail interactive TUF keyboard preview, custom in-app 2D RGB Colour Studio with manual `#HEX` / `R G B` code entry, **7 saved custom colour slots**, 14 Quick RGB Vibes + Random Colour/Vibe generator, TUF ACPI RGB + 23 ROG USB HID Aura PIDs, native WMI/HID Fn-key handling, and customizable global hotkeys.
- **Cinematic Game Launcher & Per-Game Auto-Boost:** Real game-launcher experience with hero artwork crossfade, keyboard `←` / `→` / `Enter` game picker, Steam / Epic / Xbox / custom `.exe` 1-click **Play** (including `.exe` / `.lnk` / `.bat` linking), **Hide / Unhide** library management, search & source filters, and automatic per-game performance/fan/refresh/lighting profiles that restore cleanly on exit.
- **Devices & Controller Tester:** USB/external drive monitor, ASUS background service toggle, and full-size interactive gamepad & macro button tester.
- **5 Shared Home Layouts + 5 Theme-Exclusive Dashboards & Hardened Self-Updater:** Choose between **Arcane Altar**, **G-Helper Focus**, **Fantasy Grimoire**, **Cyber Cockpit**, and **Zen Minimal** (all upgraded with large, architecturally integrated centerpiece showcases!) — PLUS **5 completely unique Theme-Exclusive Home Dashboards** unlocked exclusively while each Signature Theme is active (**Wyrm Sanctum**, **Arcane Conservatory**, **Vampire Citadel**, **Leviathan Bathysphere**, and **Neo-Tokyo Ronin Deck**), still freely overridable from Layout Options. Includes a hardened rate-limit-free 1-click self-updater with **in-app Release Notes**.
- **Official ASUS BIOS & Driver Checker:** Queries official ASUS support feeds for your detected laptop model and compares against installed local drivers.

## Make It Yours — 3 Regular + 5 Exclusive Signature Themes

Spellbook separates everyday minimal themes from full dark-crafted flagship worlds:

- **3 Regular Themes (Google Sans · System / Dark / Light):** `Classic`, `Material` (custom accent), and `Liquid Glass` (frosted refraction glass) — crisp Google Sans typography with full automatic System/Dark/Light switching and instant zero-delay launch.
- **5 Exclusive Signature Themes (Dark-Crafted Worlds):**
  - **Alabaster Wyrm** — Realistic painterly White Fantasy Dragon, Frost-Scale particle physics, Pearl/Cyan/Gold palette overrides, **Wyrm Frost** exclusive keyboard RGB, dragon wing-drop & frost-chime intro.
  - **Arcane** — Painterly Arcane Sorceress with Living Enchanted Vines, click-to-cast spell burst + harp chime, **Arcane Mana** exclusive keyboard RGB, enchanted harp intro.
  - **Crimson Nocturne** — Painterly Gothic Vampire Sovereign, dripping **Blood Drip (`Nosifer`)** default display font (+ Gothic Blackletter, Blood Serif, Velvet & Google Sans options), **Vampire Blood** heartbeat RGB, cathedral pipe-organ & heartbeat intro.
  - **Abyssal Deep** — Bioluminescent Leviathan & Trident medallion, rising deep-sea bubbles & sunlit caustics, **Abyssal Tide** exclusive RGB, hydro sonar intro.
  - **Neon Ronin** — Painterly Cyber Samurai & plasma katanas, synthwave laser grid, **Ronin Glitch** exclusive RGB, synth chord & katana unsheathe intro.
- **Unified Theme Dashboard & Lighting Auto-Sync:** Flip **Auto-Match Dashboard** and **Auto-Sync Theme Lighting** in Settings so applying any Exclusive Theme automatically opens its unique **Theme-Exclusive Dashboard** (exclusive to that theme, shown as a glowing 6th layout card in Settings while active) and syncs its signature keyboard RGB — restoring your prior layout and RGB on Regular themes. Every User Custom Theme can also bind its own paired Home Dashboard in the Theme Studio.
- **Procedural Random Theme Engine & Theme Studio with Live Font Picker:** Roll fresh harmonized themes with 1 click, or build your own in Simple or Power (Pro) mode with 8 live-preview display fonts (`Google Sans`, `Blood Drip`, `Gothic`, `Royal Serif`, `Velvet`, `Cyber Tech`, `Geometric`, `Monospace` + any installed Windows font), wallpaper auto-palette extraction, animated emblems, modular Code Mage & familiars, raw CSS overrides, optional `From → To` startup videos, and `.spelltheme.json` export/import.

## Feedback & Contributions

Because Spellbook was **vibe-coded** and is actively evolving (`v1.9.0`), your feedback makes a huge difference!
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
