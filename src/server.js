const { isSameOriginRequest } = require('./security/csrf.js');
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const {
  applySecurityHeaders,
  createRateLimiter,
  validateText
} = require('./security/security-basics');
const { createAuth } = require('./security/auth');
const { createRemoteJobProvider } = require('./services/remote-job-provider');

const ROOT = path.resolve(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
const auth = createAuth({ userFile: path.join(ROOT, 'data', 'users.json') });
const remoteJobProvider = createRemoteJobProvider();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png'
};

async function directorySize(dir) {
  let total = 0;
  try {
    for (const item of await fs.promises.readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, item.name);
      if (item.isSymbolicLink()) continue;
      if (item.isDirectory()) total += await directorySize(full);
      else if (item.isFile()) total += (await fs.promises.stat(full)).size;
    }
  } catch {}
  return total;
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function readJson(req, maxBytes = 8192) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (Buffer.byteLength(body) > maxBytes) {
      const error = new Error('Request too large');
      error.status = 413;
      throw error;
    }
  }
  try {
    const value = JSON.parse(body || '{}');
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value;
  } catch {
    const error = new Error('Invalid JSON');
    error.status = 400;
    throw error;
  }
}

function getCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) {
      return decodeURIComponent(part.slice(index + 1).trim());
    }
  }
  return '';
}

function cookieOptions(req, token) {
  const secure = req.socket.encrypted ? '; Secure' : '';
  return `shivam_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${secure}`;
}

