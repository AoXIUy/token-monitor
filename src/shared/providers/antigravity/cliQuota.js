// @ts-check
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { abortError } = require('../../probeDeadline');
const { _quotaSummaryWindows } = require('./probe');

/** @typedef {{ env?: NodeJS.ProcessEnv, signal?: AbortSignal, execFile?: typeof execFile, resolveLimitsCliEnv?: (env: NodeJS.ProcessEnv, signal?: AbortSignal) => Promise<NodeJS.ProcessEnv> }} CliDeps */

function parseCliUsage(/** @type {string} */ stdout) {
  const report = JSON.parse(stdout);
  const groups = report?.command?.data?.groups;
  if (report?.status !== 'SUCCESS' || report.num_turns !== 0 || report.conversation_id || !Array.isArray(groups)) return null;
  const windows = _quotaSummaryWindows({
    groups: groups.map(group => ({
      displayName: group?.name,
      buckets: (Array.isArray(group?.buckets) ? group.buckets : []).map((/** @type {any} */ bucket) => ({
        bucketId: bucket?.id,
        window: bucket?.window,
        remainingFraction: bucket?.remaining_fraction,
        resetTime: Date.parse(bucket?.reset_time) > 0 ? bucket.reset_time : null,
        description: bucket?.description,
        disabled: bucket?.disabled
      }))
    }))
  });
  return windows.some(window => window.showMeter) ? { sourceDetail: 'cli', windows } : null;
}

/** @param {NodeJS.ProcessEnv} env */
function findAgy(env) {
  const dirs = (env.PATH || env.Path || '')
    .split(path.delimiter)
    .map(dir => dir.trim().replace(/^"|"$/g, ''))
    .filter(Boolean);
  const home = env.HOME || env.USERPROFILE || env.UserProfile;
  if (process.platform === 'win32') {
    const localAppData = env.LOCALAPPDATA || env.LocalAppData || (home ? path.join(home, 'AppData', 'Local') : '');
    if (localAppData) {
      dirs.push(path.join(localAppData, 'agy', 'bin'), path.join(localAppData, 'Programs', 'agy'));
    }
  }
  if (home) dirs.push(path.join(home, '.local', 'bin'));
  if (process.platform === 'darwin') dirs.push('/opt/homebrew/bin', '/usr/local/bin');
  const name = process.platform === 'win32' ? 'agy.exe' : 'agy';
  return dirs.filter(dir => path.isAbsolute(dir)).map(dir => path.join(dir, name))
    .find(file => fs.existsSync(file));
}

/** @typedef {{ mtimeMs: number, size: number, version?: string, hasLoginStatus?: boolean }} CliBinaryCacheEntry */
/** @type {Map<string, CliBinaryCacheEntry>} */
const cliBinaryCache = new Map();

/** @param {string} command */
function statCliBinary(command) {
  try {
    const stat = fs.statSync(command);
    return { mtimeMs: stat.mtimeMs, size: stat.size };
  } catch (_) {
    return null;
  }
}

/** @param {string} command @returns {CliBinaryCacheEntry | null} */
function getCachedCliMeta(command) {
  const stat = statCliBinary(command);
  if (!stat) return null;
  const cached = cliBinaryCache.get(command);
  if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
    return cached;
  }
  /** @type {CliBinaryCacheEntry} */
  const fresh = { mtimeMs: stat.mtimeMs, size: stat.size };
  cliBinaryCache.set(command, fresh);
  return fresh;
}

/** @param {import('node:child_process').ChildProcess | { pid?: number, kill?: (signal?: NodeJS.Signals | number) => boolean }} child @param {CliDeps} deps */
function killAgyProcessTree(child, deps) {
  if (!deps.execFile && process.platform === 'win32' && child && typeof child.pid === 'number' && child.pid > 0) {
    try {
      execFile('taskkill', ['/F', '/T', '/PID', String(child.pid)], {
        timeout: 3000,
        windowsHide: true
      }, () => {});
    } catch (_) {}
  }
  try { child?.kill?.('SIGKILL'); } catch (_) {}
}

/** @param {unknown} error */
function isCliTimeoutError(error) {
  if (!error || typeof error !== 'object') return false;
  const err = /** @type {{ code?: unknown, killed?: unknown, signal?: unknown }} */ (error);
  return err.code === 'REQUEST_TIMEOUT'
    || err.code === 'ETIMEDOUT'
    || (Boolean(err.killed) && err.signal === 'SIGKILL');
}

