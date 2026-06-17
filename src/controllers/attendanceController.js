const pool = require('../config/database');
const fs = require('fs/promises');
const path = require('path');
const logger = require('../utils/logger');
const { cekLokasiAbsensi } = require('../utils/geo');
const { formatTime, formatDateTime, calculateStatus, calculateLate, isEarlyPulang, genPhotoName, validateDay } = require('../utils/helpers');
const { getToleransi } = require('../utils/cache');

const getShift = async (req, res) => {
  try {
    const [w] = await pool.query(`SELECT DAYOFMONTH(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+08:00')) AS hari`);
    const day = w[0].hari;
    if (!validateDay(day)) return res.status(400).json({ message: 'Tanggal sistem tidak valid' });

    const [w2] = await pool.query(`SELECT MONTH(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+08:00')) AS bulan, YEAR(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+08:00')) AS tahun`);
    const bulan = String(w2[0].bulan).padStart(2, '0');
    const tahun = w2[0].tahun;

    const dayCol = `h${day}`;

    const [schedule] = await pool.query(
      `SELECT jp.${dayCol} AS shift_name
       FROM jadwal_pegawai jp
       WHERE jp.id = ? AND jp.tahun = ? AND jp.bulan = ?
         AND jp.${dayCol} != ''
       LIMIT 1`,
      [req.user.id, tahun, bulan]
    );

    if (schedule.length === 0) {
      return res.status(404).json({ message: 'Tidak ada jadwal shift untuk hari ini', shift: null });
    }

    const shiftName = schedule[0].shift_name;

    const [jam] = await pool.query(
      `SELECT jj.shift, jj.jam_masuk, jj.jam_pulang
       FROM jam_jaga jj
       JOIN pegawai p ON p.departemen = jj.dep_id
       WHERE p.id = ? AND jj.shift = ?
       LIMIT 1`,
      [req.user.id, shiftName]
    );

    if (jam.length === 0) {
      return res.status(404).json({ message: 'Detail shift tidak ditemukan', shift: null });
    }

    const tol = await getToleransi();

    res.json({
      message: 'Shift ditemukan',
      shift: {
        nama_shift: jam[0].shift,
        jam_masuk: formatTime(jam[0].jam_masuk).slice(0, 5),
        jam_pulang: formatTime(jam[0].jam_pulang).slice(0, 5),
        toleransi_keterlambatan: tol.toleransi,
      },
    });
  } catch (err) {
    logger.error({ err }, 'Get shift error');
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

const clockIn = async (req, res) => {
  try {
    const [w] = await pool.query(`SELECT DATE_FORMAT(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+08:00'), '%Y-%m-%d') AS today,
                                         DAYOFMONTH(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+08:00')) AS hari`);
    const today = w[0].today;
    const day = w[0].hari;
    if (!validateDay(day)) {
      if (req.file) fs.unlink(req.file.path).catch(() => {});
      return res.status(400).json({ message: 'Tanggal sistem tidak valid' });
    }

    if (req.user.role !== 'admin' && req.user.role !== 'hrd' && req.user.role !== 'direksi') {
      const { latitude, longitude } = req.body;
      const cek = await cekLokasiAbsensi(latitude, longitude);
      if (!cek.valid) {
        if (req.file) fs.unlink(req.file.path).catch(() => {});
        return res.status(403).json({ message: cek.message });
      }
    }

    const shiftInfo = await getTodayShift(req.user.id);
    if (!shiftInfo) {
      if (req.file) fs.unlink(req.file.path).catch(() => {});
      return res.status(400).json({ message: 'Tidak ada jadwal shift untuk hari ini' });
    }

    const { shiftName, jamMasuk } = shiftInfo;

    const [existing] = await pool.query(
      `SELECT id FROM rekap_presensi WHERE id = ? AND shift = ? AND jam_datang LIKE ? LIMIT 1`,
      [req.user.id, shiftName, `${today}%`]
    );

    if (existing.length > 0) {
      if (req.file) fs.unlink(req.file.path).catch(() => {});
      return res.status(400).json({ message: 'Anda sudah melakukan presensi masuk hari ini' });
    }

    const [tmp] = await pool.query(
      `SELECT id FROM temporary_presensi WHERE id = ? LIMIT 1`,
      [req.user.id]
    );

    if (tmp.length > 0) {
      if (req.file) fs.unlink(req.file.path).catch(() => {});
      return res.status(400).json({ message: 'Silakan lakukan presensi pulang terlebih dahulu' });
    }

    const tol = await getToleransi();

    const [waktuWITA] = await pool.query(`SELECT DATE_FORMAT(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+08:00'), '%H:%i:%s') AS jam`);
    const nowTime = waktuWITA[0].jam;

    const status = calculateStatus(nowTime, jamMasuk.slice(0, 8), tol.toleransi, tol.terlambat1, tol.terlambat2);
    const keterlambatan = calculateLate(nowTime, jamMasuk.slice(0, 8), tol.toleransi);

    let photoName = '';
    if (req.file) {
      photoName = genPhotoName(today, shiftName, req.user.id, '');
      const destPath = path.join(__dirname, '../../uploads', photoName);
      await fs.rename(req.file.path, destPath);
    }

    await pool.query(
      `INSERT INTO temporary_presensi (id, shift, jam_datang, jam_pulang, status, keterlambatan, durasi, photo)
       VALUES (?, ?, UTC_TIMESTAMP(), NULL, ?, ?, '', ?)`,
      [req.user.id, shiftName, status, keterlambatan, photoName]
    );

    const [waktu] = await pool.query(`SELECT DATE_FORMAT(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+08:00'), '%Y-%m-%d %H:%i:%s') AS wita`);
    res.status(201).json({
      message: 'Presensi masuk berhasil',
      data: {
        id: req.user.id,
        shift: shiftName,
        jam_masuk: waktu[0].wita,
        status,
        keterlambatan,
      },
    });
  } catch (err) {
    logger.error({ err }, 'Clock-in error');
    if (req.file) fs.unlink(req.file.path).catch(() => {});
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

const clockOut = async (req, res) => {
  let connection;
  try {
    const [w] = await pool.query(`SELECT DATE_FORMAT(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+08:00'), '%Y-%m-%d') AS today,
                                         DAYOFMONTH(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+08:00')) AS hari`);
    const today = w[0].today;
    const day = w[0].hari;

    if (req.user.role !== 'admin' && req.user.role !== 'hrd' && req.user.role !== 'direksi') {
      const { latitude, longitude } = req.body;
      const cek = await cekLokasiAbsensi(latitude, longitude);
      if (!cek.valid) {
        if (req.file) fs.unlink(req.file.path).catch(() => {});
        return res.status(403).json({ message: cek.message });
      }
    }

    const [tmp] = await pool.query(
      `SELECT id, shift, jam_datang, jam_pulang, status, keterlambatan, durasi, photo
       FROM temporary_presensi WHERE id = ? LIMIT 1`,
      [req.user.id]
    );

    if (tmp.length === 0) {
      if (req.file) fs.unlink(req.file.path).catch(() => {});
      return res.status(400).json({ message: 'Anda belum melakukan presensi masuk' });
    }

    const row = tmp[0];

    const shiftInfo = await getShiftByDate(req.user.id, row.jam_datang);
    const jamPulang = shiftInfo?.jamPulang || '00:00:00';
    const jamPulangTime = jamPulang.slice(0, 8);

    const [waktuWITA] = await pool.query(`SELECT DATE_FORMAT(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+08:00'), '%H:%i:%s') AS jam`);
    const nowTime = waktuWITA[0].jam;

    let finalStatus;
    if (row.status && row.status.startsWith('Terlambat')) {
      finalStatus = row.status;
      if (isEarlyPulang(nowTime, jamPulangTime)) {
        finalStatus += ' & PSW';
      }
    } else {
      if (isEarlyPulang(nowTime, jamPulangTime)) {
        finalStatus = 'Tepat Waktu & PSW';
      } else {
        finalStatus = 'Tepat Waktu';
      }
    }

    let photoInName = row.photo;
    let photoOutName = '';
    if (req.file) {
      photoOutName = genPhotoName(today, row.shift, req.user.id, '-out');
      const destPath = path.join(__dirname, '../../uploads', photoOutName);
      await fs.rename(req.file.path, destPath);
    }

    const keterangan = photoOutName ? `photo_in:${photoInName},photo_out:${photoOutName}` : '';

    connection = await pool.getConnection();
    await connection.beginTransaction();

    await connection.query(
      `UPDATE temporary_presensi
       SET jam_pulang = UTC_TIMESTAMP(),
           status = ?,
           durasi = SEC_TO_TIME(TIMESTAMPDIFF(SECOND, jam_datang, UTC_TIMESTAMP()))
       WHERE id = ?`,
      [finalStatus, req.user.id]
    );

    const [updated] = await connection.query(
      `SELECT id, shift, jam_datang, jam_pulang, status, keterlambatan, durasi, photo
       FROM temporary_presensi WHERE id = ? LIMIT 1`,
      [req.user.id]
    );

    const u = updated[0];

    await connection.query(
      `INSERT INTO rekap_presensi (id, shift, jam_datang, jam_pulang, status, keterlambatan, durasi, keterangan, photo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [u.id, u.shift, u.jam_datang, u.jam_pulang, u.status, u.keterlambatan, u.durasi, keterangan, photoInName]
    );

    await connection.query(`DELETE FROM temporary_presensi WHERE id = ?`, [req.user.id]);

    await connection.commit();

    const [waktu] = await pool.query(`SELECT DATE_FORMAT(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+08:00'), '%Y-%m-%d %H:%i:%s') AS wita`);
    res.json({
      message: 'Presensi pulang berhasil',
      data: {
        id: u.id,
        shift: u.shift,
        jam_masuk: formatDateTime(u.jam_datang),
        jam_pulang: waktu[0].wita,
        status: u.status,
        durasi: u.durasi,
      },
    });
  } catch (err) {
    if (connection) await connection.rollback();
    logger.error({ err }, 'Clock-out error');
    if (req.file) fs.unlink(req.file.path).catch(() => {});
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  } finally {
    if (connection) connection.release();
  }
};

const getHistory = async (req, res) => {
  try {
    const [w] = await pool.query(`SELECT MONTH(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+08:00')) AS bulan, YEAR(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+08:00')) AS tahun`);
    const { bulan, tahun } = req.query;
    const month = (bulan || String(w[0].bulan).padStart(2, '0')).padStart(2, '0');
    const year = tahun || w[0].tahun;

    const [rows] = await pool.query(
      `SELECT rp.id, rp.shift,
              DATE_FORMAT(CONVERT_TZ(rp.jam_datang, '+00:00', '+08:00'), '%Y-%m-%d') AS tgl,
              DATE_FORMAT(CONVERT_TZ(rp.jam_datang, '+00:00', '+08:00'), '%H:%i:%s') AS masuk,
              DATE_FORMAT(CONVERT_TZ(rp.jam_pulang, '+00:00', '+08:00'), '%H:%i:%s') AS pulang,
              rp.status, rp.keterlambatan, rp.durasi
       FROM rekap_presensi rp
       WHERE rp.id = ? AND YEAR(rp.jam_datang) = ? AND MONTH(rp.jam_datang) = ?
       UNION ALL
       SELECT tp.id, tp.shift,
              DATE_FORMAT(CONVERT_TZ(tp.jam_datang, '+00:00', '+08:00'), '%Y-%m-%d') AS tgl,
              DATE_FORMAT(CONVERT_TZ(tp.jam_datang, '+00:00', '+08:00'), '%H:%i:%s') AS masuk,
              NULL AS pulang,
              tp.status, tp.keterlambatan, NULL AS durasi
       FROM temporary_presensi tp
       WHERE tp.id = ? AND YEAR(tp.jam_datang) = ? AND MONTH(tp.jam_datang) = ?
       ORDER BY tgl DESC, masuk DESC`,
      [req.user.id, year, month, req.user.id, year, month]
    );

    const data = rows.map(r => ({
      id: r.id,
      shift: r.shift,
      tanggal: r.tgl,
      jam_masuk: r.masuk,
      jam_pulang: r.pulang,
      status: r.status,
      keterlambatan: r.keterlambatan,
      durasi: r.durasi,
    }));

    res.json({
      message: 'Riwayat kehadiran',
      bulan: `${year}-${month}`,
      data,
    });
  } catch (err) {
    logger.error({ err }, 'Get history error');
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

const getRekap = async (req, res) => {
  try {
    const { dari, sampai } = req.query;
    const [w] = await pool.query(`SELECT DATE_FORMAT(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+08:00'), '%Y-%m-%d') AS today`);
    const tglMulai = dari || w[0].today;
    const tglSampai = sampai || tglMulai;

    const [summary] = await pool.query(
      `SELECT
         COUNT(*) AS total_presensi,
         SUM(CASE WHEN rp.status LIKE 'Tepat Waktu%' THEN 1 ELSE 0 END) AS tepat_waktu,
         SUM(CASE WHEN rp.status LIKE 'Terlambat%' THEN 1 ELSE 0 END) AS terlambat
       FROM rekap_presensi rp
       WHERE DATE(rp.jam_datang) >= ? AND DATE(rp.jam_datang) <= ?`,
      [tglMulai, tglSampai]
    );

    const [totalKaryawan] = await pool.query(
      `SELECT COUNT(*) AS total FROM pegawai WHERE stts_aktif = 'AKTIF'`
    );

    const total = totalKaryawan[0]?.total || 0;
    const s = summary[0];
    const hadir = parseInt(s?.tepat_waktu || 0) + parseInt(s?.terlambat || 0);
    const mangkir = total - hadir;

    res.json({
      message: 'Rekapitulasi kehadiran',
      rentang: tglMulai === tglSampai ? tglMulai : `${tglMulai} s.d ${tglSampai}`,
      total_karyawan_aktif: total,
      data: {
        hadir,
        tepat_waktu: parseInt(s?.tepat_waktu || 0),
        terlambat: parseInt(s?.terlambat || 0),
        belum_absen: Math.max(0, mangkir),
      },
    });
  } catch (err) {
    logger.error({ err }, 'Get rekap error');
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

const getSchedule = async (req, res) => {
  try {
    const [w] = await pool.query(`SELECT MONTH(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+08:00')) AS bulan, YEAR(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+08:00')) AS tahun`);
    const { bulan, tahun } = req.query;
    const month = (bulan || String(w[0].bulan).padStart(2, '0')).padStart(2, '0');
    const year = tahun || w[0].tahun;

    const [row] = await pool.query(
      `SELECT * FROM jadwal_pegawai WHERE id = ? AND tahun = ? AND bulan = ? LIMIT 1`,
      [req.user.id, year, month]
    );

    if (row.length === 0) {
      return res.json({ message: 'Jadwal tidak ditemukan', data: [] });
    }

    const daysInMonth = new Date(year, month, 0).getDate();
    const schedule = [];

    for (let d = 1; d <= daysInMonth; d++) {
      const shiftName = row[0][`h${d}`];
      if (shiftName && shiftName.trim()) {
        const [jam] = await pool.query(
          `SELECT shift, jam_masuk, jam_pulang FROM jam_jaga WHERE shift = ? AND dep_id = (SELECT departemen FROM pegawai WHERE id = ?) LIMIT 1`,
          [shiftName, req.user.id]
        );
        schedule.push({
          tanggal: `${year}-${month}-${String(d).padStart(2, '0')}`,
          hari: d,
          shift: shiftName,
          jam_masuk: jam.length ? formatTime(jam[0].jam_masuk) : null,
          jam_pulang: jam.length ? formatTime(jam[0].jam_pulang) : null,
        });
      }
    }

    res.json({ message: 'Jadwal shift bulanan', bulan: `${year}-${month}`, data: schedule });
  } catch (err) {
    logger.error({ err }, 'Get schedule error');
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

const getStatus = async (req, res) => {
  try {
    const [waktuWita] = await pool.query(`SELECT DATE_FORMAT(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+08:00'), '%H:%i') AS jam, DAYOFMONTH(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+08:00')) AS hari`);
    const jamWita = waktuWita[0].jam;
    const hariIni = waktuWita[0].hari;

    const [shiftRow] = await pool.query(
      `SELECT jj.shift, jj.jam_masuk, jj.jam_pulang
       FROM jam_jaga jj
       JOIN pegawai p ON p.departemen = jj.dep_id
       JOIN jadwal_pegawai jp ON jp.id = p.id AND jp.tahun = YEAR(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+08:00')) AND jp.bulan = LPAD(MONTH(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+08:00')),2,'0')
       WHERE p.id = ? AND jp.h${hariIni} = jj.shift
       LIMIT 1`,
      [req.user.id]
    );

    const [tmp] = await pool.query(
      `SELECT id, shift, jam_datang FROM temporary_presensi WHERE id = ? LIMIT 1`,
      [req.user.id]
    );
    const clockedIn = tmp.length > 0;

    let canClockOut = false;
    if (clockedIn && shiftRow.length > 0) {
      const pulangTime = formatTime(shiftRow[0].jam_pulang).slice(0, 5);
      const { timeDiffMinutes } = require('../utils/helpers');
      const diff = timeDiffMinutes(pulangTime + ':00', jamWita + ':00');
      canClockOut = diff <= 15 && diff >= -60;
    }

    res.json({
      clocked_in: clockedIn,
      can_clock_out: canClockOut,
      shift: shiftRow.length > 0 ? {
        nama: shiftRow[0].shift,
        jam_masuk: formatTime(shiftRow[0].jam_masuk).slice(0, 5),
        jam_pulang: formatTime(shiftRow[0].jam_pulang).slice(0, 5),
      } : null,
    });
  } catch (err) {
    logger.error({ err }, 'Get status error');
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

async function getTodayShift(pegawaiId) {
  const [w] = await pool.query(`SELECT DAYOFMONTH(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+08:00')) AS hari`);
  const day = w[0].hari;
  if (!validateDay(day)) return null;

  const [w2] = await pool.query(`SELECT MONTH(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+08:00')) AS bulan, YEAR(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+08:00')) AS tahun`);
  const month = String(w2[0].bulan).padStart(2, '0');
  const year = w2[0].tahun;
  const dayCol = `h${day}`;

  const [schedule] = await pool.query(
    `SELECT jp.${dayCol} AS shift_name
     FROM jadwal_pegawai jp
     WHERE jp.id = ? AND jp.tahun = ? AND jp.bulan = ? AND jp.${dayCol} != ''
     LIMIT 1`,
    [pegawaiId, year, month]
  );

  if (schedule.length === 0) return null;

  const [jam] = await pool.query(
    `SELECT jj.shift, jj.jam_masuk, jj.jam_pulang
     FROM jam_jaga jj
     JOIN pegawai p ON p.departemen = jj.dep_id
     WHERE p.id = ? AND jj.shift = ?
     LIMIT 1`,
    [pegawaiId, schedule[0].shift_name]
  );

  if (jam.length === 0) return null;

  return {
    shiftName: jam[0].shift,
    jamMasuk: formatTime(jam[0].jam_masuk),
    jamPulang: formatTime(jam[0].jam_pulang),
  };
}

async function getShiftByDate(pegawaiId, tanggal) {
  const [w] = await pool.query(
    `SELECT DAYOFMONTH(CONVERT_TZ(?, '+00:00', '+08:00')) AS hari,
            MONTH(CONVERT_TZ(?, '+00:00', '+08:00')) AS bulan,
            YEAR(CONVERT_TZ(?, '+00:00', '+08:00')) AS tahun`,
    [tanggal, tanggal, tanggal]
  );
  const day = w[0].hari;
  if (!validateDay(day)) return null;

  const month = String(w[0].bulan).padStart(2, '0');
  const year = w[0].tahun;
  const dayCol = `h${day}`;

  const [schedule] = await pool.query(
    `SELECT jp.${dayCol} AS shift_name
     FROM jadwal_pegawai jp
     WHERE jp.id = ? AND jp.tahun = ? AND jp.bulan = ? AND jp.${dayCol} != ''
     LIMIT 1`,
    [pegawaiId, year, month]
  );

  if (schedule.length === 0) return null;

  const [jam] = await pool.query(
    `SELECT jj.shift, jj.jam_masuk, jj.jam_pulang
     FROM jam_jaga jj
     JOIN pegawai p ON p.departemen = jj.dep_id
     WHERE p.id = ? AND jj.shift = ?
     LIMIT 1`,
    [pegawaiId, schedule[0].shift_name]
  );

  if (jam.length === 0) return null;

  return {
    shiftName: jam[0].shift,
    jamMasuk: formatTime(jam[0].jam_masuk),
    jamPulang: formatTime(jam[0].jam_pulang),
  };
}

module.exports = { getShift, clockIn, clockOut, getHistory, getRekap, getSchedule, getStatus };
