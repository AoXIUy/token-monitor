'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { EventEmitter } = require('node:events');
const vm = require('node:vm');

const {
  normalizeLinuxDisplayServer,
  stripOzonePlatformArgs,
  readSavedLinuxDisplayServer,
  shouldUseXWayland,
  isNativeWayland,
  shouldEnableWaylandIme,
  configureWaylandSwitches,
  resolveLinuxDisplayServerInfo,
  startWithLinuxDisplayServer,
  startWithXWayland,
  canPositionWindow,
  suppressLinuxSystemContextMenu
} = require('../../src/electron/linuxDisplayServer');

const waylandSession = { WAYLAND_DISPLAY: 'wayland-0', DISPLAY: ':0' };

test('shouldUseXWayland defaults to native Wayland and opts into XWayland via preference or env', () => {
  assert.equal(shouldUseXWayland({ platform: 'linux', env: waylandSession, argv: [] }), false);
  assert.equal(shouldUseXWayland({ platform: 'linux', env: waylandSession, argv: [], savedPreference: 'auto' }), false);
  assert.equal(shouldUseXWayland({ platform: 'linux', env: waylandSession, argv: [], savedPreference: 'wayland' }), false);
  assert.equal(shouldUseXWayland({ platform: 'linux', env: waylandSession, argv: [], savedPreference: 'x11' }), true);
  assert.equal(shouldUseXWayland({ platform: 'linux', env: waylandSession, argv: [], savedPreference: 'xwayland' }), true);
  assert.equal(
    shouldUseXWayland({ platform: 'linux', env: { ...waylandSession, TOKEN_MONITOR_OZONE_PLATFORM: 'x11' }, argv: [] }),
    true
  );
  assert.equal(
    shouldUseXWayland({
      platform: 'linux',
      env: { ...waylandSession, TOKEN_MONITOR_OZONE_PLATFORM: 'wayland' },
      argv: [],
      savedPreference: 'x11'
    }),
    false
  );
});

test('shouldUseXWayland is inert outside Linux or outside a Wayland session', () => {
  assert.equal(shouldUseXWayland({ platform: 'darwin', env: waylandSession, argv: [], savedPreference: 'x11' }), false);
  assert.equal(shouldUseXWayland({ platform: 'win32', env: waylandSession, argv: [], savedPreference: 'x11' }), false);
  // An X11 session never triggered Electron's Wayland default in the first place.
  assert.equal(shouldUseXWayland({ platform: 'linux', env: { DISPLAY: ':0' }, argv: [], savedPreference: 'x11' }), false);
});

test('shouldUseXWayland keeps native Wayland when no XWayland is reachable', () => {
  // Wayland-only setups (e.g. minimal sway without XWayland) would fail to
  // start at all under --ozone-platform=x11.
  assert.equal(
    shouldUseXWayland({ platform: 'linux', env: { WAYLAND_DISPLAY: 'wayland-1' }, argv: [], savedPreference: 'x11' }),
    false
  );
});

test('shouldUseXWayland never overrides an explicit --ozone-platform launch switch', () => {
  const env = { ...waylandSession, TOKEN_MONITOR_OZONE_PLATFORM: 'x11' };
  assert.equal(shouldUseXWayland({ platform: 'linux', env, argv: ['--ozone-platform=wayland'], savedPreference: 'x11' }), false);
  assert.equal(shouldUseXWayland({ platform: 'linux', env, argv: ['--ozone-platform=x11'], savedPreference: 'x11' }), false);
  assert.equal(shouldUseXWayland({ platform: 'linux', env, argv: ['--ozone-platform', 'auto'], savedPreference: 'x11' }), false);
});

function launchFixture({
  packaged = false,
  env = waylandSession,
  argv = ['electron', '.'],
  savedPreference = 'auto',
  spawnError,
  markCloseOnExec
} = {}) {
  const child = new EventEmitter();
  const calls = [];
  const switches = [];
  child.unref = () => calls.push(['unref']);
  const app = {
    isPackaged: packaged,
    exit: (code) => calls.push(['exit', code]),
    commandLine: { appendSwitch: (name, value) => switches.push(value === undefined ? [name] : [name, value]) }
  };
  startWithLinuxDisplayServer({
    app, platform: 'linux', env, argv, execPath: '/runtime/electron', savedPreference,
    start: () => calls.push(['start']), warn: (message) => calls.push(['warn', message]),
    ...(markCloseOnExec ? { markCloseOnExec } : { markCloseOnExec: () => ({ supported: false, marked: 0, skipped: 0 }) }),
    spawn: (...args) => { calls.push(['spawn', ...args]); if (spawnError) throw spawnError; return child; }
  });
  return { child, calls, switches };
}

