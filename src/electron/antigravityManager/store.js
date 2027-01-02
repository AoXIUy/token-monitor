// @ts-check
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { renameAtomicSync } = require('./winFs');
const oauth = require('./oauth');
const { normalizeSubscriptionTier } = require('../../shared/antigravityManagerProtocol');
const {
  DEFAULT_ACCOUNT_WEIGHT,
  VALID_AUTO_SWITCH_SCOPES,
  VALID_SELECTION_MODES,
  normalizeAccountWeight
} = require('./autoSwitch');
const {
  DEFAULT_AUTO_RESUME_PROMPT,
  normalizeAutoResumePrompt
} = require('./taskResume');

const DEFAULT_CONFIG = Object.freeze({
  startupRefresh: false,
  autoRefresh: false,
  refreshIntervalMinutes: 10,
  refreshConcurrency: 5,
  refreshSlideDelaySecs: 0.2,
  syncToHub: true,
  defaultSwitchTarget: 'auto',
  autoSwitchEnabled: false,
  autoSwitchScope: 'primary',
  autoSwitchThresholdPercent: 0,
  selectionMode: 'auto',
  autoSwitchCooldownSeconds: 180,
  autoResumeEnabled: true,
  autoResumePrompt: DEFAULT_AUTO_RESUME_PROMPT,
  hideClaudeGptQuota: false,
  autoBanProbeOnQuota: false,
  customExecutablePaths: { classic: '', ide: '', cli: '' }
});

const VALID_SWITCH_TARGETS = new Set(['auto', 'classic', 'ide', 'agy', 'acp']);
const MAX_AUTO_SWITCH_HISTORY = 20;

/**
 * @param {unknown} raw
 * @returns {Record<string, any> | null}
 */
function sanitizeAutoSwitchRecord(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const src = /** @type {Record<string, any>} */ (raw);
  const at = nonNegativeTimestamp(src.at);
  if (at <= 0) return null;
  const resumedConversations = Array.isArray(src.resumedConversations)
    ? src.resumedConversations.map((id) => String(id || '').trim()).filter(Boolean).slice(0, 10)
    : [];
  const VALID_INCONSISTENT_TARGETS = new Set(['keyring', 'unified_keyring', 'cli_file']);
  const VALID_SWITCH_RECORD_STATUSES = new Set([
    'verified',
    'backup_blocked',
    'write_failed',
    'launch_failed',
    'needs_login',
    'wrong_account',
    'unconfirmed',
    'restored',
    'restore_failed'
  ]);
  const inconsistentTargets = Array.isArray(src.inconsistentTargets)
    ? [...new Set(src.inconsistentTargets.map((item) => String(item || '').trim()).filter((item) => VALID_INCONSISTENT_TARGETS.has(item)))]
    : [];
  const cleanStatus = typeof src.status === 'string' && VALID_SWITCH_RECORD_STATUSES.has(src.status.trim())
    ? src.status.trim()
    : '';
  const cleanReasonCode = typeof src.reasonCode === 'string' && /^[a-z0-9_]{1,64}$/i.test(src.reasonCode.trim())
    ? src.reasonCode.trim()
    : '';
  return {
    at,
    fromEmail: typeof src.fromEmail === 'string' ? src.fromEmail.trim().toLowerCase().slice(0, 256) : '',
    toEmail: typeof src.toEmail === 'string' ? src.toEmail.trim().slice(0, 256) : '',
    target: typeof src.target === 'string' ? src.target.trim().slice(0, 32) : '',
    mode: typeof src.mode === 'string' ? src.mode.trim().slice(0, 32) : '',
    triggerLabel: typeof src.triggerLabel === 'string' ? src.triggerLabel.trim().slice(0, 256) : '',
    ok: src.ok === true,
    ...(cleanStatus ? { status: cleanStatus } : {}),
    ...(cleanReasonCode ? { reasonCode: cleanReasonCode } : {}),
    ...(src.autoSwitchPaused === true ? { autoSwitchPaused: true } : {}),
    ...(typeof src.resumedCount === 'number' && Number.isFinite(src.resumedCount)
      ? { resumedCount: Math.max(0, Math.round(src.resumedCount)), resumedConversations }
      : {}),
    ...(typeof src.resumeError === 'string' && src.resumeError.trim()
      ? { resumeError: src.resumeError.trim().slice(0, 512) }
      : {}),
    ...(typeof src.error === 'string' && src.error.trim()
      ? { error: src.error.trim().slice(0, 512) }
      : {}),
    ...(src.rollbackFailed === true
      ? {
          rollbackFailed: true,
          inconsistentTargets,
          ...(typeof src.primaryError === 'string' && src.primaryError.trim()
            ? { primaryError: src.primaryError.trim().slice(0, 512) }
            : {}),
          ...(src.autoSwitchPaused === true ? { autoSwitchPaused: true } : {})
        }
      : {})
  };
}

/**
 * @param {string} email
 * @returns {string}
 */
function accountKeyForEmail(email) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) return '';
  return `sha256:${crypto.createHash('sha256').update('antigravity').update('\0').update(normalized).update('\0').digest('hex')}`;
}

/**
 * @param {string} filePath
 * @param {unknown} fallback
 */
function readJsonSafe(filePath, fallback) {
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) return fallback;
    return JSON.parse(raw);
  } catch (_) {
    return fallback;
  }
}

/**
 * @param {string} filePath
 * @param {unknown} value
 * @param {boolean} [privateMode]
 */
function writeJsonAtomic(filePath, value, privateMode = false) {
  try {
    if (fs.lstatSync(filePath).isSymbolicLink()) {
      throw new Error(`Refusing to overwrite symlinked file: ${filePath}`);
    }
  } catch (error) {
    if (/** @type {any} */ (error)?.code !== 'ENOENT') throw error;
  }
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true, ...(privateMode && process.platform !== 'win32' ? { mode: 0o700 } : {}) });
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  const payload = `${JSON.stringify(value, null, 2)}\n`;
  try {
    fs.writeFileSync(tempPath, payload, {
      encoding: 'utf8',
      ...(privateMode && process.platform !== 'win32' ? { mode: 0o600 } : {})
    });
    renameAtomicSync(tempPath, filePath);
    if (privateMode && process.platform !== 'win32') {
      try { fs.chmodSync(filePath, 0o600); } catch (_) {}
    }
  } catch (error) {
    try { fs.unlinkSync(tempPath); } catch (_) {}
    throw error;
  }
}

