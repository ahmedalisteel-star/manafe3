/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * fab-sheet.js — the shop floor's sheets of an imported column or rafter, made to be built from by a fitter with the cut plates in front of
 * them (user 2026-12-25). DOM-free; drawings.js gives the sheet builder S, the assembly's geometry G (assemblyGeometry) and the sheet's size.
 * Record: docs/reports/ifc-import-drawings.md; tests: tests/bin/test-manafe3-ifc-solids.mjs (part 10).
 *
 *   fitSheet(S, G, o)      the assembly pulled apart in 3D with each plate's mark, thickness and size; where each piece sits, from the end of the
 *                          web and from the flange's face; the order of assembly in pictures
 *   plateSheets(…)         every plate of it flat, at one scale both ways: sides, corner angles, the diagonals of a web, how many
 *   sizeOf(part)           "PL 10x250x9000": thickness x width x length, of the box the plate is cut from
 *   corners(pts)           [{ p, a, prev, next }]: the corners of an outline and their inside angles (degrees); points on a straight line and steps
 *                          under STEP are no corners
 * Every number is measured on the model's steel. Holes, bolts and weld sizes that the file does not have are said to be missing, never assumed.
 */
import { add, mul, dot, sub, norm, cross } from '../geom.js';
import { isoView, isoLines } from './iso.js';
import { slotLine } from './bolt-sheet.js';
import { alongPiece, buStations } from './bu-sheet.js';

const STEP = 6, THIN = { w: 0.18 }, DASH = { w: 0.13, dash: [2, 1.2] }, OUT = { w: 0.35 }, THICK = { w: 0.6 };
const SCALES = [1, 2, 5, 10, 15, 20, 25, 30, 40, 50, 75, 100];
const n0 = (v) => String(Math.round(v)), deg = (a) => (Math.round(a * 10) / 10).toFixed(1).replace(/\.0$/, '') + '\u00b0';
const span = (l) => [Math.min(...l), Math.max(...l)];
export const MISSING = 'NOT IN THE IFC FILE: holes, bolts and weld sizes. Do not drill or weld from this sheet before the connections are designed.';   // i18n-ignore: Manafe3 words

export function corners(pts) {
  const near = pts.filter((q, i) => { const p = pts[(i + pts.length - 1) % pts.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]) >= STEP; }), out = [];
  const area = near.reduce((s, q, i) => { const r = near[(i + 1) % near.length]; return s + q[0] * r[1] - r[0] * q[1]; }, 0);
  near.forEach((p, i) => {
    const prev = near[(i + near.length - 1) % near.length], next = near[(i + 1) % near.length];
    let a = (Math.atan2(prev[1] - p[1], prev[0] - p[0]) - Math.atan2(next[1] - p[1], next[0] - p[0])) * 180 / Math.PI;
    if (area < 0) a = -a;
    a = ((a % 360) + 360) % 360;
    if (Math.abs(a - 180) > 0.25) out.push({ p, a, prev, next });
  });
  return out;
}

