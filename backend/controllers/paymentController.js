const Invoice = require('../models/Invoice');
const Payment = require('../models/Payment');
const Deal = require('../models/Deal');
const reconciliationService = require('../services/reconciliationService');
const { asyncHandler } = require('../middleware/errorMiddleware');
const { paginate, pageResult } = require('../utils/pagination');
const { round2 } = require('../utils/money');

exports.listPayments = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paginate(req.query, 10);
  const [items, total] = await Promise.all([
    Payment.find().sort({ paymentDate: -1 }).skip(skip).limit(limit).lean(),
    Payment.countDocuments(),
  ]);
  res.json(pageResult(items, total, page, limit));
});

const BUCKETS = [
  { key: 'current', label: 'Current' },
  { key: '1-30', label: '1–30 days' },
  { key: '31-60', label: '31–60 days' },
  { key: '61-90', label: '61–90 days' },
  { key: '90+', label: '90+ days' },
];

function bucketFor(daysOverdue) {
  if (daysOverdue <= 0) return 'current';
  if (daysOverdue <= 30) return '1-30';
  if (daysOverdue <= 60) return '31-60';
  if (daysOverdue <= 90) return '61-90';
  return '90+';
}

/** Outstanding invoices + aging buckets (days past due date). */
exports.collections = asyncHandler(async (req, res) => {
  const open = await Invoice.find({ status: { $nin: ['paid', 'void'] }, balance: { $gt: 0 } }).sort({ dueDate: 1 }).lean();
  const deals = await Deal.find({ hubspotDealId: { $in: open.map((i) => i.hubspotDealId) } }, 'hubspotDealId name customerName').lean();
  const byId = new Map(deals.map((d) => [d.hubspotDealId, d]));

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const buckets = Object.fromEntries(BUCKETS.map((b) => [b.key, { ...b, count: 0, amount: 0 }]));
  const invoices = open.map((inv) => {
    const due = inv.dueDate ? new Date(inv.dueDate) : today;
    due.setHours(0, 0, 0, 0);
    const daysOverdue = Math.floor((today - due) / 86400000);
    const bucket = bucketFor(daysOverdue);
    buckets[bucket].count += 1;
    buckets[bucket].amount = round2(buckets[bucket].amount + inv.balance);
    return { ...inv, daysOverdue: Math.max(0, daysOverdue), bucket, dealName: byId.get(inv.hubspotDealId)?.name, customerName: byId.get(inv.hubspotDealId)?.customerName };
  });

  const totalOutstanding = round2(invoices.reduce((t, i) => t + i.balance, 0));
  res.json({ totalOutstanding, buckets: BUCKETS.map((b) => buckets[b.key]), invoices });
});

/** "Refresh from Zoho" button: poll invoices for new payments and push totals to HubSpot. */
exports.pollPayments = asyncHandler(async (req, res) => {
  res.json(await reconciliationService.runFull());
});
