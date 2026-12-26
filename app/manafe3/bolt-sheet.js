/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * bolt-sheet.js — the bolts and anchor rods an imported IFC file has, on sheets (used by drawings.js). DOM-free.
 * Record: docs/reports/ifc-import-fabrication.md; tests: tests/bin/test-manafe3-ifc-fab.mjs.
 *
 *   boltRows(bolts)   → [{ d, length, grade, nw, kind, n, joints: [[joint, n], …] }]: one row per bolt that is the same to buy
 *   boltSheet(S, bolts, o)    that list, with the joints each bolt goes to; the counts are the file's, no spares added
 *   baseGroups(bolts) → [{ rods, c: [x, y], pts: [[dx, dy], …], key, z }]: the rods of one base plate (within GROUP of each other)
 *   anchorPlan(S, bolts, o)   where the rods stand from the grid lines, and each pattern with its spacing
 *   slotLine(sl, d)   a slot's outline about its middle, along x;  slotWay(part, hole): its direction in the world
 */
import { add, mul } from '../geom.js';

const GROUP = 700;   // mm
const n0 = (v) => String(Math.round(v)), n1 = (v) => String(Math.round(v * 10) / 10);
export function slotLine(sl, d) {
  const r = d / 2, a = sl / 2 - r, arc = (x, t0) => Array.from({ length: 9 }, (_, i) => [x + r * Math.cos(t0 + i * Math.PI / 8), r * Math.sin(t0 + i * Math.PI / 8)]);
  return [...arc(a, -Math.PI / 2), ...arc(-a, Math.PI / 2)];
}
export function slotWay(part, h) {
  const a = (h.sa || 0) * Math.PI / 180, w = h.face === 'web' ? part.frame.v : part.frame.u;
  return add(mul(part.frame.x, Math.cos(a)), mul(w, Math.sin(a)));
}
const byText = (a, b) => a.localeCompare(b, 'en', { numeric: true });
export function boltRows(bolts) {
  const rows = new Map();
  for (const b of bolts) {
    const k = [b.kind, b.d, b.length, b.grade, b.nw || ''].join('|');
    if (!rows.has(k)) rows.set(k, { d: b.d, length: b.length, grade: b.grade, nw: b.nw || '', kind: b.kind, n: 0, joints: new Map() });
    const r = rows.get(k); r.n++; r.joints.set(b.joint || '', (r.joints.get(b.joint || '') || 0) + 1);
  }
  return [...rows.values()].map((r) => ({ ...r, joints: [...r.joints].sort((a, b) => byText(a[0], b[0])) })).sort((a, b) => a.kind.localeCompare(b.kind) || b.d - a.d || a.length - b.length || a.grade.localeCompare(b.grade));
}
export function boltSheet(S, bolts, { W, H }) {
  const rows = boltRows(bolts), cols = [0, 12, 52, 105, 205, 228], x0 = 22;
  S.T('Bolts and anchor rods of the model', x0, H - 18, 4.2, { bold: true });   // i18n-ignore: Manafe3 words
  S.T('As the IFC file gives them, for the whole building; no spares are added. Length = under the head to the end. Joints: the file\'s joint names, with how many of the bolt each one takes.', x0, H - 24, 2.8);   // i18n-ignore: Manafe3 words
  let y = H - 36;
  ['', 'Size', 'Grade', 'Nut and washer (each)', 'Total', 'Joints'].forEach((q, i) => S.T(q, x0 + cols[i], y, 3, { bold: true }));   // i18n-ignore: Manafe3 words
  S.P([[x0, y - 2], [W - 22, y - 2]], { w: 0.25 });
  y -= 8;
  rows.forEach((r, i) => {
    // the joints said by their number per joint: "4 each: CL1, CL2 …"
    const by = new Map(); for (const [j, n] of r.joints) if (j) { if (!by.has(n)) by.set(n, []); by.get(n).push(j); }
    const words = [...by].map(([n, l]) => `${n} in each of ${l.length}: ${l.join(', ')}`), room = Math.floor((W - 26 - x0 - cols[5]) / 1.15), lines = [];   // i18n-ignore: Manafe3 words
    for (const w of words) { let s = ''; for (const q of w.split(' ')) { if ((s + ' ' + q).length > room) { lines.push(s); s = q; } else s = s ? s + ' ' + q : q; } lines.push(s); }
    const show = lines.length > 5 ? [...lines.slice(0, 4), '… all of them: see the bolts in the model'] : lines;   // i18n-ignore: Manafe3 words
    [String(i + 1), `${r.kind === 'ANCHORBOLT' ? 'Rod ' : ''}M${n1(r.d)} x ${n1(r.length)}`, r.grade, r.nw, String(r.n)].forEach((q, k) => S.T(q, x0 + cols[k], y, k === 1 || k === 4 ? 3.2 : 2.6, { bold: k === 1 || k === 4 }));   // i18n-ignore: Manafe3 words
    show.forEach((q, k) => S.T(q, x0 + cols[5], y - k * 3.6, 2.2));
    y -= Math.max(7, show.length * 3.6 + 3);
    S.P([[x0, y + 4.4], [W - 22, y + 4.4]], { w: 0.1 });
  });
  S.T(`${rows.filter((r) => r.kind !== 'ANCHORBOLT').reduce((a, r) => a + r.n, 0)} bolts and ${rows.filter((r) => r.kind === 'ANCHORBOLT').reduce((a, r) => a + r.n, 0)} anchor rods`, x0, y - 2, 3.2, { bold: true });   // i18n-ignore: Manafe3 words
  return true;
}