/** A plate's outline flat, from its lower left corner: [[x, y], …]. */
function flat(part) {
  const p = part.profile, o = p.kind === 'SPL' ? p.outline : part.outline?.pts || [[0, -p.width / 2], [part.length, -p.width / 2], [part.length, p.width / 2], [0, p.width / 2]];
  const x0 = Math.min(...o.map((q) => q[0])), y0 = Math.min(...o.map((q) => q[1]));
  return { pts: o.map((q) => [q[0] - x0, q[1] - y0]), x0, y0, t: p.t };
}
/** The plates a part is cut from: itself, or the web and flanges of a bracket drawn as an I (its fillets are none). */
function platesOf(part) {
  const p = part.profile;
  if (p.kind === 'SPL' || p.kind === 'PL') return [{ ...flat(part), n: 1, name: '', holes: part.holes || [] }];
  if (p.kind !== 'I' || !/^W\d+x\d+(\.\d+)?-F/.test(part.profileName)) return [];   // a rolled section is not cut from plate
  const at = (f) => (part.holes || []).filter((h) => h.face === f), face = (end, u, v) => { const F = part.endCuts?.[end]; return F ? F.x0 + F.ku * u + F.kv * v : end === 'start' ? 0 : part.length; };
  // each plate to its longest line: the web's corners at the flanges, a flange's at its two edges (its end is taken square through its thickness)
  const cut = (c, y0, t, n, name, holes) => { const x0 = Math.min(...c.map((q) => q[0])); return { pts: c.map((q) => [q[0] - x0, q[1] - y0]), x0, y0, t, n, name, holes }; };
  const h2 = p.depth / 2 - p.tf, b2 = p.width / 2, far = (u, sg) => [Math.min(face('start', u, sg * h2), face('start', u, sg * p.depth / 2)), Math.max(face('end', u, sg * h2), face('end', u, sg * p.depth / 2))];
  const wing = (sg, n, name, holes) => { const l = far(-b2, sg), r = far(b2, sg); return cut([[l[0], -b2], [l[1], -b2], [r[1], b2], [r[0], b2]], -b2, p.tf, n, name, holes); };
  const [web, a, b] = [at('web'), at('top'), at('bottom')], same = !part.endCuts && a.length === b.length && a.every((h) => b.some((q) => Math.abs(q.x - h.x) < 0.5 && Math.abs(q.y - h.y) < 0.5 && q.d === h.d));
  const fl = same ? [wing(1, 2, ' flange', a)] : [wing(1, 1, ' top flange', a), wing(-1, 1, ' bottom flange', b)];
  return [cut([[face('start', 0, -h2), -h2], [face('end', 0, -h2), -h2], [face('end', 0, h2), h2], [face('start', 0, h2), h2]], -h2, p.tw, 1, ' web', web), ...fl];   // i18n-ignore: Manafe3 words
}
const boxOf = (q) => [Math.max(...q.pts.map((r) => r[0])), Math.max(...q.pts.map((r) => r[1]))];
const words = (t, [a, b]) => `PL ${+t.toFixed(1)}x${n0(Math.min(a, b))}x${n0(Math.max(a, b))}`;
export function sizeOf(part) {
  const l = platesOf(part);
  return l.length === 1 ? words(l[0].t, boxOf(l[0])) : `${part.profileName} L=${n0(part.length)}`;
}

/** The inside angles, drawn: an arc and its figure, M: model → paper (one scale both ways). all: also the square ones. */
export function drawAngles(S, list, M, { r = 6, h = 2.4, all = false } = {}) {
  for (const { p, a, prev, next } of list) {
    if (!all && Math.abs(a - 90) < 0.1) continue;
    const [c, u, w] = [p, next, prev].map(M), t0 = Math.atan2(u[1] - c[1], u[0] - c[0]);
    let d = Math.atan2(w[1] - c[1], w[0] - c[0]) - t0;
    while (d <= -Math.PI) d += 2 * Math.PI; while (d > Math.PI) d -= 2 * Math.PI;
    if (a > 180) d -= Math.sign(d) * 2 * Math.PI;
    const n = 12, at = (k, q) => [c[0] + q * Math.cos(t0 + d * k), c[1] + q * Math.sin(t0 + d * k)];
    S.P(Array.from({ length: n + 1 }, (_, i) => at(i / n, r)), THIN);
    const [mx, my] = at(0.5, 1), sx = Math.sign(mx - c[0]), sy = Math.sign(my - c[1]);   // beside the arc, close to its own side: two corners of a shallow end stay apart
    S.label(deg(a), c[0] + sx * (r + 1.5), c[1] + sy * (h * 0.8 + 1) - h / 2, h, { align: sx > 0 ? 'left' : 'right' });
  }
}

/** Does the line p-q go through the box? */
function cuts(p, q, b) {
  let t0 = 0, t1 = 1;
  for (const [k, lo, hi] of [[0, b.x0, b.x1], [1, b.y0, b.y1]]) {
    const d = q[k] - p[k];
    if (Math.abs(d) < 1e-9) { if (p[k] < lo || p[k] > hi) return false; continue; }
    const u = (lo - p[k]) / d, w = (hi - p[k]) / d;
    t0 = Math.max(t0, Math.min(u, w)); t1 = Math.min(t1, Math.max(u, w));
  }
  return t0 <= t1;
}
const moved = (part, d) => ({ ...part, frame: { ...part.frame, o: add(part.frame.o, d) } });
const kindOf = (b, G) => {   // web | flange | end | fitting
  if (!b) return 'web';
  if (alongPiece(b, G.main.length)) return 'flange';
  const [x0, x1] = span(b.pts.map((q) => q[0])), [v0, v1] = span(b.pts.map((q) => q[2]));
  return (x1 <= 1 || x0 >= G.main.length - 1 || (b.part.m3ends)) || (x1 - x0 < 150 && v1 - v0 > 250 && (x0 < 100 || x1 > G.main.length - 100)) ? 'end' : 'fitting';
};

