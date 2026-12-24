/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * builtup.js — the built-up (welded I) member: tapered or constant segments joined at splice points. DOM-free.
 * The same rules as the engine (engine/sections/builtup.py); tests: tests/bin/test-manafe3-builtup.mjs.
 *
 * A member with `bu` is built up:   member.bu = { segments: [segment, …] }
 *   segment = { length, hwStart, hwEnd, tw, top: { b, t }, bot: { b, t }, grade, straight }
 *   hw = the WEB PLATE depth (what the web is cut to); overall d = hw + top.t + bot.t (user decision 2026-11-05)
 *   only the web depth varies inside a segment, linearly; a change of plates is a new segment
 *   straight = which flange lies on the member's line: 'top' → the +v flange's outer face is on the line and the section
 *     hangs towards −v (a rafter: the roof line; a column turned so −v points into the building: its outer face);
 *     'bottom' → the −v flange's outer face is on the line; 'centre' → the web is centred on the line, both flanges slope
 *   the LAST segment's length is whatever remains of the member's line, so moving an end never breaks the member
 *   at every splice the two segments have the same web depth and the same top and bottom flange widths (user decision
 *   2026-11-05; thicknesses may change); shop minimums web 6 mm, flange 8 mm
 *   joint (optional) = the segment's START boundary: absent = a field splice (a new shipping piece); 'shop' = shop-welded
 *     to the segment before it (open item 17, the apex haunch: one shipping piece, no end plate; one top flange plate
 *     across it, so the same top flange thickness, grade and straight flange); never on the first segment
 *
 *   cleanBuiltUp(bu, L) → cleaned copy (last length = the remainder) or throws a plain message naming the segment/splice
 *   buMark(bu) → 'BU 300-800x8 250x12/250x12' (the member's profile text)
 *   segmentPlates(bu, L) → [{ index, x0, x1, web, top, bot }] in the member's local axes (x along the line from its
 *     start, v as geom.js frame(), mm):
 *       web: { t, outline: [[x, v] ×4] }  the trapezoid in the web's plane, counter-clockwise
 *       top / bot: { b, t, a: [x, v], c: [x, v], length }  the flange's mid-thickness line from x0 to x1 (square to the
 *         member at both ends) and its length along that line
 *   plateWeights(bu, L) → per segment { web, top, bot, total } kg, gross (outline area × t × 7850; holes not deducted)
 *
 * Knee detail from the engine's connection parts (F2 batch 1, user decisions K1 (a) / K2 (b) 2026-12-06), both optional:
 *   bu.top  = { step, ext, drop }   the LAST segment of a straight-top member (a frame column): from v = −step inwards the
 *             web and the bottom (inner) flange run on, along their own lines, to the end face moved ext further
 *             (x = end + ext + k·v); from v = 0 to −step the web and the top (outer) flange stop drop short (x = end − drop
 *             + k·v), under the outer cap; the web outline gets the step's two corners
 *   bu.trim = { a, k }   the FIRST segment starts at the face x = a + k·v (the rafter cut back to the end plate); its lines
 *             (flanges, web edges) stay the lines the untrimmed member has, so the haunch is not moved
 * Ridge and splice end plates (F2 batch 2 (2), option (a), user 2026-12-16), both optional, from the engine's rafter_trims:
 *   bu.gaps = [{ x, a, b }]   at the field splice x (a segment boundary): the segment before it ends a short (square), the one
 *             after it starts b later - room for the two end plates
 *   bu.trimEnd = { by }      the LAST segment ends on its end cut moved back by `by` along the member (x = L − by + kEnd·v):
 *             the plumb ridge face moved back by the plate's thickness
 *             with `k` (a cut read from an IFC): the face is x = L − by + k·v and the last segment's lines stay as they are,
 *             as bu.trim does at the start
 * bu.fileSizes = true: the sizes were read from another program's file (ifc-solids.js), so the shop minimums are not applied, a shop
 *             joint may change the straight flange's thickness (the flange plates and the webs are then butt-welded there)
 *             and the grade may be any text; every other rule stays
 */

export const MIN_WEB_T = 6;
export const MIN_FLANGE_T = 8;
export const GRADES = ['S275', 'S355', 'A572 Gr 50', 'St 37', 'St 44', 'St 52'];
export const STRAIGHT = ['top', 'bottom', 'centre'];
export const STEEL_DENSITY = 7850;   // kg/m³
const TOL = 1e-6;
const MAX_SEGMENTS = 20;

const fmt = (v) => String(Number(Number(v).toFixed(2)));

