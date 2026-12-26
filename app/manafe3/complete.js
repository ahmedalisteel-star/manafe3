/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * complete.js — closes what an imported IFC file leaves open for the workshop, in Manafe3 and without going back to the program that
 * wrote it (user 2026-12-26). DOM-free. NOT FOR ISSUE. Record: docs/reports/ifc-complete.md; tests: tests/bin/test-manafe3-complete.mjs.
 *
 *   completeFacts(state, built) → the body of POST /ifc/complete (engine/connections/complete.py sizes the welds and checks the proposals)
 *   applyCompletion(tx, answer) → state.m3complete     ONE undo step (the caller's model.change):
 *       items      ASSUMED: detailing the shop needs and that does not change what the building carries. Each has its number (A1 …), what
 *                  it was, what it is now, its reference and the members it touches; every sheet of those members says it.
 *           weld_web    the weld between web and flanges               weld_butt   the joint of a flange made of two lengths
 *           weld_plate  a weld size the file only assumes, or does not give
 *           joint       two members on one line, a hole too near an end: their joint moves between the holes
 *           row         a bolt whose nut does not clear a plate or its weld: bolt and holes move, 5 mm at a time
 *           slide       a brace whose bolts stand in another plate: the brace, its end plates and their bolts move together along the bolts
 *           rods        anchor rods with two nuts and room for one: one is the levelling nut under the plate
 *       proposals  what changes how the building carries its load. Drawn on their own sheet, NOT in the model, until approveProposal().
 *           rod_lift    a brace's lower plates stand on the anchor rods: that end goes up the column, the other end stays
 *           rod_end     a brace end with no connection                 flange_braces  no brace holds the inner flanges
 *       questions  what only the designer has, each with a number to compare with
 *   approveProposal(tx, id, { by, date }) → puts a proposal's parts in the model. by = the design engineer's name: without one it refuses.
 *   fixLines(state, memberIds) → what the sheets of those members say
 *   cleanComplete(raw)         from a file: only the shape above
 * Nothing is moved without looking: a change that makes a new clash, takes a plate off its member or leaves a bolt without its two holes is not
 * made; it is put among the questions instead.
 */
import { add, mul, sub, dot, norm, cross, len, frame } from '../geom.js';
import { build } from '../build.js';
import { clashCheck, solids, solidIndex, depthIn } from '../clash.js';
import { plateFromWorld, worldLoops } from '../plate.js';
import { getProfile, plateName } from '../profiles.js';
import { stacks, hardwareClashes, rodClashes, shortEnds, freeEnds, hardwareOf } from './complete-find.js';
import { cleanFileWelds, BY_MANAFE3 as BY } from './ifc-fab.js';

const r1 = (v) => Math.round(v * 10) / 10, r3 = (v) => Math.round(v * 1000) / 1000 + 0;
const STEP = 5, MAX_ROW = 15, MAX_SLIDE = 60, CLEAR = 10;   // mm
/* i18n-ignore-start: Manafe3 words */
/** What the general notes say where the file says nothing: [title, value, reference]. */
export const NOTES = [
  ['Design code', 'AISC 360-16, AWS D1.1 (grades, bolts and electrodes of the file are ASTM / AWS)', 'read from the file\'s grades'],
  ['Weld inspection', 'visual, all welds; complete penetration welds also ultrasonic', 'AWS D1.1; AISC 360-16 chapter N'],
  ['Bolt tightening', 'A325: pretensioned, turn-of-nut. Class 4.6: snug tight', 'RCSC specification; AISC 360-16 J3.1'],
  ['Surface preparation', 'SSPC-SP 2, hand tool cleaning, as the least', 'common practice for metal buildings'],
  ['Paint or galvanizing', 'one shop coat of primer: protects until erection only', 'common practice for metal buildings'],
  ['Fabrication tolerances', 'length: 2 mm up to 9 m, 3 mm above. Holes: standard size', 'AISC 303-16, 6.4.1; AISC 360-16 Table J3.3M'],
];
/* i18n-ignore-end */

const members = (s) => new Map(s.members.map((m) => [m.id, m]));
const bySize = (list, k) => { const g = new Map(); for (const q of list) { const n = k(q); if (!g.has(n)) g.set(n, []); g.get(n).push(q); } return g; };
/** A built-up member's web at x: [low, high] along the web's v. */
function edges(web, x) {
  const o = web.profile.outline, vs = [];
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) { const [a, b] = [o[j], o[i]]; if (Math.abs(a[0] - b[0]) > 1e-9 && x >= Math.min(a[0], b[0]) - 1e-6 && x <= Math.max(a[0], b[0]) + 1e-6) vs.push(a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])); }
  return vs.length > 1 ? [Math.min(...vs), Math.max(...vs)] : null;
}
const websOf = (built) => bySize(built.parts.filter((p) => p.builtUp && p.profile.kind === 'SPL'), (p) => p.member);
const local = (f, P) => { const d = sub(P, f.o); return [dot(d, f.x), dot(d, f.u), dot(d, f.v)]; };
const world = (f, x, u, v) => add(add(add(f.o, mul(f.x, x)), mul(f.u, u)), mul(f.v, v));

// ---- the welds ----
function weldFacts(state, built) {
  const M = members(state), web_flange = [], plate_welds = [];
  for (const m of state.members) if (m.bu?.fileSizes && !m.m3wf) {
    const s = m.bu.segments;
    web_flange.push({ key: m.id, tw: Math.max(...s.map((q) => q.tw)), tf: Math.min(...s.flatMap((q) => [q.top.t, q.bot.t])), grade: s[0].grade || m.material });
  }
  for (const p of built.parts) {
    const m = p.member && !p.builtUp && p.attachTo ? M.get(p.member) : null;
    if (!m || !(m.m3ifc || m.m3fwelds)) continue;
    const w = m.m3fwelds, unsure = w && w.some((q) => /ASSUMED/i.test(q.n) && !q.by);
    if (w && !unsure) continue;
    const t = p.profile.kind === 'PL' ? p.profile.t : p.profile.kind === 'I' ? Math.max(p.profile.tf, p.profile.tw) : 0;
    if (!(t > 0)) continue;
    const host = built.byId.get(p.attachTo)?.profile;
    plate_welds.push({ key: m.id, t, grade: p.material, t_host: host?.t || host?.tw || t, ...(w ? { leg: Math.min(...w.map((q) => q.s)), both: w.every((q) => q.b || q.a) } : {}) });
  }
  return { web_flange, plate_welds };
}

