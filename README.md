<div align="center">

  # 💛💙 Fenerbahçe 1907 — Çok Branşlı Canlı Takip & Tahmin Ligi

  <p align="center">
    <strong>Sıfır maliyetli (0 ₺) tam yığın mimariyle Futbol, Basketbol (EuroLeague, BSL, KBSL) ve Voleybol canlı skorları, 7 kaynaklı haber toplayıcı, arka plan marş oynatıcısı, gerçek zamanlı bildirim motoru ve arkadaş grubu tahmin ligi.</strong>
  </p>

  <p align="center">
    <a href="https://expo.dev"><img src="https://img.shields.io/badge/Expo-SDK%2057-000020?style=for-the-badge&logo=expo&logoColor=white" alt="Expo SDK 57" /></a>
    <a href="https://reactnative.dev"><img src="https://img.shields.io/badge/React%20Native-0.86-20232A?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React Native" /></a>
    <a href="https://react.dev"><img src="https://img.shields.io/badge/React-19.2-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React 19" /></a>
    <a href="https://www.typescriptlang.org"><img src="https://img.shields.io/badge/TypeScript-6.0-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" /></a>
    <img src="https://img.shields.io/badge/Cloudflare%20Worker-0%E2%82%BA-F38020?style=for-the-badge&logo=cloudflare&logoColor=white" alt="Cloudflare Worker" />
    <img src="https://img.shields.io/badge/CI-Biome%20%2B%20TSC%20%2B%20Vitest-10B981?style=for-the-badge" alt="CI Checks" />
  </p>

  <br />

  <img src="store_assets/feature_graphic_tr.png" alt="Fenerbahçe 1907 — Özellik Grafiği" width="100%" />

</div>

---

## 📱 Uygulama Görselleri

<div align="center">
  <table>
    <tr>
      <td align="center" width="33%">
        <img src="store_assets/screenshots_tr/01_ana_sayfa.png" alt="Ana Sayfa ve Canlı Skor" width="240" />
        <br /><sub><b>Ana Sayfa & Canlı Nabız</b></sub>
      </td>
      <td align="center" width="33%">
        <img src="store_assets/screenshots_tr/02_fikstur.png" alt="Çok Branşlı Fikstür" width="240" />
        <br /><sub><b>Çok Branşlı Fikstür</b></sub>
      </td>
      <td align="center" width="33%">
        <img src="store_assets/screenshots_tr/03_puan_durumu.png" alt="6 Lig Canlı Puan Durumu" width="240" />
        <br /><sub><b>6 Lig Canlı Puan Durumu</b></sub>
      </td>
    </tr>
    <tr>
      <td align="center" width="33%">
        <img src="store_assets/screenshots_tr/04_marslar.png" alt="Global Marşlar Oynatıcısı" width="240" />
        <br /><sub><b>Global Marşlar & Sözler</b></sub>
      </td>
      <td align="center" width="33%">
        <img src="store_assets/screenshots_tr/05_haberler.png" alt="7 Kaynaklı Haber Akışı" width="240" />
        <br /><sub><b>7 Kaynaklı Haber Akışı</b></sub>
      </td>
      <td align="center" width="33%">
        <img src="store_assets/screenshots_tr/06_koyu_tema.png" alt="Karanlık Tema Deneyimi" width="240" />
        <br /><sub><b>Premium Karanlık Tema</b></sub>
      </td>
    </tr>
  </table>
</div>

---

## 🏗️ Sistem Mimarisi

Uygulama, tek yönlü katman sınırlarına (**0 döngüsel bağımlılık**) sahip **Feature-Sliced** mobil mimari ile **0 ₺ Cloudflare Edge BFF** (`worker/`) katmanını birleştirir:

