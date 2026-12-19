'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createRemoteJobProvider } = require('../src/services/remote-job-provider');

test('missing worker configuration returns requires_gpu_worker', async () => {
  const provider = createRemoteJobProvider({
    env: {},
    fetchImpl: async () => {
      throw new Error('Fetch must not run');
    }
  });

  const result = await provider.submit({
    user: { id: 'test-user' },
    request: { prompt: 'Hindi song' }
  });

  assert.equal(result.status, 503);
  assert.equal(result.data.status, 'requires_gpu_worker');
});

test('invalid worker URL is rejected without network access', async () => {
  const provider = createRemoteJobProvider({
    env: {
      SHIVAM_GPU_WORKER_URL: 'http://example.com',
      SHIVAM_GPU_WORKER_TOKEN: 'test-secret'
    },
    fetchImpl: async () => {
      throw new Error('Fetch must not run');
    }
  });

  const result = await provider.submit({
    user: { id: 'test-user' },
    request: { prompt: 'test' }
  });

  assert.equal(result.status, 503);
  assert.equal(result.data.status, 'requires_gpu_worker');
});

test('worker response must contain a valid queued job', async () => {
  const provider = createRemoteJobProvider({
    env: {
      SHIVAM_GPU_WORKER_URL: 'https://worker.example.test',
      SHIVAM_GPU_WORKER_TOKEN: 'test-secret'
    },
    fetchImpl: async (url, options) => {
      assert.equal(url.href, 'https://worker.example.test/api/jobs');
      assert.equal(options.method, 'POST');
      assert.equal(options.headers.authorization, 'Bearer test-secret');

      return {
        status: 202,
        json: async () => ({ jobId: 'job-123', status: 'queued' })
      };
    }
  });

  const result = await provider.submit({
    user: { id: 'test-user' },
    request: { prompt: 'test' }
  });

  assert.equal(result.status, 202);
  assert.equal(result.data.jobId, 'job-123');
  assert.equal(result.data.status, 'queued');
});

test('invalid worker response is never reported as success', async () => {
  const provider = createRemoteJobProvider({
    env: {
      SHIVAM_GPU_WORKER_URL: 'https://worker.example.test',
      SHIVAM_GPU_WORKER_TOKEN: 'test-secret'
    },
    fetchImpl: async () => ({
      status: 202,
      json: async () => ({ message: 'done' })
    })
  });

  const result = await provider.submit({
    user: { id: 'test-user' },
    request: { prompt: 'test' }
  });

  assert.equal(result.status, 502);
  assert.equal(result.data.status, 'invalid_worker_response');
});

test('worker network failure returns worker_unavailable', async () => {
  const provider = createRemoteJobProvider({
    env: {
      SHIVAM_GPU_WORKER_URL: 'https://worker.example.test',
      SHIVAM_GPU_WORKER_TOKEN: 'test-secret'
    },
    fetchImpl: async () => {
      throw new Error('Network failure');
    }
  });

  const result = await provider.submit({
    user: { id: 'test-user' },
    request: { prompt: 'test' }
  });

  assert.equal(result.status, 502);
  assert.equal(result.data.status, 'worker_unavailable');
});
