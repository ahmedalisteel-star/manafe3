/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * f1-outputs.js — fast track F1, build step 6 (docs/reports/fast-track-f1.md): the Problems entries and the first GA sheet's notes.
 * No DOM. build.js puts the flags on the parts (attach.js f1Flags); marks.js splits the NOT ATTACHED marks and writes the BOM
 * flags and notes. All of these stay OUT of built.problems (the geometry-error list; decision 7): detailcraft.js shows them as
 * their own Problems source.
 *
 *   f1Problems(state, built, marks) → [{ code, severity, text, about: [{ kind: 'member', id }] }]
 *     - a plate whose host is gone or whose foot is off its host: one each (the text build.js wrote on the part)
 *     - NOT ATTACHED: one per building, every generated cleat / cap plate not attached, with its part marks
 *     - long cleats: one per building (the cleats the engine marked designed: false)
 *     - Q8: one per building, cleats closer than 5 mm to a cap plate (shortest distance from a cleat corner to the cap plate)
 *     - NOT DRAWN: one, the built-up assembly marks (no assembly drawing before F3)
 *     - item 13: one per rafter holding a roof-rod end, with the assembly mark of its first piece
 *     - NOT MODELLED: one, the wind-column top clips (PL10x150 + 2 x M16, F2)
 *   f1SheetNotes(state, built, marks) → [line]   the same facts for the first GA sheet
 *   f1AsmNotes(parts, partMark) → [line]   an assembly sheet's flags (F1 follow-up, user 2026-12-03): one line per part mark
 *     of the assembly's parts: NOT ATTACHED (item 28), a long cleat NOT DESIGNED (item 22), a cap plate NOT DESIGNED;
 *     none for an assembly without such a part
 */
import { WC_TOP_NOTE, ER_RIDGE_NOTE, NOT_ATTACHED, NOT_DESIGNED, ITEM13_NOTE, PLATE_ROLES, distToPart } from './attach.js';
import { buildingOfMember, buildingsOf } from './peb-building.js';
import { FIELD_WELD } from './engine-base.js';

export const Q8_GAP = 5;   // mm: the PL8 cleat weld (engine, item 24)
export const CLIP_NOTE = 'wind-column top clip PL10x150 + 2 x M16';

const corners = (p) => {
  const out = [], pr = p.profile, hb = (pr.b ?? pr.width) / 2, ht = (pr.t ?? pr.depth) / 2;
  for (const x of [0, p.length]) for (const u of [-hb, hb]) for (const v of [-ht, ht]) out.push([0, 1, 2].map((i) => p.frame.o[i] + p.frame.x[i] * x + p.frame.u[i] * u + p.frame.v[i] * v));
  return out;
};
const near = (a, b, d) => [0, 1, 2].every((i) => Math.abs(a[i] - b[i]) < d);

/** The facts every output uses. */
function facts(state, built, marks) {
  const mem = new Map(state.members.map((m) => [m.id, m]));
  const names = new Map(buildingsOf(state).map((b) => [b.id, b.name]));
  const bname = (m) => { const id = buildingOfMember(m); return id ? names.get(id) || 'Building ' + id.slice(1) : 'Model'; };
  const byBuilding = (list) => { const g = new Map(); for (const x of list) { const k = bname(x.m); if (!g.has(k)) g.set(k, []); g.get(k).push(x); } return g; };
  const plates = [];
  for (const p of built.parts) { const m = p.member && mem.get(p.member); if (m && PLATE_ROLES.has(m.m3role)) plates.push({ p, m }); }
  const markList = (list) => { const c = new Map(); for (const x of list) { const k = marks.partMark.get(x.p.id); c.set(k, (c.get(k) || 0) + 1); } return [...c].sort((a, b) => a[0].localeCompare(b[0], 'en', { numeric: true })).map(([k, n]) => `${k} x${n}`).join(', '); };
  // Q8: a cleat corner closer than Q8_GAP to a cap plate
  const caps = plates.filter((x) => x.m.m3role === 'cap_plate'), tight = [];
  for (const c of plates.filter((x) => x.m.m3role === 'cleat')) {
    const cs = corners(c.p);
    for (const cp of caps) {
      if (!near(c.p.start, cp.p.start, 1500)) continue;
      const d = Math.min(...cs.map((P) => distToPart(P, cp.p)));
      if (d < Q8_GAP) tight.push({ ...c, cap: cp.m, d });
    }
  }
  // F3: a building with its connection parts has the sheets of its columns and rafters
  const drawn = (p) => { const m = state.members.find((q) => q.id === p.member); return !!m?.bu?.fileSizes || !!state.m3conn?.[buildingOfMember(m)]; };
  const builtUp = marks.assemblies.filter((a) => { const p = built.byId.get(a.ids[0]); return p?.builtUp && !drawn(p); }).map((a) => a.mark);
  const rafters = state.members.filter((m) => { const p = built.byId.get(m.id + '.s1.web') || built.byId.get(m.id); return p?.m3item13; })
    .map((m) => ({ m, mark: marks.asmMark.get(marks.asmOf.get((built.byId.get(m.id + '.s1.web') || built.byId.get(m.id)).id)) }));
  const tops = new Set(Object.values(state.m3conn || {}).flatMap((x) => x?.tops || []));   // D7: detailed by Connection parts
  const clips = state.members.filter((m) => m.m3role === 'wind_column' && !tops.has(m.id));
  return { plates, byBuilding, markList, tight, builtUp, rafters, clips };
}

