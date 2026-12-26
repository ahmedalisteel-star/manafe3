/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * ifc-fab.js — the fabrication data another program writes in its IFC (used by ifc-import.js, model.js, welds.js). DOM-free.
 * Record: docs/reports/ifc-import-fabrication.md; tests: tests/bin/test-manafe3-ifc-fab.mjs.
 *
 *   weldRows(props) → [{ s, l?, b?, a?, f?, n }]
 *       The weld properties of a plate (a Map name → value of a property set whose name says weld): s = leg size mm, l = length mm,
 *       b = both sides, a = all round, f = field weld, e = electrode, n = the file's own words. Property "Welds" lists each run
 *       ("8 mm fillet both sides, 840 mm: rafter flanges to end plate -> rf1; 6 mm …"): one row each. Without it, one row from
 *       WeldSize / WeldLength / BothSides / AllAround. Another type than a fillet gives no row: nothing is guessed.
 *   cleanFileWelds(raw) → rows of that shape only, or null
 *   weldStatus(row) → what a sheet says of it: the file's size, or that the file itself only ASSUMES it
 *   slotOf(pts) → { c: [x, y], d, sl, dir: [x, y] } | null      a closed outline that is a slot: width d, overall length sl
 *   holeOnPlates(parts, mid, ext, depth) → { part, face, x, y, dir? } | null
 *       Where an opening goes through a built-up member's own plates (builtUpParts(m).parts): square to the plate, inside its
 *       outline and within the opening's depth. x along the member, y = v on the web, u on a flange.
 */
import { dot, sub, add, mul } from '../geom.js';

const RUN = /^(\d+(?:\.\d+)?) mm fillet( both sides)?( all round)?, (\d+(?:\.\d+)?) mm(?: \([^)]*\))?: (.+)$/i;
const yes = (v) => v === true || v === 'T' || v === '.T.';

export function weldRows(props) {
  const site = props.has('Shop') && !yes(props.get('Shop')), out = [];
  for (const text of String(props.get('Welds') || '').split(/;\s+(?=\d)/)) {
    const m = text.trim().match(RUN);
    if (m) out.push({ s: Number(m[1]), l: Number(m[4]), ...(m[2] ? { b: true } : {}), ...(m[3] ? { a: true } : {}), ...(site ? { f: true } : {}), n: m[5].replace(/\s*->.*$/, '') });
  }
  if (!out.length && /fillet/i.test(String(props.get('WeldType') || '')) && Number(props.get('WeldSize')) > 0) out.push({ s: Number(props.get('WeldSize')), l: Number(props.get('WeldLength')) || undefined, ...(yes(props.get('BothSides')) ? { b: true } : {}), ...(yes(props.get('AllAround')) ? { a: true } : {}), ...(site ? { f: true } : {}), n: String(props.get('Welds') || '') });
  const e = String(props.get('Electrode') || '').trim();
  return cleanFileWelds(out.map((r) => (e ? { ...r, e } : r))) || [];
}
export function cleanFileWelds(raw) {
  const out = (Array.isArray(raw) ? raw : []).slice(0, 12).filter((r) => r && Number(r.s) > 0 && Number(r.s) <= 50).map((r) => ({
    s: Number(r.s), ...(Number(r.l) > 0 && Number(r.l) < 1e6 ? { l: Number(r.l) } : {}), ...(r.b === true ? { b: true } : {}), ...(r.a === true ? { a: true } : {}), ...(r.by === true ? { by: true } : {}), ...(r.g === true ? { g: true } : {}), ...(r.f === true ? { f: true } : {}), ...(/^[\w -]{1,16}$/.test(r.e || '') ? { e: r.e } : {}),
    n: String(r.n || '').replace(/[\u0000-\u001f<>]/g, ' ').slice(0, 160) }));
  return out.length ? out : null;
}
export const FROM_FILE = 'as in the IFC file', ASSUMED = 'ASSUMED in the IFC file: CONFIRM';   // i18n-ignore: Manafe3 words
/** by: Manafe3 chose or confirmed the size (complete.js); g: a groove weld, complete penetration (its s is not a size). */
export const BY_MANAFE3 = 'ASSUMED by Manafe3';   // i18n-ignore: Manafe3 words
export const weldStatus = (r) => (r.by ? BY_MANAFE3 : /ASSUMED/i.test(r.n) ? ASSUMED : FROM_FILE);
/** The weld of a built-up member's web to its flanges, sized by complete.js: { s } or { s: 0, cjp: true }. */
export const cleanWebWeld = (r) => (!r || typeof r !== 'object' ? null : r.cjp === true ? { s: 0, cjp: true } : Number(r.s) > 0 && Number(r.s) <= 50 ? { s: Number(r.s) } : null);

