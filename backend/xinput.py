from __future__ import annotations

import ctypes
import threading
import time
from typing import Callable


class _XINPUT_GAMEPAD(ctypes.Structure):
    _fields_ = [
        ("wButtons", ctypes.c_ushort),
        ("bLeftTrigger", ctypes.c_ubyte),
        ("bRightTrigger", ctypes.c_ubyte),
        ("sThumbLX", ctypes.c_short),
        ("sThumbLY", ctypes.c_short),
        ("sThumbRX", ctypes.c_short),
        ("sThumbRY", ctypes.c_short),
    ]


class _XINPUT_STATE(ctypes.Structure):
    _fields_ = [("dwPacketNumber", ctypes.c_ulong), ("Gamepad", _XINPUT_GAMEPAD)]


class _XINPUT_VIBRATION(ctypes.Structure):
    _fields_ = [
        ("wLeftMotorSpeed", ctypes.c_ushort),
        ("wRightMotorSpeed", ctypes.c_ushort),
    ]


_xinput_dll = None
for _name in ("xinput1_4", "xinput9_1_0", "xinput1_3"):
    try:
        _xinput_dll = getattr(ctypes.windll, _name)
        break
    except Exception:
        continue

# XInput bitmasks
DPAD_UP = 0x0001
DPAD_DOWN = 0x0002
DPAD_LEFT = 0x0004
DPAD_RIGHT = 0x0008
BTN_START = 0x0010
BTN_BACK = 0x0020
BTN_LB = 0x0100
BTN_RB = 0x0200
BTN_A = 0x1000
BTN_B = 0x2000
BTN_X = 0x4000
BTN_Y = 0x8000

STICK_DEADZONE = 11500
TRIGGER_THRESHOLD = 115


def get_connected_controller_count() -> int:
    """Detect connected Xbox / XInput controllers directly via Windows XInput."""
    if _xinput_dll is None:
        return 0
    count = 0
    state = _XINPUT_STATE()
    for slot in range(4):
        try:
            if _xinput_dll.XInputGetState(slot, ctypes.byref(state)) == 0:
                count += 1
        except Exception:
            continue
    return count


_rumble_lock = threading.Lock()
_rumble_timer: threading.Timer | None = None


def trigger_xinput_rumble(strong: float = 0.25, weak: float = 0.14, duration_ms: int = 110) -> None:
    if _xinput_dll is None:
        return

    def _run() -> None:
        global _rumble_timer
        vib = _XINPUT_VIBRATION(
            wLeftMotorSpeed=int(max(0.0, min(1.0, strong)) * 65535),
            wRightMotorSpeed=int(max(0.0, min(1.0, weak)) * 65535),
        )
        active_slot = None
        state = _XINPUT_STATE()
        for slot in range(4):
            try:
                if _xinput_dll.XInputGetState(slot, ctypes.byref(state)) == 0:
                    active_slot = slot
                    break
            except Exception:
                continue
        if active_slot is None:
            return
        try:
            with _rumble_lock:
                if _rumble_timer is not None:
                    _rumble_timer.cancel()
                    _rumble_timer = None
                _xinput_dll.XInputSetState(active_slot, ctypes.byref(vib))

                def _stop() -> None:
                    try:
                        off = _XINPUT_VIBRATION(0, 0)
                        _xinput_dll.XInputSetState(active_slot, ctypes.byref(off))
                    except Exception:
                        pass

                _rumble_timer = threading.Timer(max(0.02, duration_ms / 1000.0), _stop)
                _rumble_timer.daemon = True
                _rumble_timer.start()
        except Exception:
            pass

    threading.Thread(target=_run, daemon=True).start()


class XInputPoller:
    """Polls Windows XInput at ~60Hz and emits clean controller actions."""

    def __init__(self) -> None:
        self._running = False
        self._paused = False
        self._thread: threading.Thread | None = None
        self._on_action: Callable[[str], None] | None = None
        self._on_scroll: Callable[[float, float], None] | None = None

    def set_paused(self, paused: bool) -> None:
        self._paused = paused

    def start(
        self,
        on_action: Callable[[str], None],
        on_scroll: Callable[[float, float], None] | None = None,
    ) -> None:
        if self._running or _xinput_dll is None:
            return
        self._on_action = on_action
        self._on_scroll = on_scroll
        self._running = True
        self._thread = threading.Thread(target=self._loop, daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._running = False

    def _loop(self) -> None:
        prev_buttons: dict[int, bool] = {}
        repeat_next: dict[str, float] = {}
        state = _XINPUT_STATE()

        button_map = {
            BTN_A: "confirm",
            BTN_B: "back",
            BTN_X: "action_x",
            BTN_Y: "action_y",
            BTN_LB: "tab_prev",
            BTN_RB: "tab_next",
            BTN_START: "menu",
            BTN_BACK: "view",
        }

        def fire_dir(name: str, active: bool, now: float) -> None:
            if not active:
                repeat_next.pop(name, None)
                return
            nxt = repeat_next.get(name)
            if nxt is None:
                repeat_next[name] = now + 0.28
                if self._on_action:
                    self._on_action(name)
            elif now >= nxt:
                repeat_next[name] = now + 0.105
                if self._on_action:
                    self._on_action(name)

        while self._running:
            if self._paused:
                prev_buttons.clear()
                repeat_next.clear()
                time.sleep(0.35)
                continue
            now = time.monotonic()
            active_gp = None
            for slot in range(4):
                try:
                    if _xinput_dll.XInputGetState(slot, ctypes.byref(state)) == 0:
                        active_gp = state.Gamepad
                        break
                except Exception:
                    continue

            if active_gp is not None:
                btns = active_gp.wButtons
                lx = active_gp.sThumbLX
                ly = active_gp.sThumbLY

                fire_dir("left", bool(btns & DPAD_LEFT) or lx < -STICK_DEADZONE, now)
                fire_dir("right", bool(btns & DPAD_RIGHT) or lx > STICK_DEADZONE, now)
                fire_dir("up", bool(btns & DPAD_UP) or ly > STICK_DEADZONE, now)
                fire_dir("down", bool(btns & DPAD_DOWN) or ly < -STICK_DEADZONE, now)

                for mask, act in button_map.items():
                    pressed = bool(btns & mask)
                    if pressed and not prev_buttons.get(mask, False):
                        if self._on_action:
                            self._on_action(act)
                    prev_buttons[mask] = pressed

                # LT = page_prev, RT = toggle_bgm
                lt = active_gp.bLeftTrigger > TRIGGER_THRESHOLD
                rt = active_gp.bRightTrigger > TRIGGER_THRESHOLD
                if lt and not prev_buttons.get(-1, False):
                    if self._on_action:
                        self._on_action("page_prev")
                if rt and not prev_buttons.get(-2, False):
                    if self._on_action:
                        self._on_action("toggle_bgm")
                prev_buttons[-1] = lt
                prev_buttons[-2] = rt

                # Right stick scroll
                rx = active_gp.sThumbRX
                ry = active_gp.sThumbRY
                if (abs(rx) > STICK_DEADZONE or abs(ry) > STICK_DEADZONE) and self._on_scroll:
                    dx = (rx / 32767.0) * 14.0 if abs(rx) > STICK_DEADZONE else 0.0
                    dy = -(ry / 32767.0) * 14.0 if abs(ry) > STICK_DEADZONE else 0.0
                    self._on_scroll(dx, dy)
            else:
                prev_buttons.clear()
                repeat_next.clear()

            time.sleep(0.016)


xinput_poller = XInputPoller()
