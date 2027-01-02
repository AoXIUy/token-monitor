'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createAntigravityManagerStore } = require('../src/electron/antigravityManager/store');
const keyring = require('../src/electron/antigravityManager/keyring');
const processManager = require('../src/electron/antigravityManager/processManager');
const switcher = require('../src/electron/antigravityManager/switcher');

test('resolveEffectiveTarget and classifyProcess honor safety exclusions and Classic-first priority', () => {
  assert.equal(
    processManager.classifyProcess('token-monitor', '/opt/token-monitor/token-monitor', 'token-monitor', ''),
    'manager'
  );
  assert.equal(
    processManager.classifyProcess('Antigravity Tools', '/Applications/Antigravity-Manager.app/Contents/MacOS/antigravity-tools', 'antigravity-tools', ''),
    'manager'
  );
  assert.equal(
    processManager.classifyProcess('language_server_linux_x64', '/usr/bin/antigravity/language_server', 'language_server', '--antigravity'),
    'language_server'
  );
  assert.equal(
    processManager.classifyProcess('agy', '/usr/local/bin/agy', 'agy', 'chat'),
    'agy'
  );

  assert.deepEqual(
    switcher.resolveEffectiveTarget('auto', { classicRunning: false, ideRunning: true, hasClassicExe: true, ideExePath: '/opt/antigravity-ide' }),
    { isIde: true, effectiveTarget: 'ide' }
  );
  assert.deepEqual(
    switcher.resolveEffectiveTarget('auto', { classicRunning: true, ideRunning: true, hasClassicExe: true, ideExePath: '/opt/antigravity-ide' }),
    { isIde: false, effectiveTarget: null }
  );
  assert.deepEqual(
    switcher.resolveEffectiveTarget('classic', { classicRunning: false, ideRunning: true, hasClassicExe: false }),
    { isIde: false, effectiveTarget: 'classic' }
  );
});

test('pickBestAccount filters abnormal accounts and selects highest average remaining quota', () => {
  const accounts = [
    { id: '1', email: 'banned@example.com', banned: true, hasToken: true, subscriptionTier: 'ULTRA', quota: { models: [{ percentage: 100 }] } },
    { id: '2', email: 'verify@example.com', validationBlocked: true, hasToken: true, subscriptionTier: 'ULTRA', quota: { models: [{ percentage: 100 }] } },
    { id: '3', email: 'low@example.com', hasToken: true, subscriptionTier: 'PRO', quota: { models: [{ percentage: 25 }] } },
    { id: '4', email: 'best@example.com', hasToken: true, subscriptionTier: 'PRO', quota: { models: [{ percentage: 90 }, { percentage: 80 }] } },
    { id: '5', email: 'best-tied@example.com', hasToken: true, subscriptionTier: 'ULTRA', quota: { models: [{ percentage: 85 }] } }
  ];
  const best = switcher.pickBestAccount(accounts);
  assert.equal(best.id, '5');
});

test('switchAccount performs hot-switch, fallback restart, AGY CLI, and ACP target writes with mocked deps', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-switch-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const store = createAntigravityManagerStore({ baseDir: path.join(dir, 'store') });
  const saved = store.upsertAccount(
    {
      email: 'alice@example.com',
      subscriptionTier: 'ULTRA',
      deviceProfile: {
        machineId: 'auth0|user_mock',
        macMachineId: 'mac-mock',
        devDeviceId: 'dev-mock',
        sqmId: '{SQM-MOCK}'
      }
    },
    {
      accessToken: 'ya29.fresh',
      refreshToken: '1//fresh-rt',
      expiryTimestamp: Math.floor(Date.now() / 1000) + 7200
    }
  );
  const tokenData = store.getAccountToken(saved.id);

  // Hot switch on running IDE
  const injectedCalls = [];
  let killedLsCount = 0;
  const hotRes = await switcher.switchAccount({
    account: saved,
    tokenData,
    targetClient: 'ide',
    store,
    deps: {
      oauth: { ensureFreshToken: async (tok) => tok },
      stateDb: {
        getDbPath: () => path.join(dir, 'ide', 'state.vscdb'),
        injectTokenToDb: (dbPath, payload) => injectedCalls.push({ dbPath, email: payload.email }),
        writeServiceMachineId: () => {}
      },
      deviceProfile: {
        getStoragePath: () => path.join(dir, 'ide', 'storage.json'),
        readDeviceProfile: () => null,
        writeDeviceProfile: () => {},
        generateDeviceProfile: () => saved.deviceProfile
      },
      keyring: { writeToSystemKeyring: () => {}, readFromSystemKeyring: () => tokenData },
      fileCredentials: { writeFileCredentials: () => {}, writeAcpCredentials: () => {} },
      processManager: {
        isAntigravityRunning: (target) => target === 'ide',
        getAntigravityExecutablePath: () => '/usr/bin/antigravity-ide',
        getArgsFromRunningProcess: () => ['--reuse-window'],
        killLanguageServer: () => { killedLsCount += 1; return 1; },
        waitForLanguageServerRespawn: async () => true
      }
    }
  });
  assert.equal(hotRes.ok, true);
  assert.equal(hotRes.target, 'ide');
  assert.equal(hotRes.mode, 'hot');
  assert.equal(killedLsCount, 1);
  assert.ok(injectedCalls.length >= 1);
  assert.equal(store.getStateForRenderer().activeAccounts.ide, saved.id);

  // AGY CLI switch
  let syncedCli = false;
  const agyRes = await switcher.switchAccount({
    account: saved,
    tokenData,
    targetClient: 'agy',
    store,
    deps: {
      oauth: { ensureFreshToken: async (tok) => tok },
      deviceProfile: { getStoragePath: () => '' },
      keyring: {
        writeToSystemKeyring: () => {},
        readFromSystemKeyring: () => ({ refreshToken: '1//fresh-rt' })
      },
      fileCredentials: {
        writeFileCredentials: (_tok, opts) => { syncedCli = Boolean(opts?.syncAgyCli); }
      }
    }
  });
  assert.equal(agyRes.ok, true);
  assert.equal(agyRes.target, 'agy');
  assert.equal(syncedCli, true);
  assert.equal(store.getStateForRenderer().activeAccounts.agy, saved.id);

  // ACP switch
  let acpKilled = 0;
  let acpFileWritten = false;
  const acpRes = await switcher.switchAccount({
    account: saved,
    tokenData,
    targetClient: 'acp',
    store,
    deps: {
      oauth: { ensureFreshToken: async (tok) => tok },
      deviceProfile: { getStoragePath: () => '' },
      keyring: { ACP_ACCOUNT: 'antigravity-acp', writeToSystemKeyring: () => {} },
      fileCredentials: { writeAcpCredentials: () => { acpFileWritten = true; } },
      processManager: { killAcpServers: () => { acpKilled = 2; return 2; } }
    }
  });
  assert.equal(acpRes.ok, true);
  assert.equal(acpRes.target, 'acp');
  assert.equal(acpFileWritten, true);
  assert.equal(acpKilled, 2);
  assert.equal(store.getStateForRenderer().activeAccounts.acp, saved.id);
});

test('Windows keyring Koffi bindings use anonymous structs and never collide with global FILETIME / CREDENTIALW', () => {
  const realKoffi = require('koffi');
  try {
    realKoffi.struct('FILETIME', { dwLowDateTime: 'uint32_t', dwHighDateTime: 'uint32_t' });
  } catch (_) {}
  try {
    realKoffi.struct('CREDENTIALW', { Flags: 'uint32_t' });
  } catch (_) {}

  const registeredCalls = [];
  const wrappedKoffi = {
    struct: (...args) => realKoffi.struct(...args),
    pointer: (...args) => realKoffi.pointer(...args),
    out: (...args) => realKoffi.out(...args),
    sizeof: (...args) => realKoffi.sizeof(...args),
    encode: (...args) => realKoffi.encode(...args),
    decode: (...args) => realKoffi.decode(...args),
    load: (dllName) => ({
      func: (conv, name, ret, params) => {
        registeredCalls.push({ dllName, conv, name, ret, params });
        return () => 1;
      }
    })
  };

  const api = keyring.createWin32CredApi(wrappedKoffi);
  assert.ok(api.CREDENTIALW);
  assert.equal(realKoffi.sizeof(api.CREDENTIALW), 80);
  assert.ok(registeredCalls.some((c) => c.dllName === 'advapi32.dll' && c.name === 'CredWriteW' && c.conv === '__stdcall'));
  assert.ok(registeredCalls.some((c) => c.dllName === 'advapi32.dll' && c.name === 'CredReadW' && c.conv === '__stdcall'));

  const secretBuf = Buffer.from(keyring.serializeKeyringPayload({
    accessToken: 'ya29.win',
    refreshToken: '1//win-rt',
    expiryTimestamp: 1800000000,
    email: 'win@example.com'
  }), 'utf8');
  const rawStruct = Buffer.alloc(realKoffi.sizeof(api.CREDENTIALW));
  realKoffi.encode(rawStruct, api.CREDENTIALW, {
    Flags: 0,
    Type: 1,
    TargetName: 'gemini:antigravity',
    Comment: null,
    LastWritten: { dwLowDateTime: 0, dwHighDateTime: 0 },
    CredentialBlobSize: secretBuf.length,
    CredentialBlob: secretBuf,
    Persist: 2,
    AttributeCount: 0,
    Attributes: null,
    TargetAlias: null,
    UserName: 'antigravity'
  });
  const decoded = realKoffi.decode(rawStruct, api.CREDENTIALW);
  assert.equal(decoded.TargetName, 'gemini:antigravity');
  assert.equal(decoded.UserName, 'antigravity');
  assert.equal(decoded.CredentialBlobSize, secretBuf.length);

  // Oversized idToken (> 2560 bytes) drops optional id_token on Windows CredWriteW
  let writtenBuf = null;
  keyring.writeToSystemKeyring(
    {
      accessToken: 'ya29.win',
      refreshToken: '1//win-rt',
      expiryTimestamp: 1800000000,
      email: 'win@example.com',
      idToken: 'x'.repeat(3000)
    },
    {
      platform: 'win32',
      win32Cred: {
        write: (_target, _user, buf) => {
          writtenBuf = buf;
        }
      }
    }
  );
  assert.ok(writtenBuf && writtenBuf.length <= keyring.WIN32_CRED_MAX_BLOB_BYTES);
  const parsed = keyring.parseKeyringPayload(writtenBuf.toString('utf8'));
  assert.equal(parsed?.refreshToken, '1//win-rt');
});

test('Windows processManager uses UTF-8 PowerShell, filters Chromium helpers, finds custom paths, and cleans launch env', async () => {
  let psCommand = '';
  const winProcs = processManager.listProcesses({
    platform: 'win32',
    execFileSync: (_cmd, args) => {
      psCommand = String(args?.[3] || '');
      return '\uFEFF' + JSON.stringify([
        {
          ProcessId: 2001,
          Name: 'Antigravity.exe',
          ExecutablePath: 'C:\\Users\\雨娇\\AppData\\Local\\Programs\\Antigravity\\Antigravity.exe',
          CommandLine: '"C:\\Users\\雨娇\\AppData\\Local\\Programs\\Antigravity\\Antigravity.exe" --type=renderer --mojo-platform-channel-handle=42 --field-trial-handle=99'
        },
        {
          ProcessId: 2000,
          Name: 'Antigravity.exe',
          ExecutablePath: 'C:\\Users\\雨娇\\AppData\\Local\\Programs\\Antigravity\\Antigravity.exe',
          CommandLine: '"C:\\Users\\雨娇\\AppData\\Local\\Programs\\Antigravity\\Antigravity.exe" --user-data-dir="C:\\Users\\雨娇\\AppData\\Roaming\\Antigravity"'
        },
        {
          ProcessId: 2003,
          Name: 'Antigravity.exe',
          ExecutablePath: 'C:\\Users\\雨娇\\AppData\\Local\\Programs\\Antigravity\\Antigravity.exe',
          CommandLine: '"C:\\Users\\雨娇\\AppData\\Local\\Programs\\Antigravity\\Antigravity.exe" --standalone'
        },
        {
          ProcessId: 2002,
          Name: 'language_server_windows_x64.exe',
          ExecutablePath: 'C:\\Users\\雨娇\\AppData\\Local\\Programs\\Antigravity\\resources\\language_server_windows_x64.exe',
          CommandLine: '"language_server_windows_x64.exe" --antigravity'
        }
      ]);
    }
  });
  assert.ok(psCommand.includes('OutputEncoding = [System.Text.Encoding]::UTF8'));
  assert.equal(winProcs.length, 4);

  // Renderer & --standalone engine helpers are skipped; main process args are preserved with clean quotes
  const launchArgs = processManager.getArgsFromRunningProcess('classic', { listProcesses: () => winProcs });
  assert.deepEqual(launchArgs, ['--user-data-dir=C:\\Users\\雨娇\\AppData\\Roaming\\Antigravity']);
  assert.deepEqual(processManager.sanitizeRestartArgs(['--standalone', '--type=gpu-process', '--reuse-window']), ['--reuse-window']);

  // Registry fallback finds custom-drive Windows install when standard folders miss
  const regExe = processManager.getAntigravityExecutablePath('classic', {
    platform: 'win32',
    env: { LOCALAPPDATA: 'C:\\Users\\test\\AppData\\Local', ProgramFiles: 'C:\\Program Files', PATH: '' },
    listProcesses: () => [],
    fs: { existsSync: (p) => p === 'D:\\Apps\\Antigravity\\Antigravity.exe' },
    execFileSync: () => JSON.stringify([{
      DisplayName: 'Antigravity',
      InstallLocation: 'D:\\Apps\\Antigravity',
      DisplayIcon: '"D:\\Apps\\Antigravity\\Antigravity.exe",0'
    }])
  });
  assert.equal(regExe, 'D:\\Apps\\Antigravity\\Antigravity.exe');

  // startAntigravity sets cwd, strips ELECTRON_RUN_AS_NODE / NODE_OPTIONS, and sanitizes Chromium flags
  const spawned = [];
  processManager.startAntigravity(
    'classic',
    'D:\\Apps\\Antigravity\\Antigravity.exe',
    ['--type=renderer', '--mojo-platform-channel-handle=7', '--reuse-window'],
    {
      platform: 'win32',
      env: { PATH: 'C:\\Windows', ELECTRON_RUN_AS_NODE: '1', NODE_OPTIONS: '--inspect' },
      spawn: (cmd, args, opts) => {
        spawned.push({ cmd, args, opts });
        return { on: () => {}, unref: () => {} };
      }
    }
  );
  assert.equal(spawned.length, 1);
  assert.equal(spawned[0].cmd, 'D:\\Apps\\Antigravity\\Antigravity.exe');
  assert.deepEqual(spawned[0].args, ['--reuse-window']);
  assert.equal(spawned[0].opts.cwd, 'D:\\Apps\\Antigravity');
  assert.equal(spawned[0].opts.detached, true);
  assert.equal(spawned[0].opts.windowsHide, false);
  assert.equal(spawned[0].opts.env.ELECTRON_RUN_AS_NODE, undefined);
  assert.equal(spawned[0].opts.env.NODE_OPTIONS, undefined);

  // closeAntigravity on Windows force-kills PIDs and sweeps orphan language_server
  const killed = [];
  let listCount = 0;
  await processManager.closeAntigravity(20, 'classic', {
    platform: 'win32',
    listProcesses: () => {
      listCount += 1;
      if (listCount === 1) return winProcs;
      if (listCount === 2) return [];
      return [winProcs[3]];
    },
    terminatePid: (pid, force) => {
      killed.push({ pid, force });
      return true;
    },
    sleep: async () => {}
  });
  assert.ok(killed.some((k) => k.pid === 2000 && k.force === true));
  assert.ok(killed.some((k) => k.pid === 2001 && k.force === true));
  assert.ok(killed.some((k) => k.pid === 2002 && k.force === true));
});

