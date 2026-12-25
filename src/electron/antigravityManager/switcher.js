// @ts-check
'use strict';

const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const oauth = require('./oauth');
const stateDb = require('./stateDb');
const keyring = require('./keyring');
const fileCredentials = require('./fileCredentials');
const deviceProfile = require('./deviceProfile');
const processManager = require('./processManager');
const autoSwitch = require('./autoSwitch');

/**
 * Matches Antigravity-Manager v5.0.7 PR #4251 (Fixes #4240):
 * only `agy` switches skip syncing Classic/Hub shared credential files.
 *
 * @param {string | null | undefined} targetIde
 * @returns {boolean}
 */
function agySwitchSyncsSharedFile(targetIde) {
  return String(targetIde || '').trim().toLowerCase() !== 'agy';
}

/**
 * Matches Antigravity-Manager #4283: Classic Antigravity >= 2.40.0 with unified session markers
 * requires a full restart instead of hot-restarting only language_server.
 *
 * @param {string | null | undefined} effectiveTarget
 * @param {boolean} isIde
 * @param {string | null | undefined} version
 * @param {boolean} markerExists
 * @param {boolean} scopeExists
 * @returns {boolean}
 */
function requiresUnifiedClassicFullRestart(effectiveTarget, isIde, version, markerExists, scopeExists) {
  const norm = String(effectiveTarget || '').trim().toLowerCase();
  if (
    isIde
    || norm === 'ide'
    || norm === 'agy'
    || norm === 'acp'
    || norm === 'plugin'
    || norm === 'ide-plugin'
    || (!markerExists && !scopeExists)
  ) {
    return false;
  }
  if (!version) return true;
  return processManager.compareSemver(version, '2.40.0') >= 0;
}

/**
 * Detect Antigravity 2.40+ unified session markers (`~/.gemini/antigravity-unified-session`
 * and `<dataDir>/Antigravity/credential-user-scope`).
 *
 * @param {Record<string, any>} [deps]
 * @returns {Promise<{ markerExists: boolean, scopeExists: boolean }>}
 */
async function detectUnifiedClassicSessionMarkersAsync(deps = {}) {
  if (typeof deps.unifiedSessionMarker === 'boolean' || typeof deps.credentialUserScopeExists === 'boolean') {
    return {
      markerExists: Boolean(deps.unifiedSessionMarker),
      scopeExists: Boolean(deps.credentialUserScopeExists)
    };
  }
  // Avoid reading real host markers during unit tests with mocked processManager/fs unless home/env is provided.
  if ((deps.processManager || deps.fs) && !deps.home && !deps.env && !deps.geminiDir) {
    return { markerExists: false, scopeExists: false };
  }
  const platform = deps.platform || process.platform;
  const pathApi = platform === 'win32' ? path.win32 : path;
  const fc = deps.fileCredentials || fileCredentials;
  let markerExists = false;
  try {
    markerExists = typeof fc.hasUnifiedSessionMarkerAsync === 'function'
      ? await fc.hasUnifiedSessionMarkerAsync(deps)
      : (typeof fc.hasUnifiedSessionMarker === 'function' ? fc.hasUnifiedSessionMarker(deps) : false);
  } catch (_) {}

  let scopeExists = false;
  try {
    const env = deps.env || process.env;
    const home = deps.home || (platform === 'win32'
      ? String(env.USERPROFILE || env.UserProfile || env.HOME || '').trim() || os.homedir()
      : String(env.HOME || '').trim() || os.homedir());
    /** @type {string[]} */
    const scopePaths = [];
    if (platform === 'darwin' && home) {
      scopePaths.push(pathApi.join(home, 'Library', 'Application Support', 'Antigravity', 'credential-user-scope'));
    } else if (platform === 'win32') {
      const appData = String(env.APPDATA || env.AppData || '').trim() || (home ? pathApi.join(home, 'AppData', 'Roaming') : '');
      if (appData) {
        scopePaths.push(pathApi.join(appData, 'Antigravity', 'credential-user-scope'));
        scopePaths.push(pathApi.join(appData, 'antigravity', 'credential-user-scope'));
      }
    } else if (home) {
      const xdg = String(env.XDG_CONFIG_HOME || '').trim();
      if (xdg && pathApi.isAbsolute(xdg)) {
        scopePaths.push(pathApi.join(xdg, 'Antigravity', 'credential-user-scope'));
        scopePaths.push(pathApi.join(xdg, 'antigravity', 'credential-user-scope'));
      }
      scopePaths.push(pathApi.join(home, '.config', 'Antigravity', 'credential-user-scope'));
      scopePaths.push(pathApi.join(home, '.config', 'antigravity', 'credential-user-scope'));
    }
    if (deps.userDataDir) {
      scopePaths.unshift(pathApi.join(String(deps.userDataDir), 'credential-user-scope'));
    }
    const fsApi = deps.fs || fs;
    for (const p of scopePaths) {
      try {
        if (deps.fs?.existsSync) {
          if (deps.fs.existsSync(p)) { scopeExists = true; break; }
        } else {
          await fsApi.promises.access(p);
          scopeExists = true;
          break;
        }
      } catch (_) {}
    }
  } catch (_) {}

  return { markerExists, scopeExists };
}

/**
 * Target environment resolver matching Antigravity-Manager integration.rs.
 * Classic desktop app takes priority when targetIde is omitted.
 *
 * @param {string | null | undefined} targetIde
 * @param {{
 *   classicRunning: boolean,
 *   ideRunning: boolean,
 *   hasClassicExe: boolean,
 *   ideExePath?: string | null
 * }} state
 * @returns {{ isIde: boolean, effectiveTarget: 'classic' | 'ide' | null }}
 */
function resolveEffectiveTarget(targetIde, state) {
  if (targetIde === 'ide') return { isIde: true, effectiveTarget: 'ide' };
  if (targetIde === 'classic') return { isIde: false, effectiveTarget: 'classic' };

  let isIde = false;
  if (state.classicRunning) isIde = false;
  else if (state.ideRunning) isIde = true;
  else if (state.hasClassicExe) isIde = false;
  else if (state.ideExePath && processManager.isAntigravityIdeStr(state.ideExePath)) isIde = true;

  return { isIde, effectiveTarget: isIde ? 'ide' : null };
}

/**
 * Write credentials + device profile + state.vscdb according to Classic vs IDE rules.
 *
 * @param {Record<string, any>} account
 * @param {Record<string, any>} tokenData
 * @param {{
 *   isIde: boolean,
 *   effectiveTarget: 'classic' | 'ide' | null,
 *   activeExePath: string | null,
 *   deps?: Record<string, any>
 * }} ctx
 */
function applyAccountCredentials(account, tokenData, { isIde, effectiveTarget, activeExePath, deps = {} }) {
  const isTargetIde = isIde
    || effectiveTarget === 'ide'
    || (effectiveTarget !== 'classic' && Boolean(activeExePath && processManager.isAntigravityIdePath(activeExePath)));

  const dbPath = (deps.stateDb || stateDb).getDbPath(effectiveTarget, deps);
  const storagePath = (deps.deviceProfile || deviceProfile).getStoragePath(effectiveTarget, deps);

  if (account.deviceProfile && storagePath) {
    try {
      (deps.deviceProfile || deviceProfile).writeDeviceProfile(storagePath, account.deviceProfile, deps);
    } catch (_) {}
  }

  if (isTargetIde) {
    (deps.stateDb || stateDb).injectTokenToDb(dbPath, {
      accessToken: tokenData.accessToken,
      refreshToken: tokenData.refreshToken,
      expiry: tokenData.expiryTimestamp,
      email: account.email,
      isGcpTos: tokenData.isGcpTos,
      projectId: tokenData.projectId,
      idToken: tokenData.idToken,
      oauthClientKey: tokenData.oauthClientKey
    }, deps);

    if (account.deviceProfile?.macMachineId) {
      try {
        (deps.stateDb || stateDb).writeServiceMachineId(dbPath, account.deviceProfile.macMachineId, deps);
      } catch (_) {}
    }

    try {
      const dpApi = deps.deviceProfile || deviceProfile;
      if (typeof dpApi.syncClassicAppStorageOnboarding === 'function') {
        dpApi.syncClassicAppStorageOnboarding(effectiveTarget, account.email, Boolean(tokenData.isGcpTos), deps);
      }
    } catch (_) {}

    try {
      const krApi = deps.keyring || keyring;
      const krPayload = {
        accessToken: tokenData.accessToken,
        refreshToken: tokenData.refreshToken,
        expiryTimestamp: tokenData.expiryTimestamp,
        email: account.email,
        idToken: tokenData.idToken,
        oauthClientKey: tokenData.oauthClientKey
      };
      if (typeof krApi.syncUnifiedAppKeyring === 'function') {
        try { krApi.syncUnifiedAppKeyring(krPayload, deps); } catch (_) {}
      }
      krApi.writeToSystemKeyring(krPayload, deps);
    } catch (_) {}

    try {
      (deps.fileCredentials || fileCredentials).writeFileCredentials({
        accessToken: tokenData.accessToken,
        refreshToken: tokenData.refreshToken,
        expiryTimestamp: tokenData.expiryTimestamp,
        email: account.email,
        idToken: tokenData.idToken
      }, { ...deps, syncAgyCli: Boolean(deps.syncAgyCli) });
    } catch (_) {}

    return;
  }

  // Classic desktop target: >= 2.0.0 uses keyring (+ file fallback), < 2.0.0 uses SQLite.
  const version = (deps.processManager || processManager).detectAntigravityVersion(activeExePath);
  const useKeyring = version
    ? (deps.processManager || processManager).compareSemver(version, '2.0.0') >= 0
    : !(deps.fs ? deps.fs.existsSync(dbPath) : require('node:fs').existsSync(dbPath));

  if (useKeyring) {
    const krApi = deps.keyring || keyring;
    const krPayload = {
      accessToken: tokenData.accessToken,
      refreshToken: tokenData.refreshToken,
      expiryTimestamp: tokenData.expiryTimestamp,
      email: account.email,
      idToken: tokenData.idToken,
      oauthClientKey: tokenData.oauthClientKey
    };
    if (typeof krApi.syncUnifiedAppKeyring === 'function') {
      try { krApi.syncUnifiedAppKeyring(krPayload, deps); } catch (_) {}
    }
    krApi.writeToSystemKeyring(krPayload, deps);
    if (deps.fs ? deps.fs.existsSync(dbPath) : require('node:fs').existsSync(dbPath)) {
      try {
        (deps.stateDb || stateDb).injectTokenToDb(dbPath, {
          accessToken: tokenData.accessToken,
          refreshToken: tokenData.refreshToken,
          expiry: tokenData.expiryTimestamp,
          email: account.email,
          isGcpTos: tokenData.isGcpTos,
          projectId: tokenData.projectId,
          idToken: tokenData.idToken,
          oauthClientKey: tokenData.oauthClientKey
        }, deps);
      } catch (_) {}
    }
  } else {
    (deps.stateDb || stateDb).injectTokenToDb(dbPath, {
      accessToken: tokenData.accessToken,
      refreshToken: tokenData.refreshToken,
      expiry: tokenData.expiryTimestamp,
      email: account.email,
      isGcpTos: tokenData.isGcpTos,
      projectId: tokenData.projectId,
      idToken: tokenData.idToken,
      oauthClientKey: tokenData.oauthClientKey
    }, deps);
    try {
      const krApi = deps.keyring || keyring;
      const krPayload = {
        accessToken: tokenData.accessToken,
        refreshToken: tokenData.refreshToken,
        expiryTimestamp: tokenData.expiryTimestamp,
        email: account.email,
        idToken: tokenData.idToken,
        oauthClientKey: tokenData.oauthClientKey
      };
      if (typeof krApi.syncUnifiedAppKeyring === 'function') {
        try { krApi.syncUnifiedAppKeyring(krPayload, deps); } catch (_) {}
      }
      krApi.writeToSystemKeyring(krPayload, deps);
    } catch (_) {}
  }

  if (account.deviceProfile?.macMachineId && (deps.fs ? deps.fs.existsSync(dbPath) : require('node:fs').existsSync(dbPath))) {
    try {
      (deps.stateDb || stateDb).writeServiceMachineId(dbPath, account.deviceProfile.macMachineId, deps);
    } catch (_) {}
  }

  try {
    const dpApi = deps.deviceProfile || deviceProfile;
    if (typeof dpApi.syncClassicAppStorageOnboarding === 'function') {
      dpApi.syncClassicAppStorageOnboarding(effectiveTarget, account.email, Boolean(tokenData.isGcpTos), deps);
    }
  } catch (_) {}

  try {
    (deps.fileCredentials || fileCredentials).writeFileCredentials({
      accessToken: tokenData.accessToken,
      refreshToken: tokenData.refreshToken,
      expiryTimestamp: tokenData.expiryTimestamp,
      email: account.email,
      idToken: tokenData.idToken
    }, { ...deps, syncAgyCli: Boolean(deps.syncAgyCli) });
  } catch (_) {}
}

