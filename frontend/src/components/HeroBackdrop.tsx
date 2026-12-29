import { AnimatePresence, motion } from "framer-motion";
import type { AppSettings, Game } from "../types";
import { mediaUrl } from "../api";

interface HeroBackdropProps {
  game: Game | null;
  settings: AppSettings;
}

export function HeroBackdrop({ game, settings }: HeroBackdropProps) {
  const imageSrc = mediaUrl(game?.hero_path || game?.cover_path);
  const blurPx = settings.bg_blur ?? 0;
  const dim = settings.bg_dim ?? 0.24;
  const vignette = settings.bg_vignette ?? 0.68;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 0,
        overflow: "hidden",
        background: "#000000",
        pointerEvents: "none",
      }}
    >
      <AnimatePresence mode="sync">
        {imageSrc ? (
          <motion.div
            key={imageSrc}
            initial={{ opacity: 0, scale: 1.02 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            style={{
              position: "absolute",
              inset: blurPx > 0 ? -16 : 0,
              backgroundImage: `url(${imageSrc})`,
              backgroundSize: "cover",
              backgroundPosition: "center 22%",
              filter: blurPx > 0 ? `blur(${blurPx}px)` : "none",
              willChange: "opacity, transform",
            }}
          />
        ) : (
          <motion.div
            key="fallback-bg"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={{
              position: "absolute",
              inset: 0,
              background: "radial-gradient(circle at 60% 35%, #111115 0%, #000000 72%)",
            }}
          />
        )}
      </AnimatePresence>

      {/* Subtle darkening layer */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: `rgba(0, 0, 0, ${dim})`,
          transition: "background 0.25s ease",
        }}
      />

      {/* Clean black edge vignette */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: `
            linear-gradient(180deg, rgba(0,0,0,0.62) 0%, rgba(0,0,0,0.06) 24%, rgba(0,0,0,0.12) 64%, rgba(0,0,0,${Math.min(0.96, vignette + 0.2)}) 94%),
            linear-gradient(90deg, rgba(0,0,0,${vignette * 0.55}) 0%, rgba(0,0,0,0) 42%, rgba(0,0,0,0.28) 100%)
          `,
        }}
      />
    </div>
  );
}
