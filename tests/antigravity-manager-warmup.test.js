'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const EventEmitter = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const realKoffi = require('koffi');
const agyWarmup = require('../src/electron/antigravityManager/agyWarmup');
const keyring = require('../src/electron/antigravityManager/keyring');
const processManager = require('../src/electron/antigravityManager/processManager');

test('processManager discovers official agy CLI across Linux, macOS, Windows, custom path, and running processes', async (t) => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-cli-disc-'));
  t.after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));

  const binName = process.platform === 'win32' ? 'agy.exe' : 'agy';
  const hostHome = path.join(tmpRoot, 'home');
  const hostLocalBin = path.join(hostHome, '.local', 'bin');
  const hostEnvFor = (pathEntries) => (process.platform === 'win32'
    ? {
        LOCALAPPDATA: path.join(tmpRoot, 'empty-localappdata'),
        USERPROFILE: hostHome,
        PATH: pathEntries.join(path.delimiter)
      }
    : {
        HOME: hostHome,
        PATH: pathEntries.join(path.delimiter)
      });

  // Directories named `agy` / `agy.exe` must be skipped while regular files match
  const fakeDirAgy = path.join(tmpRoot, 'dir-bin', binName);
  const fakeFileAgy = path.join(hostLocalBin, binName);
  const customCli = path.join(tmpRoot, 'custom', process.platform === 'win32' ? 'agy-custom.exe' : 'agy-custom');
  fs.mkdirSync(fakeDirAgy, { recursive: true });
  fs.mkdirSync(path.dirname(fakeFileAgy), { recursive: true });
  fs.mkdirSync(path.dirname(customCli), { recursive: true });
  fs.writeFileSync(fakeFileAgy, '#!/bin/sh\n', 'utf8');
  fs.writeFileSync(customCli, '#!/bin/sh\n', 'utf8');

  // Custom CLI path wins when configured and present
  assert.equal(
    await processManager.getAgyCliExecutablePathAsync({
      platform: process.platform,
      home: hostHome,
      env: hostEnvFor([path.join(tmpRoot, 'dir-bin')]),
      customExecutablePaths: { cli: customCli },
      listProcesses: () => []
    }),
    customCli
  );

  // Running agy process path is picked before PATH scan
  assert.equal(
    await processManager.getAgyCliExecutablePathAsync({
      platform: process.platform,
      home: hostHome,
      env: hostEnvFor([path.join(tmpRoot, 'dir-bin')]),
      listProcesses: () => [{
        pid: 4242,
        name: binName,
        exePath: customCli,
        argv0: customCli,
        args: `${customCli} -p hi`
      }]
    }),
    customCli
  );

  // Directory on PATH is ignored; falls back to ~/.local/bin/agy(.exe)
  assert.equal(
    processManager.getAgyCliExecutablePath({
      platform: process.platform,
      home: hostHome,
      env: hostEnvFor([path.join(tmpRoot, 'dir-bin'), hostLocalBin]),
      listProcesses: () => []
    }),
    fakeFileAgy
  );

  // macOS candidate ordering includes ~/.local/bin/agy, ~/.gemini/bin/agy, PATH, /usr/local/bin/agy, /opt/homebrew/bin/agy, /usr/bin/agy
  const macCandidates = processManager.buildAgyCliCandidates({
    platform: 'darwin',
    home: '/Users/dev',
    env: { HOME: '/Users/dev', PATH: '/custom/bin:/Users/dev/.local/bin:/opt/homebrew/bin' }
  });
  assert.deepEqual(macCandidates, [
    '/Users/dev/.local/bin/agy',
    '/Users/dev/.gemini/bin/agy',
    '/custom/bin/agy',
    '/opt/homebrew/bin/agy',
    '/usr/local/bin/agy',
    '/usr/bin/agy'
  ]);

  // Windows candidate ordering checks LOCALAPPDATA, Programs, .local/bin, .gemini/bin, and PATH (.exe -> .cmd)
  const winCandidates = processManager.buildAgyCliCandidates({
    platform: 'win32',
    home: 'C:\\Users\\dev',
    env: {
      LOCALAPPDATA: 'C:\\Users\\dev\\AppData\\Local',
      USERPROFILE: 'C:\\Users\\dev',
      PATH: '"C:\\Tools\\bin";C:\\Users\\dev\\AppData\\Local\\agy\\bin'
    }
  });
  assert.deepEqual(winCandidates, [
    'C:\\Users\\dev\\AppData\\Local\\agy\\bin\\agy.exe',
    'C:\\Users\\dev\\AppData\\Local\\Programs\\agy\\agy.exe',
    'C:\\Users\\dev\\.local\\bin\\agy.exe',
    'C:\\Users\\dev\\.gemini\\bin\\agy.exe',
    'C:\\Tools\\bin\\agy.exe',
    'C:\\Tools\\bin\\agy.cmd',
    'C:\\Users\\dev\\AppData\\Local\\agy\\bin\\agy.cmd'
  ]);
  assert.equal(
    await processManager.getAgyCliExecutablePathAsync({
      platform: 'win32',
      home: 'C:\\Users\\dev',
      env: { LOCALAPPDATA: 'C:\\Users\\dev\\AppData\\Local', USERPROFILE: 'C:\\Users\\dev', PATH: '' },
      listProcesses: () => [],
      fs: { existsSync: (p) => p === 'C:\\Users\\dev\\AppData\\Local\\agy\\bin\\agy.exe' }
    }),
    'C:\\Users\\dev\\AppData\\Local\\agy\\bin\\agy.exe'
  );
});

