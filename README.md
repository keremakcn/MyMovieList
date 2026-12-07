<p align="center">
  <img src="static/branding/mymovielist-256.png" alt="MyMovieList logo" width="110">
</p>
<h1 align="center">MyMovieList</h1>
<p align="center"><strong>Your films. Your thoughts. Your space.</strong></p>
<p align="center">A personal movie library with a cinematic Home lobby, custom 3D shelves, discovery, personal recommendations, interactive cinema statistics, shareable showcases, and a private journal. No account or API key required.</p>
<p align="center"><a href="https://github.com/keremakcn/MyMovieList/releases/latest"><strong>Download</strong></a> · <a href="https://myshelf.cloud"><strong>Use on the Web</strong></a> · <a href="https://github.com/keremakcn/MyMovieList/releases">All releases</a></p>

**English** | [Türkçe](README.tr.md)

**Version 4.4.0 — Twitter-Style Cinema Feed, #Hashtags, Trends Rail, Emojis & GIPHY GIFs:** join a dedicated top-level **Feed** (`/feed` — left of Discover on Web, right under Library on Desktop & Android) where you can post free-form film questions with Turkish-aware `#hashtags`, curated cinema emojis, and link-only PG-13 GIPHY GIFs, or optionally attach any film as a rich cinematic poster + blurred backdrop card with a 1–10 rating, alongside a live **Trending Topics** & **Discussed Films** rail (`012_feed_topics_and_gifs.sql`), public movie reviews, blurred **Contains spoilers** curtain, **Report** and **Block user** controls across Web, Windows, and Android.

## Get started

Windows and Android `4.4.0` release packages build directly from this source. macOS packages build from the same shared `4.4.0` source.

**Windows — v4.4.0**

1. Download `MyMovieList-v4.4.0-windows.zip` from the release’s **Assets**.
2. Extract it and open `MyMovieList-v4.4.0.exe`. No Python installation is needed.
3. Search for a film and add it to your library. Discovery is ready without setup.

**Android — 4.4.0 beta.1**

Download `MyMovieList-4.4.0-android-beta.1.apk` (`versionCode 21`) from the release’s **Assets** (or upload the matching `.aab` to Google Play) and open it on your phone. Android 7.0 or newer, a 64-bit ARM device and a current Android System WebView are required. The Android app runs independently, keeps your library on the phone, caches artwork offline, and syncs privately with Windows and Web when you sign in with Google or email. Accounts remain optional. See [Android details](ANDROID.md).

**macOS — v4.4.0 beta**

Requires macOS 15 or later. Choose the `arm64` DMG for Apple Silicon (M-series) or `x86_64` for Intel, open it and drag MyMovieList to **Applications**. Version `4.4.0` includes the Twitter-style Cinema Feed with `#hashtags`, Trends Rail, Emojis & GIPHY GIFs (`012_feed_topics_and_gifs.sql`), Community Movie Reviews (`011_community_reviews.sql`), Home-first background pre-warming, double-buffered For You recommendations, dynamic Home search, the Cinema Spotlight Home page, Custom 3D Shelves, direct `myshelf.cloud` Google Sign-In, shared 3D profile showcases, interactive Cinema Stats, Letterboxd/IMDb import, automatic note auto-save, time-aware sync and packaged HTTPS certificates. Its DMGs build through the macOS workflow from this release source. These betas are not notarized by Apple. See [Mac build and installation details](MACOS.md).

## Web

