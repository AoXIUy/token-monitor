// @ts-check
'use strict';

const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const fileCredentials = require('./fileCredentials');
const keyring = require('./keyring');
const processManager = require('./processManager');
const { classify403Response } = require('./quota');

const DEFAULT_AGY_WARMUP_PROMPT = 'Reply OK only. Do not use any tools.';
const DEFAULT_AGY_WARMUP_TIMEOUT_MS = 45_000;
const MAX_OUTPUT_BUFFER_BYTES = 256 * 1024;
const AGY_WARMUP_MINIMAL_SETTINGS = Object.freeze({
  notifications: false,
  showTips: false,
  showFeedbackSurvey: false,
  useG1Credits: false,
  toolPermission: 'strict'
});

const AUTH_PROMPT_RE = /ANTIGRAVITY_OPEN_URL:|authentication required|please visit (?:the )?(?:following )?url/i;
const INVALID_GRANT_RE = /invalid_grant|token has been expired or revoked/i;
const RETIRED_OR_UNAVAILABLE_MODEL_RE = /no longer available|is not available|isn'?t available|is retired|please switch to|unknown model|model not found|unsupported model|invalid model|unavailable for tier|not eligible for.*model/i;
const QUOTA_EXHAUSTED_RE = /resource_exhausted|quota reached|quota exceeded|quota exhausted|rate[ _-]?limit|too many requests|\b429\b/i;
const ANSI_CSI_RE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*[a-zA-Z]`, 'g');

const STRIPPED_EXACT_ENV_KEYS = new Set([
  'GEMINI_API_KEY',
  'GOOGLE_API_KEY',
  'GOOGLE_GEMINI_BASE_URL',
  'AGY_ADC_AUTH',
  'GOOGLE_GENAI_USE_VERTEXAI',
  'GOOGLE_CLOUD_PROJECT',
  'GOOGLE_CLOUD_QUOTA_PROJECT',
  'GOOGLE_CLOUD_LOCATION',
  'GNOME_KEYRING_CONTROL'
]);

/**
 * Build CLI arguments for an official headless `agy -p` turn.
 *
 * @param {{
 *   modelName: string,
 *   prompt?: string,
 *   timeoutMs?: number,
 *   includeDisableSlashCommands?: boolean
 * }} params
 * @returns {string[]}
 */
function buildAgyPrintArgs({
  modelName,
  prompt = DEFAULT_AGY_WARMUP_PROMPT,
  timeoutMs = DEFAULT_AGY_WARMUP_TIMEOUT_MS,
  includeDisableSlashCommands = true
}) {
  const timeoutSec = Math.max(5, Math.min(300, Math.round((Number(timeoutMs) || DEFAULT_AGY_WARMUP_TIMEOUT_MS) / 1000)));
  const args = [
    '-p',
    String(prompt || DEFAULT_AGY_WARMUP_PROMPT),
    '--model',
    String(modelName || '').trim(),
    '--output-format',
    'json'
  ];
  if (includeDisableSlashCommands) {
    args.push('--disable-slash-commands');
  }
  args.push('--print-timeout', `${timeoutSec}s`);
  return args;
}

/**
 * Build an isolated environment for spawning `agy` against a staged temporary profile.
 *
 * @param {{
 *   baseEnv?: NodeJS.ProcessEnv,
 *   platform?: NodeJS.Platform,
 *   tmpHome: string
 * }} params
 * @returns {NodeJS.ProcessEnv}
 */
function buildAgyWarmupEnv({ baseEnv = process.env, platform = process.platform, tmpHome }) {
  const clean = processManager.cleanSpawnEnv(baseEnv, platform);
  const pathApi = platform === 'win32' ? path.win32 : path.posix;
  const geminiDir = pathApi.join(tmpHome, '.gemini');

  /** @type {Record<string, string>} */
  const overrides = {
    HOME: tmpHome,
    GEMINI_HOME: geminiDir,
    GEMINI_CLI_HOME: geminiDir,
    // Prevent `agy` from spawning a detached `--bg-updater` child on Windows/macOS/Linux;
    // on Windows a detached updater inherits stdout/stderr pipe handles and locks updater/update.lock,
    // stalling `child.on('close')` and temp profile cleanup.
    AGY_CLI_DISABLE_AUTO_UPDATE: 'true',
    // Prevent `agy` from invoking the host OS browser (rundll32/open/xdg-open) when silent auth fails;
    // it prints `ANTIGRAVITY_OPEN_URL:` instead so `runAgyPrintCommand` terminates it immediately.
    ANTIGRAVITY_VSCODE_HOST: '1'
  };

  if (platform === 'win32') {
    overrides.USERPROFILE = tmpHome;
  } else if (platform === 'linux') {
    overrides.DBUS_SESSION_BUS_ADDRESS = `unix:path=${pathApi.join(tmpHome, 'no-dbus')}`;
    overrides.XDG_RUNTIME_DIR = pathApi.join(tmpHome, 'xdg');
    overrides.XDG_CONFIG_HOME = pathApi.join(tmpHome, '.config');
    overrides.XDG_DATA_HOME = pathApi.join(tmpHome, '.local', 'share');
    overrides.XDG_CACHE_HOME = pathApi.join(tmpHome, '.cache');
  } else if (platform === 'darwin') {
    overrides.XDG_CONFIG_HOME = pathApi.join(tmpHome, '.config');
    overrides.XDG_DATA_HOME = pathApi.join(tmpHome, '.local', 'share');
    overrides.XDG_CACHE_HOME = pathApi.join(tmpHome, '.cache');
  }

  const overrideUpperKeys = new Set(Object.keys(overrides));
  for (const key of Object.keys(clean)) {
    const upper = key.toUpperCase();
    if (/^ANTIGRAVITY_/i.test(key) || STRIPPED_EXACT_ENV_KEYS.has(upper) || overrideUpperKeys.has(upper)) {
      delete clean[key];
    }
  }

  Object.assign(clean, overrides);
  return clean;
}

/**
 * @param {unknown} obj
 * @returns {obj is Record<string, any>}
 */
function isAgyPrintEnvelope(obj) {
  return Boolean(
    obj
    && typeof obj === 'object'
    && !Array.isArray(obj)
    && ('status' in obj || 'conversation_id' in obj || 'error' in obj)
  );
}

/**
 * Parse JSON envelope emitted by `agy -p --output-format json`.
 *
 * @param {string} stdout
 * @returns {Record<string, any> | null}
 */
function parseAgyPrintJsonOutput(stdout) {
  const trimmed = String(stdout || '').replace(ANSI_CSI_RE, '').trim();
  if (!trimmed) return null;
  try {
    const direct = JSON.parse(trimmed);
    if (direct && typeof direct === 'object' && !Array.isArray(direct)) {
      return direct;
    }
  } catch (_) {}

  const lines = trimmed.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i].trim();
    if (!line.startsWith('{')) continue;
    try {
      const candidate = JSON.parse(line);
      if (isAgyPrintEnvelope(candidate)) {
        return candidate;
      }
    } catch (_) {
      try {
        const multiCandidate = JSON.parse(lines.slice(i).join('\n').trim());
        if (isAgyPrintEnvelope(multiCandidate)) {
          return multiCandidate;
        }
      } catch (_) {}
    }
  }
  return null;
}

/**
 * Extract CLI-reported available model IDs when `agy` rejects an invalid/unavailable model name.
 *
 * @param {string} text
 * @returns {string[]}
 */
function extractAvailableModelsFromOutput(text) {
  const normalized = String(text || '').replace(ANSI_CSI_RE, '');
  const idx = normalized.search(/available models:/i);
  if (idx < 0) return [];
  const tail = normalized.slice(idx + 'available models:'.length);
  const lines = tail.split(/\r?\n/);
  /** @type {string[]} */
  const collected = [];
  const firstLine = (lines[0] || '').trim();
  if (firstLine) {
    collected.push(firstLine);
  } else {
    for (let i = 1; i < lines.length && i <= 40; i += 1) {
      const line = lines[i].trim();
      if (!line) {
        if (collected.length > 0) break;
        continue;
      }
      if (/^[a-z][a-z0-9 _-]+:/i.test(line)) break;
      collected.push(line);
    }
  }
  const seen = new Set();
  /** @type {string[]} */
  const out = [];
  for (const chunk of collected) {
    for (const rawToken of chunk.split(/[,\s]+/)) {
      const token = rawToken.trim().replace(/^[-*•('"[]+|[)'".,;\]]+$/g, '').toLowerCase();
      if (!token || !token.includes('-') || !/^[a-z0-9][a-z0-9._-]{3,}$/.test(token)) continue;
      if (!seen.has(token)) {
        seen.add(token);
        out.push(token);
      }
    }
  }
  return out;
}

/**
 * Classify `agy -p` output and exit status into normalized warmup outcome.
 *
 * @param {{
 *   exitCode: number | null,
 *   parsed: Record<string, any> | null,
 *   stdout: string,
 *   stderr: string,
 *   modelName: string,
 *   authPromptDetected?: boolean,
 *   timedOut?: boolean
 * }} result
 * @returns {{
 *   ok: boolean,
 *   status?: number,
 *   model?: string,
 *   conversationId?: string,
 *   usage?: Record<string, any> | null,
 *   partialTimeout?: boolean,
 *   unsupportedFlag?: string,
 *   authRequired?: boolean,
 *   invalidGrant?: boolean,
 *   isRetired?: boolean,
 *   availableModels?: string[],
 *   quotaExhausted?: boolean,
 *   timedOut?: boolean,
 *   classification?: any,
 *   error?: string
 * }}
 */
function classifyAgyWarmupResult({
  exitCode,
  parsed,
  stdout,
  stderr,
  modelName,
  authPromptDetected = false,
  timedOut = false
}) {
  const parsedError = parsed && typeof parsed.error === 'string' ? parsed.error.trim() : '';
  const stderrText = String(stderr || '').trim();
  const stdoutText = String(stdout || '').trim();
  const combined = [parsedError, stderrText, stdoutText].filter(Boolean).join('\n');
  const primaryMsg = (parsedError || stderrText || stdoutText || '').slice(0, 512);
  const lower = combined.toLowerCase();
  const cls403 = classify403Response(403, combined);

  const parsedStatus = String(parsed?.status || '').trim().toUpperCase();
  if (exitCode === 0 && parsedStatus === 'SUCCESS') {
    return {
      ok: true,
      status: 200,
      model: modelName,
      conversationId: String(parsed?.conversation_id || ''),
      usage: parsed?.usage && typeof parsed.usage === 'object' ? parsed.usage : null
    };
  }

  if (parsed?.finished_reason === 'print_timeout' && Number(parsed?.usage?.total_tokens || 0) > 0) {
    return {
      ok: true,
      status: 200,
      partialTimeout: true,
      model: modelName,
      conversationId: String(parsed?.conversation_id || ''),
      usage: parsed.usage
    };
  }

  const hasErrorSignal = Boolean(
    authPromptDetected
    || timedOut
    || AUTH_PROMPT_RE.test(combined)
    || INVALID_GRANT_RE.test(combined)
    || RETIRED_OR_UNAVAILABLE_MODEL_RE.test(combined)
    || QUOTA_EXHAUSTED_RE.test(combined)
    || cls403.kind === 'validationRequired'
    || cls403.kind === 'banned'
  );
  if (exitCode === 0 && !parsed && !hasErrorSignal) {
    return {
      ok: true,
      status: 200,
      model: modelName,
      conversationId: '',
      usage: null
    };
  }

  if (
    (lower.includes('flag provided but not defined') || lower.includes('unknown flag'))
    && lower.includes('disable-slash-commands')
  ) {
    return {
      ok: false,
      unsupportedFlag: 'disable-slash-commands',
      error: primaryMsg || 'Unsupported flag --disable-slash-commands'
    };
  }

  if (authPromptDetected || AUTH_PROMPT_RE.test(combined)) {
    return {
      ok: false,
      authRequired: true,
      error: 'AGY CLI authentication required'
    };
  }

  if (INVALID_GRANT_RE.test(combined)) {
    return {
      ok: false,
      invalidGrant: true,
      error: primaryMsg || 'invalid_grant'
    };
  }

  if (cls403.kind === 'validationRequired' || cls403.kind === 'banned') {
    return {
      ok: false,
      status: 403,
      classification: cls403,
      error: cls403.message || primaryMsg || 'HTTP 403'
    };
  }

  if (RETIRED_OR_UNAVAILABLE_MODEL_RE.test(combined)) {
    const availableModels = extractAvailableModelsFromOutput(combined);
    return {
      ok: false,
      isRetired: true,
      ...(availableModels.length > 0 ? { availableModels } : {}),
      classification: {
        kind: 'modelForbidden',
        modelScope: String(modelName || '').trim().toLowerCase()
      },
      error: primaryMsg || `Model ${modelName} is unavailable`
    };
  }

  if (QUOTA_EXHAUSTED_RE.test(combined)) {
    return {
      ok: false,
      status: 429,
      quotaExhausted: true,
      error: primaryMsg || 'HTTP 429 quota exhausted'
    };
  }

  if (timedOut || parsed?.finished_reason === 'print_timeout') {
    return {
      ok: false,
      timedOut: true,
      error: primaryMsg || 'AGY CLI request timed out'
    };
  }

  return {
    ok: false,
    error: primaryMsg || `AGY CLI exited with code ${exitCode ?? 'unknown'}`
  };
}

/**
 * Append chunk to bounded UTF-8 buffer without exceeding MAX_OUTPUT_BUFFER_BYTES.
 *
 * @param {string} current
 * @param {Buffer | string} chunk
 * @returns {string}
 */
function appendBoundedOutput(current, chunk) {
  if (current.length >= MAX_OUTPUT_BUFFER_BYTES) return current;
  const text = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk || '');
  const remaining = MAX_OUTPUT_BUFFER_BYTES - current.length;
  return text.length <= remaining ? current + text : current + text.slice(0, remaining);
}

/**
 * Build Windows cmd shim invocation safely when executing `.cmd`/`.bat` scripts.
 *
 * @param {string} command
 * @param {string[]} args
 * @param {NodeJS.Platform} platform
 * @param {NodeJS.ProcessEnv} env
 * @returns {{ command: string, args: string[], windowsVerbatimArguments?: boolean }}
 */
function resolveCommandInvocation(command, args, platform, env) {
  if (platform !== 'win32' || !/\.(cmd|bat)$/i.test(command)) {
    return { command, args };
  }
  const commandShell = env.ComSpec || env.COMSPEC || 'cmd.exe';
  const quotedCommand = `"${String(command).replace(/"/g, '""')}"`;
  const quotedArgs = args.map((arg) => (
    arg && !/[\s"&|<>^()%!;,=]/u.test(arg)
      ? arg
      : `"${String(arg).replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/g, '$1$1')}"`
  ));
  return {
    command: commandShell,
    args: ['/d', '/s', '/c', `"${[quotedCommand, ...quotedArgs].join(' ')}"`],
    windowsVerbatimArguments: true
  };
}

