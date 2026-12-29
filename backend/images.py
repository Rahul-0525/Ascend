from __future__ import annotations

import asyncio
import hashlib
import html
import io
import re
import time
from pathlib import Path
from typing import Any
from urllib.parse import quote_plus

import httpx
from PIL import Image

from .config import AVATARS_DIR, COVERS_DIR, HEROES_DIR, LOCK_BG_DIR, LOGOS_DIR, SCREENSHOTS_DIR, ensure_directories
from .database import get_settings
from .metadata import (
    fetch_steam_app_details,
    search_gog_catalog,
    search_igdb,
    search_steam_fallback,
)

KIND_DIRS = {
    "cover": COVERS_DIR,
    "hero": HEROES_DIR,
    "logo": LOGOS_DIR,
    "screenshot": SCREENSHOTS_DIR,
    "avatar": AVATARS_DIR,
    "lock_bg": LOCK_BG_DIR,
}

MAX_DIMENSIONS = {
    "cover": (1024, 1024),
    "hero": (2560, 1440),
    "logo": (1280, 640),
    "screenshot": (2560, 1440),
    "avatar": (512, 512),
    "lock_bg": (2560, 1440),
}


def _clean_search_query(q: str) -> str:
    cleaned = re.sub(r"[™®©]", "", q)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned or q


def extract_accent_hex(img: Image.Image) -> str:
    sample = img.convert("RGB").resize((48, 48), Image.Resampling.BILINEAR)
    pixels = list(sample.getdata())
    best_score = -1.0
    best_rgb = (255, 255, 255)

    for r, g, b in pixels:
        mx = max(r, g, b)
        mn = min(r, g, b)
        if mx < 45 or mn > 225:
            continue
        sat = (mx - mn) / max(mx, 1)
        lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0
        score = sat * 2.2 - abs(lum - 0.52)
        if score > best_score:
            best_score = score
            best_rgb = (r, g, b)

    return f"#{best_rgb[0]:02x}{best_rgb[1]:02x}{best_rgb[2]:02x}"


def _save_optimized_image(raw_bytes: bytes, kind: str, game_id: int | None = None) -> tuple[str, str]:
    ensure_directories()
    target_dir = KIND_DIRS.get(kind, COVERS_DIR)
    max_w, max_h = MAX_DIMENSIONS.get(kind, (1920, 1080))

    img = Image.open(io.BytesIO(raw_bytes))
    has_alpha = img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info)
    img = img.convert("RGBA" if (kind == "logo" or has_alpha) else "RGB")
    img.thumbnail((max_w, max_h), Image.Resampling.LANCZOS)

    accent = extract_accent_hex(img)
    digest = hashlib.sha1(raw_bytes[:4096] + str(time.time_ns()).encode()).hexdigest()[:12]
    prefix = f"g{game_id}_" if game_id is not None else ""
    filename = f"{prefix}{kind}_{digest}.webp"
    dest = target_dir / filename
    img.save(dest, format="WEBP", quality=90, method=4)

    rel_url = f"/media/{dest.parent.name}/{filename}"
    return rel_url, accent


def _normalize_cdn_url(url: str) -> str:
    return (
        url.replace("shared.akamai.steamstatic.com/store_item_assets/", "steamcdn-a.akamaihd.net/")
        .replace("shared.fastly.steamstatic.com/store_item_assets/", "steamcdn-a.akamaihd.net/")
        .replace("shared.akamai.steamstatic.com/", "steamcdn-a.akamaihd.net/")
        .replace("shared.fastly.steamstatic.com/", "steamcdn-a.akamaihd.net/")
    )


async def download_and_cache_image(url: str, kind: str, game_id: int | None = None) -> tuple[str, str]:
    if not url:
        raise ValueError("Empty image URL")

    if Path(url).exists():
        raw = Path(url).read_bytes()
        return _save_optimized_image(raw, kind, game_id)

    url = _normalize_cdn_url(url)
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AscendLauncher/1.0"
    }
    async with httpx.AsyncClient(timeout=20.0, follow_redirects=True, headers=headers) as client:
        resp = await client.get(url)
        resp.raise_for_status()
        return _save_optimized_image(resp.content, kind, game_id)


