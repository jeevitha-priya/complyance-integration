const Deal = require('../models/Deal');
const SyncJob = require('../models/SyncJob');
const env = require('../config/env');
const hubspot = require('./hubspotService');
const customerService = require('./customerService');
const productService = require('./productService');
const salesOrderService = require('./salesOrderService');
const invoiceService = require('./invoiceService');
const reconciliationService = require('./reconciliationService');
const log = require('../utils/logger');
const { acquireDealLock, releaseDealLock } = require('../utils/idempotency');
const { AppError, ReviewRequiredError } = require('../utils/errors');

const backoffMs = (attempt) => Math.min(60, 2 ** attempt) * 60 * 1000; // 2, 4, 8 ... capped at 60 min

async function upsertDealFromHubspot(bundle) {
  const p = bundle.deal.properties;
  return Deal.findOneAndUpdate(
    { hubspotDealId: String(bundle.deal.id) },
    {
      $set: {
        name: p.dealname || '',
        amount: Number(p.amount) || 0,
        currency: p.deal_currency_code || env.sync.currency,
        stage: p.dealstage || '',
        closeDate: p.closedate ? new Date(p.closedate) : null,
        milestonePlan: p.milestone_plan || '',
      },
    },
    { new: true, upsert: true }
  );
}

/**
 * HubSpot deal -> Zoho Books, end to end:
 *   customer -> products -> sales order -> milestone invoices -> write-back to HubSpot
 * Every step is idempotent, so retrying a half-finished sync is always safe.
 */
async function syncDeal(dealId, { trigger = 'manual', job = null } = {}) {
  dealId = String(dealId);
  if (!(await acquireDealLock(dealId))) return { skipped: true, reason: 'A sync for this deal is already running' };

  let step = 'init';
  try {
    if (!job) job = await SyncJob.create({ hubspotDealId: dealId, trigger, maxAttempts: env.sync.maxAttempts });
    job.status = 'running';
    job.attempts += 1;
    job.startedAt = new Date();
    job.lastError = undefined;
    await job.save();
    await Deal.updateOne({ hubspotDealId: dealId }, { $set: { syncStatus: 'processing' } });

    const outcome = await log.runWithContext({ dealId, jobId: String(job._id) }, async () => {
      step = 'fetch_deal';
      const bundle = await hubspot.getDealBundle(dealId);
      let deal = await upsertDealFromHubspot(bundle);
      job.dealName = deal.name;

          if (!(await hubspot.isWonStage(bundle.deal.properties.dealstage))) {
        await Deal.updateOne({ hubspotDealId: dealId }, { $set: { syncStatus: 'skipped', lastError: 'Deal is not in the closed-won stage' } });
        return 'skipped';
      }

      step = 'customer';
      const customerKey = customerService.deriveKey(bundle);
      await Deal.updateOne({ hubspotDealId: dealId }, { $set: { customerKey } });
      const customer = await customerService.resolveCustomer(bundle);
      await Deal.updateOne({ hubspotDealId: dealId }, { $set: { customerName: customer.name } });

      step = 'products';
      deal = await Deal.findOne({ hubspotDealId: dealId });
      const lines = await productService.buildSalesOrderLines(bundle, deal);

      step = 'sales_order';
      await salesOrderService.ensureSalesOrder(deal, customer, lines);

      step = 'invoices';
      deal = await Deal.findOne({ hubspotDealId: dealId });
      await invoiceService.ensureMilestoneInvoices(deal, customer);

      step = 'hubspot_writeback';
      await reconciliationService.reconcileDeal(dealId, { force: true });

      await Deal.updateOne(
        { hubspotDealId: dealId },
        { $set: { syncStatus: 'synced', lastSyncedAt: new Date() }, $unset: { lastError: '', failedStep: '' } }
      );
      return 'synced';
    });

    job.status = 'success';
    job.finishedAt = new Date();
    job.nextRetryAt = undefined;
    job.failedStep = undefined;
    await job.save();
    await SyncJob.updateMany(
      { hubspotDealId: dealId, _id: { $ne: job._id }, status: { $in: ['failed', 'dead', 'blocked'] } },
      { $set: { status: 'resolved' } }
    );
    log.info(`Deal ${dealId} sync ${outcome}`);
    return job;
  } catch (err) {
    const e = err instanceof AppError ? err : new AppError(err.message, { retryable: true, code: 'INTERNAL' });
    log.error(`Deal ${dealId} failed at step "${step}": ${e.message}`);

    if (job) {
      const blocked = err instanceof ReviewRequiredError;
      const exhausted = job.attempts >= job.maxAttempts;
      job.status = blocked ? 'blocked' : !e.retryable || exhausted ? 'dead' : 'failed';
      job.nextRetryAt = job.status === 'failed' ? new Date(Date.now() + backoffMs(job.attempts)) : undefined;
      job.lastError = e.message;
      job.failedStep = step;
      job.finishedAt = new Date();
      await job.save();
    }
    await Deal.updateOne(
      { hubspotDealId: dealId },
      { $set: { syncStatus: err instanceof ReviewRequiredError ? 'needs_review' : 'failed', lastError: e.message, failedStep: step } }
    );
    return job;
  } finally {
    await releaseDealLock(dealId).catch((e) => log.error('Could not release deal lock:', e.message));
  }
}

