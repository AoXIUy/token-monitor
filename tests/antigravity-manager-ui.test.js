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
  assert.match(js, /function isAnyWarmupInFlight\(/);
  const renderSummaryFn = extractFunction(js, 'function renderSummaryAndControls(', '\nfunction renderAutoSwitchHistory(');
  assert.match(renderSummaryFn, /const warming = isAnyWarmupInFlight\(\)/);
  const warmupClickBlock = extractFunction(js, "els.warmupNowBtn?.addEventListener('click'", '\n  els.cancelWarmupBtn?.addEventListener');
  assert.match(warmupClickBlock, /renderAll\(\);/);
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