/**
 * Async variant of `applyAccountCredentials` that consolidates SQLite writes into a single
 * transaction, runs file/keyring/device writes without blocking Electron's main thread,
 * waits for all parallel operations to settle before judging failure, and verifies read-back
 * of required credential targets (never silently succeeding on ordinary keyring alone when
 * unified keyring, files, or database writes fail).
 *
 * @param {Record<string, any>} account
 * @param {Record<string, any>} tokenData
 * @param {{
 *   isIde: boolean,
 *   effectiveTarget: 'classic' | 'ide' | null,
 *   activeExePath: string | null,
 *   detectedVersion?: string | null,
 *   requiresUnifiedEntry?: boolean,
 *   deps?: Record<string, any>
 * }} ctx
 */
async function applyAccountCredentialsAsync(account, tokenData, {
  isIde,
  effectiveTarget,
  activeExePath,
  detectedVersion = undefined,
  requiresUnifiedEntry = false,
  deps = {}
}) {
  const pm = deps.processManager || processManager;
  const sdb = deps.stateDb || stateDb;
  const dp = deps.deviceProfile || deviceProfile;
  const kr = deps.keyring || keyring;
  const fc = deps.fileCredentials || fileCredentials;
  const fsApi = deps.fs || require('node:fs');

  const isTargetIde = isIde
    || effectiveTarget === 'ide'
    || (effectiveTarget !== 'classic' && Boolean(activeExePath && processManager.isAntigravityIdePath(activeExePath)));

  const dbPath = sdb.getDbPath(effectiveTarget, deps);
  const storagePath = dp.getStoragePath(effectiveTarget, deps);
  const hasAsyncInject = typeof sdb.injectTokenToDbAsync === 'function';
  const expectedRt = String(tokenData.refreshToken || '');

  /** @type {Set<string>} */
  const touchedTargets = new Set();
  /** @type {Record<string, { status: 'ok' | 'skipped' | 'failed', error?: string }>} */
  const outcomes = {};
  /** @type {Array<{ target: string, error: Error }>} */
  const failures = [];

  /**
   * @param {string} target
   * @param {unknown} err
   */
  const recordFailure = (target, err) => {
    const errorObj = err instanceof Error ? err : new Error(String(err));
    outcomes[target] = { status: 'failed', error: errorObj.message };
    failures.push({ target, error: errorObj });
  };

  /** @param {string} p */
  const pathExists = async (p) => {
    if (!p) return false;
    if (deps.fs?.existsSync) return Boolean(deps.fs.existsSync(p));
    try {
      await fsApi.promises.access(p);
      return true;
    } catch (_) {
      return false;
    }
  };

  const writeKeyringChecked = async (/** @type {boolean} */ keyringRequired) => {
    const payload = {
      accessToken: tokenData.accessToken,
      refreshToken: tokenData.refreshToken,
      expiryTimestamp: tokenData.expiryTimestamp,
      email: account.email,
      idToken: tokenData.idToken,
      oauthClientKey: tokenData.oauthClientKey
    };
    const unifiedOpts = { ...deps, requireExisting: Boolean(!isTargetIde && requiresUnifiedEntry) };
    if (typeof kr.syncUnifiedAppKeyringAsync === 'function') {
      try {
        const uniRes = await kr.syncUnifiedAppKeyringAsync(payload, unifiedOpts);
        if (uniRes?.updated) {
          touchedTargets.add('unified_keyring');
          outcomes.unified_keyring = { status: 'ok' };
        } else {
          outcomes.unified_keyring = { status: 'skipped' };
        }
      } catch (err) {
        if (keyringRequired || !isTargetIde) {
          recordFailure('unified_keyring', err);
        } else {
          outcomes.unified_keyring = { status: 'skipped' };
        }
      }
    } else if (typeof kr.syncUnifiedAppKeyring === 'function') {
      try {
        const uniRes = kr.syncUnifiedAppKeyring(payload, unifiedOpts);
        if (uniRes?.updated) {
          touchedTargets.add('unified_keyring');
          outcomes.unified_keyring = { status: 'ok' };
        } else {
          outcomes.unified_keyring = { status: 'skipped' };
        }
      } catch (err) {
        if (keyringRequired || !isTargetIde) {
          recordFailure('unified_keyring', err);
        } else {
          outcomes.unified_keyring = { status: 'skipped' };
        }
      }
    }

    try {
      if (typeof kr.writeToSystemKeyringAsync === 'function') {
        await kr.writeToSystemKeyringAsync(payload, deps);
      } else if (typeof kr.writeToSystemKeyring === 'function') {
        kr.writeToSystemKeyring(payload, deps);
      }
      touchedTargets.add('keyring');

      const canVerifyOrdinaryReadBack = (
        (!deps.keyring || deps.keyring === keyring)
        && (!deps.spawn || Boolean(deps.execFile || deps.execFileSync || deps.win32Cred || deps.win32CredApi))
      );
      if (canVerifyOrdinaryReadBack && expectedRt) {
        const readBack = typeof kr.readFromSystemKeyringAsync === 'function'
          ? await kr.readFromSystemKeyringAsync(deps)
          : (typeof kr.readFromSystemKeyring === 'function' ? kr.readFromSystemKeyring(deps) : null);
        if (!readBack || readBack.refreshToken !== expectedRt) {
          throw new Error('System keyring credential read-back did not match written token');
        }
      }
      outcomes.keyring = { status: 'ok' };
    } catch (err) {
      if (keyringRequired) {
        recordFailure('keyring', err);
      } else {
        outcomes.keyring = { status: 'failed', error: err instanceof Error ? err.message : String(err) };
      }
    }
  };

  let filesSynced = false;
  const writeFilesChecked = async () => {
    const payload = {
      accessToken: tokenData.accessToken,
      refreshToken: tokenData.refreshToken,
      expiryTimestamp: tokenData.expiryTimestamp,
      email: account.email,
      idToken: tokenData.idToken,
      oauthClientKey: tokenData.oauthClientKey
    };
    const fileOpts = { ...deps, syncAgyCli: Boolean(deps.syncAgyCli) };
    try {
      /** @type {any} */
      let writeRes = null;
      if (typeof fc.writeFileCredentialsAsync === 'function') {
        writeRes = await fc.writeFileCredentialsAsync(payload, fileOpts);
      } else {
        fc.writeFileCredentials(payload, fileOpts);
      }
      touchedTargets.add('files');
      if (Array.isArray(writeRes?.writtenTargets)) {
        for (const t of writeRes.writtenTargets) touchedTargets.add(t);
      }
      filesSynced = true;
      outcomes.files = { status: 'ok' };
    } catch (err) {
      filesSynced = false;
      const errAny = /** @type {any} */ (err);
      if (Array.isArray(errAny?.writtenTargets)) {
        touchedTargets.add('files');
        for (const t of errAny.writtenTargets) touchedTargets.add(t);
      }
      recordFailure('files', err);
    }
  };

  /** @param {boolean} includeStorageMachineId */
  const injectDbChecked = async (includeStorageMachineId) => {
    const dbPayload = {
      accessToken: tokenData.accessToken,
      refreshToken: tokenData.refreshToken,
      expiry: tokenData.expiryTimestamp,
      email: account.email,
      isGcpTos: tokenData.isGcpTos,
      projectId: tokenData.projectId,
      idToken: tokenData.idToken,
      oauthClientKey: tokenData.oauthClientKey,
      ...(hasAsyncInject && account.deviceProfile?.macMachineId
        ? { serviceMachineId: account.deviceProfile.macMachineId }
        : {}),
      ...(hasAsyncInject && includeStorageMachineId && account.deviceProfile?.devDeviceId
        ? { storageServiceMachineId: account.deviceProfile.devDeviceId }
        : {})
    };
    const dbDeps = deps.disableDbFileBackup ? { ...deps, createBackup: false } : deps;
    try {
      if (hasAsyncInject) {
        await sdb.injectTokenToDbAsync(dbPath, dbPayload, dbDeps);
      } else {
        sdb.injectTokenToDb(dbPath, dbPayload, dbDeps);
        if (account.deviceProfile?.macMachineId && typeof sdb.writeServiceMachineId === 'function') {
          sdb.writeServiceMachineId(dbPath, account.deviceProfile.macMachineId, dbDeps);
        }
      }
      touchedTargets.add('state_vscdb');
      outcomes.state_vscdb = { status: 'ok' };
    } catch (err) {
      recordFailure('state_vscdb', err);
    }
  };

  const writeDeviceChecked = async (/** @type {boolean} */ skipDbSync) => {
    if (!account.deviceProfile || !storagePath) {
      outcomes.storage_json = { status: 'skipped' };
      return;
    }
    try {
      if (typeof dp.writeDeviceProfileAsync === 'function') {
        await dp.writeDeviceProfileAsync(storagePath, account.deviceProfile, { ...deps, skipDbSync });
      } else {
        dp.writeDeviceProfile(storagePath, account.deviceProfile, { ...deps, skipDbSync });
      }
      touchedTargets.add('storage_json');
      if (!skipDbSync) touchedTargets.add('state_vscdb');
      outcomes.storage_json = { status: 'ok' };
    } catch (err) {
      recordFailure('storage_json', err);
    }
  };

  const writeOnboardingChecked = async () => {
    try {
      let count = 0;
      if (typeof dp.syncClassicAppStorageOnboardingAsync === 'function') {
        count = Number(await dp.syncClassicAppStorageOnboardingAsync(effectiveTarget, account.email, Boolean(tokenData.isGcpTos), deps) || 0);
      } else if (typeof dp.syncClassicAppStorageOnboarding === 'function') {
        count = Number(dp.syncClassicAppStorageOnboarding(effectiveTarget, account.email, Boolean(tokenData.isGcpTos), deps) || 0);
      }
      if (count > 0) touchedTargets.add('app_storage_json');
      outcomes.app_storage_json = { status: count > 0 ? 'ok' : 'skipped' };
    } catch (err) {
      recordFailure('app_storage_json', err);
    }
  };

  const finalizeWriteOutcome = () => {
    if (failures.length > 0) {
      const msg = failures.map((f) => `${f.target}: ${f.error.message}`).join('; ');
      const writeErr = /** @type {Error & Record<string, any>} */ (new Error(msg));
      writeErr.code = failures.some((f) => /** @type {any} */ (f.error)?.code === 'UNIFIED_KEYRING_NOT_FOUND')
        ? 'UNIFIED_KEYRING_NOT_FOUND'
        : 'SWITCH_WRITE_FAILED';
      writeErr.touchedTargets = [...touchedTargets];
      writeErr.outcomes = outcomes;
      writeErr.failures = failures.map((f) => ({ target: f.target, message: f.error.message }));
      throw writeErr;
    }
    return {
      ok: true,
      filesSynced,
      touchedTargets: [...touchedTargets],
      outcomes
    };
  };

  if (isTargetIde) {
    await writeDeviceChecked(hasAsyncInject);
    await injectDbChecked(Boolean(account.deviceProfile && storagePath));
    await writeOnboardingChecked();
    await Promise.allSettled([
      writeKeyringChecked(false),
      writeFilesChecked()
    ]);
    return finalizeWriteOutcome();
  }

  // Classic desktop target: >= 2.0.0 uses keyring (+ file fallback), < 2.0.0 uses SQLite.
  const version = detectedVersion !== undefined
    ? detectedVersion
    : (typeof pm.detectAntigravityVersionAsync === 'function'
        ? await pm.detectAntigravityVersionAsync(activeExePath)
        : pm.detectAntigravityVersion(activeExePath));
  const dbExists = await pathExists(dbPath);
  const isCustomDbStub = Boolean(deps.stateDb && deps.stateDb !== stateDb);
  const hasRealDbFile = dbExists && (!deps.fs?.existsSync || isCustomDbStub || fs.existsSync(dbPath));
  const useKeyring = version
    ? pm.compareSemver(version, '2.0.0') >= 0
    : !dbExists;
  const willInjectClassicDb = !useKeyring || hasRealDbFile;

  await writeDeviceChecked(hasAsyncInject && willInjectClassicDb);

  if (useKeyring) {
    const parallelTasks = [
      writeKeyringChecked(true),
      writeFilesChecked(),
      writeOnboardingChecked()
    ];
    if (hasRealDbFile) {
      parallelTasks.push(injectDbChecked(Boolean(account.deviceProfile && storagePath)));
    } else {
      outcomes.state_vscdb = { status: 'skipped' };
    }
    await Promise.allSettled(parallelTasks);
  } else {
    await injectDbChecked(Boolean(account.deviceProfile && storagePath));
    await Promise.allSettled([
      writeKeyringChecked(false),
      writeFilesChecked(),
      writeOnboardingChecked()
    ]);
  }

  if (!hasAsyncInject && account.deviceProfile?.macMachineId && hasRealDbFile && typeof sdb.writeServiceMachineId === 'function') {
    try {
      sdb.writeServiceMachineId(dbPath, account.deviceProfile.macMachineId, deps);
      touchedTargets.add('state_vscdb');
    } catch (err) {
      recordFailure('state_vscdb', err);
    }
  }

  return finalizeWriteOutcome();
}