test('keyring lossless raw read/write/delete helpers work across darwin, linux, and win32 without calling koffi.view', async () => {
  // 1. macOS preserves go-keyring-base64:... verbatim without double-encoding
  const macCalls = [];
  const macRaw = 'go-keyring-base64:eyJ0b2tlbiI6eyJyZWZyZXNoX3Rva2VuIjoiMS8vbWFjIn19';
  const macRead = await keyring.readRawSystemKeyringAsync({
    platform: 'darwin',
    execFile: (_cmd, args, _opts, cb) => {
      macCalls.push(args);
      cb(null, `${macRaw}\n`, '');
    }
  });
  assert.equal(macRead, macRaw);
  await keyring.writeRawSystemKeyringAsync(macRaw, {
    platform: 'darwin',
    execFile: (_cmd, args, _opts, cb) => {
      macCalls.push(args);
      cb(null, '', '');
    }
  });
  const addCall = macCalls.find((a) => a[0] === 'add-generic-password');
  assert.ok(addCall);
  assert.equal(addCall[addCall.indexOf('-w') + 1], macRaw);
  await keyring.deleteFromSystemKeyringAsync({
    platform: 'darwin',
    execFile: (_cmd, args, _opts, cb) => {
      macCalls.push(args);
      cb(null, '', '');
    }
  });
  assert.ok(macCalls.some((a) => a[0] === 'delete-generic-password'));

  // 2. Linux secret-tool raw lookup, store, and clear
  const linuxSpawned = [];
  const linuxRead = await keyring.readRawSystemKeyringAsync({
    platform: 'linux',
    execFile: (_cmd, args, _opts, cb) => {
      linuxSpawned.push(['exec', ...args]);
      cb(null, '{"token":{"refresh_token":"1//lin"}}\n', '');
    }
  });
  assert.equal(linuxRead, '{"token":{"refresh_token":"1//lin"}}');
  await keyring.writeRawSystemKeyringAsync(linuxRead, {
    platform: 'linux',
    spawn: (cmd, args) => {
      const listeners = {};
      let written = '';
      return {
        stderr: { setEncoding: () => {}, on: () => {} },
        stdin: {
          on: () => {},
          end: (chunk) => {
            written += String(chunk);
            linuxSpawned.push(['spawn', cmd, args, written]);
            setImmediate(() => listeners.close?.(0));
          }
        },
        on: (ev, fn) => { listeners[ev] = fn; },
        kill: () => {}
      };
    }
  });
  assert.equal(linuxSpawned.filter((x) => x[0] === 'spawn').length, 2);
  await keyring.deleteFromSystemKeyringAsync({
    platform: 'linux',
    execFile: (_cmd, args, _opts, cb) => {
      linuxSpawned.push(['exec', ...args]);
      cb(null, '', '');
    }
  });
  assert.ok(linuxSpawned.some((x) => x[0] === 'exec' && x[1] === 'clear'));

  // 3. Windows CredReadW / CredWriteW / CredDeleteW use koffi.decode and never koffi.view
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
  let currentBlob = Buffer.from('{"token":{"refresh_token":"1//win-raw"}}', 'utf8');
  let viewCalled = 0;
  let freedCount = 0;
  let deletedTarget = '';
  const win32CredApi = {
    CREDENTIALW,
    koffi: {
      view: () => { viewCalled += 1; throw new Error('must never call koffi.view'); },
      decode: (...args) => realKoffi.decode(...args)
    },
    CredReadW: (_target, _type, _flags, outPtr) => {
      if (!currentBlob) return 0;
      const rawStruct = Buffer.alloc(realKoffi.sizeof(CREDENTIALW));
      realKoffi.encode(rawStruct, CREDENTIALW, {
        Flags: 0,
        Type: 1,
        TargetName: 'gemini:antigravity',
        Comment: null,
        LastWritten: { dwLowDateTime: 0, dwHighDateTime: 0 },
        CredentialBlobSize: currentBlob.length,
        CredentialBlob: currentBlob,
        Persist: 2,
        AttributeCount: 0,
        Attributes: null,
        TargetAlias: null,
        UserName: 'antigravity'
      });
      outPtr[0] = rawStruct;
      return 1;
    },
    CredWriteW: (entry) => {
      currentBlob = Buffer.from(entry.CredentialBlob);
      return 1;
    },
    CredDeleteW: (target) => {
      deletedTarget = target;
      currentBlob = null;
      return 1;
    },
    CredFree: () => { freedCount += 1; }
  };

  const readWin = await keyring.readRawSystemKeyringAsync({ platform: 'win32', win32CredApi });
  assert.equal(Buffer.isBuffer(readWin), true);
  assert.equal(readWin.toString('utf8'), '{"token":{"refresh_token":"1//win-raw"}}');
  assert.equal(viewCalled, 0);
  assert.equal(freedCount, 1);

  const replacement = Buffer.from('{"token":{"refresh_token":"1//win-new"}}', 'utf8');
  await keyring.writeRawSystemKeyringAsync(replacement, { platform: 'win32', win32CredApi });
  assert.equal(currentBlob.toString('utf8'), replacement.toString('utf8'));

  await keyring.deleteFromSystemKeyringAsync({ platform: 'win32', win32CredApi });
  assert.equal(deletedTarget, 'gemini:antigravity');
  assert.equal(await keyring.readRawSystemKeyringAsync({ platform: 'win32', win32CredApi }), null);
});

