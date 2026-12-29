import type { InputMode } from "../input/useController";

interface PromptItem {
  xbox: string;
  key: string;
  label: string;
  onClick?: () => void;
}

interface BottomPromptsProps {
  inputMode: InputMode;
  items: PromptItem[];
}

export function BottomPrompts({ inputMode, items }: BottomPromptsProps) {
  return (
    <footer
      style={{
        position: "relative",
        zIndex: 20,
        display: "flex",
        alignItems: "center",
        justifyContent: "flex-end",
        padding: "4px 52px 22px",
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 18,
          pointerEvents: "auto",
        }}
      >
        {items.map((item, idx) => (
          <button
            key={idx}
            onClick={item.onClick}
            style={{
              background: "transparent",
              border: "none",
              padding: 0,
              cursor: item.onClick ? "pointer" : "default",
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              color: "rgba(255,255,255,0.68)",
              fontSize: 11.5,
              fontWeight: 500,
              whiteSpace: "nowrap",
            }}
          >
            {inputMode === "gamepad" ? (
              <span
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: "50%",
                  border: "1px solid rgba(255,255,255,0.45)",
                  color: "#fff",
                  fontWeight: 600,
                  fontSize: 9.5,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {item.xbox}
              </span>
            ) : (
              <span
                style={{
                  padding: "1px 5px",
                  borderRadius: 3,
                  border: "1px solid rgba(255,255,255,0.2)",
                  background: "rgba(0,0,0,0.45)",
                  color: "rgba(255,255,255,0.9)",
                  fontSize: 10,
                  fontWeight: 600,
                }}
              >
                {item.key}
              </span>
            )}
            <span>{item.label}</span>
          </button>
        ))}
      </div>
    </footer>
  );
}
