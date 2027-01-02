// @ts-check
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const stateDb = require('./stateDb');
const { renameAtomicAsync, renameAtomicSync } = require('./winFs');

/**
 * Generate a fresh VS Code / Antigravity device fingerprint profile matching device.rs.
 * @returns {{ machineId: string, macMachineId: string, devDeviceId: string, sqmId: string }}
 */
function generateDeviceProfile() {
  return {
    machineId: `auth0|user_${crypto.randomBytes(16).toString('hex')}`,
    macMachineId: crypto.randomUUID(),
    devDeviceId: crypto.randomUUID(),
    sqmId: `{${crypto.randomUUID().toUpperCase()}}`
  };
}

/**
 * Resolve storage.json path matching device.rs (PR #4142: multi-install & fresh-dir resolution).
 * Explicit `classic` or `ide` stays strictly isolated; unspecified (`null`) prefers Classic
 * then falls back to IDE installs when Classic is absent or uninitialized.
 *
 * @param {string | null} [targetIde]
 * @param {{ platform?: NodeJS.Platform, home?: string, env?: NodeJS.ProcessEnv, userDataDir?: string | null, executablePath?: string | null }} [deps]
 */
function getStoragePath(targetIde = null, deps = {}) {
  const platform = deps.platform || process.platform;
  const pathApi = platform === 'win32' ? path.win32 : path;

  if (targetIde === 'classic' || targetIde === 'ide') {
    const dbCandidates = stateDb.getAllCandidateDbPaths(targetIde, deps);
    const storageCandidates = dbCandidates.map((p) => pathApi.join(pathApi.dirname(p), 'storage.json'));
    for (const p of storageCandidates) {
      if (fs.existsSync(p)) return p;
    }
    for (const p of storageCandidates) {
      const appDir = pathApi.dirname(pathApi.dirname(pathApi.dirname(p)));
      if (fs.existsSync(appDir)) return p;
    }
    return storageCandidates[0] || '';
  }

  // Unspecified target: first check userDataDir / portable executable path from process context
  const directCandidates = [];
  if (deps.userDataDir) {
    directCandidates.push(pathApi.join(deps.userDataDir, 'User', 'globalStorage', 'storage.json'));
  }
  if (deps.executablePath) {
    directCandidates.push(pathApi.join(pathApi.dirname(deps.executablePath), 'data', 'user-data', 'User', 'globalStorage', 'storage.json'));
  }
  for (const p of directCandidates) {
    if (fs.existsSync(p)) return p;
  }

  const noOverrideDeps = { ...deps, userDataDir: null, executablePath: null };
  const classicCandidates = stateDb.getAllCandidateDbPaths('classic', noOverrideDeps)
    .map((p) => pathApi.join(pathApi.dirname(p), 'storage.json'));
  const ideCandidates = stateDb.getAllCandidateDbPaths('ide', noOverrideDeps)
    .map((p) => pathApi.join(pathApi.dirname(p), 'storage.json'));

  // Pass 1: prefer existing storage.json on disk (Classic first, then IDE)
  for (const p of [...classicCandidates, ...ideCandidates]) {
    if (fs.existsSync(p)) return p;
  }
  // Pass 2: fresh install whose app root dir already exists
  for (const p of [...classicCandidates, ...ideCandidates]) {
    const appDir = pathApi.dirname(pathApi.dirname(pathApi.dirname(p)));
    if (fs.existsSync(appDir)) return p;
  }
  return directCandidates[0] || classicCandidates[0] || '';
}

/**
 * @param {string} storagePath
 * @returns {{ machineId: string, macMachineId: string, devDeviceId: string, sqmId: string } | null}
 */
