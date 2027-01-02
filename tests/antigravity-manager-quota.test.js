'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const quota = require('../src/electron/antigravityManager/quota');

test('quota endpoints keep Daily->Sandbox only (excluding Prod) and EndpointHealthTracker respects 60s cooldown', () => {
  for (const url of [...quota.QUOTA_API_ENDPOINTS, ...quota.QUOTA_SUMMARY_ENDPOINTS]) {
    assert.equal(url.includes('daily-cloudcode-pa'), true);
    assert.equal(url.includes('https://cloudcode-pa.googleapis.com'), false);
  }

  let clock = 10_000;
  const tracker = new quota.EndpointHealthTracker(60_000, () => clock);
  tracker.markFailure(quota.QUOTA_API_ENDPOINTS[0]);
  assert.equal(
    tracker.getOrderedEndpoints(quota.QUOTA_API_ENDPOINTS)[0],
    quota.QUOTA_API_ENDPOINTS[1]
  );

  clock += 61_000;
  assert.equal(
    tracker.getOrderedEndpoints(quota.QUOTA_API_ENDPOINTS)[0],
    quota.QUOTA_API_ENDPOINTS[0]
  );
});

test('modelQuotaPercentage handles proto3 omitted remainingFraction=0 when resetTime exists', () => {
  assert.equal(quota.modelQuotaPercentage({ resetTime: '2026-11-23T12:00:00Z' }), 0);
  assert.equal(quota.modelQuotaPercentage({ remainingFraction: 0.425 }), 43);
  assert.equal(quota.modelQuotaPercentage({}), null);
});

test('classify403Response distinguishes validation_required, model_forbidden, and account ban', () => {
  const val = quota.classify403Response(403, '{"error":{"details":[{"reason":"VALIDATION_REQUIRED"}]}}');
  assert.equal(val.kind, 'validationRequired');

  const modelScoped = quota.classify403Response(403, '{"error":{"message":"Model gemini-3-pro-high unavailable for tier"}}');
  assert.equal(modelScoped.kind, 'modelForbidden');
  assert.equal(modelScoped.modelScope, 'gemini-3-pro-high');

  const ban = quota.classify403Response(403, '{"error":{"message":"Account suspended due to TOS_VIOLATION","status":"PERMISSION_DENIED"}}');
  assert.equal(ban.kind, 'banned');
  assert.equal(ban.banInfo.code, 'TOS_VIOLATION');
});

test('Gemini 4 codename extraction and group matching isolate argon from non-Ultra tiers', () => {
  assert.equal(quota.extractGemini4Codename('gemini-4.0-argon-high'), 'argon');
  assert.equal(quota.extractGemini4Codename('gemini-4-pro-high'), null);
  assert.equal(quota.isModelCompliantWithBaseline('gemini-2.5-pro'), false);
  assert.equal(quota.isModelCompliantWithBaseline('gemini-3.1-pro-high'), true);
  assert.equal(quota.isModelCompliantWithBaseline('gpt-oss-120b'), false);
  assert.equal(quota.isModelCompliantWithBaseline('gpt-oss-120b-medium'), false);

  const groups = [
    { displayName: 'Claude & 3P', buckets: [{ bucketId: 'claude-5h', remainingFraction: 0.7 }] },
    { displayName: 'Gemini General', buckets: [{ bucketId: 'gemini-5h', remainingFraction: 0.9 }] }
  ];
  const freeArgon = quota.matchQuotaGroupForModel(groups, 'gemini-4.0-argon-high', false, ['argon']);
  assert.equal(freeArgon.kind, 'skipUnauthorized');
  const retiredGpt = quota.matchQuotaGroupForModel(groups, 'gpt-oss-120b', false, ['argon']);
  assert.equal(retiredGpt.kind, 'skipUnauthorized');
  const claudeMatch = quota.matchQuotaGroupForModel(groups, 'claude-sonnet-4-6', false, ['argon']);
  assert.equal(claudeMatch.kind, 'matched');
  assert.equal(claudeMatch.group.displayName, 'Claude & 3P');
});

test('runSlidingWindowBatch respects concurrency limit and AbortSignal cancellation', async () => {
  let active = 0;
  let maxActive = 0;
  const items = [1, 2, 3, 4, 5, 6];
  const controller = new AbortController();
  const seen = [];

  const res = await quota.runSlidingWindowBatch(items, {
    concurrency: 2,
    slideDelaySecs: 0,
    signal: controller.signal,
    worker: async (item) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      seen.push(item);
      await new Promise((r) => setTimeout(r, 10));
      active -= 1;
      if (seen.length >= 4) controller.abort();
      return true;
    }
  });

  assert.ok(maxActive <= 2);
  assert.ok(res.success >= 2 && res.total === 6);
});

test('fetchQuotaSummary retains proto3-omitted 0% depleted buckets and AbortError does not poison EndpointHealthTracker', async () => {
  const tracker = new quota.EndpointHealthTracker(60_000, () => 1000);
  const groups = await quota.fetchQuotaSummary('ya29.tok', 'proj-1', {
    healthTracker: tracker,
    fetch: async () => new Response(JSON.stringify({
      groups: [
        {
          displayName: 'Gemini',
          buckets: [
            { bucketId: 'gemini-5h', window: '5h', resetTime: '2026-11-23T12:00:00Z' },
            { bucketId: 'gemini-weekly', window: '7d', remainingFraction: 0.4, resetTime: '2026-11-28T00:00:00Z' },
            { bucketId: 'bad-empty', window: '5h', remainingFraction: '' }
          ]
        }
      ]
    }), { status: 200, headers: { 'content-type': 'application/json' } })
  });
  assert.equal(groups.length, 1);
  assert.equal(groups[0].buckets.length, 2);
  assert.equal(groups[0].buckets[0].bucketId, 'gemini-5h');
  assert.equal(groups[0].buckets[0].remainingFraction, 0);

  // AbortError must rethrow without marking endpoints unhealthy or hitting Sandbox
  const controller = new AbortController();
  controller.abort();
  let calls = 0;
  await assert.rejects(() => quota.fetchQuotaSummary('ya29.tok', 'proj-1', {
    healthTracker: tracker,
    signal: controller.signal,
    fetch: async () => {
      calls += 1;
      const err = new Error('Aborted');
      err.name = 'AbortError';
      throw err;
    }
  }), /Aborted/);
  assert.equal(calls, 1);
  assert.equal(tracker.failedAt.size, 0);

  // 401 stops immediately without hitting Sandbox
  let unauthCalls = 0;
  const unauthRes = await quota.fetchQuotaSummary('ya29.bad', 'proj-1', {
    healthTracker: tracker,
    fetch: async () => {
      unauthCalls += 1;
      return new Response('unauthorized', { status: 401 });
    }
  });
  assert.equal(unauthRes, null);
  assert.equal(unauthCalls, 1);

  // Plain-text ban 403 still extracts appeal URL
  const plainBan = quota.classify403Response(403, 'Account has been suspended. Visit https://support.google.com/appeal/123 for help.');
  assert.equal(plainBan.kind, 'banned');
  assert.equal(plainBan.banInfo.appealUrl, 'https://support.google.com/appeal/123');
});

