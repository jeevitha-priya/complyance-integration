const axios = require('axios');
const env = require('../config/env');
const { attachLogging } = require('../utils/logger');
const { AppError, fromAxios } = require('../utils/errors');

const client = axios.create({ baseURL: env.hubspot.baseUrl, timeout: 20000 });
attachLogging(client, 'hubspot');

async function call(config) {
  if (!env.hubspot.accessToken) {
    throw new AppError('HubSpot access token is not configured', { retryable: false, code: 'NOT_CONFIGURED' });
  }
  try {
    const res = await client.request({
      ...config,
      headers: { Authorization: `Bearer ${env.hubspot.accessToken}`, ...(config.headers || {}) },
    });
    return res.data;
  } catch (err) {
    throw fromAxios(err, 'HubSpot');
  }
}

const DEAL_PROPS = ['dealname', 'amount', 'dealstage', 'closedate', 'pipeline', 'hubspot_owner_id', 'deal_currency_code', 'milestone_plan'];
const CONTACT_PROPS = ['firstname', 'lastname', 'email', 'phone', 'company', 'address', 'city', 'state', 'zip', 'country'];
const COMPANY_PROPS = ['name', 'domain', 'phone', 'address', 'city', 'state', 'zip', 'country'];
const LINE_ITEM_PROPS = ['name', 'description', 'quantity', 'price', 'amount', 'hs_product_id'];

const getObject = (type, id, properties) =>
  call({ method: 'get', url: `/crm/v3/objects/${type}/${id}`, params: { properties: properties.join(',') } });

/** Deal + its associated contacts, companies and line items, in one object. */
async function getDealBundle(dealId) {
  const deal = await call({
    method: 'get',
    url: `/crm/v3/objects/deals/${dealId}`,
    params: { properties: DEAL_PROPS.join(','), associations: 'contacts,companies,line_items' },
  });
  const assoc = deal.associations || {};
  const ids = (...keys) => {
    const key = keys.find((k) => assoc[k]);
    return key ? assoc[key].results.map((r) => r.id) : [];
  };

  const [contacts, companies, lineItems] = await Promise.all([
    Promise.all(ids('contacts').slice(0, 5).map((id) => getObject('contacts', id, CONTACT_PROPS))),
    Promise.all(ids('companies').slice(0, 3).map((id) => getObject('companies', id, COMPANY_PROPS))),
    Promise.all(ids('line items', 'line_items').slice(0, 100).map((id) => getObject('line_items', id, LINE_ITEM_PROPS))),
  ]);
  return { deal, contacts, companies, lineItems };
}

/** All deal ids currently in the won stage (optionally closed on/after a date). */
async function searchDealIdsByStage(stages, { since, maxPages = 5 } = {}) {
  const filters = [{ propertyName: 'dealstage', operator: 'IN', values: [].concat(stages).map(String) }];
  if (since) filters.push({ propertyName: 'closedate', operator: 'GTE', value: String(new Date(since).getTime()) });

  const ids = [];
  let after;
  for (let page = 0; page < maxPages; page += 1) {
    const data = await call({
      method: 'post',
      url: '/crm/v3/objects/deals/search',
      data: { filterGroups: [{ filters }], properties: ['dealname'], limit: 100, ...(after ? { after } : {}) },
    });
    ids.push(...data.results.map((d) => d.id));
    after = data.paging?.next?.after;
    if (!after) break;
  }
  return ids;
}

const updateDeal = (dealId, properties) =>
  call({ method: 'patch', url: `/crm/v3/objects/deals/${dealId}`, data: { properties } });

/** Adds a note to the deal timeline (association type 214 = note -> deal). */
const createDealNote = (dealId, body) =>
  call({
    method: 'post',
    url: '/crm/v3/objects/notes',
    data: {
      properties: { hs_timestamp: new Date().toISOString(), hs_note_body: body },
      associations: [{ to: { id: String(dealId) }, types: [{ associationCategory: 'HUBSPOT_DEFINED', associationTypeId: 214 }] }],
    },
  });

const CUSTOM_PROPERTIES = [
  { name: 'zoho_sync_status', label: 'Zoho Sync Status', type: 'string', fieldType: 'text' },
  { name: 'zoho_sales_order_number', label: 'Zoho Sales Order Number', type: 'string', fieldType: 'text' },
  { name: 'zoho_total_invoiced', label: 'Zoho Total Invoiced', type: 'number', fieldType: 'number' },
  { name: 'zoho_total_collected', label: 'Zoho Total Collected', type: 'number', fieldType: 'number' },
  { name: 'zoho_outstanding_amount', label: 'Zoho Outstanding Amount', type: 'number', fieldType: 'number' },
  { name: 'zoho_payment_status', label: 'Zoho Payment Status', type: 'string', fieldType: 'text' },
  { name: 'milestone_plan', label: 'Milestone Plan', type: 'string', fieldType: 'text' },
];

/** Creates the custom deal properties the integration writes to. Safe to run repeatedly. */
async function ensureDealProperties() {
  const result = [];
  for (const prop of CUSTOM_PROPERTIES) {
    try {
      await call({ method: 'post', url: '/crm/v3/properties/deals', data: { ...prop, groupName: 'dealinformation' } });
      result.push({ name: prop.name, result: 'created' });
    } catch (err) {
      if (err.details?.status === 409) result.push({ name: prop.name, result: 'exists' });
      else throw err;
    }
  }
  return result;
}

async function checkConnection() {
  try {
    await call({ method: 'get', url: '/crm/v3/objects/deals', params: { limit: 1 } });
    return { connected: true };
  } catch (err) {
    return { connected: false, error: err.message };
  }
}

let stageCache = { at: 0, stages: [] };

async function getWonStages({ force = false } = {}) {
  const cfg = String(env.hubspot.wonStage || 'auto').trim();
  if (cfg.toLowerCase() !== 'auto') {
    return cfg.split(',').map((s) => s.trim()).filter(Boolean).map((id) => ({ id, label: id, pipeline: 'set in .env' }));
  }
  if (!force && stageCache.stages.length && Date.now() - stageCache.at < 10 * 60 * 1000) return stageCache.stages;

  const data = await call({ method: 'get', url: '/crm/v3/pipelines/deals' });
  const stages = [];
  for (const pipeline of data.results || []) {
    for (const stage of pipeline.stages || []) {
      const m = stage.metadata || {};
      if (String(m.isClosed) === 'true' && Number(m.probability) >= 1) {
        stages.push({ id: String(stage.id), label: stage.label, pipeline: pipeline.label });
      }
    }
  }
  if (!stages.length) {
    throw new AppError('No closed-won stage found in your HubSpot deal pipelines. Set HUBSPOT_WON_STAGE in backend/.env to the stage id.', {
      retryable: false,
      code: 'NO_WON_STAGE',
    });
  }
  stageCache = { at: Date.now(), stages };
  return stages;
}

const getWonStageIds = async () => (await getWonStages()).map((s) => s.id);
const isWonStage = async (stageId) => (await getWonStageIds()).includes(String(stageId));

module.exports = {
  getDealBundle,
  searchDealIdsByStage,
  updateDeal,
  createDealNote,
  ensureDealProperties,
  checkConnection,
  getWonStages,
  getWonStageIds,
  isWonStage,
};