test('POSIX processManager parses spaced executable paths, isolates Classic/IDE language servers, and ignores unreaped killed PIDs', async (t) => {
  const fileCredentials = require('../src/electron/antigravityManager/fileCredentials');

  // macOS ps with spaced `Antigravity IDE.app` path in both comm= and args=
  const macProcs = processManager.listProcesses({
    platform: 'darwin',
    execFileSync: (_cmd, args) => {
      if (args?.[1] === 'pid=,comm=') {
        return [
          '  501 /Applications/Antigravity IDE.app/Contents/MacOS/Antigravity IDE',
          '  502 /Applications/Antigravity IDE.app/Contents/Frameworks/Antigravity IDE Helper (Renderer).app/Contents/MacOS/Antigravity IDE Helper (Renderer)',
          '  503 /Applications/Antigravity.app/Contents/Resources/app/extensions/antigravity/bin/language_server_macos_arm',
          '  504 /Applications/Antigravity IDE.app/Contents/Resources/app/extensions/antigravity/bin/language_server_macos_arm'
        ].join('\n');
      }
      return [
        '  501 /Applications/Antigravity IDE.app/Contents/MacOS/Antigravity IDE --reuse-window --user-data-dir="/Users/me/Library/Application Support/Antigravity IDE" "/Users/me/project"',
        '  502 /Applications/Antigravity IDE.app/Contents/Frameworks/Antigravity IDE Helper (Renderer).app/Contents/MacOS/Antigravity IDE Helper (Renderer) --type=renderer',
        '  503 /Applications/Antigravity.app/Contents/Resources/app/extensions/antigravity/bin/language_server_macos_arm --antigravity',
        '  504 /Applications/Antigravity IDE.app/Contents/Resources/app/extensions/antigravity/bin/language_server_macos_arm --antigravity'
      ].join('\n');
    }
  });
  const ideMain = macProcs.find((p) => p.pid === 501);
  assert.equal(ideMain.exePath, '/Applications/Antigravity IDE.app/Contents/MacOS/Antigravity IDE');
  assert.equal(processManager.classifyProcess(ideMain.name, ideMain.exePath, ideMain.argv0, ideMain.args), 'ide');
  assert.equal(
    processManager.getUserDataDirFromProcess('ide', { listProcesses: () => macProcs }),
    '/Users/me/Library/Application Support/Antigravity IDE'
  );
  // Stripping spaced exePath must not leak `IDE.app/...` or `IDE` as positional restart args
  const ideRestartArgs = processManager.getArgsFromRunningProcess('ide', { listProcesses: () => macProcs });
  assert.deepEqual(ideRestartArgs, [
    '--reuse-window',
    '--user-data-dir=/Users/me/Library/Application Support/Antigravity IDE',
    '/Users/me/project'
  ]);

  // killLanguageServer(null) targets Classic ONLY and must NOT kill IDE's language server (504)
  const killedPids = [];
  const killedClassic = processManager.killLanguageServer(null, {
    listProcesses: () => macProcs,
    terminatePid: (pid) => {
      killedPids.push(pid);
      return true;
    }
  });
  assert.equal(killedClassic, 1);
  assert.deepEqual(killedPids, [503]);

  // waitForLanguageServerRespawn ignores unreaped old PID 503 and resolves only when new PID 600 spawns
  let poll = 0;
  const respawned = await processManager.waitForLanguageServerRespawn(null, 2000, {
    excludePids: [503],
    listProcesses: () => {
      poll += 1;
      if (poll === 1) return [macProcs[2], macProcs[3]]; // old Classic 503 still unreaped + IDE 504
      return [{ ...macProcs[2], pid: 600 }, macProcs[3]];
    },
    sleep: async () => {}
  });
  assert.equal(respawned, true);
  assert.equal(poll, 2);

  // macOS startAntigravity resolves .app bundle even when an ancestor dir contains `.app`
  const macSpawned = [];
  processManager.startAntigravity(
    'ide',
    '/Users/dev/my.app.bundle/Antigravity IDE.app/Contents/MacOS/Antigravity IDE',
    ['--reuse-window'],
    {
      platform: 'darwin',
      spawn: (cmd, args) => {
        macSpawned.push({ cmd, args });
        return { on: () => {}, unref: () => {} };
      }
    }
  );
  assert.equal(macSpawned[0].cmd, 'open');
  assert.deepEqual(macSpawned[0].args, ['-a', '/Users/dev/my.app.bundle/Antigravity IDE.app', '--args', '--reuse-window']);

  // Windows keyring decodes UTF-16LE + trailing NUL buffers
  const utf16Payload = Buffer.from(
    `${keyring.serializeKeyringPayload({ accessToken: 'ya29.u16', refreshToken: '1//u16-rt', expiryTimestamp: 1800000000, email: 'u16@example.com' })}\0\0`,
    'utf16le'
  );
  const parsedU16 = keyring.readFromSystemKeyring({
    platform: 'win32',
    win32Cred: { read: () => utf16Payload }
  });
  assert.equal(parsedU16?.refreshToken, '1//u16-rt');
  assert.equal(parsedU16?.email, 'u16@example.com');

  // fileCredentials preserves prior active email in google_accounts.json `old` array and handles non-finite expiry
  const gemDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-fc-'));
  t.after(() => fs.rmSync(gemDir, { recursive: true, force: true }));
  fileCredentials.writeFileCredentials(
    { accessToken: 'ya29.1', refreshToken: '1//r1', expiryTimestamp: Number.POSITIVE_INFINITY, email: 'first@example.com' },
    { geminiDir: gemDir }
  );
  fileCredentials.writeFileCredentials(
    { accessToken: 'ya29.2', refreshToken: '1//r2', expiryTimestamp: 1800000000, email: 'second@example.com' },
    { geminiDir: gemDir }
  );
  const googleAccounts = JSON.parse(fs.readFileSync(path.join(gemDir, 'google_accounts.json'), 'utf8'));
  assert.deepEqual(googleAccounts, { active: 'second@example.com', old: ['first@example.com'] });
});

test('async processManager, async keyring, lazy target exe lookup, and single-pass hot-switch avoid main-thread stalls', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-async-sw-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  // 1. listProcessesAsync runs non-blocking execFile and skips Linux [kernel_threads] readlink
  const readlinkTargets = [];
  const linuxProcs = await processManager.listProcessesAsync({
    platform: 'linux',
    execFile: (_cmd, args, _opts, cb) => {
      if (args?.[1] === 'pid=,comm=') {
        cb(null, '  2 kthreadd\n  701 antigravity\n', '');
      } else {
        cb(null, '  2 [kthreadd]\n  701 /opt/Antigravity/antigravity --reuse-window\n', '');
      }
    },
    readlink: async (p) => {
      readlinkTargets.push(p);
      return '/opt/Antigravity/antigravity';
    }
  });
  assert.deepEqual(readlinkTargets, ['/proc/701/exe']);
  assert.equal(linuxProcs.length, 2);
  assert.equal(linuxProcs[1].exePath, '/opt/Antigravity/antigravity');

  // 2. Async Linux keyring spawns secret-tool via stdin pipe without blocking
  const spawnedCmds = [];
  await keyring.writeToSystemKeyringAsync(
    { accessToken: 'ya29.async', refreshToken: '1//async-rt', expiryTimestamp: 1800000000, email: 'a@b.com' },
    {
      platform: 'linux',
      spawn: (cmd, args) => {
        let written = '';
        spawnedCmds.push({ cmd, args });
        const listeners = {};
        return {
          stderr: { setEncoding: () => {}, on: () => {} },
          stdin: {
            on: () => {},
            end: (chunk) => {
              written += String(chunk);
              setImmediate(() => listeners.close?.(0));
            }
          },
          on: (ev, fn) => { listeners[ev] = fn; },
          kill: () => {},
          get written() { return written; }
        };
      }
    }
  );
  assert.equal(spawnedCmds.length, 2);
  assert.equal(spawnedCmds[0].cmd, 'secret-tool');

  // 3. Hot-switch with Classic running NEVER probes uninstalled IDE executable and injects DB only ONCE
  const store = createAntigravityManagerStore({ baseDir: path.join(dir, 'store') });
  const saved = store.upsertAccount(
    {
      email: 'fast@example.com',
      subscriptionTier: 'ULTRA',
      deviceProfile: {
        machineId: 'auth0|user_fast',
        macMachineId: 'mac-fast',
        devDeviceId: 'dev-fast',
        sqmId: '{SQM-FAST}'
      }
    },
    {
      accessToken: 'ya29.fast',
      refreshToken: '1//fast-rt',
      expiryTimestamp: Math.floor(Date.now() / 1000) + 7200
    }
  );
  const exeLookups = [];
  const asyncInjectCalls = [];

  const res = await switcher.switchAccount({
    account: saved,
    tokenData: store.getAccountToken(saved.id),
    targetClient: 'auto',
    store,
    deps: {
      oauth: { ensureFreshToken: async (tok) => tok },
      stateDb: {
        getDbPath: () => path.join(dir, 'classic', 'state.vscdb'),
        injectTokenToDbAsync: async (dbPath, payload) => {
          asyncInjectCalls.push({ dbPath, payload });
        }
      },
      deviceProfile: {
        getStoragePath: () => path.join(dir, 'classic', 'storage.json'),
        writeDeviceProfileAsync: async () => {}
      },
      keyring: {
        writeToSystemKeyringAsync: async () => {}
      },
      fileCredentials: {
        writeFileCredentialsAsync: async () => {}
      },
      fs: {
        existsSync: () => true
      },
      processManager: {
        listProcessesAsync: async () => [{
          pid: 901,
          name: 'Antigravity',
          exePath: '/opt/Antigravity/antigravity',
          argv0: '/opt/Antigravity/antigravity',
          args: '/opt/Antigravity/antigravity'
        }],
        isAntigravityRunning: (target) => target !== 'ide',
        getAntigravityExecutablePathAsync: async (target) => {
          exeLookups.push(target);
          return '/opt/Antigravity/antigravity';
        },
        detectAntigravityVersionAsync: async () => '1.9.0',
        compareSemver: processManager.compareSemver,
        getArgsFromRunningProcess: () => [],
        getUserDataDirFromProcess: () => null,
        getLanguageServerPids: () => [902],
        killLanguageServerAsync: async () => 1,
        waitForLanguageServerRespawn: async () => true
      }
    }
  });

  assert.equal(res.ok, true);
  assert.equal(res.mode, 'hot');
  assert.equal(exeLookups.includes('ide'), false, 'must not probe uninstalled IDE executable when Classic is running');
  assert.equal(asyncInjectCalls.length, 2, 'v5.0.8 hot-switch writes SQLite pre-kill and re-asserts post-kill against dying language_server');
  assert.equal(asyncInjectCalls[0].payload.serviceMachineId, 'mac-fast');
  assert.equal(asyncInjectCalls[0].payload.storageServiceMachineId, 'dev-fast');
  assert.equal(asyncInjectCalls[1].payload.serviceMachineId, 'mac-fast');
  assert.equal(asyncInjectCalls[1].payload.storageServiceMachineId, 'dev-fast');
});

test('Windows keyring CredReadW decodes UTF-8 and UTF-16LE blobs via koffi.decode and never calls koffi.view', async () => {
  const realKoffi = require('koffi');
  const FILETIME = realKoffi.struct({ dwLowDateTime: 'uint32_t', dwHighDateTime: 'uint32_t' });
  const CREDENTIALW = realKoffi.struct({
    Flags: 'uint32_t',
    Type: 'uint32_t',
    TargetName: 'str16',
    Comment: 'void *',
    LastWritten: FILETIME,
    CredentialBlobSize: 'uint32_t',
    CredentialBlob: 'uint8_t *',
    Persist: 'uint32_t',
    AttributeCount: 'uint32_t',
    Attributes: 'void *',
    TargetAlias: 'void *',
    UserName: 'str16'
  });

  const makeApi = (blobBuf) => {
    const rawStruct = Buffer.alloc(realKoffi.sizeof(CREDENTIALW));
    realKoffi.encode(rawStruct, CREDENTIALW, {
      Flags: 0,
      Type: 1,
      TargetName: 'gemini:antigravity',
      Comment: null,
      LastWritten: { dwLowDateTime: 0, dwHighDateTime: 0 },
      CredentialBlobSize: blobBuf ? blobBuf.length : 0,
      CredentialBlob: blobBuf || null,
      Persist: 2,
      AttributeCount: 0,
      Attributes: null,
      TargetAlias: null,
      UserName: 'antigravity'
    });
    let viewCalled = 0;
    let freedPtr = null;
    let decodedBlobCalls = 0;
    const api = {
      CREDENTIALW,
      koffi: {
        view: () => {
          viewCalled += 1;
          throw new Error('koffi.view must never be called (aborts Electron V8 Sandbox)');
        },
        decode: (...args) => {
          if (args[1] === 'uint8_t') decodedBlobCalls += 1;
          return realKoffi.decode(...args);
        }
      },
      CredReadW: (target, type, flags, outPtr) => {
        assert.equal(target, 'gemini:antigravity');
        assert.equal(type, 1);
        assert.equal(flags, 0);
        outPtr[0] = rawStruct;
        return 1;
      },
      CredFree: (ptr) => {
        freedPtr = ptr;
      }
    };
    return {
      api,
      get viewCalled() { return viewCalled; },
      get freedPtr() { return freedPtr; },
      get decodedBlobCalls() { return decodedBlobCalls; },
      rawStruct
    };
  };

  // UTF-8 JSON credential
  const utf8Blob = Buffer.from(keyring.serializeKeyringPayload({
    accessToken: 'ya29.utf8',
    refreshToken: '1//win-utf8-rt',
    expiryTimestamp: 1800000000,
    email: 'utf8@example.com'
  }), 'utf8');
  const utf8Case = makeApi(utf8Blob);
  const utf8Res = keyring.readFromSystemKeyring({ platform: 'win32', win32CredApi: utf8Case.api });
  assert.deepEqual(utf8Res, { refreshToken: '1//win-utf8-rt', email: 'utf8@example.com' });
  assert.equal(utf8Case.viewCalled, 0);
  assert.equal(utf8Case.decodedBlobCalls, 1);
  assert.equal(utf8Case.freedPtr, utf8Case.rawStruct);

  // UTF-16LE + trailing NUL credential via async entrypoint
  const utf16Blob = Buffer.from(
    `${keyring.serializeKeyringPayload({
      accessToken: 'ya29.utf16',
      refreshToken: '1//win-utf16-rt',
      expiryTimestamp: 1800000000,
      email: 'utf16@example.com'
    })}\0\0`,
    'utf16le'
  );
  const utf16Case = makeApi(utf16Blob);
  const utf16Res = await keyring.readFromSystemKeyringAsync({ platform: 'win32', win32CredApi: utf16Case.api });
  assert.deepEqual(utf16Res, { refreshToken: '1//win-utf16-rt', email: 'utf16@example.com' });
  assert.equal(utf16Case.viewCalled, 0);
  assert.equal(utf16Case.decodedBlobCalls, 1);
  assert.equal(utf16Case.freedPtr, utf16Case.rawStruct);

  // Empty blob returns null cleanly and still calls CredFree
  const emptyCase = makeApi(null);
  assert.equal(keyring.readFromSystemKeyring({ platform: 'win32', win32CredApi: emptyCase.api }), null);
  assert.equal(emptyCase.viewCalled, 0);
  assert.equal(emptyCase.freedPtr, emptyCase.rawStruct);
});