def save_uploaded_bytes(raw_bytes: bytes, kind: str, game_id: int | None = None) -> tuple[str, str]:
    return _save_optimized_image(raw_bytes, kind, game_id)


def _quality_label(w: int | None, h: int | None) -> str:
    if not w or not h:
        return "HD"
    return f"{w}×{h}px"


def _passes_resolution_filter(
    w: int | None,
    h: int | None,
    min_width: int,
    min_height: int,
) -> bool:
    if min_width <= 0 and min_height <= 0:
        return True
    if not w or not h:
        return False
    if min_width > 0 and w < min_width:
        return False
    if min_height > 0 and h < min_height:
        return False
    return True


async def _verify_live_urls(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if not items:
        return []

    async def check_one(client: httpx.AsyncClient, item: dict[str, Any]) -> dict[str, Any] | None:
        if item.get("verified"):
            return item
        u = item.get("thumb") or item.get("url")
        if not u:
            return None
        try:
            resp = await client.head(u)
            if resp.status_code == 200:
                return item
            if resp.status_code == 405:
                g = await client.get(u, headers={"Range": "bytes=0-1023"})
                if g.status_code in (200, 206):
                    return item
        except Exception:
            return None
        return None

    headers = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AscendLauncher/1.0"}
    async with httpx.AsyncClient(timeout=4.0, follow_redirects=True, headers=headers) as client:
        checked = await asyncio.gather(*(check_one(client, it) for it in items))
    return [it for it in checked if it is not None]


async def _search_steamgriddb(
    query: str,
    kind: str,
    aspect: str,
    api_key: str,
    page: int,
) -> list[dict[str, Any]]:
    headers = {"Authorization": f"Bearer {api_key}"}
    async with httpx.AsyncClient(timeout=12.0, headers=headers) as client:
        sresp = await client.get(f"https://www.steamgriddb.com/api/v2/search/autocomplete/{quote_plus(query)}")
        if sresp.status_code != 200:
            return []
        games = (sresp.json() or {}).get("data") or []
        if not games:
            return []
        gid = games[0]["id"]
        sgdb_page = max(0, page - 1)
        if kind == "cover":
            dims = "512x512,1024x1024,600x900" if aspect == "square" else "600x900,342x482,660x930"
            url = f"https://www.steamgriddb.com/api/v2/grids/game/{gid}?dimensions={dims}&page={sgdb_page}"
        elif kind == "hero":
            url = f"https://www.steamgriddb.com/api/v2/heroes/game/{gid}?page={sgdb_page}"
        elif kind == "logo":
            url = f"https://www.steamgriddb.com/api/v2/logos/game/{gid}?page={sgdb_page}"
        else:
            return []

        iresp = await client.get(url)
        if iresp.status_code != 200:
            return []
        items = (iresp.json() or {}).get("data") or []
        out: list[dict[str, Any]] = []
        for item in items:
            w = item.get("width")
            h = item.get("height")
            out.append(
                {
                    "url": item["url"],
                    "thumb": item.get("thumb") or item["url"],
                    "source": "SteamGridDB",
                    "width": w,
                    "height": h,
                    "badge": _quality_label(w, h),
                    "verified": True,
                }
            )
        return out


async def _search_wallhaven(
    query: str,
    kind: str,
    aspect: str,
    page: int,
    min_width: int,
    min_height: int,
    safesearch: str,
) -> tuple[list[dict[str, Any]], bool]:
    if kind == "logo":
        return [], False

    purity = "100" if safesearch in ("default", "strict") else "110"
    params: dict[str, Any] = {
        "q": query,
        "categories": "111",
        "sorting": "relevance",
        "purity": purity,
        "page": page,
    }
    if min_width > 0 and min_height > 0:
        params["atleast"] = f"{min_width}x{min_height}"
    elif kind in ("hero", "screenshot"):
        params["atleast"] = "1920x1080"

    if kind in ("hero", "screenshot"):
        params["ratios"] = "16x9,21x9"
    elif kind == "cover":
        params["ratios"] = "1x1" if aspect == "square" else "portrait"

    headers = {"User-Agent": "AscendLauncher/1.0"}
    try:
        async with httpx.AsyncClient(timeout=12.0, headers=headers) as client:
            resp = await client.get("https://wallhaven.cc/api/v1/search", params=params)
            data = (resp.json() or {}).get("data") or [] if resp.status_code == 200 else []
            meta = (resp.json() or {}).get("meta") or {} if resp.status_code == 200 else {}

            # If strict portrait/square query yields very few items on Wallhaven, retry without ratio lock
            if len(data) < 4 and "ratios" in params and kind == "cover":
                fallback_params = {k: v for k, v in params.items() if k != "ratios"}
                resp2 = await client.get("https://wallhaven.cc/api/v1/search", params=fallback_params)
                if resp2.status_code == 200:
                    data2 = (resp2.json() or {}).get("data") or []
                    meta = (resp2.json() or {}).get("meta") or {}
                    seen_ids = {x.get("id") for x in data}
                    data.extend([x for x in data2 if x.get("id") not in seen_ids])

            # For hero wallpapers, supplement with "{query} wallpaper" on page 1 for wider variety
            if kind == "hero" and page == 1:
                resp_wp = await client.get(
                    "https://wallhaven.cc/api/v1/search",
                    params={**params, "q": f"{query} wallpaper"},
                )
                if resp_wp.status_code == 200:
                    data_wp = (resp_wp.json() or {}).get("data") or []
                    seen_ids = {x.get("id") for x in data}
                    data.extend([x for x in data_wp if x.get("id") not in seen_ids])

            last_page = int(meta.get("last_page") or 1)
            out: list[dict[str, Any]] = []
            for item in data:
                w = item.get("dimension_x")
                h = item.get("dimension_y")
                thumbs = item.get("thumbs") or {}
                out.append(
                    {
                        "url": item["path"],
                        "thumb": thumbs.get("large") or thumbs.get("original") or item["path"],
                        "source": "Wallhaven",
                        "width": w,
                        "height": h,
                        "badge": _quality_label(w, h),
                        "verified": True,
                    }
                )
            return out, page < last_page
    except Exception:
        return [], False


async def _search_deviantart(
    query: str,
    kind: str,
    aspect: str,
    page: int,
    transparent: bool,
) -> tuple[list[dict[str, Any]], bool]:
    if transparent:
        suffixes = ["logo png", "transparent logo"]
    elif kind == "cover":
        suffixes = ["cover", "box art"] if page == 1 else ["poster"]
    elif kind == "hero":
        suffixes = ["wallpaper", "key art", "concept art", "4k wallpaper"] if page == 1 else ["wallpaper", "background"]
    elif kind == "logo":
        suffixes = ["logo", "icon"]
    else:
        suffixes = ["screenshot", "gameplay"]

    offset = (page - 1) * 24
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36"
    }
    try:
        async with httpx.AsyncClient(timeout=12.0, headers=headers, follow_redirects=True) as client:
            responses = await asyncio.gather(
                *(
                    client.get(
                        "https://backend.deviantart.com/rss.xml",
                        params={"type": "deviation", "q": f"{query} {sfx}", "offset": offset},
                    )
                    for sfx in suffixes
                ),
                return_exceptions=True,
            )

            out: list[dict[str, Any]] = []
            seen: set[str] = set()
            total_tags = 0
            for resp in responses:
                if isinstance(resp, Exception) or resp.status_code != 200:
                    continue
                tags = re.findall(r"<media:content\s+([^>]+)>", resp.text)
                total_tags += len(tags)
                for tag in tags:
                    u_m = re.search(r'url="([^"]+)"', tag)
                    w_m = re.search(r'width="(\d+)"', tag)
                    h_m = re.search(r'height="(\d+)"', tag)
                    if not u_m:
                        continue
                    url = html.unescape(u_m.group(1))
                    if url in seen:
                        continue
                    seen.add(url)
                    w = int(w_m.group(1)) if w_m else None
                    h = int(h_m.group(1)) if h_m else None

                    if w and h:
                        ratio = w / max(h, 1)
                        if kind == "cover":
                            if aspect == "portrait" and ratio > 1.08:
                                continue
                            if aspect == "square" and (ratio < 0.7 or ratio > 1.35):
                                continue
                        elif kind in ("hero", "screenshot") and ratio < 1.25:
                            continue

                    out.append(
                        {
                            "url": url,
                            "thumb": url,
                            "source": "DeviantArt",
                            "width": w,
                            "height": h,
                            "badge": _quality_label(w, h),
                            "verified": True,
                        }
                    )
            return out[:48], total_tags >= 24
    except Exception:
        return [], False