test('fetchAccountQuota preserves UNKNOWN tier when loadCodeAssist fails', async () => {
  const res = await quota.fetchAccountQuota(
    { id: 'acc-1', email: 'u@example.com', subscriptionTier: 'UNKNOWN' },
    { accessToken: 'ya29.valid', refreshToken: '1//rt', expiryTimestamp: Math.floor(Date.now() / 1000) + 7200 },
    {
      fetch: async (url) => {
        if (String(url).includes('loadCodeAssist')) {
          return new Response('error', { status: 500 });
        }
        if (String(url).includes('fetchAvailableModels')) {
          return new Response(JSON.stringify({ models: {} }), { status: 200 });
        }
        return new Response(JSON.stringify({ groups: [] }), { status: 200 });
      }
    }
  );
  assert.equal(res.ok, true);
  assert.equal(res.subscriptionTier, 'UNKNOWN');
});

test('defaultEgressUserAgent uses v5.0.8 Hub metadata and extractGemini4Codename covers Neon/Carbon/Hydrogen/Orchestrator', () => {
  assert.equal(quota.KNOWN_STABLE_VERSION, '4.3.0');
  assert.equal(quota.OFFICIAL_HUB_VERSION, '2.42.0');
  assert.equal(quota.OFFICIAL_HUB_CL, '1047352452');
  assert.equal(quota.defaultEgressUserAgent('linux', 'x64'), 'antigravity/hub/2.42.0 (aidev_client; os_type=linux; arch=amd64; cl=1047352452)');
  assert.equal(quota.defaultEgressUserAgent('win32', 'x64'), 'antigravity/hub/2.42.0 (aidev_client; os_type=windows; arch=amd64; cl=1047352452)');

  assert.equal(quota.extractGemini4Codename('gemini-4-neon-xhigh'), 'neon');
  assert.equal(quota.extractGemini4Codename('gemini-4-carbon-high'), 'carbon');
  assert.equal(quota.extractGemini4Codename('gemini-4-hydrogen-tiered-xhigh'), 'hydrogen');
  assert.equal(quota.extractGemini4Codename('gemini-pro-orchestrator-neon'), 'neon');
  assert.equal(quota.extractGemini4Codename('gemini-pro-orchestrator-argon'), 'argon');
  assert.equal(quota.extractGemini4Codename('gemini-pro-orchestrator'), null);

  const proGroupsWithMergedArgon = [
    {
      displayName: 'Gemini Models',
      description: 'Models within this group: Gemini 4 Neon, Gemini 4 Carbon, Gemini 4 Argon, Gemini 4 Hydrogen',
      buckets: [{ bucketId: 'gemini-5h', window: '5h', remainingFraction: 0.7 }]
    }
  ];
  const mergedArgon = quota.matchQuotaGroupForModel(proGroupsWithMergedArgon, 'gemini-4-argon-high', false, ['neon', 'carbon', 'argon', 'hydrogen']);
  assert.equal(mergedArgon.kind, 'matched');
  assert.equal(mergedArgon.group.displayName, 'Gemini Models');

  const officialAllowedArgon = quota.matchQuotaGroupForModel(
    [{ displayName: 'Gemini Models', buckets: [{ bucketId: 'gemini-5h', window: '5h', remainingFraction: 0.7 }] }],
    'gemini-4-argon-high',
    false,
    ['argon'],
    { officialSupported: true }
  );
  assert.equal(officialAllowedArgon.kind, 'matched');
});

test('fetchQuotaSummary preserves disabled buckets with null remainingFraction and pickMostRestrictiveBucket skips disabled', async () => {
  const groups = await quota.fetchQuotaSummary('ya29.tok', 'proj-1', {
    fetch: async () => new Response(JSON.stringify({
      response: {
        groups: [
          {
            displayName: 'Claude and GPT models',
            description: 'Models within this group: Claude Opus 5.5, Claude Sonnet 5.5, GPT-OSS 120B',
            buckets: [
              { bucketId: '3p-5h', window: '5h', remaining: { remainingFraction: 0.8 }, disabled: true },
              { bucketId: '3p-weekly', window: 'weekly', remainingFraction: 0.45, resetTime: '2026-12-01T16:00:00Z' }
            ]
          }
        ]
      }
    }), { status: 200, headers: { 'content-type': 'application/json' } })
  });

  assert.equal(groups.length, 1);
  assert.equal(groups[0].buckets.length, 2);
  assert.equal(groups[0].buckets[0].disabled, true);
  assert.equal(groups[0].buckets[0].remainingFraction, 0.8);
  assert.equal(groups[0].buckets[1].disabled, false);

  const nullDisabled = await quota.fetchQuotaSummary('ya29.tok', 'proj-1', {
    fetch: async () => new Response(JSON.stringify({
      groups: [{
        displayName: 'Gemini Models',
        buckets: [{ bucketId: 'gemini-5h', window: '5h', disabled: true, resetTime: '2026-12-01T16:00:00Z' }]
      }]
    }), { status: 200, headers: { 'content-type': 'application/json' } })
  });
  assert.equal(nullDisabled[0].buckets.length, 1);
  assert.equal(nullDisabled[0].buckets[0].disabled, true);
  assert.equal(nullDisabled[0].buckets[0].remainingFraction, null);

  const chosen = quota.pickMostRestrictiveBucket([
    { bucketId: 'gemini-5h', window: '5h', remainingFraction: null, disabled: true },
    { bucketId: 'gemini-weekly', window: 'weekly', remainingFraction: 0.65, disabled: false }
  ]);
  assert.equal(chosen.bucketId, 'gemini-weekly');
  assert.equal(quota.pickMostRestrictiveBucket([{ bucketId: 'gemini-5h', window: '5h', remainingFraction: null, disabled: true }]), null);
});

