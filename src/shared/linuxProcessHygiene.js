// @ts-check
'use strict';

// Linux child-process hygiene for Electron and AppImage runtimes.
//
// Two Linux-specific leaks compound across XWayland relaunches, AppImage
// self-updates, and forked helper processes (such as watcherWorker):
//
// 1. Electron/Chromium leaves many file descriptors open in the browser process
//    without O_CLOEXEC (AppImage mount files like icudtl.dat, app.asar, .pak,
//    and userData caches/locks). Node's child_process.spawn()/fork() inherits
//    every non-CLOEXEC descriptor >= 3, pinning old AppImage FUSE mounts
//    indefinitely and leaking Chromium cache/lock handles into child workers.
//
// 2. AppRun prepends $APPDIR paths onto LD_LIBRARY_PATH, PATH, XDG_DATA_DIRS
//    and GSETTINGS_SCHEMA_DIR. Spawning another AppImage (XWayland relaunch or
//    electron-updater quitAndInstall) stacks mount overlays across generations.

const fs = require('node:fs');
const path = require('node:path');

// Linux <asm-generic/fcntl.h> constants (identical across x86_64 and aarch64).
const F_GETFD = 1;
const F_SETFD = 2;
const FD_CLOEXEC = 1;

const APPIMAGE_MOUNT_PREFIX = '/tmp/.mount_';
const OVERLAY_ENV_KEYS = Object.freeze([
  'LD_LIBRARY_PATH',
  'PATH',
  'XDG_DATA_DIRS',
  'GSETTINGS_SCHEMA_DIR'
]);

/** @type {((fd: number, cmd: number, ...args: any[]) => number) | null | undefined} */
let cachedLinuxFcntl;

/**
 * Normalize a POSIX path segment for prefix comparisons.
 *
 * @param {string} value
 * @returns {string}
 */
function normalizePosixDir(value) {
  const trimmed = String(value || '').trim();
  if (!trimmed) return '';
  if (trimmed === '/') return '/';
  return trimmed.replace(/\/+$/, '');
}

/**
 * Return true when a colon-delimited path entry belongs to an AppImage FUSE
 * mount that should be stripped before launching a child process.
 *
 * @param {string} segment
 * @param {string} appDir
 * @param {string} preserveAppDir
 * @returns {boolean}
 */
function isAppImageOverlaySegment(segment, appDir, preserveAppDir) {
  const normalized = normalizePosixDir(segment);
  if (!normalized) return false;
  if (preserveAppDir && (normalized === preserveAppDir || normalized.startsWith(`${preserveAppDir}/`))) {
    return false;
  }
  if (appDir && (normalized === appDir || normalized.startsWith(`${appDir}/`))) {
    return true;
  }
  if (normalized.startsWith(APPIMAGE_MOUNT_PREFIX)) {
    return true;
  }
  if (appDir) {
    const mountParent = path.posix.dirname(appDir);
    const baseName = path.posix.basename(appDir);
    if (baseName.startsWith('.mount_') && mountParent && mountParent !== '/') {
      const siblingPrefix = `${mountParent}/.mount_`;
      if (normalized.startsWith(siblingPrefix)) return true;
    }
  }
  return false;
}

/**
 * Filter AppImage mount overlays out of a colon-delimited env var.
 * Returns `{ changed, value }` where `value === undefined` means delete key.
 *
 * @param {string | undefined} raw
 * @param {string} appDir
 * @param {string} preserveAppDir
 * @param {boolean} deduplicate
 * @returns {{ changed: boolean, value: string | undefined }}
 */
function stripColonPathOverlays(raw, appDir, preserveAppDir, deduplicate) {
  if (typeof raw !== 'string') return { changed: false, value: undefined };
  const parts = raw.split(':');
  const kept = [];
  const seen = new Set();
  let changed = false;
  for (const part of parts) {
    if (!part) {
      changed = true;
      continue;
    }
    if (isAppImageOverlaySegment(part, appDir, preserveAppDir)) {
      changed = true;
      continue;
    }
    if (deduplicate) {
      const dedupeKey = normalizePosixDir(part);
      if (seen.has(dedupeKey)) {
        changed = true;
        continue;
      }
      seen.add(dedupeKey);
    }
    kept.push(part);
  }
  if (!changed) return { changed: false, value: raw };
  return {
    changed: true,
    value: kept.length > 0 ? kept.join(':') : undefined
  };
}