// ---- a brace end without a connection: a gusset on the flange the brace ends at ----
/** The proposals for the free ends: { row (engine facts), parts, … } or { why }. */
export function rodEnds(state, built) {
  const list = freeEnds(state, built);
  if (!list.length) return [];
  const index = solidIndex(solids(state, built, null)), M = members(state);
  return list.map(({ member: m, end, plate }) => {
    const out = { member: m, end }, free = m[end], held = m[end === 'start' ? 'end' : 'start'], a = norm(sub(free, held)), pr = getProfile(m.profile, state.profiles);
    if (pr?.kind !== 'RD') return { ...out, why: 'only a round bar\'s end is made here' };   // i18n-ignore
    // the steel it points at
    let hit = null;
    for (let s = 0; s < 150 && !hit; s += 1) { const P = add(free, mul(a, s)), S = index.near(P).find((q) => q.kind === 'steel' && q.part.member !== m.id && depthIn(q, P) > 0); if (S) hit = { part: S.part, P }; }
    const host = hit?.part, f = host?.frame;
    if (!host || host.profile.kind !== 'I' || host.builtUp) return { ...out, why: 'no flange of a rolled beam within 150 mm of it' };   // i18n-ignore
    const [, , hv] = local(f, hit.P), sg = Math.sign(hv - host.voff), N = mul(f.v, sg), face = host.voff + sg * host.profile.depth / 2, tilt = -dot(a, N);
    if (Math.abs(Math.abs(hv - host.voff) - host.profile.depth / 2) > 5 || tilt < 0.05 || tilt > 0.95) return { ...out, why: 'it does not end at the outer face of a flange' };   // i18n-ignore
    // the other end's plate and bolts are the pattern: distances along the bar, outward from its end
    const b2 = norm(sub(held, free)), T = built.byId.get(plate.id), g = T.frame, along = (P) => dot(sub(P, held), b2);
    const ends = [along(world(g, 0, 0, 0)), along(world(g, T.length, 0, 0))].sort((p, q) => p - q), t = T.profile.t, B = T.profile.b;
    const st = stacks(state, built).filter((q) => q.plies.some((p) => p.part.id === T.id)), bolt = st[0]?.bolt, other = st[0]?.plies.find((p) => p.part.id !== T.id)?.part;
    if (!bolt || !other || (T.holes || []).length < 1) return { ...out, why: 'its other end has no bolted plate to copy' };   // i18n-ignore
    const at = T.holes.map((h) => along(world(g, h.x, h.y, 0))), hole = T.holes[0].d;
    // shorten the bar until the plate's low corner clears the flange
    const cosA = Math.sqrt(1 - tilt * tilt), high = (P) => dot(sub(P, f.o), N) - sg * face, hEnd = CLEAR + B / 2 * cosA + ends[1] * tilt, cut = Math.max(0, (hEnd - high(free)) / tilt), E = sub(free, mul(a, cut));
    const tan = norm(sub(a, mul(N, dot(a, N)))), side = cross(N, tan), uE = dot(sub(E, f.o), f.u), way = Math.sign(dot(side, f.u)) * (uE > 0 ? -1 : 1) || 1, n = mul(side, way), up = norm(cross(n, a)), U = dot(up, N) > 0 ? up : mul(up, -1);
    const off1 = pr.d / 2 + t / 2, off2 = off1 + t, P = (s, h, k) => add(add(add(E, mul(a, s)), mul(U, h)), mul(n, k));
    const tongue = [[ends[0], -B / 2], [ends[1], -B / 2], [ends[1], B / 2], [ends[0], B / 2]].map(([s, h]) => P(s, h, off1));
    // the gusset: from the flange up to the bolts
    const s0 = Math.min(...at) - 40, s1 = Math.max(...at) + 40, L1 = P(s0, -B / 2, off2), U1 = P(s0, B / 2, off2), U2 = P(s1, B / 2, off2), down = (Q, k = 0) => add(sub(Q, mul(N, high(Q))), mul(tan, k));
    const foot = [down(U2), down(L1, -50)], gusset = [foot[0], foot[1], L1, U1, U2], weld = len(sub(foot[0], foot[1])), mid = mul(add(foot[0], foot[1]), 0.5);
    // the bar's line over the weld's middle
    const d = dot(sub(mid, E), tan) / dot(a, tan), arm = high(add(E, mul(a, d)));
    const head = (s) => P(s, 0, off1 - t / 2);
    return { ...out, host: host.member, hostT: host.profile.tf, dirs: { tan, N, foot: foot[0] }, cut, newEnd: E.map(r3), t, B, hole, bolt, at, n, grade: T.material, tongueLike: M.get(plate.member), gussetLike: M.get(other.member), loops: { tongue, gusset }, holesAt: { tongue: at.map((s) => P(s, 0, off1)), gusset: at.map((s) => P(s, 0, off2)) }, bolts: at.map(head),
      row: { key: m.id + ':' + end, d: pr.d, grade: m.material, n: at.length, bolt_d: bolt.d, bolt_grade: bolt.grade, hole, t, b: B, plate_grade: T.material, edge: Math.min(40, ends[1] - Math.max(...at)), weld_len: r1(weld), arm: r1(arm), angle: r1(Math.asin(tilt) * 180 / Math.PI), leg: 6 } };
  });
}

