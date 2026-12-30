'use strict';

const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const {
  lightweightTrayMenuAction,
  normalizeLightweightPreferences,
  resolveShowTrayIconForLightweightPatch,
  shouldAutoEnterLightweightMode,
  shouldStartInLightweightMode,
  shouldUseNativeTrayFallbackInLightweight
} = require('../../src/electron/lightweightMode.mts');
const { normalizeWindowPatch, readWindowPreferences } = require('../../src/electron/settings/windowPreferences.mts');
const { shouldQuitOnWindowClosed } = require('../../src/electron/windowLifecycle');
const { createPluginPages } = require('../../src/electron/plugins/pages');
const { buildTrayMenuTemplate, createTray } = require('../helpers/trayWithElectronStub');
const { desktopSettings } = require('../fixtures/desktopSettings');
const { LANGUAGE_OPTIONS, MESSAGES, translate } = require('../../src/electron/renderer/i18n');
const displaySettingsApi = require('../../src/electron/renderer/displaySettings');

const electronDir = path.join(__dirname, '../../src/electron');
const mainSource = fs.readFileSync(path.join(electronDir, 'main.js'), 'utf8');
const section = (first, next) => mainSource.slice(mainSource.indexOf(first), mainSource.indexOf(next, mainSource.indexOf(first)));

