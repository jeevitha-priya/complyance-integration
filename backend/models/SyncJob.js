const mongoose = require('mongoose');

const syncJobSchema = new mongoose.Schema(
  {
    hubspotDealId: { type: String, required: true, index: true },
    dealName: String,
    trigger: { type: String, enum: ['webhook', 'poll', 'manual', 'retry'], default: 'manual' },
    status: {
      type: String,
      // failed   = will be retried automatically
      // dead     = gave up (non-retryable error or max attempts) - needs a manual retry
      // blocked  = waiting for a human decision (customer review)
      // resolved = a later run for the same deal succeeded
      enum: ['queued', 'running', 'success', 'failed', 'dead', 'blocked', 'resolved'],
      default: 'queued',
      index: true,
    },
    attempts: { type: Number, default: 0 },
    maxAttempts: { type: Number, default: 5 },
    nextRetryAt: Date,
    failedStep: String,
    lastError: String,
    startedAt: Date,
    finishedAt: Date,
  },
  { timestamps: true }
);

module.exports = mongoose.model('SyncJob', syncJobSchema);
