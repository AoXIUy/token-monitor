'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createAntigravityManagerStore } = require('../src/electron/antigravityManager/store');
const importExport = require('../src/electron/antigravityManager/importExport');

test('parseImportEntriesFromString supports Antigravity-Manager JSON and raw 1// tokens', () => {
  const fromJson = importExport.parseImportEntriesFromString(JSON.stringify([
    { email: 'Alice@Example.com', refresh_token: '1//token-a' },
    { email: 'bad', refresh_token: 'not-a-refresh-token' },
    { email: 'Bob@Example.com', refreshToken: '1//token-b' },
    { email: 'dup@example.com', refresh_token: '1//token-a' }
  ]));
  assert.deepEqual(fromJson, [
    { email: 'alice@example.com', refreshToken: '1//token-a' },
    { email: 'bob@example.com', refreshToken: '1//token-b' }
  ]);

  const fromText = importExport.parseImportEntriesFromString('1//raw-1\n1//raw-2,1//raw-1');
  assert.deepEqual(fromText, [
    { refreshToken: '1//raw-1' },
    { refreshToken: '1//raw-2' }
  ]);
});

test('importFromManagerDataDir imports ~/.antigravity_tools format, exports JSON, and strips tokens from renderer state', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-io-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const dataDir = path.join(dir, 'antigravity_tools');
  const accountsDir = path.join(dataDir, 'accounts');
  fs.mkdirSync(accountsDir, { recursive: true });

  fs.writeFileSync(path.join(dataDir, 'accounts.json'), JSON.stringify({
    current_account_id: 'rust-id-1',
    current_agy_account_id: 'rust-id-2',
    accounts: [{ id: 'rust-id-1' }, { id: 'rust-id-2' }]
  }));

  fs.writeFileSync(path.join(accountsDir, 'rust-id-1.json'), JSON.stringify({
    email: 'alice@example.com',
    name: 'Alice Ultra',
    token: {
      access_token: 'ya29.secret-alice',
      refresh_token: '1//secret-alice',
      expires_in: 3599,
      expiry_timestamp: 1763942400
    },
    device_profile: {
      machine_id: 'auth0|user_abc',
      mac_machine_id: 'mac-uuid',
      dev_device_id: 'dev-uuid',
      sqm_id: '{SQM}'
    },
    quota: {
      subscription_tier: 'ULTRA',
      models: [
        { name: 'claude-sonnet-4-6', percentage: 90, reset_time: '2026-11-23T15:00:00Z' }
      ]
    }
  }));

  fs.writeFileSync(path.join(accountsDir, 'rust-id-2.json'), JSON.stringify({
    email: 'bob@example.com',
    token: {
      access_token: 'ya29.secret-bob',
      refresh_token: '1//secret-bob'
    },
    quota: { subscription_tier: 'PRO', models: [] }
  }));

  const store = createAntigravityManagerStore({ baseDir: path.join(dir, 'store') });
  const res = importExport.importFromManagerDataDir(dataDir, { store });
  assert.equal(res.imported, 2);
  assert.equal(res.skipped, 0);

  const rendererState = store.getStateForRenderer();
  assert.equal(rendererState.accounts.length, 2);
  const serializedRenderer = JSON.stringify(rendererState);
  assert.equal(serializedRenderer.includes('1//secret-alice'), false);
  assert.equal(serializedRenderer.includes('ya29.secret-alice'), false);
  const alice = rendererState.accounts.find((a) => a.email === 'alice@example.com');
  const bob = rendererState.accounts.find((a) => a.email === 'bob@example.com');
  assert.equal(rendererState.activeAccounts.classic, alice.id);
  assert.equal(rendererState.activeAccounts.agy, bob.id);
  assert.equal(alice.subscriptionTier, 'ULTRA');
  assert.equal(alice.hasDeviceProfile, true);

  const exported = importExport.exportAccountsToJson(store, [alice.id]);
  assert.deepEqual(exported, [
    { email: 'alice@example.com', refresh_token: '1//secret-alice' }
  ]);
});

