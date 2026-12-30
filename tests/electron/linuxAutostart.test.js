'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const {
  autostartSupported,
  desktopFilePath,
  desktopFileContents,
  isAutostartEnabled,
  parseExecTarget,
  refreshStaleAutostart,
  setAutostartEnabled,
  updateAutostartPath
} = require('../../src/electron/linuxAutostart');

function tmpConfigHome() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'token-monitor-autostart-'));
}

test('autostartSupported requires linux and a running AppImage', () => {
  assert.equal(autostartSupported({ platform: 'linux', env: { APPIMAGE: '/opt/Token Monitor.AppImage' } }), true);
  assert.equal(autostartSupported({ platform: 'linux', env: {} }), false);
  assert.equal(autostartSupported({ platform: 'linux', env: { APPIMAGE: '' } }), false);
  assert.equal(autostartSupported({ platform: 'darwin', env: { APPIMAGE: '/x.AppImage' } }), false);
  assert.equal(autostartSupported({ platform: 'win32', env: { APPIMAGE: '/x.AppImage' } }), false);
});

test('desktopFilePath honors XDG_CONFIG_HOME and falls back to ~/.config', () => {
  assert.equal(
    desktopFilePath({ env: { XDG_CONFIG_HOME: '/custom/config' } }),
    '/custom/config/autostart/token-monitor.desktop'
  );
  assert.equal(
    desktopFilePath({ env: { HOME: '/home/frank' } }),
    '/home/frank/.config/autostart/token-monitor.desktop'
  );
});

test('desktopFileContents produces a desktop entry pointing at the AppImage', () => {
  const contents = desktopFileContents('/opt/apps/Token Monitor.AppImage');
  assert.match(contents, /^\[Desktop Entry\]\n/);
  assert.match(contents, /\nType=Application\n/);
  assert.match(contents, /\nName=Token Monitor\n/);
  assert.match(contents, /\nExec="\/opt\/apps\/Token Monitor\.AppImage"\n/);
  assert.match(contents, /\nX-GNOME-Autostart-enabled=true\n/);
  assert.ok(contents.endsWith('\n'));
});

test('desktopFileContents escapes reserved characters inside the quoted Exec argument', () => {
  const contents = desktopFileContents('/home/a"b/$HOME/`x`/App\\Image.AppImage');
  const execLine = contents.split('\n').find((line) => line.startsWith('Exec='));
  assert.equal(execLine, 'Exec="/home/a\\\\"b/\\\\$HOME/\\\\`x\\\\`/App\\\\\\\\Image.AppImage"');
});

test('desktopFileContents escapes literal percent signs in Exec arguments', () => {
  const contents = desktopFileContents('/opt/apps/Token Monitor 100%.AppImage');
  const execLine = contents.split('\n').find((line) => line.startsWith('Exec='));
  assert.equal(execLine, 'Exec="/opt/apps/Token Monitor 100%%.AppImage"');
});

test('setAutostartEnabled(true) writes the desktop file, creating the autostart dir', () => {
  const configHome = tmpConfigHome();
  const env = { XDG_CONFIG_HOME: configHome, APPIMAGE: '/opt/Token Monitor.AppImage' };
  assert.equal(isAutostartEnabled({ env }), false);
  assert.equal(setAutostartEnabled(true, { env }), true);
  assert.equal(isAutostartEnabled({ env }), true);
  const written = fs.readFileSync(path.join(configHome, 'autostart', 'token-monitor.desktop'), 'utf8');
  assert.match(written, /Exec="\/opt\/Token Monitor\.AppImage"/);
});

test('isAutostartEnabled requires the desktop file to target the current AppImage', () => {
  const configHome = tmpConfigHome();
  const env = { XDG_CONFIG_HOME: configHome, APPIMAGE: '/opt/Token Monitor.AppImage' };
  const staleEnv = { XDG_CONFIG_HOME: configHome, APPIMAGE: '/old/Token Monitor.AppImage' };
  setAutostartEnabled(true, { env: staleEnv });
  assert.equal(isAutostartEnabled({ env }), false);
  assert.equal(setAutostartEnabled(true, { env }), true);
  assert.equal(isAutostartEnabled({ env }), true);
});

test('setAutostartEnabled(false) removes the desktop file and is idempotent', () => {
  const configHome = tmpConfigHome();
  const env = { XDG_CONFIG_HOME: configHome, APPIMAGE: '/opt/Token Monitor.AppImage' };
  setAutostartEnabled(true, { env });
  assert.equal(setAutostartEnabled(false, { env }), false);
  assert.equal(isAutostartEnabled({ env }), false);
  assert.equal(setAutostartEnabled(false, { env }), false); // no file present — must not throw
});

