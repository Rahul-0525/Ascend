import React from "react";

interface IconProps {
  size?: number;
  active?: boolean;
  className?: string;
}

export function VectorWifi({ size = 16, active = true }: IconProps) {
  const color = active ? "rgba(255,255,255,0.92)" : "rgba(255,255,255,0.28)";
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-label={active ? "Wi-Fi Connected" : "Wi-Fi Disconnected"}>
      <path
        d="M2.5 8.8C7.8 4.1 16.2 4.1 21.5 8.8"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M5.8 12.4C9.3 9.2 14.7 9.2 18.2 12.4"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M9.2 16C10.8 14.5 13.2 14.5 14.8 16"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="12" cy="19.5" r="1.5" fill={color} />
      {!active && (
        <path
          d="M4 4L20 20"
          stroke="rgba(248,113,113,0.85)"
          strokeWidth="2"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}

export function VectorBluetooth({ size = 15, active = false }: IconProps) {
  const color = active ? "#60a5fa" : "rgba(255,255,255,0.28)";
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-label={active ? "Bluetooth On" : "Bluetooth Off"}>
      <path
        d="M6.5 7.5L17 16.5L12 21V3L17 7.5L6.5 16.5"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function VectorController({
  size = 20,
  connected = false,
  playerIndex,
}: {
  size?: number;
  connected?: boolean;
  playerIndex?: number;
}) {
  const fill = connected ? "rgba(255,255,255,0.92)" : "rgba(255,255,255,0.24)";
  return (
    <div
      style={{
        position: "relative",
        display: "inline-flex",
        alignItems: "center",
        gap: 3,
      }}
      title={connected ? `Controller ${playerIndex ?? 1} Connected` : "No Controller Connected"}
    >
      <svg width={size} height={size} viewBox="0 0 28 22" fill="none">
        <path
          d="M7.5 3.5H20.5C23.1 3.5 25.1 5.4 25.7 8L26.8 14.5C27.2 16.9 25.4 19 23 19C21.6 19 20.4 18.2 19.7 17L18.3 14.5H9.7L8.3 17C7.6 18.2 6.4 19 5 19C2.6 19 0.8 16.9 1.2 14.5L2.3 8C2.9 5.4 4.9 3.5 7.5 3.5Z"
          fill={fill}
        />
        {/* D-Pad */}
        <path
          d="M8.5 7.2V11.2M6.5 9.2H10.5"
          stroke={connected ? "#090b12" : "rgba(9,11,18,0.6)"}
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        {/* Face buttons */}
        <circle cx="19.5" cy="7.8" r="0.95" fill={connected ? "#090b12" : "rgba(9,11,18,0.6)"} />
        <circle cx="21.4" cy="9.4" r="0.95" fill={connected ? "#090b12" : "rgba(9,11,18,0.6)"} />
        <circle cx="17.6" cy="9.4" r="0.95" fill={connected ? "#090b12" : "rgba(9,11,18,0.6)"} />
        <circle cx="19.5" cy="11" r="0.95" fill={connected ? "#090b12" : "rgba(9,11,18,0.6)"} />
        {!connected && (
          <path
            d="M4 2L24 20"
            stroke="rgba(255,255,255,0.45)"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        )}
      </svg>
      {connected && playerIndex !== undefined && (
        <span
          style={{
            fontSize: 10,
            fontWeight: 700,
            color: "rgba(255,255,255,0.78)",
            marginLeft: -2,
            marginTop: 6,
          }}
        >
          {playerIndex}
        </span>
      )}
    </div>
  );
}

export function VectorTrophy({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <path
        d="M7 4H17V10C17 12.8 14.8 15 12 15C9.2 15 7 12.8 7 10V4Z"
        fill="rgba(255,255,255,0.88)"
      />
      <path
        d="M7 6H4.5C4.5 9 5.5 10.5 7 11M17 6H19.5C19.5 9 18.5 10.5 17 11"
        stroke="rgba(255,255,255,0.75)"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path d="M12 15V19M8.5 20H15.5" stroke="rgba(255,255,255,0.88)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function VectorDisc({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="9.5" fill="rgba(255,255,255,0.9)" />
      <circle cx="12" cy="12" r="3" fill="#090b12" />
    </svg>
  );
}
