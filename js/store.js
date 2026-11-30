// Settings and caches, kept in the phone's browser storage.
// Every access is wrapped: storage can be unavailable (private browsing) or full,
// and the app must still work, just without remembering things.

import { DEFAULT_MIN_BASE_IN } from './scorer.js';

export function load(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable or full: keep going without it */
  }
}

const SETTINGS_KEY = 'ssx.settings.v1';

/** Same default as the phone apps' alert threshold (Settings.DEFAULT_THRESHOLD). */
export const DEFAULT_ALERT_IN = 6;
const listeners = new Set();

// useHourly: score from the latest hourly SNOTEL readings instead of the midnight daily one.
// showAvalanche: show the avalanche center's forecast on each site's page.
// PRO TEST (BUGS.md P1, temporary; disable before X goes back to free-only):
// pro: pretend Pro was bought (no payment code here). siteMinBase: { triplet: inches } (Pro only).
// alertsOn / alertInches: fresh-snow alerts (Pro only; the web can't notify, so the dashboard
// shows what the phone would have sent).
const defaults = () => ({
  selected: [], minBase: DEFAULT_MIN_BASE_IN, useHourly: true, showAvalanche: true,
  pro: false, siteMinBase: {}, alertsOn: false, alertInches: DEFAULT_ALERT_IN,
});

let settings = { ...defaults(), ...load(SETTINGS_KEY, {}) };

export const getSettings = () => settings;

export function updateSettings(patch) {
  settings = { ...settings, ...patch };
  save(SETTINGS_KEY, settings);
  listeners.forEach((fn) => fn(settings));
}

export function onSettingsChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// ---- Pro test (BUGS.md P1) ------------------------------------------------------------

/** Free limit: 8 is the plan, to be checked against the usage counts on Dec 5 2026. */
export const FREE_SITES = 8;
/** Pro limit: one USDA request group (BATCH = 40), so a Pro phone costs USDA no more. */
export const PRO_SITES = 40;
export const PRO_PRICE = '$3.99';

export const isPro = () => !!settings.pro;
export const siteLimit = () => (isPro() ? PRO_SITES : FREE_SITES);

/** The minimum base used for a site: its own (Pro) or the app-wide setting. */
export function minBaseFor(triplet) {
  const own = settings.siteMinBase?.[triplet];
  return isPro() && own != null ? own : settings.minBase;
}

/** Sets (inches) or clears (null) a site's own minimum base. Pro only. */
export function setSiteMinBase(triplet, inches) {
  if (!isPro()) return;
  const next = { ...settings.siteMinBase };
  if (inches == null) delete next[triplet];
  else next[triplet] = inches;
  updateSettings({ siteMinBase: next });
}

export const alertsActive = () => isPro() && !!settings.alertsOn;

/**
 * Adds or removes a site. Adding stops at the free or Pro limit (returns false); people already
 * over the limit keep their sites, they just can't add more.
 */
export function toggleSite(triplet) {
  const set = new Set(settings.selected);
  if (set.has(triplet)) set.delete(triplet);
  else if (set.size >= siteLimit()) return false;
  else set.add(triplet);
  updateSettings({ selected: [...set] });
  return true;
}

export function removeSite(triplet) {
  updateSettings({ selected: settings.selected.filter((t) => t !== triplet) });
}

/** Puts a removed site back (Undo), even at the limit: it was saved a moment ago. */
export function restoreSite(triplet) {
  if (!settings.selected.includes(triplet)) updateSettings({ selected: [...settings.selected, triplet] });
}

export const isSelected = (triplet) => settings.selected.includes(triplet);
