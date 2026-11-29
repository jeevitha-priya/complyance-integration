const mongoose = require('mongoose');

const lineSchema = new mongoose.Schema(
  { name: String, description: String, quantity: Number, rate: Number, zohoItemId: String },
  { _id: false }
);

const salesOrderSchema = new mongoose.Schema(
  {
    hubspotDealId: { type: String, required: true, unique: true },
    zohoSalesOrderId: { type: String, required: true },
    salesOrderNumber: String,
    referenceNumber: String,
    zohoCustomerId: String,
    total: { type: Number, default: 0 },
    status: String,
    lines: [lineSchema],
  },
  { timestamps: true }
);

module.exports = mongoose.model('SalesOrder', salesOrderSchema);
