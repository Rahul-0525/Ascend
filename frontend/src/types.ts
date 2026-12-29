export type GameStatus =
  | "Playing"
  | "Completed"
  | "100%"
  | "On Hold"
  | "Dropped"
  | "Backlog";

export interface Game {
  id: number;
  title: string;
  sort_title: string;
  custom_order: number;
  is_installed: boolean;
  executable_path: string;
  track_executable_path?: string;
  launch_args: string;
  working_dir: string;
  process_name: string;
  platform: string;
  status: GameStatus | string;
  rating: number | null;
  igdb_id: number | null;
  igdb_rating: number | null;
  release_year: number | null;
  release_date: string;
  developer: string;
  publisher: string;
  genres: string[];
  themes: string[];
  tags: string[];
  summary: string;
  notes: string;
  cover_path: string;
  hero_path: string;
  loading_path?: string;
  logo_path: string;
  screenshots: string[];
  accent_color: string;
  playtime_seconds: number;
  launch_count: number;
  first_played_at: number | null;
  last_played_at: number | null;
  completed_at: number | null;
  status_changed_at?: number | null;
  ambient_audio_path?: string;
  ambient_audio_volume?: number;
  completed_era?: string;
  expected_hours?: number | null;
  favorite: boolean;
  hidden: boolean;
  created_at: number;
  updated_at: number;
}

export interface GameSession {
  id: number;
  game_id: number;
  started_at: number;
  ended_at: number;
  duration_seconds: number;
  duration_minutes?: number;
  note?: string;
  highlight?: boolean;
  source: string;
  game_title?: string;
  cover_path?: string;
}

export interface AudioSearchResult {
  id: string;
  title: string;
  creator: string;
  source: string;
  stream_url: string;
  duration_seconds?: number;
}

export interface AppSettings {
  layout_mode: "shelf" | "grid" | "list";
  sort_by:
    | "custom"
    | "last_played"
    | "playtime"
    | "title"
    | "rating"
    | "release_year"
    | "added";
  sort_dir: "asc" | "desc";
  filter_status: string;
  show_boot_screen: boolean;
  show_lock_screen: boolean;
  sound_enabled: boolean;
  sound_volume: number;
  bgm_enabled: boolean;
  bgm_volume: number;
  game_ambient_master_volume?: number;
  bgm_source: string;
  bgm_trim_start?: number;
  bgm_trim_end?: number;
  unlock_sound_source?: string;
  unlock_sound_volume?: number;
  unlock_sound_trim_start?: number;
  unlock_sound_trim_end?: number;
  boot_sound_source?: string;
  boot_sound_volume?: number;
  boot_sound_trim_start?: number;
  boot_sound_trim_end?: number;
  nav_sound_source?: string;
  nav_sound_volume?: number;
  nav_sound_trim_start?: number;
  nav_sound_trim_end?: number;
  boot_sound_enabled?: boolean;
  unlock_sound_enabled?: boolean;
  nav_sound_enabled?: boolean;
  rumble_enabled: boolean;
  accent_mode: "dynamic" | "custom";
  custom_accent: string;
  bg_blur: number;
  bg_dim: number;
  bg_vignette: number;
  space_bg_blur: number;
  card_radius: number;
  card_scale: number;
  animation_speed: "snappy" | "smooth" | "weighted";
  show_uninstalled_dim: boolean;
  minimize_on_launch: boolean;
  user_name: string;
  user_avatar: string;
  profile_canon_ids?: number[];
  lock_background: string;
  lock_bg_blur: number;
  lock_bg_dim: number;
  lock_bg_vignette: number;
  lock_message: string;
  lock_show_whisper: boolean;
  lock_clock_style?:
    | "classic"
    | "minimal"
    | "editorial"
    | "stacked"
    | "dotmatrix"
    | "segmented"
    | "outlined"
    | "terminal"
    | "glasspill"
    | "analog"
    | "splitflap"
    | "radial"
    | "swiss"
    | "whisper"
    | "duotone"
    | "roman";
  lock_clock_position?: "center" | "top-left" | "top-right" | "bottom-left" | "bottom-right";
  lock_clock_color?: string;
  lock_date_position?: "below" | "above" | "left" | "right";
  lock_clock_weight?: number;
  lock_clock_scale?: number;
  lock_date_scale?: number;
  fullscreen_game_world: boolean;
  per_game_audio_enabled: boolean;
  per_game_audio_fade_ms: number;
  show_chronicle_tab: boolean;
  show_profile_tab: boolean;
  analytics_habits_enabled: boolean;
  card_aspect: "square" | "portrait";
  shelf_position?: "bottom" | "top";
  title_font_size?: number;
  igdb_client_id: string;
  igdb_client_secret: string;
  steamgriddb_api_key: string;
  rawg_api_key: string;
  scan_directories: string[];
}

export type LaunchPhase =
  | "idle"
  | "initiating"
  | "launching_client"
  | "requesting_permission"
  | "starting_process"
  | "waiting_for_window"
  | "ready"
  | "running"
  | "failed"
  | "cancelled";

export interface LauncherStatus {
  running: boolean;
  game_id: number | null;
  started_at: number | null;
  elapsed_seconds: number;
  phase?: LaunchPhase;
  status_text?: string;
  error?: string | null;
}

export interface MetadataSearchResult {
  source: "igdb" | "steam";
  igdb_id: number | null;
  steam_appid?: number;
  title: string;
  summary: string;
  release_year: number | null;
  release_date: string;
  igdb_rating: number | null;
  developer: string;
  publisher: string;
  genres: string[];
  themes: string[];
  platforms: string[];
  cover_url: string;
  hero_url: string;
  logo_url: string;
  screenshots: string[];
  artworks: string[];
}

export interface ImageSearchResult {
  url: string;
  thumb: string;
  source: string;
  width?: number;
  height?: number;
  badge?: string;
}

export interface ScanCandidate {
  title: string;
  executable_path: string;
  working_dir: string;
  size_mb: number;
  size_bytes: number;
  already_added?: boolean;
}

export interface StatsSummary {
  total_games: number;
  installed_count: number;
  uninstalled_count: number;
  completed_count: number;
  total_playtime_seconds: number;
  total_launches: number;
  avg_rating: number | null;
  status_counts: Record<string, number>;
  genre_hours: Record<string, number>;
  platform_counts: Record<string, number>;
  top_played: Game[];
  recent_played: Game[];
  recent_sessions: GameSession[];
  calendar_sessions?: GameSession[];
  daily_seconds: Record<string, number>;
  hourly_seconds?: number[];
  session_depth?: {
    quick: number;
    standard: number;
    deep: number;
    avg_seconds: number;
    total_sessions: number;
  };
}