/**
 * @param {Error & { code?: string | number | null, killed?: boolean, signal?: NodeJS.Signals | null, cliTimedOut?: boolean, cliLegacyPrintMode?: boolean }} error
 * @param {boolean} [legacyPrintMode]
 */
function annotateCliTimeout(error, legacyPrintMode = false) {
  /** @type {Error & { code?: string | number | null, killed?: boolean, signal?: NodeJS.Signals | null, cliTimedOut?: boolean, cliLegacyPrintMode?: boolean }} */
  const target = Object.isExtensible(error)
    ? error
    : Object.assign(new Error(error.message, { cause: error }), { killed: true, signal: /** @type {NodeJS.Signals} */ ('SIGKILL') });
  if (!target.code) target.code = 'REQUEST_TIMEOUT';
  target.cliTimedOut = true;
  if (legacyPrintMode) target.cliLegacyPrintMode = true;
  return target;
}

const CLI_AUTH_PROMPT_RE = /ANTIGRAVITY_OPEN_URL:|authentication required|please visit (?:the )?(?:following )?url/i;
const CLI_PROMPT_TAIL_CHARS = 256;

/** @param {boolean} [legacyPrintMode] */
function createCliAuthError(legacyPrintMode = false) {
  /** @type {Error & { status?: string, code?: string, cliAuthRequired?: boolean, cliLegacyPrintMode?: boolean }} */
  const error = new Error('Antigravity CLI authentication required');
  error.status = 'unauthorized';
  error.code = 'CLI_AUTH_REQUIRED';
  error.cliAuthRequired = true;
  if (legacyPrintMode) error.cliLegacyPrintMode = true;
  return error;
}

/** @param {string} command @param {string[]} args @param {number} timeout @param {CliDeps} deps */
function runAgy(command, args, timeout, deps) {
  if (deps.signal?.aborted) return Promise.reject(abortError(deps.signal));
  return new Promise((resolve, reject) => {
    let authRequiredDetected = false;
    let stdoutTail = '';
    let stderrTail = '';
    const child = (deps.execFile || execFile)(command, args, {
      cwd: os.tmpdir(),
      // Setting ANTIGRAVITY_VSCODE_HOST=1 makes `agy` emit `ANTIGRAVITY_OPEN_URL:` instead of
      // launching the system browser via rundll32/open/xdg-open if silent auth fails.
      env: { ...deps.env, AGY_CLI_DISABLE_AUTO_UPDATE: 'true', ANTIGRAVITY_VSCODE_HOST: '1' },
      encoding: 'utf8',
      timeout,
      killSignal: 'SIGKILL',
      maxBuffer: 256 * 1024,
      windowsHide: true
    }, (error, stdout, stderr) => {
      deps.signal?.removeEventListener('abort', onAbort);
      if (deps.signal?.aborted) {
        reject(abortError(deps.signal));
      } else if (authRequiredDetected || CLI_AUTH_PROMPT_RE.test(`${stdout || ''}\n${stderr || ''}`)) {
        reject(createCliAuthError());
      } else if (error) {
        reject(isCliTimeoutError(error) ? annotateCliTimeout(error) : error);
      } else {
        resolve(args[0] === 'help' ? stdout + (stderr || '') : stdout);
      }
    });
    const inspectChunk = (/** @type {'stdout' | 'stderr'} */ stream, /** @type {Buffer | string} */ chunk) => {
      if (authRequiredDetected) return;
      const text = String(chunk || '');
      const combined = (stream === 'stdout' ? stdoutTail : stderrTail) + text;
      if (CLI_AUTH_PROMPT_RE.test(combined)) {
        authRequiredDetected = true;
        killAgyProcessTree(child, deps);
        return;
      }
      const nextTail = combined.length > CLI_PROMPT_TAIL_CHARS
        ? combined.slice(-CLI_PROMPT_TAIL_CHARS)
        : combined;
      if (stream === 'stdout') stdoutTail = nextTail;
      else stderrTail = nextTail;
    };
    if (typeof child?.stdout?.on === 'function') child.stdout.on('data', (chunk) => inspectChunk('stdout', chunk));
    if (typeof child?.stderr?.on === 'function') child.stderr.on('data', (chunk) => inspectChunk('stderr', chunk));
    const onAbort = () => killAgyProcessTree(child, deps);
    deps.signal?.addEventListener('abort', onAbort, { once: true });
    if (deps.signal?.aborted) onAbort();
    child.stdin?.end();
  });
}

