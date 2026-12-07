# MyMovieList — Anlık Telefon Bildirimi (FCM) 5 Dakikalık Kurulum Rehberi

Uygulama içi takip, 3 kademeli zil (`Kapalı / Uygulama içi / Telefon`), bildirim merkezi (`🔔`), profildeki *Takipçilerim / Takip Ettiklerim* sekmeleri ve yanıt bildirimleri `018_follows_and_notifications.sql` çalıştırıldığı anda çalışır.

Uygulama kapalıyken bile **1–2 saniyede Android kilit ekranına gerçek telefon bildirimi (FCM)** düşmesi için (tamamen **\$0 ücretsiz Spark plan**, kredi kartı gerektirmez) şu 3 adımı bir kez yapman yeterlidir:

---

## Adım 1: Supabase Migration'ı Çalıştır
Supabase Dashboard → **SQL Editor** → `supabase/migrations/018_follows_and_notifications.sql` dosyasının içeriğini yapıştırıp **Run** tuşuna bas.

---

## Adım 2: Ücretsiz Firebase Projesi (Sadece FCM)
1. [Firebase Console](https://console.firebase.google.com/) → **Add project** (Spark / Ücretsiz plan — Google Analytics'i **kapalı** bırakabilirsin).
2. **Add app → Android** seç:
   - Android package name: `cloud.myshelf.mymovielist`
   - İndirilen **`google-services.json`** dosyasını projede şu konuma koy:
     `android/app/google-services.json`
   *(Bu dosya git'e gönderilmez; `android/app/build.gradle` dosyası varlığını otomatik algılayıp `firebase-messaging` + `MmlFirebaseMessagingService`'i APK/AAB'ye dahil eder!)*
3. Firebase Console → **Project Settings → Service accounts → Generate new private key** → inen JSON dosyasını sakla (Adım 3'te Cloudflare secret olarak yüklenecek).

---

## Adım 3: Cloudflare Worker Secret'ları & Supabase Webhook
1. `cloudflare/myshelf-web` klasöründe şu 3 secret'ı ekle (bir kez yapılır):
   ```powershell
   cd cloudflare\myshelf-web
   npx.cmd wrangler secret put FCM_SERVICE_ACCOUNT_JSON      # Adım 2.3'te inen JSON içeriği
   npx.cmd wrangler secret put SUPABASE_SERVICE_ROLE_KEY     # Supabase Project Settings -> API -> service_role
   npx.cmd wrangler secret put PUSH_WEBHOOK_SECRET           # Rastgele uzun bir parola (örn. 32+ karakter)
   ```
2. Supabase Dashboard → **Database → Webhooks → Create a new hook**:
   - **Name:** `mml_push_dispatch`
   - **Table:** `mml_private.user_notifications`
   - **Events:** sadece **Insert**
   - **URL:** `https://myshelf.cloud/api/push/dispatch`
   - **Method:** `POST`
   - **HTTP Header:** `X-Push-Secret` = Adım 3.1'de belirlediğin `PUSH_WEBHOOK_SECRET`
3. Android release'i yeniden derle (`scripts/build_android.ps1 -Release`) → **Tamamlandı!**
   - Artık gönderine yanıt geldiğinde veya zilini *Telefon* yaptığın kişi paylaşım yaptığında bildirim 1–2 saniye içinde kilit ekranına düşer ve tıklandığında doğrudan ilgili gönderi/filme açılır.
