'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { promisify } = require('node:util');

const scrypt = promisify(crypto.scrypt);
const KEY_LENGTH = 64;
const sessions = new Map();
const SESSION_TTL = 8 * 60 * 60 * 1000;

function normalizeEmail(email) {
  if (typeof email !== 'string') throw new Error('Invalid email');
  const value = email.trim().toLowerCase();
  if (value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    throw new Error('Invalid email');
  }
  return value;
}

function validatePassword(password) {
  if (typeof password !== 'string' ||
      password.length < 12 ||
      password.length > 128 ||
      !/[a-z]/.test(password) ||
      !/[A-Z]/.test(password) ||
      !/[0-9]/.test(password)) {
    throw new Error('Password must be 12-128 characters with upper, lower and numeric characters');
  }
}

async function readUsers(file) {
  try {
    const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
    if (!Array.isArray(parsed)) throw new Error('Invalid user database');
    return parsed;
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function saveUsers(file, users) {
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const temp = file + '.' + crypto.randomBytes(8).toString('hex') + '.tmp';
  await fs.writeFile(temp, JSON.stringify(users), { mode: 0o600, flag: 'wx' });
  await fs.rename(temp, file);
  await fs.chmod(file, 0o600);
}

function createAuth({ userFile, now = Date.now } = {}) {
  if (!userFile) throw new Error('userFile is required');

  async function register(email, password) {
    const normalized = normalizeEmail(email);
    validatePassword(password);

    const users = await readUsers(userFile);
    if (users.some(user => user.email === normalized)) {
      throw new Error('Account already exists');
    }

    const salt = crypto.randomBytes(16);
    const hash = await scrypt(password, salt, KEY_LENGTH, {
      N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024
    });

    const user = {
      id: crypto.randomUUID(),
      email: normalized,
      salt: salt.toString('hex'),
      hash: hash.toString('hex'),
      createdAt: new Date(now()).toISOString()
    };

    users.push(user);
    await saveUsers(userFile, users);
    return { id: user.id, email: user.email };
  }

  async function login(email, password) {
    const normalized = normalizeEmail(email);
    if (typeof password !== 'string' || password.length > 128) {
      throw new Error('Invalid email or password');
    }

    const users = await readUsers(userFile);
    const user = users.find(item => item.email === normalized);
    if (!user) throw new Error('Invalid email or password');

    const salt = Buffer.from(user.salt, 'hex');
    const expected = Buffer.from(user.hash, 'hex');
    const actual = await scrypt(password, salt, KEY_LENGTH, {
      N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024
    });

    if (expected.length !== actual.length ||
        !crypto.timingSafeEqual(expected, actual)) {
      throw new Error('Invalid email or password');
    }

    const token = crypto.randomBytes(32).toString('base64url');
    sessions.set(token, {
      userId: user.id,
      email: user.email,
      expiresAt: now() + SESSION_TTL
    });

    return { token, user: { id: user.id, email: user.email } };
  }

  function verifySession(token) {
    if (typeof token !== 'string' || token.length > 100) return null;
    const session = sessions.get(token);
    if (!session) return null;

    if (session.expiresAt <= now()) {
      sessions.delete(token);
      return null;
    }

    return { id: session.userId, email: session.email };
  }

  function logout(token) {
    if (typeof token !== 'string') return false;
    return sessions.delete(token);
  }

  return { register, login, verifySession, logout };
}

module.exports = { createAuth, normalizeEmail, validatePassword };
