import { esc, ingredientHTML, ingredientParts, fmtNum } from './format.js';
import { unitsText } from './units.js';
import { icon } from './icons.js';
import { $, $$, toast } from './ui.js';

// ---------------------------------------------------------------- which ingredients a step mentions

const ADJ = /^(?:dried|fresh|ground|chopped|frozen|smoked|boneless|skinless|large|small|medium|unsalted|salted|extra virgin|light|dark|plain|fine|coarse|whole|cooked|raw|tinned|canned|grated|minced|sliced|diced|baby|ripe|lean)\s+/;
const GENERIC = new Set(['powder', 'sauce', 'juice', 'stock', 'flakes', 'seeds', 'leaves', 'paste', 'oil', 'ground', 'fresh', 'dried', 'black', 'white', 'green', 'red', 'yellow', 'large', 'small', 'cloves', 'clove', 'extra', 'virgin', 'plain', 'sea', 'cream', 'cheese', 'sugar', 'flour', 'water', 'mixed', 'spice', 'herbs', 'baby', 'light', 'dark']);
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function stepMatcher(ings) {
  const full = [], partial = [];
  ings.forEach((ing, i) => {
    const f = ing.food;
    if (!f || !f.name) return;
    const names = new Set([f.name, f.pluralName].filter(Boolean).map((s) => s.toLowerCase()));
    for (const n of [...names]) {
      const s = n.replace(ADJ, '');
      if (s !== n && s.length >= 3) names.add(s);
    }
    for (const n of names) full.push({ i, n });
    for (const n of names) {
      const words = n.split(/\s+/);
      if (words.length > 1) for (const w of words) if (w.length >= 4 && !GENERIC.has(w)) partial.push({ i, n: w });
    }
  });
  full.sort((a, b) => b.n.length - a.n.length);
  partial.sort((a, b) => b.n.length - a.n.length);
  const cands = [...full, ...partial].map((c) => ({ ...c, re: new RegExp(`\\b${escRe(c.n)}(?:e?s)?\\b`, 'g') }));
  return (text) => {
    const lower = (text || '').toLowerCase();
    const taken = [];
    const found = new Set();
    for (const c of cands) {
      if (found.has(c.i)) continue;
      c.re.lastIndex = 0;
      let m;
      while ((m = c.re.exec(lower))) {
        const s = m.index, e = s + m[0].length;
        if (taken.some(([a, b]) => s < b && e > a)) continue;
        taken.push([s, e]);
        found.add(c.i);
        break;
      }
    }
    return [...found].sort((a, b) => a - b);
  };
}

// ---------------------------------------------------------------- durations in a step

export function findDurations(text) {
  const out = [];
  const rx = /(\d+(?:\.\d+)?|an?|one|half an?)\s*(?:(?:-|–|to)\s*(\d+(?:\.\d+)?)\s*)?(hours?|hrs?|minutes?|mins?|seconds?|secs?)\b/gi;
  let m;
  while ((m = rx.exec(text || ''))) {
    const word = m[1].toLowerCase();
    const n = word.startsWith('half') ? 0.5 : /^(an?|one)$/.test(word) ? 1 : parseFloat(m[1]);
    const unit = m[3].toLowerCase();
    const mult = unit.startsWith('h') ? 3600 : unit.startsWith('s') ? 1 : 60;
    const secs = Math.round(n * mult);
    if (secs < 5 || secs > 24 * 3600) continue;
    const label = m[2] ? `${fmtNum(n)}–${m[2]} ${unit.startsWith('h') ? 'hr' : unit.startsWith('s') ? 'sec' : 'min'}` : null;
    if (!out.some((o) => o.secs === secs)) out.push({ secs, label });
  }
  return out;
}

const clock = (s) => {
  s = Math.max(0, Math.ceil(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
};
const nice = (secs) => (secs >= 3600 ? `${fmtNum(secs / 3600)} hr` : secs >= 60 ? `${fmtNum(secs / 60)} min` : `${secs} sec`);

// ---------------------------------------------------------------- timers (they keep running if cook mode is closed)

const timers = [];
let tickHandle = null;
let audio = null;

function beep() {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const t0 = audio.currentTime;
    for (let k = 0; k < 3; k++) {
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = 'sine';
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.0001, t0 + k * 0.45);
      g.gain.exponentialRampToValueAtTime(0.35, t0 + k * 0.45 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + k * 0.45 + 0.3);
      o.connect(g).connect(audio.destination);
      o.start(t0 + k * 0.45);
      o.stop(t0 + k * 0.45 + 0.32);
    }
  } catch { /* no audio */ }
  if (navigator.vibrate) navigator.vibrate([300, 150, 300, 150, 600]);
}

