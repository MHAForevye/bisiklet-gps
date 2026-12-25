# Bisiklet GPS — Google OAuth yaması

Bu yama mevcut Supabase e-posta/parola girişini korur ve yanına Google ile giriş seçeneği ekler. Sunucu, veritabanı şeması, RLS politikaları ve SQL dosyaları değiştirilmemiştir.

## Değişen dosyalar

- `app.js` — Google OAuth başlatma, dönüş adresi ve Google profil adını okuma.
- `style.css` — uygulamanın mevcut turuncu/lacivert tasarımına uygun Google giriş düğmesi.
- `sw.js` — PWA önbellek sürümü `uygulama-4` → `uygulama-5` olarak yükseltildi.

## GitHub'a uygulama

1. ZIP içeriğini mevcut `bisiklet-gps` deposunun kök dizinine aç.
2. `app.js`, `style.css` ve `sw.js` dosyalarının eskilerinin üzerine yazılmasına izin ver.
3. Bu üç dosyayı GitHub'a gönder (commit/push).
4. GitHub Pages dağıtımı tamamlandıktan sonra uygulamayı yeniden aç. Yüklü PWA eski görünüyorsa tamamen kapatıp tekrar başlat; yeni Service Worker önbelleği yüklenir.

## Google giriş testi

1. Google Auth Platform uygulaması hâlâ **Testing** durumundaysa, giriş yapacağın Google adresinin **Audience → Test users** listesinde bulunduğunu doğrula.
2. Supabase Authentication → URL Configuration içindeki Redirect URLs listesinde şu tam adres bulunmalı:

   `https://mhaforevye.github.io/bisiklet-gps/`

3. Supabase Authentication → Providers → Google etkin olmalı; Client ID ve Client Secret Supabase panelinde kayıtlı olmalı.
4. Google Cloud OAuth istemcisindeki Authorized JavaScript origin şu olmalı:

   `https://mhaforevye.github.io`

5. Google Cloud OAuth istemcisindeki Authorized redirect URI, Supabase Google sağlayıcısı ekranında gösterilen Callback URL olmalı (uygulamanın GitHub Pages adresi değil):

   `https://sqocmxbpumxhacwnatin.supabase.co/auth/v1/callback`

6. Uygulamada **Profil → Bulut hesabı → Google ile devam et** yolunu izle. Google hesabını seçip izin ekranını tamamla. Geri dönüşte Profil alanında hesabın bağlı görünmeli.

## Test sınırı

Bu yama üzerinde JavaScript sözdizimi kontrolü yapıldı. Gerçek Google OAuth oturumu, Google/Supabase hesap ayarlarına ve tarayıcı üzerinden yapılan girişe bağlı olduğundan burada canlı kimlik doğrulama testi yapılmış değildir. Girişin çalıştığı ancak gerçek hesapla tamamlanan testten sonra doğrulanabilir.

**Güvenlik:** Google Client Secret hiçbir dosyaya eklenmez. Yalnızca Supabase Dashboard'daki Google sağlayıcısı ayarında tutulur. SQL çalıştırılması gerekmez.
