import { api, imageUrl } from '../api.js';
import { store } from '../store.js';
import { esc, shortTime, fmtNum } from '../format.js';
import { icon } from '../icons.js';
import { $, $$, debounce, PAGE, H1 } from '../ui.js';
import { setQuery, setTitle, go } from '../app.js';

const GRID = 'grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 lg:grid-cols-4 sm:gap-x-6 sm:gap-y-9';
const SORTS = { new: 'Newest', az: 'A–Z', quick: 'Quickest' };

function initials(name) {
  const words = (name || '?').replace(/[^\p{L}\p{N}\s]/gu, '').trim().split(/\s+/).filter(Boolean);
  return esc(((words[0] || '?')[0] + (words[1] ? words[1][0] : '')).toUpperCase());
}

export function placeholder(r, cls = '') {
  return `<div class="ph ${cls}"><span>${initials(r.name)}</span></div>`;
}

export function recipeImg(r, size, cls = '', eager = false) {
  const src = imageUrl(r, size);
  if (!src) return placeholder(r, cls);
  return `<img class="${cls}" src="${src}" alt="" ${eager ? '' : 'loading="lazy"'} decoding="async" data-ph="${initials(r.name)}">`;
}

function seconds(r) {
  const t = (r.totalTimeSeconds || 0) || ((r.prepTimeSeconds || 0) + (r.performTimeSeconds || 0));
  if (t) return t;
  const m = /(\d+)\s*(?:hr|hour)/i.exec(r.totalTime || ''), n = /(\d+)\s*min/i.exec(r.totalTime || '');
  return m || n ? (m ? +m[1] * 3600 : 0) + (n ? +n[1] * 60 : 0) : Infinity;
}

function card(r) {
  const meta = [shortTime(r), r.recipeServings ? `serves ${fmtNum(r.recipeServings)}` : ''].filter(Boolean);
  return `<a class="card group block no-underline" href="#/r/${encodeURIComponent(r.slug)}">
    <div class="aspect-[4/3] overflow-hidden rounded-[3px] bg-wash">${recipeImg(r, 'min-original', 'size-full object-cover')}</div>
    <h3 class="mt-2.5 text-[15px] font-semibold leading-snug sm:text-base">${esc(r.name)}</h3>
    ${meta.length ? `<p class="mt-1 font-mono text-xs text-mute">${meta.map(esc).join(' · ')}</p>` : ''}
  </a>`;
}

