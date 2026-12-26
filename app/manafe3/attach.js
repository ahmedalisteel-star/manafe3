/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * attach.js — a plate the engine welded to a member (fast track F1, build step 4; HANDOVER item 22). No DOM.
 *
 * A generated cleat or cap plate carries `m3weldTo`: the id of the member it is welded to (the engine's `host_id`, set only
 * when the host has steel at the plate's whole foot). build.js attaches the plate's part to the main part of the host's
 * piece that holds its foot (a built-up member: that shipping piece's web), so it ships in that assembly.
 *
 *   weldTarget(plate part, host parts, byId, role) → { attachTo } | { problem }
 *       A cleat's foot = its start end: its middle and both edges across its width (± b / 2). Each point must lie on the
 *       host's steel (within FOOT_TOL of one of its parts: the same rule as the engine's foot rule). A cap plate lies on its
 *       host: the middle of one of its faces must be on the host's steel. The plate is attached to the main part of the host
 *       part nearest that point. Otherwise it stays loose, with a problem.
 *   Plates with no `m3weldTo` (the engine gave no host: NOT ATTACHED, item 28) are not touched here and give no problem
 *   (their Problems entry is build step 6).
 */
const FOOT_TOL = 1;   // mm

// ---- F1 build step 6: the words every output uses, and the flags build.js puts on parts (user 2026-12-02) ----
export const NOT_ATTACHED = 'NOT ATTACHED - needs detail (item 28)';
export const NOT_DESIGNED = 'NOT DESIGNED';
export const WC_TOP_NOTE = 'sliding wind-column top: bolts FINGER TIGHT with LOCKED nuts, long slots under a plate washer; checked by hand only, NOT VERIFIED (rafter flange and web included)';
export const ER_RIDGE_NOTE = 'end-rafter ridge joint (over the ridge column): NOT DESIGNED, not drawn';   // item 14
export const ITEM13_NOTE = 'roof rod position open (item 13) - holes may move';
export const longCleatNote = (profile, length) => `Long cleat ${profile} x ${Math.round(length)}: flexible, NOT DESIGNED; check NOT EVALUATED (item 22)`;
export const PLATE_ROLES = new Set(['cleat', 'cap_plate', 'knee_cap', 'knee_stiffener', 'knee_diagonal', 'end_plate', 'brace_clip', 'wc_clip', 'wc_stiffener']);   // F2 batch 1: + the knee plates; N6 (2026-12-23): + the flange-brace clip
/** F2 batch 1: plates welded edge-on to their host (knee stiffeners and diagonals: weldTarget role 'edge') */
export const EDGE_ROLES = new Set(['knee_stiffener', 'knee_diagonal', 'wc_stiffener']);
/** Plates whose foot is their start end (welded on that edge): a cleat, and the flange-brace clip (N6, 2026-12-23). */
export const FOOT_ROLES = new Set(['cleat', 'brace_clip', 'wc_clip']);   // D7: + the wind-column top clip
/** What each generated plate is called on the drawings (F3). */
export const ROLE_WORDS = { cleat: 'cleat', cap_plate: 'cap plate', knee_cap: 'knee cap plate', knee_stiffener: 'knee stiffener', knee_diagonal: 'knee diagonal stiffener', end_plate: 'end plate',
  brace_clip: 'flange-brace clip', wc_clip: 'wind-column clip', wc_stiffener: 'rafter web stiffener' };
const RAFTER_ROLES = new Set(['rafter', 'end_rafter']);
const ROD_REACH = 600;   // mm: a roof-rod end this close to a rafter's line is on that rafter

function segDist3(P, a, b) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L2 = dot(d, d);
  const t = L2 ? Math.max(0, Math.min(1, dot(sub(P, a), d) / L2)) : 0;
  return Math.hypot(P[0] - a[0] - t * d[0], P[1] - a[1] - t * d[1], P[2] - a[2] - t * d[2]);
}
const setFlag = (o, k, on) => { if (on) o[k] = true; else delete o[k]; };

