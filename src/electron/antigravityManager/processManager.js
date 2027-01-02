// @ts-check
'use strict';

const { execFile, execFileSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  listWindowsProcessesNative,
  readWindowsUninstallEntriesNative
} = require('../../shared/windowsProcessList');

const IDE_MARKERS = ['antigravity ide', 'antigravity-ide', 'antigravity_ide', 'antigravityide', 'antigravity.ide'];
const MANAGER_MARKERS = [
  'antigravity-tools',
  'antigravity_tools',
  'antigravity-manager',
  'antigravity_manager',
  'antigravity-too',
  'antigravity_too',
  'token-monitor',
  'tokenmonitor'
];

/**
 * @param {string} s
 * @returns {boolean}
 */
function isAntigravityIdeStr(s) {
  const lower = String(s || '').toLowerCase();
  return IDE_MARKERS.some((marker) => lower.includes(marker));
}

/**
 * @param {string} p
 * @returns {boolean}
 */
function isAntigravityIdePath(p) {
  return isAntigravityIdeStr(String(p || ''));
}

/**
 * @param {string} name
 * @param {string} exePath
 * @param {string} argv0
 * @returns {boolean}
 */
function isManagerOrToolsProcess(name, exePath, argv0) {
  const combined = `${name} ${exePath} ${argv0}`.toLowerCase();
  return MANAGER_MARKERS.some((marker) => combined.includes(marker));
}

/**
 * Extract `--user-data-dir` value from command args string (preserving original casing).
 * @param {string} argsStr
 * @returns {string | null}
 */
