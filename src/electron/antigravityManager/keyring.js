// @ts-check
'use strict';

const { execFile, execFileSync, spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const oauth = require('./oauth');
const fileCredentials = require('./fileCredentials');

const DEFAULT_SERVICE = 'gemini';
const DEFAULT_ACCOUNT = 'antigravity';
const UNIFIED_ACCOUNT = 'antigravity-unified';
const ACP_ACCOUNT = 'antigravity-acp';
const KEYRING_B64_PREFIX = 'go-keyring-base64:';
const WIN32_ERROR_NOT_FOUND = 1168;

/**
 * Determine whether an Antigravity Classic version uses the 2.40+ Unified Keyring session.
 * Matches Antigravity-Manager v5.0.8 `integration.rs::uses_unified_app_keyring`.
 *
 * @param {string | null | undefined} version
 * @returns {boolean}
 */
function usesUnifiedAppKeyring(version) {
  const match = /^v?(\d+)\.(\d+)(?:\.|$|[-+])/i.exec(String(version || '').trim());
  if (!match) return false;
  const major = Number.parseInt(match[1], 10);
  const minor = Number.parseInt(match[2], 10);
  return major > 2 || (major === 2 && minor >= 40);
}

/**
 * Resolve the `~/.gemini/antigravity-unified-session` marker path.
 *
 * @param {{ markerPath?: string, geminiDir?: string, env?: NodeJS.ProcessEnv, home?: string, platform?: NodeJS.Platform }} [options]
 * @returns {string}
 */
function resolveUnifiedMarkerPath(options = {}) {
  if (options.markerPath) return String(options.markerPath);
  const platform = options.platform || process.platform;
  const pathApi = platform === 'win32' ? path.win32 : path.posix;
  const geminiDir = options.geminiDir || fileCredentials.resolveGeminiDir(options.env, options.home, platform);
  return pathApi.join(geminiDir, 'antigravity-unified-session');
}

/**
 * Strip AppImage LD_LIBRARY_PATH overlays when spawning host Linux binaries such as `secret-tool`.
 * Returns `undefined` when no sanitization is needed so normal spawn/exec calls inherit env verbatim.
 *
 * @param {NodeJS.ProcessEnv} [baseEnv]
 * @returns {NodeJS.ProcessEnv | undefined}
 */
function sanitizeLinuxKeyringEnv(baseEnv = process.env) {
  if (!baseEnv || (!baseEnv.APPIMAGE && !baseEnv.APPDIR)) {
    return undefined;
  }
  const env = { ...baseEnv };
  const appDir = String(baseEnv.APPDIR || '').trim();
  delete env.APPIMAGE;
  delete env.APPDIR;
  delete env.OWD;
  if (Object.prototype.hasOwnProperty.call(baseEnv, 'ORIG_LD_LIBRARY_PATH')) {
    const orig = String(baseEnv.ORIG_LD_LIBRARY_PATH || '').trim();
    if (orig) env.LD_LIBRARY_PATH = orig;
    else delete env.LD_LIBRARY_PATH;
  } else if (appDir && env.LD_LIBRARY_PATH) {
    const kept = String(env.LD_LIBRARY_PATH)
      .split(':')
      .filter((part) => part && part !== appDir && !part.startsWith(`${appDir}/`));
    if (kept.length > 0) env.LD_LIBRARY_PATH = kept.join(':');
    else delete env.LD_LIBRARY_PATH;
  }
  return env;
}

/**
 * Classify a Linux `secret-tool` lookup error into `not_found` vs `unavailable`.
 * In strict mode (`strictNotFound: true`, used by 2.40+ unified credential sync per v5.0.8),
 * ONLY exit status 1 with empty stdout and empty stderr counts as an authoritative miss so
 * locked/unavailable D-Bus states never trigger credential creation.
 *
 * @param {any} err
 * @param {string} [stderrText]
 * @param {{ strictNotFound?: boolean, stdoutText?: string }} [opts]
 * @returns {{ kind: 'not_found' | 'unavailable', reason: string, code?: string }}
 */
function classifyLinuxSecretToolError(err, stderrText = '', opts = {}) {
  const code = String(err?.code || '');
  const stderr = String(stderrText || err?.stderr || '').trim();
  const stdout = String(opts?.stdoutText ?? err?.stdout ?? '').trim();
  const message = String(err?.message || '').trim();
  const combined = `${stderr}\n${message}`.toLowerCase();

  if (code === 'ENOENT') {
    return {
      kind: 'unavailable',
      code: 'ENOENT',
      reason: "Linux Secret Service utility 'secret-tool' not found (install libsecret-tools / libsecret)"
    };
  }
  if (err?.killed || combined.includes('timed out') || combined.includes('etimedout')) {
    return {
      kind: 'unavailable',
      code: 'TIMEOUT',
      reason: 'Linux Secret Service (secret-tool) timed out; keyring may be locked or D-Bus unavailable'
    };
  }
  const numericCode = typeof err?.code === 'number' ? err.code : (typeof err?.status === 'number' ? err.status : null);
  if (opts?.strictNotFound) {
    if ((numericCode === 1 || (numericCode === null && !code && /\bexit 1\b/i.test(message))) && !stdout && !stderr) {
      return { kind: 'not_found', reason: 'No credential found in Linux Secret Service' };
    }
    return {
      kind: 'unavailable',
      code: 'DBUS_UNAVAILABLE',
      reason: stderr || message || `Unified lookup failed (${numericCode ?? (code || 'unknown')}); check Secret Service and D-Bus`
    };
  }
  if (
    (stderr.length > 0 && !/\b(?:not found|no matching)\b/i.test(stderr))
    || (numericCode !== null && numericCode !== 1)
    || combined.includes('d-bus')
    || combined.includes('dbus')
    || combined.includes('could not connect')
    || combined.includes('cannot connect')
    || combined.includes('cannot autolaunch')
    || combined.includes('org.freedesktop.secrets')
    || combined.includes('collection is locked')
    || combined.includes('cannot unlock')
    || combined.includes('dismissed')
    || combined.includes('permission denied')
    || combined.includes('no such interface')
    || combined.includes('failed to unlock')
  ) {
    return {
      kind: 'unavailable',
      code: 'DBUS_UNAVAILABLE',
      reason: stderr || message || 'Linux Secret Service is unavailable or locked'
    };
  }
  return { kind: 'not_found', reason: stderr || 'No credential found in Linux Secret Service' };
}

/**
 * Classify a macOS `security` CLI lookup error into `not_found` (exit 44) vs `unavailable`.
 *
 * @param {any} err
 * @param {string} [stderrText]
 * @returns {{ kind: 'not_found' | 'unavailable', reason: string, code?: string }}
 */
function classifyMacosSecurityError(err, stderrText = '') {
  const code = String(err?.code || '');
  const numericCode = typeof err?.code === 'number' ? err.code : (typeof err?.status === 'number' ? err.status : null);
  const stderr = String(stderrText || err?.stderr || '').trim();
  const message = String(err?.message || '').trim();
  const combined = `${stderr}\n${message}`.toLowerCase();

  if (code === 'ENOENT') {
    return { kind: 'unavailable', code: 'ENOENT', reason: 'macOS security utility not found' };
  }
  if (err?.killed || combined.includes('timed out') || combined.includes('etimedout')) {
    return { kind: 'unavailable', code: 'TIMEOUT', reason: 'macOS Keychain command timed out (possible ACL prompt)' };
  }
  if (
    numericCode === 44
    || combined.includes('could not be found in the keychain')
    || combined.includes('errsecitemnotfound')
  ) {
    return { kind: 'not_found', reason: stderr || 'No credential found in macOS Keychain' };
  }
  if (
    combined.includes('user interaction is not allowed')
    || combined.includes('user canceled')
    || combined.includes('user cancelled')
    || combined.includes('authorization failed')
    || combined.includes('keychain is locked')
    || combined.includes('-25308')
    || combined.includes('-25293')
    || combined.includes('-128')
    || (numericCode !== null && numericCode !== 0 && numericCode !== 44)
  ) {
    return {
      kind: 'unavailable',
      code: combined.includes('locked') || combined.includes('-25308') ? 'KEYRING_LOCKED' : 'KEYRING_UNAVAILABLE',
      reason: stderr || message || `Cannot read macOS Keychain credential (status ${numericCode ?? code})`
    };
  }
  return { kind: 'not_found', reason: stderr || 'No credential found in macOS Keychain' };
}

/**
 * @param {{
 *   accessToken: string,
 *   refreshToken: string,
 *   expiryTimestamp: number,
 *   email?: string,
 *   idToken?: string | null
 * }} tokenData
 * @returns {string}
 */
function serializeKeyringPayload(tokenData) {
  const expiryRaw = Number(tokenData.expiryTimestamp);
  const expiryMs = Number.isFinite(expiryRaw) && expiryRaw > 0
    ? (expiryRaw > 10_000_000_000 ? Math.trunc(expiryRaw) : Math.trunc(expiryRaw * 1000))
    : 0;
  const iso = (expiryMs > 0 ? new Date(expiryMs) : new Date()).toISOString();
  const microIso = iso.replace(/\.(\d{3})Z$/, '.$1000Z');
  const payload = {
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
  return JSON.stringify(payload);
}

/**
 * Decode a raw credential string/Buffer (handling UTF-8 BOM, UTF-16LE on Windows, and `go-keyring-base64:`).
 *
 * @param {Buffer | string} raw
 * @returns {{ text: string, base64Wrapped: boolean } | null}
 */
function decodeKeyringRawText(raw) {
  if (raw === null || raw === undefined) return null;
  if (Buffer.isBuffer(raw)) {
    if (raw.length === 0) return null;
    const utf8Attempt = decodeKeyringRawText(raw.toString('utf8').replace(/\0+$/g, ''));
    if (utf8Attempt) {
      try {
        JSON.parse(utf8Attempt.text);
        return utf8Attempt;
      } catch (_) {}
    }
    if (raw.length % 2 === 0) {
      const utf16Attempt = decodeKeyringRawText(raw.toString('utf16le').replace(/\0+$/g, ''));
      if (utf16Attempt) {
        try {
          JSON.parse(utf16Attempt.text);
          return utf16Attempt;
        } catch (_) {}
      }
    }
    return utf8Attempt;
  }

  let text = String(raw || '').replace(/^\uFEFF/, '').trim();
  if (!text) return null;
  let base64Wrapped = false;
  if (text.startsWith(KEYRING_B64_PREFIX)) {
    base64Wrapped = true;
    const b64Part = text.slice(KEYRING_B64_PREFIX.length).trim();
    text = Buffer.from(b64Part, 'base64').toString('utf8').replace(/^\uFEFF/, '').trim();
  }
  return text ? { text, base64Wrapped } : null;
}

/**
 * Parse raw keyring secret (handles plain JSON, UTF-8 BOM, and `go-keyring-base64:...`).
 * @param {string} raw
 * @returns {{ refreshToken: string, email: string, projectId?: string } | null}
 */
function parseKeyringPayload(raw) {
  const decoded = decodeKeyringRawText(raw);
  if (!decoded) return null;
  try {
    const parsed = JSON.parse(decoded.text);
    const refreshToken = String(
      parsed?.token?.refresh_token
      || parsed?.token?.refreshToken
      || parsed?.refresh_token
      || parsed?.refreshToken
      || ''
    ).trim();
    if (!refreshToken) return null;
    const email = String(parsed?.id_token_email || parsed?.email || '').trim().toLowerCase();
    const projectId = String(parsed?.project_id || parsed?.projectId || '').trim();
    return {
      refreshToken,
      email,
      ...(projectId ? { projectId } : {})
    };
  } catch (_) {
    return null;
  }
}

/**
 * Update an existing (or newly templated) Antigravity 2.40+ `gemini:antigravity-unified`
 * keyring payload, matching Antigravity-Manager v5.0.8 `integration.rs::unified_app_payload`:
 * - Selects one complete grant (`unifiedChannel(tokenData)` when present, otherwise primary snapshot)
 *   so an alternate access token is never mixed with the primary refresh token/expiry/id_token.
 * - Requires both `accessToken` and `refreshToken` to be non-empty.
 * - Preserves existing client-owned metadata (`writer_id`, `token.extra`, etc.).
 * - Decodes historical `go-keyring-base64:` on all platforms, but NEVER writes the wrapper on
 *   Windows or Linux (#4354); preserves wrapper on macOS only.
 * - Aligns `unified` boolean: `true` for 884 unified/GCP grants, preserves existing value when
 *   client key is unset, and `false` for explicit legacy-only 1071 fallback grants so Antigravity
 *   2.43.1 refreshes 1071 tokens via the consumer client instead of failing with `unauthorized_client`.
 *
 * @param {Buffer | string} rawExisting
 * @param {{
 *   accessToken: string,
 *   refreshToken: string,
 *   expiresIn?: number,
 *   expiryTimestamp: number,
 *   email?: string,
 *   idToken?: string | null,
 *   oauthClientKey?: string | null,
 *   channelTokens?: Record<string, any>
 * }} tokenData
 * @param {{ platform?: NodeJS.Platform }} [options]
 * @returns {string}
 */
function buildUnifiedAppPayload(rawExisting, tokenData, options = {}) {
  const platform = options.platform || process.platform;
  const decoded = decodeKeyringRawText(rawExisting);
  if (!decoded) {
    throw new Error('Unified credential payload is empty');
  }
  /** @type {any} */
  let parsed;
  try {
    parsed = JSON.parse(decoded.text);
  } catch (err) {
    throw new Error(`Unified credential is not valid JSON: ${err instanceof Error ? err.message : String(err)}`, { cause: err });
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Unified credential is not an object');
  }
  if (!parsed.token || typeof parsed.token !== 'object' || Array.isArray(parsed.token)) {
    throw new Error('Unified credential has no token object');
  }

  const altUnified = oauth.unifiedChannel(tokenData);
  const selected = altUnified ? altUnified.token : oauth.snapshotToken(tokenData);
  const selectedClientKey = altUnified
    ? altUnified.key
    : String(tokenData?.oauthClientKey || '').trim();

  if (!selected.refreshToken || !selected.accessToken) {
    throw new Error('Incomplete Unified credentials');
  }

  const expiryRaw = Number(selected.expiryTimestamp);
  const expiryMs = Number.isFinite(expiryRaw) && expiryRaw > 0
    ? (expiryRaw > 10_000_000_000 ? Math.trunc(expiryRaw) : Math.trunc(expiryRaw * 1000))
    : 0;
  const iso = (expiryMs > 0 ? new Date(expiryMs) : new Date()).toISOString();
  const microIso = iso.replace(/\.(\d{3})Z$/, '.$1000Z');
  const expiresIn = Number.isFinite(Number(selected.expiresIn)) && Number(selected.expiresIn) > 0
    ? Math.trunc(Number(selected.expiresIn))
    : 3599;

  const clientKeyNorm = oauth.normalizeClientKey(selectedClientKey);
  const isExplicitUnified = oauth.isUnifiedOAuthClient(clientKeyNorm);
  const isExplicitLegacy = Boolean(clientKeyNorm) && oauth.LEGACY_CLIENT_KEYS.includes(clientKeyNorm);

  /** @type {Record<string, any>} */
  const nextObj = {
    ...parsed,
    token: {
      ...parsed.token,
      access_token: selected.accessToken,
      refresh_token: selected.refreshToken,
      token_type: 'Bearer',
      expiry: microIso,
      expires_in: expiresIn
    },
    ...(isExplicitUnified ? { unified: true } : (isExplicitLegacy ? { unified: false } : {})),
    ...(tokenData.email ? { id_token_email: String(tokenData.email) } : {})
  };
  if (selected.idToken) {
    nextObj.id_token = selected.idToken;
  } else if (Object.prototype.hasOwnProperty.call(nextObj, 'id_token')) {
    nextObj.id_token = null;
  }

  const wrapForMacos = platform === 'darwin' && decoded.base64Wrapped;
  /** @param {Record<string, any>} obj */
  const encodePayload = (obj) => {
    const raw = JSON.stringify(obj);
    return wrapForMacos
      ? `${KEYRING_B64_PREFIX}${Buffer.from(raw, 'utf8').toString('base64')}`
      : raw;
  };
  let encoded = encodePayload(nextObj);
  if (platform === 'win32' && Buffer.byteLength(encoded, 'utf8') > WIN32_CRED_MAX_BLOB_BYTES) {
    const trimmedObj = { ...nextObj };
    delete trimmedObj.id_token;
    encoded = JSON.stringify(trimmedObj);
  }
  return encoded;
}

/**
 * Build an initial template payload when creating `gemini:antigravity-unified` after an
 * authoritative missing-item (`not_found`) lookup (v5.0.8 `integration.rs::sync_unified_with`).
 *
 * @param {string | undefined} email
 * @param {NodeJS.Platform} platform
 * @returns {string}
 */
function buildInitialUnifiedTemplate(email, platform) {
  const template = JSON.stringify({
    auth_method: 'consumer',
    unified: true,
    id_token_email: String(email || ''),
    token: {}
  });
  return platform === 'darwin'
    ? `${KEYRING_B64_PREFIX}${Buffer.from(template, 'utf8').toString('base64')}`
    : template;
}

/**
 * Escape a double-quoted argument for macOS `security -i` interactive stdin commands.
 * @param {string} value
 * @returns {string}
 */
function escapeSecurityInteractiveArg(value) {
  return String(value || '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/[\r\n]/g, '');
}

/**
 * Build macOS `security -i` stdin command line for updating/creating a generic password
 * without exposing secrets in process argv.
 *
 * @param {string} service
 * @param {string} account
 * @param {string} secret
 * @param {{ updateInPlace?: boolean }} [opts]
 * @returns {string}
 */
function buildMacosSecurityInteractiveLine(service, account, secret, opts = {}) {
  const s = escapeSecurityInteractiveArg(service);
  const a = escapeSecurityInteractiveArg(account);
  const w = escapeSecurityInteractiveArg(secret);
  if (opts.updateInPlace) {
    return `add-generic-password -U -s "${s}" -a "${a}" -w "${w}"\n`;
  }
  return `add-generic-password -s "${s}" -a "${a}" -w "${w}" -A\n`;
}

const WIN32_CRED_MAX_BLOB_BYTES = 2560;

/**
 * Create Windows Credential Manager bindings using anonymous Koffi structs so
 * global type names (`FILETIME`, `CREDENTIALW`, `PCREDENTIALW`) never collide
 * with other modules (e.g. `src/shared/providers/claude/limits.js`).
 *
 * @param {any} koffi
 */
function createWin32CredApi(koffi) {
  const advapi32 = koffi.load('advapi32.dll');
  let GetLastError = null;
  try {
    const kernel32 = koffi.load('kernel32.dll');
    GetLastError = kernel32.func('__stdcall', 'GetLastError', 'uint32_t', []);
  } catch (_) {}
  const FILETIME = koffi.struct({
    dwLowDateTime: 'uint32_t',
    dwHighDateTime: 'uint32_t'
  });
  const CREDENTIALW = koffi.struct({
    Flags: 'uint32_t',
    Type: 'uint32_t',
    TargetName: 'str16',
    Comment: 'void *',
    LastWritten: FILETIME,
    CredentialBlobSize: 'uint32_t',
    CredentialBlob: 'uint8_t *',
    Persist: 'uint32_t',
    AttributeCount: 'uint32_t',
    Attributes: 'void *',
    TargetAlias: 'void *',
    UserName: 'str16'
  });
  const CredWriteW = advapi32.func('__stdcall', 'CredWriteW', 'int', [koffi.pointer(CREDENTIALW), 'uint32_t']);
  const CredReadW = advapi32.func('__stdcall', 'CredReadW', 'int', [
    'str16',
    'uint32_t',
    'uint32_t',
    koffi.out(koffi.pointer(koffi.pointer(CREDENTIALW)))
  ]);
  const CredDeleteW = advapi32.func('__stdcall', 'CredDeleteW', 'int', ['str16', 'uint32_t', 'uint32_t']);
  const CredFree = advapi32.func('__stdcall', 'CredFree', 'void', ['void *']);
  return { koffi, CredWriteW, CredReadW, CredDeleteW, CredFree, GetLastError, CREDENTIALW };
}

/** @type {any} */
let win32Bindings = null;
function getWin32CredApi() {
  if (win32Bindings) return win32Bindings;
  win32Bindings = createWin32CredApi(require('koffi'));
  return win32Bindings;
}

/**
 * @param {unknown} rawSecret
 * @returns {Buffer}
 */
function toWin32SecretBuffer(rawSecret) {
  return Buffer.isBuffer(rawSecret) ? rawSecret : Buffer.from(String(rawSecret ?? ''), 'utf8');
}

/**
 * @param {unknown} rawSecret
 * @returns {string}
 */
function toTextSecret(rawSecret) {
  return Buffer.isBuffer(rawSecret) ? rawSecret.toString('utf8') : String(rawSecret ?? '');
}

/**
 * Write raw credential bytes/string verbatim to OS keyring without re-encoding.
 *
 * @param {Buffer | string} rawSecret
 * @param {{
 *   service?: string,
 *   account?: string,
 *   platform?: NodeJS.Platform,
 *   env?: NodeJS.ProcessEnv,
 *   execFileSync?: typeof execFileSync,
 *   spawnSync?: typeof spawnSync,
 *   win32Cred?: { write?: (target: string, user: string, secretBuf: Buffer) => void },
 *   win32CredApi?: any
 * }} [options]
 */
function writeRawSystemKeyring(rawSecret, options = {}) {
  const service = options.service || DEFAULT_SERVICE;
  const account = options.account || DEFAULT_ACCOUNT;
  const platform = options.platform || process.platform;
  const execFn = options.execFileSync || execFileSync;
  const spawnFn = options.spawnSync || spawnSync;

  if (platform === 'darwin') {
    const secretText = toTextSecret(rawSecret);
    const useSecurityStdin = !options.execFileSync && (Boolean(options.spawnSync) || account === UNIFIED_ACCOUNT);
    if (useSecurityStdin) {
      if (account !== UNIFIED_ACCOUNT) {
        try {
          execFn('security', ['delete-generic-password', '-s', service, '-a', account], { timeout: 10_000, stdio: 'pipe' });
        } catch (_) {}
      }
      const line = buildMacosSecurityInteractiveLine(service, account, secretText, {
        updateInPlace: account === UNIFIED_ACCOUNT
      });
      const res = spawnFn('security', ['-i'], {
        input: line,
        encoding: 'utf8',
        timeout: 10_000,
        stdio: ['pipe', 'pipe', 'pipe']
      });
      if (res.error) throw res.error;
      if (res.status !== 0) {
        throw new Error(`macOS security -i failed: ${(res.stderr || '').trim() || `exit ${res.status}`}`);
      }
      return;
    }
    if (account === UNIFIED_ACCOUNT) {
      execFn('security', ['add-generic-password', '-U', '-s', service, '-a', account, '-w', secretText], {
        timeout: 10_000,
        stdio: 'pipe'
      });
      return;
    }
    try {
      execFn('security', ['delete-generic-password', '-s', service, '-a', account], { timeout: 10_000, stdio: 'pipe' });
    } catch (_) {}
    execFn('security', ['add-generic-password', '-s', service, '-a', account, '-w', secretText, '-A'], {
      timeout: 10_000,
      stdio: 'pipe'
    });
    return;
  }

  if (platform === 'win32') {
    const target = `${service}:${account}`;
    const secretBuf = toWin32SecretBuffer(rawSecret);
    if (options.win32Cred?.write) {
      options.win32Cred.write(target, account, secretBuf);
      return;
    }
    const api = options.win32CredApi || getWin32CredApi();
    const ok = api.CredWriteW({
      Flags: 0,
      Type: 1,
      TargetName: target,
      Comment: null,
      LastWritten: { dwLowDateTime: 0, dwHighDateTime: 0 },
      CredentialBlobSize: secretBuf.length,
      CredentialBlob: secretBuf,
      Persist: 2,
      AttributeCount: 0,
      Attributes: null,
      TargetAlias: null,
      UserName: account
    }, 0);
    if (!ok) {
      const errCode = typeof api.GetLastError === 'function' ? api.GetLastError() : null;
      throw new Error(errCode ? `Windows CredWriteW failed (Win32 error ${errCode})` : 'Windows CredWriteW failed');
    }
    return;
  }

  const payloadText = toTextSecret(rawSecret);
  const linuxEnv = sanitizeLinuxKeyringEnv(options.env || process.env) || options.env;
  if (account === UNIFIED_ACCOUNT) {
    const res = spawnFn('secret-tool', ['store', '--label=Antigravity Unified', 'service', service, 'username', account], {
      input: payloadText,
      encoding: 'utf8',
      timeout: 10_000,
      ...(linuxEnv ? { env: linuxEnv } : {})
    });
    if (res.error) {
      if (/** @type {any} */ (res.error).code === 'ENOENT') {
        throw new Error("Linux Secret Service utility 'secret-tool' not found");
      }
      throw res.error;
    }
    if (res.status !== 0) {
      throw new Error(`Unified Secret Service write failed: ${(res.stderr || '').trim() || `exit ${res.status}`}`);
    }
    return;
  }
  // Linux Secret Service (write both 'login' collection and default collection for agy compatibility)
  /** @param {string | null} collection */
  const store = (collection) => {
    const args = ['store'];
    if (collection) {
      args.push(`--collection=${collection}`, `--label=Password for '${account}' on '${service}'`);
    } else {
      args.push(`--label=${service}`);
    }
    args.push('service', service, 'username', account);
    const res = spawnFn('secret-tool', args, {
      input: payloadText,
      encoding: 'utf8',
      timeout: 10_000,
      ...(linuxEnv ? { env: linuxEnv } : {})
    });
    if (res.error) {
      if (/** @type {any} */ (res.error).code === 'ENOENT') {
        throw new Error("Linux Secret Service utility 'secret-tool' not found");
      }
      throw res.error;
    }
    if (res.status !== 0) {
      throw new Error(`Linux secret-tool failed: ${(res.stderr || '').trim() || `exit ${res.status}`}`);
    }
  };

  let loginErr = null;
  let defaultErr = null;
  try { store('/org/freedesktop/secrets/collection/login'); } catch (err) { loginErr = err; }
  try { store(null); } catch (err) { defaultErr = err; }
  if (loginErr && defaultErr) throw loginErr;
}

/**
 * Write credential to OS keyring (macOS Keychain / Windows Credential Manager / Linux secret-tool).
 *
 * @param {{
 *   accessToken: string,
 *   refreshToken: string,
 *   expiryTimestamp: number,
 *   email?: string,
 *   idToken?: string | null
 * }} tokenData
 * @param {{
 *   service?: string,
 *   account?: string,
 *   platform?: NodeJS.Platform,
 *   execFileSync?: typeof execFileSync,
 *   spawnSync?: typeof spawnSync,
 *   win32Cred?: { write?: (target: string, user: string, secretBuf: Buffer) => void },
 *   win32CredApi?: any
 * }} [options]
 */
function writeToSystemKeyring(tokenData, options = {}) {
  const platform = options.platform || process.platform;
  const payloadJson = serializeKeyringPayload(tokenData);

  if (platform === 'darwin') {
    const encoded = `${KEYRING_B64_PREFIX}${Buffer.from(payloadJson, 'utf8').toString('base64')}`;
    writeRawSystemKeyring(encoded, options);
    return;
  }

  if (platform === 'win32') {
    let secretBuf = Buffer.from(payloadJson, 'utf8');
    if (secretBuf.length > WIN32_CRED_MAX_BLOB_BYTES && tokenData.idToken) {
      // Windows CRED_MAX_CREDENTIAL_BLOB_SIZE is 2560 bytes; omit optional id_token if needed.
      secretBuf = Buffer.from(serializeKeyringPayload({ ...tokenData, idToken: null }), 'utf8');
    }
    writeRawSystemKeyring(secretBuf, options);
    return;
  }

  writeRawSystemKeyring(payloadJson, options);
}

/**
 * Candidate Windows Credential Manager target names for a service/account pair.
 * go-keyring uses `<service>:<account>`, while Python keyring WinVaultKeyring uses `<account>@<service>`.
 *
 * @param {string} service
 * @param {string} account
 * @param {string} [targetNameOverride]
 * @returns {string[]}
 */
function buildWin32TargetCandidates(service, account, targetNameOverride) {
  if (targetNameOverride) return [targetNameOverride];
  const primary = `${service}:${account}`;
  if (account === ACP_ACCOUNT) {
    return [primary, `${account}@${service}`];
  }
  return [primary];
}

/**
 * Decode a raw Windows CredentialBlob buffer (UTF-8 or UTF-16LE, trimming trailing NUL bytes).
 *
 * @param {Buffer} rawBuf
 * @returns {{ refreshToken: string, email: string, projectId?: string } | null}
 */
function parseWin32CredentialBuffer(rawBuf) {
  if (!rawBuf || rawBuf.length === 0) return null;
  const utf8Parsed = parseKeyringPayload(rawBuf.toString('utf8').replace(/\0+$/g, ''));
  if (utf8Parsed) return utf8Parsed;
  if (rawBuf.length % 2 === 0) {
    return parseKeyringPayload(rawBuf.toString('utf16le').replace(/\0+$/g, ''));
  }
  return null;
}

/**
 * Read a single Windows Generic Credential target via Koffi or injected mock,
 * distinguishing authoritative `ERROR_NOT_FOUND` (1168) from unexpected Win32 errors.
 *
 * @param {string} target
 * @param {{ win32Cred?: { read?: (target: string) => Buffer | null }, win32CredApi?: any }} options
 * @returns {{ status: 'found', buf: Buffer } | { status: 'not_found', buf: null } | { status: 'unavailable', buf: null, code: string, reason: string }}
 */
function readWin32CredentialTargetDetailed(target, options) {
  if (options.win32Cred?.read) {
    const buf = options.win32Cred.read(target);
    return buf && buf.length > 0 ? { status: 'found', buf } : { status: 'not_found', buf: null };
  }
  const api = options.win32CredApi || getWin32CredApi();
  const outPtr = [null];
  const ok = api.CredReadW(target, 1, 0, outPtr);
  if (!ok) {
    const errCode = typeof api.GetLastError === 'function' ? Number(api.GetLastError()) : WIN32_ERROR_NOT_FOUND;
    if (!errCode || errCode === WIN32_ERROR_NOT_FOUND) {
      return { status: 'not_found', buf: null };
    }
    return {
      status: 'unavailable',
      buf: null,
      code: `WIN32_${errCode}`,
      reason: `Cannot read Windows credential (Win32 error ${errCode})`
    };
  }
  if (!outPtr[0]) return { status: 'not_found', buf: null };
  try {
    const cred = api.koffi.decode(outPtr[0], api.CREDENTIALW);
    if (!cred?.CredentialBlob || !(cred.CredentialBlobSize > 0)) return { status: 'not_found', buf: null };
    // Never call `koffi.view()` here: Electron's V8 Sandbox forbids external ArrayBuffers
    // (`napi_no_external_buffers_allowed`), causing Koffi's CreateView to trigger an uncatchable SIGABRT.
    const decoded = api.koffi.decode(cred.CredentialBlob, 'uint8_t', cred.CredentialBlobSize);
    if (!decoded) return { status: 'not_found', buf: null };
    const rawBuf = Buffer.from(decoded);
    return rawBuf.length > 0 ? { status: 'found', buf: rawBuf } : { status: 'not_found', buf: null };
  } finally {
    api.CredFree(outPtr[0]);
  }
}

/**
 * Read a single Windows Generic Credential target via Koffi or injected mock.
 *
 * @param {string} target
 * @param {{ win32Cred?: { read?: (target: string) => Buffer | null }, win32CredApi?: any }} options
 * @returns {Buffer | null}
 */
function readWin32CredentialTarget(target, options) {
  const res = readWin32CredentialTargetDetailed(target, options);
  return res.status === 'found' ? res.buf : null;
}

/**
 * Read raw credential payload verbatim from OS keyring (Buffer on Windows, string on POSIX).
 *
 * @param {{
 *   service?: string,
 *   account?: string,
 *   targetName?: string,
 *   platform?: NodeJS.Platform,
 *   env?: NodeJS.ProcessEnv,
 *   execFileSync?: typeof execFileSync,
 *   win32Cred?: { read?: (target: string) => Buffer | null },
 *   win32CredApi?: any
 * }} [options]
 * @returns {Buffer | string | null}
 */
function readRawSystemKeyring(options = {}) {
  const service = options.service || DEFAULT_SERVICE;
  const account = options.account || DEFAULT_ACCOUNT;
  const platform = options.platform || process.platform;
  const execFn = options.execFileSync || execFileSync;

  try {
    if (platform === 'darwin') {
      const out = execFn('security', ['find-generic-password', '-s', service, '-a', account, '-w'], {
        encoding: 'utf8',
        timeout: 10_000,
        stdio: ['ignore', 'pipe', 'pipe']
      });
      const trimmed = String(out || '').trim();
      return trimmed || null;
    }

    if (platform === 'win32') {
      const targets = buildWin32TargetCandidates(service, account, options.targetName);
      for (const target of targets) {
        const buf = readWin32CredentialTarget(target, options);
        if (buf && buf.length > 0) return buf;
      }
      return null;
    }

    const linuxEnv = sanitizeLinuxKeyringEnv(options.env || process.env) || options.env;
    const attrKeys = account === ACP_ACCOUNT ? ['username', 'account'] : ['username'];
    for (const attrKey of attrKeys) {
      try {
        const out = execFn('secret-tool', ['lookup', 'service', service, attrKey, account], {
          encoding: 'utf8',
          timeout: 10_000,
          stdio: ['ignore', 'pipe', 'pipe'],
          ...(linuxEnv ? { env: linuxEnv } : {})
        });
        const trimmed = String(out || '').trim();
        if (trimmed) return trimmed;
      } catch (err) {
        const classified = classifyLinuxSecretToolError(err);
        if (classified.kind === 'unavailable') return null;
      }
    }
    return null;
  } catch (_) {
    return null;
  }
}

/**
 * Read credential from OS keyring.
 *
 * @param {{
 *   service?: string,
 *   account?: string,
 *   platform?: NodeJS.Platform,
 *   execFileSync?: typeof execFileSync,
 *   win32Cred?: { read?: (target: string) => Buffer | null },
 *   win32CredApi?: any
 * }} [options]
 * @returns {{ refreshToken: string, email: string } | null}
 */
function readFromSystemKeyring(options = {}) {
  const raw = readRawSystemKeyring(options);
  if (!raw) return null;
  return Buffer.isBuffer(raw) ? parseWin32CredentialBuffer(raw) : parseKeyringPayload(raw);
}

/**
 * Delete credential entry from OS keyring.
 *
 * @param {{
 *   service?: string,
 *   account?: string,
 *   platform?: NodeJS.Platform,
 *   env?: NodeJS.ProcessEnv,
 *   execFileSync?: typeof execFileSync,
 *   win32Cred?: { delete?: (target: string) => void },
 *   win32CredApi?: any
 * }} [options]
 */
function deleteFromSystemKeyring(options = {}) {
  const service = options.service || DEFAULT_SERVICE;
  const account = options.account || DEFAULT_ACCOUNT;
  const platform = options.platform || process.platform;
  const execFn = options.execFileSync || execFileSync;

  try {
    if (platform === 'darwin') {
      execFn('security', ['delete-generic-password', '-s', service, '-a', account], {
        timeout: 10_000,
        stdio: 'pipe'
      });
      return;
    }

    if (platform === 'win32') {
      const target = `${service}:${account}`;
      if (options.win32Cred?.delete) {
        options.win32Cred.delete(target);
        return;
      }
      const api = options.win32CredApi || getWin32CredApi();
      api.CredDeleteW(target, 1, 0);
      return;
    }

    const linuxEnv = sanitizeLinuxKeyringEnv(options.env || process.env) || options.env;
    execFn('secret-tool', ['clear', 'service', service, 'username', account], {
      timeout: 10_000,
      stdio: 'pipe',
      ...(linuxEnv ? { env: linuxEnv } : {})
    });
  } catch (_) {}
}

/**
 * @param {typeof execFile} execAsyncFn
 * @param {string} cmd
 * @param {string[]} args
 * @param {import('node:child_process').ExecFileOptions} opts
 * @returns {Promise<string>}
 */
function execKeyringAsync(execAsyncFn, cmd, args, opts) {
  return new Promise((resolve, reject) => {
    execAsyncFn(cmd, args, { ...opts, encoding: 'utf8' }, (err, stdout, stderr) => {
      if (err) {
        if (stderr && !/** @type {any} */ (err).stderr) {
          /** @type {any} */ (err).stderr = String(stderr);
        }
        reject(err);
      } else {
        resolve(String(stdout || ''));
      }
    });
  });
}

/**
 * @param {typeof spawn} spawnAsyncFn
 * @param {string} cmd
 * @param {string[]} args
 * @param {string} input
 * @param {number} timeoutMs
 * @param {NodeJS.ProcessEnv} [env]
 */
function spawnInputAsync(spawnAsyncFn, cmd, args, input, timeoutMs, env) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let stderr = '';
    const child = spawnAsyncFn(cmd, args, {
      stdio: ['pipe', 'ignore', 'pipe'],
      ...(env ? { env } : {})
    });
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { child.kill('SIGKILL'); } catch (_) {}
      reject(new Error(`${cmd} timed out`));
    }, timeoutMs);
    timer.unref?.();

    child.stderr?.setEncoding('utf8');
    child.stderr?.on('data', (chunk) => { stderr += chunk; });
    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (/** @type {any} */ (err)?.code === 'ENOENT') {
        reject(new Error(`Linux Secret Service utility '${cmd}' not found`));
      } else {
        reject(err);
      }
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code !== 0) {
        reject(new Error(`Linux ${cmd} failed: ${stderr.trim() || `exit ${code}`}`));
      } else {
        resolve(undefined);
      }
    });
    child.stdin?.on('error', () => {});
    child.stdin?.end(input, 'utf8');
  });
}