function readDeviceProfile(storagePath) {
  try {
    if (!storagePath || !fs.existsSync(storagePath)) return null;
    const rawText = fs.readFileSync(storagePath, 'utf8').replace(/^\uFEFF/, '');
    if (!rawText.trim()) return null;
    const json = JSON.parse(rawText);
    const telemetry = json?.telemetry && typeof json.telemetry === 'object' ? json.telemetry : {};
    const machineId = String(telemetry.machineId || json['telemetry.machineId'] || '').trim();
    const macMachineId = String(telemetry.macMachineId || json['telemetry.macMachineId'] || '').trim();
    const devDeviceId = String(telemetry.devDeviceId || json['telemetry.devDeviceId'] || '').trim();
    const sqmId = String(telemetry.sqmId || json['telemetry.sqmId'] || '').trim();
    if (!machineId && !macMachineId && !devDeviceId && !sqmId) return null;
    return { machineId, macMachineId, devDeviceId, sqmId };
  } catch (_) {
    return null;
  }
}

/**
 * Write profile into storage.json (both nested telemetry object and flat keys)
 * and sync `storage.serviceMachineId` to sibling state.vscdb if present.
 *
 * @param {string} storagePath
 * @param {{ machineId: string, macMachineId: string, devDeviceId: string, sqmId: string }} profile
 * @param {{ sqlite?: any, skipDbSync?: boolean }} [deps]
 */
function writeDeviceProfile(storagePath, profile, deps = {}) {
  if (!storagePath) throw new Error('storage.json path is empty');
  let json = {};
  if (fs.existsSync(storagePath)) {
    const rawText = fs.readFileSync(storagePath, 'utf8').replace(/^\uFEFF/, '');
    json = rawText.trim() ? JSON.parse(rawText) : {};
    if (!json || typeof json !== 'object' || Array.isArray(json)) {
      throw new Error('storage.json top-level is not an object');
    }
  } else {
    fs.mkdirSync(path.dirname(storagePath), { recursive: true });
  }

  if (!json.telemetry || typeof json.telemetry !== 'object' || Array.isArray(json.telemetry)) {
    json.telemetry = {};
  }
  json.telemetry.machineId = profile.machineId;
  json.telemetry.macMachineId = profile.macMachineId;
  json.telemetry.devDeviceId = profile.devDeviceId;
  json.telemetry.sqmId = profile.sqmId;

  json['telemetry.machineId'] = profile.machineId;
  json['telemetry.macMachineId'] = profile.macMachineId;
  json['telemetry.devDeviceId'] = profile.devDeviceId;
  json['telemetry.sqmId'] = profile.sqmId;
  if (profile.devDeviceId) {
    json['storage.serviceMachineId'] = profile.devDeviceId;
  }

  const tempPath = `${storagePath}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(tempPath, `${JSON.stringify(json, null, 2)}\n`, 'utf8');
    renameAtomicSync(tempPath, storagePath);
  } catch (error) {
    try { fs.unlinkSync(tempPath); } catch (_) {}
    throw error;
  }

  if (!deps.skipDbSync) {
    const siblingDb = path.join(path.dirname(storagePath), 'state.vscdb');
    if (fs.existsSync(siblingDb) && profile.devDeviceId) {
      try {
        stateDb.writeItemTableValue(siblingDb, 'storage.serviceMachineId', profile.devDeviceId, deps);
      } catch (_) {}
    }
  }
}

/**
 * @param {string} storagePath
 * @returns {Promise<{ machineId: string, macMachineId: string, devDeviceId: string, sqmId: string } | null>}
 */
async function readDeviceProfileAsync(storagePath) {
  try {
    if (!storagePath) return null;
    const rawText = (await fs.promises.readFile(storagePath, 'utf8')).replace(/^\uFEFF/, '');
    if (!rawText.trim()) return null;
    const json = JSON.parse(rawText);
    const telemetry = json?.telemetry && typeof json.telemetry === 'object' ? json.telemetry : {};
    const machineId = String(telemetry.machineId || json['telemetry.machineId'] || '').trim();
    const macMachineId = String(telemetry.macMachineId || json['telemetry.macMachineId'] || '').trim();
    const devDeviceId = String(telemetry.devDeviceId || json['telemetry.devDeviceId'] || '').trim();
    const sqmId = String(telemetry.sqmId || json['telemetry.sqmId'] || '').trim();
    if (!machineId && !macMachineId && !devDeviceId && !sqmId) return null;
    return { machineId, macMachineId, devDeviceId, sqmId };
  } catch (_) {
    return null;
  }
}

/**
 * Async variant of `writeDeviceProfile` using non-blocking file I/O.
 *
 * @param {string} storagePath
 * @param {{ machineId: string, macMachineId: string, devDeviceId: string, sqmId: string }} profile
 * @param {{ sqlite?: any, skipDbSync?: boolean }} [deps]
 */
async function writeDeviceProfileAsync(storagePath, profile, deps = {}) {
  if (!storagePath) throw new Error('storage.json path is empty');
  let json = {};
  let exists = false;
  try {
    const rawText = (await fs.promises.readFile(storagePath, 'utf8')).replace(/^\uFEFF/, '');
    exists = true;
    json = rawText.trim() ? JSON.parse(rawText) : {};
    if (!json || typeof json !== 'object' || Array.isArray(json)) {
      throw new Error('storage.json top-level is not an object');
    }
  } catch (error) {
    if (/** @type {any} */ (error)?.code !== 'ENOENT') throw error;
  }
  if (!exists) {
    await fs.promises.mkdir(path.dirname(storagePath), { recursive: true });
  }

  if (!json.telemetry || typeof json.telemetry !== 'object' || Array.isArray(json.telemetry)) {
    json.telemetry = {};
  }
  json.telemetry.machineId = profile.machineId;
  json.telemetry.macMachineId = profile.macMachineId;
  json.telemetry.devDeviceId = profile.devDeviceId;
  json.telemetry.sqmId = profile.sqmId;

  json['telemetry.machineId'] = profile.machineId;
  json['telemetry.macMachineId'] = profile.macMachineId;
  json['telemetry.devDeviceId'] = profile.devDeviceId;
  json['telemetry.sqmId'] = profile.sqmId;
  if (profile.devDeviceId) {
    json['storage.serviceMachineId'] = profile.devDeviceId;
  }

  const tempPath = `${storagePath}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    await fs.promises.writeFile(tempPath, `${JSON.stringify(json, null, 2)}\n`, 'utf8');
    await renameAtomicAsync(tempPath, storagePath);
  } catch (error) {
    try { await fs.promises.unlink(tempPath); } catch (_) {}
    throw error;
  }

  if (!deps.skipDbSync && profile.devDeviceId) {
    const siblingDb = path.join(path.dirname(storagePath), 'state.vscdb');
    try {
      await fs.promises.access(siblingDb);
      stateDb.writeItemTableValue(siblingDb, 'storage.serviceMachineId', profile.devDeviceId, deps);
    } catch (_) {}
  }
}