test('setAutostartEnabled(true) without an AppImage path reports failure', () => {
  const configHome = tmpConfigHome();
  const env = { XDG_CONFIG_HOME: configHome };
  assert.equal(setAutostartEnabled(true, { env }), false);
  assert.equal(isAutostartEnabled({ env }), false);
});

test('parseExecTarget round-trips quoted Desktop Entry Exec paths with special characters', () => {
  for (const sample of [
    '/opt/apps/Token Monitor.AppImage',
    '/home/a"b/$HOME/`x`/App\\Image.AppImage',
    '/opt/apps/Token Monitor 100%.AppImage'
  ]) {
    const execLine = desktopFileContents(sample).split('\n').find((line) => line.startsWith('Exec='));
    assert.equal(parseExecTarget(execLine), sample);
  }
});

test('isAutostartEnabled respects Hidden=true and X-GNOME-Autostart-enabled=false', () => {
  const configHome = tmpConfigHome();
  const env = { XDG_CONFIG_HOME: configHome, APPIMAGE: '/opt/Token-Monitor-0.128.0.AppImage' };
  const filePath = desktopFilePath({ env });
  setAutostartEnabled(true, { env });
  assert.equal(isAutostartEnabled({ env }), true);

  fs.writeFileSync(filePath, desktopFileContents(env.APPIMAGE) + 'Hidden=true\n', 'utf8');
  assert.equal(isAutostartEnabled({ env }), false);

  fs.writeFileSync(filePath, desktopFileContents(env.APPIMAGE).replace('X-GNOME-Autostart-enabled=true', 'X-GNOME-Autostart-enabled=false'), 'utf8');
  assert.equal(isAutostartEnabled({ env }), false);
});

test('updateAutostartPath updates an enabled entry when an AppImage updates to a new versioned filename', () => {
  const configHome = tmpConfigHome();
  const oldEnv = { XDG_CONFIG_HOME: configHome, APPIMAGE: '/home/user/Token-Monitor-0.126.1-arm64.AppImage' };
  const newPath = '/home/user/Token-Monitor-0.128.0-arm64.AppImage';
  const newEnv = { XDG_CONFIG_HOME: configHome, APPIMAGE: newPath };

  // No-op when autostart was not enabled.
  assert.equal(updateAutostartPath(newPath, { env: oldEnv }), false);
  assert.equal(fs.existsSync(desktopFilePath({ env: oldEnv })), false);

  setAutostartEnabled(true, { env: oldEnv });
  assert.equal(updateAutostartPath(newPath, { env: oldEnv }), true);
  assert.equal(isAutostartEnabled({ env: newEnv }), true);
});

test('refreshStaleAutostart migrates an entry whose old AppImage was removed while preserving existing or disabled entries', () => {
  const configHome = tmpConfigHome();
  const oldPath = path.join(configHome, 'Token-Monitor-0.126.1-arm64.AppImage');
  const newPath = path.join(configHome, 'Token-Monitor-0.128.0-arm64.AppImage');
  const oldEnv = { XDG_CONFIG_HOME: configHome, APPIMAGE: oldPath };
  const newEnv = { XDG_CONFIG_HOME: configHome, APPIMAGE: newPath };

  setAutostartEnabled(true, { env: oldEnv });
  // While the old AppImage still exists on disk, do not silently overwrite the entry.
  fs.writeFileSync(oldPath, 'stub', 'utf8');
  assert.equal(refreshStaleAutostart({ env: newEnv }), false);
  assert.equal(isAutostartEnabled({ env: newEnv }), false);

  // Once the old AppImage is gone (e.g. replaced during upgrade), migrate Exec= to the running AppImage.
  fs.rmSync(oldPath);
  assert.equal(refreshStaleAutostart({ env: newEnv }), true);
  assert.equal(isAutostartEnabled({ env: newEnv }), true);

  // Respect explicitly disabled entries even when their previous target no longer exists.
  setAutostartEnabled(true, { env: oldEnv });
  const filePath = desktopFilePath({ env: newEnv });
  fs.writeFileSync(filePath, desktopFileContents(oldPath) + 'Hidden=true\n', 'utf8');
  assert.equal(refreshStaleAutostart({ env: newEnv }), false);
  assert.equal(isAutostartEnabled({ env: newEnv }), false);
});