test('native Wayland default starts directly and enables Wayland IME', () => {
  assert.equal(startWithXWayland, startWithLinuxDisplayServer);
  const { calls, switches } = launchFixture();
  assert.deepEqual(calls, [['start']]);
  assert.deepEqual(switches, [['enable-wayland-ime']]);

  const disabledEnv = launchFixture({ env: { ...waylandSession, TOKEN_MONITOR_WAYLAND_IME: '0' } });
  assert.deepEqual(disabledEnv.calls, [['start']]);
  assert.deepEqual(disabledEnv.switches, []);

  const disabledFlag = launchFixture({ argv: ['electron', '.', '--disable-wayland-ime'] });
  assert.deepEqual(disabledFlag.calls, [['start']]);
  assert.deepEqual(disabledFlag.switches, []);

  const alreadySet = launchFixture({ argv: ['electron', '.', '--enable-wayland-ime'] });
  assert.deepEqual(alreadySet.calls, [['start']]);
  assert.deepEqual(alreadySet.switches, []);
});

test('packaged AppImage XWayland relaunch marks FDs close-on-exec and strips stacked AppImage env overlays', () => {
  const order = [];
  const { child, calls, switches } = launchFixture({
    packaged: true,
    savedPreference: 'x11',
    env: {
      ...waylandSession,
      APPIMAGE: '/app/Token-Monitor-0.128.0-arm64.AppImage',
      APPDIR: '/tmp/.mount_Token-first',
      LD_LIBRARY_PATH: '/tmp/.mount_Token-first/usr/lib:/opt/libs',
      PATH: '/tmp/.mount_Token-first:/tmp/.mount_Token-first/usr/sbin:/usr/bin'
    },
    markCloseOnExec: (opts) => {
      order.push(['markCloseOnExec', opts.platform]);
      return { supported: true, marked: 3, skipped: 3 };
    }
  });
  assert.deepEqual(order, [['markCloseOnExec', 'linux']]);
  assert.deepEqual(switches, []);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'spawn');
  assert.equal(calls[0][1], '/app/Token-Monitor-0.128.0-arm64.AppImage');
  assert.deepEqual(calls[0][2], ['.', '--ozone-platform=x11']);
  assert.equal(calls[0][3].detached, true);
  assert.equal(calls[0][3].stdio, 'ignore');
  assert.equal(Object.hasOwn(calls[0][3].env, 'APPDIR'), false);
  assert.equal(calls[0][3].env.LD_LIBRARY_PATH, '/opt/libs');
  assert.equal(calls[0][3].env.PATH, '/usr/bin');
  child.emit('spawn');
  assert.deepEqual(calls.slice(1), [['unref'], ['exit', 0]]);
});

test('packaged XWayland launcher waits for spawn before detaching and exiting', () => {
  const { child, calls } = launchFixture({
    packaged: true,
    savedPreference: 'x11',
    env: { ...waylandSession, APPIMAGE: '/app/Token Monitor.AppImage' }
  });
  assert.deepEqual(calls, [['spawn', '/app/Token Monitor.AppImage', ['.', '--ozone-platform=x11'], { detached: true, stdio: 'ignore' }]]);
  child.emit('spawn');
  assert.deepEqual(calls.slice(1), [['unref'], ['exit', 0]]);
});

test('development XWayland relaunch ignores inherited APPIMAGE and retains the terminal until the child exits', () => {
  const { child, calls } = launchFixture({
    savedPreference: 'x11',
    env: { ...waylandSession, APPIMAGE: '/foreign.AppImage' }
  });
  assert.deepEqual(calls, [['spawn', '/runtime/electron', ['.', '--ozone-platform=x11'], { detached: false, stdio: 'inherit' }]]);
  child.emit('spawn');
  assert.equal(calls.length, 1);
  child.emit('exit', 3);
  assert.deepEqual(calls.slice(1), [['exit', 3]]);
});

