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

  return {
    server,
    base: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve, reject) =>
      server.close(error => error ? reject(error) : resolve())
    )
  };
}

test('Jobs API enforces CSRF, authentication, validation and worker configuration', async () => {
  const existed = fs.existsSync(dataFile);
  const original = existed ? fs.readFileSync(dataFile) : null;
  const oldWorkerUrl = process.env.SHIVAM_GPU_WORKER_URL;
  const oldWorkerToken = process.env.SHIVAM_GPU_WORKER_TOKEN;

  delete process.env.SHIVAM_GPU_WORKER_URL;
  delete process.env.SHIVAM_GPU_WORKER_TOKEN;

  let app;

  try {
    app = await startServer();

    const commonHeaders = {
      'content-type': 'application/json',
      origin: app.base,
      'sec-fetch-site': 'same-origin',
      'sec-fetch-mode': 'cors'
    };

    // 1. Unauthenticated request
    const unauthenticated = await fetch(`${app.base}/api/jobs`, {
      method: 'POST',
      headers: commonHeaders,
      body: JSON.stringify({ request: { prompt: 'test' } })
    });

    assert.equal(unauthenticated.status, 401);

    // 2. Cross-origin request
    const crossOrigin = await fetch(`${app.base}/api/jobs`, {
      method: 'POST',
      headers: {
        ...commonHeaders,
        origin: 'https://evil.example',
        'sec-fetch-site': 'cross-site'
      },
      body: JSON.stringify({ request: { prompt: 'test' } })
    });

    assert.equal(crossOrigin.status, 403);

    // Create a test account
    const email = `jobs-${randomUUID()}@example.test`;
    const password = 'StrongPass123!';

    const register = await fetch(`${app.base}/api/auth/register`, {
      method: 'POST',
      headers: commonHeaders,
      body: JSON.stringify({ email, password })
    });

    assert.equal(register.status, 201);

    // Login and obtain session cookie
    const login = await fetch(`${app.base}/api/auth/login`, {
      method: 'POST',
      headers: commonHeaders,
      body: JSON.stringify({ email, password })
    });

    assert.equal(login.status, 200);

    const cookieHeader = login.headers.get('set-cookie');
    assert.ok(cookieHeader, 'Login must issue a session cookie');

    const cookie = cookieHeader.split(';')[0];

    const authHeaders = {
      ...commonHeaders,
      cookie
    };

    // 3. Empty request must be rejected
    const emptyRequest = await fetch(`${app.base}/api/jobs`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ request: {} })
    });

    assert.equal(emptyRequest.status, 400);

    // Invalid lyrics length must be rejected before worker submission
    const oversizedLyrics = await fetch(`${app.base}/api/jobs`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        request: {
          songName: 'Oversized lyrics',
          lyrics: 'x'.repeat(12001),
          genre: 'Pop',
          language: 'Hindi',
          mood: 'Emotional',
          durationMinutes: 3
        }
      })
    });
    assert.equal(oversizedLyrics.status, 400);

    // Invalid duration must also be rejected
    const invalidDuration = await fetch(`${app.base}/api/jobs`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        request: {
          songName: 'Invalid duration',
          lyrics: 'Test lyrics',
          genre: 'Pop',
          language: 'Hindi',
          mood: 'Emotional',
          durationMinutes: 31
        }
      })
    });
    assert.equal(invalidDuration.status, 400);

    // 4. Valid request must honestly report missing GPU worker
    const validRequest = await fetch(`${app.base}/api/jobs`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        request: {
          songName: 'Integration test',
          lyrics: 'यह एक परीक्षण गीत है।',
          genre: 'Pop',
          language: 'Hindi',
          mood: 'Emotional',
          durationMinutes: 3
        }
      })
    });

    assert.equal(validRequest.status, 503);

    const result = await validRequest.json();
    assert.equal(result.ok, false);
    assert.equal(result.status, 'requires_gpu_worker');

    // 5. Large Hindi lyrics (>8 KB UTF-8) must pass the jobs API limit
    const largeLyricsRequest = {
      request: {
        songName: 'Hindi lyrics size test',
        lyrics: 'संगीत'.repeat(2000),
        genre: 'Pop',
        language: 'Hindi',
        mood: 'Emotional',
        durationMinutes: 3
      }
    };

    const largePayload = JSON.stringify(largeLyricsRequest);
    assert.ok(
      Buffer.byteLength(largePayload, 'utf8') > 8192,
      'Test payload must exceed the default 8 KB limit'
    );
    assert.ok(
      Buffer.byteLength(largePayload, 'utf8') < 65536,
      'Test payload must remain below the jobs API 64 KB limit'
    );

    const largeLyricsResponse = await fetch(`${app.base}/api/jobs`, {
      method: 'POST',
      headers: authHeaders,
      body: largePayload
    });

    assert.equal(
      largeLyricsResponse.status,
      503,
      'Large Hindi lyrics should pass body-size validation and reach worker configuration check'
    );

    const largeLyricsResult = await largeLyricsResponse.json();
    assert.equal(largeLyricsResult.ok, false);
    assert.equal(largeLyricsResult.status, 'requires_gpu_worker');

    console.log('LARGE HINDI LYRICS VERIFIED: >8 KB accepted; missing worker reported honestly');

    console.log('JOBS API VERIFIED: CSRF, authentication, validation, missing worker');
  } finally {
    if (app) await app.close();

    if (oldWorkerUrl === undefined) {
      delete process.env.SHIVAM_GPU_WORKER_URL;
    } else {
      process.env.SHIVAM_GPU_WORKER_URL = oldWorkerUrl;
    }

    if (oldWorkerToken === undefined) {
      delete process.env.SHIVAM_GPU_WORKER_TOKEN;
    } else {
      process.env.SHIVAM_GPU_WORKER_TOKEN = oldWorkerToken;
    }

    if (existed) {
      fs.writeFileSync(dataFile, original, { mode: 0o600 });
      fs.chmodSync(dataFile, 0o600);
    } else {
      fs.rmSync(dataFile, { force: true });
    }
  }
});
