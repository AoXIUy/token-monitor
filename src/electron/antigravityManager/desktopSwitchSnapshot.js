// @ts-check
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const keyring = require('./keyring');
const fileCredentials = require('./fileCredentials');
const deviceProfile = require('./deviceProfile');
const stateDb = require('./stateDb');
const { renameAtomicAsync } = require('./winFs');

const TELEMETRY_SUBKEYS = Object.freeze(['machineId', 'macMachineId', 'devDeviceId', 'sqmId']);
const APP_STORAGE_ONBOARDING_KEYS = Object.freeze([
  'agy.onboarding.lastLoginUsername',
  'agy.onboarding.lastLoginIsGcpTos',
  'jetski.onboarding.lastLoginUsername',
  'jetski.onboarding.lastLoginIsGcpTos',
  'ide-install-wizard-shown'
]);

/**
 * Compare two raw OS keyring secrets (`Buffer` on Win32 or UTF-8 string on POSIX).
 *
 * @param {Buffer | string | null | undefined} a
 * @param {Buffer | string | null | undefined} b
 * @returns {boolean}
 */
function rawKeyringValuesEqual(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  if (Buffer.isBuffer(a) && Buffer.isBuffer(b)) return a.equals(b);
  if (Buffer.isBuffer(a) || Buffer.isBuffer(b)) {
    return Buffer.from(/** @type {any} */ (a)).equals(Buffer.from(/** @type {any} */ (b)));
  }
  return String(a) === String(b);
}

/**
 * Validate that an existing raw keyring secret is structurally parseable JSON (or `go-keyring-base64:` JSON)
 * so corrupted/unreadable keyring payloads are never silently clobbered.
 *
 * @param {Buffer | string} raw
 * @param {Record<string, any>} krApi
 * @returns {{ valid: boolean, parsed: { refreshToken: string, email: string } | null }}
 */
function validateKeyringRawSecret(raw, krApi) {
  try {
    if (Buffer.isBuffer(raw)) {
      const text = raw.includes(0) && raw.length % 2 === 0
        ? raw.toString('utf16le').replace(/^\uFEFF/, '').replace(/\0+$/, '').trim()
        : raw.toString('utf8').replace(/^\uFEFF/, '').replace(/\0+$/, '').trim();
      const unwrapped = text.startsWith(keyring.KEYRING_B64_PREFIX)
        ? Buffer.from(text.slice(keyring.KEYRING_B64_PREFIX.length).trim(), 'base64').toString('utf8')
        : text;
      const obj = JSON.parse(unwrapped);
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
        return { valid: false, parsed: null };
      }
      const parseWin = krApi.parseWin32CredentialBuffer || keyring.parseWin32CredentialBuffer;
      return { valid: true, parsed: parseWin(raw) };
    }
    const text = String(raw).trim();
    const unwrapped = text.startsWith(keyring.KEYRING_B64_PREFIX)
      ? Buffer.from(text.slice(keyring.KEYRING_B64_PREFIX.length).trim(), 'base64').toString('utf8')
      : text;
    const obj = JSON.parse(unwrapped);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      return { valid: false, parsed: null };
    }
    const parseText = krApi.parseKeyringPayload || keyring.parseKeyringPayload;
    return { valid: true, parsed: parseText(text) };
  } catch (_) {
    return { valid: false, parsed: null };
  }
}

/**
 * Snapshot a single keyring entry (`DEFAULT_ACCOUNT` or `UNIFIED_ACCOUNT`), distinguishing
 * `'present'`, `'absent'`, and `'unreadable'`.
 *
 * @param {string} accountName
 * @param {Record<string, any>} krApi
 * @param {Record<string, any>} deps
 */
async function snapshotKeyringEntryAsync(accountName, krApi, deps) {
  const opts = { ...deps, account: accountName };
  if (typeof krApi.readRawSystemKeyringDetailedAsync === 'function') {
    try {
      const detail = await krApi.readRawSystemKeyringDetailedAsync(opts);
      if (detail.status === 'unavailable') {
        return {
          account: accountName,
          mode: /** @type {const} */ ('raw'),
          status: /** @type {const} */ ('unreadable'),
          raw: null,
          parsed: null,
          reasonCode: detail.code === 'KEYRING_LOCKED' || /unlock|locked/i.test(String(detail.reason || ''))
            ? 'keyring_locked'
            : 'keyring_unavailable',
          error: detail.reason || `Keyring entry ${accountName} is unavailable`
        };
      }
      if (detail.status === 'not_found' || detail.raw === null || detail.raw === undefined || detail.raw === '') {
        return {
          account: accountName,
          mode: /** @type {const} */ ('raw'),
          status: /** @type {const} */ ('absent'),
          raw: null,
          parsed: null
        };
      }
      const checked = validateKeyringRawSecret(detail.raw, krApi);
      if (!checked.valid) {
        return {
          account: accountName,
          mode: /** @type {const} */ ('raw'),
          status: /** @type {const} */ ('unreadable'),
          raw: null,
          parsed: null,
          reasonCode: 'keyring_corrupt',
          error: `Keyring entry ${accountName} contains malformed JSON`
        };
      }
      return {
        account: accountName,
        mode: /** @type {const} */ ('raw'),
        status: /** @type {const} */ ('present'),
        raw: Buffer.isBuffer(detail.raw) ? Buffer.from(detail.raw) : String(detail.raw),
        parsed: checked.parsed
      };
    } catch (err) {
      return {
        account: accountName,
        mode: /** @type {const} */ ('raw'),
        status: /** @type {const} */ ('unreadable'),
        raw: null,
        parsed: null,
        reasonCode: 'keyring_unavailable',
        error: err instanceof Error ? err.message : String(err)
      };
    }
  }

  // Fallback for lightweight unit-test keyring mocks providing only `readFromSystemKeyring*`
  if (typeof krApi.readFromSystemKeyringAsync === 'function' || typeof krApi.readFromSystemKeyring === 'function') {
    try {
      const val = typeof krApi.readFromSystemKeyringAsync === 'function'
        ? await krApi.readFromSystemKeyringAsync(opts)
        : krApi.readFromSystemKeyring(opts);
      if (!val) {
        return {
          account: accountName,
          mode: /** @type {const} */ ('parsed'),
          status: /** @type {const} */ ('absent'),
          raw: null,
          parsed: null
        };
      }
      return {
        account: accountName,
        mode: /** @type {const} */ ('parsed'),
        status: /** @type {const} */ ('present'),
        raw: null,
        parsed: { ...val }
      };
    } catch (err) {
      return {
        account: accountName,
        mode: /** @type {const} */ ('parsed'),
        status: /** @type {const} */ ('unreadable'),
        raw: null,
        parsed: null,
        reasonCode: 'keyring_unavailable',
        error: err instanceof Error ? err.message : String(err)
      };
    }
  }

  return {
    account: accountName,
    mode: /** @type {const} */ ('none'),
    status: /** @type {const} */ ('absent'),
    raw: null,
    parsed: null
  };
}