/**
 * Build a sanitized env copy with stacked AppImage mount overlays removed.
 * Returns `undefined` when nothing needs changing so callers can preserve
 * default `child_process` env inheritance unchanged.
 *
 * @param {NodeJS.ProcessEnv} [baseEnv]
 * @param {{
 *   platform?: NodeJS.Platform,
 *   preserveCurrentAppDir?: boolean,
 *   stripAppImage?: boolean
 * }} [options]
 * @returns {NodeJS.ProcessEnv | undefined}
 */
function sanitizeAppImageEnv(baseEnv = process.env, options = {}) {
  const platform = options.platform ?? process.platform;
  if (platform !== 'linux' || !baseEnv) return undefined;

  const appDir = normalizePosixDir(baseEnv.APPDIR || '');
  const preserveAppDir = options.preserveCurrentAppDir ? appDir : '';
  const next = { ...baseEnv };
  let changed = false;

  if (!options.preserveCurrentAppDir && Object.prototype.hasOwnProperty.call(next, 'APPDIR')) {
    delete next.APPDIR;
    changed = true;
  }

  if (options.stripAppImage) {
    for (const key of ['APPIMAGE', 'OWD', 'APPIMAGE_EXTRACT_AND_RUN']) {
      if (Object.prototype.hasOwnProperty.call(next, key)) {
        delete next[key];
        changed = true;
      }
    }
  }

  if (!options.preserveCurrentAppDir && Object.prototype.hasOwnProperty.call(baseEnv, 'ORIG_LD_LIBRARY_PATH')) {
    const orig = String(baseEnv.ORIG_LD_LIBRARY_PATH || '').trim();
    const cleanedOrig = orig
      ? stripColonPathOverlays(orig, appDir, '', false).value
      : undefined;
    if (cleanedOrig) {
      if (next.LD_LIBRARY_PATH !== cleanedOrig) {
        next.LD_LIBRARY_PATH = cleanedOrig;
        changed = true;
      }
    } else if (Object.prototype.hasOwnProperty.call(next, 'LD_LIBRARY_PATH')) {
      delete next.LD_LIBRARY_PATH;
      changed = true;
    }
  }

  for (const key of OVERLAY_ENV_KEYS) {
    if (key === 'LD_LIBRARY_PATH' && !options.preserveCurrentAppDir
      && Object.prototype.hasOwnProperty.call(baseEnv, 'ORIG_LD_LIBRARY_PATH')) {
      continue;
    }
    if (!Object.prototype.hasOwnProperty.call(next, key)) continue;
    const result = stripColonPathOverlays(
      next[key],
      appDir,
      preserveAppDir,
      key === 'XDG_DATA_DIRS'
    );
    if (!result.changed) continue;
    changed = true;
    if (result.value === undefined) delete next[key];
    else next[key] = result.value;
  }

  return changed ? next : undefined;
}

/**
 * Clean stacked AppImage overlays from `env` in-place prior to an external
 * relaunch (such as `autoUpdater.quitAndInstall()` or `app.relaunch()`) while
 * keeping `APPIMAGE` intact for `electron-updater`'s AppImageUpdater.
 * Returns a rollback closure in case the launch call throws synchronously.
 *
 * @param {NodeJS.ProcessEnv} [env]
 * @param {{ platform?: NodeJS.Platform }} [options]
 * @returns {() => void}
 */
