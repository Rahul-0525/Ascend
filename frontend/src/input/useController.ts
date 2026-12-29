import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api";

export type ControllerAction =
  | "up"
  | "down"
  | "left"
  | "right"
  | "confirm"
  | "back"
  | "action_x"
  | "action_y"
  | "tab_prev"
  | "tab_next"
  | "page_prev"
  | "page_next"
  | "menu"
  | "view"
  | "fullscreen"
  | "toggle_bgm";

export type InputMode = "gamepad" | "keyboard";

let _lastRumbleTs = 0;
let _lastNavDirTs = 0;
let _navMomentum = 0;

export function triggerRumble(enabled: boolean, strong = 0.28, weak = 0.14, duration = 110) {
  if (!enabled) return;
  const now = performance.now();
  // Keep rapid hardware calls sane while allowing all UI taps and strong pulses through
  if (strong < 0.65 && now - _lastRumbleTs < 25) return;
  _lastRumbleTs = now;
  api.rumble(strong, weak, duration).catch(() => {});
  if (!navigator.getGamepads) return;
  try {
    const pads = navigator.getGamepads();
    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      const actuator = (pad as unknown as { vibrationActuator?: { playEffect?: (t: string, opts: Record<string, number>) => Promise<unknown> } }).vibrationActuator;
      if (actuator?.playEffect) {
        actuator.playEffect("dual-rumble", {
          startDelay: 0,
          duration,
          weakMagnitude: weak,
          strongMagnitude: strong,
        }).catch(() => {});
      }
    }
  } catch {
    // ignore unsupported controllers
  }
}

export function triggerNavHaptic(enabled: boolean, action: ControllerAction) {
  if (!enabled) return;
  const now = performance.now();
  switch (action) {
    case "up":
    case "down":
    case "left":
    case "right": {
      if (now - _lastNavDirTs < 280) {
        _navMomentum = Math.min(8, _navMomentum + 1);
      } else {
        _navMomentum = 0;
      }
      _lastNavDirTs = now;
      if (_navMomentum === 0) {
        // Crisp, clearly noticeable single tap
        triggerRumble(true, 0.42, 0.7, 115);
      } else {
        // Taper down during rapid scrolling so continuous repeats stay light and smooth
        const boost = _navMomentum / 8;
        triggerRumble(
          true,
          Number((0.2 - boost * 0.1).toFixed(2)),
          Number((0.42 - boost * 0.18).toFixed(2)),
          Math.round(58 - boost * 16)
        );
      }
      break;
    }
    case "tab_prev":
    case "tab_next":
    case "page_prev":
    case "page_next":
      _navMomentum = 0;
      triggerRumble(true, 0.34, 0.62, 105);
      break;
    case "confirm":
    case "action_x":
    case "action_y":
    case "menu":
    case "view":
      _navMomentum = 0;
      triggerRumble(true, 0.38, 0.68, 110);
      break;
    case "back":
    case "toggle_bgm":
      _navMomentum = 0;
      triggerRumble(true, 0.3, 0.56, 95);
      break;
    default:
      break;
  }
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select" || target.isContentEditable;
}

