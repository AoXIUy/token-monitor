// @ts-check
'use strict';

const { execFile, execFileSync, spawn, spawnSync } = require('node:child_process');

const DEFAULT_SERVICE = 'gemini';
const DEFAULT_ACCOUNT = 'antigravity';
const UNIFIED_ACCOUNT = 'antigravity-unified';
const ACP_ACCOUNT = 'antigravity-acp';
const KEYRING_B64_PREFIX = 'go-keyring-base64:';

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
 *
 * @param {any} err
 * @param {string} [stderrText]
 * @returns {{ kind: 'not_found' | 'unavailable', reason: string, code?: string }}
 */
function classifyLinuxSecretToolError(err, stderrText = '') {
  const code = String(err?.code || '');
  const stderr = String(stderrText || err?.stderr || '').trim();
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
 * Update an existing Antigravity 2.40+ `gemini:antigravity-unified` keyring payload in-place,
 * preserving client-owned metadata (`writer_id`, etc.) and original base64 wrapping while aligning
 * the `unified` flag with `tokenData.oauthClientKey` when known so standard consumer refresh tokens
 * (`1071006060591-...`) are refreshed via Antigravity's consumer OAuth client rather than failing
 * with `unauthorized_client` against the unified/GCP client (`884354919052-...`).
 *
 * @param {Buffer | string} rawExisting
 * @param {{
 *   accessToken: string,
 *   refreshToken: string,
 *   expiryTimestamp: number,
 *   email?: string,
 *   idToken?: string | null,
 *   oauthClientKey?: string | null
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

  const expiryRaw = Number(tokenData.expiryTimestamp);
  const expiryMs = Number.isFinite(expiryRaw) && expiryRaw > 0
    ? (expiryRaw > 10_000_000_000 ? Math.trunc(expiryRaw) : Math.trunc(expiryRaw * 1000))
    : 0;
  const iso = (expiryMs > 0 ? new Date(expiryMs) : new Date()).toISOString();
  const microIso = iso.replace(/\.(\d{3})Z$/, '.$1000Z');

  const clientKey = String(tokenData.oauthClientKey || '').trim().toLowerCase();
  const hasExplicitClientKey = Boolean(clientKey);
  const isUnifiedOAuthClient = hasExplicitClientKey
    && (clientKey === 'antigravity_gcp' || clientKey.includes('gcp') || clientKey.includes('vertex'));

  const nextObj = {
    ...parsed,
    token: {
      ...parsed.token,
      access_token: String(tokenData.accessToken || ''),
      refresh_token: String(tokenData.refreshToken || ''),
      token_type: 'Bearer',
      expiry: microIso,
      expires_in: 3599
    },
    ...(hasExplicitClientKey ? { unified: isUnifiedOAuthClient } : {}),
    ...(tokenData.email ? { id_token_email: String(tokenData.email) } : {})
  };
  if (tokenData.idToken) {
    nextObj.id_token = String(tokenData.idToken);
  } else if (Object.prototype.hasOwnProperty.call(nextObj, 'id_token')) {
    nextObj.id_token = null;
  }

  /** @param {Record<string, any>} obj */
  const encodePayload = (obj) => {
    const raw = JSON.stringify(obj);
    return decoded.base64Wrapped
      ? `${KEYRING_B64_PREFIX}${Buffer.from(raw, 'utf8').toString('base64')}`
      : raw;
  };
  let encoded = encodePayload(nextObj);
  // Check Win32 CredWriteW 2560-byte limit AFTER go-keyring-base64 wrapping
  // (Base64 adds ~33% + 18-byte prefix). Drop id_token first, then unwrap
  // to plain UTF-8 JSON if still oversized.
  if (platform === 'win32' && Buffer.byteLength(encoded, 'utf8') > WIN32_CRED_MAX_BLOB_BYTES) {
    const trimmedObj = { ...nextObj };
    delete trimmedObj.id_token;
    encoded = encodePayload(trimmedObj);
    if (Buffer.byteLength(encoded, 'utf8') > WIN32_CRED_MAX_BLOB_BYTES && decoded.base64Wrapped) {
      encoded = JSON.stringify(trimmedObj);
    }
  }
  return encoded;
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
 * Read a single Windows Generic Credential target via Koffi or injected mock.
 *
 * @param {string} target
 * @param {{ win32Cred?: { read?: (target: string) => Buffer | null }, win32CredApi?: any }} options
 * @returns {Buffer | null}
 */
function readWin32CredentialTarget(target, options) {
  if (options.win32Cred?.read) {
    const buf = options.win32Cred.read(target);
    return buf && buf.length > 0 ? buf : null;
  }
  const api = options.win32CredApi || getWin32CredApi();
  const outPtr = [null];
  const ok = api.CredReadW(target, 1, 0, outPtr);
  if (!ok || !outPtr[0]) return null;
  try {
    const cred = api.koffi.decode(outPtr[0], api.CREDENTIALW);
    if (!cred?.CredentialBlob || !(cred.CredentialBlobSize > 0)) return null;
    // Never call `koffi.view()` here: Electron's V8 Sandbox forbids external ArrayBuffers
    // (`napi_no_external_buffers_allowed`), causing Koffi's CreateView to trigger an uncatchable SIGABRT.
    const decoded = api.koffi.decode(cred.CredentialBlob, 'uint8_t', cred.CredentialBlobSize);
    if (!decoded) return null;
    const rawBuf = Buffer.from(decoded);
    return rawBuf.length > 0 ? rawBuf : null;
  } finally {
    api.CredFree(outPtr[0]);
  }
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
    try {
      await execKeyringAsync(execAsyncFn, 'security', ['delete-generic-password', '-s', service, '-a', account], { timeout: 10_000 });
    } catch (_) {}
    await execKeyringAsync(execAsyncFn, 'security', ['add-generic-password', '-s', service, '-a', account, '-w', secretText, '-A'], { timeout: 10_000 });
    return;
  }

  const linuxEnv = sanitizeLinuxKeyringEnv(options.env || process.env) || options.env;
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
 * Non-blocking raw OS keyring read with structured status (found / not_found / unavailable)
 * so multi-account scans can short-circuit when `secret-tool` / D-Bus / Win32 Cred API is unavailable.
 *
 * @param {{
 *   service?: string,
 *   account?: string,
 *   targetName?: string,
 *   platform?: NodeJS.Platform,
 *   env?: NodeJS.ProcessEnv,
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
        const buf = readWin32CredentialTarget(target, options);
        if (buf && buf.length > 0) {
          return { status: 'found', raw: buf };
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
    } catch (_) {
      return { status: 'not_found', raw: null };
    }
  }

  const linuxEnv = sanitizeLinuxKeyringEnv(options.env || process.env) || options.env;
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
      const classified = classifyLinuxSecretToolError(err);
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
 * Update an existing Antigravity 2.40+ `gemini:antigravity-unified` keyring credential in-place.
 * Never fabricates a new unified entry when none exists unless `requireExisting` is set (throws).
 *
 * @param {{
 *   accessToken: string,
 *   refreshToken: string,
 *   expiryTimestamp: number,
 *   email?: string,
 *   idToken?: string | null,
 *   oauthClientKey?: string | null
 * }} tokenData
 * @param {{
 *   service?: string,
 *   account?: string,
 *   platform?: NodeJS.Platform,
 *   env?: NodeJS.ProcessEnv,
 *   requireExisting?: boolean,
 *   execFileSync?: typeof execFileSync,
 *   spawnSync?: typeof spawnSync,
 *   win32Cred?: { read?: (target: string) => Buffer | null, write?: (target: string, user: string, secretBuf: Buffer) => void },
 *   win32CredApi?: any
 * }} [options]
 * @returns {{ updated: boolean, reason?: string }}
 */
function syncUnifiedAppKeyring(tokenData, options = {}) {
  const unifiedOpts = {
    ...options,
    service: options.service || DEFAULT_SERVICE,
    account: options.account || UNIFIED_ACCOUNT
  };
  const existing = readRawSystemKeyring(unifiedOpts);
  if (!existing) {
    if (options.requireExisting) {
      throw new Error('Antigravity unified keyring credential is missing; please sign in once in Antigravity to rebuild it');
    }
    return { updated: false, reason: 'not_found' };
  }
  const updatedPayload = buildUnifiedAppPayload(existing, tokenData, unifiedOpts);
  writeRawSystemKeyring(updatedPayload, unifiedOpts);
  return { updated: true };
}

/**
 * Non-blocking variant of `syncUnifiedAppKeyring`.
 *
 * @param {{
 *   accessToken: string,
 *   refreshToken: string,
 *   expiryTimestamp: number,
 *   email?: string,
 *   idToken?: string | null,
 *   oauthClientKey?: string | null
 * }} tokenData
 * @param {{
 *   service?: string,
 *   account?: string,
 *   platform?: NodeJS.Platform,
 *   env?: NodeJS.ProcessEnv,
 *   requireExisting?: boolean,
 *   verifyReadBack?: boolean,
 *   execFile?: typeof execFile,
 *   spawn?: typeof spawn,
 *   execFileSync?: typeof execFileSync,
 *   spawnSync?: typeof spawnSync,
 *   win32Cred?: { read?: (target: string) => Buffer | null, write?: (target: string, user: string, secretBuf: Buffer) => void },
 *   win32CredApi?: any
 * }} [options]
 * @returns {Promise<{ updated: boolean, status?: string, reason?: string }>}
 */
async function syncUnifiedAppKeyringAsync(tokenData, options = {}) {
  const unifiedOpts = {
    ...options,
    service: options.service || DEFAULT_SERVICE,
    account: options.account || UNIFIED_ACCOUNT
  };
  const detail = await readRawSystemKeyringDetailedAsync(unifiedOpts);
  if (detail.status === 'unavailable') {
    const err = new Error(detail.reason || 'System keyring is unavailable while reading unified credential');
    /** @type {any} */ (err).code = detail.code || 'KEYRING_UNAVAILABLE';
    /** @type {any} */ (err).keyringStatus = 'unavailable';
    throw err;
  }
  if (detail.status === 'not_found' || !detail.raw) {
    if (options.requireExisting) {
      const err = new Error('Antigravity unified keyring credential is missing; please sign in once in Antigravity to rebuild it');
      /** @type {any} */ (err).code = 'UNIFIED_KEYRING_NOT_FOUND';
      /** @type {any} */ (err).keyringStatus = 'not_found';
      throw err;
    }
    return { updated: false, status: 'not_found', reason: 'not_found' };
  }
  const updatedPayload = buildUnifiedAppPayload(detail.raw, tokenData, unifiedOpts);
  await writeRawSystemKeyringAsync(updatedPayload, unifiedOpts);

  if (options.verifyReadBack !== false) {
    const readBack = await readRawSystemKeyringDetailedAsync(unifiedOpts);
    if (readBack.status !== 'found' || !readBack.raw) {
      const err = new Error('Could not verify unified keyring credential after write');
      /** @type {any} */ (err).code = 'UNIFIED_KEYRING_VERIFY_FAILED';
      throw err;
    }
    const parsedBack = Buffer.isBuffer(readBack.raw)
      ? parseWin32CredentialBuffer(readBack.raw)
      : parseKeyringPayload(String(readBack.raw));
    if (!parsedBack || parsedBack.refreshToken !== String(tokenData.refreshToken || '')) {
      const err = new Error('Unified keyring credential read-back did not match written token');
      /** @type {any} */ (err).code = 'UNIFIED_KEYRING_MISMATCH';
      throw err;
    }
  }
  return { updated: true, status: 'updated' };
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
  buildUnifiedAppPayload,
  buildWin32TargetCandidates,
  classifyLinuxSecretToolError,
  createWin32CredApi,
  deleteFromSystemKeyring,
  deleteFromSystemKeyringAsync,
  parseKeyringPayload,
  parseWin32CredentialBuffer,
  readFromSystemKeyring,
  readFromSystemKeyringAsync,
  readRawSystemKeyring,
  readRawSystemKeyringAsync,
  readRawSystemKeyringDetailedAsync,
  sanitizeLinuxKeyringEnv,
  serializeKeyringPayload,
  syncUnifiedAppKeyring,
  syncUnifiedAppKeyringAsync,
  writeRawSystemKeyring,
  writeRawSystemKeyringAsync,
  writeToSystemKeyring,
  writeToSystemKeyringAsync
};
