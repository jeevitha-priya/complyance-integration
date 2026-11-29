const cron = require('node-cron');
const env = require('../config/env');
const reconciliationService = require('../services/reconciliationService');
const log = require('../utils/logger');

let running = false;

async function run() {
  if (running) return;
  running = true;
  try {
    const result = await reconciliationService.runFull();
    if (result.newPayments || result.errors) log.info('[reconcile]', JSON.stringify(result));
  } catch (err) {
    log.error('[reconcile] failed:', err.message);
  } finally {
    running = false;
  }
}

/** Reads payments recorded by Finance in Zoho Books and mirrors them to HubSpot. */
function start() {
  cron.schedule(env.sync.reconcileCron, run);
  log.info(`Reconciliation scheduled: "${env.sync.reconcileCron}"`);
}

module.exports = { start, run };
