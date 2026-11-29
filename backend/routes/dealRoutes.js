const router = require('express').Router();
const { listDeals, getDeal, syncDeal } = require('../controllers/dealController');
const { protect } = require('../middleware/authMiddleware');

router.use(protect);
router.get('/', listDeals);
router.post('/sync', syncDeal); // body: { dealId } - sync any HubSpot deal by id
router.get('/:id', getDeal);
router.post('/:id/sync', syncDeal);

module.exports = router;