function createLifecycleFixture(platform = 'win32', configure = null) {
  const timers = new Set();
  const immediates = [];
  const windows = new Set();
  const summons = [];
  const surfaceEvents = [];
  const activationPolicies = [];
  const trayImages = [];
  const app = new EventEmitter();
  const powerMonitor = new EventEmitter();
  let quits = 0;
  let mainWindowsCreated = 0;
  let pluginPagesClosed = 0;
  let onboardingClosed = 0;
  let onboardingOpen = false;
  let idleGcRuns = 0;
  let pluginLimitsDemands = [];
  app.quit = () => { quits += 1; };

  class Window extends EventEmitter {
    constructor(options = {}) {
      super();
      windows.add(this);
      this.options = options;
      this.visible = false;
      this.bounds = { width: options.width || 340, height: options.height || 650 };
      this.rendererId = 17;
      this.url = 'file:///fixture.html';
      this.loading = false;
      this.crashed = false;
      const events = new EventEmitter();
      const loadQueries = [];
      let pageDestroyed = false;
      this.webContents = Object.assign(events, {
        loadQueries,
        getProcessId: () => this.rendererId,
        getURL: () => this.url,
        isLoadingMainFrame: () => this.loading,
        isDestroyed: () => pageDestroyed,
        close: () => { pageDestroyed = true; },
        isCrashed: () => this.crashed,
        send: channel => events.emit(channel, {}),
        setWindowOpenHandler() {},
        loadFile: (_file, loadOptions) => {
          loadQueries.push(loadOptions?.query || {});
          return Promise.resolve();
        }
      });
    }
    isDestroyed() { return !windows.has(this); }
    isVisible() { return this.visible; }
    isFocused() { return this.visible; }
    focus() {}
    getBounds() { return this.bounds; }
    setBounds(bounds) { this.bounds = bounds; }
    show() { this.visible = true; this.emit('show'); }
    hide() { this.visible = false; this.emit('hide'); }
    isMinimized() { return false; }
    setBackgroundColor() {}
    close() {
      const event = {
        defaultPrevented: false,
        preventDefault() { this.defaultPrevented = true; }
      };
      this.emit('close', event);
      if (!event.defaultPrevented) this.destroy();
    }
    destroy() {
      if (!windows.has(this)) return;
      windows.delete(this);
      if (![...windows].some(win => win.webContents === this.webContents)) this.webContents.close();
      this.emit('closed');
      if (!windows.size) app.emit('window-all-closed');
    }
  }

  const controller = kind => ({
    owns: win => win.kind === kind,
    isInteracting: () => false,
    isRunning: () => [...windows].some(win => win.kind === kind),
    setAppearance() {},
    stop(options = {}) {
      surfaceEvents.push(`${kind}:stop${options.preserveSummary ? ':preserveSummary' : ''}`);
      for (const win of [...windows]) if (this.owns(win)) win.destroy();
    },
    sync() {
      surfaceEvents.push(`${kind}:sync`);
      const win = new Window({});
      win.kind = kind;
    }
  });
  const edgeDockController = controller('dock');
  const notchController = {
    ...controller('notch'),
    isBlurWindow: win => win.kind === 'notch-blur',
    setLocked: value => surfaceEvents.push(`notch:locked:${value}`)
  };
  const defaultTrayIcon = { id: 'default-app-icon' };
  const barsTrayIcon = { id: 'bars-icon' };
  const context = vm.createContext({
    app, powerMonitor, path, console: { log() {}, warn() {} }, performance, __dirname: electronDir, process: { platform },
    mainWindow: null, dashboardWindow: null, dashboardWindowReady: false,
    antigravityManagerWindow: null, antigravityManagerWindowReady: false,
    antigravityManagerService: { cancelOAuthLogin() { surfaceEvents.push('ag:cancelOAuth'); } },
    onboardingController: {
      isOpen: () => onboardingOpen,
      close: () => { onboardingOpen = false; onboardingClosed += 1; }
    },
    onboardingDeferredInitialReveal: false,
    pluginRuntime: {
      closePages: () => { pluginPagesClosed += 1; },
      demandLimits: (active, owner) => { pluginLimitsDemands.push([active, owner]); }
    },
    quitRequested: false, lastRendererStatsFingerprint: 'old',
    previewZoomFactor: null,
    idleHeapCollector: {
      resetThreshold() {},
      run: async opts => { idleGcRuns += 1; surfaceEvents.push(`gc:${opts?.includeRenderers === false ? 'main' : 'all'}`); }
    },
    rendererSnapshots: require('../../src/electron/statsPublisher').createRendererSnapshots({ source: () => 1 }),
    settings: {
      trayMode: false,
      showTrayIcon: true,
      lightweightMode: false,
      lightweightStartInBackground: false,
      edgeDockEnabled: true,
      notchEnabled: platform === 'darwin',
      trayContent: 'bars',
      zoomFactor: 1
    },
    BrowserWindow: class extends Window {
      constructor(options) { super(options); mainWindowsCreated += 1; }
    },
    BaseWindow: { getAllWindows: () => [...windows] },
    edgeDockController, notchController,
    limitsHistoryController: {
      isIdleWindow: win => win.kind === 'parked-history',
      hide() {},
      dispose() {
        surfaceEvents.push('history:dispose');
        for (const win of [...windows]) if (this.isIdleWindow(win)) win.destroy();
      }
    },
    ensureTray: () => true, destroyTray() {}, saveSettings: () => true, pushSettingsToRenderer() {},
    suspendWindowMaximized() {}, setWindowMaximizable() {},
    ensureEdgeDockController: () => edgeDockController,
    ensureNotchController: () => notchController,
    canUseEdgeDock: s => s?.edgeDockEnabled !== false,
    edgeDockAppearance() {}, edgeDockStats() {},
    dockSessionExpiry: { schedule() {}, cancel() { surfaceEvents.push('expiry:cancel'); } },
    updateDesktopLiveRate() { surfaceEvents.push('liveRate:update'); },
    edgeDockHasCurrentManualStats: () => false, latestStatsMatchCurrentSource: () => false,
    dockAppearancePreview: null,
    notchRateTimer: null,
    notchRateTrackers: new Map(),
    notchSummaryMode: () => 'sessions',
    notchSummaryLayout: () => null,
    ipcMain: new EventEmitter(),
    DEFAULT_WINDOW: { width: 340, height: 650 }, WINDOW_LIMITS: {},
    floatingBubbleState: { collapsed: false, side: null, pendingExpansion: null, suppressNextCollapse: false },
    mainWindowChrome: {}, rendererViewState: { breakdown: 'home' },
    tray: {
      isDestroyed: () => false,
      setTitle() {},
      setToolTip() {},
      setImage: img => trayImages.push(img?.id || 'unknown')
    },
    recentPopoverBlur: null, suppressNextBlurHide: false,
    refreshTrayContextMenu() { surfaceEvents.push('trayMenu:refresh'); },
    desktopQuotaStats() {}, electronPresentationStats() {}, latestStats: null,
    normalizeCurrency() {}, compactTokenDisplayOptions() {}, formatTrayText: () => '',
    trayLayoutApi: require('../../src/shared/trayLayout'), trayIconSources: new WeakMap(),
    isBarsTrayIconMode: require('../../src/shared/trayText').isBarsTrayIconMode,
    providerTrayIcons: { bars: barsTrayIcon },
    trayShowsTitle: () => platform === 'darwin',
    pickUsageTrayIconId() {},
    getDefaultTrayIcon: () => defaultTrayIcon,
    pluginWindowActions: { hide: win => win.hide() },
    ...require('../../src/electron/trayModeSettings.mts'),
    shouldAutoEnterLightweightMode,
    shouldStartInLightweightMode,
    shouldUseNativeTrayFallbackInLightweight,
    windowToggleShortcutAction: require('../../src/electron/windowShortcut').windowToggleShortcutAction,
    activateWindowAction: require('../../src/electron/windowLifecycle').activateWindowAction,
    shouldQuitOnWindowClosed,
    ...require('../../src/electron/statsPushPolicy'),
    isGeneratedTrayIconMode: require('../../src/shared/trayText').isGeneratedTrayIconMode,
    keepIntendedSize: require('../../src/electron/windowState').keepIntendedSize,
    popoverBounds: (_tray, width, height, { clickPoint }) => ({ width, height, x: clickPoint?.x }),
    restoredBounds: () => ({ width: 420, height: 660 }),
    clampZoom: value => value, applyZoomFactor() {}, ensureSettingsLoaded() {},
    createRetainedWindow: (_electron, options, previous) => {
      mainWindowsCreated += 1;
      const win = new Window(options);
      if (previous) win.webContents = previous.webContents;
      return win;
    },
    WebContentsView: {},
    mainWindowReplacementTask: Promise.resolve(), mainWindowReplacementEpoch: 0,
    captureRetainedWindowState: async () => {}, restoreRetainedWindowState: async () => {},
    windowsBackdropFallback: () => false, windowsAppliedBackdrop: () => 'acrylic',
    handoffWindow: require('../../src/electron/windowLifecycle').handoffWindow,
    restoreWindowMaximized() {},
    refreshWindowsBackdrop() {}, stopFloatingBubbleAutoCollapseTimer() {},
    appWindowIcon: () => ({}), floatingBubbleWindowChrome: () => ({}),
    floatingBubbleInitialRendererQuery: (_state, { viewState }) => ({ breakdown: viewState.breakdown }),
    applyMacActivationPolicy: state => activationPolicies.push(state || {}),
    applyMacSpaceBehavior() {}, suppressLinuxSystemContextMenu() {},
    applyWindowsChrome() {}, applyWindowSettings() {}, attachNativeMaterialVisibility() {}, applyNativeMaterial() {},
    syncTaskbarZOrder() {}, stopTaskbarZOrderKeeper() {}, syncPluginWindowVisibility() {}, handleZoomShortcut() {},
    scheduleMainWindowShowSync() {}, sendFloatingBubbleState() {}, sendMainWindowVisibility() {},
    restoreWindowMaximizedForReveal: () => false, revealWindow: win => win.show(),
    sendMainWindowEvent: channel => summons.push(channel),
    sendDesktopLiveRateToWidget: () => summons.push('liveRate:push'),
    normalizeTrayContent: value => value,
    trayUsagePeriod: require('../helpers/trayWithElectronStub').trayUsagePeriod,
    setTimeout(callback, ms) {
      const timer = { callback, ms, unref() { this.unrefed = true; } };
      timers.add(timer);
      return timer;
    },
    clearTimeout: timer => timers.delete(timer),
    setImmediate(callback) { immediates.push(callback); }
  });

  vm.runInContext([
    section('const MAIN_WINDOW_HIBERNATE_MS', 'function stopPersistBoundsTimer('),
    section('function intendedWindowBounds(', 'function applyZoomFactor('),
    section('function rendererHiddenStatsNeeded(', 'function mainWindowStatsPushWanted('),
    section('function syncPluginQuotaSurfaceDemand(', 'let pluginQuotaRepaintPending'),
    section('function updateTrayDisplay(', 'function recordDiagnosticEvent('),
    section('function setTrayContentFromMenu(', 'function setEdgeDockFromMenu('),
    section('function showPopover(', 'function currentWindowToggleShortcutStatus('),
    section('function canUseNotch(', '// The dock renderer'),
    section('function syncDockSurfaces(', 'function sendStatsPresentationToRenderer('),
    section('function handleWindowToggleShortcut(', 'function trayMenuLocale('),
    section('function enterTrayMode(', 'const sourceLifecycle'),
    section('function loadWindowFile(', 'function handleZoomShortcut('),
    section('function replaceMainWindow(', 'function discardFailedDashboardWindow('),
    section("app.on('activate',", '  startPluginRuntime();'),
    section('function suspendScreenUi(', 'app.whenReady().then('),
    section("powerMonitor.on('lock-screen', suspendScreenUi)", 'void sessionProxy.apply()'),
    section("app.on('second-instance'", '// Every window shares')
  ].join('\n'), context);

  if (configure) configure(context, { setOnboardingOpen: v => { onboardingOpen = v; } });
  context.startMainWindow();

  return {
    context,
    windows,
    summons,
    surfaceEvents,
    activationPolicies,
    trayImages,
    app,
    powerMonitor,
    quits: () => quits,
    mainWindowsCreated: () => mainWindowsCreated,
    pluginPagesClosed: () => pluginPagesClosed,
    onboardingClosed: () => onboardingClosed,
    idleGcRuns: () => idleGcRuns,
    pluginLimitsDemands: () => pluginLimitsDemands,
    lightweightActive: () => vm.runInContext('lightweightActive', context),
    mainWindowHibernated: () => vm.runInContext('mainWindowHibernated', context),
    addWindow(kind) {
      const win = new Window({});
      win.kind = kind;
      return win;
    },
    timer: ms => [...timers].find(timer => timer.ms === ms),
    fireTimer(ms) {
      const timer = [...timers].find(t => t.ms === ms);
      assert.ok(timer, `expected a ${ms} ms timer`);
      timers.delete(timer);
      timer.callback();
    },
    flushImmediates() {
      while (immediates.length) {
        const fn = immediates.shift();
        fn();
      }
    }
  };
}