test('Windows app.asar version parser, stdin-bridge desktop restart, child-worker filter, and atomic rename retry work end-to-end', async (t) => {
  const winFs = require('../src/electron/antigravityManager/winFs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-win-asar-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  // 1. Build a Chromium Pickle app.asar with NO unpacked resources/app directory
  const resourcesDir = path.join(dir, 'Programs', 'antigravity', 'resources');
  fs.mkdirSync(resourcesDir, { recursive: true });
  const exePath = path.join(dir, 'Programs', 'antigravity', 'Antigravity.exe');
  fs.writeFileSync(exePath, '');

  const pkgBytes = Buffer.from(JSON.stringify({ name: 'antigravity', productName: 'Antigravity', version: '2.36.0' }), 'utf8');
  const headerJsonBytes = Buffer.from(JSON.stringify({
    files: {
      'package.json': { size: pkgBytes.length, offset: '0' }
    }
  }), 'utf8');
  const alignedJsonLen = Math.ceil(headerJsonBytes.length / 4) * 4;
  const headerPayloadSize = 4 + alignedJsonLen;
  const headerTotalSize = 4 + headerPayloadSize;
  const preamble = Buffer.alloc(16 + alignedJsonLen);
  preamble.writeUInt32LE(4, 0);
  preamble.writeUInt32LE(headerTotalSize, 4);
  preamble.writeUInt32LE(headerPayloadSize, 8);
  preamble.writeUInt32LE(headerJsonBytes.length, 12);
  headerJsonBytes.copy(preamble, 16);
  fs.writeFileSync(path.join(resourcesDir, 'app.asar'), Buffer.concat([preamble, pkgBytes]));

  assert.equal(processManager.detectAntigravityVersion(exePath), '2.36.0');
  assert.equal(await processManager.detectAntigravityVersionAsync(exePath), '2.36.0');

  // 2. Filter Electron --ms-enable-electron-run-as-node / app.asar workers and prefer root GUI PID over child PID
  const mockWinProcs = [
    {
      pid: 3002,
      ppid: 3000,
      name: 'Antigravity.exe',
      exePath,
      argv0: exePath,
      args: `"${exePath}" --ms-enable-electron-run-as-node "${resourcesDir}\\app.asar\\out\\bootstrap-fork.js"`
    },
    {
      pid: 3003,
      ppid: 3000,
      name: 'Antigravity.exe',
      exePath,
      argv0: exePath,
      args: `"${exePath}" -- inspect-child`
    },
    {
      pid: 3000,
      ppid: 900,
      name: 'Antigravity.exe',
      exePath,
      argv0: exePath,
      args: `"${exePath}" --reuse-window`
    },
    {
      pid: 3010,
      ppid: 3000,
      name: 'language_server.exe',
      exePath: path.join(resourcesDir, 'bin', 'language_server.exe'),
      argv0: 'language_server.exe',
      args: `"${path.join(resourcesDir, 'bin', 'language_server.exe')}" --read_host_bridge_token_from_stdin --app_data_dir antigravity`
    }
  ];
  assert.equal(processManager.isHelperProcess(mockWinProcs[0].name, mockWinProcs[0].args, mockWinProcs[0].exePath), true);
  const mainRunning = processManager.getMainRunningInstances('classic', mockWinProcs);
  assert.equal(mainRunning[0].pid, 3000, 'root GUI process precedes child Antigravity.exe');
  assert.deepEqual(processManager.getArgsFromRunningProcess('classic', { listProcesses: () => mockWinProcs }), ['--reuse-window']);
  assert.equal(processManager.hasStdinBridgeLanguageServer('classic', { listProcesses: () => mockWinProcs }), true);

  // 3. When language_server uses --read_host_bridge_token_from_stdin, switchAccount skips doomed hot-switch and restarts cleanly
  const store = createAntigravityManagerStore({ baseDir: path.join(dir, 'store') });
  const saved = store.upsertAccount(
    { email: 'win236@example.com', subscriptionTier: 'PRO' },
    { accessToken: 'ya29.236', refreshToken: '1//236', expiryTimestamp: Math.floor(Date.now() / 1000) + 3600 }
  );
  let hotKillCalled = 0;
  let closedCount = 0;
  let startedCount = 0;
  let keyringWrites = 0;
  const sw = await switcher.switchAccount({
    account: saved,
    tokenData: store.getAccountToken(saved.id),
    targetClient: 'auto',
    store,
    deps: {
      oauth: { ensureFreshToken: async (tok) => tok },
      stateDb: {
        getDbPath: () => path.join(dir, 'Roaming', 'Antigravity', 'User', 'globalStorage', 'state.vscdb'),
        injectTokenToDbAsync: async () => {}
      },
      deviceProfile: {
        getStoragePath: () => path.join(dir, 'Roaming', 'Antigravity', 'User', 'globalStorage', 'storage.json'),
        readDeviceProfileAsync: async () => null,
        writeDeviceProfileAsync: async () => {},
        generateDeviceProfile: () => ({ machineId: 'm', macMachineId: 'mm', devDeviceId: 'd', sqmId: '{S}' })
      },
      keyring: { writeToSystemKeyringAsync: async () => { keyringWrites += 1; } },
      fileCredentials: { writeFileCredentialsAsync: async () => {} },
      fs: { existsSync: () => true },
      processManager: {
        listProcessesAsync: async () => mockWinProcs,
        isAntigravityRunning: (target) => target !== 'ide',
        getAntigravityExecutablePathAsync: async () => exePath,
        detectAntigravityVersionAsync: processManager.detectAntigravityVersionAsync,
        compareSemver: processManager.compareSemver,
        getArgsFromRunningProcess: (target, d) => processManager.getArgsFromRunningProcess(target, d),
        getUserDataDirFromProcess: () => null,
        hasStdinBridgeLanguageServer: (target, d) => processManager.hasStdinBridgeLanguageServer(target, d),
        killLanguageServerAsync: async () => { hotKillCalled += 1; return 1; },
        closeAntigravity: async () => { closedCount += 1; },
        startAntigravity: () => { startedCount += 1; }
      }
    }
  });
  assert.equal(sw.ok, true);
  assert.equal(sw.mode, 'restart');
  assert.equal(hotKillCalled, 0, 'skipped doomed hot-switch on stdin-bridge desktop server');
  assert.equal(closedCount, 1);
  assert.equal(startedCount, 1);
  assert.equal(keyringWrites, 1, 'detected 2.36.0 from app.asar and wrote Windows keyring');

  // 4. Atomic rename retries transient Windows EPERM / EBUSY before succeeding
  let syncAttempts = 0;
  winFs.renameAtomicSync('a.tmp', 'a.json', {
    platform: 'win32',
    sleepSync: () => {},
    fs: {
      renameSync: () => {
        syncAttempts += 1;
        if (syncAttempts < 3) {
          const err = new Error('locked');
          err.code = syncAttempts === 1 ? 'EPERM' : 'EBUSY';
          throw err;
        }
      }
    }
  });
  assert.equal(syncAttempts, 3);

  let asyncAttempts = 0;
  await winFs.renameAtomicAsync('b.tmp', 'b.json', {
    platform: 'win32',
    sleep: async () => {},
    rename: async () => {
      asyncAttempts += 1;
      if (asyncAttempts < 2) {
        const err = new Error('locked');
        err.code = 'EACCES';
        throw err;
      }
    }
  });
  assert.equal(asyncAttempts, 2);
});

test('parseRunningWslDistros and syncWslFileCredentialsAsync support UTF-16LE WSL output and existing .gemini dirs', async (t) => {
  const utf16Out = Buffer.from('\uFEFFUbuntu\r\nDebian\r\n', 'utf16le');
  assert.deepEqual(switcher.parseRunningWslDistros(utf16Out), ['Ubuntu', 'Debian']);
  assert.deepEqual(switcher.parseRunningWslDistros('Alpine\nUbuntu\n'), ['Alpine', 'Ubuntu']);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-wsl-sync-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));
  const writtenDirs = [];
  const fakeRoot = '\\\\wsl.localhost\\Ubuntu';
  const existingDirs = new Set([
    `${fakeRoot}\\root\\.gemini`,
    `${fakeRoot}\\home`,
    `${fakeRoot}\\home\\alice\\.gemini`
  ]);
  const count = await switcher.syncWslFileCredentialsAsync(
    { accessToken: 'ya29.wsl', refreshToken: '1//wsl', expiryTimestamp: 1800000000, email: 'wsl@example.com' },
    {
      platform: 'win32',
      execWsl: async () => Buffer.from('Ubuntu\r\n', 'utf16le'),
      fs: /** @type {any} */ ({
        existsSync: (p) => existingDirs.has(String(p)),
        statSync: () => ({ isDirectory: () => true }),
        readdirSync: (p) => (String(p) === `${fakeRoot}\\home`
          ? [{ name: 'alice', isDirectory: () => true }, { name: 'bob', isDirectory: () => true }]
          : [])
      }),
      fileCredentials: {
        writeFileCredentialsAsync: async (_tok, opts) => { writtenDirs.push(opts.geminiDir); }
      }
    }
  );
  assert.equal(count, 2);
  assert.deepEqual(writtenDirs, [`${fakeRoot}\\root\\.gemini`, `${fakeRoot}\\home\\alice\\.gemini`]);
});

test('Antigravity-Manager v5.0.7 PR #4251 isolates Classic shared files on agy switch and syncs/reloads WSL safely', async (t) => {
  const fileCredentials = require('../src/electron/antigravityManager/fileCredentials');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-v507-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  // 1. agySwitchSyncsSharedFile decision matches integration.rs
  assert.equal(switcher.agySwitchSyncsSharedFile('agy'), false);
  assert.equal(switcher.agySwitchSyncsSharedFile('AGY'), false);
  assert.equal(switcher.agySwitchSyncsSharedFile(null), true);
  assert.equal(switcher.agySwitchSyncsSharedFile('classic'), true);
  assert.equal(switcher.agySwitchSyncsSharedFile('ide'), true);

  // 2. writeAgyCliTokenToDir / switchAccount(agy) leaves Classic/Hub shared files untouched
  const geminiDir = path.join(tmpDir, '.gemini');
  fs.mkdirSync(path.join(geminiDir, 'antigravity'), { recursive: true });
  const sharedFiles = [
    'jetski-standalone-oauth-token',
    path.join('antigravity', 'antigravity-oauth-token'),
    'oauth_creds.json',
    'google_accounts.json'
  ];
  for (const rel of sharedFiles) {
    fs.writeFileSync(path.join(geminiDir, rel), 'old-classic-account', 'utf8');
  }

  const store = createAntigravityManagerStore({ baseDir: path.join(tmpDir, 'store') });
  const saved = store.upsertAccount(
    {
      email: 'agy-iso@example.com',
      deviceProfile: { machineId: 'm', macMachineId: 'mm', devDeviceId: 'd', sqmId: '{S}' }
    },
    {
      accessToken: 'ya29.agy_iso_acc',
      refreshToken: '1//agy_iso_refresh',
      expiryTimestamp: Math.floor(Date.now() / 1000) + 3600
    }
  );

  let keyringToken = null;
  const agySwitchRes = await switcher.switchAccount({
    account: saved,
    tokenData: store.getAccountToken(saved.id),
    targetClient: 'agy',
    store,
    deps: {
      platform: 'linux',
      geminiDir,
      oauth: { ensureFreshToken: async (tok) => tok },
      deviceProfile: { getStoragePath: () => '' },
      keyring: {
        writeToSystemKeyringAsync: async (tok) => { keyringToken = tok; },
        readFromSystemKeyringAsync: async () => ({ refreshToken: keyringToken?.refreshToken || '' })
      },
      fileCredentials
    }
  });
  assert.equal(agySwitchRes.ok, true);
  assert.equal(agySwitchRes.target, 'agy');
  for (const rel of sharedFiles) {
    assert.equal(
      fs.readFileSync(path.join(geminiDir, rel), 'utf8'),
      'old-classic-account',
      `agy switch must not overwrite shared file ${rel}`
    );
  }
  const agyTokenContent = fs.readFileSync(path.join(geminiDir, 'antigravity-cli', 'antigravity-oauth-token'), 'utf8');
  assert.ok(agyTokenContent.includes('1//agy_iso_refresh'));

  // 3. WSL agy reload targets exact /proc/<pid>/comm = agy, never pkill -f
  const reloadArgs = switcher.buildWslAgyReloadArgs('Ubuntu-24.04');
  assert.deepEqual(reloadArgs.slice(0, 5), ['-d', 'Ubuntu-24.04', '--', 'sh', '-c']);
  assert.ok(reloadArgs[5].includes('/proc/[0-9]*/comm'));
  assert.ok(reloadArgs[5].includes('kill -TERM'));
  assert.equal(reloadArgs[5].includes('pkill'), false);
  assert.equal(switcher.isAgyTargetProcess('agy'), true);
  assert.equal(switcher.isAgyTargetProcess('language_server'), false);
  assert.equal(switcher.isAgyTargetProcess('python3'), false);
  assert.equal(switcher.isAgyTargetProcess('agy-server'), false);
  assert.equal(switcher.isAgyTargetProcess('sh'), false);

  // 4. resolveWslReloadDistros skips entire distro if ANY home failed to sync (case-insensitive)
  const homes = [
    '\\\\wsl.localhost\\Ubuntu\\home\\alice',
    '\\\\wsl.localhost\\ubuntu\\home\\bob',
    '\\\\wsl$\\Debian\\home\\carol'
  ];
  assert.deepEqual(switcher.resolveWslReloadDistros(homes, [true, false, true]), ['Debian']);
  assert.deepEqual(switcher.resolveWslReloadDistros(homes, [false, true, true]), ['Debian']);
  assert.deepEqual(switcher.resolveWslReloadDistros(homes, [true, true, true]), ['Ubuntu', 'Debian']);

  // 5. syncWslFileCredentialsAsync(targetClient: 'agy') writes agy-only file, skips state.vscdb, and skips failed distro reload
  const agyWrittenDirs = [];
  let sharedWriteCalled = 0;
  let dbInjectCalled = 0;
  const reloadCalls = [];
  const wslExisting = new Set([
    '\\\\wsl.localhost\\Ubuntu\\home',
    '\\\\wsl.localhost\\Ubuntu\\home\\alice\\.gemini',
    '\\\\wsl.localhost\\Ubuntu\\home\\bob\\.gemini',
    '\\\\wsl.localhost\\Ubuntu\\home\\alice\\.antigravity-server\\data\\User\\globalStorage\\state.vscdb',
    '\\\\wsl.localhost\\Debian\\home',
    '\\\\wsl.localhost\\Debian\\home\\carol\\.gemini'
  ]);
  const wslAgyCount = await switcher.syncWslFileCredentialsAsync(
    { accessToken: 'ya29.wsl', refreshToken: '1//wsl-agy', expiryTimestamp: 1800000000, email: 'wsl@example.com' },
    {
      platform: 'win32',
      targetClient: 'agy',
      execWsl: async () => Buffer.from('Ubuntu\r\nDebian\r\n', 'utf16le'),
      execWslReload: async (distro, args) => { reloadCalls.push({ distro, args }); },
      fs: /** @type {any} */ ({
        existsSync: (p) => wslExisting.has(String(p)),
        statSync: () => ({ isDirectory: () => true }),
        readdirSync: (p) => {
          if (String(p) === '\\\\wsl.localhost\\Ubuntu\\home') {
            return [{ name: 'alice', isDirectory: () => true }, { name: 'bob', isDirectory: () => true }];
          }
          if (String(p) === '\\\\wsl.localhost\\Debian\\home') {
            return [{ name: 'carol', isDirectory: () => true }];
          }
          return [];
        }
      }),
      stateDb: /** @type {any} */ ({
        injectTokenToDbAsync: async () => { dbInjectCalled += 1; }
      }),
      fileCredentials: /** @type {any} */ ({
        writeAgyCliTokenToDirAsync: async (dir) => {
          if (dir.includes('\\bob\\')) throw new Error('EACCES');
          agyWrittenDirs.push(dir);
        },
        writeFileCredentialsAsync: async () => { sharedWriteCalled += 1; }
      })
    }
  );
  assert.equal(wslAgyCount, 2);
  assert.equal(sharedWriteCalled, 0, 'agy WSL sync must not call shared writeFileCredentialsAsync');
  assert.equal(dbInjectCalled, 0, 'agy WSL sync must skip state.vscdb injection');
  assert.deepEqual(agyWrittenDirs, [
    '\\\\wsl.localhost\\Ubuntu\\home\\alice\\.gemini',
    '\\\\wsl.localhost\\Debian\\home\\carol\\.gemini'
  ]);
  assert.equal(reloadCalls.length, 1, 'Ubuntu had partial failure so only Debian should reload');
  assert.equal(reloadCalls[0].distro, 'Debian');
  assert.ok(reloadCalls[0].args[5].includes('/proc/[0-9]*/comm'));
});

