// @ts-check
'use strict';

const os = require('node:os');
const antigravityProbe = require('../../shared/providers/antigravity/probe');
const processManager = require('./processManager');

const DEFAULT_COLD_START_TIMEOUT_MS = 20_000;
const DEFAULT_POLL_INTERVAL_MS = 250;
const DEFAULT_PER_RPC_TIMEOUT_MS = 4000;
const PROBE_METADATA = Object.freeze({
  ideName: 'antigravity',
  extensionName: 'antigravity',
  ideVersion: 'unknown',
  locale: 'en'
});

/**
 * Normalize an email address for exact identity comparison (trim + lowercase).
 *
 * @param {unknown} raw
 * @returns {string}
 */
function normalizeAccountEmail(raw) {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

/**
 * Extract a sanitized, non-sensitive diagnostic code from `GetAuthStatus.authResult`.
 *
 * @param {Record<string, any> | null | undefined} authResult
 * @returns {string}
 */
function extractAuthFailureReason(authResult) {
  if (!authResult || typeof authResult !== 'object') return 'missing_auth_result';
  if (typeof authResult.ineligibleReason === 'string' && authResult.ineligibleReason.trim()) {
    return authResult.ineligibleReason.trim();
  }
  if (authResult.ineligible) return 'ineligible';
  if (authResult.verificationRequired) return 'verification_required';
  if (authResult.tosViolation) return 'tos_violation';
  if (authResult.headlessAuthRequired) return 'headless_auth_required';
  if (authResult.projectRequired) return 'project_required';
  if (authResult.licenseRequired) return 'license_required';
  if (authResult.generalError) return 'general_error';
  return 'auth_invalid';
}

/**
 * Check whether an RPC failure indicates `GetAuthStatus` or `GetUserStatus` is unsupported
 * by this `language_server` version (HTTP 404 / Connect `unimplemented`).
 *
 * @param {unknown} err
 * @returns {boolean}
 */
function isUnsupportedMethodError(err) {
  const httpStatus = Number(/** @type {any} */ (err)?.httpStatus || 0);
  if (httpStatus === 404 || httpStatus === 405 || httpStatus === 501) return true;
  const msg = String(err instanceof Error ? err.message : err || '').toLowerCase();
  return msg.includes('returned 404') || msg.includes('unimplemented');
}

/**
 * Cancellable delay helper honoring `AbortSignal`.
 *
 * @param {number} ms
 * @param {AbortSignal | null | undefined} signal
 * @param {((ms: number) => Promise<void>) | undefined} customSleep
 * @returns {Promise<void>}
 */
async function sleepWithSignal(ms, signal, customSleep) {
  if (signal?.aborted) return;
  if (typeof customSleep === 'function') {
    await customSleep(ms);
    return;
  }
  await new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener?.('abort', onAbort);
      resolve(undefined);
    };
    const onAbort = () => finish();
    const timer = setTimeout(finish, ms);
    signal?.addEventListener?.('abort', onAbort, { once: true });
    if (signal?.aborted) finish();
  });
}

/**
 * Check whether a process `(pid, startTime)` matches an excluded pre-restart process record.
 * Handles PID reuse: if both records carry positive `startTime` values and they differ,
 * the PID belongs to a newly created process rather than the excluded old process.
 *
 * @param {number} pid
 * @param {number} startTime
 * @param {Map<number, number>} excludedMap
 * @returns {boolean}
 */
function isExcludedProcess(pid, startTime, excludedMap) {
  if (!excludedMap.has(pid)) return false;
  const excludedStart = excludedMap.get(pid) || 0;
  if (excludedStart > 0 && startTime > 0 && startTime !== excludedStart) {
    return false;
  }
  return true;
}

/**
 * Build an exclusion map (`pid -> startTime`) from previously captured desktop instances or raw descriptors.
 *
 * @param {Array<Record<string, any>> | null | undefined} excludedInstances
 * @returns {{ lsExcluded: Map<number, number>, mainExcluded: Map<number, number>, allExcluded: Map<number, number> }}
 */
