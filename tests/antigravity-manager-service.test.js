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

test('oauth ensureFreshToken keeps named grants bound, falls back on unbound imports, and runOAuthLogin enforces GET/state/timeout', async () => {
  const env = {
    ANTIGRAVITY_OAUTH_CLIENT_ID: 'std-id',
    ANTIGRAVITY_OAUTH_CLIENT_SECRET: 'std-secret',
    ANTIGRAVITY_GCP_OAUTH_CLIENT_ID: 'gcp-id',
    ANTIGRAVITY_GCP_OAUTH_CLIENT_SECRET: 'gcp-secret'
  };
  // 1. Named/bound OAuth client stays bound to its issuing client and does NOT silently cross-try another issuer (v5.0.8)
  let boundAttempts = 0;
  await assert.rejects(
    () => oauth.ensureFreshToken(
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
          boundAttempts += 1;
          return new Response(JSON.stringify({ error: 'unauthorized_client' }), { status: 401 });
        }
      }
    ),
    /unauthorized_client/
  );
  assert.equal(boundAttempts, 1, 'bound client must not cross-try unrelated OAuth client');

  // 2. Unbound import (no oauthClientKey) falls back across built-in clients and adopts the working client key
  let attempt = 0;
  const renewed = await oauth.ensureFreshToken(
    {
      accessToken: 'ya29.expired',
      refreshToken: '1//rt',
      expiryTimestamp: 1,
      oauthClientKey: ''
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
  assert.equal(renewed.oauthClientKey, oauth.BUILTIN_GCP_CLIENT_KEY);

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
  assert.equal(service.getState().isWarming, true);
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

test('oauth buildOAuthClients includes built-in GCP/unified fallback clients and preserves oauthError code in messages', async () => {
  const builtinClients = oauth.buildOAuthClients({});
  assert.deepEqual(
    builtinClients.map((c) => c.key),
    [oauth.BUILTIN_ENTERPRISE_CLIENT_KEY, oauth.BUILTIN_GCP_CLIENT_KEY, oauth.BUILTIN_UNIFIED_CLIENT_KEY]
  );
  assert.equal(builtinClients[1].isBuiltin, true);
  assert.equal(builtinClients[2].isBuiltin, true);
  assert.match(builtinClients[1].clientId, /^884354919052-.*\.apps\.googleusercontent\.com$/);
  assert.equal(builtinClients[2].clientId, builtinClients[1].clientId);
  assert.equal(oauth.isGcpEnterpriseClient(oauth.BUILTIN_GCP_CLIENT_KEY), true);
  assert.equal(oauth.isGcpEnterpriseClient(oauth.BUILTIN_UNIFIED_CLIENT_KEY), false);
  assert.equal(oauth.isUnifiedOAuthClient(oauth.BUILTIN_UNIFIED_CLIENT_KEY), true);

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

test('repro: two Classic full restarts returning invalid auth then stale account A must not commit B, touch B.lastUsedAt, notify success, sync B to Hub, or resume tasks', async (t) => {
  const http = require('node:http');
  const { EventEmitter } = require('node:events');
  const { DatabaseSync } = require('node:sqlite');
  const { setTimeout: delay } = require('node:timers/promises');
  const keyring = require('../src/electron/antigravityManager/keyring');
  const fileCredentials = require('../src/electron/antigravityManager/fileCredentials');
  const stateDb = require('../src/electron/antigravityManager/stateDb');
  const deviceProfile = require('../src/electron/antigravityManager/deviceProfile');
  const processManager = require('../src/electron/antigravityManager/processManager');

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-repro-two-restarts-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const homeDir = path.join(root, 'home');
  const geminiDir = path.join(homeDir, '.gemini');
  const xdgConfig = path.join(homeDir, '.config');
  const agDataRoot = path.join(geminiDir, 'antigravity');
  const daemonDir = path.join(agDataRoot, 'daemon');
  const classicGlobalStorage = path.join(xdgConfig, 'Antigravity', 'User', 'globalStorage');
  fs.mkdirSync(daemonDir, { recursive: true });
  fs.mkdirSync(classicGlobalStorage, { recursive: true });
  fs.mkdirSync(path.join(xdgConfig, 'antigravity'), { recursive: true });
  fs.writeFileSync(path.join(geminiDir, 'antigravity-unified-session'), '1', 'utf8');
  fs.writeFileSync(path.join(xdgConfig, 'antigravity', 'credential-user-scope'), 'user', 'utf8');

  let clockMs = Date.parse('2026-12-22T06:26:50.000Z');
  const expSec = Math.floor(clockMs / 1000) + 7200;
  const tokA = {
    email: 'acct-a@example.test',
    accessToken: 'ya29.repro-a',
    refreshToken: '1//repro-rt-a',
    expiryTimestamp: expSec
  };
  const tokB = {
    email: 'acct-b@example.test',
    accessToken: 'ya29.repro-b',
    refreshToken: '1//repro-rt-b',
    expiryTimestamp: expSec
  };

  // Seed initial local Classic files, SQLite state.vscdb, and device storage for account A
  const dbPath = path.join(classicGlobalStorage, 'state.vscdb');
  const storagePath = path.join(classicGlobalStorage, 'storage.json');
  fs.writeFileSync(storagePath, JSON.stringify({
    'telemetry.machineId': 'orig-machine-a',
    'telemetry.macMachineId': 'orig-mac-a',
    'telemetry.devDeviceId': 'orig-dev-a',
    'telemetry.sqmId': '{ORIG-A}',
    unrelatedUserSetting: 'keep-me'
  }, null, 2), 'utf8');
  await stateDb.injectTokenToDbAsync(dbPath, {
    accessToken: tokA.accessToken,
    refreshToken: tokA.refreshToken,
    expiry: tokA.expiryTimestamp,
    email: tokA.email
  }, { createBackup: false });
  await fileCredentials.writeFileCredentialsAsync(tokA, { home: homeDir, geminiDir });

  // Seed an active running conversation so taskResume would fire if a switch falsely commits
  const convDbPath = path.join(agDataRoot, 'conversation_summaries.db');
  const convDb = new DatabaseSync(convDbPath);
  convDb.exec(`
    CREATE TABLE conversation_summaries (
      conversation_id TEXT PRIMARY KEY,
      status TEXT,
      not_fully_idle INTEGER,
      killed INTEGER,
      parent_conversation_id TEXT,
      nesting_depth INTEGER,
      last_modified_time TEXT
    );
  `);
  const lastModIso = new Date(clockMs - 1000).toISOString().replace('T', ' ').replace('Z', '+00:00');
  convDb.prepare('INSERT INTO conversation_summaries VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    'conv-repro-running',
    'CASCADE_RUN_STATUS_RUNNING',
    1,
    0,
    '',
    0,
    lastModIso
  );
  convDb.close();

  const fakeLsBin = path.join(root, 'opt-agy', 'resources', 'bin', 'language_server');
  const fakeMainBin = path.join(root, 'opt-agy', 'antigravity');
  fs.mkdirSync(path.dirname(fakeLsBin), { recursive: true });
  fs.writeFileSync(fakeLsBin, '', 'utf8');
  fs.writeFileSync(fakeMainBin, '', 'utf8');

  // Local Connect-RPC language_server double tracking live TCP sockets for socket ownership verification
  const csrfToken = '01234567-89ab-cdef-0123-456789abcdef';
  const openClientPorts = new Set();
  let currentDesktopState = {
    mainPid: 4100,
    lsPid: 4101,
    startTime: 101000,
    hasValidAuth: true,
    unified: true,
    sessionGeneration: '1',
    email: tokA.email,
    ineligibleReason: ''
  };
  let nextRestartBehavior = 'invalid_auth';

  const rpcServer = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      if (req.headers['x-codeium-csrf-token'] !== csrfToken) {
        res.writeHead(403, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ code: 'permission_denied', message: 'invalid csrf token' }));
        return;
      }
      const url = String(req.url || '');
      if (url.endsWith('/GetAuthStatus')) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({
          authResult: {
            hasValidAuth: currentDesktopState.hasValidAuth,
            unified: currentDesktopState.unified,
            sessionGeneration: currentDesktopState.sessionGeneration,
            ...(currentDesktopState.ineligibleReason
              ? { ineligible: { reason: currentDesktopState.ineligibleReason } }
              : {})
          }
        }));
        return;
      }
      if (url.endsWith('/GetUserStatus')) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({
          userStatus: {
            email: currentDesktopState.email
          }
        }));
        return;
      }
      if (url.includes('GetConversation')) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ id: 'conv-repro-running', state: { runState: 'RUN_STATE_IDLE' } }));
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{}');
    });
  });
  rpcServer.on('connection', (sock) => {
    const rp = sock.remotePort;
    if (rp) openClientPorts.add(rp);
    sock.on('close', () => {
      if (rp) openClientPorts.delete(rp);
    });
  });
  await new Promise((resolve) => rpcServer.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => rpcServer.close(resolve)));
  const rpcPort = /** @type {import('node:net').AddressInfo} */ (rpcServer.address()).port;

  const writeHubDescriptor = (pid) => {
    fs.writeFileSync(path.join(daemonDir, `hub_${rpcPort}.json`), JSON.stringify({
      pid,
      httpPort: rpcPort,
      csrfToken
    }), 'utf8');
  };
  writeHubDescriptor(currentDesktopState.lsPid);

  // Keyring double initialized with both ordinary and unified entries for account A
  const keyringSecrets = new Map([
    [keyring.DEFAULT_ACCOUNT, keyring.serializeKeyringPayload(tokA)],
    [keyring.UNIFIED_ACCOUNT, JSON.stringify({
      token: {
        access_token: tokA.accessToken,
        refresh_token: tokA.refreshToken,
        token_type: 'Bearer',
        expiry: new Date(tokA.expiryTimestamp * 1000).toISOString()
      },
      auth_method: 'consumer',
      unified: true,
      id_token_email: tokA.email,
      writer_id: 'desktop-242'
    })]
  ]);

  const fakeKeyringExecFile = (_cmd, args, opts, cb) => {
    const done = typeof opts === 'function' ? opts : cb;
    const runOpts = typeof opts === 'function' ? {} : (opts || {});
    const userIdx = args.indexOf('username');
    const acctIdx = args.indexOf('account');
    const key = userIdx >= 0 ? args[userIdx + 1] : (acctIdx >= 0 ? args[acctIdx + 1] : '');
    if (args[0] === 'lookup') {
      if (keyringSecrets.has(key)) done(null, keyringSecrets.get(key), '');
      else done(Object.assign(new Error('not found'), { code: 1 }), '', '');
      return;
    }
    if (args[0] === 'store') {
      keyringSecrets.set(key, String(runOpts.input || ''));
      done(null, '', '');
      return;
    }
    if (args[0] === 'clear') {
      keyringSecrets.delete(key);
      done(null, '', '');
      return;
    }
    done(new Error(`unexpected execFile: ${args.join(' ')}`), '', '');
  };

  const fakeProbeSpawn = (cmd, args) => {
    const child = new EventEmitter();
    child.stdout = Object.assign(new EventEmitter(), { setEncoding: () => {} });
    child.stderr = Object.assign(new EventEmitter(), { setEncoding: () => {} });
    let stdinBuf = '';
    child.stdin = {
      on: () => {},
      write: (chunk) => { stdinBuf += String(chunk || ''); },
      end: (chunk) => {
        if (chunk) stdinBuf += String(chunk);
        if (cmd === 'secret-tool' && args[0] === 'store') {
          const userIdx = args.indexOf('username');
          const key = userIdx >= 0 ? args[userIdx + 1] : '';
          keyringSecrets.set(key, stdinBuf);
          process.nextTick(() => child.emit('close', 0));
        }
      }
    };
    child.kill = () => {};
    if (cmd === 'secret-tool') return child;
    process.nextTick(() => {
      let out = '';
      if (cmd === 'ps') {
        if (currentDesktopState.lsPid > 0) {
          out = [
            `${currentDesktopState.mainPid} ${fakeMainBin}`,
            `${currentDesktopState.lsPid} ${fakeLsBin} --standalone --override_ide_name antigravity --subclient_type hub --app_data_dir antigravity --read_host_bridge_token_from_stdin`
          ].join('\n') + '\n';
        }
      } else if (cmd === 'lsof') {
        const pidIdx = args.indexOf('-p');
        const askedPid = pidIdx >= 0 ? Number(args[pidIdx + 1]) : 0;
        if (askedPid === currentDesktopState.lsPid && currentDesktopState.lsPid > 0) {
          if (args.includes('-sTCP:LISTEN')) {
            out = `language_ ${askedPid} user 10u IPv4 0x1 0t0 TCP 127.0.0.1:${rpcPort} (LISTEN)\n`;
          } else if (args.includes('-sTCP:ESTABLISHED')) {
            const lines = [`p${askedPid}`];
            for (const clientPort of openClientPorts) {
              lines.push(`n127.0.0.1:${rpcPort}->127.0.0.1:${clientPort}`);
            }
            out = lines.join('\n') + '\n';
          }
        }
      }
      if (out) child.stdout.emit('data', Buffer.from(out, 'utf8'));
      child.emit('close', out || cmd === 'ps' ? 0 : 1);
    });
    return child;
  };

  const currentProcList = () => (currentDesktopState.mainPid > 0
    ? [
        {
          pid: currentDesktopState.mainPid,
          ppid: 1,
          startTime: currentDesktopState.startTime,
          name: 'antigravity',
          exePath: fakeMainBin,
          argv0: fakeMainBin,
          args: fakeMainBin
        },
        {
          pid: currentDesktopState.lsPid,
          ppid: currentDesktopState.mainPid,
          startTime: currentDesktopState.startTime + 5,
          name: 'language_server',
          exePath: fakeLsBin,
          argv0: fakeLsBin,
          args: `${fakeLsBin} --standalone --override_ide_name antigravity --subclient_type hub --app_data_dir antigravity --read_host_bridge_token_from_stdin`
        }
      ]
    : []);

  const hubSnapshots = [];
  const autoSwitchEvents = [];
  const resumedAgentApiCalls = [];
  let restartSeq = 0;

  const baseDir = path.join(root, 'mgr');
  const seedStore = createAntigravityManagerStore({ baseDir });
  const accA = seedStore.upsertAccount({ email: tokA.email, lastUsedAt: expSec - 7200 }, tokA);
  const accB = seedStore.upsertAccount({ email: tokB.email, lastUsedAt: null }, tokB);
  seedStore.setActiveAccount('classic', accA.id);

  const svc = createAntigravityManagerService({
    baseDir,
    nowMs: () => clockMs,
    onAutoSwitchCompleted: (rec) => autoSwitchEvents.push(rec),
    getHubSyncTarget: () => ({
      mode: 'host',
      embeddedHub: {
        hub: {
          setAntigravityManagerSnapshot: (snap) => hubSnapshots.push(snap)
        }
      }
    }),
    switcherDeps: {
      platform: 'linux',
      home: homeDir,
      geminiDir,
      env: { HOME: homeDir, XDG_CONFIG_HOME: xdgConfig },
      execFile: fakeKeyringExecFile,
      spawn: fakeProbeSpawn,
      oauth: { ensureFreshToken: async (tok) => tok },
      fileCredentials,
      stateDb,
      deviceProfile,
      processManager: {
        listProcessesAsync: async () => currentProcList(),
        listProcesses: () => currentProcList(),
        isAntigravityRunning: (target) => target !== 'ide' && currentDesktopState.mainPid > 0,
        getAntigravityExecutablePathAsync: async () => fakeMainBin,
        detectAntigravityVersionAsync: async () => '2.42.0',
        detectAntigravityVersion: () => '2.42.0',
        compareSemver: processManager.compareSemver,
        getArgsFromRunningProcess: () => [],
        getUserDataDirFromProcess: () => null,
        hasStdinBridgeLanguageServer: () => true,
        getLanguageServerPids: () => (currentDesktopState.lsPid > 0 ? [currentDesktopState.lsPid] : []),
        closeAntigravity: async () => {
          currentDesktopState = { ...currentDesktopState, mainPid: 0, lsPid: 0 };
        },
        startAntigravity: () => {
          restartSeq += 1;
          const mainPid = 4100 + restartSeq * 100;
          const lsPid = mainPid + 1;
          if (nextRestartBehavior === 'invalid_auth') {
            currentDesktopState = {
              mainPid,
              lsPid,
              startTime: 101000 + restartSeq * 1000,
              hasValidAuth: false,
              unified: true,
              sessionGeneration: String(restartSeq + 1),
              email: '',
              ineligibleReason: 'INELIGIBLE'
            };
          } else {
            currentDesktopState = {
              mainPid,
              lsPid,
              startTime: 101000 + restartSeq * 1000,
              hasValidAuth: true,
              unified: true,
              sessionGeneration: String(restartSeq + 1),
              email: tokA.email,
              ineligibleReason: ''
            };
          }
          writeHubDescriptor(lsPid);
          return { pid: mainPid };
        }
      }
    },
    taskResumeDeps: {
      platform: 'linux',
      homeDir,
      env: { HOME: homeDir, XDG_CONFIG_HOME: xdgConfig },
      listProcessesAsync: async () => currentProcList(),
      execFile: (bin, args, _opts, cb) => {
        resumedAgentApiCalls.push({ bin, args });
        cb(null, '{}', '');
      }
    },
    fetch: async () => new Response(JSON.stringify({ groups: [] }), { status: 200 })
  });
  t.after(() => svc.stop());
  svc.updateConfig({
    syncToHub: true,
    autoResumeEnabled: true,
    autoResumePrompt: '继续'
  });
  hubSnapshots.length = 0;

  const initialBLastUsedAt = svc.getState().accounts.find((a) => a.id === accB.id)?.lastUsedAt ?? 0;

  // Attempt 1: full restart launches new Classic instance, but GetAuthStatus returns hasValidAuth=false (ineligible)
  nextRestartBehavior = 'invalid_auth';
  clockMs += 10_000;
  const sw1 = await svc.switchAccountTo(accB.id, 'classic');
  await delay(650);
  const stateAfter1 = svc.getState();
  const bAfter1 = stateAfter1.accounts.find((a) => a.id === accB.id);
  assert.equal(restartSeq, 1, 'restart #1 must have launched a new Classic desktop instance');
  assert.equal(sw1.ok, false, 'restart #1 with hasValidAuth=false must not report ok:true');
  assert.notEqual(stateAfter1.activeAccounts.classic, accB.id, 'restart #1 must not mark B as active Classic account');
  assert.equal(bAfter1?.lastUsedAt ?? 0, initialBLastUsedAt, 'restart #1 must not touch B.lastUsedAt');
  assert.equal(resumedAgentApiCalls.length, 0, 'restart #1 must not resume tasks on unauthenticated instance');
  assert.equal(
    hubSnapshots.some((snap) => snap?.activeAccounts?.classic === accB.id),
    false,
    'restart #1 must not publish B as active Classic account to Hub'
  );

  // Restore mock desktop state to logged-in A for Attempt 2
  currentDesktopState = {
    mainPid: 4250,
    lsPid: 4251,
    startTime: 102500,
    hasValidAuth: true,
    unified: true,
    sessionGeneration: '10',
    email: tokA.email,
    ineligibleReason: ''
  };
  writeHubDescriptor(currentDesktopState.lsPid);
  keyringSecrets.set(keyring.DEFAULT_ACCOUNT, keyring.serializeKeyringPayload(tokA));
  keyringSecrets.set(keyring.UNIFIED_ACCOUNT, JSON.stringify({
    token: {
      access_token: tokA.accessToken,
      refresh_token: tokA.refreshToken,
      token_type: 'Bearer',
      expiry: new Date(tokA.expiryTimestamp * 1000).toISOString()
    },
    auth_method: 'consumer',
    unified: true,
    id_token_email: tokA.email,
    writer_id: 'desktop-242'
  }));
  await fileCredentials.writeFileCredentialsAsync(tokA, { home: homeDir, geminiDir });
  await stateDb.injectTokenToDbAsync(dbPath, {
    accessToken: tokA.accessToken,
    refreshToken: tokA.refreshToken,
    expiry: tokA.expiryTimestamp,
    email: tokA.email
  }, { createBackup: false });

  // Attempt 2: full restart launches new Classic instance, GetAuthStatus hasValidAuth=true, but GetUserStatus is still A!
  nextRestartBehavior = 'still_account_a';
  clockMs += 10_000;
  const sw2 = await svc.switchAccountTo(accB.id, 'classic');
  await delay(650);
  const stateAfter2 = svc.getState();
  const bAfter2 = stateAfter2.accounts.find((a) => a.id === accB.id);
  assert.equal(sw2.ok, false, 'restart #2 still logged into A must not report ok:true');
  assert.notEqual(stateAfter2.activeAccounts.classic, accB.id, 'restart #2 must not mark B as active Classic account');
  assert.equal(bAfter2?.lastUsedAt ?? 0, initialBLastUsedAt, 'restart #2 must not touch B.lastUsedAt');
  assert.equal(autoSwitchEvents.some((e) => e?.ok === true), false, 'restart #2 must not emit success notification');
  assert.equal(resumedAgentApiCalls.length, 0, 'restart #2 must not send resume prompts into account A session');
  assert.equal(
    hubSnapshots.some((snap) => snap?.activeAccounts?.classic === accB.id),
    false,
    'restart #2 must not publish B as active Classic account to Hub'
  );
});