```mermaid
flowchart LR
  subgraph Client["React Native / Expo SDK 57 (New Architecture)"]
    UI["app/ Screens & features/ UI"]
    Hooks["hooks/useSportsQueries (TanStack Query v5)"]
    Services["services/ + Typed DTOs (types/api.ts)"]
    Parsers["features/*/parsers (Pure & Tested)"]
    Cache["utils/storage (In-Memory Map + Deferred SQLite)"]
    UI --> Hooks --> Services --> Parsers
    Services --> Cache
  end

  subgraph Feeds["Ücretsiz Çoklu Veri Kaynakları"]
    ESPN["ESPN Soccer (Süper Lig, ŞL, UEL, UECL)"]
    EL["EuroLeague v2/v3 + Live Boxscore"]
    TBF["Resmi TBF API (BSL & KBSL)"]
    TVF["TVF Voleybol (Sultanlar & Efeler)"]
    RSS["7 Kaynaklı RSS + Atom Haberler"]
    Weather["Open-Meteo (Kadıköy Hava Durumu)"]
  end

  subgraph Edge["Cloudflare Free Tier BFF (worker/)"]
    Worker["Worker HTTP API & Cron"]
    DO["Durable Object (MatchWatcher)"]
    D1["D1 SQLite (Devices & Predictions)"]
    Push["Expo Push & ntfy.sh"]
    Worker --> DO --> Push
    Worker --> D1
  end

  Services --> Feeds
  Services <--> Worker
  DO --> ESPN
  DO --> EL
```

---

## ⚡ Performans Mühendisliği & Mimari Öne Çıkanlar

| Alan | Uygulanan Optimizasyon | Etki |
| :--- | :--- | :--- |
| **Hermes JS Thread** | `utils/dateTime.ts` içinde tekil (singleton) `Intl.DateTimeFormat` örnekleri | Sıcak döngüde 600+ ICU nesne tahsisi sıfırlandı |
| **Kooperatif Parsing** | `utils/performance.ts` (`yieldToMain`) + `parseRssXml(..., maxItems = 15)` erken çıkış | 2.5 MB+ HTML/XML/JSON parse sırasında 0 frame drop |
| **Kalıcı Önbellek** | `PersistedEnvelope<T>` (`updatedAt` + bellek öncelikli okuma + geciktirilmiş SQLite yazımı) | Sekme geçişlerinde gereksiz yeniden fetch ve disk kilidi elendi |
| **Audio Context Ayrımı** | `AnthemControlsContext` / `AnthemProgressContext` ayrımı + lazy `useAudioPlayer(null)` | Açılışta sıfır ses ağı trafiği; 4Hz re-render yalnızca progress bar leaf'inde |
| **Animasyon & Render** | Kart başına tek `SkeletonPulse` worklet'i, `cancelAnimation` cleanup, `freezeOnBlur: true` | 60+ paralel animasyon 1–4'e indi; arka plan sekmeleri 0 CPU harcar |
| **Liste & Görseller** | `CloudinaryImage` (`recyclingKey`, `transition={0}`), memoized row'lar ve Android `FlatList` windowing | 60fps kaydırma, anında logo geri dönüşümü |

---

## 🌟 Özellikler

### 🏠 1. Modüler Ana Sayfa & Canlı Nabız
- **Canlı Ticker & Maç Hero Kartı:** Maç sürerken otomatik 15 sn polling (TanStack Query), sekme odakta değilken otomatik duran geri sayım ve `Europe/Istanbul` takvim günüyle doğru **"BUGÜN MAÇ GÜNÜ!"** tespiti.
- **Maç Günü Hava Durumu:** Kadıköy iç saha maçlarında Open-Meteo üzerinden canlı sıcaklık ve hava durumu.
- **Puan Durumu Önizlemesi & Tarihte Bugün:** Süper Lig'de Fenerbahçe sabitlenmiş canlı tablo özeti ve 28 olaylı kulüp tarihi kartı.

### ⚽ 2. Canlı Maç Merkezi 2.0 (`app/mac/[id].tsx`)
- **Futbol (ESPN):** Dakika dakika Türkçe olaylar, sarı/kırmızı kartlar, VAR kararları, çarpışma çözücülü dinamik saha dizilişi, istatistiklerden hesaplanan momentum ve gol anında canlı banner + haptic titreşim.
- **Basketbol (EuroLeague + TBF BSL & KBSL):** Resmi canlı çeyrek skorları, 2/3 sayı ve serbest atış yüzdeleri, ilk 5 & kenar kadro ve hakem/yayıncı bilgisi.
- **Voleybol (TVF):** Sultanlar Ligi ve Efeler Ligi canlı/bitmiş set skorları ve set istatistikleri.
- **Skor Tahmini & Tek Tık Hatırlatma (🔔):** Maç başlamadan skor kaydetme (3P tam skor / 1P doğru sonuç) ve 1 saat / 15 dk öncesi için yerel hatırlatma planlama.

