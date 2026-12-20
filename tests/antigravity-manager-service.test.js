'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createAntigravityManagerStore } = require('../src/electron/antigravityManager/store');
const { createAntigravityManagerService } = require('../src/electron/antigravityManager');
const oauth = require('../src/electron/antigravityManager/oauth');

test('store fails closed without overwriting unreadable or symlinked tokens.enc and keeps disabledAt null', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-store-safe-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const baseDir = path.join(dir, 'mgr');
  fs.mkdirSync(baseDir, { recursive: true });
  const tokensPath = path.join(baseDir, 'tokens.enc');
  const originalCiphertext = JSON.stringify({
    version: 1,
    mode: 'safeStorage',
    data: Buffer.from('encrypted-blob-bytes').toString('base64')
  });
  fs.writeFileSync(tokensPath, originalCiphertext, 'utf8');

  // Decrypt fails on startup -> store must refuse to overwrite tokens.enc
  const store = createAntigravityManagerStore({
    baseDir,
    safeStorage: {
      isEncryptionAvailable: () => true,
      encryptString: (s) => Buffer.from(s, 'utf8'),
      decryptString: () => { throw new Error('keyring locked'); }
    },
    logger: { warn: () => {}, error: () => {} }
  });
  assert.throws(
    () => store.upsertAccount({ email: 'new@example.com' }, { refreshToken: '1//new-rt', accessToken: 'ya29.new' }),
    /Refusing to overwrite unreadable tokens store/
  );
  assert.equal(fs.readFileSync(tokensPath, 'utf8'), originalCiphertext);
  assert.equal(store.listAccounts().length, 0);

  // Healthy store: disabledAt must stay null (not 0), and blank name must not overwrite saved name
  const healthyStore = createAntigravityManagerStore({ baseDir: path.join(dir, 'healthy') });
  const acc = healthyStore.upsertAccount({ email: 'alice@example.com', name: 'Alice' }, { refreshToken: '1//a' });
  assert.equal(acc.disabledAt, null);
  const updated = healthyStore.upsertAccount({ email: 'alice@example.com', name: '' });
  assert.equal(updated.name, 'Alice');

  // Symlinked tokens.enc must fail closed without touching symlink target
  const linkBase = path.join(dir, 'symlink-mgr');
  fs.mkdirSync(linkBase, { recursive: true });
  const targetFile = path.join(dir, 'target-secret.txt');
  fs.writeFileSync(targetFile, 'do-not-overwrite', 'utf8');
  const tokensLinkPath = path.join(linkBase, 'tokens.enc');
  try {
    fs.symlinkSync(targetFile, tokensLinkPath, 'file');
  } catch (err) {
    if (process.platform === 'win32' && (err.code === 'EPERM' || err.code === 'ENOSYS')) {
      const targetDir = path.join(dir, 'target-secret-dir');
      fs.mkdirSync(targetDir, { recursive: true });
      fs.writeFileSync(path.join(targetDir, 'nested.txt'), 'do-not-overwrite', 'utf8');
      fs.symlinkSync(targetDir, tokensLinkPath, 'junction');
    } else {
      throw err;
    }
  }
  const symlinkStore = createAntigravityManagerStore({
    baseDir: linkBase,
    logger: { warn: () => {}, error: () => {} }
  });
  assert.throws(
    () => symlinkStore.saveAccountToken('id-1', { refreshToken: '1//x' }),
    /Refusing to overwrite unreadable tokens store/
  );
  assert.equal(fs.readFileSync(targetFile, 'utf8'), 'do-not-overwrite');
});

test('oauth ensureFreshToken adopts working fallback oauthClientKey and runOAuthLogin enforces GET/state/timeout', async () => {
  const env = {
    ANTIGRAVITY_OAUTH_CLIENT_ID: 'std-id',
    ANTIGRAVITY_OAUTH_CLIENT_SECRET: 'std-secret',
    ANTIGRAVITY_GCP_OAUTH_CLIENT_ID: 'gcp-id',
    ANTIGRAVITY_GCP_OAUTH_CLIENT_SECRET: 'gcp-secret'
  };
  let attempt = 0;
  const renewed = await oauth.ensureFreshToken(
    {
      accessToken: 'ya29.expired',
      refreshToken: '1//rt',
      expiryTimestamp: 1,
      oauthClientKey: oauth.BUILTIN_GCP_CLIENT_KEY
    },
    {
      env,
      nowSec: () => 10_000,
      fetch: async () => {
        attempt += 1;
        if (attempt === 1) {
          return new Response(JSON.stringify({ error: 'unauthorized_client' }), { status: 401 });
        }
        return new Response(JSON.stringify({ access_token: 'ya29.ok', expires_in: 3600 }), { status: 200 });
      }
    }
  );
  assert.equal(renewed.accessToken, 'ya29.ok');
  assert.equal(renewed.oauthClientKey, oauth.BUILTIN_ENTERPRISE_CLIENT_KEY);

  // runOAuthLogin times out cleanly and closes loopback server
  await assert.rejects(
    () => oauth.runOAuthLogin({
      env,
      timeoutMs: 30,
      openExternal: () => {}
    }),
    /OAuth login timed out/
  );

  // runOAuthLogin rejects POST (405), bad state (400), accepts valid state + code with Cache-Control: no-store
  let capturedAuthUrl = '';
  let callbackResult;
  const loginPromise = oauth.runOAuthLogin({
    env,
    timeoutMs: 5000,
    onAuthUrl: (url) => { capturedAuthUrl = url; },
    openExternal: async (urlStr) => {
      const parsed = new URL(urlStr);
      const redirectUri = parsed.searchParams.get('redirect_uri');
      const state = parsed.searchParams.get('state');
      const postRes = await fetch(redirectUri, { method: 'POST' });
      assert.equal(postRes.status, 405);
      const badStateRes = await fetch(`${redirectUri}?state=wrong&code=abc`);
      assert.equal(badStateRes.status, 400);
      const okRes = await fetch(`${redirectUri}?state=${encodeURIComponent(state)}&code=good-code`);
      assert.equal(okRes.status, 200);
      assert.equal(okRes.headers.get('cache-control'), 'no-store');
    },
    fetch: async (url) => {
      if (String(url).includes('/token')) {
        return new Response(JSON.stringify({
          access_token: 'ya29.login',
          refresh_token: '1//login-rt',
          expires_in: 3600
        }), { status: 200 });
      }
      return new Response(JSON.stringify({ email: 'oauth@example.com', name: 'OAuth User' }), { status: 200 });
    }
  });
  callbackResult = await loginPromise;
  assert.ok(capturedAuthUrl.includes('code_challenge_method=S256'));
  assert.equal(callbackResult.identity.email, 'oauth@example.com');
  assert.equal(callbackResult.token.refreshToken, '1//login-rt');
});

