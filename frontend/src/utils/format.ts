export function formatPlaytime(seconds: number | null | undefined): string {
  const s = Math.max(0, Math.floor(seconds || 0));
  if (s === 0) return "0m";
  if (s < 60) return `${s}s`;
  const mins = Math.floor(s / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hrs >= 100 || remMins === 0) return `${hrs}h`;
  return `${hrs}h ${remMins}m`;
}

export function formatPlaytimeDecimal(seconds: number | null | undefined): string {
  const hrs = (seconds || 0) / 3600;
  if (hrs < 0.1 && (seconds || 0) > 0) return "0.1 hrs";
  return `${hrs.toFixed(1)} hrs`;
}

export function formatRelativeDate(ts: number | null | undefined): string {
  if (!ts) return "Never";
  const now = Date.now() / 1000;
  const diff = Math.max(0, now - ts);
  if (diff < 90) return "Just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  const days = Math.floor(diff / 86400);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  return new Date(ts * 1000).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatFullDate(ts: number | null | undefined): string {
  if (!ts) return "—";
  return new Date(ts * 1000).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function hexToRgbString(hex: string): string {
  const clean = (hex || "#7c5cff").replace("#", "");
  if (clean.length !== 6) return "124, 92, 255";
  const r = parseInt(clean.slice(0, 2), 16) || 124;
  const g = parseInt(clean.slice(2, 4), 16) || 92;
  const b = parseInt(clean.slice(4, 6), 16) || 255;
  return `${r}, ${g}, ${b}`;
}
