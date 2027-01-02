'use strict';

// Linux display-server selection for the widget window.
//
// Electron on a Wayland session runs natively on Wayland whenever
// WAYLAND_DISPLAY is set (giving crisp per-output fractional scaling, native
// compositor presentation, and Wayland IME support when `--enable-wayland-ime`
// is set). Wayland intentionally withholds global window coordinates from
// clients, so features that depend on X11 placement or global cursor geometry
// (remembering screen x/y, Floating Bubble edge docking, EWMH taskbar hiding,
// and external side-by-side quota cards) are either adapted in-window or gated
// when `canPositionWindow()` is false.
//
// Users who explicitly opt into XWayland (`settings.linuxDisplayServer = 'x11'`,
// `TOKEN_MONITOR_OZONE_PLATFORM=x11`, or `--ozone-platform=x11`) still work on
// Wayland sessions where XWayland (`DISPLAY`) is reachable. Because Chromium
// ignores late `app.commandLine.appendSwitch('ozone-platform', ...)` for the
// browser process, `launch.js` relaunches early with a real argv switch when
// XWayland is requested, spawning `$APPIMAGE` in packaged AppImage builds with
// FD_CLOEXEC hygiene and stripped `$APPDIR` overlays.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const APP_USER_DATA_NAME = 'Token Monitor';
const LINUX_DISPLAY_SERVERS = Object.freeze(['auto', 'wayland', 'x11']);

function switchArguments(argv) {
  const end = argv.indexOf('--');
  return end === -1 ? argv : argv.slice(0, end);
}

function normalizeLinuxDisplayServer(value, fallback = 'auto') {
  const raw = String(value ?? '').trim().toLowerCase();
  if (raw === 'wayland') return 'wayland';
  if (raw === 'x11' || raw === 'xwayland') return 'x11';
  if (raw === 'auto') return 'auto';
  return fallback;
}

function explicitOzonePlatform(argv = process.argv) {
  const switches = switchArguments(argv);
  const index = switches.indexOf('--ozone-platform');
  const raw = index === -1
    ? switches.find((arg) => arg.startsWith('--ozone-platform='))?.slice('--ozone-platform='.length)
    : switches[index + 1];
  return String(raw || '').trim().toLowerCase();
}

function stripOzonePlatformArgs(args = []) {
  const list = Array.isArray(args) ? args : [];
  const end = list.indexOf('--');
  const head = end === -1 ? list : list.slice(0, end);
  const tail = end === -1 ? [] : list.slice(end);
  const cleaned = [];
  for (let i = 0; i < head.length; i += 1) {
    const arg = head[i];
    if (arg === '--ozone-platform') {
      if (i + 1 < head.length && !String(head[i + 1]).startsWith('-')) i += 1;
      continue;
    }
    if (typeof arg === 'string' && arg.startsWith('--ozone-platform=')) continue;
    cleaned.push(arg);
  }
  return [...cleaned, ...tail];
}

function explicitUserDataDir(argv = process.argv) {
  const switches = switchArguments(argv);
  const index = switches.indexOf('--user-data-dir');
  if (index !== -1 && index + 1 < switches.length) return String(switches[index + 1] || '').trim();
  const inline = switches.find((arg) => typeof arg === 'string' && arg.startsWith('--user-data-dir='));
  return inline ? inline.slice('--user-data-dir='.length).trim() : '';
}

function readSavedLinuxDisplayServer({
  app = null,
  argv = process.argv,
  env = process.env,
  fs: fsApi = fs
} = {}) {
  try {
    let userDataDir = explicitUserDataDir(argv);
    if (!userDataDir) {
      let appDataDir = '';
      try { appDataDir = app?.getPath?.('appData') || ''; } catch (_) {}
      if (!appDataDir) {
        const configHome = env.XDG_CONFIG_HOME || path.join(env.HOME || os.homedir(), '.config');
        appDataDir = configHome;
      }
      userDataDir = path.join(appDataDir, APP_USER_DATA_NAME);
    }
    const raw = fsApi.readFileSync(path.join(userDataDir, 'settings.json'), 'utf8');
    const parsed = JSON.parse(raw);
    return normalizeLinuxDisplayServer(parsed?.linuxDisplayServer, 'auto');
  } catch (_) {
    return 'auto';
  }
}

