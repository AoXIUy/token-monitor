// @ts-check
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const protobuf = require('./protobuf');
const { isGcpEnterpriseClient } = require('./oauth');
const { renameAtomicAsync, renameAtomicSync } = require('./winFs');
const { nativeWindowsFolders } = require('../../shared/windowsKnownFolders');

/** @type {any} */
let defaultSqlite = null;
function getSqlite() {
  if (defaultSqlite !== null) return defaultSqlite;
  try {
    defaultSqlite = require('node:sqlite');
  } catch (_) {
    defaultSqlite = null;
  }
  return defaultSqlite;
}

/**
 * Deduplicate paths while respecting case-insensitive NTFS semantics on Windows.
 *
 * @param {string[]} paths
 * @param {NodeJS.Platform} platform
 * @returns {string[]}
 */
function dedupePathsForPlatform(paths, platform) {
  if (platform !== 'win32') return [...new Set(paths)];
  /** @type {string[]} */
  const out = [];
  const seen = new Set();
  for (const p of paths) {
    const key = String(p).toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(p);
    }
  }
  return out;
}
/**
 * Candidate state.vscdb paths matching Antigravity-Manager db.rs.
 * Strictly isolates `ide` and `classic`.
 *
 * @param {string | null} [targetIde]
 * @param {{
 *   platform?: NodeJS.Platform,
 *   home?: string,
 *   env?: NodeJS.ProcessEnv,
 *   userDataDir?: string | null,
 *   userDataDirs?: string[],
 *   executablePath?: string | null,
 *   executablePaths?: string[],
 *   customExecutablePaths?: { classic?: string, ide?: string, cli?: string }
 * }} [deps]
 * @returns {string[]}
 */
function getAllCandidateDbPaths(targetIde = null, deps = {}) {
  const platform = deps.platform || process.platform;
  const pathApi = platform === 'win32' ? path.win32 : path;
  const env = deps.env || process.env;
  const home = deps.home || (platform === 'win32'
    ? String(env.USERPROFILE || env.UserProfile || env.HOME || '').trim() || (!deps.env ? os.homedir() : '')
    : String(env.HOME || '').trim() || os.homedir());
  /** @type {string[]} */
  const paths = [];

  const userDataDirs = [
    ...(deps.userDataDir ? [deps.userDataDir] : []),
    ...(Array.isArray(deps.userDataDirs) ? deps.userDataDirs : [])
  ].map((p) => String(p || '').trim()).filter(Boolean);
  for (const dir of userDataDirs) {
    paths.push(pathApi.join(dir, 'User', 'globalStorage', 'state.vscdb'));
  }

  const customExe = targetIde === 'ide'
    ? String(deps.customExecutablePaths?.ide || '').trim()
    : String(deps.customExecutablePaths?.classic || '').trim();
  const exePaths = [
    ...(deps.executablePath ? [deps.executablePath] : []),
    ...(Array.isArray(deps.executablePaths) ? deps.executablePaths : []),
    ...(customExe ? [customExe] : [])
  ].map((p) => String(p || '').trim()).filter(Boolean);
  for (const exe of exePaths) {
    paths.push(pathApi.join(pathApi.dirname(exe), 'data', 'user-data', 'User', 'globalStorage', 'state.vscdb'));
  }

  const folderNames = targetIde === 'ide'
    ? ['Antigravity IDE', 'antigravity-ide', 'AntigravityIDE', 'antigravity_ide']
    : ['Antigravity', 'antigravity'];

  if (platform === 'darwin' && home) {
    for (const folder of folderNames) {
      paths.push(pathApi.join(home, 'Library', 'Application Support', folder, 'User', 'globalStorage', 'state.vscdb'));
    }
  } else if (platform === 'win32') {
    let appData = String(env.APPDATA || env.AppData || '').trim();
    if (!appData && !deps.env && !deps.home && process.platform === 'win32') {
      try {
        appData = String(nativeWindowsFolders()?.roaming || '').trim();
      } catch (_) {}
    }
    if (!appData && home) {
      appData = pathApi.join(home, 'AppData', 'Roaming');
    }
    if (appData) {
      for (const folder of folderNames) {
        paths.push(pathApi.join(appData, folder, 'User', 'globalStorage', 'state.vscdb'));
      }
    }
  } else {
    /** @type {string[]} */
    const configRoots = [];
    const xdgConfig = String(env.XDG_CONFIG_HOME || '').trim();
    if (xdgConfig && pathApi.isAbsolute(xdgConfig)) {
      configRoots.push(xdgConfig);
    }
    if (home) {
      configRoots.push(pathApi.join(home, '.config'));
    }
    for (const root of configRoots) {
      for (const folder of folderNames) {
        paths.push(pathApi.join(root, folder, 'User', 'globalStorage', 'state.vscdb'));
      }
    }
  }

  return dedupePathsForPlatform(paths, platform);
}

