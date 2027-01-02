# AGENTS.md — PocketLore

PocketLore is a zero-build, offline-first vanilla Progressive Web App (PWA) for self-guided GPS audio walking tours, hosted as static files on GitHub Pages.

## Strict Rules

1. **Zero-build vanilla PWA only:** Keep PocketLore as plain HTML, CSS, and JavaScript hosted on GitHub Pages — **no npm, no bundlers, no transpilers, no external UI frameworks**.
2. **Protect offline caching and mobile layout:** Never break offline caching in `sw.js`, and never introduce horizontal overflow, off-screen clipping, or obscured fixed bars on mobile viewports (320px–430px portrait and landscape).
3. **Preserve core product pillars & schemas:** Preserve the existing **Stamp Book**, **Polaroid Trip Journal**, and **JSON Trip Pack** import/export/Magic Link structure unless explicitly asked to change them.
4. **Plan before editing core files:** Always present a short plan and wait for confirmation before editing `index.html` or `sw.js`.

---

## Repository Map

- `index.html` — Entire single-file app (inline CSS, HTML views/modals, embedded `DEFAULT_TRIPS`, and application JS; currently `v69`).
- `privacy.html` — Standalone Google Play–compliant Privacy Policy page (precached in `CORE_ASSETS`).
- `sw.js` — Service Worker handling precaching (`CACHE_NAME`), map tile caching (`TILE_CACHE`), on-demand MP3 caching (`AUDIO_CACHE`), and offline fetch strategies.
- `manifest.json` — PWA web app manifest (`start_url: "./index.html"`, standalone display, 512×512 icon).
- `icon.png` — 512×512 app icon, header badge, and completion medal centerpiece.
- `shinjuku-1.mp3` – `shinjuku-5.mp3` — Pre-recorded MP3 narration for the `shinjuku-demo` walk (cached on-demand into `AUDIO_CACHE`); all other built-in walks store MP3s in `audio/`.
- `banners/` — Local header & walk banner imagery (`banners/header-map.jpg` and `banners/chisinau.jpg` are precached; keep relative paths).

---

## Architecture Overview

### Views & UI Flow (all inside `index.html`)
- **Home Feed:** Header banner, horizontally scrollable filter bar (`Stamp Book`, `Trip Journal`, `All Cities`, dynamic city pills), first-timer `Welcome to PocketLore` guide card (`#welcomeNudge`), light/dark walk cards (dark + gold `COMPLETED` medal at 100%, with unclipped `⋮` action sheet `#walkCardMenuModal` supporting native Send Walk, offline QR Code `#walkQrModal`, Copy Link, Trip Journal, and deletion of all walks), and fixed bottom dock (`Create Your Walk`, `+ Add a Walk`).
- **Active Walk (`#walkView`):**
  - *Overview / Pack Setup (`#walkOverviewStage`):* Hero banner with estimated distance/duration, 5 interest lens toggles (spoken order), vertical stop timeline, and launchpad (`Start Guided GPS`, `Wander Mode`, `Demo Mode`, `Reset Pins`, `Save Map Offline`).
  - *Live Stage (`#walkLiveStage`):* Leaflet `1.9.4` map (Esri World Street Map tiles), numbered pins, dashed polyline, `Stops` drawer (with Reverse Route), focused stop card with 5 lenses (`tips`, `photo`, `history`, `funFact`, `food`), and fixed bottom audio bar.
  - *Battery & Field Utilities:* Three-gear adaptive GPS (Far Eco Poll >600m, Eco Cruise ≤500m, High-Accuracy Approach ≤160m), 45m proximity auto-trigger, Screen Wake Lock with 10-minute stationary auto-sleep, OLED Pocket Mode (`#oledPocketOverlay`), and 10,000-step (~7.5 km) hydration toast + Web Audio chime.
- **Audio Engine:** Plays stop MP3 (`stop.audio`) first; falls back to `window.speechSynthesis` TTS using `buildDirectionalAudioScript()` (respects reversed routes and enabled interest toggles).

### Core Pillars to Preserve
- **Stamp Book (Identity 1 — `#stampAlbumModal`):**
  - 3×5 paginated, touch-swipeable grid of procedurally generated scalloped gold-foil SVG medallions (`inferStampSpec`, `renderCollectibleStampSVG`).
  - Two stamps per walk: **Walk Completion** (100% stops visited) and **Hidden Mystery** (`mysteryPinIndex`, unlocks with Web Audio chime + `#stampCeremonyModal`).
  - Supports Stamp Inspector and 2× HiDPI Canvas PNG **Save** / **Share** export (`shareOrDownloadPngBlob`, with low-profile `PocketLore` watermark via `drawPocketLoreWatermark`).
