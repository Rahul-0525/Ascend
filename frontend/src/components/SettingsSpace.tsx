import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BarChart3,
  Check,
  ChevronDown,
  Database,
  Edit3,
  FolderSearch,
  Gamepad2,
  Globe,
  Image,
  KeyRound,
  Music,
  Palette,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  User,
} from "lucide-react";
import { api, mediaUrl } from "../api";
import { sound } from "../audio/soundEngine";
import type { InputMode } from "../input/useController";
import type { AppSettings, Game } from "../types";
import { formatPlaytime } from "../utils/format";
import { AudioTrimControl } from "./AudioTrimControl";
import { ClockStyleThumb, LiveLockPreview } from "./LockClockPreview";
import { CLOCK_STYLES } from "./lockRenderer";
import { StatsHub } from "./StatsHub";

export type SettingsSection = "games" | "profile" | "stats" | "appearance" | "apis";

function CollapsibleGroup({
  title,
  subtitle,
  defaultOpen = true,
  collapseSignal = 0,
  children,
}: {
  title: string;
  subtitle?: string;
  defaultOpen?: boolean;
  collapseSignal?: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);

  useEffect(() => {
    if (collapseSignal > 0) {
      setOpen(false);
    }
  }, [collapseSignal]);

  return (
    <div
      data-group-container="true"
      style={{
        borderRadius: 10,
        border: "1px solid var(--border)",
        background: "#0a0a0c",
        overflow: "hidden",
      }}
    >
      <button
        type="button"
        data-group-header="true"
        data-group-open={String(open)}
        onClick={() => setOpen((v) => !v)}
        style={{
          width: "100%",
          padding: "14px 18px",
          background: "transparent",
          border: "none",
          borderRadius: open ? "10px 10px 0 0" : 10,
          borderBottom: open ? "1px solid rgba(255,255,255,0.06)" : "none",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          cursor: "pointer",
          color: "#fafafa",
          textAlign: "left",
        }}
      >
        <div>
          <div style={{ fontSize: 13.5, fontWeight: 600 }}>{title}</div>
          {subtitle && (
            <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2 }}>{subtitle}</div>
          )}
        </div>
        <ChevronDown
          size={16}
          color="#a1a1aa"
          style={{
            transform: open ? "rotate(0deg)" : "rotate(-90deg)",
            transition: "transform 0.16s ease",
            flexShrink: 0,
          }}
        />
      </button>
      {open && (
        <div data-group-body="true" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 16 }}>
          {children}
        </div>
      )}
    </div>
  );
}

interface SettingsSpaceProps {
  initialSection?: SettingsSection;
  inputMode?: InputMode;
  games: Game[];
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void> | void;
  onSettingsReplaced: (next: AppSettings) => void;
  onAddGame: () => void;
  onScanFolder: () => void;
  onEditGame: (game: Game, autoMeta?: boolean) => void;
  onSearchArt: (game: Game, kind: "cover" | "hero" | "logo") => void;
  onSearchAudio: (game: Game) => void;
  onMoveGameOrder: (gameId: number, delta: number) => void;
  onDeleteGame: (game: Game) => void;
  onOpenGameDetails: (game: Game) => void;
  onClose: () => void;
}