const WIN32_RETRYABLE_RM_CODES = new Set(['EBUSY', 'EPERM', 'EACCES', 'ENOTEMPTY']);
const WIN32_RM_RETRY_DELAYS_MS = [30, 60, 120, 220, 350];

/**
 * Remove a temporary credential directory reliably on Windows even when Defender or
 * a just-exited `agy` process holds a short-lived file handle.
 *
 * @param {typeof fs} fsApi
 * @param {string} dirPath
 * @param {NodeJS.Platform} platform
 */
async function removeTempDirWithRetry(fsApi, dirPath, platform) {
  const useWin32Retry = platform === 'win32' || process.platform === 'win32';
  const delays = useWin32Retry ? WIN32_RM_RETRY_DELAYS_MS : [];
  for (let attempt = 0; ; attempt += 1) {
    try {
      await fsApi.promises.rm(dirPath, {
        recursive: true,
        force: true,
        maxRetries: useWin32Retry ? 5 : 0,
        retryDelay: 50
      });
      return;
    } catch (error) {
      const code = String(/** @type {any} */ (error)?.code || '');
      if (code === 'ENOENT') return;
      if (!useWin32Retry || !WIN32_RETRYABLE_RM_CODES.has(code) || attempt >= delays.length) {
        throw error;
      }
      await new Promise((resolve) => {
        setTimeout(resolve, delays[attempt]);
      });
    }
  }
}