test('Antigravity 2.40+ unified keyring sync, Linux AppImage env sanitization, and Windows ACP target fallback work cleanly', async () => {
  // 1. buildUnifiedAppPayload preserves client-owned fields and base64 wrapping, and enforces Win32 2560-byte cap
  const existingLinux = JSON.stringify({
    token: { access_token: 'ya29.old', refresh_token: '1//old', token_type: 'Bearer', expiry: '2026-01-01T00:00:00Z' },
    auth_method: 'consumer',
    unified: true,
    id_token_email: 'old@example.com',
    writer_id: 'desktop-writer-42'
  });
  const updatedLinux = JSON.parse(keyring.buildUnifiedAppPayload(existingLinux, {
    accessToken: 'ya29.new',
    refreshToken: '1//new',
    expiryTimestamp: 1800000000,
    email: 'new@example.com',
    idToken: 'jwt.new'
  }, { platform: 'linux' }));
  assert.equal(updatedLinux.unified, true);
  assert.equal(updatedLinux.writer_id, 'desktop-writer-42');
  assert.equal(updatedLinux.token.refresh_token, '1//new');
  assert.equal(updatedLinux.id_token_email, 'new@example.com');
  assert.equal(updatedLinux.id_token, 'jwt.new');

  const updatedWin = keyring.buildUnifiedAppPayload(existingLinux, {
    accessToken: 'ya29.win',
    refreshToken: '1//win',
    expiryTimestamp: 1800000000,
    email: 'win@example.com',
    idToken: 'x'.repeat(3000)
  }, { platform: 'win32' });
  assert.ok(Buffer.byteLength(updatedWin, 'utf8') <= keyring.WIN32_CRED_MAX_BLOB_BYTES);
  const parsedWin = JSON.parse(updatedWin);
  assert.equal(parsedWin.writer_id, 'desktop-writer-42');
  assert.equal(parsedWin.id_token, undefined);

  const b64Wrapped = `go-keyring-base64:${Buffer.from(existingLinux, 'utf8').toString('base64')}`;
  const updatedMac = keyring.buildUnifiedAppPayload(b64Wrapped, {
    accessToken: 'ya29.mac',
    refreshToken: '1//mac',
    expiryTimestamp: 1800000000,
    email: 'mac@example.com'
  }, { platform: 'darwin' });
  assert.ok(updatedMac.startsWith('go-keyring-base64:'));
  assert.equal(keyring.parseKeyringPayload(updatedMac)?.refreshToken, '1//mac');

  // 2. syncUnifiedAppKeyringAsync updates existing Windows credential and skips gracefully when absent
  const winStore = new Map([['gemini:antigravity-unified', Buffer.from(existingLinux, 'utf8')]]);
  const syncRes = await keyring.syncUnifiedAppKeyringAsync(
    { accessToken: 'ya29.sync', refreshToken: '1//sync', expiryTimestamp: 1800000000, email: 'sync@example.com' },
    {
      platform: 'win32',
      win32Cred: {
        read: (t) => winStore.get(t) || null,
        write: (t, _u, buf) => { winStore.set(t, buf); }
      }
    }
  );
  assert.equal(syncRes.updated, true);
  const readBack = keyring.parseWin32CredentialBuffer(winStore.get('gemini:antigravity-unified'));
  assert.equal(readBack?.refreshToken, '1//sync');

  // 3. Linux AppImage env sanitization removes APPDIR entries from LD_LIBRARY_PATH
  const cleanEnv = keyring.sanitizeLinuxKeyringEnv({
    PATH: '/usr/bin',
    APPIMAGE: '/tmp/Token-Monitor.AppImage',
    APPDIR: '/tmp/.mount_TM123',
    OWD: '/home/user',
    LD_LIBRARY_PATH: '/tmp/.mount_TM123/usr/lib:/usr/local/lib'
  });
  assert.equal(cleanEnv?.APPIMAGE, undefined);
  assert.equal(cleanEnv?.APPDIR, undefined);
  assert.equal(cleanEnv?.LD_LIBRARY_PATH, '/usr/local/lib');
  assert.equal(keyring.sanitizeLinuxKeyringEnv({ PATH: '/usr/bin' }), undefined);

  // 4. Windows ACP fallback checks gemini:antigravity-acp then antigravity-acp@gemini, preserving projectId
  const probedTargets = [];
  const acpWinRead = await keyring.readRawSystemKeyringDetailedAsync({
    platform: 'win32',
    account: keyring.ACP_ACCOUNT,
    win32Cred: {
      read: (target) => {
        probedTargets.push(target);
        if (target === 'antigravity-acp@gemini') {
          return Buffer.from(JSON.stringify({ refresh_token: '1//win-acp-py', project_id: 'proj-acp-1' }), 'utf8');
        }
        return null;
      }
    }
  });
  assert.deepEqual(probedTargets, ['gemini:antigravity-acp', 'antigravity-acp@gemini']);
  assert.equal(acpWinRead.status, 'found');
  assert.deepEqual(keyring.parseWin32CredentialBuffer(/** @type {Buffer} */ (acpWinRead.raw)), {
    refreshToken: '1//win-acp-py',
    email: '',
    projectId: 'proj-acp-1'
  });

  // 5. Linux ACP falls back from username to account attribute, and ENOENT classifies as unavailable
  const linuxCalls = [];
  const linuxAcp = await keyring.readRawSystemKeyringDetailedAsync({
    platform: 'linux',
    account: keyring.ACP_ACCOUNT,
    execFile: (_cmd, args, _opts, cb) => {
      linuxCalls.push(args);
      if (args.includes('username')) {
        const err = new Error('exit 1');
        cb(err, '', '');
      } else {
        cb(null, JSON.stringify({ refresh_token: '1//linux-acp', project_id: 'proj-lnx' }), '');
      }
    }
  });
  assert.equal(linuxCalls.length, 2);
  assert.equal(linuxAcp.status, 'found');
  assert.equal(keyring.parseKeyringPayload(String(linuxAcp.raw))?.refreshToken, '1//linux-acp');

  const linuxMissingTool = await keyring.readRawSystemKeyringDetailedAsync({
    platform: 'linux',
    account: keyring.UNIFIED_ACCOUNT,
    execFile: (_cmd, _args, _opts, cb) => {
      const err = Object.assign(new Error('spawn secret-tool ENOENT'), { code: 'ENOENT' });
      cb(err, '', '');
    }
  });
  assert.equal(linuxMissingTool.status, 'unavailable');
  assert.equal(linuxMissingTool.code, 'ENOENT');

  // 6. Unified classic restart policy matches #4283
  assert.equal(switcher.requiresUnifiedClassicFullRestart('classic', false, '2.40.0', true, false), true);
  assert.equal(switcher.requiresUnifiedClassicFullRestart('classic', false, '2.39.0', true, true), false);
  assert.equal(switcher.requiresUnifiedClassicFullRestart('ide', true, '2.40.0', true, true), false);
  assert.equal(switcher.requiresUnifiedClassicFullRestart('agy', false, '2.40.0', true, true), false);
  assert.equal(switcher.requiresUnifiedClassicFullRestart('classic', false, null, false, true), true);
});

test('AGY CLI switch snapshots original state, awaits parallel writes, and rolls back + verifies on write or read-back failure', async (t) => {
  const { setTimeout: delay } = require('node:timers/promises');
  const fileCredentials = require('../src/electron/antigravityManager/fileCredentials');
  const { createAntigravityManagerService } = require('../src/electron/antigravityManager');

  const makeToken = (name) => ({
    email: `${name}@example.test`,
    accessToken: `ya29.test.${name}`,
    refreshToken: `1//test-${name}`,
    expiryTimestamp: Math.floor(Date.now() / 1000) + 3600
  });

  // 1. Consistent state across success, missing secret-tool, verification mismatch, file write error, and slow sibling write race
  for (const mode of ['success', 'missing-secret-tool', 'verification-mismatch', 'file-write-error', 'slow-file-race']) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), `agm-agy-tx-${mode}-`));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const baseDir = path.join(root, 'store');
    const geminiDir = path.join(root, '.gemini');
    const store = createAntigravityManagerStore({ baseDir });
    const a = store.upsertAccount({ email: makeToken('A').email }, makeToken('A'));
    const b = store.upsertAccount({ email: makeToken('B').email }, makeToken('B'));
    store.setActiveAccount('agy', a.id);
    fileCredentials.writeAgyCliCredentials(makeToken('A'), { geminiDir });
    const cliPath = path.join(geminiDir, 'antigravity-cli', 'antigravity-oauth-token');

    let ring = makeToken('A');
    /** @type {Record<string, any>} */
    const deps = {
      platform: 'linux',
      home: root,
      geminiDir,
      env: { HOME: root, PATH: root },
      keyring: {
        writeToSystemKeyringAsync: async (val) => {
          if (mode === 'slow-file-race') {
            await delay(5);
            throw new Error('keyring locked');
          }
          ring = val;
        },
        readFromSystemKeyringAsync: async () => (mode === 'verification-mismatch' ? makeToken('A') : ring)
      },
      deviceProfile: {
        getStoragePath: () => null,
        readDeviceProfileAsync: async () => null,
        generateDeviceProfile: () => ({})
      }
    };

    const oldPath = process.env.PATH;
    if (mode === 'missing-secret-tool') {
      process.env.PATH = root;
      delete deps.keyring;
    }
    if (mode === 'file-write-error') {
      deps.fileCredentials = {
        writeAgyCliCredentialsAsync: async () => {
          throw new Error('EACCES');
        }
      };
    } else if (mode === 'slow-file-race') {
      deps.fileCredentials = {
        writeAgyCliCredentialsAsync: async (payload, opts) => {
          await delay(45);
          return await fileCredentials.writeAgyCliCredentialsAsync(payload, opts);
        }
      };
    }

    const svc = createAntigravityManagerService({
      baseDir,
      switcherDeps: deps,
      fetch: async () => {
        throw new Error('unexpected fetch');
      }
    });

    try {
      const result = await svc.switchAccountTo(b.id, 'agy');
      await delay(60);
      const expectedLabel = mode === 'success' ? 'B' : 'A';
      assert.equal(result.ok, mode === 'success', `unexpected ok for ${mode}`);
      const activeId = svc.getState().activeAccounts.agy;
      const selected = activeId === a.id ? 'A' : (activeId === b.id ? 'B' : 'unknown');
      assert.equal(selected, expectedLabel, `manager active slot mismatch for ${mode}`);

      const fileRt = JSON.parse(fs.readFileSync(cliPath, 'utf8')).token.refresh_token;
      const fileOwner = fileRt === makeToken('A').refreshToken ? 'A' : (fileRt === makeToken('B').refreshToken ? 'B' : 'unknown');
      assert.equal(fileOwner, expectedLabel, `CLI credential file must match manager for ${mode}`);

      if (mode !== 'missing-secret-tool') {
        const ringOwner = ring.refreshToken === makeToken('A').refreshToken ? 'A' : (ring.refreshToken === makeToken('B').refreshToken ? 'B' : 'unknown');
        assert.equal(ringOwner, expectedLabel, `keyring must match manager for ${mode}`);
      }
    } finally {
      if (mode === 'missing-secret-tool') {
        process.env.PATH = oldPath;
      }
      svc.stop();
    }
  }

  // 2. Fresh host (no prior CLI file or keyring entry) removes partial file/keyring writes and restores unified keyring on failure
  const freshRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-agy-fresh-rollback-'));
  t.after(() => fs.rmSync(freshRoot, { recursive: true, force: true }));
  const freshStore = createAntigravityManagerStore({ baseDir: path.join(freshRoot, 'store') });
  const accB = freshStore.upsertAccount({ email: makeToken('B').email }, makeToken('B'));
  const freshGeminiDir = path.join(freshRoot, '.gemini');
  const freshCliPath = path.join(freshGeminiDir, 'antigravity-cli', 'antigravity-oauth-token');
  const unifiedBeforeRaw = JSON.stringify({
    token: { access_token: 'ya29.uniA', refresh_token: '1//uni-A', token_type: 'Bearer', expiry: '2026-01-01T00:00:00Z' },
    auth_method: 'consumer',
    unified: true,
    writer_id: 'desktop-w1'
  });
  /** @type {Map<string, Buffer>} */
  const winCreds = new Map([
    ['gemini:antigravity-unified', Buffer.from(unifiedBeforeRaw, 'utf8')]
  ]);

  await assert.rejects(
    () => switcher.switchAccount({
      account: accB,
      tokenData: freshStore.getAccountToken(accB.id),
      targetClient: 'agy',
      store: freshStore,
      deps: {
        platform: 'win32',
        geminiDir: freshGeminiDir,
        oauth: { ensureFreshToken: async (tok) => tok },
        deviceProfile: { getStoragePath: () => '', generateDeviceProfile: () => ({}) },
        win32Cred: {
          read: (target) => winCreds.get(target) || null,
          write: (target, _user, buf) => { winCreds.set(target, Buffer.from(buf)); },
          delete: (target) => { winCreds.delete(target); }
        },
        fileCredentials: {
          writeAgyCliCredentialsAsync: async (tok, opts) => {
            await fileCredentials.writeAgyCliCredentialsAsync(tok, opts);
            throw new Error('simulated post-write fs error');
          }
        }
      }
    }),
    /simulated post-write fs error/
  );

  assert.equal(fs.existsSync(freshCliPath), false, 'newly created CLI credential file must be removed on rollback');
  assert.equal(winCreds.has('gemini:antigravity'), false, 'newly written primary keyring credential must be deleted on rollback');
  assert.equal(
    winCreds.get('gemini:antigravity-unified')?.toString('utf8'),
    unifiedBeforeRaw,
    'unified keyring entry must be restored byte-for-byte on rollback'
  );
  assert.equal(freshStore.getStateForRenderer().activeAccounts.agy, null);
});

