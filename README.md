# e-Absensi RS

Backend API absensi karyawan rumah sakit berbasis **Node.js + Express**. Membaca dan menulis langsung ke tabel **SIMRS Khanza** (`rsisa_lokal`) tanpa perubahan skema.

## Fitur

- **Autentikasi** — Login via NIK/password atau barcode, JWT 12 jam
- **Shift & Jadwal** — Deteksi shift otomatis dari `jadwal_pegawai` + `jam_jaga`
- **Presensi** — Clock-in & clock-out dengan foto + geolokasi (haversine)
- **Riwayat** — Riwayat kehadiran per bulan
- **Rekapitulasi** — Admin/Direksi lihat rekap harian atau range tanggal
- **Cuti** — Pengajuan cuti & approval admin
- **Lokasi Absensi** — CRUD titik lokasi + radius validasi
- **Profil** — Ganti password & upload foto profil
- **PWA** — Halaman login 3D (Three.js), dashboard user & admin
- **Keamanan** — Transaksi DB, rate limit, CSP, structured logging (pino)

## Stack

| Komponen | Teknologi |
|----------|-----------|
| Runtime | Node.js 18+ |
| Framework | Express 4 |
| Database | mysql2 (pool 20 conn) → MariaDB/MySQL |
| Auth | JWT + AES_ENCRYPT/DECRYPT (SIMRS Khanza) |
| Logging | Pino |
| Upload | Multer (2MB, jpeg/png/webp) |
| Frontend | Vanilla JS, Three.js (login 3D), PWA |

## Quick Start

```bash
# clone & install
git clone https://github.com/matdev90/presensi.git
cd presensi
npm install

# setup environment
cp .env.example .env
# edit .env sesuai database SIMRS Khanza

# jalankan
npm run dev
```

## Environment

```
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_password
DB_NAME=rsisa_lokal
DB_POOL_LIMIT=20
JWT_SECRET=generate_random_secret_here
JWT_EXPIRES_IN=12h
CORS_ORIGIN=*
LOG_LEVEL=debug
PORT=3001
```

## API

| Method | Endpoint | Auth | Role |
|--------|----------|------|------|
| POST | `/api/auth/login` | - | - |
| POST | `/api/auth/login-barcode` | - | - |
| GET | `/api/auth/me` | JWT | - |
| PUT | `/api/auth/password` | JWT | - |
| PUT | `/api/auth/photo` | JWT | - |
| GET | `/api/auth/photo` | JWT | - |
| GET | `/api/attendance/shift` | JWT | - |
| GET | `/api/attendance/schedule` | JWT | - |
| GET | `/api/attendance/status` | JWT | - |
| POST | `/api/attendance/clock-in` | JWT | - |
| POST | `/api/attendance/clock-out` | JWT | - |
| GET | `/api/attendance/history` | JWT | - |
| GET | `/api/attendance/rekap` | JWT | admin, hrd, direksi |
| GET | `/api/lokasi` | JWT | - |
| POST | `/api/lokasi` | JWT | admin, direksi |
| PUT | `/api/lokasi/:id` | JWT | admin, direksi |
| DELETE | `/api/lokasi/:id` | JWT | admin, direksi |
| GET | `/api/cuti` | JWT | - |
| POST | `/api/cuti` | JWT | - |
| PUT | `/api/cuti/:id/approve` | JWT | admin, direksi, hrd |
| GET | `/api/instansi` | - | - |
| GET | `/api/logo` | - | - |
| POST | `/api/logo` | JWT | admin |
| GET | `/api/health` | - | - |

## Struktur

```
src/
├── server.js              # Entry point + graceful shutdown
├── app.js                 # Express app + middleware
├── config/
│   ├── database.js        # mysql2 pool
│   └── auth.js            # JWT config
├── middleware/
│   └── auth.js            # authenticate + authorize
├── utils/
│   ├── logger.js          # Pino structured logging
│   ├── cache.js           # In-memory cache (toleransi)
│   ├── upload.js          # Centralized multer config
│   ├── helpers.js         # formatTime, calculateStatus, dll
│   └── geo.js             # Haversine + cek lokasi
├── controllers/
│   ├── authController.js
│   ├── attendanceController.js
│   ├── lokasiController.js
│   └── cutiController.js
└── routes/
    ├── auth.js
    ├── attendance.js
    ├── lokasi.js
    └── cuti.js
```

## Database

Menggunakan database **SIMRS Khanza** `rsisa_lokal`. Tabel utama:

- `pegawai` — data karyawan
- `user` — kredensial (AES_ENCRYPT)
- `jam_jaga` — definisi shift
- `jadwal_pegawai` — jadwal bulanan
- `rekap_presensi` — riwayat presensi
- `temporary_presensi` — buffer presensi aktif
- `set_keterlambatan` — konfigurasi toleransi
- `barcode` — mapping barcode
- `app_lokasi_absensi` — lokasi absensi (custom)
- `pengajuan_cuti` — cuti

## Dokumentasi Lengkap

Seluruh hasil audit keamanan, alur sistem, temuan, dan deployment checklist ada di **[dokumentasi.md](./dokumentasi.md)**.

## Lisensi

MIT
