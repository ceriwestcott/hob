import { esc } from './format.js';
import { icon } from './icons.js';

/** Standard page wrapper classes. */
const PAGE_BASE = 'mx-auto w-full px-4 pb-16 pt-5 sm:px-6 sm:pt-8';
export const PAGE = `${PAGE_BASE} max-w-6xl`;
export const PAGE_MD = `${PAGE_BASE} max-w-3xl`;
export const PAGE_SM = `${PAGE_BASE} max-w-2xl`;
export const H1 = 'text-[28px] font-bold leading-tight tracking-tight sm:text-[34px]';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function toast(message, kind = '') {
  const box = $('#toasts');
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  el.textContent = message;
  box.appendChild(el);
  requestAnimationFrame(() => el.classList.add('in'));
  setTimeout(() => { el.classList.remove('in'); setTimeout(() => el.remove(), 300); }, kind === 'error' ? 6000 : 3200);
}

/** Open a modal. actions: [{label, value, kind}] ; resolves with the value (or null when dismissed). */
export function openDialog({ title, body = '', actions = [], wide = false, onOpen } = {}) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = `dlg ${wide ? 'wide' : ''}`;
    d.innerHTML = `
      <form method="dialog" class="dlg-inner" tabindex="-1" autofocus>
        <header class="dlg-head"><h2>${esc(title)}</h2>
          <button type="button" class="icon-btn" data-close aria-label="Close">${icon('x')}</button></header>
        <div class="dlg-body">${body}</div>
        ${actions.length ? `<footer class="dlg-foot">${actions.map((a) => `<button class="btn ${a.kind || ''}" value="${esc(a.value)}">${esc(a.label)}</button>`).join('')}</footer>` : ''}
      </form>`;
    document.body.appendChild(d);
    let result = null;
    const done = (v) => { result = v; d.close(); };
    d.addEventListener('close', () => { d.remove(); resolve(result === '__close' ? null : result); });
    d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-close]')) done(null); });
    // Enter in a text box shouldn't press whichever button happens to be first.
    $('form', d).addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.matches('input') && !e.target.matches('[data-enter]')) e.preventDefault();
    });
    $('form', d).addEventListener('submit', (e) => {
      const v = e.submitter ? e.submitter.value : null;
      result = v;
    });
    d.showModal();
    if (onOpen) onOpen(d, done);
  });
}

export async function confirmDialog(title, text, okLabel = 'Delete', danger = true) {
  const v = await openDialog({
    title,
    body: `<p class="text-ink2">${esc(text)}</p>`,
    actions: [{ label: 'Cancel', value: 'no', kind: 'ghost' }, { label: okLabel, value: 'yes', kind: danger ? 'danger' : 'primary' }],
  });
  return v === 'yes';
}

export function busy(btn, on, label) {
  if (!btn) return;
  if (on) {
    btn.dataset.label = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner" aria-hidden="true"></span>${label ? `<span>${esc(label)}</span>` : ''}`;
  } else {
    btn.disabled = false;
    if (btn.dataset.label != null) btn.innerHTML = btn.dataset.label;
  }
}

export function autoGrow(ta) {
  const fit = () => { ta.style.height = 'auto'; ta.style.height = `${ta.scrollHeight + 2}px`; };
  ta.addEventListener('input', fit);
  requestAnimationFrame(fit);
}

export function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}
