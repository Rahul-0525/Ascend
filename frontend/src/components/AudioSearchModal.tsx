import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Check, FolderOpen, Link2, Loader2, Music, Pause, Play, Search, Volume2, X } from "lucide-react";
import { api, mediaUrl } from "../api";
import { sound } from "../audio/soundEngine";
import type { AudioSearchResult, Game } from "../types";

interface AudioSearchModalProps {
  game: Game;
  onApplied: (updatedGame: Game) => void;
  onClose: () => void;
}

export function AudioSearchModal({ game, onApplied, onClose }: AudioSearchModalProps) {
  const [query, setQuery] = useState(`${game.title.replace(/[™®©]/g, "").trim()} soundtrack theme`);
  const [results, setResults] = useState<AudioSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [directUrl, setDirectUrl] = useState("");
  const [showUrl, setShowUrl] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoadingUrl, setPreviewLoadingUrl] = useState<string | null>(null);
  const [gameVolume, setGameVolume] = useState<number>(game.ambient_audio_volume ?? 0.65);
  const [errorMsg, setErrorMsg] = useState("");
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewSessionRef = useRef(0);
  const unmountedRef = useRef(false);

  const stopPreview = () => {
    previewSessionRef.current += 1;
    setPreviewLoadingUrl(null);
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.removeAttribute("src");
      previewAudioRef.current.load();
      previewAudioRef.current = null;
    }
    setPreviewUrl(null);
  };

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      stopPreview();
    };
  }, []);

  const runSearch = async (qOverride?: string) => {
    const q = (qOverride ?? query).trim();
    if (!q) return;
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await api.searchAudio(q);
      setResults(res.results || []);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Audio search failed");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runSearch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const togglePreview = async (url: string) => {
    if (previewUrl === url) {
      stopPreview();
      return;
    }
    stopPreview();
    const mySession = previewSessionRef.current;
    setPreviewLoadingUrl(url);
    setErrorMsg("");
    try {
      const res = await api.previewAudio(url);
      if (unmountedRef.current || previewSessionRef.current !== mySession) return;
      const rawStream = res.stream_url || url;
      const stream = rawStream.startsWith("/api/") ? mediaUrl(rawStream) : rawStream;
      const audio = new Audio(stream);
      audio.volume = gameVolume;
      audio.onended = () => setPreviewUrl(null);
      audio.onerror = () => {
        if (previewSessionRef.current === mySession) {
          setPreviewUrl(null);
          setErrorMsg("Could not play preview in WebView");
        }
      };
      previewAudioRef.current = audio;
      await audio.play();
      if (unmountedRef.current || previewSessionRef.current !== mySession) {
        audio.pause();
        audio.removeAttribute("src");
        return;
      }
      setPreviewUrl(url);
    } catch {
      if (previewSessionRef.current === mySession && !unmountedRef.current) {
        setErrorMsg("Could not preview this track");
      }
    } finally {
      if (previewSessionRef.current === mySession && !unmountedRef.current) {
        setPreviewLoadingUrl(null);
      }
    }
  };

  const applyUrl = async (url: string, idKey: string) => {
    stopPreview();
    setApplyingId(idKey);
    setErrorMsg("");
    try {
      const res = await api.applyGameAudio(game.id, url);
      if (res.game) onApplied(res.game);
      onClose();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Failed to attach audio");
    } finally {
      setApplyingId(null);
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopPreview();
    setApplyingId("upload");
    try {
      const res = await api.uploadGameAudio(game.id, file);
      if (res.game) onApplied(res.game);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Audio upload failed");
    } finally {
      setApplyingId(null);
    }
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 75,
        background: "rgba(0, 0, 0, 0.84)",
        backdropFilter: "blur(10px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 8 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 720,
          maxHeight: "84vh",
          borderRadius: 16,
          background: "#09090b",
          border: "1px solid rgba(255,255,255,0.1)",
          boxShadow: "0 36px 96px rgba(0,0,0,0.92)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            padding: "16px 20px",
            borderBottom: "1px solid rgba(255,255,255,0.06)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
            <Music size={16} color="#a1a1aa" />
            <span style={{ fontSize: 15, fontWeight: 600, color: "#fafafa" }}>Ambient Theme</span>
            <span style={{ color: "rgba(255,255,255,0.2)" }}>·</span>
            <span style={{ fontSize: 13, color: "#a1a1aa" }}>{game.title}</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {game.ambient_audio_path && (
              <button
                onClick={() => applyUrl("", "clear")}
                disabled={Boolean(applyingId)}
                style={{
                  padding: "5px 10px",
                  borderRadius: 8,
                  border: "1px solid rgba(255,255,255,0.1)",
                  background: "transparent",
                  color: "#fca5a5",
                  fontSize: 12,
                  cursor: "pointer",
                }}
              >
                Remove Theme
              </button>
            )}
            <button
              onClick={onClose}
              aria-label="Close"
              style={{
                width: 32,
                height: 32,
                borderRadius: "50%",
                border: "1px solid rgba(255,255,255,0.12)",
                background: "rgba(255,255,255,0.05)",
                color: "#e4e4e7",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <X size={15} />
            </button>
          </div>
        </div>

        <div
          style={{
            padding: "14px 20px",
            borderBottom: "1px solid rgba(255,255,255,0.06)",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runSearch();
              }}
              style={{
                flex: "1 1 280px",
                display: "flex",
                alignItems: "center",
                gap: 8,
                background: "rgba(255,255,255,0.05)",
                border: "1px solid rgba(255,255,255,0.1)",
                borderRadius: 10,
                padding: "4px 6px 4px 12px",
              }}
            >
              <Search size={14} color="#71717a" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search YouTube for game OSTs & ambient themes..."
                style={{
                  flex: 1,
                  border: "none",
                  background: "transparent",
                  color: "#fafafa",
                  fontSize: 13,
                  outline: "none",
                }}
              />
              <button
                type="submit"
                disabled={loading}
                style={{
                  padding: "6px 12px",
                  borderRadius: 7,
                  border: "none",
                  background: "#ffffff",
                  color: "#09090b",
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {loading ? "Searching..." : "Search"}
              </button>
            </form>

            <button
              onClick={() => setShowUrl((v) => !v)}
              style={{
                padding: "8px 12px",
                borderRadius: 10,
                border: "1px solid rgba(255,255,255,0.1)",
                background: showUrl ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.04)",
                color: "#e4e4e7",
                fontSize: 12.5,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <Link2 size={14} />
              Paste URL
            </button>

            <label
              style={{
                padding: "8px 12px",
                borderRadius: 10,
                border: "1px solid rgba(255,255,255,0.1)",
                background: "rgba(255,255,255,0.04)",
                color: "#e4e4e7",
                fontSize: 12.5,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <FolderOpen size={14} />
              Upload Audio
              <input type="file" accept="audio/*" style={{ display: "none" }} onChange={handleUpload} />
            </label>
          </div>

          {showUrl && (
            <div style={{ display: "flex", gap: 8 }}>
              <input
                value={directUrl}
                onChange={(e) => setDirectUrl(e.target.value)}
                placeholder="https://example.com/theme.mp3"
                style={{
                  flex: 1,
                  padding: "8px 12px",
                  borderRadius: 9,
                  border: "1px solid rgba(255,255,255,0.1)",
                  background: "rgba(255,255,255,0.04)",
                  color: "#fafafa",
                  fontSize: 13,
                  outline: "none",
                }}
              />
              <button
                disabled={!directUrl.trim() || Boolean(applyingId)}
                onClick={() => applyUrl(directUrl.trim(), "direct")}
                style={{
                  padding: "8px 14px",
                  borderRadius: 9,
                  border: "none",
                  background: "#ffffff",
                  color: "#09090b",
                  fontSize: 12.5,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {applyingId === "direct" ? "Saving..." : "Apply URL"}
              </button>
            </div>
          )}

          {/* Per-Game Theme Volume Slider */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 14,
              padding: "6px 10px",
              borderRadius: 9,
              background: "rgba(255,255,255,0.025)",
              border: "1px solid rgba(255,255,255,0.06)",
            }}
          >
            <span style={{ fontSize: 12, color: "#a1a1aa", whiteSpace: "nowrap" }}>
              Theme Volume ({Math.round(gameVolume * 100)}%)
            </span>
            <input
              type="range"
              min={0.05}
              max={1}
              step={0.05}
              value={gameVolume}
              onChange={(e) => {
                const vol = Number(e.target.value);
                setGameVolume(vol);
                sound.setGameVolume(vol);
                if (previewAudioRef.current) previewAudioRef.current.volume = vol;
              }}
              onMouseUp={async () => {
                const updated = await api.updateGame(game.id, { ambient_audio_volume: gameVolume });
                onApplied(updated);
              }}
              onTouchEnd={async () => {
                const updated = await api.updateGame(game.id, { ambient_audio_volume: gameVolume });
                onApplied(updated);
              }}
              style={{ flex: 1, maxWidth: 280 }}
            />
          </div>

          {errorMsg && <div style={{ fontSize: 12.5, color: "#fca5a5" }}>{errorMsg}</div>}
        </div>

        <div className="no-scrollbar" style={{ flex: 1, overflowY: "auto", padding: 16, display: "flex", flexDirection: "column", gap: 8 }}>
          {loading ? (
            <div style={{ padding: 48, display: "flex", flexDirection: "column", alignItems: "center", gap: 10, color: "#a1a1aa" }}>
              <Loader2 size={22} className="animate-spin" />
              <span style={{ fontSize: 13 }}>Searching YouTube audio...</span>
            </div>
          ) : results.length === 0 ? (
            <div style={{ padding: 44, textAlign: "center", color: "#71717a", fontSize: 13 }}>
              No tracks found. Try a broader term like &quot;ambient&quot;, &quot;piano&quot;, or &quot;synthwave&quot;, or upload your own file.
            </div>
          ) : (
            results.map((track) => {
              const isPreviewing = previewUrl === track.stream_url;
              const isApplying = applyingId === track.id;
              return (
                <div
                  key={track.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    padding: "10px 14px",
                    borderRadius: 10,
                    background: "rgba(255,255,255,0.025)",
                    border: "1px solid rgba(255,255,255,0.06)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0, flex: 1 }}>
                    <button
                      onClick={() => togglePreview(track.stream_url)}
                      disabled={previewLoadingUrl === track.stream_url}
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: "50%",
                        border: "1px solid rgba(255,255,255,0.14)",
                        background: isPreviewing ? "#ffffff" : "rgba(255,255,255,0.06)",
                        color: isPreviewing ? "#09090b" : "#fafafa",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      {previewLoadingUrl === track.stream_url ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : isPreviewing ? (
                        <Pause size={14} />
                      ) : (
                        <Play size={14} />
                      )}
                    </button>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 600, color: "#fafafa", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {track.title}
                      </div>
                      <div style={{ fontSize: 11.5, color: "#71717a", display: "flex", alignItems: "center", gap: 6 }}>
                        <Volume2 size={11} />
                        <span>{track.creator}</span>
                        <span>·</span>
                        <span>{track.source}</span>
                      </div>
                    </div>
                  </div>
                  <button
                    disabled={Boolean(applyingId)}
                    onClick={() => applyUrl(track.stream_url, track.id)}
                    style={{
                      padding: "6px 14px",
                      borderRadius: 8,
                      border: "none",
                      background: "#ffffff",
                      color: "#09090b",
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      flexShrink: 0,
                    }}
                  >
                    {isApplying ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                    {isApplying ? "Saving..." : "Use Theme"}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </motion.div>
    </div>
  );
}
