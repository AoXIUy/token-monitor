// @ts-check
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { renameAtomicAsync, renameAtomicSync } = require('./winFs');

const AICODE_SCOPE = 'https://www.googleapis.com/auth/aicode';
const DEFAULT_SCOPES = Object.freeze([
  'https://www.googleapis.com/auth/cloud-platform',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
  'https://www.googleapis.com/auth/cclog',
  'https://www.googleapis.com/auth/experimentsandconfigs',
  AICODE_SCOPE
]);

const KEYRING_B64_PREFIX = 'go-keyring-base64:';

/**
 * Expand a leading `~` segment against `home`.
 * @param {string} rawPath
 * @param {string} home
 * @param {typeof path.posix | typeof path.win32} pathApi
 * @returns {string}
 */
function expandLeadingTilde(rawPath, home, pathApi) {
  const trimmed = String(rawPath || '').trim();
  if (!trimmed || !home) return trimmed;
  if (trimmed === '~') return home;
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) {
    return pathApi.join(home, trimmed.slice(2));
  }
  return trimmed;
}

/**
 * @param {NodeJS.ProcessEnv} [env]
 * @param {string} [home]
 * @param {NodeJS.Platform} [platform]
 */
function resolveHomeForPlatform(env = process.env, home = '', platform = process.platform) {
  const explicit = String(home || '').trim();
  if (explicit) return explicit;
  if (platform === 'win32') {
    const winEnvHome = String(env?.USERPROFILE || env?.UserProfile || env?.HOME || '').trim();
    if (winEnvHome) return winEnvHome;
  } else {
    const posixHome = String(env?.HOME || '').trim();
    if (posixHome) return posixHome;
  }
  return os.homedir();
}

/**
 * @param {NodeJS.ProcessEnv} [env]
 * @param {string} [home]
 * @param {NodeJS.Platform} [platform]
 */
function resolveGeminiDir(env = process.env, home = '', platform = process.platform) {
  const pathApi = platform === 'win32' ? path.win32 : path.posix;
  const effectiveHome = resolveHomeForPlatform(env, home, platform);
  const override = String(env?.GEMINI_HOME || '').trim();
  if (override) {
    const expanded = expandLeadingTilde(override, effectiveHome, pathApi);
    return pathApi.isAbsolute(expanded) ? pathApi.normalize(expanded) : pathApi.resolve(expanded);
  }
  return pathApi.join(effectiveHome, '.gemini');
}

/**
 * Resolve all candidate `.gemini` directories for local scanning (`GEMINI_HOME` + default `~/.gemini`).
 * @param {{ geminiDir?: string, env?: NodeJS.ProcessEnv, home?: string, platform?: NodeJS.Platform }} [options]
 * @returns {string[]}
 */
function resolveCandidateGeminiDirs(options = {}) {
  const platform = options.platform || process.platform;
  if (options.geminiDir) return [options.geminiDir];
  const pathApi = platform === 'win32' ? path.win32 : path.posix;
  const env = options.env || process.env;
  const effectiveHome = resolveHomeForPlatform(env, options.home || '', platform);
  const primary = resolveGeminiDir(env, effectiveHome, platform);
  const defaultDir = effectiveHome ? pathApi.join(effectiveHome, '.gemini') : '';
  const raw = [primary, defaultDir].filter(Boolean);
  if (platform !== 'win32') return [...new Set(raw)];
  /** @type {string[]} */
  const deduped = [];
  const seen = new Set();
  for (const dir of raw) {
    const key = dir.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(dir);
    }
  }
  return deduped;
}

/**
 * Check whether Antigravity 2.40+ unified-session marker `~/.gemini/antigravity-unified-session` exists.
 * @param {{ geminiDir?: string, env?: NodeJS.ProcessEnv, home?: string, platform?: NodeJS.Platform, fs?: Pick<typeof fs, 'existsSync'> }} [options]
 * @returns {boolean}
 */
function hasUnifiedSessionMarker(options = {}) {
  const platform = options.platform || process.platform;
  const pathApi = platform === 'win32' ? path.win32 : path.posix;
  const existsSync = options.fs?.existsSync || fs.existsSync;
  for (const dir of resolveCandidateGeminiDirs(options)) {
    try {
      if (existsSync(pathApi.join(dir, 'antigravity-unified-session'))) return true;
    } catch (_) {}
  }
  return false;
}

/**
 * Async variant of `hasUnifiedSessionMarker`.
 * @param {{ geminiDir?: string, env?: NodeJS.ProcessEnv, home?: string, platform?: NodeJS.Platform, fs?: any }} [options]
 * @returns {Promise<boolean>}
 */
