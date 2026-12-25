'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const desktopIdentity = require('../src/electron/antigravityManager/desktopIdentity');
const processManager = require('../src/electron/antigravityManager/processManager');

async function startMockRpcServer(handler) {
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      handler(req, res, Buffer.concat(chunks).toString('utf8'));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  return {
    port,
    close: () => new Promise((resolve) => server.close(() => resolve()))
  };
}

function makeProbeSpawn({ getProcs, portByPid, socketOwned = true }) {
  return (cmd, args) => {
    const child = new EventEmitter();
    child.stdout = Object.assign(new EventEmitter(), { setEncoding: () => {} });
    child.stderr = Object.assign(new EventEmitter(), { setEncoding: () => {} });
    child.stdin = { on: () => {}, write: () => {}, end: () => {} };
    child.kill = () => {};
    process.nextTick(() => {
      let out = '';
      if (cmd === 'ps') {
        out = getProcs().map((p) => `${p.pid} ${p.args}`).join('\n') + '\n';
      } else if (cmd === 'lsof') {
        const pidIdx = args.indexOf('-p');
        const askedPid = pidIdx >= 0 ? Number(args[pidIdx + 1]) : 0;
        const listenPort = portByPid.get(askedPid);
        if (listenPort) {
          if (args.includes('-sTCP:LISTEN')) {
            out = `language_ ${askedPid} user 10u IPv4 0x1 0t0 TCP 127.0.0.1:${listenPort} (LISTEN)\n`;
          } else if (args.includes('-sTCP:ESTABLISHED') && socketOwned) {
            // Wildcard match for loopback remote port in test double: probe checks exact remotePort
            // so we expose all active ephemeral sockets recorded by server
            const remotes = portByPid.get(`remotes:${askedPid}`) || [];
            const lines = [`p${askedPid}`];
            for (const rp of remotes) {
              lines.push(`n127.0.0.1:${listenPort}->127.0.0.1:${rp}`);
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
}

test('desktopIdentity distinguishes multi-instance --user-data-dir, lingering old PID, reused PID with new startTime, CLI agy same-email, and IDE', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-ident-suite-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const homeDir = path.join(root, 'home');
  const daemonDir = path.join(homeDir, '.gemini', 'antigravity', 'daemon');
  fs.mkdirSync(daemonDir, { recursive: true });

  const portByPid = new Map();
  const trackRemotes = (pid, req) => {
    const key = `remotes:${pid}`;
    const set = portByPid.get(key) || new Set();
    if (req.socket?.remotePort) set.add(req.socket.remotePort);
    portByPid.set(key, set);
  };

  // Server 1: CLI `agy` already logged into target B (must NEVER be mistaken for Classic desktop!)
  const cliSrv = await startMockRpcServer((req, res) => {
    trackRemotes(7001, req);
    res.writeHead(200, { 'content-type': 'application/json' });
    if (req.url?.endsWith('/GetAuthStatus')) {
      res.end(JSON.stringify({ authResult: { hasValidAuth: true, unified: true, sessionGeneration: '1' } }));
      return;
    }
    res.end(JSON.stringify({ userStatus: { email: 'target-b@example.test' } }));
  });
  t.after(cliSrv.close);
  portByPid.set(7001, cliSrv.port);

  // Server 2: Classic profile-other logged into other@example.test
  const otherClassicSrv = await startMockRpcServer((req, res) => {
    trackRemotes(7102, req);
    res.writeHead(200, { 'content-type': 'application/json' });
    if (req.url?.endsWith('/GetAuthStatus')) {
      res.end(JSON.stringify({ authResult: { hasValidAuth: true, unified: true, sessionGeneration: '2' } }));
      return;
    }
    res.end(JSON.stringify({ userStatus: { email: 'other@example.test' } }));
  });
  t.after(otherClassicSrv.close);
  portByPid.set(7102, otherClassicSrv.port);

  // Server 3: Target Classic profile-target (initially old lingering instance on A, then reused PID with new startTime on B)
  let targetEmail = 'old-a@example.test';
  let targetValidAuth = true;
  let targetLsPid = 7202;
  const targetClassicSrv = await startMockRpcServer((req, res) => {
    trackRemotes(targetLsPid, req);
    res.writeHead(200, { 'content-type': 'application/json' });
    if (req.url?.endsWith('/GetAuthStatus')) {
      res.end(JSON.stringify({
        authResult: {
          hasValidAuth: targetValidAuth,
          unified: true,
          sessionGeneration: '3',
          ...(targetValidAuth ? {} : { ineligibleReason: 'NEEDS_OAUTH' })
        }
      }));
      return;
    }
    res.end(JSON.stringify({ userStatus: { email: targetEmail } }));
  });
  t.after(targetClassicSrv.close);
  portByPid.set(7202, targetClassicSrv.port);

  const mainBin = '/opt/Antigravity/antigravity';
  const lsBin = '/opt/Antigravity/resources/app/extensions/antigravity/bin/language_server_linux_x64';
  const profOther = path.join(root, 'prof-other');
  const profTarget = path.join(root, 'prof-target');

  let procs = [
    // CLI `agy` language_server
    {
      pid: 7001,
      ppid: 1,
      startTime: 1000,
      name: 'language_server_linux_x64',
      exePath: lsBin,
      argv0: lsBin,
      args: `${lsBin} --csrf_token cli-tok --subclient_type cli --random_port`
    },
    // Antigravity IDE process
    {
      pid: 7050,
      ppid: 1,
      startTime: 1100,
      name: 'antigravity-ide',
      exePath: '/opt/AntigravityIDE/antigravity-ide',
      argv0: '/opt/AntigravityIDE/antigravity-ide',
      args: '/opt/AntigravityIDE/antigravity-ide'
    },
    // Sibling Classic instance (--user-data-dir=prof-other)
    {
      pid: 7101,
      ppid: 1,
      startTime: 2000,
      name: 'antigravity',
      exePath: mainBin,
      argv0: mainBin,
      args: `${mainBin} --user-data-dir=${profOther}`
    },
    {
      pid: 7102,
      ppid: 7101,
      startTime: 2005,
      name: 'language_server_linux_x64',
      exePath: lsBin,
      argv0: lsBin,
      args: `${lsBin} --csrf_token other-csrf --override_ide_name antigravity --subclient_type hub`
    },
    // Target Classic instance (--user-data-dir=prof-target)
    {
      pid: 7201,
      ppid: 1,
      startTime: 3000,
      name: 'antigravity',
      exePath: mainBin,
      argv0: mainBin,
      args: `${mainBin} --user-data-dir=${profTarget}`
    },
    {
      pid: 7202,
      ppid: 7201,
      startTime: 3005,
      name: 'language_server_linux_x64',
      exePath: lsBin,
      argv0: lsBin,
      args: `${lsBin} --csrf_token target-csrf --override_ide_name antigravity --subclient_type hub`
    }
  ];

  const spawn = makeProbeSpawn({ getProcs: () => procs, portByPid });
  const pm = {
    ...processManager,
    listProcessesAsync: async () => procs,
    listProcesses: () => procs
  };

  // 1. Without expectedUserDataDir, two running Classic instances report ambiguous_instances
  const ambiguous = await desktopIdentity.inspectClassicDesktopIdentityOnce({
    platform: 'linux',
    homeDir,
    processManager: pm,
    probeDeps: { platform: 'linux', homeDir, spawn }
  });
  assert.equal(ambiguous.status, 'unconfirmed');
  assert.equal(ambiguous.reasonCode, 'ambiguous_instances');

  // 2. With expectedUserDataDir=profTarget, lingering pre-restart (pid=7201, startTime=3000) is excluded
  // AND CLI `agy` logged into target-b@example.test is ignored!
  const beforeRestartSnapshot = processManager.describeDesktopInstances('classic', procs, { platform: 'linux' })
    .instances
    .filter((i) => i.userDataDir === profTarget);
  assert.equal(beforeRestartSnapshot.length, 1);

  const lingeringRes = await desktopIdentity.inspectClassicDesktopIdentityOnce({
    platform: 'linux',
    homeDir,
    expectedEmail: 'target-b@example.test',
    expectedUserDataDir: profTarget,
    excludedInstances: beforeRestartSnapshot,
    processManager: pm,
    probeDeps: { platform: 'linux', homeDir, spawn }
  });
  assert.equal(lingeringRes.status, 'not_running', 'lingering old PID and CLI agy must not be accepted');

  // 3. OS reuses the exact same PIDs (7201 / 7202) after restart, with NEW startTime (9000 / 9005)!
  // Initially GetAuthStatus hasValidAuth=false even though GetUserStatus echoes target-b -> must report needs_login!
  targetEmail = 'target-b@example.test';
  targetValidAuth = false;
  procs = procs.map((p) => {
    if (p.pid === 7201) return { ...p, startTime: 9000 };
    if (p.pid === 7202) return { ...p, startTime: 9005 };
    return p;
  });

  const invalidAuthRes = await desktopIdentity.inspectClassicDesktopIdentityOnce({
    platform: 'linux',
    homeDir,
    expectedEmail: 'target-b@example.test',
    expectedUserDataDir: profTarget,
    excludedInstances: beforeRestartSnapshot,
    processManager: pm,
    probeDeps: { platform: 'linux', homeDir, spawn }
  });
  assert.equal(invalidAuthRes.status, 'needs_login');
  assert.equal(invalidAuthRes.reasonCode, 'NEEDS_OAUTH');

  // 4. Once valid auth is active on the reused PID with newer startTime, verification succeeds!
  targetValidAuth = true;
  const verifiedReusedPid = await desktopIdentity.inspectClassicDesktopIdentityOnce({
    platform: 'linux',
    homeDir,
    expectedEmail: '  TARGET-B@example.test ',
    expectedUserDataDir: profTarget,
    excludedInstances: beforeRestartSnapshot,
    processManager: pm,
    probeDeps: { platform: 'linux', homeDir, spawn }
  });
  assert.equal(verifiedReusedPid.status, 'verified');
  assert.equal(verifiedReusedPid.email, 'target-b@example.test');
  assert.equal(verifiedReusedPid.instance?.mainPid, 7201);
  assert.equal(verifiedReusedPid.instance?.lsPid, 7202);
});

test('desktopIdentity rejects mismatched socket ownership, retries mid-round sessionGeneration flips, handles slow cold-start, and supports reverify after timeout', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-ident-race-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const homeDir = path.join(root, 'home');
  fs.mkdirSync(path.join(homeDir, '.gemini', 'antigravity', 'daemon'), { recursive: true });

  const portByPid = new Map();
  let flipSessionGenOnce = true;
  let currentSessionGen = '10';
  let lsReady = false;

  const srv = await startMockRpcServer((req, res) => {
    const key = 'remotes:8102';
    const set = portByPid.get(key) || new Set();
    if (req.socket?.remotePort) set.add(req.socket.remotePort);
    portByPid.set(key, set);

    res.writeHead(200, { 'content-type': 'application/json' });
    if (req.url?.endsWith('/GetAuthStatus')) {
      res.end(JSON.stringify({
        authResult: {
          hasValidAuth: true,
          unified: true,
          sessionGeneration: currentSessionGen
        }
      }));
      return;
    }
    if (flipSessionGenOnce) {
      flipSessionGenOnce = false;
      currentSessionGen = '11';
    }
    res.end(JSON.stringify({ userStatus: { email: 'user-b@example.test' } }));
  });
  t.after(srv.close);
  portByPid.set(8102, srv.port);

  const mainBin = '/opt/Antigravity/antigravity';
  const lsBin = '/opt/Antigravity/resources/app/extensions/antigravity/bin/language_server_linux_x64';
  const getProcs = () => (lsReady
    ? [
        { pid: 8101, ppid: 1, startTime: 5000, name: 'antigravity', exePath: mainBin, argv0: mainBin, args: mainBin },
        {
          pid: 8102,
          ppid: 8101,
          startTime: 5005,
          name: 'language_server_linux_x64',
          exePath: lsBin,
          argv0: lsBin,
          args: `${lsBin} --csrf_token tok-8102 --override_ide_name antigravity --subclient_type hub`
        }
      ]
    : [
        { pid: 8101, ppid: 1, startTime: 5000, name: 'antigravity', exePath: mainBin, argv0: mainBin, args: mainBin }
      ]);

  const pm = {
    ...processManager,
    listProcessesAsync: async () => getProcs(),
    listProcesses: () => getProcs()
  };

  // 1. Port not owned by target PID -> rejected (endpoint_unreachable), never verified
  lsReady = true;
  const unownedRes = await desktopIdentity.inspectClassicDesktopIdentityOnce({
    platform: 'linux',
    homeDir,
    expectedEmail: 'user-b@example.test',
    processManager: pm,
    probeDeps: {
      platform: 'linux',
      homeDir,
      spawn: makeProbeSpawn({ getProcs, portByPid, socketOwned: false })
    }
  });
  assert.equal(unownedRes.status, 'unconfirmed');

  // 2. Socket owned, but first round flips sessionGeneration mid-query between GetAuthStatus and GetUserStatus:
  // single inspection discards the inconsistent round (`session_generation_changed`), and waitForVerifiedDesktopIdentity retries and succeeds!
  flipSessionGenOnce = true;
  currentSessionGen = '20';
  const firstFlipped = await desktopIdentity.inspectClassicDesktopIdentityOnce({
    platform: 'linux',
    homeDir,
    expectedEmail: 'user-b@example.test',
    processManager: pm,
    probeDeps: {
      platform: 'linux',
      homeDir,
      spawn: makeProbeSpawn({ getProcs, portByPid, socketOwned: true })
    }
  });
  assert.equal(firstFlipped.status, 'unconfirmed');

  // 3. Cold-start timeout -> returns unconfirmed(timeout), then slow startup finishes -> subsequent reverify succeeds!
  lsReady = false;
  const timedOut = await desktopIdentity.waitForVerifiedDesktopIdentity({
    platform: 'linux',
    homeDir,
    expectedEmail: 'user-b@example.test',
    timeoutMs: 90,
    pollIntervalMs: 25,
    processManager: pm,
    probeDeps: {
      platform: 'linux',
      homeDir,
      spawn: makeProbeSpawn({ getProcs, portByPid, socketOwned: true })
    }
  });
  assert.equal(timedOut.status, 'unconfirmed');
  assert.equal(timedOut.timedOut, true);
  assert.equal(timedOut.reasonCode, 'ls_not_ready');

  // Slow cold start: language_server becomes ready after 60ms within a 500ms budget
  setTimeout(() => { lsReady = true; }, 60);
  const slowStartVerified = await desktopIdentity.waitForVerifiedDesktopIdentity({
    platform: 'linux',
    homeDir,
    expectedEmail: 'user-b@example.test',
    timeoutMs: 600,
    pollIntervalMs: 25,
    processManager: pm,
    probeDeps: {
      platform: 'linux',
      homeDir,
      spawn: makeProbeSpawn({ getProcs, portByPid, socketOwned: true })
    }
  });
  assert.equal(slowStartVerified.status, 'verified');
  assert.equal(slowStartVerified.email, 'user-b@example.test');
});

test('desktopIdentity matches default-launched Electron Antigravity (no main --user-data-dir, helper carries default dir) while isolating custom profiles', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-ident-default-udir-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const homeDir = path.join(root, 'home');
  const defaultUdir = path.join(homeDir, '.config', 'Antigravity');
  const customUdir = path.join(root, 'custom-profile');
  fs.mkdirSync(path.join(homeDir, '.gemini', 'antigravity', 'daemon'), { recursive: true });

  const portByPid = new Map();
  const srvDefault = await startMockRpcServer((req, res) => {
    const key = 'remotes:9105';
    const set = portByPid.get(key) || new Set();
    if (req.socket?.remotePort) set.add(req.socket.remotePort);
    portByPid.set(key, set);
    res.writeHead(200, { 'content-type': 'application/json' });
    if (req.url?.endsWith('/GetAuthStatus')) {
      res.end(JSON.stringify({ authResult: { hasValidAuth: true, unified: true, sessionGeneration: '7' } }));
      return;
    }
    res.end(JSON.stringify({ userStatus: { email: 'default-owner@example.test' } }));
  });
  t.after(srvDefault.close);
  portByPid.set(9105, srvDefault.port);

  const mainBin = '/opt/Antigravity/antigravity-app';
  const lsBin = '/opt/Antigravity/resources/bin/language_server';
  const defaultProcsWithHelpers = [
    { pid: 9101, ppid: 1, startTime: 4000, name: 'antigravity-app', exePath: mainBin, argv0: mainBin, args: `${mainBin} --remote-debugging-port=0` },
    { pid: 9102, ppid: 9101, startTime: 4002, name: 'antigravity-app', exePath: mainBin, argv0: mainBin, args: `${mainBin} --type=gpu-process --user-data-dir=${defaultUdir}` },
    { pid: 9103, ppid: 9101, startTime: 4003, name: 'antigravity-app', exePath: mainBin, argv0: mainBin, args: `${mainBin} --type=renderer --user-data-dir=${defaultUdir}` },
    { pid: 9105, ppid: 9101, startTime: 4005, name: 'language_server', exePath: lsBin, argv0: lsBin, args: `${lsBin} --standalone --csrf_token tok-9105 --override_ide_name antigravity --subclient_type hub` },
    { pid: 9106, ppid: 9105, startTime: 4006, name: 'antigravity-app', exePath: mainBin, argv0: mainBin, args: `${mainBin} --import=file:///opt/sidecar/register_loader.js ../launch.mjs device-hub` }
  ];

  // 1. describeDesktopInstances groups sidecar_sdk child as helper and inherits userDataDir from GPU/renderer helpers
  const described = processManager.describeDesktopInstances('classic', defaultProcsWithHelpers, { platform: 'linux' });
  assert.equal(described.instances.length, 1);
  assert.equal(described.instances[0].mainPid, 9101);
  assert.equal(described.instances[0].userDataDir, defaultUdir);
  assert.equal(described.instances[0].helperProcs.some((p) => p.pid === 9106), true);

  let liveProcs = defaultProcsWithHelpers;
  const pm = {
    ...processManager,
    listProcessesAsync: async () => liveProcs,
    listProcesses: () => liveProcs
  };
  const spawn = makeProbeSpawn({ getProcs: () => liveProcs, portByPid, socketOwned: true });

  // 2. Real-world Electron pre-switch check: expectedUserDataDir comes from helper (defaultUdir) -> matches!
  const withDefaultExpected = await desktopIdentity.inspectClassicDesktopIdentityOnce({
    platform: 'linux',
    homeDir,
    env: { HOME: homeDir },
    expectedUserDataDir: defaultUdir,
    processManager: pm,
    probeDeps: { platform: 'linux', homeDir, env: { HOME: homeDir }, spawn }
  });
  assert.equal(withDefaultExpected.status, 'logged_in');
  assert.equal(withDefaultExpected.email, 'default-owner@example.test');

  // 3. Cold-start before GPU/renderer helpers spawn (mainProc has no --user-data-dir yet) still matches defaultUdir!
  liveProcs = [defaultProcsWithHelpers[0], defaultProcsWithHelpers[3]];
  const coldStartDefault = await desktopIdentity.inspectClassicDesktopIdentityOnce({
    platform: 'linux',
    homeDir,
    env: { HOME: homeDir },
    expectedUserDataDir: defaultUdir,
    expectedEmail: 'default-owner@example.test',
    processManager: pm,
    probeDeps: { platform: 'linux', homeDir, env: { HOME: homeDir }, spawn }
  });
  assert.equal(coldStartDefault.status, 'verified');
  assert.equal(coldStartDefault.email, 'default-owner@example.test');

  // 4. Custom profile isolation remains strict: expecting customUdir MUST reject default-launched instance (with or without helpers)
  liveProcs = defaultProcsWithHelpers;
  const customMismatch = await desktopIdentity.inspectClassicDesktopIdentityOnce({
    platform: 'linux',
    homeDir,
    env: { HOME: homeDir },
    expectedUserDataDir: customUdir,
    processManager: pm,
    probeDeps: { platform: 'linux', homeDir, env: { HOME: homeDir }, spawn }
  });
  assert.equal(customMismatch.status, 'not_running');

  // 5. Reverse case: default instance + custom sibling running together -> expecting defaultUdir selects ONLY default instance!
  liveProcs = [
    ...defaultProcsWithHelpers,
    { pid: 9201, ppid: 1, startTime: 4100, name: 'antigravity-app', exePath: mainBin, argv0: mainBin, args: `${mainBin} --user-data-dir=${customUdir}` }
  ];
  const defaultScoped = await desktopIdentity.inspectClassicDesktopIdentityOnce({
    platform: 'linux',
    homeDir,
    env: { HOME: homeDir },
    expectedUserDataDir: defaultUdir,
    processManager: pm,
    probeDeps: { platform: 'linux', homeDir, env: { HOME: homeDir }, spawn }
  });
  assert.equal(defaultScoped.status, 'logged_in');
  assert.equal(defaultScoped.instance?.mainPid, 9101);
});

test('desktopIdentity ignores agy-node / ELECTRON_RUN_AS_NODE MCP children (including lower-PID and orphaned workers) while blocking genuine default+custom multi-instance switches', async (t) => {
  const { createAntigravityManagerService } = require('../src/electron/antigravityManager');
  const switcher = require('../src/electron/antigravityManager/switcher');

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-ident-win-agynode-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const winHome = 'C:\\Users\\fine';
  const winAppData = 'C:\\Users\\fine\\AppData\\Roaming';
  const defaultWinUdir = 'C:\\Users\\fine\\AppData\\Roaming\\Antigravity';
  const mainExe = 'C:\\Users\\fine\\AppData\\Local\\Programs\\Antigravity\\Antigravity.exe';
  const lsExe = 'C:\\Users\\fine\\AppData\\Local\\Programs\\Antigravity\\resources\\bin\\language_server.exe';
  const agyNodeCmd = 'C:\\Users\\fine\\AppData\\Roaming\\Antigravity\\bin\\agy-node.cmd';

  const srv = await startMockRpcServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    if (req.url?.endsWith('/GetAuthStatus')) {
      res.end(JSON.stringify({ authResult: { hasValidAuth: true, unified: true, sessionGeneration: '5' } }));
      return;
    }
    res.end(JSON.stringify({ userStatus: { email: 'shangshuqi666@example.test' } }));
  });
  t.after(srv.close);

  const baseWinProcs = [
    // Lower-PID agy-node custom script child (must never pollute restart args or count as a second GUI main)
    {
      pid: 812,
      ppid: 5549,
      startTime: 1015,
      name: 'Antigravity.exe',
      exePath: mainExe,
      argv0: mainExe,
      args: `"${mainExe}" D:\\custom-mcp\\index.js --stdio`
    },
    // Orphaned ELECTRON_RUN_AS_NODE .mjs worker whose intermediate cmd.exe parent (9999) already exited
    {
      pid: 1900,
      ppid: 9999,
      startTime: 1020,
      name: 'Antigravity.exe',
      exePath: mainExe,
      argv0: mainExe,
      args: `"${mainExe}" D:\\orphan-mcp\\worker.mjs`
    },
    // Real primary Classic GUI main process
    {
      pid: 5636,
      ppid: 9012,
      startTime: 1000,
      name: 'Antigravity.exe',
      exePath: mainExe,
      argv0: mainExe,
      args: `${mainExe} --remote-debugging-port=0`
    },
    {
      pid: 5548,
      ppid: 27120,
      startTime: 1010,
      name: 'cmd.exe',
      exePath: 'C:\\Windows\\system32\\cmd.exe',
      argv0: 'C:\\Windows\\system32\\cmd.exe',
      args: `C:\\Windows\\system32\\cmd.exe /c ""${agyNodeCmd}" sidecars/biomolecular_structure_viewer/dist/mcp_entry.cjs"`
    },
    {
      pid: 5549,
      ppid: 27120,
      startTime: 1014,
      name: 'cmd.exe',
      exePath: 'C:\\Windows\\system32\\cmd.exe',
      argv0: 'C:\\Windows\\system32\\cmd.exe',
      args: `C:\\Windows\\system32\\cmd.exe /c ""${agyNodeCmd}" D:\\custom-mcp\\index.js --stdio"`
    },
    {
      pid: 7676,
      ppid: 5636,
      startTime: 1002,
      name: 'Antigravity.exe',
      exePath: mainExe,
      argv0: mainExe,
      args: `"${mainExe}" --type=gpu-process --user-data-dir="${defaultWinUdir}"`
    },
    // Structural Biology MCP server child spawned via agy-node.cmd (no --type= and no sidecar_sdk)
    {
      pid: 11552,
      ppid: 5548,
      startTime: 1012,
      name: 'Antigravity.exe',
      exePath: mainExe,
      argv0: mainExe,
      args: `"${mainExe}"  sidecars/biomolecular_structure_viewer/dist/mcp_entry.cjs`
    },
    {
      pid: 27120,
      ppid: 5636,
      startTime: 1005,
      name: 'language_server.exe',
      exePath: lsExe,
      argv0: lsExe,
      args: `${lsExe} --standalone --override_ide_name antigravity --subclient_type hub --override_ide_version 2.43.1 --app_data_dir antigravity --enable_sidecars --read_host_bridge_token_from_stdin`
    }
  ];

  assert.equal(processManager.isHelperProcess('Antigravity.exe', baseWinProcs[6].args, mainExe), true);
  const mains = processManager.getMainRunningInstances('classic', baseWinProcs, { platform: 'win32' });
  assert.deepEqual(mains.map((m) => m.pid), [5636]);
  assert.deepEqual(
    processManager.getArgsFromRunningProcess('classic', { platform: 'win32', listProcesses: () => baseWinProcs }),
    ['--remote-debugging-port=0']
  );
  assert.equal(
    processManager.getUserDataDirFromProcess('classic', { platform: 'win32', listProcesses: () => baseWinProcs }),
    defaultWinUdir
  );

  // Even if an orphaned extensionless bare worker (no --user-data-dir, 0 helpers, 0 LS) lingers alongside PID 5636,
  // inspectClassicDesktopIdentityOnce narrows to the active default-profile host PID 5636.
  let liveProcs = [
    ...baseWinProcs,
    {
      pid: 1950,
      ppid: 9998,
      startTime: 1025,
      name: 'Antigravity.exe',
      exePath: mainExe,
      argv0: mainExe,
      args: `"${mainExe}" bin/extensionless-worker`
    }
  ];

  const pm = {
    ...processManager,
    listProcessesAsync: async () => liveProcs,
    listProcesses: () => liveProcs,
    getAntigravityExecutablePathAsync: async () => mainExe,
    getAntigravityExecutablePath: () => mainExe,
    detectAntigravityVersionAsync: async () => '2.43.1',
    detectAntigravityVersion: () => '2.43.1'
  };
  const mockProbe = {
    detectProcessInfos: async () => [{
      pid: 27120,
      kind: 'app',
      csrfToken: 'win-hub-csrf',
      desktopRpcPort: srv.port,
      commandLine: baseWinProcs[7].args
    }],
    listeningPorts: async () => [srv.port],
    _endpointCandidates: () => [{
      scheme: 'http',
      port: srv.port,
      csrfToken: 'win-hub-csrf',
      desktopPid: 27120
    }],
    callLs: ({ port, method }) => new Promise((resolve, reject) => {
      const req = http.request({
        host: '127.0.0.1',
        port,
        method: 'POST',
        path: `/exa.language_server_pb.LanguageServerService/${method}`
      }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))));
      });
      req.on('error', reject);
      req.end('{}');
    })
  };

  const singleHostInspect = await desktopIdentity.inspectClassicDesktopIdentityOnce({
    platform: 'win32',
    homeDir: winHome,
    env: { USERPROFILE: winHome, APPDATA: winAppData },
    expectedExePath: mainExe,
    expectedUserDataDir: defaultWinUdir,
    processManager: pm,
    probe: mockProbe
  });
  assert.equal(singleHostInspect.status, 'logged_in');
  assert.equal(singleHostInspect.email, 'shangshuqi666@example.test');
  assert.equal(singleHostInspect.instance?.mainPid, 5636);

  // Genuine multi-instance check: adding a real second Classic window with --user-data-dir="D:\SecondProfile"
  // must NOT be masked by getUserDataDirFromProcess() and MUST block precheck with ambiguous_instances!
  liveProcs = [
    ...baseWinProcs,
    {
      pid: 31000,
      ppid: 9012,
      startTime: 2000,
      name: 'Antigravity.exe',
      exePath: mainExe,
      argv0: mainExe,
      args: `"${mainExe}" --user-data-dir="D:\\SecondProfile"`
    }
  ];
  const multiPlan = await switcher.resolveSwitchPlanAsync({
    targetClient: 'auto',
    deps: {
      platform: 'win32',
      home: winHome,
      env: { USERPROFILE: winHome, APPDATA: winAppData },
      processManager: pm
    }
  });
  assert.equal(multiPlan.preRestartInstances.length, 2);
  assert.equal(multiPlan.runningUserDataDir, null);

  let closeCalled = 0;
  const svcDir = path.join(root, 'svc');
  const localHome = path.join(root, 'local-home');
  fs.mkdirSync(path.join(localHome, '.gemini'), { recursive: true });
  const { createAntigravityManagerStore } = require('../src/electron/antigravityManager/store');
  const seedStore = createAntigravityManagerStore({ baseDir: svcDir });
  const targetAcc = seedStore.upsertAccount(
    { email: 'qigaotong@example.test' },
    {
      email: 'qigaotong@example.test',
      accessToken: 'ya29.target',
      refreshToken: '1//target-rt',
      expiryTimestamp: Math.floor(Date.now() / 1000) + 3600
    }
  );
  assert.ok(targetAcc?.id);

  const svc = createAntigravityManagerService({
    baseDir: svcDir,
    fetch: async () => new Response('{}', { status: 200 }),
    desktopIdentity: desktopIdentity.createDesktopIdentityVerifier({
      platform: 'win32',
      homeDir: winHome,
      env: { USERPROFILE: winHome, APPDATA: winAppData },
      processManager: pm,
      probe: mockProbe
    }),
    switcherDeps: {
      platform: 'win32',
      home: localHome,
      geminiDir: path.join(localHome, '.gemini'),
      env: { USERPROFILE: winHome, APPDATA: winAppData },
      processManager: {
        ...pm,
        closeAntigravity: async () => { closeCalled += 1; return { closed: true, remainingPids: [] }; }
      }
    }
  });
  t.after(() => svc.stop());

  const blocked = await svc.switchAccountTo(targetAcc.id, 'auto');
  assert.equal(blocked.ok, false);
  assert.equal(blocked.status, 'backup_blocked');
  assert.equal(blocked.reasonCode, 'ambiguous_instances');
  assert.equal(closeCalled, 0, 'neither Classic window may be closed when multiple genuine profiles are active');
});