export function baseGroups(bolts) {
  const out = [];
  for (const b of bolts.filter((q) => q.kind === 'ANCHORBOLT')) {
    const g = out.find((q) => q.rods.some((r) => Math.hypot(r.head[0] - b.head[0], r.head[1] - b.head[1]) < GROUP && (r.joint || '') === (b.joint || '')));
    if (g) g.rods.push(b); else out.push({ rods: [b] });
  }
  for (const g of out) {
    const xs = g.rods.map((r) => r.head[0]), ys = g.rods.map((r) => r.head[1]), mid = (l) => (Math.min(...l) + Math.max(...l)) / 2;
    g.c = [mid(xs), mid(ys)]; g.z = g.rods[0].head[2];
    g.pts = g.rods.map((r) => [r.head[0] - g.c[0], r.head[1] - g.c[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    g.key = [g.rods[0].d, g.rods[0].length, g.rods[0].grade, ...g.pts.map((p) => p.map(n0).join(','))].join('|');
  }
  return out;
}
export function anchorPlan(S, bolts, { W, H, state }) {
  const groups = baseGroups(bolts);
  const runH = (l, f, y, from, view) => { for (let i = 1; i < l.length; i++) S.dimH(f(l[i - 1]), f(l[i]), y, from, l[i] - l[i - 1], view); }, runV = (l, f, x, from, view) => { for (let i = 1; i < l.length; i++) S.dimV(f(l[i - 1]), f(l[i]), x, from, l[i] - l[i - 1], view); };
  if (!groups.length) return false;
  const kinds = [...new Set(groups.map((g) => g.key))], letter = (g) => String.fromCharCode(65 + kinds.indexOf(g.key));
  const gx = state.grids.x, gy = state.grids.y, X0 = Math.min(...groups.map((g) => g.c[0]), ...gx.map((g) => g.at)), X1 = Math.max(...groups.map((g) => g.c[0]), ...gx.map((g) => g.at)), Y0 = Math.min(...groups.map((g) => g.c[1]), ...gy.map((g) => g.at)), Y1 = Math.max(...groups.map((g) => g.c[1]), ...gy.map((g) => g.at));
  const room = { x0: 60, x1: W * 0.62, y0: 60, y1: H - 62 }, s = Math.max((X1 - X0) / (room.x1 - room.x0), (Y1 - Y0) / (room.y1 - room.y0)), nx = [50, 75, 100, 125, 150, 200, 250, 300, 400, 500].find((q) => q >= s) || s;
  const M = ([x, y]) => [room.x0 + (x - X0) / nx, room.y0 + (y - Y0) / nx], a = M([X0, Y0]), b = M([X1, Y1]);
  S.T(`Anchor rods  1:${nx}`, 22, H - 18, 4.2, { bold: true });   // i18n-ignore: Manafe3 words
  S.T('Seen from above. The letter is the rod pattern on the right; dimensions between the grid lines and to each group\'s middle, in mm.', 22, H - 24, 2.8);   // i18n-ignore: Manafe3 words
  for (const g of gx) { const x = M([g.at, 0])[0]; S.P([[x, a[1] - 8], [x, b[1] + 12]], { w: 0.13, dash: [6, 1.5, 1, 1.5] }); S.C([x, b[1] + 16], 4, { w: 0.25 }); S.T(g.label, x, b[1] + 14.8, 3, { align: 'center' }); }
  for (const g of gy) { const y = M([0, g.at])[1]; S.P([[a[0] - 8, y], [b[0] + 8, y]], { w: 0.13, dash: [6, 1.5, 1, 1.5] }); S.C([b[0] + 12, y], 4, { w: 0.25 }); S.T(g.label, b[0] + 12, y - 1.2, 3, { align: 'center' }); }
  for (const g of groups) { const p = M(g.c); for (const r of g.rods) S.C(M(r.head), 0.7, { w: 0.3 }); S.T(letter(g), p[0] + 4, p[1] + 2.5, 3.2, { bold: true }); }
  const uniq = (l) => [...l].sort((p, q) => p - q).filter((v, i, z) => !i || v - z[i - 1] > 1);
  if (gx.length > 1) S.chainH(uniq(gx.map((g) => g.at)), (v) => M([v, 0])[0], a[1] - 22, a[1] - 9, -7, 'grids');
  if (gy.length > 1) S.chainV(uniq(gy.map((g) => g.at)), (v) => M([0, v])[1], a[0] - 24, a[0] - 9, -7, 'grids');
  const xs = uniq(groups.map((g) => g.c[0])), ys = uniq(groups.map((g) => g.c[1]));
  if (xs.length > 1 && xs.some((x) => !gx.some((g) => Math.abs(g.at - x) < 1))) runH(xs, (v) => M([v, 0])[0], a[1] - 12, a[1] - 3, 'bases');
  if (ys.length > 1 && ys.some((y) => !gy.some((g) => Math.abs(g.at - y) < 1))) runV(ys, (v) => M([0, v])[1], a[0] - 12, a[0] - 3, 'bases');
  let y = H - 40; const px = W * 0.66 + 14;
  kinds.forEach((k, i) => {
    const l = groups.filter((g) => g.key === k), g = l[0], r = g.rods[0], wide = Math.max(...g.pts.map((p) => p[0])) * 2, high = Math.max(...g.pts.map((p) => p[1])) * 2, sc = Math.max(5, [5, 10, 20].find((q) => Math.max(wide, high) / q <= 60) || 20);
    S.T(`${String.fromCharCode(65 + i)}   ${l.length} bases, ${g.rods.length} rods each`, px, y, 4, { bold: true });   // i18n-ignore: Manafe3 words
    S.T(`M${n1(r.d)} x ${n1(r.length)}  ${r.grade}${r.nw ? '  ' + r.nw : ''}   top of the rod at ${n1(g.z)}   1:${sc}`, px, y - 5.5, 2.5);   // i18n-ignore: Manafe3 words
    const c = [px + 40 + wide / sc / 2, y - 16 - high / sc / 2], P = (p) => [c[0] + p[0] / sc, c[1] + p[1] / sc];
    for (const p of g.pts) { S.C(P(p), Math.max(0.6, r.d / 2 / sc), { w: 0.35 }); S.P([P([p[0] - 3 * sc, p[1]]), P([p[0] + 3 * sc, p[1]])], { w: 0.13 }); S.P([P([p[0], p[1] - 3 * sc]), P([p[0], p[1] + 3 * sc])], { w: 0.13 }); }
    const ux = uniq(g.pts.map((p) => p[0])), uy = uniq(g.pts.map((p) => p[1])), low = P([0, Math.min(...uy)])[1], left = P([Math.min(...ux), 0])[0];
    if (ux.length > 1) runH(ux, (v) => P([v, 0])[0], low - 10, low - 4, 'rods');
    if (uy.length > 1) runV(uy, (v) => P([0, v])[1], left - 10, left - 4, 'rods');
    y = low - 24;
  });
  return true;
}
