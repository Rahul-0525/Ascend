import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Check, FolderOpen, Link2, Loader2, Search, Sparkles, X } from "lucide-react";
import { api, proxyImageUrl } from "../api";
import type { Game, ImageSearchResult } from "../types";

interface ImageSearchModalProps {
  game: Game;
  initialKind?: "cover" | "hero" | "loading" | "logo" | "screenshot";
  cardAspect?: "square" | "portrait";
  onApplied: (updatedGame: Game) => void;
  onClose: () => void;
}

type ArtworkKind = "cover" | "hero" | "loading" | "logo" | "screenshot";
type SourceTab = "all" | "steamgriddb" | "wallhaven" | "official" | "web";
type ResolutionFilter = "all" | "1080p" | "4k";

const KIND_TABS: { id: ArtworkKind; label: string }[] = [
  { id: "cover", label: "Cover" },
  { id: "hero", label: "Hero" },
  { id: "loading", label: "Loading" },
  { id: "logo", label: "Logo" },
  { id: "screenshot", label: "Media" },
];

const SOURCE_TABS: { id: SourceTab; label: string }[] = [
  { id: "all", label: "All" },
  { id: "steamgriddb", label: "SteamGridDB" },
  { id: "wallhaven", label: "Wallhaven (HD)" },
  { id: "official", label: "IGDB / Official" },
  { id: "web", label: "Web Search" },
];

const RESOLUTION_PILLS: { id: ResolutionFilter; label: string; minW: number; minH: number }[] = [
  { id: "all", label: "All", minW: 0, minH: 0 },
  { id: "1080p", label: "1080p+", minW: 1920, minH: 1080 },
  { id: "4k", label: "4K", minW: 3840, minH: 2160 },
];

function cleanTitle(raw: string): string {
  return raw.replace(/[™®©]/g, "").replace(/\s+/g, " ").trim();
}

function formatResolutionBadge(item: ImageSearchResult): string {
  if (item.width && item.height) {
    return `${item.width}×${item.height}`;
  }
  return item.badge || item.source.split("·")[0].trim();
}