function plate(o, which, label, asRead) {
  const b = Number(o?.b), t = Number(o?.t);
  if (!(b > 0 && b <= 2000)) throw new Error(`${label}: ${which} flange width must be 0 to 2000 mm`);
  if (!(t > 0 && t <= 200)) throw new Error(`${label}: ${which} flange thickness must be 0 to 200 mm`);
  if (t < MIN_FLANGE_T && !asRead) throw new Error(`${label}: ${which} flange ${fmt(t)} mm is under the shop minimum ${MIN_FLANGE_T} mm`);
  return { b, t };
}

/** A checked copy of a built-up section for a member line of length L (mm). Throws a plain message. */
export function cleanBuiltUp(bu, L) {
  const rows = bu?.segments, asRead = bu?.fileSizes === true;
  if (!Array.isArray(rows) || !rows.length) throw new Error('A built-up member needs at least one segment');
  if (rows.length > MAX_SEGMENTS) throw new Error(`A built-up member has at most ${MAX_SEGMENTS} segments`);
  const segs = rows.map((s, i) => {
    const label = `Segment ${i + 1}`;
    const n = (k) => Number(s?.[k]);
    const hwStart = n('hwStart'), hwEnd = n('hwEnd'), tw = n('tw');
    for (const [k, v] of [['web depth at the start', hwStart], ['web depth at the end', hwEnd]]) if (!(v > 0 && v <= 5000)) throw new Error(`${label}: ${k} must be 0 to 5000 mm`);
    if (!(tw > 0 && tw <= 100)) throw new Error(`${label}: web thickness must be 0 to 100 mm`);
    if (tw < MIN_WEB_T && !asRead) throw new Error(`${label}: web ${fmt(tw)} mm is under the shop minimum ${MIN_WEB_T} mm`);
    const top = plate(s?.top, 'top', label, asRead), bot = plate(s?.bot, 'bottom', label, asRead);
    if (top.b <= tw || bot.b <= tw) throw new Error(`${label}: the flanges must be wider than the web`);
    const grade = asRead ? String(s?.grade ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 30) || 'S355' : String(s?.grade ?? 'S355');
    if (!asRead && !GRADES.includes(grade)) throw new Error(`${label}: grade ${grade} is not one of ${GRADES.join(', ')}`);
    const straight = String(s?.straight ?? 'top');
    if (!STRAIGHT.includes(straight)) throw new Error(`${label}: the straight flange must be top, bottom or centre`);
    const length = n('length');
    if (i < rows.length - 1 && !(length > 0)) throw new Error(`${label}: length must be more than 0 mm`);
    const joint = s?.joint == null || s.joint === 'splice' ? null : String(s.joint);
    if (joint && joint !== 'shop') throw new Error(`${label}: the joint must be splice or shop`);
    if (joint && i === 0) throw new Error(`${label}: the first segment has no joint at its start`);
    return { length, hwStart, hwEnd, tw, top, bot, grade, straight, ...(joint ? { joint } : {}) };
  });
  const before = segs.slice(0, -1).reduce((a, s) => a + s.length, 0);
  const last = L - before;
  if (!(last >= 1)) throw new Error(`The segments before the last add up to ${fmt(before)} mm; the member is only ${fmt(L)} mm long`);
  segs[segs.length - 1].length = last;
  for (let i = 0; i + 1 < segs.length; i++) {
    const a = segs[i], b = segs[i + 1], where = `Splice ${i + 1} (segment ${i + 1} | segment ${i + 2})`;
    if (Math.abs(a.hwEnd - b.hwStart) > TOL) throw new Error(`${where}: web depths differ (${fmt(a.hwEnd)} | ${fmt(b.hwStart)} mm); a splice joins equal webs`);
    if (Math.abs(a.top.b - b.top.b) > TOL) throw new Error(`${where}: top flange widths differ (${fmt(a.top.b)} | ${fmt(b.top.b)} mm)`);
    if (Math.abs(a.bot.b - b.bot.b) > TOL) throw new Error(`${where}: bottom flange widths differ (${fmt(a.bot.b)} | ${fmt(b.bot.b)} mm)`);
    if (b.joint === 'shop' && ((!asRead && Math.abs(a.top.t - b.top.t) > TOL) || a.grade !== b.grade || a.straight !== b.straight)) throw new Error(`Shop joint ${i + 1} (segment ${i + 1} | segment ${i + 2}): one top flange plate runs across it, so the top flange thickness, grade and straight flange must be the same`);
  }
  // member end cuts: the end face is x = end + k·v (k = 0 square; a rafter's plumb cut k = the roof slope); endU: the end
  // face also slopes ACROSS the flanges, x = end + endU·u (a wind column's top under a sloping rafter)
  const cuts = { start: Number(bu.cuts?.start ?? 0), end: Number(bu.cuts?.end ?? 0), endU: Number(bu.cuts?.endU ?? 0) };
  for (const e of ['start', 'end', 'endU']) if (!(Math.abs(cuts[e]) <= 2)) throw new Error(`The ${e} cut must be a slope from −2 to 2 (0 = square)`);
  if (cuts.endU && Math.abs(cuts.endU) * Math.max(segs[segs.length - 1].top.b, segs[segs.length - 1].bot.b) / 2 >= segs[segs.length - 1].length) throw new Error('The end cut across the flanges is too steep for the last segment');
  const s0 = segs[0], sN = segs[segs.length - 1];
  const vs = (s, hw) => Object.values(levels(s, hw));
  const reach = (s, hw, k) => Math.max(...vs(s, hw).map((v) => Math.abs(k * v)));
  if (segs.length === 1 ? reach(s0, s0.hwStart, cuts.start) + reach(s0, s0.hwEnd, cuts.end) >= s0.length
    : reach(s0, s0.hwStart, cuts.start) >= s0.length || reach(sN, sN.hwEnd, cuts.end) >= sN.length) throw new Error('The end cuts are too steep for the end segments');
  if (!cuts.endU) delete cuts.endU;
  const out = cuts.start || cuts.end || cuts.endU ? { segments: segs, cuts } : { segments: segs };
  if (asRead) out.fileSizes = true;
  // F2 batch 1: the knee detail (header)
  const num = (v, lo, hi, what) => { const x = Number(v); if (!(Number.isFinite(x) && x >= lo && x <= hi)) throw new Error(`${what} must be ${lo} to ${hi}`); return x; };
  if (bu.top != null) {
    if (sN.straight !== 'top' || cuts.endU) throw new Error('A stepped top needs a straight top flange and no cut across the flanges');
    const top = { step: num(bu.top.step, 1, 1000, 'The step of the column top'), ext: num(bu.top.ext, 0, 1000, 'The extension of the column top'), drop: num(bu.top.drop, 0, 200, 'The drop of the outer part') };
    if (top.step <= sN.top.t || top.step >= sN.top.t + Math.min(sN.hwStart, sN.hwEnd)) throw new Error('The step of the column top must lie on the web');
    out.top = top;
  }
  if (bu.trim != null) out.trim = { a: num(bu.trim.a, -1000, 1000, 'The start trim'), k: num(bu.trim.k, -2, 2, 'The start trim slope') };
  // F2 batch 2 (2): the end plate room at field splices and at the ridge (header)
  if (bu.gaps != null) {
    if (!Array.isArray(bu.gaps)) throw new Error('The splice gaps must be a list');
    const bounds = []; let xb = 0;
    for (const sg of segs.slice(0, -1)) { xb += sg.length; bounds.push(xb); }
    out.gaps = bu.gaps.map((g) => {
      const x = num(g.x, 0, 1e6, 'A splice gap position'), a = num(g.a, 0, 200, 'A splice gap'), b = num(g.b, 0, 200, 'A splice gap');
      if (!bounds.some((q) => Math.abs(q - x) < 1e-3)) throw new Error('A splice gap must sit on a segment boundary');
      return { x, a, b };
    });
    if (!out.gaps.length) delete out.gaps;
  }
  if (bu.trimEnd != null) out.trimEnd = { by: num(bu.trimEnd.by, 0, 200, 'The end trim'), ...(bu.trimEnd.k != null ? { k: num(bu.trimEnd.k, -2, 2, 'The end trim slope') } : {}) };
  return out;
}

