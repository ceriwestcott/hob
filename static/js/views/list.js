import { api } from '../api.js';
import { store } from '../store.js';
import { esc, ingredientParts, ingredientHTML } from '../format.js';
import { icon } from '../icons.js';
import { $, $$, toast, confirmDialog, PAGE, PAGE_SM, H1 } from '../ui.js';
import { setTitle } from '../app.js';
import { exportDialog } from '../export.js';

function itemText(it) {
  if (!it.food && !it.unit && !it.quantity) return (it.note || it.display || '').trim();
  return ingredientParts(it, 1).plain || (it.display || '').trim();
}
function itemHTML(it) {
  if (!it.food && !it.unit && !it.quantity) return `<span class="i-amt"></span><span class="i-what i-food">${esc((it.note || it.display || '').trim())}</span>`;
  return ingredientHTML(it, 1);
}

export async function listView(view, { isCurrent }) {
  setTitle('Shopping list');
  view.innerHTML = `<div class="${PAGE_SM}"><div class="skel h-10 w-40"></div><div class="skel mt-6 h-11"></div><div class="skel mt-6 h-64"></div></div>`;
  const [listId, recipes] = await Promise.all([store.shoppingListId(), store.recipes()]);
  let list = await api.list(listId);
  if (!isCurrent()) return;
  const names = new Map(recipes.map((r) => [r.id, r.name]));
  let showTicked = false;

  view.innerHTML = `
  <div class="${PAGE_SM}">
    <header class="flex items-end justify-between gap-4">
      <h1 class="${H1}">Shopping</h1>
      <button class="btn small" id="export">${icon('text')}<span>Export</span></button>
    </header>
    <form class="mt-5 flex gap-2" id="add-form">
      <input id="new-item" placeholder="Add something, e.g. 2 lemons" autocomplete="off" aria-label="Add an item" maxlength="120">
      <button class="btn primary !min-h-[44px] flex-none" aria-label="Add">${icon('plus')}<span class="max-sm:hidden">Add</span></button>
    </form>
    <ul class="items mt-5 divide-y divide-line border-y border-line" id="todo"></ul>
    <div id="ticked"></div>
  </div>`;

  const items = () => (list.listItems || []);

  function row(it) {
    const refs = [...new Set((it.recipeReferences || []).map((x) => names.get(x.recipeId)).filter(Boolean))];
    return `<li class="item flex items-center gap-2 ${it.checked ? 'got' : ''}">
      <label class="ing flex-1"><input type="checkbox" data-id="${it.id}" ${it.checked ? 'checked' : ''}><span class="box">${icon('check')}</span>
        <span class="ing-text">${itemHTML(it)}${refs.length ? `<span class="from">for ${refs.map(esc).join(', ')}</span>` : ''}</span></label>
      <button class="icon-btn small" data-del="${it.id}" aria-label="Remove">${icon('x')}</button></li>`;
  }

  function draw() {
    const todo = items().filter((i) => !i.checked).sort((a, b) => (a.position || 0) - (b.position || 0));
    const got = items().filter((i) => i.checked);
    $('#todo', view).innerHTML = todo.length ? todo.map(row).join('')
      : `<li class="py-8"><p class="font-medium">${got.length ? 'All done.' : 'Nothing on the list.'}</p><p class="mt-1 text-sm text-mute">Add things here, or use <em>Add to shopping</em> on a recipe.</p></li>`;
    $('#ticked', view).innerHTML = got.length ? `
      <div class="mt-8 flex items-center justify-between gap-3">
        <button class="inline-flex items-center gap-2 border-0 bg-transparent p-0 font-mono text-xs uppercase tracking-wider text-mute cursor-pointer hover:text-ink" id="toggle-ticked" aria-expanded="${showTicked}">In the trolley · ${got.length} ${icon(showTicked ? 'minus' : 'plus')}</button>
        <button class="btn small ghost" id="clear">${icon('trash')}<span>Clear</span></button>
      </div>
      ${showTicked ? `<ul class="items mt-2 divide-y divide-line border-y border-line">${got.map(row).join('')}</ul>` : ''}` : '';
    $('#export', view).disabled = !todo.length;
  }

  async function refresh() {
    list = await api.list(listId);
    draw();
  }

  $('#add-form', view).addEventListener('submit', async (e) => {
    e.preventDefault();
    const inp = $('#new-item', view);
    const text = inp.value.trim();
    if (!text) return;
    inp.value = '';
    try {
      await api.addItem({ shoppingListId: listId, note: text, quantity: 0, checked: false, position: items().length });
      await refresh();
    } catch (err) { inp.value = text; toast(err.message, 'error'); }
    inp.focus();
  });

  view.addEventListener('change', async (e) => {
    const cb = e.target.closest('input[type=checkbox][data-id]');
    if (!cb) return;
    const it = items().find((i) => i.id === cb.dataset.id);
    if (!it) return;
    it.checked = cb.checked;
    cb.closest('.item').classList.toggle('got', cb.checked);
    setTimeout(draw, 250);
    try { await api.updateItem({ ...it, checked: cb.checked }); }
    catch (err) { toast(err.message, 'error'); await refresh(); }
  });

  view.addEventListener('click', async (e) => {
    if (e.target.closest('#toggle-ticked')) { showTicked = !showTicked; draw(); return; }
    const del = e.target.closest('[data-del]');
    if (del) {
      del.disabled = true;
      try { await api.deleteItems([del.dataset.del]); list.listItems = items().filter((i) => i.id !== del.dataset.del); draw(); }
      catch (err) { del.disabled = false; toast(err.message, 'error'); }
      return;
    }
    if (e.target.closest('#clear')) {
      const got = items().filter((i) => i.checked);
      if (!(await confirmDialog('Clear the trolley?', `Remove the ${got.length} ticked item${got.length === 1 ? '' : 's'} from the list.`, 'Clear'))) return;
      try { await api.deleteItems(got.map((i) => i.id)); await refresh(); } catch (err) { toast(err.message, 'error'); }
      return;
    }
    if (e.target.closest('#export')) {
      const todo = items().filter((i) => !i.checked).sort((a, b) => (a.position || 0) - (b.position || 0));
      if (!todo.length) return;
      const now = new Date();
      exportDialog({ title: 'Export shopping list', heading: 'Shopping list', subheading: now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }), lines: todo.map(itemText), filename: 'shopping-list.txt' });
    }
  });

  draw();
}