test('fetchAccountQuota and resolveEffectiveModelQuota prefer RetrieveUserQuotaSummary over stale legacy model quotaInfo', async () => {
  // Unit coverage: stale legacy 0% / partial model quotaInfo must not override active grouped buckets
  const claudeGroup = {
    displayName: 'Claude and GPT models',
    buckets: [
      { bucketId: '3p-weekly', window: 'weekly', remainingFraction: 0.6614834, disabled: false, resetTime: '2026-12-05T05:16:02Z' },
      { bucketId: '3p-5h', window: '5h', remainingFraction: 1, disabled: false, resetTime: '' }
    ]
  };
  assert.deepEqual(
    quota.resolveEffectiveModelQuota({ kind: 'matched', group: claudeGroup }, { resetTime: '2026-11-29T11:23:16Z' }),
    { percentage: 66, resetTime: '2026-12-05T05:16:02Z' }
  );
  assert.deepEqual(
    quota.resolveEffectiveModelQuota({ kind: 'matched', group: claudeGroup }, { remainingFraction: 0.16, resetTime: '2026-11-30T17:47:59Z' }),
    { percentage: 66, resetTime: '2026-12-05T05:16:02Z' }
  );

  // Full 100% group with empty resetTime must not leak stale legacy resetTime
  const fullGroup = {
    displayName: 'Claude and GPT models',
    buckets: [
      { bucketId: '3p-5h', window: '5h', remainingFraction: 1, disabled: false, resetTime: '' },
      { bucketId: '3p-weekly', window: 'weekly', remainingFraction: 1, disabled: false, resetTime: '' }
    ]
  };
  assert.deepEqual(
    quota.resolveEffectiveModelQuota({ kind: 'matched', group: fullGroup }, { resetTime: '2026-11-29T11:23:16Z' }),
    { percentage: 100, resetTime: '' }
  );

  // Truly exhausted group bucket still surfaces 0% with the group's resetTime
  const exhaustedGroup = {
    displayName: 'Claude and GPT models',
    buckets: [
      { bucketId: '3p-5h', window: '5h', remainingFraction: 0, disabled: false, resetTime: '2026-11-28T16:00:00Z' },
      { bucketId: '3p-weekly', window: 'weekly', remainingFraction: 0.66, disabled: false, resetTime: '2026-12-05T05:16:02Z' }
    ]
  };
  assert.deepEqual(
    quota.resolveEffectiveModelQuota({ kind: 'matched', group: exhaustedGroup }, { remainingFraction: 0.5, resetTime: '2026-11-29T11:23:16Z' }),
    { percentage: 0, resetTime: '2026-11-28T16:00:00Z' }
  );

  // Fallback to legacy model quotaInfo when no group matched or all group buckets are disabled
  assert.deepEqual(
    quota.resolveEffectiveModelQuota({ kind: 'none' }, { remainingFraction: 0.42, resetTime: '2026-11-29T11:23:16Z' }),
    { percentage: 42, resetTime: '2026-11-29T11:23:16Z' }
  );
  assert.deepEqual(
    quota.resolveEffectiveModelQuota(
      { kind: 'matched', group: { buckets: [{ bucketId: '3p-5h', window: '5h', remainingFraction: null, disabled: true }] } },
      { resetTime: '2026-11-29T11:23:16Z' }
    ),
    { percentage: 0, resetTime: '2026-11-29T11:23:16Z' }
  );

  // End-to-end fetchAccountQuota with live-shaped stale Claude/GPT quotaInfo alongside active grouped summary
  const res = await quota.fetchAccountQuota(
    { id: 'acc-live', email: 'pro@example.com', subscriptionTier: 'PRO' },
    { accessToken: 'ya29.valid', refreshToken: '1//rt', expiryTimestamp: Math.floor(Date.now() / 1000) + 7200 },
    {
      fetch: async (url) => {
        const s = String(url);
        if (s.includes('loadCodeAssist')) {
          return new Response(JSON.stringify({ cloudaicompanionProject: 'proj-1', paidTier: { id: 'g1-pro-tier' } }), { status: 200 });
        }
        if (s.includes('fetchAvailableModels')) {
          return new Response(JSON.stringify({
            models: {
              'claude-opus-5-5-high': { displayName: 'Claude Opus 5.5 (High)', quotaInfo: { resetTime: '2026-11-29T11:23:16Z' } },
              'claude-sonnet-5-5-medium': { displayName: 'Claude Sonnet 5.5 (Medium)', quotaInfo: { remainingFraction: 0.16, resetTime: '2026-11-30T17:47:59Z' } },
              'gpt-oss-120b-medium': { displayName: 'GPT-OSS 120B (Medium)', quotaInfo: { resetTime: '2026-11-29T11:23:16Z' } },
              'gemini-4-neon-high': { displayName: 'Gemini 4 Neon (High)', quotaInfo: { remainingFraction: 0.68273, resetTime: '2026-11-28T14:01:16Z' } }
            }
          }), { status: 200 });
        }
        return new Response(JSON.stringify({
          response: {
            groups: [
              {
                displayName: 'Gemini Models',
                buckets: [
                  { bucketId: 'gemini-weekly', window: 'weekly', remainingFraction: 0.91285145, resetTime: '2026-12-05T03:05:09Z' },
                  { bucketId: 'gemini-5h', window: '5h', remainingFraction: 0.68273, resetTime: '2026-11-28T14:01:16Z' }
                ]
              },
              {
                displayName: 'Claude and GPT models',
                buckets: [
                  { bucketId: '3p-weekly', window: 'weekly', remainingFraction: 0.6614834, resetTime: '2026-12-05T05:16:02Z' },
                  { bucketId: '3p-5h', window: '5h', remainingFraction: 1 }
                ]
              }
            ]
          }
        }), { status: 200 });
      }
    }
  );

  assert.equal(res.ok, true);
  const byName = new Map(res.quota.models.map((m) => [m.name, m]));
  assert.deepEqual(byName.get('claude-opus-5-5-high'), {
    name: 'claude-opus-5-5-high',
    displayName: 'Claude Opus 5.5 (High)',
    percentage: 66,
    resetTime: '2026-12-05T05:16:02Z'
  });
  assert.deepEqual(byName.get('claude-sonnet-5-5-medium'), {
    name: 'claude-sonnet-5-5-medium',
    displayName: 'Claude Sonnet 5.5 (Medium)',
    percentage: 66,
    resetTime: '2026-12-05T05:16:02Z'
  });
  assert.equal(byName.has('gpt-oss-120b-medium'), false);
  assert.deepEqual(byName.get('gemini-4-neon-high'), {
    name: 'gemini-4-neon-high',
    displayName: 'Gemini 4 Neon (High)',
    percentage: 68,
    resetTime: '2026-11-28T14:01:16Z'
  });
});