test('service hub sync uses separate hubFetch with redirect:error, publishes banCode, and refreshes notify state cleanly', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-svc-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const providerCalls = [];
  const hubCalls = [];
  const stateUpdates = [];

  const service = createAntigravityManagerService({
    baseDir: path.join(dir, 'mgr'),
    fetch: async (url) => {
      providerCalls.push(String(url));
      if (String(url).includes('loadCodeAssist')) {
        return new Response(JSON.stringify({ currentTier: { id: 'pro-tier' } }), { status: 200 });
      }
      if (String(url).includes('fetchAvailableModels')) {
        return new Response(JSON.stringify({
          error: { message: 'Account suspended due to TOS_VIOLATION' }
        }), { status: 403 });
      }
      return new Response(JSON.stringify({ groups: [] }), { status: 200 });
    },
    hubFetch: async (url, init) => {
      hubCalls.push({ url: String(url), init });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    },
    getDeviceIdentity: () => ({ deviceId: 'dev-1', hostname: 'box' }),
    getHubSyncTarget: () => ({ mode: 'client', hubUrl: 'http://127.0.0.1:17321', secret: 'sec' }),
    onStateChanged: (nextState) => {
      stateUpdates.push({
        isRefreshing: nextState.isRefreshing,
        lastRefreshAt: nextState.lastRefreshAt
      });
    }
  });
  t.after(() => service.stop());

  // Seed one account via store-compatible import
  const seedDir = path.join(dir, 'seed');
  fs.mkdirSync(path.join(seedDir, 'accounts'), { recursive: true });
  fs.writeFileSync(path.join(seedDir, 'accounts', 'a1.json'), JSON.stringify({
    email: 'user@example.com',
    token: {
      access_token: 'ya29.valid',
      refresh_token: '1//valid-rt',
      expiry_timestamp: Math.floor(Date.now() / 1000) + 7200
    }
  }));
  service.importDataDir(seedDir);
  stateUpdates.length = 0;

  // Refresh triggers 403 ban classification and notifies isRefreshing: true -> false with updated lastRefreshAt
  const refreshRes = await service.refreshAccounts();
  assert.equal(refreshRes.ok, true);
  assert.equal(stateUpdates[0].isRefreshing, true);
  assert.equal(stateUpdates.at(-1).isRefreshing, false);
  assert.ok(stateUpdates.at(-1).lastRefreshAt > 0);
  assert.ok(providerCalls.some((u) => u.includes('fetchAvailableModels')));

  // Hub snapshot push uses hubFetch (NOT provider fetch), enforces redirect: 'error', and includes banCode without tokens
  const pushRes = await service.pushSnapshotToHubNow();
  assert.equal(pushRes.ok, true);
  assert.equal(hubCalls.length, 1);
  assert.equal(hubCalls[0].init.redirect, 'error');
  const body = JSON.parse(hubCalls[0].init.body);
  assert.equal(body.accounts[0].banned, true);
  assert.equal(body.accounts[0].banCode, 'TOS_VIOLATION');
  assert.equal(hubCalls[0].init.body.includes('1//valid-rt'), false);

  // detectActiveClients returns a boolean defaultDataDirExists
  const active = service.detectActiveClients();
  assert.equal(typeof active.defaultDataDirExists, 'boolean');

  // setAccountDisabled sets and clears disabledAt cleanly
  const accountId = service.getState().accounts[0].id;
  const disRes = service.setAccountDisabled(accountId, true);
  assert.equal(disRes.ok, true);
  assert.equal(disRes.account.disabled, true);
  assert.ok(Number.isFinite(disRes.account.disabledAt) && disRes.account.disabledAt > 0);
  const enRes = service.setAccountDisabled(accountId, false);
  assert.equal(enRes.ok, true);
  assert.equal(enRes.account.disabled, false);
  assert.equal(enRes.account.disabledAt, null);
});

test('service switchAccountTo enforces single-flight lock against concurrent switches', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-svc-lock-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  /** @type {() => void} */
  let releaseFetch = () => {};
  const fetchGate = new Promise((resolve) => { releaseFetch = resolve; });

  const service = createAntigravityManagerService({
    baseDir: path.join(dir, 'mgr'),
    fetch: async () => {
      await fetchGate;
      return new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 });
    }
  });
  t.after(() => service.stop());

  // Import an expired token so switchAccountTo awaits OAuth refresh in-flight
  const seedDir = path.join(dir, 'seed');
  fs.mkdirSync(path.join(seedDir, 'accounts'), { recursive: true });
  fs.writeFileSync(path.join(seedDir, 'accounts', 'a1.json'), JSON.stringify({
    email: 'lock@example.com',
    token: { access_token: 'ya29.old', refresh_token: '1//old-rt', expiry_timestamp: 1 }
  }));
  service.importDataDir(seedDir);
  const id = service.getState().accounts[0].id;

  const first = service.switchAccountTo(id, 'classic');
  assert.equal(service.getState().isSwitching, true);
  assert.equal(service.getState().switchingAccountId, id);
  const second = await service.switchAccountTo(id, 'classic');
  assert.equal(second.ok, false);
  assert.match(second.error, /already in progress/i);

  releaseFetch();
  const firstRes = await first;
  assert.equal(firstRes.ok, false);
  assert.equal(service.getState().isSwitching, false);
  assert.equal(service.getState().switchingAccountId, null);
});

test('service throttles intermediate batch refresh state pushes instead of emitting per-account full snapshots', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-svc-throttle-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  let statePushCount = 0;
  let progressPushCount = 0;

  const service = createAntigravityManagerService({
    baseDir: path.join(dir, 'mgr'),
    fetch: async (url) => {
      if (String(url).includes('loadCodeAssist')) {
        return new Response(JSON.stringify({ currentTier: { id: 'pro-tier' } }), { status: 200 });
      }
      if (String(url).includes('fetchAvailableModels')) {
        return new Response(JSON.stringify({ models: {} }), { status: 200 });
      }
      return new Response(JSON.stringify({ groups: [] }), { status: 200 });
    },
    onStateChanged: () => { statePushCount += 1; },
    onRefreshProgress: () => { progressPushCount += 1; }
  });
  t.after(() => service.stop());

  const seedDir = path.join(dir, 'seed');
  fs.mkdirSync(path.join(seedDir, 'accounts'), { recursive: true });
  const nowSec = Math.floor(Date.now() / 1000) + 7200;
  for (let i = 0; i < 8; i += 1) {
    fs.writeFileSync(path.join(seedDir, 'accounts', `a${i}.json`), JSON.stringify({
      email: `u${i}@example.com`,
      token: { access_token: `ya29.${i}`, refresh_token: `1//rt-${i}`, expiry_timestamp: nowSec }
    }));
  }
  service.importDataDir(seedDir);
  service.updateConfig({ refreshSlideDelaySecs: 0, refreshConcurrency: 4 });
  statePushCount = 0;
  progressPushCount = 0;

  const res = await service.refreshAccounts();
  assert.equal(res.ok, true);
  assert.equal(progressPushCount, 8, 'lightweight progress banner still updates per account');
  assert.ok(statePushCount <= 4, `expected throttled full state pushes (<= 4), got ${statePushCount}`);
});

