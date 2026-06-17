function formatTime(val) {
  if (!val) return '00:00:00';
  if (typeof val === 'string') return val;
  if (val instanceof Date) return val.toTimeString().slice(0, 8);
  const s = String(val);
  return s.length >= 8 ? s.slice(0, 8) : s;
}

function formatDateTime(val) {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString().slice(0, 19).replace('T', ' ');
  return String(val);
}

function timeDiffMinutes(timeA, timeB) {
  const [ah, am] = timeA.split(':').map(Number);
  const [bh, bm] = timeB.split(':').map(Number);
  return (ah * 60 + am) - (bh * 60 + bm);
}

function calculateStatus(currentTime, shiftStart, toleransi, terlambat1, terlambat2) {
  const diff = timeDiffMinutes(currentTime, shiftStart);
  if (diff <= toleransi) return 'Tepat Waktu';
  if (diff <= terlambat1) return 'Terlambat Toleransi';
  if (diff <= terlambat2) return 'Terlambat I';
  return 'Terlambat II';
}

function calculateLate(currentTime, shiftStart, toleransi) {
  const diff = timeDiffMinutes(currentTime, shiftStart);
  if (diff <= toleransi) return '';
  const h = Math.floor(diff / 60);
  const m = diff % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`;
}

function isEarlyPulang(currentTime, shiftEnd) {
  return timeDiffMinutes(shiftEnd, currentTime) > 0;
}

function genPhotoName(today, shift, id, suffix) {
  return `${today}${shift}${id}${suffix || ''}.jpeg`;
}

function validateDay(day) {
  const d = Number(day);
  return Number.isInteger(d) && d >= 1 && d <= 31;
}

module.exports = { formatTime, formatDateTime, timeDiffMinutes, calculateStatus, calculateLate, isEarlyPulang, genPhotoName, validateDay };