test('fetchAccountQuota maps g1-plus-tier to PLUS, omits unauthorized Claude/3P, and propagates summary 403 blocks', async () => {
  const futureExp = Math.floor(Date.now() / 1000) + 3600;
  const plusRes = await quota.fetchAccountQuota(
    { id: 'plus-1', email: 'plus@example.com' },
    { accessToken: 'ya29.plus', refreshToken: '1//plus', expiryTimestamp: futureExp },
    {
      fetch: async (url) => {
        if (String(url).includes('loadCodeAssist')) {
          return new Response(JSON.stringify({
            cloudaicompanionProject: { id: 'proj-plus' },
            paidTier: { id: 'g1-plus-tier' }
          }), { status: 200 });
        }
        if (String(url).includes('fetchAvailableModels')) {
          return new Response(JSON.stringify({
            models: {
              'gemini-4-neon-high': { displayName: 'Gemini 4 Neon', quotaInfo: { remainingFraction: 0.9, resetTime: '2026-12-03T12:00:00Z' } },
              'claude-opus-5-5-high': { displayName: 'Claude Opus 5.5', quotaInfo: { remainingFraction: 0.5, resetTime: '2026-12-03T12:00:00Z' } }
            }
          }), { status: 200 });
        }
        return new Response(JSON.stringify({
          response: {
            groups: [
              {
                displayName: 'Gemini Models',
                buckets: [{ bucketId: 'g-5h', window: '5h', remainingFraction: 0.9, resetTime: '2026-12-03T12:00:00Z' }]
              }
            ]
          }
        }), { status: 200 });
      }
    }
  );
  assert.equal(plusRes.ok, true);
  assert.equal(plusRes.subscriptionTier, 'PLUS');
  assert.equal(plusRes.quota.rawTier, 'g1-plus-tier');
  assert.deepEqual(plusRes.quota.models.map((m) => m.name), ['gemini-4-neon-high']);

  const blockedRes = await quota.fetchAccountQuota(
    { id: 'blk-1', email: 'blocked@example.com' },
    { accessToken: 'ya29.blk', refreshToken: '1//blk', expiryTimestamp: futureExp },
    {
      fetch: async (url) => {
        if (String(url).includes('loadCodeAssist')) {
          return new Response(JSON.stringify({ paidTier: { id: 'g1-pro-tier' } }), { status: 200 });
        }
        if (String(url).includes('fetchAvailableModels')) {
          return new Response(JSON.stringify({ models: {} }), { status: 200 });
        }
        return new Response(JSON.stringify({
          error: {
            code: 403,
            message: 'Account validation required',
            details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'VALIDATION_REQUIRED', metadata: { validation_url: 'https://accounts.google.com/v' } }]
          }
        }), { status: 403 });
      }
    }
  );
  assert.equal(blockedRes.classification.kind, 'validationRequired');
  assert.equal(blockedRes.quota.isForbidden, true);
});

