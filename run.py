from __future__ import annotations

import argparse
import os
import socket
import sys
import threading
import time
from pathlib import Path

os.environ.setdefault(
    "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS",
    "--autoplay-policy=no-user-gesture-required --renderer-process-limit=1",
)

import uvicorn
import webview

from backend.config import FRONTEND_DIST, ensure_directories
from backend.server import app, set_window_controller


def _find_free_port(preferred: int = 47890) -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        try:
            s.bind(("127.0.0.1", preferred))
            return preferred
        except OSError:
            s.bind(("127.0.0.1", 0))
            return int(s.getsockname()[1])


class WindowController:
    def __init__(self) -> None:
        self.window: webview.Window | None = None
        self.is_fullscreen: bool = False

    def attach(self, window: webview.Window, fullscreen: bool) -> None:
        self.window = window
        self.is_fullscreen = fullscreen

    def minimize(self) -> None:
        if self.window:
            self.window.minimize()
        self._set_process_priority(low=True)

    def _set_process_priority(self, low: bool) -> None:
        if sys.platform != "win32":
            return
        try:
            import ctypes

            BELOW_NORMAL_PRIORITY_CLASS = 0x00004000
            NORMAL_PRIORITY_CLASS = 0x00000020
            prio = BELOW_NORMAL_PRIORITY_CLASS if low else NORMAL_PRIORITY_CLASS
            handle = ctypes.windll.kernel32.GetCurrentProcess()
            ctypes.windll.kernel32.SetPriorityClass(handle, prio)
        except Exception:
            pass

    def sleep_trim_memory(self) -> None:
        import gc

        gc.collect()
        if sys.platform != "win32":
            return
        try:
            import ctypes
            import psutil

            kernel32 = ctypes.windll.kernel32
            psapi = ctypes.windll.psapi
            PROCESS_QUERY_INFORMATION = 0x0400
            PROCESS_SET_QUOTA = 0x0100

            parent = psutil.Process(os.getpid())
            procs = [parent] + parent.children(recursive=True)
            for p in procs:
                try:
                    handle = kernel32.OpenProcess(PROCESS_QUERY_INFORMATION | PROCESS_SET_QUOTA, False, p.pid)
                    if handle:
                        psapi.EmptyWorkingSet(handle)
                        kernel32.CloseHandle(handle)
                except Exception:
                    continue
        except Exception:
            pass

    def restore(self) -> None:
        self._set_process_priority(low=False)
        if self.window:
            try:
                self.window.restore()
            except Exception:
                pass
            try:
                self.window.show()
            except Exception:
                pass
            if sys.platform == "win32":
                try:
                    import ctypes

                    user32 = ctypes.windll.user32
                    hwnd = user32.FindWindowW(None, "Ascend")
                    if hwnd:
                        SW_SHOWMAXIMIZED = 3
                        SW_RESTORE = 9
                        user32.ShowWindow(hwnd, SW_SHOWMAXIMIZED if self.is_fullscreen else SW_RESTORE)
                        user32.SetForegroundWindow(hwnd)
                except Exception:
                    pass

    def close(self) -> None:
        if self.window:
            self.window.destroy()

    def toggle_fullscreen(self) -> bool:
        if self.window:
            self.window.toggle_fullscreen()
            self.is_fullscreen = not self.is_fullscreen
        return self.is_fullscreen

    def _open_dialog(self, mode: str, file_types: tuple[str, ...] = ()) -> str:
        if not self.window:
            return ""
        dialog_enum = getattr(webview, "FileDialog", None)
        if mode == "folder":
            d_type = dialog_enum.FOLDER if dialog_enum else webview.FOLDER_DIALOG
        else:
            d_type = dialog_enum.OPEN if dialog_enum else webview.OPEN_DIALOG
        kwargs: dict = {"allow_multiple": False}
        if file_types and mode != "folder":
            kwargs["file_types"] = file_types
        result = self.window.create_file_dialog(d_type, **kwargs)
        if isinstance(result, (list, tuple)) and result:
            return str(result[0])
        if isinstance(result, str):
            return result
        return ""

    def pick_executable(self) -> str:
        return self._open_dialog(
            "open",
            ("Executables (*.exe;*.bat;*.lnk;*.url)", "All files (*.*)"),
        )

    def pick_folder(self) -> str:
        return self._open_dialog("folder")

    def pick_image(self) -> str:
        return self._open_dialog(
            "open",
            ("Images (*.png;*.jpg;*.jpeg;*.webp;*.bmp)", "All files (*.*)"),
        )

    def pick_audio(self) -> str:
        return self._open_dialog(
            "open",
            ("Audio (*.mp3;*.wav;*.ogg;*.flac;*.m4a)", "All files (*.*)"),
        )


