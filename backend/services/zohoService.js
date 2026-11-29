const axios = require('axios');
const env = require('../config/env');
const { attachLogging } = require('../utils/logger');
const { AppError, fromAxios } = require('../utils/errors');

const client = axios.create({ baseURL: env.zoho.apiUrl, timeout: 30000 });
attachLogging(client, 'zoho');

// ---------- OAuth: access tokens are minted from the long-lived refresh token ----------
let accessToken = null;
let expiresAt = 0;
let refreshing = null;

async function getAccessToken(force = false) {
  const { clientId, clientSecret, refreshToken, orgId } = env.zoho;
  if (!clientId || !clientSecret || !refreshToken || !orgId) {
    throw new AppError('Zoho Books credentials are not configured', { retryable: false, code: 'NOT_CONFIGURED' });
  }
  if (!force && accessToken && Date.now() < expiresAt - 60_000) return accessToken;
  if (refreshing) return refreshing;

  refreshing = (async () => {
    try {
      const res = await axios.post(`${env.zoho.accountsUrl}/oauth/v2/token`, null, {
        params: { refresh_token: refreshToken, client_id: clientId, client_secret: clientSecret, grant_type: 'refresh_token' },
        timeout: 20000,
      });
      if (!res.data.access_token) {
        throw new AppError(`Zoho token refresh failed: ${res.data.error || 'no access_token returned'}`, { retryable: false });
      }
      accessToken = res.data.access_token;
      expiresAt = Date.now() + (res.data.expires_in || 3600) * 1000;
      return accessToken;
    } catch (err) {
      throw fromAxios(err, 'Zoho OAuth');
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

async function request(method, path, { params = {}, data } = {}, canRetry = true) {
  try {
    const token = await getAccessToken();
    const res = await client.request({
      method,
      url: path,
      params: { organization_id: env.zoho.orgId, ...params },
      data,
      headers: { Authorization: `Zoho-oauthtoken ${token}` },
    });
    // Zoho signals business errors with code != 0 in the body
    if (res.data && res.data.code !== undefined && res.data.code !== 0) {
      throw new AppError(`Zoho Books: ${res.data.message} (code ${res.data.code})`, { retryable: false, code: 'ZOHO_REJECTED' });
    }
    return res.data;
  } catch (err) {
    if (err.response?.status === 401 && canRetry) {
      await getAccessToken(true);
      return request(method, path, { params, data }, false);
    }
    throw fromAxios(err, 'Zoho Books');
  }
}

// ---------- Contacts ----------
const searchContacts = async (params) => (await request('get', '/contacts', { params })).contacts || [];
const findContactsByEmail = (email) => searchContacts({ email });
const findContactsByName = (name) => searchContacts({ contact_name: name });
const createContact = async (payload) => (await request('post', '/contacts', { data: payload })).contact;
const getContact = async (id) => (await request('get', `/contacts/${id}`)).contact;

// ---------- Items ----------
const findItemsByName = async (name) => (await request('get', '/items', { params: { name } })).items || [];
const createItem = async (payload) => (await request('post', '/items', { data: payload })).item;

// ---------- Sales orders ----------
const findSalesOrdersByReference = async (reference) =>
  (await request('get', '/salesorders', { params: { reference_number: reference } })).salesorders || [];
const createSalesOrder = async (payload) => (await request('post', '/salesorders', { data: payload })).salesorder;
const markSalesOrderOpen = (id) => request('post', `/salesorders/${id}/status/open`);

// ---------- Invoices ----------
const findInvoicesByReference = async (reference) =>
  (await request('get', '/invoices', { params: { reference_number: reference } })).invoices || [];
const createInvoice = async (payload) => (await request('post', '/invoices', { data: payload })).invoice;
const markInvoiceSent = (id) => request('post', `/invoices/${id}/status/sent`);
/** Invoice detail includes balance, status and the list of payments applied to it. */
const getInvoice = async (id) => (await request('get', `/invoices/${id}`)).invoice;

async function checkConnection() {
  try {
    const data = await request('get', '/organizations');
    const org = (data.organizations || []).find((o) => String(o.organization_id) === String(env.zoho.orgId));
    if (!org) {
      return { connected: false, error: `Organization ${env.zoho.orgId} not found for this Zoho account` };
    }
    return { connected: true, organization: org.name, currency: org.currency_code };
  } catch (err) {
    return { connected: false, error: err.message };
  }
}

module.exports = {
  findContactsByEmail,
  findContactsByName,
  createContact,
  getContact,
  findItemsByName,
  createItem,
  findSalesOrdersByReference,
  createSalesOrder,
  markSalesOrderOpen,
  findInvoicesByReference,
  createInvoice,
  markInvoiceSent,
  getInvoice,
  checkConnection,
};
