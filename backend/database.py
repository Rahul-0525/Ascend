from __future__ import annotations

import json
import sqlite3
import time
from contextlib import contextmanager
from typing import Any, Iterator

from .config import DB_PATH, ensure_directories

DEFAULT_SETTINGS: dict[str, Any] = {
    "layout_mode": "shelf",  # shelf | grid | list
    "sort_by": "custom",  # custom | last_played | playtime | title | rating | release_year | added
    "sort_dir": "asc",
    "filter_status": "all",  # all | installed | playing | completed | backlog | uninstalled
    "show_boot_screen": True,
    "show_lock_screen": True,
    "sound_enabled": True,
    "sound_volume": 0.45,
    "bgm_enabled": True,
    "bgm_volume": 0.35,
    "game_ambient_master_volume": 1.0,
    "bgm_source": "/audio/ambient.mp3",
    "bgm_trim_start": 0.0,
    "bgm_trim_end": 0.0,
    "unlock_sound_source": "/audio/unlock.mp3",
    "unlock_sound_trim_start": 0.0,
    "unlock_sound_trim_end": 0.0,
    "boot_sound_source": "/audio/boot.mp3",
    "boot_sound_trim_start": 0.0,
    "boot_sound_trim_end": 0.0,
    "nav_sound_source": "",
    "nav_sound_trim_start": 0.0,
    "nav_sound_trim_end": 0.0,
    "boot_sound_enabled": True,
    "boot_sound_volume": 0.55,
    "unlock_sound_enabled": True,
    "unlock_sound_volume": 0.55,
    "nav_sound_enabled": True,
    "nav_sound_volume": 0.55,
    "rumble_enabled": True,
    "accent_mode": "dynamic",  # dynamic | custom
    "custom_accent": "#ffffff",
    "bg_blur": 0,
    "bg_dim": 0.24,
    "bg_vignette": 0.68,
    "space_bg_blur": 22,
    "card_radius": 4,
    "card_scale": 1.0,
    "animation_speed": "smooth",  # snappy | smooth | weighted
    "show_uninstalled_dim": True,
    "minimize_on_launch": True,
    "user_name": "Player One",
    "user_avatar": "",
    "profile_canon_ids": [],
    "lock_background": "",
    "lock_bg_blur": 16,
    "lock_bg_dim": 0.42,
    "lock_bg_vignette": 0.72,
    "lock_message": "Press A or Enter to Ascend",
    "lock_show_whisper": True,
    "lock_clock_style": "classic",
    "lock_clock_position": "center",
    "lock_clock_color": "#ffffff",
    "lock_date_position": "below",
    "lock_clock_weight": 700,
    "lock_clock_scale": 1.0,
    "lock_date_scale": 1.0,
    "fullscreen_game_world": True,
    "per_game_audio_enabled": True,
    "per_game_audio_fade_ms": 700,
    "show_chronicle_tab": True,
    "show_profile_tab": True,
    "analytics_habits_enabled": True,
    "card_aspect": "portrait",  # portrait | square
    "shelf_position": "bottom",  # bottom | top
    "title_font_size": 22,
    "igdb_client_id": "",
    "igdb_client_secret": "",
    "steamgriddb_api_key": "",
    "rawg_api_key": "",
    "scan_directories": [],
}