// ---- a brace end that stands on the anchor rods: up the column, the other end stays ----
const LIFT = 150;   // mm at most
/** v turned as the direction a turns to b (unit vectors, less than a right angle apart). */
function turn(v, a, b) { const k = cross(a, b), c = dot(a, b); return add(add(mul(v, c), cross(k, v)), mul(k, dot(k, v) / (1 + c))); }
/** The brace with its end plates, the plates they are bolted to and the bolts, by end; null when it is not made that way. */
export function ends2(state, built, id, end) {
  const M = members(state), m = M.get(id), st = stacks(state, built), own = built.parts.filter((p) => p.attachTo === id && p.type === 'plate'), out = { m };
  if (!m || m.type !== 'brace' || m.bu || own.length !== 2) return null;
  const mid = (p) => mul(add(p.start, p.end), 0.5);
  for (const e of [end, end === 'start' ? 'end' : 'start']) {
    const tongue = own.reduce((p, q) => (len(sub(mid(p), m[e])) < len(sub(mid(q), m[e])) ? p : q)), js = st.filter((q) => q.plies.some((p) => p.part.id === tongue.id)), g = [...new Set(js.flatMap((q) => q.plies.map((p) => p.part)).filter((p) => p.id !== tongue.id))];
    if (g.length !== 1 || g[0].type !== 'plate' || g[0].builtUp || !g[0].attachTo) return null;
    const a = norm(sub(m.end, m.start)), P = [g[0].start, g[0].end].reduce((p, q) => (len(sub(p, m[e])) > len(sub(q, m[e])) ? p : q));
    out[e === end ? 'low' : 'top'] = { e, tongue, gusset: g[0], bolts: js.map((q) => q.bolt), pivot: add(m.start, mul(a, dot(sub(P, m.start), a))) };
  }
  return out.low.tongue === out.top.tongue ? null : out;
}
/** Moves the lower end up by d (mm along `up`) and the upper one by k, a few mm where a nut there needs it; the bar and all its plates take the new slope. The lower gusset is cut anew to the web. */
function raise(tx, built, { member, end, d, up, k = 0 }) {
  const E = ends2(tx.s, built, member, end), away = norm(sub(E.top.pivot, E.low.pivot)), next = norm(sub(add(E.top.pivot, mul(up, k)), add(E.low.pivot, mul(up, d))));
  const patch = {};
  for (const [q, by] of [[E.low, d], [E.top, k]]) {
    const at = (P) => add(add(q.pivot, mul(up, by)), turn(sub(P, q.pivot), away, next));
    patch[q.e] = at(E.m[q.e]).map(r3);
    for (const p of [q.tongue, q.gusset]) {
      const s = at(p.start), e = at(p.end), u = turn(p.frame.u, away, next), f0 = frame(s, e, 0);
      tx.updateMember(p.member, { start: s.map(r3), end: e.map(r3), rotation: r3(((Math.atan2(dot(u, f0.v), dot(u, f0.u)) * 180 / Math.PI) % 360 + 360) % 360) });
    }
    for (const b of q.bolts) setBolt(tx, b.id, { head: at(b.head).map(r3), axis: turn(b.axis, away, next) });
  }
  tx.updateMember(member, patch);
  // the gusset's foot was cut to the base plate: now a strip as wide as before, from the web to its far end
  const nb = build(tx.s), g = nb.byId.get(E.low.gusset.id), web = nb.byId.get(g.attachTo), f = g.frame;
  if (web?.profile.kind !== 'SPL') return E;
  const w = norm(cross(f.v, next)), pts = worldLoops(g)[0], far = Math.max(...pts.map((P) => dot(P, next))), n = web.frame.u, sd = Math.sign(dot(sub(pts.reduce((p, q) => (dot(p, next) > dot(q, next) ? p : q)), web.frame.o), n)), face = add(web.frame.o, mul(n, sd * web.profile.t / 2));
  const hs = pts.map((P) => dot(P, w)), ref = pts[0], edge = (h) => { const L = add(ref, mul(w, h - dot(ref, w))), F0 = add(L, mul(next, far - dot(L, next))); return [add(F0, mul(next, dot(sub(face, F0), n) / dot(next, n))), F0]; };
  const [a0, a1] = edge(Math.min(...hs)), [b0, b1] = edge(Math.max(...hs)), M = tx.s.members.find((q) => q.id === g.member), like = g.holes.map((h) => ({ at: add(add(f.o, mul(f.x, h.x)), mul(f.u, h.y)), d: h.d }));
  const p = plateFromWorld({ loops3: [[a0, a1, b1, b0]], normal: f.v, thickness: g.profile.t, holes: like });
  if (p.error) throw new Error('plate: ' + p.error);   // i18n-ignore
  for (const h of [...M.holes]) tx.removeHole(M.id, h.id);
  tx.updateMember(M.id, { start: p.start, end: p.end, rotation: p.rotation, profile: plateName(p.t, p.w), outline: p.outline || null });
  for (const h of p.holes) tx.addHole(M.id, { face: 'plate', x: h.x, y: h.y, d: h.d });
  if (M.m3fwelds) { M.m3fwelds = cleanFileWelds(M.m3fwelds.map(({ l: _, ...q }) => q)); tx.updateMember(M.id, {}); }
  return { ...E, foot: len(sub(b0, a0)) };
}
/** What must not get worse when a brace end goes up; better: the same or less of each, and fewer blocked rods. */
const state3 = (s, b) => { let n; const st = stacks(s, b); return { loose: badLoose(b), whole: whole(st), hw: hardwareClashes(s, b, st).length, rods: rodClashes(s, b, st).length, get clashes() { return (n ??= clashCheck(s, b, { tol: 1 }).clashes.length); } }; };   // the slow one only when asked for
const better = (now, was) => now.loose <= was.loose && (now.whole || !was.whole) && now.hw <= was.hw && now.rods < was.rods && now.clashes <= was.clashes;
/** Braces whose lower end stands on anchor rods: [{ member, end, d, up, rods, row }], d = the least rise that clears them; { why } when none does. */
export function rodLifts(state, built) {
  const M = members(state), blocked = rodClashes(state, built), by = new Map(), rest = [], out = [];
  for (const c of blocked) {
    const at = c.part.attachTo, st = stacks(state, built), braceOf = (p) => { const m = M.get(built.byId.get(p.attachTo)?.member); return m?.type === 'brace' && !m.bu ? m : null; };
    const m = c.part.type === 'plate' && at ? braceOf(c.part) || st.filter((q) => q.plies.some((p) => p.part.id === c.part.id)).flatMap((q) => q.plies.map((p) => braceOf(p.part))).find(Boolean) : null;
    if (!m) { rest.push(c); continue; }
    if (!by.has(m.id)) by.set(m.id, { member: m, rods: [] });
    by.get(m.id).rods.push(c);
  }
  let was = null, s = JSON.parse(JSON.stringify(state));   // one after the other: two braces of a bay cross
  for (const { member: m, rods } of by.values()) {
    const up = mul(rods[0].bolt.axis, -1), low = len(sub(m.start, rods[0].bolt.head)) < len(sub(m.end, rods[0].bolt.head)) ? 'start' : 'end', b = build(s), ids = new Set(rods.map((r) => r.bolt.id)), E = ends2(s, b, m.id, low);
    if (!E) { rest.push(...rods); continue; }
    const mine = new Set([m.id, E.low.tongue.member, E.low.gusset.member]), near = s.bolts.filter((q) => q.kind === 'ANCHORBOLT' && rods.some((r) => len(sub(r.bolt.head, q.head)) < 300)), was0 = was || (was = state3(s, b));
    const local = new Set([...mine, E.top.tongue.member, E.top.gusset.member, ...stacks(s, b).filter((q) => near.includes(q.bolt)).flatMap((q) => q.plies.map((p) => p.part.member)), b.byId.get(E.low.gusset.attachTo)?.member]), part = (t) => ({ ...t, members: t.members.filter((q) => local.has(q.id)), bolts: t.bolts.filter((q) => own.has(q.id)) }), own = new Set([...near, ...E.low.bolts, ...E.top.bolts].map((q) => q.id)), small = JSON.stringify(part(s));
    let done = false;
    for (let d = STEP; d <= LIFT && !done; d += STEP) {
      const p = JSON.parse(small);   // first the rods alone, on the few pieces there
      try { raise(plain(p), b, { member: m.id, end: low, d, up }); } catch { continue; }
      if (rodClashes(p, build(p)).some((c) => ids.has(c.bolt.id) || mine.has(c.part.member))) continue;
      let t, r, now, k = 0;
      const make = () => { t = JSON.parse(JSON.stringify(s)); r = raise(plain(t), b, { member: m.id, end: low, d, up, k }); };
      try { make(); } catch { continue; }
      const fits = [0, -5, 5, -10, 10].some((q) => { k = q; if (q) { try { make(); } catch { return false; } } now = state3(t, build(t)); return better(now, was0); });
      if (!fits) continue;
      was = now;
      const pr = getProfile(m.profile, state.profiles), host = M.get(b.byId.get(E.low.gusset.attachTo)?.member), seg = host?.bu?.segments?.[0], a = norm(sub(E.top.pivot, E.low.pivot));
      out.push({ member: m, end: low, d, k, up, rods, host: host?.id, other: b.byId.get(E.top.gusset.attachTo)?.member, row: { key: `${m.id}:${low}`, d: pr.d || 0, grade: m.material, lift: d, angle: r1(Math.asin(Math.abs(dot(a, up))) * 180 / Math.PI), foot: r1(r.foot || 0), leg: Math.min(...(M.get(E.low.gusset.member).m3fwelds || [{ s: 0 }]).map((q) => q.s)), bf: seg ? Math.min(seg.top.b, seg.bot.b) : 0, tf: seg ? Math.min(seg.top.t, seg.bot.t) : 0, host_grade: seg?.grade || host?.material } });
      s = t; done = true;
    }
    if (!done) out.push({ member: m, rods, why: `no place found within ${LIFT} mm` });   // i18n-ignore
  }
  return { lifts: out, rest };
}
/** The state with one lift made, for the sheet's drawing. */
export function raised(state, lift) { const s = JSON.parse(JSON.stringify(state)); raise(plain(s), build(s), lift); return s; }

// ---- inner flanges with no brace ----
/** Where a purlin or girt crosses each column and rafter: { hosts: [{ id, web, rows: [{ x, sec, … }] }] }. */
export function braceStations(state, built) {
  const secs = built.parts.filter((p) => ['CFC', 'CFZ'].includes(p.profile.kind) && p.length > 1500), out = [];
  for (const [id, webs] of websOf(built)) {
    const web = webs[0], f = web.frame, rows = [];
    if (webs.length > 1 || !state.members.find((m) => m.id === id)?.bu?.fileSizes) continue;
    for (const p of secs) {
      if (Math.abs(dot(p.frame.x, f.u)) < 0.99) continue;
      const a = local(f, add(p.frame.o, mul(p.frame.v, p.voff))), k = dot(p.frame.x, f.u), us = [a[1], a[1] + k * p.length].sort((q, r) => q - r), e = edges(web, a[0]);
      if (!e || us[0] > 150 || us[1] < -150 || Math.abs(dot(p.frame.u, f.x)) < 0.99) continue;   // its web must stand square to the member
      const outer = a[2] > e[1] ? 1 : a[2] < e[0] ? -1 : 0, gap = outer > 0 ? a[2] - e[1] : e[0] - a[2];
      if (!outer || gap > 400) continue;
      const row = rows.find((r) => Math.abs(r.x - a[0]) < 60 && r.outer === outer), s = { part: p, us };
      if (row) row.secs.push(s); else rows.push({ x: a[0], v: a[2], outer, inner: outer > 0 ? e[0] : e[1], depth: e[1] - e[0], secs: [s] });
    }
    if (rows.length) out.push({ id, web, rows: rows.sort((a, b) => a.x - b.x) });
  }
  return out;
}
const hasBrace = (state) => state.members.some((m) => /flange[ _-]*brac/i.test(m.name || '') || m.m3role === 'flange_brace');
function braceFacts(state, built) {
  if (hasBrace(state)) return { rows: [], hosts: [] };
  const hosts = braceStations(state, built), rows = new Map();
  for (const h of hosts) {
    const m = state.members.find((q) => q.id === h.id), s = m.bu.segments, hw = Math.max(...h.rows.map((r) => r.depth)), gaps = h.rows.slice(1).map((r, i) => r.x - h.rows[i].x).filter((g) => g > 300);
    const inner = s.map((q) => (h.rows[0].outer > 0 ? q.bot : q.top)), thin = inner.reduce((a, b) => (a.b * a.t <= b.b * b.t ? a : b));
    h.kind = m.type; h.rise = Math.max(...h.rows.map((r) => Math.abs(r.v - r.inner)));
    rows.set(h.id, { key: h.id, hw: r1(hw), tw: Math.min(...s.map((q) => q.tw)), bf: thin.b, tf: thin.t, grade: s[0].grade || m.material, length: r1(h.web.length), spacing: r1(gaps.length ? Math.max(...gaps) : h.web.length), brace_len: r1(h.rise * Math.SQRT2), brace_angle: 45 });
  }
  return { rows: [...rows.values()], hosts };
}

