# Foto Otomatis

Aplikasi web untuk mengambil foto dari kamera browser secara otomatis dan menyiapkannya sebagai dataset **Aman** dan **Tidak aman**. Foto diunggah langsung ke Backblaze B2 sehingga aplikasi dapat berjalan sebagai Python serverless function di Vercel.

## Alur Penggunaan

1. Jalankan aplikasi dan buka halaman web.
2. Pilih kategori rekaman:
   - **Aman** — foto masuk ke folder `aman`.
   - **Tidak aman** — foto masuk ke folder `tidak_aman`.
3. Tekan **Ambil Gambar**.
4. Tunggu hitung mundur lima detik. Kamera akan mengambil foto secara otomatis.
5. Tekan **Stop** jika jumlah foto sudah cukup.
6. Pilih kategori yang ingin diunggah.
7. Tekan **Arsipkan & Simpan ke Backblaze**.

> Satu kali upload hanya memproses kategori yang sedang dipilih. Jika memilih **Aman**, folder `tidak_aman` tidak ikut diarsipkan atau diunggah.

## Fitur

- Preview kamera langsung menggunakan kamera browser (`getUserMedia`).
- Hitung mundur lima detik sebelum pengambilan dimulai.
- Pengambilan frame otomatis secara terus-menerus.
- Pilihan kategori sebelum sesi rekaman dimulai.
- Foto ditahan sementara di browser sebelum diunggah ke B2.
- Informasi jumlah foto Aman dan Tidak aman.
- Batas penyimpanan sementara sebesar 500 MB.
- Foto diunggah satu per satu ke `dataset/<kategori>/` agar sesuai dengan batas request serverless.
- Tombol untuk menghapus seluruh foto dan arsip sementara.

## Struktur Proyek

```text
foto-otomatis/
├── app.py                  # Server Flask dan API Backblaze B2
├── api/index.py            # Entry point Vercel
├── vercel.json             # Konfigurasi deployment Vercel
├── data.py                 # Skrip OpenCV standalone
├── remove.py               # Utilitas penghapusan foto
├── requirements.txt        # Dependensi Python
├── .env.example            # Contoh konfigurasi Backblaze B2
├── static/
│   └── app.js              # Logika antarmuka browser
└── templates/
    └── index.html          # Tampilan aplikasi
```

## Persyaratan

- Python 3.10 atau lebih baru
- Webcam yang dapat diakses browser
- Bucket Backblaze B2
- Application Key Backblaze B2 dengan izin upload ke bucket

## Instalasi Lokal

### 1. Clone repository

```bash
git clone https://github.com/Samid321/foto-otomatis.git
cd foto-otomatis
```

### 2. Buat virtual environment

Linux/macOS:

```bash
python -m venv .venv
source .venv/bin/activate
```

Windows PowerShell:

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
```

### 3. Install dependensi

```bash
pip install -r requirements.txt
```

### 4. Konfigurasi Backblaze B2

Salin file konfigurasi:

```bash
cp .env.example .env
```

Isi `.env`:

```env
B2_KEY_ID=your_backblaze_key_id
B2_APP_KEY=your_backblaze_application_key
```

Jangan commit file `.env` karena berisi kredensial.

### 5. Jalankan aplikasi

```bash
python app.py
```

Buka `http://127.0.0.1:5000` di browser. Untuk kamera, browser harus mendapat izin akses webcam.

## Deploy ke Vercel

1. Push project ke GitHub.
2. Import repository tersebut dari dashboard Vercel.
3. Tambahkan `B2_KEY_ID` dan `B2_APP_KEY` pada **Project Settings → Environment Variables**.
4. Deploy. Jangan mengunggah file `.env` ke repository.

## Penyimpanan Dataset

Saat dijalankan lokal, foto lama masih dapat tersimpan sementara di `/tmp/hasil_foto`. Pada Vercel, foto ditahan di browser dan diunggah langsung ke B2; filesystem function Vercel tidak digunakan sebagai penyimpanan permanen.

```text
/tmp/hasil_foto/
├── aman/
│   ├── gambar0.png
│   └── gambar1.png
└── tidak_aman/
    └── gambar2.png
```

Lokasi penyimpanan dapat diganti dengan environment variable berikut:

```bash
FOLDER_FOTO=/lokasi/dataset python app.py
```

## Upload ke Backblaze B2

Foto dikirim satu per satu ke path berikut agar tidak melewati batas body request Vercel:

```text
dataset/aman/gambar-<timestamp>-<nomor>.jpg
dataset/tidak_aman/gambar-<timestamp>-<nomor>.jpg
```

## Endpoint API

| Method | Endpoint | Keterangan |
| --- | --- | --- |
| `GET` | `/` | Halaman utama aplikasi |
| `POST` | `/b2_upload_image` | Upload satu foto browser ke B2 |

### Contoh request `/b2_upload_image`

```json
{
  "kategori": "aman",
  "filename": "gambar-1.jpg",
  "data": "data:image/jpeg;base64,..."
}
```

Nilai kategori yang valid adalah `aman` dan `tidak_aman`.

## Deployment di Vercel

Tambahkan environment variable berikut pada pengaturan project Vercel:

```text
B2_KEY_ID
B2_APP_KEY
```

Aplikasi Vercel tidak mengandalkan penyimpanan permanen lokal. Foto ditahan sementara di browser dan hanya menjadi permanen setelah berhasil diunggah ke Backblaze B2.

## Catatan Keamanan

- Jangan masukkan `.env` ke repository.
- Gunakan Application Key dengan izin seminimal mungkin.
- Batasi akses bucket sesuai kebutuhan dataset.
- Periksa isi dataset sebelum dipakai untuk pelatihan model.