export function slotOf(pts) {
  let far = null;
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) { const d = Math.hypot(pts[j][0] - pts[i][0], pts[j][1] - pts[i][1]); if (!far || d > far.d) far = { d, i, j }; }
  if (!far) return null;
  // the straight sides give the direction (the farthest points of a many-sided round end can sit beside the axis)
  const e = pts.map((p, i) => { const q = pts[(i + 1) % pts.length]; return [q[0] - p[0], q[1] - p[1]]; }).sort((a, b) => Math.hypot(...b) - Math.hypot(...a))[0], l = Math.hypot(...e), dir = [e[0] / l, e[1] / l];
  const xs = pts.map((p) => p[0] * dir[0] + p[1] * dir[1]), ys = pts.map((p) => -p[0] * dir[1] + p[1] * dir[0]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), sl = x1 - x0, d = y1 - y0;
  if (!(d > 0) || sl < d * 1.02) return null;
  const area = Math.abs(pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2, round = (sl - d) * d + Math.PI * d * d / 4;
  if (area > round * 1.01 || area < round * 0.93) return null;   // a rectangle or another shape
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return { c: [cx * dir[0] - cy * dir[1], cx * dir[1] + cy * dir[0]], d, sl, dir };
}

function inside(O, x, y) {
  let hit = false;
  for (let i = 0, j = O.length - 1; i < O.length; j = i++) { const a = O[i], b = O[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) hit = !hit; }
  return hit;
}
export function holeOnPlates(parts, F, mid, ext, depth) {
  let best = null;
  for (const p of parts) {
    const web = /\.web$/.test(p.id), N = web ? p.frame.u : p.frame.v, k = dot(ext, N);
    if (Math.abs(k) < 0.98) continue;
    const s = dot(sub(p.frame.o, mid), N) / k, P = add(mid, mul(ext, s));   // on the plate's middle plane
    if (Math.abs(s) > depth / 2 + p.profile.t) continue;
    const d = sub(P, p.frame.o), x = dot(d, p.frame.x), v = dot(d, p.frame.v), u = dot(d, p.frame.u);
    if (web ? !inside(p.profile.outline, x, v) : x < 0 || x > p.length || Math.abs(u) > p.profile.width / 2) continue;
    if (best && Math.abs(s) >= best.s) continue;
    const m = sub(P, F.o);
    best = { s: Math.abs(s), part: p, face: web ? 'web' : /\.top$/.test(p.id) ? 'top' : 'bottom', x: dot(m, F.x), y: web ? dot(m, F.v) : dot(m, F.u) };
  }
  return best;
}

/** The round holes that lie wholly inside a slot of the same face: some programs cut the bolt's hole as well as the slot. */
export function inSlots(holes) {
  return holes.filter((h) => !h.sl && holes.some((s) => {
    if (!s.sl || s.face !== h.face) return false;
    const a = (s.sa || 0) * Math.PI / 180, dx = h.x - s.x, dy = h.y - s.y;
    const u = dx * Math.cos(a) + dy * Math.sin(a), v = -dx * Math.sin(a) + dy * Math.cos(a);
    return Math.hypot(Math.max(0, Math.abs(u) - (s.sl - s.d) / 2), v) + h.d / 2 <= s.d / 2 + 0.05;
  }));
}
