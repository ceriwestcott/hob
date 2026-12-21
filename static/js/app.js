import { $, $$, toast, PAGE } from './ui.js';
import { esc } from './format.js';
import { homeView } from './views/home.js';
import { recipeView } from './views/recipe.js';
import { editorView } from './views/editor.js';
import { addView } from './views/add.js';
import { planView } from './views/plan.js';
import { listView } from './views/list.js';
import { pantryView } from './views/pantry.js';
import { settingsView } from './views/settings.js';
import { loadSettings } from './settings.js';
import { api } from './api.js';
import { showLogin } from './views/login.js';

const routes = [
  [/^\/$/, homeView, 'recipes'],
  [/^\/r\/([^/]+)$/, recipeView, 'recipes'],
  [/^\/r\/([^/]+)\/edit$/, editorView, 'recipes'],
  [/^\/new$/, editorView, 'add'],
  [/^\/add$/, addView, 'add'],
  [/^\/plan$/, planView, 'plan'],
  [/^\/list$/, listView, 'list'],
  [/^\/pantry$/, pantryView, 'pantry'],
  [/^\/settings$/, settingsView, 'settings'],
];

let leaveGuard = null;
/** The signed-in person: { id, username, fullName, admin, household, ... } */
export let me = null;
let current = '';
let cleanup = null;
let token = 0;

/** A view can block navigation (e.g. unsaved edits): fn returns true when it's fine to leave. */
export function setLeaveGuard(fn) { leaveGuard = fn; }

export function go(hash, { replace = false } = {}) {
  const target = hash.startsWith('#') ? hash : `#${hash}`;
  if (replace) { history.replaceState(null, '', target); route(); } else location.hash = target;
}

/** Update the query part of the current URL without re-rendering (filters, week, etc.). */
export function setQuery(params) {
  const [path] = (location.hash.slice(1) || '/').split('?');
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null)).toString();
  const hash = `#${path}${qs ? `?${qs}` : ''}`;
  history.replaceState(null, '', hash);
  current = hash;
}

export function setTitle(t) { document.title = t ? `${t} · Hob` : 'Hob'; }

async function route() {
  if (!me) return;
  const hash = location.hash || '#/';
  if (leaveGuard && hash !== current && !leaveGuard()) {
    history.replaceState(null, '', current);
    return;
  }
  leaveGuard = null;
  const prevPath = (current.slice(1) || '/').split('?')[0];
  current = hash;
  const [path, qs] = (hash.slice(1) || '/').split('?');
  const params = Object.fromEntries(new URLSearchParams(qs || ''));
  let match = null;
  for (const [rx, view, nav] of routes) {
    const m = rx.exec(path);
    if (m) { match = { view, nav, args: m.slice(1).map(decodeURIComponent) }; break; }
  }
  if (typeof cleanup === 'function') { try { cleanup(); } catch { /* ignore */ } }
  cleanup = null;
  // Each page gets a fresh container so listeners from the previous page can't linger.
  const old = $('#view');
  const viewEl = old.cloneNode(false);
  old.replaceWith(viewEl);
  if (!match) {
    viewEl.innerHTML = `<div class="${PAGE}"><h1 class="text-xl font-semibold">Not found</h1><p class="mt-2"><a class="linkish" href="#/">Back to recipes</a></p></div>`;
    return;
  }
  $$('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === match.nav));
  if (path !== prevPath) window.scrollTo(0, 0);
  const my = ++token;
  try {
    cleanup = await match.view(viewEl, { args: match.args, params, isCurrent: () => my === token, path });
  } catch (e) {
    console.error(e);
    if (my !== token) return;
    viewEl.innerHTML = `<div class="${PAGE}"><h1 class="text-xl font-semibold">That didn't load</h1><p class="mt-2 text-mute">${esc(e.message || e)}</p><p class="mt-4"><button class="btn" onclick="location.reload()">Try again</button></p></div>`;
  }
}

// A missing photo turns into the plain initials tile.
document.addEventListener('error', (e) => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement) || img.dataset.ph == null) return;
  const ph = document.createElement('div');
  ph.className = `ph ${img.className}`;
  const span = document.createElement('span');
  span.textContent = img.dataset.ph;
  ph.appendChild(span);
  img.replaceWith(ph);
}, true);

window.addEventListener('hashchange', route);
window.addEventListener('beforeunload', (e) => {
  if (leaveGuard && !leaveGuard(true)) { e.preventDefault(); e.returnValue = ''; }
});
window.addEventListener('unhandledrejection', (e) => {
  const msg = e.reason && e.reason.message;
  if (msg) toast(msg, 'error');
});

document.addEventListener('keydown', (e) => {
  if (e.key === '/' && !e.target.closest('input, textarea, [contenteditable]')) {
    const s = $('#search');
    if (s) { e.preventDefault(); s.focus(); }
  }
});

async function signIn(message) {
  me = null;
  current = '';
  me = await showLogin(message);
  await loadSettings();
  route();
}

// Any request that finds the session gone (signed out elsewhere, or expired) brings back the sign-in form.
window.addEventListener('hob:signed-out', () => {
  if (me) signIn('You’ve been signed out. Sign in again to carry on.');
});

export async function signOut() {
  me = null; // stop drawing pages while we leave
  try { await api.logout(); } catch { /* signed out anyway */ }
  sessionStorage.clear();
  location.hash = '#/';
  location.reload();
}

(async function boot() {
  try {
    me = (await api.me()).user;
  } catch (e) {
    if (e.status === 401) return signIn();
    // Hob or Mealie unreachable: show the error page instead of a sign-in form that can't work.
    $('#view').innerHTML = `<div class="${PAGE}"><h1 class="text-xl font-semibold">Can’t reach Hob</h1><p class="mt-2 text-mute">${esc(e.message || e)}</p><p class="mt-4"><button class="btn" onclick="location.reload()">Try again</button></p></div>`;
    return;
  }
  route();
  // Units are shared by the household: if another device changed them, redraw (unless mid-edit).
  loadSettings().then((changed) => { if (changed && !leaveGuard) route(); });
})();
