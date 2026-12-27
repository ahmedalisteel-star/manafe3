/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * complete-ui.js — PEB › "Complete for fabrication…": closes what an imported IFC file leaves open (complete.js, sizes from POST /ifc/complete)
 * as ONE undo step, then lists what was assumed, what only the designer can answer, and each proposal with the engineer's name, date and an
 * Approve button. NOT FOR ISSUE. The menu item's data-m3-state reads running / done / error (UI smoke).
 */
import { pebMenuItem } from './peb-menu.js';
import { build } from '../build.js';
import { ENGINE_URL } from './peb-frame.js';
import { completeFacts, applyCompletion, approveProposal } from './complete.js';

/* i18n-ignore-start: Manafe3 words */
export async function askEngine(body, fetchFn = globalThis.fetch, base = ENGINE_URL) {
  let r;
  try { r = await fetchFn(base + '/ifc/complete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
  catch { throw new Error(`The Manafe3 engine is not running at ${base}. Start everything with: python manafe3.py`); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('Engine: ' + (typeof data.detail === 'string' ? data.detail : `HTTP ${r.status}`));
  return data;
}
const el = (tag, text, more = {}) => Object.assign(document.createElement(tag), text == null ? {} : { textContent: text }, more);

export function mountComplete({ model, edit, print }) {
  if (document.querySelector('[data-m3-act="complete"]')) return;
  let busy = false;
  const show = () => {
    document.getElementById('m3-complete')?.remove();
    const c = model().state.m3complete, d = el('dialog', null, { id: 'm3-complete' }), close = el('button', 'Close', { type: 'button', className: 'btn-line btn-sm-dc' });
    d.style.cssText = 'max-width:760px;max-height:80vh;overflow:auto';
    close.addEventListener('click', () => { d.close(); d.remove(); });
    const list = (title, rows) => { if (!rows.length) return; const ul = el('ul'); for (const [a, b] of rows) { const li = el('li'); li.append(el('b', a), ' ' + b); ul.append(li); } d.append(el('h4', title), ul); };
    d.append(el('h3', 'Complete for fabrication - NOT FOR ISSUE'));
    list('Assumed by Manafe3, already on the sheets', c.items.map((i) => [`${i.id} ${i.title}:`, `${i.now} (${i.ref})`]));
    if (c.proposals.length) d.append(el('h4', 'Proposals: only the design engineer approves these'));
    for (const p of c.proposals) {
      const box = el('div'), name = el('input', null, { type: 'text', placeholder: 'Design engineer', maxLength: 60 }), date = el('input', null, { type: 'date' }), ok = el('button', 'Approve and add', { type: 'button', className: 'btn-line btn-sm-dc' });
      box.append(el('b', `${p.id} ${p.title}`), el('p', p.what.join(' ')), el('p', p.open));
      name.setAttribute('aria-label', 'Design engineer'); date.setAttribute('aria-label', 'Date'); ok.dataset.m3Approve = p.id;
      if (p.approved) box.append(el('p', `Approved by ${p.approved.by} ${p.approved.date}: ${p.placed} placed${p.left?.length ? `, no room at ${p.left.length}` : ''}.`)); else box.append(name, date, ok);
      ok.addEventListener('click', () => {
        try { let r = null; if (name.value.trim().length < 3) { name.focus(); print('The name of the design engineer who approves it is needed.'); return; }
          if (edit(`Approve ${p.id}`, (tx) => { r = approveProposal(tx, p.id, { by: name.value, date: date.value }); })) { print(`${p.id}: ${r.placed} placed${r.left.length ? `; no room at ${r.left.join(', ')}` : ''}.`); show(); } } catch (e) { print(e.message); }
      });
      d.append(box);
    }
    list('Only the design engineer can answer', c.questions.map((q) => [q.title + ':', q.text]));
    d.append(close); document.body.append(d); d.showModal();
  };
  const btn = pebMenuItem('complete', 'Complete for fabrication…', 'For an imported IFC building: closes what the file leaves open, with referenced assumptions (NOT FOR ISSUE)', async () => {
    if (busy) return;
    const s = model().state;
    if (s.m3complete) { show(); return; }
    if (!s.members.some((m) => m.m3ifc || m.bu?.fileSizes)) { print('Complete for fabrication: open an IFC building first (Import).'); return; }
    busy = true; btn.dataset.m3State = 'running'; print('Complete for fabrication: looking for what the file leaves open…');
    try {
      const at = model().version, ask = completeFacts(s, build(s)), answer = await askEngine(ask.body);
      if (model().version !== at) throw new Error('the model changed meanwhile, start it again.');
      let c = null;
      if (!edit('Complete for fabrication', (tx) => { c = applyCompletion(tx, ask, answer); })) { btn.dataset.m3State = 'error'; return; }
      btn.dataset.m3State = 'done';
      print(`Complete for fabrication: ${c.items.length} points assumed, ${c.proposals.length} proposals wait for the design engineer, ${c.questions.length} questions. See the sheet "Assumptions and open points". ${answer.banner || ''}`);
      show();
    } catch (e) { btn.dataset.m3State = 'error'; print('Complete for fabrication: ' + e.message); }
    finally { busy = false; }
  });
}
/* i18n-ignore-end */