async function hasUnifiedSessionMarkerAsync(options = {}) {
  if (options.fs?.existsSync && !options.fs?.promises?.access) {
    return hasUnifiedSessionMarker(options);
  }
  const platform = options.platform || process.platform;
  const pathApi = platform === 'win32' ? path.win32 : path.posix;
  const accessFn = options.fs?.promises?.access || fs.promises.access;
  for (const dir of resolveCandidateGeminiDirs(options)) {
    try {
      await accessFn(pathApi.join(dir, 'antigravity-unified-session'));
      return true;
    } catch (_) {}
  }
  return false;
}

/**
 * Parse JSON text while stripping a leading UTF-8 BOM (common on Windows).
 * @param {string} raw
 * @returns {any}
 */
function parseJsonWithBom(raw) {
  return JSON.parse(String(raw || '').replace(/^\uFEFF/, ''));
}

/**
 * @param {string} filePath
 * @param {unknown} value
 */
function writePrivateJsonFile(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const text = `${JSON.stringify(value, null, 2)}\n`;
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(tempPath, text, { encoding: 'utf8', ...(process.platform !== 'win32' ? { mode: 0o600 } : {}) });
    renameAtomicSync(tempPath, filePath);
    if (process.platform !== 'win32') {
      try { fs.chmodSync(filePath, 0o600); } catch (_) {}
    }
  } catch (error) {
    try { fs.unlinkSync(tempPath); } catch (_) {}
    throw error;
  }
}

/**
 * @param {unknown} raw
 * @returns {number}
 */
function safeExpiryMs(raw) {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return num > 10_000_000_000 ? Math.trunc(num) : Math.trunc(num * 1000);
}

/**
 * @param {{
 *   accessToken: string,
 *   refreshToken: string,
 *   expiryTimestamp: number,
 *   email?: string,
 *   idToken?: string | null
 * }} tokenData
 */
function buildAgyTokenObject(tokenData) {
  const expiryMs = safeExpiryMs(tokenData.expiryTimestamp);
  const iso = (expiryMs > 0 ? new Date(expiryMs) : new Date()).toISOString();
  const microIso = iso.replace(/\.(\d{3})Z$/, '.$1000Z');
  return {
    token: {
      access_token: String(tokenData.accessToken || ''),
      token_type: 'Bearer',
      refresh_token: String(tokenData.refreshToken || ''),
      expiry: microIso,
      expires_in: 3599
    },
    auth_method: 'consumer',
    ...(tokenData.email ? { id_token_email: String(tokenData.email) } : {}),
    ...(tokenData.idToken ? { id_token: String(tokenData.idToken) } : {})
  };
}

/**
 * Write ONLY the Antigravity CLI (agy) isolated credential file (`<geminiDir>/antigravity-cli/antigravity-oauth-token`).
 * Matches Antigravity-Manager v5.0.7 PR #4251 (Fixes #4240): switching agy CLI must never overwrite
 * Classic/Hub shared credential files (`jetski-standalone-oauth-token`, `antigravity/antigravity-oauth-token`,
 * `oauth_creds.json`, `google_accounts.json`).
 *
 * @param {string} geminiDir
 * @param {{
 *   accessToken: string,
 *   refreshToken: string,
 *   expiryTimestamp: number,
 *   email?: string,
 *   idToken?: string | null
 * }} tokenData
 * @returns {string}
 */
function writeAgyCliTokenToDir(geminiDir, tokenData) {
  const agyToken = buildAgyTokenObject(tokenData);
  const agyTokenPath = path.join(geminiDir, 'antigravity-cli', 'antigravity-oauth-token');
  writePrivateJsonFile(agyTokenPath, agyToken);
  return agyTokenPath;
}

/**
 * Host convenience wrapper for `writeAgyCliTokenToDir`.
 *
 * @param {{
 *   accessToken: string,
 *   refreshToken: string,
 *   expiryTimestamp: number,
 *   email?: string,
 *   idToken?: string | null
 * }} tokenData
 * @param {{ geminiDir?: string, env?: NodeJS.ProcessEnv, home?: string, platform?: NodeJS.Platform }} [options]
 * @returns {string}
 */
function writeAgyCliCredentials(tokenData, options = {}) {
  const geminiDir = options.geminiDir || resolveGeminiDir(options.env, options.home, options.platform);
  return writeAgyCliTokenToDir(geminiDir, tokenData);
}

/**
 * Write fallback file credentials matching integration.rs `write_to_file_credentials_to_dir`.
 * Only writes ~/.gemini/antigravity-cli/antigravity-oauth-token when `syncAgyCli` is true.
 *
 * @param {{
 *   accessToken: string,
 *   refreshToken: string,
 *   expiryTimestamp: number,
 *   email?: string,
 *   idToken?: string | null
 * }} tokenData
 * @param {{ syncAgyCli?: boolean, geminiDir?: string, env?: NodeJS.ProcessEnv, home?: string, platform?: NodeJS.Platform }} [options]
 */