test('service covers unknown pre-switch identity block, browser re-auth + reverifySwitch invalidating restore (Path 1), unimported A restore without pool addition (Path 2), expired grant restore_failed, lock/opId guards, and stop() cleanup', async (t) => {
  const http = require('node:http');
  const { EventEmitter } = require('node:events');
  const keyring = require('../src/electron/antigravityManager/keyring');
  const fileCredentials = require('../src/electron/antigravityManager/fileCredentials');
  const stateDb = require('../src/electron/antigravityManager/stateDb');
  const deviceProfile = require('../src/electron/antigravityManager/deviceProfile');
  const processManager = require('../src/electron/antigravityManager/processManager');

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-svc-paths-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const homeDir = path.join(root, 'home');
  const geminiDir = path.join(homeDir, '.gemini');
  const xdgConfig = path.join(homeDir, '.config');
  const daemonDir = path.join(geminiDir, 'antigravity', 'daemon');
  const classicGlobalStorage = path.join(xdgConfig, 'antigravity', 'User', 'globalStorage');
  fs.mkdirSync(daemonDir, { recursive: true });
  fs.mkdirSync(classicGlobalStorage, { recursive: true });
  fs.writeFileSync(path.join(geminiDir, 'antigravity-unified-session'), '1', 'utf8');
  fs.writeFileSync(path.join(xdgConfig, 'antigravity', 'credential-user-scope'), 'user', 'utf8');

  let clockMs = Date.parse('2026-12-22T09:00:00.000Z');
  const expSec = Math.floor(clockMs / 1000) + 7200;
  // Unimported account A (deliberately NEVER added to Token Monitor store!)
  const unimportedA = {
    email: 'unimported-owner@example.test',
    accessToken: 'ya29.secret-unimported-a',
    refreshToken: '1//secret-rt-unimported-a',
    expiryTimestamp: expSec
  };
  const tokB = {
    email: 'pooled-b@example.test',
    accessToken: 'ya29.secret-pooled-b',
    refreshToken: '1//secret-rt-pooled-b',
    expiryTimestamp: expSec
  };

  const dbPath = path.join(classicGlobalStorage, 'state.vscdb');
  const storagePath = path.join(classicGlobalStorage, 'storage.json');

  const seedHostAsAccount = async (tok) => {
    fs.writeFileSync(storagePath, JSON.stringify({
      'telemetry.machineId': `mach-${tok.email}`,
      'telemetry.macMachineId': `mac-${tok.email}`,
      'telemetry.devDeviceId': `dev-${tok.email}`,
      'telemetry.sqmId': `{SQM-${tok.email}}`
    }, null, 2), 'utf8');
    await stateDb.injectTokenToDbAsync(dbPath, {
      accessToken: tok.accessToken,
      refreshToken: tok.refreshToken,
      expiry: tok.expiryTimestamp,
      email: tok.email
    }, { createBackup: false });
    await fileCredentials.writeFileCredentialsAsync(tok, { home: homeDir, geminiDir });
    keyringSecrets.set(keyring.DEFAULT_ACCOUNT, keyring.serializeKeyringPayload(tok));
    keyringSecrets.set(keyring.UNIFIED_ACCOUNT, JSON.stringify({
      token: {
        access_token: tok.accessToken,
        refresh_token: tok.refreshToken,
        token_type: 'Bearer',
        expiry: new Date(tok.expiryTimestamp * 1000).toISOString()
      },
      auth_method: 'consumer',
      unified: true,
      id_token_email: tok.email,
      writer_id: 'desktop-242'
    }));
  };

  const keyringSecrets = new Map();
  await seedHostAsAccount(unimportedA);

  let desktopRpcReachable = true;
  let desktopState = {
    mainPid: 8100,
    lsPid: 8101,
    startTime: 200000,
    hasValidAuth: true,
    email: unimportedA.email,
    sessionGeneration: '1'
  };
  let nextRestartOutcome = 'needs_login';
  const openClientPorts = new Set();

  const rpcServer = http.createServer((req, res) => {
    if (!desktopRpcReachable) {
      res.destroy();
      return;
    }
    if (req.socket?.remotePort) openClientPorts.add(req.socket.remotePort);
    req.resume();
    res.writeHead(200, { 'content-type': 'application/json' });
    if (req.url?.endsWith('/GetAuthStatus')) {
      res.end(JSON.stringify({
        authResult: {
          hasValidAuth: desktopState.hasValidAuth,
          unified: true,
          sessionGeneration: desktopState.sessionGeneration,
          ...(desktopState.hasValidAuth ? {} : { ineligibleReason: 'NEEDS_LOGIN' })
        }
      }));
      return;
    }
    res.end(JSON.stringify({ userStatus: { email: desktopState.email } }));
  });
  await new Promise((r) => rpcServer.listen(0, '127.0.0.1', r));
  t.after(() => rpcServer.close());
  const rpcPort = /** @type {import('node:net').AddressInfo} */ (rpcServer.address()).port;

  const fakeMainBin = '/opt/Antigravity/antigravity';
  const fakeLsBin = '/opt/Antigravity/resources/app/extensions/antigravity/bin/language_server_linux_x64';
  const getProcs = () => (desktopState.mainPid > 0
    ? [
        { pid: desktopState.mainPid, ppid: 1, startTime: desktopState.startTime, name: 'antigravity', exePath: fakeMainBin, argv0: fakeMainBin, args: fakeMainBin },
        {
          pid: desktopState.lsPid,
          ppid: desktopState.mainPid,
          startTime: desktopState.startTime + 4,
          name: 'language_server_linux_x64',
          exePath: fakeLsBin,
          argv0: fakeLsBin,
          args: `${fakeLsBin} --csrf_token csrf-p --override_ide_name antigravity --subclient_type hub`
        }
      ]
    : []);

  const fakeKeyringExecFile = (_cmd, args, opts, cb) => {
    const done = typeof opts === 'function' ? opts : cb;
    const userIdx = args.indexOf('username');
    const key = userIdx >= 0 ? args[userIdx + 1] : '';
    if (args[0] === 'lookup') {
      if (keyringSecrets.has(key)) done(null, keyringSecrets.get(key), '');
      else done(Object.assign(new Error('not found'), { code: 1 }), '', '');
      return;
    }
    if (args[0] === 'clear') {
      keyringSecrets.delete(key);
      done(null, '', '');
      return;
    }
    done(new Error('unexpected secret-tool args'), '', '');
  };

  const fakeSpawn = (cmd, args) => {
    const child = new EventEmitter();
    child.stdout = Object.assign(new EventEmitter(), { setEncoding: () => {} });
    child.stderr = Object.assign(new EventEmitter(), { setEncoding: () => {} });
    let stdinBuf = '';
    child.stdin = {
      on: () => {},
      write: (c) => { stdinBuf += String(c || ''); },
      end: (c) => {
        if (c) stdinBuf += String(c);
        if (cmd === 'secret-tool' && args[0] === 'store') {
          const userIdx = args.indexOf('username');
          const key = userIdx >= 0 ? args[userIdx + 1] : '';
          keyringSecrets.set(key, stdinBuf);
          process.nextTick(() => child.emit('close', 0));
        }
      }
    };
    child.kill = () => {};
    if (cmd === 'secret-tool') return child;
    process.nextTick(() => {
      let out = '';
      if (cmd === 'ps') {
        out = getProcs().map((p) => `${p.pid} ${p.args}`).join('\n') + '\n';
      } else if (cmd === 'lsof') {
        const pidIdx = args.indexOf('-p');
        const askedPid = pidIdx >= 0 ? Number(args[pidIdx + 1]) : 0;
        if (askedPid === desktopState.lsPid && desktopState.lsPid > 0) {
          if (args.includes('-sTCP:LISTEN')) {
            out = `language_ ${askedPid} user 10u IPv4 0x1 0t0 TCP 127.0.0.1:${rpcPort} (LISTEN)\n`;
          } else if (args.includes('-sTCP:ESTABLISHED')) {
            const lines = [`p${askedPid}`];
            for (const cp of openClientPorts) lines.push(`n127.0.0.1:${rpcPort}->127.0.0.1:${cp}`);
            out = lines.join('\n') + '\n';
          }
        }
      }
      if (out) child.stdout.emit('data', Buffer.from(out, 'utf8'));
      child.emit('close', out || cmd === 'ps' ? 0 : 1);
    });
    return child;
  };

  // Seed store with ONLY account B (unimportedA is NOT in store!)
  const baseDir = path.join(root, 'mgr');
  const seedStore = createAntigravityManagerStore({ baseDir });
  const accB = seedStore.upsertAccount({ email: tokB.email }, tokB);
  assert.equal(seedStore.listAccounts().length, 1);

  let closeCalls = 0;
  let launchSeq = 0;
  const svc = createAntigravityManagerService({
    baseDir,
    nowMs: () => clockMs,
    fetch: async () => new Response(JSON.stringify({ groups: [] }), { status: 200 }),
    switcherDeps: {
      platform: 'linux',
      home: homeDir,
      geminiDir,
      env: { HOME: homeDir, XDG_CONFIG_HOME: xdgConfig },
      execFile: fakeKeyringExecFile,
      spawn: fakeSpawn,
      oauth: { ensureFreshToken: async (tok) => tok },
      fileCredentials,
      stateDb,
      deviceProfile,
      processManager: {
        ...processManager,
        listProcessesAsync: async () => getProcs(),
        listProcesses: () => getProcs(),
        isAntigravityRunning: (target) => target !== 'ide' && desktopState.mainPid > 0,
        getAntigravityExecutablePathAsync: async () => fakeMainBin,
        detectAntigravityVersionAsync: async () => '2.42.0',
        detectAntigravityVersion: () => '2.42.0',
        hasStdinBridgeLanguageServer: () => true,
        closeAntigravity: async () => {
          closeCalls += 1;
          desktopState = { ...desktopState, mainPid: 0, lsPid: 0 };
        },
        startAntigravity: () => {
          launchSeq += 1;
          const mainPid = 8200 + launchSeq * 10;
          if (nextRestartOutcome === 'needs_login') {
            desktopState = {
              mainPid,
              lsPid: mainPid + 1,
              startTime: 210000 + launchSeq * 100,
              hasValidAuth: false,
              email: '',
              sessionGeneration: String(launchSeq + 1)
            };
          } else if (nextRestartOutcome === 'restored_a') {
            desktopState = {
              mainPid,
              lsPid: mainPid + 1,
              startTime: 210000 + launchSeq * 100,
              hasValidAuth: true,
              email: unimportedA.email,
              sessionGeneration: String(launchSeq + 1)
            };
          } else if (nextRestartOutcome === 'grant_expired_a') {
            desktopState = {
              mainPid,
              lsPid: mainPid + 1,
              startTime: 210000 + launchSeq * 100,
              hasValidAuth: false,
              email: '',
              sessionGeneration: String(launchSeq + 1)
            };
          }
          return { pid: mainPid };
        }
      }
    }
  });
  t.after(() => svc.stop());

  // 1. Unknown pre-switch desktop identity (RPC unreachable while Classic process is running) -> backup_blocked, 0 closes/writes!
  desktopRpcReachable = false;
  const blockedRes = await svc.switchAccountTo(accB.id, 'classic');
  assert.equal(blockedRes.ok, false);
  assert.equal(blockedRes.status, 'backup_blocked');
  assert.equal(blockedRes.reasonCode, 'original_identity_unconfirmed');
  assert.equal(closeCalls, 0, 'unknown original identity must not close running Classic window');
  desktopRpcReachable = true;

  // 2. PATH 2 (Checklist Section VI): Unimported A -> switch to B fails with needs_login;
  // simulate closing and reopening Account Manager window (`getState()`), ensure ZERO sensitive leaks,
  // then click `restorePreviousAccount(opId)` -> restores A, `activeAccounts.classic === null`, pool does NOT add A!
  nextRestartOutcome = 'needs_login';
  const failToB = await svc.switchAccountTo(accB.id, 'classic');
  assert.equal(failToB.ok, false);
  assert.equal(failToB.status, 'needs_login');
  assert.equal(failToB.canReverify, true);
  assert.equal(failToB.canRestore, true);

  // Reopen Account Manager window: inspect getState() across process boundary
  const reopenedState = svc.getState();
  const serializedState = JSON.stringify(reopenedState);
  assert.equal(reopenedState.switchResult?.opId, failToB.opId);
  assert.equal(reopenedState.switchResult?.status, 'needs_login');
  assert.equal(reopenedState.switchResult?.canReverify, true);
  assert.equal(reopenedState.switchResult?.canRestore, true);
  assert.equal(reopenedState.switchResult?.willRestartOnRestore, true);
  assert.equal(serializedState.includes(unimportedA.email), false, 'raw unimported email must never cross getState()');
  assert.equal(serializedState.includes(unimportedA.refreshToken), false, 'refresh tokens must never cross getState()');
  assert.equal(serializedState.includes(tokB.refreshToken), false, 'target refresh tokens must never cross getState()');
  assert.equal(serializedState.includes(classicGlobalStorage), false, 'filesystem paths must never cross getState()');

  // Stale/mismatched opId must be rejected cleanly without wiping active restore context
  const staleTry = await svc.restorePreviousAccount('sw-999999');
  assert.equal(staleTry.ok, false);
  assert.equal(staleTry.status, 'expired');

  // User clicks Restore Previous Account with valid opId -> restores unimported A
  nextRestartOutcome = 'restored_a';
  const restoredRes = await svc.restorePreviousAccount(failToB.opId);
  assert.equal(restoredRes.ok, true);
  assert.equal(restoredRes.status, 'restored');
  assert.equal(restoredRes.restoredUnimported, true);
  assert.equal(restoredRes.restoredAccountId, null);

  const afterUnimportedRestore = svc.getState();
  assert.equal(afterUnimportedRestore.activeAccounts.classic, null, 'unimported A must clear Classic managed slot');
  assert.equal(afterUnimportedRestore.accounts.length, 1, 'restoring unimported A must NOT add A to account pool');
  assert.equal(afterUnimportedRestore.accounts[0].id, accB.id);
  assert.equal(afterUnimportedRestore.switchResult?.status, 'restored');
  assert.equal(afterUnimportedRestore.switchResult?.restoredUnimported, true);
  assert.equal(afterUnimportedRestore.switchResult?.canRestore, false);

  // Verify keyring, files, and state.vscdb were actually restored to unimported A
  assert.ok(String(keyringSecrets.get(keyring.UNIFIED_ACCOUNT) || '').includes(unimportedA.refreshToken));
  assert.equal(stateDb.extractOAuthStateFromDb(dbPath)?.refreshToken, unimportedA.refreshToken);

  // Snapshot was cleaned after restore: repeating restore returns expired
  const repeatRestore = await svc.restorePreviousAccount(failToB.opId);
  assert.equal(repeatRestore.ok, false);
  assert.equal(repeatRestore.status, 'expired');

  // 3. PATH 1 (Checklist Section VI): Switch A -> B fails with needs_login, user completes browser OAuth to B
  // in the retained Classic window, clicks reverifySwitch(opId) -> confirms B once, old restore is invalidated!
  nextRestartOutcome = 'needs_login';
  const failPath1 = await svc.switchAccountTo(accB.id, 'classic');
  assert.equal(failPath1.ok, false);
  assert.equal(failPath1.status, 'needs_login');

  // Simulate user completing Google OAuth in the retained Classic desktop window
  desktopState = {
    ...desktopState,
    hasValidAuth: true,
    email: tokB.email,
    sessionGeneration: '42'
  };

  // Concurrent lock guard: launching a second switch while reverify is running returns busy
  const reverifyPromise = svc.reverifySwitch(failPath1.opId);
  const concurrentSwitch = await svc.switchAccountTo(accB.id, 'classic');
  assert.equal(concurrentSwitch.ok, false);
  assert.equal(concurrentSwitch.status, 'busy');
  const reverifyRes = await reverifyPromise;
  assert.equal(reverifyRes.ok, true);
  assert.equal(reverifyRes.status, 'verified');
  assert.equal(reverifyRes.accountId, accB.id);

  const afterReverify = svc.getState();
  assert.equal(afterReverify.activeAccounts.classic, accB.id);
  assert.equal(afterReverify.switchResult?.status, 'verified');
  assert.equal(afterReverify.switchResult?.canRestore, false);
  assert.equal(afterReverify.switchResult?.canReverify, false);

  // Old restore button/request is now invalidated and cannot overwrite confirmed B!
  const invalidatedRestore = await svc.restorePreviousAccount(failPath1.opId);
  assert.equal(invalidatedRestore.ok, false);
  assert.equal(invalidatedRestore.status, 'expired');
  assert.equal(svc.getState().activeAccounts.classic, accB.id);

  // 4. Restore failure when original account A's OAuth grant has expired -> prompts official login & cleans snapshot
  await seedHostAsAccount(unimportedA);
  desktopState = {
    mainPid: 8900,
    lsPid: 8901,
    startTime: 290000,
    hasValidAuth: true,
    email: unimportedA.email,
    sessionGeneration: '50'
  };
  nextRestartOutcome = 'needs_login';
  const failBeforeExpiredGrant = await svc.switchAccountTo(accB.id, 'classic');
  assert.equal(failBeforeExpiredGrant.status, 'needs_login');

  nextRestartOutcome = 'grant_expired_a';
  const expiredGrantRestore = await svc.restorePreviousAccount(failBeforeExpiredGrant.opId);
  assert.equal(expiredGrantRestore.ok, false);
  assert.equal(expiredGrantRestore.status, 'restore_failed');
  assert.equal(expiredGrantRestore.reasonCode, 'original_grant_expired_needs_official_login');
  assert.equal(svc.getState().switchResult?.canRestore, false);

  // 5. stop() wipes any remaining switchResult and in-memory snapshot immediately
  svc.stop();
  assert.equal(svc.getState().switchResult, null);
});

