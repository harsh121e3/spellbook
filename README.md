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

- **Performance & Cooling:** Silent / Balanced / Turbo / Custom thermal modes, CPU power limits (SPL/sPPT/fPPT or Intel PL1/PL2), CPU temperature ceiling, Windows boost mode, AMD Ryzen Curve Optimizer undervolt, GPU Dynamic Boost & temp target, optional NVIDIA NVML core clock cap, 1-click cooling presets, and 8-point interactive CPU/GPU fan curves.
- **GPU Mode Control & Safety:** Live hardware-verified Eco, Standard (Hybrid), Optimized (AC Standard / Battery Eco), and Ultimate (BIOS MUX) switching with explicit reboot confirmation and live GPU signal routing diagram.
- **Display & Floating HUD:** Verified panel refresh-rate switching (`CDS_TEST`), Panel Overdrive, MiniLED toggle, ASUS GameVisual (`AsusSplendid.exe`) colour profiles & white balance, LCD backlight slider, and a native click-through Windows layered FPS/telemetry HUD (`ETW` + `DWM`).
- **Battery Care:** Hardware charge caps (`40%–100%`), Charge Once to 100%, live mWh capacity, wear/health stats, and real-time discharge/charge wattage + runtime estimation.
- **Keyboard Lighting & Hotkeys:** TUF ACPI RGB + 23 ROG USB HID Aura PIDs, plus dynamic software modes (Keypress Ripple, Dual Wave, Temperature Gradient, Ambient Screen Sync, Audio Pulse, Windows Accent Sync), native WMI/HID Fn-key handling, and customizable global hotkeys.
- **Game Library & Per-Game Auto-Boost:** Auto-discovers Steam, Epic, Xbox, and custom games with automatic cover art, applying per-game thermal/fan/refresh/lighting/GameVisual rules only while playing and restoring automatically on exit.
- **Devices & Controller Tester:** USB/external drive monitor, ASUS background service toggle, and full-size interactive gamepad & macro button tester.
- **Minimal Built-In Styles + Custom Theme Studio:** 4 clean built-in styles (Classic System/Dark/Light, Material, Liquid Glass Dark/Light, Arcane) plus a Simple & Power (Pro) Custom Theme Studio with `.spelltheme.json` import/export, optional trimmed startup clips, and a 100% pure-code modular animated SVG Mage.
- **Official ASUS BIOS & Driver Checker:** Queries official ASUS support feeds for your detected laptop model and compares against installed local drivers.

## Make It Yours — Deep Customization & Theme Sharing

Spellbook ships intentionally lean with **4 clean built-in styles** (`Classic`, `Material`, `Liquid Glass`, `Arcane`), and puts full creative control in your hands via **Settings → Custom Themes**:

- **Simple & Power (Pro) Theme Studio:** Customize accent/surface palettes, wallpaper overlays (auto-palette extraction from any image), animated PNG/SVG/GIF emblems, background particles, card shapes/blur/borders, custom labels, raw CSS overrides, and optional trimmed local/YouTube startup clips (`From → To` timestamp selector).
- **100% Pure-Code Modular SVG Mage:** Morph the animated cursor-tracking centerpiece purely through theme tokens — pick Hair Style & Color, Headgear (Witch Hat, Headband, Horns, Crown, Cyber Visor, Hood), Back Aura/Wings, Weapon/Relic (Staff, Greatsword, Katana, Orb), Face Marks, Dual Eye Colors, Cloak & Trim — zero AI images and zero code changes required.
- **Export & Share Your Theme Presets (`.spelltheme.json`):** Hit **Export** on any custom theme to bundle your entire setup (palette, wallpaper, emblem, modular Mage config & CSS) into a single shareable `.spelltheme.json` file that anyone can load in 1 click via **Settings → Import Theme**.
  - **Built a cool theme preset?** Drop screenshots and your `.spelltheme.json` in **[GitHub Discussions](https://github.com/harsh121e3/spellbook/discussions)** so other ASUS TUF users can try it!

## Feedback & Contributions

Because Spellbook was **vibe-coded** and is still at `v1.0.0`, your feedback makes a huge difference!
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
