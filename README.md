# Tablonun İçinde / Inside the Painting

On bir ünlü tablonun içinde kaydırarak yapılan turlar. Her tabloda yedi durak var: sayfa aşağı kaydırıldıkça kamera tablonun içine girer, bir detaydan ötekine uçar ve her durakta o detayı anlatan kısa bir metin belirir. Site Türkçe ve İngilizce.

Adres: https://tablo.surakaraali.dev

## Tablolar

| Yıl | Tablo | Ressam | Müze |
|---|---|---|---|
| 1434 | Arnolfini Portresi | Jan van Eyck | National Gallery, Londra |
| y. 1490–1510 | Dünyevi Zevkler Bahçesi | Hieronymus Bosch | Prado, Madrid |
| 1533 | Elçiler | Genç Hans Holbein | National Gallery, Londra |
| 1559 | Flaman Atasözleri | Yaşlı Pieter Bruegel | Gemäldegalerie, Berlin |
| 1565 | Karda Avcılar | Yaşlı Pieter Bruegel | Kunsthistorisches Museum, Viyana |
| 1642 | Gece Devriyesi | Rembrandt van Rijn | Rijksmuseum, Amsterdam |
| 1656 | Nedimeler | Diego Velázquez | Prado, Madrid |
| y. 1830–1832 | Kanagawa Açıklarında Büyük Dalga | Katsushika Hokusai | Metropolitan Sanat Müzesi, New York |
| 1884–1886 | Grande Jatte Adası’nda Bir Pazar Öğleden Sonrası | Georges Seurat | Chicago Sanat Enstitüsü |
| 1889 | Yıldızlı Gece | Vincent van Gogh | MoMA, New York |
| 1906 | Kaplumbağa Terbiyecisi | Osman Hamdi Bey | Pera Müzesi, İstanbul |

## Nasıl çalışıyor

- **Kamera:** `assets/tour.js` tabloyu bir `<canvas>` üzerinde çizer. Duraklar arasındaki geçiş, van Wijk ve Nuij'nin (2003) yakınlaşma ve kaydırma yolunu izler: kamera atlayacağı mesafe kadar geri çekilir, sonra hedefe iner. Kaydırma, kritik sönümlü bir yayla yumuşatılır. Küçük bir taban görselin üstüne, yaklaşıldıkça her duraktaki keskin kesit yüklenir.
- **İçerik:** Her tablo `content/paintings/<id>.json` dosyasında. Duraklar, kareler (masaüstü ve telefon için ayrı), metinler, renk paleti, okumalar, zaman çizelgesi ve kaynaklar burada tutulur. Alanlar ve yazım kuralları `content/SCHEMA.md` içinde.
- **Görseller:** `scripts/cut.py`, `source/<id>/scan.jpg` taramasından taban görseli ve durak kesitlerini WebP olarak `assets/img/<id>/` içine yazar. Taramalar boyutları yüzünden repoda yok.
- **Sayfalar:** `scripts/build.mjs`, bağımlılığı olmayan bir Node betiği. İçeriği denetler (yedi durak, satır uzunlukları, iki dil) ve `dist/` içine sayfaları yazar: Türkçe sayfalar `/<tablo>/`, İngilizce sayfalar `/en/<painting>/` adresinde.
- **Formlar:** Öneri ve iletişim formları `src/worker.js` içindeki Cloudflare Worker'a gider. Kayıtlar D1 veritabanında tutulur (`migrations/`), her biri e-postayla bildirilir. Aynı adresten her form için saatte en fazla 5 gönderim kabul edilir. IP adresi saklanmaz, yalnızca tuzlanmış özeti tutulur.
- **Yazı:** Başlıklarda Bodoni Moda, metinde Libre Bodoni.

## Çalıştırma

```bash
npm install
npm run cut        # taramalar source/ içindeyse görselleri yeniden keser
npm run dev        # sayfaları üretir, yerel veritabanını hazırlar, http://localhost:8790
npm test
```

Yayına almadan önce: `wrangler d1 create tablonun-icinde-db` ile veritabanını oluşturup kimliğini `wrangler.jsonc` içine yazın, `wrangler secret put IP_SALT` ile gizli tuzu ekleyin, `npm run db:migrate:remote` ve ardından `npm run deploy` çalıştırın.

## Görseller ve kaynaklar

Bütün tablolar kamu malı. Taramalar Wikimedia Commons'tan; her tablonun kaynakları ve görsel bilgisi kendi sayfasının sonunda yazılı. Yıldızlı Gece'nin Google Art Project taraması Commons'ta tek dosya olarak küçültülemeyecek kadar büyük olduğu için, aynı taramanın dört parçasından birleştirildi.
