import { useState } from "react";
import { motion } from "framer-motion";
import { Check, FolderOpen, Loader2, Search, X } from "lucide-react";
import { api } from "../api";
import type { ScanCandidate } from "../types";

interface FolderScanModalProps {
  onImported: () => void;
  onClose: () => void;
}

export function FolderScanModal({ onImported, onClose }: FolderScanModalProps) {
  const [directory, setDirectory] = useState("");
  const [candidates, setCandidates] = useState<ScanCandidate[]>([]);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [autoEnrich, setAutoEnrich] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [importing, setImporting] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [error, setError] = useState("");

  const handleBrowse = async () => {
    const res = await api.pickFolder();
    if (res.path) {
      setDirectory(res.path);
      runScan(res.path);
    }
  };

  const runScan = async (dir = directory) => {
    if (!dir.trim()) return;
    setScanning(true);
    setError("");
    try {
      const res = await api.scanDirectory(dir.trim());
      setCandidates(res.games);
      const sel: Record<string, boolean> = {};
      for (const g of res.games) {
        if (!g.already_added) sel[g.executable_path] = true;
      }
      setSelected(sel);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Scan failed");
    } finally {
      setScanning(false);
    }
  };

  const handleImport = async () => {
    const toImport = candidates.filter((c) => selected[c.executable_path]);
    if (toImport.length === 0) return;

    setImporting(true);
    setError("");
    try {
      for (let i = 0; i < toImport.length; i++) {
        const item = toImport[i];
        setProgressText(`Importing ${i + 1}/${toImport.length}: ${item.title}`);
        const created = await api.createGame({
          title: item.title,
          is_installed: true,
          executable_path: item.executable_path,
          working_dir: item.working_dir,
          status: "Playing",
        });

        if (autoEnrich) {
          try {
            const meta = await api.searchMetadata(item.title);
            const first = meta.results[0];
            if (first) {
              let full = first;
              if (first.source === "steam" && first.steam_appid) {
                full = await api.getSteamDetails(first.steam_appid).catch(() => first);
              }
              await api.importMetadata({
                game_id: created.id,
                title: full.title || created.title,
                summary: full.summary,
                release_year: full.release_year,
                release_date: full.release_date,
                igdb_id: full.igdb_id,
                igdb_rating: full.igdb_rating,
                developer: full.developer,
                publisher: full.publisher,
                genres: full.genres,
                themes: full.themes,
                cover_url: full.cover_url,
                hero_url: full.hero_url,
                logo_url: full.logo_url,
                screenshots: full.screenshots,
              });
            }
          } catch {
            // continue
          }
        }
      }
      onImported();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed");
    } finally {
      setImporting(false);
      setProgressText("");
    }
  };

  const selectedCount = candidates.filter((c) => selected[c.executable_path]).length;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 75,
        background: "rgba(0, 0, 0, 0.85)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
      }}
    >
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 6 }}
        transition={{ duration: 0.18 }}
        onClick={(e) => e.stopPropagation()}
        className="glass-modal"
        style={{
          width: "100%",
          maxWidth: 720,
          maxHeight: "86vh",
          borderRadius: 10,
          padding: 24,
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingBottom: 12, borderBottom: "1px solid var(--border)" }}>
          <div>
            <h2 className="font-display" style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>
              Scan Local Folder
            </h2>
            <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2 }}>
              Detect game executables and enrich metadata automatically.
            </div>
          </div>
          <button className="btn-ghost" onClick={onClose} style={{ padding: 7 }}>
            <X size={16} />
          </button>
        </div>

        <div style={{ display: "flex", gap: 8 }}>
          <input
            className="input-field"
            value={directory}
            onChange={(e) => setDirectory(e.target.value)}
            placeholder="D:\Games"
          />
          <button className="btn-ghost" onClick={handleBrowse}>
            <FolderOpen size={14} />
            Browse
          </button>
          <button className="btn-primary" onClick={() => runScan()} disabled={scanning}>
            {scanning ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
            Scan
          </button>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
            Auto-import metadata & artwork
          </span>
          <button
            type="button"
            className="toggle-switch"
            data-checked={autoEnrich}
            onClick={() => setAutoEnrich((v) => !v)}
          />
        </div>

        {error && (
          <div style={{ padding: "8px 12px", borderRadius: 6, background: "#1c1012", border: "1px solid #7f1d1d", color: "#fca5a5", fontSize: 12.5 }}>
            {error}
          </div>
        )}

        <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 6 }}>
          {candidates.length === 0 ? (
            <div style={{ padding: 40, textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>
              {scanning ? "Scanning..." : "Choose a folder to scan."}
            </div>
          ) : (
            candidates.map((c) => {
              const checked = Boolean(selected[c.executable_path]);
              return (
                <div
                  key={c.executable_path}
                  onClick={() =>
                    setSelected((prev) => ({ ...prev, [c.executable_path]: !checked }))
                  }
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    padding: "10px 12px",
                    borderRadius: 6,
                    background: checked ? "#141418" : "#0b0b0e",
                    border: checked ? "1px solid rgba(255,255,255,0.45)" : "1px solid var(--border)",
                    cursor: "pointer",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 13.5 }}>
                      {c.title}{" "}
                      {c.already_added && (
                        <span style={{ fontSize: 11, color: "#86efac", marginLeft: 6 }}>Added</span>
                      )}
                    </div>
                    <div style={{ fontSize: 11, color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {c.executable_path}
                    </div>
                  </div>
                  <span style={{ fontSize: 12, color: "var(--text-secondary)", flexShrink: 0 }}>
                    {c.size_mb} MB
                  </span>
                </div>
              );
            })
          )}
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 10, borderTop: "1px solid var(--border)" }}>
          <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
            {progressText || `${selectedCount} selected`}
          </span>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button className="btn-primary" onClick={handleImport} disabled={importing || selectedCount === 0}>
              {importing ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
              {importing ? "Importing..." : `Import (${selectedCount})`}
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
