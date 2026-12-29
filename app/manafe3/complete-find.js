/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * complete-find.js — what stops an imported building from being fabricated as the file has it (used by complete.js). DOM-free; changes nothing.
 * Record: docs/reports/ifc-complete.md; tests: tests/bin/test-manafe3-complete.mjs.
 *
 *   stacks(state, built) → [{ bolt, plies: [{ part, hole, a, b }], from, to }]   the holes each loose bolt goes through, along its axis (mm from its head)
 *   hardwareClashes(state, built, list?) → [{ bolt, part, side: 'head' | 'nut', weld }]
 *       a head, or the washer, nut and bolt end, that stands in steel the bolt does not hold; weld: it is only the fillet beside it that is in the way
 *   rodClashes(state, built, list?) → [{ bolt, part, free }]
 *       an anchor rod whose nut cannot be put on from above: steel within the nut's corners and 3 mm, from the base plate up to a nut's height over the rod;
 *       free = the radius that is clear, mm (user 2026-12-26: a bracing plate stood on a rod, and only bolts were looked at)
 *   shortEnds(state, built) → [{ member, hole, x, end, e, need }]      a hole nearer to a member's end than 1.5 d
 *   freeEnds(state, built)  → [{ member, end, other }]                a brace with a connection at one end only
 */
import { add, mul, sub, dot, norm, cross, len } from '../geom.js';
import { holeGeom } from '../drawings.js';
import { solids, solidIndex, depthIn } from '../clash.js';

/** Nut: across corners and thickness, the greatest: heavy hex ASME B18.2.4.6M (ASTM A563M); else ISO 4032. Head: thickness (the same corners). Washer: thickness. */
export const HARDWARE = {
  heavy: { 12: [24.25, 12.3], 14: [27.71, 14.3], 16: [31.18, 17.1], 20: [39.26, 20.7], 22: [41.57, 23.6], 24: [47.34, 24.2], 27: [53.12, 27.5], 30: [57.74, 30.7], 36: [69.28, 36.6] },
  plain: { 10: [18.5, 8.4], 12: [20.8, 10.8], 14: [24.2, 12.8], 16: [27.7, 14.8], 20: [34.6, 18], 22: [39.3, 19.4], 24: [41.6, 21.5], 27: [47.3, 23.8], 30: [53.1, 25.6], 36: [63.5, 31] },
  head: 0.66, washer: 4,
};
export function hardwareOf(b) {
  const t = /heavy/i.test(b.nw || '') || /A\s?325|A\s?490|F3125/i.test(b.grade || '') ? HARDWARE.heavy : HARDWARE.plain, r = t[Math.round(b.d)];
  return r ? { r: r[0] / 2, nut: r[1], head: HARDWARE.head * b.d, washer: HARDWARE.washer } : { r: b.d, nut: b.d, head: HARDWARE.head * b.d, washer: HARDWARE.washer };
}

export function stacks(state, built) {
  const cell = 250, grid = new Map(), key = (p) => p.map((v) => Math.floor(v / cell)).join();
  for (const part of built.parts) for (const h of part.holes || []) { const g = holeGeom(part, h), k = key(g.c); if (!grid.has(k)) grid.set(k, []); grid.get(k).push({ part, hole: h, g }); }
  return (state.bolts || []).map((bolt) => {
    const mid = add(bolt.head, mul(bolt.axis, bolt.length / 2)), c = mid.map((v) => Math.floor(v / cell)), plies = [];
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) for (const q of grid.get([c[0] + x, c[1] + y, c[2] + z].join()) || []) {
      const d = sub(q.g.c, bolt.head), t = dot(d, bolt.axis), room = Math.max(3, (q.hole.slot ? q.hole.slot.run / 2 : 0) + 3);
      if (t < -q.g.t || t > bolt.length || Math.abs(dot(q.g.axis, bolt.axis)) < 0.95 || len(sub(d, mul(bolt.axis, t))) > room) continue;
      plies.push({ part: q.part, hole: q.hole, a: t - q.g.t / 2, b: t + q.g.t / 2, c: q.g.c });
    }
    plies.sort((p, q) => p.a - q.a);
    return { bolt, plies, from: plies.length ? Math.min(...plies.map((p) => p.a)) : 0, to: plies.length ? Math.max(...plies.map((p) => p.b)) : 0 };
  });
}

/** The fillet leg along a part's edges, from the model's welds: part id → mm. */
export function legsOf(built) {
  const out = new Map();
  for (const w of built.welds || []) if (w.size > 0) out.set(w.between[1], Math.max(out.get(w.between[1]) || 0, w.size));
  return out;
}