test('repro: Classic 2.42.0 unified session requires gemini:antigravity-unified write and lowercase config detection, while legacy <2.40 fallback remains allowed', async (t) => {
  const { execFileSync } = require('node:child_process');
  const fileCredentials = require('../src/electron/antigravityManager/fileCredentials');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-repro-unified-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const homeDir = path.join(root, 'home');
  const geminiDir = path.join(homeDir, '.gemini');
  const lowercaseScope = path.join(homeDir, '.config', 'antigravity', 'credential-user-scope');
  fs.mkdirSync(path.dirname(lowercaseScope), { recursive: true });
  fs.mkdirSync(geminiDir, { recursive: true });
  fs.writeFileSync(lowercaseScope, 'user', 'utf8');

  // 1. Linux lowercase ~/.config/antigravity/credential-user-scope must be detected
  const detectedMarkers = await switcher.detectUnifiedClassicSessionMarkersAsync({
    platform: 'linux',
    home: homeDir,
    geminiDir,
    env: { HOME: homeDir }
  });
  assert.equal(
    detectedMarkers.scopeExists,
    true,
    'Linux lowercase ~/.config/antigravity/credential-user-scope must be recognized'
  );

  const exp = Math.floor(Date.now() / 1000) + 7200;
  const tokA = {
    email: 'acct-a@example.test',
    accessToken: 'ya29.acct-a',
    refreshToken: '1//rt-acct-a',
    expiryTimestamp: exp
  };
  const tokB = {
    email: 'acct-b@example.test',
    accessToken: 'ya29.acct-b',
    refreshToken: '1//rt-acct-b',
    expiryTimestamp: exp
  };

  const { EventEmitter } = require('node:events');
  const makeMockLinuxKeyring = (secretMap, { failUnifiedWrite = false } = {}) => {
    const execFn = (_cmd, args, opts, cb) => {
      const done = typeof opts === 'function' ? opts : cb;
      const userIdx = args.indexOf('username');
      const acctIdx = args.indexOf('account');
      const key = userIdx >= 0 ? args[userIdx + 1] : (acctIdx >= 0 ? args[acctIdx + 1] : '');
      if (args[0] === 'lookup') {
        if (secretMap.has(key)) done(null, secretMap.get(key), '');
        else done(Object.assign(new Error('not found'), { code: 1 }), '', '');
        return;
      }
      if (args[0] === 'clear') {
        secretMap.delete(key);
        done(null, '', '');
        return;
      }
      done(new Error(`unexpected secret-tool execFile args: ${args.join(' ')}`), '', '');
    };
    const spawnFn = (cmd, args) => {
      const child = new EventEmitter();
      child.stdout = Object.assign(new EventEmitter(), { setEncoding: () => {} });
      child.stderr = Object.assign(new EventEmitter(), { setEncoding: () => {} });
      let buf = '';
      child.stdin = {
        on: () => {},
        write: (chunk) => { buf += String(chunk || ''); },
        end: (chunk) => {
          if (chunk) buf += String(chunk);
          process.nextTick(() => {
            if (cmd === 'secret-tool' && args[0] === 'store') {
              const userIdx = args.indexOf('username');
              const key = userIdx >= 0 ? args[userIdx + 1] : '';
              if (failUnifiedWrite && key === keyring.UNIFIED_ACCOUNT) {
                child.stderr.emit('data', Buffer.from('permission denied', 'utf8'));
                child.emit('close', 1);
                return;
              }
              secretMap.set(key, buf);
              child.emit('close', 0);
              return;
            }
            child.emit('close', 1);
          });
        }
      };
      child.kill = () => {};
      return child;
    };
    return { execFile: execFn, spawn: spawnFn };
  };

  const makeClassicDeps = (ver, krMocks, extra = {}) => ({
    platform: 'linux',
    home: homeDir,
    geminiDir,
    env: { HOME: homeDir },
    execFile: krMocks.execFile,
    spawn: krMocks.spawn,
    oauth: { ensureFreshToken: async (tok) => tok },
    fileCredentials,
    deviceProfile: {
      getStoragePath: () => path.join(homeDir, '.config', 'antigravity', 'User', 'globalStorage', 'storage.json'),
      readDeviceProfileAsync: async () => null,
      writeDeviceProfileAsync: async () => {},
      syncClassicAppStorageOnboardingAsync: async () => {},
      generateDeviceProfile: () => ({ machineId: 'm1', macMachineId: 'mm1', devDeviceId: 'd1', sqmId: '{S1}' })
    },
    stateDb: {
      getDbPath: () => path.join(homeDir, '.config', 'antigravity', 'User', 'globalStorage', 'state.vscdb'),
      injectTokenToDbAsync: async () => {}
    },
    processManager: {
      listProcessesAsync: async () => [],
      isAntigravityRunning: () => false,
      getAntigravityExecutablePathAsync: async () => '/opt/Antigravity/antigravity',
      detectAntigravityVersionAsync: async () => ver,
      detectAntigravityVersion: () => ver,
      compareSemver: processManager.compareSemver,
      getArgsFromRunningProcess: () => [],
      getUserDataDirFromProcess: () => null,
      hasStdinBridgeLanguageServer: () => false,
      closeAntigravity: async () => {},
      startAntigravity: () => ({ pid: 9100 })
    },
    ...extra
  });

  // 1b. Classic 2.43.1 (>= 2.40.0) activates unified session on first switch even before
  // ~/.gemini/antigravity-unified-session exists: creates gemini:antigravity-unified from template,
  // verifies read-back, and publishes ~/.gemini/antigravity-unified-session (v5.0.8 integration.rs).
  const storeScopeOnly = createAntigravityManagerStore({ baseDir: path.join(root, 'store-scope-only') });
  storeScopeOnly.upsertAccount({ email: tokA.email }, tokA);
  const savedBScopeOnly = storeScopeOnly.upsertAccount({ email: tokB.email }, tokB);
  const secretsScopeOnly = new Map([
    [keyring.DEFAULT_ACCOUNT, keyring.serializeKeyringPayload(tokA)]
  ]);
  const scopeOnlyDeps = makeClassicDeps('2.43.1', makeMockLinuxKeyring(secretsScopeOnly));
  const scopeOnlyPlan = await switcher.resolveSwitchPlanAsync({
    targetClient: 'classic',
    deps: scopeOnlyDeps
  });
  assert.equal(scopeOnlyPlan.unifiedMarkers.scopeExists, true);
  assert.equal(scopeOnlyPlan.unifiedMarkers.markerExists, false);
  assert.equal(scopeOnlyPlan.usesUnifiedSession, true, 'Classic >= 2.40.0 activates unified session');
  assert.equal(scopeOnlyPlan.unifiedClassicSession, true, 'Classic 2.40+ always uses full restart');
  const scopeOnlyOutcome = await switcher.switchAccount({
    account: savedBScopeOnly,
    tokenData: storeScopeOnly.getAccountToken(savedBScopeOnly.id),
    targetClient: 'classic',
    store: storeScopeOnly,
    deps: scopeOnlyDeps
  });
  assert.equal(scopeOnlyOutcome.ok, true, 'Classic 2.43.1 creates unified keyring and succeeds on clean not_found');
  assert.ok(secretsScopeOnly.has(keyring.UNIFIED_ACCOUNT), 'first switch on Classic 2.43.1 must create gemini:antigravity-unified');
  assert.equal(fs.existsSync(path.join(geminiDir, 'antigravity-unified-session')), true, 'unified session marker must be published after verified write');

  // 2. Classic 2.42.0 unified session when keyring lookup is unavailable/locked must fail closed
  // instead of silently succeeding on ordinary keyring alone
  const storeLockedUnified = createAntigravityManagerStore({ baseDir: path.join(root, 'store-locked') });
  storeLockedUnified.upsertAccount({ email: tokA.email }, tokA);
  const savedBLocked = storeLockedUnified.upsertAccount({ email: tokB.email }, tokB);
  const secretsLockedUnified = new Map([
    [keyring.DEFAULT_ACCOUNT, keyring.serializeKeyringPayload(tokA)]
  ]);
  const baseLockedMocks = makeMockLinuxKeyring(secretsLockedUnified);
  const lockedMocks = {
    spawn: baseLockedMocks.spawn,
    execFile: (cmd, args, opts, cb) => {
      if (cmd === 'secret-tool' && args[0] === 'lookup' && args.includes(keyring.UNIFIED_ACCOUNT)) {
        const err = new Error('Secret Service locked');
        err.code = 1;
        cb(err, '', 'Cannot create an item in a locked collection');
        return;
      }
      baseLockedMocks.execFile(cmd, args, opts, cb);
    }
  };
  let lockedUnifiedOutcome = null;
  let lockedUnifiedThrew = false;
  try {
    lockedUnifiedOutcome = await switcher.switchAccount({
      account: savedBLocked,
      tokenData: storeLockedUnified.getAccountToken(savedBLocked.id),
      targetClient: 'classic',
      store: storeLockedUnified,
      deps: makeClassicDeps('2.42.0', lockedMocks)
    });
  } catch (_) {
    lockedUnifiedThrew = true;
  }
  assert.equal(
    lockedUnifiedThrew || lockedUnifiedOutcome?.ok === false,
    true,
    'Classic 2.42.0 unified session must fail closed when gemini:antigravity-unified lookup is unavailable/locked'
  );

  // 3. Classic 2.42.0 unified session where gemini:antigravity-unified write throws must NOT swallow the error and report ok:true
  const storeThrowUnified = createAntigravityManagerStore({ baseDir: path.join(root, 'store-throw') });
  storeThrowUnified.upsertAccount({ email: tokA.email }, tokA);
  const savedBThrow = storeThrowUnified.upsertAccount({ email: tokB.email }, tokB);
  const existingUnifiedA = JSON.stringify({
    token: {
      access_token: tokA.accessToken,
      refresh_token: tokA.refreshToken,
      token_type: 'Bearer',
      expiry: new Date(tokA.expiryTimestamp * 1000).toISOString()
    },
    auth_method: 'consumer',
    unified: true,
    id_token_email: tokA.email,
    writer_id: 'desktop-writer-242'
  });
  const secretsThrowUnified = new Map([
    [keyring.DEFAULT_ACCOUNT, keyring.serializeKeyringPayload(tokA)],
    [keyring.UNIFIED_ACCOUNT, existingUnifiedA]
  ]);
  let throwUnifiedOutcome = null;
  let throwUnifiedRejected = false;
  try {
    throwUnifiedOutcome = await switcher.switchAccount({
      account: savedBThrow,
      tokenData: storeThrowUnified.getAccountToken(savedBThrow.id),
      targetClient: 'classic',
      store: storeThrowUnified,
      deps: makeClassicDeps('2.42.0', makeMockLinuxKeyring(secretsThrowUnified, { failUnifiedWrite: true }))
    });
  } catch (_) {
    throwUnifiedRejected = true;
  }
  assert.equal(
    throwUnifiedRejected || throwUnifiedOutcome?.ok === false,
    true,
    'Classic 2.42.0 must fail when gemini:antigravity-unified update fails instead of leaving unified keyring on account A'
  );

  // 4. Legacy pre-2.40 Classic (2.39.0) without unified session markers still allows fallback without unified entry
  const legacyHome = path.join(root, 'legacy-home');
  const legacyGemini = path.join(legacyHome, '.gemini');
  fs.mkdirSync(legacyGemini, { recursive: true });
  const storeLegacy = createAntigravityManagerStore({ baseDir: path.join(root, 'store-legacy') });
  const savedBLegacy = storeLegacy.upsertAccount({ email: tokB.email }, tokB);
  const secretsLegacy = new Map([
    [keyring.DEFAULT_ACCOUNT, keyring.serializeKeyringPayload(tokA)]
  ]);
  const legacyOutcome = await switcher.switchAccount({
    account: savedBLegacy,
    tokenData: storeLegacy.getAccountToken(savedBLegacy.id),
    targetClient: 'classic',
    store: storeLegacy,
    deps: makeClassicDeps('2.39.0', makeMockLinuxKeyring(secretsLegacy), {
      home: legacyHome,
      geminiDir: legacyGemini,
      env: { HOME: legacyHome }
    })
  });
  assert.equal(legacyOutcome.ok, true, 'pre-2.40 Classic without unified markers remains compatible');

  // 5. Private D-Bus + temporary gnome-keyring-daemon integration check on Linux (never touches user login keyring)
  if (process.platform === 'linux') {
    let hasKeyringTools = false;
    try {
      // POSIX `command -v` in dash only checks its first operand; test each binary separately.
      execFileSync(
        'sh',
        [
          '-c',
          'command -v dbus-run-session >/dev/null 2>&1 && command -v dbus-daemon >/dev/null 2>&1 && command -v gnome-keyring-daemon >/dev/null 2>&1 && command -v secret-tool >/dev/null 2>&1'
        ],
        { stdio: 'ignore' }
      );
      hasKeyringTools = true;
    } catch (_) {}
    if (hasKeyringTools) {
      const krTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-priv-dbus-'));
      t.after(() => fs.rmSync(krTmp, { recursive: true, force: true }));
      const privHome = path.join(krTmp, 'home');
      const privData = path.join(krTmp, 'data');
      const privCfg = path.join(krTmp, 'cfg');
      const privRun = path.join(krTmp, 'run');
      fs.mkdirSync(path.join(privHome, '.gemini'), { recursive: true });
      fs.mkdirSync(path.join(privCfg, 'antigravity'), { recursive: true });
      fs.mkdirSync(privData, { recursive: true });
      fs.mkdirSync(privRun, { recursive: true, mode: 0o700 });
      fs.writeFileSync(path.join(privHome, '.gemini', 'antigravity-unified-session'), '1', 'utf8');
      fs.writeFileSync(path.join(privCfg, 'antigravity', 'credential-user-scope'), 'user', 'utf8');

      const runnerScript = path.join(krTmp, 'run-in-private-keyring.js');
      const switcherPath = require.resolve('../src/electron/antigravityManager/switcher');
      const storePath = require.resolve('../src/electron/antigravityManager/store');
      const keyringPath = require.resolve('../src/electron/antigravityManager/keyring');
      const pmPath = require.resolve('../src/electron/antigravityManager/processManager');
      fs.writeFileSync(runnerScript, [
        `'use strict';`,
        `const fs = require('node:fs');`,
        `const path = require('node:path');`,
        `const switcher = require(${JSON.stringify(switcherPath)});`,
        `const { createAntigravityManagerStore } = require(${JSON.stringify(storePath)});`,
        `const keyring = require(${JSON.stringify(keyringPath)});`,
        `const processManager = require(${JSON.stringify(pmPath)});`,
        `(async () => {`,
        `  const home = process.env.HOME;`,
        `  const geminiDir = path.join(home, '.gemini');`,
        `  const exp = Math.floor(Date.now() / 1000) + 7200;`,
        `  const tokA = { email: 'priv-a@example.test', accessToken: 'ya29.pa', refreshToken: '1//pa', expiryTimestamp: exp };`,
        `  const tokB = { email: 'priv-b@example.test', accessToken: 'ya29.pb', refreshToken: '1//pb', expiryTimestamp: exp };`,
        `  await keyring.writeToSystemKeyringAsync(tokA, { platform: 'linux', env: process.env });`,
        `  const store = createAntigravityManagerStore({ baseDir: path.join(home, 'mgr') });`,
        `  const savedB = store.upsertAccount({ email: tokB.email }, tokB);`,
        `  let ok = false;`,
        `  try {`,
        `    const res = await switcher.switchAccount({`,
        `      account: savedB,`,
        `      tokenData: store.getAccountToken(savedB.id),`,
        `      targetClient: 'classic',`,
        `      store,`,
        `      deps: {`,
        `        platform: 'linux',`,
        `        home,`,
        `        geminiDir,`,
        `        env: process.env,`,
        `        oauth: { ensureFreshToken: async (tok) => tok },`,
        `        deviceProfile: {`,
        `          getStoragePath: () => path.join(process.env.XDG_CONFIG_HOME, 'antigravity', 'User', 'globalStorage', 'storage.json'),`,
        `          readDeviceProfileAsync: async () => null,`,
        `          writeDeviceProfileAsync: async () => {},`,
        `          syncClassicAppStorageOnboardingAsync: async () => {},`,
        `          generateDeviceProfile: () => ({ machineId: 'm', macMachineId: 'mm', devDeviceId: 'd', sqmId: '{S}' })`,
        `        },`,
        `        stateDb: {`,
        `          getDbPath: () => path.join(process.env.XDG_CONFIG_HOME, 'antigravity', 'User', 'globalStorage', 'state.vscdb'),`,
        `          injectTokenToDbAsync: async () => {}`,
        `        },`,
        `        processManager: {`,
        `          listProcessesAsync: async () => [],`,
        `          isAntigravityRunning: () => false,`,
        `          getAntigravityExecutablePathAsync: async () => '/opt/Antigravity/antigravity',`,
        `          detectAntigravityVersionAsync: async () => '2.42.0',`,
        `          detectAntigravityVersion: () => '2.42.0',`,
        `          compareSemver: processManager.compareSemver,`,
        `          getArgsFromRunningProcess: () => [],`,
        `          getUserDataDirFromProcess: () => null,`,
        `          hasStdinBridgeLanguageServer: () => false,`,
        `          closeAntigravity: async () => {},`,
        `          startAntigravity: () => ({ pid: 9200 })`,
        `        }`,
        `      }`,
        `    });`,
        `    ok = Boolean(res && res.ok);`,
        `  } catch (_) {`,
        `    ok = false;`,
        `  }`,
        `  const unifiedDetail = await keyring.readRawSystemKeyringDetailedAsync({`,
        `    platform: 'linux',`,
        `    account: keyring.UNIFIED_ACCOUNT,`,
        `    env: process.env`,
        `  });`,
        `  const parsedUnified = unifiedDetail.raw ? JSON.parse(unifiedDetail.raw) : null;`,
        `  process.stdout.write(JSON.stringify({`,
        `    ok,`,
        `    unifiedStatus: unifiedDetail.status,`,
        `    unifiedRt: parsedUnified?.token?.refresh_token || '',`,
        `    markerExists: fs.existsSync(path.join(process.env.HOME, '.gemini', 'antigravity-unified-session'))`,
        `  }) + '\\n');`,
        `})();`
      ].join('\n'), 'utf8');

      const rawOut = execFileSync(
        'dbus-run-session',
        [
          '--',
          'sh',
          '-c',
          'eval "$(printf \'\\n\' | gnome-keyring-daemon --unlock --components=secrets 2>/dev/null)"; exec "$1" "$2"',
          'sh',
          process.execPath,
          runnerScript
        ],
        {
          timeout: 15_000,
          encoding: 'utf8',
          env: {
            PATH: process.env.PATH || '/usr/bin:/bin',
            HOME: privHome,
            XDG_DATA_HOME: privData,
            XDG_CONFIG_HOME: privCfg,
            XDG_RUNTIME_DIR: privRun,
            DISPLAY: '',
            WAYLAND_DISPLAY: '',
            ...(process.env.ELECTRON_RUN_AS_NODE ? { ELECTRON_RUN_AS_NODE: '1', ELECTRON_NO_ASAR: '1' } : {})
          }
        }
      );
      const parsedPriv = JSON.parse(rawOut.trim().split('\n').pop() || '{}');
      assert.equal(parsedPriv.ok, true, 'v5.0.8 private D-Bus keyring creates & verifies unified entry on clean not_found');
      assert.equal(parsedPriv.unifiedStatus, 'found');
      assert.equal(parsedPriv.unifiedRt, '1//pb');
      assert.equal(parsedPriv.markerExists, true);
    }
  }
});