@contextmanager
def get_conn() -> Iterator[sqlite3.Connection]:
    ensure_directories()
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False, timeout=15.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    with get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS games (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                sort_title TEXT NOT NULL DEFAULT '',
                custom_order INTEGER NOT NULL DEFAULT 0,
                is_installed INTEGER NOT NULL DEFAULT 0,
                executable_path TEXT NOT NULL DEFAULT '',
                launch_args TEXT NOT NULL DEFAULT '',
                working_dir TEXT NOT NULL DEFAULT '',
                process_name TEXT NOT NULL DEFAULT '',
                platform TEXT NOT NULL DEFAULT 'PC',
                status TEXT NOT NULL DEFAULT 'Backlog',
                rating REAL,
                igdb_id INTEGER,
                igdb_rating REAL,
                release_year INTEGER,
                release_date TEXT NOT NULL DEFAULT '',
                developer TEXT NOT NULL DEFAULT '',
                publisher TEXT NOT NULL DEFAULT '',
                genres TEXT NOT NULL DEFAULT '[]',
                themes TEXT NOT NULL DEFAULT '[]',
                tags TEXT NOT NULL DEFAULT '[]',
                summary TEXT NOT NULL DEFAULT '',
                notes TEXT NOT NULL DEFAULT '',
                cover_path TEXT NOT NULL DEFAULT '',
                hero_path TEXT NOT NULL DEFAULT '',
                logo_path TEXT NOT NULL DEFAULT '',
                screenshots TEXT NOT NULL DEFAULT '[]',
                accent_color TEXT NOT NULL DEFAULT '#7c5cff',
                playtime_seconds INTEGER NOT NULL DEFAULT 0,
                launch_count INTEGER NOT NULL DEFAULT 0,
                first_played_at INTEGER,
                last_played_at INTEGER,
                completed_at INTEGER,
                status_changed_at INTEGER,
                favorite INTEGER NOT NULL DEFAULT 0,
                hidden INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sessions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                game_id INTEGER NOT NULL,
                started_at INTEGER NOT NULL,
                ended_at INTEGER NOT NULL,
                duration_seconds INTEGER NOT NULL,
                source TEXT NOT NULL DEFAULT 'auto',
                FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_games_order ON games(custom_order);
            CREATE INDEX IF NOT EXISTS idx_sessions_game ON sessions(game_id);
            CREATE INDEX IF NOT EXISTS idx_sessions_started ON sessions(started_at);
            """
        )

        # Ensure default settings exist
        for k, v in DEFAULT_SETTINGS.items():
            conn.execute(
                "INSERT OR IGNORE INTO settings(key, value) VALUES (?, ?)",
                (k, json.dumps(v)),
            )

        # Safe column migrations for existing databases
        cols = {row["name"] for row in conn.execute("PRAGMA table_info(games)").fetchall()}
        if "status_changed_at" not in cols:
            conn.execute("ALTER TABLE games ADD COLUMN status_changed_at INTEGER")
            conn.execute("UPDATE games SET status_changed_at = COALESCE(updated_at, created_at)")
        if "ambient_audio_path" not in cols:
            conn.execute("ALTER TABLE games ADD COLUMN ambient_audio_path TEXT NOT NULL DEFAULT ''")
        if "ambient_audio_volume" not in cols:
            conn.execute("ALTER TABLE games ADD COLUMN ambient_audio_volume REAL NOT NULL DEFAULT 0.65")
        if "completed_era" not in cols:
            conn.execute("ALTER TABLE games ADD COLUMN completed_era TEXT NOT NULL DEFAULT ''")
        if "expected_hours" not in cols:
            conn.execute("ALTER TABLE games ADD COLUMN expected_hours REAL")
        if "track_executable_path" not in cols:
            conn.execute("ALTER TABLE games ADD COLUMN track_executable_path TEXT NOT NULL DEFAULT ''")
        if "loading_path" not in cols:
            conn.execute("ALTER TABLE games ADD COLUMN loading_path TEXT NOT NULL DEFAULT ''")

        sess_cols = {row["name"] for row in conn.execute("PRAGMA table_info(sessions)").fetchall()}
        if "note" not in sess_cols:
            conn.execute("ALTER TABLE sessions ADD COLUMN note TEXT NOT NULL DEFAULT ''")
        if "highlight" not in sess_cols:
            conn.execute("ALTER TABLE sessions ADD COLUMN highlight INTEGER NOT NULL DEFAULT 0")


def _row_to_game(row: sqlite3.Row) -> dict[str, Any]:
    d = dict(row)
    for json_field in ("genres", "themes", "tags", "screenshots"):
        try:
            d[json_field] = json.loads(d.get(json_field) or "[]")
        except Exception:
            d[json_field] = []
    d["is_installed"] = bool(d.get("is_installed"))
    d["favorite"] = bool(d.get("favorite"))
    d["hidden"] = bool(d.get("hidden"))
    return d


def list_games(include_hidden: bool = False) -> list[dict[str, Any]]:
    with get_conn() as conn:
        sql = "SELECT * FROM games"
        if not include_hidden:
            sql += " WHERE hidden = 0"
        sql += " ORDER BY custom_order ASC, id ASC"
        rows = conn.execute(sql).fetchall()
        return [_row_to_game(r) for r in rows]


def get_game(game_id: int) -> dict[str, Any] | None:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM games WHERE id = ?", (game_id,)).fetchone()
        return _row_to_game(row) if row else None


def create_game(data: dict[str, Any]) -> dict[str, Any]:
    now = int(time.time())
    with get_conn() as conn:
        max_order_row = conn.execute("SELECT COALESCE(MAX(custom_order), -1) AS m FROM games").fetchone()
        next_order = (max_order_row["m"] if max_order_row else -1) + 1

        title = (data.get("title") or "Untitled Game").strip()
        exe = (data.get("executable_path") or "").strip()
        is_installed = int(bool(data.get("is_installed", bool(exe))))
        playtime = int(data.get("playtime_seconds") or 0)
        first_played = data.get("first_played_at")
        last_played = data.get("last_played_at")
        status = data.get("status") or ("Playing" if is_installed else "Completed")
        completed_at = data.get("completed_at")
        if completed_at is None and status in ("Completed", "100%"):
            completed_at = now

        cur = conn.execute(
            """
            INSERT INTO games (
                title, sort_title, custom_order, is_installed, executable_path, launch_args,
                working_dir, process_name, platform, status, rating, igdb_id, igdb_rating,
                release_year, release_date, developer, publisher, genres, themes, tags,
                summary, notes, cover_path, hero_path, logo_path, screenshots, accent_color,
                playtime_seconds, launch_count, first_played_at, last_played_at, completed_at,
                status_changed_at, favorite, hidden, created_at, updated_at
            ) VALUES (
                ?, ?, ?, ?, ?, ?,
                ?, ?, ?, ?, ?, ?, ?,
                ?, ?, ?, ?, ?, ?, ?,
                ?, ?, ?, ?, ?, ?, ?,
                ?, ?, ?, ?, ?,
                ?, ?, ?, ?, ?
            )
            """,
            (
                title,
                (data.get("sort_title") or title).strip().lower(),
                data.get("custom_order", next_order),
                is_installed,
                exe,
                (data.get("launch_args") or "").strip(),
                (data.get("working_dir") or "").strip(),
                (data.get("process_name") or "").strip(),
                (data.get("platform") or "PC").strip(),
                status,
                data.get("rating"),
                data.get("igdb_id"),
                data.get("igdb_rating"),
                data.get("release_year"),
                data.get("release_date") or "",
                data.get("developer") or "",
                data.get("publisher") or "",
                json.dumps(data.get("genres") or []),
                json.dumps(data.get("themes") or []),
                json.dumps(data.get("tags") or []),
                data.get("summary") or "",
                data.get("notes") or "",
                data.get("cover_path") or "",
                data.get("hero_path") or "",
                data.get("logo_path") or "",
                json.dumps(data.get("screenshots") or []),
                data.get("accent_color") or "#7c5cff",
                playtime,
                int(data.get("launch_count") or 0),
                first_played,
                last_played,
                completed_at,
                now,
                int(bool(data.get("favorite", False))),
                int(bool(data.get("hidden", False))),
                now,
                now,
            ),
        )
        new_id = cur.lastrowid
        track_exe = (data.get("track_executable_path") or "").strip()
        if track_exe:
            conn.execute("UPDATE games SET track_executable_path = ? WHERE id = ?", (track_exe, new_id))
        loading_path = (data.get("loading_path") or "").strip()
        if loading_path:
            conn.execute("UPDATE games SET loading_path = ? WHERE id = ?", (loading_path, new_id))
        row = conn.execute("SELECT * FROM games WHERE id = ?", (new_id,)).fetchone()
        return _row_to_game(row)


def update_game(game_id: int, data: dict[str, Any]) -> dict[str, Any] | None:
    allowed = {
        "title",
        "sort_title",
        "custom_order",
        "is_installed",
        "executable_path",
        "track_executable_path",
        "launch_args",
        "working_dir",
        "process_name",
        "platform",
        "status",
        "rating",
        "igdb_id",
        "igdb_rating",
        "release_year",
        "release_date",
        "developer",
        "publisher",
        "genres",
        "themes",
        "tags",
        "summary",
        "notes",
        "cover_path",
        "hero_path",
        "loading_path",
        "logo_path",
        "screenshots",
        "accent_color",
        "playtime_seconds",
        "launch_count",
        "first_played_at",
        "last_played_at",
        "completed_at",
        "status_changed_at",
        "ambient_audio_path",
        "ambient_audio_volume",
        "completed_era",
        "expected_hours",
        "favorite",
        "hidden",
    }
    now = int(time.time())
    existing = get_game(game_id)
    if not existing:
        return None

    updates: list[str] = []
    values: list[Any] = []

    if "status" in data and data["status"] != existing.get("status"):
        new_status = str(data["status"])
        if "status_changed_at" not in data:
            updates.append("status_changed_at = ?")
            values.append(now)
        if new_status in ("Completed", "100%"):
            if "completed_at" not in data:
                updates.append("completed_at = ?")
                values.append(now)
        elif "completed_at" not in data and existing.get("completed_at") is not None:
            updates.append("completed_at = ?")
            values.append(None)

    for k, v in data.items():
        if k not in allowed:
            continue
        if k in ("genres", "themes", "tags", "screenshots"):
            v = json.dumps(v if isinstance(v, list) else [])
        elif k in ("is_installed", "favorite", "hidden"):
            v = int(bool(v))
        updates.append(f"{k} = ?")
        values.append(v)

    if "title" in data and "sort_title" not in data:
        updates.append("sort_title = ?")
        values.append(str(data["title"]).strip().lower())

    if not updates:
        return existing

    updates.append("updated_at = ?")
    values.append(now)
    values.append(game_id)

    with get_conn() as conn:
        conn.execute(f"UPDATE games SET {', '.join(updates)} WHERE id = ?", values)
        row = conn.execute("SELECT * FROM games WHERE id = ?", (game_id,)).fetchone()
        return _row_to_game(row) if row else None


def delete_game(game_id: int) -> bool:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM games WHERE id = ?", (game_id,))
        return cur.rowcount > 0


def reorder_games(ordered_ids: list[int]) -> None:
    now = int(time.time())
    with get_conn() as conn:
        for idx, gid in enumerate(ordered_ids):
            conn.execute(
                "UPDATE games SET custom_order = ?, updated_at = ? WHERE id = ?",
                (idx, now, gid),
            )


def record_session(
    game_id: int,
    started_at: int,
    ended_at: int,
    duration_seconds: int,
    source: str = "auto",
) -> dict[str, Any] | None:
    duration_seconds = max(1, int(duration_seconds))
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO sessions (game_id, started_at, ended_at, duration_seconds, source)
            VALUES (?, ?, ?, ?, ?)
            """,
            (game_id, started_at, ended_at, duration_seconds, source),
        )
        row = conn.execute("SELECT * FROM games WHERE id = ?", (game_id,)).fetchone()
        if not row:
            return None
        first_played = row["first_played_at"] or started_at
        if started_at < first_played:
            first_played = started_at
        last_played = max(row["last_played_at"] or 0, ended_at)
        new_playtime = int(row["playtime_seconds"] or 0) + duration_seconds
        new_launches = int(row["launch_count"] or 0) + 1
        conn.execute(
            """
            UPDATE games
            SET playtime_seconds = ?,
                launch_count = ?,
                first_played_at = ?,
                last_played_at = ?,
                updated_at = ?
            WHERE id = ?
            """,
            (new_playtime, new_launches, first_played, last_played, int(time.time()), game_id),
        )
        updated = conn.execute("SELECT * FROM games WHERE id = ?", (game_id,)).fetchone()
        return _row_to_game(updated)