[Use on the web](https://myshelf.cloud) — web PWA.

The MyShelf web app shares the exact same account and private library as the native apps: one-click **Sign in with Google**, email-first signup, per-entry IndexedDB storage, offline PWA support, automatic sync, profile avatars, 6-column & 3D Shelf public showcases, shared custom shelves, dynamic Open Graph cards and automatic long-note saving. Source and deployment details are in [WEB.md](WEB.md).

Per-field edit timestamps travel across Web, Windows, Android and macOS so newer competing edits win, independent changes merge cleanly, and legacy conflicts stay recoverable.

## Features

- **Cinema Spotlight Home (`/home`) & Live Dynamic Search:** launches into a 10-section personal cinema lobby with a 4-film Spotlight dock, live debounced search dropdown with poster/portrait thumbnails, **Continue on Shelf**, **Watchlist Up Next**, Trending, Popular Worldwide, Now Playing, Top Rated Classics, 12 atmospheric film-still **Genre Portals**, and the illuminated golden **Frequency Dial**.
- **Custom 3D Shelves & Three Library Modes (`Editorial → 3D Shelf → Posters`):** create up to **5 custom named shelves**, filter straight from the bottom shelf bar (`All shelves` + `+ New shelf`), and arrange films on an interactive wooden bookshelf rack. Switch seamlessly between full-bleed widescreen scenes (**Editorial**), full-width 60fps hardcover poster spines (**3D Shelf**), and a frameless 2:3 gallery (**Poster Wall**).
- **Direct Sign in with Google (`myshelf.cloud`):** one-click dark-glass Google sign-in from the top header, Sign in, and Create account screens on Web, Windows and Android — using PKCE and sealed HttpOnly sessions while keeping accounts 100% optional.
- **Public Showcases & Shared 3D Shelves (`myshelf.cloud/u/<username>`):** curate up to 6 **Chosen films** in a clean single-row 6-column poster grid (with a `[Posters | 3D Shelf]` switcher), optionally display selected **Shared Shelves** as interactive **3D Shelves**, and opt in to show Favorite Directors, Favorite Actors, and Top Studios — also visible inside your own **Profile → My Showcase** tab.
- **Home-First Pre-Warming, Double-Buffered For You & Instant Navigation:** Home paints first with prioritized hero artwork, then low-priority background pre-warming prepares Library, Explore rails, Cinema Stats, Social, and double-buffered **For You** recommendations (`0 ms` instant open with a pre-prepared next 24-film lookahead batch and smooth refresh transition), alongside live-DOM transitions, persistent SQLite Home feed caching, and automatic offline artwork caching.
- **Original vs. Turkish Titles & Instant Turkish Overviews:** choose whether foreign titles and posters stay original (*The Godfather* vs *Baba*) while actor/director filmographies, studio pages, search results, and For You cards display Turkish synopses right away — and Turkish productions (*Dağ*, *Dağ II*) always display their authentic Turkish titles and posters.
- **Interactive Cinema Stats (`/stats`):** explore your year in film with a clickable 53-week watch heatmap (with live day-title preview), monthly wave chart, weekday equalizer meters, 6-axis luminous crystal genre radar, 10-tier rating ladder, 35mm decade filmstrips with mini posters, 2×2 runtime cards, TMDB director/actor portraits, cached studio logos, a frosted-glass **Screening Inspector** modal for every chart element, and an on-device **1080×1350 Shareable Cinema Passport PNG** (zero private notes included).
- **Full-Bleed Movie Details & Dynamic Private Vault:** edge-to-edge film backdrops, inline 1–10 quick rating, Georgia serif personal notes with silent **>40-character auto-save**, and a dynamic vault seal that accurately reflects whether notes stay device-only or sync privately to your signed-in account.
- **Letterboxd & IMDb Import:** import `.zip` or `.csv` exports from Letterboxd or IMDb in **Settings** while preserving existing ratings and personal notes.
- **Explore, For You & Command Palette (`Ctrl+K` / `⌘K`):** browse expanded TMDB discovery rails and genre portals, tune between three personal discovery frequencies (**Close to my taste**, **A little discovery**, **Surprise me**), and jump anywhere with **Ctrl+K**.
- **English and Turkish interface:** first launch follows your device's UI language (Turkish or English fallback), changeable anytime in **Settings → Language**.

## Screenshots

Screenshots were captured directly from **v4.2.1** using a clean demo library (`@cinema_demo`) and live public catalog data. [View the Turkish interface](README.tr.md#ekran-görüntüleri).

### Home — Cinema Spotlight & Continue on Shelf

![MyMovieList v4.2.1 Cinema Spotlight Home page with 4-film dock, instant search, library counters and Continue on Shelf poster rail](screenshots/en/home.png)

### Your library — Custom 3D Shelves, Editorial & Poster Wall

![MyMovieList v4.2.1 3D Spatial Shelf with custom named shelves (All-Time Favorites, Midnight Sci-Fi), hardcover poster spines and ambient backdrop](screenshots/en/library-shelf.png)

<details>
<summary>Editorial scene cards and frameless Poster Wall modes</summary>

![MyMovieList v4.2.1 Editorial library with living ambient backdrop, custom shelf pills and full-bleed scene cards](screenshots/en/library.png)

![MyMovieList frameless 2:3 Poster Wall gallery](screenshots/en/library-posters.png)

</details>

### Public Profile Showcase & Shared 3D Shelves

![MyMovieList v4.2.1 Public Profile Showcase with 6-column single-row Chosen films, authentic Turkish poster for Dağ, and interactive Shared 3D Shelves](screenshots/en/public-profile.png)

### Interactive Cinema Stats

Every day on the heatmap, every wave node, radar vertex, rating tier, decade filmstrip and runtime card opens a poster-grid Screening Inspector — calculated locally with zero private notes exposed.

![MyMovieList Cinema Stats overview with completion ring, KPIs, archive milestones and interactive watch heatmap](screenshots/en/stats.png)

<details>
<summary>Genre Constellation Radar, 10-tier Rating Ladder, Portraits & Studio Logos</summary>

![Luminous crystal Genre Constellation Radar, 10-tier Rating Ladder and 35mm decade filmstrips](screenshots/en/stats-constellation.png)

![Most watched directors and actors with TMDB portraits, plus top studios with logos and watched film stacks](screenshots/en/stats-podium.png)

</details>

### Full-bleed movie details & private critic vault

![Full-bleed edge-to-edge movie detail page for Interstellar with inline rating, private note vault and synopsis](screenshots/en/movie-details.png)

### Explore & personal recommendations

![Explore page with Cinema Lobby spotlight and frameless 2:3 trending poster wall](screenshots/en/explore.png)

![For You personal recommendations with 3-mode discovery frequency dial and festival screening cards](screenshots/en/recommendations.png)

<details>
<summary>Filmmaker profiles, Social and optional Google / email account flows</summary>

![Christopher Nolan profile and chronological filmography](screenshots/en/director.png)

![MyMovieList Social with public showcases](screenshots/en/social.png)

![Sign-in screen with direct Sign in with Google, email/password login and account-free access](screenshots/en/sign-in.png)

![Account registration with email verification steps, Continue with Google and local-to-cloud copy diagram](screenshots/en/registration.png)

</details>

<details>
<summary>Phone layouts: library, explore, recommendations and stats</summary>

Responsive views of the shared interface at phone size (`390×844`) with the floating bottom dock.

<p align="center">
  <img src="screenshots/en/mobile-library.png" alt="English library at phone size" width="44%">
  <img src="screenshots/en/mobile-explore.png" alt="English explore at phone size" width="44%">
</p>
<p align="center">
  <img src="screenshots/en/mobile-recommendations.png" alt="English personal recommendations at phone size" width="44%">
  <img src="screenshots/en/mobile-stats.png" alt="English cinema stats at phone size" width="44%">
</p>

</details>

## Optional accounts and your profile

Keep using MyMovieList without an account, or sign in to take your private library across devices.

- **One-click Google Sign-In or Email:** sign in directly with **Google** via `myshelf.cloud`, or use the 4-step email flow (`email → verification code → unique username → password`). Password recovery verifies its code before asking for a new password.
- **Automatic sync:** your ratings, notes, favorites, custom shelves and watch status save locally first, then sync automatically when connected. You can pause sync anytime; pending edits stay safely on your device.
- **Keep your films when registering:** creating a new account automatically copies the films already saved on this device, with their notes, ratings, favorites and added order. Your original local copy remains on the device.
- **Separate libraries:** signing in to an existing account opens that account's library. You can copy your original local library from account settings while keeping existing account notes and ratings intact.
- **Your identity:** choose a display name and one of 16 bundled cat avatars. Your unique `@username` appears on your profile once chosen.
- **Your showcase & shared shelves:** select and order up to 6 **Chosen films** and optionally choose which of your custom shelves, favorite directors/actors, top studios, ratings and library counts to display. Sharing is off by default; when enabled, your address is `myshelf.cloud/u/<username>`.
- **Private notes:** film notes, email, custom manual films and the rest of your library never appear on public profile pages or shareable stats cards.

## Your thoughts stay yours

Not every reaction needs an audience. Write honestly without publishing your notes to a public profile. Your library, notes, ratings and favorites are saved on your device and are never uploaded to our discovery service or TMDB. If you use an optional account, your account library syncs privately through Supabase for your own devices only.

Recommendations and cinema statistics are computed on your device. Private notes are never analyzed or exported into stats cards.

Searches and catalog requests pass through `api.myshelf.cloud` to TMDB. Discovery and remote images need internet; saved library information and cached posters/backdrops remain available offline. Local storage is not encrypted.

**Mac updates preserve your library** in `~/Library/Application Support/MyMovieList`. Close the app before replacing it in Applications.

**Updates preserve your Windows library.** Close the app before replacing the EXE. Existing data remains in `%APPDATA%\MovieWatchlist`; the original folder name is retained for compatibility. Android data stays in private app storage; installing the signed update over the existing app preserves your library.

## Run from source

Python 3.12 recommended:

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements-desktop.txt
.\.venv\Scripts\python run_desktop.py
```

Build Windows with `.\scripts\build_release.ps1` and Android with `.\scripts\build_android.ps1 -Release`. See [release notes](RELEASE_NOTES.md), [QA results](QA_RESULTS.md), [recommendation design](RECOMMENDATIONS_DESIGN.md), [discovery design](DISCOVERY_DESIGN.md), [Android build instructions](ANDROID.md) and [discovery service setup](cloudflare/watchlist-api/README.md) for development details.

Developers: see [cloud setup](supabase/README.md) and [data portability](CLOUD_SYNC_DESIGN.md). Database migrations `001–010` enable accounts, Social, custom shelves, shared profile shelves and scale indexes. See [Social design and validation](SOCIAL_DESIGN.md).

## Credits

Movie data and images are provided by [TMDB](https://www.themoviedb.org). This product uses the TMDB API but is not endorsed or certified by TMDB.