function writeFileCredentials(tokenData, options = {}) {
  const geminiDir = options.geminiDir || resolveGeminiDir(options.env, options.home, options.platform);
  const agyToken = buildAgyTokenObject(tokenData);

  // 1. Standalone / IDE fallback
  writePrivateJsonFile(path.join(geminiDir, 'jetski-standalone-oauth-token'), agyToken);

  // 1.5 Hub desktop app (Antigravity 2.x) fallback credential inside ~/.gemini/antigravity/
  // Only sync when the directory already exists (avoid creating unused dirs, Fixes #4149).
  const hubAppDir = path.join(geminiDir, 'antigravity');
  try {
    if (fs.existsSync(hubAppDir) && fs.statSync(hubAppDir).isDirectory()) {
      writePrivateJsonFile(path.join(hubAppDir, 'antigravity-oauth-token'), agyToken);
    }
  } catch (_) {}

  // 2. CLI-specific file (only when switching AGY CLI)
  if (options.syncAgyCli) {
    writeAgyCliTokenToDir(geminiDir, tokenData);
  }

  // 3. Gemini CLI compatible files
  const expiryMs = safeExpiryMs(tokenData.expiryTimestamp);
  writePrivateJsonFile(path.join(geminiDir, 'oauth_creds.json'), {
    access_token: String(tokenData.accessToken || ''),
    refresh_token: String(tokenData.refreshToken || ''),
    scope: DEFAULT_SCOPES.join(' '),
    token_type: 'Bearer',
    expiry_date: expiryMs,
    ...(tokenData.idToken ? { id_token: String(tokenData.idToken) } : {})
  });
  if (tokenData.email) {
    const accountsPath = path.join(geminiDir, 'google_accounts.json');
    const nextActive = String(tokenData.email);
    /** @type {string[]} */
    const prevOld = [];
    try {
      if (fs.existsSync(accountsPath)) {
        const existing = parseJsonWithBom(fs.readFileSync(accountsPath, 'utf8'));
        if (typeof existing?.active === 'string' && existing.active && existing.active !== nextActive) {
          prevOld.push(existing.active);
        }
        if (Array.isArray(existing?.old)) {
          for (const item of existing.old) {
            if (typeof item === 'string' && item && item !== nextActive && !prevOld.includes(item)) {
              prevOld.push(item);
            }
          }
        }
      }
    } catch (_) {}
    writePrivateJsonFile(accountsPath, {
      active: nextActive,
      old: prevOld
    });
  }
}

/**
 * Write ACP IDE Plugin credentials (~/.gemini/antigravity-acp/acp_token.json).
 * Preserves existing project_id when the refreshToken matches.
 *
 * @param {{
 *   accessToken: string,
 *   refreshToken: string,
 *   expiryTimestamp: number,
 *   email?: string,
 *   projectId?: string | null,
 *   idToken?: string | null
 * }} tokenData
 * @param {{ geminiDir?: string, env?: NodeJS.ProcessEnv, home?: string, platform?: NodeJS.Platform }} [options]
 */
function writeAcpCredentials(tokenData, options = {}) {
  const geminiDir = options.geminiDir || resolveGeminiDir(options.env, options.home, options.platform);
  const acpDir = path.join(geminiDir, 'antigravity-acp');
  const acpFile = path.join(acpDir, 'acp_token.json');

  let preservedProjectId = String(tokenData.projectId || '').trim();
  if (!preservedProjectId && fs.existsSync(acpFile)) {
    try {
      const existing = parseJsonWithBom(fs.readFileSync(acpFile, 'utf8'));
      const existingRt = String(existing?.refresh_token || existing?.token?.refresh_token || '').trim();
      if (existingRt && existingRt === String(tokenData.refreshToken || '').trim() && typeof existing?.project_id === 'string') {
        preservedProjectId = existing.project_id.trim();
      }
    } catch (_) {}
  }

  const base = buildAgyTokenObject(tokenData);
  const acpPayload = {
    ...base,
    access_token: String(tokenData.accessToken || ''),
    refresh_token: String(tokenData.refreshToken || ''),
    token_type: 'Bearer',
    scopes: [...DEFAULT_SCOPES],
    ...(preservedProjectId ? { project_id: preservedProjectId } : {})
  };
  writePrivateJsonFile(acpFile, acpPayload);
  return acpFile;
}

/**
 * Return false only when an `oauth_creds.json` file explicitly declares non-empty OAuth scopes
 * that exclude Antigravity's `aicode` scope (e.g. Gemini CLI's own OAuth client token, which
 * would fail refresh under Antigravity's OAuth client with `unauthorized_client`).
 *
 * @param {any} parsed
 * @returns {boolean}
 */
function isCompatibleOAuthCredsFile(parsed) {
  if (!parsed || typeof parsed !== 'object') return false;
  if (parsed.auth_method === 'consumer' || parsed.token?.refresh_token) return true;
  if (typeof parsed.scope === 'string' && parsed.scope.trim()) {
    return /aicode/i.test(parsed.scope);
  }
  if (Array.isArray(parsed.scopes) && parsed.scopes.length > 0) {
    return parsed.scopes.some((/** @type {unknown} */ s) => /aicode/i.test(String(s || '')));
  }
  return true;
}