test('Linux closeAntigravity signals only target Classic main process first, preserves sibling instance, SIGKILLs only owned survivors, and blocks writes when exit is unconfirmed', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-close-order-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const profA = path.join(dir, 'profile-a');
  const profB = path.join(dir, 'profile-b');
  const mainBin = '/opt/Antigravity/antigravity';
  const lsBin = '/opt/Antigravity/resources/app/extensions/antigravity/bin/language_server_linux_x64';

  // Case 1: Graceful exit — main process 6100 receives SIGTERM first and cleanly reaps its GPU + language_server children;
  // sibling Classic instance 6200 on --user-data-dir=profB receives ZERO signals!
  let liveProcs = [
    { pid: 6100, ppid: 1, startTime: 1000, name: 'antigravity', exePath: mainBin, argv0: mainBin, args: `${mainBin} --user-data-dir=${profA}` },
    { pid: 6101, ppid: 6100, startTime: 1002, name: 'antigravity', exePath: mainBin, argv0: mainBin, args: `${mainBin} --type=gpu-process` },
    { pid: 6102, ppid: 6100, startTime: 1005, name: 'language_server_linux_x64', exePath: lsBin, argv0: lsBin, args: `${lsBin} --override_ide_name antigravity --subclient_type hub` },
    { pid: 6200, ppid: 1, startTime: 2000, name: 'antigravity', exePath: mainBin, argv0: mainBin, args: `${mainBin} --user-data-dir=${profB}` },
    { pid: 6201, ppid: 6200, startTime: 2004, name: 'language_server_linux_x64', exePath: lsBin, argv0: lsBin, args: `${lsBin} --override_ide_name antigravity --subclient_type hub` }
  ];
  const deliveredSignals = [];
  const targetInstanceA = processManager.describeDesktopInstances('classic', liveProcs, { platform: 'linux' })
    .instances
    .find((i) => i.mainPid === 6100);
  assert.ok(targetInstanceA);

  await processManager.closeAntigravity(2, 'classic', {
    platform: 'linux',
    targetInstance: targetInstanceA,
    sleep: async () => {},
    listProcesses: async () => liveProcs,
    terminatePid: (pid, force) => {
      const sig = force ? 'SIGKILL' : 'SIGTERM';
      deliveredSignals.push({ pid, sig });
      if (pid === 6100 && sig === 'SIGTERM') {
        // Electron before-quit cleanly shuts down main + GPU + language_server children
        liveProcs = liveProcs.filter((p) => ![6100, 6101, 6102].includes(p.pid));
      }
      return true;
    }
  });
  assert.deepEqual(deliveredSignals, [{ pid: 6100, sig: 'SIGTERM' }], 'Linux graceful close must send SIGTERM ONLY to target main process first');
  assert.deepEqual(liveProcs.map((p) => p.pid), [6200, 6201], 'sibling Classic profile must remain untouched');

  // Case 2: Main exits on SIGTERM, but one owned child survivor (6302) hangs past timeout -> SIGKILL ONLY 6302
  let stuckChildProcs = [
    { pid: 6300, ppid: 1, startTime: 3000, name: 'antigravity', exePath: mainBin, argv0: mainBin, args: `${mainBin} --user-data-dir=${profA}` },
    { pid: 6302, ppid: 6300, startTime: 3005, name: 'language_server_linux_x64', exePath: lsBin, argv0: lsBin, args: `${lsBin} --override_ide_name antigravity --subclient_type hub` },
    { pid: 6200, ppid: 1, startTime: 2000, name: 'antigravity', exePath: mainBin, argv0: mainBin, args: `${mainBin} --user-data-dir=${profB}` }
  ];
  const signalsCase2 = [];
  const targetInstanceStuckChild = processManager.describeDesktopInstances('classic', stuckChildProcs, { platform: 'linux' })
    .instances
    .find((i) => i.mainPid === 6300);
  await processManager.closeAntigravity(1, 'classic', {
    platform: 'linux',
    gracefulTimeoutMs: 60,
    targetInstance: targetInstanceStuckChild,
    listProcesses: async () => stuckChildProcs,
    terminatePid: (pid, force) => {
      const sig = force ? 'SIGKILL' : 'SIGTERM';
      signalsCase2.push({ pid, sig });
      if (pid === 6300 && sig === 'SIGTERM') {
        // Main exits, orphaned child 6302 reparents to init (ppid=1) with same startTime 3005
        stuckChildProcs = stuckChildProcs
          .filter((p) => p.pid !== 6300)
          .map((p) => (p.pid === 6302 ? { ...p, ppid: 1 } : p));
      } else if (pid === 6302 && sig === 'SIGKILL') {
        stuckChildProcs = stuckChildProcs.filter((p) => p.pid !== 6302);
      }
      return true;
    }
  });
  assert.deepEqual(signalsCase2, [
    { pid: 6300, sig: 'SIGTERM' },
    { pid: 6302, sig: 'SIGKILL' }
  ]);
  assert.deepEqual(stuckChildProcs.map((p) => p.pid), [6200]);

  // Case 3: Unkillable target process -> throws PROCESS_CLOSE_UNCONFIRMED and switcher writes ZERO credentials!
  const unkillableProcs = [
    { pid: 6400, ppid: 1, startTime: 4000, name: 'antigravity', exePath: mainBin, argv0: mainBin, args: mainBin }
  ];
  let credWrites = 0;
  const store = createAntigravityManagerStore({ baseDir: path.join(dir, 'store') });
  const exp = Math.floor(Date.now() / 1000) + 7200;
  const accB = store.upsertAccount({ email: 'b@example.test' }, {
    email: 'b@example.test',
    accessToken: 'ya29.b',
    refreshToken: '1//b',
    expiryTimestamp: exp
  });
  await assert.rejects(
    () => switcher.switchAccount({
      account: accB,
      tokenData: store.getAccountToken(accB.id),
      targetClient: 'classic',
      forceRestart: true,
      store,
      deps: {
        platform: 'linux',
        home: dir,
        geminiDir: path.join(dir, '.gemini'),
        listProcessesAsync: async () => unkillableProcs,
        listProcesses: () => unkillableProcs,
        oauth: { ensureFreshToken: async (tok) => tok },
        keyring: {
          readRawSystemKeyringDetailedAsync: async () => ({ status: 'found', raw: '{}' }),
          writeToSystemKeyringAsync: async () => { credWrites += 1; },
          syncUnifiedAppKeyringAsync: async () => { credWrites += 1; return { updated: true }; }
        },
        fileCredentials: {
          writeFileCredentialsAsync: async () => { credWrites += 1; }
        },
        stateDb: {
          getDbPath: () => path.join(dir, 'state.vscdb'),
          injectTokenToDbAsync: async () => { credWrites += 1; }
        },
        deviceProfile: {
          getStoragePath: () => path.join(dir, 'storage.json'),
          readDeviceProfileAsync: async () => null,
          writeDeviceProfileAsync: async () => { credWrites += 1; },
          syncClassicAppStorageOnboardingAsync: async () => { credWrites += 1; },
          generateDeviceProfile: () => ({ machineId: 'm', macMachineId: 'mm', devDeviceId: 'd', sqmId: '{S}' })
        },
        processManager: {
          ...processManager,
          listProcessesAsync: async () => unkillableProcs,
          listProcesses: () => unkillableProcs,
          getAntigravityExecutablePathAsync: async () => mainBin,
          detectAntigravityVersionAsync: async () => '2.39.0',
          closeAntigravity: (_secs, target, opts) => processManager.closeAntigravity(1, target, {
            ...opts,
            platform: 'linux',
            gracefulTimeoutMs: 40,
            sleep: async () => {},
            listProcesses: async () => unkillableProcs,
            terminatePid: () => true
          })
        }
      }
    }),
    (err) => err?.code === 'PROCESS_CLOSE_UNCONFIRMED'
  );
  assert.equal(credWrites, 0, 'zero credentials may be written when target desktop exit cannot be confirmed');
});

