import { useEffect, useRef } from "react";
import type { AppSettings, Game } from "../types";
import {
  drawClockThumbnail,
  drawLockScreenToCanvas,
  type LockClockStyleId,
} from "./lockRenderer";

export function LiveLockPreview({ games, settings }: { games: Game[]; settings: AppSettings }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    const render = () => {
      const c = canvasRef.current;
      if (!c || cancelled) return;
      const w = 1280;
      const h = 720;
      const dpr = 1;
      drawLockScreenToCanvas(c, w, h, dpr, games, settings, 1);
    };
    render();
    const id = window.setInterval(render, 15000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [games, settings]);

  return (
    <div
      style={{
        borderRadius: 10,
        overflow: "hidden",
        border: "1px solid rgba(255,255,255,0.12)",
        background: "#07080d",
        aspectRatio: "16 / 9",
        width: "100%",
      }}
    >
      <canvas
        ref={canvasRef}
        style={{ width: "100%", height: "100%", display: "block" }}
      />
    </div>
  );
}

export function ClockStyleThumb({
  styleId,
  color,
  weight = 700,
  width = 132,
  height = 56,
}: {
  styleId: LockClockStyleId;
  color: string;
  weight?: number;
  width?: number;
  height?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    drawClockThumbnail(c, width, height, dpr, styleId, color, weight);
  }, [styleId, color, weight, width, height]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: "100%", maxWidth: width, aspectRatio: `${width} / ${height}`, display: "block" }}
    />
  );
}
