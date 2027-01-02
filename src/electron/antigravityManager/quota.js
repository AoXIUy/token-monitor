// @ts-check
'use strict';

const crypto = require('node:crypto');
const oauth = require('./oauth');
const { normalizeSubscriptionTier } = require('../../shared/antigravityManagerProtocol');

const KNOWN_STABLE_VERSION = '4.3.0';
const OFFICIAL_HUB_VERSION = '2.42.0';
const OFFICIAL_HUB_CL = '1047352452';

const CLOUD_CODE_LOAD_PROJECT_ENDPOINTS = Object.freeze([
  'https://daily-cloudcode-pa.googleapis.com/v1internal:loadCodeAssist',
  'https://daily-cloudcode-pa.sandbox.googleapis.com/v1internal:loadCodeAssist',
  'https://cloudcode-pa.googleapis.com/v1internal:loadCodeAssist'
]);

// Prod returns inconsistent Gemini quota for the same account; keep Daily -> Sandbox only.
const QUOTA_API_ENDPOINTS = Object.freeze([
  'https://daily-cloudcode-pa.googleapis.com/v1internal:fetchAvailableModels',
  'https://daily-cloudcode-pa.sandbox.googleapis.com/v1internal:fetchAvailableModels'
]);

const QUOTA_SUMMARY_ENDPOINTS = Object.freeze([
  'https://daily-cloudcode-pa.googleapis.com/v1internal:retrieveUserQuotaSummary',
  'https://daily-cloudcode-pa.sandbox.googleapis.com/v1internal:retrieveUserQuotaSummary'
]);

const AICODE_FETCH_LICENSES_URL = 'https://aicode.googleapis.com/v1alpha:fetchLicenses';
const AICODE_FETCH_QUOTA_STATUS_URL = 'https://aicode.googleapis.com/v1alpha:fetchQuotaStatus';
const AICODE_ACCOUNT_TRACK_HEADER = 'X-Aicode-Account-Track';
const AICODE_CONSUMER_TRACK = 'consumer';

const BAN_PROBE_ENDPOINTS = Object.freeze([
  'https://daily-cloudcode-pa.googleapis.com/v1internal:generateContent',
  'https://cloudcode-pa.googleapis.com/v1internal:generateContent'
]);

// Fallback ban-probe model when no live background model can be resolved from fetchAvailableModels.
const BAN_PROBE_MODEL = 'gemini-3.8-flash-low';
const BAN_PROBE_NORMAL_COOLDOWN_SECONDS = 21_600;
const BAN_PROBE_BANNED_COOLDOWN_SECONDS = 3_600;

const LOCATION_UNSUPPORTED_PHRASES = Object.freeze([
  'user location is not supported',
  'location not supported',
  'location is not supported',
  'location not allowed',
  'unsupported_location'
]);

const VALIDATION_CHALLENGE_PHRASES = Object.freeze([
  'validation_required',
  'validation_url',
  'verify your account',
  'further action is required'
]);

const ACCOUNT_INELIGIBLE_PHRASES = Object.freeze([
  'not eligible for antigravity',
  'not eligible for gemini code assist'
]);

const BAN_SEMANTIC_REASON_MARKERS = Object.freeze([
  'violation',
  'suspend',
  'account_disabled',
  'user_disabled',
  'ban'
]);

const BAN_REASON_CODES = Object.freeze([
  'tos_violation',
  'terms_of_service_violation',
  'policy_violation',
  'abuse_detected',
  'account_suspended',
  'account_banned',
  'user_disabled',
  'account_disabled'
]);

const BAN_PHRASES = Object.freeze([
  'violation of terms of service',
  'violation of the terms of service',
  'service has been disabled in this account',
  'account has been suspended',
  'account is suspended',
  'account has been disabled'
]);

const GENERIC_GEMINI_ROLE_TOKENS = new Set([
  'pro', 'flash', 'lite', 'ultra', 'high', 'medium', 'low', 'xhigh',
  'image', 'exp', 'preview', 'disabled', 'thinking', 'tiered', 'models',
  'model', 'wtu', 'weekly', '5h', '7d', 'hour', 'quota', 'pool', 'default', 'standard'
]);

/**
 * @param {NodeJS.Platform} [platform]
 * @param {string} [arch]
 */
function defaultEgressUserAgent(platform = process.platform, arch = process.arch) {
  const osPart = platform === 'win32' ? 'windows' : platform;
  const archPart = arch === 'x64' ? 'amd64' : arch;
  return `antigravity/hub/${OFFICIAL_HUB_VERSION} (aidev_client; os_type=${osPart}; arch=${archPart}; cl=${OFFICIAL_HUB_CL})`;
}

/**
 * Isolated 60s endpoint health tracker matching Antigravity-Manager quota.rs.
 */
class EndpointHealthTracker {
  /**
   * @param {number} [cooldownMs]
   * @param {() => number} [nowMs]
   */
  constructor(cooldownMs = 60_000, nowMs = Date.now) {
    this.cooldownMs = cooldownMs;
    this.nowMs = nowMs;
    /** @type {Map<string, number>} */
    this.failedAt = new Map();
  }

  /**
   * @param {string} url
   */
  markFailure(url) {
    this.failedAt.set(url, this.nowMs());
  }

  /**
   * @param {string} url
   */
  markSuccess(url) {
    this.failedAt.delete(url);
  }

  /**
   * @param {readonly string[]} endpoints
   * @returns {string[]}
   */
  getOrderedEndpoints(endpoints) {
    const now = this.nowMs();
    /** @type {string[]} */
    const healthy = [];
    /** @type {string[]} */
    const cooling = [];
    for (const url of endpoints) {
      const failedTime = this.failedAt.get(url);
      if (failedTime !== undefined && now - failedTime < this.cooldownMs) {
        cooling.push(url);
      } else {
        if (failedTime !== undefined) this.failedAt.delete(url);
        healthy.push(url);
      }
    }
    return [...healthy, ...cooling];
  }
}

/**
 * @param {number} status
 * @param {string} url
 */
function shouldTryNextEndpointForUrl(status, url) {
  if (status === 403 || status === 401) return false;
  if (status === 404 || status === 408 || status === 429 || status >= 500) return true;
  if (url.includes('sandbox') && status >= 400) return true;
  return false;
}

/**
 * Detect upstream location/region restriction 403s (proxy exit IP issue, not an account ban).
 * @param {string} bodyText
 * @returns {boolean}
 */
function isLocationUnsupportedError(bodyText) {
  const lower = String(bodyText || '').toLowerCase();
  return LOCATION_UNSUPPORTED_PHRASES.some((phrase) => lower.includes(phrase));
}

/**
 * Detect upstream account verification / validation challenges.
 * @param {string} bodyText
 * @returns {boolean}
 */
function isValidationChallengeBody(bodyText) {
  const lower = String(bodyText || '').toLowerCase();
  return VALIDATION_CHALLENGE_PHRASES.some((phrase) => lower.includes(phrase));
}

/**
 * Detect account-level product ineligibility responses.
 * @param {string} bodyText
 * @returns {boolean}
 */
function isAccountIneligibleBody(bodyText) {
  const lower = String(bodyText || '').toLowerCase();
  return ACCOUNT_INELIGIBLE_PHRASES.some((phrase) => lower.includes(phrase));
}

/**
 * Extract full appeal/validation URL from raw or JSON-escaped text (handles `https:\/\/...` and `\u0026`).
 * @param {string} text
 * @returns {string}
 */
