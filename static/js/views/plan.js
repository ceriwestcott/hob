import { api } from '../api.js';
import { store } from '../store.js';
import { esc, isoDate, parseIso, mondayOf, addDays, DAY, MONTH } from '../format.js';
import { icon } from '../icons.js';
import { $, $$, openDialog, toast, PAGE, PAGE_MD, H1 } from '../ui.js';
import { setTitle, setQuery } from '../app.js';
import { recipeImg } from './home.js';

const TYPES = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Tea', side: 'Side', snack: 'Snack', dessert: 'Pudding', drink: 'Drink' };

export async function planView(view, { params, isCurrent }) {
  setTitle('Meal plan');
  let monday = mondayOf(params.week && /^\d{4}-\d{2}-\d{2}$/.test(params.week) ? parseIso(params.week) : new Date());
  view.innerHTML = `
  <div class="${PAGE_MD}">
    <header class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="${H1}">Meal plan</h1>
        <p class="mt-1 font-mono text-sm text-mute" id="range"></p>
      </div>
      <div class="flex items-center gap-1 rounded-[3px] border border-line">
        <button class="icon-btn" id="prev" aria-label="Previous week">${icon('back')}</button>
        <button class="btn small ghost" id="this">This week</button>
        <button class="icon-btn" id="next" aria-label="Next week">${icon('next')}</button>
      </div>
    </header>
    <ol class="days mt-6 divide-y divide-line border-y border-ink" id="days"></ol>
  </div>`;

  let entries = [];
  async function load() {
    const start = isoDate(monday), end = isoDate(addDays(monday, 6));
    const sunday = addDays(monday, 6);
    $('#range', view).textContent = `${monday.getDate()} ${MONTH[monday.getMonth()]} – ${sunday.getDate()} ${MONTH[sunday.getMonth()]} ${sunday.getFullYear()}`;
    $('#this', view).disabled = isoDate(mondayOf(new Date())) === start;
    setQuery({ week: isoDate(mondayOf(new Date())) === start ? '' : start });
    $('#days', view).classList.add('loading');
    entries = await api.plans(start, end);
    if (!isCurrent()) return;
    $('#days', view).classList.remove('loading');
    draw();
  }

  function draw() {
    const today = isoDate(new Date());
    $('#days', view).innerHTML = Array.from({ length: 7 }, (_, i) => {
      const d = addDays(monday, i), iso = isoDate(d);
      const mine = entries.filter((e) => e.date === iso);
      return `<li class="day grid grid-cols-[4.5rem_minmax(0,1fr)] gap-3 px-1 py-3 sm:grid-cols-[7rem_minmax(0,1fr)] ${iso === today ? 'today' : ''} ${iso < today ? 'past' : ''}">
        <div class="pt-1.5">
          <div class="font-semibold leading-tight">${DAY[d.getDay()].slice(0, 3)}<span class="max-sm:hidden">${DAY[d.getDay()].slice(3)}</span></div>
          <div class="font-mono text-xs text-mute">${d.getDate()} ${MONTH[d.getMonth()]}</div>
          ${iso === today ? '<span class="badge mt-1">Today</span>' : ''}
        </div>
        <ul class="flex flex-col gap-1">
          ${mine.map((e) => `<li class="flex items-center gap-2">
            ${e.recipe ? `<a class="flex min-w-0 flex-1 items-center gap-3 rounded-[3px] py-1 no-underline hover:underline" href="#/r/${encodeURIComponent(e.recipe.slug)}">${recipeImg(e.recipe, 'tiny-original', 'thumb')}<span class="truncate font-medium">${esc(e.recipe.name)}</span></a>`
              : `<span class="flex min-w-0 flex-1 items-center gap-3 py-1"><span class="thumb ph">${icon('text')}</span><span class="truncate italic text-ink2">${esc(e.title || e.text || 'Note')}</span></span>`}
            ${e.entryType && e.entryType !== 'dinner' ? `<span class="badge soft">${esc(TYPES[e.entryType] || e.entryType)}</span>` : ''}
            <button class="icon-btn small" data-del="${e.id}" aria-label="Remove">${icon('x')}</button></li>`).join('')}
          <li><button class="inline-flex items-center gap-1.5 border-0 bg-transparent px-0 py-1.5 text-sm text-mute cursor-pointer hover:text-ink" data-add="${iso}">${icon('plus')}<span>Add</span></button></li>
        </ul></li>`;
    }).join('');
  }

  async function addFor(iso) {
    const recipes = await store.recipes();
    let chosen = null;
    const d = parseIso(iso);
    await openDialog({
      title: `${DAY[d.getDay()]} ${d.getDate()} ${MONTH[d.getMonth()]}`,
      wide: true,
      body: `
        <div class="relative flex items-center"><span class="pointer-events-none absolute left-3 text-mute">${icon('search')}</span><input id="pick-q" type="search" class="!pl-10" placeholder="Find a recipe" autocomplete="off"></div>
        <ul class="mt-2 max-h-[40vh] divide-y divide-line overflow-y-auto" id="pick-list"></ul>
        <p class="mt-4 border-t border-line pt-4 font-mono text-xs uppercase tracking-wider text-mute">Or just a note</p>
        <div class="mt-2 flex gap-2 max-sm:flex-wrap"><input id="pick-note" placeholder="e.g. Takeaway, leftovers" maxlength="80" data-enter>
          <select id="pick-type" aria-label="Meal" class="!w-auto flex-none">${Object.entries(TYPES).map(([k, v]) => `<option value="${k}" ${k === 'dinner' ? 'selected' : ''}>${v}</option>`).join('')}</select>
          <button type="button" class="btn !min-h-[44px] flex-none" id="pick-add-note">Add</button></div>`,
      onOpen(dlg, close) {
        const list = $('#pick-list', dlg), q = $('#pick-q', dlg);
        const drawList = () => {
          const words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
          const hits = recipes.filter((r) => words.every((w) => r.name.toLowerCase().includes(w)));
          list.innerHTML = hits.map((r) => `<li><button type="button" class="pick-r flex w-full items-center gap-3 border-0 bg-transparent px-1 py-2 text-left cursor-pointer hover:bg-wash" data-id="${r.id}">${recipeImg(r, 'tiny-original', 'thumb')}<span class="font-medium">${esc(r.name)}</span></button></li>`).join('')
            || '<li class="py-3 text-sm text-mute">No recipes match.</li>';
        };
        q.addEventListener('input', drawList);
        drawList();
        setTimeout(() => q.focus(), 50);
        dlg.addEventListener('click', (e) => {
          const b = e.target.closest('.pick-r');
          if (b) { chosen = { recipeId: b.dataset.id, entryType: $('#pick-type', dlg).value }; close('ok'); }
          if (e.target.closest('#pick-add-note')) {
            const t = $('#pick-note', dlg).value.trim();
            if (t) { chosen = { title: t, entryType: $('#pick-type', dlg).value }; close('ok'); }
          }
        });
        $('#pick-note', dlg).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#pick-add-note', dlg).click(); } });
      },
    });
    if (!chosen) return;
    try {
      await api.addPlan({ date: iso, entryType: chosen.entryType || 'dinner', recipeId: chosen.recipeId || null, title: chosen.title || '', text: '' });
      await load();
    } catch (e) { toast(e.message, 'error'); }
  }

  view.addEventListener('click', async (e) => {
    if (e.target.closest('#prev')) { monday = addDays(monday, -7); load(); }
    else if (e.target.closest('#next')) { monday = addDays(monday, 7); load(); }
    else if (e.target.closest('#this')) { monday = mondayOf(new Date()); load(); }
    const add = e.target.closest('[data-add]');
    if (add) addFor(add.dataset.add);
    const del = e.target.closest('[data-del]');
    if (del) {
      del.disabled = true;
      try { await api.deletePlan(del.dataset.del); entries = entries.filter((x) => String(x.id) !== del.dataset.del); draw(); }
      catch (err) { del.disabled = false; toast(err.message, 'error'); }
    }
  });
  await load();
}