- **Polaroid Trip Journal (Identity 2 — `#journalModal`):**
  - One unified journal page per walk (keyed by `trip.id`, with automatic `migrateJournalMetaToWalks` migration from legacy per-stop entries), showing earned walk/mystery stamps at top, handwritten `Caveat`-styled ruled notes, postmark date badge, and rotated washi-taped Polaroids.
  - Dual photo capture: **Snap & Auto-Save** (`capture="environment"`, downloads original + compresses ≤800px JPEG into IndexedDB) and **Pick from Gallery**.
  - Supports Lightbox + 2× HiDPI Canvas PNG sharing/saving for individual framed Polaroids and full vertical walk journal keepsakes (watermarked via `drawPocketLoreWatermark`), plus written notes export.
- **Walk Code, Share Link & Offline QR Structure:**
  - Accepts Walk Codes (including messy AI chat replies wrapped in `=== POCKETLORE WALK START ===` / `=== POCKETLORE WALK END ===`, markdown fences, smart quotes, or trailing commas), saved `.json` walk files, clipboard text, URL hash Share Links (`#walk=` short ID for built-ins, `#packz=` deflate-raw compressed or `#pack=` base64url for custom walks), native `Send Walk` Web Share sheet, and offline pure-JS ISO/IEC 18004 QR codes (`#walkQrModal`, with graceful >2,200-char Copy Link fallback).
  - Trip schema: `{ id, city, title, banner?, isDemo?, completedDate?, mysteryPinIndex?, stamp?: { mascot, prop, scenery, palette, secretTitle }, stops: [{ id, name, tag?, rating?, lat, lng, visited?, visitedDate?, audio?, script, menuHighlights?, tips?, photo?, history?, funFact?, food?, hydrationNote? }] }`.
  - Keep the **Create Your Walk** prompt enums (`mascot`, `prop`, `scenery`, `palette`) in sync with `renderKawaiiMascotSvg`, `renderStampPropSvg`, `renderStampScenerySvg`, and `STAMP_PALETTES`.
  - Preserve full backup/restore (which hydrates/re-stores IndexedDB Polaroids).

---

## Persistence & Offline Caching Conventions

- **Storage Keys (do not break backwards compatibility):**
  - `localStorage`: `pocketlore_trips_v33`, `pocketlore_journal_v30`, `pocketlore_walk_meters_v30`, `pocketlore_offline_maps_v53`, `pocketlore_tts_voice_v55`, `pocketlore_welcome_dismissed`, `pocketlore_welcome_dismissed_v44`, `pocketlore_install_dismissed_v59`, `pocketlore_deleted_demos`, `pocketlore_archived_keepsakes_v64`.
  - `IndexedDB`: `pocketlore_idb_v55` (object store `polaroids`) — Polaroid data URLs belong in IndexedDB, never in `localStorage`.
- **Service Worker (`sw.js`):**
  - `CACHE_NAME` is currently `pocketlore-v69` (keep aligned with the UI version pill and backup version in `index.html`).
  - `TILE_CACHE` (`pocketlore-tiles-v55`) and `AUDIO_CACHE` (`pocketlore-audio-v2`) are intentionally decoupled from `CACHE_NAME` so app shell updates do not wipe saved offline map tiles or cached MP3s; `verifyTripTilesInCache()` reconciles `pocketlore_offline_maps_v53` against Cache Storage if tiles are cleared manually.
  - Fetch strategies: Network-first for HTML navigations (`res.ok` only, with offline `./index.html` fallback), Cache-first on-demand into `AUDIO_CACHE` with HTTP `Range` (`206 Partial Content`) support for `.mp3` audio, Cache-first for map tiles (Esri/Carto/OSM) and Google Fonts, Stale-While-Revalidate for static assets.
- **Paths:** Always use relative paths (`./...` or `banners/...`) so the app works from a GitHub Pages repository subpath (e.g., `/pocketlore/`).

---

## Engineering & Review Checklist

- **Before editing `index.html` or `sw.js`:** Share a concise plan first.
- **Security/XSS:** Escape untrusted or imported trip/note text with `escapeHtml()` before injecting into `innerHTML`.
- **Mobile verification:** Check 320px–430px portrait and short landscape heights for fixed header/footer collisions, safe-area insets, modal scroll, and touch target sizing.
- **Offline verification:** Verify fresh install, offline reload, map fallback when offline, and audio fallback (MP3 + TTS) after any caching change.
