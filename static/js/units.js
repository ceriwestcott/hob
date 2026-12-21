// Showing metric recipes in imperial units (and °C as °F).
// Recipes are stored in metric; everything here only changes what's displayed.

import { prefs } from './settings.js';

const G_PER_OZ = 28.3495;
const ML_PER_CUP = 240;
const ML_PER_TBSP = 15;
const ML_PER_TSP = 5;

// Foods that US recipes measure in cups rather than weigh: grams per cup.
// Meat, fish and most vegetables aren't here, so they're shown in oz and lb.
const CUP_GRAMS = {
  flour: 125, 'plain flour': 125, 'all-purpose flour': 125, 'self-raising flour': 125, 'bread flour': 130,
  'strong white flour': 130, 'wholemeal flour': 120, 'whole wheat flour': 120, cornflour: 120, cornstarch: 120,
  'almond flour': 100, 'ground almonds': 100, 'rice flour': 160,
  sugar: 200, 'caster sugar': 200, 'granulated sugar': 200, 'brown sugar': 220, 'light brown sugar': 220,
  'dark brown sugar': 220, 'soft brown sugar': 220, 'demerara sugar': 220, 'icing sugar': 120, 'powdered sugar': 120,
  'coconut sugar': 160,
  butter: 227, 'unsalted butter': 227, 'salted butter': 227, 'peanut butter': 250, honey: 340, 'golden syrup': 340,
  rice: 185, 'basmati rice': 185, 'jasmine rice': 185, 'long grain rice': 185, 'risotto rice': 200, 'arborio rice': 200,
  'cooked rice': 160, 'brown rice': 190, oats: 90, 'rolled oats': 90, 'porridge oats': 90, quinoa: 170, couscous: 180,
  'bulgur wheat': 160, orzo: 170, macaroni: 105, lentils: 190, 'red lentils': 190, 'green lentils': 190,
  cheese: 100, cheddar: 100, 'cheddar cheese': 100, mozzarella: 100, 'mozzarella cheese': 100, parmesan: 90,
  'parmesan cheese': 90, feta: 150, 'feta cheese': 150, cotija: 120, 'cotija cheese': 120, ricotta: 250,
  'cream cheese': 230, 'cottage cheese': 225,
  breadcrumbs: 60, breadcrumb: 60, 'bread crumbs': 60, 'bread crumb': 60, panko: 50, 'panko breadcrumbs': 50,
  cocoa: 85, 'cocoa powder': 85, 'chocolate chips': 170, raisins: 150, sultanas: 150, 'dried cranberries': 120,
  'desiccated coconut': 80, 'coconut flakes': 60,
  almonds: 140, walnuts: 100, pecans: 100, cashews: 140, peanuts: 145, 'pine nuts': 135, nuts: 130,
  'sesame seeds': 145, 'chia seeds': 170, seeds: 140,
  peas: 145, 'frozen peas': 145, sweetcorn: 165, corn: 165, chickpeas: 165, 'black beans': 180, 'kidney beans': 180,
  edamame: 150, spinach: 30, 'baby spinach': 30, kale: 65, rocket: 20, arugula: 20, kimchi: 150,
  coriander: 16, cilantro: 16, parsley: 30, basil: 20, mint: 20, dill: 10,
  mayonnaise: 220, mayo: 220, yoghurt: 245, yogurt: 245, 'greek yoghurt': 245, 'greek yogurt': 245,
  'sour cream': 230, 'soured cream': 230, 'crème fraîche': 230, 'creme fraiche': 230,
  blueberries: 150, strawberries: 150, raspberries: 125, berries: 145,
};

function singular(w) {
  if (/ies$/.test(w)) return w.slice(0, -3) + 'y';
  if (/(oes|ches|shes)$/.test(w)) return w.slice(0, -2);
  if (/[^s]s$/.test(w)) return w.slice(0, -1);
  return w;
}

// The table again, keyed with every word made singular ("rolled oats" → "rolled oat").
const singularKey = (s) => s.split(/\s+/).map(singular).join(' ');
const CUP_GRAMS_SINGULAR = Object.fromEntries(Object.entries(CUP_GRAMS).map(([k, v]) => [singularKey(k), v]));

/** Grams per cup if this food is usually measured by volume, else null. */
export function cupGrams(foodName) {
  const name = String(foodName || '').toLowerCase().trim();
  if (!name) return null;
  const words = singularKey(name).split(' ');
  // the longest key the name ends with ("light brown sugar" before "sugar")
  for (let n = words.length; n > 0; n--) {
    const key = words.slice(-n).join(' ');
    if (CUP_GRAMS_SINGULAR[key]) return CUP_GRAMS_SINGULAR[key];
  }
  return null;
}

// ---------------------------------------------------------------- rounding

/** Round to the nearest quarter or third, whichever is closer (never 0). */
function snapKitchen(v) {
  if (v >= 4) return Math.max(0.5, Math.round(v * 2) / 2);
  const q = Math.round(v * 4) / 4, t = Math.round(v * 3) / 3;
  const best = Math.abs(q - v) <= Math.abs(t - v) ? q : t;
  return best || 0.25;
}
const snap = (v, step) => Math.max(step, Math.round(v / step) * step);

/** Grams → [amount, unit] in oz/lb (or cups etc. for foods measured by volume). */
export function imperialMass(grams, foodName) {
  const gpc = cupGrams(foodName);
  if (gpc) {
    const cups = grams / gpc;
    if (cups >= 0.24) return [snapKitchen(cups), 'cup'];
    const tbsp = cups * 16;
    if (tbsp >= 0.9) return [snap(tbsp, 0.5), 'tbsp'];
    return [snap(tbsp * 3, 0.25), 'tsp'];
  }
  const oz = grams / G_PER_OZ;
  if (oz >= 15) return [snap(oz / 16, 0.25), 'lb'];
  if (oz >= 4) return [Math.round(oz), 'oz'];
  if (oz >= 1) return [snap(oz, 0.5), 'oz'];
  return [snap(oz, 0.25), 'oz'];
}

