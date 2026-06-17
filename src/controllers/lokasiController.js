const pool = require('../config/database');
const logger = require('../utils/logger');

const getLokasi = async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT id, nama, latitude, longitude, radius_m, active, created_at
       FROM app_lokasi_absensi ORDER BY id`
    );
    res.json({ message: 'Daftar lokasi absensi', data: rows });
  } catch (err) {
    logger.error({ err }, 'Get lokasi error');
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

const createLokasi = async (req, res) => {
  try {
    const { nama, latitude, longitude, radius_m } = req.body;
    if (!nama || !latitude || !longitude) {
      return res.status(400).json({ message: 'Nama, latitude, dan longitude harus diisi' });
    }
    const [result] = await pool.query(
      `INSERT INTO app_lokasi_absensi (nama, latitude, longitude, radius_m)
       VALUES (?, ?, ?, ?)`,
      [nama, latitude, longitude, radius_m || 100]
    );
    res.status(201).json({
      message: 'Lokasi absensi berhasil ditambahkan',
      data: { id: result.insertId, nama, latitude, longitude, radius_m: radius_m || 100 },
    });
  } catch (err) {
    logger.error({ err }, 'Create lokasi error');
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

const updateLokasi = async (req, res) => {
  try {
    const { id } = req.params;
    const { nama, latitude, longitude, radius_m, active } = req.body;
    const [existing] = await pool.query(`SELECT id FROM app_lokasi_absensi WHERE id = ?`, [id]);
    if (existing.length === 0) {
      return res.status(404).json({ message: 'Lokasi tidak ditemukan' });
    }
    await pool.query(
      `UPDATE app_lokasi_absensi
       SET nama = COALESCE(?, nama),
           latitude = COALESCE(?, latitude),
           longitude = COALESCE(?, longitude),
           radius_m = COALESCE(?, radius_m),
           active = COALESCE(?, active)
       WHERE id = ?`,
      [nama || null, latitude || null, longitude || null, radius_m || null, active !== undefined ? active : null, id]
    );
    res.json({ message: 'Lokasi absensi berhasil diperbarui' });
  } catch (err) {
    logger.error({ err }, 'Update lokasi error');
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

const deleteLokasi = async (req, res) => {
  try {
    const { id } = req.params;
    const [existing] = await pool.query(`SELECT id FROM app_lokasi_absensi WHERE id = ?`, [id]);
    if (existing.length === 0) {
      return res.status(404).json({ message: 'Lokasi tidak ditemukan' });
    }
    await pool.query(`DELETE FROM app_lokasi_absensi WHERE id = ?`, [id]);
    res.json({ message: 'Lokasi absensi berhasil dihapus' });
  } catch (err) {
    logger.error({ err }, 'Delete lokasi error');
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

module.exports = { getLokasi, createLokasi, updateLokasi, deleteLokasi };
