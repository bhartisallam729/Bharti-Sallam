'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { Readable, Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const MAX_AUDIO_BYTES = 1024 * 1024 * 1024;
const JOB_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

function createRemoteJobProvider({
  env = process.env,
  fetchImpl = globalThis.fetch
} = {}) {
  function configuration(worker = 1) {
    const workerUrl = worker === 2 ? env.SHIVAM_GPU_WORKER_URL_2 : env.SHIVAM_GPU_WORKER_URL;
    const token = worker === 2 ? env.SHIVAM_GPU_WORKER_TOKEN_2 : env.SHIVAM_GPU_WORKER_TOKEN;

    if (
      typeof workerUrl !== 'string' || !workerUrl.trim() ||
      typeof token !== 'string' || !token ||
      token.length > 8192 ||
      /[\u0000-\u001f\u007f]/u.test(token)
    ) {
      return { error: 'GPU worker configuration is invalid' };
    }

    try {
      const base = new URL(workerUrl);
      const localHost = [
        'localhost', '127.0.0.1', '[::1]'
      ].includes(base.hostname);

      if (
        base.username || base.password || base.search || base.hash ||
        !(base.protocol === 'https:' ||
          (base.protocol === 'http:' && localHost))
      ) {
        throw new Error('Invalid worker URL');
      }

      return { base, token };
    } catch {
      return { error: 'GPU worker configuration is invalid' };
    }
  }

  function endpoint(config, suffix) {
    return new URL(suffix, config.base);
  }

  function headers(config) {
    return { authorization: `Bearer ${config.token}` };
  }

  return {
    isConfigured() {
      return !configuration(1).error || !configuration(2).error;
    },

    async submit({ user, request, engine = 'auto', _worker = 1 }) {
      const config = configuration(_worker);
      const next = () => _worker === 1 && !configuration(2).error ? this.submit({ user, request, engine, _worker: 2 }) : null;

      if (config.error) {
        const fallback = await next();
        if (fallback) return fallback;
        return {
          configured: false,
          status: 503,
          data: {
            ok: false,
            status: 'requires_gpu_worker',
            message: config.error
          }
        };
      }

      try {
        const response = await fetchImpl(
          endpoint(config, '/api/jobs'),
          {
            method: 'POST',
            redirect: 'error',
            headers: {
              ...headers(config),
              'content-type': 'application/json'
            },
            body: JSON.stringify({
              request,
              userId: user.id,
              engine
            }),
            signal: AbortSignal.timeout(15000)
          }
        );

        if (response.status !== 200 && response.status !== 202) {
          const fallback = await next();
          if (fallback) return fallback;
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
          !JOB_ID_PATTERN.test(result.jobId) ||
          !['queued', 'running'].includes(result.status)
        ) {
          return {
            configured: true,
            status: 502,
            data: { ok: false, status: 'invalid_worker_response' }
          };
        }

        return {
          configured: true,
          status: 202,
          data: {
            ok: true,
            jobId: 'gpu' + _worker + '_' + result.jobId,
            status: result.status
          }
        };
      } catch {
        const fallback = await next();
        if (fallback) return fallback;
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
    },

    async getStatus({ remoteJobId }) {
      if (
        typeof remoteJobId !== 'string' ||
        !JOB_ID_PATTERN.test(remoteJobId)
      ) {
        return { ok: false, error: 'Invalid remote job identifier' };
      }

      const m = /^gpu([12])_(.+)$/.exec(remoteJobId);
      const config = configuration(m ? Number(m[1]) : 1);
      const realJobId = m ? m[2] : remoteJobId;
      if (config.error) return { ok: false, error: config.error };

      try {
        const response = await fetchImpl(
          endpoint(config, `/api/jobs/${encodeURIComponent(realJobId)}`),
          {
            method: 'GET',
            redirect: 'error',
            headers: headers(config),
            signal: AbortSignal.timeout(15000)
          }
        );

        if (response.status !== 200) {
          return { ok: false, error: 'Worker status request failed' };
        }

        const result = await response.json();

        if (
          !result ||
          !['queued', 'running', 'completed', 'failed'].includes(result.status) ||
          !Number.isInteger(result.progress) ||
          result.progress < 0 ||
          result.progress > 100 ||
          (result.status === 'queued' && result.progress !== 0) ||
          (result.status === 'running' &&
            (result.progress < 1 || result.progress > 99)) ||
          (result.status === 'completed' && result.progress !== 100)
        ) {
          return { ok: false, error: 'Invalid worker status response' };
        }

        return {
          ok: true,
          status: result.status,
          progress: result.progress,
          stage: typeof result.stage === 'string'
            ? result.stage.slice(0, 100)
            : result.status,
          error: result.status === 'failed' &&
            typeof result.error === 'string'
              ? result.error.slice(0, 300)
              : null
        };
      } catch {
        return { ok: false, error: 'Worker status is unavailable' };
      }
    },

    async downloadAudio({ remoteJobId, destinationPath }) {
      if (
        typeof remoteJobId !== 'string' ||
        !JOB_ID_PATTERN.test(remoteJobId) ||
        typeof destinationPath !== 'string' ||
        !path.isAbsolute(destinationPath)
      ) {
        return { ok: false, error: 'Invalid audio download destination' };
      }

      const m = /^gpu([12])_(.+)$/.exec(remoteJobId);
      const config = configuration(m ? Number(m[1]) : 1);
      const realJobId = m ? m[2] : remoteJobId;
      if (config.error) return { ok: false, error: config.error };

      let temporaryPath = null;
      let finalPath = destinationPath;
      let finalArtifactCreated = false;

      try {
        const response = await fetchImpl(
          endpoint(
            config,
            `/api/jobs/${encodeURIComponent(realJobId)}/audio`
          ),
          {
            method: 'GET',
            redirect: 'error',
            headers: headers(config),
            signal: AbortSignal.timeout(120000)
          }
        );

        if (response.status !== 200 || !response.body) {
          return { ok: false, error: 'Worker audio is not available' };
        }

        const contentType = (response.headers.get('content-type') || '')
          .split(';')[0].trim().toLowerCase();

        const extension = contentType === 'audio/wav'
          ? '.wav'
          : contentType === 'audio/mpeg'
            ? '.mp3'
            : null;

        const requestedExtension = path.extname(destinationPath).toLowerCase();

        if (!extension || (requestedExtension && requestedExtension !== extension)) {
          return { ok: false, error: 'Unsupported worker audio format' };
        }

        // An extensionless destination lets the verified Content-Type choose
        // the final filename. Explicit .wav/.mp3 destinations remain supported.
        finalPath = requestedExtension ? destinationPath : destinationPath + extension;
        temporaryPath = finalPath + '.' + randomUUID() + '.part';

        const declaredLength = Number(response.headers.get('content-length'));
        if (
          Number.isFinite(declaredLength) &&
          declaredLength > MAX_AUDIO_BYTES
        ) {
          return { ok: false, error: 'Worker audio exceeds size limit' };
        }

        let sizeBytes = 0;
        const limiter = new Transform({
          transform(chunk, encoding, callback) {
            sizeBytes += chunk.length;
            if (sizeBytes > MAX_AUDIO_BYTES) {
              callback(new Error('Worker audio exceeds size limit'));
              return;
            }
            callback(null, chunk);
          }
        });

        await pipeline(
          Readable.fromWeb(response.body),
          limiter,
          fs.createWriteStream(temporaryPath, {
            flags: 'wx',
            mode: 0o600
          })
        );

        if (sizeBytes <= 0) {
          throw new Error('Worker returned an empty audio file');
        }

        // COPYFILE_EXCL refuses to overwrite an existing artifact.
        // This works on Android/Termux filesystems where hard links may be denied.
        await fs.promises.copyFile(
          temporaryPath,
          finalPath,
          fs.constants.COPYFILE_EXCL
        );
        finalArtifactCreated = true;
        await fs.promises.unlink(temporaryPath);

        return {
          ok: true,
          path: finalPath,
          sizeBytes,
          contentType,
          extension
        };
      } catch {
        // Remove only an artifact successfully created by this operation.
        // COPYFILE_EXCL ensures a pre-existing destination is never overwritten.
        if (finalArtifactCreated) {
          try {
            await fs.promises.rm(finalPath, { force: true });
          } catch {}
        }

        return {
          ok: false,
          error: 'Worker audio download failed'
        };
      } finally {
        if (temporaryPath) {
          try {
            await fs.promises.rm(temporaryPath, { force: true });
          } catch {}
        }
      }
    }
  };
}

module.exports = { createRemoteJobProvider };