function timerBar() {
  let bar = $('#timerbar');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'timerbar';
    bar.className = 'timerbar';
    bar.setAttribute('aria-live', 'polite');
    document.body.appendChild(bar);
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('[data-t]');
      if (!b) return;
      const t = timers.find((x) => x.id === +b.dataset.t);
      if (!t) return;
      if (e.target.closest('.t-x') || t.finished) {
        timers.splice(timers.indexOf(t), 1);
      } else if (t.paused) {
        t.end = Date.now() + t.left * 1000;
        t.paused = false;
      } else {
        t.left = (t.end - Date.now()) / 1000;
        t.paused = true;
      }
      drawTimers();
    });
  }
  return bar;
}

function drawTimers() {
  const bar = timerBar();
  bar.classList.toggle('show', timers.length > 0);
  bar.innerHTML = timers.map((t) => {
    const left = t.paused ? t.left : (t.end - Date.now()) / 1000;
    return `<div class="tmr ${t.finished ? 'ring' : ''} ${t.paused ? 'paused' : ''}">
      <button class="t-main" data-t="${t.id}" aria-label="${t.finished ? 'Dismiss timer' : t.paused ? 'Resume timer' : 'Pause timer'}">
        ${icon(t.finished ? 'check' : t.paused ? 'play' : 'timer')}
        <span class="t-time">${t.finished ? 'Done' : clock(left)}</span><span class="t-label">${esc(t.label)}</span></button>
      <button class="t-x" data-t="${t.id}" aria-label="Stop timer">${icon('x')}</button></div>`;
  }).join('');
  if (timers.length && !tickHandle) tickHandle = setInterval(tick, 500);
  if (!timers.length && tickHandle) { clearInterval(tickHandle); tickHandle = null; }
}

function tick() {
  const now = Date.now();
  for (const t of timers) {
    if (!t.finished && !t.paused && now >= t.end) {
      t.finished = true;
      beep();
      toast(`Timer done: ${t.label}`);
    }
  }
  if (timers.some((t) => t.finished) && now % 6000 < 500) beep();
  drawTimers();
}

let timerId = 0;
function startTimer(secs, label) {
  timers.push({ id: ++timerId, end: Date.now() + secs * 1000, label, paused: false, finished: false, left: secs });
  drawTimers();
  // unlock audio on this tap so the alarm can play later
  try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch { /* ignore */ }
}

// ---------------------------------------------------------------- keep the screen on

let wakeLock = null;
let video = null;
async function stayAwake(on) {
  if (on) {
    if ('wakeLock' in navigator && window.isSecureContext) {
      try { wakeLock = await navigator.wakeLock.request('screen'); return; } catch { /* fall through */ }
    }
    // Plain-HTTP fallback: a silent looping video keeps phones from dimming.
    if (!video) {
      video = document.createElement('video');
      video.setAttribute('playsinline', '');
      video.setAttribute('muted', '');
      video.muted = true;
      video.loop = true;
      video.className = 'keepawake';
      video.src = '/keepawake.mp4';
      document.body.appendChild(video);
    }
    try { await video.play(); } catch { /* ignore */ }
  } else {
    if (wakeLock) { try { await wakeLock.release(); } catch { /* ignore */ } wakeLock = null; }
    if (video) video.pause();
  }
}

// ---------------------------------------------------------------- the overlay