test('lightweight preferences normalize safely with showTrayIcon guards', () => {
  const defaults = desktopSettings();
  assert.equal(defaults.lightweightMode, false);
  assert.equal(defaults.lightweightStartInBackground, false);

  assert.deepEqual(normalizeLightweightPreferences({ showTrayIcon: false, lightweightMode: true, lightweightStartInBackground: true }), {
    lightweightMode: false,
    lightweightStartInBackground: false
  });
  assert.deepEqual(normalizeLightweightPreferences({ showTrayIcon: true, lightweightMode: 'yes', lightweightStartInBackground: '1' }), {
    lightweightMode: true,
    lightweightStartInBackground: true
  });

  // Turning lightweight mode on restores the tray icon unless explicitly turned off.
  assert.equal(resolveShowTrayIconForLightweightPatch({ showTrayIcon: false }, { lightweightMode: true }), true);
  assert.equal(resolveShowTrayIconForLightweightPatch({ showTrayIcon: false }, { showTrayIcon: false, lightweightMode: true }), false);

  const restored = normalizeWindowPatch({ ...defaults, showTrayIcon: false }, { lightweightMode: true });
  assert.equal(restored.showTrayIcon, true);
  assert.equal(restored.lightweightMode, true);

  const disabledTray = normalizeWindowPatch(restored, { showTrayIcon: false });
  assert.equal(disabledTray.showTrayIcon, false);
  assert.equal(disabledTray.lightweightMode, false);
  assert.equal(disabledTray.lightweightStartInBackground, false);

  const loadedDisabled = readWindowPreferences(
    { ...defaults, showTrayIcon: false, lightweightMode: true, lightweightStartInBackground: true },
    { showTrayIcon: false, lightweightMode: true, lightweightStartInBackground: true }
  );
  assert.equal(loadedDisabled.lightweightMode, false);
  assert.equal(loadedDisabled.lightweightStartInBackground, false);
});

