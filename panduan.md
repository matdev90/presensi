# Panduan Lengkap Aplikasi e-Absensi Karyawan Rumah Sakit

## Daftar Isi
1. [Prasyarat](#1-prasyarat)
2. [Instalasi & Konfigurasi](#2-instalasi--konfigurasi)
3. [Database](#3-database)
4. [Menjalankan Aplikasi](#4-menjalankan-aplikasi)
5. [Endpoint API & Cara Penggunaan](#5-endpoint-api--cara-penggunaan)
6. [Skenario Lengkap](#6-skenario-lengkap)
7. [Struktur Proyek](#7-struktur-proyek)
8. [Pemecahan Masalah](#8-pemecahan-masalah)

---

## 1. Prasyarat

| Komponen | Minimal |
|---|---|
| Node.js | v18+ |
| npm | v9+ |
| MySQL / MariaDB | MySQL 5.7+ / MariaDB 10.5+ |
| OS | Linux / Windows / macOS |

Pastikan **MariaDB/MySQL** berjalan dan database `rsisa_lokal` (SIMRS Khanza) tersedia dengan tabel:
`pegawai`, `user`, `jam_jaga`, `jadwal_pegawai`, `rekap_presensi`, `temporary_presensi`, `set_keterlambatan`.

---

## 2. Instalasi & Konfigurasi

### 2.1 Install Dependencies

```bash
cd /home/matdev/Documents/PROJECT/prresensi
npm install
```

### 2.2 Konfigurasi Environment

Sesuaikan `.env` dengan kredensial database:

```env
DB_HOST=localhost
DB_PORT=3306
DB_SOCKET=/run/mysqld/mysqld.sock
DB_USER=root
DB_PASSWORD=09
DB_NAME=rsisa_lokal

JWT_SECRET=rsisa_absensi_secret_key_ganti_di_produksi
JWT_EXPIRES_IN=12h
PORT=3000
```

---

## 3. Database

### 3.1 Autentikasi (SIMRS Khanza)

Login menggunakan **NIK** dan **password** SIMRS yang sudah ada. Enkripsi password menggunakan `AES_ENCRYPT` bawaan MySQL dengan key `'windi'`, dan NIK di-encrypt dengan key `'nur'`.

| Tabel | Kolom | Enkripsi |
|---|---|---|
| `user` | `id_user` | `AES_ENCRYPT(nik, 'nur')` |
| `user` | `password` | `AES_ENCRYPT(password, 'windi')` |
| `pegawai` | `nik` | plain text, cocok dengan `AES_DECRYPT(user.id_user, 'nur')` |

### 3.2 Struktur Tabel yang Digunakan

#### Tabel `pegawai`
| Kolom | Keterangan |
|---|---|
| `id` | Primary key (int) |
| `nik` | NIK karyawan (unique) |
| `nama` | Nama lengkap |
| `jbtn` | Jabatan |
| `departemen` | Kode departemen (cocok dengan `jam_jaga.dep_id`) |
| `stts_aktif` | Status: `AKTIF`, `CUTI`, `KELUAR`, dll |

#### Tabel `user`
| Kolom | Keterangan |
|---|---|
| `id_user` | AES_ENCRYPT(nik, 'nur') -- binary |
| `password` | AES_ENCRYPT(password, 'windi') -- binary |

#### Tabel `jam_jaga`
| Kolom | Keterangan |
|---|---|
| `no_id` | Primary key |
| `dep_id` | Kode departemen (cocok dengan `pegawai.departemen`) |
| `shift` | Nama shift: `Pagi`, `Siang`, `Malam`, `Pagi2`, dll |
| `jam_masuk` | Jam mulai shift (time) |
| `jam_pulang` | Jam selesai shift (time) |

#### Tabel `jadwal_pegawai`
| Kolom | Keterangan |
|---|---|
| `id` | ID pegawai (sama dengan `pegawai.id`) |
| `tahun` | Tahun (year) |
| `bulan` | Bulan (01-12) |
| `h1` - `h31` | Shift untuk tiap tanggal (enum shift, `''` = libur) |

#### Tabel `rekap_presensi`
| Kolom | Keterangan |
|---|---|
| `id` | ID pegawai |
| `shift` | Nama shift |
| `jam_datang` | Datetime clock-in |
| `jam_pulang` | Datetime clock-out (nullable) |
| `status` | `Tepat Waktu`, `Terlambat Toleransi`, `Terlambat I`, `Terlambat II`, `Tepat Waktu & PSW`, dll |
| `keterlambatan` | Durasi keterlambatan (HH:mm:ss) |
| `durasi` | Lama kerja (HH:mm:ss) |
| `keterangan` | Catatan |
| `photo` | Nama file foto |

#### Tabel `temporary_presensi`
Struktur sama dengan `rekap_presensi`, digunakan sebagai buffer saat presensi berlangsung sebelum dipindahkan ke `rekap_presensi`.

#### Tabel `set_keterlambatan`
| Kolom | Keterangan |
|---|---|
| `toleransi` | Menit toleransi (default: 15) |
| `terlambat1` | Batas terlambat I (default: 20) |
| `terlambat2` | Batas terlambat II (default: 40) |

---

## 4. Menjalankan Aplikasi

```bash
npm run dev    # Development (nodemon, auto-reload)
npm start      # Production
```

Verifikasi:
```bash
curl http://localhost:3000/api/health
# {"status":"OK","timestamp":"2026-06-16T08:00:00.000Z"}
```

---

## 5. Endpoint API

Semua endpoint (kecuali `/api/auth/login` dan `/api/health`) memerlukan:
```
Authorization: Bearer <token_jwt>
```

### 5.1 Login
```
POST /api/auth/login
Content-Type: application/json

{
  "nik": "RSISA092",
  "password": "1"
}
```
**Respon:**
```json
{
  "message": "Login berhasil",
  "token": "eyJhbGciOiJIUzI1NiIs...",
  "user": {
    "id": 402,
    "nik": "RSISA092",
    "nama": "Karmila Wati, A.Md. Kep",
    "jabatan": "Perawat Ranap",
    "unit": "RNAP"
  }
}
```
> **Catatan:** Default password SIMRS Khanza sering `"1"`.

### 5.2 Profil
```
GET /api/auth/me
```

### 5.3 Cek Shift
```
GET /api/attendance/shift
```
Mendeteksi shift berdasarkan `jadwal_pegawai.h[hari]` (tanggal) dan `jam_jaga`.

### 5.4 Absen Masuk (Clock-In)
```
POST /api/attendance/clock-in
```

### 5.5 Absen Pulang (Clock-Out)
```
POST /api/attendance/clock-out
```
Proses: `temporary_presensi` → insert jam_pulang → pindah ke `rekap_presensi` → hapus dari `temporary_presensi`.

### 5.6 Riwayat
```
GET /api/attendance/history?bulan=06&tahun=2026
```

### 5.7 Rekapitulasi (Admin)
```
GET /api/attendance/rekap
```
Role: `hrd`, `admin`, `direksi`.

---

## 6. Skenario Lengkap

```bash
# 1. Login
TOKEN=$(curl -s -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"nik":"RSISA092","password":"1"}' | node -e "process.stdin.on('data',d=>console.log(JSON.parse(d).token))")

# 2. Cek profil
curl -s http://localhost:3000/api/auth/me -H "Authorization: Bearer $TOKEN"

# 3. Cek shift
curl -s http://localhost:3000/api/attendance/shift -H "Authorization: Bearer $TOKEN"

# 4. Absen masuk
curl -s -X POST http://localhost:3000/api/attendance/clock-in \
  -H "Authorization: Bearer $TOKEN"

# 5. Absen pulang
curl -s -X POST http://localhost:3000/api/attendance/clock-out \
  -H "Authorization: Bearer $TOKEN"

# 6. Riwayat
curl -s "http://localhost:3000/api/attendance/history?bulan=01&tahun=2022" \
  -H "Authorization: Bearer $TOKEN"
```

---

## 7. Struktur Proyek

```
prresensi/
├── .env
├── .gitignore
├── package.json
├── prd.md
├── panduan.md
└── src/
    ├── server.js
    ├── app.js
    ├── config/
    │   ├── database.js
    │   └── auth.js
    ├── middleware/
    │   └── auth.js
    ├── controllers/
    │   ├── authController.js
    │   └── attendanceController.js
    └── routes/
        ├── auth.js
        └── attendance.js
```

---

## 8. Pemecahan Masalah

### 8.1 Port sudah dipakai
```bash
lsof -ti:3000 | xargs kill
```

### 8.2 Login gagal
- Password menggunakan `AES_ENCRYPT` dengan key `'windi'`.
- Default password SIMRS Khanza biasanya `"1"`.
- Cek apakah `pegawai.stts_aktif = 'AKTIF'`.
- Cek apakah NIK terdaftar di `user` (join `AES_DECRYPT(user.id_user, 'nur') = pegawai.nik`).

### 8.3 Tidak ada shift
- `jadwal_pegawai` diisi per bulan (h1-h31).
- Pastikan admin sudah mengisi jadwal di SIMRS untuk bulan berjalan.

### 8.4 Tabel/kolom berbeda
Nama kolom di database SIMRS Khanza bisa berbeda antar versi. Sesuaikan di:
- `src/controllers/authController.js`
- `src/controllers/attendanceController.js`

### 8.5 Token kedaluwarsa
Default 12 jam. Login ulang untuk token baru.
