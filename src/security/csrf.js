
function isSameOriginRequest(req) {
  const fetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  const fetchMode = String(req.headers['sec-fetch-mode'] || '').toLowerCase();

  if (fetchSite === 'cross-site') return false;

  const origin = req.headers.origin;

  // Non-browser clients may omit Origin and Fetch Metadata.
  // Browser requests carrying Fetch Metadata must provide Origin.
  if (!origin) return !fetchSite && !fetchMode;

  try {
    const parsed = new URL(origin);
    const host = req.headers.host;
    if (!host) return false;

    const trustedProxyHttps =
      process.env.TRUST_PROXY_TLS === '1' &&
      String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https';

    const protocol =
      req.socket.encrypted || trustedProxyHttps ? 'https:' : 'http:';

    return parsed.origin === protocol + '//' + host;
  } catch {
    return false;
  }
}

exports.isSameOriginRequest = isSameOriginRequest;
