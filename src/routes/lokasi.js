const router = require('express').Router();
const { authenticate, authorize } = require('../middleware/auth');
const { getLokasi, createLokasi, updateLokasi, deleteLokasi } = require('../controllers/lokasiController');

router.get('/', authenticate, getLokasi);
router.post('/', authenticate, authorize('admin', 'direksi'), createLokasi);
router.put('/:id', authenticate, authorize('admin', 'direksi'), updateLokasi);
router.delete('/:id', authenticate, authorize('admin', 'direksi'), deleteLokasi);

module.exports = router;
