import { api } from '../api.js';
import { prefs, saveSettings } from '../settings.js';
import { imperialMass, imperialVolume } from '../units.js';
import { esc, fmtFraction } from '../format.js';
import { icon } from '../icons.js';
import { $, $$, toast, busy, openDialog, confirmDialog, PAGE_SM, H1 } from '../ui.js';
import { setTitle, me, signOut } from '../app.js';

const ex = ([q, u]) => `${fmtFraction(q)} ${u === 'cup' && q > 1 ? 'cups' : u}`;

const UNITS = [
  ['metric', 'Metric', 'Grams, millilitres, centimetres', `250 g flour · 400 ml stock · 500 g beef mince · 23 x 33 cm tin`],
  ['imperial', 'Imperial', 'Cups, spoons, ounces, pounds, inches', `${ex(imperialMass(250, 'flour'))} flour · ${ex(imperialVolume(400))} stock · ${ex(imperialMass(500, 'beef mince'))} beef mince · 9 x 13 inch tin`],
];
const TEMPS = [
  ['c', '°C', 'With the fan oven temperature', '180°C (160°C fan)'],
  ['f', '°F', 'Fahrenheit', '350°F'],
];

const H2 = 'text-lg font-bold';
const LABEL = 'mb-1.5 block text-sm font-semibold';

function choice(group, [value, label, sub, example]) {
  const on = prefs[group] === value;
  return `<button type="button" class="opt flex w-full cursor-pointer items-start gap-3 rounded-[3px] border border-line bg-paper px-4 py-3 text-left hover:border-ink aria-pressed:border-ink aria-pressed:shadow-[inset_0_0_0_1px_var(--c-ink)]" data-group="${group}" data-value="${value}" aria-pressed="${on}">
    <span class="mt-0.5 grid size-5 flex-none place-items-center rounded-full border border-line2 ${on ? 'border-ink bg-ink text-paper' : ''}">${on ? icon('check', 'size-3.5') : ''}</span>
    <span class="min-w-0"><span class="block font-semibold">${label} <span class="font-normal text-mute">· ${sub}</span></span>
    <span class="mt-1 block font-mono text-xs text-mute">${example}</span></span></button>`;
}

/** A dialog's inputs by name. */
const fields = (root) => Object.fromEntries($$('[name]', root).map((el) => [el.name, el]));

function personRow(p) {
  const self = me && p.id === me.id;
  return `<li class="flex items-center gap-3 py-3" data-id="${esc(p.id)}">
    <span class="grid size-9 flex-none place-items-center rounded-full bg-wash font-semibold text-ink2">${esc((p.fullName || p.username || '?').trim()[0].toUpperCase())}</span>
    <span class="min-w-0 flex-1"><span class="block truncate font-medium">${esc(p.fullName)}${self ? ' <span class="font-normal text-mute">(you)</span>' : ''}</span>
      <span class="block truncate font-mono text-xs text-mute">${esc(p.username)} · ${p.admin ? 'admin' : 'member'}${p.locked ? ' · <span class="text-bad">locked</span>' : ''}</span></span>
    ${self ? '' : `<button type="button" class="btn small ghost" data-act="setpw">Set password</button>
    <button type="button" class="icon-btn" data-act="remove" title="Remove ${esc(p.fullName)}" aria-label="Remove ${esc(p.fullName)}">${icon('trash')}</button>`}
  </li>`;
}

