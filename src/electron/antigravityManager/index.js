// @ts-check
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createAntigravityManagerStore } = require('./store');
const oauth = require('./oauth');
const quota = require('./quota');
const { createAntigravityManagerScheduler } = require('./scheduler');
const switcher = require('./switcher');
const importExport = require('./importExport');
const deviceProfile = require('./deviceProfile');
const processManager = require('./processManager');
const keyring = require('./keyring');
const fileCredentials = require('./fileCredentials');
const autoSwitch = require('./autoSwitch');
const taskResume = require('./taskResume');
const activeModel = require('./activeModel');
const agyWarmup = require('./agyWarmup');
const desktopIdentityModule = require('./desktopIdentity');
const desktopSwitchSnapshot = require('./desktopSwitchSnapshot');
const {
  AG_MANAGER_SNAPSHOT_PATH,
  sanitizeAntigravityManagerSnapshot
} = require('../../shared/antigravityManagerProtocol');

/**
 * Standalone Antigravity Manager service, strictly isolated from main collector & LimitsRuntime.
 *
 * @param {{
 *   baseDir: string,
 *   safeStorage?: any,
 *   fetch?: typeof fetch,
 *   hubFetch?: typeof fetch,
 *   openExternal?: (url: string) => unknown,
 *   getDeviceIdentity?: () => { deviceId: string, hostname: string },
 *   getHubSyncTarget?: () => { mode: string, hubUrl?: string, secret?: string, embeddedHub?: any } | null,
 *   isLocalAntigravityBusy?: () => boolean,
 *   isLocalAntigravityActivelyGenerating?: (opts?: { nowMs?: number, targetClient?: string | null }) => boolean,
 *   getActiveLocalModels?: (opts?: { nowMs?: number, targetClient?: string | null, runningConversationIds?: Iterable<string>, modelCatalog?: any }) => string[] | { models?: string[] } | null,
 *   getLocalModelCatalog?: () => any,
 *   probeLocalLimits?: (opts?: { signal?: AbortSignal }) => Promise<any>,
 *   getLatestLocalLimits?: () => any,
 *   desktopIdentity?: ReturnType<typeof desktopIdentityModule.createDesktopIdentityVerifier>,
 *   desktopVerifyTimeoutMs?: number,
 *   desktopVerifyPollIntervalMs?: number,
 *   onAutoSwitchCompleted?: (result: any) => void,
 *   nowMs?: () => number,
 *   switcherDeps?: Record<string, any>,
 *   scanDeps?: Record<string, any>,
 *   warmupDeps?: Record<string, any>,
 *   taskResumeDeps?: Record<string, any>,
 *   onStateChanged?: (state: any) => void,
 *   onRefreshProgress?: (progress: any) => void,
 *   onWarmupProgress?: (progress: any) => void,
 *   onImportProgress?: (progress: any) => void,
 *   onOAuthState?: (oauthState: any) => void,
 *   logger?: { log?: Function, warn?: Function, error?: Function },
 *   schedulerOptions?: { pollMs?: number, startupDelayMs?: number },
 *   autoSwitchMonitorOptions?: {
 *     pollMs?: number,
 *     activityDebounceMs?: number,
 *     activityMinIntervalMs?: number,
 *     turnEndDelayMs?: number,
 *     startupDelayMs?: number,
 *     hotSwitchVerifyDelayMs?: number,
 *     hotSwitchVerifyAttempts?: number,
 *     maxBusyDeferralMs?: number,
 *     maxQuotaAgeMs?: number
 *   }
 * }} options
 */
