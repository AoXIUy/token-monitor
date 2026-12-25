'use strict';

const assert = require('node:assert/strict');
const { EventEmitter, once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const {
  listWindowsProcessesNative,
  parseSmbiosChassisTypes,
  readWindowsSmbiosChassisTypesNative,
  readWindowsUninstallEntriesNative
} = require('../../src/shared/windowsProcessList');
const { collectHistoryOnce } = require('../../src/shared/collector');
const { isSelfWatchSqliteSidecarEvent } = require('../../src/shared/watchPolicy');
const { watch } = require('../../src/shared/winFileWatcher');
const { composeLocalSyncStats } = require('../../src/electron/syncDisplayStats');
const { resolveCompleteHistory } = require('../../src/electron/historySource');
const { fetchAntigravityLimits } = require('../../src/shared/providers/antigravity/limits');
const { findAgy } = require('../../src/shared/providers/antigravity/cliQuota');
const processManager = require('../../src/electron/antigravityManager/processManager');
const keyring = require('../../src/electron/antigravityManager/keyring');

test('parseSmbiosChassisTypes extracts SMBIOS Type 3 chassis codes and strips chassis-lock bit', () => {
  // RawSMBIOSData header (8 bytes): version(4) + length(4)
  // Type 0 BIOS struct (len 4) + "\0\0" -> 6 bytes
  // Type 3 Enclosure struct (len 6, type = 0x80 | 10 = notebook with lock bit) + "Dell\0\0" -> 12 bytes
  // Type 127 End-of-table (len 4) + "\0\0" -> 6 bytes
  const table = Buffer.from([
    0, 4, 0, 0, 0, 0,
    3, 6, 0, 0, 1, 0x80 | 10, 68, 101, 108, 108, 0, 0,
    127, 4, 0, 0, 0, 0
  ]);
  const header = Buffer.alloc(8);
  header.writeUInt32LE(table.length, 4);
  const raw = Buffer.concat([header, table]);
  assert.deepEqual(parseSmbiosChassisTypes(raw), [10]);
  assert.deepEqual(parseSmbiosChassisTypes(Buffer.alloc(4)), []);
});

test('native Win32 process, registry, and SMBIOS helpers return structured data on Windows', { skip: process.platform !== 'win32' }, () => {
  const procs = listWindowsProcessesNative();
  assert.ok(Array.isArray(procs) && procs.length > 0);
  const sample = procs.find((p) => p.pid > 0 && p.name);
  assert.ok(sample);
  assert.equal(typeof sample.ppid, 'number');
  assert.equal(typeof sample.startTime, 'number');
  const uninstall = readWindowsUninstallEntriesNative('');
  assert.ok(Array.isArray(uninstall));
  const chassis = readWindowsSmbiosChassisTypesNative();
  assert.ok(chassis === null || (Array.isArray(chassis) && chassis.every((n) => Number.isInteger(n) && n > 0)));
});

test('collectHistoryOnce retains non-Cursor history when Cursor graph failed (with activeDaysComplete=false)', async () => {
  const statuses = [];
  const row = (date, client, input) => ({ date, clients: [{ client, modelId: 'model', tokens: { input } }] });
  const history = await collectHistoryOnce({
    clients: 'codex',
    cursorGraphFailed: true,
    todayKey: '2026-12-25',
    runGraph: async () => ({ contributions: [row('2026-12-25', 'codex', 420)] }),
    onHistoryStatus: (status) => statuses.push(status)
  });
  assert.ok(history);
  assert.equal(history.daily.find((d) => d.date === '2026-12-25')?.tokens, 420);
  assert.equal(history.summary.activeDaysComplete, false);
  assert.equal(statuses.at(-1)?.failureCode, 'history-graph-failed');
  assert.equal(statuses.at(-1)?.successAt, null);

  // Pending revision 0 still suppresses native-only replacement until initial snapshot settles.
  const pending = await collectHistoryOnce({
    clients: 'codex',
    cursorGraphPending: true,
    todayKey: '2026-12-25',
    runGraph: async () => assert.fail('must not run graph while revision 0 is pending')
  });
  assert.equal(pending, null);
});

test('composeLocalSyncStats overlays local historyPreview when Hub snapshot has empty history', () => {
  const hubStats = {
    updatedAt: '2026-12-25T10:00:00.000Z',
    periods: { today: { totalTokens: 0 }, month: { totalTokens: 0 }, allTime: { totalTokens: 0 } },
    devices: [],
    historyPreview: { daily: [], monthly: [], summary: { activeDays: 0, activeDaysComplete: false } }
  };
  const localDevice = {
    deviceId: 'win-pc',
    hostname: 'WIN-PC',
    updatedAt: '2026-12-25T10:01:00.000Z',
    today: { totalTokens: 1000, clients: { antigravity: 1000 } },
    month: { totalTokens: 1000, clients: { antigravity: 1000 } },
    allTime: { totalTokens: 1000, clients: { antigravity: 1000 } },
    historyAvailable: true,
    history: {
      daily: [{ date: '2026-12-25', tokens: 1000, cost: 0.5 }],
      monthly: [{ month: '2026-12', tokens: 1000, cost: 0.5 }],
      summary: { activeDays: 1, activeDaysComplete: true, totalTokens: 1000 }
    }
  };
  const composed = composeLocalSyncStats(hubStats, localDevice, { nowMs: Date.parse('2026-12-25T10:01:00.000Z') });
  assert.equal(composed.historyPreview.daily.length, 1);
  assert.equal(composed.historyPreview.daily[0].tokens, 1000);
  assert.ok(composed.historyRevision);
});

test('resolveCompleteHistory in remote mode falls back to localDevice history when Hub fails or is empty', async () => {
  const localDevice = {
    deviceId: 'win-pc',
    historyAvailable: true,
    history: { daily: [{ date: '2026-12-25', tokens: 555 }], monthly: [], summary: { totalTokens: 555 } }
  };
  const aggregateHistory = (devices) => devices[0]?.history || { daily: [], monthly: [], summary: {} };

  const onError = await resolveCompleteHistory({
    hubMode: 'client',
    hubUrl: 'https://hub.example',
    localDevice,
    aggregateHistory,
    fetchImpl: async () => { throw new Error('ECONNRESET'); }
  });
  assert.equal(onError.daily[0].tokens, 555);

  const onEmpty = await resolveCompleteHistory({
    hubMode: 'client',
    hubUrl: 'https://hub.example',
    localDevice,
    aggregateHistory,
    fetchImpl: async () => ({ ok: true, async json() { return { daily: [], monthly: [], summary: {} }; } })
  });
  assert.equal(onEmpty.daily[0].tokens, 555);
});

test('isSelfWatchSqliteSidecarEvent matches Windows paths case-insensitively', () => {
  if (process.platform !== 'win32') return;
  const root = 'C:\\Users\\Alice\\.gemini\\antigravity\\conversations';
  const shmUpper = 'c:\\users\\alice\\.gemini\\antigravity\\conversations\\Chat.db-shm';
  assert.equal(isSelfWatchSqliteSidecarEvent(shmUpper, { antigravity: [root] }, 'change'), true);
});

test('winFileWatcher distinguishes >2^53 NTFS 64-bit BigInt inodes and isolates non-root junction errors', async (t) => {
  const root = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'tm-win-watch-bigint-'));
  const target = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'tm-win-watch-junc-'));
  t.after(() => {
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
    fs.rmSync(target, { recursive: true, force: true, maxRetries: 3 });
  });
  const link = path.join(root, 'bad-junction');
  fs.symlinkSync(target, link, 'junction');
  const open = new Map();
  t.mock.method(fs, 'watch', (dir, _opts, notify) => {
    if (path.resolve(dir).toLowerCase() === path.resolve(target).toLowerCase()) {
      throw Object.assign(new Error('access denied'), { code: 'EACCES' });
    }
    const stream = new EventEmitter();
    stream.close = () => open.delete(dir);
    stream.notify = notify;
    open.set(dir, stream);
    return stream;
  });

  const watcher = watch(root, { persistent: false });
  t.after(() => watcher.close());
  const errors = [];
  watcher.on('error', (err) => errors.push(err));
  await once(watcher, 'ready');
  assert.equal(errors.length, 0, 'a non-root junction watch failure must not fail the entire watcher');
  assert.equal(open.size, 1, 'root stream stays healthy');
});

