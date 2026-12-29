# Foto Otomatis — Dataset Capture (Flask + OpenCV + Backblaze B2)

Aplikasi web berbasis **Flask** dan **OpenCV** untuk mengambil gambar dataset secara otomatis dan cepat langsung dari kamera, lengkap dengan preview live, hitung mundur, pemantauan kapasitas penyimpanan (disesuaikan dengan limit `/tmp` Vercel), galeri hasil tangkapan, serta upload paralel ke **Backblaze B2**.

---

## Fitur Utama

- **Live Camera Preview**: Streaming video kamera secara real-time menggunakan OpenCV (`cv2.VideoCapture`) dan MJPEG stream (`/video_feed`).
- **Hitung Mundur 5 → 0**: Klik tombol **Ambil Gambar** satu kali untuk memulai hitung mundur 5 detik sebelum kamera mulai memotret.
- **Auto Capture Cepat (Loop `while`)**: Saat hitung mundur mencapai `0`, server langsung menyimpan setiap frame di dalam loop OpenCV tanpa jeda per detik sehingga cocok untuk pengumpulan dataset dalam jumlah banyak.
- **Limit Penyimpanan Vercel (500 MB)**: Semua foto sementara disimpan di `/tmp/hasil_foto`. UI menampilkan total ukuran terpakai (`KB` / `MB`) dan otomatis menghentikan capture saat mencapai batas `500 MB`.
- **Galeri Hasil Tangkapan**: Menampilkan seluruh foto yang sudah ditangkap secara real-time di bawah preview kamera.
- **Hapus Semua Foto**: Tombol **Hapus Semua** untuk membersihkan seluruh dataset di `/tmp/hasil_foto` dan mereset penghitung file.
- **Upload Paralel ke Backblaze B2**: Mengunggah foto ke bucket Backblaze B2 menggunakan 3 worker paralel dengan progress bar bergaya game (`0%` hingga `100%`).

---

## Struktur Proyek

```text
foto-otomatis/
├── app.py                  # Server Flask, stream OpenCV, manajemen /tmp, & API Backblaze B2
├── templates/
│   └── index.html          # Antarmuka web (Tailwind CSS, countdown, galeri, progress bar)
├── data.py                 # Skrip standalone OpenCV untuk preview kamera desktop
├── remove.py               # Skrip utilitas untuk menghapus file gambar lokal
├── requirements.txt        # Daftar dependensi Python
├── .env.example            # Contoh konfigurasi environment variable
└── .gitignore              # Daftar file/folder yang diabaikan Git
```

---

## Persyaratan

- Python 3.10+
- Webcam / kamera yang terhubung ke perangkat
- Akun & Application Key **Backblaze B2** (untuk fitur upload)

---

## Instalasi & Menjalankan Secara Lokal

1. **Clone repository**
   ```bash
   git clone https://github.com/Samid321/foto-otomatis.git
   cd foto-otomatis
   ```

2. **Buat dan aktifkan virtual environment**
   ```bash
   python -m venv .venv
   source .venv/bin/activate   # Linux/macOS
   # .venv\Scripts\activate    # Windows
   ```

3. **Install dependensi**
   ```bash
   pip install -r requirements.txt
   ```

4. **Konfigurasi Environment Variables**
   Salin `.env.example` menjadi `.env` lalu isi kredensial Backblaze B2 Anda:
   ```bash
   cp .env.example .env
   ```
   Isi file `.env`:
   ```env
   B2_KEY_ID=your_backblaze_key_id
   B2_APP_KEY=your_backblaze_application_key
   ```

5. **Jalankan aplikasi**
   ```bash
   python app.py
   ```
   Buka browser dan akses `http://127.0.0.1:5000`.

---

## Daftar Endpoint API

| Method | Endpoint | Deskripsi |
| :--- | :--- | :--- |
| `GET` | `/` | Halaman utama aplikasi web |
| `GET` | `/video_feed` | Stream video kamera (MJPEG) |
| `POST` | `/mulai` | Mengaktifkan mode auto-capture di loop OpenCV |
| `POST` | `/berhenti` | Menghentikan mode auto-capture |
| `POST` | `/hapus` | Menghapus semua file `.png` di `/tmp/hasil_foto` |
| `GET` | `/daftar_foto` | Mengambil daftar foto, total ukuran (bytes), dan status limit |
| `GET` | `/hasil_foto/<filename>` | Mengakses file gambar dari `/tmp/hasil_foto` |
| `POST` | `/b2_upload_one` | Mengunggah satu file gambar ke Backblaze B2 |

---

## Deployment di Vercel

Jika dideploy ke Vercel (paket gratis / Hobby):
- Tambahkan `B2_KEY_ID` dan `B2_APP_KEY` pada menu **Project Settings → Environment Variables** di dashboard Vercel.
- Batas penyimpanan sementara `/tmp` di Vercel adalah `500 MB`, yang sudah dibatasi otomatis oleh aplikasi ini.
