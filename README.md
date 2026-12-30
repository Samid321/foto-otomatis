# Foto Otomatis

Aplikasi web Flask untuk mengambil foto dari kamera browser secara otomatis dan menyiapkannya sebagai dataset **Aman** dan **Tidak aman**. Foto diunggah langsung ke Backblaze B2 sehingga aplikasi dapat berjalan sebagai Python serverless function di Vercel.

## Fitur Utama

- **Preview kamera langsung** menggunakan `getUserMedia` browser.
- **Hitung mundur 5 detik** sebelum pengambilan dimulai.
- **Pengambilan frame otomatis** secara terus-menerus selama sesi rekaman berlangsung.
- **Pilihan kategori** sebelum sesi rekaman dimulai (Aman / Tidak aman).
- **Foto ditahan sementara** di browser sebelum diunggah ke B2 (tidak membuang ruang storage Vercel).
- **Batas penyimpanan sementara** sebesar 500 MB di sisi server (di `/tmp`).
- **Pengelompokan foto per kategori** sebelum diemas menjadi arsip `.tar`.
- **Auto-pembuatan `.tar`** per kategori di backend (folder `aman/` dan `tidak_aman/` terpisah).
- **Tombol untuk menghapus seluruh foto** dan arsip sementara.

## Teknologi yang Digunakan

- **Python 3.10+** — Logika server, Flask, Backblaze B2 API.
- **Flask** — Framework web untuk endpoint API dan halaman.
- **Backblaze B2 API** — Layanan penyimpanan object cloud.
- **HTML5 / Tailwind CSS** — Tampilan antarmuka browser (via CDN).
- **JavaScript (ES6)** — Logika kamera, countdown, pengumpulan foto ke state, dan pengiriman payload ke API.
- **tarfile / io** — Modul Python untuk mengemas file menjadi arsip `.tar` di memori.
- **Vercel** — Platform deployment untuk Python serverless function.

## Struktur Folder Proyek

```text
foto-otomatis/
├── app.py                  # Server Flask, API Backblaze B2, dan fungsi pengemasan .tar
├── api/index.py            # Entry point Vercel (serverless function wrapper)
├── vercel.json             # Konfigurasi deployment Vercel
├── data.py                 # Skrip OpenCV standalone (opsional)
├── remove.py               # Utilitas penghapusan foto
├── requirements.txt        # Dependensi Python
├── .env.example            # Contoh konfigurasi Backblaze B2
├── static/
│   └── app.js              # Logika antarmuka browser (kamera, capture, upload)
└── templates/
    └── index.html          # Tampilan aplikasi HTML + embedded Tailwind CSS
```

## Cara Instalasi dan Menjalankan Secara Lokal

### 1. Clone Repository

```bash
git clone https://github.com/Samid321/foto-otomatis.git
cd foto-otomatis
```

### 2. Buat Virtual Environment

**Linux/macOS:**

```bash
python -m venv .venv
source .venv/bin/activate
```

**Windows PowerShell:**

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
```

### 3. Install Dependensi

```bash
pip install -r requirements.txt
```

### 4. Konfigurasi Backblaze B2

Salin file konfigurasi contoh:

```bash
cp .env.example .env
```

Isi `.env`:

```env
B2_KEY_ID=your_backblaze_key_id
B2_APP_KEY=your_backblaze_application_key
```

Jangan commit file `.env` karena berisi kredensial rahasia.

### 5. Jalankan Aplikasi

```bash
python app.py
```

Buka `http://127.0.0.1:5000` di browser. Untuk kamera, browser harus mendapat izin akses webcam.

## Deploy ke Vercel

1. Push project ke GitHub.
2. Import repository tersebut dari dashboard Vercel.
3. Tambahkan `B2_KEY_ID` dan `B2_APP_KEY` pada **Project Settings → Environment Variables**.
4. Deploy. Jangan mengunggah file `.env` ke repository.

## Alur Penyimpanan & Struktur Path di Backblaze B2

Setiap kali pengguna menekan tombol **Arsipkan & Simpan ke Backblaze**, alurnya adalah:

1. Semua foto yang diambil disimpan di state browser (`state.photos`) dengan metadata `filename`, `kategori`, dan `data` (base64).
2. Saat menekan **Arsipkan**, frontend mengirim payload `{ "photos": [...] }` ke endpoint `/b2_upload_image`.
3. Backend (`app.py`) mengelompokkan foto per kategori (`aman` / `tidak_aman`).
4. Untuk masing-masing kategori yang memiliki foto, backend membuat file **`.tar`** di memori (`io.BytesIO`):
   - Setiap file gambar disimpan di dalam tar dengan path dalam: `aman/foto.jpg` atau `tidak_aman/foto.jpg`.
