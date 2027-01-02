// @ts-check
'use strict';

const crypto = require('node:crypto');
const http = require('node:http');
const { _officialOAuthClient } = require('../../shared/providers/antigravity/oauth');

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const USERINFO_URL = 'https://www.googleapis.com/oauth2/v2/userinfo';
const TOKEN_REFRESH_SKEW_SECONDS = 900;
const DEFAULT_OAUTH_TIMEOUT_MS = 5 * 60_000;

const BUILTIN_PERSONAL_CLIENT_KEY = 'antigravity_personal';
const BUILTIN_ENTERPRISE_CLIENT_KEY = 'antigravity_enterprise';
const BUILTIN_UNIFIED_CLIENT_KEY = 'antigravity_unified';
const BUILTIN_GCP_CLIENT_KEY = 'antigravity_gcp';

const FLEXIBLE_API_SCOPE = 'https://www.googleapis.com/auth/flexible-api';
const LEGACY_CLIENT_KEYS = Object.freeze([
  'antigravity',
  BUILTIN_ENTERPRISE_CLIENT_KEY,
  BUILTIN_PERSONAL_CLIENT_KEY
]);
const UNIFIED_CHANNEL_KEYS = Object.freeze([
  BUILTIN_UNIFIED_CLIENT_KEY,
  BUILTIN_GCP_CLIENT_KEY
]);

// Antigravity ships a second official Google desktop OAuth client in its Go
// binaries (used by Antigravity 2.40+ unified keyring / GCP / Enterprise flows;
// also built into Antigravity-Manager oauth.rs). Desktop OAuth clients cannot
// keep their secret confidential, so keep it as a built-in fallback while
// letting explicit environment variables take precedence.
const BUILTIN_GCP_CLIENT_ID = '884354919052-36trc1jjb3tguiac32ov6cod268c5blh.apps.googleusercontent.com';
const BUILTIN_GCP_CLIENT_SECRET = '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';

const SCOPES = Object.freeze([
  'https://www.googleapis.com/auth/cloud-platform',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
  'https://www.googleapis.com/auth/cclog',
  'https://www.googleapis.com/auth/experimentsandconfigs',
  'https://www.googleapis.com/auth/aicode'
]);

const RefreshScope = Object.freeze({
  /** @param {number} [skewSeconds] */
  primary: (skewSeconds = TOKEN_REFRESH_SKEW_SECONDS) => ({ kind: /** @type {const} */ ('primary'), skewSeconds }),
  quota: Object.freeze({ kind: /** @type {const} */ ('quota') }),
  switch: Object.freeze({ kind: /** @type {const} */ ('switch') }),
  /** @param {boolean} modern */
  classic: (modern) => ({ kind: /** @type {const} */ ('classic'), modern: Boolean(modern) }),
  forced: Object.freeze({ kind: /** @type {const} */ ('forced') })
});

/**
 * @param {string | null | undefined} key
 * @returns {string}
 */
function normalizeClientKey(key) {
  return String(key || '').trim().toLowerCase();
}

/**
 * Enterprise/GCP OAuth client predicate matching Antigravity-Manager v5.0.8 `oauth.rs`.
 * Explicitly returns `false` for `antigravity_unified` (personal 2.40+ 884 client).
 *
 * @param {string | null | undefined} clientKey
 * @returns {boolean}
 */
function isGcpEnterpriseClient(clientKey) {
  const key = normalizeClientKey(clientKey);
  if (!key) return false;
  return key === BUILTIN_GCP_CLIENT_KEY || key.includes('gcp') || key.includes('vertex');
}

/**
 * Return true for Antigravity 2.40+ 884 OAuth clients (`antigravity_unified` or GCP/Vertex enterprise).
 *
 * @param {string | null | undefined} clientKey
 * @returns {boolean}
 */
function isUnifiedOAuthClient(clientKey) {
  const key = normalizeClientKey(clientKey);
  if (!key) return false;
  return key === BUILTIN_UNIFIED_CLIENT_KEY || isGcpEnterpriseClient(key);
}

/**
 * Return true when an OAuth client uses Google's 884 `flexible-api` scope (v5.0.8 PR #4354).
 *
 * @param {{ key?: string, clientId?: string } | null | undefined} client
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {boolean}
 */
function usesFlexibleApiScope(client, env = process.env) {
  const key = normalizeClientKey(client?.key);
  const gcpId = String(env?.ANTIGRAVITY_GCP_OAUTH_CLIENT_ID || '').trim() || BUILTIN_GCP_CLIENT_ID;
  return key === BUILTIN_GCP_CLIENT_KEY
    || key === BUILTIN_UNIFIED_CLIENT_KEY
    || String(client?.clientId || '').trim() === gcpId;
}

/**
 * @param {NodeJS.ProcessEnv} [env]
 */
function buildOAuthClients(env = process.env) {
  /** @type {Array<{ key: string, label: string, clientId: string, clientSecret: string, isBuiltin: boolean }>} */
  const clients = [];

  const envStdId = String(env?.ANTIGRAVITY_OAUTH_CLIENT_ID || '').trim();
  const envStdSecret = String(env?.ANTIGRAVITY_OAUTH_CLIENT_SECRET || '').trim();
  const fallbackStd = _officialOAuthClient();
  const stdId = (envStdId && envStdSecret) ? envStdId : String(fallbackStd?.clientId || '').trim();
  const stdSecret = (envStdId && envStdSecret) ? envStdSecret : String(fallbackStd?.clientSecret || '').trim();
  if (stdId && stdSecret) {
    clients.push({
      key: BUILTIN_ENTERPRISE_CLIENT_KEY,
      label: 'Antigravity (Standard)',
      clientId: stdId,
      clientSecret: stdSecret,
      isBuiltin: !(envStdId && envStdSecret)
    });
  }

  const envGcpId = String(env?.ANTIGRAVITY_GCP_OAUTH_CLIENT_ID || '').trim();
  const envGcpSecret = String(env?.ANTIGRAVITY_GCP_OAUTH_CLIENT_SECRET || '').trim();
  const gcpId = (envGcpId && envGcpSecret) ? envGcpId : BUILTIN_GCP_CLIENT_ID;
  const gcpSecret = (envGcpId && envGcpSecret) ? envGcpSecret : BUILTIN_GCP_CLIENT_SECRET;
  if (gcpId && gcpSecret) {
    clients.push({
      key: BUILTIN_GCP_CLIENT_KEY,
      label: 'Google Cloud / Vertex AI (Enterprise)',
      clientId: gcpId,
      clientSecret: gcpSecret,
      isBuiltin: !(envGcpId && envGcpSecret)
    });
    clients.push({
      key: BUILTIN_UNIFIED_CLIENT_KEY,
      label: 'Antigravity Unified (Personal, 2.40+)',
      clientId: gcpId,
      clientSecret: gcpSecret,
      isBuiltin: !(envGcpId && envGcpSecret)
    });
  }

  const rawExtra = String(env?.ANTIGRAVITY_OAUTH_CLIENTS || '').trim();
  if (rawExtra) {
    for (const entry of rawExtra.split(';')) {
      const trimmed = entry.trim();
      if (!trimmed) continue;
      const parts = trimmed.split('|').map((v) => v.trim());
      if (parts.length < 3 || !parts[0] || !parts[1] || !parts[2]) continue;
      const key = parts[0].toLowerCase();
      const custom = {
        key,
        label: parts[3] || key,
        clientId: parts[1],
        clientSecret: parts[2],
        isBuiltin: false
      };
      const existingIdx = clients.findIndex((c) => c.key === key);
      if (existingIdx >= 0) clients[existingIdx] = custom;
      else clients.push(custom);
    }
  }
  return clients;
}

