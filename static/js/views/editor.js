import { api, imageUrl } from '../api.js';
import { store } from '../store.js';
import { esc, fmtNum, fmtSeconds } from '../format.js';
import { icon } from '../icons.js';
import { $, $$, toast, busy, confirmDialog, autoGrow, PAGE, H1 } from '../ui.js';
import { setTitle, setLeaveGuard, go } from '../app.js';
import { prefs } from '../settings.js';

export const DRAFT_KEY = 'hob-draft';

async function shrink(file) {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.88));
    return blob || file;
  } catch {
    return file; // the server will say if it can't use it
  }
}

function chipInput(root, values, suggestions, listId) {
  const state = [...values];
  root.innerHTML = `<div class="chipbox"><span class="chipvals"></span><input list="${listId}" placeholder="Add…" aria-label="Add"></div>
    <datalist id="${listId}">${suggestions.map((s) => `<option value="${esc(s)}">`).join('')}</datalist>`;
  const vals = $('.chipvals', root), input = $('input', root);
  const draw = () => {
    vals.innerHTML = state.map((v, i) => `<span class="chip on">${esc(v)}<button type="button" data-rm="${i}" aria-label="Remove ${esc(v)}">${icon('x')}</button></span>`).join('');
  };
  const add = () => {
    for (const part of input.value.split(',')) {
      const v = part.trim();
      if (v && !state.some((s) => s.toLowerCase() === v.toLowerCase())) state.push(v);
    }
    input.value = '';
    draw();
    root.dispatchEvent(new Event('input', { bubbles: true }));
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); }
    else if (e.key === 'Backspace' && !input.value && state.length) { state.pop(); draw(); root.dispatchEvent(new Event('input', { bubbles: true })); }
  });
  input.addEventListener('change', () => { if (suggestions.includes(input.value.trim())) add(); });
  input.addEventListener('blur', () => { if (input.value.trim()) add(); });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-rm]');
    if (b) { state.splice(+b.dataset.rm, 1); draw(); root.dispatchEvent(new Event('input', { bubbles: true })); }
    else if (e.target === root || e.target.closest('.chipbox')) input.focus();
  });
  draw();
  return { values: () => { if (input.value.trim()) add(); return [...state]; } };
}

