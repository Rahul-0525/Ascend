import { useEffect, useMemo, useState } from "react";
import { Award, Calendar, Sparkles } from "lucide-react";
import { api, mediaUrl } from "../api";
import type { Game, StatsSummary } from "../types";
import { formatPlaytime } from "../utils/format";

interface ChronicleViewProps {
  games: Game[];
  onSelectGame: (game: Game) => void;
}

interface EraGroup {
  key: string;
  label: string;
  games: Game[];
  totalSeconds: number;
  completedGames: Game[];
}

export function ChronicleView({ games, onSelectGame }: ChronicleViewProps) {
  const [stats, setStats] = useState<StatsSummary | null>(null);

  useEffect(() => {
    api.getStats().then(setStats).catch(() => {});
  }, []);

  const eras = useMemo(() => {
    const map = new Map<string, EraGroup>();

    const addGameToKey = (key: string, label: string, game: Game, seconds = 0, completed = false) => {
      let group = map.get(key);
      if (!group) {
        group = { key, label, games: [], totalSeconds: 0, completedGames: [] };
        map.set(key, group);
      }
      if (!group.games.some((g) => g.id === game.id)) {
        group.games.push(game);
      }
      group.totalSeconds += seconds;
      if (completed && !group.completedGames.some((g) => g.id === game.id)) {
        group.completedGames.push(game);
      }
    };

    const gameById = new Map(games.map((g) => [g.id, g]));

    for (const s of stats?.recent_sessions || []) {
      const g = gameById.get(s.game_id);
      if (!g || !s.started_at) continue;
      const d = new Date(s.started_at * 1000);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const label = d.toLocaleDateString(undefined, { month: "long", year: "numeric" });
      addGameToKey(key, label, g, s.duration_seconds || 0, false);
    }

    for (const g of games) {
      if (g.completed_at) {
        const d = new Date(g.completed_at * 1000);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
        const label = d.toLocaleDateString(undefined, { month: "long", year: "numeric" });
        addGameToKey(key, label, g, 0, true);
      } else if (g.completed_era) {
        addGameToKey(`era-${g.completed_era}`, g.completed_era, g, 0, g.status === "Completed" || g.status === "100%");
      } else if (g.last_played_at) {
        const d = new Date(g.last_played_at * 1000);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
        const label = d.toLocaleDateString(undefined, { month: "long", year: "numeric" });
        addGameToKey(key, label, g, 0, g.status === "Completed" || g.status === "100%");
      }
    }

    return Array.from(map.values()).sort((a, b) => b.key.localeCompare(a.key));
  }, [games, stats]);

  const completedWorlds = useMemo(
    () => games.filter((g) => g.status === "Completed" || g.status === "100%"),
    [games]
  );

  return (
    <div
      className="no-scrollbar"
      data-scroll-container="true"
      style={{
        flex: 1,
        overflowY: "auto",
        padding: "24px 48px 64px",
        maxWidth: 1120,
        width: "100%",
        margin: "0 auto",
      }}
    >
      <div style={{ marginBottom: 28 }}>
        <div style={{ fontSize: 11.5, textTransform: "uppercase", letterSpacing: "0.1em", color: "#71717a", fontWeight: 600 }}>
          Archive
        </div>
        <h1 className="font-display" style={{ margin: "4px 0 6px", fontSize: 28, fontWeight: 700, letterSpacing: "-0.02em", color: "#fafafa" }}>
          The Chronicle
        </h1>
        <p style={{ margin: 0, fontSize: 13.5, color: "#a1a1aa" }}>
          Chapters of your gaming history, completed worlds, and recorded eras.
        </p>
      </div>

      {eras.length === 0 ? (
        <div
          style={{
            padding: 40,
            borderRadius: 14,
            border: "1px solid rgba(255,255,255,0.08)",
            background: "rgba(255,255,255,0.02)",
            color: "#71717a",
            fontSize: 13.5,
          }}
        >
          Your timeline will take shape as you play sessions or add a Completed Era to your games.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 28, position: "relative", paddingLeft: 20, borderLeft: "1px solid rgba(255,255,255,0.08)" }}>
          {eras.map((era) => (
            <div key={era.key} style={{ position: "relative" }}>
              <div
                style={{
                  position: "absolute",
                  left: -25,
                  top: 6,
                  width: 9,
                  height: 9,
                  borderRadius: "50%",
                  background: "#ffffff",
                  boxShadow: "0 0 0 4px #09090b",
                }}
              />
              <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, marginBottom: 12, flexWrap: "wrap" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Calendar size={14} color="#a1a1aa" />
                  <h2 className="font-display" style={{ margin: 0, fontSize: 18, fontWeight: 600, color: "#fafafa" }}>
                    {era.label}
                  </h2>
                </div>
                <div style={{ fontSize: 12, color: "#71717a", display: "flex", gap: 12 }}>
                  <span>{era.games.length} {era.games.length === 1 ? "world" : "worlds"}</span>
                  {era.totalSeconds > 0 && <span>· {formatPlaytime(era.totalSeconds)} logged</span>}
                  {era.completedGames.length > 0 && <span>· {era.completedGames.length} completed</span>}
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 12 }}>
                {era.games.map((g) => (
                  <button
                    key={g.id}
                    onClick={() => onSelectGame(g)}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      padding: 10,
                      borderRadius: 10,
                      border: "1px solid rgba(255,255,255,0.07)",
                      background: "rgba(255,255,255,0.025)",
                      color: "#fafafa",
                      cursor: "pointer",
                      textAlign: "left",
                    }}
                  >
                    {g.cover_path ? (
                      <img
                        src={mediaUrl(g.cover_path)}
                        alt={g.title}
                        style={{ width: 44, height: 60, borderRadius: 6, objectFit: "cover", flexShrink: 0 }}
                      />
                    ) : (
                      <div style={{ width: 44, height: 60, borderRadius: 6, background: "#141418", flexShrink: 0 }} />
                    )}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {g.title}
                      </div>
                      <div style={{ fontSize: 11.5, color: "#71717a", marginTop: 3 }}>
                        {g.status}
                        {g.rating ? ` · ★ ${g.rating}/10` : ""}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {completedWorlds.length > 0 && (
        <div style={{ marginTop: 40, paddingTop: 26, borderTop: "1px solid rgba(255,255,255,0.06)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
            <Award size={15} color="#e4e4e7" />
            <h2 className="font-display" style={{ margin: 0, fontSize: 16, fontWeight: 600, color: "#fafafa" }}>
              Completed Worlds ({completedWorlds.length})
            </h2>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {completedWorlds.map((g) => (
              <button
                key={g.id}
                onClick={() => onSelectGame(g)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "6px 12px",
                  borderRadius: 999,
                  border: "1px solid rgba(255,255,255,0.1)",
                  background: "rgba(255,255,255,0.03)",
                  color: "#e4e4e7",
                  fontSize: 12.5,
                  cursor: "pointer",
                }}
              >
                <Sparkles size={11} color="#a1a1aa" />
                {g.title}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
