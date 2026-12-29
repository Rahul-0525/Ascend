import { useEffect, useRef, useState } from "react";
import { Play, RotateCcw, Scissors, Square } from "lucide-react";
import { mediaUrl } from "../api";

interface AudioTrimControlProps {
  src: string;
  trimStart: number;
  trimEnd: number;
  onChange: (start: number, end: number) => void;
}

function fmtSec(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0.00s";
  if (sec >= 60) {
    const m = Math.floor(sec / 60);
    const s = (sec % 60).toFixed(1).padStart(4, "0");
    return `${m}:${s}`;
  }
  return `${sec.toFixed(2)}s`;
}

export function AudioTrimControl({ src, trimStart, trimEnd, onChange }: AudioTrimControlProps) {
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const previewRef = useRef<HTMLAudioElement | null>(null);
  const timerRef = useRef<number | null>(null);

  const resolved = mediaUrl(src);

  useEffect(() => {
    setDuration(0);
    setPlaying(false);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (previewRef.current) {
      previewRef.current.pause();
      previewRef.current = null;
    }
    if (!resolved) return;

    const a = new Audio(resolved);
    a.preload = "metadata";
    const onMeta = () => {
      if (Number.isFinite(a.duration) && a.duration > 0) {
        setDuration(Number(a.duration.toFixed(2)));
      }
    };
    a.addEventListener("loadedmetadata", onMeta);
    return () => {
      a.removeEventListener("loadedmetadata", onMeta);
      a.src = "";
    };
  }, [resolved]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      if (previewRef.current) {
        previewRef.current.pause();
        previewRef.current = null;
      }
    };
  }, []);

  if (!resolved || duration <= 0) return null;

  const step = duration <= 12 ? 0.05 : 0.25;
  const safeStart = Math.min(Math.max(0, trimStart || 0), Math.max(0, duration - step));
  const safeEnd = trimEnd > safeStart && trimEnd <= duration ? trimEnd : duration;
  const isTrimmed = safeStart > 0.01 || safeEnd < duration - 0.05;

  const stopPreview = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (previewRef.current) {
      previewRef.current.pause();
      previewRef.current = null;
    }
    setPlaying(false);
  };

  const togglePreview = () => {
    if (playing) {
      stopPreview();
      return;
    }
    const a = new Audio(resolved);
    a.currentTime = safeStart;
    a.onended = () => stopPreview();
    previewRef.current = a;
    setPlaying(true);
    a.play().catch(() => stopPreview());
    const ms = Math.max(80, Math.round((safeEnd - safeStart) * 1000));
    timerRef.current = window.setTimeout(stopPreview, ms);
  };

  const leftPct = (safeStart / duration) * 100;
  const widthPct = Math.max(2, ((safeEnd - safeStart) / duration) * 100);

  return (
    <div
      style={{
        padding: "10px 12px",
        borderRadius: 8,
        background: "rgba(0,0,0,0.34)",
        border: "1px solid rgba(255,255,255,0.06)",
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--text-secondary)" }}>
          <Scissors size={12} />
          <span>Trim Audio</span>
          <span style={{ color: "#fafafa", fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>
            {fmtSec(safeStart)} – {fmtSec(safeEnd)}
          </span>
          <span style={{ color: "var(--text-muted)" }}>({fmtSec(safeEnd - safeStart)})</span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <button
            type="button"
            className="btn-ghost"
            onClick={togglePreview}
            style={{ padding: "4px 9px", fontSize: 11 }}
          >
            {playing ? <Square size={10} /> : <Play size={10} />}
            {playing ? "Stop" : "Preview"}
          </button>
          {isTrimmed && (
            <button
              type="button"
              className="btn-ghost"
              onClick={() => onChange(0, 0)}
              style={{ padding: "4px 8px", fontSize: 11 }}
              title="Reset trim to full length"
            >
              <RotateCcw size={10} />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Visual range bar */}
      <div style={{ position: "relative", height: 5, borderRadius: 999, background: "rgba(255,255,255,0.08)", overflow: "hidden" }}>
        <div
          style={{
            position: "absolute",
            left: `${leftPct}%`,
            width: `${widthPct}%`,
            top: 0,
            bottom: 0,
            borderRadius: 999,
            background: "#ffffff",
          }}
        />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--text-muted)", marginBottom: 2 }}>
            <span>Trim Left (Start)</span>
            <span style={{ fontVariantNumeric: "tabular-nums" }}>{fmtSec(safeStart)}</span>
          </div>
          <input
            type="range"
            min={0}
            max={Math.max(0, Number((safeEnd - step).toFixed(2)))}
            step={step}
            value={safeStart}
            onChange={(e) => {
              const nextStart = Number(e.target.value);
              onChange(nextStart, trimEnd > 0 ? trimEnd : duration);
            }}
            style={{ width: "100%" }}
          />
        </div>

        <div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--text-muted)", marginBottom: 2 }}>
            <span>Trim Right (End)</span>
            <span style={{ fontVariantNumeric: "tabular-nums" }}>{fmtSec(safeEnd)}</span>
          </div>
          <input
            type="range"
            min={Math.min(duration, Number((safeStart + step).toFixed(2)))}
            max={duration}
            step={step}
            value={safeEnd}
            onChange={(e) => {
              const nextEnd = Number(e.target.value);
              onChange(safeStart, nextEnd >= duration - 0.02 ? 0 : nextEnd);
            }}
            style={{ width: "100%" }}
          />
        </div>
      </div>
    </div>
  );
}
