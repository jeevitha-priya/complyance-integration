const router = require('express').Router();
const { listCustomers, resolveCustomer } = require('../controllers/customerController');
const { protect, requireRole } = require('../middleware/authMiddleware');

router.use(protect);
router.get('/', listCustomers);
router.post('/:id/resolve', requireRole('admin', 'finance'), resolveCustomer);

module.exports = router;
