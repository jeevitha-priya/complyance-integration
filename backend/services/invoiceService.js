const Invoice = require('../models/Invoice');
const env = require('../config/env');
const zoho = require('./zohoService');
const log = require('../utils/logger');
const { invoiceReference } = require('../utils/idempotency');
const { splitByPercent, parseMilestonePlan, round2 } = require('../utils/money');
const { ValidationError } = require('../utils/errors');

const isoDate = (d) => new Date(d).toISOString().slice(0, 10);
const addDays = (d, n) => new Date(new Date(d).getTime() + n * 86400000);

function getPlan(deal) {
  try {
    return parseMilestonePlan(deal.milestonePlan || env.sync.defaultMilestones);
  } catch (err) {
    throw new ValidationError(`Milestone plan invalid for deal ${deal.hubspotDealId}: ${err.message}`);
  }
}

async function saveInvoice(deal, m, index, z, amount) {
  return Invoice.findOneAndUpdate(
    { hubspotDealId: deal.hubspotDealId, milestone: index + 1 },
    {
      $set: {
        milestoneName: m.name,
        percent: m.percent,
        zohoInvoiceId: z.invoice_id,
        invoiceNumber: z.invoice_number,
        referenceNumber: z.reference_number,
        amount: Number(z.total) || amount,
        balance: z.balance !== undefined ? Number(z.balance) : amount,
        currency: z.currency_code || deal.currency,
        invoiceDate: z.date ? new Date(z.date) : new Date(),
        dueDate: z.due_date ? new Date(z.due_date) : undefined,
        status: z.status || 'draft',
      },
    },
    { upsert: true, new: true }
  );
}

/**
 * One invoice per milestone. The deal amount is split by percentage in whole cents; the last
 * milestone absorbs rounding so the invoices always add up to the deal amount exactly.
 * Each invoice is idempotent: MongoDB unique (deal, milestone) + Zoho reference lookup.
 */
async function ensureMilestoneInvoices(deal, customer) {
  const plan = getPlan(deal);
  const amounts = splitByPercent(deal.amount, plan.map((m) => m.percent));
  const base = new Date();
  const invoices = [];

  for (let i = 0; i < plan.length; i += 1) {
    const m = plan[i];
    const amount = round2(amounts[i]);

    const existing = await Invoice.findOne({ hubspotDealId: deal.hubspotDealId, milestone: i + 1 });
    if (existing && existing.zohoInvoiceId) {
      invoices.push(existing);
      continue;
    }

    const reference = invoiceReference(deal.hubspotDealId, i + 1);
    const [found] = await zoho.findInvoicesByReference(reference);
    if (found) {
      log.info(`Adopting existing Zoho invoice ${found.invoice_number} (${reference})`);
      invoices.push(await saveInvoice(deal, m, i, found, amount));
      continue;
    }

    const created = await zoho.createInvoice({
      customer_id: customer.zohoContactId,
      reference_number: reference,
      date: isoDate(base),
      due_date: isoDate(addDays(base, m.dueDays)),
      line_items: [
        {
          name: `${m.name} (${m.percent}%)`,
          description: `Milestone ${i + 1} of ${plan.length} - ${deal.name || deal.hubspotDealId}`,
          quantity: 1,
          rate: amount,
        },
      ],
      notes: `Milestone invoice for HubSpot deal ${deal.hubspotDealId}`,
    });

    if (env.zoho.markSent) {
      try {
        await zoho.markInvoiceSent(created.invoice_id);
        created.status = 'sent';
      } catch (err) {
        log.warn(`Could not mark invoice ${created.invoice_number} as sent: ${err.message}`);
      }
    }
    invoices.push(await saveInvoice(deal, m, i, created, amount));
  }
  return invoices;
}

module.exports = { ensureMilestoneInvoices };
