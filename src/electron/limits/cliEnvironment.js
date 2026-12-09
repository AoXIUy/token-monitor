// @ts-check
'use strict';

const { execFile } = require('node:child_process');
const { isIP } = require('node:net');
const { promisify } = require('node:util');
const { cleanProxyUrl, resolveProxyConfig } = require('../../shared/outboundFetch');
const { effectiveAppProxy, normalizeProxyUrl } = require('../networkProxy');

const execFileAsync = promisify(execFile);
const PROXY_KEYS = ['http_proxy', 'https_proxy', 'all_proxy', 'no_proxy'];
const WINDOWS_INTERNET_SETTINGS_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings';
// Some clients support only literal hosts; include common loopback literals
// alongside the ranges understood by clients with CIDR support.
const LOCAL_BYPASS = ['localhost', '.localhost', '127.0.0.1', '127.0.0.0/8', '169.254.0.0/16', '::1', 'fe80::/10'];

/**
 * Read only the top-level settings from scutil. Scoped interfaces and PAC
 * can select different routes per destination and cannot be exported as env.
 * @param {string} output
 */
function parseMacSystemProxy(output) {
  const values = new Map(Array.from(output.matchAll(/^ {2}(\w+) : ([^\r\n]+)$/gm), ([, key, value]) => [key, value.trim()]));
  if (values.get('ProxyAutoConfigEnable') === '1' || values.get('ProxyAutoDiscoveryEnable') === '1') return null;
  /** @param {string} scheme */
  const proxyFor = (scheme) => {
    const host = values.get(`${scheme}Proxy`);
    const port = values.get(`${scheme}Port`);
    if (values.get(`${scheme}Enable`) !== '1' || !host || !port || !/^\d+$/.test(port) || Number(port) < 1) return '';
    return normalizeProxyUrl(`http://${isIP(host) === 6 ? `[${host}]` : host}:${port}`);
  };
  const httpProxy = proxyFor('HTTP');
  const httpsProxy = proxyFor('HTTPS');
  if (!httpProxy && !httpsProxy) return null;
  const list = /^ {2}ExceptionsList : <array> \{\r?\n([\s\S]*?)^ {2}\}/m.exec(output)?.[1] || '';
  const exceptions = Array.from(list.matchAll(/^ {4}\d+ : ([^\s,]+)\s*$/gm), ([, entry]) => entry.replace(/^\*\./, '.'));
  return { httpProxy, httpsProxy, noProxy: [...new Set([...exceptions, ...LOCAL_BYPASS])].join(',') };
}

/** @param {string} raw */
function normalizeWindowsBypassEntry(raw) {
  const entry = raw.trim();
  if (!entry) return '';
  if (entry === '*') return '*';
  // WinINET directives (`<local>`, `<-loopback>`) and scheme-scoped rules
  // have no standard NO_PROXY equivalent.
  if ((entry.startsWith('<') && entry.endsWith('>')) || entry.includes('://')) return '';
  const wildcardIp = /^(\d{1,3}(?:\.\d{1,3}){0,2})(?:\.\*)+$/.exec(entry);
  if (wildcardIp) {
    const octets = wildcardIp[1].split('.');
    if (octets.length <= 3 && octets.every((octet) => Number(octet) <= 255)) {
      const padded = [...octets, ...Array(4 - octets.length).fill('0')].join('.');
      return `${padded}/${octets.length * 8}`;
    }
    return '';
  }
  const normalized = entry.replace(/^\*\./, '.');
  return normalized.includes('*') ? '' : normalized;
}

/**
 * Parse Windows Internet Settings registry output from `reg.exe query`.
 * Only static HTTP/HTTPS proxies can be exported through env; PAC
 * (`AutoConfigURL`) selects routes per destination and is left to the CLI.
 * @param {string} output
 */
function parseWindowsSystemProxy(output) {
  /** @type {Map<string, string>} */
  const values = new Map();
  for (const line of String(output || '').split(/\r?\n/)) {
    const match = /^\s+([A-Za-z0-9_.-]+)\s+(REG_[A-Z0-9_]+)(?:\s+(.*))?$/i.exec(line);
    if (match) values.set(match[1].toLowerCase(), (match[3] || '').trim());
  }
  if (!/^(?:0x0*1|1)$/i.test(values.get('proxyenable') || '')) return null;
  if (values.get('autoconfigurl')) return null;
  const server = values.get('proxyserver') || '';
  if (!server) return null;
  let httpProxy = '';
  let httpsProxy = '';
  if (server.includes('=')) {
    for (const part of server.split(';')) {
      const match = /^([a-z0-9+.-]+)\s*=\s*(.+)$/i.exec(part.trim());
      if (!match) continue;
      const scheme = match[1].toLowerCase();
      const target = normalizeProxyUrl(match[2]);
      if (scheme === 'http' && target) httpProxy = target;
      else if (scheme === 'https' && target) httpsProxy = target;
    }
  } else {
    const target = normalizeProxyUrl(server);
    httpProxy = target;
    httpsProxy = target;
  }
  if (!httpProxy && !httpsProxy) return null;
  const rawOverrides = values.get('proxyoverride') || '';
  const exceptions = rawOverrides
    .split(/[;,\s]+/)
    .map(normalizeWindowsBypassEntry)
    .filter(Boolean);
  const noProxy = exceptions.includes('*')
    ? '*'
    : [...new Set([...exceptions, ...LOCAL_BYPASS, 'loopback'])].join(',');
  return { httpProxy, httpsProxy, noProxy };
}

