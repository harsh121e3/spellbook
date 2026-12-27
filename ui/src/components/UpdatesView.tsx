import { useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  HardDrive,
  RefreshCw,
  Search,
  Sparkles,
} from "lucide-react";
import { APP_VERSION, api } from "../api";
import type {
  AppUpdateInfo,
  AsusUpdateItem,
  AsusUpdatesReport,
  HardwareCapabilities,
} from "../types";

interface UpdatesViewProps {
  caps: HardwareCapabilities;
  appUpdate: AppUpdateInfo | null;
  appUpdateChecking: boolean;
  appUpdateInstalling: boolean;
  appUpdateMsg: { ok: boolean; text: string } | null;
  updatesReport: AsusUpdatesReport | null;
  updatesBusy: boolean;
  updatesErr: string | null;
  updatesFilter: "all" | "outdated" | "bios" | "drivers";
  updatesSearch: string;
  downloadingId: string | null;
  onCheckAppUpdate: (silent?: boolean) => Promise<void>;
  onInstallAppUpdate: () => Promise<void>;
  onRunUpdatesCheck: () => Promise<void>;
  onSetUpdatesFilter: (f: "all" | "outdated" | "bios" | "drivers") => void;
  onSetUpdatesSearch: (q: string) => void;
  onSetDownloadingId: (id: string | null) => void;
  onSetUpdatesErr: (err: string | null) => void;
  onSetUpdatesReport: React.Dispatch<React.SetStateAction<AsusUpdatesReport | null>>;
}

/** Lightweight clean renderer for GitHub Markdown release notes inside the app. */
function ReleaseNotesBody({ markdown }: { markdown: string }) {
  const lines = markdown
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const renderInline = (text: string) => {
    const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return parts.map((part, idx) => {
      if (part.startsWith("**") && part.endsWith("**")) {
        return <strong key={idx} style={{ color: "var(--text-primary)" }}>{part.slice(2, -2)}</strong>;
      }
      if (part.startsWith("`") && part.endsWith("`")) {
        return (
          <code
            key={idx}
            style={{
              fontFamily: "monospace",
              fontSize: "0.92em",
              padding: "1px 5px",
              borderRadius: 5,
              background: "var(--bg-card)",
              color: "var(--accent)",
            }}
          >
            {part.slice(1, -1)}
          </code>
        );
      }
      return <span key={idx}>{part}</span>;
    });
  };

  return (
    <div className="upd-notes-body">
      {lines.map((line, i) => {
        if (line.startsWith("### ")) {
          return (
            <div key={i} className="upd-notes-h3">
              {renderInline(line.slice(4))}
            </div>
          );
        }
        if (line.startsWith("## ")) {
          return (
            <div key={i} className="upd-notes-h2">
              {renderInline(line.slice(3))}
            </div>
          );
        }
        if (line.startsWith("> ")) {
          return (
            <div
              key={i}
              className="upd-notes-p"
              style={{
                padding: "6px 10px",
                borderLeft: "2px solid var(--accent)",
                background: "color-mix(in srgb, var(--accent) 8%, transparent)",
                borderRadius: "0 6px 6px 0",
                margin: "4px 0",
              }}
            >
              {renderInline(line.slice(2))}
            </div>
          );
        }
        if (line.startsWith("|") && line.endsWith("|")) {
          const cells = line
            .slice(1, -1)
            .split("|")
            .map((c) => c.trim());
          if (cells.every((c) => /^:?-+:?$/.test(c))) {
            return null;
          }
          return (
            <div key={i} className="upd-notes-li">
              <span className="upd-notes-dot" />
              <span>{renderInline(cells.join(" — "))}</span>
            </div>
          );
        }
        if (line.startsWith("- ") || line.startsWith("* ")) {
          return (
            <div key={i} className="upd-notes-li">
              <span className="upd-notes-dot" />
              <span>{renderInline(line.slice(2))}</span>
            </div>
          );
        }
        return (
          <div key={i} className="upd-notes-p">
            {renderInline(line)}
          </div>
        );
      })}
    </div>
  );
}

