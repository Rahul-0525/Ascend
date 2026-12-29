import { mediaUrl } from "../api";
import type { AppSettings, Game } from "../types";

const backdropCache = new Map<string, Promise<HTMLCanvasElement>>();
const imageCache = new Map<string, HTMLImageElement>();

export function getLockBackgroundUrl(games: Game[], settings: AppSettings): string {
  if (settings.lock_background) {
    return mediaUrl(settings.lock_background);
  }
  const featured =
    games.find((g) => g.hero_path && g.favorite) ||
    games.find((g) => g.hero_path && g.last_played_at) ||
    games.find((g) => g.hero_path || g.cover_path);
  return mediaUrl(featured?.hero_path || featured?.cover_path);
}

export function loadImageQuick(src: string, timeoutMs = 260): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  const cached = imageCache.get(src);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return Promise.resolve(cached);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    let settled = false;
    const done = (res: HTMLImageElement | null) => {
      if (!settled) {
        settled = true;
        if (res) imageCache.set(src, res);
        resolve(res);
      }
    };
    const timer = window.setTimeout(() => done(null), timeoutMs);
    img.onload = () => {
      window.clearTimeout(timer);
      done(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      done(null);
    };
    img.src = src;
  });
}

export function getSharedBlurredBackdrop(
  heroSrc: string,
  blurPx = 16,
  dim = 0.42,
  vignette = 0.72
): Promise<HTMLCanvasElement> {
  const key = `${heroSrc || "__none__"}|${blurPx}|${dim}|${vignette}`;
  const existing = backdropCache.get(key);
  if (existing) return existing;

  const promise = (async () => {
    const bw = 1920;
    const bh = 1080;
    const canvas = document.createElement("canvas");
    canvas.width = bw;
    canvas.height = bh;
    const ctx = canvas.getContext("2d");
    if (!ctx) return canvas;

    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, bw, bh);

    const img = await loadImageQuick(heroSrc, 900);
    if (img && img.naturalWidth > 0) {
      const overscan = blurPx > 0 ? 1.06 : 1.0;
      const scale = Math.max(bw / img.naturalWidth, bh / img.naturalHeight) * overscan;
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      const dx = (bw - dw) / 2;
      const dy = (bh - dh) / 2;
      const brightness = Math.max(0.15, Math.min(1.05, 1 - dim));
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.filter = blurPx > 0
        ? `blur(${Math.max(0, blurPx)}px) brightness(${brightness.toFixed(2)}) saturate(1.12)`
        : `brightness(${brightness.toFixed(2)}) saturate(1.08)`;
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.restore();
    } else {
      const grad = ctx.createRadialGradient(bw * 0.5, bh * 0.45, 0, bw * 0.5, bh * 0.45, bw * 0.72);
      grad.addColorStop(0, "#16161c");
      grad.addColorStop(1, "#000000");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, bw, bh);
    }

    const vigAlpha = Math.max(0, Math.min(0.95, vignette));
    const vig = ctx.createRadialGradient(bw * 0.5, bh * 0.5, 0, bw * 0.5, bh * 0.5, Math.max(bw, bh) * 0.72);
    vig.addColorStop(0, `rgba(0,0,0,${(vigAlpha * 0.22).toFixed(2)})`);
    vig.addColorStop(1, `rgba(0,0,0,${vigAlpha.toFixed(2)})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, bw, bh);

    return canvas;
  })();

  backdropCache.set(key, promise);
  return promise;
}

function drawControllerVector(
  ctx: CanvasRenderingContext2D,
  rightX: number,
  cy: number,
  connected: boolean,
  count: number
) {
  const w = 19;
  const h = 15;
  const labelW = connected ? 10 : 0;
  const x = rightX - w - labelW;
  const y = cy - h / 2;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(w / 28, h / 22);
  ctx.fillStyle = connected ? "rgba(255,255,255,0.92)" : "rgba(255,255,255,0.24)";
  const body = new Path2D(
    "M7.5 3.5H20.5C23.1 3.5 25.1 5.4 25.7 8L26.8 14.5C27.2 16.9 25.4 19 23 19C21.6 19 20.4 18.2 19.7 17L18.3 14.5H9.7L8.3 17C7.6 18.2 6.4 19 5 19C2.6 19 0.8 16.9 1.2 14.5L2.3 8C2.9 5.4 4.9 3.5 7.5 3.5Z"
  );
  ctx.fill(body);

  ctx.strokeStyle = connected ? "#090b12" : "rgba(9,11,18,0.6)";
  ctx.lineWidth = 1.6;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(8.5, 7.2);
  ctx.lineTo(8.5, 11.2);
  ctx.moveTo(6.5, 9.2);
  ctx.lineTo(10.5, 9.2);
  ctx.stroke();

  if (!connected) {
    ctx.strokeStyle = "rgba(255,255,255,0.45)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(4, 2);
    ctx.lineTo(24, 20);
    ctx.stroke();
  }
  ctx.restore();

  if (connected) {
    ctx.fillStyle = "rgba(255,255,255,0.78)";
    ctx.font = '700 10px "Inter", sans-serif';
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(String(Math.min(count, 4)), rightX - 7, cy + 5);
  }
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = (hex || "#ffffff").replace("#", "");
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return `rgba(${r},${g},${b},${alpha})`;
    }
  }
  return `rgba(255,255,255,${alpha})`;
}

const DOT_GLYPHS: Record<string, number[]> = {
  "0": [0b01110, 0b10001, 0b10011, 0b10101, 0b11001, 0b10001, 0b01110],
  "1": [0b00100, 0b01100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110],
  "2": [0b01110, 0b10001, 0b00001, 0b00110, 0b01000, 0b10000, 0b11111],
  "3": [0b11110, 0b00001, 0b00001, 0b01110, 0b00001, 0b00001, 0b11110],
  "4": [0b00010, 0b00110, 0b01010, 0b10010, 0b11111, 0b00010, 0b00010],
  "5": [0b11111, 0b10000, 0b11110, 0b00001, 0b00001, 0b10001, 0b01110],
  "6": [0b01110, 0b10000, 0b11110, 0b10001, 0b10001, 0b10001, 0b01110],
  "7": [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b01000, 0b01000],
  "8": [0b01110, 0b10001, 0b10001, 0b01110, 0b10001, 0b10001, 0b01110],
  "9": [0b01110, 0b10001, 0b10001, 0b01111, 0b00001, 0b00001, 0b01110],
  ":": [0b00000, 0b00100, 0b00100, 0b00000, 0b00100, 0b00100, 0b00000],
};

// 7-segment bitmask: a(top)=1, b(tr)=2, c(br)=4, d(bot)=8, e(bl)=16, f(tl)=32, g(mid)=64
const SEG_MASKS: Record<string, number> = {
  "0": 63,
  "1": 6,
  "2": 91,
  "3": 79,
  "4": 102,
  "5": 109,
  "6": 125,
  "7": 7,
  "8": 127,
  "9": 111,
};

function drawDotMatrixTime(
  ctx: CanvasRenderingContext2D,
  timeStr: string,
  anchorX: number,
  centerY: number,
  height: number,
  align: CanvasTextAlign,
  color: string
) {
  const dotSpacing = height / 7;
  const dotR = dotSpacing * 0.34;
  const charCols = 5;
  const colonCols = 3;
  const gapCols = 1.4;
  const chars = timeStr.split("");
  const totalCols = chars.reduce((acc, c, i) => acc + (c === ":" ? colonCols : charCols) + (i < chars.length - 1 ? gapCols : 0), 0);
  const totalW = totalCols * dotSpacing;
  let x = align === "center" ? anchorX - totalW / 2 : align === "right" ? anchorX - totalW : anchorX;
  const topY = centerY - height / 2 + dotSpacing / 2;

  ctx.save();
  for (let ci = 0; ci < chars.length; ci++) {
    const ch = chars[ci];
    const rows = DOT_GLYPHS[ch] || DOT_GLYPHS["0"];
    const cols = ch === ":" ? colonCols : charCols;
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < cols; c++) {
        const bitIdx = ch === ":" ? 2 - c + 1 : 4 - c;
        const on = Boolean((rows[r] >> bitIdx) & 1);
        ctx.fillStyle = on ? color : hexToRgba(color, 0.08);
        ctx.beginPath();
        ctx.arc(x + c * dotSpacing + dotSpacing / 2, topY + r * dotSpacing, dotR, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    x += (cols + gapCols) * dotSpacing;
  }
  ctx.restore();
}

function drawSegmentedTime(
  ctx: CanvasRenderingContext2D,
  timeStr: string,
  anchorX: number,
  centerY: number,
  height: number,
  align: CanvasTextAlign,
  color: string
) {
  const digitW = height * 0.54;
  const colonW = height * 0.18;
  const gap = height * 0.14;
  const t = Math.max(3, height * 0.09);
  const chars = timeStr.split("");
  const totalW = chars.reduce((acc, c, i) => acc + (c === ":" ? colonW : digitW) + (i < chars.length - 1 ? gap : 0), 0);
  let x = align === "center" ? anchorX - totalW / 2 : align === "right" ? anchorX - totalW : anchorX;
  const topY = centerY - height / 2;
  const midY = centerY;
  const botY = centerY + height / 2;

  ctx.save();
  ctx.lineCap = "round";
  for (const ch of chars) {
    if (ch === ":") {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x + colonW / 2, centerY - height * 0.18, t * 0.58, 0, Math.PI * 2);
      ctx.arc(x + colonW / 2, centerY + height * 0.18, t * 0.58, 0, Math.PI * 2);
      ctx.fill();
      x += colonW + gap;
      continue;
    }
    const mask = SEG_MASKS[ch] ?? 0;
    const pad = t * 0.65;
    const segs: [number, number, number, number, number][] = [
      [1, x + pad, topY + t / 2, x + digitW - pad, topY + t / 2],
      [2, x + digitW - t / 2, topY + pad, x + digitW - t / 2, midY - pad * 0.6],
      [4, x + digitW - t / 2, midY + pad * 0.6, x + digitW - t / 2, botY - pad],
      [8, x + pad, botY - t / 2, x + digitW - pad, botY - t / 2],
      [16, x + t / 2, midY + pad * 0.6, x + t / 2, botY - pad],
      [32, x + t / 2, topY + pad, x + t / 2, midY - pad * 0.6],
      [64, x + pad, midY, x + digitW - pad, midY],
    ];
    for (const [bit, x1, y1, x2, y2] of segs) {
      ctx.strokeStyle = mask & bit ? color : hexToRgba(color, 0.08);
      ctx.lineWidth = t;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    x += digitW + gap;
  }
  ctx.restore();
}

function drawAnalogClock(
  ctx: CanvasRenderingContext2D,
  now: Date,
  cx: number,
  cy: number,
  radius: number,
  color: string
) {
  ctx.save();
  ctx.strokeStyle = hexToRgba(color, 0.28);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2 - Math.PI / 2;
    const r1 = radius * (i % 3 === 0 ? 0.8 : 0.87);
    const r2 = radius * 0.94;
    ctx.strokeStyle = hexToRgba(color, i % 3 === 0 ? 0.9 : 0.42);
    ctx.lineWidth = i % 3 === 0 ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
    ctx.lineTo(cx + Math.cos(ang) * r2, cy + Math.sin(ang) * r2);
    ctx.stroke();
  }

  const hrs = (now.getHours() % 12) + now.getMinutes() / 60;
  const mins = now.getMinutes();
  const hAng = (hrs / 12) * Math.PI * 2 - Math.PI / 2;
  const mAng = (mins / 60) * Math.PI * 2 - Math.PI / 2;

  ctx.lineCap = "round";
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(3, radius * 0.065);
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(hAng) * radius * 0.52, cy + Math.sin(hAng) * radius * 0.52);
  ctx.stroke();

  ctx.lineWidth = Math.max(2, radius * 0.042);
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(mAng) * radius * 0.76, cy + Math.sin(mAng) * radius * 0.76);
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(3, radius * 0.065), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export type LockClockStyleId = NonNullable<AppSettings["lock_clock_style"]>;

export const CLOCK_STYLES: { id: LockClockStyleId; label: string }[] = [
  { id: "classic", label: "Classic Bold" },
  { id: "minimal", label: "Ultra-Thin" },
  { id: "whisper", label: "Whisper Line" },
  { id: "editorial", label: "Editorial Serif" },
  { id: "stacked", label: "Stacked Vertical" },
  { id: "duotone", label: "Duotone Split" },
  { id: "swiss", label: "Swiss Grid" },
  { id: "splitflap", label: "Split-Flap" },
  { id: "dotmatrix", label: "Dot-Matrix" },
  { id: "segmented", label: "7-Segment" },
  { id: "outlined", label: "Hollow Outlined" },
  { id: "terminal", label: "Monospace HUD" },
  { id: "glasspill", label: "Glass Capsule" },
  { id: "radial", label: "Orbital Ring" },
  { id: "analog", label: "Analog Dial" },
  { id: "roman", label: "Roman Classic" },
];

function toRoman(num: number): string {
  const vals = [1000, 900, 500, 400, 100, 90, 50, 40, 10, 9, 5, 4, 1];
  const syms = ["M", "CM", "D", "CD", "C", "XC", "L", "XL", "X", "IX", "V", "IV", "I"];
  if (num === 0) return "XII";
  let n = num;
  let out = "";
  for (let i = 0; i < vals.length; i++) {
    while (n >= vals[i]) {
      out += syms[i];
      n -= vals[i];
    }
  }
  return out;
}

interface ClockBounds {
  topY: number;
  bottomY: number;
  leftX: number;
  rightX: number;
}

function drawClockFace(
  ctx: CanvasRenderingContext2D,
  now: Date,
  clockX: number,
  clockY: number,
  clockSize: number,
  clockAlign: CanvasTextAlign,
  clockStyle: LockClockStyleId,
  clockColor: string,
  shadowScale = 1,
  clockWeight = 700
): ClockBounds {
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const timeStr = `${hh}:${mm}`;
  const wPrimary = Math.min(900, Math.max(100, Math.round(clockWeight / 100) * 100));
  const wLight = Math.max(100, wPrimary - 300);

  ctx.save();
  ctx.textAlign = clockAlign;
  ctx.textBaseline = "middle";
  if (shadowScale > 0) {
    ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
    ctx.shadowBlur = 52 * shadowScale;
    ctx.shadowOffsetY = 16 * shadowScale;
  }

  let topY = clockY - clockSize * 0.45;
  let bottomY = clockY + clockSize * 0.48;
  let approxW = clockSize * 2.55;

  const setBoundsFromWidth = (w: number) => {
    approxW = w;
  };

  if (clockStyle === "minimal") {
    ctx.fillStyle = clockColor;
    ctx.font = `${wPrimary} ${Math.round(clockSize)}px "Inter", "Space Grotesk", sans-serif`;
    if ("letterSpacing" in ctx) {
      (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${-0.02 * clockSize}px`;
    }
    setBoundsFromWidth(ctx.measureText(timeStr).width);
    ctx.fillText(timeStr, clockX, clockY);
  } else if (clockStyle === "whisper") {
    const fz = Math.round(clockSize * 0.72);
    const label = `${hh} · ${mm}`;
    ctx.fillStyle = hexToRgba(clockColor, 0.92);
    ctx.font = `${Math.min(wPrimary, 400)} ${fz}px "Inter", sans-serif`;
    if ("letterSpacing" in ctx) {
      (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${0.08 * fz}px`;
    }
    ctx.fillText(label, clockX, clockY - 4);
    const w = Math.max(80, ctx.measureText(label).width);
    setBoundsFromWidth(w);
    const lineX = clockAlign === "center" ? clockX - w / 2 : clockAlign === "right" ? clockX - w : clockX;
    ctx.strokeStyle = hexToRgba(clockColor, 0.28);
    ctx.lineWidth = Math.max(1, clockSize * 0.01);
    ctx.beginPath();
    ctx.moveTo(lineX, clockY + fz * 0.54);
    ctx.lineTo(lineX + w, clockY + fz * 0.54);
    ctx.stroke();
    topY = clockY - fz * 0.48;
    bottomY = clockY + fz * 0.65;
  } else if (clockStyle === "editorial") {
    ctx.fillStyle = clockColor;
    ctx.font = `${wPrimary} ${Math.round(clockSize * 0.96)}px "Georgia", "Times New Roman", serif`;
    if ("letterSpacing" in ctx) {
      (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${-0.02 * clockSize}px`;
    }
    setBoundsFromWidth(ctx.measureText(timeStr).width);
    ctx.fillText(timeStr, clockX, clockY);
  } else if (clockStyle === "stacked") {
    const lineSize = Math.round(clockSize * 0.82);
    ctx.fillStyle = clockColor;
    ctx.font = `${wPrimary} ${lineSize}px "Space Grotesk", "Inter", sans-serif`;
    setBoundsFromWidth(Math.max(ctx.measureText(hh).width, ctx.measureText(mm).width));
    ctx.fillText(hh, clockX, clockY - lineSize * 0.44);
    ctx.fillStyle = hexToRgba(clockColor, 0.62);
    ctx.font = `${wLight} ${lineSize}px "Space Grotesk", "Inter", sans-serif`;
    ctx.fillText(mm, clockX, clockY + lineSize * 0.44);
    topY = clockY - lineSize * 0.9;
    bottomY = clockY + lineSize * 0.9;
  } else if (clockStyle === "duotone") {
    const fz = Math.round(clockSize * 0.96);
    ctx.font = `${wPrimary} ${fz}px "Space Grotesk", "Inter", sans-serif`;
    const hhW = ctx.measureText(hh).width;
    ctx.font = `${wLight} ${fz}px "Space Grotesk", "Inter", sans-serif`;
    const mmW = ctx.measureText(mm).width;
    const gap = Math.max(4, fz * 0.08);
    const totalW = hhW + gap + mmW;
    setBoundsFromWidth(totalW);
    const startX = clockAlign === "center" ? clockX - totalW / 2 : clockAlign === "right" ? clockX - totalW : clockX;
    ctx.textAlign = "left";
    ctx.fillStyle = clockColor;
    ctx.font = `${wPrimary} ${fz}px "Space Grotesk", "Inter", sans-serif`;
    ctx.fillText(hh, startX, clockY);
    ctx.fillStyle = hexToRgba(clockColor, 0.45);
    ctx.font = `${wLight} ${fz}px "Space Grotesk", "Inter", sans-serif`;
    ctx.fillText(mm, startX + hhW + gap, clockY);
  } else if (clockStyle === "swiss") {
    const fz = Math.round(clockSize * 0.94);
    ctx.font = `${wLight} ${fz}px "Inter", "Space Grotesk", sans-serif`;
    const hhW = ctx.measureText(hh).width;
    const minFz = Math.round(fz * 0.46);
    ctx.font = `${wPrimary} ${minFz}px "Space Grotesk", "Inter", sans-serif`;
    const mmW = ctx.measureText(mm).width;
    const gap = Math.max(6, fz * 0.14);
    const totalW = hhW + gap * 2 + mmW;
    setBoundsFromWidth(totalW);
    const startX = clockAlign === "center" ? clockX - totalW / 2 : clockAlign === "right" ? clockX - totalW : clockX;
    ctx.textAlign = "left";
    ctx.fillStyle = clockColor;
    ctx.font = `${wLight} ${fz}px "Inter", "Space Grotesk", sans-serif`;
    ctx.fillText(hh, startX, clockY);
    ctx.strokeStyle = hexToRgba(clockColor, 0.35);
    ctx.lineWidth = Math.max(1, clockSize * 0.014);
    ctx.beginPath();
    ctx.moveTo(startX + hhW + gap, clockY - fz * 0.34);
    ctx.lineTo(startX + hhW + gap, clockY + fz * 0.34);
    ctx.stroke();
    ctx.fillStyle = hexToRgba(clockColor, 0.85);
    ctx.font = `${wPrimary} ${minFz}px "Space Grotesk", "Inter", sans-serif`;
    ctx.fillText(mm, startX + hhW + gap * 2, clockY - fz * 0.14);
  } else if (clockStyle === "splitflap") {
    const cardH = Math.round(clockSize * 0.88);
    const cardW = Math.round(cardH * 0.95);
    const gap = Math.max(4, Math.round(cardH * 0.12));
    const totalW = cardW * 2 + gap;
    setBoundsFromWidth(totalW);
    const startX = clockAlign === "center" ? clockX - totalW / 2 : clockAlign === "right" ? clockX - totalW : clockX;
    const flapTop = clockY - cardH / 2;
    const r = Math.max(4, Math.round(cardH * 0.14));
    ctx.textAlign = "center";
    for (let idx = 0; idx < 2; idx++) {
      const cx = startX + idx * (cardW + gap);
      ctx.fillStyle = "rgba(12, 14, 20, 0.68)";
      ctx.strokeStyle = hexToRgba(clockColor, 0.25);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(cx, flapTop, cardW, cardH, r);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = "rgba(0,0,0,0.65)";
      ctx.lineWidth = Math.max(1, cardH * 0.025);
      ctx.beginPath();
      ctx.moveTo(cx + 2, clockY);
      ctx.lineTo(cx + cardW - 2, clockY);
      ctx.stroke();
      ctx.fillStyle = clockColor;
      ctx.font = `${wPrimary} ${Math.round(cardH * 0.64)}px "Space Grotesk", "Inter", sans-serif`;
      ctx.fillText(idx === 0 ? hh : mm, cx + cardW / 2, clockY + 1);
    }
    topY = clockY - cardH * 0.52;
    bottomY = clockY + cardH * 0.54;
  } else if (clockStyle === "dotmatrix") {
    const matH = clockSize * 0.68;
    drawDotMatrixTime(ctx, timeStr, clockX, clockY, matH, clockAlign, clockColor);
    setBoundsFromWidth(matH * 3.3);
    topY = clockY - matH * 0.52;
    bottomY = clockY + matH * 0.54;
  } else if (clockStyle === "segmented") {
    const segH = clockSize * 0.72;
    drawSegmentedTime(ctx, timeStr, clockX, clockY, segH, clockAlign, clockColor);
    setBoundsFromWidth(segH * 2.8);
    topY = clockY - segH * 0.52;
    bottomY = clockY + segH * 0.54;
  } else if (clockStyle === "outlined") {
    ctx.font = `${wPrimary} ${Math.round(clockSize)}px "Space Grotesk", "Inter", sans-serif`;
    if ("letterSpacing" in ctx) {
      (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${-0.04 * clockSize}px`;
    }
    setBoundsFromWidth(ctx.measureText(timeStr).width);
    ctx.fillStyle = hexToRgba(clockColor, 0.1);
    ctx.fillText(timeStr, clockX, clockY);
    ctx.strokeStyle = clockColor;
    ctx.lineWidth = Math.max(1.5, clockSize * (0.012 + (wPrimary / 900) * 0.018));
    ctx.strokeText(timeStr, clockX, clockY);
  } else if (clockStyle === "terminal") {
    ctx.fillStyle = clockColor;
    ctx.font = `${wPrimary} ${Math.round(clockSize * 0.8)}px "Consolas", "Courier New", monospace`;
    const label = `[${timeStr}]`;
    setBoundsFromWidth(ctx.measureText(label).width);
    ctx.fillText(label, clockX, clockY);
    topY = clockY - clockSize * 0.4;
    bottomY = clockY + clockSize * 0.42;
  } else if (clockStyle === "glasspill") {
    const pillFontSize = Math.round(clockSize * 0.76);
    ctx.font = `${wPrimary} ${pillFontSize}px "Space Grotesk", "Inter", sans-serif`;
    const w = ctx.measureText(timeStr).width + Math.max(24, pillFontSize * 0.65);
    const h = pillFontSize * 1.38;
    setBoundsFromWidth(w);
    const px = clockAlign === "center" ? clockX - w / 2 : clockAlign === "right" ? clockX - w : clockX;
    const py = clockY - h / 2;
    ctx.fillStyle = "rgba(10, 12, 18, 0.45)";
    ctx.strokeStyle = hexToRgba(clockColor, 0.28);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(px, py, w, h, Math.min(24, h * 0.35));
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = clockColor;
    const pad = Math.max(12, pillFontSize * 0.32);
    ctx.fillText(timeStr, clockX + (clockAlign === "left" ? pad : clockAlign === "right" ? -pad : 0), clockY + 1);
    topY = clockY - h * 0.52;
    bottomY = clockY + h * 0.54;
  } else if (clockStyle === "radial") {
    const rad = Math.max(22, clockSize * 0.62);
    setBoundsFromWidth(rad * 2);
    const cx = clockAlign === "left" ? clockX + rad : clockAlign === "right" ? clockX - rad : clockX;
    ctx.strokeStyle = hexToRgba(clockColor, 0.14);
    ctx.lineWidth = Math.max(2, rad * (0.045 + (wPrimary / 900) * 0.055));
    ctx.beginPath();
    ctx.arc(cx, clockY, rad, 0, Math.PI * 2);
    ctx.stroke();
    const minFrac = now.getMinutes() / 60;
    ctx.strokeStyle = clockColor;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(cx, clockY, rad, -Math.PI / 2, -Math.PI / 2 + Math.max(0.06, minFrac) * Math.PI * 2);
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = clockColor;
    ctx.font = `${wPrimary} ${Math.round(rad * 0.56)}px "Space Grotesk", "Inter", sans-serif`;
    ctx.fillText(timeStr, cx, clockY + 1);
    topY = clockY - rad - 4;
    bottomY = clockY + rad + 6;
  } else if (clockStyle === "analog") {
    const rad = Math.max(22, clockSize * 0.56);
    setBoundsFromWidth(rad * 2);
    const cx = clockAlign === "left" ? clockX + rad : clockAlign === "right" ? clockX - rad : clockX;
    drawAnalogClock(ctx, now, cx, clockY, rad, clockColor);
    topY = clockY - rad - 4;
    bottomY = clockY + rad + 6;
  } else if (clockStyle === "roman") {
    const hr12 = now.getHours() % 12 || 12;
    const romanLabel = `${toRoman(hr12)} : ${mm}`;
    ctx.fillStyle = clockColor;
    ctx.font = `${wPrimary} ${Math.round(clockSize * 0.72)}px "Georgia", "Times New Roman", serif`;
    if ("letterSpacing" in ctx) {
      (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${0.04 * clockSize}px`;
    }
    setBoundsFromWidth(ctx.measureText(romanLabel).width);
    ctx.fillText(romanLabel, clockX, clockY);
    topY = clockY - clockSize * 0.36;
    bottomY = clockY + clockSize * 0.38;
  } else {
    // "classic" (Current Ascend style)
    ctx.fillStyle = clockColor;
    ctx.font = `${wPrimary} ${Math.round(clockSize)}px "Space Grotesk", "Inter", sans-serif`;
    if ("letterSpacing" in ctx) {
      (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${-0.045 * clockSize}px`;
    }
    setBoundsFromWidth(ctx.measureText(timeStr).width);
    ctx.fillText(timeStr, clockX, clockY);
  }
  ctx.restore();

  const leftX =
    clockAlign === "center"
      ? clockX - approxW / 2
      : clockAlign === "right"
        ? clockX - approxW
        : clockX;
  const rightX =
    clockAlign === "center"
      ? clockX + approxW / 2
      : clockAlign === "right"
        ? clockX
        : clockX + approxW;

  return { topY, bottomY, leftX, rightX };
}

export function drawClockThumbnail(
  canvas: HTMLCanvasElement,
  vw: number,
  vh: number,
  dpr: number,
  style: LockClockStyleId,
  color: string,
  weight = 700
): void {
  const pw = Math.max(1, Math.floor(vw * dpr));
  const ph = Math.max(1, Math.floor(vh * dpr));
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, vw, vh);

  const now = new Date();
  const baseSize = style === "stacked" ? vh * 0.42 : style === "analog" || style === "radial" ? vh * 0.62 : vh * 0.56;
  drawClockFace(ctx, now, vw / 2, vh / 2, baseSize, "center", style, color, 0, weight);
  ctx.restore();
}

/**
 * Single source of truth renderer used by BOTH LockScreen (idle) and PerlinDissolve (animating).
 * Guarantees 0.000px shift when starting or ending the dissolve transition.
 */
export async function drawLockScreenToCanvas(
  target: HTMLCanvasElement,
  vw: number,
  vh: number,
  dpr: number,
  games: Game[],
  settings: AppSettings,
  connectedPadCount: number
): Promise<void> {
  try {
    await document.fonts.ready;
  } catch {
    // ignore
  }

  const pw = Math.max(1, Math.floor(vw * dpr));
  const ph = Math.max(1, Math.floor(vh * dpr));
  if (target.width !== pw || target.height !== ph) {
    target.width = pw;
    target.height = ph;
  }

  const ctx = target.getContext("2d");
  if (!ctx) return;

  const heroSrc = getLockBackgroundUrl(games, settings);
  const avatarSrc = mediaUrl(settings.user_avatar);
  const lockBlur = settings.lock_bg_blur ?? 16;
  const lockDim = settings.lock_bg_dim ?? 0.42;
  const lockVig = settings.lock_bg_vignette ?? 0.72;
  const [blurred, avatarImg] = await Promise.all([
    getSharedBlurredBackdrop(heroSrc, lockBlur, lockDim, lockVig),
    loadImageQuick(avatarSrc, 200),
  ]);

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // 1. Blurred atmospheric backdrop + vignette
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(blurred, 0, 0, vw, vh);

  // Determine placement & collision-free layout
  const padX = 52;
  const padY = 32;
  const avSize = 32;
  const pos = settings.lock_clock_position || "center";
  const clockColor = settings.lock_clock_color || "#ffffff";
  const clockStyle = settings.lock_clock_style || "classic";

  // Reposition Profile & Controller per exact placement rules:
  // - top-left clock -> Profile moves to bottom-right
  // - top-right clock -> Controller moves to top-center
  // - center / bottom-left / bottom-right -> Profile top-left, Controller top-right, Prompt bottom-center
  const userName = settings.user_name || "Player One";
  ctx.font = '500 13.5px "Inter", sans-serif';
  const nameW = ctx.measureText(userName).width;

  const profileAtBottomRight = pos === "top-left";
  const profileX = profileAtBottomRight ? vw - padX - avSize : padX;
  const profileY = profileAtBottomRight ? vh - padY - avSize : padY;
  const avCx = profileX + avSize / 2;
  const avCy = profileY + avSize / 2;

  // 2. Profile Avatar + User Name
  ctx.save();
  ctx.beginPath();
  ctx.arc(avCx, avCy, avSize / 2, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (avatarImg && avatarImg.naturalWidth > 0 && avatarImg.naturalHeight > 0) {
    const iw = avatarImg.naturalWidth;
    const ih = avatarImg.naturalHeight;
    const side = Math.min(iw, ih);
    const sx = (iw - side) / 2;
    const sy = (ih - side) / 2;
    ctx.drawImage(avatarImg, sx, sy, side, side, profileX, profileY, avSize, avSize);
  } else {
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fillRect(profileX, profileY, avSize, avSize);
    ctx.strokeStyle = "rgba(255,255,255,0.75)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(avCx, avCy - 3, 4.2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(avCx, avCy + 9, 7, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  }
  ctx.restore();

  ctx.strokeStyle = "rgba(255,255,255,0.28)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(avCx, avCy, avSize / 2, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = "rgba(255,255,255,0.88)";
  ctx.font = '500 13.5px "Inter", sans-serif';
  ctx.textBaseline = "middle";
  if (profileAtBottomRight) {
    ctx.textAlign = "right";
    ctx.fillText(userName, profileX - 10, avCy);
  } else {
    ctx.textAlign = "left";
    ctx.fillText(userName, profileX + avSize + 10, avCy);
  }
  void nameW;

  // 3. Controller vector (center-top when clock is top-right, otherwise top-right)
  const ctrlRightX = pos === "top-right" ? vw / 2 + 14 : vw - padX;
  const ctrlY = padY + avSize / 2;
  drawControllerVector(ctx, ctrlRightX, ctrlY, connectedPadCount > 0, connectedPadCount);

  // 4. Customizable Clock + Date
  const now = new Date();
  const dateStr = now.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });

  const isCenter = pos === "center";
  const clockAlign: CanvasTextAlign =
    pos === "top-left" || pos === "bottom-left"
      ? "left"
      : pos === "top-right" || pos === "bottom-right"
        ? "right"
        : "center";
  const clockX =
    clockAlign === "left" ? padX : clockAlign === "right" ? vw - padX : vw / 2;
  const clockScale = settings.lock_clock_scale ?? 1.0;
  const dateScale = settings.lock_date_scale ?? 1.0;
  const clockWeight = settings.lock_clock_weight ?? 700;
  const datePos = settings.lock_date_position || "below";

  const baseClockSize = isCenter
    ? Math.min(184, Math.max(96, vw * 0.165))
    : Math.min(118, Math.max(72, vw * 0.1));
  const clockSize = baseClockSize * clockScale;

  const stackFactor =
    clockStyle === "stacked"
      ? 1.55
      : clockStyle === "analog" || clockStyle === "radial"
        ? 1.25
        : 1.0;
  const clockBlockH = clockSize * stackFactor;
  const abovePad = datePos === "above" ? 28 * dateScale : 0;
  const belowPad = datePos === "below" ? 28 * dateScale : 0;
  const clockY =
    pos === "top-left" || pos === "top-right"
      ? padY + abovePad + clockBlockH * 0.48
      : pos === "bottom-left" || pos === "bottom-right"
        ? vh - padY - 38 - belowPad - clockBlockH * 0.5
        : vh / 2 - 14;

  const bounds = drawClockFace(
    ctx,
    now,
    clockX,
    clockY,
    clockSize,
    clockAlign,
    clockStyle,
    clockColor,
    1,
    clockWeight
  );

  // 5. Date positioned relative to clock (below | above | left | right)
  const dateFontPx = Math.round((clockStyle === "editorial" ? 18 : 17) * dateScale);
  let dateX = clockX;
  let dateY = bounds.bottomY + 18 * dateScale;
  let dateTextAlign: CanvasTextAlign = clockAlign;

  if (datePos === "above") {
    dateY = bounds.topY - 18 * dateScale;
  } else if (datePos === "left") {
    dateX = bounds.leftX - 20;
    dateY = clockY;
    dateTextAlign = "right";
  } else if (datePos === "right") {
    dateX = bounds.rightX + 20;
    dateY = clockY;
    dateTextAlign = "left";
  }

  ctx.save();
  ctx.textAlign = dateTextAlign;
  ctx.textBaseline = "middle";
  ctx.fillStyle = hexToRgba(clockColor, 0.72);
  ctx.font =
    clockStyle === "editorial"
      ? `italic 500 ${dateFontPx}px "Georgia", serif`
      : `500 ${dateFontPx}px "Inter", sans-serif`;
  if ("letterSpacing" in ctx) {
    (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "0.36px";
  }
  ctx.fillText(clockStyle === "terminal" ? dateStr.toUpperCase() : dateStr, dateX, dateY);
  ctx.restore();

  // 6. Centered bottom (A) prompt (unchanged across placements)
  const promptText = settings.lock_message || "Press A or Enter to Ascend";
  ctx.font = '500 13px "Inter", sans-serif';
  const textW = ctx.measureText(promptText).width;
  const circleR = 11;
  const gap = 10;
  const totalW = circleR * 2 + gap + textW;
  const startX = vw / 2 - totalW / 2;
  const promptY = vh - 43;

  ctx.strokeStyle = "rgba(255,255,255,0.65)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(startX + circleR, promptY, circleR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = "#ffffff";
  ctx.font = '600 10.5px "Inter", sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("A", startX + circleR, promptY + 0.5);

  ctx.fillStyle = "rgba(255,255,255,0.72)";
  ctx.font = '500 13px "Inter", sans-serif';
  ctx.textAlign = "left";
  ctx.fillText(promptText, startX + circleR * 2 + gap, promptY);

  // 7. Subtle contextual whisper above prompt
  if (settings.lock_show_whisper !== false && games.length > 0) {
    const recent = [...games]
      .filter((g) => g.last_played_at && g.playtime_seconds > 0)
      .sort((a, b) => (b.last_played_at || 0) - (a.last_played_at || 0))[0];
    const completedCount = games.filter((g) => g.status === "Completed" || g.status === "100%").length;
    let whisper = "";
    if (recent) {
      const mins = Math.round((recent.playtime_seconds || 0) / 60);
      const hrs = Math.floor(mins / 60);
      const remM = mins % 60;
      const pt = hrs > 0 ? `${hrs}h ${remM}m` : `${mins}m`;
      whisper = `Last played: ${recent.title} · ${pt} total`;
    } else if (completedCount > 0) {
      whisper = `${games.length} worlds in library · ${completedCount} completed`;
    } else {
      whisper = `${games.length} worlds ready to explore`;
    }
    if (whisper) {
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(255,255,255,0.46)";
      ctx.font = '400 12px "Inter", sans-serif';
      ctx.fillText(whisper, vw / 2, promptY - 28);
      ctx.restore();
    }
  }

  ctx.restore();
}
