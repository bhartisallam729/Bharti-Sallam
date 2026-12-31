'use strict';

const fs = require('node:fs');
const path = require('node:path');

function createJobPollingService({
  jobManager,
  workerProvider,
  completionService,
  outputDirectory
} = {}) {
  if (!jobManager || !workerProvider || !completionService) {
    throw new TypeError('Job polling dependencies are required');
  }

  if (typeof outputDirectory !== 'string' || !outputDirectory.trim()) {
    throw new TypeError('A valid output directory is required');
  }

  const inFlight = new Map();

  function currentJob(jobId, userId) {
    return jobManager.getForUser(jobId, userId);
  }

  function failJob(jobId, userId, message) {
    const latest = currentJob(jobId, userId);
    if (!latest || !['queued', 'running'].includes(latest.status)) {
      return latest;
    }

    return jobManager.updateForUser(jobId, userId, {
      status: 'failed',
      error: message,
      stage: 'failed'
    });
  }

  function safeStage(value, fallback) {
    if (typeof value !== 'string') return fallback;
    const stage = value.trim();
    if (!stage || stage.length > 100 ||
        /[\u0000-\u001f\u007f]/u.test(stage)) {
      return fallback;
    }
    return stage;
  }

  async function refreshOnce(jobId, userId) {
    let job = currentJob(jobId, userId);
    if (!job || ['completed', 'failed'].includes(job.status)) return job;

    if (!job.remoteJobId ||
        typeof workerProvider.getStatus !== 'function') {
      return job;
    }

    let remote;
    try {
      remote = await workerProvider.getStatus({
        remoteJobId: job.remoteJobId
      });
    } catch {
      return currentJob(jobId, userId);
    }

    if (!remote || remote.ok !== true) {
      return currentJob(jobId, userId);
    }

    job = currentJob(jobId, userId);
    if (!job || ['completed', 'failed'].includes(job.status)) return job;

    if (remote.status === 'queued') {
      return job;
    }

    if (remote.status === 'running') {
      const progress = Number.isInteger(remote.progress)
        ? Math.max(job.progress, Math.min(99, Math.max(1, remote.progress)))
        : Math.max(job.progress, 1);

      return jobManager.updateForUser(jobId, userId, {
        status: 'running',
        progress,
        stage: safeStage(remote.stage, 'processing')
      });
    }

    if (remote.status === 'failed') {
      return failJob(
        jobId,
        userId,
        'GPU Worker ने generation असफल बताई।'
      );
    }

    if (remote.status !== 'completed') {
      return job;
    }

    let downloadedPath = null;

    try {
      if (job.status === 'queued') {
        job = jobManager.updateForUser(jobId, userId, {
          status: 'running',
          progress: 99,
          stage: 'verifying_audio'
        });
      } else {
        job = jobManager.updateForUser(jobId, userId, {
          status: 'running',
          progress: Math.max(99, job.progress),
          stage: 'verifying_audio'
        });
      }

      await fs.promises.mkdir(outputDirectory, {
        recursive: true,
        mode: 0o700
      });

      const root = await fs.promises.realpath(outputDirectory);
      const destinationPath = path.join(root, job.id);

      if (typeof workerProvider.downloadAudio !== 'function') {
        throw new Error('Audio download provider unavailable');
      }

      const result = await workerProvider.downloadAudio({
        remoteJobId: job.remoteJobId,
        destinationPath
      });

      if (!result || result.ok !== true ||
          typeof result.path !== 'string') {
        throw new Error('Audio download failed');
      }

      downloadedPath = path.resolve(result.path);

      if (path.dirname(downloadedPath) !== root ||
          !['.wav', '.mp3'].includes(path.extname(downloadedPath).toLowerCase())) {
        throw new Error('Downloaded artifact path is invalid');
      }

      const stat = await fs.promises.lstat(downloadedPath);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size <= 0) {
        throw new Error('Downloaded artifact is not a regular file');
      }

      const completed = await completionService.complete({
        jobId,
        userId,
        artifactPath: downloadedPath
      });

      if (!completed || completed.status !== 'completed') {
        throw new Error('Audio validation did not complete the job');
      }

      return completed;
    } catch {
      const latest = currentJob(jobId, userId);

      // A completion may already have been committed before a later
      // service error. Never remove an artifact referenced by a completed job.
      if (downloadedPath && (!latest || latest.status !== 'completed')) {
        try {
          const current = currentJob(jobId, userId);
          if (!current || current.status !== 'completed') {
            const root = await fs.promises.realpath(outputDirectory);
            if (path.dirname(downloadedPath) === root) {
              const stat = await fs.promises.lstat(downloadedPath);
              if (stat.isFile() && !stat.isSymbolicLink()) {
                await fs.promises.unlink(downloadedPath);
              }
            }
          }
        } catch {}
      }

      if (latest && ['queued', 'running'].includes(latest.status)) {
        return failJob(
          jobId,
          userId,
          'Audio download या verification असफल हुआ। गाना तैयार नहीं माना गया।'
        );
      }

      return latest;
    }
  }

  async function refresh({ jobId, userId } = {}) {
    if (typeof jobId !== 'string' || !jobId ||
        typeof userId !== 'string' || !userId) {
      throw new TypeError('Valid job and user IDs are required');
    }

    const key = `${userId}:${jobId}`;
    const existing = inFlight.get(key);
    if (existing) return existing;

    const pending = refreshOnce(jobId, userId);
    inFlight.set(key, pending);

    try {
      return await pending;
    } finally {
      if (inFlight.get(key) === pending) inFlight.delete(key);
    }
  }

  return Object.freeze({ refresh });
}

module.exports = { createJobPollingService };