// ---- thin flanges pulled by big bolts ----
function flangeFacts(state, built, list) {
  const rows = new Map();
  for (const q of list) {
    const fl = q.plies.find((p) => p.part.builtUp && /\.(top|bot)$/.test(p.part.id)), pl = q.plies.find((p) => p.part.type === 'plate' && !p.part.builtUp);
    if (!fl || !pl || q.bolt.d < 20 || fl.part.profile.t >= 0.75 * pl.part.profile.t) continue;
    const near = list.filter((r) => r !== q && r.bolt.joint === q.bolt.joint && r.plies.some((p) => p.part.id === fl.part.id)).map((r) => local(fl.part.frame, r.bolt.head)), me = local(fl.part.frame, q.bolt.head);
    const across = near.filter((p) => Math.abs(p[0] - me[0]) < 2).map((p) => Math.abs(p[1] - me[1])), along = near.map((p) => Math.abs(p[0] - me[0])).filter((v) => v > 2);
    if (!across.length || !along.length) continue;
    const web = built.byId.get(fl.part.member + '.s1.web'), row = { d: q.bolt.d, bolt_grade: q.bolt.grade, gauge: r1(Math.min(...across)), pitch: r1(Math.min(...along)), tw: web?.profile.t || 0, leg: 5, t: fl.part.profile.t, grade: fl.part.material };
    const k = JSON.stringify(row); if (!rows.has(k)) rows.set(k, { key: [...rows].length + '', ...row, members: new Set() }); rows.get(k).members.add(fl.part.member);
  }
  return [...rows.values()];
}

/** The facts, and what this module keeps beside them (ask.see) to use the answer. */
export function completeFacts(state, built) {
  const list = stacks(state, built), w = weldFacts(state, built), ends = rodEnds(state, built), up = rodLifts(state, built), br = braceFacts(state, built), fl = flangeFacts(state, built, list);
  return { body: { ...w, rod_ends: ends.filter((e) => e.row).map((e) => e.row), rod_lifts: up.lifts.filter((e) => e.row).map((e) => e.row), flange_braces: br.rows, bolted_flanges: fl.map(({ members: _, ...r }) => r) }, see: { ends, up, braces: br, flanges: fl } };
}

// ---- moving things ----
function moveHole(tx, part, hole, shift) {
  const f = part.frame, m = tx.s.members.find((q) => q.id === part.member);
  let h = m.holes.find((q) => q.id === hole.id), d = [dot(shift, f.x), dot(shift, hole.face === 'web' ? f.v : f.u)];
  if (part.builtUp) {   // a built-up member keeps its holes itself, x along its own line
    const X = norm(sub(m.end, m.start)), k = dot(f.x, X), web = part.profile.kind === 'SPL', face = web ? 'web' : /\.top$/.test(part.id) ? 'top' : 'bottom';
    const at = add(f.o, add(mul(f.x, hole.x), web ? [0, 0, 0] : mul(f.u, hole.y))), x = dot(sub(at, m.start), X);
    const y = (q) => (web ? q.y - (part.voff || 0) - hole.y : q.y - hole.y);
    h = m.holes.find((q) => (q.face === 'top' || q.face === 'bottom' ? q.face : 'web') === face && q.d === hole.d && Math.abs(q.x - x) < 0.5 && Math.abs(y(q)) < 0.5);
    d = [dot(shift, f.x) * k, d[1]];
  }
  if (!h) return false;
  const { id, ...rest } = h;
  tx.removeHole(m.id, id); tx.addHole(m.id, { ...rest, x: r3(h.x + d[0]), y: r3(h.y + d[1]) });
  return true;
}
const setBolt = (tx, id, patch) => { tx.s.bolts = tx.s.bolts.map((b) => (b.id === id ? { ...b, ...patch } : b)); };
const badLoose = (built) => built.problems.length;
const whole = (st) => st.every((q) => (q.bolt.kind === 'ANCHORBOLT' ? q.plies.length >= 1 : q.plies.length >= 2));
/** Runs `change` on a copy of the model and says what became worse: null = nothing. */
function worse(state, before, change) {
  const s = JSON.parse(JSON.stringify(state));
  change(s);
  const b = build(s), st = stacks(s, b), hw = hardwareClashes(s, b, st);
  if (badLoose(b) > before.loose) return { why: 'a plate would leave its member' };   // i18n-ignore
  if (before.whole && !whole(st)) return { why: 'a bolt would miss its hole' };   // i18n-ignore
  if (hw.length >= before.hw.length) return { why: 'the bolts still touch other steel' };   // i18n-ignore
  if (clashCheck(s, b, { tol: 1 }).clashes.length > before.clashes) return { why: 'steel would run into steel' };   // i18n-ignore
  return null;
}
/** A tx over a plain state, for trying a change out. */
const plain = (s) => ({ s,
  removeHole(id, h) { const m = s.members.find((q) => q.id === id); m.holes = m.holes.filter((q) => q.id !== h); },
  addHole(id, h) { const m = s.members.find((q) => q.id === id); m.holes.push({ ...h, id: 'h' + (++s.seq) }); },
  updateMember(id, p) { Object.assign(s.members.find((q) => q.id === id), p); } });

function fixJoints(tx, built, items, questions) {
  const done = new Set();
  for (const e of shortEnds(tx.s, built)) {
    const m = tx.s.members.find((q) => q.id === e.member.id), P = m[e.end], X = norm(sub(m.end, m.start)), out = e.end === 'end' ? X : mul(X, -1);
    if (done.has(m.id + e.end)) continue;
    const n = tx.s.members.find((q) => q.id !== m.id && q.type === m.type && !q.bu && [q.start, q.end].some((R) => len(sub(R, P)) < 5) && Math.abs(dot(norm(sub(q.end, q.start)), X)) > 0.9999);
    const nEnd = n && (len(sub(n.start, P)) < 5 ? 'start' : 'end'), nL = n && len(sub(n.end, n.start)), room = n && n.holes?.length ? Math.min(...n.holes.map((h) => (nEnd === 'start' ? h.x : nL - h.x))) : null;
    if (!n || (e.e + room) / 2 < e.need) { questions.push({ key: 'short_end', member: m.id, value: r1(e.e) }); continue; }
    const by = r3((room - e.e) / 2), to = add(P, mul(out, by)), shift = (q, end, d) => { if (end === 'start') { const hs = q.holes; q.holes = hs.map((h) => ({ ...h, x: r3(h.x + d) })); } };
    // the ends move, the holes stay where they are
    shift(m, e.end, by); shift(n, nEnd, -by);
    tx.updateMember(m.id, { [e.end]: to }); tx.updateMember(n.id, { [nEnd]: to });
    done.add(m.id + e.end); done.add(n.id + nEnd);
    items.push({ kind: 'joint', by, members: [m.id, n.id], was: r1(e.e), now: r1(e.e + by) });
  }
}

function fixRows(tx, before, items) {
  const b = build(tx.s), st = stacks(tx.s, b), hw = hardwareClashes(tx.s, b, st).filter((c) => c.weld);
  if (!hw.length) return;
  const by = new Map(st.map((q) => [q.bolt.id, q])), moves = [];
  for (const c of hw) {
    const q = by.get(c.bolt.id), P = c.part, n = P.profile.kind === 'SPL' ? P.frame.u : P.frame.v, mid = add(P.frame.o, mul(P.frame.v, P.voff || 0)), k = dot(sub(c.bolt.head, mid), n);
    if (moves.some((m) => m.bolt.id === c.bolt.id)) continue;
    moves.push({ bolt: c.bolt, plies: q.plies, dir: mul(n, Math.sign(k)), from: Math.abs(k) - P.profile.t / 2, hit: c.part });
  }
  for (let d = STEP; d <= MAX_ROW; d += STEP) {
    const change = (t) => { for (const m of moves) { const v = mul(m.dir, d); for (const p of m.plies) moveHole(t, p.part, p.hole, v); setBolt(t, m.bolt.id, { head: add(m.bolt.head, v).map(r3) }); } };
    if (moves.some((m) => tooClose(st, m, d)) || worse(tx.s, before, (s) => change(plain(s)))) continue;
    change(tx);
    items.push({ kind: 'row', by: d, bolts: moves.length, was: r1(moves[0].from), now: r1(moves[0].from + d), d: moves[0].bolt.d, members: [...new Set(moves.flatMap((m) => m.plies.map((p) => p.part.member)))] });
    return;
  }
}
/** Would the bolt come nearer to another of its joint than 2 2/3 d (AISC 360-16 J3.3)? */
const tooClose = (st, m, d) => st.some((q) => q.bolt.id !== m.bolt.id && q.bolt.joint === m.bolt.joint && dot(sub(q.bolt.head, m.bolt.head), m.dir) > 1 && len(sub(q.bolt.head, add(m.bolt.head, mul(m.dir, d)))) < 8 / 3 * m.bolt.d);

