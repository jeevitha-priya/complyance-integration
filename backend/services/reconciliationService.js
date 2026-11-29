const crypto = require('crypto');
const Deal = require('../models/Deal');
const Invoice = require('../models/Invoice');
const hubspot = require('./hubspotService');
const paymentService = require('./paymentService');
const log = require('../utils/logger');
const { round2, sum } = require('../utils/money');

async function summarize(dealId) {
  const invoices = await Invoice.find({ hubspotDealId: dealId, status: { $ne: 'void' } }).lean();
  const totalInvoiced = sum(invoices, (i) => i.amount);
  const outstanding = sum(invoices, (i) => i.balance);
  const totalCollected = round2(totalInvoiced - outstanding);
  let paymentStatus = 'n/a';
  if (totalInvoiced > 0) paymentStatus = outstanding <= 0.005 ? 'paid' : totalCollected > 0.005 ? 'partial' : 'unpaid';
  return { totalInvoiced, totalCollected, outstanding, paymentStatus };
}

const LABELS = { unpaid: 'Unpaid', partial: 'Partially paid', paid: 'Paid', 'n/a': 'n/a' };

/**
 * Recompute totals for a deal from its invoices, flag drift against the deal amount,
 * and push the result to HubSpot (only when something actually changed).
 */
async function reconcileDeal(dealId, { force = false } = {}) {
  const deal = await Deal.findOne({ hubspotDealId: dealId });
  if (!deal) return null;

  const s = await summarize(dealId);
  const note =
    Math.abs(s.totalInvoiced - deal.amount) > 0.01
      ? `Invoiced total ${s.totalInvoiced} differs from deal amount ${deal.amount}`
      : '';

  const props = {
    zoho_sync_status: 'Synced',
    zoho_sales_order_number: deal.zohoSalesOrderNumber || '',
    zoho_total_invoiced: s.totalInvoiced,
    zoho_total_collected: s.totalCollected,
    zoho_outstanding_amount: s.outstanding,
    zoho_payment_status: LABELS[s.paymentStatus],
  };
  const hash = crypto.createHash('sha1').update(JSON.stringify(props)).digest('hex');

  if (force || hash !== deal.lastWritebackHash) {
    await hubspot.updateDeal(dealId, props);
    deal.lastWritebackHash = hash;
  }

  await Deal.updateOne({ hubspotDealId: dealId }, { $set: { ...s, reconciliationNote: note, lastWritebackHash: deal.lastWritebackHash } });
  return { ...s, note };
}

/** Scheduled job: pull payments from Zoho, then make sure HubSpot mirrors the books. */
async function runFull() {
  const poll = await paymentService.pollOpenInvoices();
  const changed = new Set(poll.dealIds);
  let pushed = 0;
  let failed = 0;

  const synced = await Deal.find({ syncStatus: 'synced' }, 'hubspotDealId').lean();
  for (const { hubspotDealId } of synced) {
    try {
      await log.runWithContext({ dealId: hubspotDealId }, () => reconcileDeal(hubspotDealId, { force: false }));
      if (changed.has(hubspotDealId)) pushed += 1;
    } catch (err) {
      failed += 1;
      log.error(`Reconcile failed for deal ${hubspotDealId}: ${err.message}`);
    }
  }
  return { invoicesChecked: poll.checked, newPayments: poll.newPayments, dealsUpdated: pushed, errors: poll.errors + failed };
}

module.exports = { reconcileDeal, runFull, summarize };