def get_game_sessions(game_id: int, limit: int = 365) -> list[dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM sessions WHERE game_id = ? ORDER BY started_at DESC LIMIT ?",
            (game_id, limit),
        ).fetchall()
        out: list[dict[str, Any]] = []
        for r in rows:
            d = dict(r)
            d["duration_minutes"] = round((d.get("duration_seconds") or 0) / 60.0, 1)
            d["highlight"] = bool(d.get("highlight"))
            d["note"] = d.get("note") or ""
            out.append(d)
        return out


def update_session(session_id: int, note: str | None = None, highlight: bool | None = None) -> dict[str, Any] | None:
    updates: list[str] = []
    values: list[Any] = []
    if note is not None:
        updates.append("note = ?")
        values.append(note.strip())
    if highlight is not None:
        updates.append("highlight = ?")
        values.append(int(bool(highlight)))
    if not updates:
        return None
    values.append(session_id)
    with get_conn() as conn:
        conn.execute(f"UPDATE sessions SET {', '.join(updates)} WHERE id = ?", values)
        row = conn.execute("SELECT * FROM sessions WHERE id = ?", (session_id,)).fetchone()
        if not row:
            return None
        d = dict(row)
        d["duration_minutes"] = round((d.get("duration_seconds") or 0) / 60.0, 1)
        d["highlight"] = bool(d.get("highlight"))
        d["note"] = d.get("note") or ""
        return d


