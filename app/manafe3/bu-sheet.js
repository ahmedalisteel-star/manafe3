/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * bu-sheet.js — the assembly sheet of a built-up column or rafter (F3, 2026-12-23). No DOM; upstream's assemblySheet (drawings.js) draws it.
 *   webSpan      the web's lowest and highest point at an end, square to the member, just inside a sloped or stepped end cut
 *   buStations   where the parts sit along the member: one station a cleat or clip (its near face), both ends of a longer plate
 */
import { shapedPlateProfile } from './builtup-parts.js';
const END = 150, THIN = 30;

/**
 * A shipping piece whose web is in several plates (a shop joint with another web or flange thickness): the main part with the outline of all
 * of them, for the views. subs: the assembly's other parts. → { main, webs: [web part…], joints: [[x, v low, v high]…] }; one web: as it is.
 */
export function wholeWeb(main, subs) {
  const more = subs.filter((p) => p.builtUp && p.member === main.member && p.segment === main.segment && /\.web$/.test(p.id));
  if (!more.length) return { main, webs: [], joints: [] };
  const x0 = (p) => p.frame.x.reduce((s, q, k) => s + q * (p.frame.o[k] - main.frame.o[k]), 0);
  const rows = [main, ...more].map((p) => p.profile.outline.map(([x, v]) => [x + x0(p), v])), last = rows.length - 1;
  const pts = [...rows.flatMap((o, i) => (i < last ? o.slice(0, 2) : o.slice(0, -1))), ...rows.slice().reverse().flatMap((o, i) => (i ? [o[2], o[3]] : [o[o.length - 1]]))];
  const L = Math.max(...pts.map((q) => q[0])), end = more[last - 1].end;
  const profile = shapedPlateProfile(main.profile.t, pts, main.profile.name);
  return { main: { ...main, profile, voff: (profile.vmin + profile.vmax) / 2, length: L, frame: { ...main.frame, len: L }, end }, webs: more,
    joints: rows.slice(1).map((o) => [o[0][0], o[0][1], o[o.length - 1][1]]) };
}
/** A flange or web plate of the member itself (it runs along the piece, it is not a fitting). */
export const alongPiece = (b, L) => !!b.part.builtUp || span(b, 0)[1] - span(b, 0)[0] > L / 2;

/** pts: the web's outline [x, v]; L its length; end 'start' | 'end' → [lowest v, highest v]. */
export function webSpan(pts, L, end) {
  const near = pts.map((q) => q[0]).filter((x) => (end === 'start' ? x < END : x > L - END));
  const x = end === 'start' ? Math.max(...near) + 0.01 : Math.min(...near) - 0.01, vs = [];
  for (let i = 0; i < pts.length; i++) {
    const [a, b] = [pts[i], pts[(i + 1) % pts.length]];
    if ((a[0] - x) * (b[0] - x) < 0) vs.push(a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]));
  }
  return vs.length > 1 ? [Math.min(...vs), Math.max(...vs)] : [Math.min(...pts.map((q) => q[1])), Math.max(...pts.map((q) => q[1]))];
}

/** boxes: assemblyGeometry's; L: the web's length → x positions (the flanges are left out: the web's corners and the overall say those). */
export function buStations(boxes, L) {
  const out = [];
  for (const b of boxes) {
    const xs = b.pts.map((q) => q[0]), a = Math.min(...xs), z = Math.max(...xs);
    if (z - a > L / 2 || b.part.builtUp) continue;
    out.push(a);
    if (z - a > THIN) out.push(z);
  }
  return out;
}

const SMALL = new Set(['cleat', 'flange-brace clip', 'long cleat']);   // these repeat along the member: they do not make an end a joint
const span = (b, k) => [Math.min(...b.pts.map((q) => q[k])), Math.max(...b.pts.map((q) => q[k]))];

/**
 * The two ends that hold a joint, for the enlarged details: [{ end, x0, x1, v0, v1 }] in the member's x and v. A window runs from the end
 * to 120 mm past the last joint part within 1 200 mm of it. Two windows that would meet: none (the front view shows it all).
 */