/** Millilitres → [amount, unit] in cups / tbsp / tsp. */
export function imperialVolume(ml) {
  if (ml < 14) return [snap(ml / ML_PER_TSP, 0.25), 'tsp'];
  if (ml < 59) return [snap(ml / ML_PER_TBSP, 0.5), 'tbsp'];
  return [snapKitchen(ml / ML_PER_CUP), 'cup'];
}

const TO_GRAMS = { gram: 1, kilogram: 1000, milligram: 0.001 };
const TO_ML = { millilitre: 1, litre: 1000 };

/** For a metric ingredient: [amount, unit] to show instead, or null to leave it as it is. */
export function imperialAmount(qty, unitName, foodName) {
  if (prefs.units !== 'imperial' || !(qty > 0)) return null;
  const u = String(unitName || '').toLowerCase();
  if (TO_GRAMS[u]) return imperialMass(qty * TO_GRAMS[u], foodName);
  if (TO_ML[u]) return imperialVolume(qty * TO_ML[u]);
  return null;
}

// ---------------------------------------------------------------- free text (steps, notes)

const FRACS = { 0.25: '¼', 0.5: '½', 0.75: '¾' };
const THIRDS = [[1 / 3, '⅓'], [2 / 3, '⅔']];
function fracText(v) {
  const whole = Math.floor(v + 1e-9);
  const rest = v - whole;
  let txt = '';
  if (rest > 0.01) {
    txt = FRACS[Math.round(rest * 100) / 100] || (THIRDS.find(([x]) => Math.abs(x - rest) < 0.02) || [])[1] || '';
    if (!txt) return String(Math.round(v * 10) / 10);
  }
  return whole ? `${whole}${txt}` : txt || '0';
}
const plural = (unit, v) => (unit === 'cup' && v > 1 ? 'cups' : unit);

function toF(c) {
  const f = c * 9 / 5 + 32;
  return f >= 250 ? Math.round(f / 25) * 25 : Math.round(f / 5) * 5;
}

function inches(cm) {
  const v = cm / 2.54;
  if (v < 1) return snap(v, 0.25);
  if (v < 3) return snap(v, 0.5);
  return Math.round(v);
}

const NUM = String.raw`(\d+(?:[.,]\d+)?)`;
const RANGE = String.raw`${NUM}(?:\s*(?:-|–|to)\s*${NUM})?`;
const RX_C_FAN_BRACKET = /(\d{2,3})\s*°\s*C\s*\(\s*(\d{2,3})\s*°\s*C\s*fan\s*\)/gi;
const RX_C_FAN = /(\d{2,3})\s*°\s*C\s*fan\b/gi;
const RX_C = /(\d{2,3})\s*°\s*C\b/gi;
const RX_DIM = new RegExp(String.raw`${NUM}\s*(?:x|×|by)\s*${NUM}\s*cm\b`, 'gi');
const RX_CM = new RegExp(String.raw`${RANGE}\s*(cm|mm)\b`, 'gi');
const RX_AMOUNT = new RegExp(String.raw`${RANGE}\s*(kg|g|ml|l|litres?|liters?|millilitres?|milliliters?|grams?|kilograms?)\b`, 'gi');
const num = (s) => parseFloat(String(s).replace(',', '.'));

/** Convert temperatures, sizes and amounts in a sentence to the chosen units. */
export function unitsText(text) {
  let t = String(text ?? '');
  if (!t) return t;
  if (prefs.temperature === 'f') {
    t = t.replace(RX_C_FAN_BRACKET, (_, c) => `${toF(+c)}°F`)
      .replace(RX_C_FAN, (_, c) => `${toF(+c + 20)}°F`)
      .replace(RX_C, (_, c) => `${toF(+c)}°F`);
  }
  if (prefs.units === 'imperial') {
    t = t.replace(RX_DIM, (_, a, b) => `${fracText(inches(num(a)))} x ${fracText(inches(num(b)))} inch`)
      .replace(RX_CM, (_, a, b, unit) => {
        const k = unit.toLowerCase() === 'mm' ? 0.1 : 1;
        const x = fracText(inches(num(a) * k));
        const y = b ? fracText(inches(num(b) * k)) : null;
        return `${y && y !== x ? `${x}–${y}` : x} inch`;
      })
      .replace(RX_AMOUNT, (whole, a, b, unit) => {
        const u = unit.toLowerCase();
        const mass = /^(kg|g|grams?|kilograms?)$/.test(u);
        const k = /^(kg|kilograms?)$/.test(u) || /^(l|litres?|liters?)$/.test(u) ? 1000 : 1;
        const conv = (v) => (mass ? imperialMass(v * k, '') : imperialVolume(v * k));
        const hi = conv(num(b || a));
        const lo = b ? conv(num(a)) : null;
        // a range keeps one unit: the one that suits the bigger number
        if (lo && lo[1] !== hi[1]) return whole;
        const amount = lo && lo[0] !== hi[0] ? `${fracText(lo[0])}–${fracText(hi[0])}` : fracText(hi[0]);
        return `${amount} ${plural(hi[1], hi[0])}`;
      });
  }
  return t;
}

/** Short label for the current choice, e.g. for buttons. */
export const unitsLabel = () => (prefs.units === 'imperial' ? 'Imperial' : 'Metric');