/**
 * Snapshot a single regular file (`'present'`, `'absent'`, or `'unreadable'`), optionally requiring
 * non-empty content to parse as a plain JSON object.
 *
 * @param {string} filePath
 * @param {{ fs?: typeof fs, requireJsonObject?: boolean }} [opts]
 */
async function snapshotRegularFileAsync(filePath, opts = {}) {
  const fsApi = opts.fs || fs;
  const parentDir = path.dirname(filePath);
  let parentDirExisted = false;
  try {
    const dirSt = await fsApi.promises.stat(parentDir);
    parentDirExisted = dirSt.isDirectory();
  } catch (_) {}

  try {
    const st = await fsApi.promises.lstat(filePath);
    if (st.isSymbolicLink() || !st.isFile()) {
      return {
        filePath,
        parentDir,
        parentDirExisted,
        status: /** @type {const} */ ('unreadable'),
        rawBuffer: null,
        mode: 0o600,
        parsedJson: null,
        reasonCode: 'file_not_regular',
        error: `Target path is not a regular file: ${path.basename(filePath)}`
      };
    }
    const rawBuffer = await fsApi.promises.readFile(filePath);
    let parsedJson = null;
    if (opts.requireJsonObject) {
      const text = rawBuffer.toString('utf8').replace(/^\uFEFF/, '').trim();
      if (text) {
        try {
          parsedJson = JSON.parse(text);
        } catch (parseErr) {
          return {
            filePath,
            parentDir,
            parentDirExisted,
            status: /** @type {const} */ ('unreadable'),
            rawBuffer: null,
            mode: (st.mode & 0o777) || 0o600,
            parsedJson: null,
            reasonCode: 'json_parse_failed',
            error: `Malformed JSON in ${path.basename(filePath)}: ${parseErr instanceof Error ? parseErr.message : String(parseErr)}`
          };
        }
        if (!parsedJson || typeof parsedJson !== 'object' || Array.isArray(parsedJson)) {
          return {
            filePath,
            parentDir,
            parentDirExisted,
            status: /** @type {const} */ ('unreadable'),
            rawBuffer: null,
            mode: (st.mode & 0o777) || 0o600,
            parsedJson: null,
            reasonCode: 'json_not_object',
            error: `Top-level JSON in ${path.basename(filePath)} is not an object`
          };
        }
      } else {
        parsedJson = {};
      }
    }
    return {
      filePath,
      parentDir,
      parentDirExisted,
      status: /** @type {const} */ ('present'),
      rawBuffer,
      mode: (st.mode & 0o777) || 0o600,
      parsedJson
    };
  } catch (err) {
    if (/** @type {any} */ (err)?.code === 'ENOENT') {
      return {
        filePath,
        parentDir,
        parentDirExisted,
        status: /** @type {const} */ ('absent'),
        rawBuffer: null,
        mode: 0o600,
        parsedJson: null
      };
    }
    return {
      filePath,
      parentDir,
      parentDirExisted,
      status: /** @type {const} */ ('unreadable'),
      rawBuffer: null,
      mode: 0o600,
      parsedJson: null,
      reasonCode: 'file_read_failed',
      error: err instanceof Error ? err.message : String(err)
    };
  }
}

/**
 * Extract managed device-telemetry fields from a parsed `storage.json` object.
 *
 * @param {Record<string, any> | null} json
 */
function extractStorageTelemetryFields(json) {
  const src = json && typeof json === 'object' && !Array.isArray(json) ? json : {};
  const hasTelemetryObj = Boolean(src.telemetry && typeof src.telemetry === 'object' && !Array.isArray(src.telemetry));
  const tel = hasTelemetryObj ? src.telemetry : {};
  /** @type {Record<string, { existed: boolean, value: unknown }>} */
  const nested = {};
  /** @type {Record<string, { existed: boolean, value: unknown }>} */
  const flat = {};
  for (const k of TELEMETRY_SUBKEYS) {
    nested[k] = {
      existed: hasTelemetryObj && Object.prototype.hasOwnProperty.call(tel, k),
      value: hasTelemetryObj ? tel[k] : undefined
    };
    const flatKey = `telemetry.${k}`;
    flat[flatKey] = {
      existed: Object.prototype.hasOwnProperty.call(src, flatKey),
      value: src[flatKey]
    };
  }
  flat['storage.serviceMachineId'] = {
    existed: Object.prototype.hasOwnProperty.call(src, 'storage.serviceMachineId'),
    value: src['storage.serviceMachineId']
  };
  return { hadTelemetryObj: hasTelemetryObj, nested, flat };
}

/**
 * Extract managed onboarding keys from a parsed `app_storage.json` object.
 *
 * @param {Record<string, any> | null} json
 */
function extractAppStorageFields(json) {
  const src = json && typeof json === 'object' && !Array.isArray(json) ? json : {};
  /** @type {Record<string, { existed: boolean, value: unknown }>} */
  const fields = {};
  for (const k of APP_STORAGE_ONBOARDING_KEYS) {
    fields[k] = {
      existed: Object.prototype.hasOwnProperty.call(src, k),
      value: src[k]
    };
  }
  return fields;
}

/**
 * Compare two `{ existed, value }` field maps for exact equality.
 *
 * @param {Record<string, { existed: boolean, value: unknown }>} a
 * @param {Record<string, { existed: boolean, value: unknown }>} b
 * @returns {boolean}
 */
function fieldMapsEqual(a, b) {
  const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  for (const k of keys) {
    const fa = a?.[k] || { existed: false, value: undefined };
    const fb = b?.[k] || { existed: false, value: undefined };
    if (Boolean(fa.existed) !== Boolean(fb.existed)) return false;
    if (fa.existed && fa.value !== fb.value) return false;
  }
  return true;
}

