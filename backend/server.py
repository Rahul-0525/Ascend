from __future__ import annotations

import asyncio
import hashlib
import shutil
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

from fastapi import FastAPI, File, Form, HTTPException, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
import httpx
from pydantic import BaseModel, Field

from .config import AUDIO_DIR, CACHE_DIR, FRONTEND_DIST, ensure_directories
from .xinput import get_connected_controller_count, trigger_xinput_rumble, xinput_poller
from .database import (
    create_game,
    delete_game,
    delete_session,
    get_game,
    get_game_sessions,
    get_settings,
    get_stats_summary,
    init_db,
    list_games,
    record_session,
    reorder_games,
    update_game,
    update_session,
    update_settings,
)
from .images import download_and_cache_image, save_uploaded_bytes, search_images
from .launcher import launcher
from .metadata import fetch_steam_app_details, search_metadata
from .scanner import scan_directory

ensure_directories()
init_db()

app = FastAPI(title="Ascend Game Launcher API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/media", StaticFiles(directory=str(CACHE_DIR)), name="media")

# Window controller injected by run.py when running inside pywebview
_window_controller: Any = None
_ws_clients: set[WebSocket] = set()
_event_loop: asyncio.AbstractEventLoop | None = None


def _dispatch_ws_json(payload: dict[str, Any]) -> None:
    loop = _event_loop
    if loop is None or loop.is_closed() or not _ws_clients:
        return

    async def _send_all() -> None:
        dead: list[WebSocket] = []
        for ws in list(_ws_clients):
            try:
                await ws.send_json(payload)
            except Exception:
                dead.append(ws)
        for ws in dead:
            _ws_clients.discard(ws)

    asyncio.run_coroutine_threadsafe(_send_all(), loop)


xinput_poller.start(
    on_action=lambda act: _dispatch_ws_json({"type": "gamepad_action", "action": act}),
    on_scroll=lambda dx, dy: _dispatch_ws_json({"type": "gamepad_scroll", "dx": dx, "dy": dy}),
)


def set_window_controller(ctrl: Any) -> None:
    global _window_controller
    _window_controller = ctrl
    launcher.set_window_controller(ctrl)


async def _broadcast_launcher_status(status: dict[str, Any]) -> None:
    xinput_poller.set_paused(bool(status.get("running")))
    dead: list[WebSocket] = []
    for ws in list(_ws_clients):
        try:
            await ws.send_json({"type": "launcher_status", "data": status})
        except Exception:
            dead.append(ws)
    for ws in dead:
        _ws_clients.discard(ws)


class ReorderRequest(BaseModel):
    ordered_ids: list[int]


class SessionCreateRequest(BaseModel):
    duration_seconds: int = Field(..., ge=1)
    started_at: int | None = None
    source: str = "manual"


class ImageDownloadRequest(BaseModel):
    url: str
    kind: str = "cover"
    game_id: int | None = None


class ScanRequest(BaseModel):
    directory: str
    max_depth: int = 3


class ImportMetadataRequest(BaseModel):
    game_id: int
    title: str | None = None
    summary: str | None = None
    release_year: int | None = None
    release_date: str | None = None
    igdb_id: int | None = None
    igdb_rating: float | None = None
    developer: str | None = None
    publisher: str | None = None
    genres: list[str] | None = None
    themes: list[str] | None = None
    cover_url: str | None = None
    hero_url: str | None = None
    logo_url: str | None = None
    screenshots: list[str] | None = None


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {"ok": True, "launcher": launcher.status()}


@app.get("/api/games")
def api_list_games(include_hidden: bool = False) -> list[dict[str, Any]]:
    return list_games(include_hidden=include_hidden)


@app.get("/api/games/{game_id}")
def api_get_game(game_id: int) -> dict[str, Any]:
    g = get_game(game_id)
    if not g:
        raise HTTPException(status_code=404, detail="Game not found")
    return g


@app.post("/api/games")
def api_create_game(payload: dict[str, Any]) -> dict[str, Any]:
    return create_game(payload)