export function ImageSearchModal({
  game,
  initialKind = "cover",
  cardAspect = "portrait",
  onApplied,
  onClose,
}: ImageSearchModalProps) {
  const [kind, setKind] = useState<ArtworkKind>(initialKind);
  const [query, setQuery] = useState(() => cleanTitle(game.title));
  const [sourceTab, setSourceTab] = useState<SourceTab>("all");
  const [resFilter, setResFilter] = useState<ResolutionFilter>("all");
  const [directUrl, setDirectUrl] = useState("");
  const [showUrlBar, setShowUrlBar] = useState(false);

  const [results, setResults] = useState<ImageSearchResult[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [applyingUrl, setApplyingUrl] = useState<string | null>(null);
  const [selectedUrl, setSelectedUrl] = useState<string | null>(null);
  const [hoveredUrl, setHoveredUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState("");

  const activeRes = RESOLUTION_PILLS.find((r) => r.id === resFilter) || RESOLUTION_PILLS[0];

  const runSearch = async (
    targetPage = 1,
    append = false,
    overrideKind?: ArtworkKind,
    overrideSource?: SourceTab,
    overrideRes?: ResolutionFilter,
  ) => {
    const q = query.trim();
    if (!q) return;
    const effectiveKind = overrideKind ?? kind;
    const effectiveSource = overrideSource ?? sourceTab;
    const effectiveResId = overrideRes ?? resFilter;
    const resPreset = RESOLUTION_PILLS.find((r) => r.id === effectiveResId) || RESOLUTION_PILLS[0];

    if (append) setLoadingMore(true);
    else setLoading(true);
    setErrorMsg("");

    try {
      const res = await api.searchImages(q, effectiveKind, targetPage, cardAspect, {
        source: effectiveSource,
        minWidth: resPreset.minW,
        minHeight: resPreset.minH,
        transparent: effectiveKind === "logo",
      });

      if (append) {
        setResults((prev) => {
          const seen = new Set(prev.map((x) => x.url));
          const fresh = (res.results || []).filter((x) => !seen.has(x.url));
          return [...prev, ...fresh];
        });
      } else {
        setResults(res.results || []);
        setSelectedUrl(null);
      }
      setPage(targetPage);
      setHasMore(Boolean(res.has_more));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Image search failed");
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    runSearch(1, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredResults = useMemo(() => {
    if (resFilter === "all") return results;
    return results.filter((item) => {
      if (!item.width || !item.height) return false;
      return item.width >= activeRes.minW && item.height >= activeRes.minH;
    });
  }, [results, resFilter, activeRes]);

  const handleApplyUrl = async (urlToApply: string) => {
    const clean = urlToApply.trim();
    if (!clean) return;
    setApplyingUrl(clean);
    setErrorMsg("");
    try {
      const res = await api.applyImage(clean, kind, game.id);
      if (res.game) onApplied(res.game);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to download & cache image");
    } finally {
      setApplyingUrl(null);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setApplyingUrl("upload");
    setErrorMsg("");
    try {
      const res = await api.uploadImage(file, kind, game.id);
      if (res.game) onApplied(res.game);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setApplyingUrl(null);
    }
  };

  const gridColumns =
    kind === "cover"
      ? "repeat(auto-fill, minmax(156px, 1fr))"
      : "repeat(auto-fill, minmax(260px, 1fr))";

  const cardRatio =
    kind === "cover"
      ? cardAspect === "square"
        ? "1 / 1"
        : "2 / 3"
      : kind === "logo"
        ? "16 / 7"
        : "16 / 9";

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 62,
        background: "rgba(0, 0, 0, 0.84)",
        backdropFilter: "blur(10px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "20px 26px",
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 8 }}
        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 1080,
          height: "88vh",
          borderRadius: 16,
          background: "#09090b",
          border: "1px solid rgba(255, 255, 255, 0.1)",
          boxShadow: "0 36px 100px rgba(0, 0, 0, 0.92)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        {/* Top Header */}
        <div
          style={{
            padding: "16px 22px",
            borderBottom: "1px solid rgba(255, 255, 255, 0.06)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Sparkles size={16} color="#a1a1aa" />
              <span style={{ fontSize: 15, fontWeight: 600, color: "#fafafa", letterSpacing: "-0.01em" }}>
                Artwork Picker
              </span>
            </div>
            <span style={{ color: "rgba(255,255,255,0.2)" }}>·</span>
            <span
              style={{
                fontSize: 13,
                color: "#a1a1aa",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {game.title}
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {/* Kind Switcher */}
            <div
              style={{
                display: "flex",
                background: "rgba(255, 255, 255, 0.04)",
                padding: 3,
                borderRadius: 999,
                border: "1px solid rgba(255, 255, 255, 0.06)",
              }}
            >
              {KIND_TABS.map((t) => {
                const active = kind === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => {
                      setKind(t.id);
                      runSearch(1, false, t.id);
                    }}
                    style={{
                      padding: "5px 12px",
                      borderRadius: 999,
                      border: "none",
                      background: active ? "#ffffff" : "transparent",
                      color: active ? "#09090b" : "#a1a1aa",
                      fontSize: 12,
                      fontWeight: active ? 600 : 500,
                      cursor: "pointer",
                      transition: "all 0.14s ease",
                    }}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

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

        {/* Search + Direct URL + Upload Controls */}
        <div
          style={{
            padding: "14px 22px 12px",
            borderBottom: "1px solid rgba(255, 255, 255, 0.06)",
            display: "flex",
            flexDirection: "column",
            gap: 12,
            background: "rgba(255, 255, 255, 0.015)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runSearch(1, false);
              }}
              style={{
                flex: "1 1 320px",
                display: "flex",
                alignItems: "center",
                gap: 8,
                background: "rgba(255, 255, 255, 0.05)",
                border: "1px solid rgba(255, 255, 255, 0.1)",
                borderRadius: 10,
                padding: "4px 6px 4px 12px",
              }}
            >
              <Search size={15} color="#71717a" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder='Search title or add "minimalist", "textless"...'
                style={{
                  flex: 1,
                  border: "none",
                  background: "transparent",
                  color: "#fafafa",
                  fontSize: 13.5,
                  outline: "none",
                }}
              />
              <button
                type="submit"
                disabled={loading}
                style={{
                  padding: "6px 14px",
                  borderRadius: 7,
                  border: "none",
                  background: "#ffffff",
                  color: "#09090b",
                  fontSize: 12.5,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {loading ? "Searching..." : "Search"}
              </button>
            </form>

            <button
              onClick={() => setShowUrlBar((v) => !v)}
              style={{
                padding: "8px 12px",
                borderRadius: 10,
                border: "1px solid rgba(255,255,255,0.1)",
                background: showUrlBar ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.04)",
                color: "#e4e4e7",
                fontSize: 12.5,
                fontWeight: 500,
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
                fontWeight: 500,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <FolderOpen size={14} />
              Upload File
              <input
                type="file"
                accept="image/*"
                style={{ display: "none" }}
                onChange={handleFileUpload}
              />
            </label>
          </div>

          {showUrlBar && (
            <div style={{ display: "flex", gap: 8 }}>
              <input
                value={directUrl}
                onChange={(e) => setDirectUrl(e.target.value)}
                placeholder="https://example.com/artwork.jpg"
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
                disabled={!directUrl.trim() || Boolean(applyingUrl)}
                onClick={() => handleApplyUrl(directUrl)}
                style={{
                  padding: "8px 16px",
                  borderRadius: 9,
                  border: "none",
                  background: "#ffffff",
                  color: "#09090b",
                  fontSize: 12.5,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {applyingUrl === directUrl.trim() ? "Caching..." : "Apply URL"}
              </button>
            </div>
          )}

          {/* Source Filter Tabs & Resolution Pills */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            {/* Source Tabs */}
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              {SOURCE_TABS.map((tab) => {
                const active = sourceTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => {
                      setSourceTab(tab.id);
                      runSearch(1, false, undefined, tab.id);
                    }}
                    style={{
                      padding: "5px 12px",
                      borderRadius: 8,
                      border: active
                        ? "1px solid rgba(255,255,255,0.22)"
                        : "1px solid rgba(255,255,255,0.06)",
                      background: active ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.025)",
                      color: active ? "#ffffff" : "#a1a1aa",
                      fontSize: 12,
                      fontWeight: active ? 600 : 500,
                      cursor: "pointer",
                      transition: "all 0.14s ease",
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Resolution Filter Pills */}
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", color: "#71717a", marginRight: 2 }}>
                Res
              </span>
              {RESOLUTION_PILLS.map((pill) => {
                const active = resFilter === pill.id;
                return (
                  <button
                    key={pill.id}
                    onClick={() => {
                      setResFilter(pill.id);
                      runSearch(1, false, undefined, undefined, pill.id);
                    }}
                    style={{
                      padding: "4px 10px",
                      borderRadius: 999,
                      border: "none",
                      background: active ? "#ffffff" : "rgba(255,255,255,0.05)",
                      color: active ? "#09090b" : "#a1a1aa",
                      fontSize: 11.5,
                      fontWeight: active ? 600 : 500,
                      cursor: "pointer",
                    }}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>
          </div>

          {errorMsg && (
            <div style={{ color: "#fca5a5", fontSize: 12.5 }}>
              {errorMsg}
            </div>
          )}
        </div>

        {/* Responsive Artwork Grid */}
        <div
          className="no-scrollbar"
          data-scroll-container="true"
          style={{
            flex: 1,
            overflowY: "auto",
            padding: 20,
          }}
        >
          {loading ? (
            <div
              style={{
                height: "100%",
                minHeight: 260,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 12,
                color: "#a1a1aa",
              }}
            >
              <Loader2 size={24} className="animate-spin" />
              <span style={{ fontSize: 13 }}>Searching across artwork sources...</span>
            </div>
          ) : filteredResults.length === 0 ? (
            <div
              style={{
                height: "100%",
                minHeight: 240,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                color: "#71717a",
                textAlign: "center",
              }}
            >
              <span style={{ fontSize: 14, color: "#d4d4d8" }}>No artwork matched this filter</span>
              <span style={{ fontSize: 12.5 }}>
                Try another source tab, switch resolution back to All, or add terms like &quot;minimalist&quot; or &quot;textless&quot;.
              </span>
            </div>
          ) : (
            <>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: gridColumns,
                  gap: 14,
                }}
              >
                {filteredResults.map((item) => {
                  const isSelected = selectedUrl === item.url;
                  const isHovered = hoveredUrl === item.url;
                  const isApplying = applyingUrl === item.url;
                  const resBadge = formatResolutionBadge(item);

                  return (
                    <button
                      key={item.url}
                      onClick={() => setSelectedUrl(item.url)}
                      onDoubleClick={() => handleApplyUrl(item.url)}
                      onMouseEnter={() => setHoveredUrl(item.url)}
                      onMouseLeave={() => setHoveredUrl((c) => (c === item.url ? null : c))}
                      disabled={Boolean(applyingUrl)}
                      style={{
                        position: "relative",
                        aspectRatio: cardRatio,
                        borderRadius: 10,
                        overflow: "hidden",
                        border: isSelected
                          ? "2px solid #ffffff"
                          : "1px solid rgba(255, 255, 255, 0.08)",
                        background:
                          kind === "logo"
                            ? "repeating-conic-gradient(#141418 0% 25%, #1c1c22 0% 50%) 50% / 14px 14px"
                            : "#141418",
                        padding: 0,
                        cursor: "pointer",
                        transition: "border-color 0.15s ease, transform 0.15s ease",
                      }}
                    >
                      <img
                        src={proxyImageUrl(item.thumb || item.url)}
                        alt={item.source}
                        loading="lazy"
                        style={{
                          width: "100%",
                          height: "100%",
                          objectFit: kind === "logo" ? "contain" : "cover",
                          padding: kind === "logo" ? 12 : 0,
                          display: "block",
                          transform: isHovered ? "scale(1.05)" : "scale(1)",
                          transition: "transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)",
                        }}
                      />

                      {/* Subtle Hover Overlay + Resolution Badge */}
                      <div
                        style={{
                          position: "absolute",
                          inset: 0,
                          background:
                            isHovered || isSelected
                              ? "linear-gradient(to top, rgba(9,9,11,0.82) 0%, rgba(9,9,11,0.12) 45%, transparent 100%)"
                              : "transparent",
                          opacity: isHovered || isSelected ? 1 : 0,
                          transition: "opacity 0.18s ease",
                          display: "flex",
                          flexDirection: "column",
                          justifyContent: "flex-end",
                          padding: 10,
                          textAlign: "left",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 6,
                          }}
                        >
                          <span
                            style={{
                              fontSize: 10.5,
                              color: "#e4e4e7",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {item.source.split("·")[0].trim()}
                          </span>
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 600,
                              fontVariantNumeric: "tabular-nums",
                              color: "#ffffff",
                              background: "rgba(9, 9, 11, 0.78)",
                              border: "1px solid rgba(255,255,255,0.16)",
                              borderRadius: 6,
                              padding: "2px 6px",
                              flexShrink: 0,
                            }}
                          >
                            {resBadge}
                          </span>
                        </div>
                      </div>

                      {isSelected && (
                        <div
                          style={{
                            position: "absolute",
                            top: 8,
                            right: 8,
                            width: 24,
                            height: 24,
                            borderRadius: "50%",
                            background: "#ffffff",
                            color: "#09090b",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            boxShadow: "0 4px 12px rgba(0,0,0,0.6)",
                          }}
                        >
                          <Check size={14} strokeWidth={2.6} />
                        </div>
                      )}

                      {isApplying && (
                        <div
                          style={{
                            position: "absolute",
                            inset: 0,
                            background: "rgba(9, 9, 11, 0.78)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: 8,
                            color: "#ffffff",
                            fontSize: 12,
                            fontWeight: 600,
                          }}
                        >
                          <Loader2 size={16} className="animate-spin" />
                          Caching...
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              {hasMore && (
                <div style={{ display: "flex", justifyContent: "center", marginTop: 22 }}>
                  <button
                    disabled={loadingMore}
                    onClick={() => runSearch(page + 1, true)}
                    style={{
                      padding: "8px 18px",
                      borderRadius: 999,
                      border: "1px solid rgba(255,255,255,0.12)",
                      background: "rgba(255,255,255,0.05)",
                      color: "#e4e4e7",
                      fontSize: 12.5,
                      fontWeight: 500,
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    {loadingMore && <Loader2 size={13} className="animate-spin" />}
                    {loadingMore ? "Loading..." : "Load More"}
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Bottom Apply Bar */}
        <div
          style={{
            padding: "12px 22px",
            borderTop: "1px solid rgba(255, 255, 255, 0.06)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: "rgba(255, 255, 255, 0.015)",
          }}
        >
          <span style={{ fontSize: 12, color: "#71717a" }}>
            {filteredResults.length > 0
              ? `${filteredResults.length} results · Click to select or double-click to apply & cache locally`
              : "Paste a URL or upload a local file anytime"}
          </span>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <button
              onClick={onClose}
              style={{
                padding: "7px 14px",
                borderRadius: 9,
                border: "1px solid rgba(255,255,255,0.1)",
                background: "transparent",
                color: "#a1a1aa",
                fontSize: 12.5,
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              Cancel
            </button>
            <button
              disabled={!selectedUrl || Boolean(applyingUrl)}
              onClick={() => selectedUrl && handleApplyUrl(selectedUrl)}
              style={{
                padding: "7px 18px",
                borderRadius: 9,
                border: "none",
                background: selectedUrl ? "#ffffff" : "rgba(255,255,255,0.1)",
                color: selectedUrl ? "#09090b" : "#71717a",
                fontSize: 12.5,
                fontWeight: 600,
                cursor: selectedUrl ? "pointer" : "default",
              }}
            >
              {applyingUrl ? "Caching..." : "Apply Artwork"}
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
