const SalesOrder = require('../models/SalesOrder');
const Deal = require('../models/Deal');
const env = require('../config/env');
const zoho = require('./zohoService');
const log = require('../utils/logger');
const { salesOrderReference } = require('../utils/idempotency');
const { sum } = require('../utils/money');

const isoDate = (d) => new Date(d).toISOString().slice(0, 10);

async function save(deal, customer, zohoSo, lines) {
  const so = await SalesOrder.findOneAndUpdate(
    { hubspotDealId: deal.hubspotDealId },
    {
      $set: {
        zohoSalesOrderId: zohoSo.salesorder_id,
        salesOrderNumber: zohoSo.salesorder_number,
        referenceNumber: zohoSo.reference_number,
        zohoCustomerId: customer.zohoContactId,
        total: Number(zohoSo.total) || sum(lines, (l) => l.quantity * l.rate),
        status: zohoSo.status,
        lines: lines.map((l) => ({ name: l.name, description: l.description, quantity: l.quantity, rate: l.rate, zohoItemId: l.item_id })),
      },
    },
    { upsert: true, new: true }
  );
  await Deal.updateOne(
    { hubspotDealId: deal.hubspotDealId },
    { $set: { zohoSalesOrderId: so.zohoSalesOrderId, zohoSalesOrderNumber: so.salesOrderNumber } }
  );
  return so;
}

/** Create the sales order once per deal (checked in MongoDB, then in Zoho by reference). */
async function ensureSalesOrder(deal, customer, lines) {
  const existing = await SalesOrder.findOne({ hubspotDealId: deal.hubspotDealId });
  if (existing) return existing;

  const reference = salesOrderReference(deal.hubspotDealId);

  const [found] = await zoho.findSalesOrdersByReference(reference);
  if (found) {
    log.info(`Adopting existing Zoho sales order ${found.salesorder_number} for deal ${deal.hubspotDealId}`);
    return save(deal, customer, found, lines);
  }

  const created = await zoho.createSalesOrder({
    customer_id: customer.zohoContactId,
    reference_number: reference,
    date: isoDate(deal.closeDate || new Date()),
    line_items: lines,
    notes: `Created automatically from HubSpot deal "${deal.name}" (${deal.hubspotDealId})`,
  });

  if (env.zoho.markSent) {
    try {
      await zoho.markSalesOrderOpen(created.salesorder_id);
      created.status = 'open';
    } catch (err) {
      log.warn(`Could not mark sales order ${created.salesorder_number} as open: ${err.message}`);
    }
  }
  return save(deal, customer, created, lines);
}

module.exports = { ensureSalesOrder };
