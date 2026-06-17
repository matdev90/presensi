# Product Requirement Document (PRD)

## Nama Proyek: Aplikasi e-Absensi Karyawan Rumah Sakit
**Versi:** 1.0  
**Status:** Proposul / Pengembangan  
**Teknologi Utama:** Node.js (Backend API), MySQL / MariaDB (Database: `rsisa_lokal`)  
**Sifat Sistem:** Integrasi Penuh dengan Database Existing (Tanpa Penambahan Tabel Baru)

---

## 1. Latar Belakang & Tujuan
Rumah sakit beroperasi penuh selama 24 jam dengan pola kerja bervariasi (shift pagi, siang, malam, serta tenaga medis *on-call*). Untuk meningkatkan kedisiplinan dan akurasi pencatatan kehadiran karyawan tanpa menambah beban infrastruktur database, diperlukan aplikasi e-Absensi berbasis web/mobile. 

Aplikasi ini akan dibangun menggunakan backend **Node.js** dan memanfaatkan database lokal yang sudah berjalan (**`rsisa_lokal`**). Semua data karyawan, jadwal kerja (*shift*), dan log kehadiran akan dibaca dan ditulis langsung ke tabel-tabel *existing* di dalam database tersebut tanpa merubah struktur yang ada demi menjaga stabilitas sistem utama (SIMRS).

---

## 2. Profil Pengguna (User Personas)
1. **Karyawan Rumah Sakit (Medis & Non-Medis):** Melakukan absensi masuk/pulang sesuai shift, melihat riwayat kehadiran, dan melihat jadwal jaga.
2. **HRD / Admin Kepegawaian:** Memantau kehadiran real-time, melakukan validasi jika ada ketidaksesuaian, dan menarik laporan rekapitulasi bulanan.
3. **Manajemen / Direksi:** Melihat dasbor statistik kehadiran makro karyawan rumah sakit.

---

## 3. Asumsi & Batasan Teknis (Constraints)
* **Database:** Menggunakan database `rsisa_lokal`. Aplikasi Node.js bertindak sebagai *consumer* dan *provider* data langsung ke tabel yang sudah ada (misal tabel: `pegawai`, `jam_jaga`, `rekap_presensi` / `barcode` / tabel absensi bawaan SIMRS).
* **Zero Schema Mutation:** Tidak boleh ada perintah `CREATE TABLE`, `ALTER TABLE`, atau modifikasi indeks pada database `rsisa_lokal`. Logika bisnis (seperti perhitungan keterlambatan atau toleransi waktu) harus diselesaikan di level kode Node.js.
* **Autentikasi:** Menggunakan kredensial login (ID/Username dan Password) yang sudah tersimpan di tabel pengguna bawaan database `rsisa_lokal` (misalnya tabel `user` atau kolom password di tabel `pegawai`).

---

## 4. Alur Kerja Utama & Kebutuhan Fungsional

### 4.1 Modul Autentikasi (Login)
* **Deskripsi:** Karyawan masuk ke aplikasi menggunakan akun SIMRS yang sudah ada.
* **Kebutuhan Teknis (Node.js):**
  * Melakukan query `SELECT` ke tabel pegawai/user di database `rsisa_lokal` untuk mencocokkan NIK/Kode Dokter dan password-nya.
  * Menghasilkan token JWT (JSON Web Token) untuk menjaga sesi login karyawan di aplikasi absensi.

### 4.2 Modul Deteksi Shift & Jadwal
* **Deskripsi:** Aplikasi secara otomatis mendeteksi shift kerja karyawan pada hari tersebut agar tahu batas jam masuk dan jam pulang.
* **Kebutuhan Teknis (Node.js):**
  * Melakukan query ke tabel jadwal/shift (contoh tabel bawaan: `jadwal_pegawai` atau `jam_jaga`) berdasarkan tanggal hari ini dan NIK karyawan.
  * Menampilkan informasi nama shift (Pagi/Siang/Malam) dan rentang jam kerja di halaman utama aplikasi.

### 4.3 Modul Presensi (Clock-In & Clock-Out)
* **Deskripsi:** Karyawan melakukan absensi masuk saat tiba dan absensi pulang saat selesai bertugas.
* **Kebutuhan Teknis (Node.js):**
  * **Clock-In:** Melakukan operasi `INSERT` atau `UPDATE` ke tabel rekap presensi existing (contoh tabel bawaan SIMRS Khanza/umum: `rekap_presensi` atau `presensi`). Data yang dimasukkan mencakup jam masuk, tanggal, dan status kehadiran.
  * **Clock-Out:** Melakukan operasi `UPDATE` pada baris kehadiran hari berjalan untuk mengisi kolom jam pulang.
  * **Validasi Lokasi (Optional):** Membandingkan koordinat GPS perangkat atau IP Address lokal rumah sakit melalui logika Node.js sebelum mengizinkan query eksekusi absensi.