/**
 * @param {{
 *   platform?: NodeJS.Platform,
 *   home?: string,
 *   env?: NodeJS.ProcessEnv,
 *   userDataDir?: string | null,
 *   userDataDirs?: string[],
 *   classicUserDataDir?: string | null,
 *   ideUserDataDir?: string | null,
 *   executablePath?: string | null,
 *   executablePaths?: string[],
 *   classicExecutablePath?: string | null,
 *   ideExecutablePath?: string | null,
 *   customExecutablePaths?: { classic?: string, ide?: string, cli?: string }
 * }} [deps]
 */
function getAllAntigravityDbPaths(deps = {}) {
  const platform = deps.platform || process.platform;
  const pathApi = platform === 'win32' ? path.win32 : path;
  const env = deps.env || process.env;
  const home = deps.home || (platform === 'win32'
    ? String(env.USERPROFILE || env.UserProfile || env.HOME || '').trim() || (!deps.env ? os.homedir() : '')
    : String(env.HOME || '').trim() || os.homedir());

  const classicDeps = {
    ...deps,
    ...(deps.classicUserDataDir ? { userDataDir: deps.classicUserDataDir } : {}),
    ...(deps.classicExecutablePath ? { executablePath: deps.classicExecutablePath } : {})
  };
  const ideDeps = {
    ...deps,
    ...(deps.ideUserDataDir ? { userDataDir: deps.ideUserDataDir } : {}),
    ...(deps.ideExecutablePath ? { executablePath: deps.ideExecutablePath } : {})
  };
  const paths = [
    ...getAllCandidateDbPaths('classic', classicDeps),
    ...getAllCandidateDbPaths('ide', ideDeps)
  ];
  if (platform !== 'win32' && home) {
    paths.push(
      pathApi.join(home, '.antigravity-server', 'data', 'User', 'globalStorage', 'state.vscdb'),
      pathApi.join(home, '.vscode-server', 'data', 'User', 'globalStorage', 'state.vscdb')
    );
  }
  return dedupePathsForPlatform(paths, platform);
}

/**
 * @param {string | null} [targetIde]
 * @param {object} [deps]
 */
function getDbPath(targetIde = null, deps = {}) {
  const candidates = getAllCandidateDbPaths(targetIde, deps);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  if (candidates.length > 0) return candidates[0];
  throw new Error('Failed to locate Antigravity database path');
}

/**
 * @param {any} db
 * @param {string} key
 * @returns {string | null}
 */
function readItemValue(db, key) {
  const row = db.prepare('SELECT value FROM ItemTable WHERE key = ?').get(key);
  if (!row || row.value === undefined || row.value === null) return null;
  if (Buffer.isBuffer(row.value) || row.value instanceof Uint8Array) {
    return Buffer.from(row.value).toString('utf8');
  }
  return String(row.value);
}

/**
 * @param {any} db
 * @returns {string | null}
 */
function extractEnterpriseProjectIdFromDb(db) {
  const raw = readItemValue(db, 'antigravityUnifiedStateSync.enterprisePreferences');
  if (!raw) return null;
  try {
    const decoded = protobuf.decodeUnifiedStateEntryWithTarget(raw, 'enterpriseGcpProjectId');
    if (decoded.sentinelKey !== 'enterpriseGcpProjectId') return null;
    const valueBuf = protobuf.findField(decoded.payload, 3);
    if (!valueBuf) return null;
    const pid = valueBuf.toString('utf8').trim();
    return pid || null;
  } catch (_) {
    return null;
  }
}