test('lightweight policy predicates guard startup, close, tray fallback and menu action', () => {
  assert.equal(shouldStartInLightweightMode({ showTrayIcon: true, lightweightMode: true, lightweightStartInBackground: true }), true);
  assert.equal(shouldStartInLightweightMode({ showTrayIcon: true, lightweightMode: true, lightweightStartInBackground: true }, { onboardingShowing: true }), false);
  assert.equal(shouldStartInLightweightMode({ showTrayIcon: true, lightweightMode: false, lightweightStartInBackground: true }), false);
  assert.equal(shouldStartInLightweightMode({ showTrayIcon: false, lightweightMode: true, lightweightStartInBackground: true }), false);

  assert.equal(shouldAutoEnterLightweightMode({ showTrayIcon: true, lightweightMode: true }), true);
  assert.equal(shouldAutoEnterLightweightMode({ showTrayIcon: true, lightweightMode: true }, { hasDependentWindow: true }), false);
  assert.equal(shouldAutoEnterLightweightMode({ showTrayIcon: true, lightweightMode: true }, { quitRequested: true }), false);

  assert.equal(shouldUseNativeTrayFallbackInLightweight({ lightweightActive: true, trayContent: 'bars' }), true);
  assert.equal(shouldUseNativeTrayFallbackInLightweight({ lightweightActive: true, trayContent: 'custom' }), true);
  assert.equal(shouldUseNativeTrayFallbackInLightweight({ lightweightActive: true, trayContent: 'tokens' }), false);
  assert.equal(shouldUseNativeTrayFallbackInLightweight({ lightweightActive: false, trayContent: 'bars' }), false);

  assert.equal(lightweightTrayMenuAction({ lightweightActive: false }), 'enter');
  assert.equal(lightweightTrayMenuAction({ lightweightActive: true }), 'exit');

  for (const platform of ['win32', 'linux', 'darwin']) {
    assert.equal(shouldQuitOnWindowClosed({ platform, lightweightActive: true, windows: [] }), false, platform);
  }
});