### 4.4 Modul Riwayat Kehadiran (Karyawan)
* **Deskripsi:** Karyawan dapat melihat daftar kehadiran mereka dalam bulan berjalan.
* **Kebutuhan Teknis (Node.js):**
  * Melakukan query `SELECT` dengan filter NIK dan rentang tanggal bulan berjalan pada tabel presensi.

### 4.5 Modul Rekapitulasi & Dasbor (Admin HRD)
* **Deskripsi:** Halaman khusus bagi HRD untuk melihat visualisasi grafik kehadiran dan mengunduh laporan tanpa mengganggu kinerja database utama.
* **Kebutuhan Teknis (Node.js):**
  * Menggunakan query agregasi (`COUNT`, `GROUP BY`) pada tabel presensi untuk menampilkan jumlah karyawan yang hadir, terlambat, atau mangkir hari ini.

---

## 5. Pemetaan Komponen Aplikasi ke Tabel Existing (`rsisa_lokal`)

*Catatan: Struktur di bawah ini mengacu pada pola tabel standar Sistem Informasi Manajemen Rumah Sakit (SIMRS) yang umumnya ada di Indonesia (seperti SIMRS Khanza/sejenisnya). Node.js akan menyesuaikan nama kolom secara presisi.*

| Fitur Aplikasi | Aktivitas Logika Node.js | Target Tabel di `rsisa_lokal` (Aproksimasi) |
| :--- | :--- | :--- |
| **Login Pengguna** | Verifikasi NIK & Password | `pegawai` / `user` / `admin` |
| **Validasi Shift** | Ambil batas jam masuk/pulang | `jam_jaga` / `jadwal_pegawai` |
| **Simpan Absen Masuk**| Periksa status, `INSERT` data | `rekap_presensi` / `presensi` / `barcode` |
| **Simpan Absen Pulang**| `UPDATE` jam pulang harian | `rekap_presensi` / `presensi` / `barcode` |
| **Riwayat Karyawan** | `SELECT` data per NIK | `rekap_presensi` / `presensi` |

---

## 6. Kebutuhan Non-Fungsional

### 6.1 Performa & Efisiensi Database
* Karena database `rsisa_lokal` juga digunakan oleh unit lain di rumah sakit (pendaftaran, farmasi, dll.), aplikasi absensi Node.js harus menggunakan **Connection Pooling** (misalnya via library `mysql2`). Sesi koneksi harus segera ditutup setelah query selesai dieksekusi agar tidak terjadi *lock* pada tabel presensi.

### 6.2 Keamanan (Security)
* Aplikasi tidak boleh menulis ulang enkripsi password jika database existing menggunakan metode tertentu (misal MD5 atau bcrypt bawaan SIMRS). Node.js harus mengikuti metode enkripsi string password yang selaras dengan sistem lama saat melakukan proses verifikasi login.
* Enkripsi API menggunakan JWT dengan masa kedaluwarsa pendek (misal: 12 jam) demi keamanan data kepegawaian.

### 6.3 Penanganan Konflik Data (Data Concurrency)
* Mengingat pergantian shift rumah sakit sering terjadi bersamaan (misal jam 07.00 pagi ratusan karyawan melakukan klik absen), backend Node.js yang bersifat *Asynchronous* harus menangani *request* secara non-blocking agar tidak memicu error *Max Connections* pada MySQL/MariaDB lokal.

---

## 7. Rencana Tahapan Implementasi Teknis
1. **Analisis Struktur `rsisa_lokal`:** Melakukan inspeksi kolom pada tabel pegawai, jam kerja, dan tabel presensi yang sudah tersedia di komputer lokal.
2. **Inisialisasi Backend Node.js:** Setup project menggunakan Express.js dan driver `mysql2`.
3. **Pembuatan API Endpoint:**
   * `POST /api/auth/login` (Membaca tabel user/pegawai)
   * `GET /api/attendance/shift` (Membaca jadwal kerja)
   * `POST /api/attendance/clock-in` (Menulis ke tabel presensi existing)
   * `POST /api/attendance/clock-out` (Mengupdate tabel presensi existing)
   * `GET /api/attendance/history` (Membaca data log presensi harian)
4. **Pengujian Beban Lokal (Load Testing):** Memastikan proses absensi massal tidak mengganggu tabel transaksi medis pada database `rsisa_lokal`.