async def _search_playstation(query: str, kind: str) -> list[dict[str, Any]]:
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36"
    }
    try:
        async with httpx.AsyncClient(timeout=10.0, headers=headers, follow_redirects=True) as client:
            resp = await client.get(
                f"https://store.playstation.com/store/api/chihiro/00_09_000/tumbler/US/en/999/{quote_plus(query)}",
                params={"suggested_size": 10, "mode": "game"},
            )
            if resp.status_code != 200:
                return []
            links = (resp.json() or {}).get("links") or []
            out: list[dict[str, Any]] = []
            seen: set[str] = set()
            for lk in links[:8]:
                name = lk.get("name") or query
                for im in lk.get("images") or []:
                    u = im.get("url")
                    t = im.get("type")
                    if not u or u in seen:
                        continue
                    # type 10 = cover/box art; types 12, 13, 14 = hero/key art/banners
                    if kind == "cover" and t not in (10, 1):
                        continue
                    if kind in ("hero", "screenshot") and t not in (12, 13, 14, 2):
                        continue
                    if kind == "logo":
                        continue
                    seen.add(u)
                    out.append(
                        {
                            "url": u,
                            "thumb": u,
                            "source": f"PlayStation · {name}",
                            "badge": "PS Store",
                            "verified": True,
                        }
                    )
            return out[:18]
    except Exception:
        return []


