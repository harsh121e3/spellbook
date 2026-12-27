import {
  Activity,
  Anchor,
  BatteryCharging,
  Compass,
  Cpu,
  Crosshair,
  Droplets,
  Fan,
  Flame,
  Gamepad2,
  HardDrive,
  Keyboard,
  Layers,
  Lock,
  Mic,
  MicOff,
  Monitor,
  Moon,
  MousePointer,
  Shield,
  Sparkles,
  Sun,
  Swords,
  Usb,
  Waves,
  Wind,
  Zap,
} from "lucide-react";
import abyssArt from "../assets/crests/abyssal-deep.jpg";
import wyrmArt from "../assets/crests/alabaster-wyrm.jpg";
import sorceressArt from "../assets/crests/arcane-sorceress.jpg";
import vampireArt from "../assets/crests/crimson-nocturne.jpg";
import roninArt from "../assets/crests/neon-ronin.jpg";
import type { AuraMode, GpuMode, TelemetrySnapshot } from "../types";
import type { HomeLayoutSharedProps } from "./HomeLayouts";
import { AlabasterWyrmCrest } from "./AlabasterWyrmCrest";
import { ArcaneSorceressMage } from "./ArcaneSorceressMage";
import { AbyssalDeepCrest, CrimsonNocturneCrest, NeonRoninCrest } from "./MythicCrests";
import { TempHistoryChart } from "./TempHistoryChart";

const BRIGHTNESS_LABELS = ["Off", "Low", "Med", "Max"];