function chromiumUserDataDir(argsStr) {
  const raw = String(argsStr || '');
  const lower = raw.toLowerCase();
  const needle = 'user-data-dir';
  const pos = lower.indexOf(needle);
  if (pos < 0) return null;
  let rest = raw.slice(pos + needle.length).replace(/^[=: ]+/, '');
  if (!rest) return null;
  if (rest.startsWith('"') || rest.startsWith("'")) {
    const quote = rest[0];
    const closeIdx = rest.indexOf(quote, 1);
    if (closeIdx >= 1) {
      return rest.slice(1, closeIdx).trim() || null;
    }
    rest = rest.slice(1);
  }
  const bareEnd = rest.indexOf(' --');
  const end = bareEnd >= 0 ? bareEnd : rest.length;
  return rest.slice(0, end).replace(/["' ]+$/, '') || null;
}

/**
 * Strict executable-based process classification matching Antigravity-Manager process.rs.
 * Never classifies unrelated VS Code / editor / terminal windows opening an antigravity folder.
 *
 * @param {string} name
 * @param {string} exePath
 * @param {string} argv0
 * @param {string} argsStr
 * @returns {'manager' | 'ide' | 'classic' | 'language_server' | 'acp_server' | 'agy' | 'unrelated'}
 */
function classifyProcess(name, exePath, argv0, argsStr) {
  const nameL = String(name || '').toLowerCase();
  const exeL = String(exePath || '').toLowerCase();
  const argvL = String(argv0 || '').toLowerCase();
  const argsL = String(argsStr || '').toLowerCase();

  if (isManagerOrToolsProcess(nameL, exeL, argvL)) {
    return 'manager';
  }
  if (isAntigravityUpdaterProcess({ name, exePath, argv0, args: argsStr })) {
    return 'unrelated';
  }
  if (nameL.includes('agy_acp_server') || exeL.includes('agy_acp_server')) {
    return 'acp_server';
  }
  if (
    (nameL.includes('language_server') || exeL.includes('language_server'))
    && (exeL.includes('antigravity') || argsL.includes('antigravity') || argsL.includes('jetski') || argsL.includes('cascade'))
  ) {
    return 'language_server';
  }
  if (nameL === 'agy' || nameL === 'agy.exe' || exeL.endsWith('/agy') || exeL.endsWith('\\agy.exe')) {
    return 'agy';
  }
  // Only classify processes whose executable name itself is Antigravity/Electron,
  // not unrelated bundled tools (e.g. rg.exe, git.exe, conpty.exe, installers)
  // that happen to live under an Antigravity directory.
  const baseExeL = path.basename(exeL.replace(/\\/g, '/'));
  const hasAppBinaryName = nameL.includes('antigravity')
    || baseExeL.includes('antigravity')
    || ((nameL === 'electron' || nameL === 'electron.exe' || baseExeL === 'electron' || baseExeL === 'electron.exe') && exeL.includes('antigravity'));
  if (!hasAppBinaryName) {
    return 'unrelated';
  }
  if (isAntigravityIdeStr(exeL) || isAntigravityIdeStr(nameL)) {
    return 'ide';
  }
  const userDataDir = chromiumUserDataDir(argsL);
  if (userDataDir && isAntigravityIdeStr(userDataDir)) {
    return 'ide';
  }
  return 'classic';
}

/**
 * Detect whether a process record is or invokes Antigravity's `agy-node`
 * (`ELECTRON_RUN_AS_NODE=1`) wrapper script.
 *
 * @param {{ name?: string, exePath?: string, argv0?: string, args?: string } | null | undefined} proc
 * @returns {boolean}
 */
function isAgyNodeWrapperProcess(proc) {
  if (!proc) return false;
  const combined = `${proc.name || ''} ${proc.exePath || ''} ${proc.argv0 || ''} ${proc.args || ''}`
    .toLowerCase()
    .replace(/\\/g, '/');
  return /(?:^|[\s"'/])agy-node(?:\.cmd|\.bat|\.exe|\.sh)?(?:$|[\s"'])/.test(combined);
}

/**
 * Tokenize command-line arguments after stripping the leading executable path.
 *
 * @param {string} argsStr
 * @param {string} exePath
 * @returns {string[]}
 */
function extractProcessArgTokens(argsStr, exePath) {
  let raw = String(argsStr || '').trim();
  if (!raw) return [];
  const exe = String(exePath || '').trim();
  let strippedExe = false;
  if (exe) {
    const quoted = `"${exe}"`;
    const rawL = raw.toLowerCase();
    const quotedL = quoted.toLowerCase();
    const exeL = exe.toLowerCase();
    if (rawL === quotedL || rawL.startsWith(`${quotedL} `) || rawL.startsWith(`${quotedL}\t`)) {
      raw = raw.slice(quoted.length).trim();
      strippedExe = true;
    } else if (rawL === exeL || rawL.startsWith(`${exeL} `) || rawL.startsWith(`${exeL}\t`)) {
      raw = raw.slice(exe.length).trim();
      strippedExe = true;
    }
  }
  const parts = raw.match(/(?:[^\s"]+|"[^"]*")+/g) || [];
  const argTokens = strippedExe ? parts : parts.slice(1);
  return argTokens.map((p) => p.replace(/^(--[^=]+=)"(.*)"$/, '$1$2').replace(/^"(.*)"$/, '$1'));
}

/**
 * Detect whether an Antigravity process command line looks like a Node.js script invocation
 * (`Antigravity.exe <script.js|cjs|mjs>`), used as a tie-breaker when another confirmed
 * desktop GUI host instance is already active on the default profile.
 *
 * @param {string} argsStr
 * @param {string} exePath
 * @returns {boolean}
 */
function looksLikeNodeScriptInvocation(argsStr, exePath) {
  const tokens = extractProcessArgTokens(argsStr, exePath);
  for (const tok of tokens) {
    if (!tok) continue;
    if (tok === '--') return true;
    if (tok.startsWith('-')) continue;
    return /\.(?:c?js|mjs)$/i.test(tok);
  }
  return false;
}

/**
 * Check whether `parent` could causally be the creator of `child` (guarding against PID reuse).
 *
 * @param {{ startTime?: number } | null | undefined} child
 * @param {{ startTime?: number } | null | undefined} parent
 * @returns {boolean}
 */
function isValidParentLink(child, parent) {
  const childStart = Number(child?.startTime || 0);
  const parentStart = Number(parent?.startTime || 0);
  if (childStart > 0 && parentStart > 0 && parentStart > childStart) {
    return false;
  }
  return true;
}

/**
 * Identify Chromium / VS Code / Antigravity child helper processes that must
 * never be treated as the primary GUI launcher process.
 *
 * @param {string} name
 * @param {string} argsStr
 * @param {string} exePath
 * @returns {boolean}
 */
function isHelperProcess(name, argsStr, exePath) {
  const nameL = String(name || '').toLowerCase();
  const argsL = String(argsStr || '').toLowerCase();
  const exeL = String(exePath || '').toLowerCase();
  return (
    argsL.includes('--type=')
    || argsL.includes('--ms-enable-electron-run-as-node')
    || argsL.includes('--utility-sub-type=')
    || argsL.includes('app.asar\\')
    || argsL.includes('app.asar/')
    || argsL.includes('node-ipc')
    || argsL.includes('nodeipc')
    || argsL.includes('max-old-space-size')
    || argsL.includes('node_modules')
    || argsL.includes('sidecar_sdk')
    || argsL.includes('--import=file://')
    || /(?:^|\s)--import(?:=|\s)/.test(argsL)
    || argsL.includes('--input-type=')
    || /(?:^|\s)--experimental-loader(?:=|\s)/.test(argsL)
    || /(?:^|\s)(?:-e|--eval|-p|--print)(?:=|\s)/.test(argsL)
    || isAgyNodeWrapperProcess({ name: nameL, exePath: exeL, args: argsL })
    || /(?:^|[\s"'/\\])sidecars[/\\][^\s"']+\.(?:c?js|mjs)(?:$|[\s"'])/.test(argsL)
    || /(?:^|[\s"'/\\])mcp_entry\.(?:c?js|mjs)(?:$|[\s"'])/.test(argsL)
    || /(?:^|[\s"'/\\])\.gemini[/\\](?:antigravity|config[/\\]plugins)[/\\][^\s"']+\.(?:c?js|mjs)(?:$|[\s"'])/.test(argsL)
    || argsL.includes('--standalone')
    || argsL.includes('--subclient_type')
    || argsL.includes('--override_ide_name')
    || nameL.includes('helper')
    || nameL.includes('plugin')
    || nameL.includes('renderer')
    || nameL.includes('gpu')
    || nameL.includes('crashpad')
    || nameL.includes('utility')
    || nameL.includes('audio')
    || nameL.includes('sandbox')
    || nameL.includes('language_server')
    || argsL.includes('language_server')
    || exeL.includes('crashpad')
    || exeL.includes('helper')
    || exeL.includes('language_server')
    || classifyProcess(name, exePath, '', argsStr) === 'language_server'
  );
}

/**
 * Strip Chromium internal / engine flags before forwarding args to a fresh launch.
 *
 * @param {string[]} args
 * @returns {string[]}
 */
function sanitizeRestartArgs(args) {
  return (Array.isArray(args) ? args : [])
    .map((a) => String(a || '').trim())
    .filter((arg) => {
      if (!arg) return false;
      const lower = arg.toLowerCase();
      return (
        !lower.startsWith('--type=')
        && !lower.startsWith('--standalone')
        && !lower.startsWith('--override_ide_name')
        && !lower.startsWith('--subclient_type')
        && !lower.startsWith('--mojo-platform-channel-handle')
        && !lower.startsWith('--field-trial-handle')
        && !lower.startsWith('--metrics-shmem-handle')
        && !lower.startsWith('--crashpad-handler')
        && !lower.startsWith('--enable-crash-reporter')
        && !lower.includes('language_server')
      );
    });
}

const WIN32_PS_LIST_SCRIPT = [
  '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
  '$OutputEncoding = [System.Text.Encoding]::UTF8',
  'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,CreationDate,Name,ExecutablePath,CommandLine | ConvertTo-Json -Compress'
].join('; ');

const WIN32_PS_REGISTRY_SCRIPT = [
  '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
  '$OutputEncoding = [System.Text.Encoding]::UTF8',
  '$roots = @("HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*","HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*","HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*")',
  'Get-ItemProperty $roots -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -like "*Antigravity*" } | Select-Object DisplayName,InstallLocation,DisplayIcon | ConvertTo-Json -Compress'
].join('; ');

const WIN_REGISTRY_CACHE_TTL_MS = 60_000;
/** @type {Map<string, { value: string | null, expiresAt: number }>} */
const winRegistryCache = new Map();

/**
 * @param {typeof execFile} execAsyncFn
 * @param {string} cmd
 * @param {string[]} args
 * @param {import('node:child_process').ExecFileOptions} opts
 * @returns {Promise<string>}
 */
function execFileTextAsync(execAsyncFn, cmd, args, opts) {
  return new Promise((resolve, reject) => {
    execAsyncFn(cmd, args, { ...opts, encoding: 'utf8' }, (err, stdout) => {
      if (err) reject(err);
      else resolve(String(stdout || ''));
    });
  });
}

/**
 * Parse WMI / CIM `CreationDate` (ISO, `/Date(ms)/`, or DMTF `YYYYMMDDHHMMSS.mmmmmm+UUU`) into a numeric token.
 * @param {unknown} raw
 * @returns {number}
 */
function parseWin32CreationDate(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return Math.trunc(raw);
  const text = String(raw || '').trim();
  if (!text) return 0;
  const msSlash = /^\/Date\((\d+)(?:[+-]\d+)?\)\/$/.exec(text);
  if (msSlash) return Number(msSlash[1]) || 0;
  const dmtf = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\.(\d{1,6}))?([+-]\d{3})?/.exec(text);
  if (dmtf) {
    const year = Number(dmtf[1]);
    const month = Number(dmtf[2]) - 1;
    const day = Number(dmtf[3]);
    const hour = Number(dmtf[4]);
    const min = Number(dmtf[5]);
    const sec = Number(dmtf[6]);
    const ms = Number((dmtf[7] || '').padEnd(3, '0').slice(0, 3));
    const offsetMinutes = dmtf[8] ? Number(dmtf[8]) : 0;
    const utcMs = Date.UTC(year, month, day, hour, min, sec, ms) - offsetMinutes * 60_000;
    return Number.isFinite(utcMs) && utcMs > 0 ? utcMs : 0;
  }
  const parsed = Date.parse(text);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

/**
 * Convert native Toolhelp32/PEB rows into the normalized processManager record shape.
 * @param {Array<{ pid: number, ppid: number, startTime: number, name: string, exePath: string, args: string }>} rows
 */
function normalizeNativeWin32Processes(rows) {
  return rows.map((row) => {
    const exePath = String(row.exePath || '');
    const args = String(row.args || '');
    return {
      pid: row.pid,
      ppid: row.ppid,
      startTime: row.startTime,
      name: String(row.name || ''),
      exePath,
      realExePath: exePath,
      argv0: String(exePath || row.name || ''),
      args,
      userDataDir: chromiumUserDataDir(args)
    };
  }).filter((p) => p.pid > 0 && p.pid !== process.pid);
}

/**
 * @param {string} out
 */
function parseWin32ProcessOutput(out) {
  const cleanJson = String(out || '').replace(/^\uFEFF/, '').trim();
  const parsed = JSON.parse(cleanJson || '[]');
  const rows = Array.isArray(parsed) ? parsed : (parsed ? [parsed] : []);
  return rows.map((row) => {
    const cmd = String(row?.CommandLine || '');
    const exePath = String(row?.ExecutablePath || '');
    return {
      pid: Number(row?.ProcessId || 0),
      ppid: Number(row?.ParentProcessId || 0),
      startTime: parseWin32CreationDate(row?.CreationDate),
      name: String(row?.Name || ''),
      exePath,
      realExePath: exePath,
      argv0: String(exePath || row?.Name || ''),
      args: cmd,
      userDataDir: chromiumUserDataDir(cmd)
    };
  }).filter((p) => p.pid > 0 && p.pid !== process.pid);
}

/**
 * Parse Linux `/proc/<pid>/stat` for `ppid` (field 4) and `starttime` ticks (field 22).
 * Handles process `comm` names containing spaces or nested parentheses by splitting at the last `)`.
 *
 * @param {string} statText
 * @returns {{ ppid: number, startTime: number } | null}
 */
function parseLinuxProcStat(statText) {
  const raw = String(statText || '').trim();
  if (!raw) return null;
  const closeParen = raw.lastIndexOf(')');
  if (closeParen < 0) return null;
  const rest = raw.slice(closeParen + 1).trim();
  if (!rest) return null;
  const fields = rest.split(/\s+/);
  // fields[0] = state (field 3), fields[1] = ppid (field 4), ..., fields[19] = starttime (field 22)
  if (fields.length < 20) return null;
  const ppid = Number(fields[1]);
  const startTime = Number(fields[19]);
  return {
    ppid: Number.isSafeInteger(ppid) && ppid >= 0 ? ppid : 0,
    startTime: Number.isFinite(startTime) && startTime > 0 ? Math.trunc(startTime) : 0
  };
}

/**
 * Parse `ps -eo pid=,ppid=,lstart=` lines on macOS / non-procfs POSIX systems.
 *
 * @param {string} metaOut
 * @returns {Map<number, { ppid: number, startTime: number }>}
 */
function parsePosixMetaMap(metaOut) {
  /** @type {Map<number, { ppid: number, startTime: number }>} */
  const map = new Map();
  for (const line of String(metaOut || '').split('\n')) {
    const m = line.trim().match(/^(\d+)\s+(\d+)(?:\s+(.+))?$/);
    if (!m) continue;
    const pid = Number(m[1]);
    const ppid = Number(m[2]);
    if (!Number.isSafeInteger(pid) || pid <= 0) continue;
    const lstartRaw = String(m[3] || '').trim();
    const parsedStart = lstartRaw ? Date.parse(lstartRaw) : 0;
    map.set(pid, {
      ppid: Number.isSafeInteger(ppid) && ppid >= 0 ? ppid : 0,
      startTime: Number.isFinite(parsedStart) && parsedStart > 0 ? parsedStart : 0
    });
  }
  return map;
}

/**
 * @param {string} commOut
 */
function parsePosixCommMap(commOut) {
  /** @type {Map<number, string>} */
  const commByPid = new Map();
  for (const line of String(commOut || '').split('\n')) {
    const m = line.trim().match(/^(\d+)\s+(.+)$/);
    if (!m) continue;
    const pid = Number(m[1]);
    if (Number.isFinite(pid) && pid > 0) commByPid.set(pid, m[2].trim());
  }
  return commByPid;
}

/**
 * @param {number} pid
 * @param {string} fullArgs
 * @param {string} comm
 * @param {string} procExePath
 * @param {{ ppid?: number, startTime?: number, realExePath?: string }} [meta]
 */
function buildPosixProcessRecord(pid, fullArgs, comm, procExePath, meta = {}) {
  let exePath = procExePath ? procExePath.replace(/ \(deleted\)$/, '') : '';
  if (!exePath && comm.startsWith('/')) {
    exePath = comm;
  }
  if (!exePath && fullArgs.startsWith('/')) {
    if (comm) {
      const suffix = `/${comm}`;
      const idx = fullArgs.indexOf(suffix);
      if (idx >= 0) {
        const after = fullArgs[idx + suffix.length];
        if (!after || /\s/.test(after)) {
          exePath = fullArgs.slice(0, idx + suffix.length);
        }
      }
    }
    if (!exePath) {
      exePath = fullArgs.split(/\s+/)[0] || '';
    }
  }
  if (!exePath) {
    exePath = comm || fullArgs.split(/\s+/)[0] || '';
  }
  const name = path.basename(comm || exePath);
  const argv0 = exePath || fullArgs.split(/\s+/)[0] || comm;
  const ppid = Number.isSafeInteger(meta?.ppid) && Number(meta.ppid) >= 0 ? Number(meta.ppid) : 0;
  const startTime = Number.isFinite(meta?.startTime) && Number(meta.startTime) > 0 ? Math.trunc(Number(meta.startTime)) : 0;
  const realExePath = typeof meta?.realExePath === 'string' && meta.realExePath
    ? meta.realExePath.replace(/ \(deleted\)$/, '')
    : exePath;
  return {
    pid,
    ppid,
    startTime,
    name,
    exePath,
    realExePath,
    argv0,
    args: fullArgs,
    userDataDir: chromiumUserDataDir(fullArgs)
  };
}

/**
 * @param {{
 *   platform?: NodeJS.Platform,
 *   execFileSync?: typeof execFileSync,
 *   readlinkSync?: typeof fs.readlinkSync,
 *   realpathSync?: typeof fs.realpathSync,
 *   readProcStatSync?: (statPath: string) => string
 * }} [deps]
 * @returns {Array<{ pid: number, ppid?: number, startTime?: number, name: string, exePath: string, realExePath?: string, argv0: string, args: string, userDataDir?: string | null }>}
 */
function listProcesses(deps = {}) {
  const platform = deps.platform || process.platform;
  const execFn = deps.execFileSync || execFileSync;

  try {
    if (platform === 'win32') {
      if (!deps.execFileSync) {
        const nativeRows = listWindowsProcessesNative();
        if (nativeRows) return normalizeNativeWin32Processes(nativeRows);
      }
      // Force UTF-8 output so localized Windows (e.g. CP936/GBK) does not corrupt non-ASCII paths.
      const out = execFn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WIN32_PS_LIST_SCRIPT], {
        encoding: 'utf8',
        timeout: 10_000,
        windowsHide: true,
        maxBuffer: 16 * 1024 * 1024
      });
      return parseWin32ProcessOutput(String(out || ''));
    }

    // Query comm= and args= separately as the final column so executable paths with
    // spaces (e.g. `/Applications/Antigravity IDE.app/...`) are never split mid-path.
    const commOut = execFn('ps', ['-eo', 'pid=,comm='], {
      encoding: 'utf8',
      timeout: 5000,
      maxBuffer: 8 * 1024 * 1024
    });
    const argsOut = execFn('ps', ['-eo', 'pid=,args='], {
      encoding: 'utf8',
      timeout: 5000,
      maxBuffer: 8 * 1024 * 1024
    });
    const commByPid = parsePosixCommMap(String(commOut || ''));
    let posixMetaByPid = null;
    if (platform !== 'linux' && !deps.execFileSync) {
      try {
        const metaOut = execFn('ps', ['-eo', 'pid=,ppid=,lstart='], {
          encoding: 'utf8',
          timeout: 5000,
          maxBuffer: 8 * 1024 * 1024
        });
        posixMetaByPid = parsePosixMetaMap(String(metaOut || ''));
      } catch (_) {}
    }

    const canReadProcExe = platform === 'linux' && (typeof deps.readlinkSync === 'function' || !deps.execFileSync);
    const canReadProcStat = platform === 'linux' && (typeof deps.readProcStatSync === 'function' || !deps.execFileSync);
    const canRealpath = platform === 'linux' && (typeof deps.realpathSync === 'function' || (!deps.execFileSync && !deps.readlinkSync));
    const readlinkFn = deps.readlinkSync || fs.readlinkSync;
    const realpathFn = deps.realpathSync || fs.realpathSync;
    const readStatFn = deps.readProcStatSync || ((/** @type {string} */ p) => fs.readFileSync(p, 'utf8'));

    return String(argsOut || '').split('\n').flatMap((line) => {
      const match = line.trim().match(/^(\d+)\s+(.+)$/);
      if (!match) return [];
      const pid = Number(match[1]);
      if (!Number.isFinite(pid) || pid <= 0 || pid === process.pid) return [];
      const fullArgs = match[2].trim();
      const comm = commByPid.get(pid) || '';
      const isKernelThread = fullArgs.startsWith('[') && fullArgs.endsWith(']');
      let procExe = '';
      let realExePath = '';
      if (canReadProcExe && !isKernelThread) {
        try {
          procExe = String(readlinkFn(`/proc/${pid}/exe`) || '');
        } catch (_) {}
        if (procExe && canRealpath) {
          try {
            realExePath = String(realpathFn(procExe.replace(/ \(deleted\)$/, '')) || '');
          } catch (_) {}
        }
      }
      let statMeta = posixMetaByPid?.get(pid) || null;
      if (canReadProcStat) {
        try {
          const parsedStat = parseLinuxProcStat(readStatFn(`/proc/${pid}/stat`));
          if (parsedStat) statMeta = parsedStat;
        } catch (_) {}
      }
      return [buildPosixProcessRecord(pid, fullArgs, comm, procExe, {
        ppid: statMeta?.ppid,
        startTime: statMeta?.startTime,
        realExePath
      })];
    });
  } catch (_) {
    return [];
  }
}

/**
 * Non-blocking process table enumeration for Electron main-thread IPC paths.
 *
 * @param {{
 *   platform?: NodeJS.Platform,
 *   signal?: AbortSignal,
 *   execFile?: typeof execFile,
 *   execFileSync?: typeof execFileSync,
 *   readlink?: typeof fs.promises.readlink,
 *   readlinkSync?: typeof fs.readlinkSync,
 *   realpath?: typeof fs.promises.realpath,
 *   realpathSync?: typeof fs.realpathSync,
 *   readProcStat?: (statPath: string) => Promise<string>,
 *   readProcStatSync?: (statPath: string) => string,
 *   listProcesses?: () => ReturnType<typeof listProcesses> | Promise<ReturnType<typeof listProcesses>>
 * }} [deps]
 * @returns {Promise<Array<{ pid: number, ppid?: number, startTime?: number, name: string, exePath: string, realExePath?: string, argv0: string, args: string, userDataDir?: string | null }>>}
 */
async function listProcessesAsync(deps = {}) {
  if (deps.signal?.aborted) return [];
  if (deps.listProcesses) {
    return await deps.listProcesses();
  }
  if (deps.execFileSync) {
    return listProcesses(deps);
  }
  const platform = deps.platform || process.platform;
  const execAsyncFn = deps.execFile || execFile;

  try {
    if (platform === 'win32') {
      if (!deps.execFile) {
        const nativeRows = listWindowsProcessesNative();
        if (nativeRows) return normalizeNativeWin32Processes(nativeRows);
      }
      const out = await execFileTextAsync(
        execAsyncFn,
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', WIN32_PS_LIST_SCRIPT],
        {
          timeout: 10_000,
          windowsHide: true,
          maxBuffer: 16 * 1024 * 1024,
          ...(deps.signal ? { signal: deps.signal } : {})
        }
      );
      return parseWin32ProcessOutput(out);
    }

    const psQueries = [
      execFileTextAsync(execAsyncFn, 'ps', ['-eo', 'pid=,comm='], {
        timeout: 5000,
        maxBuffer: 8 * 1024 * 1024
      }),
      execFileTextAsync(execAsyncFn, 'ps', ['-eo', 'pid=,args='], {
        timeout: 5000,
        maxBuffer: 8 * 1024 * 1024
      })
    ];
    if (platform !== 'linux' && !deps.execFile) {
      psQueries.push(
        execFileTextAsync(execAsyncFn, 'ps', ['-eo', 'pid=,ppid=,lstart='], {
          timeout: 5000,
          maxBuffer: 8 * 1024 * 1024
        }).catch(() => '')
      );
    }
    const [commOut, argsOut, metaOut] = await Promise.all(psQueries);
    const commByPid = parsePosixCommMap(commOut);
    const posixMetaByPid = metaOut ? parsePosixMetaMap(metaOut) : null;
    const canReadProcExe = platform === 'linux' && (typeof deps.readlink === 'function' || !deps.execFile);
    const canReadProcStat = platform === 'linux' && (typeof deps.readProcStat === 'function' || !deps.execFile);
    const canRealpath = platform === 'linux' && (typeof deps.realpath === 'function' || (!deps.execFile && !deps.readlink));
    const readlinkAsyncFn = deps.readlink || fs.promises.readlink;
    const realpathAsyncFn = deps.realpath || fs.promises.realpath;
    const readStatAsyncFn = deps.readProcStat || ((/** @type {string} */ p) => fs.promises.readFile(p, 'utf8'));

    /** @type {Array<{ pid: number, fullArgs: string, comm: string }>} */
    const rawRows = [];
    for (const line of String(argsOut || '').split('\n')) {
      const match = line.trim().match(/^(\d+)\s+(.+)$/);
      if (!match) continue;
      const pid = Number(match[1]);
      if (!Number.isFinite(pid) || pid <= 0 || pid === process.pid) continue;
      const fullArgs = match[2].trim();
      rawRows.push({ pid, fullArgs, comm: commByPid.get(pid) || '' });
    }

    if (!canReadProcExe && !canReadProcStat) {
      return rawRows.map((r) => {
        const meta = posixMetaByPid?.get(r.pid);
        return buildPosixProcessRecord(r.pid, r.fullArgs, r.comm, '', meta);
      });
    }

    return await Promise.all(rawRows.map(async (r) => {
      const isKernelThread = r.fullArgs.startsWith('[') && r.fullArgs.endsWith(']');
      let procExe = '';
      let realExePath = '';
      let statMeta = posixMetaByPid?.get(r.pid) || null;
      await Promise.all([
        (async () => {
          if (!canReadProcExe || isKernelThread) return;
          try {
            procExe = String(await readlinkAsyncFn(`/proc/${r.pid}/exe`) || '');
          } catch (_) {}
          if (procExe && canRealpath) {
            try {
              realExePath = String(await realpathAsyncFn(procExe.replace(/ \(deleted\)$/, '')) || '');
            } catch (_) {}
          }
        })(),
        (async () => {
          if (!canReadProcStat) return;
          try {
            const parsedStat = parseLinuxProcStat(await readStatAsyncFn(`/proc/${r.pid}/stat`));
            if (parsedStat) statMeta = parsedStat;
          } catch (_) {}
        })()
      ]);
      return buildPosixProcessRecord(r.pid, r.fullArgs, r.comm, procExe, {
        ppid: statMeta?.ppid,
        startTime: statMeta?.startTime,
        realExePath
      });
    }));
  } catch (_) {
    return [];
  }
}

/**
 * @param {string | null} [targetIde]
 * @param {ReturnType<typeof listProcesses>} [procs]
 */
function getRunningInstances(targetIde = null, procs = listProcesses()) {
  const wantIde = targetIde === 'ide';
  return procs.filter((p) => {
    const kind = classifyProcess(p.name, p.exePath, p.argv0, p.args);
    if (wantIde) return kind === 'ide';
    return kind === 'classic';
  });
}

/**
 * Return non-helper primary GUI instances for the target client, folding out
 * `ELECTRON_RUN_AS_NODE=1` (`agy-node`), `language_server`-spawned MCP/sidecar children,
 * and subordinate child processes descending from an owning desktop main process.
 *
 * @param {string | null} [targetIde]
 * @param {ReturnType<typeof listProcesses>} [procs]
 * @param {{ platform?: NodeJS.Platform }} [opts]
 */
function getMainRunningInstances(targetIde = null, procs = listProcesses(), opts = {}) {
  const platform = opts.platform || process.platform;
  const running = getRunningInstances(targetIde, procs);
  const candidates = running.filter((p) => !isHelperProcess(p.name, p.args, p.exePath));
  if (candidates.length === 0) return [];

  const byPid = new Map(procs.map((p) => [p.pid, p]));
  const runningPidSet = new Set(running.map((p) => p.pid));
  const candidateByPid = new Map(candidates.map((p) => [p.pid, p]));

  /** @type {Set<number>} */
  const confirmedDesktopHostPids = new Set();
  for (const proc of procs) {
    const isChromiumTypedChild = runningPidSet.has(proc.pid) && String(proc.args || '').toLowerCase().includes('--type=');
    const isTargetLs = matchesLanguageServerTarget(proc, targetIde);
    if (!isChromiumTypedChild && !isTargetLs) continue;

    /** @type {ReturnType<typeof listProcesses>[number] | undefined} */
    let cursor = proc;
    const visited = new Set([proc.pid]);
    for (let depth = 0; depth < 12 && cursor; depth += 1) {
      const ppid = Number(cursor.ppid || 0);
      if (!Number.isSafeInteger(ppid) || ppid <= 0 || visited.has(ppid)) break;
      const parent = byPid.get(ppid);
      if (!parent || !isValidParentLink(cursor, parent)) break;
      if (candidateByPid.has(ppid)) {
        confirmedDesktopHostPids.add(ppid);
        break;
      }
      visited.add(ppid);
      cursor = parent;
    }
  }

  const primaryCandidates = candidates.filter((cand) => {
    const candUdir = normalizeInstancePath(chromiumUserDataDir(cand.args), platform);
    const candIsConfirmedHost = confirmedDesktopHostPids.has(cand.pid);
    /** @type {ReturnType<typeof listProcesses>[number] | undefined} */
    let cursor = cand;
    const visited = new Set([cand.pid]);
    for (let depth = 0; depth < 24 && cursor; depth += 1) {
      const ppid = Number(cursor.ppid || 0);
      if (!Number.isSafeInteger(ppid) || ppid <= 0 || visited.has(ppid)) break;
      const parent = byPid.get(ppid);
      if (!parent || !isValidParentLink(cursor, parent)) break;

      if (isAgyNodeWrapperProcess(parent)) {
        return false;
      }
      const parentKind = classifyProcess(parent.name, parent.exePath, parent.argv0, parent.args);
      if ((parentKind === 'language_server' || parentKind === 'acp_server') && !candIsConfirmedHost && !candUdir) {
        return false;
      }
      const parentMain = candidateByPid.get(ppid);
      if (parentMain && !candIsConfirmedHost) {
        const parentUdir = normalizeInstancePath(chromiumUserDataDir(parentMain.args), platform);
        if (!candUdir || candUdir === parentUdir) {
          return false;
        }
      }
      visited.add(ppid);
      cursor = parent;
    }
    return true;
  });

  const filtered = primaryCandidates.length > 1 && confirmedDesktopHostPids.size > 0
    ? primaryCandidates.filter((cand) => {
        if (confirmedDesktopHostPids.has(cand.pid)) return true;
        const candUdir = normalizeInstancePath(chromiumUserDataDir(cand.args), platform);
        if (candUdir) return true;
        if (!looksLikeNodeScriptInvocation(cand.args, cand.exePath)) return true;
        const hasOtherConfirmedHost = primaryCandidates.some(
          (other) => other.pid !== cand.pid && confirmedDesktopHostPids.has(other.pid)
        );
        return !hasOtherConfirmedHost;
      })
    : primaryCandidates;

  if (filtered.length <= 1) return filtered;
  return [...filtered].sort((a, b) => {
    const aConfirmed = confirmedDesktopHostPids.has(a.pid);
    const bConfirmed = confirmedDesktopHostPids.has(b.pid);
    if (aConfirmed !== bConfirmed) return aConfirmed ? -1 : 1;
    return a.pid - b.pid;
  });
}

/**
 * @param {string | null} [targetIde]
 * @param {{ platform?: NodeJS.Platform, execFileSync?: typeof execFileSync, listProcesses?: () => ReturnType<typeof listProcesses> }} [deps]
 * @returns {boolean}
 */
function isAntigravityRunning(targetIde = null, deps = {}) {
  const procs = deps.listProcesses ? deps.listProcesses() : listProcesses(deps);
  if (getMainRunningInstances(targetIde, procs, { platform: deps.platform }).length > 0) {
    return true;
  }
  return getRunningInstances(targetIde, procs).some((p) => String(p.args || '').toLowerCase().includes('--type='));
}

/**
 * Detect whether Antigravity's own updater / NSIS installer is currently running so
 * auto-switch does not interfere while Antigravity is restarting to install an update.
 *
 * @param {{ name?: string, exePath?: string, argv0?: string, args?: string } | null | undefined} proc
 * @returns {boolean}
 */
function isAntigravityUpdaterProcess(proc) {
  if (!proc) return false;
  const nameL = String(proc.name || '').toLowerCase();
  const exeL = String(proc.exePath || '').toLowerCase().replace(/\\/g, '/');
  const argsL = String(proc.args || '').toLowerCase().replace(/\\/g, '/');
  if (isManagerOrToolsProcess(nameL, exeL, argsL)) return false;
  if (exeL.includes('/antigravity-updater/') || argsL.includes('/antigravity-updater/')) {
    return true;
  }
  if ((exeL.includes('antigravity') || argsL.includes('antigravity')) && (
    /(?:^|\/)(?:update|unins\d{3})\.exe$/i.test(exeL)
    || /^(?:update|unins\d{3})\.exe$/i.test(nameL)
  )) {
    return true;
  }
  return (
    /(?:^|\/)antigravity[-_. ]?(?:user[-_. ]?|system[-_. ]?)?(?:setup|installer|updater|update)(?:[-_. 0-9a-z]*)?(?:\.exe)?$/i.test(exeL)
    || /^antigravity[-_. ]?(?:user[-_. ]?|system[-_. ]?)?(?:setup|installer|updater|update)(?:[-_. 0-9a-z]*)?(?:\.exe)?$/i.test(nameL)
  );
}

/**
 * @param {{ platform?: NodeJS.Platform, execFileSync?: typeof execFileSync, listProcesses?: () => ReturnType<typeof listProcesses> }} [deps]
 * @returns {boolean}
 */
function isAntigravityUpdaterRunning(deps = {}) {
  const procs = deps.listProcesses ? deps.listProcesses() : listProcesses(deps);
  return Array.isArray(procs) && procs.some((p) => isAntigravityUpdaterProcess(p));
}

/**
 * @param {string} processName
 * @param {{ platform?: NodeJS.Platform, execFileSync?: typeof execFileSync, listProcesses?: () => ReturnType<typeof listProcesses> }} [deps]
 * @returns {boolean}
 */
function isProcessRunningByName(processName, deps = {}) {
  const needle = String(processName || '').trim().toLowerCase();
  if (!needle) return false;
  const procs = deps.listProcesses ? deps.listProcesses() : listProcesses(deps);
  return procs.some((p) => {
    const kind = classifyProcess(p.name, p.exePath, p.argv0, p.args);
    if (kind === 'manager') return false;
    return p.name.toLowerCase() === needle || p.name.toLowerCase() === `${needle}.exe` || kind === needle;
  });
}

/**
 * @param {string | null} [targetIde]
 * @param {{ platform?: NodeJS.Platform, execFileSync?: typeof execFileSync, listProcesses?: () => ReturnType<typeof listProcesses> }} [deps]
 * @returns {string | null}
 */
function getUserDataDirFromProcess(targetIde = null, deps = {}) {
  const procs = deps.listProcesses ? deps.listProcesses() : listProcesses(deps);
  const platform = deps.platform || process.platform;
  const described = describeDesktopInstances(targetIde, procs, { platform });
  if (described.instances.length === 1) {
    return described.instances[0].userDataDir || null;
  }
  if (described.instances.length > 1) {
    const dirs = new Set(described.instances.map((inst) => inst.normalizedUserDataDir));
    if (dirs.size > 1) return null;
    return described.instances[0].userDataDir || null;
  }
  const allMatching = getRunningInstances(targetIde, procs);
  for (const proc of allMatching) {
    const dir = chromiumUserDataDir(proc.args);
    if (dir) return dir;
  }
  return null;
}

/**
 * @param {Array<{ DisplayName?: string, InstallLocation?: string, DisplayIcon?: string }>} rows
 * @param {boolean} isIde
 * @param {string[]} exeNames
 * @param {(p: string) => boolean} existsSync
 * @returns {string | null}
 */
function pickWindowsRegistryExecutableFromRows(rows, isIde, exeNames, existsSync) {
  for (const row of rows) {
    const displayName = String(row?.DisplayName || '');
    const installLoc = String(row?.InstallLocation || '').trim().replace(/^"|"$/g, '');
    const displayIcon = String(row?.DisplayIcon || '').trim().replace(/^"|"$/g, '').replace(/,\s*-?\d+$/, '').trim();
    if (isManagerOrToolsProcess(displayName, installLoc, displayIcon)) continue;
    const rowIsIde = isAntigravityIdeStr(displayName) || isAntigravityIdeStr(installLoc) || isAntigravityIdeStr(displayIcon);
    if (isIde !== rowIsIde) continue;

    if (displayIcon && /\.exe$/i.test(displayIcon) && existsSync(displayIcon)) {
      return displayIcon;
    }
    if (installLoc) {
      for (const exe of exeNames) {
        const candidate = path.win32.join(installLoc, exe);
        if (existsSync(candidate)) return candidate;
      }
    }
  }
  return null;
}

/**
 * Parse a Windows Registry PowerShell JSON output string into row objects.
 * @param {string} out
 * @returns {Array<{ DisplayName?: string, InstallLocation?: string, DisplayIcon?: string }>}
 */
function parseWindowsRegistryRows(out) {
  const cleanJson = String(out || '').replace(/^\uFEFF/, '').trim();
  if (!cleanJson) return [];
  const parsed = JSON.parse(cleanJson);
  return Array.isArray(parsed) ? parsed : (parsed ? [parsed] : []);
}

const WIN_CLASSIC_EXE_NAMES = ['Antigravity.exe', 'antigravity.exe'];
const WIN_IDE_EXE_NAMES = ['Antigravity IDE.exe', 'antigravity-ide.exe', 'antigravity_ide.exe', 'Antigravity.exe'];

/**
 * Populate both `classic` and `ide` registry cache entries from one uninstall query.
 * @param {Array<{ DisplayName?: string, InstallLocation?: string, DisplayIcon?: string }>} rows
 * @param {(p: string) => boolean} existsSync
 * @param {boolean} canCache
 * @param {boolean} isIde
 * @returns {string | null}
 */
function resolveAndCacheWinRegistryRows(rows, existsSync, canCache, isIde) {
  const classicFound = pickWindowsRegistryExecutableFromRows(rows, false, WIN_CLASSIC_EXE_NAMES, existsSync);
  const ideFound = pickWindowsRegistryExecutableFromRows(rows, true, WIN_IDE_EXE_NAMES, existsSync);
  if (canCache) {
    const expiresAt = Date.now() + WIN_REGISTRY_CACHE_TTL_MS;
    winRegistryCache.set('classic', { value: classicFound, expiresAt });
    winRegistryCache.set('ide', { value: ideFound, expiresAt });
  }
  return isIde ? ideFound : classicFound;
}

/**
 * Best-effort Windows Registry uninstall lookup for custom-drive installs
 * (e.g. D:\Programs\Antigravity\Antigravity.exe).
 *
 * @param {string | null} targetIde
 * @param {{ execFileSync?: typeof execFileSync, fs?: Pick<typeof fs, 'existsSync'> }} [deps]
 * @returns {string | null}
 */
function detectWindowsRegistryExecutable(targetIde, deps = {}) {
  const execFn = deps.execFileSync || execFileSync;
  const existsSync = deps.fs?.existsSync || fs.existsSync;
  const isIde = targetIde === 'ide';
  const cacheKey = isIde ? 'ide' : 'classic';
  const canCache = !deps.execFileSync && !deps.fs;
  if (canCache) {
    const cached = winRegistryCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      if (!cached.value || existsSync(cached.value)) return cached.value;
    }
  }
  if (!deps.execFileSync) {
    const nativeRows = readWindowsUninstallEntriesNative('antigravity');
    if (nativeRows) {
      return resolveAndCacheWinRegistryRows(nativeRows, existsSync, canCache, isIde);
    }
  }
  try {
    const out = execFn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WIN32_PS_REGISTRY_SCRIPT], {
      encoding: 'utf8',
      timeout: 6000,
      windowsHide: true,
      maxBuffer: 2 * 1024 * 1024
    });
    return resolveAndCacheWinRegistryRows(parseWindowsRegistryRows(String(out || '')), existsSync, canCache, isIde);
  } catch (_) {}
  if (canCache) {
    const expiresAt = Date.now() + WIN_REGISTRY_CACHE_TTL_MS;
    winRegistryCache.set('classic', { value: null, expiresAt });
    winRegistryCache.set('ide', { value: null, expiresAt });
  }
  return null;
}

/**
 * Async Windows Registry uninstall lookup with 60s result caching.
 *
 * @param {string | null} targetIde
 * @param {{ execFile?: typeof execFile, execFileSync?: typeof execFileSync, fs?: Pick<typeof fs, 'existsSync'> }} [deps]
 * @returns {Promise<string | null>}
 */
async function detectWindowsRegistryExecutableAsync(targetIde, deps = {}) {
  if (deps.execFileSync) {
    return detectWindowsRegistryExecutable(targetIde, deps);
  }
  const execAsyncFn = deps.execFile || execFile;
  const existsSync = deps.fs?.existsSync || fs.existsSync;
  const isIde = targetIde === 'ide';
  const cacheKey = isIde ? 'ide' : 'classic';
  const canCache = !deps.execFile && !deps.fs;
  if (canCache) {
    const cached = winRegistryCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      if (!cached.value || existsSync(cached.value)) return cached.value;
    }
  }
  if (!deps.execFile) {
    const nativeRows = readWindowsUninstallEntriesNative('antigravity');
    if (nativeRows) {
      return resolveAndCacheWinRegistryRows(nativeRows, existsSync, canCache, isIde);
    }
  }
  try {
    const out = await execFileTextAsync(
      execAsyncFn,
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', WIN32_PS_REGISTRY_SCRIPT],
      {
        timeout: 6000,
        windowsHide: true,
        maxBuffer: 2 * 1024 * 1024
      }
    );
    return resolveAndCacheWinRegistryRows(parseWindowsRegistryRows(out), existsSync, canCache, isIde);
  } catch (_) {}
  if (canCache) {
    const expiresAt = Date.now() + WIN_REGISTRY_CACHE_TTL_MS;
    winRegistryCache.set('classic', { value: null, expiresAt });
    winRegistryCache.set('ide', { value: null, expiresAt });
  }
  return null;
}

/**
 * Build standard filesystem executable candidates for `classic` or `ide`.
 *
 * @param {string | null} targetIde
 * @param {{ platform?: NodeJS.Platform, home?: string, env?: NodeJS.ProcessEnv }} [deps]
 * @returns {string[]}
 */
function buildExecutableCandidates(targetIde = null, deps = {}) {
  const platform = deps.platform || process.platform;
  const home = deps.home || os.homedir();
  const env = deps.env || process.env;
  const isIde = targetIde === 'ide';
  const pathApi = platform === 'win32' ? path.win32 : path;
  /** @type {string[]} */
  const candidates = [];

  if (platform === 'darwin') {
    const names = isIde ? ['Antigravity IDE.app'] : ['Antigravity.app'];
    const roots = ['/Applications', pathApi.join(home, 'Applications')];
    for (const root of roots) {
      for (const appName of names) {
        const base = pathApi.join(root, appName, 'Contents', 'MacOS');
        candidates.push(pathApi.join(base, isIde ? 'Antigravity IDE' : 'Antigravity'), pathApi.join(base, 'Electron'));
      }
    }
  } else if (platform === 'win32') {
    const localAppData = env.LOCALAPPDATA || '';
    const programFiles = env.ProgramFiles || 'C:\\Program Files';
    const programFilesX86 = env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    const programW6432 = env.ProgramW6432 || '';
    const folders = isIde ? ['Antigravity IDE', 'antigravity-ide', 'antigravity_ide'] : ['Antigravity'];
    const exes = isIde
      ? ['Antigravity IDE.exe', 'antigravity-ide.exe', 'antigravity_ide.exe', 'Antigravity.exe']
      : ['Antigravity.exe', 'antigravity.exe'];
    for (const folder of folders) {
      for (const exe of exes) {
        if (localAppData) {
          candidates.push(pathApi.join(localAppData, 'Programs', folder, exe));
          candidates.push(pathApi.join(localAppData, folder, exe));
        }
        candidates.push(pathApi.join(programFiles, folder, exe));
        candidates.push(pathApi.join(programFilesX86, folder, exe));
        if (programW6432) candidates.push(pathApi.join(programW6432, folder, exe));
      }
    }
    const pathVar = env.PATH || env.Path || '';
    const pathExes = isIde
      ? ['Antigravity IDE.exe', 'antigravity-ide.exe', 'antigravity_ide.exe']
      : ['Antigravity.exe', 'antigravity.exe'];
    for (const dir of String(pathVar).split(';').map((d) => d.trim()).filter(Boolean)) {
      for (const exe of pathExes) {
        const full = pathApi.join(dir, exe);
        if (!isIde && isAntigravityIdePath(full)) continue;
        if (isManagerOrToolsProcess('', full, '')) continue;
        candidates.push(full);
      }
    }
  } else {
    const names = isIde
      ? ['antigravity-ide', 'antigravity_ide', 'Antigravity IDE']
      : ['antigravity-app', 'antigravity', 'Antigravity'];
    if (!isIde) {
      candidates.push(
        '/opt/Antigravity/antigravity-app',
        '/opt/antigravity/antigravity-app',
        '/opt/Antigravity/antigravity'
      );
    }
    for (const name of names) {
      candidates.push(`/usr/bin/${name}`, `/usr/local/bin/${name}`, `/opt/${name}/${name}`);
    }
    const pathVar = env.PATH || '';
    for (const dir of String(pathVar).split(':').map((d) => d.trim()).filter(Boolean)) {
      for (const name of names) {
        const full = pathApi.join(dir, name);
        if (!isIde && isAntigravityIdePath(full)) continue;
        if (isManagerOrToolsProcess('', full, '')) continue;
        candidates.push(full);
      }
    }
  }
  return candidates;
}

/**
 * @param {string} filePath
 * @param {{ existsSync?: typeof fs.existsSync, statSync?: typeof fs.statSync }} [fsApi]
 * @returns {boolean}
 */
function isExistingFileSync(filePath, fsApi) {
  if (!filePath) return false;
  const api = fsApi || fs;
  if (fsApi && typeof fsApi.statSync !== 'function') {
    return Boolean(api.existsSync?.(filePath));
  }
  try {
    return Boolean(api.statSync?.(filePath).isFile());
  } catch (_) {
    return false;
  }
}

/**
 * @param {string} filePath
 * @param {{ existsSync?: typeof fs.existsSync, statSync?: typeof fs.statSync, promises?: { stat?: typeof fs.promises.stat } }} [fsApi]
 * @returns {Promise<boolean>}
 */
async function isExistingFileAsync(filePath, fsApi) {
  if (!filePath) return false;
  const api = fsApi || fs;
  if (fsApi && !fsApi.promises?.stat && !fsApi.statSync) {
    return Boolean(api.existsSync?.(filePath));
  }
  try {
    if (api.promises?.stat) {
      return (await api.promises.stat(filePath)).isFile();
    }
    if (api.statSync) {
      return api.statSync(filePath).isFile();
    }
    return Boolean(api.existsSync?.(filePath));
  } catch (_) {
    return false;
  }
}

/**
 * Build standard filesystem executable candidates for the official Antigravity CLI (`agy`).
 *
 * @param {{ platform?: NodeJS.Platform, home?: string, env?: NodeJS.ProcessEnv }} [deps]
 * @returns {string[]}
 */
function buildAgyCliCandidates(deps = {}) {
  const platform = deps.platform || process.platform;
  const home = deps.home || os.homedir();
  const env = deps.env || process.env;
  const pathApi = platform === 'win32' ? path.win32 : path.posix;
  /** @type {string[]} */
  const candidates = [];
  const seen = new Set();

  /** @param {string} candidate */
  const pushCandidate = (candidate) => {
    const clean = String(candidate || '').trim();
    if (!clean) return;
    if (isManagerOrToolsProcess('', clean, '')) return;
    const dedupeKey = platform === 'win32' ? clean.toLowerCase() : clean;
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    candidates.push(clean);
  };

  if (platform === 'win32') {
    const localAppData = String(env.LOCALAPPDATA || env.LocalAppData || '').trim();
    const userProfile = String(env.USERPROFILE || env.UserProfile || home || '').trim();
    const baseLocal = localAppData || (userProfile ? pathApi.join(userProfile, 'AppData', 'Local') : '');
    if (baseLocal) {
      pushCandidate(pathApi.join(baseLocal, 'agy', 'bin', 'agy.exe'));
      pushCandidate(pathApi.join(baseLocal, 'Programs', 'agy', 'agy.exe'));
    }
    if (userProfile) {
      pushCandidate(pathApi.join(userProfile, '.local', 'bin', 'agy.exe'));
      pushCandidate(pathApi.join(userProfile, '.gemini', 'bin', 'agy.exe'));
    }
    const pathVar = env.PATH || env.Path || '';
    for (const dir of String(pathVar).split(';').map((d) => d.trim().replace(/^"|"$/g, '')).filter(Boolean)) {
      pushCandidate(pathApi.join(dir, 'agy.exe'));
      pushCandidate(pathApi.join(dir, 'agy.cmd'));
    }
  } else {
    const effectiveHome = String(env.HOME || home || '').trim();
    if (effectiveHome) {
      pushCandidate(pathApi.join(effectiveHome, '.local', 'bin', 'agy'));
      pushCandidate(pathApi.join(effectiveHome, '.gemini', 'bin', 'agy'));
    }
    const pathVar = env.PATH || '';
    for (const dir of String(pathVar).split(':').map((d) => d.trim()).filter(Boolean)) {
      pushCandidate(pathApi.join(dir, 'agy'));
    }
    pushCandidate('/usr/local/bin/agy');
    pushCandidate('/opt/homebrew/bin/agy');
    pushCandidate('/usr/bin/agy');
  }
  return candidates;
}

/**
 * Locate the official `agy` CLI executable.
 *
 * @param {{
 *   platform?: NodeJS.Platform,
 *   home?: string,
 *   env?: NodeJS.ProcessEnv,
 *   customExecutablePaths?: { classic?: string, ide?: string, cli?: string },
 *   listProcesses?: () => ReturnType<typeof listProcesses>,
 *   execFileSync?: typeof execFileSync,
 *   fs?: { existsSync?: typeof fs.existsSync, statSync?: typeof fs.statSync }
 * }} [deps]
 * @returns {string | null}
 */
function getAgyCliExecutablePath(deps = {}) {
  const customCli = String(deps.customExecutablePaths?.cli || '').trim();
  if (customCli && isExistingFileSync(customCli, deps.fs)) {
    return customCli;
  }

  const procs = deps.listProcesses ? deps.listProcesses() : listProcesses(deps);
  for (const proc of procs) {
    if (classifyProcess(proc.name, proc.exePath, proc.argv0, proc.args) !== 'agy') continue;
    if (proc.exePath && isExistingFileSync(proc.exePath, deps.fs)) {
      return proc.exePath;
    }
  }

  const candidates = buildAgyCliCandidates(deps);
  for (const candidate of candidates) {
    if (isExistingFileSync(candidate, deps.fs)) {
      return candidate;
    }
  }
  return null;
}

/**
 * Async variant of `getAgyCliExecutablePath` avoiding main-thread process scans.
 *
 * @param {{
 *   platform?: NodeJS.Platform,
 *   home?: string,
 *   env?: NodeJS.ProcessEnv,
 *   customExecutablePaths?: { classic?: string, ide?: string, cli?: string },
 *   listProcesses?: () => ReturnType<typeof listProcesses> | Promise<ReturnType<typeof listProcesses>>,
 *   execFile?: typeof execFile,
 *   execFileSync?: typeof execFileSync,
 *   fs?: { existsSync?: typeof fs.existsSync, statSync?: typeof fs.statSync, promises?: { stat?: typeof fs.promises.stat } }
 * }} [deps]
 * @returns {Promise<string | null>}
 */
async function getAgyCliExecutablePathAsync(deps = {}) {
  const customCli = String(deps.customExecutablePaths?.cli || '').trim();
  if (customCli && await isExistingFileAsync(customCli, deps.fs)) {
    return customCli;
  }

  const procs = await listProcessesAsync(deps);
  for (const proc of procs) {
    if (classifyProcess(proc.name, proc.exePath, proc.argv0, proc.args) !== 'agy') continue;
    if (proc.exePath && await isExistingFileAsync(proc.exePath, deps.fs)) {
      return proc.exePath;
    }
  }

  const candidates = buildAgyCliCandidates(deps);
  for (const candidate of candidates) {
    if (await isExistingFileAsync(candidate, deps.fs)) {
      return candidate;
    }
  }
  return null;
}

/**
 * @param {string | null} [targetIde]
 * @param {{
 *   platform?: NodeJS.Platform,
 *   home?: string,
 *   env?: NodeJS.ProcessEnv,
 *   customExecutablePaths?: { classic?: string, ide?: string, cli?: string },
 *   listProcesses?: () => ReturnType<typeof listProcesses>,
 *   execFileSync?: typeof execFileSync,
 *   fs?: Pick<typeof fs, 'existsSync'>
 * }} [deps]
 * @returns {string | null}
 */
function getAntigravityExecutablePath(targetIde = null, deps = {}) {
  const existsSync = deps.fs?.existsSync || fs.existsSync;
  const custom = targetIde === 'ide' ? deps.customExecutablePaths?.ide : deps.customExecutablePaths?.classic;
  if (custom && existsSync(custom)) return custom;

  const procs = deps.listProcesses ? deps.listProcesses() : listProcesses(deps);
  const running = getRunningInstances(targetIde, procs);
  const mainRunning = running.filter((p) => !isHelperProcess(p.name, p.args, p.exePath));
  for (const proc of [...mainRunning, ...running]) {
    if (proc.exePath && !isHelperProcess(proc.name, '', proc.exePath) && existsSync(proc.exePath)) {
      return proc.exePath;
    }
  }

  const platform = deps.platform || process.platform;
  const candidates = buildExecutableCandidates(targetIde, deps);
  const found = candidates.find((p) => existsSync(p));
  if (found) return found;
  if (platform === 'win32') {
    return detectWindowsRegistryExecutable(targetIde, deps);
  }
  return null;
}

/**
 * Async variant of `getAntigravityExecutablePath` avoiding main-thread process/registry spawns.
 *
 * @param {string | null} [targetIde]
 * @param {{
 *   platform?: NodeJS.Platform,
 *   home?: string,
 *   env?: NodeJS.ProcessEnv,
 *   customExecutablePaths?: { classic?: string, ide?: string, cli?: string },
 *   listProcesses?: () => ReturnType<typeof listProcesses> | Promise<ReturnType<typeof listProcesses>>,
 *   execFile?: typeof execFile,
 *   execFileSync?: typeof execFileSync,
 *   fs?: Pick<typeof fs, 'existsSync'>
 * }} [deps]
 * @returns {Promise<string | null>}
 */
async function getAntigravityExecutablePathAsync(targetIde = null, deps = {}) {
  const existsSync = deps.fs?.existsSync || fs.existsSync;
  const custom = targetIde === 'ide' ? deps.customExecutablePaths?.ide : deps.customExecutablePaths?.classic;
  if (custom && existsSync(custom)) return custom;

  const procs = await listProcessesAsync(deps);
  const running = getRunningInstances(targetIde, procs);
  const mainRunning = running.filter((p) => !isHelperProcess(p.name, p.args, p.exePath));
  for (const proc of [...mainRunning, ...running]) {
    if (proc.exePath && !isHelperProcess(proc.name, '', proc.exePath) && existsSync(proc.exePath)) {
      return proc.exePath;
    }
  }

  const platform = deps.platform || process.platform;
  const candidates = buildExecutableCandidates(targetIde, deps);
  const found = candidates.find((p) => existsSync(p));
  if (found) return found;
  if (platform === 'win32') {
    return await detectWindowsRegistryExecutableAsync(targetIde, deps);
  }
  return null;
}

/**
 * @param {any} parsed
 * @param {boolean} isProductJson
 * @returns {string | null}
 */
function extractManifestVersion(parsed, isProductJson) {
  const candidates = isProductJson
    ? [parsed?.antigravityVersion, parsed?.ideVersion, parsed?.applicationVersion, parsed?.version]
    : [parsed?.version];
  for (const raw of candidates) {
    const ver = String(raw || '').trim();
    if (/^\d+\.\d+/.test(ver)) return ver;
  }
  return null;
}

/**
 * Return Electron's unpatched `original-fs` when running inside Electron so reading external
 * `.asar` archives never registers a permanent handle inside Electron's `asar::GetOrCreateArchive`
 * cache (which otherwise blocks Antigravity's Windows installer from overwriting `app.asar`).
 *
 * @returns {typeof fs}
 */
let cachedUnpatchedFs = /** @type {typeof fs | null} */ (null);
function getUnpatchedFs() {
  if (cachedUnpatchedFs) return cachedUnpatchedFs;
  if (process.versions?.electron) {
    try {
      cachedUnpatchedFs = /** @type {typeof fs} */ (require('original-fs'));
      return cachedUnpatchedFs;
    } catch (_) {}
  }
  cachedUnpatchedFs = fs;
  return cachedUnpatchedFs;
}

/**
 * Read a top-level JSON entry (`product.json` / `package.json`) directly from an Electron
 * `app.asar` Chromium Pickle header via unpatched raw file descriptors so version detection works
 * both inside Electron and under plain Node.js without leaving an ASAR archive handle cached.
 *
 * @param {string} asarPath
 * @param {string} entryName
 * @param {typeof fs} [rawFs]
 * @returns {any | null}
 */
function readJsonFromAsarFileSync(asarPath, entryName, rawFs = getUnpatchedFs()) {
  let fd = -1;
  try {
    fd = rawFs.openSync(asarPath, 'r');
    const pre = Buffer.alloc(16);
    if (rawFs.readSync(fd, pre, 0, 16, 0) < 16) return null;
    const headerSize = pre.readUInt32LE(4);
    const jsonByteLen = pre.readUInt32LE(12);
    if (headerSize <= 0 || jsonByteLen <= 0 || jsonByteLen > 16 * 1024 * 1024 || jsonByteLen > headerSize) {
      return null;
    }
    const headerBuf = Buffer.alloc(jsonByteLen);
    if (rawFs.readSync(fd, headerBuf, 0, jsonByteLen, 16) < jsonByteLen) return null;
    const index = JSON.parse(headerBuf.toString('utf8'));
    const entry = index?.files?.[entryName];
    if (!entry || typeof entry !== 'object') return null;
    if (entry.unpacked === true) {
      const unpackedPath = path.join(`${asarPath}.unpacked`, entryName);
      if (!rawFs.existsSync(unpackedPath)) return null;
      return JSON.parse(rawFs.readFileSync(unpackedPath, 'utf8'));
    }
    const offset = Number(entry.offset);
    const size = Number(entry.size);
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(size) || size <= 0 || size > 1024 * 1024) {
      return null;
    }
    const contentBuf = Buffer.alloc(size);
    const dataOffset = 8 + headerSize + offset;
    if (rawFs.readSync(fd, contentBuf, 0, size, dataOffset) < size) return null;
    return JSON.parse(contentBuf.toString('utf8'));
  } catch (_) {
    return null;
  } finally {
    if (fd >= 0) {
      try { rawFs.closeSync(fd); } catch (_) {}
    }
  }
}

/**
 * Async variant of `readJsonFromAsarFileSync`.
 *
 * @param {string} asarPath
 * @param {string} entryName
 * @param {typeof fs} [rawFs]
 * @returns {Promise<any | null>}
 */
async function readJsonFromAsarFileAsync(asarPath, entryName, rawFs = getUnpatchedFs()) {
  /** @type {import('node:fs').promises.FileHandle | null} */
  let handle = null;
  try {
    handle = await rawFs.promises.open(asarPath, 'r');
    const pre = Buffer.alloc(16);
    const preRead = await handle.read(pre, 0, 16, 0);
    if (preRead.bytesRead < 16) return null;
    const headerSize = pre.readUInt32LE(4);
    const jsonByteLen = pre.readUInt32LE(12);
    if (headerSize <= 0 || jsonByteLen <= 0 || jsonByteLen > 16 * 1024 * 1024 || jsonByteLen > headerSize) {
      return null;
    }
    const headerBuf = Buffer.alloc(jsonByteLen);
    const headerRead = await handle.read(headerBuf, 0, jsonByteLen, 16);
    if (headerRead.bytesRead < jsonByteLen) return null;
    const index = JSON.parse(headerBuf.toString('utf8'));
    const entry = index?.files?.[entryName];
    if (!entry || typeof entry !== 'object') return null;
    if (entry.unpacked === true) {
      const unpackedPath = path.join(`${asarPath}.unpacked`, entryName);
      return JSON.parse(await rawFs.promises.readFile(unpackedPath, 'utf8'));
    }
    const offset = Number(entry.offset);
    const size = Number(entry.size);
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(size) || size <= 0 || size > 1024 * 1024) {
      return null;
    }
    const contentBuf = Buffer.alloc(size);
    const contentRead = await handle.read(contentBuf, 0, size, 8 + headerSize + offset);
    if (contentRead.bytesRead < size) return null;
    return JSON.parse(contentBuf.toString('utf8'));
  } catch (_) {
    return null;
  } finally {
    if (handle) {
      try { await handle.close(); } catch (_) {}
    }
  }
}

