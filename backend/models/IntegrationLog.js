const mongoose = require('mongoose');

const integrationLogSchema = new mongoose.Schema({
  service: { type: String, enum: ['hubspot', 'zoho'], required: true, index: true },
  method: String,
  url: String,
  status: Number,
  durationMs: Number,
  success: { type: Boolean, default: true, index: true },
  hubspotDealId: { type: String, index: true },
  jobId: String,
  request: String,
  response: String,
  error: String,
  // Logs are kept for 30 days
  createdAt: { type: Date, default: Date.now, index: { expireAfterSeconds: 60 * 60 * 24 * 30 } },
});

module.exports = mongoose.model('IntegrationLog', integrationLogSchema);
