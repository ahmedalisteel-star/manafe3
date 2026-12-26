/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * select-assembly.js — "Select assembly" (F1 follow-up, user 2026-12-03). DOM-free (tests/bin/test-manafe3-f1-followup.mjs).
 * DetailCraft selects members only; a column's attached cleats and cap plates are other members in its assembly
 * (marks.asmOf: part id → the assembly's main part id, F1 build step 4 attaches a plate to its host's main part).
 *
 *   assemblyMembers(built, marks, memberId) → [member id]   every member with a part in the same assembly as one of this
 *       member's parts (the assembly itself, not every assembly with the same mark), in model-part order; [] when none
 *   assemblyMark(built, marks, memberId) → the assembly mark of that member's first part, or ''
 *   assemblyRefs(built, marks, current, primary, add) → refs   the selection after "Select assembly": the primary member's
 *       assembly, or (add, Shift) the current selection with it added; null when the primary is not a member with parts
 */
export function assemblyMembers(built, marks, memberId) {
  if (!built || !marks || memberId == null) return [];
  const mains = new Set();
  for (const p of built.parts) if (p.member === memberId) { const a = marks.asmOf.get(p.id); if (a != null) mains.add(a); }
  if (!mains.size) return [];
  const out = [], seen = new Set();
  for (const p of built.parts) {
    if (p.member == null || seen.has(p.member) || !mains.has(marks.asmOf.get(p.id))) continue;
    seen.add(p.member); out.push(p.member);
  }
  return out;
}

export function assemblyMark(built, marks, memberId) {
  const p = built?.parts.find((x) => x.member === memberId);
  return p ? marks.asmMark.get(marks.asmOf.get(p.id)) || '' : '';
}

export function assemblyRefs(built, marks, current, primary, add = false) {
  if (!primary || primary.kind !== 'member') return null;
  const ids = assemblyMembers(built, marks, primary.id);
  if (!ids.length) return null;
  const mine = [primary.id, ...ids.filter((id) => id !== primary.id)].map((id) => ({ kind: 'member', id }));
  return add ? [...(current || []), ...mine] : mine;
}
