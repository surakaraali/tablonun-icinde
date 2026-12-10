# Tablonun İçinde / Inside the Painting

Otuz ünlü tablonun içinde kaydırarak yapılan turlar. Her tabloda yedi durak var: sayfa aşağı kaydırıldıkça kamera tablonun içine girer, bir detaydan ötekine uçar ve her durakta o detayı anlatan kısa bir metin belirir. Site Türkçe ve İngilizce.

Adres: https://tablo.surakaraali.dev

![Yıldızlı Gece turu: sayfa kaydıkça kamera tablonun içine girer, aya ve gökyüzündeki girdaba iner](docs/tur.webp)

## Görüntüler

![Ana sayfa: Yıldızlı Gece'nin önünde "Bir tablo, birden fazla anlam" başlığı ve iki düğme](docs/ana-sayfa.webp)

<p>
  <img src="docs/tur-ay.webp" width="49%" alt="Yıldızlı Gece, birinci durak: sağ üstteki hilal ve yanında durağın metni">
  <img src="docs/tur-kaplumbaga.webp" width="49%" alt="Kaplumbağa Terbiyecisi, altıncı durak: yerdeki beş kaplumbağa">
  <img src="docs/tur-fuji.webp" width="49%" alt="Kanagawa Açıklarında Büyük Dalga, altıncı durak: dalganın çukurundaki Fuji Dağı">
  <img src="docs/tur-ayna.webp" width="49%" alt="Arnolfini Portresi, beşinci durak: duvardaki dışbükey ayna">
</p>

![Telefonda: ana sayfa, Yıldızlı Gece turunun açılışı ve Kaplumbağa Terbiyecisi'nin bir durağı](docs/telefon.webp)

## Tablolar

| Yıl | Tablo | Ressam | Müze |
|---|---|---|---|
| 1434 | Arnolfini Portresi | Jan van Eyck | National Gallery, Londra |
| y. 1480 | Primavera | Sandro Botticelli | Uffizi Galerisi, Floransa |
| 1480 | Fatih Sultan Mehmet’in Portresi | Gentile Bellini’ye atfedilir | National Gallery, Londra |
| y. 1490–1510 | Dünyevi Zevkler Bahçesi | Hieronymus Bosch | Prado Müzesi, Madrid |
| y. 1495–1498 | Son Akşam Yemeği | Leonardo da Vinci | Santa Maria delle Grazie, Milano |
| 1509–1511 | Atina Okulu | Raffaello | Stanza della Segnatura, Vatikan |
| 1533 | Elçiler | Genç Hans Holbein | National Gallery, Londra |
| 1559 | Flaman Atasözleri | Yaşlı Pieter Bruegel | Gemäldegalerie, Berlin |
| 1563 | Kana’daki Düğün | Paolo Veronese | Louvre Müzesi, Paris |
| 1565 | Karda Avcılar | Yaşlı Pieter Bruegel | Kunsthistorisches Museum, Viyana |
| 1590–1591 | Vertumnus | Giuseppe Arcimboldo | Skokloster Şatosu, İsveç |
| 1599–1600 | Aziz Matta’nın Çağrılışı | Caravaggio | San Luigi dei Francesi, Roma |
| 1642 | Gece Devriyesi | Rembrandt van Rijn | Rijksmuseum, Amsterdam |
| 1656 | Nedimeler | Diego Velázquez | Prado Müzesi, Madrid |
| y. 1666–1668 | Resim Sanatı | Johannes Vermeer | Kunsthistorisches Museum, Viyana |
| 1805–1807 | Napolyon’un Taç Giyme Töreni | Jacques-Louis David | Louvre Müzesi, Paris |
| 1814 | 3 Mayıs 1808 | Francisco de Goya | Prado Müzesi, Madrid |
| 1818–1819 | Medusa’nın Salı | Théodore Géricault | Louvre Müzesi, Paris |
| y. 1830–1832 | Kanagawa Açıklarında Büyük Dalga | Katsushika Hokusai | Metropolitan Sanat Müzesi, New York |
| 1830 | Halka Yol Gösteren Özgürlük | Eugène Delacroix | Louvre Müzesi, Paris |
| 1854–55 | Ressamın Atölyesi | Gustave Courbet | Musée d’Orsay, Paris |
| 1876 | Moulin de la Galette Balosu | Pierre-Auguste Renoir | Musée d’Orsay, Paris |
| 1877 | Paris Sokağı; Yağmurlu Gün | Gustave Caillebotte | Chicago Sanat Enstitüsü, Chicago |
| y. 1879 | Yılan Oynatıcısı | Jean-Léon Gérôme | Clark Art Institute, Williamstown |
| 1882 | Folies-Bergère’de Bir Bar | Édouard Manet | Courtauld Galerisi, Londra |
| 1884–1886 | Grande Jatte Adası’nda Bir Pazar Öğleden Sonrası | Georges Seurat | Chicago Sanat Enstitüsü, Chicago |
| 1889 | Yıldızlı Gece | Vincent van Gogh | Modern Sanat Müzesi (MoMA), New York |
| 1897–1898 | Nereden Geliyoruz? Neyiz? Nereye Gidiyoruz? | Paul Gauguin | Museum of Fine Arts, Boston |
| 1906 | Kaplumbağa Terbiyecisi | Osman Hamdi Bey | Pera Müzesi, İstanbul |
| 1908 | Öpücük | Gustav Klimt | Belvedere, Viyana |

## Nasıl çalışıyor

- **Kamera:** `assets/tour.js` tabloyu bir `<canvas>` üzerinde çizer. Duraklar arasındaki geçiş, van Wijk ve Nuij'nin (2003) yakınlaşma ve kaydırma yolunu izler: kamera atlayacağı mesafe kadar geri çekilir, sonra hedefe iner. Kaydırma, kritik sönümlü bir yayla yumuşatılır. Küçük bir taban görselin üstüne, yaklaşıldıkça her duraktaki keskin kesit yüklenir.
- **İçerik:** Her tablo `content/paintings/<id>.json` dosyasında. Duraklar, kareler (masaüstü ve telefon için ayrı), metinler, renk paleti, okumalar, zaman çizelgesi ve kaynaklar burada tutulur. Alanlar ve yazım kuralları `content/SCHEMA.md` içinde.
- **Görseller:** `scripts/cut.py`, `source/<id>/scan.jpg` taramasından taban görseli, durak kesitlerini ve ana sayfanın telefonda yüklediği küçük odak kesitini (`focus-s.webp`) WebP olarak `assets/img/<id>/` içine yazar. Taramalar boyutları yüzünden repoda yok.
- **Sayfalar:** `scripts/build.mjs`, bağımlılığı olmayan bir Node betiği. İçeriği denetler (yedi durak, satır uzunlukları, iki dil) ve `dist/` içine sayfaları yazar: Türkçe sayfalar `/<tablo>/`, İngilizce sayfalar `/en/<painting>/` adresinde. Bütün tablolar eskiden yeniye `/tablolar/` ve `/en/paintings/` sayfasında.
- **Çerçeve:** `scripts/frame.mjs`, ana sayfanın sonundaki yaldızlı çerçeveyi bir yükseklik haritası olarak oyar (yumuşak pervazlar, ortada sarmallı bir dal, köşelerde bir göbekten çıkıp kıvrılan iki kol), sol üstten gelen ışıkla mat, eskimiş altın gibi aydınlatır ve `assets/frame.webp` olarak yazar. `cwebp` gerekir.
- **Formlar:** Öneri ve iletişim formları `src/worker.js` içindeki Cloudflare Worker'a gider. Kayıtlar D1 veritabanında tutulur (`migrations/`), her biri e-postayla bildirilir. Aynı adresten her form için saatte en fazla 5 gönderim kabul edilir. IP adresi saklanmaz; tuzlanmış özeti yalnızca saatlik sınır için tutulur ve bir saat sonra silinir. Alan uzunluk sınırları `src/worker.js` içindeki `FORMS`'ta durur, `build.mjs` aynılarını form alanlarına yazar.
- **Yazı:** Başlıklarda Bodoni Moda, metinde Libre Bodoni.
- **Tanıtım videosu:** `node scripts/video/record.mjs web|phone [tr|en]`, `dist/` içindeki siteyi başsız Chrome'da sanal bir saatle oynatır: sayfanın zamanlayıcıları, `requestAnimationFrame` ve bütün CSS geçişleri her ekran görüntüsü arasında tam 1/60 saniye ilerler, böylece kayıt ne kadar yavaş olursa olsun kamera akıcı kayar. Kareleri `scripts/video/encode.swift` Mac'in kendi kodlayıcısıyla 60 fps H.264 videoya çevirir (Xcode gerekir); videolar repoda olmayan `video/` klasörüne yazılır. Yukarıdaki görseller de bu kayıtlardan.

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
