import { esc } from './format.js';
import { icon } from './icons.js';
import { $, openDialog, toast, busy } from './ui.js';
import { api } from './api.js';

function copyText(text, ta) {
  // navigator.clipboard only exists on HTTPS pages; the select-and-copy route works on plain HTTP too.
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).then(() => true, () => legacy());
  return Promise.resolve(legacy());
  function legacy() {
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    return ok;
  }
}

function download(name, text) {
  saveBlob(name, new Blob([text], { type: 'text/plain;charset=utf-8' }));
}

/** Save a Blob as a file (works on plain HTTP too). */
export function saveBlob(name, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

/** Show a list as plain text with Copy / Download / Share. */
export function exportDialog({ title, heading, subheading, lines, filename }) {
  const text = [heading, '', ...lines.map((l) => `• ${l}`)].filter((l, i) => i > 0 || l).join('\n').trim() + '\n';
  const canShare = !!(navigator.share && window.isSecureContext);
  return openDialog({
    title,
    body: `
      <p class="text-sm text-mute">${lines.length} item${lines.length === 1 ? '' : 's'}. Copy it into a message or notes app.</p>
      <textarea class="export-text mt-3 font-mono !text-sm" readonly rows="${Math.min(14, lines.length + 3)}">${esc(text)}</textarea>
      <div class="mt-3 flex flex-wrap gap-2">
        <button type="button" class="btn primary" data-act="copy">${icon('check')}<span>Copy</span></button>
        <button type="button" class="btn" data-act="pdf">${icon('pdf')}<span>PDF</span></button>
        <button type="button" class="btn" data-act="download">${icon('text')}<span>.txt</span></button>
        ${canShare ? `<button type="button" class="btn" data-act="share">${icon('external')}<span>Share</span></button>` : ''}
      </div>`,
    onOpen(d) {
      const ta = $('.export-text', d);
      d.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-act]');
        if (!b) return;
        if (b.dataset.act === 'copy') {
          const ok = await copyText(text, ta);
          if (ok) { b.querySelector('span').textContent = 'Copied'; toast('Copied'); }
          else toast('Couldn’t copy automatically. The text is selected, so copy it from there.', 'error');
        } else if (b.dataset.act === 'pdf') {
          busy(b, true, 'Making PDF');
          try {
            const blob = await api.listPdf({ heading, subheading: subheading || '', lines, filename: filename.replace(/\.txt$/, '') });
            saveBlob(filename.replace(/\.txt$/, '.pdf'), blob);
          } catch (err) { toast(err.message, 'error'); }
          busy(b, false);
        } else if (b.dataset.act === 'download') {
          download(filename, text);
        } else if (b.dataset.act === 'share') {
          try { await navigator.share({ title: heading, text }); } catch { /* cancelled */ }
        }
      });
    },
  });
}