/**
 * Write a buffer atomically with explicit permissions and verify byte-for-byte read-back.
 *
 * @param {string} filePath
 * @param {Buffer} contentBuffer
 * @param {number} mode
 * @param {typeof fs} fsApi
 * @param {NodeJS.Platform} platform
 */
async function writeAndVerifyBufferAtomicAsync(filePath, contentBuffer, mode, fsApi, platform) {
  const targetMode = mode || 0o600;
  await fsApi.promises.mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    await fsApi.promises.writeFile(tempPath, contentBuffer, {
      ...(platform !== 'win32' ? { mode: targetMode } : {})
    });
    await renameAtomicAsync(tempPath, filePath, { platform });
    if (platform !== 'win32') {
      try { await fsApi.promises.chmod(filePath, targetMode); } catch (_) {}
    }
  } catch (err) {
    try { await fsApi.promises.unlink(tempPath); } catch (_) {}
    throw err;
  }
  const verifyBuf = await fsApi.promises.readFile(filePath);
  if (!Buffer.isBuffer(verifyBuf) || !verifyBuf.equals(contentBuffer)) {
    throw new Error(`Read-back verification failed for ${path.basename(filePath)}`);
  }
}

/**
 * Build a complete, read-only in-memory snapshot of all local targets that a desktop switch
 * (and optional synced CLI credential file) may modify. If ANY target is unreadable/locked/corrupt,
 * returns `{ ok: false, status: 'backup_blocked', ... }` without modifying anything.
 *
 * @param {{
 *   effectiveTarget: 'classic' | 'ide' | null,
 *   syncAgyCli?: boolean,
 *   deps?: Record<string, any>
 * }} params
 */
async function captureDesktopSwitchSnapshotAsync({ effectiveTarget, syncAgyCli = false, deps = {} }) {
  const platform = deps.platform || process.platform;
  const fsApi = deps.fs || fs;
  const krApi = deps.keyring || keyring;
  const fcApi = deps.fileCredentials || fileCredentials;
  const dpApi = deps.deviceProfile || deviceProfile;
  const sdbApi = deps.stateDb || stateDb;

  const geminiDir = deps.geminiDir || (typeof fcApi.resolveGeminiDir === 'function'
    ? fcApi.resolveGeminiDir(deps.env, deps.home, platform)
    : fileCredentials.resolveGeminiDir(deps.env, deps.home, platform));

  const primaryAccountName = krApi.DEFAULT_ACCOUNT || keyring.DEFAULT_ACCOUNT;
  const unifiedAccountName = krApi.UNIFIED_ACCOUNT || keyring.UNIFIED_ACCOUNT;

  // 1. Keyring entries (ordinary + unified)
  const [primaryKr, unifiedKr] = await Promise.all([
    snapshotKeyringEntryAsync(primaryAccountName, krApi, deps),
    snapshotKeyringEntryAsync(unifiedAccountName, krApi, deps)
  ]);
  if (primaryKr.status === 'unreadable') {
    return {
      ok: false,
      status: /** @type {const} */ ('backup_blocked'),
      failedTarget: 'keyring',
      reasonCode: primaryKr.reasonCode || 'keyring_unavailable',
      error: primaryKr.error || 'Unable to read system keyring entry before switch'
    };
  }
  if (unifiedKr.status === 'unreadable') {
    return {
      ok: false,
      status: /** @type {const} */ ('backup_blocked'),
      failedTarget: 'unified_keyring',
      reasonCode: unifiedKr.reasonCode || 'keyring_unavailable',
      error: unifiedKr.error || 'Unable to read unified system keyring entry before switch'
    };
  }

  // 2. File credentials under geminiDir (+ Antigravity 2.40+ unified session marker)
  const credentialFileManifest = [
    { id: 'jetski', filePath: path.join(geminiDir, 'jetski-standalone-oauth-token'), requireJsonObject: true },
    { id: 'oauth_creds', filePath: path.join(geminiDir, 'oauth_creds.json'), requireJsonObject: true },
    { id: 'google_accounts', filePath: path.join(geminiDir, 'google_accounts.json'), requireJsonObject: true },
    { id: 'hub_app_oauth', filePath: path.join(geminiDir, 'antigravity', 'antigravity-oauth-token'), requireJsonObject: true },
    { id: 'unified_marker', filePath: path.join(geminiDir, 'antigravity-unified-session'), requireJsonObject: false },
    ...(syncAgyCli
      ? [{ id: 'agy_cli_oauth', filePath: path.join(geminiDir, 'antigravity-cli', 'antigravity-oauth-token'), requireJsonObject: true }]
      : [])
  ];

  const credFileSnaps = await Promise.all(
    credentialFileManifest.map(async (item) => ({
      id: item.id,
      ...(await snapshotRegularFileAsync(item.filePath, { fs: fsApi, requireJsonObject: item.requireJsonObject }))
    }))
  );
  const unreadableCredFile = credFileSnaps.find((s) => s.status === 'unreadable');
  if (unreadableCredFile) {
    return {
      ok: false,
      status: /** @type {const} */ ('backup_blocked'),
      failedTarget: `file:${unreadableCredFile.id}`,
      reasonCode: unreadableCredFile.reasonCode || 'file_unreadable',
      error: unreadableCredFile.error || `Unable to back up ${path.basename(unreadableCredFile.filePath)}`
    };
  }

  // 3. Device profile (`storage.json`) and candidate `app_storage.json` files
  const storagePath = typeof dpApi.getStoragePath === 'function'
    ? String(dpApi.getStoragePath(effectiveTarget, deps) || '')
    : '';
  let storageSnap = null;
  if (storagePath) {
    const rawStorage = await snapshotRegularFileAsync(storagePath, { fs: fsApi, requireJsonObject: true });
    if (rawStorage.status === 'unreadable') {
      return {
        ok: false,
        status: /** @type {const} */ ('backup_blocked'),
        failedTarget: 'storage_json',
        reasonCode: rawStorage.reasonCode || 'storage_unreadable',
        error: rawStorage.error || 'Unable to back up storage.json before switch'
      };
    }
    storageSnap = {
      ...rawStorage,
      telemetryFields: rawStorage.status === 'present'
        ? extractStorageTelemetryFields(rawStorage.parsedJson)
        : null
    };
  }

  const appStoragePaths = typeof dpApi.getAppStorageCandidatePaths === 'function'
    ? dpApi.getAppStorageCandidatePaths(effectiveTarget, deps)
    : deviceProfile.getAppStorageCandidatePaths(effectiveTarget, deps);
  const appStorageSnaps = await Promise.all(
    (Array.isArray(appStoragePaths) ? appStoragePaths : []).map(async (p) => {
      const snap = await snapshotRegularFileAsync(p, { fs: fsApi, requireJsonObject: true });
      return {
        ...snap,
        onboardingFields: snap.status === 'present' ? extractAppStorageFields(snap.parsedJson) : null
      };
    })
  );
  const unreadableAppStorage = appStorageSnaps.find((s) => s.status === 'unreadable');
  if (unreadableAppStorage) {
    return {
      ok: false,
      status: /** @type {const} */ ('backup_blocked'),
      failedTarget: 'app_storage_json',
      reasonCode: unreadableAppStorage.reasonCode || 'app_storage_unreadable',
      error: unreadableAppStorage.error || 'Unable to back up app_storage.json before switch'
    };
  }

  // 4. SQLite `state.vscdb` managed `ItemTable` rows
  const dbPath = typeof sdbApi.getDbPath === 'function'
    ? String(sdbApi.getDbPath(effectiveTarget, deps) || '')
    : '';
  let dbSnap = null;
  if (dbPath && typeof (sdbApi.snapshotManagedStateDbRows || stateDb.snapshotManagedStateDbRows) === 'function') {
    const snapFn = sdbApi.snapshotManagedStateDbRows || stateDb.snapshotManagedStateDbRows;
    dbSnap = snapFn(dbPath, { sqlite: deps.sqlite, fs: fsApi });
    if (dbSnap.status === 'unreadable') {
      return {
        ok: false,
        status: /** @type {const} */ ('backup_blocked'),
        failedTarget: 'state_vscdb',
        reasonCode: dbSnap.reasonCode || 'statedb_unreadable',
        error: dbSnap.error || 'Unable to back up state.vscdb rows before switch'
      };
    }
  }

  return {
    ok: true,
    snapshot: {
      capturedAtMs: Date.now(),
      platform,
      effectiveTarget,
      syncAgyCli,
      geminiDir,
      storagePath,
      dbPath,
      keyring: {
        primary: primaryKr,
        unified: unifiedKr
      },
      files: new Map(credFileSnaps.map((s) => [s.id, s])),
      storage: storageSnap,
      appStorages: new Map(appStorageSnaps.map((s) => [s.filePath, s])),
      stateDb: dbSnap,
      /**
       * Populated once writes execute so restore can distinguish Token Monitor's own writes
       * from subsequent external modifications by another process or browser login.
       * @type {null | {
       *   keyringPrimaryRaw: Buffer | string | null,
       *   keyringPrimaryStatus: string,
       *   keyringUnifiedRaw: Buffer | string | null,
       *   keyringUnifiedStatus: string,
       *   files: Map<string, { status: string, rawBuffer: Buffer | null }>,
       *   storageFields: ReturnType<typeof extractStorageTelemetryFields> | null,
       *   storageExistedAfterWrite: boolean,
       *   storageCreatedBySwitch: boolean,
       *   appStorageFields: Map<string, Record<string, { existed: boolean, value: unknown }>>,
       *   dbRows: Map<string, { existed: boolean, valueType: string | null, value: unknown }> | null,
       *   dbCreatedBySwitch: boolean,
       *   touchedTargets: Set<string>
       * }}
       */
      postWrite: null
    }
  };
}