function prepareLinuxProcessEnvForRelaunch(env = process.env, options = {}) {
  const sanitized = sanitizeAppImageEnv(env, {
    platform: options.platform ?? process.platform,
    preserveCurrentAppDir: false,
    stripAppImage: false
  });
  if (!sanitized) return () => {};

  const trackedKeys = ['APPDIR', ...OVERLAY_ENV_KEYS];
  /** @type {Array<[string, boolean, string | undefined]>} */
  const snapshot = trackedKeys.map((key) => [
    key,
    Object.prototype.hasOwnProperty.call(env, key),
    env[key]
  ]);

  for (const key of trackedKeys) {
    if (Object.prototype.hasOwnProperty.call(sanitized, key)) {
      env[key] = sanitized[key];
    } else {
      delete env[key];
    }
  }

  return () => {
    for (const [key, hadKey, value] of snapshot) {
      if (hadKey && value !== undefined) env[key] = value;
      else delete env[key];
    }
  };
}

/**
 * Lazily bind libc `fcntl(int fd, int cmd, ...)` through koffi on Linux.
 *
 * @param {any} [koffiOverride]
 * @returns {((fd: number, cmd: number, ...args: any[]) => number) | null}
 */
function resolveLinuxFcntl(koffiOverride) {
  if (!koffiOverride && cachedLinuxFcntl !== undefined) return cachedLinuxFcntl;
  try {
    const koffi = koffiOverride || require('koffi');
    const libc = koffi.load(null);
    const fn = libc.func('int fcntl(int fd, int cmd, ...)');
    if (!koffiOverride) cachedLinuxFcntl = fn;
    return fn;
  } catch (_) {
    if (!koffiOverride) cachedLinuxFcntl = null;
    return null;
  }
}

/**
 * Mark open file descriptors >= `minFd` with `FD_CLOEXEC` on Linux so Node
 * `spawn()` / `fork()` and updater relaunches never inherit Chromium or
 * AppImage FUSE descriptors into child processes.
 *
 * Setting `FD_CLOEXEC` does not close or disturb any descriptor in the current
 * process; it only asks the kernel to close the descriptor across `execve()`.
 *
 * @param {{
 *   platform?: NodeJS.Platform,
 *   minFd?: number,
 *   fdDir?: string,
 *   readdirSync?: typeof fs.readdirSync,
 *   koffi?: any,
 *   fcntl?: (fd: number, cmd: number, ...args: any[]) => number
 * }} [options]
 * @returns {{ supported: boolean, marked: number, skipped: number }}
 */
function markInheritedFdsCloseOnExec(options = {}) {
  const platform = options.platform ?? process.platform;
  if (platform !== 'linux') return { supported: false, marked: 0, skipped: 0 };

  const fcntl = options.fcntl || resolveLinuxFcntl(options.koffi);
  if (typeof fcntl !== 'function') return { supported: false, marked: 0, skipped: 0 };

  const minFd = Math.max(3, Number(options.minFd) || 3);
  const fdDir = options.fdDir || '/proc/self/fd';
  const readdirSync = options.readdirSync || fs.readdirSync;

  let entries;
  try {
    entries = readdirSync(fdDir);
  } catch (_) {
    return { supported: false, marked: 0, skipped: 0 };
  }

  let marked = 0;
  let skipped = 0;
  for (const entry of entries) {
    const name = String(entry);
    if (!/^\d+$/.test(name)) {
      skipped += 1;
      continue;
    }
    const fd = Number(name);
    if (!Number.isSafeInteger(fd) || fd < minFd) {
      skipped += 1;
      continue;
    }
    let flags;
    try {
      flags = fcntl(fd, F_GETFD);
    } catch (_) {
      skipped += 1;
      continue;
    }
    if (flags < 0 || (flags & FD_CLOEXEC) !== 0) {
      skipped += 1;
      continue;
    }
    try {
      if (fcntl(fd, F_SETFD, 'int', flags | FD_CLOEXEC) === 0) marked += 1;
      else skipped += 1;
    } catch (_) {
      skipped += 1;
    }
  }

  return { supported: true, marked, skipped };
}

module.exports = {
  F_GETFD,
  F_SETFD,
  FD_CLOEXEC,
  markInheritedFdsCloseOnExec,
  prepareLinuxProcessEnvForRelaunch,
  sanitizeAppImageEnv
};
