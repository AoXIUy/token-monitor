'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const stateDb = require('../src/electron/antigravityManager/stateDb');
const deviceProfile = require('../src/electron/antigravityManager/deviceProfile');
const protobuf = require('../src/electron/antigravityManager/protobuf');

test('stateDb injectTokenToDb preserves unrelated topic entries and extracts OAuth state', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-db-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const dbPath = path.join(dir, 'state.vscdb');

  // Seed DB with an unrelated topic entry inside unified oauthToken blob
  const initDb = new DatabaseSync(dbPath);
  initDb.exec('CREATE TABLE IF NOT EXISTS ItemTable (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB);');
  const existingTopic = protobuf.createUnifiedTopicEntry('unrelatedSentinel', Buffer.from('preserve-me'));
  initDb.prepare('INSERT INTO ItemTable (key, value) VALUES (?, ?)').run(
    'antigravityUnifiedStateSync.oauthToken',
    existingTopic.toString('base64')
  );
  initDb.prepare('INSERT INTO ItemTable (key, value) VALUES (?, ?)').run(
    'jetskiStateSync.agentManagerInitState',
    'stale-legacy'
  );
  initDb.close();

  const msg = stateDb.injectTokenToDb(dbPath, {
    accessToken: 'ya29.inject',
    refreshToken: '1//inject-rt',
    expiry: 1763942400,
    email: 'dev@acme-corp.com',
    isGcpTos: true,
    projectId: 'gcp-proj-1'
  });
  assert.match(msg, /Token injection successful/);
  assert.equal(fs.existsSync(`${dbPath}.backup`), true);

  const extracted = stateDb.extractOAuthStateFromDb(dbPath);
  assert.equal(extracted.refreshToken, '1//inject-rt');
  assert.equal(extracted.isGcpTos, true);
  assert.equal(extracted.projectId, 'gcp-proj-1');

  // Verify unrelated topic sentinel preserved & legacy key removed
  const checkDb = new DatabaseSync(dbPath, { readOnly: true });
  const oauthRaw = checkDb.prepare('SELECT value FROM ItemTable WHERE key = ?').get('antigravityUnifiedStateSync.oauthToken').value;
  const legacyRow = checkDb.prepare('SELECT value FROM ItemTable WHERE key = ?').get('jetskiStateSync.agentManagerInitState');
  const onboardRow = checkDb.prepare('SELECT value FROM ItemTable WHERE key = ?').get('antigravityOnboarding').value;
  checkDb.close();

  assert.equal(legacyRow, undefined);
  assert.equal(onboardRow, 'true');
  const kept = protobuf.decodeUnifiedStateEntryWithTarget(oauthRaw, 'unrelatedSentinel');
  assert.equal(kept.sentinelKey, 'unrelatedSentinel');
  assert.equal(kept.payload.toString('utf8'), 'preserve-me');
});

test('deviceProfile read/write updates nested+flat telemetry keys and sibling serviceMachineId', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-dev-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const storagePath = path.join(dir, 'storage.json');
  const dbPath = path.join(dir, 'state.vscdb');

  const initDb = new DatabaseSync(dbPath);
  initDb.exec('CREATE TABLE IF NOT EXISTS ItemTable (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB);');
  initDb.close();

  const generated = deviceProfile.generateDeviceProfile();
  deviceProfile.writeDeviceProfile(storagePath, generated);

  const loaded = deviceProfile.readDeviceProfile(storagePath);
  assert.deepEqual(loaded, generated);

  const rawStorage = JSON.parse(fs.readFileSync(storagePath, 'utf8'));
  assert.equal(rawStorage['telemetry.devDeviceId'], generated.devDeviceId);
  assert.equal(rawStorage.telemetry.sqmId, generated.sqmId);

  const db = new DatabaseSync(dbPath, { readOnly: true });
  const row = db.prepare('SELECT value FROM ItemTable WHERE key = ?').get('storage.serviceMachineId');
  db.close();
  assert.equal(row.value, generated.devDeviceId);
});