function fixSlides(tx, before, items) {
  for (let guard = 0; guard < 40; guard++) {
    const s = tx.s, b = build(s), st = stacks(s, b), hw = hardwareClashes(s, b, st).filter((c) => !c.weld && !items.some((i) => i.gave?.includes(c.bolt.id)));
    if (!hw.length) return;
    const c = hw[0], plies = st.find((q) => q.bolt.id === c.bolt.id).plies, X = c.bolt.axis;
    // the brace in this joint, or the one whose end plate it is
    const M = members(s), braceOf = (p) => { const m = M.get(p.member); return m && m.type === 'brace' && !m.bu ? m : M.get(b.byId.get(p.attachTo)?.member)?.type === 'brace' ? M.get(b.byId.get(p.attachTo).member) : null; };
    const tries = [...new Set([...plies.map((p) => braceOf(p.part)), ...(st.filter((q) => q.plies.some((p) => p.part.id === c.part.id)).flatMap((q) => q.plies.map((p) => braceOf(p.part))))].filter(Boolean))];
    let made = false;
    for (const brace of tries) {
      if (made || Math.abs(dot(norm(sub(brace.end, brace.start)), X)) > 0.05) continue;
      const own = new Set([brace.id, ...b.parts.filter((p) => p.attachTo === brace.id).map((p) => p.member)]), joints = st.filter((q) => q.plies.some((p) => own.has(p.part.member)));
      const tabs = new Set(joints.flatMap((q) => q.plies.map((p) => p.part)).filter((p) => p.type === 'plate' && !p.builtUp && !own.has(p.member)).map((p) => p.member)), set = [...own, ...tabs], bolts = joints.map((q) => q.bolt);
      if (joints.some((q) => q.plies.some((p) => !set.includes(p.part.member)))) continue;   // bolted straight to a member: it cannot slide
      const change = (t, v) => { for (const id of set) { const m = t.s.members.find((q) => q.id === id); t.updateMember(id, { start: add(m.start, v).map(r3), end: add(m.end, v).map(r3) }); } for (const q of bolts) setBolt(t, q.id, { head: add(q.head, v).map(r3) }); };
      const near = { ...before, hw };
      for (let d = STEP; d <= MAX_SLIDE && !made; d += STEP) for (const g of [1, -1]) {
        const v = mul(X, g * d);
        const mine = new Set(bolts.map((q) => q.id)), all = JSON.parse(JSON.stringify(s)); change(plain(all), v);
        const nb = build(all), left = hardwareClashes(all, nb, stacks(all, nb).filter((q) => mine.has(q.bolt.id) || bolts.some((o) => len(sub(o.head, q.bolt.head)) < 600))).filter((q) => mine.has(q.bolt.id) || set.includes(q.part.member));
        if (left.length || worse(s, near, (t) => change(plain(t), v))) continue;
        change(tx, v); made = true;
        items.push({ kind: 'slide', by: d, dir: v, bolts: bolts.length, members: [...set, ...new Set([...tabs].map((id) => b.byId.get(b.byId.get(id).attachTo)?.member).filter(Boolean))], brace: brace.id });
        break;
      }
    }
    if (!made) items.push({ kind: 'stuck', gave: [c.bolt.id], bolt: c.bolt.id, joint: c.bolt.joint, members: plies.map((p) => p.part.member) });
  }
}

// ---- the whole ----
/* i18n-ignore-start: Manafe3 words */
const words = {
  weld_web: (g) => ({ title: 'Weld between web and flanges', was: 'not in the file', now: `${g.leg} mm fillet, both sides, full length`, ref: g.ref, note: 'As strong as the web in shear, so it is enough for any shear the web can take.' }),
  weld_plate: (g) => ({ title: g.file ? 'Welds the file only assumes' : 'Welds the file does not give', was: g.file ? `${g.file} mm, "ASSUMED"` : 'not in the file', now: g.cjp ? 'complete penetration' : `${g.leg} mm fillet, both sides${g.enough ? ' (kept: strong enough)' : ''}`, ref: g.ref, note: 'As strong as the plate it holds.' + (g.crane ? ' Fatigue of the crane brackets is not checked.' : '') }),
  weld_butt: () => ({ title: 'Joint in a flange, where it bends', was: 'not in the file', now: 'complete penetration butt weld, ground flush where a plate sits on it', ref: 'AISC 360-16 J2.1, Table J2.5: as strong as the flange', note: 'Or one flange plate, bent there.' }),
  joint: (g) => ({ title: 'Joint of two girts or purlins moved', was: `hole ${g.was} mm from the end`, now: `${g.now} mm from both ends; one piece ${g.by} mm longer, the other ${g.by} mm shorter`, ref: 'at least 1.5 d from the hole to the end (AISI S100)', note: 'The holes, the bracket and the bolts stay where they are.' }),
  row: (g) => ({ title: 'Bolt row moved away from the cap plate', was: `M${g.d}, ${g.was} mm from the plate: the nut stands on the weld`, now: `${g.now} mm; holes in both plates and the bolts moved ${g.by} mm`, ref: 'nut size ASME B18.2.4.6M; spacing AISC 360-16 J3.3', note: 'Tighten from the bolt head: no room for a socket on the nut.' }),
  slide: (g) => ({ title: 'Struts moved sideways with their end plates', was: 'bolts stand in the bracing plate beside them', now: `strut, its 2 end plates and ${g.bolts} bolts moved ${g.by} mm`, ref: 'clearance found on the model', note: 'Same pieces, same holes: only the place of the plate on the column changes.' }),
  rods: (g) => ({ title: 'Anchor rod nuts', was: `2 nuts on each rod, ${g.up} mm of rod above the plate`, now: 'one nut above the plate, one under it to level the column', ref: 'room for one heavy hex nut and a washer', note: 'Leave a gap for grout under the plate.' }),
};
/* i18n-ignore-end */

