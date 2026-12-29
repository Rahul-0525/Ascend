import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Settings, X } from "lucide-react";
import type { AppSettings, Game, LauncherStatus } from "../types";
import { formatPlaytime, formatRelativeDate } from "../utils/format";
import { GameCard } from "./GameCard";

interface LibraryViewProps {
  games: Game[];
  allGamesCount: number;
  selectedIndex: number;
  waterfallKey?: number;
  onSelectIndex: (idx: number) => void;
  settings: AppSettings;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  showSearchBar: boolean;
  onCloseSearchBar: () => void;
  onLaunchGame: (game: Game) => void;
  onOpenDetails: (game: Game) => void;
  onOpenSettings: (section?: "profile" | "games" | "stats" | "appearance" | "apis") => void;
  launcherStatus: LauncherStatus;
}

export function LibraryView({
  games,
  allGamesCount,
  selectedIndex,
  waterfallKey = 0,
  onSelectIndex,
  settings,
  searchQuery,
  onSearchChange,
  showSearchBar,
  onCloseSearchBar,
  onLaunchGame,
  onOpenDetails,
  onOpenSettings,
  launcherStatus,
}: LibraryViewProps) {
  const shelfRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const selectedGame = games[selectedIndex] || null;

  useEffect(() => {
    if (showSearchBar) {
      setTimeout(() => searchInputRef.current?.focus(), 60);
    }
  }, [showSearchBar]);

  useEffect(() => {
    const container = shelfRef.current;
    if (!container) return;
    const child = container.children[selectedIndex] as HTMLElement | undefined;
    if (!child) return;

    // Keep enough horizontal breathing room so the 1.18x scaled selected card is never clipped at either edge
    const safeMargin = Math.max(72, Math.round((settings.card_scale || 1) * 126 * 0.14) + 54);
    const childLeft = child.offsetLeft;
    const childRight = childLeft + child.offsetWidth;
    const viewLeft = container.scrollLeft;
    const viewRight = viewLeft + container.clientWidth;

    if (childLeft - safeMargin < viewLeft) {
      container.scrollTo({
        left: Math.max(0, childLeft - safeMargin),
        behavior: "smooth",
      });
    } else if (childRight + safeMargin > viewRight) {
      container.scrollTo({
        left: Math.max(0, childRight + safeMargin - container.clientWidth),
        behavior: "smooth",
      });
    }
  }, [selectedIndex, games.length, settings.card_scale]);

  const tileSize = Math.round(126 * (settings.card_scale || 1));

  return (
    <div
      style={{
        flex: 1,
        position: "relative",
        zIndex: 10,
        display: "flex",
        flexDirection: "column",
        justifyContent: settings.shelf_position === "top" ? "flex-start" : "space-between",
        padding: "8px 0 0",
        minHeight: 0,
      }}
    >
      {/* Only render floating search input when toggled with Search / Y */}
      <div style={{ padding: "0 52px" }}>
        <AnimatePresence>
          {showSearchBar && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              style={{
                marginTop: 4,
                display: "flex",
                alignItems: "center",
                gap: 8,
                maxWidth: 380,
              }}
            >
              <input
                ref={searchInputRef}
                className="input-field"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Filter library..."
                style={{
                  background: "rgba(10, 12, 20, 0.78)",
                  backdropFilter: "blur(18px)",
                }}
              />
              <button
                className="btn-ghost"
                onClick={() => {
                  onSearchChange("");
                  onCloseSearchBar();
                }}
                style={{ padding: 9 }}
              >
                <X size={14} />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {allGamesCount === 0 ? (
        <div
          style={{
            flex: 1,
            display: "flex",
            alignItems: "flex-end",
            padding: "0 52px 56px",
          }}
        >
          <div style={{ maxWidth: 480 }}>
            <h1 className="font-display" style={{ fontSize: 38, margin: "0 0 10px", fontWeight: 700 }}>
              Your Library Is Empty
            </h1>
            <p style={{ color: "rgba(255,255,255,0.7)", fontSize: 14.5, lineHeight: 1.6, margin: "0 0 22px" }}>
              Keep your home screen pure. Open Settings to add installed games, log already-completed titles, scan folders, or import IGDB info.
            </p>
            <button className="btn-primary" onClick={() => onOpenSettings("games")}>
              <Settings size={15} />
              Open Library Manager
            </button>
          </div>
        </div>
      ) : games.length === 0 ? (
        <div style={{ flex: 1, display: "flex", alignItems: "flex-end", padding: "0 52px 60px", color: "rgba(255,255,255,0.65)", fontSize: 14 }}>
          No games match "{searchQuery}".
        </div>
      ) : (() => {
        const isTop = settings.shelf_position === "top";
        const isSquare = (settings.card_aspect || "portrait") === "square";
        const cardH = isSquare ? tileSize : Math.round(tileSize * 1.5);
        // Reserve enough vertical space for 1.18x bottom-anchored scale + -4px lift + shadow
        const topPad = Math.max(48, Math.round(cardH * 0.2) + 14);
        const botPad = isTop ? 56 : 36;
        const selectedTitleBar = selectedGame && (
          <AnimatePresence mode="wait">
            <motion.div
              key={selectedGame.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18 }}
              style={{
                display: "flex",
                alignItems: "baseline",
                gap: 14,
                paddingLeft: 52,
                paddingRight: 52,
                paddingTop: isTop ? 6 : 0,
                marginTop: isTop ? 0 : -4,
                minHeight: 34,
              }}
            >
              <span
                className="font-display"
                style={{
                  fontSize: settings.title_font_size ?? 22,
                  fontWeight: 600,
                  color: "#fff",
                  letterSpacing: "-0.01em",
                }}
              >
                {selectedGame.title}
              </span>

              <span style={{ fontSize: 12.5, color: "rgba(255,255,255,0.56)", fontWeight: 500 }}>
                {selectedGame.platform || "PC"}
                {" • "}
                {selectedGame.is_installed
                  ? launcherStatus.running && launcherStatus.game_id === selectedGame.id
                    ? "Running"
                    : "Ready to Play"
                  : selectedGame.status}
                {selectedGame.playtime_seconds > 0
                  ? ` • ${formatPlaytime(selectedGame.playtime_seconds)}`
                  : ""}
                {selectedGame.last_played_at
                  ? ` • Last ${formatRelativeDate(selectedGame.last_played_at)}`
                  : ""}
              </span>
            </motion.div>
          </AnimatePresence>
        );

        return (
          <div
            style={{
              marginTop: isTop ? 0 : "auto",
              paddingTop: isTop ? 4 : 0,
              paddingBottom: 4,
            }}
          >
            {isTop && selectedTitleBar}

            <div
              ref={shelfRef}
              className="no-scrollbar"
              style={{
                display: "flex",
                alignItems: "flex-end",
                gap: 24,
                overflowX: "auto",
                padding: `${topPad}px 52px ${botPad}px 52px`,
                scrollPaddingLeft: 76,
                scrollPaddingRight: 76,
              }}
            >
              {games.map((game, idx) => (
                <GameCard
                  key={game.id}
                  game={game}
                  index={idx}
                  waterfallKey={waterfallKey}
                  isFocused={idx === selectedIndex}
                  settings={settings}
                  size={tileSize}
                  onFocus={() => onSelectIndex(idx)}
                  onOpen={() => {
                    if (idx === selectedIndex) {
                      if (game.is_installed) onLaunchGame(game);
                      else onOpenDetails(game);
                    } else {
                      onSelectIndex(idx);
                    }
                  }}
                />
              ))}
            </div>

            {!isTop && selectedTitleBar}
          </div>
        );
      })()}
    </div>
  );
}
