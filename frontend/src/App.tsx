import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { api, createStatusSocket } from "./api";
import { sound } from "./audio/soundEngine";
import { BootScreen } from "./components/BootScreen";
import { BottomPrompts } from "./components/BottomPrompts";
import { ChronicleView } from "./components/ChronicleView";
import { HeroBackdrop } from "./components/HeroBackdrop";
import { LibraryView } from "./components/LibraryView";
import { GameLaunchScreen } from "./components/GameLaunchScreen";
import { LockScreen } from "./components/LockScreen";
import { ProfileView } from "./components/ProfileView";
import type { SettingsSection } from "./components/SettingsSpace";
import { StatsHub } from "./components/StatsHub";
import { SpaceTabsNav, TopBar, type MainSpace } from "./components/TopBar";
import { triggerRumble, useController, type ControllerAction } from "./input/useController";
import type { AppSettings, Game, LauncherStatus } from "./types";
import { formatPlaytime } from "./utils/format";
import { hexToRgbString } from "./utils/format";

const AddEditGameModal = lazy(() => import("./components/AddEditGameModal").then((m) => ({ default: m.AddEditGameModal })));
const AudioSearchModal = lazy(() => import("./components/AudioSearchModal").then((m) => ({ default: m.AudioSearchModal })));
const FolderScanModal = lazy(() => import("./components/FolderScanModal").then((m) => ({ default: m.FolderScanModal })));
const GameDetailModal = lazy(() => import("./components/GameDetailModal").then((m) => ({ default: m.GameDetailModal })));
const ImageSearchModal = lazy(() => import("./components/ImageSearchModal").then((m) => ({ default: m.ImageSearchModal })));
const SettingsSpace = lazy(() => import("./components/SettingsSpace").then((m) => ({ default: m.SettingsSpace })));

const DEFAULT_SETTINGS: AppSettings = {
  layout_mode: "shelf",
  sort_by: "custom",
  sort_dir: "asc",
  filter_status: "all",
  show_boot_screen: true,
  show_lock_screen: true,
  sound_enabled: true,
  sound_volume: 0.45,
  bgm_enabled: true,
  bgm_volume: 0.35,
  bgm_source: "/audio/ambient.mp3",
  bgm_trim_start: 0,
  bgm_trim_end: 0,
  unlock_sound_source: "/audio/unlock.mp3",
  unlock_sound_trim_start: 0,
  unlock_sound_trim_end: 0,
  boot_sound_source: "/audio/boot.mp3",
  boot_sound_trim_start: 0,
  boot_sound_trim_end: 0,
  nav_sound_source: "",
  nav_sound_trim_start: 0,
  nav_sound_trim_end: 0,
  boot_sound_enabled: true,
  unlock_sound_enabled: true,
  nav_sound_enabled: true,
  rumble_enabled: true,
  accent_mode: "dynamic",
  custom_accent: "#ffffff",
  bg_blur: 0,
  bg_dim: 0.24,
  bg_vignette: 0.68,
  space_bg_blur: 22,
  card_radius: 4,
  card_scale: 1.0,
  animation_speed: "smooth",
  show_uninstalled_dim: true,
  minimize_on_launch: true,
  user_name: "Player One",
  user_avatar: "",
  profile_canon_ids: [],
  lock_background: "",
  lock_bg_blur: 16,
  lock_bg_dim: 0.42,
  lock_bg_vignette: 0.72,
  lock_message: "Press A or Enter to Ascend",
  lock_show_whisper: true,
  lock_clock_style: "classic",
  lock_clock_position: "center",
  lock_clock_color: "#ffffff",
  lock_date_position: "below",
  lock_clock_weight: 700,
  lock_clock_scale: 1.0,
  lock_date_scale: 1.0,
  shelf_position: "bottom",
  title_font_size: 22,
  fullscreen_game_world: true,
  per_game_audio_enabled: true,
  per_game_audio_fade_ms: 700,
  show_chronicle_tab: true,
  show_profile_tab: true,
  analytics_habits_enabled: true,
  card_aspect: "portrait",
  igdb_client_id: "",
  igdb_client_secret: "",
  steamgriddb_api_key: "",
  rawg_api_key: "",
  scan_directories: [],
};