export function endWindows(boxes, L, ext) {
  const out = [];
  for (const end of ['start', 'end']) {
    const dist = (x) => (end === 'start' ? x : L - x);
    let far = 0;
    for (const b of boxes) {
      const [a, z] = span(b, 0);
      if (z - a > L / 2 || b.part.builtUp || SMALL.has(b.part.m3what)) continue;
      const d = Math.max(dist(a), dist(z));
      if (d < 1200) far = Math.max(far, d, 1);   // an end plate outside the web counts too
    }
    if (!far) continue;
    const w = Math.max(far + 120, 400);
    const win = end === 'start' ? { end, x0: ext[0][0], x1: w } : { end, x0: L - w, x1: ext[0][1] }, vs = [];
    for (const b of boxes) {   // as high as what it shows: whole plates inside it, a flange where it crosses it
      const [a, z] = span(b, 0);
      if (inWindow(b, win)) vs.push(...span(b, 2));
      else if (z - a > L / 2 || b.part.builtUp) for (let i = 0; i < b.pts.length; i++) for (let j = 0; j < i; j++) { const c = clipSeg([b.pts[i][0], b.pts[i][2]], [b.pts[j][0], b.pts[j][2]], { ...win, v0: -1e6, v1: 1e6 }); if (c) vs.push(c[0][1], c[1][1]); }
    }
    out.push({ ...win, v0: Math.min(...vs), v1: Math.max(...vs) });
  }
  return out.length === 2 && out[0].x1 > out[1].x0 ? [] : out;
}
export const inWindow = (b, w) => { const [a, z] = span(b, 0); return a >= w.x0 - 0.5 && z <= w.x1 + 0.5; };

/** The part of the segment a-b inside the window, or null. */
export function clipSeg(a, b, w) {
  let t0 = 0, t1 = 1;
  for (const [k, lo, hi] of [[0, w.x0, w.x1], [1, w.v0 - 1, w.v1 + 1]]) {
    const d = b[k] - a[k];
    if (Math.abs(d) < 1e-9) { if (a[k] < lo || a[k] > hi) return null; continue; }
    const [p, q] = [(lo - a[k]) / d, (hi - a[k]) / d].sort((x, y) => x - y);
    t0 = Math.max(t0, p); t1 = Math.min(t1, q);
  }
  return t0 < t1 ? [0, 1].map((n) => { const t = n ? t1 : t0; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }) : null;
}

/**
 * Where a joint weld's arrow points, from what the engine says of its place ("to the web", "both flanges" …): [x, v] on the plate's edge line,
 * or null (upstream's own rule then). web: the web's lowest and highest v at that end. An end plate's welds are on its face to the member.
 */
export function weldPlace(w, box, web, end) {
  const s = String(w.where || ''), byV = [...box.pts].sort((a, b) => a[2] - b[2]);
  const mean = (l, k) => l.reduce((t, q) => t + q[k], 0) / l.length, lo = byV.slice(0, 4), hi = byV.slice(-4);
  const v0 = mean(lo, 2), v1 = mean(hi, 2);
  if (v1 - v0 < 60) return null;
  const dx = /^(web|both flanges),/.test(s) || /^web between/.test(s) ? (end === 'start' ? 0.5 : -0.5) * (box.part.profile.t || 0) : 0;
  const at = (v) => [dx + mean(lo, 0) + (mean(hi, 0) - mean(lo, 0)) * (v - v0) / (v1 - v0), v];
  const mid = (web[0] + web[1]) / 2, h = web[1] - web[0];
  if (/^clip to the lower edge/.test(s)) return at(box.part.id === w.between[1] ? v1 : v0);   // the ridge clip under its end plate
  if (/^web between/.test(s)) return at(mid);
  if (/^web,/.test(s)) return at(web[1] - h * 0.15);
  if (/^both flanges/.test(s)) return at(Math.min(web[1], v1));
  if (/to the web|cap all round/.test(s)) return at((v0 + v1) / 2);
  if (/inner flange|both flanges|diagonal ends/.test(s)) return at(v0);
  if (/outer cap at the step|top stiffener/.test(s)) return at(v1);
  return null;
}