/**
 * Compare two raw OS keyring secrets (Buffer on Win32 or UTF-8 string on POSIX).
 *
 * @param {Buffer | string | null | undefined} a
 * @param {Buffer | string | null | undefined} b
 * @returns {boolean}
 */
function rawSecretsEqual(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  if (Buffer.isBuffer(a) && Buffer.isBuffer(b)) return a.equals(b);
  return String(a) === String(b);
}

/**
 * Look up full stored token metadata matching `refreshToken` so mock keyring readers that return
 * `{ refreshToken, email }` only can still be restored cleanly via `writeToSystemKeyring*`.
 *
 * @param {string} refreshToken
 * @param {any} store
 * @returns {Record<string, any> | null}
 */
function findStoredTokenForRefreshToken(refreshToken, store) {
  if (!refreshToken || !store || typeof store.getAccountToken !== 'function') return null;
  try {
    const activeId = typeof store.getActiveAccounts === 'function' ? store.getActiveAccounts()?.agy : null;
    if (activeId) {
      const activeTok = store.getAccountToken(activeId);
      if (activeTok?.refreshToken === refreshToken) return activeTok;
    }
    if (typeof store.listAccounts === 'function') {
      for (const acc of store.listAccounts()) {
        const tok = store.getAccountToken(acc.id);
        if (tok?.refreshToken === refreshToken) return tok;
      }
    }
  } catch (_) {}
  return null;
}

/**
 * Transactional AGY CLI credential switch:
 * 1. Snapshots pre-switch system keyring (+ unified keyring when present) and isolated CLI credential file;
 * 2. Executes both writes concurrently and waits for both to settle (`Promise.allSettled`);
 * 3. Verifies read-back of keyring and CLI credential file;
 * 4. On any write or verification failure, restores and verifies the pre-switch state before throwing,
 *    attaching `rollbackFailed` + `inconsistentTargets` if rollback itself cannot restore consistency.
 *
 * @param {{
 *   credPayload: {
 *     accessToken: string,
 *     refreshToken: string,
 *     expiryTimestamp: number,
 *     email: string,
 *     idToken?: string | null
 *   },
 *   expectedRefreshToken: string,
 *   kr: Record<string, any>,
 *   fc: Record<string, any>,
 *   store: any,
 *   deps: Record<string, any>
 * }} params
 */