/** The member's profile text, from its first and deepest dimensions: 'BU 300-800x8 250x12/250x12' (+ ' +n' segments). */
export function buMark(bu) {
  const s = bu.segments[0];
  const lo = Math.min(...bu.segments.flatMap((x) => [x.hwStart, x.hwEnd])), hi = Math.max(...bu.segments.flatMap((x) => [x.hwStart, x.hwEnd]));
  const depth = lo === hi ? fmt(lo) : fmt(lo) + '-' + fmt(hi);
  const more = bu.segments.length > 1 ? ' +' + (bu.segments.length - 1) : '';
  return `BU ${depth}x${fmt(s.tw)} ${fmt(s.top.b)}x${fmt(s.top.t)}/${fmt(s.bot.b)}x${fmt(s.bot.t)}${more}`.slice(0, 40);
}

/** v of the top flange's outer face, the web's top and bottom edges and the bottom flange's outer face at web depth hw. */
function levels(seg, hw) {
  const tt = seg.top.t, tb = seg.bot.t;
  if (seg.straight === 'top') return { topOut: 0, webTop: -tt, webBot: -tt - hw, botOut: -tt - hw - tb };
  if (seg.straight === 'bottom') return { botOut: 0, webBot: tb, webTop: tb + hw, topOut: tb + hw + tt };
  return { webTop: hw / 2, webBot: -hw / 2, topOut: hw / 2 + tt, botOut: -hw / 2 - tb };
}