function extractUrlFromText(text) {
  const raw = String(text || '');
  if (!raw) return '';
  const appealIdx = raw.indexOf('appeal_url');
  const valIdx = raw.indexOf('validation_url');
  const source = appealIdx >= 0
    ? raw.slice(appealIdx)
    : (valIdx >= 0 ? raw.slice(valIdx) : raw);
  const matches = source.match(/https?:\\?\/\\?\/[^\s"'<>]+/gi) || [];
  for (const candidate of matches) {
    const decoded = candidate
      .replace(/\\\//g, '/')
      .replace(/\\u0026/gi, '&')
      .replace(/\\u003d/gi, '=')
      .replace(/&amp;/gi, '&')
      .replace(/[,"\\}\]).]+$/, '');
    if (decoded.startsWith('http://') || decoded.startsWith('https://')) {
      return decoded;
    }
  }
  return '';
}

/**
 * Extract structured ban metadata from a parsed upstream JSON error payload.
 * @param {any} parsed
 * @param {{ message: string, code: string, appealUrl: string }} out
 */
function extractBanInfoFromJson(parsed, out) {
  if (!parsed || typeof parsed !== 'object') return;
  const errObj = parsed.error && typeof parsed.error === 'object' ? parsed.error : parsed;
  if (!out.message && typeof errObj.message === 'string' && errObj.message.trim()) {
    out.message = errObj.message.trim();
  }
  if (Array.isArray(errObj.details)) {
    for (const detail of errObj.details) {
      if (!detail || typeof detail !== 'object') continue;
      if (typeof detail.reason === 'string' && detail.reason.trim()) {
        const lowerReason = detail.reason.toLowerCase();
        if (BAN_SEMANTIC_REASON_MARKERS.some((marker) => lowerReason.includes(marker))) {
          out.code = detail.reason.trim().toUpperCase();
        }
      }
      if (!out.appealUrl && typeof detail.metadata?.appeal_url === 'string' && detail.metadata.appeal_url.trim()) {
        out.appealUrl = detail.metadata.appeal_url.trim();
      }
      if (!out.appealUrl && Array.isArray(detail.links)) {
        for (const link of detail.links) {
          const desc = String(link?.description || '').toLowerCase();
          if (desc.includes('appeal') && typeof link?.url === 'string' && link.url.trim()) {
            out.appealUrl = link.url.trim();
            break;
          }
        }
      }
    }
  }
  if (!out.appealUrl && typeof errObj.appeal_url === 'string' && errObj.appeal_url.trim()) {
    out.appealUrl = errObj.appeal_url.trim();
  }
}

/**
 * Identify high-confidence account-level TOS ban evidence from a 403 body or persisted reason text.
 * Matches Antigravity-Manager v5.0.6 `AccountBanInfo::classify_text`.
 * @param {string} bodyText
 * @returns {{ code: string, message: string, appealUrl: string } | null}
 */
function classifyBanText(bodyText) {
  const text = String(bodyText || '');
  const lower = text.toLowerCase();
  const reasonCode = BAN_REASON_CODES.find((code) => lower.includes(code)) || '';
  const hasPhrase = BAN_PHRASES.some((phrase) => lower.includes(phrase));
  if (!reasonCode && !hasPhrase) return null;

  const out = {
    code: reasonCode ? reasonCode.toUpperCase() : 'ACCOUNT_BANNED',
    message: '',
    appealUrl: ''
  };
  try {
    const parsed = JSON.parse(text);
    extractBanInfoFromJson(parsed, out);
    if (typeof parsed?.error === 'string') {
      try {
        extractBanInfoFromJson(JSON.parse(parsed.error), out);
      } catch (_) {}
    }
  } catch (_) {}

  if (!out.appealUrl) {
    out.appealUrl = extractUrlFromText(text);
  }
  if (out.appealUrl) {
    out.appealUrl = out.appealUrl
      .replace(/\\u0026/gi, '&')
      .replace(/\\\//g, '/')
      .trim()
      .replace(/[,"\\}\]]+$/, '');
  }
  const fallbackMsg = text.trim().replace(/^Forbidden \(403\):\s*/i, '');
  out.message = out.message || fallbackMsg.slice(0, 800) || 'Upstream account ban detected';
  return out;
}

/**
 * Classify a persisted account lock / forbidden reason string matching `models/account.rs::classify_lock_reason`.
 * @param {string | null | undefined} reason
 * @returns {'banned' | 'hardForbidden' | 'validation' | 'quotaProtection' | 'manual'}
 */
function classifyLockReason(reason) {
  const lower = String(reason || '').trim().toLowerCase();
  if (lower.startsWith('banned:')) return 'banned';
  if (isValidationChallengeBody(lower)) return 'validation';
  if (lower.startsWith('forbidden (403)') || lower.includes('403 forbidden')) return 'hardForbidden';
  if (lower === 'quota_protection') return 'quotaProtection';
  return 'manual';
}

/**
 * Extract a model token from a 403 message while ignoring email addresses (e.g. `gemini-code-assist-user-feedback@google.com`).
 * @param {string} lower
 * @returns {string | null}
 */
function extractModelScopeToken(lower) {
  const re = /(^|[^a-z0-9._@-])(claude[a-z0-9._-]*|gemini-[a-z0-9._-]+)(?=$|[^a-z0-9._@-])/g;
  let match;
  while ((match = re.exec(lower)) !== null) {
    const token = match[2];
    const endIdx = match.index + match[0].length;
    const prevChar = match.index > 0 ? lower[match.index - 1] : '';
    const nextChar = endIdx < lower.length ? lower[endIdx] : '';
    if (prevChar === '@' || nextChar === '@') continue;
    if (token) return token;
  }
  return null;
}

/**
 * Classify 403 body into location restriction, account ban, validation, model-scoped, ineligible, or generic forbidden.
 * Enforces Antigravity-Manager v5.0.6 priority: location guard -> banned > validation -> model-scoped -> ineligible.
 * Never classifies 429/5xx/network errors as banned.
 * @param {number} status
 * @param {string} bodyText
 */
function classify403Response(status, bodyText) {
  if (status !== 403) return { kind: 'other' };
  const text = String(bodyText || '');
  const lower = text.toLowerCase();

  if (isLocationUnsupportedError(lower)) {
    return {
      kind: 'locationUnsupported',
      message: 'Region or proxy exit IP is not supported by Antigravity. Check your proxy region and refresh.'
    };
  }

  const banInfo = classifyBanText(text);
  if (banInfo) {
    return {
      kind: 'banned',
      banInfo
    };
  }

  if (isValidationChallengeBody(lower)) {
    return {
      kind: 'validationRequired',
      message: 'Google requires account verification. Open Antigravity and complete verification, then refresh.'
    };
  }

  // Model-scoped 403 (e.g. model unavailable/forbidden for tier), ignoring email addresses.
  const modelScope = extractModelScopeToken(lower);
  if (modelScope) {
    return {
      kind: 'modelForbidden',
      modelScope
    };
  }

  if (isAccountIneligibleBody(lower)) {
    return {
      kind: 'ineligible',
      message: text.slice(0, 512) || 'Account is not eligible for Antigravity'
    };
  }

  return { kind: 'forbidden', message: text.slice(0, 512) };
}

/**
 * @param {string} modelName
 * @returns {string}
 */
function stripTierSuffix(modelName) {
  return modelName.replace(/-(high|medium|low|xhigh|minimal)$/i, '');
}

/**
 * Extract Gemini 4+ codename (e.g., "argon", "hydrogen", "carbon", "helium").
 * Skips pure numeric segments and generic role tokens.
 * @param {string} modelName
 * @returns {string | null}
 */
function extractGemini4Codename(modelName) {
  const lower = String(modelName || '').trim().toLowerCase();
  const stripped = stripTierSuffix(lower);
  if (stripped.startsWith('gemini-')) {
    const afterGemini = stripped.slice('gemini-'.length);
    const dashIdx = afterGemini.indexOf('-');
    if (dashIdx > 0) {
      const verPart = afterGemini.slice(0, dashIdx);
      const rest = afterGemini.slice(dashIdx + 1);
      const major = Number.parseInt(verPart.split('.')[0], 10);
      if (Number.isFinite(major) && major >= 4) {
        const code = (rest.split('-')[0] || '').trim();
        if (code && /[a-z]/.test(code) && !GENERIC_GEMINI_ROLE_TOKENS.has(code)) {
          return code;
        }
      }
    }
  }
  if (stripped.startsWith('gemini-pro-orchestrator-')) {
    const rest = stripped.slice('gemini-pro-orchestrator-'.length);
    const code = (rest.split('-')[0] || '').trim();
    if (code === 'g1') return 'argon';
    if (code && /[a-z]/.test(code) && !GENERIC_GEMINI_ROLE_TOKENS.has(code)) {
      return code;
    }
  }
  if (lower.includes('argon')) {
    return 'argon';
  }
  return null;
}

/**
 * @param {string} displayNameLower
 * @param {string} bucketIdLower
 * @param {string[]} knownCodenames
 * @returns {string | null}
 */
function extractGroupG4Codename(displayNameLower, bucketIdLower, knownCodenames = []) {
  if (displayNameLower.includes('argon') || bucketIdLower.includes('argon')) return 'argon';
  for (const text of [displayNameLower, bucketIdLower]) {
    const normalized = text.replace(/[_ ]+/g, '-');
    const parts = normalized.split('-').filter(Boolean);
    for (let i = 0; i + 2 < parts.length; i += 1) {
      if (parts[i] === 'gemini') {
        const major = Number.parseInt(parts[i + 1].split('.')[0], 10);
        if (Number.isFinite(major) && major >= 4 && /[a-z]/.test(parts[i + 2]) && !GENERIC_GEMINI_ROLE_TOKENS.has(parts[i + 2])) {
          return parts[i + 2];
        }
        if (parts[i + 2] === 'wtu' && /[a-z]/.test(parts[i + 1]) && !GENERIC_GEMINI_ROLE_TOKENS.has(parts[i + 1])) {
          return parts[i + 1];
        }
      }
    }
    for (const code of knownCodenames) {
      if (code && parts.includes(code)) return code;
    }
  }
  return null;
}

/**
 * @param {any} group
 * @param {string} code
 */
function groupMatchesCodename(group, code) {
  const gname = String(group?.displayName || '').toLowerCase();
  if (gname.includes(code)) return true;
  return (group?.buckets || []).some((/** @type {any} */ b) => {
    const bid = String(b?.bucketId || '').toLowerCase();
    const bname = String(b?.displayName || '').toLowerCase();
    return bid.includes(code) || bname.includes(code);
  });
}

/**
 * @param {any} group
 */
function isClaudeOr3pGroup(group) {
  const gname = String(group?.displayName || '').toLowerCase();
  return gname.includes('claude') || gname.includes('gpt') || gname.includes('3p');
}

/**
 * @param {any} group
 * @param {string[]} knownCodenames
 */
function isDedicatedG4Group(group, knownCodenames) {
  const gname = String(group?.displayName || '').toLowerCase();
  if (extractGroupG4Codename(gname, '', knownCodenames)) return true;
  return (group?.buckets || []).some((/** @type {any} */ b) => (
    Boolean(extractGroupG4Codename(String(b?.displayName || '').toLowerCase(), String(b?.bucketId || '').toLowerCase(), knownCodenames))
  ));
}

/**
 * @param {any[]} groups
 * @param {string[]} knownCodenames
 */
function findGeneralGeminiGroup(groups, knownCodenames) {
  return groups.find((g) => (
    !isDedicatedG4Group(g, knownCodenames)
    && !isClaudeOr3pGroup(g)
    && (String(g.displayName || '').toLowerCase().includes('gemini')
      || (g.buckets || []).some((/** @type {any} */ b) => String(b.bucketId || '').toLowerCase().includes('gemini')))
  )) || groups.find((g) => !isDedicatedG4Group(g, knownCodenames) && !isClaudeOr3pGroup(g)) || null;
}

/**
 * Google Antigravity retired GPT/gpt-oss third-party models; exclude them from fetched quotas and warmups.
 * @param {string} nameLower
 * @returns {boolean}
 */
function isRetiredGptModelName(nameLower) {
  return nameLower === 'gpt'
    || nameLower.startsWith('gpt-')
    || nameLower.startsWith('gpt_')
    || nameLower.startsWith('openai/');
}

/**
 * @param {any[]} groups
 * @param {string} nameLower
 * @param {boolean} isUltra
 * @param {string[]} knownCodenames
 * @param {{ officialSupported?: boolean }} [options]
 */
function matchQuotaGroupForModel(groups, nameLower, isUltra, knownCodenames, options = {}) {
  if (isRetiredGptModelName(nameLower)) {
    return { kind: 'skipUnauthorized' };
  }
  const g4Codename = extractGemini4Codename(nameLower);
  const isArgon = g4Codename === 'argon';
  const isClaude = !g4Codename && nameLower.startsWith('claude');

  if (isClaude) {
    const matched = groups.find((g) => !isDedicatedG4Group(g, knownCodenames) && isClaudeOr3pGroup(g));
    if (matched) return { kind: 'matched', group: matched };
    if (Array.isArray(groups) && groups.some((g) => Array.isArray(g?.buckets) && g.buckets.length > 0)) {
      return { kind: 'skipUnauthorized' };
    }
    return { kind: 'none' };
  }

  if (g4Codename) {
    const specific = groups.find((g) => groupMatchesCodename(g, g4Codename));
    if (specific) return { kind: 'matched', group: specific };
    const general = findGeneralGeminiGroup(groups, knownCodenames);
    if (isArgon && !isUltra) {
      const generalDesc = String(general?.description || '').toLowerCase();
      const allowedInGeneral = Boolean(options?.officialSupported) || generalDesc.includes('argon');
      if (!allowedInGeneral) return { kind: 'skipUnauthorized' };
    }
    if (!general) return isArgon ? { kind: 'skipUnauthorized' } : { kind: 'none' };
    return { kind: 'matched', group: general };
  }

  const general = findGeneralGeminiGroup(groups, knownCodenames);
  return general ? { kind: 'matched', group: general } : { kind: 'none' };
}

/**
 * @param {string} name
 */
function isModelCompliantWithBaseline(name) {
  const m = String(name || '').trim().toLowerCase();
  if (!m) return false;
  if (
    isRetiredGptModelName(m)
    || m.includes('-disabled')
    || m.endsWith('_disabled')
    || m.startsWith('chat_')
    || m.startsWith('tab_')
    || m.includes('internal')
    || m.includes('-exp')
    || m.endsWith('-agent')
    || m === 'gemini-3-flash'
    || m === 'gemini-flash-worker-agy'
  ) {
    return false;
  }
  if (m.startsWith('gemini-')) {
    const verMatch = m.slice('gemini-'.length).match(/^(\d+)(?:\.(\d+))?/);
    if (verMatch) {
      const major = Number.parseInt(verMatch[1], 10);
      if (major < 3) return false;
    }
  }
  return true;
}

/**
 * Check whether a model ID is retired / excluded from live background probing.
 * @param {string} name
 * @returns {boolean}
 */
function isRetiredModelId(name) {
  const m = String(name || '').trim().toLowerCase();
  if (!m) return true;
  return !isModelCompliantWithBaseline(m);
}

/**
 * Parse `(major, minor)` version tuple from a `gemini-<major>[.<minor>]...` string.
 * @param {string} modelIdLower
 * @returns {[number, number] | null}
 */
function parseGeminiVersionTuple(modelIdLower) {
  if (!modelIdLower.startsWith('gemini-')) return null;
  const match = modelIdLower.slice('gemini-'.length).match(/^(\d+)(?:\.(\d+))?/);
  if (!match) return null;
  return [Number.parseInt(match[1], 10), match[2] ? Number.parseInt(match[2], 10) : 0];
}

/**
 * Resolve a deprecated model redirect chain with cycle protection.
 * @param {string} rawId
 * @param {Record<string, string>} deprecatedRedirects
 * @returns {string}
 */
function resolveDeprecatedRedirect(rawId, deprecatedRedirects) {
  let current = String(rawId || '').trim();
  const seen = new Set();
  while (current && !seen.has(current.toLowerCase())) {
    seen.add(current.toLowerCase());
    const next = deprecatedRedirects[current] || deprecatedRedirects[current.toLowerCase()];
    if (!next || typeof next !== 'string' || !next.trim()) break;
    current = next.trim();
  }
  return current;
}

/**
 * Detect whether an official model entry is marked as leaving soon / deprecated.
 * @param {string} modelId
 * @param {Record<string, any>} models
 * @returns {boolean}
 */
function isModelLeavingSoon(modelId, models) {
  const info = models?.[modelId] || models?.[modelId.toLowerCase()];
  if (!info || typeof info !== 'object') return false;
  if (info.leavingSoon === true || info.isLeavingSoon === true || info.deprecated === true) return true;
  const tag = String(info.tagTitle || info.tag || info.status || info.displayName || '').toLowerCase();
  return tag.includes('leaving soon') || tag.includes('deprecated');
}

/**
 * Check whether a model is valid as a lightweight background ban-probe candidate.
 * @param {string} modelId
 * @param {Record<string, any>} models
 * @returns {boolean}
 */
function isValidBackgroundProbeCandidate(modelId, models) {
  const id = String(modelId || '').trim();
  if (!id || isRetiredModelId(id)) return false;
  const lower = id.toLowerCase();
  if (lower.includes('image') || lower.includes('imagen') || lower.includes('orchestrator') || lower.includes('sonar')) {
    return false;
  }
  const info = models?.[id] || models?.[lower];
  if (info && typeof info === 'object') {
    if (info.disabled === true || info.isDisabled === true || info.isInternal === true) return false;
  }
  return true;
}

/**
 * Derive ordered lightweight background probe model candidates from live `fetchAvailableModels` metadata
 * (`tieredModelIds`, `deprecatedModelIds`, and model catalog), matching Antigravity-Manager v5.0.6 PR #4218.
 *
 * @param {{
 *   accountTieredModels?: Iterable<{ flashLite?: string[], flash?: string[] }>,
 *   tieredModelIds?: Record<string, any> | null,
 *   deprecatedRedirects?: Record<string, string> | null,
 *   models?: Record<string, any> | null
 * }} state
 * @returns {string[]}
 */
function deriveBackgroundModelCandidates(state = {}) {
  const deprecated = state.deprecatedRedirects && typeof state.deprecatedRedirects === 'object'
    ? state.deprecatedRedirects
    : {};
  const catalog = state.models && typeof state.models === 'object' ? state.models : {};

  /** @type {Array<{ flashLite: string[], flash: string[] }>} */
  const tieredConfigs = [];
  if (state.accountTieredModels) {
    for (const cfg of state.accountTieredModels) {
      if (cfg && typeof cfg === 'object') {
        tieredConfigs.push({
          flashLite: Array.isArray(cfg.flashLite) ? cfg.flashLite : [],
          flash: Array.isArray(cfg.flash) ? cfg.flash : []
        });
      }
    }
  } else if (state.tieredModelIds && typeof state.tieredModelIds === 'object') {
    tieredConfigs.push(extractTieredListsFromPayload(state.tieredModelIds));
  }

  if (tieredConfigs.length > 0) {
    /**
     * @param {(cfg: { flashLite: string[], flash: string[] }) => string[]} selector
     */
    const collectTier = (selector) => {
      /** @type {Map<string, { minRank: number, support: number }>} */
      const active = new Map();
      /** @type {Map<string, { minRank: number, support: number }>} */
      const leaving = new Map();
      for (const cfg of tieredConfigs) {
        const seenInAccount = new Set();
        const ids = selector(cfg);
        for (let rank = 0; rank < ids.length; rank += 1) {
          const resolved = resolveDeprecatedRedirect(ids[rank], deprecated);
          if (!isValidBackgroundProbeCandidate(resolved, catalog)) continue;
          const bucket = isModelLeavingSoon(resolved, catalog) ? leaving : active;
          const firstForAccount = !seenInAccount.has(resolved);
          seenInAccount.add(resolved);
          const prev = bucket.get(resolved) || { minRank: rank, support: 0 };
          if (rank < prev.minRank) prev.minRank = rank;
          if (firstForAccount) prev.support += 1;
          bucket.set(resolved, prev);
        }
      }
      /** @param {Map<string, { minRank: number, support: number }>} map */
      const sortBucket = (map) => [...map.entries()]
        .sort((a, b) => (a[1].minRank - b[1].minRank) || (b[1].support - a[1].support) || a[0].localeCompare(b[0]))
        .map(([id]) => id);
      return [sortBucket(active), sortBucket(leaving)];
    };

    const [flashLiteActive, flashLiteLeaving] = collectTier((c) => c.flashLite);
    const [flashActive, flashLeaving] = collectTier((c) => c.flash);
    /** @type {string[]} */
    const out = [];
    const seen = new Set();
    for (const list of [flashLiteActive, flashActive, flashLiteLeaving, flashLeaving]) {
      for (const id of list) {
        if (!seen.has(id)) {
          seen.add(id);
          out.push(id);
        }
      }
    }
    if (out.length > 0) return out;
  }

  // Cold-start fallback: derive from catalog recommended/active Gemini flash-lite -> lightweight Gemini models
  /** @type {Array<{ ver: [number, number], id: string }>} */
  const flashLites = [];
  /** @type {Array<{ ver: [number, number], prio: number, id: string }>} */
  const lightExecs = [];
  for (const [id, info] of Object.entries(catalog)) {
    if (info && typeof info === 'object' && info.recommended === false) continue;
    if (!isValidBackgroundProbeCandidate(id, catalog) || isModelLeavingSoon(id, catalog)) continue;
    const lower = id.toLowerCase();
    const ver = parseGeminiVersionTuple(lower);
    if (!ver) continue;
    if (lower.endsWith('-flash-lite')) {
      flashLites.push({ ver, id });
    } else if (
      !lower.includes('-pro')
      && (lower.endsWith('-tiered-high') || lower.endsWith('-low') || lower.includes('-flash'))
    ) {
      const prio = lower.endsWith('-tiered-high') ? 0 : (lower.endsWith('-low') ? 1 : 2);
      lightExecs.push({ ver, prio, id });
    }
  }
  flashLites.sort((a, b) => (b.ver[0] - a.ver[0]) || (b.ver[1] - a.ver[1]) || a.id.localeCompare(b.id));
  lightExecs.sort((a, b) => (b.ver[0] - a.ver[0]) || (b.ver[1] - a.ver[1]) || (a.prio - b.prio) || a.id.localeCompare(b.id));

  /** @type {string[]} */
  const out = [];
  const seen = new Set();
  for (const item of flashLites) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      out.push(item.id);
    }
  }
  for (const item of lightExecs) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      out.push(item.id);
    }
  }
  return out;
}

/**
 * Extract `flashLite` / `flash` arrays from a `fetchAvailableModels` `tieredModelIds` map.
 * @param {Record<string, any> | null | undefined} tieredModelIds
 * @returns {{ flashLite: string[], flash: string[] }}
 */
function extractTieredListsFromPayload(tieredModelIds) {
  /** @type {string[]} */
  const flashLite = [];
  /** @type {string[]} */
  const flash = [];
  if (!tieredModelIds || typeof tieredModelIds !== 'object') {
    return { flashLite, flash };
  }
  for (const [rawKey, rawIds] of Object.entries(tieredModelIds)) {
    if (!Array.isArray(rawIds)) continue;
    const keyLower = rawKey.toLowerCase().replace(/[^a-z0-9]/g, '');
    const cleanIds = rawIds.map((v) => String(v || '').trim()).filter(Boolean);
    if (keyLower.includes('flashlite') || keyLower.includes('lite')) {
      flashLite.push(...cleanIds);
    } else if (keyLower.includes('flash')) {
      flash.push(...cleanIds);
    }
  }
  return { flashLite, flash };
}

/**
 * Isolated per-service live background model catalog matching Antigravity-Manager v5.0.6
 * `OfficialModelCatalog::resolved_background_model()` for dynamic ban-probe model resolution (PR #4218).
 */
class BackgroundModelCatalog {
  constructor() {
    /** @type {Map<string, { flashLite: string[], flash: string[] }>} */
    this.accountTieredModels = new Map();
    /** @type {Record<string, string>} */
    this.deprecatedRedirects = {};
    /** @type {Record<string, any>} */
    this.liveModels = {};
    /** @type {string | null} */
    this.lastKnownGood = null;
  }

  /**
   * @param {string} accountKey
   * @param {Record<string, any> | null | undefined} modelsPayload
   */
  syncFromPayload(accountKey, modelsPayload) {
    if (!modelsPayload || typeof modelsPayload !== 'object') return;
    const rawModels = modelsPayload.models && typeof modelsPayload.models === 'object' ? modelsPayload.models : {};
    for (const [id, info] of Object.entries(rawModels)) {
      if (id && info && typeof info === 'object') {
        this.liveModels[id] = info;
      }
    }
    if (modelsPayload.deprecatedModelIds && typeof modelsPayload.deprecatedModelIds === 'object') {
      for (const [oldId, depInfo] of Object.entries(modelsPayload.deprecatedModelIds)) {
        const target = typeof depInfo === 'string' ? depInfo : depInfo?.newModelId;
        if (oldId && typeof target === 'string' && target.trim()) {
          this.deprecatedRedirects[oldId] = target.trim();
        }
      }
    }
    if (modelsPayload.tieredModelIds && typeof modelsPayload.tieredModelIds === 'object') {
      const extracted = extractTieredListsFromPayload(modelsPayload.tieredModelIds);
      if (extracted.flashLite.length > 0 || extracted.flash.length > 0) {
        this.accountTieredModels.set(String(accountKey || 'default').trim().toLowerCase(), extracted);
      }
    }
    const candidates = this.getBackgroundModelCandidates();
    if (candidates.length > 0) {
      this.lastKnownGood = candidates[0];
    }
  }

  /** @returns {string[]} */
  getBackgroundModelCandidates() {
    const derived = deriveBackgroundModelCandidates({
      accountTieredModels: this.accountTieredModels.size > 0 ? this.accountTieredModels.values() : undefined,
      deprecatedRedirects: this.deprecatedRedirects,
      models: this.liveModels
    });
    if (derived.length > 0) return derived;
    if (this.lastKnownGood && !isRetiredModelId(this.lastKnownGood)) {
      return [this.lastKnownGood];
    }
    return [];
  }

  /** @returns {string | null} */
  resolveBackgroundModel() {
    return this.getBackgroundModelCandidates()[0] || null;
  }
}

/**
 * Resolve the active ban-probe model dynamically from the live background model catalog,
 * skipping retired models and falling back to `BAN_PROBE_MODEL` (PR #4218).
 *
 * @param {BackgroundModelCatalog | { resolveBackgroundModel?: () => string | null } | null} [catalog]
 * @returns {string}
 */
function resolveBanProbeModel(catalog = null) {
  const candidate = typeof catalog?.resolveBackgroundModel === 'function'
    ? catalog.resolveBackgroundModel()
    : null;
  if (typeof candidate === 'string' && candidate.trim() && !isRetiredModelId(candidate)) {
    return candidate.trim();
  }
  return BAN_PROBE_MODEL;
}

/**
 * Determine whether a data-plane ban probe should run based on force flag and persisted cooldown.
 * Matches Antigravity-Manager v5.0.6 `account.rs`: 6h for healthy accounts, 1h for banned accounts.
 *
 * @param {Record<string, any> | null | undefined} account
 * @param {{ forceProbe?: boolean, nowSec?: number }} [options]
 * @returns {boolean}
 */
function shouldRunBanProbe(account, options = {}) {
  if (options.forceProbe === true) return true;
  const nowSec = Number.isFinite(Number(options.nowSec)) ? Number(options.nowSec) : Math.floor(Date.now() / 1000);
  const lastRaw = Number(account?.lastBanProbedAt ?? account?.last_ban_probed_at ?? 0);
  if (!Number.isFinite(lastRaw) || lastRaw <= 0) return true;
  const elapsed = Math.max(0, nowSec - lastRaw);
  const cooldown = account?.banned === true ? BAN_PROBE_BANNED_COOLDOWN_SECONDS : BAN_PROBE_NORMAL_COOLDOWN_SECONDS;
  return elapsed >= cooldown;
}

/**
 * Pure classifier for data-plane ban-probe responses matching Antigravity-Manager v5.0.6 `classify_ban_probe_response`.
 * - 2xx with `"candidates"` -> `notBanned` (authoritative recovery/healthy proof)
 * - 403 with high-confidence TOS ban evidence (excluding validation challenges & region errors) -> `banned`
 * - Everything else (429/5xx/400/HTML/empty 200/validation/location/model-403) -> `unknown`
 *
 * @param {number} status
 * @param {string} bodyText
 * @returns {{ kind: 'notBanned' } | { kind: 'banned', banInfo: { code: string, message: string, appealUrl: string } } | { kind: 'unknown' }}
 */
function classifyBanProbeResponse(status, bodyText) {
  const text = String(bodyText || '');
  if (status >= 200 && status < 300) {
    if (text.includes('"candidates"')) {
      return { kind: 'notBanned' };
    }
    return { kind: 'unknown' };
  }
  if (status !== 403) {
    return { kind: 'unknown' };
  }
  if (isValidationChallengeBody(text) || isLocationUnsupportedError(text)) {
    return { kind: 'unknown' };
  }
  const banInfo = classifyBanText(text);
  if (banInfo) {
    return { kind: 'banned', banInfo };
  }
  return { kind: 'unknown' };
}

/**
 * Build a minimal official Antigravity `v1internal:generateContent` ban-probe envelope.
 * @param {{ modelName: string, projectId?: string | null, sessionId?: string }} params
 */
function buildBanProbeEnvelope({ modelName, projectId = '', sessionId }) {
  const sid = sessionId || `ban_probe_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
  const cleanProject = String(projectId || '').trim();
  return {
    ...(cleanProject ? { project: cleanProject } : {}),
    model: String(modelName || BAN_PROBE_MODEL).trim() || BAN_PROBE_MODEL,
    request: {
      contents: [{ role: 'user', parts: [{ text: 'hi' }] }],
      systemInstruction: {
        role: 'user',
        parts: [{ text: 'You are Antigravity, a helpful assistant.' }]
      },
      generationConfig: {
        maxOutputTokens: 1,
        thinkingConfig: {
          includeThoughts: true,
          thinkingLevel: 'LOW'
        }
      },
      sessionId: sid
    }
  };
}

/**
 * Combine an optional caller AbortSignal with a bounded per-request timeout so
 * stalled network calls never hang quota refreshes indefinitely.
 * @param {AbortSignal | undefined} signal
 * @param {number} [timeoutMs]
 * @returns {AbortSignal}
 */
function withFetchTimeout(signal, timeoutMs = 15_000) {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  return signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
}

/**
 * Determine whether Cloud Code / ban-probe requests must send `X-Aicode-Account-Track: consumer`
 * (Antigravity-Manager v5.0.8 PR #4359 / Fixes #4357):
 * - Always enabled for `projectId === 'aicode-consumers'`;
 * - Also enabled for non-GCP-TOS `antigravity_unified` (884) personal accounts and Workspace `ws-*` tiers
 *   so dual-channel unified tokens are not misclassified as enterprise/GCP 403s.
 *
 * @param {{
 *   projectId?: string | null,
 *   oauthClientKey?: string | null,
 *   isGcpTos?: boolean | null,
 *   rawTier?: string | null
 * }} [params]
 * @returns {boolean}
 */
function shouldUseConsumerAccountTrack(params = {}) {
  const cleanProject = String(params?.projectId || '').trim();
  if (cleanProject === 'aicode-consumers') return true;
  if (params?.isGcpTos === true) return false;
  const normKey = oauth.normalizeClientKey(params?.oauthClientKey);
  if (normKey === oauth.BUILTIN_UNIFIED_CLIENT_KEY) return true;
  const cleanRawTier = String(params?.rawTier || '').trim().toLowerCase();
  if (cleanRawTier.startsWith('ws-')) return true;
  return false;
}

/**
 * Run data-plane account ban probe against `v1internal:generateContent` (Daily -> Prod fallback).
 * Uses `Connection: close` and dynamically resolved lightweight background probe model (v5.0.6 PR #4218).
 *
 * @param {{
 *   accessToken: string,
 *   projectId?: string | null,
 *   accountId?: string | null,
 *   accountTrack?: string | null,
 *   oauthClientKey?: string | null,
 *   isGcpTos?: boolean | null,
 *   rawTier?: string | null,
 *   modelName?: string | null,
 *   catalog?: BackgroundModelCatalog | { resolveBackgroundModel?: () => string | null } | null,
 *   fetch?: typeof fetch,
 *   signal?: AbortSignal,
 *   userAgent?: string
 * }} params
 * @returns {Promise<{ kind: 'notBanned', model: string } | { kind: 'banned', banInfo: { code: string, message: string, appealUrl: string }, model: string } | { kind: 'unknown', model: string }>}
 */
async function probeAccountBan(params) {
  const fetchFn = params.fetch || fetch;
  const ua = params.userAgent || defaultEgressUserAgent();
  const probeModel = String(params.modelName || '').trim() || resolveBanProbeModel(params.catalog || null);
  const cleanProject = String(params.projectId || '').trim();
  const accountTrack = String(params.accountTrack || '').trim()
    || (shouldUseConsumerAccountTrack({
      projectId: cleanProject,
      oauthClientKey: params.oauthClientKey,
      isGcpTos: params.isGcpTos,
      rawTier: params.rawTier
    }) ? AICODE_CONSUMER_TRACK : '');
  const payload = buildBanProbeEnvelope({
    modelName: probeModel,
    projectId: cleanProject
  });

  for (const url of BAN_PROBE_ENDPOINTS) {
    try {
      const response = await fetchFn(url, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${String(params.accessToken || '').trim()}`,
          'content-type': 'application/json',
          'user-agent': ua,
          connection: 'close',
          ...(accountTrack ? { [AICODE_ACCOUNT_TRACK_HEADER]: accountTrack } : {})
        },
        body: JSON.stringify(payload),
        signal: withFetchTimeout(params.signal)
      });
      const text = await response.text().catch(() => '');
      const outcome = classifyBanProbeResponse(response.status, text);
      if (outcome.kind === 'banned') {
        return { kind: 'banned', banInfo: outcome.banInfo, model: probeModel };
      }
      if (outcome.kind === 'notBanned') {
        return { kind: 'notBanned', model: probeModel };
      }
    } catch (error) {
      if (isAbortError(error, params.signal)) throw error;
    }
  }
  return { kind: 'unknown', model: probeModel };
}