export function UpdatesView({
  caps,
  appUpdate,
  appUpdateChecking,
  appUpdateInstalling,
  appUpdateMsg,
  updatesReport,
  updatesBusy,
  updatesErr,
  updatesFilter,
  updatesSearch,
  downloadingId,
  onCheckAppUpdate,
  onInstallAppUpdate,
  onRunUpdatesCheck,
  onSetUpdatesFilter,
  onSetUpdatesSearch,
  onSetDownloadingId,
  onSetUpdatesErr,
  onSetUpdatesReport,
}: UpdatesViewProps) {
  const [notesOpen, setNotesOpen] = useState(true);
  const items = updatesReport?.items ?? [];
  const q = updatesSearch.trim().toLowerCase();

  const filtered = useMemo(() => {
    return items.filter((item) => {
      if (updatesFilter === "outdated" && item.status !== "outdated") return false;
      if (updatesFilter === "bios" && !item.is_bios) return false;
      if (updatesFilter === "drivers" && item.is_bios) return false;
      if (q && !item.title.toLowerCase().includes(q) && !item.category.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, updatesFilter, q]);

  const grouped = useMemo(() => {
    const outdated = filtered.filter((x) => x.status === "outdated");
    const bios = filtered.filter((x) => x.status !== "outdated" && x.is_bios);
    const current = filtered.filter((x) => x.status !== "outdated" && !x.is_bios && x.status === "up_to_date");
    const optional = filtered.filter((x) => x.status !== "outdated" && !x.is_bios && x.status !== "up_to_date");
    return { outdated, bios, current, optional };
  }, [filtered]);

  const handleDownload = async (item: AsusUpdateItem) => {
    onSetDownloadingId(item.id);
    onSetUpdatesErr(null);
    try {
      const savedPath = await api.downloadAsusUpdate(item.download_url);
      onSetUpdatesReport((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((x) => (x.id === item.id ? { ...x, downloaded_path: savedPath } : x)),
            }
          : prev,
      );
    } catch (err) {
      onSetUpdatesErr(String(err));
    } finally {
      onSetDownloadingId(null);
    }
  };

  const renderDriverRow = (item: AsusUpdateItem) => {
    const isDl = downloadingId === item.id;
    const isOutdated = item.status === "outdated";
    const isCurrent = item.status === "up_to_date";

    return (
      <div key={item.id} className={`upd-driver-row ${isOutdated ? "outdated" : ""}`}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
            <span className={`upd-cat-pill ${item.is_bios ? "bios" : ""}`}>{item.category}</span>
            <span style={{ fontWeight: 700, fontSize: 13, color: "var(--text-primary)" }}>{item.title}</span>
            <span
              style={{
                fontSize: 10.5,
                fontWeight: 800,
                color: isOutdated ? "#FBBF24" : isCurrent ? "#2EE59D" : "var(--text-muted)",
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              {isOutdated ? <AlertCircle size={12} /> : isCurrent ? <CheckCircle2 size={12} /> : null}
              {isOutdated ? "Update Ready" : isCurrent ? "Up to Date" : "Optional"}
            </span>
          </div>

          <div className="upd-meta-strip">
            <span>
              Latest: <strong style={{ color: "var(--text-primary)" }}>{item.latest_version}</strong>
            </span>
            {item.installed_version && (
              <span>
                Installed: <strong>{item.installed_version}</strong>
              </span>
            )}
            {item.release_date && <span>{item.release_date}</span>}
            {item.file_size && <span>{item.file_size}</span>}
          </div>
        </div>

        <div style={{ flexShrink: 0 }}>
          {item.downloaded_path ? (
            <button
              type="button"
              className="seg-btn active"
              style={{ padding: "6px 12px", fontSize: 11.5 }}
              onClick={() => void api.openDownloadedUpdate(item.downloaded_path!)}
            >
              Run Installer
            </button>
          ) : (
            <button
              type="button"
              className={`seg-btn ${isOutdated ? "active" : ""}`}
              style={{ padding: "6px 12px", fontSize: 11.5 }}
              disabled={isDl}
              onClick={() => void handleDownload(item)}
            >
              <Download size={12} style={{ verticalAlign: "middle", marginRight: 5 }} />
              {isDl ? "Downloading…" : isOutdated ? "Update" : "Download"}
            </button>
          )}
        </div>
      </div>
    );
  };

  const hasNotes = Boolean(appUpdate?.release_notes && appUpdate.release_notes.trim().length > 0);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Updates &amp; Release Notes</h1>
          <div className="page-subtitle">
            Spellbook desktop updates with in-app changelog, plus official ASUS BIOS &amp; drivers for {updatesReport?.model_short ?? caps.device_model}.
          </div>
        </div>
        <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
          <button type="button" className="seg-btn" onClick={() => void api.openDriversFolder()}>
            <FolderOpen size={13} style={{ verticalAlign: "middle", marginRight: 5 }} />
            Downloads Folder
          </button>
          <button type="button" className="seg-btn active" disabled={updatesBusy} onClick={() => void onRunUpdatesCheck()}>
            <RefreshCw size={13} style={{ verticalAlign: "middle", marginRight: 5 }} />
            {updatesBusy ? "Scanning ASUS…" : "Scan Drivers"}
          </button>
        </div>
      </div>

      {/* SECTION 1: SPELLBOOK APP UPDATER + IN-APP RELEASE NOTES */}
      <div className={`card upd-app-card ${appUpdate?.update_available ? "has-update" : ""}`}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 11, minWidth: 0 }}>
            <div className="upd-app-orb">
              <Sparkles size={17} />
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span style={{ fontSize: 15, fontWeight: 800, fontFamily: "var(--font-display)" }}>
                  {appUpdate?.release_name || "Spellbook Desktop App"}
                </span>
                <span
                  className="status-pill"
                  style={{
                    fontSize: 10.5,
                    color: appUpdate?.update_available ? "#FBBF24" : "#2EE59D",
                    borderColor: appUpdate?.update_available ? "rgba(251,191,36,0.5)" : "rgba(46,229,157,0.4)",
                  }}
                >
                  {appUpdate
                    ? appUpdate.update_available
                      ? `v${appUpdate.current_version} → v${appUpdate.latest_version} Available`
                      : `v${appUpdate.current_version} · Up to Date`
                    : `v${APP_VERSION}`}
                </span>
              </div>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2 }}>
                {appUpdate
                  ? `Official GitHub Release${appUpdate.asset_size_bytes ? ` · ${(appUpdate.asset_size_bytes / (1024 * 1024)).toFixed(2)} MB` : ""}${appUpdate.published_at ? ` · Published ${appUpdate.published_at}` : ""}`
                  : "Checks harsh121e3/spellbook GitHub Releases and updates in 1 click."}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
            {hasNotes && (
              <button
                type="button"
                className={`seg-btn ${notesOpen ? "active" : ""}`}
                style={{ padding: "5px 10px", fontSize: 11.5, display: "inline-flex", alignItems: "center", gap: 5 }}
                onClick={() => setNotesOpen((v) => !v)}
              >
                <FileText size={12} />
                {notesOpen ? "Hide Notes" : "What's New"}
                {notesOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              </button>
            )}
            <button
              type="button"
              className="seg-btn"
              style={{ padding: "5px 10px", fontSize: 11.5, display: "inline-flex", alignItems: "center", gap: 5 }}
              onClick={() =>
                void api.openReleasePage(
                  appUpdate?.release_url ?? "https://github.com/harsh121e3/spellbook/releases/latest",
                )
              }
            >
              <ExternalLink size={11} /> GitHub
            </button>
            <button
              type="button"
              className="seg-btn"
              style={{ padding: "5px 10px", fontSize: 11.5 }}
              disabled={appUpdateChecking || appUpdateInstalling}
              onClick={() => void onCheckAppUpdate(false)}
            >
              <RefreshCw size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
              {appUpdateChecking ? "Checking…" : "Check Update"}
            </button>
            {appUpdate?.update_available && appUpdate.download_url && (
              <button
                type="button"
                className="seg-btn active"
                style={{ padding: "6px 13px", fontSize: 11.5, fontWeight: 800 }}
                disabled={appUpdateInstalling}
                onClick={() => void onInstallAppUpdate()}
              >
                <Download size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                {appUpdateInstalling ? "Updating…" : `Install v${appUpdate.latest_version}`}
              </button>
            )}
          </div>
        </div>

        {appUpdateMsg && (
          <div style={{ marginTop: 8, fontSize: 11.5, fontWeight: 600, color: appUpdateMsg.ok ? "#2EE59D" : "#FF7D75" }}>
            {appUpdateMsg.text}
          </div>
        )}

        {/* IN-APP RENDERED RELEASE NOTES */}
        {hasNotes && notesOpen && (
          <div className="upd-notes-box">
            <div className="upd-notes-header">
              <span>
                <FileText size={12} /> Release Notes — {appUpdate?.release_name || `v${appUpdate?.latest_version}`}
              </span>
              {appUpdate?.published_at && <span>{appUpdate.published_at}</span>}
            </div>
            <ReleaseNotesBody markdown={appUpdate!.release_notes} />
          </div>
        )}
      </div>

      {/* SECTION 2: ASUS HARDWARE OVERVIEW TILES */}
      <div className="upd-summary-grid">
        <div className="card upd-stat-card">
          <div className="upd-stat-icon">
            <Cpu size={16} />
          </div>
          <div>
            <div className="upd-stat-k">BIOS FIRMWARE</div>
            <div className="upd-stat-v" style={{ color: updatesReport?.bios_update_available ? "#FBBF24" : "var(--accent)" }}>
              {updatesReport ? `v${updatesReport.current_bios}` : caps.bios_version}
              {updatesReport?.latest_bios && updatesReport.latest_bios !== updatesReport.current_bios
                ? ` → v${updatesReport.latest_bios}`
                : ""}
            </div>
            <div className="upd-stat-s">
              {!updatesReport
                ? "Click Scan Drivers to check"
                : updatesReport.bios_update_available
                  ? "Newer ASUS BIOS ready"
                  : "Up to date"}
            </div>
          </div>
        </div>

        <div className="card upd-stat-card">
          <div className="upd-stat-icon" style={{ color: (updatesReport?.outdated_count ?? 0) > 0 ? "#FBBF24" : "#2EE59D" }}>
            {(updatesReport?.outdated_count ?? 0) > 0 ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
          </div>
          <div>
            <div className="upd-stat-k">DRIVER UPDATES</div>
            <div className="upd-stat-v" style={{ color: (updatesReport?.outdated_count ?? 0) > 0 ? "#FBBF24" : "#2EE59D" }}>
              {updatesReport ? updatesReport.outdated_count : "—"}
            </div>
            <div className="upd-stat-s">
              {updatesReport
                ? updatesReport.outdated_count > 0
                  ? "Outdated packages found"
                  : "All matched drivers current"
                : "Pending scan"}
            </div>
          </div>
        </div>

        <div className="card upd-stat-card">
          <div className="upd-stat-icon" style={{ color: "var(--accent-2)" }}>
            <HardDrive size={16} />
          </div>
          <div>
            <div className="upd-stat-k">WMI INVENTORY MATCH</div>
            <div className="upd-stat-v" style={{ color: "var(--accent-2)" }}>
              {updatesReport ? `${updatesReport.up_to_date_count} / ${updatesReport.items.length}` : "—"}
            </div>
            <div className="upd-stat-s">Official ASUS catalog for {updatesReport?.model_short ?? caps.device_model}</div>
          </div>
        </div>
      </div>

      {/* SECTION 3: FILTERABLE & CLEARLY GROUPED ASUS BIOS & DRIVERS */}
      <div className="card" style={{ padding: "12px 14px" }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 12 }}>
          <div className="seg-group">
            {(
              [
                { id: "all", label: `All (${items.length})` },
                { id: "outdated", label: `Needs Update (${updatesReport?.outdated_count ?? 0})` },
                { id: "bios", label: "BIOS" },
                { id: "drivers", label: "Drivers" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                className={`seg-btn ${updatesFilter === f.id ? "active" : ""}`}
                onClick={() => onSetUpdatesFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div style={{ position: "relative", width: 240 }}>
            <Search
              size={13}
              style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)", pointerEvents: "none" }}
            />
            <input
              className="text-input"
              style={{ width: "100%", paddingLeft: 30 }}
              placeholder="Search driver or category…"
              value={updatesSearch}
              onChange={(e) => onSetUpdatesSearch(e.target.value)}
            />
          </div>
        </div>

        {updatesErr && (
          <div style={{ marginBottom: 10, padding: "8px 11px", borderRadius: 10, border: "1px solid #C42B1C", color: "#FF7D75", fontSize: 12 }}>
            {updatesErr}
          </div>
        )}

        {updatesBusy && !updatesReport ? (
          <div style={{ textAlign: "center", padding: "32px 16px", color: "var(--text-muted)", fontSize: 12.5 }}>
            Querying official ASUS support catalog &amp; matching local Windows drivers…
          </div>
        ) : filtered.length === 0 ? (
          <div style={{ textAlign: "center", padding: "28px 16px", color: "var(--text-muted)", fontSize: 12.5 }}>
            {updatesReport
              ? updatesFilter === "outdated"
                ? "Everything is up to date — no outdated ASUS drivers found!"
                : "No packages match your search."
              : "Click Scan Drivers above to check official ASUS BIOS & drivers."}
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {grouped.outdated.length > 0 && (
              <div>
                <div className="upd-group-title" style={{ color: "#FBBF24" }}>
                  Updates Available ({grouped.outdated.length})
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                  {grouped.outdated.map(renderDriverRow)}
                </div>
              </div>
            )}

            {grouped.bios.length > 0 && (
              <div>
                <div className="upd-group-title">BIOS Firmware ({grouped.bios.length})</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                  {grouped.bios.map(renderDriverRow)}
                </div>
              </div>
            )}

            {grouped.current.length > 0 && (
              <div>
                <div className="upd-group-title" style={{ color: "#2EE59D" }}>
                  Installed &amp; Up to Date ({grouped.current.length})
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                  {grouped.current.map(renderDriverRow)}
                </div>
              </div>
            )}

            {grouped.optional.length > 0 && (
              <div>
                <div className="upd-group-title">Optional / Not Matched Locally ({grouped.optional.length})</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                  {grouped.optional.map(renderDriverRow)}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