/**
 * Non-blocking raw OS keyring write (avoids re-encoding already formatted secrets).
 *
 * @param {Buffer | string} rawSecret
 * @param {{
 *   service?: string,
 *   account?: string,
 *   platform?: NodeJS.Platform,
 *   env?: NodeJS.ProcessEnv,
 *   execFile?: typeof execFile,
 *   spawn?: typeof spawn,
 *   execFileSync?: typeof execFileSync,
 *   spawnSync?: typeof spawnSync,
 *   win32Cred?: { write?: (target: string, user: string, secretBuf: Buffer) => void },
 *   win32CredApi?: any
 * }} [options]
 */
async function writeRawSystemKeyringAsync(rawSecret, options = {}) {
  const platform = options.platform || process.platform;
  if (options.execFileSync || options.spawnSync || options.win32Cred || options.win32CredApi || platform === 'win32') {
    writeRawSystemKeyring(rawSecret, options);
    return;
  }

  const service = options.service || DEFAULT_SERVICE;
  const account = options.account || DEFAULT_ACCOUNT;
  const execAsyncFn = options.execFile || execFile;
  const spawnAsyncFn = options.spawn || spawn;
  const secretText = toTextSecret(rawSecret);

  if (platform === 'darwin') {
    const useSecurityStdin = (!options.execFile || Boolean(options.spawn)) && (Boolean(options.spawn) || account === UNIFIED_ACCOUNT);
    if (useSecurityStdin) {
      if (account !== UNIFIED_ACCOUNT) {
        try {
          await execKeyringAsync(execAsyncFn, 'security', ['delete-generic-password', '-s', service, '-a', account], { timeout: 10_000 });
        } catch (_) {}
      }
      const line = buildMacosSecurityInteractiveLine(service, account, secretText, {
        updateInPlace: account === UNIFIED_ACCOUNT
      });
      await spawnInputAsync(spawnAsyncFn, 'security', ['-i'], line, 10_000);
      return;
    }
    if (account === UNIFIED_ACCOUNT) {
      await execKeyringAsync(execAsyncFn, 'security', ['add-generic-password', '-U', '-s', service, '-a', account, '-w', secretText], { timeout: 10_000 });
      return;
    }
    try {
      await execKeyringAsync(execAsyncFn, 'security', ['delete-generic-password', '-s', service, '-a', account], { timeout: 10_000 });
    } catch (_) {}
    await execKeyringAsync(execAsyncFn, 'security', ['add-generic-password', '-s', service, '-a', account, '-w', secretText, '-A'], { timeout: 10_000 });
    return;
  }

  const linuxEnv = sanitizeLinuxKeyringEnv(options.env || process.env) || options.env;
  if (account === UNIFIED_ACCOUNT) {
    await spawnInputAsync(
      spawnAsyncFn,
      'secret-tool',
      ['store', '--label=Antigravity Unified', 'service', service, 'username', account],
      secretText,
      10_000,
      linuxEnv
    );
    return;
  }
  /** @param {string | null} collection */
  const storeAsync = (collection) => {
    const args = ['store'];
    if (collection) {
      args.push(`--collection=${collection}`, `--label=Password for '${account}' on '${service}'`);
    } else {
      args.push(`--label=${service}`);
    }
    args.push('service', service, 'username', account);
    return spawnInputAsync(spawnAsyncFn, 'secret-tool', args, secretText, 10_000, linuxEnv);
  };

  let loginErr = null;
  let defaultErr = null;
  try { await storeAsync('/org/freedesktop/secrets/collection/login'); } catch (err) { loginErr = err; }
  try { await storeAsync(null); } catch (err) { defaultErr = err; }
  if (loginErr && defaultErr) throw loginErr;
}