/**
 * Proto3 JSON omits 0 remainingFraction when resetTime is present -> treat as 0%.
 * @param {any} quotaInfo
 * @returns {number | null}
 */
function modelQuotaPercentage(quotaInfo) {
  if (!quotaInfo || typeof quotaInfo !== 'object') return null;
  if (typeof quotaInfo.remainingFraction === 'number' && Number.isFinite(quotaInfo.remainingFraction)) {
    return Math.max(0, Math.min(100, Math.round(quotaInfo.remainingFraction * 100)));
  }
  if (typeof quotaInfo.resetTime === 'string' && quotaInfo.resetTime.trim()) {
    return 0;
  }
  return null;
}

/**
 * @param {any[]} buckets
 */
function pickMostRestrictiveBucket(buckets) {
  if (!Array.isArray(buckets) || buckets.length === 0) return null;
  const activeBuckets = buckets.filter((b) => (
    b && b.disabled !== true && typeof b.remainingFraction === 'number' && Number.isFinite(b.remainingFraction)
  ));
  if (activeBuckets.length === 0) return null;
  const bucket5h = activeBuckets.find((b) => {
    const w = String(b.window || '').toLowerCase();
    const bid = String(b.bucketId || '').toLowerCase();
    return w.includes('5h') || bid.includes('5h') || w.includes('hour') || bid.includes('hour');
  });
  const bucketWeekly = activeBuckets.find((b) => {
    const w = String(b.window || '').toLowerCase();
    const bid = String(b.bucketId || '').toLowerCase();
    return w.includes('week') || bid.includes('week') || w.includes('7d') || bid.includes('7d');
  });
  if (bucket5h && bucketWeekly) {
    if (bucketWeekly.remainingFraction <= 0.001) return bucketWeekly;
    if (bucket5h.remainingFraction < bucketWeekly.remainingFraction) return bucket5h;
    if (bucketWeekly.remainingFraction < bucket5h.remainingFraction) return bucketWeekly;
    return bucketWeekly.resetTime ? bucketWeekly : bucket5h;
  }
  return bucket5h || bucketWeekly || activeBuckets[0];
}

