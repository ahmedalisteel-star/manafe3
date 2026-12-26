/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * ifc-solids.js — shapes other programs write in an IFC, turned into Manafe3's own (used by ifc-import.js). DOM-free, no IFC
 * reading here: plain points, mm. Tests: tests/bin/test-manafe3-ifc-solids.mjs.
 *
 *   outlineSection(loop) → { kind: 'L' | 'CFC' | 'CFZ', dims, pos: { X, Y, Z, O } } | null
 *       A closed profile outline [[x, y, bulge?], …] that is an angle or a lipped C / Z, whichever way it is turned or
 *       mirrored. The corners may be sharp, arcs or short chords; the inside radius r comes from the outline's area (sharp: 0).
 *       pos = the section's own axes in the profile plane (a mirrored one is left-handed: the importer then walks the member
 *       from its other end). An angle's r is not read (the importer never compares fillets).
 *
 *   A SEGMENT is one welded-I length: { B, X, U, V, L, top0, bot0, top1, bot1 (outer flange faces along V from the line
 *       through B, at both ends), tw, top: { b, t }, bot: { b, t }, clips: [{ p, n }] (the steel kept is on n's side of p) }
 *   segmentFromPlates(prisms) → segment | null
 *       Three flat plates that together are a welded I (web + two flanges, all extruded across the web).
 *       prism = { pts: [world…] (the base polygon), dir (unit), depth, clips }
 *   joinSegments(segs) → [{ start, end, U, V, bu, closed, unread }] | { why }
 *       Segments end to end on one line become one built-up member. A run whose depths lie on one straight taper within
 *       TAPER_TOL is one segment; otherwise a shop joint (no end plates: one shipping piece). A step of up to STEP_MAX
 *       mm where two segments meet is closed to the deeper side and counted in `closed`; the depths at the two ends of the
 *       member are the file's. Planes that cut an end become bu.trim / bu.trimEnd; `unread` counts cuts that could not be kept.
 *       `short` = mm the file's steel stops short of the plane that cuts its end (it is taken to the plane; the importer says so).
 *       bu.fileSizes = true: sizes read from a file, so the shop minimums (web 6, flange 8) are not applied (builtup.js).
 *   clippedPlate(prism) → { loop: [world…], normal, thickness } | null
 *       A convex prism cut by planes, when what is left is a flat plate: its outline at mid-thickness.
 */
import { add, sub, mul, dot, cross, norm, len } from '../geom.js';
import { tessellate, loopArea } from '../plate.js';
import { MIN_WEB_T, MIN_FLANGE_T } from './builtup.js';

export const TAPER_TOL = 3;   // mm: how far a depth between two segments may be from one straight taper
export const STEP_MAX = 5;    // mm: the largest step in depth closed where two segments meet
const SHORT = 100;            // mm: how far a member's end may stop short of the plane that cuts it
const GAP = 2;                // mm along the line between two segments
const LINE = 0.5;             // mm: the same line, the same face
const CORNER = 0.3;           // mm: an outline's corner against the section's

// ---- cold-formed sections and angles from an outline -----------------------------------------------------------------

/** The outline with its rounded corners made sharp, turned to its longest edge: { pts, dir } or null when it is not all right angles. */
function squareCorners(loop) {
  const pts = tessellate(loop).filter((p, i, a) => { const q = a[(i + 1) % a.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-3; });
  if (pts.length < 6) return null;
  const n = pts.length, edge = (i) => [pts[(i + 1) % n][0] - pts[i][0], pts[(i + 1) % n][1] - pts[i][1]];
  let dir = null, most = 0;
  for (let i = 0; i < n; i++) { const e = edge(i), l = Math.hypot(...e); if (l > most) { most = l; dir = [e[0] / l, e[1] / l]; } }
  const loc = pts.map((p) => [p[0] * dir[0] + p[1] * dir[1], -p[0] * dir[1] + p[1] * dir[0]]);
  const lines = [];   // { h: horizontal?, at }
  for (let i = 0; i < n; i++) {
    const a = loc[i], b = loc[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
    const h = Math.abs(dy) < 0.004 * l, v = Math.abs(dx) < 0.004 * l;
    if (h || v) lines.push({ h, at: h ? (a[1] + b[1]) / 2 : (a[0] + b[0]) / 2 });
  }
  const runs = [];
  for (const q of lines) {
    const p = runs[runs.length - 1];
    if (p && p.h === q.h) { if (Math.abs(p.at - q.at) > 0.05) return null; } else runs.push(q);
  }
  if (runs.length > 1 && runs[0].h === runs[runs.length - 1].h) { if (Math.abs(runs[0].at - runs[runs.length - 1].at) > 0.05) return null; runs.pop(); }
  if (runs.length < 6 || runs.length % 2) return null;
  return { dir, pts: runs.map((p, i) => { const q = runs[(i + 1) % runs.length]; return p.h ? [q.at, p.at] : [p.at, q.at]; }) };
}

/** Sharp corners of each section, centred on its box, as profiles.js / coldformed.js draw them. */
const CORNERS = {
  L: ({ b, h, t }) => [[-b / 2, -h / 2], [b / 2, -h / 2], [b / 2, -h / 2 + t], [-b / 2 + t, -h / 2 + t], [-b / 2 + t, h / 2], [-b / 2, h / 2]],
  CFC: ({ H, B, D, t }) => { const w = B / 2, h = H / 2; return [[-w, -h], [w, -h], [w, -h + D], [w - t, -h + D], [w - t, -h + t], [-w + t, -h + t], [-w + t, h - t], [w - t, h - t], [w - t, h - D], [w, h - D], [w, h], [-w, h]]; },
  CFZ: ({ H, B, D, t }) => { const w = B - t / 2, h = H / 2, s = t / 2; return [[-s, h], [w, h], [w, h - D], [w - t, h - D], [w - t, h - t], [s, h - t], [s, -h], [-w, -h], [-w, -h + D], [-w + t, -h + D], [-w + t, -h + t], [-s, -h + t]]; },
};
const TURNS = [[1, 0, 0, 1], [0, 1, -1, 0], [-1, 0, 0, -1], [0, -1, 1, 0], [-1, 0, 0, 1], [0, 1, 1, 0], [1, 0, 0, -1], [0, -1, -1, 0]];   // [ux, uy, vx, vy]; the last four mirror

export function outlineSection(loop) {
  const sq = squareCorners(loop);
  if (!sq || (sq.pts.length !== 6 && sq.pts.length !== 12)) return null;
  const P = sq.pts, n = P.length, xs = P.map((p) => p[0]), ys = P.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), c = [(x0 + x1) / 2, (y0 + y1) / 2];
  const edges = P.map((p, i) => Math.hypot(P[(i + 1) % n][0] - p[0], P[(i + 1) % n][1] - p[1]));
  const t = r2(Math.min(...edges)), lips = [...new Set(edges.map(r2))];
  const fits = (want, m) => want.every(([u, v]) => P.some((p) => Math.abs(p[0] - c[0] - u * m[0] - v * m[2]) < CORNER && Math.abs(p[1] - c[1] - u * m[1] - v * m[3]) < CORNER));
  for (const m of TURNS) {
    const w = r2(m[0] ? x1 - x0 : y1 - y0), h = r2(m[0] ? y1 - y0 : x1 - x0);
    const tries = n === 6 ? [['L', { b: w, h, t }]] : lips.flatMap((D) => [['CFC', { H: h, B: w, D, t }], ['CFZ', { H: h, B: r2((w + t) / 2), D, t }]]);
    for (const [kind, d] of tries) {
      if (!fits(CORNERS[kind](d), m)) continue;
      const back = (x, y) => [x * sq.dir[0] - y * sq.dir[1], x * sq.dir[1] + y * sq.dir[0], 0];
      const pos = { X: back(m[0], m[1]), Y: back(m[2], m[3]), Z: [0, 0, 1], O: back(c[0], c[1]) };
      if (kind === 'L') return { kind, dims: Math.abs(w - h) < 0.01 ? { b: w, t } : { b: w, h, t }, pos };
      // the corners' inside radius: each of the four bends takes (1 − π/4)·((r + t)² − r²) off the sharp outline
      const off = Math.abs(polyArea(P)) - Math.abs(loopArea(loop));
      const r = Math.max(0, r2((off / (4 * (1 - Math.PI / 4)) - t * t) / (2 * t)));
      return r <= 4 * t ? { kind, dims: { ...d, r }, pos } : null;
    }
  }
  return null;
}
const r2 = (v) => Math.round(v * 100) / 100;
const polyArea = (p) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + (a[0] * b[1] - b[0] * a[1]) / 2; }, 0);

// ---- a welded I from three plates ------------------------------------------------------------------------------------

/** The four corners of a flat quadrilateral (repeated and mid-edge points dropped), or null. */
function quad(pts) {
  let p = pts.filter((a, i) => len(sub(a, pts[(i + 1) % pts.length])) > 1e-3);
  p = p.filter((b, i) => { const a = p[(i + p.length - 1) % p.length], c = p[(i + 1) % p.length]; return len(cross(norm(sub(b, a)), norm(sub(c, b)))) > 1e-5; });
  return p.length === 4 ? p : null;
}

export function segmentFromPlates(prisms) {
  if (prisms.length !== 3) return null;
  const Q = prisms.map((p) => ({ p, q: quad(p.pts), W: p.dir }));
  if (Q.some((a) => !a.q)) return null;
  const web = Q.reduce((a, b) => (b.p.depth < a.p.depth ? b : a)), fl = Q.filter((a) => a !== web), W = web.W;
  if (fl.some((f) => Math.abs(dot(f.W, W)) < 0.99999)) return null;
  const mid = (a) => dot(a.q[0], W) + dot(a.W, W) * a.p.depth / 2;
  if (fl.some((f) => Math.abs(mid(f) - mid(web)) > LINE)) return null;
  // the ends are the flange quads' short sides; the member runs square to them
  const e = fl[0].q.map((a, i) => sub(fl[0].q[(i + 1) % 4], a)), i0 = len(e[0]) < len(e[1]) ? 0 : 1;
  const V = norm(e[i0]); let X = norm(cross(V, W));
  if (X[0] + X[1] + X[2] < 0) X = mul(X, -1);
  if (Math.abs(dot(norm(e[i0 + 2 > 3 ? i0 - 2 : i0 + 2]), V)) < 0.99999) return null;
  const B0 = web.q[0], B = add(B0, mul(W, mid(web) - dot(B0, W)));
  const ends = (a) => {
    const c = a.q.map((p) => [dot(sub(p, B), X), dot(sub(p, B), V)]).sort((m, n) => m[0] - n[0]);
    if (Math.abs(c[0][0] - c[1][0]) > LINE || Math.abs(c[2][0] - c[3][0]) > LINE) return null;
    const lo = (m, n) => [Math.min(m[1], n[1]), Math.max(m[1], n[1])];
    return { x0: c[0][0], x1: c[3][0], a: lo(c[0], c[1]), b: lo(c[2], c[3]) };
  };
  const w = ends(web), f = fl.map(ends);
  if (!w || f.some((a) => !a || Math.abs(a.x0 - w.x0) > LINE || Math.abs(a.x1 - w.x1) > LINE)) return null;
  const [lo, hi] = f[0].a[0] < f[1].a[0] ? [0, 1] : [1, 0];
  const touch = [f[hi].a[0] - w.a[1], f[hi].b[0] - w.b[1], w.a[0] - f[lo].a[1], w.b[0] - f[lo].b[1]];
  if (touch.some((d) => Math.abs(d) > LINE)) return null;
  const plate = (k) => ({ b: r3(fl[k].p.depth), t: r3(f[k].a[1] - f[k].a[0]) });
  const top = plate(hi), bot = plate(lo);
  if (top.b <= web.p.depth || bot.b <= web.p.depth) return null;
  const same = (a, b) => a.length === b.length && a.every((c) => b.some((d) => dot(c.n, d.n) > 0.99999 && Math.abs(dot(sub(c.p, d.p), c.n)) < LINE));
  const cut = [web, ...fl].map((a) => a.p.clips || []);
  const all = same(cut[0], cut[1]) && same(cut[0], cut[2]);
  return { B: add(B, mul(X, w.x0)), X, U: cross(V, X), V, L: w.x1 - w.x0, top0: f[hi].a[1], bot0: f[lo].a[0], top1: f[hi].b[1], bot1: f[lo].b[0],
    tw: r3(web.p.depth), top, bot, clips: all ? cut[0] : [], unread: all ? 0 : 1 };
}
const r3 = (v) => Math.round(v * 1000) / 1000 + 0;

// ---- segments into built-up members ----------------------------------------------------------------------------------

const turned = (s) => ({ ...s, B: add(s.B, mul(s.X, s.L)), X: mul(s.X, -1), U: mul(s.U, -1), top0: s.top1, bot0: s.bot1, top1: s.top0, bot1: s.bot0 });
const upside = (s) => ({ ...s, U: mul(s.U, -1), V: mul(s.V, -1), top0: -s.bot0, bot0: -s.top0, top1: -s.bot1, bot1: -s.top1, top: s.bot, bot: s.top });
const plates = (a, b) => Math.abs(a.tw - b.tw) < 0.01 && ['top', 'bot'].every((k) => Math.abs(a[k].t - b[k].t) < 0.01);

/** Two lengths with one flange flush outside and the same web depth where they meet: the other flange steps by its thickness, nothing to close. */
function evenWebs(a, b) {
  const hw = (t, u, s) => t - u - s.top.t - s.bot.t;
  return Math.abs(hw(a.top1, a.bot1, a) - hw(b.top0, b.bot0, b)) <= LINE && (Math.abs(a.top1 - b.top0) <= LINE || Math.abs(a.bot1 - b.bot0) <= LINE);
}

export function joinSegments(list) {
  const R = list[0], rows = [];
  for (let s of list) {
    if (dot(s.X, R.X) < 0) s = turned(s);
    if (dot(s.V, R.V) < 0) s = upside(s);
    if (dot(s.X, R.X) < 0.99999 || dot(s.V, R.V) < 0.99999) return { why: 'its tapered lengths do not lie on one line' };   // i18n-ignore: Manafe3 words (English for now)
    const d = sub(s.B, R.B), dv = dot(d, R.V);
    if (Math.abs(dot(d, R.U)) > LINE) return { why: 'its tapered lengths do not lie on one line' };   // i18n-ignore
    rows.push({ ...s, x0: dot(d, R.X), x1: dot(d, R.X) + s.L, top0: s.top0 + dv, bot0: s.bot0 + dv, top1: s.top1 + dv, bot1: s.bot1 + dv });
  }
  rows.sort((a, b) => a.x0 - b.x0);
  const groups = [[rows[0]]];
  for (const s of rows.slice(1)) {
    const g = groups[groups.length - 1], a = g[g.length - 1];
    const on = Math.abs(s.x0 - a.x1) <= GAP && (evenWebs(a, s) || (Math.abs(s.top0 - a.top1) <= STEP_MAX && Math.abs(s.bot0 - a.bot1) <= STEP_MAX))
      && Math.abs(a.top.b - s.top.b) < 0.01 && Math.abs(a.bot.b - s.bot.b) < 0.01;
    if (on) g.push(s); else groups.push([s]);
  }
  const out = groups.map((g) => oneMember(g, R));
  return out.find((m) => m.why) || out;
}

function oneMember(g, R) {
  let closed = 0, unread = g.reduce((n, s) => n + (s.unread || 0), 0);
  // one straight taper as far as the depths allow
  const segs = [];
  for (let i = 0; i < g.length;) {
    let j = i;
    const line = (a, b, x) => { const f = (x - g[a].x0) / (g[b].x1 - g[a].x0); return [g[a].top0 + f * (g[b].top1 - g[a].top0), g[a].bot0 + f * (g[b].bot1 - g[a].bot0)]; };
    const straight = (b) => { for (let k = i; k < b; k++) { if (!plates(g[k], g[k + 1])) return false; const [tp, bt] = line(i, b, g[k].x1); if ([g[k].top1 - tp, g[k + 1].top0 - tp, g[k].bot1 - bt, g[k + 1].bot0 - bt].some((d) => Math.abs(d) > TAPER_TOL)) return false; } return true; };
    for (let b = i + 1; b < g.length; b++) if (straight(b)) j = b;
    segs.push({ ...g[i], x1: g[j].x1, top1: g[j].top1, bot1: g[j].bot1 });
    i = j + 1;
  }
  for (let k = 0; k + 1 < g.length; k++) if (!evenWebs(g[k], g[k + 1]) && (Math.abs(g[k].top1 - g[k + 1].top0) > LINE || Math.abs(g[k].bot1 - g[k + 1].bot0) > LINE)) closed++;
  for (let k = 0; k + 1 < segs.length; k++) {
    const a = segs[k], b = segs[k + 1];
    if (evenWebs(a, b)) continue;
    a.top1 = b.top0 = Math.max(a.top1, b.top0); a.bot1 = b.bot0 = Math.min(a.bot1, b.bot0);
  }
  // which face lies on one straight line: that is the member's line
  const at = (f) => { const v = segs.flatMap((s) => [f(s.top0, s.bot0), f(s.top1, s.bot1)]); return Math.max(...v) - Math.min(...v) <= LINE ? v[0] : null; };
  const lines = [['top', at((a) => a)], ['bottom', at((a, b) => b)], ['centre', at((a, b) => (a + b) / 2)]];
  const hit = lines.find((l) => l[1] !== null);
  if (!hit) return { why: 'neither flange of the tapered member is straight and it is not symmetric' };   // i18n-ignore
  const [straight, v0] = hit;
  if (straight === 'centre' && segs.some((s) => Math.abs(s.top.t - s.bot.t) > 0.01)) return { why: 'a symmetric taper with two different flanges' };   // i18n-ignore
  const world = (x) => add(add(R.B, mul(R.X, x)), mul(R.V, v0));
  let x0 = segs[0].x0, x1 = segs[segs.length - 1].x1;
  // the planes that cut the two ends, as x = c + k·v from the member's line
  const ends = [null, null];
  let short = 0;
  g.forEach((s, i) => {
    for (const c of s.clips || []) {
      const nx = dot(c.n, R.X), side = nx > 0 ? 0 : 1, sign = side ? -1 : 1;
      if (Math.abs(nx) < 0.3 || Math.abs(dot(c.n, R.U)) > 0.01) { unread++; continue; }   // not across the member
      const f = { c: dot(sub(c.p, world(0)), c.n) / nx, k: -dot(c.n, R.V) / nx };
      const deep = Math.max(...(side ? [s.top1, s.bot1] : [s.top0, s.bot0]).map((v) => (f.c + f.k * (v - v0) - (side ? s.x1 : s.x0)) * sign));
      if (deep <= 0.01) {   // it does not touch the steel, or
        // it only touches a corner of the member's own end: the file cuts the end on this plane but stops the steel short of it. The end is taken to the plane, and said
        const face = (side ? [s.top1, s.bot1] : [s.top0, s.bot0]).map((v) => (f.c + f.k * (v - v0) - (side ? s.x1 : s.x0)) * sign), gap = -Math.min(...face);
        if (deep > -1 && gap > 1 && gap <= SHORT && i === (side ? g.length - 1 : 0) && !ends[side]) { ends[side] = f; short = Math.max(short, gap); }
        continue;
      }
      if (i !== (side ? g.length - 1 : 0)) { unread++; continue; }
      if (ends[side] && Math.abs(f.c - ends[side].c) < 0.01 && Math.abs(f.k - ends[side].k) < 1e-4) continue;   // the same plane twice
      if (ends[side]) { unread++; if ((f.c - ends[side].c) * sign <= 0) continue; }
      ends[side] = f;
    }
  });
  const [f0, f1] = ends;
  const lerp = (s, x) => { const f = (x - s.x0) / (s.x1 - s.x0); return [s.top0 + f * (s.top1 - s.top0), s.bot0 + f * (s.bot1 - s.bot0)]; };
  const A = segs[0], Z = segs[segs.length - 1];
  const okAt = (s, x) => x > s.x0 - 500 && x < s.x1 + 500;
  if (f0) { if (okAt(A, f0.c) && f0.c < A.x1 - 1) { const [a, b] = lerp(A, f0.c); A.top0 = a; A.bot0 = b; x0 = A.x0 = f0.c; } else return { why: 'its end cut leaves nothing of an end length' }; }   // i18n-ignore
  if (f1) { if (okAt(Z, f1.c) && f1.c > Z.x0 + 1) { const [a, b] = lerp(Z, f1.c); Z.top1 = a; Z.bot1 = b; x1 = Z.x1 = f1.c; } else return { why: 'its end cut leaves nothing of an end length' }; }   // i18n-ignore
  const hw = (t, b, s) => r3(t - b - s.top.t - s.bot.t);
  const rows = segs.map((s, i) => {
    const shop = i > 0;   // what the file writes end to end, with nothing between, is one shipping piece
    return { length: r3(s.x1 - s.x0), hwStart: hw(s.top0, s.bot0, s), hwEnd: hw(s.top1, s.bot1, s), tw: s.tw, top: { ...s.top }, bot: { ...s.bot }, straight, ...(shop ? { joint: 'shop' } : {}) };
  });
  // a splice joins equal webs: with other flange thicknesses the segment before takes the web depth of the one after
  for (let i = 1; i < rows.length; i++) if (Math.abs(rows[i - 1].hwEnd - rows[i].hwStart) > 1e-6) { closed++; rows[i - 1].hwEnd = rows[i].hwStart; }
  const small = rows.some((s) => s.tw < MIN_WEB_T || s.top.t < MIN_FLANGE_T || s.bot.t < MIN_FLANGE_T);
  const bu = { segments: rows, fileSizes: true };
  if (f0 && Math.abs(f0.k) > 1e-4) bu.trim = { a: 0, k: f0.k };
  if (f1 && Math.abs(f1.k) > 1e-4) bu.trimEnd = { by: 0, k: f1.k };
  return { start: world(x0), end: world(x1), U: R.U, V: R.V, bu, closed, unread, small, ...(short ? { short: r3(short) } : {}) };
}

// ---- a plate left by planes ------------------------------------------------------------------------------------------

/** One convex polygon cut by a plane: what is on n's side of p. */
function cutPolygon(poly, p, n) {
  const out = [], d = poly.map((q) => dot(sub(q, p), n));
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length;
    if (d[i] >= 0) out.push(poly[i]);
    if ((d[i] > 0 && d[j] < 0) || (d[i] < 0 && d[j] > 0)) out.push(add(poly[i], mul(sub(poly[j], poly[i]), d[i] / (d[i] - d[j]))));
  }
  return out;
}
/** Points in a plane, in order around their middle (a convex face), or null when there is no face. */
function ring(pts, n) {
  const u = [];
  for (const p of pts) if (!u.some((q) => len(sub(p, q)) < 1e-4)) u.push(p);
  if (u.length < 3) return null;
  const c = mul(u.reduce(add), 1 / u.length), e1 = norm(sub(u[0], c)), e2 = cross(n, e1);
  const ang = (p) => Math.atan2(dot(sub(p, c), e2), dot(sub(p, c), e1));
  return u.sort((a, b) => ang(a) - ang(b));
}
const areaOf = (poly, n) => Math.abs(dot(poly.reduce((s, p, i) => add(s, cross(sub(p, poly[0]), sub(poly[(i + 1) % poly.length], poly[0]))), [0, 0, 0]), n)) / 2;