/** Fire-and-forget - used by webhooks so HubSpot gets its 200 immediately. */
function enqueueDeal(dealId, trigger) {
  setImmediate(() => syncDeal(dealId, { trigger }).catch((e) => log.error('enqueue failed:', e.message)));
}

/** Webhook payloads: HubSpot app webhooks (array of events) or a workflow webhook (single object). */
async function handleWebhookPayload(body) {
  const ids = new Set();
  const events = Array.isArray(body) ? body : [body];
  for (const ev of events) {
    if (!ev || typeof ev !== 'object') continue;
    if (ev.subscriptionType) {
      const isWon =
        ev.subscriptionType === 'deal.creation' ||
        (ev.subscriptionType === 'deal.propertyChange' && ev.propertyName === 'dealstage' && (await hubspot.isWonStage(ev.propertyValue)));
      if (isWon && ev.objectId) ids.add(String(ev.objectId));
    } else {
      const id = ev.dealId || ev.objectId || ev.hs_object_id || ev.properties?.hs_object_id?.value || ev.properties?.hs_object_id;
      if (id) ids.add(String(id));
    }
  }
  ids.forEach((id) => enqueueDeal(id, 'webhook'));
  return [...ids];
}

/** Poll HubSpot for closed-won deals we have never seen (covers missed webhooks). */
async function pullClosedWonDeals({ limit = 25 } = {}) {
  if (!env.hubspot.syncFrom) {
    return { enabled: false, message: 'Polling is disabled: set HUBSPOT_SYNC_FROM in backend/.env' };
  }
  const stages = await hubspot.getWonStageIds();
  const ids = await hubspot.searchDealIdsByStage(stages, { since: env.hubspot.syncFrom });
  const known = await Deal.find({ hubspotDealId: { $in: ids } }, 'hubspotDealId syncStatus').lean();
  const status = new Map(known.map((d) => [d.hubspotDealId, d.syncStatus]));
  const todo = ids.filter((id) => !status.has(id) || status.get(id) === 'pending').slice(0, limit);
  for (const id of todo) await syncDeal(id, { trigger: 'poll' });
  return { enabled: true, found: ids.length, synced: todo.length };
}

/** Retry jobs whose back-off has elapsed, and rescue jobs stuck in "running" after a crash. */
async function retryFailedJobs() {
  await SyncJob.updateMany(
    { status: 'running', startedAt: { $lt: new Date(Date.now() - 15 * 60 * 1000) } },
    { $set: { status: 'failed', nextRetryAt: new Date(), lastError: 'Interrupted (server restarted?)' } }
  );
  const jobs = await SyncJob.find({ status: 'failed', nextRetryAt: { $lte: new Date() } }).sort({ nextRetryAt: 1 }).limit(20);
  for (const job of jobs) await syncDeal(job.hubspotDealId, { trigger: 'retry', job });
  return { retried: jobs.length };
}

/** Manual retry from the Failed Sync screen - resets the attempt counter. */
async function retryJob(jobId) {
  const job = await SyncJob.findById(jobId);
  if (!job) throw new AppError('Job not found', { status: 404, retryable: false });
  if (!['failed', 'dead', 'blocked'].includes(job.status)) {
    throw new AppError(`Job is ${job.status} and cannot be retried`, { status: 409, retryable: false });
  }
  job.attempts = 0;
  job.status = 'queued';
  await job.save();
  return syncDeal(job.hubspotDealId, { trigger: 'manual', job });
}

async function retryAll() {
  const jobs = await SyncJob.find({ status: { $in: ['failed', 'dead'] } }).limit(50);
  setImmediate(async () => {
    for (const job of jobs) {
      job.attempts = 0;
      job.status = 'queued';
      await job.save();
      await syncDeal(job.hubspotDealId, { trigger: 'manual', job });
    }
  });
  return { queued: jobs.length };
}

module.exports = { syncDeal, enqueueDeal, handleWebhookPayload, pullClosedWonDeals, retryFailedJobs, retryJob, retryAll };
