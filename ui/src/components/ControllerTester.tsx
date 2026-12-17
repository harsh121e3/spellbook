import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Activity, Cpu, Gamepad2, Plus, Radio, RotateCcw, Trash2, Vibrate, Zap } from "lucide-react";
import { api } from "../api";
import type { HidGamepadInfo } from "../types";

interface StickState {
  x: number;
  y: number;
  pressed: boolean;
}

type PadFamily =
  | "xbox"
  | "xbox-elite"
  | "playstation"
  | "dualsense-edge"
  | "nintendo"
  | "rog-raikiri"
  | "8bitdo"
  | "razer"
  | "pro-macro";

interface PadSnapshot {
  index: number;
  rawId: string;
  name: string;
  profileKey: string;
  family: PadFamily;
  mapping: string;
  canRumble: boolean;
  timestamp: number;
  buttons: { pressed: boolean; value: number }[];
  axes: number[];
  leftStick: StickState;
  rightStick: StickState;
}

interface MacroBinding {
  id: string;
  label: string;
  triggerKind: "button" | "chord" | "key" | "hid";
  triggerValue: string; // e.g. "B17", "B4+B5", "F13", "HID B2·b4"
  hitCount: number;
  lastHitAt: number;
}

interface InputEventItem {
  id: number;
  time: string;
  label: string;
  source: "pad" | "macro" | "hid" | "key";
}

const MACRO_STORAGE_KEY = "spellbook.controller.macros.v1";

function loadSavedMacros(): Record<string, MacroBinding[]> {
  try {
    const raw = localStorage.getItem(MACRO_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, MacroBinding[]>;
  } catch {
    return {};
  }
}

function saveMacros(map: Record<string, MacroBinding[]>) {
  try {
    localStorage.setItem(MACRO_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota
  }
}

function cleanPadName(raw: string): string {
  return (
    raw
      .replace(/\s*\(STANDARD GAMEPAD[^)]*\)/gi, "")
      .replace(/\s*\(Vendor:[^)]*\)/gi, "")
      .trim() || "Game Controller"
  );
}

function extractProfileKey(raw: string): string {
  const v = raw.match(/Vendor:\s*([0-9a-f]{4})/i)?.[1];
  const p = raw.match(/Product:\s*([0-9a-f]{4})/i)?.[1];
  if (v && p) return `${v.toUpperCase()}:${p.toUpperCase()}`;
  return cleanPadName(raw).toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 36);
}

function detectFamily(rawId: string, hidMatch?: HidGamepadInfo): PadFamily {
  if (hidMatch) {
    const f = hidMatch.family as PadFamily;
    if (
      f === "xbox" ||
      f === "xbox-elite" ||
      f === "playstation" ||
      f === "dualsense-edge" ||
      f === "nintendo" ||
      f === "rog-raikiri" ||
      f === "8bitdo" ||
      f === "razer" ||
      f === "pro-macro"
    ) {
      return f;
    }
  }
  const s = rawId.toLowerCase();
  if (/dualsense\s*edge|0df2/i.test(s)) return "dualsense-edge";
  if (/dualsense|dualshock|playstation|sony|054c/i.test(s)) return "playstation";
  if (/nintendo|switch|joy-?con|057e/i.test(s)) return "nintendo";
  if (/raikiri|0b05/i.test(s)) return "rog-raikiri";
  if (/elite|0b00|0b05|0b22|02e3/i.test(s)) return "xbox-elite";
  if (/8bitdo|2dc8/i.test(s)) return "8bitdo";
  if (/razer|wolverine|raiju|1532/i.test(s)) return "razer";
  if (/gamesir|flydigi|gulikit|scuf|powera|cosmic|evofox|3537|2f24/i.test(s)) return "pro-macro";
  if (/xbox|xinput|045e/i.test(s)) return "xbox";
  return "pro-macro";
}

function defaultMacroSlotsForFamily(family: PadFamily, hidMatch?: HidGamepadInfo): string[] {
  if (hidMatch && hidMatch.known_macros.length > 0) return hidMatch.known_macros;
  switch (family) {
    case "xbox-elite":
      return ["P1 (Upper-L)", "P2 (Lower-L)", "P3 (Upper-R)", "P4 (Lower-R)", "Profile", "Guide"];
    case "dualsense-edge":
      return ["LB Paddle", "RB Paddle", "Fn-Left", "Fn-Right", "Touchpad", "Mic Mute", "PS"];
    case "playstation":
      return ["Touchpad", "Mic Mute", "PS"];
    case "nintendo":
      return ["Capture", "Home"];
    case "rog-raikiri":
      return ["M1 (Back L1)", "M2 (Back L2)", "M3 (Back R1)", "M4 (Back R2)", "Profile"];
    case "8bitdo":
      return ["P1 (Left Paddle)", "P2 (Right Paddle)", "Star / Turbo", "Profile"];
    case "razer":
      return ["M1 (Claw L)", "M2 (Claw R)", "M3 (Back L1)", "M4 (Back L2)", "M5 (Back R1)", "M6 (Back R2)"];
    case "xbox":
      return ["Guide", "Share", "M1", "M2"];
    default:
      return ["M1 (Back L)", "M2 (Back R)", "M3", "M4", "Turbo / Macro"];
  }
}

function familyBadge(f: PadFamily): string {
  switch (f) {
    case "xbox-elite":
      return "Xbox Elite Pro";
    case "xbox":
      return "Xbox / XInput";
    case "dualsense-edge":
      return "DualSense Edge";
    case "playstation":
      return "PlayStation";
    case "nintendo":
      return "Nintendo Switch";
    case "rog-raikiri":
      return "ASUS ROG Raikiri";
    case "8bitdo":
      return "8BitDo Pro";
    case "razer":
      return "Razer Pro";
    default:
      return "Pro / Macro Gamepad";
  }
}

function readConnectedPads(hidList: HidGamepadInfo[]): PadSnapshot[] {
  if (typeof navigator === "undefined" || !navigator.getGamepads) return [];
  const raw = navigator.getGamepads();
  const list: PadSnapshot[] = [];
  for (let i = 0; i < raw.length; i++) {
    const gp = raw[i];
    if (!gp || !gp.connected) continue;
    const key = extractProfileKey(gp.id);
    const hidMatch =
      hidList.find((h) => key.includes(h.vendor_id.replace("0x", "")) && key.includes(h.product_id.replace("0x", ""))) ??
      hidList[list.length];
    const act = (gp as Gamepad & { vibrationActuator?: { playEffect?: unknown } }).vibrationActuator;
    list.push({
      index: gp.index,
      rawId: gp.id,
      name: cleanPadName(gp.id),
      profileKey: key,
      family: detectFamily(gp.id, hidMatch),
      mapping: gp.mapping || "raw-hid",
      canRumble: Boolean(act && typeof act.playEffect === "function"),
      timestamp: gp.timestamp,
      buttons: Array.from(gp.buttons, (b) => ({ pressed: b.pressed, value: b.value })),
      axes: Array.from(gp.axes, (a) => Number(a) || 0),
      leftStick: {
        x: gp.axes[0] ?? 0,
        y: gp.axes[1] ?? 0,
        pressed: Boolean(gp.buttons[10]?.pressed),
      },
      rightStick: {
        x: gp.axes[2] ?? 0,
        y: gp.axes[3] ?? 0,
        pressed: Boolean(gp.buttons[11]?.pressed),
      },
    });
  }
  return list;
}

export function triggerGamepadRumble(index?: number, durationMs = 240, strong = 0.65, weak = 0.45): void {
  if (typeof navigator === "undefined" || !navigator.getGamepads) return;
  const pads = navigator.getGamepads();
  for (let i = 0; i < pads.length; i++) {
    const gp = pads[i];
    if (!gp || !gp.connected) continue;
    if (index !== undefined && gp.index !== index) continue;
    const act = (
      gp as Gamepad & {
        vibrationActuator?: {
          playEffect?: (
            type: string,
            params: { startDelay: number; duration: number; weakMagnitude: number; strongMagnitude: number },
          ) => Promise<unknown>;
        };
      }
    ).vibrationActuator;
    if (act && typeof act.playEffect === "function") {
      void act
        .playEffect("dual-rumble", {
          startDelay: 0,
          duration: durationMs,
          weakMagnitude: weak,
          strongMagnitude: strong,
        })
        .catch(() => {});
    }
    if (index !== undefined) break;
  }
}

