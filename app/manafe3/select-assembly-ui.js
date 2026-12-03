/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * select-assembly-ui.js — "Select assembly" (F1 follow-up, user 2026-12-03): a button in Properties and the A key.
 * The selected member's assembly is selected (the member, its attached cleats and cap plates, a built-up member's
 * plates' members); Shift (on the button or with A) adds it to the selection. Works through window.detailcraft only.
 *
 *   selectAssembly({ add }) → bool          does it (Select tool, a member selected); false = nothing to do
 *   selectAssemblyKey(e) → bool             detailcraft.js's keydown: A / Shift+A (handled = true)
 *   selectAssemblyBlock(member) → [element] Properties: the button, or nothing when the member has no assembly of more members
 */
import { el } from '../ui-util.js';
import { assemblyMembers, assemblyMark, assemblyRefs } from './select-assembly.js';

const dcOf = () => window.detailcraft;

export function selectAssembly({ add = false } = {}) {
  const dc = dcOf();
  if (!dc || dc.tool !== 'select' || !dc.built || !dc.marks) return false;
  const cur = dc.selected || [];
  const primary = dc.selection || cur[cur.length - 1];
  const refs = assemblyRefs(dc.built, dc.marks, cur, primary, add);
  if (!refs) return false;
  dc.setSelection(refs);
  const n = assemblyMembers(dc.built, dc.marks, primary.id).length;
  dc.print(`Assembly ${assemblyMark(dc.built, dc.marks, primary.id)}: ${n} member${n === 1 ? '' : 's'} selected${add ? ' (added)' : ''}.`);   // i18n-ignore: Manafe3 words
  return true;
}

export function selectAssemblyKey(e) {
  if (!selectAssembly({ add: e.shiftKey })) return false;
  e.preventDefault();
  return true;
}

export function selectAssemblyBlock(m) {
  const dc = dcOf();
  if (!dc || !m) return [];
  const n = assemblyMembers(dc.built, dc.marks, m.id).length;
  if (n < 2) return [];
  const b = el('button', { type: 'button', className: 'btn-line', title: 'Select this member\'s assembly: the member and every member welded into it (A; Shift adds to the selection)' },   // i18n-ignore
    `Select assembly ${assemblyMark(dc.built, dc.marks, m.id)} (${n} members)`);   // i18n-ignore: Manafe3 words
  b.dataset.m3SelectAsm = '';
  b.addEventListener('click', (e) => selectAssembly({ add: e.shiftKey }));
  return [el('div', { className: 'dc-actions' }, b)];
}