def delete_session(session_id: int) -> bool:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM sessions WHERE id = ?", (session_id,)).fetchone()
        if not row:
            return False
        game_id = row["game_id"]
        duration = int(row["duration_seconds"])
        conn.execute("DELETE FROM sessions WHERE id = ?", (session_id,))
        conn.execute(
            """
            UPDATE games
            SET playtime_seconds = MAX(0, playtime_seconds - ?),
                updated_at = ?
            WHERE id = ?
            """,
            (duration, int(time.time()), game_id),
        )
        return True


def get_settings() -> dict[str, Any]:
    with get_conn() as conn:
        rows = conn.execute("SELECT key, value FROM settings").fetchall()
        result = dict(DEFAULT_SETTINGS)
        for r in rows:
            try:
                result[r["key"]] = json.loads(r["value"])
            except Exception:
                result[r["key"]] = r["value"]
        return result


def update_settings(patch: dict[str, Any]) -> dict[str, Any]:
    with get_conn() as conn:
        for k, v in patch.items():
            conn.execute(
                "INSERT INTO settings(key, value) VALUES (?, ?) "
                "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (k, json.dumps(v)),
            )
    return get_settings()


def get_stats_summary() -> dict[str, Any]:
    with get_conn() as conn:
        games = [_row_to_game(r) for r in conn.execute("SELECT * FROM games WHERE hidden = 0").fetchall()]
        sessions = [
            dict(r)
            for r in conn.execute(
                """
                SELECT s.*, g.title AS game_title, g.cover_path
                FROM sessions s
                JOIN games g ON g.id = s.game_id
                ORDER BY s.started_at DESC
                LIMIT 200
                """
            ).fetchall()
        ]
        all_sessions = [
            dict(r)
            for r in conn.execute("SELECT started_at, duration_seconds FROM sessions").fetchall()
        ]

    total_games = len(games)
    installed_count = sum(1 for g in games if g["is_installed"])
    total_playtime_seconds = sum(int(g["playtime_seconds"] or 0) for g in games)
    total_launches = sum(int(g["launch_count"] or 0) for g in games)
    rated = [g["rating"] for g in games if g["rating"] is not None]
    avg_rating = round(sum(rated) / len(rated), 2) if rated else None

    status_counts: dict[str, int] = {}
    genre_hours: dict[str, float] = {}
    platform_counts: dict[str, int] = {}

    for g in games:
        st = g.get("status") or "Backlog"
        status_counts[st] = status_counts.get(st, 0) + 1
        plat = g.get("platform") or "PC"
        platform_counts[plat] = platform_counts.get(plat, 0) + 1
        hrs = (g.get("playtime_seconds") or 0) / 3600.0
        for genre in g.get("genres") or []:
            genre_hours[genre] = round(genre_hours.get(genre, 0.0) + hrs, 2)

    top_played = sorted(games, key=lambda x: x.get("playtime_seconds") or 0, reverse=True)[:8]
    recent_played = sorted(
        [g for g in games if g.get("last_played_at")],
        key=lambda x: x.get("last_played_at") or 0,
        reverse=True,
    )[:8]

    # Daily heatmap and session lookup for last 145 days (~20 weeks)
    cutoff = int(time.time()) - 145 * 86400
    with get_conn() as conn:
        calendar_sessions = [
            dict(r)
            for r in conn.execute(
                """
                SELECT s.*, g.title AS game_title, g.cover_path
                FROM sessions s
                JOIN games g ON g.id = s.game_id
                WHERE s.started_at >= ?
                ORDER BY s.started_at DESC
                """,
                (cutoff,),
            ).fetchall()
        ]

    daily_seconds: dict[str, int] = {}
    hourly_seconds = [0] * 24
    session_depth = {
        "quick": 0,
        "standard": 0,
        "deep": 0,
        "avg_seconds": 0,
        "total_sessions": len(all_sessions),
    }
    total_session_sec = 0
    for s in all_sessions:
        start_ts = int(s["started_at"] or 0)
        dur = max(0, int(s["duration_seconds"] or 0))
        day = time.strftime("%Y-%m-%d", time.localtime(start_ts))
        daily_seconds[day] = daily_seconds.get(day, 0) + dur
        total_session_sec += dur

        if dur < 1800:
            session_depth["quick"] += 1
        elif dur < 7200:
            session_depth["standard"] += 1
        else:
            session_depth["deep"] += 1

        if start_ts > 0 and dur > 0:
            rem = min(dur, 86400)
            cursor_ts = start_ts
            while rem > 0:
                lt = time.localtime(cursor_ts)
                sec_left_in_hour = 3600 - (lt.tm_min * 60 + lt.tm_sec)
                chunk = min(rem, max(1, sec_left_in_hour))
                hourly_seconds[lt.tm_hour] += chunk
                rem -= chunk
                cursor_ts += chunk

    if all_sessions:
        session_depth["avg_seconds"] = round(total_session_sec / len(all_sessions))

    return {
        "total_games": total_games,
        "installed_count": installed_count,
        "uninstalled_count": total_games - installed_count,
        "completed_count": status_counts.get("Completed", 0) + status_counts.get("100%", 0),
        "total_playtime_seconds": total_playtime_seconds,
        "total_launches": total_launches,
        "avg_rating": avg_rating,
        "status_counts": status_counts,
        "genre_hours": dict(sorted(genre_hours.items(), key=lambda x: x[1], reverse=True)[:10]),
        "platform_counts": platform_counts,
        "top_played": top_played,
        "recent_played": recent_played,
        "recent_sessions": sessions[:30],
        "calendar_sessions": calendar_sessions,
        "daily_seconds": daily_seconds,
        "hourly_seconds": hourly_seconds,
        "session_depth": session_depth,
    }