/** @param {CliDeps} [deps] */
async function readAntigravityCliQuota(deps = {}) {
  const env = deps.env || process.env;
  const command = findAgy(env);
  if (!command) return null;
  const childEnv = deps.resolveLimitsCliEnv ? await deps.resolveLimitsCliEnv(env, deps.signal) : env;
  const cliDeps = { ...deps, env: childEnv };
  const cacheEntry = !deps.execFile ? getCachedCliMeta(command) : null;
  let version = cacheEntry?.version || '';
  if (!version) {
    version = await runAgy(command, ['--version'], 3000, cliDeps);
    if (cacheEntry && /^\d+\.\d+\.\d+$/.test(version.trim())) {
      cacheEntry.version = version;
    }
  }
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version.trim());
  if (!match) return null;
  const [major, minor, patch] = match.slice(1).map(Number);
  // Older versions can interpret /usage as a model prompt.
  if (major < 1 || (major === 1 && (minor < 1 || (minor === 1 && patch < 11)))) return null;
  const legacyPrintMode = !(major > 1 || minor > 5 || (minor === 5 && patch >= 22));
  // On Windows, Go's os.MkdirAll(filepath.Dir("\\\\.\\nul")) fails on os.devNull;
  // bare "NUL" resolves to the Windows null device without creating directories.
  const nullLogFile = process.platform === 'win32' ? 'NUL' : os.devNull;
  const usageArgs = legacyPrintMode
    ? ['-p', '/usage', '--output-format', 'json', '--log-file', nullLogFile]
    : ['usage', '--json'];
  // The usage report has no identity. Ask the same CLI once alongside it.
  // An older or signed-out CLI can still supply device-scoped quota.
  const cancel = new AbortController();
  const signal = deps.signal ? AbortSignal.any([deps.signal, cancel.signal]) : cancel.signal;
  let stdout;
  let accountEmail;
  try {
    [stdout, accountEmail] = await Promise.all([
      runAgy(command, usageArgs, 20_000, cliDeps),
      readLoginEmail(command, { ...cliDeps, signal }).catch(() => null)
    ]).finally(() => cancel.abort());
  } catch (error) {
    if (!deps.signal?.aborted && /** @type {{ cliAuthRequired?: boolean }} */ (error)?.cliAuthRequired) {
      if (legacyPrintMode) {
        /** @type {{ cliLegacyPrintMode?: boolean }} */ (error).cliLegacyPrintMode = true;
      }
      throw error;
    }
    if (!deps.signal?.aborted && isCliTimeoutError(error)) {
      throw annotateCliTimeout(/** @type {Error} */ (error), legacyPrintMode);
    }
    throw error;
  }
  deps.signal?.throwIfAborted();
  const reading = parseCliUsage(stdout);
  if (!reading) throw new Error('Antigravity CLI returned no usable quota');
  return accountEmail ? { ...reading, accountEmail } : reading;
}

/** @param {CliDeps} [deps] */
async function readAntigravityCliEmail(deps = {}) {
  const env = deps.env || process.env;
  const command = findAgy(env);
  if (!command) return null;
  const cliDeps = { ...deps, env: deps.resolveLimitsCliEnv ? await deps.resolveLimitsCliEnv(env, deps.signal) : env };
  return readLoginEmail(command, cliDeps);
}

/** @param {string} command @param {CliDeps} cliDeps */
async function readLoginEmail(command, cliDeps) {
  // Never start interactive login on builds without the status flag.
  const cacheEntry = !cliDeps.execFile ? getCachedCliMeta(command) : null;
  let hasLoginStatus = cacheEntry?.hasLoginStatus;
  if (typeof hasLoginStatus !== 'boolean') {
    const help = await runAgy(command, ['help', 'login'], 3000, cliDeps);
    hasLoginStatus = /^\s*--status\b/m.test(help);
    if (cacheEntry) cacheEntry.hasLoginStatus = hasLoginStatus;
  }
  if (!hasLoginStatus) return null;
  const status = await runAgy(command, ['login', '--status'], 12000, cliDeps);
  const match = /^Signed in as ([^@\s]+@[^@\s]+) \(Google OAuth\)\.?$/i.exec(status.trim());
  return match && match[1].length <= 254 ? match[1].toLowerCase() : null;
}

module.exports = { findAgy, readAntigravityCliQuota, readAntigravityCliEmail };
