'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const {
  createOpenClawBuiltinRuntime,
  parseWeixinApiJson,
  resolveSafeIlinkBaseUrl,
  splitWeChatChunks
} = require('../../src/hub/openclawBuiltinRuntime');
const { createIntegrationManager } = require('../../src/hub/integrations');
const { persistWeixinBinding } = require('../../src/hub/openclawProvisioner');
const { createReportManager } = require('../../src/hub/reports');
const {
  getDevicesAndHealthQuery,
  getLimitsOverviewQuery,
  getLiveTokenRateSummary,
  getSubscriptionsAndForecastsQuery,
  listSessionsQuery,
  queryUsageBreakdown,
  queryUsageHistory
} = require('../../src/shared/openclawQueries');
const { createHub } = require('../../src/hub/server');

function makeTestExecuteQuery(device) {
  const stats = {
    updatedAt: device.updatedAt,
    devices: [device],
    periods: device.periods,
    limits: device.limits
  };
  const history = device.history;
  const devices = [device];
  const subscriptionsDoc = { subscriptions: [] };
  return (queryType, params = {}, openclawCfg = {}) => {
    if (queryType === 'usage') {
      return { ok: true, ...queryUsageBreakdown({ stats, history, devices, period: params.period, groupBy: params.groupBy, limit: params.limit }) };
    }
    if (queryType === 'sessions') {
      return {
        ok: true,
        ...listSessionsQuery({
          stats,
          period: params.period,
          state: params.state,
          client: params.client,
          project: params.project,
          search: params.search,
          limit: params.limit,
          sessionTitlesEnabled: true
        })
      };
    }
    if (queryType === 'session_detail') {
      if (!openclawCfg?.queryPermissions?.allowSessionDetail) {
        return { ok: false, error: 'session_detail_disabled', statusCode: 403 };
      }
      return { ok: true, sessionId: params?.sessionId };
    }
    if (queryType === 'history') {
      return { ok: true, ...queryUsageHistory({ history, resolution: params.resolution, from: params.from, to: params.to, groupBy: params.groupBy, limit: params.limit }) };
    }
    if (queryType === 'devices') {
      return { ok: true, ...getDevicesAndHealthQuery({ stats, deviceId: params.deviceId, includeDiagnostics: params.includeDiagnostics !== false }) };
    }
    if (queryType === 'limits') {
      return { ok: true, ...getLimitsOverviewQuery({ stats, thirdPartyOnly: Boolean(params.thirdPartyOnly), provider: params.provider }) };
    }
    if (queryType === 'subscriptions') {
      return { ok: true, ...getSubscriptionsAndForecastsQuery({ subscriptionsDoc, stats, activeOnly: Boolean(params.activeOnly), includeForecasts: params.includeForecasts !== false }) };
    }
    if (queryType === 'live_rate') {
      return { ok: true, ...getLiveTokenRateSummary({ stats }) };
    }
    if (queryType === 'service_status') {
      return {
        ok: true,
        serviceStatus: { available: false },
        codexResetForecast: { available: false },
        approvalAlerts: { available: true, count: 0, alerts: [] }
      };
    }
    return { ok: false, error: 'unsupported_query_type' };
  };
}

