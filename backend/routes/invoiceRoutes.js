const router = require('express').Router();
const { listInvoices } = require('../controllers/invoiceController');
const { protect } = require('../middleware/authMiddleware');

router.use(protect);
router.get('/', listInvoices);

module.exports = router;
