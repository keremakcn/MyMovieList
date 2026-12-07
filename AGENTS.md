---
description: Play Store / Google Play Console release reminders and compliance checklist for MyMovieList
---

# MyMovieList Workspace Rules

## Google Play Store Güncelleme Hatırlatıcısı (Zorunlu)

Kullanıcı Google Play, Play Store, Play Console, `.aab` yayınlama, kapalı test (Closed Testing) veya Android mağaza güncellemesi hakkında konuştuğunda ya da yeni bir Play Store release'i hazırlarken, **`docs/GOOGLE_PLAY_CHECKLIST.md`** dosyasını oku ve henüz tamamlanmamış maddeleri kullanıcıya mutlaka kısaca hatırlat:

1. **Yaş Derecelendirmesi (`3+` → `12+ / Teen`):** TMDB film kataloğu, Topluluk Akışı ve DM özellikleri nedeniyle IARC anketinin yenilenerek `12+ / Teen` seviyesine çekilmesi gerektiğini hatırlat (`Target audience` `13-15`, `16-17`, `18+` kalmalı).
2. **Data Safety Güncellemeleri:**
   - **DM (`019_direct_messages.sql`):** `Messages → Other in-app messages` (`Collected`, not shared, optional, `App functionality`) eklenmeli.
   - **FCM Push (`android/app/google-services.json`):** Build'de FCM aktifse `Device or other IDs` (`Collected`, not shared, optional, `App functionality`) eklenmeli.
   - **Location:** Boş kalmalı (ülke bayrağı saat dilimi/locale ile kullanıcı seçimi, IP/GPS değil).
   - **Advertising ID:** `No` kalmalı (reklam SDK'sı yok; KLIPY Ads API kapalı tutulmalı).
3. **Gizlilik Politikası (`cloudflare/myshelf-web/public/privacy.html`):** KLIPY, FCM push ve DM/takip/bildirim silme maddelerinin güncel olduğunu kontrol et.
4. **GIF Sağlayıcıları (GIPHY + KLIPY):** İkisi için de ücretsiz Production key yükseltmesi + Cloudflare cache + attribution kontrolünü hatırlat (aynı sağlayıcıda çoklu hesap/anahtar döndürme önerme).