/**
 * Terminate a child process with SIGTERM followed by SIGKILL (and Win32 process-tree taskkill) escalation.
 *
 * @param {any} child
 * @param {number} [graceMs]
 * @param {{ platform?: NodeJS.Platform, killTree?: boolean }} [opts]
 * @returns {ReturnType<typeof setTimeout> | null}
 */
function terminateChildProcess(child, graceMs = 1000, opts = {}) {
  if (!child) return null;
  const killWin32Tree = () => {
    if (opts.killTree && opts.platform === 'win32' && Number.isInteger(child.pid) && child.pid > 0) {
      try {
        execFile('taskkill', ['/F', '/T', '/PID', String(child.pid)], {
          windowsHide: true,
          timeout: 4000
        }, () => {});
      } catch (_) {}
    }
  };
  // On Windows, terminate the entire process tree immediately so child
  // language_server processes are never orphaned if agy.exe ignores SIGTERM.
  killWin32Tree();
  try { child.kill('SIGTERM'); } catch (_) {
    try { child.kill(); } catch (_) {}
  }
  const forceTimer = setTimeout(() => {
    killWin32Tree();
    try { child.kill('SIGKILL'); } catch (_) {}
  }, graceMs);
  forceTimer.unref?.();
  return forceTimer;
}

/**
 * Spawn the unmodified official `agy` CLI in headless print mode.
 *
 * @param {{
 *   agyExePath: string,
 *   args: string[],
 *   cwd?: string,
 *   env?: NodeJS.ProcessEnv,
 *   timeoutMs?: number,
 *   hardTimeoutMs?: number,
 *   exitCloseGraceMs?: number,
 *   signal?: AbortSignal,
 *   spawnFn?: typeof spawn,
 *   platform?: NodeJS.Platform
 * }} params
 * @returns {Promise<{ exitCode: number | null, stdout: string, stderr: string, authPromptDetected: boolean, timedOut: boolean }>}
 */
