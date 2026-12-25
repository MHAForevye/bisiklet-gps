# Bisiklet — Supabase bağlantı yaması

Bu ZIP, mevcut Bisiklet web uygulamasının üzerine yazılacak değişen dosyaları ve Supabase veritabanı kurulum SQL'ini içerir. Tasarım ve mevcut yerel sürüş işleyişi korunur.

## ZIP'teki dosyalar

- `index.html` — Supabase istemci kitaplığı ve bağlantı dosyalarını yükler.
- `app.js` — e-posta/parola hesabı, oturum, buluta gönderme ve geri yükleme ekranları.
- `style.css` — hesap formu alanları.
- `sw.js` — yeni dosyaları önbelleğe alır ve eski uygulama önbelleğini yeniler.
- `supabase-config.js` — Supabase proje URL'i ve **Publishable Key**.
- `supabase-client.js` — Supabase JS istemcisini başlatır.
- `supabase-setup.sql` — veritabanı tabloları, RLS politikaları, özel fotoğraf deposu ve grup/topluluk tabloları.

## 1. Supabase veritabanını kur

1. Supabase projesini aç: `https://supabase.com/dashboard/project/sqocmxbpumxhacwnatin`
2. Sol menüden **SQL Editor** bölümüne gir.
3. **New query** aç.
4. Bu ZIP'teki `supabase-setup.sql` dosyasının tamamını metin düzenleyicide açıp kopyala.
5. SQL Editor'e yapıştır ve **Run** tuşuna bas.
6. En altta dönen kontrol tablosunda `rowsecurity = true` olan 7 tabloyu görmelisin.

SQL dosyası tekrar çalıştırılabilecek şekilde yazıldı. Her tablo için kullanıcı kimliği (`auth.uid()`) tabanlı RLS kuralları vardır.

## 2. GitHub'a yükle

ZIP'i bilgisayarda/telefonda aç. Şu altı web dosyasını mevcut GitHub Pages deposunun kök dizinine yükleyip eskilerinin üzerine yaz:

`index.html`, `app.js`, `style.css`, `sw.js`, `supabase-config.js`, `supabase-client.js`

`OKU.md` ve `supabase-setup.sql` dosyalarını depoda tutabilirsin; uygulamanın çalışması için SQL dosyasını GitHub'da barındırmak gerekmez. SQL'i Supabase SQL Editor'de çalıştırmak gerekir.

## 3. Supabase Auth yönlendirmesi

GitHub Pages adresin belli olduktan sonra Supabase Dashboard'da:

1. **Authentication → URL Configuration** bölümünü aç.
2. **Site URL** alanına tam GitHub Pages adresini yaz. Örnek biçim: `https://KULLANICI.github.io/DEPO/`
3. **Redirect URLs** listesine aynı adresi ekle.
4. **Authentication → Providers → Email** altında Email sağlayıcısının açık olduğunu doğrula.

E-posta doğrulaması açıksa kullanıcı kayıt olduktan sonra e-postasına gelen bağlantıya tıklamalı. Ardından uygulamaya geri dönüp giriş yapabilir.

**Önemli e-posta sınırı:** Supabase'in varsayılan e-posta gönderimi üretim kullanımı için değildir; yalnızca organizasyonun önceden yetkilendirilmiş ekip e-posta adreslerine gönderim yapar ve şu an proje başına saatlik 2 mesajla sınırlıdır. Herkese açık kayıt açmadan önce Authentication → SMTP Settings bölümünden özel SMTP sağlayıcısı bağlamalısın. Yalnız kendi hesabınla ilk denemeyi yapıyorsan ve e-posta gönderimini henüz kurmadıysan, geçici test için Confirm email ayarını kapatabilirsin; bunu halka açık kullanıma açma.

## 4. Uygulamadan kullanım

