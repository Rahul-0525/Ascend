import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { api, mediaUrl } from "../api";
import type { Game, GameSession, StatsSummary } from "../types";
import { formatPlaytime, formatRelativeDate } from "../utils/format";

interface StatsHubProps {
  games?: Game[];
  onSelectGame: (game: Game) => void;
}

function toLocalDateKey(tsSeconds: number): string {
  const d = new Date(tsSeconds * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatClockTime(tsSeconds: number): string {
  return new Date(tsSeconds * 1000).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

const STATUS_META: Record<string, { color: string; order: number }> = {
  "100%": { color: "#facc15", order: 0 },
  Completed: { color: "#4ade80", order: 1 },
  Playing: { color: "#60a5fa", order: 2 },
  "On Hold": { color: "#fb923c", order: 3 },
  Backlog: { color: "rgba(255,255,255,0.28)", order: 4 },
  Dropped: { color: "#f87171", order: 5 },
};

const GENRE_GENERAL_HOURS: Record<string, number> = {
  "Role-playing (RPG)": 42,
  RPG: 42,
  Strategy: 28,
  Tactical: 26,
  "Turn-based strategy (TBS)": 30,
  Simulator: 25,
  Adventure: 18,
  "Hack and slash/Beat 'em up": 14,
  Action: 16,
  Shooter: 12,
  Racing: 16,
  Sport: 15,
  Platform: 9,
  Platformer: 9,
  Indie: 9,
  Puzzle: 7,
  Fighting: 10,
  Arcade: 6,
};

function getGeneralHours(game: Game): { hours: number; isCustom: boolean } {
  if (game.expected_hours != null && game.expected_hours > 0) {
    return { hours: Number(game.expected_hours.toFixed(1)), isCustom: true };
  }
  const matched = (game.genres || [])
    .map((g) => GENRE_GENERAL_HOURS[g])
    .filter((v): v is number => typeof v === "number");
  const base = matched.length > 0 ? matched.reduce((a, b) => a + b, 0) / matched.length : 15;
  const mult = game.status === "100%" ? 1.35 : 1;
  return { hours: Number((base * mult).toFixed(1)), isCustom: false };
}

export function StatsHub({ games = [], onSelectGame }: StatsHubProps) {
  const [stats, setStats] = useState<StatsSummary | null>(null);
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);
  const [hoveredHour, setHoveredHour] = useState<number | null>(null);
  const [hoveredDivGame, setHoveredDivGame] = useState<Game | null>(null);

  useEffect(() => {
    api.getStats().then(setStats).catch(() => {});
  }, []);

  const gameById = useMemo(() => {
    const map = new Map<number, Game>();
    for (const g of games) map.set(g.id, g);
    for (const g of stats?.top_played || []) if (!map.has(g.id)) map.set(g.id, g);
    for (const g of stats?.recent_played || []) if (!map.has(g.id)) map.set(g.id, g);
    return map;
  }, [games, stats]);

  const sessionsByDate = useMemo(() => {
    const map = new Map<string, GameSession[]>();
    const list = stats?.calendar_sessions || stats?.recent_sessions || [];
    for (const s of list) {
      if (!s.started_at) continue;
      const key = toLocalDateKey(s.started_at);
      const arr = map.get(key) || [];
      arr.push(s);
      map.set(key, arr);
    }
    return map;
  }, [stats]);

  const playClock = useMemo(() => {
    const hours = stats?.hourly_seconds || Array(24).fill(0);
    const maxSec = Math.max(1, ...hours);
    const totalSec = hours.reduce((a, b) => a + b, 0);
    let peakHour = 0;
    for (let h = 1; h < 24; h++) {
      if (hours[h] > hours[peakHour]) peakHour = h;
    }
    const nightSec = [21, 22, 23, 0, 1, 2, 3].reduce((acc, h) => acc + (hours[h] || 0), 0);
    const morningSec = [5, 6, 7, 8, 9, 10, 11].reduce((acc, h) => acc + (hours[h] || 0), 0);
    const afternoonSec = [12, 13, 14, 15, 16, 17].reduce((acc, h) => acc + (hours[h] || 0), 0);
    let rhythm = "Balanced Schedule";
    if (totalSec > 0) {
      if (nightSec / totalSec >= 0.42) rhythm = "Night Owl";
      else if (morningSec / totalSec >= 0.38) rhythm = "Morning Ritual";
      else if (afternoonSec / totalSec >= 0.42) rhythm = "Afternoon Explorer";
      else rhythm = "Evening Player";
    }
    return { hours, maxSec, totalSec, peakHour, rhythm };
  }, [stats]);

  const criticDivergence = useMemo(() => {
    const points = games
      .filter((g) => g.rating != null && g.igdb_rating != null && g.igdb_rating > 0)
      .map((g) => {
        const you = Number(g.rating);
        const critic = Number((g.igdb_rating! / 10).toFixed(1));
        return { game: g, you, critic, delta: Number((you - critic).toFixed(1)) };
      });
    const avgDelta =
      points.length > 0 ? points.reduce((acc, p) => acc + p.delta, 0) / points.length : null;
    const sleeperGem =
      points.length > 0 ? [...points].sort((a, b) => b.delta - a.delta)[0] : null;
    const consensusMiss =
      points.length > 0 ? [...points].sort((a, b) => a.delta - b.delta)[0] : null;
    return { points, avgDelta, sleeperGem, consensusMiss };
  }, [games]);

  const oracle = useMemo(() => {
    const nowSec = Math.floor(Date.now() / 1000);
    // Unfinished Momentum: Playing or On Hold with logged playtime, prioritizing paused/stale runs
    const unfinished = games
      .filter((g) => (g.status === "Playing" || g.status === "On Hold") && (g.playtime_seconds || 0) > 0)
      .sort((a, b) => {
        const aAge = a.last_played_at ? nowSec - a.last_played_at : 99999999;
        const bAge = b.last_played_at ? nowSec - b.last_played_at : 99999999;
        return bAge - aAge || (b.playtime_seconds || 0) - (a.playtime_seconds || 0);
      })
      .slice(0, 3);

    // Taste-Matched Backlog: score Backlog games against playtime-weighted genres/themes/studios
    const genreAffinity = new Map<string, number>();
    const themeAffinity = new Map<string, number>();
    const devAffinity = new Map<string, number>();
    for (const g of games) {
      const w = (g.playtime_seconds || 0) > 0 ? (g.playtime_seconds || 0) / 3600 : g.rating ? g.rating / 10 : 0.25;
      for (const genre of g.genres || []) genreAffinity.set(genre, (genreAffinity.get(genre) || 0) + w);
      for (const theme of g.themes || []) themeAffinity.set(theme, (themeAffinity.get(theme) || 0) + w);
      if (g.developer?.trim()) devAffinity.set(g.developer.trim(), (devAffinity.get(g.developer.trim()) || 0) + w);
    }

    const backlogMatches = games
      .filter((g) => g.status === "Backlog")
      .map((g) => {
        let score = 0;
        const matchedTags: string[] = [];
        for (const genre of g.genres || []) {
          const s = genreAffinity.get(genre) || 0;
          if (s > 0) {
            score += s * 2;
            matchedTags.push(genre);
          }
        }
        for (const theme of g.themes || []) {
          const s = themeAffinity.get(theme) || 0;
          if (s > 0) {
            score += s;
            if (matchedTags.length < 2) matchedTags.push(theme);
          }
        }
        if (g.developer?.trim() && (devAffinity.get(g.developer.trim()) || 0) > 0) {
          score += (devAffinity.get(g.developer.trim()) || 0) * 1.5;
        }
        if (g.igdb_rating) score += g.igdb_rating / 40;
        return { game: g, score, matchedTags: matchedTags.slice(0, 2) };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);

    return { unfinished, backlogMatches };
  }, [games]);

  const studioStats = useMemo(() => {
    const map = new Map<string, { hours: number; count: number }>();
    for (const g of games) {
      const dev = g.developer?.trim();
      if (!dev) continue;
      const hrs = (g.playtime_seconds || 0) / 3600;
      if (hrs <= 0) continue;
      const prev = map.get(dev) || { hours: 0, count: 0 };
      map.set(dev, { hours: prev.hours + hrs, count: prev.count + 1 });
    }
    const list = Array.from(map.entries())
      .map(([studio, data]) => ({ studio, hours: Number(data.hours.toFixed(1)), count: data.count }))
      .sort((a, b) => b.hours - a.hours)
      .slice(0, 8);
    const maxHours = Math.max(1, ...list.map((s) => s.hours));
    return { list, maxHours, top: list[0] || null };
  }, [games]);

  const completionPace = useMemo(() => {
    const items = games
      .filter((g) => (g.status === "Completed" || g.status === "100%") && (g.playtime_seconds || 0) > 0)
      .map((g) => {
        const actual = Number(((g.playtime_seconds || 0) / 3600).toFixed(1));
        const gen = getGeneralHours(g);
        const diffPct = Math.round(((actual - gen.hours) / Math.max(0.5, gen.hours)) * 100);
        return { game: g, actual, general: gen.hours, isCustom: gen.isCustom, diffPct };
      })
      .sort((a, b) => b.actual - a.actual);
    const avgDiffPct =
      items.length > 0 ? Math.round(items.reduce((acc, x) => acc + x.diffPct, 0) / items.length) : null;
    const maxHours = Math.max(1, ...items.flatMap((x) => [x.actual, x.general]));
    return { items, avgDiffPct, maxHours };
  }, [games]);

  const calendar = useMemo(() => {
    const today = new Date();
    today.setHours(12, 0, 0, 0);
    const totalWeeks = 20;
    const currentSunday = new Date(today);
    currentSunday.setDate(today.getDate() - today.getDay());
    const startDate = new Date(currentSunday);
    startDate.setDate(currentSunday.getDate() - (totalWeeks - 1) * 7);

    const weeks: { dateKey: string; label: string; readableDate: string; seconds: number; level: 0 | 1 | 2 | 3 | 4 }[][] = [];
    const monthLabels: { weekIndex: number; label: string }[] = [];
    let lastMonthKey = "";
    let lastLabeledWeek = -4;
    let prevYear = startDate.getFullYear();

    const cursor = new Date(startDate);
    for (let w = 0; w < totalWeeks; w++) {
      const col: { dateKey: string; label: string; readableDate: string; seconds: number; level: 0 | 1 | 2 | 3 | 4 }[] = [];
      for (let d = 0; d < 7; d++) {
        if (cursor > today) {
          col.push({ dateKey: "", label: "", readableDate: "", seconds: 0, level: 0 });
        } else {
          const y = cursor.getFullYear();
          const m = String(cursor.getMonth() + 1).padStart(2, "0");
          const day = String(cursor.getDate()).padStart(2, "0");
          const key = `${y}-${m}-${day}`;
          const mKey = `${y}-${m}`;

          if (mKey !== lastMonthKey && (cursor.getDate() <= 7 || w === 0)) {
            lastMonthKey = mKey;
            if (w - lastLabeledWeek >= 3) {
              const monShort = cursor.toLocaleDateString(undefined, { month: "short" });
              monthLabels.push({
                weekIndex: w,
                label: y !== prevYear || w === 0 ? `${monShort} '${String(y).slice(-2)}` : monShort,
              });
              lastLabeledWeek = w;
              prevYear = y;
            }
          }

          const sec = stats?.daily_seconds?.[key] || 0;
          let level: 0 | 1 | 2 | 3 | 4 = 0;
          if (sec > 0 && sec < 1800) level = 1;
          else if (sec >= 1800 && sec < 5400) level = 2;
          else if (sec >= 5400 && sec < 10800) level = 3;
          else if (sec >= 10800) level = 4;

          const readable = cursor.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
          col.push({
            dateKey: key,
            label: `${readable} · ${sec > 0 ? formatPlaytime(sec) : "No playtime"}`,
            readableDate: readable,
            seconds: sec,
            level,
          });
        }
        cursor.setDate(cursor.getDate() + 1);
      }
      weeks.push(col);
    }

    const startMon = startDate.toLocaleDateString(undefined, { month: "short" });
    const endMon = today.toLocaleDateString(undefined, { month: "short" });
    const rangeLabel =
      startDate.getFullYear() === today.getFullYear()
        ? `${startMon} – ${endMon} ${today.getFullYear()}`
        : `${startMon} ${startDate.getFullYear()} – ${endMon} ${today.getFullYear()}`;

    return { weeks, monthLabels, rangeLabel };
  }, [stats]);

  if (!stats) {
    return (
      <div style={{ padding: 56, textAlign: "center", color: "#a1a1aa", fontSize: 13 }}>
        Loading telemetry...
      </div>
    );
  }

  const maxGenreHours = Math.max(1, ...Object.values(stats.genre_hours));
  const levelColors = [
    "rgba(255, 255, 255, 0.045)",
    "rgba(255, 255, 255, 0.22)",
    "rgba(255, 255, 255, 0.44)",
    "rgba(255, 255, 255, 0.68)",
    "rgba(255, 255, 255, 0.94)",
  ];

  return (
    <div
      style={{
        padding: "24px 48px 64px",
        maxWidth: 1120,
        width: "100%",
        margin: "0 auto",
        display: "flex",
        flexDirection: "column",
        gap: 20,
      }}
    >
      {/* Header */}
      <div>
        <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.1em", color: "#71717a", fontWeight: 600 }}>
          Discovery
        </div>
        <h1 className="font-display" style={{ margin: "4px 0 4px", fontSize: 28, fontWeight: 700, letterSpacing: "-0.02em", color: "#fafafa" }}>
          Telemetry
        </h1>
        <p style={{ margin: 0, fontSize: 13.5, color: "#a1a1aa" }}>
          Measured activity across your entire library and play history.
        </p>
      </div>

      {/* Top Metrics Strip */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))", gap: 12 }}>
        {[
          { label: "Total Playtime", value: formatPlaytime(stats.total_playtime_seconds) },
          { label: "Library", value: `${stats.total_games} Games`, sub: `${stats.installed_count} installed` },
          { label: "Completed", value: String(stats.completed_count) },
          { label: "Launches", value: String(stats.total_launches) },
          { label: "Avg Rating", value: stats.avg_rating ? `${stats.avg_rating}/10` : "—" },
        ].map((card) => (
          <div
            key={card.label}
            style={{
              borderRadius: 14,
              border: "1px solid rgba(255, 255, 255, 0.07)",
              background: "rgba(255, 255, 255, 0.025)",
              padding: "16px 18px",
            }}
          >
            <div style={{ fontSize: 10.5, color: "#71717a", textTransform: "uppercase", letterSpacing: "0.09em", fontWeight: 600 }}>
              {card.label}
            </div>
            <div className="font-display" style={{ fontSize: 25, fontWeight: 600, color: "#ffffff", fontVariantNumeric: "tabular-nums", marginTop: 6 }}>
              {card.value}
            </div>
            {card.sub && <div style={{ fontSize: 11.5, color: "#a1a1aa", marginTop: 3 }}>{card.sub}</div>}
          </div>
        ))}
      </div>

      {/* GitHub-Style Activity Calendar + Status Breakdown */}
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.5fr) minmax(0, 1fr)", gap: 14 }}>
        <div
          style={{
            borderRadius: 14,
            border: "1px solid rgba(255, 255, 255, 0.07)",
            background: "rgba(255, 255, 255, 0.025)",
            padding: 20,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
            <span style={{ fontSize: 11.5, textTransform: "uppercase", letterSpacing: "0.09em", color: "#a1a1aa", fontWeight: 600 }}>
              Activity Calendar
            </span>
            <span style={{ fontSize: 11.5, color: "#71717a" }}>{calendar.rangeLabel}</span>
          </div>

          <div className="no-scrollbar" style={{ overflowX: "auto", paddingBottom: 4 }}>
            <div style={{ width: "max-content" }}>
              {/* Month / Year Labels */}
              <div style={{ position: "relative", height: 16, marginLeft: 36, marginBottom: 6 }}>
                {calendar.monthLabels.map((m) => (
                  <span
                    key={`${m.weekIndex}-${m.label}`}
                    style={{
                      position: "absolute",
                      left: m.weekIndex * 16.5,
                      top: 0,
                      fontSize: 10.5,
                      fontWeight: 500,
                      color: "#a1a1aa",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {m.label}
                  </span>
                ))}
              </div>

              <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                <div
                  style={{
                    width: 28,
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
                  {["", "Mon", "", "Wed", "", "Fri", ""].map((d, i) => (
                    <span key={i}>{d}</span>
                  ))}
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: `repeat(${calendar.weeks.length}, 13px)`,
                    gap: 3.5,
                  }}
                >
                  {calendar.weeks.map((week, wIdx) => (
                    <div key={wIdx} style={{ display: "grid", gridTemplateRows: "repeat(7, 13px)", gap: 3.5 }}>
                      {week.map((cell, dIdx) => {
                        const isSelected = Boolean(cell.dateKey && selectedDayKey === cell.dateKey);
                        return (
                          <button
                            key={`${wIdx}-${dIdx}`}
                            type="button"
                            disabled={!cell.dateKey}
                            title={cell.label}
                            onClick={() => {
                              if (!cell.dateKey) return;
                              setSelectedDayKey((cur) => (cur === cell.dateKey ? null : cell.dateKey));
                            }}
                            style={{
                              width: 13,
                              height: 13,
                              padding: 0,
                              border: "none",
                              borderRadius: 2.5,
                              cursor: cell.dateKey ? "pointer" : "default",
                              background: cell.dateKey ? levelColors[cell.level] : "transparent",
                              outline: isSelected
                                ? "1.5px solid #ffffff"
                                : cell.dateKey
                                  ? "1px solid rgba(255,255,255,0.04)"
                                  : "none",
                              outlineOffset: isSelected ? 1 : -1,
                              transition: "outline-color 120ms ease, transform 120ms ease",
                            }}
                          />
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div style={{ marginTop: 10, display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11, color: "#71717a" }}>
            <span>Click any day to inspect sessions</span>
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
                    outline: "1px solid rgba(255,255,255,0.05)",
                    outlineOffset: -1,
                    display: "inline-block",
                  }}
                />
              ))}
              <span>More</span>
            </div>
          </div>

          {selectedDayKey && (() => {
            const daySessions = sessionsByDate.get(selectedDayKey) || [];
            const daySec = stats.daily_seconds?.[selectedDayKey] || 0;
            const parsedDate = new Date(`${selectedDayKey}T12:00:00`);
            const dateHeading = Number.isNaN(parsedDate.getTime())
              ? selectedDayKey
              : parsedDate.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
            return (
              <div
                style={{
                  marginTop: 14,
                  padding: "12px 14px",
                  borderRadius: 10,
                  background: "rgba(255,255,255,0.03)",
                  border: "1px solid rgba(255,255,255,0.09)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
                    <span style={{ fontSize: 12.5, fontWeight: 600, color: "#fafafa" }}>{dateHeading}</span>
                    <span style={{ fontSize: 11.5, color: "#a1a1aa", fontVariantNumeric: "tabular-nums" }}>
                      {daySec > 0 ? `${formatPlaytime(daySec)} total` : "No playtime"}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedDayKey(null)}
                    style={{
                      background: "transparent",
                      border: "none",
                      color: "#a1a1aa",
                      cursor: "pointer",
                      padding: 2,
                      display: "flex",
                    }}
                    title="Close Day Inspector"
                  >
                    <X size={14} />
                  </button>
                </div>

                {daySessions.length === 0 ? (
                  <div style={{ fontSize: 12, color: "#71717a" }}>
                    No recorded sessions on this date.
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {daySessions.map((s) => {
                      const targetGame = gameById.get(s.game_id);
                      const timeRange =
                        s.started_at && s.ended_at
                          ? `${formatClockTime(s.started_at)} – ${formatClockTime(s.ended_at)}`
                          : s.started_at
                            ? formatClockTime(s.started_at)
                            : "";
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => {
                            if (targetGame) onSelectGame(targetGame);
                          }}
                          style={{
                            border: "1px solid rgba(255,255,255,0.06)",
                            background: "rgba(0,0,0,0.28)",
                            borderRadius: 8,
                            padding: "8px 10px",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 10,
                            color: "#fafafa",
                            cursor: targetGame ? "pointer" : "default",
                            textAlign: "left",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                            {s.cover_path && (
                              <img
                                src={mediaUrl(s.cover_path)}
                                alt={s.game_title || ""}
                                style={{ width: 26, height: 34, borderRadius: 4, objectFit: "cover", flexShrink: 0 }}
                              />
                            )}
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: 12.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {s.game_title || `Game #${s.game_id}`}
                              </div>
                              <div style={{ fontSize: 11, color: "#71717a", fontVariantNumeric: "tabular-nums" }}>
                                {timeRange}
                                {s.note ? ` · ${s.note}` : ""}
                              </div>
                            </div>
                          </div>
                          <span style={{ fontSize: 12, fontWeight: 600, color: "#e4e4e7", fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>
                            {formatPlaytime(s.duration_seconds)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}
        </div>

        <div
          style={{
            borderRadius: 14,
            border: "1px solid rgba(255, 255, 255, 0.07)",
            background: "rgba(255, 255, 255, 0.025)",
            padding: 20,
          }}
        >
          <div style={{ fontSize: 11.5, textTransform: "uppercase", letterSpacing: "0.09em", color: "#a1a1aa", fontWeight: 600, marginBottom: 14 }}>
            Status Breakdown
          </div>
          {Object.entries(stats.status_counts).length === 0 ? (
            <div style={{ fontSize: 12.5, color: "#71717a" }}>No games yet.</div>
          ) : (() => {
            const entries = Object.entries(stats.status_counts).sort(
              (a, b) => (STATUS_META[a[0]]?.order ?? 99) - (STATUS_META[b[0]]?.order ?? 99) || b[1] - a[1]
            );
            const totalStatusGames = entries.reduce((acc, [, c]) => acc + c, 0) || 1;
            return (
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                {/* Proportional Segmented Bar */}
                <div
                  style={{
                    height: 8,
                    borderRadius: 999,
                    background: "rgba(255,255,255,0.05)",
                    overflow: "hidden",
                    display: "flex",
                    gap: 2,
                  }}
                >
                  {entries.map(([status, count]) => {
                    const pct = (count / totalStatusGames) * 100;
                    const color = STATUS_META[status]?.color || "rgba(255,255,255,0.4)";
                    return (
                      <div
                        key={status}
                        title={`${status}: ${count} (${Math.round(pct)}%)`}
                        style={{
                          width: `${pct}%`,
                          height: "100%",
                          background: color,
                          minWidth: count > 0 ? 4 : 0,
                        }}
                      />
                    );
                  })}
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
                  {entries.map(([status, count]) => {
                    const pct = Math.round((count / totalStatusGames) * 100);
                    const color = STATUS_META[status]?.color || "rgba(255,255,255,0.4)";
                    return (
                      <div key={status} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ width: 7, height: 7, borderRadius: "50%", background: color, flexShrink: 0 }} />
                          <span style={{ color: "#d4d4d8", fontWeight: 500 }}>{status}</span>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ fontSize: 11.5, color: "#71717a", fontVariantNumeric: "tabular-nums" }}>
                            {pct}%
                          </span>
                          <span
                            style={{
                              padding: "2px 9px",
                              borderRadius: 999,
                              background: "rgba(255,255,255,0.06)",
                              border: "1px solid rgba(255,255,255,0.08)",
                              fontSize: 11.5,
                              fontWeight: 600,
                              fontVariantNumeric: "tabular-nums",
                              color: "#ffffff",
                            }}
                          >
                            {count}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </div>
      </div>

      {/* Most Played + Hours by Genre */}
      <div style={{ display: "grid", gridTemplateColumns: "1.1fr 0.9fr", gap: 14 }}>
        <div
          style={{
            borderRadius: 14,
            border: "1px solid rgba(255, 255, 255, 0.07)",
            background: "rgba(255, 255, 255, 0.025)",
            padding: 20,
          }}
        >
          <div style={{ fontSize: 11.5, textTransform: "uppercase", letterSpacing: "0.09em", color: "#a1a1aa", fontWeight: 600, marginBottom: 14 }}>
            Most Played
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {stats.top_played.length === 0 ? (
              <div style={{ color: "#71717a", fontSize: 12.5 }}>No playtime logged yet.</div>
            ) : (
              stats.top_played.map((g) => (
                <button
                  key={g.id}
                  onClick={() => onSelectGame(g)}
                  style={{
                    border: "1px solid rgba(255,255,255,0.06)",
                    background: "rgba(255,255,255,0.02)",
                    borderRadius: 10,
                    padding: "9px 12px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    color: "#fff",
                    cursor: "pointer",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    {g.cover_path && (
                      <img src={mediaUrl(g.cover_path)} alt={g.title} style={{ width: 32, height: 32, borderRadius: 6, objectFit: "cover" }} />
                    )}
                    <span style={{ fontWeight: 600, fontSize: 13 }}>{g.title}</span>
                  </div>
                  <span style={{ fontSize: 12.5, color: "#a1a1aa", fontVariantNumeric: "tabular-nums" }}>
                    {formatPlaytime(g.playtime_seconds)}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        <div
          style={{
            borderRadius: 14,
            border: "1px solid rgba(255, 255, 255, 0.07)",
            background: "rgba(255, 255, 255, 0.025)",
            padding: 20,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 14 }}>
            <span style={{ fontSize: 11.5, textTransform: "uppercase", letterSpacing: "0.09em", color: "#a1a1aa", fontWeight: 600 }}>
              Genres Played
            </span>
            {Object.entries(stats.genre_hours).length > 0 && (
              <span style={{ fontSize: 11, color: "#e4e4e7", fontWeight: 500 }}>
                Top: {Object.entries(stats.genre_hours)[0][0]}
              </span>
            )}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {Object.entries(stats.genre_hours).length === 0 ? (
              <div style={{ color: "#71717a", fontSize: 12.5 }}>Sync IGDB or add genres to view breakdown.</div>
            ) : (
              Object.entries(stats.genre_hours).map(([genre, hrs], idx) => (
                <div key={genre}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 5 }}>
                    <span style={{ color: idx === 0 ? "#ffffff" : "#e4e4e7", fontWeight: idx === 0 ? 600 : 500 }}>
                      {genre}
                    </span>
                    <span style={{ color: "#a1a1aa", fontVariantNumeric: "tabular-nums" }}>{hrs} hrs</span>
                  </div>
                  <div style={{ height: 5, borderRadius: 999, background: "rgba(255,255,255,0.06)", overflow: "hidden" }}>
                    <div
                      style={{
                        width: `${Math.max(4, (hrs / maxGenreHours) * 100)}%`,
                        height: "100%",
                        borderRadius: 999,
                        background: idx === 0 ? "#ffffff" : "rgba(255,255,255,0.65)",
                      }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Studios Played */}
      <div
        style={{
          borderRadius: 14,
          border: "1px solid rgba(255, 255, 255, 0.07)",
          background: "rgba(255, 255, 255, 0.025)",
          padding: 20,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 14, flexWrap: "wrap", gap: 8 }}>
          <span style={{ fontSize: 11.5, textTransform: "uppercase", letterSpacing: "0.09em", color: "#a1a1aa", fontWeight: 600 }}>
            Studios Played
          </span>
          {studioStats.top && (
            <span style={{ fontSize: 11.5, color: "#e4e4e7", fontWeight: 500 }}>
              Most Played: {studioStats.top.studio} ({studioStats.top.hours} hrs across {studioStats.top.count} title{studioStats.top.count > 1 ? "s" : ""})
            </span>
          )}
        </div>
        {studioStats.list.length === 0 ? (
          <div style={{ color: "#71717a", fontSize: 12.5 }}>
            Add developer metadata and log playtime to see which studios you play most.
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "12px 24px" }}>
            {studioStats.list.map((s, idx) => (
              <div key={s.studio}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 5 }}>
                  <span style={{ color: idx === 0 ? "#ffffff" : "#e4e4e7", fontWeight: idx === 0 ? 600 : 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {s.studio} <span style={{ color: "#71717a", fontSize: 11 }}>({s.count})</span>
                  </span>
                  <span style={{ color: "#a1a1aa", fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>{s.hours} hrs</span>
                </div>
                <div style={{ height: 5, borderRadius: 999, background: "rgba(255,255,255,0.06)", overflow: "hidden" }}>
                  <div
                    style={{
                      width: `${Math.max(4, (s.hours / studioStats.maxHours) * 100)}%`,
                      height: "100%",
                      borderRadius: 999,
                      background: idx === 0 ? "#ffffff" : "rgba(255,255,255,0.65)",
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 24-Hour Play Clock + Session Depth */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        <div
          style={{
            borderRadius: 14,
            border: "1px solid rgba(255, 255, 255, 0.07)",
            background: "rgba(255, 255, 255, 0.025)",
            padding: 20,
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <span style={{ fontSize: 11.5, textTransform: "uppercase", letterSpacing: "0.09em", color: "#a1a1aa", fontWeight: 600 }}>
              24-Hour Play Clock
            </span>
            <span style={{ fontSize: 11.5, color: "#e4e4e7", fontWeight: 500 }}>
              {playClock.totalSec > 0
                ? `${playClock.rhythm} · Peak ${String(playClock.peakHour).padStart(2, "0")}:00`
                : "No sessions yet"}
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 20, flexWrap: "wrap" }}>
            <svg width="164" height="164" viewBox="0 0 164 164" style={{ flexShrink: 0 }}>
              <circle cx="82" cy="82" r="68" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
              <circle cx="82" cy="82" r="46" fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="1" />
              <circle cx="82" cy="82" r="24" fill="rgba(255,255,255,0.02)" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
              {playClock.hours.map((sec, h) => {
                const angle = ((h / 24) * Math.PI * 2) - Math.PI / 2;
                const innerR = 26;
                const ratio = playClock.totalSec > 0 ? sec / playClock.maxSec : 0;
                const outerR = innerR + 6 + ratio * 36;
                const x1 = 82 + Math.cos(angle) * innerR;
                const y1 = 82 + Math.sin(angle) * innerR;
                const x2 = 82 + Math.cos(angle) * outerR;
                const y2 = 82 + Math.sin(angle) * outerR;
                const hitX2 = 82 + Math.cos(angle) * 68;
                const hitY2 = 82 + Math.sin(angle) * 68;
                const active = hoveredHour === h;
                return (
                  <g
                    key={h}
                    style={{ cursor: "pointer" }}
                    onMouseEnter={() => setHoveredHour(h)}
                    onMouseLeave={() => setHoveredHour(null)}
                  >
                    <line x1={x1} y1={y1} x2={hitX2} y2={hitY2} stroke="transparent" strokeWidth={12} />
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={
                        active
                          ? "#ffffff"
                          : sec > 0
                            ? `rgba(255,255,255,${0.28 + ratio * 0.72})`
                            : "rgba(255,255,255,0.08)"
                      }
                      strokeWidth={active ? 6 : 4.5}
                      strokeLinecap="round"
                      style={{ transition: "stroke 120ms ease" }}
                    />
                  </g>
                );
              })}
              <text x="82" y="11" textAnchor="middle" fill="#71717a" fontSize="9" fontWeight="600">00</text>
              <text x="155" y="85" textAnchor="middle" fill="#71717a" fontSize="9" fontWeight="600">06</text>
              <text x="82" y="159" textAnchor="middle" fill="#71717a" fontSize="9" fontWeight="600">12</text>
              <text x="9" y="85" textAnchor="middle" fill="#71717a" fontSize="9" fontWeight="600">18</text>
              <text x="82" y="80" textAnchor="middle" fill="#fafafa" fontSize="10.5" fontWeight="600">
                {hoveredHour !== null
                  ? `${String(hoveredHour).padStart(2, "0")}:00`
                  : playClock.totalSec > 0
                    ? `${String(playClock.peakHour).padStart(2, "0")}:00`
                    : "—"}
              </text>
              <text x="82" y="93" textAnchor="middle" fill="#a1a1aa" fontSize="9">
                {hoveredHour !== null
                  ? formatPlaytime(playClock.hours[hoveredHour] || 0)
                  : playClock.totalSec > 0
                    ? formatPlaytime(playClock.hours[playClock.peakHour] || 0)
                    : "0m"}
              </text>
            </svg>

            <div style={{ flex: 1, minWidth: 150, display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ fontSize: 12.5, color: "#d4d4d8", lineHeight: 1.55 }}>
                {playClock.totalSec > 0
                  ? `Peak window at ${String(playClock.peakHour).padStart(2, "0")}:00 (${formatPlaytime(
                      playClock.hours[playClock.peakHour] || 0
                    )}) across ${formatPlaytime(playClock.totalSec)} total tracked.`
                  : "Launch games through Ascend to map your circadian play rhythm."}
              </div>
              <div style={{ fontSize: 11.5, color: "#71717a" }}>
                Hover any spoke to inspect exact hours played at that time of day.
              </div>
            </div>
          </div>
        </div>

        <div
          style={{
            borderRadius: 14,
            border: "1px solid rgba(255, 255, 255, 0.07)",
            background: "rgba(255, 255, 255, 0.025)",
            padding: 20,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            gap: 14,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <span style={{ fontSize: 11.5, textTransform: "uppercase", letterSpacing: "0.09em", color: "#a1a1aa", fontWeight: 600 }}>
              Session Depth
            </span>
            <span style={{ fontSize: 11.5, color: "#a1a1aa", fontVariantNumeric: "tabular-nums" }}>
              {stats.session_depth?.avg_seconds
                ? `Avg ${formatPlaytime(stats.session_depth.avg_seconds)} / run`
                : "No runs yet"}
            </span>
          </div>

          {(() => {
            const depth = stats.session_depth || { quick: 0, standard: 0, deep: 0, avg_seconds: 0, total_sessions: 0 };
            const total = depth.total_sessions || 0;
            const tiers = [
              { label: "Quick Check-in", sub: "< 30m", count: depth.quick, color: "rgba(255,255,255,0.34)" },
              { label: "Standard Run", sub: "30m – 2h", count: depth.standard, color: "rgba(255,255,255,0.62)" },
              { label: "Deep Dive", sub: "2h+", count: depth.deep, color: "#ffffff" },
            ];
            return total === 0 ? (
              <div style={{ fontSize: 12.5, color: "#71717a" }}>
                Play sessions will automatically classify into Quick, Standard, and Deep Dive runs.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div style={{ width: "100%", height: 8, borderRadius: 999, background: "rgba(255,255,255,0.05)", overflow: "hidden", display: "flex", gap: 2 }}>
                  {tiers
                    .filter((t) => t.count > 0)
                    .map((t) => (
                      <div
                        key={t.label}
                        style={{
                          flex: t.count,
                          height: "100%",
                          background: t.color,
                        }}
                      />
                    ))}
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {tiers.map((t) => {
                    const pct = Math.round((t.count / total) * 100);
                    return (
                      <div key={t.label} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ width: 7, height: 7, borderRadius: "50%", background: t.color }} />
                          <span style={{ color: "#e4e4e7", fontWeight: 500 }}>{t.label}</span>
                          <span style={{ fontSize: 11.5, color: "#71717a" }}>{t.sub}</span>
                        </div>
                        <span style={{ fontSize: 12, color: "#a1a1aa", fontVariantNumeric: "tabular-nums" }}>
                          {t.count} · {pct}%
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </div>
      </div>

      {/* You vs. The Critics (Taste Divergence) */}
      <div
        style={{
          borderRadius: 14,
          border: "1px solid rgba(255, 255, 255, 0.07)",
          background: "rgba(255, 255, 255, 0.025)",
          padding: 20,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 14, flexWrap: "wrap", gap: 8 }}>
          <span style={{ fontSize: 11.5, textTransform: "uppercase", letterSpacing: "0.09em", color: "#a1a1aa", fontWeight: 600 }}>
            You vs. The Critics (IGDB)
          </span>
          <span style={{ fontSize: 12, color: "#a1a1aa" }}>
            {criticDivergence.avgDelta != null
              ? `Mean divergence: ${criticDivergence.avgDelta >= 0 ? "+" : ""}${criticDivergence.avgDelta.toFixed(2)} across ${criticDivergence.points.length} games`
              : "Rate games with IGDB scores to compare taste"}
          </span>
        </div>

        {criticDivergence.points.length === 0 ? (
          <div style={{ fontSize: 12.5, color: "#71717a" }}>
            No games have both a personal rating and an IGDB critic score yet.
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.25fr) minmax(0, 1fr)", gap: 18, alignItems: "center" }}>
            <div style={{ position: "relative" }}>
              <svg width="100%" viewBox="0 0 320 200" style={{ display: "block", overflow: "visible" }}>
                {/* Grid & Consensus Diagonal */}
                {[2, 4, 6, 8, 10].map((v) => {
                  const x = 32 + (v / 10) * 268;
                  const y = 172 - (v / 10) * 150;
                  return (
                    <g key={v}>
                      <line x1={x} y1={22} x2={x} y2={172} stroke="rgba(255,255,255,0.05)" strokeWidth="1" />
                      <line x1={32} y1={y} x2={300} y2={y} stroke="rgba(255,255,255,0.05)" strokeWidth="1" />
                      <text x={x} y={186} textAnchor="middle" fill="#71717a" fontSize="9">{v}</text>
                      <text x={24} y={y + 3} textAnchor="end" fill="#71717a" fontSize="9">{v}</text>
                    </g>
                  );
                })}
                <line x1={32} y1={172} x2={300} y2={22} stroke="rgba(255,255,255,0.22)" strokeDasharray="4 4" strokeWidth="1" />
                <text x={166} y={198} textAnchor="middle" fill="#71717a" fontSize="9.5">IGDB Critic Score →</text>
                <text x={10} y={98} textAnchor="middle" fill="#71717a" fontSize="9.5" transform="rotate(-90 10 98)">Your Rating →</text>

                {criticDivergence.points.map(({ game, you, critic, delta }) => {
                  const cx = 32 + (Math.min(10, Math.max(0, critic)) / 10) * 268;
                  const cy = 172 - (Math.min(10, Math.max(0, you)) / 10) * 150;
                  const isHovered = hoveredDivGame?.id === game.id;
                  const fill = delta >= 0.6 ? "#4ade80" : delta <= -0.6 ? "#f87171" : "#ffffff";
                  return (
                    <circle
                      key={game.id}
                      cx={cx}
                      cy={cy}
                      r={isHovered ? 6 : 4.2}
                      fill={fill}
                      fillOpacity={isHovered ? 1 : 0.82}
                      stroke={isHovered ? "#ffffff" : "rgba(0,0,0,0.6)"}
                      strokeWidth={isHovered ? 1.5 : 1}
                      style={{ cursor: "pointer", transition: "r 120ms ease" }}
                      onMouseEnter={() => setHoveredDivGame(game)}
                      onMouseLeave={() => setHoveredDivGame(null)}
                      onClick={() => onSelectGame(game)}
                    >
                      <title>{`${game.title} — You: ${you}/10 vs IGDB: ${critic}/10 (${delta >= 0 ? "+" : ""}${delta})`}</title>
                    </circle>
                  );
                })}
              </svg>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {hoveredDivGame && (() => {
                const pt = criticDivergence.points.find((p) => p.game.id === hoveredDivGame.id);
                if (!pt) return null;
                return (
                  <div style={{ padding: "10px 12px", borderRadius: 10, background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.14)" }}>
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: "#fff" }}>{pt.game.title}</div>
                    <div style={{ fontSize: 11.5, color: "#d4d4d8", marginTop: 2 }}>
                      You: {pt.you}/10 · IGDB: {pt.critic}/10 ({pt.delta >= 0 ? "+" : ""}{pt.delta})
                    </div>
                  </div>
                );
              })()}

              {criticDivergence.sleeperGem && (
                <button
                  type="button"
                  onClick={() => onSelectGame(criticDivergence.sleeperGem!.game)}
                  style={{
                    padding: "11px 13px",
                    borderRadius: 10,
                    background: "rgba(74, 222, 128, 0.06)",
                    border: "1px solid rgba(74, 222, 128, 0.2)",
                    textAlign: "left",
                    color: "#fafafa",
                    cursor: "pointer",
                  }}
                >
                  <div style={{ fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.08em", color: "#4ade80", fontWeight: 600 }}>
                    Sleeper Gem ({criticDivergence.sleeperGem.delta >= 0 ? "+" : ""}{criticDivergence.sleeperGem.delta})
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 600, marginTop: 3 }}>{criticDivergence.sleeperGem.game.title}</div>
                  <div style={{ fontSize: 11.5, color: "#a1a1aa", marginTop: 2 }}>
                    You {criticDivergence.sleeperGem.you}/10 vs. IGDB {criticDivergence.sleeperGem.critic}/10
                  </div>
                </button>
              )}

              {criticDivergence.consensusMiss && criticDivergence.consensusMiss.game.id !== criticDivergence.sleeperGem?.game.id && (
                <button
                  type="button"
                  onClick={() => onSelectGame(criticDivergence.consensusMiss!.game)}
                  style={{
                    padding: "11px 13px",
                    borderRadius: 10,
                    background: "rgba(248, 113, 113, 0.06)",
                    border: "1px solid rgba(248, 113, 113, 0.2)",
                    textAlign: "left",
                    color: "#fafafa",
                    cursor: "pointer",
                  }}
                >
                  <div style={{ fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.08em", color: "#f87171", fontWeight: 600 }}>
                    Consensus Miss ({criticDivergence.consensusMiss.delta >= 0 ? "+" : ""}{criticDivergence.consensusMiss.delta})
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 600, marginTop: 3 }}>{criticDivergence.consensusMiss.game.title}</div>
                  <div style={{ fontSize: 11.5, color: "#a1a1aa", marginTop: 2 }}>
                    You {criticDivergence.consensusMiss.you}/10 vs. IGDB {criticDivergence.consensusMiss.critic}/10
                  </div>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Completion Playtime vs. General Hours (excludes 0h completed games) */}
      <div
        style={{
          borderRadius: 14,
          border: "1px solid rgba(255, 255, 255, 0.07)",
          background: "rgba(255, 255, 255, 0.025)",
          padding: 20,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 14, flexWrap: "wrap", gap: 8 }}>
          <span style={{ fontSize: 11.5, textTransform: "uppercase", letterSpacing: "0.09em", color: "#a1a1aa", fontWeight: 600 }}>
            Completion Playtime vs. General Hours
          </span>
          <span style={{ fontSize: 12, color: "#a1a1aa" }}>
            {completionPace.avgDiffPct != null
              ? `${completionPace.avgDiffPct >= 0 ? "+" : ""}${completionPace.avgDiffPct}% avg vs. typical (${completionPace.items.length} timed completion${completionPace.items.length > 1 ? "s" : ""})`
              : "Complete games with logged hours to compare"}
          </span>
        </div>

        {completionPace.items.length === 0 ? (
          <div style={{ fontSize: 12.5, color: "#71717a" }}>
            No completed games with logged playtime yet (0-hour entries are excluded).
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 12 }}>
            {completionPace.items.map(({ game, actual, general, isCustom, diffPct }) => {
              const faster = diffPct < 0;
              return (
                <button
                  key={game.id}
                  type="button"
                  onClick={() => onSelectGame(game)}
                  style={{
                    padding: "12px 14px",
                    borderRadius: 10,
                    background: "rgba(0,0,0,0.28)",
                    border: "1px solid rgba(255,255,255,0.06)",
                    textAlign: "left",
                    color: "#fafafa",
                    cursor: "pointer",
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
                    <span style={{ fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {game.title}
                    </span>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        color: faster ? "#60a5fa" : "#4ade80",
                        flexShrink: 0,
                      }}
                    >
                      {diffPct >= 0 ? `+${diffPct}% deeper` : `${Math.abs(diffPct)}% faster`}
                    </span>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11 }}>
                      <span style={{ width: 52, color: "#e4e4e7" }}>You</span>
                      <div style={{ flex: 1, height: 5, borderRadius: 999, background: "rgba(255,255,255,0.06)", overflow: "hidden" }}>
                        <div style={{ width: `${Math.max(4, (actual / completionPace.maxHours) * 100)}%`, height: "100%", borderRadius: 999, background: "#ffffff" }} />
                      </div>
                      <span style={{ width: 42, textAlign: "right", color: "#ffffff", fontVariantNumeric: "tabular-nums" }}>{actual}h</span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11 }}>
                      <span style={{ width: 52, color: "#71717a" }}>{isCustom ? "Target" : "~Typical"}</span>
                      <div style={{ flex: 1, height: 5, borderRadius: 999, background: "rgba(255,255,255,0.06)", overflow: "hidden" }}>
                        <div style={{ width: `${Math.max(4, (general / completionPace.maxHours) * 100)}%`, height: "100%", borderRadius: 999, background: "rgba(255,255,255,0.34)" }} />
                      </div>
                      <span style={{ width: 42, textAlign: "right", color: "#a1a1aa", fontVariantNumeric: "tabular-nums" }}>{general}h</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Backlog Gravity & Next-World Oracle */}
      {(oracle.unfinished.length > 0 || oracle.backlogMatches.length > 0) && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
          <div
            style={{
              borderRadius: 14,
              border: "1px solid rgba(255, 255, 255, 0.07)",
              background: "rgba(255, 255, 255, 0.025)",
              padding: 20,
            }}
          >
            <div style={{ fontSize: 11.5, textTransform: "uppercase", letterSpacing: "0.09em", color: "#a1a1aa", fontWeight: 600, marginBottom: 12 }}>
              Unfinished Momentum
            </div>
            {oracle.unfinished.length === 0 ? (
              <div style={{ fontSize: 12.5, color: "#71717a" }}>No paused runs with logged playtime.</div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {oracle.unfinished.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => onSelectGame(g)}
                    style={{
                      border: "1px solid rgba(255,255,255,0.06)",
                      background: "rgba(255,255,255,0.02)",
                      borderRadius: 10,
                      padding: "9px 12px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                      color: "#fff",
                      cursor: "pointer",
                      textAlign: "left",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                      {g.cover_path && (
                        <img src={mediaUrl(g.cover_path)} alt={g.title} style={{ width: 30, height: 40, borderRadius: 5, objectFit: "cover", flexShrink: 0 }} />
                      )}
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {g.title}
                        </div>
                        <div style={{ fontSize: 11, color: "#a1a1aa", marginTop: 2 }}>
                          {formatPlaytime(g.playtime_seconds)} invested{g.last_played_at ? ` · Last ${formatRelativeDate(g.last_played_at)}` : ""}
                        </div>
                      </div>
                    </div>
                    <span style={{ fontSize: 11, color: "#60a5fa", fontWeight: 600, flexShrink: 0 }}>Resume</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div
            style={{
              borderRadius: 14,
              border: "1px solid rgba(255, 255, 255, 0.07)",
              background: "rgba(255, 255, 255, 0.025)",
              padding: 20,
            }}
          >
            <div style={{ fontSize: 11.5, textTransform: "uppercase", letterSpacing: "0.09em", color: "#a1a1aa", fontWeight: 600, marginBottom: 12 }}>
              Next-World Oracle (Backlog Match)
            </div>
            {oracle.backlogMatches.length === 0 ? (
              <div style={{ fontSize: 12.5, color: "#71717a" }}>No Backlog titles to recommend yet.</div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {oracle.backlogMatches.map(({ game: g, matchedTags }) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => onSelectGame(g)}
                    style={{
                      border: "1px solid rgba(255,255,255,0.06)",
                      background: "rgba(255,255,255,0.02)",
                      borderRadius: 10,
                      padding: "9px 12px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                      color: "#fff",
                      cursor: "pointer",
                      textAlign: "left",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                      {g.cover_path && (
                        <img src={mediaUrl(g.cover_path)} alt={g.title} style={{ width: 30, height: 40, borderRadius: 5, objectFit: "cover", flexShrink: 0 }} />
                      )}
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {g.title}
                        </div>
                        <div style={{ fontSize: 11, color: "#a1a1aa", marginTop: 2 }}>
                          {matchedTags.length > 0 ? `Matches ${matchedTags.join(" · ")}` : g.developer || "From your backlog"}
                        </div>
                      </div>
                    </div>
                    <span style={{ fontSize: 11, color: "#a1a1aa", fontWeight: 600, flexShrink: 0 }}>Inspect</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Recent Sessions */}
      <div
        style={{
          borderRadius: 14,
          border: "1px solid rgba(255, 255, 255, 0.07)",
          background: "rgba(255, 255, 255, 0.025)",
          padding: 20,
        }}
      >
        <div style={{ fontSize: 11.5, textTransform: "uppercase", letterSpacing: "0.09em", color: "#a1a1aa", fontWeight: 600, marginBottom: 14 }}>
          Recent Sessions
        </div>
        {stats.recent_sessions.length === 0 ? (
          <div style={{ fontSize: 12.5, color: "#71717a" }}>No recorded sessions yet.</div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 10 }}>
            {stats.recent_sessions.slice(0, 12).map((s) => (
              <div
                key={s.id}
                style={{
                  padding: "10px 14px",
                  borderRadius: 10,
                  background: "rgba(255,255,255,0.02)",
                  border: "1px solid rgba(255,255,255,0.06)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  fontSize: 12.5,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, color: "#fafafa", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {s.game_title || `Game #${s.game_id}`}
                  </div>
                  <div style={{ fontSize: 11, color: "#71717a", marginTop: 2 }}>{formatRelativeDate(s.started_at)}</div>
                </div>
                <span style={{ fontWeight: 600, color: "#e4e4e7", fontVariantNumeric: "tabular-nums" }}>
                  {formatPlaytime(s.duration_seconds)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
