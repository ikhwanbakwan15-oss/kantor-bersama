# Kantor Bersama — Aplikasi Kantor Multi-Pengguna

Aplikasi web kantor bersama untuk **pemilik (admin)** dan **pegawai**.
Pemilik membuat kantor dan kode undangan, pegawai mendaftar dengan kode itu
lalu menjadi pegawai kantor tersebut. Semua data menyatu di satu server,
jadi absensi dan tugas pegawai langsung terlihat oleh pemilik.

## Fitur

- Dashboard ringkasan hari ini + ringkasan asisten dari data kantor
- Absensi masuk/pulang sekali klik, izin/sakit/cuti, rekap (pemilik melihat semua)
- Data pegawai + kode undangan pegawai (satu kode untuk satu pegawai)
- Tugas: pemilik membuat & menugaskan, pegawai mengubah status tugasnya
- Jadwal/rapat
- Keuangan kas masuk/keluar (khusus pemilik)
- Invoice sederhana + salin teks untuk WhatsApp (khusus pemilik)
- Inventaris + peringatan stok menipis
- Data pelanggan
- Dokumen AI template: surat, pengumuman, email, notulen, proposal
  (dibuat dari template pintar, **tanpa API key eksternal**)
- Ramah HP dan bisa ditambah ke layar utama (PWA)
- Unduh cadangan data (JSON) dari menu Pegawai (khusus pemilik)

## Teknologi

- Node.js murni, **tanpa dependensi eksternal** (tidak perlu `npm install`)
- Database: satu file JSON di folder `data/db.json`
- Kata sandi di-hash dengan scrypt bawaan Node, sesi cookie HttpOnly

## Cara menjalankan di komputer sendiri

1. Pasang Node.js 18+ dari https://nodejs.org
2. Buka terminal di folder ini, jalankan:

   ```bash
   node server.js
   ```

3. Buka http://localhost:3000
4. Pertama kali dibuka, isi halaman **Buat Kantor**: nama kantor, nama,
   email, dan kata sandi pemilik. Akun pemilik pertama dibuat di sini.
5. Masuk menu **Pegawai** → **Buat Kode Undangan** → kirim kodenya ke pegawai.
6. Pegawai membuka alamat aplikasi yang sama → **Daftar Pegawai** →
   masukkan kode undangan, nama, email, kata sandi. Selesai, dia jadi pegawai.

## Cara pasang di hosting gratis

### Pilihan 1: Render (paling mudah, ada paket gratis)

1. Buat akun di https://render.com (bisa masuk dengan Google/GitHub).
2. Unggah folder ini ke GitHub (repo baru), atau pakai fitur upload bila tersedia.
3. Di Render: **New → Web Service** → pilih repo tersebut.
4. Isi:
   - Runtime: **Node**
   - Build Command: *(kosongkan)*
   - Start Command: `node server.js`
   - Instance Type: **Free**
5. Klik **Create Web Service**. Setelah selesai kamu dapat alamat seperti
   `https://kantor-bersama.onrender.com` — alamat inilah yang dibuka
   pemilik dan pegawai dari HP masing-masing.
6. Buka alamat itu, buat kantor dan akun pemilik, lalu buat kode undangan pegawai.

Catatan paket gratis Render: aplikasi “tidur” bila lama tidak dibuka,
jadi kunjungan pertama bisa lambat sekitar 1 menit. Itu normal.

### Pilihan 2: Railway

1. Buat akun di https://railway.app
2. **New Project → Deploy from GitHub repo** → pilih repo aplikasi ini.
3. Railway otomatis menjalankan `npm start` (`node server.js`).
4. Di tab **Settings → Networking**, klik **Generate Domain** untuk
   mendapatkan alamat publik.

### Tentang Vercel

Vercel gratis cocok untuk situs statis/serverless, tetapi aplikasi ini
memakai server Node yang berjalan terus + file database lokal, jadi
**tidak cocok dipasang apa adanya di Vercel**. Pakai Render atau Railway.

## Variabel lingkungan

| Variabel   | Arti                                                                 |
|------------|----------------------------------------------------------------------|
| `PORT`     | Port server. Di hosting diisi otomatis; lokal default `3000`.       |
| `DATA_DIR` | Folder database. Default folder `data/` di aplikasi ini.             |
| `NODE_ENV` | Isi `production` di hosting agar cookie sesi memakai flag Secure.    |

## ⚠️ Peringatan penting: database di hosting gratis

Database aplikasi ini berupa **satu file JSON** (`data/db.json`) di server.
Di hosting gratis seperti Render Free, disk bersifat sementara:
**data bisa hilang saat aplikasi di-redeploy atau server dimulai ulang**.

Cara mengatasinya:

1. **Unduh cadangan secara berkala**: masuk sebagai pemilik →
   menu **Pegawai** → **Unduh Cadangan JSON**. Simpan file itu baik-baik.
2. Untuk pemakaian serius/jangka panjang, gunakan hosting dengan
   **disk persisten** (mis. Render Persistent Disk, berbayar) lalu set
   `DATA_DIR` ke folder disk tersebut, atau pindahkan database ke
   layanan database gratis terpisah di kemudian hari.

## Keamanan

- Kata sandi tidak disimpan sebagai teks biasa (di-hash scrypt).
- Menu Keuangan dan Invoice hanya bisa diakses pemilik.
- Pegawai hanya bisa mengubah status tugas yang ditugaskan kepadanya
  dan hanya melihat absensinya sendiri.
- Kode undangan hanya bisa dipakai satu kali.
- Jangan bagikan kode undangan ke orang yang tidak dikenal.

## Struktur file

```
server.js            Server + API (Node murni)
public/index.html    Tampilan aplikasi (satu halaman)
public/manifest.webmanifest, icon.svg, sw.js   PWA / layar utama HP
package.json         Perintah start: node server.js
render.yaml          Konfigurasi siap pakai untuk Render
data/db.json         Database (dibuat otomatis saat pertama jalan)
```