/**
 * @param {any} db
 * @returns {boolean}
 */
function readOnboardingIsGcpTos(db) {
  const agyFlag = readItemValue(db, 'agy.onboarding.lastLoginIsGcpTos');
  if (agyFlag !== null) return agyFlag.trim().toLowerCase() === 'true';
  const jetskiFlag = readItemValue(db, 'jetski.onboarding.lastLoginIsGcpTos');
  if (jetskiFlag !== null) return jetskiFlag.trim().toLowerCase() === 'true';
  return false;
}

/**
 * @param {unknown} err
 * @returns {boolean}
 */
function isRetryableSqliteReadError(err) {
  const code = String(/** @type {any} */ (err)?.code || '').toUpperCase();
  if (code === 'EBUSY' || code === 'EPERM' || code === 'EACCES') return true;
  const msg = String(err instanceof Error ? err.message : err || '');
  return /SQLITE_BUSY|SQLITE_LOCKED|SQLITE_CANTOPEN|SQLITE_READONLY|SQLITE_IOERR|database is locked|unable to open/i.test(msg);
}

/**
 * Extract OAuth refresh_token, isGcpTos, and optional projectId from an already-opened state.vscdb handle.
 * Supports unified protobuf (`oauthTokenInfoSentinelKey`), unified raw JSON (`authStateWithContextSentinelKey`),
 * and legacy `jetskiStateSync.agentManagerInitState`.
 *
 * @param {any} db
 * @returns {{ refreshToken: string, isGcpTos: boolean, projectId: string | null }}
 */
function readOAuthStateFromOpenedDb(db) {
  if (typeof db.exec === 'function') {
    db.exec('PRAGMA busy_timeout = 1000;');
    db.exec('PRAGMA query_only = ON;');
    db.exec('PRAGMA temp_store = MEMORY;');
  }
  const unifiedVal = readItemValue(db, 'antigravityUnifiedStateSync.oauthToken');
  if (unifiedVal) {
    try {
      const { sentinelKey, payload } = protobuf.decodeUnifiedStateEntryWithTarget(
        unifiedVal,
        'oauthTokenInfoSentinelKey'
      );
      if (sentinelKey === 'oauthTokenInfoSentinelKey') {
        const rtBytes = protobuf.findField(payload, 3);
        const refreshToken = rtBytes ? rtBytes.toString('utf8').trim() : '';
        if (refreshToken) {
          const field6 = protobuf.findVarintField(payload, 6);
          const isGcpTos = field6 !== null ? field6 !== 0n : readOnboardingIsGcpTos(db);
          const projectId = extractEnterpriseProjectIdFromDb(db);
          return { refreshToken, isGcpTos, projectId };
        }
      }
    } catch (_) {}

    try {
      const authStateRaw = protobuf.decodeUnifiedRawTopicEntry(unifiedVal, 'authStateWithContextSentinelKey');
      if (authStateRaw) {
        const parsed = JSON.parse(authStateRaw.toString('utf8').replace(/^\uFEFF/, ''));
        const refreshToken = String(parsed?.token?.refreshToken || parsed?.token?.refresh_token || '').trim();
        if (refreshToken) {
          const ctxProject = String(parsed?.context?.project || '').trim();
          const projectId = extractEnterpriseProjectIdFromDb(db)
            || (ctxProject && ctxProject !== 'aicode-consumers' ? ctxProject : null);
          return { refreshToken, isGcpTos: readOnboardingIsGcpTos(db), projectId };
        }
      }
    } catch (_) {}
  }

  const legacyVal = readItemValue(db, 'jetskiStateSync.agentManagerInitState');
  if (!legacyVal) {
    throw new Error('Login state data not found in either format');
  }
  const blob = Buffer.from(legacyVal, 'base64');
  const oauthData = protobuf.findField(blob, 6);
  if (!oauthData) throw new Error('OAuth data not found (Field 6)');
  const rtBytes = protobuf.findField(oauthData, 3);
  if (!rtBytes) throw new Error('Refresh Token not included in data (Field 3)');
  const refreshToken = rtBytes.toString('utf8').trim();
  if (!refreshToken) throw new Error('Refresh Token in legacy data is empty');
  const projectId = extractEnterpriseProjectIdFromDb(db);
  return { refreshToken, isGcpTos: readOnboardingIsGcpTos(db), projectId };
}

