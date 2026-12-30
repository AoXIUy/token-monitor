'use strict';

const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const {
  F_GETFD,
  F_SETFD,
  FD_CLOEXEC,
  markInheritedFdsCloseOnExec,
  prepareLinuxProcessEnvForRelaunch,
  sanitizeAppImageEnv
} = require('../../src/shared/linuxProcessHygiene');

test('sanitizeAppImageEnv is inert outside Linux or without mount overlays', () => {
  assert.equal(sanitizeAppImageEnv({ APPDIR: '/tmp/.mount_Token-a' }, { platform: 'darwin' }), undefined);
  assert.equal(sanitizeAppImageEnv({ APPDIR: '/tmp/.mount_Token-a' }, { platform: 'win32' }), undefined);
  assert.equal(
    sanitizeAppImageEnv({ WAYLAND_DISPLAY: 'wayland-0', DISPLAY: ':0', APPIMAGE: '/opt/Token.AppImage' }, { platform: 'linux' }),
    undefined
  );
});

test('sanitizeAppImageEnv strips APPDIR and stacked AppImage overlays across generations', () => {
  const env = {
    APPIMAGE: '/home/user/Token-Monitor-0.128.0-arm64.AppImage',
    APPDIR: '/tmp/.mount_Token-MkV31h',
    LD_LIBRARY_PATH: '/tmp/.mount_Token-MkV31h/usr/lib:/tmp/.mount_Token-Iq6wPG/usr/lib:/opt/custom/lib',
    PATH: '/tmp/.mount_Token-MkV31h:/tmp/.mount_Token-MkV31h/usr/sbin:/tmp/.mount_Token-LjMCcv:/usr/local/bin:/usr/bin',
    XDG_DATA_DIRS: '/tmp/.mount_Token-MkV31h/usr/share/:/tmp/.mount_Token-Iq6wPG/usr/share/:/usr/share/gnome:/usr/local/share/:/usr/share/:/usr/share/gnome:/usr/share/',
    GSETTINGS_SCHEMA_DIR: '/tmp/.mount_Token-MkV31h/usr/share/glib-2.0/schemas'
  };
  const cleaned = sanitizeAppImageEnv(env, { platform: 'linux' });
  assert.ok(cleaned);
  assert.equal(Object.hasOwn(cleaned, 'APPDIR'), false);
  assert.equal(cleaned.APPIMAGE, env.APPIMAGE);
  assert.equal(cleaned.LD_LIBRARY_PATH, '/opt/custom/lib');
  assert.equal(cleaned.PATH, '/usr/local/bin:/usr/bin');
  assert.equal(cleaned.XDG_DATA_DIRS, '/usr/share/gnome:/usr/local/share/:/usr/share/');
  assert.equal(Object.hasOwn(cleaned, 'GSETTINGS_SCHEMA_DIR'), false);
});

test('sanitizeAppImageEnv deletes LD_LIBRARY_PATH when only mount overlays remain and honors ORIG_LD_LIBRARY_PATH', () => {
  const onlyMounts = sanitizeAppImageEnv({
    APPDIR: '/tmp/.mount_Token-a',
    LD_LIBRARY_PATH: '/tmp/.mount_Token-a/usr/lib:/tmp/.mount_Token-b/usr/lib'
  }, { platform: 'linux' });
  assert.ok(onlyMounts);
  assert.equal(Object.hasOwn(onlyMounts, 'LD_LIBRARY_PATH'), false);

  const restored = sanitizeAppImageEnv({
    APPDIR: '/tmp/.mount_Token-a',
    LD_LIBRARY_PATH: '/tmp/.mount_Token-a/usr/lib:/extra/lib',
    ORIG_LD_LIBRARY_PATH: '/usr/local/lib'
  }, { platform: 'linux' });
  assert.ok(restored);
  assert.equal(restored.LD_LIBRARY_PATH, '/usr/local/lib');
});

test('sanitizeAppImageEnv preserves active APPDIR when requested while stripping stale mounts', () => {
  const cleaned = sanitizeAppImageEnv({
    APPDIR: '/tmp/.mount_Token-new',
    LD_LIBRARY_PATH: '/tmp/.mount_Token-new/usr/lib:/tmp/.mount_Token-old/usr/lib:/usr/lib/custom'
  }, { platform: 'linux', preserveCurrentAppDir: true });
  assert.ok(cleaned);
  assert.equal(cleaned.APPDIR, '/tmp/.mount_Token-new');
  assert.equal(cleaned.LD_LIBRARY_PATH, '/tmp/.mount_Token-new/usr/lib:/usr/lib/custom');
});