function envLinuxDisplayServerOverride(env = process.env) {
  return normalizeLinuxDisplayServer(env?.TOKEN_MONITOR_OZONE_PLATFORM, '');
}

function shouldUseXWayland({
  platform = process.platform,
  env = process.env,
  argv = process.argv,
  savedPreference = 'auto'
} = {}) {
  if (platform !== 'linux') return false;
  if (!env.WAYLAND_DISPLAY) return false;
  if (!env.DISPLAY) return false;
  if (switchArguments(argv).some((arg) => arg === '--ozone-platform' || arg.startsWith('--ozone-platform='))) {
    return false;
  }
  const envOverride = envLinuxDisplayServerOverride(env);
  if (envOverride) return envOverride === 'x11';
  return normalizeLinuxDisplayServer(savedPreference, 'auto') === 'x11';
}

function canPositionWindow({ platform = process.platform, env = process.env, argv = process.argv } = {}) {
  if (platform !== 'linux') return true;
  const backend = explicitOzonePlatform(argv);
  if (backend === 'wayland') return false;
  return !env.WAYLAND_DISPLAY || backend === 'x11';
}

function isNativeWayland({ platform = process.platform, env = process.env, argv = process.argv } = {}) {
  return platform === 'linux' && !canPositionWindow({ platform, env, argv });
}

function shouldEnableWaylandIme({ platform = process.platform, env = process.env, argv = process.argv } = {}) {
  if (!isNativeWayland({ platform, env, argv })) return false;
  if (String(env?.TOKEN_MONITOR_WAYLAND_IME ?? '').trim() === '0') return false;
  return !switchArguments(argv).includes('--disable-wayland-ime');
}

function configureWaylandSwitches({
  app = null,
  platform = process.platform,
  env = process.env,
  argv = process.argv
} = {}) {
  if (!shouldEnableWaylandIme({ platform, env, argv })) return false;
  if (!switchArguments(argv).includes('--enable-wayland-ime')) {
    app?.commandLine?.appendSwitch?.('enable-wayland-ime');
  }
  return true;
}

function resolveLinuxDisplayServerInfo({
  platform = process.platform,
  env = process.env,
  argv = process.argv,
  savedPreference = 'auto'
} = {}) {
  if (platform !== 'linux') return null;
  const sessionType = env?.WAYLAND_DISPLAY ? 'wayland' : (env?.DISPLAY ? 'x11' : null);
  const positionable = canPositionWindow({ platform, env, argv });
  const backend = !positionable ? 'wayland' : (env?.WAYLAND_DISPLAY ? 'xwayland' : 'x11');
  const configured = normalizeLinuxDisplayServer(savedPreference, 'auto');
  const envOverride = envLinuxDisplayServerOverride(env) || null;
  const cliOverride = explicitOzonePlatform(argv) || null;
  const canSwitch = Boolean(env?.WAYLAND_DISPLAY && env?.DISPLAY);
  const waylandImeEnabled = shouldEnableWaylandIme({ platform, env, argv });
  return {
    backend,
    sessionType,
    configured,
    envOverride,
    cliOverride,
    canPositionWindow: positionable,
    canSwitch,
    waylandImeEnabled
  };
}

const {
  markInheritedFdsCloseOnExec,
  sanitizeAppImageEnv
} = require('../shared/linuxProcessHygiene');