/**
 * Open a SQLite file read-only and extract its OAuth state.
 * @param {string} dbPath
 * @param {any} sqlite
 */
function openAndExtractOAuthState(dbPath, sqlite) {
  const db = new sqlite.DatabaseSync(dbPath, { readOnly: true });
  try {
    return readOAuthStateFromOpenedDb(db);
  } finally {
    try { db.close(); } catch (_) {}
  }
}

/**
 * Copy a live/locked SQLite database (plus optional `-wal` / `-shm` sidecars) into a private temp directory
 * so Antigravity IDE locks on Windows or read-only WAL dirs on Linux never block account scanning.
 *
 * @param {string} dbPath
 * @param {any} sqlite
 */
function extractOAuthStateViaSnapshotSync(dbPath, sqlite) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-agm-db-'));
  try {
    if (process.platform !== 'win32') {
      try { fs.chmodSync(tmpDir, 0o700); } catch (_) {}
    }
    const snapPath = path.join(tmpDir, 'state.vscdb');
    fs.copyFileSync(dbPath, snapPath);
    for (const suffix of ['-wal', '-shm']) {
      const sidecar = `${dbPath}${suffix}`;
      if (fs.existsSync(sidecar)) {
        try { fs.copyFileSync(sidecar, `${snapPath}${suffix}`); } catch (_) {}
      }
    }
    return openAndExtractOAuthState(snapPath, sqlite);
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
}

/**
 * Async variant of `extractOAuthStateViaSnapshotSync`.
 * @param {string} dbPath
 * @param {any} sqlite
 */