test('tray menu exposes enter/exit lightweight mode and updates Linux D-Bus export on toggle', () => {
  const calls = [];
  const inactiveTemplate = buildTrayMenuTemplate({
    state: { lightweightAvailable: true, lightweightActive: false, trayContent: 'tokens', windowBehavior: 'floating' },
    onToggleLightweightMode: () => calls.push('toggle')
  });
  const enterItem = inactiveTemplate.find(item => item.label === 'Enter Lightweight Mode');
  assert.ok(enterItem);
  enterItem.click();
  assert.deepEqual(calls, ['toggle']);

  const activeTemplate = buildTrayMenuTemplate({
    state: { lightweightAvailable: true, lightweightActive: true, trayContent: 'tokens', windowBehavior: 'floating' },
    translate: (key, params) => translate('zh-CN', key, params)
  });
  assert.ok(activeTemplate.some(item => item.label === '退出轻量模式'));

  // Linux D-Bus menu re-exports when lightweightActive flips.
  const exported = [];
  let active = false;
  createTray({
    platform: 'linux',
    electron: {
      Menu: { buildFromTemplate: template => ({ template }) },
      Tray: class {
        isDestroyed() { return false; }
        on() {}
        setToolTip() {}
        setContextMenu(menu) { exported.push(menu.template); }
      },
      nativeImage: { createFromPath: () => ({ resize: () => ({}) }) }
    },
    getMenuState: () => ({ lightweightAvailable: true, lightweightActive: active, locale: 'en', trayContent: 'icon' }),
    onToggleLightweightMode: () => { active = !active; },
    onToggle() {}
  });
  assert.equal(exported.length, 1);
  const linuxEnter = exported[0].find(item => item.label === 'Enter Lightweight Mode');
  assert.ok(linuxEnter);
  linuxEnter.click();
  assert.equal(exported.length, 2);
  assert.ok(exported[1].some(item => item.label === 'Exit Lightweight Mode'));
});

for (const platform of /** @type {const} */ (['win32', 'darwin', 'linux'])) {
  test(`entering lightweight mode on ${platform} destroys every renderer window and keeps background app alive`, () => {
    const run = createLifecycleFixture(platform, (ctx, helpers) => {
      helpers.setOnboardingOpen(true);
    });
    const { context } = run;
    const mainWin = context.mainWindow;
    assert.ok(mainWin);
    const mainPage = mainWin.webContents;
    const dash = run.addWindow('dashboard');
    context.dashboardWindow = dash;
    const agWin = run.addWindow('ag-manager');
    context.antigravityManagerWindow = agWin;
    const dock = run.addWindow('dock');
    const notch = run.addWindow('notch');
    const history = run.addWindow('parked-history');
    context.floatingBubbleState.collapsed = true;

    const result = context.enterLightweightMode('tray-menu');
    assert.deepEqual({ ...result }, { ok: true, active: true });
    assert.equal(run.lightweightActive(), true);
    assert.equal(run.mainWindowHibernated(), true);
    assert.equal(mainWin.isDestroyed(), true);
    assert.equal(mainPage.isDestroyed(), true);
    assert.equal(dash.isDestroyed(), true);
    assert.equal(agWin.isDestroyed(), true);
    assert.equal(dock.isDestroyed(), true);
    assert.equal(notch.isDestroyed(), true);
    assert.equal(history.isDestroyed(), true);
    assert.equal(run.windows.size, 0, 'all renderer windows must be destroyed');
    assert.equal(context.mainWindow, null);
    assert.equal(context.dashboardWindow, null);
    assert.equal(context.antigravityManagerWindow, null);
    assert.equal(context.floatingBubbleState.collapsed, false);
    assert.equal(run.pluginPagesClosed(), 1);
    assert.equal(run.onboardingClosed(), 1);
    assert.equal(run.quits(), 0, 'destroying all windows must not quit in lightweight mode');
    assert.deepEqual({ ...run.activationPolicies.at(-1) }, { mainWindowVisible: false });
    assert.equal(run.trayImages.at(-1), 'default-app-icon', 'generated bar bitmaps must fall back to default native icon');
    assert.deepEqual(run.pluginLimitsDemands().at(-1), [false, 'desktop.native']);

    // Main-only GC runs after settling.
    run.fireTimer(1500);
    assert.equal(run.idleGcRuns(), 1);
    assert.ok(run.surfaceEvents.includes('gc:main'));

    // While in lightweight standby, tray updates, dock syncs, and screen lock/unlock never recreate windows.
    const countBefore = run.mainWindowsCreated();
    context.updateTrayDisplay();
    context.syncDockSurfaces();
    context.setTrayContentFromMenu('tokens');
    run.powerMonitor.emit('lock-screen');
    run.powerMonitor.emit('unlock-screen');
    assert.equal(run.mainWindowsCreated(), countBefore);
    assert.equal(run.windows.size, 0);

    // Waking via tray click restores main window and configured auxiliary surfaces.
    context.handleTrayToggle(context.tray, { x: 40 }, false, false, true);
    assert.equal(run.lightweightActive(), false);
    assert.equal(run.mainWindowsCreated(), countBefore + 1);
    assert.ok(context.mainWindow && !context.mainWindow.isDestroyed());
    assert.ok(run.surfaceEvents.includes('dock:sync'));
    if (platform === 'darwin') assert.ok(run.surfaceEvents.includes('notch:sync'));
  });
}