/**
 * @param {Record<string, any>} raw
 */
function normalizeConfig(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const intervalRaw = Number(src.refreshIntervalMinutes);
  const concurrencyRaw = Number(src.refreshConcurrency);
  const slideRaw = Number(src.refreshSlideDelaySecs);
  const targetRaw = typeof src.defaultSwitchTarget === 'string' ? src.defaultSwitchTarget.trim().toLowerCase() : 'auto';
  const scopeRaw = typeof src.autoSwitchScope === 'string' ? src.autoSwitchScope.trim().toLowerCase() : 'primary';
  const thresholdRaw = Number(src.autoSwitchThresholdPercent);
  const modeRaw = typeof src.selectionMode === 'string' ? src.selectionMode.trim().toLowerCase() : 'auto';
  const cooldownRaw = Number(src.autoSwitchCooldownSeconds);
  const customPathsRaw = src.customExecutablePaths && typeof src.customExecutablePaths === 'object' ? src.customExecutablePaths : {};

  return {
    startupRefresh: src.startupRefresh === true,
    autoRefresh: src.autoRefresh === true,
    refreshIntervalMinutes: Number.isFinite(intervalRaw) ? Math.max(1, Math.min(1440, Math.round(intervalRaw))) : DEFAULT_CONFIG.refreshIntervalMinutes,
    refreshConcurrency: Number.isFinite(concurrencyRaw) ? Math.max(1, Math.min(20, Math.round(concurrencyRaw))) : DEFAULT_CONFIG.refreshConcurrency,
    refreshSlideDelaySecs: Number.isFinite(slideRaw) ? Math.max(0, Math.min(10, Math.round(slideRaw * 100) / 100)) : DEFAULT_CONFIG.refreshSlideDelaySecs,
    syncToHub: src.syncToHub !== false,
    defaultSwitchTarget: VALID_SWITCH_TARGETS.has(targetRaw) ? targetRaw : 'auto',
    autoSwitchEnabled: src.autoSwitchEnabled === true,
    autoSwitchScope: VALID_AUTO_SWITCH_SCOPES.has(scopeRaw) ? scopeRaw : DEFAULT_CONFIG.autoSwitchScope,
    autoSwitchThresholdPercent: Number.isFinite(thresholdRaw) ? Math.max(0, Math.min(50, Math.round(thresholdRaw))) : DEFAULT_CONFIG.autoSwitchThresholdPercent,
    selectionMode: VALID_SELECTION_MODES.has(modeRaw) ? modeRaw : DEFAULT_CONFIG.selectionMode,
    autoSwitchCooldownSeconds: Number.isFinite(cooldownRaw) ? Math.max(30, Math.min(3600, Math.round(cooldownRaw))) : DEFAULT_CONFIG.autoSwitchCooldownSeconds,
    autoResumeEnabled: src.autoResumeEnabled !== false,
    autoResumePrompt: normalizeAutoResumePrompt(src.autoResumePrompt, DEFAULT_CONFIG.autoResumePrompt),
    hideClaudeGptQuota: src.hideClaudeGptQuota === true,
    autoBanProbeOnQuota: src.autoBanProbeOnQuota === true,
    customExecutablePaths: {
      classic: typeof customPathsRaw.classic === 'string' ? customPathsRaw.classic.trim() : '',
      ide: typeof customPathsRaw.ide === 'string' ? customPathsRaw.ide.trim() : '',
      cli: typeof customPathsRaw.cli === 'string' ? customPathsRaw.cli.trim() : ''
    }
  };
}

/**
 * @param {Record<string, any>} raw
 */
function sanitizeTokenRecord(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const refreshToken = String(raw.refreshToken || raw.refresh_token || '').trim();
  const accessToken = String(raw.accessToken || raw.access_token || '').trim();
  if (!refreshToken && !accessToken) return null;
  const expiresInRaw = Number(raw.expiresIn ?? raw.expires_in);
  const expiryRaw = Number(raw.expiryTimestamp ?? raw.expiry_timestamp);
  const nowSec = Math.floor(Date.now() / 1000);
  const expiryTimestamp = Number.isFinite(expiryRaw) && expiryRaw > 0
    ? (expiryRaw > 10_000_000_000 ? Math.floor(expiryRaw / 1000) : Math.floor(expiryRaw))
    : (Number.isFinite(expiresInRaw) && expiresInRaw > 0 ? nowSec + Math.floor(expiresInRaw) : 0);

  const rawChannels = raw.channelTokens ?? raw.channel_tokens;
  const channelTokens = oauth.cloneChannelTokensMap(rawChannels);

  return {
    accessToken,
    refreshToken,
    expiresIn: Number.isFinite(expiresInRaw) && expiresInRaw > 0 ? Math.floor(expiresInRaw) : 3599,
    expiryTimestamp,
    tokenType: String(raw.tokenType || raw.token_type || '').trim() || 'Bearer',
    email: typeof raw.email === 'string' ? raw.email.trim().toLowerCase() : '',
    projectId: typeof raw.projectId === 'string'
      ? raw.projectId.trim()
      : (typeof raw.project_id === 'string' ? raw.project_id.trim() : ''),
    idToken: typeof raw.idToken === 'string'
      ? raw.idToken.trim()
      : (typeof raw.id_token === 'string' ? raw.id_token.trim() : ''),
    isGcpTos: raw.isGcpTos === true || raw.is_gcp_tos === true,
    oauthClientKey: typeof raw.oauthClientKey === 'string'
      ? raw.oauthClientKey.trim()
      : (typeof raw.oauth_client_key === 'string' ? raw.oauth_client_key.trim() : ''),
    ...(channelTokens ? { channelTokens } : {})
  };
}

