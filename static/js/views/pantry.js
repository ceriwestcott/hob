import { api } from '../api.js';
import { store } from '../store.js';
import { esc } from '../format.js';
import { icon } from '../icons.js';
import { $, toast, confirmDialog, PAGE_MD, H1 } from '../ui.js';
import { setTitle } from '../app.js';
import { recipeImg } from './home.js';

const QUICK = 18;

/** Split "eggs, rice, tinned tomatoes" into separate things. */
function splitNames(text) {
  return text.split(/\s*[,;\n]\s*/).map((s) => s.trim()).filter(Boolean);
}

export async function pantryView(view, { isCurrent }) {
  setTitle('Pantry');
  view.innerHTML = `<div class="${PAGE_MD}"><div class="skel h-10 w-40"></div><div class="skel mt-6 h-11"></div><div class="skel mt-6 h-24"></div><div class="skel mt-8 h-64"></div></div>`;
  let [items0, recipes, foods] = await Promise.all([api.pantry(), store.recipes(), api.pantrySuggest().catch(() => [])]);
  if (!isCurrent()) return;
  const byId = new Map(recipes.map((r) => [r.id, r]));
  let items = items0;
  let scores = [];
  let showAll = false;

  view.innerHTML = `
  <div class="${PAGE_MD}">
    <header class="flex items-end justify-between gap-4">
      <h1 class="${H1}">Pantry <span class="ml-1 align-middle font-mono text-sm font-normal tracking-normal text-mute" id="count"></span></h1>
      <button class="btn small ghost hidden" id="clear">${icon('trash')}<span>Clear</span></button>
    </header>
    <p class="mt-2 max-w-[60ch] text-ink2">What you’ve already got. Recipes tick these for you and leave them off the shopping list.</p>
    <form class="mt-5 flex gap-2" id="add-form">
      <input id="new-item" list="pantry-foods" placeholder="e.g. eggs, rice, tinned tomatoes" autocomplete="off" aria-label="Add to your pantry" maxlength="300">
      <datalist id="pantry-foods"></datalist>
      <button class="btn primary !min-h-[44px] flex-none" aria-label="Add">${icon('plus')}<span class="max-sm:hidden">Add</span></button>
    </form>
    <ul class="mt-4 flex flex-wrap gap-1.5" id="items" aria-label="In your pantry"></ul>
    <div id="quick" class="mt-6"></div>

    <section class="mt-10 border-t border-ink pt-5">
      <h2 class="text-lg font-bold">What can I make?</h2>
      <div id="make" class="mt-1" aria-live="polite"></div>
    </section>
  </div>`;

  function drawItems() {
    $('#count', view).textContent = items.length || '';
    $('#clear', view).classList.toggle('hidden', !items.length);
    $('#items', view).innerHTML = items.length
      ? items.slice().sort((a, b) => a.name.localeCompare(b.name)).map((it) => `<li><span class="chip on !pr-1">${esc(it.name)}<button class="icon-btn !size-6 !min-h-0 text-markink" data-del="${esc(it.name)}" aria-label="Remove ${esc(it.name)}">${icon('x')}</button></span></li>`).join('')
      : '<li class="text-sm text-mute">Nothing yet. Add what’s in your cupboards, or tap some below.</li>';
    $('#pantry-foods', view).innerHTML = foods.map((f) => `<option value="${esc(f.name)}">`).join('');
    const quick = foods.slice(0, QUICK);
    $('#quick', view).innerHTML = quick.length ? `
      <h2 class="font-mono text-xs uppercase tracking-wider text-mute">Often in your recipes</h2>
      <div class="mt-2 flex flex-wrap gap-1.5">${quick.map((f) => `<button class="chip" data-add="${esc(f.name)}">${icon('plus')}${esc(f.name)} <span class="count">${f.recipes}</span></button>`).join('')}</div>` : '';
  }

  function row(s) {
    const r = byId.get(s.id);
    if (!r) return '';
    const total = s.have.length + s.missing.length;
    const need = s.missing.length
      ? `<span class="text-mute">Need</span> ${s.missing.map(esc).join(', ')}`
      : '<span class="badge">Got everything</span>';
    return `<li><a class="flex items-start gap-3 py-3 no-underline group" href="#/r/${encodeURIComponent(r.slug)}">
      ${recipeImg(r, 'tiny-original', 'thumb mt-0.5')}
      <span class="min-w-0 flex-1">
        <span class="flex items-baseline justify-between gap-3"><span class="font-semibold leading-snug group-hover:underline">${esc(r.name)}</span>
          <span class="flex-none font-mono text-xs text-mute">${s.have.length}/${total}</span></span>
        <span class="mt-0.5 block text-sm leading-snug">${need}</span>
        ${s.have.length ? `<span class="mt-0.5 block text-xs text-mute">Got ${s.have.map(esc).join(', ')}</span>` : ''}
      </span></a></li>`;
  }

  function group(title, list) {
    return list.length ? `<h3 class="mt-5 font-mono text-xs uppercase tracking-wider text-mute">${title} · ${list.length}</h3>
      <ul class="mt-1 divide-y divide-line border-y border-line">${list.map(row).join('')}</ul>` : '';
  }

  function drawMake() {
    const box = $('#make', view);
    if (!items.length) {
      box.innerHTML = '<p class="text-mute">Add a few things to your pantry and the recipes you can make will show here, closest first.</p>';
      return;
    }
    const usable = scores.filter((s) => byId.has(s.id) && s.have.length + s.missing.length > 0);
    usable.sort((a, b) => a.missing.length - b.missing.length || b.have.length - a.have.length || byId.get(a.id).name.localeCompare(byId.get(b.id).name));
    const ready = usable.filter((s) => !s.missing.length);
    const close = usable.filter((s) => s.missing.length && s.missing.length <= 3 && s.have.length);
    const rest = usable.filter((s) => !ready.includes(s) && !close.includes(s) && s.have.length);
    const html = group('Ready to cook', ready) + group('Missing a few things', close)
      + (rest.length ? (showAll ? group('Need more', rest) : `<p class="mt-5"><button class="linkish text-sm" id="show-all">Show ${rest.length} more that use something you’ve got</button></p>`) : '');
    box.innerHTML = (html || '<p class="mt-3 text-mute">None of your recipes use these yet.</p>')
      + '<p class="mt-5 text-xs text-mute">Salt, pepper, oil and water count as things you’ve got.</p>';
  }

  async function rescore() {
    try { scores = await api.pantryRecipes(); } catch (err) { toast(err.message, 'error'); }
    if (isCurrent()) drawMake();
  }

  async function change(body, okMsg) {
    try {
      items = await api.pantryChange(body);
      foods = await api.pantrySuggest().catch(() => foods);
      drawItems();
      if (okMsg) toast(okMsg);
      await rescore();
    } catch (err) { toast(err.message, 'error'); }
  }

  $('#add-form', view).addEventListener('submit', async (e) => {
    e.preventDefault();
    const inp = $('#new-item', view);
    const names = splitNames(inp.value);
    if (!names.length) return;
    inp.value = '';
    const before = items.length;
    await change({ add: names });
    const added = items.length - before;
    if (added < names.length) toast(added ? `Added ${added}; the rest were already there` : 'Already in your pantry');
    inp.focus();
  });

  view.addEventListener('click', async (e) => {
    const del = e.target.closest('[data-del]');
    if (del) { await change({ remove: [del.dataset.del] }); return; }
    const add = e.target.closest('[data-add]');
    if (add) { add.disabled = true; await change({ add: [add.dataset.add] }); return; }
    if (e.target.closest('#show-all')) { showAll = true; drawMake(); return; }
    if (e.target.closest('#clear')) {
      if (!(await confirmDialog('Clear the pantry?', `Remove all ${items.length} things from your pantry.`, 'Clear'))) return;
      await change({ clear: true });
    }
  });

  drawItems();
  drawMake();
  if (items.length) await rescore();
}
