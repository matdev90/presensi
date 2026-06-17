const router = require('express').Router();
const { upload } = require('../utils/upload');
const { authenticate, authorize } = require('../middleware/auth');
const { getShift, clockIn, clockOut, getHistory, getRekap, getSchedule, getStatus } = require('../controllers/attendanceController');

router.get('/shift', authenticate, getShift);
router.get('/schedule', authenticate, getSchedule);
router.get('/status', authenticate, getStatus);
router.post('/clock-in', authenticate, upload.single('photo'), clockIn);
router.post('/clock-out', authenticate, upload.single('photo'), clockOut);
router.get('/history', authenticate, getHistory);
router.get('/rekap', authenticate, authorize('hrd', 'admin', 'direksi'), getRekap);

module.exports = router;
