const pool = require('../config/database');

function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function cekLokasiAbsensi(lat, lon) {
  if (!lat || !lon) return { valid: false, message: 'Lokasi tidak dikirim' };
  const [lokasi] = await pool.query(
    `SELECT latitude, longitude, radius_m FROM app_lokasi_absensi WHERE active = 1`
  );
  if (lokasi.length === 0) return { valid: true };
  for (const l of lokasi) {
    const jarak = haversine(Number(lat), Number(lon), Number(l.latitude), Number(l.longitude));
    if (jarak <= l.radius_m) return { valid: true };
  }
  return { valid: false, message: 'Anda berada di luar lokasi absensi yang diizinkan' };
}

module.exports = { haversine, cekLokasiAbsensi };