/**
 * Deep clone a sanitized token record so callers cannot mutate in-memory store maps.
 * @param {NonNullable<ReturnType<typeof sanitizeTokenRecord>> | null | undefined} token
 */
function cloneTokenRecord(token) {
  if (!token) return null;
  const channelTokens = oauth.cloneChannelTokensMap(token.channelTokens);
  return {
    ...token,
    ...(channelTokens ? { channelTokens } : {})
  };
}

/**
 * Structural equality for compare-before-commit token refresh checks.
 * @param {Record<string, any> | null | undefined} a
 * @param {Record<string, any> | null | undefined} b
 * @returns {boolean}
 */
function tokenRecordsEqual(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  if (
    a.accessToken !== b.accessToken
    || a.refreshToken !== b.refreshToken
    || Number(a.expiresIn || 0) !== Number(b.expiresIn || 0)
    || Number(a.expiryTimestamp || 0) !== Number(b.expiryTimestamp || 0)
    || (a.tokenType || 'Bearer') !== (b.tokenType || 'Bearer')
    || (a.email || '') !== (b.email || '')
    || (a.projectId || '') !== (b.projectId || '')
    || (a.idToken || '') !== (b.idToken || '')
    || Boolean(a.isGcpTos) !== Boolean(b.isGcpTos)
    || (a.oauthClientKey || '') !== (b.oauthClientKey || '')
  ) {
    return false;
  }
  const chA = a.channelTokens && typeof a.channelTokens === 'object' ? a.channelTokens : null;
  const chB = b.channelTokens && typeof b.channelTokens === 'object' ? b.channelTokens : null;
  if (!chA && !chB) return true;
  if (!chA || !chB) return false;
  const keysA = Object.keys(chA).sort();
  const keysB = Object.keys(chB).sort();
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i += 1) {
    const k = keysA[i];
    if (k !== keysB[i]) return false;
    const va = chA[k];
    const vb = chB[k];
    if (
      !va || !vb
      || va.accessToken !== vb.accessToken
      || va.refreshToken !== vb.refreshToken
      || Number(va.expiresIn || 0) !== Number(vb.expiresIn || 0)
      || Number(va.expiryTimestamp || 0) !== Number(vb.expiryTimestamp || 0)
      || (va.tokenType || 'Bearer') !== (vb.tokenType || 'Bearer')
      || Boolean(va.isGcpTos) !== Boolean(vb.isGcpTos)
      || (va.idToken || '') !== (vb.idToken || '')
    ) {
      return false;
    }
  }
  return true;
}

/**
 * @param {unknown} value
 * @returns {number | null}
 */
function optionalPositiveNumber(value) {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return null;
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : null;
}

/**
 * @param {unknown} value
 * @returns {number}
 */
