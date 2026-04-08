const fs = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const path = require('path');
const https = require('https');
const { spawn } = require('child_process');

const JSON_ONLY = process.argv.includes('--json-only') || process.env.ACOUSTID_JSON_ONLY === '1';
const ACOUSTID_API_KEY = process.env.ACOUSTID_API_KEY || 'cMGHrkOUyA';

function log(...args) {
  if (!JSON_ONLY) {
    console.log(...args);
  }
}

function resolveFpcalcPath() {
  const envPath = process.env.FPCALC_BINARY_PATH;
  if (envPath) return envPath;

  const exe = process.platform === 'win32' ? 'fpcalc.exe' : 'fpcalc';
  const repoLocalPath = path.resolve(__dirname, 'bin', exe);
  if (fs.existsSync(repoLocalPath)) return repoLocalPath;

  const commonPaths = process.platform === 'win32'
    ? [path.resolve(process.env.ProgramFiles || 'C:\\Program Files', 'Chromaprint', exe)]
    : ['/usr/bin/fpcalc', '/usr/local/bin/fpcalc'];

  const discoveredPath = commonPaths.find((candidate) => fs.existsSync(candidate));
  return discoveredPath || repoLocalPath;
}

function resolveFfmpegPath() {
  const envPath = process.env.FFMPEG_BINARY_PATH;
  if (envPath) return envPath;

  const commonPaths = process.platform === 'win32'
    ? ['ffmpeg.exe']
    : ['/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg', 'ffmpeg'];

  return commonPaths.find((candidate) => candidate.includes(path.sep) ? fs.existsSync(candidate) : true) || 'ffmpeg';
}

function ensureLocalBinary(filePath, label) {
  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error(`${label} binary not found at ${filePath}`);
  }
}

function runFfmpegNormalize(inputPath, outputPath) {
  const ffmpegPath = resolveFfmpegPath();

  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath, [
      '-y',
      '-i',
      inputPath,
      '-ac',
      '1',
      '-ar',
      '44100',
      '-vn',
      outputPath,
    ]);

    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('error', (error) => {
      reject(new Error(`ffmpeg binary "${ffmpegPath}" could not be started: ${error.message}`));
    });
    child.on('close', (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(`ffmpeg normalization failed with code ${code}: ${stderr}`));
    });
  });
}

function calculateFingerprint(audioPath, fpcalcPath) {
  ensureLocalBinary(fpcalcPath, 'fpcalc');

  return new Promise((resolve, reject) => {
    const child = spawn(fpcalcPath, ['-json', audioPath]);

    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('error', (error) => {
      reject(new Error(`fpcalc binary "${fpcalcPath}" could not be started: ${error.message}`));
    });
    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`fpcalc failed with code ${code}: ${stderr}`));
        return;
      }

      try {
        const payload = JSON.parse(stdout);
        if (!payload.fingerprint || !payload.duration) {
          reject(new Error(`fpcalc returned incomplete output: ${stdout}`));
          return;
        }
        resolve({ duration: payload.duration, fingerprint: payload.fingerprint });
      } catch (error) {
        reject(new Error(`fpcalc returned invalid JSON: ${stdout || error.message}`));
      }
    });
  });
}

function acoustidLookup({ duration, fingerprint }) {
  if (!ACOUSTID_API_KEY) {
    throw new Error('Missing ACOUSTID_API_KEY');
  }

  const normalizedDuration = Number(duration);
  if (!Number.isFinite(normalizedDuration) || normalizedDuration <= 0) {
    throw new Error(`Invalid AcoustID duration: ${duration}`);
  }
  if (!fingerprint || typeof fingerprint !== 'string') {
    throw new Error('Invalid AcoustID fingerprint');
  }

  const params = new URLSearchParams({
    client: ACOUSTID_API_KEY,
    duration: String(Math.round(normalizedDuration)),
    fingerprint,
    meta: 'recordings releases tracks',
    format: 'json',
  });

  return new Promise((resolve, reject) => {
    const body = params.toString();
    const req = https.request('https://api.acoustid.org/v2/lookup', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(body),
      },
    }, (res) => {
      let body = '';
      res.on('data', (chunk) => {
        body += chunk.toString();
      });
      res.on('end', () => {
        if (res.statusCode && res.statusCode >= 400) {
          reject(new Error(`AcoustID lookup failed with status ${res.statusCode}: ${body}`));
          return;
        }

        try {
          resolve(JSON.parse(body));
        } catch (error) {
          reject(error);
        }
      });
    });

    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

function evaluateAcoustid(payload) {
  for (const result of payload.results || []) {
    const score = Number(result.score || 0);
    if (score > 0.8) {
      const recording = (result.recordings || [])[0] || {};
      const title = recording.title || 'known commercial recording';
      const artists = (recording.artists || []).map((artist) => artist.name).filter(Boolean).join(', ');
      return {
        passed: false,
        reason: `Copyright Match (AcoustID): ${artists ? `${title} by ${artists}` : title} (score ${score.toFixed(2)})`,
        score,
      };
    }
  }

  return { passed: true, reason: null };
}

async function runAcoustidProbe(audioFilePath) {
  if (!audioFilePath || !fs.existsSync(audioFilePath)) {
    throw new Error(`Audio file not found: ${audioFilePath}`);
  }

  const fpcalcPath = resolveFpcalcPath();
  const tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'trb-acoustid-'));
  const normalizedPath = path.join(tempDir, 'normalized.wav');

  try {
    log(`Normalizing audio with ${resolveFfmpegPath()}...`);
    await runFfmpegNormalize(audioFilePath, normalizedPath);

    log(`Generating fingerprint with ${fpcalcPath}...`);
    const fingerprint = await calculateFingerprint(normalizedPath, fpcalcPath);

    log('Looking up fingerprint with AcoustID...');
    const payload = await acoustidLookup(fingerprint);
    return {
      ...evaluateAcoustid(payload),
      raw: payload,
    };
  } finally {
    await fsp.rm(tempDir, { recursive: true, force: true });
  }
}

async function main() {
  const audioFilePath = process.argv[2];
  if (!audioFilePath) {
    console.error('Usage: node tools/acoustid-probe.js /absolute/path/to/audio.wav');
    process.exitCode = 1;
    return;
  }

  try {
    const result = await runAcoustidProbe(audioFilePath);
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  runAcoustidProbe,
  resolveFpcalcPath,
};
