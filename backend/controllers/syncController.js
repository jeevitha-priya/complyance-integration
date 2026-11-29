const Deal = require('../models/Deal');
const Invoice = require('../models/Invoice');
const SyncJob = require('../models/SyncJob');
const IntegrationLog = require('../models/IntegrationLog');
const env = require('../config/env');
const hubspot = require('../services/hubspotService');
const zoho = require('../services/zohoService');
const syncService = require('../services/syncService');
const { asyncHandler } = require('../middleware/errorMiddleware');
const { paginate, pageResult, escapeRegex } = require('../utils/pagination');
const { round2 } = require('../utils/money');
const log = require('../utils/logger');

exports.dashboard = asyncHandler(async (req, res) => {
  const [byStatus, money, recentDeals, failedJobs] = await Promise.all([
    Deal.aggregate([{ $group: { _id: '$syncStatus', n: { $sum: 1 } } }]),
    Invoice.aggregate([
      { $match: { status: { $ne: 'void' } } },
      { $group: { _id: null, invoiced: { $sum: '$amount' }, outstanding: { $sum: '$balance' } } },
    ]),
    Deal.find().sort({ updatedAt: -1 }).limit(6).lean(),
    SyncJob.countDocuments({ status: { $in: ['failed', 'dead', 'blocked'] } }),
  ]);

  const n = Object.fromEntries(byStatus.map((s) => [s._id, s.n]));
  const m = money[0] || { invoiced: 0, outstanding: 0 };
  const totalDeals = byStatus.reduce((t, s) => t + s.n, 0);

  res.json({
    stats: {
      totalDeals,
      synced: n.synced || 0,
      pending: (n.pending || 0) + (n.processing || 0),
      failed: n.failed || 0,
      needsReview: n.needs_review || 0,
      totalInvoiced: round2(m.invoiced),
      totalCollected: round2(m.invoiced - m.outstanding),
      outstanding: round2(m.outstanding),
      openFailedJobs: failedJobs,
    },
    currency: env.sync.currency,
    recentDeals,
  });
});

exports.logs = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paginate(req.query, 25);
  const filter = {};
  if (req.query.service) filter.service = req.query.service;
  if (req.query.result === 'error') filter.success = false;
  if (req.query.result === 'ok') filter.success = true;
  if (req.query.dealId) filter.hubspotDealId = String(req.query.dealId);
  if (req.query.q) filter.url = new RegExp(escapeRegex(req.query.q), 'i');
  const [items, total] = await Promise.all([
    IntegrationLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    IntegrationLog.countDocuments(filter),
  ]);
  res.json(pageResult(items, total, page, limit));
});

exports.failedJobs = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paginate(req.query);
  const filter = { status: { $in: ['failed', 'dead', 'blocked'] } };
  const [items, total] = await Promise.all([
    SyncJob.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(limit).lean(),
    SyncJob.countDocuments(filter),
  ]);
  res.json(pageResult(items, total, page, limit));
});

exports.retryJob = asyncHandler(async (req, res) => {
  const job = await syncService.retryJob(req.params.id);
  res.json({ job });
});

exports.retryAll = asyncHandler(async (req, res) => res.json(await syncService.retryAll()));

/** "Pull closed-won deals now" - runs in the background, the UI refreshes afterwards. */
exports.runPull = asyncHandler(async (req, res) => {
  if (!env.hubspot.syncFrom) {
    return res.status(400).json({ message: 'Polling is disabled. Set HUBSPOT_SYNC_FROM in backend/.env (e.g. 2026-11-01).' });
  }
  syncService.pullClosedWonDeals().catch((e) => log.error('Manual pull failed:', e.message));
  res.json({ started: true });
});

exports.connections = asyncHandler(async (req, res) => {
    const [hs, zb] = await Promise.all([hubspot.checkConnection(), zoho.checkConnection()]);
  const wonStages = hs.connected ? await hubspot.getWonStages().catch((e) => ({ error: e.message })) : [];
  res.json({
    hubspot: { ...hs, configured: Boolean(env.hubspot.accessToken) },
    zoho: { ...zb, configured: Boolean(env.zoho.refreshToken && env.zoho.orgId), dataCentre: env.zoho.apiUrl },
    config: {
      wonStage: env.hubspot.wonStage,
          wonStages,
      syncFrom: env.hubspot.syncFrom || null,
      defaultMilestones: env.sync.defaultMilestones,
      currency: env.sync.currency,
      maxAttempts: env.sync.maxAttempts,
      markSent: env.zoho.markSent,
      jobsEnabled: env.sync.jobsEnabled,
      schedules: { retry: env.sync.retryCron, poll: env.sync.pollCron, reconcile: env.sync.reconcileCron },
      webhookSecured: Boolean(env.webhook.secret || env.hubspot.clientSecret),
    },
  });
});

exports.setupHubspotProperties = asyncHandler(async (req, res) => res.json({ properties: await hubspot.ensureDealProperties() }));