test('v5.0.8 OAuth unified scopes, transient retries, dual-channel merge, refresh serialization, and compare-before-commit', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-v508-oauth-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  // 1. Unified 884 auth URL uses ONLY flexible-api without include_granted_scopes; legacy uses openid + include_granted_scopes=true
  const unifiedSession = await oauth.createOAuthLoginSession({ clientKey: oauth.BUILTIN_UNIFIED_CLIENT_KEY, timeoutMs: 2000 });
  const unifiedUrl = new URL(unifiedSession.authUrl);
  assert.equal(unifiedUrl.searchParams.get('scope'), oauth.FLEXIBLE_API_SCOPE);
  assert.equal(unifiedUrl.searchParams.get('include_granted_scopes'), null);
  unifiedSession.cancel();
  await unifiedSession.waitForResult().catch(() => {});

  const legacySession = await oauth.createOAuthLoginSession({ clientKey: oauth.BUILTIN_ENTERPRISE_CLIENT_KEY, timeoutMs: 2000 });
  const legacyUrl = new URL(legacySession.authUrl);
  assert.equal(legacyUrl.searchParams.get('include_granted_scopes'), 'true');
  assert.ok(String(legacyUrl.searchParams.get('scope') || '').includes('openid'));
  legacySession.cancel();
  await legacySession.waitForResult().catch(() => {});

  // 2. exchangeAuthorizationCode retries transient 503 up to 3 attempts
  let exchangeCalls = 0;
  const exchanged = await oauth.exchangeAuthorizationCode(
    {
      code: 'code-123',
      redirectUri: 'http://127.0.0.1:9999/callback',
      codeVerifier: 'verifier-1',
      clientKey: oauth.BUILTIN_UNIFIED_CLIENT_KEY
    },
    {
      retryDelayMs: 1,
      fetch: async (url) => {
        if (String(url).includes('/userinfo')) {
          return new Response(JSON.stringify({ email: 'unified@example.test', name: 'Unified User' }), { status: 200 });
        }
        exchangeCalls += 1;
        if (exchangeCalls < 3) {
          return new Response('service unavailable', { status: 503 });
        }
        return new Response(JSON.stringify({
          access_token: 'ya29.unified-exchanged',
          refresh_token: '1//unified-rt',
          expires_in: 3600
        }), { status: 200 });
      }
    }
  );
  assert.equal(exchangeCalls, 3);
  assert.equal(exchanged.token.accessToken, 'ya29.unified-exchanged');
  assert.equal(exchanged.token.oauthClientKey, oauth.BUILTIN_UNIFIED_CLIENT_KEY);

  // 3. refreshAccessToken performs a single retry confirmation on transient invalid_grant
  let invalidGrantCalls = 0;
  const confirmedRefresh = await oauth.refreshAccessToken('1//flaky-rt', oauth.BUILTIN_UNIFIED_CLIENT_KEY, {
    retryDelayMs: 1,
    fetch: async () => {
      invalidGrantCalls += 1;
      if (invalidGrantCalls === 1) {
        return new Response(JSON.stringify({ error: 'invalid_grant', error_description: 'Transient' }), { status: 400 });
      }
      return new Response(JSON.stringify({ access_token: 'ya29.recovered', expires_in: 3600 }), { status: 200 });
    }
  });
  assert.equal(invalidGrantCalls, 2);
  assert.equal(confirmedRefresh.accessToken, 'ya29.recovered');

  // 4. store.upsertAccount merges coexisting Legacy + Unified channels without clobbering, exposes sanitized oauthChannels,
  //    and findAccountByRefreshToken matches both channels
  const store = createAntigravityManagerStore({ baseDir: dir });
  const expSoon = 1000;
  const first = store.upsertAccount(
    { email: 'dual@example.test', name: 'Dual User' },
    {
      accessToken: 'ya29.legacy-1',
      refreshToken: '1//legacy-rt',
      expiryTimestamp: expSoon,
      oauthClientKey: oauth.BUILTIN_ENTERPRISE_CLIENT_KEY
    }
  );
  assert.deepEqual(first.oauthChannels, ['antigravity_enterprise']);

  const merged = store.upsertAccount(
    { email: 'dual@example.test' },
    {
      accessToken: 'ya29.unified-1',
      refreshToken: '1//unified-rt',
      expiryTimestamp: expSoon,
      oauthClientKey: oauth.BUILTIN_UNIFIED_CLIENT_KEY
    }
  );
  assert.equal(merged.id, first.id);
  assert.deepEqual(merged.oauthChannels, ['antigravity_enterprise', 'antigravity_unified']);
  assert.equal(store.findAccountByRefreshToken('1//legacy-rt')?.id, first.id);
  assert.equal(store.findAccountByRefreshToken('1//unified-rt')?.id, first.id);
  assert.equal(store.getStateForRenderer().accounts[0].oauthChannels.join(','), 'antigravity_enterprise,antigravity_unified');
  assert.equal(store.getStateForRenderer().accounts[0].channelTokens, undefined, 'renderer state must never expose raw channel tokens');

  // 5. refreshChannels deduplicates same-grant slots and respects classicChannel projection without overriding GCP TOS
  let exchangeCount = 0;
  const deduped = await oauth.refreshChannels(
    {
      accessToken: 'ya29.old',
      refreshToken: '1//shared-rt',
      expiryTimestamp: 1,
      oauthClientKey: oauth.BUILTIN_UNIFIED_CLIENT_KEY,
      channelTokens: {
        [oauth.BUILTIN_UNIFIED_CLIENT_KEY]: { accessToken: 'ya29.old', refreshToken: '1//shared-rt', expiryTimestamp: 1, expiresIn: 3599, tokenType: 'Bearer', isGcpTos: false, idToken: '' },
        [oauth.BUILTIN_GCP_CLIENT_KEY]: { accessToken: 'ya29.old', refreshToken: '1//shared-rt', expiryTimestamp: 1, expiresIn: 3599, tokenType: 'Bearer', isGcpTos: false, idToken: '' }
      }
    },
    oauth.RefreshScope.quota,
    async () => {
      exchangeCount += 1;
      return { accessToken: 'ya29.new-shared', refreshToken: '1//shared-rt-rotated', expiresIn: 3600, oauthClientKey: oauth.BUILTIN_UNIFIED_CLIENT_KEY };
    },
    { nowSec: () => 5000 }
  );
  assert.equal(exchangeCount, 1, 'compatible same-grant slots must refresh only once');
  assert.equal(deduped.refreshToken, '1//shared-rt-rotated');
  assert.equal(deduped.channelTokens[oauth.BUILTIN_GCP_CLIENT_KEY].refreshToken, '1//shared-rt-rotated');

  const gcpProjected = oauth.classicChannel({
    oauthClientKey: oauth.BUILTIN_GCP_CLIENT_KEY,
    isGcpTos: true,
    refreshToken: '1//gcp-rt',
    channelTokens: {
      [oauth.BUILTIN_ENTERPRISE_CLIENT_KEY]: { refreshToken: '1//legacy-rt', isGcpTos: false }
    }
  }, false);
  assert.equal(gcpProjected, null, 'classicChannel must never replace a GCP TOS project grant');

  // 6. refreshAccountTokenSerialized compare-before-commit protects concurrent re-authorization
  let releaseFirstRefresh;
  const firstRefreshStarted = new Promise((resolve) => {
    releaseFirstRefresh = resolve;
  });
  let unblockRefresh;
  const waitGate = new Promise((resolve) => {
    unblockRefresh = resolve;
  });
  const pendingRefresh = store.refreshAccountTokenSerialized(first.id, oauth.RefreshScope.primary(), {
    nowSec: () => 5000,
    fetch: async () => {
      releaseFirstRefresh();
      await waitGate;
      return new Response(JSON.stringify({ access_token: 'ya29.stale-refresh', expires_in: 3600 }), { status: 200 });
    }
  });
  await firstRefreshStarted;
  // Simulate user re-authorizing with a brand-new refresh token while refresh is in flight
  store.upsertAccount(
    { email: 'dual@example.test' },
    {
      accessToken: 'ya29.fresh-reauth',
      refreshToken: '1//brand-new-reauth-rt',
      expiryTimestamp: 999999,
      oauthClientKey: oauth.BUILTIN_UNIFIED_CLIENT_KEY
    }
  );
  unblockRefresh();
  await assert.rejects(pendingRefresh, /Account changed during OAuth refresh/);
  assert.equal(store.getAccountToken(first.id)?.refreshToken, '1//brand-new-reauth-rt', 'compare-before-commit must preserve concurrent re-authorization');
});

