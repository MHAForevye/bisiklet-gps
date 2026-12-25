# Bisiklet — web sürümü

Kurulum, derleme, Android Studio yok. Dosyaları GitHub'a koyunca telefondan adresle açılır.

## GitHub'a yükleme (telefondan olur)

1. Zip'i telefonun Dosyalar uygulamasında aç ("Çıkart").
2. github.com'da yeni depo aç: ad `bisiklet`, **Public** (ücretsiz planda Pages için şart).
3. **Add file > Upload files** → çıkardığın klasördeki **bütün dosyaları** seç → **Commit changes**.
4. **Settings > Pages** → Source: *Deploy from a branch* → `main`, `/ (root)` → **Save**.
5. 1–2 dakika sonra: `https://KULLANICIADIN.github.io/bisiklet/`
6. Chrome'da aç → ⋮ → **Ana ekrana ekle**.

Güncellemek için değişen dosyayı aynı yere tekrar yükle.

## İlk deneme

Haritaya dokun → "Buraya git" → **Evde dene**. Telefonun sesini aç. "Sapmayı dene" ile rota yenilenmesini gör.

## Neler var

Harita ve arama, duraklı rota (en çok 3 seçenek), tercih anketi, Türkçe sesli yönlendirme, sapınca yeni rota,
Kayboldum, su/tamir/geçit noktaları, ev bölgesi, rota linki ve GPX, rota çevresini indirme, yerel albüm.

## Neler yok / sınırlar

- **Ekran açık kalmalı.** Tarayıcı ekran kapalıyken konumu izleyemez.
- Grup, canlı konum, ortak albüm, geçit onayı, mavi tik: sunucu gerekir (ileride Supabase).
- Bluetooth aktarımı tarayıcıda yapılamaz.
- Rota **hesaplamak** internet ister. Kaydettiğin rota internetsiz sürülür; haritası için önce "İndir".
- "Geçide yönlendirme" deneysel. Her geçitte kendin kontrol et.

## Gizlilik

- Albüm, sürüşler ve ayarlar yalnız telefonda durur. Depo herkese açık olsa da bunlar depoya gitmez.
- Rota noktaları brouter.de'ye, arama metni Nominatim'e, nokta aramaları Overpass'a, harita istekleri OpenFreeMap'e gider.
- Ev bölgesi kuruluysa bölgedeki nokta yerine bölgenin kenarı gönderilir ve paylaşımlardan çıkarılır.
- Ev bölgesini ilk iş kur.

## Kullanılan ücretsiz servisler

OpenStreetMap verisi, OpenFreeMap (harita), BRouter (rota, gönüllü sunucu), Nominatim (arama), Overpass (noktalar).
Hiçbirinde hizmet garantisi yok; küçük bir deneme grubu için uygundur.
MapLibre ve BRouter lisansları `LICENSE-*.txt` dosyalarında.