test('stateDb preserves isGcpTos=false on personal accounts, recovers corrupt oauth blob, and rolls back failed transactions', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-db-reg-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const dbPath = path.join(dir, 'state.vscdb');

  // Seed DB with corrupt oauthToken blob to verify recovery during injection
  const initDb = new DatabaseSync(dbPath);
  initDb.exec('CREATE TABLE IF NOT EXISTS ItemTable (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB);');
  initDb.prepare('INSERT INTO ItemTable (key, value) VALUES (?, ?)').run(
    'antigravityUnifiedStateSync.oauthToken',
    Buffer.from([0x0a, 0xff, 0xff, 0xff, 0xff, 0x0f]).toString('base64')
  );
  initDb.close();

  stateDb.injectTokenToDb(dbPath, {
    accessToken: 'ya29.personal',
    refreshToken: '1//personal-rt',
    expiry: 1763942400,
    email: 'user@gmail.com',
    isGcpTos: false
  });

  // Personal account has Field 6 omitted (proto3 false) and must NOT invert to isGcpTos=true
  const extracted = stateDb.extractOAuthStateFromDb(dbPath);
  assert.equal(extracted.refreshToken, '1//personal-rt');
  assert.equal(extracted.isGcpTos, false);
  assert.equal(extracted.projectId, null);

  // Simulated mid-transaction SQLite failure must trigger ROLLBACK so DB is not half-updated
  let rolledBack = false;
  let beganImmediate = false;
  let runCalls = 0;
  class MockDatabaseSync {
    exec(sql) {
      if (/BEGIN IMMEDIATE/i.test(sql)) beganImmediate = true;
      if (/ROLLBACK/i.test(sql)) rolledBack = true;
    }
    prepare() {
      return {
        get: () => undefined,
        run: () => {
          runCalls += 1;
          if (runCalls === 3) throw new Error('SQLITE_FULL');
        }
      };
    }
    close() {}
  }
  assert.throws(() => stateDb.injectTokenToDb(dbPath, {
    accessToken: 'ya29.fail',
    refreshToken: '1//fail-rt',
    expiry: 1763942400,
    email: 'fail@example.com'
  }, { sqlite: { DatabaseSync: MockDatabaseSync }, createBackup: false }), /SQLITE_FULL/);
  assert.equal(beganImmediate, true);
  assert.equal(rolledBack, true);

  // Windows path candidates use win32 separators even when evaluated on Linux/macOS
  const winPaths = stateDb.getAllCandidateDbPaths('classic', {
    platform: 'win32',
    env: { APPDATA: 'C:\\Users\\Alice\\AppData\\Roaming' },
    executablePath: 'D:\\Apps\\Antigravity\\Antigravity.exe'
  });
  assert.ok(winPaths.includes('D:\\Apps\\Antigravity\\data\\user-data\\User\\globalStorage\\state.vscdb'));
  assert.ok(winPaths.includes('C:\\Users\\Alice\\AppData\\Roaming\\Antigravity\\User\\globalStorage\\state.vscdb'));
  assert.equal(
    winPaths.filter((p) => p.toLowerCase().includes('\\roaming\\antigravity\\')).length,
    1,
    'Windows case-insensitive APPDATA candidate must not duplicate Antigravity vs antigravity'
  );
});

