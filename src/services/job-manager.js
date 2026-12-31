'use strict';

const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const STATUSES = new Set(['queued', 'running', 'completed', 'failed']);

const TRANSITIONS = {
  queued: new Set(['running', 'failed']),
  running: new Set(['completed', 'failed']),
  completed: new Set(),
  failed: new Set()
};


function isWithinDirectory(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative !== '' &&
    relative !== '..' &&
    !relative.startsWith('..' + path.sep) &&
    !path.isAbsolute(relative);
}

function validateAudioArtifact(candidatePath, outputDirectory) {
  if (typeof candidatePath !== 'string' || !candidatePath.trim()) {
    throw new Error('A valid audio artifact path is required');
  }

  const outputRoot = fs.realpathSync(outputDirectory);
  const resolvedPath = path.resolve(candidatePath);
  const linkStat = fs.lstatSync(resolvedPath);

  if (linkStat.isSymbolicLink() || !linkStat.isFile()) {
    throw new Error('Audio artifact must be a regular non-symlink file');
  }

  const realPath = fs.realpathSync(resolvedPath);
  if (!isWithinDirectory(outputRoot, realPath)) {
    throw new Error('Audio artifact must be inside the approved output directory');
  }

  const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0);
  const fd = fs.openSync(resolvedPath, flags);

  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.dev !== linkStat.dev ||
        stat.ino !== linkStat.ino || stat.size <= 0) {
      throw new Error('Audio artifact changed or is not a valid regular file');
    }

    const header = Buffer.alloc(Math.min(stat.size, 65536));
    const count = fs.readSync(fd, header, 0, header.length, 0);
    const data = header.subarray(0, count);
    const extension = path.extname(realPath).toLowerCase();
    let valid = false;

    if (extension === '.wav' && data.length >= 46 &&
        data.toString('ascii', 0, 4) === 'RIFF' &&
        data.toString('ascii', 8, 12) === 'WAVE' &&
        data.readUInt32LE(4) + 8 <= stat.size) {
      const fmt = data.indexOf(Buffer.from('fmt '), 12);
      const chunk = data.indexOf(Buffer.from('data'), 12);
      if (fmt >= 12 && chunk >= 12 && chunk + 8 <= data.length) {
        const bytes = data.readUInt32LE(chunk + 4);
        valid = bytes > 0 && bytes <= stat.size - chunk - 8;
      }
    } else if (extension === '.mp3' && data.length >= 4) {
      for (let i = 0; i <= data.length - 4; i++) {
        const x = data[i], y = data[i + 1], z = data[i + 2];
        if (x === 0xff && (y & 0xe0) === 0xe0 &&
            ((y >> 1) & 3) !== 0 &&
            ((z >> 4) & 15) !== 0 &&
            ((z >> 4) & 15) !== 15 &&
            ((z >> 2) & 3) !== 3) {
          valid = true;
          break;
        }
      }
    }

    if (!valid) {
      throw new Error('Audio artifact has an invalid or unsupported audio signature');
    }
    return { path: realPath, sizeBytes: stat.size };
  } finally {
    fs.closeSync(fd);
  }
}