export function applyCompletion(tx, ask, answer) {
  if (tx.s.m3complete) throw new Error('This model is already completed. Undo it, or open the IFC file again.');   // i18n-ignore
  const b0 = build(tx.s), st0 = stacks(tx.s, b0), found = [], questions = [];
  const before = { loose: badLoose(b0), whole: whole(st0), hw: hardwareClashes(tx.s, b0, st0), clashes: clashCheck(tx.s, b0, { tol: 1 }).clashes.length };
  // welds
  const M = members(tx.s);
  for (const w of answer?.web_flange || []) { const m = M.get(w.key); if (w.status !== 'ASSUMED' || !m) { questions.push({ key: 'weld', member: w.key, value: w.why }); continue; } m.m3wf = { s: w.leg, cjp: !!w.cjp }; tx.updateMember(m.id, {}); found.push({ kind: 'weld_web', leg: w.leg, ref: w.ref, members: [m.id] }); }
  for (const id of new Set(b0.parts.filter((p) => p.builtUp && p.cjp && M.get(p.member)?.m3wf).map((p) => p.member))) found.push({ kind: 'weld_butt', members: [id] });
  for (const w of answer?.plate_welds || []) {
    const m = M.get(w.key);
    if (w.status !== 'ASSUMED' || !m) { questions.push({ key: 'weld', member: w.key, value: w.why }); continue; }
    const old = m.m3fwelds, file = old ? Math.min(...old.map((q) => q.s)) : 0;
    m.m3fwelds = cleanFileWelds((old || [{ n: 'to its member' }]).map((q) => ({ ...q, s: w.cjp ? 1 : w.leg, b: !q.a, by: true, ...(w.cjp ? { g: true } : {}), n: q.n.replace(/^.*ASSUMED:?\s*/i, '') || 'to its member' })));
    tx.updateMember(m.id, {});
    found.push({ kind: 'weld_plate', leg: w.leg, cjp: w.cjp, enough: w.file_enough, file, ref: w.ref, members: [m.id], crane: /crane/i.test(m.name) });
  }
  // places
  fixJoints(tx, b0, found, questions); fixRows(tx, before, found); fixSlides(tx, before, found);
  for (const q of found.filter((i) => i.kind === 'stuck')) questions.push({ key: 'clash', member: q.members[0], value: q.joint });
  const rods = st0.filter((q) => q.bolt.kind === 'ANCHORBOLT' && q.plies.length), two = rods.filter((q) => /^2 .*nut/i.test(q.bolt.nw || '') && q.from < 2 * hardwareOf(q.bolt).nut + 4 && q.from >= hardwareOf(q.bolt).nut + 4);
  if (two.length) found.push({ kind: 'rods', up: r1(two[0].from), members: [...new Set(two.flatMap((q) => q.plies.map((p) => p.part.member)))], n: two.length });
  // the same fix on several pieces is one item
  const items = [], group = bySize(found.filter((i) => words[i.kind]), (i) => [i.kind, i.leg, i.cjp, i.file, i.enough, i.by, i.was, i.now, i.crane].join('|'));
  for (const g of group.values()) items.push({ id: 'A' + (items.length + 1), kind: g[0].kind, ...words[g[0].kind](g[0]), n: g.length, members: [...new Set(g.flatMap((i) => i.members))] });
  const proposals = makeProposals(tx.s, answer, ask.see);
  tx.s.m3complete = { v: 1, items, proposals, questions: askDesigner(tx.s, ask.see, answer, questions, rods), notes: true };
  return tx.s.m3complete;
}

/* i18n-ignore-start: Manafe3 words */
function makeProposals(state, answer, see) {
  const out = [], ans = new Map((answer?.rod_ends || []).map((r) => [r.key, r])), ends = see.ends.filter((e) => e.row && ans.get(e.row.key)?.status === 'PROPOSAL');
  if (ends.length) {
    const a = ans.get(ends[0].row.key), e = ends[0];
    out.push({ id: 'P' + (out.length + 1), kind: 'rod_end', title: 'Missing lower end of the wall bracing', n: ends.length, members: ends.map((q) => q.member.id),
      what: [`A gusset PL ${e.t} on the top flange of the beam under the bar, weld ${e.row.leg} both sides, ${Math.round(e.row.weld_len)} long.`, `The same end plate and ${e.at.length} bolts M${e.bolt.d} x ${e.bolt.length} as the bar's other end. The bar is ${ends.map((q) => Math.round(q.cut)).join(' and ')} mm shorter.`],
      checks: a.rows.map(([w, ref, U, note]) => [w, ref, U, note]), basis: `The bar's own full tension, ${a.T} kN: along the beam ${a.H} kN, upwards ${a.V} kN.`,
      open: `The beam and its end connection must carry ${a.H} kN along the beam and ${a.V} kN up, with the floor load.` });
  }
  const la = new Map((answer?.rod_lifts || []).map((r) => [r.key, r])), lifts = (see.up?.lifts || []).filter((e) => e.row && la.get(e.row.key)?.status === 'PROPOSAL');
  if (lifts.length) {
    const worst = lifts.map((e) => la.get(e.row.key)).reduce((a, b) => (a.M >= b.M ? a : b)), by = bySize(lifts, (e) => e.d);
    out.push({ id: 'P' + (out.length + 1), kind: 'rod_lift', title: 'Bracing plates that stand on the anchor rods', n: lifts.length, members: [...new Set(lifts.flatMap((e) => [e.member.id, e.host, e.other]).filter(Boolean))],
      lifts: lifts.map((e) => ({ m: e.member.id, end: e.end, d: e.d, k: e.k, up: e.up, top: e.other })), stop: [...new Set(lifts.map((e) => e.host).filter(Boolean))],
      what: [`In the file the lower plate of ${lifts.length} bracing bars is over an anchor rod: the nut cannot be put on${lifts.some((e) => e.rods.some((r) => r.free < r.bolt.d / 2)) ? ', and at some columns the plate stands on the rod itself' : ''}.`, `The lower end goes up the column: ${[...by].map(([d, l]) => `${l.length} bars by ${d} mm`).join(', ')}. The upper end ${lifts.some((e) => e.k) ? `stays, or goes ${Math.max(...lifts.map((e) => Math.abs(e.k)))} mm along the column where a nut needs it` : 'stays'}. The bar and its plates take the new slope.`, 'The lower gusset is cut straight to the column web. Bolts and thicknesses stay as in the file.'],
      checks: worst.rows, basis: `The bar's own full tension, ${worst.T} kN: ${worst.H} kN across the column.`, open: `The bracing force now meets the column ${Math.max(...lifts.map((e) => e.d))} mm higher above its base. The base plate and anchor rods under this force.` });
  }
  const rows = (answer?.flange_braces || []).filter((r) => r.status === 'PROPOSAL'), kinds = new Map(see.braces.hosts.map((h) => [h.id, h.kind]));
  if (rows.length) {
    const say = (k, name) => { const l = rows.filter((r) => kinds.get(r.key) === k); if (!l.length) return null; const q = l.reduce((a, b) => (a.kept_now <= b.kept_now ? a : b)), w = l.reduce((a, b) => (a.kept <= b.kept ? a : b)); return `${name}: with no brace the inner flange keeps ${Math.round(q.kept_now * 100)} % of its full bending strength (whole length taken as unbraced); with a brace at every ${w.every > 1 ? w.every + '. ' : ''}${k === 'column' ? 'girt' : 'purlin'} (${Math.round(w.spacing)} mm) ${Math.round(w.kept * 100)} %.`; };
    const worst = rows.reduce((a, b) => (a.P >= b.P ? a : b));
    out.push({ id: 'P' + (out.length + 1), kind: 'flange_braces', title: 'Braces to the inner flanges of rafters and columns', every: Object.fromEntries(rows.map((r) => [r.key, r.every])), members: rows.map((r) => r.key),
      what: [`Angle L${worst.brace.b}x${worst.brace.b}x${worst.brace.t}, one side, at 45 degrees from the inner flange to the purlin or girt web, one bolt M12 class 8.8 at each end.`, 'A clip PL 6x90x90 on web and inner flange, weld 5 both sides; one hole 14 in the purlin or girt web.', say('beam', 'Rafters'), say('column', 'Columns')].filter(Boolean),
      checks: worst.rows, basis: `Brace force ${worst.P} kN: 2 % of the inner flange's full yield force.`, open: 'The spacing the design was made with. The purlin or girt under the brace force. Fewer braces may do.' });
  }
  return out;
}
function askDesigner(state, see, answer, questions, rods) {
  const out = [], M = members(state), name = (id) => { const m = M.get(id); return m ? m.m3tag || m.name || m.id : id; };
  for (const [k, l] of bySize(questions, (q) => q.key)) {
    const who = [...new Set(l.map((q) => name(q.member)))].slice(0, 12).join(', ');
    out.push(k === 'weld' ? { title: 'Weld sizes not found', text: `${who}: ${l[0].value}. Give the size.` } : k === 'short_end' ? { title: 'Hole too near a member\'s end', text: `${who}: ${l[0].value} mm. No joint there to move.` } : { title: 'Bolts that touch other steel', text: `${[...new Set(l.map((q) => q.value))].join(', ')}: no place found by moving the brace.` });
  }
  for (const e of (see.up?.lifts || []).filter((q) => q.why)) out.push({ title: 'Bracing plate on an anchor rod', text: `${name(e.member.id)}: ${e.why}.` });
  if (see.up?.rest.length) { const l = see.up.rest, j = [...new Set(l.map((c) => c.bolt.joint))], p = l[0]; out.push({ title: 'Anchor rods close to the steel beside them', text: `${j.slice(0, 12).join(', ')}: ${p.free} mm clear round the rod's centre at ${name(p.part.member)}; the nut's corners need ${r1(hardwareOf(p.bolt).r)}. A round washer of the usual size does not fit. Confirm the place of the rods or of the column on its base plate.` }); }
  for (const e of see.ends.filter((q) => q.why)) out.push({ title: 'Brace end with no connection', text: `${name(e.member.id)}, its ${e.end}: ${e.why}.` });
  const fl = (answer?.bolted_flanges || []).filter((r) => r.status === 'PROPOSAL' && r.t < r.t_full);
  if (fl.length) { const r = fl.reduce((a, b) => (a.share <= b.share ? a : b)), f = see.flanges.find((q) => q.key === r.key); out.push({ title: 'Column flange at the knee', text: `The M${f.d} bolts pull a flange ${r.t} mm thick. To use the full ${r.bolt_T} kN of a bolt it needs ${r.t_full} mm; ${r.t} mm gives ${Math.round(r.share * 100)} % by the plain formula without stiffeners and prying. Confirm the knee moment, or give a thicker flange plate there.`, ref: r.ref }); }
  const crane = state.members.filter((m) => m.type === 'beam' && /crane beam|runway/i.test(m.name || ''));
  if (crane.length) out.push({ title: 'Crane beam: top flange not held sideways', text: `${crane.length} beams ${crane[0].profile}. The file gives no crane data. Needed: capacity, wheel loads, rail and stops. Then a tie from the top flange to the column at each bracket is sized for the side thrust.`, ref: 'AISC Design Guide 7' });
  if (rods.length) { const b = rods[0].bolt; out.push({ title: 'Anchor rods in the concrete', text: `${rods.length} rods M${b.d} x ${b.length} ${b.grade}: ${r1(b.length - rods[0].to)} mm below the plate, grout included. The foundation design must confirm the depth for the uplift.`, ref: 'ACI 318-19 chapter 17' }); }
  const bars = state.members.filter((m) => m.type === 'brace' && getProfile(m.profile, state.profiles)?.kind === 'RD');
  if (bars.length && !state.members.some((m) => /turnbuckle/i.test(m.name || ''))) out.push({ title: 'Bracing bars cannot be tightened', text: `${bars.length} bars with bolted ends and no turnbuckle. Suggested: a turnbuckle in the middle of each, left and right thread, as strong as the bar.`, ref: 'ASTM F1145' });
  return out.slice(0, 40);
}
/* i18n-ignore-end */

