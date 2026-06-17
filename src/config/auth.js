const logger = require('../utils/logger');

const secret = process.env.JWT_SECRET;
if (!secret) {
  logger.fatal('JWT_SECRET tidak diset di environment. Aplikasi tidak dapat berjalan.');
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET wajib diset di production');
  }
}

module.exports = {
  secret: secret || 'dev_secret_ganti_di_production',
  expiresIn: process.env.JWT_EXPIRES_IN || '12h',
};