5. File `.tar` tersebut diunggah ke Backblaze B2 dengan path:
   - `dataset/aman/<nama_arsip>.tar` (di dalamnya berisi folder `aman/` beserta foto-foto).
   - `dataset/tidak_aman/<nama_arsip>.tar` (di dalamnya berisi folder `tidak_aman/` beserta foto-foto).
6. Struktur akhir di B2 akan terlihat seperti:

```text
dataset/
├── aman/
│   └── aman_20240101_120000_abc123.tar    ← isi: aman/foto1.jpg, aman/foto2.jpg, ...
└── tidak_aman/
    └── tidak_aman_20240101_121000_def456.tar ← isi: tidak_aman/foto1.jpg, ...
```

Setiap upload kategori akan membuat file `.tar` baru berdasar timestamp + UUID, sehingga bisa ada banyak file `.tar` di dalam satu folder kategori (riwayat upload per sesi).

## Endpoint API Utama

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| `GET` | `/` | Halaman utama aplikasi |
| `POST` | `/mulai` | Mulai merekam video otomatis (terima `kategori`) |
| `POST` | `/berhenti` | Hentikan pengambilan gambar |
| `POST` | `/hapus` | Hapus seluruh foto dan arsip sementara |
| `GET` | `/daftar_foto` | Daftar foto yang tersimpan di server (dengan statistik) |
| `POST` | `/label_foto` | Label/alihkan foto dari `belum_diberi_label` ke kategori `aman`/`tidak_aman` |
| `POST` | `/b2_upload_image` | **Unggah sekumpulan foto ke B2 sebagai .tar per kategori** (payload: `{ "photos": [...] }`) |
| `POST` | `/b2_upload_dataset` | Upload folder `.png` lokal ke B2 sebagai .tar (mode lama, masih berfungsi) |

### Contoh Payload `/b2_upload_image`

```json
{
  "photos": [
    {
      "filename": "gambar-1.jpg",
      "data": "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD..."
    },
    {
      "filename": "gambar-2.jpg",
      "data": "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD..."
    },
    {
      "filename": "gambar-3.jpg",
      "data": "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD..."
    }
  ]
}
```

*Catatan: Semua foto dalam payload harus memiliki kategori `aman` atau `tidak_aman`. Jika ada foto tanpa kategori atau kategori tidak valid, server akan mengembalikan error.*

## Catatan Singkat Deployment ke Vercel

- Tambahkan environment variable berikut pada pengaturan project Vercel:
  - `B2_KEY_ID`
  - `B2_APP_KEY`
- Aplikasi Vercel **tidak mengandalkan penyimpanan permanen lokal**. Foto ditahan sementara di browser dan hanya menjadi permanen setelah berhasil diunggah ke Backblaze B2.
- Gunakan `pip install -r requirements.txt` di environment Vercel (atau letakkan di `requirements.txt` root).

## Catatan Keamanan

- Jangan masukkan `.env` ke repository.
- Gunakan Application Key dengan izin seminimal mungkin (hanya `read`/`write` ke bucket dataset).
- Batasi akses bucket sesuai kebutuhan dataset.
- Periksa isi dataset sebelum digunakan untuk pelatihan model.

## Pengambilan Frame Lebih Cepat

- **Input kecepatan per frame** di `index.html`: input `Interval frame (ms)` dengan default 100 ms (10 fps). Nilai bisa dipilih antar 50–2000 ms (min 50 ms, max 2000 ms). Setiap klik tombol **Ambil Gambar** akan memulai penjadwalan capture dengan interval yang ditetapkan.
- **Catch-up berantian**: Setiap kali `capturePhoto()` selesai, kode menghitung waktu yang sudah terpakai (`performance.now()`) dan menjadwalkan `captureLoopStep()` dengan sisa waktu (`getCaptureInterval() - elapsed`). Ini memastikan framerate tetap stabil meski lama atau cepat.
- **Tidak mengganggu frame capture**: Upload ke Backblaze B2 hanya dilakukan saat user menekan **Arsipkan & Simpan ke Backblaze** (endpoint `/b2_upload_image`), sehingga proses pengambiran foto dari kamera tidak memblokir stream camera.
- **Buffer memori**: Semua foto dikumpulkan dalam array `state.photos` di memori sebelum dikemas `.tar` dan dikirim ke B2. Tidak ada operasi disk I/O di antara frame capture.
- **Galeri render terbatas**: Saat `renderGallery()` dipanggil (misal stop atau delete), hanya 100 foto terbaru yang ditampilkan untuk menghindari lag pada tampilan galeri.
- **FPS dinamis**: Jika ingin mengubah kecepatan selama rekaman, ubah nilai input `interval-foto` tanpa perlu restart aplikasi.

Contoh input:
```html
<input id="interval-foto" type="number" min="50" max="2000" step="10" value="100" ...>
```