async def _search_launchbox(query: str, kind: str) -> list[dict[str, Any]]:
    if kind == "hero":
        # LaunchBox search results primarily list box art / logos
        pass
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36"
    }
    try:
        async with httpx.AsyncClient(timeout=10.0, headers=headers, follow_redirects=True) as client:
            resp = await client.get(
                "https://gamesdb.launchbox-app.com/games/results",
                params={"title": query},
            )
            if resp.status_code != 200:
                return []
            urls = re.findall(r"https://images\.launchbox-app\.com/[^\"'\s<>]+", resp.text)
            out: list[dict[str, Any]] = []
            seen: set[str] = set()
            for u in urls:
                if u in seen:
                    continue
                seen.add(u)
                out.append(
                    {
                        "url": u,
                        "thumb": u,
                        "source": "LaunchBox",
                        "badge": "Box Art",
                        "verified": True,
                    }
                )
                if len(out) >= 24:
                    break
            return out
    except Exception:
        return []


async def _search_archive(query: str, page: int) -> tuple[list[dict[str, Any]], bool]:
    try:
        async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
            resp = await client.get(
                "https://archive.org/advancedsearch.php",
                params={
                    "q": f'title:("{query}") AND mediatype:image',
                    "fl[]": ["identifier", "title"],
                    "rows": 18,
                    "page": page,
                    "output": "json",
                },
            )
            if resp.status_code != 200:
                return [], False
            rjson = (resp.json() or {}).get("response") or {}
            docs = rjson.get("docs") or []
            num_found = int(rjson.get("numFound") or 0)
            out: list[dict[str, Any]] = []
            for d in docs:
                ident = d.get("identifier")
                if not ident:
                    continue
                u = f"https://archive.org/services/img/{ident}"
                out.append(
                    {
                        "url": u,
                        "thumb": u,
                        "source": "Internet Archive",
                        "badge": "Archive",
                    }
                )
            return out, page * 18 < num_found
    except Exception:
        return [], False


