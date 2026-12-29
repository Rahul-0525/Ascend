from __future__ import annotations

import datetime as dt
import html
import re
import time
from typing import Any

import httpx

from .database import get_settings

_twitch_token_cache: dict[str, Any] = {
    "token": None,
    "expires_at": 0,
    "client_id": "",
}

BROWSER_HEADERS = {
    "User-Agent": "AscendLauncher/1.0 (https://localhost; personal game library)"
}


def _strip_html(text: str) -> str:
    clean = re.sub(r"<[^>]+>", " ", text or "")
    clean = html.unescape(clean)
    return re.sub(r"\s+", " ", clean).strip()


async def _get_igdb_token(client_id: str, client_secret: str) -> str:
    now = time.time()
    if (
        _twitch_token_cache["token"]
        and _twitch_token_cache["client_id"] == client_id
        and now < _twitch_token_cache["expires_at"] - 60
    ):
        return _twitch_token_cache["token"]

    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(
            "https://id.twitch.tv/oauth2/token",
            params={
                "client_id": client_id,
                "client_secret": client_secret,
                "grant_type": "client_credentials",
            },
        )
        resp.raise_for_status()
        payload = resp.json()
        token = payload["access_token"]
        expires_in = int(payload.get("expires_in", 3600))
        _twitch_token_cache.update(
            {
                "token": token,
                "expires_at": now + expires_in,
                "client_id": client_id,
            }
        )
        return token


def _igdb_img(image_id: str, size: str = "t_cover_big_2x") -> str:
    return f"https://images.igdb.com/igdb/image/upload/{size}/{image_id}.jpg"


async def search_igdb(query: str, limit: int = 12) -> list[dict[str, Any]]:
    settings = get_settings()
    client_id = (settings.get("igdb_client_id") or "").strip()
    client_secret = (settings.get("igdb_client_secret") or "").strip()
    if not client_id or not client_secret:
        return []

    token = await _get_igdb_token(client_id, client_secret)
    body = (
        f'search "{query.replace(chr(34), "")}"; '
        "fields name,summary,first_release_date,total_rating,"
        "genres.name,themes.name,involved_companies.company.name,"
        "involved_companies.developer,involved_companies.publisher,"
        "cover.image_id,artworks.image_id,screenshots.image_id,platforms.name; "
        f"limit {limit};"
    )
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(
            "https://api.igdb.com/v4/games",
            headers={
                "Client-ID": client_id,
                "Authorization": f"Bearer {token}",
                "Accept": "application/json",
            },
            content=body,
        )
        resp.raise_for_status()
        items = resp.json()

    results: list[dict[str, Any]] = []
    for item in items:
        ts = item.get("first_release_date")
        release_year = None
        release_date = ""
        if ts:
            d = dt.datetime.fromtimestamp(ts, tz=dt.timezone.utc)
            release_year = d.year
            release_date = d.strftime("%Y-%m-%d")

        devs: list[str] = []
        pubs: list[str] = []
        for ic in item.get("involved_companies") or []:
            cname = (ic.get("company") or {}).get("name")
            if not cname:
                continue
            if ic.get("developer"):
                devs.append(cname)
            if ic.get("publisher"):
                pubs.append(cname)

        cover_id = (item.get("cover") or {}).get("image_id")
        cover_url = _igdb_img(cover_id, "t_cover_big_2x") if cover_id else ""

        artworks = [
            _igdb_img(a["image_id"], "t_1080p")
            for a in (item.get("artworks") or [])
            if a.get("image_id")
        ]
        screenshots = [
            _igdb_img(s["image_id"], "t_1080p")
            for s in (item.get("screenshots") or [])
            if s.get("image_id")
        ]
        hero_url = artworks[0] if artworks else (screenshots[0] if screenshots else cover_url)

        rating = item.get("total_rating")
        results.append(
            {
                "source": "igdb",
                "igdb_id": item.get("id"),
                "title": item.get("name") or "",
                "summary": item.get("summary") or "",
                "release_year": release_year,
                "release_date": release_date,
                "igdb_rating": round(float(rating), 1) if rating is not None else None,
                "developer": ", ".join(dict.fromkeys(devs)),
                "publisher": ", ".join(dict.fromkeys(pubs)),
                "genres": [g["name"] for g in (item.get("genres") or []) if g.get("name")],
                "themes": [t["name"] for t in (item.get("themes") or []) if t.get("name")],
                "platforms": [p["name"] for p in (item.get("platforms") or []) if p.get("name")],
                "cover_url": cover_url,
                "hero_url": hero_url,
                "logo_url": "",
                "screenshots": screenshots[:8],
                "artworks": artworks[:8],
            }
        )
    return results


