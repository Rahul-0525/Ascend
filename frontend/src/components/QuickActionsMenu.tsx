import { motion } from "framer-motion";
import {
  ArrowLeftRight,
  CheckCircle2,
  Database,
  Edit3,
  Image,
  Info,
  Play,
  Sparkles,
  Star,
  Trash2,
} from "lucide-react";
import type { Game } from "../types";

export interface QuickActionItem {
  id: string;
  label: string;
  sub?: string;
  icon: typeof Play;
  danger?: boolean;
}

interface QuickActionsMenuProps {
  game: Game;
  focusedIndex: number;
  onSelectIndex: (idx: number) => void;
  onTrigger: (actionId: string) => void;
  onClose: () => void;
}

export function getQuickActions(game: Game): QuickActionItem[] {
  return [
    game.is_installed
      ? { id: "launch", label: "Launch Game", sub: "Start playing & track session", icon: Play }
      : { id: "details", label: "Open Game Hub", sub: "View details, notes & sessions", icon: Info },
    { id: "details", label: "Game Details & Sessions", sub: "Stats, notes, screenshots", icon: Info },
    { id: "edit", label: "Edit Game Info", sub: "Paths, status, rating, tags", icon: Edit3 },
    { id: "igdb", label: "Import IGDB / Store Data", sub: "Auto-fill info & artwork", icon: Database },
    { id: "art_cover", label: "Search Cover Art", sub: "Browse covers inside Ascend", icon: Image },
    { id: "art_hero", label: "Search Hero Background", sub: "Customize full-screen backdrop", icon: Sparkles },
    { id: "reorder", label: "Move / Reorder Game", sub: "Change position in custom order", icon: ArrowLeftRight },
    {
      id: "favorite",
      label: game.favorite ? "Remove from Favorites" : "Mark as Favorite",
      icon: Star,
    },
    {
      id: "complete",
      label: game.status === "Completed" ? "Mark as Playing" : "Mark as Completed",
      icon: CheckCircle2,
    },
    { id: "delete", label: "Remove from Library", icon: Trash2, danger: true },
  ];
}

export function QuickActionsMenu({
  game,
  focusedIndex,
  onSelectIndex,
  onTrigger,
  onClose,
}: QuickActionsMenuProps) {
  const actions = getQuickActions(game);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 60,
        background: "rgba(4, 5, 10, 0.7)",
        backdropFilter: "blur(8px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
      }}
    >
      <motion.div
        initial={{ scale: 0.92, y: 18, opacity: 0 }}
        animate={{ scale: 1, y: 0, opacity: 1 }}
        exit={{ scale: 0.94, y: 12, opacity: 0 }}
        transition={{ type: "spring", stiffness: 420, damping: 32 }}
        onClick={(e) => e.stopPropagation()}
        className="glass-modal"
        style={{
          width: "100%",
          maxWidth: 440,
          borderRadius: 22,
          padding: 22,
        }}
      >
        <div style={{ marginBottom: 14, paddingBottom: 12, borderBottom: "1px solid var(--border)" }}>
          <div style={{ fontSize: 11, color: "var(--accent)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em" }}>
            Quick Actions
          </div>
          <div className="font-display" style={{ fontSize: 20, fontWeight: 700, marginTop: 2 }}>
            {game.title}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 4, maxHeight: "64vh", overflowY: "auto" }}>
          {actions.map((item, idx) => {
            const Icon = item.icon;
            const focused = idx === focusedIndex;
            return (
              <button
                key={`${item.id}-${idx}`}
                onMouseEnter={() => onSelectIndex(idx)}
                onClick={() => onTrigger(item.id)}
                style={{
                  width: "100%",
                  border: "none",
                  textAlign: "left",
                  borderRadius: 12,
                  padding: "11px 14px",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  background: focused
                    ? item.danger
                      ? "rgba(239, 68, 68, 0.22)"
                      : "rgba(var(--accent-rgb), 0.28)"
                    : "transparent",
                  boxShadow: focused
                    ? `inset 0 0 0 1px ${item.danger ? "rgba(248,113,113,0.7)" : "rgba(var(--accent-rgb), 0.75)"}`
                    : "none",
                  color: item.danger ? "#fca5a5" : "#fff",
                  transition: "all 0.12s ease",
                }}
              >
                <Icon size={17} color={item.danger ? "#f87171" : focused ? "#fff" : "var(--text-secondary)"} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>{item.label}</div>
                  {item.sub && (
                    <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 1 }}>{item.sub}</div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </motion.div>
    </motion.div>
  );
}
