# MyMovieList v4.6.0 — 8 Full UI Languages & Twitter-Style Global Post Translation

## What's new

- **8 Full UI Languages (Web, Windows & Android):**
  - Full native translations across English (`EN`), Türkçe (`TR`), Español (`ES`), Deutsch (`DE`), Português (`PT`), Français (`FR`), Italiano (`IT`), and Svenska (`SV`) with automatic OS/browser detection and instant language switching.
  - Localized TMDB catalogs, `"The Godfather"` vs localized iconic film titles (`Baba`, `El padrino`, `Der Pate`, `O Poderoso Chefão`, `Le Parrain`, `Il padrino`, `Gudfadern`), native local classics preserved in original mode, and dedicated Local Cinema tabs in `/starter` for all 7 non-English languages.
- **Feed-First Welcome & First-Post Composer:**
  - New accounts land directly on the live Social Feed right after finishing signup & starter-film setup — seeing real community posts below while a non-blocking, glowing "Share your first post" inline composer greets them at the top with optional film/emoji/GIF attachments and single-tap public-profile opt-in.
- **Twitter-Style Cascading Post Translation & Global Cache (`021_post_translations.sql`):**
  - One-tap inline translation for community feed posts, movie reviews, and replies into any of the 8 UI languages with strict same-language hiding and `"Translated from …"` source badges.
  - Permanent 4-layer caching (Browser RAM → Cloudflare Edge → Supabase Global DB) so every post is translated once per target language and served instantly to all users.
- **Self-Service Account Deletion (`023_account_deletion.sql`, `/delete-account`):**
  - Dedicated `https://myshelf.cloud/delete-account` page and in-app **Settings → Delete account** across Web, Windows, and Android: immediately freezes and hides the account, gives a 30-day recovery window, and permanently erases all cloud data via daily Worker Cron (`studioakcan@gmail.com` fallback for manual requests with proof of ownership).
- **Cascading Multi-Provider GIF Search (`022_multi_gif_providers.sql`):**
  - Shared Cloudflare Edge caching (`trending` 15 min, searches 30 min) plus automatic `GIPHY (PG-13) → KLIPY (content_filter=medium)` failover on rate limits or errors, with strict CDN URL allowlisting and dynamic provider badges across Web, Windows, and Android.

## Updating (`v4.6.0`)

- **Windows:** `MyMovieList-v4.6.0-windows.zip`, containing `MyMovieList-v4.6.0.exe`. Close the previous app before replacing it.
- **Android:** `MyMovieList-4.6.0-android-beta.34.apk` & `MyMovieList-4.6.0-android-beta.34.aab` (`versionCode 58`).
- **Web:** Live on `https://myshelf.cloud` (`v4.6.0`).

## Türkçe (v4.6.0)

- **8 Tam Arayüz Dili (Web, Windows & Android):**
  - İngilizce, Türkçe, İspanyolca, Almanca, Portekizce, Fransızca, İtalyanca ve İsveççe için eksiksiz arayüz çevirileri, otomatik cihaz dili algılama ve tek tıkla dil değiştirici.
  - Tüm dillerde yerelleştirilmiş TMDB kataloğu, "The Godfather mı, Baba mı?" afiş/başlık seçimi ve `/starter` ekranında her dile özel yerel sinema sekmesi.
- **Akış Odaklı Karşılama & İlk Gönderi Kutusu:**
  - Yeni hesap açan kullanıcılar kayıt ve ilk film seçiminden sonra doğrudan canlı Akış sayfasına yönlendirilir; ekranı kapatan bir pencere yerine Akış'ın en üstündeki karşılama kutusuyla hem diğer kullanıcıların paylaşımlarını görür hem tek tıkla profilini herkese açıp ilk gönderisini paylaşabilir.
- **Twitter Tarzı Gönderi Çevirisi & Kalıcı Global Önbellek (`021_post_translations.sql`):**
  - Akış gönderileri, film yorumları ve yanıtlar için tek dokunuşla satır içi çeviri, aynı dilde çeviri butonunu gizleyen akıllı algılama ve `"İngilizceden çevrildi"` kaynak etiketi.
  - 4 katmanlı kalıcı önbellekleme sayesinde bir gönderi bir kez çevrildiğinde tüm kullanıcılara anında veritabanından servis edilir.
