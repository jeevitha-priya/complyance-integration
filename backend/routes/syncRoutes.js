const router = require('express').Router();
const c = require('../controllers/syncController');
const { protect, requireRole } = require('../middleware/authMiddleware');

router.use(protect);
router.get('/dashboard', c.dashboard);
router.get('/logs', c.logs);
router.get('/failed', c.failedJobs);
router.get('/connections', c.connections);

router.post('/jobs/retry-all', requireRole('admin', 'finance'), c.retryAll);
router.post('/jobs/:id/retry', requireRole('admin', 'finance'), c.retryJob);
router.post('/run', requireRole('admin', 'finance'), c.runPull);
router.post('/hubspot/properties', requireRole('admin'), c.setupHubspotProperties);

module.exports = router;
