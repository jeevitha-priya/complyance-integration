/**
 * retryable = true  -> the retry job will try again automatically (network, 429, 5xx, token refresh)
 * retryable = false -> needs a human (validation problem, customer review, 4xx from upstream)
 */
class AppError extends Error {
  constructor(message, { status = 500, retryable = true, code = 'ERROR', details } = {}) {
    super(message);
    this.name = this.constructor.name;
    this.status = status;
    this.retryable = retryable;
    this.code = code;
    this.details = details;
  }
}

class ValidationError extends AppError {
  constructor(message, details) {
    super(message, { status: 422, retryable: false, code: 'VALIDATION', details });
  }
}

class ReviewRequiredError extends AppError {
  constructor(message, details) {
    super(message, { status: 409, retryable: false, code: 'REVIEW_REQUIRED', details });
  }
}

/** Convert an axios error into an AppError with a readable message. */
function fromAxios(err, service) {
  if (err instanceof AppError) return err;
  const status = err.response?.status;
  const data = err.response?.data;
  const detail =
    (data && (data.message || data.error_description || (typeof data.error === 'string' && data.error))) ||
    err.message;
  const retryable = !status || [401, 408, 429].includes(status) || status >= 500;
  return new AppError(`${service}: ${detail}${status ? ` (HTTP ${status})` : ''}`, {
    status: 502,
    retryable,
    code: 'UPSTREAM',
    details: { status },
  });
}

module.exports = { AppError, ValidationError, ReviewRequiredError, fromAxios };