/**
 * Parse a local credential file (plain JSON, UTF-8 BOM, or `go-keyring-base64:...`).
 * @param {string} raw
 * @returns {{ parsed: any, refreshToken: string, email: string, projectId: string } | null}
 */
function parseCredentialFileContent(raw) {
  let text = String(raw || '').replace(/^\uFEFF/, '').trim();
  if (!text) return null;
  if (text.startsWith(KEYRING_B64_PREFIX)) {
    text = Buffer.from(text.slice(KEYRING_B64_PREFIX.length).trim(), 'base64').toString('utf8').replace(/^\uFEFF/, '').trim();
  }
  if (!text) return null;
  const parsed = parseJsonWithBom(text);
  const rt = String(
    parsed?.token?.refresh_token
    || parsed?.token?.refreshToken
    || parsed?.refresh_token
    || parsed?.refreshToken
    || ''
  ).trim();
  if (!rt) return null;
  return {
    parsed,
    refreshToken: rt,
    email: String(parsed?.id_token_email || parsed?.email || '').trim().toLowerCase(),
    projectId: String(parsed?.project_id || parsed?.projectId || '').trim()
  };
}

/**
 * Build candidate local credential files for one `.gemini` directory in priority order
 * (live files first, backup files last).
 *
 * @param {string} geminiDir
 * @param {NodeJS.Platform} [platform]
 * @returns {Array<{ source: string, file: string, requireAicodeScope?: boolean }>}
 */
function buildLocalCredentialFileCandidates(geminiDir, platform = process.platform) {
  const pathApi = platform === 'win32' ? path.win32 : path.posix;
  return [
    { source: 'cli-file', file: pathApi.join(geminiDir, 'antigravity-cli', 'antigravity-oauth-token') },
    { source: 'hub-app-file', file: pathApi.join(geminiDir, 'antigravity', 'antigravity-oauth-token') },
    { source: 'ide-app-file', file: pathApi.join(geminiDir, 'antigravity-ide', 'antigravity-oauth-token') },
    { source: 'standalone-file', file: pathApi.join(geminiDir, 'jetski-standalone-oauth-token') },
    { source: 'acp-file', file: pathApi.join(geminiDir, 'antigravity-acp', 'acp_token.json') },
    { source: 'oauth-creds', file: pathApi.join(geminiDir, 'oauth_creds.json'), requireAicodeScope: true },
    { source: 'cli-backup-antigravity', file: pathApi.join(geminiDir, 'antigravity-cli', 'antigravity-oauth-token.antigravity.bak') },
    { source: 'cli-backup', file: pathApi.join(geminiDir, 'antigravity-cli', 'antigravity-oauth-token.bak') },
    { source: 'acp-backup', file: pathApi.join(geminiDir, 'antigravity-acp', 'acp_token.json.bak') }
  ];
}

/**
 * Read local credential files (for scanning local logged-in accounts).
 * @param {{ geminiDir?: string, env?: NodeJS.ProcessEnv, home?: string, platform?: NodeJS.Platform }} [options]
 * @returns {Array<{ source: string, refreshToken: string, email: string, projectId: string }>}
 */
function readLocalCredentialFiles(options = {}) {
  const platform = options.platform || process.platform;
  const geminiDirs = resolveCandidateGeminiDirs(options);
  /** @type {Array<{ source: string, refreshToken: string, email: string, projectId: string }>} */
  const found = [];
  for (const geminiDir of geminiDirs) {
    const candidates = buildLocalCredentialFileCandidates(geminiDir, platform);
    for (const item of candidates) {
      try {
        if (!fs.existsSync(item.file)) continue;
        const parsedEntry = parseCredentialFileContent(fs.readFileSync(item.file, 'utf8'));
        if (!parsedEntry) continue;
        if (item.requireAicodeScope && !isCompatibleOAuthCredsFile(parsedEntry.parsed)) continue;
        found.push({
          source: item.source,
          refreshToken: parsedEntry.refreshToken,
          email: parsedEntry.email,
          projectId: parsedEntry.projectId
        });
      } catch (_) {}
    }
  }
  return found;
}

/**
 * Non-blocking variant of `readLocalCredentialFiles` using fs.promises.
 * @param {{ geminiDir?: string, env?: NodeJS.ProcessEnv, home?: string, platform?: NodeJS.Platform }} [options]
 * @returns {Promise<Array<{ source: string, refreshToken: string, email: string, projectId: string }>>}
 */
