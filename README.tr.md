<p align="center">
  <img src="static/branding/mymovielist-256.png" alt="MyMovieList logosu" width="110">
</p>
<h1 align="center">MyMovieList</h1>
<p align="center"><strong>Filmlerin, düşüncelerin, sana ait bir alan.</strong></p>
<p align="center">Sinematik Ana Sayfa lobisi, özel 3D raflar, film keşfi, kişisel öneriler, interaktif sinema istatistikleri, paylaşılabilir vitrinler ve özel bir film günlüğü. Hesap açman veya API anahtarı ayarlaman gerekmez.</p>
<p align="center"><a href="https://github.com/keremakcn/MyMovieList/releases/latest"><strong>İndir</strong></a> · <a href="https://myshelf.cloud"><strong>Web’de Kullan</strong></a> · <a href="https://github.com/keremakcn/MyMovieList/releases">Tüm sürümler</a></p>

[English](README.md) | **Türkçe**

**Sürüm 4.4.0 — Twitter Tarzı Sinema Akışı, #Etiketler, Trendler Paneli, Emoji ve GIPHY GIF Desteği:** Web’de Keşfet’in solunda, Masaüstü ve Android’de Kütüphane’nin hemen altında yer alan **Akış (`/feed`)** bölümünde film seçmeden de `#etiket`, emoji ve link tabanlı PG-13 GIPHY GIF’lerle sinema sohbeti başlatabilir ya da istediğin filmi bulanık arka planlı afiş kartı ve 1–10 puanla paylaşabilirsin; canlı **Konuşulan Konular / Konuşulan Filmler** paneli (`012_feed_topics_and_gifs.sql`), film detay yorumları, bulanık **Spoiler içerir** perdesi, uygulama içi **Şikayet Et** ve **Kullanıcıyı Engelle** araçlarıyla birlikte.

## Başlarken

Windows ve Android `4.4.0` sürüm paketleri doğrudan bu kaynaktan derlenir. macOS paketleri de aynı `4.4.0` kaynağını paylaşır.

**Windows — v4.4.0**

1. Sürüm sayfasının **Assets** bölümünden `MyMovieList-v4.4.0-windows.zip` dosyasını indir.
2. Arşivi çıkar ve `MyMovieList-v4.4.0.exe` dosyasını aç. Python kurman gerekmez.
3. Bir film arayıp kütüphanene ekle. Keşif için ek ayar gerekmez.

**Android — 4.4.0-android-beta.1**

**Assets** bölümünden `MyMovieList-4.4.0-android-beta.1.apk` (`versionCode 21`) dosyasını indirip telefonunda aç (Play Store için eşleşen `.aab` paketi de derlenir). Android 7.0 veya üzeri, 64 bit ARM cihaz ve güncel Android System WebView gerekir. Android uygulaması kendi başına çalışır, kütüphaneni ve afiş önbelleğini telefonda saklar; Google veya e-posta ile giriş yaparsan hesap kütüphaneni Windows ve Web ile özel olarak eşitler. Hesap açmak isteğe bağlıdır. [Android ayrıntıları](ANDROID.md).

**macOS — v4.4.0 beta**

macOS 15 veya üzeri gerekir. Apple Silicon (M serisi) için `arm64`, Intel için `x86_64` DMG'yi seç; açıp MyMovieList'i **Applications** klasörüne taşı. `4.4.0` kaynakları Twitter tarzı Sinema Akışı, `#etiketler`, Trendler paneli, Emoji ve GIPHY GIF desteğini (`012_feed_topics_and_gifs.sql`), Topluluk Yorumlarını (`011_community_reviews.sql`), Ana Sayfa öncelikli ön-yüklemeyi, çift tamponlu Sana Özel önerilerini, canlı dinamik aramayı, Sinematik Ana Sayfa lobisini, Özel 3D Rafları, doğrudan `myshelf.cloud` Google girişini, sergilenen 3D profil raflarını, interaktif sinema istatistiklerini, Letterboxd/IMDb içe aktarmayı, otomatik not kaydını, zamanlı eşitlemeyi ve paketlenmiş HTTPS sertifikalarını içerir. DMG dosyaları bu sürümden macOS iş akışıyla derlenir; bu betalar Apple tarafından noterlenmemiştir. [Mac derleme ve kurulum ayrıntıları](MACOS.md).