test('entering lightweight mode fails safely if tray icon cannot be created', () => {
  const run = createLifecycleFixture('win32', ctx => {
    ctx.tray = null;
    ctx.ensureTray = () => false;
  });
  const mainWin = run.context.mainWindow;
  const result = run.context.enterLightweightMode('manual');
  assert.deepEqual({ ...result }, { ok: false, active: false, reason: 'tray_unavailable' });
  assert.equal(run.lightweightActive(), false);
  assert.equal(mainWin.isDestroyed(), false);
});

test('closing main window auto-enters lightweight mode when enabled, or waits for open Dashboard', () => {
  const run = createLifecycleFixture('win32', ctx => {
    ctx.settings.lightweightMode = true;
  });
  const { context } = run;
  context.mainWindow.show();

  // With Dashboard open, closing main window only hides it instead of nuking Dashboard.
  const dash = run.addWindow('dashboard');
  context.dashboardWindow = dash;
  context.mainWindow.close();
  assert.equal(run.lightweightActive(), false);
  assert.equal(context.mainWindow.isDestroyed(), false);
  assert.equal(context.mainWindow.isVisible(), false);
  assert.equal(dash.isDestroyed(), false);

  // Closing Dashboard later transitions cleanly into lightweight standby without quitting Windows.
  context.dashboardWindow = null;
  dash.destroy();
  context.maybeAutoEnterLightweightWhenIdle('dashboard-closed');
  run.flushImmediates();
  assert.equal(run.lightweightActive(), true);
  assert.equal(run.windows.size, 0);
  assert.equal(run.quits(), 0);

  // Wake via shortcut, then hide via shortcut -> enters lightweight mode again.
  context.handleWindowToggleShortcut();
  assert.equal(run.lightweightActive(), false);
  assert.ok(context.mainWindow);
  context.mainWindow.show();
  context.handleWindowToggleShortcut();
  assert.equal(run.lightweightActive(), true);
  assert.equal(run.windows.size, 0);
  assert.equal(run.quits(), 0);
});

test('tray popover hide debounces auto-entry and cancels if reopened or Dashboard opens', () => {
  const run = createLifecycleFixture('darwin', ctx => {
    ctx.settings.trayMode = true;
    ctx.settings.lightweightMode = true;
  });
  const { context } = run;
  context.mainWindow.show();
  context.hidePopover();
  assert.ok(run.timer(250));
  assert.equal(run.lightweightActive(), false);

  // A dependent window appearing during the grace period cancels auto-entry.
  const dash = run.addWindow('dashboard');
  run.fireTimer(250);
  assert.equal(run.lightweightActive(), false);
  assert.equal(context.mainWindow.isDestroyed(), false);

  // Without dependent windows, hiding popover enters lightweight mode cleanly.
  dash.destroy();
  context.mainWindow.show();
  context.hidePopover();
  run.fireTimer(250);
  assert.equal(run.lightweightActive(), true);
  assert.equal(run.windows.size, 0);
});