async def search_steam_fallback(query: str, limit: int = 8) -> list[dict[str, Any]]:
    async with httpx.AsyncClient(timeout=12.0, headers=BROWSER_HEADERS) as client:
        resp = await client.get(
            "https://store.steampowered.com/api/storesearch/",
            params={"term": query, "l": "english", "cc": "us"},
        )
        resp.raise_for_status()
        items = (resp.json() or {}).get("items") or []

    results: list[dict[str, Any]] = []
    for item in items[:limit]:
        appid = item.get("id")
        if not appid:
            continue
        results.append(
            {
                "source": "steam",
                "steam_appid": appid,
                "igdb_id": None,
                "title": item.get("name") or "",
                "summary": "",
                "release_year": None,
                "release_date": "",
                "igdb_rating": None,
                "developer": "",
                "publisher": "",
                "genres": [],
                "themes": [],
                "platforms": ["PC"],
                "cover_url": f"https://steamcdn-a.akamaihd.net/steam/apps/{appid}/library_600x900_2x.jpg",
                "hero_url": f"https://steamcdn-a.akamaihd.net/steam/apps/{appid}/library_hero.jpg",
                "logo_url": f"https://steamcdn-a.akamaihd.net/steam/apps/{appid}/logo.png",
                "screenshots": [],
                "artworks": [],
            }
        )
    return results


STOP_WORDS = {
    "the",
    "and",
    "for",
    "with",
    "part",
    "edition",
    "remastered",
    "definitive",
    "complete",
    "collection",
    "goty",
    "game",
}


