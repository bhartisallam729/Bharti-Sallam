'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createRateLimiter,
  validateText,
  applySecurityHeaders
} = require('../src/security/security-basics');

test('rate limiter allows requests within limit and blocks excess', () => {
  const limit = createRateLimiter({ limit: 2, windowMs: 1000 });
  assert.equal(limit('client-a').allowed, true);
  assert.equal(limit('client-a').allowed, true);
  assert.equal(limit('client-a').allowed, false);
});

test('rate limiter separates clients', () => {
  const limit = createRateLimiter({ limit: 1 });
  assert.equal(limit('a').allowed, true);
  assert.equal(limit('b').allowed, true);
});

test('rate limiter resets after time window', () => {
  let time = 1000;
  const limit = createRateLimiter({ limit: 1, windowMs: 100, now: () => time });
  assert.equal(limit('a').allowed, true);
  assert.equal(limit('a').allowed, false);
  time = 1101;
  assert.equal(limit('a').allowed, true);
});

test('text validation accepts valid text', () => {
  assert.equal(validateText('My first song'), true);
});

test('text validation rejects invalid input', () => {
  assert.equal(validateText(''), false);
  assert.equal(validateText('x'.repeat(201)), false);
  assert.equal(validateText('bad\u0000text'), false);
  assert.equal(validateText(123), false);
});

test('security headers are applied', () => {
  const headers = {};
  const response = { setHeader: (key, value) => { headers[key] = value; } };
  applySecurityHeaders(response);
  assert.equal(headers['X-Frame-Options'], 'DENY');
  assert.equal(headers['X-Content-Type-Options'], 'nosniff');
  assert.ok(headers['Content-Security-Policy']);
});