test('startMainWindow launches directly in lightweight standby when configured and onboarding is finished', () => {
  for (const platform of /** @type {const} */ (['win32', 'darwin', 'linux'])) {
    const run = createLifecycleFixture(platform, ctx => {
      ctx.settings.lightweightMode = true;
      ctx.settings.lightweightStartInBackground = true;
    });
    assert.equal(run.lightweightActive(), true, platform);
    assert.equal(run.mainWindowHibernated(), true, platform);
    assert.equal(run.mainWindowsCreated(), 0, platform);
    assert.equal(run.context.mainWindow, null, platform);
  }

  // First-launch onboarding suppresses silent lightweight startup.
  const onboardingRun = createLifecycleFixture('win32', ctx => {
    ctx.settings.lightweightMode = true;
    ctx.settings.lightweightStartInBackground = true;
    ctx.onboardingDeferredInitialReveal = true;
  });
  assert.equal(onboardingRun.lightweightActive(), false);
  assert.equal(onboardingRun.mainWindowsCreated(), 1);
});

test('pluginPages.closeAll destroys detached pages without breaking future page opens', () => {
  const ipcHandlers = new Map();
  const created = [];
  class FakeBrowserWindow extends EventEmitter {
    constructor() {
      super();
      this.destroyed = false;
      this.visible = true;
      this.webContents = Object.assign(new EventEmitter(), {
        setWindowOpenHandler() {},
        send() {},
        reload() {}
      });
      created.push(this);
    }
    isDestroyed() { return this.destroyed; }
    isVisible() { return this.visible; }
    isMinimized() { return false; }
    show() { this.visible = true; }
    restore() {}
    focus() {}
    loadFile() { return Promise.resolve(); }
    destroy() {
      if (this.destroyed) return;
      this.destroyed = true;
      this.emit('closed');
    }
  }
  const demands = [];
  const pages = createPluginPages({
    BrowserWindow: /** @type {any} */ (FakeBrowserWindow),
    ipcMain: /** @type {any} */ ({
      handle: (channel, fn) => ipcHandlers.set(channel, fn),
      removeHandler: channel => ipcHandlers.delete(channel)
    }),
    manager: /** @type {any} */ ({
      list: () => ({ plugins: [{ id: 'demo', name: 'Demo', status: 'active', views: [{ ref: 'demo/main', surfaces: ['page'] }] }] }),
      payload: () => ({ appearance: {}, views: {} }),
      onViews: () => () => {},
      onChanged: () => () => {},
      setSurfaceDemand: () => {}
    }),
    getSettings: () => ({}),
    getLocale: () => 'en',
    onDemand: refs => demands.push(refs)
  });

  pages.open('demo/main');
  assert.equal(created.length, 1);
  pages.closeAll();
  assert.equal(created[0].isDestroyed(), true);
  assert.deepEqual(demands.at(-1), []);
  assert.equal(ipcHandlers.has('pluginPage:metadata'), true, 'closeAll keeps IPC handlers live for wake');

  // Reopening after lightweight exit still works cleanly.
  pages.open('demo/main');
  assert.equal(created.length, 2);
  assert.equal(created[1].isDestroyed(), false);
});

