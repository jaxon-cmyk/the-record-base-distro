const fs = require('fs');
const fsp = require('fs/promises');
const http = require('http');
const path = require('path');
const { google } = require('googleapis');

const SCOPES = ['https://www.googleapis.com/auth/youtube.force-ssl'];
const DEFAULT_WAIT_MS = 120_000;
const DEFAULT_INSPECTION_RETRIES = Number(process.env.YT_PROBE_INSPECTION_RETRIES || 4);
const DEFAULT_INSPECTION_RETRY_DELAY_MS = Number(process.env.YT_PROBE_INSPECTION_RETRY_DELAY_MS || 30_000);
const DEFAULT_CREDENTIALS_PATH =
  process.env.YT_CREDENTIALS_PATH || path.resolve(__dirname, '..', 'backend', 'credentials.json');
const DEFAULT_TOKEN_PATH =
  process.env.YT_TOKEN_PATH || path.resolve(__dirname, '..', 'backend', 'token.json');
const DEFAULT_REDIRECT_URI = process.env.YT_OAUTH_REDIRECT_URI || 'http://127.0.0.1:3005/oauth2callback';
const JSON_ONLY = process.argv.includes('--json-only') || process.env.YT_PROBE_JSON_ONLY === '1';

function log(...args) {
  if (!JSON_ONLY) {
    console.log(...args);
  }
}

function ensureFileExists(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`File not found: ${filePath}`);
  }
}

async function loadCredentials(credentialsPath = DEFAULT_CREDENTIALS_PATH) {
  const raw = await fsp.readFile(credentialsPath, 'utf8');
  const parsed = JSON.parse(raw);
  const config = parsed.installed || parsed.web;

  if (!config?.client_id || !config?.client_secret) {
    throw new Error('Invalid Google OAuth credentials file. Expected "web" or "installed" client config.');
  }

  return config;
}

async function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createOAuthClient(config) {
  const redirectUri = (config.redirect_uris && config.redirect_uris[0]) || DEFAULT_REDIRECT_URI;
  return new google.auth.OAuth2(config.client_id, config.client_secret, redirectUri);
}

async function saveToken(tokenPath, tokens) {
  await fsp.mkdir(path.dirname(tokenPath), { recursive: true });
  await fsp.writeFile(tokenPath, JSON.stringify(tokens, null, 2), 'utf8');
}

async function authorize(credentialsPath = DEFAULT_CREDENTIALS_PATH, tokenPath = DEFAULT_TOKEN_PATH) {
  const config = await loadCredentials(credentialsPath);
  const oauth2Client = createOAuthClient(config);

  if (fs.existsSync(tokenPath)) {
    const token = JSON.parse(await fsp.readFile(tokenPath, 'utf8'));
    oauth2Client.setCredentials(token);
    return oauth2Client;
  }

  log('No token.json found. Starting first-run OAuth flow.');
  log(`Using redirect URI: ${oauth2Client.redirectUri}`);
  log('If this redirect URI is not authorized in the Google Cloud console for this OAuth client, the flow will fail.');

  const authUrl = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    scope: SCOPES,
    prompt: 'consent',
  });

  log('\nOpen this URL in a browser and authorize the burner channel account:\n');
  log(authUrl);
  log('');

  const code = await receiveOAuthCode(oauth2Client.redirectUri);
  const { tokens } = await oauth2Client.getToken(code);
  oauth2Client.setCredentials(tokens);
  await saveToken(tokenPath, tokens);
  log(`Saved OAuth token to ${tokenPath}`);
  return oauth2Client;
}

async function receiveOAuthCode(redirectUri) {
  const callbackUrl = new URL(redirectUri);

  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const requestUrl = new URL(req.url, `${callbackUrl.protocol}//${callbackUrl.host}`);
      const code = requestUrl.searchParams.get('code');
      const error = requestUrl.searchParams.get('error');

      if (requestUrl.pathname !== callbackUrl.pathname) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }

      if (error) {
        res.writeHead(400);
        res.end('Authorization failed. You can close this window.');
        server.close(() => reject(new Error(`OAuth authorization failed: ${error}`)));
        return;
      }

      if (!code) {
        res.writeHead(400);
        res.end('Missing authorization code. You can close this window.');
        server.close(() => reject(new Error('OAuth callback did not contain a code.')));
        return;
      }

      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('Authorization complete. You can close this window and return to the terminal.');
      server.close(() => resolve(code));
    });

    server.listen(Number(callbackUrl.port || 80), callbackUrl.hostname, () => {
      log(`Waiting for OAuth callback on ${redirectUri}`);
    });

    server.on('error', (err) => reject(err));
  });
}