/**
 * Read multiple top-level JSON entries from an Electron `app.asar` header in one open/parse.
 *
 * @param {string} asarPath
 * @param {string[]} entryNames
 * @param {typeof fs} [rawFs]
 * @returns {Record<string, any>}
 */
function readJsonEntriesFromAsarFileSync(asarPath, entryNames, rawFs = getUnpatchedFs()) {
  /** @type {Record<string, any>} */
  const out = {};
  let fd = -1;
  try {
    fd = rawFs.openSync(asarPath, 'r');
    const pre = Buffer.alloc(16);
    if (rawFs.readSync(fd, pre, 0, 16, 0) < 16) return out;
    const headerSize = pre.readUInt32LE(4);
    const jsonByteLen = pre.readUInt32LE(12);
    if (headerSize <= 0 || jsonByteLen <= 0 || jsonByteLen > 16 * 1024 * 1024 || jsonByteLen > headerSize) {
      return out;
    }
    const headerBuf = Buffer.alloc(jsonByteLen);
    if (rawFs.readSync(fd, headerBuf, 0, jsonByteLen, 16) < jsonByteLen) return out;
    const index = JSON.parse(headerBuf.toString('utf8'));
    for (const entryName of entryNames) {
      try {
        const entry = index?.files?.[entryName];
        if (!entry || typeof entry !== 'object') continue;
        if (entry.unpacked === true) {
          const unpackedPath = path.join(`${asarPath}.unpacked`, entryName);
          if (rawFs.existsSync(unpackedPath)) {
            out[entryName] = JSON.parse(rawFs.readFileSync(unpackedPath, 'utf8'));
          }
          continue;
        }
        const offset = Number(entry.offset);
        const size = Number(entry.size);
        if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(size) || size <= 0 || size > 1024 * 1024) {
          continue;
        }
        const contentBuf = Buffer.alloc(size);
        const dataOffset = 8 + headerSize + offset;
        if (rawFs.readSync(fd, contentBuf, 0, size, dataOffset) === size) {
          out[entryName] = JSON.parse(contentBuf.toString('utf8'));
        }
      } catch (_) {}
    }
    return out;
  } catch (_) {
    return out;
  } finally {
    if (fd >= 0) {
      try { rawFs.closeSync(fd); } catch (_) {}
    }
  }
}

