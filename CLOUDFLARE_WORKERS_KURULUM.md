# Bisiklet GPS – Cloudflare Workers YAML kurulumu

Bu yama, kök dizindeki mevcut HTML/CSS/JS uygulamasını Cloudflare Workers Static Assets ile yayımlar. GitHub Actions, `main` dalına her push yapıldığında mevcut `bisiklet-gps` Worker'ını günceller.

## 1. Dosyaları ekle

ZIP içeriğini GitHub deposunun kök dizinine aç. Şu dosyalar eklenir:

- `.github/workflows/deploy-cloudflare-workers.yml`
- `.assetsignore`
- `wrangler.jsonc`

Mevcut uygulama dosyalarını silme veya taşıma.

## 2. Cloudflare API token oluştur

Cloudflare Dashboard → My Profile → API Tokens → Create Token.

- Özel token oluştur.
- İzin olarak **Account → Workers Scripts → Edit** (veya Cloudflare'ın sunduğu **Edit Cloudflare Workers** şablonu) seç.
- Yalnızca Bisiklet GPS'in bulunduğu Cloudflare hesabını kapsama al.
- Worker zaten mevcut olduğu için yeni Worker oluşturma yetkisi/Admin gerekmemeli; mevcut Worker için Editor izni yeterlidir.
- Token'ı oluştur ve bir yere güvenli şekilde kaydet. Token'ı GitHub deposuna veya herhangi bir dosyaya yazma.

## 3. GitHub Actions secrets ekle

GitHub → `MHAForevye/bisiklet-gps` → Settings → Secrets and variables → Actions → New repository secret.

İki secret oluştur:

- `CLOUDFLARE_API_TOKEN`: Bir önceki adımda oluşturduğun token.
- `CLOUDFLARE_ACCOUNT_ID`: Cloudflare Dashboard'da hesabın Overview sayfasında görünen Account ID.

Bu değerleri YAML dosyasına yazma.

## 4. Yayınla

Dosyaları `main` dalına commit edip push et. GitHub → Actions bölümünde **Deploy Bisiklet GPS to Cloudflare Workers** iş akışını izle.

Başarılı olursa mevcut Worker adresi korunur:

`https://bisiklet-gps.forevye.workers.dev/`

Bu yama Pages projesini veya GitHub Pages'i otomatik silmez. Yeni Worker yayını açılıp kontrol edilene kadar mevcut yayınları silme.

## Dosya güvenliği

`.assetsignore`, Markdown belgelerini, SQL kurulum/migration dosyalarını ve dağıtım yapılandırmasını web varlıklarına eklemez. Uygulamanın çalışması için gereken HTML, CSS, JavaScript, ikonlar, MapLibre dosyaları ve `.brf` rota profilleri yayımlanmaya devam eder.

## OAuth adresleri

Worker yayını çalıştıktan sonra Google OAuth ve Supabase URL Configuration ayarlarına yeni Worker alan adı ayrıca eklenmelidir. Eski GitHub Pages yönlendirme adreslerini hemen silme; yeni adresle Google girişi doğrulandıktan sonra kaldır.
