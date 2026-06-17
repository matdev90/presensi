# Project Context: e-Absensi RS

## Goal
Backend API e-Absensi Rumah Sakit berbasis Node.js, membaca/menulis langsung ke tabel **SIMRS Khanza** (`rsisa_lokal`) tanpa perubahan skema.

## Database
- **Host**: localhost:3306 (MariaDB 11.8.6)
- **DB**: `rsisa_lokal`
- **User**: root / pw: `09`
- Koneksi TCP (bukan socket karena root pake unix_socket plugin)

## Authentication (SIMRS Khanza)
- `user.id_user` = `AES_ENCRYPT(nik, 'nur')`
- `user.password` = `AES_ENCRYPT(password, 'windi')`
- Join: `AES_DECRYPT(user.id_user, 'nur') = pegawai.nik`
- Default password banyak user = `"1"` (hash: `9F93F6B4BEADC1D70DAA3CF7F6317587`)
- Role JWT saat login: `'karyawan'` (hardcoded; bedakan via pegawai.jbtn nanti)

## Key Tables
| Table | PK | Notes |
|---|---|---|
| `pegawai` | `id` | `nik`, `nama`, `jbtn`, `departemen`, `stts_aktif` |
| `user` | (none) | `id_user` (binary AES), `password` (binary AES) |
| `jam_jaga` | `no_id` | `dep_id`=departemen, `shift`, `jam_masuk`, `jam_pulang` |
| `jadwal_pegawai` | (none) | `id`=pegawai.id, `tahun`, `bulan`, `h1`-`h31` |
| `rekap_presensi` | `(id, jam_datang)` | `shift`, `jam_datang`, `jam_pulang`, `status`, `keterlambatan`, `durasi`, `photo` |
| `temporary_presensi` | `id` | Sama seperti rekap_presensi, buffer saat presensi |
| `set_keterlambatan` | - | `toleransi`=15, `terlambat1`=20, `terlambat2`=40 (menit) |
| `barcode` | `id` | `barcode`(varchar unique) -> pegawai.id |
| `app_lokasi_absensi` | `id` | Dibuat untuk fitur lokasi absensi (app-specific) |

## Admin/Direksi Users
- id=141 `RSISA601` Baiq Nana Rizkia Febriana (Admin Rajal)
- id=153 `DU1` dr. Widya Oryzanto (Direksi)
- id=592 `RSISA2018` LAELA SANIA (Admin IGD)
- id=824 `RSISA3018` RANI KIRANA (ADMIN)
- id=895 `mmhabi` dr. M. Musthafa Habiburrahman (Direktur)
- id=902 `RSISA3044` M. HARIANTO, S.Kom (Admin)
- (and more -- filter via `pegawai.jbtn LIKE '%admin%' OR '%direksi%'`)

## Test User (clock-in/out)
- id=402 `RSISA092` Karmila Wati (Perawat Ranap, RNAP), pw=`1`
- Barcode id=402 -> `RSISA092`

## Architecture
```
Node.js (Express) -> mysql2 pool -> MariaDB rsisa_lokal
JWT auth (AES_ENCRYPT/DECRYPT in SQL query)
Middlewares: authenticate (JWT), authorize (role string)
```

## Routes
| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | /api/auth/login | No | body: {nik, password} |
| POST | /api/auth/login-barcode | No | body: {barcode} |
| GET | /api/auth/me | Yes | Profil user |
| GET | /api/attendance/shift | Yes | Jadwal hari ini |
| POST | /api/attendance/clock-in | Yes | + file photo (multipart) + body: {latitude, longitude} |
| POST | /api/attendance/clock-out | Yes | + file photo (multipart) + body: {latitude, longitude} |
| GET | /api/attendance/history | Yes | ?bulan=06&tahun=2026 |
| GET | /api/attendance/rekap | Yes | Admin/HRD/Direksi only |
| GET | /api/lokasi | Yes | Daftar lokasi absensi |
| POST | /api/lokasi | Yes | Admin only: set lokasi |
| DELETE | /api/lokasi/:id | Yes | Admin only: hapus lokasi |
| GET | / | - | Halaman login 3D |

## Files
```
/AGENTS.md          - Context file (this)
/panduan.md         - Panduan lengkap
/src/
  server.js         - Entry point
  app.js            - Express app
  config/database.js - mysql2 pool
  config/auth.js    - JWT config
  middleware/auth.js - authenticate + authorize
  controllers/
    authController.js - login, me, loginBarcode
    attendanceController.js - shift, clockIn, clockOut, history, rekap
    lokasiController.js - CRUD lokasi absensi
  routes/
    auth.js
    attendance.js
    lokasi.js
/uploads/           - Foto presensi
/public/            - Halaman login 3D + assets
```

## Key Implementation Details
- **Clock-in**: INSERT ke `temporary_presensi` dengan status (Tepat Waktu/Terlambat) + foto
- **Clock-out**: UPDATE `temporary_presensi` -> INSERT ke `rekap_presensi` -> DELETE temporary
- **Location check**: Non-admin user saat clock-in harus kirim `latitude` & `longitude`; dicek jarak ke `app_lokasi_absensi` (max radius_m)
- **Photo**: Multer upload ke `uploads/`, nama file: `YYYY-MM-DD<Shift><id>.jpeg`
- **Role**: Dicustom di JWT via `authorize('hrd','admin','direksi')`
- **Barcode login**: Query `barcode` -> get pegawai.id -> verify user exists -> JWT

## Last Session (16 Jun 2026)
- Database connection verified (root/09 via TCP)
- Login test: RSISA092 / 1 -> token valid
- All endpoints functional
- Build fitur: barcode login, foto upload, lokasi absensi, halaman login 3D