test('agyWarmup builds isolated env/args, parses JSON, classifies all outcomes, and handles runAgyPrintCommand lifecycle', async (t) => {
  const args = agyWarmup.buildAgyPrintArgs({ modelName: 'gemini-4-hydrogen-low', timeoutMs: 30_000 });
  assert.deepEqual(args, [
    '-p',
    agyWarmup.DEFAULT_AGY_WARMUP_PROMPT,
    '--model',
    'gemini-4-hydrogen-low',
    '--output-format',
    'json',
    '--disable-slash-commands',
    '--print-timeout',
    '30s'
  ]);
  const noSlashArgs = agyWarmup.buildAgyPrintArgs({
    modelName: 'gemini-4-hydrogen-low',
    includeDisableSlashCommands: false
  });
  assert.equal(noSlashArgs.includes('--disable-slash-commands'), false);

  const linuxEnv = agyWarmup.buildAgyWarmupEnv({
    platform: 'linux',
    tmpHome: '/tmp/agy-iso',
    baseEnv: {
      PATH: '/usr/bin',
      ELECTRON_RUN_AS_NODE: '1',
      NODE_OPTIONS: '--inspect',
      APPIMAGE: '/app/tm.AppImage',
      ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:9999',
      ANTIGRAVITY_CSRF_TOKEN: 'secret-csrf',
      GEMINI_API_KEY: 'AIzaSyFake',
      AGY_ADC_AUTH: 'true',
      GNOME_KEYRING_CONTROL: '/run/user/1000/keyring'
    }
  });
  assert.equal(linuxEnv.HOME, '/tmp/agy-iso');
  assert.equal(linuxEnv.GEMINI_HOME, '/tmp/agy-iso/.gemini');
  assert.equal(linuxEnv.GEMINI_CLI_HOME, '/tmp/agy-iso/.gemini');
  assert.equal(linuxEnv.DBUS_SESSION_BUS_ADDRESS, 'unix:path=/tmp/agy-iso/no-dbus');
  assert.equal(linuxEnv.XDG_RUNTIME_DIR, '/tmp/agy-iso/xdg');
  assert.equal(linuxEnv.ANTIGRAVITY_LS_ADDRESS, undefined);
  assert.equal(linuxEnv.ANTIGRAVITY_CSRF_TOKEN, undefined);
  assert.equal(linuxEnv.ANTIGRAVITY_VSCODE_HOST, '1');
  assert.equal(linuxEnv.AGY_CLI_DISABLE_AUTO_UPDATE, 'true');
  assert.equal(linuxEnv.GEMINI_API_KEY, undefined);
  assert.equal(linuxEnv.AGY_ADC_AUTH, undefined);
  assert.equal(linuxEnv.GNOME_KEYRING_CONTROL, undefined);
  assert.equal(linuxEnv.ELECTRON_RUN_AS_NODE, undefined);

  const winEnv = agyWarmup.buildAgyWarmupEnv({
    platform: 'win32',
    tmpHome: 'C:\\Temp\\agy-iso',
    baseEnv: {
      PATH: 'C:\\Windows',
      LOCALAPPDATA: 'C:\\Users\\u\\AppData\\Local',
      userprofile: 'C:\\Users\\old',
      home: 'C:\\Users\\old',
      gemini_home: 'C:\\Users\\old\\.gemini',
      Antigravity_Csrf_Token: 'csrf-lower',
      ANTIGRAVITY_PROJECT_ID: 'p1',
      agy_cli_disable_auto_update: 'false'
    }
  });
  assert.equal(winEnv.USERPROFILE, 'C:\\Temp\\agy-iso');
  assert.equal(winEnv.HOME, 'C:\\Temp\\agy-iso');
  assert.equal(winEnv.GEMINI_HOME, 'C:\\Temp\\agy-iso\\.gemini');
  assert.equal(winEnv.LOCALAPPDATA, 'C:\\Users\\u\\AppData\\Local');
  assert.equal('userprofile' in winEnv, false);
  assert.equal('home' in winEnv, false);
  assert.equal('gemini_home' in winEnv, false);
  assert.equal('agy_cli_disable_auto_update' in winEnv, false);
  assert.equal('Antigravity_Csrf_Token' in winEnv, false);
  assert.equal(winEnv.ANTIGRAVITY_PROJECT_ID, undefined);
  assert.equal(winEnv.ANTIGRAVITY_VSCODE_HOST, '1');
  assert.equal(winEnv.AGY_CLI_DISABLE_AUTO_UPDATE, 'true');

  // parseAgyPrintJsonOutput extracts pure JSON, trailing single-line JSON, ANSI-wrapped JSON, and trailing multi-line JSON
  assert.equal(agyWarmup.parseAgyPrintJsonOutput('noise line\n{"status":"SUCCESS","conversation_id":"c1"}\n')?.status, 'SUCCESS');
  assert.equal(
    agyWarmup.parseAgyPrintJsonOutput('\u001b[32m{"status":"SUCCESS","conversation_id":"c-ansi"}\u001b[0m\n')?.conversation_id,
    'c-ansi'
  );
  assert.equal(
    agyWarmup.parseAgyPrintJsonOutput('Warning: experimental flag\n{\n  "status": "ERROR",\n  "error": "invalid_grant"\n}\n')?.error,
    'invalid_grant'
  );
  assert.equal(agyWarmup.parseAgyPrintJsonOutput('not json'), null);

  // Classification coverage
  assert.equal(
    agyWarmup.classifyAgyWarmupResult({
      exitCode: 0,
      parsed: { status: 'SUCCESS', conversation_id: 'c1', usage: { total_tokens: 15 } },
      stdout: '',
      stderr: '',
      modelName: 'gemini-3.8-flash'
    }).ok,
    true
  );
  // exitCode 0 without parsed JSON must still surface explicit error signals
  assert.equal(
    agyWarmup.classifyAgyWarmupResult({
      exitCode: 0,
      parsed: null,
      stdout: '',
      stderr: 'Authentication required. Please visit the URL to log in:',
      modelName: 'gemini-3.8-flash'
    }).authRequired,
    true
  );
  assert.equal(
    agyWarmup.classifyAgyWarmupResult({
      exitCode: 0,
      parsed: null,
      stdout: 'oauth2: "invalid_grant"',
      stderr: '',
      modelName: 'gemini-3.8-flash'
    }).invalidGrant,
    true
  );
  assert.equal(
    agyWarmup.classifyAgyWarmupResult({
      exitCode: 0,
      parsed: null,
      stdout: 'Model gemini-3.8-flash is no longer available',
      stderr: '',
      modelName: 'gemini-3.8-flash'
    }).isRetired,
    true
  );
  assert.equal(
    agyWarmup.classifyAgyWarmupResult({
      exitCode: 3,
      parsed: { status: 'ERROR', finished_reason: 'print_timeout', usage: { total_tokens: 10 } },
      stdout: '',
      stderr: '',
      modelName: 'gemini-3.8-flash'
    }).partialTimeout,
    true
  );
  assert.equal(
    agyWarmup.classifyAgyWarmupResult({
      exitCode: 3,
      parsed: { status: 'ERROR', finished_reason: 'print_timeout', usage: { total_tokens: 0 } },
      stdout: '',
      stderr: '',
      modelName: 'gemini-3.8-flash'
    }).timedOut,
    true
  );
  assert.equal(
    agyWarmup.classifyAgyWarmupResult({
      exitCode: 1,
      parsed: { status: 'ERROR', error: 'oauth2: "invalid_grant"' },
      stdout: '',
      stderr: '',
      modelName: 'gemini-4-hydrogen-low'
    }).invalidGrant,
    true
  );
  assert.equal(
    agyWarmup.classifyAgyWarmupResult({
      exitCode: 1,
      parsed: { status: 'ERROR', error: 'VALIDATION_REQUIRED verify your account' },
      stdout: '',
      stderr: '',
      modelName: 'gemini-4-hydrogen-low'
    }).classification?.kind,
    'validationRequired'
  );
  assert.equal(
    agyWarmup.classifyAgyWarmupResult({
      exitCode: 1,
      parsed: { status: 'ERROR', error: 'Account suspended due to TOS_VIOLATION' },
      stdout: '',
      stderr: '',
      modelName: 'gemini-4-hydrogen-low'
    }).classification?.kind,
    'banned'
  );
  assert.equal(
    agyWarmup.classifyAgyWarmupResult({
      exitCode: 1,
      parsed: { status: 'ERROR', error: 'Model gemini-3.8-flash is no longer available' },
      stdout: '',
      stderr: '',
      modelName: 'gemini-3.8-flash'
    }).isRetired,
    true
  );
  assert.equal(
    agyWarmup.classifyAgyWarmupResult({
      exitCode: 1,
      parsed: { status: 'ERROR', error: 'HTTP 429 RESOURCE_EXHAUSTED' },
      stdout: '',
      stderr: '',
      modelName: 'gemini-4-hydrogen-low'
    }).quotaExhausted,
    true
  );

  // warmupModelViaAgyCli retries without --disable-slash-commands if older CLI rejects the flag
  const flagTries = [];
  const retryOk = await agyWarmup.warmupModelViaAgyCli({
    agyExePath: '/usr/local/bin/agy',
    staged: { tmpHome: '/tmp/h', cwd: '/tmp/h/work' },
    modelName: 'gemini-4-hydrogen-low',
    deps: {
      runAgyPrint: async ({ args: a }) => {
        flagTries.push(a);
        if (a.includes('--disable-slash-commands')) {
          return { exitCode: 2, stdout: '', stderr: 'flag provided but not defined: -disable-slash-commands' };
        }
        return { exitCode: 0, stdout: JSON.stringify({ status: 'SUCCESS', conversation_id: 'c2' }), stderr: '' };
      }
    }
  });
  assert.equal(retryOk.ok, true);
  assert.equal(flagTries.length, 2);
  assert.equal(flagTries[1].includes('--disable-slash-commands'), false);

  // runAgyPrintCommand kills immediately when CLI prints auth prompt on stderr
  const makeFakeChild = () => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.killedWith = [];
    child.kill = (sig) => {
      child.killedWith.push(sig);
      setImmediate(() => child.emit('close', 1));
    };
    return child;
  };
  let authChild;
  const authRes = await agyWarmup.runAgyPrintCommand({
    agyExePath: '/usr/local/bin/agy',
    args: ['-p', 'hi'],
    timeoutMs: 30_000,
    spawnFn: () => {
      authChild = makeFakeChild();
      setImmediate(() => authChild.stderr.emit('data', Buffer.from('Authentication required. Please visit the URL to log in:\n')));
      return authChild;
    }
  });
  assert.equal(authRes.authPromptDetected, true);
  assert.deepEqual(authChild.killedWith, ['SIGTERM']);
  assert.equal(
    agyWarmup.classifyAgyWarmupResult({
      exitCode: authRes.exitCode,
      parsed: null,
      stdout: authRes.stdout,
      stderr: authRes.stderr,
      modelName: 'gemini-4-hydrogen-low',
      authPromptDetected: authRes.authPromptDetected
    }).authRequired,
    true
  );

  // runAgyPrintCommand also kills immediately when ANTIGRAVITY_VSCODE_HOST=1 prints ANTIGRAVITY_OPEN_URL on stdout
  let openUrlChild;
  const openUrlRes = await agyWarmup.runAgyPrintCommand({
    agyExePath: '/usr/local/bin/agy',
    args: ['-p', 'hi'],
    timeoutMs: 30_000,
    spawnFn: () => {
      openUrlChild = makeFakeChild();
      setImmediate(() => openUrlChild.stdout.emit('data', Buffer.from('ANTIGRAVITY_OPEN_URL: https://accounts.google.com/v3/signin\n')));
      return openUrlChild;
    }
  });
  assert.equal(openUrlRes.authPromptDetected, true);
  assert.deepEqual(openUrlChild.killedWith, ['SIGTERM']);

  // AbortSignal terminates spawned child and rejects with AbortError
  const abortController = new AbortController();
  let abortedChild;
  const abortPromise = agyWarmup.runAgyPrintCommand({
    agyExePath: '/usr/local/bin/agy',
    args: ['-p', 'hi'],
    signal: abortController.signal,
    spawnFn: () => {
      abortedChild = new EventEmitter();
      abortedChild.stdout = new EventEmitter();
      abortedChild.stderr = new EventEmitter();
      abortedChild.killedWith = [];
      abortedChild.kill = (sig) => abortedChild.killedWith.push(sig);
      return abortedChild;
    }
  });
  abortController.abort();
  await assert.rejects(() => abortPromise, (err) => err?.name === 'AbortError');
  assert.deepEqual(abortedChild.killedWith, ['SIGTERM']);

  // Windows .cmd shim uses ComSpec + windowsVerbatimArguments and quotes cmd metacharacters
  const winCmdInvocation = agyWarmup.resolveCommandInvocation(
    'C:\\Users\\me\\AppData\\Local\\agy\\bin\\agy.cmd',
    ['-p', 'a&b|c(d)%e%', '--model', 'gemini-4-hydrogen-low'],
    'win32',
    { ComSpec: 'C:\\Windows\\System32\\cmd.exe' }
  );
  assert.equal(winCmdInvocation.command, 'C:\\Windows\\System32\\cmd.exe');
  assert.equal(winCmdInvocation.windowsVerbatimArguments, true);
  assert.equal(winCmdInvocation.args[0], '/d');
  assert.equal(winCmdInvocation.args[1], '/s');
  assert.equal(winCmdInvocation.args[2], '/c');
  assert.ok(winCmdInvocation.args[3].includes('"a&b|c(d)%e%"'));

  // Unused tmp cleanup check
  void t;
});