test('importExport rejects path traversal, normalizes Rust quota timestamps, preserves rotated refresh tokens, and recovers disabled accounts', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-io-sec-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  // Outside secret file that path traversal must NEVER read
  const outsideFile = path.join(dir, 'outside.json');
  fs.writeFileSync(outsideFile, JSON.stringify({
    email: 'escape@example.com',
    token: { refresh_token: '1//escaped-secret' }
  }));

  const dataDir = path.join(dir, 'data_dir');
  const accountsDir = path.join(dataDir, 'accounts');
  fs.mkdirSync(accountsDir, { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'accounts.json'), JSON.stringify({
    accounts: [{ id: '../../outside' }, { id: 'valid-1' }]
  }));
  fs.writeFileSync(path.join(accountsDir, 'valid-1.json'), JSON.stringify({
    email: 'ok@example.com',
    token: { refresh_token: '1//valid-rt' },
    quota: {
      last_updated: 1763942400,
      quota_groups: [{ display_name: 'Gemini', buckets: [{ bucket_id: '5h', remaining_fraction: 1.5 }] }],
      models: []
    }
  }));

  const store = createAntigravityManagerStore({ baseDir: path.join(dir, 'store') });
  const dirRes = importExport.importFromManagerDataDir(dataDir, { store });
  assert.equal(dirRes.imported, 1);
  assert.equal(store.findAccountByEmail('escape@example.com'), null);
  const okAcc = store.findAccountByEmail('ok@example.com');
  assert.equal(okAcc.quota.lastUpdatedAt, 1763942400 * 1000);
  assert.equal(okAcc.quota.groups[0].buckets[0].remainingFraction, 1);

  // V1 import rejects backup_file escaping v1Dir
  const v1Dir = path.join(dir, 'v1');
  fs.mkdirSync(v1Dir, { recursive: true });
  fs.writeFileSync(path.join(v1Dir, 'accounts.json'), JSON.stringify({
    accounts: {
      evil: { email: 'escape@example.com', backup_file: outsideFile }
    }
  }));
  const v1Res = await importExport.importFromV1Dir(v1Dir, {
    store,
    oauth: {
      refreshAccessToken: async () => { throw new Error('should not be called'); },
      fetchUserInfo: async () => { throw new Error('should not be called'); }
    }
  });
  assert.equal(v1Res.total, 0);

  // Re-importing a previously invalid_grant-disabled account keeps saved name, clears disabled, and stores rotated refresh token
  store.upsertAccount({
    email: 'recover@example.com',
    name: 'Saved Display Name',
    disabled: true,
    disabledReason: 'invalid_grant',
    disabledAt: 1763942000
  }, { accessToken: 'ya29.old', refreshToken: '1//old-rt', expiryTimestamp: 100 });

  const recovered = await importExport.importSingleRefreshToken(
    { refreshToken: '1//input-rt' },
    {
      store,
      oauth: {
        BUILTIN_GCP_CLIENT_KEY: 'antigravity_gcp',
        refreshAccessToken: async () => ({
          accessToken: 'ya29.new',
          refreshToken: '1//rotated-rt',
          expiresIn: 3600,
          expiryTimestamp: 1800000000,
          idToken: '',
          oauthClientKey: 'antigravity_enterprise'
        }),
        fetchUserInfo: async () => ({ email: 'recover@example.com', name: '' })
      }
    }
  );
  assert.equal(recovered.name, 'Saved Display Name');
  assert.equal(recovered.disabled, false);
  assert.equal(recovered.disabledReason, '');
  assert.equal(recovered.disabledAt, null);
  assert.equal(store.getAccountToken(recovered.id).refreshToken, '1//rotated-rt');

  // Mixed JSON array with raw token strings & non-email names
  const mixed = importExport.parseImportEntriesFromString(JSON.stringify([
    { name: 'Not An Email', refresh_token: '1//mixed-1' },
    '1//mixed-2'
  ]));
  assert.deepEqual(mixed, [
    { refreshToken: '1//mixed-1' },
    { refreshToken: '1//mixed-2' }
  ]);
});

