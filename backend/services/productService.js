const ProductMapping = require('../models/ProductMapping');
const zoho = require('./zohoService');
const log = require('../utils/logger');
const { round2, sum } = require('../utils/money');

async function resolveZohoItem(hsProductId, hsLine) {
  const existing = await ProductMapping.findOne({ hubspotProductId: hsProductId });
  if (existing) return existing.zohoItemId;

  const name = hsLine.properties.name;
  let item = (await zoho.findItemsByName(name))[0];
  let createdBy = 'matched';
  if (!item) {
    item = await zoho.createItem({
      name,
      rate: Number(hsLine.properties.price) || 0,
      product_type: 'service',
      description: hsLine.properties.description || undefined,
    });
    createdBy = 'created';
  }
  await ProductMapping.updateOne(
    { hubspotProductId: hsProductId },
    { $set: { hubspotName: name, zohoItemId: item.item_id, zohoItemName: item.name, createdBy } },
    { upsert: true }
  );
  return item.item_id;
}

/**
 * Sales-order lines for a deal.
 * HubSpot line items are mapped to Zoho items (via ProductMapping). If the deal has no line
 * items - or their total doesn't equal the deal amount (discounts, manual edits) - one line
 * carrying the deal amount is used, so the sales order always equals the closed deal value.
 */
async function buildSalesOrderLines(bundle, deal) {
  const amount = round2(deal.amount);
  const fallback = [{ name: deal.name || `HubSpot deal ${deal.hubspotDealId}`, description: `HubSpot deal ${deal.hubspotDealId}`, quantity: 1, rate: amount }];

  const items = bundle.lineItems.filter((li) => Number(li.properties.quantity) > 0);
  if (!items.length) return fallback;

  const lines = [];
  for (const li of items) {
    const p = li.properties;
    const line = {
      name: p.name || 'Item',
      description: p.description || undefined,
      quantity: Number(p.quantity),
      rate: Number(p.price) || 0,
    };
    if (p.hs_product_id) line.item_id = await resolveZohoItem(p.hs_product_id, li);
    lines.push(line);
  }

  const total = sum(lines, (l) => l.quantity * l.rate);
  if (Math.abs(total - amount) > 0.01) {
    log.warn(`Deal ${deal.hubspotDealId}: line items total ${total} != deal amount ${amount}; using a single line`);
    return fallback;
  }
  return lines;
}

module.exports = { buildSalesOrderLines };
