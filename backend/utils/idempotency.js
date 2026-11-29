const Deal = require('../models/Deal');

/**
 * Idempotency helpers.
 *
 * 1. A DB-backed lock per deal, so a duplicate webhook, the poller and a manual click
 *    can never run the same deal sync concurrently (works across several server instances).
 * 2. Deterministic reference numbers that are written into Zoho Books. Before creating a
 *    sales order / invoice we search Zoho for the reference, so a crash between
 *    "created in Zoho" and "saved in MongoDB" can never produce a duplicate document.
 */
const LOCK_TTL_MS = 10 * 60 * 1000;

async function acquireDealLock(dealId, ttlMs = LOCK_TTL_MS) {
  try {
    await Deal.updateOne({ hubspotDealId: dealId }, { $setOnInsert: { hubspotDealId: dealId } }, { upsert: true });
  } catch (e) {
    if (e.code !== 11000) throw e; // another process inserted it first - fine
  }
  const now = new Date();
  const doc = await Deal.findOneAndUpdate(
    { hubspotDealId: dealId, $or: [{ lockedUntil: null }, { lockedUntil: { $lt: now } }] },
    { $set: { lockedUntil: new Date(now.getTime() + ttlMs) } },
    { new: true }
  );
  return Boolean(doc);
}

async function releaseDealLock(dealId) {
  await Deal.updateOne({ hubspotDealId: dealId }, { $set: { lockedUntil: null } });
}

const salesOrderReference = (dealId) => `HS-${dealId}`;
const invoiceReference = (dealId, milestone) => `HS-${dealId}-M${milestone}`;

module.exports = { acquireDealLock, releaseDealLock, salesOrderReference, invoiceReference };
