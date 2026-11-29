const Invoice = require('../models/Invoice');
const Deal = require('../models/Deal');
const { asyncHandler } = require('../middleware/errorMiddleware');
const { paginate, pageResult, escapeRegex } = require('../utils/pagination');

exports.listInvoices = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paginate(req.query);
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.dealId) filter.hubspotDealId = req.query.dealId;
  if (req.query.q) {
    const rx = new RegExp(escapeRegex(req.query.q), 'i');
    filter.$or = [{ invoiceNumber: rx }, { hubspotDealId: rx }, { milestoneName: rx }];
  }
  const [invoices, total] = await Promise.all([
    Invoice.find(filter).sort({ dueDate: 1 }).skip(skip).limit(limit).lean(),
    Invoice.countDocuments(filter),
  ]);

  // attach deal / customer names for display
  const deals = await Deal.find({ hubspotDealId: { $in: invoices.map((i) => i.hubspotDealId) } }, 'hubspotDealId name customerName').lean();
  const byId = new Map(deals.map((d) => [d.hubspotDealId, d]));
  const items = invoices.map((i) => ({ ...i, dealName: byId.get(i.hubspotDealId)?.name, customerName: byId.get(i.hubspotDealId)?.customerName }));
  res.json(pageResult(items, total, page, limit));
});
