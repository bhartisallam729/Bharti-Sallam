'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { validateAudioFile } = require('./audio-validator.js');

function isInside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative !== '' &&
    relative !== '..' &&
    !relative.startsWith('..' + path.sep) &&
    !path.isAbsolute(relative);
}

function createJobCompletionService({
  jobManager,
  outputDirectory,
  audioValidator = validateAudioFile,
  validatorOptions = {}
} = {}) {
  if (!jobManager ||
      typeof jobManager.getForUser !== 'function' ||
      typeof jobManager.updateForUser !== 'function') {
    throw new TypeError('A valid jobManager is required');
  }

  if (typeof outputDirectory !== 'string' || !outputDirectory.trim()) {
    throw new TypeError('A valid outputDirectory is required');
  }

  if (typeof audioValidator !== 'function') {
    throw new TypeError('A valid audioValidator is required');
  }

  async function complete({ jobId, userId, artifactPath } = {}) {
    if (typeof jobId !== 'string' || !jobId ||
        typeof userId !== 'string' || !userId ||
        typeof artifactPath !== 'string' || !artifactPath) {
      throw new TypeError('jobId, userId and artifactPath are required');
    }

    const job = jobManager.getForUser(jobId, userId);
    if (!job) throw new Error('Job not found');

    if (job.status !== 'running') {
      throw new Error('Only running jobs can be completed');
    }

    if (!Number.isInteger(job.durationMinutes) ||
        job.durationMinutes < 1 || job.durationMinutes > 30) {
      throw new Error('Job has an invalid requested duration');
    }

    const root = fs.realpathSync(outputDirectory);
    const requested = path.resolve(artifactPath);
    const initial = fs.lstatSync(requested);

    if (initial.isSymbolicLink() || !initial.isFile() || initial.size <= 0) {
      throw new Error('Audio must be a non-empty regular non-symlink file');
    }

    const realPath = fs.realpathSync(requested);
    if (!isInside(root, realPath)) {
      throw new Error('Audio must be inside the approved output directory');
    }

    const validated = await audioValidator(realPath, {
      ...validatorOptions,
      expectedDurationMinutes: job.durationMinutes
    });

    if (!validated || validated.valid !== true ||
        validated.path !== realPath) {
      throw new Error('Audio validator did not confirm this exact file');
    }

    const after = fs.lstatSync(requested);
    if (after.isSymbolicLink() ||
        !after.isFile() ||
        after.dev !== initial.dev ||
        after.ino !== initial.ino ||
        after.size !== initial.size) {
      throw new Error('Audio file changed during completion validation');
    }

    const latest = jobManager.getForUser(jobId, userId);
    if (!latest || latest.status !== 'running') {
      throw new Error('Job is no longer eligible for completion');
    }

    const completed = jobManager.updateForUser(jobId, userId, {
      status: 'completed',
      progress: 100,
      stage: 'audio_validated',
      artifact: { path: realPath }
    });

    if (!completed || completed.status !== 'completed') {
      throw new Error('Job completion was not accepted');
    }

    return completed;
  }

  return Object.freeze({ complete });
}

module.exports = { createJobCompletionService };
