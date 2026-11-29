# MyMovieList v4.1.2 — Sign in with Google & Instant Navigation Speed

## What's new

- **Sign in with Google (Web, Desktop & Android):** secure PKCE Google OAuth
  login through your system browser on Windows & Android and sealed HttpOnly
  sessions on `myshelf.cloud`, sharing the exact same cloud library and account.
- **Instant SPA-Like Navigation & 60fps 3D Shelf:** live-DOM instant tab
  switching (`Home ↔ Library ↔ Settings`), persistent SQLite Home feed cache,
  background offline media warming, immutable static asset caching, and snappy
  60fps 3D Shelf book-opening physics.
- **Expanded TMDB Discovery Gateway:** full support for Popular Worldwide, Now
  Playing, Timeless Classics (`vote_average.gte`), and release-year search.

---

# MyMovieList v4.1.1 — Custom 3D Shelves, Atmospheric Genre Portals & Cinema Polish

## What's new

- **Custom 3D Shelves & Bookshelf Placement ("Rafları düzenle"):** create your
  own named physical 3D shelves, filter by shelf, and place/reorder films right
  on an illuminated interactive wooden bookshelf rack.
- **Full-Width Zero-Gap 3D Shelf (Desktop, Android & Web):** full-width spine
  packing eliminates the right-side gap on shelf rows while keeping smooth
  zero-flicker hover and open-book unfolding.
- **Atmospheric Film-Still Genre Portals & Personal Frequency Stage:** redesigned
  Explore (`Keşfet`) and Home (`Ana Sayfa`) genre portals with 12 iconic cinema
  stills, 35mm reel codes, diagonal light-sweep hover, and an illuminated
  rotating golden frequency dial card for For You recommendations.
- **Richer Home & Explore Pages:** fixed spotlight card hover contrast, sleeker
  6-column poster grid, 10 curated Home sections (Spotlight, Continue on Shelf,
  Watchlist Up Next, Trending, Popular Worldwide, Now Playing, Top Rated
  Classics, Highest Rated Gems, Genre Portals, Frequency Stage), and expanded
  Explore rails.
- **Profile-Integrated Favorite People & Upgraded Social Backdrop:** Favorite
  Directors and Actors now live right inside Profile (`/account?view=people`)
  with proper 3:4 portrait framing (`object-position: center 12%`), alongside
  full-bleed ambient backdrops across Social, Public Profiles, and a 2-column
  Bento Settings Control Room.
- **Fully Automatic Offline Artwork Cache & Clear Title Language Previews:**
  posters, backdrops, and portraits warm automatically in the background across
  your library, and the original vs. Turkish title/poster picker showcases bold
  side-by-side *Inception / Pulp Fiction* vs *Başlangıç / Ucuz Roman* posters.

---

# MyMovieList v4.1.0 — Cinema Spotlight, Offline Artwork & Unified 3D Shelf

## What's new

- **Cinema Spotlight Home Page (`/home`):** launches directly into an interactive
  4-film spotlight dock, instant TMDB search bar, quick library counters, recent
  films, and weekly trending picks.
- **Unified 3D Spatial Shelf (Desktop, Android & Web):** vivid poster-wrapped
  spines, true-color poster aura glow (`.shelf-color-aura`), anti-flicker row
  layout on rightmost Row-1 spines, and non-sticky hover/click behavior.
- **Original vs Turkish Film Titles & Posters ("The Godfather vs Baba"):**
  first-launch choice and persistent Settings toggle letting you keep original
  foreign titles & posters while Turkish films (*Dağ II*) always stay Turkish.
- **Offline-First Local Artwork Cache (Desktop & Android):** library posters,
  3D Shelf / Editorial backdrops, localized posters, and favorite people
  portraits download automatically into local device storage for instant loads
  and full offline access, with an offline cache status & download button in
  Settings.
- **Desktop Speed & Responsiveness:** SQLite WAL + per-request connection pool,
  Waitress 12 threads, cached ambient/tilt rendering, and instant in-place
  favorite/watched card toggles.
- **Upgraded Social & Public Showcases:** 6-column Stats-style vertical poster
  showcase, optional Favorite Directors, Favorite Actors, and Top Studios
  sections, and cleaner own-profile preview without redundant library badges.
- **Editorial Personal Notes Typography & Legal Transparency:** Georgia serif
  personal notes across Desktop/Android/Web, bilingual Terms of Use (`/terms`)
  and Privacy & Cookie Policy (`/privacy`), and signup consent checkbox.

---

# MyMovieList v4.0.0 — Obsidian Screening Room

## What's new