function syncSoundAndBootCache(next: AppSettings, syncAmbient = true) {
  sound.enabled = next.sound_enabled;
  sound.volume = next.sound_volume;
  sound.bgmEnabled = next.bgm_enabled ?? true;
  sound.bgmVolume = next.bgm_volume ?? 0.35;
  sound.gameAmbientMasterVolume = next.game_ambient_master_volume ?? 1.0;
  sound.bgmSource = next.bgm_source || "/audio/ambient.mp3";
  sound.bgmTrimStart = next.bgm_trim_start || 0;
  sound.bgmTrimEnd = next.bgm_trim_end || 0;
  sound.unlockSource = next.unlock_sound_source || "/audio/unlock.mp3";
  sound.unlockSoundVolume = next.unlock_sound_volume ?? 0.55;
  sound.unlockTrimStart = next.unlock_sound_trim_start || 0;
  sound.unlockTrimEnd = next.unlock_sound_trim_end || 0;
  sound.bootSource = next.boot_sound_source || "/audio/boot.mp3";
  sound.bootSoundVolume = next.boot_sound_volume ?? 0.55;
  sound.bootTrimStart = next.boot_sound_trim_start || 0;
  sound.bootTrimEnd = next.boot_sound_trim_end || 0;
  sound.navSource = next.nav_sound_source || "";
  sound.navSoundVolume = next.nav_sound_volume ?? 0.55;
  sound.navTrimStart = next.nav_sound_trim_start || 0;
  sound.navTrimEnd = next.nav_sound_trim_end || 0;
  sound.bootSoundEnabled = next.boot_sound_enabled !== false;
  sound.unlockSoundEnabled = next.unlock_sound_enabled !== false;
  sound.navSoundEnabled = next.nav_sound_enabled !== false;
  if (syncAmbient) {
    sound.syncAmbient();
  }
  try {
    localStorage.setItem(
      "ascend_boot_cache",
      JSON.stringify({
        show_boot_screen: next.show_boot_screen,
        boot_sound_source: next.boot_sound_source || "/audio/boot.mp3",
        boot_sound_volume: next.boot_sound_volume ?? 0.55,
        boot_sound_enabled: next.boot_sound_enabled !== false,
        boot_sound_trim_start: next.boot_sound_trim_start || 0,
        boot_sound_trim_end: next.boot_sound_trim_end || 0,
        sound_enabled: next.sound_enabled,
        sound_volume: next.sound_volume,
      })
    );
  } catch {
    // ignore storage errors
  }
}