/**
 * Resolve a model's effective percentage and resetTime.
 * When `retrieveUserQuotaSummary` matched a group with an active bucket, that
 * grouped quota is authoritative (matching Antigravity's live quota summary,
 * `probe.js`, and `oauth.js`), preventing stale legacy `fetchAvailableModels`
 * `quotaInfo` buckets from overriding live 5h/weekly windows.
 * Legacy `modelQuotaInfo` is used only as a fallback when no active grouped
 * bucket is available.
 *
 * @param {any} groupMatch
 * @param {any} modelQuotaInfo
 * @returns {{ percentage: number, resetTime: string }}
 */
function resolveEffectiveModelQuota(groupMatch, modelQuotaInfo) {
  if (groupMatch?.kind === 'matched') {
    const chosen = pickMostRestrictiveBucket(groupMatch.group?.buckets);
    if (chosen && typeof chosen.remainingFraction === 'number') {
      return {
        percentage: Math.max(0, Math.min(100, Math.round(chosen.remainingFraction * 100))),
        resetTime: String(chosen.resetTime || '').trim()
      };
    }
  }
  const modelPct = modelQuotaPercentage(modelQuotaInfo);
  if (modelPct !== null) {
    return {
      percentage: modelPct,
      resetTime: String(modelQuotaInfo?.resetTime || '').trim()
    };
  }
  return { percentage: 100, resetTime: '' };
}