test('service switchAccountTo and switchBestAccount return structured-cloneable IPC results without launchHandle functions', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-ipc-clone-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const homeDir = path.join(dir, 'home');
  const geminiDir = path.join(homeDir, '.gemini');
  fs.mkdirSync(geminiDir, { recursive: true });
  const baseDir = path.join(dir, 'mgr');
  const store = createAntigravityManagerStore({ baseDir });
  const exp = Math.floor(Date.now() / 1000) + 7200;
  const accA = store.upsertAccount({
    email: 'clone-a@example.test',
    quota: { models: [{ name: 'gemini-3-pro-high', percentage: 10 }] }
  }, {
    email: 'clone-a@example.test',
    accessToken: 'ya29.clone-a',
    refreshToken: '1//clone-a',
    expiryTimestamp: exp,
    oauthClientKey: oauth.BUILTIN_UNIFIED_CLIENT_KEY
  });
  const accB = store.upsertAccount({
    email: 'clone-b@example.test',
    quota: { models: [{ name: 'gemini-3-pro-high', percentage: 95 }] }
  }, {
    email: 'clone-b@example.test',
    accessToken: 'ya29.clone-b',
    refreshToken: '1//clone-b',
    expiryTimestamp: exp,
    oauthClientKey: oauth.BUILTIN_UNIFIED_CLIENT_KEY
  });
  store.setActiveAccount('classic', accA.id);

  let currentEmail = 'clone-a@example.test';
  let unifiedRaw = null;
  let ordinaryRaw = null;
  const fakeExe = '/opt/Antigravity/antigravity-app';
  const runningProcs = () => [{ pid: 4100, ppid: 1, startTime: 100, name: 'antigravity-app', exePath: fakeExe, argv0: fakeExe, args: fakeExe }];

  const svc = createAntigravityManagerService({
    baseDir,
    desktopIdentity: {
      inspectCurrent: async () => ({
        status: 'logged_in',
        email: currentEmail,
        instance: { mainPid: 4100, mainStartTime: 100, lsPid: 4101, lsStartTime: 101 }
      }),
      waitForTarget: async ({ expectedEmail }) => {
        currentEmail = expectedEmail;
        return {
          status: 'verified',
          email: expectedEmail,
          instance: { mainPid: 4200, mainStartTime: 200, lsPid: 4201, lsStartTime: 201 }
        };
      }
    },
    switcherDeps: {
      platform: 'linux',
      home: homeDir,
      geminiDir,
      env: { HOME: homeDir },
      oauth: {
        ensureFreshToken: async (tok) => tok,
        refreshTokenForScope: async (tok) => tok
      },
      keyring: {
        DEFAULT_ACCOUNT: 'antigravity',
        UNIFIED_ACCOUNT: 'antigravity-unified',
        readRawSystemKeyringDetailedAsync: async ({ account }) => {
          const raw = account === 'antigravity-unified' ? unifiedRaw : ordinaryRaw;
          return raw ? { status: 'found', raw } : { status: 'not_found', raw: null };
        },
        syncUnifiedSessionAsync: async (tok) => {
          unifiedRaw = JSON.stringify({ token: { refresh_token: tok.refreshToken }, unified: true });
          return { updated: true, activated: true, created: true, markerCreated: true, status: 'created' };
        },
        writeToSystemKeyringAsync: async (tok) => {
          ordinaryRaw = JSON.stringify({ token: { refresh_token: tok.refreshToken } });
        },
        readFromSystemKeyringAsync: async () => (ordinaryRaw ? { refreshToken: JSON.parse(ordinaryRaw).token.refresh_token, email: currentEmail } : null)
      },
      fileCredentials: {
        resolveGeminiDir: () => geminiDir,
        hasUnifiedSessionMarkerAsync: async () => false,
        writeFileCredentialsAsync: async () => ({ ok: true, writtenTargets: [] })
      },
      deviceProfile: {
        getStoragePath: () => '',
        getAppStorageCandidatePaths: () => [],
        readDeviceProfileAsync: async () => null,
        writeDeviceProfileAsync: async () => {},
        syncClassicAppStorageOnboardingAsync: async () => 0,
        generateDeviceProfile: () => ({ machineId: 'm', macMachineId: 'mm', devDeviceId: 'd', sqmId: '{S}' })
      },
      stateDb: {
        getDbPath: () => '',
        snapshotManagedStateDbRows: () => ({ status: 'absent', rows: new Map() }),
        injectTokenToDbAsync: async () => {}
      },
      processManager: {
        listProcessesAsync: async () => runningProcs(),
        listProcesses: () => runningProcs(),
        isAntigravityRunning: (target) => target !== 'ide',
        isAntigravityUpdaterRunning: () => false,
        getAntigravityExecutablePathAsync: async () => fakeExe,
        detectAntigravityVersionAsync: async () => '2.43.1',
        compareSemver: (a, b) => (a === b ? 0 : 1),
        getArgsFromRunningProcess: () => [],
        getUserDataDirFromProcess: () => null,
        hasStdinBridgeLanguageServer: () => false,
        describeDesktopInstances: () => ({ instances: [{ mainPid: 4100, mainStartTime: 100, exePath: fakeExe, userDataDir: null }] }),
        closeAntigravity: async () => {},
        // Returns real closure methods matching processManager.startAntigravity's launchHandle
        startAntigravity: () => ({
          pid: 4200,
          exePath: fakeExe,
          args: [],
          userDataDir: null,
          launchedAtMs: Date.now(),
          getSpawnError: () => null,
          getExitInfo: () => null
        })
      }
    }
  });
  t.after(() => svc.stop());

  const res = await svc.switchAccountTo(accB.id, 'classic');
  assert.equal(res.ok, true);
  assert.equal(res.status, 'verified');
  assert.equal(res.target, 'classic');
  assert.equal(res.mode, 'restart');
  assert.equal(res.accountId, accB.id);
  assert.equal('launchHandle' in res, false, 'switchAccountTo must never expose non-cloneable launchHandle across IPC');
  assert.deepEqual(structuredClone(res), res);

  const bestRes = await svc.switchBestAccount('classic');
  assert.equal(bestRes.ok, true);
  assert.equal('launchHandle' in bestRes, false);
  assert.deepEqual(structuredClone(bestRes), bestRes);
  assert.deepEqual(structuredClone(svc.getState()), svc.getState());
});
