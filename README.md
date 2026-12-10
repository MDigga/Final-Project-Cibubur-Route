# Cibubur Route — Aplikasi Navigasi Mall Cibubur

Aplikasi web navigasi multi-tujuan ala Grab / Gojek berbasis **Leaflet 2D + OpenStreetMap** untuk merutekan **5 titik tetap seluruh mall di koridor Cibubur**. Aplikasi ini membandingkan dua metode penentuan rute—**Sesuai Urutan** dan **Otomatis (Greedy Algorithm)**—menggunakan **Rute Jalan Nyata (OSRM)** maupun **Garis Lurus (Rumus Haversine)**, serta dilengkapi **simulasi animasi panah bergerak yang meninggalkan jejak**.

---

## Simulasi Video & Demo Interaktif

> **Live Demo (GitHub Pages):** _Aktifkan GitHub Pages di repo Anda lalu tempel tautannya di sini, misal: `https://<username>.github.io/Final-Project-Cibubur-Route/`_

### Video / Animasi Simulasi Aplikasi

![Simulasi Interaktif RuteKita Cibubur](assets/demo-simulation.svg)

> Animasi di atas memperlihatkan peralihan otomatis dari mode **Sesuai Urutan** (rute zig-zag) ke **Otomatis (Greedy Algorithm)** pada 5 titik tetap mall Cibubur beserta panah bergerak yang meninggalkan jejak emas.

### Apa yang Ditampilkan dalam Simulasi Interaktif?
1. **Pemilihan 1 Titik Awal (`A`) & >1 Mall Tujuan (`1, 2, ...`)** dari 5 dot tetap mall Cibubur di peta atau bar atas.
2. **Perbandingan Real-Time** antara mode **Sesuai Urutan** vs **Otomatis (Greedy)** lengkap dengan garis rute biru (aktif) dan garis abu-abu putus-putus (pembanding).
3. **Animasi Panah Berjejak** (tombol **Mulai** pada HUD kiri bawah) dengan kecepatan `1x`, `2x`, `4x` yang meninggalkan garis jejak emas dan titik breadcrumb di sepanjang rute.

---

## Daftar 5 Titik Tetap (Mall di Cibubur)

Aplikasi memetakan seluruh titik tujuan secara tetap pada 5 mall utama di kawasan Cibubur (dot tidak digeser acak):

| No | Nama Mall | Lokasi | Koordinat (`lat, lng`) |
| :-: | :--- | :--- | :--- |
| 1 | **Cibubur Junction** | Jl. Jambore No. 1, Cibubur | `-6.36980, 106.89420` |
| 2 | **Trans Studio Mall Cibubur** | Jl. Alternatif Cibubur No. 230A | `-6.37529, 106.90198` |
| 3 | **Plaza Cibubur** | Jl. Alternatif Cibubur Km. 2 | `-6.37603, 106.91529` |
| 4 | **Mal Ciputra Cibubur** | Jl. Alternatif Cibubur Km. 4 | `-6.38334, 106.92579` |
| 5 | **Living World Kota Wisata** | Jl. Boulevard Kota Wisata, Cibubur | `-6.36948, 106.95957` |

---

## Alur Cara Kerja & Perbandingan Algoritma

### 1. Mode Sesuai Urutan (`solveSequential`)
Mengunjungi mall tujuan persis mengikuti urutan yang dipilih pengguna (`Awal → Tujuan 1 → Tujuan 2 → ...`).

### 2. Mode Otomatis / Greedy Algorithm (`solveGreedy`)
Urutan input pengguna diabaikan. Dimulai dari **Titik Awal**, di setiap langkah algoritma selalu memilih **mall tujuan yang belum dikunjungi dengan jarak terdekat**, lalu pindah ke mall tersebut dan mengulanginya hingga seluruh mall tujuan dikunjungi.