/**
 * @param {unknown} value
 * @returns {number | null}
 */
function parseRemainingFraction(value) {
  if (value === null || value === undefined || typeof value === 'boolean') return null;
  if (typeof value === 'string' && !value.trim()) return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : null;
}

/**
 * @param {unknown} error
 * @param {AbortSignal | undefined} signal
 */
function isAbortError(error, signal) {
  return Boolean(signal?.aborted) || (error instanceof Error && error.name === 'AbortError');
}

/**
 * @param {string} tier
 * @returns {number}
 */
function subscriptionTierRank(tier) {
  switch (String(tier || '').toUpperCase()) {
    case 'ULTRA': return 5;
    case 'PRO': return 4;
    case 'ENTERPRISE': return 3;
    case 'PLUS': return 2;
    case 'FREE': return 1;
    default: return 0;
  }
}

/**
 * Query Antigravity 2.40+ `aicode.googleapis.com/v1alpha:fetchLicenses` to recover
 * individual Google AI subscription tier (`g1-ultra-lite-tier`, `g1-ultra-tier`,
 * `g1-pro-tier`, `g1-plus-tier`) when Cloud Code `loadCodeAssist` rejects Google TOS
 * for the unified/GCP OAuth client (`GOOGLE_TOS_NOT_SUPPORTED_BY_CLIENT`) or omits `paidTier`.
 *
 * @param {string} accessToken
 * @param {{ fetch?: typeof fetch, signal?: AbortSignal, userAgent?: string }} deps
 * @returns {Promise<{ rawTier: string, subscriptionTier: 'FREE' | 'PLUS' | 'PRO' | 'ULTRA' | 'ENTERPRISE' | 'UNKNOWN' } | null>}
 */
async function fetchAICodeLicenseTier(accessToken, deps = {}) {
  const fetchFn = deps.fetch || fetch;
  const ua = deps.userAgent || defaultEgressUserAgent();
  try {
    const response = await fetchFn(AICODE_FETCH_LICENSES_URL, {
      method: 'GET',
      headers: {
        authorization: `Bearer ${accessToken}`,
        'user-agent': ua
      },
      signal: withFetchTimeout(deps.signal)
    });
    if (!response.ok) return null;
    const data = await response.json().catch(() => null);
    const licenses = Array.isArray(data?.licenses) ? data.licenses : [];
    /** @type {{ rawTier: string, subscriptionTier: 'FREE' | 'PLUS' | 'PRO' | 'ULTRA' | 'ENTERPRISE' | 'UNKNOWN', rank: number } | null} */
    let best = null;
    for (const lic of licenses) {
      const userTier = String(lic?.userTier || '').trim();
      const displayName = String(lic?.tierDisplayName || '').trim();
      const rawTier = userTier || displayName;
      if (!rawTier) continue;
      const tier = normalizeSubscriptionTier(userTier || displayName, displayName || userTier);
      if (tier === 'UNKNOWN') continue;
      const rank = subscriptionTierRank(tier);
      if (!best || rank > best.rank) {
        best = { rawTier, subscriptionTier: tier, rank };
      }
    }
    return best ? { rawTier: best.rawTier, subscriptionTier: best.subscriptionTier } : null;
  } catch (error) {
    if (isAbortError(error, deps.signal)) throw error;
    return null;
  }
}

/**
 * Normalize raw quota summary groups from either Cloud Code `retrieveUserQuotaSummary`
 * or Antigravity 2.40+ `aicode.googleapis.com/v1alpha:fetchQuotaStatus`.
 *
 * @param {any[]} rawGroups
 */
function normalizeQuotaSummaryGroups(rawGroups) {
  return rawGroups.map((/** @type {any} */ g) => ({
    displayName: String(g?.displayName || ''),
    description: g?.description ? String(g.description) : '',
    buckets: (Array.isArray(g?.buckets) ? g.buckets : []).flatMap((/** @type {any} */ b) => {
      const resetTime = String(b?.resetTime || '').trim();
      const disabled = b?.disabled === true;
      const windowLabel = String(b?.window || b?.refreshWindowLabel || '').trim();
      const rawFraction = b?.remainingFraction
        ?? b?.remaining?.remainingFraction
        ?? (b?.remaining?.case === 'remainingFraction' ? b.remaining.value : undefined);
      let rf = parseRemainingFraction(rawFraction);
      if (disabled) {
        return [{
          bucketId: String(b?.bucketId || ''),
          window: windowLabel,
          remainingFraction: rf,
          disabled: true,
          resetTime,
          displayName: b?.displayName ? String(b.displayName) : '',
          description: b?.description ? String(b.description) : ''
        }];
      }
      if (rf === null && (rawFraction === undefined || rawFraction === null) && resetTime) {
        // Proto3 JSON omits 0 remainingFraction on depleted buckets when resetTime is present.
        rf = 0;
      }
      if (rf === null) return [];
      return [{
        bucketId: String(b?.bucketId || ''),
        window: windowLabel,
        remainingFraction: rf,
        disabled: false,
        resetTime,
        displayName: b?.displayName ? String(b.displayName) : '',
        description: b?.description ? String(b.description) : ''
      }];
    })
  }));
}

/**
 * Detect whether normalized quota groups contain real 5h / weekly quota pool windows
 * (as opposed to degraded placeholder `All Models` per-model rows with empty windows
 * returned by Cloud Code for unified/GCP-client consumer tokens).
 *
 * @param {any[]} groups
 * @returns {boolean}
 */