### 🏆 3. Arkadaş Tahmin Ligi (`app/tahmin-ligi.tsx`)
- **Oda Kodu & Takma Ad:** `FBXXXX` oda kodu oluşturup arkadaş grubuyla aynı sıralamada yarışma (`worker/` D1 veritabanı üzerinden bulut senkronizasyonu veya çevrimdışı yerel mod + paylaşım kartı).

### 👥 4. 6 Branş Kadro & Oyuncu Profili (`app/sporcular.tsx`)
- **Çok Kaynaklı Canlı Kadrolar:** Futbolda ESPN (+ sezon istatistiği & fiziksel profil), Erkek Basketbolda **EuroLeague v2/v3** (TBF BSL & Wikipedia yedekli), Kadın Basketbolda **resmi TBF KBSL API**, Voleybolda Wikipedia ve diğer branşlarda güncel sezon listeleri.

### 🔔 5. Bildirim Merkezi & Cloudflare Maç Motoru (`app/bildirimler.tsx` & `worker/`)
- **Sunucusuz Yerel Hatırlatmalar:** `expo-notifications` ile maçtan 1 saat ve 15 dk önce yerel uyarılar.
- **7/24 Cloudflare Edge BFF:** `worker/` klasöründeki Cron + SQLite Durable Object (`MatchWatcher`) + D1 altyapısı sayesinde cihaz/bilgisayar kapalıyken bile gol, kırmızı kart, VAR iptali ve çeyrek sonu bildirimleri.

### 🎵 6. Global Marşlar Oynatıcısı (`app/(tabs)/marslar.tsx`)
- **Arka Plan Sesi & Yüzen Mini Oynatıcı:** Lazy ses yükleme, tüm ekranlarda görünen `MiniAnthemPlayer`, favoriler, karıştırma, tek parça/liste tekrar, ±10 sn sarma ve söz modalı.

### 📊 7. Puan Durumları, Derbi Merkezi, Tarih Arşivi & 7 Kaynaklı Haber Akışı
- **Puan Durumu (`app/puan-durumu.tsx`):** Trendyol Süper Lig, BSL (Erkek), EuroLeague, KBSL (Kadın), UEFA Avrupa Ligi ve UEFA Şampiyonlar Ligi tabloları.
- **7 Kaynaklı RSS + Atom Haber Akışı (`app/haberler.tsx`):** A Spor, NTV Spor (Futbol/Basketbol/Voleybol Atom), Hürriyet, Habertürk, CNN Türk, Anadolu Ajansı ve Fotomaç tek akışta, başlık/link tekilleştirme ve kaynak filtresiyle.
- **Derbi Merkezi (`app/derbi-merkezi.tsx`) & Tarih Arşivi (`app/tarih-arsivi.tsx`):** GS, BJK ve TS form/rekabet özeti ve 1907'den bugüne 28 dönüm noktası.

---

## 🛠️ Teknoloji Yığını

| Katman | Teknoloji |
| :--- | :--- |
| **İstemci** | Expo SDK 57, React 19.2, React Native 0.86, Expo Router, TypeScript 6.0 |
| **Durum & Önbellek** | TanStack Query v5, `expo-sqlite` kalıcı depolama (`PersistedEnvelope`) |
| **Medya & UI** | `expo-audio`, `expo-image`, `expo-haptics`, `react-native-reanimated`, Aydınlık/Karanlık Tema |
| **Bildirimler** | `expo-notifications`, `ntfy.sh`, Expo Push Service |
| **Edge BFF (0 ₺)** | Cloudflare Workers + D1 SQLite + SQLite Durable Objects (`worker/`) |
| **Kalite & CI** | Biome (`npm run lint`), TypeScript (`npm run typecheck`), Vitest (`npm test`), GitHub Actions |

---

## 📁 Proje Yapısı

