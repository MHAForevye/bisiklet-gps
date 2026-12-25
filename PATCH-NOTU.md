# Lisans yaması — Uygulama notu

1. ZIP içeriğini `bisiklet-gps` deposunun kök dizinine yükleyin.
2. Yeni `LICENSE`, `README.md`, `THIRD-PARTY-NOTICES.md` ve
   `third-party-licenses/` klasörünün eklendiğini doğrulayın.
3. Yeni klasördeki lisans metinlerinin kopyaları korunduktan sonra, depodaki
   eski kök dizin dosyalarını GitHub üzerinden silin:
   - `LICENSE-brouter.txt`
   - `LICENSE-maplibre.txt`

Eski kök dosyalar silinmezse GitHub, BRouter'ın MIT lisansını hâlâ projenin
ana lisansıymış gibi gösterebilir. Lisans metinleri silinmiyor; üçüncü taraf
bildirimleri `third-party-licenses/` altında tutuluyor.

Bu yama yalnızca lisans/belgelendirme dosyalarını değiştirir. Uygulama koduna,
Supabase veritabanına, RLS politikalarına veya OAuth ayarlarına dokunmaz.
