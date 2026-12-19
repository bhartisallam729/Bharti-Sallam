'use strict';

function applySecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'");
}

function createRateLimiter({ limit = 120, windowMs = 60000, now = Date.now, maxClients = 5000 } = {}) {
  const clients = new Map();

  return function checkRateLimit(key) {
    const current = now();
    const id = String(key || 'unknown');
    let record = clients.get(id);

    if (!record || current - record.start >= windowMs) {
      record = { start: current, count: 0 };
      clients.delete(id);
      if (clients.size >= maxClients) {
        const oldest = clients.keys().next().value;
        clients.delete(oldest);
      }
      clients.set(id, record);
    }

    record.count++;
    return {
      allowed: record.count <= limit,
      remaining: Math.max(0, limit - record.count),
      retryAfter: Math.max(0, Math.ceil((record.start + windowMs - current) / 1000))
    };
  };
}

function validateText(value, { min = 1, max = 200 } = {}) {
  return typeof value === 'string' &&
    value.length >= min &&
    value.length <= max &&
    !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value);
}

module.exports = { applySecurityHeaders, createRateLimiter, validateText };
