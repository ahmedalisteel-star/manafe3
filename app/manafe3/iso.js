/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * iso.js — the 3D view on a drawing: the parts seen from a corner above, as lines, the hidden ones left out. DOM-free.
 * Record: docs/reports/ifc-import-drawings.md; tests: tests/bin/test-manafe3-ifc-solids.mjs (part 9).
 *
 *   isoView(parts, { dir, up }) → { solids, bbox }     every part as flat-faced prisms, projected (view mm; third = nearness to the viewer)
 *   isoLines(view, s, { px }) → [[x, y], [x, y]][] (.i = the part's place in the list)    the visible pieces of the edges at scale 1:s (view mm). Faces go in a depth
 *       picture of px paper mm a point, and each edge is walked over it: a point is hidden when every pixel round it is nearer.
 *   Edges of one part closer than MIN_GAP on paper are drawn once (a purlin's lip at 1:200 is not a second line).
 */
import { cross, norm, dot, sub, toWorld, endX } from '../geom.js';
import { worldLoops } from '../plate.js';

const MIN_GAP = 0.35, MIN_LEN = 0.4;   // paper mm

/** A part as prisms: [{ a: [world points of one end or face], b: [the other's, in the same order] }]. */
export function solidsOf(part) {
  const p = part.profile, f = part.frame, W = (x, u, v) => toWorld(f, x, u, v, part.voff), L = part.length;
  if (p.kind === 'SPL') return [-1, 1].map((s) => p.outline.map(([x, v]) => toWorld(f, x, s * p.t / 2, v))).reduce((a, b) => [{ a, b }]);   // its outline has its own heights: no voff
  if (part.outline) return [{ a: worldLoops(part, -p.t / 2)[0], b: worldLoops(part, p.t / 2)[0] }];
  const at = (end, u, v) => (part.endCuts?.[end] ? endX(part, end, u, v) : end === 'start' ? 0 : L);
  const sweep = (loop) => ({ a: loop.map(([u, v]) => W(at('start', u, v), u, v)), b: loop.map(([u, v]) => W(at('end', u, v), u, v)) });
  const box = (u0, v0, u1, v1) => sweep([[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
  const w = p.width / 2, d = p.depth / 2;
  if (p.kind === 'I') return [box(-w, -d, w, -d + p.tf), box(-w, d - p.tf, w, d), box(-p.tw / 2, -d + p.tf, p.tw / 2, d - p.tf)];
  if (p.kind === 'PL' || p.kind === 'RHS') return [box(-w, -d, w, d)];
  return [sweep(p.loops[0])];
}

export function isoView(parts, { dir = [-1, -1.15, 0.85], up = [0, 0, 1] } = {}) {
  const N = norm(dir), R = norm(cross(up, N)), U = cross(N, R), T = (w) => [dot(w, R), dot(w, U), dot(w, N)];
  const solids = parts.map((p) => solidsOf(p).map((s) => ({ a: s.a.map(T), b: s.b.map(T) })));
  const bbox = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const s of solids.flat()) for (const q of [...s.a, ...s.b]) { bbox.x0 = Math.min(bbox.x0, q[0]); bbox.x1 = Math.max(bbox.x1, q[0]); bbox.y0 = Math.min(bbox.y0, q[1]); bbox.y1 = Math.max(bbox.y1, q[1]); }
  return { solids, bbox };
}

/** One flat polygon into the depth picture (even-odd, so a C or Z end is right). */
function fill(buf, w, h, pts) {
  // the plane by Newell's method: z = A x + B y + C
  let nx = 0, ny = 0, nz = 0, cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; nx += (p[1] - q[1]) * (p[2] + q[2]); ny += (p[2] - q[2]) * (p[0] + q[0]); nz += (p[0] - q[0]) * (p[1] + q[1]); cx += p[0]; cy += p[1]; cz += p[2]; }
  if (Math.abs(nz) < 1e-9 * (Math.abs(nx) + Math.abs(ny)) || nz === 0) return;   // seen edge-on
  const n = pts.length, A = -nx / nz, B = -ny / nz, C = cz / n - A * cx / n - B * cy / n;
  const y0 = Math.max(0, Math.ceil(Math.min(...pts.map((p) => p[1])) - 0.5)), y1 = Math.min(h - 1, Math.floor(Math.max(...pts.map((p) => p[1])) - 0.5));
  for (let j = y0; j <= y1; j++) {
    const y = j + 0.5, xs = [];
    for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; if ((p[1] <= y) !== (q[1] <= y)) xs.push(p[0] + (y - p[1]) / (q[1] - p[1]) * (q[0] - p[0])); }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let i = Math.max(0, Math.ceil(xs[k] - 0.5)), e = Math.min(w - 1, Math.floor(xs[k + 1] - 0.5)); i <= e; i++) { const z = A * (i + 0.5) + B * y + C, at = j * w + i; if (z > buf[at]) buf[at] = z; }
  }
}

export function isoLines(view, s, { px = 0.12 } = {}) {
  const { solids, bbox } = view, u = px * s, w = Math.min(6000, Math.ceil((bbox.x1 - bbox.x0) / u) + 4), h = Math.min(6000, Math.ceil((bbox.y1 - bbox.y0) / u) + 4);
  const buf = new Float32Array(w * h).fill(-Infinity), P = (q) => [(q[0] - bbox.x0) / u + 2, (q[1] - bbox.y0) / u + 2, q[2]];
  const flat = solids.map((list) => list.map((q) => ({ a: q.a.map(P), b: q.b.map(P) })));
  for (const q of flat.flat()) { fill(buf, w, h, q.a); fill(buf, w, h, q.b); q.a.forEach((_, i) => { const j = (i + 1) % q.a.length; fill(buf, w, h, [q.a[i], q.a[j], q.b[j], q.b[i]]); }); }
  const seen = (x, y, z) => {   // hidden when all nine pixels round the point are nearer
    const i = Math.floor(x), j = Math.floor(y);
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const ii = i + a, jj = j + b; if (ii < 0 || jj < 0 || ii >= w || jj >= h || buf[jj * w + ii] <= z + 1) return true; }
    return false;
  };
  const out = [], gap = MIN_GAP / px;
  for (const list of flat) {
    const kept = [];
    const edge = (a, b) => {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L * px < MIN_LEN) return;
      const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < gap;
      if (kept.some(([c, d]) => (near(a, c) && near(b, d)) || (near(a, d) && near(b, c)))) return;
      const n = Math.max(1, Math.ceil(L)), at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      let from = null, shown = 0;
      const close = (t) => { if (from !== null && (t - from) * L * px >= MIN_LEN) { const l = [at(from), at(t)].map((q) => [(q[0] - 2) * u + bbox.x0, (q[1] - 2) * u + bbox.y0]); l.i = flat.indexOf(list); out.push(l); shown += t - from; } from = null; };
      for (let k = 0; k <= n; k++) { const q = at(k / n); if (seen(q[0], q[1], q[2])) { if (from === null) from = k / n; } else close((k - 1) / n); }
      close(1);
      if (shown > 0.5) kept.push([a, b]);
    };
    // long edges first, and of two as long the nearer: of lines that fall together the first one seen stays
    const all = [];
    const add = (a, b) => all.push({ a, b, L: Math.round(Math.hypot(b[0] - a[0], b[1] - a[1])), z: a[2] + b[2] });
    for (const q of list) q.a.forEach((_, i) => { const j = (i + 1) % q.a.length; add(q.a[i], q.b[i]); add(q.a[i], q.a[j]); add(q.b[i], q.b[j]); });
    for (const e of all.sort((e, f) => f.L - e.L || f.z - e.z)) edge(e.a, e.b);
  }
  return out;
}