test('extracted packaged builds without APPIMAGE use their executable for XWayland relaunch', () => {
  const { calls } = launchFixture({ packaged: true, savedPreference: 'x11' });
  assert.equal(calls[0][1], '/runtime/electron');
});

test('asynchronous spawn failure logs, configures Wayland fallback, and continues normal startup', () => {
  for (const packaged of [true, false]) {
    const { child, calls, switches } = launchFixture({ packaged, savedPreference: 'x11' });
    child.emit('error', new Error('ENOENT'));
    assert.deepEqual(calls.slice(1), [['warn', '[display] XWayland relaunch failed: ENOENT'], ['start']]);
    assert.deepEqual(switches, [['enable-wayland-ime']]);
  }
});

test('synchronous spawn failure also configures Wayland fallback and continues normal startup', () => {
  const { calls, switches } = launchFixture({ savedPreference: 'x11', spawnError: new Error('EACCES') });
  assert.deepEqual(calls.slice(1), [['warn', '[display] XWayland relaunch failed: EACCES'], ['start']]);
  assert.deepEqual(switches, [['enable-wayland-ime']]);
});

test('explicit backend skips relaunch and starts the widget once', () => {
  const wayland = launchFixture({ argv: ['electron', '.', '--ozone-platform=wayland'], savedPreference: 'x11' });
  assert.deepEqual(wayland.calls, [['start']]);
  assert.deepEqual(wayland.switches, [['enable-wayland-ime']]);

  const x11 = launchFixture({ argv: ['electron', '.', '--ozone-platform=x11'], savedPreference: 'auto' });
  assert.deepEqual(x11.calls, [['start']]);
  assert.deepEqual(x11.switches, []);
});

test('stripOzonePlatformArgs removes ozone platform switches before terminator only', () => {
  assert.deepEqual(
    stripOzonePlatformArgs(['.', '--ozone-platform=x11', '--foo', '--ozone-platform', 'wayland', '--', '--ozone-platform=x11']),
    ['.', '--foo', '--', '--ozone-platform=x11']
  );
  assert.deepEqual(stripOzonePlatformArgs(['.', '--ozone-platform', '--other']), ['.', '--other']);
});

test('normalizeLinuxDisplayServer and readSavedLinuxDisplayServer handle saved settings and fallbacks', (t) => {
  assert.equal(normalizeLinuxDisplayServer('auto'), 'auto');
  assert.equal(normalizeLinuxDisplayServer('WAYLAND'), 'wayland');
  assert.equal(normalizeLinuxDisplayServer('x11'), 'x11');
  assert.equal(normalizeLinuxDisplayServer('xwayland'), 'x11');
  assert.equal(normalizeLinuxDisplayServer('invalid', 'auto'), 'auto');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-display-server-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const configDir = path.join(tmp, 'Token Monitor');
  fs.mkdirSync(configDir, { recursive: true });
  fs.writeFileSync(path.join(configDir, 'settings.json'), JSON.stringify({ linuxDisplayServer: 'x11' }));

  assert.equal(readSavedLinuxDisplayServer({ env: { XDG_CONFIG_HOME: tmp }, argv: ['electron', '.'] }), 'x11');
  assert.equal(readSavedLinuxDisplayServer({ app: { getPath: () => tmp }, env: {}, argv: ['electron', '.'] }), 'x11');

  const customDir = path.join(tmp, 'custom-profile');
  fs.mkdirSync(customDir, { recursive: true });
  fs.writeFileSync(path.join(customDir, 'settings.json'), JSON.stringify({ linuxDisplayServer: 'wayland' }));
  assert.equal(readSavedLinuxDisplayServer({ env: { XDG_CONFIG_HOME: tmp }, argv: ['electron', '.', `--user-data-dir=${customDir}`] }), 'wayland');
  assert.equal(readSavedLinuxDisplayServer({ env: { XDG_CONFIG_HOME: path.join(tmp, 'missing') }, argv: ['electron', '.'] }), 'auto');
});