1. GitHub Pages sitesini aç ve yenile. Daha önce ana ekrana yüklediysen uygulamayı tamamen kapatıp yeniden aç.
2. **Profil → Bulut hesabı** bölümüne gir.
3. E-posta ve parola ile hesap oluştur veya giriş yap.
4. İlk cihazda **Buluta gönder** seçeneğini kullan.
5. Diğer cihazda aynı hesapla giriş yapıp **Buluttan geri yükle** seçeneğini kullan.

Gönderme ve geri yükleme bilinçli olarak ayrı düğmelerdir. Geri yükleme yerel kayıtları silmez; aynı kimliğe sahip kayıtları birleştirir.

## Gizlilik ve güvenlik

- Tarayıcıya yalnızca `sb_publishable_` anahtarı konur. `sb_secret_` veya eski `service_role` anahtarı hiçbir HTML/JS dosyasına eklenmez.
- Publishable Key herkese açık kabul edilir. Asıl erişim güvenliği Supabase Auth ve RLS politikalarıyla sağlanır.
- `user_backups` ve `user_photos` satırları yalnız oturum açmış sahibine açıktır.
- Fotoğraf kovası (`bisiklet-photos`) özeldir; dosyalar kullanıcının kendi UUID klasörüne kaydedilir.
- Ev bölgesi (`zone`) ve aktif sürüş durumu buluta gönderilmez.
- Ev bölgesinde eklenmiş albüm kayıtları (`home = true`) fotoğraf eşitlemesinden atlanır.
- Ev bölgesi nedeniyle rota birden çok ayrı parçaya bölünüyorsa o rotanın bulut yedeğine alınması atlanır; gizli alanı birleştiren sahte çizgi üretilmez.
- GPS kayıtları ev bölgesi dışındaki koordinatları içerir. Buluta göndermeden önce uygulama uyarı gösterir. Buluttaki veriler özel hesap kapsamındadır.

## Bu yamanın etkinleştirdiği / hazırladığı şeyler

**Bu sürümde çalışan:** e-posta/parola kayıt ve giriş, oturumu cihazda koruma, rotaları ve sürüş geçmişini özel buluta gönderme, buluttan yerel kayıtlarla birleştirerek geri yükleme, EXIF'i silinmiş fotoğrafları özel Storage alanına yükleme ve fotoğrafları geri alma.

**Sunucu şeması hazır, arayüzü henüz bağlanmadı:** kullanıcı profilleri, grup sürüşü/üyelik, grup canlı konum tabloları ve topluluk yol-tehlike bildirimleri. Bunlar bu yamadan sonra ayrı ekran ve akışlarla etkinleştirilecek; yalnızca SQL'in bulunması kullanıcıya henüz grup veya canlı konum özelliği sunmaz.

## Sınırlar

- Supabase JS kütüphanesi ilk açılışta jsDelivr CDN'den yüklenir; internet yokken mevcut yerel harita/sürüş özellikleri çalışır, bulut işlemleri çalışmaz.
- Albümde yerelde silinen fotoğraflar bu ilk sürümde buluttan otomatik silinmez. Bu, yanlışlıkla veri kaybını önlemek için bilinçli bırakıldı.
- Gerçek zamanlı grup konumu hassas konum verisidir. Kullanıcı açıkça grup sürüşüne katılıp konum paylaşımını başlatmadan hiçbir konum yayınlanmamalıdır.
- Supabase e-posta doğrulama bağlantısı için Site URL ve Redirect URL doğru GitHub Pages adresiyle ayarlanmalıdır.

## Sorun giderme

- `Invalid API key`: `supabase-config.js` içindeki Project URL ve Publishable Key'i kontrol et.
- `relation does not exist`: `supabase-setup.sql` çalıştırılmamış veya hata ile yarıda kalmış olabilir.
- `row-level security`: SQL'deki tablolar/politikalar eksik; SQL Editor çıktısını kontrol et.
- Kayıt sonrası giriş yapamıyorsan e-posta doğrulama bağlantısını kontrol et.
- Eski ekran görünüyorsa Chrome'da sayfayı yenile; gerekirse site verisini temizleyip yeniden aç. `sw.js` uygulama önbellek sürümünü de yükseltti.