export async function editorView(view, { args, params, isCurrent, path }) {
  const isNew = path === '/new';
  view.innerHTML = `<div class="${PAGE}"><div class="skel h-10 w-56"></div><div class="skel mt-6 h-96"></div></div>`;
  let r = null, texts = { ingredientsText: '', stepsText: '', notesText: '' };
  let draft = null;
  if (!isNew) {
    const d = await api.editData(args[0]);
    r = d.recipe;
    texts = d;
  } else if (params.draft) {
    try { draft = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || 'null'); } catch { draft = null; }
  }
  const [allTags, allCats] = await Promise.all([api.tags().catch(() => []), api.categories().catch(() => [])]);
  if (!isCurrent()) return;
  setTitle(isNew ? 'New recipe' : `Edit ${r.name}`);

  const v = isNew ? {
    name: draft?.name || '', description: draft?.description || '', servings: draft?.servings || '',
    prepTime: draft?.prepTime || '', cookTime: draft?.cookTime || '', totalTime: draft?.totalTime || '',
    orgURL: draft?.orgURL || '', ingredientsText: (draft?.ingredients || []).join('\n'), stepsText: (draft?.steps || []).join('\n'), notesText: '',
    tags: [], categories: [],
  } : {
    name: r.name, description: r.description || '', servings: r.recipeServings ? fmtNum(r.recipeServings) : '',
    prepTime: r.prepTime || fmtSeconds(r.prepTimeSeconds), cookTime: r.performTime || fmtSeconds(r.performTimeSeconds),
    totalTime: r.totalTime || fmtSeconds(r.totalTimeSeconds), orgURL: r.orgURL || '',
    ingredientsText: texts.ingredientsText, stepsText: texts.stepsText, notesText: texts.notesText,
    tags: (r.tags || []).map((t) => t.name), categories: (r.recipeCategory || []).map((c) => c.name),
  };

  const img = r ? imageUrl(r, 'min-original') : '';
  const back = isNew ? '#/add' : `#/r/${encodeURIComponent(r.slug)}`;
  view.innerHTML = `
  <form class="${PAGE}" id="ed" novalidate>
    <a class="inline-flex items-center gap-1 text-sm text-mute no-underline hover:text-ink" href="${back}">${icon('back')}<span>${isNew ? 'Add recipe' : 'Back to recipe'}</span></a>
    <h1 class="${H1} mt-3">${isNew ? 'New recipe' : 'Edit recipe'}</h1>
    ${draft ? `<p class="callout">Filled in from your text. Check it over, then save.</p>` : ''}

    <div class="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-12">
      <div class="flex min-w-0 flex-col gap-6">
        <label class="block"><span class="mb-1.5 flex items-baseline justify-between gap-2 text-sm font-semibold">Name</span>
          <input name="name" class="!text-xl !font-semibold" value="${esc(v.name)}" required maxlength="150" placeholder="e.g. Chicken and leek pie"></label>
        <label class="block"><span class="mb-1.5 flex items-baseline justify-between gap-2 text-sm font-semibold">Description <em class="font-normal not-italic text-mute">optional</em></span>
          <textarea name="description" rows="2" placeholder="A line or two about it">${esc(v.description)}</textarea></label>

        <label class="block"><span class="mb-1.5 flex items-baseline justify-between gap-2 text-sm font-semibold">Ingredients${prefs.units === 'imperial' ? '<em class="font-normal not-italic text-mute">saved in metric · cups, oz and lb are converted</em>' : ''}</span>
          <textarea name="ingredientsText" rows="10" class="font-mono !text-[14px] !leading-[1.75]" spellcheck="false" placeholder="200 g plain flour&#10;2 eggs&#10;1 tbsp olive oil&#10;# For the sauce&#10;400 ml passata">${esc(v.ingredientsText)}</textarea>
          <small class="mt-1.5 block text-[13px] leading-snug text-mute">One per line, like <code>200 g plain flour, sifted</code>. Start a line with <code>#</code> for a heading. Cups, ounces and pounds become grams or millilitres when you save.</small></label>

        <label class="block"><span class="mb-1.5 flex items-baseline justify-between gap-2 text-sm font-semibold">Method</span>
          <textarea name="stepsText" rows="10" class="!leading-[1.75]" placeholder="Heat the oven to 200°C (180°C fan).&#10;Mix the flour and eggs.">${esc(v.stepsText)}</textarea>
          <small class="mt-1.5 block text-[13px] leading-snug text-mute">One step per line. Start a line with <code>#</code> for a heading. °F and inches become °C and cm.</small></label>

        <label class="block"><span class="mb-1.5 flex items-baseline justify-between gap-2 text-sm font-semibold">Notes <em class="font-normal not-italic text-mute">optional</em></span>
          <textarea name="notesText" rows="2" placeholder="Tips, swaps, how it keeps">${esc(v.notesText)}</textarea>
          <small class="mt-1.5 block text-[13px] leading-snug text-mute">One note per line.</small></label>
      </div>

      <div class="flex flex-col gap-6 lg:border-l lg:border-line lg:pl-8">
        <div class="block"><span class="mb-1.5 flex items-baseline justify-between gap-2 text-sm font-semibold">Photo</span>
          <div class="photo-pick">
            <div class="aspect-[4/3] overflow-hidden rounded-[3px] bg-wash" id="prev">${img ? `<img class="size-full object-cover" src="${img}" alt="">` : `<div class="ph size-full">${icon('image')}</div>`}</div>
            <div class="mt-2 flex flex-wrap gap-2">
              <label class="btn small">${icon('image')}<span>Choose photo</span><input type="file" accept="image/*" id="file" hidden></label>
              <button type="button" class="btn small ghost" id="use-link">${icon('link')}<span>Use a link</span></button>
            </div>
            <input type="url" id="img-url" class="hidden mt-2" placeholder="https://…/photo.jpg" aria-label="Photo link">
          </div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <label class="block"><span class="mb-1.5 flex items-baseline justify-between gap-2 text-sm font-semibold">Serves</span><input name="servings" inputmode="decimal" value="${esc(v.servings)}" placeholder="4"></label>
          <label class="block"><span class="mb-1.5 flex items-baseline justify-between gap-2 text-sm font-semibold">Total time</span><input name="totalTime" value="${esc(v.totalTime)}" placeholder="55 min"></label>
          <label class="block"><span class="mb-1.5 flex items-baseline justify-between gap-2 text-sm font-semibold">Prep</span><input name="prepTime" value="${esc(v.prepTime)}" placeholder="15 min"></label>
          <label class="block"><span class="mb-1.5 flex items-baseline justify-between gap-2 text-sm font-semibold">Cook</span><input name="cookTime" value="${esc(v.cookTime)}" placeholder="40 min"></label>
        </div>
        <div class="block"><span class="mb-1.5 flex items-baseline justify-between gap-2 text-sm font-semibold">Categories</span><div id="cats"></div></div>
        <div class="block"><span class="mb-1.5 flex items-baseline justify-between gap-2 text-sm font-semibold">Tags</span><div id="tags"></div></div>
        <label class="block"><span class="mb-1.5 flex items-baseline justify-between gap-2 text-sm font-semibold">Source link <em class="font-normal not-italic text-mute">optional</em></span><input name="orgURL" type="url" value="${esc(v.orgURL)}" placeholder="https://…"></label>
        ${!isNew ? `<div class="border-t border-line pt-4"><button type="button" class="btn danger ghost small -ml-2.5" id="delete">${icon('trash')}<span>Delete recipe</span></button></div>` : ''}
      </div>
    </div>

    <div class="sticky bottom-[calc(60px+env(safe-area-inset-bottom))] z-20 -mx-4 mt-8 flex justify-end gap-2 border-t border-line bg-paper px-4 py-3 sm:-mx-6 sm:px-6 min-[720px]:bottom-0">
      <a class="btn ghost" href="${back}">Cancel</a>
      <button type="submit" class="btn primary min-w-[9rem]" id="save">${icon('check')}<span>${isNew ? 'Save recipe' : 'Save changes'}</span></button>
    </div>
  </form>`;

  const form = $('#ed', view);
  $$('textarea', form).forEach(autoGrow);
  const cats = chipInput($('#cats', view), v.categories, allCats.map((c) => c.name), 'dl-cats');
  const tags = chipInput($('#tags', view), v.tags, allTags.map((t) => t.name), 'dl-tags');
  let pendingImage = null; // { blob } or { url }

  const snapshot = () => JSON.stringify([...new FormData(form).entries(), cats.values(), tags.values(), !!pendingImage]);
  const initial = snapshot();
  let saved = false;
  setLeaveGuard((silent) => saved || snapshot() === initial || (!silent && confirm('Leave without saving your changes?')));

  $('#file', view).addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const blob = await shrink(f);
    pendingImage = { blob };
    $('#prev', view).innerHTML = `<img class="size-full object-cover" src="${URL.createObjectURL(blob)}" alt="">`;
  });
  $('#use-link', view).addEventListener('click', () => { const u = $('#img-url', view); u.classList.remove('hidden'); u.focus(); });
  $('#img-url', view).addEventListener('change', (e) => {
    const url = e.target.value.trim();
    pendingImage = url ? { url } : null;
    if (url) $('#prev', view).innerHTML = `<img class="size-full object-cover" src="${esc(url)}" alt="" referrerpolicy="no-referrer">`;
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(form).entries());
    if (!fd.name.trim()) { toast('Give the recipe a name.', 'error'); form.elements.namedItem('name').focus(); return; }
    if (fd.servings && !(parseFloat(fd.servings) > 0)) { toast('Serves should be a number, like 4.', 'error'); form.elements.namedItem('servings').focus(); return; }
    const btn = $('#save', view);
    busy(btn, true, 'Saving…');
    try {
      const { slug } = await api.save({
        slug: isNew ? null : r.slug,
        name: fd.name, description: fd.description, servings: fd.servings ? parseFloat(fd.servings) : 0,
        prepTime: fd.prepTime, cookTime: fd.cookTime, totalTime: fd.totalTime, orgURL: fd.orgURL,
        ingredientsText: fd.ingredientsText, stepsText: fd.stepsText, notesText: fd.notesText,
        tags: tags.values(), categories: cats.values(),
      });
      if (pendingImage) {
        try {
          if (pendingImage.blob) await api.setImage(slug, pendingImage.blob);
          else await api.setImageUrl(slug, pendingImage.url);
        } catch (err) { toast(`Saved, but the photo didn’t work: ${err.message}`, 'error'); }
      }
      saved = true;
      if (draft) sessionStorage.removeItem(DRAFT_KEY);
      store.invalidate();
      toast(isNew ? 'Recipe saved' : 'Changes saved');
      go(`/r/${encodeURIComponent(slug)}`, { replace: true });
    } catch (err) {
      busy(btn, false);
      toast(err.message, 'error');
    }
  });

  const del = $('#delete', view);
  if (del) del.addEventListener('click', async () => {
    if (!(await confirmDialog('Delete this recipe?', `“${r.name}” will be removed for good.`))) return;
    busy(del, true, 'Deleting…');
    try {
      await api.deleteRecipe(r.slug);
      saved = true;
      store.invalidate();
      toast('Recipe deleted');
      go('/', { replace: true });
    } catch (err) { busy(del, false); toast(err.message, 'error'); }
  });

  return () => setLeaveGuard(null);
}
