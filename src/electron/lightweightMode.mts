import helpers from '../shared/limits/providerHelpers.js';
import trayText from '../shared/trayText.js';

const { parseBoolean } = helpers;
const { isGeneratedTrayIconMode } = trayText;

export type LightweightSettingsInput = {
  showTrayIcon?: unknown;
  lightweightMode?: unknown;
  lightweightStartInBackground?: unknown;
};

export type LightweightPreferences = {
  lightweightMode: boolean;
  lightweightStartInBackground: boolean;
};

// Lightweight standby destroys every renderer window and keeps only the system
// tray plus background services alive, so it cannot stay enabled when the tray
// icon itself is disabled (the user would have no way back to the UI).
export function normalizeLightweightPreferences(input: LightweightSettingsInput = {}): LightweightPreferences {
  const showTrayIcon = parseBoolean(input.showTrayIcon, true);
  if (!showTrayIcon) {
    return {
      lightweightMode: false,
      lightweightStartInBackground: false
    };
  }
  return {
    lightweightMode: parseBoolean(input.lightweightMode, false),
    lightweightStartInBackground: parseBoolean(input.lightweightStartInBackground, false)
  };
}

// Enabling lightweight mode from Settings while the tray icon is currently off
// restores the tray icon unless the same patch explicitly turns the tray off.
export function resolveShowTrayIconForLightweightPatch(
  current: LightweightSettingsInput = {},
  patch: LightweightSettingsInput = {}
): unknown {
  if (patch.showTrayIcon !== undefined) return patch.showTrayIcon;
  if (parseBoolean(patch.lightweightMode, false) === true && parseBoolean(current.showTrayIcon, true) === false) {
    return true;
  }
  return current.showTrayIcon;
}

export function shouldStartInLightweightMode(
  settings: LightweightSettingsInput | null | undefined,
  options: { onboardingShowing?: boolean } = {}
): boolean {
  if (options.onboardingShowing === true) return false;
  const normalized = normalizeLightweightPreferences(settings || {});
  return normalized.lightweightMode && normalized.lightweightStartInBackground;
}

export function shouldAutoEnterLightweightMode(
  settings: LightweightSettingsInput | null | undefined,
  state: { quitRequested?: boolean; hasDependentWindow?: boolean } = {}
): boolean {
  if (state.quitRequested === true || state.hasDependentWindow === true) return false;
  return normalizeLightweightPreferences(settings || {}).lightweightMode;
}

// Renderer-drawn tray bitmaps (quota bars, live rate graphics, custom canvas
// composites) cannot be refreshed while all renderers are destroyed. Fall back
// to native/default icon rendering while lightweight standby is active so the
// tray never wakes a hidden renderer or displays a frozen stale bitmap.
export function shouldUseNativeTrayFallbackInLightweight(options: {
  lightweightActive?: boolean;
  trayContent?: unknown;
} = {}): boolean {
  if (options.lightweightActive !== true) return false;
  return isGeneratedTrayIconMode(String(options.trayContent || 'tokens'));
}

export function lightweightTrayMenuAction(state: { lightweightActive?: boolean } = {}): 'enter' | 'exit' {
  return state.lightweightActive === true ? 'exit' : 'enter';
}
