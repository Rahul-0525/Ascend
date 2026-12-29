import { Disc3 } from "lucide-react";
import type { AppSettings, Game } from "../types";
import { mediaUrl } from "../api";
import { VectorDisc } from "./VectorIcons";

interface GameCardProps {
  game: Game;
  index?: number;
  waterfallKey?: number;
  isFocused: boolean;
  isReordering?: boolean;
  settings: AppSettings;
  size?: number;
  onFocus: () => void;
  onOpen: () => void;
}

export function GameCard({
  game,
  index = 0,
  waterfallKey = 0,
  isFocused,
  isReordering = false,
  settings,
  size = 126,
  onFocus,
  onOpen,
}: GameCardProps) {
  const coverSrc = mediaUrl(game.cover_path || game.hero_path);
  const isSquare = (settings.card_aspect || "portrait") === "square";
  const radius = settings.card_radius ?? 4;
  const speed = settings.animation_speed || "smooth";
  const focusMs = speed === "weighted" ? 260 : speed === "snappy" ? 140 : 200;
  const dimUninstalled = settings.show_uninstalled_dim && !game.is_installed && !isFocused;

  const baseWidth = size;
  const baseHeight = isSquare ? baseWidth : Math.round(baseWidth * 1.5);
  const scale = isFocused ? 1.18 : 1;
  const cascadeDelayMs = Math.round((0.35 + Math.min(index, 12) * 0.065) * 1000);

  return (
    <div
      key={`${game.id}-wf-${waterfallKey}`}
      style={{
        width: baseWidth,
        height: baseHeight,
        flexShrink: 0,
        position: "relative",
        zIndex: isFocused ? 4 : 1,
        animation:
          waterfallKey > 0
            ? `ascendCardRise 560ms cubic-bezier(0.22, 1, 0.36, 1) ${cascadeDelayMs}ms both`
            : undefined,
      }}
    >
      <div
        onMouseEnter={onFocus}
        onClick={onOpen}
        style={{
          width: "100%",
          height: "100%",
          transform: `translate3d(0, ${isFocused ? -4 : 0}px, 0) scale(${scale})`,
          transformOrigin: "bottom center",
          backfaceVisibility: "hidden",
          opacity: dimUninstalled ? 0.55 : 1,
          borderRadius: radius,
          position: "relative",
          cursor: "pointer",
          overflow: "hidden",
          background: "#0b0b0e",
          border: isFocused
            ? `1.5px solid ${isReordering ? "#fbbf24" : "#ffffff"}`
            : "1.5px solid rgba(255,255,255,0.1)",
          boxShadow: isFocused
            ? "0 20px 44px rgba(0,0,0,0.9)"
            : "0 8px 20px rgba(0,0,0,0.55)",
          transition: `transform ${focusMs}ms cubic-bezier(0.22, 1, 0.36, 1), opacity ${focusMs}ms ease, border-color 160ms ease, box-shadow ${focusMs}ms ease`,
          willChange: "transform, opacity",
        }}
      >
        {coverSrc ? (
          <img
            src={coverSrc}
            alt={game.title}
            loading="lazy"
            draggable={false}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              display: "block",
              filter: dimUninstalled ? "grayscale(0.35)" : "none",
              transition: "filter 0.2s ease",
            }}
          />
        ) : (
          <div
            style={{
              width: "100%",
              height: "100%",
              padding: 12,
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              background: "#0d0d10",
            }}
          >
            <Disc3 size={20} color="rgba(255,255,255,0.28)" />
            <div className="font-display" style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.25 }}>
              {game.title}
            </div>
          </div>
        )}

        {game.is_installed && (
          <div
            style={{
              position: "absolute",
              right: 7,
              bottom: 7,
              width: 18,
              height: 18,
              borderRadius: "50%",
              background: "rgba(0,0,0,0.72)",
              border: "1px solid rgba(255,255,255,0.3)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <div style={{ width: 6, height: 6, borderRadius: "50%", background: "#ffffff" }} />
          </div>
        )}
      </div>
    </div>
  );
}
