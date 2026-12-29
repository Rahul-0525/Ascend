import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Check, Database, FolderOpen, Loader2, Search, Trash2, Upload, X } from "lucide-react";
import { api, mediaUrl, proxyImageUrl } from "../api";
import type { Game, GameStatus, MetadataSearchResult } from "../types";

interface AddEditGameModalProps {
  game?: Game | null;
  autoOpenMetadata?: boolean;
  onSaved: (saved: Game) => void;
  onClose: () => void;
}

const STATUSES: GameStatus[] = [
  "Playing",
  "Completed",
  "100%",
  "On Hold",
  "Dropped",
  "Backlog",
];

function MetaCoverThumb({
  src,
  alt,
  width = 48,
  height = 66,
}: {
  src?: string;
  alt: string;
  width?: number;
  height?: number;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        style={{
          width,
          height,
          borderRadius: 4,
          background: "linear-gradient(155deg, #17171d 0%, #0b0b0f 100%)",
          border: "1px solid rgba(255,255,255,0.08)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <svg width={Math.round(width * 0.44)} height={Math.round(width * 0.44)} viewBox="0 0 80 80" fill="none">
          <path
            d="M40 12L66 60H50L40 41L30 60H14L40 12Z"
            stroke="rgba(255,255,255,0.34)"
            strokeWidth="4"
            strokeLinejoin="round"
          />
          <path d="M40 31L49 49H31L40 31Z" fill="rgba(255,255,255,0.22)" />
        </svg>
      </div>
    );
  }

  return (
    <img
      src={proxyImageUrl(src)}
      alt={alt}
      onError={() => setFailed(true)}
      style={{
        width,
        height,
        borderRadius: 4,
        objectFit: "cover",
        background: "#141418",
        flexShrink: 0,
      }}
    />
  );
}

export function AddEditGameModal({
  game,
  autoOpenMetadata = false,
  onSaved,
  onClose,
}: AddEditGameModalProps) {
  const isEdit = Boolean(game);
  const [activeMode, setActiveMode] = useState<"details" | "igdb">(
    autoOpenMetadata ? "igdb" : "details"
  );

  const [title, setTitle] = useState(game?.title || "");
  const [isInstalled, setIsInstalled] = useState(game ? game.is_installed : true);
  const [exePath, setExePath] = useState(game?.executable_path || "");
  const [trackExePath, setTrackExePath] = useState(game?.track_executable_path || "");
  const [launchArgs, setLaunchArgs] = useState(game?.launch_args || "");
  const [processName, setProcessName] = useState(game?.process_name || "");
  const [platform, setPlatform] = useState(game?.platform || "PC");
  const [status, setStatus] = useState<string>(game?.status || "Playing");
  const [rating, setRating] = useState<string>(game?.rating != null ? String(game.rating) : "");
  const [releaseYear, setReleaseYear] = useState<string>(
    game?.release_year != null ? String(game.release_year) : ""
  );
  const [developer, setDeveloper] = useState(game?.developer || "");
  const [publisher, setPublisher] = useState(game?.publisher || "");
  const [genresText, setGenresText] = useState((game?.genres || []).join(", "));
  const [tagsText, setTagsText] = useState((game?.tags || []).join(", "));
  const [summary, setSummary] = useState(game?.summary || "");
  const [notes, setNotes] = useState(game?.notes || "");
  const [completedMonth, setCompletedMonth] = useState(() => {
    if (game?.completed_at) {
      const d = new Date(game.completed_at * 1000);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    }
    return "";
  });
  const [screenshots, setScreenshots] = useState<string[]>(game?.screenshots || []);
  const [uploadingShots, setUploadingShots] = useState(false);
  const [loadingPath, setLoadingPath] = useState<string>(game?.loading_path || "");
  const [uploadingLoadingImg, setUploadingLoadingImg] = useState(false);
  const [hoursInput, setHoursInput] = useState(
    game ? String(Math.floor((game.playtime_seconds || 0) / 3600)) : "0"
  );
  const [minsInput, setMinsInput] = useState(
    game ? String(Math.floor(((game.playtime_seconds || 0) % 3600) / 60)) : "0"
  );

  const [metaQuery, setMetaQuery] = useState(game?.title || "");
  const [metaLoading, setMetaLoading] = useState(false);
  const [metaResults, setMetaResults] = useState<MetadataSearchResult[]>([]);
  const [hasIgdb, setHasIgdb] = useState(false);
  const [igdbError, setIgdbError] = useState("");
  const [selectedMeta, setSelectedMeta] = useState<MetadataSearchResult | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const searchMeta = async (qOverride?: string) => {
    const q = (qOverride ?? metaQuery).trim() || title.trim();
    if (!q) return;
    setMetaLoading(true);
    setIgdbError("");
    setError("");
    try {
      const res = await api.searchMetadata(q);
      setHasIgdb(res.has_igdb);
      setMetaResults(res.results);
      if (res.igdb_error) setIgdbError(res.igdb_error);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Database lookup failed");
    } finally {
      setMetaLoading(false);
    }
  };

  useEffect(() => {
    if (autoOpenMetadata && game?.title) {
      searchMeta(game.title);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpenMetadata]);

  const applyMetaCandidate = async (item: MetadataSearchResult) => {
    let enriched = item;
    if (item.source === "steam" && item.steam_appid) {
      try {
        enriched = await api.getSteamDetails(item.steam_appid);
      } catch {
        // fallback
      }
    }
    setSelectedMeta(enriched);
    if (enriched.title) setTitle(enriched.title);
    if (enriched.summary) setSummary(enriched.summary);
    if (enriched.release_year) setReleaseYear(String(enriched.release_year));
    if (enriched.developer) setDeveloper(enriched.developer);
    if (enriched.publisher) setPublisher(enriched.publisher);
    if (enriched.genres?.length) setGenresText(enriched.genres.join(", "));
  };

  const handleBrowseExe = async () => {
    try {
      const res = await api.pickExecutable();
      if (res.path) {
        setExePath(res.path);
        setIsInstalled(true);
        if (!title.trim()) {
          const base = res.path.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, "") || "";
          setTitle(base);
          setMetaQuery(base);
        }
      }
    } catch {
      // ignore
    }
  };

  const handleBrowseTrackExe = async () => {
    try {
      const res = await api.pickExecutable();
      if (res.path) {
        setTrackExePath(res.path);
      }
    } catch {
      // ignore
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!title.trim()) {
      setError("Please enter a game title");
      setActiveMode("details");
      return;
    }

    setSaving(true);
    setError("");

    try {
      const playtimeSeconds =
        Math.max(0, Number(hoursInput) || 0) * 3600 + Math.max(0, Number(minsInput) || 0) * 60;

      let completedEraPayload: string | undefined = undefined;
      let completedAtPayload: number | undefined = undefined;
      if (completedMonth.trim()) {
        const [yrStr, moStr] = completedMonth.trim().split("-");
        const yr = Number(yrStr);
        const mo = Number(moStr);
        if (yr >= 1970 && mo >= 1 && mo <= 12) {
          const dt = new Date(yr, mo - 1, 15, 12, 0, 0);
          completedEraPayload = dt.toLocaleDateString(undefined, { month: "long", year: "numeric" });
          completedAtPayload = Math.floor(dt.getTime() / 1000);
        }
      }

      const payload: Partial<Game> = {
        title: title.trim(),
        is_installed: isInstalled,
        executable_path: exePath.trim(),
        track_executable_path: trackExePath.trim(),
        launch_args: launchArgs.trim(),
        process_name: processName.trim(),
        platform: platform.trim() || "PC",
        status,
        rating: rating.trim() ? Math.min(10, Math.max(0, Number(rating))) : null,
        release_year: releaseYear.trim() ? Number(releaseYear) : null,
        developer: developer.trim(),
        publisher: publisher.trim(),
        genres: genresText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        tags: tagsText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        summary: summary.trim(),
        notes: notes.trim(),
        ...(completedEraPayload !== undefined ? { completed_era: completedEraPayload } : {}),
        ...(completedAtPayload !== undefined ? { completed_at: completedAtPayload } : {}),
        loading_path: loadingPath,
        screenshots,
        playtime_seconds: playtimeSeconds,
      };

      let saved = isEdit && game ? await api.updateGame(game.id, payload) : await api.createGame(payload);

      if (selectedMeta) {
        saved = await api.importMetadata({
          game_id: saved.id,
          title: saved.title,
          summary: selectedMeta.summary || saved.summary,
          release_year: selectedMeta.release_year || saved.release_year,
          release_date: selectedMeta.release_date,
          igdb_id: selectedMeta.igdb_id,
          igdb_rating: selectedMeta.igdb_rating,
          developer: selectedMeta.developer || saved.developer,
          publisher: selectedMeta.publisher || saved.publisher,
          genres: selectedMeta.genres?.length ? selectedMeta.genres : saved.genres,
          themes: selectedMeta.themes,
          cover_url: selectedMeta.cover_url,
          hero_url: selectedMeta.hero_url,
          logo_url: selectedMeta.logo_url,
          screenshots: selectedMeta.screenshots,
        });
      }

      onSaved(saved);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save game");
    } finally {
      setSaving(false);
    }
  };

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
          maxWidth: 920,
          maxHeight: "90vh",
          borderRadius: 10,
          padding: 24,
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 14, paddingBottom: 14, borderBottom: "1px solid var(--border)" }}>
          <div>
            <div style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.08em" }}>
              {isEdit ? "Edit Entry" : "New Entry"}
            </div>
            <h2 className="font-display" style={{ margin: "2px 0 0", fontSize: 20, fontWeight: 600 }}>
              {title.trim() || (isEdit ? game?.title : "Add Game")}
            </h2>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ display: "flex", gap: 4 }}>
              <button
                type="button"
                onClick={() => setActiveMode("details")}
                className={`pill ${activeMode === "details" ? "pill-active" : ""}`}
                style={{ cursor: "pointer", padding: "6px 13px" }}
              >
                Details
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveMode("igdb");
                  const nextQ = title.trim() || metaQuery.trim();
                  if (nextQ && metaQuery.trim() !== nextQ) {
                    setMetaQuery(nextQ);
                    searchMeta(nextQ);
                  } else if (metaResults.length === 0 && nextQ) {
                    searchMeta(nextQ);
                  }
                }}
                className={`pill ${activeMode === "igdb" ? "pill-active" : ""}`}
                style={{ cursor: "pointer", padding: "6px 13px" }}
              >
                <Database size={12} />
                IGDB Sync
              </button>
            </div>

            <button className="btn-ghost" onClick={onClose} style={{ padding: 7 }}>
              <X size={16} />
            </button>
          </div>
        </div>

        {selectedMeta && (
          <div
            style={{
              borderRadius: 6,
              padding: "9px 12px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              background: "#121216",
              border: "1px solid rgba(255,255,255,0.28)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
              <MetaCoverThumb
                src={selectedMeta.cover_url || selectedMeta.hero_url}
                alt={selectedMeta.title}
                width={30}
                height={40}
              />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                  Synced: {selectedMeta.title} ({selectedMeta.source.toUpperCase()})
                </div>
                <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>
                  Metadata & high-res artwork will download on save.
                </div>
              </div>
            </div>
            <button type="button" className="btn-ghost" onClick={() => setSelectedMeta(null)} style={{ padding: "4px 10px", fontSize: 11.5 }}>
              Clear
            </button>
          </div>
        )}

        <div style={{ flex: 1, overflowY: "auto", paddingRight: 4 }}>
          {activeMode === "igdb" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  className="input-field"
                  value={metaQuery}
                  onChange={(e) => setMetaQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      searchMeta();
                    }
                  }}
                  placeholder="Search IGDB, Steam, GOG & Wikipedia..."
                />
                <button type="button" className="btn-primary" onClick={() => searchMeta()} disabled={metaLoading}>
                  {metaLoading ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
                  Search
                </button>
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, color: "var(--text-muted)" }}>
                <span>
                  {hasIgdb
                    ? "IGDB v4 + Steam + GOG + Wikipedia"
                    : "Steam + GOG + Wikipedia (Add Twitch Client ID/Secret in Settings for IGDB v4)"}
                </span>
                {igdbError && <span style={{ color: "#fbbf24" }}>{igdbError}</span>}
              </div>

              {metaLoading ? (
                <div style={{ padding: 48, textAlign: "center", color: "var(--text-secondary)", fontSize: 13, display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
                  <Loader2 size={20} className="animate-spin" color="#ffffff" />
                  <span>Searching game databases...</span>
                </div>
              ) : metaResults.length === 0 ? (
                <div
                  style={{
                    borderRadius: 8,
                    border: "1px solid var(--border)",
                    padding: 44,
                    textAlign: "center",
                    color: "var(--text-secondary)",
                    fontSize: 13,
                  }}
                >
                  Search any title above to auto-fill description, release year, developer, genres, and artwork.
                </div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 10 }}>
                  {metaResults.map((item, i) => {
                    const active = selectedMeta?.title === item.title && selectedMeta?.source === item.source;
                    const thumb = item.cover_url || item.hero_url;
                    return (
                      <button
                        type="button"
                        key={`${item.source}-${item.igdb_id || item.steam_appid || i}`}
                        onClick={async () => {
                          await applyMetaCandidate(item);
                          setActiveMode("details");
                        }}
                        style={{
                          border: active ? "1px solid #ffffff" : "1px solid rgba(255,255,255,0.09)",
                          background: active ? "#16161b" : "#0c0c0f",
                          borderRadius: 6,
                          padding: 10,
                          display: "flex",
                          gap: 11,
                          alignItems: "center",
                          textAlign: "left",
                          cursor: "pointer",
                          color: "#fff",
                        }}
                      >
                        <MetaCoverThumb src={thumb} alt={item.title} width={48} height={66} />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontWeight: 600, fontSize: 13.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {item.title}
                          </div>
                          <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginTop: 5 }}>
                            <span className="pill" style={{ padding: "2px 6px", fontSize: 10 }}>
                              {item.source.toUpperCase()}
                            </span>
                            {item.release_year && (
                              <span className="pill" style={{ padding: "2px 6px", fontSize: 10 }}>
                                {item.release_year}
                              </span>
                            )}
                            {item.igdb_rating && (
                              <span className="pill" style={{ padding: "2px 6px", fontSize: 10 }}>
                                {item.igdb_rating}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <form id="game-form" onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 14, alignItems: "end" }}>
                <div>
                  <label style={{ fontSize: 11.5, color: "var(--text-secondary)", display: "block", marginBottom: 5 }}>
                    Title *
                  </label>
                  <input
                    className="input-field"
                    value={title}
                    onChange={(e) => {
                      setTitle(e.target.value);
                      if (!metaQuery) setMetaQuery(e.target.value);
                    }}
                    placeholder="e.g. The Last of Us Part II"
                  />
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 10, paddingBottom: 7 }}>
                  <span style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>Installed</span>
                  <button
                    type="button"
                    className="toggle-switch"
                    data-checked={isInstalled}
                    onClick={() => setIsInstalled((v) => !v)}
                  />
                </div>
              </div>

              {isInstalled && (
                <>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8, alignItems: "end" }}>
                    <div>
                      <label style={{ fontSize: 11.5, color: "var(--text-secondary)", display: "block", marginBottom: 5 }}>
                        Executable Path (.exe, .lnk, URI)
                      </label>
                      <input
                        className="input-field"
                        value={exePath}
                        onChange={(e) => setExePath(e.target.value)}
                        placeholder="C:\Games\Game\game.exe"
                      />
                    </div>
                    <button type="button" className="btn-ghost" onClick={handleBrowseExe}>
                      <FolderOpen size={14} />
                      Browse
                    </button>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8, alignItems: "end" }}>
                    <div>
                      <label style={{ fontSize: 11.5, color: "var(--text-secondary)", display: "block", marginBottom: 5 }}>
                        Tracked Executable (Optional — defaults to Launch Path)
                      </label>
                      <input
                        className="input-field"
                        value={trackExePath}
                        onChange={(e) => setTrackExePath(e.target.value)}
                        placeholder={
                          exePath && !exePath.includes("://")
                            ? exePath
                            : "Select actual game .exe to track for Steam / URI shortcuts"
                        }
                      />
                    </div>
                    <button type="button" className="btn-ghost" onClick={handleBrowseTrackExe}>
                      <FolderOpen size={14} />
                      Browse
                    </button>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                    <div>
                      <label style={{ fontSize: 11.5, color: "var(--text-secondary)", display: "block", marginBottom: 5 }}>
                        Launch Arguments
                      </label>
                      <input className="input-field" value={launchArgs} onChange={(e) => setLaunchArgs(e.target.value)} />
                    </div>
                    <div>
                      <label style={{ fontSize: 11.5, color: "var(--text-secondary)", display: "block", marginBottom: 5 }}>
                        Process Name Override
                      </label>
                      <input className="input-field" value={processName} onChange={(e) => setProcessName(e.target.value)} placeholder="Optional" />
                    </div>
                  </div>
                </>
              )}

              <div>
                <label style={{ fontSize: 11.5, color: "var(--text-secondary)", display: "block", marginBottom: 6 }}>
                  Status
                </label>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {STATUSES.map((s) => (
                    <button
                      type="button"
                      key={s}
                      onClick={() => setStatus(s)}
                      className={`pill ${status === s ? "pill-active" : ""}`}
                      style={{ cursor: "pointer", padding: "5px 12px" }}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              {(status === "Completed" || status === "100%" || !isInstalled) && (
                <div>
                  <label style={{ fontSize: 11.5, color: "var(--text-secondary)", display: "block", marginBottom: 5 }}>
                    Completed Month &amp; Year (Optional — for historical Archive/Chronicle)
                  </label>
                  <input
                    className="input-field"
                    type="month"
                    value={completedMonth}
                    onChange={(e) => setCompletedMonth(e.target.value)}
                    style={{ maxWidth: 220 }}
                  />
                </div>
              )}

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 10 }}>
                <div>
                  <label style={{ fontSize: 11.5, color: "var(--text-secondary)", display: "block", marginBottom: 5 }}>Platform</label>
                  <input className="input-field" value={platform} onChange={(e) => setPlatform(e.target.value)} />
                </div>
                <div>
                  <label style={{ fontSize: 11.5, color: "var(--text-secondary)", display: "block", marginBottom: 5 }}>Rating (0–10)</label>
                  <input className="input-field" type="number" step="0.5" min="0" max="10" value={rating} onChange={(e) => setRating(e.target.value)} />
                </div>
                <div>
                  <label style={{ fontSize: 11.5, color: "var(--text-secondary)", display: "block", marginBottom: 5 }}>Hours Played</label>
                  <input className="input-field" type="number" min="0" value={hoursInput} onChange={(e) => setHoursInput(e.target.value)} />
                </div>
                <div>
                  <label style={{ fontSize: 11.5, color: "var(--text-secondary)", display: "block", marginBottom: 5 }}>Minutes</label>
                  <input className="input-field" type="number" min="0" max="59" value={minsInput} onChange={(e) => setMinsInput(e.target.value)} />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
                <div>
                  <label style={{ fontSize: 11.5, color: "var(--text-secondary)", display: "block", marginBottom: 5 }}>Release Year</label>
                  <input className="input-field" type="number" value={releaseYear} onChange={(e) => setReleaseYear(e.target.value)} />
                </div>
                <div>
                  <label style={{ fontSize: 11.5, color: "var(--text-secondary)", display: "block", marginBottom: 5 }}>Developer</label>
                  <input className="input-field" value={developer} onChange={(e) => setDeveloper(e.target.value)} />
                </div>
                <div>
                  <label style={{ fontSize: 11.5, color: "var(--text-secondary)", display: "block", marginBottom: 5 }}>Publisher</label>
                  <input className="input-field" value={publisher} onChange={(e) => setPublisher(e.target.value)} />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label style={{ fontSize: 11.5, color: "var(--text-secondary)", display: "block", marginBottom: 5 }}>Genres</label>
                  <input className="input-field" value={genresText} onChange={(e) => setGenresText(e.target.value)} />
                </div>
                <div>
                  <label style={{ fontSize: 11.5, color: "var(--text-secondary)", display: "block", marginBottom: 5 }}>Tags</label>
                  <input className="input-field" value={tagsText} onChange={(e) => setTagsText(e.target.value)} />
                </div>
              </div>

              <div>
                <label style={{ fontSize: 11.5, color: "var(--text-secondary)", display: "block", marginBottom: 5 }}>Description</label>
                <textarea className="input-field" rows={2} value={summary} onChange={(e) => setSummary(e.target.value)} />
              </div>

              <div>
                <label style={{ fontSize: 11.5, color: "var(--text-secondary)", display: "block", marginBottom: 5 }}>Personal Notes</label>
                <textarea className="input-field" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>

              {/* Optional Loading Image */}
              <div style={{ paddingTop: 10, borderTop: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: "#fafafa" }}>
                      Loading Image (Optional)
                    </div>
                    <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                      Shown fullscreen while the game launches. Falls back to the Hero Image if unset.
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <label className="btn-ghost" style={{ cursor: uploadingLoadingImg ? "wait" : "pointer", padding: "5px 10px", fontSize: 12 }}>
                      <Upload size={12} />
                      {uploadingLoadingImg ? "Uploading..." : loadingPath ? "Replace Image" : "Upload Image"}
                      <input
                        type="file"
                        accept="image/*"
                        style={{ display: "none" }}
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          setUploadingLoadingImg(true);
                          try {
                            const res = await api.uploadImage(f, "loading", game?.id);
                            if (res.path) setLoadingPath(res.path);
                          } finally {
                            setUploadingLoadingImg(false);
                            e.target.value = "";
                          }
                        }}
                      />
                    </label>
                    {loadingPath && (
                      <button
                        type="button"
                        className="btn-ghost"
                        onClick={() => setLoadingPath("")}
                        style={{ padding: "5px 10px", fontSize: 12, color: "#fca5a5" }}
                      >
                        Use Hero Image
                      </button>
                    )}
                  </div>
                </div>

                {(loadingPath || game?.hero_path) && (
                  <div
                    style={{
                      position: "relative",
                      width: 240,
                      aspectRatio: "16 / 9",
                      borderRadius: 6,
                      overflow: "hidden",
                      border: "1px solid rgba(255,255,255,0.1)",
                      background: "#111115",
                    }}
                  >
                    <img
                      src={mediaUrl(loadingPath || game?.hero_path || "")}
                      alt="Loading preview"
                      style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                    />
                    <div
                      style={{
                        position: "absolute",
                        left: 6,
                        bottom: 6,
                        padding: "2px 7px",
                        borderRadius: 4,
                        background: "rgba(9, 9, 11, 0.82)",
                        border: "1px solid rgba(255,255,255,0.12)",
                        fontSize: 10,
                        color: "#e4e4e7",
                      }}
                    >
                      {loadingPath ? "Custom Loading Art" : "Using Hero Image"}
                    </div>
                  </div>
                )}
              </div>

              {/* Comprehensive Screenshots Manager */}
              <div style={{ paddingTop: 10, borderTop: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: "#fafafa" }}>
                      Screenshots ({screenshots.length})
                    </div>
                    <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                      Choose which screenshots to keep, reorder them, or upload your own.
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <label className="btn-ghost" style={{ cursor: uploadingShots ? "wait" : "pointer", padding: "5px 10px", fontSize: 12 }}>
                      <Upload size={12} />
                      {uploadingShots ? "Uploading..." : "Upload Images"}
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        style={{ display: "none" }}
                        onChange={async (e) => {
                          const files = Array.from(e.target.files || []);
                          if (files.length === 0) return;
                          setUploadingShots(true);
                          try {
                            const added: string[] = [];
                            for (const f of files) {
                              const res = await api.uploadImage(f, "screenshot");
                              if (res.path) added.push(res.path);
                            }
                            if (added.length > 0) {
                              setScreenshots((prev) => [...prev, ...added]);
                            }
                          } finally {
                            setUploadingShots(false);
                            e.target.value = "";
                          }
                        }}
                      />
                    </label>
                    {screenshots.length > 0 && (
                      <button
                        type="button"
                        className="btn-ghost"
                        onClick={() => setScreenshots([])}
                        style={{ padding: "5px 10px", fontSize: 12, color: "#fca5a5" }}
                      >
                        Clear All
                      </button>
                    )}
                  </div>
                </div>

                {screenshots.length === 0 ? (
                  <div style={{ fontSize: 12, color: "var(--text-muted)", padding: "12px 14px", borderRadius: 6, border: "1px dashed rgba(255,255,255,0.12)" }}>
                    No screenshots attached. Upload images above or sync from the Game Databases tab.
                  </div>
                ) : (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(148px, 1fr))", gap: 10 }}>
                    {screenshots.map((shot, idx) => (
                      <div
                        key={`${shot}-${idx}`}
                        style={{
                          position: "relative",
                          borderRadius: 6,
                          overflow: "hidden",
                          border: "1px solid rgba(255,255,255,0.1)",
                          background: "#111115",
                        }}
                      >
                        <img
                          src={mediaUrl(shot)}
                          alt={`Screenshot ${idx + 1}`}
                          style={{ width: "100%", aspectRatio: "16 / 9", objectFit: "cover", display: "block" }}
                        />
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            padding: "4px 6px",
                            background: "rgba(9, 9, 11, 0.88)",
                            borderTop: "1px solid rgba(255,255,255,0.06)",
                          }}
                        >
                          <span style={{ fontSize: 10.5, color: "#a1a1aa", fontVariantNumeric: "tabular-nums" }}>
                            #{idx + 1}
                          </span>
                          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => {
                                setScreenshots((prev) => {
                                  const next = [...prev];
                                  [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                                  return next;
                                });
                              }}
                              title="Move left"
                              style={{
                                background: "transparent",
                                border: "none",
                                color: idx === 0 ? "#3f3f46" : "#d4d4d8",
                                cursor: idx === 0 ? "default" : "pointer",
                                padding: 2,
                                display: "flex",
                              }}
                            >
                              <ArrowLeft size={12} />
                            </button>
                            <button
                              type="button"
                              disabled={idx === screenshots.length - 1}
                              onClick={() => {
                                setScreenshots((prev) => {
                                  const next = [...prev];
                                  [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
                                  return next;
                                });
                              }}
                              title="Move right"
                              style={{
                                background: "transparent",
                                border: "none",
                                color: idx === screenshots.length - 1 ? "#3f3f46" : "#d4d4d8",
                                cursor: idx === screenshots.length - 1 ? "default" : "pointer",
                                padding: 2,
                                display: "flex",
                              }}
                            >
                              <ArrowRight size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setScreenshots((prev) => prev.filter((_, i) => i !== idx))}
                              title="Remove screenshot"
                              style={{
                                background: "transparent",
                                border: "none",
                                color: "#fca5a5",
                                cursor: "pointer",
                                padding: 2,
                                display: "flex",
                              }}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </form>
          )}
        </div>

        {error && (
          <div style={{ fontSize: 12.5, color: "#fca5a5", background: "#1c1012", border: "1px solid #7f1d1d", padding: "8px 12px", borderRadius: 6 }}>
            {error}
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, paddingTop: 12, borderTop: "1px solid var(--border)" }}>
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary" disabled={saving} onClick={() => handleSubmit()}>
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
            {saving ? "Saving..." : isEdit ? "Save Changes" : "Add Game"}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
