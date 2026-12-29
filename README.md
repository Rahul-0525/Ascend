# Ascend

**A console-grade desktop game launcher & personal gaming archive for Windows.**

![Python](https://img.shields.io/badge/Python-3.11%2B-3776AB?style=flat-square&logo=python&logoColor=white)
![React](https://img.shields.io/badge/React-19-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Backend-009688?style=flat-square&logo=fastapi&logoColor=white)
![Platform](https://img.shields.io/badge/Platform-Windows-0078D6?style=flat-square&logo=windows&logoColor=white)

![Ascend Library Hero View](docs/screenshots/library-hero.jpg)

---

## Why Ascend

Most PC game launchers feel like storefronts or spreadsheets bolted onto shortcuts. **Ascend** is an attempt to make launching a game on Windows feel like sitting down in front of a dedicated console.

Pressing Play doesn't just spawn an executable and dump you onto the desktop. Ascend takes over with full-bleed artwork, ambient soundscapes, real-time launch lifecycle tracking, and a local-first SQLite archive of every session you play.

It is built for players who care about presentation, controller-first navigation, and owning their gaming history locally.

---

## Interface Showcase

<table>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/boot-screen.png" alt="Ascend Boot Screen" />
      <p align="center"><sub><b>Boot Screen</b> — Timed to custom startup audio</sub></p>
    </td>
    <td width="50%">
      <img src="docs/screenshots/lock-screen.jpg" alt="Ascend Lock Screen" />
      <p align="center"><sub><b>Lock Screen</b> — Customizable clock styles, placement, and wallpaper</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/library-hero.jpg" alt="Ascend Library Shelf View" />
      <p align="center"><sub><b>Library</b> — Full-bleed hero artwork, extracted accent lighting, and controller prompts</sub></p>
    </td>
    <td width="50%">
      <img src="docs/screenshots/game-details.jpg" alt="Ascend Game Details" />
      <p align="center"><sub><b>Game Details</b> — Status, rating, notes, sessions, and artwork controls</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/chronicle.jpg" alt="Ascend Chronicle" />
      <p align="center"><sub><b>Chronicle</b> — Monthly timeline of completed games</sub></p>
    </td>
    <td width="50%">
      <img src="docs/screenshots/profile.jpg" alt="Ascend Profile and Insights" />
      <p align="center"><sub><b>Profile</b> — Taste &amp; habit insights with Defining Worlds</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/telemetry-overview.jpg" alt="Ascend Telemetry Overview" />
      <p align="center"><sub><b>Telemetry Overview</b> — Activity calendar, status breakdown, and genres played</sub></p>
    </td>
    <td width="50%">
      <img src="docs/screenshots/telemetry-analytics.jpg" alt="Ascend Telemetry Analytics" />
      <p align="center"><sub><b>Telemetry Deep Dive</b> — Studios, 24-hour play clock, session depth, and critic scatter</sub></p>
    </td>
  </tr>
</table>

<details>
<summary><b>Settings &amp; Customization Screenshots</b> (Library, Experience, Integrations)</summary>
<br />
<table>
  <tr>
    <td width="33%">
      <img src="docs/screenshots/settings-library.png" alt="Settings Library Manager" />
      <p align="center"><sub><b>Library Manager</b></sub></p>
    </td>
    <td width="33%">
      <img src="docs/screenshots/settings-experience.png" alt="Settings Experience" />
      <p align="center"><sub><b>General &amp; Experience</b></sub></p>
    </td>
    <td width="33%">
      <img src="docs/screenshots/settings-integrations.png" alt="Settings Integrations" />
      <p align="center"><sub><b>IGDB &amp; Artwork Integrations</b></sub></p>
    </td>
  </tr>
</table>
</details>

---

## What's Implemented

### Console Shell & Input
- **Boot & Lock Screen Experience:** Custom startup screen timed to your startup audio, followed by a customizable lock screen (multiple clock styles, configurable clock placement, font sizing/weight, color picker, and custom unlock audio).
- **Controller + Keyboard First:** Native Windows **XInput** polling (`backend/xinput.py`) with rumble feedback, `LB`/`RB` top-tab switching, `RT` quick-mute for background audio, and full controller navigation across the Library and Settings.
- **Configurable Layouts:** Switch between Shelf, Grid, and List views, or move the game shelf to the top or bottom of the screen.

### PS5-Inspired Launch Lifecycle
- **Fullscreen Launch Screen (`GameLaunchScreen`):** Displays an optional per-game **Loading Image** (falling back to the Hero Image or an accent-tinted backdrop) with subtle motion and live launch phase status.
- **Windows Readiness Detection:** Tracks direct executables, `.lnk`/`.url` shortcuts, and `steam://` URIs through launcher handoffs using `psutil` and Win32 `EnumWindows` / `SendMessageTimeoutW` responsiveness checks before handing focus over to the game.
- **Silent Steam Handling:** When launching `steam://` URIs, Ascend starts `steam.exe -silent` in the background (if not already running) and minimizes Steam popup windows during pre-game initialization so Steam doesn't steal focus.
- **UAC & Failure Recovery:** Handles Windows `WinError 740` elevation via legitimate `ShellExecuteW(..., "runas")` prompts without crashing or logging fake sessions if permission is declined. Includes an **End Tracking** pill button on the sleep screen if a game ever exits without detection.

### Audio & Customization
- **Dedicated Sound Engine:** Separate audio channels with individual volume sliders in Settings for **Startup Sound**, **Lock Screen Unlock**, **Menu Navigation**, **Universal Background Audio**, and a **Per-Game Background Audio (Master)** multiplier.
- **In-App Audio Trimming:** Upload local audio files or paste URLs, and trim start/end points directly in Settings.

### Local Archive, Chronicle & Telemetry
- **SQLite Playtime & Session Tracking:** Process-tree tracking filters out common crash reporters, overlays, and web helpers so playtime stops cleanly when the game closes. Manual session logging also increments launch counts.
- **Chronicle, Telemetry & Profile:** Activity calendar, session history with notes/highlights, studio & genre breakdowns, playtime-vs-expected comparisons, and rotating profile insights.
- **Metadata & Artwork Search:** Out-of-the-box support for Steam, GOG, Wikipedia, and Wallhaven, plus optional local settings fields for your own IGDB/Twitch, SteamGridDB, and RAWG API keys.

### Platform Notes & Current Limitations
- **Windows-only system features:** XInput controller polling, `ShellExecuteW` UAC elevation, silent Steam launching, and Win32 window readiness detection are built for Windows (`win32`).
- **Windows UAC boundary:** Windows User Account Control prompts always render on the OS Secure Desktop and cannot be themed or bypassed by any application.

---

## Architecture

```mermaid
flowchart LR
    UI["React + TypeScript UI\n(Vite / Framer Motion)"] <-->|REST + WebSocket| API["FastAPI Server\n(backend/server.py)"]
    Shell["PyWebView Shell\n(run.py)"] -->|Hosts Localhost UI| UI
    API --> DB["SQLite Archive\n(data/ascend.db)"]
    API --> Launcher["GameLauncher\n(psutil + Win32 EnumWindows)"]
    API --> XInput["XInput Poller\n(ctypes XInput)"]
    API --> Media["Metadata & Artwork\n(Steam / GOG / IGDB / SGDB)"]
```

1. **`run.py`** starts the FastAPI backend on `127.0.0.1:47890` (or the next free port) and opens a fullscreen `pywebview` window pointing to it.
2. **`backend/server.py`** serves the built React frontend, media cache (`/media`), REST APIs, and a WebSocket (`/ws/status`) that streams live launch phases and XInput controller events.
3. **`backend/launcher.py`** manages game startup, silent Steam handling, Win32 window readiness detection, memory trimming during sleep mode, and automatic session recording into `data/ascend.db`.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite 6, Framer Motion, Lucide React |
| **Backend** | Python, FastAPI, Uvicorn, Pydantic, HTTPX, Pillow, `psutil` |
| **Desktop Shell** | PyWebView, Windows `ctypes` (Win32 `user32` / `shell32` / XInput) |
| **Database** | SQLite (`sqlite3`, local file at `data/ascend.db`) |

---

## Getting Started

### Prerequisites
- **Windows 10 / 11**
- **Python 3.11+**
- **Node.js 18+** and `npm`

### 1. Install Dependencies
```powershell
# Backend dependencies
pip install -r requirements.txt

# Frontend dependencies & production build
cd frontend
npm install
npm run build
cd ..
```

### 2. Run Ascend
```powershell
python run.py
```
On Windows, you can also launch via `Ascend.bat` or `Ascend.vbs`.

### Development Mode
Run the Vite dev server alongside the backend:
```powershell
# Terminal 1 (frontend HMR on :5173)
cd frontend
npm run dev

# Terminal 2 (backend + PyWebView pointed at Vite dev server)
python run.py --dev
```

### Running Tests
```powershell
python -m pytest tests/test_backend.py -v
```

---

## Project Structure

```text
Ascend/
├── backend/
│   ├── config.py        # Paths for data/, media cache, and frontend dist
│   ├── database.py      # SQLite schema, migrations, games, sessions, settings
│   ├── images.py        # Artwork search & local caching (Pillow accent extraction)
│   ├── launcher.py      # Launch lifecycle, Steam silent mode, Win32 window readiness
│   ├── metadata.py      # Steam, GOG, Wikipedia, and optional IGDB sync
│   ├── scanner.py       # Local folder scanner for installed game executables
│   ├── server.py        # FastAPI routes & WebSocket status/controller stream
│   └── xinput.py        # Windows XInput controller polling & rumble
├── frontend/
│   ├── public/audio/    # Default boot, unlock, ambient, and navigation audio
│   └── src/
│       ├── audio/       # ConsoleSoundEngine (BGM, per-game audio, SFX, trimming)
│       ├── components/  # Library, Chronicle, Telemetry, Profile, Settings, LaunchScreen
│       ├── input/       # Controller & keyboard navigation hooks
│       ├── api.ts       # Typed REST + WebSocket client
│       └── types.ts     # Shared TypeScript interfaces
├── docs/screenshots/    # Interface screenshots
├── tests/               # Backend FastAPI + SQLite + scanner test suite
├── requirements.txt     # Python dependencies
└── run.py               # Desktop entry point (FastAPI + PyWebView)
```

---

## Behind the Code

**Vibe-coded, but not vibe-abandoned.**

Ascend was built through a mix of curiosity, late-night iteration, and AI-assisted development. AI served as a fast coding collaborator throughout the build, while the product direction, console UX decisions, visual polish, and edge-case debugging (from Steam focus-stealing to Win32 window readiness and audio trimming) were driven and tested hands-on.

---

## License

No license file is currently included in this repository. All rights are reserved by the author unless a license is added.