test('keyring syncUnifiedAppKeyringAsync fails closed on read-back mismatch and startAntigravity captures async spawn failure', async () => {
  const { EventEmitter } = require('node:events');
  const exp = Math.floor(Date.now() / 1000) + 7200;
  const tokA = { email: 'a@example.test', accessToken: 'ya29.a', refreshToken: '1//rt-a', expiryTimestamp: exp };
  const tokB = { email: 'b@example.test', accessToken: 'ya29.b', refreshToken: '1//rt-b', expiryTimestamp: exp };
  const staleUnifiedRaw = JSON.stringify({
    token: { access_token: tokA.accessToken, refresh_token: tokA.refreshToken, token_type: 'Bearer', expiry: '2027-01-01T00:00:00Z' },
    unified: true,
    writer_id: 'w1'
  });

  // Simulate store returning exit 0 while secret-tool lookup still returns stale account A
  await assert.rejects(
    () => keyring.syncUnifiedAppKeyringAsync(tokB, {
      platform: 'linux',
      requireExisting: true,
      execFile: (_cmd, _args, opts, cb) => {
        const done = typeof opts === 'function' ? opts : cb;
        done(null, staleUnifiedRaw, '');
      },
      spawn: () => {
        const child = new EventEmitter();
        child.stdout = Object.assign(new EventEmitter(), { setEncoding: () => {} });
        child.stderr = Object.assign(new EventEmitter(), { setEncoding: () => {} });
        child.stdin = {
          on: () => {},
          write: () => {},
          end: () => process.nextTick(() => child.emit('close', 0))
        };
        return child;
      }
    }),
    (err) => err?.code === 'UNIFIED_KEYRING_MISMATCH'
  );

  // startAntigravity launch handle captures async spawn 'error' and early non-zero 'exit'
  const fakeChildErr = new EventEmitter();
  fakeChildErr.pid = 0;
  fakeChildErr.unref = () => {};
  const handleErr = processManager.startAntigravity('classic', '/nonexistent/antigravity', [], {
    platform: 'linux',
    spawn: () => {
      process.nextTick(() => fakeChildErr.emit('error', Object.assign(new Error('ENOENT'), { code: 'ENOENT' })));
      return fakeChildErr;
    }
  });
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(handleErr?.getSpawnError()?.code, 'ENOENT');

  const fakeChildExit = new EventEmitter();
  fakeChildExit.pid = 9988;
  fakeChildExit.unref = () => {};
  const handleExit = processManager.startAntigravity('classic', '/opt/Antigravity/antigravity', [], {
    platform: 'linux',
    spawn: () => {
      process.nextTick(() => fakeChildExit.emit('exit', 133, 'SIGTRAP'));
      return fakeChildExit;
    }
  });
  await new Promise((r) => setTimeout(r, 15));
  assert.deepEqual(handleExit?.getExitInfo() && {
    code: handleExit.getExitInfo().code,
    signal: handleExit.getExitInfo().signal
  }, { code: 133, signal: 'SIGTRAP' });

  // cleanSpawnEnv strips Linux AppImage mount variables and APPDIR segments from LD_LIBRARY_PATH
  const cleanLinuxSpawnEnv = processManager.cleanSpawnEnv({
    PATH: '/usr/bin',
    APPIMAGE: '/home/user/Token-Monitor.AppImage',
    APPDIR: '/tmp/.mount_Token-XYZ',
    OWD: '/home/user',
    ARGV0: '/home/user/Token-Monitor.AppImage',
    APPIMAGE_EXTRACT_AND_RUN: '1',
    ELECTRON_RUN_AS_NODE: '1',
    NODE_OPTIONS: '--require /tmp/foo.cjs',
    LD_LIBRARY_PATH: '/tmp/.mount_Token-XYZ/usr/lib:/tmp/.mount_Token-XYZ:/usr/local/lib'
  }, 'linux');
  assert.equal(cleanLinuxSpawnEnv.APPIMAGE, undefined);
  assert.equal(cleanLinuxSpawnEnv.APPDIR, undefined);
  assert.equal(cleanLinuxSpawnEnv.OWD, undefined);
  assert.equal(cleanLinuxSpawnEnv.ARGV0, undefined);
  assert.equal(cleanLinuxSpawnEnv.APPIMAGE_EXTRACT_AND_RUN, undefined);
  assert.equal(cleanLinuxSpawnEnv.ELECTRON_RUN_AS_NODE, undefined);
  assert.equal(cleanLinuxSpawnEnv.NODE_OPTIONS, undefined);
  assert.equal(cleanLinuxSpawnEnv.LD_LIBRARY_PATH, '/usr/local/lib');
});

test('processManager reads app.asar strictly via unpatched rawFs without leaking Electron ASAR handles and detects Antigravity updater', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-asar-rawfs-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const exePath = path.join(dir, 'Antigravity.exe');
  const resourcesDir = path.join(dir, 'resources');
  fs.mkdirSync(resourcesDir, { recursive: true });
  fs.writeFileSync(exePath, '', 'utf8');

  // Build a minimal valid Chromium Pickle app.asar containing package.json ("2.43.1")
  const pkgContent = Buffer.from(JSON.stringify({ name: 'antigravity', version: '2.43.1' }), 'utf8');
  const headerJson = Buffer.from(JSON.stringify({
    files: {
      'package.json': { size: pkgContent.length, offset: '0' }
    }
  }), 'utf8');
  const paddedLen = Math.ceil(headerJson.length / 4) * 4;
  const headerPickle = Buffer.alloc(16 + paddedLen);
  headerPickle.writeUInt32LE(4, 0);
  headerPickle.writeUInt32LE(8 + paddedLen, 4);
  headerPickle.writeUInt32LE(4 + paddedLen, 8);
  headerPickle.writeUInt32LE(headerJson.length, 12);
  headerJson.copy(headerPickle, 16);
  const asarPath = path.join(resourcesDir, 'app.asar');
  fs.writeFileSync(asarPath, Buffer.concat([headerPickle, pkgContent]));

  // Patched `fs` must NEVER be called with any `.asar` path (otherwise Electron caches a permanent OS lock)
  const patchedFs = {
    existsSync: (p) => {
      assert.equal(String(p).toLowerCase().includes('.asar'), false, `patched fs.existsSync must not touch ${p}`);
      return fs.existsSync(p);
    },
    readFileSync: (p, enc) => {
      assert.equal(String(p).toLowerCase().includes('.asar'), false, `patched fs.readFileSync must not touch ${p}`);
      return fs.readFileSync(p, enc);
    },
    promises: {
      readFile: async (p, enc) => {
        assert.equal(String(p).toLowerCase().includes('.asar'), false, `patched fs.promises.readFile must not touch ${p}`);
        return fs.promises.readFile(p, enc);
      }
    }
  };

  let openSyncCount = 0;
  let closeSyncCount = 0;
  let openAsyncCount = 0;
  let closeAsyncCount = 0;
  const trackedRawFs = {
    openSync: (...a) => {
      const fd = fs.openSync(...a);
      openSyncCount += 1;
      return fd;
    },
    readSync: (...a) => fs.readSync(...a),
    closeSync: (fd) => {
      closeSyncCount += 1;
      return fs.closeSync(fd);
    },
    existsSync: (...a) => fs.existsSync(...a),
    readFileSync: (...a) => fs.readFileSync(...a),
    promises: {
      open: async (...a) => {
        const h = await fs.promises.open(...a);
        openAsyncCount += 1;
        const origClose = h.close.bind(h);
        h.close = async () => {
          closeAsyncCount += 1;
          return origClose();
        };
        return h;
      },
      readFile: (...a) => fs.promises.readFile(...a)
    }
  };

  assert.equal(processManager.detectAntigravityVersion(exePath, { fs: patchedFs, rawFs: trackedRawFs }), '2.43.1');
  assert.equal(openSyncCount, closeSyncCount, 'sync ASAR open/close counts must match exactly');
  assert.ok(openSyncCount >= 1);

  assert.equal(await processManager.detectAntigravityVersionAsync(exePath, { fs: patchedFs, rawFs: trackedRawFs }), '2.43.1');
  assert.equal(openAsyncCount, closeAsyncCount, 'async ASAR open/close counts must match exactly');
  assert.ok(openAsyncCount >= 1);

  // Antigravity updater detection
  assert.equal(processManager.isAntigravityUpdaterProcess({
    name: 'Antigravity-x64.exe',
    exePath: 'C:\\Users\\dev\\AppData\\Local\\antigravity-updater\\pending\\Antigravity-x64.exe',
    args: '"C:\\Users\\dev\\AppData\\Local\\antigravity-updater\\pending\\Antigravity-x64.exe" --updated'
  }), true);
  assert.equal(processManager.isAntigravityUpdaterProcess({
    name: 'Antigravity.exe',
    exePath: 'C:\\Users\\dev\\AppData\\Local\\Programs\\antigravity\\Antigravity.exe',
    args: '"C:\\Users\\dev\\AppData\\Local\\Programs\\antigravity\\Antigravity.exe"'
  }), false);
  assert.equal(processManager.isAntigravityUpdaterProcess({
    name: 'Token Monitor.exe',
    exePath: 'F:\\Token Monitor\\Token Monitor.exe',
    args: '"F:\\Token Monitor\\Token Monitor.exe"'
  }), false);
});

test('keyring.buildUnifiedAppPayload aligns unified flag with explicit oauthClientKey while preserving unspecified payloads', () => {
  const baseRaw = JSON.stringify({
    token: { access_token: 'ya29.old', refresh_token: '1//old', token_type: 'Bearer', expiry: '2027-01-01T00:00:00Z' },
    auth_method: 'consumer',
    unified: true,
    id_token_email: 'old@example.test',
    writer_id: 'w-243'
  });
  const exp = Math.floor(Date.now() / 1000) + 3600;

  // Standard consumer OAuth client (1071006060591-...) clears unified flag so Antigravity refreshes via consumer client
  const stdOut = JSON.parse(keyring.buildUnifiedAppPayload(baseRaw, {
    accessToken: 'ya29.std',
    refreshToken: '1//std',
    expiryTimestamp: exp,
    email: 'std@example.test',
    oauthClientKey: 'antigravity_enterprise'
  }));
  assert.equal(stdOut.unified, false);
  assert.equal(stdOut.writer_id, 'w-243');
  assert.equal(stdOut.token.refresh_token, '1//std');

  // Unified/GCP OAuth client (884354919052-...) keeps unified: true
  const gcpOut = JSON.parse(keyring.buildUnifiedAppPayload(baseRaw, {
    accessToken: 'ya29.gcp',
    refreshToken: '1//gcp',
    expiryTimestamp: exp,
    email: 'gcp@example.test',
    oauthClientKey: 'antigravity_gcp'
  }));
  assert.equal(gcpOut.unified, true);

  // Unspecified oauthClientKey preserves existing unified flag verbatim
  const unspecifiedOut = JSON.parse(keyring.buildUnifiedAppPayload(baseRaw, {
    accessToken: 'ya29.unk',
    refreshToken: '1//unk',
    expiryTimestamp: exp,
    email: 'unk@example.test'
  }));
  assert.equal(unspecifiedOut.unified, true);
});

test('processManager preserves cold-start editor launches opening .mjs/.js files or plugin folders while excluding lingering agy-node workers', () => {
  const exePath = 'C:\\Users\\dev\\AppData\\Local\\Programs\\Antigravity\\Antigravity.exe';

  // 1. Cold-start editor launch opening a script file or a plugin directory directly from Explorer
  const editorOpeningScriptProcs = [
    {
      pid: 4100,
      ppid: 1200,
      startTime: 5000,
      name: 'Antigravity.exe',
      exePath,
      argv0: exePath,
      args: `"${exePath}" "D:\\workspace\\server.mjs"`
    }
  ];
  assert.equal(processManager.isHelperProcess('Antigravity.exe', editorOpeningScriptProcs[0].args, exePath), false);
  assert.deepEqual(
    processManager.getMainRunningInstances('classic', editorOpeningScriptProcs, { platform: 'win32' }).map((p) => p.pid),
    [4100]
  );
  assert.equal(
    processManager.isAntigravityRunning('classic', { platform: 'win32', listProcesses: () => editorOpeningScriptProcs }),
    true
  );
  assert.deepEqual(
    processManager.getArgsFromRunningProcess('classic', { platform: 'win32', listProcesses: () => editorOpeningScriptProcs }),
    ['D:\\workspace\\server.mjs']
  );

  const editorOpeningPluginFolderProcs = [
    {
      pid: 4200,
      ppid: 1200,
      startTime: 6000,
      name: 'Antigravity.exe',
      exePath,
      argv0: exePath,
      args: `"${exePath}" "C:\\Users\\dev\\.gemini\\config\\plugins\\my-plugin"`
    }
  ];
  assert.equal(processManager.isHelperProcess('Antigravity.exe', editorOpeningPluginFolderProcs[0].args, exePath), false);
  assert.deepEqual(
    processManager.getMainRunningInstances('classic', editorOpeningPluginFolderProcs, { platform: 'win32' }).map((p) => p.pid),
    [4200]
  );

  // 2. Desktop GUI has exited; only a lingering agy-node background worker tree remains
  const lingeringAgyNodeOnly = [
    {
      pid: 5100,
      ppid: 1200,
      startTime: 7000,
      name: 'cmd.exe',
      exePath: 'C:\\Windows\\system32\\cmd.exe',
      argv0: 'C:\\Windows\\system32\\cmd.exe',
      args: 'C:\\Windows\\system32\\cmd.exe /c ""C:\\Users\\dev\\AppData\\Roaming\\Antigravity\\bin\\agy-node.cmd" D:\\tools\\daemon.js"'
    },
    {
      pid: 5101,
      ppid: 5100,
      startTime: 7005,
      name: 'Antigravity.exe',
      exePath,
      argv0: exePath,
      args: `"${exePath}" D:\\tools\\daemon.js`
    }
  ];
  assert.deepEqual(
    processManager.getMainRunningInstances('classic', lingeringAgyNodeOnly, { platform: 'win32' }),
    []
  );
  assert.equal(
    processManager.isAntigravityRunning('classic', { platform: 'win32', listProcesses: () => lingeringAgyNodeOnly }),
    false
  );
});