/**
 * Async variant of `readJsonEntriesFromAsarFileSync`.
 *
 * @param {string} asarPath
 * @param {string[]} entryNames
 * @param {typeof fs} [rawFs]
 * @returns {Promise<Record<string, any>>}
 */
async function readJsonEntriesFromAsarFileAsync(asarPath, entryNames, rawFs = getUnpatchedFs()) {
  /** @type {Record<string, any>} */
  const out = {};
  /** @type {import('node:fs').promises.FileHandle | null} */
  let handle = null;
  try {
    handle = await rawFs.promises.open(asarPath, 'r');
    const pre = Buffer.alloc(16);
    const preRead = await handle.read(pre, 0, 16, 0);
    if (preRead.bytesRead < 16) return out;
    const headerSize = pre.readUInt32LE(4);
    const jsonByteLen = pre.readUInt32LE(12);
    if (headerSize <= 0 || jsonByteLen <= 0 || jsonByteLen > 16 * 1024 * 1024 || jsonByteLen > headerSize) {
      return out;
    }
    const headerBuf = Buffer.alloc(jsonByteLen);
    const headerRead = await handle.read(headerBuf, 0, jsonByteLen, 16);
    if (headerRead.bytesRead < jsonByteLen) return out;
    const index = JSON.parse(headerBuf.toString('utf8'));
    for (const entryName of entryNames) {
      try {
        const entry = index?.files?.[entryName];
        if (!entry || typeof entry !== 'object') continue;
        if (entry.unpacked === true) {
          const unpackedPath = path.join(`${asarPath}.unpacked`, entryName);
          out[entryName] = JSON.parse(await rawFs.promises.readFile(unpackedPath, 'utf8'));
          continue;
        }
        const offset = Number(entry.offset);
        const size = Number(entry.size);
        if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(size) || size <= 0 || size > 1024 * 1024) {
          continue;
        }
        const contentBuf = Buffer.alloc(size);
        const contentRead = await handle.read(contentBuf, 0, size, 8 + headerSize + offset);
        if (contentRead.bytesRead === size) {
          out[entryName] = JSON.parse(contentBuf.toString('utf8'));
        }
      } catch (_) {}
    }
    return out;
  } catch (_) {
    return out;
  } finally {
    if (handle) {
      try { await handle.close(); } catch (_) {}
    }
  }
}