function hasWindowedQuotaGroups(groups) {
  if (!Array.isArray(groups) || groups.length === 0) return false;
  for (const g of groups) {
    for (const b of Array.isArray(g?.buckets) ? g.buckets : []) {
      const w = String(b?.window || '').toLowerCase();
      const bid = String(b?.bucketId || '').toLowerCase();
      const dname = String(b?.displayName || '').toLowerCase();
      if (
        w.includes('5h') || w.includes('hour') || w.includes('week') || w.includes('7d')
        || bid.includes('5h') || bid.includes('week') || bid.includes('7d')
        || dname.includes('five hour') || dname.includes('weekly')
      ) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Query Antigravity 2.40+ `aicode.googleapis.com/v1alpha:fetchQuotaStatus` for live
 * `quotaSummary.groups` (Gemini Models + Claude and GPT models, 5h & weekly pools).
 *
 * @param {string} accessToken
 * @param {{ fetch?: typeof fetch, signal?: AbortSignal, userAgent?: string }} deps
 * @returns {Promise<any[] | null>}
 */
async function fetchAICodeQuotaSummary(accessToken, deps = {}) {
  const fetchFn = deps.fetch || fetch;
  const ua = deps.userAgent || defaultEgressUserAgent();
  try {
    const response = await fetchFn(AICODE_FETCH_QUOTA_STATUS_URL, {
      method: 'GET',
      headers: {
        authorization: `Bearer ${accessToken}`,
        'user-agent': ua
      },
      signal: withFetchTimeout(deps.signal)
    });
    if (!response.ok) return null;
    const data = await response.json().catch(() => null);
    const summary = data?.quotaSummary || data?.response || data?.summary || data;
    if (!Array.isArray(summary?.groups) || summary.groups.length === 0) return null;
    return normalizeQuotaSummaryGroups(summary.groups);
  } catch (error) {
    if (isAbortError(error, deps.signal)) throw error;
    return null;
  }
}

/**
 * Parse a Cloud Code `loadCodeAssist` JSON payload.
 * @param {any} data
 */
function parseLoadCodeAssistPayload(data) {
  const projectId = typeof data?.cloudaicompanionProject === 'string'
    ? data.cloudaicompanionProject.trim()
    : (typeof data?.cloudaicompanionProject?.id === 'string' ? data.cloudaicompanionProject.id.trim() : '');
  const allowedDefault = Array.isArray(data?.allowedTiers)
    ? data.allowedTiers.find((/** @type {any} */ t) => t?.id === 'free-tier' || t?.isDefault === true)
    : null;
  const hasAuthoritativeTier = Boolean(
    data?.paidTier?.id || data?.paidTier?.name
    || data?.isWorkspaceUser === true
    || data?.currentTier?.id || data?.currentTier?.name
  );
  const googleTosRejectedByClient = Array.isArray(data?.ineligibleTiers) && data.ineligibleTiers.some(
    (/** @type {any} */ t) => String(t?.reasonCode || '').toUpperCase() === 'GOOGLE_TOS_NOT_SUPPORTED_BY_CLIENT'
  );
  const rawTier = String(
    data?.paidTier?.id || data?.paidTier?.name
    || (data?.isWorkspaceUser === true ? 'ENTERPRISE' : '')
    || data?.currentTier?.id || data?.currentTier?.name
    || allowedDefault?.id || allowedDefault?.name
    || 'free-tier'
  ).trim();
  return {
    projectId,
    rawTier,
    subscriptionTier: normalizeSubscriptionTier(rawTier),
    hasAuthoritativeTier,
    googleTosRejectedByClient
  };
}

/**
 * @param {string} accessToken
 * @param {{ fetch?: typeof fetch, healthTracker?: EndpointHealthTracker, signal?: AbortSignal, userAgent?: string, accountTrack?: string }} deps
 */
async function fetchProjectAndTier(accessToken, deps) {
  const fetchFn = deps.fetch || fetch;
  const tracker = deps.healthTracker || new EndpointHealthTracker();
  const ua = deps.userAgent || defaultEgressUserAgent();
  const initialTrack = String(deps.accountTrack || '').trim();
  const endpoints = tracker.getOrderedEndpoints(CLOUD_CODE_LOAD_PROJECT_ENDPOINTS);

  for (const url of endpoints) {
    try {
      const response = await fetchFn(url, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${accessToken}`,
          'content-type': 'application/json',
          'user-agent': ua,
          ...(initialTrack ? { [AICODE_ACCOUNT_TRACK_HEADER]: initialTrack } : {})
        },
        body: JSON.stringify({ metadata: { ideType: 'ANTIGRAVITY' } }),
        signal: withFetchTimeout(deps.signal)
      });
      if (response.ok) {
        tracker.markSuccess(url);
        const data = await response.json().catch(() => ({}));
        let parsed = parseLoadCodeAssistPayload(data);
        let accountTrack = initialTrack || (parsed.projectId === 'aicode-consumers' ? AICODE_CONSUMER_TRACK : '');

        if ((!parsed.hasAuthoritativeTier || parsed.googleTosRejectedByClient) && !initialTrack) {
          // Antigravity 2.40+ unified Google login tokens (`884354919052-...`) default to the
          // enterprise/GCP track on Cloud Code unless `X-Aicode-Account-Track: consumer` is sent.
          try {
            const consumerRes = await fetchFn(url, {
              method: 'POST',
              headers: {
                authorization: `Bearer ${accessToken}`,
                'content-type': 'application/json',
                'user-agent': ua,
                [AICODE_ACCOUNT_TRACK_HEADER]: AICODE_CONSUMER_TRACK
              },
              body: JSON.stringify({ metadata: { ideType: 'ANTIGRAVITY' } }),
              signal: withFetchTimeout(deps.signal)
            });
            if (consumerRes.ok) {
              const consumerData = await consumerRes.json().catch(() => ({}));
              const consumerParsed = parseLoadCodeAssistPayload(consumerData);
              if (consumerParsed.hasAuthoritativeTier || consumerParsed.projectId === 'aicode-consumers') {
                parsed = consumerParsed;
                accountTrack = AICODE_CONSUMER_TRACK;
              }
            }
          } catch (consumerErr) {
            if (isAbortError(consumerErr, deps.signal)) throw consumerErr;
          }
        }

        let { rawTier, subscriptionTier } = parsed;
        if (!parsed.hasAuthoritativeTier || parsed.googleTosRejectedByClient) {
          const aiCodeTier = await fetchAICodeLicenseTier(accessToken, {
            fetch: fetchFn,
            signal: deps.signal,
            userAgent: ua
          });
          if (aiCodeTier && aiCodeTier.subscriptionTier !== 'UNKNOWN') {
            rawTier = aiCodeTier.rawTier;
            subscriptionTier = aiCodeTier.subscriptionTier;
          }
        }
        return {
          projectId: parsed.projectId,
          rawTier,
          subscriptionTier,
          accountTrack
        };
      }
      if (response.status === 401) {
        return { projectId: '', rawTier: '', subscriptionTier: '', accountTrack: '' };
      }
      if (shouldTryNextEndpointForUrl(response.status, url)) {
        tracker.markFailure(url);
      } else {
        break;
      }
    } catch (error) {
      if (isAbortError(error, deps.signal)) throw error;
      tracker.markFailure(url);
    }
  }
  const fallbackTier = await fetchAICodeLicenseTier(accessToken, {
    fetch: fetchFn,
    signal: deps.signal,
    userAgent: ua
  });
  if (fallbackTier) {
    return {
      projectId: '',
      rawTier: fallbackTier.rawTier,
      subscriptionTier: fallbackTier.subscriptionTier,
      accountTrack: ''
    };
  }
  return { projectId: '', rawTier: '', subscriptionTier: '', accountTrack: '' };
}

/**
 * @param {string} accessToken
 * @param {string} projectId
 * @param {{ fetch?: typeof fetch, healthTracker?: EndpointHealthTracker, signal?: AbortSignal, userAgent?: string, accountTrack?: string }} deps
 * @returns {Promise<{ kind: 'groups', groups: any[] } | { kind: 'blocked', classified: any, rawBody: string } | { kind: 'unavailable', groups: null }>}
 */
async function fetchQuotaSummaryOutcome(accessToken, projectId, deps = {}) {
  const fetchFn = deps.fetch || fetch;
  const tracker = deps.healthTracker || new EndpointHealthTracker();
  const ua = deps.userAgent || defaultEgressUserAgent();
  const accountTrack = String(deps.accountTrack || '').trim()
    || (String(projectId || '').trim() === 'aicode-consumers' ? AICODE_CONSUMER_TRACK : '');
  const endpoints = tracker.getOrderedEndpoints(QUOTA_SUMMARY_ENDPOINTS);
  const body = JSON.stringify(projectId ? { project: projectId } : {});
  /** @type {any[] | null} */
  let degradedGroups = null;

  for (const url of endpoints) {
    try {
      const response = await fetchFn(url, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${accessToken}`,
          'content-type': 'application/json',
          'user-agent': ua,
          ...(accountTrack ? { [AICODE_ACCOUNT_TRACK_HEADER]: accountTrack } : {})
        },
        body,
        signal: withFetchTimeout(deps.signal)
      });
      if (!response.ok) {
        if (response.status === 401) {
          return { kind: 'unavailable', groups: null };
        }
        if (response.status === 403) {
          const text = await response.text().catch(() => '');
          const classified = classify403Response(403, text);
          if (classified.kind === 'validationRequired' || classified.kind === 'banned' || classified.kind === 'ineligible') {
            return { kind: 'blocked', classified, rawBody: text };
          }
          break;
        }
        if (shouldTryNextEndpointForUrl(response.status, url)) {
          tracker.markFailure(url);
          continue;
        }
        break;
      }
      tracker.markSuccess(url);
      const data = await response.json().catch(() => null);
      const summary = data?.response || data?.summary || data;
      if (!Array.isArray(summary?.groups)) break;
      const groups = normalizeQuotaSummaryGroups(summary.groups);
      if (hasWindowedQuotaGroups(groups)) {
        return { kind: 'groups', groups };
      }
      degradedGroups = groups;

      // If Cloud Code returned degraded placeholder `All Models` buckets without 5h/weekly
      // windows (typical for unified consumer tokens missing `X-Aicode-Account-Track: consumer`),
      // retry the same Daily endpoint on the consumer track before falling back to prod aicode.
      if (!accountTrack) {
        try {
          const consumerRes = await fetchFn(url, {
            method: 'POST',
            headers: {
              authorization: `Bearer ${accessToken}`,
              'content-type': 'application/json',
              'user-agent': ua,
              [AICODE_ACCOUNT_TRACK_HEADER]: AICODE_CONSUMER_TRACK
            },
            body,
            signal: withFetchTimeout(deps.signal)
          });
          if (consumerRes.ok) {
            const consumerData = await consumerRes.json().catch(() => null);
            const consumerSummary = consumerData?.response || consumerData?.summary || consumerData;
            if (Array.isArray(consumerSummary?.groups)) {
              const consumerGroups = normalizeQuotaSummaryGroups(consumerSummary.groups);
              if (hasWindowedQuotaGroups(consumerGroups)) {
                return { kind: 'groups', groups: consumerGroups };
              }
            }
          }
        } catch (consumerErr) {
          if (isAbortError(consumerErr, deps.signal)) throw consumerErr;
        }
      }
      break;
    } catch (error) {
      if (isAbortError(error, deps.signal)) throw error;
      tracker.markFailure(url);
    }
  }

  const aiCodeGroups = await fetchAICodeQuotaSummary(accessToken, {
    fetch: fetchFn,
    signal: deps.signal,
    userAgent: ua
  });
  if (aiCodeGroups && aiCodeGroups.length > 0 && (hasWindowedQuotaGroups(aiCodeGroups) || !degradedGroups || degradedGroups.length === 0)) {
    return { kind: 'groups', groups: aiCodeGroups };
  }
  if (degradedGroups) {
    return { kind: 'groups', groups: degradedGroups };
  }
  return { kind: 'unavailable', groups: null };
}

/**
 * @param {string} accessToken
 * @param {string} projectId
 * @param {{ fetch?: typeof fetch, healthTracker?: EndpointHealthTracker, signal?: AbortSignal, userAgent?: string }} deps
 */
async function fetchQuotaSummary(accessToken, projectId, deps) {
  const outcome = await fetchQuotaSummaryOutcome(accessToken, projectId, deps);
  return outcome.kind === 'groups' ? outcome.groups : null;
}

/**
 * Fetch complete quota snapshot for a single account.
 * @param {Record<string, any>} account
 * @param {Record<string, any>} tokenData
 * @param {{
 *   fetch?: typeof fetch,
 *   healthTracker?: EndpointHealthTracker,
 *   backgroundCatalog?: BackgroundModelCatalog | null,
 *   signal?: AbortSignal,
 *   nowMs?: () => number,
 *   nowSec?: () => number,
 *   env?: NodeJS.ProcessEnv,
 *   userAgent?: string,
 *   refreshTokenFn?: (token: any) => Promise<any>,
 *   onTokenRefreshed?: (token: any) => void
 * }} [deps]
 */
async function fetchAccountQuota(account, tokenData, deps = {}) {
  const tracker = deps.healthTracker || new EndpointHealthTracker();
  const fetchFn = deps.fetch || fetch;
  const ua = deps.userAgent || defaultEgressUserAgent();
  const nowMs = deps.nowMs || Date.now;

  // 1. Ensure fresh token (scope-aware dual-channel refresh matching v5.0.8 `RefreshScope::Quota`)
  /** @type {any} */
  let activeToken;
  try {
    if (typeof deps.refreshTokenFn === 'function') {
      activeToken = await deps.refreshTokenFn(tokenData);
    } else {
      activeToken = await oauth.refreshTokenForScope(/** @type {any} */ (tokenData), oauth.RefreshScope.quota, {
        fetch: fetchFn,
        signal: deps.signal,
        nowSec: deps.nowSec,
        env: deps.env
      });
    }
  } catch (error) {
    const msg = String(error instanceof Error ? error.message : error);
    if (msg.toLowerCase().includes('invalid_grant')) {
      return {
        ok: false,
        invalidGrant: true,
        error: msg
      };
    }
    throw error;
  }

  if (
    typeof deps.refreshTokenFn !== 'function'
    && (
      activeToken.accessToken !== tokenData.accessToken
      || activeToken.refreshToken !== tokenData.refreshToken
      || activeToken.oauthClientKey !== tokenData.oauthClientKey
      || activeToken.channelTokens !== tokenData.channelTokens
    )
  ) {
    deps.onTokenRefreshed?.(activeToken);
  }

  // 2. loadCodeAssist (authoritative tier + project_id + unified consumer accountTrack)
  const initialTrack = shouldUseConsumerAccountTrack({
    projectId: activeToken.projectId,
    oauthClientKey: activeToken.oauthClientKey,
    isGcpTos: activeToken.isGcpTos,
    rawTier: account?.quota?.rawTier
  }) ? AICODE_CONSUMER_TRACK : '';
  const loadRes = await fetchProjectAndTier(String(activeToken.accessToken || ''), {
    fetch: fetchFn,
    healthTracker: tracker,
    signal: deps.signal,
    userAgent: ua,
    accountTrack: initialTrack
  });
  const projectId = loadRes.projectId || activeToken.projectId || '';
  const accountTrack = loadRes.accountTrack || (projectId === 'aicode-consumers' ? AICODE_CONSUMER_TRACK : '');
  if (projectId && projectId !== activeToken.projectId) {
    activeToken = { ...activeToken, projectId };
    deps.onTokenRefreshed?.(activeToken);
  }
  const existingTier = account?.subscriptionTier && account.subscriptionTier !== 'UNKNOWN'
    ? account.subscriptionTier
    : 'UNKNOWN';
  const rawTier = loadRes.rawTier || account?.quota?.rawTier || '';
  const subscriptionTier = loadRes.subscriptionTier || normalizeSubscriptionTier(existingTier, rawTier);
  const isUltra = subscriptionTier === 'ULTRA';

  // 3. fetchAvailableModels (Daily -> Sandbox only)
  const modelEndpoints = tracker.getOrderedEndpoints(QUOTA_API_ENDPOINTS);
  const reqBody = JSON.stringify(projectId ? { project: projectId } : {});
  let lastError = null;

  for (const url of modelEndpoints) {
    try {
      const response = await fetchFn(url, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${activeToken.accessToken}`,
          'content-type': 'application/json',
          'user-agent': ua,
          ...(accountTrack ? { [AICODE_ACCOUNT_TRACK_HEADER]: accountTrack } : {})
        },
        body: reqBody,
        signal: withFetchTimeout(deps.signal)
      });
      if (!response.ok) {
        if (response.status === 403) {
          const text = await response.text().catch(() => '');
          const classified = classify403Response(403, text);
          if (classified.kind === 'locationUnsupported') {
            const quota = {
              lastUpdatedAt: nowMs(),
              isForbidden: Boolean(account?.quota?.isForbidden),
              forbiddenReason: account?.quota?.forbiddenReason || '',
              subscriptionTier,
              rawTier,
              groups: account?.quota?.groups || [],
              models: account?.quota?.models || []
            };
            return { ok: true, quota, subscriptionTier, classification: classified, token: activeToken };
          }
          const quota = {
            lastUpdatedAt: nowMs(),
            isForbidden: true,
            forbiddenReason: classified.message || text.slice(0, 512),
            subscriptionTier,
            rawTier,
            groups: account?.quota?.groups || [],
            models: account?.quota?.models || []
          };
          return { ok: true, quota, subscriptionTier, classification: classified, token: activeToken };
        }
        lastError = new Error(`Quota API ${url} returned HTTP ${response.status}`);
        if (shouldTryNextEndpointForUrl(response.status, url)) {
          tracker.markFailure(url);
          continue;
        }
        break;
      }

      tracker.markSuccess(url);
      const modelsPayload = await response.json();
      const rawModels = modelsPayload?.models && typeof modelsPayload.models === 'object' ? modelsPayload.models : {};
      deps.backgroundCatalog?.syncFromPayload(account?.email || account?.id || 'default', modelsPayload);

      // Official supported IDs from agentModelSorts + imageGenerationModelIds + tieredModelIds
      const officialSupported = new Set();
      for (const sort of Array.isArray(modelsPayload?.agentModelSorts) ? modelsPayload.agentModelSorts : []) {
        for (const group of Array.isArray(sort?.groups) ? sort.groups : []) {
          for (const id of Array.isArray(group?.modelIds) ? group.modelIds : []) {
            officialSupported.add(String(id || '').trim().toLowerCase());
          }
        }
      }
      for (const id of Array.isArray(modelsPayload?.imageGenerationModelIds) ? modelsPayload.imageGenerationModelIds : []) {
        officialSupported.add(String(id || '').trim().toLowerCase());
      }
      if (modelsPayload?.tieredModelIds && typeof modelsPayload.tieredModelIds === 'object') {
        for (const ids of Object.values(modelsPayload.tieredModelIds)) {
          for (const id of Array.isArray(ids) ? ids : []) {
            officialSupported.add(String(id || '').trim().toLowerCase());
          }
        }
      }

      const summaryOutcome = await fetchQuotaSummaryOutcome(String(activeToken.accessToken || ''), projectId, {
        fetch: fetchFn,
        healthTracker: tracker,
        signal: deps.signal,
        userAgent: ua,
        accountTrack
      });
      if (summaryOutcome.kind === 'blocked') {
        const quota = {
          lastUpdatedAt: nowMs(),
          isForbidden: true,
          forbiddenReason: summaryOutcome.classified.message || summaryOutcome.rawBody.slice(0, 512),
          subscriptionTier,
          rawTier,
          groups: account?.quota?.groups || [],
          models: account?.quota?.models || []
        };
        return { ok: true, quota, subscriptionTier, classification: summaryOutcome.classified, token: activeToken };
      }
      const groups = summaryOutcome.kind === 'groups' ? summaryOutcome.groups : [];

      /** @type {string[]} */
      const knownG4Codenames = [];
      for (const [name, info] of Object.entries(rawModels)) {
        const nl = name.trim().toLowerCase();
        if (info?.disabled === true || info?.isDisabled === true || nl.includes('-disabled') || nl.endsWith('_disabled')) continue;
        const code = extractGemini4Codename(nl);
        if (code && !knownG4Codenames.includes(code)) knownG4Codenames.push(code);
      }

      /** @type {Array<{ name: string, displayName: string, percentage: number, resetTime: string }>} */
      const models = [];
      for (const [name, info] of Object.entries(rawModels)) {
        const nameLower = name.trim().toLowerCase();
        if (info?.disabled === true || info?.isDisabled === true) continue;
        if (!isModelCompliantWithBaseline(name)) continue;
        if (officialSupported.size > 0 && !officialSupported.has(nameLower)) continue;

        const match = matchQuotaGroupForModel(groups, nameLower, isUltra, knownG4Codenames, {
          officialSupported: officialSupported.size > 0 && officialSupported.has(nameLower)
        });
        if (match.kind === 'skipUnauthorized') continue;

        const { percentage, resetTime } = resolveEffectiveModelQuota(match, info?.quotaInfo);

        models.push({
          name,
          displayName: String(info?.displayName || name),
          percentage,
          resetTime
        });
      }

      models.sort((a, b) => a.name.localeCompare(b.name));

      // [3P ISOLATION] Strip phantom 3P/Claude quota groups when fetchAvailableModels returned models
      // but none of them are Claude models (matches Antigravity-Manager v5.0.6 quota.rs).
      const hasRawModels = Object.keys(rawModels).length > 0;
      const hasClaudeModels = models.some((m) => m.name.toLowerCase().startsWith('claude'));
      const effectiveGroups = hasRawModels && !hasClaudeModels
        ? groups.filter((g) => !isClaudeOr3pGroup(g))
        : groups;

      const quota = {
        lastUpdatedAt: nowMs(),
        isForbidden: false,
        forbiddenReason: '',
        subscriptionTier,
        rawTier,
        groups: effectiveGroups,
        models
      };
      return { ok: true, quota, subscriptionTier, classification: { kind: 'ok' }, token: activeToken };
    } catch (error) {
      if (isAbortError(error, deps.signal)) throw error;
      tracker.markFailure(url);
      lastError = error;
    }
  }

  throw lastError || new Error('All quota endpoints failed');
}

/**
 * Sliding-window concurrent batch runner matching Antigravity-Manager's refresh_all_quotas_logic.
 * @template T
 * @param {T[]} items
 * @param {{
 *   concurrency?: number,
 *   slideDelaySecs?: number,
 *   signal?: AbortSignal,
 *   sleep?: (ms: number, signal?: AbortSignal) => Promise<void>,
 *   onProgress?: (progress: { current: number, total: number, success: number, failed: number, item: T }) => void,
 *   worker: (item: T, index: number) => Promise<boolean>
 * }} options
 */
async function runSlidingWindowBatch(items, options) {
  const list = Array.isArray(items) ? items : [];
  const total = list.length;
  if (total === 0) return { total: 0, success: 0, failed: 0 };

  const concurrency = Math.max(1, Math.min(20, Math.round(Number(options.concurrency) || 5)));
  const slideMs = Math.max(0, Math.round((Number(options.slideDelaySecs) || 0) * 1000));
  const sleepFn = options.sleep || ((ms, signal) => new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })); return; }
    const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
    const onAbort = () => { clearTimeout(timer); reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })); };
    signal?.addEventListener('abort', onAbort, { once: true });
  }));

  let nextIndex = 0;
  let current = 0;
  let success = 0;
  let failed = 0;

  async function runWorker() {
    while (nextIndex < total) {
      if (options.signal?.aborted) break;
      const idx = nextIndex;
      nextIndex += 1;
      const item = list[idx];
      let ok = false;
      try {
        ok = await options.worker(item, idx) === true;
      } catch (_) {}
      current += 1;
      if (ok) success += 1;
      else failed += 1;
      options.onProgress?.({ current, total, success, failed, item });
      if (slideMs > 0 && nextIndex < total && !options.signal?.aborted) {
        try { await sleepFn(slideMs, options.signal); } catch (_) { break; }
      }
    }
  }

  const runners = Array.from({ length: Math.min(concurrency, total) }, () => runWorker());
  await Promise.all(runners);
  return { total, success, failed };
}

/**
 * @param {Record<string, any> | null | undefined} account
 * @returns {boolean}
 */
function isAccountEligibleForWarmup(account) {
  return Boolean(
    account
    && account.hasToken !== false
    && !account.disabled
    && !account.banned
    && !account.validationBlocked
    && !account.quota?.isForbidden
  );
}

/**
 * Prefer lightweight Flash / low-effort models first when triggering a quota reset window via AGY CLI.
 * @param {string} nameLower
 * @returns {number}
 */
function warmupCandidateRank(nameLower) {
  const m = String(nameLower || '').trim().toLowerCase();
  if (m.includes('image') || m.includes('imagen')) return 9;
  if (m.includes('orchestrator')) return 8;
  if (m.includes('thinking')) return 7;
  // Internal backend aliases (`*-tiered`, `*-lite`) are commonly rejected by the
  // standalone `agy` CLI `--model` selector; try standard CLI models first.
  if (m.includes('-tiered') || m.endsWith('tiered') || m.endsWith('-lite') || m.includes('-lite-')) return 6.5;

  const isXHigh = m.endsWith('-xhigh') || m.includes('-xhigh-');
  const isHigh = !isXHigh && (m.endsWith('-high') || m.includes('-high-'));
  const isLowOrMinimal = m.endsWith('-low') || m.endsWith('-minimal') || m.includes('-low-') || m.includes('-minimal-');
  const isHydrogenOrSonnet = m.includes('hydrogen') || m.includes('sonnet');

  if (m.includes('flash')) return 0;
  if (isHydrogenOrSonnet && isLowOrMinimal) return 1;
  if (isLowOrMinimal) return 2;
  if (isHydrogenOrSonnet && !isHigh && !isXHigh) return 3;
  if (!isHigh && !isXHigh) return 4;
  if (isHigh) return 5;
  return 6;
}

/**
 * Determine whether a quota group has an unactivated 5h/weekly window (100% or missing/expired resetTime)
 * while still having usable quota (> 0% when active resetTime is in the future).
 *
 * @param {Record<string, any> | null | undefined} group
 * @param {number} [nowMs]
 * @returns {boolean}
 */
function groupNeedsWarmup(group, nowMs = Date.now()) {
  const buckets = Array.isArray(group?.buckets) ? group.buckets : [];
  const activeBuckets = buckets.filter((/** @type {any} */ b) => (
    b && b.disabled !== true && typeof b.remainingFraction === 'number' && Number.isFinite(b.remainingFraction)
  ));
  if (activeBuckets.length === 0) return false;

  const hasUsableBucket = activeBuckets.some((/** @type {any} */ b) => {
    if (b.remainingFraction > 0.001) return true;
    const resetMs = b.resetTime ? Date.parse(String(b.resetTime)) : NaN;
    return !Number.isFinite(resetMs) || resetMs <= nowMs;
  });
  if (!hasUsableBucket) return false;

  const allDepletedWithFutureReset = activeBuckets.every((/** @type {any} */ b) => {
    const resetMs = b.resetTime ? Date.parse(String(b.resetTime)) : NaN;
    return b.remainingFraction <= 0.001 && Number.isFinite(resetMs) && resetMs > nowMs;
  });
  if (allDepletedWithFutureReset) return false;

  return activeBuckets.some((/** @type {any} */ b) => {
    if (b.remainingFraction >= 0.999) return true;
    const resetText = String(b.resetTime || '').trim();
    if (!resetText) return true;
    const resetMs = Date.parse(resetText);
    return !Number.isFinite(resetMs) || resetMs <= nowMs;
  });
}

/**
 * Deduplicate and pick 1 representative model (plus ordered fallback models) per quota group/series
 * for manual quota cycle activation via the official AGY CLI.
 *
 * @param {Record<string, any> | null | undefined} freshQuota
 * @param {{ forbiddenModels?: string[], nowMs?: number, force?: boolean }} [options]
 * @returns {Array<{ seriesKey: string, model: string, percentage: number, fallbackModels: string[] }>}
 */
function selectModelsForManualWarmup(freshQuota, options = {}) {
  const models = Array.isArray(freshQuota?.models) ? freshQuota.models : [];
  if (models.length === 0) return [];

  const nowMs = Number.isFinite(Number(options.nowMs)) ? Number(options.nowMs) : Date.now();
  const force = options.force === true;
  const forbiddenSet = new Set(
    (Array.isArray(options.forbiddenModels) ? options.forbiddenModels : [])
      .map((m) => String(m || '').trim().toLowerCase())
      .filter(Boolean)
  );
  const isUltra = String(freshQuota?.subscriptionTier || freshQuota?.subscription_tier || '').toUpperCase() === 'ULTRA';

  /** @type {string[]} */
  const knownCodenames = [];
  for (const m of models) {
    const code = extractGemini4Codename(String(m?.name || '').toLowerCase());
    if (code && !knownCodenames.includes(code)) knownCodenames.push(code);
  }

  const groups = Array.isArray(freshQuota?.quota_groups) && freshQuota.quota_groups.length > 0
    ? freshQuota.quota_groups
    : (Array.isArray(freshQuota?.groups) && freshQuota.groups.length > 0 ? freshQuota.groups : null);

  /** @type {Map<string, Array<{ seriesKey: string, model: string, percentage: number, rank: number }>>} */
  const grouped = new Map();

  for (const m of models) {
    const name = String(m?.name || '').trim();
    if (!name || !isModelCompliantWithBaseline(name)) continue;
    const lower = name.toLowerCase();
    if (forbiddenSet.has(lower)) continue;

    const pct = Number(m?.percentage ?? 0);
    if (!Number.isFinite(pct) || pct <= 0) {
      const resetMs = m?.resetTime ? Date.parse(String(m.resetTime)) : NaN;
      if (!Number.isFinite(resetMs) || resetMs > nowMs) continue;
    }

    const fallbackSeriesKey = () => {
      if (lower.startsWith('claude')) return 'series:claude-3p';
      const code = extractGemini4Codename(lower);
      if (code) {
        if (code === 'argon' && !isUltra) return null;
        return `series:g4-${code}`;
      }
      if (lower.includes('image') || lower.includes('imagen')) return 'series:gemini-image';
      if (lower.startsWith('gemini')) return 'series:gemini';
      return `model:${lower}`;
    };

    /** @type {string | null} */
    let seriesKey;
    if (groups) {
      const match = matchQuotaGroupForModel(groups, lower, isUltra, knownCodenames, { officialSupported: true });
      if (match.kind === 'skipUnauthorized') continue;
      if (match.kind === 'matched') {
        const g = match.group;
        const activeBuckets = (Array.isArray(g?.buckets) ? g.buckets : []).filter((/** @type {any} */ b) => (
          b && b.disabled !== true && typeof b.remainingFraction === 'number' && Number.isFinite(b.remainingFraction)
        ));
        if (activeBuckets.length > 0) {
          const allDepletedFuture = activeBuckets.every((/** @type {any} */ b) => {
            const resetMs = b.resetTime ? Date.parse(String(b.resetTime)) : NaN;
            return b.remainingFraction <= 0.001 && Number.isFinite(resetMs) && resetMs > nowMs;
          });
          if (allDepletedFuture) continue;
          if (!force && !groupNeedsWarmup(g, nowMs)) continue;
        } else if (!force) {
          const resetText = String(m?.resetTime || '').trim();
          const resetMs = resetText ? Date.parse(resetText) : NaN;
          if (pct < 100 && resetText && Number.isFinite(resetMs) && resetMs > nowMs) continue;
        }
        const g4Code = extractGroupG4Codename(
          String(g?.displayName || '').toLowerCase(),
          '',
          knownCodenames
        );
        if (g4Code) seriesKey = `group:g4-${g4Code}`;
        else if (isClaudeOr3pGroup(g)) seriesKey = 'group:3p';
        else if (String(g?.displayName || '').trim()) seriesKey = `group:${String(g.displayName).trim().toLowerCase()}`;
        else seriesKey = 'group:gemini';
      } else {
        seriesKey = fallbackSeriesKey();
        if (!seriesKey) continue;
        if (!force) {
          const resetText = String(m?.resetTime || '').trim();
          const resetMs = resetText ? Date.parse(resetText) : NaN;
          if (pct < 100 && resetText && Number.isFinite(resetMs) && resetMs > nowMs) continue;
        }
      }
    } else {
      seriesKey = fallbackSeriesKey();
      if (!seriesKey) continue;
      if (!force) {
        const resetText = String(m?.resetTime || '').trim();
        const resetMs = resetText ? Date.parse(resetText) : NaN;
        if (pct < 100 && resetText && Number.isFinite(resetMs) && resetMs > nowMs) continue;
      }
    }

    const rank = warmupCandidateRank(lower);
    const entry = {
      seriesKey,
      model: name,
      percentage: Math.max(0, Math.min(100, Math.round(pct))),
      rank
    };
    const existingList = grouped.get(seriesKey);
    if (existingList) {
      if (!existingList.some((item) => item.model.toLowerCase() === lower)) {
        existingList.push(entry);
      }
    } else {
      grouped.set(seriesKey, [entry]);
    }
  }

  /** @type {Array<{ seriesKey: string, model: string, percentage: number, fallbackModels: string[] }>} */
  const selected = [];
  for (const entries of grouped.values()) {
    entries.sort((a, b) => (a.rank - b.rank) || a.model.localeCompare(b.model));
    const [best, ...rest] = entries;
    if (!best) continue;
    selected.push({
      seriesKey: best.seriesKey,
      model: best.model,
      percentage: best.percentage,
      fallbackModels: rest.map((entry) => entry.model)
    });
  }

  return selected;
}

module.exports = {
  AICODE_ACCOUNT_TRACK_HEADER,
  AICODE_CONSUMER_TRACK,
  AICODE_FETCH_LICENSES_URL,
  AICODE_FETCH_QUOTA_STATUS_URL,
  BAN_PROBE_BANNED_COOLDOWN_SECONDS,
  BAN_PROBE_ENDPOINTS,
  BAN_PROBE_MODEL,
  BAN_PROBE_NORMAL_COOLDOWN_SECONDS,
  BackgroundModelCatalog,
  CLOUD_CODE_LOAD_PROJECT_ENDPOINTS,
  EndpointHealthTracker,
  KNOWN_STABLE_VERSION,
  OFFICIAL_HUB_CL,
  OFFICIAL_HUB_VERSION,
  QUOTA_API_ENDPOINTS,
  QUOTA_SUMMARY_ENDPOINTS,
  buildBanProbeEnvelope,
  classify403Response,
  classifyBanProbeResponse,
  classifyBanText,
  classifyLockReason,
  defaultEgressUserAgent,
  deriveBackgroundModelCandidates,
  extractGemini4Codename,
  extractUrlFromText,
  fetchAICodeLicenseTier,
  fetchAICodeQuotaSummary,
  fetchAccountQuota,
  fetchProjectAndTier,
  fetchQuotaSummary,
  fetchQuotaSummaryOutcome,
  groupNeedsWarmup,
  hasWindowedQuotaGroups,
  isAccountEligibleForWarmup,
  isAccountIneligibleBody,
  isLocationUnsupportedError,
  isModelCompliantWithBaseline,
  isRetiredModelId,
  isValidationChallengeBody,
  matchQuotaGroupForModel,
  modelQuotaPercentage,
  pickMostRestrictiveBucket,
  probeAccountBan,
  resolveBanProbeModel,
  resolveEffectiveModelQuota,
  runSlidingWindowBatch,
  selectModelsForManualWarmup,
  shouldRunBanProbe,
  shouldUseConsumerAccountTrack,
  warmupCandidateRank
};