test('prepareLinuxProcessEnvForRelaunch mutates in place, preserves APPIMAGE, and rolls back cleanly', () => {
  const env = {
    APPIMAGE: '/apps/Token-Monitor-0.128.0.AppImage',
    APPDIR: '/tmp/.mount_Token-abc',
    LD_LIBRARY_PATH: '/tmp/.mount_Token-abc/usr/lib',
    PATH: '/tmp/.mount_Token-abc:/usr/bin'
  };
  const restore = prepareLinuxProcessEnvForRelaunch(env, { platform: 'linux' });
  assert.equal(env.APPIMAGE, '/apps/Token-Monitor-0.128.0.AppImage');
  assert.equal(Object.hasOwn(env, 'APPDIR'), false);
  assert.equal(Object.hasOwn(env, 'LD_LIBRARY_PATH'), false);
  assert.equal(env.PATH, '/usr/bin');

  restore();
  assert.equal(env.APPDIR, '/tmp/.mount_Token-abc');
  assert.equal(env.LD_LIBRARY_PATH, '/tmp/.mount_Token-abc/usr/lib');
  assert.equal(env.PATH, '/tmp/.mount_Token-abc:/usr/bin');
});

test('markInheritedFdsCloseOnExec skips stdio, already-CLOEXEC, and closed descriptors', () => {
  assert.deepEqual(markInheritedFdsCloseOnExec({ platform: 'darwin' }), { supported: false, marked: 0, skipped: 0 });
  assert.deepEqual(markInheritedFdsCloseOnExec({ platform: 'win32' }), { supported: false, marked: 0, skipped: 0 });

  const flagsByFd = new Map([
    [0, 0],
    [1, 0],
    [2, 0],
    [3, FD_CLOEXEC],
    [4, 0],
    [5, -1],
    [12, 0]
  ]);
  const setCalls = [];
  const result = markInheritedFdsCloseOnExec({
    platform: 'linux',
    readdirSync: () => ['0', '1', '2', '3', '4', '5', '12', 'invalid'],
    fcntl: (fd, cmd, _type, arg) => {
      if (cmd === F_GETFD) return flagsByFd.get(fd) ?? -1;
      if (cmd === F_SETFD) {
        setCalls.push([fd, arg]);
        flagsByFd.set(fd, arg);
        return 0;
      }
      return -1;
    }
  });
  assert.deepEqual(result, { supported: true, marked: 2, skipped: 6 });
  assert.deepEqual(setCalls, [[4, FD_CLOEXEC], [12, FD_CLOEXEC]]);
});

test('markInheritedFdsCloseOnExec prevents non-CLOEXEC FDs from leaking into forked children on Linux', {
  skip: process.platform !== 'linux'
}, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-fd-hygiene-'));
  const sentinelPath = path.join(dir, 'sentinel.txt');
  const childScript = path.join(dir, 'child.js');
  fs.writeFileSync(sentinelPath, 'keep-open-in-parent', 'utf8');
  fs.writeFileSync(childScript, [
    "'use strict';",
    "const fs = require('node:fs');",
    'const targets = [];',
    "for (const entry of fs.readdirSync('/proc/self/fd')) {",
    '  try { targets.push(fs.readlinkSync(`/proc/self/fd/${entry}`)); } catch (_) {}',
    '}',
    'process.send({ targets });',
    'process.exit(0);'
  ].join('\n'), 'utf8');

  const koffi = require('koffi');
  const fcntl = koffi.load(null).func('int fcntl(int fd, int cmd, ...)');
  const fd = fs.openSync(sentinelPath, 'r');
  t.after(() => {
    try { fs.closeSync(fd); } catch (_) {}
    fs.rmSync(dir, { recursive: true, force: true });
  });

  // Explicitly clear FD_CLOEXEC to mirror Chromium's leaked descriptors.
  assert.equal(fcntl(fd, F_SETFD, 'int', 0), 0);
  assert.equal(fcntl(fd, F_GETFD), 0);

  const inspectChildFds = () => new Promise((resolve, reject) => {
    const child = fork(childScript, [], { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
    let targets = null;
    child.on('message', (msg) => { targets = msg?.targets || []; });
    child.once('error', reject);
    child.once('exit', (code) => {
      if (code !== 0) reject(new Error(`child exited with ${code}`));
      else resolve(targets || []);
    });
  });

  // Before hygiene: child inherits the non-CLOEXEC sentinel FD.
  const leakedTargets = await inspectChildFds();
  assert.equal(leakedTargets.includes(sentinelPath), true, 'expected raw non-CLOEXEC FD to leak before hygiene');

  // After hygiene: parent keeps the FD open and readable, while forked child
  // receives IPC cleanly and no longer inherits the sentinel FD.
  const hygiene = markInheritedFdsCloseOnExec();
  assert.equal(hygiene.supported, true);
  assert.ok(hygiene.marked >= 1);
  assert.equal(fcntl(fd, F_GETFD) & FD_CLOEXEC, FD_CLOEXEC);

  const buf = Buffer.alloc(64);
  const bytesRead = fs.readSync(fd, buf, 0, buf.length, 0);
  assert.equal(buf.subarray(0, bytesRead).toString('utf8'), 'keep-open-in-parent');

  const cleanTargets = await inspectChildFds();
  assert.equal(cleanTargets.includes(sentinelPath), false, 'hygiene must prevent sentinel FD from leaking into child');
});
