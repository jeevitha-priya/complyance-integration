const router = require('express').Router();
const { listPayments, collections, pollPayments } = require('../controllers/paymentController');
const { protect, requireRole } = require('../middleware/authMiddleware');

router.use(protect);
router.get('/', listPayments);
router.get('/collections', collections);
router.post('/poll', requireRole('admin', 'finance'), pollPayments);

module.exports = router;
