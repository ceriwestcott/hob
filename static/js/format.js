// Formatting: quantities, ingredient lines, times. Mirrors render_line in server.py.

import { imperialAmount, unitsText } from './units.js';

const ABBR = { gram: 'g', kilogram: 'kg', millilitre: 'ml', litre: 'l', milligram: 'mg', teaspoon: 'tsp', tablespoon: 'tbsp' };
const METRIC = new Set(['gram', 'kilogram', 'millilitre', 'litre', 'milligram']);
const CONTAINERS = new Set(['tin', 'can', 'pack', 'packet', 'jar', 'box', 'bag', 'carton', 'bottle', 'punnet', 'tub', 'pot', 'head', 'bulb']);
const FRACTIONS = [[0, ''], [1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [1 / 2, '½'], [2 / 3, '⅔'], [3 / 4, '¾'], [1, '']];

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function fmtNum(v) {
  if (v == null) return '';
  if (Math.abs(v - Math.round(v)) < 1e-9) return String(Math.round(v));
  return String(Math.round(v * 100) / 100);
}

export function fmtFraction(v) {
  if (v == null || v <= 0) return '';
  let whole = Math.floor(v + 1e-9);
  const rest = v - whole;
  for (const [val, txt] of FRACTIONS) {
    if (Math.abs(rest - val) < 0.04) {
      if (val === 1) return String(whole + 1);
      if (!txt) return String(whole);
      return whole ? `${whole}${txt}` : txt;
    }
  }
  return fmtNum(Math.round(v * 10) / 10);
}

export function roundMetric(v) {
  if (v <= 0) return 0;
  if (v < 5) return Math.round(v * 2) / 2 || 0.5;
  if (v < 20) return Math.round(v);
  if (v < 100) return Math.round(v / 5) * 5;
  if (v < 500) return Math.round(v / 10) * 10;
  return Math.round(v / 25) * 25;
}

function unitLabel(name, unit, qty) {
  const n = (name || '').toLowerCase();
  if (ABBR[n]) return ABBR[n];
  if (!unit) return '';
  if (unit.useAbbreviation && unit.abbreviation) return unit.abbreviation;
  if (qty != null && qty > 1) return unit.pluralName || unit.name;
  return unit.name;
}

function foodLabel(food, qty, unitName) {
  if (!food) return '';
  const countable = !unitName || CONTAINERS.has(unitName.toLowerCase());
  if (countable && qty != null && qty > 1 && food.pluralName) return food.pluralName;
  return food.name || '';
}

/** Scale an ingredient and return display parts: { title, qty, unit, food, note, plain } */
export function ingredientParts(ing, factor = 1) {
  let qty = ing.quantity || null;
  let unitName = ing.unit ? (ing.unit.name || '') : '';
  const unit = ing.unit || null;
  const scaled = factor !== 1 && qty != null;
  if (qty != null) qty *= factor;
  const lower = unitName.toLowerCase();
  const note = unitsText((ing.note || '').trim());
  // Imperial display: recipes are stored in metric, so convert grams/millilitres here.
  const imp = imperialAmount(qty, lower, ing.food && ing.food.name);
  if (imp) {
    const [q, u] = imp;
    const qtyText = fmtFraction(q);
    const unitText = u === 'cup' && q > 1 ? 'cups' : u;
    const f = foodLabel(ing.food, q, u);
    const head = [qtyText, unitText, f].filter(Boolean).join(' ');
    return { title: ing.title || '', qty: qtyText, unit: unitText, food: f, note, head, plain: head && note ? `${head}, ${note}` : head || note };
  }
  let qtyText = '';
  if (qty != null && qty > 0) {
    if (METRIC.has(lower)) {
      if (lower === 'gram' && qty >= 1000 && scaled) { qty /= 1000; unitName = 'kilogram'; }
      else if (lower === 'millilitre' && qty >= 1000 && scaled) { qty /= 1000; unitName = 'litre'; }
      else if (lower === 'kilogram' && qty < 1 && scaled) { qty *= 1000; unitName = 'gram'; }
      else if (lower === 'litre' && qty < 1 && scaled) { qty *= 1000; unitName = 'millilitre'; }
      const u = unitName.toLowerCase();
      if (scaled) qty = (u === 'gram' || u === 'millilitre') ? roundMetric(qty) : Math.round(qty * 20) / 20;
      qtyText = fmtNum(qty);
    } else {
      if (scaled && lower === 'teaspoon' && qty >= 3) { qty /= 3; unitName = 'tablespoon'; }
      else if (scaled && lower === 'tablespoon' && qty < 1) { qty *= 3; unitName = 'teaspoon'; }
      qtyText = fmtFraction(qty);
    }
  }
  const unitObj = unitName === (unit && unit.name) ? unit : { name: unitName };
  const u = unitLabel(unitName, unitObj, qty);
  const f = foodLabel(ing.food, qty, unitName);
  const head = [qtyText, u, f].filter(Boolean).join(' ');
  return { title: ing.title || '', qty: qtyText, unit: u, food: f, note, head, plain: head && note ? `${head}, ${note}` : head || note };
}

export function ingredientHTML(ing, factor = 1) {
  const p = ingredientParts(ing, factor);
  if (!p.head) return `<span class="i-amt"></span><span class="i-what i-note">${esc(p.note)}</span>`;
  const amount = [p.qty, p.unit].filter(Boolean).join(' ');
  return `<span class="i-amt">${esc(amount)}</span><span class="i-what"><span class="i-food">${esc(p.food)}</span>${p.note ? `<span class="i-note">, ${esc(p.note)}</span>` : ''}</span>`;
}

// ---------------------------------------------------------------- times

export function fmtSeconds(sec) {
  if (!sec) return '';
  const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60);
  if (h && m) return `${h} hr ${m} min`;
  if (h) return `${h} hr`;
  return `${m} min`;
}