async function writeAndVerifyAgyCliCredentialsTransactional({
  credPayload,
  expectedRefreshToken,
  kr,
  fc,
  store,
  deps
}) {
  const isRealFileCredentials = !deps.fileCredentials || deps.fileCredentials === fileCredentials;
  const hasCustomFileScope = Boolean(deps.geminiDir || deps.home || deps.env);
  const trackDiskCliFile = isRealFileCredentials || hasCustomFileScope;
  const hasRawKeyringApi = typeof kr.readRawSystemKeyringDetailedAsync === 'function'
    && (typeof kr.writeRawSystemKeyringAsync === 'function' || typeof kr.writeRawSystemKeyring === 'function');
  const hasUnifiedSync = typeof kr.syncUnifiedAppKeyringAsync === 'function' || typeof kr.syncUnifiedAppKeyring === 'function';
  const unifiedAccountName = kr.UNIFIED_ACCOUNT || keyring.UNIFIED_ACCOUNT;

  /**
   * @param {Buffer | string | null | undefined} raw
   * @returns {{ refreshToken: string, email: string } | null}
   */
  const parseRawKeyringSecret = (raw) => {
    if (!raw) return null;
    if (Buffer.isBuffer(raw)) {
      const parseWin = kr.parseWin32CredentialBuffer || keyring.parseWin32CredentialBuffer;
      return parseWin(raw);
    }
    const parseText = kr.parseKeyringPayload || keyring.parseKeyringPayload;
    return parseText(String(raw));
  };

  /**
   * @param {Record<string, any>} readOpts
   * @returns {Promise<{
   *   status: 'found' | 'not_found' | 'unavailable',
   *   value: Record<string, any> | null,
   *   raw: Buffer | string | null,
   *   reason?: string
   * }>}
   */
  const readKeyringStateSafe = async (readOpts) => {
    if (hasRawKeyringApi) {
      const detail = await kr.readRawSystemKeyringDetailedAsync(readOpts);
      if (detail.status === 'unavailable') {
        return { status: 'unavailable', value: null, raw: null, reason: detail.reason };
      }
      if (detail.status === 'not_found' || !detail.raw) {
        return { status: 'not_found', value: null, raw: null };
      }
      return {
        status: 'found',
        value: parseRawKeyringSecret(detail.raw),
        raw: detail.raw
      };
    }

    try {
      const parsed = typeof kr.readFromSystemKeyringAsync === 'function'
        ? await kr.readFromSystemKeyringAsync(readOpts)
        : (typeof kr.readFromSystemKeyring === 'function' ? kr.readFromSystemKeyring(readOpts) : null);
      if (!parsed) {
        return { status: 'not_found', value: null, raw: null };
      }
      return { status: 'found', value: parsed, raw: null };
    } catch (err) {
      return {
        status: 'unavailable',
        value: null,
        raw: null,
        reason: err instanceof Error ? err.message : String(err)
      };
    }
  };

  // 1. Snapshot original CLI file + keyring state before performing any write.
  const fileSnapshot = trackDiskCliFile
    ? await fileCredentials.snapshotAgyCliCredentialsAsync(deps)
    : (typeof fc.snapshotAgyCliCredentialsAsync === 'function'
        ? await fc.snapshotAgyCliCredentialsAsync(deps)
        : null);

  const primaryBefore = await readKeyringStateSafe(deps);
  const primaryBeforeRt = String(primaryBefore.value?.refreshToken || '').trim();
  const matchedStoreToken = (!hasRawKeyringApi && primaryBefore.status === 'found' && primaryBeforeRt && !primaryBefore.value?.accessToken)
    ? findStoredTokenForRefreshToken(primaryBeforeRt, store)
    : null;
  const keyringSnapshot = {
    mode: hasRawKeyringApi ? /** @type {const} */ ('raw') : /** @type {const} */ ('parsed'),
    status: primaryBefore.status,
    raw: primaryBefore.raw,
    refreshToken: primaryBeforeRt,
    restoreValue: primaryBefore.value
      ? (matchedStoreToken ? { ...matchedStoreToken, ...primaryBefore.value } : { ...primaryBefore.value })
      : null,
    unifiedStatus: /** @type {'found' | 'not_found' | 'unavailable'} */ ('not_found'),
    unifiedRaw: /** @type {Buffer | string | null} */ (null),
    unifiedRefreshToken: ''
  };

  if (hasRawKeyringApi && hasUnifiedSync && primaryBefore.status !== 'unavailable') {
    const unifiedBefore = await readKeyringStateSafe({ ...deps, account: unifiedAccountName });
    keyringSnapshot.unifiedStatus = unifiedBefore.status;
    keyringSnapshot.unifiedRaw = unifiedBefore.raw;
    keyringSnapshot.unifiedRefreshToken = String(unifiedBefore.value?.refreshToken || '').trim();
  }

  let unifiedKeyringModified = false;
  const writeAgyOnlyFile = async () => {
    if (typeof fc.writeAgyCliCredentialsAsync === 'function') {
      await fc.writeAgyCliCredentialsAsync(credPayload, deps);
    } else if (typeof fc.writeAgyCliCredentials === 'function') {
      fc.writeAgyCliCredentials(credPayload, deps);
    } else if (typeof fc.writeFileCredentialsAsync === 'function') {
      await fc.writeFileCredentialsAsync(credPayload, { ...deps, syncAgyCli: true });
    } else {
      fc.writeFileCredentials(credPayload, { ...deps, syncAgyCli: true });
    }
  };

  const writeKeyringForAgy = async () => {
    if (typeof kr.syncUnifiedAppKeyringAsync === 'function') {
      try {
        const res = await kr.syncUnifiedAppKeyringAsync(credPayload, deps);
        if (res?.updated) unifiedKeyringModified = true;
      } catch (_) {}
    } else if (typeof kr.syncUnifiedAppKeyring === 'function') {
      try {
        const res = kr.syncUnifiedAppKeyring(credPayload, deps);
        if (res?.updated) unifiedKeyringModified = true;
      } catch (_) {}
    }
    if (typeof kr.writeToSystemKeyringAsync === 'function') {
      await kr.writeToSystemKeyringAsync(credPayload, deps);
    } else {
      kr.writeToSystemKeyring(credPayload, deps);
    }
  };

  // 2. Wait for BOTH writes to finish so no background write can race with rollback.
  const [keyringWriteOutcome, fileWriteOutcome] = await Promise.allSettled([
    writeKeyringForAgy(),
    writeAgyOnlyFile()
  ]);

  /** @type {Error | null} */
  let primaryError = null;
  if (keyringWriteOutcome.status === 'rejected') {
    primaryError = keyringWriteOutcome.reason instanceof Error
      ? keyringWriteOutcome.reason
      : new Error(String(keyringWriteOutcome.reason));
  } else if (fileWriteOutcome.status === 'rejected') {
    primaryError = fileWriteOutcome.reason instanceof Error
      ? fileWriteOutcome.reason
      : new Error(String(fileWriteOutcome.reason));
  } else {
    // 3. Verify read-back of keyring and CLI credential file.
    const storedKeyring = typeof kr.readFromSystemKeyringAsync === 'function'
      ? await kr.readFromSystemKeyringAsync(deps)
      : kr.readFromSystemKeyring(deps);
    if (!storedKeyring || storedKeyring.refreshToken !== expectedRefreshToken) {
      primaryError = new Error('Could not verify AGY CLI keyring credential write');
    } else if (isRealFileCredentials) {
      const storedFile = await fileCredentials.readAgyCliCredentialsAsync(deps).catch(() => null);
      if (!storedFile || storedFile.refreshToken !== expectedRefreshToken) {
        primaryError = new Error('Could not verify AGY CLI file credential write');
      }
    } else if (typeof fc.readAgyCliCredentialsAsync === 'function' || typeof fc.readAgyCliCredentials === 'function') {
      const storedFile = typeof fc.readAgyCliCredentialsAsync === 'function'
        ? await fc.readAgyCliCredentialsAsync(deps).catch(() => null)
        : (() => {
            try { return fc.readAgyCliCredentials(deps); } catch (_) { return null; }
          })();
      if (!storedFile || storedFile.refreshToken !== expectedRefreshToken) {
        primaryError = new Error('Could not verify AGY CLI file credential write');
      }
    }
  }

  if (!primaryError) {
    return;
  }

  // 4. Roll back any written credentials and verify original state.
  /** @type {Array<'keyring' | 'unified_keyring' | 'cli_file'>} */
  const inconsistentTargets = [];
  /** @type {Record<string, string>} */
  const rollbackErrors = {};

  const rollbackAndVerifyKeyring = async () => {
    const wrotePrimaryKeyring = keyringWriteOutcome.status === 'fulfilled';
    try {
      if (keyringSnapshot.status === 'unavailable') {
        if (wrotePrimaryKeyring) {
          throw new Error('System keyring was unreadable before switch and could not be restored safely');
        }
      } else if (keyringSnapshot.status === 'found') {
        let needsRestoreWrite = wrotePrimaryKeyring;
        if (!needsRestoreWrite) {
          const current = await readKeyringStateSafe(deps);
          const intact = keyringSnapshot.mode === 'raw' && keyringSnapshot.raw !== null && current.raw !== null
            ? (current.status === 'found' && rawSecretsEqual(current.raw, keyringSnapshot.raw))
            : (current.status === 'found' && Boolean(keyringSnapshot.refreshToken && current.value?.refreshToken === keyringSnapshot.refreshToken));
          needsRestoreWrite = !intact;
        }

        if (needsRestoreWrite) {
          if (keyringSnapshot.mode === 'raw' && keyringSnapshot.raw !== null) {
            if (typeof kr.writeRawSystemKeyringAsync === 'function') {
              await kr.writeRawSystemKeyringAsync(keyringSnapshot.raw, deps);
            } else {
              kr.writeRawSystemKeyring(keyringSnapshot.raw, deps);
            }
          } else if (keyringSnapshot.restoreValue) {
            if (typeof kr.writeToSystemKeyringAsync === 'function') {
              await kr.writeToSystemKeyringAsync(keyringSnapshot.restoreValue, deps);
            } else {
              kr.writeToSystemKeyring(keyringSnapshot.restoreValue, deps);
            }
          } else {
            throw new Error('Missing pre-switch keyring snapshot payload');
          }
        }

        const after = await readKeyringStateSafe(deps);
        const verified = keyringSnapshot.refreshToken
          ? (after.status === 'found' && after.value?.refreshToken === keyringSnapshot.refreshToken)
          : (keyringSnapshot.mode === 'raw' && keyringSnapshot.raw !== null && after.status === 'found' && rawSecretsEqual(after.raw, keyringSnapshot.raw));
        if (!verified) {
          throw new Error('Could not verify restored system keyring credential');
        }
      } else {
        // Pre-switch status === 'not_found'
        let needsDelete = wrotePrimaryKeyring;
        if (!needsDelete) {
          const current = await readKeyringStateSafe(deps);
          needsDelete = current.status !== 'not_found';
        }
        if (needsDelete) {
          if (typeof kr.deleteFromSystemKeyringAsync === 'function') {
            await kr.deleteFromSystemKeyringAsync(deps);
          } else if (typeof kr.deleteFromSystemKeyring === 'function') {
            kr.deleteFromSystemKeyring(deps);
          } else {
            throw new Error('System keyring delete operation is unavailable for rollback');
          }
        }
        const after = await readKeyringStateSafe(deps);
        if (after.status !== 'not_found') {
          throw new Error('Could not verify removal of newly written system keyring credential');
        }
      }
    } catch (err) {
      inconsistentTargets.push('keyring');
      rollbackErrors.keyring = err instanceof Error ? err.message : String(err);
    }

    if (unifiedKeyringModified && hasRawKeyringApi) {
      const unifiedOpts = { ...deps, account: unifiedAccountName };
      try {
        if (keyringSnapshot.unifiedStatus === 'found' && keyringSnapshot.unifiedRaw !== null) {
          if (typeof kr.writeRawSystemKeyringAsync === 'function') {
            await kr.writeRawSystemKeyringAsync(keyringSnapshot.unifiedRaw, unifiedOpts);
          } else {
            kr.writeRawSystemKeyring(keyringSnapshot.unifiedRaw, unifiedOpts);
          }
          const afterUnified = await readKeyringStateSafe(unifiedOpts);
          const verifiedUnified = keyringSnapshot.unifiedRefreshToken
            ? (afterUnified.status === 'found' && afterUnified.value?.refreshToken === keyringSnapshot.unifiedRefreshToken)
            : (afterUnified.status === 'found' && rawSecretsEqual(afterUnified.raw, keyringSnapshot.unifiedRaw));
          if (!verifiedUnified) {
            throw new Error('Could not verify restored unified keyring credential');
          }
        }
      } catch (err) {
        inconsistentTargets.push('unified_keyring');
        rollbackErrors.unified_keyring = err instanceof Error ? err.message : String(err);
      }
    }
  };

  const rollbackAndVerifyCliFile = async () => {
    if (!fileSnapshot) return;
    try {
      if (trackDiskCliFile) {
        await fileCredentials.restoreAgyCliCredentialsAsync(fileSnapshot, deps);
      } else if (typeof fc.restoreAgyCliCredentialsAsync === 'function') {
        await fc.restoreAgyCliCredentialsAsync(fileSnapshot, deps);
      }
    } catch (err) {
      inconsistentTargets.push('cli_file');
      rollbackErrors.cli_file = err instanceof Error ? err.message : String(err);
    }
  };

  await Promise.all([
    rollbackAndVerifyKeyring(),
    rollbackAndVerifyCliFile()
  ]);

  if (inconsistentTargets.length > 0) {
    const targetLabels = inconsistentTargets.map((targetId) => {
      if (targetId === 'keyring') return 'system keyring (gemini:antigravity)';
      if (targetId === 'unified_keyring') return 'unified keyring (gemini:antigravity-unified)';
      if (targetId === 'cli_file') {
        return fileSnapshot?.filePath
          ? `AGY CLI credential file (${fileSnapshot.filePath})`
          : 'AGY CLI credential file';
      }
      return targetId;
    });
    const rollbackErr = /** @type {Error & Record<string, any>} */ (new Error(
      `${primaryError.message}. Rollback failed for ${targetLabels.join(' and ')}; active account and written credentials may be inconsistent.`
    ));
    rollbackErr.code = 'AGY_SWITCH_ROLLBACK_FAILED';
    rollbackErr.rollbackFailed = true;
    rollbackErr.inconsistentTargets = inconsistentTargets;
    rollbackErr.cliFilePath = fileSnapshot?.filePath || '';
    rollbackErr.primaryMessage = primaryError.message;
    rollbackErr.rollbackErrors = rollbackErrors;
    rollbackErr.cause = primaryError;
    throw rollbackErr;
  }

  throw primaryError;
}