- **Self-Servis Hesap Silme (`023_account_deletion.sql`, `/delete-account`):**
  - Özel `https://myshelf.cloud/delete-account` sayfası ve Web, Windows, Android uygulama içi **Ayarlar → Hesabı sil** bölümü: hesabı anında dondurup gizler, 30 gün geri alma süresi tanır ve süre dolduğunda günlük otomatik Cron göreviyle tüm bulut verilerini kalıcı olarak siler (manuel talep için `studioakcan@gmail.com`).
- **Katmanlı GIF Arama Motoru (`022_multi_gif_providers.sql`):**
  - Tüm kullanıcılar arasında ortak Cloudflare Edge önbelleği (Trendler 15 dk, aramalar 30 dk) + limit dolduğunda otomatik `GIPHY (PG-13) → KLIPY (content_filter=medium)` geçişi ve Web, Windows, Android genelinde doğrulanmış CDN güvenliği.

---

# MyMovieList v4.5.0 — 3D Shelf Drag-to-Reorder, Freeform Bio, Country Flags & Android Welcome Tour

## What's new

- **Press-and-Hold 3D Shelf Drag-to-Reorder (Android, Desktop & Web):**
  - Press and hold (~320 ms) any spine in 3D Shelf view to lift, drag, and reorder your library or custom shelves with haptic feedback, edge auto-scroll, and instant `#001..#N` renumbering while keeping cloud `order_key` immutable.
- **Optional Freeform Profile Bio (`014_profile_bio.sql`):**
  - Add any short line, quote, or note (up to 160 characters) in Edit Profile; syncs across devices and displays on profiles and public `/u/*` showcases with community moderation and external link protection.
- **Optional Profile Country Flag Badges (`013_profile_country.sql`):**
  - Timezone-first automatic pre-selection during signup & Google setup (no IP/GPS permissions) with local SVG flags across profiles, `/u/*`, Social, Feed, and movie reviews.
- **Android First-Launch Welcome Walkthrough:**
  - New Android installs open a 4-slide swipeable Obsidian & Gold introduction (always skippable, persisted on-device, and replayable from Settings).
- **Live Cloud Sync & Mobile Polish:**
  - Newly synced cloud libraries, showcases, stats, posters, years, and backdrops update live in place without restarting.
  - Two-tap mobile 3D Shelf books (1st tap opens, 2nd tap opens details) and pixel-aligned mobile Sign-In & Title Language banner.

## Updating (`v4.5.0`)

- **Windows:** `MyMovieList-v4.5.0-windows.zip`, containing `MyMovieList-v4.5.0.exe`. Close the previous app before replacing it.
- **Android:** `MyMovieList-4.5.0-android-beta.1.apk` & `MyMovieList-4.5.0-android-beta.1.aab` (`versionCode 25`).
- **Web:** Live on `https://myshelf.cloud` (`v4.5.0`).

## Türkçe (v4.5.0)

- **3D Rafta Basılı Tutup Sürükleyerek Sıralama (Android, Masaüstü & Web):**
  - 3D Raf görünümünde herhangi bir kitabın sırtına ~0.3 sn basılı tutup sürükleyerek ana kütüphaneni ve özel raflarını istediğin sıraya dizebilirsin.
- **Serbest Profil Biyografisi (`014_profile_bio.sql`) & Ülke Bayrağı (`013_profile_country.sql`):**
  - Profil Düzenle ekranından 160 karaktere kadar istediğin herhangi bir söz, not veya cümleyi ve opsiyonel ülke bayrağını ekleyebilirsin.
