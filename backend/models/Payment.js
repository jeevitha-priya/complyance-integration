const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema(
  {
    hubspotDealId: { type: String, required: true, index: true },
    zohoPaymentId: { type: String, required: true },
    zohoInvoiceId: { type: String, required: true },
    invoiceNumber: String,
    amount: { type: Number, required: true },
    paymentDate: Date,
    mode: String,
    reference: String,
    hubspotNoteCreated: { type: Boolean, default: false },
  },
  { timestamps: true }
);

paymentSchema.index({ zohoPaymentId: 1, zohoInvoiceId: 1 }, { unique: true });

module.exports = mongoose.model('Payment', paymentSchema);