function nonNegativeTimestamp(value) {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return 0;
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

/**
 * @param {Record<string, any>} raw
 */
function sanitizeAccountMeta(raw) {
  const email = String(raw?.email || '').trim().toLowerCase();
  const id = String(raw?.id || '').trim() || `agm-${crypto.randomUUID()}`;
  const quota = raw?.quota && typeof raw.quota === 'object' ? raw.quota : null;
  const subscriptionTier = normalizeSubscriptionTier(
    raw?.subscriptionTier || quota?.subscriptionTier || quota?.subscription_tier || 'UNKNOWN',
    quota?.rawTier ?? quota?.raw_tier
  );
  return {
    id,
    accountKey: String(raw?.accountKey || '').trim() || accountKeyForEmail(email),
    email,
    name: typeof raw?.name === 'string' ? raw.name.trim() : '',
    subscriptionTier,
    weight: normalizeAccountWeight(raw?.weight, DEFAULT_ACCOUNT_WEIGHT),
    disabled: raw?.disabled === true,
    disabledReason: typeof raw?.disabledReason === 'string' ? raw.disabledReason : '',
    disabledAt: optionalPositiveNumber(raw?.disabledAt),
    banned: raw?.banned === true,
    banInfo: raw?.banInfo && typeof raw.banInfo === 'object'
      ? {
          code: String(raw.banInfo.code || ''),
          message: String(raw.banInfo.message || ''),
          appealUrl: raw.banInfo.appealUrl ? String(raw.banInfo.appealUrl) : ''
        }
      : null,
    lastBanProbedAt: optionalPositiveNumber(raw?.lastBanProbedAt ?? raw?.last_ban_probed_at),
    validationBlocked: raw?.validationBlocked === true,
    validationMessage: typeof raw?.validationMessage === 'string' ? raw.validationMessage : '',
    forbiddenModels: Array.isArray(raw?.forbiddenModels)
      ? [...new Set(raw.forbiddenModels.map((m) => String(m || '').trim()).filter(Boolean))]
      : [],
    deviceProfile: raw?.deviceProfile && typeof raw.deviceProfile === 'object' ? { ...raw.deviceProfile } : null,
    deviceVersions: Array.isArray(raw?.deviceVersions) ? raw.deviceVersions.slice(0, 20) : [],
    quota,
    createdAt: optionalPositiveNumber(raw?.createdAt) ?? Math.floor(Date.now() / 1000),
    lastUsedAt: nonNegativeTimestamp(raw?.lastUsedAt)
  };
}

/**
 * @param {unknown} value
 * @returns {number}
 */
function toEpochMs(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return num < 1e12 ? num * 1000 : num;
}

/**
 * @param {unknown} value
 * @returns {number}
 */
function parseIsoMs(value) {
  if (typeof value !== 'string' || !value.trim()) return 0;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

/**
 * Prevent older or stale expired quota snapshots from clobbering newer group buckets (#4159).
 * Fresh non-expired incoming buckets always replace expired previous buckets.
 *
 * @param {Record<string, any> | null | undefined} previousQuota
 * @param {Record<string, any> | null | undefined} nextQuota
 * @param {number} [nowMs]
 */
function mergeQuotaPreservingNewerBuckets(previousQuota, nextQuota, nowMs = Date.now()) {
  if (!nextQuota || typeof nextQuota !== 'object') return nextQuota;
  if (nextQuota.isForbidden === true) return nextQuota;

  const incObservedAt = toEpochMs(nextQuota.lastUpdatedAt ?? nextQuota.last_updated) || nowMs;
  const nextGroups = Array.isArray(nextQuota.groups) ? nextQuota.groups : null;
  if (!nextGroups || nextGroups.length === 0) return nextQuota;

  const prevObservedFallback = toEpochMs(previousQuota?.lastUpdatedAt ?? previousQuota?.last_updated);
  const prevGroups = Array.isArray(previousQuota?.groups) ? previousQuota.groups : [];
  if (prevGroups.length === 0) {
    return {
      ...nextQuota,
      groups: nextGroups.map((/** @type {any} */ group) => ({
        ...group,
        buckets: (Array.isArray(group?.buckets) ? group.buckets : []).map((/** @type {any} */ bucket) => ({
          ...bucket,
          observedAt: toEpochMs(bucket?.observedAt ?? bucket?.observed_at) || incObservedAt
        }))
      }))
    };
  }

  /** @param {any} group */
  const groupKey = (group) => String(group?.displayName ?? group?.display_name ?? '').trim().toLowerCase();
  /** @param {any} bucket */
  const bucketKey = (bucket) => String(bucket?.bucketId ?? bucket?.bucket_id ?? bucket?.window ?? '').trim().toLowerCase();

  const mergedGroups = nextGroups.map((/** @type {any} */ group) => {
    const gKey = groupKey(group);
    const prevGroup = prevGroups.find((/** @type {any} */ pg) => groupKey(pg) === gKey) || null;
    const prevBuckets = Array.isArray(prevGroup?.buckets) ? prevGroup.buckets : [];
    const incomingBuckets = Array.isArray(group?.buckets) ? group.buckets : [];

    const mergedBuckets = incomingBuckets.map((/** @type {any} */ bucket) => {
      const incomingObserved = toEpochMs(bucket?.observedAt ?? bucket?.observed_at) || incObservedAt;
      const bKey = bucketKey(bucket);
      const prevBucket = bKey ? prevBuckets.find((/** @type {any} */ pb) => bucketKey(pb) === bKey) : null;
      if (!prevBucket) {
        return { ...bucket, observedAt: incomingObserved };
      }

      const prevObserved = toEpochMs(prevBucket?.observedAt ?? prevBucket?.observed_at) || prevObservedFallback;
      const incResetMs = parseIsoMs(bucket?.resetTime ?? bucket?.reset_time);
      const prevResetMs = parseIsoMs(prevBucket?.resetTime ?? prevBucket?.reset_time);
      const incExpired = incResetMs > 0 && incResetMs <= nowMs;
      const prevExpired = prevResetMs > 0 && prevResetMs <= nowMs;

      // Keep newer/unexpired previous bucket if incoming snapshot is already expired and not strictly newer
      if (incExpired && prevObserved > 0) {
        if (prevObserved > incomingObserved) {
          return { ...prevBucket, observedAt: prevObserved };
        }
        if (prevObserved === incomingObserved && (!prevExpired || prevResetMs > incResetMs)) {
          return { ...prevBucket, observedAt: prevObserved };
        }
        if (!prevExpired && incObservedAt <= prevObserved) {
          return { ...prevBucket, observedAt: prevObserved };
        }
      }
      if (prevObserved > incomingObserved && (!prevExpired || incExpired)) {
        return { ...prevBucket, observedAt: prevObserved };
      }

      return { ...bucket, observedAt: incomingObserved };
    });

    return {
      ...group,
      buckets: mergedBuckets
    };
  });

  return {
    ...nextQuota,
    groups: mergedGroups
  };
}

/**
 * Create isolated Antigravity Manager store under <userData>/antigravity-manager/.
 * @param {{
 *   baseDir: string,
 *   safeStorage?: { isEncryptionAvailable?: () => boolean, encryptString?: (text: string) => Buffer, decryptString?: (buf: Buffer) => string } | null,
 *   logger?: { warn?: Function, error?: Function }
 * }} options
 */
function createAntigravityManagerStore({ baseDir, safeStorage = null, logger = console }) {
  const dir = path.resolve(String(baseDir || ''));
  const configFile = path.join(dir, 'config.json');
  const accountsFile = path.join(dir, 'accounts.json');
  const tokensFile = path.join(dir, 'tokens.enc');
  const originalDeviceFile = path.join(dir, 'device_original.json');

  let config = normalizeConfig(readJsonSafe(configFile, DEFAULT_CONFIG));

  /** @type {{ version: number, activeAccounts: { classic: string | null, ide: string | null, agy: string | null, acp: string | null }, accounts: ReturnType<typeof sanitizeAccountMeta>[], lastAutoSwitch: Record<string, any> | null, autoSwitchHistory: Record<string, any>[] }} */
  let accountsDoc = (() => {
    const loaded = readJsonSafe(accountsFile, null);
    const active = loaded?.activeAccounts && typeof loaded.activeAccounts === 'object' ? loaded.activeAccounts : {};
    const list = Array.isArray(loaded?.accounts) ? loaded.accounts.map(sanitizeAccountMeta) : [];
    const history = Array.isArray(loaded?.autoSwitchHistory)
      ? /** @type {Record<string, any>[]} */ (loaded.autoSwitchHistory.map(sanitizeAutoSwitchRecord).filter(Boolean)).slice(0, MAX_AUTO_SWITCH_HISTORY)
      : [];
    const lastAutoSwitch = sanitizeAutoSwitchRecord(loaded?.lastAutoSwitch) || history[0] || null;
    return {
      version: 1,
      activeAccounts: {
        classic: typeof active.classic === 'string' && active.classic ? active.classic : null,
        ide: typeof active.ide === 'string' && active.ide ? active.ide : null,
        agy: typeof active.agy === 'string' && active.agy ? active.agy : null,
        acp: typeof active.acp === 'string' && active.acp ? active.acp : null
      },
      accounts: list,
      lastAutoSwitch,
      autoSwitchHistory: history
    };
  })();

  function canEncrypt() {
    try {
      return Boolean(
        safeStorage
        && typeof safeStorage.isEncryptionAvailable === 'function'
        && safeStorage.isEncryptionAvailable()
        && typeof safeStorage.encryptString === 'function'
        && typeof safeStorage.decryptString === 'function'
      );
    } catch (_) {
      return false;
    }
  }

  /** @type {Error | null} */
  let tokensLoadError = null;

  /** @returns {Record<string, NonNullable<ReturnType<typeof sanitizeTokenRecord>>>} */
  function loadTokensMap() {
    tokensLoadError = null;
    try {
      const stat = fs.lstatSync(tokensFile);
      if (stat.isSymbolicLink()) {
        throw new Error('Refusing to load symlinked tokens store');
      }
      if (!stat.isFile()) {
        throw new Error('Tokens store path is not a regular file');
      }
    } catch (error) {
      if (/** @type {any} */ (error)?.code === 'ENOENT') return {};
      tokensLoadError = error instanceof Error ? error : new Error(String(error));
      (logger.warn || console.warn)(`[antigravity-manager] could not read tokens store: ${tokensLoadError.message}`);
      return {};
    }

    try {
      const rawFile = fs.readFileSync(tokensFile, 'utf8');
      if (!rawFile.trim()) return {};
      const envelope = JSON.parse(rawFile);
      if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) {
        throw new Error('Invalid tokens store envelope');
      }
      let jsonStr = '';
      if (envelope.mode === 'safeStorage' && typeof envelope.data === 'string') {
        if (!safeStorage || typeof safeStorage.decryptString !== 'function') {
          throw new Error('safeStorage decryptor unavailable');
        }
        jsonStr = safeStorage.decryptString(Buffer.from(envelope.data, 'base64'));
      } else if (envelope.mode === 'plain-private' && typeof envelope.data === 'string') {
        jsonStr = Buffer.from(envelope.data, 'base64').toString('utf8');
      } else {
        throw new Error(`Unsupported tokens store mode: ${String(envelope.mode || 'unknown')}`);
      }
      const parsed = JSON.parse(jsonStr);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Invalid decrypted tokens payload');
      }
      /** @type {Record<string, NonNullable<ReturnType<typeof sanitizeTokenRecord>>>} */
      const out = {};
      for (const [id, rawToken] of Object.entries(parsed)) {
        const clean = sanitizeTokenRecord(rawToken);
        if (clean) out[id] = clean;
      }
      return out;
    } catch (error) {
      tokensLoadError = error instanceof Error ? error : new Error(String(error));
      (logger.warn || console.warn)(`[antigravity-manager] could not read tokens store: ${tokensLoadError.message}`);
      return {};
    }
  }

  /** @type {Record<string, NonNullable<ReturnType<typeof sanitizeTokenRecord>>>} */
  let tokensMap = loadTokensMap();

  function saveConfig() {
    writeJsonAtomic(configFile, config, false);
  }

  function saveAccountsDoc() {
    writeJsonAtomic(accountsFile, accountsDoc, false);
  }

  function saveTokensMap() {
    if (tokensLoadError) {
      throw new Error(`Refusing to overwrite unreadable tokens store: ${tokensLoadError.message}`);
    }
    const rawJson = JSON.stringify(tokensMap);
    const envelope = canEncrypt() && safeStorage && typeof safeStorage.encryptString === 'function'
      ? {
          version: 1,
          mode: 'safeStorage',
          data: safeStorage.encryptString(rawJson).toString('base64')
        }
      : {
          version: 1,
          mode: 'plain-private',
          data: Buffer.from(rawJson, 'utf8').toString('base64')
        };
    writeJsonAtomic(tokensFile, envelope, true);
  }

  function getConfig() {
    return {
      ...config,
      customExecutablePaths: { ...config.customExecutablePaths }
    };
  }

  /**
   * @param {Record<string, any>} patch
   */
  function updateConfig(patch) {
    const src = patch && typeof patch === 'object' ? patch : {};
    config = normalizeConfig({
      ...config,
      ...src,
      customExecutablePaths: {
        ...config.customExecutablePaths,
        ...(src.customExecutablePaths && typeof src.customExecutablePaths === 'object' ? src.customExecutablePaths : {})
      }
    });
    saveConfig();
    return getConfig();
  }

  function listAccounts() {
    return accountsDoc.accounts.map((item) => ({
      ...item,
      hasDeviceProfile: Boolean(item.deviceProfile),
      hasToken: Boolean(tokensMap[item.id]?.refreshToken || tokensMap[item.id]?.accessToken),
      oauthChannels: oauth.extractAccountChannels(tokensMap[item.id])
    }));
  }

  function getActiveAccounts() {
    return { ...accountsDoc.activeAccounts };
  }

  /**
   * @param {string} id
   */
  function getAccount(id) {
    const found = accountsDoc.accounts.find((a) => a.id === id);
    return found
      ? {
          ...found,
          hasToken: Boolean(tokensMap[found.id]?.refreshToken || tokensMap[found.id]?.accessToken),
          oauthChannels: oauth.extractAccountChannels(tokensMap[found.id])
        }
      : null;
  }

  /**
   * @param {string} email
   */
  function findAccountByEmail(email) {
    const norm = String(email || '').trim().toLowerCase();
    if (!norm) return null;
    const found = accountsDoc.accounts.find((a) => a.email === norm);
    return found
      ? {
          ...found,
          hasToken: Boolean(tokensMap[found.id]?.refreshToken || tokensMap[found.id]?.accessToken),
          oauthChannels: oauth.extractAccountChannels(tokensMap[found.id])
        }
      : null;
  }

  /**
   * Find an account matching `refreshToken` across primary and coexisting `channelTokens`.
   * @param {string} refreshToken
   */
  function findAccountByRefreshToken(refreshToken) {
    const target = String(refreshToken || '').trim();
    if (!target) return null;
    for (const acc of accountsDoc.accounts) {
      if (oauth.matchesRefreshToken(tokensMap[acc.id], target)) {
        return getAccount(acc.id);
      }
    }
    return null;
  }

  /**
   * @param {string} id
   */
  function getAccountToken(id) {
    return cloneTokenRecord(tokensMap[id]);
  }

  /**
   * Per-account async refresh serialization gate (matching Antigravity-Manager v5.0.8 `REFRESH_GATES`).
   * @type {Map<string, Promise<unknown>>}
   */
  const refreshGates = new Map();

  /**
   * @template T
   * @param {string} accountId
   * @param {() => Promise<T>} fn
   * @returns {Promise<T>}
   */
  function withAccountRefreshGate(accountId, fn) {
    const prev = refreshGates.get(accountId) || Promise.resolve();
    const next = prev.then(fn, fn);
    const cleanup = next.then(
      () => undefined,
      () => undefined
    ).finally(() => {
      if (refreshGates.get(accountId) === cleanup) {
        refreshGates.delete(accountId);
      }
    });
    refreshGates.set(accountId, cleanup);
    return next;
  }

  /**
   * Serialize OAuth token refreshes per account across switch, quota refresh, and warmup,
   * using compare-before-commit so concurrent re-authorizations are never clobbered.
   *
   * @param {string} accountId
   * @param {Parameters<typeof oauth.refreshChannels>[1]} scope
   * @param {{
   *   oauth?: typeof oauth | Record<string, any>,
   *   fetch?: typeof fetch,
   *   env?: NodeJS.ProcessEnv,
   *   signal?: AbortSignal,
   *   nowSec?: () => number,
   *   retryDelayMs?: number,
   *   expectedToken?: Record<string, any> | null,
   *   logger?: { warn?: Function }
   * }} [deps]
   */
  async function refreshAccountTokenSerialized(accountId, scope, deps = {}) {
    const oauthApi = deps.oauth || oauth;
    const nowFn = deps.nowSec || (() => Math.floor(Date.now() / 1000));

    /**
     * @param {Parameters<typeof oauth.refreshChannels>[1]} innerScope
     * @param {Record<string, any> | null | undefined} expected
     */
    const runSinglePhase = async (innerScope, expected) => {
      // Fast path: a still-fresh primary token remains immediately usable while secondary refreshes run.
      if (innerScope?.kind === 'primary') {
        const disk = getAccountToken(accountId);
        const skew = Number.isFinite(Number(innerScope.skewSeconds))
          ? Number(innerScope.skewSeconds)
          : oauth.TOKEN_REFRESH_SKEW_SECONDS;
        if (
          disk
          && disk.accessToken
          && disk.expiryTimestamp > nowFn() + skew
          && (!expected || expected.refreshToken === disk.refreshToken)
        ) {
          return disk;
        }
      }

      return await withAccountRefreshGate(accountId, async () => {
        const before = getAccountToken(accountId);
        if (!before) {
          throw new Error('Account has no stored token');
        }
        if (expected) {
          if (
            expected.refreshToken !== before.refreshToken
            || (expected.oauthClientKey || '') !== (before.oauthClientKey || '')
          ) {
            throw new Error('Account authorization changed, reload account');
          }
          if (innerScope?.kind === 'forced' && expected.accessToken && expected.accessToken !== before.accessToken) {
            return before;
          }
        }

        let after;
        if (typeof oauthApi.refreshTokenForScope === 'function') {
          after = await oauthApi.refreshTokenForScope(before, innerScope, deps);
        } else if (typeof oauthApi.ensureFreshToken === 'function') {
          after = await oauthApi.ensureFreshToken(before, deps);
        } else {
          after = await oauth.refreshTokenForScope(before, innerScope, deps);
        }

        const sanitizedAfter = sanitizeTokenRecord({
          ...before,
          ...after,
          projectId: after?.projectId !== undefined ? after.projectId : before.projectId,
          email: after?.email || before.email
        });
        if (!sanitizedAfter) {
          throw new Error('Refreshed token payload is invalid');
        }
        if (tokenRecordsEqual(before, sanitizedAfter)) {
          return cloneTokenRecord(sanitizedAfter);
        }

        // Compare-before-commit: ensure no concurrent upsert/re-authorization replaced the grant.
        const currentNow = getAccountToken(accountId);
        if (!currentNow || !tokenRecordsEqual(currentNow, before)) {
          throw new Error('Account changed during OAuth refresh, reload account');
        }
        const hadPrev = Object.hasOwn(tokensMap, accountId);
        const prevToken = tokensMap[accountId];
        tokensMap[accountId] = sanitizedAfter;
        try {
          saveTokensMap();
        } catch (err) {
          if (hadPrev) tokensMap[accountId] = prevToken;
          else delete tokensMap[accountId];
          throw err;
        }
        return cloneTokenRecord(sanitizedAfter);
      });
    };

    const currentSnapshot = getAccountToken(accountId);
    if (!currentSnapshot) {
      throw new Error('Account has no stored token');
    }
    if (
      (scope?.kind === 'quota' || scope?.kind === 'switch' || scope?.kind === 'classic')
      && oauth.hasIndependentChannel(currentSnapshot)
    ) {
      // Commit a rotated primary before any secondary channel exchange (matches v5.0.8 account.rs).
      const primaryFresh = await runSinglePhase(
        oauth.RefreshScope.primary(oauth.TOKEN_REFRESH_SKEW_SECONDS),
        deps.expectedToken || currentSnapshot
      );
      return await runSinglePhase(scope, primaryFresh);
    }
    return await runSinglePhase(scope, deps.expectedToken || currentSnapshot);
  }

  /**
   * Upsert account metadata and optional token data. Deduplicates by id or normalized email,
   * and merges coexisting OAuth channels via `oauth.mergeAuthorization` (v5.0.8).
   * @param {Record<string, any>} meta
   * @param {Record<string, any> | null} [tokenData]
   */
  function upsertAccount(meta, tokenData = null) {
    const emailNorm = String(meta?.email || tokenData?.email || '').trim().toLowerCase();
    const incomingId = String(meta?.id || '').trim();
    const existing = accountsDoc.accounts.find(
      (a) => (incomingId && a.id === incomingId) || (emailNorm && a.email === emailNorm)
    );
    const incomingName = typeof meta?.name === 'string' ? meta.name.trim() : '';
    const merged = sanitizeAccountMeta({
      ...(existing || {}),
      ...meta,
      id: existing?.id || incomingId || `agm-${crypto.randomUUID()}`,
      email: emailNorm || existing?.email || '',
      name: incomingName || existing?.name || '',
      weight: meta?.weight !== undefined ? meta.weight : (existing?.weight ?? DEFAULT_ACCOUNT_WEIGHT),
      quota: meta?.quota !== undefined ? meta.quota : (existing?.quota || null),
      deviceProfile: meta?.deviceProfile !== undefined ? meta.deviceProfile : (existing?.deviceProfile || null),
      deviceVersions: meta?.deviceVersions !== undefined ? meta.deviceVersions : (existing?.deviceVersions || []),
      lastBanProbedAt: meta?.lastBanProbedAt !== undefined
        ? meta.lastBanProbedAt
        : (meta?.last_ban_probed_at !== undefined ? meta.last_ban_probed_at : (existing?.lastBanProbedAt ?? null)),
      createdAt: existing?.createdAt || meta?.createdAt || Math.floor(Date.now() / 1000)
    });

    if (tokenData) {
      const existingToken = tokensMap[merged.id] || null;
      const incomingSanitized = sanitizeTokenRecord({
        ...tokenData,
        email: merged.email || tokenData.email || existingToken?.email || '',
        projectId: (tokenData.projectId ?? tokenData.project_id) !== undefined && String(tokenData.projectId ?? tokenData.project_id).trim()
          ? String(tokenData.projectId ?? tokenData.project_id).trim()
          : (existingToken?.projectId || '')
      });
      const mergedToken = incomingSanitized
        ? sanitizeTokenRecord(oauth.mergeAuthorization(incomingSanitized, existingToken))
        : null;
      if (mergedToken) {
        const hadPrev = Object.hasOwn(tokensMap, merged.id);
        const prevToken = tokensMap[merged.id];
        tokensMap[merged.id] = mergedToken;
        try {
          saveTokensMap();
        } catch (error) {
          if (hadPrev) tokensMap[merged.id] = prevToken;
          else delete tokensMap[merged.id];
          throw error;
        }
        if (
          existing?.disabled
          && meta?.disabled === undefined
          && prevToken
          && (mergedToken.refreshToken !== prevToken.refreshToken || mergedToken.accessToken !== prevToken.accessToken)
        ) {
          merged.disabled = false;
          merged.disabledReason = '';
          merged.disabledAt = null;
        }
      }
    }

    const idx = accountsDoc.accounts.findIndex((a) => a.id === merged.id);
    if (idx >= 0) {
      accountsDoc.accounts[idx] = merged;
    } else {
      accountsDoc.accounts.push(merged);
    }

    saveAccountsDoc();
    return getAccount(merged.id);
  }

  /**
   * @param {string} id
   * @param {Record<string, any>} tokenData
   */
  function saveAccountToken(id, tokenData) {
    const clean = sanitizeTokenRecord({
      ...(tokensMap[id] || {}),
      ...tokenData
    });
    if (!clean) return false;
    const hadPrev = Object.hasOwn(tokensMap, id);
    const prevToken = tokensMap[id];
    tokensMap[id] = clean;
    try {
      saveTokensMap();
    } catch (error) {
      if (hadPrev) tokensMap[id] = prevToken;
      else delete tokensMap[id];
      throw error;
    }
    return true;
  }

  /**
   * @param {string[]} ids
   */
  function deleteAccounts(ids) {
    const idSet = new Set((Array.isArray(ids) ? ids : []).map((x) => String(x || '').trim()).filter(Boolean));
    if (idSet.size === 0) return 0;
    const before = accountsDoc.accounts.length;
    accountsDoc.accounts = accountsDoc.accounts.filter((a) => !idSet.has(a.id));
    let tokenChanged = false;
    for (const id of idSet) {
      if (Object.hasOwn(tokensMap, id)) {
        delete tokensMap[id];
        tokenChanged = true;
      }
      for (const target of /** @type {const} */ (['classic', 'ide', 'agy', 'acp'])) {
        if (accountsDoc.activeAccounts[target] === id) {
          accountsDoc.activeAccounts[target] = null;
        }
      }
    }
    if (tokenChanged) saveTokensMap();
    saveAccountsDoc();
    return before - accountsDoc.accounts.length;
  }

  /**
   * Atomically update one or more active client slots (`classic`, optional `agy`) and `lastUsedAt`
   * in a single `saveAccountsDoc()` write. Rolls back in-memory state if persistence throws so
   * memory and disk never point to different accounts.
   *
   * @param {{
   *   slot: 'classic' | 'ide' | 'agy' | 'acp',
   *   accountId: string | null,
   *   syncAgyCli?: boolean,
   *   touchLastUsed?: boolean,
   *   nowSec?: number
   * }} params
   */
  function commitActiveSwitch({ slot, accountId, syncAgyCli = false, touchLastUsed = true, nowSec }) {
    if (!['classic', 'ide', 'agy', 'acp'].includes(slot)) return getActiveAccounts();
    const prevActive = { ...accountsDoc.activeAccounts };
    const normalizedId = accountId ? String(accountId) : null;
    const acc = normalizedId ? accountsDoc.accounts.find((a) => a.id === normalizedId) : null;
    const prevLastUsedAt = acc ? acc.lastUsedAt : 0;

    accountsDoc.activeAccounts[slot] = normalizedId;
    if (syncAgyCli && slot !== 'agy') {
      accountsDoc.activeAccounts.agy = normalizedId;
    }
    if (acc && touchLastUsed) {
      const ts = Number.isFinite(nowSec) && Number(nowSec) > 0
        ? Math.floor(Number(nowSec))
        : Math.floor(Date.now() / 1000);
      acc.lastUsedAt = ts;
    }

    try {
      saveAccountsDoc();
    } catch (error) {
      accountsDoc.activeAccounts = prevActive;
      if (acc) acc.lastUsedAt = prevLastUsedAt;
      const saveErr = new Error(
        `Verified switch state could not be saved to disk: ${error instanceof Error ? error.message : String(error)}`
      );
      /** @type {any} */ (saveErr).code = 'STORE_SAVE_FAILED';
      /** @type {any} */ (saveErr).cause = error;
      throw saveErr;
    }
    return getActiveAccounts();
  }

  /**
   * @param {'classic' | 'ide' | 'agy' | 'acp'} target
   * @param {string | null} accountId
   */
  function setActiveAccount(target, accountId) {
    return commitActiveSwitch({
      slot: target,
      accountId,
      syncAgyCli: false,
      touchLastUsed: Boolean(accountId)
    });
  }

/**
 * @param {string} id
 * @param {Record<string, any>} quota
 * @param {{ subscriptionTier?: string, name?: string, validationBlocked?: boolean, validationMessage?: string, banned?: boolean, banInfo?: any, lastBanProbedAt?: number | null, forbiddenModels?: string[], disabled?: boolean, disabledReason?: string, disabledAt?: number | null }} [extra]
 */
  function updateAccountQuota(id, quota, extra = {}) {
    const idx = accountsDoc.accounts.findIndex((a) => a.id === id);
    if (idx < 0) return null;
    const current = accountsDoc.accounts[idx];
    const mergedQuota = mergeQuotaPreservingNewerBuckets(current.quota, quota);
    const next = sanitizeAccountMeta({
      ...current,
      ...extra,
      quota: mergedQuota,
      subscriptionTier: extra.subscriptionTier || mergedQuota?.subscriptionTier || mergedQuota?.subscription_tier || current.subscriptionTier
    });
    accountsDoc.accounts[idx] = next;
    saveAccountsDoc();
    return getAccount(id);
  }

  /**
   * @param {string} id
   * @param {unknown} weight
   */
  function setAccountWeight(id, weight) {
    const idx = accountsDoc.accounts.findIndex((a) => a.id === id);
    if (idx < 0) return null;
    const current = accountsDoc.accounts[idx];
    accountsDoc.accounts[idx] = sanitizeAccountMeta({
      ...current,
      weight: normalizeAccountWeight(weight, current.weight)
    });
    saveAccountsDoc();
    return getAccount(id);
  }

  /**
   * Reorder accounts to match `orderedIds` while safely preserving any concurrent/unmentioned accounts.
   *
   * @param {string[]} orderedIds
   */
  function reorderAccounts(orderedIds) {
    if (!Array.isArray(orderedIds) || accountsDoc.accounts.length <= 1) {
      return listAccounts();
    }
    const byId = new Map(accountsDoc.accounts.map((a) => [a.id, a]));
    /** @type {typeof accountsDoc.accounts} */
    const next = [];
    const seen = new Set();
    for (const rawId of orderedIds) {
      const id = String(rawId || '').trim();
      if (!id || seen.has(id)) continue;
      const found = byId.get(id);
      if (found) {
        seen.add(id);
        next.push(found);
      }
    }
    for (const acc of accountsDoc.accounts) {
      if (!seen.has(acc.id)) {
        seen.add(acc.id);
        next.push(acc);
      }
    }
    const changed = next.length === accountsDoc.accounts.length
      && next.some((acc, idx) => acc.id !== accountsDoc.accounts[idx]?.id);
    if (!changed) {
      return listAccounts();
    }
    accountsDoc.accounts = next;
    saveAccountsDoc();
    return listAccounts();
  }

  function getOriginalDeviceProfile() {
    return readJsonSafe(originalDeviceFile, null);
  }

  /**
   * @param {Record<string, any>} profile
   */
  function saveOriginalDeviceProfileIfMissing(profile) {
    if (fs.existsSync(originalDeviceFile)) return getOriginalDeviceProfile();
    writeJsonAtomic(originalDeviceFile, profile, false);
    return profile;
  }

  /**
   * Persist the latest auto-switch audit record and prepend to bounded local history.
   * @param {Record<string, any>} rawRecord
   */
  function recordAutoSwitch(rawRecord) {
    const clean = sanitizeAutoSwitchRecord(rawRecord);
    if (!clean) return null;
    accountsDoc.lastAutoSwitch = clean;
    accountsDoc.autoSwitchHistory = [clean, ...(accountsDoc.autoSwitchHistory || [])].slice(0, MAX_AUTO_SWITCH_HISTORY);
    saveAccountsDoc();
    return { ...clean };
  }

  function getLastAutoSwitch() {
    return accountsDoc.lastAutoSwitch ? { ...accountsDoc.lastAutoSwitch } : null;
  }

  function getAutoSwitchHistory() {
    return (accountsDoc.autoSwitchHistory || []).map((item) => ({ ...item }));
  }

  function getStateForRenderer() {
    return {
      config: getConfig(),
      accounts: listAccounts(),
      activeAccounts: getActiveAccounts(),
      lastAutoSwitch: getLastAutoSwitch(),
      autoSwitchHistory: getAutoSwitchHistory(),
      hasOriginalDeviceBackup: fs.existsSync(originalDeviceFile),
      encryptionMode: canEncrypt() ? 'safeStorage' : 'privateFile'
    };
  }

  return {
    baseDir: dir,
    accountKeyForEmail,
    getConfig,
    updateConfig,
    listAccounts,
    getActiveAccounts,
    getAccount,
    findAccountByEmail,
    findAccountByRefreshToken,
    getAccountToken,
    refreshAccountTokenSerialized,
    upsertAccount,
    saveAccountToken,
    deleteAccounts,
    reorderAccounts,
    setActiveAccount,
    commitActiveSwitch,
    setAccountWeight,
    updateAccountQuota,
    recordAutoSwitch,
    getLastAutoSwitch,
    getAutoSwitchHistory,
    getOriginalDeviceProfile,
    saveOriginalDeviceProfileIfMissing,
    getStateForRenderer
  };
}

module.exports = {
  DEFAULT_CONFIG,
  accountKeyForEmail,
  createAntigravityManagerStore,
  mergeQuotaPreservingNewerBuckets,
  normalizeConfig,
  sanitizeAccountMeta,
  sanitizeTokenRecord
};