/** @param {NodeJS.ProcessEnv} env @param {{httpProxy: string, httpsProxy: string, noProxy: string}} proxy @param {NodeJS.Platform} platform */
function withProxyEnvironment(env, proxy, platform) {
  const next = { ...env };
  for (const key of Object.keys(next)) {
    if (PROXY_KEYS.includes(key.toLowerCase())) delete next[key];
  }
  for (const [key, value] of [['http_proxy', proxy.httpProxy], ['https_proxy', proxy.httpsProxy], ['no_proxy', proxy.noProxy]]) {
    if (!value) continue;
    next[key.toUpperCase()] = value;
    // On Windows the names alias each other; POSIX CLIs differ in which case they read.
    if (platform !== 'win32') next[key] = value;
  }
  return next;
}

/**
 * @param {{getSettings: () => object, platform?: NodeJS.Platform, readMacProxy?: () => Promise<string>, readWindowsProxy?: () => Promise<string>}} options
 */
function createLimitsCliEnvironment({
  getSettings,
  platform = process.platform,
  readMacProxy = async () => (await execFileAsync('/usr/sbin/scutil', ['--proxy'], { encoding: 'utf8', timeout: 1000, maxBuffer: 64 * 1024 })).stdout,
  readWindowsProxy = async () => (await execFileAsync('reg.exe', ['query', WINDOWS_INTERNET_SETTINGS_KEY], { encoding: 'utf8', timeout: 1000, maxBuffer: 64 * 1024, windowsHide: true })).stdout
}) {
  /** @type {Promise<ReturnType<typeof parseMacSystemProxy>> | null} */
  let reading = null;

  /** @param {NodeJS.ProcessEnv} env @param {AbortSignal} [signal] */
  return async (env, signal) => {
    signal?.throwIfAborted();
    const inherited = resolveProxyConfig(env);
    let app = effectiveAppProxy(getSettings());
    let system = null;
    if (!app && !inherited.httpProxy && !inherited.httpsProxy && (platform === 'darwin' || platform === 'win32')) {
      // Coalesce concurrent reads but pick up OS changes on the next refresh.
      reading ??= (platform === 'darwin'
        ? readMacProxy().then(parseMacSystemProxy, () => null)
        : readWindowsProxy().then(parseWindowsSystemProxy, () => null)
      ).finally(() => { reading = null; });
      system = await reading;
      signal?.throwIfAborted();
      app = effectiveAppProxy(getSettings());
    }
    if (app) {
      const entries = app.bypass.flatMap(({ host, key, ip, port }) =>
        ip || host === '*' ? [key] : [key, `.${host}${port ? `:${port}` : ''}`]);
      const noProxy = entries.includes('*') ? '*' : [...new Set([...entries, ...LOCAL_BYPASS, ...(platform === 'win32' ? ['loopback'] : [])])].join(',');
      return withProxyEnvironment(env, { httpProxy: app.url, httpsProxy: app.url, noProxy }, platform);
    }
    // Let the CLI interpret its inherited scheme-specific variables and
    // ALL_PROXY. The Node HTTP transport's fallbacks can select another route.
    if (inherited.httpProxy || inherited.httpsProxy || !system) return env;
    const next = withProxyEnvironment(env, system, platform);
    // Keep each CLI's existing case preference when both spellings are set.
    // On Windows env names are case-insensitive, so emit only NO_PROXY.
    const noProxyNames = platform === 'win32' ? ['NO_PROXY'] : ['NO_PROXY', 'no_proxy'];
    for (const name of noProxyNames) {
      const bypass = platform === 'win32' ? inherited.noProxy : (cleanProxyUrl(env[name]) || inherited.noProxy);
      if (bypass) next[name] = bypass === '*' || system.noProxy === '*' ? '*' : `${bypass},${system.noProxy}`;
    }
    return next;
  };
}

module.exports = { createLimitsCliEnvironment, parseWindowsSystemProxy };