export function App() {
  const [games, setGames] = useState<Game[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [stage, setStage] = useState<"loading" | "boot" | "lock" | "ready">("loading");
  const [waterfallKey, setWaterfallKey] = useState(0);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [showSearchBar, setShowSearchBar] = useState(false);

  const [launcherStatus, setLauncherStatus] = useState<LauncherStatus>({
    running: false,
    game_id: null,
    started_at: null,
    elapsed_seconds: 0,
    phase: "idle",
    status_text: "",
    error: null,
  });
  const [lastLaunchedGameId, setLastLaunchedGameId] = useState<number | null>(null);

  // Separate Spaces & Modals
  const [settingsSpace, setSettingsSpace] = useState<{ open: boolean; section: SettingsSection }>({
    open: false,
    section: "games",
  });
  const [detailGame, setDetailGame] = useState<Game | null>(null);
  const [editModal, setEditModal] = useState<{ open: boolean; game?: Game | null; autoMeta?: boolean }>({
    open: false,
  });
  const [imageModal, setImageModal] = useState<{
    open: boolean;
    game?: Game;
    kind: "cover" | "hero" | "loading" | "logo" | "screenshot";
  }>({ open: false, kind: "cover" });
  const [audioModal, setAudioModal] = useState<{ open: boolean; game?: Game }>({ open: false });
  const [activeSpace, setActiveSpace] = useState<MainSpace>("library");
  const [spaceDirection, setSpaceDirection] = useState<number>(1);
  const [scanModalOpen, setScanModalOpen] = useState(false);
  const [quitConfirmOpen, setQuitConfirmOpen] = useState(false);
  const [quitChoice, setQuitChoice] = useState<"cancel" | "quit">("cancel");

  const visibleSpaces = useMemo<MainSpace[]>(() => {
    const spaces: MainSpace[] = ["library"];
    if (settings.show_chronicle_tab !== false) spaces.push("chronicle");
    spaces.push("telemetry");
    if (settings.show_profile_tab !== false) spaces.push("profile");
    return spaces;
  }, [settings.show_chronicle_tab, settings.show_profile_tab]);

  const handleChangeSpace = useCallback(
    (next: MainSpace) => {
      if (next === activeSpace) return;
      const curIdx = visibleSpaces.indexOf(activeSpace);
      const nextIdx = visibleSpaces.indexOf(next);
      setSpaceDirection(nextIdx >= curIdx ? 1 : -1);
      sound.tab();
      setActiveSpace(next);
    },
    [activeSpace, visibleSpaces]
  );
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  const refreshGames = useCallback(async () => {
    try {
      const list = await api.getGames();
      setGames(list);
      setDetailGame((cur) => (cur ? list.find((g) => g.id === cur.id) || null : null));
    } catch {
      // ignore initial race
    }
  }, []);

  const externalPadDispatchRef = useRef<(act: ControllerAction) => void>(() => {});

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const settingsPromise = api.getSettings().then((loadedSettings) => {
          if (!mounted) return;
          setSettings(loadedSettings);
          syncSoundAndBootCache(loadedSettings, true);
          setStage(
            loadedSettings.show_boot_screen
              ? "boot"
              : loadedSettings.show_lock_screen
                ? "lock"
                : "ready"
          );
        });
        const gamesPromise = api.getGames().then((loadedGames) => {
          if (!mounted) return;
          setGames(loadedGames);
        });
        await Promise.all([settingsPromise, gamesPromise]);
      } catch {
        if (mounted) setStage("ready");
      }
    })();

    const closeWs = createStatusSocket(
      (status) => {
        sound.setAmbientDucked(status.running);
        setLauncherStatus((prev) => {
          if (prev.running && !status.running) {
            refreshGames();
          }
          return status;
        });
      },
      (act) => externalPadDispatchRef.current(act as ControllerAction),
      (dx, dy) => {
        const containers = Array.from(
          document.querySelectorAll<HTMLElement>('[data-scroll-container="true"]')
        ).filter((el) => el.offsetParent !== null && el.scrollHeight > el.clientHeight);
        const target = containers[containers.length - 1];
        if (target) {
          target.scrollBy(dx, dy);
        } else {
          window.scrollBy(dx, dy);
        }
      }
    );

    // Ensure ambient soundscape starts cleanly on first user interaction if browser suspended AudioContext
    const resumeAmbient = () => {
      sound.syncAmbient();
    };
    window.addEventListener("pointerdown", resumeAmbient, { once: true });
    window.addEventListener("keydown", resumeAmbient, { once: true });

    return () => {
      mounted = false;
      closeWs();
      window.removeEventListener("pointerdown", resumeAmbient);
      window.removeEventListener("keydown", resumeAmbient);
    };
  }, [refreshGames]);

  const visibleGames = useMemo(() => {
    let list = [...games];
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter(
        (g) =>
          g.title.toLowerCase().includes(q) ||
          g.developer.toLowerCase().includes(q) ||
          g.genres.some((x) => x.toLowerCase().includes(q)) ||
          g.tags.some((x) => x.toLowerCase().includes(q))
      );
    }

    const sortBy = settings.sort_by;
    if (sortBy === "last_played") {
      list.sort((a, b) => (b.last_played_at || 0) - (a.last_played_at || 0));
    } else if (sortBy === "playtime") {
      list.sort((a, b) => (b.playtime_seconds || 0) - (a.playtime_seconds || 0));
    } else if (sortBy === "title") {
      list.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sortBy === "rating") {
      list.sort((a, b) => (b.rating || 0) - (a.rating || 0));
    } else if (sortBy === "release_year") {
      list.sort((a, b) => (b.release_year || 0) - (a.release_year || 0));
    } else if (sortBy === "added") {
      list.sort((a, b) => b.created_at - a.created_at);
    } else {
      list.sort((a, b) => a.custom_order - b.custom_order || a.id - b.id);
    }

    return list;
  }, [games, settings.sort_by, searchQuery]);

  useEffect(() => {
    if (selectedIndex >= visibleGames.length) {
      setSelectedIndex(Math.max(0, visibleGames.length - 1));
    }
  }, [visibleGames.length, selectedIndex]);

  const focusedGame = visibleGames[selectedIndex] || null;
  const completedCount = useMemo(
    () => games.filter((g) => g.status === "Completed" || g.status === "100%").length,
    [games]
  );

  // Dynamic accent color
  useEffect(() => {
    const accent =
      settings.accent_mode === "dynamic" && focusedGame?.accent_color
        ? focusedGame.accent_color
        : settings.custom_accent || "#3b82f6";
    document.documentElement.style.setProperty("--accent", accent);
    document.documentElement.style.setProperty("--accent-rgb", hexToRgbString(accent));
  }, [focusedGame?.accent_color, settings.accent_mode, settings.custom_accent]);

  // Per-game ambient audio crossfade in Library and Game World
  useEffect(() => {
    const fadeMs = settings.per_game_audio_fade_ms ?? 700;
    if (stage !== "ready" || settings.per_game_audio_enabled === false) {
      sound.setGameAmbient(null, fadeMs);
      return;
    }
    const activeGame = detailGame || (activeSpace === "library" ? focusedGame : null);
    const timer = window.setTimeout(() => {
      sound.setGameAmbient(
        activeGame?.ambient_audio_path || null,
        fadeMs,
        activeGame?.ambient_audio_volume ?? 0.65
      );
    }, 140);
    return () => window.clearTimeout(timer);
  }, [
    stage,
    activeSpace,
    detailGame?.id,
    detailGame?.ambient_audio_path,
    detailGame?.ambient_audio_volume,
    focusedGame?.id,
    focusedGame?.ambient_audio_path,
    focusedGame?.ambient_audio_volume,
    settings.per_game_audio_enabled,
    settings.per_game_audio_fade_ms,
  ]);

  const handleUpdateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      syncSoundAndBootCache(next);
      return next;
    });
    try {
      const persisted = await api.updateSettings(patch);
      setSettings(persisted);
      syncSoundAndBootCache(persisted);
    } catch {
      // keep optimistic
    }
  }, []);

  const handleLaunchGame = useCallback(
    async (game: Game) => {
      try {
        sound.launch();
        triggerRumble(settings.rumble_enabled, 0.48, 0.34, 150);
        setLastLaunchedGameId(game.id);
        const status = await api.launchGame(game.id);
        setLauncherStatus(status);
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Could not launch game");
      }
    },
    [settings.rumble_enabled, showToast]
  );

  const handleMoveGameOrder = useCallback(
    async (gameId: number, delta: number) => {
      const ordered = [...games].sort((a, b) => a.custom_order - b.custom_order || a.id - b.id);
      const idx = ordered.findIndex((g) => g.id === gameId);
      const target = idx + delta;
      if (idx === -1 || target < 0 || target >= ordered.length) return;
      const [moved] = ordered.splice(idx, 1);
      ordered.splice(target, 0, moved);
      const updated = ordered.map((g, i) => ({ ...g, custom_order: i }));
      setGames(updated);
      await api.reorderGames(updated.map((g) => g.id));
    },
    [games]
  );

  const startUnlock = useCallback(() => {
    sound.unlock();
    triggerRumble(settings.rumble_enabled, 0.55, 0.4, 150);
    setWaterfallKey((k) => k + 1);
    setStage("ready");
  }, [settings.rumble_enabled]);

  const startLock = useCallback(() => {
    sound.back();
    setStage("lock");
  }, []);

  const runningGame = games.find((g) => g.id === launcherStatus.game_id);
  const launchingGame = runningGame || games.find((g) => g.id === lastLaunchedGameId) || null;
  const launchPhase = launcherStatus.phase || (launcherStatus.running ? "running" : "idle");
  const showLaunchScreen =
    stage === "ready" &&
    Boolean(launchingGame) &&
    launchPhase !== "idle" &&
    launchPhase !== "running";

  const handleControllerAction = useCallback(
    (action: ControllerAction) => {
      if (launcherStatus.running) return;
      if (action === "fullscreen") {
        api.toggleFullscreen().catch(() => {});
        return;
      }

      if (action === "toggle_bgm") {
        const muted = sound.toggleBackgroundAudio();
        showToast(muted ? "Background sound muted" : "Background sound resumed");
        return;
      }

      if (stage === "boot") {
        if (action === "confirm" || action === "back") {
          setStage(settings.show_lock_screen ? "lock" : "ready");
        }
        return;
      }

      if (showLaunchScreen) {
        window.dispatchEvent(new CustomEvent("ascend-pad", { detail: action }));
        return;
      }

      if (stage === "lock") {
        if (quitConfirmOpen) {
          if (action === "left" || action === "right") {
            sound.move();
            setQuitChoice((c) => (c === "cancel" ? "quit" : "cancel"));
          } else if (action === "back") {
            sound.back();
            setQuitConfirmOpen(false);
          } else if (action === "confirm") {
            if (quitChoice === "quit") {
              sound.select();
              api.windowAction("close").catch(() => window.close());
            } else {
              sound.back();
              setQuitConfirmOpen(false);
            }
          }
          return;
        }
        if (action === "confirm") {
          startUnlock();
        } else if (action === "back") {
          sound.back();
          setQuitChoice("cancel");
          setQuitConfirmOpen(true);
        }
        return;
      }

      if (audioModal.open) {
        if (action === "back") {
          sound.back();
          setAudioModal({ open: false });
        }
        return;
      }
      if (imageModal.open) {
        if (action === "back") {
          sound.back();
          setImageModal((m) => ({ ...m, open: false }));
        }
        return;
      }
      if (editModal.open) {
        if (action === "back") {
          sound.back();
          setEditModal({ open: false });
        }
        return;
      }
      if (scanModalOpen) {
        if (action === "back") {
          sound.back();
          setScanModalOpen(false);
        }
        return;
      }
      if (detailGame) {
        if (action === "back") {
          sound.back();
          setDetailGame(null);
        } else if (action === "confirm" && detailGame.is_installed) {
          handleLaunchGame(detailGame);
        }
        return;
      }
      if (settingsSpace.open) {
        if (action === "menu") {
          sound.back();
          setSettingsSpace((s) => ({ ...s, open: false }));
          return;
        }
        window.dispatchEvent(new CustomEvent("ascend-settings-controller", { detail: action }));
        return;
      }

      // Pure Home Showcase Controller Navigation
      if (action === "menu") {
        sound.tab();
        setSettingsSpace({ open: true, section: "games" });
        return;
      }

      if (action === "tab_next") {
        const curIdx = visibleSpaces.indexOf(activeSpace);
        const next = visibleSpaces[(curIdx + 1) % visibleSpaces.length];
        handleChangeSpace(next);
        return;
      }

      if (action === "tab_prev") {
        const curIdx = visibleSpaces.indexOf(activeSpace);
        const prev = visibleSpaces[(curIdx - 1 + visibleSpaces.length) % visibleSpaces.length];
        handleChangeSpace(prev);
        return;
      }

      if (action === "action_y" || action === "view") {
        sound.tab();
        if (activeSpace !== "library") {
          handleChangeSpace("library");
          setShowSearchBar(true);
        } else {
          setShowSearchBar((s) => !s);
        }
        return;
      }

      if (action === "back") {
        if (showSearchBar) {
          setShowSearchBar(false);
          setSearchQuery("");
        } else {
          startLock();
        }
        return;
      }

      if (activeSpace === "library" && visibleGames.length > 0) {
        if (action === "left") {
          sound.move();
          setSelectedIndex((i) => Math.max(0, i - 1));
        } else if (action === "right") {
          sound.move();
          setSelectedIndex((i) => Math.min(visibleGames.length - 1, i + 1));
        } else if (action === "page_prev") {
          sound.move();
          setSelectedIndex((i) => Math.max(0, i - 5));
        } else if (action === "page_next") {
          sound.move();
          setSelectedIndex((i) => Math.min(visibleGames.length - 1, i + 5));
        } else if (action === "confirm" && focusedGame) {
          sound.select();
          if (focusedGame.is_installed) handleLaunchGame(focusedGame);
          else setDetailGame(focusedGame);
        } else if (action === "action_x" && focusedGame) {
          sound.select();
          setDetailGame(focusedGame);
        }
      }
    },
    [
      stage,
      settings.show_lock_screen,
      startUnlock,
      startLock,
      audioModal.open,
      imageModal.open,
      editModal.open,
      scanModalOpen,
      detailGame,
      settingsSpace.open,
      handleLaunchGame,
      visibleGames.length,
      focusedGame,
      showSearchBar,
      activeSpace,
      visibleSpaces,
      handleChangeSpace,
      showToast,
      quitConfirmOpen,
      quitChoice,
      launcherStatus.running,
      showLaunchScreen,
    ]
  );

  const [xinputCount, setXinputCount] = useState(0);
  const { inputMode, connectedPadCount, dispatchExternalGamepadAction } = useController(
    handleControllerAction,
    {
      disabled: launcherStatus.running,
      xinputActive: xinputCount > 0,
      rumbleEnabled: settings.rumble_enabled,
      onRightStickScroll: (dx, dy) => {
        const containers = Array.from(
          document.querySelectorAll<HTMLElement>('[data-scroll-container="true"]')
        ).filter((el) => el.offsetParent !== null && el.scrollHeight > el.clientHeight);
        const target = containers[containers.length - 1];
        if (target) target.scrollBy(dx, dy);
      },
    }
  );
  externalPadDispatchRef.current = dispatchExternalGamepadAction;

  useEffect(() => {
    if (launcherStatus.running) return;
    const check = () => {
      api
        .getSystemStatus()
        .then((s) => setXinputCount(s.controllers || 0))
        .catch(() => {});
    };
    check();
    const id = window.setInterval(check, 8000);
    return () => window.clearInterval(id);
  }, [launcherStatus.running]);

  // Prefer authoritative Windows XInput count; only fall back to 1 if browser sees a non-XInput pad
  const effectivePadCount = xinputCount > 0 ? xinputCount : (connectedPadCount > 0 ? 1 : 0);

  const promptItems = useMemo(
    () => [
      {
        xbox: "≡",
        key: "M",
        label: "Settings",
        onClick: () => setSettingsSpace({ open: true, section: "games" }),
      },
      {
        xbox: "Y",
        key: "Y",
        label: "Search",
        onClick: () => setShowSearchBar((v) => !v),
      },
      {
        xbox: "X",
        key: "X",
        label: "Details",
        onClick: () => {
          if (focusedGame) setDetailGame(focusedGame);
        },
      },
      {
        xbox: "A",
        key: "Enter",
        label: focusedGame?.is_installed ? "Play" : "View",
        onClick: () => {
          if (focusedGame) {
            if (focusedGame.is_installed) handleLaunchGame(focusedGame);
            else setDetailGame(focusedGame);
          }
        },
      },
      {
        xbox: "B",
        key: "Esc",
        label: "Lock",
        onClick: startLock,
      },
    ],
    [focusedGame, handleLaunchGame, startLock]
  );

  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", position: "relative", background: "#000000" }}>
      {stage === "ready" && !launcherStatus.running && (
        <HeroBackdrop game={focusedGame || games[0] || null} settings={settings} />
      )}

      <AnimatePresence>
        {stage === "boot" && (
          <BootScreen onFinish={() => setStage(settings.show_lock_screen ? "lock" : "ready")} />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {stage === "lock" && (
          <LockScreen
            games={games}
            settings={settings}
            connectedPadCount={effectivePadCount}
            onUnlock={startUnlock}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {stage === "lock" && quitConfirmOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setQuitConfirmOpen(false)}
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 95,
              background: "rgba(0, 0, 0, 0.65)",
              backdropFilter: "blur(14px)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={(e) => e.stopPropagation()}
              style={{
                width: "100%",
                maxWidth: 360,
                padding: "24px 26px",
                borderRadius: 14,
                background: "#0b0c10",
                border: "1px solid rgba(255,255,255,0.14)",
                boxShadow: "0 24px 60px rgba(0,0,0,0.85)",
                display: "flex",
                flexDirection: "column",
                gap: 18,
              }}
            >
              <div>
                <div className="font-display" style={{ fontSize: 19, fontWeight: 600, color: "#ffffff" }}>
                  Quit Ascend?
                </div>
                <div style={{ fontSize: 13, color: "rgba(255,255,255,0.62)", marginTop: 6 }}>
                  Are you sure you want to close the launcher?
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                <button
                  type="button"
                  onClick={() => {
                    sound.back();
                    setQuitConfirmOpen(false);
                  }}
                  style={{
                    padding: "8px 18px",
                    borderRadius: 8,
                    border: quitChoice === "cancel" ? "1px solid #ffffff" : "1px solid rgba(255,255,255,0.14)",
                    background: quitChoice === "cancel" ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.04)",
                    color: "#ffffff",
                    fontSize: 13,
                    fontWeight: 500,
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    sound.select();
                    api.windowAction("close").catch(() => window.close());
                  }}
                  style={{
                    padding: "8px 18px",
                    borderRadius: 8,
                    border: quitChoice === "quit" ? "1px solid #f87171" : "1px solid rgba(248,113,113,0.35)",
                    background: quitChoice === "quit" ? "rgba(248,113,113,0.24)" : "rgba(248,113,113,0.1)",
                    color: "#fecaca",
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  Quit
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showLaunchScreen && launchingGame && (
          <GameLaunchScreen
            game={launchingGame}
            status={launcherStatus}
            inputMode={inputMode}
            onRetry={() => handleLaunchGame(launchingGame)}
            onDismiss={async () => {
              setLastLaunchedGameId(null);
              setLauncherStatus({
                running: false,
                game_id: null,
                started_at: null,
                elapsed_seconds: 0,
                phase: "idle",
                status_text: "",
                error: null,
              });
              try {
                await api.dismissLaunchStatus();
              } catch {
                // already cleared locally
              }
            }}
          />
        )}
      </AnimatePresence>

      {stage === "ready" && launcherStatus.running && launchPhase === "running" && (
        <div
          style={{
            position: "relative",
            flex: 1,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 10,
            background: "#000000",
            color: "rgba(255,255,255,0.72)",
          }}
        >
          <div className="font-display" style={{ fontSize: 18, fontWeight: 600, color: "#ffffff" }}>
            {runningGame?.title || "Game Running"}
          </div>
          <div style={{ fontSize: 12.5, color: "rgba(255,255,255,0.48)" }}>
            Ascend is in sleep mode · Tracking playtime ({formatPlaytime(launcherStatus.elapsed_seconds)})
          </div>
          <button
            type="button"
            onClick={async () => {
              try {
                const next = await api.stopTracking();
                setLauncherStatus(next);
                if (!next.running) {
                  const refreshed = await api.getGames();
                  setGames(refreshed);
                }
              } catch {
                // ignore
              }
            }}
            style={{
              position: "absolute",
              right: 24,
              bottom: 24,
              padding: "8px 18px",
              borderRadius: 999,
              background: "transparent",
              border: "1px solid rgba(255,255,255,0.24)",
              color: "rgba(255,255,255,0.72)",
              fontSize: 12,
              fontWeight: 500,
              letterSpacing: "0.02em",
              cursor: "pointer",
              transition: "border-color 0.16s ease, color 0.16s ease",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = "rgba(255,255,255,0.55)";
              e.currentTarget.style.color = "#ffffff";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = "rgba(255,255,255,0.24)";
              e.currentTarget.style.color = "rgba(255,255,255,0.72)";
            }}
          >
            End Tracking
          </button>
        </div>
      )}

      {stage === "ready" && !launcherStatus.running && (
        <>
          {activeSpace !== "library" && (
            <div
              style={{
                position: "fixed",
                inset: 0,
                zIndex: 5,
                pointerEvents: "none",
                background: "rgba(9, 9, 11, 0.74)",
                backdropFilter: `blur(${settings.space_bg_blur ?? 22}px)`,
              }}
            />
          )}

          <motion.div
            key={`topbar-${waterfallKey}`}
            initial={waterfallKey > 0 ? { opacity: 0, y: -40 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, delay: waterfallKey > 0 ? 0.28 : 0, ease: [0.16, 1, 0.3, 1] }}
            style={{ position: "relative", zIndex: 20 }}
          >
            <TopBar
              settings={settings}
              activeSpace={activeSpace}
              onChangeSpace={handleChangeSpace}
              hideTabs={settings.shelf_position === "top"}
              completedCount={completedCount}
              connectedPadCount={effectivePadCount}
              launcherStatus={launcherStatus}
              runningGameTitle={runningGame?.title}
              onOpenSearch={() => {
                handleChangeSpace("library");
                setShowSearchBar((v) => !v);
              }}
              onOpenSettings={(section = "games") => setSettingsSpace({ open: true, section })}
            />
          </motion.div>

          <div style={{ position: "relative", flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
            <AnimatePresence mode="wait" initial={false}>
              {activeSpace === "library" && (
                <motion.div
                  key="space-library"
                  initial={{ opacity: 0, scale: 0.982, filter: "blur(12px)" }}
                  animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                  exit={{ opacity: 0, scale: 0.982, filter: "blur(12px)" }}
                  transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
                  style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", willChange: "transform, opacity, filter" }}
                >
                  <LibraryView
                    games={visibleGames}
                    allGamesCount={games.length}
                    selectedIndex={selectedIndex}
                    waterfallKey={waterfallKey}
                    onSelectIndex={setSelectedIndex}
                    settings={settings}
                    searchQuery={searchQuery}
                    onSearchChange={setSearchQuery}
                    showSearchBar={showSearchBar}
                    onCloseSearchBar={() => setShowSearchBar(false)}
                    onLaunchGame={handleLaunchGame}
                    onOpenDetails={(g) => setDetailGame(g)}
                    onOpenSettings={(section = "games") => setSettingsSpace({ open: true, section })}
                    launcherStatus={launcherStatus}
                  />
                </motion.div>
              )}

              {activeSpace === "chronicle" && (
                <motion.div
                  key="space-chronicle"
                  initial={{ opacity: 0, scale: 0.975, filter: "blur(10px)" }}
                  animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                  exit={{ opacity: 0, scale: 0.975, filter: "blur(10px)" }}
                  transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                  style={{
                    position: "relative",
                    zIndex: 10,
                    flex: 1,
                    minHeight: 0,
                    display: "flex",
                    flexDirection: "column",
                    willChange: "transform, opacity, filter",
                    WebkitMaskImage: "linear-gradient(to bottom, transparent 0px, black 22px, black calc(100% - 28px), transparent 100%)",
                    maskImage: "linear-gradient(to bottom, transparent 0px, black 22px, black calc(100% - 28px), transparent 100%)",
                  }}
                >
                  <ChronicleView games={games} onSelectGame={(g) => setDetailGame(g)} />
                </motion.div>
              )}

              {activeSpace === "telemetry" && (
                <motion.div
                  key="space-telemetry"
                  initial={{ opacity: 0, scale: 0.975, filter: "blur(10px)" }}
                  animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                  exit={{ opacity: 0, scale: 0.975, filter: "blur(10px)" }}
                  transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                  className="no-scrollbar"
                  data-scroll-container="true"
                  style={{
                    position: "relative",
                    zIndex: 10,
                    flex: 1,
                    minHeight: 0,
                    overflowY: "auto",
                    willChange: "transform, opacity, filter",
                    WebkitMaskImage: "linear-gradient(to bottom, transparent 0px, black 22px, black calc(100% - 28px), transparent 100%)",
                    maskImage: "linear-gradient(to bottom, transparent 0px, black 22px, black calc(100% - 28px), transparent 100%)",
                  }}
                >
                  <StatsHub games={games} onSelectGame={(g) => setDetailGame(g)} />
                </motion.div>
              )}

              {activeSpace === "profile" && (
                <motion.div
                  key="space-profile"
                  initial={{ opacity: 0, scale: 0.975, filter: "blur(10px)" }}
                  animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                  exit={{ opacity: 0, scale: 0.975, filter: "blur(10px)" }}
                  transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                  style={{
                    position: "relative",
                    zIndex: 10,
                    flex: 1,
                    minHeight: 0,
                    display: "flex",
                    flexDirection: "column",
                    willChange: "transform, opacity, filter",
                    WebkitMaskImage: "linear-gradient(to bottom, transparent 0px, black 22px, black calc(100% - 28px), transparent 100%)",
                    maskImage: "linear-gradient(to bottom, transparent 0px, black 22px, black calc(100% - 28px), transparent 100%)",
                  }}
                >
                  <ProfileView
                    games={games}
                    settings={settings}
                    onSelectGame={(g) => setDetailGame(g)}
                    onUpdateSettings={handleUpdateSettings}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {settings.shelf_position === "top" && (
            <div
              style={{
                position: "relative",
                zIndex: 20,
                display: "flex",
                justifyContent: "center",
                padding: "4px 52px 2px",
              }}
            >
              <SpaceTabsNav
                settings={settings}
                activeSpace={activeSpace}
                onChangeSpace={handleChangeSpace}
              />
            </div>
          )}

          <BottomPrompts inputMode={inputMode} items={promptItems} />
        </>
      )}

      {/* Separate Settings & Management Space */}
      <AnimatePresence>
        {settingsSpace.open && (
          <Suspense fallback={null}>
            <SettingsSpace
              initialSection={settingsSpace.section}
              inputMode={inputMode}
              games={games}
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
              onSettingsReplaced={(next) => {
                setSettings(next);
                syncSoundAndBootCache(next);
              }}
              onAddGame={() => setEditModal({ open: true, game: null })}
              onScanFolder={() => setScanModalOpen(true)}
              onEditGame={(g, autoMeta) => setEditModal({ open: true, game: g, autoMeta })}
              onSearchArt={(g, kind) => setImageModal({ open: true, game: g, kind })}
              onSearchAudio={(g) => setAudioModal({ open: true, game: g })}
              onMoveGameOrder={handleMoveGameOrder}
              onDeleteGame={async (g) => {
                await api.deleteGame(g.id);
                setGames((prev) => prev.filter((x) => x.id !== g.id));
                showToast(`Removed ${g.title}`);
              }}
              onOpenGameDetails={(g) => setDetailGame(g)}
              onClose={() => setSettingsSpace((s) => ({ ...s, open: false }))}
            />
          </Suspense>
        )}
      </AnimatePresence>

      {/* Game Details Showcase / Fullscreen Game World */}
      <AnimatePresence>
        {detailGame && (
          <Suspense fallback={null}>
            <GameDetailModal
              game={detailGame}
              isRunning={launcherStatus.running && launcherStatus.game_id === detailGame.id}
              fullscreen={settings.fullscreen_game_world !== false}
              analyticsEnabled={settings.analytics_habits_enabled !== false}
              perGameAudioEnabled={settings.per_game_audio_enabled !== false}
              audioFadeMs={settings.per_game_audio_fade_ms ?? 700}
              onLaunch={handleLaunchGame}
              onEdit={(g) => setEditModal({ open: true, game: g })}
              onImportMeta={(g) => setEditModal({ open: true, game: g, autoMeta: true })}
              onSearchArt={(g, kind) => setImageModal({ open: true, game: g, kind })}
              onSearchAudio={(g) => setAudioModal({ open: true, game: g })}
              onUpdated={(updated) => {
                setGames((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
                setDetailGame(updated);
              }}
              onDeleted={(gid) => {
                setGames((prev) => prev.filter((x) => x.id !== gid));
                setDetailGame(null);
              }}
              onClose={() => setDetailGame(null)}
            />
          </Suspense>
        )}
      </AnimatePresence>

      {/* Add / Edit / IGDB Modal */}
      <AnimatePresence>
        {editModal.open && (
          <Suspense fallback={null}>
            <AddEditGameModal
              game={editModal.game}
              autoOpenMetadata={editModal.autoMeta}
              onSaved={(saved) => {
                setGames((prev) => {
                  const exists = prev.some((g) => g.id === saved.id);
                  return exists ? prev.map((g) => (g.id === saved.id ? saved : g)) : [...prev, saved];
                });
                setDetailGame((cur) => (cur && cur.id === saved.id ? saved : cur));
              }}
              onClose={() => setEditModal({ open: false })}
            />
          </Suspense>
        )}
      </AnimatePresence>

      {/* In-App Image Search Modal */}
      <AnimatePresence>
        {imageModal.open && imageModal.game && (
          <Suspense fallback={null}>
            <ImageSearchModal
              game={imageModal.game}
              initialKind={imageModal.kind}
              cardAspect={settings.card_aspect || "portrait"}
              onApplied={(updated) => {
                setGames((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
                setDetailGame((cur) => (cur && cur.id === updated.id ? updated : cur));
              }}
              onClose={() => setImageModal((m) => ({ ...m, open: false }))}
            />
          </Suspense>
        )}
      </AnimatePresence>

      {/* In-App Per-Game Ambient Audio Modal */}
      <AnimatePresence>
        {audioModal.open && audioModal.game && (
          <Suspense fallback={null}>
            <AudioSearchModal
              game={audioModal.game}
              onApplied={(updated) => {
                setGames((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
                setDetailGame((cur) => (cur && cur.id === updated.id ? updated : cur));
              }}
              onClose={() => setAudioModal({ open: false })}
            />
          </Suspense>
        )}
      </AnimatePresence>

      {/* Folder Scanner Modal */}
      <AnimatePresence>
        {scanModalOpen && (
          <Suspense fallback={null}>
            <FolderScanModal onImported={refreshGames} onClose={() => setScanModalOpen(false)} />
          </Suspense>
        )}
      </AnimatePresence>

      {toast && (
        <div
          className="glass-modal"
          style={{
            position: "fixed",
            bottom: 54,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 95,
            padding: "8px 16px",
            borderRadius: 6,
            fontSize: 12.5,
            fontWeight: 500,
          }}
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
