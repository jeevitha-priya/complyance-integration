const cron = require('node-cron');
const env = require('../config/env');
const syncService = require('../services/syncService');
const log = require('../utils/logger');

/** Wraps a task so a slow run can never overlap with the next tick. */
function guarded(name, fn) {
  let running = false;
  return async () => {
    if (running) return;
    running = true;
    try {
      const result = await fn();
      if (result && (result.retried || result.synced)) log.info(`[${name}]`, JSON.stringify(result));
    } catch (err) {
      log.error(`[${name}] failed:`, err.message);
    } finally {
      running = false;
    }
  };
}

function start() {
  // 1. retry failed deal syncs whose back-off has elapsed
  cron.schedule(env.sync.retryCron, guarded('retry-failed', () => syncService.retryFailedJobs()));
  // 2. safety net for missed webhooks: pull closed-won deals we have not seen
  cron.schedule(env.sync.pollCron, guarded('poll-hubspot', () => syncService.pullClosedWonDeals()));
  log.info(`Jobs scheduled: retry "${env.sync.retryCron}", HubSpot poll "${env.sync.pollCron}"`);
}

module.exports = { start };
