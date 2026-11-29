const Customer = require('../models/Customer');
const zoho = require('./zohoService');
const log = require('../utils/logger');
const { AppError, ValidationError, ReviewRequiredError } = require('../utils/errors');

const LEGAL_SUFFIX = /\b(inc|llc|ltd|limited|pvt|private|corp|corporation|co|gmbh|plc)\b/g;
const normalize = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(LEGAL_SUFFIX, '')
    .replace(/[^a-z0-9]/g, '');

/** Build a neutral customer profile from the HubSpot deal bundle. */
function buildProfile(bundle) {
  const company = bundle.companies[0];
  const contact = bundle.contacts[0];
  const cp = contact?.properties || {};
  const co = company?.properties || {};

  if (!company && !contact) {
    throw new ValidationError('Deal has no associated company or contact in HubSpot - cannot create a customer');
  }

  const contactName = [cp.firstname, cp.lastname].filter(Boolean).join(' ');
  const name = (co.name || cp.company || contactName || '').trim();
  if (!name) throw new ValidationError('Associated company/contact has no name in HubSpot');

  const src = company ? co : cp;
  return {
    customerKey: company ? `company:${company.id}` : `contact:${contact.id}`,
    isCompany: Boolean(company),
    hubspotCompanyId: company?.id,
    hubspotContactId: contact?.id,
    name,
    firstName: cp.firstname,
    lastName: cp.lastname,
    email: (cp.email || '').trim().toLowerCase() || undefined,
    phone: co.phone || cp.phone,
    address: { address: src.address, city: src.city, state: src.state, zip: src.zip, country: src.country },
  };
}

const deriveKey = (bundle) => buildProfile(bundle).customerKey;

const toCandidate = (c) => ({ zohoContactId: c.contact_id, name: c.contact_name, email: c.email });

async function findMatches(profile) {
  const byId = new Map();
  let matchedBy = null;

  if (profile.email) {
    for (const c of await zoho.findContactsByEmail(profile.email)) byId.set(c.contact_id, c);
    if (byId.size) matchedBy = 'email';
  }
  if (!byId.size) {
    for (const c of await zoho.findContactsByName(profile.name)) byId.set(c.contact_id, c);
    if (byId.size) matchedBy = 'name';
  }
  return { matches: [...byId.values()], matchedBy };
}

async function createInZoho(customer) {
  const persons = [];
  if (customer.email || customer.firstName || customer.lastName) {
    persons.push({
      first_name: customer.firstName || undefined,
      last_name: customer.lastName || undefined,
      email: customer.email || undefined,
      phone: customer.phone || undefined,
      is_primary_contact: true,
    });
  }
  const a = customer.address || {};
  const payload = {
    contact_name: customer.name,
    company_name: customer.isCompany ? customer.name : undefined,
    contact_type: 'customer',
    customer_sub_type: customer.isCompany ? 'business' : 'individual',
    contact_persons: persons,
    billing_address: { address: a.address, city: a.city, state: a.state, zip: a.zip, country: a.country },
  };

  try {
    return await zoho.createContact(payload);
  } catch (err) {
    // Race / earlier crash: the contact already exists - adopt it instead of failing.
    if (/already exists/i.test(err.message)) {
      const existing = await zoho.findContactsByName(customer.name);
      if (existing.length === 1) return existing[0];
    }
    throw err;
  }
}

async function link(customer, zohoContact, matchedBy, status) {
  customer.zohoContactId = zohoContact.contact_id;
  customer.zohoContactName = zohoContact.contact_name;
  customer.matchStatus = status;
  customer.matchedBy = matchedBy;
  customer.candidates = [];
  customer.reviewReason = undefined;
  await customer.save();
  return customer;
}

/**
 * Find or create the Zoho customer for a deal.
 *  - already linked                       -> reuse
 *  - exactly one clean match in Zoho      -> link it
 *  - several matches / name disagrees     -> park for human review (ReviewRequiredError)
 *  - nothing found                        -> create in Zoho
 */
async function resolveCustomer(bundle) {
  const profile = buildProfile(bundle);

  let customer = await Customer.findOne({ customerKey: profile.customerKey });
  if (!customer) {
    try {
      customer = await Customer.create(profile);
    } catch (e) {
      if (e.code !== 11000) throw e;
      customer = await Customer.findOne({ customerKey: profile.customerKey });
    }
  } else if (!customer.zohoContactId) {
    // keep HubSpot-side details fresh while unresolved
    customer.set(profile);
    await customer.save();
  }

  if (customer.zohoContactId) return customer;

  if (customer.matchStatus === 'review') {
    throw new ReviewRequiredError(customer.reviewReason || 'Customer needs manual review', { customerKey: customer.customerKey });
  }

  const { matches, matchedBy } = await findMatches(profile);

  if (matches.length === 1) {
    const m = matches[0];
    const sameName = normalize(m.contact_name) === normalize(profile.name);
    if (matchedBy === 'name' || sameName) {
      log.info(`Customer ${profile.name} matched in Zoho by ${matchedBy}`);
      return link(customer, m, matchedBy, 'matched');
    }
    customer.reviewReason = `Email ${profile.email} matches Zoho contact "${m.contact_name}", but the name differs from "${profile.name}"`;
  } else if (matches.length > 1) {
    customer.reviewReason = `${matches.length} Zoho contacts match this customer (${matchedBy})`;
  }

  if (matches.length) {
    customer.matchStatus = 'review';
    customer.candidates = matches.slice(0, 10).map(toCandidate);
    await customer.save();
    throw new ReviewRequiredError(customer.reviewReason, { customerKey: customer.customerKey });
  }

  const created = await createInZoho(customer);
  log.info(`Customer ${profile.name} created in Zoho (${created.contact_id})`);
  return link(customer, created, 'created', 'created');
}

/** Human decision from the Customers screen. */
async function resolveManually(customerId, { action, zohoContactId }) {
  const customer = await Customer.findById(customerId);
  if (!customer) throw new AppError('Customer not found', { status: 404, retryable: false });
  if (customer.zohoContactId) throw new AppError('Customer is already linked to Zoho', { status: 409, retryable: false });

  if (action === 'link') {
    if (!zohoContactId) throw new ValidationError('zohoContactId is required to link');
    const contact = await zoho.getContact(zohoContactId);
    await link(customer, contact, 'manual', 'resolved');
  } else if (action === 'create') {
    const created = await createInZoho(customer);
    await link(customer, created, 'manual', 'resolved');
  } else {
    throw new ValidationError('action must be "link" or "create"');
  }
  return customer;
}

module.exports = { resolveCustomer, resolveManually, deriveKey };
