# Sosyal Başarımlar & Herkese Açık Vitrin Rozetleri — Taslak Planı

> **Durum:** Taslak (hazırda tutuluyor — `gpt-6.2-astra xhigh` token kotası yenilendiğinde çizilip canlıya alınacak).
> **Hedef:** Mevcut 24 kişisel arşiv başarımına **9 Sosyal Başarım** (`6 normal + 3 gizli ???`) ekleyerek toplamı **33 rozete** çıkarmak ve profilde sabitlenen 3 rozeti `/u/<username>` herkese açık vitrin sayfasında da sergilemek.

---

## 1. Anti-Spam Tasarım Prensibi
- **Yasak hedefler:** "500 beğeni at", "100 kişiyi takip et", "50 DM gönder" gibi spam/bot doğuran hedefler **yok**.
- **Ödüllendirilen davranışlar:** İlk inceleme, herkese açık vitrin küratörlüğü, farklı gönderilere sohbet yanıtları, topluluktan beğeni alma, spoiler nezaketi ve DM üzerinden film kartı önerisi.

---

## 2. Önerilen 9 Sosyal Rozet (`category: "social"`)

### Normal Sosyal Rozetler (6)
| # | ID | Seviye | TR Adı | EN Adı | Şart | `gpt-6.2-astra xhigh` Görsel Konsepti |
|---|---|---|---|---|---|---|
| 25 | `first-dispatch` | Bronze | İlk Bülten | First Dispatch | Topluluk akışında **1** gönderi veya film incelemesi paylaş | Antik bronz madalyon; mühürlü sinema bülteni parşömeni + sıcak altın mikrofon/kalem ışığı (`b-fd-`) |
| 26 | `curator-opening` | Bronze | Vitrin Küratörü | Showcase Curator | Herkese açık profilini (`/u/...`) aç ve en az **3** vitrin filmi seç | Antik bronz madalyon; kadife kırmızı kurdele kesilen art-deco sinema vitrin çerçevesi (`b-co-`) |
| 27 | `salon-regular` | Bronze | Kulis Sohbeti | Salon Regular | **5 farklı** gönderiye yanıt yaz | Antik bronz madalyon; loş sinema fuayesi ışığında iki art-deco koltuk & konuşma ışınları (`b-sr-`) |
| 28 | `columnist` | Silver | Köşe Yazarı | Film Columnist | Topluluk akışında **10** gönderi / inceleme paylaş | Platin gümüş madalyon; klasik daktilo silueti + yükselen yıldızlı film şeridi sayfası (`b-cl-`) |
| 29 | `applauded-critic` | Silver | Alkışlanan Kalem | Applauded Voice | Gönderilerin/yanıtların topluluktan toplam **25 beğeni** alsın | Platin gümüş madalyon; sahne spotu altında altın defne yapraklarıyla çevrili parlak alkış/kalp kristali (`b-ac-`) |
| 30 | `festival-headliner` | Gold | Salonun Sesi | Voice of the Hall | Topluluktan toplam **100 beğeni** al **veya** tek bir gönderin **20+ beğeni** alsın | 24K Altın madalyon; art-deco altın anons kulesi / gala sahne ışığı ve taçlı yıldız halesi (`b-fh-`) |

### Gizli Sosyal Rozetler — `???` (3)
| # | ID | Seviye | TR Adı | EN Adı | Şart | `gpt-6.2-astra xhigh` Görsel Konsepti |
|---|---|---|---|---|---|---|
| 31 | `spoiler-guardian` | Secret | Spoiler Şövalyesi | Spoiler Guardian | İlk kez **Spoiler korumalı** bir inceleme paylaş | Obsidyen-ametist gizli madalyon; altın mühürlü kapalı kadife perde & parlayan art-deco kalkan (`b-sg-`) |
| 32 | `film-envoy` | Secret | Film Elçisi | Film Envoy | DM üzerinden **3 farklı film kartı** paylaş | Obsidyen-ametist gizli madalyon; yıldızlı gökyüzünde süzülen altın kağıt uçak & peşinden gelen 35mm film şeridi (`b-fe-`) |
| 33 | `open-library` | Secret | Açık Kütüphane | Open Library | Herkese açık profilinde en az **1 özel 3D raf** yayınla *(veya 5 takipçiye ulaş)* | Obsidyen-ametist gizli madalyon; açık altın kapılar ardında ışıldayan minyatür 3D film rafı (`b-ol-`) |

---

## 3. Teknik Uygulama Taslağı (Hazır olduğunda yapılacaklar)

1. **Supabase Migration (`024_social_achievement_stats.sql`):**
   - Tek hafif RPC: `get_my_social_badge_stats()` (`SECURITY DEFINER`, `auth.uid()` zorunlu).
   - Dönen alanlar:
     - `posts_count` (`community_reviews` aktif gönderi sayısı)
     - `distinct_replied_posts` (`community_review_replies` benzersiz `review_id` sayısı)
     - `likes_received_total` (kullanıcının gönderi + yanıtlarına gelen toplam beğeni)
     - `best_single_post_likes` (en çok beğeni alan tek gönderinin beğeni sayısı)
     - `spoiler_posts_count` (`has_spoiler = true` gönderi sayısı)
     - `dm_film_cards_sent` (`direct_messages` içinde `movie_tmdb_id IS NOT NULL` benzersiz film sayısı)
     - `is_public_showcase`, `showcase_films_count`, `shared_shelves_count`
     - `followers_count`, `following_count`
   - İsteğe bağlı: `public_showcases` tablosuna `showcase_badges text[]` (max 3 doğrulanmış badge ID) ekleyip `/u/<username>` public profilde de 3'lü rozet vitrinini gösterme.
2. **Motor & UI:**
   - `achievements-model.mjs` + `achievements.py`: opsiyonel `socialStats` parametresi (`null` ise misafir/offline durumda sosyal rozetler kilitli görünür, *"Hesapla açılır"* notu çıkar).
   - `stats-page.mjs` & `templates/stats.html`: filtre çubuğuna **`Sosyal`** sekmesi eklenir.
3. **Görseller & Çeviri:**
   - 9 yeni SVG madalyon `gpt-6.2-astra xhigh` ile paralel alt ajanlarla çizilir, XML/CSP/ID doğrulaması ve görsel QA yapılır.
   - 8 dil (`en`, `tr`, `de`, `es`, `fr`, `it`, `pt`, `sv`) çevirileri, Web + Python testleri, deploy ve derlemeler tamamlanır.
