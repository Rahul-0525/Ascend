import type {
  AppSettings,
  AudioSearchResult,
  Game,
  GameSession,
  ImageSearchResult,
  LauncherStatus,
  MetadataSearchResult,
  ScanCandidate,
  StatsSummary,
} from "./types";

const params = new URLSearchParams(window.location.search);
const API_BASE = (params.get("api") || "").replace(/\/$/, "");

export function mediaUrl(path: string | undefined | null): string {
  if (!path) return "";
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  return `${API_BASE}${path}`;
}

export function proxyImageUrl(url: string | undefined | null): string {
  if (!url) return "";
  if (url.startsWith("/")) return `${API_BASE}${url}`;
  return `${API_BASE}/api/images/proxy?url=${encodeURIComponent(url)}`;
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    ...init,
  });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      detail = data.detail || detail;
    } catch {
      // ignore
    }
    throw new Error(detail);
  }
  return res.json();
}

export const api = {
  getGames: () => req<Game[]>("/api/games"),
  createGame: (data: Partial<Game>) =>
    req<Game>("/api/games", { method: "POST", body: JSON.stringify(data) }),
  updateGame: (id: number, data: Partial<Game>) =>
    req<Game>(`/api/games/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteGame: (id: number) =>
    req<{ deleted: boolean }>(`/api/games/${id}`, { method: "DELETE" }),
  reorderGames: (ordered_ids: number[]) =>
    req<{ ok: boolean }>("/api/games/reorder", {
      method: "POST",
      body: JSON.stringify({ ordered_ids }),
    }),
  launchGame: (id: number) =>
    req<LauncherStatus>(`/api/games/${id}/launch`, { method: "POST" }),
  getLauncherStatus: () => req<LauncherStatus>("/api/launcher/status"),
  stopTracking: () => req<LauncherStatus>("/api/launcher/stop", { method: "POST" }),
  dismissLaunchStatus: () => req<LauncherStatus>("/api/launcher/dismiss", { method: "POST" }),
  getSessions: (id: number) => req<GameSession[]>(`/api/games/${id}/sessions`),
  addSession: (id: number, duration_seconds: number, started_at?: number, source = "manual") =>
    req<Game>(`/api/games/${id}/sessions`, {
      method: "POST",
      body: JSON.stringify({ duration_seconds, started_at, source }),
    }),
  deleteSession: (sessionId: number) =>
    req<{ deleted: boolean }>(`/api/sessions/${sessionId}`, { method: "DELETE" }),
  updateSession: (sessionId: number, payload: { note?: string; highlight?: boolean }) =>
    req<GameSession>(`/api/sessions/${sessionId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  getSettings: () => req<AppSettings>("/api/settings"),
  updateSettings: (patch: Partial<AppSettings>) =>
    req<AppSettings>("/api/settings", {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),

  getStats: () => req<StatsSummary>("/api/stats"),

  searchMetadata: (q: string, source = "auto") =>
    req<{ has_igdb: boolean; igdb_error: string; results: MetadataSearchResult[] }>(
      `/api/metadata/search?q=${encodeURIComponent(q)}&source=${encodeURIComponent(source)}`
    ),
  getSteamDetails: (appid: number) =>
    req<MetadataSearchResult>(`/api/metadata/steam/${appid}`),
  importMetadata: (payload: Record<string, unknown>) =>
    req<Game>("/api/metadata/import", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  searchImages: (
    q: string,
    kind: "cover" | "hero" | "loading" | "logo" | "screenshot",
    page = 1,
    aspect: "square" | "portrait" = "portrait",
    opts?: {
      source?: string;
      minWidth?: number;
      minHeight?: number;
      safesearch?: string;
      transparent?: boolean;
    }
  ) => {
    const sp = new URLSearchParams({
      q,
      kind: kind === "loading" ? "hero" : kind,
      page: String(page),
      aspect,
      source: opts?.source || "all",
      min_width: String(opts?.minWidth || 0),
      min_height: String(opts?.minHeight || 0),
      safesearch: opts?.safesearch || "default",
      transparent: String(Boolean(opts?.transparent)),
    });
    return req<{ query: string; kind: string; page: number; has_more: boolean; results: ImageSearchResult[] }>(
      `/api/images/search?${sp.toString()}`
    );
  },
  applyImage: (
    url: string,
    kind: "cover" | "hero" | "loading" | "logo" | "screenshot" | "avatar" | "lock_bg",
    game_id?: number
  ) =>
    req<{ path: string; accent_color: string; game?: Game; settings?: AppSettings }>(
      "/api/images/apply",
      {
        method: "POST",
        body: JSON.stringify({ url, kind, game_id }),
      }
    ),
  uploadImage: async (file: File, kind: string, gameId?: number) => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("kind", kind);
    if (gameId !== undefined) fd.append("game_id", String(gameId));
    const res = await fetch(`${API_BASE}/api/images/upload`, { method: "POST", body: fd });
    if (!res.ok) throw new Error("Failed to upload image");
    return res.json() as Promise<{
      path: string;
      accent_color: string;
      game?: Game;
      settings?: AppSettings;
    }>;
  },

  getSystemStatus: () =>
    req<{ wifi: boolean; bluetooth: boolean; controllers?: number }>("/api/system/status"),

  uploadAudio: async (file: File, target: "bgm" | "unlock" | "boot" | "nav" = "bgm") => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("target", target);
    const res = await fetch(`${API_BASE}/api/audio/upload`, { method: "POST", body: fd });
    if (!res.ok) throw new Error("Failed to upload audio");
    return res.json() as Promise<{ path: string; settings: AppSettings }>;
  },
  setLocalAudio: (path: string) =>
    req<{ path: string; settings: AppSettings }>("/api/audio/set-local", {
      method: "POST",
      body: JSON.stringify({ path }),
    }),
  pickAudio: () => req<{ path: string }>("/api/system/pick-audio", { method: "POST" }),
  searchAudio: (q: string) =>
    req<{ query: string; results: AudioSearchResult[] }>(`/api/audio/search?q=${encodeURIComponent(q)}`),
  previewAudio: (url: string) =>
    req<{ stream_url: string }>(`/api/audio/preview?url=${encodeURIComponent(url)}`),
  applyGameAudio: (gameId: number, url: string) =>
    req<{ path: string; game: Game }>("/api/audio/apply-game", {
      method: "POST",
      body: JSON.stringify({ game_id: gameId, url }),
    }),
  uploadGameAudio: async (gameId: number, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("game_id", String(gameId));
    const res = await fetch(`${API_BASE}/api/audio/upload-game`, { method: "POST", body: fd });
    if (!res.ok) throw new Error("Failed to upload game audio");
    return res.json() as Promise<{ path: string; game: Game }>;
  },

  scanDirectory: (directory: string) =>
    req<{ directory: string; games: ScanCandidate[] }>("/api/scan", {
      method: "POST",
      body: JSON.stringify({ directory }),
    }),

  pickExecutable: () => req<{ path: string }>("/api/system/pick-exe", { method: "POST" }),
  pickFolder: () => req<{ path: string }>("/api/system/pick-folder", { method: "POST" }),
  pickImage: () => req<{ path: string }>("/api/system/pick-image", { method: "POST" }),
  toggleFullscreen: () =>
    req<{ fullscreen: boolean }>("/api/system/toggle-fullscreen", { method: "POST" }),
  rumble: (strong = 0.25, weak = 0.14, duration = 110) =>
    req<{ ok: boolean }>("/api/system/rumble", {
      method: "POST",
      body: JSON.stringify({ strong, weak, duration }),
    }),
  windowAction: (action: "minimize" | "close" | "fullscreen") =>
    req<{ ok: boolean }>("/api/system/window-action", {
      method: "POST",
      body: JSON.stringify({ action }),
    }),
};

export function createStatusSocket(
  onStatus: (status: LauncherStatus) => void,
  onGamepadAction?: (action: string) => void,
  onGamepadScroll?: (dx: number, dy: number) => void
): () => void {
  const wsProto = window.location.protocol === "https:" ? "wss:" : "ws:";
  const baseHost = API_BASE
    ? API_BASE.replace(/^http/, "ws")
    : `${wsProto}//${window.location.host}`;
  let closed = false;
  let ws: WebSocket | null = null;
  let retryTimer: number | undefined;

  const connect = () => {
    if (closed) return;
    ws = new WebSocket(`${baseHost}/ws`);
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === "launcher_status") onStatus(msg.data);
        else if (msg.type === "gamepad_action" && onGamepadAction) onGamepadAction(msg.action);
        else if (msg.type === "gamepad_scroll" && onGamepadScroll) onGamepadScroll(msg.dx, msg.dy);
      } catch {
        // ignore
      }
    };
    ws.onclose = () => {
      if (!closed) {
        retryTimer = window.setTimeout(connect, 2500);
      }
    };
  };

  connect();
  return () => {
    closed = true;
    if (retryTimer) window.clearTimeout(retryTimer);
    ws?.close();
  };
}