function makeTempDir(prefix = 'tm-oc-builtin-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function localDayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function makeRichDevice(deviceId = 'mac-1', dayKey = localDayKey()) {
  const nowIso = new Date().toISOString();
  const [y, m, d] = dayKey.split('-').map(Number);
  const dayStartIso = new Date(y, m - 1, d, 0, 0, 0, 0).toISOString();
  const dayEndIso = new Date(Math.max(new Date(y, m - 1, d + 1, 0, 0, 0, 0).getTime(), Date.now() + 3_600_000)).toISOString();
  const monthStartIso = new Date(y, m - 1, 1, 0, 0, 0, 0).toISOString();
  const tokens = 120_000;
  return {
    deviceId,
    hostname: `${deviceId}.local`,
    osName: 'macOS',
    osVersion: '15.2',
    platform: 'darwin',
    updatedAt: nowIso,
    clientStatus: { codex: 'active', claude: 'active' },
    clientHealth: {
      version: 1,
      clients: {
        codex: {
          source: { state: 'detected', detectedCount: 1, checkedCount: 1 },
          collection: { state: 'ok', lastAttemptAt: nowIso, lastSuccessAt: nowIso },
          data: { liveTokens: tokens },
          overall: 'healthy'
        }
      }
    },
    periodWindows: {
      today: { key: dayKey, start: dayStartIso, endsAt: dayEndIso },
      month: { key: dayKey.slice(0, 7), start: monthStartIso }
    },
    periods: {
      today: {
        totalTokens: tokens,
        costUsd: 1.5,
        inputTokens: 60_000,
        outputTokens: 30_000,
        cacheReadTokens: 30_000,
        cacheWriteTokens: 0,
        clients: { codex: 90_000, claude: 30_000 },
        clientCosts: { codex: 1.1, claude: 0.4 },
        models: { 'gpt-5': 90_000, 'claude-sonnet-4-5': 30_000 },
        modelCosts: { 'gpt-5': 1.1, 'claude-sonnet-4-5': 0.4 },
        projects: {
          'token-monitor': {
            label: 'token-monitor',
            tokens: 100_000,
            costUsd: 1.25,
            clients: { codex: 100_000 },
            models: { 'gpt-5': 100_000 }
          },
          'side-project': {
            label: 'side-project',
            tokens: 20_000,
            costUsd: 0.25,
            clients: { claude: 20_000 },
            models: { 'claude-sonnet-4-5': 20_000 }
          }
        },
        sessions: {
          'codex:sess-1': {
            client: 'codex',
            sessionId: 'sess-1',
            title: 'Implement Built-in ClawBot',
            projectLabel: 'token-monitor',
            latestModel: 'gpt-5',
            totalTokens: 90_000,
            inputTokens: 45_000,
            outputTokens: 25_000,
            cacheReadTokens: 20_000,
            cacheWriteTokens: 0,
            costUsd: 1.1,
            messageCount: 6,
            startedAt: nowIso,
            lastUsedAt: nowIso,
            turnEnded: false,
            liveActivity: { state: 'running', observedAt: nowIso }
          }
        }
      },
      month: {
        totalTokens: tokens,
        costUsd: 1.5,
        clients: { codex: 90_000, claude: 30_000 },
        models: { 'gpt-5': 90_000, 'claude-sonnet-4-5': 30_000 },
        projects: {
          'token-monitor': { label: 'token-monitor', tokens: 100_000, costUsd: 1.25 }
        }
      }
    },
    history: {
      daily: [{ date: dayKey, tokens, cost: 1.5, messages: 6 }],
      monthly: [{ month: dayKey.slice(0, 7), tokens, cost: 1.5, messages: 6 }]
    },
    limits: {
      providers: [
        {
          provider: 'thirdparty',
          adapterId: 'newapi',
          accountLabel: 'Team NewAPI',
          accountEmail: 'private-owner@example.com',
          status: 'ok',
          stale: false,
          balance: { amount: 42.5, currency: 'USD', limit: 100 },
          windows: [{ label: 'Quota', metric: 'credits', usedPercent: 57.5, remainingPercent: 42.5 }]
        }
      ]
    }
  };
}

async function waitForCondition(predicate, timeoutMs = 4000, stepMs = 15) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, stepMs));
  }
  throw new Error('Timed out waiting for condition');
}

test('parseWeixinApiJson, resolveSafeIlinkBaseUrl, and splitWeChatChunks preserve IDs, SSRF safety, and boundaries', () => {
  const parsed = parseWeixinApiJson('{"ret":0,"message_id":9007199254740993123,"item":{"msg_id":12345678901234567890},"count":42}');
  assert.equal(parsed.ret, 0);
  assert.equal(parsed.message_id, '9007199254740993123');
  assert.equal(parsed.item.msg_id, '12345678901234567890');
  assert.equal(parsed.count, 42);

  assert.equal(resolveSafeIlinkBaseUrl('https://ilinkai.weixin.qq.com'), 'https://ilinkai.weixin.qq.com');
  assert.equal(resolveSafeIlinkBaseUrl('https://sub.weixin.qq.com/custom'), 'https://sub.weixin.qq.com');
  assert.equal(resolveSafeIlinkBaseUrl('http://ilinkai.weixin.qq.com'), '');
  assert.equal(resolveSafeIlinkBaseUrl('https://127.0.0.1:8080'), '');
  assert.equal(resolveSafeIlinkBaseUrl('https://evil.example.com'), '');

  const longParagraphs = [
    'A'.repeat(2100),
    'B'.repeat(2100),
    'C'.repeat(1800)
  ].join('\n\n');
  const chunks = splitWeChatChunks(longParagraphs, 3500);
  assert.equal(chunks.length, 3);
  assert.ok(chunks.every((c) => c.length <= 3500));
});