/**
 * Re-inspect the snapshotted targets right after the old desktop instance exits (and BEFORE writing B)
 * to confirm no external account switch or credential change occurred during shutdown.
 * Note: Antigravity flushing non-credential UI window state in `storage.json` or unrelated `ItemTable`
 * keys on exit does NOT block switching; only unexpected credential/identity changes or newly locked stores do.
 *
 * @param {NonNullable<Awaited<ReturnType<typeof captureDesktopSwitchSnapshotAsync>>['snapshot']>} snapshot
 * @param {Record<string, any>} [deps]
 */
async function verifySnapshotIntactAfterCloseAsync(snapshot, deps = {}) {
  const current = await captureDesktopSwitchSnapshotAsync({
    effectiveTarget: snapshot.effectiveTarget,
    syncAgyCli: snapshot.syncAgyCli,
    deps
  });
  if (!current.ok || !current.snapshot) {
    return {
      intact: false,
      reasonCode: current.reasonCode || 'target_became_unreadable',
      error: current.error || 'A local credential store became unreadable while closing Antigravity'
    };
  }

  const cur = current.snapshot;

  // Keyring ordinary + unified refreshToken/raw check
  for (const slot of /** @type {const} */ (['primary', 'unified'])) {
    const preKr = snapshot.keyring[slot];
    const nowKr = cur.keyring[slot];
    if (preKr.status !== nowKr.status) {
      return {
        intact: false,
        reasonCode: 'external_keyring_change',
        error: `Keyring entry ${preKr.account} changed externally while Antigravity was closing`
      };
    }
    if (preKr.status === 'present') {
      const preRt = String(preKr.parsed?.refreshToken || '');
      const nowRt = String(nowKr.parsed?.refreshToken || '');
      if (preRt !== nowRt || (preKr.mode === 'raw' && !preRt && !rawKeyringValuesEqual(preKr.raw, nowKr.raw))) {
        return {
          intact: false,
          reasonCode: 'external_keyring_change',
          error: `Keyring entry ${preKr.account} was modified externally while Antigravity was closing`
        };
      }
      // Adopt clean shutdown refresh if same refreshToken updated access expiry
      snapshot.keyring[slot] = nowKr;
    }
  }

  // Credential files check
  for (const [id, preFile] of snapshot.files.entries()) {
    const nowFile = cur.files.get(id);
    if (!nowFile) continue;
    if (preFile.status !== nowFile.status) {
      return {
        intact: false,
        reasonCode: 'external_file_change',
        error: `Credential file ${path.basename(preFile.filePath)} changed externally while Antigravity was closing`
      };
    }
    if (preFile.status === 'present' && preFile.rawBuffer && nowFile.rawBuffer && !preFile.rawBuffer.equals(nowFile.rawBuffer)) {
      if (id === 'unified_marker') {
        snapshot.files.set(id, nowFile);
        continue;
      }
      if (id === 'google_accounts') {
        if (String(preFile.parsedJson?.active || '') !== String(nowFile.parsedJson?.active || '')) {
          return {
            intact: false,
            reasonCode: 'external_file_change',
            error: 'google_accounts.json active account changed externally while Antigravity was closing'
          };
        }
      } else {
        const preParsed = fileCredentials.parseCredentialFileContent(preFile.rawBuffer.toString('utf8'));
        const nowParsed = fileCredentials.parseCredentialFileContent(nowFile.rawBuffer.toString('utf8'));
        if (!preParsed || !nowParsed || preParsed.refreshToken !== nowParsed.refreshToken) {
          return {
            intact: false,
            reasonCode: 'external_file_change',
            error: `Credential file ${path.basename(preFile.filePath)} refresh token changed externally while Antigravity was closing`
          };
        }
      }
      snapshot.files.set(id, nowFile);
    }
  }

  // Refresh telemetry/onboarding/DB baseline on clean exit if active email/oauth didn't change to another account
  if (snapshot.stateDb && cur.stateDb && snapshot.stateDb.status === cur.stateDb.status && cur.stateDb.status === 'present') {
    const preUserRow = snapshot.stateDb.rows.get('cloudcode.userState');
    const nowUserRow = cur.stateDb.rows.get('cloudcode.userState');
    if (preUserRow?.existed !== nowUserRow?.existed) {
      return {
        intact: false,
        reasonCode: 'external_statedb_change',
        error: 'state.vscdb login state changed externally while Antigravity was closing'
      };
    }
    if (preUserRow?.existed && nowUserRow?.existed) {
      try {
        const preEmail = String(JSON.parse(String(preUserRow.value || '{}'))?.user?.email || '').trim().toLowerCase();
        const nowEmail = String(JSON.parse(String(nowUserRow.value || '{}'))?.user?.email || '').trim().toLowerCase();
        if (preEmail !== nowEmail) {
          return {
            intact: false,
            reasonCode: 'external_statedb_change',
            error: 'state.vscdb account email changed externally while Antigravity was closing'
          };
        }
      } catch (_) {}
    }
    // Preserve clean-shutdown DB row values for A so restore puts back A's exact clean-shutdown rows
    snapshot.stateDb = cur.stateDb;
  }

  return { intact: true };
}