function runAgyPrintCommand({
  agyExePath,
  args,
  cwd,
  env,
  timeoutMs = DEFAULT_AGY_WARMUP_TIMEOUT_MS,
  hardTimeoutMs: explicitHardTimeoutMs,
  exitCloseGraceMs = 1500,
  signal,
  spawnFn,
  platform = process.platform
}) {
  if (signal?.aborted) {
    const err = new Error('Aborted');
    err.name = 'AbortError';
    return Promise.reject(err);
  }

  const spawner = spawnFn || spawn;
  const effectiveEnv = env || process.env;
  const invocation = resolveCommandInvocation(agyExePath, args, platform, effectiveEnv);
  const effectiveExitCloseGraceMs = Math.max(50, Number(exitCloseGraceMs) || 1500);

  return new Promise((resolve, reject) => {
    let settled = false;
    let stdout = '';
    let stderr = '';
    let authPromptDetected = false;
    let timedOut = false;
    /** @type {number | null} */
    let exitedCode = null;
    /** @type {ReturnType<typeof setTimeout> | null} */
    let deadlineTimer = null;
    /** @type {ReturnType<typeof setTimeout> | null} */
    let killEscalationTimer = null;
    /** @type {ReturnType<typeof setTimeout> | null} */
    let exitCloseGraceTimer = null;
    /** @type {ReturnType<typeof setTimeout> | null} */
    let forceSettleTimer = null;

    const clearKillTimer = () => {
      if (killEscalationTimer) {
        clearTimeout(killEscalationTimer);
        killEscalationTimer = null;
      }
    };

    const cleanup = ({ clearKill = true } = {}) => {
      if (deadlineTimer) {
        clearTimeout(deadlineTimer);
        deadlineTimer = null;
      }
      if (exitCloseGraceTimer) {
        clearTimeout(exitCloseGraceTimer);
        exitCloseGraceTimer = null;
      }
      if (forceSettleTimer) {
        clearTimeout(forceSettleTimer);
        forceSettleTimer = null;
      }
      if (clearKill) {
        clearKillTimer();
      }
      signal?.removeEventListener('abort', onAbort);
    };

    /**
     * @param {unknown} err
     * @param {{ clearKill?: boolean }} [opts]
     */
    const finishError = (err, { clearKill = true } = {}) => {
      if (settled) return;
      settled = true;
      cleanup({ clearKill });
      reject(err);
    };

    /** @param {number | null} exitCode */
    const finishResult = (exitCode) => {
      if (settled) return;
      settled = true;
      cleanup({ clearKill: true });
      resolve({ exitCode, stdout, stderr, authPromptDetected, timedOut });
    };

    /** @type {import('node:child_process').SpawnOptions} */
    const spawnOpts = {
      cwd,
      env: effectiveEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      ...(invocation.windowsVerbatimArguments ? { windowsVerbatimArguments: true } : {})
    };

    /** @type {any} */
    let child;
    try {
      child = spawner(invocation.command, invocation.args, spawnOpts);
    } catch (error) {
      finishError(error);
      return;
    }

    const destroyStreams = () => {
      try { child.stdout?.destroy?.(); } catch (_) {}
      try { child.stderr?.destroy?.(); } catch (_) {}
    };

    /** @param {number} delayMs */
    const scheduleForceSettle = (delayMs) => {
      if (settled || forceSettleTimer) return;
      forceSettleTimer = setTimeout(() => {
        forceSettleTimer = null;
        destroyStreams();
        finishResult(exitedCode);
      }, delayMs);
      forceSettleTimer.unref?.();
    };

    const killOpts = { platform, killTree: !spawnFn && platform === 'win32' };
    const onAbort = () => {
      killEscalationTimer = terminateChildProcess(child, 500, killOpts);
      destroyStreams();
      child.once?.('exit', clearKillTimer);
      child.once?.('close', clearKillTimer);
      child.once?.('error', clearKillTimer);
      const err = new Error('Aborted');
      err.name = 'AbortError';
      finishError(err, { clearKill: false });
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    const hardTimeoutMs = Number.isFinite(Number(explicitHardTimeoutMs)) && Number(explicitHardTimeoutMs) > 0
      ? Math.max(50, Number(explicitHardTimeoutMs))
      : Math.max(5_000, (Number(timeoutMs) || DEFAULT_AGY_WARMUP_TIMEOUT_MS) + 10_000);
    deadlineTimer = setTimeout(() => {
      timedOut = true;
      killEscalationTimer = terminateChildProcess(child, 1000, killOpts);
      // Guard against orphaned grandchildren on Windows holding inherited stdout/stderr handles
      // after `agy.exe` has already exited (which prevents `'close'` from ever firing).
      scheduleForceSettle(Math.max(1500, effectiveExitCloseGraceMs));
    }, hardTimeoutMs);
    deadlineTimer.unref?.();

    child.stdout?.on('data', (/** @type {Buffer | string} */ chunk) => {
      stdout = appendBoundedOutput(stdout, chunk);
      if (!authPromptDetected && AUTH_PROMPT_RE.test(stdout)) {
        authPromptDetected = true;
        if (!killEscalationTimer) {
          killEscalationTimer = terminateChildProcess(child, 500, killOpts);
        }
        scheduleForceSettle(Math.max(1000, effectiveExitCloseGraceMs));
      }
    });
    child.stderr?.on('data', (/** @type {Buffer | string} */ chunk) => {
      stderr = appendBoundedOutput(stderr, chunk);
      if (!authPromptDetected && AUTH_PROMPT_RE.test(stderr)) {
        authPromptDetected = true;
        if (!killEscalationTimer) {
          killEscalationTimer = terminateChildProcess(child, 500, killOpts);
        }
        scheduleForceSettle(Math.max(1000, effectiveExitCloseGraceMs));
      }
    });
    child.on('error', (/** @type {unknown} */ err) => {
      finishError(err);
    });
    child.on('exit', (/** @type {number | null} */ code) => {
      exitedCode = typeof code === 'number' ? code : null;
      if (settled || exitCloseGraceTimer) return;
      // Allow pipes to drain normally; if a detached grandchild inherited stdout/stderr handles
      // (e.g. a Windows helper process), close the pipes and settle instead of hanging forever.
      exitCloseGraceTimer = setTimeout(() => {
        exitCloseGraceTimer = null;
        destroyStreams();
        finishResult(exitedCode);
      }, effectiveExitCloseGraceMs);
      exitCloseGraceTimer.unref?.();
    });
    child.on('close', (/** @type {number | null} */ code) => {
      finishResult(typeof code === 'number' ? code : exitedCode);
    });
  });
}

/**
 * Decode parsed refresh token from a raw keyring secret (Buffer on Win32 or string on POSIX).
 *
 * @param {Buffer | string | null | undefined} raw
 * @param {typeof keyring} kr
 * @returns {string}
 */
function extractRefreshTokenFromRawSecret(raw, kr) {
  if (!raw) return '';
  if (Buffer.isBuffer(raw)) {
    const utf8 = kr.parseKeyringPayload(raw.toString('utf8').replace(/\0+$/g, ''));
    if (utf8?.refreshToken) return utf8.refreshToken;
    if (raw.length % 2 === 0) {
      const utf16 = kr.parseKeyringPayload(raw.toString('utf16le').replace(/\0+$/g, ''));
      if (utf16?.refreshToken) return utf16.refreshToken;
    }
    return '';
  }
  return kr.parseKeyringPayload(String(raw))?.refreshToken || '';
}

/**
 * Manage isolated temporary profile directories and (on macOS/Windows) lossless OS keyring
 * staging/restoration so `agy` runs under each target account without polluting user config.
 *
 * @param {{
 *   platform?: NodeJS.Platform,
 *   tmpDir?: string,
 *   baseEnv?: NodeJS.ProcessEnv,
 *   fs?: typeof fs,
 *   keyring?: typeof keyring,
 *   fileCredentials?: typeof fileCredentials
 *   [key: string]: any
 * }} [deps]
 */
function createAgyCredentialSession(deps = {}) {
  const platform = deps.platform || process.platform;
  const usesSystemKeyring = platform === 'win32' || platform === 'darwin';
  const fsApi = deps.fs || fs;
  const kr = deps.keyring || keyring;
  const fc = deps.fileCredentials || fileCredentials;
  const baseTmpDir = deps.tmpDir || os.tmpdir();

  let originalCaptured = false;
  /** @type {Buffer | string | null} */
  let rawOriginal = null;
  let originalRefreshToken = '';
  let currentKeyringRefreshToken = '';
  let keyringMatchedOriginal = true;
  let keyringModified = false;
  /** @type {Set<string>} */
  const activeTempDirs = new Set();

  async function snapshotOriginal() {
    if (!usesSystemKeyring) return null;
    if (originalCaptured) {
      return { rawOriginal, originalRefreshToken };
    }
    if (typeof kr.readRawSystemKeyringAsync === 'function') {
      rawOriginal = await kr.readRawSystemKeyringAsync(deps);
    } else if (typeof kr.readRawSystemKeyring === 'function') {
      rawOriginal = kr.readRawSystemKeyring(deps);
    } else {
      rawOriginal = null;
    }

    originalRefreshToken = extractRefreshTokenFromRawSecret(rawOriginal, kr);
    if (!originalRefreshToken && !rawOriginal && typeof kr.readFromSystemKeyringAsync === 'function') {
      const parsed = await kr.readFromSystemKeyringAsync(deps).catch(() => null);
      if (parsed?.refreshToken) originalRefreshToken = parsed.refreshToken;
    }
    originalCaptured = true;
    currentKeyringRefreshToken = originalRefreshToken;
    keyringMatchedOriginal = true;
    return { rawOriginal, originalRefreshToken };
  }

  function getOriginalRefreshToken() {
    return originalRefreshToken;
  }

  /**
   * Stage isolated HOME/.gemini credentials and settings for one account.
   *
   * @param {{
   *   accessToken: string,
   *   refreshToken: string,
   *   expiryTimestamp: number,
   *   email?: string,
   *   idToken?: string | null
   * }} tokenData
   */
  async function stageAccount(tokenData) {
    const credPayload = {
      accessToken: String(tokenData.accessToken || ''),
      refreshToken: String(tokenData.refreshToken || ''),
      expiryTimestamp: Number(tokenData.expiryTimestamp || 0),
      email: String(tokenData.email || ''),
      idToken: tokenData.idToken || ''
    };

    const tmpHome = await fsApi.promises.mkdtemp(path.join(baseTmpDir, 'tm-agy-warmup-'));
    activeTempDirs.add(tmpHome);
    if (platform !== 'win32') {
      try { await fsApi.promises.chmod(tmpHome, 0o700); } catch (_) {}
    }

    const cleanupTemp = async () => {
      try {
        await removeTempDirWithRetry(fsApi, tmpHome, platform);
        activeTempDirs.delete(tmpHome);
      } catch (_) {}
    };

    try {
      const geminiDir = path.join(tmpHome, '.gemini');
      const cliDir = path.join(geminiDir, 'antigravity-cli');
      const hubAppDir = path.join(geminiDir, 'antigravity');
      const workDir = path.join(tmpHome, 'work');
      await Promise.all([
        fsApi.promises.mkdir(cliDir, { recursive: true }),
        fsApi.promises.mkdir(hubAppDir, { recursive: true }),
        fsApi.promises.mkdir(workDir, { recursive: true }),
        ...(platform === 'linux'
          ? [fsApi.promises.mkdir(path.join(tmpHome, 'xdg'), { recursive: true, mode: 0o700 })]
          : [])
      ]);

      const fileOpts = { ...deps, geminiDir, syncAgyCli: true };
      if (typeof fc.writeFileCredentialsAsync === 'function') {
        await fc.writeFileCredentialsAsync(credPayload, fileOpts);
      } else {
        fc.writeFileCredentials(credPayload, fileOpts);
      }

      const settingsPath = path.join(cliDir, 'settings.json');
      await fsApi.promises.writeFile(
        settingsPath,
        `${JSON.stringify(AGY_WARMUP_MINIMAL_SETTINGS, null, 2)}\n`,
        { encoding: 'utf8', ...(platform !== 'win32' ? { mode: 0o600 } : {}) }
      );

      if (usesSystemKeyring) {
        await snapshotOriginal();
        const alreadyMatchesOriginal = Boolean(
          originalRefreshToken
          && credPayload.refreshToken
          && currentKeyringRefreshToken === credPayload.refreshToken
          && keyringMatchedOriginal
        );
        if (!alreadyMatchesOriginal) {
          if (typeof kr.writeToSystemKeyringAsync === 'function') {
            await kr.writeToSystemKeyringAsync(credPayload, deps);
          } else {
            kr.writeToSystemKeyring(credPayload, deps);
          }
          keyringModified = true;
          currentKeyringRefreshToken = credPayload.refreshToken;
          keyringMatchedOriginal = Boolean(originalRefreshToken && credPayload.refreshToken === originalRefreshToken);
        }
      }

      return {
        tmpHome,
        geminiDir,
        cwd: workDir,
        cleanupTemp
      };
    } catch (error) {
      await cleanupTemp();
      throw error;
    }
  }

  async function restore() {
    for (const dir of [...activeTempDirs]) {
      try {
        await removeTempDirWithRetry(fsApi, dir, platform);
      } catch (_) {} finally {
        activeTempDirs.delete(dir);
      }
    }

    if (usesSystemKeyring && keyringModified) {
      try {
        if (rawOriginal !== null && rawOriginal !== undefined) {
          if (typeof kr.writeRawSystemKeyringAsync === 'function') {
            await kr.writeRawSystemKeyringAsync(rawOriginal, deps);
          } else {
            kr.writeRawSystemKeyring(rawOriginal, deps);
          }
        } else if (typeof kr.deleteFromSystemKeyringAsync === 'function') {
          await kr.deleteFromSystemKeyringAsync(deps);
        } else {
          kr.deleteFromSystemKeyring(deps);
        }
      } finally {
        keyringModified = false;
        currentKeyringRefreshToken = originalRefreshToken;
        keyringMatchedOriginal = true;
      }
    }
  }

  return {
    usesSystemKeyring,
    snapshotOriginal,
    getOriginalRefreshToken,
    stageAccount,
    restore
  };
}

/**
 * Resolve the official `agy` executable path, honoring optional custom CLI path and test mocks.
 *
 * @param {Record<string, any>} [deps]
 * @returns {Promise<string | null>}
 */
async function resolveAgyCliExecutable(deps = {}) {
  if (typeof deps.resolveAgyCliExecutable === 'function') {
    return await deps.resolveAgyCliExecutable(deps);
  }
  const pm = deps.processManager || processManager;
  return await pm.getAgyCliExecutablePathAsync(deps);
}

/**
 * Trigger quota reset timer for one model using the unmodified official `agy -p` CLI.
 *
 * @param {{
 *   agyExePath: string,
 *   staged: { tmpHome: string, cwd: string },
 *   modelName: string,
 *   prompt?: string,
 *   timeoutMs?: number,
 *   signal?: AbortSignal,
 *   deps?: Record<string, any>
 * }} params
 */
async function warmupModelViaAgyCli({
  agyExePath,
  staged,
  modelName,
  prompt = DEFAULT_AGY_WARMUP_PROMPT,
  timeoutMs = DEFAULT_AGY_WARMUP_TIMEOUT_MS,
  signal,
  deps = {}
}) {
  const platform = deps.platform || process.platform;
  let env = buildAgyWarmupEnv({
    baseEnv: deps.baseEnv || process.env,
    platform,
    tmpHome: staged.tmpHome
  });
  if (typeof deps.resolveLimitsCliEnv === 'function') {
    try {
      const resolvedEnv = await deps.resolveLimitsCliEnv(env, signal);
      if (resolvedEnv && typeof resolvedEnv === 'object') {
        env = resolvedEnv;
      }
    } catch (error) {
      if (signal?.aborted || (error instanceof Error && error.name === 'AbortError')) {
        throw error;
      }
    }
  }

  /**
   * @param {boolean} includeDisableSlashCommands
   */
  const executeOnce = async (includeDisableSlashCommands) => {
    const args = buildAgyPrintArgs({
      modelName,
      prompt,
      timeoutMs,
      includeDisableSlashCommands
    });
    const raw = typeof deps.runAgyPrint === 'function'
      ? await deps.runAgyPrint({
          agyExePath,
          args,
          cwd: staged.cwd,
          env,
          timeoutMs,
          signal,
          platform
        })
      : await runAgyPrintCommand({
          agyExePath,
          args,
          cwd: staged.cwd,
          env,
          timeoutMs,
          signal,
          spawnFn: deps.spawn,
          platform
        });
    const parsed = parseAgyPrintJsonOutput(raw?.stdout || '');
    return classifyAgyWarmupResult({
      exitCode: raw?.exitCode ?? null,
      parsed,
      stdout: raw?.stdout || '',
      stderr: raw?.stderr || '',
      modelName,
      authPromptDetected: Boolean(raw?.authPromptDetected),
      timedOut: Boolean(raw?.timedOut)
    });
  };

  try {
    const first = await executeOnce(true);
    if (first.unsupportedFlag === 'disable-slash-commands' && !signal?.aborted) {
      return await executeOnce(false);
    }
    return first;
  } catch (error) {
    if (signal?.aborted || (error instanceof Error && error.name === 'AbortError')) {
      throw error;
    }
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

module.exports = {
  AGY_WARMUP_MINIMAL_SETTINGS,
  DEFAULT_AGY_WARMUP_PROMPT,
  DEFAULT_AGY_WARMUP_TIMEOUT_MS,
  buildAgyPrintArgs,
  buildAgyWarmupEnv,
  classifyAgyWarmupResult,
  createAgyCredentialSession,
  extractAvailableModelsFromOutput,
  parseAgyPrintJsonOutput,
  resolveAgyCliExecutable,
  resolveCommandInvocation,
  runAgyPrintCommand,
  warmupModelViaAgyCli
};