async def search_gog_catalog(query: str, limit: int = 6) -> list[dict[str, Any]]:
    async with httpx.AsyncClient(timeout=12.0, headers=BROWSER_HEADERS) as client:
        resp = await client.get(
            "https://catalog.gog.com/v1/catalog",
            params={"query": query, "limit": limit, "productType": "in:game,pack"},
        )
        resp.raise_for_status()
        prods = (resp.json() or {}).get("products") or []

    query_tokens = [
        t for t in re.findall(r"[a-z0-9]+", query.lower())
        if len(t) >= 3 and t not in STOP_WORDS
    ]
    results: list[dict[str, Any]] = []
    for p in prods:
        title_str = p.get("title") or ""
        title_low = title_str.lower()
        if query_tokens and not all(tok in title_low for tok in query_tokens[:2]):
            if not any(tok in title_low for tok in query_tokens):
                continue
            # Require at least half of meaningful tokens to match
            matches = sum(1 for tok in query_tokens if tok in title_low)
            if matches < max(1, (len(query_tokens) + 1) // 2):
                continue
        rel = p.get("releaseDate") or p.get("storeReleaseDate") or ""
        year_m = re.search(r"\b(19\d\d|20\d\d)\b", rel)
        shots = [
            s.replace("_{formatter}", "")
            for s in (p.get("screenshots") or [])
            if isinstance(s, str)
        ]
        bg = p.get("galaxyBackgroundImage") or (shots[0] if shots else p.get("coverHorizontal") or "")
        cover = p.get("coverVertical") or p.get("coverHorizontal") or ""
        logo = p.get("logo") or ""
        genres = [g.get("name") for g in (p.get("genres") or []) if isinstance(g, dict) and g.get("name")]
        if not genres and isinstance(p.get("genres"), list):
            genres = [g for g in p.get("genres") if isinstance(g, str)]

        rating_raw = p.get("reviewsRating")
        rating = round(float(rating_raw) * 2.0, 1) if rating_raw else None

        results.append(
            {
                "source": "gog",
                "igdb_id": None,
                "title": p.get("title") or "",
                "summary": "",
                "release_year": int(year_m.group(1)) if year_m else None,
                "release_date": rel[:10] if rel else "",
                "igdb_rating": rating,
                "developer": ", ".join(p.get("developers") or []),
                "publisher": ", ".join(p.get("publishers") or []),
                "genres": genres,
                "themes": [],
                "platforms": ["PC"],
                "cover_url": cover,
                "hero_url": bg,
                "logo_url": logo,
                "screenshots": shots[:8],
                "artworks": [bg] if bg else [],
            }
        )
    return results


async def search_wikipedia_games(query: str, limit: int = 4) -> list[dict[str, Any]]:
    """Zero-key fallback useful for console/PlayStation/Nintendo/retro titles."""
    async with httpx.AsyncClient(timeout=10.0, headers=BROWSER_HEADERS) as client:
        resp = await client.get(
            "https://en.wikipedia.org/w/api.php",
            params={
                "action": "query",
                "generator": "search",
                "gsrsearch": f"{query} video game",
                "gsrlimit": limit,
                "prop": "pageimages|extracts",
                "exintro": 1,
                "explaintext": 1,
                "exsentences": 3,
                "pithumbsize": 1000,
                "format": "json",
            },
        )
        resp.raise_for_status()
        pages = ((resp.json() or {}).get("query") or {}).get("pages") or {}

    results: list[dict[str, Any]] = []
    for p in pages.values():
        title = p.get("title") or ""
        if title.lower().startswith("list of ") or title.lower().startswith("characters "):
            continue
        extract = (p.get("extract") or "").strip()
        thumb = (p.get("thumbnail") or {}).get("source") or ""
        year_m = re.search(r"\b(198\d|199\d|20[0-2]\d)\b", extract)
        results.append(
            {
                "source": "wikipedia",
                "igdb_id": None,
                "title": re.sub(r"\s*\(video game\)$", "", title, flags=re.I),
                "summary": extract,
                "release_year": int(year_m.group(1)) if year_m else None,
                "release_date": "",
                "igdb_rating": None,
                "developer": "",
                "publisher": "",
                "genres": [],
                "themes": [],
                "platforms": [],
                "cover_url": thumb,
                "hero_url": "",
                "logo_url": "",
                "screenshots": [],
                "artworks": [],
            }
        )
    return results


async def fetch_steam_app_details(appid: int) -> dict[str, Any] | None:
    async with httpx.AsyncClient(timeout=12.0, headers=BROWSER_HEADERS) as client:
        resp = await client.get(
            "https://store.steampowered.com/api/appdetails",
            params={"appids": str(appid), "l": "english"},
        )
        resp.raise_for_status()
        payload = resp.json() or {}
    entry = payload.get(str(appid)) or {}
    if not entry.get("success"):
        return None
    data = entry.get("data") or {}
    rel_date = (data.get("release_date") or {}).get("date") or ""
    year_match = re.search(r"\b(19\d\d|20\d\d)\b", rel_date)
    release_year = int(year_match.group(1)) if year_match else None
    metacritic = (data.get("metacritic") or {}).get("score")
    screenshots = [
        s.get("path_full")
        for s in (data.get("screenshots") or [])
        if s.get("path_full")
    ][:8]

    short_desc = _strip_html(data.get("short_description") or "")
    about_desc = _strip_html(data.get("about_the_game") or data.get("detailed_description") or "")
    full_summary = about_desc if len(about_desc) > len(short_desc) + 40 else (short_desc or about_desc)
    if len(full_summary) > 1800:
        full_summary = full_summary[:1797].rsplit(" ", 1)[0] + "..."

    return {
        "source": "steam",
        "steam_appid": appid,
        "igdb_id": None,
        "title": data.get("name") or "",
        "summary": full_summary,
        "release_year": release_year,
        "release_date": rel_date,
        "igdb_rating": float(metacritic) if metacritic is not None else None,
        "developer": ", ".join(data.get("developers") or []),
        "publisher": ", ".join(data.get("publishers") or []),
        "genres": [g["description"] for g in (data.get("genres") or []) if g.get("description")],
        "themes": [c["description"] for c in (data.get("categories") or [])[:4] if c.get("description")],
        "platforms": ["PC"],
        "cover_url": f"https://steamcdn-a.akamaihd.net/steam/apps/{appid}/library_600x900_2x.jpg",
        "hero_url": f"https://steamcdn-a.akamaihd.net/steam/apps/{appid}/library_hero.jpg",
        "logo_url": f"https://steamcdn-a.akamaihd.net/steam/apps/{appid}/logo.png",
        "screenshots": screenshots,
        "artworks": [data.get("background_raw") or data.get("background") or data.get("header_image") or ""],
    }


async def search_metadata(query: str, prefer_source: str = "auto") -> dict[str, Any]:
    """Search IGDB (if configured) plus Steam, GOG, and Wikipedia fallbacks."""
    settings = get_settings()
    has_igdb = bool(
        (settings.get("igdb_client_id") or "").strip()
        and (settings.get("igdb_client_secret") or "").strip()
    )
    igdb_error = ""
    results: list[dict[str, Any]] = []

    if has_igdb and prefer_source in ("auto", "igdb"):
        try:
            results.extend(await search_igdb(query))
        except Exception as exc:
            igdb_error = str(exc)

    if prefer_source in ("auto", "steam"):
        try:
            results.extend(await search_steam_fallback(query, limit=6))
        except Exception:
            pass

    if prefer_source in ("auto", "gog"):
        try:
            results.extend(await search_gog_catalog(query, limit=5))
        except Exception:
            pass

    if len(results) < 3 or prefer_source == "wikipedia":
        try:
            results.extend(await search_wikipedia_games(query, limit=4))
        except Exception:
            pass

    # Deduplicate roughly by (source, title)
    deduped: list[dict[str, Any]] = []
    seen: set[tuple[str, str]] = set()
    for r in results:
        key = (r["source"], r["title"].strip().lower())
        if r["title"] and key not in seen:
            seen.add(key)
            deduped.append(r)

    return {
        "has_igdb": has_igdb,
        "igdb_error": igdb_error,
        "results": deduped,
    }