test('builtin runtime polls iLink getupdates, persists state, dedupes uint64 IDs, handles typing, and aborts cleanly', async (t) => {
  const homeDir = makeTempDir('tm-builtin-poll-');
  t.after(() => fs.rmSync(homeDir, { recursive: true, force: true }));

  const env = { HOME: homeDir, USERPROFILE: homeDir };
  persistWeixinBinding({
    accountId: 'acc-1-im-bot',
    botToken: 'wx-bot-secret-token-999',
    baseUrl: 'https://ilinkai.weixin.qq.com',
    userId: 'owner@im.wechat'
  }, { env, homeDir });

  const calls = [];
  let getUpdatesRound = 0;
  let abortedPollSeen = false;

  const testExecuteQuery = makeTestExecuteQuery(makeRichDevice());
  const runtime = createOpenClawBuiltinRuntime({
    getOpenClawConfig: () => ({
      enabled: true,
      mode: 'builtin-weixin',
      to: 'owner@im.wechat',
      builtinRuntime: { autoConnect: true, replyToCommands: true, aiSource: 'disabled' }
    }),
    getAiConfig: () => ({ enabled: false }),
    getSecrets: () => ({ weixinBotToken: 'wx-bot-secret-token-999' }),
    getStats: () => ({ updatedAt: new Date().toISOString(), devices: { 'mac-1': makeRichDevice() } }),
    executeQuery: (queryType, params, cfg) => testExecuteQuery(queryType, params, cfg),
    homeDir,
    env,
    longPollTimeoutMs: 500,
    retryDelayMs: 10,
    fetchImpl: async (url, init = {}) => {
      const urlStr = String(url);
      const body = init.body ? JSON.parse(init.body) : {};
      calls.push({ url: urlStr, headers: init.headers, body });

      if (urlStr.endsWith('/ilink/bot/msg/notifystart') || urlStr.endsWith('/ilink/bot/msg/notifystop')) {
        return new Response(JSON.stringify({ ret: 0 }), { status: 200 });
      }
      if (urlStr.endsWith('/ilink/bot/getconfig')) {
        return new Response(JSON.stringify({ ret: 0, typing_ticket: 'ticket-abc' }), { status: 200 });
      }
      if (urlStr.endsWith('/ilink/bot/sendtyping')) {
        return new Response(JSON.stringify({ ret: 0 }), { status: 200 });
      }
      if (urlStr.endsWith('/ilink/bot/sendmessage')) {
        return new Response('{"ret":0,"message_id":900719925474099888}', { status: 200 });
      }
      if (urlStr.endsWith('/ilink/bot/getupdates')) {
        getUpdatesRound += 1;
        if (getUpdatesRound === 1) {
          // Deliver duplicate uint64 msg + unauthorized third-party msg + valid owner msg
          const rawPayload = JSON.stringify({
            ret: 0,
            get_updates_buf: 'cursor-1',
            msgs: [
              {
                message_id: '__ID1__',
                from_user_id: 'unauthorized@im.wechat',
                context_token: 'evil-ctx',
                item_list: [{ type: 1, text_item: { text: '/usage' } }]
              },
              {
                message_id: '__ID2__',
                from_user_id: 'owner@im.wechat',
                context_token: 'owner-ctx-123',
                item_list: [{ type: 1, text_item: { text: '/usage' } }]
              },
              {
                message_id: '__ID2__',
                from_user_id: 'owner@im.wechat',
                context_token: 'owner-ctx-duplicate',
                item_list: [{ type: 1, text_item: { text: '/usage' } }]
              }
            ]
          })
            .replace('"__ID1__"', '9007199254740994001')
            .replaceAll('"__ID2__"', '9007199254740994002');
          return new Response(rawPayload, { status: 200 });
        }
        // Hang until AbortSignal fires on stop()
        return await new Promise((_, reject) => {
          if (init.signal?.aborted) {
            abortedPollSeen = true;
            reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
            return;
          }
          init.signal?.addEventListener('abort', () => {
            abortedPollSeen = true;
            reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
          }, { once: true });
        });
      }
      throw new Error(`Unexpected URL: ${urlStr}`);
    },
    logger: { error() {}, warn() {}, log() {} }
  });
  t.after(() => runtime.stop());

  await runtime.reconcile();
  await waitForCondition(() => calls.some((c) => c.url.endsWith('/ilink/bot/sendmessage')));

  // Exactly one reply sent to owner (unauthorized sender blocked & duplicate uint64 message_id deduped)
  const sentMessages = calls.filter((c) => c.url.endsWith('/ilink/bot/sendmessage'));
  assert.equal(sentMessages.length, 1);
  assert.equal(sentMessages[0].body.msg.to_user_id, 'owner@im.wechat');
  assert.equal(sentMessages[0].body.msg.context_token, 'owner-ctx-123');
  assert.match(sentMessages[0].body.msg.item_list[0].text_item.text, /120(?:\.0)?K/);

  // Typing start (1) & stop (2) called
  const typingCalls = calls.filter((c) => c.url.endsWith('/ilink/bot/sendtyping'));
  assert.deepEqual(typingCalls.map((c) => c.body.status).sort((a, b) => a - b), [1, 2]);

  // .sync.json & .context-tokens.json written atomically with 0600 permissions
  const syncPath = path.join(homeDir, '.openclaw', 'openclaw-weixin', 'accounts', 'acc-1-im-bot.sync.json');
  const ctxPath = path.join(homeDir, '.openclaw', 'openclaw-weixin', 'accounts', 'acc-1-im-bot.context-tokens.json');
  assert.equal(JSON.parse(fs.readFileSync(syncPath, 'utf8')).get_updates_buf, 'cursor-1');
  assert.equal(JSON.parse(fs.readFileSync(ctxPath, 'utf8'))['owner@im.wechat'], 'owner-ctx-123');
  if (process.platform !== 'win32') {
    assert.equal(fs.statSync(syncPath).mode & 0o777, 0o600);
    assert.equal(fs.statSync(ctxPath).mode & 0o777, 0o600);
  }

  // Stop aborts in-flight long-poll immediately and sends notifystop
  await runtime.stop();
  assert.equal(abortedPollSeen, true);
  assert.ok(calls.some((c) => c.url.endsWith('/ilink/bot/msg/notifystop')));
  assert.equal(runtime.getStatus().state, 'stopped');
});