/**
 * Candidate OAuth clients deduplicated by `clientId` (v5.0.8 `oauth.rs::get_candidate_clients`).
 *
 * @param {string | null | undefined} preferredKey
 * @param {NodeJS.ProcessEnv} [env]
 */
function getCandidateClients(preferredKey, env = process.env) {
  const all = buildOAuthClients(env);
  const norm = normalizeClientKey(preferredKey);
  const mappedKey = norm === BUILTIN_PERSONAL_CLIENT_KEY || norm === 'antigravity'
    ? BUILTIN_ENTERPRISE_CLIENT_KEY
    : norm;
  const activeKey = normalizeClientKey(env?.ANTIGRAVITY_OAUTH_CLIENT_KEY) || BUILTIN_ENTERPRISE_CLIENT_KEY;

  /** @type {typeof all} */
  const candidates = [];
  /** @type {Set<string>} */
  const seenClientIds = new Set();

  /** @param {(typeof all)[number] | undefined} client */
  const pushCandidate = (client) => {
    if (!client || seenClientIds.has(client.clientId)) return;
    seenClientIds.add(client.clientId);
    candidates.push(client);
  };

  if (mappedKey) {
    pushCandidate(all.find((c) => c.key === mappedKey));
  }
  pushCandidate(all.find((c) => c.key === activeKey));
  for (const client of all) {
    pushCandidate(client);
  }
  return candidates;
}

/**
 * @param {string | null | undefined} clientKey
 * @param {NodeJS.ProcessEnv} [env]
 */
function selectAuthClient(clientKey, env = process.env) {
  const all = buildOAuthClients(env);
  const norm = normalizeClientKey(clientKey);
  const activeKey = (norm === BUILTIN_PERSONAL_CLIENT_KEY || norm === 'antigravity')
    ? BUILTIN_ENTERPRISE_CLIENT_KEY
    : (norm || normalizeClientKey(env?.ANTIGRAVITY_OAUTH_CLIENT_KEY) || BUILTIN_ENTERPRISE_CLIENT_KEY);
  const matched = all.find((c) => c.key === activeKey);
  if (matched) return matched;
  if (isGcpEnterpriseClient(activeKey)) {
    throw new Error('Enterprise/GCP OAuth client is not configured. Set ANTIGRAVITY_GCP_OAUTH_CLIENT_ID and ANTIGRAVITY_GCP_OAUTH_CLIENT_SECRET (or ANTIGRAVITY_OAUTH_CLIENTS).');
  }
  if (norm) {
    throw new Error(`Unknown OAuth client key: ${norm}`);
  }
  if (all.length === 0) {
    throw new Error('No Google OAuth client is configured');
  }
  return all[0];
}

/**
 * Avoid locking legacy accounts without `projectId` to `antigravity_enterprise` when their
 * `oauthClientKey` was previously unset (v5.0.8 `oauth.rs::normalize_refreshed_oauth_client_key`).
 *
 * @param {Record<string, any>} currentToken
 * @param {string | null | undefined} refreshedClientKey
 * @returns {string}
 */
function normalizeRefreshedOAuthClientKey(currentToken, refreshedClientKey) {
  const currentKey = String(currentToken?.oauthClientKey || '').trim();
  const resolved = String(refreshedClientKey || '').trim() || currentKey;
  const projectMissing = !String(currentToken?.projectId || '').trim();
  if (!currentKey && projectMissing && normalizeClientKey(resolved) === BUILTIN_ENTERPRISE_CLIENT_KEY) {
    return '';
  }
  return resolved;
}

/**
 * @param {number | null | undefined} status
 * @returns {boolean}
 */
function isTransientExchangeError(status) {
  if (status === null || status === undefined || !Number.isFinite(status) || status === 0) {
    return true;
  }
  return status >= 500 || status === 429;
}

/**
 * @param {number} ms
 * @param {AbortSignal} [signal]
 */
function waitRetryBackoff(ms, signal) {
  if (!(ms > 0)) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason || new Error('Aborted'));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason || new Error('Aborted'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve(undefined);
    }, ms);
    timer.unref?.();
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * @param {Record<string, string>} params
 */
function formEncode(params) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && String(v) !== '') sp.set(k, String(v));
  }
  return sp.toString();
}

/**
 * @param {Response} response
 * @param {string} action
 */
async function parseOAuthResponse(response, action) {
  const text = await response.text().catch(() => '');
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch (_) {}
  if (response.ok) return body || {};
  const errCode = String(body?.error || '').trim();
  const desc = String(body?.error_description || body?.error?.message || '').trim();
  const detail = desc
    ? (errCode && !desc.toLowerCase().includes(errCode.toLowerCase()) ? `${desc} (${errCode})` : desc)
    : String(errCode || text || `HTTP ${response.status}`).trim();
  const error = new Error(`${action}: ${detail}`);
  /** @type {any} */ (error).httpStatus = response.status;
  /** @type {any} */ (error).oauthError = errCode;
  throw error;
}

/**
 * @param {string} refreshToken
 * @param {string | null | undefined} preferredClientKey
 * @param {{ fetch?: typeof fetch, env?: NodeJS.ProcessEnv, signal?: AbortSignal, nowSec?: () => number, retryDelayMs?: number }} [deps]
 */