async function readLocalCredentialFilesAsync(options = {}) {
  const platform = options.platform || process.platform;
  const geminiDirs = resolveCandidateGeminiDirs(options);
  /** @type {Array<{ source: string, refreshToken: string, email: string, projectId: string }>} */
  const found = [];
  for (const geminiDir of geminiDirs) {
    const candidates = buildLocalCredentialFileCandidates(geminiDir, platform);
    for (const item of candidates) {
      try {
        const raw = await fs.promises.readFile(item.file, 'utf8');
        const parsedEntry = parseCredentialFileContent(raw);
        if (!parsedEntry) continue;
        if (item.requireAicodeScope && !isCompatibleOAuthCredsFile(parsedEntry.parsed)) continue;
        found.push({
          source: item.source,
          refreshToken: parsedEntry.refreshToken,
          email: parsedEntry.email,
          projectId: parsedEntry.projectId
        });
      } catch (_) {}
    }
  }
  return found;
}

/**
 * @param {string} filePath
 * @param {unknown} value
 */
async function writePrivateJsonFileAsync(filePath, value) {
  await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
  const text = `${JSON.stringify(value, null, 2)}\n`;
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    await fs.promises.writeFile(tempPath, text, {
      encoding: 'utf8',
      ...(process.platform !== 'win32' ? { mode: 0o600 } : {})
    });
    await renameAtomicAsync(tempPath, filePath);
    if (process.platform !== 'win32') {
      try { await fs.promises.chmod(filePath, 0o600); } catch (_) {}
    }
  } catch (error) {
    try { await fs.promises.unlink(tempPath); } catch (_) {}
    throw error;
  }
}

/**
 * Resolve the isolated AGY CLI credential file path (`<geminiDir>/antigravity-cli/antigravity-oauth-token`).
 *
 * @param {{ geminiDir?: string, env?: NodeJS.ProcessEnv, home?: string, platform?: NodeJS.Platform }} [options]
 * @returns {string}
 */
function resolveAgyCliTokenPath(options = {}) {
  const geminiDir = options.geminiDir || resolveGeminiDir(options.env, options.home, options.platform);
  return path.join(geminiDir, 'antigravity-cli', 'antigravity-oauth-token');
}

/**
 * Read and parse the isolated AGY CLI credential file (`<geminiDir>/antigravity-cli/antigravity-oauth-token`).
 * Returns `null` when the file does not exist or contains no refresh token; rethrows unexpected I/O errors.
 *
 * @param {{ geminiDir?: string, env?: NodeJS.ProcessEnv, home?: string, platform?: NodeJS.Platform, fs?: typeof fs }} [options]
 * @returns {{ refreshToken: string, email: string, projectId: string, filePath: string } | null}
 */
function readAgyCliCredentials(options = {}) {
  const fsApi = options.fs || fs;
  const filePath = resolveAgyCliTokenPath(options);
  try {
    const raw = fsApi.readFileSync(filePath, 'utf8');
    const parsed = parseCredentialFileContent(raw);
    if (!parsed) return null;
    return {
      refreshToken: parsed.refreshToken,
      email: parsed.email,
      projectId: parsed.projectId,
      filePath
    };
  } catch (err) {
    if (/** @type {any} */ (err)?.code === 'ENOENT') return null;
    throw err;
  }
}

/**
 * Async variant of `readAgyCliCredentials`.
 *
 * @param {{ geminiDir?: string, env?: NodeJS.ProcessEnv, home?: string, platform?: NodeJS.Platform, fs?: typeof fs }} [options]
 * @returns {Promise<{ refreshToken: string, email: string, projectId: string, filePath: string } | null>}
 */
async function readAgyCliCredentialsAsync(options = {}) {
  const fsApi = options.fs || fs;
  const filePath = resolveAgyCliTokenPath(options);
  try {
    const raw = await fsApi.promises.readFile(filePath, 'utf8');
    const parsed = parseCredentialFileContent(raw);
    if (!parsed) return null;
    return {
      refreshToken: parsed.refreshToken,
      email: parsed.email,
      projectId: parsed.projectId,
      filePath
    };
  } catch (err) {
    if (/** @type {any} */ (err)?.code === 'ENOENT') return null;
    throw err;
  }
}

/**
 * Capture a byte-exact snapshot of `<geminiDir>/antigravity-cli/antigravity-oauth-token` before a switch
 * so failed or unverified switches can restore and verify the original CLI credential state.
 *
 * @param {{ geminiDir?: string, env?: NodeJS.ProcessEnv, home?: string, platform?: NodeJS.Platform, fs?: typeof fs }} [options]
 * @returns {Promise<{
 *   filePath: string,
 *   cliDir: string,
 *   cliDirExisted: boolean,
 *   existed: boolean,
 *   rawBuffer: Buffer | null,
 *   mode: number,
 *   refreshToken: string,
 *   email: string
 * }>}
 */