/** What the shop must know of the file: its mark for these pieces, what it leaves out, what to check. */
function fileLines(S, { missing = MISSING, says = [], tags = [], H }, y = 24) {
  const marks = [...new Set(tags)];
  if (marks.length) S.T(`Mark in the IFC file: ${marks.slice(0, 14).map((q) => { const n = tags.filter((r) => r === q).length; return n > 1 ? `${q} (x ${n})` : q; }).join(', ')}${marks.length > 14 ? ' …' : ''}`, 22, H - 29.5, 2.8);   // i18n-ignore: Manafe3 words
  [missing, ...says].filter(Boolean).forEach((q, i) => S.T(q, 22, y + i * 4.6, i || !missing ? 2.6 : 3, { bold: true }));
}
export function fitSheet(S, G, { W, H, markOf, name, mark, count, weldOf = null, ...file }) {
  const f = G.main.frame, L = G.main.length, dirOf = (x, u, v) => add(add(mul(f.x, x), mul(f.u, u)), mul(f.v, v));
  const own = G.firstWeb, joints = G.webJoints.map((q) => q[0]);
  const rows = [{ part: own, kind: 'web', x: 0 }, ...G.webs.map((p, i) => ({ part: p, kind: 'web', x: joints[i] })), ...G.boxes.map((b) => ({ part: b.part, kind: kindOf(b, G), box: b, x: Math.min(...b.pts.map((q) => q[0])) }))];
  const flanges = rows.filter((r) => r.kind === 'flange'), vTop = Math.max(...flanges.map((r) => r.box.center[2])), face = Math.max(...flanges.flatMap((r) => r.box.pts.map((q) => q[2])));
  const side = rows.reduce((s, r) => s + (r.kind === 'fitting' ? r.box.center[1] : 0), 0) > 1 ? 1 : -1;
  const D = G.main.profile.depth;

  // ---- the pieces pulled apart ----
  for (const r of rows) {
    const c = r.box?.center, gap = 350 * joints.filter((x) => x <= r.x + 20).length;
    if (r.kind === 'web') r.d = [gap, 0, 0];
    else if (r.kind === 'flange') r.d = [gap, 0, (c[2] > 0 && c[2] > vTop - D * 0.2 ? 1 : -1) * 0.6 * D];
    else if (r.kind === 'end') r.d = [c[0] < L / 2 ? -500 : 500 + 350 * joints.length, 0, 0];
    else if (c[2] > face - 1) r.d = [gap, 0, 0.6 * D + 150 + 2.5 * (c[2] - face)];
    else if (Math.abs(c[1]) > 20) r.d = [gap, Math.sign(c[1]) * (350 + 3 * Math.abs(c[1])), 0];
    else r.d = [gap, 0, -0.6 * D - 450];
    r.moved = moved(r.part, dirOf(...r.d));
  }
  const dir = dirOf(-0.45, side, 0.5), up = f.v, N = norm(dir), R = norm(cross(up, N)), U = cross(N, R);
  const draw = (parts, room, thick = null) => {
    const v = isoView(parts, { dir, up }), b = v.bbox, s = Math.max((b.x1 - b.x0) / (room.x1 - room.x0), (b.y1 - b.y0) / (room.y1 - room.y0));
    const M = ([x, y]) => [(room.x0 + room.x1) / 2 + (x - (b.x0 + b.x1) / 2) / s, (room.y0 + room.y1) / 2 + (y - (b.y0 + b.y1) / 2) / s];
    for (const l of isoLines(v, s)) S.P([M(l[0]), M(l[1])], !thick ? { w: 0.25 } : thick(l.i) ? { w: 0.5 } : { w: 0.13 });
    return (w) => M([dot(w, R), dot(w, U)]);
  };
  const mid = (p) => add(p.frame.o, add(mul(p.frame.x, p.length / 2), mul(p.frame.v, p.profile.kind === 'SPL' ? (p.profile.vmin + p.profile.vmax) / 2 : p.voff || 0)));
  S.T(`${name} ${mark} - how it goes together`, 22, H - 18, 4.2, { bold: true });   // i18n-ignore: Manafe3 words
  S.T(`${count} to make. Each piece has the mark that is on the plate sheet; PL = thickness x width x length in mm.`, 22, H - 24, 2.8);   // i18n-ignore: Manafe3 words
  const n1 = S.items.length, T = draw(rows.map((r) => r.moved), { x0: 45, x1: W - 45, y0: 305, y1: H - 52 });
  for (const r of rows) if (r.d.some((q) => q)) S.P([T(mid(r.part)), T(mid(r.moved))], DASH);
  const lines = S.items.slice(n1).filter((q) => q.k === 'path').map((q) => q.pts), seen = new Map(), total = new Map();
  for (const r of rows) { const m = markOf(r.part.id); total.set(m, (total.get(m) || 0) + 1); }
  for (const r of rows) {
    const m = markOf(r.part.id), first = !seen.has(m), c = T(mid(r.moved)), n = total.get(m);
    seen.set(m, 1);
    const text = first ? `${m}  ${sizeOf(r.part)}${n > 1 ? `   x ${n}` : ''}` : m, h = first ? 3 : 2.6, dy = r.kind === 'flange' && r.d[2] < 0 ? -1 : 1;
    const o = { align: 'center', bold: first }, wide = text.length * h * 0.3, weld = first && weldOf ? weldOf(r.part.id) : '';
    const spots = [6, 9, 12, 15, 18, 22, 26, 30, 36, 42].flatMap((q) => [dy, -dy].flatMap((s) => [0, 14, -14, 28, -28, 42, -42].map((x) => [c[0] + x, c[1] + s * q - (s < 0 ? h : 0)])));
    const box = ([x, y]) => ({ x0: x - Math.max(wide, weld.length * 0.72 + 3) - 1, x1: x + Math.max(wide, weld.length * 0.72 + 3) + 1, y0: y - (weld ? 4.6 : 1), y1: y + h + 1 }), crossed = (b) => lines.some(([p, q]) => cuts(p, q, b));
    const at = r.kind === 'web' ? [c[0], c[1] - 1.5] : spots.find((q) => S.open(box(q)) && !crossed(box(q))) || spots.find((q) => S.open(box(q))) || spots[0];
    if (r.kind !== 'web') { S.C(c, 0.5, { w: 0.18, fill: true }); S.P([c, [Math.max(at[0] - wide, Math.min(at[0] + wide, c[0])), at[1] > c[1] ? at[1] - (weld ? 4.2 : 0.8) : at[1] + h + 0.6]], THIN); }
    S.label(text, at[0], at[1], h, o);
    if (weld) S.label('weld ' + weld, at[0], at[1] - 3.4, 2.4, { align: 'center' });   // i18n-ignore: Manafe3 words
  }

  // ---- where each piece sits ----
  const [e0, e1] = G.ext[0], [v0, v1] = G.ext[2], nx = SCALES.find((q) => (e1 - e0) / q <= W * 0.6 - 60 && (v1 - v0) / q <= 62) || 100;
  const X = (x) => 45 + (x - e0) / nx, Y = (v) => 208 + (v - v0) / nx, M = (q) => [X(q[0]), Y(q[1])];
  const web = G.main.profile.outline.map(([x, v]) => [x, v - G.main.voff]);
  S.T(`Where each piece sits  1:${nx}`, 22, 287, 3, { bold: true });   // i18n-ignore: Manafe3 words
  S.P(web.map(M), { ...OUT, closed: true });
  for (const [x, a, b] of G.webJoints) S.P([M([x, a - G.main.voff]), M([x, b - G.main.voff])], OUT);
  const hull2 = (b) => { const xs = span(b.pts.map((q) => q[0])), vs = span(b.pts.map((q) => q[2])); return [[xs[0], vs[0]], [xs[1], vs[0]], [xs[1], vs[1]], [xs[0], vs[1]]]; };
  for (const r of rows) if (r.box) {
    const b = r.box, lo = b.pts.filter((q) => q[2] < b.center[2]), hi = b.pts.filter((q) => q[2] >= b.center[2]);
    if (r.kind === 'fitting') { S.P(hull2(b).map(M), { ...THICK, w: 0.45, closed: true }); continue; }
    const pick = (l, k) => l.reduce((p, q) => ((k < 0 ? q[0] < p[0] : q[0] > p[0]) ? q : p));   // a sloped flange or end plate, by its corners
    S.P((r.kind === 'end' ? [pick(lo, -1), pick(lo, 1), pick(hi, 1), pick(hi, -1)] : (() => { const s = [...b.pts].sort((p, q) => p[0] - q[0]), a = s.slice(0, 4).sort((p, q) => p[2] - q[2]), z = s.slice(4).sort((p, q) => p[2] - q[2]); return [a[0], z[0], z[3], a[3]]; })()).map((q) => M([q[0], q[2]])), { ...OUT, closed: true });
  }
  const fit = rows.filter((r) => r.kind === 'fitting'), stations = [];
  for (const x of [0, ...joints, ...buStations(fit.map((r) => r.box), L), L].sort((a, b) => a - b)) if (!stations.length || x - stations[stations.length - 1] > 2) stations.push(x);
  let lastX = -99;
  for (const x of stations) {   // running distances: a tape laid from the end of the web
    const px = X(x), tx = Math.max(px, lastX + 3.4); lastX = tx;
    S.P([[px, Y(v0) - 1.5], [px, 201]], THIN); if (tx !== px) S.P([[px, 201], [tx, 198]], THIN);
    S.T(n0(x), tx + 1, 196, 2.6, { rot: Math.PI / 2, align: 'right' });
    S.dims.push({ dir: 'h', value: Math.round(x), view: 'running' });
  }
  S.P([[X(0), 201], [X(L), 201]], THIN); S.C([X(0), 201], 1, { w: 0.3 });
  S.T('Distances from the end of the web (0), as on a tape', X(0), 180, 2.4);   // i18n-ignore: Manafe3 words
  const placed = [];
  for (const r of fit) {   // from the flange's outer face to the piece
    const [vs0, vs1] = span(r.box.pts.map((q) => q[2])), xs = span(r.box.pts.map((q) => q[0]));
    if (vs1 > face - 1 || Math.abs(r.box.center[1]) <= 20 || placed.some((q) => Math.abs(q - xs[0]) < 60)) continue;
    const twin = fit.filter((q) => Math.abs(Math.min(...q.box.pts.map((p) => p[0])) - xs[0]) < 60).flatMap((q) => q.box.pts.map((p) => p[2]));
    placed.push(xs[0]);
    S.dimV(Y(Math.max(...twin)), Y(face), X(xs[0]) - 5, X(xs[0]) - 0.5, face - Math.max(...twin), 'fit');
  }

  // ---- the same in a table ----
  const tx = W * 0.6 + 12, cols = [0, 14, 66, 86, 104, 130, 153, 172], head = ['Piece', 'Size', 'from', 'to', 'flange to', 'flange to', 'Side', ...(weldOf ? ['Weld (fillet, leg in mm)'] : [])], head2 = ['', '', 'end of web', '', 'top edge', 'low edge', '', ''];   // i18n-ignore: Manafe3 words
  let y = 283;
  S.T('Position of each piece (mm)', tx, 287, 3, { bold: true });   // i18n-ignore: Manafe3 words
  for (const l of [head, head2]) { y -= 4; l.forEach((q, i) => S.T(q, tx + cols[i], y, 2.3, { bold: true })); }
  S.P([[tx, y - 1.5], [tx + (weldOf ? 292 : 205), y - 1.5]], THIN);
  const list = rows.filter((r) => r.box && r.kind !== 'flange').sort((a, b) => a.x - b.x), pitch = Math.max(2.8, Math.min(5, 94 / Math.max(1, list.length)));   // the order of assembly starts under it
  y -= Math.max(1, 4.4 - pitch);
  for (const r of list) {
    y -= pitch;
    const xs = span(r.box.pts.map((q) => q[0])), vs = span(r.box.pts.map((q) => q[2])), us = r.box.center[1];
    const above = vs[0] > face - 1;
    [markOf(r.part.id), sizeOf(r.part), n0(xs[0]), n0(xs[1]), above ? 'on flange' : vs[1] > face + 1 ? n0(vs[1] - face) + ' above' : n0(face - vs[1]), above ? '' : n0(face - vs[0]), Math.abs(us) <= 20 ? 'centre' : us * side > 0 ? 'near' : 'far', ...(weldOf ? [weldOf(r.part.id) || 'not in the file'] : [])].forEach((q, i) => S.T(q, tx + cols[i], y, 2.3));   // i18n-ignore: Manafe3 words
  }
  S.T('Flange = the outer face of the straight flange (at the top of the view). Near = the side towards you in the 3D view.', tx, y - 7, 2);   // i18n-ignore: Manafe3 words

  // ---- step by step ----
  const steps = [['Join the web plates', 'web'], ['Fit the flanges to the web', 'flange'], ['Fit the end plates', 'end'], [rows.some((r) => r.kind === 'fitting' && r.part.profile.kind === 'I') ? 'Fit the bracket and cleats' : 'Fit the cleats', 'fitting']].filter(([, q]) => rows.some((r) => r.kind === q));   // i18n-ignore: Manafe3 words
  if (!G.webs.length) steps[0][0] = 'Lay out the web';   // i18n-ignore: Manafe3 words
  const x1 = y - 9 > 168 ? W - 178 : tx - 6, wide = (x1 - 22) / steps.length, done = [];
  S.T('Order of assembly (suggested; heavy lines = the new pieces)', 22, 165, 3, { bold: true });   // i18n-ignore: Manafe3 words
  steps.forEach(([title, kind], i) => {
    done.push(kind);
    const now = rows.filter((r) => done.includes(r.kind)), a = 22 + i * wide, marks = [...new Set(now.filter((r) => r.kind === kind).map((r) => markOf(r.part.id)))];
    S.C([a + 5, 153], 4, { w: 0.5 }); S.T(String(i + 1), a + 5, 151.2, 4, { bold: true, align: 'center' });
    S.T(title, a + 12, 154, 2.8, { bold: true }); S.T(marks.join(', '), a + 12, 149.5, 2.6);
    draw(now.map((r) => r.part), { x0: a + 2, x1: a + wide - 8, y0: 34, y1: 142 }, (k) => now[k].kind === kind);
  });
  fileLines(S, { ...file, H });
}

