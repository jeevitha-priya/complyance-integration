const dns = require("dns");

dns.setServers(["8.8.8.8", "1.1.1.1"]);
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const env = require('./config/env');
const connectDB = require('./config/database');
const { notFound, errorHandler } = require('./middleware/errorMiddleware');
const { seedAdmin } = require('./controllers/authController');
const retryJob = require('./jobs/retryJob');
const reconciliationJob = require('./jobs/reconciliationJob');

const app = express();

app.use(helmet());
app.use(cors({ origin: env.clientUrl.split(','), credentials: true }));
// keep the raw body - needed to verify HubSpot webhook signatures
app.use(express.json({ limit: '1mb', verify: (req, res, buf) => { req.rawBody = buf.toString('utf8'); } }));

app.get('/api/health', (req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));

app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/deals', require('./routes/dealRoutes'));
app.use('/api/customers', require('./routes/customerRoutes'));
app.use('/api/invoices', require('./routes/invoiceRoutes'));
app.use('/api/payments', require('./routes/paymentRoutes'));
app.use('/api/sync', require('./routes/syncRoutes'));
app.use('/api/webhooks', require('./routes/webhookRoutes'));

app.use(notFound);
app.use(errorHandler);

async function main() {
  await connectDB();
  await seedAdmin();
  app.listen(env.port, () => console.log(`API listening on http://localhost:${env.port}`));

  if (env.sync.jobsEnabled) {
    retryJob.start();
    reconciliationJob.start();
  } else {
    console.log('Background jobs are disabled (JOBS_ENABLED=false)');
  }
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

process.on('unhandledRejection', (err) => console.error('Unhandled rejection:', err));
