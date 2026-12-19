'use strict';

function createRemoteJobProvider({
  env = process.env,
  fetchImpl = globalThis.fetch
} = {}) {
  return {
    async submit({ user, request }) {
      const workerUrl = env.SHIVAM_GPU_WORKER_URL;
      const token = env.SHIVAM_GPU_WORKER_TOKEN;

      if (!workerUrl || !token) {
        return {
          configured: false,
          status: 503,
          data: {
            ok: false,
            status: 'requires_gpu_worker',
            message: 'GPU worker is not configured'
          }
        };
      }

      let endpoint;

      try {
        const base = new URL(workerUrl);

        const localHost = [
          'localhost',
          '127.0.0.1',
          '[::1]'
        ].includes(base.hostname);

        if (
          base.username ||
          base.password ||
          base.search ||
          base.hash ||
          !(base.protocol === 'https:' ||
            (base.protocol === 'http:' && localHost))
        ) {
          throw new Error('Invalid worker URL');
        }

        endpoint = new URL('/api/jobs', base);
      } catch {
        return {
          configured: false,
          status: 503,
          data: {
            ok: false,
            status: 'requires_gpu_worker',
            message: 'GPU worker configuration is invalid'
          }
        };
      }

      try {
        const response = await fetchImpl(endpoint, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            request,
            userId: user.id
          }),
          signal: AbortSignal.timeout(15000)
        });

        if (response.status !== 200 && response.status !== 202) {
          return {
            configured: true,
            status: 502,
            data: {
              ok: false,
              status: 'worker_rejected',
              message: 'GPU worker did not accept the job'
            }
          };
        }

        const result = await response.json();

        if (
          !result ||
          typeof result.jobId !== 'string' ||
          result.jobId.length < 1 ||
          result.jobId.length > 128 ||
          !['queued', 'running'].includes(result.status)
        ) {
          return {
            configured: true,
            status: 502,
            data: {
              ok: false,
              status: 'invalid_worker_response'
            }
          };
        }

        return {
          configured: true,
          status: 202,
          data: {
            ok: true,
            jobId: result.jobId,
            status: result.status
          }
        };
      } catch {
        return {
          configured: true,
          status: 502,
          data: {
            ok: false,
            status: 'worker_unavailable',
            message: 'GPU worker could not be reached'
          }
        };
      }
    }
  };
}

module.exports = { createRemoteJobProvider };
