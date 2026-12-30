'use strict';

// Linux "start at login" for AppImage builds. Electron's app.setLoginItemSettings
// is a no-op on Linux, so we manage an XDG autostart entry ourselves:
// ~/.config/autostart/token-monitor.desktop pointing Exec= at $APPIMAGE
// (the absolute path the AppImage runtime exports for the running image).

const fs = require('fs');
const os = require('os');
const path = require('path');

const DESKTOP_FILE_NAME = 'token-monitor.desktop';

function autostartSupported({ platform = process.platform, env = process.env } = {}) {
  return platform === 'linux' && Boolean(env.APPIMAGE);
}

// posix join on purpose: XDG paths are POSIX paths, and this keeps the module's
// output identical when the test suite runs on Windows CI.
function desktopFilePath({ env = process.env } = {}) {
  const configHome = env.XDG_CONFIG_HOME || path.posix.join(env.HOME || os.homedir(), '.config');
  return path.posix.join(configHome, 'autostart', DESKTOP_FILE_NAME);
}

// Desktop Entry spec quoting: the Exec argument is double-quoted with `"`, `` ` ``,
// `$` and `\` backslash-escaped, literal `%` doubled for field-code expansion,
// then the string-value layer doubles every backslash.
function quoteExecArgument(value) {
  const quoted = String(value).replace(/%/g, '%%').replace(/[\\"`$]/g, (char) => `\\${char}`);
  return `"${quoted.replace(/\\/g, '\\\\')}"`;
}

// Parse the first argument from a Desktop Entry Exec= line, reversing the
// string-value unescape, quoted argument unescape, and %% field-code unescape.
function parseExecTarget(execLine) {
  if (typeof execLine !== 'string' || !execLine.startsWith('Exec=')) return '';
  const raw = execLine.slice('Exec='.length).trim();
  if (!raw) return '';
  // First undo the desktop-entry string-value layer (\\ -> \).
  const unescapedValue = raw.replace(/\\\\/g, '\\');
  let arg = '';
  if (unescapedValue.startsWith('"')) {
    for (let i = 1; i < unescapedValue.length; i += 1) {
      const ch = unescapedValue[i];
      if (ch === '\\' && i + 1 < unescapedValue.length) {
        arg += unescapedValue[i + 1];
        i += 1;
      } else if (ch === '"') {
        break;
      } else {
        arg += ch;
      }
    }
  } else {
    arg = unescapedValue.split(/\s+/)[0] || '';
  }
  return arg.replace(/%%/g, '%');
}

function isDesktopEntryDisabled(contents) {
  const lines = String(contents || '').split(/\r?\n/);
  return lines.some((line) => {
    const trimmed = line.trim();
    return trimmed === 'Hidden=true' || trimmed === 'X-GNOME-Autostart-enabled=false';
  });
}

function desktopFileContents(appImagePath) {
  return [
    '[Desktop Entry]',
    'Type=Application',
    'Name=Token Monitor',
    `Exec=${quoteExecArgument(appImagePath)}`,
    'X-GNOME-Autostart-enabled=true',
    ''
  ].join('\n');
}

function isAutostartEnabled(options) {
  const env = options?.env || process.env;
  if (!env.APPIMAGE) return false;
  try {
    const contents = fs.readFileSync(desktopFilePath({ env }), 'utf8');
    if (isDesktopEntryDisabled(contents)) return false;
    const execLine = contents.split(/\r?\n/).find((line) => line.startsWith('Exec='));
    return execLine === `Exec=${quoteExecArgument(env.APPIMAGE)}`;
  }
  catch (_) { return false; }
}

function setAutostartEnabled(enabled, options = {}) {
  const env = options.env || process.env;
  const filePath = desktopFilePath({ env });
  try {
    if (enabled) {
      if (!env.APPIMAGE) return false;
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, desktopFileContents(env.APPIMAGE), 'utf8');
    } else {
      fs.rmSync(filePath, { force: true });
    }
  } catch (_) { /* fall through to report the actual on-disk state */ }
  return isAutostartEnabled({ env });
}

// When electron-updater replaces a versioned AppImage (e.g. 0.126.1 -> 0.128.0)
// and emits `appimage-filename-updated`, keep an existing autostart entry
// pointing at the newly moved AppImage instead of the deleted old version.
function updateAutostartPath(nextAppImagePath, options = {}) {
  const target = String(nextAppImagePath || '').trim();
  const env = options.env || process.env;
  if (!target || !isAutostartEnabled({ env })) return false;
  const filePath = desktopFilePath({ env });
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, desktopFileContents(target), 'utf8');
    return true;
  } catch (_) {
    return false;
  }
}

// Repair an existing Token Monitor autostart entry whose Exec target was
// removed (for example after an AppImage upgrade from an older version that did
// not update the desktop file on install). Respects entries the user deleted or
// explicitly disabled via Hidden=true / X-GNOME-Autostart-enabled=false.
function refreshStaleAutostart(options = {}) {
  const env = options.env || process.env;
  const existsSync = options.existsSync || fs.existsSync;
  if (!env.APPIMAGE) return false;
  if (isAutostartEnabled({ env })) return true;
  const filePath = desktopFilePath({ env });
  try {
    const contents = fs.readFileSync(filePath, 'utf8');
    if (isDesktopEntryDisabled(contents)) return false;
    const lines = contents.split(/\r?\n/);
    if (!lines.some((line) => line.trim() === 'Name=Token Monitor')) return false;
    const execLine = lines.find((line) => line.startsWith('Exec='));
    const previousTarget = parseExecTarget(execLine);
    if (!previousTarget || previousTarget === env.APPIMAGE) return false;
    if (existsSync(previousTarget)) return false;
    fs.writeFileSync(filePath, desktopFileContents(env.APPIMAGE), 'utf8');
    return isAutostartEnabled({ env });
  } catch (_) {
    return false;
  }
}

module.exports = {
  autostartSupported,
  desktopFilePath,
  desktopFileContents,
  isAutostartEnabled,
  parseExecTarget,
  refreshStaleAutostart,
  setAutostartEnabled,
  updateAutostartPath
};
