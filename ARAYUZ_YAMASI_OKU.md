# Bisiklet arayüz düzenleme yaması

Bu yama mevcut SVG ikon ve Supabase bağlantı sürümünün üzerine uygulanır. ZIP içindeki dosyaları GitHub deposunun kök dizinine, eskilerinin üzerine yaz.

## Dosyalar
- `index.html`: Harita araçları açılır menüsü ve SVG sembolleri.
- `style.css`: Turuncu / siyah / lacivert editoryal tasarım.
- `app.js`: Yeni Profil, arkadaş kodu, arkadaşlık isteği ve Ayarlar ekranı.
- `manifest.webmanifest`: Uygulama renkleri.
- `sw.js`: Service Worker önbellek sürümü artırıldı.
- `supabase-friends-migration.sql`: İlk Supabase tabloları kuruluysa yalnızca arkadaşlık sistemini ekler.
- `supabase-kurulum-tam.sql`: İlk kurulum ve arkadaşlık sisteminin birleşik, tekrar çalıştırılabilir SQL dosyası.

## Supabase adımı
- İlk `supabase-setup.sql` dosyasını daha önce çalıştırdıysan `supabase-friends-migration.sql` dosyasını çalıştırman yeterli.
- İlk SQL'i henüz çalıştırmadıysan `supabase-kurulum-tam.sql` dosyasının tamamını SQL Editor'de çalıştır.

## Kullanım
- Profil sekmesi arkadaş kodunu, arkadaş ekleme alanını, gelen istekleri ve arkadaş listesini gösterir.
- Profilin sağ üstündeki dişli, diğer seçenekleri Ayarlar'a taşır.
- Ayarlar içinde görünen ad, sürüş tercihleri, harita teması, ev gizliliği, ses, Supabase hesabı ve cihaz verileri bulunur. Görünen ad hesap açmadan da cihazda saklanabilir.
- Harita üstündeki “Harita araçları” düğmesi Su / Bisiklet tamiri / Yaya geçidi filtrelerini açar.

## Güvenlik
Arkadaş bulma e-posta adresiyle değil, kullanıcıya özel 8 karakterli kodla yapılır. E-posta, konum ve kişisel yedek arkadaşlara açılmaz. Arkadaşlık sorguları RLS ile yalnızca isteğin taraflarınca okunabilir/değiştirilebilir.
