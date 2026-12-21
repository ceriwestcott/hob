import { api } from '../api.js';
import { store } from '../store.js';
import { esc } from '../format.js';
import { icon } from '../icons.js';
import { $, $$, toast, busy, autoGrow, debounce, PAGE, PAGE_SM, H1 } from '../ui.js';
import { setTitle, setQuery, go } from '../app.js';
import { DRAFT_KEY } from './editor.js';

const PROGRESS = ['Opening the page…', 'Reading the recipe…', 'Sorting out the ingredients…', 'Converting to grams and millilitres…', 'Nearly there…'];

export async function addView(view, { params, isCurrent }) {
  setTitle('Add a recipe');
  let tab = ['link', 'paste', 'write'].includes(params.tab) ? params.tab : 'link';
  view.innerHTML = `
  <div class="${PAGE_SM}">
    <h1 class="${H1}">Add a recipe</h1>
    <p class="mt-1 text-mute">Whatever you bring in gets converted to grams, millilitres and °C.</p>
    <div class="tabs mt-6" role="tablist">
      <button role="tab" data-tab="link">From a link</button>
      <button role="tab" data-tab="paste">Paste text</button>
      <button role="tab" data-tab="write">Type it in</button>
    </div>

    <section class="add-pane pt-6" data-pane="link">
      <form id="link-form" class="flex gap-2 max-sm:flex-col">
        <input id="url" type="url" inputmode="url" placeholder="https://" value="${esc(params.url || '')}" autocomplete="off" aria-label="Recipe link" data-enter>
        <button class="btn primary !min-h-[44px] flex-none" id="import"><span>Import</span></button>
      </form>
      <p class="mt-3 font-mono text-sm text-mute empty:hidden" id="progress" aria-live="polite"></p>
      <div id="link-error"></div>
      <dl class="mt-8 divide-y divide-line border-y border-line text-[15px]">
        <div class="grid grid-cols-[7.5rem_1fr] gap-3 py-2.5"><dt class="font-medium">Websites</dt><dd class="text-ink2">BBC Good Food, RecipeTin Eats, most food blogs.</dd></div>
        <div class="grid grid-cols-[7.5rem_1fr] gap-3 py-2.5"><dt class="font-medium">TikTok</dt><dd class="text-ink2">Works when the recipe is written in the caption.</dd></div>
        <div class="grid grid-cols-[7.5rem_1fr] gap-3 py-2.5"><dt class="font-medium">Instagram</dt><dd class="text-ink2">Copy the caption and use <em>Paste text</em>.</dd></div>
      </dl>
    </section>

    <section class="add-pane pt-6" data-pane="paste">
      <textarea id="paste" rows="10" class="font-mono !text-sm" placeholder="Paste the whole recipe: the name, the ingredients and the steps. Captions from TikTok or Instagram work too."></textarea>
      <div class="mt-3 flex items-center justify-between gap-3">
        <p class="font-mono text-sm text-mute" id="preview" aria-live="polite"></p>
        <button class="btn primary flex-none" id="continue" disabled><span>Check and save</span>${icon('next')}</button>
      </div>
    </section>

    <section class="add-pane pt-6" data-pane="write">
      <p class="text-ink2">Start from a blank recipe. You can paste a whole list of ingredients into the box at once.</p>
      <a class="btn primary mt-4" href="#/new">${icon('edit')}<span>Start a blank recipe</span></a>
    </section>
  </div>`;

  function showTab(t) {
    tab = t;
    $$('.tabs [data-tab]', view).forEach((b) => { b.classList.toggle('on', b.dataset.tab === t); b.setAttribute('aria-selected', b.dataset.tab === t); });
    $$('.add-pane', view).forEach((p) => p.classList.toggle('hidden', p.dataset.pane !== t));
    setQuery({ tab: t === 'link' ? '' : t });
    if (t === 'link') $('#url', view).focus();
    if (t === 'paste') $('#paste', view).focus();
  }
  $('.tabs', view).addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) showTab(b.dataset.tab); });

  // ---- link
  let ticker = null;
  $('#link-form', view).addEventListener('submit', async (e) => {
    e.preventDefault();
    const url = $('#url', view).value.trim();
    const err = $('#link-error', view);
    err.innerHTML = '';
    if (!url) { $('#url', view).focus(); return; }
    const btn = $('#import', view);
    busy(btn, true, 'Importing…');
    let n = 0;
    const prog = $('#progress', view);
    prog.textContent = PROGRESS[0];
    ticker = setInterval(() => { n = Math.min(n + 1, PROGRESS.length - 1); prog.textContent = PROGRESS[n]; }, 4000);
    try {
      const { slug, existing } = await api.importUrl(url);
      store.invalidate();
      toast(existing ? 'You already have this one, so here it is.' : 'Imported. Give it a quick check.');
      if (isCurrent()) go(`/r/${encodeURIComponent(slug)}`);
    } catch (ex) {
      err.innerHTML = `<div class="callout bad"><p>${esc(ex.message)}</p>
        <p class="mt-3"><button type="button" class="btn small" id="to-paste">${icon('text')}<span>Paste the text instead</span></button></p></div>`;
    } finally {
      clearInterval(ticker);
      ticker = null;
      prog.textContent = '';
      busy(btn, false);
    }
  });
  view.addEventListener('click', (e) => { if (e.target.closest('#to-paste')) showTab('paste'); });

  // ---- paste
  const ta = $('#paste', view);
  autoGrow(ta);
  let parsed = null;
  const preview = debounce(async () => {
    const text = ta.value;
    if (text.trim().length < 10) { parsed = null; $('#preview', view).textContent = ''; $('#continue', view).disabled = true; return; }
    try {
      const p = await api.previewText(text);
      if (ta.value !== text) return;
      parsed = p;
      const bits = [p.name ? `“${p.name}”` : null, `${p.ingredients.filter((i) => !i.startsWith('#')).length} ingredients`, `${p.steps.length} steps`];
      $('#preview', view).textContent = `Found ${bits.filter(Boolean).join(' · ')}`;
      $('#continue', view).disabled = !(p.ingredients.length || p.steps.length);
    } catch (ex) { $('#preview', view).textContent = ex.message; }
  }, 350);
  ta.addEventListener('input', preview);
  $('#continue', view).addEventListener('click', () => {
    if (!parsed) return;
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(parsed));
    go('/new?draft=1');
  });

  showTab(tab);
  if (params.url && tab === 'link') $('#link-form', view).requestSubmit();
  return () => { if (ticker) clearInterval(ticker); };
}