async def _search_openverse(
    query: str,
    kind: str,
    page: int,
    transparent: bool,
) -> tuple[list[dict[str, Any]], bool]:
    params: dict[str, Any] = {
        "q": f"{query} logo" if (kind == "logo" or transparent) else query,
        "page": page,
        "page_size": 20,
    }
    if transparent or kind == "logo":
        params["extension"] = "png"
    headers = {"User-Agent": "AscendLauncher/1.0"}
    try:
        async with httpx.AsyncClient(timeout=10.0, headers=headers) as client:
            resp = await client.get("https://api.openverse.org/v1/images/", params=params)
            if resp.status_code != 200:
                return [], False
            payload = resp.json() or {}
            items = payload.get("results") or []
            page_count = int(payload.get("page_count") or 1)
            out: list[dict[str, Any]] = []
            for it in items:
                u = it.get("url")
                th = it.get("thumbnail") or u
                if not u:
                    continue
                w = it.get("width")
                h = it.get("height")
                out.append(
                    {
                        "url": u,
                        "thumb": th,
                        "source": "Openverse Web",
                        "width": w,
                        "height": h,
                        "badge": _quality_label(w, h),
                    }
                )
            return out, page < page_count
    except Exception:
        return [], False


async def _search_rawg(
    query: str,
    kind: str,
    api_key: str,
    page: int = 1,
) -> list[dict[str, Any]]:
    if not api_key or kind == "logo":
        return []
    try:
        async with httpx.AsyncClient(timeout=12.0, headers=BROWSER_HEADERS) as client:
            resp = await client.get(
                "https://api.rawg.io/api/games",
                params={"key": api_key, "search": query, "page_size": 5, "page": page},
            )
            if resp.status_code != 200:
                return []
            results = (resp.json() or {}).get("results") or []
            out: list[dict[str, Any]] = []
            seen: set[str] = set()
            for game in results:
                name = game.get("name") or query
                bg = game.get("background_image")
                if bg and bg not in seen:
                    seen.add(bg)
                    out.append(
                        {
                            "url": bg,
                            "thumb": bg,
                            "source": f"RAWG · {name}",
                            "width": 1920,
                            "height": 1080,
                            "badge": "RAWG Key Art",
                        }
                    )
                if kind in ("hero", "screenshot"):
                    for sc in game.get("short_screenshots") or []:
                        su = sc.get("image")
                        if su and su not in seen:
                            seen.add(su)
                            out.append(
                                {
                                    "url": su,
                                    "thumb": su,
                                    "source": f"RAWG · {name}",
                                    "width": 1920,
                                    "height": 1080,
                                    "badge": "RAWG Screenshot",
                                }
                            )
            return out
    except Exception:
        return []


async def _search_ddg_images(query: str, kind: str) -> list[dict[str, Any]]:
    """Best-effort DuckDuckGo image search via VQD token; skips immediately on bot challenge."""
    suffix = "wallpaper 1080p" if kind in ("hero", "screenshot") else "vertical cover art"
    if kind == "logo":
        suffix = "transparent logo png"
    search_q = f"{query} {suffix}".strip()
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        "Accept": "text/html,application/json",
        "Referer": "https://duckduckgo.com/",
    }
    try:
        async with httpx.AsyncClient(timeout=8.0, follow_redirects=True, headers=headers) as client:
            home = await client.get("https://duckduckgo.com/", params={"q": search_q, "iax": "images", "ia": "images"})
            if home.status_code != 200:
                return []
            m = re.search(r'vqd=["\']?([0-9-]+)["\']?', home.text)
            if not m:
                return []
            vqd = m.group(1)
            resp = await client.get(
                "https://duckduckgo.com/i.js",
                params={"l": "us-en", "o": "json", "q": search_q, "vqd": vqd, "f": ",,,", "p": "1"},
            )
            if resp.status_code != 200:
                return []
            results = (resp.json() or {}).get("results") or []
            out: list[dict[str, Any]] = []
            for item in results[:18]:
                img = item.get("image")
                if not img:
                    continue
                w = item.get("width")
                h = item.get("height")
                out.append(
                    {
                        "url": img,
                        "thumb": item.get("thumbnail") or img,
                        "source": "Web Search",
                        "width": w,
                        "height": h,
                        "badge": _quality_label(w, h),
                    }
                )
            return out
    except Exception:
        return []