/**
 * Read-only pre-switch target, executable, process-tree, version, and unified-session plan resolver.
 * Executes ZERO side effects (no token refresh, no device profile generation, no process signals, no writes)
 * so pre-switch identity verification and in-memory backup can abort cleanly before any mutation.
 *
 * @param {{
 *   targetClient?: string | null,
 *   forceRestart?: boolean,
 *   deps?: Record<string, any>
 * }} [params]
 */
async function resolveSwitchPlanAsync({ targetClient = 'auto', forceRestart = false, deps = {} } = {}) {
  const pm = deps.processManager || processManager;
  const normalizedTarget = String(targetClient || 'auto').trim().toLowerCase();

  if (normalizedTarget === 'agy') {
    return {
      kind: /** @type {const} */ ('agy'),
      normalizedTarget,
      isIde: false,
      effectiveTarget: /** @type {'classic' | 'ide' | null} */ (null),
      activeSlot: /** @type {const} */ ('agy'),
      activeExePath: null,
      activeArgs: [],
      runningUserDataDir: null,
      running: false,
      detectedVersion: null,
      stdinBridgeLs: false,
      unifiedMarkers: { markerExists: false, scopeExists: false },
      unifiedClassicSession: false,
      requiresUnifiedEntry: false,
      willFullRestart: false,
      preRestartInstances: [],
      snapshotDeps: deps,
      credDeps: deps
    };
  }

  if (normalizedTarget === 'acp' || normalizedTarget === 'plugin' || normalizedTarget === 'ide-plugin') {
    return {
      kind: /** @type {const} */ ('acp'),
      normalizedTarget,
      isIde: false,
      effectiveTarget: /** @type {'classic' | 'ide' | null} */ (null),
      activeSlot: /** @type {const} */ ('acp'),
      activeExePath: null,
      activeArgs: [],
      runningUserDataDir: null,
      running: false,
      detectedVersion: null,
      stdinBridgeLs: false,
      unifiedMarkers: { markerExists: false, scopeExists: false },
      unifiedClassicSession: false,
      requiresUnifiedEntry: false,
      willFullRestart: false,
      preRestartInstances: [],
      snapshotDeps: deps,
      credDeps: deps
    };
  }

  const explicitTarget = normalizedTarget === 'ide' ? 'ide' : (normalizedTarget === 'classic' ? 'classic' : null);
  const initialProcs = !deps.listProcesses
    ? (typeof pm.listProcessesAsync === 'function'
        ? await pm.listProcessesAsync(deps)
        : (typeof pm.listProcesses === 'function' ? pm.listProcesses(deps) : null))
    : null;
  const snapshotDeps = initialProcs ? { ...deps, listProcesses: () => initialProcs } : deps;

  /** @param {string | null} t */
  const resolveExe = async (t) => (typeof pm.getAntigravityExecutablePathAsync === 'function'
    ? await pm.getAntigravityExecutablePathAsync(t, snapshotDeps)
    : pm.getAntigravityExecutablePath(t, snapshotDeps));

  const classicRunning = pm.isAntigravityRunning(null, snapshotDeps);
  const ideRunning = pm.isAntigravityRunning('ide', snapshotDeps);
  if (
    !explicitTarget
    && !classicRunning
    && !ideRunning
    && typeof pm.isProcessRunningByName === 'function'
    && pm.isProcessRunningByName('agy_acp_server', snapshotDeps)
  ) {
    return {
      kind: /** @type {const} */ ('acp'),
      normalizedTarget,
      isIde: false,
      effectiveTarget: /** @type {'classic' | 'ide' | null} */ (null),
      activeSlot: /** @type {const} */ ('acp'),
      activeExePath: null,
      activeArgs: [],
      runningUserDataDir: null,
      running: false,
      detectedVersion: null,
      stdinBridgeLs: false,
      unifiedMarkers: { markerExists: false, scopeExists: false },
      unifiedClassicSession: false,
      requiresUnifiedEntry: false,
      willFullRestart: false,
      preRestartInstances: [],
      snapshotDeps,
      credDeps: deps
    };
  }

  /** @type {boolean} */
  let isIde;
  /** @type {'classic' | 'ide' | null} */
  let effectiveTarget;
  /** @type {string | null} */
  let activeExePath;

  if (explicitTarget === 'ide') {
    isIde = true;
    effectiveTarget = 'ide';
    activeExePath = await resolveExe('ide');
  } else if (explicitTarget === 'classic') {
    isIde = false;
    effectiveTarget = 'classic';
    activeExePath = await resolveExe('classic');
  } else if (classicRunning) {
    isIde = false;
    effectiveTarget = null;
    activeExePath = await resolveExe(null);
  } else if (ideRunning) {
    isIde = true;
    effectiveTarget = 'ide';
    activeExePath = await resolveExe('ide');
  } else {
    const classicExe = await resolveExe('classic');
    const ideExe = classicExe ? null : await resolveExe('ide');
    ({ isIde, effectiveTarget } = resolveEffectiveTarget(null, {
      classicRunning: false,
      ideRunning: false,
      hasClassicExe: Boolean(classicExe),
      ideExePath: ideExe
    }));
    activeExePath = isIde ? ideExe : classicExe;
  }

  const procsForDesc = initialProcs || (typeof deps.listProcesses === 'function' ? await deps.listProcesses() : []);
  const preRestartInstances = typeof pm.describeDesktopInstances === 'function' && Array.isArray(procsForDesc)
    ? pm.describeDesktopInstances(isIde ? 'ide' : 'classic', procsForDesc, { platform: deps.platform || process.platform }).instances
    : [];

  const activeArgs = pm.getArgsFromRunningProcess(effectiveTarget, snapshotDeps);
  let runningUserDataDir = null;
  if (preRestartInstances.length === 1 && preRestartInstances[0].userDataDir) {
    runningUserDataDir = preRestartInstances[0].userDataDir;
  } else if (preRestartInstances.length <= 1 && typeof pm.getUserDataDirFromProcess === 'function') {
    runningUserDataDir = pm.getUserDataDirFromProcess(effectiveTarget, snapshotDeps);
  }
  const running = effectiveTarget === 'ide'
    ? ideRunning
    : (effectiveTarget === 'classic' ? classicRunning : pm.isAntigravityRunning(effectiveTarget, snapshotDeps));
  const credDeps = {
    ...deps,
    ...(runningUserDataDir ? { userDataDir: runningUserDataDir } : {}),
    ...(activeExePath ? { executablePath: activeExePath } : {})
  };

  let detectedVersion = null;
  if (activeExePath) {
    try {
      detectedVersion = typeof pm.detectAntigravityVersionAsync === 'function'
        ? await pm.detectAntigravityVersionAsync(activeExePath)
        : (typeof pm.detectAntigravityVersion === 'function' ? pm.detectAntigravityVersion(activeExePath) : null);
    } catch (_) {}
  }

  const stdinBridgeLs = typeof pm.hasStdinBridgeLanguageServer === 'function'
    ? Boolean(pm.hasStdinBridgeLanguageServer(effectiveTarget, snapshotDeps))
    : false;
  const unifiedMarkers = !isIde
    ? await detectUnifiedClassicSessionMarkersAsync(credDeps)
    : { markerExists: false, scopeExists: false };
  const compareVer = typeof pm.compareSemver === 'function' ? pm.compareSemver : processManager.compareSemver;
  // Only `~/.gemini/antigravity-unified-session` (`markerExists`) tells Antigravity 2.40+'s
  // `slottedTokenStorage` to read `gemini:antigravity-unified`; `<dataDir>/credential-user-scope`
  // is created for all signed-in sessions (legacy and unified alike) via `authstore.UserScope`.
  const requiresUnifiedEntry = Boolean(
    !isIde
    && unifiedMarkers.markerExists
    && (!detectedVersion || compareVer(detectedVersion, '2.40.0') >= 0)
  );
  const unifiedClassicSession = !isIde && requiresUnifiedClassicFullRestart(
    effectiveTarget,
    isIde,
    detectedVersion,
    unifiedMarkers.markerExists,
    unifiedMarkers.scopeExists
  );
  const willFullRestart = Boolean(
    !running
    || forceRestart
    || deps.forceRestart
    || stdinBridgeLs
    || unifiedClassicSession
  );

  return {
    kind: /** @type {const} */ ('desktop'),
    normalizedTarget,
    isIde,
    effectiveTarget,
    activeSlot: /** @type {'classic' | 'ide'} */ (isIde ? 'ide' : 'classic'),
    activeExePath,
    activeArgs,
    runningUserDataDir,
    running,
    detectedVersion,
    stdinBridgeLs,
    unifiedMarkers,
    unifiedClassicSession,
    requiresUnifiedEntry,
    willFullRestart,
    preRestartInstances,
    snapshotDeps,
    credDeps
  };
}