test('resolveLinuxDisplayServerInfo and Wayland IME helpers describe active Linux backends', () => {
  assert.equal(resolveLinuxDisplayServerInfo({ platform: 'darwin', env: waylandSession, argv: [] }), null);
  assert.equal(isNativeWayland({ platform: 'linux', env: waylandSession, argv: [] }), true);
  assert.equal(shouldEnableWaylandIme({ platform: 'linux', env: waylandSession, argv: [] }), true);
  assert.equal(configureWaylandSwitches({ platform: 'linux', env: { DISPLAY: ':0' }, argv: [] }), false);

  assert.deepEqual(resolveLinuxDisplayServerInfo({
    platform: 'linux',
    env: waylandSession,
    argv: ['electron', '.'],
    savedPreference: 'auto'
  }), {
    backend: 'wayland',
    sessionType: 'wayland',
    configured: 'auto',
    envOverride: null,
    cliOverride: null,
    canPositionWindow: false,
    canSwitch: true,
    waylandImeEnabled: true
  });

  assert.deepEqual(resolveLinuxDisplayServerInfo({
    platform: 'linux',
    env: { ...waylandSession, TOKEN_MONITOR_OZONE_PLATFORM: 'x11' },
    argv: ['electron', '.', '--ozone-platform=x11'],
    savedPreference: 'x11'
  }), {
    backend: 'xwayland',
    sessionType: 'wayland',
    configured: 'x11',
    envOverride: 'x11',
    cliOverride: 'x11',
    canPositionWindow: true,
    canSwitch: true,
    waylandImeEnabled: false
  });

  assert.deepEqual(resolveLinuxDisplayServerInfo({
    platform: 'linux',
    env: { DISPLAY: ':0' },
    argv: ['electron', '.'],
    savedPreference: 'auto'
  }), {
    backend: 'x11',
    sessionType: 'x11',
    configured: 'auto',
    envOverride: null,
    cliOverride: null,
    canPositionWindow: true,
    canSwitch: false,
    waylandImeEnabled: false
  });
});

test('window positioning is available on X11 but not native Wayland', () => {
  for (const argv of [[], ['--ozone-platform=wayland'], ['--ozone-platform', 'wayland'], ['--ozone-platform=auto']]) {
    assert.equal(canPositionWindow({ platform: 'linux', env: waylandSession, argv }), false);
  }
  for (const argv of [['--ozone-platform=x11'], ['--ozone-platform', 'x11']]) {
    assert.equal(canPositionWindow({ platform: 'linux', env: waylandSession, argv }), true);
  }
  assert.equal(canPositionWindow({ platform: 'linux', env: { DISPLAY: ':0' }, argv: [] }), true);
  assert.equal(canPositionWindow({ platform: 'darwin', env: waylandSession, argv: [] }), true);
});

test('native Wayland resizes preserve saved coordinates in the actual persistence callback', () => {
  const main = fs.readFileSync(path.join(__dirname, '../../src/electron/main.js'), 'utf8');
  const source = main.slice(main.indexOf('function persistWindowBounds('), main.indexOf('function collapseFloatingBubble('))
    + main.slice(main.indexOf('function persistBoundsSoon()'), main.indexOf('function applyZoomFactor'));
  for (const positionable of [false, true]) {
    let pending;
    let saves = 0;
    const settings = { windowBounds: { x: 330, y: 148, width: 480, height: 620 } };
    const context = {
      settings, mainWindow: { isDestroyed: () => false, getBounds: () => ({ x: 0, y: 0, width: 500, height: 640 }) },
      shouldPersistWindowBounds: () => true, stopPersistBoundsTimer: () => {},
      setTimeout: (fn) => { pending = fn; }, persistBoundsTimer: null,
      canPositionWindow: () => positionable, floatingBubbleState: { collapsed: false },
      keepIntendedSize: require('../../src/electron/windowState').keepIntendedSize, restoredBounds: saved => saved,
      saveSettings: () => { saves++; }
    };
    vm.runInNewContext(source + '\npersistBoundsSoon();', context);
    pending();
    assert.deepEqual(JSON.parse(JSON.stringify(settings.windowBounds)), { x: positionable ? 0 : 330, y: positionable ? 0 : 148, width: 500, height: 640 });
    assert.equal(saves, 1);
  }
});

test('package entry selects the backend before loading main', () => {
  const root = path.join(__dirname, '../..');
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.main, 'src/electron/launch.js');
  assert.equal(pkg.desktopName, 'token-monitor.desktop');
  assert.equal(pkg.build.linux.syncDesktopName, true);
  const entry = fs.readFileSync(path.join(root, pkg.main), 'utf8');
  assert.match(entry, /startWithLinuxDisplayServer\(\{ app, start: \(\) => require\('\.\/main'\) \}\)/);
});