/** @type {Map<string, { mtimeMs: number, size: number, version: string | null }>} */
const antigravityVersionCache = new Map();

/** @param {string} exePath @param {typeof fs} rawFs */
function statVersionTarget(exePath, rawFs) {
  const baseDir = path.dirname(exePath);
  const candidates = [
    path.resolve(baseDir, 'resources', 'app.asar'),
    path.resolve(baseDir, '..', 'Resources', 'app.asar'),
    exePath
  ];
  for (const target of candidates) {
    try {
      const stat = rawFs.statSync(target);
      return { mtimeMs: stat.mtimeMs, size: stat.size };
    } catch (_) {}
  }
  return null;
}

/**
 * @param {string | null} exePath
 * @param {{ fs?: typeof fs, rawFs?: typeof fs }} [deps]
 * @returns {string | null}
 */
function detectAntigravityVersion(exePath, deps = {}) {
  if (!exePath) return null;
  const fsApi = deps.fs || fs;
  const rawFs = deps.rawFs || getUnpatchedFs();
  const canCache = !deps.fs && !deps.rawFs;
  const stat = canCache ? statVersionTarget(exePath, rawFs) : null;
  if (canCache && stat) {
    const cached = antigravityVersionCache.get(exePath);
    if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
      return cached.version;
    }
  }
  const baseDir = path.dirname(exePath);
  // Keep plain directories strictly separate from `app.asar`: accessing `.../app.asar/package.json`
  // through Electron's patched `node:fs` leaks a permanent OS file lock on Antigravity's `app.asar`.
  const dirs = [
    baseDir,
    path.resolve(baseDir, '..'),
    path.resolve(baseDir, '..', 'Resources', 'app'),
    path.resolve(baseDir, 'resources', 'app')
  ];
  const asarFiles = [
    path.resolve(baseDir, '..', 'Resources', 'app.asar'),
    path.resolve(baseDir, 'resources', 'app.asar')
  ];
  /** @param {string | null} ver */
  const finish = (ver) => {
    if (canCache && stat) {
      antigravityVersionCache.set(exePath, { mtimeMs: stat.mtimeMs, size: stat.size, version: ver });
    }
    return ver;
  };
  for (const dir of dirs) {
    const productPath = path.join(dir, 'product.json');
    try {
      if (fsApi.existsSync(productPath)) {
        const ver = extractManifestVersion(JSON.parse(fsApi.readFileSync(productPath, 'utf8')), true);
        if (ver) return finish(ver);
      }
    } catch (_) {}
  }
  const asarManifests = asarFiles.map((asarPath) => readJsonEntriesFromAsarFileSync(asarPath, ['product.json', 'package.json'], rawFs));
  for (const entries of asarManifests) {
    const ver = entries['product.json'] ? extractManifestVersion(entries['product.json'], true) : null;
    if (ver) return finish(ver);
  }
  for (const dir of dirs) {
    const pkgPath = path.join(dir, 'package.json');
    try {
      if (fsApi.existsSync(pkgPath)) {
        const ver = extractManifestVersion(JSON.parse(fsApi.readFileSync(pkgPath, 'utf8')), false);
        if (ver) return finish(ver);
      }
    } catch (_) {}
  }
  for (const entries of asarManifests) {
    const ver = entries['package.json'] ? extractManifestVersion(entries['package.json'], false) : null;
    if (ver) return finish(ver);
  }
  return finish(null);
}

/**
 * @param {string | null} exePath
 * @param {{ fs?: typeof fs, rawFs?: typeof fs }} [deps]
 * @returns {Promise<string | null>}
 */
