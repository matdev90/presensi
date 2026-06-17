const pool = require('../config/database');
const logger = require('./logger');

let cached = null;
let lastFetch = 0;
const TTL = 5 * 60 * 1000;

async function getToleransi() {
  const now = Date.now();
  if (cached && (now - lastFetch) < TTL) return cached;
  try {
    const [rows] = await pool.query(`SELECT toleransi, terlambat1, terlambat2 FROM set_keterlambatan LIMIT 1`);
    cached = rows[0] || { toleransi: 15, terlambat1: 20, terlambat2: 40 };
    lastFetch = now;
    logger.debug({ toleransi: cached }, 'Cache toleransi diperbarui');
  } catch (err) {
    logger.warn({ err }, 'Gagal fetch set_keterlambatan, pakai default');
    cached = { toleransi: 15, terlambat1: 20, terlambat2: 40 };
    lastFetch = now;
  }
  return cached;
}

function invalidateToleransi() {
  cached = null;
  lastFetch = 0;
}

module.exports = { getToleransi, invalidateToleransi };