function createServer() {
  const rateLimit = createRateLimiter({ limit: 120, windowMs: 60000 });

  return http.createServer(async (req, res) => {
  // CSRF protection for state-changing API requests.
  if (req.method === 'POST' && req.url.startsWith('/api/') && !isSameOriginRequest(req)) {
    res.writeHead(403, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store'
    });
    res.end(JSON.stringify({ error: 'Cross-origin request blocked' }));
    return;
  }

    applySecurityHeaders(res);

    const rate = rateLimit(req.socket.remoteAddress || 'unknown');
    res.setHeader('X-RateLimit-Remaining', String(rate.remaining));
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfter));
      return sendJson(res, 429, { error: 'Too many requests' });
    }

    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    } catch {
      return sendJson(res, 400, { error: 'Invalid URL' });
    }

    // Keep all API and private/auth responses out of browser caches.
    if (pathname.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store');
    }

    try {
      if (pathname === '/api/auth/register' && req.method === 'POST') {
        const body = await readJson(req);
        const user = await auth.register(body.email, body.password);
        return sendJson(res, 201, { ok: true, user });
      }

      if (pathname === '/api/auth/login' && req.method === 'POST') {
        const body = await readJson(req);
        const result = await auth.login(body.email, body.password);
        res.setHeader('Set-Cookie', cookieOptions(req, result.token));
        return sendJson(res, 200, { ok: true, user: result.user });
      }

      if (pathname === '/api/auth/me' && req.method === 'GET') {
        const token = getCookie(req, 'shivam_session');
        const user = auth.verifySession(token);
        if (!user) return sendJson(res, 401, { ok: false, error: 'Not logged in' });
        return sendJson(res, 200, { ok: true, user });
      }

      if (pathname === '/api/auth/logout' && req.method === 'POST') {
        const token = getCookie(req, 'shivam_session');
        auth.logout(token);
        res.setHeader('Set-Cookie',
          'shivam_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' +
          (req.socket.encrypted ? '; Secure' : ''));
        return sendJson(res, 200, { ok: true, message: 'Logged out' });
      }

      if (pathname === '/api/jobs' && req.method === 'POST') {
        const token = getCookie(req, 'shivam_session');
        const user = auth.verifySession(token);

        if (!user) {
          return sendJson(res, 401, {
            ok: false,
            error: 'Authentication required'
          });
        }

        const body = await readJson(req, 65536);

        if (
          !body.request ||
          typeof body.request !== 'object' ||
          Array.isArray(body.request) ||
          Object.keys(body.request).length === 0
        ) {
          return sendJson(res, 400, {
            ok: false,
            error: 'A non-empty request object is required'
          });
        }

        const request = body.request;
        const allowedGenres = [
          'Hip-Hop', 'Rap', 'Trap', 'Drill', 'Sad', 'Romantic',
          'Lo-fi', 'Pop', 'Rock', 'EDM', 'Qawwali', 'Ghazal',
          'Classical', 'Folk', 'Bhajan'
        ];
        const allowedLanguages = [
          'Hindi', 'English', 'Hinglish', 'Urdu', 'Punjabi',
          'Marathi', 'Bengali', 'Tamil', 'Telugu', 'Other'
        ];
        const allowedMoods = [
          'Emotional', 'Happy', 'Romantic', 'Sad', 'Energetic',
          'Peaceful', 'Devotional', 'Motivational', 'Dark', 'Party'
        ];

        if (
          !validateText(request.songName, { min: 1, max: 80 }) ||
          !request.songName.trim() ||
          !validateText(request.lyrics, { min: 1, max: 12000 }) ||
          !request.lyrics.trim() ||
          !allowedGenres.includes(request.genre) ||
          !allowedLanguages.includes(request.language) ||
          !allowedMoods.includes(request.mood) ||
          !Number.isInteger(request.durationMinutes) ||
          request.durationMinutes < 1 ||
          request.durationMinutes > 30
        ) {
          return sendJson(res, 400, {
            ok: false,
            error: 'Invalid song details or lyrics. Check name, lyrics length, genre, language, mood and duration.'
          });
        }

        const result = await remoteJobProvider.submit({
          user,
          request
        });

        return sendJson(res, result.status, result.data);
      }

      if (pathname.startsWith('/api/')) {
        if (pathname === '/api/health' && req.method === 'GET') {
          return sendJson(res, 200, {
            ok: true,
            app: 'SHIVAM AI MUSIC STUDIO',
            generationConfigured: false
          });
        }

        if (pathname === '/api/storage' && req.method === 'GET') {
          const stat = await fs.promises.statfs(ROOT);
          const freeBytes = Number(stat.bavail) * Number(stat.bsize);
          const projectBytes =
            await directorySize(path.join(ROOT, 'data')) +
            await directorySize(path.join(ROOT, 'exports'));
          return sendJson(res, 200, { freeBytes, projectBytes });
        }

        return sendJson(res, 404, { error: 'API endpoint not found' });
      }

      if (!['GET', 'HEAD'].includes(req.method)) {
        res.writeHead(405, { Allow: 'GET, HEAD' });
        return res.end('Method not allowed');
      }

      const relative = pathname === '/' ? 'index.html' : pathname.slice(1);
      const file = path.resolve(PUBLIC, relative);

      if (file !== PUBLIC && !file.startsWith(PUBLIC + path.sep)) {
        res.writeHead(403);
        return res.end('Forbidden');
      }

      const stat = await fs.promises.stat(file);
      if (!stat.isFile()) throw new Error('Not a file');

      const extension = path.extname(file).toLowerCase();
      const isRevalidatedFile =
        pathname === '/sw.js' ||
        ['.html', '.json', '.webmanifest'].includes(extension);

      res.writeHead(200, {
        'Content-Type': MIME[extension] || 'application/octet-stream',
        'Cache-Control': isRevalidatedFile
          ? 'no-cache'
          : 'public, max-age=0, must-revalidate'
      });

      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(file).pipe(res);
    } catch (error) {
      if (res.headersSent) return res.destroy();
      const status = error.status || 400;
      const message = status === 400 || status === 413
        ? error.message
        : status === 409
          ? error.message
          : 'Request could not be completed';
      return sendJson(res, status, { error: message });
    }
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  createServer().listen(port, '0.0.0.0', () => {
    console.log(`SHIVAM AI MUSIC STUDIO running on port ${port}`);
  });
}

module.exports = { createServer };