test('launcher inserts its backend before the switch terminator and preserves following data', () => {
  const { calls } = launchFixture({ savedPreference: 'x11', argv: ['electron', '.', '--', '--ozone-platform=wayland', 'payload'] });
  assert.deepEqual(calls, [['spawn', '/runtime/electron', ['.', '--ozone-platform=x11', '--', '--ozone-platform=wayland', 'payload'], { detached: false, stdio: 'inherit' }]]);
});

test('explicit native Wayland keeps saved coordinates without WAYLAND_DISPLAY', () => {
  for (const argv of [['--ozone-platform=wayland'], ['--ozone-platform', 'wayland']]) {
    assert.equal(canPositionWindow({ platform: 'linux', env: { DISPLAY: ':0' }, argv }), false);
  }
});

test('backend-looking data after the terminator is not an effective switch', () => {
  assert.equal(shouldUseXWayland({ platform: 'linux', env: waylandSession, argv: ['--', '--ozone-platform=wayland'], savedPreference: 'x11' }), true);
  assert.equal(canPositionWindow({ platform: 'linux', env: waylandSession, argv: ['--', '--ozone-platform=x11'] }), false);
  assert.equal(canPositionWindow({ platform: 'linux', env: { DISPLAY: ':0' }, argv: ['--', '--ozone-platform=wayland'] }), true);
});

test('suppressLinuxSystemContextMenu cancels system-context-menu on Linux X11 and XWayland', () => {
  for (const envAndArgv of [
    { env: { DISPLAY: ':0' }, argv: [] },
    { env: waylandSession, argv: ['electron', '.', '--ozone-platform=x11'] }
  ]) {
    const win = new EventEmitter();
    let prevented = 0;
    assert.equal(suppressLinuxSystemContextMenu(win, { platform: 'linux', ...envAndArgv }), true);
    win.emit('system-context-menu', { preventDefault: () => { prevented += 1; } });
    assert.equal(prevented, 1);

    // Calling again on the same window must not stack duplicate listeners.
    assert.equal(suppressLinuxSystemContextMenu(win, { platform: 'linux', ...envAndArgv }), true);
    assert.equal(win.listenerCount('system-context-menu'), 1);
  }
});

test('suppressLinuxSystemContextMenu skips non-Linux, native Wayland, and unusable windows', () => {
  for (const options of [
    { platform: 'win32', env: { DISPLAY: ':0' }, argv: [] },
    { platform: 'darwin', env: { DISPLAY: ':0' }, argv: [] },
    { platform: 'linux', env: waylandSession, argv: [] },
    { platform: 'linux', env: { DISPLAY: ':0' }, argv: ['--ozone-platform=wayland'] }
  ]) {
    const win = new EventEmitter();
    let prevented = 0;
    assert.equal(suppressLinuxSystemContextMenu(win, options), false);
    assert.equal(win.listenerCount('system-context-menu'), 0);
    win.emit('system-context-menu', { preventDefault: () => { prevented += 1; } });
    assert.equal(prevented, 0);
  }

  assert.equal(suppressLinuxSystemContextMenu(null, { platform: 'linux', env: { DISPLAY: ':0' }, argv: [] }), false);
  const destroyed = new EventEmitter();
  destroyed.isDestroyed = () => true;
  assert.equal(suppressLinuxSystemContextMenu(destroyed, { platform: 'linux', env: { DISPLAY: ':0' }, argv: [] }), false);
});

test('mainWindow and dashboardWindow install Linux X11 system context menu suppression', () => {
  const main = fs.readFileSync(path.join(__dirname, '../../src/electron/main.js'), 'utf8');
  const createWindowSection = main.slice(main.indexOf('function createWindow('), main.indexOf('function createDashboardWindow('));
  const createDashboardSection = main.slice(main.indexOf('function createDashboardWindow('), main.indexOf('async function getDashboardHistory('));
  assert.match(createWindowSection, /suppressLinuxSystemContextMenu\(win\)/);
  assert.match(createDashboardSection, /suppressLinuxSystemContextMenu\(win\)/);
});
