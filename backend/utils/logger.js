const { AsyncLocalStorage } = require('async_hooks');
const IntegrationLog = require('../models/IntegrationLog');

/**
 * Request context (deal id / job id) travels through async calls, so every HubSpot / Zoho
 * call made while syncing a deal is automatically linked to that deal in the integration log.
 */
const als = new AsyncLocalStorage();
const runWithContext = (ctx, fn) => als.run({ ...(als.getStore() || {}), ...ctx }, fn);
const getContext = () => als.getStore() || {};

const SENSITIVE = /token|secret|password|authorization/i;

function redact(v, depth = 0) {
  if (v === null || v === undefined || depth > 6) return v;
  if (Array.isArray(v)) return v.map((x) => redact(x, depth + 1));
  if (typeof v === 'object') {
    const out = {};
    for (const [k, val] of Object.entries(v)) out[k] = SENSITIVE.test(k) ? '[redacted]' : redact(val, depth + 1);
    return out;
  }
  return v;
}

function toText(v, max = 6000) {
  if (v === undefined || v === null || v === '') return undefined;
  let value = v;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      /* keep the string */
    }
  }
  let s;
  try {
    s = typeof value === 'string' ? value : JSON.stringify(redact(value));
  } catch {
    s = String(value);
  }
  return s.length > max ? `${s.slice(0, max)}…[truncated]` : s;
}

const stamp = () => new Date().toISOString();
const info = (...a) => console.log(stamp(), 'INFO ', ...a);
const warn = (...a) => console.warn(stamp(), 'WARN ', ...a);
const error = (...a) => console.error(stamp(), 'ERROR', ...a);

async function logApi(entry) {
  try {
    const ctx = getContext();
    await IntegrationLog.create({
      ...entry,
      hubspotDealId: entry.hubspotDealId || ctx.dealId,
      jobId: entry.jobId || ctx.jobId,
    });
  } catch (e) {
    error('Failed to write integration log:', e.message);
  }
}

/** Adds request/response logging (to MongoDB) to an axios instance. */
function attachLogging(instance, service) {
  instance.interceptors.request.use((cfg) => {
    cfg.metadata = { start: Date.now() };
    return cfg;
  });

  const build = (cfg) => {
    const params = { ...(cfg.params || {}) };
    delete params.organization_id;
    const qs = new URLSearchParams(params).toString();
    return `${cfg.baseURL || ''}${cfg.url || ''}${qs ? `?${qs}` : ''}`;
  };

  instance.interceptors.response.use(
    (res) => {
      logApi({
        service,
        method: String(res.config.method || '').toUpperCase(),
        url: build(res.config),
        status: res.status,
        durationMs: Date.now() - (res.config.metadata?.start || Date.now()),
        success: true,
        request: toText(res.config.data),
        response: toText(res.data),
      });
      return res;
    },
    (err) => {
      const cfg = err.config || {};
      logApi({
        service,
        method: String(cfg.method || '').toUpperCase(),
        url: build(cfg),
        status: err.response?.status,
        durationMs: Date.now() - (cfg.metadata?.start || Date.now()),
        success: false,
        request: toText(cfg.data),
        response: toText(err.response?.data),
        error: err.message,
      });
      return Promise.reject(err);
    }
  );
}

module.exports = { info, warn, error, logApi, attachLogging, runWithContext, getContext };