async function snapshotAgyCliCredentialsAsync(options = {}) {
  const fsApi = options.fs || fs;
  const filePath = resolveAgyCliTokenPath(options);
  const cliDir = path.dirname(filePath);
  let cliDirExisted = false;
  try {
    const dirStat = await fsApi.promises.stat(cliDir);
    cliDirExisted = dirStat.isDirectory();
  } catch (_) {}

  try {
    const st = await fsApi.promises.lstat(filePath);
    if (!st.isFile()) {
      throw new Error(`AGY CLI credential path is not a regular file: ${filePath}`);
    }
    const rawBuffer = await fsApi.promises.readFile(filePath);
    let parsed = null;
    try {
      parsed = parseCredentialFileContent(rawBuffer.toString('utf8'));
    } catch (_) {}
    return {
      filePath,
      cliDir,
      cliDirExisted,
      existed: true,
      rawBuffer,
      mode: (st.mode & 0o777) || 0o600,
      refreshToken: parsed?.refreshToken || '',
      email: parsed?.email || ''
    };
  } catch (err) {
    if (/** @type {any} */ (err)?.code === 'ENOENT') {
      return {
        filePath,
        cliDir,
        cliDirExisted,
        existed: false,
        rawBuffer: null,
        mode: 0o600,
        refreshToken: '',
        email: ''
      };
    }
    throw err;
  }
}

/**
 * Restore `<geminiDir>/antigravity-cli/antigravity-oauth-token` to a pre-switch snapshot
 * and verify the on-disk state matches byte-for-byte (or is absent when `!snapshot.existed`).
 *
 * @param {Awaited<ReturnType<typeof snapshotAgyCliCredentialsAsync>>} snapshot
 * @param {{ fs?: typeof fs }} [options]
 * @returns {Promise<void>}
 */