/**
 * Switch account for Classic, IDE, AGY CLI, ACP, or Auto.
 *
 * @param {{
 *   account: Record<string, any>,
 *   tokenData: Record<string, any>,
 *   targetClient?: string | null,
 *   forceRestart?: boolean,
 *   plan?: Awaited<ReturnType<typeof resolveSwitchPlanAsync>>,
 *   store: {
 *     upsertAccount: (meta: any, token?: any) => any,
 *     saveAccountToken: (id: string, token: any) => boolean,
 *     setActiveAccount: (target: 'classic' | 'ide' | 'agy' | 'acp', id: string) => any,
 *     saveOriginalDeviceProfileIfMissing: (profile: any) => any
 *   },
 *   deps?: Record<string, any>
 * }} params
 */
async function switchAccount({ account, tokenData, targetClient = 'auto', forceRestart = false, plan: providedPlan, store, deps = {} }) {
  const oauthApi = deps.oauth || oauth;
  const pm = deps.processManager || processManager;
  const kr = deps.keyring || keyring;
  const fc = deps.fileCredentials || fileCredentials;
  const dp = deps.deviceProfile || deviceProfile;

  // 1. Read-only target, executable, process-tree, version, and unified-session plan resolution first
  const plan = providedPlan || await resolveSwitchPlanAsync({ targetClient, forceRestart, deps });

  // 1b. Pre-flight unified keyring check BEFORE token refresh / device profile / closing Antigravity!
  if (plan.kind === 'desktop' && !plan.isIde && plan.requiresUnifiedEntry) {
    if (typeof kr.readRawSystemKeyringDetailedAsync === 'function') {
      const unifiedAccountName = kr.UNIFIED_ACCOUNT || keyring.UNIFIED_ACCOUNT;
      const unifiedPrecheck = await kr.readRawSystemKeyringDetailedAsync({
        ...plan.credDeps,
        account: unifiedAccountName
      });
      if (unifiedPrecheck.status === 'unavailable') {
        const err = new Error(unifiedPrecheck.reason || 'Unable to read unified system keyring entry before switch');
        /** @type {any} */ (err).code = 'KEYRING_UNAVAILABLE';
        /** @type {any} */ (err).stage = 'precheck';
        throw err;
      }
      if (unifiedPrecheck.status === 'not_found' || !unifiedPrecheck.raw) {
        const err = new Error(
          'Antigravity unified keyring credential is missing; please sign in once in Antigravity to establish the unified session before switching'
        );
        /** @type {any} */ (err).code = 'UNIFIED_KEYRING_NOT_FOUND';
        /** @type {any} */ (err).stage = 'precheck';
        throw err;
      }
    }
  }

  // 2. Refresh token after pre-flight checks succeed
  const freshToken = await oauthApi.ensureFreshToken(tokenData, {
    fetch: deps.fetch,
    env: deps.env,
    signal: deps.signal,
    nowSec: deps.nowSec
  });
  if (
    freshToken.accessToken !== tokenData.accessToken
    || freshToken.refreshToken !== tokenData.refreshToken
    || freshToken.oauthClientKey !== tokenData.oauthClientKey
  ) {
    store.saveAccountToken(account.id, freshToken);
  }

  let activeAccount = account;
  /**
   * Ensure device profile isolation + backup original device profile from the effective target.
   * @param {'classic' | 'ide' | null} profileTarget
   * @param {Record<string, any>} profileDeps
   */
  const ensureDeviceProfile = async (profileTarget, profileDeps) => {
    if (activeAccount.deviceProfile) return;
    try {
      const candidates = profileTarget === 'ide' ? ['ide', 'classic'] : ['classic', 'ide'];
      for (const candidate of candidates) {
        const storagePath = dp.getStoragePath(candidate, profileDeps);
        const original = typeof dp.readDeviceProfileAsync === 'function'
          ? await dp.readDeviceProfileAsync(storagePath)
          : dp.readDeviceProfile(storagePath);
        if (original) {
          store.saveOriginalDeviceProfileIfMissing(original);
          break;
        }
      }
    } catch (_) {}
    const generated = dp.generateDeviceProfile();
    activeAccount = store.upsertAccount({ ...activeAccount, deviceProfile: generated }) || { ...activeAccount, deviceProfile: generated };
  };

  // 3a. AGY CLI target (Antigravity-Manager v5.0.7 PR #4251, Fixes #4240)
  if (plan.kind === 'agy') {
    await ensureDeviceProfile('classic', deps);
    const credPayload = {
      accessToken: freshToken.accessToken,
      refreshToken: freshToken.refreshToken,
      expiryTimestamp: freshToken.expiryTimestamp,
      email: activeAccount.email,
      idToken: freshToken.idToken
    };
    await writeAndVerifyAgyCliCredentialsTransactional({
      credPayload,
      expectedRefreshToken: freshToken.refreshToken,
      kr,
      fc,
      store,
      deps
    });
    store.setActiveAccount('agy', activeAccount.id);
    await syncWslFileCredentialsAsync(credPayload, { ...deps, targetClient: 'agy', syncAgyCli: true }).catch(() => 0);
    return { ok: true, target: 'agy', mode: 'cli', accountId: activeAccount.id };
  }

  const runAcpSwitch = async () => {
    await ensureDeviceProfile('classic', deps);
    const acpKeyringOpts = { ...deps, account: kr.ACP_ACCOUNT };
    const acpKeyringPayload = {
      accessToken: freshToken.accessToken,
      refreshToken: freshToken.refreshToken,
      expiryTimestamp: freshToken.expiryTimestamp,
      email: activeAccount.email,
      idToken: freshToken.idToken
    };
    const acpFilePayload = {
      ...acpKeyringPayload,
      projectId: freshToken.projectId
    };
    await Promise.all([
      (typeof kr.writeToSystemKeyringAsync === 'function'
        ? kr.writeToSystemKeyringAsync(acpKeyringPayload, acpKeyringOpts)
        : Promise.resolve().then(() => kr.writeToSystemKeyring(acpKeyringPayload, acpKeyringOpts))
      ).catch(() => {}),
      typeof fc.writeAcpCredentialsAsync === 'function'
        ? fc.writeAcpCredentialsAsync(acpFilePayload, deps)
        : Promise.resolve().then(() => fc.writeAcpCredentials(acpFilePayload, deps))
    ]);

    const killedAcp = typeof pm.killAcpServersAsync === 'function'
      ? await pm.killAcpServersAsync(deps)
      : pm.killAcpServers(deps);
    store.setActiveAccount('acp', activeAccount.id);
    await syncWslFileCredentialsAsync(acpFilePayload, deps).catch(() => 0);
    return { ok: true, target: 'acp', mode: 'acp', restartedProcesses: killedAcp, accountId: activeAccount.id };
  };

  // 3b. ACP IDE Plugin target
  if (plan.kind === 'acp') {
    return await runAcpSwitch();
  }

  // 3c. Desktop Classic / IDE target
  const {
    isIde,
    effectiveTarget,
    activeSlot,
    activeExePath,
    activeArgs,
    runningUserDataDir,
    running,
    detectedVersion,
    stdinBridgeLs,
    unifiedClassicSession,
    requiresUnifiedEntry,
    preRestartInstances,
    snapshotDeps,
    credDeps: planCredDeps
  } = plan;
  const credDeps = {
    ...planCredDeps,
    ...deps,
    ...(runningUserDataDir ? { userDataDir: runningUserDataDir } : {}),
    ...(activeExePath ? { executablePath: activeExePath } : {})
  };

  await ensureDeviceProfile(activeSlot, credDeps);

  let hotSwitched = false;
  let launched = false;
  /** @type {any} */
  let launchHandle = null;
  let agyCliFilesSynced = false;
  /** @type {string[]} */
  let touchedTargets = [];

  if (running && !forceRestart && !deps.forceRestart && !stdinBridgeLs && !unifiedClassicSession) {
    try {
      const hotApply = await applyAccountCredentialsAsync(activeAccount, freshToken, {
        isIde,
        effectiveTarget,
        activeExePath,
        detectedVersion,
        requiresUnifiedEntry,
        deps: credDeps
      });
      touchedTargets = Array.isArray(hotApply?.touchedTargets) ? hotApply.touchedTargets : [];
      const previousLsPids = typeof pm.getLanguageServerPids === 'function'
        ? pm.getLanguageServerPids(effectiveTarget, snapshotDeps)
        : [];
      const killedLs = typeof pm.killLanguageServerAsync === 'function'
        ? await pm.killLanguageServerAsync(effectiveTarget, snapshotDeps)
        : pm.killLanguageServer(effectiveTarget, snapshotDeps);
      if (killedLs > 0) {
        const respawned = await pm.waitForLanguageServerRespawn(
          effectiveTarget,
          deps.respawnTimeoutMs || 15_000,
          { ...deps, excludePids: previousLsPids }
        );
        if (respawned) {
          hotSwitched = true;
          launched = true;
          agyCliFilesSynced = Boolean(hotApply?.filesSynced);
        }
      }
    } catch (_) {
      hotSwitched = false;
    }
  }

  if (!hotSwitched) {
    if (running) {
      if (!deps.allowDuringUpdater && typeof pm.isAntigravityUpdaterRunning === 'function' && pm.isAntigravityUpdaterRunning(snapshotDeps)) {
        const updaterErr = new Error('Antigravity updater is currently running; deferring desktop restart to avoid interrupting update');
        /** @type {any} */ (updaterErr).code = 'ANTIGRAVITY_UPDATER_RUNNING';
        /** @type {any} */ (updaterErr).stage = 'close';
        throw updaterErr;
      }
      const targetInstance = deps.targetInstance || (preRestartInstances.length === 1 ? preRestartInstances[0] : null);
      await pm.closeAntigravity(20, effectiveTarget, {
        ...deps,
        ...(targetInstance ? { targetInstance } : {})
      });
      if (typeof deps.onAfterCloseVerifySnapshot === 'function') {
        await deps.onAfterCloseVerifySnapshot();
      }
    }
    try {
      const restartApply = await applyAccountCredentialsAsync(activeAccount, freshToken, {
        isIde,
        effectiveTarget,
        activeExePath,
        detectedVersion,
        requiresUnifiedEntry,
        deps: credDeps
      });
      agyCliFilesSynced = Boolean(restartApply?.filesSynced);
      touchedTargets = Array.isArray(restartApply?.touchedTargets) ? restartApply.touchedTargets : touchedTargets;
    } catch (writeErr) {
      if (Array.isArray(/** @type {any} */ (writeErr)?.touchedTargets)) {
        touchedTargets = /** @type {any} */ (writeErr).touchedTargets;
      }
      if (typeof deps.onAfterWriteSettled === 'function') {
        await deps.onAfterWriteSettled(touchedTargets, writeErr);
      }
      /** @type {any} */ (writeErr).stage = 'write';
      /** @type {any} */ (writeErr).desktopClosed = Boolean(running);
      throw writeErr;
    }

    if (typeof deps.onAfterWriteSettled === 'function') {
      await deps.onAfterWriteSettled(touchedTargets, null);
    }

    try {
      launchHandle = pm.startAntigravity(effectiveTarget, activeExePath, activeArgs, deps) || null;
      const immediateSpawnErr = launchHandle?.getSpawnError?.();
      if (immediateSpawnErr) {
        throw immediateSpawnErr;
      }
      launched = true;
    } catch (error) {
      if (running || /** @type {any} */ (error)?.code !== 'EXECUTABLE_NOT_FOUND') {
        /** @type {any} */ (error).stage = 'launch';
        /** @type {any} */ (error).desktopClosed = Boolean(running);
        /** @type {any} */ (error).touchedTargets = touchedTargets;
        throw error;
      }
    }
  } else if (typeof deps.onAfterWriteSettled === 'function') {
    await deps.onAfterWriteSettled(touchedTargets, null);
  }

  const mode = hotSwitched ? 'hot' : (running ? 'restart' : 'offline');
  // Full desktop restarts (and service-managed switches setting `deferActiveCommit`) NEVER commit
  // `setActiveAccount` inside `switcher.js`; commit happens in `index.js` only after live desktop identity verification!
  const shouldCommitNow = !deps.deferActiveCommit && mode !== 'restart';
  if (shouldCommitNow) {
    store.setActiveAccount(activeSlot, activeAccount.id);
    if (deps.syncAgyCli && agyCliFilesSynced) {
      store.setActiveAccount('agy', activeAccount.id);
    }
  }
  const wslSyncPromise = syncWslFileCredentialsAsync({
    accessToken: freshToken.accessToken,
    refreshToken: freshToken.refreshToken,
    expiryTimestamp: freshToken.expiryTimestamp,
    email: activeAccount.email,
    idToken: freshToken.idToken,
    isGcpTos: freshToken.isGcpTos,
    projectId: freshToken.projectId,
    oauthClientKey: freshToken.oauthClientKey
  }, { ...deps, targetClient: activeSlot, syncAgyCli: Boolean(deps.syncAgyCli) }).catch(() => 0);
  if (deps.execWsl || deps.execWslReload || deps.awaitWslSync) {
    await wslSyncPromise;
  } else {
    void wslSyncPromise;
  }
  return {
    ok: true,
    target: activeSlot,
    mode,
    launched,
    launchHandle,
    agyCliFilesSynced,
    touchedTargets,
    runningUserDataDir,
    activeExePath,
    preRestartInstances,
    accountId: activeAccount.id
  };
}