### 3. Output Lengkap untuk Kedua Mode
- **Garis rute di peta** (jalur aktif hijau + garis abu-abu putus-putus sebagai rute pembanding).
- **Urutan kunjungan mall** (`Awal → #1 → #2 → ...`) lengkap dengan badge `#order` pada dot mall di peta.
- **Jarak tiap ruas** (`Ruas 1`, `Ruas 2`, dst.) dan **Total Jarak** + estimasi waktu tempuh.
- **Simulasi Panah Berjejak:** Tombol **Mulai / Jeda / Ulang** (`1x`, `2x`, `4x`) menggerakkan ikon panah mengikuti jalur rute sambil meninggalkan **garis jejak emas dan titik-titik jejak**.
- **Dua Metode Jarak:** Bisa beralih antara **Jalan Raya (OSRM)** dan **Garis Lurus (Rumus Haversine)**.

---

## Cara Menjalankan Proyek

1. **Cara Paling Cepat:** Klik dua kali file `index.html` di browser (Chrome / Edge / Firefox).
2. **Menggunakan Server Lokal Windows:** Jalankan `start.bat` lalu buka `http://localhost:8080`.
3. **Menggunakan VS Code Live Server:** Klik kanan `index.html` → **Open with Live Server**.

---

## Struktur File & Penjelasan Kode (Mudah Dipelajari)

| File | Tugas Utama |
| :--- | :--- |
| `index.html` | Struktur halaman HTML: katalog 5 mall Cibubur, daftar rute terpilih, kontrol algoritma, peta `#map`, dan panel simulasi. |
| `styles.css` | Tata letak aplikasi, tampilan dot mall tetap di peta, warna aksesibel, dan layout responsif. |
| `js/algorithms.js` | **Logika matematika & algoritma murni**: Rumus Haversine, matriks jarak, `solveSequential`, dan `solveGreedy`. |
| `js/routing.js` | **Layanan rute jalan OpenStreetMap**: OSRM Table API (matriks jarak jalan), OSRM Route API (garis rute jalan), dan fallback Haversine. |
| `js/map2d.js` | **Pengontrol peta 2D Leaflet**: render 5 dot tetap mall Cibubur (`L.marker`), garis rute (`L.polyline`), serta `RouteAnimator` (animasi panah + jejak garis & titik `L.circleMarker`). |
| `js/app.js` | **Pengatur alur aplikasi**: data koordinat `CIBUBUR_MALLS`, logika klik titik mall, sinkronisasi state, dan rendering hasil rute ke UI. |

---

## Penjelasan Singkat Algoritma

### Rumus Haversine (`haversineDistanceKm`)
Menghitung jarak permukaan bumi antara dua koordinat $(\text{lat}_1, \text{lng}_1)$ dan $(\text{lat}_2, \text{lng}_2)$ dengan $R = 6371\text{ km}$:

$$
a = \sin^2\left(\frac{\Delta \text{lat}}{2}\right) + \cos(\text{lat}_1)\cdot\cos(\text{lat}_2)\cdot\sin^2\left(\frac{\Delta \text{lng}}{2}\right)
$$
$$
d = 2R \cdot \text{atan2}\left(\sqrt{a}, \sqrt{1-a}\right)
$$

### Algoritma Greedy — Nearest Neighbor (`solveGreedy`)
1. Tandai Titik Awal (`0`) sudah dikunjungi (`visited = {0}`), posisi saat ini `currentIdx = 0`.
2. Selama belum semua mall tujuan dikunjungi:
   - Periksa seluruh mall tujuan yang belum ada di `visited`.
   - Pilih mall dengan nilai `distancesKm[currentIdx][candidateIdx]` paling kecil.
   - Tambahkan ke urutan kunjungan, tandai di `visited`, dan pindah ke mall tersebut.
3. Hitung jarak tiap ruas dan total jarak seluruh perjalanan. Kompleksitas waktu: $O(n^2)$.

## Video Demo Lengkap
** [('Video/VideoInteraktif.mp4')] (./Video/VideoInteraktif.mp4)**