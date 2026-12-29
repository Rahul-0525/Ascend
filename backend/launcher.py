from __future__ import annotations

import ctypes
import os
import shlex
import subprocess
import sys
import threading
import time
from pathlib import Path
from typing import Any, Callable

import psutil

from .database import get_game, get_settings, record_session


class GameLauncher:
    """Launches local games, tracks readiness/window handoff, and records playtime."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._active_game_id: int | None = None
        self._started_at: int | None = None
        self._phase: str = "idle"
        self._status_text: str = ""
        self._error: str | None = None
        self._window_controller: Any = None
        self._on_state_change: Callable[[dict[str, Any]], None] | None = None
        self._stop_requested = threading.Event()
        self._monitor_done = threading.Event()
        self._monitor_done.set()

    def set_window_controller(self, window_ctrl: Any) -> None:
        self._window_controller = window_ctrl

    def set_state_callback(self, cb: Callable[[dict[str, Any]], None]) -> None:
        self._on_state_change = cb

    def status(self) -> dict[str, Any]:
        with self._lock:
            elapsed = int(time.time() - self._started_at) if self._started_at else 0
            return {
                "running": self._active_game_id is not None,
                "game_id": self._active_game_id,
                "started_at": self._started_at,
                "elapsed_seconds": elapsed,
                "phase": self._phase,
                "status_text": self._status_text,
                "error": self._error,
            }

    def _set_phase(self, phase: str, status_text: str = "", error: str | None = None) -> None:
        with self._lock:
            self._phase = phase
            self._status_text = status_text
            self._error = error
        self._emit_state()

    def _emit_state(self) -> None:
        if self._on_state_change:
            try:
                self._on_state_change(self.status())
            except Exception:
                pass

    def dismiss_status(self) -> dict[str, Any]:
        with self._lock:
            if self._active_game_id is None:
                self._phase = "idle"
                self._status_text = ""
                self._error = None
        self._emit_state()
        return self.status()

    def stop_tracking(self) -> dict[str, Any]:
        """Manually end active game tracking or cancel a pending launch."""
        with self._lock:
            if self._active_game_id is None:
                self._phase = "idle"
                self._status_text = ""
                self._error = None
                return {
                    "running": False,
                    "game_id": None,
                    "started_at": None,
                    "elapsed_seconds": 0,
                    "phase": "idle",
                    "status_text": "",
                    "error": None,
                }
        self._stop_requested.set()
        self._monitor_done.wait(timeout=2.5)
        return self.status()

    def launch(self, game_id: int) -> dict[str, Any]:
        game = get_game(game_id)
        if not game:
            raise ValueError("Game not found")
        if not game.get("is_installed"):
            raise ValueError("Game is marked as not installed")

        exe_raw = (game.get("executable_path") or "").strip().strip('"')
        if not exe_raw:
            raise ValueError("No executable path configured for this game")

        exe_path = Path(exe_raw)
        is_uri = "://" in exe_raw
        if not is_uri and not exe_path.exists():
            raise FileNotFoundError(f"Executable not found: {exe_raw}")

        with self._lock:
            if self._active_game_id is not None:
                raise RuntimeError("Another game is already running")
            self._active_game_id = game_id
            self._started_at = int(time.time())
            self._phase = "initiating"
            self._status_text = "Preparing launch"
            self._error = None
            self._stop_requested.clear()
            self._monitor_done.clear()

        self._emit_state()

        thread = threading.Thread(
            target=self._run_and_monitor,
            args=(game, exe_raw, is_uri),
            daemon=True,
        )
        thread.start()
        return self.status()

    @staticmethod
    def _is_steam_running() -> bool:
        for p in psutil.process_iter(["name"]):
            try:
                if (p.info.get("name") or "").lower() == "steam.exe":
                    return True
            except (psutil.NoSuchProcess, psutil.AccessDenied):
                continue
        return False

    @staticmethod
    def _find_steam_exe() -> Path | None:
        if sys.platform != "win32":
            return None
        try:
            import winreg

            for root, sub, val in (
                (winreg.HKEY_CURRENT_USER, r"Software\Valve\Steam", "SteamExe"),
                (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\WOW6432Node\Valve\Steam", "InstallPath"),
                (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\Valve\Steam", "InstallPath"),
            ):
                try:
                    with winreg.OpenKey(root, sub) as key:
                        raw, _ = winreg.QueryValueEx(key, val)
                        if raw:
                            p = Path(raw)
                            if val == "InstallPath":
                                p = p / "steam.exe"
                            if p.exists():
                                return p
                except OSError:
                    continue
        except Exception:
            pass
        fallback = Path(r"C:\Program Files (x86)\Steam\steam.exe")
        return fallback if fallback.exists() else None

    @staticmethod
    def _minimize_steam_windows(watched_pids: set[int]) -> None:
        if sys.platform != "win32":
            return
        try:
            steam_pids: set[int] = set()
            for p in psutil.process_iter(["pid", "name"]):
                try:
                    pname = (p.info.get("name") or "").lower()
                    if pname in ("steam.exe", "steamwebhelper.exe") and p.info["pid"] not in watched_pids:
                        steam_pids.add(p.info["pid"])
                except (psutil.NoSuchProcess, psutil.AccessDenied):
                    continue
            if not steam_pids:
                return

            user32 = ctypes.windll.user32
            SW_MINIMIZE = 6
            EnumWindowsProc = ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)

            def _cb(hwnd: int, _lparam: int) -> bool:
                pid = ctypes.c_ulong(0)
                user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
                if pid.value in steam_pids and user32.IsWindowVisible(hwnd) and not user32.IsIconic(hwnd):
                    user32.ShowWindow(hwnd, SW_MINIMIZE)
                return True

            user32.EnumWindows(EnumWindowsProc(_cb), 0)
        except Exception:
            pass

    def _handoff_to_game(self, game_hwnd: int | None) -> None:
        self._set_phase("ready", "Entering game")
        if self._stop_requested.wait(timeout=0.55):
            return

        if sys.platform == "win32" and game_hwnd:
            try:
                user32 = ctypes.windll.user32
                SW_SHOW = 5
                user32.ShowWindow(game_hwnd, SW_SHOW)
                user32.SetForegroundWindow(game_hwnd)
            except Exception:
                pass

        if self._window_controller and hasattr(self._window_controller, "sleep_trim_memory"):
            def _delayed_trim() -> None:
                try:
                    self._window_controller.sleep_trim_memory()
                    time.sleep(2.0)
                    if self._active_game_id is not None:
                        self._window_controller.sleep_trim_memory()
                except Exception:
                    pass

            threading.Thread(target=_delayed_trim, daemon=True).start()

        self._set_phase("running", "In game")

    def _run_and_monitor(self, game: dict[str, Any], exe_raw: str, is_uri: bool) -> None:
        game_id = game["id"]
        started_at = self._started_at or int(time.time())
        proc: subprocess.Popen[Any] | None = None
        track_raw = (game.get("track_executable_path") or "").strip().strip('"')
        track_source = track_raw if (track_raw and "://" not in track_raw) else ("" if is_uri else exe_raw)
        game_dir = str(Path(track_source).parent).lower() if track_source else ""
        exe_stem = Path(track_source).stem.lower() if track_source else ""
        track_name = Path(track_source).name.lower() if track_source else ""
        proc_name = (game.get("process_name") or "").strip().lower() or track_name
        is_shortcut = is_uri or exe_raw.lower().endswith((".lnk", ".url"))
        wait_for_spawn = is_shortcut or bool(track_raw and track_raw.lower() != exe_raw.lower())

        became_ready = False
        launch_error: str | None = None
        was_cancelled = False

        is_steam_launch = is_shortcut and exe_raw.lower().startswith("steam://")

        try:
            if is_shortcut:
                if is_steam_launch:
                    steam_exe = self._find_steam_exe()
                    if self._is_steam_running():
                        self._set_phase("launching_client", "Preparing Steam launch")
                    else:
                        self._set_phase("launching_client", "Starting Steam in background")
                        if steam_exe:
                            try:
                                si = subprocess.STARTUPINFO()
                                si.dwFlags |= subprocess.STARTF_USESHOWWINDOW
                                si.wShowWindow = 7  # SW_SHOWMINNOACTIVE
                                subprocess.Popen([str(steam_exe), "-silent"], startupinfo=si)
                                self._stop_requested.wait(timeout=2.0)
                            except Exception:
                                pass
                    if steam_exe:
                        try:
                            si = subprocess.STARTUPINFO()
                            si.dwFlags |= subprocess.STARTF_USESHOWWINDOW
                            si.wShowWindow = 7
                            subprocess.Popen([str(steam_exe), "-silent", exe_raw], startupinfo=si)
                        except Exception:
                            os.startfile(exe_raw)  # type: ignore[attr-defined]
                    else:
                        os.startfile(exe_raw)  # type: ignore[attr-defined]
                else:
                    self._set_phase("launching_client", "Opening launcher")
                    os.startfile(exe_raw)  # type: ignore[attr-defined]
            else:
                exe_path = Path(exe_raw)
                cwd = (game.get("working_dir") or "").strip() or str(exe_path.parent)
                args_str = (game.get("launch_args") or "").strip()
                cmd = [str(exe_path)]
                if args_str:
                    cmd.extend(shlex.split(args_str, posix=False))
                self._set_phase("starting_process", f"Starting {game['title']}")
                try:
                    proc = subprocess.Popen(cmd, cwd=cwd)
                except OSError as exc:
                    if sys.platform == "win32" and getattr(exc, "winerror", None) == 740:
                        self._set_phase("requesting_permission", "Waiting for Windows permission")
                        res = ctypes.windll.shell32.ShellExecuteW(
                            None,
                            "runas",
                            str(exe_path),
                            args_str or None,
                            cwd,
                            1,
                        )
                        code = int(res)
                        if code <= 32:
                            if code in (5, 1223):
                                was_cancelled = True
                                launch_error = "Administrator permission was declined."
                            else:
                                launch_error = f"Elevated launch failed (ShellExecuteW={code})."
                            return
                        wait_for_spawn = True
                    else:
                        launch_error = str(exc)
                        return

            became_ready = self._wait_for_game_ready_and_exit(
                proc=proc,
                game_dir=game_dir,
                process_name=proc_name,
                exe_stem=exe_stem,
                wait_for_spawn=wait_for_spawn,
                is_steam_launch=is_steam_launch,
            )
            if self._stop_requested.is_set() and not became_ready:
                was_cancelled = True
            elif not became_ready and not launch_error:
                launch_error = f"{game['title']} closed before a game window appeared."
        except Exception as exc:
            launch_error = str(exc)
        finally:
            ended_at = int(time.time())
            if became_ready:
                duration = max(1, ended_at - started_at)
                record_session(
                    game_id=game_id,
                    started_at=started_at,
                    ended_at=ended_at,
                    duration_seconds=duration,
                    source="auto",
                )
                with self._lock:
                    self._active_game_id = None
                    self._started_at = None
                    self._phase = "idle"
                    self._status_text = ""
                    self._error = None
            elif was_cancelled:
                with self._lock:
                    self._active_game_id = None
                    self._started_at = None
                    self._phase = "cancelled"
                    self._status_text = "Launch cancelled"
                    self._error = launch_error or "Launch was cancelled."
            else:
                with self._lock:
                    self._active_game_id = None
                    self._started_at = None
                    self._phase = "failed"
                    self._status_text = "Launch failed"
                    self._error = launch_error or "Could not start the game."

            self._monitor_done.set()
            self._emit_state()

            settings = get_settings()
            if settings.get("minimize_on_launch", True) and self._window_controller:
                try:
                    self._window_controller.restore()
                except Exception:
                    pass

    @staticmethod
    def _is_ignorable_helper(pname: str, target_names: set[str]) -> bool:
        low = pname.lower()
        stem = Path(low).stem
        if low in target_names or stem in target_names:
            return False
        helper_tokens = (
            "crash",
            "unins",
            "redist",
            "dxsetup",
            "webhelper",
            "cefsubprocess",
            "qtwebengine",
            "zfgamebrowser",
            "overlay",
            "updater",
            "report",
            "easyanticheat",
            "beservice",
        )
        return any(tok in low for tok in helper_tokens)

    @staticmethod
    def _find_ready_game_window(watched_pids: set[int]) -> int | None:
        if sys.platform != "win32" or not watched_pids:
            return None
        try:
            user32 = ctypes.windll.user32
            found_hwnd: list[int] = []
            WM_NULL = 0x0000
            SMTO_ABORTIFHUNG = 0x0002

            class RECT(ctypes.Structure):
                _fields_ = [
                    ("left", ctypes.c_long),
                    ("top", ctypes.c_long),
                    ("right", ctypes.c_long),
                    ("bottom", ctypes.c_long),
                ]

            EnumWindowsProc = ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)

            def _cb(hwnd: int, _lparam: int) -> bool:
                pid = ctypes.c_ulong(0)
                user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
                if pid.value not in watched_pids:
                    return True
                if not user32.IsWindowVisible(hwnd) or user32.IsIconic(hwnd):
                    return True
                rect = RECT()
                if not user32.GetWindowRect(hwnd, ctypes.byref(rect)):
                    return True
                w = rect.right - rect.left
                h = rect.bottom - rect.top
                if w < 240 or h < 160:
                    return True
                res = ctypes.c_ulong(0)
                ok = user32.SendMessageTimeoutW(
                    hwnd,
                    WM_NULL,
                    0,
                    0,
                    SMTO_ABORTIFHUNG,
                    150,
                    ctypes.byref(res),
                )
                if ok:
                    found_hwnd.append(hwnd)
                    return False
                return True

            user32.EnumWindows(EnumWindowsProc(_cb), 0)
            return found_hwnd[0] if found_hwnd else None
        except Exception:
            return None

    def _wait_for_game_ready_and_exit(
        self,
        proc: subprocess.Popen[Any] | None,
        game_dir: str,
        process_name: str,
        exe_stem: str,
        wait_for_spawn: bool = False,
        is_steam_launch: bool = False,
    ) -> bool:
        watched_pids: set[int] = set()
        if proc is not None:
            watched_pids.add(proc.pid)

        target_names: set[str] = set()
        if process_name:
            target_names.add(process_name.lower())
            target_names.add(Path(process_name.lower()).stem)
        if exe_stem:
            target_names.add(exe_stem.lower())

        empty_checks = 0
        seen_alive = proc is not None
        became_ready = False
        first_alive_at: float | None = time.monotonic() if proc is not None else None
        wait_start = time.monotonic()
        spawn_timeout = 45.0 if wait_for_spawn else 6.0

        while not self._stop_requested.is_set():
            if is_steam_launch and not became_ready:
                self._minimize_steam_windows(watched_pids)
            alive = False
            proc_exited = proc is not None and proc.poll() is not None

            next_watched: set[int] = set()
            for pid in list(watched_pids):
                if proc is not None and pid == proc.pid and proc_exited:
                    continue
                try:
                    p = psutil.Process(pid)
                    status = p.status()
                    if p.is_running() and status not in (psutil.STATUS_ZOMBIE, psutil.STATUS_DEAD):
                        pname = (p.name() or "").lower()
                        if self._is_ignorable_helper(pname, target_names):
                            continue
                        next_watched.add(pid)
                        alive = True
                        for child in p.children(recursive=True):
                            try:
                                cname = (child.name() or "").lower()
                                if not self._is_ignorable_helper(cname, target_names):
                                    next_watched.add(child.pid)
                            except (psutil.NoSuchProcess, psutil.AccessDenied):
                                pass
                except (psutil.NoSuchProcess, psutil.AccessDenied):
                    pass
            watched_pids = next_watched

            if not alive and (process_name or game_dir or exe_stem):
                for p in psutil.process_iter(["pid", "name", "exe"]):
                    try:
                        pname = (p.info.get("name") or "").lower()
                        pexe = (p.info.get("exe") or "").lower()
                        if self._is_ignorable_helper(pname, target_names):
                            continue
                        if process_name and (pname == process_name or Path(pname).stem == Path(process_name).stem):
                            watched_pids.add(p.info["pid"])
                            alive = True
                        elif game_dir and pexe and pexe.startswith(game_dir):
                            watched_pids.add(p.info["pid"])
                            alive = True
                        elif exe_stem and not game_dir and Path(pname).stem == exe_stem:
                            watched_pids.add(p.info["pid"])
                            alive = True
                    except (psutil.NoSuchProcess, psutil.AccessDenied):
                        continue

            if alive:
                if not seen_alive:
                    seen_alive = True
                    first_alive_at = time.monotonic()
                    self._set_phase("waiting_for_window", "Initializing game window")
                elif first_alive_at is None:
                    first_alive_at = time.monotonic()
                empty_checks = 0

                if not became_ready:
                    hwnd = self._find_ready_game_window(watched_pids)
                    elapsed_alive = time.monotonic() - first_alive_at
                    if hwnd is not None or elapsed_alive >= 12.0:
                        became_ready = True
                        self._handoff_to_game(hwnd)
            else:
                if wait_for_spawn and not seen_alive and (time.monotonic() - wait_start) < spawn_timeout:
                    if self._stop_requested.wait(timeout=0.5):
                        return became_ready
                    continue
                empty_checks += 1
                if empty_checks >= 2:
                    break

            poll_interval = 0.35 if not became_ready else 1.0
            if self._stop_requested.wait(timeout=poll_interval):
                return became_ready

        return became_ready


launcher = GameLauncher()