const about = (list) => list.map((x) => ({ kind: 'member', id: x.m ? x.m.id : x.id }));

export function f1Problems(state, built, marks) {
  if (!built || !marks) return [];
  const F = facts(state, built, marks), out = [];
  for (const x of F.plates) if (x.p.weldProblem) out.push({ code: 'manafe3.weld-link', severity: 'warning', text: x.p.weldProblem, about: about([x]) });
  for (const [b, list] of F.byBuilding(F.plates.filter((x) => x.p.m3na))) {
    out.push({ code: 'manafe3.not-attached', severity: 'warning', text: `${b}: ${list.length} cleats / cap plates ${NOT_ATTACHED}: ${F.markList(list)}`, about: about(list) });
  }
  for (const [b, list] of F.byBuilding(F.plates.filter((x) => x.p.m3long))) {
    out.push({ code: 'manafe3.long-cleat', severity: 'warning', text: `${b}: ${list.length} long cleats (${F.markList(list)}): flexible, NOT DESIGNED; check NOT EVALUATED (item 22)`, about: about(list) });
  }
  for (const [b, list] of F.byBuilding(F.tight)) {
    const where = list.map((x) => `${x.m.name} / ${x.cap.name} ${x.d.toFixed(2)} mm`).join(', ');
    out.push({ code: 'manafe3.cap-weld-fit', severity: 'warning', text: `${b}: cap-plate weld may not fit: ${where} (< ${Q8_GAP} mm; shortest distance from a cleat corner to the cap plate), see item 24`, about: about(list) });
  }
  if (F.builtUp.length) out.push({ code: 'manafe3.not-drawn', severity: 'note', text: `NOT DRAWN: ${F.builtUp.length} built-up assembly marks have no assembly drawing until their building has its connection parts: ${F.builtUp.join(', ')}`, about: [] });
  for (const r of F.rafters) out.push({ code: 'manafe3.item13', severity: 'warning', text: `${r.m.name} (assembly ${r.mark}): ${ITEM13_NOTE}`, about: about([r]) });
  if (F.clips.length) out.push({ code: 'manafe3.not-modelled', severity: 'warning', text: `NOT MODELLED: ${CLIP_NOTE} at ${F.clips.length} wind-column tops (F2)`, about: about(F.clips.map((m) => ({ m }))) });
  return out;
}

export function f1SheetNotes(state, built, marks) {
  if (!built || !marks) return [];
  const F = facts(state, built, marks), out = [];
  const na = F.plates.filter((x) => x.p.m3na), long = F.plates.filter((x) => x.p.m3long);
  if (na.length) out.push(`${NOT_ATTACHED}: ${F.markList(na)}`);
  if (long.length) out.push(`Long cleats ${F.markList(long)}: flexible, NOT DESIGNED; check NOT EVALUATED (item 22)`);
  const m13 = [...new Set(F.rafters.map((r) => r.mark))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  if (m13.length) out.push(`${m13.join(', ')}: ${ITEM13_NOTE}`);
  if (F.builtUp.length) out.push(`NOT DRAWN (make the connection parts first): ${F.builtUp.join(', ')}`);
  if (F.clips.length) out.push(`NOT MODELLED: ${CLIP_NOTE} at ${F.clips.length} wind-column tops`);
  return out;
}

/** An assembly sheet's F1 flags: the parts' build flags (attach.js f1Flags), one line per part mark and flag, sorted by mark. */
export function f1AsmNotes(parts, partMark) {
  const lines = new Map();
  for (const p of parts || []) {
    const mark = partMark.get(p.id) || p.id;
    if (p.m3na) lines.set(mark + '|1', `${mark}: ${NOT_ATTACHED}`);
    if (p.m3long) lines.set(mark + '|2', `${mark}: long cleat, ${NOT_DESIGNED}; check NOT EVALUATED (item 22)`);
    else if (p.m3nd) lines.set(mark + '|2', `${mark}: ${p.m3what || 'cap plate'}, ${NOT_DESIGNED}`);
    if (p.m3wct) lines.set(mark + '|4', `${mark}: ${WC_TOP_NOTE}`);   // D7
    if (p.m3err) lines.set(mark + '|5', `${mark}: ${ER_RIDGE_NOTE}`);   // item 14
    if (p.m3fw) lines.set(mark + '|3', `${mark}: ${FIELD_WELD}`);   // F2 #3
  }
  return [...lines].sort((a, b) => a[0].localeCompare(b[0], 'en', { numeric: true })).map(([, s]) => s);
}
