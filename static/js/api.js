// Thin client for Hob's server (which talks to Mealie).

export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

async function call(method, path, body, { raw = false, headers = {} } = {}) {
  const opts = { method, headers: { ...headers } };
  if (body !== undefined) {
    if (raw) opts.body = body;
    else { opts.body = JSON.stringify(body); opts.headers['Content-Type'] = 'application/json'; }
  }
  let res;
  try {
    res = await fetch(path, opts);
  } catch (e) {
    throw new ApiError("Can't reach Hob. Check you're on the home network.", 0);
  }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (res.status === 401 && data && data.signedOut && !path.startsWith('/hob/login')) {
    window.dispatchEvent(new CustomEvent('hob:signed-out'));
  }
  if (!res.ok) {
    const msg = (data && (data.error || data.detail?.message || (typeof data.detail === 'string' && data.detail))) || `Something went wrong (${res.status}).`;
    throw new ApiError(msg, res.status);
  }
  return data;
}

const enc = encodeURIComponent;

/** POST JSON, get a PDF back as a Blob. */
async function pdfCall(path, body) {
  let res;
  try {
    res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw new ApiError("Can't reach Hob. Check you're on the home network.", 0);
  }
  if (res.status === 401) window.dispatchEvent(new CustomEvent('hob:signed-out'));
  if (!res.ok) {
    let msg = `Couldn't make the PDF (${res.status}).`;
    try { msg = (await res.json()).error || msg; } catch { /* not JSON */ }
    throw new ApiError(msg, res.status);
  }
  return res.blob();
}

export const api = {
  me: () => call('GET', '/hob/me'),
  login: (body) => call('POST', '/hob/login', body),
  logout: () => call('POST', '/hob/logout', {}),
  changePassword: (currentPassword, newPassword) => call('POST', '/hob/password', { currentPassword, newPassword }),
  people: () => call('GET', '/hob/people').then((d) => d.people),
  addPerson: (p) => call('POST', '/hob/people', p).then((d) => d.person),
  removePerson: (id) => call('DELETE', `/hob/people/${enc(id)}`),
  setPersonPassword: (id, password) => call('POST', `/hob/people/${enc(id)}/password`, { password }),
  unlockPeople: () => call('POST', '/hob/people/unlock', {}),

  recipes: () => call('GET', '/api/recipes?perPage=-1&orderBy=createdAt&orderDirection=desc').then((d) => d.items),
  search: (q) => call('GET', `/hob/search?q=${enc(q)}`).then((d) => d.ids),
  recipe: (slug) => call('GET', `/api/recipes/${enc(slug)}`),
  categories: () => call('GET', '/api/organizers/categories?perPage=-1').then((d) => d.items),
  tags: () => call('GET', '/api/organizers/tags?perPage=-1').then((d) => d.items),
  deleteRecipe: (slug) => call('DELETE', `/api/recipes/${enc(slug)}`),

  editData: (slug) => call('GET', `/hob/edit/${enc(slug)}`),
  save: (payload) => call('POST', '/hob/save', payload),
  importUrl: (url) => call('POST', '/hob/import-url', { url }),
  previewText: (text) => call('POST', '/hob/preview-text', { text }),
  setImage: (slug, blob) => call('POST', `/hob/image/${enc(slug)}`, blob, { raw: true, headers: { 'Content-Type': blob.type || 'application/octet-stream' } }),
  setImageUrl: (slug, url) => call('POST', `/hob/image-url/${enc(slug)}`, { url }),

  plans: (start, end) => call('GET', `/api/households/mealplans?start_date=${start}&end_date=${end}&perPage=-1&orderBy=date&orderDirection=asc`).then((d) => d.items),
  addPlan: (entry) => call('POST', '/api/households/mealplans', entry),
  deletePlan: (id) => call('DELETE', `/api/households/mealplans/${enc(id)}`),

  recipePdf: (doc) => pdfCall('/hob/pdf/recipe', doc),
  listPdf: (doc) => pdfCall('/hob/pdf/list', doc),

  pantry: () => call('GET', '/hob/pantry').then((d) => d.items),
  pantryChange: (body) => call('POST', '/hob/pantry', body).then((d) => d.items),
  pantryRecipes: () => call('GET', '/hob/pantry/recipes').then((d) => d.recipes),
  pantrySuggest: () => call('GET', '/hob/pantry/suggest').then((d) => d.foods),
  pantryForRecipe: (slug) => call('GET', `/hob/pantry/recipe/${enc(slug)}`),

  lists: () => call('GET', '/api/households/shopping/lists?perPage=-1').then((d) => d.items),
  createList: (name) => call('POST', '/api/households/shopping/lists', { name }),
  list: (id) => call('GET', `/api/households/shopping/lists/${enc(id)}`),
  addRecipeToList: (listId, recipeId, scale, ingredients) =>
    call('POST', `/api/households/shopping/lists/${enc(listId)}/recipe`, [{ recipeId, recipeIncrementQuantity: scale, recipeIngredients: ingredients }]),
  addItem: (item) => call('POST', '/api/households/shopping/items', item),
  updateItem: (item) => call('PUT', `/api/households/shopping/items/${enc(item.id)}`, item),
  deleteItems: (ids) => call('DELETE', `/api/households/shopping/items?${ids.map((i) => `ids=${enc(i)}`).join('&')}`),
};

export const imageUrl = (r, size = 'min-original') =>
  r && r.image ? `/api/media/recipes/${r.id}/images/${size}.webp?v=${enc(r.image)}` : '';
