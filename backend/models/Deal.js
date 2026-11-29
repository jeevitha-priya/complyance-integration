const mongoose = require('mongoose');

const dealSchema = new mongoose.Schema(
  {
    hubspotDealId: { type: String, required: true, unique: true },
    name: { type: String, default: '' },
    amount: { type: Number, default: 0 },
    currency: { type: String, default: 'USD' },
    stage: { type: String, default: '' },
    closeDate: Date,
    milestonePlan: { type: String, default: '' },

    customerKey: { type: String, index: true },
    customerName: { type: String, default: '' },

    syncStatus: {
      type: String,
      enum: ['pending', 'processing', 'synced', 'failed', 'needs_review', 'skipped'],
      default: 'pending',
      index: true,
    },
    zohoSalesOrderId: String,
    zohoSalesOrderNumber: String,

    totalInvoiced: { type: Number, default: 0 },
    totalCollected: { type: Number, default: 0 },
    outstanding: { type: Number, default: 0 },
    paymentStatus: { type: String, enum: ['n/a', 'unpaid', 'partial', 'paid'], default: 'n/a' },

    lastError: String,
    failedStep: String,
    lastSyncedAt: Date,
    reconciliationNote: { type: String, default: '' },

    lockedUntil: { type: Date, default: null },
    lastWritebackHash: String,
  },
  { timestamps: true }
);

module.exports = mongoose.model('Deal', dealSchema);
