const pool = require('../config/database');
const jwt = require('jsonwebtoken');
const authConfig = require('../config/auth');
const path = require('path');
const fs = require('fs/promises');
const logger = require('../utils/logger');

const login = async (req, res) => {
  try {
    const { nik, password } = req.body;

    if (!nik || !password) {
      return res.status(400).json({ message: 'Username dan password harus diisi' });
    }

    const [adminRows] = await pool.query(
      `SELECT 1 FROM admin
       WHERE usere = AES_ENCRYPT(?, 'nur')
         AND passworde = AES_ENCRYPT(?, 'windi')
       LIMIT 1`,
      [nik, password]
    );

    if (adminRows.length > 0) {
      const token = jwt.sign(
        { id: 0, nik, nama: 'Administrator', jabatan: 'Admin', unit: 'ADM', role: 'admin' },
        authConfig.secret,
        { expiresIn: authConfig.expiresIn }
      );
      return res.json({
        message: 'Login berhasil',
        token,
        user: { id: 0, nik, nama: 'Administrator', jabatan: 'Admin', unit: 'ADM' },
      });
    }

    const [rows] = await pool.query(
      `SELECT p.id, p.nik, p.nama, p.jbtn AS jabatan, p.departemen AS unit, p.stts_aktif
       FROM pegawai p
       WHERE p.nik = ?
         AND EXISTS (
           SELECT 1 FROM user u
           WHERE u.password = AES_ENCRYPT(?, 'windi')
             AND AES_DECRYPT(u.id_user, 'nur') = p.nik
         )
       LIMIT 1`,
      [nik, password]
    );

    if (rows.length === 0) {
      return res.status(401).json({ message: 'Username atau password salah' });
    }

    const user = rows[0];

    if (user.stts_aktif !== 'AKTIF') {
      return res.status(403).json({ message: 'Akun tidak aktif' });
    }

    const role = resolveRole(user.jabatan);

    const token = jwt.sign(
      {
        id: user.id,
        nik: user.nik,
        nama: user.nama,
        jabatan: user.jabatan,
        unit: user.unit,
        role,
      },
      authConfig.secret,
      { expiresIn: authConfig.expiresIn }
    );

    res.json({
      message: 'Login berhasil',
      token,
      user: {
        id: user.id,
        nik: user.nik,
        nama: user.nama,
        jabatan: user.jabatan,
        unit: user.unit,
      },
    });
  } catch (err) {
    logger.error({ err }, 'Login error');
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

function resolveRole(jabatan) {
  const lower = (jabatan || '').toLowerCase();
  if (lower.includes('direktur') || lower.includes('direksi')) return 'direksi';
  if (lower.includes('admin') || lower.includes('hrd')) return 'admin';
  return 'karyawan';
}

const me = async (req, res) => {
  try {
    if (req.user.role === 'admin' && req.user.id === 0) {
      return res.json({
        user: {
          id: 0,
          nik: req.user.nik,
          nama: req.user.nama,
          jabatan: req.user.jabatan,
          unit: req.user.unit,
          stts_aktif: 'AKTIF',
        },
      });
    }

    const [rows] = await pool.query(
      `SELECT id, nik, nama, jbtn AS jabatan, departemen AS unit, stts_aktif
       FROM pegawai WHERE id = ? LIMIT 1`,
      [req.user.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: 'User tidak ditemukan' });
    }

    res.json({ user: rows[0] });
  } catch (err) {
    logger.error({ err }, 'Me error');
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

const gantiPassword = async (req, res) => {
  try {
    const { password_lama, password_baru } = req.body;
    if (!password_lama || !password_baru) {
      return res.status(400).json({ message: 'Password lama dan baru harus diisi' });
    }
    if (!password_baru) {
      return res.status(400).json({ message: 'Password baru harus diisi' });
    }

    const [cek] = await pool.query(
      `SELECT 1 FROM pegawai p
       JOIN user u ON AES_DECRYPT(u.id_user, 'nur') = p.nik
       WHERE p.id = ? AND u.password = AES_ENCRYPT(?, 'windi')
       LIMIT 1`,
      [req.user.id, password_lama]
    );

    if (cek.length === 0) {
      return res.status(401).json({ message: 'Password lama salah' });
    }

    await pool.query(
      `UPDATE user u
       JOIN pegawai p ON AES_DECRYPT(u.id_user, 'nur') = p.nik
       SET u.password = AES_ENCRYPT(?, 'windi')
       WHERE p.id = ?`,
      [password_baru, req.user.id]
    );

    res.json({ message: 'Password berhasil diubah' });
  } catch (err) {
    logger.error({ err }, 'Ganti password error');
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

const gantiFoto = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'File foto harus diupload' });
    }
    const ext = path.extname(req.file.originalname) || '.jpg';
    const photoName = `user_${req.user.id}${ext}`;
    const destPath = path.join(__dirname, '../../uploads', photoName);
    await fs.rename(req.file.path, destPath);

    await pool.query(`UPDATE pegawai SET photo = ? WHERE id = ?`, [photoName, req.user.id]);

    res.json({ message: 'Foto berhasil diperbarui', data: { photo: photoName } });
  } catch (err) {
    logger.error({ err }, 'Ganti foto error');
    if (req.file) fs.unlink(req.file.path).catch(() => {});
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

const getFoto = async (req, res) => {
  try {
    const [rows] = await pool.query(`SELECT photo FROM pegawai WHERE id = ? LIMIT 1`, [req.user.id]);
    if (rows.length === 0 || !rows[0].photo) {
      return res.status(404).json({ message: 'Foto tidak ditemukan' });
    }
    const filePath = path.join(__dirname, '../../uploads', rows[0].photo);
    try {
      await fs.access(filePath);
    } catch {
      return res.status(404).json({ message: 'File foto tidak ditemukan' });
    }
    res.sendFile(filePath);
  } catch (err) {
    logger.error({ err }, 'Get foto error');
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

const loginBarcode = async (req, res) => {
  try {
    const { barcode } = req.body;

    if (!barcode) {
      return res.status(400).json({ message: 'Barcode harus diisi' });
    }

    const [rows] = await pool.query(
      `SELECT p.id, p.nik, p.nama, p.jbtn AS jabatan, p.departemen AS unit, p.stts_aktif
       FROM barcode b
       JOIN pegawai p ON p.id = b.id
       WHERE b.barcode = ?
       LIMIT 1`,
      [barcode]
    );

    if (rows.length === 0) {
      return res.status(401).json({ message: 'Barcode tidak valid' });
    }

    const user = rows[0];

    if (user.stts_aktif !== 'AKTIF') {
      return res.status(403).json({ message: 'Akun tidak aktif' });
    }

    const role = resolveRole(user.jabatan);

    const token = jwt.sign(
      {
        id: user.id,
        nik: user.nik,
        nama: user.nama,
        jabatan: user.jabatan,
        unit: user.unit,
        role,
      },
      authConfig.secret,
      { expiresIn: authConfig.expiresIn }
    );

    res.json({
      message: 'Login barcode berhasil',
      token,
      user: {
        id: user.id,
        nik: user.nik,
        nama: user.nama,
        jabatan: user.jabatan,
        unit: user.unit,
      },
    });
  } catch (err) {
    logger.error({ err }, 'Barcode login error');
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

module.exports = { login, me, loginBarcode, gantiPassword, gantiFoto, getFoto };