// ---- approved proposals ----
function addPlate(tx, loop, normal, t, holes, like) {
  const p = plateFromWorld({ loops3: [loop], normal, thickness: t, holes: holes.map((h) => ({ at: h.at, d: h.d })) });
  if (p.error) throw new Error('plate: ' + p.error);   // i18n-ignore
  const id = tx.addMember({ type: 'plate', profile: plateName(p.t, p.w), material: like.material, start: p.start, end: p.end, rotation: p.rotation, position: 'middle', name: like.name, ...(p.outline ? { outline: p.outline } : {}) });
  for (const h of p.holes) tx.addHole(id, { face: 'plate', x: h.x, y: h.y, d: h.d });
  return id;
}
function weldTo(tx, id, host, s, n) {
  if (host.bu) tx.updateMember(id, { m3weldTo: host.id, m3ifc: true }); else { tx.setAttach([id], host.id, 0); tx.updateMember(id, { m3ifc: true }); }
  const m = tx.s.members.find((q) => q.id === id); m.m3fwelds = cleanFileWelds([{ s, b: true, by: true, n }]);
}
function addRodEnd(tx, e) {
  const bar = tx.s.members.find((m) => m.id === e.member.id), host = tx.s.members.find((m) => m.id === e.host), hole = (l) => l.map((at) => ({ at, d: e.hole }));
  tx.updateMember(bar.id, { [e.end]: e.newEnd });
  const tongue = addPlate(tx, e.loops.tongue, e.n, e.t, hole(e.holesAt.tongue), e.tongueLike), gusset = addPlate(tx, e.loops.gusset, e.n, e.t, hole(e.holesAt.gusset), { ...e.gussetLike, name: e.gussetLike.name });
  weldTo(tx, tongue, bar, e.tongueLike.m3fwelds?.[0]?.s || 6, 'bar on the plate, both sides');   // i18n-ignore
  weldTo(tx, gusset, host, 6, 'gusset to the beam\'s top flange');   // i18n-ignore
  const bolts = e.bolts.map((head) => tx.addBolt({ d: e.bolt.d, length: e.bolt.length, grade: e.bolt.grade, kind: 'BOLT', head: head.map(r3), axis: e.n, joint: 'P-' + (bar.m3tag || bar.id), nw: e.bolt.nw }));
  return { members: [bar.id, tongue, gusset, host.id], bolts };
}
/** One brace: a clip on the host's web and inner flange, the angle, and a hole in the purlin or girt. → ids, or null when there is no room. */
function addBrace(tx, host, web, r, side, index) {
  const f = web.frame, t = web.profile.t, dirIn = -r.outer, sec = r.secs.filter((s) => (side > 0 ? s.us[1] : -s.us[0]) > Math.abs(r.v - r.inner) + 150).sort((a, b) => Math.abs((a.us[0] + a.us[1]) / 2) - Math.abs((b.us[0] + b.us[1]) / 2)).find((s) => (side > 0 ? s.us[0] : -s.us[1]) < 200);
  if (!sec) return null;
  const p = sec.part, tp = p.profile.t, uw = p.profile.kind === 'CFC' ? -p.profile.B / 2 + tp / 2 : 0, xw = local(f, world(p.frame, 0, uw, 0))[0];
  // the side of the purlin's web without its inner flange
  const foot = (s) => index.near(world(f, xw + s * 25, side * 700, r.v + dirIn * (p.profile.H / 2 - tp / 2))).some((S) => S.id === p.id && depthIn(S, world(f, xw + s * 25, side * 700, r.v + dirIn * (p.profile.H / 2 - tp / 2))) > 0);
  const s = foot(1) ? -1 : 1, xc = xw + s * tp / 2;
  if (s === -1 && foot(-1)) return null;
  const C = [side * (t / 2 + 55), r.inner - dirIn * 45], D = [C[0] + side * Math.abs(r.v - C[1]), r.v], W = (x, q) => world(f, x, q[0], q[1]);
  const clip = [[t / 2, 0], [t / 2 + 90, 0], [t / 2 + 90, 90], [t / 2, 90]].map(([u, v]) => W(xc - s * 3, [side * u, r.inner - dirIn * v]));
  const like = { material: host.material, name: 'FLANGE BRACE CLIP' }, ids = [];
  const c = addPlate(tx, clip, f.x, 6, [{ at: W(xc - s * 3, C), d: 14 }], like); ids.push(c);
  weldTo(tx, c, host, 5, 'clip to web and inner flange');   // i18n-ignore
  // the angle: its leg on the web's face, the bolts 28 from the heel, 25 from each end
  const ax = norm(sub(W(0, D), W(0, C))), U = mul(f.x, s), V = cross(ax, U), centre = (q) => add(add(W(xc, q), mul(U, 25)), mul(V, -3));
  const a = sub(centre(C), mul(ax, 25)), z = add(centre(D), mul(ax, 25)), f0 = frame(a, z, 0), rot = Math.atan2(dot(U, f0.v), dot(U, f0.u)) * 180 / Math.PI, L = len(sub(z, a));
  const b = tx.addMember({ type: 'brace', profile: 'L50x5', material: 'ASTM A36M', start: a.map(r3), end: z.map(r3), rotation: r3(((rot % 360) + 360) % 360), position: 'middle', name: 'Flange brace' });
  for (const x of [25, L - 25]) tx.addHole(b, { face: 'web', x: r3(x), y: 3, d: 14 });
  ids.push(b);
  const at = local(p.frame, W(xw, D)), h = tx.addHole(p.member, { face: 'web', x: r3(at[0]), y: r3(at[2] - p.voff), d: 14 });
  const nw = '1 Hex nut ISO 4032 class 8 + 1 Washer ISO 7089', bolts = [[C, 6], [D, tp]].map(([q, g]) => tx.addBolt({ d: 12, length: 35, grade: 'ISO 8.8', kind: 'BOLT', head: W(xc - s * g, q).map(r3), axis: U, joint: 'FB', nw }));
  return { ids, sec: p.member, hole: h, bolts };
}

