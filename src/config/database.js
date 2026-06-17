const mysql = require('mysql2/promise');
const logger = require('../utils/logger');

const dbConfig = {
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: parseInt(process.env.DB_POOL_LIMIT || '20', 10),
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 0,
  connectTimeout: 10000,
};

if (process.env.DB_SOCKET) {
  delete dbConfig.host;
  delete dbConfig.port;
  dbConfig.socketPath = process.env.DB_SOCKET;
}

const pool = mysql.createPool(dbConfig);

pool.on('connection', () => logger.debug('Koneksi DB baru dibuat'));
pool.on('acquire', () => logger.trace('Koneksi DB diambil dari pool'));
pool.on('release', () => logger.trace('Koneksi DB dikembalikan ke pool'));

module.exports = pool;