async function extractOAuthStateViaSnapshotAsync(dbPath, sqlite) {
  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'tm-agm-db-'));
  try {
    if (process.platform !== 'win32') {
      try { await fs.promises.chmod(tmpDir, 0o700); } catch (_) {}
    }
    const snapPath = path.join(tmpDir, 'state.vscdb');
    await fs.promises.copyFile(dbPath, snapPath);
    for (const suffix of ['-wal', '-shm']) {
      const sidecar = `${dbPath}${suffix}`;
      try {
        await fs.promises.access(sidecar);
        await fs.promises.copyFile(sidecar, `${snapPath}${suffix}`);
      } catch (_) {}
    }
    return openAndExtractOAuthState(snapPath, sqlite);
  } finally {
    try { await fs.promises.rm(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
}

/**
 * Extract OAuth refresh_token, isGcpTos, and optional projectId from state.vscdb.
 * Supports both unified state sync format and legacy jetskiStateSync format, with
 * automatic temp-snapshot fallback if the live IDE holds locks on Windows/Linux.
 *
 * @param {string} dbPath
 * @param {{ sqlite?: any, disableSnapshotFallback?: boolean }} [deps]
 * @returns {{ refreshToken: string, isGcpTos: boolean, projectId: string | null }}
 */
function extractOAuthStateFromDb(dbPath, deps = {}) {
  const sqlite = deps.sqlite || getSqlite();
  if (!sqlite || typeof sqlite.DatabaseSync !== 'function') {
    throw new Error('node:sqlite is unavailable in this runtime');
  }
  try {
    return openAndExtractOAuthState(dbPath, sqlite);
  } catch (err) {
    if (!deps.disableSnapshotFallback && isRetryableSqliteReadError(err) && fs.existsSync(dbPath)) {
      return extractOAuthStateViaSnapshotSync(dbPath, sqlite);
    }
    throw err;
  }
}

/**
 * Async variant of `extractOAuthStateFromDb` using non-blocking snapshot copy on lock contention.
 *
 * @param {string} dbPath
 * @param {{ sqlite?: any, disableSnapshotFallback?: boolean }} [deps]
 * @returns {Promise<{ refreshToken: string, isGcpTos: boolean, projectId: string | null }>}
 */
async function extractOAuthStateFromDbAsync(dbPath, deps = {}) {
  const sqlite = deps.sqlite || getSqlite();
  if (!sqlite || typeof sqlite.DatabaseSync !== 'function') {
    throw new Error('node:sqlite is unavailable in this runtime');
  }
  try {
    return openAndExtractOAuthState(dbPath, sqlite);
  } catch (err) {
    if (!deps.disableSnapshotFallback && isRetryableSqliteReadError(err)) {
      let exists = false;
      try {
        await fs.promises.access(dbPath);
        exists = true;
      } catch (_) {}
      if (exists) {
        return await extractOAuthStateViaSnapshotAsync(dbPath, sqlite);
      }
    }
    throw err;
  }
}

const BACKUP_FRESH_MS = 60_000;

/**
 * Execute the SQLite ItemTable transaction for OAuth token + optional machine IDs.
 *
 * @param {string} dbPath
 * @param {{
 *   accessToken: string,
 *   refreshToken: string,
 *   expiry: number,
 *   email: string,
 *   isGcpTos?: boolean,
 *   projectId?: string | null,
 *   idToken?: string | null,
 *   oauthClientKey?: string | null,
 *   serviceMachineId?: string | null,
 *   storageServiceMachineId?: string | null
 * }} payload
 * @param {{ sqlite?: any }} [deps]
 */
function runInjectTokenTransaction(dbPath, payload, deps = {}) {
  const sqlite = deps.sqlite || getSqlite();
  if (!sqlite || typeof sqlite.DatabaseSync !== 'function') {
    throw new Error('node:sqlite is unavailable in this runtime');
  }

  let isGcpTos = Boolean(payload.isGcpTos);
  const clientKey = String(payload.oauthClientKey || '').trim().toLowerCase();
  if (clientKey) {
    if (isGcpEnterpriseClient(clientKey)) isGcpTos = true;
    else if (clientKey === 'antigravity_enterprise' || clientKey === 'antigravity_personal') isGcpTos = false;
  }

  const db = new sqlite.DatabaseSync(dbPath);
  let inTx = false;
  try {
    db.exec('PRAGMA busy_timeout = 5000;');
    db.exec('CREATE TABLE IF NOT EXISTS ItemTable (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB);');

    const oauthInfo = protobuf.createOAuthInfo({
      accessToken: payload.accessToken,
      refreshToken: payload.refreshToken,
      expiry: payload.expiry,
      isGcpTos,
      idToken: payload.idToken || null,
      email: payload.email
    });

    db.exec('BEGIN IMMEDIATE;');
    inTx = true;

    const existingTopicVal = readItemValue(db, 'antigravityUnifiedStateSync.oauthToken');
    const currentTopic = existingTopicVal ? Buffer.from(existingTopicVal, 'base64') : Buffer.alloc(0);
    /** @type {Buffer} */
    let topic = Buffer.alloc(0);
    if (currentTopic.length > 0) {
      try {
        topic = protobuf.removeUnifiedTopicEntry(currentTopic, 'oauthTokenInfoSentinelKey');
        topic = protobuf.removeUnifiedTopicEntry(topic, 'authStateWithContextSentinelKey');
      } catch (_) {
        topic = Buffer.alloc(0);
      }
    }
    const expiryNum = Number(payload.expiry || 0);
    const expiryMs = expiryNum > 10_000_000_000 ? Math.trunc(expiryNum) : Math.trunc(expiryNum * 1000);
    const pid = String(payload.projectId || '').trim();
    const authStateJson = JSON.stringify({
      state: 'signedIn',
      context: {
        project: pid || 'aicode-consumers',
        showProjectError: false,
        errorMessage: '',
        ineligibleMessage: ''
      },
      token: {
        accessToken: payload.accessToken,
        refreshToken: payload.refreshToken,
        expiry: expiryMs
      }
    });
    topic = Buffer.concat([
      topic,
      protobuf.createUnifiedRawTopicEntry('authStateWithContextSentinelKey', Buffer.from(authStateJson, 'utf8')),
      protobuf.createUnifiedTopicEntry('oauthTokenInfoSentinelKey', oauthInfo)
    ]);

    const upsert = db.prepare('INSERT OR REPLACE INTO ItemTable (key, value) VALUES (?, ?)');
    upsert.run('antigravityUnifiedStateSync.oauthToken', topic.toString('base64'));

    const userStatusPayload = protobuf.createMinimalUserStatusPayload(payload.email);
    upsert.run(
      'antigravityUnifiedStateSync.userStatus',
      protobuf.createUnifiedStateEntry('userStatusSentinelKey', userStatusPayload)
    );
    upsert.run(
      'cloudcode.userState',
      JSON.stringify({
        state: 'signedIn',
        context: {
          project: pid,
          showProjectError: false,
          errorMessage: ''
        },
        user: {
          email: payload.email,
          name: payload.email
        }
      })
    );

    if (pid) {
      const prefPayload = protobuf.createStringValuePayload(pid);
      upsert.run(
        'antigravityUnifiedStateSync.enterprisePreferences',
        protobuf.createUnifiedStateEntry('enterpriseGcpProjectId', prefPayload)
      );
    } else {
      db.prepare('DELETE FROM ItemTable WHERE key = ?').run('antigravityUnifiedStateSync.enterprisePreferences');
    }

    upsert.run('antigravityOnboarding', 'true');
    upsert.run('agy.onboarding.lastLoginUsername', payload.email);
    upsert.run('agy.onboarding.lastLoginIsGcpTos', isGcpTos ? 'true' : 'false');
    upsert.run('jetski.onboarding.lastLoginUsername', payload.email);
    upsert.run('jetski.onboarding.lastLoginIsGcpTos', isGcpTos ? 'true' : 'false');
    if (payload.storageServiceMachineId) {
      upsert.run('storage.serviceMachineId', String(payload.storageServiceMachineId));
    }
    if (payload.serviceMachineId) {
      upsert.run('telemetry.serviceMachineId', String(payload.serviceMachineId));
    }
    db.prepare('DELETE FROM ItemTable WHERE key = ?').run('jetskiStateSync.agentManagerInitState');

    db.exec('COMMIT;');
    inTx = false;

    return 'Token injection successful (new format)';
  } catch (error) {
    if (inTx) {
      try { db.exec('ROLLBACK;'); } catch (_) {}
    }
    throw error;
  } finally {
    try { db.close(); } catch (_) {}
  }
}

/**
 * Inject OAuth token and email into state.vscdb (new unified format), preserving unrelated topic entries.
 *
 * @param {string} dbPath
 * @param {{
 *   accessToken: string,
 *   refreshToken: string,
 *   expiry: number,
 *   email: string,
 *   isGcpTos?: boolean,
 *   projectId?: string | null,
 *   idToken?: string | null,
 *   oauthClientKey?: string | null,
 *   serviceMachineId?: string | null,
 *   storageServiceMachineId?: string | null
 * }} payload
 * @param {{ sqlite?: any, createBackup?: boolean }} [deps]
 */
function injectTokenToDb(dbPath, payload, deps = {}) {
  const sqlite = deps.sqlite || getSqlite();
  if (!sqlite || typeof sqlite.DatabaseSync !== 'function') {
    throw new Error('node:sqlite is unavailable in this runtime');
  }

  if (deps.createBackup !== false && fs.existsSync(dbPath)) {
    const backupTmp = `${dbPath}.backup.${process.pid}.${Date.now()}.tmp`;
    try {
      fs.copyFileSync(dbPath, backupTmp);
      renameAtomicSync(backupTmp, `${dbPath}.backup`);
    } catch (_) {
      try { fs.unlinkSync(backupTmp); } catch (_) {}
    }
  }

  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  return runInjectTokenTransaction(dbPath, payload, deps);
}

/**
 * Non-blocking backup + single-transaction token & machineId injection for UI switches.
 * Offloads large `state.vscdb` file copies to libuv's threadpool and skips redundant
 * copies when a fresh backup (< 60s old) already exists.
 *
 * @param {string} dbPath
 * @param {{
 *   accessToken: string,
 *   refreshToken: string,
 *   expiry: number,
 *   email: string,
 *   isGcpTos?: boolean,
 *   projectId?: string | null,
 *   idToken?: string | null,
 *   oauthClientKey?: string | null,
 *   serviceMachineId?: string | null,
 *   storageServiceMachineId?: string | null
 * }} payload
 * @param {{ sqlite?: any, createBackup?: boolean, forceBackup?: boolean }} [deps]
 */
async function injectTokenToDbAsync(dbPath, payload, deps = {}) {
  const sqlite = deps.sqlite || getSqlite();
  if (!sqlite || typeof sqlite.DatabaseSync !== 'function') {
    throw new Error('node:sqlite is unavailable in this runtime');
  }

  if (deps.createBackup !== false) {
    let dbExists = false;
    try {
      await fs.promises.access(dbPath);
      dbExists = true;
    } catch (_) {}

    if (dbExists) {
      const backupPath = `${dbPath}.backup`;
      let shouldCopy = deps.forceBackup === true;
      if (!shouldCopy) {
        try {
          const st = await fs.promises.stat(backupPath);
          shouldCopy = Date.now() - st.mtimeMs >= BACKUP_FRESH_MS;
        } catch (_) {
          shouldCopy = true;
        }
      }
      if (shouldCopy) {
        const backupTmp = `${dbPath}.backup.${process.pid}.${Date.now()}.tmp`;
        try {
          await fs.promises.copyFile(dbPath, backupTmp);
          await renameAtomicAsync(backupTmp, backupPath);
        } catch (_) {
          try { await fs.promises.unlink(backupTmp); } catch (_) {}
        }
      }
    }
  }

  await fs.promises.mkdir(path.dirname(dbPath), { recursive: true });
  for (let attempt = 0; ; attempt += 1) {
    try {
      return runInjectTokenTransaction(dbPath, payload, deps);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (!/SQLITE_BUSY|database is locked/i.test(msg) || attempt >= 3) {
        throw error;
      }
      await new Promise((resolve) => {
        setTimeout(resolve, 120 * (attempt + 1));
      });
    }
  }
}

/**
 * @param {string} dbPath
 * @param {string} key
 * @param {string} value
 * @param {{ sqlite?: any }} [deps]
 */
function writeItemTableValue(dbPath, key, value, deps = {}) {
  const sqlite = deps.sqlite || getSqlite();
  if (!sqlite || typeof sqlite.DatabaseSync !== 'function') {
    throw new Error('node:sqlite is unavailable in this runtime');
  }
  const db = new sqlite.DatabaseSync(dbPath);
  try {
    db.exec('PRAGMA busy_timeout = 5000;');
    db.exec('CREATE TABLE IF NOT EXISTS ItemTable (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB);');
    db.prepare('INSERT OR REPLACE INTO ItemTable (key, value) VALUES (?, ?)').run(key, value);
  } finally {
    try { db.close(); } catch (_) {}
  }
}

/**
 * @param {string} dbPath
 * @param {string} serviceMachineId
 * @param {{ sqlite?: any }} [deps]
 */
function writeServiceMachineId(dbPath, serviceMachineId, deps = {}) {
  writeItemTableValue(dbPath, 'telemetry.serviceMachineId', serviceMachineId, deps);
}

module.exports = {
  extractOAuthStateFromDb,
  extractOAuthStateFromDbAsync,
  getAllAntigravityDbPaths,
  getAllCandidateDbPaths,
  getDbPath,
  injectTokenToDb,
  injectTokenToDbAsync,
  isRetryableSqliteReadError,
  writeItemTableValue,
  writeServiceMachineId
};
