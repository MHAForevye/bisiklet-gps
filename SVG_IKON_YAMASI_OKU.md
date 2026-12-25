# Bisiklet — Özel SVG ikon yaması

Bu yama, Bisiklet web uygulamasının **Supabase bağlantı yamasından sonraki** sürümü üzerine uygulanır. Arayüzde kullanılan emoji ve hazır sembol karakterleri uygulama için hazırlanmış, aynı çizgi dilini kullanan SVG ikonlarla değiştirilmiştir.

## Üzerine yazılacak dosyalar

ZIP içindeki dosyaları GitHub deposunun kök dizinine çıkarıp eskilerinin üzerine yaz:

- `index.html` — Uygulamaya gömülü SVG sembol takımı; alt menü, arama, POI filtreleri, konum ve sürüş kontrolleri.
- `app.js` — Rota durakları, harita işaretçileri, su/tamir/geçit noktaları, profil, albüm, bulut ve acil yardım arayüzlerinde SVG kullanımı.
- `geo.js` — Navigasyon dönüş talimatlarını metin/emoji yerine anlamlı SVG ikon anahtarlarıyla döndürür.
- `style.css` — İkonların boyut, çizgi kalınlığı, renk ve hizalama kuralları.
- `sw.js` — Önbellek sürümünü yükseltir; eski arayüzün çevrimdışı önbellekte kalmasını önler.

Diğer dosyalara dokunma. Supabase yapılandırması, SQL dosyası, harita kütüphaneleri ve görseller aynı kalır.

## Tasarım yaklaşımı

- Emoji veya emoji fontuna bağlılık yoktur.
- İkonlar `index.html` içine gömülüdür; dış ikon CDN'i ya da yeni bağımlılık eklenmez.
- Tek çizgi dili, yuvarlatılmış uçlar ve birleşimler kullanılır.
- Harita işaretçileri kategoriye göre farklılaştırılır: su, tamir, geçit, başlangıç, ara durak ve varış.
- Navigasyon komutları için sola/sağa dönüş, keskin dönüş, U dönüşü, kavşak ve düz devam ikonları vardır.
- İkonlar metin etiketlerinin yerine geçmez; erişilebilir adlar ve açıklayıcı metinler korunur.

## Uygulama

1. Bu ZIP'i aç.
2. Beş dosyayı mevcut GitHub Pages deposunun köküne yükle ve üzerine yaz.
3. Commit/push yap.
4. Siteyi açtıktan sonra tarayıcıda sayfayı yenile. PWA olarak yüklüyse uygulamayı tamamen kapatıp yeniden aç.

## Kontroller

- `app.js`, `geo.js` ve `sw.js` JavaScript sözdizimi kontrolünden geçirildi.
- SVG ikon kimlikleri ve kullanım referansları karşılaştırıldı; eksik referans yok.
- Uygulama içi arayüz kaynaklarında emoji karakteri kalmadı.
- Gerçek cihazda görünüm, harita sağlayıcıları ve GPS davranışı ayrıca denenmelidir.