async function refreshAccessToken(refreshToken, preferredClientKey = null, deps = {}) {
  const rt = String(refreshToken || '').trim();
  if (!rt) throw new Error('Refresh token is empty');
  const fetchFn = deps.fetch || fetch;
  const retryDelayMs = Number.isFinite(Number(deps.retryDelayMs)) ? Math.max(0, Number(deps.retryDelayMs)) : 500;
  const trimmedKey = String(preferredClientKey || '').trim();

  // Matches Antigravity-Manager v5.0.8 oauth.rs:
  // named grants stay bound to their issuer; multi-client fallback discovery is strictly for unbound imports.
  /** @type {ReturnType<typeof buildOAuthClients>} */
  let candidates;
  if (trimmedKey) {
    const resolvedClient = selectAuthClient(trimmedKey, deps.env);
    candidates = [{ ...resolvedClient, key: trimmedKey }];
  } else {
    candidates = getCandidateClients(null, deps.env);
  }
  if (candidates.length === 0) {
    throw new Error('No Google OAuth client is configured');
  }

  let lastError = null;

  for (let i = 0; i < candidates.length; i += 1) {
    const client = candidates[i];
    let clientErr = null;

    // Confirm suspected invalid_grant once after 500ms backoff (matches v5.0.8 oauth.rs)
    for (let retryCount = 0; retryCount < 2; retryCount += 1) {
      if (retryCount > 0) {
        await waitRetryBackoff(retryDelayMs, deps.signal);
      }
      try {
        const timeoutSignal = AbortSignal.timeout(15_000);
        const requestSignal = deps.signal ? AbortSignal.any([deps.signal, timeoutSignal]) : timeoutSignal;
        const response = await fetchFn(TOKEN_URL, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: formEncode({
            client_id: client.clientId,
            client_secret: client.clientSecret,
            refresh_token: rt,
            grant_type: 'refresh_token'
          }),
          signal: requestSignal
        });
        const payload = await parseOAuthResponse(response, 'Google OAuth refresh failed');
        const accessToken = String(payload.access_token || '').trim();
        if (!accessToken) throw new Error('Google OAuth refresh returned no access_token');
        const expiresIn = Math.max(60, Number(payload.expires_in) || 3599);
        const nowSec = deps.nowSec ? deps.nowSec() : Math.floor(Date.now() / 1000);
        return {
          accessToken,
          refreshToken: String(payload.refresh_token || '').trim() || rt,
          expiresIn,
          expiryTimestamp: nowSec + expiresIn,
          idToken: String(payload.id_token || '').trim(),
          tokenType: String(payload.token_type || '').trim() || 'Bearer',
          oauthClientKey: client.key
        };
      } catch (error) {
        clientErr = error;
        const msg = String(error instanceof Error ? error.message : error).toLowerCase();
        const oauthErr = String(/** @type {any} */ (error)?.oauthError || '').toLowerCase();
        const isInvalidGrant = oauthErr === 'invalid_grant' || msg.includes('invalid_grant');
        if (isInvalidGrant && retryCount === 0 && !deps.signal?.aborted) {
          continue;
        }
        break;
      }
    }

    if (clientErr) {
      lastError = clientErr;
      const msg = String(clientErr instanceof Error ? clientErr.message : clientErr).toLowerCase();
      const oauthErr = String(/** @type {any} */ (clientErr)?.oauthError || '').toLowerCase();
      const status = Number(/** @type {any} */ (clientErr)?.httpStatus || 0);
      const isClientMismatch = oauthErr === 'invalid_client'
        || oauthErr === 'unauthorized_client'
        || msg.includes('invalid_client')
        || msg.includes('unauthorized_client')
        || status === 400
        || status === 401
        || status === 403;
      const isInvalidGrant = oauthErr === 'invalid_grant' || msg.includes('invalid_grant');
      if (isInvalidGrant && !isClientMismatch) {
        throw clientErr;
      }
      if (isClientMismatch && i < candidates.length - 1) {
        continue;
      }
      throw clientErr;
    }
  }
  throw lastError || new Error('Google OAuth refresh failed');
}

/**
 * Dual-channel TokenData helpers matching Antigravity-Manager v5.0.8 `models/token.rs`.
 */

/**
 * @param {Record<string, any> | null | undefined} token
 * @returns {string}
 */
function tokenKey(token) {
  const key = String(token?.oauthClientKey || token?.oauth_client_key || '').trim();
  return key || 'antigravity';
}

/**
 * Create a non-recursive ChannelToken snapshot from a primary TokenData object.
 * Project and session belong to the account and are never copied into channel slots.
 *
 * @param {Record<string, any>} token
 * @returns {{
 *   accessToken: string,
 *   refreshToken: string,
 *   expiresIn: number,
 *   expiryTimestamp: number,
 *   tokenType: string,
 *   isGcpTos: boolean,
 *   idToken: string
 * }}
 */
function snapshotToken(token) {
  const expiresInRaw = Number(token?.expiresIn ?? token?.expires_in);
  const expiryRaw = Number(token?.expiryTimestamp ?? token?.expiry_timestamp);
  const expiryTimestamp = Number.isFinite(expiryRaw) && expiryRaw > 0
    ? (expiryRaw > 10_000_000_000 ? Math.floor(expiryRaw / 1000) : Math.floor(expiryRaw))
    : 0;
  return {
    accessToken: String(token?.accessToken ?? token?.access_token ?? '').trim(),
    refreshToken: String(token?.refreshToken ?? token?.refresh_token ?? '').trim(),
    expiresIn: Number.isFinite(expiresInRaw) && expiresInRaw > 0 ? Math.floor(expiresInRaw) : 3599,
    expiryTimestamp,
    tokenType: String(token?.tokenType ?? token?.token_type ?? '').trim() || 'Bearer',
    isGcpTos: Boolean(token?.isGcpTos === true || token?.is_gcp_tos === true),
    idToken: String(token?.idToken ?? token?.id_token ?? '').trim()
  };
}

/**
 * @param {Record<string, any> | null | undefined} a
 * @param {Record<string, any> | null | undefined} b
 * @returns {boolean}
 */
function sameChannelGrant(a, b) {
  const rtA = String(a?.refreshToken || '').trim();
  const rtB = String(b?.refreshToken || '').trim();
  return Boolean(rtA && rtA === rtB);
}

/**
 * @param {Record<string, any>} target
 * @param {Record<string, any>} src
 */