/**
 * Record the exact post-write state after Token Monitor writes target B's credentials/device/DB,
 * enabling safe conflict detection before any subsequent user-triggered restore.
 *
 * @param {NonNullable<Awaited<ReturnType<typeof captureDesktopSwitchSnapshotAsync>>['snapshot']>} snapshot
 * @param {Iterable<string>} touchedTargets
 * @param {Record<string, any>} [deps]
 */
async function recordPostWriteFootprintAsync(snapshot, touchedTargets, deps = {}) {
  const platform = snapshot.platform || deps.platform || process.platform;
  const fsApi = deps.fs || fs;
  const krApi = deps.keyring || keyring;
  const sdbApi = deps.stateDb || stateDb;

  const primaryName = krApi.DEFAULT_ACCOUNT || keyring.DEFAULT_ACCOUNT;
  const unifiedName = krApi.UNIFIED_ACCOUNT || keyring.UNIFIED_ACCOUNT;
  const [primaryAfter, unifiedAfter] = await Promise.all([
    snapshotKeyringEntryAsync(primaryName, krApi, deps),
    snapshotKeyringEntryAsync(unifiedName, krApi, deps)
  ]);

  /** @type {Map<string, { status: string, rawBuffer: Buffer | null }>} */
  const filesAfter = new Map();
  for (const [id, preFile] of snapshot.files.entries()) {
    const snap = await snapshotRegularFileAsync(preFile.filePath, { fs: fsApi });
    filesAfter.set(id, { status: snap.status, rawBuffer: snap.rawBuffer });
  }

  let storageFields = null;
  let storageExistedAfterWrite = false;
  if (snapshot.storagePath) {
    const stAfter = await snapshotRegularFileAsync(snapshot.storagePath, { fs: fsApi, requireJsonObject: true });
    storageExistedAfterWrite = stAfter.status === 'present';
    if (stAfter.status === 'present') {
      storageFields = extractStorageTelemetryFields(stAfter.parsedJson);
    }
  }

  /** @type {Map<string, Record<string, { existed: boolean, value: unknown }>>} */
  const appStorageFields = new Map();
  for (const [appPath] of snapshot.appStorages.entries()) {
    const appAfter = await snapshotRegularFileAsync(appPath, { fs: fsApi, requireJsonObject: true });
    if (appAfter.status === 'present') {
      appStorageFields.set(appPath, extractAppStorageFields(appAfter.parsedJson));
    }
  }

  let dbRows = null;
  let dbExistedAfter = false;
  if (snapshot.dbPath) {
    const snapFn = sdbApi.snapshotManagedStateDbRows || stateDb.snapshotManagedStateDbRows;
    if (typeof snapFn === 'function') {
      const dbAfter = snapFn(snapshot.dbPath, { sqlite: deps.sqlite, fs: fsApi });
      dbExistedAfter = dbAfter.status === 'present';
      if (dbAfter.status === 'present') {
        dbRows = dbAfter.rows;
      }
    }
  }

  snapshot.postWrite = {
    keyringPrimaryRaw: primaryAfter.raw,
    keyringPrimaryStatus: primaryAfter.status,
    keyringUnifiedRaw: unifiedAfter.raw,
    keyringUnifiedStatus: unifiedAfter.status,
    files: filesAfter,
    storageFields,
    storageExistedAfterWrite,
    storageCreatedBySwitch: snapshot.storage?.status === 'absent' && storageExistedAfterWrite,
    appStorageFields,
    dbRows,
    dbCreatedBySwitch: snapshot.stateDb?.status === 'absent' && dbExistedAfter,
    touchedTargets: new Set(touchedTargets)
  };
  void platform;
}

