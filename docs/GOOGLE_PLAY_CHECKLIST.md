# Google Play Console & Release Güncelleme Kontrol Listesi (MyMovieList)

> **Not:** Bu dosya, Play Store'a yeni `.aab` güncellemesi çıkarken (özellikle `v4.4.0` sonrası eklenen DM, FCM Push Bildirimleri, Ülke/Bio, Çeviri ve KLIPY özellikleri için) Google Play Console'da unutulmaması gereken güncellemeleri içerir.

---

## 1. Content Ratings (Yaş Derecelendirmesi: `3+` → `12+ / Teen`)
- [ ] **Google Play Console → App content → Content ratings → Start new questionnaire**
- **Neden gerekli:**
  - TMDB film kataloğunda korku, gerilim, suç ve aksiyon filmlerinin afiş/sahne görselleri ve özetleri yer alıyor.
  - Topluluk Akışı, yorumlar ve **özel mesajlaşma (DM)** özellikleri aktif.
  - `3+` bırakmak *"Content rating misrepresentation"* inceleme reddi riski taşır (IMDb / Letterboxd da **12+ / Teen** derecelendirmesindedir).
- **Yapılacak:** IARC anketinde film katalog özet/afişlerindeki seyrek şiddet / korku / argo / madde göndermelerini ve kullanıcı etkileşimi + sohbeti dürüstçe işaretleyip **PEGI 12 / ESRB Teen / 12+** seviyesine yükselt.
- **Target audience (Hedef kitle):** `13–15`, `16–17`, `18+` olarak **kalmalı** (13 yaş altını asla işaretleme).

---

## 2. Data Safety Formu Güncellemeleri (`v4.4.0` → `v4.6.0+`)
Mevcut 4 veri tipi (`Personal info`: **Name, Email address, User IDs**; `App activity`: **Other user-generated content**) aynen kalır. **Yeni özelliklerle eklenmesi gerekenler:**

- [ ] **Messages → Other in-app messages** *(DM özelliği `019_direct_messages.sql` / `dm_routes.py` AAB içinde olduğu için!)*
  - **Collected or shared:** Sadece `Collected` *(Shared işaretleme)*
  - **Processed ephemerally:** `No`
  - **Required or optional:** `Users can choose whether this data is collected` *(Hesap ve DM isteğe bağlı)*
  - **Purpose:** `App functionality`

- [ ] **Device or other IDs → Device or other IDs** *(Eğer build'de `android/app/google-services.json` ile **Firebase Cloud Messaging / FCM** aktifse!)*
  - FCM kayıt token'ı / Firebase Installation ID gönderildiği için resmi Firebase Data Safety kuralına göre işaretlenmelidir.
  - **Collected or shared:** Sadece `Collected` *(Shared işaretleme)*
  - **Processed ephemerally:** `No`
  - **Required or optional:** `Users can choose whether this data is collected` *(Bildirimler/hesap isteğe bağlı)*
  - **Purpose:** `App functionality`

- **Kesinlikle BOŞ kalmaya devam edecekler:**
  - ❌ **Location (Approximate / Precise):** Ülke bayrağı (`013_profile_country.sql`) IP veya GPS kullanmıyor; yalnızca cihaz içi saat dilimi/locale ile varsayılan öneri sunup kullanıcının kendi isteğe bağlı profil seçimini kaydediyor → Konum verisi **sayılmaz**.
  - ❌ **Advertising ID:** `No` *(Reklam SDK'sı yok; sadece `firebase-messaging` kullanılır, `firebase-analytics` / Ads yok).*
  - ❌ **Financial info, Health, Photos/Videos, Audio, Files/Docs, Calendar, Contacts, Web browsing, App info and performance (Crash/Diagnostics):** Hepsi boş.

---

## 3. Gizlilik Politikası (`cloudflare/myshelf-web/public/privacy.html`) Güncellemesi
Yeni AAB'yi Play Store'a yollamadan önce `privacy.html` içine şunların yansıtıldığını kontrol et ve `myshelf-web` deploy et:
- [x] **Altyapı sağlayıcıları (Bölüm 3):** **KLIPY** (GIF arama yedeği) ve **Firebase Cloud Messaging (FCM)** (isteğe bağlı anlık telefon bildirimi) ibareleri eklendi.
- [x] **Hesap ve Veri Silme (`#delete-account` — Bölüm 4):** GitHub Issues linki kaldırıldı; yerine self-servis **`https://myshelf.cloud/delete-account`** (anında dondurma + 30 gün otomatik kalıcı silme) ve manuel talep için **`studioakcan@gmail.com`** eklendi; silinen veriler listesi DM/takip/bildirim/push token/bio/ülke ile güncellendi.

---

## 4. GIF API (GIPHY + KLIPY) Canlıya Alma Notları
- **Asla** aynı sağlayıcıda (örn. GIPHY veya KLIPY) hız limitini aşmak için birden fazla e-posta/hesapla anahtar döndürme (**ban + ToS ihlali riski**).
- **Farklı sağlayıcılardan (1 resmi GIPHY + 1 resmi KLIPY)** yedekli (**multi-provider / failover**) yapı %100 yasal ve yeterlidir; 3. bir platforma gerek yoktur.
- [ ] **KLIPY Production Key:** Test anahtarı (100 istek/saat) yerine canlı `myshelf.cloud` üzerinden ücretsiz **Production** yükseltmesi iste (Ads API kesinlikle **OFF** kalsın).
- [ ] **GIPHY Production Key:** Beta anahtar (100 istek/saat) yerine ücretsiz **Production** yükseltmesi iste.
- [ ] **Attribution:** GIF seçicide aktif sağlayıcıya göre küçük *"Powered by GIPHY"* / *"Powered by KLIPY"* etiketi gösterildiğini doğrula.
- [ ] **Cloudflare Edge Cache:** `/api/gif/search` içinde Trending (örn. 30 dk) ve arama sonuçları (örn. 10–15 dk) cache'lenerek API kotası korunmalı.

---

## 5. Mağaza Sayfası (Store Listing) Referans Bilgileri
- **Category:** `Entertainment`
- **Tags:** `Entertainment`, `Movie`, `Movie tickets, reviews & listings`, `Social`
- **Website:** `https://myshelf.cloud`
- **Delete account URL:** `https://myshelf.cloud/delete-account`
- **Metadata uyarısı:** Mağaza açıklamalarında başka marka adları (*Twitter, Letterboxd, IMDb* vb.) kullanma; TMDB yasal notunu (*"This product uses the TMDB API but is not endorsed or certified by TMDB."*) en altta tut.