function buildProbeTitle() {
  return `MOD_PROBE_${Date.now()}`;
}

function evaluateProbe(video) {
  const contentDetails = video.contentDetails || {};
  const status = video.status || {};
  const rejectionReason = status.rejectionReason || status.failureReason || '';
  const licensedContent = contentDetails.licensedContent === true;
  const explicitlyRejected = status.uploadStatus === 'rejected' || Boolean(rejectionReason);

  if (licensedContent || explicitlyRejected) {
    return {
      result: 'REJECTED',
      reason: licensedContent
        ? 'Copyright Match'
        : `Upload rejected${rejectionReason ? `: ${rejectionReason}` : ''}`,
    };
  }

  return {
    result: 'PASSED',
    reason: 'No Content ID match detected after probe window.',
  };
}

async function uploadToProbe(audioFilePath, options = {}) {
  ensureFileExists(audioFilePath);

  const credentialsPath = options.credentialsPath || DEFAULT_CREDENTIALS_PATH;
  const tokenPath = options.tokenPath || DEFAULT_TOKEN_PATH;
  const waitMs = Number(options.waitMs || DEFAULT_WAIT_MS);
  const inspectionRetries = Number(options.inspectionRetries || DEFAULT_INSPECTION_RETRIES);
  const inspectionRetryDelayMs = Number(options.inspectionRetryDelayMs || DEFAULT_INSPECTION_RETRY_DELAY_MS);
  const auth = await authorize(credentialsPath, tokenPath);
  const youtube = google.youtube({ version: 'v3', auth });

  let videoId = null;

  try {
    const uploadResponse = await youtube.videos.insert({
      part: 'snippet,status',
      requestBody: {
        snippet: {
          title: buildProbeTitle(),
          description: 'Automated security scan for The Record Base.',
        },
        status: {
          privacyStatus: 'private',
        },
      },
      media: {
        body: fs.createReadStream(audioFilePath),
      },
    });

    videoId = uploadResponse.data.id;
    if (!videoId) {
      throw new Error('YouTube upload did not return a video ID.');
    }

    log(`Probe upload complete: ${videoId}`);
    log(`Waiting ${Math.round(waitMs / 1000)} seconds for Content ID processing...`);
    await wait(waitMs);

    let item = null;
    for (let attempt = 0; attempt <= inspectionRetries; attempt += 1) {
      const videoResponse = await youtube.videos.list({
        id: [videoId],
        part: 'contentDetails,status',
      });

      item = videoResponse.data.items && videoResponse.data.items[0];
      if (item) {
        break;
      }

      if (attempt < inspectionRetries) {
        log(
          `Probe video ${videoId} not retrievable yet. Retrying inspection in ${Math.round(
            inspectionRetryDelayMs / 1000
          )} seconds...`
        );
        await wait(inspectionRetryDelayMs);
      }
    }

    if (!item) {
      return {
        result: 'REJECTED',
        reason: 'Uploaded video could not be retrieved for inspection after multiple retries.',
        videoId,
      };
    }

    return {
      ...evaluateProbe(item),
      videoId,
      rawStatus: item.status || {},
      rawContentDetails: item.contentDetails || {},
    };
  } finally {
    if (videoId) {
      try {
        await youtube.videos.delete({ id: videoId });
        log(`Probe video deleted: ${videoId}`);
      } catch (cleanupError) {
        console.error(`Failed to delete probe video ${videoId}:`, cleanupError.message);
      }
    }
  }
}

async function main() {
  const audioFilePath = process.argv[2];
  if (!audioFilePath) {
    console.error('Usage: node tools/youtube-copyright-probe.js /absolute/path/to/audio.wav');
    process.exitCode = 1;
    return;
  }

  try {
    const result = await uploadToProbe(audioFilePath);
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
  authorize,
  uploadToProbe,
  evaluateProbe,
};
