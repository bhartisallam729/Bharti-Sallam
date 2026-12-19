import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/server.js';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const dataFile = path.resolve('data/users.json');

async function startServer() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const address = server.address();
  return {
    server,
    base: `http://127.0.0.1:${address.port}`,
    close: () => new Promise((resolve, reject) =>
      server.close(error => error ? reject(error) : resolve())
    )
  };
}

test('Login API complete integration flow', async () => {
  const existed = fs.existsSync(dataFile);
  const original = existed ? fs.readFileSync(dataFile) : null;
  const app = await startServer();

  try {
    const email = `integration-${randomUUID()}@example.test`;
    const password = 'StrongPass123!';

    // Register
    const register = await fetch(`${app.base}/api/auth/register`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: app.base,
        'sec-fetch-site': 'same-origin',
        'sec-fetch-mode': 'cors'
      },
      body: JSON.stringify({ email, password })
    });

    assert.equal(register.status, 201, 'Registration should return HTTP 201');

    // Login
    const login = await fetch(`${app.base}/api/auth/login`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: app.base,
        'sec-fetch-site': 'same-origin',
        'sec-fetch-mode': 'cors'
      },
      body: JSON.stringify({ email, password })
    });


    if (login.status !== 200) {
      console.log('LOGIN DEBUG RESPONSE:', login.status, await login.clone().text());
    }
    assert.equal(login.status, 200, 'Valid login should return HTTP 200');


    const cookieHeader = login.headers.get('set-cookie');
    assert.ok(cookieHeader, 'Login must issue a session cookie');
    assert.match(cookieHeader, /HttpOnly/i);
    assert.match(cookieHeader, /SameSite=Strict/i);

    const cookie = cookieHeader.split(';')[0];

    // Authenticated session
    const me = await fetch(`${app.base}/api/auth/me`, {
      headers: {
        cookie,
        origin: app.base,
        'sec-fetch-site': 'same-origin',
        'sec-fetch-mode': 'cors'
      }
    });

    assert.equal(me.status, 200, 'Session should be accepted');

    // Logout
    const logout = await fetch(`${app.base}/api/auth/logout`, {
      method: 'POST',
      headers: {
        cookie,
        origin: app.base,
        'sec-fetch-site': 'same-origin',
        'sec-fetch-mode': 'cors'
      }
    });

    assert.equal(logout.status, 200, 'Logout should succeed');

    // Session must no longer be valid
    const afterLogout = await fetch(`${app.base}/api/auth/me`, {
      headers: {
        cookie,
        origin: app.base,
        'sec-fetch-site': 'same-origin',
        'sec-fetch-mode': 'cors'
      }
    });

    const afterBody = await afterLogout.json();
    assert.ok(
      afterLogout.status === 401 ||
      afterBody.authenticated === false ||
      afterBody.user === null,
      'Logged-out session must not remain authenticated'
    );

    // Wrong password
    const wrongLogin = await fetch(`${app.base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password: 'WrongPassword123!' })
    });

    assert.ok(
      wrongLogin.status >= 400,
      'Wrong password must be rejected'
    );

    // Malformed JSON
    const malformed = await fetch(`${app.base}/api/auth/login`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: app.base
      },
      body: '{"email":'
    });

    assert.equal(malformed.status, 400, 'Malformed JSON must return HTTP 400');

    // Unknown API endpoint
    const unknown = await fetch(`${app.base}/api/not-a-real-route`);
    assert.equal(unknown.status, 404);

    console.log('API FLOW VERIFIED: register, login, cookie, session, logout, wrong password, malformed JSON, unknown route');
  } finally {
    await app.close();

    // Restore the original user database; test account is not retained.
    if (existed) {
      fs.writeFileSync(dataFile, original, { mode: 0o600 });
      fs.chmodSync(dataFile, 0o600);
    } else {
      fs.rmSync(dataFile, { force: true });
    }
  }
});