test('Antigravity CLI general failures apply bounded cooldown and bypass on system-account-switch', async () => {
  let cliCalls = 0;
  let nowMs = Date.parse('2026-12-25T12:00:00Z');
  const providerRuntimeState = new Map();
  const baseDeps = {
    now: () => nowMs,
    providerRuntimeState,
    antigravityCliQuota: async () => {
      cliCalls += 1;
      throw new Error('CLI returned unusable output');
    }
  };
  await fetchAntigravityLimits({ antigravityQuotaSource: 'cli' }, { ...baseDeps, limitRefreshReason: 'interval' });
  assert.equal(cliCalls, 1);

  // Immediately retrying on interval is suppressed by cooldown.
  nowMs += 5_000;
  await fetchAntigravityLimits({ antigravityQuotaSource: 'cli' }, { ...baseDeps, limitRefreshReason: 'interval' });
  assert.equal(cliCalls, 1);

  // Account switch bypasses cooldown immediately.
  await fetchAntigravityLimits({ antigravityQuotaSource: 'cli' }, { ...baseDeps, limitRefreshReason: 'system-account-switch' });
  assert.equal(cliCalls, 2);
});

test('findAgy strips quoted Windows PATH entries and discovers %LOCALAPPDATA%\\agy\\bin\\agy.exe', (t) => {
  if (process.platform !== 'win32') return;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-find-agy-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const quotedBin = path.join(dir, 'quoted');
  fs.mkdirSync(quotedBin, { recursive: true });
  const quotedExe = path.join(quotedBin, 'agy.exe');
  fs.writeFileSync(quotedExe, '');
  assert.equal(findAgy({ PATH: `"${quotedBin}"` }), quotedExe);

  const localApp = path.join(dir, 'localapp');
  const localExe = path.join(localApp, 'agy', 'bin', 'agy.exe');
  fs.mkdirSync(path.dirname(localExe), { recursive: true });
  fs.writeFileSync(localExe, '');
  assert.equal(findAgy({ PATH: '', LOCALAPPDATA: localApp }), localExe);
});