function buildExclusionMaps(excludedInstances) {
  /** @type {Map<number, number>} */
  const lsExcluded = new Map();
  /** @type {Map<number, number>} */
  const mainExcluded = new Map();
  /** @type {Map<number, number>} */
  const allExcluded = new Map();

  for (const inst of Array.isArray(excludedInstances) ? excludedInstances : []) {
    if (!inst || typeof inst !== 'object') continue;
    if (Number.isSafeInteger(inst.mainPid) && inst.mainPid > 0) {
      const st = Number(inst.mainStartTime || 0);
      mainExcluded.set(inst.mainPid, st);
      allExcluded.set(inst.mainPid, st);
    }
    if (Number.isSafeInteger(inst.lsPid) && inst.lsPid > 0) {
      const st = Number(inst.lsStartTime || 0);
      lsExcluded.set(inst.lsPid, st);
      allExcluded.set(inst.lsPid, st);
    }
    for (const ls of Array.isArray(inst.lsProcs) ? inst.lsProcs : []) {
      if (Number.isSafeInteger(ls?.pid) && ls.pid > 0) {
        const st = Number(ls.startTime || 0);
        lsExcluded.set(ls.pid, st);
        allExcluded.set(ls.pid, st);
      }
    }
    if (inst.ownedSignatures instanceof Map) {
      for (const [pid, st] of inst.ownedSignatures.entries()) {
        if (Number.isSafeInteger(pid) && pid > 0) allExcluded.set(pid, Number(st || 0));
      }
    } else if (Array.isArray(inst.ownedSignatures)) {
      for (const pair of inst.ownedSignatures) {
        const pid = Number(pair?.[0] || 0);
        const st = Number(pair?.[1] || 0);
        if (Number.isSafeInteger(pid) && pid > 0) allExcluded.set(pid, st);
      }
    }
  }

  return { lsExcluded, mainExcluded, allExcluded };
}

/**
 * Inspect the target Classic desktop instance once (read-only) by matching the desktop process tree
 * against `probe.detectProcessInfos` (`kind === 'app'` ONLY — strictly excluding CLI `agy`, `Antigravity IDE`,
 * excluded pre-restart instances, and mismatched `--user-data-dir` instances), then querying
 * `GetAuthStatus` and `GetUserStatus` sequentially on the same verified socket/instance while ensuring
 * neither the process `(pid, startTime)` nor `sessionGeneration` changed between the two RPC calls.
 *
 * @param {{
 *   expectedEmail?: string | null,
 *   expectedUserDataDir?: string | null,
 *   expectedExePath?: string | null,
 *   excludedInstances?: Array<Record<string, any>>,
 *   launchHandle?: {
 *     pid?: number,
 *     exePath?: string,
 *     userDataDir?: string | null,
 *     getSpawnError?: () => Error | null,
 *     getExitInfo?: () => { code: number | null, signal: NodeJS.Signals | null, atMs: number } | null
 *   } | null,
 *   platform?: NodeJS.Platform,
 *   homeDir?: string,
 *   env?: NodeJS.ProcessEnv,
 *   signal?: AbortSignal,
 *   rpcTimeoutMs?: number,
 *   probeDeps?: Record<string, any>,
 *   processManager?: Record<string, any>,
 *   probe?: Record<string, any>
 * }} [options]
 */
