from __future__ import annotations

import os
import sys
import tempfile
from pathlib import Path

# Use an isolated temporary data directory for tests
_tmp = tempfile.TemporaryDirectory()
os.environ["ASCEND_DATA_DIR"] = _tmp.name

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from fastapi.testclient import TestClient  # noqa: E402
from backend.server import app  # noqa: E402
from backend.scanner import scan_directory  # noqa: E402


client = TestClient(app)


def test_health_and_settings():
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["ok"] is True

    sres = client.get("/api/settings")
    assert sres.status_code == 200
    assert sres.json()["layout_mode"] == "shelf"
    assert sres.json()["card_aspect"] == "portrait"

    ures = client.patch("/api/settings", json={"bg_blur": 14, "user_name": "Rahul", "user_avatar": "/media/avatars/test.webp", "lock_background": "/media/lock/bg.webp"})
    assert ures.status_code == 200
    assert ures.json()["bg_blur"] == 14
    assert ures.json()["user_name"] == "Rahul"
    assert ures.json()["user_avatar"] == "/media/avatars/test.webp"
    assert ures.json()["lock_background"] == "/media/lock/bg.webp"

    sys_res = client.get("/api/system/status")
    assert sys_res.status_code == 200
    assert "wifi" in sys_res.json() and "bluetooth" in sys_res.json() and "controllers" in sys_res.json()


def test_game_crud_reorder_sessions_and_stats():
    # Create installed game & uninstalled completed game
    g1 = client.post(
        "/api/games",
        json={
            "title": "Hollow Knight",
            "is_installed": True,
            "executable_path": "C:\\Games\\HollowKnight\\hollow_knight.exe",
            "status": "Playing",
            "genres": ["Metroidvania", "Indie"],
            "rating": 9.5,
        },
    )
    assert g1.status_code == 200
    game1 = g1.json()

    g2 = client.post(
        "/api/games",
        json={
            "title": "Elden Ring",
            "is_installed": False,
            "status": "Completed",
            "genres": ["Action RPG"],
            "rating": 10,
            "playtime_seconds": 360000,
        },
    )
    assert g2.status_code == 200
    game2 = g2.json()

    # Reorder games (put Elden Ring first)
    r = client.post("/api/games/reorder", json={"ordered_ids": [game2["id"], game1["id"]]})
    assert r.status_code == 200

    listed = client.get("/api/games").json()
    assert [g["id"] for g in listed] == [game2["id"], game1["id"]]

    # Log a manual session on Hollow Knight
    s = client.post(f"/api/games/{game1['id']}/sessions", json={"duration_seconds": 1800})
    assert s.status_code == 200
    assert s.json()["playtime_seconds"] == 1800
    assert s.json()["launch_count"] == 1
    assert s.json()["first_played_at"] is not None

    sessions = client.get(f"/api/games/{game1['id']}/sessions").json()
    assert len(sessions) == 1

    # Stats check
    stats = client.get("/api/stats").json()
    assert stats["total_games"] == 2
    assert stats["installed_count"] == 1
    assert stats["uninstalled_count"] == 1
    assert stats["completed_count"] == 1
    assert stats["total_playtime_seconds"] == 361800

    # Delete session and verify playtime deduction
    del_s = client.delete(f"/api/sessions/{sessions[0]['id']}")
    assert del_s.status_code == 200
    refreshed = client.get(f"/api/games/{game1['id']}").json()
    assert refreshed["playtime_seconds"] == 0

    # Cleanup games
    assert client.delete(f"/api/games/{game1['id']}").status_code == 200
    assert client.delete(f"/api/games/{game2['id']}").status_code == 200


def test_scanner_filters_installers_and_finds_game_exes():
    with tempfile.TemporaryDirectory() as game_root:
        root = Path(game_root)
        celeste_dir = root / "Celeste"
        celeste_dir.mkdir()
        # Fake real binary > 150 KB and a bogus uninstaller
        (celeste_dir / "Celeste.exe").write_bytes(b"0" * 220_000)
        (celeste_dir / "unins000.exe").write_bytes(b"0" * 300_000)

        found = scan_directory(str(root))
        assert len(found) == 1
        assert found[0]["title"] == "Celeste"
        assert found[0]["executable_path"].endswith("Celeste.exe")