/**
 * Non-blocking OS keyring write (avoids freezing Electron's main thread on macOS/Linux).
 *
 * @param {{
 *   accessToken: string,
 *   refreshToken: string,
 *   expiryTimestamp: number,
 *   email?: string,
 *   idToken?: string | null
 * }} tokenData
 * @param {{
 *   service?: string,
 *   account?: string,
 *   platform?: NodeJS.Platform,
 *   execFile?: typeof execFile,
 *   spawn?: typeof spawn,
 *   execFileSync?: typeof execFileSync,
 *   spawnSync?: typeof spawnSync,
 *   win32Cred?: { write?: (target: string, user: string, secretBuf: Buffer) => void },
 *   win32CredApi?: any
 * }} [options]
 */
async function writeToSystemKeyringAsync(tokenData, options = {}) {
  const platform = options.platform || process.platform;
  const payloadJson = serializeKeyringPayload(tokenData);

  if (platform === 'darwin') {
    const encoded = `${KEYRING_B64_PREFIX}${Buffer.from(payloadJson, 'utf8').toString('base64')}`;
    await writeRawSystemKeyringAsync(encoded, options);
    return;
  }

  if (platform === 'win32') {
    let secretBuf = Buffer.from(payloadJson, 'utf8');
    if (secretBuf.length > WIN32_CRED_MAX_BLOB_BYTES && tokenData.idToken) {
      // Windows CRED_MAX_CREDENTIAL_BLOB_SIZE is 2560 bytes; omit optional id_token if needed.
      secretBuf = Buffer.from(serializeKeyringPayload({ ...tokenData, idToken: null }), 'utf8');
    }
    await writeRawSystemKeyringAsync(secretBuf, options);
    return;
  }

  await writeRawSystemKeyringAsync(payloadJson, options);
}

