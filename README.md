<div align="center">
  <img src="public/kd.svg" alt="Kasaba Hayatı" width="72" height="72" />
  <h1>Kasaba Hayatı</h1>
  <p>Tarayıcıda çalışan, 3D çok oyunculu kasaba yaşam simülasyonu.</p>
</div>

---

## Özellikler

Kasabada neler yapabilirsin?

- 🎣 **Balık tut**: göldeki iskelede olta at, yakaladığını balıkçıya sat.
- 🪵 **Kereste kes**: ağaçlardan kereste çıkar, mobilyacıya sat.
- 📦 **Kargo taşı**: depodan paket al, haritadaki adrese teslim et.
- ✅ **Günlük görevler**: her gün yenilenen görevleri bitir, bonus KD kazan.
- 🛒 **Alışveriş yap**: markette raflardan ürün seç; yiyecek, kıyafet ve mobilya al.
- 📈 **Borsada oyna**: haberlere ve oyuncu işlemlerine göre değişen hisseleri al-sat.
- 🏷️ **2. el pazar**: araç, kıyafet ve mobilyanı ilana koy, diğer oyuncularla ticaret yap.
- 🏠 **Ev sahibi ol**: ev al, döşe, kiraya ver ya da sat; bankada faiz kazan.
- 🚗 **Araç kullan**: kendi arabanı sür, otobüse bin ya da trafikten araba çal.
- 💬 **Sosyalleş**: oyuncularla sohbet et, kasabalılarla arkadaş ol (ya da kavga et).
- 🌙 **Hayatta kal**: açlık ve enerjini yönet; gece sokaklar tehlikeli.
- 🧍 **Karakterini oluştur**: ilk girişte bir kez seç; model, ten ve saç rengi kalıcıdır.

---

## Ekran Görüntüleri

<p align="center"><img src="docs/screenshots/gameplay.png" alt="Kasaba meydanı" /></p>

<table>
  <tr>
    <td width="50%" valign="top">
      <p align="center"><b>Balık tutma</b></p>
      <img src="docs/screenshots/fishing.png" alt="Balık tutma" />
    </td>
    <td width="50%" valign="top">
      <p align="center"><b>Market</b></p>
      <img src="docs/screenshots/market.png" alt="Market" />
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <p align="center"><b>Borsa</b></p>
      <img src="docs/screenshots/borsa.png" alt="Borsa" />
    </td>
    <td width="50%" valign="top">
      <p align="center"><b>2. El Pazar</b></p>
      <img src="docs/screenshots/pazar.png" alt="2. El Pazar" />
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <p align="center"><b>Karakter oluşturma</b></p>
      <img src="docs/screenshots/character-select.png" alt="Karakter oluşturma" />
    </td>
    <td width="50%" valign="top">
      <p align="center"><b>Harita</b></p>
      <img src="docs/screenshots/map.png" alt="Harita" />
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <p align="center"><b>Oynanış kılavuzu</b></p>
      <img src="docs/screenshots/guide.png" alt="Oynanış kılavuzu" />
    </td>
    <td width="50%" valign="top">
      <p align="center"><b>Günlük görevler</b></p>
      <img src="docs/screenshots/quests.png" alt="Günlük görevler" />
    </td>
  </tr>
</table>

<table>
  <tr>
    <td width="72%" valign="top">
      <p align="center"><b>Giriş (masaüstü)</b></p>
      <img src="docs/screenshots/login-desktop.png" alt="Giriş ekranı - masaüstü" />
    </td>
    <td width="28%" valign="top">
      <p align="center"><b>Giriş (mobil)</b></p>
      <img src="docs/screenshots/login-mobile.png" alt="Giriş ekranı - mobil" />
    </td>
  </tr>
</table>

---

## Kontroller

| Tuş | İşlev |
| --- | --- |
| `W` `A` `S` `D` | Yürü / araç sür |
| `Shift` | Koş / hızlı yüz |
| `Fare` / `Tekerlek` | Kamerayı döndür / yakınlaş-uzaklaş |
| `E` | Etkileşim · araca bin / in · araba çal |
| `Space` | Balık çek / el freni |
| `H` | Korna |
| `G` | El salla |
| `Enter` | Sohbet |
| `I` | Envanter |
| `T` | Telefon (banka, borsa, 2. el pazar) |
| `M` | Büyük harita |
| `B` | Evde dekorasyon modu |
| `K` | Oynanış Kılavuzu |
| `Ctrl + F` | FPS göstergesi |
| `Esc` | Menü / pencereyi kapat |

---

## Teknoloji Yığını

- **İstemci:** Three.js, Vite, Vanilla JS & CSS
- **Sunucu:** Node.js (`>=22`), `ws` (WebSocket)
- **Veritabanı:** Yerelde `node:sqlite` (`server/data/kasaba.sqlite`), canlıda `DATABASE_URL` ile PostgreSQL (`pg`)

---

## Canlıya Alma (Render + Neon)

Proje `render.yaml` ile Render üzerinde ücretsiz olarak yayınlanmaya hazırdır:

1. [Neon](https://neon.tech) üzerinden ücretsiz bir PostgreSQL veritabanı oluştur ve bağlantı adresini (`DATABASE_URL`) kopyala.
2. [Render](https://render.com) üzerinde **New → Blueprint** ile bu repoyu bağla.
3. Ortam değişkeni olarak `DATABASE_URL` değerini ekle ve deploy et.

---

## Lokalde Ayağa Kaldırma

### Gereksinimler
- **Node.js 22** veya üzeri (`node -v` ile kontrol edebilirsin)

### 1. Repoyu klonla ve bağımlılıkları kur

```bash
git clone git@github.com:gorkem358/kasaba-hayati.git
cd kasaba-hayati
npm install
```

### 2. Geliştirme modunda başlat

```bash
npm run dev
```

Tarayıcıdan `http://localhost:5173` adresine git. WebSocket oyun sunucusu Vite üzerinden aynı portta (`/ws`) otomatik olarak çalışır.

### 3. Üretim (production) modunda test etmek için

```bash
npm start
```

Bu komut projeyi derler (`vite build`) ve `server/index.js` sunucusunu `http://localhost:8080` (veya `PORT` ortam değişkeni) üzerinde ayağa kaldırır.

### Veritabanı notu
- Lokalde ekstra kurulum gerekmez; ilk çalıştırmada `server/data/kasaba.sqlite` dosyası otomatik oluşturulur.
- İstersen `DATABASE_URL` ortam değişkenini tanımlayarak lokalde de PostgreSQL kullanabilirsin.
