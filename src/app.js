require('dotenv').config();

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const morgan = require('morgan');
const path = require('path');
const logger = require('./utils/logger');

const authRoutes = require('./routes/auth');
const attendanceRoutes = require('./routes/attendance');
const lokasiRoutes = require('./routes/lokasi');
const cutiRoutes = require('./routes/cuti');
const { authenticate, authorize } = require('./middleware/auth');

const app = express();

const corsOrigin = process.env.CORS_ORIGIN || '*';
app.use(cors({
  origin: corsOrigin === '*' ? '*' : corsOrigin.split(',').map(s => s.trim()),
  credentials: true,
}));
app.use(helmet({
  crossOriginResourcePolicy: { policy: corsOrigin === '*' ? 'cross-origin' : 'same-origin' },
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      connectSrc: ["'self'", '*'],
      imgSrc: ["'self'", 'data:'],
      manifestSrc: ["'self'"],
    },
  },
}));
app.use(morgan('dev', { stream: { write: msg => logger.info(msg.trim()) } }));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

const globalLimiter = rateLimit({ windowMs: 60 * 1000, max: 120, message: { message: 'Terlalu banyak permintaan. Coba lagi.' }, standardHeaders: true, legacyHeaders: false });
app.use(globalLimiter);

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, message: { message: 'Terlalu banyak percobaan login. Coba lagi 15 menit.' }, standardHeaders: true, legacyHeaders: false, validate: { xForwardedForHeader: false } });
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/login-barcode', authLimiter);

app.use('/uploads', express.static(path.join(__dirname, '../uploads')));
app.use(express.static(path.join(__dirname, '../public')));

app.get('/dashboard', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/dashboard.html'));
});

app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/admin.html'));
});

const pool = require('./config/database');

app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

app.get('/api/instansi', async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT nama_instansi, alamat_instansi, kabupaten, propinsi, kontak, email
       FROM setting LIMIT 1`
    );
    if (rows.length === 0) {
      return res.status(404).json({ message: 'Data instansi tidak ditemukan' });
    }
    res.json({ message: 'Profil instansi', data: rows[0] });
  } catch (err) {
    logger.error({ err }, 'Get instansi error');
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
});

app.get('/api/logo', async (req, res) => {
  try {
    const [rows] = await pool.query(`SELECT logo FROM setting LIMIT 1`);
    if (rows.length === 0 || !rows[0].logo) {
      return res.status(404).json({ message: 'Logo tidak ditemukan' });
    }
    res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': rows[0].logo.length });
    res.end(rows[0].logo);
  } catch (err) {
    logger.error({ err }, 'Get logo error');
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
});

const multer = require('multer');
const logoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 1 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (allowed.includes(file.mimetype)) cb(null, true);
    else cb(new Error('Hanya file JPEG, PNG, atau WebP yang diizinkan'));
  },
});

app.post('/api/logo', authenticate, authorize('admin'), logoUpload.single('logo'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'File logo harus diupload' });
    await pool.query(`UPDATE setting SET logo = ?`, [req.file.buffer]);
    res.json({ message: 'Logo berhasil diperbarui' });
  } catch (err) {
    logger.error({ err }, 'Upload logo error');
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/lokasi', lokasiRoutes);
app.use('/api/cuti', cutiRoutes);

app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ message: 'Ukuran file maksimal 2MB' });
    return res.status(400).json({ message: err.message });
  }
  if (err.message && err.message.includes('Hanya file')) {
    return res.status(400).json({ message: err.message });
  }
  logger.error({ err, method: req.method, url: req.url }, 'Unhandled error');
  res.status(500).json({ message: 'Terjadi kesalahan internal server' });
});

module.exports = app;