export function useController(
  onAction: (action: ControllerAction) => void,
  options?: {
    onRightStickScroll?: (dx: number, dy: number) => void;
    disabled?: boolean;
    xinputActive?: boolean;
    rumbleEnabled?: boolean;
  }
) {
  const [inputMode, setInputMode] = useState<InputMode>("keyboard");
  const [connectedPadName, setConnectedPadName] = useState<string | null>(null);
  const [connectedPadCount, setConnectedPadCount] = useState<number>(0);
  const actionRef = useRef(onAction);
  const scrollRef = useRef(options?.onRightStickScroll);
  const disabledRef = useRef(Boolean(options?.disabled));
  const xinputExternalRef = useRef(Boolean(options?.xinputActive));
  const rumbleEnabledRef = useRef(options?.rumbleEnabled !== false);
  const lastXInputTsRef = useRef<number>(0);
  const lastKeyRepeatTsRef = useRef<Record<string, number>>({});

  const isDisabled = Boolean(options?.disabled);
  actionRef.current = onAction;
  scrollRef.current = options?.onRightStickScroll;
  disabledRef.current = isDisabled;
  xinputExternalRef.current = Boolean(options?.xinputActive);
  rumbleEnabledRef.current = options?.rumbleEnabled !== false;

  const dispatchExternalGamepadAction = useCallback((act: ControllerAction) => {
    if (disabledRef.current) return;
    lastXInputTsRef.current = performance.now();
    setInputMode("gamepad");
    triggerNavHaptic(rumbleEnabledRef.current, act);
    actionRef.current(act);
  }, []);

  useEffect(() => {
    if (isDisabled) return;
    const syncPads = () => {
      const pads = navigator.getGamepads
        ? Array.from(navigator.getGamepads()).filter((p): p is Gamepad => Boolean(p && p.connected))
        : [];
      // Deduplicate Chromium's virtual XInput + raw HID double-reporting for a single controller
      const standardPads = pads.filter((p) => p.mapping === "standard");
      const effective = standardPads.length > 0 ? standardPads : pads;
      const uniqueIds = new Set(effective.map((p) => p.id.replace(/\s*\(.*?\)\s*/g, "").trim() || String(p.index)));
      setConnectedPadCount(uniqueIds.size);
      setConnectedPadName(effective[0]?.id || null);
    };

    const onConnect = (e: GamepadEvent) => {
      syncPads();
      setInputMode("gamepad");
    };
    const onDisconnect = () => {
      syncPads();
    };
    window.addEventListener("gamepadconnected", onConnect);
    window.addEventListener("gamepaddisconnected", onDisconnect);

    syncPads();
    const pollId = window.setInterval(syncPads, 1500);

    return () => {
      window.removeEventListener("gamepadconnected", onConnect);
      window.removeEventListener("gamepaddisconnected", onDisconnect);
      window.clearInterval(pollId);
    };
  }, [isDisabled]);

  // Keyboard listener
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "F11") {
        e.preventDefault();
        actionRef.current("fullscreen");
        return;
      }

      if (disabledRef.current) return;

      const typing = isTypingTarget(e.target);
      if (typing) {
        if (e.key === "Escape") {
          (e.target as HTMLElement).blur();
          actionRef.current("back");
        }
        return;
      }

      setInputMode("keyboard");

      const map: Record<string, ControllerAction> = {
        ArrowUp: "up",
        ArrowDown: "down",
        ArrowLeft: "left",
        ArrowRight: "right",
        w: "up",
        W: "up",
        s: "down",
        S: "down",
        a: "left",
        A: "left",
        d: "right",
        D: "right",
        Enter: "confirm",
        " ": "confirm",
        Escape: "back",
        Backspace: "back",
        x: "action_x",
        X: "action_x",
        y: "action_y",
        Y: "action_y",
        q: "tab_prev",
        Q: "tab_prev",
        e: "tab_next",
        E: "tab_next",
        "[": "page_prev",
        "]": "page_next",
        m: "menu",
        M: "menu",
        n: "toggle_bgm",
        N: "toggle_bgm",
        AudioVolumeMute: "toggle_bgm",
        "/": "view",
      };

      const act = map[e.key];
      if (act) {
        e.preventDefault();
        const isDirectional = act === "left" || act === "right" || act === "up" || act === "down";
        if (e.repeat) {
          if (!isDirectional) return;
          const now = performance.now();
          const prev = lastKeyRepeatTsRef.current[act] || 0;
          if (now - prev < 115) return;
          lastKeyRepeatTsRef.current[act] = now;
        } else if (isDirectional) {
          lastKeyRepeatTsRef.current[act] = performance.now() + 140;
        }
        actionRef.current(act);
      }
    };

    const onMouseMove = () => {
      // Switch prompt hints softly on intentional mouse usage only when clicking
    };
    const onMouseDown = () => {
      setInputMode("keyboard");
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousemove", onMouseMove, { passive: true });
    window.addEventListener("mousedown", onMouseDown, { passive: true });
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mousedown", onMouseDown);
    };
  }, []);

  // 60Hz Gamepad polling loop with held-direction repeat
  useEffect(() => {
    if (isDisabled) return;
    let rafId = 0;
    const prevButtons: Record<number, boolean> = {};
    const repeatTimers: Record<string, { nextAt: number }> = {};

    const BUTTON_MAP: Record<number, ControllerAction> = {
      0: "confirm",
      1: "back",
      2: "action_x",
      3: "action_y",
      4: "tab_prev",
      5: "tab_next",
      6: "page_prev",
      7: "toggle_bgm",
      8: "view",
      9: "menu",
      12: "up",
      13: "down",
      14: "left",
      15: "right",
    };

    const REPEATABLE = new Set<ControllerAction>(["up", "down", "left", "right"]);

    const fireDirectional = (dir: ControllerAction, active: boolean, now: number) => {
      if (!active) {
        delete repeatTimers[dir];
        return;
      }
      const state = repeatTimers[dir];
      if (!state) {
        repeatTimers[dir] = { nextAt: now + 290 };
        setInputMode("gamepad");
        triggerNavHaptic(rumbleEnabledRef.current, dir);
        actionRef.current(dir);
      } else if (now >= state.nextAt) {
        state.nextAt = now + 105;
        setInputMode("gamepad");
        triggerNavHaptic(rumbleEnabledRef.current, dir);
        actionRef.current(dir);
      }
    };

    const tick = () => {
      const now = performance.now();
      // Skip browser Gamepad API polling when native Windows XInput bridge is active
      const xinputActive = xinputExternalRef.current || (now - lastXInputTsRef.current < 5000);
      const pads = !xinputActive && navigator.getGamepads ? navigator.getGamepads() : [];
      let activePad: Gamepad | null = null;
      for (const p of pads) {
        if (p && p.connected) {
          activePad = p;
          break;
        }
      }

      if (activePad && !disabledRef.current) {
        const ax0 = activePad.axes[0] || 0;
        const ax1 = activePad.axes[1] || 0;
        const dpadLeft = Boolean(activePad.buttons[14]?.pressed);
        const dpadRight = Boolean(activePad.buttons[15]?.pressed);
        const dpadUp = Boolean(activePad.buttons[12]?.pressed);
        const dpadDown = Boolean(activePad.buttons[13]?.pressed);

        fireDirectional("left", dpadLeft || ax0 < -0.45, now);
        fireDirectional("right", dpadRight || ax0 > 0.45, now);
        fireDirectional("up", dpadUp || ax1 < -0.45, now);
        fireDirectional("down", dpadDown || ax1 > 0.45, now);

        // Non-directional buttons (edge-triggered)
        for (const [idxStr, act] of Object.entries(BUTTON_MAP)) {
          const idx = Number(idxStr);
          if (REPEATABLE.has(act)) continue;
          const pressed = Boolean(activePad.buttons[idx]?.pressed);
          const wasPressed = Boolean(prevButtons[idx]);
          if (pressed && !wasPressed) {
            setInputMode("gamepad");
            triggerNavHaptic(rumbleEnabledRef.current, act);
            actionRef.current(act);
          }
          prevButtons[idx] = pressed;
        }

        // Right stick smooth scroll
        const rx = activePad.axes[2] || 0;
        const ry = activePad.axes[3] || 0;
        if ((Math.abs(rx) > 0.2 || Math.abs(ry) > 0.2) && scrollRef.current) {
          setInputMode("gamepad");
          scrollRef.current(Math.abs(rx) > 0.2 ? rx * 14 : 0, Math.abs(ry) > 0.2 ? ry * 14 : 0);
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isDisabled]);

  return { inputMode, connectedPadName, connectedPadCount, dispatchExternalGamepadAction };
}