test('quota removes direct v1internal warmup exports and ranks AGY CLI candidates with fallbackModels', () => {
  assert.equal('warmupModelDirectly' in quota, false);
  assert.equal('buildWarmupEnvelope' in quota, false);
  assert.equal('V1_INTERNAL_STREAM_ENDPOINTS' in quota, false);
  assert.equal('V1_INTERNAL_GENERATE_ENDPOINTS' in quota, false);

  // Verify exact rank ordering for lightweight AGY CLI quota activation
  assert.ok(quota.warmupCandidateRank('gemini-3.8-flash') < quota.warmupCandidateRank('gemini-4-hydrogen-low'));
  assert.ok(quota.warmupCandidateRank('gemini-4-hydrogen-low') < quota.warmupCandidateRank('gemini-4-neon-low'));
  assert.ok(quota.warmupCandidateRank('gemini-4-neon-low') < quota.warmupCandidateRank('gemini-4-carbon-high'));
  assert.ok(quota.warmupCandidateRank('gemini-4-carbon-high') < quota.warmupCandidateRank('gemini-3.5-flash-lite'));
  assert.ok(quota.warmupCandidateRank('gemini-4-carbon-high') < quota.warmupCandidateRank('gemini-3.8-flash-tiered'));
  assert.ok(quota.warmupCandidateRank('gemini-3.5-flash-lite') < quota.warmupCandidateRank('gemini-pro-orchestrator-neon'));
  assert.ok(quota.warmupCandidateRank('gemini-4-carbon-high') < quota.warmupCandidateRank('gemini-pro-orchestrator-neon'));
  assert.ok(quota.warmupCandidateRank('claude-sonnet-5-5-low') < quota.warmupCandidateRank('claude-opus-5-5-high'));

  const nowMs = Date.parse('2026-12-03T10:00:00Z');
  const candidates = quota.selectModelsForManualWarmup({
    subscriptionTier: 'PRO',
    groups: [
      {
        displayName: 'Gemini Models',
        buckets: [
          { bucketId: 'g-5h', window: '5h', remainingFraction: 1, resetTime: '' },
          { bucketId: 'g-wk', window: 'weekly', remainingFraction: 0.82, resetTime: '2026-12-09T10:00:00Z' }
        ]
      },
      {
        displayName: 'Claude and GPT models',
        buckets: [
          { bucketId: 'c-5h', window: '5h', remainingFraction: 1, resetTime: '' },
          { bucketId: 'c-wk', window: 'weekly', remainingFraction: 0.9, resetTime: '2026-12-09T10:00:00Z' }
        ]
      }
    ],
    models: [
      { name: 'gemini-3-flash', percentage: 99 },
      { name: 'gemini-pro-orchestrator-neon', percentage: 82 },
      { name: 'gemini-4-carbon-high', percentage: 82 },
      { name: 'gemini-4-neon-low', percentage: 82 },
      { name: 'gemini-4-hydrogen-low', percentage: 82 },
      { name: 'gemini-3.8-flash', percentage: 82 },
      { name: 'claude-opus-5-5-high', percentage: 90 },
      { name: 'claude-sonnet-5-5-low', percentage: 90 },
      { name: 'gpt-oss-120b', percentage: 100 }
    ]
  }, { nowMs });

  const geminiPick = candidates.find((c) => c.seriesKey === 'group:gemini models');
  assert.ok(geminiPick);
  assert.equal(geminiPick.model, 'gemini-3.8-flash');
  assert.deepEqual(geminiPick.fallbackModels, [
    'gemini-4-hydrogen-low',
    'gemini-4-neon-low',
    'gemini-4-carbon-high',
    'gemini-pro-orchestrator-neon'
  ]);

  const claudePick = candidates.find((c) => c.seriesKey === 'group:3p');
  assert.ok(claudePick);
  assert.equal(claudePick.model, 'claude-sonnet-5-5-low');
  assert.deepEqual(claudePick.fallbackModels, ['claude-opus-5-5-high']);
});

test('v5.0.6 403 classification enforces location guard, banned > validation priority, escaped appeal URLs, and email exclusion', () => {
  // Location unsupported must never be treated as ban, validation, or model ban
  const loc = quota.classify403Response(403, '{"error":{"message":"User location is not supported for gemini-3.8-flash"}}');
  assert.equal(loc.kind, 'locationUnsupported');

  // Banned > validation priority when both appear
  const banAndVal = quota.classify403Response(403, JSON.stringify({
    error: {
      message: 'TOS_VIOLATION: verify your account',
      details: [
        { reason: 'PERMISSION_DENIED' },
        { reason: 'TOS_VIOLATION', metadata: { appeal_url: 'https:\\/\\/support.google.com\\/appeal?a=1\\u0026b=2' } }
      ]
    }
  }));
  assert.equal(banAndVal.kind, 'banned');
  assert.equal(banAndVal.banInfo.code, 'TOS_VIOLATION');
  assert.equal(banAndVal.banInfo.appealUrl, 'https://support.google.com/appeal?a=1&b=2');

  // Validation recognizes "further action is required"
  const further = quota.classify403Response(403, '{"error":{"message":"Further action is required before using this service"}}');
  assert.equal(further.kind, 'validationRequired');

  // Email address containing "gemini-..." must not trigger modelForbidden
  const feedbackEmail = quota.classify403Response(403, '{"error":{"message":"Contact gemini-code-assist-user-feedback@google.com; not eligible for Antigravity"}}');
  assert.equal(feedbackEmail.kind, 'ineligible');

  // Lock reason classifier aligns with v5.0.6
  assert.equal(quota.classifyLockReason('banned: TOS_VIOLATION'), 'banned');
  assert.equal(quota.classifyLockReason('Forbidden (403): access denied'), 'hardForbidden');
  assert.equal(quota.classifyLockReason('VALIDATION_REQUIRED'), 'validation');
  assert.equal(quota.classifyLockReason('quota_protection'), 'quotaProtection');
  assert.equal(quota.classifyLockReason('manual'), 'manual');
});

