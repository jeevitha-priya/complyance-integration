const mongoose = require('mongoose');

const invoiceSchema = new mongoose.Schema(
  {
    hubspotDealId: { type: String, required: true, index: true },
    milestone: { type: Number, required: true },
    milestoneName: String,
    percent: Number,

    zohoInvoiceId: String,
    invoiceNumber: String,
    referenceNumber: String,

    amount: { type: Number, default: 0 },
    balance: { type: Number, default: 0 },
    currency: String,
    invoiceDate: Date,
    dueDate: Date,
    status: {
      type: String,
      enum: ['draft', 'sent', 'overdue', 'partially_paid', 'paid', 'void'],
      default: 'draft',
      index: true,
    },
  },
  { timestamps: true }
);

// One invoice per milestone per deal - this is what makes invoice creation idempotent.
invoiceSchema.index({ hubspotDealId: 1, milestone: 1 }, { unique: true });

module.exports = mongoose.model('Invoice', invoiceSchema);
