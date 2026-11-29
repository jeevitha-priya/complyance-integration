const mongoose = require('mongoose');

const productMappingSchema = new mongoose.Schema(
  {
    hubspotProductId: { type: String, required: true, unique: true },
    hubspotName: String,
    zohoItemId: { type: String, required: true },
    zohoItemName: String,
    createdBy: { type: String, enum: ['matched', 'created', 'manual'], default: 'matched' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('ProductMapping', productMappingSchema);