/**
 * Parse `wsl.exe --list --running --quiet` stdout (UTF-16LE or UTF-8).
 * @param {Buffer | string | null | undefined} stdout
 * @returns {string[]}
 */
function parseRunningWslDistros(stdout) {
  if (!stdout) return [];
  const buf = Buffer.isBuffer(stdout) ? stdout : Buffer.from(String(stdout), 'utf8');
  if (buf.length === 0) return [];
  const text = buf.length >= 2 && buf.length % 2 === 0 && buf.includes(0)
    ? buf.toString('utf16le')
    : buf.toString('utf8');
  const clean = text.replace(/^\uFEFF/, '');
  /** @type {string[]} */
  const out = [];
  for (const line of clean.split(/\r?\n/)) {
    const name = line.replace(/[\s\0]+/g, ' ').trim();
    if (name && !out.includes(name)) out.push(name);
  }
  return out;
}

/**
 * Extract the WSL distribution name from a Windows UNC path (`\\wsl.localhost\<distro>\...`
 * or `\\wsl$\<distro>\...`, including `\\?\UNC\...` verbatim prefixes).
 * Matches Antigravity-Manager `wsl_sync.rs::extract_wsl_distro`.
 *
 * @param {string | null | undefined} rawPath
 * @returns {string | null}
 */