test('agyWarmup forwards Windows proxy env, parses available models, and never deadlocks when detached grandchildren hold stdout/stderr pipes', async (t) => {
  // 1. warmupModelViaAgyCli applies resolveLimitsCliEnv so Windows system/app proxy reaches agy.exe
  let observedEnv = null;
  const proxyRes = await agyWarmup.warmupModelViaAgyCli({
    agyExePath: 'C:\\Users\\u\\AppData\\Local\\agy\\bin\\agy.exe',
    staged: { tmpHome: 'C:\\Temp\\agy-proxy', cwd: 'C:\\Temp\\agy-proxy\\work' },
    modelName: 'gemini-4-hydrogen-low',
    deps: {
      platform: 'win32',
      baseEnv: { PATH: 'C:\\Windows\\System32' },
      resolveLimitsCliEnv: async (env) => ({
        ...env,
        HTTP_PROXY: 'http://127.0.0.1:7890',
        HTTPS_PROXY: 'http://127.0.0.1:7890'
      }),
      runAgyPrint: async ({ env }) => {
        observedEnv = env;
        return { exitCode: 0, stdout: JSON.stringify({ status: 'SUCCESS', conversation_id: 'c-proxy' }), stderr: '' };
      }
    }
  });
  assert.equal(proxyRes.ok, true);
  assert.equal(observedEnv.AGY_CLI_DISABLE_AUTO_UPDATE, 'true');
  assert.equal(observedEnv.ANTIGRAVITY_VSCODE_HOST, '1');
  assert.equal(observedEnv.HTTP_PROXY, 'http://127.0.0.1:7890');
  assert.equal(observedEnv.HTTPS_PROXY, 'http://127.0.0.1:7890');

  // 2. extractAvailableModelsFromOutput & classifyAgyWarmupResult parse CLI available models
  const parsedRetired = agyWarmup.classifyAgyWarmupResult({
    exitCode: 1,
    parsed: null,
    stdout: '',
    stderr: 'Error: invalid model "gemini-3.5-flash-lite".\nAvailable models:\n  - gemini-4-neon-low\n  - gemini-4-hydrogen-low\n  - claude-sonnet-5-5-low\n',
    modelName: 'gemini-3.5-flash-lite'
  });
  assert.equal(parsedRetired.isRetired, true);
  assert.deepEqual(parsedRetired.availableModels, [
    'gemini-4-neon-low',
    'gemini-4-hydrogen-low',
    'claude-sonnet-5-5-low'
  ]);

  // 3. runAgyPrintCommand settles after child exit even when a detached grandchild prevents 'close' from ever firing
  // EventEmitter pipes have no OS handles to keep Node alive for unref'ed timers.
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let destroyedStdout = 0;
  let destroyedStderr = 0;
  const leakPending = agyWarmup.runAgyPrintCommand({
    agyExePath: 'C:\\Users\\u\\AppData\\Local\\agy\\bin\\agy.exe',
    args: ['-p', 'hi'],
    timeoutMs: 10_000,
    exitCloseGraceMs: 60,
    platform: 'win32',
    spawnFn: () => {
      const child = new EventEmitter();
      child.stdout = Object.assign(new EventEmitter(), { destroy: () => { destroyedStdout += 1; } });
      child.stderr = Object.assign(new EventEmitter(), { destroy: () => { destroyedStderr += 1; } });
      child.kill = () => {};
      setImmediate(() => {
        child.stdout.emit('data', Buffer.from(JSON.stringify({ status: 'SUCCESS', conversation_id: 'c-leak' })));
        // Simulate Windows detached --bg-updater holding pipes open: 'exit' fires, 'close' NEVER fires
        child.emit('exit', 0);
      });
      return child;
    }
  });
  await new Promise(resolve => setImmediate(resolve));
  t.mock.timers.tick(59);
  assert.equal(destroyedStdout, 0);
  assert.equal(destroyedStderr, 0);
  t.mock.timers.tick(1);
  const leakRes = await leakPending;
  assert.equal(leakRes.exitCode, 0);
  assert.equal(leakRes.timedOut, false);
  assert.equal(agyWarmup.parseAgyPrintJsonOutput(leakRes.stdout)?.conversation_id, 'c-leak');
  assert.equal(destroyedStdout, 1);
  assert.equal(destroyedStderr, 1);

  // 4. runAgyPrintCommand settles on hardTimeoutMs even when neither 'exit' nor 'close' ever fires
  let timedOutKills = 0;
  let timedOutDestroyed = 0;
  const timeoutPending = agyWarmup.runAgyPrintCommand({
    agyExePath: 'C:\\Users\\u\\AppData\\Local\\agy\\bin\\agy.exe',
    args: ['-p', 'hi'],
    hardTimeoutMs: 60,
    exitCloseGraceMs: 60,
    platform: 'win32',
    spawnFn: () => {
      const child = new EventEmitter();
      child.stdout = Object.assign(new EventEmitter(), { destroy: () => { timedOutDestroyed += 1; } });
      child.stderr = Object.assign(new EventEmitter(), { destroy: () => { timedOutDestroyed += 1; } });
      child.kill = () => { timedOutKills += 1; };
      return child;
    }
  });
  t.mock.timers.tick(59);
  assert.equal(timedOutKills, 0);
  t.mock.timers.tick(1);
  assert.ok(timedOutKills >= 1);
  assert.equal(timedOutDestroyed, 0);
  t.mock.timers.tick(1500);
  const timeoutRes = await timeoutPending;
  assert.equal(timeoutRes.timedOut, true);
  assert.equal(timedOutDestroyed, 2);
});

