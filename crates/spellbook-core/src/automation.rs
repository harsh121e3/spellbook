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
    /// - Per-game rules trigger after 2s debounce while that game is in the foreground.
    /// - While `active_game_still_running` is true (e.g. user Alt-Tabs to Spellbook or Discord),
    ///   the active game profile stays locked without thrashing fans/GameVisual/Turbo!
    /// - Once the game process actually exits (`active_game_still_running == false`) for >= 3s,
    ///   cleanly emits `is_game_exit = true` so pre-game colour/fans/mode restore!
    /// - AC <-> Battery switching ONLY runs when `cfg.auto_switch_on_power` is explicitly `true`.
    pub fn evaluate(
        &mut self,
        cfg: &AutomationConfig,
        power_source: PowerSource,
        foreground_proc: Option<&str>,
        active_game_still_running: bool,
    ) -> Option<AutoApplyAction> {
        self.evaluate_at(cfg, power_source, foreground_proc, active_game_still_running, Instant::now())
    }

    pub fn evaluate_with_immersive(
        &mut self,
        cfg: &AutomationConfig,
        power_source: PowerSource,
        foreground_proc: Option<&str>,
        active_game_still_running: bool,
        is_fullscreen_game: bool,
        max_panel_hz: Option<u32>,
        current_mode: PerformanceMode,
    ) -> Option<AutoApplyAction> {
        self.evaluate_full(
            cfg,
            power_source,
            foreground_proc,
            active_game_still_running,
            is_fullscreen_game,
            max_panel_hz,
            current_mode,
            Instant::now(),
        )
    }

    pub fn evaluate_at(
        &mut self,
        cfg: &AutomationConfig,
        power_source: PowerSource,
        foreground_proc: Option<&str>,
        active_game_still_running: bool,
        now: Instant,
    ) -> Option<AutoApplyAction> {
        self.evaluate_full(
            cfg,
            power_source,
            foreground_proc,
            active_game_still_running,
            false,
            None,
            PerformanceMode::Balanced,
            now,
        )
    }

    #[allow(clippy::too_many_arguments)]
    pub fn evaluate_full(
        &mut self,
        cfg: &AutomationConfig,
        power_source: PowerSource,
        foreground_proc: Option<&str>,
        active_game_still_running: bool,
        is_fullscreen_game: bool,
        max_panel_hz: Option<u32>,
        current_mode: PerformanceMode,
        now: Instant,
    ) -> Option<AutoApplyAction> {
        if !cfg.enabled || cfg.paused {
            return None;
        }

        let on_ac = power_source != PowerSource::Battery;
        let enter_debounce = Duration::from_secs(2);
        let exit_debounce = Duration::from_secs(3);

        let immersive_light = || -> (Option<AuraMode>, Option<u8>) {
            match cfg.immersive_lighting.to_ascii_lowercase().as_str() {
                "off" => (None, Some(0)),
                "dim" => (None, Some(1)),
                "keep" => (None, None),
                _ => (Some(AuraMode::AmbientSync), Some(3)),
            }
        };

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
                        let (imm_mode, imm_bright) = if cfg.immersive_mode {
                            immersive_light()
                        } else {
                            (None, None)
                        };
                        return Some(AutoApplyAction {
                            reason: if cfg.immersive_mode {
                                format!("Immersive Game: {label}")
                            } else {
                                format!("Game Profile: {label}")
                            },
                            is_game_enter: true,
                            is_game_exit: false,
                            mode: rule.mode,
                            fan_preset: rule.fan_preset.clone(),
                            refresh_rate_hz: rule.refresh_rate_hz.or(if cfg.immersive_mode { max_panel_hz } else { None }),
                            light_brightness: rule.keyboard_brightness.or(imm_bright),
                            light_mode: rule.light_mode.or(imm_mode),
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

        // 1b. In-Game Immersive Mode for ANY unconfigured fullscreen game!
        if cfg.immersive_mode && is_fullscreen_game {
            if let Some(proc_name) = foreground_proc.filter(|p| !p.trim().is_empty()) {
                self.app_exit_since = None;
                let rule_key = proc_name.trim().to_string();
                if self.active_app_rule.as_deref() != Some(rule_key.as_str()) {
                    match &self.pending_app_rule {
                        Some((k, since)) if k.eq_ignore_ascii_case(&rule_key) && now.duration_since(*since) >= enter_debounce => {
                            self.active_app_rule = Some(rule_key.clone());
                            self.pending_app_rule = None;
                            self.manual_override = false;
                            self.last_on_ac = Some(on_ac);
                            let (imm_mode, imm_bright) = immersive_light();
                            let pretty = rule_key.trim_end_matches(".exe");
                            return Some(AutoApplyAction {
                                reason: format!("Immersive Mode: {pretty}"),
                                is_game_enter: true,
                                is_game_exit: false,
                                mode: current_mode,
                                fan_preset: None,
                                refresh_rate_hz: max_panel_hz,
                                light_brightness: imm_bright,
                                light_mode: imm_mode,
                                light_color_hex: None,
                                visual_mode: None,
                                theme: None,
                            });
                        }
                        Some((k, _)) if k.eq_ignore_ascii_case(&rule_key) => return None,
                        _ => {
                            self.pending_app_rule = Some((rule_key, now));
                            return None;
                        }
                    }
                }
                return None;
            }
        }

        self.pending_app_rule = None;

        // 2. If a game profile is active:
        //    - If the game executable is still running (Alt-Tab / overlay / checking Spellbook),
        //      keep the game profile active with zero thrashing!
        //    - Only restore pre-game state 3s after the game process has actually exited.
        if let Some(prev_rule) = self.active_app_rule.clone() {
            if active_game_still_running {
                self.app_exit_since = None;
                return None;
            }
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

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_cfg() -> AutomationConfig {
        let mut cfg = AutomationConfig::default();
        cfg.app_rules.push(AppAutomationRule {
            process_name: "nightreign.exe".to_string(),
            display_name: Some("ELDEN RING NIGHTREIGN".to_string()),
            exe_path: None,
            mode: PerformanceMode::Turbo,
            fan_preset: Some("gaming_chill".to_string()),
            refresh_rate_hz: Some(144),
            keyboard_brightness: None,
            light_mode: None,
            light_color_hex: None,
            visual_mode: None,
            theme: None,
        });
        cfg
    }

    #[test]
    fn alt_tab_holds_game_profile_until_process_exits() {
        let cfg = sample_cfg();
        let mut eng = AutomationEngine::new();
        let t0 = Instant::now();

        // First foreground hit starts 2s debounce
        assert!(eng.evaluate_at(&cfg, PowerSource::Barrel, Some("nightreign.exe"), true, t0).is_none());
        let entered = eng
            .evaluate_at(&cfg, PowerSource::Barrel, Some("nightreign.exe"), true, t0 + Duration::from_secs(2))
            .expect("should enter game profile after 2s debounce");
        assert!(entered.is_game_enter);
        assert_eq!(entered.mode, PerformanceMode::Turbo);

        // User Alt-Tabs to Spellbook while nightreign.exe is still running -> must NOT exit!
        assert!(eng
            .evaluate_at(&cfg, PowerSource::Barrel, Some("Spellbook.exe"), true, t0 + Duration::from_secs(10))
            .is_none());
        assert!(eng
            .evaluate_at(&cfg, PowerSource::Barrel, Some("Spellbook.exe"), true, t0 + Duration::from_secs(25))
            .is_none());
        assert_eq!(eng.active_rule_name().as_deref(), Some("nightreign.exe"));

        // Now game actually exits -> starts 3s exit debounce, then cleanly restores
        assert!(eng
            .evaluate_at(&cfg, PowerSource::Barrel, Some("explorer.exe"), false, t0 + Duration::from_secs(30))
            .is_none());
        let exited = eng
            .evaluate_at(&cfg, PowerSource::Barrel, Some("explorer.exe"), false, t0 + Duration::from_secs(33))
            .expect("should emit game exit once process stopped for 3s");
        assert!(exited.is_game_exit);
        assert!(eng.active_rule_name().is_none());
    }
}