/**
 * Resolve default storage path across Classic & IDE for backup/restore.
 * @param {string | null} [targetIde]
 * @param {{ platform?: NodeJS.Platform, home?: string, env?: NodeJS.ProcessEnv }} [deps]
 */
function defaultStoragePath(targetIde = null, deps = {}) {
  return getStoragePath(targetIde, {
    platform: deps.platform || process.platform,
    home: deps.home || os.homedir(),
    env: deps.env || process.env
  });
}

/**
 * Resolve candidate app_storage.json paths matching device.rs (Fixes #4026).
 * @param {string | null} [targetIde]
 * @param {{ platform?: NodeJS.Platform, home?: string, env?: NodeJS.ProcessEnv, userDataDir?: string | null, executablePath?: string | null }} [deps]
 * @returns {string[]}
 */
function getAppStorageCandidatePaths(targetIde = null, deps = {}) {
  const platform = deps.platform || process.platform;
  const pathApi = platform === 'win32' ? path.win32 : path;
  const dbPaths = stateDb.getAllCandidateDbPaths(targetIde, deps);
  const appStoragePaths = dbPaths.map((p) => (
    pathApi.join(pathApi.dirname(pathApi.dirname(pathApi.dirname(p))), 'app_storage.json')
  ));
  return [...new Set(appStoragePaths)];
}

