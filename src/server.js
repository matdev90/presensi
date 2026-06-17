const app = require('./app');
const pool = require('./config/database');
const logger = require('./utils/logger');

const PORT = process.env.PORT || 3000;

process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'Uncaught exception');
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  logger.fatal({ err: reason }, 'Unhandled rejection');
});

const server = app.listen(PORT, async () => {
  logger.info({ port: PORT }, `e-Absensi RS API berjalan di port ${PORT}`);

  try {
    const conn = await pool.getConnection();
    const [rows] = await conn.query('SELECT DATABASE() AS db');
    logger.info({ database: rows[0].db }, 'Terhubung ke database');
    conn.release();
  } catch (err) {
    logger.warn({ err, db: process.env.DB_NAME }, 'Database tidak dapat dijangkau. Aplikasi tetap berjalan.');
  }
});

function shutdown(signal) {
  logger.info({ signal }, 'Menerima sinyal shutdown');
  server.close(() => {
    pool.end().then(() => {
      logger.info('Server dan pool koneksi ditutup');
      process.exit(0);
    });
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