test('builtin runtime handles -14 stale token pause, restart recovery, and SSRF origin guard', async (t) => {
  const homeDir = makeTempDir('tm-builtin-stale-');
  t.after(() => fs.rmSync(homeDir, { recursive: true, force: true }));
  const env = { HOME: homeDir, USERPROFILE: homeDir };

  persistWeixinBinding({
    accountId: 'acc-stale-im-bot',
    botToken: 'stale-bot-tok',
    baseUrl: 'https://ilinkai.weixin.qq.com',
    userId: 'owner@im.wechat'
  }, { env, homeDir });

  let phase = 'stale';
  const runtime = createOpenClawBuiltinRuntime({
    getOpenClawConfig: () => ({ enabled: true, mode: 'builtin-weixin', to: 'owner@im.wechat' }),
    getAiConfig: () => ({ enabled: false }),
    getSecrets: () => ({ weixinBotToken: 'stale-bot-tok' }),
    getStats: () => ({}),
    executeQuery: () => ({ ok: true }),
    homeDir,
    env,
    sessionPauseDurationMs: 60_000,
    fetchImpl: async (url, init = {}) => {
      const urlStr = String(url);
      if (urlStr.endsWith('/ilink/bot/msg/notifystart') || urlStr.endsWith('/ilink/bot/msg/notifystop')) {
        return new Response(JSON.stringify({ ret: 0 }), { status: 200 });
      }
      if (urlStr.endsWith('/ilink/bot/getupdates')) {
        if (phase === 'stale') {
          return new Response(JSON.stringify({ errcode: -14, errmsg: 'session timeout' }), { status: 200 });
        }
        return await new Promise((_, reject) => {
          init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })), { once: true });
        });
      }
      throw new Error(`Unexpected URL ${urlStr}`);
    },
    logger: { error() {}, warn() {}, log() {} }
  });
  t.after(() => runtime.stop());

  await runtime.reconcile();
  await waitForCondition(() => runtime.getStatus().state === 'token_expired');
  const staleStatus = runtime.getStatus();
  assert.equal(staleStatus.lastError, 'openclaw_weixin_token_expired');
  assert.ok(staleStatus.pausedUntil);

  // Restart clears cooldown and resumes polling
  phase = 'recovered';
  await runtime.restart();
  await waitForCondition(() => runtime.getStatus().state === 'polling');
  assert.equal(runtime.getStatus().pausedUntil, null);

  // Non-weixin custom origin without allowCustomIlinkOrigin falls back safely & SSRF-blocks custom raw URLs
  assert.equal(resolveSafeIlinkBaseUrl('https://169.254.169.254/latest'), '');
});