function startWithLinuxDisplayServer({
  app, start,
  spawn = require('node:child_process').spawn,
  platform = process.platform,
  env = process.env,
  argv = process.argv,
  execPath = process.execPath,
  warn = console.warn,
  markCloseOnExec = markInheritedFdsCloseOnExec,
  savedPreference,
  readSavedPreference = () => readSavedLinuxDisplayServer({ app, argv, env }),
  configureWayland = configureWaylandSwitches
}) {
  const effectiveSavedPreference = savedPreference !== undefined
    ? savedPreference
    : (platform === 'linux' && env?.WAYLAND_DISPLAY && env?.DISPLAY && !explicitOzonePlatform(argv)
      ? readSavedPreference()
      : 'auto');
  if (!shouldUseXWayland({ platform, env, argv, savedPreference: effectiveSavedPreference })) {
    configureWayland({ app, platform, env, argv });
    return start();
  }
  const packaged = app.isPackaged;
  const executable = packaged && env.APPIMAGE ? env.APPIMAGE : execPath;
  let spawned = false;
  const failed = (error) => {
    warn(`[display] XWayland relaunch failed: ${error.message}`);
    if (!spawned) {
      configureWayland({ app, platform, env, argv });
      start();
    }
  };
  const args = argv.slice(1);
  const end = args.indexOf('--');
  args.splice(end === -1 ? args.length : end, 0, '--ozone-platform=x11');
  // Prevent the relaunched process (especially a packaged AppImage) from
  // inheriting Chromium/AppImage FDs without O_CLOEXEC or stacked $APPDIR
  // path overlays, which otherwise pin the first AppImage FUSE mount forever.
  markCloseOnExec({ platform });
  const cleanEnv = packaged && env.APPIMAGE
    ? sanitizeAppImageEnv(env, { platform })
    : undefined;
  const spawnOptions = {
    detached: packaged,
    stdio: packaged ? 'ignore' : 'inherit',
    ...(cleanEnv ? { env: cleanEnv } : {})
  };
  let child;
  try {
    child = spawn(executable, args, spawnOptions);
  } catch (error) {
    failed(error);
    return;
  }
  child.once('error', failed);
  child.once('spawn', () => {
    spawned = true;
    if (packaged) {
      child.unref();
      app.exit(0);
    }
  });
  // Keep the development command alive so npm owns the app until it finishes.
  if (!packaged) child.once('exit', (code) => { if (spawned) app.exit(code ?? 1); });
}

const suppressedSystemContextMenuWindows = new WeakSet();

// Right-clicking a frameless window's `-webkit-app-region: drag` surface on
// Linux X11 triggers Electron's `system-context-menu` and sends
// `_GTK_SHOW_WINDOW_MENU` to the window manager. Under GNOME Shell/Mutter X11
// this hits a BoxPointer NaN allocation and can leave a synchronous
// `Virtual core pointer` passive grab frozen after the next left click (#1011).
// Suppressing the WM window menu on X11 preserves native dragging and renderer
// `contextmenu` handling on `no-drag` controls.
function suppressLinuxSystemContextMenu(win, { platform = process.platform, env = process.env, argv = process.argv } = {}) {
  if (platform !== 'linux' || !canPositionWindow({ platform, env, argv })) return false;
  if (!win || typeof win.on !== 'function' || win.isDestroyed?.()) return false;
  if (suppressedSystemContextMenuWindows.has(win)) return true;
  suppressedSystemContextMenuWindows.add(win);
  win.on('system-context-menu', (event) => {
    event?.preventDefault?.();
  });
  return true;
}

module.exports = {
  LINUX_DISPLAY_SERVERS,
  normalizeLinuxDisplayServer,
  explicitOzonePlatform,
  stripOzonePlatformArgs,
  readSavedLinuxDisplayServer,
  shouldUseXWayland,
  canPositionWindow,
  isNativeWayland,
  shouldEnableWaylandIme,
  configureWaylandSwitches,
  resolveLinuxDisplayServerInfo,
  startWithLinuxDisplayServer,
  startWithXWayland: startWithLinuxDisplayServer,
  suppressLinuxSystemContextMenu
};
