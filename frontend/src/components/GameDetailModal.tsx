import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Award,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Database,
  Edit3,
  Flame,
  Image,
  MoreHorizontal,
  Music,
  Play,
  Plus,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { api, mediaUrl } from "../api";
import { sound } from "../audio/soundEngine";
import type { Game, GameSession, GameStatus } from "../types";
import { formatFullDate, formatPlaytime, formatRelativeDate, hexToRgbString } from "../utils/format";
import { computeSessionAnalytics } from "../utils/sessionAnalytics";

interface GameDetailModalProps {
  game: Game;
  isRunning: boolean;
  fullscreen?: boolean;
  analyticsEnabled?: boolean;
  perGameAudioEnabled?: boolean;
  audioFadeMs?: number;
  onLaunch: (game: Game) => void;
  onEdit: (game: Game) => void;
  onImportMeta: (game: Game) => void;
  onSearchArt: (game: Game, kind: "cover" | "hero" | "loading" | "logo" | "screenshot") => void;
  onSearchAudio: (game: Game) => void;
  onUpdated: (game: Game) => void;
  onDeleted: (gameId: number) => void;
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

export function GameDetailModal({
  game,
  isRunning,
  fullscreen = true,
  analyticsEnabled = true,
  perGameAudioEnabled = true,
  audioFadeMs = 700,
  onLaunch,
  onEdit,
  onImportMeta,
  onSearchArt,
  onSearchAudio,
  onUpdated,
  onDeleted,
  onClose,
}: GameDetailModalProps) {
  const [sessions, setSessions] = useState<GameSession[]>([]);
  const [notes, setNotes] = useState(game.notes || "");
  const [notesState, setNotesState] = useState<"idle" | "saving" | "saved">("idle");
  const [completedEra, setCompletedEra] = useState(game.completed_era || "");
  const [editingSessionId, setEditingSessionId] = useState<number | null>(null);
  const [sessionNoteDraft, setSessionNoteDraft] = useState("");
  const [manualMins, setManualMins] = useState("60");
  const [moreOpen, setMoreOpen] = useState(false);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [ratingHover, setRatingHover] = useState<number | null>(null);
  const [hoveredShotIdx, setHoveredShotIdx] = useState<number | null>(null);
  const [uploadingShot, setUploadingShot] = useState(false);
  const [habitsOpen, setHabitsOpen] = useState(true);
  const [hoveredCellLabel, setHoveredCellLabel] = useState<string | null>(null);

  const notesRef = useRef<HTMLTextAreaElement>(null);
  const saveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setNotes(game.notes || "");
    setCompletedEra(game.completed_era || "");
    setNotesState("idle");
    api.getSessions(game.id).then(setSessions).catch(() => {});
  }, [game.id, game.notes, game.completed_era]);

  // Auto-expand textarea height cleanly
  useEffect(() => {
    const el = notesRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(108, el.scrollHeight)}px`;
  }, [notes]);

  // Close lightbox or dropdown before closing modal on Esc
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (lightboxIdx !== null) {
        if (e.key === "Escape") {
          e.stopPropagation();
          setLightboxIdx(null);
        } else if (e.key === "ArrowRight") {
          setLightboxIdx((i) => (i !== null ? (i + 1) % game.screenshots.length : null));
        } else if (e.key === "ArrowLeft") {
          setLightboxIdx((i) =>
            i !== null ? (i - 1 + game.screenshots.length) % game.screenshots.length : null
          );
        }
      } else if (moreOpen && e.key === "Escape") {
        e.stopPropagation();
        setMoreOpen(false);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [lightboxIdx, moreOpen, game.screenshots.length]);

  const persistNotes = async (text: string) => {
    if (text === (game.notes || "")) return;
    setNotesState("saving");
    try {
      const updated = await api.updateGame(game.id, { notes: text });
      onUpdated(updated);
      setNotesState("saved");
      window.setTimeout(() => setNotesState((s) => (s === "saved" ? "idle" : s)), 1600);
    } catch {
      setNotesState("idle");
    }
  };

  const handleNotesChange = (val: string) => {
    setNotes(val);
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => persistNotes(val), 650);
  };

  const handleStatusChange = async (status: string) => {
    const updated = await api.updateGame(game.id, { status });
    onUpdated(updated);
  };

  const handleRating = async (val: number) => {
    const updated = await api.updateGame(game.id, { rating: val });
    onUpdated(updated);
  };

  const handleLocateExe = async () => {
    const res = await api.pickExecutable();
    if (res.path) {
      const updated = await api.updateGame(game.id, {
        executable_path: res.path,
        is_installed: true,
      });
      onUpdated(updated);
    }
  };

  const handleLogManualSession = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const mins = Math.max(1, Number(manualMins) || 0);
    const updated = await api.addSession(game.id, mins * 60, undefined, "manual");
    onUpdated(updated);
    api.getSessions(game.id).then(setSessions).catch(() => {});
  };

  const handleDeleteSession = async (sessionId: number) => {
    await api.deleteSession(sessionId);
    const refreshed = await api.getGames();
    const g = refreshed.find((x) => x.id === game.id);
    if (g) onUpdated(g);
    setSessions((s) => s.filter((x) => x.id !== sessionId));
  };

  const handleDeleteGame = async () => {
    await api.deleteGame(game.id);
    onDeleted(game.id);
    onClose();
  };

  const handleUploadScreenshots = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setUploadingShot(true);
    try {
      let latestGame = game;
      for (const file of files) {
        const res = await api.uploadImage(file, "screenshot", game.id);
        if (res.game) latestGame = res.game;
      }
      onUpdated(latestGame);
    } finally {
      setUploadingShot(false);
      e.target.value = "";
    }
  };

  const handleRemoveScreenshot = async (idx: number) => {
    const next = game.screenshots.filter((_, i) => i !== idx);
    const updated = await api.updateGame(game.id, { screenshots: next });
    onUpdated(updated);
    if (lightboxIdx !== null) {
      if (next.length === 0) setLightboxIdx(null);
      else if (lightboxIdx >= next.length) setLightboxIdx(next.length - 1);
    }
  };

  const analytics = useMemo(() => computeSessionAnalytics(game, sessions), [game, sessions]);
  const isCompletedBanner = !game.is_installed || game.status === "Completed" || game.status === "100%";

  // Clean inline metadata separated by dots
  const metaParts: string[] = [];
  if (game.release_year) metaParts.push(String(game.release_year));
  if (game.developer) metaParts.push(game.developer);
  if (game.genres.length > 0) metaParts.push(game.genres.slice(0, 3).join(", "));
  if (game.igdb_rating) metaParts.push(`★ ${game.igdb_rating}`);
  if (game.platform && game.platform !== "PC") metaParts.push(game.platform);

  const heroSrc = mediaUrl(game.hero_path || game.cover_path);
  const coverSrc = mediaUrl(game.cover_path);
  const displayRating = ratingHover ?? game.rating ?? 0;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: fullscreen ? 0.34 : 0.22, ease: [0.22, 1, 0.36, 1] }}
      onClick={fullscreen ? undefined : onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 65,
        background: fullscreen ? "#09090b" : "rgba(0, 0, 0, 0.82)",
        backdropFilter: fullscreen ? "none" : "blur(10px)",
        display: "flex",
        alignItems: fullscreen ? "stretch" : "center",
        justifyContent: "center",
        padding: fullscreen ? 0 : "24px 28px",
      }}
    >
      <motion.div
        className="no-scrollbar"
        data-scroll-container="true"
        initial={fullscreen ? { opacity: 0, scale: 0.985, y: 18 } : { opacity: 0, scale: 0.96, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={fullscreen ? { opacity: 0, scale: 0.99, y: 12 } : { opacity: 0, scale: 0.97, y: 10 }}
        transition={{ duration: fullscreen ? 0.38 : 0.24, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => {
          e.stopPropagation();
          if (moreOpen) setMoreOpen(false);
        }}
        style={{
          width: "100%",
          maxWidth: fullscreen ? "100%" : 1060,
          maxHeight: fullscreen ? "100vh" : "91vh",
          height: fullscreen ? "100vh" : "auto",
          borderRadius: fullscreen ? 0 : 16,
          background: "#09090b",
          border: fullscreen ? "none" : "1px solid rgba(255, 255, 255, 0.1)",
          boxShadow: fullscreen ? "none" : "0 40px 110px rgba(0, 0, 0, 0.92)",
          overflowY: "auto",
          overflowX: "hidden",
          position: "relative",
        }}
      >
        {/* Zero-height sticky overlay so Close Button floats cleanly without creating a top gap */}
        <div
          style={{
            position: "sticky",
            top: 0,
            height: 0,
            zIndex: 20,
            display: "flex",
            justifyContent: "flex-end",
            pointerEvents: "none",
          }}
        >
          <button
            onClick={onClose}
            aria-label="Close"
            style={{
              pointerEvents: "auto",
              marginTop: 16,
              marginRight: 16,
              width: 34,
              height: 34,
              borderRadius: "50%",
              border: "1px solid rgba(255,255,255,0.14)",
              background: "rgba(9, 9, 11, 0.65)",
              backdropFilter: "blur(12px)",
              color: "rgba(255,255,255,0.88)",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* 1. Seamless Full-Bleed Hero Banner */}
        <div
          style={{
            position: "relative",
            height: fullscreen ? 400 : 340,
            width: "100%",
            overflow: "hidden",
          }}
        >
          {heroSrc ? (
            <img
              src={heroSrc}
              alt={game.title}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                objectPosition: "center 24%",
                display: "block",
              }}
            />
          ) : (
            <div
              style={{
                width: "100%",
                height: "100%",
                background: "radial-gradient(ellipse at 50% 25%, #18181f 0%, #09090b 78%)",
              }}
            />
          )}

          {/* Smooth multi-stop bottom dissolve into #09090b + side radial vignette */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: `
                linear-gradient(to bottom, rgba(9,9,11,0.18) 0%, rgba(9,9,11,0.72) 64%, #09090b 100%),
                linear-gradient(to right, rgba(9,9,11,0.75) 0%, transparent 22%, transparent 78%, rgba(9,9,11,0.75) 100%)
              `,
            }}
          />
        </div>

        {/* Main Content Container */}
        <div
          style={{
            padding: fullscreen ? "0 52px 56px" : "0 38px 36px",
            maxWidth: fullscreen ? 1160 : "100%",
            margin: "0 auto",
            position: "relative",
            marginTop: -116,
            zIndex: 5,
          }}
        >
          {/* 2. Clean Header & Action Bar */}
          <div style={{ display: "flex", alignItems: "flex-end", gap: 26, flexWrap: "wrap" }}>
            {coverSrc && (
              <img
                src={coverSrc}
                alt={game.title}
                style={{
                  width: 128,
                  height: 192,
                  objectFit: "cover",
                  borderRadius: 10,
                  boxShadow: "0 22px 54px rgba(0, 0, 0, 0.88)",
                  border: "1px solid rgba(255,255,255,0.12)",
                  flexShrink: 0,
                }}
              />
            )}

            <div style={{ flex: 1, minWidth: 260, paddingBottom: 4 }}>
              {game.logo_path ? (
                <img
                  src={mediaUrl(game.logo_path)}
                  alt={game.title}
                  style={{
                    maxHeight: 82,
                    maxWidth: 380,
                    objectFit: "contain",
                    display: "block",
                    marginBottom: 10,
                    filter: "drop-shadow(0 8px 24px rgba(0,0,0,0.7))",
                  }}
                />
              ) : (
                <h1
                  className="font-display"
                  style={{
                    margin: "0 0 8px",
                    fontSize: "clamp(28px, 3.6vw, 40px)",
                    fontWeight: 700,
                    letterSpacing: "-0.025em",
                    lineHeight: 1.08,
                    color: "#ffffff",
                  }}
                >
                  {game.title}
                </h1>
              )}

              {/* Clean dot-separated inline metadata */}
              {metaParts.length > 0 && (
                <div
                  style={{
                    fontSize: 13.5,
                    color: "#a1a1aa",
                    fontWeight: 500,
                    marginBottom: 18,
                    letterSpacing: "0.01em",
                  }}
                >
                  {metaParts.join("  ·  ")}
                </div>
              )}

              {/* Simplified Action Bar */}
              <div style={{ display: "flex", alignItems: "center", gap: 10, position: "relative", flexWrap: "wrap" }}>
                {game.is_installed ? (
                  <button
                    onClick={() => onLaunch(game)}
                    disabled={isRunning}
                    style={{
                      background: "#ffffff",
                      color: "#09090b",
                      border: "none",
                      borderRadius: 999,
                      padding: "10px 26px",
                      fontSize: 14,
                      fontWeight: 700,
                      cursor: isRunning ? "not-allowed" : "pointer",
                      opacity: isRunning ? 0.6 : 1,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 8,
                      boxShadow: "0 8px 28px rgba(255,255,255,0.14)",
                    }}
                  >
                    <Play size={15} fill="currentColor" />
                    {isRunning ? "Running" : "Play"}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled
                    style={{
                      background: "rgba(255, 255, 255, 0.08)",
                      color: "#fafafa",
                      border: "1px solid rgba(255, 255, 255, 0.22)",
                      borderRadius: 999,
                      padding: "10px 24px",
                      fontSize: 13.5,
                      fontWeight: 700,
                      cursor: "default",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <Check size={15} strokeWidth={2.5} />
                    Completed
                  </button>
                )}

                {/* Minimal "..." More Options Dropdown */}
                <div style={{ position: "relative" }} onClick={(e) => e.stopPropagation()}>
                  <button
                    onClick={() => setMoreOpen((v) => !v)}
                    aria-label="More options"
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: "50%",
                      border: "1px solid rgba(255,255,255,0.14)",
                      background: "rgba(255,255,255,0.06)",
                      color: "#ffffff",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <MoreHorizontal size={17} />
                  </button>

                  <AnimatePresence>
                    {moreOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: 6, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 4, scale: 0.96 }}
                        transition={{ duration: 0.14 }}
                        style={{
                          position: "absolute",
                          top: "100%",
                          left: 0,
                          marginTop: 8,
                          minWidth: 196,
                          borderRadius: 12,
                          background: "#131317",
                          border: "1px solid rgba(255,255,255,0.12)",
                          boxShadow: "0 20px 50px rgba(0,0,0,0.85)",
                          padding: 6,
                          zIndex: 30,
                          display: "flex",
                          flexDirection: "column",
                          gap: 2,
                        }}
                      >
                        {[
                          { label: "Edit Details", icon: Edit3, action: () => onEdit(game) },
                          { label: "IGDB Sync", icon: Database, action: () => onImportMeta(game) },
                          { label: "Change Cover Art", icon: Image, action: () => onSearchArt(game, "cover") },
                          { label: "Change Hero Art", icon: Sparkles, action: () => onSearchArt(game, "hero") },
                          { label: "Change Loading Art", icon: Image, action: () => onSearchArt(game, "loading") },
                          { label: "Change Logo", icon: Sparkles, action: () => onSearchArt(game, "logo") },
                          { label: "Ambient Theme", icon: Music, action: () => onSearchAudio(game) },
                        ].map((item) => {
                          const Icon = item.icon;
                          return (
                            <button
                              key={item.label}
                              onClick={() => {
                                setMoreOpen(false);
                                item.action();
                              }}
                              style={{
                                border: "none",
                                background: "transparent",
                                color: "#e4e4e7",
                                borderRadius: 8,
                                padding: "8px 10px",
                                fontSize: 13,
                                fontWeight: 500,
                                textAlign: "left",
                                cursor: "pointer",
                                display: "flex",
                                alignItems: "center",
                                gap: 9,
                              }}
                              onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.08)")}
                              onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                            >
                              <Icon size={14} color="#a1a1aa" />
                              {item.label}
                            </button>
                          );
                        })}

                        <div style={{ height: 1, background: "rgba(255,255,255,0.08)", margin: "4px 6px" }} />

                        <button
                          onClick={() => {
                            setMoreOpen(false);
                            handleDeleteGame();
                          }}
                          style={{
                            border: "none",
                            background: "transparent",
                            color: "#f87171",
                            borderRadius: 8,
                            padding: "8px 10px",
                            fontSize: 13,
                            fontWeight: 500,
                            textAlign: "left",
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            gap: 9,
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(239,68,68,0.12)")}
                          onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                        >
                          <Trash2 size={14} />
                          Remove from Library
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            </div>
          </div>

          {/* Completed Banner (minimal monochrome) */}
          {isCompletedBanner && (
            <div
              style={{
                marginTop: 22,
                padding: "10px 16px",
                borderRadius: 10,
                background: "linear-gradient(90deg, rgba(255, 255, 255, 0.08) 0%, rgba(255, 255, 255, 0.02) 100%)",
                border: "1px solid rgba(255, 255, 255, 0.16)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10, color: "#fafafa", fontSize: 13, fontWeight: 600 }}>
                <Award size={16} color="#ffffff" />
                <span>
                  {game.status === "100%" ? "100% Completed" : "Game Completed"}
                </span>
              </div>
              {(game.playtime_seconds > 0 || game.first_played_at) && (
                <span style={{ fontSize: 12, color: "#a1a1aa" }}>
                  {game.completed_at
                    ? `Completed ${formatFullDate(game.completed_at)}`
                    : analytics.velocityValue}
                </span>
              )}
            </div>
          )}

          {/* 3. Sleek Playtime & Velocity Metric Strip (only shown for tracked/non-zero stats) */}
          {(() => {
            const visibleStats: { label: string; value: string }[] = [];
            if (game.playtime_seconds > 0) {
              visibleStats.push({ label: "Total Playtime", value: formatPlaytime(game.playtime_seconds) });
            }
            if (analytics.longestSessionSeconds > 0) {
              visibleStats.push({ label: "Longest Session", value: formatPlaytime(analytics.longestSessionSeconds) });
            }
            if (analytics.avgSessionSeconds > 0) {
              visibleStats.push({ label: "Avg Session", value: formatPlaytime(analytics.avgSessionSeconds) });
            }
            if ((game.launch_count || 0) > 0) {
              visibleStats.push({ label: "Launches", value: String(game.launch_count) });
            }
            if (game.last_played_at) {
              visibleStats.push({ label: "Last Played", value: formatRelativeDate(game.last_played_at) });
            }
            if (game.playtime_seconds > 0 || game.first_played_at || sessions.length > 0) {
              visibleStats.push({ label: analytics.velocityLabel, value: analytics.velocityValue });
            }
            if (visibleStats.length === 0) return null;
            return (
              <div
                style={{
                  marginTop: isCompletedBanner ? 14 : 28,
                  background: "rgba(255, 255, 255, 0.03)",
                  backdropFilter: "blur(12px)",
                  borderRadius: 12,
                  padding: "16px 24px",
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(125px, 1fr))",
                  gap: 16,
                }}
              >
                {visibleStats.map((stat) => (
                  <div key={stat.label}>
                    <div
                      style={{
                        fontSize: 11,
                        textTransform: "uppercase",
                        letterSpacing: "0.08em",
                        color: "#71717a",
                        fontWeight: 600,
                      }}
                    >
                      {stat.label}
                    </div>
                    <div
                      className="font-display"
                      style={{
                        fontSize: 20,
                        fontWeight: 600,
                        color: "#ffffff",
                        fontVariantNumeric: "tabular-nums",
                        marginTop: 4,
                      }}
                    >
                      {stat.value}
                    </div>
                  </div>
                ))}
              </div>
            );
          })()}

          {/* 4. Two-Column Main Content Grid (65% / 35%) */}
          <div
            style={{
              marginTop: 32,
              display: "grid",
              gridTemplateColumns: "minmax(0, 1.85fr) minmax(0, 1fr)",
              gap: 34,
              alignItems: "start",
            }}
          >
            {/* Left Column (65%): About, Screenshots Carousel, Session History */}
            <div style={{ display: "flex", flexDirection: "column", gap: 26, minWidth: 0 }}>
              {/* About */}
              <div>
                <h3 style={{ margin: "0 0 10px", fontSize: 12, textTransform: "uppercase", letterSpacing: "0.08em", color: "#71717a", fontWeight: 600 }}>
                  About
                </h3>
                <p style={{ margin: 0, color: "#d4d4d8", fontSize: 14.5, lineHeight: 1.74, whiteSpace: "pre-line" }}>
                  {game.summary || "No synopsis available yet. Use IGDB Sync from the menu above to import official game info."}
                </p>
                {(game.developer || game.publisher || game.release_date || game.genres.length > 0 || game.themes.length > 0 || game.platform) && (
                  <div
                    style={{
                      marginTop: 18,
                      paddingTop: 14,
                      borderTop: "1px solid rgba(255, 255, 255, 0.05)",
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
                      gap: "10px 18px",
                      fontSize: 12.5,
                      color: "#71717a",
                    }}
                  >
                    {game.developer && (
                      <div>
                        <span style={{ display: "block", fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.06em", color: "#52525b" }}>Developer</span>
                        <span style={{ color: "#d4d4d8" }}>{game.developer}</span>
                      </div>
                    )}
                    {game.publisher && (
                      <div>
                        <span style={{ display: "block", fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.06em", color: "#52525b" }}>Publisher</span>
                        <span style={{ color: "#d4d4d8" }}>{game.publisher}</span>
                      </div>
                    )}
                    {(game.release_date || game.release_year) && (
                      <div>
                        <span style={{ display: "block", fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.06em", color: "#52525b" }}>Release Date</span>
                        <span style={{ color: "#d4d4d8" }}>{game.release_date || game.release_year}</span>
                      </div>
                    )}
                    {game.genres.length > 0 && (
                      <div>
                        <span style={{ display: "block", fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.06em", color: "#52525b" }}>Genres</span>
                        <span style={{ color: "#d4d4d8" }}>{game.genres.join(", ")}</span>
                      </div>
                    )}
                    {game.themes.length > 0 && (
                      <div>
                        <span style={{ display: "block", fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.06em", color: "#52525b" }}>Themes</span>
                        <span style={{ color: "#d4d4d8" }}>{game.themes.join(", ")}</span>
                      </div>
                    )}
                    {game.platform && (
                      <div>
                        <span style={{ display: "block", fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.06em", color: "#52525b" }}>Platform</span>
                        <span style={{ color: "#d4d4d8" }}>{game.platform}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Media / Screenshots Carousel (Add & Remove) */}
              <div style={{ borderTop: "1px solid rgba(255, 255, 255, 0.055)", paddingTop: 22 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12, gap: 10 }}>
                  <h3 style={{ margin: 0, fontSize: 12, textTransform: "uppercase", letterSpacing: "0.08em", color: "#71717a", fontWeight: 600 }}>
                    Media
                  </h3>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <label
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "4px 10px",
                        borderRadius: 8,
                        background: "rgba(255,255,255,0.06)",
                        border: "1px solid rgba(255,255,255,0.08)",
                        color: "#e4e4e7",
                        fontSize: 11.5,
                        fontWeight: 500,
                        cursor: uploadingShot ? "wait" : "pointer",
                      }}
                    >
                      <Upload size={12} />
                      {uploadingShot ? "Uploading..." : "Add Screenshot"}
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        style={{ display: "none" }}
                        onChange={handleUploadScreenshots}
                      />
                    </label>
                    <button
                      onClick={() => onSearchArt(game, "screenshot")}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "4px 10px",
                        borderRadius: 8,
                        background: "rgba(255,255,255,0.04)",
                        border: "1px solid rgba(255,255,255,0.08)",
                        color: "#a1a1aa",
                        fontSize: 11.5,
                        fontWeight: 500,
                        cursor: "pointer",
                      }}
                    >
                      <Image size={12} />
                      Search
                    </button>
                  </div>
                </div>

                {game.screenshots.length === 0 ? (
                  <div style={{ fontSize: 13, color: "#71717a" }}>
                    No screenshots yet. Upload your own or search online to add them here.
                  </div>
                ) : (
                  <div
                    className="no-scrollbar"
                    style={{
                      display: "flex",
                      gap: 12,
                      overflowX: "auto",
                      paddingBottom: 4,
                    }}
                  >
                    {game.screenshots.map((s, idx) => (
                      <div
                        key={`${s}-${idx}`}
                        onMouseEnter={() => setHoveredShotIdx(idx)}
                        onMouseLeave={() => setHoveredShotIdx((c) => (c === idx ? null : c))}
                        style={{
                          position: "relative",
                          flex: "0 0 240px",
                          aspectRatio: "16 / 9",
                        }}
                      >
                        <button
                          className="screenshot-card"
                          onClick={() => setLightboxIdx(idx)}
                          style={{
                            width: "100%",
                            height: "100%",
                            borderRadius: 10,
                            overflow: "hidden",
                            border: "none",
                            padding: 0,
                            background: "#141418",
                            cursor: "pointer",
                          }}
                        >
                          <img
                            src={mediaUrl(s)}
                            alt={`${game.title} screenshot ${idx + 1}`}
                            style={{
                              width: "100%",
                              height: "100%",
                              objectFit: "cover",
                              display: "block",
                            }}
                          />
                        </button>
                        {hoveredShotIdx === idx && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveScreenshot(idx);
                            }}
                            title="Remove screenshot"
                            aria-label="Remove screenshot"
                            style={{
                              position: "absolute",
                              top: 6,
                              right: 6,
                              width: 24,
                              height: 24,
                              borderRadius: "50%",
                              border: "1px solid rgba(255,255,255,0.2)",
                              background: "rgba(9, 9, 11, 0.82)",
                              color: "#fca5a5",
                              cursor: "pointer",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            <X size={12} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Session History */}
              <div style={{ borderTop: "1px solid rgba(255, 255, 255, 0.055)", paddingTop: 22 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, gap: 12 }}>
                  <h3 style={{ margin: 0, fontSize: 12, textTransform: "uppercase", letterSpacing: "0.08em", color: "#71717a", fontWeight: 600 }}>
                    Session History
                  </h3>
                  <form onSubmit={handleLogManualSession} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <input
                      type="number"
                      min="1"
                      value={manualMins}
                      onChange={(e) => setManualMins(e.target.value)}
                      style={{
                        width: 60,
                        background: "rgba(255,255,255,0.04)",
                        border: "none",
                        borderRadius: 8,
                        color: "#ffffff",
                        padding: "5px 8px",
                        fontSize: 12,
                        textAlign: "center",
                        fontVariantNumeric: "tabular-nums",
                      }}
                    />
                    <span style={{ fontSize: 11.5, color: "#71717a" }}>min</span>
                    <button
                      type="submit"
                      title="Log manual session"
                      style={{
                        border: "none",
                        borderRadius: 8,
                        background: "rgba(255,255,255,0.07)",
                        color: "#e4e4e7",
                        padding: "5px 10px",
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                      }}
                    >
                      <Plus size={12} />
                      Log
                    </button>
                  </form>
                </div>

                {sessions.length === 0 ? (
                  <div style={{ fontSize: 13, color: "#71717a" }}>No play sessions recorded yet.</div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 4, maxHeight: 200, overflowY: "auto" }}>
                    {sessions.map((s) => (
                      <div
                        key={s.id}
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: 6,
                          padding: "8px 12px",
                          borderRadius: 8,
                          background: s.highlight ? "rgba(255,255,255,0.045)" : "rgba(255,255,255,0.02)",
                          border: s.highlight ? "1px solid rgba(255,255,255,0.12)" : "1px solid transparent",
                          fontSize: 12.5,
                          color: "#d4d4d8",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                          <span>
                            {new Date(s.started_at * 1000).toLocaleDateString(undefined, {
                              month: "short",
                              day: "numeric",
                              year: "numeric",
                            })}{" "}
                            <span style={{ color: "#71717a" }}>
                              {new Date(s.started_at * 1000).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                          </span>
                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <span style={{ fontVariantNumeric: "tabular-nums", fontWeight: 600, color: "#ffffff" }}>
                              {formatPlaytime(s.duration_seconds)}
                            </span>
                            <button
                              onClick={async () => {
                                const updated = await api.updateSession(s.id, { highlight: !s.highlight });
                                setSessions((prev) => prev.map((x) => (x.id === s.id ? { ...x, highlight: updated.highlight } : x)));
                              }}
                              title={s.highlight ? "Unpin moment" : "Pin memorable session"}
                              style={{
                                background: "transparent",
                                border: "none",
                                color: s.highlight ? "#fbbf24" : "#52525b",
                                cursor: "pointer",
                                padding: 2,
                                display: "flex",
                              }}
                            >
                              <Star size={13} fill={s.highlight ? "#fbbf24" : "none"} />
                            </button>
                            <button
                              onClick={() => {
                                if (editingSessionId === s.id) {
                                  setEditingSessionId(null);
                                } else {
                                  setEditingSessionId(s.id);
                                  setSessionNoteDraft(s.note || "");
                                }
                              }}
                              title="Add/edit session note"
                              style={{
                                background: "transparent",
                                border: "none",
                                color: s.note ? "#d4d4d8" : "#52525b",
                                cursor: "pointer",
                                padding: 2,
                                display: "flex",
                              }}
                            >
                              <Edit3 size={12} />
                            </button>
                            <button
                              onClick={() => handleDeleteSession(s.id)}
                              title="Delete session"
                              style={{
                                background: "transparent",
                                border: "none",
                                color: "#52525b",
                                cursor: "pointer",
                                padding: 2,
                                display: "flex",
                              }}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>

                        {editingSessionId === s.id ? (
                          <form
                            onSubmit={async (e) => {
                              e.preventDefault();
                              const updated = await api.updateSession(s.id, { note: sessionNoteDraft });
                              setSessions((prev) => prev.map((x) => (x.id === s.id ? { ...x, note: updated.note } : x)));
                              setEditingSessionId(null);
                            }}
                            style={{ display: "flex", gap: 6 }}
                          >
                            <input
                              value={sessionNoteDraft}
                              onChange={(e) => setSessionNoteDraft(e.target.value)}
                              placeholder="What happened in this session?"
                              style={{
                                flex: 1,
                                background: "rgba(255,255,255,0.05)",
                                border: "1px solid rgba(255,255,255,0.1)",
                                borderRadius: 6,
                                padding: "4px 8px",
                                color: "#fafafa",
                                fontSize: 12,
                                outline: "none",
                              }}
                            />
                            <button
                              type="submit"
                              style={{
                                padding: "4px 10px",
                                borderRadius: 6,
                                border: "none",
                                background: "#ffffff",
                                color: "#09090b",
                                fontSize: 11.5,
                                fontWeight: 600,
                                cursor: "pointer",
                              }}
                            >
                              Save
                            </button>
                          </form>
                        ) : (
                          s.note && (
                            <div style={{ fontSize: 12, color: "#a1a1aa", fontStyle: "italic" }}>
                              &ldquo;{s.note}&rdquo;
                            </div>
                          )
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Right Column (35%): Play Status, Personal Rating, Auto-Saving Notes */}
            <div style={{ display: "flex", flexDirection: "column", gap: 26, minWidth: 0 }}>
              {/* Play Status Segmented Selector */}
              <div style={{ background: "rgba(255,255,255,0.025)", borderRadius: 12, padding: 16 }}>
                <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.08em", color: "#71717a", fontWeight: 600, marginBottom: 12 }}>
                  Play Status
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {STATUSES.map((s) => {
                    const active = game.status === s;
                    return (
                      <button
                        key={s}
                        onClick={() => handleStatusChange(s)}
                        style={{
                          border: "none",
                          borderRadius: 999,
                          padding: "6px 13px",
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: "pointer",
                          background: active ? "#ffffff" : "rgba(255,255,255,0.06)",
                          color: active ? "#09090b" : "#a1a1aa",
                          transition: "all 0.16s ease",
                        }}
                      >
                        {s}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Interactive Star / Slider Rating */}
              <div style={{ background: "rgba(255,255,255,0.025)", borderRadius: 12, padding: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                  <span style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.08em", color: "#71717a", fontWeight: 600 }}>
                    Personal Rating
                  </span>
                  <span style={{ fontSize: 14, fontWeight: 700, color: "#ffffff", fontVariantNumeric: "tabular-nums" }}>
                    {game.rating != null ? `${game.rating} / 10` : "Unrated"}
                  </span>
                </div>

                <div
                  style={{ display: "flex", justifyContent: "space-between", gap: 4, marginBottom: 12 }}
                  onMouseLeave={() => setRatingHover(null)}
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => {
                    const filled = displayRating >= n;
                    return (
                      <button
                        key={n}
                        onMouseEnter={() => setRatingHover(n)}
                        onClick={() => handleRating(n)}
                        title={`Rate ${n}/10`}
                        style={{
                          background: "transparent",
                          border: "none",
                          padding: "4px 2px",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          transform: ratingHover === n ? "scale(1.18)" : "scale(1)",
                          transition: "transform 0.12s ease",
                        }}
                      >
                        <Star
                          size={16}
                          fill={filled ? "#ffffff" : "transparent"}
                          color={filled ? "#ffffff" : "#3f3f46"}
                        />
                      </button>
                    );
                  })}
                </div>

                <input
                  type="range"
                  min={0}
                  max={10}
                  step={0.5}
                  value={game.rating ?? 0}
                  onChange={(e) => handleRating(Number(e.target.value))}
                  style={{ width: "100%" }}
                />
              </div>

              {/* Minimalist Auto-Saving Notepad */}
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <span style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.08em", color: "#71717a", fontWeight: 600 }}>
                    Personal Notes
                  </span>
                  {notesState === "saving" && (
                    <span style={{ fontSize: 11, color: "#71717a" }}>Saving...</span>
                  )}
                  {notesState === "saved" && (
                    <span style={{ fontSize: 11, color: "#a1a1aa", display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <Check size={11} /> Saved
                    </span>
                  )}
                </div>
                <textarea
                  ref={notesRef}
                  value={notes}
                  onChange={(e) => handleNotesChange(e.target.value)}
                  onBlur={() => persistNotes(notes)}
                  placeholder="Write your thoughts, memories, or build notes..."
                  style={{
                    width: "100%",
                    minHeight: 108,
                    resize: "none",
                    overflow: "hidden",
                    borderRadius: 12,
                    border: "none",
                    background: "rgba(255,255,255,0.03)",
                    color: "#e4e4e7",
                    padding: "12px 14px",
                    fontSize: 13.5,
                    lineHeight: 1.6,
                    fontFamily: "inherit",
                    outline: "none",
                    transition: "background 0.16s ease",
                  }}
                  onFocus={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.06)")}
                />
              </div>

              {/* Completed Era / Chapter (for Archive & Memory Capsule) */}
              {(game.status === "Completed" || game.status === "100%" || !game.is_installed) && (
                <div style={{ background: "rgba(255,255,255,0.025)", borderRadius: 12, padding: 14 }}>
                  <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.08em", color: "#71717a", fontWeight: 600, marginBottom: 8 }}>
                    Completed Era (For Chronicle)
                  </div>
                  <input
                    value={completedEra}
                    onChange={(e) => setCompletedEra(e.target.value)}
                    onBlur={async () => {
                      if (completedEra.trim() !== (game.completed_era || "")) {
                        const updated = await api.updateGame(game.id, { completed_era: completedEra.trim() });
                        onUpdated(updated);
                      }
                    }}
                    placeholder="e.g. Winter 2024 or Nov 2026"
                    style={{
                      width: "100%",
                      borderRadius: 8,
                      border: "1px solid rgba(255,255,255,0.08)",
                      background: "rgba(255,255,255,0.03)",
                      color: "#e4e4e7",
                      padding: "8px 10px",
                      fontSize: 12.5,
                      outline: "none",
                    }}
                  />
                </div>
              )}
            </div>
          </div>

          {/* 5. Minimal Bottom Activity & Habits Section (gated on setting + tracked playtime) */}
          {analyticsEnabled && (sessions.length > 0 || game.playtime_seconds > 0) && (
          <div style={{ marginTop: 28, borderTop: "1px solid rgba(255, 255, 255, 0.055)", paddingTop: 22 }}>
            <div
              style={{
                background: "rgba(255, 255, 255, 0.02)",
                border: "1px solid rgba(255, 255, 255, 0.06)",
                borderRadius: 12,
                padding: 16,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                  flexWrap: "wrap",
                }}
              >
                <button
                  onClick={() => setHabitsOpen((v) => !v)}
                  style={{
                    background: "transparent",
                    border: "none",
                    padding: 0,
                    color: "#a1a1aa",
                    fontSize: 12,
                    fontWeight: 600,
                    textTransform: "uppercase",
                    letterSpacing: "0.08em",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <ChevronDown
                    size={14}
                    style={{
                      transform: habitsOpen ? "rotate(0deg)" : "rotate(-90deg)",
                      transition: "transform 0.16s ease",
                    }}
                  />
                  Activity &amp; Habits
                </button>

                {/* Inline Habit Badges */}
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      padding: "3px 10px",
                      borderRadius: 999,
                      background: "rgba(255,255,255,0.04)",
                      border: "1px solid rgba(255,255,255,0.06)",
                      fontSize: 11.5,
                      color: "#d4d4d8",
                    }}
                  >
                    <Flame size={11} color="#fbbf24" />
                    {analytics.longestStreakDays > 0
                      ? `${analytics.longestStreakDays}-day streak`
                      : "0-day streak"}
                  </span>
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      padding: "3px 10px",
                      borderRadius: 999,
                      background: "rgba(255,255,255,0.04)",
                      border: "1px solid rgba(255,255,255,0.06)",
                      fontSize: 11.5,
                      color: "#d4d4d8",
                    }}
                  >
                    <Clock size={11} color="#a1a1aa" />
                    {analytics.timeOfDayBadge}
                  </span>
                  <span
                    style={{
                      padding: "3px 10px",
                      borderRadius: 999,
                      background: "rgba(255,255,255,0.04)",
                      border: "1px solid rgba(255,255,255,0.06)",
                      fontSize: 11.5,
                      color: "#a1a1aa",
                    }}
                  >
                    {analytics.scheduleBadge}
                  </span>
                  {analytics.maxReturnGapDays >= 14 && (
                    <span
                      style={{
                        padding: "3px 10px",
                        borderRadius: 999,
                        background: "rgba(255,255,255,0.04)",
                        border: "1px solid rgba(255,255,255,0.06)",
                        fontSize: 11.5,
                        color: "#d4d4d8",
                      }}
                    >
                      Returned after {analytics.maxReturnGapDays}d break
                    </span>
                  )}
                </div>
              </div>

              {habitsOpen && (() => {
                const accentRgb = hexToRgbString(game.accent_color || "#ffffff");
                const levelColors = [
                  "rgba(255, 255, 255, 0.045)",
                  `rgba(${accentRgb}, 0.24)`,
                  `rgba(${accentRgb}, 0.48)`,
                  `rgba(${accentRgb}, 0.72)`,
                  `rgba(${accentRgb}, 0.95)`,
                ];
                return (
                <div style={{ marginTop: 14 }}>
                  {/* Pure CSS Grid GitHub-Style Activity Calendar (Months, Years, Weekdays & Square Cells) */}
                  <div className="no-scrollbar" style={{ overflowX: "auto", paddingBottom: 2 }}>
                    <div style={{ width: "max-content" }}>
                      {/* Month / Year Header Row */}
                      <div
                        style={{
                          position: "relative",
                          height: 16,
                          marginLeft: 38,
                          marginBottom: 6,
                        }}
                      >
                        {analytics.heatmapMonthLabels.map((m) => (
                          <span
                            key={`${m.weekIndex}-${m.label}`}
                            style={{
                              position: "absolute",
                              left: m.weekIndex * 16.5,
                              top: 0,
                              fontSize: 10.5,
                              fontWeight: 500,
                              letterSpacing: "0.02em",
                              color: "#a1a1aa",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {m.label}
                          </span>
                        ))}
                      </div>

                      <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                        {/* GitHub Weekday Labels (Mon, Wed, Fri) */}
                        <div
                          style={{
                            width: 30,
                            flexShrink: 0,
                            display: "grid",
                            gridTemplateRows: "repeat(7, 13px)",
                            gap: 3.5,
                            fontSize: 10,
                            fontWeight: 500,
                            color: "#71717a",
                            lineHeight: "13px",
                            textAlign: "right",
                          }}
                        >
                          {["", "Mon", "", "Wed", "", "Fri", ""].map((dayName, idx) => (
                            <span key={idx}>{dayName}</span>
                          ))}
                        </div>

                        {/* 26-Week Square Grid */}
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: `repeat(${analytics.heatmapWeeks.length}, 13px)`,
                            gap: 3.5,
                          }}
                        >
                          {analytics.heatmapWeeks.map((week, wIdx) => (
                            <div key={wIdx} style={{ display: "grid", gridTemplateRows: "repeat(7, 13px)", gap: 3.5 }}>
                              {week.map((cell, dIdx) => (
                                <div
                                  key={`${wIdx}-${dIdx}`}
                                  title={cell.label}
                                  onMouseEnter={() => cell.label && setHoveredCellLabel(cell.label)}
                                  onMouseLeave={() => setHoveredCellLabel(null)}
                                  style={{
                                    width: 13,
                                    height: 13,
                                    borderRadius: 2.5,
                                    background: cell.dateKey ? levelColors[cell.level] : "transparent",
                                    outline: cell.dateKey ? "1px solid rgba(255, 255, 255, 0.04)" : "none",
                                    outlineOffset: -1,
                                    transition: "transform 0.1s ease",
                                  }}
                                />
                              ))}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div
                    style={{
                      marginTop: 10,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      fontSize: 11,
                      color: "#71717a",
                    }}
                  >
                    <span>{hoveredCellLabel || `${analytics.heatmapRangeLabel} · Hover a square for daily playtime`}</span>
                    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <span>Less</span>
                      {levelColors.map((c, i) => (
                        <span
                          key={i}
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: 2,
                            background: c,
                            outline: "1px solid rgba(255, 255, 255, 0.05)",
                            outlineOffset: -1,
                            display: "inline-block",
                          }}
                        />
                      ))}
                      <span>More</span>
                    </div>
                  </div>
                </div>
                );
              })()}
            </div>
          </div>
          )}
        </div>
      </motion.div>

      {/* Screenshot Lightbox Preview */}
      <AnimatePresence>
        {lightboxIdx !== null && game.screenshots[lightboxIdx] && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={(e) => {
              e.stopPropagation();
              setLightboxIdx(null);
            }}
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 90,
              background: "rgba(0,0,0,0.92)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 36,
            }}
          >
            <button
              onClick={(e) => {
                e.stopPropagation();
                setLightboxIdx((i) =>
                  i !== null ? (i - 1 + game.screenshots.length) % game.screenshots.length : null
                );
              }}
              style={{
                position: "absolute",
                left: 24,
                width: 42,
                height: 42,
                borderRadius: "50%",
                border: "1px solid rgba(255,255,255,0.16)",
                background: "rgba(255,255,255,0.08)",
                color: "#fff",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <ChevronLeft size={20} />
            </button>

            <img
              src={mediaUrl(game.screenshots[lightboxIdx])}
              alt="Screenshot preview"
              onClick={(e) => e.stopPropagation()}
              style={{
                maxWidth: "88vw",
                maxHeight: "86vh",
                borderRadius: 12,
                objectFit: "contain",
                boxShadow: "0 30px 90px rgba(0,0,0,0.9)",
              }}
            />

            <button
              onClick={(e) => {
                e.stopPropagation();
                setLightboxIdx((i) => (i !== null ? (i + 1) % game.screenshots.length : null));
              }}
              style={{
                position: "absolute",
                right: 24,
                width: 42,
                height: 42,
                borderRadius: "50%",
                border: "1px solid rgba(255,255,255,0.16)",
                background: "rgba(255,255,255,0.08)",
                color: "#fff",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <ChevronRight size={20} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
