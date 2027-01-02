'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const rendererDir = path.resolve(__dirname, '../src/electron/renderer');
const i18n = require('../src/electron/renderer/i18n');

function readRenderer(name) {
  return fs.readFileSync(path.join(rendererDir, name), 'utf8');
}

function extractFunction(source, name, nextToken) {
  const start = source.indexOf(name);
  assert.notEqual(start, -1, `${name} should exist`);
  const end = source.indexOf(nextToken, start + name.length);
  assert.notEqual(end, -1, `${nextToken} should follow ${name}`);
  return source.slice(start, end);
}

test('antigravityManager.html loads every script dependency in valid order and on disk', () => {
  const html = readRenderer('antigravityManager.html');
  const scripts = [...html.matchAll(/<script\s+src="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(scripts.length >= 8);

  for (const src of scripts) {
    const abs = path.resolve(rendererDir, src);
    assert.equal(fs.existsSync(abs), true, `script must exist on disk: ${src}`);
  }

  const idxCatalog = scripts.indexOf('../../shared/clientCatalog.js');
  const idxVendor = scripts.indexOf('../../shared/vendorPresentation.js');
  const idxTheme = scripts.indexOf('themePresets.js');
  const idxFont = scripts.indexOf('../../shared/fontSettings.js');
  const idxMain = scripts.indexOf('antigravityManager.js');

  assert.ok(idxCatalog >= 0 && idxVendor > idxCatalog && idxTheme > idxVendor,
    'clientCatalog and vendorPresentation must load before themePresets.js');
  assert.ok(idxFont >= 0 && idxFont < idxMain, '../../shared/fontSettings.js must load before antigravityManager.js');
});

test('antigravityManager HTML and JS i18n keys and placeholders have full 7-locale parity', () => {
  const html = readRenderer('antigravityManager.html');
  const js = readRenderer('antigravityManager.js');
  const indexHtml = readRenderer('index.html');
  const locales = Object.keys(i18n.MESSAGES);
  assert.deepEqual(locales.sort(), ['en', 'es', 'ja', 'ko', 'pt-BR', 'zh-CN', 'zh-TW']);

  const usedKeys = new Set();
  for (const match of html.matchAll(/data-i18n(?:-[a-z-]+)?="([^"]+)"/g)) usedKeys.add(match[1]);
  for (const match of js.matchAll(/\bt\(\s*['"]([^'"]+)['"]/g)) usedKeys.add(match[1]);
  for (const match of indexHtml.matchAll(/data-i18n(?:-[a-z-]+)?="([^"]*(?:antigravity|agManager)[^"]*)"/gi)) {
    usedKeys.add(match[1]);
  }
  for (const slot of ['classic', 'ide', 'agy', 'acp']) usedKeys.add(`agManager.slot.${slot}`);

  assert.ok(usedKeys.size > 80);
  const placeholders = (text) => [...String(text).matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map((m) => m[1]).sort();

  for (const key of usedKeys) {
    const enValue = i18n.MESSAGES.en[key];
    assert.equal(typeof enValue, 'string', `en must define ${key}`);
    assert.ok(enValue.trim().length > 0, `en ${key} must be non-empty`);
    const enVars = placeholders(enValue);
    for (const locale of locales) {
      const value = i18n.MESSAGES[locale][key];
      assert.equal(typeof value, 'string', `${locale} must define ${key}`);
      assert.ok(value.trim().length > 0, `${locale} ${key} must be non-empty`);
      assert.deepEqual(placeholders(value), enVars, `${locale} placeholder mismatch for ${key}`);
    }
  }
});

test('antigravityManager renderer avoids unsafe HTML injection and native tooltips', () => {
  const html = readRenderer('antigravityManager.html');
  const js = readRenderer('antigravityManager.js');

  assert.doesNotMatch(js, /\b(?:innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b/);
  const jsWithoutDocTitle = js.replace(/\bdocument\.title\s*=/g, 'documentTitle =');
  assert.doesNotMatch(jsWithoutDocTitle, /\.title\s*=(?!=)|\.setAttribute\(\s*['"]title['"]/);
  assert.doesNotMatch(html, /\stitle=["']|data-i18n-title/);
});

test('antigravityManager.html exposes proper import label, localized aria-labels, and tab ARIA roles', () => {
  const html = readRenderer('antigravityManager.html');
  assert.match(html, /id="agmOpenImportBtn"[^>]*data-i18n="agManager\.openImport"/);
  assert.match(html, /id="agmTokenPasteInput"[^>]*data-i18n-placeholder="agManager\.tokenPastePlaceholder"/);
  for (const id of ['agmThemeToggle', 'agmMinBtn', 'agmCloseBtn', 'agmTargetClient', 'agmAutoSwitchMenuBtn', 'agmAutoSwitchPopover', 'agmRefreshMenuBtn', 'agmRefreshPopover', 'agmSearchInput', 'agmFilterChips', 'agmToggleModelsBtn', 'agmCloseImportDialog', 'agmCloseDeviceDialog']) {
    assert.match(html, new RegExp(`id="${id}"[^>]*data-i18n-aria-label="agManager\\.aria\\.`));
  }
  const tabMatches = [...html.matchAll(/role="tab"[^>]*aria-selected="(true|false)"[^>]*aria-controls="agmImportTab/g)];
  assert.equal(tabMatches.length, 3);
  const panelMatches = [...html.matchAll(/role="tabpanel"[^>]*aria-labelledby="agmTabBtn/g)];
  assert.equal(panelMatches.length, 3);
});

test('antigravityManager.css supports light theme, keyboard focus, menu stacking, and cancel split styling', () => {
  const css = readRenderer('antigravityManager.css');
  assert.match(css, /:root\.agm-light\s*\{/);
  assert.match(css, /\.agm-select option\s*\{[^}]*rgb\(var\(--panel-rgb\)\)[^}]*var\(--text\)/);
  assert.match(css, /button:focus-visible/);
  assert.match(css, /\.agm-card\.has-menu-open\s*\{[^}]*z-index:\s*25/);
  assert.match(css, /\.agm-more-menu\.is-below\s*\{/);
  assert.match(css, /\.agm-refresh-split > #agmCancelRefreshBtn\s*\{[^}]*border-radius:\s*0/);
  assert.match(css, /\.agm-popover\.align-left\s*\{/);
  assert.doesNotMatch(css, /\.hidden\s*\{/);
});

test('main window limitsToolsBar hides in every non-limits path and limits-tool-btn uses theme tokens', () => {
  const css = readRenderer('styles.css');
  const app = readRenderer('app.js');

  assert.doesNotMatch(css, /var\(--ink\)/, 'styles.css must not reference undefined --ink');
  const btnRule = css.match(/\.limits-tool-btn\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(btnRule, /color:\s*var\(--text\)/);
  assert.match(btnRule, /border:\s*1px solid var\(--line\)/);
  assert.match(btnRule, /rgba\(var\(--overlay-rgb\)/);
  assert.match(css, /\.footer-ag-manager-button:focus-visible\s*\{/);
  assert.match(css, /\.footer:has\(\.footer-update-actions\.is-disclosed\) (?:\.live-token-rate|:is\(\.live-token-rate,\s*\.live-token-rate-card\))/);

  const hidePeriodFn = extractFunction(app, 'function hidePeriodContentForMessage(', '\nfunction periodMenuButtons(');
  assert.match(hidePeriodFn, /els\.limitsToolsBar\?\.classList\.add\('hidden'\)/);

  const renderAppFn = extractFunction(app, 'function renderAppContent(', '\nfunction setStatus(');
  const pluginBranch = renderAppFn.slice(renderAppFn.indexOf('if (pluginPage)'), renderAppFn.indexOf('if (!state.stats)'));
  assert.match(pluginBranch, /els\.limitsToolsBar/);
  const elseBranch = renderAppFn.slice(renderAppFn.lastIndexOf('\n  } else {'));
  assert.match(elseBranch, /els\.limitsToolsBar\?\.classList\.add\('hidden'\)/);
});

test('antigravityManager formatting, capability inference, and bucket classification helpers work cleanly', () => {
  const js = readRenderer('antigravityManager.js');
  const snippet = [
    'const GENERIC_CAPABILITY_WORDS = new Set(["pro","flash","lite","ultra","high","medium","low","xhigh","image","exp","preview","disabled","thinking","tiered","models","model","wtu","weekly","5h","7d","hour","quota","pool","default","standard"]);',
    extractFunction(js, 'function formatResetCountdown(', '\nfunction isAbnormalAccount('),
    extractFunction(js, 'function isAbnormalAccount(', '\nfunction filteredAccounts('),
    extractFunction(js, 'function formatCompactTimestamp(', '\nfunction inferCapabilityPills('),
    extractFunction(js, 'function inferCapabilityPills(', '\nfunction renderSummaryAndControls('),
    extractFunction(js, 'function is5hBucket(', '\nfunction renderQuotaGridCell(')
  ].join('\n');

  const now = Date.UTC(2026, 10, 23, 12, 0, 0);
  const ctx = {
    Date: class MockDate extends Date {
      constructor(...args) {
        if (args.length === 0) super(now);
        else super(...args);
      }
      static now() { return now; }
      static parse(v) { return Date.parse(v); }
    },
    t: (key) => (key === 'agManager.resetReady' ? 'Ready' : key)
  };
  vm.runInNewContext(snippet, ctx);

  assert.equal(ctx.formatResetCountdown(''), '—');
  assert.equal(ctx.formatResetCountdown('not-a-date'), '—');
  assert.equal(ctx.formatResetCountdown(new Date(now - 5000).toISOString()), 'Ready');
  assert.equal(ctx.formatResetCountdown(new Date(now + 4 * 60 * 1000).toISOString()), '4m');
  assert.equal(ctx.formatResetCountdown(new Date(now + 3 * 3600 * 1000 + 25 * 60 * 1000).toISOString()), '3h 25m');
  assert.equal(ctx.formatResetCountdown(new Date(now + 2 * 86400 * 1000 + 5 * 3600 * 1000).toISOString()), '2d 5h');

  assert.equal(ctx.isAbnormalAccount({ disabled: false, banned: false, validationBlocked: false, quota: { isForbidden: false } }), false);
  assert.equal(ctx.isAbnormalAccount({ quota: { isForbidden: true } }), true);
  assert.equal(ctx.isAbnormalAccount({ banned: true }), true);

  assert.equal(ctx.pctToneClass(0), 'is-low');
  assert.equal(ctx.pctToneClass(15), 'is-low');
  assert.equal(ctx.pctToneClass(16), 'is-warn');
  assert.equal(ctx.pctToneClass(50), 'is-warn');
  assert.equal(ctx.pctToneClass(51), '');

  const pills = ctx.inferCapabilityPills({
    quota: {
      models: [
        { name: 'gemini-4.0-argon-high' },
        { name: 'claude-sonnet-4-6' },
        { name: 'gpt-oss-120b' }
      ]
    }
  });
  assert.deepEqual(JSON.parse(JSON.stringify(pills)), [
    { label: 'Argon', tone: 'violet' },
    { label: 'Claude 4.6', tone: 'amber' }
  ]);

  const flagshipPills = ctx.inferCapabilityPills({
    quota: {
      groups: [
        {
          displayName: 'Gemini Models',
          description: 'Models within this group: Gemini 4 Neon, Gemini 4 Carbon, Gemini 4 Argon, Gemini 4 Hydrogen, Orchestrator (Neon), Gemini 3.8 Flash',
          buckets: []
        },
        {
          displayName: 'Claude and GPT models',
          description: 'Models within this group: Claude Opus 5.5, Claude Sonnet 5.5, GPT-OSS 120B',
          buckets: []
        }
      ],
      models: [
        { name: 'gemini-4-argon-high' },
        { name: 'gemini-4-hydrogen-high' },
        { name: 'gemini-4-neon-xhigh' },
        { name: 'claude-sonnet-4-6' },
        { name: 'claude-opus-5-5-high' },
        { name: 'gpt-oss-120b-medium' }
      ]
    }
  });
  assert.deepEqual(JSON.parse(JSON.stringify(flagshipPills)), [
    { label: 'Neon', tone: 'violet' },
    { label: 'Claude 5.5', tone: 'amber' }
  ]);

  const groupOnlyPills = ctx.inferCapabilityPills({
    quota: {
      groups: [
        {
          displayName: 'Gemini Models',
          description: 'Models within this group: Gemini 4 Carbon, Orchestrator (Carbon)',
          buckets: []
        }
      ],
      models: []
    }
  });
  assert.deepEqual(JSON.parse(JSON.stringify(groupOnlyPills)), [
    { label: 'Carbon', tone: 'violet' }
  ]);

  assert.equal(ctx.is5hBucket({ window: '5h' }), true);
  assert.equal(ctx.is5hBucket({ window: 'session' }), true);
  assert.equal(ctx.is5hBucket({ bucketId: 'gemini-session-history', displayName: 'Session History' }), false);
  assert.equal(ctx.isWeeklyBucket({ bucketId: 'gemini-7d' }), true);
  assert.equal(ctx.isClaudeOr3pGroup({ displayName: 'Claude & 3P', buckets: [] }), true);
  assert.equal(ctx.isDedicatedCodenameGroup({ displayName: 'Gemini Argon WTU', buckets: [] }), true);
  assert.equal(ctx.isDedicatedCodenameGroup({
    displayName: 'Gemini Models',
    description: 'Models within this group: Gemini 4 Neon, Gemini 4 Argon',
    buckets: [{ bucketId: 'gemini-5h' }]
  }), false);
  assert.equal(ctx.normalizeQuotaGroupTitle({ displayName: 'Gemini Models' }), 'Gemini');
  assert.equal(ctx.normalizeQuotaGroupTitle({ displayName: 'Claude and GPT models' }), 'Claude');
  assert.equal(ctx.normalizeQuotaGroupTitle({ displayName: 'Claude / GPT' }), 'Claude');
  assert.equal(ctx.normalizeQuotaGroupTitle({ displayName: 'Claude models' }), 'Claude');
  assert.equal(ctx.extractQuotaGroupModelsHint({
    description: 'Models within this group: Gemini 4 Neon, Gemini 4 Carbon, Gemini 4 Argon, Gemini 4 Hydrogen, Orchestrator (Neon), Gemini 3.8 Flash'
  }), 'Neon · Carbon · Argon · Hydrogen · 3.8 Flash');
  assert.equal(ctx.extractQuotaGroupModelsHint({
    description: 'Models within this group: Claude Opus 5.5, Claude Sonnet 5.5, GPT-OSS 120B'
  }), 'Claude 5.5');
  assert.equal(ctx.extractQuotaGroupModelsHint({
    description: 'For paid Pro plans, Argon quota is separate.'
  }), '');
});

test('antigravityManager state pruning, progress bar reset, clipboard IPC preference, and partial settings locale work properly', async () => {
  const js = readRenderer('antigravityManager.js');

  // 1. applyManagerState prunes stale IDs & hides progress bar when isRefreshing=false
  const applySnippet = [
    extractFunction(js, 'function hideProgressBar(', '\nasync function copyEmailText('),
    extractFunction(js, 'function applyManagerState(', '\nasync function loadState(')
  ].join('\n');
  let rendered = 0;
  const hiddenClasses = new Set();
  const stateCtx = {
    state: {
      manager: null,
      selectedIds: new Set(['a1', 'stale']),
      expandedModels: new Set(['a1', 'stale']),
      openMoreId: 'stale',
      confirmDeleteId: 'stale',
      batchDeleteConfirm: true,
      importBusy: false
    },
    els: {
      progressBar: {
        textContent: 'Refreshing 1/2',
        classList: {
          add: (c) => hiddenClasses.add(c),
          remove: (c) => hiddenClasses.delete(c)
        }
      }
    },
    renderAll: () => { rendered += 1; }
  };
  vm.runInNewContext(applySnippet, stateCtx);
  stateCtx.applyManagerState({ accounts: [{ id: 'a1' }], isRefreshing: false });
  assert.deepEqual([...stateCtx.state.selectedIds], ['a1']);
  assert.deepEqual([...stateCtx.state.expandedModels], ['a1']);
  assert.equal(stateCtx.state.openMoreId, '');
  assert.equal(stateCtx.state.confirmDeleteId, '');
  assert.equal(stateCtx.state.batchDeleteConfirm, true);
  assert.equal(hiddenClasses.has('hidden'), true);
  assert.equal(stateCtx.els.progressBar.textContent, '');
  assert.equal(rendered, 1);

  stateCtx.applyManagerState({ accounts: [], isRefreshing: false });
  assert.equal(stateCtx.state.selectedIds.size, 0);
  assert.equal(stateCtx.state.batchDeleteConfirm, false);

  // 2. copyEmailText prefers window.tokenMonitor.copyText before navigator.clipboard
  const copySnippet = extractFunction(js, 'async function copyEmailText(', '\nfunction formatResetCountdown(');
  const calls = [];
  const copyCtx = {
    window: { tokenMonitor: { copyText: async (txt) => { calls.push(['ipc', txt]); } } },
    navigator: { clipboard: { writeText: async (txt) => { calls.push(['web', txt]); } } },
    t: (k) => k
  };
  vm.runInNewContext(copySnippet, copyCtx);
  await copyCtx.copyEmailText('a@b.com');
  assert.deepEqual(calls, [['ipc', 'a@b.com']]);

  copyCtx.window.tokenMonitor.copyText = undefined;
  await copyCtx.copyEmailText('c@d.com');
  assert.deepEqual(calls, [['ipc', 'a@b.com'], ['web', 'c@d.com']]);

  // 3. Source invariants: onSettingsPush resolves from merged state.settings, batch delete is two-step, dialog close cancels OAuth, Escape key handled
  assert.match(js, /i18n\.resolveLocale\(state\.settings\.locale \|\| state\.settings\.language/);
  assert.match(js, /if \(!state\.batchDeleteConfirm\)/);
  assert.match(js, /els\.importDialog\.addEventListener\('close',[\s\S]*cancelOAuthLogin/);
  assert.match(js, /ev\.key !== 'Escape'/);
});

test('antigravityManager reuses unchanged account card DOM nodes while preserving frosted glass and unclipped menus', () => {
  const js = readRenderer('antigravityManager.js');
  const css = readRenderer('antigravityManager.css');

  // Frosted glass tokens & native liquid-glass rules remain intact, and .agm-card avoids paint/overflow clipping
  assert.match(css, /background:\s*var\(--glass\)/);
  assert.match(css, /html\.native-liquid-glass body\s*\{\s*background:\s*transparent;\s*\}/);
  assert.match(css, /\.agm-card:not\(\.has-menu-open\)\s*\{\s*contain:\s*layout style;\s*\}/);
  const cardRule = css.match(/\.agm-card\s*\{([^}]*)\}/)?.[1] || '';
  assert.doesNotMatch(cardRule, /overflow:\s*hidden|contain:\s*[^;]*paint/);
  assert.match(css, /@keyframes agm-spin/);

  // Parallel boot initialization
  assert.match(js, /Promise\.all\(\[\s*Promise\.resolve\(window\.tokenMonitor\.getNativeMaterialState/);

  // Keyed cardCache reconciliation preserves unchanged card DOM references across partial updates
  const reconcileSnippet = [
    extractFunction(js, 'function filteredAccounts(', '\nconst SVG_NS'),
    extractFunction(js, 'function effectiveSwitchingId(', '\nasync function deleteSingleAccount('),
    extractFunction(js, 'function renderAccounts(', '\nfunction renderAll(')
  ].join('\n');

  const children = [];
  const accountList = {
    get children() { return children; },
    get firstElementChild() { return children[0] || null; },
    replaceChildren(...nodes) {
      children.length = 0;
      for (const n of nodes) children.push(n);
    },
    insertBefore(node, ref) {
      const existingIdx = children.indexOf(node);
      if (existingIdx >= 0) children.splice(existingIdx, 1);
      if (!ref) {
        children.push(node);
        return node;
      }
      const refIdx = children.indexOf(ref);
      if (refIdx >= 0) children.splice(refIdx, 0, node);
      else children.push(node);
      return node;
    }
  };

  let createdCount = 0;
  const ctx = {
    Date: { now: () => 1763942400000 },
    Math,
    Object,
    Array,
    Set,
    Map,
    document: {
      createElement: () => ({
        className: '',
        type: '',
        textContent: '',
        classList: { contains: () => false },
        addEventListener: () => {},
        append: () => {}
      })
    },
    cardCache: new Map(),
    state: {
      locale: 'zh-CN',
      search: '',
      filter: 'all',
      selectedIds: new Set(),
      expandedModels: new Set(),
      openMoreId: '',
      confirmDeleteId: '',
      switchBestBusy: false,
      switchingId: '',
      refreshingIds: new Set(),
      manager: {
        activeAccounts: { classic: 'a1' },
        accounts: [
          { id: 'a1', email: 'one@example.com', subscriptionTier: 'ULTRA', quota: { lastUpdatedAt: 100, groups: [], models: [] } },
          { id: 'a2', email: 'two@example.com', subscriptionTier: 'PRO', quota: { lastUpdatedAt: 100, groups: [], models: [] } }
        ]
      }
    },
    els: {
      selectAllInput: { disabled: false, checked: false, indeterminate: false },
      accountList
    },
    t: (k) => k,
    isAbnormalAccount: () => false,
    positionOpenMoreMenu: () => {},
    refreshLiveTimes: () => {},
    renderAccountCard: (acc) => {
      createdCount += 1;
      const node = {
        id: acc.id,
        rev: createdCount,
        classList: { contains: () => false },
        remove() {
          const i = children.indexOf(node);
          if (i >= 0) children.splice(i, 1);
        }
      };
      return node;
    }
  };
  vm.runInNewContext(reconcileSnippet, ctx);

  ctx.renderAccounts();
  assert.equal(createdCount, 2);
  const firstA1 = children[0];
  const firstA2 = children[1];

  // Updating only a2's quota rebuilds ONLY a2 and keeps a1's exact live DOM element untouched
  ctx.state.manager.accounts[1] = {
    ...ctx.state.manager.accounts[1],
    quota: { lastUpdatedAt: 200, groups: [], models: [] }
  };
  ctx.renderAccounts();
  assert.equal(createdCount, 3);
  assert.equal(children[0], firstA1, 'unchanged card DOM node must be preserved');
  assert.notEqual(children[1], firstA2, 'updated card DOM node must be replaced');

  // Updating account weight or selectionMode invalidates card signature cleanly
  const secondA2 = children[1];
  ctx.state.manager.accounts[0] = { ...ctx.state.manager.accounts[0], weight: 85 };
  ctx.renderAccounts();
  assert.equal(createdCount, 4);
  assert.notEqual(children[0], firstA1, 'weight change must rebuild affected card');
  assert.equal(children[1], secondA2, 'unaffected card stays cached');

  ctx.state.manager.config = { selectionMode: 'weighted' };
  ctx.renderAccounts();
  assert.equal(createdCount, 6, 'toggling selectionMode rebuilds cards to render inline weight controls');
});

test('antigravityManager filteredAccounts and accountQuotaScore support all sort modes cleanly', () => {
  const js = readRenderer('antigravityManager.js');
  const snippet = extractFunction(js, 'function filteredAccounts(', '\nconst SVG_NS');

  const accounts = [
    {
      id: 'disabled-high',
      email: 'a-disabled@example.com',
      subscriptionTier: 'ULTRA',
      disabled: true,
      hasToken: true,
      lastUsedAt: 500,
      quota: {
        lastUpdatedAt: 900,
        groups: [{ buckets: [{ remainingFraction: 0.99 }] }]
      }
    },
    {
      id: 'free-nodata',
      email: 'b-nodata@example.com',
      subscriptionTier: 'FREE',
      disabled: false,
      hasToken: true,
      lastUsedAt: 100,
      quota: { groups: [], models: [] }
    },
    {
      id: 'pro-best',
      email: 'd-pro@example.com',
      subscriptionTier: 'PRO',
      disabled: false,
      hasToken: true,
      quota: {
        lastUpdatedAt: 200,
        groups: [
          { buckets: [{ remainingFraction: 0.2 }, { remainingFraction: 0.9 }] },
          { buckets: [{ remainingFraction: 0.75 }, { remainingFraction: 0.85 }] }
        ]
      }
    },
    {
      id: 'ultra-mid',
      email: 'c-ultra@example.com',
      subscriptionTier: 'ULTRA',
      disabled: false,
      hasToken: true,
      quota: {
        lastUpdatedAt: 600,
        groups: [
          { buckets: [{ remainingFraction: 0.4 }, { remainingFraction: 0.8 }] }
        ]
      }
    }
  ];

  const runSort = (sort) => {
    const ctx = {
      state: { search: '', filter: 'all', sort, manager: { accounts } },
      isAbnormalAccount: (a) => Boolean(a.disabled)
    };
    vm.runInNewContext(snippet, ctx);
    return ctx;
  };

  const base = runSort('default');
  assert.deepEqual(Array.from(base.filteredAccounts(), (a) => a.id), ['disabled-high', 'free-nodata', 'pro-best', 'ultra-mid']);
  assert.equal(base.accountQuotaScore(accounts[2]), 0.75);
  assert.equal(base.accountQuotaScore(accounts[0]), -2);
  assert.equal(base.accountQuotaScore(accounts[1]), -1);

  assert.deepEqual(
    Array.from(runSort('quota').filteredAccounts(), (a) => a.id),
    ['pro-best', 'ultra-mid', 'free-nodata', 'disabled-high']
  );
  assert.deepEqual(
    Array.from(runSort('tier').filteredAccounts(), (a) => a.id),
    ['disabled-high', 'ultra-mid', 'pro-best', 'free-nodata']
  );
  assert.deepEqual(
    Array.from(runSort('email').filteredAccounts(), (a) => a.id),
    ['disabled-high', 'free-nodata', 'ultra-mid', 'pro-best']
  );
  assert.deepEqual(
    Array.from(runSort('updated').filteredAccounts(), (a) => a.id),
    ['disabled-high', 'ultra-mid', 'pro-best', 'free-nodata']
  );
});

test('antigravityManager formatRelativeAge formats localized relative ages cleanly', () => {
  const js = readRenderer('antigravityManager.js');
  const snippet = extractFunction(js, 'function formatCompactTimestamp(', '\nfunction inferCapabilityPills(');
  const nowMs = Date.UTC(2026, 10, 28, 12, 0, 0);
  const nowSec = Math.floor(nowMs / 1000);
  const ctx = {
    state: { locale: 'en' },
    Date: class MockDate extends Date {
      constructor(...args) {
        if (args.length === 0) super(nowMs);
        else super(...args);
      }
      static now() { return nowMs; }
    }
  };
  vm.runInNewContext(snippet, ctx);

  const expected5m = new Intl.RelativeTimeFormat('en', { numeric: 'auto', style: 'narrow' }).format(-5, 'minute');
  assert.equal(ctx.formatRelativeAge(nowSec - 300), expected5m);
  assert.equal(ctx.formatRelativeAge(0), '');
});

test('antigravityManager keeps popover toast, live countdown attributes, busy import guard, and popover scroll invariants', () => {
  const html = readRenderer('antigravityManager.html');
  const js = readRenderer('antigravityManager.js');
  const css = readRenderer('antigravityManager.css');

  assert.match(html, /id="agmToast"[^>]*popover="manual"/);
  assert.match(html, /id="agmSortSelect"/);
  assert.match(html, /data-count-for="abnormal"/);
  assert.match(html, /id="agmImportStatus"/);
  assert.match(html, /id="agmAutoSwitchHistory"/);

  assert.doesNotMatch(js, /\bminuteBucket\b/);
  assert.match(js, /dataset\.resetIso/);
  assert.match(js, /visibilityState/);
  assert.match(js, /indeterminate/);
  assert.match(js, /function runImportAction\(/);
  assert.match(js, /showPopover/);

  assert.match(css, /\.agm-popover\s*\{[^}]*overflow-y:\s*auto/);
  assert.match(css, /\.agm-chip-count\s*\{/);
  assert.match(css, /\.agm-account-list\s*\{[^}]*align-items:\s*start/);
  const actionsGridRule = css.match(/\.agm-card-actions-grid\s*\{([^}]*)\}/)?.[1] || '';
  assert.doesNotMatch(actionsGridRule, /margin-top:\s*auto/, 'card action grid must not stretch blank space inside sibling cards');
  assert.match(css, /\.agm-models-section\s*\{/);
  assert.match(css, /\.agm-models-toggle\s*\{/);
  assert.match(css, /\.agm-toggle-models-btn\.is-active\s*\{/);
});

test('antigravityManager supports global expand/collapse all models, per-card overrides, and selective card rebuilds', () => {
  const js = readRenderer('antigravityManager.js');
  const snippet = [
    extractFunction(js, 'function filteredAccounts(', '\nconst SVG_NS'),
    extractFunction(js, 'function effectiveSwitchingId(', '\nasync function deleteSingleAccount('),
    extractFunction(js, 'function renderAccounts(', '\nfunction renderAll('),
    extractFunction(js, 'function hideProgressBar(', '\nasync function copyEmailText('),
    extractFunction(js, 'function applyManagerState(', '\nasync function loadState(')
  ].join('\n');

  const children = [];
  const accountList = {
    get children() { return children; },
    get firstElementChild() { return children[0] || null; },
    replaceChildren(...nodes) {
      children.length = 0;
      for (const n of nodes) children.push(n);
    },
    insertBefore(node, ref) {
      const existingIdx = children.indexOf(node);
      if (existingIdx >= 0) children.splice(existingIdx, 1);
      if (!ref) {
        children.push(node);
        return node;
      }
      const refIdx = children.indexOf(ref);
      if (refIdx >= 0) children.splice(refIdx, 0, node);
      else children.push(node);
      return node;
    }
  };

  const toggleBtnClasses = new Set();
  const toggleBtnAttrs = new Map();
  const toggleModelsBtn = {
    disabled: false,
    classList: {
      toggle: (cls, on) => {
        if (on) toggleBtnClasses.add(cls);
        else toggleBtnClasses.delete(cls);
      }
    },
    setAttribute: (k, v) => toggleBtnAttrs.set(k, v)
  };
  const toggleModelsLabel = { textContent: '' };

  let createdCount = 0;
  const ctx = {
    Date: { now: () => 1763942400000 },
    Math,
    Object,
    Array,
    Set,
    Map,
    document: {
      createElement: () => ({
        className: '',
        type: '',
        textContent: '',
        classList: { contains: () => false },
        addEventListener: () => {},
        append: () => {}
      })
    },
    cardCache: new Map(),
    state: {
      locale: 'zh-CN',
      search: '',
      filter: 'all',
      sort: 'default',
      selectedIds: new Set(),
      expandedModels: new Set(),
      collapsedModels: new Set(),
      allModelsExpanded: false,
      openMoreId: '',
      confirmDeleteId: '',
      batchDeleteConfirm: false,
      importBusy: false,
      switchBestBusy: false,
      switchingId: '',
      refreshingIds: new Set(),
      manager: {
        activeAccounts: {},
        accounts: [
          { id: 'a1', email: 'one@example.com', subscriptionTier: 'PRO', quota: { groups: [], models: [{ name: 'claude-opus-4-6', percentage: 100 }] } },
          { id: 'a2', email: 'two@example.com', subscriptionTier: 'PRO', quota: { groups: [], models: [{ name: 'gemini-3.8-flash', percentage: 80 }] } },
          { id: 'a3', email: 'empty@example.com', subscriptionTier: 'FREE', quota: { groups: [], models: [] } }
        ]
      }
    },
    els: {
      selectAllInput: { disabled: false, checked: false, indeterminate: false },
      toggleModelsBtn,
      toggleModelsLabel,
      progressBar: { textContent: '', classList: { add: () => {}, remove: () => {} } },
      accountList
    },
    t: (k) => k,
    isAbnormalAccount: () => false,
    positionOpenMoreMenu: () => {},
    refreshLiveTimes: () => {},
    renderAll: () => ctx.renderAccounts(),
    renderAccountCard: (acc) => {
      createdCount += 1;
      const node = {
        id: acc.id,
        rev: createdCount,
        expanded: ctx.isAccountModelsExpanded(acc.id),
        classList: { contains: () => false },
        remove() {
          const i = children.indexOf(node);
          if (i >= 0) children.splice(i, 1);
        }
      };
      return node;
    }
  };
  vm.runInNewContext(snippet, ctx);

  // Initial state: none expanded, global button enabled & inactive
  ctx.renderAccounts();
  assert.equal(createdCount, 3);
  assert.equal(toggleModelsBtn.disabled, false);
  assert.equal(toggleBtnClasses.has('is-active'), false);
  assert.equal(toggleBtnAttrs.get('aria-pressed'), 'false');
  assert.equal(toggleModelsLabel.textContent, 'agManager.expandAllModels');
  const initialA3 = children[2];

  // Expanding a single card updates only that card and keeps global toggle in "expand all" state
  ctx.setAccountModelsExpanded('a1', true);
  ctx.renderAccounts();
  assert.equal(createdCount, 4);
  assert.equal(ctx.isAccountModelsExpanded('a1'), true);
  assert.equal(ctx.isAccountModelsExpanded('a2'), false);
  assert.equal(toggleBtnClasses.has('is-active'), false);
  assert.equal(toggleModelsLabel.textContent, 'agManager.expandAllModels');
  const expandedA1 = children[0];

  // Global toggle expands remaining expandable accounts while reusing already-expanded a1
  ctx.toggleAllVisibleModels();
  assert.equal(ctx.state.allModelsExpanded, true);
  assert.equal(ctx.isAccountModelsExpanded('a1'), true);
  assert.equal(ctx.isAccountModelsExpanded('a2'), true);
  assert.equal(children[0], expandedA1, 'already-expanded card should reuse its cached DOM node');
  assert.equal(children[2], initialA3, 'account without models should reuse its cached DOM node on global toggle');
  assert.equal(toggleBtnClasses.has('is-active'), true);
  assert.equal(toggleBtnAttrs.get('aria-pressed'), 'true');
  assert.equal(toggleModelsLabel.textContent, 'agManager.collapseAllModels');

  // Collapsing one card while allModelsExpanded=true records per-card override without collapsing siblings
  ctx.setAccountModelsExpanded('a1', false);
  ctx.renderAccounts();
  assert.equal(ctx.state.allModelsExpanded, true);
  assert.equal(ctx.isAccountModelsExpanded('a1'), false);
  assert.equal(ctx.isAccountModelsExpanded('a2'), true);
  assert.equal(toggleBtnClasses.has('is-active'), false);
  assert.equal(toggleModelsLabel.textContent, 'agManager.expandAllModels');

  // Manually collapsing the last remaining expanded card resets allModelsExpanded back to false
  ctx.setAccountModelsExpanded('a2', false);
  ctx.renderAccounts();
  assert.equal(ctx.state.allModelsExpanded, false);
  assert.equal(ctx.state.collapsedModels.size, 0);

  // Expanding all then clicking global toggle again collapses all
  ctx.toggleAllVisibleModels();
  assert.equal(ctx.state.allModelsExpanded, true);
  ctx.toggleAllVisibleModels();
  assert.equal(ctx.state.allModelsExpanded, false);
  assert.equal(ctx.isAccountModelsExpanded('a1'), false);
  assert.equal(ctx.isAccountModelsExpanded('a2'), false);
  assert.equal(toggleBtnClasses.has('is-active'), false);
  assert.equal(toggleModelsLabel.textContent, 'agManager.expandAllModels');

  // Filtering to accounts with no models disables the global button
  ctx.state.filter = 'FREE';
  ctx.renderAccounts();
  assert.equal(toggleModelsBtn.disabled, true);
  assert.equal(toggleBtnClasses.has('is-active'), false);
  ctx.state.filter = 'all';

  // applyManagerState prunes stale collapsedModels and resets allModelsExpanded when empty
  ctx.state.allModelsExpanded = true;
  ctx.state.collapsedModels.add('a1');
  ctx.state.collapsedModels.add('stale');
  ctx.applyManagerState({ accounts: [{ id: 'a1', quota: { groups: [], models: [{ name: 'm1', percentage: 50 }] } }], isRefreshing: false });
  assert.deepEqual([...ctx.state.collapsedModels], ['a1']);
  ctx.applyManagerState({ accounts: [], isRefreshing: false });
  assert.equal(ctx.state.allModelsExpanded, false);
  assert.equal(ctx.state.collapsedModels.size, 0);
  assert.equal(toggleModelsBtn.disabled, true);
  assert.equal(toggleBtnClasses.has('is-active'), false);
});

test('antigravityManager v5.0.5 capability priority, Claude/3P sanitization, and granular bucket sorting work cleanly', () => {
  const js = readRenderer('antigravityManager.js');
  const capSnippet = extractFunction(js, 'function inferCapabilityPills(', '\nfunction renderSummaryAndControls(');
  const capCtx = {
    GENERIC_CAPABILITY_WORDS: new Set(['pro', 'flash', 'lite', 'ultra', 'high', 'medium', 'low', 'xhigh', 'image', 'exp', 'preview', 'disabled', 'thinking', 'tiered', 'models'])
  };
  vm.runInNewContext(capSnippet, capCtx);

  // Argon outranks Hydrogen, and active groups without Claude/3P suppress stale Claude/GPT pills
  const pillsNoClaude = capCtx.inferCapabilityPills({
    quota: {
      groups: [{
        displayName: 'Gemini Models',
        buckets: [{ bucketId: 'g-5h', window: '5h', remainingFraction: 0.9 }]
      }],
      models: [
        { name: 'gemini-4-hydrogen-xhigh' },
        { name: 'gemini-4-argon-high' },
        { name: 'gemini-4-neon-disabled' },
        { name: 'claude-opus-5-5-high' }
      ]
    }
  });
  assert.deepEqual(Array.from(pillsNoClaude, (p) => p.label), ['Argon']);

  // Granular 5h/weekly sort + PLUS tier rank
  const sortSnippet = extractFunction(js, 'function filteredAccounts(', '\nconst SVG_NS');
  const accs = [
    {
      id: 'plus-low-g5h-hi-cwk',
      email: 'a@example.com',
      subscriptionTier: 'PLUS',
      quota: {
        groups: [
          { displayName: 'Gemini', buckets: [{ bucketId: 'g-5h', window: '5h', remainingFraction: 0.2 }, { bucketId: 'g-wk', window: 'weekly', remainingFraction: 0.9 }] },
          { displayName: 'Claude / GPT', buckets: [{ bucketId: 'c-5h', window: '5h', remainingFraction: 0.1 }, { bucketId: 'c-wk', window: 'weekly', remainingFraction: 0.95 }] }
        ]
      }
    },
    {
      id: 'free-hi-g5h-low-cwk',
      email: 'b@example.com',
      subscriptionTier: 'FREE',
      quota: {
        groups: [
          { displayName: 'Gemini', buckets: [{ bucketId: 'g-5h', window: '5h', remainingFraction: 0.85 }, { bucketId: 'g-wk', window: 'weekly', remainingFraction: 0.4 }] },
          { displayName: 'Claude / GPT', buckets: [{ bucketId: 'c-5h', window: '5h', remainingFraction: 0.7 }, { bucketId: 'c-wk', window: 'weekly', remainingFraction: 0.25 }] }
        ]
      }
    }
  ];
  const sortBy = (sort) => {
    const ctx = {
      state: { search: '', filter: 'all', sort, manager: { accounts: accs } },
      isAbnormalAccount: () => false
    };
    vm.runInNewContext(sortSnippet, ctx);
    return Array.from(ctx.filteredAccounts(), (a) => a.id);
  };
  assert.deepEqual(sortBy('tier'), ['plus-low-g5h-hi-cwk', 'free-hi-g5h-low-cwk']);
  assert.deepEqual(sortBy('gemini5h'), ['free-hi-g5h-low-cwk', 'plus-low-g5h-hi-cwk']);
  assert.deepEqual(sortBy('geminiWeekly'), ['plus-low-g5h-hi-cwk', 'free-hi-g5h-low-cwk']);
  assert.deepEqual(sortBy('claude5h'), ['free-hi-g5h-low-cwk', 'plus-low-g5h-hi-cwk']);
  assert.deepEqual(sortBy('claudeWeekly'), ['plus-low-g5h-hi-cwk', 'free-hi-g5h-low-cwk']);
});

test('antigravityManager drag-and-drop reorder helpers, sort-mode signature, and drop indicators work cleanly', () => {
  const js = readRenderer('antigravityManager.js');
  const css = readRenderer('antigravityManager.css');

  assert.match(js, /addEventListener\('dragstart'/);
  assert.match(js, /addEventListener\('dragover'/);
  assert.match(js, /addEventListener\('drop'/);
  assert.match(js, /agmApi\(\)\.reorderAccounts\(nextIds\)/);
  assert.match(css, /\.agm-card-drag-handle/);
  assert.match(css, /\.agm-card\.is-drop-before::before/);
  assert.match(css, /\.agm-card\.is-drop-after::after/);

  const snippet = [
    extractFunction(js, 'function filteredAccounts(', '\nconst SVG_NS'),
    extractFunction(js, 'function effectiveSwitchingId(', '\nasync function deleteSingleAccount(')
  ].join('\n');

  const ctx = {
    state: {
      locale: 'zh-CN',
      search: '',
      filter: 'all',
      sort: 'default',
      selectedIds: new Set(),
      expandedModels: new Set(),
      collapsedModels: new Set(),
      allModelsExpanded: false,
      openMoreId: '',
      confirmDeleteId: '',
      switchBestBusy: false,
      switchingId: '',
      refreshingIds: new Set(),
      warmingIds: new Set(),
      manager: {
        accounts: [
          { id: 'a', email: 'a@example.com' },
          { id: 'b', email: 'b@example.com' },
          { id: 'c', email: 'c@example.com' },
          { id: 'd', email: 'd@example.com' }
        ]
      }
    },
    isAbnormalAccount: () => false
  };
  vm.runInNewContext(snippet, ctx);

  // Move forward (a -> c moves after c) and backward (c -> a moves before a)
  assert.deepEqual(Array.from(ctx.computeReorderedAccountIds(['a', 'b', 'c', 'd'], 'a', 'c')), ['b', 'c', 'a', 'd']);
  assert.deepEqual(Array.from(ctx.computeReorderedAccountIds(['a', 'b', 'c', 'd'], 'c', 'a')), ['c', 'a', 'b', 'd']);
  assert.deepEqual(Array.from(ctx.computeReorderedAccountIds(['a', 'b', 'c', 'd'], 'a', 'b')), ['b', 'a', 'c', 'd']);
  assert.equal(ctx.computeReorderedAccountIds(['a', 'b'], 'a', 'a'), null);
  assert.equal(ctx.computeReorderedAccountIds(['a', 'b'], 'a', 'missing'), null);

  // Reordering allowed only on default sort with >1 accounts, and card signature reflects mode transition
  assert.equal(ctx.canReorderAccounts(), true);
  const sigDefault = ctx.buildCardSignature(ctx.state.manager.accounts[0], []);
  ctx.state.sort = 'quota';
  assert.equal(ctx.canReorderAccounts(), false);
  const sigQuota = ctx.buildCardSignature(ctx.state.manager.accounts[0], []);
  assert.notEqual(sigDefault, sigQuota);

  ctx.state.sort = 'default';
  ctx.state.manager.accounts = [{ id: 'a', email: 'a@example.com' }];
  assert.equal(ctx.canReorderAccounts(), false);
});

test('antigravityManager strips retired GPT models in visibleModelsForAccount and omits GPT in all 7 locales', () => {
  const js = readRenderer('antigravityManager.js');
  const html = readRenderer('antigravityManager.html');
  const i18nJs = readRenderer('i18n.js');

  const visSnippet = [
    extractFunction(js, 'function isClaudeOr3pGroup(', '\nfunction normalizeQuotaGroupTitle('),
    extractFunction(js, 'function visibleModelsForAccount(', '\nfunction accountHasModels(')
  ].join('\n');
  const visCtx = {
    state: { manager: { config: { hideClaudeGptQuota: false } } }
  };
  vm.runInNewContext(visSnippet, visCtx);

  const visible = visCtx.visibleModelsForAccount({
    quota: {
      groups: [
        { displayName: 'Gemini Models', buckets: [{ bucketId: 'g-5h', window: '5h', remainingFraction: 0.9 }] },
        { displayName: 'Claude and GPT models', buckets: [{ bucketId: 'c-5h', window: '5h', remainingFraction: 0.8 }] }
      ],
      models: [
        { name: 'gemini-4-neon-xhigh' },
        { name: 'claude-opus-5-5-thinking' },
        { name: 'gpt-oss-120b' },
        { name: 'gpt-oss-120b-medium' }
      ]
    }
  });
  assert.deepEqual(Array.from(visible, (m) => m.name), ['gemini-4-neon-xhigh', 'claude-opus-5-5-thinking']);

  assert.equal(/\bGPT\b/.test(html), false);
  assert.match(html, /id="agmCliPathInput"/);
  assert.match(js, /warmupCliNotFound/);
  assert.match(js, /warmupCancelled/);
  assert.match(js, /function isAnyWarmupInFlight\(/);
  const renderSummaryFn = extractFunction(js, 'function renderSummaryAndControls(', '\nfunction renderAutoSwitchHistory(');
  assert.match(renderSummaryFn, /const warming = isAnyWarmupInFlight\(\)/);
  assert.match(renderSummaryFn, /els\.cancelWarmupBtn\?\.classList\.toggle\('hidden', !warming\)/);
  const warmupClickBlock = extractFunction(js, "els.warmupNowBtn?.addEventListener('click'", '\n  els.cancelWarmupBtn?.addEventListener');
  assert.match(warmupClickBlock, /renderAll\(\);/);
  const mainSource = fs.readFileSync(path.join(__dirname, '..', 'src', 'electron', 'main.js'), 'utf8');
  assert.match(mainSource, /warmupDeps:\s*\{\s*resolveLimitsCliEnv\s*\}/);
  const { MESSAGES } = require('../src/electron/renderer/i18n');
  const keys = [
    'agManager.autoSwitchScope.primary',
    'agManager.hideClaudeQuota',
    'agManager.showClaudeQuota',
    'agManager.aria.toggleClaudeQuota',
    'agManager.sort.claude5h',
    'agManager.sort.claudeWeekly'
  ];
  for (const locale of Object.keys(MESSAGES)) {
    for (const key of keys) {
      assert.equal(/gpt/i.test(String(MESSAGES[locale][key] || '')), false, `${locale}.${key} should not mention GPT`);
    }
  }
  assert.ok(i18nJs.length > 0);
});

test('antigravityManager v5.0.6 UI exposes ban-probe controls, manual OAuth submission with late callback recovery, and complete 7-locale i18n', () => {
  const html = readRenderer('antigravityManager.html');
  const js = readRenderer('antigravityManager.js');
  const preload = fs.readFileSync(path.join(__dirname, '..', 'src', 'electron', 'preload.js'), 'utf8');
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'electron', 'main.js'), 'utf8');
  const { MESSAGES } = require('../src/electron/renderer/i18n');

  // Refresh settings ban-probe toggle & card probe menu item
  assert.match(html, /id="agmAutoBanProbeInput"/);
  assert.match(js, /autoBanProbeOnQuota/);
  assert.match(js, /probeAccountBan/);

  // OAuth copy link + manual code submission + PR #4196 late-resubmission fallback
  assert.match(html, /id="agmOAuthManualPanel"/);
  assert.match(html, /id="agmOAuthUrlInput"/);
  assert.match(html, /id="agmCopyOAuthUrlBtn"/);
  assert.match(html, /id="agmOAuthCodeInput"/);
  assert.match(html, /id="agmSubmitOAuthCodeBtn"/);
  assert.match(js, /submitOAuthCode/);
  assert.match(js, /oauthBaselineAccountIds/);
  assert.match(js, /No active OAuth flow/);
  assert.match(js, /onOAuthState/);

  // Preload & main IPC wiring
  assert.match(preload, /probeAccountBan:/);
  assert.match(preload, /submitOAuthCode:/);
  assert.match(preload, /onOAuthState:/);
  assert.match(main, /antigravityManager:probeAccountBan/);
  assert.match(main, /antigravityManager:submitOAuthCode/);
  assert.match(main, /antigravityManager:oauthState/);

  // No native HTML title tooltips introduced
  assert.equal(/\stitle="/.test(html), false);

  // All 13 new v5.0.6 i18n keys present across all 7 locales
  const requiredKeys = [
    'agManager.autoBanProbe',
    'agManager.autoBanProbeDesc',
    'agManager.probeBan',
    'agManager.toast.probeBanned',
    'agManager.toast.probeNotBanned',
    'agManager.toast.probeUnknown',
    'agManager.oauthUrlLabel',
    'agManager.oauthCopyUrl',
    'agManager.oauthManualCodeLabel',
    'agManager.oauthManualCodePlaceholder',
    'agManager.oauthSubmitCode',
    'agManager.oauthEmptyCode',
    'agManager.toast.oauthUrlCopied',
    'agManager.toast.scanLocalEmpty'
  ];
  for (const locale of Object.keys(MESSAGES)) {
    for (const key of requiredKeys) {
      assert.ok(String(MESSAGES[locale][key] || '').trim().length > 0, `Missing ${locale}.${key}`);
    }
  }
  assert.match(js, /res\?\.noAccountsFound/);
  assert.match(js, /agManager\.toast\.scanLocalEmpty/);
});

test('antigravityManager formatSwitchFailureMessage localizes rollback failure targets and paused auto-switch notices', () => {
  const js = readRenderer('antigravityManager.js');
  const targetsFnSrc = extractFunction(js, 'function formatInconsistentCredentialTargets', 'function formatSwitchFailureMessage');
  const msgFnSrc = extractFunction(js, 'function formatSwitchFailureMessage', 'function formatCompactTimestamp');

  const ctx = {
    state: { locale: 'zh-CN' },
    t: (key, params) => i18n.translate(ctx.state.locale, key, params)
  };
  vm.createContext(ctx);
  vm.runInContext(`${targetsFnSrc}\n${msgFnSrc}`, ctx);

  const zhPaused = ctx.formatSwitchFailureMessage({
    ok: false,
    rollbackFailed: true,
    autoSwitchPaused: true,
    inconsistentTargets: ['keyring', 'cli_file'],
    primaryError: 'EACCES'
  });
  assert.ok(zhPaused.includes('EACCES'));
  assert.ok(zhPaused.includes('系统钥匙串'));
  assert.ok(zhPaused.includes('AGY CLI 凭据文件'));
  assert.ok(zhPaused.includes('自动暂停自动切换'));

  ctx.state.locale = 'en';
  const enUnpaused = ctx.formatSwitchFailureMessage({
    ok: false,
    rollbackFailed: true,
    autoSwitchPaused: false,
    inconsistentTargets: ['cli_file'],
    primaryError: 'secret-tool locked'
  });
  assert.ok(enUnpaused.includes('secret-tool locked'));
  assert.ok(enUnpaused.includes('AGY CLI credential file'));
  assert.ok(enUnpaused.includes('may not match the active account'));
});

test('antigravityManager unifies failure messages across all 3 switch entry points, reconstructs Reverify/Restore banner on window reopen across 7 locales, and enforces IPC sender/opId guards', async () => {
  const js = readRenderer('antigravityManager.js');
  const html = readRenderer('antigravityManager.html');
  const css = readRenderer('antigravityManager.css');
  const preload = fs.readFileSync(path.join(__dirname, '..', 'src', 'electron', 'preload.js'), 'utf8');
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'electron', 'main.js'), 'utf8');
  const { MESSAGES } = require('../src/electron/renderer/i18n');

  // 1. HTML, CSS, Preload & Main IPC guard assertions
  assert.match(html, /id="agmSwitchResultBanner"/);
  assert.match(css, /\.agm-switch-result-banner\s*\{/);
  assert.doesNotMatch(css, /\.hidden\s*\{/);
  assert.match(preload, /reverifySwitch:\s*\(opId\)\s*=>\s*ipcRenderer\.invoke\('antigravityManager:reverifySwitch'/);
  assert.match(preload, /restorePreviousAccount:\s*\(opId\)\s*=>\s*ipcRenderer\.invoke\('antigravityManager:restorePreviousAccount'/);
  assert.match(preload, /dismissSwitchResult:\s*\(opts\)\s*=>\s*ipcRenderer\.invoke\('antigravityManager:dismissSwitchResult'/);
  assert.match(main, /validateAntigravityManagerSwitchActionIpc/);
  assert.match(main, /event\.sender !== antigravityManagerWindow\.webContents/);
  assert.match(main, /\/\^sw-\\d\{1,12\}\$\//);
  assert.match(main, /ipcMain\.handle\('antigravityManager:reverifySwitch'/);
  assert.match(main, /ipcMain\.handle\('antigravityManager:restorePreviousAccount'/);
  assert.match(main, /ipcMain\.handle\('antigravityManager:dismissSwitchResult'/);

  // 2. All 3 switch entry points (card switchBtn, toolbar switchBestBtn, and auto-switch toast/meta/history) share formatSwitchFailureMessage
  assert.match(js, /agmApi\(\)\.switchBestAccount[\s\S]*?formatSwitchFailureMessage\(res\)/);
  assert.match(js, /agmApi\(\)\.switchAccount\([\s\S]*?formatSwitchFailureMessage\(res\)/);
  assert.match(js, /mgr\.lastAutoSwitch\.rollbackFailed \|\| mgr\.lastAutoSwitch\.status[\s\S]*?formatSwitchFailureMessage\(mgr\.lastAutoSwitch\)/);
  assert.match(js, /latestAuto\.rollbackFailed \|\| latestAuto\.status[\s\S]*?formatSwitchFailureMessage\(latestAuto\)/);

  // 3. Evaluate formatSwitchFailureMessage + renderSwitchResultBanner across all 7 locales and simulated window reopen
  const targetsFnSrc = extractFunction(js, 'function formatInconsistentCredentialTargets', 'function formatSwitchFailureMessage');
  const msgFnSrc = extractFunction(js, 'function formatSwitchFailureMessage', 'function formatCompactTimestamp');
  const bannerFnSrc = extractFunction(js, 'function getSwitchBannerTitle(', '\nfunction is5hBucket(');
  const inFlightFnSrc = extractFunction(js, 'function isAnySwitchInFlight(', '\nfunction canReorderAccounts(');

  function makeFakeNode(tag) {
    const listeners = new Map();
    const classes = new Set();
    return {
      tagName: tag.toUpperCase(),
      id: '',
      type: '',
      textContent: '',
      disabled: false,
      dataset: {},
      childNodes: [],
      get className() {
        return [...classes].join(' ');
      },
      set className(val) {
        classes.clear();
        for (const token of String(val || '').split(/\s+/).filter(Boolean)) classes.add(token);
      },
      classList: {
        add: (...tokens) => tokens.forEach((c) => c && classes.add(c)),
        remove: (...tokens) => tokens.forEach((c) => classes.delete(c)),
        toggle: (c, on) => {
          const next = on === undefined ? !classes.has(c) : Boolean(on);
          if (next) classes.add(c);
          else classes.delete(c);
          return next;
        },
        contains: (c) => classes.has(c)
      },
      appendChild(child) {
        this.childNodes.push(child);
        return child;
      },
      append(...nodes) {
        for (const n of nodes) this.childNodes.push(n);
      },
      replaceChildren(...nodes) {
        this.childNodes = [...nodes];
      },
      addEventListener(ev, fn) {
        listeners.set(ev, fn);
      },
      async click() {
        const fn = listeners.get('click');
        if (fn) await fn();
      }
    };
  }

  function findById(root, targetId) {
    if (!root) return null;
    if (root.id === targetId) return root;
    for (const child of root.childNodes || []) {
      const found = findById(child, targetId);
      if (found) return found;
    }
    return null;
  }

  function collectText(root) {
    if (!root) return '';
    const own = root.textContent ? [root.textContent] : [];
    for (const child of root.childNodes || []) {
      own.push(collectText(child));
    }
    return own.filter(Boolean).join(' ');
  }

  const bannerEl = makeFakeNode('section');
  const apiCalls = [];
  const toasts = [];
  let reverifyResponse = { ok: true, opId: 'sw-7', status: 'verified', accountId: 'acc-b' };
  let restoreResponse = { ok: true, opId: 'sw-8', status: 'restored', restoredAccountId: null, restoredUnimported: true };

  const ctx = {
    state: {
      locale: 'zh-CN',
      stateRevision: 1,
      switchBestBusy: false,
      switchingId: '',
      reverifyBusy: false,
      restoreBusy: false,
      confirmDiscardRestoreOpId: '',
      warmupClickBusy: false,
      warmingIds: new Set(),
      manager: null
    },
    els: { switchResultBanner: bannerEl },
    document: { createElement: (tag) => makeFakeNode(tag) },
    t: (key, params) => i18n.translate(ctx.state.locale, key, params),
    makePill: (text, tone) => {
      const pill = makeFakeNode('span');
      pill.className = `agm-pill ${tone || ''}`;
      pill.textContent = text;
      return pill;
    },
    agmApi: () => ({
      reverifySwitch: async (opId) => {
        apiCalls.push({ action: 'reverify', opId });
        return reverifyResponse;
      },
      restorePreviousAccount: async (opId) => {
        apiCalls.push({ action: 'restore', opId });
        return restoreResponse;
      },
      dismissSwitchResult: async (opts) => {
        apiCalls.push({ action: 'dismiss', ...opts });
        return { ok: true };
      }
    }),
    showToast: (msg, isErr) => toasts.push({ msg, isErr: Boolean(isErr) }),
    loadState: async () => {},
    renderAll: () => ctx.renderSwitchResultBanner()
  };
  vm.createContext(ctx);
  vm.runInContext(`${targetsFnSrc}\n${msgFnSrc}\n${inFlightFnSrc}\n${bannerFnSrc}`, ctx);

  // Verify all 7 locales produce non-key localized strings for structured statuses across all 3 switch entry points
  const statusesToCheck = [
    { status: 'backup_blocked', reasonCode: 'keyring_locked' },
    { status: 'backup_blocked', reasonCode: 'unified_login_required' },
    { status: 'backup_blocked', reasonCode: 'original_identity_unconfirmed' },
    { status: 'needs_login', reasonCode: 'NEEDS_OAUTH' },
    { status: 'wrong_account', reasonCode: 'account_mismatch' },
    { status: 'unconfirmed', reasonCode: 'timeout' },
    { status: 'write_failed', reasonCode: 'credential_write_failed' },
    { status: 'launch_failed', reasonCode: 'spawn_error' },
    { status: 'restore_failed', reasonCode: 'original_grant_expired_needs_official_login' }
  ];
  for (const locale of Object.keys(MESSAGES)) {
    ctx.state.locale = locale;
    for (const sample of statusesToCheck) {
      const cardMsg = ctx.formatSwitchFailureMessage({ ok: false, ...sample });
      const bestMsg = ctx.formatSwitchFailureMessage({ ok: false, ...sample });
      const autoMsg = ctx.formatSwitchFailureMessage({ ok: false, isAutoSwitch: true, ...sample });
      assert.equal(cardMsg, bestMsg);
      assert.equal(bestMsg, autoMsg);
      assert.equal(cardMsg.startsWith('agManager.'), false, `untranslated status in ${locale}: ${cardMsg}`);
      assert.ok(cardMsg.length > 5);
    }
  }

  // Simulated Account Manager window close & reopen while switch sw-7 is pending needs_login:
  ctx.state.locale = 'zh-CN';
  ctx.state.manager = {
    isSwitching: false,
    isAutoSwitching: false,
    isWarming: false,
    accounts: [{ id: 'acc-b', email: 'target-b@example.test' }],
    activeAccounts: { classic: null },
    switchResult: {
      opId: 'sw-7',
      status: 'needs_login',
      stage: 'verify',
      target: 'classic',
      targetAccountId: 'acc-b',
      actualAccountId: null,
      actualAccountUnimported: false,
      restoredAccountId: null,
      restoredUnimported: false,
      reasonCode: 'NEEDS_LOGIN',
      canReverify: true,
      canRestore: true,
      willRestartOnRestore: true,
      desktopLaunched: true,
      autoSwitchPaused: true,
      isAutoSwitch: false,
      updatedAtMs: 1766390000000
    }
  };
  ctx.renderSwitchResultBanner();

  assert.equal(bannerEl.classList.contains('hidden'), false, 'reopened window must display pending switchResult banner');
  const reverifyBtn = findById(bannerEl, 'agmReverifySwitchBtn');
  const restoreBtn = findById(bannerEl, 'agmRestorePreviousBtn');
  assert.ok(reverifyBtn && !reverifyBtn.disabled, 'Reverify button must be enabled');
  assert.ok(restoreBtn && !restoreBtn.disabled, 'Restore button must be enabled');
  const bannerText = collectText(bannerEl);
  assert.ok(bannerText.includes('target-b@example.test'));
  assert.ok(bannerText.includes('可能再次重启桌面窗口'), 'must warn next to Restore button when restart may occur');

  // While a switch/reverify is in flight, banner buttons disable to prevent duplicate requests
  ctx.state.manager.isSwitching = true;
  ctx.renderSwitchResultBanner();
  assert.equal(findById(bannerEl, 'agmReverifySwitchBtn')?.disabled, true);
  assert.equal(findById(bannerEl, 'agmRestorePreviousBtn')?.disabled, true);
  ctx.state.manager.isSwitching = false;
  ctx.renderSwitchResultBanner();

  // Clicking Reverify sends ONLY opId ('sw-7')
  await findById(bannerEl, 'agmReverifySwitchBtn').click();
  assert.deepEqual(apiCalls[0], { action: 'reverify', opId: 'sw-7' });

  // Simulated unimported account A restored state ('已恢复原账号（未导入）')
  ctx.state.manager.switchResult = {
    opId: 'sw-8',
    status: 'restored',
    stage: 'restore',
    target: 'classic',
    targetAccountId: 'acc-b',
    actualAccountId: null,
    actualAccountUnimported: true,
    restoredAccountId: null,
    restoredUnimported: true,
    reasonCode: '',
    canReverify: false,
    canRestore: false,
    willRestartOnRestore: false,
    desktopLaunched: true,
    autoSwitchPaused: false,
    isAutoSwitch: false,
    updatedAtMs: 1766390005000
  };
  ctx.renderSwitchResultBanner();
  assert.equal(bannerEl.classList.contains('is-ok'), true);
  assert.equal(findById(bannerEl, 'agmRestorePreviousBtn'), null, 'old restore button must not appear after restore');
  assert.ok(collectText(bannerEl).includes('已恢复原账号（未导入）'));
});

test('antigravityManager.html loads appearanceBoot, rowIconMasks, and dashboard-twin shell controls', () => {
  const html = readRenderer('antigravityManager.html');
  const scripts = [...html.matchAll(/<script\s+src="([^"]+)"/g)].map((m) => m[1]);

  const idxTheme = scripts.indexOf('themePresets.js');
  const idxBoot = scripts.indexOf('appearanceBoot.js');
  const idxMasks = scripts.indexOf('rowIconMasks.js');
  const idxMain = scripts.indexOf('antigravityManager.js');

  assert.ok(idxBoot > idxTheme && idxBoot < idxMain, 'appearanceBoot.js must load after themePresets.js and before antigravityManager.js');
  assert.ok(idxMasks >= 0 && idxMasks < idxMain, 'rowIconMasks.js must load before antigravityManager.js');
  assert.equal(fs.existsSync(path.resolve(rendererDir, 'appearanceBoot.js')), true);
  assert.equal(fs.existsSync(path.resolve(rendererDir, 'rowIconMasks.js')), true);

  assert.match(html, /id="agmShell"/);
  assert.match(html, /id="agmStage"/);
  assert.match(html, /id="agmHeaderRefreshBtn"[^>]*data-i18n-aria-label="agManager\.refreshAll"/);
  assert.match(html, /id="agmFilterChips"[^>]*class="[^"]*\bseg\b[^"]*"/);
  assert.match(html, /class="[^"]*\bagm-dialog-tabs\b[^"]*\bseg\b[^"]*"/);
});

test('antigravityManager applyAppearance resolves Follow-System palettes, text scale, dashboardBackdrop, and syncSegIndicator', () => {
  const js = readRenderer('antigravityManager.js');
  const themePresets = require('../src/electron/renderer/themePresets');
  const fontSettings = require('../src/shared/fontSettings');
  const glassRendering = require('../src/electron/renderer/glassRendering');
  const motionPreference = require('../src/electron/motionPreference');

  const snippet = extractFunction(js, 'function applyAppearance(', '\nfunction hideToast(');

  function makeClassList(initial = []) {
    const set = new Set(initial);
    return {
      add: (...cls) => cls.forEach((c) => c && set.add(c)),
      remove: (...cls) => cls.forEach((c) => set.delete(c)),
      toggle: (c, force) => {
        const on = force === undefined ? !set.has(c) : Boolean(force);
        if (on) set.add(c);
        else set.delete(c);
        return on;
      },
      contains: (c) => set.has(c)
    };
  }

  const rootProps = new Map();
  const rootClasses = makeClassList();
  const bodyClasses = makeClassList();
  const toggleClasses = makeClassList();
  const toggleAttrs = new Map();
  const docEl = {
    dataset: {},
    classList: rootClasses,
    style: {
      setProperty: (k, v) => rootProps.set(k, v),
      removeProperty: (k) => rootProps.delete(k)
    }
  };
  const bodyEl = { classList: bodyClasses };
  const themeToggleEl = {
    classList: toggleClasses,
    setAttribute: (k, v) => toggleAttrs.set(k, v)
  };

  function makeSegNode(tag, cls = '') {
    const classes = makeClassList(cls.split(/\s+/).filter(Boolean));
    const attrs = new Map();
    const children = [];
    const node = {
      tagName: tag.toUpperCase(),
      style: {},
      offsetWidth: 0,
      offsetLeft: 0,
      classList: classes,
      children,
      get className() { return ''; },
      set className(val) {
        for (const c of String(val || '').split(/\s+/).filter(Boolean)) classes.add(c);
      },
      setAttribute: (k, v) => attrs.set(k, v),
      getAttribute: (k) => attrs.get(k),
      prepend: (child) => { children.unshift(child); },
      querySelector: (sel) => {
        if (sel === ':scope > .seg-indicator') {
          return children.find((c) => c.classList.contains('seg-indicator')) || null;
        }
        if (sel.includes('.agm-chip.active')) {
          return children.find((c) => (c.classList.contains('agm-chip') || c.classList.contains('agm-dialog-tab')) && c.classList.contains('active')) || null;
        }
        return null;
      }
    };
    return node;
  }

  const ctx = {
    themePresetsApi: themePresets,
    fontSettingsApi: fontSettings,
    glassRenderingApi: {
      ...glassRendering,
      applyNativeMaterialClasses: (mat) => glassRendering.applyNativeMaterialClasses(mat, docEl, bodyEl)
    },
    motionPreferenceApi: motionPreference,
    reducedMotionMedia: { matches: false },
    navigator: { userAgent: 'Mozilla/5.0 (X11; Linux x86_64)' },
    nativeMaterialState: { type: 'transparent', colorScheme: 'light', reducedTransparency: false, highContrast: false },
    state: { flat: false, settings: {} },
    els: { body: bodyEl, themeToggle: themeToggleEl },
    document: {
      documentElement: docEl,
      body: bodyEl,
      createElement: (tag) => makeSegNode(tag)
    }
  };
  vm.runInNewContext(snippet, ctx);

  // Follow-System Light resolves light preset (#ffffff) and enables .agm-light
  ctx.applyAppearance({ textSize: 'larger', dashboardBackdrop: 'solid' });
  assert.equal(rootClasses.contains('agm-light'), true);
  assert.equal(rootProps.get('--glass-rgb'), '255, 255, 255');
  assert.equal(rootProps.get('color-scheme'), 'light');
  assert.equal(rootProps.get('--ui-text-scale'), '1.1');
  assert.equal(ctx.state.flat, true);
  assert.equal(bodyClasses.contains('flat'), true);
  assert.equal(toggleClasses.contains('is-active'), true);
  assert.equal(toggleAttrs.get('aria-pressed'), 'true');

  // Follow-System Dark resolves dark preset (#121212) and removes .agm-light
  ctx.nativeMaterialState = { type: 'transparent', colorScheme: 'dark', reducedTransparency: false, highContrast: false };
  ctx.applyAppearance({ textSize: 'largest', dashboardBackdrop: 'inherit', dashboardFlat: true });
  assert.equal(rootClasses.contains('agm-light'), false);
  assert.equal(rootProps.get('--glass-rgb'), '18, 18, 18');
  assert.equal(rootProps.has('color-scheme'), false);
  assert.equal(rootProps.get('--ui-text-scale'), '1.2');
  assert.equal(ctx.state.flat, false, 'explicit dashboardBackdrop=inherit must override legacy dashboardFlat');
  assert.equal(bodyClasses.contains('flat'), false);
  assert.equal(toggleClasses.contains('is-active'), false);
  assert.equal(toggleAttrs.get('aria-pressed'), 'false');

  // Manual themeColors with macGlassFollowSystem=false + legacy dashboardFlat fallback
  ctx.applyAppearance({
    macGlassFollowSystem: false,
    themeColors: { bg: '#ffffff', text: '#1f1e1c' },
    textSize: 'standard',
    dashboardFlat: true
  });
  assert.equal(rootClasses.contains('agm-light'), true);
  assert.equal(rootProps.get('--glass-rgb'), '255, 255, 255');
  assert.equal(rootProps.get('--ui-text-scale'), '1');
  assert.equal(ctx.state.flat, true, 'legacy dashboardFlat=true must still work when dashboardBackdrop is unset');
  assert.equal(bodyClasses.contains('flat'), true);
  assert.equal(toggleClasses.contains('is-active'), true);
  assert.equal(toggleAttrs.get('aria-pressed'), 'true');

  // syncSegIndicator prepends .seg-indicator and positions it over the active chip
  const seg = makeSegNode('div', 'agm-filter-chips seg');
  const activeChip = makeSegNode('button', 'agm-chip active');
  activeChip.offsetWidth = 64;
  activeChip.offsetLeft = 48;
  seg.children.push(activeChip);
  ctx.syncSegIndicator(seg, { animate: false });
  assert.equal(seg.classList.contains('has-indicator'), true);
  const indicator = seg.children[0];
  assert.equal(indicator.classList.contains('seg-indicator'), true);
  assert.equal(indicator.getAttribute('aria-hidden'), 'true');
  assert.equal(indicator.classList.contains('is-ready'), true);
  assert.equal(indicator.classList.contains('is-instant'), false);
  assert.equal(indicator.style.width, '64px');
  assert.equal(indicator.style.transform, 'translate3d(48px, 0px, 0px)');

  // Source wiring invariants
  assert.match(js, /updateSettings\?\.\(\{\s*dashboardBackdrop:\s*nextBackdrop\s*\}\)/);
  assert.doesNotMatch(js, /updateSettings\?\.\(\{\s*dashboardFlat:/);
  assert.match(js, /headerRefreshBtn:\s*document\.getElementById\('agmHeaderRefreshBtn'\)/);
  assert.match(js, /els\.headerRefreshBtn\?\.addEventListener\('click',\s*triggerRefresh\)/);
  assert.match(js, /stage:\s*document\.getElementById\('agmStage'\)/);
  assert.match(js, /els\.stage\?\.getBoundingClientRect/);
  assert.doesNotMatch(js, /function iconClock\(/);
  assert.doesNotMatch(js, /toggleChevron\.textContent\s*=\s*['"]▾['"]/);
});

test('antigravityManager emits 4 KPI cells, header refresh state, and flat 4-column subgrid quota cells', () => {
  const js = readRenderer('antigravityManager.js');

  function makeDomNode(tag) {
    const classes = new Set();
    const attrs = new Map();
    const node = {
      tagName: tag.toUpperCase(),
      textContent: '',
      value: '',
      checked: false,
      disabled: false,
      dataset: {},
      style: {},
      children: [],
      get className() { return [...classes].join(' '); },
      set className(val) {
        classes.clear();
        for (const c of String(val || '').split(/\s+/).filter(Boolean)) classes.add(c);
      },
      classList: {
        add: (...c) => c.forEach((x) => x && classes.add(x)),
        remove: (...c) => c.forEach((x) => classes.delete(x)),
        toggle: (c, on) => {
          const next = on === undefined ? !classes.has(c) : Boolean(on);
          if (next) classes.add(c);
          else classes.delete(c);
          return next;
        },
        contains: (c) => classes.has(c)
      },
      setAttribute: (k, v) => attrs.set(k, v),
      getAttribute: (k) => attrs.get(k),
      appendChild(child) { this.children.push(child); return child; },
      append(...nodes) { this.children.push(...nodes); },
      replaceChildren(...nodes) { this.children = [...nodes]; }
    };
    return node;
  }

  // 1. Verify renderSummaryAndControls emits 4 .agm-kpi-item cells & syncs headerRefreshBtn
  const summarySnippet = [
    extractFunction(js, 'function isAbnormalAccount(', '\nfunction filteredAccounts('),
    extractFunction(js, 'function filteredAccounts(', '\nconst SVG_NS'),
    extractFunction(js, 'function renderSummaryAndControls(', '\nfunction renderAutoSwitchHistory(')
  ].join('\n');

  const statsPills = makeDomNode('div');
  const headerRefreshBtn = makeDomNode('button');
  const summaryCtx = {
    document: { activeElement: null, createElement: (tag) => makeDomNode(tag) },
    state: {
      locale: 'en',
      search: '',
      filter: 'all',
      sort: 'default',
      selectedIds: new Set(),
      refreshClickBusy: false,
      switchBestBusy: false,
      switchingId: '',
      reverifyBusy: false,
      restoreBusy: false,
      batchDeleteConfirm: false,
      lastAutoSwitchSeenAt: 0,
      manager: {
        isRefreshing: true,
        isWarming: false,
        config: {},
        activeAccounts: {},
        accounts: [
          { id: 'a1', email: 'ok@example.test', subscriptionTier: 'ULTRA', hasToken: true, quota: { groups: [{ buckets: [{ remainingFraction: 0.8 }] }] } },
          { id: 'a2', email: 'low@example.test', subscriptionTier: 'PRO', hasToken: true, quota: { groups: [{ buckets: [{ remainingFraction: 0.1 }] }] } },
          { id: 'a3', email: 'bad@example.test', subscriptionTier: 'FREE', hasToken: true, banned: true, quota: { groups: [] } }
        ]
      }
    },
    els: {
      statsPills,
      runtimeMeta: makeDomNode('div'),
      filterChips: [],
      chipCounts: [],
      targetClient: makeDomNode('select'),
      autoSwitchMenuBtn: makeDomNode('button'),
      autoSwitchBtnLabel: makeDomNode('span'),
      autoSwitchEnabledInput: makeDomNode('input'),
      selectionModeSelect: makeDomNode('select'),
      autoSwitchScopeSelect: makeDomNode('select'),
      autoSwitchThresholdInput: makeDomNode('input'),
      autoSwitchCooldownInput: makeDomNode('input'),
      autoResumeEnabledInput: makeDomNode('input'),
      autoResumePromptInput: makeDomNode('input'),
      startupRefreshInput: makeDomNode('input'),
      autoRefreshInput: makeDomNode('input'),
      intervalInput: makeDomNode('input'),
      concurrencyInput: makeDomNode('input'),
      slideDelayInput: makeDomNode('input'),
      autoBanProbeInput: makeDomNode('input'),
      syncToHubInput: makeDomNode('input'),
      cliPathInput: makeDomNode('input'),
      restoreDeviceBtn: makeDomNode('button'),
      refreshNowBtn: makeDomNode('button'),
      refreshNowLabel: makeDomNode('span'),
      headerRefreshBtn,
      cancelRefreshBtn: makeDomNode('button'),
      warmupNowBtn: makeDomNode('button'),
      warmupNowLabel: makeDomNode('span'),
      cancelWarmupBtn: makeDomNode('button'),
      warmupSplit: makeDomNode('div'),
      toggleClaudeBtn: makeDomNode('button'),
      toggleClaudeLabel: makeDomNode('span'),
      switchBestBtn: makeDomNode('button'),
      exportBtn: makeDomNode('button'),
      selectedCount: makeDomNode('span'),
      clearSelectionBtn: makeDomNode('button'),
      batchDeleteBtn: makeDomNode('button')
    },
    t: (k) => k,
    formatInconsistentCredentialTargets: () => '',
    formatSwitchFailureMessage: () => '',
    formatSlotLabel: (s) => s,
    renderAutoSwitchHistory: () => {},
    renderSwitchResultBanner: () => {},
    isAnyWarmupInFlight: () => false,
    isAnySwitchInFlight: () => false,
    showToast: () => {}
  };
  vm.runInNewContext(summarySnippet, summaryCtx);
  summaryCtx.renderSummaryAndControls();

  assert.equal(statsPills.children.length, 4);
  const kpis = statsPills.children.map((item) => ({
    className: item.className,
    value: item.children[0]?.textContent,
    valueClass: item.children[0]?.className,
    label: item.children[1]?.textContent,
    labelClass: item.children[1]?.className
  }));
  assert.deepEqual(kpis, [
    { className: 'agm-kpi-item', value: '3', valueClass: 'agm-kpi-value', label: 'agManager.statTotal', labelClass: 'agm-kpi-label' },
    { className: 'agm-kpi-item is-ok', value: '2', valueClass: 'agm-kpi-value', label: 'agManager.statAvailable', labelClass: 'agm-kpi-label' },
    { className: 'agm-kpi-item is-danger', value: '1', valueClass: 'agm-kpi-value', label: 'agManager.statLowQuota', labelClass: 'agm-kpi-label' },
    { className: 'agm-kpi-item is-warn', value: '1', valueClass: 'agm-kpi-value', label: 'agManager.filter.abnormal', labelClass: 'agm-kpi-label' }
  ]);
  assert.equal(headerRefreshBtn.disabled, true);
  assert.equal(headerRefreshBtn.classList.contains('is-refreshing'), true);

  // Zero lowQuota and abnormal switch to muted tone, and idle state clears headerRefreshBtn
  summaryCtx.state.manager.isRefreshing = false;
  summaryCtx.state.manager.accounts = [summaryCtx.state.manager.accounts[0]];
  summaryCtx.renderSummaryAndControls();
  assert.equal(statsPills.children[2].className, 'agm-kpi-item is-muted');
  assert.equal(statsPills.children[3].className, 'agm-kpi-item is-muted');
  assert.equal(headerRefreshBtn.disabled, false);
  assert.equal(headerRefreshBtn.classList.contains('is-refreshing'), false);

  // 2. Verify renderQuotaGridCell emits flat 4-column subgrid children without iconClock
  const quotaSnippet = [
    extractFunction(js, 'function pctToneClass(', '\nfunction renderQuotaGridCell('),
    extractFunction(js, 'function renderQuotaGridCell(', '\nfunction renderQuotaGroups(')
  ].join('\n');
  const quotaCtx = {
    document: { createElement: (tag) => makeDomNode(tag) },
    t: (k) => k
  };
  vm.runInNewContext(quotaSnippet, quotaCtx);

  const cell = quotaCtx.renderQuotaGridCell({
    periodLabel: '5h',
    resetText: '3h 20m',
    resetIso: '2026-12-26T15:20:00Z',
    resetTone: '5h',
    pct: 42,
    stateTag: 'Paused',
    superseded: true,
    ariaBase: 'Gemini 5h: 42%'
  });
  assert.equal(cell.dataset.resetIso, '2026-12-26T15:20:00Z');
  assert.equal(cell.dataset.ariaBase, 'Gemini 5h: 42%');
  assert.equal(cell.getAttribute('aria-label'), 'Gemini 5h: 42% (3h 20m)');
  assert.equal(cell.children.length, 4, 'enabled quota cell must emit 4 direct subgrid children');
  assert.equal(cell.children[0].className, 'agm-quota-cell-label');
  assert.deepEqual(cell.children[0].children.map((n) => n.className), ['agm-quota-cell-title', 'agm-quota-state-tag']);
  assert.equal(cell.children[1].className, 'agm-quota-reset is-5h');
  assert.deepEqual(cell.children[1].children.map((n) => n.className), ['agm-quota-reset-value']);
  assert.equal(cell.children[1].children[0].textContent, '3h 20m');
  assert.equal(cell.children[2].className, 'agm-meter');
  assert.equal(cell.children[2].children[0].className, 'agm-meter-fill is-warn');
  assert.equal(cell.children[2].children[0].style.width, '42%');
  assert.equal(cell.children[3].className, 'agm-quota-pct is-warn');
  assert.equal(cell.children[3].textContent, '42%');

  const disabledCell = quotaCtx.renderQuotaGridCell({
    periodLabel: 'Weekly',
    resetText: '—',
    disabled: true
  });
  assert.equal(disabledCell.children.length, 3, 'disabled quota cell omits .agm-meter');
  assert.deepEqual(
    disabledCell.children.map((n) => n.className),
    ['agm-quota-cell-label', 'agm-quota-reset is-muted', 'agm-quota-pct is-disabled']
  );
});

test('main.js gives antigravityManagerWindow zoom and dashboard backdrop parity', () => {
  const { EventEmitter } = require('node:events');
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'electron', 'main.js'), 'utf8');

  // 1. setZoomFactor, settings:update, appearance:preview, and applyNativeMaterial include antigravityManagerWindow
  const setZoomSrc = main.slice(main.indexOf('function setZoomFactor('), main.indexOf('function adjustZoom('));
  const agmZoomMatches = setZoomSrc.match(/applyZoomFactor\(antigravityManagerWindow\)/g) || [];
  assert.equal(agmZoomMatches.length, 2, 'setZoomFactor must update antigravityManagerWindow in both preview-reset and save branches');

  const applyMatSrc = main.slice(main.indexOf('function applyNativeMaterial('), main.indexOf('function withHistoryPreview('));
  assert.match(applyMatSrc, /if \(agWindow\) syncDashboardWindowsBackdrop\(agWindow, source\);/);
  assert.doesNotMatch(applyMatSrc, /if \(agWindow\) syncWindowsBackdrop\(agWindow/);

  const settingsStart = main.indexOf("ipcMain.handle('settings:update'");
  const previewStart = main.indexOf("ipcMain.handle('appearance:preview'", settingsStart);
  const previewEnd = main.indexOf("ipcMain.on('window:viewState'", previewStart);
  assert.match(main.slice(settingsStart, previewStart), /applyZoomFactor\(antigravityManagerWindow\)/);
  assert.match(main.slice(previewStart, previewEnd), /applyZoomFactor\(antigravityManagerWindow,\s*zoomFactor\)/);

  // 2. Execute createAntigravityManagerWindow in VM to verify zoomFactor, did-finish-load, before-input-event, and syncDashboardWindowsBackdrop
  const createStart = main.indexOf('function createAntigravityManagerWindow(');
  const createEnd = main.indexOf('\nconst approvalAlertRuntime =', createStart);
  assert.ok(createStart >= 0 && createEnd > createStart);
  const createSrc = main.slice(createStart, createEnd);

  const zoomApplies = [];
  const shortcutCalls = [];
  const dashboardBackdropCalls = [];
  const rawBackdropCalls = [];

  class MockWindow extends EventEmitter {
    constructor(options) {
      super();
      this.options = options;
      this.webContents = new EventEmitter();
      this.webContents.setWindowOpenHandler = () => {};
    }
    isDestroyed() { return false; }
    loadFile() { return Promise.resolve(); }
  }

  const ctx = vm.createContext({
    antigravityManagerWindow: null,
    antigravityManagerWindowReady: false,
    antigravityManagerService: null,
    settings: { zoomFactor: 1.25, dashboardBackdrop: 'solid' },
    previewZoomFactor: null,
    process: { platform: 'win32' },
    path,
    __dirname: path.join(__dirname, '..', 'src', 'electron'),
    BrowserWindow: MockWindow,
    ensureAntigravityManagerService: () => {},
    showDashboardWindow: () => {},
    appWindowIcon: () => ({}),
    clampZoom: (v) => Number(v || 1),
    applyZoomFactor: (win, z) => zoomApplies.push([win, z]),
    handleZoomShortcut: (ev, input, win) => shortcutCalls.push([ev, input, win]),
    applyWindowsChrome: () => {},
    suppressLinuxSystemContextMenu: () => {},
    syncDashboardWindowsBackdrop: (win) => dashboardBackdropCalls.push(win),
    syncWindowsBackdrop: (win) => rawBackdropCalls.push(win),
    attachNativeMaterialVisibility: () => {},
    syncNativeMaterialVisibility: () => {},
    nativeMaterialOptions: () => ({}),
    isAllowedExternalUrl: () => false,
    shell: { openExternal: () => {} },
    discardFailedAntigravityManagerWindow: () => {}
  });
  vm.runInContext(createSrc, ctx);

  const win = ctx.createAntigravityManagerWindow();
  assert.equal(win.options.webPreferences.zoomFactor, 1.25);
  assert.equal(dashboardBackdropCalls.length, 1);
  assert.equal(dashboardBackdropCalls[0], win);
  assert.equal(rawBackdropCalls.length, 0);

  win.webContents.emit('did-finish-load');
  assert.equal(zoomApplies.length, 1);
  assert.deepEqual(zoomApplies[0], [win, 1.25]);

  const fakeEvent = {};
  const fakeInput = { type: 'keyDown', key: '=', control: true };
  win.webContents.emit('before-input-event', fakeEvent, fakeInput);
  assert.equal(shortcutCalls.length, 1);
  assert.deepEqual(shortcutCalls[0], [fakeEvent, fakeInput, win]);
});

test('v5.0.8 UI exposes antigravity_unified OAuth option, dual-channel classification, and legacy 2.40+ switch guidance', () => {
  const html = readRenderer('antigravityManager.html');
  const js = readRenderer('antigravityManager.js');

  assert.match(
    html,
    /<select id="agmOAuthClientSelect"[\s\S]*?<option value="antigravity_unified" selected data-i18n="agManager\.oauthUnified">/
  );

  const fnSrc = extractFunction(js, 'function classifyAccountChannels', 'function formatSlotLabel');
  const ctx = vm.createContext({});
  vm.runInContext(fnSrc, ctx);

  assert.equal(ctx.classifyAccountChannels({ oauthChannels: ['antigravity_enterprise', 'antigravity_unified'] }).kind, 'dual');
  assert.equal(ctx.classifyAccountChannels({ oauthChannels: ['antigravity_unified'] }).kind, 'unified');
  assert.equal(ctx.classifyAccountChannels({ oauthChannels: ['antigravity_gcp'] }).kind, 'gcp');
  assert.equal(ctx.classifyAccountChannels({ oauthChannels: ['antigravity_enterprise'] }).kind, 'legacy');
  assert.equal(ctx.classifyAccountChannels({ oauthChannels: ['antigravity_enterprise'] }).needsUpgrade, true);
  assert.equal(ctx.classifyAccountChannels({}).kind, 'unknown');

  assert.equal(ctx.usesUnifiedVersion('2.40.0'), true);
  assert.equal(ctx.usesUnifiedVersion('2.43.1'), true);
  assert.equal(ctx.usesUnifiedVersion('2.39.9'), false);
  assert.equal(ctx.usesUnifiedVersion(''), false);

  assert.equal(ctx.shouldWarnOnLegacySwitch({ oauthChannels: ['antigravity_enterprise'] }, 'classic', '2.43.1'), true);
  assert.equal(ctx.shouldWarnOnLegacySwitch({ oauthChannels: ['antigravity_enterprise'] }, 'classic', '2.39.0'), false);
  assert.equal(ctx.shouldWarnOnLegacySwitch({ oauthChannels: ['antigravity_enterprise'] }, 'ide', '2.43.1'), false);
  assert.equal(ctx.shouldWarnOnLegacySwitch({ oauthChannels: ['antigravity_enterprise', 'antigravity_unified'] }, 'classic', '2.43.1'), false);
});
