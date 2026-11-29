const Invoice = require('../models/Invoice');
const Payment = require('../models/Payment');
const zoho = require('./zohoService');
const hubspot = require('./hubspotService');
const log = require('../utils/logger');

/**
 * Finance records payments in Zoho Books. We read each open invoice back from Zoho
 * (balance, status, payments applied) and mirror it locally.
 * Returns the deals whose money picture changed, so they can be pushed to HubSpot.
 */
async function pollOpenInvoices() {
  const open = await Invoice.find({ zohoInvoiceId: { $ne: null }, status: { $nin: ['paid', 'void'] } });
  const dealIds = new Set();
  let newPayments = 0;
  let errors = 0;

  for (const inv of open) {
    try {
      await log.runWithContext({ dealId: inv.hubspotDealId }, async () => {
        const z = await zoho.getInvoice(inv.zohoInvoiceId);
        const before = `${inv.amount}|${inv.balance}|${inv.status}`;

        inv.amount = Number(z.total) || inv.amount;
        inv.balance = Number(z.balance);
        if (['draft', 'sent', 'overdue', 'partially_paid', 'paid', 'void'].includes(z.status)) inv.status = z.status;
        if (z.due_date) inv.dueDate = new Date(z.due_date);
        if (z.invoice_number) inv.invoiceNumber = z.invoice_number;

        let added = 0;
        for (const p of z.payments || []) {
          const paymentId = String(p.payment_id || p.invoice_payment_id || '');
          if (!paymentId) continue;
          if (await Payment.exists({ zohoPaymentId: paymentId, zohoInvoiceId: inv.zohoInvoiceId })) continue;

          const payment = await Payment.create({
            hubspotDealId: inv.hubspotDealId,
            zohoPaymentId: paymentId,
            zohoInvoiceId: inv.zohoInvoiceId,
            invoiceNumber: inv.invoiceNumber,
            amount: Number(p.amount) || 0,
            paymentDate: p.date ? new Date(p.date) : new Date(),
            mode: p.payment_mode,
            reference: p.reference_number,
          });
          added += 1;
          newPayments += 1;

          // Timeline note in HubSpot - helpful, but never fatal
          try {
            await hubspot.createDealNote(
              inv.hubspotDealId,
              `Payment received in Zoho Books: ${payment.amount} against invoice ${inv.invoiceNumber} (${payment.mode || 'payment'}${payment.reference ? `, ref ${payment.reference}` : ''}).`
            );
            payment.hubspotNoteCreated = true;
            await payment.save();
          } catch (err) {
            log.warn(`HubSpot note for payment ${paymentId} failed: ${err.message}`);
          }
        }

        await inv.save();
        if (added || before !== `${inv.amount}|${inv.balance}|${inv.status}`) dealIds.add(inv.hubspotDealId);
      });
    } catch (err) {
      errors += 1;
      log.error(`Payment poll failed for invoice ${inv.invoiceNumber || inv._id}: ${err.message}`);
    }
  }
  return { checked: open.length, newPayments, errors, dealIds: [...dealIds] };
}

module.exports = { pollOpenInvoices };