function copyChannelCredentials(target, src) {
  target.accessToken = String(src.accessToken || '');
  target.refreshToken = String(src.refreshToken || '');
  target.expiresIn = Number(src.expiresIn) || 3599;
  target.expiryTimestamp = Number(src.expiryTimestamp) || 0;
  target.tokenType = String(src.tokenType || 'Bearer') || 'Bearer';
  target.idToken = String(src.idToken || '');
  return target;
}

/**
 * Project a ChannelToken's credentials onto a TokenData object (preserving projectId/email/channelTokens).
 *
 * @param {Record<string, any>} token
 * @param {Record<string, any>} channel
 */
function setPrimaryFromChannel(token, channel) {
  return copyChannelCredentials(token, channel);
}

/**
 * @param {Record<string, any> | null | undefined} token
 * @param {string | null | undefined} rt
 * @returns {boolean}
 */
function matchesRefreshToken(token, rt) {
  const target = String(rt || '').trim();
  if (!target || !token) return false;
  if (String(token.refreshToken || '').trim() === target) return true;
  const channels = token.channelTokens;
  if (!channels || typeof channels !== 'object') return false;
  return Object.values(channels).some((ch) => String(ch?.refreshToken || '').trim() === target);
}

/**
 * @param {Record<string, any> | null | undefined} token
 * @returns {boolean}
 */
function hasIndependentChannel(token) {
  if (!token || !token.channelTokens || typeof token.channelTokens !== 'object') return false;
  const primaryRt = String(token.refreshToken || '').trim();
  return Object.values(token.channelTokens).some((ch) => {
    const chRt = String(ch?.refreshToken || '').trim();
    return Boolean(chRt && chRt !== primaryRt);
  });
}

/**
 * Clone a `channelTokens` map cleanly.
 * @param {Record<string, any> | null | undefined} raw
 * @returns {Record<string, ReturnType<typeof snapshotToken>> | undefined}
 */
function cloneChannelTokensMap(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  /** @type {Record<string, ReturnType<typeof snapshotToken>>} */
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    const key = String(k || '').trim();
    if (!key || !v || typeof v !== 'object') continue;
    const snap = snapshotToken(v);
    if (snap.refreshToken || snap.accessToken) {
      out[key] = snap;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Merge a new authorization (`incoming`) with an existing account token (`previous`), preserving
 * distinct OAuth channels in `channelTokens` instead of clobbering coexisting Legacy/Unified grants.
 * Matches `models/token.rs::merge_authorization`.
 *
 * @param {Record<string, any>} incoming
 * @param {Record<string, any> | null | undefined} previous
 * @returns {Record<string, any>}
 */
function mergeAuthorization(incoming, previous) {
  /** @type {Record<string, any>} */
  const next = {
    ...incoming,
    ...(incoming?.channelTokens ? { channelTokens: cloneChannelTokensMap(incoming.channelTokens) } : {})
  };
  if (!previous) return next;

  const incomingKey = String(next.oauthClientKey || '').trim();
  const prevKey = String(previous.oauthClientKey || '').trim();
  if (!next.channelTokens && !previous.channelTokens && incomingKey === prevKey) {
    return next;
  }

  /** @type {Record<string, ReturnType<typeof snapshotToken>>} */
  const channels = cloneChannelTokensMap(previous.channelTokens) || {};
  const prevSlotKey = tokenKey(previous);
  if (!Object.prototype.hasOwnProperty.call(channels, prevSlotKey)) {
    const prevSnap = snapshotToken(previous);
    if (prevSnap.refreshToken || prevSnap.accessToken) {
      channels[prevSlotKey] = prevSnap;
    }
  }
  if (next.channelTokens) {
    for (const [k, ch] of Object.entries(next.channelTokens)) {
      channels[k] = { ...ch };
    }
  }
  const primary = snapshotToken(next);
  const nextSlotKey = tokenKey(next);
  const slot = channels[nextSlotKey] ? { ...channels[nextSlotKey] } : { ...primary };
  copyChannelCredentials(slot, primary);
  slot.isGcpTos = primary.isGcpTos;
  channels[nextSlotKey] = slot;

  next.channelTokens = channels;
  return next;
}

/**
 * Return the secondary Unified (`884`) channel when primary is not already Unified/GCP.
 * Matches `models/token.rs::unified_channel`.
 *
 * @param {Record<string, any> | null | undefined} token
 * @returns {{ key: string, token: ReturnType<typeof snapshotToken> } | null}
 */
function unifiedChannel(token) {
  if (!token) return null;
  const primaryKey = normalizeClientKey(tokenKey(token));
  if (UNIFIED_CHANNEL_KEYS.includes(primaryKey)) return null;
  const channels = token.channelTokens;
  if (!channels || typeof channels !== 'object') return null;
  for (const key of UNIFIED_CHANNEL_KEYS) {
    const ch = channels[key];
    if (ch && String(ch.refreshToken || '').trim()) {
      return { key, token: snapshotToken(ch) };
    }
  }
  return null;
}

/**
 * Select the matching personal Classic channel for `modern` (`>= 2.40.0`) vs legacy (`< 2.40.0`).
 * Never replaces a user-selected GCP project (`isGcpTos === true`) or custom OAuth client.
 * Matches `models/token.rs::classic_channel`.
 *
 * @param {Record<string, any> | null | undefined} token
 * @param {boolean} modern
 * @returns {{ key: string, token: ReturnType<typeof snapshotToken> } | null}
 */
function classicChannel(token, modern) {
  if (!token) return null;
  const primaryKey = normalizeClientKey(tokenKey(token));
  if (
    token.isGcpTos === true
    || (!LEGACY_CLIENT_KEYS.includes(primaryKey) && primaryKey !== BUILTIN_UNIFIED_CLIENT_KEY)
  ) {
    return null;
  }
  if (modern) {
    return unifiedChannel(token);
  }
  if (LEGACY_CLIENT_KEYS.includes(primaryKey)) {
    return null;
  }
  const channels = token.channelTokens;
  if (!channels || typeof channels !== 'object') return null;
  for (const key of LEGACY_CLIENT_KEYS) {
    const ch = channels[key];
    if (ch && ch.isGcpTos !== true && String(ch.refreshToken || '').trim()) {
      return { key, token: snapshotToken(ch) };
    }
  }
  return null;
}

/**
 * Extract sanitized, credential-free channel names for renderer/UI badges.
 *
 * @param {Record<string, any> | null | undefined} token
 * @returns {string[]}
 */
function extractAccountChannels(token) {
  if (!token || typeof token !== 'object') return [];
  /** @type {Set<string>} */
  const keys = new Set();
  const primary = normalizeClientKey(token.oauthClientKey ?? token.oauth_client_key);
  if (primary) keys.add(primary);
  const map = token.channelTokens ?? token.channel_tokens;
  if (map && typeof map === 'object' && !Array.isArray(map)) {
    for (const [k, v] of Object.entries(map)) {
      const clean = normalizeClientKey(k);
      if (clean && v && typeof v === 'object' && String(v.refreshToken ?? v.refresh_token ?? '').trim()) {
        keys.add(clean);
      }
    }
  }
  return [...keys].sort();
}

/**
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
function compatibleChannelKeys(a, b) {
  const na = normalizeClientKey(a);
  const nb = normalizeClientKey(b);
  if (na === nb) return true;
  const unified = (/** @type {string} */ k) => k === BUILTIN_GCP_CLIENT_KEY || k === BUILTIN_UNIFIED_CLIENT_KEY;
  const legacy = (/** @type {string} */ k) => LEGACY_CLIENT_KEYS.includes(k);
  return (unified(na) && unified(nb)) || (legacy(na) && legacy(nb));
}

