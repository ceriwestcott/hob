import { api } from './api.js';

let recipesCache = null;
let recipesAt = 0;
let listIdCache = null;

export const store = {
  async recipes(force = false) {
    if (!recipesCache || force || Date.now() - recipesAt > 60_000) {
      recipesCache = await api.recipes();
      recipesAt = Date.now();
    }
    return recipesCache;
  },
  invalidate() { recipesCache = null; },

  async shoppingListId() {
    if (listIdCache) return listIdCache;
    const lists = await api.lists();
    const pick = lists.find((l) => (l.name || '').toLowerCase() === 'shopping') || lists[0];
    listIdCache = pick ? pick.id : (await api.createList('Shopping')).id;
    return listIdCache;
  },
};

// Small per-recipe memory (ticked ingredients / finished steps) for the current browser session.
export function sessionSet(key) {
  let set;
  try { set = new Set(JSON.parse(sessionStorage.getItem(key) || '[]')); } catch { set = new Set(); }
  return {
    has: (v) => set.has(v),
    toggle(v) { set.has(v) ? set.delete(v) : set.add(v); this.save(); return set.has(v); },
    add(v) { set.add(v); this.save(); },
    clear() { set.clear(); this.save(); },
    get size() { return set.size; },
    save() { try { sessionStorage.setItem(key, JSON.stringify([...set])); } catch { /* private mode */ } },
  };
}
