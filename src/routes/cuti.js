const router = require('express').Router();
const { authenticate, authorize } = require('../middleware/auth');
const { getCuti, createCuti, approveCuti } = require('../controllers/cutiController');

router.get('/', authenticate, getCuti);
router.post('/', authenticate, createCuti);
router.put('/:id/approve', authenticate, authorize('admin', 'direksi', 'hrd'), approveCuti);

module.exports = router;
