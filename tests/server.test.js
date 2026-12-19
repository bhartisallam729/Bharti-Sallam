'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../src/server');

async function withServer(callback) {
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    await callback(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((resolve, reject) =>
      server.close(error => error ? reject(error) : resolve())
    );
  }
}

test('health endpoint reports honest AI status', async () => {
  await withServer(async url => {
    const response = await fetch(url + '/api/health');
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.equal(data.ok, true);
    assert.equal(data.generationConfigured, false);
  });
});

test('home page loads', async () => {
  await withServer(async url => {
    const response = await fetch(url + '/');
    assert.equal(response.status, 200);
    assert.match(await response.text(), /SHIVAM AI MUSIC STUDIO/);
  });
});

test('storage endpoint returns valid values', async () => {
  await withServer(async url => {
    const response = await fetch(url + '/api/storage');
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.ok(data.freeBytes >= 0);
    assert.ok(data.projectBytes >= 0);
  });
});

test('unsupported methods are rejected', async () => {
  await withServer(async url => {
    const response = await fetch(url, { method: 'POST' });
    assert.equal(response.status, 405);
  });
});