test('stateDb injectTokenToDbAsync writes token and machine IDs in one transaction and skips redundant fresh backups', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-db-async-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const dbPath = path.join(dir, 'state.vscdb');

  const initDb = new DatabaseSync(dbPath);
  initDb.exec('CREATE TABLE IF NOT EXISTS ItemTable (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB);');
  initDb.prepare('INSERT INTO ItemTable (key, value) VALUES (?, ?)').run('initialKey', 'v1');
  initDb.close();

  await stateDb.injectTokenToDbAsync(dbPath, {
    accessToken: 'ya29.first',
    refreshToken: '1//first-rt',
    expiry: 1763942400,
    email: 'one@example.com',
    serviceMachineId: 'mac-id-1',
    storageServiceMachineId: 'dev-id-1'
  });

  const backupPath = `${dbPath}.backup`;
  assert.equal(fs.existsSync(backupPath), true);
  const firstBackupStat = fs.statSync(backupPath);

  // Immediate second switch reuses the fresh backup without re-copying state.vscdb
  await stateDb.injectTokenToDbAsync(dbPath, {
    accessToken: 'ya29.second',
    refreshToken: '1//second-rt',
    expiry: 1763942400,
    email: 'two@example.com',
    serviceMachineId: 'mac-id-2',
    storageServiceMachineId: 'dev-id-2'
  });
  const secondBackupStat = fs.statSync(backupPath);
  assert.equal(secondBackupStat.mtimeMs, firstBackupStat.mtimeMs);

  const checkDb = new DatabaseSync(dbPath, { readOnly: true });
  const svcMachine = checkDb.prepare('SELECT value FROM ItemTable WHERE key = ?').get('telemetry.serviceMachineId').value;
  const storMachine = checkDb.prepare('SELECT value FROM ItemTable WHERE key = ?').get('storage.serviceMachineId').value;
  checkDb.close();
  assert.equal(svcMachine, 'mac-id-2');
  assert.equal(storMachine, 'dev-id-2');

  const verifyDb = new DatabaseSync(dbPath, { readOnly: true });
  const oauthRow = verifyDb.prepare('SELECT value FROM ItemTable WHERE key = ?').get('antigravityUnifiedStateSync.oauthToken');
  const cloudUser = verifyDb.prepare('SELECT value FROM ItemTable WHERE key = ?').get('cloudcode.userState');
  verifyDb.close();
  const decodedOAuthTopic = Buffer.from(String(oauthRow?.value || ''), 'base64');
  assert.ok(decodedOAuthTopic.includes(Buffer.from('authStateWithContextSentinelKey')));
  assert.ok(decodedOAuthTopic.includes(Buffer.from('"state":"signedIn"')));
  assert.equal(JSON.parse(String(cloudUser?.value || '{}')).user?.email, 'two@example.com');

  const idePaths = stateDb.getAllCandidateDbPaths('ide', {
    platform: 'linux',
    home: '/home/tester',
    env: {}
  });
  const classicPaths = stateDb.getAllCandidateDbPaths('classic', {
    platform: 'linux',
    home: '/home/tester',
    env: {}
  });
  assert.ok(idePaths.some((p) => p.includes('AntigravityIDE')));
  assert.ok(classicPaths.some((p) => p.includes(path.join('.config', 'antigravity', 'User'))));
});