export async function homeView(view, { params, isCurrent }) {
  setTitle('');
  view.innerHTML = `<div class="${PAGE}"><div class="skel mb-6 h-10 w-48"></div><div class="skel mb-8 h-11"></div><div class="${GRID}">${'<div><div class="skel aspect-[4/3]"></div><div class="skel mt-3 h-4 w-3/4"></div></div>'.repeat(8)}</div></div>`;
  const recipes = await store.recipes(true);
  if (!isCurrent()) return;

  const state = { q: params.q || '', cat: params.cat || '', tag: params.tag || '', sort: SORTS[params.sort] ? params.sort : (localStorage.getItem('hob-sort') || 'new') };
  let serverHits = new Set();
  let serverQ = '';

  const catCounts = new Map();
  for (const r of recipes) for (const c of r.recipeCategory || []) catCounts.set(c.name, (catCounts.get(c.name) || 0) + 1);
  const cats = [...catCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

  view.innerHTML = `
  <div class="${PAGE}">
    <header class="flex items-end justify-between gap-4">
      <h1 class="${H1}">Recipes <span class="ml-1 align-middle font-mono text-sm font-normal tracking-normal text-mute">${recipes.length}</span></h1>
      <div class="flex gap-2">
        <button class="btn small ghost" id="surprise" title="Pick a random recipe">${icon('shuffle')}<span class="max-sm:hidden">Random</span></button>
      </div>
    </header>
    <div class="searchbar relative mt-5 flex items-center">
      <span class="pointer-events-none absolute left-3 text-mute">${icon('search')}</span>
      <input id="search" type="search" class="!pl-10 !text-base" placeholder="Search by name, ingredient or tag" value="${esc(state.q)}" autocomplete="off" aria-label="Search recipes">
      <kbd class="hint absolute right-3 rounded-[2px] border border-line2 px-1.5 font-mono text-xs text-mute">/</kbd>
    </div>
    <div class="mt-4 flex items-center gap-3 border-b border-line pb-4">
      <div class="no-scrollbar -my-1 flex flex-1 gap-1.5 overflow-x-auto py-1" role="tablist" aria-label="Categories">
        <button class="chip" data-cat="">All</button>
        ${cats.map(([c, n]) => `<button class="chip" data-cat="${esc(c)}">${esc(c)} <span class="count">${n}</span></button>`).join('')}
      </div>
      <select id="sort" aria-label="Sort" class="!min-h-[34px] !w-auto flex-none !py-1 !pl-2.5 text-sm">
        ${Object.entries(SORTS).map(([k, v]) => `<option value="${k}" ${k === state.sort ? 'selected' : ''}>${v}</option>`).join('')}
      </select>
    </div>
    <div id="active-tag" class="empty:hidden mt-4"></div>
    <div id="results" class="${GRID} mt-6" aria-live="polite"></div>
  </div>`;

  const grid = $('#results', view);

  function filtered() {
    const words = state.q.toLowerCase().split(/\s+/).filter(Boolean);
    let list = recipes.filter((r) => {
      if (state.cat && !(r.recipeCategory || []).some((c) => c.name === state.cat)) return false;
      if (state.tag && !(r.tags || []).some((t) => t.name === state.tag)) return false;
      if (!words.length) return true;
      const hay = [r.name, r.description, ...(r.tags || []).map((t) => t.name), ...(r.recipeCategory || []).map((c) => c.name)].join(' ').toLowerCase();
      return words.every((w) => hay.includes(w)) || (serverQ === state.q && serverHits.has(r.id));
    });
    if (state.sort === 'az') list = [...list].sort((a, b) => a.name.localeCompare(b.name));
    else if (state.sort === 'quick') list = [...list].sort((a, b) => seconds(a) - seconds(b));
    return list;
  }

  function draw() {
    $$('.chip[data-cat]', view).forEach((b) => b.classList.toggle('on', b.dataset.cat === state.cat));
    $('#active-tag', view).innerHTML = state.tag
      ? `<button class="chip on" id="clear-tag">Tag: ${esc(state.tag)} ${icon('x')}</button>` : '';
    const list = filtered();
    if (!recipes.length) {
      grid.innerHTML = `<div class="col-span-full py-16"><h2 class="text-lg font-semibold">No recipes yet</h2><p class="mt-1 text-mute">Add one from a website, a TikTok, or type it in.</p><p class="mt-4"><a class="btn primary" href="#/add">${icon('plus')}<span>Add a recipe</span></a></p></div>`;
    } else if (!list.length) {
      grid.innerHTML = `<div class="col-span-full py-16"><h2 class="text-lg font-semibold">Nothing matches</h2><p class="mt-1 text-mute">Try fewer words, or <button class="linkish" id="reset">clear the filters</button>.</p></div>`;
    } else {
      grid.innerHTML = list.map(card).join('');
    }
    setQuery({ q: state.q, cat: state.cat, tag: state.tag, sort: state.sort === 'new' ? '' : state.sort });
  }

  const askServer = debounce(async (q) => {
    if (q.trim().length < 3) return;
    try {
      const hits = await api.search(q.trim());
      if (q !== state.q) return;
      serverHits = new Set(hits);
      serverQ = q;
      draw();
    } catch { /* local results still show */ }
  }, 300);

  $('#search', view).addEventListener('input', (e) => { state.q = e.target.value; draw(); askServer(state.q); });
  view.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip[data-cat]');
    if (chip) { state.cat = chip.dataset.cat; draw(); return; }
    if (e.target.closest('#clear-tag')) { state.tag = ''; draw(); return; }
    if (e.target.closest('#reset')) { state.q = ''; state.cat = ''; state.tag = ''; $('#search', view).value = ''; draw(); return; }
    if (e.target.closest('#surprise')) {
      const list = filtered().length ? filtered() : recipes;
      if (list.length) go(`/r/${encodeURIComponent(list[Math.floor(Math.random() * list.length)].slug)}`);
    }
  });
  $('#sort', view).addEventListener('change', (e) => { state.sort = e.target.value; localStorage.setItem('hob-sort', state.sort); draw(); });
  draw();
  if (state.q) askServer(state.q);
}
