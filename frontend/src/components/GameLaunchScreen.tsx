import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { RotateCcw, ArrowLeft } from "lucide-react";
import { mediaUrl } from "../api";
import type { InputMode } from "../input/useController";
import type { Game, LauncherStatus } from "../types";

interface GameLaunchScreenProps {
  game: Game;
  status: LauncherStatus;
  inputMode?: InputMode;
  onRetry: () => void;
  onDismiss: () => void;
}

export function GameLaunchScreen({
  game,
  status,
  inputMode = "keyboard",
  onRetry,
  onDismiss,
}: GameLaunchScreenProps) {
  const artSrc = mediaUrl(game.loading_path || game.hero_path || game.cover_path);
  const logoSrc = mediaUrl(game.logo_path);
  const accent = game.accent_color || "#ffffff";
  const phase = status.phase || "initiating";
  const isErrorOrCancelled = phase === "failed" || phase === "cancelled";
  const isReady = phase === "ready";
  const [focusedBtn, setFocusedBtn] = useState<"retry" | "dismiss">("retry");

  useEffect(() => {
    if (!isErrorOrCancelled) return;
    setFocusedBtn("retry");
  }, [isErrorOrCancelled]);

  useEffect(() => {
    if (!isErrorOrCancelled) return;
    const onPad = (ev: Event) => {
      const act = (ev as CustomEvent<string>).detail;
      if (act === "left" || act === "right" || act === "up" || act === "down") {
        setFocusedBtn((prev) => (prev === "retry" ? "dismiss" : "retry"));
      } else if (act === "confirm") {
        if (focusedBtn === "retry") onRetry();
        else onDismiss();
      } else if (act === "back") {
        onDismiss();
      }
    };
    window.addEventListener("ascend-pad", onPad);
    return () => window.removeEventListener("ascend-pad", onPad);
  }, [isErrorOrCancelled, focusedBtn, onRetry, onDismiss]);

  const phaseProgress =
    phase === "initiating"
      ? 18
      : phase === "launching_client"
        ? 36
        : phase === "requesting_permission"
          ? 48
          : phase === "starting_process"
            ? 62
            : phase === "waiting_for_window"
              ? 84
              : phase === "ready"
                ? 100
                : 20;

  const metaParts = [
    game.platform,
    game.developer,
    game.release_year ? String(game.release_year) : "",
  ].filter(Boolean);

  return (
    <motion.div
      key={`launch-screen-${game.id}`}
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: isReady ? 0 : 1, scale: isReady ? 1.03 : 1 }}
      exit={{ opacity: 0, scale: 1.02 }}
      transition={{ duration: isReady ? 0.65 : 0.62, ease: [0.22, 1, 0.36, 1] }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 90,
        background: "#000000",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        justifyContent: "flex-end",
        willChange: "transform, opacity",
      }}
    >
      {/* Background Artwork with smooth hero zoom-in */}
      {artSrc ? (
        <motion.img
          src={artSrc}
          alt={game.title}
          initial={{ scale: 1.0, opacity: 0.25 }}
          animate={{
            scale: isReady ? 1.09 : 1.06,
            opacity: isReady ? 0.2 : 0.88,
          }}
          transition={{
            scale: { duration: isReady ? 0.7 : 18, ease: [0.22, 1, 0.36, 1] },
            opacity: { duration: 0.85, ease: [0.22, 1, 0.36, 1] },
          }}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            filter: "brightness(0.76) contrast(1.04)",
            willChange: "transform, opacity",
          }}
        />
      ) : (
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: `radial-gradient(circle at 60% 38%, ${accent}24 0%, #09090b 65%, #000000 100%)`,
          }}
        />
      )}

      {/* Atmospheric Depth & Vignette Scrim */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "linear-gradient(180deg, rgba(0,0,0,0.42) 0%, rgba(0,0,0,0.12) 38%, rgba(0,0,0,0.72) 78%, rgba(0,0,0,0.94) 100%)",
          pointerEvents: "none",
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: `radial-gradient(circle at 18% 82%, ${accent}1f 0%, transparent 52%)`,
          pointerEvents: "none",
        }}
      />

      {/* Foreground Console Presentation */}
      <motion.div
        initial={{ opacity: 0, y: 22 }}
        animate={{ opacity: isReady ? 0 : 1, y: isReady ? -6 : 0 }}
        transition={{ delay: isReady ? 0 : 0.14, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        style={{
          position: "relative",
          zIndex: 2,
          padding: "0 56px 52px",
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: 32,
        }}
      >
        <div style={{ maxWidth: 640, display: "flex", flexDirection: "column", gap: 14 }}>
          {logoSrc ? (
            <img
              src={logoSrc}
              alt={game.title}
              style={{
                maxHeight: 92,
                maxWidth: 420,
                objectFit: "contain",
                objectPosition: "left bottom",
                filter: "drop-shadow(0 8px 24px rgba(0,0,0,0.65))",
              }}
            />
          ) : (
            <h1
              className="font-display"
              style={{
                margin: 0,
                fontSize: "clamp(32px, 4.2vw, 52px)",
                fontWeight: 600,
                letterSpacing: "-0.025em",
                lineHeight: 1.05,
                color: "#ffffff",
                textShadow: "0 8px 28px rgba(0,0,0,0.6)",
              }}
            >
              {game.title}
            </h1>
          )}

          {metaParts.length > 0 && (
            <div
              style={{
                fontSize: 12.5,
                letterSpacing: "0.04em",
                color: "rgba(255,255,255,0.58)",
              }}
            >
              {metaParts.join(" · ")}
            </div>
          )}

          {!isErrorOrCancelled ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 6 }}>
              {/* Calm, phase-driven hairline progress bar with slow ambient shimmer */}
              <div
                style={{
                  position: "relative",
                  width: 220,
                  height: 2,
                  borderRadius: 999,
                  background: "rgba(255,255,255,0.12)",
                  overflow: "hidden",
                }}
              >
                <motion.div
                  initial={{ width: "12%" }}
                  animate={{ width: `${phaseProgress}%` }}
                  transition={{ duration: 1.4, ease: [0.22, 1, 0.36, 1] }}
                  style={{
                    position: "relative",
                    height: "100%",
                    borderRadius: 999,
                    background: "rgba(255,255,255,0.78)",
                    overflow: "hidden",
                  }}
                >
                  <motion.div
                    animate={{ x: ["-100%", "200%"] }}
                    transition={{
                      duration: 3.6,
                      repeat: Infinity,
                      ease: "easeInOut",
                    }}
                    style={{
                      position: "absolute",
                      inset: 0,
                      width: "55%",
                      background: "linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.95) 50%, transparent 100%)",
                    }}
                  />
                </motion.div>
              </div>

              <div
                style={{
                  fontSize: 13,
                  fontWeight: 500,
                  color: "rgba(255,255,255,0.78)",
                  letterSpacing: "0.015em",
                }}
              >
                {status.status_text || "Preparing launch"}
              </div>
            </div>
          ) : (
            <div
              style={{
                marginTop: 8,
                padding: "16px 20px",
                borderRadius: 12,
                background: "rgba(14, 14, 18, 0.84)",
                border: "1px solid rgba(255,255,255,0.12)",
                backdropFilter: "blur(14px)",
                display: "flex",
                flexDirection: "column",
                gap: 12,
              }}
            >
              <div>
                <div style={{ fontSize: 14, fontWeight: 600, color: "#ffffff" }}>
                  {status.status_text || "Could not start game"}
                </div>
                {status.error && (
                  <div style={{ fontSize: 12.5, color: "rgba(255,255,255,0.62)", marginTop: 4, lineHeight: 1.45 }}>
                    {status.error}
                  </div>
                )}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <button
                  type="button"
                  onClick={onRetry}
                  className="btn-primary"
                  style={{
                    borderRadius: 999,
                    padding: "8px 18px",
                    fontSize: 12.5,
                    outline:
                      inputMode === "gamepad" && focusedBtn === "retry"
                        ? "2px solid rgba(255,255,255,0.9)"
                        : "none",
                    outlineOffset: 3,
                  }}
                >
                  <RotateCcw size={13} />
                  Retry Launch
                </button>
                <button
                  type="button"
                  onClick={onDismiss}
                  className="btn-ghost"
                  style={{
                    borderRadius: 999,
                    padding: "8px 18px",
                    fontSize: 12.5,
                    outline:
                      inputMode === "gamepad" && focusedBtn === "dismiss"
                        ? "2px solid rgba(255,255,255,0.9)"
                        : "none",
                    outlineOffset: 3,
                  }}
                >
                  <ArrowLeft size={13} />
                  Return to Library
                </button>
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