## Web

[Web’de kullan](https://myshelf.cloud) — web PWA.

MyShelf web sürümü uygulamayla aynı hesabı ve özel kütüphaneyi kullanır: tek tıkla **Google ile giriş**, e-postayla başlayan kayıt akışı, kayıt bazlı IndexedDB depolama, çevrimdışı PWA desteği, otomatik eşitleme, profil avatarları, tek satır 6 sütun & 3D Raf vitrinleri, sergilenen özel raflar, dinamik Open Graph kartları ve otomatik uzun not kaydı. Kurulum ayrıntıları [WEB.md](WEB.md)'de.

Alan bazında değişiklik zamanları Web, Windows, Android ve macOS arasında taşınır; güncel değişiklik seçilir, bağımsız düzenlemeler birleştirilir ve eski çakışmalar kurtarılabilir tutulur.

## Neler yapabilirsin?

- **Sinematik Ana Sayfa Lobisi (`/home`) ve Canlı Dinamik Arama:** 4 filmlik Vizyon vitrini, yazarken afiş ve portrelerle anında açılan dinamik arama, **Rafına Devam Et**, **Sıradaki İzleme Listesi**, Trendler, Dünyada Popüler, Vizyondakiler, Zamansız Klasikler, 12 film kareli **Tür Portalları** ve altın **Frekans Kadranı** ile 10 bölümlük kişisel sinema girişi.
- **Özel 3D Raflar ve Üç Kütüphane Modu (`Günlük → 3D Raf → Afişler`):** en fazla **5 özel isimli raf** oluştur, alt raf çubuğundan (`Tüm raflar` + `+ Yeni raf`) anında filtrele ve filmleri ışıklı ahşap kitaplık düzenleyicide sürükleyip sırala. Geniş ekran film sahneleri (**Günlük**), tam genişlik 60fps 3D kitap sırtları (**3D Raf**) ve çerçevesiz 2:3 galeri (**Afişler**) arasında akıcı geçiş yap.
- **Doğrudan Google ile Giriş (`myshelf.cloud`):** Web, Windows ve Android’de üst çubuk, Giriş yap ve Hesap oluştur ekranlarından tek tıkla koyu cam Google girişi — PKCE ve güvenli HttpOnly oturumlarla, hesap zorunluluğu olmadan.
- **Herkese Açık Vitrin ve Sergilenen 3D Raflar (`myshelf.cloud/u/<kullanıcı_adı>`):** en fazla 6 **Seçtiği film**i tek satır 6 sütunlu afiş görünümünde (ve `[Afişler | 3D Raf]` geçişiyle) sergile; istediğin özel rafları interaktif **3D Raf** olarak profiline ekle; ayrıca Favori Yönetmenler, Favori Oyuncular ve En Çok İzlenen Stüdyoları isteğe bağlı olarak aç — kendi **Profil → Vitrinim** ekranında da anında gör.
- **Ana Sayfa Öncelikli Ön-Yükleme, Çift Tamponlu Sana Özel ve Anlık Geçişler:** Ana Sayfa öncelikli görsellerle önce yüklenir, ardından Kütüphane, Keşfet şeritleri, İstatistikler, Sosyal ve çift tamponlu **Sana Özel** (`0 ms` açılış, arkada hazırlanan sonraki 24 filmlik havuz ve doğal yenileme animasyonu) düşük öncelikle hazırlanır; canlı DOM geçişleri, kalıcı SQLite önbelleği ve çevrimdışı afiş önbelleğiyle birlikte.
- **Orijinal / Türkçe İsimler ve Anında Türkçe Film Özetleri:** yabancı filmleri orijinal adları ve afişleriyle (*The Godfather* veya *Baba*) izlerken bile oyuncu/yönetmen, stüdyo, arama ve Sana Özel kartlarında Türkçe film konuları anında görünür — Türk yapımları (*Dağ*, *Dağ II*) her modda özgün Türkçe isimleri ve Türkçe afişleriyle gelir.
- **İnteraktif Sinema İstatistikleri (`/stats`):** 53 haftalık tıklanabilir izleme ısı haritası (üzerine gelince o gün izlenen filmleri anlık gösterir), aylık dalga grafiği, haftanın günleri ekolayzır sütunları, altıgen kristal tür radarı, 10 basamaklı puan merdiveni, mini afişli 35mm on yıl şeritleri, 2×2 film süresi kartları, TMDB yönetmen/oyuncu portreleri, önbellekli stüdyo logoları, her grafiğe tıklayınca açılan **Film İnceleyici** penceresi ve cihazda üretilen **1080×1350 Sinema Pasaportu PNG** (kişisel notlar asla dahil edilmez).
- **Boydan Boya Film Detayı ve Dinamik Özel Not Kasası:** tam ekran film sahnesi, satır içi 1–10 hızlı puanlama, Georgia serif not tipografisi, **40+ karakter otomatik not kaydı** ve notların yalnızca cihazda mı yoksa özel bulut hesabında mı saklandığını doğru gösteren dinamik kasa mührü.
- **Letterboxd ve IMDb İçe Aktarma:** Letterboxd (`.zip`/`.csv`) veya IMDb (`.csv`) geçmişini **Ayarlar** üzerinden mevcut notlarını ve puanlarını bozmadan kütüphanene aktar.
- **Keşfet, Sana Özel ve Komut Paleti (`Ctrl+K` / `⌘K`):** genişletilmiş TMDB keşif şeritlerini ve tür portallarını gez, 3 modlu keşif frekans kadranıyla (**Zevkime yakın**, **Biraz keşif**, **Beni şaşırt**) kişisel öneriler al ve her yerden **Ctrl+K** ile anında ara.
- **Türkçe ve İngilizce arayüz:** ilk açılışta cihazının dilini izler, tercihini **Ayarlar → Dil** altından istediğin an değiştirebilirsin.

## Ekran görüntüleri

Ekran görüntüleri doğrudan **v4.2.1** sürümünden, temiz bir demo kütüphanesi (`@cinema_demo`) ve canlı katalog verileriyle alınmıştır. [İngilizce arayüze göz at](README.md#screenshots).

### Ana Sayfa — Vizyon Vitrini ve Rafına Devam Et

![4 filmlik Vizyon vitrini, anında arama, kütüphane sayaçları ve Rafına Devam Et şeridiyle MyMovieList v4.2.1 Ana Sayfası](screenshots/tr/home.png)

### Kütüphanen — Özel 3D Raflar, Günlük ve Afişler

![Özel isimli 3D raflar (En Sevdiğim, Gece Bilim Kurgu), kitap sırtı afişleri ve canlı ortam arkaplanıyla MyMovieList v4.2.1 3D Raf görünümü](screenshots/tr/library-shelf.png)

<details>
<summary>Günlük sahne kartları ve çerçevesiz Afişler görünümleri</summary>

![Canlı ortam arka planı, özel raf sekmeleri ve tam genişlik film sahnesi kartlarıyla MyMovieList v4.2.1 Günlük kütüphanesi](screenshots/tr/library.png)

![Çerçevesiz 2:3 Afişler galeri duvarı](screenshots/tr/library-posters.png)

</details>

### Herkese Açık Vitrin ve Sergilenen 3D Raflar

![Tek satır 6 sütunlu Seçtiği filmler, Dağ için özgün Türkçe afiş ve interaktif Sergilenen 3D Raflarla MyMovieList v4.2.1 Herkese Açık Profil](screenshots/tr/public-profile.png)

### İnteraktif Sinema İstatistikleri

Isı haritasındaki her aktif gün, dalga noktaları, radar köşeleri, puan basamakları, on yıl şeritleri ve süre kartları tıklanabilir — cihazında yerel hesaplanır, kişisel notların asla dışarı çıkmaz.

![Tamamlama halkası, temel göstergeler, mini afişli arşiv rekorları ve tıklanabilir ısı haritasıyla Sinema İstatistikleri](screenshots/tr/stats.png)

<details>
<summary>Tür Takımyıldızı Radarı, 10 Basamaklı Puan Merdiveni, Portreler ve Stüdyo Logoları</summary>

![Kristal Tür Takımyıldızı Radarı, 10 basamaklı Puan Dağılımı ve 35mm on yıl şeritleri](screenshots/tr/stats-constellation.png)

![TMDB portreli en çok izlenen yönetmenler ve oyuncular ile logolu ve afiş desteli stüdyolar](screenshots/tr/stats-podium.png)

</details>

### Boydan boya film detayı ve özel not kasası

![Interstellar için tam ekran arka planlı, hızlı puanlamalı, özel not kasalı ve özetli film detay sayfası](screenshots/tr/movie-details.png)

### Keşfet ve sana özel öneriler

![Sinema Lobisi ve çerçevesiz 2:3 Trend filmler duvarıyla Keşfet sayfası](screenshots/tr/explore.png)

![3 modlu keşif frekans kadranı ve festival gösterim kartlarıyla Sana özel sayfası](screenshots/tr/recommendations.png)

<details>
<summary>Yönetmen profilleri, Sosyal ve isteğe bağlı Google / e-posta hesap ekranları</summary>

![Christopher Nolan profili ve kronolojik filmografisi](screenshots/tr/director.png)

![Açık vitrinlerle MyMovieList Sosyal sayfası](screenshots/tr/social.png)

![Doğrudan Google ile giriş, e-posta/şifre ve hesap açmadan devam etme ekranı](screenshots/tr/sign-in.png)

![Doğrulama adımları, Google ile devam et ve yerel kütüphane kopyalama şemasıyla kayıt ekranı](screenshots/tr/registration.png)

</details>

<details>
<summary>Telefon görünümü: kütüphane, keşif, sana özel ve istatistikler</summary>

Ortak arayüzün yüzen alt menüyle telefon boyutundaki (`390×844`) görünümü.

<p align="center">
  <img src="screenshots/tr/mobile-library.png" alt="Türkçe kütüphane telefon görünümü" width="44%">
  <img src="screenshots/tr/mobile-explore.png" alt="Türkçe keşif sayfası telefon görünümü" width="44%">
</p>
<p align="center">
  <img src="screenshots/tr/mobile-recommendations.png" alt="Türkçe sana özel öneriler telefon görünümü" width="44%">
  <img src="screenshots/tr/mobile-stats.png" alt="Türkçe sinema istatistikleri telefon görünümü" width="44%">
</p>

</details>

## İsteğe bağlı hesap ve profil

Hesap açmadan kullanmaya devam edebilir veya özel kütüphaneni cihazlar arasında taşımak için giriş yapabilirsin.

- **Tek tıkla Google veya e-posta girişi:** doğrudan `myshelf.cloud` üzerinden **Google ile giriş** yap veya 4 adımlı e-posta akışını (`e-posta → doğrulama kodu → benzersiz kullanıcı adı → şifre`) kullan. Şifre yenilemede önce kod doğrulanır, sonra yeni şifre istenir.
- **Otomatik eşitleme:** puanların, notların, favorilerin, özel rafların ve izleme durumun önce cihazına kaydedilir, bağlantı varsa buluta eşitlenir. Eşitlemeyi istediğin an duraklatabilirsin; bekleyen değişiklikler cihazında güvende kalır.
- **Kayıt olurken filmlerin korunur:** yeni hesap oluşturduğunda bu cihazda kayıtlı filmler; notları, puanları, favorileri ve eklenme sırasıyla otomatik olarak hesabına kopyalanır. İlk yerel kopyan cihazında kalır.
- **Ayrı kütüphaneler:** mevcut hesaba giriş yaptığında o hesabın kütüphanesi açılır. İlk yerel kütüphaneni hesap ayarlarından kopyalayabilirsin; hesapta zaten bulunan filmlerin notları ve puanları korunur.
- **Sana ait profil:** görünen isim ve 16 hazır kedi avatarından birini seç. Benzersiz `@kullanıcı_adın` bir kez seçildiğinde profilinde görünür.
- **Vitrinin ve sergilenen rafların:** en fazla 6 **Seçtiği film** belirle; istersen seçtiğin özel rafları, favori yönetmen/oyuncularını, en çok izlenen stüdyoları, puanları ve kütüphane sayaçlarını da vitrininde göster. Paylaşım başlangıçta kapalıdır; açarsan adresin `myshelf.cloud/u/<kullanıcı_adı>` olur.
- **Özel notların:** film notların, e-postan, elle eklediğin filmler ve kütüphanenin geri kalanı herkese açık profilde veya paylaşılabilir sinema kartlarında asla görünmez.

## Düşüncelerin sana ait kalsın

Her filmin ardından yazdıklarını paylaşmak zorunda değilsin. Kütüphanen, notların, puanların ve favorilerin cihazına kaydedilir; keşif servisine veya TMDB’ye yüklenmez. İsteğe bağlı bir hesap kullanırsan hesaba ait kütüphane Supabase üzerinden yalnızca kendi cihazların için özel olarak eşitlenir.

Öneri sıralaması ve sinema istatistikleri cihazında hesaplanır; kişisel notların analiz edilmez.

Aramalar ve film kataloğu istekleri `api.myshelf.cloud` üzerinden TMDB’ye iletilir. Keşif ve uzak görseller için internet gerekir; kaydedilmiş film bilgileri ve önbelleğe alınan afiş/arkaplanlar çevrimdışı kullanılabilir. Uygulama yerel verileri ayrıca şifrelemez.

**Windows güncellemeleri kütüphaneni korur.** EXE dosyasını değiştirmeden önce uygulamayı kapat. Verilerin `%APPDATA%\MovieWatchlist` içinde kalır; eski klasör adı uyumluluk için korunur. Android’de veriler uygulamanın özel depolama alanında tutulur ve aynı imzalı sürümle yapılan normal güncellemede korunur.

## Kaynak koddan çalıştırma

Python 3.12 önerilir. Windows’ta proje klasöründen:

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements-desktop.txt
.\.venv\Scripts\python run_desktop.py
```

Windows derlemesi için `.\scripts\build_release.ps1`, Android sürüm paketi için `.\scripts\build_android.ps1 -Release` kullanılır. Ayrıntılar için [sürüm notları](RELEASE_NOTES.md), [test sonuçları](QA_RESULTS.md), [Android derleme yönergeleri](ANDROID.md) ve [keşif servisi kurulumu](cloudflare/watchlist-api/README.md) belgelerine bakabilirsin.

Geliştiriciler için: [bulut kurulumu](supabase/README.md) ve [veri taşıma tasarımı](CLOUD_SYNC_DESIGN.md). Veritabanı geçişleri `001–010` hesapları, Sosyal özelliğini, özel rafları, sergilenen profil raflarını ve ölçeklenme indekslerini etkinleştirir. [Sosyal tasarım ve doğrulama](SOCIAL_DESIGN.md).

## Teşekkürler

Film verileri ve görseller [TMDB](https://www.themoviedb.org) tarafından sağlanır. Bu ürün TMDB API’sini kullanır ancak TMDB tarafından onaylanmış veya sertifikalandırılmış değildir.
