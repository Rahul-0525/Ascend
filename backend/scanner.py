from __future__ import annotations

import os
import re
from pathlib import Path
from typing import Any

IGNORED_EXE_PATTERNS = (
    "unins",
    "uninstall",
    "setup",
    "install",
    "redist",
    "vcredist",
    "dxsetup",
    "directx",
    "dotnet",
    "crashreport",
    "crashhandler",
    "unitycrashhandler",
    "ue4prereq",
    "ueprereq",
    "easyanticheat",
    "battleye",
    "launcher_helper",
    "updater",
    "helper",
    "subprocess",
    "webhelper",
    "cef",
    "7z",
    "rar",
    "config",
    "settings",
    "benchmark",
    "dedicatedserver",
    "server",
)

IGNORED_DIRS = {
    "__pycache__",
    "_commonredist",
    "redist",
    "directx",
    "support",
    "prereqs",
    "engine",
    "binaries",
    "crashpad",
    "dotnet",
    "$recycle.bin",
    "system volume information",
    "windows",
}


def _clean_title(raw: str) -> str:
    s = re.sub(r"[_\.]+", " ", raw)
    s = re.sub(r"\b(win64|win32|x64|x86|shipping|retail|final|dx11|dx12|vulkan)\b", "", s, flags=re.I)
    s = re.sub(r"\s+", " ", s).strip(" -_")
    return s or raw


def _is_ignored_exe(exe_name: str) -> bool:
    low = exe_name.lower()
    return any(pat in low for pat in IGNORED_EXE_PATTERNS)


def scan_directory(root_path: str, max_depth: int = 3) -> list[dict[str, Any]]:
    """Scan a local directory for likely game executables."""
    root = Path(root_path)
    if not root.exists() or not root.is_dir():
        raise FileNotFoundError(f"Directory not found: {root_path}")

    candidates: dict[str, dict[str, Any]] = {}
    root_depth = len(root.parts)

    for dirpath, dirnames, filenames in os.walk(root):
        current = Path(dirpath)
        depth = len(current.parts) - root_depth
        dirnames[:] = [
            d for d in dirnames if d.lower() not in IGNORED_DIRS and not d.startswith(".")
        ]
        if depth > max_depth:
            dirnames[:] = []
            continue

        exes = [f for f in filenames if f.lower().endswith(".exe") and not _is_ignored_exe(f)]
        if not exes:
            continue

        # Prefer the largest executable inside a game folder (usually the real game binary)
        scored: list[tuple[int, Path]] = []
        for f in exes:
            p = current / f
            try:
                size = p.stat().st_size
            except OSError:
                size = 0
            # Skip tiny stubs (< 250 KB) unless no larger file exists
            scored.append((size, p))
        scored.sort(key=lambda x: x[0], reverse=True)

        best_size, best_path = scored[0]
        if best_size < 150_000 and len(scored) == 1:
            continue

        # Infer game title from top-level subfolder inside root if available, else exe stem
        rel_parts = current.relative_to(root).parts
        if rel_parts:
            guessed = _clean_title(rel_parts[0])
        else:
            guessed = _clean_title(best_path.stem)

        key = guessed.lower()
        existing = candidates.get(key)
        if not existing or best_size > existing["size_bytes"]:
            candidates[key] = {
                "title": guessed,
                "executable_path": str(best_path),
                "working_dir": str(best_path.parent),
                "size_mb": round(best_size / (1024 * 1024), 1),
                "size_bytes": best_size,
            }

    results = list(candidates.values())
    results.sort(key=lambda x: x["title"].lower())
    return results