function createJobManager({
  idFactory = randomUUID,
  clock = () => new Date(),
  filePath = null,
  outputDirectory = path.resolve(process.cwd(), 'exports')
} = {}) {
  const jobs = new Map();

  function snapshot(job) {
    return structuredClone(job);
  }

  function persist(candidate) {
    if (!filePath) return;

    const directory = path.dirname(filePath);
    fs.mkdirSync(directory, { recursive: true, mode: 0o700 });

    const temporary = filePath + '.' + randomUUID() + '.tmp';

    try {
      fs.writeFileSync(
        temporary,
        JSON.stringify([...candidate.values()]),
        { encoding: 'utf8', mode: 0o600, flag: 'wx' }
      );
      fs.chmodSync(temporary, 0o600);
      fs.renameSync(temporary, filePath);
    } finally {
      try {
        fs.rmSync(temporary, { force: true });
      } catch {}
    }
  }

  function load() {
    if (!filePath) return;

    let before;
    try {
      before = fs.lstatSync(filePath);
    } catch (error) {
      if (error.code === 'ENOENT') return;
      throw new Error('Job database is unreadable; refusing unsafe startup');
    }

    let fd;
    let parsed;
    try {
      if (
        before.isSymbolicLink() ||
        !before.isFile() ||
        (before.mode & 0o077) !== 0
      ) {
        throw new Error('Unsafe job database file');
      }

      const noFollow = fs.constants.O_NOFOLLOW;
      if (typeof noFollow !== 'number') {
        throw new Error('O_NOFOLLOW is unavailable');
      }

      fd = fs.openSync(filePath, fs.constants.O_RDONLY | noFollow);
      const opened = fs.fstatSync(fd);

      if (
        !opened.isFile() ||
        opened.dev !== before.dev ||
        opened.ino !== before.ino ||
        (opened.mode & 0o077) !== 0 ||
        opened.size > 16 * 1024 * 1024
      ) {
        throw new Error('Job database changed or exceeded its size limit');
      }

      parsed = JSON.parse(fs.readFileSync(fd, 'utf8'));
    } catch (error) {
      throw new Error('Job database is unreadable; refusing unsafe startup');
    } finally {
      if (fd !== undefined) fs.closeSync(fd);
    }

    if (!Array.isArray(parsed) || parsed.length > 10000) {
      throw new Error('Job database has an invalid format or size');
    }

    const allowedKeys = new Set([
      'id', 'userId', 'songName', 'durationMinutes', 'engine',
      'remoteJobId', 'status', 'progress', 'stage', 'artifact',
      'error', 'createdAt', 'updatedAt'
    ]);

    for (const job of parsed) {
      const validDate = value =>
        typeof value === 'string' &&
        Number.isFinite(Date.parse(value)) &&
        new Date(value).toISOString() === value;

      const validArtifact = job && (
        job.artifact === null ||
        (
          typeof job.artifact === 'object' &&
          !Array.isArray(job.artifact) &&
          typeof job.artifact.path === 'string' &&
          path.isAbsolute(job.artifact.path) &&
          Number.isSafeInteger(job.artifact.sizeBytes) &&
          job.artifact.sizeBytes > 0
        )
      );

      const keysValid = job && typeof job === 'object' &&
        !Array.isArray(job) &&
        Object.keys(job).every(key => allowedKeys.has(key)) &&
        Object.keys(job).length === allowedKeys.size;

      if (
        !keysValid ||
        typeof job.id !== 'string' ||
        !/^[A-Za-z0-9_-]{1,128}$/.test(job.id) ||
        typeof job.userId !== 'string' ||
        !job.userId.trim() ||
        job.userId.length > 256 ||
        typeof job.songName !== 'string' ||
        job.songName.length > 80 ||
        !Number.isInteger(job.durationMinutes) ||
        job.durationMinutes < 1 ||
        job.durationMinutes > 60 ||
        !['auto', 'ace-step', 'soulx-singer', 'hybrid'].includes(job.engine) ||
        !(
          job.remoteJobId === null ||
          (
            typeof job.remoteJobId === 'string' &&
            /^[A-Za-z0-9_-]{1,128}$/.test(job.remoteJobId)
          )
        ) ||
        !STATUSES.has(job.status) ||
        !Number.isInteger(job.progress) ||
        job.progress < 0 ||
        job.progress > 100 ||
        typeof job.stage !== 'string' ||
        job.stage.length > 100 ||
        /[\u0000-\u001f\u007f]/u.test(job.stage) ||
        !validArtifact ||
        !(job.error === null || (
          typeof job.error === 'string' && job.error.length <= 500
        )) ||
        !validDate(job.createdAt) ||
        !validDate(job.updatedAt) ||
        (job.status === 'queued' && job.progress !== 0) ||
        (job.status === 'running' &&
          (job.progress < 1 || job.progress > 99)) ||
        (job.status === 'completed' &&
          (job.progress !== 100 || job.artifact === null)) ||
        (job.status === 'failed' &&
          (typeof job.error !== 'string' || !job.error.trim())) ||
        jobs.has(job.id)
      ) {
        throw new Error('Job database contains an invalid record');
      }
      jobs.set(job.id, job);
    }
  }

  load();

  function commit(candidate) {
    persist(candidate);
    jobs.clear();
    for (const [id, job] of candidate) jobs.set(id, job);
  }

  function create({ userId, request, engine = 'auto', remoteJobId = null }) {
    // DURATION_GUARD
    if(!request||!Number.isInteger(request.durationMinutes)||request.durationMinutes<1||request.durationMinutes>30)
      throw new Error('Duration invalid: durationMinutes must be 1-30');
    if(remoteJobId!==null&&remoteJobId!==undefined&&
       (typeof remoteJobId!=='string'||!remoteJobId||remoteJobId.length>128||!/^[A-Za-z0-9._-]+$/.test(remoteJobId)))
      throw new Error('remoteJobId invalid');

    if (typeof userId !== 'string' || !userId.trim()) {
      throw new TypeError('A valid userId is required');
    }
    if (!request || typeof request !== 'object' || Array.isArray(request)) {
      throw new TypeError('A valid request is required');
    }
    if (!['auto', 'ace-step', 'soulx-singer', 'hybrid'].includes(engine)) {
      throw new TypeError('Unsupported engine');
    }
    if (
      !Number.isInteger(request.durationMinutes) ||
      request.durationMinutes < 1 ||
      request.durationMinutes > 60
    ) {
      throw new TypeError('Duration must be an integer from 1 to 60 minutes');
    }
    if (
      remoteJobId !== null &&
      (
        typeof remoteJobId !== 'string' ||
        !/^[A-Za-z0-9_-]{1,128}$/.test(remoteJobId)
      )
    ) {
      throw new TypeError('Invalid remoteJobId');
    }
    if (userId.length > 256) {
      throw new TypeError('userId is too long');
    }

    const now = clock().toISOString();
    const id = idFactory();

    if (jobs.has(id)) throw new Error('Duplicate job ID');

    const job = {
      id,
      userId,
      songName: String(request.songName || '').slice(0, 80),
      durationMinutes: request.durationMinutes,
      engine,
      remoteJobId,
      status: 'queued',
      progress: 0,
      stage: 'accepted',
      artifact: null,
      error: null,
      createdAt: now,
      updatedAt: now
    };

    const candidate = new Map(jobs);
    candidate.set(id, job);
    commit(candidate);
    return snapshot(job);
  }

  function getForUser(id, userId) {
    const job = jobs.get(id);
    if (!job || job.userId !== userId) return null;
    return snapshot(job);
  }

  function listForUser(userId) {
    return [...jobs.values()]
      .filter(job => job.userId === userId)
      .map(snapshot);
  }

  function updateForUser(id, userId, update) {
    const current = jobs.get(id);
    if (!current || current.userId !== userId) return null;

    if (!update || typeof update !== 'object' || Array.isArray(update)) {
      throw new TypeError('A valid update is required');
    }

    const nextStatus = update.status ?? current.status;

    if (!STATUSES.has(nextStatus)) {
      throw new TypeError('Invalid job status');
    }

    if (
      nextStatus !== current.status &&
      !TRANSITIONS[current.status].has(nextStatus)
    ) {
      throw new Error(`Invalid job transition: ${current.status} -> ${nextStatus}`);
    }

    let progress = update.progress ?? current.progress;

    if (!Number.isInteger(progress) || progress < 0 || progress > 100) {
      throw new TypeError('Progress must be an integer from 0 to 100');
    }
    if (progress < current.progress) {
      throw new Error('Job progress cannot move backwards');
    }
    if (nextStatus === 'queued' && progress !== 0) {
      throw new Error('Queued jobs must have zero progress');
    }
    if (nextStatus === 'running' && (progress < 1 || progress > 99)) {
      throw new Error('Running jobs must have progress from 1 to 99');
    }

    let artifact = current.artifact;

    if (nextStatus === 'completed') {
      if (!update.artifact || typeof update.artifact.path !== 'string') {
        throw new Error('A real output file is required before completion');
      }

      artifact = validateAudioArtifact(
        update.artifact.path,
        outputDirectory
      );
      progress = 100;
    }

    let error = current.error;

    if (nextStatus === 'failed') {
      if (typeof update.error !== 'string' || !update.error.trim()) {
        throw new Error('A failure reason is required');
      }
      error = update.error.trim().slice(0, 500);
    }

    const updated = {
      ...current,
      status: nextStatus,
      progress,
      stage: typeof update.stage === 'string'
        ? update.stage.slice(0, 100)
        : current.stage,
      artifact,
      error,
      updatedAt: clock().toISOString()
    };

    const candidate = new Map(jobs);
    candidate.set(id, updated);
    commit(candidate);
    return snapshot(updated);
  }

  return Object.freeze({
    create,
    getForUser,
    listForUser,
    updateForUser
  });
}

module.exports = { createJobManager };