def _start_api_server(port: int) -> None:
    uvicorn.run(
        app,
        host="127.0.0.1",
        port=port,
        log_level="warning",
        access_log=False,
    )


def _set_windows_app_id() -> None:
    if sys.platform != "win32":
        return
    try:
        import ctypes

        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID("Ascend.GameLauncher")
    except Exception:
        pass


def _apply_windows_taskbar_icon(ico_path: Path) -> None:
    if sys.platform != "win32" or not ico_path.exists():
        return
    try:
        import ctypes

        user32 = ctypes.windll.user32
        hwnd = user32.FindWindowW(None, "Ascend") or user32.GetActiveWindow()
        if not hwnd:
            return
        IMAGE_ICON = 1
        LR_LOADFROMFILE = 0x0010
        LR_DEFAULTSIZE = 0x0040
        WM_SETICON = 0x0080
        ICON_SMALL = 0
        ICON_BIG = 1

        hicon_big = user32.LoadImageW(None, str(ico_path), IMAGE_ICON, 256, 256, LR_LOADFROMFILE)
        if not hicon_big:
            hicon_big = user32.LoadImageW(None, str(ico_path), IMAGE_ICON, 0, 0, LR_LOADFROMFILE | LR_DEFAULTSIZE)
        hicon_small = user32.LoadImageW(None, str(ico_path), IMAGE_ICON, 32, 32, LR_LOADFROMFILE)
        if hicon_small:
            user32.SendMessageW(hwnd, WM_SETICON, ICON_SMALL, hicon_small)
        if hicon_big:
            user32.SendMessageW(hwnd, WM_SETICON, ICON_BIG, hicon_big)
    except Exception:
        pass


def main() -> None:
    _set_windows_app_id()
    parser = argparse.ArgumentParser(description="Ascend Game Launcher")
    parser.add_argument("--windowed", action="store_true", help="Start in windowed mode instead of fullscreen")
    parser.add_argument("--dev", action="store_true", help="Point WebView to Vite dev server at :5173")
    parser.add_argument("--port", type=int, default=47890, help="Local API server port")
    args = parser.parse_args()

    ensure_directories()
    port = _find_free_port(args.port)

    ctrl = WindowController()
    set_window_controller(ctrl)

    server_thread = threading.Thread(target=_start_api_server, args=(port,), daemon=True)
    server_thread.start()

    # Wait briefly until FastAPI socket accepts connections
    for _ in range(40):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if s.connect_ex(("127.0.0.1", port)) == 0:
                break
        time.sleep(0.05)

    if args.dev:
        target_url = f"http://127.0.0.1:5173/?api=http://127.0.0.1:{port}"
    else:
        if not FRONTEND_DIST.exists():
            print("Frontend build not found. Run `npm run build` in frontend/ first.", file=sys.stderr)
        target_url = f"http://127.0.0.1:{port}"

    start_fullscreen = not args.windowed
    window = webview.create_window(
        "Ascend",
        target_url,
        width=1440,
        height=900,
        min_size=(1024, 640),
        fullscreen=start_fullscreen,
        background_color="#07080d",
        text_select=False,
    )
    ctrl.attach(window, fullscreen=start_fullscreen)
    ico_path = Path(__file__).resolve().parent / "Ascend.ico"
    try:
        window.events.shown += lambda: _apply_windows_taskbar_icon(ico_path)
    except Exception:
        pass

    def _on_start() -> None:
        def _icon_worker() -> None:
            for _ in range(10):
                _apply_windows_taskbar_icon(ico_path)
                time.sleep(0.15)

        threading.Thread(target=_icon_worker, daemon=True).start()

    start_kwargs: dict = {"debug": args.dev, "gui": "edgechromium"}
    if ico_path.exists():
        start_kwargs["icon"] = str(ico_path)
    try:
        webview.start(_on_start, **start_kwargs)
    except TypeError:
        start_kwargs.pop("icon", None)
        webview.start(_on_start, **start_kwargs)


if __name__ == "__main__":
    main()
