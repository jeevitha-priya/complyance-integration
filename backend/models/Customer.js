const mongoose = require('mongoose');

const candidateSchema = new mongoose.Schema(
  { zohoContactId: String, name: String, email: String },
  { _id: false }
);

const customerSchema = new mongoose.Schema(
  {
    // "company:<hubspotCompanyId>" when the deal has a company, otherwise "contact:<hubspotContactId>"
    customerKey: { type: String, required: true, unique: true },
    isCompany: { type: Boolean, default: false },
    hubspotCompanyId: String,
    hubspotContactId: String,

    name: { type: String, required: true },
    firstName: String,
    lastName: String,
    email: String,
    phone: String,
    address: { address: String, city: String, state: String, zip: String, country: String },

    zohoContactId: String,
    zohoContactName: String,

    matchStatus: {
      type: String,
      enum: ['pending', 'matched', 'created', 'review', 'resolved'],
      default: 'pending',
      index: true,
    },
    matchedBy: { type: String, enum: ['email', 'name', 'created', 'manual', null], default: null },
    candidates: [candidateSchema],
    reviewReason: String,
  },
  { timestamps: true }
);

module.exports = mongoose.model('Customer', customerSchema);