function getPlatformLabels(family: PadFamily) {
  if (family === "playstation" || family === "dualsense-edge") {
    return {
      south: "✕",
      east: "○",
      west: "□",
      north: "△",
      southCol: "#60A5FA",
      eastCol: "#F87171",
      westCol: "#F472B6",
      northCol: "#2DD4BF",
      lb: "L1",
      rb: "R1",
      lt: "L2",
      rt: "R2",
      back: "Create",
      start: "Options",
      guide: "PS",
    };
  }
  if (family === "nintendo") {
    return {
      south: "B",
      east: "A",
      west: "Y",
      north: "X",
      southCol: "#F59E0B",
      eastCol: "#EF4444",
      westCol: "#22C55E",
      northCol: "#3B82F6",
      lb: "L",
      rb: "R",
      lt: "ZL",
      rt: "ZR",
      back: "−",
      start: "+",
      guide: "Home",
    };
  }
  return {
    south: "A",
    east: "B",
    west: "X",
    north: "Y",
    southCol: "#22C55E",
    eastCol: "#EF4444",
    westCol: "#3B82F6",
    northCol: "#F59E0B",
    lb: "LB",
    rb: "RB",
    lt: "LT",
    rt: "RT",
    back: "View",
    start: "Menu",
    guide: "Guide",
  };
}

function StickDiagnostics({
  label,
  stick,
  samples,
  onReset,
}: {
  label: string;
  stick: StickState;
  samples: Record<number, number>;
  onReset: () => void;
}) {
  const mag = Math.hypot(stick.x, stick.y);
  const clampedX = Math.max(-1, Math.min(1, stick.x));
  const clampedY = Math.max(-1, Math.min(1, stick.y));
  const dotX = 52 + clampedX * 38;
  const dotY = 52 + clampedY * 38;
  const driftWarn = mag > 0.07 && mag < 0.28;

  const vals = Object.values(samples);
  const avgErrPct =
    vals.length >= 6
      ? (vals.reduce((acc, r) => acc + Math.abs(r - 1.0), 0) / vals.length) * 100
      : null;

  // Build circularity trail polyline from recorded 36-sector peak samples
  const trailPts = Array.from({ length: 36 }, (_, sec) => {
    const r = samples[sec];
    if (!r) return null;
    const rad = (sec * 10 * Math.PI) / 180;
    return `${(52 + Math.cos(rad) * Math.min(1.18, r) * 38).toFixed(1)},${(52 + Math.sin(rad) * Math.min(1.18, r) * 38).toFixed(1)}`;
  })
    .filter(Boolean)
    .join(" ");

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 5,
        padding: "10px 12px",
        borderRadius: 12,
        background: "var(--bg-sunken)",
        border: "1px solid var(--border-subtle)",
        minWidth: 148,
      }}
    >
      <div style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: 11, fontWeight: 700, color: "var(--text-primary)" }}>
          {label} {stick.pressed ? "· L/R3" : ""}
        </span>
        {vals.length > 0 && (
          <button
            type="button"
            onClick={onReset}
            title="Reset circularity trace"
            style={{
              background: "transparent",
              border: "none",
              color: "var(--text-muted)",
              cursor: "pointer",
              padding: 2,
            }}
          >
            <RotateCcw size={11} />
          </button>
        )}
      </div>
      <svg width="104" height="104" viewBox="0 0 104 104">
        <circle
          cx="52"
          cy="52"
          r="38"
          fill="rgba(0,0,0,0.16)"
          stroke={stick.pressed ? "var(--accent)" : "var(--border-subtle)"}
          strokeWidth={stick.pressed ? "2.4" : "1.3"}
        />
        <circle cx="52" cy="52" r="24" fill="none" stroke="var(--border-subtle)" strokeOpacity="0.35" strokeDasharray="2 3" />
        <circle cx="52" cy="52" r="6" fill="none" stroke={driftWarn ? "#F59E0B" : "var(--border-subtle)"} strokeDasharray="2 2" />
        <line x1="12" y1="52" x2="92" y2="52" stroke="var(--border-subtle)" strokeWidth="0.9" strokeOpacity="0.55" />
        <line x1="52" y1="12" x2="52" y2="92" stroke="var(--border-subtle)" strokeWidth="0.9" strokeOpacity="0.55" />
        {trailPts && (
          <polygon
            points={trailPts}
            fill="color-mix(in srgb, var(--accent) 16%, transparent)"
            stroke="var(--accent-2)"
            strokeWidth="1.4"
            strokeOpacity="0.8"
          />
        )}
        <line x1="52" y1="52" x2={dotX} y2={dotY} stroke="var(--accent)" strokeWidth="2" strokeOpacity="0.8" />
        <circle cx={dotX} cy={dotY} r={stick.pressed ? 7 : 5.5} fill={stick.pressed ? "var(--accent-2)" : "var(--accent)"} />
      </svg>
      <div
        style={{
          fontSize: 10.5,
          fontVariantNumeric: "tabular-nums",
          color: driftWarn ? "#F59E0B" : "var(--text-secondary)",
          fontWeight: 600,
        }}
      >
        X {stick.x.toFixed(2)} · Y {stick.y.toFixed(2)}
      </div>
      <div style={{ fontSize: 10, color: "var(--text-muted)", fontVariantNumeric: "tabular-nums" }}>
        {avgErrPct !== null
          ? `Circularity Err: ${avgErrPct.toFixed(1)}%`
          : driftWarn
            ? "⚠ Minor Center Drift"
            : `Mag ${(Math.min(1, mag) * 100).toFixed(0)}% · Spin 360°`}
      </div>
    </div>
  );
}

/**
 * Full-Version Interactive Controller Studio on the Devices page:
 * - Realistic per-platform visual controller silhouette (Xbox / Elite / PlayStation / DualSense Edge / Switch / ROG Raikiri / 8BitDo / Razer / Pro Macro)
 * - Real-time analog stick 360° circularity & drift diagnostics + trigger pressure meters + polling rate Hz
 * - Dual-motor Rumble lab (Left Strong / Right Weak / Dual Burst)
 * - Per-controller Macro Key & Back-Paddle Detector combining Web Gamepad extended buttons (16+),
 *   native Rust HID raw packet bit-change inspection, button chords, and synthetic PC macro keystrokes!
 */
