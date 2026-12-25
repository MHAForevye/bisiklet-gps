# Bisiklet GPS — Üçüncü Taraf Bileşen ve Hizmet Bildirimi

Bu dosya, ana proje lisansının kapsamı dışında kalan üçüncü taraf bileşenleri ve
uygulamanın çalışma sırasında bağlantı kurduğu haricî hizmetleri açıklar.

## 1. Depoda bulunan üçüncü taraf lisansları

- `third-party-licenses/MapLibre-Third-Party-Notices.txt`: MapLibre GL JS
  dağıtımı ve dosyada adı geçen gömülü bileşenlerin telif/lisans bildirimlerini
  içerir. MapLibre, önceki Mapbox GL JS kodu, glfx.js ve d3-color bildirimleri
  bu dosyada korunmuştur.
- `third-party-licenses/BRouter-MIT.txt`: BRouter katkıcılarına ait MIT lisans
  metnidir. İlgili üçüncü taraf bileşenler bu lisansın koşullarına tabidir.

Bu lisans metinleri, ilgili üçüncü taraf bileşenler için aynen korunmuştur.
Bunlar Bisiklet GPS'in özgün materyallerine ait özel lisansla değiştirilmemelidir.

## 2. Çalışma sırasında kullanılan haricî hizmetler

Mevcut kaynak kodu aşağıdaki hizmetlere ağ isteği yapar. Bu nedenle uygulama,
çevrim içi özellikleri kullanılırken hiçbir verinin üçüncü taraf sistemlerine
iletilmediği şeklinde tanımlanamaz:

- **OpenFreeMap** (`tiles.openfreemap.org`): Harita stil ve harita karoları
  istenir; harita görüntüleme alanına ilişkin istekler hizmete ulaşır.
- **BRouter** (`brouter.de`): Rota oluşturma sırasında başlangıç, varış ve ara
  nokta koordinatları rota motoruna gönderilir. Bazı rota tercihlerinde profil
  verisi de gönderilebilir.
- **Overpass API** (`overpass-api.de`): Haritada seçilen ilgi noktalarını
  bulmak için harita alanı ve nokta türü sorguları gönderilir.
- **Nominatim / OpenStreetMap** (`nominatim.openstreetmap.org`): Yer aramasında
  kullanıcının yazdığı arama ifadesi ve varsa harita görünüm alanı gönderilir.
- **Supabase**: Kullanıcı kimlik doğrulama bilgileri, profil/arkadaşlık verileri
  ve kullanıcı açıkça bulut işlemlerini kullandığında yedek/fotoğraf verileri
  Supabase projesine iletilir.
- **Google OAuth**: Google ile giriş etkinleştirildiğinde kimlik doğrulama akışı
  Google ve Supabase üzerinden yürütülür.
- **jsDelivr** (`cdn.jsdelivr.net`): Supabase JavaScript istemci kütüphanesi
  CDN üzerinden yüklenir.
- **GitHub Pages**: Uygulamanın web dosyaları GitHub Pages üzerinden sunulur.

Bu hizmetlerin her biri kendi hizmet koşullarına, gizlilik açıklamalarına ve
uygulanabilir hukuk kurallarına tabidir. Bu lisans, söz konusu hizmet
sağlayıcılarının veri işleme veya resmî taleplere yanıt verme uygulamalarını
kontrol etmez.

## 3. Proje lisansının sınırı

Kök dizindeki `LICENSE`, yalnızca proje sahibinin özgün Proje Materyalleri için
özel/kapalı kaynak koşullarını belirler. Üçüncü taraf bileşenlere, harita
verilerine, servis altyapılarına veya dış hizmet sağlayıcılarının haklarına
sahiplik iddiası oluşturmaz.