async function inspectClassicDesktopIdentityOnce(options = {}) {
  const platform = options.platform || options.probeDeps?.platform || process.platform;
  const homeDir = options.homeDir || options.probeDeps?.homeDir || options.probeDeps?.home || os.homedir();
  const env = options.env || options.probeDeps?.env || process.env;
  const pm = /** @type {typeof processManager} */ (options.processManager || processManager);
  const probeApi = /** @type {typeof antigravityProbe} */ (options.probe || antigravityProbe);
  const rpcTimeoutMs = Math.max(500, Number(options.rpcTimeoutMs || DEFAULT_PER_RPC_TIMEOUT_MS));
  const signal = options.signal;

  const spawnErr = options.launchHandle?.getSpawnError?.();
  if (spawnErr) {
    return {
      status: /** @type {const} */ ('launch_failed'),
      reasonCode: 'spawn_error',
      error: spawnErr.message || 'Failed to launch Antigravity desktop executable',
      transient: false
    };
  }

  const listProcs = async () => (
    typeof pm.listProcessesAsync === 'function'
      ? await pm.listProcessesAsync({ ...(options.probeDeps || {}), platform })
      : pm.listProcesses({ ...(options.probeDeps || {}), platform })
  );

  const procsBefore = await listProcs();
  const describeFn = typeof pm.describeDesktopInstances === 'function'
    ? pm.describeDesktopInstances
    : processManager.describeDesktopInstances;
  const described = describeFn('classic', procsBefore, { platform });

  const { lsExcluded, mainExcluded, allExcluded } = buildExclusionMaps(options.excludedInstances);
  const normPathFn = typeof pm.normalizeInstancePath === 'function'
    ? pm.normalizeInstancePath
    : processManager.normalizeInstancePath;
  const normPath = (/** @type {string | null | undefined} */ p) => normPathFn(p, platform);
  const defaultDirsFn = typeof pm.getDefaultDesktopUserDataDirs === 'function'
    ? pm.getDefaultDesktopUserDataDirs
    : processManager.getDefaultDesktopUserDataDirs;
  const defaultProfileDirs = new Set(
    defaultDirsFn('classic', { platform, home: homeDir, env })
      .map((dir) => normPath(dir))
      .filter(Boolean)
  );
  // Canonicalize the platform's default user-data-dir and an omitted main-process flag (`""`)
  // as the same default profile so real Electron launches (where only GPU/renderer helpers carry
  // `--user-data-dir`) and early cold-start polls match cleanly without relaxing custom-profile isolation.
  const canonicalProfileDir = (/** @type {string} */ dirNorm) => (
    !dirNorm || defaultProfileDirs.has(dirNorm) ? '' : dirNorm
  );
  const expectedUdirNorm = normPath(options.expectedUserDataDir ?? options.launchHandle?.userDataDir ?? null);
  const expectedProfileKey = canonicalProfileDir(expectedUdirNorm);
  const hasExplicitExpectedUdir = options.expectedUserDataDir !== undefined || Boolean(options.launchHandle?.userDataDir);

  // Filter live Classic desktop instances excluding pre-restart instances and mismatched --user-data-dir profiles
  const candidateInstances = described.instances.filter((inst) => {
    if (isExcludedProcess(inst.mainPid, inst.mainStartTime, mainExcluded)) return false;
    if (isExcludedProcess(inst.mainPid, inst.mainStartTime, allExcluded)) return false;
    if (hasExplicitExpectedUdir && canonicalProfileDir(inst.normalizedUserDataDir) !== expectedProfileKey) {
      return false;
    }
    return true;
  });

  if (candidateInstances.length === 0) {
    const exitInfo = options.launchHandle?.getExitInfo?.();
    if (exitInfo && (exitInfo.code !== 0 || exitInfo.signal)) {
      return {
        status: /** @type {const} */ ('launch_failed'),
        reasonCode: 'process_exited_early',
        error: `Antigravity exited immediately (${exitInfo.signal || `code ${exitInfo.code}`})`,
        transient: false
      };
    }
    return {
      status: /** @type {const} */ ('not_running'),
      reasonCode: 'classic_not_running',
      transient: true
    };
  }

  // If launchHandle recorded a specific spawned PID that matches one of multiple candidate instances, narrow to it
  let scopedInstances = candidateInstances;
  const launchedPid = Number(options.launchHandle?.pid || 0);
  if (scopedInstances.length > 1 && launchedPid > 0) {
    const byLaunchedPid = scopedInstances.filter((inst) => inst.mainPid === launchedPid || inst.allPids.has(launchedPid));
    if (byLaunchedPid.length === 1) {
      scopedInstances = byLaunchedPid;
    }
  }
  if (scopedInstances.length > 1 && options.expectedExePath) {
    const expectedInstall = typeof pm.deriveInstallRoot === 'function'
      ? pm.deriveInstallRoot(options.expectedExePath, platform)
      : normPath(options.expectedExePath);
    if (expectedInstall) {
      const byInstall = scopedInstances.filter((inst) => !inst.installRoot || inst.installRoot === expectedInstall);
      if (byInstall.length === 1) {
        scopedInstances = byInstall;
      }
    }
  }

  // Electron's single-instance lock prevents two real GUI hosts from sharing the default profile.
  // If an established default-profile host (owning language_server or Chromium --type= helpers) is
  // accompanied by a bare zero-helper, zero-user-data-dir process (e.g. an orphaned ELECTRON_RUN_AS_NODE
  // worker or transient single-instance lock forwarder), narrow to the real host(s) while preserving
  // every custom --user-data-dir profile and every instance with active runtime children.
  if (scopedInstances.length > 1) {
    const hasDesktopRuntimeEvidence = (/** @type {Record<string, any>} */ inst) => (
      (Array.isArray(inst.lsProcs) && inst.lsProcs.length > 0)
      || (Array.isArray(inst.helperProcs) && inst.helperProcs.some((h) => String(h?.args || '').toLowerCase().includes('--type=')))
    );
    const hasActiveDefaultHost = scopedInstances.some(
      (inst) => canonicalProfileDir(inst.normalizedUserDataDir) === '' && hasDesktopRuntimeEvidence(inst)
    );
    if (hasActiveDefaultHost) {
      const nonBareDefaultGhosts = scopedInstances.filter(
        (inst) => Boolean(inst.normalizedUserDataDir) || hasDesktopRuntimeEvidence(inst)
      );
      if (nonBareDefaultGhosts.length >= 1) {
        scopedInstances = nonBareDefaultGhosts;
      }
    }
  }

  if (scopedInstances.length > 1) {
    return {
      status: /** @type {const} */ ('unconfirmed'),
      reasonCode: 'ambiguous_instances',
      transient: false
    };
  }

  const targetInstance = scopedInstances[0];
  const probeCallDeps = {
    ...(options.probeDeps || {}),
    platform,
    homeDir,
    env,
    timeoutMs: rpcTimeoutMs,
    ...(signal ? { signal } : {})
  };

  /** @type {Array<Record<string, any>>} */
  let processInfos;
  try {
    processInfos = await probeApi.detectProcessInfos(probeCallDeps);
  } catch (_) {
    return {
      status: /** @type {const} */ ('unconfirmed'),
      reasonCode: 'ls_not_ready',
      instance: summarizeDesktopInstance(targetInstance),
      transient: true
    };
  }

  // Accept ONLY Classic desktop language_server processes associated with targetInstance.
  // Note: `probe.detectProcessInfos` labels Classic builds whose language_server binary lives under
  // `resources/app/extensions/antigravity/bin/language_server*` (Ubuntu `/opt/Antigravity`, Windows
  // `Antigravity.exe`) as `kind === 'ide'` and standalone Jetski builds as `kind === 'app'`.
  // Strictly exclude CLI (`kind === 'cli'` or `--subclient_type cli`), `Antigravity IDE`, and non-Antigravity IDEs.
  const isIdePathFn = typeof pm.isAntigravityIdePath === 'function'
    ? pm.isAntigravityIdePath
    : processManager.isAntigravityIdePath;
  const lsByPid = new Map(procsBefore.map((p) => [p.pid, p]));
  const ownedLsPidSet = new Set(targetInstance.lsProcs.map((l) => l.pid));
  const appInfos = (Array.isArray(processInfos) ? processInfos : []).filter((info) => {
    if (!info || (info.kind !== 'app' && info.kind !== 'ide')) return false;
    const lsProc = lsByPid.get(info.pid);
    const cmd = String(info.commandLine || lsProc?.args || '');
    if (/(?:^|\s)--subclient_type(?:=|\s+)["']?cli(?:\s|["']|$)/i.test(cmd)) {
      return false;
    }
    const ideNameMatch = cmd.match(/--override_ide_name(?:=|\s+)["']?([^\s"']+)/i);
    if (ideNameMatch && ideNameMatch[1].toLowerCase() !== 'antigravity') {
      return false;
    }
    if (isIdePathFn(cmd)) return false;
    if (lsProc && (isIdePathFn(lsProc.exePath || '') || isIdePathFn(lsProc.args || ''))) {
      return false;
    }
    const lsStart = Number(lsProc?.startTime || 0);
    if (isExcludedProcess(info.pid, lsStart, lsExcluded) || isExcludedProcess(info.pid, lsStart, allExcluded)) {
      return false;
    }
    if (ownedLsPidSet.size > 0) {
      return ownedLsPidSet.has(info.pid);
    }
    // When process table had no explicit ppid linkage yet (e.g. minimal mock), ensure LS is not owned by another main instance
    const ownedByOtherMain = described.instances.some(
      (other) => other.mainPid !== targetInstance.mainPid && other.lsProcs.some((l) => l.pid === info.pid)
    );
    if (ownedByOtherMain) return false;
    if (lsProc && hasExplicitExpectedUdir) {
      const lsUdir = normPath(pm.chromiumUserDataDir ? pm.chromiumUserDataDir(lsProc.args) : null);
      if (lsUdir && lsUdir !== expectedUdirNorm) return false;
    }
    return true;
  });

  if (appInfos.length === 0) {
    return {
      status: /** @type {const} */ ('unconfirmed'),
      reasonCode: 'ls_not_ready',
      instance: summarizeDesktopInstance(targetInstance),
      transient: true
    };
  }
  if (appInfos.length > 1) {
    return {
      status: /** @type {const} */ ('unconfirmed'),
      reasonCode: 'ambiguous_language_servers',
      instance: summarizeDesktopInstance(targetInstance),
      transient: true
    };
  }

  const lsInfo = appInfos[0];
  const lsProcBefore = lsByPid.get(lsInfo.pid) || null;
  const lsStartBefore = Number(lsProcBefore?.startTime || 0);

  /** @type {number[]} */
  let listenPorts = [];
  try {
    listenPorts = await probeApi.listeningPorts(lsInfo.pid, {
      ...probeCallDeps,
      ipv4LoopbackOnly: Boolean(lsInfo.desktopRpcPort)
    });
  } catch (_) {
    if (lsInfo.desktopRpcPort) {
      return {
        status: /** @type {const} */ ('unconfirmed'),
        reasonCode: 'ls_port_not_ready',
        instance: summarizeDesktopInstance(targetInstance, lsInfo.pid, lsStartBefore),
        transient: true
      };
    }
  }

  const endpoints = probeApi._endpointCandidates(lsInfo, listenPorts);
  if (!Array.isArray(endpoints) || endpoints.length === 0) {
    return {
      status: /** @type {const} */ ('unconfirmed'),
      reasonCode: 'ls_endpoint_not_ready',
      instance: summarizeDesktopInstance(targetInstance, lsInfo.pid, lsStartBefore),
      transient: true
    };
  }

  let sawUnsupported = false;
  for (const endpoint of endpoints) {
    if (signal?.aborted) break;
    try {
      // 1. Query GetAuthStatus
      const authBefore = await probeApi.callLs({
        ...endpoint,
        method: 'GetAuthStatus',
        body: {},
        timeoutMs: rpcTimeoutMs,
        signal
      }, probeCallDeps);

      const authResult = authBefore?.authResult;
      if (!authResult || typeof authResult !== 'object') {
        continue;
      }
      const genBefore = authResult.sessionGeneration !== undefined && authResult.sessionGeneration !== null
        ? String(authResult.sessionGeneration)
        : '';
      const hasValidAuth = authResult.hasValidAuth === true;

      if (!hasValidAuth) {
        // Re-verify target LS and main process did not change mid-query
        const procsAfterAuth = await listProcs();
        if (!sameInstanceAlive(procsAfterAuth, targetInstance.mainPid, targetInstance.mainStartTime, lsInfo.pid, lsStartBefore)) {
          return {
            status: /** @type {const} */ ('unconfirmed'),
            reasonCode: 'process_changed_during_verify',
            transient: true
          };
        }
        return {
          status: /** @type {const} */ ('needs_login'),
          hasValidAuth: false,
          unified: Boolean(authResult.unified),
          sessionGeneration: genBefore,
          reasonCode: extractAuthFailureReason(authResult),
          instance: summarizeDesktopInstance(targetInstance, lsInfo.pid, lsStartBefore, endpoint),
          transient: false
        };
      }

      // 2. Query GetUserStatus sequentially on the exact same endpoint
      const userRes = await probeApi.callLs({
        ...endpoint,
        method: 'GetUserStatus',
        body: { metadata: PROBE_METADATA },
        timeoutMs: rpcTimeoutMs,
        signal
      }, probeCallDeps);
      const actualEmail = normalizeAccountEmail(userRes?.userStatus?.email);
      if (!actualEmail) {
        return {
          status: /** @type {const} */ ('unconfirmed'),
          reasonCode: 'missing_user_email',
          instance: summarizeDesktopInstance(targetInstance, lsInfo.pid, lsStartBefore, endpoint),
          transient: true
        };
      }

      // 3. Re-query GetAuthStatus + process table to verify neither process nor sessionGeneration changed!
      const [authAfter, procsAfter] = await Promise.all([
        probeApi.callLs({
          ...endpoint,
          method: 'GetAuthStatus',
          body: {},
          timeoutMs: rpcTimeoutMs,
          signal
        }, probeCallDeps),
        listProcs()
      ]);

      if (!sameInstanceAlive(procsAfter, targetInstance.mainPid, targetInstance.mainStartTime, lsInfo.pid, lsStartBefore)) {
        return {
          status: /** @type {const} */ ('unconfirmed'),
          reasonCode: 'process_changed_during_verify',
          transient: true
        };
      }
      const afterResult = authAfter?.authResult;
      const genAfter = afterResult?.sessionGeneration !== undefined && afterResult?.sessionGeneration !== null
        ? String(afterResult.sessionGeneration)
        : '';
      if (!afterResult || afterResult.hasValidAuth !== true || genAfter !== genBefore) {
        return {
          status: /** @type {const} */ ('unconfirmed'),
          reasonCode: 'session_generation_changed',
          transient: true
        };
      }

      const instanceSummary = summarizeDesktopInstance(targetInstance, lsInfo.pid, lsStartBefore, endpoint);
      const expectedNorm = normalizeAccountEmail(options.expectedEmail);
      if (!expectedNorm) {
        return {
          status: /** @type {const} */ ('logged_in'),
          hasValidAuth: true,
          email: actualEmail,
          unified: Boolean(afterResult.unified),
          sessionGeneration: genAfter,
          instance: instanceSummary,
          transient: false
        };
      }
      if (actualEmail === expectedNorm) {
        return {
          status: /** @type {const} */ ('verified'),
          hasValidAuth: true,
          email: actualEmail,
          unified: Boolean(afterResult.unified),
          sessionGeneration: genAfter,
          instance: instanceSummary,
          transient: false
        };
      }
      return {
        status: /** @type {const} */ ('wrong_account'),
        hasValidAuth: true,
        email: actualEmail,
        actualEmail,
        expectedEmail: expectedNorm,
        unified: Boolean(afterResult.unified),
        sessionGeneration: genAfter,
        reasonCode: 'account_mismatch',
        instance: instanceSummary,
        transient: false
      };
    } catch (err) {
      if (isUnsupportedMethodError(err)) {
        sawUnsupported = true;
      }
    }
  }

  return {
    status: /** @type {const} */ ('unconfirmed'),
    reasonCode: sawUnsupported ? 'rpc_unsupported' : 'rpc_unavailable',
    instance: summarizeDesktopInstance(targetInstance, lsInfo.pid, lsStartBefore),
    transient: !sawUnsupported
  };
}

/**
 * Verify that both the Classic main process and its `language_server` still exist with unchanged `startTime`.
 *
 * @param {Array<Record<string, any>>} procs
 * @param {number} mainPid
 * @param {number} mainStartTime
 * @param {number} lsPid
 * @param {number} lsStartTime
 * @returns {boolean}
 */
function sameInstanceAlive(procs, mainPid, mainStartTime, lsPid, lsStartTime) {
  const byPid = new Map(procs.map((p) => [p.pid, p]));
  const mainNow = byPid.get(mainPid);
  if (!mainNow) return false;
  if (mainStartTime > 0 && Number(mainNow.startTime || 0) > 0 && Number(mainNow.startTime) !== mainStartTime) {
    return false;
  }
  const lsNow = byPid.get(lsPid);
  if (!lsNow) return false;
  if (lsStartTime > 0 && Number(lsNow.startTime || 0) > 0 && Number(lsNow.startTime) !== lsStartTime) {
    return false;
  }
  return true;
}

/**
 * Build a credential-free summary of a matched Classic desktop instance (for post-switch `taskResume`
 * binding and pre-close instance locking; Note: `csrfToken` is kept strictly inside main-process memory
 * for `taskResume` and MUST NEVER be exposed to Renderer `getState()`).
 *
 * @param {Record<string, any>} inst
 * @param {number} [lsPid]
 * @param {number} [lsStartTime]
 * @param {{ scheme?: string, port?: number, csrfToken?: string, desktopPid?: number }} [endpoint]
 */
function summarizeDesktopInstance(inst, lsPid = 0, lsStartTime = 0, endpoint = undefined) {
  return {
    mainPid: Number(inst.mainPid || 0),
    mainStartTime: Number(inst.mainStartTime || 0),
    mainSignature: String(inst.mainSignature || ''),
    exePath: String(inst.exePath || ''),
    realExePath: String(inst.realExePath || inst.exePath || ''),
    installRoot: String(inst.installRoot || ''),
    userDataDir: inst.userDataDir || null,
    lsPid: Number(lsPid || 0),
    lsStartTime: Number(lsStartTime || 0),
    lsProcs: Array.isArray(inst.lsProcs)
      ? inst.lsProcs.map((l) => ({ pid: Number(l.pid || 0), startTime: Number(l.startTime || 0) }))
      : [],
    ownedSignatures: inst.ownedSignatures instanceof Map ? new Map(inst.ownedSignatures) : new Map(),
    ...(endpoint
      ? {
          rpcScheme: endpoint.scheme || 'http',
          rpcPort: Number(endpoint.port || 0),
          rpcCsrfToken: String(endpoint.csrfToken || ''),
          desktopPid: Number(endpoint.desktopPid || lsPid || 0)
        }
      : {})
  };
}

/**
 * Poll a newly started (or restarted) Classic desktop instance up to `timeoutMs` (default 20s,
 * cancellable via `AbortSignal`) until its own `language_server` confirms `verified`, `needs_login`,
 * `wrong_account`, or `launch_failed`, returning `unconfirmed` if cold start does not settle in time.
 *
 * @param {Parameters<typeof inspectClassicDesktopIdentityOnce>[0] & {
 *   expectedEmail: string,
 *   timeoutMs?: number,
 *   pollIntervalMs?: number,
 *   sleep?: (ms: number) => Promise<void>,
 *   nowMs?: () => number
 * }} options
 */
async function waitForVerifiedDesktopIdentity(options) {
  const timeoutMs = Math.max(50, Number(options.timeoutMs || DEFAULT_COLD_START_TIMEOUT_MS));
  const pollIntervalMs = Math.max(25, Number(options.pollIntervalMs || DEFAULT_POLL_INTERVAL_MS));
  const nowFn = options.nowMs || Date.now;
  const deadline = nowFn() + timeoutMs;

  let consecutiveAuthInvalid = 0;
  let consecutiveWrongAccount = 0;
  let lastOutcome = null;

  while (nowFn() <= deadline) {
    if (options.signal?.aborted) {
      return {
        status: /** @type {const} */ ('unconfirmed'),
        reasonCode: 'aborted',
        ...(lastOutcome?.instance ? { instance: lastOutcome.instance } : {})
      };
    }

    const remaining = Math.max(250, deadline - nowFn());
    const outcome = await inspectClassicDesktopIdentityOnce({
      ...options,
      rpcTimeoutMs: Math.min(Number(options.rpcTimeoutMs || DEFAULT_PER_RPC_TIMEOUT_MS), remaining)
    });
    lastOutcome = outcome;

    if (outcome.status === 'verified' || outcome.status === 'launch_failed') {
      return outcome;
    }

    if (outcome.status === 'needs_login') {
      consecutiveAuthInvalid += 1;
      consecutiveWrongAccount = 0;
      if (consecutiveAuthInvalid >= 2 || nowFn() + pollIntervalMs > deadline) {
        return outcome;
      }
    } else if (outcome.status === 'wrong_account') {
      consecutiveWrongAccount += 1;
      consecutiveAuthInvalid = 0;
      if (consecutiveWrongAccount >= 2 || nowFn() + pollIntervalMs > deadline) {
        return outcome;
      }
    } else {
      consecutiveAuthInvalid = 0;
      consecutiveWrongAccount = 0;
      if (outcome.status === 'unconfirmed' && outcome.transient === false) {
        // Non-transient ambiguity (e.g. multiple Classic instances or unsupported RPC)
        return outcome;
      }
    }

    if (nowFn() + pollIntervalMs > deadline) break;
    await sleepWithSignal(pollIntervalMs, options.signal, options.sleep);
  }

  if (lastOutcome?.status === 'needs_login' || lastOutcome?.status === 'wrong_account' || lastOutcome?.status === 'launch_failed') {
    return lastOutcome;
  }

  return {
    status: /** @type {const} */ ('unconfirmed'),
    reasonCode: lastOutcome?.reasonCode || 'timeout',
    timedOut: true,
    ...(lastOutcome?.instance ? { instance: lastOutcome.instance } : {})
  };
}

/**
 * Factory creating a read-only desktop identity verifier injectable into `createAntigravityManagerService`.
 *
 * @param {Record<string, any>} [defaultDeps]
 */
function createDesktopIdentityVerifier(defaultDeps = {}) {
  return {
    inspectCurrent: (/** @type {Record<string, any>} */ opts = {}) => inspectClassicDesktopIdentityOnce({
      ...defaultDeps,
      ...opts
    }),
    waitForTarget: (/** @type {any} */ opts) => waitForVerifiedDesktopIdentity({
      ...defaultDeps,
      ...opts
    })
  };
}

module.exports = {
  DEFAULT_COLD_START_TIMEOUT_MS,
  DEFAULT_PER_RPC_TIMEOUT_MS,
  DEFAULT_POLL_INTERVAL_MS,
  PROBE_METADATA,
  buildExclusionMaps,
  createDesktopIdentityVerifier,
  extractAuthFailureReason,
  inspectClassicDesktopIdentityOnce,
  isExcludedProcess,
  isUnsupportedMethodError,
  normalizeAccountEmail,
  summarizeDesktopInstance,
  waitForVerifiedDesktopIdentity
};