export function ControllerTester() {
  const [hidPads, setHidPads] = useState<HidGamepadInfo[]>([]);
  const [pads, setPads] = useState<PadSnapshot[]>([]);
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [rumblePower, setRumblePower] = useState<number>(75);
  const [rumblingLabel, setRumblingLabel] = useState<string | null>(null);
  const [pollHz, setPollHz] = useState<number>(0);
  const [showRawMatrix, setShowRawMatrix] = useState<boolean>(false);
  const [shellOverride, setShellOverride] = useState<PadFamily | "auto">("auto");

  // Per-controller persisted macro bindings
  const [savedMacros, setSavedMacros] = useState<Record<string, MacroBinding[]>>(() => loadSavedMacros());
  const [capturingSlot, setCapturingSlot] = useState<string | null>(null);
  const [activeKeyMacros, setActiveKeyMacros] = useState<Record<string, number>>({});
  const [eventLog, setEventLog] = useState<InputEventItem[]>([]);

  // 36-sector circularity peak tracking per stick
  const [leftCircle, setLeftCircle] = useState<Record<number, number>>({});
  const [rightCircle, setRightCircle] = useState<Record<number, number>>({});

  const rafRef = useRef<number | null>(null);
  const hidRef = useRef<HidGamepadInfo[]>([]);
  const prevBtnsRef = useRef<boolean[]>([]);
  const lastTsRef = useRef<number>(0);
  const hzAvgRef = useRef<number>(0);
  const eventIdRef = useRef<number>(1);
  const activePadRef = useRef<PadSnapshot | null>(null);
  const capturingSlotRef = useRef<string | null>(null);

  useEffect(() => {
    capturingSlotRef.current = capturingSlot;
  }, [capturingSlot]);

  const pushEvent = useCallback((label: string, source: InputEventItem["source"]) => {
    const now = new Date();
    const time = `${String(now.getMinutes()).padStart(2, "0")}:${String(now.getSeconds()).padStart(2, "0")}.${String(
      Math.floor(now.getMilliseconds() / 10),
    ).padStart(2, "0")}`;
    setEventLog((prev) => [{ id: eventIdRef.current++, time, label, source }, ...prev.slice(0, 11)]);
  }, []);

  const bindMacroForActivePad = useCallback(
    (slotLabel: string, triggerKind: MacroBinding["triggerKind"], triggerValue: string) => {
      const pad = activePadRef.current;
      if (!pad) return;
      setSavedMacros((prev) => {
        const list = prev[pad.profileKey] ? [...prev[pad.profileKey]] : [];
        const existingIdx = list.findIndex((m) => m.label === slotLabel);
        const nextItem: MacroBinding = {
          id: existingIdx >= 0 ? list[existingIdx].id : `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          label: slotLabel,
          triggerKind,
          triggerValue,
          hitCount: (existingIdx >= 0 ? list[existingIdx].hitCount : 0) + 1,
          lastHitAt: Date.now(),
        };
        if (existingIdx >= 0) list[existingIdx] = nextItem;
        else list.push(nextItem);
        const updated = { ...prev, [pad.profileKey]: list };
        saveMacros(updated);
        return updated;
      });
      setCapturingSlot(null);
      pushEvent(`Mapped ${slotLabel} → ${triggerValue}`, "macro");
    },
    [pushEvent],
  );

  // Poll native Rust HID Gamepads (detects USB/BT VID:PID, controller family, known macros, & live raw HID bit changes)
  useEffect(() => {
    let alive = true;
    const scan = async () => {
      try {
        const list = await api.getHidGamepads();
        if (!alive) return;
        hidRef.current = list;
        setHidPads(list);

        // If capturing a macro slot and a raw HID vendor signal flipped, capture it automatically!
        if (capturingSlotRef.current) {
          for (const h of list) {
            if (h.active_hid_signals.length > 0) {
              bindMacroForActivePad(capturingSlotRef.current, "hid", h.active_hid_signals[0]);
              break;
            }
          }
        } else {
          for (const h of list) {
            if (h.active_hid_signals.length > 0) {
              pushEvent(`${h.product_name}: ${h.active_hid_signals[0]}`, "hid");
            }
          }
        }
      } catch {
        // ignore preview mode
      }
    };
    void scan();
    const id = window.setInterval(() => void scan(), capturingSlot ? 120 : 900);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [bindMacroForActivePad, capturingSlot, pushEvent]);

  // Listen for synthetic keyboard/media macro injections (used by GameSir / Flydigi / Razer / 8BitDo / ROG Raikiri PC macros!)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest("input, textarea, select")) return;
      const mods = [
        e.ctrlKey && e.key !== "Control" ? "Ctrl" : "",
        e.altKey && e.key !== "Alt" ? "Alt" : "",
        e.shiftKey && e.key !== "Shift" ? "Shift" : "",
      ].filter(Boolean);
      const combo = [...mods, e.code.startsWith("F") && e.code.length <= 3 ? e.code : e.key.toUpperCase()].join("+");

      if (capturingSlotRef.current && activePadRef.current) {
        if (e.key === "Escape") {
          setCapturingSlot(null);
          return;
        }
        e.preventDefault();
        bindMacroForActivePad(capturingSlotRef.current, "key", combo);
        return;
      }

      // Highlight any mapped keyboard macro for the active controller
      const pad = activePadRef.current;
      if (!pad) return;
      const bindings = savedMacros[pad.profileKey] ?? [];
      const hit = bindings.find((b) => b.triggerKind === "key" && b.triggerValue === combo);
      if (hit) {
        setActiveKeyMacros((prev) => ({ ...prev, [hit.label]: Date.now() }));
        pushEvent(`Macro ${hit.label} (${combo})`, "macro");
        window.setTimeout(() => {
          setActiveKeyMacros((prev) => {
            const copy = { ...prev };
            if (copy[hit.label] && Date.now() - copy[hit.label] >= 420) delete copy[hit.label];
            return copy;
          });
        }, 450);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [bindMacroForActivePad, pushEvent, savedMacros]);

  // Main 60-120 Hz Gamepad polling loop
  useEffect(() => {
    let active = true;

    const tick = () => {
      if (!active) return;
      const next = readConnectedPads(hidRef.current);
      setPads(next);

      if (next.length > 0) {
        const cur = next.find((p) => p.index === selectedIdx) ?? next[0];
        activePadRef.current = cur;

        // Polling rate estimator
        if (cur.timestamp > 0 && lastTsRef.current > 0 && cur.timestamp > lastTsRef.current) {
          const dt = cur.timestamp - lastTsRef.current;
          if (dt >= 0.5 && dt <= 250) {
            const instHz = 1000 / dt;
            hzAvgRef.current = hzAvgRef.current === 0 ? instHz : hzAvgRef.current * 0.88 + instHz * 0.12;
            setPollHz(Math.round(hzAvgRef.current));
          }
        }
        lastTsRef.current = cur.timestamp;

        // Track 36-sector circularity peaks
        const lMag = Math.hypot(cur.leftStick.x, cur.leftStick.y);
        if (lMag > 0.65) {
          const deg = ((Math.atan2(cur.leftStick.y, cur.leftStick.x) * 180) / Math.PI + 360) % 360;
          const sec = Math.floor(deg / 10) % 36;
          setLeftCircle((prev) => (lMag > (prev[sec] ?? 0) + 0.015 ? { ...prev, [sec]: lMag } : prev));
        }
        const rMag = Math.hypot(cur.rightStick.x, cur.rightStick.y);
        if (rMag > 0.65) {
          const deg = ((Math.atan2(cur.rightStick.y, cur.rightStick.x) * 180) / Math.PI + 360) % 360;
          const sec = Math.floor(deg / 10) % 36;
          setRightCircle((prev) => (rMag > (prev[sec] ?? 0) + 0.015 ? { ...prev, [sec]: rMag } : prev));
        }

        // Detect rising button edges for event log & macro capture
        const prevB = prevBtnsRef.current;
        const pressedIndices: number[] = [];
        const risingIndices: number[] = [];
        cur.buttons.forEach((b, i) => {
          const isDown = b.pressed || b.value > 0.5;
          if (isDown) pressedIndices.push(i);
          if (isDown && !prevB[i]) risingIndices.push(i);
        });
        prevBtnsRef.current = cur.buttons.map((b) => b.pressed || b.value > 0.5);

        if (risingIndices.length > 0) {
          if (capturingSlotRef.current) {
            if (pressedIndices.length >= 2) {
              bindMacroForActivePad(
                capturingSlotRef.current,
                "chord",
                pressedIndices.map((i) => `B${i}`).join("+"),
              );
            } else {
              bindMacroForActivePad(capturingSlotRef.current, "button", `B${risingIndices[0]}`);
            }
          } else {
            const labels = getPlatformLabels(cur.family);
            const stdNames: Record<number, string> = {
              0: labels.south,
              1: labels.east,
              2: labels.west,
              3: labels.north,
              4: labels.lb,
              5: labels.rb,
              6: labels.lt,
              7: labels.rt,
              8: labels.back,
              9: labels.start,
              10: "L3",
              11: "R3",
              12: "D-Up",
              13: "D-Down",
              14: "D-Left",
              15: "D-Right",
              16: labels.guide,
            };
            risingIndices.forEach((idx) => {
              const name = stdNames[idx] ?? `Macro / Ext B${idx}`;
              pushEvent(name, idx >= 16 ? "macro" : "pad");
            });
          }
        }

        rafRef.current = window.requestAnimationFrame(tick);
      } else {
        activePadRef.current = null;
        rafRef.current = null;
      }
    };

    const startLoop = () => {
      if (rafRef.current === null) rafRef.current = window.requestAnimationFrame(tick);
    };

    const onConnect = () => startLoop();
    const onDisconnect = () => setPads(readConnectedPads(hidRef.current));

    window.addEventListener("gamepadconnected", onConnect);
    window.addEventListener("gamepaddisconnected", onDisconnect);

    const initial = readConnectedPads(hidRef.current);
    if (initial.length > 0) {
      setPads(initial);
      startLoop();
    }

    const probe = window.setInterval(() => {
      if (rafRef.current === null) {
        const found = readConnectedPads(hidRef.current);
        if (found.length > 0) {
          setPads(found);
          startLoop();
        }
      }
    }, 900);

    return () => {
      active = false;
      window.removeEventListener("gamepadconnected", onConnect);
      window.removeEventListener("gamepaddisconnected", onDisconnect);
      window.clearInterval(probe);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [bindMacroForActivePad, pushEvent, selectedIdx]);

  const pad = pads.find((p) => p.index === selectedIdx) ?? pads[0] ?? null;

  const matchedHid = useMemo(() => {
    if (!pad) return hidPads[0] ?? null;
    return (
      hidPads.find(
        (h) =>
          pad.profileKey.includes(h.vendor_id.replace("0x", "")) &&
          pad.profileKey.includes(h.product_id.replace("0x", "")),
      ) ??
      hidPads[0] ??
      null
    );
  }, [hidPads, pad]);

  // Empty / Ready State Card (sleek visual hardware silhouette even before first button press!)
  if (!pad) {
    return (
      <div className="card" style={{ marginBottom: 14, position: "relative", overflow: "hidden" }}>
        <div className="card-title" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
            <Gamepad2 size={15} /> Controller Studio & Macro Tester
          </span>
          <span
            className={`status-pill ${hidPads.length > 0 ? "accent" : ""}`}
            style={{ fontSize: 10.5, display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <span
              className="vital-live-dot"
              style={{ background: hidPads.length > 0 ? "#2EE59D" : "var(--text-muted)" }}
            />
            {hidPads.length > 0 ? `${hidPads.length} Controller Connected — Press any button` : "Standby · Plug in or Pair"}
          </span>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 18,
            flexWrap: "wrap",
            padding: "8px 4px 2px",
          }}
        >
          {/* Sleek subtle glowing controller silhouette */}
          <svg
            width="138"
            height="84"
            viewBox="0 0 180 110"
            style={{ flexShrink: 0, opacity: hidPads.length > 0 ? 0.95 : 0.55 }}
            aria-hidden="true"
          >
            <path
              d="M46 24 H134 C150 24 162 42 167 74 C170 92 158 100 146 95 L126 78 H54 L34 95 C22 100 10 92 13 74 C18 42 30 24 46 24 Z"
              fill="var(--bg-sunken)"
              stroke={hidPads.length > 0 ? "var(--accent)" : "var(--border-strong)"}
              strokeWidth="2.2"
            />
            <circle cx="54" cy="48" r="10" fill="none" stroke="var(--accent)" strokeOpacity="0.65" strokeWidth="1.8" />
            <circle cx="114" cy="60" r="9" fill="none" stroke="var(--accent-2)" strokeOpacity="0.65" strokeWidth="1.8" />
            <path d="M68 58 V68 M63 63 H73" stroke="var(--text-muted)" strokeWidth="2.4" strokeLinecap="round" />
            <circle cx="128" cy="42" r="3" fill="var(--accent)" />
            <circle cx="136" cy="48" r="3" fill="var(--accent-2)" />
            <circle cx="128" cy="54" r="3" fill="#2EE59D" />
            <circle cx="120" cy="48" r="3" fill="#FBBF24" />
            <circle cx="90" cy="40" r="4.5" fill={hidPads.length > 0 ? "var(--accent)" : "var(--border-subtle)"} />
          </svg>

          <div style={{ flex: "1 1 280px", minWidth: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--text-primary)", marginBottom: 4 }}>
              {hidPads.length > 0
                ? "Press any button on your controller to unlock the live interactive studio"
                : "Connect any Xbox, PlayStation, Switch Pro, ROG Raikiri, 8BitDo or Pro Macro pad"}
            </div>
            <div style={{ fontSize: 11.5, color: "var(--text-muted)", lineHeight: 1.45 }}>
              Full interactive silhouette · 360° stick circularity & drift analyzer · Dual-motor rumble lab · Per-controller back-paddle & macro detection.
            </div>
            {hidPads.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 7, marginTop: 9 }}>
                {hidPads.map((h) => (
                  <div
                    key={h.path_key}
                    style={{
                      padding: "6px 11px",
                      borderRadius: 10,
                      background: "var(--bg-sunken)",
                      border: "1px solid color-mix(in srgb, var(--accent) 45%, var(--border-subtle))",
                      fontSize: 11.5,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <span className="vital-live-dot" style={{ background: "#2EE59D" }} />
                    <strong>{h.product_name}</strong>
                    <span style={{ color: "var(--accent)", fontFamily: "monospace", fontSize: 10.5 }}>
                      {h.vendor_id}:{h.product_id}
                    </span>
                    <span style={{ color: "var(--text-muted)", fontSize: 10.5 }}>{h.connection_hint}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  const activeFamily: PadFamily = shellOverride === "auto" ? pad.family : shellOverride;
  const labels = getPlatformLabels(activeFamily);
  const isBtn = (i: number) => Boolean(pad.buttons[i]?.pressed || (pad.buttons[i]?.value ?? 0) > 0.35);
  const btnVal = (i: number) => Math.max(0, Math.min(1, pad.buttons[i]?.value ?? 0));
  const ltPct = Math.round(btnVal(6) * 100);
  const rtPct = Math.round(btnVal(7) * 100);

  const macroSlots = defaultMacroSlotsForFamily(activeFamily, matchedHid ?? undefined);
  const padBindings = savedMacros[pad.profileKey] ?? [];
  const allSlotLabels = Array.from(new Set([...macroSlots, ...padBindings.map((b) => b.label)]));

  const isMacroSlotLive = (slotLabel: string, slotIdx: number): { live: boolean; detail: string } => {
    const binding = padBindings.find((b) => b.label === slotLabel);
    if (binding) {
      if (binding.triggerKind === "button") {
        const idx = Number(binding.triggerValue.replace("B", ""));
        return { live: isBtn(idx), detail: binding.triggerValue };
      }
      if (binding.triggerKind === "chord") {
        const indices = binding.triggerValue.split("+").map((s) => Number(s.replace("B", "")));
        return { live: indices.length > 0 && indices.every((i) => isBtn(i)), detail: binding.triggerValue };
      }
      if (binding.triggerKind === "key") {
        return { live: Boolean(activeKeyMacros[slotLabel]), detail: `Key: ${binding.triggerValue}` };
      }
      if (binding.triggerKind === "hid") {
        const live = Boolean(matchedHid?.active_hid_signals.includes(binding.triggerValue));
        return { live, detail: binding.triggerValue };
      }
    }
    const lower = slotLabel.toLowerCase();
    if (lower === "guide" || lower === "ps" || lower === "home") {
      return { live: isBtn(16), detail: "Auto · B16" };
    }
    if (lower.includes("touchpad")) {
      return { live: isBtn(17), detail: "Auto · B17" };
    }
    if (lower.includes("mute") || lower.includes("capture") || lower.includes("share")) {
      return { live: isBtn(18) || isBtn(17), detail: "Auto · B18" };
    }
    // Live native HID macro signals (e.g. Cosmic Byte MI_01 COL04 / COL02 vendor macro reports!)
    if (matchedHid && matchedHid.active_hid_signals.length > 0 && slotIdx < matchedHid.active_hid_signals.length) {
      return { live: true, detail: matchedHid.active_hid_signals[slotIdx] };
    }
    const extIdx = 17 + slotIdx;
    if (extIdx < pad.buttons.length) {
      return { live: isBtn(extIdx), detail: `Ext · B${extIdx}` };
    }
    return { live: false, detail: "Click to Detect" };
  };

  const fireRumble = (label: string, strong: number, weak: number, durationMs = 320) => {
    const scale = rumblePower / 100;
    setRumblingLabel(label);
    triggerGamepadRumble(pad.index, durationMs, strong * scale, weak * scale);
    pushEvent(`Rumble: ${label} (${rumblePower}%)`, "pad");
    window.setTimeout(() => setRumblingLabel(null), durationMs + 40);
  };

  const extraButtons = pad.buttons.slice(16);
  const extraAxes = pad.axes.slice(4);

  const isSymmetrical = activeFamily === "playstation" || activeFamily === "dualsense-edge";
  const isNintendo = activeFamily === "nintendo";
  const hasBackPaddles =
    activeFamily === "pro-macro" ||
    activeFamily === "xbox-elite" ||
    activeFamily === "dualsense-edge" ||
    activeFamily === "rog-raikiri" ||
    activeFamily === "8bitdo" ||
    activeFamily === "razer";

  // Big 760x390 full-size controller coordinate layout
  const lsBaseX = isSymmetrical ? 285 : 228;
  const lsBaseY = isSymmetrical ? 250 : 185;
  const lsX = lsBaseX + pad.leftStick.x * 20;
  const lsY = lsBaseY + pad.leftStick.y * 20;
  const rsBaseX = 475;
  const rsBaseY = 250;
  const rsX = rsBaseX + pad.rightStick.x * 20;
  const rsY = rsBaseY + pad.rightStick.y * 20;
  const dpadCx = isSymmetrical ? 218 : 286;
  const dpadCy = isSymmetrical ? 178 : 252;

  return (
    <div className="card" style={{ marginBottom: 14 }}>
      {/* HEADER BAR */}
      <div className="card-title" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <Gamepad2 size={16} />
          <span>Controller Studio</span>
          <span className="status-pill accent" style={{ fontSize: 11, padding: "3px 10px" }}>
            {matchedHid?.product_name ?? pad.name}
          </span>
          <span className="status-pill" style={{ fontSize: 10.5, padding: "2px 9px" }}>
            {familyBadge(activeFamily)}
          </span>
          {matchedHid && (
            <span className="status-pill" style={{ fontSize: 10, padding: "2px 8px", fontFamily: "monospace" }}>
              {matchedHid.vendor_id}:{matchedHid.product_id} · {matchedHid.connection_hint}
            </span>
          )}
          <span className="status-pill" style={{ fontSize: 10, padding: "2px 8px" }}>
            <Activity size={10} style={{ verticalAlign: "middle", marginRight: 4 }} />
            {pollHz > 0 ? `${pollHz} Hz` : "Live"} · {pad.buttons.length} Btns / {pad.axes.length} Axes
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <select
            className="select-input"
            value={shellOverride}
            onChange={(e) => setShellOverride(e.target.value as PadFamily | "auto")}
            style={{ fontSize: 11 }}
            title="Auto-detected from USB VID:PID, or choose controller visual shape manually"
          >
            <option value="auto">Auto Shell ({familyBadge(pad.family)})</option>
            <option value="pro-macro">Pro Macro / Cosmic Byte</option>
            <option value="xbox">Xbox Wireless / 360</option>
            <option value="xbox-elite">Xbox Elite (P1–P4)</option>
            <option value="playstation">PlayStation DualSense</option>
            <option value="dualsense-edge">DualSense Edge (Paddles)</option>
            <option value="nintendo">Nintendo Switch Pro</option>
            <option value="rog-raikiri">ASUS ROG Raikiri Pro</option>
            <option value="8bitdo">8BitDo Pro</option>
            <option value="razer">Razer Wolverine (M1–M6)</option>
          </select>
          {pads.length > 1 && (
            <select
              className="select-input"
              value={pad.index}
              onChange={(e) => setSelectedIdx(Number(e.target.value))}
              style={{ fontSize: 11 }}
            >
              {pads.map((p, idx) => (
                <option key={p.index} value={p.index}>
                  Pad {idx + 1}: {p.name}
                </option>
              ))}
            </select>
          )}
          <button
            className={`seg-btn ${showRawMatrix ? "active" : ""}`}
            style={{ padding: "4px 10px", fontSize: 11 }}
            onClick={() => setShowRawMatrix((v) => !v)}
          >
            <Cpu size={11} style={{ verticalAlign: "middle", marginRight: 4 }} />
            {showRawMatrix ? "Hide Raw HID" : "Raw HID / Matrix"}
          </button>
        </div>
      </div>

      {/* BIG FULL-SIZE INTERACTIVE VISUAL CONTROLLER CENTERPIECE */}
      <div
        style={{
          padding: "16px 18px",
          borderRadius: 16,
          background: "radial-gradient(circle at 50% 42%, color-mix(in srgb, var(--accent) 10%, var(--bg-sunken)) 0%, var(--bg-sunken) 78%)",
          border: "1px solid var(--border-subtle)",
          marginBottom: 14,
        }}
      >
        {/* Top Trigger Analog Pressure Strip */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", gap: 18, alignItems: "center", marginBottom: 8, maxWidth: 780, marginInline: "auto" }}>
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, fontWeight: 700, marginBottom: 4 }}>
              <span style={{ color: ltPct > 4 ? "var(--accent)" : "var(--text-secondary)" }}>{labels.lt} Analog Trigger</span>
              <span style={{ fontVariantNumeric: "tabular-nums" }}>{ltPct}%</span>
            </div>
            <div style={{ height: 9, borderRadius: 999, background: "rgba(255,255,255,0.08)", overflow: "hidden" }}>
              <div style={{ width: `${ltPct}%`, height: "100%", background: "var(--accent)", transition: "width 0.04s linear" }} />
            </div>
          </div>
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: 10.5, fontWeight: 800, color: "var(--accent)", textTransform: "uppercase", letterSpacing: "0.1em" }}>
              {familyBadge(activeFamily)}
            </div>
            <div style={{ fontSize: 9.5, color: "var(--text-muted)" }}>
              {matchedHid?.active_hid_signals.length
                ? `LIVE HID: ${matchedHid.active_hid_signals.join(" · ")}`
                : "Press any button, stick, trigger or macro paddle"}
            </div>
          </div>
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, fontWeight: 700, marginBottom: 4 }}>
              <span style={{ fontVariantNumeric: "tabular-nums" }}>{rtPct}%</span>
              <span style={{ color: rtPct > 4 ? "var(--accent-2)" : "var(--text-secondary)" }}>{labels.rt} Analog Trigger</span>
            </div>
            <div style={{ height: 9, borderRadius: 999, background: "rgba(255,255,255,0.08)", overflow: "hidden" }}>
              <div style={{ width: `${rtPct}%`, height: "100%", marginLeft: "auto", background: "var(--accent-2)", transition: "width 0.04s linear" }} />
            </div>
          </div>
        </div>

        {/* BIG WHOLE-SIZE SVG CONTROLLER DIAGRAM (760 x 390) */}
        <svg viewBox="0 0 760 390" width="100%" style={{ maxWidth: 820, maxHeight: 355, display: "block", margin: "0 auto" }}>
          <defs>
            <linearGradient id="padShellGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="rgba(255,255,255,0.10)" />
              <stop offset="100%" stopColor="rgba(0,0,0,0.34)" />
            </linearGradient>
            <radialGradient id="padCenterGlow" cx="50%" cy="38%" r="55%">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.16" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
            </radialGradient>
          </defs>

          <ellipse cx="380" cy="195" rx="310" ry="155" fill="url(#padCenterGlow)" />

          {/* Left & Right Analog Triggers (LT / RT) */}
          <rect
            x="152"
            y="14"
            width="106"
            height="28"
            rx="10"
            fill={ltPct > 5 ? "var(--accent)" : "rgba(255,255,255,0.07)"}
            fillOpacity={ltPct > 5 ? 0.25 + (ltPct / 100) * 0.75 : 1}
            stroke={ltPct > 5 ? "var(--accent)" : "var(--border-subtle)"}
            strokeWidth="2"
          />
          <text x="205" y="33" textAnchor="middle" fontSize="12" fontWeight="800" fill={ltPct > 45 ? "#0B0E17" : "var(--text-primary)"}>
            {labels.lt} · {ltPct}%
          </text>

          <rect
            x="502"
            y="14"
            width="106"
            height="28"
            rx="10"
            fill={rtPct > 5 ? "var(--accent-2)" : "rgba(255,255,255,0.07)"}
            fillOpacity={rtPct > 5 ? 0.25 + (rtPct / 100) * 0.75 : 1}
            stroke={rtPct > 5 ? "var(--accent-2)" : "var(--border-subtle)"}
            strokeWidth="2"
          />
          <text x="555" y="33" textAnchor="middle" fontSize="12" fontWeight="800" fill={rtPct > 45 ? "#0B0E17" : "var(--text-primary)"}>
            {labels.rt} · {rtPct}%
          </text>

          {/* Left & Right Shoulder Bumpers (LB / RB) */}
          <path
            d="M138,72 Q208,42 288,64 L282,88 Q210,72 146,92 Z"
            fill={isBtn(4) ? "var(--accent)" : "rgba(255,255,255,0.09)"}
            stroke={isBtn(4) ? "var(--accent)" : "var(--border-strong)"}
            strokeOpacity={isBtn(4) ? 1 : 0.45}
            strokeWidth="2"
          />
          <text x="212" y="74" textAnchor="middle" fontSize="12" fontWeight="800" fill={isBtn(4) ? "#0B0E17" : "var(--text-primary)"}>
            {labels.lb}
          </text>

          <path
            d="M622,72 Q552,42 472,64 L478,88 Q550,72 614,92 Z"
            fill={isBtn(5) ? "var(--accent-2)" : "rgba(255,255,255,0.09)"}
            stroke={isBtn(5) ? "var(--accent-2)" : "var(--border-strong)"}
            strokeOpacity={isBtn(5) ? 1 : 0.45}
            strokeWidth="2"
          />
          <text x="548" y="74" textAnchor="middle" fontSize="12" fontWeight="800" fill={isBtn(5) ? "#0B0E17" : "var(--text-primary)"}>
            {labels.rb}
          </text>

          {/* Main Ergonomic Controller Chassis — Distinct per Family */}
          {isSymmetrical ? (
            /* PlayStation DualSense / DualSense Edge Sleek Two-Tone Shell */
            <g>
              <path
                d="M174,90 C222,74 302,80 380,80 C458,80 538,74 586,90 C634,106 664,174 684,264 C698,328 664,376 616,374 C576,372 552,320 524,292 C486,276 436,274 380,274 C324,274 274,276 236,292 C208,320 184,372 144,374 C96,376 62,328 76,264 C96,174 126,106 174,90 Z"
                fill="url(#padShellGrad)"
                stroke="var(--border-strong)"
                strokeWidth="2.6"
              />
              {/* DualSense dark lower faceplate accent */}
              <path
                d="M250,235 Q380,214 510,235 L524,292 C486,276 436,274 380,274 C324,274 274,276 236,292 Z"
                fill="rgba(0,0,0,0.28)"
              />
              {/* Wide Central Touchpad + Lightbar */}
              <rect
                x="294"
                y="90"
                width="172"
                height="72"
                rx="14"
                fill={isBtn(17) ? "color-mix(in srgb, var(--accent) 44%, transparent)" : "rgba(0,0,0,0.34)"}
                stroke={isBtn(17) ? "var(--accent)" : "var(--border-strong)"}
                strokeWidth="2"
              />
              <line x1="306" y1="92" x2="454" y2="92" stroke="var(--accent)" strokeWidth="3.5" strokeLinecap="round" strokeOpacity="0.85" />
              <text x="380" y="131" textAnchor="middle" fontSize="11.5" fontWeight="800" fill="var(--text-secondary)" letterSpacing="1.6">
                TOUCHPAD
              </text>
              {/* DualSense Mic Mute Button */}
              <rect
                x="358"
                y="214"
                width="44"
                height="12"
                rx="6"
                fill={isBtn(18) ? "#F59E0B" : "rgba(255,255,255,0.12)"}
                stroke={isBtn(18) ? "#F59E0B" : "var(--border-subtle)"}
              />
              <text x="380" y="240" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="var(--text-muted)">MUTE</text>
            </g>
          ) : (
            /* Xbox / Xbox Elite / Cosmic Byte Pro / Switch Pro Sculpted Shell */
            <g>
              <path
                d="M170,92 C218,76 294,82 380,82 C466,82 542,76 590,92 C638,108 666,170 682,256 C694,322 658,374 608,372 C568,370 544,324 514,298 C478,284 434,282 380,282 C326,282 282,284 246,298 C216,324 192,370 152,372 C102,374 66,322 78,256 C94,170 122,108 170,92 Z"
                fill="url(#padShellGrad)"
                stroke="var(--border-strong)"
                strokeWidth="2.6"
              />
              {/* Subtle ergonomic grip texture contour */}
              <path d="M126,228 C110,276 116,332 148,348" fill="none" stroke="var(--border-subtle)" strokeWidth="2" strokeDasharray="4 5" strokeOpacity="0.6" />
              <path d="M634,228 C650,276 644,332 612,348" fill="none" stroke="var(--border-subtle)" strokeWidth="2" strokeDasharray="4 5" strokeOpacity="0.6" />
              {/* Nintendo Capture button */}
              {isNintendo && (
                <rect
                  x="312"
                  y="176"
                  width="22"
                  height="22"
                  rx="4"
                  fill={isBtn(17) ? "var(--accent)" : "rgba(255,255,255,0.10)"}
                  stroke="var(--border-subtle)"
                />
              )}
            </g>
          )}

          {/* Center System Buttons: View/Share, Guide/PS/Home, Menu/Options */}
          <rect
            x={isSymmetrical ? 248 : 302}
            y={isSymmetrical ? 106 : 164}
            width="44"
            height="22"
            rx="11"
            fill={isBtn(8) ? "var(--accent)" : "rgba(255,255,255,0.10)"}
            stroke={isBtn(8) ? "var(--accent)" : "var(--border-subtle)"}
            strokeWidth="1.6"
          />
          <text
            x={isSymmetrical ? 270 : 324}
            y={isSymmetrical ? 121 : 179}
            textAnchor="middle"
            fontSize="9.5"
            fontWeight="800"
            fill={isBtn(8) ? "#0B0E17" : "var(--text-secondary)"}
          >
            {labels.back}
          </text>

          <circle
            cx="380"
            cy={isSymmetrical ? 188 : 134}
            r="22"
            fill={isBtn(16) ? "var(--accent)" : "rgba(0,0,0,0.34)"}
            stroke={isBtn(16) ? "var(--accent)" : "var(--border-strong)"}
            strokeWidth="2.4"
          />
          <text
            x="380"
            y={isSymmetrical ? 192 : 138}
            textAnchor="middle"
            fontSize="11"
            fontWeight="800"
            fill={isBtn(16) ? "#0B0E17" : "var(--accent)"}
          >
            {labels.guide}
          </text>

          <rect
            x={isSymmetrical ? 468 : 414}
            y={isSymmetrical ? 106 : 164}
            width="44"
            height="22"
            rx="11"
            fill={isBtn(9) ? "var(--accent)" : "rgba(255,255,255,0.10)"}
            stroke={isBtn(9) ? "var(--accent)" : "var(--border-subtle)"}
            strokeWidth="1.6"
          />
          <text
            x={isSymmetrical ? 490 : 436}
            y={isSymmetrical ? 121 : 179}
            textAnchor="middle"
            fontSize="9.5"
            fontWeight="800"
            fill={isBtn(9) ? "#0B0E17" : "var(--text-secondary)"}
          >
            {labels.start}
          </text>

          {/* Full-Size D-Pad Cross */}
          <g>
            <circle cx={dpadCx} cy={dpadCy} r="46" fill="rgba(0,0,0,0.22)" stroke="var(--border-subtle)" strokeWidth="1.4" />
            <rect x={dpadCx - 15} y={dpadCy - 42} width="30" height="28" rx="6" fill={isBtn(12) ? "var(--accent)" : "rgba(255,255,255,0.11)"} stroke={isBtn(12) ? "var(--accent)" : "var(--border-subtle)"} strokeWidth="1.6" />
            <rect x={dpadCx - 15} y={dpadCy + 14} width="30" height="28" rx="6" fill={isBtn(13) ? "var(--accent)" : "rgba(255,255,255,0.11)"} stroke={isBtn(13) ? "var(--accent)" : "var(--border-subtle)"} strokeWidth="1.6" />
            <rect x={dpadCx - 42} y={dpadCy - 15} width="28" height="30" rx="6" fill={isBtn(14) ? "var(--accent)" : "rgba(255,255,255,0.11)"} stroke={isBtn(14) ? "var(--accent)" : "var(--border-subtle)"} strokeWidth="1.6" />
            <rect x={dpadCx + 14} y={dpadCy - 15} width="28" height="30" rx="6" fill={isBtn(15) ? "var(--accent)" : "rgba(255,255,255,0.11)"} stroke={isBtn(15) ? "var(--accent)" : "var(--border-subtle)"} strokeWidth="1.6" />
            <circle cx={dpadCx} cy={dpadCy} r="10" fill="rgba(0,0,0,0.38)" />
            <text x={dpadCx} y={dpadCy - 23} textAnchor="middle" fontSize="13" fontWeight="800" fill={isBtn(12) ? "#0B0E17" : "var(--text-primary)"}>↑</text>
            <text x={dpadCx} y={dpadCy + 33} textAnchor="middle" fontSize="13" fontWeight="800" fill={isBtn(13) ? "#0B0E17" : "var(--text-primary)"}>↓</text>
            <text x={dpadCx - 28} y={dpadCy + 5} textAnchor="middle" fontSize="13" fontWeight="800" fill={isBtn(14) ? "#0B0E17" : "var(--text-primary)"}>←</text>
            <text x={dpadCx + 28} y={dpadCy + 5} textAnchor="middle" fontSize="13" fontWeight="800" fill={isBtn(15) ? "#0B0E17" : "var(--text-primary)"}>→</text>
          </g>

          {/* Left Analog Stick (Full Size) */}
          <g>
            <circle cx={lsBaseX} cy={lsBaseY} r="42" fill="rgba(0,0,0,0.34)" stroke={pad.leftStick.pressed ? "var(--accent)" : "var(--border-strong)"} strokeOpacity={pad.leftStick.pressed ? 1 : 0.45} strokeWidth={pad.leftStick.pressed ? "3" : "1.8"} />
            <circle cx={lsBaseX} cy={lsBaseY} r="28" fill="none" stroke="var(--border-subtle)" strokeDasharray="3 4" />
            <circle cx={lsX} cy={lsY} r="23" fill={pad.leftStick.pressed ? "var(--accent)" : "rgba(255,255,255,0.14)"} stroke="var(--accent)" strokeWidth="2.2" />
            <text x={lsX} y={lsY + 4} textAnchor="middle" fontSize="11" fontWeight="800" fill={pad.leftStick.pressed ? "#0B0E17" : "var(--text-primary)"}>L3</text>
          </g>

          {/* Right Analog Stick (Full Size) */}
          <g>
            <circle cx={rsBaseX} cy={rsBaseY} r="42" fill="rgba(0,0,0,0.34)" stroke={pad.rightStick.pressed ? "var(--accent-2)" : "var(--border-strong)"} strokeOpacity={pad.rightStick.pressed ? 1 : 0.45} strokeWidth={pad.rightStick.pressed ? "3" : "1.8"} />
            <circle cx={rsBaseX} cy={rsBaseY} r="28" fill="none" stroke="var(--border-subtle)" strokeDasharray="3 4" />
            <circle cx={rsX} cy={rsY} r="23" fill={pad.rightStick.pressed ? "var(--accent-2)" : "rgba(255,255,255,0.14)"} stroke="var(--accent-2)" strokeWidth="2.2" />
            <text x={rsX} y={rsY + 4} textAnchor="middle" fontSize="11" fontWeight="800" fill={pad.rightStick.pressed ? "#0B0E17" : "var(--text-primary)"}>R3</text>
          </g>

          {/* Full-Size Face Buttons Diamond (North=3, West=2, East=1, South=0) */}
          {[
            { idx: 3, x: 544, y: 142, lbl: labels.north, col: labels.northCol },
            { idx: 2, x: 500, y: 184, lbl: labels.west, col: labels.westCol },
            { idx: 1, x: 588, y: 184, lbl: labels.east, col: labels.eastCol },
            { idx: 0, x: 544, y: 226, lbl: labels.south, col: labels.southCol },
          ].map((b) => {
            const down = isBtn(b.idx);
            return (
              <g key={b.idx}>
                <circle
                  cx={b.x}
                  cy={b.y}
                  r={down ? 23 : 20.5}
                  fill={down ? b.col : "rgba(0,0,0,0.30)"}
                  stroke={b.col}
                  strokeWidth={down ? "3" : "2.2"}
                />
                <text
                  x={b.x}
                  y={b.y + 6}
                  textAnchor="middle"
                  fontSize="16"
                  fontWeight="800"
                  fill={down ? "#0B0E17" : b.col}
                >
                  {b.lbl}
                </text>
              </g>
            );
          })}

          {/* On-Chassis Visual Rear Macro Paddles Callout (for Pro Macro / Cosmic Byte / Elite / Edge / Raikiri / 8BitDo / Razer) */}
          {hasBackPaddles && (
            <g>
              {allSlotLabels.slice(0, 4).map((slotLbl, idx) => {
                const { live } = isMacroSlotLive(slotLbl, idx);
                const coords = [
                  { x: 215, y: 324 },
                  { x: 305, y: 324 },
                  { x: 455, y: 324 },
                  { x: 545, y: 324 },
                ][idx];
                if (!coords) return null;
                return (
                  <g key={slotLbl} style={{ cursor: "pointer" }} onClick={() => setCapturingSlot(slotLbl)}>
                    <rect
                      x={coords.x - 42}
                      y={coords.y}
                      width="84"
                      height="26"
                      rx="8"
                      fill={live ? "var(--accent)" : "rgba(255,255,255,0.08)"}
                      stroke={live ? "var(--accent)" : "var(--border-strong)"}
                      strokeWidth="1.6"
                    />
                    <text
                      x={coords.x}
                      y={coords.y + 17}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="800"
                      fill={live ? "#0B0E17" : "var(--text-primary)"}
                    >
                      {slotLbl.split(" ")[0]}
                    </text>
                  </g>
                );
              })}
              <text x="380" y="366" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="var(--text-muted)">
                REAR PADDLES / HARDWARE MACROS (CLICK ANY PADDLE TO DETECT)
              </text>
            </g>
          )}
        </svg>
      </div>

      {/* DIAGNOSTICS ROW: Dual 360° Stick Circularity Plots + Dual-Motor Rumble Lab */}
      <div style={{ display: "grid", gridTemplateColumns: "auto auto 1fr", gap: 12, alignItems: "stretch" }}>
        <StickDiagnostics
          label="Left Stick"
          stick={pad.leftStick}
          samples={leftCircle}
          onReset={() => setLeftCircle({})}
        />
        <StickDiagnostics
          label="Right Stick"
          stick={pad.rightStick}
          samples={rightCircle}
          onReset={() => setRightCircle({})}
        />
        <div
          style={{
            padding: "12px 14px",
            borderRadius: 12,
            background: "var(--bg-sunken)",
            border: "1px solid var(--border-subtle)",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 6 }}>
                <Vibrate size={14} style={{ color: "var(--accent)" }} /> Dual-Motor Rumble Lab
              </span>
              <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--accent)" }}>{rumblePower}%</span>
            </div>
            <input
              type="range"
              className="slider"
              min={20}
              max={100}
              step={5}
              value={rumblePower}
              onChange={(e) => setRumblePower(Number(e.target.value))}
              style={{ marginBottom: 10 }}
            />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
            <button
              className={`seg-btn ${rumblingLabel === "Left Heavy" ? "active" : ""}`}
              disabled={!pad.canRumble}
              style={{ fontSize: 11.5, padding: "7px 8px" }}
              onClick={() => fireRumble("Left Heavy", 1.0, 0.0, 320)}
            >
              Left Heavy
            </button>
            <button
              className={`seg-btn ${rumblingLabel === "Right Light" ? "active" : ""}`}
              disabled={!pad.canRumble}
              style={{ fontSize: 11.5, padding: "7px 8px" }}
              onClick={() => fireRumble("Right Light", 0.0, 1.0, 320)}
            >
              Right Light
            </button>
            <button
              className={`seg-btn ${rumblingLabel === "Dual Pulse" ? "active" : ""}`}
              disabled={!pad.canRumble}
              style={{ fontSize: 11.5, padding: "7px 8px" }}
              onClick={() => fireRumble("Dual Pulse", 0.95, 0.85, 420)}
            >
              Dual Pulse
            </button>
          </div>
        </div>
      </div>

      {/* PER-CONTROLLER MACRO KEYS & BACK PADDLES DETECTOR */}
      <div
        style={{
          marginTop: 12,
          padding: "11px 13px",
          borderRadius: 12,
          background: "var(--bg-sunken)",
          border: capturingSlot ? "1.5px solid var(--accent)" : "1px solid var(--border-subtle)",
          boxShadow: capturingSlot ? "var(--accent-glow)" : "none",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Zap size={13} style={{ color: "var(--accent)" }} />
              Per-Controller Macro Keys & Back Paddles ({familyBadge(pad.family)})
            </div>
            <div style={{ fontSize: 10.5, color: "var(--text-muted)", marginTop: 1 }}>
              {capturingSlot
                ? `Listening for "${capturingSlot}" — press the physical back paddle / macro key on your controller (detects Ext Btns, Chords, HID bytes & PC macro keys; Esc to cancel)`
                : "Auto-detects extended controller buttons (B16+), native HID signals & mapped back-paddle chords/keys saved specifically for this controller."}
            </div>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              className="seg-btn"
              style={{ fontSize: 11, padding: "4px 9px" }}
              onClick={() => {
                const nextNum = allSlotLabels.length + 1;
                setCapturingSlot(`Macro M${nextNum}`);
              }}
            >
              <Plus size={11} style={{ verticalAlign: "middle", marginRight: 4 }} />
              Detect New Macro
            </button>
            {padBindings.length > 0 && (
              <button
                className="seg-btn"
                style={{ fontSize: 11, padding: "4px 9px", color: "#FF7D75" }}
                onClick={() => {
                  const copy = { ...savedMacros };
                  delete copy[pad.profileKey];
                  setSavedMacros(copy);
                  saveMacros(copy);
                }}
              >
                <Trash2 size={11} style={{ verticalAlign: "middle", marginRight: 4 }} />
                Reset Pad Macros
              </button>
            )}
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(156px, 1fr))", gap: 8 }}>
          {allSlotLabels.map((slotLabel, idx) => {
            const { live, detail } = isMacroSlotLive(slotLabel, idx);
            const isCap = capturingSlot === slotLabel;
            return (
              <button
                key={slotLabel}
                type="button"
                onClick={() => setCapturingSlot(isCap ? null : slotLabel)}
                style={{
                  textAlign: "left",
                  padding: "8px 10px",
                  borderRadius: 10,
                  cursor: "pointer",
                  border: `1.4px solid ${isCap ? "var(--accent-2)" : live ? "var(--accent)" : "var(--border-subtle)"}`,
                  background: live
                    ? "color-mix(in srgb, var(--accent) 26%, var(--bg-card))"
                    : isCap
                      ? "color-mix(in srgb, var(--accent-2) 18%, var(--bg-card))"
                      : "var(--bg-card)",
                  boxShadow: live ? "var(--accent-glow)" : "none",
                  transition: "all 0.09s ease",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 4 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-primary)" }}>{slotLabel}</span>
                  <span
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: "50%",
                      background: live ? "#2EE59D" : isCap ? "var(--accent-2)" : "var(--border-subtle)",
                    }}
                  />
                </div>
                <div style={{ fontSize: 10, color: live ? "var(--accent)" : "var(--text-muted)", marginTop: 3, fontFamily: "monospace" }}>
                  {isCap ? "Press macro now…" : detail}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* LIVE INPUT EVENT FEED */}
      {eventLog.length > 0 && (
        <div style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <span style={{ fontSize: 10.5, fontWeight: 700, color: "var(--text-muted)", display: "inline-flex", alignItems: "center", gap: 4 }}>
            <Radio size={11} style={{ color: "var(--accent)" }} /> Live Input Feed:
          </span>
          {eventLog.slice(0, 7).map((ev) => (
            <span
              key={ev.id}
              className={`status-pill ${ev.source === "macro" || ev.source === "hid" ? "accent" : ""}`}
              style={{ fontSize: 10, padding: "2px 8px" }}
            >
              {ev.label} <span style={{ opacity: 0.55, marginLeft: 4 }}>{ev.time}</span>
            </span>
          ))}
        </div>
      )}

      {/* OPTIONAL EXPANDABLE RAW ALL-BUTTONS (B0..BN), EXTRA AXES & NATIVE HID HEX INSPECTOR */}
      {showRawMatrix && (
        <div
          style={{
            marginTop: 12,
            padding: "10px 12px",
            borderRadius: 11,
            background: "var(--bg-sunken)",
            border: "1px solid var(--border-subtle)",
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-secondary)" }}>
            All Detected Gamepad Buttons ({pad.buttons.length}) {extraButtons.length > 0 ? `· ${extraButtons.length} Extended/Macro` : ""}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
            {pad.buttons.map((b, i) => {
              const on = b.pressed || b.value > 0.2;
              return (
                <span
                  key={i}
                  style={{
                    padding: "3px 7px",
                    borderRadius: 6,
                    fontSize: 10,
                    fontFamily: "monospace",
                    fontWeight: 700,
                    border: `1px solid ${on ? "var(--accent)" : "var(--border-subtle)"}`,
                    background: on ? "color-mix(in srgb, var(--accent) 28%, transparent)" : "transparent",
                    color: on ? "var(--text-primary)" : "var(--text-muted)",
                  }}
                >
                  B{i}:{Math.round(b.value * 100)}%
                </span>
              );
            })}
          </div>
          {extraAxes.length > 0 && (
            <div style={{ fontSize: 10.5, fontFamily: "monospace", color: "var(--text-muted)" }}>
              Extra Axes: {extraAxes.map((a, i) => `A${i + 4}=${a.toFixed(2)}`).join("  ·  ")}
            </div>
          )}
          {matchedHid && (
            <div style={{ fontSize: 10.5, fontFamily: "monospace", color: "var(--text-muted)" }}>
              Native HID ({matchedHid.vendor_id}:{matchedHid.product_id} · Usage {matchedHid.usage_page}/{matchedHid.usage}):{" "}
              <span style={{ color: "var(--accent)" }}>
                {matchedHid.raw_report_hex ?? "Idle (waiting for HID report)"}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
