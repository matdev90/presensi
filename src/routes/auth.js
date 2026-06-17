const router = require('express').Router();
const { upload } = require('../utils/upload');
const { login, me, loginBarcode, gantiPassword, gantiFoto, getFoto } = require('../controllers/authController');
const { authenticate } = require('../middleware/auth');

router.post('/login', login);
router.post('/login-barcode', loginBarcode);
router.get('/me', authenticate, me);
router.put('/password', authenticate, gantiPassword);
router.put('/photo', authenticate, upload.single('photo'), gantiFoto);
router.get('/photo', authenticate, getFoto);

module.exports = router;