test('service warmupAccount uses official AGY CLI without direct generateContent HTTP calls and handles fallback, missing CLI, batch keyring restore, and mutual exclusion', async (t) => {
  const { createAntigravityManagerService } = require('../src/electron/antigravityManager');
  const { mergeQuotaPreservingNewerBuckets } = require('../src/electron/antigravityManager/store');

  const now = Date.parse('2026-12-03T10:00:00Z');
  const merged = mergeQuotaPreservingNewerBuckets(
    {
      lastUpdatedAt: now - 5_000,
      groups: [{
        displayName: 'Gemini',
        buckets: [{ bucketId: 'g-5h', window: '5h', remainingFraction: 0.99, resetTime: '2026-12-03T15:00:00Z', observedAt: now - 5_000 }]
      }]
    },
    {
      lastUpdatedAt: now - 20_000,
      groups: [{
        displayName: 'Gemini',
        buckets: [{ bucketId: 'g-5h', window: '5h', remainingFraction: 1, resetTime: '2026-12-03T09:00:00Z', observedAt: now - 20_000 }]
      }]
    },
    now
  );
  assert.equal(merged.groups[0].buckets[0].remainingFraction, 0.99);
  assert.equal(merged.groups[0].buckets[0].resetTime, '2026-12-03T15:00:00Z');

  // 1. Missing official AGY CLI fails cleanly without calling direct generateContent endpoints
  const missingDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-svc-missing-cli-'));
  t.after(() => fs.rmSync(missingDir, { recursive: true, force: true }));
  let httpCallsWhenMissing = 0;
  const missingCliSvc = createAntigravityManagerService({
    baseDir: missingDir,
    fetch: async () => {
      httpCallsWhenMissing += 1;
      return new Response('{}', { status: 200 });
    },
    warmupDeps: {
      resolveAgyCliExecutable: async () => null
    }
  });
  t.after(() => missingCliSvc.stop());
  const missingSeed = path.join(missingDir, 'seed');
  fs.mkdirSync(path.join(missingSeed, 'accounts'), { recursive: true });
  const futureExp = Math.floor(Date.now() / 1000) + 7200;
  fs.writeFileSync(path.join(missingSeed, 'accounts', 'a.json'), JSON.stringify({
    email: 'missing@example.com',
    token: { access_token: 'ya29.m', refresh_token: '1//m', expiry_timestamp: futureExp }
  }));
  missingCliSvc.importDataDir(missingSeed);
  const missingAccId = missingCliSvc.getState().accounts[0].id;
  const missingSingle = await missingCliSvc.warmupAccount(missingAccId);
  assert.equal(missingSingle.ok, false);
  assert.equal(missingSingle.reason, 'agy_cli_not_found');
  assert.equal(httpCallsWhenMissing, 0);
  const missingBatch = await missingCliSvc.warmupAccounts([missingAccId]);
  assert.equal(missingBatch.ok, false);
  assert.equal(missingBatch.reason, 'agy_cli_not_found');
  assert.equal(httpCallsWhenMissing, 0);

  // 2. Single-account warmup invokes official AGY CLI, falls back on retired model, and blocks concurrent switch
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-svc-warmup-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  let cliHits = 0;
  let directHttpGenerateHits = 0;
  /** @type {Array<{ args: string[], stagedHome: string, switchedWhileWarming?: boolean }>} */
  const cliInvocations = [];
  /** @type {any[]} */
  const warmupProgress = [];
  /** @type {ReturnType<typeof createAntigravityManagerService>} */
  let service;

  service = createAntigravityManagerService({
    baseDir: dir,
    fetch: async (url) => {
      const s = String(url);
      if (s.includes('streamGenerateContent') || s.includes('generateContent')) {
        directHttpGenerateHits += 1;
        return new Response('should never call direct v1internal', { status: 500 });
      }
      if (s.includes('loadCodeAssist')) {
        return new Response(JSON.stringify({ cloudaicompanionProject: 'proj-warm', paidTier: { id: 'g1-pro-tier' } }), { status: 200 });
      }
      if (s.includes('fetchAvailableModels')) {
        return new Response(JSON.stringify({
          models: {
            'gemini-3.8-flash': { displayName: 'Gemini 3.8 Flash', quotaInfo: { remainingFraction: cliHits > 0 ? 0.99 : 1 } },
            'gemini-4-hydrogen-low': { displayName: 'Gemini 4 Hydrogen (Low)', quotaInfo: { remainingFraction: cliHits > 0 ? 0.99 : 1 } }
          }
        }), { status: 200 });
      }
      if (s.includes('retrieveUserQuotaSummary')) {
        return new Response(JSON.stringify({
          response: {
            groups: [{
              displayName: 'Gemini Models',
              buckets: [{
                bucketId: 'g-5h',
                window: '5h',
                remainingFraction: cliHits > 0 ? 0.99 : 1,
                resetTime: cliHits > 0 ? new Date(Date.now() + 4 * 3600 * 1000).toISOString() : ''
              }]
            }]
          }
        }), { status: 200 });
      }
      return new Response('{}', { status: 200 });
    },
    warmupDeps: {
      platform: 'linux',
      tmpDir: path.join(dir, 'tmp'),
      resolveAgyCliExecutable: async () => '/usr/local/bin/agy',
      runAgyPrint: async ({ args, env }) => {
        const modelIdx = args.indexOf('--model');
        const model = modelIdx >= 0 ? args[modelIdx + 1] : '';
        // Confirm mutual exclusion while warmup is active
        const concurrentSwitch = await service.switchAccountTo(accId, 'agy');
        cliInvocations.push({
          args,
          stagedHome: env.HOME,
          switchedWhileWarming: concurrentSwitch.ok === false && /kick is already in progress/i.test(concurrentSwitch.error)
        });
        assert.equal(fs.existsSync(path.join(env.HOME, '.gemini', 'antigravity-cli', 'antigravity-oauth-token')), true);
        if (model === 'gemini-3.8-flash') {
          return {
            exitCode: 1,
            stdout: JSON.stringify({ status: 'ERROR', error: 'Model gemini-3.8-flash is retired, please switch to another model' }),
            stderr: ''
          };
        }
        cliHits += 1;
        return {
          exitCode: 0,
          stdout: JSON.stringify({ conversation_id: 'conv-1', status: 'SUCCESS', response: 'OK', usage: { total_tokens: 12 } }),
          stderr: ''
        };
      }
    },
    onWarmupProgress: (p) => warmupProgress.push(p)
  });
  t.after(() => service.stop());

  fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
  const seedDir = path.join(dir, 'seed');
  fs.mkdirSync(path.join(seedDir, 'accounts'), { recursive: true });
  fs.writeFileSync(path.join(seedDir, 'accounts', 'warm.json'), JSON.stringify({
    email: 'warm@example.com',
    token: { access_token: 'ya29.warm', refresh_token: '1//warm', expiry_timestamp: futureExp }
  }));
  service.importDataDir(seedDir);
  const accId = service.getState().accounts[0].id;

  const first = await service.warmupAccount(accId);
  assert.equal(first.ok, true);
  assert.equal(first.via, 'agy-cli');
  assert.equal(first.attempted, 2);
  assert.equal(first.succeeded, 1);
  assert.equal(first.failed, 1);
  assert.equal(cliHits, 1);
  assert.equal(directHttpGenerateHits, 0);
  assert.equal(cliInvocations.length, 2);
  assert.equal(cliInvocations[0].switchedWhileWarming, true);
  assert.ok(first.account.forbiddenModels.includes('gemini-3.8-flash'));
  assert.equal(first.account.quota.groups[0].buckets[0].remainingFraction, 0.99);
  assert.equal(fs.existsSync(cliInvocations[0].stagedHome), false, 'staged temp profile directory must be cleaned up');

  // Subsequent warmup skips since all buckets now have future resetTime and <100%
  const second = await service.warmupAccounts([accId]);
  assert.equal(second.ok, true);
  assert.equal(second.skipped, 1);
  assert.equal(second.triggered, 0);
  assert.equal(cliHits, 1);
  assert.equal(warmupProgress.length, 1);

  // 3. Batch warmup on macOS/Windows snapshots original keyring, runs active-keyring account first, and restores original bytes
  const batchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-svc-batch-kr-'));
  t.after(() => fs.rmSync(batchDir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(batchDir, 'tmp'), { recursive: true });

  const originalRaw = `go-keyring-base64:${Buffer.from(JSON.stringify({
    token: { access_token: 'ya29.orig', refresh_token: '1//acc-b' },
    id_token_email: 'b@example.com'
  }), 'utf8').toString('base64')}`;
  let currentRawKeyring = originalRaw;
  const keyringLog = [];
  const warmedOrder = [];

  const batchSvc = createAntigravityManagerService({
    baseDir: batchDir,
    fetch: async (url) => {
      const s = String(url);
      if (s.includes('loadCodeAssist')) return new Response(JSON.stringify({ paidTier: { id: 'g1-pro-tier' } }), { status: 200 });
      if (s.includes('fetchAvailableModels')) {
        return new Response(JSON.stringify({
          models: { 'gemini-4-hydrogen-low': { displayName: 'Gemini 4 Hydrogen (Low)', quotaInfo: { remainingFraction: 1 } } }
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        response: {
          groups: [{
            displayName: 'Gemini Models',
            buckets: [{ bucketId: 'g-5h', window: '5h', remainingFraction: 1, resetTime: '' }]
          }]
        }
      }), { status: 200 });
    },
    warmupDeps: {
      platform: 'darwin',
      tmpDir: path.join(batchDir, 'tmp'),
      resolveAgyCliExecutable: async () => '/usr/local/bin/agy',
      keyring: {
        parseKeyringPayload: require('../src/electron/antigravityManager/keyring').parseKeyringPayload,
        readRawSystemKeyringAsync: async () => currentRawKeyring,
        writeToSystemKeyringAsync: async (tok) => {
          keyringLog.push(`write:${tok.email}`);
          currentRawKeyring = `staged:${tok.email}`;
        },
        writeRawSystemKeyringAsync: async (raw) => {
          keyringLog.push('restore-raw');
          currentRawKeyring = raw;
        }
      },
      runAgyPrint: async ({ env }) => {
        const cred = JSON.parse(fs.readFileSync(path.join(env.HOME, '.gemini', 'antigravity-cli', 'antigravity-oauth-token'), 'utf8'));
        warmedOrder.push(cred.id_token_email);
        return { exitCode: 0, stdout: JSON.stringify({ status: 'SUCCESS', conversation_id: 'c1' }), stderr: '' };
      }
    }
  });
  t.after(() => batchSvc.stop());
  batchSvc.updateConfig({ refreshSlideDelaySecs: 0 });

  const batchSeed = path.join(batchDir, 'seed');
  fs.mkdirSync(path.join(batchSeed, 'accounts'), { recursive: true });
  fs.writeFileSync(path.join(batchSeed, 'accounts', 'a.json'), JSON.stringify({
    email: 'a@example.com',
    token: { access_token: 'ya29.a', refresh_token: '1//acc-a', expiry_timestamp: futureExp }
  }));
  fs.writeFileSync(path.join(batchSeed, 'accounts', 'b.json'), JSON.stringify({
    email: 'b@example.com',
    token: { access_token: 'ya29.b', refresh_token: '1//acc-b', expiry_timestamp: futureExp }
  }));
  batchSvc.importDataDir(batchSeed);

  const batchRes = await batchSvc.warmupAccounts();
  assert.equal(batchRes.ok, true);
  assert.equal(batchRes.triggered, 2);
  assert.deepEqual(warmedOrder, ['b@example.com', 'a@example.com'], 'already-active keyring account must run first');
  assert.deepEqual(keyringLog, ['write:a@example.com', 'restore-raw']);
  assert.equal(currentRawKeyring, originalRaw, 'original OS keyring bytes must be restored after batch');

  // 4. cancelWarmup aborts single-account warmupAccount in flight
  const cancelDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-svc-cancel-'));
  t.after(() => fs.rmSync(cancelDir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(cancelDir, 'tmp'), { recursive: true });
  let releaseCli;
  let startedResolve;
  const cliStarted = new Promise((r) => { startedResolve = r; });

  const cancelSvc = createAntigravityManagerService({
    baseDir: cancelDir,
    fetch: async (url) => {
      const s = String(url);
      if (s.includes('loadCodeAssist')) return new Response(JSON.stringify({ paidTier: { id: 'g1-pro-tier' } }), { status: 200 });
      if (s.includes('fetchAvailableModels')) {
        return new Response(JSON.stringify({
          models: { 'gemini-4-hydrogen-low': { displayName: 'Gemini 4 Hydrogen (Low)', quotaInfo: { remainingFraction: 1 } } }
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        response: {
          groups: [{
            displayName: 'Gemini Models',
            buckets: [{ bucketId: 'g-5h', window: '5h', remainingFraction: 1, resetTime: '' }]
          }]
        }
      }), { status: 200 });
    },
    warmupDeps: {
      platform: 'linux',
      tmpDir: path.join(cancelDir, 'tmp'),
      resolveAgyCliExecutable: async () => '/usr/local/bin/agy',
      runAgyPrint: ({ signal }) => new Promise((resolve, reject) => {
        startedResolve();
        releaseCli = resolve;
        signal.addEventListener('abort', () => {
          const err = new Error('Aborted');
          err.name = 'AbortError';
          reject(err);
        }, { once: true });
      })
    }
  });
  t.after(() => cancelSvc.stop());
  const cancelSeed = path.join(cancelDir, 'seed');
  fs.mkdirSync(path.join(cancelSeed, 'accounts'), { recursive: true });
  fs.writeFileSync(path.join(cancelSeed, 'accounts', 'c.json'), JSON.stringify({
    email: 'cancel@example.com',
    token: { access_token: 'ya29.c', refresh_token: '1//c', expiry_timestamp: futureExp }
  }));
  cancelSvc.importDataDir(cancelSeed);
  const cancelId = cancelSvc.getState().accounts[0].id;

  const cancelPromise = cancelSvc.warmupAccount(cancelId);
  await cliStarted;
  assert.equal(cancelSvc.getState().isWarming, true);
  assert.equal(cancelSvc.cancelWarmup(), true);
  const cancelRes = await cancelPromise;
  assert.equal(cancelRes.ok, false);
  assert.equal(cancelRes.aborted, true);
  assert.equal(cancelSvc.getState().isWarming, false);
  void releaseCli;
});

test('store and service reorderAccounts persist custom pool order safely and notify listeners', (t) => {
  const { createAntigravityManagerService } = require('../src/electron/antigravityManager');
  const { createAntigravityManagerStore } = require('../src/electron/antigravityManager/store');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-svc-reorder-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  /** @type {any[]} */
  const pushedStates = [];
  const service = createAntigravityManagerService({
    baseDir: dir,
    onStateChanged: (st) => pushedStates.push(st)
  });
  t.after(() => service.stop());

  const seedDir = path.join(dir, 'seed');
  fs.mkdirSync(path.join(seedDir, 'accounts'), { recursive: true });
  const futureExp = Math.floor(Date.now() / 1000) + 7200;
  for (const name of ['alpha', 'bravo', 'charlie', 'delta']) {
    fs.writeFileSync(path.join(seedDir, 'accounts', `${name}.json`), JSON.stringify({
      email: `${name}@example.com`,
      token: { access_token: `ya29.${name}`, refresh_token: `1//${name}`, expiry_timestamp: futureExp }
    }));
  }
  service.importDataDir(seedDir);
  const initialIds = service.getState().accounts.map((a) => a.id);
  assert.equal(initialIds.length, 4);

  pushedStates.length = 0;
  // Partial orderedIds with unknown/duplicate entries preserves unmentioned tail accounts without dropping any
  const requestedOrder = [initialIds[2], initialIds[0], 'missing-id', initialIds[2], initialIds[3]];
  const res = service.reorderAccounts(requestedOrder);
  assert.equal(res.ok, true);
  assert.deepEqual(
    res.accounts.map((a) => a.id),
    [initialIds[2], initialIds[0], initialIds[3], initialIds[1]]
  );
  assert.equal(pushedStates.length, 1);
  assert.deepEqual(
    pushedStates[0].accounts.map((a) => a.id),
    [initialIds[2], initialIds[0], initialIds[3], initialIds[1]]
  );

  // Reloading store from disk preserves the reordered pool sequence
  const reloadedStore = createAntigravityManagerStore({ baseDir: dir });
  assert.deepEqual(
    reloadedStore.listAccounts().map((a) => a.id),
    [initialIds[2], initialIds[0], initialIds[3], initialIds[1]]
  );
});

test('service warmup lock blocks overlapping warmups/switches and auto-switch during async CLI resolution', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-svc-warm-lock-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });

  const futureExp = Math.floor(Date.now() / 1000) + 7200;
  let resolveCliPath;
  let markCliLookupStarted;
  const lookupPromise = new Promise((r) => { markCliLookupStarted = r; });

  let keyringReads = 0;
  const service = createAntigravityManagerService({
    baseDir: dir,
    fetch: async (url) => {
      const s = String(url);
      if (s.includes('loadCodeAssist')) return new Response(JSON.stringify({ paidTier: { id: 'g1-pro-tier' } }), { status: 200 });
      if (s.includes('fetchAvailableModels')) {
        return new Response(JSON.stringify({
          models: { 'gemini-4-hydrogen-low': { displayName: 'Gemini 4 Hydrogen (Low)', quotaInfo: { remainingFraction: 1 } } }
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        response: {
          groups: [{
            displayName: 'Gemini Models',
            buckets: [{ bucketId: 'g-5h', window: '5h', remainingFraction: 1, resetTime: '' }]
          }]
        }
      }), { status: 200 });
    },
    switcherDeps: {
      keyring: {
        readFromSystemKeyringAsync: async () => { keyringReads += 1; return null; }
      }
    },
    warmupDeps: {
      platform: 'linux',
      tmpDir: path.join(dir, 'tmp'),
      resolveAgyCliExecutable: () => {
        markCliLookupStarted();
        return new Promise((r) => { resolveCliPath = r; });
      },
      runAgyPrint: async () => ({
        exitCode: 0,
        stdout: JSON.stringify({ status: 'SUCCESS', conversation_id: 'c-lock' }),
        stderr: ''
      })
    }
  });
  t.after(() => service.stop());

  service.updateConfig({
    autoSwitchEnabled: true,
    autoSwitchScope: 'primary',
    autoSwitchThresholdPercent: 5
  });

  const seedDir = path.join(dir, 'seed');
  fs.mkdirSync(path.join(seedDir, 'accounts'), { recursive: true });
  fs.writeFileSync(path.join(seedDir, 'accounts', 'a.json'), JSON.stringify({
    email: 'a@example.com',
    token: { access_token: 'ya29.a', refresh_token: '1//a', expiry_timestamp: futureExp }
  }));
  service.importDataDir(seedDir);
  const accId = service.getState().accounts[0].id;

  const firstWarmup = service.warmupAccount(accId);
  await lookupPromise;

  // While resolveAgyCliExecutable is still pending, lock must already reject overlaps and skip auto-switch
  const overlappingWarmup = await service.warmupAccount(accId);
  assert.equal(overlappingWarmup.ok, false);
  assert.equal(overlappingWarmup.error, 'warmup_in_progress');

  const overlappingSwitch = await service.switchAccountTo(accId, 'agy');
  assert.equal(overlappingSwitch.ok, false);
  assert.match(overlappingSwitch.error, /kick is already in progress/i);

  const autoSwitchWhileWarming = await service.onLocalLimitsUpdated({
    providers: [{
      provider: 'antigravity',
      source: 'rpc',
      sourceDetail: 'app',
      status: 'ok',
      updatedAt: new Date().toISOString(),
      accountEmail: 'a@example.com',
      windows: [{ kind: 'session', label: 'Gemini 5-hour', usedPercent: 100, windowMinutes: 300, showMeter: true }]
    }]
  });
  assert.deepEqual(autoSwitchWhileWarming, { triggered: true, skipped: 'in_flight' });
  assert.equal(keyringReads, 0);
  assert.equal(service.getState().lastAutoSwitch, null);

  resolveCliPath('/usr/local/bin/agy');
  const firstRes = await firstWarmup;
  assert.equal(firstRes.ok, true);
  assert.equal(service.getState().isWarming, false);
});

test('v5.0.6 ban probe persists lastBanProbedAt only on conclusive NotBanned/Banned, allows Unknown retry, and blocks control-plane 200 unban washout', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-ban-probe-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const mgrDir = path.join(dir, 'mgr');
  let nowSec = 1_800_000_000;
  const futureExp = nowSec + 7200;
  let probeMode = 'unknown';
  const calls = [];

  const makeService = () => createAntigravityManagerService({
    baseDir: mgrDir,
    nowMs: () => nowSec * 1000,
    fetch: async (url, init) => {
      const s = String(url);
      calls.push({ url: s, body: init?.body ? JSON.parse(init.body) : null });
      if (s.includes('generateContent')) {
        if (probeMode === 'unknown') {
          return new Response('<html>Gateway Timeout</html>', { status: 200 });
        }
        if (probeMode === 'banned') {
          return new Response(JSON.stringify({
            error: { message: 'Account suspended due to TOS_VIOLATION', details: [{ reason: 'TOS_VIOLATION' }] }
          }), { status: 403 });
        }
        return new Response(JSON.stringify({ response: { candidates: [{ index: 0 }] } }), { status: 200 });
      }
      if (s.includes('loadCodeAssist')) {
        return new Response(JSON.stringify({ cloudaicompanionProject: 'proj-1', paidTier: { id: 'g1-pro-tier' } }), { status: 200 });
      }
      if (s.includes('fetchAvailableModels')) {
        return new Response(JSON.stringify({
          models: {
            'gemini-3.9-flash-lite': { displayName: 'Gemini 3.9 Flash Lite', recommended: true },
            'gemini-4-neon-low': { displayName: 'Gemini 4 Neon Low', recommended: true }
          },
          tieredModelIds: { flash_lite: ['gemini-3.9-flash-lite'] }
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        groups: [{ displayName: 'Gemini Models', buckets: [{ bucketId: 'g-5h', window: '5h', remainingFraction: 0.95 }] }]
      }), { status: 200 });
    }
  });

  const svc1 = makeService();
  t.after(() => svc1.stop());
  svc1.updateConfig({ autoBanProbeOnQuota: true });

  const seedDir = path.join(dir, 'seed');
  fs.mkdirSync(path.join(seedDir, 'accounts'), { recursive: true });
  fs.writeFileSync(path.join(seedDir, 'accounts', 'a1.json'), JSON.stringify({
    email: 'probe@example.com',
    token: { access_token: 'ya29.valid', refresh_token: '1//rt', expiry_timestamp: futureExp }
  }));
  svc1.importDataDir(seedDir);
  const accId = svc1.getState().accounts[0].id;

  // 1. Unknown ban-probe result must NOT persist lastBanProbedAt (allows immediate retry on next refresh)
  probeMode = 'unknown';
  const r1 = await svc1.refreshAccounts([accId]);
  assert.equal(r1.ok, true);
  assert.equal(svc1.getState().accounts[0].lastBanProbedAt, null);
  assert.ok(calls.some((c) => c.url.includes('generateContent')));

  // 2. Authoritative NotBanned persists lastBanProbedAt AND uses dynamically resolved model from previous catalog sync
  calls.length = 0;
  probeMode = 'notBanned';
  const r2 = await svc1.refreshAccounts([accId]);
  assert.equal(r2.ok, true);
  assert.equal(svc1.getState().accounts[0].lastBanProbedAt, nowSec);
  const probeCall2 = calls.find((c) => c.url.includes('generateContent'));
  assert.ok(probeCall2);
  assert.equal(probeCall2.body.model, 'gemini-3.9-flash-lite');

  // 3. Reloading service from disk preserves lastBanProbedAt so 6h cooldown skips re-probing (Fixes #4201)
  svc1.stop();
  const svc2 = makeService();
  t.after(() => svc2.stop());
  calls.length = 0;
  nowSec += 60;
  await svc2.refreshAccounts([accId]);
  assert.equal(calls.some((c) => c.url.includes('generateContent')), false);

  // 4. Explicit probeAccountBan detects Banned and marks account banned; subsequent Unknown must NOT let quota 200 unban it
  calls.length = 0;
  probeMode = 'banned';
  const banProbeRes = await svc2.probeAccountBan(accId);
  assert.equal(banProbeRes.ok, true);
  assert.equal(banProbeRes.outcome, 'banned');
  assert.equal(svc2.getState().accounts[0].banned, true);

  calls.length = 0;
  probeMode = 'unknown';
  nowSec += 120;
  const rBannedUnknown = await svc2.refreshAccount(accId);
  assert.equal(rBannedUnknown.ok, true);
  assert.equal(svc2.getState().accounts[0].banned, true);
  assert.equal(calls.some((c) => c.url.includes('fetchAvailableModels')), false);

  // 5. Authoritative NotBanned clears ban and fetches fresh quota
  calls.length = 0;
  probeMode = 'notBanned';
  nowSec += 120;
  const rRecovered = await svc2.refreshAccount(accId);
  assert.equal(rRecovered.ok, true);
  assert.equal(svc2.getState().accounts[0].banned, false);
  assert.equal(svc2.getState().accounts[0].lastBanProbedAt, nowSec);
  assert.equal(calls.some((c) => c.url.includes('fetchAvailableModels')), true);
});

test('v5.0.6 OAuth supports manual callback URL/code submission and treats late resubmission after callback completion as success (PR #4196)', async (t) => {
  // 1. parseManualOAuthInput unit coverage
  assert.deepEqual(
    oauth.parseManualOAuthInput('http://127.0.0.1:12345/callback?code=4%2F0Aabc&state=st1'),
    { code: '4/0Aabc', state: 'st1' }
  );
  assert.deepEqual(
    oauth.parseManualOAuthInput('localhost:8045/oauth-callback?code=plain_code&state=st2'),
    { code: 'plain_code', state: 'st2' }
  );
  assert.deepEqual(
    oauth.parseManualOAuthInput('  4%2F0Aencoded_raw  '),
    { code: '4/0Aencoded_raw', state: null }
  );
  assert.throws(() => oauth.parseManualOAuthInput('http://localhost/callback?error=access_denied'), /access_denied/);
  assert.throws(() => oauth.parseManualOAuthInput('   '), /cannot be empty/);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-oauth-v506-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const oauthEvents = [];
  let tokenExchangeCount = 0;
  let capturedAuthUrl = '';
  let resolveAuthUrl = () => {};
  let authUrlReady = new Promise((r) => { resolveAuthUrl = r; });

  const service = createAntigravityManagerService({
    baseDir: path.join(dir, 'mgr'),
    openExternal: (url) => {
      capturedAuthUrl = url;
      resolveAuthUrl(url);
    },
    onOAuthState: (ev) => oauthEvents.push(ev),
    fetch: async (url) => {
      const s = String(url);
      if (s.includes('/token')) {
        tokenExchangeCount += 1;
        return new Response(JSON.stringify({
          access_token: `ya29.tok-${tokenExchangeCount}`,
          refresh_token: `1//rt-${tokenExchangeCount}`,
          expires_in: 3600
        }), { status: 200 });
      }
      if (s.includes('userinfo')) {
        return new Response(JSON.stringify({
          email: `oauth${tokenExchangeCount}@example.com`,
          name: `OAuth User ${tokenExchangeCount}`
        }), { status: 200 });
      }
      if (s.includes('loadCodeAssist')) {
        return new Response(JSON.stringify({ paidTier: { id: 'g1-pro-tier' } }), { status: 200 });
      }
      if (s.includes('fetchAvailableModels')) {
        return new Response(JSON.stringify({ models: {} }), { status: 200 });
      }
      return new Response(JSON.stringify({ groups: [] }), { status: 200 });
    }
  });
  t.after(() => service.stop());

  // 2. Manual submission path: CSRF state mismatch is rejected without breaking the active flow, then valid manual URL completes it
  const flow1Promise = service.startOAuthLogin();
  await authUrlReady;
  const parsed1 = new URL(capturedAuthUrl);
  const state1 = parsed1.searchParams.get('state');
  const flow1Id = service.getOAuthState().flowId;
  assert.ok(flow1Id);
  assert.ok(oauthEvents.some((e) => e.active === true && e.authUrl === capturedAuthUrl));

  const badStateRes = await service.submitOAuthCode(`http://127.0.0.1:9999/callback?code=c1&state=wrong-state`, { flowId: flow1Id });
  assert.equal(badStateRes.ok, false);
  assert.match(badStateRes.error, /state mismatch/i);

  const manualRes = await service.submitOAuthCode(`http://127.0.0.1:9999/callback?code=good-manual&state=${encodeURIComponent(state1)}`, { flowId: flow1Id });
  const flow1Res = await flow1Promise;
  assert.equal(manualRes.ok, true);
  assert.equal(flow1Res.ok, true);
  assert.equal(manualRes.account.email, 'oauth1@example.com');
  assert.equal(tokenExchangeCount, 1);

  // 3. Late manual resubmission after loopback callback already completed login returns success (PR #4196 / Fixes #4193)
  authUrlReady = new Promise((r) => { resolveAuthUrl = r; });
  const flow2Promise = service.startOAuthLogin();
  await authUrlReady;
  const parsed2 = new URL(capturedAuthUrl);
  const redirectUri2 = parsed2.searchParams.get('redirect_uri');
  const state2 = parsed2.searchParams.get('state');
  const flow2Id = service.getOAuthState().flowId;

  const cbResp = await fetch(`${redirectUri2}?code=loopback-code&state=${encodeURIComponent(state2)}`);
  assert.equal(cbResp.status, 200);
  const flow2Res = await flow2Promise;
  assert.equal(flow2Res.ok, true);
  assert.equal(flow2Res.account.email, 'oauth2@example.com');
  assert.equal(service.getOAuthState().active, false);
  assert.equal(tokenExchangeCount, 2);

  // Late manual submit with matching callback URL succeeds without re-exchanging token
  const lateUrlRes = await service.submitOAuthCode(`${redirectUri2}?code=loopback-code&state=${encodeURIComponent(state2)}`, { flowId: flow2Id });
  assert.equal(lateUrlRes.ok, true);
  assert.equal(lateUrlRes.alreadyCompleted, true);
  assert.equal(lateUrlRes.account.email, 'oauth2@example.com');
  assert.equal(tokenExchangeCount, 2);

  // Late manual submit with raw code + same flowId also succeeds
  const lateRawRes = await service.submitOAuthCode('loopback-code', { flowId: flow2Id });
  assert.equal(lateRawRes.ok, true);
  assert.equal(lateRawRes.alreadyCompleted, true);
  assert.equal(tokenExchangeCount, 2);

  // Late submit with mismatched state for the completed flowId is rejected
  const lateWrongState = await service.submitOAuthCode(`${redirectUri2}?code=loopback-code&state=forged`, { flowId: flow2Id });
  assert.equal(lateWrongState.ok, false);
  assert.match(lateWrongState.error, /state mismatch/i);
});

test('service scanLocalAccounts reports empty discovery and total OAuth failure with actionable diagnostics', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-svc-scan-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  // 1. Zero accounts discovered returns ok:false + noAccountsFound:true + diagnostic warning
  const emptySvc = createAntigravityManagerService({
    baseDir: path.join(dir, 's1'),
    scanDeps: {
      keyring: {
        UNIFIED_ACCOUNT: 'antigravity-unified',
        DEFAULT_ACCOUNT: 'antigravity',
        ACP_ACCOUNT: 'antigravity-acp',
        readRawSystemKeyringDetailedAsync: async () => ({
          status: 'unavailable',
          raw: null,
          reason: "Linux Secret Service utility 'secret-tool' not found"
        })
      },
      stateDb: { getAllAntigravityDbPaths: () => [] },
      fileCredentials: { readLocalCredentialFilesAsync: async () => [] },
      processManager: { listProcessesAsync: async () => [] }
    }
  });
  t.after(() => emptySvc.stop());
  const emptyRes = await emptySvc.scanLocalAccounts();
  assert.equal(emptyRes.ok, false);
  assert.equal(emptyRes.noAccountsFound, true);
  assert.match(emptyRes.error, /secret-tool/);

  // 2. Discovered token failing OAuth refresh returns ok:false with real error instead of silent ok:true
  const failSvc = createAntigravityManagerService({
    baseDir: path.join(dir, 's2'),
    scanDeps: {
      keyring: {
        UNIFIED_ACCOUNT: 'antigravity-unified',
        DEFAULT_ACCOUNT: 'antigravity',
        ACP_ACCOUNT: 'antigravity-acp',
        readFromSystemKeyringAsync: async ({ account }) => (
          account === 'antigravity-unified' ? { refreshToken: '1//bad-rt', email: 'bad@example.com' } : null
        )
      },
      stateDb: { getAllAntigravityDbPaths: () => [] },
      fileCredentials: { readLocalCredentialFilesAsync: async () => [] },
      processManager: { listProcessesAsync: async () => [] },
      oauth: {
        BUILTIN_GCP_CLIENT_KEY: 'antigravity_gcp',
        refreshAccessToken: async () => { throw new Error('Google OAuth refresh failed: invalid_grant'); },
        fetchUserInfo: async () => { throw new Error('should not be called'); }
      }
    }
  });
  t.after(() => failSvc.stop());
  const failRes = await failSvc.scanLocalAccounts();
  assert.equal(failRes.ok, false);
  assert.equal(failRes.failed, 1);
  assert.match(failRes.error, /invalid_grant/);
});

test('oauth buildOAuthClients includes built-in GCP/unified fallback client and preserves oauthError code in messages', async () => {
  const builtinClients = oauth.buildOAuthClients({});
  assert.deepEqual(
    builtinClients.map((c) => c.key),
    [oauth.BUILTIN_ENTERPRISE_CLIENT_KEY, oauth.BUILTIN_GCP_CLIENT_KEY]
  );
  assert.equal(builtinClients[1].isBuiltin, true);
  assert.match(builtinClients[1].clientId, /^884354919052-.*\.apps\.googleusercontent\.com$/);

  const overridden = oauth.buildOAuthClients({
    ANTIGRAVITY_GCP_OAUTH_CLIENT_ID: 'custom-gcp-id',
    ANTIGRAVITY_GCP_OAUTH_CLIENT_SECRET: 'custom-gcp-secret'
  });
  const overriddenGcp = overridden.find((c) => c.key === oauth.BUILTIN_GCP_CLIENT_KEY);
  assert.equal(overriddenGcp?.clientId, 'custom-gcp-id');
  assert.equal(overriddenGcp?.isBuiltin, false);

  // Automatically falls back from standard client to built-in GCP/unified client on 401 unauthorized_client
  /** @type {string[]} */
  const triedClientIds = [];
  const refreshed = await oauth.refreshAccessToken('1//unified-rt', null, {
    env: {},
    fetch: async (_url, init) => {
      const params = new URLSearchParams(String(init?.body || ''));
      const cid = params.get('client_id') || '';
      triedClientIds.push(cid);
      if (cid === builtinClients[0].clientId) {
        return new Response(
          JSON.stringify({ error: 'unauthorized_client', error_description: 'Unauthorized' }),
          { status: 401 }
        );
      }
      assert.equal(cid, builtinClients[1].clientId);
      return new Response(
        JSON.stringify({ access_token: 'ya29.unified-ok', expires_in: 3600 }),
        { status: 200 }
      );
    }
  });
  assert.equal(triedClientIds.length, 2);
  assert.equal(refreshed.accessToken, 'ya29.unified-ok');
  assert.equal(refreshed.oauthClientKey, oauth.BUILTIN_GCP_CLIENT_KEY);

  // When all clients fail with generic description "Unauthorized", preserve "(unauthorized_client)" in error message
  await assert.rejects(
    () => oauth.refreshAccessToken('1//other-client-rt', null, {
      env: {},
      fetch: async () => new Response(
        JSON.stringify({ error: 'unauthorized_client', error_description: 'Unauthorized' }),
        { status: 401 }
      )
    }),
    /Unauthorized \(unauthorized_client\)/
  );
});

test('AGY CLI rollback failure reports inconsistent credential targets, pauses auto-switch across restarts, and clears after clean manual switch', async (t) => {
  const fileCredentials = require('../src/electron/antigravityManager/fileCredentials');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-rollback-fail-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const baseDir = path.join(dir, 'mgr');
  const geminiDir = path.join(dir, '.gemini');
  const exp = Math.floor(Date.now() / 1000) + 7200;
  const tokA = { email: 'alice@example.test', accessToken: 'ya29.alice', refreshToken: '1//alice-rt', expiryTimestamp: exp };
  const tokB = { email: 'bob@example.test', accessToken: 'ya29.bob', refreshToken: '1//bob-rt', expiryTimestamp: exp };

  fileCredentials.writeAgyCliCredentials(tokA, { geminiDir });
  let ring = { ...tokA };
  let failFileWrite = true;
  let lockKeyringOnRollback = true;
  let ringWrites = 0;

  const makeService = () => createAntigravityManagerService({
    baseDir,
    fetch: async (url, init) => {
      const auth = String(init?.headers?.authorization || '');
      const isBob = auth.includes('ya29.bob');
      if (String(url).includes('loadCodeAssist')) {
        return new Response(JSON.stringify({ paidTier: { id: 'g1-pro-tier' } }), { status: 200 });
      }
      if (String(url).includes('retrieveUserQuotaSummary')) {
        return new Response(JSON.stringify({
          groups: [{
            displayName: 'Gemini Models',
            buckets: [{ window: '5h', remainingFraction: isBob ? 0.9 : 0 }]
          }]
        }), { status: 200 });
      }
      return new Response(JSON.stringify({ models: {} }), { status: 200 });
    },
    switcherDeps: {
      platform: 'linux',
      home: dir,
      geminiDir,
      oauth: { ensureFreshToken: async (tok) => tok },
      deviceProfile: {
        getStoragePath: () => null,
        readDeviceProfileAsync: async () => null,
        generateDeviceProfile: () => ({})
      },
      keyring: {
        writeToSystemKeyringAsync: async (payload) => {
          ringWrites += 1;
          if (lockKeyringOnRollback && payload.refreshToken === tokA.refreshToken) {
            throw new Error('keyring locked during rollback');
          }
          ring = { ...payload };
        },
        readFromSystemKeyringAsync: async () => ring
      },
      fileCredentials: {
        writeAgyCliCredentialsAsync: async (payload, opts) => {
          if (failFileWrite) throw new Error('EACCES writing CLI credential file');
          return await fileCredentials.writeAgyCliCredentialsAsync(payload, opts);
        }
      }
    }
  });

  const svc = makeService();
  t.after(() => svc.stop());

  const seedStore = createAntigravityManagerStore({ baseDir });
  const accA = seedStore.upsertAccount({ email: tokA.email }, tokA);
  const accB = seedStore.upsertAccount({ email: tokB.email }, tokB);
  seedStore.setActiveAccount('agy', accA.id);

  const svcLive = makeService();
  t.after(() => svcLive.stop());
  svcLive.updateConfig({
    defaultSwitchTarget: 'agy',
    autoSwitchEnabled: true,
    refreshSlideDelaySecs: 0
  });

  const exhaustedLimits = {
    providers: [{
      provider: 'antigravity',
      source: 'rpc',
      sourceDetail: 'cli',
      status: 'ok',
      accountEmail: tokA.email,
      windows: [{ kind: 'session', label: 'Gemini 5-hour', usedPercent: 100, windowMinutes: 300, showMeter: true }]
    }]
  };

  // 1. Auto-switch triggers, CLI file write fails, and keyring rollback ALSO fails -> reports inconsistent keyring and pauses auto-switch
  const autoRes = await svcLive.onLocalLimitsUpdated(exhaustedLimits);
  assert.equal(autoRes.triggered, true);
  assert.equal(autoRes.ok, false);
  assert.equal(autoRes.rollbackFailed, true);
  assert.deepEqual(autoRes.inconsistentTargets, ['keyring']);
  assert.equal(autoRes.autoSwitchPaused, true);
  assert.match(autoRes.error, /system keyring/i);
  assert.match(autoRes.error, /Auto-switch has been paused/i);

  const stateAfterFail = svcLive.getState();
  assert.equal(stateAfterFail.activeAccounts.agy, accA.id);
  assert.equal(stateAfterFail.config.autoSwitchEnabled, false, 'auto-switch must be disabled after rollback failure');
  assert.deepEqual(stateAfterFail.credentialInconsistency?.inconsistentTargets, ['keyring']);
  assert.equal(stateAfterFail.lastAutoSwitch?.rollbackFailed, true);
  assert.deepEqual(stateAfterFail.lastAutoSwitch?.inconsistentTargets, ['keyring']);

  // 2. Further quota events refuse to continue auto-switching while credentials remain inconsistent
  const WritesBeforeRetry = ringWrites;
  const blockedRetry = await svcLive.onLocalLimitsUpdated(exhaustedLimits);
  assert.equal(blockedRetry.triggered, false);
  assert.equal(blockedRetry.skipped, 'credential_inconsistency');
  assert.equal(ringWrites, WritesBeforeRetry);

  // 3. Restarting service preserves paused auto-switch and credentialInconsistency warning
  svcLive.stop();
  const restartedSvc = makeService();
  t.after(() => restartedSvc.stop());
  assert.equal(restartedSvc.getState().config.autoSwitchEnabled, false);
  assert.deepEqual(restartedSvc.getState().credentialInconsistency?.inconsistentTargets, ['keyring']);

  // 4. Repairing faults and running a clean manual switch clears credentialInconsistency and aligns all 3 stores on B
  failFileWrite = false;
  lockKeyringOnRollback = false;
  const repaired = await restartedSvc.switchAccountTo(accB.id, 'agy');
  assert.equal(repaired.ok, true);
  assert.equal(restartedSvc.getState().credentialInconsistency, null);
  assert.equal(restartedSvc.getState().activeAccounts.agy, accB.id);
  assert.equal(ring.refreshToken, tokB.refreshToken);
  const cliFileAfterRepair = fileCredentials.readAgyCliCredentials({ geminiDir });
  assert.equal(cliFileAfterRepair?.refreshToken, tokB.refreshToken);
});
