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
      server.close(err => err ? reject(err) : resolve())
    )
  };
}

test('CSRF blocks cross-origin state-changing API requests', async () => {
  const existed = fs.existsSync(dataFile);
  const original = existed ? fs.readFileSync(dataFile) : null;
  const app = await startServer();

  try {
    const requests = [
      ['/api/auth/register', { email: `csrf-${randomUUID()}@example.test`, password: 'StrongPass123!' }],
      ['/api/auth/login', { email: 'victim@example.test', password: 'StrongPass123!' }],
      ['/api/auth/logout', {}]
    ];

    for (const [route, body] of requests) {
      const response = await fetch(app.base + route, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'https://evil.example',
          'sec-fetch-site': 'cross-site',
          'sec-fetch-mode': 'cors'
        },
        body: JSON.stringify(body)
      });

      assert.equal(response.status, 403, `${route} must reject cross-origin request`);
    }
  } finally {
    await app.close();
    if (existed) {
      fs.writeFileSync(dataFile, original, { mode: 0o600 });
      fs.chmodSync(dataFile, 0o600);
    } else {
      fs.rmSync(dataFile, { force: true });
    }
  }
});

test('CSRF allows a same-origin registration request', async () => {
  const existed = fs.existsSync(dataFile);
  const original = existed ? fs.readFileSync(dataFile) : null;
  const app = await startServer();

  try {
    const response = await fetch(app.base + '/api/auth/register', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: app.base,
        'sec-fetch-site': 'same-origin',
        'sec-fetch-mode': 'cors'
      },
      body: JSON.stringify({
        email: `same-origin-${randomUUID()}@example.test`,
        password: 'StrongPass123!'
      })
    });

    assert.equal(response.status, 201);
  } finally {
    await app.close();
    if (existed) {
      fs.writeFileSync(dataFile, original, { mode: 0o600 });
      fs.chmodSync(dataFile, 0o600);
    } else {
      fs.rmSync(dataFile, { force: true });
    }
  }
});
