import { api } from '../api.js';
import { store, sessionSet } from '../store.js';
import { esc, fmtNum, ingredientHTML, ingredientParts, timeText, nutritionRows, isoDate, addDays, DAY, MONTH } from '../format.js';
import { icon } from '../icons.js';
import { $, $$, openDialog, toast, busy, PAGE } from '../ui.js';
import { setTitle } from '../app.js';
import { recipeImg } from './home.js';
import { openCook } from '../cook.js';
import { exportDialog, saveBlob } from '../export.js';
import { prefs, saveSettings } from '../settings.js';
import { unitsText } from '../units.js';

const STAPLES = /^(salt|sea salt|black pepper|ground black pepper|water|oil|olive oil|extra virgin olive oil|vegetable oil|sunflower oil|rapeseed oil|cooking spray)$/i;
const MULTIPLIERS = [0.5, 1, 1.5, 2, 3, 4];

function sourceLabel(url) {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, '');
    if (/tiktok\.com$/.test(host)) {
      const m = /\/@([^/]+)/.exec(u.pathname);
      return m ? `@${m[1]} on TikTok` : 'TikTok';
    }
    return host;
  } catch { return ''; }
}

export async function recipeView(view, { args, isCurrent }) {
  view.innerHTML = `<div class="${PAGE}"><div class="skel h-4 w-24"></div><div class="mt-6 grid gap-8 lg:grid-cols-[1fr_440px]"><div><div class="skel h-10 w-3/4"></div><div class="skel mt-4 h-20"></div></div><div class="skel aspect-[4/3]"></div></div></div>`;
  const [r, inPantry] = await Promise.all([api.recipe(args[0]), api.pantryForRecipe(args[0]).catch(() => null)]);
  if (!isCurrent()) return;
  setTitle(r.name);

  const base = r.recipeServings || 0;
  const state = { servings: base || 1, mult: 1 };
  const factor = () => (base ? state.servings / base : state.mult);
  const ticks = sessionSet(`hob-ticks-${r.id}`);
  const done = sessionSet(`hob-done-${r.id}`);
  // Things in the pantry: shown as such, and ticked the first time the recipe is opened this session.
  const pantryHit = new Map(Object.entries((inPantry && inPantry.by) || {}).map(([i, n]) => [+i, n]));
  // Each pantry match is ticked once; if you untick it (ran out?), it stays unticked.
  const seen = sessionSet(`hob-pantry-seen-${r.id}`);
  for (const i of pantryHit.keys()) if (!seen.has(i)) { seen.add(i); ticks.add(i); }
  const ings = r.recipeIngredient || [];
  const steps = r.recipeInstructions || [];
  const times = [['Prep', timeText(r, 'prepTime')], ['Cook', timeText(r, 'performTime')], ['Total', timeText(r, 'totalTime')]].filter(([, v]) => v);
  const nutrition = nutritionRows(r.nutrition);
  const src = r.orgURL ? sourceLabel(r.orgURL) : '';
  const cats = r.recipeCategory || [];
  const tags = r.tags || [];

  view.innerHTML = `
  <article class="${PAGE}">
    <a class="inline-flex items-center gap-1 text-sm text-mute no-underline hover:text-ink" href="#/">${icon('back')}<span>Recipes</span></a>
    <section class="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_440px] lg:gap-12">
      <div class="lg:order-2">${recipeImg(r, 'original', 'aspect-[4/3] w-full rounded-[3px] object-cover', true)}</div>
      <div class="min-w-0 lg:order-1 lg:pt-2">
        ${cats.length ? `<p class="font-mono text-xs uppercase tracking-wider text-mute">${cats.map((c) => esc(c.name)).join(' / ')}</p>` : ''}
        <h1 class="mt-2 text-[30px] font-bold leading-[1.1] tracking-tight text-balance sm:text-[40px]">${esc(r.name)}</h1>
        ${r.description ? `<p class="r-desc mt-4 max-w-[60ch] text-[17px] leading-relaxed text-ink2" id="desc">${esc(unitsText(r.description))}</p><button class="linkish mt-1 text-sm hidden" id="more">Read more</button>` : ''}
        ${times.length || base ? `<dl class="mt-6 grid grid-flow-col auto-cols-fr border-y border-line sm:flex sm:flex-wrap">
          ${times.map(([k, v]) => { const m = /^(.*?)\s*\((.+)\)\s*$/.exec(v); return `<div class="border-r border-line py-3 pr-3 mr-3 sm:pr-5 sm:mr-5 last:mr-0 last:border-0"><dt class="font-mono text-[11px] uppercase tracking-wider text-mute">${k}</dt><dd class="mt-0.5 font-medium">${m ? `${esc(m[1])} <small class="block text-xs leading-tight text-mute sm:inline">${esc(m[2])}</small>` : esc(v)}</dd></div>`; }).join('')}
          ${base ? `<div class="py-3"><dt class="font-mono text-[11px] uppercase tracking-wider text-mute">Serves</dt><dd class="mt-0.5 font-medium">${fmtNum(base)}</dd></div>` : ''}
        </dl>` : ''}
        <div class="mt-6 flex flex-wrap gap-2 max-sm:gap-1.5">
          ${steps.length ? `<button class="btn primary big max-sm:flex-1 max-sm:px-3" id="cook">${icon('flame')}<span class="max-[379px]:hidden">Start cooking</span><span class="min-[380px]:hidden">Cook</span></button>` : ''}
          <button class="btn big max-sm:w-11 max-sm:px-0" id="shop" title="Add to shopping">${icon('bag')}<span class="max-sm:hidden">Add to shopping</span></button>
          <button class="btn big max-sm:w-11 max-sm:px-0" id="plan" title="Plan">${icon('calendar')}<span class="max-sm:hidden">Plan</span></button>
          <button class="btn big icon-only" id="pdf" title="Download as PDF" aria-label="Download as PDF">${icon('pdf')}</button>
          <a class="btn big icon-only" href="#/r/${encodeURIComponent(r.slug)}/edit" title="Edit recipe" aria-label="Edit recipe">${icon('edit')}</a>
        </div>
        ${src ? `<a class="mt-4 inline-flex items-center gap-1.5 text-sm text-mute no-underline hover:text-ink hover:underline" href="${esc(r.orgURL)}" target="_blank" rel="noopener noreferrer">${icon('external')}<span>${esc(src)}</span></a>` : ''}
      </div>
    </section>

    <section class="mt-10 grid gap-10 border-t border-ink pt-6 lg:mt-14 lg:grid-cols-[360px_minmax(0,1fr)] lg:gap-14">
      <aside class="lg:sticky lg:top-20 lg:self-start">
        <div class="flex items-center justify-between gap-3">
          <h2 class="text-lg font-bold">Ingredients</h2>
          <div class="flex items-center rounded-[3px] border border-line" aria-label="Servings">
            <button class="icon-btn small" id="less" aria-label="Fewer">${icon('minus')}</button>
            <span id="serv" class="min-w-[5.5rem] text-center font-mono text-sm" aria-live="polite"></span>
            <button class="icon-btn small" id="more-serv" aria-label="More">${icon('plus')}</button>
          </div>
        </div>
        <div class="mt-3 inline-flex rounded-[3px] border border-line p-0.5 font-mono text-xs" role="group" aria-label="Units">
          ${[['metric', 'Metric'], ['imperial', 'Imperial']].map(([k, v]) => `<button type="button" class="units-btn cursor-pointer rounded-[2px] px-2.5 py-1 text-mute hover:text-ink aria-pressed:bg-mark aria-pressed:text-markink" data-units="${k}" aria-pressed="${prefs.units === k}">${v}</button>`).join('')}
        </div>
        <p class="mt-2 text-sm text-mute">Tick what you’ve already got.${pantryHit.size ? ' Things in your <a class="linkish" href="#/pantry">pantry</a> are ticked for you.' : ''}</p>
        <ul class="mt-3 divide-y divide-line border-y border-line" id="ings"></ul>
        <div class="mt-3 flex items-center justify-between gap-3">
          <button class="btn small ghost -ml-2.5" id="export">${icon('text')}<span>Export what I need</span></button>
          <button class="linkish text-sm hidden" id="untick">Untick all</button>
        </div>
      </aside>

      <div class="min-w-0">
        <h2 class="text-lg font-bold">Method</h2>
        ${steps.length ? `<ol class="mt-1 max-w-[68ch] divide-y divide-line" id="steps">
          ${steps.map((s, i) => `${s.title ? `<li class="step-title" aria-hidden="true">${esc(s.title)}</li>` : ''}
            <li class="step ${done.has(i) ? 'done' : ''}" data-i="${i}"><button class="step-btn" aria-pressed="${done.has(i)}">
              <span class="step-n">${String(i + 1).padStart(2, '0')}</span><span class="step-t">${esc(unitsText(s.text))}</span></button></li>`).join('')}
        </ol><p class="mt-2 text-sm text-mute">Tap a step to mark it done.</p>` : `<p class="mt-2 text-mute">No method yet. <a class="linkish" href="#/r/${encodeURIComponent(r.slug)}/edit">Add the steps</a>.</p>`}

        ${(r.notes || []).length ? `<div class="mt-8 max-w-[68ch] border-l-[3px] border-mark bg-wash px-4 py-3"><h3 class="font-mono text-xs uppercase tracking-wider text-mute">Notes</h3><div id="notes">${notesHTML()}</div></div>` : ''}

        ${nutrition.length ? `<details class="group mt-8 max-w-[68ch] border-y border-line"><summary class="flex cursor-pointer list-none items-center justify-between py-3 font-semibold [&::-webkit-details-marker]:hidden">Nutrition <span class="font-mono text-xs font-normal text-mute">per serving <span class="group-open:hidden">+</span><span class="hidden group-open:inline">−</span></span></summary>
          <dl class="grid grid-cols-2 gap-x-6 pb-3 sm:grid-cols-3">${nutrition.map(([k, v]) => `<div class="flex justify-between gap-3 border-t border-line py-1.5 text-sm"><dt class="text-mute">${k}</dt><dd class="font-mono">${esc(v)}</dd></div>`).join('')}</dl></details>` : ''}

        ${tags.length ? `<div class="mt-8 flex flex-wrap gap-1.5">${tags.map((t) => `<a class="chip" href="#/?tag=${encodeURIComponent(t.name)}">#${esc(t.name)}</a>`).join('')}</div>` : ''}
      </div>
    </section>
  </article>`;

  function notesHTML() {
    return (r.notes || []).map((n) => `<p class="mt-2">${n.title ? `<strong>${esc(n.title)}.</strong> ` : ''}${esc(unitsText(n.text))}</p>`).join('');
  }

  /** After a units change: redraw every amount, temperature and size on the page. */
  function redrawUnits() {
    $$('.units-btn', view).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.units === prefs.units)));
    const d = $('#desc', view);
    if (d) d.textContent = unitsText(r.description);
    $$('.step', view).forEach((li) => { $('.step-t', li).textContent = unitsText(steps[+li.dataset.i].text); });
    const n = $('#notes', view);
    if (n) n.innerHTML = notesHTML();
    drawIngredients();
  }

  // description "read more"
  const desc = $('#desc', view);
  if (desc && desc.scrollHeight > desc.clientHeight + 4) {
    $('#more', view).classList.remove('hidden');
    $('#more', view).addEventListener('click', (e) => { desc.classList.add('open'); e.target.remove(); });
  }

  function servLabel() {
    return base ? `serves <strong>${fmtNum(state.servings)}</strong>` : `<strong>×${fmtNum(state.mult)}</strong>`;
  }

  function drawIngredients() {
    $('#serv', view).innerHTML = servLabel();
    const f = factor();
    $('#ings', view).innerHTML = ings.map((ing, i) => {
      const p = ingredientParts(ing, f);
      if (!p.plain) return '';
      const title = ing.title ? `<li class="ing-title">${esc(ing.title)}</li>` : '';
      return `${title}<li><label class="ing ${ticks.has(i) ? 'got' : ''}">
        <input type="checkbox" data-i="${i}" ${ticks.has(i) ? 'checked' : ''}><span class="box">${icon('check')}</span>
        <span class="ing-text">${ingredientHTML(ing, f)}${pantryHit.has(i) ? '<span class="from">in your pantry</span>' : ''}</span></label></li>`;
    }).join('') || '<li class="py-3 text-mute">No ingredients yet.</li>';
    $('#untick', view).classList.toggle('hidden', !ticks.size);
  }

  function needed() {
    const f = factor();
    return ings.map((ing, i) => ({ ing, i, text: ingredientParts(ing, f).plain })).filter((x) => x.text && !ticks.has(x.i));
  }

  view.addEventListener('change', (e) => {
    const cb = e.target.closest('.ing input[type=checkbox]');
    if (!cb) return;
    ticks.toggle(+cb.dataset.i);
    cb.closest('.ing').classList.toggle('got', cb.checked);
    $('#untick', view).classList.toggle('hidden', !ticks.size);
  });

  view.addEventListener('click', async (e) => {
    const t = e.target;
    if (t.closest('#less')) {
      if (base) state.servings = Math.max(1, state.servings - 1);
      else state.mult = MULTIPLIERS[Math.max(0, MULTIPLIERS.indexOf(state.mult) - 1)];
      drawIngredients();
    } else if (t.closest('#more-serv')) {
      if (base) state.servings = Math.min(99, state.servings + 1);
      else state.mult = MULTIPLIERS[Math.min(MULTIPLIERS.length - 1, MULTIPLIERS.indexOf(state.mult) + 1)];
      drawIngredients();
    } else if (t.closest('#untick')) {
      ticks.clear();
      drawIngredients();
    } else if (t.closest('.step-btn')) {
      const li = t.closest('.step');
      const on = done.toggle(+li.dataset.i);
      li.classList.toggle('done', on);
      li.querySelector('.step-btn').setAttribute('aria-pressed', on);
    } else if (t.closest('#cook')) {
      openCook(r, factor(), ticks);
    } else if (t.closest('#export')) {
      const list = needed();
      if (!list.length) { toast('You’ve ticked everything, so there’s nothing left to buy.'); return; }
      const serves = base ? ` (serves ${fmtNum(state.servings)})` : (state.mult !== 1 ? ` (×${fmtNum(state.mult)})` : '');
      exportDialog({ title: 'What you need', heading: `${r.name}${serves}`, subheading: 'What you need', lines: list.map((x) => x.text), filename: `${r.slug}-shopping.txt` });
    } else if (t.closest('.units-btn')) {
      const units = t.closest('.units-btn').dataset.units;
      if (units === prefs.units) return;
      try { await saveSettings({ units, temperature: units === 'imperial' ? 'f' : 'c' }); redrawUnits(); }
      catch (err) { toast(err.message, 'error'); }
    } else if (t.closest('#pdf')) {
      const b = t.closest('#pdf');
      busy(b, true);
      try { saveBlob(`${r.slug}.pdf`, await api.recipePdf(pdfDoc())); toast('PDF saved'); }
      catch (err) { toast(err.message, 'error'); }
      busy(b, false);
    } else if (t.closest('#shop')) {
      shoppingDialog();
    } else if (t.closest('#plan')) {
      planDialog();
    }
  });

  /** What the PDF shows: the recipe as on screen, with amounts for the chosen servings. */
  function pdfDoc() {
    const f = factor();
    const ingredients = [];
    for (const ing of ings) {
      const p = ingredientParts(ing, f);
      if (p.title) ingredients.push({ title: p.title });
      if (!p.plain) continue;
      ingredients.push(p.head ? { amount: [p.qty, p.unit].filter(Boolean).join(' '), food: p.food, note: p.note } : { note: p.note });
    }
    const meta = times.slice();
    if (base) meta.push(['Serves', fmtNum(state.servings)]);
    const changed = base ? state.servings !== base : state.mult !== 1;
    return {
      id: r.image ? r.id : null, slug: r.slug, name: r.name, description: unitsText(r.description || ''),
      categories: cats.map((c) => c.name), meta,
      servesNote: changed ? (base ? `Scaled for ${fmtNum(state.servings)} (recipe serves ${fmtNum(base)})` : `Scaled ×${fmtNum(state.mult)}`) : '',
      ingredients, steps: steps.map((s) => ({ title: s.title || '', text: unitsText(s.text || '') })),
      notes: (r.notes || []).map((n) => ({ title: n.title || '', text: unitsText(n.text || '') })),
      nutrition, tags: tags.map((x) => x.name), source: r.orgURL ? { label: src, url: r.orgURL } : null,
    };
  }

  async function shoppingDialog() {
    const f = factor();
    const rows = ings.map((ing, i) => ({ ing, i, text: ingredientParts(ing, f).plain })).filter((x) => x.text);
    if (!rows.length) { toast('This recipe has no ingredients to add.'); return; }
    const preset = (x) => !ticks.has(x.i) && !STAPLES.test(((x.ing.food || {}).name || '').trim());
    let picked = [];
    const v = await openDialog({
      title: 'Add to shopping list',
      body: `<p class="text-sm text-mute">${base ? `For ${fmtNum(state.servings)} servings. ` : ''}Untick anything you already have.</p>
        <ul class="pick-list mt-2 divide-y divide-line">${rows.map((x) => `<li><label class="ing"><input type="checkbox" value="${x.i}" ${preset(x) ? 'checked' : ''}><span class="box">${icon('check')}</span><span class="ing-text">${ingredientHTML(x.ing, f)}</span></label></li>`).join('')}</ul>`,
      actions: [{ label: 'Cancel', value: 'no', kind: 'ghost' }, { label: 'Add to list', value: 'add', kind: 'primary' }],
      onOpen(d) {
        const btn = $('button[value=add]', d);
        const upd = () => {
          picked = $$('.pick-list input:checked', d).map((c) => +c.value);
          btn.textContent = picked.length ? `Add ${picked.length} item${picked.length === 1 ? '' : 's'}` : 'Add to list';
          btn.disabled = !picked.length;
        };
        d.addEventListener('change', upd);
        upd();
      },
    });
    if (v !== 'add' || !picked.length) return;
    try {
      const listId = await store.shoppingListId();
      await api.addRecipeToList(listId, r.id, f, picked.map((i) => ings[i]));
      toast(`Added ${picked.length} item${picked.length === 1 ? '' : 's'} to your shopping list`);
    } catch (err) { toast(err.message, 'error'); }
  }

  async function planDialog() {
    const today = new Date();
    const days = Array.from({ length: 14 }, (_, i) => addDays(today, i));
    let chosen = null;
    await openDialog({
      title: 'Plan this for…',
      body: `<div class="grid grid-cols-2 gap-1.5 sm:grid-cols-3">${days.map((d, i) => `<button type="button" class="day-btn flex flex-col items-start rounded-[3px] border border-line bg-paper px-3 py-2 text-left cursor-pointer hover:border-ink">
        <span class="font-medium">${i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : DAY[d.getDay()]}</span>
        <span class="font-mono text-xs text-mute">${d.getDate()} ${MONTH[d.getMonth()]}</span></button>`).join('')}</div>`,
      onOpen(d, close) {
        d.addEventListener('click', (e) => {
          const b = e.target.closest('.day-btn');
          if (b) { chosen = b.dataset.d; close('pick'); }
        });
      },
    });
    if (!chosen) return;
    try {
      await api.addPlan({ date: chosen, entryType: 'dinner', recipeId: r.id, title: '', text: '' });
      const d = new Date(chosen + 'T12:00:00');
      toast(`Planned for ${DAY[d.getDay()]} ${d.getDate()} ${MONTH[d.getMonth()]}`);
    } catch (err) { toast(err.message, 'error'); }
  }

  drawIngredients();
}