```text
fenerbahce-app/
├── app/
│   ├── (tabs)/
│   │   ├── index.tsx           # Modüler Ana Sayfa
│   │   ├── fikstur.tsx         # Çok Branşlı Fikstür (EuroLeague/BSL/KBSL alt filtreli)
│   │   ├── marslar.tsx         # Marşlar & Besteler
│   │   ├── daha.tsx            # Tema, Özet & Kısayollar
│   │   └── _layout.tsx         # freezeOnBlur etkin sekme düzeni
│   ├── mac/[id].tsx            # Canlı Maç Merkezi (Futbol / Basketbol / Voleybol)
│   ├── tahmin-ligi.tsx         # Çok Oyunculu Arkadaş Tahmin Ligi
│   ├── bildirimler.tsx         # Bildirim Merkezi & Worker Eşitleme
│   ├── tarih-arsivi.tsx        # 1907'den Bugüne Tarih Arşivi
│   ├── sporcular.tsx           # 6 Branş Kadro & Oyuncu İstatistikleri
│   ├── puan-durumu.tsx         # 6 Lig Canlı Puan Durumu
│   ├── derbi-merkezi.tsx       # GS / BJK / TS Derbi Merkezi
│   ├── haberler.tsx            # 7 Kaynaklı RSS & Atom Haber Akışı
│   └── _layout.tsx             # Kök Query, Tema, Arka Plan Sync & Mini Player
├── components/                 # Ortak UI bileşenleri (CloudinaryImage, MatchCard, Skeleton, RetryEmptyState)
├── features/                   # Özelliğe göre UI ve saf parser'lar (home, matches, anthems, squads)
├── hooks/                      # TanStack Query kancaları ve canlı polling stratejileri
├── services/                   # Çoklu API istemcileri, kalıcı cache, bildirim & tahmin ligi
├── context/                    # ThemeContext & bölünmüş AnthemPlayerContext (Controls / Progress)
├── types/                      # Domain modelleri (index.ts) ve API DTO şemaları (api.ts)
├── utils/                      # dateTime (singleton Intl), performance, storage, safeFetch, cloudinary
├── worker/                     # Cloudflare Free Tier BFF (Cron + DO + D1 + Push + Tahmin API)
├── __tests__/                  # Vitest birim testleri (13 test paketi)
├── store_assets/               # Konnev Standart mağaza görselleri (TR & EN, 1080×2160 + 1024×500 + 512×512)
├── biome.json                  # Biome linter yapılandırması
├── .env.example                # Opsiyonel ortam değişkenleri şablonu
└── .github/workflows/ci.yml    # Lint + Typecheck + Test + Worker CI hattı
```

---

## 🚀 Kurulum, Kalite Kontrolleri ve Dağıtım

### 1. Kurulum & Doğrulama
```bash
npm install
cp .env.example .env
npm run lint
npm run typecheck
npm test
npx expo start
```

### 2. Cloudflare Worker Maç Motoru (0 ₺)
Ayrıntılı kurulum için [worker/README.md](worker/README.md) dosyasına bakın:
```bash
cd worker
npm install
npm run typecheck
npx wrangler login
npx wrangler deploy
```

### 3. Android APK Üretme & OTA Güncelleme (`eas.json`)
```bash
npx eas build --platform android --profile preview
npx eas update --channel preview
```

---

## ⚖️ Yasal Bilgilendirme & Marka Reddi (Unofficial Fan Project)

> **TR:** Bu proje, **Fenerbahçe Spor Kulübü'nün resmi uygulaması değildir**; kulüp ile herhangi bir resmi bağı, ortaklığı veya sponsorluğu bulunmamaktadır. Tamamen **kişisel kullanım, yazılım geliştirme portfolyosu ve eğitim** amaçlı geliştirilmiştir; **reklam, ücretli abonelik veya ticari gelir amacı taşımaz**. "Fenerbahçe" adı, armaları, takım adları ve diğer tüm tescilli markalar ilgili hak sahiplerine aittir. Maç, puan durumu ve haber verileri kamuya açık üçüncü taraf spor kaynaklarından anlık olarak okunur. Hak sahiplerinin talebi halinde ilgili herhangi bir içerik derhal kaldırılır.
>
> **EN:** *This is an **unofficial, independent, non-commercial fan-made portfolio project**. It is not affiliated with, endorsed by, or sponsored by Fenerbahçe Spor Kulübü. Zero monetization, zero ads. All trademarks, club names, and crests belong to their respective owners. All live sports data is aggregated from publicly accessible endpoints for personal and educational demonstration.*

---

## 📄 Lisans
Bu projenin kaynak kodu [MIT Lisansı](LICENSE) altında lisanslanmıştır. Üçüncü taraf markalar ve medya içerikleri bu lisansın kapsamı dışındadır ve ilgili hak sahiplerine aittir.
