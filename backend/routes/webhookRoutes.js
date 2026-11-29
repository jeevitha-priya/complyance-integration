const router = require('express').Router();
const { verifyWebhook } = require('../middleware/authMiddleware');
const { asyncHandler } = require('../middleware/errorMiddleware');
const syncService = require('../services/syncService');

/**
 * POST /api/webhooks/hubspot
 *  - HubSpot app webhooks (subscription: deal.propertyChange on dealstage), or
 *  - a HubSpot workflow "Send a webhook" action (header x-webhook-secret, body { "dealId": "{{deal id}}" })
 * We answer immediately and sync in the background so HubSpot never times out.
 */
router.post(
  '/hubspot',
  verifyWebhook,
  asyncHandler(async (req, res) => {
    const accepted = await syncService.handleWebhookPayload(req.body);
    res.status(202).json({ accepted });
  })
);

module.exports = router;
