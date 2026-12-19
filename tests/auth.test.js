'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createAuth } = require('../src/security/auth');

async function setup() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'shivam-auth-'));
  const auth = createAuth({ userFile: path.join(dir, 'users.json') });
  return { dir, auth };
}

test('registration stores password hash, not plaintext', async () => {
  const { dir, auth } = await setup();
  try {
    await auth.register('test@example.com', 'StrongPassword123');
    const content = await fs.readFile(path.join(dir, 'users.json'), 'utf8');
    assert.equal(content.includes('StrongPassword123'), false);
    assert.match(content, /"salt"/);
    assert.match(content, /"hash"/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('duplicate accounts are rejected', async () => {
  const { dir, auth } = await setup();
  try {
    await auth.register('test@example.com', 'StrongPassword123');
    await assert.rejects(
      auth.register('TEST@example.com', 'StrongPassword123'),
      /already exists/
    );
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('weak passwords are rejected', async () => {
  const { dir, auth } = await setup();
  try {
    await assert.rejects(auth.register('test@example.com', 'weak'), /Password/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('login creates a working session and logout revokes it', async () => {
  const { dir, auth } = await setup();
  try {
    await auth.register('test@example.com', 'StrongPassword123');
    const result = await auth.login('TEST@example.com', 'StrongPassword123');
    assert.ok(result.token);
    assert.equal(auth.verifySession(result.token).email, 'test@example.com');
    assert.equal(auth.logout(result.token), true);
    assert.equal(auth.verifySession(result.token), null);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('wrong password is rejected', async () => {
  const { dir, auth } = await setup();
  try {
    await auth.register('test@example.com', 'StrongPassword123');
    await assert.rejects(
      auth.login('test@example.com', 'WrongPassword123'),
      /Invalid email or password/
    );
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('expired sessions are rejected', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'shivam-auth-'));
  try {
    let time = 1000;
    const auth = createAuth({
      userFile: path.join(dir, 'users.json'),
      now: () => time
    });
    await auth.register('test@example.com', 'StrongPassword123');
    const result = await auth.login('test@example.com', 'StrongPassword123');
    time += 8 * 60 * 60 * 1000 + 1;
    assert.equal(auth.verifySession(result.token), null);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