async def search_images(
    query: str,
    kind: str = "cover",
    page: int = 1,
    aspect: str = "portrait",
    source: str = "all",
    min_width: int = 0,
    min_height: int = 0,
    safesearch: str = "default",
    transparent: bool = False,
) -> dict[str, Any]:
    """Unified high-res, paginated internet & store image search."""
    clean_q = _clean_search_query(query)
    effective_kind = "logo" if transparent else kind

    settings = get_settings()
    sgdb_key = (settings.get("steamgriddb_api_key") or "").strip()
    rawg_key = (settings.get("rawg_api_key") or "").strip()
    candidates: list[dict[str, Any]] = []
    has_more = False

    include_sgdb = source in ("all", "stores", "steamgriddb")
    include_official = source in ("all", "stores", "official")
    include_playstation = source in ("all", "playstation", "stores", "official") and not transparent
    include_launchbox = source in ("all", "launchbox", "stores", "official") and not transparent and page == 1
    include_deviantart = source in ("all", "deviantart", "web")
    include_wallhaven = source in ("all", "wallhaven", "web")
    include_archive = source in ("all", "archive", "web") and not transparent
    include_openverse = source in ("openverse", "web") or (source == "all" and effective_kind in ("hero", "screenshot"))
    include_ddg = source in ("all", "web") and page == 1

    if include_sgdb and sgdb_key:
        try:
            sg_items = await _search_steamgriddb(clean_q, effective_kind, aspect, sgdb_key, page)
            candidates.extend(sg_items)
            if len(sg_items) >= 12:
                has_more = True
        except Exception:
            pass

    if include_official and rawg_key:
        try:
            rawg_items = await _search_rawg(clean_q, effective_kind, rawg_key, page)
            candidates.extend(rawg_items)
        except Exception:
            pass

    if include_official and page == 1:
        try:
            igdb_items = await search_igdb(clean_q, limit=6)
            for item in igdb_items:
                if effective_kind == "cover" and item.get("cover_url"):
                    candidates.append(
                        {
                            "url": item["cover_url"],
                            "thumb": item["cover_url"],
                            "source": f"IGDB · {item['title']}",
                            "width": 528,
                            "height": 748,
                            "badge": "528×748px",
                            "verified": True,
                        }
                    )
                elif effective_kind == "hero":
                    for u in item.get("artworks", []) + item.get("screenshots", []):
                        candidates.append(
                            {
                                "url": u,
                                "thumb": u,
                                "source": f"IGDB · {item['title']}",
                                "width": 1920,
                                "height": 1080,
                                "badge": "1920×1080px",
                                "verified": True,
                            }
                        )
                elif effective_kind == "screenshot":
                    for u in item.get("screenshots", []):
                        candidates.append(
                            {
                                "url": u,
                                "thumb": u,
                                "source": f"IGDB · {item['title']}",
                                "width": 1920,
                                "height": 1080,
                                "badge": "1920×1080px",
                                "verified": True,
                            }
                        )
        except Exception:
            pass

        try:
            steam_items = await search_steam_fallback(clean_q, limit=5)
            for idx, item in enumerate(steam_items):
                appid = item["steam_appid"]
                if effective_kind == "cover":
                    candidates.append(
                        {
                            "url": f"https://steamcdn-a.akamaihd.net/steam/apps/{appid}/library_600x900_2x.jpg",
                            "thumb": f"https://steamcdn-a.akamaihd.net/steam/apps/{appid}/library_600x900.jpg",
                            "source": f"Steam · {item['title']}",
                            "width": 1200,
                            "height": 1800,
                            "badge": "1200×1800px",
                        }
                    )
                elif effective_kind == "hero":
                    candidates.append(
                        {
                            "url": f"https://steamcdn-a.akamaihd.net/steam/apps/{appid}/library_hero.jpg",
                            "thumb": f"https://steamcdn-a.akamaihd.net/steam/apps/{appid}/library_hero.jpg",
                            "source": f"Steam · {item['title']}",
                            "width": 3840,
                            "height": 1240,
                            "badge": "3840×1240px",
                        }
                    )
                    if idx == 0:
                        details = await fetch_steam_app_details(appid)
                        if details:
                            for su in details.get("screenshots", [])[:8]:
                                clean_su = _normalize_cdn_url(su)
                                candidates.append(
                                    {
                                        "url": clean_su,
                                        "thumb": clean_su,
                                        "source": f"Steam · {item['title']}",
                                        "width": 1920,
                                        "height": 1080,
                                        "badge": "1920×1080px",
                                    }
                                )
                elif effective_kind == "screenshot" and idx == 0:
                    details = await fetch_steam_app_details(appid)
                    if details:
                        for su in details.get("screenshots", [])[:8]:
                            clean_su = _normalize_cdn_url(su)
                            candidates.append(
                                {
                                    "url": clean_su,
                                    "thumb": clean_su,
                                    "source": f"Steam · {item['title']}",
                                    "width": 1920,
                                    "height": 1080,
                                    "badge": "1920×1080px",
                                }
                            )
                elif effective_kind == "logo":
                    candidates.append(
                        {
                            "url": f"https://steamcdn-a.akamaihd.net/steam/apps/{appid}/logo.png",
                            "thumb": f"https://steamcdn-a.akamaihd.net/steam/apps/{appid}/logo.png",
                            "source": f"Steam · {item['title']}",
                            "badge": "Transparent PNG",
                        }
                    )
        except Exception:
            pass

        try:
            gog_items = await search_gog_catalog(clean_q, limit=3)
            for item in gog_items:
                if effective_kind == "cover" and item.get("cover_url"):
                    candidates.append(
                        {
                            "url": item["cover_url"],
                            "thumb": item["cover_url"],
                            "source": f"GOG · {item['title']}",
                            "badge": "Official Cover",
                        }
                    )
                elif effective_kind == "hero":
                    for su in item.get("screenshots", [])[:5]:
                        candidates.append(
                            {
                                "url": su,
                                "thumb": su,
                                "source": f"GOG · {item['title']}",
                                "width": 1920,
                                "height": 1080,
                                "badge": "1920×1080px",
                            }
                        )
                elif effective_kind == "logo" and item.get("logo_url"):
                    candidates.append(
                        {
                            "url": item["logo_url"],
                            "thumb": item["logo_url"],
                            "source": f"GOG · {item['title']}",
                            "badge": "Transparent PNG",
                        }
                    )
        except Exception:
            pass

    if include_playstation and page == 1:
        candidates.extend(await _search_playstation(clean_q, effective_kind))

    if include_launchbox:
        candidates.extend(await _search_launchbox(clean_q, effective_kind))

    if include_deviantart:
        da_items, da_more = await _search_deviantart(
            clean_q,
            effective_kind,
            aspect,
            page,
            transparent,
        )
        candidates.extend(da_items)
        has_more = has_more or da_more

    if include_wallhaven and not transparent:
        wh_items, wh_more = await _search_wallhaven(
            clean_q,
            effective_kind,
            aspect,
            page,
            min_width,
            min_height,
            safesearch,
        )
        candidates.extend(wh_items)
        has_more = has_more or wh_more

    if include_archive:
        ar_items, ar_more = await _search_archive(clean_q, page)
        candidates.extend(ar_items)
        has_more = has_more or ar_more

    if include_openverse:
        ov_items, ov_more = await _search_openverse(clean_q, effective_kind, page, transparent)
        candidates.extend(ov_items)
        has_more = has_more or ov_more

    if include_ddg:
        ddg_items = await _search_ddg_images(clean_q, effective_kind)
        candidates.extend(ddg_items)

    verified = await _verify_live_urls(candidates)

    deduped: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    for r in verified:
        w = r.get("width")
        h = r.get("height")
        if not _passes_resolution_filter(w, h, min_width, min_height):
            continue
        u = r.get("url")
        if u and u not in seen_urls:
            seen_urls.add(u)
            r.pop("verified", None)
            deduped.append(r)

    return {
        "query": clean_q,
        "kind": effective_kind,
        "page": page,
        "has_more": has_more,
        "results": deduped,
    }