/** The plates of each segment in the member's local axes (see the header). bu: a cleanBuiltUp result. */
export function segmentPlates(bu, L) {
  const c = cleanBuiltUp(bu, L);
  const out = [];
  const n = c.segments.length, ks = c.cuts?.start || 0, ke = c.cuts?.end || 0;
  let x0 = 0;
  c.segments.forEach((s, index) => {
    const x1 = x0 + s.length;
    const gapAt = (x) => (c.gaps || []).find((g) => Math.abs(g.x - x) < 1e-3);   // F2 batch 2 (2): the end plate room
    const g0 = index > 0 ? gapAt(x0) : null, g1 = index < n - 1 ? gapAt(x1) : null, by = index === n - 1 && c.trimEnd ? c.trimEnd.by : 0, kEnd = index === n - 1 ? c.trimEnd?.k : undefined;
    const at0 = (v) => (index === 0 ? x0 + ks * v : x0), at1 = (v) => (index === n - 1 ? x1 + ke * v : x1);   // member end cuts; splices square
    const a = levels(s, s.hwStart), b = levels(s, s.hwEnd);
    // F2 batch 1 (header): a line from its untrimmed start to its untrimmed end, ended on a face x = x0' + k v instead
    const onFace = (P, Q, xf, k) => { const dx = Q[0] - P[0], dv = Q[1] - P[1], u = (xf + k * P[1] - P[0]) / (dx - k * dv); return [P[0] + u * dx, P[1] + u * dv]; };
    const trim = index === 0 && c.trim, top = index === n - 1 && c.top;
    const ends = (v0, v1, inner) => {   // the start and end points of a line at v0 (start) … v1 (end)
      const P = [at0(v0), v0], Q = [at1(v1), v1];
      // F2 batch 2 (2): a gap or the ridge trim ends the untrimmed line on the moved face (a tapered flange keeps its line)
      const A = trim ? onFace(P, Q, c.trim.a, c.trim.k) : g0 ? onFace(P, Q, x0 + g0.b, 0) : P;
      const B = top ? onFace(P, Q, x1 + (inner ? c.top.ext : -c.top.drop), ke) : g1 ? onFace(P, Q, x1 - g1.a, 0) : kEnd !== undefined ? onFace(P, Q, x1 - by, kEnd) : by ? onFace(P, Q, x1 - by, ke) : Q;
      return [A, B];
    };
    const flange = (o, side) => {
      const mid = (lv) => (side === 'top' ? lv.topOut - o.t / 2 : lv.botOut + o.t / 2);
      const [A, C] = ends(mid(a), mid(b), side === 'bot');
      const f = { b: o.b, t: o.t, a: A, c: C, length: Math.hypot(C[0] - A[0], C[1] - A[1]) };
      // a cut across the flanges at the member end: the flange is a trapezoid in its own plane (x along it, w across)
      const kU = index === n - 1 ? c.cuts?.endU || 0 : 0;
      if (kU) f.outlineW = [[0, -o.b / 2], [f.length - kU * o.b / 2, -o.b / 2], [f.length + kU * o.b / 2, o.b / 2], [0, o.b / 2]];
      return f;
    };
    out.push({
      index, x0, x1, grade: s.grade, straight: s.straight, hwStart: s.hwStart, hwEnd: s.hwEnd, joint: s.joint || null,
      web: { t: s.tw, outline: (() => {
        const [p0, p1] = ends(a.webBot, b.webBot, true), [p3, p2] = ends(a.webTop, b.webTop, false);
        const st = top ? [[x1 + c.top.ext + ke * -c.top.step, -c.top.step], [x1 - c.top.drop + ke * -c.top.step, -c.top.step]] : [];   // the step's corners
        return [p0, p1, ...st, p2, p3];
      })() },
      top: flange(s.top, 'top'), bot: flange(s.bot, 'bot'),
    });
    x0 = x1;
  });
  return out;
}

/** Area of a polygon [[x, y], …] (shoelace, absolute). */
export function polygonArea(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) { const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length]; s += x1 * y2 - x2 * y1; }
  return Math.abs(s) / 2;
}

/** Gross plate weights per segment, kg (outline area × thickness × 7850; holes not deducted). */
export function plateWeights(bu, L) {
  const kg = (mm3) => mm3 * 1e-9 * STEEL_DENSITY;
  return segmentPlates(bu, L).map((p) => {
    const web = kg(polygonArea(p.web.outline) * p.web.t);
    const fl = (f) => kg((f.outlineW ? polygonArea(f.outlineW) : f.b * f.length) * f.t);   // a trapezoid flange by its outline
    const top = fl(p.top), bot = fl(p.bot);
    return { index: p.index, web, top, bot, total: web + top + bot };
  });
}