/**
 * Inspect whether any target modified by this switch was subsequently changed externally
 * (e.g. user completed browser OAuth in the retained Antigravity window or another tool modified credentials).
 * Also checks whether local state already matches the pre-switch snapshot (no write-back needed).
 *
 * @param {NonNullable<Awaited<ReturnType<typeof captureDesktopSwitchSnapshotAsync>>['snapshot']>} snapshot
 * @param {Record<string, any>} [deps]
 */
async function inspectSnapshotForRestoreAsync(snapshot, deps = {}) {
  const current = await captureDesktopSwitchSnapshotAsync({
    effectiveTarget: snapshot.effectiveTarget,
    syncAgyCli: snapshot.syncAgyCli,
    deps
  });
  if (!current.ok || !current.snapshot) {
    return {
      canRestore: false,
      alreadyMatchesOriginal: false,
      conflicts: [current.failedTarget || 'unreadable'],
      reasonCode: current.reasonCode || 'target_unreadable',
      error: current.error || 'Local credential targets cannot be read safely for restore'
    };
  }

  const cur = current.snapshot;
  const post = snapshot.postWrite;
  const touched = post?.touchedTargets || new Set();
  /** @type {string[]} */
  const conflicts = [];
  let anyDiffFromOriginal = false;

  // 1. Keyring checks
  for (const [slot, targetTag] of /** @type {const} */ ([['primary', 'keyring'], ['unified', 'unified_keyring']])) {
    const preKr = snapshot.keyring[slot];
    const curKr = cur.keyring[slot];
    const matchesPre = preKr.status === curKr.status
      && (preKr.status === 'absent' || rawKeyringValuesEqual(preKr.raw, curKr.raw));
    if (!matchesPre) {
      anyDiffFromOriginal = true;
      if (!touched.has(targetTag)) {
        conflicts.push(targetTag);
      } else if (post) {
        const postStatus = slot === 'primary' ? post.keyringPrimaryStatus : post.keyringUnifiedStatus;
        const postRaw = slot === 'primary' ? post.keyringPrimaryRaw : post.keyringUnifiedRaw;
        if (curKr.status !== postStatus || (curKr.status === 'present' && !rawKeyringValuesEqual(curKr.raw, postRaw))) {
          conflicts.push(targetTag);
        }
      }
    }
  }

  // 2. Credential files
  for (const [id, preFile] of snapshot.files.entries()) {
    const curFile = cur.files.get(id);
    if (!curFile) continue;
    const tag = `file:${id}`;
    const isTouched = touched.has(tag)
      || (id === 'unified_marker' ? touched.has('unified_marker') : touched.has('files'));
    const matchesPre = preFile.status === curFile.status
      && (preFile.status === 'absent' || Boolean(preFile.rawBuffer && curFile.rawBuffer && preFile.rawBuffer.equals(curFile.rawBuffer)));
    if (!matchesPre) {
      anyDiffFromOriginal = true;
      if (!isTouched) {
        conflicts.push(tag);
      } else if (post) {
        const postFile = post.files.get(id);
        if (postFile) {
          const matchesPost = curFile.status === postFile.status
            && (curFile.status === 'absent' || Boolean(curFile.rawBuffer && postFile.rawBuffer && curFile.rawBuffer.equals(postFile.rawBuffer)));
          if (!matchesPost) {
            conflicts.push(tag);
          }
        }
      }
    }
  }

  // 3. storage.json telemetry fields
  if (snapshot.storage && cur.storage) {
    const preSt = snapshot.storage;
    const curSt = cur.storage;
    if (preSt.status === 'absent' && curSt.status === 'present') {
      anyDiffFromOriginal = true;
      if (!post?.storageCreatedBySwitch) {
        conflicts.push('storage_json');
      } else if (post.storageFields && curSt.telemetryFields) {
        if (!fieldMapsEqual(curSt.telemetryFields.nested, post.storageFields.nested)
            || !fieldMapsEqual(curSt.telemetryFields.flat, post.storageFields.flat)) {
          conflicts.push('storage_json');
        }
      }
    } else if (preSt.status === 'present' && curSt.status === 'present' && preSt.telemetryFields && curSt.telemetryFields) {
      const matchesPre = fieldMapsEqual(preSt.telemetryFields.nested, curSt.telemetryFields.nested)
        && fieldMapsEqual(preSt.telemetryFields.flat, curSt.telemetryFields.flat);
      if (!matchesPre) {
        anyDiffFromOriginal = true;
        if (post?.storageFields) {
          const matchesPost = fieldMapsEqual(curSt.telemetryFields.nested, post.storageFields.nested)
            && fieldMapsEqual(curSt.telemetryFields.flat, post.storageFields.flat);
          if (!matchesPost) {
            conflicts.push('storage_json');
          }
        }
      }
    }
  }

  // 4. app_storage.json onboarding fields
  for (const [appPath, preApp] of snapshot.appStorages.entries()) {
    const curApp = cur.appStorages.get(appPath);
    if (!curApp || preApp.status !== 'present' || curApp.status !== 'present') continue;
    if (preApp.onboardingFields && curApp.onboardingFields && !fieldMapsEqual(preApp.onboardingFields, curApp.onboardingFields)) {
      anyDiffFromOriginal = true;
      const postFields = post?.appStorageFields.get(appPath);
      if (postFields && !fieldMapsEqual(curApp.onboardingFields, postFields)) {
        conflicts.push(`app_storage:${path.basename(path.dirname(appPath))}`);
      }
    }
  }

  // 5. state.vscdb rows (note: ignore non-auth volatile keys if Antigravity touched them? No — check auth/user keys strictly!)
  if (snapshot.stateDb && cur.stateDb) {
    if (snapshot.stateDb.status === 'absent' && cur.stateDb.status === 'present') {
      anyDiffFromOriginal = true;
      if (!post?.dbCreatedBySwitch) {
        conflicts.push('state_vscdb');
      }
    } else if (snapshot.stateDb.status === 'present' && cur.stateDb.status === 'present') {
      const AUTH_CRITICAL_DB_KEYS = new Set([
        'antigravityUnifiedStateSync.oauthToken',
        'antigravityUnifiedStateSync.userStatus',
        'cloudcode.userState',
        'antigravityUnifiedStateSync.enterprisePreferences'
      ]);
      for (const [key, preCell] of snapshot.stateDb.rows.entries()) {
        const curCell = cur.stateDb.rows.get(key);
        if (!stateDb.sqliteCellsEqual(preCell, curCell)) {
          anyDiffFromOriginal = true;
          if (post?.dbRows && AUTH_CRITICAL_DB_KEYS.has(key)) {
            const postCell = post.dbRows.get(key);
            // If an auth-critical row changed AFTER our write to a different signed-in user, flag conflict!
            // (Note: when Antigravity boots and fails auth with needs_login, it may clear oauthToken/userState;
            // clearing to signedOut/empty is NOT a competing third-party login, whereas signing into another email IS!)
            if (postCell && !stateDb.sqliteCellsEqual(curCell, postCell)) {
              if (key === 'cloudcode.userState' && curCell?.existed) {
                try {
                  const parsedState = JSON.parse(String(curCell.value || '{}'));
                  const curEmail = String(parsedState?.user?.email || '').trim().toLowerCase();
                  const postParsed = postCell.existed ? JSON.parse(String(postCell.value || '{}')) : null;
                  const postEmail = String(postParsed?.user?.email || '').trim().toLowerCase();
                  if (curEmail && curEmail !== postEmail) {
                    conflicts.push(`state_vscdb:${key}`);
                  }
                } catch (_) {
                  conflicts.push(`state_vscdb:${key}`);
                }
              }
            }
          }
        }
      }
    }
  }

  return {
    canRestore: conflicts.length === 0,
    alreadyMatchesOriginal: !anyDiffFromOriginal,
    conflicts,
    ...(conflicts.length > 0
      ? {
          reasonCode: 'external_modification_conflict',
          error: `Local credentials were modified externally since switch (${conflicts.join(', ')})`
        }
      : {})
  };
}