test('fileCredentials strips leading UTF-8 BOM when reading local credential files (sync and async)', async (t) => {
  const fileCredentials = require('../src/electron/antigravityManager/fileCredentials');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-fc-bom-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  fs.mkdirSync(path.join(dir, 'antigravity-acp'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'jetski-standalone-oauth-token'),
    `\uFEFF${JSON.stringify({ token: { refresh_token: '1//bom-standalone' }, id_token_email: 'BomUser@Example.com' })}`,
    'utf8'
  );
  fs.writeFileSync(
    path.join(dir, 'antigravity-acp', 'acp_token.json'),
    `\uFEFF${JSON.stringify({ refresh_token: '1//bom-acp', email: 'acp@example.com', project_id: 'proj-bom' })}`,
    'utf8'
  );

  const expected = [
    { source: 'standalone-file', refreshToken: '1//bom-standalone', email: 'bomuser@example.com', projectId: '' },
    { source: 'acp-file', refreshToken: '1//bom-acp', email: 'acp@example.com', projectId: 'proj-bom' }
  ];
  assert.deepEqual(fileCredentials.readLocalCredentialFiles({ geminiDir: dir }), expected);
  assert.deepEqual(await fileCredentials.readLocalCredentialFilesAsync({ geminiDir: dir }), expected);
});

test('scanAndImportLocalAccounts aggregates keyring, stateDb, and fileCredentials and isolates per-source failures', async (t) => {
  const stateDb = require('../src/electron/antigravityManager/stateDb');
  const fileCredentials = require('../src/electron/antigravityManager/fileCredentials');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-scan-local-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const dbPath = path.join(dir, 'state.vscdb');
  stateDb.injectTokenToDb(dbPath, {
    accessToken: 'ya29.db',
    refreshToken: '1//db-rt',
    expiry: 1800000000,
    email: 'db@example.com',
    isGcpTos: true,
    projectId: 'proj-db'
  }, { createBackup: false });

  const geminiDir = path.join(dir, '.gemini');
  fs.mkdirSync(geminiDir, { recursive: true });
  fs.writeFileSync(
    path.join(geminiDir, 'jetski-standalone-oauth-token'),
    `\uFEFF${JSON.stringify({ token: { refresh_token: '1//file-rt' }, id_token_email: 'file@example.com' })}`,
    'utf8'
  );

  const mockOAuth = {
    BUILTIN_GCP_CLIENT_KEY: 'antigravity_gcp',
    refreshAccessToken: async (rt) => ({
      accessToken: `ya29.${rt}`,
      refreshToken: rt,
      expiresIn: 3600,
      expiryTimestamp: 1800000000,
      idToken: '',
      oauthClientKey: 'antigravity_enterprise'
    }),
    fetchUserInfo: async (accessToken) => {
      const tag = accessToken.replace('ya29.1//', '');
      return { email: `${tag}@example.com`, name: tag };
    }
  };

  // 1. Multi-source scan deduplicates shared tokens and uses async readers when available
  const store1 = createAntigravityManagerStore({ baseDir: path.join(dir, 'store1') });
  let usedAsyncKeyring = false;
  const fullRes = await importExport.scanAndImportLocalAccounts({
    store: store1,
    oauth: mockOAuth,
    geminiDir,
    keyring: {
      DEFAULT_ACCOUNT: 'antigravity',
      ACP_ACCOUNT: 'antigravity-acp',
      readFromSystemKeyringAsync: async ({ account }) => {
        usedAsyncKeyring = true;
        if (account === 'antigravity') return { refreshToken: '1//kr-rt', email: 'kr@example.com' };
        return { refreshToken: '1//db-rt', email: 'dup@example.com' };
      }
    },
    stateDb: {
      getAllAntigravityDbPaths: () => [dbPath, path.join(dir, 'missing.vscdb')],
      extractOAuthStateFromDb: (p, d) => stateDb.extractOAuthStateFromDb(p, d)
    },
    fileCredentials
  });
  assert.equal(usedAsyncKeyring, true);
  assert.equal(fullRes.total, 3);
  assert.equal(fullRes.success, 3);
  assert.equal(fullRes.failed, 0);
  const emails1 = store1.listAccounts().map((a) => a.email).sort();
  assert.deepEqual(emails1, ['db-rt@example.com', 'file-rt@example.com', 'kr-rt@example.com']);

  // 2. Per-source error isolation: throwing keyring does not prevent stateDb + fileCredentials import
  const store2 = createAntigravityManagerStore({ baseDir: path.join(dir, 'store2') });
  const isolatedRes = await importExport.scanAndImportLocalAccounts({
    store: store2,
    oauth: mockOAuth,
    geminiDir,
    keyring: {
      DEFAULT_ACCOUNT: 'antigravity',
      ACP_ACCOUNT: 'antigravity-acp',
      readFromSystemKeyring: () => { throw new Error('keyring unavailable'); }
    },
    stateDb: {
      getAllAntigravityDbPaths: () => [dbPath],
      extractOAuthStateFromDb: (p, d) => stateDb.extractOAuthStateFromDb(p, d)
    },
    fileCredentials
  });
  assert.equal(isolatedRes.total, 2);
  assert.equal(isolatedRes.success, 2);
  assert.deepEqual(store2.listAccounts().map((a) => a.email).sort(), ['db-rt@example.com', 'file-rt@example.com']);

  // 3. Throwing DB path discovery and throwing fileCredentials still allow keyring accounts through
  const store3 = createAntigravityManagerStore({ baseDir: path.join(dir, 'store3') });
  const isolatedRes2 = await importExport.scanAndImportLocalAccounts({
    store: store3,
    oauth: mockOAuth,
    keyring: {
      DEFAULT_ACCOUNT: 'antigravity',
      ACP_ACCOUNT: 'antigravity-acp',
      readFromSystemKeyring: ({ account }) => (account === 'antigravity' ? { refreshToken: '1//only-kr', email: 'only@example.com' } : null)
    },
    stateDb: {
      getAllAntigravityDbPaths: () => { throw new Error('db root failed'); },
      extractOAuthStateFromDb: () => { throw new Error('should not be called'); }
    },
    fileCredentials: {
      readLocalCredentialFilesAsync: async () => { throw new Error('fs failed'); }
    }
  });
  assert.equal(isolatedRes2.total, 1);
  assert.equal(isolatedRes2.success, 1);
  assert.deepEqual(store3.listAccounts().map((a) => a.email), ['only-kr@example.com']);
});