async function detectAntigravityVersionAsync(exePath, deps = {}) {
  if (!exePath) return null;
  const fsApi = deps.fs || fs;
  const rawFs = deps.rawFs || getUnpatchedFs();
  const canCache = !deps.fs && !deps.rawFs;
  const stat = canCache ? statVersionTarget(exePath, rawFs) : null;
  if (canCache && stat) {
    const cached = antigravityVersionCache.get(exePath);
    if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
      return cached.version;
    }
  }
  const baseDir = path.dirname(exePath);
  const dirs = [
    baseDir,
    path.resolve(baseDir, '..'),
    path.resolve(baseDir, '..', 'Resources', 'app'),
    path.resolve(baseDir, 'resources', 'app')
  ];
  const asarFiles = [
    path.resolve(baseDir, '..', 'Resources', 'app.asar'),
    path.resolve(baseDir, 'resources', 'app.asar')
  ];
  /** @param {string | null} ver */
  const finish = (ver) => {
    if (canCache && stat) {
      antigravityVersionCache.set(exePath, { mtimeMs: stat.mtimeMs, size: stat.size, version: ver });
    }
    return ver;
  };
  for (const dir of dirs) {
    const productPath = path.join(dir, 'product.json');
    try {
      const ver = extractManifestVersion(JSON.parse(await fsApi.promises.readFile(productPath, 'utf8')), true);
      if (ver) return finish(ver);
    } catch (_) {}
  }
  const asarManifests = [];
  for (const asarPath of asarFiles) {
    const entries = await readJsonEntriesFromAsarFileAsync(asarPath, ['product.json', 'package.json'], rawFs);
    asarManifests.push(entries);
    const ver = entries['product.json'] ? extractManifestVersion(entries['product.json'], true) : null;
    if (ver) return finish(ver);
  }
  for (const dir of dirs) {
    const pkgPath = path.join(dir, 'package.json');
    try {
      const ver = extractManifestVersion(JSON.parse(await fsApi.promises.readFile(pkgPath, 'utf8')), false);
      if (ver) return finish(ver);
    } catch (_) {}
  }
  for (const entries of asarManifests) {
    const ver = entries['package.json'] ? extractManifestVersion(entries['package.json'], false) : null;
    if (ver) return finish(ver);
  }
  return finish(null);
}

/**
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
function compareSemver(a, b) {
  const pa = String(a || '').split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = String(b || '').split('.').map((n) => Number.parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va !== vb) return va > vb ? 1 : -1;
  }
  return 0;
}

/**
 * @param {number} pid
 * @param {boolean} [force]
 */
function terminatePid(pid, force = false) {
  try {
    if (process.platform === 'win32') {
      execFileSync('taskkill', [...(force ? ['/F'] : []), '/T', '/PID', String(pid)], {
        timeout: 5000,
        windowsHide: true,
        stdio: 'ignore'
      });
    } else {
      process.kill(pid, force ? 'SIGKILL' : 'SIGTERM');
    }
    return true;
  } catch (_) {
    return false;
  }
}

/**
 * @param {number} pid
 * @param {boolean} [force]
 * @param {{ platform?: NodeJS.Platform, execFile?: typeof execFile }} [deps]
 * @returns {Promise<boolean>}
 */
async function terminatePidAsync(pid, force = false, deps = {}) {
  const platform = deps.platform || process.platform;
  const execAsyncFn = deps.execFile || execFile;
  try {
    if (platform === 'win32') {
      await new Promise((resolve, reject) => {
        execAsyncFn('taskkill', [...(force ? ['/F'] : []), '/T', '/PID', String(pid)], {
          timeout: 5000,
          windowsHide: true
        }, (err) => (err ? reject(err) : resolve(undefined)));
      });
    } else {
      process.kill(pid, force ? 'SIGKILL' : 'SIGTERM');
    }
    return true;
  } catch (_) {
    return false;
  }
}

/**
 * @param {{ name: string, exePath: string, argv0: string, args: string }} proc
 * @param {string | null} targetIde
 */
