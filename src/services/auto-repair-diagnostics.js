'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

function run(command, args, cwd) {
  const r = spawnSync(command, args, {
    cwd, encoding: 'utf8', timeout: 30000, windowsHide: true
  });
  return {
    ok: r.status === 0,
    code: r.status,
    output: String((r.stdout || '') + (r.stderr || '')).slice(0, 4000)
  };
}

function diagnose(projectRoot = process.cwd()) {
  const root = path.resolve(projectRoot);
  const checks = [];
  const add = (name, result) => checks.push({ name, ...result });

  add('package.json', fs.existsSync(path.join(root, 'package.json'))
    ? { ok: true, detail: 'Found' }
    : { ok: false, detail: 'Missing' });

  add('server source', fs.existsSync(path.join(root, 'src/server.js'))
    ? { ok: true, detail: 'Found' }
    : { ok: false, detail: 'Missing' });

  add('node syntax', run('node', ['--check', 'src/server.js'], root));

  const pkg = path.join(root, 'package.json');
  if (fs.existsSync(pkg)) {
    try {
      JSON.parse(fs.readFileSync(pkg, 'utf8'));
      add('package JSON syntax', { ok: true, detail: 'Valid JSON' });
    } catch (e) {
      add('package JSON syntax', { ok: false, detail: e.message });
    }
  }

  for (const key of [
    'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET',
    'GOOGLE_REDIRECT_URI', 'SHIVAM_GPU_WORKER_URL',
    'SHIVAM_GPU_WORKER_TOKEN'
  ]) {
    add('environment ' + key, {
      ok: Boolean(process.env[key]),
      detail: process.env[key] ? 'Present (value hidden)' : 'Not present in process'
    });
  }

  return {
    ok: checks.every(x => x.ok),
    mode: 'read-only',
    generatedAt: new Date().toISOString(),
    checks
  };
}

module.exports = { diagnose };
