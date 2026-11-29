const Deal = require('../models/Deal');
const Invoice = require('../models/Invoice');
const Payment = require('../models/Payment');
const SalesOrder = require('../models/SalesOrder');
const SyncJob = require('../models/SyncJob');
const syncService = require('../services/syncService');
const { asyncHandler } = require('../middleware/errorMiddleware');
const { paginate, pageResult, escapeRegex } = require('../utils/pagination');

exports.listDeals = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paginate(req.query);
  const filter = {};
  if (req.query.status) filter.syncStatus = req.query.status;
  if (req.query.q) {
    const rx = new RegExp(escapeRegex(req.query.q), 'i');
    filter.$or = [{ name: rx }, { customerName: rx }, { hubspotDealId: rx }, { zohoSalesOrderNumber: rx }];
  }
  const [items, total] = await Promise.all([
    Deal.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(limit).lean(),
    Deal.countDocuments(filter),
  ]);
  res.json(pageResult(items, total, page, limit));
});

exports.getDeal = asyncHandler(async (req, res) => {
  const deal = await Deal.findOne({ hubspotDealId: req.params.id }).lean();
  if (!deal) return res.status(404).json({ message: 'Deal not found' });
  const [salesOrder, invoices, payments, jobs] = await Promise.all([
    SalesOrder.findOne({ hubspotDealId: deal.hubspotDealId }).lean(),
    Invoice.find({ hubspotDealId: deal.hubspotDealId }).sort({ milestone: 1 }).lean(),
    Payment.find({ hubspotDealId: deal.hubspotDealId }).sort({ paymentDate: -1 }).lean(),
    SyncJob.find({ hubspotDealId: deal.hubspotDealId }).sort({ createdAt: -1 }).limit(10).lean(),
  ]);
  res.json({ deal, salesOrder, invoices, payments, jobs });
});

/** Sync (or re-sync) one deal now. Idempotent: existing Zoho records are reused. */
exports.syncDeal = asyncHandler(async (req, res) => {
  const dealId = String(req.params.id || req.body?.dealId || '').trim();
  if (!/^\d+$/.test(dealId)) return res.status(400).json({ message: 'A numeric HubSpot deal id is required' });
  const result = await syncService.syncDeal(dealId, { trigger: 'manual' });
  if (result?.skipped) return res.status(409).json({ message: result.reason });
  res.json({ job: result });
});