export function approveProposal(tx, id, { by, date = '' } = {}) {
  const c = tx.s.m3complete, p = c?.proposals.find((q) => q.id === id), who = String(by || '').trim().slice(0, 60);
  if (!p) throw new Error('No such proposal: ' + id);   // i18n-ignore
  if (who.length < 3) throw new Error('The name of the design engineer who approves it is needed.');   // i18n-ignore
  if (p.approved) throw new Error(p.id + ' is already approved.');   // i18n-ignore
  const b = build(tx.s), left = [], touched = new Set();
  let n = 0;
  if (p.kind === 'rod_end') for (const e of rodEnds(tx.s, b).filter((q) => q.row && p.members.includes(q.member.id))) { for (const m of addRodEnd(tx, e).members) touched.add(m); n++; }
  let was = null;
  if (p.kind === 'rod_lift') for (const l of p.lifts || []) {
    const m = tx.s.members.find((q) => q.id === l.m), now = build(tx.s);
    was = was || state3(tx.s, now);
    const s = JSON.parse(JSON.stringify(tx.s)), at = { member: l.m, end: l.end, d: l.d, k: l.k || 0, up: l.up };
    if (!m || !ends2(s, now, l.m, l.end)) { left.push(m?.m3tag || l.m); continue; }
    raise(plain(s), now, at);
    const then = state3(s, build(s));
    if (!better(then, was)) { left.push(m.m3tag || l.m); continue; }
    const E = raise(tx, now, at); n++; was = then;
    for (const k of [l.m, E.low.tongue.member, E.low.gusset.member, E.top.tongue.member, E.top.gusset.member, now.byId.get(E.low.gusset.attachTo)?.member, now.byId.get(E.top.gusset.attachTo)?.member]) if (k) touched.add(k);
  }
  if (p.kind === 'flange_braces') {
    const index = solidIndex(solids(tx.s, b, null)), made = [];
    for (const h of braceStations(tx.s, b)) {
      const host = tx.s.members.find((m) => m.id === h.id), every = p.every?.[h.id] || 1;
      h.rows.forEach((r, i) => {
        if ((i + 1) % every && i) return;
        const q = [1, -1].map((side) => () => addBrace(tx, host, h.web, r, side, index)).reduce((a, f) => a || f(), null);
        if (q) made.push({ ...q, host: h.id, x: r.x }); else left.push(`${host.m3tag || host.name} at ${Math.round(r.x)}`);
      });
    }
    // a brace that runs into other steel is taken out again and listed
    const nb = build(tx.s), bad = new Set([...clashCheck(tx.s, nb, { tol: 1 }).clashes.flatMap((k) => [k.a.id, k.b.id]), ...hardwareClashes(tx.s, nb).filter((k) => k.bolt.joint === 'FB').flatMap((k) => [k.bolt.id, k.part.member])]);
    for (const q of made) {
      if (q.ids.some((k) => bad.has(k)) || q.bolts.some((k) => bad.has(k))) { tx.removeMembers(q.ids); tx.removeHole(q.sec, q.hole); tx.removeBolts(q.bolts); const host = tx.s.members.find((m) => m.id === q.host); left.push(`${host.m3tag || host.name} at ${Math.round(q.x)}`); continue; }
      n++; for (const k of [...q.ids, q.sec, q.host]) touched.add(k);
    }
  }
  tx.s.m3complete = { ...c, proposals: c.proposals.map((q) => (q.id !== id ? q : { ...q, approved: { by: who, date: String(date).slice(0, 20) }, placed: n, members: [...touched], left: left.slice(0, 60) })) };
  return { placed: n, left };
}

/** What the sheets say of these members: ["A3: …", …]. */
export function fixLines(state, ids) {
  const c = state.m3complete, on = new Set(ids);
  if (!c) return [];
  const stop = c.proposals.filter((p) => !p.approved && p.stop?.some((m) => on.has(m))).map((p) => `STOP: do not weld the lowest bracing plate. It stands on the anchor rods. Wait for the design engineer's answer to ${p.id}`);   // i18n-ignore
  const wait = c.proposals.filter((p) => !p.approved && p.kind === 'rod_lift').flatMap((p) => p.lifts.flatMap((l) => (on.has(l.m) ? [`WAIT: do not cut this bar or weld its end plates. Its length changes with the design engineer's answer to ${p.id}`]   // i18n-ignore
    : on.has(l.top) ? [`WAIT: do not weld the upper plate of the bracing ${state.members.find((q) => q.id === l.m)?.m3tag || ''}. Its slope changes with the design engineer's answer to ${p.id}`] : [])));   // i18n-ignore
  return [...stop, ...new Set(wait), ...c.items.filter((i) => !/^weld/.test(i.kind)), ...c.proposals.filter((p) => p.approved)].filter((i) => typeof i === 'string' || i.members.some((m) => on.has(m)))
    .map((i) => (typeof i === 'string' ? i : i.approved ? `${i.id} ${i.title}: added, approved by ${i.approved.by}` : `${i.id} ${BY}: ${i.title}: ${i.now}`));   // i18n-ignore
}

const txt = (v, n) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').slice(0, n);
export function cleanComplete(raw) {
  if (!raw || typeof raw !== 'object' || raw.v !== 1) return null;
  const list = (l, n) => (Array.isArray(l) ? l : []).slice(0, n).filter((q) => q && typeof q === 'object'), ids = (l) => (Array.isArray(l) ? l : []).filter((q) => /^m\d{1,9}$/.test(q)).slice(0, 20000);
  return { v: 1, notes: raw.notes === true,
    items: list(raw.items, 200).filter((i) => words[i.kind]).map((i) => ({ id: txt(i.id, 6), kind: i.kind, title: txt(i.title, 100), was: txt(i.was, 160), now: txt(i.now, 200), ref: txt(i.ref, 160), note: txt(i.note, 200), n: Number(i.n) || 1, members: ids(i.members) })),
    proposals: list(raw.proposals, 40).filter((p) => ['rod_end', 'rod_lift', 'flange_braces'].includes(p.kind)).map((p) => ({ id: txt(p.id, 6), kind: p.kind, title: txt(p.title, 100), ...(p.n ? { n: Number(p.n) || 1 } : {}), members: ids(p.members), what: list(p.what?.map?.((q) => ({ q })), 12).map((q) => txt(q.q, 300)),
      checks: (Array.isArray(p.checks) ? p.checks : []).slice(0, 20).filter(Array.isArray).map((r) => [txt(r[0], 80), txt(r[1], 60), r[2] == null ? null : Number(r[2]), txt(r[3], 80)]), basis: txt(p.basis, 240), open: txt(p.open, 300),
      ...(p.kind === 'rod_lift' ? { stop: ids(p.stop), lifts: list(p.lifts, 200).filter((l) => /^m\d{1,9}$/.test(l.m) && l.d > 0 && l.d <= LIFT && Array.isArray(l.up) && l.up.length === 3 && l.up.every(Number.isFinite)).map((l) => ({ m: l.m, end: l.end === 'end' ? 'end' : 'start', d: Number(l.d), k: Math.abs(l.k) <= 10 ? Number(l.k) : 0, up: l.up.map(Number), ...(/^m\d{1,9}$/.test(l.top) ? { top: l.top } : {}) })) } : {}),
      ...(p.every ? { every: Object.fromEntries(Object.entries(p.every).filter(([k, v]) => /^m\d{1,9}$/.test(k) && v >= 1 && v <= 9).map(([k, v]) => [k, Math.round(v)])) } : {}),
      ...(p.approved && txt(p.approved.by, 60).trim().length >= 3 ? { approved: { by: txt(p.approved.by, 60), date: txt(p.approved.date, 20) }, placed: Number(p.placed) || 0, left: (Array.isArray(p.left) ? p.left : []).slice(0, 60).map((q) => txt(q, 60)) } : {}) })),
    questions: list(raw.questions, 40).map((q) => ({ title: txt(q.title, 100), text: txt(q.text, 500), ...(q.ref ? { ref: txt(q.ref, 160) } : {}) })) };
}