function ExclusiveDrivesRow({
  drives,
  onOpenDrive,
  className = "footer-pill",
}: {
  drives: TelemetrySnapshot["external_drives"];
  onOpenDrive: (letter: string) => void;
  className?: string;
}) {
  if (drives.length === 0) return null;
  return (
    <section
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(${Math.min(4, drives.length)}, minmax(0, 1fr))`,
        gap: 10,
      }}
    >
      {drives.map((drv) => (
        <button
          key={drv.drive_letter}
          type="button"
          className={className}
          onClick={() => onOpenDrive(drv.drive_letter)}
          style={{ cursor: "pointer", textAlign: "left", width: "100%" }}
        >
          <div className="dock-label" style={{ justifyContent: "space-between", width: "100%" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: "var(--accent)" }}>
              {drv.is_usb || drv.is_removable ? <Usb size={11} /> : <HardDrive size={11} />}
              {drv.label} ({drv.drive_letter})
            </span>
            <span style={{ fontSize: 10, color: "var(--text-muted)" }}>{drv.free_gb.toFixed(0)} GB free</span>
          </div>
        </button>
      ))}
    </section>
  );
}

/* ============================================================================
 * 1. ALABASTER WYRM EXCLUSIVE — WYRM SANCTUM (VAULTED ICE CATHEDRAL)
 * ============================================================================ */
function WyrmSanctumDashboard(p: HomeLayoutSharedProps) {
  const { config, caps, tel, activeProfile, lore } = p;
  const gpuSleeping = tel.hw_gpu_eco === true || config.gpu_mode === "eco";
  const shortModel = caps.device_model.replace(/^ASUS\s+/i, "");
  const loadPct = Math.max(p.cpuPct, p.gpuPct);
  const maxFanRpm = Math.max(tel.cpu_fan_rpm ?? 0, tel.gpu_fan_rpm ?? 0);
  const batPct = Math.max(0, Math.min(100, tel.battery_percent ?? 0));
  const activeCap = config.charge_once_to_100 ? 100 : config.charge_limit_percent;
  const ramPct = tel.ram_total_mb > 0 ? Math.min(100, Math.round((tel.ram_used_mb / tel.ram_total_mb) * 100)) : 0;
  const diskPct = tel.storage_total_gb > 0 ? Math.min(100, Math.round((tel.storage_used_gb / tel.storage_total_gb) * 100)) : 0;
  const hudLabel = !config.hud.enabled ? "Off" : config.hud.game_only ? "Auto" : "On";

  const stanceInfo: Record<"silent" | "balanced" | "turbo", { watt: number; desc: string; icon: typeof Moon }> = {
    silent: { watt: config.silent_profile.spl_watts, desc: "Whisper Frost · Low Thermal", icon: Moon },
    balanced: { watt: config.balanced_profile.spl_watts, desc: "Glacial Glide · Adaptive", icon: Wind },
    turbo: { watt: config.turbo_profile.spl_watts, desc: "Unleashed Wyrm Breath", icon: Flame },
  };

  return (
    <div className="wyrm-sanctum-root">
      {/* PANORAMIC ICE-WING SANCTUARY BANNER */}
      <section className="card wyrm-sanctum-banner">
        <div className="excl-hero-art-layer wyrm-art-layer" aria-hidden="true">
          <img src={wyrmArt} alt="" draggable={false} style={{ objectPosition: "center 34%" }} />
        </div>
        <div className="wyrm-banner-topbar">
          <span className="wyrm-crest-kicker">
            <Sparkles size={12} /> WYRM SANCTUM · EXCLUSIVE CITADEL
          </span>
          <span className="wyrm-banner-meta">
            {shortModel} · {caps.bios_version} · {caps.display.current_hz} Hz · {tel.power_source === "battery" ? "Battery" : "AC"}
            {p.homeActionMsg ? ` · ${p.homeActionMsg}` : ""}
          </span>
        </div>

        <div className="wyrm-wingspan-grid">
          {/* LEFT GLACIAL WING: CPU BREATH & GALE WINGS */}
          <div className="wyrm-wing-col">
            <button type="button" className="wyrm-crystal-pillar" onClick={() => p.onOpenPage("performance")}>
              <div className="wyrm-pillar-head">
                <span>CPU BREATH</span>
                <strong>{tel.cpu_temp_c != null ? `${Math.round(tel.cpu_temp_c)}°C` : "—"}</strong>
              </div>
              <div className="wyrm-pillar-bar">
                <span style={{ width: `${Math.max(8, Math.min(100, p.cpuPct))}%` }} />
              </div>
              <div className="wyrm-pillar-sub">
                <span>{tel.cpu_watts != null ? `${Math.round(tel.cpu_watts)}W Draw` : "Live Sensor"}</span>
                <span>Ceiling {activeProfile.spl_watts}W</span>
              </div>
            </button>

            <button type="button" className="wyrm-crystal-pillar" onClick={() => p.onOpenPage("performance")}>
              <div className="wyrm-pillar-head">
                <span>GALE WINGS</span>
                <strong>{maxFanRpm.toLocaleString()} RPM</strong>
              </div>
              <div className="wyrm-pillar-bar cyan">
                <span style={{ width: `${Math.max(6, Math.min(100, Math.round((maxFanRpm / 5800) * 100)))}%` }} />
              </div>
              <div className="wyrm-pillar-sub">
                <span>CPU {(tel.cpu_fan_rpm ?? 0).toLocaleString()}</span>
                <span>GPU {(tel.gpu_fan_rpm ?? 0).toLocaleString()}</span>
              </div>
            </button>
          </div>

          {/* CENTER DRAGON CATHEDRAL ARCH */}
          <div className="wyrm-center-arch">
            <div className="wyrm-arch-glow" aria-hidden="true" />
            <AlabasterWyrmCrest mode={config.performance_mode} loadPct={loadPct} fanRpm={maxFanRpm} size={196} />
            <div className="wyrm-arch-title">{lore.perfLabels[config.performance_mode]}</div>
            <div className="wyrm-arch-sub">
              {activeProfile.spl_watts}W · {activeProfile.cpu_temp_limit_c}°C Limit
            </div>
          </div>

          {/* RIGHT GLACIAL WING: GPU FROST & HEARTFIRE */}
          <div className="wyrm-wing-col">
            <button type="button" className="wyrm-crystal-pillar" onClick={() => p.onOpenPage("display")}>
              <div className="wyrm-pillar-head">
                <span>GPU FROST</span>
                <strong style={{ color: gpuSleeping ? "var(--accent-2)" : "var(--text-primary)" }}>
                  {gpuSleeping ? "DORMANT" : tel.gpu_temp_c != null ? `${Math.round(tel.gpu_temp_c)}°C` : "IDLE"}
                </strong>
              </div>
              <div className="wyrm-pillar-bar cyan">
                <span style={{ width: `${gpuSleeping ? 8 : Math.max(8, Math.min(100, p.gpuPct))}%` }} />
              </div>
              <div className="wyrm-pillar-sub">
                <span>{gpuSleeping ? "0W Eco Sleep" : tel.gpu_watts != null ? `${Math.round(tel.gpu_watts)}W` : "Hybrid Ready"}</span>
                <span>{lore.gpuLabels[config.gpu_mode]}</span>
              </div>
            </button>

            <button type="button" className="wyrm-crystal-pillar" onClick={() => p.onOpenPage("battery")}>
              <div className="wyrm-pillar-head">
                <span>HEARTFIRE</span>
                <strong>{batPct}%</strong>
              </div>
              <div className="wyrm-pillar-bar gold">
                <span style={{ width: `${batPct}%` }} />
              </div>
              <div className="wyrm-pillar-sub">
                <span>Cap {activeCap}%</span>
                <span>{tel.power_source === "battery" ? "Discharging" : "AC Bound"}</span>
              </div>
            </button>
          </div>
        </div>
      </section>

      {/* MIDDLE VAULT: DRACONIC STANCES & GPU ROUTING | OPTICS, AURA & RUNES */}
      <section className="wyrm-sanctum-vault">
        <div className="card wyrm-vault-panel">
          <div className="wyrm-section-head">
            <span><Zap size={13} /> DRACONIC STANCE</span>
            <span className="wyrm-gold-tag">{activeProfile.apply_custom_fans ? "Custom Gale Curves" : "Auto Frost Curves"}</span>
          </div>
          <div className="wyrm-stance-trio">
            {(["silent", "balanced", "turbo"] as const).map((m) => {
              const Icon = stanceInfo[m].icon;
              const active = config.performance_mode === m;
              return (
                <button
                  key={m}
                  type="button"
                  className={`wyrm-stance-slab ${active ? "active" : ""}`}
                  onClick={() => p.onSetPerformanceMode(m)}
                >
                  <div className="wyrm-slab-top">
                    <Icon size={15} />
                    <span>{stanceInfo[m].watt}W</span>
                  </div>
                  <div className="wyrm-slab-name">{lore.perfLabels[m]}</div>
                  <div className="wyrm-slab-desc">{stanceInfo[m].desc}</div>
                </button>
              );
            })}
          </div>

          <div className="wyrm-section-head" style={{ marginTop: 12 }}>
            <span><Cpu size={13} /> {lore.dockTitles?.gpu ?? "GPU ROUTING"}</span>
            <span className="wyrm-gold-tag">
              {p.muxRebootPending ? "Reboot Required" : gpuSleeping ? "dGPU 0W Off" : config.gpu_mode === "ultimate" ? "Direct MUX" : "Hybrid Optimus"}
            </span>
          </div>
          <div className="wyrm-pill-row-4">
            {(["eco", "standard", "optimized", "ultimate"] as GpuMode[]).map((g) => {
              const unsupported =
                (g === "ultimate" && !caps.supports_gpu_mux) ||
                ((g === "eco" || g === "optimized") && !caps.supports_gpu_eco);
              return (
                <button
                  key={g}
                  type="button"
                  className={`wyrm-rune-btn ${config.gpu_mode === g ? "active-2" : ""}`}
                  disabled={p.gpuBusy || unsupported}
                  style={{ opacity: unsupported ? 0.35 : 1 }}
                  onClick={() => p.onRequestGpuMode(g)}
                >
                  {lore.gpuLabels[g]}
                </button>
              );
            })}
          </div>

          {/* AETHER (RAM) & HOARD (STORAGE) STRIP */}
          <div className="wyrm-hoard-strip">
            <div className="wyrm-hoard-item">
              <div className="wyrm-hoard-top">
                <span>AETHER (RAM)</span>
                <strong>{(tel.ram_used_mb / 1024).toFixed(1)} / {(tel.ram_total_mb / 1024).toFixed(0)} GB</strong>
              </div>
              <div className="wyrm-pillar-bar"><span style={{ width: `${ramPct}%` }} /></div>
            </div>
            <div className="wyrm-hoard-item">
              <div className="wyrm-hoard-top">
                <span>HOARD (C:)</span>
                <strong>{Math.max(0, tel.storage_total_gb - tel.storage_used_gb).toFixed(0)} GB Free</strong>
              </div>
              <div className="wyrm-pillar-bar gold"><span style={{ width: `${diskPct}%` }} /></div>
            </div>
          </div>
        </div>

        <div className="card wyrm-vault-panel">
          <div className="wyrm-section-head">
            <span><Monitor size={13} /> GLACIAL OPTICS</span>
            <span className="wyrm-gold-tag">{caps.display.current_hz} Hz · {config.screen_brightness}%</span>
          </div>
          <div className="focus-luma-track" style={{ marginBottom: 8 }}>
            <div className="focus-luma-fill" style={{ width: `${Math.max(8, config.screen_brightness)}%` }} />
            <div className="focus-luma-overlay">
              <Sun size={13} />
              <span>Frost Luminance</span>
              <strong>{config.screen_brightness}%</strong>
            </div>
            <input
              type="range"
              className="focus-luma-input"
              min={5}
              max={100}
              value={config.screen_brightness}
              onChange={(e) => p.onScreenBrightness(Number(e.target.value))}
              aria-label="Screen Brightness"
            />
          </div>
          <div className="wyrm-pill-row-auto">
            {caps.display.available_hz.map((hz) => (
              <button
                key={hz}
                type="button"
                className={`wyrm-rune-btn ${caps.display.current_hz === hz ? "active" : ""}`}
                onClick={() => p.onSetRefreshRate(hz)}
              >
                {hz} Hz
              </button>
            ))}
            {caps.supports_overdrive && (
              <button
                type="button"
                className={`wyrm-rune-btn ${config.screen_overdrive ? "active-2" : ""}`}
                onClick={p.onToggleOverdrive}
              >
                Overdrive
              </button>
            )}
            {caps.supports_visual && (
              <button type="button" className="wyrm-rune-btn" disabled={p.visualBusy} onClick={p.onCycleVisual}>
                {config.visual_mode[0].toUpperCase() + config.visual_mode.slice(1)}
              </button>
            )}
          </div>

          <div className="wyrm-section-head" style={{ marginTop: 11 }}>
            <span><BatteryCharging size={13} /> HEARTFIRE CAP &amp; WYRM RGB</span>
            <button
              type="button"
              style={{ background: "none", border: "none", color: "var(--accent-2)", fontSize: 10.5, fontWeight: 700, cursor: "pointer", padding: 0 }}
              onClick={() => p.onOpenPage("lighting")}
            >
              RGB Studio →
            </button>
          </div>
          <div className="wyrm-pill-row-auto" style={{ marginBottom: 6 }}>
            {[60, 80, 100].map((cap) => (
              <button
                key={cap}
                type="button"
                className={`wyrm-rune-btn ${!config.charge_once_to_100 && config.charge_limit_percent === cap ? "active" : ""}`}
                onClick={() => p.onSetBatteryLimit(cap)}
              >
                Cap {cap}%
              </button>
            ))}
          </div>
          <div className="wyrm-pill-row-auto">
            {(
              [
                { id: "aurora", label: "Wyrm Frost" },
                { id: "static", label: "Static" },
                { id: "breathe", label: "Breathe" },
              ] as { id: AuraMode; label: string }[]
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                className={`wyrm-rune-btn ${!config.aura.accent_sync && config.aura.mode === item.id ? "active" : ""}`}
                onClick={() => p.onQuickLightMode(item.id)}
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              className="wyrm-rune-btn active-2"
              onClick={() => p.onSetLightBrightness((config.aura.brightness + 1) % 4)}
            >
              LED: {BRIGHTNESS_LABELS[config.aura.brightness]}
            </button>
          </div>

          {/* 6 GILDED UTILITY RUNES */}
          <div className="wyrm-utility-grid">
            <button type="button" className={`wyrm-rune-btn ${config.touchpad_enabled ? "active" : ""}`} onClick={p.onToggleTouchpad}>
              <MousePointer size={11} /> Pad
            </button>
            <button type="button" className={`wyrm-rune-btn ${p.micMuted ? "active-2" : ""}`} onClick={p.onToggleMic}>
              {p.micMuted ? <MicOff size={11} /> : <Mic size={11} />} {p.micMuted ? "Muted" : "Mic"}
            </button>
            <button type="button" className={`wyrm-rune-btn ${config.fn_lock ? "active" : ""}`} onClick={p.onToggleFnLock}>
              <Lock size={11} /> Fn-Lk
            </button>
            <button type="button" className={`wyrm-rune-btn ${config.hud.enabled ? "active" : ""}`} onClick={p.onToggleHud}>
              <Layers size={11} /> {hudLabel}
            </button>
            <button type="button" className={`wyrm-rune-btn ${activeProfile.apply_custom_fans ? "active-2" : ""}`} onClick={p.onToggleCustomFans}>
              <Fan size={11} /> {activeProfile.apply_custom_fans ? "Cust" : "Auto"}
            </button>
            <button type="button" className="wyrm-rune-btn" onClick={() => p.onOpenPage("games")}>
              <Gamepad2 size={11} /> Games ({config.automation.app_rules.length})
            </button>
          </div>
        </div>
      </section>

      <TempHistoryChart
        samples={tel.temp_history}
        fpsHistory={tel.fps_history}
        liveFps={tel.fps}
        gpuSleeping={gpuSleeping}
      />
      <ExclusiveDrivesRow drives={tel.external_drives} onOpenDrive={p.onOpenDrive} />
    </div>
  );
}

/* ============================================================================
 * 2. ARCANE EXCLUSIVE — ARCANE CONSERVATORY (BOTANICAL LEYLINE MANDALA)
 * ============================================================================ */
function ArcaneConservatoryDashboard(p: HomeLayoutSharedProps) {
  const { config, caps, tel, activeProfile, lore } = p;
  const gpuSleeping = tel.hw_gpu_eco === true || config.gpu_mode === "eco";
  const shortModel = caps.device_model.replace(/^ASUS\s+/i, "");
  const loadPct = Math.max(p.cpuPct, p.gpuPct);
  const maxFanRpm = Math.max(tel.cpu_fan_rpm ?? 0, tel.gpu_fan_rpm ?? 0);
  const batPct = Math.max(0, Math.min(100, tel.battery_percent ?? 0));
  const activeCap = config.charge_once_to_100 ? 100 : config.charge_limit_percent;
  const ramPct = tel.ram_total_mb > 0 ? Math.min(100, Math.round((tel.ram_used_mb / tel.ram_total_mb) * 100)) : 0;
  const hudLabel = !config.hud.enabled ? "Off" : config.hud.game_only ? "Auto" : "On";

  const orbC = 163.36;
  const orbs = [
    {
      key: "cpu",
      label: "CPU Mana",
      val: tel.cpu_temp_c != null ? `${Math.round(tel.cpu_temp_c)}°` : "—",
      sub: tel.cpu_watts != null ? `${Math.round(tel.cpu_watts)}W` : "Live",
      pct: Math.max(8, Math.min(100, p.cpuPct)),
      stroke: "#C8A4FF",
      onClick: () => p.onOpenPage("performance"),
    },
    {
      key: "gpu",
      label: "GPU Aether",
      val: gpuSleeping ? "ECO" : tel.gpu_temp_c != null ? `${Math.round(tel.gpu_temp_c)}°` : "IDLE",
      sub: gpuSleeping ? "0W Off" : tel.gpu_watts != null ? `${Math.round(tel.gpu_watts)}W` : "Ready",
      pct: gpuSleeping ? 10 : Math.max(8, Math.min(100, p.gpuPct)),
      stroke: "#34D399",
      onClick: () => p.onOpenPage("display"),
    },
    {
      key: "bat",
      label: "Essence",
      val: `${batPct}%`,
      sub: `Cap ${activeCap}%`,
      pct: batPct,
      stroke: "#F472B6",
      onClick: () => p.onOpenPage("battery"),
    },
    {
      key: "ram",
      label: "Lore RAM",
      val: `${ramPct}%`,
      sub: `${(tel.ram_used_mb / 1024).toFixed(1)} GB`,
      pct: ramPct,
      stroke: "#60A5FA",
      onClick: () => p.onOpenPage("performance"),
    },
  ];

  return (
    <div className="arcane-cons-root">
      <section className="arcane-cons-stage">
        {/* LEFT ENCHANTED CONSERVATORY SHRINE */}
        <aside className="card arcane-cons-shrine">
          <div className="excl-hero-art-layer arcane-art-layer" aria-hidden="true">
            <img src={sorceressArt} alt="" draggable={false} style={{ objectPosition: "center 18%" }} />
          </div>
          <div className="arcane-shrine-head">
            <span className="arcane-shrine-tag">
              <Sparkles size={12} /> ARCANE CONSERVATORY
            </span>
            <span className="arcane-shrine-fans">{maxFanRpm.toLocaleString()} RPM</span>
          </div>

          <div className="arcane-mandala-stage">
            <svg className="arcane-mandala-ring" viewBox="0 0 240 240" aria-hidden="true">
              <circle cx="120" cy="120" r="112" fill="none" stroke="#C8A4FF" strokeWidth="1" strokeDasharray="3 7" opacity="0.52" />
              <circle cx="120" cy="120" r="100" fill="none" stroke="#34D399" strokeWidth="1.3" strokeDasharray="18 10 4 10" opacity="0.58" />
            </svg>
            <ArcaneSorceressMage
              mood={p.mageMood}
              loadPct={loadPct}
              fanRpm={maxFanRpm}
              soundEnabled={config.startup_sound}
              onBattery={tel.power_source === "battery"}
              size={202}
            />
          </div>

          <div className="arcane-shrine-identity">
            <div className="arcane-shrine-model">{shortModel}</div>
            <div className="arcane-shrine-sub">
              {lore.perfLabels[config.performance_mode]} · {activeProfile.spl_watts}W · {caps.bios_version}
              {p.homeActionMsg ? ` · ${p.homeActionMsg}` : ""}
            </div>
          </div>

          {/* 2x2 FLOATING MANA-ORB GAUGES */}
          <div className="arcane-orb-grid">
            {orbs.map((o) => (
              <button key={o.key} type="button" className="arcane-orb-tile" onClick={o.onClick}>
                <div className="arcane-orb-svg-wrap">
                  <svg viewBox="0 0 64 64" width="54" height="54">
                    <circle cx="32" cy="32" r="26" fill="none" stroke="rgba(200,164,255,0.14)" strokeWidth="4.2" />
                    <circle
                      cx="32"
                      cy="32"
                      r="26"
                      fill="none"
                      stroke={o.stroke}
                      strokeWidth="4.5"
                      strokeLinecap="round"
                      strokeDasharray={orbC}
                      strokeDashoffset={orbC * (1 - o.pct / 100)}
                      transform="rotate(-90 32 32)"
                      style={{ transition: "stroke-dashoffset 0.5s ease" }}
                    />
                  </svg>
                  <span className="arcane-orb-val">{o.val}</span>
                </div>
                <span className="arcane-orb-label">{o.label}</span>
                <span className="arcane-orb-sub">{o.sub}</span>
              </button>
            ))}
          </div>

          {/* BOTANICAL FAMILIAR SWITCHES */}
          <div className="arcane-familiar-strip">
            <button type="button" className={`arcane-leaf-btn ${config.touchpad_enabled ? "on" : ""}`} onClick={p.onToggleTouchpad}>
              <MousePointer size={11} /> Touchpad
            </button>
            <button type="button" className={`arcane-leaf-btn ${p.micMuted ? "on-emerald" : ""}`} onClick={p.onToggleMic}>
              {p.micMuted ? <MicOff size={11} /> : <Mic size={11} />} {p.micMuted ? "Muted" : "Mic"}
            </button>
            <button type="button" className={`arcane-leaf-btn ${config.fn_lock ? "on" : ""}`} onClick={p.onToggleFnLock}>
              <Lock size={11} /> Fn-Lock
            </button>
            <button type="button" className={`arcane-leaf-btn ${config.hud.enabled ? "on" : ""}`} onClick={p.onToggleHud}>
              <Layers size={11} /> HUD {hudLabel}
            </button>
            <button type="button" className={`arcane-leaf-btn ${activeProfile.apply_custom_fans ? "on-emerald" : ""}`} onClick={p.onToggleCustomFans}>
              <Fan size={11} /> Fans
            </button>
            <button type="button" className="arcane-leaf-btn" onClick={() => p.onOpenPage("games")}>
              <Gamepad2 size={11} /> Games ({config.automation.app_rules.length})
            </button>
          </div>
        </aside>

        {/* RIGHT SPELLCRAFT ALCHEMY DECK */}
        <div className="arcane-cons-alchemy">
          {/* ARCHED SPELL TABLETS (PERFORMANCE) */}
          <div className="card arcane-alchemy-card">
            <div className="arcane-card-head">
              <span><Sparkles size={13} /> ENCHANTMENT CIRCLE · {activeProfile.spl_watts}W / {activeProfile.cpu_temp_limit_c}°C</span>
              <span className="arcane-emerald-badge">{tel.power_source === "battery" ? "On Battery" : "Leyline AC"}</span>
            </div>
            <div className="arcane-arch-trio">
              {(
                [
                  { id: "silent", hint: "Serene Vines", watt: config.silent_profile.spl_watts, icon: Moon },
                  { id: "balanced", hint: "Emerald Flow", watt: config.balanced_profile.spl_watts, icon: Activity },
                  { id: "turbo", hint: "Arcane Surge", watt: config.turbo_profile.spl_watts, icon: Flame },
                ] as const
              ).map((m) => {
                const Icon = m.icon;
                const active = config.performance_mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    className={`arcane-arch-tablet ${active ? "active" : ""}`}
                    onClick={() => p.onSetPerformanceMode(m.id)}
                  >
                    <span className="arcane-tablet-sigil"><Icon size={15} /></span>
                    <span className="arcane-tablet-name">{lore.perfLabels[m.id]}</span>
                    <span className="arcane-tablet-sub">{m.hint} · {m.watt}W</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* LEYLINE GPU CONDUIT */}
          <div className="card arcane-alchemy-card">
            <div className="arcane-card-head">
              <span><Cpu size={13} /> LEYLINE GRAPHICS CONDUIT</span>
              <span className="arcane-emerald-badge">
                {p.muxRebootPending ? "Reboot Req" : gpuSleeping ? "iGPU Sanctuary · 0W" : config.gpu_mode === "ultimate" ? "Direct MUX" : "Hybrid Flow"}
              </span>
            </div>
            <div className="arcane-leyline-grid">
              {(["eco", "standard", "optimized", "ultimate"] as GpuMode[]).map((g) => {
                const unsupported =
                  (g === "ultimate" && !caps.supports_gpu_mux) ||
                  ((g === "eco" || g === "optimized") && !caps.supports_gpu_eco);
                return (
                  <button
                    key={g}
                    type="button"
                    className={`arcane-leaf-btn wide ${config.gpu_mode === g ? "on-emerald" : ""}`}
                    disabled={p.gpuBusy || unsupported}
                    style={{ opacity: unsupported ? 0.35 : 1 }}
                    onClick={() => p.onRequestGpuMode(g)}
                  >
                    {lore.gpuLabels[g]}
                  </button>
                );
              })}
            </div>
          </div>

          {/* DUAL VIALS: LUMINA PRISM & MANA SEAL / KEYS */}
          <div className="arcane-dual-vials">
            <div className="card arcane-alchemy-card">
              <div className="arcane-card-head">
                <span><Monitor size={13} /> LUMINA PRISM</span>
                <span className="arcane-emerald-badge">{caps.display.current_hz} Hz</span>
              </div>
              <div className="focus-luma-track" style={{ marginBottom: 8 }}>
                <div className="focus-luma-fill" style={{ width: `${Math.max(8, config.screen_brightness)}%` }} />
                <div className="focus-luma-overlay">
                  <Sun size={13} />
                  <span>Glow</span>
                  <strong>{config.screen_brightness}%</strong>
                </div>
                <input
                  type="range"
                  className="focus-luma-input"
                  min={5}
                  max={100}
                  value={config.screen_brightness}
                  onChange={(e) => p.onScreenBrightness(Number(e.target.value))}
                  aria-label="Screen Brightness"
                />
              </div>
              <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                {caps.display.available_hz.map((hz) => (
                  <button
                    key={hz}
                    type="button"
                    className={`arcane-leaf-btn ${caps.display.current_hz === hz ? "on" : ""}`}
                    onClick={() => p.onSetRefreshRate(hz)}
                  >
                    {hz} Hz
                  </button>
                ))}
                {caps.supports_overdrive && (
                  <button
                    type="button"
                    className={`arcane-leaf-btn ${config.screen_overdrive ? "on-emerald" : ""}`}
                    onClick={p.onToggleOverdrive}
                  >
                    OD
                  </button>
                )}
              </div>
            </div>

            <div className="card arcane-alchemy-card">
              <div className="arcane-card-head">
                <span><Keyboard size={13} /> SEAL &amp; MANA KEYS</span>
                <button
                  type="button"
                  style={{ background: "none", border: "none", color: "#34D399", fontSize: 10.5, fontWeight: 700, cursor: "pointer", padding: 0 }}
                  onClick={() => p.onOpenPage("lighting")}
                >
                  Studio →
                </button>
              </div>
              <div style={{ display: "flex", gap: 5, marginBottom: 7 }}>
                {[60, 80, 100].map((cap) => (
                  <button
                    key={cap}
                    type="button"
                    className={`arcane-leaf-btn wide ${!config.charge_once_to_100 && config.charge_limit_percent === cap ? "on" : ""}`}
                    onClick={() => p.onSetBatteryLimit(cap)}
                  >
                    Cap {cap}%
                  </button>
                ))}
              </div>
              <div style={{ display: "flex", gap: 5 }}>
                {(
                  [
                    { id: "keypressripple", label: "Mana" },
                    { id: "breathe", label: "Pulse" },
                    { id: "static", label: "Static" },
                  ] as { id: AuraMode; label: string }[]
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`arcane-leaf-btn wide ${!config.aura.accent_sync && config.aura.mode === item.id ? "on" : ""}`}
                    onClick={() => p.onQuickLightMode(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
                <button
                  type="button"
                  className="arcane-leaf-btn on-emerald"
                  onClick={() => p.onSetLightBrightness((config.aura.brightness + 1) % 4)}
                >
                  {BRIGHTNESS_LABELS[config.aura.brightness]}
                </button>
              </div>
            </div>
          </div>

          <div className="arcane-wave-inset">
            <TempHistoryChart
              samples={tel.temp_history}
              fpsHistory={tel.fps_history}
              liveFps={tel.fps}
              gpuSleeping={gpuSleeping}
            />
          </div>
        </div>
      </section>

      <ExclusiveDrivesRow drives={tel.external_drives} onOpenDrive={p.onOpenDrive} />
    </div>
  );
}

/* ============================================================================
 * 3. CRIMSON NOCTURNE EXCLUSIVE — VAMPIRE CITADEL (3-COL GOTHIC CATHEDRAL NAVE)
 * ============================================================================ */
function VampireCitadelDashboard(p: HomeLayoutSharedProps) {
  const { config, caps, tel, activeProfile, lore } = p;
  const gpuSleeping = tel.hw_gpu_eco === true || config.gpu_mode === "eco";
  const shortModel = caps.device_model.replace(/^ASUS\s+/i, "");
  const loadPct = Math.max(p.cpuPct, p.gpuPct);
  const maxFanRpm = Math.max(tel.cpu_fan_rpm ?? 0, tel.gpu_fan_rpm ?? 0);
  const batPct = Math.max(0, Math.min(100, tel.battery_percent ?? 0));
  const activeCap = config.charge_once_to_100 ? 100 : config.charge_limit_percent;
  const ramPct = tel.ram_total_mb > 0 ? Math.min(100, Math.round((tel.ram_used_mb / tel.ram_total_mb) * 100)) : 0;
  const hudLabel = !config.hud.enabled ? "Off" : config.hud.game_only ? "Auto" : "On";

  const vials = [
    {
      label: "CPU",
      val: tel.cpu_temp_c != null ? `${Math.round(tel.cpu_temp_c)}°` : "—",
      sub: tel.cpu_watts != null ? `${Math.round(tel.cpu_watts)}W` : "Live",
      pct: Math.max(10, Math.min(100, p.cpuPct)),
      tone: "blood",
      onClick: () => p.onOpenPage("performance"),
    },
    {
      label: "GPU",
      val: gpuSleeping ? "0W" : tel.gpu_temp_c != null ? `${Math.round(tel.gpu_temp_c)}°` : "IDLE",
      sub: gpuSleeping ? "Coffin" : tel.gpu_watts != null ? `${Math.round(tel.gpu_watts)}W` : "Ready",
      pct: gpuSleeping ? 10 : Math.max(10, Math.min(100, p.gpuPct)),
      tone: "gold",
      onClick: () => p.onOpenPage("display"),
    },
    {
      label: "CHALICE",
      val: `${batPct}%`,
      sub: `Cap ${activeCap}%`,
      pct: Math.max(8, batPct),
      tone: "blood",
      onClick: () => p.onOpenPage("battery"),
    },
    {
      label: "ICHOR",
      val: `${ramPct}%`,
      sub: `${(tel.ram_used_mb / 1024).toFixed(1)}G`,
      pct: Math.max(8, ramPct),
      tone: "ruby",
      onClick: () => p.onOpenPage("performance"),
    },
  ];

  return (
    <div className="vamp-citadel-root">
      {/* 3-COLUMN GOTHIC CATHEDRAL NAVE */}
      <section className="vamp-citadel-nave">
        {/* LEFT WING: NOCTURNE RITE & DISPLAY OPTICS */}
        <div className="card vamp-wing-card">
          <div className="vamp-wing-head">
            <span><Droplets size={13} /> NOCTURNE RITE</span>
            <span className="vamp-gold-label">{activeProfile.spl_watts}W · {activeProfile.cpu_temp_limit_c}°C</span>
          </div>

          <div className="vamp-rite-stack">
            {(
              [
                { id: "silent", hint: "Crypt Silence · Battery", watt: config.silent_profile.spl_watts },
                { id: "balanced", hint: "Midnight Hunt · Daily", watt: config.balanced_profile.spl_watts },
                { id: "turbo", hint: "Crimson Apex · Peak", watt: config.turbo_profile.spl_watts },
              ] as const
            ).map((r) => (
              <button
                key={r.id}
                type="button"
                className={`vamp-rite-monolith ${config.performance_mode === r.id ? "active" : ""}`}
                onClick={() => p.onSetPerformanceMode(r.id)}
              >
                <div>
                  <div className="vamp-rite-title">{lore.perfLabels[r.id]}</div>
                  <div className="vamp-rite-sub">{r.hint}</div>
                </div>
                <span className="vamp-wax-seal">{r.watt}W</span>
              </button>
            ))}
          </div>

          <div className="vamp-wing-head" style={{ marginTop: 12 }}>
            <span><Monitor size={13} /> MOONLIGHT OPTICS</span>
            <span className="vamp-gold-label">{caps.display.current_hz} Hz</span>
          </div>
          <div className="focus-luma-track" style={{ marginBottom: 7 }}>
            <div className="focus-luma-fill" style={{ width: `${Math.max(8, config.screen_brightness)}%` }} />
            <div className="focus-luma-overlay">
              <Sun size={13} />
              <span>Luminance</span>
              <strong>{config.screen_brightness}%</strong>
            </div>
            <input
              type="range"
              className="focus-luma-input"
              min={5}
              max={100}
              value={config.screen_brightness}
              onChange={(e) => p.onScreenBrightness(Number(e.target.value))}
              aria-label="Screen Brightness"
            />
          </div>
          <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
            {caps.display.available_hz.map((hz) => (
              <button
                key={hz}
                type="button"
                className={`vamp-seal-btn ${caps.display.current_hz === hz ? "active" : ""}`}
                onClick={() => p.onSetRefreshRate(hz)}
              >
                {hz} Hz
              </button>
            ))}
            {caps.supports_overdrive && (
              <button
                type="button"
                className={`vamp-seal-btn ${config.screen_overdrive ? "active-gold" : ""}`}
                onClick={p.onToggleOverdrive}
              >
                OD
              </button>
            )}
          </div>
        </div>

        {/* CENTER BLOOD-MOON SPIRE & VERTICAL CRIMSON VIALS */}
        <div className="card vamp-citadel-spire">
          <div className="excl-hero-art-layer vamp-art-layer" aria-hidden="true">
            <img src={vampireArt} alt="" draggable={false} style={{ objectPosition: "center 22%" }} />
          </div>
          <div className="vamp-spire-crown">VAMPIRE CITADEL · EXCLUSIVE</div>
          <div className="vamp-spire-medallion">
            <CrimsonNocturneCrest mode={config.performance_mode} loadPct={loadPct} fanRpm={maxFanRpm} size={186} />
          </div>
          <div className="vamp-spire-model">{shortModel}</div>
          <div className="vamp-spire-sub">
            {caps.bios_version} · {maxFanRpm.toLocaleString()} RPM · {tel.power_source === "battery" ? "Nocturne Bat" : "Blood AC"}
          </div>
          {p.homeActionMsg && <div className="vamp-spire-msg">{p.homeActionMsg}</div>}

          {/* 4 VERTICAL BLOOD-VIAL GAUGES */}
          <div className="vamp-vial-rack">
            {vials.map((v) => (
              <button key={v.label} type="button" className="vamp-vial-col" onClick={v.onClick}>
                <span className="vamp-vial-val">{v.val}</span>
                <div className="vamp-vial-tube">
                  <div className={`vamp-vial-liquid ${v.tone}`} style={{ height: `${v.pct}%` }} />
                </div>
                <span className="vamp-vial-name">{v.label}</span>
                <span className="vamp-vial-sub">{v.sub}</span>
              </button>
            ))}
          </div>
        </div>

        {/* RIGHT WING: VEIN ROUTING, CHALICE CAP, BLOOD AURA & CRYPT SWITCHES */}
        <div className="card vamp-wing-card">
          <div className="vamp-wing-head">
            <span><Cpu size={13} /> VEIN ROUTING</span>
            <span className="vamp-gold-label">
              {p.muxRebootPending ? "Reboot" : gpuSleeping ? "Coffin 0W" : config.gpu_mode === "ultimate" ? "Crimson MUX" : "Hybrid"}
            </span>
          </div>
          <div className="vamp-gpu-grid-2x2">
            {(["eco", "standard", "optimized", "ultimate"] as GpuMode[]).map((g) => {
              const unsupported =
                (g === "ultimate" && !caps.supports_gpu_mux) ||
                ((g === "eco" || g === "optimized") && !caps.supports_gpu_eco);
              return (
                <button
                  key={g}
                  type="button"
                  className={`vamp-seal-btn ${config.gpu_mode === g ? "active-gold" : ""}`}
                  disabled={p.gpuBusy || unsupported}
                  style={{ opacity: unsupported ? 0.35 : 1 }}
                  onClick={() => p.onRequestGpuMode(g)}
                >
                  {lore.gpuLabels[g]}
                </button>
              );
            })}
          </div>

          <div className="vamp-wing-head" style={{ marginTop: 12 }}>
            <span><BatteryCharging size={13} /> CHALICE &amp; BLOOD RGB</span>
            <button
              type="button"
              style={{ background: "none", border: "none", color: "#F43F5E", fontSize: 10.5, fontWeight: 700, cursor: "pointer", padding: 0 }}
              onClick={() => p.onOpenPage("lighting")}
            >
              Studio →
            </button>
          </div>
          <div style={{ display: "flex", gap: 5, marginBottom: 6 }}>
            {[60, 80, 100].map((cap) => (
              <button
                key={cap}
                type="button"
                className={`vamp-seal-btn flex1 ${!config.charge_once_to_100 && config.charge_limit_percent === cap ? "active" : ""}`}
                onClick={() => p.onSetBatteryLimit(cap)}
              >
                {cap}%
              </button>
            ))}
          </div>
          <div style={{ display: "flex", gap: 5 }}>
            {(
              [
                { id: "heartbeat", label: "Blood" },
                { id: "breathe", label: "Pulse" },
                { id: "static", label: "Static" },
              ] as { id: AuraMode; label: string }[]
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                className={`vamp-seal-btn flex1 ${!config.aura.accent_sync && config.aura.mode === item.id ? "active" : ""}`}
                onClick={() => p.onQuickLightMode(item.id)}
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              className="vamp-seal-btn active-gold"
              onClick={() => p.onSetLightBrightness((config.aura.brightness + 1) % 4)}
            >
              {BRIGHTNESS_LABELS[config.aura.brightness]}
            </button>
          </div>

          <div className="vamp-wing-head" style={{ marginTop: 12 }}>
            <span><Shield size={13} /> CRYPT ENCHANTMENTS</span>
          </div>
          <div className="vamp-crypt-grid">
            <button type="button" className={`vamp-seal-btn ${config.touchpad_enabled ? "active" : ""}`} onClick={p.onToggleTouchpad}>
              <MousePointer size={11} /> Pad
            </button>
            <button type="button" className={`vamp-seal-btn ${p.micMuted ? "active-gold" : ""}`} onClick={p.onToggleMic}>
              {p.micMuted ? <MicOff size={11} /> : <Mic size={11} />} {p.micMuted ? "Mute" : "Mic"}
            </button>
            <button type="button" className={`vamp-seal-btn ${config.fn_lock ? "active" : ""}`} onClick={p.onToggleFnLock}>
              <Lock size={11} /> Fn-Lk
            </button>
            <button type="button" className={`vamp-seal-btn ${config.hud.enabled ? "active" : ""}`} onClick={p.onToggleHud}>
              <Layers size={11} /> {hudLabel}
            </button>
            <button type="button" className={`vamp-seal-btn ${activeProfile.apply_custom_fans ? "active-gold" : ""}`} onClick={p.onToggleCustomFans}>
              <Fan size={11} /> Fans
            </button>
            <button type="button" className="vamp-seal-btn" onClick={() => p.onOpenPage("games")}>
              <Gamepad2 size={11} /> Games ({config.automation.app_rules.length})
            </button>
          </div>
        </div>
      </section>

      <TempHistoryChart
        samples={tel.temp_history}
        fpsHistory={tel.fps_history}
        liveFps={tel.fps}
        gpuSleeping={gpuSleeping}
      />
      <ExclusiveDrivesRow drives={tel.external_drives} onOpenDrive={p.onOpenDrive} />
    </div>
  );
}

/* ============================================================================
 * 4. ABYSSAL DEEP EXCLUSIVE — LEVIATHAN BATHYSPHERE (SUBMERSIBLE SONAR BRIDGE)
 * ============================================================================ */
function LeviathanBathysphereDashboard(p: HomeLayoutSharedProps) {
  const { config, caps, tel, activeProfile, lore } = p;
  const gpuSleeping = tel.hw_gpu_eco === true || config.gpu_mode === "eco";
  const shortModel = caps.device_model.replace(/^ASUS\s+/i, "");
  const loadPct = Math.max(p.cpuPct, p.gpuPct);
  const maxFanRpm = Math.max(tel.cpu_fan_rpm ?? 0, tel.gpu_fan_rpm ?? 0);
  const batPct = Math.max(0, Math.min(100, tel.battery_percent ?? 0));
  const activeCap = config.charge_once_to_100 ? 100 : config.charge_limit_percent;
  const ramPct = tel.ram_total_mb > 0 ? Math.min(100, Math.round((tel.ram_used_mb / tel.ram_total_mb) * 100)) : 0;
  const hudLabel = !config.hud.enabled ? "Off" : config.hud.game_only ? "Auto" : "On";

  return (
    <div className="abyss-bathy-root">
      {/* SUBMERSIBLE BRIDGE STAGE */}
      <section className="abyss-bathy-bridge">
        {/* LEFT CIRCULAR BATHYSPHERE SONAR VIEWPORT */}
        <aside className="card abyss-porthole-card">
          <div className="excl-hero-art-layer abyss-art-layer" aria-hidden="true">
            <img src={abyssArt} alt="" draggable={false} style={{ objectPosition: "center 36%" }} />
          </div>
          <div className="abyss-bridge-kicker">
            <Compass size={12} /> BATHYSPHERE · SONAR BRIDGE
          </div>
          <div className="abyss-sonar-porthole">
            <svg className="abyss-sonar-grid" viewBox="0 0 240 240" aria-hidden="true">
              <circle cx="120" cy="120" r="113" fill="none" stroke="rgba(56,232,255,0.48)" strokeWidth="1.6" />
              <circle cx="120" cy="120" r="92" fill="none" stroke="rgba(45,212,191,0.3)" strokeWidth="1" strokeDasharray="4 6" />
              <line x1="120" y1="7" x2="120" y2="233" stroke="rgba(56,232,255,0.16)" strokeWidth="1" />
              <line x1="7" y1="120" x2="233" y2="120" stroke="rgba(56,232,255,0.16)" strokeWidth="1" />
            </svg>
            <AbyssalDeepCrest mode={config.performance_mode} loadPct={loadPct} fanRpm={maxFanRpm} size={186} />
          </div>
          <div className="abyss-hull-name">{shortModel}</div>
          <div className="abyss-hull-meta">
            {caps.bios_version} · {caps.display.current_hz} Hz · {tel.power_source === "battery" ? "Submerged Bat" : "Tethered AC"}
          </div>

          <div className="abyss-sonar-readouts">
            <button type="button" className="abyss-depth-pill" onClick={() => p.onOpenPage("performance")}>
              <span>DEPTH TEMP</span>
              <strong>{tel.cpu_temp_c != null ? `${Math.round(tel.cpu_temp_c)}°C` : "—"}</strong>
            </button>
            <button type="button" className="abyss-depth-pill" onClick={() => p.onOpenPage("performance")}>
              <span>TURBINES</span>
              <strong>{maxFanRpm.toLocaleString()}</strong>
            </button>
            <button type="button" className="abyss-depth-pill" onClick={() => p.onOpenPage("display")}>
              <span>THRUSTER</span>
              <strong>{gpuSleeping ? "ECO" : tel.gpu_temp_c != null ? `${Math.round(tel.gpu_temp_c)}°C` : "IDLE"}</strong>
            </button>
            <button type="button" className="abyss-depth-pill" onClick={() => p.onOpenPage("battery")}>
              <span>RESERVE</span>
              <strong>{batPct}%</strong>
            </button>
          </div>
        </aside>

        {/* RIGHT SUBMERSIBLE HELM CONSOLE */}
        <div className="abyss-helm-stack">
          {/* HYDROSTATIC DEPTH TELEMETRY BARS */}
          <div className="card abyss-helm-card">
            <div className="abyss-helm-head">
              <span><Waves size={13} /> HYDROSTATIC TELEMETRY</span>
              <span className="abyss-cyan-val">
                {p.homeActionMsg || `${activeProfile.spl_watts}W Ceiling · ${activeProfile.cpu_temp_limit_c}°C Max`}
              </span>
            </div>
            <div className="abyss-hydro-bars">
              <div className="abyss-hydro-item">
                <div className="abyss-hydro-top">
                  <span>CORE REACTOR</span>
                  <strong>{tel.cpu_temp_c != null ? `${Math.round(tel.cpu_temp_c)}°C` : "—"} · {tel.cpu_watts != null ? `${Math.round(tel.cpu_watts)}W` : "—"}</strong>
                </div>
                <div className="abyss-depth-track"><span style={{ width: `${Math.max(8, Math.min(100, p.cpuPct))}%` }} /></div>
              </div>
              <div className="abyss-hydro-item">
                <div className="abyss-hydro-top">
                  <span>GPU PROPULSION</span>
                  <strong>{gpuSleeping ? "TRENCH 0W" : `${tel.gpu_temp_c != null ? `${Math.round(tel.gpu_temp_c)}°C` : "IDLE"} · ${tel.gpu_watts != null ? `${Math.round(tel.gpu_watts)}W` : "—"}`}</strong>
                </div>
                <div className="abyss-depth-track teal"><span style={{ width: `${gpuSleeping ? 8 : Math.max(8, Math.min(100, p.gpuPct))}%` }} /></div>
              </div>
              <div className="abyss-hydro-item">
                <div className="abyss-hydro-top">
                  <span>HULL MEMORY</span>
                  <strong>{(tel.ram_used_mb / 1024).toFixed(1)} / {(tel.ram_total_mb / 1024).toFixed(0)} GB ({ramPct}%)</strong>
                </div>
                <div className="abyss-depth-track"><span style={{ width: `${ramPct}%` }} /></div>
              </div>
              <div className="abyss-hydro-item">
                <div className="abyss-hydro-top">
                  <span>BALLAST CELL</span>
                  <strong>{batPct}% · Cap {activeCap}%</strong>
                </div>
                <div className="abyss-depth-track teal"><span style={{ width: `${batPct}%` }} /></div>
              </div>
            </div>
          </div>

          {/* PROPULSION THROTTLES & BALLAST VALVES */}
          <div className="abyss-controls-pair">
            <div className="card abyss-helm-card">
              <div className="abyss-helm-head">
                <span><Anchor size={13} /> PROPULSION THROTTLE</span>
                <span className="abyss-cyan-val">{lore.perfLabels[config.performance_mode]}</span>
              </div>
              <div className="abyss-throttle-row">
                {(["silent", "balanced", "turbo"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`abyss-valve-btn ${config.performance_mode === m ? "active" : ""}`}
                    onClick={() => p.onSetPerformanceMode(m)}
                  >
                    <strong>{lore.perfLabels[m]}</strong>
                    <span>
                      {m === "silent" ? `${config.silent_profile.spl_watts}W` : m === "balanced" ? `${config.balanced_profile.spl_watts}W` : `${config.turbo_profile.spl_watts}W`}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="card abyss-helm-card">
              <div className="abyss-helm-head">
                <span><Cpu size={13} /> BALLAST GPU VALVES</span>
                <span className="abyss-cyan-val">
                  {p.muxRebootPending ? "Reboot" : gpuSleeping ? "0W Sleep" : config.gpu_mode === "ultimate" ? "Direct" : "Hybrid"}
                </span>
              </div>
              <div className="abyss-valve-grid-2x2">
                {(["eco", "standard", "optimized", "ultimate"] as GpuMode[]).map((g) => {
                  const unsupported =
                    (g === "ultimate" && !caps.supports_gpu_mux) ||
                    ((g === "eco" || g === "optimized") && !caps.supports_gpu_eco);
                  return (
                    <button
                      key={g}
                      type="button"
                      className={`abyss-valve-btn compact ${config.gpu_mode === g ? "active-teal" : ""}`}
                      disabled={p.gpuBusy || unsupported}
                      style={{ opacity: unsupported ? 0.35 : 1 }}
                      onClick={() => p.onRequestGpuMode(g)}
                    >
                      {lore.gpuLabels[g]}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* PERISCOPE OPTICS & BIOLUME SONAR DECK */}
          <div className="abyss-controls-pair">
            <div className="card abyss-helm-card">
              <div className="abyss-helm-head">
                <span><Monitor size={13} /> PERISCOPE OPTICS</span>
                <span className="abyss-cyan-val">{caps.display.current_hz} Hz · {config.screen_brightness}%</span>
              </div>
              <div className="focus-luma-track" style={{ marginBottom: 7 }}>
                <div className="focus-luma-fill" style={{ width: `${Math.max(8, config.screen_brightness)}%` }} />
                <div className="focus-luma-overlay">
                  <Sun size={13} />
                  <span>Biolume</span>
                  <strong>{config.screen_brightness}%</strong>
                </div>
                <input
                  type="range"
                  className="focus-luma-input"
                  min={5}
                  max={100}
                  value={config.screen_brightness}
                  onChange={(e) => p.onScreenBrightness(Number(e.target.value))}
                  aria-label="Screen Brightness"
                />
              </div>
              <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                {caps.display.available_hz.map((hz) => (
                  <button
                    key={hz}
                    type="button"
                    className={`abyss-valve-btn compact ${caps.display.current_hz === hz ? "active" : ""}`}
                    onClick={() => p.onSetRefreshRate(hz)}
                  >
                    {hz} Hz
                  </button>
                ))}
                {caps.supports_overdrive && (
                  <button
                    type="button"
                    className={`abyss-valve-btn compact ${config.screen_overdrive ? "active-teal" : ""}`}
                    onClick={p.onToggleOverdrive}
                  >
                    OD
                  </button>
                )}
              </div>
            </div>

            <div className="card abyss-helm-card">
              <div className="abyss-helm-head">
                <span><Keyboard size={13} /> CELL CAP &amp; SONAR KEYS</span>
                <button
                  type="button"
                  style={{ background: "none", border: "none", color: "#38E8FF", fontSize: 10.5, fontWeight: 700, cursor: "pointer", padding: 0 }}
                  onClick={() => p.onOpenPage("lighting")}
                >
                  Studio →
                </button>
              </div>
              <div style={{ display: "flex", gap: 5, marginBottom: 6 }}>
                {[60, 80, 100].map((cap) => (
                  <button
                    key={cap}
                    type="button"
                    className={`abyss-valve-btn compact flex1 ${!config.charge_once_to_100 && config.charge_limit_percent === cap ? "active" : ""}`}
                    onClick={() => p.onSetBatteryLimit(cap)}
                  >
                    Cap {cap}%
                  </button>
                ))}
              </div>
              <div style={{ display: "flex", gap: 5 }}>
                {(
                  [
                    { id: "aurora", label: "Tide" },
                    { id: "breathe", label: "Wave" },
                    { id: "static", label: "Deep" },
                  ] as { id: AuraMode; label: string }[]
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`abyss-valve-btn compact flex1 ${!config.aura.accent_sync && config.aura.mode === item.id ? "active" : ""}`}
                    onClick={() => p.onQuickLightMode(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
                <button
                  type="button"
                  className="abyss-valve-btn compact active-teal"
                  onClick={() => p.onSetLightBrightness((config.aura.brightness + 1) % 4)}
                >
                  {BRIGHTNESS_LABELS[config.aura.brightness]}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* MARINE UTILITY BAR */}
      <section className="zen-utility-strip">
        <button type="button" className={`zen-chip-toggle ${config.touchpad_enabled ? "on" : ""}`} onClick={p.onToggleTouchpad}>
          <i /> Touchpad · {config.touchpad_enabled ? "On" : "Off"}
        </button>
        <button type="button" className={`zen-chip-toggle ${p.micMuted ? "on-2" : ""}`} onClick={p.onToggleMic}>
          <i /> Mic · {p.micMuted ? "Muted" : "Live"}
        </button>
        <button type="button" className={`zen-chip-toggle ${config.fn_lock ? "on" : ""}`} onClick={p.onToggleFnLock}>
          <i /> Fn-Lock · {config.fn_lock ? "On" : "Off"}
        </button>
        <button type="button" className={`zen-chip-toggle ${config.hud.enabled ? "on" : ""}`} onClick={p.onToggleHud}>
          <i /> FPS HUD · {hudLabel}
        </button>
        <button type="button" className={`zen-chip-toggle ${activeProfile.apply_custom_fans ? "on-2" : ""}`} onClick={p.onToggleCustomFans}>
          <i /> Turbines · {activeProfile.apply_custom_fans ? "Custom" : "Auto"}
        </button>
        {caps.supports_visual && (
          <button type="button" className="zen-chip-toggle" disabled={p.visualBusy} onClick={p.onCycleVisual}>
            <i /> Visual · {config.visual_mode[0].toUpperCase() + config.visual_mode.slice(1)}
          </button>
        )}
        <button type="button" className="zen-chip-toggle" onClick={() => p.onOpenPage("games")}>
          <Gamepad2 size={11} /> Games ({config.automation.app_rules.length})
        </button>
      </section>

      <TempHistoryChart
        samples={tel.temp_history}
        fpsHistory={tel.fps_history}
        liveFps={tel.fps}
        gpuSleeping={gpuSleeping}
      />
      <ExclusiveDrivesRow drives={tel.external_drives} onOpenDrive={p.onOpenDrive} className="zen-drive-pill" />
    </div>
  );
}

/* ============================================================================
 * 5. NEON RONIN EXCLUSIVE — NEO-TOKYO RONIN DECK (ANGLED CYBER-SAMURAI HUD)
 * ============================================================================ */
function NeoTokyoRoninDashboard(p: HomeLayoutSharedProps) {
  const { config, caps, tel, activeProfile, lore } = p;
  const gpuSleeping = tel.hw_gpu_eco === true || config.gpu_mode === "eco";
  const shortModel = caps.device_model.replace(/^ASUS\s+/i, "");
  const loadPct = Math.max(p.cpuPct, p.gpuPct);
  const maxFanRpm = Math.max(tel.cpu_fan_rpm ?? 0, tel.gpu_fan_rpm ?? 0);
  const batPct = Math.max(0, Math.min(100, tel.battery_percent ?? 0));
  const activeCap = config.charge_once_to_100 ? 100 : config.charge_limit_percent;
  const ramPct = tel.ram_total_mb > 0 ? Math.min(100, Math.round((tel.ram_used_mb / tel.ram_total_mb) * 100)) : 0;
  const diskAvailGb = Math.max(0, tel.storage_total_gb - tel.storage_used_gb).toFixed(0);
  const hudLabel = !config.hud.enabled ? "OFF" : config.hud.game_only ? "ARM" : "ON";

  const blades = [
    {
      code: "01 // CPU BLADE",
      val: tel.cpu_temp_c != null ? `${Math.round(tel.cpu_temp_c)}°C` : "--",
      sub: `${tel.cpu_watts != null ? `${Math.round(tel.cpu_watts)}W` : "--"} · ${(tel.cpu_fan_rpm ?? 0).toLocaleString()} RPM`,
      pct: Math.max(8, Math.min(100, p.cpuPct)),
      pink: false,
      onClick: () => p.onOpenPage("performance"),
    },
    {
      code: "02 // GPU EDGE",
      val: gpuSleeping ? "SHADOW" : tel.gpu_temp_c != null ? `${Math.round(tel.gpu_temp_c)}°C` : "IDLE",
      sub: gpuSleeping ? "0W DISENGAGED" : `${tel.gpu_watts != null ? `${Math.round(tel.gpu_watts)}W` : "READY"} · ${(tel.gpu_fan_rpm ?? 0).toLocaleString()} RPM`,
      pct: gpuSleeping ? 8 : Math.max(8, Math.min(100, p.gpuPct)),
      pink: true,
      onClick: () => p.onOpenPage("display"),
    },
    {
      code: "03 // CELL CORE",
      val: `${batPct}%`,
      sub: `${tel.power_source === "battery" ? "DISCHARGE" : "AC LINK"} · CAP ${activeCap}%`,
      pct: batPct,
      pink: false,
      onClick: () => p.onOpenPage("battery"),
    },
    {
      code: "04 // RAM BUS",
      val: `${ramPct}%`,
      sub: `${(tel.ram_used_mb / 1024).toFixed(1)} / ${(tel.ram_total_mb / 1024).toFixed(0)} GB · C: ${diskAvailGb}G FREE`,
      pct: ramPct,
      pink: true,
      onClick: () => p.onOpenPage("performance"),
    },
  ];

  return (
    <div className="ronin-deck-root">
      {/* FULL-PRESENCE CYBER-SAMURAI PORTRAIT BAY + SLANTED PLASMA BLADE GAUGES & TRIGGERS */}
      <section className="ronin-hero-stage">
        {/* LEFT INTEGRATED CYBER-RONIN PORTRAIT BAY */}
        <aside className="ronin-portrait-bay">
          <div className="excl-hero-art-layer ronin-art-layer" aria-hidden="true">
            <img src={roninArt} alt="" draggable={false} style={{ objectPosition: "center 28%" }} />
          </div>
          <div className="ronin-kanji-tag">
            <Swords size={12} /> RONIN DECK // 浪人 EXCLUSIVE
          </div>
          <div className="ronin-portrait-stage">
            <NeonRoninCrest mode={config.performance_mode} loadPct={loadPct} fanRpm={maxFanRpm} size={178} />
          </div>
          <div className="ronin-portrait-meta">
            <div className="ronin-model-title">{shortModel.toUpperCase()}</div>
            <div className="ronin-sub-strip">
              <span>{caps.bios_version}</span>
              <span>/</span>
              <span style={{ color: "#00F0FF" }}>{lore.perfLabels[config.performance_mode].toUpperCase()}</span>
              <span>/</span>
              <span style={{ color: "#FF2A85" }}>{caps.display.current_hz}HZ</span>
            </div>
            {p.homeActionMsg && <div className="ronin-action-note">{p.homeActionMsg}</div>}
          </div>
        </aside>

        {/* RIGHT PLASMA KATANA BLADES + BLADE STANCE TRIGGERS */}
        <div className="ronin-hero-right">
          <div className="ronin-blade-grid">
            {blades.map((b) => (
              <button key={b.code} type="button" className={`ronin-blade-card ${b.pink ? "pink" : ""}`} onClick={b.onClick}>
                <div className="ronin-blade-top">
                  <span className="ronin-blade-k">{b.code}</span>
                  <strong className="ronin-blade-v">{b.val}</strong>
                </div>
                <div className="ronin-plasma-bar">
                  <span style={{ width: `${b.pct}%` }} />
                </div>
                <div className="ronin-blade-sub">{b.sub}</div>
              </button>
            ))}
          </div>

          <div className="ronin-module">
            <div className="ronin-mod-head">
              <span><Crosshair size={12} /> STANCE // BLADE TRIGGERS</span>
              <span style={{ color: "#00F0FF" }}>{activeProfile.spl_watts}W · {activeProfile.cpu_temp_limit_c}°C</span>
            </div>
            <div className="ronin-trigger-trio">
              {(["silent", "balanced", "turbo"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`ronin-slash-btn ${config.performance_mode === m ? "active" : ""}`}
                  onClick={() => p.onSetPerformanceMode(m)}
                >
                  <span className="ronin-slash-name">{lore.perfLabels[m]}</span>
                  <span className="ronin-slash-watt">
                    {m === "silent" ? `${config.silent_profile.spl_watts}W` : m === "balanced" ? `${config.balanced_profile.spl_watts}W` : `${config.turbo_profile.spl_watts}W`}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* LOWER ASYMMETRIC STREET-DECK MATRIX */}
      <section className="ronin-deck-matrix">
        {/* LEFT MAIN COMBAT DECK */}
        <div className="ronin-col-main">
          <div className="ronin-module">
            <div className="ronin-mod-head">
              <span><Cpu size={12} /> NEURAL // GPU BUS</span>
              <span style={{ color: "#FF2A85" }}>
                {p.muxRebootPending ? "REBOOT REQ" : gpuSleeping ? "SHADOW 0W" : config.gpu_mode === "ultimate" ? "MUX DIRECT" : "HYBRID LINK"}
              </span>
            </div>
            <div className="ronin-gpu-row-4">
              {(["eco", "standard", "optimized", "ultimate"] as GpuMode[]).map((g) => {
                const unsupported =
                  (g === "ultimate" && !caps.supports_gpu_mux) ||
                  ((g === "eco" || g === "optimized") && !caps.supports_gpu_eco);
                return (
                  <button
                    key={g}
                    type="button"
                    className={`ronin-slash-btn compact ${config.gpu_mode === g ? "active-pink" : ""}`}
                    disabled={p.gpuBusy || unsupported}
                    style={{ opacity: unsupported ? 0.35 : 1 }}
                    onClick={() => p.onRequestGpuMode(g)}
                  >
                    {lore.gpuLabels[g]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="ronin-module" style={{ flex: 1 }}>
            <div className="ronin-mod-head" style={{ marginBottom: 6 }}>
              <span><Activity size={12} /> TELEMETRY // PLASMA OSCILLOSCOPE</span>
              <span style={{ color: "#00F0FF" }}>{tel.fps != null && tel.fps > 0 ? `${Math.round(tel.fps)} FPS` : "LIVE FEED"}</span>
            </div>
            <div className="cyber-scope-inset">
              <TempHistoryChart
                samples={tel.temp_history}
                fpsHistory={tel.fps_history}
                liveFps={tel.fps}
                gpuSleeping={gpuSleeping}
              />
            </div>
          </div>
        </div>

        {/* RIGHT TACTICAL SUBSYSTEM DECK */}
        <div className="ronin-col-side">
          <div className="ronin-module">
            <div className="ronin-mod-head">
              <span><Monitor size={12} /> OPTICS // VISOR</span>
              <span style={{ color: "#00F0FF" }}>{caps.display.current_hz}HZ · {config.screen_brightness}%</span>
            </div>
            <div className="cyber-luma-bar" style={{ marginBottom: 8 }}>
              <div className="cyber-luma-fill" style={{ width: `${Math.max(8, config.screen_brightness)}%` }} />
              <span className="cyber-luma-label">PLASMA LUM {config.screen_brightness}%</span>
              <input
                type="range"
                className="focus-luma-input"
                min={5}
                max={100}
                value={config.screen_brightness}
                onChange={(e) => p.onScreenBrightness(Number(e.target.value))}
                aria-label="Screen Brightness"
              />
            </div>
            <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
              {caps.display.available_hz.map((hz) => (
                <button
                  key={hz}
                  type="button"
                  className={`ronin-slash-btn compact ${caps.display.current_hz === hz ? "active" : ""}`}
                  onClick={() => p.onSetRefreshRate(hz)}
                >
                  {hz}HZ
                </button>
              ))}
              {caps.supports_overdrive && (
                <button
                  type="button"
                  className={`ronin-slash-btn compact ${config.screen_overdrive ? "active-pink" : ""}`}
                  onClick={p.onToggleOverdrive}
                >
                  OD
                </button>
              )}
            </div>
          </div>

          <div className="ronin-module">
            <div className="ronin-mod-head">
              <span><Keyboard size={12} /> CELL &amp; CHASSIS NEON</span>
              <button
                type="button"
                style={{ background: "none", border: "none", color: "#00F0FF", fontSize: 10, fontWeight: 800, cursor: "pointer", padding: 0 }}
                onClick={() => p.onOpenPage("lighting")}
              >
                STUDIO →
              </button>
            </div>
            <div style={{ display: "flex", gap: 5, marginBottom: 6 }}>
              {[60, 80, 100].map((cap) => (
                <button
                  key={cap}
                  type="button"
                  className={`ronin-slash-btn compact flex1 ${!config.charge_once_to_100 && config.charge_limit_percent === cap ? "active" : ""}`}
                  onClick={() => p.onSetBatteryLimit(cap)}
                >
                  CAP {cap}%
                </button>
              ))}
            </div>
            <div style={{ display: "flex", gap: 5 }}>
              {(
                [
                  { id: "cyberflicker", label: "Glitch" },
                  { id: "keypressripple", label: "Ripple" },
                  { id: "static", label: "Solid" },
                ] as { id: AuraMode; label: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`ronin-slash-btn compact flex1 ${!config.aura.accent_sync && config.aura.mode === item.id ? "active" : ""}`}
                  onClick={() => p.onQuickLightMode(item.id)}
                >
                  {item.label}
                </button>
              ))}
              <button
                type="button"
                className="ronin-slash-btn compact active-pink"
                onClick={() => p.onSetLightBrightness((config.aura.brightness + 1) % 4)}
              >
                {BRIGHTNESS_LABELS[config.aura.brightness]}
              </button>
            </div>
          </div>

          <div className="ronin-module" style={{ flex: 1 }}>
            <div className="ronin-mod-head">
              <span>SHINOBI // AUX MATRIX</span>
              <span style={{ color: "#FF2A85" }}>ONLINE</span>
            </div>
            <div className="ronin-aux-grid">
              <button type="button" className={`ronin-slash-btn compact ${config.touchpad_enabled ? "active" : ""}`} onClick={p.onToggleTouchpad}>
                TPAD:{config.touchpad_enabled ? "ON" : "OFF"}
              </button>
              <button type="button" className={`ronin-slash-btn compact ${p.micMuted ? "active-pink" : ""}`} onClick={p.onToggleMic}>
                MIC:{p.micMuted ? "MUTE" : "LIVE"}
              </button>
              <button type="button" className={`ronin-slash-btn compact ${config.fn_lock ? "active" : ""}`} onClick={p.onToggleFnLock}>
                FN-LK:{config.fn_lock ? "ON" : "OFF"}
              </button>
              <button type="button" className={`ronin-slash-btn compact ${config.hud.enabled ? "active" : ""}`} onClick={p.onToggleHud}>
                HUD:{hudLabel}
              </button>
              <button type="button" className={`ronin-slash-btn compact ${activeProfile.apply_custom_fans ? "active-pink" : ""}`} onClick={p.onToggleCustomFans}>
                FANS:{activeProfile.apply_custom_fans ? "CUST" : "AUTO"}
              </button>
              <button type="button" className="ronin-slash-btn compact" onClick={() => p.onOpenPage("games")}>
                GAMES[{config.automation.app_rules.length}]
              </button>
            </div>
          </div>
        </div>
      </section>

      <ExclusiveDrivesRow drives={tel.external_drives} onOpenDrive={p.onOpenDrive} className="ronin-module" />
    </div>
  );
}

/**
 * Dispatcher for the 5 Theme-Exclusive Home Dashboards.
 * Each dashboard is structurally unique and ONLY renderable while its owning Exclusive Signature Theme is active!
 */
export function ExclusiveThemeDashboardHome(p: HomeLayoutSharedProps) {
  switch (p.config.theme) {
    case "alabaster-wyrm":
      return <WyrmSanctumDashboard {...p} />;
    case "arcane":
      return <ArcaneConservatoryDashboard {...p} />;
    case "crimson-nocturne":
      return <VampireCitadelDashboard {...p} />;
    case "abyssal-deep":
      return <LeviathanBathysphereDashboard {...p} />;
    case "neon-ronin":
      return <NeoTokyoRoninDashboard {...p} />;
    default:
      return null;
  }
}
