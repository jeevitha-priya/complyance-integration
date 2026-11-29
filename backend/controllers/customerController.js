const Customer = require('../models/Customer');
const Deal = require('../models/Deal');
const customerService = require('../services/customerService');
const syncService = require('../services/syncService');
const { asyncHandler } = require('../middleware/errorMiddleware');
const { paginate, pageResult, escapeRegex } = require('../utils/pagination');

exports.listCustomers = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paginate(req.query);
  const filter = {};
  if (req.query.status) filter.matchStatus = req.query.status;
  if (req.query.q) {
    const rx = new RegExp(escapeRegex(req.query.q), 'i');
    filter.$or = [{ name: rx }, { email: rx }, { zohoContactName: rx }];
  }
  const [items, total] = await Promise.all([
    // customers needing a human decision first, then newest
    Customer.aggregate([
      { $match: filter },
      { $addFields: { reviewRank: { $cond: [{ $eq: ['$matchStatus', 'review'] }, 0, 1] } } },
      { $sort: { reviewRank: 1, updatedAt: -1 } },
      { $skip: skip },
      { $limit: limit },
      { $project: { reviewRank: 0 } },
    ]),
    Customer.countDocuments(filter),
  ]);
  const review = await Customer.countDocuments({ matchStatus: 'review' });
  res.json({ ...pageResult(items, total, page, limit), reviewCount: review });
});

/** Human decision: link to one of the Zoho candidates, or create a new Zoho customer. */
exports.resolveCustomer = asyncHandler(async (req, res) => {
  const customer = await customerService.resolveManually(req.params.id, req.body || {});

  // Release deals that were waiting on this customer
  const waiting = await Deal.find({ customerKey: customer.customerKey, syncStatus: 'needs_review' }, 'hubspotDealId').lean();
  waiting.forEach((d) => syncService.enqueueDeal(d.hubspotDealId, 'manual'));

  res.json({ customer, resumedDeals: waiting.length });
});