export function hardwareClashes(state, built, list = stacks(state, built)) {
  const index = solidIndex(solids(state, built, null)), legs = legsOf(built), out = [];
  const root = (p) => p.attachTo || p.id;
  for (const { bolt, plies, from, to } of list) {
    if (bolt.kind === 'ANCHORBOLT' || !plies.length) continue;
    const X = bolt.axis, U = norm(cross(X, Math.abs(X[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), V = cross(X, U), H = hardwareOf(bolt), own = new Set(plies.map((p) => p.part.id)), mains = new Set(plies.map((p) => root(p.part)));
    const ring = (t, r, test) => { for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12, P = add(add(bolt.head, mul(X, t)), add(mul(U, r * Math.cos(a)), mul(V, r * Math.sin(a)))); const hit = index.near(P).find((S) => S.kind === 'steel' && !own.has(S.id) && test(S, P)); if (hit) return hit.part; } return null; };
    const inSteel = (S, P) => depthIn(S, P) > 0.3;
    for (const [side, face, k, h] of [['head', from, -1, H.head], ['nut', to, 1, H.washer + H.nut]]) {
      let hit = null, weld = false;
      for (const q of [1, h / 2, h]) hit = hit || ring(face + k * q, H.r, inSteel);
      if (!hit && side === 'nut' && bolt.length > to + h) hit = ring(bolt.length - 1, bolt.d / 2, inSteel);
      if (!hit) for (const leg of new Set(legs.values())) {   // the fillet of a plate that stands on the bolted plate beside the nut
        hit = hit || ring(face + k * 0.5, H.r + leg - 0.5, (S, P) => legs.get(S.id) === leg && mains.has(root(S.part)) && !!S.part.profile.t && Math.abs(dot(S.part.profile.kind === 'SPL' ? S.part.frame.u : S.part.frame.v, X)) < 0.2 && depthIn(S, P) > 0.3);
        weld = !!hit;
        if (hit) break;
      }
      if (hit) out.push({ bolt, part: hit, side, weld });
    }
  }
  return out;
}

export function rodClashes(state, built, list = stacks(state, built)) {
  const index = solidIndex(solids(state, built, null)), out = [];
  for (const { bolt, plies, from } of list) {
    if (bolt.kind !== 'ANCHORBOLT' || !plies.length) continue;
    const X = mul(bolt.axis, -1), U = norm(cross(X, Math.abs(X[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), V = cross(X, U), H = hardwareOf(bolt), own = new Set(plies.map((p) => p.part.id)), r0 = Math.ceil(H.r) + 3;
    const at = (t, r) => { for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12, P = add(add(bolt.head, mul(X, t)), add(mul(U, r * Math.cos(a)), mul(V, r * Math.sin(a)))), hit = index.near(P).find((S) => S.kind === 'steel' && !own.has(S.id) && depthIn(S, P) > 0.3); if (hit) return hit; } return null; };
    let part = null, free = r0;
    for (let t = 1 - from; t <= H.nut + 2; t += 3) for (let r = 0; r < free; r = r < free - 1 ? Math.min(r + 3, free - 1) : free) {   // every 3 mm, then back to the first one: a wider ring crosses every wall a narrower one does
      let hit = at(t, r);
      if (!hit) continue;
      while (r > 0) { const q = at(t, r - 1); if (!q) break; hit = q; r--; }
      free = r; part = hit.part;
    }
    if (part) out.push({ bolt, part, free });
  }
  return out;
}

export function shortEnds(state, built) {
  const out = [];
  for (const m of state.members) {
    if (m.bu || m.type === 'plate') continue;
    const L = len(sub(m.end, m.start));
    for (const h of m.holes || []) { const e = Math.min(h.x, L - h.x), need = 1.5 * (h.d - 2); if (e < need) out.push({ member: m, hole: h, end: h.x < L / 2 ? 'start' : 'end', e, need }); }
  }
  return out;
}

export function freeEnds(state, built) {
  const on = new Map(), out = [];
  for (const p of built.parts) if (p.attachTo && p.type === 'plate') { if (!on.has(p.attachTo)) on.set(p.attachTo, []); on.get(p.attachTo).push(p); }
  for (const m of state.members) {
    const list = m.type === 'brace' && !m.bu && !(m.holes || []).length ? on.get(m.id) : null;
    if (!list) continue;
    const near = (P) => list.some((p) => [p.start, p.end].some((q) => len(sub(q, P)) < 300));
    const a = near(m.start), b = near(m.end);
    if (a !== b) out.push({ member: m, end: a ? 'end' : 'start', plate: list[0] });
  }
  return out;
}