test('v5.0.6 ban probe classifies responses strictly, resolves probe model dynamically from catalog, and respects cooldowns', async () => {
  // Pure response classification
  assert.equal(quota.classifyBanProbeResponse(200, '{"response":{"candidates":[{"content":{}}]}}').kind, 'notBanned');
  assert.equal(quota.classifyBanProbeResponse(200, '{}').kind, 'unknown');
  assert.equal(quota.classifyBanProbeResponse(200, '<html>Proxy Error</html>').kind, 'unknown');
  assert.equal(quota.classifyBanProbeResponse(403, '{"error":{"message":"VALIDATION_REQUIRED"}}').kind, 'unknown');
  assert.equal(quota.classifyBanProbeResponse(403, '{"error":{"message":"User location is not supported"}}').kind, 'unknown');
  assert.equal(quota.classifyBanProbeResponse(403, '{"error":{"message":"PERMISSION_DENIED"}}').kind, 'unknown');
  assert.equal(quota.classifyBanProbeResponse(403, '{"error":{"message":"Account suspended due to TOS_VIOLATION"}}').kind, 'banned');
  assert.equal(quota.classifyBanProbeResponse(429, '{}').kind, 'unknown');
  assert.equal(quota.classifyBanProbeResponse(500, '{}').kind, 'unknown');

  // Dynamic background probe model resolution (PR #4218): prefers active flash_lite, follows deprecated redirect, skips leaving soon & retired
  const catalog = new quota.BackgroundModelCatalog();
  assert.equal(quota.resolveBanProbeModel(catalog), quota.BAN_PROBE_MODEL);

  catalog.syncFromPayload('u@example.com', {
    models: {
      'gemini-3.8-flash-low': { displayName: 'Gemini 3.8 Flash Low (Leaving Soon)', leavingSoon: true },
      'gemini-3.8-flash-medium': { displayName: 'Gemini 3.8 Flash Medium', recommended: true },
      'gemini-3.9-flash-lite': { displayName: 'Gemini 3.9 Flash Lite', recommended: true },
      'gpt-oss-120b': { displayName: 'GPT-OSS 120B', recommended: true }
    },
    deprecatedModelIds: {
      'gemini-3.5-flash-lite': { newModelId: 'gemini-3.9-flash-lite' }
    },
    tieredModelIds: {
      flash_lite: ['gpt-oss-120b', 'gemini-3.5-flash-lite'],
      flash: ['gemini-3.8-flash-low', 'gemini-3.8-flash-medium']
    }
  });
  assert.equal(quota.resolveBanProbeModel(catalog), 'gemini-3.9-flash-lite');

  // Cooldown rules: 6h normal, 1h banned, forceProbe overrides
  const nowSec = 100_000;
  assert.equal(quota.shouldRunBanProbe({ banned: false, lastBanProbedAt: null }, { nowSec }), true);
  assert.equal(quota.shouldRunBanProbe({ banned: false, lastBanProbedAt: nowSec - 1000 }, { nowSec }), false);
  assert.equal(quota.shouldRunBanProbe({ banned: false, lastBanProbedAt: nowSec - 21_600 }, { nowSec }), true);
  assert.equal(quota.shouldRunBanProbe({ banned: true, lastBanProbedAt: nowSec - 1000 }, { nowSec }), false);
  assert.equal(quota.shouldRunBanProbe({ banned: true, lastBanProbedAt: nowSec - 3600 }, { nowSec }), true);
  assert.equal(quota.shouldRunBanProbe({ banned: true, lastBanProbedAt: nowSec - 10 }, { nowSec, forceProbe: true }), true);

  // probeAccountBan sends dynamically resolved model with Connection: close and falls back Daily -> Prod on Unknown
  const seenRequests = [];
  const outcome = await quota.probeAccountBan({
    accessToken: 'ya29.tok',
    projectId: 'proj-1',
    catalog,
    fetch: async (url, init) => {
      seenRequests.push({ url: String(url), headers: init.headers, body: JSON.parse(init.body) });
      if (String(url).includes('daily-cloudcode-pa')) {
        return new Response('rate limited', { status: 429 });
      }
      return new Response(JSON.stringify({ response: { candidates: [{ index: 0 }] } }), { status: 200 });
    }
  });
  assert.equal(outcome.kind, 'notBanned');
  assert.equal(outcome.model, 'gemini-3.9-flash-lite');
  assert.equal(seenRequests.length, 2);
  assert.equal(seenRequests[0].headers.connection, 'close');
  assert.equal(seenRequests[0].body.model, 'gemini-3.9-flash-lite');
});

test('fetchAccountQuota applies 3P isolation when models contain no Claude models and preserves non-forbidden state on locationUnsupported', async () => {
  const futureExp = Math.floor(Date.now() / 1000) + 3600;
  const isoRes = await quota.fetchAccountQuota(
    { id: 'acc-no-3p', email: 'no3p@example.com' },
    { accessToken: 'ya29.ok', refreshToken: '1//rt', expiryTimestamp: futureExp },
    {
      fetch: async (url) => {
        if (String(url).includes('loadCodeAssist')) {
          return new Response(JSON.stringify({ currentTier: { id: 'free-tier' } }), { status: 200 });
        }
        if (String(url).includes('fetchAvailableModels')) {
          return new Response(JSON.stringify({
            models: {
              'gemini-4-neon-low': { displayName: 'Gemini 4 Neon Low' }
            }
          }), { status: 200 });
        }
        return new Response(JSON.stringify({
          groups: [
            { displayName: 'Gemini Models', buckets: [{ bucketId: 'g-5h', window: '5h', remainingFraction: 0.9 }] },
            { displayName: 'Claude and GPT models', buckets: [{ bucketId: 'c-5h', window: '5h', remainingFraction: 1 }] }
          ]
        }), { status: 200 });
      }
    }
  );
  assert.equal(isoRes.ok, true);
  assert.deepEqual(isoRes.quota.groups.map((g) => g.displayName), ['Gemini Models']);

  const locRes = await quota.fetchAccountQuota(
    { id: 'acc-loc', email: 'loc@example.com', quota: { isForbidden: false, groups: [{ displayName: 'Gemini', buckets: [] }], models: [] } },
    { accessToken: 'ya29.ok', refreshToken: '1//rt', expiryTimestamp: futureExp },
    {
      fetch: async (url) => {
        if (String(url).includes('loadCodeAssist')) {
          return new Response(JSON.stringify({ paidTier: { id: 'g1-pro-tier' } }), { status: 200 });
        }
        return new Response(JSON.stringify({ error: { message: 'User location is not supported for the API use.' } }), { status: 403 });
      }
    }
  );
  assert.equal(locRes.classification.kind, 'locationUnsupported');
  assert.equal(locRes.quota.isForbidden, false);
});