test('importFromManagerDataDir preserves v5.0.6 last_ban_probed_at cooldown timestamp', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-imp-v506-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const dataDir = path.join(dir, 'tools');
  fs.mkdirSync(path.join(dataDir, 'accounts'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'accounts.json'), JSON.stringify({
    accounts: [{ id: 'acc-probed' }]
  }));
  fs.writeFileSync(path.join(dataDir, 'accounts', 'acc-probed.json'), JSON.stringify({
    email: 'probed@example.com',
    last_ban_probed_at: 1_795_500_000,
    token: { access_token: 'ya29.p', refresh_token: '1//p', expiry_timestamp: 1_800_000_000 }
  }));

  const store = createAntigravityManagerStore({ baseDir: path.join(dir, 'store') });
  const res = importExport.importFromManagerDataDir(dataDir, { store });
  assert.equal(res.imported, 1);
  assert.equal(store.listAccounts()[0].lastBanProbedAt, 1_795_500_000);
});

test('fileCredentials expands GEMINI_HOME tilde, filters non-Antigravity oauth_creds.json, and reads backups/base64', async (t) => {
  const fileCredentials = require('../src/electron/antigravityManager/fileCredentials');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-fc-ext-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  // 1. GEMINI_HOME tilde expansion on Linux and Windows
  assert.equal(
    fileCredentials.resolveGeminiDir({ GEMINI_HOME: '~/.custom-gemini' }, '/home/alice', 'linux'),
    '/home/alice/.custom-gemini'
  );
  assert.equal(
    fileCredentials.resolveGeminiDir({ GEMINI_HOME: '~\\.custom-gemini' }, 'C:\\Users\\Alice', 'win32'),
    'C:\\Users\\Alice\\.custom-gemini'
  );

  // 2. Gemini CLI oauth_creds.json (no aicode scope) is skipped; backup & go-keyring-base64 files are discovered
  const gemDir = path.join(dir, '.gemini');
  fs.mkdirSync(path.join(gemDir, 'antigravity-cli'), { recursive: true });
  fs.mkdirSync(path.join(gemDir, 'antigravity-acp'), { recursive: true });
  fs.writeFileSync(path.join(gemDir, 'oauth_creds.json'), JSON.stringify({
    refresh_token: '1//gemini-cli-not-ag',
    scope: 'https://www.googleapis.com/auth/cloud-platform https://www.googleapis.com/auth/userinfo.email'
  }));
  const b64Payload = `go-keyring-base64:${Buffer.from(JSON.stringify({
    token: { refresh_token: '1//cli-bak-rt' },
    id_token_email: 'bak@example.com'
  }), 'utf8').toString('base64')}`;
  fs.writeFileSync(path.join(gemDir, 'antigravity-cli', 'antigravity-oauth-token.antigravity.bak'), b64Payload);
  fs.writeFileSync(path.join(gemDir, 'antigravity-acp', 'acp_token.json.bak'), JSON.stringify({
    refresh_token: '1//acp-bak-rt',
    project_id: 'proj-acp-bak'
  }));

  const entries = await fileCredentials.readLocalCredentialFilesAsync({ geminiDir: gemDir });
  assert.equal(entries.some((e) => e.refreshToken === '1//gemini-cli-not-ag'), false, 'Gemini CLI oauth_creds.json must be skipped');
  assert.deepEqual(entries, [
    { source: 'cli-backup-antigravity', refreshToken: '1//cli-bak-rt', email: 'bak@example.com', projectId: '' },
    { source: 'acp-backup', refreshToken: '1//acp-bak-rt', email: '', projectId: 'proj-acp-bak' }
  ]);
});

