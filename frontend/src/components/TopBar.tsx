import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Search, Settings, User } from "lucide-react";
import { api, mediaUrl } from "../api";
import type { AppSettings, LauncherStatus } from "../types";
import { formatPlaytime } from "../utils/format";
import {
  VectorBluetooth,
  VectorController,
  VectorTrophy,
  VectorWifi,
} from "./VectorIcons";

export type MainSpace = "library" | "chronicle" | "telemetry" | "profile";

export function SpaceTabsNav({
  settings,
  activeSpace,
  onChangeSpace,
}: {
  settings: AppSettings;
  activeSpace: MainSpace;
  onChangeSpace: (space: MainSpace) => void;
}) {
  return (
    <nav style={{ display: "flex", alignItems: "center", gap: 16 }}>
      {(
        [
          { id: "library", label: "Library", show: true },
          { id: "chronicle", label: "Chronicle", show: settings.show_chronicle_tab !== false },
          { id: "telemetry", label: "Telemetry", show: true },
          { id: "profile", label: "Profile", show: settings.show_profile_tab !== false },
        ] as const
      )
        .filter((t) => t.show)
        .map((tab) => {
          const active = activeSpace === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => onChangeSpace(tab.id)}
              style={{
                background: "transparent",
                border: "none",
                padding: "4px 2px",
                fontSize: 12.5,
                fontWeight: active ? 600 : 500,
                letterSpacing: "0.02em",
                color: active ? "#ffffff" : "rgba(255,255,255,0.46)",
                cursor: "pointer",
                position: "relative",
                transition: "color 0.16s ease",
              }}
            >
              {tab.label}
              {active && (
                <motion.span
                  layoutId="topbar-active-indicator"
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                  style={{
                    position: "absolute",
                    left: 0,
                    right: 0,
                    bottom: -2,
                    height: 1.5,
                    borderRadius: 2,
                    background: "#ffffff",
                  }}
                />
              )}
            </button>
          );
        })}
    </nav>
  );
}

interface TopBarProps {
  settings: AppSettings;
  activeSpace: MainSpace;
  onChangeSpace: (space: MainSpace) => void;
  hideTabs?: boolean;
  completedCount: number;
  connectedPadCount: number;
  launcherStatus: LauncherStatus;
  runningGameTitle?: string;
  onOpenSearch: () => void;
  onOpenSettings: (section?: "profile" | "games" | "stats" | "appearance" | "apis") => void;
}

export function TopBar({
  settings,
  activeSpace,
  onChangeSpace,
  hideTabs = false,
  completedCount,
  connectedPadCount,
  launcherStatus,
  runningGameTitle,
  onOpenSearch,
  onOpenSettings,
}: TopBarProps) {
  const [timeStr, setTimeStr] = useState(() =>
    new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false })
  );
  const [sysStatus, setSysStatus] = useState<{ wifi: boolean; bluetooth: boolean; controllers?: number }>({
    wifi: true,
    bluetooth: false,
    controllers: 0,
  });

  useEffect(() => {
    const id = window.setInterval(() => {
      setTimeStr(
        new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false })
      );
    }, 10000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const fetchStatus = () => {
      api.getSystemStatus().then(setSysStatus).catch(() => {});
    };
    fetchStatus();
    const id = window.setInterval(fetchStatus, 15000);
    return () => window.clearInterval(id);
  }, []);

  const totalPadCount = (sysStatus.controllers || 0) > 0 ? (sysStatus.controllers || 0) : connectedPadCount;

  const avatarSrc = mediaUrl(settings.user_avatar);

  return (
    <header
      style={{
        position: "relative",
        zIndex: 20,
        display: "grid",
        gridTemplateColumns: "1fr auto 1fr",
        alignItems: "center",
        padding: "24px 52px 8px",
      }}
    >
      {/* Top-Left: Time + Vector Wi-Fi + Vector Bluetooth */}
      <div style={{ display: "flex", alignItems: "center", gap: 15 }}>
        <span
          style={{
            fontSize: 15,
            fontWeight: 500,
            letterSpacing: "0.02em",
            fontVariantNumeric: "tabular-nums",
            color: "rgba(255,255,255,0.92)",
          }}
        >
          {timeStr}
        </span>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <VectorWifi size={15} active={sysStatus.wifi} />
          <VectorBluetooth size={14} active={sysStatus.bluetooth} />
        </div>

        {launcherStatus.running && (
          <div
            className="pill"
            style={{
              marginLeft: 6,
              background: "rgba(0,0,0,0.75)",
              borderColor: "rgba(74, 222, 128, 0.55)",
              color: "#bbf7d0",
              fontSize: 11.5,
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: "50%",
                background: "#4ade80",
              }}
            />
            {runningGameTitle || "Playing"} · {formatPlaytime(launcherStatus.elapsed_seconds)}
          </div>
        )}
      </div>

      {/* Top-Center: Ultra-Minimal Space Switcher + Vector Controller Indicator */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 18 }}>
        {!hideTabs && (
          <>
            <SpaceTabsNav settings={settings} activeSpace={activeSpace} onChangeSpace={onChangeSpace} />
            <span style={{ width: 1, height: 14, background: "rgba(255,255,255,0.12)" }} />
          </>
        )}

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {totalPadCount > 0 ? (
            Array.from({ length: Math.min(totalPadCount, 4) }).map((_, i) => (
              <VectorController key={i} size={18} connected playerIndex={i + 1} />
            ))
          ) : (
            <VectorController size={18} connected={false} />
          )}
        </div>
      </div>

      {/* Top-Right: Minimalist Controls + Profile Photo & Trophy Count */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 18 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <button
            onClick={onOpenSearch}
            title="Search Library (Y)"
            style={{
              width: 30,
              height: 30,
              borderRadius: 6,
              border: "1px solid rgba(255,255,255,0.08)",
              background: "rgba(0,0,0,0.45)",
              color: "rgba(255,255,255,0.8)",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Search size={14} />
          </button>

          <button
            onClick={() => onOpenSettings("games")}
            title="Settings & Library Manager"
            style={{
              width: 30,
              height: 30,
              borderRadius: 6,
              border: "1px solid rgba(255,255,255,0.08)",
              background: "rgba(0,0,0,0.45)",
              color: "rgba(255,255,255,0.8)",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Settings size={14} />
          </button>
        </div>

        <button
          onClick={() => onOpenSettings("profile")}
          title="Profile & Settings"
          style={{
            background: "transparent",
            border: "none",
            padding: 0,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: 10,
            color: "#fff",
            textAlign: "left",
          }}
        >
          <div style={{ position: "relative", width: 34, height: 34, flexShrink: 0 }}>
            {avatarSrc ? (
              <img
                src={avatarSrc}
                alt={settings.user_name}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: "50%",
                  objectFit: "cover",
                  border: "1px solid rgba(255,255,255,0.3)",
                }}
              />
            ) : (
              <div
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: "50%",
                  background: "rgba(255,255,255,0.08)",
                  border: "1px solid rgba(255,255,255,0.22)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <User size={16} color="rgba(255,255,255,0.82)" />
              </div>
            )}
          </div>

          <div style={{ lineHeight: 1.15 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: "#fff" }}>
              {settings.user_name || "Player One"}
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 4,
                fontSize: 11,
                color: "rgba(255,255,255,0.65)",
                marginTop: 2,
              }}
            >
              <VectorTrophy size={10} />
              <span>{completedCount}</span>
            </div>
          </div>
        </button>
      </div>
    </header>
  );
}