function matchesLanguageServerTarget(proc, targetIde) {
  if (classifyProcess(proc.name, proc.exePath, proc.argv0, proc.args) !== 'language_server') return false;
  if (targetIde === 'all') return true;
  const argsL = String(proc.args || '').toLowerCase();
  const exeL = String(proc.exePath || '').toLowerCase();
  // Exclude standalone `agy` CLI language servers from Classic/IDE desktop targets.
  if (
    /(?:^|\s)--subclient_type(?:=|\s+)cli(?:\s|$)/.test(argsL)
    || /(?:^|\s)--app_data_dir(?:=|\s+)(?:"|')?antigravity[-_]cli(?:"|')?(?:\s|$)/.test(argsL)
    || /[\\/]antigravity[-_]cli[\\/]/.test(exeL)
  ) {
    return false;
  }
  const wantIde = targetIde === 'ide';
  const isIdeServer = isAntigravityIdeStr(proc.exePath) || isAntigravityIdeStr(proc.args);
  return wantIde === isIdeServer;
}

/**
 * Return PIDs of running language_server processes for the specified target (`classic`/`null` vs `ide`).
 *
 * @param {string | null} [targetIde]
 * @param {{ platform?: NodeJS.Platform, execFileSync?: typeof execFileSync, listProcesses?: () => ReturnType<typeof listProcesses> }} [deps]
 * @returns {number[]}
 */
function getLanguageServerPids(targetIde = null, deps = {}) {
  const procs = deps.listProcesses ? deps.listProcesses() : listProcesses(deps);
  return procs.filter((p) => matchesLanguageServerTarget(p, targetIde)).map((p) => p.pid);
}

/**
 * Detect whether the target's running `language_server` receives its host bridge token
 * over stdin (`--read_host_bridge_token_from_stdin`, Antigravity 2.x desktop), where
 * killing only `language_server` leaves the Electron host's cached OAuth bridge stale.
 *
 * @param {string | null} [targetIde]
 * @param {{ platform?: NodeJS.Platform, execFileSync?: typeof execFileSync, listProcesses?: () => ReturnType<typeof listProcesses> }} [deps]
 * @returns {boolean}
 */
function hasStdinBridgeLanguageServer(targetIde = null, deps = {}) {
  const procs = deps.listProcesses ? deps.listProcesses() : listProcesses(deps);
  return procs.some((p) => (
    matchesLanguageServerTarget(p, targetIde)
    && String(p.args || '').toLowerCase().includes('--read_host_bridge_token_from_stdin')
  ));
}

/**
 * @param {string | null} targetIde
 * @param {{ platform?: NodeJS.Platform, execFileSync?: typeof execFileSync, listProcesses?: () => ReturnType<typeof listProcesses>, terminatePid?: (pid: number, force?: boolean) => boolean }} [deps]
 */
function killLanguageServer(targetIde = null, deps = {}) {
  const procs = deps.listProcesses ? deps.listProcesses() : listProcesses(deps);
  const killFn = deps.terminatePid || terminatePid;
  let killed = 0;
  for (const p of procs) {
    if (!matchesLanguageServerTarget(p, targetIde)) continue;
    if (killFn(p.pid, true)) killed += 1;
  }
  return killed;
}

/**
 * @param {string | null} [targetIde]
 * @param {{
 *   platform?: NodeJS.Platform,
 *   execFile?: typeof execFile,
 *   execFileSync?: typeof execFileSync,
 *   listProcesses?: () => ReturnType<typeof listProcesses> | Promise<ReturnType<typeof listProcesses>>,
 *   terminatePid?: (pid: number, force?: boolean) => boolean | Promise<boolean>
 * }} [deps]
 */
async function killLanguageServerAsync(targetIde = null, deps = {}) {
  const procs = await listProcessesAsync(deps);
  const killFn = deps.terminatePid
    ? (/** @type {number} */ pid, /** @type {boolean | undefined} */ force) => Promise.resolve(deps.terminatePid?.(pid, force))
    : (/** @type {number} */ pid, /** @type {boolean | undefined} */ force) => terminatePidAsync(pid, force, deps);
  let killed = 0;
  for (const p of procs) {
    if (!matchesLanguageServerTarget(p, targetIde)) continue;
    if (await killFn(p.pid, true)) killed += 1;
  }
  return killed;
}

/**
 * @param {{ platform?: NodeJS.Platform, execFileSync?: typeof execFileSync, listProcesses?: () => ReturnType<typeof listProcesses>, terminatePid?: (pid: number, force?: boolean) => boolean }} [deps]
 */
function killAcpServers(deps = {}) {
  const procs = deps.listProcesses ? deps.listProcesses() : listProcesses(deps);
  const killFn = deps.terminatePid || terminatePid;
  let killed = 0;
  for (const p of procs) {
    if (classifyProcess(p.name, p.exePath, p.argv0, p.args) === 'acp_server') {
      if (killFn(p.pid, true)) killed += 1;
    }
  }
  return killed;
}

/**
 * @param {{
 *   platform?: NodeJS.Platform,
 *   execFile?: typeof execFile,
 *   execFileSync?: typeof execFileSync,
 *   listProcesses?: () => ReturnType<typeof listProcesses> | Promise<ReturnType<typeof listProcesses>>,
 *   terminatePid?: (pid: number, force?: boolean) => boolean | Promise<boolean>
 * }} [deps]
 */
async function killAcpServersAsync(deps = {}) {
  const procs = await listProcessesAsync(deps);
  const killFn = deps.terminatePid
    ? (/** @type {number} */ pid, /** @type {boolean | undefined} */ force) => Promise.resolve(deps.terminatePid?.(pid, force))
    : (/** @type {number} */ pid, /** @type {boolean | undefined} */ force) => terminatePidAsync(pid, force, deps);
  let killed = 0;
  for (const p of procs) {
    if (classifyProcess(p.name, p.exePath, p.argv0, p.args) === 'acp_server') {
      if (await killFn(p.pid, true)) killed += 1;
    }
  }
  return killed;
}

/**
 * @param {string | null} targetIde
 * @param {number} [timeoutMs]
 * @param {{
 *   platform?: NodeJS.Platform,
 *   execFile?: typeof execFile,
 *   execFileSync?: typeof execFileSync,
 *   listProcesses?: () => ReturnType<typeof listProcesses> | Promise<ReturnType<typeof listProcesses>>,
 *   sleep?: (ms: number) => Promise<void>,
 *   excludePids?: number[] | Set<number>
 * }} [deps]
 */
async function waitForLanguageServerRespawn(targetIde = null, timeoutMs = 15_000, deps = {}) {
  const sleepFn = deps.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const deadline = Date.now() + timeoutMs;
  const excluded = deps.excludePids instanceof Set
    ? deps.excludePids
    : new Set(Array.isArray(deps.excludePids) ? deps.excludePids : []);
  let attempt = 0;
  while (Date.now() < deadline) {
    const procs = await listProcessesAsync(deps);
    const alive = procs.some((p) => !excluded.has(p.pid) && matchesLanguageServerTarget(p, targetIde));
    if (alive) return true;
    const delayMs = Math.min(500, 150 + attempt * 100);
    attempt += 1;
    await sleepFn(delayMs);
  }
  return false;
}

/**
 * Build a stable `(pid, startTime)` signature string for PID-reuse detection.
 *
 * @param {{ pid?: number, startTime?: number } | null | undefined} proc
 * @returns {string}
 */
function processSignature(proc) {
  const pid = Number(proc?.pid || 0);
  const startTime = Number(proc?.startTime || 0);
  if (!Number.isSafeInteger(pid) || pid <= 0) return '';
  return `${pid}:${Number.isFinite(startTime) && startTime > 0 ? Math.trunc(startTime) : 0}`;
}

/**
 * Normalize an install or user-data directory path for comparison across platforms.
 *
 * @param {string | null | undefined} rawPath
 * @param {NodeJS.Platform} [platform]
 * @returns {string}
 */
function normalizeInstancePath(rawPath, platform = process.platform) {
  const trimmed = String(rawPath || '').trim();
  if (!trimmed) return '';
  const pathApi = platform === 'win32' ? path.win32 : path;
  const normalized = pathApi.normalize(trimmed).replace(/[\\/]+$/, '');
  return platform === 'win32' ? normalized.toLowerCase() : normalized;
}

/**
 * Resolve the root install directory from an Antigravity or `language_server` executable path.
 *
 * @param {string | null | undefined} exePath
 * @param {NodeJS.Platform} [platform]
 * @returns {string}
 */
function deriveInstallRoot(exePath, platform = process.platform) {
  const norm = normalizeInstancePath(exePath, platform);
  if (!norm) return '';
  const pathApi = platform === 'win32' ? path.win32 : path;
  const lower = norm.toLowerCase();
  for (const marker of [
    `${pathApi.sep}resources${pathApi.sep}app${pathApi.sep}extensions${pathApi.sep}`,
    `${pathApi.sep}resources${pathApi.sep}bin${pathApi.sep}`,
    `${pathApi.sep}resources${pathApi.sep}`,
    `${pathApi.sep}contents${pathApi.sep}resources${pathApi.sep}`,
    `${pathApi.sep}contents${pathApi.sep}macos${pathApi.sep}`
  ]) {
    const idx = lower.indexOf(marker);
    if (idx > 0) return norm.slice(0, idx);
  }
  return pathApi.dirname(norm);
}

/**
 * Resolve the platform's canonical default Electron `--user-data-dir` path(s) for Classic or IDE desktop.
 *
 * @param {string | null} [targetIde]
 * @param {{ platform?: NodeJS.Platform, home?: string, env?: NodeJS.ProcessEnv }} [deps]
 * @returns {string[]}
 */
function getDefaultDesktopUserDataDirs(targetIde = null, deps = {}) {
  const platform = deps.platform || process.platform;
  const env = deps.env || process.env;
  const pathApi = platform === 'win32' ? path.win32 : path;
  const isIde = targetIde === 'ide';
  const folderNames = isIde
    ? ['Antigravity IDE', 'antigravity-ide', 'AntigravityIDE', 'antigravity_ide']
    : (platform === 'linux' ? ['Antigravity', 'antigravity'] : ['Antigravity']);

  if (platform === 'win32') {
    const appData = String(env.APPDATA || '').trim();
    const home = deps.home || String(env.USERPROFILE || env.UserProfile || env.HOME || '').trim() || (!deps.env ? os.homedir() : '');
    const base = appData || (home ? pathApi.join(home, 'AppData', 'Roaming') : '');
    return base ? folderNames.map((name) => pathApi.join(base, name)) : [];
  }

  const home = deps.home || String(env.HOME || '').trim() || os.homedir();
  if (platform === 'darwin') {
    return home ? folderNames.map((name) => pathApi.join(home, 'Library', 'Application Support', name)) : [];
  }

  const xdgConfig = String(env.XDG_CONFIG_HOME || '').trim() || (home ? pathApi.join(home, '.config') : '');
  return xdgConfig ? folderNames.map((name) => pathApi.join(xdgConfig, name)) : [];
}

/**
 * Group running desktop processes into distinct desktop instances (`mainProc`, owned helpers,
 * owned `language_server` processes, `userDataDir`, `exePath`, and `(pid, startTime)` signatures).
 *
 * @param {string | null} [targetIde]
 * @param {ReturnType<typeof listProcesses>} [procs]
 * @param {{ platform?: NodeJS.Platform }} [opts]
 */
function describeDesktopInstances(targetIde = null, procs = listProcesses(), opts = {}) {
  const platform = opts.platform || process.platform;
  const byPid = new Map(procs.map((p) => [p.pid, p]));
  const mains = getMainRunningInstances(targetIde, procs, { platform });
  const mainPidSet = new Set(mains.map((m) => m.pid));
  const runningAppProcs = getRunningInstances(targetIde, procs);
  const targetLsProcs = procs.filter((p) => matchesLanguageServerTarget(p, targetIde));

  /**
   * Walk `ppid` chain (bounded against cycles and PID reuse) to find the owning main GUI process PID.
   * @param {{ pid: number, ppid?: number, startTime?: number }} proc
   * @returns {number}
   */
  const findOwningMainPid = (proc) => {
    /** @type {{ pid: number, ppid?: number, startTime?: number } | undefined} */
    let cursor = proc;
    const visited = new Set([proc.pid]);
    for (let depth = 0; depth < 24 && cursor; depth += 1) {
      const ppid = Number(cursor.ppid || 0);
      if (!Number.isSafeInteger(ppid) || ppid <= 0 || visited.has(ppid)) break;
      const parent = byPid.get(ppid);
      if (parent && !isValidParentLink(cursor, parent)) break;
      if (mainPidSet.has(ppid)) return ppid;
      visited.add(ppid);
      cursor = parent;
    }
    return 0;
  };

  /** @type {Map<number, {
   *   mainProc: ReturnType<typeof listProcesses>[number],
   *   mainPid: number,
   *   mainStartTime: number,
   *   mainSignature: string,
   *   exePath: string,
   *   realExePath: string,
   *   installRoot: string,
   *   userDataDir: string | null,
   *   normalizedUserDataDir: string,
   *   helperProcs: ReturnType<typeof listProcesses>,
   *   lsProcs: ReturnType<typeof listProcesses>,
   *   allPids: Set<number>,
   *   ownedSignatures: Map<number, number>
   * }>} */
  const instancesByMain = new Map();

  for (const m of mains) {
    const udir = chromiumUserDataDir(m.args) || null;
    const realExe = String(m.realExePath || m.exePath || '');
    const ownedSignatures = new Map([[m.pid, Number(m.startTime || 0)]]);
    instancesByMain.set(m.pid, {
      mainProc: m,
      mainPid: m.pid,
      mainStartTime: Number(m.startTime || 0),
      mainSignature: processSignature(m),
      exePath: m.exePath,
      realExePath: realExe,
      installRoot: deriveInstallRoot(realExe || m.exePath, platform),
      userDataDir: udir,
      normalizedUserDataDir: normalizeInstancePath(udir, platform),
      helperProcs: [],
      lsProcs: [],
      allPids: new Set([m.pid]),
      ownedSignatures
    });
  }

  // Pass 1: assign helper GUI processes with a direct ppid ancestry link to their owning main instance
  /** @type {ReturnType<typeof listProcesses>} */
  const unlinkedHelpers = [];
  for (const proc of runningAppProcs) {
    if (mainPidSet.has(proc.pid)) continue;
    const ownerPid = findOwningMainPid(proc);
    const inst = ownerPid ? instancesByMain.get(ownerPid) : null;
    if (inst) {
      inst.helperProcs.push(proc);
      inst.allPids.add(proc.pid);
      inst.ownedSignatures.set(proc.pid, Number(proc.startTime || 0));
    } else {
      unlinkedHelpers.push(proc);
    }
  }

  // Inherit Chromium/Electron's effective `--user-data-dir` from directly owned GPU/renderer/utility
  // helpers when the main launcher process was started with the default profile (no explicit flag).
  for (const inst of instancesByMain.values()) {
    if (inst.userDataDir) continue;
    /** @type {Map<string, string>} */
    const helperDirs = new Map();
    for (const helper of inst.helperProcs) {
      const rawDir = chromiumUserDataDir(helper.args);
      if (!rawDir) continue;
      const normDir = normalizeInstancePath(rawDir, platform);
      if (normDir && !helperDirs.has(normDir)) {
        helperDirs.set(normDir, rawDir);
      }
    }
    if (helperDirs.size === 1) {
      const [[normDir, rawDir]] = [...helperDirs.entries()];
      inst.userDataDir = rawDir;
      inst.normalizedUserDataDir = normDir;
    }
  }

  // Pass 2: assign any remaining reparented/unlinked helper processes using the resolved userDataDir
  for (const proc of unlinkedHelpers) {
    let ownerPid = 0;
    if (instancesByMain.size === 1) {
      const only = [...instancesByMain.values()][0];
      const procUdir = normalizeInstancePath(chromiumUserDataDir(proc.args), platform);
      if (!procUdir || !only.normalizedUserDataDir || procUdir === only.normalizedUserDataDir) {
        ownerPid = only.mainPid;
      }
    } else if (instancesByMain.size > 1) {
      const procUdir = normalizeInstancePath(chromiumUserDataDir(proc.args), platform);
      if (procUdir) {
        const matched = [...instancesByMain.values()].filter((inst) => inst.normalizedUserDataDir === procUdir);
        if (matched.length === 1) ownerPid = matched[0].mainPid;
      }
    }
    const inst = ownerPid ? instancesByMain.get(ownerPid) : null;
    if (inst) {
      inst.helperProcs.push(proc);
      inst.allPids.add(proc.pid);
      inst.ownedSignatures.set(proc.pid, Number(proc.startTime || 0));
    }
  }

  // Assign target language_server processes to their owning main instance
  /** @type {ReturnType<typeof listProcesses>} */
  const orphanLsProcs = [];
  for (const ls of targetLsProcs) {
    let ownerPid = findOwningMainPid(ls);
    if (!ownerPid && instancesByMain.size === 1) {
      const only = [...instancesByMain.values()][0];
      const lsInstall = deriveInstallRoot(ls.realExePath || ls.exePath || ls.args.split(/\s+/)[0], platform);
      const lsUdir = normalizeInstancePath(chromiumUserDataDir(ls.args), platform);
      const udirCompatible = !lsUdir || !only.normalizedUserDataDir || lsUdir === only.normalizedUserDataDir;
      const installCompatible = !lsInstall || !only.installRoot || lsInstall === only.installRoot;
      if (udirCompatible && installCompatible) {
        ownerPid = only.mainPid;
      }
    } else if (!ownerPid && instancesByMain.size > 1) {
      const lsInstall = deriveInstallRoot(ls.realExePath || ls.exePath || ls.args.split(/\s+/)[0], platform);
      const lsUdir = normalizeInstancePath(chromiumUserDataDir(ls.args), platform);
      const matched = [...instancesByMain.values()].filter((inst) => {
        if (lsUdir && inst.normalizedUserDataDir) return lsUdir === inst.normalizedUserDataDir;
        if (lsInstall && inst.installRoot) return lsInstall === inst.installRoot;
        return false;
      });
      if (matched.length === 1) ownerPid = matched[0].mainPid;
    }
    const inst = ownerPid ? instancesByMain.get(ownerPid) : null;
    if (inst) {
      inst.lsProcs.push(ls);
      inst.allPids.add(ls.pid);
      inst.ownedSignatures.set(ls.pid, Number(ls.startTime || 0));
    } else {
      orphanLsProcs.push(ls);
    }
  }

  return {
    instances: [...instancesByMain.values()],
    orphanLsProcs
  };
}

/**
 * Determine whether a live process still matches a previously captured instance ownership snapshot
 * (guarding against PID reuse via `startTime` comparison and `ppid` ancestry).
 *
 * @param {ReturnType<typeof listProcesses>[number]} proc
 * @param {{
 *   ownedSignatures: Map<number, number>,
 *   liveOwnedPids: Set<number>,
 *   targetIde: string | null
 * }} scope
 * @returns {boolean}
 */
function belongsToCapturedInstance(proc, scope) {
  const kind = classifyProcess(proc.name, proc.exePath, proc.argv0, proc.args);
  const wantIde = scope.targetIde === 'ide';
  const validKind = kind === (wantIde ? 'ide' : 'classic')
    || (kind === 'language_server' && matchesLanguageServerTarget(proc, scope.targetIde));
  if (!validKind) return false;

  if (scope.ownedSignatures.has(proc.pid)) {
    const expectedStart = scope.ownedSignatures.get(proc.pid) || 0;
    const actualStart = Number(proc.startTime || 0);
    if (expectedStart > 0 && actualStart > 0 && actualStart !== expectedStart) {
      return false;
    }
    return true;
  }

  const ppid = Number(proc.ppid || 0);
  if (ppid > 0 && scope.liveOwnedPids.has(ppid)) {
    return true;
  }
  return false;
}

/**
 * @param {number} timeoutSec
 * @param {string | null} targetIde
 * @param {{
 *   platform?: NodeJS.Platform,
 *   execFile?: typeof execFile,
 *   execFileSync?: typeof execFileSync,
 *   listProcesses?: () => ReturnType<typeof listProcesses> | Promise<ReturnType<typeof listProcesses>>,
 *   terminatePid?: (pid: number, force?: boolean) => boolean | Promise<boolean>,
 *   sleep?: (ms: number) => Promise<void>,
 *   targetInstance?: {
 *     mainPid?: number,
 *     mainStartTime?: number,
 *     userDataDir?: string | null,
 *     ownedSignatures?: Map<number, number> | Array<[number, number]>
 *   } | null,
 *   gracefulTimeoutMs?: number,
 *   strictVerifyExit?: boolean
 * }} [deps]
 */
async function closeAntigravity(timeoutSec = 20, targetIde = null, deps = {}) {
  const platform = deps.platform || process.platform;
  const listFn = () => listProcessesAsync(deps);
  const killFn = deps.terminatePid
    ? (/** @type {number} */ pid, /** @type {boolean | undefined} */ force) => Promise.resolve(deps.terminatePid?.(pid, force))
    : (/** @type {number} */ pid, /** @type {boolean | undefined} */ force) => terminatePidAsync(pid, force, deps);
  const sleepFn = deps.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));

  const initialProcs = await listFn();

  if (platform === 'win32') {
    // When targetInstance is provided, scope strictly to that instance's owned
    // processes so unrelated custom-profile desktop windows are never killed.
    const describedWin = deps.targetInstance
      ? describeDesktopInstances(targetIde, initialProcs, { platform })
      : null;
    /** @type {Map<number, number> | null} */
    let scopedSignatures = null;
    if (deps.targetInstance && describedWin) {
      const wantedMainPid = Number(deps.targetInstance.mainPid || 0);
      const wantedMainStart = Number(deps.targetInstance.mainStartTime || 0);
      const wantedUdir = normalizeInstancePath(deps.targetInstance.userDataDir || null, platform);
      const matchedWin = describedWin.instances.filter((inst) => {
        if (wantedMainPid > 0) {
          if (inst.mainPid !== wantedMainPid) return false;
          if (wantedMainStart > 0 && inst.mainStartTime > 0 && inst.mainStartTime !== wantedMainStart) return false;
          return true;
        }
        return inst.normalizedUserDataDir === wantedUdir;
      });
      scopedSignatures = new Map();
      if (deps.targetInstance.ownedSignatures) {
        const entries = deps.targetInstance.ownedSignatures instanceof Map
          ? deps.targetInstance.ownedSignatures.entries()
          : deps.targetInstance.ownedSignatures;
        for (const [pid, st] of entries) scopedSignatures.set(Number(pid), Number(st || 0));
      }
      for (const inst of matchedWin) {
        for (const [pid, st] of inst.ownedSignatures.entries()) scopedSignatures.set(pid, st);
      }
    }
    /** @param {ReturnType<typeof listProcesses>} currentProcs */
    const selectWinAppProcs = (currentProcs) => {
      if (!scopedSignatures) return getRunningInstances(targetIde, currentProcs);
      const liveOwned = new Set();
      let changed = true;
      while (changed) {
        changed = false;
        for (const p of currentProcs) {
          if (liveOwned.has(p.pid)) continue;
          if (belongsToCapturedInstance(p, { ownedSignatures: scopedSignatures, liveOwnedPids: liveOwned, targetIde })) {
            liveOwned.add(p.pid);
            if (!scopedSignatures.has(p.pid)) scopedSignatures.set(p.pid, Number(p.startTime || 0));
            changed = true;
          }
        }
      }
      return currentProcs.filter((p) => liveOwned.has(p.pid) && classifyProcess(p.name, p.exePath, p.argv0, p.args) !== 'language_server');
    };
    /** @param {ReturnType<typeof listProcesses>} currentProcs */
    const selectWinLsProcs = (currentProcs) => {
      if (!scopedSignatures) return currentProcs.filter((p) => matchesLanguageServerTarget(p, targetIde));
      const liveOwned = new Set();
      let changed = true;
      while (changed) {
        changed = false;
        for (const p of currentProcs) {
          if (liveOwned.has(p.pid)) continue;
          if (belongsToCapturedInstance(p, { ownedSignatures: scopedSignatures, liveOwnedPids: liveOwned, targetIde })) {
            liveOwned.add(p.pid);
            if (!scopedSignatures.has(p.pid)) scopedSignatures.set(p.pid, Number(p.startTime || 0));
            changed = true;
          }
        }
      }
      return currentProcs.filter((p) => liveOwned.has(p.pid) && matchesLanguageServerTarget(p, targetIde));
    };

    const initial = selectWinAppProcs(initialProcs);
    if (initial.length === 0) {
      const initialLs = selectWinLsProcs(initialProcs);
      if (initialLs.length > 0) {
        await Promise.all(initialLs.map((p) => killFn(p.pid, true)));
      }
      const lsDeadline = Date.now() + 1500;
      for (let attempt = 0; attempt < 4 && Date.now() < lsDeadline; attempt += 1) {
        const remainingLs = selectWinLsProcs(await listFn());
        if (remainingLs.length === 0) break;
        await Promise.all(remainingLs.map((p) => killFn(p.pid, true)));
        await sleepFn(200);
      }
      if (deps.strictVerifyExit) {
        const finalLs = selectWinLsProcs(await listFn());
        if (finalLs.length > 0) {
          const err = new Error(`Could not confirm previous Antigravity language server exited (PIDs: ${finalLs.map((p) => p.pid).join(', ')})`);
          /** @type {any} */ (err).code = 'PROCESS_CLOSE_UNCONFIRMED';
          /** @type {any} */ (err).remainingPids = finalLs.map((p) => p.pid);
          throw err;
        }
      }
      return { closed: true, remainingPids: [] };
    }
    // On Windows, Chromium tray/helper processes ignore WM_CLOSE; terminate main
    // root process tree(s) first so Chromium cannot respawn helpers while reaping.
    const mainPids = new Set(getMainRunningInstances(targetIde, initialProcs, { platform }).map((p) => p.pid));
    const orderedInitial = [
      ...initial.filter((p) => mainPids.has(p.pid)),
      ...initial.filter((p) => !mainPids.has(p.pid))
    ];
    for (const proc of orderedInitial) {
      await killFn(proc.pid, true);
    }
    await sleepFn(300);
    const deadline = Date.now() + Math.min(Math.max(2, timeoutSec), 15) * 1000;
    while (Date.now() < deadline) {
      const remaining = selectWinAppProcs(await listFn());
      if (remaining.length === 0) break;
      await Promise.all(remaining.map((proc) => killFn(proc.pid, true)));
      await sleepFn(250);
    }
    const lsDeadline = Date.now() + 2000;
    for (let attempt = 0; attempt < 5 && Date.now() < lsDeadline; attempt += 1) {
      const remainingLs = selectWinLsProcs(await listFn());
      if (remainingLs.length === 0) break;
      await Promise.all(remainingLs.map((p) => killFn(p.pid, true)));
      await sleepFn(200);
    }
    if (deps.strictVerifyExit) {
      const finalProcs = await listFn();
      const finalWin = [...selectWinAppProcs(finalProcs), ...selectWinLsProcs(finalProcs)];
      if (finalWin.length > 0) {
        const err = new Error(`Could not confirm previous Antigravity desktop instance exited (PIDs: ${finalWin.map((p) => p.pid).join(', ')})`);
        /** @type {any} */ (err).code = 'PROCESS_CLOSE_UNCONFIRMED';
        /** @type {any} */ (err).remainingPids = finalWin.map((p) => p.pid);
        throw err;
      }
    }
    return { closed: true, remainingPids: [] };
  }

  // POSIX / Linux: scope strictly to the selected target instance (never signaling unrelated userDataDir instances)
  const described = describeDesktopInstances(targetIde, initialProcs, { platform });
  let selectedInstances = described.instances;
  if (deps.targetInstance) {
    const wantedMainPid = Number(deps.targetInstance.mainPid || 0);
    const wantedMainStart = Number(deps.targetInstance.mainStartTime || 0);
    const wantedUdir = normalizeInstancePath(deps.targetInstance.userDataDir || null, platform);
    selectedInstances = described.instances.filter((inst) => {
      if (wantedMainPid > 0) {
        if (inst.mainPid !== wantedMainPid) return false;
        if (wantedMainStart > 0 && inst.mainStartTime > 0 && inst.mainStartTime !== wantedMainStart) return false;
        return true;
      }
      return inst.normalizedUserDataDir === wantedUdir;
    });
  }

  /** @type {Map<number, number>} */
  const ownedSignatures = new Map();
  if (deps.targetInstance?.ownedSignatures) {
    const entries = deps.targetInstance.ownedSignatures instanceof Map
      ? deps.targetInstance.ownedSignatures.entries()
      : deps.targetInstance.ownedSignatures;
    for (const [pid, st] of entries) {
      ownedSignatures.set(Number(pid), Number(st || 0));
    }
  }
  for (const inst of selectedInstances) {
    for (const [pid, st] of inst.ownedSignatures.entries()) {
      ownedSignatures.set(pid, st);
    }
  }
  if (!deps.targetInstance && selectedInstances.length === 0) {
    for (const proc of getRunningInstances(targetIde, initialProcs)) {
      ownedSignatures.set(proc.pid, Number(proc.startTime || 0));
    }
    for (const ls of described.orphanLsProcs) {
      ownedSignatures.set(ls.pid, Number(ls.startTime || 0));
    }
  }

  /**
   * @param {ReturnType<typeof listProcesses>} currentProcs
   */
  const filterOwnedLiveProcs = (currentProcs) => {
    const liveOwnedPids = new Set();
    let changed = true;
    while (changed) {
      changed = false;
      for (const p of currentProcs) {
        if (liveOwnedPids.has(p.pid)) continue;
        if (belongsToCapturedInstance(p, { ownedSignatures, liveOwnedPids, targetIde })) {
          liveOwnedPids.add(p.pid);
          if (!ownedSignatures.has(p.pid)) {
            ownedSignatures.set(p.pid, Number(p.startTime || 0));
          }
          changed = true;
        }
      }
    }
    return currentProcs.filter((p) => liveOwnedPids.has(p.pid));
  };

  const initialOwned = filterOwnedLiveProcs(initialProcs);
  if (initialOwned.length === 0) {
    return { closed: true, remainingPids: [] };
  }

  const mainPidsToSignal = selectedInstances.length > 0
    ? selectedInstances.map((inst) => inst.mainPid)
    : getMainRunningInstances(targetIde, initialOwned).map((p) => p.pid);

  if (platform === 'linux' && mainPidsToSignal.length > 0) {
    // Round 1 on Linux: signal ONLY the target Electron main process(es) so Electron's
    // `before-quit` handler cleanly stops `language_server` and GPU/zygote helpers without SIGTRAP.
    for (const mainPid of mainPidsToSignal) {
      await killFn(mainPid, false);
    }
  } else {
    for (const proc of initialOwned) {
      if (classifyProcess(proc.name, proc.exePath, proc.argv0, proc.args) !== 'language_server') {
        await killFn(proc.pid, false);
      }
    }
    if (mainPidsToSignal.length === 0) {
      for (const proc of initialOwned) {
        await killFn(proc.pid, false);
      }
    }
  }

  const gracefulMs = Number.isFinite(deps.gracefulTimeoutMs) && Number(deps.gracefulTimeoutMs) > 0
    ? Number(deps.gracefulTimeoutMs)
    : Math.max(2, timeoutSec) * 1000;
  const deadline = Date.now() + gracefulMs;
  const mainPidSet = new Set(mainPidsToSignal);
  let mainExitedAt = 0;

  while (Date.now() < deadline) {
    const remainingOwned = filterOwnedLiveProcs(await listFn());
    if (remainingOwned.length === 0) {
      return { closed: true, remainingPids: [] };
    }
    const anyMainStillAlive = remainingOwned.some((p) => mainPidSet.has(p.pid));
    if (!anyMainStillAlive) {
      if (mainExitedAt === 0) {
        mainExitedAt = Date.now();
      } else if (Date.now() - mainExitedAt >= 1200) {
        // Main process exited >1.2s ago; break out to reap only confirmed-owned lingering child survivors.
        break;
      }
    }
    await sleepFn(250);
  }

  const survivors = filterOwnedLiveProcs(await listFn());
  for (const proc of survivors) {
    await killFn(proc.pid, true);
  }
  if (survivors.length > 0) {
    const reapDeadline = Date.now() + 2000;
    while (Date.now() < reapDeadline) {
      if (filterOwnedLiveProcs(await listFn()).length === 0) break;
      await sleepFn(150);
    }
  }

  const unclosed = filterOwnedLiveProcs(await listFn());
  if (unclosed.length > 0 && deps.strictVerifyExit !== false) {
    const err = new Error(`Could not confirm previous Antigravity desktop instance exited (PIDs: ${unclosed.map((p) => p.pid).join(', ')})`);
    /** @type {any} */ (err).code = 'PROCESS_CLOSE_UNCONFIRMED';
    /** @type {any} */ (err).remainingPids = unclosed.map((p) => p.pid);
    throw err;
  }
  return {
    closed: unclosed.length === 0,
    remainingPids: unclosed.map((p) => p.pid)
  };
}