function createAntigravityManagerService(options) {
  const logger = options.logger || console;
  const nowMsFn = options.nowMs || Date.now;
  const nowSecFn = () => Math.floor(nowMsFn() / 1000);
  const store = createAntigravityManagerStore({
    baseDir: options.baseDir,
    safeStorage: options.safeStorage || null,
    logger
  });
  const healthTracker = new quota.EndpointHealthTracker();
  const backgroundModelCatalog = new quota.BackgroundModelCatalog();
  const REFRESH_STATE_THROTTLE_MS = 280;
  const AUTO_SWITCH_MONITOR_POLL_MS = Math.max(200, Number(options.autoSwitchMonitorOptions?.pollMs || 25_000));
  const AUTO_SWITCH_ACTIVITY_DEBOUNCE_MS = Math.max(20, Number(options.autoSwitchMonitorOptions?.activityDebounceMs || 1200));
  const AUTO_SWITCH_ACTIVITY_MIN_INTERVAL_MS = Math.max(50, Number(options.autoSwitchMonitorOptions?.activityMinIntervalMs || 8000));
  const AUTO_SWITCH_TURN_END_DELAY_MS = Math.max(20, Number(options.autoSwitchMonitorOptions?.turnEndDelayMs || 600));
  const AUTO_SWITCH_STARTUP_DELAY_MS = Math.max(20, Number(options.autoSwitchMonitorOptions?.startupDelayMs || 2500));
  const HOT_SWITCH_VERIFY_DELAY_MS = Math.max(20, Number(options.autoSwitchMonitorOptions?.hotSwitchVerifyDelayMs || 1800));
  const HOT_SWITCH_VERIFY_ATTEMPTS = Math.max(1, Math.min(6, Math.round(Number(options.autoSwitchMonitorOptions?.hotSwitchVerifyAttempts || 3))));
  const AUTO_SWITCH_MAX_BUSY_DEFERRAL_MS = Math.max(200, Number(options.autoSwitchMonitorOptions?.maxBusyDeferralMs || 180_000));
  const AUTO_SWITCH_MAX_QUOTA_AGE_MS = Math.max(1000, Number(options.autoSwitchMonitorOptions?.maxQuotaAgeMs || 15 * 60_000));
  const DESKTOP_COLD_START_VERIFY_TIMEOUT_MS = Math.max(
    500,
    Number(options.desktopVerifyTimeoutMs || desktopIdentityModule.DEFAULT_COLD_START_TIMEOUT_MS)
  );
  const DESKTOP_VERIFY_POLL_INTERVAL_MS = Math.max(
    25,
    Number(options.desktopVerifyPollIntervalMs || desktopIdentityModule.DEFAULT_POLL_INTERVAL_MS)
  );
  const hasDesktopProtectionScope = Boolean(
    !options.switcherDeps
    || options.desktopIdentity
    || options.switcherDeps?.desktopIdentity
    || options.switcherDeps?.home
    || options.switcherDeps?.env
    || options.switcherDeps?.geminiDir
    || options.switcherDeps?.spawn
    || options.switcherDeps?.execFile
  );
  const identityVerifier = options.desktopIdentity
    || options.switcherDeps?.desktopIdentity
    || desktopIdentityModule.createDesktopIdentityVerifier();
  const AUTO_SWITCH_CONFIG_KEYS = [
    'autoSwitchEnabled',
    'autoSwitchScope',
    'autoSwitchThresholdPercent',
    'selectionMode',
    'autoSwitchCooldownSeconds',
    'defaultSwitchTarget'
  ];
  /** @type {AbortController | null} */
  let activeRefreshAbort = null;
  /** @type {AbortController | null} */
  let activeWarmupAbort = null;
  /**
   * @type {{
   *   flowId: string,
   *   state: string,
   *   authUrl: string,
   *   clientKey: string,
   *   session: Awaited<ReturnType<typeof oauth.createOAuthLoginSession>>,
   *   controller: AbortController,
   *   completionPromise: Promise<Record<string, any>>
   * } | null}
   */
  let activeOAuthSession = null;
  /** @type {{ flowId: string, state: string, accountId: string, email: string, completedAtMs: number } | null} */
  let lastCompletedOAuthFlow = null;
  /** @type {AbortController | null} */
  let activeLocalProbeAbort = null;
  /** @type {Set<string>} */
  const warmingAccountIds = new Set();
  const isWarmupInFlight = () => activeWarmupAbort !== null || warmingAccountIds.size > 0;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let hubSyncTimer = null;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let refreshStateTimer = null;
  /** @type {ReturnType<typeof setInterval> | null} */
  let autoSwitchMonitorTimer = null;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let localProbeDebounceTimer = null;
  let lastRefreshStateEmitMs = 0;
  /** @type {string | null} */
  let cachedClassicVersion = null;
  let switching = false;
  /** @type {string | null} */
  let switchingAccountId = null;
  let autoSwitchInFlight = false;
  let operationSeq = 0;
  /**
   * Shared single-flight operation lock covering manual switch, best-account switch,
   * auto-switch (including pre-refresh & candidate selection), reverify, and restore.
   * @type {{
   *   opId: string,
   *   kind: 'manual' | 'best' | 'auto' | 'reverify' | 'restore',
   *   controller: AbortController
   * } | null}
   */
  let currentOperation = null;
  /** @type {Set<string>} */
  const committedOperationIds = new Set();
  /**
   * Strictly main-process-only in-memory snapshot and context for an unresolved desktop switch.
   * NEVER serialized into `getState()`, logs, `store`, or Hub snapshots.
   * @type {{
   *   opId: string,
   *   targetAccountId: string,
   *   targetEmail: string,
   *   targetSlot: 'classic' | 'ide',
   *   syncAgyCli: boolean,
   *   agyCliFilesSynced: boolean,
   *   wasRunningBeforeSwitch: boolean,
   *   desktopLaunched: boolean,
   *   exePath: string | null,
   *   restartArgs: string[],
   *   userDataDir: string | null,
   *   credDeps: Record<string, any>,
   *   originalIdentity: {
   *     status: 'logged_in' | 'logged_out' | 'offline',
   *     email: string,
   *     importedAccountId: string | null,
   *     instance: Record<string, any> | null
   *   },
   *   preRestartInstances: Array<Record<string, any>>,
   *   launchedInstance: Record<string, any> | null,
   *   snapshot: any,
   *   writeSettled: boolean,
   *   isAutoSwitch: boolean,
   *   triggerLabel: string
   * } | null}
   */
  let activeSwitchContext = null;
  /**
   * Latched when a desktop switch is blocked or awaiting user verification/restore (`backup_blocked`,
   * `write_failed`, `launch_failed`, `needs_login`, `wrong_account`, `unconfirmed`, `restore_failed`).
   * Pauses auto-switch triggers, timers, and task resume until resolved.
   * @type {{ opId: string, status: string, reasonCode: string, at: number } | null}
   */
  let pausedSwitchState = null;
  /**
   * Sanitized, credential-free switch outcome DTO safe to expose to the Account Manager renderer via `getState()`.
   * Contains ONLY operation ID, stage, sanitized status/reasonCode, account pool IDs (never raw unimported emails,
   * tokens, or filesystem paths), and available user actions.
   * @type {{
   *   opId: string,
   *   status: 'backup_blocked' | 'write_failed' | 'launch_failed' | 'needs_login' | 'wrong_account' | 'unconfirmed' | 'verified' | 'restored' | 'restore_failed',
   *   stage: 'precheck' | 'close' | 'write' | 'launch' | 'verify' | 'restore',
   *   target: string,
   *   targetAccountId: string | null,
   *   actualAccountId: string | null,
   *   actualAccountUnimported: boolean,
   *   restoredAccountId: string | null,
   *   restoredUnimported: boolean,
   *   reasonCode: string,
   *   canReverify: boolean,
   *   canRestore: boolean,
   *   willRestartOnRestore: boolean,
   *   desktopLaunched: boolean,
   *   autoSwitchPaused: boolean,
   *   isAutoSwitch: boolean,
   *   updatedAtMs: number
   * } | null}
   */
  let switchResultState = null;
  let localProbeInFlight = false;
  let lastLocalProbeAtMs = 0;
  let wasLocalAntigravityBusy = false;
  /** @type {Map<string, number>} */
  const recentRunningConversations = new Map();
  /** @type {unknown} */
  let pendingAutoSwitchLimits = null;
  let busyDeferralStartedAtMs = 0;
  let lastAutoSwitchAttemptMs = 0;
  let lastAutoSwitchWasEmptyPool = false;
  /** @type {{ fromEmail: string, at: number } | null} */
  let lastUnverifiedHotSwitch = null;
  /** @type {{ email: string, sinceMs: number, windowKeys: Set<string> | null } | null} */
  let manualAck = null;
  let lastSwitchCompletedAtMs = 0;
  const MANUAL_ACK_PENDING_TTL_MS = 10 * 60_000;
  /** @type {Record<string, any> | null} */
  let lastAutoSwitch = store.getLastAutoSwitch();
  /**
   * Latched when a failed AGY CLI switch also fails rollback verification, leaving local
   * credentials potentially split across accounts. Blocks further automatic switches until
   * a verified switch completes or the user explicitly re-enables auto-switching.
   * @type {{
   *   at: number,
   *   target: string,
   *   inconsistentTargets: string[],
   *   cliFilePath: string,
   *   primaryError: string,
   *   error: string,
   *   autoSwitchPaused: boolean
   * } | null}
   */
  let credentialInconsistency = (
    lastAutoSwitch?.rollbackFailed === true
    && Array.isArray(lastAutoSwitch?.inconsistentTargets)
    && lastAutoSwitch.inconsistentTargets.length > 0
  )
    ? {
        at: Number(lastAutoSwitch.at || nowMsFn()),
        target: String(lastAutoSwitch.target || 'agy'),
        inconsistentTargets: [...lastAutoSwitch.inconsistentTargets],
        cliFilePath: '',
        primaryError: String(lastAutoSwitch.primaryError || lastAutoSwitch.error || ''),
        error: String(lastAutoSwitch.error || ''),
        autoSwitchPaused: Boolean(lastAutoSwitch.autoSwitchPaused)
      }
    : null;

  /**
   * @param {Record<string, any>} record
   */
  function commitAutoSwitchRecord(record) {
    lastAutoSwitch = store.recordAutoSwitch(record) || record;
    return lastAutoSwitch;
  }
  /** @type {Array<() => void>} */
  const refreshWaiters = [];
  /** @type {Set<() => void>} */
  const stopWaiters = new Set();
  let started = false;
  let stopped = false;

  function resolveRefreshWaiters() {
    while (refreshWaiters.length > 0) {
      const next = refreshWaiters.shift();
      try { next?.(); } catch (_) {}
    }
  }

  function resolveStopWaiters() {
    for (const finish of [...stopWaiters]) {
      try { finish(); } catch (_) {}
    }
    stopWaiters.clear();
  }

  /**
   * @returns {Promise<void>}
   */
  function waitForActiveRefresh() {
    if (!scheduler.isRefreshing()) return Promise.resolve();
    return new Promise((resolve) => {
      refreshWaiters.push(() => resolve());
    });
  }

  function resetEmptyPoolBackoff() {
    if (lastAutoSwitchWasEmptyPool) {
      lastAutoSwitchWasEmptyPool = false;
      lastAutoSwitchAttemptMs = 0;
    }
  }

  function resetAutoSwitchCooldown() {
    lastAutoSwitchWasEmptyPool = false;
    lastAutoSwitchAttemptMs = 0;
  }

  function clearLocalProbeDebounceTimer() {
    if (localProbeDebounceTimer) {
      clearTimeout(localProbeDebounceTimer);
      localProbeDebounceTimer = null;
    }
  }

  function clearAutoSwitchMonitorTimers() {
    clearLocalProbeDebounceTimer();
    if (autoSwitchMonitorTimer) {
      clearInterval(autoSwitchMonitorTimer);
      autoSwitchMonitorTimer = null;
    }
    if (activeLocalProbeAbort) {
      activeLocalProbeAbort.abort();
      activeLocalProbeAbort = null;
    }
  }

  function clearRefreshStateTimer() {
    if (refreshStateTimer) {
      clearTimeout(refreshStateTimer);
      refreshStateTimer = null;
    }
  }

  /**
   * @param {boolean} [syncToHub]
   */
  function notifyStateChanged(syncToHub = true) {
    clearRefreshStateTimer();
    lastRefreshStateEmitMs = Date.now();
    const state = getState();
    try {
      options.onStateChanged?.(state);
    } catch (_) {}
    if (syncToHub) scheduleHubSync();
  }

  function notifyBatchRefreshStateThrottled() {
    if (stopped) return;
    const elapsed = Date.now() - lastRefreshStateEmitMs;
    if (elapsed >= REFRESH_STATE_THROTTLE_MS) {
      notifyStateChanged(false);
      return;
    }
    if (refreshStateTimer) return;
    refreshStateTimer = setTimeout(() => {
      refreshStateTimer = null;
      if (!stopped) notifyStateChanged(false);
    }, REFRESH_STATE_THROTTLE_MS - elapsed);
    refreshStateTimer.unref?.();
  }

  function buildSanitizedHubSnapshot() {
    const identity = options.getDeviceIdentity?.() || {
      deviceId: os.hostname() || 'desktop',
      hostname: os.hostname() || 'desktop'
    };
    const state = store.getStateForRenderer();
    return sanitizeAntigravityManagerSnapshot({
      version: 1,
      deviceId: identity.deviceId,
      hostname: identity.hostname,
      updatedAt: new Date().toISOString(),
      settings: {
        startupRefresh: state.config.startupRefresh,
        autoRefresh: state.config.autoRefresh,
        refreshIntervalMinutes: state.config.refreshIntervalMinutes
      },
      activeAccounts: state.activeAccounts,
      accounts: state.accounts
    });
  }

  async function pushSnapshotToHubNow() {
    if (stopped) return { ok: false, skipped: 'stopped' };
    const cfg = store.getConfig();
    if (!cfg.syncToHub) return { ok: false, skipped: 'disabled' };
    const target = options.getHubSyncTarget?.();
    if (!target) return { ok: false, skipped: 'no_hub' };

    let payload;
    try {
      payload = buildSanitizedHubSnapshot();
    } catch (_) {
      return { ok: false, skipped: 'invalid_snapshot' };
    }

    if (target.mode === 'host' && target.embeddedHub?.hub?.setAntigravityManagerSnapshot) {
      try {
        target.embeddedHub.hub.setAntigravityManagerSnapshot(payload);
        return { ok: true, mode: 'host' };
      } catch (_) {
        return { ok: false, mode: 'host' };
      }
    }

    if (target.mode === 'client' && target.hubUrl) {
      try {
        const baseUrl = String(target.hubUrl).replace(/\/+$/, '');
        const headers = /** @type {Record<string, string>} */ ({
          'content-type': 'application/json'
        });
        if (target.secret) {
          headers.authorization = `Bearer ${target.secret}`;
        }
        const fetchFn = options.hubFetch || options.fetch || fetch;
        const response = await fetchFn(`${baseUrl}${AG_MANAGER_SNAPSHOT_PATH}`, {
          method: 'PUT',
          headers,
          body: JSON.stringify(payload),
          redirect: 'error',
          signal: AbortSignal.timeout(10_000)
        });
        return { ok: response.ok, mode: 'client', status: response.status };
      } catch (_) {
        return { ok: false, mode: 'client' };
      }
    }

    return { ok: false, skipped: 'local_mode' };
  }

  function scheduleHubSync() {
    if (stopped) return;
    if (hubSyncTimer) clearTimeout(hubSyncTimer);
    hubSyncTimer = setTimeout(() => {
      hubSyncTimer = null;
      void pushSnapshotToHubNow();
    }, 600);
    hubSyncTimer.unref?.();
  }

  /**
   * Run the v5.0.6 data-plane ban probe for an account and persist `lastBanProbedAt`
   * ONLY after a conclusive `NotBanned` or `Banned` outcome (Fixes #4201, PR #4218 & #4221).
   *
   * @param {string} accountId
   * @param {AbortSignal | undefined} signal
   * @returns {Promise<{ outcome: 'banned' | 'notBanned' | 'unknown', model: string, banInfo?: any, account: any }>}
   */
  async function runBanProbeForAccountInternal(accountId, signal) {
    const account = store.getAccount(accountId);
    if (!account) throw new Error('Account not found');
    const token = store.getAccountToken(accountId);
    if (!token) throw new Error('Account has no stored token');

    /** @type {any} */
    let activeToken;
    try {
      activeToken = await store.refreshAccountTokenSerialized(accountId, oauth.RefreshScope.primary(), {
        fetch: options.fetch,
        signal,
        nowSec: nowSecFn
      });
    } catch (error) {
      const msg = String(error instanceof Error ? error.message : error);
      if (msg.toLowerCase().includes('invalid_grant') && !oauth.hasIndependentChannel(token)) {
        store.updateAccountQuota(accountId, account.quota || {}, {
          disabled: true,
          disabledReason: msg || 'invalid_grant',
          disabledAt: nowSecFn()
        });
      }
      throw error;
    }

    let probeProjectId = String(activeToken.projectId || '').trim();
    const consumerTrack = quota.shouldUseConsumerAccountTrack({
      projectId: probeProjectId,
      oauthClientKey: activeToken.oauthClientKey,
      isGcpTos: activeToken.isGcpTos,
      rawTier: account.quota?.rawTier
    }) ? quota.AICODE_CONSUMER_TRACK : '';
    if (!probeProjectId) {
      const loadRes = await quota.fetchProjectAndTier(String(activeToken.accessToken || ''), {
        fetch: options.fetch,
        healthTracker,
        signal,
        accountTrack: consumerTrack
      });
      if (loadRes.projectId) {
        probeProjectId = loadRes.projectId;
        activeToken = { ...activeToken, projectId: probeProjectId };
        store.saveAccountToken(accountId, activeToken);
      }
    }

    const probeResult = await quota.probeAccountBan({
      accessToken: String(activeToken.accessToken || ''),
      projectId: probeProjectId,
      accountId,
      oauthClientKey: activeToken.oauthClientKey,
      isGcpTos: activeToken.isGcpTos,
      rawTier: account.quota?.rawTier,
      catalog: backgroundModelCatalog,
      fetch: options.fetch,
      signal
    });

    const probedAtSec = nowSecFn();
    const legacyBanInfo = !account.banned ? quota.classifyBanText(account.quota?.forbiddenReason || '') : null;
    const isHardForbidden = Boolean(
      account.quota?.isForbidden && quota.classifyLockReason(account.quota?.forbiddenReason) === 'hardForbidden'
    );

    if (probeResult.kind === 'banned') {
      const banQuota = {
        ...(account.quota || {}),
        lastUpdatedAt: nowMsFn(),
        isForbidden: true,
        forbiddenReason: probeResult.banInfo?.message || 'Upstream account ban detected'
      };
      store.updateAccountQuota(accountId, banQuota, {
        banned: true,
        banInfo: probeResult.banInfo,
        lastBanProbedAt: probedAtSec
      });
      return {
        outcome: 'banned',
        model: probeResult.model,
        banInfo: probeResult.banInfo,
        account: store.getAccount(accountId)
      };
    }

    if (probeResult.kind === 'notBanned') {
      // PR #4221: Persist lastBanProbedAt only after an authoritative NotBanned outcome,
      // even when the account was already healthy, so the 6h cooldown survives reload.
      const recoveredQuota = (account.banned || isHardForbidden || legacyBanInfo)
        ? {
            ...(account.quota || {}),
            isForbidden: false,
            forbiddenReason: ''
          }
        : (account.quota || {});
      store.updateAccountQuota(accountId, recoveredQuota, {
        ...(account.banned || isHardForbidden || legacyBanInfo
          ? {
              banned: false,
              banInfo: null,
              validationBlocked: false,
              validationMessage: ''
            }
          : {}),
        lastBanProbedAt: probedAtSec
      });
      return {
        outcome: 'notBanned',
        model: probeResult.model,
        account: store.getAccount(accountId)
      };
    }

    // Unknown outcome: intentionally do NOT persist lastBanProbedAt so subsequent refreshes can retry immediately.
    if (!account.banned && legacyBanInfo) {
      const banQuota = {
        ...(account.quota || {}),
        lastUpdatedAt: nowMsFn(),
        isForbidden: true,
        forbiddenReason: legacyBanInfo.message || account.quota?.forbiddenReason || 'Upstream account ban detected'
      };
      store.updateAccountQuota(accountId, banQuota, {
        banned: true,
        banInfo: legacyBanInfo
      });
    }
    return {
      outcome: 'unknown',
      model: probeResult.model,
      account: store.getAccount(accountId)
    };
  }

  /**
   * Refresh a single account's quota and persist classification / token renewal.
   * Aligns with Antigravity-Manager v5.0.6 ban-probe persistence and control-plane 200 lock protection.
   *
   * @param {string} accountId
   * @param {AbortSignal} [signal]
   * @param {{ forceProbe?: boolean }} [refreshOpts]
   */
  async function refreshSingleAccountInternal(accountId, signal, refreshOpts = {}) {
    const initialAccount = store.getAccount(accountId);
    if (!initialAccount) throw new Error('Account not found');
    const initialToken = store.getAccountToken(accountId);
    if (!initialToken) throw new Error('Account has no stored token');
    let account = initialAccount;
    let token = initialToken;

    const cfg = store.getConfig();
    const legacyBanInfo = !account.banned ? quota.classifyBanText(account.quota?.forbiddenReason || '') : null;
    const isHardForbidden = Boolean(
      account.quota?.isForbidden && quota.classifyLockReason(account.quota?.forbiddenReason) === 'hardForbidden'
    );
    const isLockedAccount = Boolean(account.banned || legacyBanInfo || isHardForbidden);
    const shouldProbe = (isLockedAccount || cfg.autoBanProbeOnQuota === true)
      && quota.shouldRunBanProbe(account, {
        forceProbe: Boolean(refreshOpts.forceProbe),
        nowSec: nowSecFn()
      });

    /** @type {'banned' | 'notBanned' | 'unknown' | null} */
    let banProbeOutcome = null;

    if (shouldProbe) {
      const probeRes = await runBanProbeForAccountInternal(accountId, signal);
      banProbeOutcome = probeRes.outcome;
      account = probeRes.account || store.getAccount(accountId) || account;
      token = store.getAccountToken(accountId) || token;

      if (banProbeOutcome === 'banned') {
        return account;
      }
      if (banProbeOutcome === 'unknown') {
        // Prevent control-plane HTTP 200 from falsely washing away an existing ban or HardForbidden lock.
        if (account?.banned || legacyBanInfo || isHardForbidden) {
          return account;
        }
      }
    } else if (isLockedAccount) {
      // Within cooldown on an already-banned or hard-forbidden account: preserve lock and skip control-plane quota fetch.
      return account;
    }

    const result = await quota.fetchAccountQuota(account, token, {
      fetch: options.fetch,
      healthTracker,
      backgroundCatalog: backgroundModelCatalog,
      signal,
      nowMs: nowMsFn,
      nowSec: nowSecFn,
      refreshTokenFn: () => store.refreshAccountTokenSerialized(accountId, oauth.RefreshScope.quota, {
        fetch: options.fetch,
        signal,
        nowSec: nowSecFn
      }),
      onTokenRefreshed: (updated) => {
        store.saveAccountToken(accountId, updated);
      }
    });

    if (result.invalidGrant) {
      if (!oauth.hasIndependentChannel(token)) {
        store.updateAccountQuota(accountId, account.quota || {}, {
          disabled: true,
          disabledReason: result.error || 'invalid_grant',
          disabledAt: nowSecFn()
        });
      }
      throw new Error(result.error || 'invalid_grant');
    }

    const extra = /** @type {Record<string, any>} */ ({
      subscriptionTier: result.subscriptionTier
    });
    const cls = result.classification;
    if (cls?.kind === 'locationUnsupported') {
      // Region/proxy IP restriction must never lock or ban the account (#3995).
      store.updateAccountQuota(accountId, result.quota || account.quota || {}, extra);
      return store.getAccount(accountId);
    }
    if (cls?.kind === 'validationRequired') {
      extra.validationBlocked = true;
      extra.validationMessage = cls.message || '';
    } else if (cls?.kind === 'banned') {
      extra.banned = true;
      extra.banInfo = cls.banInfo;
      extra.lastBanProbedAt = nowSecFn();
    } else if (cls?.kind === 'modelForbidden' && cls.modelScope) {
      extra.forbiddenModels = [...new Set([...(account.forbiddenModels || []), cls.modelScope])];
    } else if (cls?.kind === 'ineligible') {
      extra.validationBlocked = false;
      extra.validationMessage = '';
    } else if (cls?.kind === 'ok') {
      extra.validationBlocked = false;
      extra.validationMessage = '';
      if (banProbeOutcome === 'notBanned') {
        extra.banned = false;
        extra.banInfo = null;
      }
      if (account.quota?.isForbidden) {
        extra.forbiddenModels = [];
      }
    }

    store.updateAccountQuota(accountId, result.quota || {}, extra);
    return store.getAccount(accountId);
  }

  /**
   * @param {string[]} [targetIds]
   */
  async function refreshAccounts(targetIds = []) {
    if (!scheduler.tryAcquireLock()) {
      return { ok: false, error: 'refresh_in_progress' };
    }
    const cfg = store.getConfig();
    const all = store.listAccounts();
    const idSet = Array.isArray(targetIds) && targetIds.length > 0 ? new Set(targetIds) : null;
    const targets = all.filter((a) => (!idSet || idSet.has(a.id)) && !a.disabled && !a.banned && a.hasToken);

    const controller = new AbortController();
    activeRefreshAbort = controller;
    notifyStateChanged(false);

    try {
      const stats = await quota.runSlidingWindowBatch(targets, {
        concurrency: cfg.refreshConcurrency,
        slideDelaySecs: cfg.refreshSlideDelaySecs,
        signal: controller.signal,
        onProgress: (p) => {
          try {
            options.onRefreshProgress?.({
              current: p.current,
              total: p.total,
              success: p.success,
              failed: p.failed,
              currentEmail: p.item?.email || ''
            });
          } catch (_) {}
          notifyBatchRefreshStateThrottled();
        },
        worker: async (acc) => {
          await refreshSingleAccountInternal(acc.id, controller.signal);
          return true;
        }
      });
      if (!controller.signal.aborted && (targets.length === 0 || stats.success > 0)) {
        scheduler.recordRefreshTimestamp();
      }
      return { ok: true, ...stats };
    } finally {
      if (activeRefreshAbort === controller) activeRefreshAbort = null;
      scheduler.releaseLock();
      resolveRefreshWaiters();
      notifyStateChanged(true);
    }
  }

  /** @param {string} accountId */
  async function refreshAccount(accountId) {
    try {
      const account = await refreshSingleAccountInternal(accountId, undefined, { forceProbe: true });
      notifyStateChanged(true);
      return { ok: true, account };
    } catch (error) {
      notifyStateChanged(true);
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  /**
   * Explicitly run a data-plane ban probe for a single account (v5.0.6 PR #4218 & #4221).
   * Persists `lastBanProbedAt` only on conclusive `notBanned` or `banned`, never on `unknown`.
   *
   * @param {string} accountId
   */
  async function probeAccountBan(accountId) {
    try {
      const prevAccount = store.getAccount(accountId);
      const wasLocked = Boolean(
        prevAccount?.banned
        || (prevAccount?.quota?.isForbidden && quota.classifyLockReason(prevAccount.quota.forbiddenReason) === 'hardForbidden')
      );
      const res = await runBanProbeForAccountInternal(accountId, undefined);
      if (res.outcome === 'notBanned' && wasLocked) {
        try {
          await refreshSingleAccountInternal(accountId, undefined, { forceProbe: false });
        } catch (_) {}
      }
      notifyStateChanged(true);
      return {
        ok: true,
        outcome: res.outcome,
        model: res.model,
        account: store.getAccount(accountId)
      };
    } catch (error) {
      notifyStateChanged(true);
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  function cancelRefresh() {
    if (!activeRefreshAbort) return false;
    activeRefreshAbort.abort();
    return true;
  }

  /**
   * @returns {Record<string, any>}
   */
  function buildWarmupDeps() {
    const cfg = store.getConfig();
    return {
      ...(options.switcherDeps || {}),
      ...(options.warmupDeps || {}),
      customExecutablePaths: cfg.customExecutablePaths
    };
  }

  /**
   * Manually trigger official `agy -p` headless requests to activate 5h/weekly quota reset cycles
   * for one account, then refresh its quota snapshot if any model call succeeded.
   *
   * @param {string} accountId
   * @param {{
   *   signal?: AbortSignal,
   *   force?: boolean,
   *   agyExePath: string,
   *   credentialSession: ReturnType<typeof agyWarmup.createAgyCredentialSession>,
   *   warmupDeps?: Record<string, any>
   * }} opts
   */
  async function warmupSingleAccountInternal(accountId, opts) {
    const account = store.getAccount(accountId);
    if (!account) return { ok: false, error: 'Account not found', attempted: 0, succeeded: 0, failed: 0, results: [] };
    if (!quota.isAccountEligibleForWarmup(account)) {
      const reason = account.disabled
        ? 'account_disabled'
        : (account.banned
            ? 'account_banned'
            : ((account.validationBlocked || account.quota?.isForbidden) ? 'account_forbidden' : 'no_token'));
      return { ok: false, skipped: true, reason, account, attempted: 0, succeeded: 0, failed: 0, results: [] };
    }
    if (warmingAccountIds.has(accountId)) {
      return { ok: false, error: 'warmup_in_progress', attempted: 0, succeeded: 0, failed: 0, results: [] };
    }

    warmingAccountIds.add(accountId);
    notifyStateChanged(false);

    try {
      let refreshedAcc = account;
      try {
        const refreshed = await refreshSingleAccountInternal(accountId, opts.signal);
        if (refreshed) refreshedAcc = refreshed;
      } catch (err) {
        if (opts.signal?.aborted || (err instanceof Error && err.name === 'AbortError')) throw err;
        return {
          ok: false,
          error: err instanceof Error ? err.message : String(err),
          account: store.getAccount(accountId),
          attempted: 0,
          succeeded: 0,
          failed: 0,
          results: []
        };
      }

      if (!quota.isAccountEligibleForWarmup(refreshedAcc)) {
        const reason = refreshedAcc.disabled
          ? 'account_disabled'
          : (refreshedAcc.banned ? 'account_banned' : 'account_forbidden');
        return { ok: false, skipped: true, reason, account: refreshedAcc, attempted: 0, succeeded: 0, failed: 0, results: [] };
      }

      const token = store.getAccountToken(accountId);
      if (!token || (!token.accessToken && !token.refreshToken)) {
        return { ok: false, skipped: true, reason: 'no_token', account: refreshedAcc, attempted: 0, succeeded: 0, failed: 0, results: [] };
      }

      const candidates = quota.selectModelsForManualWarmup(refreshedAcc.quota, {
        forbiddenModels: refreshedAcc.forbiddenModels,
        nowMs: nowMsFn(),
        force: Boolean(opts.force)
      });
      if (candidates.length === 0) {
        return {
          ok: true,
          skipped: true,
          reason: 'already_active',
          account: refreshedAcc,
          attempted: 0,
          succeeded: 0,
          failed: 0,
          results: []
        };
      }

      let attempted = 0;
      let succeeded = 0;
      let failed = 0;
      let lastError = '';
      /** @type {Array<{ seriesKey: string, model: string, ok: boolean, status?: number, error?: string, via: string }>} */
      const results = [];

      const staged = await opts.credentialSession.stageAccount(token);
      /** @type {Set<string>} */
      const knownCliAvailableModels = new Set();
      const MAX_SERIES_ATTEMPTS = 5;
      try {
        for (const candidate of candidates) {
          if (opts.signal?.aborted) break;
          const remaining = [
            candidate.model,
            ...(Array.isArray(candidate.fallbackModels) ? candidate.fallbackModels : [])
          ].filter(Boolean);
          let abortAccount = false;
          let seriesAttempts = 0;

          while (remaining.length > 0 && seriesAttempts < MAX_SERIES_ATTEMPTS) {
            if (opts.signal?.aborted) break;
            let nextIdx = 0;
            if (knownCliAvailableModels.size > 0) {
              const matchedIdx = remaining.findIndex((m) => knownCliAvailableModels.has(String(m).toLowerCase()));
              if (matchedIdx >= 0) nextIdx = matchedIdx;
            }
            const tryModel = remaining.splice(nextIdx, 1)[0];
            if (!tryModel) continue;
            seriesAttempts += 1;
            attempted += 1;
            const res = await agyWarmup.warmupModelViaAgyCli({
              agyExePath: opts.agyExePath,
              staged,
              modelName: tryModel,
              signal: opts.signal,
              deps: opts.warmupDeps
            });
            if (Array.isArray(res.availableModels) && res.availableModels.length > 0) {
              for (const avail of res.availableModels) {
                knownCliAvailableModels.add(String(avail).toLowerCase());
              }
            }
            results.push({
              seriesKey: candidate.seriesKey,
              model: tryModel,
              ok: res.ok === true,
              status: res.status,
              error: res.error,
              via: 'agy-cli'
            });
            if (res.ok) {
              succeeded += 1;
              break;
            }
            failed += 1;
            if (res.error) lastError = res.error;

            if (res.invalidGrant) {
              store.updateAccountQuota(accountId, refreshedAcc.quota || {}, {
                disabled: true,
                disabledReason: res.error || 'invalid_grant',
                disabledAt: Math.floor(Date.now() / 1000)
              });
              abortAccount = true;
              break;
            }

            const cls = res.classification;
            if (cls?.kind === 'validationRequired') {
              store.updateAccountQuota(accountId, refreshedAcc.quota || {}, {
                validationBlocked: true,
                validationMessage: cls.message || ''
              });
              abortAccount = true;
              break;
            }
            if (cls?.kind === 'banned') {
              store.updateAccountQuota(accountId, refreshedAcc.quota || {}, {
                banned: true,
                banInfo: cls.banInfo || null
              });
              abortAccount = true;
              break;
            }
            if (res.authRequired) {
              abortAccount = true;
              break;
            }
            if (res.isRetired || cls?.kind === 'modelForbidden') {
              const scope = String(cls?.modelScope || tryModel || '').trim().toLowerCase();
              if (scope) {
                const latest = store.getAccount(accountId);
                store.updateAccountQuota(accountId, latest?.quota || refreshedAcc.quota || {}, {
                  forbiddenModels: [...new Set([...(latest?.forbiddenModels || []), scope])]
                });
              }
              continue;
            }
            break;
          }

          if (abortAccount) break;
        }
      } finally {
        await staged.cleanupTemp();
      }

      if (succeeded > 0 && !opts.signal?.aborted) {
        try {
          await refreshSingleAccountInternal(accountId, opts.signal);
        } catch (err) {
          if (opts.signal?.aborted || (err instanceof Error && err.name === 'AbortError')) throw err;
        }
      }

      const finalAccount = store.getAccount(accountId);
      const aborted = Boolean(opts.signal?.aborted);
      const ok = aborted && succeeded === 0 ? false : succeeded > 0;
      return {
        ok,
        ...(aborted ? { aborted: true } : {}),
        skipped: false,
        reason: ok ? '' : (aborted ? 'aborted' : (lastError || 'warmup_failed')),
        error: ok ? undefined : (aborted ? 'Aborted' : (lastError || 'Warmup failed')),
        account: finalAccount,
        attempted,
        succeeded,
        failed,
        results,
        via: 'agy-cli'
      };
    } finally {
      warmingAccountIds.delete(accountId);
      notifyStateChanged(false);
    }
  }

  /**
   * @param {string} accountId
   * @param {{ force?: boolean }} [opts]
   */
  async function warmupAccount(accountId, opts = {}) {
    if (isSwitchOperationBusy()) {
      return { ok: false, error: 'Account switch already in progress', attempted: 0, succeeded: 0, failed: 0, results: [] };
    }
    if (isWarmupInFlight()) {
      return { ok: false, error: 'warmup_in_progress', attempted: 0, succeeded: 0, failed: 0, results: [] };
    }

    const controller = new AbortController();
    activeWarmupAbort = controller;
    const warmupDepsObj = buildWarmupDeps();
    /** @type {ReturnType<typeof agyWarmup.createAgyCredentialSession> | null} */
    let credentialSession = null;
    const shouldNotifyDone = true;
    notifyStateChanged(false);

    try {
      const agyExePath = await agyWarmup.resolveAgyCliExecutable(warmupDepsObj);
      if (controller.signal.aborted) {
        return { ok: false, aborted: true, error: 'Aborted', attempted: 0, succeeded: 0, failed: 0, results: [] };
      }
      if (!agyExePath) {
        return {
          ok: false,
          reason: 'agy_cli_not_found',
          error: 'Official Antigravity CLI (agy) not found. Install agy or configure its path in settings.',
          attempted: 0,
          succeeded: 0,
          failed: 0,
          results: []
        };
      }

      credentialSession = agyWarmup.createAgyCredentialSession(warmupDepsObj);

      return await warmupSingleAccountInternal(accountId, {
        signal: controller.signal,
        force: Boolean(opts.force),
        agyExePath,
        credentialSession,
        warmupDeps: warmupDepsObj
      });
    } catch (error) {
      return {
        ok: false,
        aborted: controller.signal.aborted,
        error: error instanceof Error ? error.message : String(error),
        attempted: 0,
        succeeded: 0,
        failed: 0,
        results: []
      };
    } finally {
      if (credentialSession) {
        await credentialSession.restore().catch(() => {});
      }
      if (activeWarmupAbort === controller) activeWarmupAbort = null;
      if (shouldNotifyDone) notifyStateChanged(true);
    }
  }

  /**
   * @param {string[]} [targetIds]
   * @param {{ force?: boolean }} [opts]
   */
  async function warmupAccounts(targetIds = [], opts = {}) {
    if (isSwitchOperationBusy()) {
      return { ok: false, error: 'Account switch already in progress' };
    }
    if (isWarmupInFlight()) {
      return { ok: false, error: 'warmup_in_progress' };
    }

    const cfg = store.getConfig();
    const all = store.listAccounts();
    const idSet = Array.isArray(targetIds) && targetIds.length > 0 ? new Set(targetIds) : null;
    const targets = all.filter((a) => (!idSet || idSet.has(a.id)) && quota.isAccountEligibleForWarmup(a));
    if (targets.length === 0) {
      return {
        ok: true,
        total: 0,
        success: 0,
        failed: 0,
        skipped: 0,
        triggered: 0,
        attemptedModels: 0,
        succeededModels: 0
      };
    }

    const controller = new AbortController();
    activeWarmupAbort = controller;
    const warmupDepsObj = buildWarmupDeps();
    /** @type {ReturnType<typeof agyWarmup.createAgyCredentialSession> | null} */
    let credentialSession = null;
    const shouldNotifyDone = true;
    notifyStateChanged(false);

    let skipped = 0;
    let attemptedModels = 0;
    let succeededModels = 0;

    try {
      const agyExePath = await agyWarmup.resolveAgyCliExecutable(warmupDepsObj);
      if (controller.signal.aborted) {
        return {
          ok: false,
          aborted: true,
          error: 'Aborted',
          total: targets.length,
          success: 0,
          failed: 0,
          skipped: 0,
          triggered: 0,
          attemptedModels: 0,
          succeededModels: 0
        };
      }
      if (!agyExePath) {
        return {
          ok: false,
          reason: 'agy_cli_not_found',
          error: 'Official Antigravity CLI (agy) not found. Install agy or configure its path in settings.'
        };
      }

      credentialSession = agyWarmup.createAgyCredentialSession(warmupDepsObj);

      let orderedTargets = targets;
      if (credentialSession.usesSystemKeyring) {
        await credentialSession.snapshotOriginal().catch(() => {});
        const origRt = credentialSession.getOriginalRefreshToken();
        if (origRt) {
          const matchIdx = targets.findIndex((acc) => store.getAccountToken(acc.id)?.refreshToken === origRt);
          if (matchIdx > 0) {
            orderedTargets = [
              targets[matchIdx],
              ...targets.slice(0, matchIdx),
              ...targets.slice(matchIdx + 1)
            ];
          }
        }
      }

      const activeCredentialSession = credentialSession;
      const stats = await quota.runSlidingWindowBatch(orderedTargets, {
        concurrency: 1,
        slideDelaySecs: Math.max(0, Math.min(2, Number(cfg.refreshSlideDelaySecs) || 0)),
        signal: controller.signal,
        onProgress: (p) => {
          try {
            options.onWarmupProgress?.({
              current: p.current,
              total: p.total,
              success: p.success,
              failed: p.failed,
              skipped,
              triggered: Math.max(0, p.success - skipped),
              currentEmail: p.item?.email || ''
            });
          } catch (_) {}
          notifyBatchRefreshStateThrottled();
        },
        worker: async (acc) => {
          const res = await warmupSingleAccountInternal(acc.id, {
            signal: controller.signal,
            force: Boolean(opts.force),
            agyExePath,
            credentialSession: activeCredentialSession,
            warmupDeps: warmupDepsObj
          });
          attemptedModels += Number(res.attempted || 0);
          succeededModels += Number(res.succeeded || 0);
          if (res.skipped) {
            skipped += 1;
            return true;
          }
          return res.ok === true;
        }
      });
      return {
        ok: !controller.signal.aborted,
        aborted: controller.signal.aborted,
        total: stats.total,
        success: stats.success,
        failed: stats.failed,
        skipped,
        triggered: Math.max(0, stats.success - skipped),
        attemptedModels,
        succeededModels,
        via: 'agy-cli'
      };
    } finally {
      if (credentialSession) {
        await credentialSession.restore().catch(() => {});
      }
      if (activeWarmupAbort === controller) activeWarmupAbort = null;
      if (shouldNotifyDone) notifyStateChanged(true);
    }
  }

  function cancelWarmup() {
    if (!activeWarmupAbort) return false;
    activeWarmupAbort.abort();
    return true;
  }

  const scheduler = createAntigravityManagerScheduler({
    getConfig: () => store.getConfig(),
    getAccountCount: () => store.listAccounts().filter((a) => !a.disabled && !a.banned && a.hasToken).length,
    onRefreshStateChange: (isNowRefreshing) => {
      if (!isNowRefreshing) resolveRefreshWaiters();
      notifyStateChanged(!isNowRefreshing);
    },
    onRefreshAll: async () => {
      const cfg = store.getConfig();
      const targets = store.listAccounts().filter((a) => !a.disabled && !a.banned && a.hasToken);
      if (targets.length === 0) return { ok: true, total: 0, success: 0, failed: 0 };
      const controller = new AbortController();
      activeRefreshAbort = controller;
      try {
        const stats = await quota.runSlidingWindowBatch(targets, {
          concurrency: cfg.refreshConcurrency,
          slideDelaySecs: cfg.refreshSlideDelaySecs,
          signal: controller.signal,
          onProgress: (p) => {
            try {
              options.onRefreshProgress?.({
                current: p.current,
                total: p.total,
                success: p.success,
                failed: p.failed,
                currentEmail: p.item?.email || ''
              });
            } catch (_) {}
            notifyBatchRefreshStateThrottled();
          },
          worker: async (acc) => {
            await refreshSingleAccountInternal(acc.id, controller.signal);
            return true;
          }
        });
        return { ok: !controller.signal.aborted && stats.success > 0, ...stats };
      } finally {
        if (activeRefreshAbort === controller) activeRefreshAbort = null;
      }
    },
    logger,
    nowSec: nowSecFn,
    pollMs: options.schedulerOptions?.pollMs,
    startupDelayMs: options.schedulerOptions?.startupDelayMs
  });

  function nextOperationId() {
    operationSeq += 1;
    return `sw-${operationSeq}`;
  }

  function isSwitchOperationBusy() {
    return currentOperation !== null || switching || autoSwitchInFlight;
  }

  function isAutoSwitchPausedByPendingSwitch() {
    return Boolean(pausedSwitchState || activeSwitchContext);
  }

  /**
   * Pause auto-switch timers/probes and clear queued limits whenever a desktop switch blocks or enters
   * an unconfirmed / failed state.
   *
   * @param {string} opId
   * @param {string} status
   * @param {string} reasonCode
   */
  function pauseAutoSwitchForSwitchOutcome(opId, status, reasonCode) {
    pausedSwitchState = {
      opId,
      status,
      reasonCode: String(reasonCode || status || ''),
      at: nowMsFn()
    };
    pendingAutoSwitchLimits = null;
    busyDeferralStartedAtMs = 0;
    clearAutoSwitchMonitorTimers();
  }

  function clearPausedSwitchOutcome() {
    const wasPaused = Boolean(pausedSwitchState);
    pausedSwitchState = null;
    if (wasPaused) {
      reconcileAutoSwitchMonitor();
    }
  }

  /**
   * When auto-switch was paused strictly by a pre-flight keyring/unified blocker
   * (no active switch snapshot pending restore), re-check whether the system keyring
   * has unlocked / recovered and resume cleanly.
   *
   * @returns {Promise<boolean>}
   */
  async function tryAutoRecoverUnifiedLoginPauseAsync() {
    const recoverableReason = pausedSwitchState?.reasonCode === 'unified_login_required'
      || pausedSwitchState?.reasonCode === 'keyring_locked'
      || pausedSwitchState?.reasonCode === 'keyring_unavailable';
    if (
      activeSwitchContext
      || pausedSwitchState?.status !== 'backup_blocked'
      || !recoverableReason
    ) {
      return false;
    }
    try {
      const cfg = store.getConfig();
      const baseDeps = {
        nowSec: nowSecFn,
        ...(options.switcherDeps || {}),
        customExecutablePaths: cfg.customExecutablePaths
      };
      const krApi = options.switcherDeps?.keyring || keyring;
      let resolved = false;
      if (typeof krApi.readRawSystemKeyringDetailedAsync === 'function') {
        const detail = await krApi.readRawSystemKeyringDetailedAsync({
          ...baseDeps,
          account: krApi.UNIFIED_ACCOUNT || keyring.UNIFIED_ACCOUNT,
          strictNotFound: true
        });
        if (pausedSwitchState.reasonCode === 'unified_login_required') {
          resolved = detail.status === 'found' && Boolean(detail.raw);
        } else {
          resolved = detail.status === 'found' || detail.status === 'not_found';
        }
      }
      if (!resolved) return false;
      const pausedOpId = pausedSwitchState.opId;
      clearPausedSwitchOutcome();
      if (
        switchResultState
        && switchResultState.status === 'backup_blocked'
        && (
          switchResultState.reasonCode === 'unified_login_required'
          || switchResultState.reasonCode === 'keyring_locked'
          || switchResultState.reasonCode === 'keyring_unavailable'
        )
        && (!pausedOpId || switchResultState.opId === pausedOpId)
      ) {
        switchResultState = null;
      }
      notifyStateChanged(false);
      return true;
    } catch (_) {
      return false;
    }
  }

  /**
   * Update the credential-free `switchResultState` exposed via `getState()`.
   *
   * @param {NonNullable<typeof switchResultState>} nextResult
   */
  function setSanitizedSwitchResult(nextResult) {
    switchResultState = {
      opId: String(nextResult.opId || ''),
      status: nextResult.status,
      stage: nextResult.stage,
      target: String(nextResult.target || 'classic'),
      targetAccountId: nextResult.targetAccountId ? String(nextResult.targetAccountId) : null,
      actualAccountId: nextResult.actualAccountId ? String(nextResult.actualAccountId) : null,
      actualAccountUnimported: Boolean(nextResult.actualAccountUnimported),
      restoredAccountId: nextResult.restoredAccountId ? String(nextResult.restoredAccountId) : null,
      restoredUnimported: Boolean(nextResult.restoredUnimported),
      reasonCode: String(nextResult.reasonCode || ''),
      canReverify: Boolean(nextResult.canReverify),
      canRestore: Boolean(nextResult.canRestore),
      willRestartOnRestore: Boolean(nextResult.willRestartOnRestore),
      desktopLaunched: Boolean(nextResult.desktopLaunched),
      autoSwitchPaused: Boolean(nextResult.autoSwitchPaused),
      isAutoSwitch: Boolean(nextResult.isAutoSwitch),
      updatedAtMs: Number(nextResult.updatedAtMs || nowMsFn())
    };
  }

  function getState() {
    return {
      ...store.getStateForRenderer(),
      isRefreshing: scheduler.isRefreshing(),
      isWarming: warmingAccountIds.size > 0 || activeWarmupAbort !== null,
      warmingAccountIds: [...warmingAccountIds],
      lastRefreshAt: scheduler.getLastRefreshTimestamp(),
      isSwitching: isSwitchOperationBusy(),
      switchingAccountId,
      isAutoSwitching: autoSwitchInFlight,
      classicVersion: cachedClassicVersion,
      lastAutoSwitch,
      switchResult: switchResultState ? { ...switchResultState } : null,
      credentialInconsistency: credentialInconsistency
        ? {
            ...credentialInconsistency,
            inconsistentTargets: [...credentialInconsistency.inconsistentTargets]
          }
        : null
    };
  }

  /**
   * @param {unknown} limitsPayload
   */
  function hasUsableLocalRpcRow(limitsPayload) {
    const providers = Array.isArray(limitsPayload)
      ? limitsPayload
      : (limitsPayload && typeof limitsPayload === 'object' && Array.isArray(/** @type {any} */ (limitsPayload).providers)
          ? /** @type {any} */ (limitsPayload).providers
          : []);
    return providers.some((/** @type {any} */ row) => (
      row && row.provider === 'antigravity' && row.source === 'rpc' && row.status === 'ok'
    ));
  }

  /**
   * @param {string} _reason
   * @param {{ bypassMinInterval?: boolean, fallbackLimits?: unknown }} [opts]
   */
  async function probeAndEvaluateLocalQuota(_reason, opts = {}) {
    if (stopped || typeof options.probeLocalLimits !== 'function') {
      return opts.fallbackLimits ? await onLocalLimitsUpdated(opts.fallbackLimits) : null;
    }
    if (isAutoSwitchPausedByPendingSwitch()) {
      await tryAutoRecoverUnifiedLoginPauseAsync();
    }
    if (credentialInconsistency || isAutoSwitchPausedByPendingSwitch() || !store.getConfig().autoSwitchEnabled) return null;
    if (localProbeInFlight || isSwitchOperationBusy() || isWarmupInFlight()) return null;
    const now = nowMsFn();
    if (!opts.bypassMinInterval && lastLocalProbeAtMs > 0 && now - lastLocalProbeAtMs < AUTO_SWITCH_ACTIVITY_MIN_INTERVAL_MS) {
      return null;
    }
    localProbeInFlight = true;
    const controller = new AbortController();
    activeLocalProbeAbort = controller;
    try {
      const probed = await options.probeLocalLimits({ signal: controller.signal });
      lastLocalProbeAtMs = nowMsFn();
      if (stopped || controller.signal.aborted) return null;
      if (probed && (!opts.fallbackLimits || hasUsableLocalRpcRow(probed))) {
        return await onLocalLimitsUpdated(probed);
      }
      if (opts.fallbackLimits) {
        return await onLocalLimitsUpdated(opts.fallbackLimits);
      }
      return null;
    } catch (_) {
      lastLocalProbeAtMs = nowMsFn();
      if (!stopped && !controller.signal.aborted && opts.fallbackLimits) {
        return await onLocalLimitsUpdated(opts.fallbackLimits);
      }
      return null;
    } finally {
      if (activeLocalProbeAbort === controller) activeLocalProbeAbort = null;
      localProbeInFlight = false;
    }
  }

  /**
   * @param {number} delayMs
   * @param {string} reason
   * @param {boolean} [bypassMinInterval]
   */
  function scheduleLocalQuotaProbe(delayMs, reason, bypassMinInterval = false) {
    if (stopped || credentialInconsistency || isAutoSwitchPausedByPendingSwitch() || typeof options.probeLocalLimits !== 'function' || !store.getConfig().autoSwitchEnabled) return;
    if (localProbeDebounceTimer && !bypassMinInterval) return;
    clearLocalProbeDebounceTimer();
    localProbeDebounceTimer = setTimeout(() => {
      localProbeDebounceTimer = null;
      void probeAndEvaluateLocalQuota(reason, { bypassMinInterval });
    }, delayMs);
    localProbeDebounceTimer.unref?.();
  }

  function reconcileAutoSwitchMonitor() {
    if (stopped || !started || credentialInconsistency || isAutoSwitchPausedByPendingSwitch() || typeof options.probeLocalLimits !== 'function' || !store.getConfig().autoSwitchEnabled) {
      clearAutoSwitchMonitorTimers();
      return;
    }
    if (!autoSwitchMonitorTimer) {
      autoSwitchMonitorTimer = setInterval(() => {
        void probeAndEvaluateLocalQuota('interval');
      }, AUTO_SWITCH_MONITOR_POLL_MS);
      autoSwitchMonitorTimer.unref?.();
    }
  }

  /**
   * @param {unknown} limitsPayload
   * @param {number} maxAgeMs
   */
  function hasFreshLocalRpcRow(limitsPayload, maxAgeMs) {
    const providers = Array.isArray(limitsPayload)
      ? limitsPayload
      : (limitsPayload && typeof limitsPayload === 'object' && Array.isArray(/** @type {any} */ (limitsPayload).providers)
          ? /** @type {any} */ (limitsPayload).providers
          : []);
    const now = nowMsFn();
    return providers.some((/** @type {any} */ row) => {
      if (!row || row.provider !== 'antigravity' || row.source !== 'rpc' || row.status !== 'ok') return false;
      const ts = Date.parse(String(row.updatedAt || ''));
      return Number.isFinite(ts) && ts > 0 && now - ts <= maxAgeMs;
    });
  }

  /**
   * @param {Record<string, any>} patch
   */
  function updateConfig(patch) {
    const src = patch && typeof patch === 'object' ? patch : {};
    const touchedAutoSwitch = AUTO_SWITCH_CONFIG_KEYS.some((key) => Object.prototype.hasOwnProperty.call(src, key));
    if (src.autoSwitchEnabled === true && credentialInconsistency) {
      credentialInconsistency = null;
    }
    if (src.autoSwitchEnabled === true && pausedSwitchState && !activeSwitchContext) {
      pausedSwitchState = null;
    }
    const updated = store.updateConfig(src);
    resetEmptyPoolBackoff();
    if (touchedAutoSwitch) {
      resetAutoSwitchCooldown();
    }
    reconcileAutoSwitchMonitor();
    notifyStateChanged(true);
    if (touchedAutoSwitch && updated.autoSwitchEnabled && !isAutoSwitchPausedByPendingSwitch()) {
      const cachedLimits = options.getLatestLocalLimits?.();
      if (cachedLimits && hasFreshLocalRpcRow(cachedLimits, 15_000) && evaluateTrigger(cachedLimits, updated).triggered) {
        void Promise.resolve(onLocalLimitsUpdated(cachedLimits)).catch(() => {});
      } else if (typeof options.probeLocalLimits === 'function') {
        void probeAndEvaluateLocalQuota('config_change', { bypassMinInterval: true });
      }
    }
    return { ok: true, config: updated };
  }

  /** @param {Record<string, any>} payload */
  function emitOAuthState(payload) {
    try {
      options.onOAuthState?.(payload);
    } catch (_) {}
  }

  function getOAuthState() {
    if (!activeOAuthSession) {
      return {
        active: false,
        flowId: '',
        authUrl: '',
        clientKey: ''
      };
    }
    return {
      active: true,
      flowId: activeOAuthSession.flowId,
      authUrl: activeOAuthSession.authUrl,
      clientKey: activeOAuthSession.clientKey
    };
  }

  /** @param {string} targetFlowId */
  function clearActiveOAuthSessionIfMatch(targetFlowId) {
    if (activeOAuthSession && activeOAuthSession.flowId === targetFlowId) {
      activeOAuthSession = null;
    }
  }

  /**
   * @param {string} [clientKey]
   */
  async function startOAuthLogin(clientKey) {
    if (activeOAuthSession) return { ok: false, error: 'OAuth login already in progress' };
    if (typeof options.openExternal !== 'function') return { ok: false, error: 'openExternal unavailable' };
    lastCompletedOAuthFlow = null;
    const controller = new AbortController();
    /** @type {Awaited<ReturnType<typeof oauth.createOAuthLoginSession>> | null} */
    let session = null;
    try {
      session = await oauth.createOAuthLoginSession({
        clientKey,
        fetch: options.fetch,
        signal: controller.signal
      });
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }

    const flowId = session.flowId;
    const completionPromise = (async () => {
      try {
        const { identity, token } = await session.waitForResult();
        const saved = store.upsertAccount({
          email: identity.email,
          name: identity.name,
          disabled: false,
          disabledReason: '',
          disabledAt: null
        }, token);
        if (!saved?.id) return { ok: false, error: 'Failed to store OAuth account' };
        lastCompletedOAuthFlow = {
          flowId,
          state: session.state,
          accountId: saved.id,
          email: saved.email || identity.email,
          completedAtMs: nowMsFn()
        };
        clearActiveOAuthSessionIfMatch(flowId);
        resetEmptyPoolBackoff();
        try {
          await refreshSingleAccountInternal(saved.id, undefined, { forceProbe: false });
        } catch (_) {}
        const finalAccount = store.getAccount(saved.id);
        notifyStateChanged(true);
        emitOAuthState({
          active: false,
          completed: true,
          flowId,
          authUrl: '',
          clientKey: session.clientKey,
          account: finalAccount
        });
        return { ok: true, flowId, account: finalAccount };
      } catch (error) {
        clearActiveOAuthSessionIfMatch(flowId);
        emitOAuthState({
          active: false,
          completed: false,
          flowId,
          authUrl: '',
          clientKey: session.clientKey
        });
        return { ok: false, error: error instanceof Error ? error.message : String(error) };
      }
    })();

    activeOAuthSession = {
      flowId,
      state: session.state,
      authUrl: session.authUrl,
      clientKey: session.clientKey,
      session,
      controller,
      completionPromise
    };

    emitOAuthState({
      active: true,
      flowId,
      authUrl: session.authUrl,
      clientKey: session.clientKey
    });

    try {
      await Promise.resolve(options.openExternal(session.authUrl));
    } catch (err) {
      (logger.warn || console.warn)(`[antigravity-manager] openExternal failed during OAuth login: ${err instanceof Error ? err.message : String(err)}`);
    }

    return await completionPromise;
  }

  /**
   * Manually submit a pasted OAuth callback URL or authorization code.
   * Matches Antigravity-Manager v5.0.6 PR #4196 (Fixes #4193): if the browser loopback callback
   * already saved the account and cleared the active flow, report success instead of "No active OAuth flow".
   *
   * @param {string} codeInput
   * @param {{ flowId?: string }} [opts]
   */
  async function submitOAuthCode(codeInput, opts = {}) {
    /** @type {{ code: string, state: string | null }} */
    let parsed;
    try {
      parsed = oauth.parseManualOAuthInput(codeInput);
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }

    const current = activeOAuthSession;
    if (current) {
      try {
        const submitRes = await current.session.submitManualCode(codeInput);
        const finalRes = await current.completionPromise;
        return {
          ...finalRes,
          ...(submitRes?.alreadyCompleted ? { alreadyCompleted: true } : {})
        };
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) };
      }
    }

    const recent = lastCompletedOAuthFlow;
    const requestedFlowId = typeof opts?.flowId === 'string' ? opts.flowId.trim() : '';
    const isRecent = Boolean(recent && nowMsFn() - recent.completedAtMs <= 10 * 60_000);
    if (recent && isRecent) {
      if (parsed.state) {
        if (oauth.timingSafeEqualStr(parsed.state, recent.state)) {
          return {
            ok: true,
            alreadyCompleted: true,
            flowId: recent.flowId,
            account: store.getAccount(recent.accountId)
          };
        }
        if (requestedFlowId && requestedFlowId === recent.flowId) {
          return { ok: false, error: 'OAuth state mismatch (CSRF protection)' };
        }
      } else if (!requestedFlowId || requestedFlowId === recent.flowId) {
        return {
          ok: true,
          alreadyCompleted: true,
          flowId: recent.flowId,
          account: store.getAccount(recent.accountId)
        };
      }
    }

    return { ok: false, error: 'No active OAuth flow found. Please start OAuth login first.' };
  }

  function cancelOAuthLogin() {
    if (!activeOAuthSession) return false;
    const current = activeOAuthSession;
    activeOAuthSession = null;
    current.controller.abort();
    current.session.cancel();
    emitOAuthState({
      active: false,
      completed: false,
      flowId: current.flowId,
      authUrl: '',
      clientKey: current.clientKey
    });
    return true;
  }

  /**
   * @param {string} content
   * @param {{ refreshAfterImport?: boolean }} [opts]
   */
  async function importFromString(content, opts = {}) {
    const entries = importExport.parseImportEntriesFromString(content);
    if (entries.length === 0) {
      return { ok: false, error: 'No valid refresh tokens (1//...) or exported JSON accounts found' };
    }
    const result = await importExport.batchImportRefreshTokens(entries, {
      store,
      fetch: options.fetch,
      onProgress: (p) => {
        try { options.onImportProgress?.(p); } catch (_) {}
      }
    });
    if (result.accountIds.length > 0) resetEmptyPoolBackoff();
    notifyStateChanged(true);
    if (opts.refreshAfterImport && result.accountIds.length > 0) {
      await refreshAccounts(result.accountIds);
    }
    return { ok: true, ...result };
  }

  /**
   * @param {string} dirPath
   */
  function importDataDir(dirPath) {
    const targetDir = dirPath || importExport.defaultManagerDataDir();
    const res = importExport.importFromManagerDataDir(targetDir, { store });
    if (res.imported > 0) resetEmptyPoolBackoff();
    notifyStateChanged(true);
    return { ok: true, ...res };
  }

  /**
   * @param {string} dbPath
   * @param {{ refreshAfterImport?: boolean }} [opts]
   */
  async function importStateDb(dbPath, opts = {}) {
    const saved = await importExport.importFromStateDbFile(dbPath, {
      store,
      fetch: options.fetch
    });
    if (saved?.id) resetEmptyPoolBackoff();
    if (opts.refreshAfterImport !== false && saved?.id) {
      try { await refreshSingleAccountInternal(saved.id); } catch (_) {}
    }
    notifyStateChanged(true);
    return { ok: true, account: store.getAccount(saved.id) };
  }

  async function scanLocalAccounts() {
    const cfg = store.getConfig();
    const result = await importExport.scanAndImportLocalAccounts({
      store,
      fetch: options.fetch,
      processManager,
      customExecutablePaths: cfg.customExecutablePaths,
      ...(options.scanDeps || {}),
      onProgress: (/** @type {any} */ p) => {
        try { options.onImportProgress?.(p); } catch (_) {}
      }
    });
    if (result.accountIds.length > 0) resetEmptyPoolBackoff();
    notifyStateChanged(true);
    if (result.accountIds.length > 0) {
      await refreshAccounts(result.accountIds);
    }
    if (result.total === 0) {
      const hint = Array.isArray(result.warnings) && result.warnings.length > 0
        ? ` (${result.warnings[0]})`
        : '';
      return {
        ok: false,
        noAccountsFound: true,
        error: `No local Antigravity accounts found across Classic, IDE, AGY CLI, Keyring, or ACP${hint}`,
        ...result
      };
    }
    if (result.success === 0 && result.failed > 0) {
      return {
        ok: false,
        error: result.errors?.[0] || 'Failed to import discovered local accounts',
        ...result
      };
    }
    return { ok: true, ...result };
  }

  /**
   * @param {string} [v1Dir]
   */
  async function importV1Dir(v1Dir) {
    const dir = v1Dir || path.join(os.homedir(), '.antigravity-agent');
    const result = await importExport.importFromV1Dir(dir, {
      store,
      fetch: options.fetch,
      onProgress: (/** @type {any} */ p) => {
        try { options.onImportProgress?.(p); } catch (_) {}
      }
    });
    if (result.accountIds.length > 0) resetEmptyPoolBackoff();
    notifyStateChanged(true);
    if (result.accountIds.length > 0) {
      await refreshAccounts(result.accountIds);
    }
    return { ok: true, ...result };
  }

  /**
   * @param {string[]} [accountIds]
   */
  function exportJson(accountIds = []) {
    return importExport.exportAccountsToJson(store, accountIds);
  }

  /**
   * @param {unknown} limitsPayload
   * @returns {string}
   */
  function extractLocalRpcAccountEmail(limitsPayload) {
    const providers = Array.isArray(limitsPayload)
      ? limitsPayload
      : (limitsPayload && typeof limitsPayload === 'object' && Array.isArray(/** @type {any} */ (limitsPayload).providers)
          ? /** @type {any} */ (limitsPayload).providers
          : []);
    for (const row of providers) {
      if (row && row.provider === 'antigravity' && row.source === 'rpc' && row.status === 'ok') {
        const email = String(row.accountEmail || '').trim().toLowerCase();
        if (email) return email;
      }
    }
    return '';
  }

  /**
   * Wait up to `ms` while keeping the event loop alive for awaited callers,
   * settling early if `stop()` is called.
   * @param {number} ms
   * @returns {Promise<void>}
   */
  function waitVerifyDelay(ms) {
    if (stopped) return Promise.resolve();
    return new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(t);
        stopWaiters.delete(finish);
        resolve();
      };
      const t = setTimeout(finish, ms);
      stopWaiters.add(finish);
    });
  }

  /**
   * Build `desktopIdentity` options scoped to the current host or isolated test `switcherDeps`.
   *
   * @param {Record<string, any>} baseDeps
   * @param {AbortSignal} [signal]
   */
  function buildIdentityVerifyBaseOpts(baseDeps, signal) {
    const platform = baseDeps.platform || process.platform;
    const homeDir = baseDeps.home || baseDeps.homeDir || os.homedir();
    const env = baseDeps.env || process.env;
    return {
      platform,
      homeDir,
      env,
      probeDeps: {
        ...baseDeps,
        platform,
        homeDir,
        env
      },
      processManager: baseDeps.processManager || processManager,
      ...(signal ? { signal } : {})
    };
  }

  /**
   * Map a `reasonCode` to a clear, non-sensitive English fallback error string for programmatic callers.
   *
   * @param {string} status
   * @param {string} reasonCode
   * @returns {string}
   */
  function describeSwitchFailureMessage(status, reasonCode) {
    if (status === 'backup_blocked') {
      if (reasonCode === 'keyring_locked' || reasonCode === 'keyring_unavailable') {
        return 'Unable to back up the current account completely because the system keyring is locked or unavailable; original login has been preserved.';
      }
      if (reasonCode === 'unified_marker_invalid' || reasonCode === 'UNIFIED_MARKER_INVALID') {
        return 'Antigravity unified session marker path is invalid (symlink or directory); original login has been preserved.';
      }
      if (reasonCode === 'unified_login_required' || reasonCode === 'UNIFIED_KEYRING_NOT_FOUND') {
        return 'Antigravity unified session requires signing in once via the official Antigravity window before switching; original login has been preserved.';
      }
      if (reasonCode === 'ambiguous_instances') {
        return 'Multiple Antigravity desktop instances were detected; unable to determine the unique switch target, so the original login has been preserved.';
      }
      if (reasonCode === 'original_identity_unconfirmed') {
        return 'Unable to confirm the currently logged-in Antigravity desktop account; original login has been preserved.';
      }
      return `Unable to complete pre-switch backup (${reasonCode || 'backup_blocked'}); original login has been preserved.`;
    }
    if (status === 'needs_login') {
      return `Antigravity desktop requires official authorization (${reasonCode || 'auth_invalid'}). Complete sign-in in the open window and click Reverify, or restore the previous account.`;
    }
    if (status === 'wrong_account') {
      return 'Antigravity desktop is signed into a different account than the selected target. Complete sign-in and click Reverify, or restore the previous account.';
    }
    if (status === 'unconfirmed') {
      return `Antigravity desktop identity could not be confirmed yet (${reasonCode || 'timeout'}). Auto-switch and task resume are paused; click Reverify when ready.`;
    }
    if (status === 'launch_failed') {
      return 'Antigravity desktop failed to start after updating credentials. You can restore the previous account.';
    }
    if (status === 'write_failed') {
      return `Failed to write all local Antigravity credentials (${reasonCode || 'write_failed'}).`;
    }
    if (status === 'restore_failed') {
      if (reasonCode === 'original_grant_expired_needs_official_login') {
        return 'Original local credentials were restored, but the authorization has expired; please sign in through the official Antigravity window.';
      }
      if (reasonCode === 'external_modification_conflict' || reasonCode === 'external_account_active') {
        return 'Local Antigravity credentials or signed-in account changed externally; automatic overwrite was skipped to protect the current session.';
      }
      return `Failed to restore previous account (${reasonCode || 'restore_failed'}).`;
    }
    return `Switch did not complete (${status})`;
  }

  /**
   * Read-only pre-switch verification & full in-memory target snapshot executed BEFORE any token refresh,
   * pool refresh, device profile mutation, process signal, or credential write.
   *
   * If a previous desktop switch in this main-process lifetime left the window in an unauthenticated
   * state (`needs_login` / `write_failed` / `launch_failed`), preserves the original pre-switch account A
   * snapshot rather than overwriting A's backup with B's failed state.
   *
   * @param {{
   *   plan: Awaited<ReturnType<typeof switcher.resolveSwitchPlanAsync>>,
   *   syncAgyCli: boolean,
   *   signal?: AbortSignal
   * }} params
   * @returns {Promise<
   *   | {
   *       ok: true,
   *       originalIdentity: { status: 'logged_in' | 'logged_out' | 'offline', email: string, importedAccountId: string | null, instance: Record<string, any> | null },
   *       snapshot: any,
   *       carriedForwardOriginal: boolean
   *     }
   *   | {
   *       ok: false,
   *       status: 'backup_blocked',
   *       stage: 'precheck',
   *       reasonCode: string,
   *       failedTarget?: string,
   *       error: string
   *     }
   * >}
   */
  async function prepareProtectedDesktopContextAsync({ plan, syncAgyCli, signal }) {
    const idOpts = buildIdentityVerifyBaseOpts(plan.credDeps, signal);

    /** @type {{ status: 'logged_in' | 'logged_out' | 'offline', email: string, importedAccountId: string | null, instance: Record<string, any> | null }} */
    let liveIdentity = {
      status: 'offline',
      email: '',
      importedAccountId: null,
      instance: null
    };

    if (plan.running && !plan.isIde) {
      const hasMultiplePreRestartCandidates = Array.isArray(plan.preRestartInstances) && plan.preRestartInstances.length > 1;
      const inspected = await identityVerifier.inspectCurrent({
        ...idOpts,
        ...(hasMultiplePreRestartCandidates ? {} : { expectedUserDataDir: plan.runningUserDataDir }),
        expectedExePath: plan.activeExePath
      });
      if (inspected.status === 'logged_in' && inspected.email) {
        const matched = store.findAccountByEmail(inspected.email);
        liveIdentity = {
          status: 'logged_in',
          email: inspected.email,
          importedAccountId: matched?.id || null,
          instance: inspected.instance || null
        };
      } else if (inspected.status === 'needs_login') {
        liveIdentity = {
          status: 'logged_out',
          email: '',
          importedAccountId: null,
          instance: inspected.instance || null
        };
      } else {
        const precheckReason = inspected.reasonCode === 'ambiguous_instances'
          ? 'ambiguous_instances'
          : 'original_identity_unconfirmed';
        return {
          ok: false,
          status: /** @type {const} */ ('backup_blocked'),
          stage: /** @type {const} */ ('precheck'),
          reasonCode: precheckReason,
          error: describeSwitchFailureMessage('backup_blocked', precheckReason)
        };
      }
    }

    const snapOutcome = await desktopSwitchSnapshot.captureDesktopSwitchSnapshotAsync({
      effectiveTarget: plan.effectiveTarget,
      syncAgyCli,
      deps: plan.credDeps
    });
    if (!snapOutcome.ok || !snapOutcome.snapshot) {
      return {
        ok: false,
        status: /** @type {const} */ ('backup_blocked'),
        stage: /** @type {const} */ ('precheck'),
        reasonCode: snapOutcome.reasonCode || 'backup_incomplete',
        failedTarget: snapOutcome.failedTarget || '',
        error: describeSwitchFailureMessage('backup_blocked', snapOutcome.reasonCode || 'backup_incomplete')
      };
    }

    // Carry forward an existing valid original-account backup when retrying from an unauthenticated
    // failed switch window so a second consecutive failure never loses A's original backup!
    if (
      activeSwitchContext
      && activeSwitchContext.originalIdentity.status === 'logged_in'
      && liveIdentity.status !== 'logged_in'
    ) {
      return {
        ok: true,
        originalIdentity: {
          ...activeSwitchContext.originalIdentity,
          instance: liveIdentity.instance || activeSwitchContext.originalIdentity.instance
        },
        snapshot: activeSwitchContext.snapshot,
        carriedForwardOriginal: true
      };
    }

    // When Classic is offline (not running), infer original account from unified/ordinary keyring or files if present
    if (!plan.running && !plan.isIde) {
      const snapEmail = String(
        snapOutcome.snapshot.keyring.unified.parsed?.email
        || snapOutcome.snapshot.keyring.primary.parsed?.email
        || snapOutcome.snapshot.files.get('google_accounts')?.parsedJson?.active
        || ''
      ).trim().toLowerCase();
      const hasAnyStoredCred = snapOutcome.snapshot.keyring.unified.status === 'present'
        || snapOutcome.snapshot.keyring.primary.status === 'present'
        || [...snapOutcome.snapshot.files.values()].some((f) => f.status === 'present' && f.id !== 'google_accounts');
      if (snapEmail || hasAnyStoredCred) {
        const matched = snapEmail ? store.findAccountByEmail(snapEmail) : null;
        liveIdentity = {
          status: 'logged_in',
          email: snapEmail,
          importedAccountId: matched?.id || null,
          instance: null
        };
      } else {
        liveIdentity = {
          status: 'logged_out',
          email: '',
          importedAccountId: null,
          instance: null
        };
      }
    }

    return {
      ok: true,
      originalIdentity: liveIdentity,
      snapshot: snapOutcome.snapshot,
      carriedForwardOriginal: false
    };
  }

  /**
   * Commit a verified switch result exactly once per `opId`.
   *
   * @param {{
   *   opId: string,
   *   slot: 'classic' | 'ide' | 'agy' | 'acp',
   *   account: Record<string, any>,
   *   syncAgyCli: boolean,
   *   agyCliFilesSynced: boolean,
   *   isAutoSwitch: boolean
   * }} params
   */
  function commitVerifiedSwitchOnce({ opId, slot, account, syncAgyCli, agyCliFilesSynced, isAutoSwitch }) {
    if (committedOperationIds.has(opId)) {
      return { alreadyCommitted: true };
    }
    store.commitActiveSwitch({
      slot,
      accountId: account.id,
      syncAgyCli: Boolean(syncAgyCli && agyCliFilesSynced),
      touchLastUsed: true,
      nowSec: nowSecFn()
    });
    committedOperationIds.add(opId);
    if (committedOperationIds.size > 64) {
      const oldest = committedOperationIds.values().next().value;
      if (oldest) committedOperationIds.delete(oldest);
    }

    lastSwitchCompletedAtMs = nowMsFn();
    if (credentialInconsistency && (slot === 'agy' || Boolean(syncAgyCli && agyCliFilesSynced))) {
      credentialInconsistency = null;
    }
    if (!isAutoSwitch && account.email) {
      manualAck = {
        email: String(account.email).trim().toLowerCase(),
        sinceMs: nowMsFn(),
        windowKeys: null
      };
    }
    if (!isAutoSwitch && !autoSwitchInFlight) {
      resetAutoSwitchCooldown();
    }
    activeSwitchContext = null;
    clearPausedSwitchOutcome();
    setSanitizedSwitchResult({
      opId,
      status: 'verified',
      stage: 'verify',
      target: slot,
      targetAccountId: account.id,
      actualAccountId: account.id,
      actualAccountUnimported: false,
      restoredAccountId: null,
      restoredUnimported: false,
      reasonCode: '',
      canReverify: false,
      canRestore: false,
      willRestartOnRestore: false,
      desktopLaunched: true,
      autoSwitchPaused: false,
      isAutoSwitch,
      updatedAtMs: nowMsFn()
    });
    return { alreadyCommitted: false };
  }

  /**
   * @param {string} accountId
   * @param {string} [targetClient]
   * @param {{
   *   forceRestart?: boolean,
   *   verifyHotSwitch?: boolean,
   *   autoResume?: boolean,
   *   isAutoSwitch?: boolean,
   *   syncAgyCli?: boolean,
   *   triggeredFromEmail?: string,
   *   triggerLabel?: string,
   *   preWriteCheck?: () => Promise<any>,
   *   verifiedWslScope?: any,
   *   _sharedOp?: { opId: string, controller: AbortController },
   *   _preparedPlan?: Awaited<ReturnType<typeof switcher.resolveSwitchPlanAsync>>,
   *   _preparedDesktopCtx?: Awaited<ReturnType<typeof prepareProtectedDesktopContextAsync>>
   * }} [switchOpts]
   */
  async function switchAccountTo(accountId, targetClient, switchOpts = {}) {
    const ownsOpLock = !switchOpts?._sharedOp;
    if (ownsOpLock) {
      if (isSwitchOperationBusy()) return { ok: false, status: 'busy', error: 'Account switch already in progress' };
      if (isWarmupInFlight()) {
        return { ok: false, status: 'busy', error: 'Quota kick is already in progress' };
      }
    }
    const account = store.getAccount(accountId);
    if (!account) return { ok: false, error: 'Account not found' };
    const tokenData = store.getAccountToken(accountId);
    if (!tokenData) return { ok: false, error: 'Account has no stored token' };
    const cfg = store.getConfig();
    const target = targetClient || cfg.defaultSwitchTarget || 'auto';

    const op = switchOpts?._sharedOp || {
      opId: nextOperationId(),
      controller: new AbortController()
    };
    const opId = op.opId;
    if (ownsOpLock) {
      currentOperation = {
        opId,
        kind: switchOpts?.isAutoSwitch ? 'auto' : 'manual',
        controller: op.controller
      };
    }

    const baseSwitcherDeps = {
      nowSec: nowSecFn,
      ...(options.switcherDeps || {}),
      fetch: options.fetch,
      signal: op.controller.signal,
      customExecutablePaths: cfg.customExecutablePaths,
      ...(switchOpts?.syncAgyCli ? { syncAgyCli: true } : {}),
      ...(typeof switchOpts?.preWriteCheck === 'function' ? { preWriteCheck: switchOpts.preWriteCheck } : {}),
      ...(switchOpts?.verifiedWslScope !== undefined ? { verifiedWslScope: switchOpts.verifiedWslScope } : {})
    };

    const shouldAutoResume = (
      cfg.autoResumeEnabled !== false
      && switchOpts?.autoResume !== false
      && (!options.switcherDeps || Boolean(options.taskResumeDeps))
    );
    const nowForRecent = nowMsFn();
    for (const [cid, seenAt] of recentRunningConversations) {
      if (nowForRecent - seenAt > 5 * 60_000) recentRunningConversations.delete(cid);
    }
    const resumeApi = /** @type {typeof taskResume} */ (options.taskResumeDeps?.api || taskResume);

    pendingAutoSwitchLimits = null;
    busyDeferralStartedAtMs = 0;
    switching = true;
    switchingAccountId = account.id;
    notifyStateChanged(false);
    let syncHubOnFinish = false;

    try {
      // 1. Read-only target & process plan resolution
      const plan = switchOpts?._preparedPlan || await switcher.resolveSwitchPlanAsync({
        targetClient: target,
        forceRestart: Boolean(switchOpts?.forceRestart),
        deps: baseSwitcherDeps
      });
      if (plan.kind === 'desktop' && !plan.isIde && plan.detectedVersion) {
        cachedClassicVersion = plan.detectedVersion;
      }

      const useDesktopProtection = Boolean(hasDesktopProtectionScope && plan.kind === 'desktop' && !plan.isIde);

      // 2. Pre-switch current-account verification & in-memory backup BEFORE any refresh or mutation
      /** @type {Awaited<ReturnType<typeof prepareProtectedDesktopContextAsync>> | null} */
      let preparedDesktop = switchOpts?._preparedDesktopCtx || null;
      if (useDesktopProtection && !preparedDesktop) {
        preparedDesktop = await prepareProtectedDesktopContextAsync({
          plan,
          syncAgyCli: Boolean(switchOpts?.syncAgyCli),
          signal: op.controller.signal
        });
      }

      if (useDesktopProtection && (!preparedDesktop || !preparedDesktop.ok)) {
        const reasonCode = preparedDesktop?.reasonCode || 'backup_blocked';
        const errText = preparedDesktop?.error || describeSwitchFailureMessage('backup_blocked', reasonCode);
        pauseAutoSwitchForSwitchOutcome(opId, 'backup_blocked', reasonCode);
        setSanitizedSwitchResult({
          opId,
          status: 'backup_blocked',
          stage: 'precheck',
          target: plan.activeSlot,
          targetAccountId: account.id,
          actualAccountId: null,
          actualAccountUnimported: false,
          restoredAccountId: null,
          restoredUnimported: false,
          reasonCode,
          canReverify: false,
          canRestore: Boolean(activeSwitchContext && activeSwitchContext.originalIdentity.status === 'logged_in'),
          willRestartOnRestore: Boolean(activeSwitchContext && plan.running),
          desktopLaunched: Boolean(plan.running),
          autoSwitchPaused: Boolean(cfg.autoSwitchEnabled),
          isAutoSwitch: Boolean(switchOpts?.isAutoSwitch),
          updatedAtMs: nowMsFn()
        });
        return {
          ok: false,
          opId,
          status: 'backup_blocked',
          stage: 'precheck',
          target: plan.activeSlot,
          reasonCode,
          error: errText
        };
      }

      const interruptedBeforeSwitch = shouldAutoResume
        ? resumeApi.snapshotInterruptedConversations({
            ...(options.taskResumeDeps || {}),
            recentlyRunningIds: recentRunningConversations.keys(),
            nowMs: nowForRecent,
            onlyActivelyRunning: !switchOpts?.isAutoSwitch,
            allowRecentQuotaExhausted: !switchOpts?.isAutoSwitch,
            targetClient: target
          })
        : [];

      // 3. Stage in-memory context for protected Classic desktop switch
      const hadOriginalAccount = Boolean(
        preparedDesktop?.ok && preparedDesktop.originalIdentity.status === 'logged_in'
      );
      if (useDesktopProtection && preparedDesktop?.ok) {
        activeSwitchContext = {
          opId,
          targetAccountId: account.id,
          targetEmail: String(account.email || '').trim().toLowerCase(),
          targetSlot: 'classic',
          syncAgyCli: Boolean(switchOpts?.syncAgyCli),
          agyCliFilesSynced: false,
          wasRunningBeforeSwitch: Boolean(plan.running),
          desktopLaunched: Boolean(plan.running),
          exePath: plan.activeExePath,
          restartArgs: plan.activeArgs,
          userDataDir: plan.runningUserDataDir,
          credDeps: plan.credDeps,
          originalIdentity: preparedDesktop.originalIdentity,
          preRestartInstances: plan.preRestartInstances,
          launchedInstance: null,
          snapshot: preparedDesktop.snapshot,
          writeSettled: false,
          isAutoSwitch: Boolean(switchOpts?.isAutoSwitch),
          triggerLabel: String(switchOpts?.triggerLabel || '')
        };
      }

      const switcherDepsObj = {
        ...baseSwitcherDeps,
        ...(plan.kind === 'desktop'
          ? {
              deferActiveCommit: true,
              ...(useDesktopProtection
                ? {
                    disableDbFileBackup: true,
                    ...(preparedDesktop?.ok && preparedDesktop.originalIdentity.instance
                      ? { targetInstance: preparedDesktop.originalIdentity.instance }
                      : {}),
                    onAfterCloseVerifySnapshot: async () => {
                      if (!activeSwitchContext) return;
                      activeSwitchContext.desktopLaunched = false;
                      // Skip pre-write snapshot check when a preceding hot-switch
                      // already intentionally wrote the target credentials and we
                      // are now falling back to a full desktop restart.
                      if (activeSwitchContext.writeSettled) return;
                      if (!(preparedDesktop?.ok && preparedDesktop.carriedForwardOriginal)) {
                        const intact = await desktopSwitchSnapshot.verifySnapshotIntactAfterCloseAsync(
                          activeSwitchContext.snapshot,
                          plan.credDeps
                        );
                        if (!intact.intact) {
                          const extErr = new Error(intact.error || 'Local credentials changed externally while closing Antigravity');
                          /** @type {any} */ (extErr).code = 'EXTERNAL_CREDENTIAL_CHANGE_ON_CLOSE';
                          /** @type {any} */ (extErr).reasonCode = intact.reasonCode || 'external_change_on_close';
                          /** @type {any} */ (extErr).stage = 'close';
                          /** @type {any} */ (extErr).beforeWrite = true;
                          throw extErr;
                        }
                      }
                    },
                    onAfterWriteSettled: async (/** @type {string[]} */ touched) => {
                      if (!activeSwitchContext) return;
                      await desktopSwitchSnapshot.recordPostWriteFootprintAsync(
                        activeSwitchContext.snapshot,
                        touched,
                        plan.credDeps
                      );
                      activeSwitchContext.writeSettled = true;
                    }
                  }
                : {})
            }
          : {})
      };

      /** @type {any} */
      let res = await switcher.switchAccount({
        account,
        tokenData,
        targetClient: target,
        forceRestart: Boolean(switchOpts?.forceRestart),
        plan,
        store,
        deps: switcherDepsObj
      });

      if (stopped || currentOperation?.opId !== opId) {
        return { ok: false, opId, status: 'unconfirmed', reasonCode: 'stale_operation', error: 'Switch superseded or service stopped' };
      }

      if (activeSwitchContext) {
        activeSwitchContext.agyCliFilesSynced = Boolean(res?.agyCliFilesSynced);
        activeSwitchContext.desktopLaunched = Boolean(res?.launched);
      }

      // 4a. Non-desktop targets (`agy` CLI / `acp`) already verified and committed atomically inside `switcher`
      if (plan.kind !== 'desktop') {
        const switchRaw = res;
        res = switchRaw?.ok
          ? {
              ok: true,
              opId,
              target: switchRaw.target || target,
              mode: switchRaw.mode,
              ...(Number.isFinite(Number(switchRaw.restartedProcesses))
                ? { restartedProcesses: Number(switchRaw.restartedProcesses) }
                : {}),
              accountId: switchRaw.accountId || account.id
            }
          : {
              ok: false,
              opId,
              error: switchRaw?.error || 'Account switch failed'
            };
        if (res.ok) {
          syncHubOnFinish = true;
          lastSwitchCompletedAtMs = nowMsFn();
          const normalizedTarget = String(res.target || target || '').trim().toLowerCase();
          if (credentialInconsistency && (normalizedTarget === 'agy' || Boolean(switchOpts?.syncAgyCli))) {
            credentialInconsistency = null;
            reconcileAutoSwitchMonitor();
          }
          if (!switchOpts?.isAutoSwitch && account.email) {
            manualAck = {
              email: String(account.email).trim().toLowerCase(),
              sinceMs: nowMsFn(),
              windowKeys: null
            };
          }
          if (!autoSwitchInFlight) {
            resetAutoSwitchCooldown();
          }
          if (shouldAutoResume && interruptedBeforeSwitch.length > 0 && !stopped) {
            try {
              const resumeOutcome = await resumeApi.resumeInterruptedConversations(interruptedBeforeSwitch, {
                ...(options.taskResumeDeps || {}),
                customExecutablePaths: cfg.customExecutablePaths,
                prompt: cfg.autoResumePrompt,
                targetClient: String(res.target || target)
              });
              if (resumeOutcome.resumedIds.length > 0) {
                for (const cid of resumeOutcome.resumedIds) recentRunningConversations.delete(cid);
              }
              res = {
                ...res,
                resumedConversations: resumeOutcome.resumedIds,
                resumedCount: resumeOutcome.resumedIds.length,
                ...(resumeOutcome.error ? { resumeError: resumeOutcome.error } : {})
              };
            } catch (resumeErr) {
              res = {
                ...res,
                resumedConversations: [],
                resumedCount: 0,
                resumeError: resumeErr instanceof Error ? resumeErr.message : String(resumeErr)
              };
            }
          }
        }
        return res;
      }

      // 4b. Legacy hot-switch check (IDE or legacy <2.40 Classic without unified markers)
      if (
        res?.ok
        && res?.mode === 'hot'
        && !switchOpts?.forceRestart
        && switchOpts?.verifyHotSwitch !== false
        && typeof options.probeLocalLimits === 'function'
        && account.email
      ) {
        const expectedEmail = String(account.email || '').trim().toLowerCase();
        let verifiedLiveEmail = '';
        for (let attempt = 0; attempt < HOT_SWITCH_VERIFY_ATTEMPTS; attempt += 1) {
          await waitVerifyDelay(HOT_SWITCH_VERIFY_DELAY_MS);
          if (stopped || currentOperation?.opId !== opId) break;
          try {
            const verifySnapshot = await options.probeLocalLimits();
            verifiedLiveEmail = extractLocalRpcAccountEmail(verifySnapshot);
          } catch (_) {
            verifiedLiveEmail = '';
          }
          if (verifiedLiveEmail) break;
        }
        const effectivePlatform = options.switcherDeps?.platform || (!options.switcherDeps ? process.platform : '');
        const unverifiedOnWin32 = !verifiedLiveEmail && effectivePlatform === 'win32';
        if (!stopped && currentOperation?.opId === opId && expectedEmail && ((verifiedLiveEmail && verifiedLiveEmail !== expectedEmail) || unverifiedOnWin32)) {
          lastUnverifiedHotSwitch = null;
          logger.warn?.(
            verifiedLiveEmail
              ? `Hot-switch kept ${verifiedLiveEmail} instead of ${expectedEmail}; falling back to full restart`
              : `Hot-switch left live RPC account unverified on Windows for ${expectedEmail}; falling back to full restart`
          );
          const restartPlan = await switcher.resolveSwitchPlanAsync({
            targetClient: target,
            forceRestart: true,
            deps: baseSwitcherDeps
          });
          res = await switcher.switchAccount({
            account,
            tokenData,
            targetClient: target,
            forceRestart: true,
            plan: restartPlan,
            store,
            deps: switcherDepsObj
          });
          if (activeSwitchContext) {
            activeSwitchContext.agyCliFilesSynced = Boolean(res?.agyCliFilesSynced);
            activeSwitchContext.desktopLaunched = Boolean(res?.launched);
          }
        } else if (verifiedLiveEmail) {
          lastUnverifiedHotSwitch = null;
        } else if (switchOpts?.triggeredFromEmail) {
          lastUnverifiedHotSwitch = {
            fromEmail: String(switchOpts.triggeredFromEmail).trim().toLowerCase(),
            at: nowMsFn()
          };
        }
      } else if (res?.ok && res?.mode === 'restart') {
        lastUnverifiedHotSwitch = null;
      }

      if (stopped || currentOperation?.opId !== opId) {
        return { ok: false, opId, status: 'unconfirmed', reasonCode: 'stale_operation', error: 'Switch superseded or service stopped' };
      }

      // 5. Target Classic Desktop Instance Identity Verification (before committing active account or resuming tasks!)
      /** @type {Record<string, any> | null} */
      let verifiedDesktopInstance = null;
      if (useDesktopProtection && res?.launched) {
        const idVerifyOpts = buildIdentityVerifyBaseOpts(plan.credDeps, op.controller.signal);
        const verifyOutcome = await identityVerifier.waitForTarget({
          ...idVerifyOpts,
          expectedEmail: account.email,
          expectedUserDataDir: res.runningUserDataDir ?? plan.runningUserDataDir,
          expectedExePath: res.activeExePath ?? plan.activeExePath,
          excludedInstances: res.preRestartInstances ?? plan.preRestartInstances,
          launchHandle: res.launchHandle || null,
          timeoutMs: DESKTOP_COLD_START_VERIFY_TIMEOUT_MS,
          pollIntervalMs: DESKTOP_VERIFY_POLL_INTERVAL_MS
        });

        if (stopped || currentOperation?.opId !== opId) {
          return { ok: false, opId, status: 'unconfirmed', reasonCode: 'stale_operation', error: 'Switch superseded or service stopped' };
        }

        if (verifyOutcome.status !== 'verified') {
          if (activeSwitchContext) {
            activeSwitchContext.launchedInstance = verifyOutcome.instance || null;
            activeSwitchContext.desktopLaunched = verifyOutcome.status !== 'launch_failed';
          }
          const failStatus = verifyOutcome.status === 'launch_failed'
            ? 'launch_failed'
            : (verifyOutcome.status === 'needs_login'
                ? 'needs_login'
                : (verifyOutcome.status === 'wrong_account' ? 'wrong_account' : 'unconfirmed'));
          const reasonCode = verifyOutcome.reasonCode || failStatus;
          const actualPooled = failStatus === 'wrong_account' && verifyOutcome.actualEmail
            ? store.findAccountByEmail(verifyOutcome.actualEmail)
            : null;
          const actualUnimported = Boolean(failStatus === 'wrong_account' && verifyOutcome.actualEmail && !actualPooled);
          const desktopLaunched = failStatus !== 'launch_failed';
          const canReverify = desktopLaunched && (failStatus === 'needs_login' || failStatus === 'wrong_account' || failStatus === 'unconfirmed');
          const canRestore = Boolean(activeSwitchContext && hadOriginalAccount);

          pauseAutoSwitchForSwitchOutcome(opId, failStatus, reasonCode);
          setSanitizedSwitchResult({
            opId,
            status: failStatus,
            stage: failStatus === 'launch_failed' ? 'launch' : 'verify',
            target: 'classic',
            targetAccountId: account.id,
            actualAccountId: actualPooled?.id || null,
            actualAccountUnimported: actualUnimported,
            restoredAccountId: null,
            restoredUnimported: false,
            reasonCode,
            canReverify,
            canRestore,
            willRestartOnRestore: Boolean(canRestore && (desktopLaunched || plan.running)),
            desktopLaunched,
            autoSwitchPaused: Boolean(cfg.autoSwitchEnabled),
            isAutoSwitch: Boolean(switchOpts?.isAutoSwitch),
            updatedAtMs: nowMsFn()
          });

          return {
            ok: false,
            opId,
            status: failStatus,
            stage: failStatus === 'launch_failed' ? 'launch' : 'verify',
            target: 'classic',
            mode: res.mode,
            launched: desktopLaunched,
            reasonCode,
            canReverify,
            canRestore,
            error: describeSwitchFailureMessage(failStatus, reasonCode)
          };
        }

        verifiedDesktopInstance = verifyOutcome.instance || null;
      }

      // 6. Commit active account + lastUsedAt atomically ONLY after verification passed!
      const switchRaw = res;
      const activeSlot = /** @type {'classic' | 'ide'} */ (switchRaw?.target === 'ide' ? 'ide' : 'classic');
      commitVerifiedSwitchOnce({
        opId,
        slot: activeSlot,
        account,
        syncAgyCli: Boolean(switchOpts?.syncAgyCli),
        agyCliFilesSynced: Boolean(switchRaw?.agyCliFilesSynced),
        isAutoSwitch: Boolean(switchOpts?.isAutoSwitch)
      });
      syncHubOnFinish = true;

      // Return only IPC-safe, structured-cloneable fields (never expose `launchHandle`
      // closure methods or internal main-process descriptors across Electron IPC).
      res = {
        ok: true,
        opId,
        status: 'verified',
        target: activeSlot,
        mode: switchRaw?.mode,
        launched: Boolean(switchRaw?.launched),
        agyCliFilesSynced: Boolean(switchRaw?.agyCliFilesSynced),
        accountId: switchRaw?.accountId || account.id
      };

      // 7. Resume interrupted conversations ONLY against the verified target desktop instance!
      if (shouldAutoResume && interruptedBeforeSwitch.length > 0 && !stopped && (res.launched || !useDesktopProtection)) {
        try {
          const resumeTimeoutMs = res.mode === 'restart'
            ? Math.max(15_000, Number(options.taskResumeDeps?.timeoutMs || 0))
            : options.taskResumeDeps?.timeoutMs;
          const idCheckOpts = useDesktopProtection ? buildIdentityVerifyBaseOpts(plan.credDeps, op.controller.signal) : null;
          const resumeOutcome = await resumeApi.resumeInterruptedConversations(interruptedBeforeSwitch, {
            ...(options.taskResumeDeps || {}),
            ...(resumeTimeoutMs ? { timeoutMs: resumeTimeoutMs } : {}),
            ...(verifiedDesktopInstance ? { verifiedInstance: verifiedDesktopInstance } : {}),
            ...(useDesktopProtection && verifiedDesktopInstance && idCheckOpts
              ? {
                  verifyOwnershipBeforeSend: async () => {
                    const recheck = await identityVerifier.inspectCurrent({
                      ...idCheckOpts,
                      expectedEmail: account.email,
                      expectedUserDataDir: switchRaw?.runningUserDataDir ?? plan.runningUserDataDir,
                      expectedExePath: switchRaw?.activeExePath ?? plan.activeExePath,
                      excludedInstances: switchRaw?.preRestartInstances ?? plan.preRestartInstances
                    });
                    return Boolean(
                      recheck.status === 'verified'
                      && Number(recheck.instance?.lsPid || 0) === Number(verifiedDesktopInstance?.lsPid || 0)
                    );
                  }
                }
              : {}),
            customExecutablePaths: cfg.customExecutablePaths,
            prompt: cfg.autoResumePrompt,
            targetClient: String(res.target || target)
          });
          if (resumeOutcome.resumedIds.length > 0) {
            for (const cid of resumeOutcome.resumedIds) recentRunningConversations.delete(cid);
          }
          res = {
            ...res,
            resumedConversations: resumeOutcome.resumedIds,
            resumedCount: resumeOutcome.resumedIds.length,
            ...(resumeOutcome.error ? { resumeError: resumeOutcome.error } : {})
          };
        } catch (resumeErr) {
          res = {
            ...res,
            resumedConversations: [],
            resumedCount: 0,
            resumeError: resumeErr instanceof Error ? resumeErr.message : String(resumeErr)
          };
        }
      }
      return res;
    } catch (error) {
      const errObj = /** @type {Record<string, any> | null} */ (error && typeof error === 'object' ? error : null);
      const errMsg = error instanceof Error ? error.message : String(error);
      if (errObj?.rollbackFailed === true && Array.isArray(errObj.inconsistentTargets) && errObj.inconsistentTargets.length > 0) {
        const inconsistentTargets = errObj.inconsistentTargets.map((/** @type {unknown} */ item) => String(item || '').trim()).filter(Boolean);
        const primaryError = typeof errObj.primaryMessage === 'string' && errObj.primaryMessage.trim()
          ? errObj.primaryMessage.trim()
          : errMsg;
        const cliFilePath = typeof errObj.cliFilePath === 'string' ? errObj.cliFilePath : '';
        const wasAutoSwitchEnabled = store.getConfig().autoSwitchEnabled === true;
        if (wasAutoSwitchEnabled) {
          store.updateConfig({ autoSwitchEnabled: false });
          pendingAutoSwitchLimits = null;
          busyDeferralStartedAtMs = 0;
          clearAutoSwitchMonitorTimers();
        }
        const finalError = wasAutoSwitchEnabled
          ? `${errMsg} Auto-switch has been paused to prevent using mismatched credentials.`
          : errMsg;
        credentialInconsistency = {
          at: nowMsFn(),
          target: String(target || 'agy').trim().toLowerCase() || 'agy',
          inconsistentTargets,
          cliFilePath,
          primaryError,
          error: finalError,
          autoSwitchPaused: wasAutoSwitchEnabled
        };
        if (!switchOpts?.isAutoSwitch && wasAutoSwitchEnabled) {
          const activeId = store.getActiveAccounts()?.agy;
          const prevEmail = activeId ? (store.getAccount(activeId)?.email || '') : '';
          commitAutoSwitchRecord({
            at: nowMsFn(),
            fromEmail: prevEmail,
            toEmail: account.email || account.id,
            target: String(target || 'agy'),
            mode: 'cli',
            triggerLabel: 'Manual switch rollback failure',
            ok: false,
            error: finalError,
            primaryError,
            rollbackFailed: true,
            inconsistentTargets,
            autoSwitchPaused: true
          });
        }
        syncHubOnFinish = true;
        (logger.error || console.error)(`[antigravity-manager] ${finalError}`);
        return {
          ok: false,
          error: finalError,
          primaryError,
          rollbackFailed: true,
          inconsistentTargets,
          cliFilePath,
          autoSwitchPaused: wasAutoSwitchEnabled
        };
      }

      // Structured desktop precheck / close / write / launch failure handling
      const errCode = String(errObj?.code || '');
      const errStage = String(errObj?.stage || '');
      if (errCode === 'AUTO_SWITCH_PRE_WRITE_ABORT' || errMsg.startsWith(autoSwitch.PRE_WRITE_ABORT_PREFIX)) {
        if (activeSwitchContext && !activeSwitchContext.writeSettled && activeSwitchContext.opId === opId) {
          activeSwitchContext = null;
        }
        const stripped = errMsg.startsWith(autoSwitch.PRE_WRITE_ABORT_PREFIX)
          ? errMsg.slice(autoSwitch.PRE_WRITE_ABORT_PREFIX.length)
          : errMsg;
        return {
          ok: false,
          opId,
          skipped: 'active_agy',
          reasonCode: String(errObj?.reasonCode || 'active_agy'),
          reason: stripped,
          error: stripped
        };
      }
      if (errCode === 'STORE_SAVE_FAILED') {
        pauseAutoSwitchForSwitchOutcome(opId, 'write_failed', 'store_save_failed');
        setSanitizedSwitchResult({
          opId,
          status: 'write_failed',
          stage: 'verify',
          target: 'classic',
          targetAccountId: account.id,
          actualAccountId: null,
          actualAccountUnimported: false,
          restoredAccountId: null,
          restoredUnimported: false,
          reasonCode: 'store_save_failed',
          canReverify: true,
          canRestore: false,
          willRestartOnRestore: false,
          desktopLaunched: true,
          autoSwitchPaused: Boolean(store.getConfig().autoSwitchEnabled),
          isAutoSwitch: Boolean(switchOpts?.isAutoSwitch),
          updatedAtMs: nowMsFn()
        });
        return { ok: false, opId, status: 'write_failed', stage: 'verify', reasonCode: 'store_save_failed', error: errMsg };
      }

      if (
        errStage === 'precheck'
        || errCode === 'UNIFIED_KEYRING_NOT_FOUND'
        || errCode === 'KEYRING_UNAVAILABLE'
        || errCode === 'UNIFIED_MARKER_INVALID'
      ) {
        if (activeSwitchContext && !activeSwitchContext.writeSettled && activeSwitchContext.opId === opId) {
          activeSwitchContext = null;
        }
        const reasonCode = errCode === 'UNIFIED_KEYRING_NOT_FOUND'
          ? 'unified_login_required'
          : (errCode === 'UNIFIED_MARKER_INVALID' ? 'unified_marker_invalid' : 'keyring_unavailable');
        pauseAutoSwitchForSwitchOutcome(opId, 'backup_blocked', reasonCode);
        setSanitizedSwitchResult({
          opId,
          status: 'backup_blocked',
          stage: 'precheck',
          target: 'classic',
          targetAccountId: account.id,
          actualAccountId: null,
          actualAccountUnimported: false,
          restoredAccountId: null,
          restoredUnimported: false,
          reasonCode,
          canReverify: false,
          canRestore: Boolean(activeSwitchContext && activeSwitchContext.originalIdentity.status === 'logged_in'),
          willRestartOnRestore: false,
          desktopLaunched: true,
          autoSwitchPaused: Boolean(store.getConfig().autoSwitchEnabled),
          isAutoSwitch: Boolean(switchOpts?.isAutoSwitch),
          updatedAtMs: nowMsFn()
        });
        return { ok: false, opId, status: 'backup_blocked', stage: 'precheck', reasonCode, error: errMsg };
      }

      if (errCode === 'PROCESS_CLOSE_UNCONFIRMED' || errCode === 'EXTERNAL_CREDENTIAL_CHANGE_ON_CLOSE' || errStage === 'write' || errStage === 'launch') {
        const failStatus = errStage === 'launch' ? 'launch_failed' : 'write_failed';
        const reasonCode = errCode === 'PROCESS_CLOSE_UNCONFIRMED'
          ? 'close_unconfirmed'
          : (errCode === 'EXTERNAL_CREDENTIAL_CHANGE_ON_CLOSE'
              ? (String(errObj?.reasonCode || 'external_change_on_close'))
              : (errStage === 'launch' ? 'spawn_error' : 'credential_write_failed'));
        if (
          (errCode === 'PROCESS_CLOSE_UNCONFIRMED' || errCode === 'EXTERNAL_CREDENTIAL_CHANGE_ON_CLOSE')
          && activeSwitchContext?.opId === opId
          && !activeSwitchContext.writeSettled
        ) {
          // Zero writes occurred; clear incomplete pre-switch snapshot so no stale restore state remains.
          activeSwitchContext = null;
        }
        const desktopLaunched = errCode === 'PROCESS_CLOSE_UNCONFIRMED';
        const canRestore = Boolean(
          activeSwitchContext
          && activeSwitchContext.writeSettled
          && activeSwitchContext.originalIdentity.status === 'logged_in'
        );
        pauseAutoSwitchForSwitchOutcome(opId, failStatus, reasonCode);
        setSanitizedSwitchResult({
          opId,
          status: failStatus,
          stage: errStage === 'launch' ? 'launch' : (errCode === 'PROCESS_CLOSE_UNCONFIRMED' ? 'close' : 'write'),
          target: 'classic',
          targetAccountId: account.id,
          actualAccountId: null,
          actualAccountUnimported: false,
          restoredAccountId: null,
          restoredUnimported: false,
          reasonCode,
          canReverify: false,
          canRestore,
          willRestartOnRestore: Boolean(canRestore && (desktopLaunched || activeSwitchContext?.wasRunningBeforeSwitch)),
          desktopLaunched,
          autoSwitchPaused: Boolean(store.getConfig().autoSwitchEnabled),
          isAutoSwitch: Boolean(switchOpts?.isAutoSwitch),
          updatedAtMs: nowMsFn()
        });
        return {
          ok: false,
          opId,
          status: failStatus,
          stage: errStage === 'launch' ? 'launch' : 'write',
          reasonCode,
          canRestore,
          desktopLaunched,
          error: errMsg
        };
      }

      if (activeSwitchContext?.opId === opId && !activeSwitchContext.writeSettled) {
        activeSwitchContext = null;
      }
      return { ok: false, opId, error: errMsg };
    } finally {
      switching = false;
      switchingAccountId = null;
      if (ownsOpLock && currentOperation?.opId === opId) {
        currentOperation = null;
      }
      notifyStateChanged(syncHubOnFinish);
    }
  }

  /**
   * @param {string} [targetClient]
   */
  async function switchBestAccount(targetClient) {
    if (isSwitchOperationBusy()) return { ok: false, status: 'busy', error: 'Account switch already in progress' };
    if (isWarmupInFlight()) return { ok: false, status: 'busy', error: 'Quota kick is already in progress' };

    const cfg = store.getConfig();
    const target = targetClient || cfg.defaultSwitchTarget || 'auto';
    const active = store.getActiveAccounts();
    const activeIdForTarget = target === 'classic' || target === 'ide' || target === 'agy' || target === 'acp'
      ? active[target]
      : null;
    const allAccounts = store.listAccounts();
    let best = switcher.pickBestAccount(allAccounts, {
      selectionMode: cfg.selectionMode,
      thresholdPercent: cfg.autoSwitchThresholdPercent,
      scope: cfg.autoSwitchScope,
      ...(activeIdForTarget ? { excludeIds: [activeIdForTarget] } : {})
    });
    if (!best && activeIdForTarget) {
      best = switcher.pickBestAccount(allAccounts, {
        selectionMode: cfg.selectionMode,
        thresholdPercent: cfg.autoSwitchThresholdPercent,
        scope: cfg.autoSwitchScope
      });
    }
    if (!best) {
      best = switcher.pickBestAccount(allAccounts);
    }
    if (!best) return { ok: false, error: 'No eligible active account found' };
    return await switchAccountTo(best.id, target);
  }

  /**
   * Read-only re-verification of the retained Classic desktop window after the user completes
   * browser OAuth or waits for slow cold-start readiness. Invalidates the old restore snapshot
   * once target B (or a third account C) is confirmed active.
   *
   * @param {string} [requestedOpId]
   */
  async function reverifySwitch(requestedOpId) {
    if (isSwitchOperationBusy()) return { ok: false, status: 'busy', error: 'Account switch already in progress' };
    if (isWarmupInFlight()) return { ok: false, status: 'busy', error: 'Quota kick is already in progress' };

    const ctx = activeSwitchContext;
    const reqId = typeof requestedOpId === 'string' ? requestedOpId.trim() : '';
    if (!ctx || (reqId && reqId !== ctx.opId)) {
      return {
        ok: false,
        status: 'expired',
        reasonCode: 'stale_operation',
        error: 'The previous switch operation is no longer active'
      };
    }

    const opController = new AbortController();
    currentOperation = {
      opId: ctx.opId,
      kind: 'reverify',
      controller: opController
    };
    notifyStateChanged(false);
    let syncHubOnFinish = false;

    try {
      const account = store.getAccount(ctx.targetAccountId);
      if (!account) {
        activeSwitchContext = null;
        clearPausedSwitchOutcome();
        return { ok: false, status: 'expired', reasonCode: 'target_account_deleted', error: 'Target account no longer exists' };
      }

      const idOpts = buildIdentityVerifyBaseOpts(ctx.credDeps, opController.signal);
      const outcome = await identityVerifier.inspectCurrent({
        ...idOpts,
        expectedEmail: ctx.targetEmail,
        expectedUserDataDir: ctx.userDataDir,
        expectedExePath: ctx.exePath,
        excludedInstances: ctx.preRestartInstances
      });

      if (stopped) {
        return { ok: false, opId: ctx.opId, status: 'unconfirmed', reasonCode: 'stopped', error: 'Service stopped' };
      }

      if (outcome.status === 'verified') {
        commitVerifiedSwitchOnce({
          opId: ctx.opId,
          slot: ctx.targetSlot,
          account,
          syncAgyCli: ctx.syncAgyCli,
          agyCliFilesSynced: ctx.agyCliFilesSynced,
          isAutoSwitch: ctx.isAutoSwitch
        });
        syncHubOnFinish = true;
        return {
          ok: true,
          opId: ctx.opId,
          status: 'verified',
          accountId: account.id
        };
      }

      if (outcome.status === 'wrong_account' && outcome.actualEmail) {
        ctx.launchedInstance = outcome.instance || ctx.launchedInstance;
        ctx.desktopLaunched = true;
        const matchedActual = store.findAccountByEmail(outcome.actualEmail);
        const isOriginalA = Boolean(ctx.originalIdentity.email && outcome.actualEmail === ctx.originalIdentity.email);

        if (!isOriginalA) {
          // User signed into a third account C in the retained window: old restore to A is now superseded!
          store.commitActiveSwitch({
            slot: 'classic',
            accountId: matchedActual?.id || null,
            syncAgyCli: false,
            touchLastUsed: Boolean(matchedActual?.id),
            nowSec: nowSecFn()
          });
          activeSwitchContext = null;
          clearPausedSwitchOutcome();
          syncHubOnFinish = true;
          setSanitizedSwitchResult({
            opId: ctx.opId,
            status: 'wrong_account',
            stage: 'verify',
            target: 'classic',
            targetAccountId: account.id,
            actualAccountId: matchedActual?.id || null,
            actualAccountUnimported: !matchedActual,
            restoredAccountId: null,
            restoredUnimported: false,
            reasonCode: 'signed_in_third_account',
            canReverify: false,
            canRestore: false,
            willRestartOnRestore: false,
            desktopLaunched: true,
            autoSwitchPaused: false,
            isAutoSwitch: ctx.isAutoSwitch,
            updatedAtMs: nowMsFn()
          });
          return {
            ok: false,
            opId: ctx.opId,
            status: 'wrong_account',
            reasonCode: 'signed_in_third_account',
            restoreInvalidated: true,
            error: describeSwitchFailureMessage('wrong_account', 'signed_in_third_account')
          };
        }

        const canRestore = ctx.originalIdentity.status === 'logged_in';
        setSanitizedSwitchResult({
          opId: ctx.opId,
          status: 'wrong_account',
          stage: 'verify',
          target: 'classic',
          targetAccountId: account.id,
          actualAccountId: matchedActual?.id || null,
          actualAccountUnimported: !matchedActual,
          restoredAccountId: null,
          restoredUnimported: false,
          reasonCode: 'account_mismatch',
          canReverify: true,
          canRestore,
          willRestartOnRestore: canRestore,
          desktopLaunched: true,
          autoSwitchPaused: Boolean(store.getConfig().autoSwitchEnabled),
          isAutoSwitch: ctx.isAutoSwitch,
          updatedAtMs: nowMsFn()
        });
        return {
          ok: false,
          opId: ctx.opId,
          status: 'wrong_account',
          reasonCode: 'account_mismatch',
          canReverify: true,
          canRestore,
          error: describeSwitchFailureMessage('wrong_account', 'account_mismatch')
        };
      }

      const nextStatus = outcome.status === 'needs_login' ? 'needs_login' : 'unconfirmed';
      const desktopLaunched = outcome.status !== 'not_running';
      ctx.desktopLaunched = desktopLaunched;
      if (outcome.instance) ctx.launchedInstance = outcome.instance;
      const canRestore = ctx.originalIdentity.status === 'logged_in';
      const reasonCode = outcome.reasonCode || nextStatus;
      setSanitizedSwitchResult({
        opId: ctx.opId,
        status: nextStatus,
        stage: 'verify',
        target: 'classic',
        targetAccountId: account.id,
        actualAccountId: null,
        actualAccountUnimported: false,
        restoredAccountId: null,
        restoredUnimported: false,
        reasonCode,
        canReverify: true,
        canRestore,
        willRestartOnRestore: Boolean(canRestore && (desktopLaunched || ctx.wasRunningBeforeSwitch)),
        desktopLaunched,
        autoSwitchPaused: Boolean(store.getConfig().autoSwitchEnabled),
        isAutoSwitch: ctx.isAutoSwitch,
        updatedAtMs: nowMsFn()
      });
      return {
        ok: false,
        opId: ctx.opId,
        status: nextStatus,
        reasonCode,
        canReverify: true,
        canRestore,
        error: describeSwitchFailureMessage(nextStatus, reasonCode)
      };
    } finally {
      if (currentOperation?.opId === ctx.opId && currentOperation.kind === 'reverify') {
        currentOperation = null;
      }
      notifyStateChanged(syncHubOnFinish);
    }
  }

  /**
   * User-triggered one-click restore of the pre-switch desktop account (including unimported accounts
   * without adding them to the Token Monitor account pool). Re-verifies current desktop identity and
   * checks for external credential changes before writing back, then verifies account A after restart.
   *
   * @param {string} [requestedOpId]
   */
  async function restorePreviousAccount(requestedOpId) {
    if (isSwitchOperationBusy()) return { ok: false, status: 'busy', error: 'Account switch already in progress' };
    if (isWarmupInFlight()) return { ok: false, status: 'busy', error: 'Quota kick is already in progress' };

    const ctx = activeSwitchContext;
    const reqId = typeof requestedOpId === 'string' ? requestedOpId.trim() : '';
    if (!ctx || (reqId && reqId !== ctx.opId)) {
      return {
        ok: false,
        status: 'expired',
        reasonCode: 'stale_operation',
        error: 'The restore snapshot is no longer active'
      };
    }
    if (ctx.originalIdentity.status !== 'logged_in') {
      return {
        ok: false,
        opId: ctx.opId,
        status: 'restore_failed',
        reasonCode: 'no_original_login',
        error: 'No previous logged-in account existed before this switch'
      };
    }
    if (!ctx.writeSettled) {
      return {
        ok: false,
        opId: ctx.opId,
        status: 'restore_failed',
        reasonCode: 'writes_not_settled',
        error: 'Previous credential writes have not settled yet'
      };
    }

    const opController = new AbortController();
    currentOperation = {
      opId: ctx.opId,
      kind: 'restore',
      controller: opController
    };
    notifyStateChanged(false);
    let syncHubOnFinish = false;

    try {
      const pmApi = ctx.credDeps.processManager || processManager;
      const idOpts = buildIdentityVerifyBaseOpts(ctx.credDeps, opController.signal);
      const liveNow = await identityVerifier.inspectCurrent({
        ...idOpts,
        expectedUserDataDir: ctx.userDataDir,
        expectedExePath: ctx.exePath
      });

      if (liveNow.status === 'unconfirmed' && liveNow.reasonCode === 'ambiguous_instances') {
        setSanitizedSwitchResult({
          opId: ctx.opId,
          status: 'restore_failed',
          stage: 'restore',
          target: 'classic',
          targetAccountId: ctx.targetAccountId,
          actualAccountId: null,
          actualAccountUnimported: false,
          restoredAccountId: null,
          restoredUnimported: false,
          reasonCode: 'ambiguous_instances',
          canReverify: true,
          canRestore: true,
          willRestartOnRestore: true,
          desktopLaunched: true,
          autoSwitchPaused: Boolean(store.getConfig().autoSwitchEnabled),
          isAutoSwitch: ctx.isAutoSwitch,
          updatedAtMs: nowMsFn()
        });
        return {
          ok: false,
          opId: ctx.opId,
          status: 'restore_failed',
          reasonCode: 'ambiguous_instances',
          error: describeSwitchFailureMessage('restore_failed', 'ambiguous_instances')
        };
      }

      // If user already completed browser login to target B (or third account C), invalidate stale restore!
      if (liveNow.status === 'logged_in' && liveNow.email) {
        if (liveNow.email === ctx.targetEmail) {
          const targetAcc = store.getAccount(ctx.targetAccountId);
          if (targetAcc) {
            commitVerifiedSwitchOnce({
              opId: ctx.opId,
              slot: ctx.targetSlot,
              account: targetAcc,
              syncAgyCli: ctx.syncAgyCli,
              agyCliFilesSynced: ctx.agyCliFilesSynced,
              isAutoSwitch: ctx.isAutoSwitch
            });
            syncHubOnFinish = true;
          } else {
            activeSwitchContext = null;
            clearPausedSwitchOutcome();
          }
          return {
            ok: false,
            opId: ctx.opId,
            status: 'verified',
            restoreInvalidated: true,
            reasonCode: 'already_logged_into_target',
            error: 'Target account is already signed in; stale restore request was cancelled.'
          };
        }

        if (ctx.originalIdentity.email && liveNow.email !== ctx.originalIdentity.email) {
          const thirdPooled = store.findAccountByEmail(liveNow.email);
          store.commitActiveSwitch({
            slot: 'classic',
            accountId: thirdPooled?.id || null,
            syncAgyCli: false,
            touchLastUsed: Boolean(thirdPooled?.id),
            nowSec: nowSecFn()
          });
          activeSwitchContext = null;
          clearPausedSwitchOutcome();
          syncHubOnFinish = true;
          setSanitizedSwitchResult({
            opId: ctx.opId,
            status: 'restore_failed',
            stage: 'restore',
            target: 'classic',
            targetAccountId: ctx.targetAccountId,
            actualAccountId: thirdPooled?.id || null,
            actualAccountUnimported: !thirdPooled,
            restoredAccountId: null,
            restoredUnimported: false,
            reasonCode: 'external_account_active',
            canReverify: false,
            canRestore: false,
            willRestartOnRestore: false,
            desktopLaunched: true,
            autoSwitchPaused: false,
            isAutoSwitch: ctx.isAutoSwitch,
            updatedAtMs: nowMsFn()
          });
          return {
            ok: false,
            opId: ctx.opId,
            status: 'restore_failed',
            restoreInvalidated: true,
            reasonCode: 'external_account_active',
            error: describeSwitchFailureMessage('restore_failed', 'external_account_active')
          };
        }
      }

      const restoreInspection = await desktopSwitchSnapshot.inspectSnapshotForRestoreAsync(ctx.snapshot, ctx.credDeps);

      // Fast path: A is ALREADY signed in validly and local credentials already match A -> confirm without restarting!
      if (
        liveNow.status === 'logged_in'
        && ctx.originalIdentity.email
        && liveNow.email === ctx.originalIdentity.email
        && restoreInspection.alreadyMatchesOriginal
      ) {
        const importedA = store.findAccountByEmail(ctx.originalIdentity.email);
        store.commitActiveSwitch({
          slot: 'classic',
          accountId: importedA?.id || null,
          syncAgyCli: Boolean(ctx.syncAgyCli && importedA?.id),
          touchLastUsed: false
        });
        activeSwitchContext = null;
        clearPausedSwitchOutcome();
        syncHubOnFinish = true;
        setSanitizedSwitchResult({
          opId: ctx.opId,
          status: 'restored',
          stage: 'restore',
          target: 'classic',
          targetAccountId: ctx.targetAccountId,
          actualAccountId: importedA?.id || null,
          actualAccountUnimported: !importedA,
          restoredAccountId: importedA?.id || null,
          restoredUnimported: !importedA,
          reasonCode: '',
          canReverify: false,
          canRestore: false,
          willRestartOnRestore: false,
          desktopLaunched: true,
          autoSwitchPaused: false,
          isAutoSwitch: ctx.isAutoSwitch,
          updatedAtMs: nowMsFn()
        });
        return {
          ok: true,
          opId: ctx.opId,
          status: 'restored',
          restoredAccountId: importedA?.id || null,
          restoredUnimported: !importedA
        };
      }

      if (!restoreInspection.canRestore) {
        setSanitizedSwitchResult({
          opId: ctx.opId,
          status: 'restore_failed',
          stage: 'restore',
          target: 'classic',
          targetAccountId: ctx.targetAccountId,
          actualAccountId: null,
          actualAccountUnimported: false,
          restoredAccountId: null,
          restoredUnimported: false,
          reasonCode: 'external_modification_conflict',
          canReverify: liveNow.status !== 'not_running',
          canRestore: false,
          willRestartOnRestore: false,
          desktopLaunched: liveNow.status !== 'not_running',
          autoSwitchPaused: Boolean(store.getConfig().autoSwitchEnabled),
          isAutoSwitch: ctx.isAutoSwitch,
          updatedAtMs: nowMsFn()
        });
        return {
          ok: false,
          opId: ctx.opId,
          status: 'restore_failed',
          reasonCode: 'external_modification_conflict',
          conflicts: restoreInspection.conflicts,
          error: describeSwitchFailureMessage('restore_failed', 'external_modification_conflict')
        };
      }

      // Close running target Classic window cleanly before restoring credentials
      const procsBeforeRestore = typeof pmApi.listProcessesAsync === 'function'
        ? await pmApi.listProcessesAsync(ctx.credDeps)
        : (typeof pmApi.listProcesses === 'function' ? pmApi.listProcesses(ctx.credDeps) : []);
      const preRestoreInstances = typeof pmApi.describeDesktopInstances === 'function'
        ? pmApi.describeDesktopInstances('classic', procsBeforeRestore, { platform: ctx.credDeps.platform || process.platform }).instances
        : (liveNow.instance ? [liveNow.instance] : []);
      const wasRunningForRestore = liveNow.status !== 'not_running' || preRestoreInstances.length > 0;
      if (wasRunningForRestore) {
        const instanceToClose = liveNow.instance || ctx.launchedInstance || (preRestoreInstances.length === 1 ? preRestoreInstances[0] : null);
        await pmApi.closeAntigravity(20, 'classic', {
          ...ctx.credDeps,
          ...(instanceToClose ? { targetInstance: instanceToClose } : {})
        });
      }

      const writeBack = await desktopSwitchSnapshot.restoreDesktopSwitchSnapshotAsync(ctx.snapshot, ctx.credDeps);
      if (!writeBack.ok) {
        setSanitizedSwitchResult({
          opId: ctx.opId,
          status: 'restore_failed',
          stage: 'restore',
          target: 'classic',
          targetAccountId: ctx.targetAccountId,
          actualAccountId: null,
          actualAccountUnimported: false,
          restoredAccountId: null,
          restoredUnimported: false,
          reasonCode: 'restore_write_failed',
          canReverify: false,
          canRestore: true,
          willRestartOnRestore: Boolean(ctx.wasRunningBeforeSwitch || wasRunningForRestore),
          desktopLaunched: false,
          autoSwitchPaused: Boolean(store.getConfig().autoSwitchEnabled),
          isAutoSwitch: ctx.isAutoSwitch,
          updatedAtMs: nowMsFn()
        });
        return {
          ok: false,
          opId: ctx.opId,
          status: 'restore_failed',
          reasonCode: 'restore_write_failed',
          error: writeBack.error || describeSwitchFailureMessage('restore_failed', 'restore_write_failed')
        };
      }

      const shouldRelaunchAfterRestore = Boolean(ctx.wasRunningBeforeSwitch || wasRunningForRestore);
      if (shouldRelaunchAfterRestore && ctx.exePath) {
        const restoreLaunchHandle = pmApi.startAntigravity('classic', ctx.exePath, ctx.restartArgs, ctx.credDeps) || null;
        if (ctx.originalIdentity.email) {
          const verifyA = await identityVerifier.waitForTarget({
            ...idOpts,
            expectedEmail: ctx.originalIdentity.email,
            expectedUserDataDir: ctx.userDataDir,
            expectedExePath: ctx.exePath,
            excludedInstances: preRestoreInstances,
            launchHandle: restoreLaunchHandle,
            timeoutMs: DESKTOP_COLD_START_VERIFY_TIMEOUT_MS,
            pollIntervalMs: DESKTOP_VERIFY_POLL_INTERVAL_MS
          });

          if (verifyA.status !== 'verified') {
            const reasonCode = verifyA.status === 'needs_login'
              ? 'original_grant_expired_needs_official_login'
              : (verifyA.reasonCode || verifyA.status);
            if (verifyA.status === 'needs_login') {
              // Local files/keyring/DB are now back on A, so wipe temporary snapshot and prompt official sign-in
              const importedA = store.findAccountByEmail(ctx.originalIdentity.email);
              store.commitActiveSwitch({
                slot: 'classic',
                accountId: importedA?.id || null,
                syncAgyCli: false,
                touchLastUsed: false
              });
              activeSwitchContext = null;
              syncHubOnFinish = true;
            }
            setSanitizedSwitchResult({
              opId: ctx.opId,
              status: 'restore_failed',
              stage: 'restore',
              target: 'classic',
              targetAccountId: ctx.targetAccountId,
              actualAccountId: null,
              actualAccountUnimported: false,
              restoredAccountId: null,
              restoredUnimported: false,
              reasonCode,
              canReverify: false,
              canRestore: Boolean(activeSwitchContext),
              willRestartOnRestore: Boolean(activeSwitchContext),
              desktopLaunched: verifyA.status !== 'launch_failed',
              autoSwitchPaused: Boolean(store.getConfig().autoSwitchEnabled),
              isAutoSwitch: ctx.isAutoSwitch,
              updatedAtMs: nowMsFn()
            });
            return {
              ok: false,
              opId: ctx.opId,
              status: 'restore_failed',
              reasonCode,
              error: describeSwitchFailureMessage('restore_failed', reasonCode)
            };
          }
        }
      }

      const importedA = ctx.originalIdentity.email
        ? store.findAccountByEmail(ctx.originalIdentity.email)
        : null;
      store.commitActiveSwitch({
        slot: 'classic',
        accountId: importedA?.id || null,
        syncAgyCli: Boolean(ctx.syncAgyCli && importedA?.id),
        touchLastUsed: false
      });
      activeSwitchContext = null;
      clearPausedSwitchOutcome();
      syncHubOnFinish = true;
      setSanitizedSwitchResult({
        opId: ctx.opId,
        status: 'restored',
        stage: 'restore',
        target: 'classic',
        targetAccountId: ctx.targetAccountId,
        actualAccountId: importedA?.id || null,
        actualAccountUnimported: !importedA,
        restoredAccountId: importedA?.id || null,
        restoredUnimported: !importedA,
        reasonCode: '',
        canReverify: false,
        canRestore: false,
        willRestartOnRestore: false,
        desktopLaunched: shouldRelaunchAfterRestore,
        autoSwitchPaused: false,
        isAutoSwitch: ctx.isAutoSwitch,
        updatedAtMs: nowMsFn()
      });
      return {
        ok: true,
        opId: ctx.opId,
        status: 'restored',
        restoredAccountId: importedA?.id || null,
        restoredUnimported: !importedA
      };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      const reasonCode = /** @type {any} */ (err)?.code === 'PROCESS_CLOSE_UNCONFIRMED'
        ? 'close_unconfirmed'
        : 'restore_exception';
      setSanitizedSwitchResult({
        opId: ctx.opId,
        status: 'restore_failed',
        stage: 'restore',
        target: 'classic',
        targetAccountId: ctx.targetAccountId,
        actualAccountId: null,
        actualAccountUnimported: false,
        restoredAccountId: null,
        restoredUnimported: false,
        reasonCode,
        canReverify: false,
        canRestore: Boolean(activeSwitchContext),
        willRestartOnRestore: true,
        desktopLaunched: reasonCode === 'close_unconfirmed',
        autoSwitchPaused: Boolean(store.getConfig().autoSwitchEnabled),
        isAutoSwitch: ctx.isAutoSwitch,
        updatedAtMs: nowMsFn()
      });
      return {
        ok: false,
        opId: ctx.opId,
        status: 'restore_failed',
        reasonCode,
        error: errMsg
      };
    } finally {
      if (currentOperation?.opId === ctx.opId && currentOperation.kind === 'restore') {
        currentOperation = null;
      }
      notifyStateChanged(syncHubOnFinish);
    }
  }

  /**
   * Explicitly dismiss a non-pending switch result banner (or abandon a retained restore snapshot
   * when `discardRestore === true` is explicitly confirmed).
   *
   * @param {{ opId?: string, discardRestore?: boolean }} [opts]
   */
  function dismissSwitchResult(opts = {}) {
    if (!switchResultState) return { ok: true };
    const reqId = typeof opts?.opId === 'string' ? opts.opId.trim() : '';
    if (reqId && switchResultState.opId && reqId !== switchResultState.opId) {
      return { ok: false, status: 'expired', error: 'Operation ID mismatch' };
    }
    if (activeSwitchContext && !opts?.discardRestore) {
      // Never wipe a restorable snapshot on passive UI close; require explicit discardRestore
      return { ok: false, reasonCode: 'restore_still_available' };
    }
    if (opts?.discardRestore) {
      activeSwitchContext = null;
    }
    switchResultState = null;
    if (!activeSwitchContext) {
      clearPausedSwitchOutcome();
    }
    notifyStateChanged(false);
    return { ok: true };
  }

  /**
   * Best-effort local credential inspection when RPC `GetUserStatus` omits `accountEmail`
   * (e.g. timeout on Windows socket check), so the currently logged-in account is never re-picked.
   * @returns {Promise<{ emails: string[], accountIds: string[] }>}
   */
  async function detectLocalLoggedInAccountHints() {
    /** @type {Set<string>} */
    const emails = new Set();
    /** @type {Set<string>} */
    const refreshTokens = new Set();
    const canInspectRealHost = !options.switcherDeps;
    const krApi = options.switcherDeps?.keyring || (canInspectRealHost ? keyring : null);
    const fcApi = options.switcherDeps?.fileCredentials || (canInspectRealHost ? fileCredentials : null);

    if (krApi) {
      const hintAccounts = [...new Set([
        krApi.UNIFIED_ACCOUNT || keyring.UNIFIED_ACCOUNT,
        krApi.DEFAULT_ACCOUNT || keyring.DEFAULT_ACCOUNT
      ].filter(Boolean))];
      for (const acc of hintAccounts) {
        try {
          const krOpts = { ...(options.switcherDeps || {}), account: acc };
          const kr = typeof krApi.readFromSystemKeyringAsync === 'function'
            ? await krApi.readFromSystemKeyringAsync(krOpts)
            : (typeof krApi.readFromSystemKeyring === 'function' ? krApi.readFromSystemKeyring(krOpts) : null);
          if (kr?.email) emails.add(String(kr.email).trim().toLowerCase());
          if (kr?.refreshToken) refreshTokens.add(String(kr.refreshToken).trim());
        } catch (_) {}
      }
    }
    if (fcApi) {
      try {
        const files = typeof fcApi.readLocalCredentialFilesAsync === 'function'
          ? await fcApi.readLocalCredentialFilesAsync(options.switcherDeps || {})
          : (typeof fcApi.readLocalCredentialFiles === 'function' ? fcApi.readLocalCredentialFiles(options.switcherDeps || {}) : []);
        for (const item of Array.isArray(files) ? files : []) {
          if (item?.email) emails.add(String(item.email).trim().toLowerCase());
          if (item?.refreshToken) refreshTokens.add(String(item.refreshToken).trim());
        }
      } catch (_) {}
    }

    /** @type {Set<string>} */
    const accountIds = new Set();
    if (emails.size > 0 || refreshTokens.size > 0) {
      for (const acc of store.listAccounts()) {
        if (acc.email && emails.has(acc.email.toLowerCase())) {
          accountIds.add(acc.id);
        }
      }
      for (const rt of refreshTokens) {
        const matched = store.findAccountByRefreshToken(rt);
        if (matched) {
          accountIds.add(matched.id);
          if (matched.email) emails.add(matched.email.toLowerCase());
        }
      }
    }
    return { emails: [...emails], accountIds: [...accountIds] };
  }

  /**
   * @param {ReturnType<typeof autoSwitch.evaluateLocalQuotaTrigger>} evalRes
   */
  async function runAutoSwitchFlow(evalRes) {
    if (credentialInconsistency) {
      return {
        ok: false,
        skipped: 'credential_inconsistency',
        error: credentialInconsistency.error,
        rollbackFailed: true,
        inconsistentTargets: [...credentialInconsistency.inconsistentTargets]
      };
    }
    if (isAutoSwitchPausedByPendingSwitch()) {
      return {
        ok: false,
        skipped: 'switch_paused',
        status: pausedSwitchState?.status || 'unconfirmed'
      };
    }
    if (stopped || isSwitchOperationBusy() || isWarmupInFlight()) {
      return { ok: false, skipped: 'busy' };
    }
    const autoOp = {
      opId: nextOperationId(),
      controller: new AbortController()
    };
    currentOperation = {
      opId: autoOp.opId,
      kind: 'auto',
      controller: autoOp.controller
    };
    autoSwitchInFlight = true;
    pendingAutoSwitchLimits = null;
    busyDeferralStartedAtMs = 0;
    notifyStateChanged(false);

    const initialCfg = store.getConfig();
    /** @type {{ classicRunning: boolean, ideRunning: boolean, acpRunning: boolean } | null} */
    let activeClients = null;
    let updaterRunning = false;
    if (!options.switcherDeps || options.switcherDeps.processManager) {
      try {
        const pmApi = options.switcherDeps?.processManager || processManager;
        const procs = typeof pmApi.listProcessesAsync === 'function'
          ? await pmApi.listProcessesAsync(options.switcherDeps || {})
          : (typeof pmApi.listProcesses === 'function' ? pmApi.listProcesses(options.switcherDeps || {}) : null);
        const procDeps = procs ? { ...(options.switcherDeps || {}), listProcesses: () => procs } : (options.switcherDeps || {});
        if (typeof pmApi.isAntigravityUpdaterRunning === 'function' && pmApi.isAntigravityUpdaterRunning(procDeps)) {
          updaterRunning = true;
        } else if (typeof pmApi.isAntigravityRunning === 'function') {
          activeClients = {
            classicRunning: Boolean(pmApi.isAntigravityRunning('classic', procDeps)),
            ideRunning: Boolean(pmApi.isAntigravityRunning('ide', procDeps)),
            acpRunning: typeof pmApi.isProcessRunningByName === 'function'
              ? Boolean(pmApi.isProcessRunningByName('agy_acp_server', procDeps))
              : false
          };
        }
      } catch (_) {}
    }
    const targetClient = autoSwitch.resolveSwitchTargetForTrigger(
      initialCfg.defaultSwitchTarget,
      evalRes.sourceDetail,
      activeClients
    );
    const syncAgyCliForAuto = evalRes.sourceDetail === 'cli';
    const effectivePlatform = options.switcherDeps?.platform || process.platform;
    const canInspectHostProcs = !options.switcherDeps
      || Boolean(options.switcherDeps.processManager || options.switcherDeps.listProcesses);
    const canProbeWsl = effectivePlatform === 'win32'
      && !options.switcherDeps?.skipWslSync
      && (
        !options.switcherDeps
        || typeof options.switcherDeps.execWsl === 'function'
        || typeof options.switcherDeps.probeWslDistro === 'function'
        || typeof options.switcherDeps.probeWslAgyStatus === 'function'
        || options.switcherDeps.wslSyncEnabled === true
      );

    /**
     * Evaluate active-`agy` + fail-closed WSL guard against fresh host/WSL state (v5.0.8).
     * @param {string} guardTarget
     */
    const evaluateActiveAgyGuardAsync = async (guardTarget) => {
      const pmApi = canInspectHostProcs ? (options.switcherDeps?.processManager || processManager) : null;
      let procDeps = options.switcherDeps || {};
      if (pmApi) {
        try {
          const freshProcs = typeof pmApi.listProcessesAsync === 'function'
            ? await pmApi.listProcessesAsync(options.switcherDeps || {})
            : (typeof pmApi.listProcesses === 'function' ? pmApi.listProcesses(options.switcherDeps || {}) : null);
          if (freshProcs) {
            procDeps = { ...(options.switcherDeps || {}), listProcesses: () => freshProcs };
          }
        } catch (_) {}
      }
      return await autoSwitch.checkActiveAgyAutoSwitchGuardAsync(guardTarget, {
        platform: effectivePlatform,
        wslSyncEnabled: canProbeWsl,
        wslCustomHome: options.switcherDeps?.wslCustomHome || null,
        processManager: pmApi,
        procDeps,
        probeWslAgyStatus: options.switcherDeps?.probeWslAgyStatus || switcher.probeWslAgyStatusAsync,
        wslProbeDeps: options.switcherDeps || {}
      });
    };

    try {
      if (updaterRunning) {
        return { ok: false, skipped: 'updater_running' };
      }

      const preliminarySlot = targetClient === 'ide' || (targetClient === 'auto' && activeClients?.ideRunning && !activeClients?.classicRunning)
        ? 'ide'
        : (targetClient === 'agy'
            ? 'agy'
            : (targetClient === 'acp' || (targetClient === 'auto' && !activeClients?.classicRunning && !activeClients?.ideRunning && activeClients?.acpRunning)
                ? 'acp'
                : 'classic'));

      const preGuard = await evaluateActiveAgyGuardAsync(preliminarySlot);
      if (preGuard.blocked) {
        (logger.warn || console.warn)(`[antigravity-manager] Skipping '${preliminarySlot}' auto-switch: ${preGuard.reason}`);
        return {
          ok: false,
          skipped: 'active_agy',
          reasonCode: preGuard.reasonCode,
          reason: preGuard.reason
        };
      }

      // Pre-flight identity & backup check BEFORE refreshing pool quotas when targeting Classic desktop!
      /** @type {Awaited<ReturnType<typeof switcher.resolveSwitchPlanAsync>> | null} */
      let prePlan = null;
      /** @type {Awaited<ReturnType<typeof prepareProtectedDesktopContextAsync>> | null} */
      let preDesktopCtx = null;
      if (hasDesktopProtectionScope) {
        const preDeps = {
          nowSec: nowSecFn,
          ...(options.switcherDeps || {}),
          fetch: options.fetch,
          signal: autoOp.controller.signal,
          customExecutablePaths: initialCfg.customExecutablePaths,
          ...(syncAgyCliForAuto ? { syncAgyCli: true } : {})
        };
        prePlan = await switcher.resolveSwitchPlanAsync({
          targetClient,
          forceRestart: false,
          deps: preDeps
        });
        if (prePlan.kind === 'desktop' && !prePlan.isIde && prePlan.detectedVersion) {
          cachedClassicVersion = prePlan.detectedVersion;
        }
        if (prePlan.kind === 'desktop' && !prePlan.isIde) {
          preDesktopCtx = await prepareProtectedDesktopContextAsync({
            plan: prePlan,
            syncAgyCli: syncAgyCliForAuto,
            signal: autoOp.controller.signal
          });
          if (!preDesktopCtx.ok) {
            const reasonCode = preDesktopCtx.reasonCode || 'backup_blocked';
            pauseAutoSwitchForSwitchOutcome(autoOp.opId, 'backup_blocked', reasonCode);
            setSanitizedSwitchResult({
              opId: autoOp.opId,
              status: 'backup_blocked',
              stage: 'precheck',
              target: prePlan.activeSlot,
              targetAccountId: null,
              actualAccountId: null,
              actualAccountUnimported: false,
              restoredAccountId: null,
              restoredUnimported: false,
              reasonCode,
              canReverify: false,
              canRestore: Boolean(activeSwitchContext && activeSwitchContext.originalIdentity.status === 'logged_in'),
              willRestartOnRestore: Boolean(activeSwitchContext && prePlan.running),
              desktopLaunched: Boolean(prePlan.running),
              autoSwitchPaused: true,
              isAutoSwitch: true,
              updatedAtMs: nowMsFn()
            });
            // Per checklist Section V: on backup_blocked in runAutoSwitchFlow, update in-memory state ONLY
            // and notifyStateChanged(false), skipping history writes, onAutoSwitchCompleted, and Hub sync!
            return {
              ok: false,
              opId: autoOp.opId,
              status: 'backup_blocked',
              stage: 'precheck',
              reasonCode,
              error: preDesktopCtx.error
            };
          }
        }
      }

      if (scheduler.isRefreshing()) {
        await waitForActiveRefresh();
      } else {
        const nowMsBeforeRefresh = nowMsFn();
        const nowSec = Math.floor(nowMsBeforeRefresh / 1000);
        const lastSec = scheduler.getLastRefreshTimestamp();
        const candidates = store.listAccounts().filter((a) => !a.disabled && !a.banned && a.hasToken);
        const hasUnfetchedOrStaleCandidate = candidates.some((a) => {
          const rawTs = Number(a.quota?.lastUpdatedAt || 0);
          const tsMs = rawTs > 0 && rawTs < 1e12 ? rawTs * 1000 : rawTs;
          return tsMs <= 0 || nowMsBeforeRefresh - tsMs > AUTO_SWITCH_MAX_QUOTA_AGE_MS;
        });
        if (candidates.length > 0 && (lastSec <= 0 || nowSec - lastSec >= 45 || hasUnfetchedOrStaleCandidate)) {
          await refreshAccounts([]);
        }
      }

      if (stopped) return { ok: false, skipped: 'stopped' };
      const freshCfg = store.getConfig();
      if (!freshCfg.autoSwitchEnabled) {
        return { ok: false, skipped: 'disabled' };
      }

      const active = store.getActiveAccounts();
      const slot = targetClient === 'ide' || (targetClient === 'auto' && activeClients?.ideRunning && !activeClients?.classicRunning)
        ? 'ide'
        : (targetClient === 'agy'
            ? 'agy'
            : (targetClient === 'acp' || (targetClient === 'auto' && !activeClients?.classicRunning && !activeClients?.ideRunning && activeClients?.acpRunning)
                ? 'acp'
                : 'classic'));
      const slotId = active[slot];
      /** @type {Set<string>} */
      const excludeIdSet = new Set();
      /** @type {Set<string>} */
      const excludeEmailSet = new Set();
      if (evalRes.accountEmail) {
        excludeEmailSet.add(evalRes.accountEmail);
        const matched = store.findAccountByEmail(evalRes.accountEmail);
        if (matched?.id) excludeIdSet.add(matched.id);
        if (slotId && (slot === 'acp' || (slot === 'agy' && evalRes.sourceDetail !== 'cli'))) {
          excludeIdSet.add(slotId);
        }
      } else {
        if (slotId) excludeIdSet.add(slotId);
        const localHints = await detectLocalLoggedInAccountHints();
        for (const id of localHints.accountIds) excludeIdSet.add(id);
        for (const em of localHints.emails) excludeEmailSet.add(em);
      }

      const selectionNowMs = nowMsFn();
      const best = autoSwitch.selectReplacementAccount(store.listAccounts(), {
        selectionMode: freshCfg.selectionMode,
        thresholdPercent: freshCfg.autoSwitchThresholdPercent,
        scope: freshCfg.autoSwitchScope,
        excludeIds: excludeIdSet,
        excludeEmails: excludeEmailSet,
        excludeAccountKeys: evalRes.accountKey ? [evalRes.accountKey] : [],
        preferredFamilies: evalRes.exhaustedFamilies,
        requireVerifiedQuota: true,
        maxQuotaAgeMs: AUTO_SWITCH_MAX_QUOTA_AGE_MS,
        nowMs: selectionNowMs
      });

      if (!best) {
        const emptyRecord = commitAutoSwitchRecord({
          at: nowMsFn(),
          fromEmail: evalRes.accountEmail || '',
          toEmail: '',
          target: targetClient,
          mode: '',
          triggerLabel: evalRes.triggerLabel,
          ok: false,
          error: 'No eligible unexhausted account in pool'
        });
        lastAutoSwitchAttemptMs = nowMsFn();
        lastAutoSwitchWasEmptyPool = true;
        try { options.onAutoSwitchCompleted?.(emptyRecord); } catch (_) {}
        return { ok: false, error: emptyRecord.error, lastAutoSwitch: emptyRecord };
      }

      const shouldEscalateHotSwitch = Boolean(
        lastUnverifiedHotSwitch
        && evalRes.accountEmail
        && lastUnverifiedHotSwitch.fromEmail === evalRes.accountEmail
        && selectionNowMs - lastUnverifiedHotSwitch.at < 15 * 60_000
      );
      if (shouldEscalateHotSwitch) {
        lastUnverifiedHotSwitch = null;
      }

      const prevLastAutoSwitchAttemptMs = lastAutoSwitchAttemptMs;
      const prevLastAutoSwitchWasEmptyPool = lastAutoSwitchWasEmptyPool;
      lastAutoSwitchAttemptMs = nowMsFn();
      lastAutoSwitchWasEmptyPool = false;
      const finalGuardTarget = prePlan?.activeSlot || slot;
      const preWriteCheck = async () => {
        const guard = await evaluateActiveAgyGuardAsync(finalGuardTarget);
        if (guard.blocked) {
          const abortErr = new Error(`${autoSwitch.PRE_WRITE_ABORT_PREFIX}${guard.reason}`);
          /** @type {any} */ (abortErr).code = 'AUTO_SWITCH_PRE_WRITE_ABORT';
          /** @type {any} */ (abortErr).reasonCode = guard.reasonCode;
          throw abortErr;
        }
        return guard.verifiedWslScope;
      };
      /** @type {any} */
      const switchRes = await switchAccountTo(best.id, targetClient, {
        isAutoSwitch: true,
        syncAgyCli: syncAgyCliForAuto,
        forceRestart: shouldEscalateHotSwitch,
        triggeredFromEmail: evalRes.accountEmail || '',
        triggerLabel: evalRes.triggerLabel || '',
        preWriteCheck,
        verifiedWslScope: preGuard.verifiedWslScope,
        _sharedOp: autoOp,
        ...(prePlan && !shouldEscalateHotSwitch ? { _preparedPlan: prePlan } : {}),
        ...(preDesktopCtx?.ok ? { _preparedDesktopCtx: preDesktopCtx } : {})
      });
      if (switchRes?.status === 'backup_blocked') {
        lastAutoSwitchAttemptMs = prevLastAutoSwitchAttemptMs;
        lastAutoSwitchWasEmptyPool = prevLastAutoSwitchWasEmptyPool;
        return { ...switchRes, account: best };
      }
      if (switchRes?.skipped === 'active_agy') {
        lastAutoSwitchAttemptMs = prevLastAutoSwitchAttemptMs;
        lastAutoSwitchWasEmptyPool = prevLastAutoSwitchWasEmptyPool;
        (logger.warn || console.warn)(`[antigravity-manager] Aborting '${finalGuardTarget}' auto-switch before credential write: ${switchRes.reason || switchRes.error || ''}`);
        return {
          ok: false,
          skipped: 'active_agy',
          reasonCode: switchRes.reasonCode,
          reason: switchRes.reason || switchRes.error || ''
        };
      }
      if (switchRes?.ok) {
        manualAck = null;
      }
      const record = commitAutoSwitchRecord({
        at: nowMsFn(),
        fromEmail: evalRes.accountEmail || '',
        toEmail: best.email || best.id,
        target: String(switchRes?.target || targetClient),
        mode: String(switchRes?.mode || ''),
        triggerLabel: evalRes.triggerLabel,
        ok: Boolean(switchRes?.ok),
        ...(typeof switchRes?.status === 'string' && switchRes.status ? { status: switchRes.status } : {}),
        ...(typeof switchRes?.reasonCode === 'string' && switchRes.reasonCode ? { reasonCode: switchRes.reasonCode } : {}),
        ...(switchRes?.autoSwitchPaused ? { autoSwitchPaused: true } : {}),
        resumedCount: Number(switchRes?.resumedCount || 0),
        resumedConversations: Array.isArray(switchRes?.resumedConversations) ? switchRes.resumedConversations : [],
        ...(switchRes?.resumeError ? { resumeError: String(switchRes.resumeError) } : {}),
        ...(switchRes?.error ? { error: String(switchRes.error) } : {}),
        ...(switchRes?.rollbackFailed
          ? {
              rollbackFailed: true,
              inconsistentTargets: Array.isArray(switchRes.inconsistentTargets) ? switchRes.inconsistentTargets : [],
              ...(switchRes?.primaryError ? { primaryError: String(switchRes.primaryError) } : {}),
              ...(switchRes?.autoSwitchPaused ? { autoSwitchPaused: true } : {})
            }
          : {})
      });
      try { options.onAutoSwitchCompleted?.(record); } catch (_) {}
      return { ...switchRes, account: best, lastAutoSwitch: record };
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error);
      const errRecord = commitAutoSwitchRecord({
        at: nowMsFn(),
        fromEmail: evalRes.accountEmail || '',
        toEmail: '',
        target: targetClient,
        mode: '',
        triggerLabel: evalRes.triggerLabel,
        ok: false,
        error: errMsg
      });
      lastAutoSwitchAttemptMs = nowMsFn();
      try { options.onAutoSwitchCompleted?.(errRecord); } catch (_) {}
      return { ok: false, error: errMsg, lastAutoSwitch: errRecord };
    } finally {
      autoSwitchInFlight = false;
      if (currentOperation?.opId === autoOp.opId) {
        currentOperation = null;
      }
      notifyStateChanged(false);
    }
  }

  /**
   * Snapshot or prune manually acknowledged exhausted windows against the latest local RPC limits.
   * @param {unknown} limits
   * @param {Record<string, any>} cfg
   */
  function reconcileManualAck(limits, cfg) {
    const ack = manualAck;
    if (!ack) return;
    const rows = autoSwitch.listLocalExhaustedWindowKeys(limits, cfg, {
      minUpdatedAtMs: lastSwitchCompletedAtMs
    });
    if (rows.length === 0) return;

    const match = rows.find((r) => r.email === ack.email)
      || (rows.every((r) => !r.email) ? rows[0] : undefined);
    if (!match) {
      const hasDifferentEmail = rows.some((r) => r.email && r.email !== ack.email);
      if (hasDifferentEmail) {
        manualAck = null;
        return;
      }
      if (ack.windowKeys === null && nowMsFn() - ack.sinceMs > MANUAL_ACK_PENDING_TTL_MS) {
        manualAck = null;
      }
      return;
    }

    if (ack.windowKeys === null) {
      ack.windowKeys = new Set(match.keys);
      return;
    }

    for (const key of [...ack.windowKeys]) {
      if (match.meteredKeys.has(key) && !match.keys.has(key)) {
        ack.windowKeys.delete(key);
      }
    }
  }

  /**
   * Resolve the model(s) currently active in local Antigravity conversations (or selected in UI)
   * so exhausted pools unused by the active model(s) do not trigger false auto-switches.
   *
   * @param {unknown} limits
   * @param {Record<string, any>} cfg
   * @returns {{ activeModels: string[], modelCatalog: Record<string, any> | null }}
   */
  function resolveActiveModelsForLimits(limits, cfg) {
    const modelCatalog = typeof options.getLocalModelCatalog === 'function'
      ? (options.getLocalModelCatalog() || null)
      : null;
    const rows = autoSwitch.listLocalExhaustedWindowKeys(limits, cfg, {
      minUpdatedAtMs: lastSwitchCompletedAtMs
    });
    const onlyCliRows = rows.length > 0 && rows.every((r) => r.sourceDetail === 'cli');
    const effectiveTarget = onlyCliRows ? 'agy' : (cfg.defaultSwitchTarget || 'auto');

    if (typeof options.getActiveLocalModels === 'function') {
      try {
        const res = options.getActiveLocalModels({
          nowMs: nowMsFn(),
          targetClient: effectiveTarget,
          runningConversationIds: recentRunningConversations.keys(),
          modelCatalog
        });
        const list = Array.isArray(res) ? res : (Array.isArray(res?.models) ? res.models : []);
        return {
          activeModels: list.map((m) => String(m || '').trim()).filter(Boolean),
          modelCatalog
        };
      } catch (_) {
        return { activeModels: [], modelCatalog };
      }
    }

    if (options.switcherDeps && !options.taskResumeDeps) {
      return { activeModels: [], modelCatalog };
    }

    try {
      const detected = activeModel.detectActiveLocalModels({
        ...(options.taskResumeDeps || {}),
        nowMs: nowMsFn(),
        targetClient: effectiveTarget,
        runningConversationIds: recentRunningConversations.keys(),
        modelCatalog
      });
      return {
        activeModels: Array.isArray(detected?.models) ? detected.models : [],
        modelCatalog
      };
    } catch (_) {
      return { activeModels: [], modelCatalog };
    }
  }

  /**
   * @param {unknown} limits
   * @param {Record<string, any>} cfg
   */
  function evaluateTrigger(limits, cfg) {
    const { activeModels, modelCatalog } = resolveActiveModelsForLimits(limits, cfg);
    return autoSwitch.evaluateLocalQuotaTrigger(limits, cfg, {
      acknowledged: manualAck?.windowKeys
        ? { email: manualAck.email, windowKeys: manualAck.windowKeys }
        : null,
      minUpdatedAtMs: lastSwitchCompletedAtMs,
      activeModels,
      modelCatalog
    });
  }

  /**
   * Evaluate a read-only local Antigravity RPC limits snapshot and trigger auto-switch when exhausted.
   * @param {unknown} limits
   */
  async function onLocalLimitsUpdated(limits) {
    if (stopped) return { triggered: false, skipped: 'stopped' };
    if (credentialInconsistency) {
      pendingAutoSwitchLimits = null;
      busyDeferralStartedAtMs = 0;
      return {
        triggered: false,
        skipped: 'credential_inconsistency',
        error: credentialInconsistency.error,
        inconsistentTargets: [...credentialInconsistency.inconsistentTargets]
      };
    }
    if (isAutoSwitchPausedByPendingSwitch()) {
      const recovered = await tryAutoRecoverUnifiedLoginPauseAsync();
      if (!recovered && isAutoSwitchPausedByPendingSwitch()) {
        pendingAutoSwitchLimits = null;
        busyDeferralStartedAtMs = 0;
        return {
          triggered: false,
          skipped: 'switch_paused',
          status: pausedSwitchState?.status || 'unconfirmed'
        };
      }
    }
    const cfg = store.getConfig();
    if (!cfg.autoSwitchEnabled) {
      pendingAutoSwitchLimits = null;
      busyDeferralStartedAtMs = 0;
      return { triggered: false, skipped: 'disabled' };
    }
    reconcileManualAck(limits, cfg);
    const evalRes = evaluateTrigger(limits, cfg);
    if (!evalRes.triggered) {
      pendingAutoSwitchLimits = null;
      busyDeferralStartedAtMs = 0;
      return { triggered: false, skipped: 'within_quota' };
    }
    if (isSwitchOperationBusy() || isWarmupInFlight()) {
      return { triggered: true, skipped: 'in_flight' };
    }
    const now = nowMsFn();
    const baseCooldownMs = Math.max(30, Number(cfg.autoSwitchCooldownSeconds || 180)) * 1000;
    const effectiveCooldownMs = lastAutoSwitchWasEmptyPool
      ? Math.max(baseCooldownMs, 300_000)
      : baseCooldownMs;
    if (lastAutoSwitchAttemptMs > 0 && now - lastAutoSwitchAttemptMs < effectiveCooldownMs) {
      return { triggered: true, skipped: 'cooldown' };
    }
    const isBusy = options.isLocalAntigravityBusy?.() === true;
    const resumeApiForBusy = /** @type {typeof taskResume} */ (options.taskResumeDeps?.api || taskResume);
    const shouldDeferBusy = !evalRes.hardExhausted
      ? isBusy
      : (isBusy && (
          typeof options.isLocalAntigravityActivelyGenerating === 'function'
            ? options.isLocalAntigravityActivelyGenerating({ nowMs: now, targetClient: cfg.defaultSwitchTarget }) === true
            : (options.switcherDeps
                ? true
                : (typeof resumeApiForBusy.hasActivelyGeneratingTurn === 'function'
                    ? resumeApiForBusy.hasActivelyGeneratingTurn({
                        ...(options.taskResumeDeps || {}),
                        nowMs: now,
                        targetClient: cfg.defaultSwitchTarget
                      })
                    : true))
        ));
    if (shouldDeferBusy) {
      if (busyDeferralStartedAtMs <= 0) {
        busyDeferralStartedAtMs = now;
      }
      const maxDeferMs = evalRes.hardExhausted && options.autoSwitchMonitorOptions?.maxBusyDeferralMs === undefined
        ? Math.min(AUTO_SWITCH_MAX_BUSY_DEFERRAL_MS, 15_000)
        : AUTO_SWITCH_MAX_BUSY_DEFERRAL_MS;
      if (!evalRes.hardExhausted || now - busyDeferralStartedAtMs < maxDeferMs) {
        pendingAutoSwitchLimits = limits;
        return { triggered: true, skipped: 'session_busy' };
      }
    } else {
      busyDeferralStartedAtMs = 0;
    }
    const outcome = await runAutoSwitchFlow(evalRes);
    return { triggered: true, ...outcome };
  }

  /**
   * @param {{ busy?: boolean, runningConversationIds?: string[] }} [activityInfo]
   */
  function onLocalActivityChanged(activityInfo) {
    if (stopped) return null;
    const now = nowMsFn();
    if (Array.isArray(activityInfo?.runningConversationIds)) {
      for (const rawId of activityInfo.runningConversationIds) {
        const cid = String(rawId || '').trim();
        if (cid) recentRunningConversations.set(cid, now);
      }
    }
    const isNowBusy = typeof activityInfo?.busy === 'boolean'
      ? activityInfo.busy
      : options.isLocalAntigravityBusy?.() === true;
    const previouslyBusy = wasLocalAntigravityBusy;
    wasLocalAntigravityBusy = isNowBusy;

    if (isAutoSwitchPausedByPendingSwitch() || credentialInconsistency) {
      pendingAutoSwitchLimits = null;
      busyDeferralStartedAtMs = 0;
      if (
        pausedSwitchState?.reasonCode === 'unified_login_required'
        || pausedSwitchState?.reasonCode === 'keyring_locked'
        || pausedSwitchState?.reasonCode === 'keyring_unavailable'
      ) {
        void tryAutoRecoverUnifiedLoginPauseAsync();
      }
      return null;
    }

    if (!isNowBusy && pendingAutoSwitchLimits) {
      const queued = pendingAutoSwitchLimits;
      pendingAutoSwitchLimits = null;
      busyDeferralStartedAtMs = 0;
      if (typeof options.probeLocalLimits === 'function') {
        return probeAndEvaluateLocalQuota('deferred_turn_end', {
          bypassMinInterval: true,
          fallbackLimits: queued
        });
      }
      return onLocalLimitsUpdated(queued);
    }

    if (store.getConfig().autoSwitchEnabled && typeof options.probeLocalLimits === 'function') {
      if (previouslyBusy && !isNowBusy) {
        scheduleLocalQuotaProbe(AUTO_SWITCH_TURN_END_DELAY_MS, 'turn_end', true);
      } else {
        scheduleLocalQuotaProbe(AUTO_SWITCH_ACTIVITY_DEBOUNCE_MS, 'activity', false);
      }
    }
    return null;
  }

  /**
   * @param {string[]} ids
   */
  function deleteAccounts(ids) {
    const removed = store.deleteAccounts(ids);
    notifyStateChanged(true);
    return { ok: true, removed };
  }

  /**
   * @param {string} id
   * @param {boolean} disabled
   */
  function setAccountDisabled(id, disabled) {
    const acc = store.getAccount(id);
    if (!acc) return { ok: false, error: 'Account not found' };
    const nextDisabled = Boolean(disabled);
    store.upsertAccount({
      ...acc,
      disabled: nextDisabled,
      disabledReason: nextDisabled ? 'Manually disabled' : '',
      disabledAt: nextDisabled ? Math.floor(Date.now() / 1000) : null
    });
    if (!nextDisabled) resetEmptyPoolBackoff();
    notifyStateChanged(true);
    return { ok: true, account: store.getAccount(id) };
  }

  /**
   * @param {string} id
   * @param {unknown} weight
   */
  function setAccountWeight(id, weight) {
    const updated = store.setAccountWeight(id, weight);
    if (!updated) return { ok: false, error: 'Account not found' };
    resetEmptyPoolBackoff();
    notifyStateChanged(false);
    return { ok: true, account: updated };
  }

  /**
   * @param {string[]} orderedIds
   */
  function reorderAccounts(orderedIds) {
    const accounts = store.reorderAccounts(Array.isArray(orderedIds) ? orderedIds : []);
    notifyStateChanged(true);
    return { ok: true, accounts };
  }

  function resolveExistingDesktopStoragePath() {
    const classicPath = deviceProfile.getStoragePath('classic');
    if (classicPath && fs.existsSync(classicPath)) return classicPath;
    const idePath = deviceProfile.getStoragePath('ide');
    if (idePath && fs.existsSync(idePath)) return idePath;
    return classicPath || idePath || '';
  }

  /**
   * @param {string} id
   * @param {'generate' | 'capture'} [mode]
   */
  function bindDeviceProfile(id, mode = 'generate') {
    const acc = store.getAccount(id);
    if (!acc) return { ok: false, error: 'Account not found' };
    try {
      const existingStorage = resolveExistingDesktopStoragePath();
      const orig = existingStorage ? deviceProfile.readDeviceProfile(existingStorage) : null;
      if (orig) store.saveOriginalDeviceProfileIfMissing(orig);
      const profile = mode === 'capture'
        ? (orig || deviceProfile.generateDeviceProfile())
        : deviceProfile.generateDeviceProfile();
      const updated = store.upsertAccount({ ...acc, deviceProfile: profile });
      notifyStateChanged(true);
      return { ok: true, account: updated, deviceProfile: profile };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  function restoreOriginalDevice() {
    const orig = store.getOriginalDeviceProfile();
    if (!orig) return { ok: false, error: 'No original device backup found' };
    const storagePath = resolveExistingDesktopStoragePath();
    if (!storagePath) return { ok: false, error: 'storage.json not found' };
    try {
      deviceProfile.writeDeviceProfile(storagePath, orig);
      return { ok: true, storagePath };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  function detectActiveClients() {
    const pmApi = options.switcherDeps?.processManager || processManager;
    const procs = pmApi.listProcesses(options.switcherDeps || {});
    const procDeps = { ...(options.switcherDeps || {}), listProcesses: () => procs };
    const defaultDataDir = importExport.defaultManagerDataDir();
    let classicVersion = cachedClassicVersion;
    try {
      const cfg = store.getConfig();
      const exePath = typeof pmApi.getAntigravityExecutablePath === 'function'
        ? pmApi.getAntigravityExecutablePath('classic', { ...procDeps, customExecutablePaths: cfg.customExecutablePaths })
        : null;
      if (exePath && typeof pmApi.detectAntigravityVersion === 'function') {
        const ver = pmApi.detectAntigravityVersion(exePath);
        if (ver) {
          classicVersion = ver;
          cachedClassicVersion = ver;
        }
      }
    } catch (_) {}
    return {
      classicRunning: pmApi.isAntigravityRunning('classic', procDeps),
      ideRunning: pmApi.isAntigravityRunning('ide', procDeps),
      agyRunning: pmApi.isProcessRunningByName('agy', procDeps),
      acpRunning: pmApi.isProcessRunningByName('agy_acp_server', procDeps),
      classicVersion,
      defaultDataDir,
      defaultDataDirExists: Boolean(defaultDataDir && fs.existsSync(defaultDataDir))
    };
  }

  async function detectActiveClientsAsync() {
    const pmApi = options.switcherDeps?.processManager || processManager;
    const procs = typeof pmApi.listProcessesAsync === 'function'
      ? await pmApi.listProcessesAsync(options.switcherDeps || {})
      : pmApi.listProcesses(options.switcherDeps || {});
    const procDeps = { ...(options.switcherDeps || {}), listProcesses: () => procs };
    const defaultDataDir = importExport.defaultManagerDataDir();
    let defaultDataDirExists = false;
    if (defaultDataDir) {
      try {
        await fs.promises.access(defaultDataDir);
        defaultDataDirExists = true;
      } catch (_) {}
    }
    let classicVersion = cachedClassicVersion;
    try {
      const cfg = store.getConfig();
      const exeDeps = { ...procDeps, customExecutablePaths: cfg.customExecutablePaths };
      const exePath = typeof pmApi.getAntigravityExecutablePathAsync === 'function'
        ? await pmApi.getAntigravityExecutablePathAsync('classic', exeDeps)
        : (typeof pmApi.getAntigravityExecutablePath === 'function' ? pmApi.getAntigravityExecutablePath('classic', exeDeps) : null);
      if (exePath) {
        const ver = typeof pmApi.detectAntigravityVersionAsync === 'function'
          ? await pmApi.detectAntigravityVersionAsync(exePath)
          : (typeof pmApi.detectAntigravityVersion === 'function' ? pmApi.detectAntigravityVersion(exePath) : null);
        if (ver) {
          classicVersion = ver;
          cachedClassicVersion = ver;
        }
      }
    } catch (_) {}
    return {
      classicRunning: pmApi.isAntigravityRunning('classic', procDeps),
      ideRunning: pmApi.isAntigravityRunning('ide', procDeps),
      agyRunning: pmApi.isProcessRunningByName('agy', procDeps),
      acpRunning: pmApi.isProcessRunningByName('agy_acp_server', procDeps),
      classicVersion,
      defaultDataDir,
      defaultDataDirExists
    };
  }

  async function verifyStartupDesktopReadinessAsync() {
    if (stopped || !hasDesktopProtectionScope || !store.getConfig().autoSwitchEnabled) return;
    if (isSwitchOperationBusy() || isAutoSwitchPausedByPendingSwitch()) return;
    try {
      const cfg = store.getConfig();
      const preDeps = {
        nowSec: nowSecFn,
        ...(options.switcherDeps || {}),
        fetch: options.fetch,
        customExecutablePaths: cfg.customExecutablePaths
      };
      const plan = await switcher.resolveSwitchPlanAsync({
        targetClient: cfg.defaultSwitchTarget || 'auto',
        forceRestart: false,
        deps: preDeps
      });
      if (stopped || plan.kind !== 'desktop' || plan.isIde) return;
      const check = await prepareProtectedDesktopContextAsync({
        plan,
        syncAgyCli: false
      });
      if (stopped) return;
      if (!check.ok) {
        const reasonCode = check.reasonCode || 'backup_blocked';
        // Transient startup states while Antigravity is still booting must not
        // permanently latch auto-switch into a paused error state; fall back to
        // the normal delayed startup probe instead.
        if (
          reasonCode === 'ls_not_ready'
          || reasonCode === 'original_identity_unconfirmed'
          || reasonCode === 'statedb_read_failed'
          || reasonCode === 'rpc_probe_failed'
        ) {
          if (typeof options.probeLocalLimits === 'function') {
            scheduleLocalQuotaProbe(AUTO_SWITCH_STARTUP_DELAY_MS, 'startup', true);
          }
          return;
        }
        const startupOpId = nextOperationId();
        pauseAutoSwitchForSwitchOutcome(startupOpId, 'backup_blocked', reasonCode);
        setSanitizedSwitchResult({
          opId: startupOpId,
          status: 'backup_blocked',
          stage: 'precheck',
          target: 'classic',
          targetAccountId: null,
          actualAccountId: null,
          actualAccountUnimported: false,
          restoredAccountId: null,
          restoredUnimported: false,
          reasonCode,
          canReverify: false,
          canRestore: false,
          willRestartOnRestore: false,
          desktopLaunched: Boolean(plan.running),
          autoSwitchPaused: true,
          isAutoSwitch: true,
          updatedAtMs: nowMsFn()
        });
        notifyStateChanged(false);
        return;
      }
      if (typeof options.probeLocalLimits === 'function') {
        scheduleLocalQuotaProbe(AUTO_SWITCH_STARTUP_DELAY_MS, 'startup', true);
      }
    } catch (_) {}
  }

  function start() {
    started = true;
    scheduler.start();
    reconcileAutoSwitchMonitor();
    if (store.getConfig().autoSwitchEnabled) {
      if (hasDesktopProtectionScope) {
        void verifyStartupDesktopReadinessAsync();
      } else if (typeof options.probeLocalLimits === 'function') {
        scheduleLocalQuotaProbe(AUTO_SWITCH_STARTUP_DELAY_MS, 'startup', true);
      }
    }
    scheduleHubSync();
  }

  function stop() {
    stopped = true;
    started = false;
    pendingAutoSwitchLimits = null;
    busyDeferralStartedAtMs = 0;
    manualAck = null;
    lastSwitchCompletedAtMs = 0;
    activeSwitchContext = null;
    pausedSwitchState = null;
    switchResultState = null;
    if (currentOperation) {
      currentOperation.controller.abort();
      currentOperation = null;
    }
    clearAutoSwitchMonitorTimers();
    scheduler.stop();
    resolveRefreshWaiters();
    resolveStopWaiters();
    clearRefreshStateTimer();
    if (hubSyncTimer) {
      clearTimeout(hubSyncTimer);
      hubSyncTimer = null;
    }
    activeRefreshAbort?.abort();
    activeWarmupAbort?.abort();
    if (activeOAuthSession) {
      const current = activeOAuthSession;
      activeOAuthSession = null;
      current.controller.abort();
      current.session.cancel();
    }
  }

  return {
    start,
    stop,
    getState,
    updateConfig,
    refreshAccounts,
    refreshAccount,
    probeAccountBan,
    cancelRefresh,
    warmupAccounts,
    warmupAccount,
    cancelWarmup,
    startOAuthLogin,
    submitOAuthCode,
    getOAuthState,
    cancelOAuthLogin,
    importFromString,
    importDataDir,
    importStateDb,
    scanLocalAccounts,
    importV1Dir,
    exportJson,
    switchAccountTo,
    switchBestAccount,
    reverifySwitch,
    restorePreviousAccount,
    dismissSwitchResult,
    onLocalLimitsUpdated,
    onLocalActivityChanged,
    deleteAccounts,
    reorderAccounts,
    setAccountDisabled,
    setAccountWeight,
    bindDeviceProfile,
    restoreOriginalDevice,
    detectActiveClients,
    detectActiveClientsAsync,
    pushSnapshotToHubNow
  };
}

module.exports = { createAntigravityManagerService };