test('displaySettings renders Lightweight Mode card on Main tab and localizes platform copy across all locales', () => {
  const html = fs.readFileSync(path.join(electronDir, 'renderer', 'index.html'), 'utf8');
  assert.match(html, /class="settings-subgroup settings-lightweight-group"/);
  assert.match(html, /id="lightweightModeInput"/);
  assert.match(html, /id="lightweightStartInBackgroundInput"/);
  assert.match(html, /id="enterLightweightModeButton"/);

  const keys = [
    'trayMenu.enterLightweightMode',
    'trayMenu.exitLightweightMode',
    'settings.display.lightweightTitle',
    'settings.display.lightweightMode',
    'settings.display.lightweightModeNote',
    'settings.display.lightweightStartInBackground',
    'settings.display.lightweightStartInBackgroundNote',
    'settings.display.lightweightNowLabel',
    'settings.display.lightweightNowNote',
    'settings.display.lightweightEnterNow',
    'settings.summary.lightweight'
  ];
  for (const { value: locale } of LANGUAGE_OPTIONS.filter(option => option.value !== 'auto')) {
    for (const key of keys) {
      assert.ok(MESSAGES[locale][key]?.trim(), `${locale}: missing ${key}`);
    }
    assert.ok(MESSAGES[locale]['settings.display.lightweightModeNote@darwin']?.trim(), `${locale}: missing @darwin note`);
    assert.ok(MESSAGES[locale]['settings.display.lightweightStartInBackgroundNote@darwin']?.trim(), `${locale}: missing @darwin startup note`);
    assert.ok(MESSAGES[locale]['settings.display.lightweightNowNote@darwin']?.trim(), `${locale}: missing @darwin action note`);
  }

  // Verify displaySettings wraps .settings-lightweight-group in a second card inside #display-page-main.
  class FakeNode {
    constructor(tag = 'div', id = '', className = '') {
      this.tagName = tag.toUpperCase();
      this.id = id;
      this.className = className;
      this.children = [];
      this.parent = null;
      this.dataset = {};
      this.attributes = {};
      this.hidden = false;
      this.tabIndex = 0;
      this.textContent = '';
      this.style = {};
      const tokens = () => new Set(String(this.className || '').split(/\s+/).filter(Boolean));
      this.classList = {
        toggle: (name, force) => {
          const s = tokens();
          const next = force === undefined ? !s.has(name) : Boolean(force);
          if (next) s.add(name); else s.delete(name);
          this.className = [...s].join(' ');
          return next;
        },
        contains: name => tokens().has(name)
      };
    }
    append(...nodes) {
      for (const node of nodes) {
        if (!node) continue;
        if (node.parent) node.parent.children = node.parent.children.filter(c => c !== node);
        node.parent = this;
        this.children.push(node);
      }
    }
    addEventListener() {}
    setAttribute(name, value) { this.attributes[name] = String(value); }
    matches(selector) {
      if (selector.startsWith('#')) return this.id === selector.slice(1);
      if (selector.startsWith('.')) return this.classList.contains(selector.slice(1));
      if (selector === '[data-i18n]') return Boolean(this.dataset.i18n);
      return false;
    }
    querySelector(selector) {
      for (const child of this.children) {
        if (child.matches(selector)) return child;
        const nested = child.querySelector(selector);
        if (nested) return nested;
      }
      return null;
    }
    querySelectorAll(selector) {
      const out = [];
      for (const child of this.children) {
        if (child.matches(selector)) out.push(child);
        out.push(...child.querySelectorAll(selector));
      }
      return out;
    }
  }
  const root = new FakeNode('div');
  const mainGroup = new FakeNode('div', '', 'settings-subgroup settings-window-group');
  const lightweightGroup = new FakeNode('div', '', 'settings-subgroup settings-lightweight-group');
  root.append(mainGroup, lightweightGroup);
  const doc = {
    createElement: tag => new FakeNode(tag),
    getElementById: () => null
  };
  displaySettingsApi.create({
    document: doc,
    root,
    t: key => translate('zh-CN', key, {}, 'win32'),
    platform: () => 'win32',
    settings: () => ({})
  });
  const mainPage = root.querySelector('#display-page-main');
  assert.ok(mainPage);
  assert.equal(mainPage.children.length, 2, 'Main tab should include Window card and Lightweight Mode card');
  assert.equal(mainPage.children[1].querySelector('.settings-group-header').children[0].textContent, '轻量模式');
});

for (const platform of ['linux', 'win32']) {
  test(`updateTrayDisplay skips redundant setImage and setToolTip calls on ${platform} when tray appearance is unchanged`, () => {
    let tooltipCalls = 0;
    const run = createLifecycleFixture(platform, (ctx) => {
      ctx.settings.trayContent = 'icon';
      ctx.tray.setToolTip = () => { tooltipCalls += 1; };
    });
    const { context } = run;
    context.enterLightweightMode('manual');
    const imagesAfterEnter = run.trayImages.length;
    const tooltipsAfterEnter = tooltipCalls;
    assert.equal(imagesAfterEnter, 1);
    assert.equal(tooltipsAfterEnter, 1);

    // Repeated stats pushes while the tray icon is static must not rewrite the tray icon or tooltip.
    context.updateTrayDisplay();
    context.updateTrayDisplay();
    context.updateTrayDisplay();
    assert.equal(run.trayImages.length, imagesAfterEnter);
    assert.equal(tooltipCalls, tooltipsAfterEnter);

    // Exiting lightweight mode into a different icon updates setImage once without re-sending setToolTip.
    context.settings.trayContent = 'bars';
    context.exitLightweightMode({ revealMain: false });
    assert.equal(run.trayImages.length, imagesAfterEnter + 1);
    assert.equal(run.trayImages.at(-1), 'bars-icon');
    assert.equal(tooltipCalls, tooltipsAfterEnter);
  });
}

test('main.js wires Linux AppImage updater FD hygiene and autostart migration hooks', () => {
  assert.match(mainSource, /autoUpdater\.on\('appimage-filename-updated'/);
  assert.match(mainSource, /linuxAutostart\.updateAutostartPath\(/);
  assert.match(mainSource, /linuxAutostart\.refreshStaleAutostart\(\)/);
  assert.match(mainSource, /prepareLinuxProcessEnvForRelaunch\(\)[\s\S]*markInheritedFdsCloseOnExec\(\)[\s\S]*autoUpdater\.quitAndInstall\(/);
});