test('stateDb handles Windows APPDATA fallback, Linux XDG_CONFIG_HOME/servers, locked DB snapshot fallback, and authStateWithContext JSON', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-db-wl-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  // 1. Windows without APPDATA falls back to USERPROFILE\AppData\Roaming; portable customExecutablePaths included
  const winFallbackPaths = stateDb.getAllAntigravityDbPaths({
    platform: 'win32',
    env: { USERPROFILE: 'C:\\Users\\Bob' },
    customExecutablePaths: { ide: 'E:\\Portable\\Antigravity IDE\\Antigravity IDE.exe' }
  });
  assert.ok(winFallbackPaths.includes('C:\\Users\\Bob\\AppData\\Roaming\\Antigravity\\User\\globalStorage\\state.vscdb'));
  assert.ok(winFallbackPaths.includes('E:\\Portable\\Antigravity IDE\\data\\user-data\\User\\globalStorage\\state.vscdb'));

  // 2. Linux honors XDG_CONFIG_HOME + ~/.config + remote server paths + running --user-data-dir
  const linuxPaths = stateDb.getAllAntigravityDbPaths({
    platform: 'linux',
    home: '/home/dev',
    env: { XDG_CONFIG_HOME: '/srv/xdg-config' },
    classicUserDataDir: '/tmp/custom-ag-profile'
  });
  assert.ok(linuxPaths.includes('/tmp/custom-ag-profile/User/globalStorage/state.vscdb'));
  assert.ok(linuxPaths.includes('/srv/xdg-config/Antigravity/User/globalStorage/state.vscdb'));
  assert.ok(linuxPaths.includes('/home/dev/.config/Antigravity/User/globalStorage/state.vscdb'));
  assert.ok(linuxPaths.includes('/home/dev/.antigravity-server/data/User/globalStorage/state.vscdb'));

  // 3. Locked state.vscdb on live IDE falls back to temp snapshot copy (sync & async)
  const lockedDbPath = path.join(dir, 'locked.vscdb');
  stateDb.injectTokenToDb(lockedDbPath, {
    accessToken: 'ya29.locked',
    refreshToken: '1//locked-rt',
    expiry: 1800000000,
    email: 'locked@example.com',
    isGcpTos: false
  }, { createBackup: false });

  let directAttempts = 0;
  let snapshotAttempts = 0;
  const lockingSqlite = {
    DatabaseSync: class {
      constructor(p, opts) {
        if (p === lockedDbPath) {
          directAttempts += 1;
          throw new Error('SQLITE_BUSY: database is locked');
        }
        snapshotAttempts += 1;
        return new DatabaseSync(p, opts);
      }
    }
  };
  const syncSnap = stateDb.extractOAuthStateFromDb(lockedDbPath, { sqlite: lockingSqlite });
  assert.equal(syncSnap.refreshToken, '1//locked-rt');
  const asyncSnap = await stateDb.extractOAuthStateFromDbAsync(lockedDbPath, { sqlite: lockingSqlite });
  assert.equal(asyncSnap.refreshToken, '1//locked-rt');
  assert.equal(directAttempts, 2);
  assert.equal(snapshotAttempts, 2);

  // 4. Unified entry containing ONLY raw JSON authStateWithContextSentinelKey extracts refreshToken
  const jsonOnlyDbPath = path.join(dir, 'json-only.vscdb');
  const db1 = new DatabaseSync(jsonOnlyDbPath);
  db1.exec('CREATE TABLE IF NOT EXISTS ItemTable (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB);');
  const rawTopic = protobuf.createUnifiedRawTopicEntry('authStateWithContextSentinelKey', JSON.stringify({
    state: 'signedIn',
    context: { project: 'proj-json-only' },
    token: { accessToken: 'ya29.j', refreshToken: '1//json-only-rt', expiry: 1800000000000 }
  }));
  db1.prepare('INSERT INTO ItemTable (key, value) VALUES (?, ?)').run(
    'antigravityUnifiedStateSync.oauthToken',
    rawTopic.toString('base64')
  );
  db1.close();
  const jsonOnlyRes = stateDb.extractOAuthStateFromDb(jsonOnlyDbPath);
  assert.equal(jsonOnlyRes.refreshToken, '1//json-only-rt');
  assert.equal(jsonOnlyRes.projectId, 'proj-json-only');

  // 5. Corrupt unified entry falls through to legacy jetskiStateSync.agentManagerInitState
  const fallbackDbPath = path.join(dir, 'legacy-fallback.vscdb');
  const db2 = new DatabaseSync(fallbackDbPath);
  db2.exec('CREATE TABLE IF NOT EXISTS ItemTable (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB);');
  db2.prepare('INSERT INTO ItemTable (key, value) VALUES (?, ?)').run(
    'antigravityUnifiedStateSync.oauthToken',
    Buffer.from('not-valid-proto').toString('base64')
  );
  const legacyOAuth = protobuf.encodeStringField(3, '1//legacy-fallback-rt');
  const legacyOuter = protobuf.encodeLenDelimField(6, legacyOAuth);
  db2.prepare('INSERT INTO ItemTable (key, value) VALUES (?, ?)').run(
    'jetskiStateSync.agentManagerInitState',
    legacyOuter.toString('base64')
  );
  db2.close();
  const fallbackRes = stateDb.extractOAuthStateFromDb(fallbackDbPath);
  assert.equal(fallbackRes.refreshToken, '1//legacy-fallback-rt');
});