/** The plates of an assembly on as many sheets as they need. newSheet() → S. → [S, …]. parts: [{ part, mark, n }], count: assemblies to make. */
export function plateSheets(newSheet, parts, o) {
  const first = pack(newSheet, parts, o, 0);
  if (first.length > 1) for (const k of [1, 2]) { const l = pack(newSheet, parts, o, k); if (l.length === 1) return l; }   // a little smaller, when that saves a sheet
  return first;
}
function pack(newSheet, parts, { W, H, name, mark, count, ...file }, smaller) {
  const cells = parts.flatMap(({ part, mark: m, n }) => platesOf(part).map((q) => ({ ...q, part, size: boxOf(q), mark: m, n: n * q.n })));
  if (!cells.length) return [];
  const long = Math.max(...cells.map((c) => c.size[0])), fits = SCALES.findIndex((s) => long / s <= W - 110), nl = SCALES[fits < 0 ? SCALES.length - 1 : Math.min(fits + smaller, SCALES.length - 1)];
  for (const c of cells) {
    c.shape = !(c.size[0] > 1000) && corners(c.pts).some((q) => Math.abs(q.a - 90) > 0.1);   // a small plate with cut corners
    c.s = c.size[0] > 1000 ? nl : SCALES.find((s) => Math.max(...c.size) / s <= (c.shape ? 130 : 80)) || 10;
    c.poly = c.size[0] > 1000 && c.pts.length > 3 && corners(c.pts).some((q) => Math.abs(q.a - 90) > 0.1);
    c.title = `${c.mark}${c.name}   t = ${+c.t.toFixed(1)}`;
    c.sub = `${words(c.t, c.size)}   ${c.n} per piece x ${count} = ${c.n * count}   ${c.part.material}`;   // i18n-ignore: Manafe3 words
    c.w = Math.max(c.size[0] / c.s + 34, c.title.length * 3, c.sub.length * 1.6 + 14) + 6;
    // holes across a long flange, too close for figures at the sheet's scale: one row of them again, larger
    const ys = [0, c.size[1], ...c.holes.map((h) => h.y - c.y0)].sort((a, b) => a - b).filter((v, i, q) => !i || v - q[i - 1] > 0.5);
    c.strip = c.size[0] > 1000 && !c.poly && ys.length > 2 && ys.some((v, i) => i && (v - ys[i - 1]) / c.s < 7) ? SCALES.find((s) => c.size[1] / s <= 45) : 0;
    c.h = c.size[1] / c.s + 42 + (c.poly ? 13 : c.shape ? 18 : 0) + (c.holes.length ? 8 : 0) + (c.strip ? c.size[1] / c.strip + 14 : 0);
  }
  const out = [];
  let S = null, x = 0, y = 0, high = 0;
  const open = () => {
    S = newSheet(); out.push(S);
    S.T(`${name} ${mark} - plates to cut${out.length > 1 ? ` (${out.length})` : ''}`, 22, H - 18, 4.2, { bold: true });   // i18n-ignore: Manafe3 words
    S.T('t = thickness. Sizes in mm, angles inside the corner. Rectangles are square (90\u00b0). Check a web on its two diagonals.', 22, H - 24, 2.8);   // i18n-ignore: Manafe3 words
    fileLines(S, { ...file, H });
    x = 22; y = H - (file.tags?.length ? 38 : 34); high = 0;
  };
  open();
  for (const c of cells.sort((a, b) => (b.size[0] > 1000) - (a.size[0] > 1000) || b.poly - a.poly || b.size[0] - a.size[0])) {
    const next = () => { x = 22; y -= high + 2; high = 0; };
    if (x + c.w > W - 14 && x > 22) next();
    const bottom = () => (x + c.w > W - 175 ? 74 : 32);
    if (y - c.h < bottom()) { if (x > 22) next(); if (y - c.h < bottom()) open(); }
    cell(S, c, x, y);
    x += c.w; high = Math.max(high, c.h);
  }
  return out;
}