- **Obsidian Screening Room redesign (Desktop, Android & Web):** a full-bleed
  cinematic visual overhaul across Library, Explore, For You, Stats, Movie
  Details and Edit views with frosted obsidian glass, live ambient color bleed,
  35mm film grain, and instant command palette (`Ctrl+K` / `Cmd+K`).
- **Three cinema-grade library modes (`Editorial → 3D Shelf → Posters`):**
  - **Editorial (default):** full-bleed widescreen film scenes, borderless
    weightless controls, and full-card click-to-detail navigation.
  - **3D Spatial Shelf:** physical hardcover spines wrapped in each film's own
    poster artwork that unfold into full-bleed film scenes with automatic
    background TMDB backdrop caching.
  - **Poster Wall:** frameless 2:3 vertical posters with zero resting clutter
    and borderless hover credits.
- **Living Library Backdrop:** every visit illuminates the library with a
  rotating full-screen scene from your own favorited (`♥`) or `8+` rated films.
- **Full-Bleed Movie Detail & Edit Pages:** unified edge-to-edge film backdrop
  with frosted glass navigation chrome, compact inline rating + quick actions,
  and side-by-side Private Critic Vault & Synopsis layout.
- **Interactive Cinema Stats (`/stats`):** clickable 53-week watch heatmap
  with live day-title preview, glowing monthly wave chart, weekday equalizer
  meters, luminous crystal 6-axis genre radar, zero-void 10-tier rating ladder,
  35mm decade filmstrips with mini posters, 2×2 runtime cards, TMDB
  director/actor portraits, cached studio logos with watched film stacks, and a
  frosted-glass Screening Inspector poster modal.
- **Automatic Note Auto-Save (>40 characters):** long private notes auto-save
  safely after typing pauses, on blur, or before quick actions without touching
  ratings, watch status, dates or favorites.

## Updating

Release filenames for 4.0.0:

- **Windows:** `MyMovieList-v4.0.0-windows.zip`, containing
  `MyMovieList-v4.0.0.exe`. Close the previous app before replacing it.
- **Android:** `MyMovieList-4.0.0-android-beta.1.apk`, versionCode 13.
  Install the signed update over the previous app without uninstalling.
  The matching `.aab` is for Google Play submission.
- **macOS:** `MyMovieList-v4.0.0-macos-arm64-beta.dmg` for Apple Silicon, or
  `MyMovieList-v4.0.0-macos-x86_64-beta.dmg` for Intel. Build from the current
  commit through the macOS workflow, then replace the app in Applications.

Accounts remain optional. Saved libraries and account ownership keep their
existing data paths. Hosted Supabase migrations 001–008 are installed;
users need no API key or manual cloud setup.

## Türkçe

- **Obsidian Screening Room tasarımı (Masaüstü, Android ve Web):** Kütüphane,
  Keşfet, Sana Özel, İstatistikler, Film Detay ve Düzenleme sayfalarının tamamı
  buzlu obsidiyen cam, canlı ortam ışığı, 35mm film greni ve hızlı komut
  paletiyle (`Ctrl+K`) yenilendi.
- **Üç sinematik kütüphane modu (`Günlük → 3D Raf → Afişler`):**
  - **Günlük (varsayılan):** tam genişlik film sahnesi kartları, kutusuz
    saydam kontroller ve kartın her yerinden detay sayfasına geçiş.
  - **3D Raf:** her filmin kendi afişiyle kaplı 3D kitap sırtları ve açıldığında
    otomatik önbelleğe alınan geniş ekran film sahnesi.
  - **Afişler:** çerçevesiz 2:3 galeri afiş duvarı ve yalnızca üzerine gelince
    beliren kutusuz sinema aksiyonları.
- **Canlı Kütüphane Arkaplanı:** kütüphane her açıldığında yalnızca favori
  (`♥`) veya `8+` puanlı filmlerinden birinin geniş ekran sahnesiyle aydınlanır.
- **Boydan Boya Detay ve Düzenleme Sayfaları:** tek bütün tam ekran film
  sahnesi, buzlu cam yan menü/üst çubuk ve yan yana Notun & Özet düzeni.
- **İnteraktif Sinema İstatistikleri (`/stats`):** üzerine gelince film
  adlarını gösteren tıklanabilir ısı haritası, ışıklı aylık dalga grafiği,
  haftanın günleri ekolayzır sütunları, kristal altıgen tür radarı, 10
  basamaklı puan merdiveni, mini afişli 35mm on yıl şeritleri, 2×2 süre
  kartları, TMDB yönetmen/oyuncu portreleri, logolu stüdyo kartları ve her
  grafiğe tıklayınca açılan afişli Film İnceleyici penceresi.
- **40+ Karakter Otomatik Not Kaydı:** uzun kişisel notlar yazarken otomatik
  olarak yalnızca not alanını güncelleyerek güvenle kaydedilir.
