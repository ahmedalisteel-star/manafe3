/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * shaped-plate.js — F2 #6 (user 2026-12-08): a plate welded edge-on (knee stiffener, panel-zone diagonal) with its 20 mm
 * corner clips cut and its ENDS SHAPED THROUGH THE THICKNESS onto the faces it meets (a bevel, or a V into a corner), so
 * no end leaves a gap or overlaps. DOM-free (tests/bin/test-manafe3-connparts.mjs).
 *
 *   member.m3spl = { t, b, L, ends: { start: [s-, 0, s+], end: [e-, 0, e+] }, clipEnds: ['start' | 'end'], clip, webV }
 *       made by conn-parts.js from the engine part's "shape" (engine/connections/parts.py shaped_span): L = the length at
 *       mid-thickness; an end at thickness offset u (along the frame's u, -t/2 … t/2) lies s∓ · |u| / (t/2) along x from its
 *       mid-thickness place (linear on each half: exact for one face, and for a corner on the mid-plane); webV = +1 / -1,
 *       the side (along the frame's v) that sits on the column web, where the clips are.
 *   member.start / end: the part's x range (the farthest any end reaches), frame u = the thickness direction.
 *   shapedPlatePart(m)  → the part (profile kind SPL with `bevel`, one shift pair per outline point), built like a
 *       built-up member's plates (build.js: m.m3spl goes the m.bu way, cached by the member's version).
 *   bevelTriangles(profile) → triangles (local u, v, x; v as the outline) of the solid: view3d.js and ifc.js draw it so.
 *   bevelX(profile, i, u)  → outline point i's x at thickness offset u (clash.js samples the solid so).
 */
import { frame, add, mul } from '../geom.js';
import { shapedPlateProfile } from './builtup-parts.js';
import { STEEL_DENSITY } from './builtup.js';

const r3 = (v) => Math.round(v * 1000) / 1000;
const area = (pts) => { let a = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] - pts[i][0]) * (pts[j][1] + pts[i][1]); return a / 2; };

/** Outline point i's x at thickness offset u (-t/2 … t/2). */
export function bevelX(p, i, u) {
  const x = p.outline[i][0], s = p.bevel && p.bevel[i];
  if (!s) return x;
  const h = p.t / 2;
  return x + (u < 0 ? s[0] * (-u / h) : s[1] * (u / h));
}

/** The outline at thickness offset u (points [x, v]). */
export function outlineAt(p, u) { return p.outline.map((q, i) => [bevelX(p, i, u), q[1]]); }

export function shapedPlateProfileFor(s, label) {
  const { t, b, L } = s;
  const ends = s.ends || {}, sS = ends.start || [0, 0, 0], sE = ends.end || [0, 0, 0];
  const x0 = Math.min(0, sS[0], sS[2]);                           // the frame starts at the farthest the start reaches
  const xs = -x0, xe = xs + L, h = b / 2, vw = (s.webV || 1) * h, vf = -vw, sg = Math.sign(vw), c = s.clip || 0;
  const clipS = (s.clipEnds || []).includes('start') && c > 0, clipE = (s.clipEnds || []).includes('end') && c > 0;
  const pts = [];   // [x, v, shift pair]
  pts.push([xs, vf, [sS[0], sS[2]]]);
  if (clipS) { pts.push([xs, vw - sg * c, [sS[0], sS[2]]]); pts.push([xs + c, vw, null]); } else pts.push([xs, vw, [sS[0], sS[2]]]);
  if (clipE) { pts.push([xe - c, vw, null]); pts.push([xe, vw - sg * c, [sE[0], sE[2]]]); } else pts.push([xe, vw, [sE[0], sE[2]]]);
  pts.push([xe, vf, [sE[0], sE[2]]]);
  if (area(pts) < 0) pts.reverse();   // counter-clockwise (x, v), as the built-up webs
  const outline = pts.map((q) => [r3(q[0]), r3(q[1])]), bevel = pts.map((q) => q[2] ? [r3(q[2][0]), r3(q[2][1])] : null);
  const base = shapedPlateProfile(t, outline, label);
  const prof = { ...base, bevel, xmax: Math.max(xe, xe + sE[0], xe + sE[2]) };
  // the plate's weight: its face area is linear in u on each half, so the mean over the thickness is (A(-h) + 2 A(0) + A(h)) / 4
  const A = (u) => Math.abs(area(outlineAt(prof, u)));
  const meanA = (A(-t / 2) + 2 * A(0) + A(t / 2)) / 4, Lx = prof.xmax;
  return Object.freeze({ ...prof, outlineArea: meanA, area: t * meanA / Lx, mass: meanA * t * 1e-9 * STEEL_DENSITY / (Lx / 1000) });
}