test('scanAndImportLocalAccounts supports 2.40+ unified keyring, Linux secret-tool short-circuit, running user-data-dir, Windows WSL, stale backup tolerance, and id_token fallback', async (t) => {
  const stateDb = require('../src/electron/antigravityManager/stateDb');
  const fileCredentials = require('../src/electron/antigravityManager/fileCredentials');
  const keyring = require('../src/electron/antigravityManager/keyring');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-scan-wl-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  // 1. Unified 2.40+ keyring wins over stale backup for same email, and stale unrelated backup invalid_grant does not fail import
  const gemDir = path.join(dir, '.gemini');
  fs.mkdirSync(path.join(gemDir, 'antigravity-cli'), { recursive: true });
  fs.writeFileSync(path.join(gemDir, 'antigravity-cli', 'antigravity-oauth-token.bak'), JSON.stringify({
    token: { refresh_token: '1//stale-same-email' },
    id_token_email: 'unified@example.com'
  }));
  fs.writeFileSync(path.join(gemDir, 'antigravity-cli', 'antigravity-oauth-token.antigravity.bak'), JSON.stringify({
    token: { refresh_token: '1//revoked-backup-rt' }
  }));

  const store1 = createAntigravityManagerStore({ baseDir: path.join(dir, 'store1') });
  const refreshedRts = [];
  const jwtPayload = Buffer.from(JSON.stringify({ email: 'unified@example.com', name: 'Unified User' }), 'utf8').toString('base64url');
  const fakeIdToken = `eyJhbGciOiJub25lIn0.${jwtPayload}.sig`;

  const res1 = await importExport.scanAndImportLocalAccounts({
    store: store1,
    geminiDir: gemDir,
    keyring: {
      UNIFIED_ACCOUNT: keyring.UNIFIED_ACCOUNT,
      DEFAULT_ACCOUNT: keyring.DEFAULT_ACCOUNT,
      ACP_ACCOUNT: keyring.ACP_ACCOUNT,
      readRawSystemKeyringDetailedAsync: async ({ account }) => {
        if (account === 'antigravity-unified') {
          return {
            status: 'found',
            raw: JSON.stringify({
              token: { refresh_token: '1//fresh-unified-rt' },
              unified: true,
              id_token_email: 'unified@example.com'
            })
          };
        }
        return { status: 'not_found', raw: null };
      }
    },
    stateDb: { getAllAntigravityDbPaths: () => [] },
    fileCredentials,
    oauth: {
      BUILTIN_GCP_CLIENT_KEY: 'antigravity_gcp',
      refreshAccessToken: async (rt) => {
        refreshedRts.push(rt);
        if (rt === '1//revoked-backup-rt') {
          const err = new Error('Google OAuth refresh failed: Token has been expired or revoked.');
          /** @type {any} */ (err).oauthError = 'invalid_grant';
          throw err;
        }
        return {
          accessToken: `ya29.${rt}`,
          refreshToken: rt,
          expiresIn: 3600,
          expiryTimestamp: 1800000000,
          idToken: fakeIdToken,
          oauthClientKey: 'antigravity_enterprise'
        };
      },
      fetchUserInfo: async () => {
        // Exercise JWT id_token fallback when userinfo endpoint fails
        throw new Error('HTTP 403 insufficient scope');
      }
    }
  });
  assert.equal(res1.success, 1);
  assert.equal(res1.failed, 0);
  assert.equal(refreshedRts.includes('1//stale-same-email'), false, 'must skip stale backup token for already-imported email');
  const savedUnified = store1.findAccountByEmail('unified@example.com');
  assert.ok(savedUnified);
  assert.equal(savedUnified.name, 'Unified User');
  assert.equal(store1.getAccountToken(savedUnified.id).refreshToken, '1//fresh-unified-rt');

  // 2. Linux missing secret-tool short-circuits after first call, records diagnostic warning, and still discovers running --user-data-dir DB
  const customProfileDir = path.join(dir, 'custom-profile');
  const customDbPath = path.join(customProfileDir, 'User', 'globalStorage', 'state.vscdb');
  stateDb.injectTokenToDb(customDbPath, {
    accessToken: 'ya29.custom',
    refreshToken: '1//custom-profile-rt',
    expiry: 1800000000,
    email: 'custom@example.com',
    isGcpTos: false
  }, { createBackup: false });

  let keyringProbeCount = 0;
  const store2 = createAntigravityManagerStore({ baseDir: path.join(dir, 'store2') });
  const res2 = await importExport.scanAndImportLocalAccounts({
    store: store2,
    platform: 'linux',
    home: path.join(dir, 'empty-home'),
    keyring: {
      UNIFIED_ACCOUNT: keyring.UNIFIED_ACCOUNT,
      DEFAULT_ACCOUNT: keyring.DEFAULT_ACCOUNT,
      ACP_ACCOUNT: keyring.ACP_ACCOUNT,
      readRawSystemKeyringDetailedAsync: async () => {
        keyringProbeCount += 1;
        return { status: 'unavailable', raw: null, code: 'ENOENT', reason: "Linux Secret Service utility 'secret-tool' not found" };
      }
    },
    processManager: {
      listProcessesAsync: async () => [{
        pid: 4242,
        name: 'antigravity-ide',
        exePath: '/opt/Antigravity IDE/antigravity-ide',
        argv0: '/opt/Antigravity IDE/antigravity-ide',
        args: `/opt/Antigravity IDE/antigravity-ide --user-data-dir="${customProfileDir}"`
      }],
      getUserDataDirFromProcess: (target) => (target === 'ide' ? customProfileDir : null),
      getMainRunningInstances: () => []
    },
    stateDb,
    fileCredentials: { readLocalCredentialFilesAsync: async () => [] },
    oauth: {
      BUILTIN_GCP_CLIENT_KEY: 'antigravity_gcp',
      refreshAccessToken: async (rt) => ({
        accessToken: `ya29.${rt}`,
        refreshToken: rt,
        expiresIn: 3600,
        expiryTimestamp: 1800000000,
        idToken: '',
        oauthClientKey: 'antigravity_enterprise'
      }),
      fetchUserInfo: async () => ({ email: 'custom@example.com', name: 'Custom' })
    }
  });
  assert.equal(keyringProbeCount, 1, 'unavailable secret-tool must short-circuit remaining keyring probes');
  assert.equal(res2.success, 1);
  assert.ok(res2.warnings.some((w) => w.includes('secret-tool')));

  // 3. Windows scan discovers accounts from running WSL distro `.gemini`
  const store3 = createAntigravityManagerStore({ baseDir: path.join(dir, 'store3') });
  const wslGemDir = path.join(dir, 'wsl-home-gemini');
  fs.mkdirSync(path.join(wslGemDir, 'antigravity-cli'), { recursive: true });
  fs.writeFileSync(path.join(wslGemDir, 'antigravity-cli', 'antigravity-oauth-token'), JSON.stringify({
    token: { refresh_token: '1//wsl-scanned-rt' },
    id_token_email: 'wsl-user@example.com'
  }));
  const res3 = await importExport.scanAndImportLocalAccounts({
    store: store3,
    platform: 'win32',
    execWsl: async () => Buffer.from('Ubuntu\r\n', 'utf16le'),
    switcher: {
      discoverRunningWslHomesAsync: async () => [{
        distro: 'Ubuntu',
        homeDir: path.join(dir, 'wsl-home'),
        geminiDir: wslGemDir,
        hasGeminiDir: true
      }]
    },
    keyring: { readFromSystemKeyringAsync: async () => null },
    stateDb: { getAllAntigravityDbPaths: () => [] },
    fileCredentials: {
      readLocalCredentialFilesAsync: async (opts) => (
        opts?.geminiDir === wslGemDir
          ? fileCredentials.readLocalCredentialFilesAsync({ geminiDir: wslGemDir, platform: process.platform })
          : []
      )
    },
    oauth: {
      BUILTIN_GCP_CLIENT_KEY: 'antigravity_gcp',
      refreshAccessToken: async (rt) => ({
        accessToken: `ya29.${rt}`,
        refreshToken: rt,
        expiresIn: 3600,
        expiryTimestamp: 1800000000,
        idToken: '',
        oauthClientKey: 'antigravity_enterprise'
      }),
      fetchUserInfo: async () => ({ email: 'wsl-user@example.com', name: 'WSL User' })
    }
  });
  assert.equal(res3.success, 1);
  assert.ok(store3.findAccountByEmail('wsl-user@example.com'));
});