/**
 * Scope-aware multi-channel token refresh matching Antigravity-Manager v5.0.8 `oauth.rs::refresh_channels`.
 * Groups compatible same-grant slots before refreshing so a rotated RT never triggers duplicate exchanges.
 *
 * @param {Record<string, any>} token
 * @param {{ kind: 'primary', skewSeconds?: number } | { kind: 'quota' } | { kind: 'switch' } | { kind: 'classic', modern: boolean } | { kind: 'forced' }} scope
 * @param {(refreshToken: string, preferredClientKey: string | null) => Promise<{
 *   accessToken: string,
 *   refreshToken?: string,
 *   expiresIn: number,
 *   expiryTimestamp?: number,
 *   idToken?: string,
 *   tokenType?: string,
 *   oauthClientKey?: string
 * }>} exchangeFn
 * @param {{ nowSec?: () => number, logger?: { warn?: Function } }} [opts]
 * @returns {Promise<Record<string, any>>}
 */
async function refreshChannels(token, scope, exchangeFn, opts = {}) {
  const nowFn = opts.nowSec || (() => Math.floor(Date.now() / 1000));
  const now = nowFn();
  /** @type {Record<string, any>} */
  const result = {
    ...token,
    ...(token?.channelTokens ? { channelTokens: cloneChannelTokensMap(token.channelTokens) } : {})
  };
  const primary = snapshotToken(token);
  /** @type {Array<{ key: string, grant: ReturnType<typeof snapshotToken> }>} */
  const groups = [{ key: tokenKey(token), grant: { ...primary } }];

  /** @type {string | null} */
  let targetKey = null;
  if (scope?.kind === 'classic') {
    targetKey = classicChannel(token, Boolean(scope.modern))?.key || null;
  } else if (scope?.kind === 'switch') {
    targetKey = unifiedChannel(token)?.key || null;
  }

  if (result.channelTokens) {
    for (const [key, ch] of Object.entries(result.channelTokens)) {
      if (!String(ch?.refreshToken || '').trim()) continue;
      const existing = groups.find((g) => compatibleChannelKeys(g.key, key) && sameChannelGrant(g.grant, ch));
      if (existing) {
        if (ch.accessToken && (!existing.grant.accessToken || ch.expiryTimestamp > existing.grant.expiryTimestamp)) {
          copyChannelCredentials(existing.grant, ch);
        }
      } else if (scope?.kind === 'quota' || key === targetKey) {
        groups.push({ key, grant: { ...ch } });
      }
    }
  }

  for (let i = 0; i < groups.length; i += 1) {
    const { key, grant } = groups[i];
    const before = { ...grant };
    const skew = scope?.kind === 'primary'
      ? (Number.isFinite(Number(scope.skewSeconds)) ? Number(scope.skewSeconds) : TOKEN_REFRESH_SKEW_SECONDS)
      : (scope?.kind === 'quota' && i > 0 ? 300 : TOKEN_REFRESH_SKEW_SECONDS);

    if (scope?.kind === 'forced' || !grant.accessToken || grant.expiryTimestamp <= now + skew) {
      const preferred = i === 0
        ? (String(token?.oauthClientKey || '').trim() || null)
        : key;
      let response;
      try {
        response = await exchangeFn(grant.refreshToken, preferred);
      } catch (err) {
        if (i > 0 && scope?.kind === 'quota') {
          opts.logger?.warn?.(`[antigravity-manager] optional OAuth channel refresh failed for ${key}: ${err instanceof Error ? err.message : String(err)}`);
          continue;
        }
        throw err;
      }
      if (i === 0) {
        result.oauthClientKey = normalizeRefreshedOAuthClientKey(token, response.oauthClientKey);
      }
      const expiresIn = Math.max(60, Number(response.expiresIn) || 3599);
      const nextNow = nowFn();
      grant.accessToken = String(response.accessToken || '').trim();
      grant.expiresIn = expiresIn;
      grant.expiryTimestamp = Number.isFinite(Number(response.expiryTimestamp)) && Number(response.expiryTimestamp) > 0
        ? Number(response.expiryTimestamp)
        : nextNow + expiresIn;
      if (response.refreshToken && String(response.refreshToken).trim()) {
        grant.refreshToken = String(response.refreshToken).trim();
      }
      if (response.idToken && String(response.idToken).trim()) {
        grant.idToken = String(response.idToken).trim();
      }
      if (response.tokenType && String(response.tokenType).trim()) {
        grant.tokenType = String(response.tokenType).trim();
      }
    }

    if (i === 0) {
      setPrimaryFromChannel(result, grant);
    }
    if (result.channelTokens) {
      for (const [k, ch] of Object.entries(result.channelTokens)) {
        if (compatibleChannelKeys(key, k) && sameChannelGrant(ch, before)) {
          copyChannelCredentials(ch, grant);
        }
      }
    }
  }

  return result;
}

/**
 * Convenience wrapper invoking `refreshChannels` against `refreshAccessToken`.
 *
 * @param {Record<string, any>} currentToken
 * @param {Parameters<typeof refreshChannels>[1]} scope
 * @param {{ fetch?: typeof fetch, env?: NodeJS.ProcessEnv, signal?: AbortSignal, nowSec?: () => number, retryDelayMs?: number, logger?: { warn?: Function } }} [deps]
 */