export function clippedPlate({ pts, dir, depth, clips }) {
  const base = pts.filter((a, i) => len(sub(a, pts[(i + 1) % pts.length])) > 1e-3);
  if (base.length < 3) return null;
  const turn = base.map((b, i) => dot(cross(sub(b, base[(i + base.length - 1) % base.length]), sub(base[(i + 1) % base.length], b)), dir));
  if (turn.some((v) => v > 1e-6) && turn.some((v) => v < -1e-6)) return null;   // not convex: not read here
  const c0 = add(mul(base.reduce(add), 1 / base.length), mul(dir, depth / 2)), up = base.map((p) => add(p, mul(dir, depth)));
  let faces = [{ n: mul(dir, -1), q: base }, { n: dir, q: up }, ...base.map((p, i) => {
    const j = (i + 1) % base.length; let n = norm(cross(sub(base[j], p), dir));
    if (dot(sub(p, c0), n) < 0) n = mul(n, -1);
    return { n, q: [p, base[j], up[j], up[i]] };
  })];
  for (const { p, n } of clips) {
    const edge = [];
    faces = faces.map((f) => ({ n: f.n, q: cutPolygon(f.q, p, n) })).filter((f) => f.q.length > 2);
    for (const f of faces) for (const q of f.q) if (Math.abs(dot(sub(q, p), n)) < 1e-5) edge.push(q);
    const cap = ring(edge, n);
    if (cap) faces.push({ n: mul(n, -1), q: cap });
  }
  if (faces.length < 4) return null;
  const o = faces[0].q[0];
  const volume = faces.reduce((s, f) => s + areaOf(f.q, f.n) * dot(sub(f.q[0], o), f.n) / 3, 0);
  // the two parallel faces closest together are the plate's faces
  let best = null;
  for (const f of faces) {
    if (!faces.some((g) => dot(f.n, g.n) < -0.99999)) continue;
    const d = faces.flatMap((g) => g.q).map((q) => dot(sub(q, f.q[0]), f.n)), t = -Math.min(...d);
    if (Math.max(...d) < 1e-3 && t > 0.01 && (!best || t < best.t)) best = { t, n: f.n, p: add(f.q[0], mul(f.n, -t / 2)) };
  }
  if (!best) return null;
  const cut = [];
  for (const f of faces) for (let i = 0; i < f.q.length; i++) {
    const a = f.q[i], b = f.q[(i + 1) % f.q.length], da = dot(sub(a, best.p), best.n), db = dot(sub(b, best.p), best.n);
    if ((da > 0) !== (db > 0)) cut.push(add(a, mul(sub(b, a), da / (da - db))));
  }
  const loop = ring(cut, best.n);
  if (!loop || Math.abs(areaOf(loop, best.n) * best.t - volume) > 0.01 * volume) return null;
  return { loop, normal: best.n, thickness: best.t };
}