export function openCook(r, factor, ticks) {
  const steps = (r.recipeInstructions || []).filter((s) => (s.text || '').trim());
  if (!steps.length) return;
  const ings = r.recipeIngredient || [];
  const match = stepMatcher(ings);
  let at = 0;
  let open = true;

  const el = document.createElement('div');
  el.className = 'cook';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', `Cooking ${r.name}`);
  el.innerHTML = `
    <header class="flex items-center gap-3 border-b border-line px-3 py-2 sm:px-5">
      <button class="icon-btn" data-act="close" aria-label="Close cook mode">${icon('x')}</button>
      <div class="flex min-w-0 flex-1 flex-col leading-tight"><span class="truncate font-semibold">${esc(r.name)}</span><span class="sr-only" id="ck-count"></span></div>
      <button class="btn small" data-act="ings">${icon('list')}<span>Ingredients</span></button>
    </header>
    <div class="h-[3px] bg-line"><span id="ck-bar" class="block h-full bg-ink transition-[width] duration-200"></span></div>
    <main class="flex-1 overflow-y-auto" id="ck-main"></main>
    <footer class="grid grid-cols-[1fr_2fr] gap-2 border-t border-line px-3 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))] sm:px-5">
      <button class="btn big" data-act="prev">${icon('back')}<span>Back</span></button>
      <button class="btn primary big" data-act="next"><span>Next</span>${icon('next')}</button>
    </footer>
    <aside class="cook-drawer" id="ck-drawer" aria-hidden="true">
      <div class="flex items-center justify-between py-3"><h2 class="text-lg font-bold">Ingredients</h2><button class="icon-btn" data-act="ings" aria-label="Close">${icon('x')}</button></div>
      <ul class="-mx-1 flex-1 divide-y divide-line overflow-y-auto border-t border-line px-1">${ings.map((ing, i) => {
        const p = ingredientParts(ing, factor);
        if (!p.plain) return '';
        return `${ing.title ? `<li class="ing-title">${esc(ing.title)}</li>` : ''}<li><label class="ing ${ticks.has(i) ? 'got' : ''}"><input type="checkbox" data-i="${i}" ${ticks.has(i) ? 'checked' : ''}><span class="box">${icon('check')}</span><span class="ing-text">${ingredientHTML(ing, factor)}</span></label></li>`;
      }).join('')}</ul>
    </aside>`;
  document.body.appendChild(el);
  document.documentElement.classList.add('cooking');
  stayAwake(true);
  history.pushState({ hobCook: true }, '', location.href);

  function draw() {
    const s = steps[at];
    const used = match(s.text);
    const durs = findDurations(s.text);
    $('#ck-count', el).textContent = `Step ${at + 1} of ${steps.length}`;
    $('#ck-bar', el).style.width = `${((at + 1) / steps.length) * 100}%`;
    $('#ck-main', el).innerHTML = `<div class="mx-auto max-w-3xl px-5 py-8 sm:px-8 sm:py-14">
      <p class="font-mono text-sm text-mute">${String(at + 1).padStart(2, '0')} / ${String(steps.length).padStart(2, '0')}${s.title ? ` · ${esc(s.title)}` : ''}</p>
      <p class="mt-4 text-[24px] leading-[1.45] font-medium tracking-tight text-pretty sm:text-[32px]">${esc(unitsText(s.text))}</p>
      ${durs.length ? `<div class="mt-8 flex flex-wrap gap-2">${durs.map((d) => `<button class="btn timer-btn !border-ink" data-secs="${d.secs}">${icon('timer')}<span class="font-mono">${esc(d.label || nice(d.secs))}</span></button>`).join('')}</div>` : ''}
      ${used.length ? `<div class="mt-10 border-t border-line pt-4"><p class="font-mono text-xs uppercase tracking-wider text-mute">In this step</p><ul class="mt-2 divide-y divide-line">${used.map((i) => `<li class="ing-text py-2">${ingredientHTML(ings[i], factor)}</li>`).join('')}</ul></div>` : ''}
    </div>`;
    $('[data-act=prev]', el).disabled = at === 0;
    const next = $('[data-act=next]', el);
    next.innerHTML = at === steps.length - 1 ? `${icon('check')}<span>Finish</span>` : `<span>Next</span>${icon('next')}`;
    $('#ck-main', el).scrollTop = 0;
  }

  function close(fromPop = false) {
    if (!open) return;
    open = false;
    el.remove();
    document.documentElement.classList.remove('cooking');
    stayAwake(false);
    window.removeEventListener('popstate', onPop);
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onVis);
    if (!fromPop && history.state && history.state.hobCook) history.back();
  }
  const onPop = () => close(true);
  const onVis = () => { if (document.visibilityState === 'visible' && open) stayAwake(true); };
  const onKey = (e) => {
    if (e.target.closest('input, textarea')) return;
    if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); if (at < steps.length - 1) { at++; draw(); } }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); if (at > 0) { at--; draw(); } }
    else if (e.key === 'Escape') { if (el.classList.contains('drawer-open')) el.classList.remove('drawer-open'); else close(); }
  };
  window.addEventListener('popstate', onPop);
  document.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', onVis);

  el.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]');
    const tb = e.target.closest('.timer-btn');
    if (tb) {
      const secs = +tb.dataset.secs;
      startTimer(secs, `Step ${at + 1} · ${nice(secs)}`);
      toast(`Timer started: ${nice(secs)}`);
      return;
    }
    if (!a) return;
    const act = a.dataset.act;
    if (act === 'close') close();
    else if (act === 'prev' && at > 0) { at--; draw(); }
    else if (act === 'next') {
      if (at < steps.length - 1) { at++; draw(); } else { close(); toast('Enjoy your tea!'); }
    } else if (act === 'ings') {
      const openNow = el.classList.toggle('drawer-open');
      $('#ck-drawer', el).setAttribute('aria-hidden', String(!openNow));
    }
  });
  el.addEventListener('change', (e) => {
    const cb = e.target.closest('input[type=checkbox][data-i]');
    if (!cb) return;
    ticks.toggle(+cb.dataset.i);
    cb.closest('.ing').classList.toggle('got', cb.checked);
    // keep the recipe page behind in step
    const behind = document.querySelector(`#ings input[data-i="${cb.dataset.i}"]`);
    if (behind) { behind.checked = cb.checked; behind.closest('.ing').classList.toggle('got', cb.checked); }
  });

  // swipe left/right between steps
  let sx = null, sy = null;
  const main = $('#ck-main', el);
  main.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  main.addEventListener('touchend', (e) => {
    if (sx == null) return;
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    sx = null;
    if (Math.abs(dx) < 60 || Math.abs(dy) > Math.abs(dx)) return;
    if (dx < 0 && at < steps.length - 1) { at++; draw(); }
    else if (dx > 0 && at > 0) { at--; draw(); }
  });

  draw();
}

export { drawTimers };