test('scanAndImportLocalAccounts imports both standard hub-app-file and unified keyring (GCP client) accounts with default built-in OAuth', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-ie-unified-oauth-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const store = createAntigravityManagerStore({ baseDir: path.join(dir, 'mgr'), logger: { warn: () => {}, error: () => {} } });

  const res = await importExport.scanAndImportLocalAccounts({
    store,
    env: {},
    keyring: {
      UNIFIED_ACCOUNT: 'antigravity-unified',
      DEFAULT_ACCOUNT: 'antigravity',
      ACP_ACCOUNT: 'antigravity-acp',
      readRawSystemKeyringDetailedAsync: async ({ account }) => (
        account === 'antigravity-unified'
          ? {
            status: 'found',
            raw: JSON.stringify({
              token: { access_token: 'ya29.old', refresh_token: '1//unified-gcp-rt', token_type: 'Bearer' },
              auth_method: 'consumer',
              unified: true,
              id_token_email: 'unified@example.com'
            })
          }
          : { status: 'not_found', raw: null }
      )
    },
    stateDb: { getAllAntigravityDbPaths: () => [] },
    fileCredentials: {
      readLocalCredentialFilesAsync: async () => [
        { source: 'hub-app-file', refreshToken: '1//standard-hub-rt', email: 'hub@example.com', projectId: '' }
      ]
    },
    processManager: { listProcessesAsync: async () => [] },
    fetch: async (url, init) => {
      const urlStr = String(url);
      if (urlStr.includes('oauth2.googleapis.com/token')) {
        const params = new URLSearchParams(String(init?.body || ''));
        const rt = params.get('refresh_token');
        const cid = params.get('client_id') || '';
        if (rt === '1//unified-gcp-rt') {
          if (cid.startsWith('884354919052-')) {
            return new Response(JSON.stringify({ access_token: 'ya29.unified', expires_in: 3600 }), { status: 200 });
          }
          return new Response(JSON.stringify({ error: 'unauthorized_client', error_description: 'Unauthorized' }), { status: 401 });
        }
        if (rt === '1//standard-hub-rt' && cid.startsWith('1071006060591-')) {
          return new Response(JSON.stringify({ access_token: 'ya29.hub', expires_in: 3600 }), { status: 200 });
        }
        return new Response(JSON.stringify({ error: 'unauthorized_client' }), { status: 401 });
      }
      if (urlStr.includes('/userinfo')) {
        const auth = String(init?.headers?.authorization || '');
        if (auth === 'Bearer ya29.unified') {
          return new Response(JSON.stringify({ email: 'unified@example.com', name: 'Unified User' }), { status: 200 });
        }
        if (auth === 'Bearer ya29.hub') {
          return new Response(JSON.stringify({ email: 'hub@example.com', name: 'Hub User' }), { status: 200 });
        }
      }
      return new Response('not found', { status: 404 });
    }
  });

  assert.equal(res.total, 2);
  assert.equal(res.success, 2);
  assert.equal(res.failed, 0);
  const unifiedAcc = store.findAccountByEmail('unified@example.com');
  const hubAcc = store.findAccountByEmail('hub@example.com');
  assert.ok(unifiedAcc);
  assert.ok(hubAcc);
  assert.equal(store.getAccountToken(unifiedAcc.id)?.oauthClientKey, 'antigravity_unified');
  assert.equal(store.getAccountToken(hubAcc.id)?.oauthClientKey, 'antigravity_enterprise');
});

