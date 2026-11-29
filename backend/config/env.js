require('dotenv').config();

const bool = (v, d) => (v === undefined || v === '' ? d : String(v).toLowerCase() === 'true');

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGO_URI,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  admin: {
    name: process.env.ADMIN_NAME || 'Admin',
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
  },
  hubspot: {
    baseUrl: 'https://api.hubapi.com',
    accessToken: process.env.HUBSPOT_ACCESS_TOKEN,
    clientSecret: process.env.HUBSPOT_CLIENT_SECRET,
    wonStage: process.env.HUBSPOT_WON_STAGE || 'auto',
    syncFrom: process.env.HUBSPOT_SYNC_FROM || '',
  },
  zoho: {
    clientId: process.env.ZOHO_CLIENT_ID,
    clientSecret: process.env.ZOHO_CLIENT_SECRET,
    refreshToken: process.env.ZOHO_REFRESH_TOKEN,
    orgId: process.env.ZOHO_ORG_ID,
    accountsUrl: (process.env.ZOHO_ACCOUNTS_URL || 'https://accounts.zoho.com').replace(/\/$/, ''),
    apiUrl: (process.env.ZOHO_API_URL || 'https://www.zohoapis.com/books/v3').replace(/\/$/, ''),
    markSent: bool(process.env.ZOHO_MARK_SENT, true),
  },
  webhook: {
    secret: process.env.WEBHOOK_SHARED_SECRET,
    publicUrl: (process.env.WEBHOOK_PUBLIC_URL || '').replace(/\/$/, ''),
  },
  sync: {
    currency: process.env.DEFAULT_CURRENCY || 'USD',
    defaultMilestones: process.env.DEFAULT_MILESTONES || 'Advance:30:0,Delivery:40:30,Final:30:60',
    maxAttempts: Number(process.env.MAX_SYNC_ATTEMPTS) || 5,
    jobsEnabled: bool(process.env.JOBS_ENABLED, true),
    retryCron: process.env.RETRY_CRON || '*/5 * * * *',
    pollCron: process.env.HUBSPOT_POLL_CRON || '*/10 * * * *',
    reconcileCron: process.env.RECONCILE_CRON || '*/15 * * * *',
  },
};

const missing = ['mongoUri', 'jwtSecret'].filter((k) => !env[k]);
if (missing.length) {
  console.error(`Missing required environment variables for: ${missing.join(', ')}. Check backend/.env`);
  process.exit(1);
}

module.exports = env;
