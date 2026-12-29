import { useMemo, useState } from "react";
import { Award, Check, Compass, Plus, Sparkles, User, X } from "lucide-react";
import { mediaUrl } from "../api";
import type { AppSettings, Game } from "../types";
import { formatPlaytime } from "../utils/format";
import { generateSessionInsights } from "../utils/profileInsights";

interface ProfileViewProps {
  games: Game[];
  settings: AppSettings;
  onSelectGame: (game: Game) => void;
  onUpdateSettings?: (patch: Partial<AppSettings>) => Promise<void> | void;
}

export function ProfileView({
  games,
  settings,
  onSelectGame,
  onUpdateSettings,
}: ProfileViewProps) {
  const [curating, setCurating] = useState(false);
  const [canonSearch, setCanonSearch] = useState("");

  const summary = useMemo(() => {
    const completed = games.filter((g) => g.status === "Completed" || g.status === "100%");
    const playing = games.filter((g) => g.status === "Playing");
    const onHold = games.filter((g) => g.status === "On Hold");
    const backlog = games.filter((g) => g.status === "Backlog");
    const totalSeconds = games.reduce((acc, g) => acc + (g.playtime_seconds || 0), 0);
    const completionRate = games.length > 0 ? Math.round((completed.length / games.length) * 100) : 0;

    const genreHours = new Map<string, number>();
    const genreCounts = new Map<string, number>();
    const themeWeight = new Map<string, number>();
    const studioStats = new Map<string, { weight: number; seconds: number; count: number }>();
    const eraStats = new Map<string, { weight: number; count: number; ratingSum: number; ratedCount: number }>();

    for (const g of games) {
      const sec = g.playtime_seconds || 0;
      const hrs = sec / 3600;
      const weight = hrs > 0 ? hrs : g.rating ? g.rating / 10 : 0.35;

      for (const genre of g.genres || []) {
        genreHours.set(genre, (genreHours.get(genre) || 0) + (hrs > 0 ? hrs : weight));
        genreCounts.set(genre, (genreCounts.get(genre) || 0) + 1);
      }
      for (const theme of g.themes || []) {
        themeWeight.set(theme, (themeWeight.get(theme) || 0) + weight);
      }
      if (g.developer?.trim()) {
        const dev = g.developer.trim();
        const prev = studioStats.get(dev) || { weight: 0, seconds: 0, count: 0 };
        studioStats.set(dev, {
          weight: prev.weight + weight,
          seconds: prev.seconds + sec,
          count: prev.count + 1,
        });
      }
      if (g.release_year && g.release_year > 1970) {
        const decade = `${Math.floor(g.release_year / 10) * 10}s`;
        const prev = eraStats.get(decade) || { weight: 0, count: 0, ratingSum: 0, ratedCount: 0 };
        eraStats.set(decade, {
          weight: prev.weight + weight,
          count: prev.count + 1,
          ratingSum: prev.ratingSum + (g.rating || 0),
          ratedCount: prev.ratedCount + (g.rating != null ? 1 : 0),
        });
      }
    }

    const sortedGenresByHours = Array.from(genreHours.entries()).sort((a, b) => b[1] - a[1]);
    const mostCollectedGenre = Array.from(genreCounts.entries()).sort((a, b) => b[1] - a[1])[0] || null;
    const mostPlayedGenre = sortedGenresByHours[0] || null;
    const topTheme = Array.from(themeWeight.entries()).sort((a, b) => b[1] - a[1])[0] || null;

    const topStudio = Array.from(studioStats.entries()).sort((a, b) => b[1].weight - a[1].weight)[0] || null;
    const topEra = Array.from(eraStats.entries()).sort((a, b) => b[1].weight - a[1].weight)[0] || null;

    const longestGame =
      [...games]
        .filter((g) => (g.playtime_seconds || 0) > 0)
        .sort((a, b) => (b.playtime_seconds || 0) - (a.playtime_seconds || 0))[0] || null;

    // Rating analytics & Critics divergence
    const ratedGames = games.filter((g) => g.rating != null);
    const highRated = ratedGames.filter((g) => (g.rating || 0) >= 8.5);
    const avgPersonalRating =
      ratedGames.length > 0
        ? ratedGames.reduce((acc, g) => acc + (g.rating || 0), 0) / ratedGames.length
        : null;
    const minRating = ratedGames.length > 0 ? Math.min(...ratedGames.map((g) => g.rating || 0)) : null;
    const maxRating = ratedGames.length > 0 ? Math.max(...ratedGames.map((g) => g.rating || 0)) : null;

    const bothRated = games.filter((g) => g.rating != null && g.igdb_rating != null && g.igdb_rating > 0);
    const avgDelta =
      bothRated.length > 0
        ? bothRated.reduce((acc, g) => acc + ((g.rating || 0) - (g.igdb_rating || 0) / 10), 0) / bothRated.length
        : null;

    const sleeperGem =
      bothRated.length > 0
        ? [...bothRated].sort(
            (a, b) => ((b.rating || 0) - (b.igdb_rating || 0) / 10) - ((a.rating || 0) - (a.igdb_rating || 0) / 10)
          )[0]
        : null;
    const consensusMiss =
      bothRated.length > 0
        ? [...bothRated].sort(
            (a, b) => ((a.rating || 0) - (a.igdb_rating || 0) / 10) - ((b.rating || 0) - (b.igdb_rating || 0) / 10)
          )[0]
        : null;

    // Completed games with real logged hours (exclude 0h)
    const completedWithHours = completed.filter((g) => (g.playtime_seconds || 0) > 0);
    const avgCompletedSeconds =
      completedWithHours.length > 0
        ? Math.round(
            completedWithHours.reduce((acc, g) => acc + (g.playtime_seconds || 0), 0) / completedWithHours.length
          )
        : 0;

    // Curated Defining Worlds (Personal Canon)
    const gameById = new Map(games.map((g) => [g.id, g]));
    const pinnedIds = (settings.profile_canon_ids || []).filter((id) => gameById.has(id));
    const isCustomCanon = pinnedIds.length > 0;
    const canonGames = isCustomCanon
      ? pinnedIds.map((id) => gameById.get(id)!).slice(0, 6)
      : games
          .filter((g) => g.favorite || (g.rating != null && g.rating >= 8.5))
          .sort((a, b) => (b.rating || 0) - (a.rating || 0) || (b.playtime_seconds || 0) - (a.playtime_seconds || 0))
          .slice(0, 6);

    const insights = generateSessionInsights(games);

    return {
      completed,
      playing,
      totalSeconds,
      completionRate,
      topStudio,
      longestGame,
      avgDelta,
      bothRatedCount: bothRated.length,
      canonGames,
      isCustomCanon,
      pinnedIds,
      insights,
    };
  }, [games, settings.profile_canon_ids]);

  const filteredPickerGames = useMemo(() => {
    const q = canonSearch.trim().toLowerCase();
    const list = q ? games.filter((g) => g.title.toLowerCase().includes(q)) : games;
    return list.slice(0, 40);
  }, [games, canonSearch]);

  const toggleCanonGame = (gameId: number) => {
    if (!onUpdateSettings) return;
    const current = settings.profile_canon_ids || [];
    const exists = current.includes(gameId);
    const next = exists
      ? current.filter((id) => id !== gameId)
      : [...current, gameId].slice(0, 6);
    onUpdateSettings({ profile_canon_ids: next });
  };

  const avatarSrc = mediaUrl(settings.user_avatar);

  return (
    <div
      className="no-scrollbar"
      data-scroll-container="true"
      style={{
        flex: 1,
        overflowY: "auto",
        padding: "28px 48px 64px",
        maxWidth: 1020,
        width: "100%",
        margin: "0 auto",
        display: "flex",
        flexDirection: "column",
        gap: 24,
      }}
    >
      {/* Clean Identity Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 18,
          padding: 24,
          borderRadius: 16,
          background: "rgba(255,255,255,0.025)",
          border: "1px solid rgba(255,255,255,0.08)",
        }}
      >
        {avatarSrc ? (
          <img
            src={avatarSrc}
            alt={settings.user_name}
            style={{
              width: 72,
              height: 72,
              borderRadius: "50%",
              objectFit: "cover",
              border: "1px solid rgba(255,255,255,0.28)",
              flexShrink: 0,
            }}
          />
        ) : (
          <div
            style={{
              width: 72,
              height: 72,
              borderRadius: "50%",
              background: "#141418",
              border: "1px solid rgba(255,255,255,0.14)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <User size={28} color="#a1a1aa" />
          </div>
        )}
        <div>
          <h1 className="font-display" style={{ margin: 0, fontSize: 28, fontWeight: 700, color: "#fafafa" }}>
            {settings.user_name || "Player One"}
          </h1>
          <div style={{ fontSize: 13, color: "#a1a1aa", marginTop: 4 }}>
            {games.length} worlds · {summary.completed.length} completed · {summary.playing.length} playing
          </div>
        </div>
      </div>

      {/* Identity Metrics Strip */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
          gap: 12,
        }}
      >
        <div
          style={{
            padding: "16px 18px",
            borderRadius: 12,
            background: "rgba(255,255,255,0.02)",
            border: "1px solid rgba(255,255,255,0.06)",
          }}
        >
          <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.08em", color: "#71717a", fontWeight: 600 }}>
            Completion Rate
          </div>
          <div className="font-display" style={{ fontSize: 24, fontWeight: 600, color: "#ffffff", marginTop: 4 }}>
            {summary.completionRate}%
          </div>
          <div style={{ fontSize: 11.5, color: "#a1a1aa", marginTop: 2 }}>
            {summary.completed.length} of {games.length} worlds finished
          </div>
        </div>

        <div
          style={{
            padding: "16px 18px",
            borderRadius: 12,
            background: "rgba(255,255,255,0.02)",
            border: "1px solid rgba(255,255,255,0.06)",
          }}
        >
          <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.08em", color: "#71717a", fontWeight: 600 }}>
            Longest Obsession
          </div>
          <div
            className="font-display"
            style={{
              fontSize: 20,
              fontWeight: 600,
              color: "#ffffff",
              marginTop: 6,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {summary.longestGame ? summary.longestGame.title : "—"}
          </div>
          <div style={{ fontSize: 11.5, color: "#a1a1aa", marginTop: 3 }}>
            {summary.longestGame ? formatPlaytime(summary.longestGame.playtime_seconds) : "No sessions logged yet"}
          </div>
        </div>

        <div
          style={{
            padding: "16px 18px",
            borderRadius: 12,
            background: "rgba(255,255,255,0.02)",
            border: "1px solid rgba(255,255,255,0.06)",
          }}
        >
          <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.08em", color: "#71717a", fontWeight: 600 }}>
            Taste vs. Critics
          </div>
          <div className="font-display" style={{ fontSize: 24, fontWeight: 600, color: "#ffffff", marginTop: 4 }}>
            {summary.avgDelta != null
              ? `${summary.avgDelta >= 0 ? "+" : ""}${summary.avgDelta.toFixed(1)}`
              : "—"}
          </div>
          <div style={{ fontSize: 11.5, color: "#a1a1aa", marginTop: 2 }}>
            {summary.avgDelta != null
              ? `avg delta across ${summary.bothRatedCount} rated`
              : "Rate IGDB-synced games"}
          </div>
        </div>

        <div
          style={{
            padding: "16px 18px",
            borderRadius: 12,
            background: "rgba(255,255,255,0.02)",
            border: "1px solid rgba(255,255,255,0.06)",
          }}
        >
          <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.08em", color: "#71717a", fontWeight: 600 }}>
            Top Studio
          </div>
          <div
            className="font-display"
            style={{
              fontSize: 20,
              fontWeight: 600,
              color: "#ffffff",
              marginTop: 6,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {summary.topStudio ? summary.topStudio[0] : "—"}
          </div>
          <div style={{ fontSize: 11.5, color: "#a1a1aa", marginTop: 3 }}>
            {summary.topStudio
              ? `${summary.topStudio[1].count} title${summary.topStudio[1].count > 1 ? "s" : ""}${
                  summary.topStudio[1].seconds > 0 ? ` · ${formatPlaytime(summary.topStudio[1].seconds)}` : ""
                }`
              : "Add developer metadata"}
          </div>
        </div>
      </div>

      {/* Rich Taste & Habit Insights */}
      <div
        style={{
          padding: 20,
          borderRadius: 14,
          background: "rgba(255,255,255,0.02)",
          border: "1px solid rgba(255,255,255,0.06)",
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11.5, textTransform: "uppercase", letterSpacing: "0.08em", color: "#a1a1aa", fontWeight: 600 }}>
          <Compass size={14} />
          Taste &amp; Habit Insights
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12 }}>
          {summary.insights.map((item) => (
            <div
              key={item.label}
              style={{
                padding: "14px 16px",
                borderRadius: 10,
                background: "rgba(0,0,0,0.28)",
                border: "1px solid rgba(255,255,255,0.06)",
                display: "flex",
                flexDirection: "column",
                gap: 5,
              }}
            >
              <div style={{ fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.08em", color: "#71717a", fontWeight: 600 }}>
                {item.label}
              </div>
              <div style={{ fontSize: 14, fontWeight: 600, color: "#fafafa" }}>
                {item.headline}
              </div>
              <div style={{ fontSize: 12.5, color: "#a1a1aa", lineHeight: 1.55 }}>
                {item.detail}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Curated Defining Worlds (Personal Canon) */}
      <div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Award size={15} color="#e4e4e7" />
            <h2 className="font-display" style={{ margin: 0, fontSize: 16, fontWeight: 600, color: "#fafafa" }}>
              Defining Worlds
            </h2>
            <span style={{ fontSize: 11.5, color: "#71717a" }}>
              {summary.isCustomCanon ? "· Curated Canon" : "· Auto from Favorites & 8.5+"}
            </span>
          </div>

          {onUpdateSettings && games.length > 0 && (
            <button
              type="button"
              onClick={() => setCurating((v) => !v)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                padding: "6px 12px",
                borderRadius: 999,
                border: "1px solid rgba(255,255,255,0.12)",
                background: curating ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.04)",
                color: "#fafafa",
                fontSize: 12,
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              {curating ? <X size={13} /> : <Plus size={13} />}
              {curating ? "Done Curating" : "Curate Canon"}
            </button>
          )}
        </div>

        {curating && onUpdateSettings && (
          <div
            style={{
              marginBottom: 16,
              padding: 16,
              borderRadius: 12,
              background: "rgba(255,255,255,0.03)",
              border: "1px solid rgba(255,255,255,0.1)",
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <span style={{ fontSize: 12.5, color: "#a1a1aa" }}>
                Pin up to 6 games to define your Personal Canon ({summary.pinnedIds.length}/6 selected)
              </span>
              {summary.pinnedIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ profile_canon_ids: [] })}
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "#71717a",
                    fontSize: 11.5,
                    cursor: "pointer",
                    textDecoration: "underline",
                  }}
                >
                  Reset to Auto
                </button>
              )}
            </div>

            <input
              className="input-field"
              value={canonSearch}
              onChange={(e) => setCanonSearch(e.target.value)}
              placeholder="Search your library to pin..."
              style={{ background: "rgba(0,0,0,0.45)", fontSize: 12.5 }}
            />

            <div
              className="no-scrollbar"
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))",
                gap: 8,
                maxHeight: 220,
                overflowY: "auto",
              }}
            >
              {filteredPickerGames.map((g) => {
                const pinned = summary.pinnedIds.includes(g.id);
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => toggleCanonGame(g.id)}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      padding: "7px 10px",
                      borderRadius: 8,
                      border: pinned ? "1px solid rgba(255,255,255,0.45)" : "1px solid rgba(255,255,255,0.07)",
                      background: pinned ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.28)",
                      color: "#fafafa",
                      fontSize: 12,
                      cursor: "pointer",
                      textAlign: "left",
                    }}
                  >
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {g.title}
                    </span>
                    {pinned && <Check size={13} color="#ffffff" style={{ flexShrink: 0 }} />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {summary.canonGames.length === 0 ? (
          <div
            style={{
              padding: 20,
              borderRadius: 12,
              background: "rgba(255,255,255,0.02)",
              border: "1px solid rgba(255,255,255,0.06)",
              color: "#71717a",
              fontSize: 13,
            }}
          >
            Pin your favorite worlds with Curate Canon, or rate games 8.5+ to showcase them here.
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 12 }}>
            {summary.canonGames.map((g) => (
              <button
                key={g.id}
                onClick={() => onSelectGame(g)}
                style={{
                  border: "1px solid rgba(255,255,255,0.08)",
                  background: "rgba(255,255,255,0.025)",
                  borderRadius: 12,
                  padding: 12,
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  color: "#fafafa",
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                {g.cover_path ? (
                  <img
                    src={mediaUrl(g.cover_path)}
                    alt={g.title}
                    style={{ width: 46, height: 64, borderRadius: 6, objectFit: "cover", flexShrink: 0 }}
                  />
                ) : (
                  <div style={{ width: 46, height: 64, borderRadius: 6, background: "#141418", flexShrink: 0 }} />
                )}
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {g.title}
                  </div>
                  <div style={{ fontSize: 11.5, color: "#a1a1aa", display: "flex", alignItems: "center", gap: 6, marginTop: 3 }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                      <Sparkles size={10} />
                      {g.rating ? `★ ${g.rating}/10` : g.status}
                    </span>
                    {(g.playtime_seconds || 0) > 0 && (
                      <span style={{ color: "#71717a" }}>· {formatPlaytime(g.playtime_seconds)}</span>
                    )}
                  </div>
                  {g.notes?.trim() && (
                    <div
                      style={{
                        fontSize: 11,
                        color: "#71717a",
                        marginTop: 4,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      "{g.notes.trim()}"
                    </div>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