function extractWslDistro(rawPath) {
  const normalized = String(rawPath || '').replace(/\//g, '\\');
  const unc = normalized.startsWith('\\\\?\\UNC\\')
    ? `\\\\${normalized.slice('\\\\?\\UNC\\'.length)}`
    : normalized;
  for (const host of ['\\\\wsl.localhost\\', '\\\\wsl$\\']) {
    if (unc.toLowerCase().startsWith(host.toLowerCase())) {
      const rest = unc.slice(host.length);
      const distro = rest.split('\\')[0] || '';
      if (distro) return distro;
    }
  }
  return null;
}

/**
 * Determine whether a Linux `/proc/<pid>/comm` process name is the `agy` CLI binary.
 * Matches Antigravity-Manager v5.0.7 PR #4251 (`wsl_sync.rs::is_agy_target_process`).
 *
 * @param {string} processName
 * @returns {boolean}
 */
function isAgyTargetProcess(processName) {
  return processName === 'agy';
}

/**
 * Build `wsl.exe` args to reload ONLY `agy` processes inside a WSL distro using exact `/proc/<pid>/comm`
 * matching instead of `pkill -f` full command-line matching (v5.0.7 PR #4251, Fixes #4240).
 *
 * @param {string} distro
 * @returns {string[]}
 */
function buildWslAgyReloadArgs(distro) {
  const script = 'for p in /proc/[0-9]*/comm; do [ "$(cat "$p" 2>/dev/null)" = agy ] || continue; pid=${p%/comm}; kill -TERM "${pid##*/}" 2>/dev/null || true; done; true';
  return ['-d', distro, '--', 'sh', '-c', script];
}

/**
 * Build `wsl.exe` args to reload Antigravity language_server processes inside a WSL distro.
 *
 * @param {string} distro
 * @returns {string[]}
 */
function buildWslLanguageServerReloadArgs(distro) {
  return [
    '-d',
    distro,
    '--',
    'sh',
    '-c',
    "pkill -TERM -f '([Aa]ntigravity|\\.[a]ntigravity-server|\\.[v]scode-server.*([Aa]ntigravity|[Gg]emini)).*(language_server|[/ ]agy($|[[:space:]]))' 2>/dev/null || true"
  ];
}

/**
 * Aggregate per-home WSL write outcomes by distribution (case-insensitive) and return ONLY
 * distributions where EVERY targeted home synced successfully (v5.0.7 PR #4251, Fixes #4240).
 *
 * @param {string[]} homes
 * @param {boolean[]} writeResults
 * @returns {string[]}
 */
function resolveWslReloadDistros(homes, writeResults) {
  /** @type {Map<string, boolean>} */
  const distroWritten = new Map();
  /** @type {Array<[string, string]>} */
  const distroDisplay = [];
  const len = Math.min(Array.isArray(homes) ? homes.length : 0, Array.isArray(writeResults) ? writeResults.length : 0);
  for (let i = 0; i < len; i += 1) {
    const distro = extractWslDistro(homes[i]);
    if (!distro) continue;
    const key = distro.toLowerCase();
    const prev = distroWritten.has(key) ? distroWritten.get(key) === true : true;
    distroWritten.set(key, prev && Boolean(writeResults[i]));
    if (!distroDisplay.some(([k]) => k === key)) {
      distroDisplay.push([key, distro]);
    }
  }
  return distroDisplay
    .filter(([key]) => distroWritten.get(key) === true)
    .map(([, distro]) => distro);
}

/**
 * Discover user home directories inside currently running WSL distributions on Windows
 * (never wakes stopped distros; bounded by 2s `wsl.exe` timeout).
 *
 * @param {{
 *   platform?: NodeJS.Platform,
 *   fs?: typeof fs,
 *   execWsl?: () => Promise<Buffer | string>
 * }} [deps]
 * @returns {Promise<Array<{ distro: string, homeDir: string, geminiDir: string, hasGeminiDir: boolean }>>}
 */
async function discoverRunningWslHomesAsync(deps = {}) {
  const platform = deps.platform || process.platform;
  if (platform !== 'win32') return [];
  const fsApi = deps.fs || fs;

  /** @type {string[]} */
  let distros;
  try {
    const rawOut = typeof deps.execWsl === 'function'
      ? await deps.execWsl()
      : await new Promise((resolve) => {
          execFile('wsl.exe', ['--list', '--running', '--quiet'], { encoding: 'buffer', timeout: 2000, windowsHide: true }, (err, stdout) => {
            if (err) resolve(Buffer.alloc(0));
            else resolve(stdout || Buffer.alloc(0));
          });
        });
    distros = parseRunningWslDistros(rawOut);
  } catch (_) {
    return [];
  }

  /** @type {Array<{ distro: string, homeDir: string, geminiDir: string, hasGeminiDir: boolean }>} */
  const discovered = [];
  for (const distro of distros) {
    const roots = [`\\\\wsl.localhost\\${distro}`, `\\\\wsl$\\${distro}`];
    for (const root of roots) {
      let rootHit = false;

      const rootHome = path.win32.join(root, 'root');
      const rootGemini = path.win32.join(rootHome, '.gemini');
      try {
        if (fsApi.existsSync(rootGemini) && fsApi.statSync(rootGemini).isDirectory()) {
          discovered.push({ distro, homeDir: rootHome, geminiDir: rootGemini, hasGeminiDir: true });
          rootHit = true;
        }
      } catch (_) {}

      const homeBase = path.win32.join(root, 'home');
      try {
        if (fsApi.existsSync(homeBase) && fsApi.statSync(homeBase).isDirectory()) {
          rootHit = true;
          for (const entry of fsApi.readdirSync(homeBase, { withFileTypes: true })) {
            if (!entry?.isDirectory?.()) continue;
            if (!entry.name || entry.name.startsWith('.') || entry.name === 'lost+found') continue;
            const userHome = path.win32.join(homeBase, entry.name);
            const userGemini = path.win32.join(userHome, '.gemini');
            let hasGeminiDir = false;
            try {
              hasGeminiDir = Boolean(fsApi.existsSync(userGemini) && fsApi.statSync(userGemini).isDirectory());
            } catch (_) {}
            discovered.push({ distro, homeDir: userHome, geminiDir: userGemini, hasGeminiDir });
          }
        }
      } catch (_) {}

      if (rootHit) break;
    }
  }
  return discovered;
}

/**
 * Sync fallback credentials to already-existing `.gemini` directories inside running WSL distros
 * (both `/root/.gemini` and `/home/<user>/.gemini`, Fixes #4032, #4122, #4240).
 *
 * When `targetClient === 'agy'` (v5.0.7 PR #4251):
 * - Writes ONLY `<wslHome>/.gemini/antigravity-cli/antigravity-oauth-token` (isolating Classic/Hub shared files);
 * - Skips WSL `state.vscdb` injection;
 * - Sends reload signal ONLY to `agy` processes (by `/proc/<pid>/comm`) in distros where EVERY home write succeeded.
 *
 * @param {{
 *   accessToken: string,
 *   refreshToken: string,
 *   expiryTimestamp: number,
 *   email?: string,
 *   idToken?: string | null,
 *   isGcpTos?: boolean,
 *   projectId?: string | null,
 *   oauthClientKey?: string | null
 * }} tokenData
 * @param {{
 *   platform?: NodeJS.Platform,
 *   targetClient?: string | null,
 *   targetIde?: string | null,
 *   syncAgyCli?: boolean,
 *   skipWslDbSync?: boolean,
 *   sqlite?: any,
 *   createBackup?: boolean,
 *   fileCredentials?: typeof fileCredentials,
 *   stateDb?: typeof stateDb,
 *   fs?: typeof fs,
 *   execWsl?: () => Promise<Buffer | string>,
 *   execWslReload?: (distro: string, args: string[]) => Promise<unknown> | unknown
 * }} [deps]
 */
async function syncWslFileCredentialsAsync(tokenData, deps = {}) {
  const platform = deps.platform || process.platform;
  if (platform !== 'win32') return 0;
  const fsApi = deps.fs || fs;
  const fc = deps.fileCredentials || fileCredentials;
  const agyOnly = !agySwitchSyncsSharedFile(deps.targetClient ?? deps.targetIde);

  const homes = await discoverRunningWslHomesAsync(deps);
  const targets = homes.filter((h) => h.hasGeminiDir);
  if (targets.length === 0) return 0;

  let syncedCount = 0;
  /** @type {string[]} */
  const attemptedHomes = [];
  /** @type {boolean[]} */
  const writeResults = [];

  for (const target of targets) {
    attemptedHomes.push(target.homeDir);
    let wroteOk = false;
    try {
      if (agyOnly) {
        if (typeof fc.writeAgyCliTokenToDirAsync === 'function') {
          await fc.writeAgyCliTokenToDirAsync(target.geminiDir, tokenData);
        } else if (typeof fc.writeAgyCliCredentialsAsync === 'function') {
          await fc.writeAgyCliCredentialsAsync(tokenData, { ...deps, geminiDir: target.geminiDir });
        } else if (typeof fc.writeAgyCliCredentials === 'function') {
          fc.writeAgyCliCredentials(tokenData, { ...deps, geminiDir: target.geminiDir });
        } else if (typeof fc.writeFileCredentialsAsync === 'function') {
          await fc.writeFileCredentialsAsync(tokenData, { ...deps, geminiDir: target.geminiDir, syncAgyCli: true });
        } else {
          fc.writeFileCredentials(tokenData, { ...deps, geminiDir: target.geminiDir, syncAgyCli: true });
        }
      } else if (typeof fc.writeFileCredentialsAsync === 'function') {
        await fc.writeFileCredentialsAsync(tokenData, { ...deps, geminiDir: target.geminiDir, syncAgyCli: Boolean(deps.syncAgyCli) });
      } else {
        fc.writeFileCredentials(tokenData, { ...deps, geminiDir: target.geminiDir, syncAgyCli: Boolean(deps.syncAgyCli) });
      }
      wroteOk = true;
      syncedCount += 1;
    } catch (_) {}
    writeResults.push(wroteOk);

    // Non-agy switches also inject into existing WSL IDE state.vscdb files (skipped on agyOnly per v5.0.7 PR #4251)
    if (!agyOnly && !deps.skipWslDbSync && (!deps.execWsl || deps.stateDb)) {
      const sdb = deps.stateDb || stateDb;
      const wslCandidateDbs = [
        path.win32.join(target.homeDir, '.vscode-server', 'data', 'User', 'globalStorage', 'state.vscdb'),
        path.win32.join(target.homeDir, '.antigravity-server', 'data', 'User', 'globalStorage', 'state.vscdb'),
        path.win32.join(target.homeDir, '.config', 'Antigravity', 'User', 'globalStorage', 'state.vscdb'),
        path.win32.join(target.homeDir, '.config', 'Antigravity IDE', 'User', 'globalStorage', 'state.vscdb')
      ];
      for (const dbPath of wslCandidateDbs) {
        try {
          if (!fsApi.existsSync(dbPath)) continue;
          const payload = {
            accessToken: tokenData.accessToken,
            refreshToken: tokenData.refreshToken,
            expiry: tokenData.expiryTimestamp,
            email: tokenData.email || '',
            isGcpTos: tokenData.isGcpTos,
            projectId: tokenData.projectId,
            idToken: tokenData.idToken,
            oauthClientKey: tokenData.oauthClientKey
          };
          if (typeof sdb.injectTokenToDbAsync === 'function') {
            await sdb.injectTokenToDbAsync(dbPath, payload, deps);
          } else if (typeof sdb.injectTokenToDb === 'function') {
            sdb.injectTokenToDb(dbPath, payload, deps);
          }
        } catch (_) {}
      }
    }
  }

  // Reload ONLY distros where every targeted home synced successfully (v5.0.7 PR #4251)
  const reloadDistros = resolveWslReloadDistros(attemptedHomes, writeResults);
  const canRunRealReload = typeof deps.execWslReload !== 'function' && typeof deps.execWsl !== 'function';
  if (reloadDistros.length > 0 && (typeof deps.execWslReload === 'function' || canRunRealReload)) {
    for (const distro of reloadDistros) {
      const args = agyOnly
        ? buildWslAgyReloadArgs(distro)
        : buildWslLanguageServerReloadArgs(distro);
      try {
        if (typeof deps.execWslReload === 'function') {
          await deps.execWslReload(distro, args);
        } else {
          await new Promise((resolve) => {
            execFile('wsl.exe', args, { timeout: 3000, windowsHide: true }, () => resolve(undefined));
          });
        }
      } catch (_) {}
    }
  }

  return syncedCount;
}

/**
 * Score and pick the best available account (supports automatic quota scoring and custom weight priority).
 * @param {Array<Record<string, any>>} accounts
 * @param {Parameters<typeof autoSwitch.selectReplacementAccount>[1]} [options]
 */
function pickBestAccount(accounts, options) {
  if (!options) {
    return autoSwitch.selectReplacementAccount(accounts, { skipExhaustedCheck: true });
  }
  return autoSwitch.selectReplacementAccount(accounts, options);
}

module.exports = {
  agySwitchSyncsSharedFile,
  applyAccountCredentials,
  applyAccountCredentialsAsync,
  buildWslAgyReloadArgs,
  buildWslLanguageServerReloadArgs,
  detectUnifiedClassicSessionMarkersAsync,
  discoverRunningWslHomesAsync,
  extractWslDistro,
  isAgyTargetProcess,
  parseRunningWslDistros,
  pickBestAccount,
  requiresUnifiedClassicFullRestart,
  resolveEffectiveTarget,
  resolveSwitchPlanAsync,
  resolveWslReloadDistros,
  switchAccount,
  syncWslFileCredentialsAsync
};
