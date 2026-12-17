//! Automatic Per-Game & optional AC/Battery profile switching engine with hysteresis/debounce,
//! exact pre-game state restoration, and zero unexpected changes on charger plug/unplug.

use std::time::{Duration, Instant};

use crate::acpi::PerformanceMode;
use crate::aura::AuraMode;
use crate::config::{AppAutomationRule, AutomationConfig, ThemeId};
use crate::telemetry::PowerSource;
use crate::visual::VisualMode;

#[derive(Debug, Clone)]
pub struct AutoApplyAction {
    pub reason: String,
    pub is_game_enter: bool,
    pub is_game_exit: bool,
    pub mode: PerformanceMode,
    pub fan_preset: Option<String>,
    pub refresh_rate_hz: Option<u32>,
    pub light_brightness: Option<u8>,
    pub light_mode: Option<AuraMode>,
    pub light_color_hex: Option<String>,
    pub visual_mode: Option<VisualMode>,
    pub theme: Option<ThemeId>,
}

#[derive(Debug)]
pub struct AutomationEngine {
    last_on_ac: Option<bool>,
    active_app_rule: Option<String>,
    pending_app_rule: Option<(String, Instant)>,
    app_exit_since: Option<Instant>,
    manual_override: bool,
}

impl Default for AutomationEngine {
    fn default() -> Self {
        Self::new()
    }
}

impl AutomationEngine {
    pub fn new() -> Self {
        Self {
            last_on_ac: None,
            active_app_rule: None,
            pending_app_rule: None,
            app_exit_since: None,
            manual_override: false,
        }
    }

    pub fn mark_manual_override(&mut self) {
        self.manual_override = true;
    }

    pub fn clear_manual_override(&mut self) {
        self.manual_override = false;
        self.last_on_ac = None;
    }

    pub fn is_manual_override(&self) -> bool {
        self.manual_override
    }

    pub fn active_rule_name(&self) -> Option<String> {
        self.active_app_rule.clone()
    }

    /// Evaluates current power source and foreground process once per second.
    /// - Per-game rules trigger after 2s debounce while that game is in the foreground,
    ///   and cleanly emit `is_game_exit = true` 3s after leaving so pre-game colour/fans/mode restore!
    /// - AC <-> Battery switching ONLY runs when `cfg.auto_switch_on_power` is explicitly `true`.
    pub fn evaluate(
        &mut self,
        cfg: &AutomationConfig,
        power_source: PowerSource,
        foreground_proc: Option<&str>,
    ) -> Option<AutoApplyAction> {
        if !cfg.enabled || cfg.paused {
            return None;
        }

        let on_ac = power_source != PowerSource::Battery;
        let now = Instant::now();
        let enter_debounce = Duration::from_secs(2);
        let exit_debounce = Duration::from_secs(3);

        // 1. Check matching per-game / per-app rule
        let matched: Option<&AppAutomationRule> = foreground_proc.and_then(|proc_name| {
            let norm = proc_name.trim().to_ascii_lowercase();
            cfg.app_rules.iter().find(|r| {
                let target = r.process_name.trim().to_ascii_lowercase();
                !target.is_empty()
                    && (norm == target || norm == format!("{target}.exe") || format!("{norm}.exe") == target)
            })
        });

        if let Some(rule) = matched {
            self.app_exit_since = None;
            let rule_key = rule.process_name.clone();
            if self.active_app_rule.as_deref() != Some(rule_key.as_str()) {
                match &self.pending_app_rule {
                    Some((k, since)) if k == &rule_key && now.duration_since(*since) >= enter_debounce => {
                        self.active_app_rule = Some(rule_key.clone());
                        self.pending_app_rule = None;
                        self.manual_override = false;
                        self.last_on_ac = Some(on_ac);
                        let label = rule
                            .display_name
                            .as_deref()
                            .filter(|s| !s.trim().is_empty())
                            .unwrap_or(&rule_key);
                        return Some(AutoApplyAction {
                            reason: format!("Game Profile: {label}"),
                            is_game_enter: true,
                            is_game_exit: false,
                            mode: rule.mode,
                            fan_preset: rule.fan_preset.clone(),
                            refresh_rate_hz: rule.refresh_rate_hz,
                            light_brightness: rule.keyboard_brightness,
                            light_mode: rule.light_mode,
                            light_color_hex: rule.light_color_hex.clone(),
                            visual_mode: rule.visual_mode,
                            theme: rule.theme.clone(),
                        });
                    }
                    Some((k, _)) if k == &rule_key => return None,
                    _ => {
                        self.pending_app_rule = Some((rule_key, now));
                        return None;
                    }
                }
            }
            return None;
        }

        self.pending_app_rule = None;

        // 2. If a game profile was active and foreground left it for >= 3s, restore pre-game state!
        if let Some(prev_rule) = self.active_app_rule.clone() {
            match self.app_exit_since {
                Some(since) if now.duration_since(since) >= exit_debounce => {
                    self.active_app_rule = None;
                    self.app_exit_since = None;
                    self.manual_override = false;
                    self.last_on_ac = Some(on_ac);
                    let target = if on_ac { &cfg.ac_profile } else { &cfg.battery_profile };
                    return Some(AutoApplyAction {
                        reason: format!("Exited {prev_rule} — Restored Settings"),
                        is_game_enter: false,
                        is_game_exit: true,
                        mode: target.mode,
                        fan_preset: None,
                        refresh_rate_hz: if cfg.auto_switch_on_power {
                            Some(target.refresh_rate_hz)
                        } else {
                            None
                        },
                        light_brightness: if cfg.auto_switch_on_power {
                            Some(target.light_brightness)
                        } else {
                            None
                        },
                        light_mode: None,
                        light_color_hex: None,
                        visual_mode: None,
                        theme: None,
                    });
                }
                None => {
                    self.app_exit_since = Some(now);
                    return None;
                }
                _ => return None,
            }
        }

        // 3. AC <-> Battery transition: ONLY when user explicitly opts in (`auto_switch_on_power`)!
        if !cfg.auto_switch_on_power {
            self.last_on_ac = Some(on_ac);
            return None;
        }

        if self.last_on_ac != Some(on_ac) {
            let first_init = self.last_on_ac.is_none();
            self.last_on_ac = Some(on_ac);
            if first_init {
                // Never overwrite user's active settings on initial startup tick
                return None;
            }
            self.manual_override = false;
            let target = if on_ac { &cfg.ac_profile } else { &cfg.battery_profile };
            return Some(AutoApplyAction {
                reason: if on_ac {
                    "AC Power Connected".to_string()
                } else {
                    "Running on Battery".to_string()
                },
                is_game_enter: false,
                is_game_exit: false,
                mode: target.mode,
                fan_preset: None,
                refresh_rate_hz: Some(target.refresh_rate_hz),
                light_brightness: Some(target.light_brightness),
                light_mode: None,
                light_color_hex: None,
                visual_mode: None,
                theme: None,
            });
        }

        None
    }
}