async function restoreAgyCliCredentialsAsync(snapshot, options = {}) {
  const fsApi = options.fs || fs;
  if (snapshot.existed && Buffer.isBuffer(snapshot.rawBuffer)) {
    let alreadyMatches = false;
    try {
      const current = await fsApi.promises.readFile(snapshot.filePath);
      alreadyMatches = Buffer.isBuffer(current) && current.equals(snapshot.rawBuffer);
    } catch (_) {}

    if (!alreadyMatches) {
      const targetMode = snapshot.mode || 0o600;
      await fsApi.promises.mkdir(path.dirname(snapshot.filePath), { recursive: true });
      const tempPath = `${snapshot.filePath}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      try {
        await fsApi.promises.writeFile(tempPath, snapshot.rawBuffer, {
          ...(process.platform !== 'win32' ? { mode: targetMode } : {})
        });
        await renameAtomicAsync(tempPath, snapshot.filePath);
        if (process.platform !== 'win32') {
          try { await fsApi.promises.chmod(snapshot.filePath, targetMode); } catch (_) {}
        }
      } catch (err) {
        try { await fsApi.promises.unlink(tempPath); } catch (_) {}
        throw err;
      }
    }

    const verified = await fsApi.promises.readFile(snapshot.filePath);
    if (!Buffer.isBuffer(verified) || !verified.equals(snapshot.rawBuffer)) {
      throw new Error('Could not verify restored AGY CLI credential file');
    }
    return;
  }

  try {
    await fsApi.promises.unlink(snapshot.filePath);
  } catch (err) {
    if (/** @type {any} */ (err)?.code !== 'ENOENT') throw err;
  }
  if (!snapshot.cliDirExisted && snapshot.cliDir) {
    try { await fsApi.promises.rmdir(snapshot.cliDir); } catch (_) {}
  }

  let confirmedAbsent = false;
  try {
    await fsApi.promises.lstat(snapshot.filePath);
  } catch (err) {
    if (/** @type {any} */ (err)?.code === 'ENOENT') {
      confirmedAbsent = true;
    } else {
      throw err;
    }
  }
  if (!confirmedAbsent) {
    throw new Error('Could not verify removal of newly created AGY CLI credential file');
  }
}

/**
 * Async variant of `writeAgyCliTokenToDir` (v5.0.7 PR #4251, Fixes #4240).
 *
 * @param {string} geminiDir
 * @param {{
 *   accessToken: string,
 *   refreshToken: string,
 *   expiryTimestamp: number,
 *   email?: string,
 *   idToken?: string | null
 * }} tokenData
 * @returns {Promise<string>}
 */
async function writeAgyCliTokenToDirAsync(geminiDir, tokenData) {
  const agyToken = buildAgyTokenObject(tokenData);
  const agyTokenPath = path.join(geminiDir, 'antigravity-cli', 'antigravity-oauth-token');
  await writePrivateJsonFileAsync(agyTokenPath, agyToken);
  return agyTokenPath;
}

/**
 * Async host wrapper for `writeAgyCliTokenToDirAsync`.
 *
 * @param {{
 *   accessToken: string,
 *   refreshToken: string,
 *   expiryTimestamp: number,
 *   email?: string,
 *   idToken?: string | null
 * }} tokenData
 * @param {{ geminiDir?: string, env?: NodeJS.ProcessEnv, home?: string, platform?: NodeJS.Platform }} [options]
 * @returns {Promise<string>}
 */
async function writeAgyCliCredentialsAsync(tokenData, options = {}) {
  const geminiDir = options.geminiDir || resolveGeminiDir(options.env, options.home, options.platform);
  return await writeAgyCliTokenToDirAsync(geminiDir, tokenData);
}

/**
 * Async variant of `writeFileCredentials` using non-blocking fs.promises.
 *
 * @param {{
 *   accessToken: string,
 *   refreshToken: string,
 *   expiryTimestamp: number,
 *   email?: string,
 *   idToken?: string | null
 * }} tokenData
 * @param {{ syncAgyCli?: boolean, geminiDir?: string, env?: NodeJS.ProcessEnv, home?: string, platform?: NodeJS.Platform }} [options]
 */
async function writeFileCredentialsAsync(tokenData, options = {}) {
  const geminiDir = options.geminiDir || resolveGeminiDir(options.env, options.home, options.platform);
  const agyToken = buildAgyTokenObject(tokenData);
  const expiryMs = safeExpiryMs(tokenData.expiryTimestamp);
  const expectedRt = String(tokenData.refreshToken || '');

  /** @type {Record<string, { status: 'written' | 'skipped' | 'failed', filePath: string, error?: string }>} */
  const results = {};
  /** @type {string[]} */
  const writtenTargets = [];

  /**
   * @param {string} id
   * @param {string} filePath
   * @param {() => Promise<void>} writeFn
   * @param {(rawText: string) => boolean} verifyFn
   */
  const runTrackedWrite = async (id, filePath, writeFn, verifyFn) => {
    try {
      await writeFn();
      const rawBack = await fs.promises.readFile(filePath, 'utf8');
      if (!verifyFn(rawBack)) {
        throw new Error(`Read-back verification failed for ${path.basename(filePath)}`);
      }
      results[id] = { status: 'written', filePath };
      writtenTargets.push(`file:${id}`);
    } catch (err) {
      results[id] = {
        status: 'failed',
        filePath,
        error: err instanceof Error ? err.message : String(err)
      };
    }
  };

  const jetskiPath = path.join(geminiDir, 'jetski-standalone-oauth-token');
  const oauthCredsPath = path.join(geminiDir, 'oauth_creds.json');
  const hubAppDir = path.join(geminiDir, 'antigravity');
  const hubAppPath = path.join(hubAppDir, 'antigravity-oauth-token');
  const agyCliPath = path.join(geminiDir, 'antigravity-cli', 'antigravity-oauth-token');
  const accountsPath = path.join(geminiDir, 'google_accounts.json');

  let shouldWriteHubAppFile = false;
  try {
    const st = await fs.promises.stat(hubAppDir);
    shouldWriteHubAppFile = st.isDirectory();
  } catch (err) {
    if (/** @type {any} */ (err)?.code !== 'ENOENT') {
      results.hub_app_oauth = {
        status: 'failed',
        filePath: hubAppPath,
        error: err instanceof Error ? err.message : String(err)
      };
    } else {
      results.hub_app_oauth = { status: 'skipped', filePath: hubAppPath };
    }
  }
  if (!shouldWriteHubAppFile && !results.hub_app_oauth) {
    results.hub_app_oauth = { status: 'skipped', filePath: hubAppPath };
  }

  /** @type {Array<Promise<void>>} */
  const tasks = [
    runTrackedWrite(
      'jetski',
      jetskiPath,
      () => writePrivateJsonFileAsync(jetskiPath, agyToken),
      (rawBack) => parseCredentialFileContent(rawBack)?.refreshToken === expectedRt
    ),
    runTrackedWrite(
      'oauth_creds',
      oauthCredsPath,
      () => writePrivateJsonFileAsync(oauthCredsPath, {
        access_token: String(tokenData.accessToken || ''),
        refresh_token: expectedRt,
        scope: DEFAULT_SCOPES.join(' '),
        token_type: 'Bearer',
        expiry_date: expiryMs,
        ...(tokenData.idToken ? { id_token: String(tokenData.idToken) } : {})
      }),
      (rawBack) => parseCredentialFileContent(rawBack)?.refreshToken === expectedRt
    )
  ];

  if (options.syncAgyCli) {
    tasks.push(
      runTrackedWrite(
        'agy_cli_oauth',
        agyCliPath,
        async () => { await writeAgyCliTokenToDirAsync(geminiDir, tokenData); },
        (rawBack) => parseCredentialFileContent(rawBack)?.refreshToken === expectedRt
      )
    );
  } else {
    results.agy_cli_oauth = { status: 'skipped', filePath: agyCliPath };
  }

  if (shouldWriteHubAppFile) {
    tasks.push(
      runTrackedWrite(
        'hub_app_oauth',
        hubAppPath,
        () => writePrivateJsonFileAsync(hubAppPath, agyToken),
        (rawBack) => parseCredentialFileContent(rawBack)?.refreshToken === expectedRt
      )
    );
  }

  if (tokenData.email) {
    const nextActive = String(tokenData.email);
    tasks.push(
      runTrackedWrite(
        'google_accounts',
        accountsPath,
        async () => {
          /** @type {string[]} */
          const prevOld = [];
          try {
            const rawExisting = await fs.promises.readFile(accountsPath, 'utf8');
            const existing = parseJsonWithBom(rawExisting);
            if (typeof existing?.active === 'string' && existing.active && existing.active !== nextActive) {
              prevOld.push(existing.active);
            }
            if (Array.isArray(existing?.old)) {
              for (const item of existing.old) {
                if (typeof item === 'string' && item && item !== nextActive && !prevOld.includes(item)) {
                  prevOld.push(item);
                }
              }
            }
          } catch (readErr) {
            if (/** @type {any} */ (readErr)?.code !== 'ENOENT') throw readErr;
          }
          await writePrivateJsonFileAsync(accountsPath, {
            active: nextActive,
            old: prevOld
          });
        },
        (rawBack) => {
          const parsed = parseJsonWithBom(rawBack);
          return Boolean(parsed && parsed.active === nextActive);
        }
      )
    );
  } else {
    results.google_accounts = { status: 'skipped', filePath: accountsPath };
  }

  // Wait for ALL parallel file writes to settle completely before evaluating failures
  await Promise.allSettled(tasks);

  const failedEntries = Object.entries(results).filter(([, item]) => item.status === 'failed');
  if (failedEntries.length > 0) {
    const summary = failedEntries.map(([id, item]) => `${id}: ${item.error || 'write failed'}`).join('; ');
    const err = new Error(`Failed to write local credential files (${summary})`);
    /** @type {any} */ (err).code = 'FILE_CREDENTIALS_WRITE_FAILED';
    /** @type {any} */ (err).fileResults = results;
    /** @type {any} */ (err).writtenTargets = writtenTargets;
    throw err;
  }

  return {
    ok: true,
    results,
    writtenTargets
  };
}

/**
 * Async variant of `writeAcpCredentials` using non-blocking fs.promises.
 *
 * @param {{
 *   accessToken: string,
 *   refreshToken: string,
 *   expiryTimestamp: number,
 *   email?: string,
 *   projectId?: string | null,
 *   idToken?: string | null
 * }} tokenData
 * @param {{ geminiDir?: string, env?: NodeJS.ProcessEnv, home?: string, platform?: NodeJS.Platform }} [options]
 */
async function writeAcpCredentialsAsync(tokenData, options = {}) {
  const geminiDir = options.geminiDir || resolveGeminiDir(options.env, options.home, options.platform);
  const acpDir = path.join(geminiDir, 'antigravity-acp');
  const acpFile = path.join(acpDir, 'acp_token.json');

  let preservedProjectId = String(tokenData.projectId || '').trim();
  if (!preservedProjectId) {
    try {
      const existing = parseJsonWithBom(await fs.promises.readFile(acpFile, 'utf8'));
      const existingRt = String(existing?.refresh_token || existing?.token?.refresh_token || '').trim();
      if (existingRt && existingRt === String(tokenData.refreshToken || '').trim() && typeof existing?.project_id === 'string') {
        preservedProjectId = existing.project_id.trim();
      }
    } catch (_) {}
  }

  const base = buildAgyTokenObject(tokenData);
  const acpPayload = {
    ...base,
    access_token: String(tokenData.accessToken || ''),
    refresh_token: String(tokenData.refreshToken || ''),
    token_type: 'Bearer',
    scopes: [...DEFAULT_SCOPES],
    ...(preservedProjectId ? { project_id: preservedProjectId } : {})
  };
  await writePrivateJsonFileAsync(acpFile, acpPayload);
  return acpFile;
}

module.exports = {
  AICODE_SCOPE,
  DEFAULT_SCOPES,
  buildAgyTokenObject,
  buildLocalCredentialFileCandidates,
  hasUnifiedSessionMarker,
  hasUnifiedSessionMarkerAsync,
  isCompatibleOAuthCredsFile,
  parseCredentialFileContent,
  readAgyCliCredentials,
  readAgyCliCredentialsAsync,
  readLocalCredentialFiles,
  readLocalCredentialFilesAsync,
  resolveAgyCliTokenPath,
  resolveCandidateGeminiDirs,
  resolveGeminiDir,
  restoreAgyCliCredentialsAsync,
  snapshotAgyCliCredentialsAsync,
  writeAcpCredentials,
  writeAcpCredentialsAsync,
  writeAgyCliCredentials,
  writeAgyCliCredentialsAsync,
  writeAgyCliTokenToDir,
  writeAgyCliTokenToDirAsync,
  writeFileCredentials,
  writeFileCredentialsAsync
};