test('createAgyCredentialSession isolates Linux file credentials and safely snapshots/restores OS keyring on Darwin/Win32', async (t) => {
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-cred-sess-'));
  t.after(() => fs.rmSync(tmpBase, { recursive: true, force: true }));

  // 1. Linux: zero OS keyring reads/writes, writes isolated .gemini files + useG1Credits:false settings, and cleans temp dir
  let linuxKeyringTouches = 0;
  const linuxSess = agyWarmup.createAgyCredentialSession({
    platform: 'linux',
    tmpDir: tmpBase,
    keyring: {
      readRawSystemKeyringAsync: async () => { linuxKeyringTouches += 1; return null; },
      writeToSystemKeyringAsync: async () => { linuxKeyringTouches += 1; },
      writeRawSystemKeyringAsync: async () => { linuxKeyringTouches += 1; },
      deleteFromSystemKeyringAsync: async () => { linuxKeyringTouches += 1; }
    }
  });
  const stagedLinux = await linuxSess.stageAccount({
    accessToken: 'ya29.lin',
    refreshToken: '1//lin',
    expiryTimestamp: 1800000000,
    email: 'lin@example.com'
  });
  assert.equal(linuxKeyringTouches, 0);
  assert.equal(fs.existsSync(path.join(stagedLinux.geminiDir, 'antigravity-cli', 'antigravity-oauth-token')), true);
  assert.equal(fs.existsSync(path.join(stagedLinux.geminiDir, 'antigravity', 'antigravity-oauth-token')), true);
  assert.equal(fs.existsSync(path.join(stagedLinux.geminiDir, 'jetski-standalone-oauth-token')), true);
  const cliSettings = JSON.parse(fs.readFileSync(path.join(stagedLinux.geminiDir, 'antigravity-cli', 'settings.json'), 'utf8'));
  assert.equal(cliSettings.useG1Credits, false);
  assert.equal(cliSettings.toolPermission, 'strict');
  await stagedLinux.cleanupTemp();
  assert.equal(fs.existsSync(stagedLinux.tmpHome), false);
  await linuxSess.restore();

  // 2. macOS with existing keyring entry: skips write when matching, stages others, restores original raw blob even on error
  const origMacRaw = 'go-keyring-base64:' + Buffer.from(JSON.stringify({
    token: { access_token: 'ya29.orig', refresh_token: '1//orig' },
    id_token_email: 'orig@example.com'
  }), 'utf8').toString('base64');
  let macKeyringStore = origMacRaw;
  let macWrites = 0;
  const macSess = agyWarmup.createAgyCredentialSession({
    platform: 'darwin',
    tmpDir: tmpBase,
    keyring: {
      parseKeyringPayload: keyring.parseKeyringPayload,
      readRawSystemKeyringAsync: async () => macKeyringStore,
      writeToSystemKeyringAsync: async (tok) => {
        macWrites += 1;
        macKeyringStore = JSON.stringify({ token: { refresh_token: tok.refreshToken }, id_token_email: tok.email });
      },
      writeRawSystemKeyringAsync: async (raw) => {
        macKeyringStore = raw;
      },
      deleteFromSystemKeyringAsync: async () => {
        macKeyringStore = null;
      }
    }
  });
  await macSess.snapshotOriginal();
  assert.equal(macSess.getOriginalRefreshToken(), '1//orig');

  const sSame = await macSess.stageAccount({
    accessToken: 'ya29.orig',
    refreshToken: '1//orig',
    expiryTimestamp: 1800000000,
    email: 'orig@example.com'
  });
  assert.equal(macWrites, 0, 'matching original refresh token should skip redundant keyring write');
  await sSame.cleanupTemp();

  const sOther = await macSess.stageAccount({
    accessToken: 'ya29.other',
    refreshToken: '1//other',
    expiryTimestamp: 1800000000,
    email: 'other@example.com'
  });
  assert.equal(macWrites, 1);
  assert.ok(macKeyringStore.includes('1//other'));
  await macSess.restore();
  assert.equal(macKeyringStore, origMacRaw);
  assert.equal(fs.existsSync(sOther.tmpHome), false);

  // 3. Windows when keyring was originally absent: staging writes keyring and restore() deletes it
  let winStore = null;
  let deleted = false;
  const winSess = agyWarmup.createAgyCredentialSession({
    platform: 'win32',
    tmpDir: tmpBase,
    keyring: {
      parseKeyringPayload: keyring.parseKeyringPayload,
      readRawSystemKeyringAsync: async () => winStore,
      writeToSystemKeyringAsync: async (tok) => { winStore = Buffer.from(tok.refreshToken, 'utf8'); },
      writeRawSystemKeyringAsync: async (raw) => { winStore = raw; },
      deleteFromSystemKeyringAsync: async () => { deleted = true; winStore = null; }
    }
  });
  const sWin = await winSess.stageAccount({
    accessToken: 'ya29.win',
    refreshToken: '1//win',
    expiryTimestamp: 1800000000,
    email: 'win@example.com'
  });
  assert.equal(winStore.toString('utf8'), '1//win');
  await winSess.restore();
  assert.equal(deleted, true);
  assert.equal(winStore, null);
  assert.equal(fs.existsSync(sWin.tmpHome), false);

  // 4. Windows transient EBUSY/EACCES file lock during cleanupTemp/restore retries until directory is removed
  let rmAttempts = 0;
  const flakyFs = {
    ...fs,
    promises: {
      ...fs.promises,
      rm: async (target, opts) => {
        rmAttempts += 1;
        if (rmAttempts <= 2) {
          const err = new Error('transient AV scan lock');
          err.code = rmAttempts === 1 ? 'EBUSY' : 'EACCES';
          throw err;
        }
        return fs.promises.rm(target, opts);
      }
    }
  };
  const winFlakySess = agyWarmup.createAgyCredentialSession({
    platform: 'win32',
    tmpDir: tmpBase,
    fs: flakyFs,
    keyring: {
      parseKeyringPayload: keyring.parseKeyringPayload,
      readRawSystemKeyringAsync: async () => null,
      writeToSystemKeyringAsync: async () => {},
      writeRawSystemKeyringAsync: async () => {},
      deleteFromSystemKeyringAsync: async () => {}
    }
  });
  const stagedFlaky = await winFlakySess.stageAccount({
    accessToken: 'ya29.flaky',
    refreshToken: '1//flaky',
    expiryTimestamp: 1800000000,
    email: 'flaky@example.com'
  });
  await winFlakySess.restore();
  assert.equal(rmAttempts, 3);
  assert.equal(fs.existsSync(stagedFlaky.tmpHome), false);
});
