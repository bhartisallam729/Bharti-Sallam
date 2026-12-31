'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

function run(command, args, timeoutMs, maxOutput = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    });

    let stdout = '';
    let stderr = '';
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let settled = false;

    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish(new Error(`${command} validation timed out`));
    }, timeoutMs);

    function finish(error, result) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve(result);
    }

    child.stdout.on('data', chunk => {
      if (stdoutBytes + chunk.length > maxOutput) {
        child.kill('SIGKILL');
        finish(new Error(`${command} output limit exceeded`));
        return;
      }
      stdoutBytes += chunk.length;
      stdout += chunk.toString();
    });

    child.stderr.on('data', chunk => {
      if (stderrBytes + chunk.length > maxOutput) {
        child.kill('SIGKILL');
        finish(new Error(`${command} output limit exceeded`));
        return;
      }
      stderrBytes += chunk.length;
      stderr += chunk.toString();
    });

    child.on('error', error => finish(error));
    child.on('close', code => {
      if (code !== 0) {
        finish(new Error(`${command} failed: ${stderr.slice(-2000)}`));
      } else {
        finish(null, { stdout, stderr });
      }
    });
  });
}

async function validateAudioFile(filePath, options = {}) {
  const {
    ffprobePath = 'ffprobe',
    ffmpegPath = 'ffmpeg',
    expectedDurationMinutes = 30,
    timeoutMs = 10 * 60 * 1000,
    maxAudioBytes = 1024 * 1024 * 1024
  } = options;

  if (!Number.isInteger(expectedDurationMinutes) ||
      expectedDurationMinutes < 1 ||
      expectedDurationMinutes > 30) {
    throw new TypeError('Expected duration must be 1–30 minutes');
  }

  if (!Number.isSafeInteger(maxAudioBytes) || maxAudioBytes <= 0) {
    throw new TypeError('Maximum audio size must be a positive safe integer');
  }

  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1000 ||
      timeoutMs > 10 * 60 * 1000) {
    throw new TypeError('Audio validation timeout must be 1000–600000 ms');
  }

  for (const [name, value] of [
    ['FFprobe', ffprobePath],
    ['FFmpeg', ffmpegPath]
  ]) {
    if (typeof value !== 'string' || !value.trim() ||
        /[\u0000-\u001f\u007f]/u.test(value)) {
      throw new TypeError(`${name} path must be a non-empty safe string`);
    }
  }

  if (typeof filePath !== 'string' || !filePath.trim()) {
    throw new TypeError('A valid audio file path is required');
  }

  const resolved = path.resolve(filePath);
  const before = fs.lstatSync(resolved);

  if (before.isSymbolicLink() || !before.isFile() || before.size <= 0) {
    throw new Error('Audio must be a non-empty regular non-symlink file');
  }

  if (before.size > maxAudioBytes) {
    throw new Error('Audio exceeds maximum allowed file size');
  }

  const realPath = fs.realpathSync(resolved);
  const probe = await run(ffprobePath, [
    '-v', 'error',
    '-show_entries',
    'format=format_name,duration:stream=codec_type,codec_name,sample_rate',
    '-of', 'json',
    realPath
  ], Math.min(timeoutMs, 60_000));

  let metadata;
  try {
    metadata = JSON.parse(probe.stdout);
  } catch {
    throw new Error('FFprobe returned invalid metadata');
  }

  const audioStreams = (metadata.streams || [])
    .filter(stream => stream.codec_type === 'audio');

  const duration = Number(metadata.format?.duration);
  const format = String(metadata.format?.format_name || '');

  if (
    audioStreams.length === 0 ||
    !Number.isFinite(duration) ||
    duration <= 0 ||
    !format
  ) {
    throw new Error('No valid audio stream or duration found');
  }

  const supportedFormats = format
    .split(',')
    .map(item => item.trim().toLowerCase());

  if (!supportedFormats.some(item => item === 'wav' || item === 'mp3')) {
    throw new Error('Unsupported audio format; only WAV and MP3 are allowed');
  }

  // Allow at most 5% duration tolerance in either direction.
  const expectedDurationSeconds = expectedDurationMinutes * 60;
  const minimumDurationSeconds = expectedDurationSeconds * 0.95;
  const maximumDurationSeconds = expectedDurationSeconds * 1.05;

  if (duration < minimumDurationSeconds) {
    throw new Error('Audio is shorter than requested duration limit');
  }

  if (duration > maximumDurationSeconds) {
    throw new Error('Audio exceeds requested duration limit');
  }

  const afterProbe = fs.lstatSync(resolved);
  if (afterProbe.isSymbolicLink() ||
      afterProbe.dev !== before.dev ||
      afterProbe.ino !== before.ino ||
      afterProbe.size !== before.size) {
    throw new Error('Audio file changed during validation');
  }

  await run(ffmpegPath, [
    '-v', 'error',
    '-xerror',
    '-i', realPath,
    '-map', '0:a:0',
    '-f', 'null',
    '-'
  ], timeoutMs);

  const afterDecode = fs.lstatSync(resolved);
  if (afterDecode.isSymbolicLink() ||
      afterDecode.dev !== before.dev ||
      afterDecode.ino !== before.ino ||
      afterDecode.size !== before.size) {
    throw new Error('Audio file changed during decoding');
  }

  return {
    valid: true,
    path: realPath,
    sizeBytes: before.size,
    durationSeconds: duration,
    format,
    codecs: audioStreams.map(stream => stream.codec_name),
    sampleRates: audioStreams.map(stream => stream.sample_rate)
  };
}

module.exports = { validateAudioFile };