test('fetchAccountQuota retries daily Cloud Code with X-Aicode-Account-Track: consumer for unified consumer Ultra accounts and falls back to aicode.googleapis.com', async () => {
  const futureExp = Math.floor(Date.now() / 1000) + 3600;

  // 1. Primary path: loadCodeAssist returns GOOGLE_TOS_NOT_SUPPORTED_BY_CLIENT without header ->
  //    retries daily Cloud Code with X-Aicode-Account-Track: consumer, yielding real daily Gemini + Claude quota
  /** @type {Array<{ url: string, track: string }>} */
  const trackCalls = [];
  const consumerRes = await quota.fetchAccountQuota(
    { id: 'acc-unified-consumer', email: 'ultra@example.com' },
    { accessToken: 'ya29.unified', refreshToken: '1//rt', expiryTimestamp: futureExp, oauthClientKey: 'antigravity_gcp' },
    {
      fetch: async (url, init) => {
        const u = String(url);
        const track = String(init?.headers?.['X-Aicode-Account-Track'] || '');
        trackCalls.push({ url: u, track });
        if (u.includes('loadCodeAssist')) {
          if (track === 'consumer') {
            return new Response(JSON.stringify({
              paidTier: { id: 'g1-ultra-lite-tier' },
              currentTier: { id: 'free-tier' },
              cloudaicompanionProject: 'aicode-consumers'
            }), { status: 200 });
          }
          return new Response(JSON.stringify({
            allowedTiers: [{ id: 'standard-tier', name: 'Antigravity', isDefault: true, usesGcpTos: true }],
            ineligibleTiers: [{ reasonCode: 'GOOGLE_TOS_NOT_SUPPORTED_BY_CLIENT', tierId: 'free-tier' }]
          }), { status: 200 });
        }
        if (u.includes('fetchAvailableModels')) {
          assert.equal(track, 'consumer');
          return new Response(JSON.stringify({
            models: {
              'gemini-4-neon-high': { displayName: 'Gemini 4 Neon (High)', quotaInfo: { remainingFraction: 1 } },
              'claude-opus-5-5': { displayName: 'Claude Opus 5.5', quotaInfo: { remainingFraction: 1 } }
            }
          }), { status: 200 });
        }
        if (u.includes('retrieveUserQuotaSummary')) {
          assert.equal(track, 'consumer');
          return new Response(JSON.stringify({
            groups: [
              {
                displayName: 'Gemini Models',
                buckets: [
                  { bucketId: 'gemini-weekly', window: 'weekly', remainingFraction: 0.61, resetTime: '2026-12-24T01:47:37Z' },
                  { bucketId: 'gemini-5h', window: '5h', remainingFraction: 0.91, resetTime: '2026-12-18T11:47:43Z' }
                ]
              },
              {
                displayName: 'Claude and GPT models',
                buckets: [
                  { bucketId: '3p-weekly', window: 'weekly', remainingFraction: 0.5, resetTime: '2026-12-24T15:01:35Z' },
                  { bucketId: '3p-5h', window: '5h', remainingFraction: 1 }
                ]
              }
            ]
          }), { status: 200 });
        }
        return new Response('unexpected', { status: 404 });
      }
    }
  );
  assert.equal(consumerRes.ok, true);
  assert.equal(consumerRes.subscriptionTier, 'ULTRA');
  assert.equal(consumerRes.quota.rawTier, 'g1-ultra-lite-tier');
  assert.equal(consumerRes.token.projectId, 'aicode-consumers');
  assert.equal(consumerRes.quota.groups[0].buckets[0].remainingFraction, 0.61);
  assert.equal(consumerRes.quota.groups[0].buckets[1].remainingFraction, 0.91);
  assert.equal(consumerRes.quota.groups[1].buckets[0].remainingFraction, 0.5);
  assert.equal(consumerRes.quota.models.find((m) => m.name === 'gemini-4-neon-high')?.percentage, 61);
  assert.equal(consumerRes.quota.models.find((m) => m.name === 'claude-opus-5-5')?.percentage, 50);
  assert.equal(trackCalls.some((c) => c.url.includes('aicode.googleapis.com')), false);

  // Ban probe also sends X-Aicode-Account-Track: consumer when projectId === aicode-consumers
  let banProbeTrack = '';
  const banRes = await quota.probeAccountBan({
    accessToken: 'ya29.unified',
    projectId: 'aicode-consumers',
    fetch: async (_url, init) => {
      banProbeTrack = String(init?.headers?.['X-Aicode-Account-Track'] || '');
      return new Response(JSON.stringify({ response: { candidates: [{ index: 0 }] } }), { status: 200 });
    }
  });
  assert.equal(banRes.kind, 'notBanned');
  assert.equal(banProbeTrack, 'consumer');

  // 2. Fallback path: when consumer track retry on Cloud Code still returns degraded/ineligible responses,
  //    falls back to aicode.googleapis.com fetchLicenses & fetchQuotaStatus
  /** @type {string[]} */
  const seenUrls = [];
  const res = await quota.fetchAccountQuota(
    { id: 'acc-unified-ultra', email: 'ultra@example.com' },
    { accessToken: 'ya29.unified', refreshToken: '1//rt', expiryTimestamp: futureExp, oauthClientKey: 'antigravity_gcp' },
    {
      fetch: async (url) => {
        const u = String(url);
        seenUrls.push(u);
        if (u.includes('loadCodeAssist')) {
          return new Response(JSON.stringify({
            allowedTiers: [{ id: 'standard-tier', name: 'Antigravity', isDefault: true, usesGcpTos: true }],
            ineligibleTiers: [{
              reasonCode: 'GOOGLE_TOS_NOT_SUPPORTED_BY_CLIENT',
              tierId: 'free-tier',
              tierName: 'Antigravity'
            }]
          }), { status: 200 });
        }
        if (u === quota.AICODE_FETCH_LICENSES_URL) {
          return new Response(JSON.stringify({
            licenses: [{ userTier: 'g1-ultra-lite-tier', tierDisplayName: 'Google AI Ultra' }]
          }), { status: 200 });
        }
        if (u.includes('fetchAvailableModels')) {
          return new Response(JSON.stringify({
            models: {
              'gemini-4-neon-high': { displayName: 'Gemini 4 Neon (High)', quotaInfo: { remainingFraction: 1 } },
              'claude-opus-5-5': { displayName: 'Claude Opus 5.5', quotaInfo: { remainingFraction: 1 } }
            }
          }), { status: 200 });
        }
        if (u.includes('retrieveUserQuotaSummary')) {
          return new Response(JSON.stringify({
            groups: [{
              displayName: 'All Models',
              buckets: [
                { bucketId: 'gemini-4-neon-high', remainingFraction: 1, displayName: 'Gemini 4 Neon (High)' },
                { bucketId: 'claude-opus-5-5', remainingFraction: 1, displayName: 'Claude Opus 5.5' }
              ]
            }]
          }), { status: 200 });
        }
        if (u === quota.AICODE_FETCH_QUOTA_STATUS_URL) {
          return new Response(JSON.stringify({
            quotaSummary: {
              groups: [
                {
                  displayName: 'Gemini Models',
                  buckets: [
                    { bucketId: 'gemini-weekly', refreshWindowLabel: 'weekly', remainingFraction: 1, resetTime: '2026-12-25T07:35:45Z' },
                    { bucketId: 'gemini-5h', refreshWindowLabel: '5h', remainingFraction: 1, resetTime: '2026-12-18T12:35:45Z' }
                  ]
                },
                {
                  displayName: 'Claude and GPT models',
                  buckets: [
                    { bucketId: '3p-weekly', refreshWindowLabel: 'weekly', remainingFraction: 0.5, resetTime: '2026-12-24T15:01:35Z' },
                    { bucketId: '3p-5h', refreshWindowLabel: '5h', remainingFraction: 1 }
                  ]
                }
              ]
            }
          }), { status: 200 });
        }
        return new Response('not found', { status: 404 });
      }
    }
  );

  assert.equal(res.ok, true);
  assert.equal(res.subscriptionTier, 'ULTRA');
  assert.equal(res.quota.subscriptionTier, 'ULTRA');
  assert.equal(res.quota.rawTier, 'g1-ultra-lite-tier');
  assert.deepEqual(res.quota.groups.map((g) => g.displayName), ['Gemini Models', 'Claude and GPT models']);
  assert.equal(res.quota.groups[1].buckets[0].window, 'weekly');
  assert.equal(res.quota.groups[1].buckets[0].remainingFraction, 0.5);
  const claudeModel = res.quota.models.find((m) => m.name === 'claude-opus-5-5');
  assert.equal(claudeModel?.percentage, 50);
  assert.equal(claudeModel?.resetTime, '2026-12-24T15:01:35Z');
  assert.ok(seenUrls.includes(quota.AICODE_FETCH_LICENSES_URL));
  assert.ok(seenUrls.includes(quota.AICODE_FETCH_QUOTA_STATUS_URL));

  // 3. Standard account with authoritative paidTier + windowed summary sends no X-Aicode-Account-Track or aicode calls
  /** @type {Array<{ url: string, track: string }>} */
  const standardCalls = [];
  const stdRes = await quota.fetchAccountQuota(
    { id: 'acc-std-pro', email: 'pro@example.com' },
    { accessToken: 'ya29.std', refreshToken: '1//rt', expiryTimestamp: futureExp, oauthClientKey: 'antigravity_enterprise' },
    {
      fetch: async (url, init) => {
        const u = String(url);
        standardCalls.push({ url: u, track: String(init?.headers?.['X-Aicode-Account-Track'] || '') });
        if (u.includes('loadCodeAssist')) {
          return new Response(JSON.stringify({ paidTier: { id: 'g1-pro-tier' } }), { status: 200 });
        }
        if (u.includes('fetchAvailableModels')) {
          return new Response(JSON.stringify({ models: { 'gemini-4-neon-high': { displayName: 'Gemini 4 Neon' } } }), { status: 200 });
        }
        return new Response(JSON.stringify({
          groups: [{ displayName: 'Gemini Models', buckets: [{ bucketId: 'gemini-5h', window: '5h', remainingFraction: 0.8 }] }]
        }), { status: 200 });
      }
    }
  );
  assert.equal(stdRes.subscriptionTier, 'PRO');
  assert.equal(standardCalls.some((c) => c.url.includes('aicode.googleapis.com') || c.track !== ''), false);
});