/**
 * On Linux GNOME Keyring, `secret-tool lookup` exits with code 1 and EMPTY stderr both when an item
 * is genuinely absent AND when the default Secret Service collection is locked (headless / GDM login
 * screen). Disambiguate via D-Bus `org.freedesktop.Secret.Collection.Locked` (with `secret-tool search`
 * fallback when `busctl` is absent) so locked keyrings always fail closed instead of looking `not_found`.
 *
 * @param {{
 *   execAsyncFn: typeof execFile,
 *   service: string,
 *   account: string,
 *   attrKey: string,
 *   env?: NodeJS.ProcessEnv
 * }} params
 * @returns {Promise<{ locked: boolean, reason: string }>}
 */
async function probeLinuxKeyringLockedAsync({ execAsyncFn, service, account, attrKey, env }) {
  const execOpts = { timeout: 3000, ...(env ? { env } : {}) };
  try {
    const out = await execKeyringAsync(
      execAsyncFn,
      'busctl',
      [
        '--user',
        'get-property',
        'org.freedesktop.secrets',
        '/org/freedesktop/secrets/aliases/default',
        'org.freedesktop.Secret.Collection',
        'Locked'
      ],
      execOpts
    );
    const trimmed = String(out || '').trim().toLowerCase();
    if (trimmed === 'b true') {
      return { locked: true, reason: 'Linux Secret Service default collection is locked' };
    }
    if (trimmed === 'b false') {
      return { locked: false, reason: '' };
    }
  } catch (_) {}

  try {
    const searchRes = await new Promise((resolve) => {
      execAsyncFn(
        'secret-tool',
        ['search', 'service', service, attrKey, account],
        { ...execOpts, encoding: 'utf8' },
        (err, stdout, stderr) => {
          resolve({
            err,
            stdout: String(stdout || ''),
            stderr: String(stderr || '')
          });
        }
      );
    });
    const combined = `${searchRes.stderr}\n${searchRes.stdout}`.toLowerCase();
    if (
      combined.includes('locked')
      || combined.includes('cannot get secret')
      || /^\[\//m.test(searchRes.stdout)
    ) {
      return {
        locked: true,
        reason: searchRes.stderr.trim() || 'Linux Secret Service object is locked'
      };
    }
  } catch (_) {}

  return { locked: false, reason: '' };
}

/**
 * Non-blocking raw OS keyring read with structured status (found / not_found / unavailable)
 * so multi-account scans can short-circuit when `secret-tool` / D-Bus / Win32 Cred API is unavailable.
 *
 * @param {{
 *   service?: string,
 *   account?: string,
 *   targetName?: string,
 *   platform?: NodeJS.Platform,
 *   env?: NodeJS.ProcessEnv,
 *   strictNotFound?: boolean,
 *   probeLinuxLocked?: boolean,
 *   execFile?: typeof execFile,
 *   execFileSync?: typeof execFileSync,
 *   win32Cred?: { read?: (target: string) => Buffer | null },
 *   win32CredApi?: any
 * }} [options]
 * @returns {Promise<{ status: 'found' | 'not_found' | 'unavailable', raw: Buffer | string | null, reason?: string, code?: string }>}
 */
async function readRawSystemKeyringDetailedAsync(options = {}) {
  const platform = options.platform || process.platform;
  if (platform === 'win32') {
    const service = options.service || DEFAULT_SERVICE;
    const account = options.account || DEFAULT_ACCOUNT;
    const targets = buildWin32TargetCandidates(service, account, options.targetName);
    try {
      for (const target of targets) {
        const res = readWin32CredentialTargetDetailed(target, options);
        if (res.status === 'found') {
          return { status: 'found', raw: res.buf };
        }
        if (res.status === 'unavailable') {
          return {
            status: 'unavailable',
            raw: null,
            code: res.code,
            reason: res.reason
          };
        }
      }
      return { status: 'not_found', raw: null };
    } catch (err) {
      return {
        status: 'unavailable',
        raw: null,
        code: String(/** @type {any} */ (err)?.code || 'WIN32_CRED_ERROR'),
        reason: err instanceof Error ? err.message : String(err)
      };
    }
  }

  if (options.execFileSync || options.win32Cred || options.win32CredApi) {
    const raw = readRawSystemKeyring(options);
    return raw ? { status: 'found', raw } : { status: 'not_found', raw: null };
  }

  const service = options.service || DEFAULT_SERVICE;
  const account = options.account || DEFAULT_ACCOUNT;
  const execAsyncFn = options.execFile || execFile;

  if (platform === 'darwin') {
    try {
      const out = await execKeyringAsync(execAsyncFn, 'security', ['find-generic-password', '-s', service, '-a', account, '-w'], { timeout: 10_000 });
      const trimmed = String(out || '').trim();
      return trimmed ? { status: 'found', raw: trimmed } : { status: 'not_found', raw: null };
    } catch (err) {
      const classified = classifyMacosSecurityError(err);
      if (classified.kind === 'unavailable') {
        return {
          status: 'unavailable',
          raw: null,
          reason: classified.reason,
          code: classified.code
        };
      }
      return { status: 'not_found', raw: null };
    }
  }

  const linuxEnv = sanitizeLinuxKeyringEnv(options.env || process.env) || options.env;
  const strictNotFound = Boolean(options.strictNotFound || account === UNIFIED_ACCOUNT);
  const attrKeys = account === ACP_ACCOUNT ? ['username', 'account'] : ['username'];
  for (const attrKey of attrKeys) {
    try {
      const out = await execKeyringAsync(
        execAsyncFn,
        'secret-tool',
        ['lookup', 'service', service, attrKey, account],
        { timeout: 10_000, ...(linuxEnv ? { env: linuxEnv } : {}) }
      );
      const trimmed = String(out || '').trim();
      if (trimmed) return { status: 'found', raw: trimmed };
    } catch (err) {
      const classified = classifyLinuxSecretToolError(err, '', { strictNotFound });
      if (classified.kind === 'unavailable') {
        return {
          status: 'unavailable',
          raw: null,
          reason: classified.reason,
          code: classified.code
        };
      }
    }
  }
  if (!options.execFile || options.probeLinuxLocked === true) {
    const lockProbe = await probeLinuxKeyringLockedAsync({
      execAsyncFn,
      service,
      account,
      attrKey: attrKeys[0],
      env: linuxEnv
    });
    if (lockProbe.locked) {
      return {
        status: 'unavailable',
        raw: null,
        code: 'KEYRING_LOCKED',
        reason: lockProbe.reason
      };
    }
  }
  return { status: 'not_found', raw: null };
}

/**
 * Non-blocking raw OS keyring read.
 *
 * @param {{
 *   service?: string,
 *   account?: string,
 *   targetName?: string,
 *   platform?: NodeJS.Platform,
 *   env?: NodeJS.ProcessEnv,
 *   strictNotFound?: boolean,
 *   execFile?: typeof execFile,
 *   execFileSync?: typeof execFileSync,
 *   win32Cred?: { read?: (target: string) => Buffer | null },
 *   win32CredApi?: any
 * }} [options]
 * @returns {Promise<Buffer | string | null>}
 */
async function readRawSystemKeyringAsync(options = {}) {
  const res = await readRawSystemKeyringDetailedAsync(options);
  return res.status === 'found' ? res.raw : null;
}

/**
 * Normalize a raw keyring payload (Buffer or string) to trimmed UTF-8 text for exact read-back equality.
 * @param {Buffer | string | null | undefined} raw
 * @returns {string}
 */
function normalizeRawKeyringComparable(raw) {
  if (raw === null || raw === undefined) return '';
  if (Buffer.isBuffer(raw)) {
    return raw.toString('utf8').replace(/\0+$/g, '').trim();
  }
  return String(raw).trim();
}

/**
 * Update (or authoritatively create when `allowCreate: true`) Antigravity 2.40+
 * `gemini:antigravity-unified` keyring credentials.
 *
 * @param {{
 *   accessToken: string,
 *   refreshToken: string,
 *   expiresIn?: number,
 *   expiryTimestamp: number,
 *   email?: string,
 *   idToken?: string | null,
 *   oauthClientKey?: string | null,
 *   channelTokens?: Record<string, any>
 * }} tokenData
 * @param {{
 *   service?: string,
 *   account?: string,
 *   platform?: NodeJS.Platform,
 *   env?: NodeJS.ProcessEnv,
 *   allowCreate?: boolean,
 *   requireExisting?: boolean,
 *   execFileSync?: typeof execFileSync,
 *   spawnSync?: typeof spawnSync,
 *   win32Cred?: { read?: (target: string) => Buffer | null, write?: (target: string, user: string, secretBuf: Buffer) => void },
 *   win32CredApi?: any
 * }} [options]
 * @returns {{ updated: boolean, created?: boolean, reason?: string }}
 */
function syncUnifiedAppKeyring(tokenData, options = {}) {
  const platform = options.platform || process.platform;
  const unifiedOpts = {
    ...options,
    platform,
    service: options.service || DEFAULT_SERVICE,
    account: options.account || UNIFIED_ACCOUNT
  };
  let existing = readRawSystemKeyring(unifiedOpts);
  let created = false;
  if (!existing) {
    if (options.allowCreate) {
      existing = buildInitialUnifiedTemplate(tokenData.email, platform);
      created = true;
    } else if (options.requireExisting) {
      throw new Error('Antigravity unified keyring credential is missing; please sign in once in Antigravity to rebuild it');
    } else {
      return { updated: false, reason: 'not_found' };
    }
  }
  const updatedPayload = buildUnifiedAppPayload(existing, tokenData, unifiedOpts);
  if (created || normalizeRawKeyringComparable(existing) !== updatedPayload.trim()) {
    writeRawSystemKeyring(updatedPayload, unifiedOpts);
  }
  return { updated: true, created };
}

/**
 * Non-blocking variant of `syncUnifiedAppKeyring` matching v5.0.8 `integration.rs::sync_unified_with`:
 * - Only an authoritative `not_found` permits creating a fresh template when `allowCreate: true`.
 * - Locked/denied/unavailable/corrupt records fail closed without writing.
 * - Verifies exact read-back equality after write.
 *
 * @param {{
 *   accessToken: string,
 *   refreshToken: string,
 *   expiresIn?: number,
 *   expiryTimestamp: number,
 *   email?: string,
 *   idToken?: string | null,
 *   oauthClientKey?: string | null,
 *   channelTokens?: Record<string, any>
 * }} tokenData
 * @param {{
 *   service?: string,
 *   account?: string,
 *   platform?: NodeJS.Platform,
 *   env?: NodeJS.ProcessEnv,
 *   allowCreate?: boolean,
 *   requireExisting?: boolean,
 *   verifyReadBack?: boolean,
 *   execFile?: typeof execFile,
 *   spawn?: typeof spawn,
 *   execFileSync?: typeof execFileSync,
 *   spawnSync?: typeof spawnSync,
 *   win32Cred?: { read?: (target: string) => Buffer | null, write?: (target: string, user: string, secretBuf: Buffer) => void },
 *   win32CredApi?: any
 * }} [options]
 * @returns {Promise<{ updated: boolean, created?: boolean, status?: string, reason?: string }>}
 */
async function syncUnifiedAppKeyringAsync(tokenData, options = {}) {
  const platform = options.platform || process.platform;
  const unifiedOpts = {
    ...options,
    platform,
    service: options.service || DEFAULT_SERVICE,
    account: options.account || UNIFIED_ACCOUNT,
    strictNotFound: true
  };
  const detail = await readRawSystemKeyringDetailedAsync(unifiedOpts);
  if (detail.status === 'unavailable') {
    const err = new Error(detail.reason || 'System keyring is unavailable while reading unified credential');
    /** @type {any} */ (err).code = detail.code || 'KEYRING_UNAVAILABLE';
    /** @type {any} */ (err).keyringStatus = 'unavailable';
    throw err;
  }
  /** @type {Buffer | string} */
  let baselineRaw;
  let created = false;
  if (detail.status === 'not_found' || !detail.raw) {
    if (options.allowCreate) {
      baselineRaw = buildInitialUnifiedTemplate(tokenData.email, platform);
      created = true;
    } else if (options.requireExisting) {
      const err = new Error('Antigravity unified keyring credential is missing; please sign in once in Antigravity to rebuild it');
      /** @type {any} */ (err).code = 'UNIFIED_KEYRING_NOT_FOUND';
      /** @type {any} */ (err).keyringStatus = 'not_found';
      throw err;
    } else {
      return { updated: false, status: 'not_found', reason: 'not_found' };
    }
  } else {
    baselineRaw = detail.raw;
  }

  const updatedPayload = buildUnifiedAppPayload(baselineRaw, tokenData, unifiedOpts);
  if (created || normalizeRawKeyringComparable(baselineRaw) !== updatedPayload.trim()) {
    await writeRawSystemKeyringAsync(updatedPayload, unifiedOpts);
  }

  if (options.verifyReadBack !== false) {
    const readBack = await readRawSystemKeyringDetailedAsync(unifiedOpts);
    if (readBack.status !== 'found' || !readBack.raw) {
      const err = new Error('Unified Keychain credential disappeared after writing');
      /** @type {any} */ (err).code = 'UNIFIED_KEYRING_VERIFY_FAILED';
      throw err;
    }
    const actualText = normalizeRawKeyringComparable(readBack.raw);
    if (actualText !== updatedPayload.trim()) {
      const err = new Error('Unified Keychain credential verification failed');
      /** @type {any} */ (err).code = 'UNIFIED_KEYRING_MISMATCH';
      throw err;
    }
  }
  return { updated: true, created, status: created ? 'created' : 'updated' };
}

/**
 * Activate and synchronize an Antigravity 2.40+ Unified session matching v5.0.8
 * `integration.rs::sync_unified_session`:
 * 1. Inspects `~/.gemini/antigravity-unified-session` (failing closed on symlinks/dirs).
 * 2. Activates when Classic `version >= 2.40.0` or when version is unknown and marker already exists.
 * 3. Synchronizes & verifies `gemini:antigravity-unified` (creating cleanly on authoritative `not_found`).
 * 4. Publishes the marker LAST using `O_CREAT | O_EXCL` (`wx`), never truncating an existing marker.
 *
 * @param {Parameters<typeof syncUnifiedAppKeyringAsync>[0]} tokenData
 * @param {Parameters<typeof syncUnifiedAppKeyringAsync>[1] & {
 *   version?: string | null,
 *   markerPath?: string,
 *   geminiDir?: string,
 *   home?: string,
 *   fs?: typeof fs
 * }} [options]
 * @returns {Promise<{
 *   updated: boolean,
 *   activated: boolean,
 *   created?: boolean,
 *   markerCreated: boolean,
 *   markerPath: string,
 *   status: string
 * }>}
 */
async function syncUnifiedSessionAsync(tokenData, options = {}) {
  const fsApi = options.fs || fs;
  const markerPath = resolveUnifiedMarkerPath(options);

  let markerExists = false;
  try {
    const st = await fsApi.promises.lstat(markerPath);
    if (!st.isFile() || st.isSymbolicLink()) {
      const err = new Error('Invalid Unified session marker');
      /** @type {any} */ (err).code = 'INVALID_UNIFIED_MARKER';
      throw err;
    }
    markerExists = true;
  } catch (err) {
    if (/** @type {any} */ (err)?.code === 'INVALID_UNIFIED_MARKER') {
      throw err;
    }
    if (/** @type {any} */ (err)?.code !== 'ENOENT') {
      const wrap = new Error(`Cannot inspect Unified session marker: ${err instanceof Error ? err.message : String(err)}`, { cause: err });
      /** @type {any} */ (wrap).code = 'UNIFIED_MARKER_UNREADABLE';
      throw wrap;
    }
  }

  const version = typeof options.version === 'string' && options.version.trim() ? options.version.trim() : null;
  const shouldSync = version ? usesUnifiedAppKeyring(version) : markerExists;
  if (!shouldSync) {
    return {
      updated: false,
      activated: false,
      markerCreated: false,
      markerPath,
      status: 'skipped'
    };
  }

  if (!markerExists) {
    const parent = path.dirname(markerPath);
    await fsApi.promises.mkdir(parent, { recursive: true });
  }

  const syncRes = await syncUnifiedAppKeyringAsync(tokenData, {
    ...options,
    allowCreate: true,
    requireExisting: false
  });

  let markerCreated = false;
  if (!markerExists) {
    try {
      const fh = await fsApi.promises.open(markerPath, 'wx', 0o600);
      await fh.close();
      markerCreated = true;
    } catch (err) {
      if (/** @type {any} */ (err)?.code === 'EEXIST') {
        const st = await fsApi.promises.lstat(markerPath).catch(() => null);
        if (!st || !st.isFile() || st.isSymbolicLink()) {
          throw new Error('Cannot create Unified session marker: existing path is not a regular file', { cause: err });
        }
      } else {
        throw new Error(`Cannot create Unified session marker: ${err instanceof Error ? err.message : String(err)}`, { cause: err });
      }
    }
  }

  return {
    updated: Boolean(syncRes.updated),
    activated: true,
    created: Boolean(syncRes.created),
    markerCreated,
    markerPath,
    status: syncRes.status || 'updated'
  };
}

/**
 * Non-blocking OS keyring read.
 *
 * @param {{
 *   service?: string,
 *   account?: string,
 *   platform?: NodeJS.Platform,
 *   execFile?: typeof execFile,
 *   execFileSync?: typeof execFileSync,
 *   win32Cred?: { read?: (target: string) => Buffer | null },
 *   win32CredApi?: any
 * }} [options]
 * @returns {Promise<{ refreshToken: string, email: string } | null>}
 */
async function readFromSystemKeyringAsync(options = {}) {
  const raw = await readRawSystemKeyringAsync(options);
  if (!raw) return null;
  return Buffer.isBuffer(raw) ? parseWin32CredentialBuffer(raw) : parseKeyringPayload(raw);
}

/**
 * Non-blocking delete from OS keyring.
 *
 * @param {{
 *   service?: string,
 *   account?: string,
 *   platform?: NodeJS.Platform,
 *   env?: NodeJS.ProcessEnv,
 *   execFile?: typeof execFile,
 *   execFileSync?: typeof execFileSync,
 *   win32Cred?: { delete?: (target: string) => void },
 *   win32CredApi?: any
 * }} [options]
 */
async function deleteFromSystemKeyringAsync(options = {}) {
  const platform = options.platform || process.platform;
  if (options.execFileSync || options.win32Cred || options.win32CredApi || platform === 'win32') {
    deleteFromSystemKeyring(options);
    return;
  }
  const service = options.service || DEFAULT_SERVICE;
  const account = options.account || DEFAULT_ACCOUNT;
  const execAsyncFn = options.execFile || execFile;

  try {
    if (platform === 'darwin') {
      await execKeyringAsync(execAsyncFn, 'security', ['delete-generic-password', '-s', service, '-a', account], { timeout: 10_000 });
      return;
    }
    const linuxEnv = sanitizeLinuxKeyringEnv(options.env || process.env) || options.env;
    await execKeyringAsync(
      execAsyncFn,
      'secret-tool',
      ['clear', 'service', service, 'username', account],
      { timeout: 10_000, ...(linuxEnv ? { env: linuxEnv } : {}) }
    );
  } catch (_) {}
}

module.exports = {
  ACP_ACCOUNT,
  DEFAULT_ACCOUNT,
  DEFAULT_SERVICE,
  KEYRING_B64_PREFIX,
  UNIFIED_ACCOUNT,
  WIN32_CRED_MAX_BLOB_BYTES,
  buildInitialUnifiedTemplate,
  buildMacosSecurityInteractiveLine,
  buildUnifiedAppPayload,
  buildWin32TargetCandidates,
  classifyLinuxSecretToolError,
  classifyMacosSecurityError,
  createWin32CredApi,
  decodeKeyringRawText,
  deleteFromSystemKeyring,
  deleteFromSystemKeyringAsync,
  parseKeyringPayload,
  parseWin32CredentialBuffer,
  readFromSystemKeyring,
  readFromSystemKeyringAsync,
  readRawSystemKeyring,
  readRawSystemKeyringAsync,
  readRawSystemKeyringDetailedAsync,
  resolveUnifiedMarkerPath,
  sanitizeLinuxKeyringEnv,
  serializeKeyringPayload,
  syncUnifiedAppKeyring,
  syncUnifiedAppKeyringAsync,
  syncUnifiedSessionAsync,
  usesUnifiedAppKeyring,
  writeRawSystemKeyring,
  writeRawSystemKeyringAsync,
  writeToSystemKeyring,
  writeToSystemKeyringAsync
};