/** The part of a member with m3spl (an attached plate, welded to its host by build.js's m3weldTo loop). */
export function shapedPlatePart(m) {
  const F = frame(m.start, m.end, m.rotation);
  const prof = shapedPlateProfileFor(m.m3spl, m.profile + ' shaped');
  const voff = (prof.vmin + prof.vmax) / 2;
  const L = F.len;
  return {
    id: m.id, member: m.id, conn: null, type: 'plate', role: m.m3role || 'Plate', ifc: 'IfcPlate', name: m.name, material: m.material,
    profile: prof, profileName: prof.name, frame: F, voff, length: L, start: m.start, end: add(F.o, mul(F.x, L)),
    position: 'middle', rotation: m.rotation, phase: m.phase || 1, holes: [], cuts: [], setback: { start: 0, end: 0 }, endCuts: null, attachTo: null,
    plateWeight: prof.outlineArea * prof.t * 1e-9 * STEEL_DENSITY,
  };
}

/** Triangles of the shaped solid, local (u, v, x) with v as in the outline, outward-facing (the solid is convex). */
export function bevelTriangles(p) {
  const h = p.t / 2, n = p.outline.length, rows = [-h, 0, h].map((u) => p.outline.map((q, i) => [u, q[1], bevelX(p, i, u)]));
  const tris = [];
  for (let i = 1; i < n - 1; i++) { tris.push([rows[0][0], rows[0][i], rows[0][i + 1]]); tris.push([rows[2][0], rows[2][i], rows[2][i + 1]]); }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    for (const [a, b] of [[0, 1], [1, 2]]) { tris.push([rows[a][i], rows[a][j], rows[b][j]]); tris.push([rows[a][i], rows[b][j], rows[b][i]]); }
  }
  const all = rows.flat(), c = [0, 1, 2].map((k) => all.reduce((s, q) => s + q[k], 0) / all.length);
  const out = [];
  for (const [A, B, C] of tris) {
    const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const nrm = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (Math.hypot(...nrm) < 1e-9) continue;   // a degenerate one (no bevel at that point)
    const m = [(A[0] + B[0] + C[0]) / 3 - c[0], (A[1] + B[1] + C[1]) / 3 - c[1], (A[2] + B[2] + C[2]) / 3 - c[2]];
    out.push(nrm[0] * m[0] + nrm[1] * m[1] + nrm[2] * m[2] < 0 ? [A, C, B] : [A, B, C]);
  }
  return out;
}

/** The NC / drawing note for a shaped plate: the contour is the mid-thickness one; each end's shift at the two faces. */
export function bevelNote(p) {
  const sh = (p.bevel || []).filter(Boolean), f = (v) => (v >= 0 ? '+' : '') + v.toFixed(1);
  const ends = [...new Set(sh.map((s) => f(s[0]) + ' / ' + f(s[1])))];
  return 'Ends shaped through the thickness (F2 #6): contour at mid-thickness; end shift at the faces -t/2 / +t/2: ' + ends.join('; ') + ' mm';
}

/** m3spl as the model keeps it (model.js: addMember, a file read): numbers checked, or null (the member is then a plain plate). */
export function cleanSpl(s) {
  if (!s || typeof s !== 'object') return null;
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : NaN);
  const t = num(s.t), b = num(s.b), L = num(s.L), clip = num(s.clip || 0);
  const tri = (a) => (Array.isArray(a) && a.length === 3 && a.every((v) => Number.isFinite(Number(v))) ? a.map(Number) : null);
  const st = tri(s.ends?.start), en = tri(s.ends?.end);
  if (!(t > 0 && b > 0 && L > 0 && clip >= 0 && clip < b && 2 * clip < L) || !st || !en || Math.max(...[...st, ...en].map(Math.abs)) > L / 4) return null;
  const clipEnds = (Array.isArray(s.clipEnds) ? s.clipEnds : []).filter((e) => e === 'start' || e === 'end');
  return { t, b, L, ends: { start: st, end: en }, clipEnds: [...new Set(clipEnds)], clip, webV: Number(s.webV) < 0 ? -1 : 1 };
}