/**
 * Strip Token Monitor Electron / AppImage env vars before spawning Antigravity.
 *
 * @param {NodeJS.ProcessEnv} baseEnv
 * @param {NodeJS.Platform} platform
 * @returns {NodeJS.ProcessEnv}
 */
function cleanSpawnEnv(baseEnv, platform) {
  const env = { ...baseEnv };
  const appDir = platform === 'linux' ? String(baseEnv.APPDIR || '').trim() : '';
  const fromAppImage = platform === 'linux' && Boolean(baseEnv.APPIMAGE || appDir);
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.NODE_OPTIONS;
  if (platform === 'linux') {
    delete env.APPIMAGE;
    delete env.APPDIR;
    delete env.OWD;
    delete env.APPIMAGE_EXTRACT_AND_RUN;
    if (fromAppImage) {
      delete env.ARGV0;
    }
    if (appDir && env.LD_LIBRARY_PATH) {
      const kept = String(env.LD_LIBRARY_PATH)
        .split(':')
        .filter((seg) => seg && seg !== appDir && !seg.startsWith(`${appDir}/`));
      if (kept.length > 0) env.LD_LIBRARY_PATH = kept.join(':');
      else delete env.LD_LIBRARY_PATH;
    }
  }
  return env;
}

/**
 * @param {string | null} targetIde
 * @param {string | null} exePath
 * @param {string[]} [args]
 * @param {{
 *   platform?: NodeJS.Platform,
 *   env?: NodeJS.ProcessEnv,
 *   customExecutablePaths?: { classic?: string, ide?: string, cli?: string },
 *   spawn?: typeof spawn,
 *   fs?: Pick<typeof fs, 'existsSync'>
 * }} [deps]
 */
function startAntigravity(targetIde = null, exePath = null, args = [], deps = {}) {
  const platform = deps.platform || process.platform;
  const spawnFn = deps.spawn || spawn;
  const existsSync = deps.fs?.existsSync || fs.existsSync;
  const resolved = exePath || getAntigravityExecutablePath(targetIde, deps);
  if (!resolved) {
    const err = new Error('Antigravity executable not found');
    /** @type {any} */ (err).code = 'EXECUTABLE_NOT_FOUND';
    throw err;
  }

  const cleanArgs = sanitizeRestartArgs(args);
  const spawnEnv = cleanSpawnEnv(deps.env || process.env, platform);
  const launchedAtMs = Date.now();
  const launchUserDataDir = chromiumUserDataDir(cleanArgs.join(' ')) || null;

  /**
   * @param {any} child
   * @param {string} launchedExe
   */
  const wrapLaunchHandle = (child, launchedExe) => {
    /** @type {Error | null} */
    let spawnError = null;
    /** @type {{ code: number | null, signal: NodeJS.Signals | null, atMs: number } | null} */
    let exitInfo = null;
    child?.on?.('error', (/** @type {unknown} */ err) => {
      spawnError = err instanceof Error ? err : new Error(String(err));
    });
    child?.on?.('exit', (/** @type {number | null} */ code, /** @type {NodeJS.Signals | null} */ signal) => {
      exitInfo = { code, signal, atMs: Date.now() };
    });
    child?.unref?.();
    return {
      pid: Number(child?.pid || 0),
      exePath: launchedExe,
      args: cleanArgs,
      userDataDir: launchUserDataDir,
      launchedAtMs,
      getSpawnError: () => spawnError,
      getExitInfo: () => exitInfo
    };
  };

  if (platform === 'darwin' && resolved.includes('.app/Contents/MacOS/')) {
    const markerIdx = resolved.indexOf('.app/Contents/MacOS/');
    const appBundle = resolved.slice(0, markerIdx + 4);
    const child = spawnFn('open', ['-a', appBundle, ...(cleanArgs.length > 0 ? ['--args', ...cleanArgs] : [])], {
      detached: true,
      stdio: 'ignore',
      env: spawnEnv
    });
    return wrapLaunchHandle(child, resolved);
  }

  const pathApi = platform === 'win32' ? path.win32 : path;
  const parentDir = pathApi.dirname(resolved);
  /** @type {import('node:child_process').SpawnOptions} */
  const spawnOpts = {
    detached: true,
    stdio: 'ignore',
    env: spawnEnv,
    windowsHide: false
  };
  if (parentDir && (deps.spawn || existsSync(parentDir))) {
    spawnOpts.cwd = parentDir;
  }

  const child = spawnFn(resolved, cleanArgs, spawnOpts);
  return wrapLaunchHandle(child, resolved);
}

/**
 * @param {string | null} [targetIde]
 * @param {{ platform?: NodeJS.Platform, execFileSync?: typeof execFileSync, listProcesses?: () => ReturnType<typeof listProcesses> }} [deps]
 * @returns {string[]}
 */
function getArgsFromRunningProcess(targetIde = null, deps = {}) {
  const procs = deps.listProcesses ? deps.listProcesses() : listProcesses(deps);
  const mainRunning = getMainRunningInstances(targetIde, procs, { platform: deps.platform });
  if (mainRunning.length === 0) return [];
  const main = mainRunning[0];
  return sanitizeRestartArgs(extractProcessArgTokens(main.args, main.exePath));
}

module.exports = {
  belongsToCapturedInstance,
  buildAgyCliCandidates,
  buildExecutableCandidates,
  buildPosixProcessRecord,
  chromiumUserDataDir,
  classifyProcess,
  cleanSpawnEnv,
  closeAntigravity,
  compareSemver,
  deriveInstallRoot,
  describeDesktopInstances,
  detectAntigravityVersion,
  detectAntigravityVersionAsync,
  detectWindowsRegistryExecutable,
  detectWindowsRegistryExecutableAsync,
  extractProcessArgTokens,
  getAgyCliExecutablePath,
  getAgyCliExecutablePathAsync,
  getAntigravityExecutablePath,
  getAntigravityExecutablePathAsync,
  getArgsFromRunningProcess,
  getDefaultDesktopUserDataDirs,
  getLanguageServerPids,
  getMainRunningInstances,
  getRunningInstances,
  getUnpatchedFs,
  getUserDataDirFromProcess,
  hasStdinBridgeLanguageServer,
  isAgyNodeWrapperProcess,
  isAntigravityIdePath,
  isAntigravityIdeStr,
  isAntigravityRunning,
  isAntigravityUpdaterProcess,
  isAntigravityUpdaterRunning,
  isHelperProcess,
  isManagerOrToolsProcess,
  isProcessRunningByName,
  isValidParentLink,
  killAcpServers,
  killAcpServersAsync,
  killLanguageServer,
  killLanguageServerAsync,
  listProcesses,
  listProcessesAsync,
  looksLikeNodeScriptInvocation,
  matchesLanguageServerTarget,
  normalizeInstancePath,
  parseLinuxProcStat,
  parsePosixMetaMap,
  parseWin32CreationDate,
  processSignature,
  readJsonFromAsarFileAsync,
  readJsonFromAsarFileSync,
  sanitizeRestartArgs,
  startAntigravity,
  terminatePidAsync,
  waitForLanguageServerRespawn
};