export function SettingsSpace({
  initialSection = "games",
  inputMode = "keyboard",
  games,
  settings,
  onUpdateSettings,
  onSettingsReplaced,
  onAddGame,
  onScanFolder,
  onEditGame,
  onSearchArt,
  onSearchAudio,
  onMoveGameOrder,
  onDeleteGame,
  onOpenGameDetails,
  onClose,
}: SettingsSpaceProps) {
  const [section, setSection] = useState<SettingsSection>(initialSection);
  const [userName, setUserName] = useState(settings.user_name || "Player One");
  const [lockMessage, setLockMessage] = useState(settings.lock_message || "Press A or Enter to Ascend");
  const [avatarUrlInput, setAvatarUrlInput] = useState("");
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [lockBgUrlInput, setLockBgUrlInput] = useState("");
  const [lockBgBusy, setLockBgBusy] = useState(false);

  const [igdbId, setIgdbId] = useState(settings.igdb_client_id || "");
  const [igdbSecret, setIgdbSecret] = useState(settings.igdb_client_secret || "");
  const [sgdbKey, setSgdbKey] = useState(settings.steamgriddb_api_key || "");
  const [rawgKey, setRawgKey] = useState(settings.rawg_api_key || "");
  const [bgmUrlInput, setBgmUrlInput] = useState("");
  const [bgmBusy, setBgmBusy] = useState(false);
  const [unlockUrlInput, setUnlockUrlInput] = useState("");
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [bootUrlInput, setBootUrlInput] = useState("");
  const [bootBusy, setBootBusy] = useState(false);
  const [navUrlInput, setNavUrlInput] = useState("");
  const [navBusy, setNavBusy] = useState(false);
  const [clockStylesOpen, setClockStylesOpen] = useState(false);
  const [collapseAllSignal, setCollapseAllSignal] = useState(0);
  const [savedNotice, setSavedNotice] = useState("");
  const [focusZone, setFocusZone] = useState<"sections" | "content" | "group">("sections");
  const focusZoneRef = useRef<"sections" | "content" | "group">("sections");
  focusZoneRef.current = focusZone;
  const activeGroupRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const contentRef = useRef<HTMLElement>(null);

  const orderedGames = [...games].sort((a, b) => a.custom_order - b.custom_order || a.id - b.id);
  const avatarSrc = mediaUrl(settings.user_avatar);

  const notify = (msg: string) => {
    setSavedNotice(msg);
    window.setTimeout(() => setSavedNotice((c) => (c === msg ? "" : c)), 2200);
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarBusy(true);
    try {
      const res = await api.uploadImage(file, "avatar");
      if (res.settings) onSettingsReplaced(res.settings);
      notify("Profile photo updated");
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleAvatarUrlApply = async () => {
    if (!avatarUrlInput.trim()) return;
    setAvatarBusy(true);
    try {
      const res = await api.applyImage(avatarUrlInput.trim(), "avatar");
      if (res.settings) onSettingsReplaced(res.settings);
      setAvatarUrlInput("");
      notify("Profile photo updated");
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleLockBgUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLockBgBusy(true);
    try {
      const res = await api.uploadImage(file, "lock_bg");
      if (res.settings) onSettingsReplaced(res.settings);
      notify("Lock screen background updated");
    } finally {
      setLockBgBusy(false);
    }
  };

  const handleLockBgUrlApply = async () => {
    if (!lockBgUrlInput.trim()) return;
    setLockBgBusy(true);
    try {
      const res = await api.applyImage(lockBgUrlInput.trim(), "lock_bg");
      if (res.settings) onSettingsReplaced(res.settings);
      setLockBgUrlInput("");
      notify("Lock screen background updated");
    } finally {
      setLockBgBusy(false);
    }
  };

  const navItems: { id: SettingsSection; label: string; icon: typeof Gamepad2 }[] = [
    { id: "games", label: "Library", icon: Gamepad2 },
    { id: "profile", label: "Profile", icon: User },
    { id: "stats", label: "Telemetry", icon: BarChart3 },
    { id: "appearance", label: "Experience", icon: Palette },
    { id: "apis", label: "Integrations", icon: KeyRound },
  ];

  useEffect(() => {
    if (inputMode === "keyboard") {
      (document.activeElement as HTMLElement | null)?.blur?.();
    }
  }, [inputMode]);

  // Full controller navigation inside Settings (D-pad / sticks, A to toggle/click, LB/RB to switch sections, Left/Right on sliders)
  useEffect(() => {
    const sectionIds: SettingsSection[] = ["games", "profile", "stats", "appearance", "apis"];

    const getFocusables = (scope: "content" | "group" = "content"): HTMLElement[] => {
      const root =
        scope === "group" && activeGroupRef.current
          ? activeGroupRef.current.querySelector<HTMLElement>('[data-group-body="true"]') || contentRef.current
          : contentRef.current;
      if (!root) return [];
      const all = Array.from(
        root.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not([type="file"]):not(:disabled), select:not(:disabled), label.btn-primary, label.btn-ghost'
        )
      ).filter((el) => el.offsetParent !== null);
      if (scope === "content") {
        // At content/section-group level, skip controls inside collapsible group bodies so D-Pad steps cleanly between group headers
        return all.filter((el) => !el.closest('[data-group-body="true"]'));
      }
      return all;
    };

    const focusAt = (el: HTMLElement | undefined) => {
      if (!el) return;
      if (el.tagName === "LABEL" && !el.hasAttribute("tabindex")) {
        el.setAttribute("tabindex", "0");
      }
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: "nearest", behavior: "smooth" });
    };

    const stepSlider = (input: HTMLInputElement, dir: number) => {
      const min = input.min !== "" ? Number(input.min) : 0;
      const max = input.max !== "" ? Number(input.max) : 100;
      const step = input.step !== "" && input.step !== "any" ? Number(input.step) : (max - min) / 20 || 1;
      const cur = Number(input.value) || 0;
      const decimals = (String(step).split(".")[1] || "").length;
      const next = Number(Math.min(max, Math.max(min, cur + dir * step)).toFixed(decimals));
      if (next === cur) return;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(input, String(next));
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      sound.move();
    };

    const onCtrl = (e: Event) => {
      const action = (e as CustomEvent<string>).detail;
      if (!action) return;

      if (action === "action_x") {
        sound.back();
        setCollapseAllSignal((n) => n + 1);
        setClockStylesOpen(false);
        if (focusZoneRef.current === "group") {
          const header = activeGroupRef.current?.querySelector<HTMLElement>('[data-group-header="true"]');
          activeGroupRef.current = null;
          setFocusZone("content");
          window.setTimeout(() => {
            if (header) focusAt(header);
            else focusAt(getFocusables("content")[0]);
          }, 30);
        }
        return;
      }

      if (action === "back") {
        if (focusZoneRef.current === "group") {
          sound.back();
          const header = activeGroupRef.current?.querySelector<HTMLElement>('[data-group-header="true"]');
          activeGroupRef.current = null;
          setFocusZone("content");
          window.setTimeout(() => {
            if (header) focusAt(header);
            else focusAt(getFocusables("content")[0]);
          }, 20);
        } else if (focusZoneRef.current === "content") {
          sound.back();
          (document.activeElement as HTMLElement | null)?.blur?.();
          setFocusZone("sections");
        } else {
          sound.back();
          onCloseRef.current();
        }
        return;
      }

      if (action === "tab_next" || action === "tab_prev") {
        sound.tab();
        activeGroupRef.current = null;
        if (focusZoneRef.current === "group") setFocusZone("content");
        setSection((cur) => {
          const idx = sectionIds.indexOf(cur);
          const nextIdx =
            action === "tab_next"
              ? (idx + 1) % sectionIds.length
              : (idx - 1 + sectionIds.length) % sectionIds.length;
          return sectionIds[nextIdx];
        });
        if (focusZoneRef.current !== "sections") {
          window.setTimeout(() => {
            const list = getFocusables("content");
            focusAt(list[0]);
          }, 40);
        }
        return;
      }

      // Level 1: Sidebar sections
      if (focusZoneRef.current === "sections") {
        if (action === "down" || action === "up") {
          sound.move();
          setSection((cur) => {
            const idx = sectionIds.indexOf(cur);
            const nextIdx =
              action === "down"
                ? Math.min(sectionIds.length - 1, idx + 1)
                : Math.max(0, idx - 1);
            return sectionIds[nextIdx];
          });
          return;
        }
        if (action === "confirm" || action === "right") {
          sound.select();
          setFocusZone("content");
          window.setTimeout(() => {
            const list = getFocusables("content");
            focusAt(list[0]);
          }, 30);
          return;
        }
        return;
      }

      // Level 2 ("content": group headers & top-level buttons) or Level 3 ("group": controls inside one CollapsibleGroup)
      if (action === "page_prev" || action === "page_next") {
        contentRef.current?.scrollBy({ top: action === "page_next" ? 280 : -280, behavior: "smooth" });
        return;
      }

      const active = document.activeElement as HTMLElement | null;
      if (
        (action === "left" || action === "right") &&
        active instanceof HTMLInputElement &&
        active.type === "range"
      ) {
        stepSlider(active, action === "right" ? 1 : -1);
        return;
      }

      const scope = focusZoneRef.current === "group" ? "group" : "content";
      const list = getFocusables(scope);
      if (list.length === 0) return;
      const curIdx = active ? list.indexOf(active) : -1;

      if (action === "down" || action === "right") {
        sound.move();
        const nextIdx = curIdx === -1 ? 0 : Math.min(list.length - 1, curIdx + 1);
        focusAt(list[nextIdx]);
        return;
      }

      if (action === "up" || action === "left") {
        sound.move();
        const prevIdx = curIdx === -1 ? 0 : Math.max(0, curIdx - 1);
        focusAt(list[prevIdx]);
        return;
      }

      if (action === "confirm") {
        const target = curIdx >= 0 ? list[curIdx] : list[0];
        if (!target) return;

        // Pressing A on a CollapsibleGroup header opens it (if closed) and enters its inner subsections/controls
        if (target.dataset.groupHeader === "true") {
          const container = target.closest<HTMLElement>('[data-group-container="true"]');
          if (container) {
            sound.select();
            if (target.dataset.groupOpen !== "true") {
              target.click();
            }
            activeGroupRef.current = container;
            setFocusZone("group");
            window.setTimeout(() => {
              const inner = getFocusables("group");
              focusAt(inner[0]);
            }, 40);
            return;
          }
        }

        sound.select();
        if (target instanceof HTMLInputElement && target.type !== "checkbox" && target.type !== "radio") {
          target.focus();
          if (target.type === "color") target.click();
        } else {
          target.click();
        }
      }
    };

    window.addEventListener("ascend-settings-controller", onCtrl);
    return () => window.removeEventListener("ascend-settings-controller", onCtrl);
  }, []);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 55,
        background: "#000000",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "18px 40px",
          borderBottom: "1px solid var(--border)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <button className="btn-ghost" onClick={onClose} style={{ padding: "7px 12px" }}>
            <ArrowLeft size={15} />
            Home
          </button>
          <span className="font-display" style={{ fontSize: 18, fontWeight: 600 }}>
            Settings
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {savedNotice && (
            <span className="pill pill-active">
              <Check size={12} />
              {savedNotice}
            </span>
          )}
        </div>
      </div>

      {/* Layout */}
      <div style={{ flex: 1, display: "grid", gridTemplateColumns: "220px 1fr", minHeight: 0 }}>
        <aside
          style={{
            borderRight: "1px solid var(--border)",
            padding: "20px 14px",
            display: "flex",
            flexDirection: "column",
            gap: 4,
            background: "#050507",
          }}
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setSection(item.id);
                  setFocusZone("sections");
                }}
                style={{
                  border: active
                    ? focusZone === "sections" && inputMode === "gamepad"
                      ? "1px solid rgba(255,255,255,0.85)"
                      : "1px solid rgba(255,255,255,0.22)"
                    : "1px solid transparent",
                  borderRadius: 6,
                  padding: "10px 12px",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  fontSize: 13.5,
                  fontWeight: active ? 600 : 500,
                  textAlign: "left",
                  color: active ? "#ffffff" : "var(--text-secondary)",
                  background: active ? "#121216" : "transparent",
                }}
              >
                <Icon size={15} color={active ? "#ffffff" : "var(--text-muted)"} />
                {item.label}
              </button>
            );
          })}
        </aside>

        <main
          ref={contentRef}
          data-pad-settings={inputMode === "gamepad" ? "true" : "false"}
          data-scroll-container="true"
          style={{ flex: 1, overflowY: "auto", padding: "28px 40px" }}
        >
          <style>{`
            [data-pad-settings="false"] *:focus {
              outline: none !important;
            }
            [data-pad-settings="true"] button:not(.toggle-switch):focus,
            [data-pad-settings="true"] input:not([type="range"]):focus,
            [data-pad-settings="true"] select:focus,
            [data-pad-settings="true"] label:focus {
              outline: none !important;
              box-shadow: inset 0 0 0 1px rgba(255,255,255,0.85) !important;
            }
            [data-pad-settings="true"] button.toggle-switch:focus {
              outline: 1px solid rgba(255,255,255,0.92) !important;
              outline-offset: 2px !important;
              box-shadow: none !important;
            }
            [data-pad-settings="true"] input[type="range"]:focus {
              outline: 1px solid rgba(255,255,255,0.85) !important;
              outline-offset: 2px !important;
              border-radius: 6px;
            }
          `}</style>
          {section === "games" && (
            <div style={{ maxWidth: 980, display: "flex", flexDirection: "column", gap: 18 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                <div>
                  <h2 className="font-display" style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>
                    Library ({orderedGames.length})
                  </h2>
                  <p style={{ margin: "3px 0 0", fontSize: 12.5, color: "var(--text-secondary)" }}>
                    Add games, set home screen order, sync IGDB data, or customize artwork.
                  </p>
                </div>

                <div style={{ display: "flex", gap: 8 }}>
                  <button className="btn-ghost" onClick={onScanFolder}>
                    <FolderSearch size={14} />
                    Scan Folder
                  </button>
                  <button className="btn-primary" onClick={onAddGame}>
                    <Plus size={14} />
                    Add Game
                  </button>
                </div>
              </div>

              {orderedGames.length === 0 ? (
                <div style={{ borderRadius: 8, border: "1px solid var(--border)", padding: 40, textAlign: "center", color: "var(--text-secondary)", fontSize: 13 }}>
                  No games yet. Click Add Game or Scan Folder to begin.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", border: "1px solid var(--border)", borderRadius: 8, overflow: "hidden" }}>
                  {orderedGames.map((g, idx) => (
                    <div
                      key={g.id}
                      style={{
                        padding: "11px 14px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 14,
                        background: idx % 2 === 0 ? "#08080a" : "#0b0b0e",
                        borderBottom: idx < orderedGames.length - 1 ? "1px solid var(--border)" : "none",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                        <span style={{ width: 22, fontSize: 11.5, color: "var(--text-muted)", textAlign: "center" }}>
                          {idx + 1}
                        </span>
                        {g.cover_path ? (
                          <img
                            src={mediaUrl(g.cover_path)}
                            alt={g.title}
                            style={{
                              width: (settings.card_aspect || "portrait") === "portrait" ? 34 : 42,
                              height: (settings.card_aspect || "portrait") === "portrait" ? 50 : 42,
                              borderRadius: 4,
                              objectFit: "cover",
                              flexShrink: 0,
                            }}
                          />
                        ) : (
                          <div
                            style={{
                              width: (settings.card_aspect || "portrait") === "portrait" ? 34 : 42,
                              height: (settings.card_aspect || "portrait") === "portrait" ? 50 : 42,
                              borderRadius: 4,
                              background: "#141418",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              flexShrink: 0,
                            }}
                          >
                            <Gamepad2 size={16} color="var(--text-muted)" />
                          </div>
                        )}
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {g.title}
                          </div>
                          <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 1 }}>
                            {g.is_installed ? "Installed" : "Library"} · {g.status} · {formatPlaytime(g.playtime_seconds)}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                        <button className="btn-ghost" onClick={() => onMoveGameOrder(g.id, -1)} disabled={idx === 0} style={{ padding: 6 }}>
                          <ArrowUp size={13} />
                        </button>
                        <button className="btn-ghost" onClick={() => onMoveGameOrder(g.id, 1)} disabled={idx === orderedGames.length - 1} style={{ padding: 6 }}>
                          <ArrowDown size={13} />
                        </button>
                        <button className="btn-ghost" onClick={() => onEditGame(g)} style={{ padding: "6px 10px", fontSize: 12 }}>
                          <Edit3 size={12} />
                          Edit
                        </button>
                        <button className="btn-ghost" onClick={() => onEditGame(g, true)} style={{ padding: "6px 10px", fontSize: 12 }}>
                          <Database size={12} />
                          IGDB
                        </button>
                        <button className="btn-ghost" onClick={() => onSearchArt(g, "cover")} style={{ padding: "6px 10px", fontSize: 12 }}>
                          <Image size={12} />
                          Cover
                        </button>
                        <button className="btn-ghost" onClick={() => onSearchArt(g, "hero")} style={{ padding: "6px 10px", fontSize: 12 }}>
                          <Sparkles size={12} />
                          Hero
                        </button>
                        <button className="btn-ghost" onClick={() => onSearchAudio(g)} style={{ padding: "6px 10px", fontSize: 12 }}>
                          <Music size={12} />
                          Audio
                        </button>
                        <button className="btn-ghost" onClick={() => onDeleteGame(g)} style={{ padding: 6, color: "#fca5a5" }}>
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {section === "profile" && (
            <div style={{ maxWidth: 640, display: "flex", flexDirection: "column", gap: 18 }}>
              <h2 className="font-display" style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>
                Profile
              </h2>

              <div style={{ borderRadius: 8, border: "1px solid var(--border)", background: "#0a0a0c", padding: 20, display: "flex", gap: 20, alignItems: "center", flexWrap: "wrap" }}>
                {avatarSrc ? (
                  <img
                    src={avatarSrc}
                    alt={settings.user_name}
                    style={{
                      width: 82,
                      height: 82,
                      borderRadius: "50%",
                      objectFit: "cover",
                      border: "1px solid rgba(255,255,255,0.3)",
                    }}
                  />
                ) : (
                  <div
                    style={{
                      width: 82,
                      height: 82,
                      borderRadius: "50%",
                      background: "#121216",
                      border: "1px solid rgba(255,255,255,0.16)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <User size={32} color="rgba(255,255,255,0.55)" />
                  </div>
                )}

                <div style={{ flex: 1, minWidth: 240, display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <label className="btn-primary" style={{ cursor: "pointer" }}>
                      <Upload size={13} />
                      {avatarBusy ? "Uploading..." : "Upload Photo"}
                      <input type="file" accept="image/*" onChange={handleAvatarUpload} style={{ display: "none" }} />
                    </label>
                    {settings.user_avatar && (
                      <button className="btn-ghost" onClick={() => onUpdateSettings({ user_avatar: "" })}>
                        Remove
                      </button>
                    )}
                  </div>

                  <div style={{ display: "flex", gap: 8 }}>
                    <input
                      className="input-field"
                      value={avatarUrlInput}
                      onChange={(e) => setAvatarUrlInput(e.target.value)}
                      placeholder="Or paste photo URL..."
                    />
                    <button className="btn-ghost" onClick={handleAvatarUrlApply} disabled={avatarBusy || !avatarUrlInput.trim()}>
                      <Globe size={13} />
                      Set
                    </button>
                  </div>
                </div>
              </div>

              <div style={{ borderRadius: 8, border: "1px solid var(--border)", background: "#0a0a0c", padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
                <div>
                  <label style={{ fontSize: 11.5, color: "var(--text-secondary)", display: "block", marginBottom: 5 }}>
                    Display Name
                  </label>
                  <input className="input-field" value={userName} onChange={(e) => setUserName(e.target.value)} />
                </div>
                <div style={{ display: "flex", justifyContent: "flex-end" }}>
                  <button
                    className="btn-primary"
                    onClick={async () => {
                      await onUpdateSettings({
                        user_name: userName.trim() || "Player One",
                      });
                      notify("Profile saved");
                    }}
                  >
                    <Check size={14} />
                    Save
                  </button>
                </div>
              </div>
            </div>
          )}

          {section === "stats" && (
            <div style={{ margin: "-12px -40px" }}>
              <StatsHub onSelectGame={(g) => onOpenGameDetails(g)} />
            </div>
          )}

          {section === "appearance" && (
            <div style={{ maxWidth: 680, display: "flex", flexDirection: "column", gap: 14 }}>
              <h2 className="font-display" style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>
                General &amp; Experience
              </h2>

              <CollapsibleGroup collapseSignal={collapseAllSignal} title="Tiles &amp; Grid" subtitle="Card shape, scale, and corner radius" defaultOpen>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 600 }}>Tile Shape</div>
                    <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>Square 1:1 or Portrait 2:3</div>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    {(["portrait", "square"] as const).map((shape) => (
                      <button
                        key={shape}
                        onClick={() => onUpdateSettings({ card_aspect: shape })}
                        className={`pill ${(settings.card_aspect || "portrait") === shape ? "pill-active" : ""}`}
                        style={{ cursor: "pointer", textTransform: "capitalize", padding: "6px 12px" }}
                      >
                        {shape}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 6 }}>
                    <span>Tile Size</span>
                    <span>{Math.round((settings.card_scale || 1) * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.8}
                    max={1.35}
                    step={0.05}
                    value={settings.card_scale || 1}
                    onChange={(e) => onUpdateSettings({ card_scale: Number(e.target.value) })}
                    style={{ width: "100%" }}
                  />
                </div>

                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 6 }}>
                    <span>Corner Radius</span>
                    <span>{settings.card_radius}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={16}
                    value={settings.card_radius}
                    onChange={(e) => onUpdateSettings({ card_radius: Number(e.target.value) })}
                    style={{ width: "100%" }}
                  />
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 600 }}>Game Shelf Position</div>
                    <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                      Bottom shelf (tabs at top) or Top shelf (tabs at bottom)
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    {(["bottom", "top"] as const).map((pos) => (
                      <button
                        key={pos}
                        type="button"
                        onClick={() => onUpdateSettings({ shelf_position: pos })}
                        className={`pill ${(settings.shelf_position || "bottom") === pos ? "pill-active" : ""}`}
                        style={{ cursor: "pointer", textTransform: "capitalize", padding: "6px 12px" }}
                      >
                        {pos}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 6 }}>
                    <span>Game Title Font Size</span>
                    <span>{settings.title_font_size ?? 22}px</span>
                  </div>
                  <input
                    type="range"
                    min={16}
                    max={36}
                    step={1}
                    value={settings.title_font_size ?? 22}
                    onChange={(e) => onUpdateSettings({ title_font_size: Number(e.target.value) })}
                    style={{ width: "100%" }}
                  />
                </div>
              </CollapsibleGroup>

              <CollapsibleGroup collapseSignal={collapseAllSignal} title="Lock Screen &amp; Wallpaper" subtitle="Lock screen toggle, prompt, background image, blur, dimness, and vignette" defaultOpen={false}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 13.5 }}>Boot Screen on Startup</span>
                  <button
                    type="button"
                    className="toggle-switch"
                    data-checked={settings.show_boot_screen}
                    onClick={() => onUpdateSettings({ show_boot_screen: !settings.show_boot_screen })}
                  />
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 13.5 }}>Lock Screen</span>
                  <button
                    type="button"
                    className="toggle-switch"
                    data-checked={settings.show_lock_screen}
                    onClick={() => onUpdateSettings({ show_lock_screen: !settings.show_lock_screen })}
                  />
                </div>

                <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
                  <div style={{ flex: 1 }}>
                    <label style={{ fontSize: 11.5, color: "var(--text-secondary)", display: "block", marginBottom: 5 }}>
                      Lock Screen Prompt
                    </label>
                    <input className="input-field" value={lockMessage} onChange={(e) => setLockMessage(e.target.value)} />
                  </div>
                  <button
                    className="btn-primary"
                    onClick={async () => {
                      await onUpdateSettings({
                        lock_message: lockMessage.trim() || "Press A or Enter to Ascend",
                      });
                      notify("Lock screen prompt saved");
                    }}
                  >
                    <Check size={14} />
                    Save
                  </button>
                </div>

                {/* Live Lock Screen Preview + 16 Visual Clock Styles */}
                <div style={{ paddingTop: 10, borderTop: "1px solid rgba(255,255,255,0.06)", display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                    <span style={{ fontSize: 13.5, fontWeight: 600 }}>Live Lock Screen &amp; Clock Preview</span>
                    <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{CLOCK_STYLES.length} styles</span>
                  </div>

                  <LiveLockPreview games={games} settings={settings} />

                  {/* Collapsible Clock Style Dropdown */}
                  {(() => {
                    const currentId = settings.lock_clock_style || "classic";
                    const currentMeta = CLOCK_STYLES.find((s) => s.id === currentId) || CLOCK_STYLES[0];
                    return (
                      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                        <button
                          type="button"
                          onClick={() => setClockStylesOpen((v) => !v)}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 12,
                            padding: "8px 12px",
                            borderRadius: 10,
                            border: "1px solid rgba(255,255,255,0.12)",
                            background: "rgba(0,0,0,0.42)",
                            color: "#fafafa",
                            cursor: "pointer",
                            textAlign: "left",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                            <div
                              style={{
                                width: 96,
                                height: 42,
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                borderRadius: 6,
                                background: "rgba(255,255,255,0.03)",
                                flexShrink: 0,
                              }}
                            >
                              <ClockStyleThumb
                                styleId={currentMeta.id}
                                color={settings.lock_clock_color || "#ffffff"}
                                weight={settings.lock_clock_weight ?? 700}
                                width={96}
                                height={42}
                              />
                            </div>
                            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                              <span style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 500 }}>
                                Clock Style
                              </span>
                              <span className="font-display" style={{ fontSize: 14.5, fontWeight: 600, color: "#ffffff" }}>
                                {currentMeta.label}
                              </span>
                            </div>
                          </div>
                          <ChevronDown
                            size={16}
                            color="var(--text-secondary)"
                            style={{
                              transform: clockStylesOpen ? "rotate(180deg)" : "rotate(0deg)",
                              transition: "transform 160ms ease",
                            }}
                          />
                        </button>

                        {clockStylesOpen && (
                          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(136px, 1fr))", gap: 8 }}>
                            {CLOCK_STYLES.map((st) => {
                              const active = currentId === st.id;
                              return (
                                <button
                                  key={st.id}
                                  type="button"
                                  onClick={() => {
                                    onUpdateSettings({ lock_clock_style: st.id });
                                    setClockStylesOpen(false);
                                  }}
                                  style={{
                                    cursor: "pointer",
                                    padding: "6px 6px 8px",
                                    borderRadius: 10,
                                    border: active ? "1.5px solid #ffffff" : "1px solid rgba(255,255,255,0.08)",
                                    background: active ? "rgba(255,255,255,0.09)" : "rgba(0,0,0,0.38)",
                                    display: "flex",
                                    flexDirection: "column",
                                    alignItems: "center",
                                    gap: 4,
                                    color: active ? "#ffffff" : "var(--text-secondary)",
                                    transition: "border-color 140ms ease, background 140ms ease",
                                  }}
                                >
                                  <ClockStyleThumb
                                    styleId={st.id}
                                    color={settings.lock_clock_color || "#ffffff"}
                                    weight={settings.lock_clock_weight ?? 700}
                                  />
                                  <span style={{ fontSize: 11, fontWeight: active ? 600 : 500 }}>{st.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* Clock Placement */}
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                    <span style={{ fontSize: 13.5, fontWeight: 600 }}>Clock Placement</span>
                    <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>Profile &amp; prompts auto-adjust</span>
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {(
                      [
                        { id: "center", label: "Center" },
                        { id: "top-left", label: "Top Left" },
                        { id: "top-right", label: "Top Right" },
                        { id: "bottom-left", label: "Bottom Left" },
                        { id: "bottom-right", label: "Bottom Right" },
                      ] as const
                    ).map((pos) => {
                      const active = (settings.lock_clock_position || "center") === pos.id;
                      return (
                        <button
                          key={pos.id}
                          type="button"
                          onClick={() => onUpdateSettings({ lock_clock_position: pos.id })}
                          className={`pill ${active ? "pill-active" : ""}`}
                          style={{ cursor: "pointer", padding: "6px 12px", fontSize: 12 }}
                        >
                          {pos.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Date Relative Position */}
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                    <span style={{ fontSize: 13.5, fontWeight: 600 }}>Date Position (Relative to Clock)</span>
                    <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>Below, above, left, or right</span>
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {(
                      [
                        { id: "below", label: "Below" },
                        { id: "above", label: "Above" },
                        { id: "left", label: "Left" },
                        { id: "right", label: "Right" },
                      ] as const
                    ).map((dp) => {
                      const active = (settings.lock_date_position || "below") === dp.id;
                      return (
                        <button
                          key={dp.id}
                          type="button"
                          onClick={() => onUpdateSettings({ lock_date_position: dp.id })}
                          className={`pill ${active ? "pill-active" : ""}`}
                          style={{ cursor: "pointer", padding: "6px 12px", fontSize: 12 }}
                        >
                          {dp.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Clock Thickness + Separate Clock & Date Size Sliders */}
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 5 }}>
                    <span>Clock Font Thickness</span>
                    <span>{settings.lock_clock_weight ?? 700}</span>
                  </div>
                  <input
                    type="range"
                    min={100}
                    max={900}
                    step={100}
                    value={settings.lock_clock_weight ?? 700}
                    onChange={(e) => onUpdateSettings({ lock_clock_weight: Number(e.target.value) })}
                    style={{ width: "100%" }}
                  />
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 5 }}>
                      <span>Clock Size</span>
                      <span>{Math.round((settings.lock_clock_scale ?? 1.0) * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.6}
                      max={1.6}
                      step={0.05}
                      value={settings.lock_clock_scale ?? 1.0}
                      onChange={(e) => onUpdateSettings({ lock_clock_scale: Number(e.target.value) })}
                      style={{ width: "100%" }}
                    />
                  </div>
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 5 }}>
                      <span>Date Size</span>
                      <span>{Math.round((settings.lock_date_scale ?? 1.0) * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.6}
                      max={1.8}
                      step={0.05}
                      value={settings.lock_date_scale ?? 1.0}
                      onChange={(e) => onUpdateSettings({ lock_date_scale: Number(e.target.value) })}
                      style={{ width: "100%" }}
                    />
                  </div>
                </div>

                {/* Clock Color Picker */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 600 }}>Clock Color</div>
                    <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                      {settings.lock_clock_color || "#ffffff"}
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    {["#ffffff", "#e4e4e7", "#93c5fd", "#fde047", "#fca5a5", "#86efac", "#c4b5fd"].map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => onUpdateSettings({ lock_clock_color: hex })}
                        title={hex}
                        style={{
                          width: 20,
                          height: 20,
                          borderRadius: "50%",
                          background: hex,
                          border: (settings.lock_clock_color || "#ffffff").toLowerCase() === hex ? "2px solid #ffffff" : "1px solid rgba(255,255,255,0.25)",
                          outline: (settings.lock_clock_color || "#ffffff").toLowerCase() === hex ? "2px solid rgba(255,255,255,0.35)" : "none",
                          cursor: "pointer",
                          padding: 0,
                        }}
                      />
                    ))}
                    <input
                      type="color"
                      value={settings.lock_clock_color || "#ffffff"}
                      onChange={(e) => onUpdateSettings({ lock_clock_color: e.target.value })}
                      title="Pick custom clock color"
                      style={{
                        width: 28,
                        height: 26,
                        border: "1px solid rgba(255,255,255,0.2)",
                        borderRadius: 6,
                        background: "transparent",
                        cursor: "pointer",
                        padding: 0,
                      }}
                    />
                  </div>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 6, borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 600 }}>Lock Screen Background</div>
                    <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                      {settings.lock_background ? "Custom background active" : "Auto (uses featured game art)"}
                    </div>
                  </div>
                  {settings.lock_background && (
                    <button
                      className="btn-ghost"
                      onClick={() => {
                        onUpdateSettings({ lock_background: "" });
                        notify("Reset to auto featured art");
                      }}
                    >
                      Reset to Auto
                    </button>
                  )}
                </div>

                {settings.lock_background && (
                  <img
                    src={mediaUrl(settings.lock_background)}
                    alt="Lock screen background"
                    style={{
                      width: "100%",
                      height: 150,
                      objectFit: "cover",
                      borderRadius: 6,
                      border: "1px solid var(--border)",
                      filter: `blur(${Math.min(12, Math.round((settings.lock_bg_blur ?? 16) * 0.4))}px) brightness(${Math.max(0.25, 1 - (settings.lock_bg_dim ?? 0.42)).toFixed(2)})`,
                    }}
                  />
                )}

                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 5 }}>
                    <span>Lock Screen Blur</span>
                    <span>{settings.lock_bg_blur ?? 16}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={32}
                    value={settings.lock_bg_blur ?? 16}
                    onChange={(e) => onUpdateSettings({ lock_bg_blur: Number(e.target.value) })}
                    style={{ width: "100%" }}
                  />
                </div>
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 5 }}>
                    <span>Lock Screen Dimness</span>
                    <span>{Math.round((settings.lock_bg_dim ?? 0.42) * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.85}
                    step={0.02}
                    value={settings.lock_bg_dim ?? 0.42}
                    onChange={(e) => onUpdateSettings({ lock_bg_dim: Number(e.target.value) })}
                    style={{ width: "100%" }}
                  />
                </div>
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 5 }}>
                    <span>Lock Screen Vignette</span>
                    <span>{Math.round((settings.lock_bg_vignette ?? 0.72) * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.95}
                    step={0.02}
                    value={settings.lock_bg_vignette ?? 0.72}
                    onChange={(e) => onUpdateSettings({ lock_bg_vignette: Number(e.target.value) })}
                    style={{ width: "100%" }}
                  />
                </div>

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <label className="btn-primary" style={{ cursor: "pointer" }}>
                    <Upload size={13} />
                    {lockBgBusy ? "Uploading..." : "Upload Image"}
                    <input type="file" accept="image/*" onChange={handleLockBgUpload} style={{ display: "none" }} />
                  </label>
                  <div style={{ flex: 1, minWidth: 220, display: "flex", gap: 8 }}>
                    <input
                      className="input-field"
                      value={lockBgUrlInput}
                      onChange={(e) => setLockBgUrlInput(e.target.value)}
                      placeholder="Or paste image URL..."
                    />
                    <button className="btn-ghost" onClick={handleLockBgUrlApply} disabled={lockBgBusy || !lockBgUrlInput.trim()}>
                      <Globe size={13} />
                      Set
                    </button>
                  </div>
                </div>

                {orderedGames.some((g) => g.hero_path || g.cover_path) && (
                  <div>
                    <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginBottom: 8 }}>
                      Or choose from your library artwork:
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(112px, 1fr))", gap: 8 }}>
                      {orderedGames
                        .filter((g) => g.hero_path || g.cover_path)
                        .slice(0, 12)
                        .map((g) => {
                          const art = g.hero_path || g.cover_path;
                          const selected = settings.lock_background === art;
                          return (
                            <button
                              key={g.id}
                              type="button"
                              onClick={() => {
                                onUpdateSettings({ lock_background: art });
                                notify(`Lock background set to ${g.title}`);
                              }}
                              title={g.title}
                              style={{
                                border: selected ? "1.5px solid #ffffff" : "1px solid var(--border)",
                                borderRadius: 4,
                                padding: 0,
                                overflow: "hidden",
                                background: "#050507",
                                cursor: "pointer",
                                aspectRatio: "16 / 9",
                                position: "relative",
                              }}
                            >
                              <img
                                src={mediaUrl(art)}
                                alt={g.title}
                                style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                              />
                            </button>
                          );
                        })}
                    </div>
                  </div>
                )}
              </CollapsibleGroup>

              <CollapsibleGroup collapseSignal={collapseAllSignal} title="Gaming Universe &amp; Immersion" subtitle="Toggle fullscreen Game World, Archive/Profile spaces, Lock whispers, and audio modes" defaultOpen={false}>
                {[
                  { key: "fullscreen_game_world", label: "Fullscreen Game World View" },
                  { key: "lock_show_whisper", label: "Lock Screen Contextual Whisper" },
                  { key: "show_chronicle_tab", label: "Show Chronicle (Archive) Tab" },
                  { key: "show_profile_tab", label: "Show Profile Dossier Tab" },
                  { key: "analytics_habits_enabled", label: "Activity Heatmap & Pacing Insights" },
                  { key: "bgm_enabled", label: "Universal Background Audio" },
                  { key: "per_game_audio_enabled", label: "Per-Game Ambient Audio Crossfade" },
                ].map((opt) => {
                  const checked = settings[opt.key as keyof AppSettings] !== false;
                  return (
                    <div key={opt.key} style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ fontSize: 13.5 }}>{opt.label}</span>
                      <button
                        type="button"
                        className="toggle-switch"
                        data-checked={checked}
                        onClick={() => onUpdateSettings({ [opt.key]: !checked })}
                      />
                    </div>
                  );
                })}

                {settings.per_game_audio_enabled !== false && (
                  <div style={{ paddingTop: 6, borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 6 }}>
                      <span>Ambient Audio Crossfade Duration</span>
                      <span>{settings.per_game_audio_fade_ms ?? 700}ms</span>
                    </div>
                    <input
                      type="range"
                      min={200}
                      max={1500}
                      step={50}
                      value={settings.per_game_audio_fade_ms ?? 700}
                      onChange={(e) => onUpdateSettings({ per_game_audio_fade_ms: Number(e.target.value) })}
                      style={{ width: "100%" }}
                    />
                  </div>
                )}
              </CollapsibleGroup>

              <CollapsibleGroup collapseSignal={collapseAllSignal} title="Background &amp; Immersion" subtitle="Library backdrop blur, dimness, and vignette" defaultOpen={false}>
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 6 }}>
                    <span>Background Blur</span>
                    <span>{settings.bg_blur}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={30}
                    value={settings.bg_blur}
                    onChange={(e) => onUpdateSettings({ bg_blur: Number(e.target.value) })}
                    style={{ width: "100%" }}
                  />
                </div>

                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 6 }}>
                    <span>Background Dimness</span>
                    <span>{Math.round(settings.bg_dim * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.85}
                    step={0.02}
                    value={settings.bg_dim}
                    onChange={(e) => onUpdateSettings({ bg_dim: Number(e.target.value) })}
                    style={{ width: "100%" }}
                  />
                </div>

                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 6 }}>
                    <span>Vignette</span>
                    <span>{Math.round(settings.bg_vignette * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={0.95}
                    step={0.02}
                    value={settings.bg_vignette}
                    onChange={(e) => onUpdateSettings({ bg_vignette: Number(e.target.value) })}
                    style={{ width: "100%" }}
                  />
                </div>

                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 6 }}>
                    <span>Pages Backdrop Blur (Chronicle, Telemetry, Profile)</span>
                    <span>{settings.space_bg_blur ?? 22}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={40}
                    value={settings.space_bg_blur ?? 22}
                    onChange={(e) => onUpdateSettings({ space_bg_blur: Number(e.target.value) })}
                    style={{ width: "100%" }}
                  />
                </div>
              </CollapsibleGroup>

              <CollapsibleGroup collapseSignal={collapseAllSignal} title="Motion &amp; Gameplay" subtitle="Animation pacing, rumble, and launch behavior" defaultOpen={false}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 13.5 }}>Animation Feel</span>
                  <div style={{ display: "flex", gap: 6 }}>
                    {(["snappy", "smooth", "weighted"] as const).map((spd) => (
                      <button
                        key={spd}
                        onClick={() => onUpdateSettings({ animation_speed: spd })}
                        className={`pill ${settings.animation_speed === spd ? "pill-active" : ""}`}
                        style={{ cursor: "pointer", textTransform: "capitalize" }}
                      >
                        {spd}
                      </button>
                    ))}
                  </div>
                </div>

                {[
                  { key: "rumble_enabled", label: "Controller Rumble" },
                  { key: "show_uninstalled_dim", label: "Dim Uninstalled Tiles" },
                  { key: "minimize_on_launch", label: "Minimize While Playing" },
                ].map((opt) => {
                  const checked = Boolean(settings[opt.key as keyof AppSettings]);
                  return (
                    <div key={opt.key} style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ fontSize: 13.5 }}>{opt.label}</span>
                      <button
                        type="button"
                        className="toggle-switch"
                        data-checked={checked}
                        onClick={() => onUpdateSettings({ [opt.key]: !checked })}
                      />
                    </div>
                  );
                })}
              </CollapsibleGroup>

              <CollapsibleGroup collapseSignal={collapseAllSignal} title="Controller &amp; Keyboard" subtitle="Gamepad and keyboard navigation bindings" defaultOpen={false}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr auto auto", gap: "8px 16px", alignItems: "center", fontSize: 12.5 }}>
                  <span style={{ color: "var(--text-muted)", fontWeight: 600, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em" }}>Action</span>
                  <span style={{ color: "var(--text-muted)", fontWeight: 600, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em" }}>Controller</span>
                  <span style={{ color: "var(--text-muted)", fontWeight: 600, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em" }}>Keyboard</span>
                  {[
                    ["Switch Top Menu Tabs", "LB / RB", "Q / E"],
                    ["Navigate Shelf", "D-Pad / Left Stick", "Arrows / WASD"],
                    ["Jump Shelf Page", "LT", "[ / ]"],
                    ["Toggle Background Sound", "RT", "N / Mute"],
                    ["Launch / Confirm", "A", "Enter / Space"],
                    ["Game Details", "X", "X"],
                    ["Search Library", "Y", "Y"],
                    ["Back / Lock Screen", "B", "Esc / Backspace"],
                    ["Open Settings", "Menu (≡)", "M"],
                  ].map(([label, pad, kb]) => (
                    <div key={label} style={{ display: "contents" }}>
                      <span style={{ color: "#fff" }}>{label}</span>
                      <span className="pill" style={{ padding: "3px 8px", fontSize: 11, justifySelf: "end" }}>{pad}</span>
                      <span className="pill" style={{ padding: "3px 8px", fontSize: 11, justifySelf: "end" }}>{kb}</span>
                    </div>
                  ))}
                </div>
              </CollapsibleGroup>

              <CollapsibleGroup collapseSignal={collapseAllSignal} title="Audio &amp; Ambient Music" subtitle="Console UI sounds and custom background music" defaultOpen={false}>
                {[
                  { key: "bgm_enabled", label: "Background Audio" },
                  { key: "sound_enabled", label: "Console Sound Effects" },
                ].map((opt) => {
                  const checked = Boolean(settings[opt.key as keyof AppSettings]);
                  return (
                    <div key={opt.key} style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ fontSize: 13.5 }}>{opt.label}</span>
                      <button
                        type="button"
                        className="toggle-switch"
                        data-checked={checked}
                        onClick={() => onUpdateSettings({ [opt.key]: !checked })}
                      />
                    </div>
                  );
                })}

                <div style={{ paddingTop: 6, borderTop: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 600 }}>Background Audio Source</div>
                      <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                        {settings.bgm_source ? settings.bgm_source.split("/").pop() : "No audio file selected"}
                      </div>
                    </div>
                    {settings.bgm_source && (
                      <button
                        type="button"
                        className="btn-ghost"
                        onClick={() => {
                          onUpdateSettings({ bgm_source: "" });
                          notify("Background audio cleared");
                        }}
                        style={{ padding: "5px 10px", fontSize: 12 }}
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <label className="btn-primary" style={{ cursor: "pointer" }}>
                      <Upload size={13} />
                      {bgmBusy ? "Loading..." : "Choose Audio File"}
                      <input
                        type="file"
                        accept="audio/*"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          setBgmBusy(true);
                          try {
                            const res = await api.uploadAudio(file, "bgm");
                            onSettingsReplaced(res.settings);
                            notify("Background audio updated");
                          } finally {
                            setBgmBusy(false);
                          }
                        }}
                        style={{ display: "none" }}
                      />
                    </label>

                    <div style={{ flex: 1, minWidth: 200, display: "flex", gap: 8 }}>
                      <input
                        className="input-field"
                        value={bgmUrlInput}
                        onChange={(e) => setBgmUrlInput(e.target.value)}
                        placeholder="Or paste audio URL (.mp3, .ogg, .wav)..."
                      />
                      <button
                        type="button"
                        className="btn-ghost"
                        disabled={!bgmUrlInput.trim()}
                        onClick={() => {
                          onUpdateSettings({ bgm_source: bgmUrlInput.trim(), bgm_enabled: true, bgm_trim_start: 0, bgm_trim_end: 0 });
                          setBgmUrlInput("");
                          notify("Background audio URL set");
                        }}
                      >
                        <Globe size={13} />
                        Set
                      </button>
                    </div>
                  </div>

                  {settings.bgm_source && (
                    <AudioTrimControl
                      src={settings.bgm_source}
                      trimStart={settings.bgm_trim_start || 0}
                      trimEnd={settings.bgm_trim_end || 0}
                      onChange={(start, end) => onUpdateSettings({ bgm_trim_start: start, bgm_trim_end: end })}
                    />
                  )}
                </div>

                {/* Lock Screen Unlock Sound Picker */}
                <div style={{ paddingTop: 10, borderTop: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 600 }}>Lock Screen Unlock Sound</div>
                      <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                        {settings.unlock_sound_source ? settings.unlock_sound_source.split("/").pop() : "unlock.mp3"}
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      {settings.unlock_sound_source && settings.unlock_sound_source !== "/audio/unlock.mp3" && (
                        <button
                          type="button"
                          className="btn-ghost"
                          onClick={() => {
                            onUpdateSettings({ unlock_sound_source: "/audio/unlock.mp3" });
                            notify("Unlock sound reset to default");
                          }}
                          style={{ padding: "5px 10px", fontSize: 12 }}
                        >
                          Reset Default
                        </button>
                      )}
                      <button
                        type="button"
                        className="toggle-switch"
                        data-checked={settings.unlock_sound_enabled !== false}
                        onClick={() => onUpdateSettings({ unlock_sound_enabled: !(settings.unlock_sound_enabled !== false) })}
                      />
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <label className="btn-primary" style={{ cursor: "pointer" }}>
                      <Upload size={13} />
                      {unlockBusy ? "Loading..." : "Choose Sound Effect"}
                      <input
                        type="file"
                        accept="audio/*"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          setUnlockBusy(true);
                          try {
                            const res = await api.uploadAudio(file, "unlock");
                            onSettingsReplaced(res.settings);
                            notify("Unlock sound updated");
                          } finally {
                            setUnlockBusy(false);
                          }
                        }}
                        style={{ display: "none" }}
                      />
                    </label>

                    <div style={{ flex: 1, minWidth: 200, display: "flex", gap: 8 }}>
                      <input
                        className="input-field"
                        value={unlockUrlInput}
                        onChange={(e) => setUnlockUrlInput(e.target.value)}
                        placeholder="Or paste sound URL (.mp3, .wav, .ogg)..."
                      />
                      <button
                        type="button"
                        className="btn-ghost"
                        disabled={!unlockUrlInput.trim()}
                        onClick={() => {
                          onUpdateSettings({ unlock_sound_source: unlockUrlInput.trim(), unlock_sound_trim_start: 0, unlock_sound_trim_end: 0 });
                          setUnlockUrlInput("");
                          notify("Unlock sound URL set");
                        }}
                      >
                        <Globe size={13} />
                        Set
                      </button>
                    </div>
                  </div>

                  <AudioTrimControl
                    src={settings.unlock_sound_source || "/audio/unlock.mp3"}
                    trimStart={settings.unlock_sound_trim_start || 0}
                    trimEnd={settings.unlock_sound_trim_end || 0}
                    onChange={(start, end) => onUpdateSettings({ unlock_sound_trim_start: start, unlock_sound_trim_end: end })}
                  />

                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 6 }}>
                      <span>Lock Screen Unlock Sound Volume</span>
                      <span>{Math.round((settings.unlock_sound_volume ?? 0.55) * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={settings.unlock_sound_volume ?? 0.55}
                      onChange={(e) => onUpdateSettings({ unlock_sound_volume: Number(e.target.value) })}
                      style={{ width: "100%" }}
                    />
                  </div>
                </div>

                {/* Startup Boot Sound Picker */}
                <div style={{ paddingTop: 10, borderTop: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 600 }}>Startup Boot Sound</div>
                      <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                        {settings.boot_sound_source ? settings.boot_sound_source.split("/").pop() : "boot.mp3"} · Startup lasts as long as this audio
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      {settings.boot_sound_source && settings.boot_sound_source !== "/audio/boot.mp3" && (
                        <button
                          type="button"
                          className="btn-ghost"
                          onClick={() => {
                            onUpdateSettings({ boot_sound_source: "/audio/boot.mp3" });
                            notify("Startup sound reset to default");
                          }}
                          style={{ padding: "5px 10px", fontSize: 12 }}
                        >
                          Reset Default
                        </button>
                      )}
                      <button
                        type="button"
                        className="toggle-switch"
                        data-checked={settings.boot_sound_enabled !== false}
                        onClick={() => onUpdateSettings({ boot_sound_enabled: !(settings.boot_sound_enabled !== false) })}
                      />
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <label className="btn-primary" style={{ cursor: "pointer" }}>
                      <Upload size={13} />
                      {bootBusy ? "Loading..." : "Choose Startup Sound"}
                      <input
                        type="file"
                        accept="audio/*"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          setBootBusy(true);
                          try {
                            const res = await api.uploadAudio(file, "boot");
                            onSettingsReplaced(res.settings);
                            notify("Startup sound updated");
                          } finally {
                            setBootBusy(false);
                          }
                        }}
                        style={{ display: "none" }}
                      />
                    </label>

                    <div style={{ flex: 1, minWidth: 200, display: "flex", gap: 8 }}>
                      <input
                        className="input-field"
                        value={bootUrlInput}
                        onChange={(e) => setBootUrlInput(e.target.value)}
                        placeholder="Or paste startup audio URL (.mp3, .wav, .ogg)..."
                      />
                      <button
                        type="button"
                        className="btn-ghost"
                        disabled={!bootUrlInput.trim()}
                        onClick={() => {
                          onUpdateSettings({ boot_sound_source: bootUrlInput.trim(), boot_sound_trim_start: 0, boot_sound_trim_end: 0 });
                          setBootUrlInput("");
                          notify("Startup sound URL set");
                        }}
                      >
                        <Globe size={13} />
                        Set
                      </button>
                    </div>
                  </div>

                  <AudioTrimControl
                    src={settings.boot_sound_source || "/audio/boot.mp3"}
                    trimStart={settings.boot_sound_trim_start || 0}
                    trimEnd={settings.boot_sound_trim_end || 0}
                    onChange={(start, end) => onUpdateSettings({ boot_sound_trim_start: start, boot_sound_trim_end: end })}
                  />

                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 6 }}>
                      <span>Startup Sound Volume</span>
                      <span>{Math.round((settings.boot_sound_volume ?? 0.55) * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={settings.boot_sound_volume ?? 0.55}
                      onChange={(e) => onUpdateSettings({ boot_sound_volume: Number(e.target.value) })}
                      style={{ width: "100%" }}
                    />
                  </div>
                </div>

                {/* Menu Selection / Navigation Sound Picker */}
                <div style={{ paddingTop: 10, borderTop: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 600 }}>Menu Selection Sound</div>
                      <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                        {settings.nav_sound_source ? settings.nav_sound_source.split("/").pop() : "Built-in console tone"}
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      {settings.nav_sound_source && (
                        <button
                          type="button"
                          className="btn-ghost"
                          onClick={() => {
                            onUpdateSettings({ nav_sound_source: "" });
                            notify("Menu sound reset to built-in tone");
                          }}
                          style={{ padding: "5px 10px", fontSize: 12 }}
                        >
                          Reset Default
                        </button>
                      )}
                      <button
                        type="button"
                        className="toggle-switch"
                        data-checked={settings.nav_sound_enabled !== false}
                        onClick={() => onUpdateSettings({ nav_sound_enabled: !(settings.nav_sound_enabled !== false) })}
                      />
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <label className="btn-primary" style={{ cursor: "pointer" }}>
                      <Upload size={13} />
                      {navBusy ? "Loading..." : "Choose Menu Sound"}
                      <input
                        type="file"
                        accept="audio/*"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          setNavBusy(true);
                          try {
                            const res = await api.uploadAudio(file, "nav");
                            onSettingsReplaced(res.settings);
                            notify("Menu selection sound updated");
                          } finally {
                            setNavBusy(false);
                          }
                        }}
                        style={{ display: "none" }}
                      />
                    </label>

                    <div style={{ flex: 1, minWidth: 200, display: "flex", gap: 8 }}>
                      <input
                        className="input-field"
                        value={navUrlInput}
                        onChange={(e) => setNavUrlInput(e.target.value)}
                        placeholder="Or paste menu sound URL (.mp3, .wav, .ogg)..."
                      />
                      <button
                        type="button"
                        className="btn-ghost"
                        disabled={!navUrlInput.trim()}
                        onClick={() => {
                          onUpdateSettings({ nav_sound_source: navUrlInput.trim(), nav_sound_trim_start: 0, nav_sound_trim_end: 0 });
                          setNavUrlInput("");
                          notify("Menu selection sound URL set");
                        }}
                      >
                        <Globe size={13} />
                        Set
                      </button>
                    </div>
                  </div>

                  {settings.nav_sound_source && (
                    <AudioTrimControl
                      src={settings.nav_sound_source}
                      trimStart={settings.nav_sound_trim_start || 0}
                      trimEnd={settings.nav_sound_trim_end || 0}
                      onChange={(start, end) => onUpdateSettings({ nav_sound_trim_start: start, nav_sound_trim_end: end })}
                    />
                  )}

                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 6 }}>
                      <span>Menu Selection Sound Volume</span>
                      <span>{Math.round((settings.nav_sound_volume ?? 0.55) * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={settings.nav_sound_volume ?? 0.55}
                      onChange={(e) => onUpdateSettings({ nav_sound_volume: Number(e.target.value) })}
                      style={{ width: "100%" }}
                    />
                  </div>
                </div>

                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 6 }}>
                    <span>Universal Background Audio Volume</span>
                    <span>{Math.round((settings.bgm_volume ?? 0.35) * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.bgm_volume ?? 0.35}
                    onChange={(e) => onUpdateSettings({ bgm_volume: Number(e.target.value) })}
                    style={{ width: "100%" }}
                  />
                </div>

                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 6 }}>
                    <span>Per-Game Background Audio (Master)</span>
                    <span>{Math.round((settings.game_ambient_master_volume ?? 1.0) * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.game_ambient_master_volume ?? 1.0}
                    onChange={(e) => onUpdateSettings({ game_ambient_master_volume: Number(e.target.value) })}
                    style={{ width: "100%" }}
                  />
                  <div style={{ fontSize: 11.5, color: "var(--text-secondary)", marginTop: 4 }}>
                    Scales the volume of all per-game background songs in the library at once.
                  </div>
                </div>
              </CollapsibleGroup>
            </div>
          )}

          {section === "apis" && (
            <div style={{ maxWidth: 640, display: "flex", flexDirection: "column", gap: 16 }}>
              <h2 className="font-display" style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>
                IGDB & Artwork Integrations
              </h2>
              <div style={{ borderRadius: 8, border: "1px solid var(--border)", background: "#0a0a0c", padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
                <p style={{ margin: 0, fontSize: 12.5, color: "var(--text-secondary)", lineHeight: 1.55 }}>
                  Steam, GOG, Wikipedia, and Wallhaven work out of the box. Add optional Twitch/IGDB and SteamGridDB credentials for full IGDB v4 and SteamGridDB sync.
                </p>
                <div>
                  <label style={{ fontSize: 11.5, color: "var(--text-secondary)", display: "block", marginBottom: 5 }}>
                    IGDB / Twitch Client ID
                  </label>
                  <input className="input-field" value={igdbId} onChange={(e) => setIgdbId(e.target.value)} />
                </div>
                <div>
                  <label style={{ fontSize: 11.5, color: "var(--text-secondary)", display: "block", marginBottom: 5 }}>
                    IGDB / Twitch Client Secret
                  </label>
                  <input className="input-field" type="password" value={igdbSecret} onChange={(e) => setIgdbSecret(e.target.value)} />
                </div>
                <div>
                  <label style={{ fontSize: 11.5, color: "var(--text-secondary)", display: "block", marginBottom: 5 }}>
                    SteamGridDB API Key
                  </label>
                  <input className="input-field" type="password" value={sgdbKey} onChange={(e) => setSgdbKey(e.target.value)} />
                </div>
                <div>
                  <label style={{ fontSize: 11.5, color: "var(--text-secondary)", display: "block", marginBottom: 5 }}>
                    RAWG API Key
                  </label>
                  <input className="input-field" type="password" value={rawgKey} onChange={(e) => setRawgKey(e.target.value)} />
                </div>
                <div style={{ display: "flex", justifyContent: "flex-end" }}>
                  <button
                    className="btn-primary"
                    onClick={async () => {
                      await onUpdateSettings({
                        igdb_client_id: igdbId.trim(),
                        igdb_client_secret: igdbSecret.trim(),
                        steamgriddb_api_key: sgdbKey.trim(),
                        rawg_api_key: rawgKey.trim(),
                      });
                      notify("API keys saved");
                    }}
                  >
                    <Check size={14} />
                    Save Keys
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </motion.div>
  );
}
