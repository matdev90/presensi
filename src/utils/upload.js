const multer = require('multer');
const path = require('path');

const uploadDir = path.join(__dirname, '../../uploads');

const upload = multer({
  dest: uploadDir,
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (allowed.includes(file.mimetype)) cb(null, true);
    else cb(new Error('Hanya file JPEG, PNG, atau WebP yang diizinkan'));
  },
});

module.exports = { upload, uploadDir };
