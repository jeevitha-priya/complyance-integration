const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const User = require('../models/User');
const { AppError } = require('../utils/errors');

/** Protects dashboard API routes: Authorization: Bearer <jwt> */
async function protect(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) throw new AppError('Not authenticated', { status: 401, retryable: false });

    const payload = jwt.verify(token, env.jwtSecret);
    const user = await User.findById(payload.id);
    if (!user) throw new AppError('User no longer exists', { status: 401, retryable: false });
    req.user = user;
    next();
  } catch (err) {
    next(err instanceof AppError ? err : new AppError('Invalid or expired token', { status: 401, retryable: false }));
  }
}

const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user?.role) ? next() : next(new AppError('Forbidden', { status: 403, retryable: false }));

const safeEqual = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

/**
 * Webhook authentication - accepts EITHER
 *  - a valid HubSpot v3 signature (app webhooks), OR
 *  - the shared secret in the x-webhook-secret header (workflow "send a webhook" action).
 * If neither is configured the endpoint is only open in development.
 */
function verifyWebhook(req, res, next) {
  const { secret, publicUrl } = env.webhook;
  const clientSecret = env.hubspot.clientSecret;

  if (secret && req.headers['x-webhook-secret'] && safeEqual(req.headers['x-webhook-secret'], secret)) return next();

  const signature = req.headers['x-hubspot-signature-v3'];
  const timestamp = req.headers['x-hubspot-request-timestamp'];
  if (clientSecret && signature && timestamp && publicUrl) {
    const fresh = Math.abs(Date.now() - Number(timestamp)) < 5 * 60 * 1000;
    const source = `${req.method}${publicUrl}${req.originalUrl}${req.rawBody || ''}${timestamp}`;
    const expected = crypto.createHmac('sha256', clientSecret).update(source).digest('base64');
    if (fresh && safeEqual(signature, expected)) return next();
  }

  if (!secret && !clientSecret && env.nodeEnv !== 'production') return next();
  return next(new AppError('Invalid webhook signature', { status: 401, retryable: false }));
}

module.exports = { protect, requireRole, verifyWebhook };
