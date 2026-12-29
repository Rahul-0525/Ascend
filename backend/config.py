from pathlib import Path
import os

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("ASCEND_DATA_DIR", str(ROOT_DIR / "data")))
CACHE_DIR = DATA_DIR / "media"
COVERS_DIR = CACHE_DIR / "covers"
HEROES_DIR = CACHE_DIR / "heroes"
LOGOS_DIR = CACHE_DIR / "logos"
SCREENSHOTS_DIR = CACHE_DIR / "screenshots"
AVATARS_DIR = CACHE_DIR / "avatars"
LOCK_BG_DIR = CACHE_DIR / "lock"
AUDIO_DIR = CACHE_DIR / "audio"
DB_PATH = DATA_DIR / "ascend.db"
FRONTEND_DIST = ROOT_DIR / "frontend" / "dist"


def ensure_directories() -> None:
    for d in (
        DATA_DIR,
        CACHE_DIR,
        COVERS_DIR,
        HEROES_DIR,
        LOGOS_DIR,
        SCREENSHOTS_DIR,
        AVATARS_DIR,
        LOCK_BG_DIR,
        AUDIO_DIR,
    ):
        d.mkdir(parents=True, exist_ok=True)