async function refreshTokenForScope(currentToken, scope, deps = {}) {
  return await refreshChannels(
    currentToken,
    scope,
    (rt, preferredKey) => refreshAccessToken(rt, preferredKey, deps),
    { nowSec: deps.nowSec, logger: deps.logger }
  );
}

/**
 * @param {{
 *   accessToken?: string,
 *   refreshToken: string,
 *   expiryTimestamp?: number,
 *   expiresIn?: number,
 *   email?: string,
 *   projectId?: string,
 *   idToken?: string,
 *   isGcpTos?: boolean,
 *   oauthClientKey?: string,
 *   channelTokens?: Record<string, any>
 * }} currentToken
 * @param {{ fetch?: typeof fetch, env?: NodeJS.ProcessEnv, signal?: AbortSignal, nowSec?: () => number, retryDelayMs?: number }} [deps]
 */
async function ensureFreshToken(currentToken, deps = {}) {
  return await refreshTokenForScope(currentToken, RefreshScope.primary(TOKEN_REFRESH_SKEW_SECONDS), deps);
}

/**
 * @param {string} accessToken
 * @param {{ fetch?: typeof fetch, signal?: AbortSignal }} [deps]
 */
async function fetchUserInfo(accessToken, deps = {}) {
  const response = await (deps.fetch || fetch)(USERINFO_URL, {
    headers: { authorization: `Bearer ${String(accessToken || '').trim()}` },
    signal: deps.signal
  });
  const data = await parseOAuthResponse(response, 'Failed to fetch Google userinfo');
  const email = String(data.email || '').trim().toLowerCase();
  if (!email) throw new Error('Google userinfo response missing email');
  const given = String(data.given_name || '').trim();
  const family = String(data.family_name || '').trim();
  const name = String(data.name || '').trim() || [given, family].filter(Boolean).join(' ');
  return {
    email,
    name,
    picture: String(data.picture || '').trim()
  };
}

/**
 * @param {{ code: string, redirectUri: string, codeVerifier: string, clientKey?: string }} params
 * @param {{ fetch?: typeof fetch, env?: NodeJS.ProcessEnv, signal?: AbortSignal, nowSec?: () => number, retryDelayMs?: number }} [deps]
 */
async function exchangeAuthorizationCode({ code, redirectUri, codeVerifier, clientKey }, deps = {}) {
  const fetchFn = deps.fetch || fetch;
  const retryDelayMs = Number.isFinite(Number(deps.retryDelayMs)) ? Math.max(0, Number(deps.retryDelayMs)) : 500;
  const candidates = clientKey
    ? [selectAuthClient(clientKey, deps.env)]
    : getCandidateClients(null, deps.env);

  let lastError = null;
  for (let idx = 0; idx < candidates.length; idx += 1) {
    const client = candidates[idx];
    let clientErr = null;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      if (attempt > 1) {
        await waitRetryBackoff((attempt - 1) * retryDelayMs, deps.signal);
      }
      try {
        const response = await fetchFn(TOKEN_URL, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: formEncode({
            client_id: client.clientId,
            client_secret: client.clientSecret,
            code,
            code_verifier: codeVerifier,
            grant_type: 'authorization_code',
            redirect_uri: redirectUri
          }),
          signal: deps.signal
        });
        const payload = await parseOAuthResponse(response, 'Google OAuth code exchange failed');
        const accessToken = String(payload.access_token || '').trim();
        const refreshToken = String(payload.refresh_token || '').trim();
        if (!accessToken) throw new Error('Google OAuth returned no access_token');
        if (!refreshToken) throw new Error('Google OAuth did not return a refresh_token (please ensure offline consent)');
        const expiresIn = Math.max(60, Number(payload.expires_in) || 3599);
        const nowSec = deps.nowSec ? deps.nowSec() : Math.floor(Date.now() / 1000);
        const userInfo = await fetchUserInfo(accessToken, deps);
        return {
          identity: userInfo,
          token: {
            accessToken,
            refreshToken,
            expiresIn,
            expiryTimestamp: nowSec + expiresIn,
            tokenType: String(payload.token_type || '').trim() || 'Bearer',
            email: userInfo.email,
            projectId: '',
            idToken: String(payload.id_token || '').trim(),
            isGcpTos: isGcpEnterpriseClient(client.key),
            oauthClientKey: client.key
          }
        };
      } catch (err) {
        clientErr = err;
        const status = /** @type {any} */ (err)?.httpStatus;
        if (attempt < 3 && !deps.signal?.aborted && isTransientExchangeError(status)) {
          continue;
        }
        break;
      }
    }
    if (clientErr) {
      lastError = clientErr;
      const status = Number(/** @type {any} */ (clientErr)?.httpStatus || 0);
      const oauthErr = String(/** @type {any} */ (clientErr)?.oauthError || '').toLowerCase();
      const shouldFallback = !clientKey && idx < candidates.length - 1 && (
        oauthErr === 'invalid_client'
        || oauthErr === 'unauthorized_client'
        || status === 400
        || status === 401
        || status === 403
      );
      if (shouldFallback) continue;
      throw clientErr;
    }
  }
  throw lastError || new Error('Google OAuth code exchange failed');
}

/**
 * @param {string} a
 * @param {string} b
 */
function timingSafeEqualStr(a, b) {
  const ha = crypto.createHash('sha256').update(String(a || ''), 'utf8').digest();
  const hb = crypto.createHash('sha256').update(String(b || ''), 'utf8').digest();
  return crypto.timingSafeEqual(ha, hb);
}

/**
 * Parse manual OAuth input (full callback URL, schemeless localhost/127.0.0.1/[::1] URL,
 * query fragment, or raw/percent-encoded authorization code).
 * Matches Antigravity-Manager v5.0.6 `oauth_server.rs::parse_manual_oauth_input`.
 *
 * @param {string} rawInput
 * @returns {{ code: string, state: string | null }}
 */