- **Android İlk Açılış Tanıtımı:**
  - Uygulamayı ilk kez kuranlar için 4 slaytlık kaydırmalı tanıtım turu eklendi *(her zaman Atla butonu bulunur, Ayarlar'dan tekrar açılabilir)*.
- **Canlı Bulut Eşitleme & Mobil İyileştirmeler:**
  - Buluttan gelen kütüphane, afişler, yıllar ve istatistikler uygulamayı kapatıp açmadan canlı güncellenir; telefonda 3D raftaki kitaplar ilk dokunuşta açılır, ikinci dokunuşta detaya gider ve giriş + afiş dili kartları birebir hizalıdır.

---

# MyMovieList v4.4.1 — Profile Country Flags, Live Cloud Sync & Mobile 3D Shelf Polish

## What's new

- **Optional Profile Country Flag Badges (`013_profile_country.sql`):**
  - Timezone-first automatic pre-selection during signup & Google setup (no IP or GPS permissions — works even when device language differs from region) with crisp local SVG flags across profiles, `/u/*`, Social, Feed, and movie reviews.
- **Live Cloud Sync & Full Background Hydration:**
  - Newly synced cloud libraries, showcases, stats, posters, years, and backdrops now populate live in place without restarting the app or revisiting pages.
- **Mobile UI & Two-Tap 3D Shelf:**
  - Fixed narrow-screen profile hero and empty showcase layout stacking.
  - On touch screens, 1st tap opens a 3D Shelf book and 2nd tap opens the movie detail page (tap outside to close).

## Türkçe (v4.4.1)

- **Opsiyonel Profil Ülke Bayrağı (`013_profile_country.sql`):**
  - Kayıt ve Google ilk kurulumunda saat dilimi öncelikli otomatik seçim (IP/konum izni olmadan), Profil Düzenle'den istenildiği zaman değiştirilebilir/gizlenebilir SVG bayrak rozetleri.
- **Canlı Bulut Eşitleme & Tam Arka Plan Afiş/Yıl Dolumu:**
  - Yeni cihazda giriş yapıldığında kütüphane, vitrin, istatistikler, afişler ve yıllar uygulamayı kapatıp açmaya gerek kalmadan dinamik olarak canlı yüklenir.
- **Mobil Profil Düzeni & 2-Dokunuşlu 3D Raf:**
  - Mobil profil başlığındaki harf kayması ve buton taşması giderildi.
  - Telefonda 3D raftaki kitaplara ilk dokunuş kitabı açar, ikinci dokunuş film detay sayfasına gider.

---

# MyMovieList v4.4.0 — Twitter-Style Cinema Feed, #Hashtags, Trends Rail, Emojis & GIPHY GIFs

## What's new

- **Twitter-Style Cinema Feed (`/feed`, top-level navigation across Web, Desktop & Android):**
  - Promoted **Feed** to top-level navigation (left of **Discover** on Web; directly under **Library** on Desktop & Android).
  - **Optional film attachment:** ask cinema questions or start discussions freely without picking a film (*"What should I watch tonight? 🍿 #recs"*), or expand **Add film** to attach any TMDB film with a rich cinematic poster + blurred backdrop embed card and optional 1–10 rating.
  - **`#Hashtags` & Live Trends Rail (`012_feed_topics_and_gifs.sql`):** Turkish-aware `#hashtag` extraction (up to 4 tags/post, moderated, GIN-indexed), clickable `#tag` pills, automatic topic mood styling on film-less posts, and a sticky right-hand **Trending Topics** + **Discussed Films** rail (with a horizontal mobile chip bar) showing real non-zero post counts.
  - **Curated Cinema Emoji Picker & Verified PG-13 GIPHY GIF Picker:** zero-dependency 36-emoji popover for both posts and replies, plus link-only GIPHY GIF search (zero file storage, proxied via Cloudflare Worker with PG-13 safety).
- **Library Click Performance & SPA Pre-Warming:**
  - Eliminated Desktop Library click stutter by pre-warming `/`, deferring below-the-fold cards with `content-visibility: auto`, and preserving instant transitions.

## Updating

Release filenames for `4.4.0`:

- **Windows:** `MyMovieList-v4.4.0-windows.zip`, containing
  `MyMovieList-v4.4.0.exe`. Close the previous app before replacing it.
- **Android:** `MyMovieList-4.4.0-android-beta.1.apk`, `versionCode 21`.
  Install the signed update over the previous app without uninstalling.
  The matching `.aab` is ready for Google Play submission.
- **Web:** live at [https://myshelf.cloud](https://myshelf.cloud).
- **Database migrations:** apply `supabase/migrations/012_feed_topics_and_gifs.sql`.

## Türkçe (v4.4.0)

- **Twitter Tarzı Sinema Akışı (`/feed`, Web, Masaüstü ve Android’de ana menüde):**
  - **Akış**, Web’de **Keşfet**’in soluna; Masaüstü ve Android’de **Kütüphane**’nin hemen altına alındı.
  - **İsteğe bağlı film ekleme:** Film seçmeden de öneri isteyip sinema sohbeti başlatabilir veya **Film ekle** ile bulanık arka planlı, afişli ve puanlı zengin sinematik film kartı iliştirebilirsin.
  - **`#Etiketler` ve Canlı Trendler Paneli (`012_feed_topics_and_gifs.sql`):** Türkçe uyumlu `#etiket` desteği, tıklanabilir etiketler, filmsiz paylaşımlar için otomatik konu rozetleri ve yalnızca gerçek gönderisi olan başlıkları paylaşım sayısıyla gösteren **Konuşulan Konular / Konuşulan Filmler** sağ paneli (mobilde yatay şerit).
  - **Emoji ve Doğrulanmış GIPHY GIF Seçici:** Gönderi ve yanıtlarda 36 sinema/tepki emojisi + 0 MB depolama kullanan yalnızca link tabanlı PG-13 GIPHY GIF arama.
- **Kütüphane Geçiş Performansı:** Masaüstü ve Android’de Kütüphane geçişindeki donmalar giderildi ve arka plan ısıtması iyileştirildi.

---

# MyMovieList v4.3.0 — Community Reviews, Social Feed, Spoiler Curtain & UGC Safety

## What's new

- **Public Community Movie Reviews (Web, Desktop & Android):**
  any signed-in member with a `@username` can publish **1 editable/deletable
  review per film** directly below the movie details page (with an optional
  **1–10 rating picker**, blurred **Contains spoilers** reveal curtain, **♡ likes**,
  and 1-level replies). Your personal library note vault stays 100% private and
  separate.
- **Opt-In Social Feed (`Social → Feed`):**
  check **“Also share to Social feed”** (off by default) to highlight a film
  review on the new Social Feed tab. Each film can be shared to the feed at most
  once (with a 5-different-films/day anti-spam limit). Feed post authors can
  remove replies left under their feed post, while detail-page replies remain
  deletable only by their own author.
- **Google Play UGC-Compliant Moderation, Report & Block Controls (`011_community_reviews.sql`):**
  - **Narrow red-line filter (TR/EN):** blocks hate speech, threats, severe
    sexual/family abuse, external spam links, and repetition spam while leaving
    normal film criticism and character-directed cinema slang untouched.
  - **Smart community reporting:** reporting hides content for the reporter
    immediately; **3 independent `unmarked_spoiler` reports** automatically blur
    the post as a spoiler, while **3 abuse/hate/spam reports** automatically
    hide it into the admin moderation queue.
  - **Block & unblock users:** block any `@username` from any review or reply
    menu (`⋯`) to hide all of their posts across every device, and manage
    blocked accounts anytime in **Profile / Settings**.
  - **First-post Community Guidelines consent** and updated Terms of Use.

## Updating

Release filenames for `4.3.0`:

- **Windows:** `MyMovieList-v4.3.0-windows.zip`, containing
  `MyMovieList-v4.3.0.exe`. Close the previous app before replacing it.
- **Android:** `MyMovieList-4.3.0-android-beta.1.apk`, `versionCode 20`.
  Install the signed update over the previous app without uninstalling.
  The matching `.aab` is ready for Google Play submission.
- **Web:** live at [https://myshelf.cloud](https://myshelf.cloud).
- **Database migrations:** apply `supabase/migrations/011_community_reviews.sql`.

## Türkçe (v4.3.0)

- **Herkese Açık Film Yorumları (Web, Masaüstü ve Android):**
  `@kullanıcı adı` almış herkes film detay sayfasının altında **film başına
  düzenlenebilir/silinebilir 1 yorum** bırakabilir (isteğe bağlı **1–10 puan
  seçici**, bulanık **Spoiler içerir** perdesi, **♡ beğeni** ve tek seviye alt
  cevaplar). Kütüphanendeki özel not kasası tamamen ayrı ve gizli kalır.
- **İsteğe Bağlı Sosyal Akış (`Sosyal → Akış`):**
  Yorum yazarken **"Sosyal akışta da paylaş"** kutucuğu (varsayılan kapalı)
  işaretlenirse paylaşım yeni Akış sekmesinde görünür. Aynı film akışa en fazla
  1 kez paylaşılır (farklı filmler için günde max 5 film). Akış paylaşımlarının
  altındaki yanıtları paylaşım sahibi de silebilir; film detay sayfasındaki
  yanıtları yalnızca yanıtı yazan silebilir.
- **Google Play UGC Uyumlu Moderasyon, Şikayet ve Engelleme (`011_community_reviews.sql`):**
  - **Dar kırmızı çizgi filtresi (TR/EN):** nefret söylemi, tehdit, ağır
    hakaret/istismar, dış reklam linkleri ve spam engellenir; sinema eleştirisi
    ve kurgusal karakterlere yönelik sıradan argo serbest bırakılır.
  - **Akıllı şikayet sistemi:** şikayet edilen içerik bildirene anında gizlenir;
    **3 farklı işaretsiz spoiler bildiriminde** yorum otomatik bulanıklaştırılır,
    **3 farklı nefret/hakaret/spam bildiriminde** otomatik gizlenip moderasyon
    kuyruğuna alınır.
  - **Kullanıcı engelleme:** her yorum/yanıttaki `⋯` menüsünden kullanıcı
    engellenebilir, **Profil / Ayarlar** altından engel kaldırılabilir.
  - İlk paylaşımda Topluluk Kuralları onayı ve güncellenen Kullanım Şartları.

---

# MyMovieList v4.2.2 — Home-First Pre-Warming, Double-Buffered For You & Mobile Polish

## What's new

- **Home-First Background Pre-Warming (Web, Desktop & Android):**
  Home always loads first with prioritized hero artwork (`fetchpriority="high"`).
  Once the initial view finishes painting, Library, Explore rails, Cinema Stats,
  Social, and For You warm quietly in the background at low priority so tab
  switching feels near-instant.
- **Double-Buffered "For You" Recommendations & Web Synopses:**
  opening **For You** renders immediately from the local cache (`0 ms`), while
  the next 24-film candidate batch is prepared silently in the background.
  Clicking **New suggestions** swaps in the pre-prepared picks after a brief,
  natural refresh animation (`~550 ms`), skips redundant `tr-TR` title fetches
  in Original Title mode, and displays full film synopses on Web cards too.
- **Refreshed Mobile Interface (Web & Android):**
  compact single-row glass header (`52px`, zero horizontal overflow on small
  phones), side-by-side hero actions, and a 5-icon frosted bottom dock.

## Updating

Release filenames for `4.2.2`:

- **Windows:** `MyMovieList-v4.2.2-windows.zip`, containing
  `MyMovieList-v4.2.2.exe`. Close the previous app before replacing it.
- **Android:** `MyMovieList-4.2.2-android-beta.1.apk`, `versionCode 19`.
  Install the signed update over the previous app without uninstalling.
  The matching `.aab` is ready for Google Play submission.
- **Web:** live at [https://myshelf.cloud](https://myshelf.cloud).

## Türkçe (v4.2.2)

- **Ana Sayfa Öncelikli Arka Plan Ön-Yükleme (Web, Masaüstü ve Android):**
  Uygulama ve web sitesi açılırken öncelik tamamen Ana Sayfa'ya verilir; ilk
  ekran oturduktan sonra Kütüphane, Keşfet şeritleri, İstatistikler, Sosyal ve
  Sana Özel düşük öncelikle arkada hazırlanarak sekmeler arası geçiş hızlandırılır.
- **Çift Tamponlu "Sana Özel" Öneri Motoru ve Web Film Konuları:**
  **Sana özel** sekmesi yerel önbellekten anında (`0 ms`) açılır; bir sonraki
  24 filmlik havuz ve sıradaki öneri paketi arkada sessizce hazırlanır. **Yeni
  öneriler** butonunda kısa ve doğal bir yenileme animasyonuyla (`~550 ms`)
  hazır paket gelir; Orijinal Başlık modunda gereksiz `tr-TR` başlık sorguları
  atlanır ve Web kartlarında artık filmlerin konuları da görünür.
- **Yenilenen Mobil Arayüz (Web ve Android):**
  Tek satırlı kompakt cam üst bar (`52px`, dar ekranlarda sıfır taşma), yan yana
  ana butonlar ve 5 ikonlu alt navigasyon çubuğu.

---

# MyMovieList v4.2.1 — Dynamic Home Search & Instant Turkish Filmography Overviews

## What's new

- **Dynamic Home Search & Clean Focus Styling (Desktop, Android & Web):**
  removed the redundant inner focus outline inside the Home search bar and added
  a debounced live search dropdown with instant poster/portrait thumbnails and
  full keyboard navigation (`↑`/`↓`/`Enter`/`Esc`).
- **Instant Turkish Film Overviews on Person, Studio & Search Pages:**
  when using Turkish UI with Original titles, person filmographies (e.g. actor &
  director pages), studio pages, and search results now fetch `tr-TR` overviews
  and biographies in parallel so every film description appears in Turkish on
  the very first visit while keeping original titles and posters.

## Updating

Release filenames for `4.2.1`:

- **Windows:** `MyMovieList-v4.2.1-windows.zip`, containing
  `MyMovieList-v4.2.1.exe`. Close the previous app before replacing it.
- **Android:** `MyMovieList-4.2.1-android-beta.1.apk`, `versionCode 18`.
  Install the signed update over the previous app without uninstalling.
  The matching `.aab` is ready for Google Play submission.
- **Web:** live at [https://myshelf.cloud](https://myshelf.cloud).

## Türkçe (v4.2.1)

- **Ana Sayfada Canlı Dinamik Arama ve Temiz Odak Görünümü (Masaüstü, Android ve Web):**
  Ana sayfa arama çubuğuna tıklayınca oluşan ekstra iç kutu kaldırıldı; yazarken
  afiş ve portre görselleriyle anında sonuç açan dinamik arama eklendi.
- **Oyuncu, Stüdyo ve Arama Sayfalarında Anında Türkçe Film Özetleri:**
  Arayüz Türkçe, film adları Orijinal moddayken artık oyuncu/yönetmen, stüdyo ve
  arama sayfalarındaki tüm film açıklamaları ve biyografiler ilk açılışta doğrudan
  Türkçe gelir; yabancı film adları ve afişleri orijinal kalır.

---

# MyMovieList v4.2.0 — Direct Google Sign-In, Shared 3D Shelves & Cinema Polish

## What's new

- **Direct `myshelf.cloud` Sign in with Google & Profile Onboarding (Web, Desktop & Android):**
  secure PKCE Google OIDC sign-in with dark-glass Google buttons across the top
  header, Sign in, and Create account flows — redirecting cleanly through
  `myshelf.cloud` with sealed HttpOnly sessions on Web and system-browser loop
  back on Windows & Android. First-time Google sign-ins now prompt for a unique
  `@username`, display name, and avatar right away while returning accounts go
  straight into their library.
- **Shared 3D Shelves on Public Profiles & Own Showcase (`010_showcase_shelves.sql`):**
  opt in to showcase selected custom shelves on `myshelf.cloud/u/<username>` and
  in your own **Profile → My Showcase** preview. **Chosen films** open in a
  balanced **6-column single-row Poster grid** (with a `[Posters | 3D Shelf]`
  switcher) while **Shared Shelves** render as interactive **3D Shelves** (with
  their own `[3D Shelf | Posters]` toggle), alongside opt-in Favorite Directors,
  Favorite Actors, and Top Studios.
- **Custom Shelves Polish (Up to 5 Shelves & Complete 3D Shelf Display):**
  create up to 5 named custom shelves right from the Library shelf bar
  (`All shelves` / `Tüm raflar` + `+ New shelf`). Fixed 3D Shelf missing Page-2
  shelf items and multi-shelf clone preservation across window resizes so every
  film on every shelf always displays accurately.
- **Instant SPA-Like Navigation & Zero-Flicker Library Transitions:** live-DOM
  instant tab switching (`Home ↔ Library ↔ Settings`), in-place patching of
  library filter tabs and counters to eliminate sliding-pill flicker, persistent
  SQLite Home feed cache, background offline media warming, and snappy 60fps
  3D Shelf physics.
- **Authentic Turkish Posters for Turkish Films (`original_language == 'tr'`):**
  Turkish productions (e.g. *Dağ*, *Dağ II*) now consistently fetch and render
  their authentic Turkish posters across Library, 3D Shelf, Public Profiles, and
  Web — even in `original` title mode.
- **Dynamic Private Note Vault Seal:** movie detail & edit note footers now
  accurately indicate whether personal notes stay device-only or sync privately
  to your signed-in account, and never publish publicly.
- **Expanded TMDB Discovery Gateway:** full support for Popular Worldwide, Now
  Playing, Timeless Classics (`vote_average.gte`), and release-year search.

## Updating

Release filenames for `4.2.0`:

- **Windows:** `MyMovieList-v4.2.0-windows.zip`, containing
  `MyMovieList-v4.2.0.exe`. Close the previous app before replacing it.
- **Android:** `MyMovieList-4.2.0-android-beta.1.apk`, `versionCode 17`.
  Install the signed update over the previous app without uninstalling.
  The matching `.aab` is ready for Google Play submission.
- **Web:** live at [https://myshelf.cloud](https://myshelf.cloud) and public
  profiles at `https://myshelf.cloud/u/<username>`.
- **Database migrations:** `001–010` (including `010_showcase_shelves.sql`).

## Türkçe (v4.2.0)

- **Doğrudan `myshelf.cloud` Google ile Giriş ve Profil Kurulumu (Web, Masaüstü ve Android):**
  üst çubuk, Giriş yap ve Hesap oluştur ekranlarında koyu cam Google düğmeleriyle
  tek tıkla güvenli PKCE girişi. Google ile ilk kez giriş yapan kullanıcılardan
  anında benzersiz `@kullanıcı_adı`, görünen ad ve avatar seçimi istenir; mevcut
  hesaplar doğrudan kütüphaneye geçer.
- **Herkese Açık Profilde ve Kendi Vitrininde Sergilenen 3D Raflar:**
  **Seçtiği filmler** dengeli tek satır 6 sütun afiş düzeniyle (`[Afişler | 3D Raf]`
  seçeneğiyle), **Sergilenen Raflar** ise interaktif **3D Raf** görünümüyle
  (`myshelf.cloud/u/<kullanıcı_adı>` ve **Profil → Vitrinim**) sunulur. Favori
  yönetmen/oyuncular ve stüdyolar isteğe bağlı olarak sergilenebilir.
- **Özel Raflar ve Eksiksiz 3D Raf Görünümü:** kütüphane alt raf çubuğundan
  (`Tüm raflar` + `+ Yeni raf`) 5 adede kadar özel raf oluşturma; 2. sayfada
  kalan veya birden fazla rafta yer alan filmlerin 3D Raf'ta eksiksiz görünmesi.
- **Anlık Sayfa Geçişi ve Titreşimsiz Sekmeler:** canlı DOM sayfa geçişleri ve
  kütüphane sekmeleri arasında kayan seçici animasyonunu bozmayan yerinde
  güncelleme.
- **Türk Filmleri İçin Gerçek Türkçe Afişler:** *Dağ* gibi Türk yapımları
  orijinal isim modunda bile özgün Türkçe afişleriyle görünür.
- **Dinamik Özel Not Kasası Bilgisi:** not alanı altı artık hesabın bulutta
  eşitlenip eşitlenmediğini net ve çelişkisiz şekilde gösterir.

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
