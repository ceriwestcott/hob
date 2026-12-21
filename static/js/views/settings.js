import { prefs, saveSettings } from '../settings.js';
import { imperialMass, imperialVolume } from '../units.js';
import { fmtFraction } from '../format.js';
import { icon } from '../icons.js';
import { $$, toast, PAGE_SM, H1 } from '../ui.js';
import { setTitle } from '../app.js';

const ex = ([q, u]) => `${fmtFraction(q)} ${u === 'cup' && q > 1 ? 'cups' : u}`;

const UNITS = [
  ['metric', 'Metric', 'Grams, millilitres, centimetres', `250 g flour · 400 ml stock · 500 g beef mince · 23 x 33 cm tin`],
  ['imperial', 'Imperial', 'Cups, spoons, ounces, pounds, inches', `${ex(imperialMass(250, 'flour'))} flour · ${ex(imperialVolume(400))} stock · ${ex(imperialMass(500, 'beef mince'))} beef mince · 9 x 13 inch tin`],
];
const TEMPS = [
  ['c', '°C', 'With the fan oven temperature', '180°C (160°C fan)'],
  ['f', '°F', 'Fahrenheit', '350°F'],
];

function choice(group, [value, label, sub, example]) {
  const on = prefs[group] === value;
  return `<button type="button" class="opt flex w-full cursor-pointer items-start gap-3 rounded-[3px] border border-line bg-paper px-4 py-3 text-left hover:border-ink aria-pressed:border-ink aria-pressed:shadow-[inset_0_0_0_1px_var(--c-ink)]" data-group="${group}" data-value="${value}" aria-pressed="${on}">
    <span class="mt-0.5 grid size-5 flex-none place-items-center rounded-full border border-line2 ${on ? 'border-ink bg-ink text-paper' : ''}">${on ? icon('check', 'size-3.5') : ''}</span>
    <span class="min-w-0"><span class="block font-semibold">${label} <span class="font-normal text-mute">· ${sub}</span></span>
    <span class="mt-1 block font-mono text-xs text-mute">${example}</span></span></button>`;
}

export async function settingsView(view) {
  setTitle('Settings');
  const draw = () => {
    view.innerHTML = `
    <div class="${PAGE_SM}">
      <h1 class="${H1}">Settings</h1>
      <section class="mt-8">
        <h2 class="text-lg font-bold">Units</h2>
        <p class="mt-1 text-sm text-mute">How amounts are shown in recipes, cook mode, the shopping list, exports and PDFs.</p>
        <div class="mt-3 grid gap-2">${UNITS.map((u) => choice('units', u)).join('')}</div>
      </section>
      <section class="mt-8">
        <h2 class="text-lg font-bold">Oven temperature</h2>
        <div class="mt-3 grid gap-2 sm:grid-cols-2">${TEMPS.map((t) => choice('temperature', t)).join('')}</div>
      </section>
      <div class="mt-8 border-t border-line pt-4 text-sm leading-relaxed text-ink2">
        <p>Recipes are always saved in metric, so switching back and forth never changes them. Imperial amounts are rounded to what you'd measure: flour, sugar, rice and cheese in cups; meat and vegetables in ounces and pounds; liquids in cups and spoons.</p>
        <p class="mt-2">When you add or edit a recipe, type amounts either way. Cups, ounces, pounds and °F are converted to metric when you save.</p>
        <p class="mt-2 text-mute">These settings are shared by everyone who uses Hob.</p>
      </div>
    </div>`;
  };
  draw();
  view.addEventListener('click', async (e) => {
    const b = e.target.closest('.opt');
    if (!b || b.getAttribute('aria-pressed') === 'true') return;
    const change = { [b.dataset.group]: b.dataset.value };
    // Picking a unit system also picks its usual temperature; that can still be changed after.
    if (b.dataset.group === 'units') change.temperature = b.dataset.value === 'imperial' ? 'f' : 'c';
    $$('.opt', view).forEach((x) => { x.disabled = true; });
    try {
      await saveSettings(change);
      toast('Saved');
    } catch (err) { toast(err.message, 'error'); }
    draw();
  });
}