function parseManualOAuthInput(rawInput) {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) {
    throw new Error('Authorization code cannot be empty');
  }

  /** @param {URL} urlObj */
  const extractFromUrl = (urlObj) => {
    const oauthError = String(urlObj.searchParams.get('error') || '').trim();
    if (oauthError) {
      throw new Error(`OAuth callback returned error: ${oauthError}`);
    }
    const code = String(urlObj.searchParams.get('code') || '').trim();
    if (!code) return null;
    const extractedState = String(urlObj.searchParams.get('state') || '').trim();
    return { code, state: extractedState || null };
  };

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    /** @type {URL} */
    let parsed;
    try {
      parsed = new URL(trimmed);
    } catch (err) {
      throw new Error(`Invalid callback URL: ${err instanceof Error ? err.message : String(err)}`, { cause: err });
    }
    const extracted = extractFromUrl(parsed);
    if (extracted) return extracted;
    throw new Error("Callback URL does not contain a 'code' query parameter");
  }

  if (
    trimmed.startsWith('localhost:')
    || trimmed.startsWith('127.0.0.1:')
    || trimmed.startsWith('[::1]:')
    || trimmed.includes('code=')
    || trimmed.includes('error=')
  ) {
    let candidate;
    if (trimmed.startsWith('?') || trimmed.startsWith('/')) {
      candidate = `http://localhost${trimmed}`;
    } else if (trimmed.includes('://')) {
      candidate = trimmed;
    } else if (
      trimmed.startsWith('localhost')
      || trimmed.startsWith('127.0.0.1')
      || trimmed.startsWith('[::1]')
    ) {
      candidate = `http://${trimmed}`;
    } else {
      candidate = `http://localhost/?${trimmed.replace(/^&+/, '')}`;
    }
    let parsed = null;
    try {
      parsed = new URL(candidate);
    } catch (_) {}
    if (parsed) {
      const extracted = extractFromUrl(parsed);
      if (extracted) return extracted;
    }
  }

  /** @type {string} */
  let decodedCode;
  try {
    const dummyUrl = new URL(`http://localhost/?code=${trimmed}`);
    decodedCode = String(dummyUrl.searchParams.get('code') || '').trim();
  } catch (err) {
    throw new Error('Invalid authorization code format', { cause: err });
  }
  if (!decodedCode) {
    throw new Error('Authorization code cannot be empty');
  }
  return { code: decodedCode, state: null };
}

/**
 * Start a loopback PKCE OAuth session on 127.0.0.1 that accepts completion from either
 * the browser callback OR manual callback URL / authorization code submission (v5.0.6 PR #4196).
 *
 * @param {{
 *   clientKey?: string,
 *   fetch?: typeof fetch,
 *   signal?: AbortSignal,
 *   env?: NodeJS.ProcessEnv,
 *   timeoutMs?: number,
 *   onAuthUrl?: (url: string) => void
 * }} options
 */