export async function settingsView(view) {
  setTitle('Settings');
  let people = null;

  const draw = () => {
    view.innerHTML = `
    <div class="${PAGE_SM}">
      <h1 class="${H1}">Settings</h1>

      <section class="mt-8">
        <h2 class="${H2}">Account</h2>
        <div class="mt-3 flex flex-wrap items-center gap-3 rounded-[3px] border border-line px-4 py-3">
          <span class="min-w-0 flex-1"><span class="block font-semibold">${esc(me.fullName)}</span>
          <span class="block font-mono text-xs text-mute">${esc(me.username)}${me.email ? ` · ${esc(me.email)}` : ''} · ${me.admin ? 'admin' : 'member'}${me.household ? ` · ${esc(me.household)} household` : ''}</span></span>
          <button type="button" class="btn small" id="pw">Change password</button>
          <button type="button" class="btn small" id="out">Sign out</button>
        </div>
      </section>

      <section class="mt-8">
        <h2 class="${H2}">Units</h2>
        <p class="mt-1 text-sm text-mute">How amounts are shown in recipes, cook mode, the shopping list, exports and PDFs.</p>
        <div class="mt-3 grid gap-2">${UNITS.map((u) => choice('units', u)).join('')}</div>
      </section>
      <section class="mt-8">
        <h2 class="${H2}">Oven temperature</h2>
        <div class="mt-3 grid gap-2 sm:grid-cols-2">${TEMPS.map((t) => choice('temperature', t)).join('')}</div>
        <div class="mt-4 text-sm leading-relaxed text-ink2">
          <p>Recipes are always saved in metric, so switching back and forth never changes them. Imperial amounts are rounded to what you'd measure: flour, sugar, rice and cheese in cups; meat and vegetables in ounces and pounds; liquids in cups and spoons.</p>
          <p class="mt-2">When you add or edit a recipe, type amounts either way. Cups, ounces, pounds and °F are converted to metric when you save.</p>
          <p class="mt-2 text-mute">Units are shared by everyone in your household.</p>
        </div>
      </section>

      ${me.admin ? `<section class="mt-10 border-t border-ink pt-6">
        <div class="flex items-center justify-between gap-3"><h2 class="${H2}">People</h2>
          <button type="button" class="btn small primary" id="add">${icon('plus')}<span>Add a person</span></button></div>
        <p class="mt-1 text-sm text-mute">Everyone signs in with their own account. New people join your household (${esc(me.household || '')}).</p>
        <ul class="mt-3 divide-y divide-line border-y border-line" id="people">${people ? people.map(personRow).join('') : '<li class="py-3"><div class="skel h-9"></div></li>'}</ul>
        ${people && people.some((p) => p.locked) ? '<button type="button" class="linkish mt-3 text-sm" id="unlock">Unlock locked accounts</button>' : ''}
      </section>` : ''}
    </div>`;
  };

  async function loadPeople() {
    if (!me.admin) return;
    try { people = await api.people(); } catch (err) { toast(err.message, 'error'); people = []; }
    draw();
  }

  async function changePassword() {
    let saved = false;
    await openDialog({
      title: 'Change password',
      body: `<div class="grid gap-3" id="pwf">
        <label><span class="${LABEL}">Current password</span><input type="password" name="cur" autocomplete="current-password"></label>
        <label><span class="${LABEL}">New password</span><input type="password" name="new" autocomplete="new-password" minlength="8"></label>
        <label><span class="${LABEL}">New password again</span><input type="password" name="again" autocomplete="new-password"></label>
        <p class="hidden text-sm text-bad" id="pwerr" role="alert"></p>
        <div class="flex justify-end"><button type="button" class="btn primary" id="pwsave">Change password</button></div></div>`,
      onOpen(d, close) {
        const f = fields(d);
        $('#pwsave', d).addEventListener('click', async (e) => {
          const err = $('#pwerr', d);
          const fail = (m) => { err.textContent = m; err.classList.remove('hidden'); };
          if (f.new.value.length < 8) return fail('Use at least 8 characters.');
          if (f.new.value !== f.again.value) return fail('The new passwords don’t match.');
          busy(e.target, true);
          try { await api.changePassword(f.cur.value, f.new.value); saved = true; close('ok'); }
          catch (ex2) { busy(e.target, false); fail(ex2.message); }
        });
      },
    });
    if (saved) toast('Password changed');
  }

  async function addPerson() {
    let added = null;
    await openDialog({
      title: 'Add a person',
      body: `<div class="grid gap-3" id="pf">
        <label><span class="${LABEL}">Name</span><input name="fullName" autocomplete="off" placeholder="e.g. Sam"></label>
        <label><span class="${LABEL}">Username</span><input name="username" autocomplete="off" autocapitalize="none" spellcheck="false"></label>
        <label><span class="${LABEL}">Email</span><input name="email" type="email" autocomplete="off"></label>
        <label><span class="${LABEL}">Password</span><input name="password" type="text" autocomplete="new-password" spellcheck="false" placeholder="At least 8 characters"></label>
        <label class="flex cursor-pointer items-center gap-2.5 text-sm text-ink2"><input type="checkbox" name="admin" class="size-4 accent-[var(--c-ink)]"> Admin (can add and remove people)</label>
        <p class="hidden text-sm text-bad" id="perr" role="alert"></p>
        <div class="flex justify-end"><button type="button" class="btn primary" id="psave">Add</button></div></div>`,
      onOpen(d, close) {
        const f = fields(d);
        f.fullName.focus();
        f.fullName.addEventListener('input', () => {
          if (!f.username.dataset.touched) f.username.value = f.fullName.value.toLowerCase().replace(/[^a-z0-9]+/g, '');
        });
        f.username.addEventListener('input', () => { f.username.dataset.touched = '1'; });
        $('#psave', d).addEventListener('click', async (e) => {
          const err = $('#perr', d);
          busy(e.target, true);
          try {
            added = await api.addPerson({ fullName: f.fullName.value, username: f.username.value, email: f.email.value, password: f.password.value, admin: f.admin.checked });
            close('ok');
          } catch (ex2) { busy(e.target, false); err.textContent = ex2.message; err.classList.remove('hidden'); }
        });
      },
    });
    if (added) { toast(`Added ${added.fullName}. They can sign in now.`); loadPeople(); }
  }

  async function setPassword(p) {
    let done = false;
    await openDialog({
      title: `New password for ${p.fullName}`,
      body: `<div class="grid gap-3" id="spf">
        <label><span class="${LABEL}">New password</span><input name="pw" type="text" autocomplete="new-password" spellcheck="false" placeholder="At least 8 characters"></label>
        <p class="text-sm text-mute">Tell them the new password. They can change it in Settings after signing in.</p>
        <p class="hidden text-sm text-bad" id="sperr" role="alert"></p>
        <div class="flex justify-end"><button type="button" class="btn primary" id="spsave">Set password</button></div></div>`,
      onOpen(d, close) {
        const f = fields(d);
        f.pw.focus();
        $('#spsave', d).addEventListener('click', async (e) => {
          busy(e.target, true);
          try { await api.setPersonPassword(p.id, f.pw.value); done = true; close('ok'); }
          catch (ex2) { busy(e.target, false); const err = $('#sperr', d); err.textContent = ex2.message; err.classList.remove('hidden'); }
        });
      },
    });
    if (done) toast(`Password set for ${p.fullName}`);
  }

  draw();
  loadPeople();

  view.addEventListener('click', async (e) => {
    if (e.target.closest('#out')) return signOut();
    if (e.target.closest('#pw')) return changePassword();
    if (e.target.closest('#add')) return addPerson();
    if (e.target.closest('#unlock')) {
      try { const r = await api.unlockPeople(); toast(`Unlocked ${r.unlocked || 0}`); loadPeople(); } catch (err) { toast(err.message, 'error'); }
      return;
    }
    const row = e.target.closest('[data-id]');
    const act = e.target.closest('[data-act]');
    if (row && act) {
      const p = people.find((x) => x.id === row.dataset.id);
      if (act.dataset.act === 'setpw') return setPassword(p);
      if (act.dataset.act === 'remove') {
        if (!(await confirmDialog(`Remove ${p.fullName}?`, `${p.fullName} won’t be able to sign in any more.`, 'Remove'))) return;
        try { await api.removePerson(p.id); toast(`Removed ${p.fullName}`); loadPeople(); } catch (err) { toast(err.message, 'error'); }
      }
      return;
    }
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