test('v5.0.8 dual-channel local scan merges distinct Legacy and Unified RTs for same email and manager dir preserves channel_tokens', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-ie-v508-dual-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const store = createAntigravityManagerStore({ baseDir: path.join(dir, 'mgr'), logger: { warn: () => {}, error: () => {} } });

  const scanRes = await importExport.scanAndImportLocalAccounts({
    store,
    env: {},
    keyring: {
      UNIFIED_ACCOUNT: 'antigravity-unified',
      DEFAULT_ACCOUNT: 'antigravity',
      ACP_ACCOUNT: 'antigravity-acp',
      readRawSystemKeyringDetailedAsync: async ({ account }) => (
        account === 'antigravity-unified'
          ? {
              status: 'found',
              raw: JSON.stringify({
                token: { access_token: 'ya29.u', refresh_token: '1//same-email-unified', token_type: 'Bearer' },
                auth_method: 'consumer',
                unified: true,
                id_token_email: 'same@example.com'
              })
            }
          : { status: 'not_found', raw: null }
      )
    },
    stateDb: { getAllAntigravityDbPaths: () => [] },
    fileCredentials: {
      readLocalCredentialFilesAsync: async () => [
        { source: 'hub-app-file', refreshToken: '1//same-email-legacy', email: 'same@example.com', projectId: '' }
      ]
    },
    processManager: { listProcessesAsync: async () => [] },
    fetch: async (url, init) => {
      const urlStr = String(url);
      if (urlStr.includes('oauth2.googleapis.com/token')) {
        const params = new URLSearchParams(String(init?.body || ''));
        const rt = params.get('refresh_token');
        const cid = params.get('client_id') || '';
        if (rt === '1//same-email-unified' && cid.startsWith('884354919052-')) {
          return new Response(JSON.stringify({ access_token: 'ya29.u-ok', expires_in: 3600 }), { status: 200 });
        }
        if (rt === '1//same-email-legacy' && cid.startsWith('1071006060591-')) {
          return new Response(JSON.stringify({ access_token: 'ya29.l-ok', expires_in: 3600 }), { status: 200 });
        }
        return new Response(JSON.stringify({ error: 'unauthorized_client' }), { status: 401 });
      }
      return new Response(JSON.stringify({ email: 'same@example.com', name: 'Same User' }), { status: 200 });
    }
  });

  assert.equal(scanRes.success, 1);
  assert.equal(scanRes.accountIds.length, 1, 'same-email dual-channel grants merge into one account');
  const mergedAcc = store.findAccountByEmail('same@example.com');
  assert.deepEqual(mergedAcc?.oauthChannels, ['antigravity_enterprise', 'antigravity_unified']);
  assert.equal(store.findAccountByRefreshToken('1//same-email-legacy')?.id, mergedAcc?.id);
  assert.equal(store.findAccountByRefreshToken('1//same-email-unified')?.id, mergedAcc?.id);

  // importFromManagerDataDir preserves v5.0.8 channel_tokens
  const agDir = path.join(dir, 'ag-data');
  const accountsSub = path.join(agDir, 'accounts');
  fs.mkdirSync(accountsSub, { recursive: true });
  fs.writeFileSync(path.join(agDir, 'accounts.json'), JSON.stringify({
    accounts: [{ id: 'a1', email: 'dir-dual@example.com' }]
  }), 'utf8');
  fs.writeFileSync(path.join(accountsSub, 'a1.json'), JSON.stringify({
    id: 'a1',
    email: 'dir-dual@example.com',
    token: {
      access_token: 'ya29.dir-u',
      refresh_token: '1//dir-u',
      expiry_timestamp: 1800000000,
      oauth_client_key: 'antigravity_unified',
      channel_tokens: {
        antigravity_unified: { access_token: 'ya29.dir-u', refresh_token: '1//dir-u', expiry_timestamp: 1800000000 },
        antigravity_enterprise: { access_token: 'ya29.dir-l', refresh_token: '1//dir-l', expiry_timestamp: 1800000000 }
      }
    }
  }), 'utf8');

  const dirRes = importExport.importFromManagerDataDir(agDir, { store });
  assert.equal(dirRes.imported, 1);
  const dirAcc = store.findAccountByEmail('dir-dual@example.com');
  assert.deepEqual(dirAcc?.oauthChannels, ['antigravity_enterprise', 'antigravity_unified']);
  assert.equal(store.findAccountByRefreshToken('1//dir-l')?.id, dirAcc?.id);
});