async function createOAuthLoginSession(options = {}) {
  const { clientKey, fetch: fetchFn, signal, env, onAuthUrl } = options;
  const timeoutMs = Number.isFinite(Number(options.timeoutMs)) ? Math.max(0, Number(options.timeoutMs)) : DEFAULT_OAUTH_TIMEOUT_MS;
  const client = selectAuthClient(clientKey, env);
  const flowId = `oauth-${crypto.randomUUID()}`;
  const state = crypto.randomBytes(32).toString('base64url');
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');

  /** @type {http.Server | null} */
  let server = null;
  let redirectUri = '';
  let authUrl = '';
  /** @type {ReturnType<typeof setTimeout> | null} */
  let timer = null;
  let settled = false;
  /** @type {'callback' | 'manual' | null} */
  let claimedBy = null;
  /** @type {Promise<{ identity: { email: string, name: string, picture: string }, token: Record<string, any> }> | null} */
  let exchangePromise = null;

  /** @type {(value: { identity: { email: string, name: string, picture: string }, token: Record<string, any> }) => void} */
  let resolveResult = () => {};
  /** @type {(err: any) => void} */
  let rejectResult = () => {};
  /** @type {Promise<{ identity: { email: string, name: string, picture: string }, token: Record<string, any> }>} */
  const resultPromise = new Promise((resolve, reject) => {
    resolveResult = resolve;
    rejectResult = reject;
  });
  // Prevent unhandledRejection when caller abandons session via cancel before awaiting waitForResult.
  resultPromise.catch(() => {});

  const cleanupListener = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    signal?.removeEventListener('abort', onAbort);
    const active = server;
    server = null;
    try { active?.closeAllConnections?.(); } catch (_) {}
    try { active?.close(); } catch (_) {}
  };

  /** @param {any} err */
  const failBeforeClaim = (err) => {
    if (settled || claimedBy) return;
    settled = true;
    cleanupListener();
    rejectResult(err);
  };

  /**
   * Atomically claim the code exchange slot so loopback callback and manual code submission
   * can never double-exchange the same authorization code.
   * @param {'callback' | 'manual'} source
   * @param {string} authCode
   */
  const claimAndExchange = (source, authCode) => {
    if (exchangePromise) {
      return exchangePromise;
    }
    claimedBy = source;
    cleanupListener();
    exchangePromise = exchangeAuthorizationCode(
      { code: authCode, redirectUri, codeVerifier, clientKey: client.key },
      { fetch: fetchFn, env, signal }
    ).then((res) => {
      settled = true;
      resolveResult(res);
      return res;
    }, (err) => {
      settled = true;
      rejectResult(err);
      throw err;
    });
    exchangePromise.catch(() => {});
    return exchangePromise;
  };

  const onAbort = () => {
    const err = new Error('OAuth login cancelled');
    err.name = 'AbortError';
    failBeforeClaim(err);
  };

  if (signal?.aborted) {
    const err = new Error('OAuth login cancelled');
    err.name = 'AbortError';
    throw err;
  }

  await new Promise((resolveReady, rejectReady) => {
    const activeServer = http.createServer((req, res) => {
      const baseHeaders = {
        'cache-control': 'no-store',
        connection: 'close'
      };
      if (req.method !== 'GET') {
        res.writeHead(405, { ...baseHeaders, 'content-type': 'text/plain; charset=utf-8' });
        res.end('Method not allowed');
        return;
      }
      /** @type {URL} */
      let reqUrl;
      try {
        reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      } catch (_) {
        res.writeHead(400, { ...baseHeaders, 'content-type': 'text/plain; charset=utf-8' });
        res.end('Invalid request URL');
        return;
      }
      if (reqUrl.pathname === '/favicon.ico') {
        res.writeHead(204, baseHeaders);
        res.end();
        return;
      }
      if (reqUrl.pathname !== '/callback' && reqUrl.pathname !== '/oauth-callback') {
        res.writeHead(404, { ...baseHeaders, 'content-type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }
      const incomingState = reqUrl.searchParams.get('state') || '';
      const oauthError = reqUrl.searchParams.get('error');
      const authCode = reqUrl.searchParams.get('code') || '';
      if (!incomingState && !oauthError && !authCode) {
        // Preconnect / blank probe: keep listener alive for the real OAuth callback
        res.writeHead(204, baseHeaders);
        res.end();
        return;
      }
      if (!incomingState || !timingSafeEqualStr(incomingState, state)) {
        res.writeHead(400, { ...baseHeaders, 'content-type': 'text/html; charset=utf-8' });
        res.end('<html><body><h3>Invalid OAuth state</h3></body></html>');
        return;
      }
      if (oauthError) {
        res.writeHead(400, { ...baseHeaders, 'content-type': 'text/html; charset=utf-8' });
        res.end('<html><body><h3>Authorization failed. You may close this tab.</h3></body></html>');
        failBeforeClaim(new Error(`Google OAuth denied: ${oauthError}`));
        return;
      }
      if (!authCode) {
        res.writeHead(400, { ...baseHeaders, 'content-type': 'text/html; charset=utf-8' });
        res.end('<html><body><h3>Missing authorization code</h3></body></html>');
        return;
      }
      res.writeHead(200, { ...baseHeaders, 'content-type': 'text/html; charset=utf-8' });
      res.end('<html><body><h3>Login complete. You may close this window and return to Token Monitor.</h3></body></html>');
      void claimAndExchange('callback', authCode);
    });
    server = activeServer;

    let readySettled = false;
    activeServer.on('error', (err) => {
      if (!readySettled) {
        readySettled = true;
        cleanupListener();
        rejectReady(err);
      } else {
        failBeforeClaim(err);
      }
    });
    activeServer.listen(0, '127.0.0.1', () => {
      if (readySettled) return;
      readySettled = true;
      const addr = activeServer.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      redirectUri = `http://127.0.0.1:${port}/callback`;
      const useFlexibleApi = usesFlexibleApiScope(client, env);
      const urlObj = new URL(AUTH_URL);
      urlObj.searchParams.set('client_id', client.clientId);
      urlObj.searchParams.set('redirect_uri', redirectUri);
      urlObj.searchParams.set('response_type', 'code');
      urlObj.searchParams.set('scope', useFlexibleApi ? FLEXIBLE_API_SCOPE : ['openid', ...SCOPES].join(' '));
      urlObj.searchParams.set('access_type', 'offline');
      urlObj.searchParams.set('prompt', 'select_account consent');
      urlObj.searchParams.set('state', state);
      urlObj.searchParams.set('code_challenge', codeChallenge);
      urlObj.searchParams.set('code_challenge_method', 'S256');
      if (!useFlexibleApi) {
        urlObj.searchParams.set('include_granted_scopes', 'true');
      }
      authUrl = urlObj.toString();

      signal?.addEventListener('abort', onAbort, { once: true });
      if (timeoutMs > 0) {
        timer = setTimeout(() => {
          const err = new Error('OAuth login timed out');
          err.name = 'TimeoutError';
          failBeforeClaim(err);
        }, timeoutMs);
        timer.unref?.();
      }
      onAuthUrl?.(authUrl);
      resolveReady(undefined);
    });
  });

  return {
    flowId,
    authUrl,
    redirectUri,
    state,
    clientKey: client.key,
    waitForResult: () => resultPromise,
    /**
     * @param {string} rawInput
     * @returns {Promise<{ identity: { email: string, name: string, picture: string }, token: Record<string, any>, alreadyCompleted?: boolean }>}
     */
    submitManualCode: async (rawInput) => {
      const { code, state: extractedState } = parseManualOAuthInput(rawInput);
      if (extractedState && !timingSafeEqualStr(extractedState, state)) {
        throw new Error('OAuth state mismatch (CSRF protection)');
      }
      if (claimedBy === 'callback' && exchangePromise) {
        const res = await exchangePromise;
        return { ...res, alreadyCompleted: true };
      }
      if (settled && !exchangePromise) {
        throw new Error('No active OAuth flow found. Please start OAuth login first.');
      }
      return await claimAndExchange('manual', code);
    },
    cancel: () => {
      onAbort();
    }
  };
}

/**
 * Run loopback browser OAuth flow on 127.0.0.1 ephemeral port with PKCE + 32-byte state.
 * @param {{
 *   clientKey?: string,
 *   fetch?: typeof fetch,
 *   openExternal: (url: string) => unknown,
 *   signal?: AbortSignal,
 *   env?: NodeJS.ProcessEnv,
 *   timeoutMs?: number,
 *   onAuthUrl?: (url: string) => void
 * }} options
 */
async function runOAuthLogin(options) {
  const session = await createOAuthLoginSession(options);
  try {
    await Promise.resolve(options.openExternal(session.authUrl));
  } catch (err) {
    session.cancel();
    throw err;
  }
  return await session.waitForResult();
}

module.exports = {
  BUILTIN_ENTERPRISE_CLIENT_KEY,
  BUILTIN_GCP_CLIENT_ID,
  BUILTIN_GCP_CLIENT_KEY,
  BUILTIN_PERSONAL_CLIENT_KEY,
  BUILTIN_UNIFIED_CLIENT_KEY,
  DEFAULT_OAUTH_TIMEOUT_MS,
  FLEXIBLE_API_SCOPE,
  LEGACY_CLIENT_KEYS,
  RefreshScope,
  SCOPES,
  TOKEN_REFRESH_SKEW_SECONDS,
  UNIFIED_CHANNEL_KEYS,
  buildOAuthClients,
  classicChannel,
  cloneChannelTokensMap,
  compatibleChannelKeys,
  copyChannelCredentials,
  createOAuthLoginSession,
  ensureFreshToken,
  exchangeAuthorizationCode,
  extractAccountChannels,
  fetchUserInfo,
  getCandidateClients,
  hasIndependentChannel,
  isGcpEnterpriseClient,
  isTransientExchangeError,
  isUnifiedOAuthClient,
  matchesRefreshToken,
  mergeAuthorization,
  normalizeClientKey,
  normalizeRefreshedOAuthClientKey,
  parseManualOAuthInput,
  refreshAccessToken,
  refreshChannels,
  refreshTokenForScope,
  runOAuthLogin,
  sameChannelGrant,
  selectAuthClient,
  setPrimaryFromChannel,
  snapshotToken,
  timingSafeEqualStr,
  tokenKey,
  unifiedChannel,
  usesFlexibleApiScope
};