test('v5.0.8 unified keyring formats, macOS security -i, marker verification, target isolation, ACP v5.0.8, and WSL verified scope', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-v508-sw-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const oauth = require('../src/electron/antigravityManager/oauth');
  const desktopSwitchSnapshot = require('../src/electron/antigravityManager/desktopSwitchSnapshot');
  const deviceProfile = require('../src/electron/antigravityManager/deviceProfile');
  const fileCredentials = require('../src/electron/antigravityManager/fileCredentials');

  // 1. buildUnifiedAppPayload: prefers secondary unifiedChannel, decodes historical base64 everywhere,
  //    never writes go-keyring-base64: on Win32/Linux (#4354), preserves on macOS, drops Win32 >2560B id_token
  const legacyB64 = `go-keyring-base64:${Buffer.from(JSON.stringify({
    auth_method: 'consumer',
    unified: false,
    token: { access_token: 'ya29.old', refresh_token: '1//old' }
  }), 'utf8').toString('base64')}`;

  const dualToken = {
    email: 'dual@example.test',
    accessToken: 'ya29.legacy-primary',
    refreshToken: '1//legacy-primary',
    expiryTimestamp: 1800000000,
    oauthClientKey: oauth.BUILTIN_ENTERPRISE_CLIENT_KEY,
    idToken: 'x'.repeat(2700),
    channelTokens: {
      [oauth.BUILTIN_UNIFIED_CLIENT_KEY]: {
        accessToken: 'ya29.unified-sec',
        refreshToken: '1//unified-sec',
        expiresIn: 3600,
        expiryTimestamp: 1800000000,
        tokenType: 'Bearer',
        isGcpTos: false,
        idToken: 'y'.repeat(2700)
      }
    }
  };

  const winPayload = keyring.buildUnifiedAppPayload(legacyB64, dualToken, { platform: 'win32' });
  assert.equal(winPayload.startsWith('go-keyring-base64:'), false, 'Win32 must write plain UTF-8 JSON (#4354)');
  assert.ok(Buffer.byteLength(winPayload, 'utf8') <= 2560, 'Win32 payload must stay within 2560B credential limit');
  const winObj = JSON.parse(winPayload);
  assert.equal(winObj.unified, true, 'secondary 884 unifiedChannel sets unified=true');
  assert.equal(winObj.token.refresh_token, '1//unified-sec');
  assert.equal(winObj.token.access_token, 'ya29.unified-sec');
  assert.equal(winObj.id_token, undefined, 'oversized id_token must be dropped on Win32');

  const linuxPayload = keyring.buildUnifiedAppPayload(legacyB64, dualToken, { platform: 'linux' });
  assert.equal(linuxPayload.startsWith('go-keyring-base64:'), false, 'Linux must write plain UTF-8 JSON (#4354)');
  const macPayload = keyring.buildUnifiedAppPayload(legacyB64, dualToken, { platform: 'darwin' });
  assert.equal(macPayload.startsWith('go-keyring-base64:'), true, 'macOS preserves go-keyring-base64 wrapper');

  // 2. macOS security -i uses stdin interactive mode with -U in-place update for antigravity-unified (no secret in argv)
  const macSpawnCalls = [];
  await keyring.writeRawSystemKeyringAsync('{"secret":"top-secret"}', {
    platform: 'darwin',
    account: keyring.UNIFIED_ACCOUNT,
    spawn: (cmd, args) => {
      let stdinBuf = '';
      const listeners = {};
      return {
        stderr: { setEncoding: () => {}, on: () => {} },
        stdin: {
          on: () => {},
          end: (chunk) => {
            stdinBuf += String(chunk);
            macSpawnCalls.push({ cmd, args, stdin: stdinBuf });
            setImmediate(() => listeners.close?.(0));
          }
        },
        on: (ev, fn) => { listeners[ev] = fn; },
        kill: () => {}
      };
    }
  });
  assert.equal(macSpawnCalls.length, 1);
  assert.equal(macSpawnCalls[0].cmd, 'security');
  assert.deepEqual(macSpawnCalls[0].args, ['-i']);
  assert.match(macSpawnCalls[0].stdin, /add-generic-password -U -s "gemini" -a "antigravity-unified"/);
  assert.equal(macSpawnCalls[0].args.join(' ').includes('top-secret'), false, 'secret must never appear in argv');

  // 3. syncUnifiedSessionAsync fails closed on symlink marker & never publishes marker if read-back fails
  const symGemini = path.join(dir, 'sym-gemini');
  fs.mkdirSync(symGemini, { recursive: true });
  const dummyTarget = path.join(dir, 'dummy-target');
  fs.writeFileSync(dummyTarget, 'x', 'utf8');
  fs.symlinkSync(dummyTarget, path.join(symGemini, 'antigravity-unified-session'));
  await assert.rejects(
    () => keyring.syncUnifiedSessionAsync(
      { email: 'a@test.com', accessToken: 'ya29.a', refreshToken: '1//a', expiryTimestamp: 1800000000 },
      { platform: 'linux', geminiDir: symGemini, version: '2.42.0' }
    ),
    /Invalid Unified session marker/
  );

  // 4. desktopSwitchSnapshot captures & restores unified_marker + storage.serviceMachineId
  const snapHome = path.join(dir, 'snap-home');
  const snapGemini = path.join(snapHome, '.gemini');
  const snapStorageDir = path.join(snapHome, '.config', 'Antigravity', 'User', 'globalStorage');
  fs.mkdirSync(snapGemini, { recursive: true });
  fs.mkdirSync(snapStorageDir, { recursive: true });
  const snapStoragePath = path.join(snapStorageDir, 'storage.json');
  fs.writeFileSync(snapStoragePath, JSON.stringify({
    'telemetry.machineId': 'orig-m',
    'telemetry.macMachineId': 'orig-mm',
    'telemetry.devDeviceId': 'orig-dev',
    'telemetry.sqmId': '{ORIG}',
    'storage.serviceMachineId': 'orig-dev'
  }), 'utf8');

  const snapDeps = {
    platform: 'linux',
    home: snapHome,
    geminiDir: snapGemini,
    env: { HOME: snapHome },
    deviceProfile: {
      getStoragePath: () => snapStoragePath,
      getAppStorageCandidatePaths: () => []
    },
    stateDb: {
      getDbPath: () => '',
      snapshotManagedStateDbRows: () => ({ status: 'absent', rows: new Map() })
    },
    keyring: {
      DEFAULT_ACCOUNT: keyring.DEFAULT_ACCOUNT,
      UNIFIED_ACCOUNT: keyring.UNIFIED_ACCOUNT,
      parseKeyringPayload: keyring.parseKeyringPayload,
      readRawSystemKeyringDetailedAsync: async () => ({ status: 'not_found', raw: null }),
      writeRawSystemKeyringAsync: async () => {},
      deleteRawSystemKeyringAsync: async () => {}
    }
  };
  const captured = await desktopSwitchSnapshot.captureDesktopSwitchSnapshotAsync({
    effectiveTarget: 'classic',
    syncAgyCli: false,
    deps: snapDeps
  });
  assert.equal(captured.ok, true);
  assert.equal(captured.snapshot.files.get('unified_marker')?.status, 'absent');

  // Simulate switch writing unified_marker + updating storage.serviceMachineId
  deviceProfile.writeDeviceProfile(snapStoragePath, {
    machineId: 'new-m',
    macMachineId: 'new-mm',
    devDeviceId: 'new-dev',
    sqmId: '{NEW}'
  });
  assert.equal(JSON.parse(fs.readFileSync(snapStoragePath, 'utf8'))['storage.serviceMachineId'], 'new-dev');
  const markerFile = path.join(snapGemini, 'antigravity-unified-session');
  fs.writeFileSync(markerFile, '', 'utf8');
  await desktopSwitchSnapshot.recordPostWriteFootprintAsync(captured.snapshot, ['unified_marker', 'storage_json'], snapDeps);

  const restored = await desktopSwitchSnapshot.restoreDesktopSwitchSnapshotAsync(captured.snapshot, snapDeps);
  assert.equal(restored.ok, true);
  assert.equal(fs.existsSync(markerFile), false, 'restore must remove unified_marker that was absent before switch');
  assert.equal(JSON.parse(fs.readFileSync(snapStoragePath, 'utf8'))['storage.serviceMachineId'], 'orig-dev');

  // 5. fileCredentials target isolation + flush verification + v5.0.8 ACP format
  const fcGemini = path.join(dir, 'fc-gemini');
  await fileCredentials.writeFileCredentialsAsync(
    { accessToken: 'ya29.ide', refreshToken: '1//ide-rt', expiryTimestamp: 1800000000, email: 'ide@test.com' },
    { geminiDir: fcGemini, target: fileCredentials.FILE_CREDENTIAL_TARGET.SHARED }
  );
  assert.equal(fs.existsSync(path.join(fcGemini, 'jetski-standalone-oauth-token')), true);
  assert.equal(fs.existsSync(path.join(fcGemini, 'antigravity', 'antigravity-oauth-token')), false, 'SHARED target must NOT overwrite Hub Desktop token');

  const flushRes = await fileCredentials.ensureFileCredentialsFlushedAsync(
    { accessToken: 'ya29.ide', refreshToken: '1//ide-rt', expiryTimestamp: 1800000000, email: 'ide@test.com' },
    { geminiDir: fcGemini, target: fileCredentials.FILE_CREDENTIAL_TARGET.SHARED, retryWaitMs: 1 }
  );
  assert.equal(flushRes.verified, true);
  assert.equal(flushRes.retried, false);

  const acpGemini = path.join(dir, 'acp-gemini');
  const acpSubDir = path.join(acpGemini, 'antigravity-acp');
  fs.mkdirSync(acpSubDir, { recursive: true });
  fs.writeFileSync(path.join(acpSubDir, 'acp_token.json'), JSON.stringify({ refresh_token: '1//acp-rt', project_id: 'kept-proj-123' }), 'utf8');
  await fileCredentials.writeAcpCredentialsAsync(
    { accessToken: 'ya29.acp', refreshToken: '1//acp-rt', expiryTimestamp: 1800000000, email: 'acp@test.com', oauthClientKey: oauth.BUILTIN_UNIFIED_CLIENT_KEY },
    { geminiDir: acpGemini }
  );
  const acpDoc = JSON.parse(fs.readFileSync(path.join(acpSubDir, 'acp_token.json'), 'utf8'));
  assert.equal(acpDoc.refresh_token, '1//acp-rt');
  assert.equal(acpDoc.token_uri, 'https://oauth2.googleapis.com/token');
  assert.equal(acpDoc.project_id, 'kept-proj-123', 'ACP write must preserve existing project_id for matching account');
  assert.ok(Array.isArray(acpDoc.scopes) && acpDoc.scopes.some((s) => s.includes('aicode')));
  const settingsDoc = JSON.parse(fs.readFileSync(path.join(acpSubDir, 'settings.json'), 'utf8'));
  assert.equal(settingsDoc.auth?.type, 'oauth-personal');

  // 6. probeWslAgyStatusAsync + validateWslHomesAgainstVerifiedScope fail-closed behavior
  const activeWsl = await switcher.probeWslAgyStatusAsync({
    platform: 'win32',
    execWsl: async () => 'Ubuntu\nDebian\n',
    probeWslDistro: async (distro) => (distro === 'Debian' ? 0 : 1)
  });
  assert.equal(activeWsl.status, 'active_in_distro');
  assert.equal(activeWsl.distro, 'Debian');

  const unavailWsl = await switcher.probeWslAgyStatusAsync({
    platform: 'win32',
    execWsl: async () => 'Ubuntu\n',
    probeWslDistro: async () => null
  });
  assert.equal(unavailWsl.status, 'probe_unavailable');

  const idleWsl = await switcher.probeWslAgyStatusAsync({
    platform: 'win32',
    execWsl: async () => 'Ubuntu\n',
    probeWslDistro: async () => 1
  });
  assert.equal(idleWsl.status, 'safe_idle');
  assert.equal(
    switcher.validateWslHomesAgainstVerifiedScope(['\\\\wsl.localhost\\Ubuntu\\home\\dev'], idleWsl.verifiedScope).ok,
    true
  );
  assert.equal(
    switcher.validateWslHomesAgainstVerifiedScope(['\\\\wsl.localhost\\Arch\\home\\dev'], idleWsl.verifiedScope).ok,
    false,
    'drifted unverified WSL distro must be rejected'
  );
  assert.equal(
    switcher.validateWslHomesAgainstVerifiedScope(['\\\\wsl.localhost\\Ubuntu\\home\\dev'], { kind: 'denied', reason: 'off' }).ok,
    false
  );

  // 7. Linux locked GNOME Keyring where `secret-tool lookup` returns rc=1 with empty stderr must fail closed via busctl/search
  const lockedBusctlRes = await keyring.readRawSystemKeyringDetailedAsync({
    platform: 'linux',
    account: keyring.UNIFIED_ACCOUNT,
    probeLinuxLocked: true,
    execFile: (cmd, args, _opts, cb) => {
      if (cmd === 'secret-tool' && args[0] === 'lookup') {
        const err = new Error('exit 1');
        err.code = 1;
        cb(err, '', '');
        return;
      }
      if (cmd === 'busctl') {
        cb(null, 'b true\n', '');
        return;
      }
      cb(new Error('unexpected cmd'), '', '');
    }
  });
  assert.equal(lockedBusctlRes.status, 'unavailable');
  assert.equal(lockedBusctlRes.code, 'KEYRING_LOCKED');

  const lockedSearchRes = await keyring.readRawSystemKeyringDetailedAsync({
    platform: 'linux',
    account: keyring.UNIFIED_ACCOUNT,
    probeLinuxLocked: true,
    execFile: (cmd, args, _opts, cb) => {
      if (cmd === 'secret-tool' && args[0] === 'lookup') {
        const err = new Error('exit 1');
        err.code = 1;
        cb(err, '', '');
        return;
      }
      if (cmd === 'busctl') {
        const err = new Error('ENOENT');
        err.code = 'ENOENT';
        cb(err, '', '');
        return;
      }
      if (cmd === 'secret-tool' && args[0] === 'search') {
        cb(null, '[/25]\nlabel =\n', 'secret-tool: Cannot get secret of a locked object\n');
        return;
      }
      cb(new Error('unexpected cmd'), '', '');
    }
  });
  assert.equal(lockedSearchRes.status, 'unavailable');
  assert.equal(lockedSearchRes.code, 'KEYRING_LOCKED');

  // 8. Linux classic cold discovery locates official deb `/opt/Antigravity/antigravity-app` and `~/.gemini/bin/agy`
  const debExe = processManager.getAntigravityExecutablePath('classic', {
    platform: 'linux',
    listProcesses: () => [],
    fs: { existsSync: (p) => p === '/opt/Antigravity/antigravity-app' }
  });
  assert.equal(debExe, '/opt/Antigravity/antigravity-app');
  const geminiAgy = processManager.getAgyCliExecutablePath({
    platform: 'linux',
    home: '/home/tester',
    env: { HOME: '/home/tester', PATH: '/usr/bin' },
    listProcesses: () => [],
    fs: { existsSync: (p) => p === '/home/tester/.gemini/bin/agy' }
  });
  assert.equal(geminiAgy, '/home/tester/.gemini/bin/agy');
});