test('builtin runtime serves slash commands, keyword lookup, chunked outbound deliverEvent, and missing context_token error', async (t) => {
  const dir = makeTempDir('tm-builtin-mgr-');
  const homeDir = path.join(dir, 'home');
  const env = { HOME: homeDir, USERPROFILE: homeDir };
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  persistWeixinBinding({
    accountId: 'acc-cmd-im-bot',
    botToken: 'cmd-bot-token-1234',
    baseUrl: 'https://ilinkai.weixin.qq.com',
    userId: 'cmd-owner@im.wechat'
  }, { env, homeDir });

  const sentTexts = [];
  let ctxInjected = '';
  let pollSeq = 0;

  const dataFile = path.join(dir, 'devices.json');
  const reportsDir = path.join(dir, 'reports');
  const reportManager = createReportManager({
    dataFile,
    reportsDir,
    getStats: () => ({ updatedAt: new Date().toISOString(), devices: { 'mac-1': makeRichDevice() } }),
    getHistory: () => ({ daily: [], monthly: [] }),
    logger: { error() {} }
  });

  const mgrExecuteQuery = makeTestExecuteQuery(makeRichDevice());
  const manager = createIntegrationManager({
    dataFile,
    reportsDir,
    reportManager,
    getStats: () => ({
      updatedAt: new Date().toISOString(),
      devices: { 'mac-1': makeRichDevice() },
      periods: makeRichDevice().periods
    }),
    executeQuery: (queryType, params, openclawCfg) => mgrExecuteQuery(queryType, params, openclawCfg),
    initialConfig: {
      ai: { enabled: false },
      openclaw: {
        enabled: true,
        mode: 'builtin-weixin',
        to: 'cmd-owner@im.wechat',
        builtinRuntime: { autoConnect: true, replyToCommands: true, aiSource: 'disabled' }
      }
    },
    initialSecrets: { weixinBotToken: 'cmd-bot-token-1234' },
    openclawOptions: { homeDir, env },
    fetchImpl: async (url, init = {}) => {
      const urlStr = String(url);
      const body = init.body ? JSON.parse(init.body) : {};
      if (urlStr.endsWith('/ilink/bot/msg/notifystart') || urlStr.endsWith('/ilink/bot/msg/notifystop')) {
        return new Response(JSON.stringify({ ret: 0 }), { status: 200 });
      }
      if (urlStr.endsWith('/ilink/bot/getconfig')) {
        return new Response(JSON.stringify({ ret: 0, typing_ticket: '' }), { status: 200 });
      }
      if (urlStr.endsWith('/ilink/bot/sendmessage')) {
        if (!body?.msg?.context_token) {
          return new Response(JSON.stringify({ ret: -1, errmsg: 'missing context_token' }), { status: 200 });
        }
        sentTexts.push(body.msg.item_list[0].text_item.text);
        return new Response(JSON.stringify({ ret: 0, message_id: `sent-${sentTexts.length}` }), { status: 200 });
      }
      if (urlStr.endsWith('/ilink/bot/getupdates')) {
        pollSeq += 1;
        if (pollSeq === 1) {
          // Return initial commands once context token injection is enabled, or wait
          return new Response(JSON.stringify({
            ret: 0,
            get_updates_buf: 'b1',
            msgs: []
          }), { status: 200 });
        }
        if (ctxInjected) {
          const text = ctxInjected;
          ctxInjected = '';
          return new Response(JSON.stringify({
            ret: 0,
            get_updates_buf: `b-${pollSeq}`,
            msgs: [{
              message_id: String(1000 + pollSeq),
              from_user_id: 'cmd-owner@im.wechat',
              context_token: 'live-ctx-tok',
              item_list: [{ type: 1, text_item: { text } }]
            }]
          }), { status: 200 });
        }
        await new Promise((r) => setTimeout(r, 20));
        return new Response(JSON.stringify({ ret: 0, msgs: [] }), { status: 200 });
      }
      throw new Error(`Unexpected URL ${urlStr}`);
    },
    logger: { error() {}, warn() {}, log() {} }
  });
  t.after(() => manager.stop());

  // Without context_token yet, outbound test push maps to openclaw_missing_context_token
  const noCtxRes = await manager.sendTestNotification({ message: 'ping' });
  assert.equal(noCtxRes.ok, false);
  assert.equal(noCtxRes.error, 'openclaw_missing_context_token');

  // Test each slash command & keyword query without AI
  for (const [cmd, expectedPattern] of [
    ['/help', /\/usage.*\/limits/s],
    ['/usage', /120(?:\.0)?K/],
    ['/projects', /token-monitor/],
    ['/models', /gpt-5/],
    ['/limits', /Team NewAPI/],
    ['/sessions', /Codex/i],
    ['/devices', /mac-1/],
    ['/status', /服务状态|approval/i],
    ['今天各项目消耗多少？', /token-monitor/],
    ['当前还有多少额度？', /42\.5/]
  ]) {
    const beforeLen = sentTexts.length;
    ctxInjected = cmd;
    await waitForCondition(() => sentTexts.length > beforeLen);
    assert.match(sentTexts.at(-1), expectedPattern, `Failed on command: ${cmd}`);
  }

  // Outbound deliverEvent works once context_token has been captured (custom push + quota alert + pushHistory)
  const beforePush = sentTexts.length;
  const pushRes = await manager.pushQueryToOpenClaw({
    type: 'custom',
    customMessage: '自定义主动推送消息OK'
  });
  assert.equal(pushRes.ok, true);
  assert.equal(pushRes.mode, 'builtin-weixin');
  assert.equal(sentTexts.length, beforePush + 1);
  assert.match(sentTexts.at(-1), /自定义主动推送消息OK/);

  const quotaRes = await manager.dispatchEvent({
    eventType: 'quota_alert',
    eventPayload: { provider: 'codex', windowLabel: '5h', remainingPercent: 12, status: 'low' }
  });
  assert.equal(quotaRes.ok, true);
  assert.equal(quotaRes.eventType, 'quota_alert');
  assert.ok(manager.getPushHistory(5).history.some((h) => h.ok && h.mode === 'builtin-weixin'));
});

