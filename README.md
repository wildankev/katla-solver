# Wordle & Katla Solver

Solver cepat berbasis **Shannon Entropy** dan **Minimax** untuk **Wordle (EN)** dan **Katla (ID)**. Berjalan sepenuhnya di browser (tanpa backend) dan dirancang nyaman dipakai di **web mobile** maupun **web desktop**.

## Fitur Utama

- **Dual Mode (`EN` / `ID`)**: Toggle bahasa di pojok kiri atas untuk berpindah antara **Wordle (EN)** dan **Katla (ID)**; progres papan masing-masing mode tersimpan otomatis di browser (`localStorage`).
- **Alur Praktis**:
  1. Ketik kata yang kamu masukkan di game asli (lewat keyboard fisik atau keyboard layar QWERTY), atau klik langsung saran kata.
  2. **Klik/tap kotak huruf** untuk mengganti warna verdict (`Abu-abu → Kuning → Hijau`).
  3. Tekan **Cari Saran** (`Enter`) untuk melihat rekomendasi kata terbaik berikutnya.
- **Tab Saran yang Bisa Disembunyikan & Ditampilkan**:
  - Toggle **`Saran`** di pojok kanan atas untuk membuka atau menyembunyikan tab samping (`Saran Kata` & `Semua Cocok` lengkap dengan filter pencarian wildcard).
  - Saat tab disembunyikan, papan tetap bersih di tengah dan chip saran teratas tetap muncul di bawah tombol agar bisa langsung diklik.
- **Performa Cepat (Web Worker + TypedArray)**:
  - Perhitungan entropi & minimax memakai `Uint8Array` / `Int32Array` dan encoding pola basis-3 (`0..242`) di background thread agar UI tetap mulus.
  - Menangani aturan huruf ganda NYT Wordle & Katla secara akurat (2-pass).
- **Kamus Lengkap + Dukungan Offline (PWA)**:
  - Kamus bawaan sudah siap pakai secara offline dan otomatis disinkronkan di browser (`IndexedDB`) dengan kamus resmi online saat ada internet.
  - Dilengkapi **Service Worker** (`sw.js`) sehingga tetap bisa dibuka saat offline, tautan cek arti **KBBI** pada mode Katla, **soft warning** jika kata tidak ada di kamus, serta opsi **Import Kamus Custom**.
- **Tema & Shortcut**:
  - Mode **Gelap**, **Terang**, dan **High Contrast**, pilihan metode **Entropi** atau **Minimax**, serta **Hard Mode** di menu Pengaturan (`⚙️`).
  - Shortcut desktop: `A–Z`, `Enter`, `Backspace`, angka `1–5` untuk ganti warna kotak baris aktif, klik kanan untuk putar warna mundur, dan `Ctrl+Z` untuk Undo.

## Menjalankan Secara Lokal

Tidak perlu `npm install` — cukup jalankan server statis:

```bash
npm run dev
```

Atau lewat Python:

```bash
python -m http.server 8080
```

Buka `http://localhost:8080` di desktop, atau buka alamat LAN `http://<IP-LOKAL>:8080` yang tampil di terminal dari browser HP dalam Wi-Fi yang sama.

## Pengujian & Sinkronisasi Kamus

- Jalankan unit test:
  ```bash
  npm test
  ```
- Sinkronisasi kamus offline dari sumber publik (opsional, membutuhkan koneksi internet):
  ```bash
  npm run sync:dicts
  ```

## Deploy

Proyek ini berisi file statis murni tanpa langkah build, sehingga bisa langsung di-deploy ke **GitHub Pages**, **Vercel**, **Netlify**, atau **Cloudflare Pages**.
