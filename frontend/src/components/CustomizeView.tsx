import { useState } from "react";
import { motion } from "framer-motion";
import { Check, KeyRound, Palette, Sliders, Sparkles, Volume2 } from "lucide-react";
import type { AppSettings } from "../types";

interface CustomizeViewProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void> | void;
}

export function CustomizeView({ settings, onUpdateSettings }: CustomizeViewProps) {
  const [igdbId, setIgdbId] = useState(settings.igdb_client_id || "");
  const [igdbSecret, setIgdbSecret] = useState(settings.igdb_client_secret || "");
  const [sgdbKey, setSgdbKey] = useState(settings.steamgriddb_api_key || "");
  const [userName, setUserName] = useState(settings.user_name || "Player One");
  const [lockMessage, setLockMessage] = useState(settings.lock_message || "Press A or Enter to Ascend");
  const [savedKeys, setSavedKeys] = useState(false);

  const saveProfileAndKeys = async () => {
    await onUpdateSettings({
      igdb_client_id: igdbId.trim(),
      igdb_client_secret: igdbSecret.trim(),
      steamgriddb_api_key: sgdbKey.trim(),
      user_name: userName.trim() || "Player One",
      lock_message: lockMessage.trim() || "Press A or Enter to Ascend",
    });
    setSavedKeys(true);
    setTimeout(() => setSavedKeys(false), 2000);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      style={{
        flex: 1,
        position: "relative",
        zIndex: 10,
        overflowY: "auto",
        padding: "12px 44px 28px",
        display: "grid",
        gridTemplateColumns: "1fr 1fr",
        gap: 20,
        alignContent: "start",
      }}
    >
      {/* Visual & Backdrop Studio */}
      <div className="glass-panel" style={{ borderRadius: 22, padding: 22, display: "flex", flexDirection: "column", gap: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 16, fontWeight: 700 }}>
          <Palette size={18} color="var(--accent)" />
          Visual & Backdrop Studio
        </div>

        <div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}>
            <span>Background Blur</span>
            <span>{settings.bg_blur}px</span>
          </div>
          <input
            type="range"
            min={0}
            max={48}
            value={settings.bg_blur}
            onChange={(e) => onUpdateSettings({ bg_blur: Number(e.target.value) })}
            style={{ width: "100%" }}
          />
        </div>

        <div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}>
            <span>Background Dimness</span>
            <span>{Math.round(settings.bg_dim * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.15}
            max={0.92}
            step={0.02}
            value={settings.bg_dim}
            onChange={(e) => onUpdateSettings({ bg_dim: Number(e.target.value) })}
            style={{ width: "100%" }}
          />
        </div>

        <div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}>
            <span>Vignette Intensity</span>
            <span>{Math.round(settings.bg_vignette * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.1}
            max={0.98}
            step={0.02}
            value={settings.bg_vignette}
            onChange={(e) => onUpdateSettings({ bg_vignette: Number(e.target.value) })}
            style={{ width: "100%" }}
          />
        </div>

        <div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}>
            <span>Cover Card Size</span>
            <span>{Math.round((settings.card_scale || 1) * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.8}
            max={1.3}
            step={0.05}
            value={settings.card_scale || 1}
            onChange={(e) => onUpdateSettings({ card_scale: Number(e.target.value) })}
            style={{ width: "100%" }}
          />
        </div>

        <div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}>
            <span>Card Corner Radius</span>
            <span>{settings.card_radius}px</span>
          </div>
          <input
            type="range"
            min={0}
            max={28}
            value={settings.card_radius}
            onChange={(e) => onUpdateSettings({ card_radius: Number(e.target.value) })}
            style={{ width: "100%" }}
          />
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 4 }}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 600 }}>Accent Color Mode</div>
            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>Extract glow color automatically from each game's cover</div>
          </div>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <button
              className={`pill ${settings.accent_mode === "dynamic" ? "pill-active" : ""}`}
              onClick={() => onUpdateSettings({ accent_mode: "dynamic" })}
              style={{ cursor: "pointer" }}
            >
              Dynamic
            </button>
            <button
              className={`pill ${settings.accent_mode === "custom" ? "pill-active" : ""}`}
              onClick={() => onUpdateSettings({ accent_mode: "custom" })}
              style={{ cursor: "pointer" }}
            >
              Custom
            </button>
            {settings.accent_mode === "custom" && (
              <input
                type="color"
                value={settings.custom_accent}
                onChange={(e) => onUpdateSettings({ custom_accent: e.target.value })}
                style={{ width: 32, height: 28, border: "none", background: "transparent", cursor: "pointer" }}
              />
            )}
          </div>
        </div>
      </div>

      {/* Console Feel, Audio & Boot/Lock */}
      <div className="glass-panel" style={{ borderRadius: 22, padding: 22, display: "flex", flexDirection: "column", gap: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 16, fontWeight: 700 }}>
          <Sliders size={18} color="#38bdf8" />
          Console Feel & Experience
        </div>

        <div>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Animation Spring Physics</div>
          <div style={{ display: "flex", gap: 8 }}>
            {(["snappy", "smooth", "weighted"] as const).map((spd) => (
              <button
                key={spd}
                onClick={() => onUpdateSettings({ animation_speed: spd })}
                className={`pill ${settings.animation_speed === spd ? "pill-active" : ""}`}
                style={{ cursor: "pointer", textTransform: "capitalize", padding: "7px 14px" }}
              >
                {spd}
              </button>
            ))}
          </div>
        </div>

        {[
          { key: "show_boot_screen", label: "Show Boot Screen on Startup", desc: "Short animated Ascend sequence when opening" },
          { key: "show_lock_screen", label: "Show Lock Screen", desc: "Atmospheric lock screen before entering library" },
          { key: "sound_enabled", label: "Console UI Sound Effects", desc: "Subtle navigation, unlock & launch audio cues" },
          { key: "rumble_enabled", label: "Controller Haptic Rumble", desc: "Gentle vibration feedback on unlock & launch" },
          { key: "show_uninstalled_dim", label: "Dim Uninstalled Games When Unfocused", desc: "Visually distinguish installed vs archived titles" },
          { key: "minimize_on_launch", label: "Minimize Ascend While Playing", desc: "Sleep UI to free RAM and restore automatically on exit" },
        ].map((item) => {
          const val = Boolean(settings[item.key as keyof AppSettings]);
          return (
            <label
              key={item.key}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
                cursor: "pointer",
                padding: "6px 0",
              }}
            >
              <div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{item.label}</div>
                <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{item.desc}</div>
              </div>
              <input
                type="checkbox"
                checked={val}
                onChange={(e) => onUpdateSettings({ [item.key]: e.target.checked })}
              />
            </label>
          );
        })}

        {settings.sound_enabled && (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <Volume2 size={14} /> Sound Volume
              </span>
              <span>{Math.round(settings.sound_volume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.05}
              max={1}
              step={0.05}
              value={settings.sound_volume}
              onChange={(e) => onUpdateSettings({ sound_volume: Number(e.target.value) })}
              style={{ width: "100%" }}
            />
          </div>
        )}
      </div>

      {/* IGDB & SteamGridDB Credentials + Profile */}
      <div className="glass-panel" style={{ gridColumn: "1 / -1", borderRadius: 22, padding: 22, display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 16, fontWeight: 700 }}>
            <KeyRound size={18} color="#fbbf24" />
            Profile, IGDB & Artwork API Keys
          </div>
          <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
            Steam Store & Web Search work out of the box. Add free Twitch/IGDB & SteamGridDB keys for official IGDB database sync.
          </span>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
          <div>
            <label style={{ fontSize: 12, color: "var(--text-secondary)", display: "block", marginBottom: 6 }}>
              Player Name (Shown on Lock Screen)
            </label>
            <input className="input-field" value={userName} onChange={(e) => setUserName(e.target.value)} />
          </div>
          <div>
            <label style={{ fontSize: 12, color: "var(--text-secondary)", display: "block", marginBottom: 6 }}>
              Lock Screen Prompt
            </label>
            <input className="input-field" value={lockMessage} onChange={(e) => setLockMessage(e.target.value)} />
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14 }}>
          <div>
            <label style={{ fontSize: 12, color: "var(--text-secondary)", display: "block", marginBottom: 6 }}>
              IGDB / Twitch Client ID
            </label>
            <input
              className="input-field"
              value={igdbId}
              onChange={(e) => setIgdbId(e.target.value)}
              placeholder="Twitch Developer Client ID"
            />
          </div>
          <div>
            <label style={{ fontSize: 12, color: "var(--text-secondary)", display: "block", marginBottom: 6 }}>
              IGDB / Twitch Client Secret
            </label>
            <input
              className="input-field"
              type="password"
              value={igdbSecret}
              onChange={(e) => setIgdbSecret(e.target.value)}
              placeholder="Twitch Client Secret"
            />
          </div>
          <div>
            <label style={{ fontSize: 12, color: "var(--text-secondary)", display: "block", marginBottom: 6 }}>
              SteamGridDB API Key (Optional)
            </label>
            <input
              className="input-field"
              type="password"
              value={sgdbKey}
              onChange={(e) => setSgdbKey(e.target.value)}
              placeholder="SteamGridDB Bearer Key"
            />
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button className="btn-primary" onClick={saveProfileAndKeys}>
            {savedKeys ? <Check size={16} /> : <Sparkles size={16} />}
            {savedKeys ? "Saved!" : "Save Profile & Keys"}
          </button>
        </div>
      </div>
    </motion.div>
  );
}
