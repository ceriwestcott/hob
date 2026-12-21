import { api } from '../api.js';
import { $, busy } from '../ui.js';
import { esc } from '../format.js';

/** Replace the page with the sign-in form. Resolves with the user once they've signed in. */
export function showLogin(message = '') {
  document.body.classList.add('signed-out');
  document.title = 'Sign in · Hob';
  const old = $('#view');
  const view = old.cloneNode(false);
  old.replaceWith(view);
  view.innerHTML = `
  <div class="mx-auto w-full max-w-sm px-4 pb-16 pt-12 sm:pt-24">
    <h1 class="text-[34px] font-bold leading-tight tracking-tight">Sign in</h1>
    <p class="mt-1 text-mute">Use your Mealie username (or email) and password.</p>
    ${message ? `<p class="mt-4 border-l-[3px] border-mark bg-wash px-3 py-2 text-sm">${esc(message)}</p>` : ''}
    <form id="login" class="mt-8 grid gap-4" novalidate>
      <label class="block"><span class="mb-1.5 block text-sm font-semibold">Username or email</span>
        <input name="username" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required data-enter></label>
      <label class="block"><span class="mb-1.5 block text-sm font-semibold">Password</span>
        <input name="password" type="password" autocomplete="current-password" required data-enter></label>
      <label class="flex cursor-pointer items-center gap-2.5 text-sm text-ink2">
        <input type="checkbox" name="remember" checked class="size-4 accent-[var(--c-ink)]"> Keep me signed in on this device</label>
      <p id="err" class="hidden border-l-[3px] border-bad bg-badwash px-3 py-2 text-sm" role="alert"></p>
      <button class="btn primary big w-full" id="go">Sign in</button>
    </form>
    <p class="mt-8 text-sm leading-relaxed text-mute">Forgotten your password? Whoever runs Hob can set a new one in Settings → People.</p>
  </div>`;
  const form = $('#login', view);
  setTimeout(() => form.username.focus(), 50);
  return new Promise((resolve) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = $('#err', view);
      err.classList.add('hidden');
      const username = form.username.value.trim();
      const password = form.password.value;
      if (!username || !password) {
        err.textContent = 'Enter your username and password.';
        err.classList.remove('hidden');
        return;
      }
      const btn = $('#go', view);
      busy(btn, true, 'Signing in');
      try {
        const { user } = await api.login({ username, password, remember: form.remember.checked });
        document.body.classList.remove('signed-out');
        resolve(user);
      } catch (ex) {
        busy(btn, false);
        err.textContent = ex.message;
        err.classList.remove('hidden');
        form.password.select();
      }
    });
  });
}