test('v5.0.8 consumer track header applies to antigravity_unified personal probes and excludes GCP enterprise (PR #4359)', async () => {
  assert.equal(quota.shouldUseConsumerAccountTrack({ oauthClientKey: 'antigravity_unified', isGcpTos: false }), true);
  assert.equal(quota.shouldUseConsumerAccountTrack({ oauthClientKey: 'antigravity_gcp', isGcpTos: true }), false);
  assert.equal(quota.shouldUseConsumerAccountTrack({ projectId: 'aicode-consumers', oauthClientKey: 'antigravity_gcp' }), true);

  const seenHeaders = [];
  const unifiedProbe = await quota.probeAccountBan({
    accessToken: 'ya29.unified',
    projectId: '',
    oauthClientKey: 'antigravity_unified',
    isGcpTos: false,
    fetch: async (_url, init) => {
      seenHeaders.push(init?.headers?.[quota.AICODE_ACCOUNT_TRACK_HEADER] || '');
      return new Response(JSON.stringify({ response: { candidates: [{ content: { parts: [{ text: 'ok' }] } }] } }), { status: 200 });
    }
  });
  assert.equal(unifiedProbe.kind, 'notBanned');
  assert.equal(seenHeaders[0], quota.AICODE_CONSUMER_TRACK);

  const gcpProbe = await quota.probeAccountBan({
    accessToken: 'ya29.gcp',
    projectId: 'my-enterprise-proj',
    oauthClientKey: 'antigravity_gcp',
    isGcpTos: true,
    fetch: async (_url, init) => {
      seenHeaders.push(init?.headers?.[quota.AICODE_ACCOUNT_TRACK_HEADER] || '');
      return new Response(JSON.stringify({ response: { candidates: [{ content: { parts: [{ text: 'ok' }] } }] } }), { status: 200 });
    }
  });
  assert.equal(gcpProbe.kind, 'notBanned');
  assert.equal(seenHeaders[1], '', 'GCP enterprise probe must not inject consumer track header');
});