/**
 * Sync onboarding & terms-acceptance state in already-existing `app_storage.json` files (Fixes #4026).
 * Never creates new `app_storage.json` files when missing.
 *
 * @param {string | null | undefined} targetIde
 * @param {string} email
 * @param {boolean} isGcpTos
 * @param {{ platform?: NodeJS.Platform, home?: string, env?: NodeJS.ProcessEnv, userDataDir?: string | null, executablePath?: string | null, fs?: typeof fs }} [deps]
 */
function syncClassicAppStorageOnboarding(targetIde, email, isGcpTos, deps = {}) {
  const fsApi = deps.fs || fs;
  const cleanEmail = String(email || '').trim();
  if (!cleanEmail) return 0;
  const tosStr = isGcpTos ? 'true' : 'false';
  let updated = 0;

  for (const appStoragePath of getAppStorageCandidatePaths(targetIde || null, deps)) {
    try {
      if (!fsApi.existsSync(appStoragePath)) continue;
      const raw = fsApi.readFileSync(appStoragePath, 'utf8').replace(/^\uFEFF/, '');
      const parsed = raw.trim() ? JSON.parse(raw) : {};
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue;
      parsed['agy.onboarding.lastLoginUsername'] = cleanEmail;
      parsed['agy.onboarding.lastLoginIsGcpTos'] = tosStr;
      parsed['jetski.onboarding.lastLoginUsername'] = cleanEmail;
      parsed['jetski.onboarding.lastLoginIsGcpTos'] = tosStr;
      parsed['ide-install-wizard-shown'] = 'true';

      const tempPath = `${appStoragePath}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      try {
        fsApi.writeFileSync(tempPath, `${JSON.stringify(parsed, null, 2)}\n`, 'utf8');
        renameAtomicSync(tempPath, appStoragePath);
        updated += 1;
      } catch (err) {
        try { fsApi.unlinkSync(tempPath); } catch (_) {}
        throw err;
      }
    } catch (_) {}
  }
  return updated;
}

/**
 * Async variant of `syncClassicAppStorageOnboarding`.
 *
 * @param {string | null | undefined} targetIde
 * @param {string} email
 * @param {boolean} isGcpTos
 * @param {{ platform?: NodeJS.Platform, home?: string, env?: NodeJS.ProcessEnv, userDataDir?: string | null, executablePath?: string | null, fs?: typeof fs }} [deps]
 */
async function syncClassicAppStorageOnboardingAsync(targetIde, email, isGcpTos, deps = {}) {
  if (deps.fs) {
    return syncClassicAppStorageOnboarding(targetIde, email, isGcpTos, deps);
  }
  const cleanEmail = String(email || '').trim();
  if (!cleanEmail) return 0;
  const tosStr = isGcpTos ? 'true' : 'false';
  let updated = 0;

  for (const appStoragePath of getAppStorageCandidatePaths(targetIde || null, deps)) {
    try {
      const raw = (await fs.promises.readFile(appStoragePath, 'utf8')).replace(/^\uFEFF/, '');
      const parsed = raw.trim() ? JSON.parse(raw) : {};
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue;
      parsed['agy.onboarding.lastLoginUsername'] = cleanEmail;
      parsed['agy.onboarding.lastLoginIsGcpTos'] = tosStr;
      parsed['jetski.onboarding.lastLoginUsername'] = cleanEmail;
      parsed['jetski.onboarding.lastLoginIsGcpTos'] = tosStr;
      parsed['ide-install-wizard-shown'] = 'true';

      const tempPath = `${appStoragePath}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      try {
        await fs.promises.writeFile(tempPath, `${JSON.stringify(parsed, null, 2)}\n`, 'utf8');
        await renameAtomicAsync(tempPath, appStoragePath);
        updated += 1;
      } catch (err) {
        try { await fs.promises.unlink(tempPath); } catch (_) {}
        throw err;
      }
    } catch (_) {}
  }
  return updated;
}

module.exports = {
  defaultStoragePath,
  generateDeviceProfile,
  getAppStorageCandidatePaths,
  getStoragePath,
  readDeviceProfile,
  readDeviceProfileAsync,
  syncClassicAppStorageOnboarding,
  syncClassicAppStorageOnboardingAsync,
  writeDeviceProfile,
  writeDeviceProfileAsync
};
