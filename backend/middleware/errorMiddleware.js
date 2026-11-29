const log = require('../utils/logger');
const { AppError } = require('../utils/errors');

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const notFound = (req, res) => res.status(404).json({ message: `Route not found: ${req.method} ${req.originalUrl}` });

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  let status = err.status || 500;
  let message = err.message || 'Internal server error';

  if (err.name === 'ValidationError' && err.errors) status = 400; // mongoose
  if (err.name === 'CastError') {
    status = 400;
    message = 'Invalid id';
  }
  if (!(err instanceof AppError) && status >= 500) log.error(err.stack || err.message);

  res.status(status).json({ message, code: err.code });
};

module.exports = { asyncHandler, notFound, errorHandler };