test('processManager excludes updaters, non-Antigravity bundled binaries, and CLI language servers', () => {
  assert.equal(processManager.isAntigravityUpdaterProcess({
    name: 'AntigravityUserSetup-x64-2.44.0.exe',
    exePath: 'C:\\Users\\dev\\Downloads\\AntigravityUserSetup-x64-2.44.0.exe',
    args: ''
  }), true);
  assert.equal(processManager.isAntigravityUpdaterProcess({
    name: 'Update.exe',
    exePath: 'C:\\Users\\dev\\AppData\\Local\\Programs\\Antigravity\\Update.exe',
    args: '--update'
  }), true);
  assert.equal(processManager.classifyProcess(
    'AntigravityUserSetup-x64.exe',
    'C:\\Users\\dev\\AppData\\Local\\Temp\\AntigravityUserSetup-x64.exe',
    'AntigravityUserSetup-x64.exe',
    ''
  ), 'unrelated');
  assert.equal(processManager.classifyProcess(
    'rg.exe',
    'C:\\Users\\dev\\AppData\\Local\\Programs\\Antigravity\\resources\\app\\node_modules\\@vscode\\ripgrep\\bin\\rg.exe',
    'rg.exe',
    '--files'
  ), 'unrelated');
  assert.equal(processManager.matchesLanguageServerTarget({
    name: 'language_server_windows_x64.exe',
    exePath: 'C:\\Users\\dev\\AppData\\Local\\agy\\bin\\language_server_windows_x64.exe',
    argv0: 'language_server_windows_x64.exe',
    args: '--subclient_type cli --app_data_dir antigravity-cli'
  }, 'classic'), false);
  assert.equal(processManager.matchesLanguageServerTarget({
    name: 'language_server_windows_x64.exe',
    exePath: 'C:\\Users\\dev\\AppData\\Local\\agy\\bin\\language_server_windows_x64.exe',
    argv0: 'language_server_windows_x64.exe',
    args: '--subclient_type cli --app_data_dir antigravity-cli'
  }, 'all'), true);

  // DMTF creation date preserves safe millisecond precision
  const ts = processManager.parseWin32CreationDate('20261225120000.123456+000');
  assert.equal(Number.isSafeInteger(ts), true);
  assert.equal(ts, Date.UTC(2026, 11, 25, 12, 0, 0, 123));
});

test('keyring.buildUnifiedAppPayload enforces Win32 2560-byte limit after base64 wrapping', () => {
  const baseJson = JSON.stringify({
    token: { access_token: 'ya29.old', refresh_token: '1//old', token_type: 'Bearer', expiry: '2027-01-01T00:00:00Z' },
    auth_method: 'consumer',
    unified: true
  });
  const baseRaw = `go-keyring-base64:${Buffer.from(baseJson, 'utf8').toString('base64')}`;
  const out = keyring.buildUnifiedAppPayload(baseRaw, {
    accessToken: `ya29.${'a'.repeat(800)}`,
    refreshToken: `1//${'r'.repeat(200)}`,
    idToken: `eyJ.${'i'.repeat(1200)}`,
    expiryTimestamp: Math.floor(Date.now() / 1000) + 3600,
    email: 'win@example.com'
  }, { platform: 'win32' });
  assert.ok(Buffer.byteLength(out, 'utf8') <= 2560, `encoded payload size ${Buffer.byteLength(out, 'utf8')} must stay <= 2560 bytes`);
});