test('builtin runtime AI Q&A tool loop works for OpenAI (including toolless 400 fallback) and Anthropic, respects privacy gates, V-03, and route endpoints', async (t) => {
  const dir = makeTempDir('tm-builtin-ai-');
  const homeDir = path.join(dir, 'home');
  const env = { HOME: homeDir, USERPROFILE: homeDir };
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  persistWeixinBinding({
    accountId: 'acc-ai-im-bot',
    botToken: 'ai-bot-token-7777',
    baseUrl: 'https://ilinkai.weixin.qq.com',
    userId: 'ai-owner@im.wechat'
  }, { env, homeDir });

  // Pre-seed context_token
  fs.writeFileSync(
    path.join(homeDir, '.openclaw', 'openclaw-weixin', 'accounts', 'acc-ai-im-bot.context-tokens.json'),
    JSON.stringify({ 'ai-owner@im.wechat': 'ai-ctx-1' }),
    { mode: 0o600 }
  );

  const aiCalls = [];
  const wechatReplies = [];
  const pendingMsgs = [];
  let aiBehavior = 'openai-tool';
  let openaiRound = 0;
  let anthropicRound = 0;

  const dataFile = path.join(dir, 'devices.json');
  const reportsDir = path.join(dir, 'reports');
  const hub = createHub({
    port: 0,
    host: '127.0.0.1',
    secret: 'builtin-hub-secret',
    adminSecret: 'builtin-admin-secret',
    dataFile,
    reportsDir,
    integrations: {
      ai: {
        enabled: true,
        protocol: 'openai-compatible',
        baseUrl: 'https://api.inherit.example.com/v1',
        model: 'deepseek-chat',
        language: 'zh-CN'
      },
      openclaw: {
        enabled: true,
        mode: 'builtin-weixin',
        to: 'ai-owner@im.wechat',
        builtinRuntime: {
          autoConnect: true,
          replyToCommands: true,
          aiSource: 'inherit'
        },
        queryPermissions: { allowSessionDetail: false, allowConversationText: false }
      }
    },
    integrationSecrets: {
      aiApiKey: 'sk-inherit-secret-key-9999',
      weixinBotToken: 'ai-bot-token-7777'
    },
    openclawOptions: { homeDir, env },
    integrationFetch: async (url, init = {}) => {
      const urlStr = String(url);
      const body = init.body ? JSON.parse(init.body) : {};
      if (urlStr.startsWith('https://ilinkai.weixin.qq.com/')) {
        if (urlStr.endsWith('/ilink/bot/msg/notifystart') || urlStr.endsWith('/ilink/bot/msg/notifystop')) {
          return new Response(JSON.stringify({ ret: 0 }), { status: 200 });
        }
        if (urlStr.endsWith('/ilink/bot/getconfig')) {
          return new Response(JSON.stringify({ ret: 0, typing_ticket: 't-1' }), { status: 200 });
        }
        if (urlStr.endsWith('/ilink/bot/sendtyping')) {
          return new Response(JSON.stringify({ ret: 0 }), { status: 200 });
        }
        if (urlStr.endsWith('/ilink/bot/sendmessage')) {
          wechatReplies.push(body.msg.item_list[0].text_item.text);
          return new Response(JSON.stringify({ ret: 0, message_id: `m-${wechatReplies.length}` }), { status: 200 });
        }
        if (urlStr.endsWith('/ilink/bot/getupdates')) {
          if (pendingMsgs.length > 0) {
            const batch = pendingMsgs.splice(0, pendingMsgs.length);
            return new Response(JSON.stringify({ ret: 0, get_updates_buf: 'c-ai', msgs: batch }), { status: 200 });
          }
          await new Promise((r) => setTimeout(r, 20));
          return new Response(JSON.stringify({ ret: 0, msgs: [] }), { status: 200 });
        }
      }

      aiCalls.push({ url: urlStr, headers: init.headers, body });
      if (aiBehavior === 'openai-tool') {
        openaiRound += 1;
        if (openaiRound === 1) {
          return new Response(JSON.stringify({
            choices: [{
              message: {
                role: 'assistant',
                content: null,
                tool_calls: [{
                  id: 'tc_1',
                  type: 'function',
                  function: {
                    name: 'get_session_detail',
                    arguments: JSON.stringify({ client: 'codex', sessionId: 'sess-1', includeConversation: true })
                  }
                }, {
                  id: 'tc_2',
                  type: 'function',
                  function: {
                    name: 'query_usage_breakdown',
                    arguments: JSON.stringify({ period: 'today', groupBy: 'project' })
                  }
                }]
              }
            }]
          }), { status: 200 });
        }
        return new Response(JSON.stringify({
          choices: [{
            message: {
              role: 'assistant',
              content: '今日消耗 120K tokens，sk-inherit-secret-key-9999 和 private-owner@example.com 不应出现。'
            }
          }]
        }), { status: 200 });
      }
      if (aiBehavior === 'openai-toolless-400') {
        if (Array.isArray(body.tools)) {
          return new Response(JSON.stringify({ error: { message: 'tools parameter unsupported' } }), { status: 400 });
        }
        return new Response(JSON.stringify({
          choices: [{ message: { role: 'assistant', content: '无工具模式回复：今日总量 120K' } }]
        }), { status: 200 });
      }
      if (aiBehavior === 'anthropic-tool') {
        anthropicRound += 1;
        if (anthropicRound === 1) {
          return new Response(JSON.stringify({
            content: [{
              type: 'tool_use',
              id: 'atu_1',
              name: 'get_quota_limits',
              input: { thirdPartyOnly: true }
            }]
          }), { status: 200 });
        }
        return new Response(JSON.stringify({
          content: [{ type: 'text', text: 'Anthropic 查询结论：Team NewAPI 余额 $42.50' }]
        }), { status: 200 });
      }
      if (aiBehavior === 'anthropic-long') {
        const longReply = `${'甲'.repeat(2400)}\n\n${'乙'.repeat(2400)}`;
        return new Response(JSON.stringify({
          content: [{ type: 'text', text: longReply }]
        }), { status: 200 });
      }
      throw new Error(`Unexpected AI call: ${urlStr}`);
    },
    logger: { error() {}, warn() {}, log() {} }
  });

  await hub.start();
  t.after(() => hub.stop());

  const hubBase = `http://127.0.0.1:${hub.server.address().port}`;
  const auth = { authorization: 'Bearer builtin-hub-secret' };

  await fetch(`${hubBase}/api/ingest`, {
    method: 'POST',
    headers: { ...auth, 'content-type': 'application/json' },
    body: JSON.stringify(makeRichDevice())
  });

  // 1. OpenAI inherited AI Q&A executes tool calls, enforces session_detail_disabled, and redacts secrets & emails
  pendingMsgs.push({
    message_id: '5001',
    from_user_id: 'ai-owner@im.wechat',
    context_token: 'ai-ctx-1',
    item_list: [{ type: 1, text_item: { text: '详细说说刚才会话写了啥？' } }]
  });
  await waitForCondition(() => wechatReplies.length >= 1);
  assert.equal(aiCalls.length, 2);
  assert.equal(aiCalls[0].headers.authorization, 'Bearer sk-inherit-secret-key-9999');
  const toolResponses = aiCalls[1].body.messages.filter((m) => m.role === 'tool');
  assert.equal(toolResponses.length, 2);
  assert.match(toolResponses[0].content, /session_detail_disabled/);
  assert.match(toolResponses[1].content, /token-monitor/);
  assert.equal(wechatReplies[0].includes('sk-inherit-secret-key-9999'), false);
  assert.equal(wechatReplies[0].includes('private-owner@example.com'), false);
  assert.match(wechatReplies[0], /今日消耗 120K/);

  // 2. OpenAI 400 toolless fallback
  aiCalls.length = 0;
  aiBehavior = 'openai-toolless-400';
  pendingMsgs.push({
    message_id: '5002',
    from_user_id: 'ai-owner@im.wechat',
    context_token: 'ai-ctx-1',
    item_list: [{ type: 1, text_item: { text: '再概括一下用量' } }]
  });
  await waitForCondition(() => wechatReplies.length >= 2);
  assert.equal(aiCalls.length, 2);
  assert.equal(aiCalls[1].body.tools, undefined);
  assert.match(wechatReplies[1], /无工具模式回复/);

  // 3. Switch to dedicated custom Anthropic model via /api/reports/integrations (raw apiKey never echoed back)
  const putCustom = await (await fetch(`${hubBase}/api/reports/integrations`, {
    method: 'PUT',
    headers: { ...auth, 'content-type': 'application/json' },
    body: JSON.stringify({
      openclaw: {
        builtinRuntime: {
          aiSource: 'custom',
          ai: {
            protocol: 'anthropic-messages',
            baseUrl: 'https://api.custom-claude.example.com',
            model: 'claude-3-5-haiku'
          },
          apiKey: 'sk-ant-custom-secret-8888'
        }
      }
    })
  })).json();
  assert.equal(putCustom.ok, true);
  assert.equal(putCustom.openclaw.builtinRuntime.aiApiKeyConfigured, true);
  assert.equal(JSON.stringify(putCustom).includes('sk-ant-custom-secret-8888'), false);

  aiCalls.length = 0;
  aiBehavior = 'anthropic-tool';
  pendingMsgs.push({
    message_id: '5003',
    from_user_id: 'ai-owner@im.wechat',
    context_token: 'ai-ctx-1',
    item_list: [{ type: 1, text_item: { text: '查一下第三方额度还有多少' } }]
  });
  await waitForCondition(() => wechatReplies.length >= 3);
  assert.equal(aiCalls[0].headers['x-api-key'], 'sk-ant-custom-secret-8888');
  assert.match(wechatReplies[2], /42\.50/);

  // Long (>3,500-char) AI reply splits cleanly into multiple sequential sendmessage chunks
  aiBehavior = 'anthropic-long';
  const beforeLongReplies = wechatReplies.length;
  pendingMsgs.push({
    message_id: '5004',
    from_user_id: 'ai-owner@im.wechat',
    context_token: 'ai-ctx-1',
    item_list: [{ type: 1, text_item: { text: '请给我一份完整详细的用量长报告' } }]
  });
  await waitForCondition(() => wechatReplies.length >= beforeLongReplies + 2);
  assert.equal(wechatReplies.length, beforeLongReplies + 2);
  assert.ok(wechatReplies.slice(beforeLongReplies).every((chunk) => chunk.length <= 3500));

  // 4. V-03: Changing custom AI baseUrl origin without new apiKey clears stored builtinAiApiKey
  const putOriginChange = await (await fetch(`${hubBase}/api/reports/integrations`, {
    method: 'PUT',
    headers: { ...auth, 'content-type': 'application/json' },
    body: JSON.stringify({
      openclaw: {
        builtinRuntime: {
          aiSource: 'custom',
          ai: {
            protocol: 'anthropic-messages',
            baseUrl: 'https://api.different-origin.example.org',
            model: 'claude-3-5-haiku'
          }
        }
      }
    })
  })).json();
  assert.equal(putOriginChange.ok, true);
  assert.equal(putOriginChange.openclaw.builtinRuntime.aiApiKeyConfigured, false);
  assert.equal(hub.getOpenClawBuiltinAiApiKey(), '');

  // 5. Runtime status & restart routes return sanitized runtime snapshot
  const rtRes = await (await fetch(`${hubBase}/api/integrations/openclaw/runtime`, { headers: auth })).json();
  assert.equal(rtRes.ok, true);
  assert.equal(rtRes.runtime.mode, 'builtin-weixin');
  assert.equal(JSON.stringify(rtRes).includes('ai-bot-token-7777'), false);

  const deniedRestart = await fetch(`${hubBase}/api/integrations/openclaw/runtime/restart`, {
    method: 'POST',
    headers: auth
  });
  assert.equal(deniedRestart.status, 403);

  const restartRes = await (await fetch(`${hubBase}/api/integrations/openclaw/runtime/restart`, {
    method: 'POST',
    headers: { authorization: 'Bearer builtin-admin-secret' }
  })).json();
  assert.equal(restartRes.ok, true);
  assert.equal(restartRes.runtime.active, true);
});
