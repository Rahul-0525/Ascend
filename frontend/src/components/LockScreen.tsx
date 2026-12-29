import { useEffect, useRef } from "react";
import { motion } from "framer-motion";
import type { AppSettings, Game } from "../types";
import { drawLockScreenToCanvas, getLockBackgroundUrl } from "./lockRenderer";

interface LockScreenProps {
  games: Game[];
  settings: AppSettings;
  connectedPadCount: number;
  onUnlock: () => void;
}

export { getLockBackgroundUrl };

export function LockScreen({ games, settings, connectedPadCount, onUnlock }: LockScreenProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    const initNow = new Date();
    let lastMinuteKey = `${initNow.getHours()}:${initNow.getMinutes()}`;

    const render = () => {
      const canvas = canvasRef.current;
      if (!canvas || cancelled) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      drawLockScreenToCanvas(
        canvas,
        window.innerWidth,
        window.innerHeight,
        dpr,
        games,
        settings,
        connectedPadCount
      );
    };

    render();

    const interval = window.setInterval(() => {
      const now = new Date();
      const key = `${now.getHours()}:${now.getMinutes()}`;
      if (key !== lastMinuteKey) {
        lastMinuteKey = key;
        render();
      }
    }, 1000);

    window.addEventListener("resize", render);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener("resize", render);
    };
  }, [games, settings, connectedPadCount]);

  return (
    <motion.div
      key="lock-screen"
      initial={{ opacity: 0, scale: 0.96, filter: "blur(12px)" }}
      animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
      exit={{ opacity: 0, scale: 1.08, filter: "blur(24px)" }}
      transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
      onClick={onUnlock}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 80,
        background: "transparent",
        cursor: "pointer",
        willChange: "transform, opacity, filter",
      }}
    >
      <canvas
        ref={canvasRef}
        style={{
          width: "100%",
          height: "100%",
          display: "block",
        }}
      />
    </motion.div>
  );
}