/**
 * Restore all targets modified during the switch back to the pre-switch in-memory snapshot,
 * preserving unrelated settings in `storage.json`, `app_storage.json`, and `state.vscdb`,
 * removing originally-absent files/entries ONLY when confirmed created by this switch,
 * and verifying read-back of every restored target.
 *
 * @param {NonNullable<Awaited<ReturnType<typeof captureDesktopSwitchSnapshotAsync>>['snapshot']>} snapshot
 * @param {Record<string, any>} [deps]
 */
async function restoreDesktopSwitchSnapshotAsync(snapshot, deps = {}) {
  const platform = snapshot.platform || deps.platform || process.platform;
  const fsApi = deps.fs || fs;
  const krApi = deps.keyring || keyring;
  const sdbApi = deps.stateDb || stateDb;
  const post = snapshot.postWrite;
  const touched = post?.touchedTargets || new Set();
  /** @type {string[]} */
  const errors = [];

  // 1. Restore keyring (ordinary + unified) and verify read-back
  for (const [slot, tag] of /** @type {const} */ ([['primary', 'keyring'], ['unified', 'unified_keyring']])) {
    if (!touched.has(tag)) continue;
    const preKr = snapshot.keyring[slot];
    const krOpts = { ...deps, account: preKr.account };
    try {
      if (preKr.status === 'present') {
        if (preKr.mode === 'raw' && preKr.raw !== null) {
          if (typeof krApi.writeRawSystemKeyringAsync === 'function') {
            await krApi.writeRawSystemKeyringAsync(preKr.raw, krOpts);
          } else {
            krApi.writeRawSystemKeyring(preKr.raw, krOpts);
          }
          const verifyDetail = await snapshotKeyringEntryAsync(preKr.account, krApi, deps);
          if (verifyDetail.status !== 'present' || !rawKeyringValuesEqual(verifyDetail.raw, preKr.raw)) {
            throw new Error(`Read-back mismatch after restoring keyring entry ${preKr.account}`);
          }
        } else if (preKr.parsed) {
          if (typeof krApi.writeToSystemKeyringAsync === 'function') {
            await krApi.writeToSystemKeyringAsync(preKr.parsed, krOpts);
          } else {
            krApi.writeToSystemKeyring(preKr.parsed, krOpts);
          }
        }
      } else if (preKr.status === 'absent') {
        if (typeof krApi.deleteFromSystemKeyringAsync === 'function') {
          await krApi.deleteFromSystemKeyringAsync(krOpts);
        } else if (typeof krApi.deleteFromSystemKeyring === 'function') {
          krApi.deleteFromSystemKeyring(krOpts);
        }
        const verifyAbsent = await snapshotKeyringEntryAsync(preKr.account, krApi, deps);
        if (verifyAbsent.status !== 'absent') {
          throw new Error(`Could not verify deletion of newly created keyring entry ${preKr.account}`);
        }
      }
    } catch (err) {
      errors.push(`${tag}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // 2. Restore credential files (preserving exact bytes, mode, and parent directory state)
  for (const [id, preFile] of snapshot.files.entries()) {
    const tag = `file:${id}`;
    const isTouched = touched.has(tag)
      || (id === 'unified_marker' ? touched.has('unified_marker') : touched.has('files'));
    if (!isTouched) continue;
    try {
      const curSnap = await snapshotRegularFileAsync(preFile.filePath, { fs: fsApi });
      if (preFile.status === 'present' && Buffer.isBuffer(preFile.rawBuffer)) {
        const alreadySame = curSnap.status === 'present'
          && Buffer.isBuffer(curSnap.rawBuffer)
          && curSnap.rawBuffer.equals(preFile.rawBuffer);
        if (!alreadySame) {
          await writeAndVerifyBufferAtomicAsync(preFile.filePath, preFile.rawBuffer, preFile.mode, fsApi, platform);
        }
      } else if (preFile.status === 'absent') {
        const postFile = post?.files.get(id);
        const createdByUs = postFile?.status === 'present';
        if (createdByUs && curSnap.status === 'present') {
          try {
            await fsApi.promises.unlink(preFile.filePath);
          } catch (unlinkErr) {
            if (/** @type {any} */ (unlinkErr)?.code !== 'ENOENT') throw unlinkErr;
          }
          if (!preFile.parentDirExisted) {
            try { await fsApi.promises.rmdir(preFile.parentDir); } catch (_) {}
          }
          const verifyRemoved = await snapshotRegularFileAsync(preFile.filePath, { fs: fsApi });
          if (verifyRemoved.status !== 'absent') {
            throw new Error(`Could not verify removal of newly created ${path.basename(preFile.filePath)}`);
          }
        }
      }
    } catch (err) {
      errors.push(`${tag}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // 3. Restore `storage.json` telemetry fields while preserving unrelated user settings
  if (snapshot.storage && touched.has('storage_json')) {
    const preSt = snapshot.storage;
    try {
      const curSt = await snapshotRegularFileAsync(preSt.filePath, { fs: fsApi, requireJsonObject: true });
      if (curSt.status === 'unreadable') {
        throw new Error(curSt.error || 'storage.json is unreadable during restore');
      }
      if (preSt.status === 'absent') {
        if (post?.storageCreatedBySwitch && curSt.status === 'present' && curSt.parsedJson) {
          const remainingKeys = Object.keys(curSt.parsedJson).filter(
            (k) => k !== 'telemetry'
              && k !== 'storage.serviceMachineId'
              && !TELEMETRY_SUBKEYS.some((sub) => k === `telemetry.${sub}`)
          );
          if (remainingKeys.length === 0) {
            try { await fsApi.promises.unlink(preSt.filePath); } catch (e) {
              if (/** @type {any} */ (e)?.code !== 'ENOENT') throw e;
            }
          } else {
            const nextJson = { ...curSt.parsedJson };
            delete nextJson.telemetry;
            delete nextJson['storage.serviceMachineId'];
            for (const sub of TELEMETRY_SUBKEYS) delete nextJson[`telemetry.${sub}`];
            const buf = Buffer.from(`${JSON.stringify(nextJson, null, 2)}\n`, 'utf8');
            await writeAndVerifyBufferAtomicAsync(preSt.filePath, buf, curSt.mode || 0o600, fsApi, platform);
          }
        }
      } else if (preSt.status === 'present' && preSt.telemetryFields) {
        const baseObj = curSt.status === 'present' && curSt.parsedJson ? { ...curSt.parsedJson } : {};
        if (preSt.telemetryFields.hadTelemetryObj) {
          const nextTel = baseObj.telemetry && typeof baseObj.telemetry === 'object' && !Array.isArray(baseObj.telemetry)
            ? { ...baseObj.telemetry }
            : {};
          for (const sub of TELEMETRY_SUBKEYS) {
            const spec = preSt.telemetryFields.nested[sub];
            if (spec?.existed) nextTel[sub] = spec.value;
            else delete nextTel[sub];
          }
          baseObj.telemetry = nextTel;
        } else if (baseObj.telemetry && typeof baseObj.telemetry === 'object' && !Array.isArray(baseObj.telemetry)) {
          const nextTel = { ...baseObj.telemetry };
          for (const sub of TELEMETRY_SUBKEYS) delete nextTel[sub];
          if (Object.keys(nextTel).length === 0) delete baseObj.telemetry;
          else baseObj.telemetry = nextTel;
        }
        for (const sub of TELEMETRY_SUBKEYS) {
          const flatKey = `telemetry.${sub}`;
          const spec = preSt.telemetryFields.flat[flatKey];
          if (spec?.existed) baseObj[flatKey] = spec.value;
          else delete baseObj[flatKey];
        }
        const serviceIdSpec = preSt.telemetryFields.flat['storage.serviceMachineId'];
        if (serviceIdSpec?.existed) baseObj['storage.serviceMachineId'] = serviceIdSpec.value;
        else delete baseObj['storage.serviceMachineId'];
        const buf = Buffer.from(`${JSON.stringify(baseObj, null, 2)}\n`, 'utf8');
        await writeAndVerifyBufferAtomicAsync(preSt.filePath, buf, preSt.mode, fsApi, platform);
      }
    } catch (err) {
      errors.push(`storage_json: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // 4. Restore `app_storage.json` onboarding fields while preserving unrelated keys
  if (touched.has('app_storage_json')) {
    for (const [appPath, preApp] of snapshot.appStorages.entries()) {
      if (preApp.status !== 'present' || !preApp.onboardingFields) continue;
      try {
        const curApp = await snapshotRegularFileAsync(appPath, { fs: fsApi, requireJsonObject: true });
        if (curApp.status !== 'present' || !curApp.parsedJson) {
          throw new Error(curApp.error || `${path.basename(appPath)} became unreadable during restore`);
        }
        const nextApp = { ...curApp.parsedJson };
        for (const k of APP_STORAGE_ONBOARDING_KEYS) {
          const spec = preApp.onboardingFields[k];
          if (spec?.existed) nextApp[k] = spec.value;
          else delete nextApp[k];
        }
        const buf = Buffer.from(`${JSON.stringify(nextApp, null, 2)}\n`, 'utf8');
        await writeAndVerifyBufferAtomicAsync(appPath, buf, preApp.mode, fsApi, platform);
      } catch (err) {
        errors.push(`app_storage_json: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  // 5. Restore SQLite `state.vscdb` rows transactionally and verify read-back
  if (snapshot.stateDb && snapshot.dbPath && touched.has('state_vscdb')) {
    const restoreDbFn = sdbApi.restoreManagedStateDbRows || stateDb.restoreManagedStateDbRows;
    if (typeof restoreDbFn === 'function') {
      // Note: postWriteRows conflict check was already performed in inspectSnapshotForRestoreAsync
      // on auth-critical rows; pass createdDbFile so newly created empty DBs are cleaned up safely.
      const dbRes = restoreDbFn(snapshot.dbPath, snapshot.stateDb, {
        sqlite: deps.sqlite,
        fs: fsApi,
        createdDbFile: Boolean(post?.dbCreatedBySwitch)
      });
      if (!dbRes.ok) {
        errors.push(`state_vscdb: ${dbRes.error || 'Failed to restore state.vscdb rows'}`);
      }
    }
  }

  return {
    ok: errors.length === 0,
    ...(errors.length > 0 ? { error: errors.join('; '), errors } : {})
  };
}

module.exports = {
  APP_STORAGE_ONBOARDING_KEYS,
  TELEMETRY_SUBKEYS,
  captureDesktopSwitchSnapshotAsync,
  extractAppStorageFields,
  extractStorageTelemetryFields,
  fieldMapsEqual,
  inspectSnapshotForRestoreAsync,
  rawKeyringValuesEqual,
  recordPostWriteFootprintAsync,
  restoreDesktopSwitchSnapshotAsync,
  snapshotKeyringEntryAsync,
  snapshotRegularFileAsync,
  validateKeyringRawSecret,
  verifySnapshotIntactAfterCloseAsync
};