@app.patch("/api/games/{game_id}")
def api_update_game(game_id: int, payload: dict[str, Any]) -> dict[str, Any]:
    g = update_game(game_id, payload)
    if not g:
        raise HTTPException(status_code=404, detail="Game not found")
    return g


@app.delete("/api/games/{game_id}")
def api_delete_game(game_id: int) -> dict[str, bool]:
    ok = delete_game(game_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Game not found")
    return {"deleted": True}


@app.post("/api/games/reorder")
def api_reorder_games(req: ReorderRequest) -> dict[str, bool]:
    reorder_games(req.ordered_ids)
    return {"ok": True}


@app.post("/api/games/{game_id}/launch")
def api_launch_game(game_id: int) -> dict[str, Any]:
    try:
        return launcher.launch(game_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/launcher/status")
def api_launcher_status() -> dict[str, Any]:
    return launcher.status()


@app.post("/api/launcher/stop")
def api_stop_tracking() -> dict[str, Any]:
    return launcher.stop_tracking()


@app.post("/api/launcher/dismiss")
def api_dismiss_launch_status() -> dict[str, Any]:
    return launcher.dismiss_status()


@app.get("/api/games/{game_id}/sessions")
def api_game_sessions(game_id: int) -> list[dict[str, Any]]:
    return get_game_sessions(game_id)


@app.post("/api/games/{game_id}/sessions")
def api_add_session(game_id: int, req: SessionCreateRequest) -> dict[str, Any]:
    now = int(time.time())
    started = req.started_at or (now - req.duration_seconds)
    ended = started + req.duration_seconds
    g = record_session(game_id, started, ended, req.duration_seconds, source=req.source)
    if not g:
        raise HTTPException(status_code=404, detail="Game not found")
    return g


@app.delete("/api/sessions/{session_id}")
def api_delete_session(session_id: int) -> dict[str, bool]:
    if not delete_session(session_id):
        raise HTTPException(status_code=404, detail="Session not found")
    return {"deleted": True}


@app.patch("/api/sessions/{session_id}")
def api_update_session(session_id: int, payload: dict[str, Any]) -> dict[str, Any]:
    updated = update_session(
        session_id,
        note=payload.get("note"),
        highlight=payload.get("highlight"),
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Session not found")
    return updated


@app.get("/api/settings")
def api_get_settings() -> dict[str, Any]:
    return get_settings()


@app.patch("/api/settings")
def api_update_settings(patch: dict[str, Any]) -> dict[str, Any]:
    return update_settings(patch)


@app.get("/api/stats")
def api_stats() -> dict[str, Any]:
    return get_stats_summary()


@app.get("/api/metadata/search")
async def api_search_metadata(q: str, source: str = "auto") -> dict[str, Any]:
    if not q.strip():
        return {"has_igdb": False, "igdb_error": "", "results": []}
    return await search_metadata(q.strip(), prefer_source=source)


@app.get("/api/metadata/steam/{appid}")
async def api_steam_details(appid: int) -> dict[str, Any]:
    details = await fetch_steam_app_details(appid)
    if not details:
        raise HTTPException(status_code=404, detail="Steam app details unavailable")
    return details


@app.post("/api/metadata/import")
async def api_import_metadata(req: ImportMetadataRequest) -> dict[str, Any]:
    game = get_game(req.game_id)
    if not game:
        raise HTTPException(status_code=404, detail="Game not found")

    patch: dict[str, Any] = {}
    for field in (
        "title",
        "summary",
        "release_year",
        "release_date",
        "igdb_id",
        "igdb_rating",
        "developer",
        "publisher",
        "genres",
        "themes",
    ):
        val = getattr(req, field)
        if val is not None and val != "" and val != []:
            patch[field] = val

    if req.cover_url:
        try:
            cover_path, accent = await download_and_cache_image(req.cover_url, "cover", req.game_id)
            patch["cover_path"] = cover_path
            patch["accent_color"] = accent
        except Exception:
            pass

    if req.hero_url:
        try:
            hero_path, accent = await download_and_cache_image(req.hero_url, "hero", req.game_id)
            patch["hero_path"] = hero_path
            if "accent_color" not in patch:
                patch["accent_color"] = accent
        except Exception:
            pass

    if req.logo_url:
        try:
            logo_path, _ = await download_and_cache_image(req.logo_url, "logo", req.game_id)
            patch["logo_path"] = logo_path
        except Exception:
            pass

    if req.screenshots:
        cached_shots: list[str] = []
        for s_url in req.screenshots[:6]:
            try:
                sp, _ = await download_and_cache_image(s_url, "screenshot", req.game_id)
                cached_shots.append(sp)
            except Exception:
                continue
        if cached_shots:
            patch["screenshots"] = cached_shots

    updated = update_game(req.game_id, patch)
    if not updated:
        raise HTTPException(status_code=404, detail="Game not found")
    return updated


@app.get("/api/images/search")
async def api_search_images(
    q: str,
    kind: str = "cover",
    page: int = 1,
    aspect: str = "portrait",
    source: str = "all",
    min_width: int = 0,
    min_height: int = 0,
    safesearch: str = "default",
    transparent: bool = False,
) -> dict[str, Any]:
    if not q.strip():
        return {"query": q, "kind": kind, "page": page, "has_more": False, "results": []}
    return await search_images(
        q.strip(),
        kind=kind,
        page=max(1, page),
        aspect=aspect,
        source=source,
        min_width=max(0, min_width),
        min_height=max(0, min_height),
        safesearch=safesearch,
        transparent=transparent,
    )


@app.get("/api/images/proxy")
async def api_proxy_image(url: str) -> Response:
    """Server-side image relay so external CDNs that block localhost Referer load cleanly."""
    if not url.startswith(("http://", "https://")):
        raise HTTPException(status_code=400, detail="Invalid URL")
    from .images import _normalize_cdn_url

    url = _normalize_cdn_url(url)
    headers = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AscendLauncher/1.0"}
    try:
        async with httpx.AsyncClient(timeout=12.0, follow_redirects=True, headers=headers) as client:
            resp = await client.get(url)
            resp.raise_for_status()
            ctype = resp.headers.get("content-type", "image/jpeg")
            return Response(
                content=resp.content,
                media_type=ctype,
                headers={"Cache-Control": "public, max-age=86400"},
            )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Image proxy error: {exc}") from exc


@app.post("/api/images/apply")
async def api_apply_image(req: ImageDownloadRequest) -> dict[str, Any]:
    try:
        rel_path, accent = await download_and_cache_image(req.url, req.kind, req.game_id)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to download image: {exc}") from exc

    if req.kind == "avatar":
        update_settings({"user_avatar": rel_path})
        return {"path": rel_path, "accent_color": accent, "game": None, "settings": get_settings()}
    if req.kind == "lock_bg":
        update_settings({"lock_background": rel_path})
        return {"path": rel_path, "accent_color": accent, "game": None, "settings": get_settings()}

    updated_game = None
    if req.game_id is not None:
        patch: dict[str, Any] = {}
        if req.kind == "cover":
            patch["cover_path"] = rel_path
            patch["accent_color"] = accent
        elif req.kind == "hero":
            patch["hero_path"] = rel_path
            game = get_game(req.game_id)
            if game and not game.get("cover_path"):
                patch["accent_color"] = accent
        elif req.kind == "loading":
            patch["loading_path"] = rel_path
        elif req.kind == "logo":
            patch["logo_path"] = rel_path
        elif req.kind == "screenshot":
            game = get_game(req.game_id)
            shots = list(game.get("screenshots") or []) if game else []
            shots.append(rel_path)
            patch["screenshots"] = shots
        updated_game = update_game(req.game_id, patch)

    return {"path": rel_path, "accent_color": accent, "game": updated_game}


@app.post("/api/images/upload")
async def api_upload_image(
    file: UploadFile = File(...),
    kind: str = Form("cover"),
    game_id: int | None = Form(None),
) -> dict[str, Any]:
    raw = await file.read()
    rel_path, accent = save_uploaded_bytes(raw, kind, game_id)
    if kind == "avatar":
        update_settings({"user_avatar": rel_path})
        return {"path": rel_path, "accent_color": accent, "game": None, "settings": get_settings()}
    if kind == "lock_bg":
        update_settings({"lock_background": rel_path})
        return {"path": rel_path, "accent_color": accent, "game": None, "settings": get_settings()}
    updated_game = None
    if game_id is not None:
        patch: dict[str, Any] = {}
        if kind == "cover":
            patch["cover_path"] = rel_path
            patch["accent_color"] = accent
        elif kind == "hero":
            patch["hero_path"] = rel_path
        elif kind == "loading":
            patch["loading_path"] = rel_path
        elif kind == "logo":
            patch["logo_path"] = rel_path
        elif kind == "screenshot":
            game = get_game(req_gid := game_id)
            shots = list(game.get("screenshots") or []) if game else []
            shots.append(rel_path)
            patch["screenshots"] = shots
        updated_game = update_game(game_id, patch)
    return {"path": rel_path, "accent_color": accent, "game": updated_game}


@app.post("/api/audio/upload")
async def api_upload_audio(file: UploadFile = File(...), target: str = Form("bgm")) -> dict[str, Any]:
    ensure_directories()
    raw = await file.read()
    ext = Path(file.filename or "music.mp3").suffix.lower() or ".mp3"
    if ext not in (".mp3", ".wav", ".ogg", ".flac", ".m4a", ".aac", ".webm"):
        ext = ".mp3"
    digest = hashlib.sha1(raw[:4096] + str(time.time_ns()).encode()).hexdigest()[:12]
    prefix = (
        "unlock"
        if target == "unlock"
        else "boot"
        if target == "boot"
        else "nav"
        if target == "nav"
        else "bgm"
    )
    dest = AUDIO_DIR / f"{prefix}_{digest}{ext}"
    dest.write_bytes(raw)
    rel_path = f"/media/audio/{dest.name}"
    setting_key, trim_prefix = (
        ("unlock_sound_source", "unlock_sound")
        if target == "unlock"
        else ("boot_sound_source", "boot_sound")
        if target == "boot"
        else ("nav_sound_source", "nav_sound")
        if target == "nav"
        else ("bgm_source", "bgm")
    )
    settings = update_settings({
        setting_key: rel_path,
        f"{trim_prefix}_trim_start": 0.0,
        f"{trim_prefix}_trim_end": 0.0,
    })
    return {"path": rel_path, "settings": settings}


@app.post("/api/audio/set-local")
def api_set_local_audio(payload: dict[str, str]) -> dict[str, Any]:
    src_raw = (payload.get("path") or "").strip()
    if not src_raw:
        settings = update_settings({"bgm_source": ""})
        return {"path": "", "settings": settings}
    src = Path(src_raw)
    if not src.exists() or not src.is_file():
        raise HTTPException(status_code=404, detail="Audio file not found")
    ensure_directories()
    ext = src.suffix.lower() or ".mp3"
    digest = hashlib.sha1(str(src).encode() + str(time.time_ns()).encode()).hexdigest()[:12]
    dest = AUDIO_DIR / f"bgm_{digest}{ext}"
    shutil.copy2(src, dest)
    rel_path = f"/media/audio/{dest.name}"
    settings = update_settings({
        "bgm_source": rel_path,
        "bgm_trim_start": 0.0,
        "bgm_trim_end": 0.0,
    })
    return {"path": rel_path, "settings": settings}


@app.post("/api/system/pick-audio")
def api_pick_audio() -> dict[str, str]:
    if _window_controller is None:
        return {"path": ""}
    path = _window_controller.pick_audio()
    return {"path": path or ""}


def _yt_search_audio(query: str, max_results: int = 12) -> list[dict[str, Any]]:
    import yt_dlp

    opts = {
        "format": "bestaudio/best",
        "quiet": True,
        "no_warnings": True,
        "extract_flat": True,
        "noplaylist": True,
        "skip_download": True,
        "extractor_args": {"youtube": {"player_client": ["android", "web"]}},
    }
    with yt_dlp.YoutubeDL(opts) as ydl:
        res = ydl.extract_info(f"ytsearch{max_results}:{query}", download=False)
        entries = (res or {}).get("entries") or []
        out: list[dict[str, Any]] = []
        for e in entries:
            if not e:
                continue
            vid = e.get("id") or ""
            if not vid:
                continue
            title = (e.get("title") or "").strip()
            creator = (e.get("uploader") or e.get("channel") or "YouTube").strip()
            dur = e.get("duration")
            out.append(
                {
                    "id": f"yt-{vid}",
                    "title": title or vid,
                    "creator": creator,
                    "source": "YouTube",
                    "stream_url": f"https://www.youtube.com/watch?v={vid}",
                    "duration_seconds": int(dur) if dur else None,
                }
            )
        return out


def _yt_extract_stream_url(watch_url: str) -> tuple[str, str]:
    import yt_dlp

    opts = {
        "format": "bestaudio/best",
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "skip_download": True,
    }
    with yt_dlp.YoutubeDL(opts) as ydl:
        info = ydl.extract_info(watch_url, download=False)
        if info.get("entries"):
            info = info["entries"][0]
        ext = str(info.get("ext") or "webm")
        mime = "audio/mp4" if ext in ("m4a", "mp4") else "audio/webm" if ext == "webm" else "audio/mpeg"
        return str(info.get("url") or ""), mime


def _yt_download_audio(watch_url: str, game_id: int) -> str:
    import yt_dlp

    ensure_directories()
    tag = hashlib.sha1(f"{watch_url}{time.time_ns()}".encode()).hexdigest()[:10]
    out_tmpl = str(AUDIO_DIR / f"game_{game_id}_{tag}.%(ext)s")
    opts = {
        "format": "bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio/best",
        "outtmpl": out_tmpl,
        "noplaylist": True,
        "quiet": True,
        "no_warnings": True,
    }
    with yt_dlp.YoutubeDL(opts) as ydl:
        info = ydl.extract_info(watch_url, download=True)
        if info.get("entries"):
            info = info["entries"][0]
        rd = (info.get("requested_downloads") or [{}])[0]
        fpath = Path(rd.get("filepath") or ydl.prepare_filename(info))
    return f"/media/audio/{fpath.name}"


@app.get("/api/audio/search")
async def api_search_audio(q: str = "ambient soundtrack") -> dict[str, Any]:
    """Search YouTube (via yt-dlp, like Unison) for relevant game OSTs & ambient themes."""
    query = (q or "").strip() or "ambient soundtrack"
    results: list[dict[str, Any]] = []
    loop = asyncio.get_running_loop()

    try:
        yt_items = await loop.run_in_executor(None, _yt_search_audio, query, 14)
        results.extend(yt_items)
    except Exception:
        pass

    if len(results) < 5:
        headers = {"User-Agent": "AscendLauncher/1.0"}
        async with httpx.AsyncClient(timeout=8.0, follow_redirects=True, headers=headers) as client:
            try:
                ov_resp = await client.get(
                    "https://api.openverse.org/v1/audio/",
                    params={"q": query, "page_size": 8},
                )
                if ov_resp.status_code == 200:
                    for it in (ov_resp.json() or {}).get("results") or []:
                        u = it.get("url")
                        if u:
                            results.append(
                                {
                                    "id": f"ov-{it.get('id')}",
                                    "title": it.get("title") or "Untitled Track",
                                    "creator": it.get("creator") or "Openverse",
                                    "source": "Openverse Audio",
                                    "stream_url": u,
                                    "duration_seconds": round((it.get("duration") or 0) / 1000) if it.get("duration") else None,
                                }
                            )
            except Exception:
                pass

    return {"query": query, "results": results[:18]}


@app.get("/api/audio/preview")
async def api_preview_audio(url: str) -> dict[str, str]:
    clean = (url or "").strip()
    if not clean:
        return {"stream_url": ""}
    if "youtube.com/" in clean or "youtu.be/" in clean:
        try:
            loop = asyncio.get_running_loop()
            direct, _ = await loop.run_in_executor(None, _yt_extract_stream_url, clean)
            if not direct:
                raise HTTPException(status_code=400, detail="No playable stream found")
            return {"stream_url": f"/api/audio/proxy?url={httpx.QueryParams({'url': clean})['url']}"}
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Preview failed: {exc}") from exc
    return {"stream_url": clean}


@app.get("/api/audio/proxy")
async def api_proxy_audio(url: str) -> Response:
    clean = (url or "").strip()
    if not clean:
        raise HTTPException(status_code=400, detail="url required")
    try:
        if "youtube.com/" in clean or "youtu.be/" in clean:
            loop = asyncio.get_running_loop()
            direct, mime = await loop.run_in_executor(None, _yt_extract_stream_url, clean)
        else:
            direct, mime = clean, "audio/mpeg"
        if not direct:
            raise HTTPException(status_code=400, detail="No audio stream")
        async with httpx.AsyncClient(timeout=20.0, follow_redirects=True) as client:
            r = await client.get(direct, headers={"User-Agent": "Mozilla/5.0", "Range": "bytes=0-1572864"})
            if r.status_code not in (200, 206):
                raise HTTPException(status_code=400, detail=f"Upstream HTTP {r.status_code}")
            ct = r.headers.get("content-type") or mime
            return Response(content=r.content, media_type=ct)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Audio proxy failed: {exc}") from exc


@app.post("/api/audio/apply-game")
async def api_apply_game_audio(payload: dict[str, Any]) -> dict[str, Any]:
    game_id = payload.get("game_id")
    url = (payload.get("url") or "").strip()
    if game_id is None:
        raise HTTPException(status_code=400, detail="game_id required")
    if not url:
        g = update_game(int(game_id), {"ambient_audio_path": ""})
        return {"path": "", "game": g}
    if url.startswith("/media/"):
        g = update_game(int(game_id), {"ambient_audio_path": url})
        return {"path": url, "game": g}

    if "youtube.com/" in url or "youtu.be/" in url:
        try:
            loop = asyncio.get_running_loop()
            rel_path = await loop.run_in_executor(None, _yt_download_audio, url, int(game_id))
            g = update_game(int(game_id), {"ambient_audio_path": rel_path})
            return {"path": rel_path, "game": g}
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"YouTube download failed: {exc}") from exc

    ensure_directories()
    headers = {"User-Agent": "AscendLauncher/1.0"}
    async with httpx.AsyncClient(timeout=20.0, follow_redirects=True, headers=headers) as client:
        resp = await client.get(url)
        resp.raise_for_status()
        raw = resp.content
    ext = Path(url.split("?")[0]).suffix.lower()
    if ext not in (".mp3", ".wav", ".ogg", ".flac", ".m4a", ".aac", ".webm"):
        ext = ".mp3"
    digest = hashlib.sha1(raw[:4096] + str(time.time_ns()).encode()).hexdigest()[:12]
    dest = AUDIO_DIR / f"game_{game_id}_{digest}{ext}"
    dest.write_bytes(raw)
    rel_path = f"/media/audio/{dest.name}"
    g = update_game(int(game_id), {"ambient_audio_path": rel_path})
    return {"path": rel_path, "game": g}


@app.post("/api/audio/upload-game")
async def api_upload_game_audio(
    file: UploadFile = File(...),
    game_id: int = Form(...),
) -> dict[str, Any]:
    ensure_directories()
    raw = await file.read()
    ext = Path(file.filename or "theme.mp3").suffix.lower() or ".mp3"
    if ext not in (".mp3", ".wav", ".ogg", ".flac", ".m4a", ".aac", ".webm"):
        ext = ".mp3"
    digest = hashlib.sha1(raw[:4096] + str(time.time_ns()).encode()).hexdigest()[:12]
    dest = AUDIO_DIR / f"game_{game_id}_{digest}{ext}"
    dest.write_bytes(raw)
    rel_path = f"/media/audio/{dest.name}"
    g = update_game(game_id, {"ambient_audio_path": rel_path})
    return {"path": rel_path, "game": g}


@app.post("/api/scan")
def api_scan_folder(req: ScanRequest) -> dict[str, Any]:
    try:
        found = scan_directory(req.directory, max_depth=req.max_depth)
        existing_exes = {
            (g.get("executable_path") or "").strip().lower()
            for g in list_games(include_hidden=True)
            if g.get("executable_path")
        }
        for item in found:
            item["already_added"] = item["executable_path"].strip().lower() in existing_exes
        return {"directory": req.directory, "games": found}
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/api/system/pick-exe")
def api_pick_exe() -> dict[str, str]:
    if _window_controller is None:
        return {"path": ""}
    path = _window_controller.pick_executable()
    return {"path": path or ""}


@app.post("/api/system/pick-folder")
def api_pick_folder() -> dict[str, str]:
    if _window_controller is None:
        return {"path": ""}
    path = _window_controller.pick_folder()
    return {"path": path or ""}


@app.post("/api/system/pick-image")
def api_pick_image() -> dict[str, str]:
    if _window_controller is None:
        return {"path": ""}
    path = _window_controller.pick_image()
    return {"path": path or ""}


@app.post("/api/system/toggle-fullscreen")
def api_toggle_fullscreen() -> dict[str, Any]:
    if _window_controller is None:
        return {"fullscreen": False}
    return {"fullscreen": _window_controller.toggle_fullscreen()}


_sys_status_cache: dict[str, Any] = {"ts": 0.0, "wifi": True, "bluetooth": False}


@app.get("/api/system/status")
def api_system_status() -> dict[str, Any]:
    now = time.time()
    controllers = get_connected_controller_count()
    if now - _sys_status_cache["ts"] < 60.0:
        return {
            "wifi": _sys_status_cache["wifi"],
            "bluetooth": _sys_status_cache["bluetooth"],
            "controllers": controllers,
        }

    wifi_connected = False
    bt_enabled = False
    try:
        import psutil

        stats = psutil.net_if_stats()
        wifi_connected = any(
            st.isup and not name.lower().startswith("loopback") and "pseudo" not in name.lower()
            for name, st in stats.items()
        )
        bt_enabled = any("bluetooth" in name.lower() and st.isup for name, st in stats.items())
    except Exception:
        wifi_connected = False

    if not bt_enabled and sys.platform == "win32":
        try:
            import winreg

            with winreg.OpenKey(
                winreg.HKEY_LOCAL_MACHINE,
                r"SYSTEM\CurrentControlSet\Services\BTHPORT\Parameters\Devices",
            ) as key:
                bt_enabled = winreg.QueryInfoKey(key)[0] > 0
        except Exception:
            bt_enabled = False

    _sys_status_cache.update({"ts": now, "wifi": wifi_connected, "bluetooth": bt_enabled})
    return {"wifi": wifi_connected, "bluetooth": bt_enabled, "controllers": controllers}


@app.post("/api/system/window-action")
def api_window_action(payload: dict[str, str]) -> dict[str, bool]:
    action = payload.get("action", "")
    if _window_controller is None:
        return {"ok": False}
    if action == "minimize":
        _window_controller.minimize()
    elif action == "close":
        _window_controller.close()
    elif action == "fullscreen":
        _window_controller.toggle_fullscreen()
    return {"ok": True}


@app.post("/api/system/rumble")
def api_system_rumble(payload: dict[str, Any] | None = None) -> dict[str, bool]:
    body = payload or {}
    trigger_xinput_rumble(
        strong=float(body.get("strong", 0.25)),
        weak=float(body.get("weak", 0.14)),
        duration_ms=int(body.get("duration", 110)),
    )
    return {"ok": True}


@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket) -> None:
    global _event_loop
    _event_loop = asyncio.get_running_loop()
    await ws.accept()
    _ws_clients.add(ws)
    try:
        await ws.send_json({"type": "launcher_status", "data": launcher.status()})
        while True:
            await asyncio.sleep(2.0)
            await ws.send_json({"type": "launcher_status", "data": launcher.status()})
    except WebSocketDisconnect:
        _ws_clients.discard(ws)
    except Exception:
        _ws_clients.discard(ws)


# Serve built React frontend in production mode
if FRONTEND_DIST.exists():
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str) -> Any:
        candidate = FRONTEND_DIST / full_path
        if full_path and candidate.exists() and candidate.is_file():
            return FileResponse(str(candidate))
        return FileResponse(str(FRONTEND_DIST / "index.html"))
