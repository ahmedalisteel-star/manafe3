/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * ifc-assemble.js — what ships as one piece in a model read from another program's IFC (used by ifc-import.js). DOM-free.
 * Record: docs/reports/ifc-import-drawings.md; tests: tests/bin/test-manafe3-ifc-solids.mjs (part 8).
 *
 *   joinElements(members) → { joined: [{ list: [first element's member, …], run, closed }], long }   (closed: the steps in depth closed where the elements meet)
 *       A column or rafter that the file writes as several elements, end to end, is one member. All of these must hold:
 *       the elements have the same name and type, and NO other element of that type has it (a general name like "COLUMN"
 *       joins nothing); the same grade; they meet on one line with the same flange widths (joinSegments makes one run); at least one is
 *       tapered; no plate stands within NEAR of a meeting point (it would be a splice); the piece is at most MAX_PIECE long.
 *       `long` counts what was left in lengths for the last reason only.
 *   shipWithHost(tx, built, weldOn) → { moved, brackets }
 *       moved: plates the file writes with a purlin or girt (a lipped C / Z) that stand on a column or rafter go with that one.
 *       brackets: an I section up to BRACKET long, with no plates of its own, whose end is on a built-up member's steel.
 */
import { sub, dot, norm, len, mul, add } from '../geom.js';
import { joinSegments } from './ifc-solids.js';
import { weldTarget } from './attach.js';

const NEAR = 100;          // mm: a plate this close to where two elements meet is a splice plate
const MAX_PIECE = 12000;   // mm: the transport rule (builtup-parts.js MAX_PLATE_LENGTH)
const BRACKET = 1000;      // mm

export function joinElements(members) {
  const groups = new Map(), joined = [];
  let long = 0;
  for (const m of members) {
    if (m.host !== undefined || !m.name || !['column', 'beam'].includes(m.type)) continue;
    const k = m.type + '|' + m.name;
    if (groups.has(k)) groups.get(k).push(m); else groups.set(k, [m]);
  }
  for (const list of groups.values()) {
    if (list.length < 2 || list.length > 10 || list.some((m) => !m.segs) || !list.some((m) => m.bu) || new Set(list.map((m) => m.material)).size > 1) continue;
    const runs = joinSegments(list.flatMap((m) => m.segs.map((s) => ({ ...s }))));
    if (runs.why || runs.length !== 1) continue;
    const run = runs[0], X = norm(sub(run.end, run.start)), at = (p) => dot(sub(p, run.start), X), L = len(sub(run.end, run.start));
    const ends = list.map((m) => Math.max(at(m.start), at(m.end))).sort((a, b) => a - b).slice(0, -1);
    const srcs = new Set(list.map((m) => m.src));
    if (members.some((p) => srcs.has(p.host) && ends.some((x) => Math.abs(at(mul(add(p.start, p.end), 0.5)) - x) < NEAR))) continue;
    if (L > MAX_PIECE) { long++; continue; }
    const before = list.reduce((n, m) => { const r = m.bu ? joinSegments(m.segs) : []; return n + (r.length ? r[0].closed : 0); }, 0);
    joined.push({ list, run, closed: Math.max(0, run.closed - before) });
  }
  return { joined, long };
}

/** Distance from a point to a member's line. */
function off(P, m) {
  const d = sub(m.end, m.start), t = Math.max(0, Math.min(1, dot(sub(P, m.start), d) / dot(d, d)));
  return len(sub(P, add(m.start, mul(d, t))));
}

export function shipWithHost(tx, built, weldOn) {
  const members = tx.s.members, byId = new Map(members.map((m) => [m.id, m])), partsOf = new Map(), out = { moved: 0, brackets: 0 };
  for (const p of built.parts) if (p.member) { if (partsOf.has(p.member)) partsOf.get(p.member).push(p); else partsOf.set(p.member, [p]); }
  const kind = (id) => partsOf.get(id)?.[0]?.profile.kind, light = (id) => ['CFC', 'CFZ'].includes(kind(id));
  const hostOf = (m) => m.attach || m.m3weldTo;
  const frames = members.filter((m) => (m.bu || (['column', 'beam'].includes(m.type) && kind(m.id) === 'I')) && !hostOf(m)).sort((a, b) => !!b.bu - !!a.bu);
  const find = (m, among) => { const part = partsOf.get(m.id)?.[0], mid = mul(add(m.start, m.end), 0.5); return part && among.find((h) => h.id !== m.id && off(mid, h) < 1500 && !weldTarget(part, partsOf.get(h.id), built.byId, 'any').problem); };
  const moves = [];
  for (const m of members) if (m.type === 'plate' && hostOf(m) && light(hostOf(m))) { const h = find(m, frames); if (h) { moves.push([m.id, h.id]); out.moved++; } }
  // a plate of the same purlin or girt that is on a plate just moved (a seat on the end of its gusset) goes with it
  const gone = new Map(moves.map(([id]) => [id, hostOf(byId.get(id))])), on = [];
  for (const m of members) if (m.type === 'plate' && !gone.has(m.id) && hostOf(m) && light(hostOf(m))) {
    const h = [...gone].find(([id, was]) => was === hostOf(m) && !weldTarget(partsOf.get(m.id)[0], partsOf.get(id), built.byId, 'any').problem);
    if (h) { on.push([m.id, h[0]]); out.moved++; }
  }
  const own = new Set(members.map(hostOf).filter(Boolean)), tapered = frames.filter((m) => m.bu);
  for (const m of members) if (m.type === 'beam' && !m.bu && !hostOf(m) && !own.has(m.id) && kind(m.id) === 'I' && len(sub(m.end, m.start)) <= BRACKET) { const h = find(m, tapered); if (h) { moves.push([m.id, h.id]); out.brackets++; } }
  for (const [id, host] of moves) { if (byId.get(id).attach) tx.setAttach([id], null); weldOn(tx, [id], host); }
  for (const [id, host] of on) { tx.setAttach([id], null); tx.updateMember(id, { m3weldTo: host, m3ifc: true }); }
  return out;
}