/**
 * Every build (kept parts too): on a generated cleat's or cap plate's part, m3na (not attached: no link, host gone, foot off),
 * m3nd (NOT DESIGNED: every cap plate, and a cleat the engine marked designed: false) and m3long (that cleat: the long cleat);
 * on the first piece of every rafter that holds a roof-rod end, m3item13 (open item 13). marks.js splits a part mark on m3na.
 */
export function f1Flags(state, byId) {
  const rafters = [];
  const rods = [];
  for (const m of state.members) {
    if (PLATE_ROLES.has(m.m3role)) {
      const part = byId.get(m.id);
      if (!part) continue;
      setFlag(part, 'm3na', !part.attachTo);
      part.m3what = ROLE_WORDS[m.m3role];
      setFlag(part, 'm3nd', (m.m3role === 'cap_plate' && !m.m3pt) || !!m.m3nd);
      setFlag(part, 'm3wct', m.m3role === 'wc_clip' && !m.m3pt);   // D7: the sliding wind-column top
      setFlag(part, 'm3long', m.m3role === 'cleat' && !!m.m3nd);
    } else if (RAFTER_ROLES.has(m.m3role)) rafters.push(m);
    else if (m.m3role === 'roof_brace') rods.push(m);
    else if (m.m3role === 'wind_column') { const part = byId.get(m.id + '.s1.web'); if (part) setFlag(part, 'm3wct', !!m.bu?.trimEnd && !m.m3pt); }   // D7
  }
  const hit = new Set();
  for (const r of rods) for (const P of [r.start, r.end]) {
    let best = null;
    for (const m of rafters) { const d = segDist3(P, m.start, m.end); if (d < ROD_REACH && (!best || d < best.d)) best = { d, id: m.id }; }
    if (best) hit.add(best.id);
  }
  for (const m of rafters) { const part = byId.get(m.id + '.s1.web') || byId.get(m.id); if (part) setFlag(part, 'm3item13', hit.has(m.id)); }
  for (const m of rafters) { const part = m.m3role === 'end_rafter' && byId.get(`${m.id}.s${m.bu?.segments?.length}.web`); if (part) setFlag(part, 'm3err', !m.bu.trimEnd); }   // item 14: the segment at the ridge
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

function segDist(p, a, b) {
  const d = [b[0] - a[0], b[1] - a[1]], L2 = d[0] * d[0] + d[1] * d[1];
  const t = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / L2)) : 0;
  return Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1]);
}
/** Distance from a point to a closed polygon in its plane (0 inside). */
function polyDist(p, O) {
  let inside = false, m = Infinity;
  for (let i = 0, j = O.length - 1; i < O.length; j = i++) {
    const a = O[i], b = O[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
    m = Math.min(m, segDist(p, a, b));
  }
  return inside ? 0 : m;
}
/** Distance (mm) from a world point to a part's steel: a shaped plate by its outline, a plate by b × t, any other section by its box. */
export function distToPart(P, q) {
  const r = sub(P, q.frame.o), x = dot(r, q.frame.x), u = dot(r, q.frame.u), v = dot(r, q.frame.v), pr = q.profile;
  const along = Math.max(0, -x, x - q.length);
  if (pr.kind === 'SPL') return Math.hypot(polyDist([x, v], pr.outline), Math.max(0, Math.abs(u) - pr.t / 2));
  if (pr.kind === 'PL') return Math.hypot(along, Math.max(0, Math.abs(u) - pr.b / 2), Math.max(0, Math.abs(v) - pr.t / 2));
  return Math.hypot(along, Math.max(0, Math.abs(u) - pr.width / 2), Math.max(0, Math.abs(v - (q.voff || 0)) - pr.depth / 2));
}

export const weldProblem = {
  gone: (name, host) => `${name}: the member it is welded to (${host}) is not in the model - the plate is loose, not attached`,
  off: (name, hostName) => `${name}: its foot is not on the member it is welded to (${hostName}) - the plate is loose, not attached`,
};

const nearest = (P, hostParts) => { let near = null; for (const q of hostParts) { const d = distToPart(P, q); if (!near || d < near.d) near = { d, q }; } return near; };

/**
 * part: the plate's part; hostParts: every part of the host member; byId: the build's parts by id (to find a part's main part).
 * role 'cleat': the foot is the start end (its middle and both edges). role 'edge' (F2 batch 1, a knee stiffener or diagonal,
 * welded edge-on between the flanges): its centre must be within half its width (+ FOOT_TOL) of the host's steel. Any other
 * role 'any': a part linked by the IFC import (face, else edge; a section by an end). Any other
 * plate (a cap plate, an end plate) lies on its host: the middle of one of its faces (± t / 2 from its centre) must be on
 * the host's steel.
 */
export function weldTarget(part, hostParts, byId, role = 'cleat') {
  if (role === 'any') {   // a part the IFC import linked: a plate by its face, else by its edge; any other section by one of its ends
    if (part.type === 'plate') { const r = weldTarget(part, hostParts, byId, 'face'); if (!r.problem) return r; const e = weldTarget(part, hostParts, byId, 'edge'); if (!e.problem) return e; }
    const near = [part.start, part.end].map((P) => nearest(P, hostParts)).filter((n) => n && n.d <= FOOT_TOL).sort((a, b) => a.d - b.d)[0];
    if (near) return { attachTo: mainPart(near.q, byId).id };
    if (part.type !== 'plate') return { problem: 'off' };
    // a plate set at an angle (a gusset along a rod): it stands on the corner of one of its edges
    const b = (part.profile.b ?? part.profile.width) / 2, corners = part.outline?.pts ? part.outline.pts.map(([x, u]) => [x, u]) : [[0, -b], [0, b], [part.length, -b], [part.length, b]], t2 = (part.profile.t ?? 0) / 2;
    const hit = corners.flatMap(([x, u]) => [-t2, 0, t2].map((v) => nearest(part.frame.o.map((s, i) => s + x * part.frame.x[i] + u * part.frame.u[i] + v * part.frame.v[i]), hostParts))).filter((n) => n && n.d <= FOOT_TOL).sort((p, q) => p.d - q.d)[0];
    return hit ? { attachTo: mainPart(hit.q, byId).id } : { problem: 'off' };
  }
  let best = null;
  if (role === 'cleat') {
    const half = (part.profile.b ?? part.profile.width) / 2;
    const foot = [0, -half, half].map((a) => part.start.map((s, i) => s + a * part.frame.u[i]));
    for (const P of foot) {
      const near = nearest(P, hostParts);
      if (!near || near.d > FOOT_TOL) return { problem: 'off' };
      if (P === foot[0]) best = near.q;
    }
  } else if (role === 'edge') {
    const mid = part.start.map((s, i) => (s + part.end[i]) / 2), near = nearest(mid, hostParts);
    if (!near || near.d > (part.profile.kind === 'SPL' ? part.profile.depth : (part.profile.b ?? part.profile.width)) / 2 + FOOT_TOL) return { problem: 'off' };   // F2 #6: a shaped plate's width is its depth
    best = near.q;
  } else {
    const t2 = (part.profile.t ?? part.profile.depth) / 2, mid = part.start.map((s, i) => (s + part.end[i]) / 2);
    const faces = [-t2, t2].map((a) => nearest(mid.map((s, i) => s + a * part.frame.v[i]), hostParts)).filter((n) => n && n.d <= FOOT_TOL);
    if (!faces.length) return { problem: 'off' };
    best = faces.sort((a, b) => a.d - b.d)[0].q;
  }
  return { attachTo: mainPart(best, byId).id };
}
/** The main part of the assembly a part is in. */
export function mainPart(part, byId) {
  let main = part, guard = 0;
  while (main.attachTo && byId.get(main.attachTo) && guard++ < 10) main = byId.get(main.attachTo);
  return main;
}