/** Recipe time as text; prefers what was typed, falls back to the seconds Mealie stores. */
export function timeText(r, field) {
  const t = (r[field] || '').trim();
  if (t) {
    const iso = /^P(?:T)?(?:(\d+)H)?(?:(\d+)M)?$/i.exec(t);
    if (iso && (iso[1] || iso[2])) return fmtSeconds((+iso[1] || 0) * 3600 + (+iso[2] || 0) * 60);
    if (/^\d{1,3}$/.test(t)) return `${t} min`;
    return t.replace(/\bminutes\b/i, 'min').replace(/\bhours?\b/i, 'hr');
  }
  return fmtSeconds(r[field + 'Seconds']);
}

/** Short total time for cards, e.g. "55 min". */
export function shortTime(r) {
  const total = timeText(r, 'totalTime');
  if (total) return total.replace(/\s*\(.*\)\s*$/, '');
  const p = r.prepTimeSeconds || 0, c = r.performTimeSeconds || 0;
  return p + c ? fmtSeconds(p + c) : '';
}

export function servingsText(n) {
  if (!n) return '';
  return `Serves ${fmtNum(n)}`;
}

// ---------------------------------------------------------------- dates (meal plan)

export const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function isoDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function parseIso(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function mondayOf(d) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}
export function addDays(d, n) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() + n);
  return x;
}

// ---------------------------------------------------------------- nutrition

export function nutritionRows(n) {
  if (!n) return [];
  const num = (v) => { const m = /[\d.]+/.exec(String(v ?? '')); return m ? parseFloat(m[0]) : null; };
  const rows = [];
  const add = (label, v, unit) => { const x = num(v); if (x != null) rows.push([label, `${fmtNum(Math.round(x * 10) / 10)}${unit}`]); };
  add('Energy', n.calories, ' kcal');
  add('Fat', n.fatContent, ' g');
  add('Saturates', n.saturatedFatContent, ' g');
  add('Carbs', n.carbohydrateContent, ' g');
  add('Sugars', n.sugarContent, ' g');
  add('Fibre', n.fiberContent, ' g');
  add('Protein', n.proteinContent, ' g');
  const sodium = num(n.sodiumContent);
  if (sodium != null) rows.push(['Salt', `${fmtNum(Math.round(sodium * 2.5 / 100) / 10)} g`]);
  return rows;
}
