// Display settings (units and temperature), shared by the household via /hob/settings.
// A copy is kept in localStorage so pages draw straight away with the right units.

const KEY = 'hob-settings';
const DEFAULTS = { units: 'metric', temperature: 'c' };

function cached() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEFAULTS }; }
}

/** The current settings. Read it when drawing; don't keep a copy. */
export const prefs = cached();
const listeners = new Set();

function apply(next) {
  const changed = next.units !== prefs.units || next.temperature !== prefs.temperature;
  Object.assign(prefs, next);
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* private mode */ }
  if (changed) listeners.forEach((fn) => { try { fn(prefs); } catch (e) { console.error(e); } });
  return changed;
}

/** Fetch the household settings. Returns true if they differ from what was cached. */
export async function loadSettings() {
  try {
    const res = await fetch('/hob/settings');
    if (res.ok) return apply(await res.json());
  } catch { /* offline: keep the cached copy */ }
  return false;
}

export async function saveSettings(changes) {
  const res = await fetch('/hob/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(changes) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Couldn't save (${res.status}).`);
  apply(data);
  return data;
}

/** Call fn whenever the settings change; returns an unsubscribe function. */
export function onSettings(fn) { listeners.add(fn); return () => listeners.delete(fn); }
