const pool = require('../config/database');
const logger = require('../utils/logger');

const getCuti = async (req, res) => {
  try {
    const isAdmin = req.user.role === 'admin' || req.user.role === 'direksi' || req.user.role === 'hrd';
    let rows;
    if (isAdmin && req.query.all === '1') {
      [rows] = await pool.query(
        `SELECT p.id, p.nik, p.nama, c.no_pengajuan, c.tanggal, c.tanggal_awal, c.tanggal_akhir,
                c.urgensi, c.jumlah, c.kepentingan, c.alamat, c.status
         FROM pengajuan_cuti c
         JOIN pegawai p ON p.nik = c.nik
         ORDER BY c.tanggal DESC`
      );
    } else {
      [rows] = await pool.query(
        `SELECT p.id, p.nik, p.nama, c.no_pengajuan, c.tanggal, c.tanggal_awal, c.tanggal_akhir,
                c.urgensi, c.jumlah, c.kepentingan, c.alamat, c.status
         FROM pengajuan_cuti c
         JOIN pegawai p ON p.nik = c.nik
         WHERE p.id = ?
         ORDER BY c.tanggal DESC`,
        [req.user.id]
      );
    }
    res.json({ message: 'Riwayat pengajuan cuti', data: rows });
  } catch (err) {
    logger.error({ err }, 'Get cuti error');
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

const createCuti = async (req, res) => {
  try {
    const { tanggal_awal, tanggal_akhir, urgensi, kepentingan, alamat } = req.body;
    if (!tanggal_awal || !urgensi || !kepentingan) {
      return res.status(400).json({ message: 'Tanggal awal, urgensi, dan kepentingan harus diisi' });
    }

    const [peg] = await pool.query(`SELECT nik FROM pegawai WHERE id = ? LIMIT 1`, [req.user.id]);
    if (peg.length === 0) return res.status(404).json({ message: 'Pegawai tidak ditemukan' });
    const nik = peg[0].nik;

    const start = new Date(tanggal_awal);
    const end = tanggal_akhir ? new Date(tanggal_akhir) : new Date(start);
    const jumlah = Math.floor((end - start) / (1000 * 60 * 60 * 24)) + 1;

    const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const [last] = await pool.query(
      `SELECT no_pengajuan FROM pengajuan_cuti WHERE no_pengajuan LIKE ? ORDER BY no_pengajuan DESC LIMIT 1`,
      [`PC${today}%`]
    );
    const seq = last.length ? String(parseInt(last[0].no_pengajuan.slice(-3)) + 1).padStart(3, '0') : '001';
    const no_pengajuan = `PC${today}${seq}`;

    await pool.query(
      `INSERT INTO pengajuan_cuti (no_pengajuan, tanggal, tanggal_awal, tanggal_akhir, nik, urgensi, alamat, jumlah, kepentingan, nik_pj, status)
       VALUES (?, CURDATE(), ?, ?, ?, ?, ?, ?, ?, ?, 'Proses Pengajuan')`,
      [no_pengajuan, tanggal_awal, tanggal_akhir || tanggal_awal, nik, urgensi, alamat || '', jumlah, kepentingan, nik]
    );

    res.status(201).json({ message: 'Pengajuan cuti berhasil dikirim', data: { no_pengajuan } });
  } catch (err) {
    logger.error({ err }, 'Create cuti error');
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

const approveCuti = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!status || !['Disetujui', 'Ditolak', 'Proses Pengajuan'].includes(status)) {
      return res.status(400).json({ message: 'Status harus Disetujui, Ditolak, atau Proses Pengajuan' });
    }

    const [existing] = await pool.query(
      `SELECT no_pengajuan FROM pengajuan_cuti WHERE no_pengajuan = ? LIMIT 1`, [id]
    );

    if (existing.length === 0) {
      return res.status(404).json({ message: 'Pengajuan cuti tidak ditemukan' });
    }

    await pool.query(
      `UPDATE pengajuan_cuti SET status = ? WHERE no_pengajuan = ?`,
      [status, id]
    );

    res.json({ message: `Pengajuan cuti ${status}` });
  } catch (err) {
    logger.error({ err }, 'Approve cuti error');
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

module.exports = { getCuti, createCuti, approveCuti };