/** The holes and slots of a plate, drawn: [[x, y, d, sl], …] from its lower left corner. */
function holesIn(S, c, M) {
  const hs = c.holes.map((h) => [h.x - c.x0, h.y - c.y0, h.d, h.slot ? h.slot.run + h.d : 0, h.slot?.a || 0]);
  for (const [x, y, d, sl, sa] of hs) {
    if (!sl) { S.C(M([x, y]), Math.max(0.5, d / 2 / c.s), { w: 0.3 }); continue; }
    const a = sa * Math.PI / 180;
    S.P(slotLine(sl, d).map(([p, q]) => M([x + p * Math.cos(a) - q * Math.sin(a), y + p * Math.sin(a) + q * Math.cos(a)])), { w: 0.3, closed: true });
  }
  return hs;
}
function holeWords(hs) {
  const g = new Map();
  for (const h of hs) { const k = h[3] ? `slot ${+h[2].toFixed(1)} x ${+h[3].toFixed(1)}` : `dia ${+h[2].toFixed(1)}`; g.set(k, (g.get(k) || 0) + 1); }   // i18n-ignore: Manafe3 words
  return 'holes: ' + [...g].map(([k, n]) => `${n} x ${k}`).join(', ');   // i18n-ignore: Manafe3 words
}
function cell(S, c, x0, y1) {
  S.T(c.title, x0, y1 - 5, 5, { bold: true });
  S.T(c.sub + `   1:${c.s}`, x0, y1 - 10.5, 3);
  const ox = x0 + 14, oy = y1 - 18 - (c.poly ? 13 : c.shape ? 18 : 0) - c.size[1] / c.s, M = ([x, y]) => [ox + x / c.s, oy + y / c.s], [L, B] = c.size, X = (x) => M([x, 0])[0], Y = (y) => M([0, y])[1];
  S.P(c.pts.map(M), { w: 0.5, closed: true });
  S.region('part:' + c.part.id, c.pts.map(M));
  const uniq = (l) => [...l].sort((a, b) => a - b).filter((v, i, q) => !i || v - q[i - 1] > 0.5);
  const cs = corners(c.pts), half = (x) => { const v = c.pts.filter((q) => Math.abs(q[0] - x) < 1).map((q) => q[1]); return v.length ? (Math.min(...v) + Math.max(...v)) / 2 : B / 2; };
  if (!c.poly && cs.every((q) => Math.abs(q.a - 90) < 0.1)) {
    const hs = holesIn(S, c, M);
    S.chainH(uniq([0, L, ...hs.map((h) => h[0])]), X, oy - 6, oy - 1, -7, 'plate');
    if (c.strip) S.dimV(Y(0), Y(B), ox - 6, ox - 1, B, 'plate', -1); else S.chainV(uniq([0, B, ...hs.map((h) => h[1])]), Y, ox - 5, ox - 1, -7, 'plate');
    if (hs.length) S.T(holeWords(hs), ox, oy - 19, 2.6);
    if (c.strip) {
      const x = Math.min(...hs.map((h) => h[0])), row = hs.filter((h) => Math.abs(h[0] - x) < 1), s = c.strip, w = 90 / s, cx = ox + 34, by = oy - 26 - B / s, Q = (p) => [cx + (p[0] - x) / s, by + p[1] / s];
      S.P([Q([x - w * s / 2, 0]), Q([x + w * s / 2, 0])], { w: 0.5 }); S.P([Q([x - w * s / 2, B]), Q([x + w * s / 2, B])], { w: 0.5 });
      for (const [hx, hy, d] of row) S.C(Q([hx, hy]), d / 2 / s, { w: 0.35 });
      S.chainV(uniq([0, B, ...row.map((h) => h[1])]), (v) => Q([0, v])[1], cx - w / 2 - 6, cx - w / 2 - 1, -7, 'plate');
      const rows = [...new Set(hs.map((h) => Math.round(h[0])))].map((v) => hs.filter((h) => Math.abs(h[0] - v) < 1).map((h) => Math.round(h[1]) + '/' + h[2]).sort().join());
      S.T(`${new Set(rows).size > 1 ? 'First row of holes' : 'Every row of holes'}, larger  1:${s}`, cx + w / 2 + 5, by + B / s / 2, 3, { bold: true });   // i18n-ignore: Manafe3 words
    }
    return;
  }
  if (c.shape && c.pts.length > 2) {   // cut corners: how much each side keeps, and the angles that are not square
    const hs = holesIn(S, c, M);
    S.chainH(uniq([0, L, ...hs.map((h) => h[0])]), X, oy - 6, oy - 1, -7, 'plate');
    const px = uniq([0, L, ...cs.map((q) => q.p[0])]), py = uniq([0, B, ...cs.map((q) => q.p[1]), ...hs.map((h) => h[1])]);
    if (px.length > 2) for (let i = 1; i < px.length; i++) S.dimH(X(px[i - 1]), X(px[i]), Y(B) + 7, Y(B) + 1, px[i] - px[i - 1], 'plate');
    S.chainV(py, Y, ox - 5, ox - 1, -7, 'plate');
    drawAngles(S, cs, M, { r: 3, h: 2.6 });
    if (hs.length) S.T(holeWords(hs), ox, oy - 19, 2.6);
    return;
  }
  if (c.holes.length) {   // holes in a web: each from the end of the plate and from the straight side
    const hs = holesIn(S, c, M);
    S.T(holeWords(hs), ox, oy - 19, 2.6);
    for (const [x, y] of hs) S.label(`${n0(x)} / ${n0(B - y)}`, M([x, y])[0] + 2, M([x, y])[1] + 1, 2.4);
    S.T('at a hole: from the left end / from the top side', ox + 60, oy - 19, 2.4);   // i18n-ignore: Manafe3 words
  }
  const low = cs.filter((q) => q.p[1] < half(q.p[0]) || (q.p[1] < B / 2 && q.p[1] <= half(q.p[0]))).map((q) => q.p), top = cs.filter((q) => !low.includes(q.p)).map((q) => q.p);
  S.chainH(uniq([0, L, ...low.map((q) => q[0])]), X, oy - 6, oy - 1, -7, 'plate');
  const tx = uniq([0, L, ...top.map((q) => q[0])]);
  if (tx.length > 2) S.chainH(tx, X, Y(B) + 5, Y(B) + 1, 6, 'plate');
  for (const [end, x, k] of [[0, ox - 6, -1], [1, X(L) + 7, 1]]) {   // each end: how high, from the straight side
    const near = [...low, ...top].filter((q) => (end ? q[0] > L - 200 && q[0] > L / 2 : q[0] < 200 && q[0] < L / 2)).map((q) => q[1]);
    if (near.length > 1) S.dimV(Y(Math.min(...near)), Y(Math.max(...near)), x, end ? X(L) + 1 : ox - 1, Math.max(...near) - Math.min(...near), 'plate', k);
  }
  drawAngles(S, cs, M, { all: true, r: 5, h: 3 });
  const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  if (cs.length === 4) for (const [i, k] of [[0, 0.36], [1, 0.36]]) {   // both diagonals, to check the cut plate with a tape
    const a = cs[i].p, b = cs[i + 2].p, pa = M(a), pb = M(b), s = far(a, b);
    let rot = Math.atan2(pb[1] - pa[1], pb[0] - pa[0]); if (rot > Math.PI / 2) rot -= Math.PI; if (rot <= -Math.PI / 2) rot += Math.PI;
    S.P([pa, pb], DASH);
    S.T('diagonal ' + n0(s), pa[0] + (pb[0] - pa[0]) * k, pa[1] + (pb[1] - pa[1]) * k + 0.8, 3, { rot, align: 'center' });   // i18n-ignore: Manafe3 words
    S.dims.push({ dir: 'd', value: Math.round(s), view: 'plate' });
  }
  for (let i = 0; i < cs.length; i++) {   // a sloped side's own length
    const a = cs[i].p, b = cs[(i + 1) % cs.length].p, s = far(a, b);
    if (Math.abs(a[1] - b[1]) < 1 || Math.abs(a[0] - b[0]) < 300) continue;
    const pa = M(a), pb = M(b); let rot = Math.atan2(pb[1] - pa[1], pb[0] - pa[0]); if (Math.abs(rot) > Math.PI / 2) rot -= Math.sign(rot) * Math.PI;
    S.T(n0(s) + ' along the slope', (pa[0] * 0.35 + pb[0] * 0.65), (pa[1] * 0.35 + pb[1] * 0.65) - 4.4, 3, { rot, align: 'center' });   // i18n-ignore: Manafe3 words
  }
}
