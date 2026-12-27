/* SPDX-License-Identifier: Apache-2.0 */
/**
 * drawings.js — general-arrangement (GA) and assembly drawings made from the built model, as display
 * lists for pdf.js (one landscape sheet each, mm, y up) and the in-page preview. No DOM.
 *
 *   drawingSet(state, built, marks, { date, paper }) → { sheets: [sheet], ref, paper }
 *   paper: a key of paper.js PAPERS (A4–A1, ANSI B–D; default A3, 0.4 D3). Every position on a sheet comes from its
 *   size: GA views fit the drawing area left by the frame and the title block band; assembly drawings grow their view
 *   rooms with the sheet's height (paper.k) and keep the dimension gaps and text sizes as they are, so a bigger sheet
 *   draws at a larger standard scale. The part list's columns are as wide as their contents.
 *   sheet = { id, kind: 'plan'|'elevation'|'anchor'|'field'|'assembly', number, title, w, h, items, dims, labels, scale }
 *   The anchor bolt plan (0.4 D18) comes after the GA plans and elevations when the model has base plates.
 *
 * Nothing here is stored: the set is made again from the model every time it is asked for, and each
 * title block carries the model ref (CRC-32 of the saved model text), so a print can be matched to
 * the model it came from.
 *
 * GA plans: one per level that has something on it, looking down; the view takes in everything from
 * halfway to the level below (at most 1 m) to halfway to the level above (at most 1 m). Members whose
 * axis runs into the view (columns in plan, beams crossing an elevation) are drawn as their real
 * section outline (the profile symbol); the others as their outline at scale (the box of their section
 * swept along their length) with a chain center line; sloped members in plan as a dashed line over
 * their full length on the level they reach. Footings dashed. Grid lines with bubbles, overall and
 * chained grid dimensions, assembly marks with the profile (GA drawings label the erection mark).
 * GA elevations: one per grid line that has something within 1 m of it, looking at the line (lettered
 * grids from the −y side, numbered grids from the +x side); level lines with their elevations, chained
 * level heights, crossing grid bubbles and dimensions.
 * Assembly drawings: one per assembly mark: the main part (front view at the web, top view, end views
 * where plates are fixed), its attached plates and their holes, chained dimensions to holes and plate
 * edges from the assembly's start, hole heights and plate hole positions, part list, loose bolts, welds.
 * Scales come from SCALES (ISO 5455 recommended reduction scales 1:2, 1:5, 1:10 × 10ⁿ, plus 1:25 and
 * 1:250, which building drawings also use): the largest that fits. A long thin assembly may get a
 * larger scale across its depth than along its length; the view title then says both.
 * Weld symbols (0.4 D8): AWS A2.4 fillet symbols in each assembly's front view — an arrow to the joint, a reference line,
 * the fillet triangle on the arrow side (below the line, its upright leg on the left), the size to its left and an
 * all-around circle where the weld runs all round; sheet.welds lists them ({ x, y, size, allAround }) for the tests.
 * Not drawn: hidden-line removal (outlines overlap), bolts (listed, their holes drawn).
 */
import { textWidth } from './pdf.js';
import { toWorld, toLocal, dot, add, sub, mul, len, endX } from './geom.js';
import { faceThickness, getProfile } from './profiles.js';
import { stairGeometry } from './stair.js';   // 0.10 SU.1814c: the stair sheet reads the generator's layout
import { crc32 } from './zip.js';
import { cloudBase } from './issues.js';
import { paperOf, DEFAULT_PAPER } from './paper.js';
import { t } from './i18n.js';
import { webSpan, buStations, endWindows, inWindow, clipSeg, weldPlace, wholeWeb, alongPiece } from './manafe3/bu-sheet.js';   // Manafe3 (F3)
import { buildingOfMember } from './manafe3/peb-building.js';   // Manafe3 (F3)
import { weldNotes, otherWelds } from './manafe3/welds.js';   // Manafe3 (F2 weld rows)
import { f1SheetNotes, f1AsmNotes } from './manafe3/f1-outputs.js';   // Manafe3 (F1 step 6): the first GA sheet's notes; (F1 follow-up) an assembly sheet's flags
import { boltSheet, anchorPlan, slotLine, slotWay } from './manafe3/bolt-sheet.js';   // Manafe3 (IFC fabrication data)
import { fitSheet, plateSheets, sizeOf, corners as cutCorners, drawAngles } from './manafe3/fab-sheet.js';   // Manafe3 (imported buildings): the shop floor's sheets
import { notesSheet } from './manafe3/notes-sheet.js';   // Manafe3 (IFC fabrication data): the general notes
import { fixLines } from './manafe3/complete.js';   // Manafe3 (complete.js)
import { assumedSheet, proposalSheet } from './manafe3/complete-sheet.js';   // Manafe3 (complete.js)
import { isoView, isoLines } from './manafe3/iso.js';   // Manafe3 (imported buildings): the 3D views
import { fieldTypes } from './field-details.js';
import { viewOf } from './solidview.js';
import { worldCorners, worldLoops } from './plate.js';   // FX.852
import { paintArea } from './report.js';
import { assemblyNotes } from './prep-draw.js';   // FX.1153 / FX.1154
import { elevDepthOf } from './elevdepth.js';   // DC.132: the depth of an elevation, each side of its grid line

/** The sheet being drawn on (drawingSet sets it for one set, then puts A3 back). */
export const SHEET = { w: 420, h: 297, key: 'A3', k: 1 };
export const SCALES = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000];
/** The largest standard scale (smallest denominator) at which `size` model mm fits in `room` paper mm. */
export const pickScale = (size, room) => SCALES.find((n) => size / n <= room) || SCALES[SCALES.length - 1];
const ratio = (n) => '1:' + n;
const fmt = (v) => String(Math.round(v));
const PLAN_BAND = 1000;   // an elevation's depth is a setting now (elevdepth.js, DC.132)
let AREA = { x0: 15, x1: 405, y0: 58, y1: 270 };        // drawing area above the title block band
let FIXED = null;   // Manafe3 (complete.js): assembly ids → what was completed on their pieces, for their sheets
let F1NOTES = null;   // Manafe3 (changed file, MANAFE3-CHANGES.md; F1 step 6): the first GA sheet's notes (manafe3/f1-outputs.js)
const F1NOTES_W = 135, F1WRAP = 62;                       // mm of the sheet kept for them; characters per line
/**
 * Manafe3 (changed file, field fixes 18, 19, 24): the drawing set's settings, kept in the model (state.m3drawings) and
 * passed as drawingSet(…, { m3 }); without them every sheet is as upstream draws it.
 *   text / line   scale every text height / line weight;  dimText  dimension figures' height (mm on paper)
 *   hideMarks     no member / part marks on GA plans;  gaPaper  the GA sheets' paper (default A1; assembly sheets keep the
 *                 set's); sheets { [sheet id]: { paper, scale, number } } per-sheet paper, scale (1:n; else the largest that fits)
 *                 and drawing number;  title { client, project, job, revision, status } the title block's own fields
 */
export const STATUSES = ['For approval', 'For construction', 'For fabrication', 'As built'];
export const DRAWING_DEFAULTS = Object.freeze({ text: 1, dimText: 2.2, line: 1, hideMarks: false, gaPaper: 'A1', sheets: {}, title: { client: '', project: '', job: '', revision: '', status: 'For approval' } });
const UPSTREAM = { text: 1, dimText: 2.2, line: 1, hideMarks: false, gaPaper: null, sheets: {}, title: null };
let OPT = UPSTREAM, CUR = null;                          // the settings in force, the sheet being drawn
/** A checked copy of drawing settings (untrusted: from the model). */
export function cleanDrawingSettings(o = {}) {
  const n = (v, lo, hi, d) => { const x = Number(v); return Number.isFinite(x) && x >= lo && x <= hi ? x : d; };
  const str = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
  const ti = o.title || {};
  const sheets = {};
  for (const [id, s] of Object.entries(o.sheets || {}).slice(0, 2000)) {
    const e = {};
    if (s?.paper && paperOf(s.paper).key === s.paper) e.paper = s.paper;
    if (SCALES.includes(Number(s?.scale))) e.scale = Number(s.scale);
    if (s?.number) e.number = str(s.number, 30);
    if (Object.keys(e).length) sheets[str(id, 120)] = e;
  }
  return { text: n(o.text, 0.5, 3, 1), dimText: n(o.dimText, 1, 10, 2.2), line: n(o.line, 0.5, 3, 1), hideMarks: !!o.hideMarks,
    gaPaper: o.gaPaper && paperOf(o.gaPaper).key === o.gaPaper ? o.gaPaper : DRAWING_DEFAULTS.gaPaper, sheets,
    title: { client: str(ti.client, 60), project: str(ti.project, 60), job: str(ti.job, 30), revision: str(ti.revision, 10), status: STATUSES.includes(ti.status) ? ti.status : 'For approval' } };
}
function usePaper(key) {
  const p = paperOf(key);
  Object.assign(SHEET, { w: p.w, h: p.h, key: p.key, k: p.k });
  AREA = { x0: 15, x1: p.w - 15, y0: OPT.title ? 75 : 58, y1: p.h - 27 };   // Manafe3: a taller title block with the job's fields
}

const STYLE = {
  outline: { w: 0.35 }, thick: { w: 0.5 }, thin: { w: 0.18 },
  hidden: { w: 0.18, dash: [1.5, 1] }, center: { w: 0.13, dash: [4, 1, 0.6, 1] },
  grid: { w: 0.18, dash: [8, 1.5, 1, 1.5] }, footing: { w: 0.18, dash: [2, 1.2] }, level: { w: 0.18, dash: [5, 1.5] },
};

/** A display-list builder with dimensions. */
function sheetBuilder() {
  const items = [], dims = [], labels = [], regions = [];
  const S = {
    items, dims, labels, regions,
    /** Where a part or footing is drawn (paper points), for revision clouds (0.4 D19). key 'part:<id>' / 'footing:<id>'. */
    region(key, pts) {
      if (!pts.length) return;
      const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
      regions.push({ key, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) });
    },
    P(pts, o = {}) { if (pts.length >= 2) items.push({ k: 'path', pts, w: (o.w ?? 0.35) * OPT.line, dash: o.dash || null, closed: !!o.closed, fill: !!o.fill }); },   // Manafe3: × line weight
    T(s, x, y, h = 2.5, o = {}) { items.push({ k: 'text', s: String(s), x, y, h: o.dim ? OPT.dimText : h * OPT.text, align: o.align || 'left', rot: o.rot || 0, bold: !!o.bold }); },   // Manafe3: text / dimension height
    C(c, r, o = {}) { items.push({ k: 'circle', c, r, w: (o.w ?? 0.3) * OPT.line, dash: o.dash || null, fill: !!o.fill }); },
    rect(x0, y0, x1, y1, o = {}) { S.P([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], { ...o, closed: true }); },
    /** Horizontal dimension from paper x1 to x2, dimension line at paper y, extension lines from `from`. */
    dimH(x1, x2, y, from, value, view, out = 0, avoid = null) {
      const sg = y < from ? -1 : 1;
      S.P([[x1, from], [x1, y + sg * 1.5]], STYLE.thin); S.P([[x2, from], [x2, y + sg * 1.5]], STYLE.thin);
      S.P([[x1, y], [x2, y]], STYLE.thin);
      for (const x of [x1, x2]) S.P([[x - 0.9, y - 0.9], [x + 0.9, y + 0.9]], { w: 0.35 });
      const label = fmt(value), tw = textWidth(label, OPT.dimText), fits = Math.abs(x2 - x1) >= tw + 1;
      // too short for its figure: the figure goes outside the end nearer the chain's end
      const tx = fits || !out ? (x1 + x2) / 2 : out < 0 ? Math.min(x1, x2) - tw / 2 - 1.2 : Math.max(x1, x2) + tw / 2 + 1.2;
      let ty = y + (fits || out ? 0.8 : -3.2);
      // in a chain, a figure that would sit on the one before steps away from the drawing (small sheets, close holes)
      if (avoid) { for (let i = 0; i < 3 && avoid.some((b) => overlap(b, textBox(label, tx, ty, OPT.dimText, { align: 'center' }))); i++) ty += sg * (OPT.dimText + 0.6); avoid.push(textBox(label, tx, ty, OPT.dimText, { align: 'center' })); }
      S.T(label, tx, ty, 2.2, { align: 'center', dim: true });
      dims.push({ dir: 'h', value: Math.round(value), view });
    },
    dimV(y1, y2, x, from, value, view, out = 0, avoid = null) {
      const sg = x < from ? -1 : 1;
      S.P([[from, y1], [x + sg * 1.5, y1]], STYLE.thin); S.P([[from, y2], [x + sg * 1.5, y2]], STYLE.thin);
      S.P([[x, y1], [x, y2]], STYLE.thin);
      for (const y of [y1, y2]) S.P([[x - 0.9, y - 0.9], [x + 0.9, y + 0.9]], { w: 0.35 });
      const label = fmt(value), tw = textWidth(label, OPT.dimText), fits = Math.abs(y2 - y1) >= tw + 1;
      const ty = fits || !out ? (y1 + y2) / 2 : out < 0 ? Math.min(y1, y2) - tw / 2 - 1.2 : Math.max(y1, y2) + tw / 2 + 1.2;
      let tx = x - 0.8;
      const o = { align: 'center', rot: Math.PI / 2 };
      if (avoid) { for (let i = 0; i < 3 && avoid.some((b) => overlap(b, textBox(label, tx, ty, OPT.dimText, o))); i++) tx += sg * (OPT.dimText + 0.6); avoid.push(textBox(label, tx, ty, OPT.dimText, o)); }
      S.T(label, tx, ty, 2.2, { ...o, dim: true });
      dims.push({ dir: 'v', value: Math.round(value), view });
    },
    /** A chain of horizontal dimensions through model positions `vals` (sorted), mapped by `X`, plus the overall. */
    chainH(vals, X, y, from, step, view) {
      if (vals.length < 2) return;
      const mid = (vals[0] + vals[vals.length - 1]) / 2;
      const avoid = [];
      if (vals.length > 2) for (let i = 1; i < vals.length; i++) S.dimH(X(vals[i - 1]), X(vals[i]), y, from, vals[i] - vals[i - 1], view, (vals[i - 1] + vals[i]) / 2 < mid ? -1 : 1, avoid);
      S.dimH(X(vals[0]), X(vals[vals.length - 1]), vals.length > 2 ? y + step : y, from, vals[vals.length - 1] - vals[0], view);
    },
    chainV(vals, Y, x, from, step, view) {
      if (vals.length < 2) return;
      const mid = (vals[0] + vals[vals.length - 1]) / 2;
      const avoid = [];
      if (vals.length > 2) for (let i = 1; i < vals.length; i++) S.dimV(Y(vals[i - 1]), Y(vals[i]), x, from, vals[i] - vals[i - 1], view, (vals[i - 1] + vals[i]) / 2 < mid ? -1 : 1, avoid);
      S.dimV(Y(vals[0]), Y(vals[vals.length - 1]), vals.length > 2 ? x + step : x, from, vals[vals.length - 1] - vals[0], view);
    },
    label(s, x, y, h = 2.2, o = {}) { S.T(s, x, y, h, o); labels.push(s); S.taken.push(textBox(s, x, y, h, o)); },
    /**
     * Places a label at the first candidate [x, y, o] clear of the labels placed before and of the lines drawn. With none,
     * and `at` (points of what it names), it goes to the nearest clear place with a leader line to one of them: within LEADER_NEAR,
     * or within LEADER_MAX when every candidate is on another label. Else the first candidate clear of labels, or the first.
     */
    labelFree(s, cands, h = 2.2, at = null) {
      const clear = (b) => !S.taken.some((t) => overlap(t, b));
      const open = cands.filter(([x, y, o]) => clear(textBox(s, x, y, h, o)));
      const free = open.find(([x, y, o]) => !linesAt(S, s, x, y, h, o));
      const led = !free && at ? leaderSpot(S, s, h, at, true, open.length ? LEADER_NEAR : LEADER_MAX) || (open.length ? null : leaderSpot(S, s, h, at, false, LEADER_MAX)) : null;
      if (led) {
        const { at: p0, end } = led;
        S.C(p0, 0.4, { w: 0.18, fill: true });
        S.P([p0, end], { w: 0.18 });
        S.label(s, led.x, led.y, h, led.o);
        // later labels keep off the leader too
        const n = Math.ceil(led.r / 3), k = (i) => [p0[0] + (end[0] - p0[0]) * i / n, p0[1] + (end[1] - p0[1]) * i / n];
        for (let i = 0; i < n; i++) { const [p, q] = [k(i), k(i + 1)]; S.taken.push({ x0: Math.min(p[0], q[0]), x1: Math.max(p[0], q[0]), y0: Math.min(p[1], q[1]), y1: Math.max(p[1], q[1]) }); }
        return;
      }
      const [x, y, o] = free || open[0] || cands[0];
      S.label(s, x, y, h, o);
    },
    /**
     * The marks of what stands at one place (paper x, top), written above y (its own top, or the member's when it stands inside it):
     * over the place, or beside it when side is −1 or 1 (a weld's arrow comes from the other side); further off where that spot is
     * taken. Away from its place a mark gets a leader line.
     */
    marksAt(marks, { x, top, y = top, side = 0 }, h = 2.2, o = {}) {
      const s = marks.join(', '), opt = { align: 'center', ...o }, w = textWidth(s, h, opt.bold), x0 = x + side * (w / 2 + 1);
      const ats = [0, 1, 2, 3, 4].flatMap((i) => [0, 4, -4, 8, -8, 12, -12].map((dx) => [x0 + dx, y + 2 + i * (h + 1.4)]));
      const [lx, ly] = ats.find((p) => S.open(textBox(s, p[0], p[1], h, opt))) || ats[0];
      if (lx !== x0 || ly > top + 2.1) {
        const u = ly - 0.6, at = Math.min(Math.max(x, lx - w / 2), lx + w / 2);
        S.P([[x, top], [at, u]], { w: 0.18 });
        S.P([[lx - w / 2, u], [lx + w / 2, u]], { w: 0.18 });
      }
      S.T(s, lx, ly, h, opt);
      labels.push(...marks);
      S.taken.push(textBox(s, lx, ly, h, opt));
    },
    /** Is this box on the sheet, under its heading, and off everything placed before? */
    open: (b) => onSheet(b) && !S.taken.some((t) => overlap(t, b)),
    taken: [],
    welds: [],
    /** An AWS fillet weld symbol with its arrow at tip (paper mm); dir 1 = the reference line runs right, −1 left, the other way or higher where that spot is taken. */
    weldSymbol(tip, size, { allAround = false, dir: want = 1, both = false, site = false, cjp = false } = {}) {   // Manafe3 (F2 weld rows): + both sides, a field weld, a groove weld (CJP in the tail), a blank size
      const box = (d, up) => ({ x0: tip[0] + Math.min(d * 5, d * 19) - 0.5, x1: tip[0] + Math.max(d * 5, d * 19) + 0.5, y0: tip[1] + up - 3.2, y1: tip[1] + up + (both || site ? 4.2 : 0.5) });
      const ways = [6, 9.5, 13, 16.5, 20].flatMap((up) => [[want, up], [-want, up]]);
      const spot = (f, d, u) => ({ x0: tip[0] + d * 5 * f, x1: tip[0] + d * 5 * f, y0: tip[1] + u * f, y1: tip[1] + u * f });   // a point of the leader
      const through = (d, u) => [0.2, 0.4, 0.6, 0.8].some((f) => S.taken.some((t) => overlap(t, spot(f, d, u))));
      const open = ways.filter(([d, u]) => S.open(box(d, u)));
      const [dir, up] = open.find(([d, u]) => !through(d, u)) || open[0] || ways[0];
      const kx = tip[0] + dir * 5, ky = tip[1] + up;                     // the leader's knee = the reference line's start
      S.P([tip, [kx, ky]], { w: 0.18 });
      const a = Math.atan2(ky - tip[1], kx - tip[0]), ah = 1.6, aw = 0.55;   // a filled arrowhead at the joint
      S.P([tip, [tip[0] + ah * Math.cos(a) - aw * Math.sin(a), tip[1] + ah * Math.sin(a) + aw * Math.cos(a)], [tip[0] + ah * Math.cos(a) + aw * Math.sin(a), tip[1] + ah * Math.sin(a) - aw * Math.cos(a)]], { w: 0.18, closed: true, fill: true });
      const rx = kx + dir * 14;
      S.P([[kx, ky], [rx, ky]], { w: 0.18 });
      const t0 = Math.min(kx, rx) + 6;                                   // fillet: upright leg on the left, below the line (arrow side)
      if (cjp) S.T('CJP', t0 - 1, ky - 2.4, 2);   // Manafe3: no groove shape is given, so none is drawn (AWS A2.4: CJP says the rest)   // i18n-ignore
      else {
        S.P([[t0, ky], [t0, ky - 2.6], [t0 + 2.6, ky]], { w: 0.18, closed: true });
        S.T(size == null ? '?' : String(size), t0 - 0.8, ky - 2.4, 2, { align: 'right' });
        if (both) { S.P([[t0, ky], [t0, ky + 2.6], [t0 + 2.6, ky]], { w: 0.18, closed: true }); S.T(size == null ? '?' : String(size), t0 - 0.8, ky + 0.5, 2, { align: 'right' }); }
      }
      if (site) { S.P([[kx, ky], [kx, ky + 3.8]], { w: 0.18 }); S.P([[kx, ky + 3.8], [kx + dir * 2.2, ky + 3], [kx, ky + 2.2]], { w: 0.18, closed: true, fill: true }); }
      S.taken.push(box(dir, up));
      if (allAround) S.C([kx, ky], 1.2, { w: 0.18 });
      S.welds.push({ x: tip[0], y: tip[1], size, allAround, ...(cjp ? { cjp } : {}), ...(both ? { both } : {}), ...(site ? { site } : {}) });
    },
  };
  return S;
}

/** Paper box of a text item (axis-aligned around its turned outline), padded 0.4 mm. */
function textBox(s, x, y, h, o = {}) {
  const w = textWidth(s, h, o.bold), a = o.rot || 0, c = Math.cos(a), sn = Math.sin(a);
  const dx = o.align === 'center' ? -w / 2 : o.align === 'right' ? -w : 0;
  const pts = [[dx, -0.25 * h], [dx + w, -0.25 * h], [dx + w, h], [dx, h]].map(([u, v]) => [x + u * c - v * sn, y + u * sn + v * c]);
  return { x0: Math.min(...pts.map((p) => p[0])) - 0.4, x1: Math.max(...pts.map((p) => p[0])) + 0.4, y0: Math.min(...pts.map((p) => p[1])) - 0.4, y1: Math.max(...pts.map((p) => p[1])) + 0.4 };
}
/** Inside the frame and under the sheet's heading. */
const onSheet = (b) => b.x0 > 11 && b.x1 < SHEET.w - 11 && b.y1 < SHEET.h - 26;
const overlap = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

const LEADER_NEAR = 20, LEADER_MAX = 40;   // mm on the paper
/** True when the segment p–q meets the box. */
function crossesBox(p, q, b) {
  let t0 = 0, t1 = 1;
  for (const [v, d, lo, hi] of [[p[0], q[0] - p[0], b.x0, b.x1], [p[1], q[1] - p[1], b.y0, b.y1]]) {
    if (Math.abs(d) < 1e-9) { if (v <= lo || v >= hi) return false; continue; }
    const m = (lo - v) / d, n = (hi - v) / d;
    t0 = Math.max(t0, Math.min(m, n)); t1 = Math.min(t1, Math.max(m, n));
  }
  return t1 > t0;
}
/** True when a line or circle of the sheet runs through the letters of a label put at x, y, or within pad mm of them. */
function linesAt(S, s, x, y, h, o = {}, pad = 0) {
  // in the label's own axes, the letters alone: no descender or padding, so a label may stand close to its part
  const w = textWidth(s, h, o.bold), a = o.rot || 0, c = Math.cos(a), sn = Math.sin(a), dx = o.align === 'center' ? -w / 2 : o.align === 'right' ? -w : 0;
  const L = ([px, py]) => [(px - x) * c + (py - y) * sn, (y - py) * -c - (px - x) * sn], box = { x0: dx - pad, x1: dx + w + pad, y0: -pad, y1: 0.72 * h + pad };
  const R = w + h + pad;
  for (const it of itemsNear(S, x, y, R)) {
    if (it.k === 'circle') { const q = L(it.c), near = Math.hypot(Math.max(box.x0 - q[0], 0, q[0] - box.x1), Math.max(box.y0 - q[1], 0, q[1] - box.y1)), far = Math.hypot(Math.max(q[0] - box.x0, box.x1 - q[0]), Math.max(q[1] - box.y0, box.y1 - q[1])); if (near < it.r && far > it.r) return true; continue; }
    if (crossesBox(L(it.p), L(it.q), box)) return true;
  }
  return false;
}
const CELL = 20;   // mm
/** The line segments { p, q } and circles drawn so far whose box comes within R of x, y. They are kept by paper cells, filled as the sheet grows. */
function itemsNear(S, x, y, R) {
  const at = (v) => Math.floor(v / CELL), ix = S.index || (S.index = { done: 0, cells: new Map() });
  const put = (o, x0, y0, x1, y1) => { o.box = [x0, y0, x1, y1]; for (let i = at(x0); i <= at(x1); i++) for (let j = at(y0); j <= at(y1); j++) { const k = i + ',' + j; if (!ix.cells.has(k)) ix.cells.set(k, []); ix.cells.get(k).push(o); } };
  for (; ix.done < S.items.length; ix.done++) {
    const it = S.items[ix.done];
    if (it.k === 'circle') put({ k: 'circle', c: it.c, r: it.r }, it.c[0] - it.r, it.c[1] - it.r, it.c[0] + it.r, it.c[1] + it.r);
    else if (it.k === 'path') it.pts.forEach((p, i) => { const q = it.pts[i + 1] || (it.closed ? it.pts[0] : null); if (q) put({ k: 'line', p, q }, Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])); });
  }
  const out = new Set();
  for (let i = at(x - R); i <= at(x + R); i++) for (let j = at(y - R); j <= at(y + R); j++) for (const o of ix.cells.get(i + ',' + j) || []) if (o.box[0] <= x + R && o.box[2] >= x - R && o.box[1] <= y + R && o.box[3] >= y - R) out.add(o);
  return out;
}
/**
 * The shortest leader from one of the points `ats` to a place for a level label: the label and the leader clear of the
 * taken boxes, and with clearLines the label clear of the lines drawn. Null when there is none within reach.
 */
function leaderSpot(S, s, h, ats, clearLines, reach) {
  const far = reach + textWidth(s, h) + 2, taken = S.taken.filter((t) => ats.some((q) => t.x0 < q[0] + far && t.x1 > q[0] - far && t.y0 < q[1] + far && t.y1 > q[1] - far));
  for (let r = 5; r <= reach; r += 1.5) for (const at of ats) for (let i = 0; i < 24; i++) {
    const a = (i + 0.5) * Math.PI / 12, end = [at[0] + r * Math.cos(a), at[1] + r * Math.sin(a)], right = end[0] >= at[0];
    const x = end[0] + (right ? 0.6 : -0.6), y = end[1] - 0.36 * h, o = right ? {} : { align: 'right' }, b = textBox(s, x, y, h, o);
    if (b.x0 < AREA.x0 || b.x1 > AREA.x1 || b.y0 < AREA.y0 || b.y1 > AREA.y1 || taken.some((t) => overlap(t, b) || (crossesBox(at, end, t) && !overlap(t, { x0: at[0] - 0.01, x1: at[0] + 0.01, y0: at[1] - 0.01, y1: at[1] + 0.01 })))) continue;
    if (clearLines && linesAt(S, s, x, y, h, o, 0.7)) continue;   // the margin keeps it from fitting inside another part
    return { x, y, o, at, end, r };
  }
  return null;
}

/** Unique sorted values (within tol). */
export function uniq(vals, tol = 0.5) {
  const s = [...vals].filter(Number.isFinite).sort((a, b) => a - b), o = [];
  for (const v of s) if (!o.length || v - o[o.length - 1] > tol) o.push(v);
  return o;
}

/** Convex hull (Andrew's monotone chain), counter-clockwise. */
export function hull(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 1e-9) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 1e-9) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

/** Corners of a part's section box swept from t0 to t1 along it (world). */
/**
 * Hidden lines (0.4 D12). runsBehind(pts, closed, occluders) splits a polyline (paper points) where it passes inside any
 * occluder polygon (paper points; concave ones too): [{ pts, hidden }] in order. A point on an occluder's edge (within
 * 0.05 mm) counts as visible, so outlines that meet or share an edge stay drawn.
 */
export function runsBehind(pts, closed, occluders) {
  const segs = [];
  const n = pts.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) segs.push([pts[i], pts[(i + 1) % n]]);
  const out = [];
  const push = (a, b, hidden) => {
    const last = out[out.length - 1];
    if (last && last.hidden === hidden && Math.hypot(last.pts[last.pts.length - 1][0] - a[0], last.pts[last.pts.length - 1][1] - a[1]) < 1e-9) last.pts.push(b);
    else out.push({ pts: [a, b], hidden });
  };
  for (const [a, b] of segs) {
    const ts = [0, 1];
    for (const o of occluders) for (let k = 0; k < o.length; k++) {
      const t = segX(a, b, o[k], o[(k + 1) % o.length]);
      if (t !== null && t > 1e-9 && t < 1 - 1e-9) ts.push(t);
    }
    ts.sort((x, y) => x - y);
    for (let k = 0; k + 1 < ts.length; k++) {
      if (ts[k + 1] - ts[k] < 1e-9) continue;
      const P = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const m = P((ts[k] + ts[k + 1]) / 2);
      const hidden = occluders.some((o) => inPoly(m, o) && edgeDist(m, o) > 0.05);
      push(P(ts[k]), P(ts[k + 1]), hidden);
    }
  }
  return out;
}
function segX(a, b, c, d) {
  const r = [b[0] - a[0], b[1] - a[1]], q = [d[0] - c[0], d[1] - c[1]];
  const den = r[0] * q[1] - r[1] * q[0];
  if (Math.abs(den) < 1e-12) return null;
  const t = ((c[0] - a[0]) * q[1] - (c[1] - a[1]) * q[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
  return u >= -1e-9 && u <= 1 + 1e-9 ? t : null;
}
function inPoly(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
function edgeDist(p, poly) {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], ab = [b[0] - a[0], b[1] - a[1]], L2 = ab[0] * ab[0] + ab[1] * ab[1];
    const k = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / L2)) : 0;
    best = Math.min(best, Math.hypot(p[0] - a[0] - ab[0] * k, p[1] - a[1] - ab[1] * k));
  }
  return best;
}
let HIDDEN = true;                // hidden-line removal on (drawingSet's hiddenLines; off only to compare in tests)
/** Draws a polyline with its runs behind occluders left out (hidden = null) or in the hidden style. */
function drawHidden(S, pts, style, closed, occluders, hidden) {
  if (!occluders.length || !HIDDEN) { S.P(pts, { ...style, closed }); return; }
  const runs = runsBehind(pts, closed, occluders);
  if (runs.every((r) => !r.hidden)) { S.P(pts, { ...style, closed }); return; }
  for (const r of runs) if (!r.hidden) S.P(r.pts, style); else if (hidden) S.P(r.pts, hidden);
}

function boxCorners(part, t0 = 0, t1 = part.length) {
  if (part.outline && t0 < 1e-3 && t1 > part.length - 1e-3) return worldCorners(part);   // FX.852: the plate's own corners
  const w = part.profile.width / 2, d = part.profile.depth / 2, out = [];
  // a plane-cut end (mitre) puts each corner on its cut face
  const at = (t, u, v) => (part.endCuts?.start && Math.abs(t) < 1e-9 ? endX(part, 'start', u, v) : part.endCuts?.end && Math.abs(t - part.length) < 1e-9 ? endX(part, 'end', u, v) : t);
  for (const t of [t0, t1]) for (const [u, v] of [[-w, -d], [w, -d], [w, d], [-w, d]]) out.push(toWorld(part.frame, at(t, u, v), u, v, part.voff));
  return out;
}

/** A hole's center (world), axis (world, unit) and the thickness it goes through. */
export function holeGeom(part, h) {
  const p = part.profile, f = part.frame;
  let u = 0, v = 0, axis;
  if (h.face === 'web') { v = h.y; if (p.kind === 'CFC') u = -p.B / 2 + p.t / 2; if (p.kind === 'C') u = -p.bf / 2 + p.tw / 2; if (p.kind === 'L') u = -p.b / 2 + p.t / 2; axis = f.u; }   // a channel's web is at −u (Manafe3: a lipped one's too); an angle's leg along v too
  else if (h.face === 'plate') { u = h.y; axis = f.v; }
  else { u = h.y; const t = faceThickness(p, h.face); v = (h.face === 'top' ? 1 : -1) * (p.depth / 2 - t / 2); axis = f.v; }
  return { c: toWorld(f, h.x, u, v, part.voff), axis, t: faceThickness(p, h.face === 'plate' ? 'web' : h.face), d: h.d };
}

function frameOfSheet(S) { S.rect(10, 10, SHEET.w - 10, SHEET.h - 10, STYLE.thick); }

function titleBlock(S, tb) {
  const x0 = SHEET.w - 170, y0 = 10, x1 = SHEET.w - 10, y1 = OPT.title ? 69 : 52, mid = SHEET.w - 90;   // Manafe3: + client / project / job / status
  S.rect(x0, y0, x1, y1, STYLE.thick);
  S.T(tb.title, x0 + 2, y1 - 6, 3.6, { bold: true });
  if (tb.subtitle || tb.project) S.T([tb.subtitle, ...(tb.project || [])].filter(Boolean).join('   '), x0 + 2, y1 - 10.5, 2.2);   // tb.project: the project's name, client and drawn by (SC.7, SuperCad Studio's export set)
  const rows = [[t('sheet.tb.drawing'), tb.number, t('sheet.tb.scale'), tb.scale], [t('sheet.tb.model'), tb.model, t('sheet.tb.model-ref'), tb.ref], [t('sheet.tb.date'), tb.date, t('sheet.tb.sheet'), tb.sheet]];
  if (OPT.title) rows.unshift(['Client', OPT.title.client, 'Project', OPT.title.project], ['Job no.', OPT.title.job, 'Status', OPT.title.status]);   // Manafe3 (field fix 24); i18n-ignore
  S.P([[x0, y1 - 12.5], [x1, y1 - 12.5]], STYLE.thin);
  rows.forEach((r, i) => {
    const y = y1 - 12.5 - (i + 1) * 8.5;
    S.P([[x0, y], [x1, y]], STYLE.thin);
    S.T(r[0], x0 + 2, y + 5.6, 1.8); S.T(r[1] || '', x0 + 2, y + 1.6, 2.6, { bold: i === 0 });
    S.T(r[2], mid + 2, y + 5.6, 1.8); S.T(r[3] || '', mid + 2, y + 1.6, 2.6);
  });
  S.P([[mid, y0 + 2.5], [mid, y1 - 12.5]], STYLE.thin);
  S.T(t('sheet.tb.footer'), x0 + 2, y0 + 1, 1.7);
}

// ---------------------------------------------------------------------------------------------
// General arrangement

const VIEW_DIR = {
  plan: () => ({ R: [1, 0, 0], U: [0, 1, 0], N: [0, 0, 1] }),
  elevY: () => ({ R: [1, 0, 0], U: [0, 0, 1], N: [0, -1, 0] }),   // on a lettered grid (y = at), seen from −y
  elevX: () => ({ R: [0, 1, 0], U: [0, 0, 1], N: [1, 0, 0] }),    // on a numbered grid (x = at), seen from +x
};

/** Parameter range [t0, t1] of a part's axis inside the slab lo ≤ p·A ≤ hi, or null. */
function clipAxis(part, A, lo, hi) {
  const s0 = dot(part.frame.o, A), k = dot(part.frame.x, A), L = part.length;
  if (Math.abs(k) < 1e-9) return s0 >= lo - 1e-6 && s0 <= hi + 1e-6 ? [0, L] : null;
  let a = (lo - s0) / k, b = (hi - s0) / k;
  if (a > b) [a, b] = [b, a];
  const t0 = Math.max(0, a), t1 = Math.min(L, b);
  return t1 - t0 > 1e-6 || (t1 >= t0 && L < 1e-6) ? [t0, t1] : null;
}

/**
 * The model in one GA view: { prims: [{ kind, pts (view mm), style, part, labelAt }], bbox }.
 * view = { kind, R, U, N, A (slab axis), lo, hi }.
 */
function gaContent(state, built, marks, view) {
  const prims = [];
  const P = (p) => [dot(p, view.R), dot(p, view.U)];
  const depthOf = (pts) => { const d = pts.map((p) => dot(p, view.N)); return [Math.min(...d), Math.max(...d)]; };   // toward the viewer
  for (const part of built.parts) {
    const x = part.frame.x, par = Math.abs(dot(x, view.N));
    const isMain = marks.asmOf.get(part.id) === part.id;
    const tag = isMain && !(OPT.hideMarks && view.kind === 'plan') ? (marks.asmMark.get(part.id) || '') : '';   // Manafe3: marks can be hidden on GA plans
    if (view.kind === 'plan' && par > 0.02 && par < 0.98) {
      // sloped member in plan: dashed, full length, on the level its upper end reaches
      const top = part.start[2] >= part.end[2] ? part.start : part.end;
      if (top[2] < view.lo || top[2] > view.hi) continue;
      const a = P(toWorld(part.frame, 0, 0, 0, part.voff)), b = P(toWorld(part.frame, part.length, 0, 0, part.voff));
      prims.push({ kind: 'line', pts: [a, b], style: { w: 0.35, dash: [3, 1.5] }, part, tag, along: [a, b], depth: depthOf(boxCorners(part)) });
      continue;
    }
    const r = clipAxis(part, view.A, view.lo, view.hi);
    if (!r) continue;
    const depth = depthOf(boxCorners(part, r[0], r[1]));
    // a member slanting through an elevation's band belongs to another elevation: leave it out
    if (view.kind === 'elevation' && par < 0.98 && r[1] - r[0] < part.length - 1e-6) continue;
    if (par >= 0.98) {
      const tm = (r[0] + r[1]) / 2;
      for (const loop of part.profile.loops) prims.push({ kind: 'loop', pts: loop.map(([u, v]) => P(toWorld(part.frame, tm, u, v, part.voff))), style: STYLE.outline, part, tag, section: true, depth });
      continue;
    }
    if (part.outline && Math.abs(dot(part.frame.v, view.N)) > 0.99) {   // FX.852: seen face on: the true outline (and its cutouts)
      for (const loop of worldLoops(part)) prims.push({ kind: 'loop', pts: loop.map(P), style: STYLE.outline, part, tag, depth });
      continue;
    }
    const tapered = OPT.lightMarks && part.profile.kind === 'SPL' && Math.abs(dot(part.frame.u, view.N)) > 0.99 && r[1] - r[0] > part.length - 1e-6;   // Manafe3 (imported buildings): a tapered web seen face on: its outline, not its box
    const pts = tapered ? part.profile.outline.map(([x, v]) => P(toWorld(part.frame, x, 0, v))) : hull(boxCorners(part, r[0], r[1]).map(P));
    const a = P(toWorld(part.frame, r[0], 0, 0, part.voff)), b = P(toWorld(part.frame, r[1], 0, 0, part.voff));
    const across = hullWidth(pts, a, b);
    if (across / view.scaleHint < 0.8) prims.push({ kind: 'line', pts: [a, b], style: STYLE.thick, part, tag, along: [a, b], depth });   // too thin to outline: one heavy line
    else prims.push({ kind: 'loop', pts, style: STYLE.outline, part, tag, along: [a, b], depth });
    // flange lines where the depth of an I or channel shows
    if ((part.profile.kind === 'I' || part.profile.kind === 'C') && Math.abs(dot(part.frame.v, view.N)) < 0.02) {
      for (const sg of [1, -1]) {
        const v = sg * (part.profile.depth / 2 - part.profile.tf);
        prims.push({ kind: 'line', pts: [P(toWorld(part.frame, r[0], 0, v, part.voff)), P(toWorld(part.frame, r[1], 0, v, part.voff))], style: STYLE.thin, owner: part.id, depth });
      }
    }
  }
  for (const ft of built.footings) {
    const f = ft.f, rot = (f.rotation || 0) * Math.PI / 180, c = Math.cos(rot), s = Math.sin(rot);
    const zs = [f.top - f.H, f.top];
    if (view.kind === 'plan') { if (f.top < view.lo || f.top - f.H > view.hi) continue; }
    else if (Math.abs(dot([f.x, f.y, 0], view.A) - (view.lo + view.hi) / 2) > (view.hi - view.lo) / 2 + Math.max(f.L, f.B) / 2) continue;   // DC.132: half the elevation's depth
    const corners = [];
    for (const z of zs) for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) corners.push([f.x + c * a * f.L / 2 - s * b * f.B / 2, f.y + s * a * f.L / 2 + c * b * f.B / 2, z]);
    prims.push({ kind: 'loop', pts: hull(corners.map(P)), style: STYLE.footing, footing: f, tag: view.kind === 'plan' ? marks.footingMark?.get(f.id) || '' : '' });
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const pr of prims) for (const [x, y] of pr.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return { prims, bbox: Number.isFinite(x0) ? { x0, y0, x1, y1 } : null };
}

/** Width of a projected outline across the line a→b (view mm). */
function hullWidth(pts, a, b) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (L < 1e-9) return Infinity;
  const nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
  const d = pts.map(([x, y]) => (x - a[0]) * nx + (y - a[1]) * ny);
  return Math.max(...d) - Math.min(...d);
}

/** Draws the prims at scale, with labels. M maps view mm → paper. */
function drawPrims(S, prims, M, s) {
  // hidden lines (0.4 D12): a part's lines behind a part wholly in front of it (nearer by 1 mm or more) are left out;
  // occluders are the outlined parts and sections (not footings, not single heavy lines)
  const mapped = prims.map((pr) => pr.pts.map(M));
  const bb = (q) => { const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
  const occ = prims.map((pr, i) => (pr.kind === 'loop' && pr.part && pr.depth ? { i, id: pr.part.id, near: pr.depth[0], poly: mapped[i], box: bb(mapped[i]) } : null)).filter(Boolean);
  prims.forEach((pr, i) => {
    const q = mapped[i], closed = pr.kind === 'loop';
    const own = pr.part ? pr.part.id : pr.owner;
    let front = [];
    if (pr.depth && !pr.footing) {
      const b = bb(q);
      front = occ.filter((o) => o.id !== own && o.near >= pr.depth[1] + 1 && o.box[0] < b[2] && o.box[2] > b[0] && o.box[1] < b[3] && o.box[3] > b[1]).map((o) => o.poly);
    }
    drawHidden(S, q, pr.style, closed, front, null);
    if (pr.part) S.region('part:' + pr.part.id, q); else if (pr.footing) S.region('footing:' + pr.footing.id, q);
  });
  // one label per main part (its first prim), and per footing
  const done = new Set(), boxes = mapped.map(bb);
  for (const pr of prims) {
    if (!pr.tag) continue;
    const key = pr.part ? pr.part.id : pr.footing.id;
    if (done.has(key)) continue;
    done.add(key);
    const text = pr.part && !(OPT.lightMarks && ['CFC', 'CFZ'].includes(pr.part.profile.kind)) ? pr.tag + ' ' + pr.part.profileName : pr.tag;   // Manafe3: lightMarks (imported buildings): a purlin's or girt's mark alone
    if (pr.along) {
      const a = M(pr.along[0]), b = M(pr.along[1]);
      let ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      if (ang > Math.PI / 2 + 1e-6) ang -= Math.PI; else if (ang <= -Math.PI / 2 + 1e-6) ang += Math.PI;
      // half the width the part is drawn with across its axis, then 1.2 mm clear; either side, then along it
      const nx = -Math.sin(ang), ny = Math.cos(ang), tx = Math.cos(ang), ty = Math.sin(ang);
      const half = pr.part ? Math.max(...prims.flatMap((q, i) => (q.part === pr.part ? mapped[i] : [])).map((q) => Math.abs((q[0] - a[0]) * nx + (q[1] - a[1]) * ny))) : 0;
      const off = Math.min(half, 6) + 1.2;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const cands = [];
      for (const along of [0, 0.25, -0.25, 0.4, -0.4]) for (const side of [off, -(off + 2.2), off + 3, -(off + 5.2)]) {
        cands.push([(a[0] + b[0]) / 2 + tx * along * len + nx * side, (a[1] + b[1]) / 2 + ty * along * len + ny * side, { align: 'center', rot: ang }]);
      }
      // a leader points at the part where no other part runs, so braces that cross are told apart
      const ats = [0, 0.25, -0.25, 0.4, -0.4].map((k) => [(a[0] + b[0]) / 2 + tx * k * len, (a[1] + b[1]) / 2 + ty * k * len]);
      const alone = ats.filter((q) => !prims.some((o, i) => o.part && o.part !== pr.part && boxes[i][0] < q[0] + 1 && boxes[i][2] > q[0] - 1 && boxes[i][1] < q[1] + 1 && boxes[i][3] > q[1] - 1 && mapped[i].some((p, j) => j + 1 < mapped[i].length + (o.kind === 'loop' ? 1 : 0) && crossesBox(p, mapped[i][(j + 1) % mapped[i].length], { x0: q[0] - 1, x1: q[0] + 1, y0: q[1] - 1, y1: q[1] + 1 }))));
      S.labelFree(text, cands, 2.2, alone.length ? alone : ats);
    } else {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const p of pr.pts.map(M)) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
      S.labelFree(text, [[x1 + 1, y1 + 0.8, {}], [x0 - 1, y1 + 0.8, { align: 'right' }], [x1 + 1, y0 - 3, {}], [x0 - 1, y0 - 3, { align: 'right' }], [x1 + 1, y1 + 4, {}], [x0 - 1, y0 - 6, { align: 'right' }]], 2.2, [[(x0 + x1) / 2, (y0 + y1) / 2]]);
    }
  }
}

function gridBubble(S, c, label) {
  S.C(c, 4, { w: 0.3 });
  S.taken.push({ x0: c[0] - 4.4, x1: c[0] + 4.4, y0: c[1] - 4.4, y1: c[1] + 4.4 });
  S.T(label, c[0], c[1] - 1.25, 3.2, { align: 'center' });
}

/** Fit: the scale and the paper origin for a view bbox with paper margins m = {l, r, b, t}. */
/** Manafe3 (imported buildings): the plans and elevations may use the in-between scales too, so a long building fills its sheet. */
const GA_SCALES = [...SCALES, 40, 75, 125, 150].sort((a, b) => a - b);
function fit(bbox, m) {
  const W = bbox.x1 - bbox.x0, H = bbox.y1 - bbox.y0;
  const roomW = AREA.x1 - AREA.x0 - m.l - m.r, roomH = AREA.y1 - AREA.y0 - m.b - m.t;
  const s = OPT.sheets[CUR]?.scale || (OPT.lightMarks ? GA_SCALES : SCALES).find((n) => W / n <= roomW && H / n <= roomH) || SCALES[SCALES.length - 1];   // Manafe3: a scale chosen for the sheet wins
  const ox = AREA.x0 + m.l + (roomW - W / s) / 2 - bbox.x0 / s, oy = AREA.y0 + m.b + (roomH - H / s) / 2 - bbox.y0 / s;
  return { s, M: ([x, y]) => [ox + x / s, oy + y / s] };
}
const grow = (b, x0, y0, x1, y1) => ({ x0: Math.min(b.x0, x0), y0: Math.min(b.y0, y0), x1: Math.max(b.x1, x1), y1: Math.max(b.y1, y1) });

export function planSheet(state, built, marks, level, i) {
  const lv = [...state.levels].sort((a, b) => a.z - b.z), k = lv.findIndex((l) => l.name === level.name);
  const below = k > 0 ? Math.min(PLAN_BAND, (level.z - lv[k - 1].z) / 2) : PLAN_BAND;
  const roof = fromFile(state) && k > 0 && k === lv.length - 1;   // Manafe3 (imported buildings): the top level's plan shows all the steel above it
  const above = k < lv.length - 1 ? Math.min(PLAN_BAND, (lv[k + 1].z - level.z) / 2) : roof ? Math.max(PLAN_BAND, ...built.parts.map((p) => Math.max(p.start[2], p.end[2]) + 500 - level.z)) : PLAN_BAND;
  const view = { kind: 'plan', ...VIEW_DIR.plan(), A: [0, 0, 1], lo: level.z - below, hi: level.z + above, scaleHint: 1e-9 };
  let { prims, bbox } = gaContent(state, built, marks, view);
  if (!prims.length) return null;
  const f1 = i === 0 && F1NOTES?.length ? F1NOTES : null, area0 = AREA;   // Manafe3 (F1 step 6): a notes column on the first GA sheet
  if (f1) AREA = { ...AREA, x1: AREA.x1 - F1NOTES_W };
  const gx = state.grids.x, gy = state.grids.y;
  let bb = bbox;
  if (gx.length) bb = grow(bb, Math.min(...gx.map((g) => g.at)), bb.y0, Math.max(...gx.map((g) => g.at)), bb.y1);
  if (gy.length) bb = grow(bb, bb.x0, Math.min(...gy.map((g) => g.at)), bb.x1, Math.max(...gy.map((g) => g.at)));
  const { s, M } = fit(bb, { l: gy.length ? 34 : 6, r: gy.length ? 18 : 6, b: gx.length ? 18 : 6, t: gx.length ? 34 : 6 });
  AREA = area0;
  prims = gaContent(state, built, marks, { ...view, scaleHint: s }).prims;
  const S = sheetBuilder();
  frameOfSheet(S);
  if (f1) {   // Manafe3 (F1 step 6)
    const nx = AREA.x1 - F1NOTES_W + 6;
    let ny = AREA.y1 - 4;
    S.T('NOTES (F1, NOT FOR ISSUE)', nx, ny, 2.6, { bold: true });   // i18n-ignore: Manafe3 words
    for (const n of f1) {
      const words = String(n).split(' '), lines = [''];
      for (const w of words) { if ((lines[lines.length - 1] + ' ' + w).trim().length > F1WRAP) lines.push(''); lines[lines.length - 1] = (lines[lines.length - 1] + ' ' + w).trim(); }
      ny -= 2;
      lines.forEach((l, k) => { ny -= 3.6; S.T((k ? '  ' : '- ') + l, nx, ny, 2.1); });
    }
  }
  const [px0, py0] = M([bb.x0, bb.y0]), [px1, py1] = M([bb.x1, bb.y1]);
  // grids
  for (const g of gx) {
    const [x] = M([g.at, 0]);
    S.P([[x, py0 - 6], [x, py1 + 6]], STYLE.grid);
    gridBubble(S, [x, py1 + 10], g.label); gridBubble(S, [x, py0 - 10], g.label);
  }
  for (const g of gy) {
    const [, y] = M([0, g.at]);
    S.P([[px0 - 6, y], [px1 + 6, y]], STYLE.grid);
    gridBubble(S, [px0 - 10, y], g.label); gridBubble(S, [px1 + 10, y], g.label);
  }
  if (gx.length > 1) S.chainH(gx.map((g) => g.at), (v) => M([v, 0])[0], py1 + 19, py1 + 15, 7, 'grids');
  if (gy.length > 1) S.chainV(gy.map((g) => g.at), (v) => M([0, v])[1], px0 - 19, px0 - 15, -7, 'grids');
  drawPrims(S, prims, M, s);
  S.T(t('sheet.plan.title', { level: level.name }) + ' (' + (level.z >= 0 ? '+' : '') + fmt(level.z) + ')  ' + ratio(s), AREA.x0 + 2, AREA.y1 + 8, 3.5, { bold: true });
  S.T(t('sheet.plan.sub', { below: fmt(below), above: fmt(above) }), AREA.x0 + 2, AREA.y1 + 3.5, 2);
  return { id: 'plan:' + level.name, kind: 'plan', title: t('sheet.plan.title', { level: level.name }), scale: ratio(s), S, sortKey: i };
}

export function elevationSheet(state, built, marks, grid, axis, i) {
  const isY = axis === 'y';                                   // a lettered grid: the line y = at
  const dir = isY ? VIEW_DIR.elevY() : VIEW_DIR.elevX();
  const A = isY ? [0, 1, 0] : [1, 0, 0];
  const depth = elevDepthOf(state, grid);   // DC.132: this elevation's own depth, else the project's, else 1000 mm
  const view = { kind: 'elevation', ...dir, A, lo: grid.at - depth, hi: grid.at + depth, scaleHint: 1e-9 };
  let { prims, bbox } = gaContent(state, built, marks, view);
  if (!prims.some((p) => p.part)) return null;
  const cross = isY ? state.grids.x : state.grids.y;          // grids that cross this one, along R
  const levels = [...state.levels].sort((a, b) => a.z - b.z);
  let bb = bbox;
  if (cross.length) bb = grow(bb, Math.min(...cross.map((g) => g.at)), bb.y0, Math.max(...cross.map((g) => g.at)), bb.y1);
  bb = grow(bb, bb.x0, Math.min(...levels.map((l) => l.z)), bb.x1, Math.max(...levels.map((l) => l.z)));
  const { s, M } = fit(bb, { l: levels.length > 1 ? 28 : 8, r: 34, b: cross.length > 1 ? 24 : 8, t: cross.length ? 18 : 6 });
  prims = gaContent(state, built, marks, { ...view, scaleHint: s }).prims;
  const S = sheetBuilder();
  frameOfSheet(S);
  const [px0, py0] = M([bb.x0, bb.y0]), [px1, py1] = M([bb.x1, bb.y1]);
  for (const g of cross) {
    const [x] = M([g.at, 0]);
    S.P([[x, py0 - 3], [x, py1 + 6]], STYLE.grid);
    gridBubble(S, [x, py1 + 10], g.label);
  }
  for (const l of levels) {
    const [, y] = M([0, l.z]);
    S.P([[px0 - 4, y], [px1 + 8, y]], STYLE.level);
    S.P([[px1 + 8, y], [px1 + 10.5, y + 2.5], [px1 + 5.5, y + 2.5]], { w: 0.25, closed: true });
    S.label(l.name, px1 + 12, y + 0.8, 2.5, { bold: true });
    S.T((l.z >= 0 ? '+' : '') + fmt(l.z), px1 + 12, y - 2.8, 2.2);
  }
  if (cross.length > 1) S.chainH(cross.map((g) => g.at), (v) => M([v, 0])[0], py0 - 12, py0 - 4, -7, 'grids');
  if (levels.length > 1) S.chainV(levels.map((l) => l.z), (v) => M([0, v])[1], px0 - 14, px0 - 5, -7, 'levels');
  drawPrims(S, prims, M, s);
  const from = isY ? t('sheet.elev.from-y') : t('sheet.elev.from-x');
  S.T(t('sheet.elev.title', { grid: grid.label }) + '  ' + ratio(s), AREA.x0 + 2, AREA.y1 + 8, 3.5, { bold: true });
  if (fromFile(state)) S.items[S.items.length - 1].m3line = true;   // Manafe3 (imported buildings): oneOfEachFrame() rewrites this line
  S.T(t('sheet.elev.sub', { grid: grid.label, from, band: fmt(depth) }), AREA.x0 + 2, AREA.y1 + 3.5, 2);
  if (fromFile(state)) S.items[S.items.length - 1].m3line = true;
  return { id: 'elevation:' + axis + ':' + grid.label, kind: 'elevation', title: t('sheet.elev.title', { grid: grid.label }), scale: ratio(s), S, sortKey: i };
}

// ---------------------------------------------------------------------------------------------
// Assembly drawings

/**
 * Everything in an assembly in the main part's own frame: { main, subs, boxes, holes, bolts, welds, ext }.
 * Local coordinates [x, u, v]: x along the main part from its cut start, (u, v) from its section center.
 */
export function assemblyGeometry(built, marks, mainId) {
  const whole = wholeWeb(built.byId.get(mainId), built.parts.filter((p) => p.id !== mainId && marks.asmOf.get(p.id) === mainId));   // Manafe3 (imported assemblies): a web in several plates
  const main = whole.main;
  const subs = built.parts.filter((p) => p.id !== mainId && marks.asmOf.get(p.id) === mainId);
  const f = main.frame;
  // FX.852: a plate that is the main part of a built-up member (or has its own outline) is drawn with its face to the front:
  // the view's (x, u, v) is the plate's (x, −v, u)
  const face = main.type === 'plate' && !main.conn && !!(main.outline || (subs.length && main.asmAs));
  const loc = (w) => { const l = toLocal(f, w, main.voff); return face ? [l.x, -l.v, l.u] : [l.x, l.u, l.v]; };
  const dir = (a) => (face ? [dot(a, f.x), -dot(a, f.v), dot(a, f.u)] : [dot(a, f.x), dot(a, f.u), dot(a, f.v)]);
  const boxes = subs.filter((p) => !whole.webs.includes(p)).map((p) => ({ part: p, pts: boxCorners(p).map(loc), mark: marks.partMark.get(p.id), ...(whole.main.profile.kind === 'SPL' && p.profile.kind === 'I' ? { edges: [-1, 1].map((s) => [0, p.length].map((x) => loc(toWorld(p.frame, x, 0, s * (p.profile.depth / 2 - p.profile.tf), p.voff)))) } : {}), center: loc(toWorld(p.frame, p.length / 2, 0, 0, p.voff)) }));
  const holes = [];
  for (const p of [main, ...subs]) for (const h of p.holes) { const g = holeGeom(p, h); holes.push({ part: p, c: loc(g.c), a: dir(g.axis), t: g.t, d: g.d, ...(h.sl ? { sl: h.sl, way: dir(slotWay(p, h)) } : {}) }); }
  const conns = new Set(subs.map((p) => p.conn).filter(Boolean));
  const bolts = built.bolts.filter((b) => conns.has(b.conn));
  const ids = new Set([mainId, ...subs.map((p) => p.id)]);
  const welds = built.welds.filter((w) => w.between.every((x) => ids.has(x)));
  const pd = face ? faceSection(main.profile.t, -main.profile.b / 2, main.profile.b / 2) : main.profile;
  const all = [[0, -pd.width / 2, -pd.depth / 2], [main.length, pd.width / 2, pd.depth / 2], ...boxes.flatMap((b) => b.pts)];
  const ext = [0, 1, 2].map((k) => [Math.min(...all.map((p) => p[k])), Math.max(...all.map((p) => p[k]))]);
  return { main, subs, boxes, holes, bolts, welds, ext, face, section: pd, webJoints: whole.joints, webs: whole.webs, firstWeb: built.byId.get(mainId) };
}
/** A plate's cross-section seen along it, for the face-on assembly views: t wide, from v = lo to hi. */
const faceSection = (t, lo, hi) => ({ kind: 'PL', width: t, depth: hi - lo, t, loops: [[[-t / 2, lo], [t / 2, lo], [t / 2, hi], [-t / 2, hi]]] });

export function assemblySheet(built, marks, row, i, word = null, iso = false) {   // Manafe3 (imported buildings): word = what the file calls it; iso = with a 3D view
  const G = assemblyGeometry(built, marks, row.ids[0]);
  const { main, boxes, holes, ext } = G, noWeld = (w) => !!w.unknown;   // Manafe3 (imported assemblies): the file gives no weld, so no symbol
  const L = main.length;
  // Manafe3 (F3): a built-up member's main part is its shaped web (kind SPL): drawn face-on like FX.852's, with its own outline
  const spl = main.profile.kind === 'SPL', face = G.face || spl;
  const p = spl ? faceSection(main.profile.t, -main.profile.depth / 2, main.profile.depth / 2) : G.section;
  // FX.852: a face-on main plate's own corners (x, height), and the heights it has at its two ends
  const splPts = spl ? main.profile.outline.map(([x, v]) => [x, v - (main.profile.vmin + main.profile.vmax) / 2]) : null;   // Manafe3 (F3)
  const faceLoops = spl ? [splPts] : face ? worldLoops(main, 0, 3).map((l) => l.map((w) => { const q = toLocal(main.frame, w, main.voff); return [q.x, q.u]; })) : null;
  const corners = spl ? splPts : face ? (main.outline ? [main.outline.pts, ...(main.outline.inner || [])].flat() : [[0, -p.depth / 2], [L, p.depth / 2]]) : [];
  const endSpan = spl ? (end) => webSpan(splPts, L, end) : (end) => { const at = corners.filter((q) => (end === 'start' ? q[0] < 0.5 : q[0] > L - 0.5)).map((q) => q[1]); return at.length > 1 ? [Math.min(...at), Math.max(...at)] : [-p.depth / 2, p.depth / 2]; };
  const S = sheetBuilder();
  frameOfSheet(S);
  const [ex, eu, ev] = ext;
  // the layout from the sheet (A3: length room 262, depth 48, width 32, front view at 192, top view at 168, end views at
  // x 362 in rooms 62 × 56, part list and notes from y 104 down): rooms grow with k, dimension gaps stay
  const k = SHEET.k, W = SHEET.w, Hs = SHEET.h;
  const roomX = W - 28 - 62 * k - 68, roomV = 48 * k, roomU = 32 * k;
  // scales: length, then depth / width across where they would be too thin to read
  const nx = word !== null && !face && p.kind === 'PL' ? pickScale(Math.max((ex[1] - ex[0]) / roomX, (ev[1] - ev[0]) / roomV, (eu[1] - eu[0]) / roomU), 1) : pickScale(ex[1] - ex[0], roomX);   // Manafe3 (imported buildings): a clip of plates is as high and wide as it is long
  let nv = nx, nu = nx;
  if ((ev[1] - ev[0]) / nx < (word && !face && k > 1 ? 40 : 20)) nv = pickScale(ev[1] - ev[0], roomV);
  if ((eu[1] - eu[0]) / nx < 15) nu = pickScale(eu[1] - eu[0], roomU);
  const X0 = 28, X = (x) => X0 + (x - ex[0]) / nx;
  // front view: x across, v up; on sheets bigger than A3 it hangs from the top (under the assembly's heading)
  const yb = k > 1 ? Hs - 50 - (ev[1] - ev[0]) / nv : Hs - 105 * k, Yf = (v) => yb + (v - ev[0]) / nv;
  const yt = yb - (spl ? 32 : 24), Yt = (u) => yt - (eu[1] - u) / nu;                 // top view: x across, u up (its top at yt)
  const band = Math.min(104, yt - roomU - 8);                             // part list and notes start here, going down
  const mainMark = row.main, asmMark = row.mark;

  // Manafe3 (F3): the joints at a built-up member's ends are drawn once more, enlarged, between the top view and the part list; their marks
  // and weld symbols go there. No room (a small sheet): no details, and the front view carries everything
  const det = { rows: [], y1: Yt(eu[0]) - 32, y0: band + 9, wide: (W - 125 * k - X0) / 2 };
  if (spl) {
    for (const w of endWindows(boxes, L, ext)) det.rows.push({ ...w, n: pickScale(Math.max(5, (w.x1 - w.x0) / (det.wide - 45), (w.v1 - w.v0) / (det.y1 - det.y0 - 42)), 1) });
    if (det.y1 - det.y0 < 90 || det.rows.some((w) => w.n >= nx)) det.rows = [];
  }
  const inDetail = (b) => det.rows.some((w) => inWindow(b, w));

  // ---- front view (looking at the web): main outline with copes, flange lines, plates, holes ----
  const cope = (end, side) => main.cuts.find((c) => c.kind === 'cope' && c.end === end && c.side === side);
  const h2 = p.depth / 2;
  const out = [];
  const bs = cope('start', 'bottom'), be = cope('end', 'bottom'), te = cope('end', 'top'), ts = cope('start', 'top');
  // square ends at 0 and L; a mitre's (0.7.1 71.20) where its cut face crosses the web's plane
  const xs0 = (v) => endX(main, 'start', 0, v), xs1 = (v) => endX(main, 'end', 0, v);
  if (bs) out.push([0, -h2 + bs.depth], [bs.length, -h2 + bs.depth], [bs.length, -h2]); else out.push([xs0(-h2), -h2]);
  if (be) out.push([L - be.length, -h2], [L - be.length, -h2 + be.depth], [L, -h2 + be.depth]); else out.push([xs1(-h2), -h2]);
  if (te) out.push([L, h2 - te.depth], [L - te.length, h2 - te.depth], [L - te.length, h2]); else out.push([xs1(h2), h2]);
  if (ts) out.push([ts.length, h2], [ts.length, h2 - ts.depth], [0, h2 - ts.depth]); else out.push([xs0(h2), h2]);
  if (face) for (const loop of faceLoops) S.P(loop.map(([x, v]) => [X(x), Yf(v)]), { ...STYLE.thick, closed: true });
  else S.P(out.map(([x, v]) => [X(x), Yf(v)]), { ...STYLE.thick, closed: true });
  S.region('part:' + main.id, out.map(([x, v]) => [X(x), Yf(v)]));
  const inner = p.kind === 'I' || p.kind === 'C' ? p.tf : p.kind === 'RHS' || p.kind === 'CHS' ? p.t : 0;
  if (inner) for (const side of ['top', 'bottom']) {
    const v = side === 'top' ? h2 - inner : -h2 + inner;
    const a = cope('start', side), b = cope('end', side);
    const x0 = a && a.depth > inner ? a.length : xs0(v), x1 = b && b.depth > inner ? L - b.length : xs1(v);
    if (x1 > x0) S.P([[X(x0), Yf(v)], [X(x1), Yf(v)]], p.kind === 'I' || p.kind === 'C' ? STYLE.outline : STYLE.hidden);
  }
  S.P([[X(ex[0]) - 3, Yf(0)], [X(ex[1]) + 3, Yf(0)]], STYLE.center);
  const projBox = (b, i1, i2, Fi, Fj) => hull(b.pts.map((q) => [Fi(q[i1]), Fj(q[i2])]));
  // hidden lines (0.4 D12): the front view looks from −u, the top view from +v; a plate wholly behind the main part's
  // web (front) or top flange (top) is drawn dashed where the main part covers it
  const k0 = p.kind;
  const webFar = k0 === 'I' ? p.tw / 2 : k0 === 'C' ? -p.width / 2 + p.tw : k0 === 'RHS' || k0 === 'CHS' ? -p.width / 2 + p.t : k0 === 'L' ? -p.width / 2 + p.t : null;
  const flangeUnder = k0 === 'I' || k0 === 'C' ? p.depth / 2 - p.tf : k0 === 'RHS' || k0 === 'CHS' ? p.depth / 2 - p.t : null;
  const frontOcc = webFar === null ? [] : [out.map(([x, v]) => [X(x), Yf(v)])];
  const behindWeb = (b) => webFar !== null && Math.min(...b.pts.map((q) => q[1])) >= webFar - 0.01;
  const places = [];   // where the plates' marks go: { x, y, marks, ids }
  for (const b of boxes) {
    const pts = projBox(b, 0, 2, X, Yf);
    drawHidden(S, pts, STYLE.outline, true, behindWeb(b) ? frontOcc : [], STYLE.hidden);
    S.region('part:' + b.part.id, pts);
    if (inDetail(b)) continue;   // Manafe3 (F3)
    const top = Math.max(...pts.map((q) => q[1])), cx = pts.reduce((s, q) => s + q[0], 0) / pts.length;
    const at = places.find((q) => Math.abs(q.x - cx) < 1 && Math.abs(q.y - top) < 1);   // a plate on each side of the web: one label for the two
    if (!at) places.push({ x: cx, y: top, marks: [b.mark], ids: [b.part.id] }); else { at.ids.push(b.part.id); if (!at.marks.includes(b.mark)) at.marks.push(b.mark); }
  }
  // a plate inside the member's outline has its mark above the member, not over its lines; a welded one leaves the arrow's side free
  const welded = new Set(G.welds.flatMap((w) => w.between)), xMidPaper = (X(ex[0]) + X(ex[1])) / 2;
  if (iso) for (const b of boxes.filter((r) => alongPiece(r, L))) {   // Manafe3 (imported buildings): a flange has its thickness and size beside its mark, outside the web
    const q = places.find((r) => r.ids.includes(b.part.id));
    if (!q) continue;
    const text = b.mark + '  ' + sizeOf(b.part);
    if (b.center[2] > 0 && q.marks.length === 1 && Math.max(...b.pts.map((r) => r[2])) > ev[1] - h2) { q.marks = [text]; continue; }
    places.splice(places.indexOf(q), 1);
    S.label(text, X(b.center[0]), Yf(Math.min(b.center[2], ...splPts.filter((r) => Math.abs(r[0] - b.center[0]) < 300).map((r) => r[1]))) - 5.5, 2.2, { align: 'center' });
  }
  for (const q of places.sort((a, b) => a.x - b.x)) S.marksAt(q.marks, { x: q.x, top: q.y, y: !face && q.y < Yf(h2) + 0.1 && q.y > Yf(-h2) ? Yf(h2) : q.y, side: !q.ids.some((id) => welded.has(id)) ? 0 : q.x <= xMidPaper ? -1 : 1 });
  // a face-on main plate carries its mark inside its face (above it sits the flange's)
  if (face) { const a = main.outline ? corners.filter((q) => q[0] < 0.5).map((q) => q[1]) : [-h2, h2]; S.label(mainMark, X(G.webs.length ? G.webJoints[0][0] * 0.6 : L * 0.7), spl ? Yf(0) + 3 : Yf((Math.min(...a) + (a.length ? Math.max(...a) : h2)) / 2), 2.6, { align: 'center', bold: true }); }
  else S.marksAt([mainMark], { x: X((ex[0] + ex[1]) / 2), top: Yf(ev[1]) + 0.5 }, 2.6, { bold: true });
  for (const [x, v0, v1] of G.webJoints) {   // Manafe3 (imported assemblies): where the web changes plate
    S.P([[X(x), Yf(v0 - main.voff)], [X(x), Yf(v1 - main.voff)]], STYLE.outline);
    S.dimV(Yf(v0 - main.voff), Yf(v1 - main.voff), X(x) + 6, X(x) + 1, v1 - v0, 'front');
  }
  for (const b of boxes) for (const e of b.edges || []) S.P(e.map((q) => [X(q[0]), Yf(q[2])]), STYLE.outline);   // a bracket's flanges
  G.webs.forEach((w, i) => S.label(marks.partMark.get(w.id), X(G.webJoints[i][0] + w.length * 0.35), Yf(0) + 3, 2.6, { align: 'center', bold: true }));
  drawHoles(S, holes, 0, 2, 1, X, Yf, 1 / nv);
  // weld symbols: at each welded part's joint with the main part (the top corner where they meet), one per part
  for (const w of G.welds) {
    const b = boxes.find((bx) => w.between.includes(bx.part.id));
    if (!b || inDetail(b) || noWeld(w)) continue;   // Manafe3 (F3): + inDetail
    const xs = b.pts.map((q) => q[0]), vs = b.pts.map((q) => q[2]);
    const bx0 = Math.min(...xs), bx1 = Math.max(...xs), bv1 = Math.max(...vs), bv0 = Math.min(...vs);
    let tip;
    if (face && bx1 - bx0 > L / 2) {                              // a flange along a built-up member: on the flange itself
      const e = main.outline || spl ? [endSpan('start'), endSpan('end')] : [[-h2, h2], [-h2, h2]];
      const f = b.center[2] > 0 ? 0.35 : 0.65, side = b.center[2] > 0 ? 1 : 0;
      tip = [X(L * f), Yf(e[0][side] + (e[1][side] - e[0][side]) * f)];
    } else if (bx0 >= -0.5 && bx1 <= L + 0.5) {                         // beside the main part (a tab on a column face): at the face
      const above = bv0 >= h2 - 0.5;
      tip = [X((bx0 + bx1) / 2), Yf(above ? h2 : bv1 <= -h2 + 0.5 ? -h2 : Math.min(bv1, h2))];
    } else {                                                       // at an end (end plate, base plate): the end's top corner
      const xc = bx1 <= L / 2 ? Math.max(0, bx1) : Math.min(L, bx0);
      tip = [X(xc), Yf(Math.min(bv1, h2))];
    }
    // the same weld at the same spot (a plate on each side of the web) is one symbol; the notes count the places
    if (S.welds.some((q) => Math.hypot(q.x - tip[0], q.y - tip[1]) < 1 && q.size === w.size && q.allAround === !!w.allRound && !!q.cjp === (w.kind === 'cjp') && !!q.both === !!w.both)) continue;
    S.weldSymbol(tip, w.size, { allAround: !!w.allRound, dir: tip[0] <= xMidPaper ? 1 : -1, both: !!w.both, site: !!w.site, cjp: w.kind === 'cjp' });
  }

  // dimensions: stations along x (holes seen in this or the top view, plate edges), overall below
  const few = (list) => (list.length <= 12 ? list : []);   // a many-cornered outline is dimensioned on its own part drawing
  const xs = uniq([ex[0], ex[1], ...(spl ? [0, L, ...buStations(boxes.filter((b) => !inDetail(b)), L)] : boxes.flatMap((b) => { const v = b.pts.map((q) => q[0]); return [Math.min(...v), Math.max(...v)]; })),
    ...holes.filter((h) => !spl && Math.abs(h.a[0]) < 0.5).map((h) => h.c[0]), ...(spl ? [] : few(corners.map((q) => q[0])))], face ? 2 : 0.5);
  S.chainH(xs, X, Yf(ev[0]) - 8, Yf(ev[0]) - 1, -7, 'front');
  // the main plate's own length too, when a flange's square end reaches past it
  if (face && Math.round(ex[1] - ex[0]) !== Math.round(L)) S.dimH(X(0), X(L), Yf(ev[0]) - (xs.length > 2 ? 22 : 15), Yf(ev[0]) - 1, L, 'front');
  if (face) {   // the web's depth at each end, and the overall height
    const a = endSpan('start'), b = endSpan('end');
    // Manafe3 (F3): the holes of a built-up web are dimensioned from its edges at the end they are nearest
    const wh = (end) => (spl ? holes.filter((h) => h.part === main && (h.c[0] < L / 2) === (end === 'start')).map((h) => h.c[2]) : []), ha = wh('start'), hb = wh('end');
    if (ha.length) S.chainV(uniq([...a, ...ha]), Yf, X(ex[0]) - 7, X(0) - 1, -7, 'front'); else S.dimV(Yf(a[0]), Yf(a[1]), X(ex[0]) - 7, X(0) - 1, a[1] - a[0], 'front');
    if (hb.length) S.chainV(uniq([...b, ...hb]), Yf, X(ex[1]) + 8, X(L) + 1, 7, 'front'); else S.dimV(Yf(b[0]), Yf(b[1]), X(ex[1]) + 8, X(L) + 1, b[1] - b[0], 'front');
    S.dimV(Yf(ev[0]), Yf(ev[1]), X(ex[1]) + (hb.length ? 22 : 15), X(ex[1]) + 1, ev[1] - ev[0], 'front');
  } else {
    const vsFront = uniq([ev[0], ev[1], ...holes.filter((h) => Math.abs(h.a[1]) > 0.99).map((h) => h.c[2]), ...boxes.flatMap((b) => { const v = b.pts.map((q) => q[2]); return [Math.min(...v), Math.max(...v)]; })]);
    S.chainV(vsFront, Yf, X(ex[1]) + 8, X(ex[1]) + 1, 7, 'front');
  }
  const fTitle = t('sheet.view.front') + '  ' + (nx === nv ? ratio(nx) : t('sheet.view.two-scales', { length: ratio(nx), depth: ratio(nv) }));
  // over the marks and weld symbols that stand where it goes
  const yTitle = Yf(ev[1]) + 4 + 5 * Math.min(k, 1), over = S.taken.filter((b) => b.x0 < X0 + textWidth(fTitle, 2.8, true) + 3 && b.y1 > yTitle - 2).map((b) => b.y1 + 2.5);
  S.T(fTitle, X0, Math.max(yTitle, Math.min(Math.max(yTitle, ...over), Hs - 31 * Math.min(k, 1))), 2.8, { bold: true });

  // ---- top view (from above the main part's v): flange holes, plate widths ----
  // the top flange's outline (a mitre's ends where its cut face crosses the top of the section)
  const topOut = [[endX(main, 'start', -p.width / 2, h2), -p.width / 2], [endX(main, 'end', -p.width / 2, h2), -p.width / 2], [endX(main, 'end', p.width / 2, h2), p.width / 2], [endX(main, 'start', p.width / 2, h2), p.width / 2]];
  S.P(topOut.map(([x, u]) => [X(x), Yt(u)]), { ...STYLE.thick, closed: true });
  if (p.kind === 'I') for (const sg of [-1, 1]) S.P([[X(endX(main, 'start', sg * p.tw / 2, h2)), Yt(sg * p.tw / 2)], [X(endX(main, 'end', sg * p.tw / 2, h2)), Yt(sg * p.tw / 2)]], STYLE.hidden);
  S.region('part:' + main.id, [[X(0), Yt(-p.width / 2)], [X(L), Yt(p.width / 2)]]);
  const topOcc = flangeUnder === null ? [] : [[[X(0), Yt(-p.width / 2)], [X(L), Yt(-p.width / 2)], [X(L), Yt(p.width / 2)], [X(0), Yt(p.width / 2)]]];
  const underFlange = (b) => flangeUnder !== null && Math.max(...b.pts.map((q) => q[2])) <= flangeUnder + 0.01;
  for (const b of boxes) { const q = projBox(b, 0, 1, X, Yt); drawHidden(S, q, STYLE.outline, true, underFlange(b) ? topOcc : [], STYLE.hidden); S.region('part:' + b.part.id, q); }
  drawHoles(S, holes, 0, 1, 2, X, Yt, 1 / nu);
  const usTop = uniq([eu[0], eu[1], ...holes.filter((h) => Math.abs(h.a[2]) > (spl ? 0.9 : 0.99) && (h.part === main || (spl && h.part.length > L / 2))).map((h) => h.c[1])]);
  S.chainV(usTop, Yt, X(ex[1]) + 8, X(ex[1]) + 1, 7, 'top');
  if (spl) {   // Manafe3 (F3): the holes along the member, a chain of their own: the flanges' (seen here) and the web's
    const xh = holes.filter((h) => Math.abs(h.a[0]) < 0.5 && (h.part === main || h.part.length > L / 2)).map((h) => h.c[0]);
    xh.push(...G.webJoints.map((q) => q[0]));   // imported assemblies: where the plates change
    if (xh.length) S.chainH(uniq([0, L, ...xh]), X, Yt(eu[0]) - 8, Yt(eu[0]) - 1, -7, 'top');
  }
  S.T(t('sheet.view.top') + (nu === nx ? '' : '  ' + t('sheet.view.width', { scale: ratio(nu) })), X0, Yt(eu[1]) + 2, 2.4, { bold: true });

  if (iso && nx === nv) drawAngles(S, cutCorners(splPts).filter((q) => Math.abs(q.a - 180) > 10), ([x, v]) => [X(x), Yf(v)], { all: true });   // Manafe3 (imported buildings): the angles it is cut to

  // ---- Manafe3 (F3): the enlarged ends ----
  det.rows.forEach((w, i) => {
    const ox = X0 + i * det.wide + 22, dx = (x) => ox + (x - w.x0) / w.n, vm = (w.v0 + w.v1) / 2, ym = (det.y0 + det.y1) / 2 - 1, dv = (v) => ym + (v - vm) / w.n;
    const line = (loop, st) => loop.forEach((a, j) => { const c = clipSeg(a, loop[(j + 1) % loop.length], w); if (c) S.P(c.map((q) => [dx(q[0]), dv(q[1])]), st); });
    line(splPts, STYLE.outline);
    const at = boxes.filter((b) => { const v = b.pts.map((q) => q[0]); return Math.max(...v) >= w.x0 && Math.min(...v) <= w.x1; });
    for (const b of at) line(hull(b.pts.map((q) => [q[0], q[2]])), STYLE.outline);
    drawHoles(S, holes.filter((h) => h.c[0] >= w.x0 && h.c[0] <= w.x1), 0, 2, 1, dx, dv, 1 / w.n);
    const cut = w.end === 'start' ? w.x1 : w.x0;   // the break: a thin chain line across the member
    S.P([[dx(cut), dv(w.v0) - 3], [dx(cut), dv(w.v1) + 3]], STYLE.center);
    const web = endSpan(w.end), mid = (dx(w.x0) + dx(w.x1)) / 2, own = at.filter((b) => inWindow(b, w)), spots = [];
    for (const b of own) {   // marks: plates on both sides of the web share one
      const q = hull(b.pts.map((r) => [dx(r[0]), dv(r[2])])), top = Math.max(...q.map((r) => r[1])), x = q.filter((r) => r[1] > top - 0.6).reduce((s, r, _, l) => s + r[0] / l.length, 0);
      const same = spots.find((r) => Math.abs(r.x - x) < 1 && Math.abs(r.top - top) < 1);
      if (!same) spots.push({ x, top, marks: [b.mark] }); else if (!same.marks.includes(b.mark)) same.marks.push(b.mark);
    }
    for (const q of spots.sort((a, b) => a.x - b.x)) S.marksAt(q.marks, { x: q.x, top: q.top, y: Math.max(q.top, dv(w.v1) + 1), side: 0 });
    const done = [];
    for (const r of G.welds) {
      const b = own.find((bx) => r.between.includes(bx.part.id));
      if (!b || noWeld(r)) continue;
      const vs = b.pts.map((q) => q[2]), xs = b.pts.map((q) => q[0]), edge = Math.min(...xs) >= L - 0.5 ? Math.min(...xs) : Math.max(...xs) <= 0.5 ? Math.max(...xs) : (Math.min(...xs) + Math.max(...xs)) / 2;
      const p0 = weldPlace(r, b, web, w.end) || [edge, Math.min(...vs) > web[1] - 1 ? Math.min(...vs) : Math.min(Math.max(...vs), web[1])], tip = [dx(p0[0]), dv(p0[1])];
      const key = [r.size, r.kind, !!r.both, !!r.allRound].join('|');
      if (done.some((q) => q.key === key && Math.hypot(q.tip[0] - tip[0], q.tip[1] - tip[1]) < 1.5)) continue;
      done.push({ key, tip });
      S.weldSymbol(tip, r.size, { allAround: !!r.allRound, dir: tip[0] <= mid ? 1 : -1, both: !!r.both, site: !!r.site, cjp: r.kind === 'cjp' });
    }
    const st = uniq([w.end === 'start' ? 0 : L, ...(w.end === 'start' ? [w.x0] : [w.x1]), ...buStations(own, L), ...splPts.map((q) => q[0]).filter((x) => x > w.x0 && x < w.x1)], 2);
    S.chainH(st, dx, dv(w.v0) - 9, dv(w.v0) - 1, -7, 'detail');
    S.T((w.end === 'start' ? 'Detail at the start (x = 0)  ' : `Detail at the end (x = ${fmt(L)})  `) + ratio(w.n), ox, det.y1 + 1, 2.6, { bold: true });   // i18n-ignore: Manafe3 words
  });

  // ---- end views: one per end that carries plates (or one section view) ----
  const ends = [];
  const half = L / 2;
  const long = (b) => face && alongPiece(b, L) && (!b.part.builtUp || !spl || b.pts.some((q) => (b.center[0] < half ? L - q[0] : q[0]) < 1000));   // a flange shows at both ends
  const at = (end) => boxes.filter((b) => (!spl || long(b) || b.pts.some((q) => (end === 'start' ? q[0] : L - q[0]) < 1000)) && (long(b) || (end === 'start' ? b.center[0] < half : b.center[0] >= half)));   // Manafe3 (F3): a built-up member's end view shows its last metre
  if (at('start').length) ends.push('start');
  if (at('end').length) ends.push('end');
  if (!ends.length) ends.push('section');
  const top1 = Hs - 52 - 28 * k;                                          // big sheets: end views hang from the top too
  const slots = k > 1 ? (ends.length === 1 ? [top1] : [top1, top1 - 56 * k - 24])
    : ends.length === 1 ? [yb + 13 * k] : [yb + 36 * k, Math.max(yb - 46 * k, band + 28 * k + 12)];
  ends.forEach((end, k) => {
    const bx = end === 'section' ? [] : at(end);
    const hs = holes.filter((h) => h.part !== main && bx.some((b) => b.part === h.part));
    const mir = end === 'start' ? -1 : 1;                                    // seen from −x: u runs right to left
    // a built-up member's end view shows that end only: the web's depth there and each flange where it crosses it
    const sec = face && end !== 'section' ? faceSection(main.profile.t, ...endSpan(end)) : p;
    const atEnd = (b) => { if (!long(b)) return b.pts; const xs = b.pts.map((q) => q[0]), x = end === 'start' ? Math.min(...xs) : Math.max(...xs); return b.pts.filter((q) => Math.abs(q[0] - x) < Math.abs(Math.max(...xs) - Math.min(...xs)) / 4); };
    const pts = [...sec.loops[0].map(([u, v]) => [mir * u, v]), ...bx.flatMap((b) => atEnd(b).map((q) => [mir * q[1], q[2]]))];
    const ux0 = Math.min(...pts.map((q) => q[0])), ux1 = Math.max(...pts.map((q) => q[0])), vy0 = Math.min(...pts.map((q) => q[1])), vy1 = Math.max(...pts.map((q) => q[1]));
    const ne = pickScale(Math.max((ux1 - ux0) / (62 * SHEET.k), (vy1 - vy0) / (56 * SHEET.k)), 1);
    const cx = W - 58 * SHEET.k, cy = slots[k];
    const U = (u) => cx + (u - (ux0 + ux1) / 2) / ne, V = (v) => cy + (v - (vy0 + vy1) / 2) / ne;
    for (const loop of sec.loops) S.P(loop.map(([u, v]) => [U(mir * u), V(v)]), { ...STYLE.outline, closed: true });
    if (spl) for (const b of bx) if (b.part.outline?.inner && Math.abs(dot(b.part.frame.u, main.frame.x)) < 0.2) for (const loop of worldLoops(b.part, 0, 3).slice(1)) S.P(loop.map((w) => { const q = toLocal(main.frame, w, main.voff); return [U(mir * q.u), V(q.v)]; }), { ...STYLE.outline, closed: true });   // Manafe3 (F3): a clip's slots
    for (const b of bx) {
      const q = hull(atEnd(b).map((r) => [U(mir * r[1]), V(r[2])]));
      S.P(q, { ...STYLE.thick, closed: true });
    }
    drawHoles(S, hs.map((h) => ({ ...h, c: [h.c[0], mir * h.c[1], h.c[2]], a: [h.a[0], mir * h.a[1], h.a[2]] })), 1, 2, 0, U, V, 1 / ne);
    const seen = hs.filter((h) => Math.abs(h.a[0]) > 0.99);
    S.chainH(uniq([ux0, ux1, ...seen.map((h) => mir * h.c[1])]), U, V(vy0) - 7, V(vy0) - 1, -6.5, 'end');
    S.chainV(uniq([vy0, vy1, ...seen.map((h) => h.c[2])]), V, U(ux0) - 7, U(ux0) - 1, -6.5, 'end');
    const name = end === 'section' ? t('sheet.view.section') : end === 'start' ? t('sheet.view.end-start') : t('sheet.view.end-end', { x: fmt(L) });
    const cf = word !== null && end === 'section' && (p.kind === 'CFC' || p.kind === 'CFZ');
    if (cf) {   // Manafe3 (imported buildings): the size of a cold-formed section on the drawing, not only in its name
      const u0 = p.kind === 'CFC' ? -p.B / 2 : -p.t / 2, tip = u0 + p.B, xr = Math.max(U(mir * tip), U(mir * u0));
      S.dimH(U(mir * u0), U(mir * tip), V(vy1) + 6, V(vy1) + 1, p.B, 'section');
      S.dimV(V(p.H / 2 - p.D), V(p.H / 2), U(ux1) + 7, xr + 1, p.D, 'section');
      S.T('t = ' + +p.t.toFixed(2), U(mir * u0) + 3, V(0), 2.6, { bold: true });
    }
    S.T(name + '  ' + ratio(ne), cx, V(vy1) + (spl ? 9 : cf ? 12 : 4), 2.3, { bold: true, align: 'center' });
  });

  // ---- part list, loose bolts, welds ----
  const groups = new Map();
  for (const q of [built.byId.get(main.id), ...G.subs]) {   // Manafe3 (imported assemblies): the main web's own plate, not the whole outline
    const m = marks.partMark.get(q.id);
    if (!groups.has(m)) groups.set(m, { mark: m, n: 0, part: q });
    groups.get(m).n++;
  }
  const rowsT = [['part', 'qty', 'profile', 'length', 'material', 'kg-each', 'kg', 'paint'].map((k) => t('sheet.parts.col.' + k))];
  let total = 0, paint = 0;   // paint: gross surface, as in the phase report (m²)
  for (const g of groups.values()) { const m2 = g.n * paintArea(g.part); total += g.n * g.part.weight; paint += m2; rowsT.push([g.mark, String(g.n), g.part.profileName, fmt(g.part.length), g.part.material, g.part.weight.toFixed(1), (g.n * g.part.weight).toFixed(1), m2.toFixed(2)]); }
  rowsT.push([t('sheet.asm.title', { mark: asmMark }), '', '', '', '', '', total.toFixed(1), paint.toFixed(2)]);
  // columns as wide as their contents (2.2 mm text), 3 mm apart; numbers right-aligned
  const right = new Set([1, 3, 5, 6, 7]);
  const widths = rowsT[0].map((_, ci) => Math.max(...rowsT.map((r, ri) => textWidth(r[ci] || '', 2.2, ri === 0 || ri === rowsT.length - 1))));
  widths[0] = Math.max(widths[0], 8);
  const colX = [];
  let cxx = 22;
  widths.forEach((wd, ci) => { colX.push(right.has(ci) ? cxx + wd : cxx); cxx += wd + 3; });
  const listRight = cxx - 3;
  let y = band;
  const bl = new Map();
  for (const b of G.bolts) { const k = [b.kind, b.d, b.length, b.grade].join('|'); bl.set(k, (bl.get(k) || 0) + 1); }
  const rowH = Math.min(4.6, (band - 3 - 21 - (bl.size ? 7 : 0)) / (rowsT.length + bl.size));   // Manafe3 (changed file, 2026-12-26): a long part list closes up instead of running off the sheet
  const under = rowH < 4.6 ? rowH * 0.28 : 1.3;
  S.T(t('sheet.parts.title', { count: row.count }), 22, y + 2, 2.6, { bold: true });
  y -= 3;
  rowsT.forEach((r, ri) => {
    y -= rowH;
    r.forEach((c, ci) => {
      const xx = colX[ci];
      S.T(c, xx, y, 2.2, { bold: ri === 0 || ri === rowsT.length - 1, align: right.has(ci) ? 'right' : 'left' });
    });
    if (ri === 0 || ri === rowsT.length - 2) S.P([[20, y - under], [listRight, y - under]], STYLE.thin);
  });
  if (bl.size) {
    y -= 7;
    S.T(t('sheet.loose.title'), 22, y, 2.4, { bold: true });
    for (const [k, n] of bl) { y -= Math.min(4.4, rowH); const [kind, d, len, grade] = k.split('|'); S.T(t(kind === 'ANCHORBOLT' ? 'sheet.loose.rod' : 'sheet.loose.bolt', { n, d, length: len, grade }), 22, y, 2.2); }
  }
  const notes = [...f1AsmNotes([main, ...G.subs], marks.partMark)];   // Manafe3 (changed file, F1 follow-up 2026-12-03): NOT ATTACHED / NOT DESIGNED parts (0.16 merge: the notes block placed by upstream)
  if (FIXED) notes.push(...FIXED(row.ids).map((q) => q + '.'));   // Manafe3 (complete.js)
  const count = (list) => { const m = new Map(); for (const x of list) m.set(x, (m.get(x) || 0) + 1); return m; };
  const to = ' ' + t('sheet.weld.to') + ' ';
  for (const [weld, n] of count(G.welds.filter((w) => !w.m3).map((w) => t('sheet.weld', { size: w.size, where: w.where.toLowerCase(), between: w.between.map((id) => marks.partMark.get(id)).join(to) }))))
    notes.push(t('sheet.weld.note', { weld, n }));
  notes.push(...weldNotes(G.welds, marks.partMark, row.ids.length > 1 ? otherWelds(built.welds, marks.asmOf, row.ids) : []));   // Manafe3 (F2 weld rows; F3: one steel, but a check may fail on some of the pieces only)
  // holes per part, said once per part mark
  const perPart = new Map();
  for (const h of holes) { const k = h.part.id + '|' + h.d + '|' + (h.sl || ''); perPart.set(k, (perPart.get(k) || 0) + 1); }
  for (const note of new Set([...perPart].map(([k, n]) => { const [id, d, sl] = k.split('|'); if (sl) return `${n} slots ${+Number(d).toFixed(1)} x ${+Number(sl).toFixed(1)} long in each ${marks.partMark.get(id)}.`; return t(id === main.id ? 'sheet.holes' : 'sheet.holes.each', { n, d: +Number(d).toFixed(1), mark: marks.partMark.get(id) }); }))) notes.push(note);
  notes.push(...assemblyNotes([main, ...G.subs].map((q) => ({ part: q, mark: marks.partMark.get(q.id) }))));   // FX.1153 / FX.1154
  notes.push(t('sheet.dims-from'));
  // above the title block (its top is at 52); what does not fit starts in a column of its own to the left, beside the part list
  const notesX = W - 165, colW = Math.max(...notes.map((n) => textWidth(n, 2.1))) + 6;
  const foot = OPT.title ? 72 : 55;   // Manafe3 (0.16 merge): 3 mm over the title block, which is taller with the job's fields (top at 69)
  const perCol = Math.max(1, Math.floor((band - foot) / 4.4)), wanted = Math.ceil(notes.length / perCol);
  const cols = Math.max(1, Math.min(wanted, 1 + Math.floor((notesX - listRight - 6) / colW)));
  const x0 = notesX - (cols - 1) * colW, each = Math.max(perCol, Math.ceil(notes.length / cols));
  const pitch = Math.min(4.4, Math.max(2.3, (band - foot) / each));
  S.T(t('sheet.notes'), x0, band + 2, 2.6, { bold: true });
  notes.forEach((n, i) => S.T(n, x0 + Math.floor(i / each) * colW, band - pitch * (i % each + 1), 2.1));
  if (iso) {   // Manafe3 (imported buildings): the assembly in 3D, between the part list and the notes
    const room = { x0: X0 + 112, x1: x0 - 8, y0: 24, y1: band - 4 }, f = main.frame, ax = (a, b, c) => [0, 1, 2].map((q) => f.x[q] * a + f.u[q] * b + f.v[q] * c);
    drawIso(S, [main, ...boxes.map((b) => b.part), ...G.webs], room, { w: 0.18 }, { dir: ax(-0.45, -1, 0.5), up: f.v });
    S.T('3D view (not to scale)', room.x0, band, 2.8, { bold: true });   // i18n-ignore: Manafe3 words
  }

  S.T(t('sheet.asm.title', { mark: asmMark }), 22, Hs - 18, 4.2, { bold: true });
  S.T(t('sheet.asm.sub', { role: word || main.role, profile: main.profileName, length: fmt(L), n: G.subs.length, count: row.count }), 22, Hs - 24, 2.6);
  return { id: 'assembly:' + asmMark, kind: 'assembly', title: t('sheet.asm.title', { mark: asmMark }), scale: nx !== nv ? ratio(nx) + ' / ' + ratio(nv) : ratio(nx), S, sortKey: i, asm: G };
}

/**
 * The stair sheet of a generator stair (0.10 SU.1814c): the left stringer of each flight drawn straight with its fixing holes (stations from the lower end, written out),
 * and the tread detail: the section of one tread (a folded pan's return, the nosing) and the end flange with its holes. The assembly sheets of the flights, landings and
 * rails are the ordinary ones (the stringer's holes are in its part); this sheet is what the workshop reads the stair's own numbers from.
 */
export function stairSheet(state, built, marks, st, i) {
  const G = stairGeometry(st, (name) => getProfile(name, state.profiles)), g = G.gen, rec = g.rec;
  const S = sheetBuilder();
  frameOfSheet(S);
  const k = SHEET.k, W = SHEET.w, Hs = SHEET.h, td = treadDetailOf(g);
  const asm = marks.asmMark.get(st.id + '.f1stringerL') || st.id;
  S.T(t('sheet.stair.title', { id: asm }), 22, Hs - 18, 4.2, { bold: true });
  S.T(t('sheet.stair.sub', { rule: g.rule, n: g.n, r: fmt(g.riser), g: fmt(g.going), pitch: Math.round(g.pitch * 10) / 10, f: g.flights.length, l: g.landings.length }), 22, Hs - 24, 2.6);
  // stringers: one bar per flight, the part's own length and the holes where its web has them
  const bars = g.parts.filter((p) => /^f\d+stringerL$/.test(p.key)), room = W - 28 - 28;
  const nx = pickScale(Math.max(...bars.map((b) => b.length)), room);
  let y = Hs - 36 * k;
  S.T(t('sheet.stair.stringer'), 28, y, 2.8, { bold: true });
  for (const b of bars) {
    const part = built.byId.get(st.id + '.' + b.key), sd = part ? part.profile.depth : 250, X = (x) => 28 + x / nx, h = sd / nx;
    const top = y - 10;
    S.rect(28, top - h, X(b.length), top, STYLE.outline);
    for (const hole of b.holes) S.C([X(hole.x), top - h / 2 - hole.y / nx], Math.max(0.5, hole.d / 2 / nx), { w: 0.25 });
    S.dimH(28, X(b.length), top + 5, top, b.length, 'stringer');
    if (b.holes.length > 1) S.dimH(X(b.holes[0].x), X(b.holes[Math.min(2, b.holes.length - 1)].x), top - h - 4, top - h, b.holes[Math.min(2, b.holes.length - 1)].x - b.holes[0].x, 'stringer');
    S.T(`${b.key}  ${b.profileName}  ${fmt(b.length)}`, 28, top - h - 10, 2.2);
    const xs = b.holes.map((hole) => fmt(hole.x));
    for (let r = 0; r * 14 < xs.length; r++) S.T((r === 0 ? t('sheet.stair.stations') + ': ' : '    ') + xs.slice(r * 14, r * 14 + 14).join('  '), 28, top - h - 14 - r * 3.4, 2);
    y = top - h - 22 - Math.ceil(xs.length / 14) * 3.4;
  }
  // tread detail, 1:ns: the section (side) and the end flange (the tread seen from the stringer)
  const ns = pickScale(Math.max(td.depth, 60), 140), ox = 40, oy = Math.max(70, y - 40 - td.fold / ns);
  const X = (v) => ox + v / ns, Y = (v) => oy + v / ns;   // section: x from the nosing, y up from the plate's underside
  const tt = td.t;
  S.T(t('sheet.stair.tread'), 28, Y(tt) + 14, 2.8, { bold: true });
  if (td.type === 'folded') S.P([[X(0), Y(-td.fold)], [X(tt), Y(-td.fold)], [X(tt), Y(0)], [X(td.depth), Y(0)], [X(td.depth), Y(tt)], [X(0), Y(tt)]], { ...STYLE.outline, closed: true });
  else S.rect(X(0), Y(0), X(td.depth), Y(tt), STYLE.outline);
  S.dimH(X(0), X(td.depth), Y(td.fold ? -td.fold : 0) - 8, Y(0), td.depth, 'tread');
  S.dimV(Y(0), Y(tt), X(td.depth) + 8, X(td.depth), tt, 'tread', 1);
  if (td.fold) S.dimV(Y(-td.fold), Y(0), X(0) - 8, X(0), td.fold, 'tread', -1);
  S.T(t('sheet.stair.tread.nosing', { n: td.nosing }), X(0), Y(tt) + 4, 2.1);
  const fx = ox + td.depth / ns + 40;   // the end flange, seen from the stringer: depth across, the return down
  const fh = td.fold || 40;
  S.rect(fx, Y(-fh), fx + td.depth / ns, Y(0), STYLE.outline);
  if (td.bolted) for (const a of td.holeAt) S.C([fx + a / ns, Y(-fh / 2)], Math.max(0.5, td.holeD / 2 / ns), { w: 0.25 });
  S.dimH(fx, fx + td.depth / ns, Y(-fh) - 8, Y(-fh), td.depth, 'tread');
  if (td.bolted) S.dimH(fx, fx + td.holeAt[0] / ns, Y(0) + 6, Y(0), td.holeAt[0], 'tread');
  let ny = Y(-(td.fold || 40)) - 22;   // under the section's dimensions
  const notes = [t('sheet.stair.tread.t', { type: t('app.stair.gen.tread.' + td.type), t: td.t, depth: fmt(td.depth), width: fmt(td.width), count: td.count })];
  if (td.fold) notes.push(t('sheet.stair.tread.fold', { fold: td.fold }));
  if (td.bolted) notes.push(t('sheet.stair.tread.holes', { d: td.holeD, a: td.holeAt[0], b: td.holeAt[1] }));
  else notes.push(t('sheet.stair.tread.weld'));
  if (td.bar) notes.push(t('sheet.stair.tread.bar', td.bar));
  notes.push(t('sheet.stair.note'));
  for (const n of notes) { S.T(n, 28, ny, 2.1); ny -= 4.4; }
  return { id: 'stair:' + st.id, kind: 'stair', title: t('sheet.stair.title', { id: asm }), scale: ratio(nx) + ' / ' + ratio(ns), S, sortKey: i };
}
/** The numbers the tread detail draws; steelstair.js treadDetail, kept next to the drawing. */
const treadDetailOf = (g) => {
  const rec = g.rec, tr = rec.tread, bolted = rec.fix === 'bolt' || (rec.fix === 'auto' && rec.treadType !== 'chequer'), depth = g.going + tr.nosing;
  return { type: rec.treadType, width: rec.width, depth: Math.round(depth * 10) / 10, t: rec.treadType === 'grating' ? Math.round((tr.barDepth * tr.barT / tr.barPitch) * 100) / 100 : tr.t, nosing: tr.nosing, fold: rec.treadType === 'folded' ? tr.fold : 0,
    bolted, holeD: tr.bolt + 2, holeAt: [0.3, 0.7].map((f) => Math.round((f * depth) * 10) / 10), bar: rec.treadType === 'grating' ? { depth: tr.barDepth, t: tr.barT, pitch: tr.barPitch } : null, count: g.stats.treadCount };
};

/**
 * Holes in a view: paper axes i, j of the local [x, u, v] point, view axis k. A hole whose axis runs into
 * the view is a circle with crosshair center lines; one square to the view is a pair of hidden lines
 * through the thickness it goes through. r is paper mm per model mm for hole sizes (the across scale).
 */
function drawHoles(S, holes, i, j, k, Fi, Fj, r) {
  for (const h of holes) {
    const a = h.a;
    const c = [Fi(h.c[i]), Fj(h.c[j])];
    if (Math.abs(a[k]) > 0.99) {
      const rr = Math.max(0.5, h.d / 2 * r);
      if (h.way) S.P(slotLine(h.sl, h.d).map(([x, y]) => [c[0] + (x * h.way[i] - y * h.way[j]) * r, c[1] + (x * h.way[j] + y * h.way[i]) * r]), { w: 0.3, closed: true }); else   // Manafe3 (IFC fabrication data): a slot
      S.C(c, rr, { w: 0.3 });
      S.P([[c[0] - rr - 1, c[1]], [c[0] + rr + 1, c[1]]], STYLE.center);
      S.P([[c[0], c[1] - rr - 1], [c[0], c[1] + rr + 1]], STYLE.center);
    } else if (Math.abs(a[k]) < 0.01) {
      // axis direction on paper, and the hole's sides either side of it
      const ai = a[i], aj = a[j];
      const half = h.t / 2, rad = h.d / 2;
      const P = (s, n) => [Fi(h.c[i] + ai * s - aj * n), Fj(h.c[j] + aj * s + ai * n)];
      for (const n of [-rad, rad]) S.P([P(-half, n), P(half, n)], STYLE.hidden);
      S.P([P(-half - 2 / r * 0.5, 0), P(half + 2 / r * 0.5, 0)], STYLE.center);
    }
  }
}


// ---------------------------------------------------------------------------------------------
// Field connections

/** A field fillet weld (AWS A2.4): the flag at the knee stands for site work. Arrow at tip, reference line to the right (dir 1) or left. */
function fieldWeld(S, tip, size, dir) {
  const k = [tip[0] + dir * 7, tip[1] + 9], x0 = Math.min(k[0], k[0] + dir * 14), a = Math.atan2(9, dir * 7), ca = Math.cos(a), sa = Math.sin(a);
  S.P([tip, k, [k[0] + dir * 14, k[1]]], { w: 0.18 });
  S.P([tip, [tip[0] + 1.6 * ca - 0.55 * sa, tip[1] + 1.6 * sa + 0.55 * ca], [tip[0] + 1.6 * ca + 0.55 * sa, tip[1] + 1.6 * sa - 0.55 * ca]], { w: 0.18, closed: true, fill: true });
  for (const sg of [1, -1]) {   // both sides of the plate; the upright leg always on the left
    S.P([[x0 + 7, k[1]], [x0 + 7, k[1] + sg * 2.6], [x0 + 9.6, k[1]]], { w: 0.18 });
    S.T(String(size), x0 + 6.2, sg > 0 ? k[1] + 0.8 : k[1] - 2.6, 2, { align: 'right' });
  }
  S.P([k, [k[0], k[1] + 5.5]], { w: 0.18 });
  S.P([[k[0], k[1] + 5.5], [k[0] + dir * 3, k[1] + 4.5], [k[0], k[1] + 3.5]], { w: 0.18, fill: true, closed: true });
  S.taken.push({ x0: x0 - 0.5, x1: x0 + 14.5, y0: k[1] - 3.2, y1: k[1] + 6 });
}

/** One view of a connection at (cx, cy) on the sheet, at 1:n: its lines, its members' marks, and the bolts' dimensions. */
function detailView(S, g, v, cx, cy, n, marks, main) {
  const mx = (v.win[0] + v.win[1]) / 2, my = (v.win[2] + v.win[3]) / 2, X = (x) => cx + (x - mx) / n, Y = (y) => cy + (y - my) / n;
  const M = (p) => [X(p[0]), Y(p[1])], loc = (p) => { const q = sub(p, g.o); return [dot(q, v.R), dot(q, v.U)]; };
  const { lines, cut, breaks } = viewOf(g.solids, { o: g.o, ...v });
  for (const l of lines) S.P(l.map(M), STYLE.outline);
  const [rx0, rx1, ry0, ry1] = [X(v.win[0]), X(v.win[1]), Y(v.win[2]), Y(v.win[3])];
  for (const p of [...g.parts, ...g.plates]) S.region('part:' + p.id, [[rx0, ry0], [rx1, ry0], [rx1, ry1], [rx0, ry1]]);   // a change of any of them clouds the detail
  for (const l of cut) S.P(l.map(M), STYLE.thick);
  for (const [a, b] of breaks.map((q) => q.map(M))) {   // a break line: past the member both ways, a zigzag in the middle
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), e = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], q = (d, o) => [a[0] + e[0] * d - e[1] * o, a[1] + e[1] * d + e[0] * o];
    S.P([q(-1.5, 0), q(L / 2 - 1, 0), q(L / 2 - 0.4, 1.4), q(L / 2 + 0.4, -1.4), q(L / 2 + 1, 0), q(L + 1.5, 0)], STYLE.thin);
  }
  // bolts seen end on: their center lines, and the rows with the edges of the plate they go through
  const on = g.bolts.filter((b) => Math.abs(dot(b.axis, v.N)) > 0.99), faced = g.plates.filter((p) => Math.abs(dot(p.frame.v, v.N)) > 0.99);
  for (const b of on) { const [x, y] = M(loc(b.head)), r = Math.max(1.4, b.d / n + 0.6); S.P([[x - r, y], [x + r, y]], STYLE.center); S.P([[x, y - r], [x, y + r]], STYLE.center); }
  let low = Y(v.win[2]), left = X(v.win[0]);
  if (on.length && g.type !== 'gusset') {
    const at = on.map((b) => loc(b.head)), near = faced.filter((p) => { const q = worldCorners(p).map(loc); return at.some(([x, y]) => x > Math.min(...q.map((c) => c[0])) && x < Math.max(...q.map((c) => c[0])) && y > Math.min(...q.map((c) => c[1])) && y < Math.max(...q.map((c) => c[1]))); });
    const edge = near.flatMap((p) => worldCorners(p).map(loc));
    const xs = uniq([...at.map((q) => q[0]), ...(edge.length ? [Math.min(...edge.map((q) => q[0])), Math.max(...edge.map((q) => q[0]))] : [])], 1), ys = uniq([...at.map((q) => q[1]), ...(edge.length ? [Math.min(...edge.map((q) => q[1])), Math.max(...edge.map((q) => q[1]))] : [])], 1);
    if (xs.length > 1) { S.chainH(xs, X, low - 4, low - 1, -5, 'field'); low -= xs.length > 2 ? 9 : 4; }
    if (ys.length > 1) { S.chainV(ys, Y, left - 4, left - 1, -5, 'field'); left -= ys.length > 2 ? 9 : 4; }
  }
  if (main) for (const p of g.parts) {   // each member's mark and section where the window cuts it
    const a = loc(toWorld(p.frame, 0, 0, 0, p.voff)), b = loc(toWorld(p.frame, p.length, 0, 0, p.voff)), d = [b[0] - a[0], b[1] - a[1]], L = Math.hypot(...d);
    if (L < 1) continue;
    const ks = [0, 1].flatMap((i) => [v.win[2 * i], v.win[2 * i + 1]].map((w) => (Math.abs(d[i]) > 1e-6 ? (w - a[i]) / d[i] : null))).filter((k) => k !== null && k > 0 && k < 1).map((k) => [a[0] + d[0] * k, a[1] + d[1] * k]).filter((q) => q[0] > v.win[0] - 1 && q[0] < v.win[1] + 1 && q[1] > v.win[2] - 1 && q[1] < v.win[3] + 1);
    if (!ks.length) continue;
    // beyond the cut: over it at the top, beside it on the right; on the left, over the member, clear of the dimensions
    const text = (marks.partMark.get(p.id) || '') + ' ' + p.profileName, [x1, y1] = [X(v.win[1]), Y(v.win[3])];
    const ends = ks.map(M), top = ends.find((q) => q[1] > y1 - 1), right = ends.find((q) => q[0] > x1 - 1), q = right && Math.abs(d[0]) > Math.abs(d[1]) ? right : top || right || ends[0];
    S.labelFree(text, q === right ? [[q[0] + 2, q[1] - 0.8, {}], [q[0] + 2, q[1] + 3, {}], [q[0] + 2, q[1] - 4.6, {}]] : q === top ? [[q[0], q[1] + 2.2, { align: 'center' }]] : [[q[0], Math.min(y1 + 2, q[1] + p.profile.depth / 2 / n + 4.5 + 18 * Math.abs(d[1] / d[0])), {}], [q[0], Y(v.win[2]) - 4, {}]]);
  }
  return { X, Y, loc, left, low };
}

/** The field connections, one detail of each kind, as many to a sheet as fit. */
export function fieldSheets(state, built, marks) {
  const types = fieldTypes(state, built, marks);
  if (!types.length) return [];
  const aw = AREA.x1 - AREA.x0, ah = AREA.y1 - AREA.y0, cols = Math.max(1, Math.floor(aw / 180)), rows = Math.max(1, Math.floor(ah / 100)), cw = aw / cols, ch = ah / rows, per = cols * rows;
  const pages = Math.ceil(types.length / per), out = [];
  for (let k = 0; k < pages; k++) {
    const S = sheetBuilder(), scales = new Set(), title = t('sheet.field.title') + (pages > 1 ? ' ' + (k + 1) + ' / ' + pages : '');
    frameOfSheet(S);
    S.T(title, AREA.x0 + 2, AREA.y1 + 8, 3.5, { bold: true });
    S.T(t('sheet.field.sub'), AREA.x0 + 2, AREA.y1 + 3.5, 2);
    types.slice(k * per, (k + 1) * per).forEach((g, i) => {
      const x0 = AREA.x0 + (i % cols) * cw, y1 = AREA.y1 - 2 - Math.floor(i / cols) * ch, views = [g.main, g.side].filter(Boolean);
      const notes = [];
      const bolts = new Map();
      for (const b of g.bolts) { const q = [b.d, b.length, b.grade].join('|'); bolts.set(q, (bolts.get(q) || 0) + 1); }
      for (const [q, n] of bolts) { const [d, length, grade] = q.split('|'); notes.push(t('sheet.loose.bolt', { n, d, length, grade })); }
      for (const size of new Set(g.fieldWelds.map((w) => w.size))) notes.push(t('sheet.field.weld', { size }));
      const pl = new Map();
      for (const p of g.plates) { const m = marks.partMark.get(p.id) + '  ' + p.profileName + ' x ' + fmt(p.length) + '  ' + p.material; pl.set(m, (pl.get(m) || 0) + 1); }
      for (const [m, n] of pl) notes.push(n + ' × ' + m);
      const wide = views.reduce((w, v) => w + v.win[1] - v.win[0], 0), high = Math.max(...views.map((v) => v.win[3] - v.win[2]));
      const foot = 3.4 * Math.min(5, notes.length) + 5, n = SCALES.find((q) => wide / q <= cw - 10 - 18 * views.length && high / q <= ch - 26 - foot) || SCALES[SCALES.length - 1];
      scales.add(n);
      const name = 'D' + (k * per + i + 1), where = g.places.map((p) => p.a + '–' + p.b + (p.n > 1 ? ' ×' + p.n : ''));
      let list = '', shown = 0;
      for (const w of where) { const next = list + (shown ? ', ' : '') + w; if (shown && textWidth(next, 2.1) > cw - 60) break; list = next; shown++; }
      if (shown < where.length) list += ' ' + t('sheet.field.more', { n: where.length - shown });
      S.C([x0 + 6, y1 - 4.5], 4, { w: 0.35 });
      S.T(name, x0 + 6, y1 - 5.4, 2.6, { bold: true, align: 'center' });
      S.T(t('sheet.field.' + g.type) + '  ' + ratio(n), x0 + 12, y1 - 4, 3, { bold: true });
      S.T(t('sheet.field.places', { n: g.count }) + ': ' + list, x0 + 12, y1 - 8, 2.1);
      let x = x0 + 4;
      const free = (cw - 8 - 18 * views.length - wide / n) / (views.length + 1), cy = y1 - 13 - (ch - 26 - foot) / 2;
      views.forEach((v, j) => {
        x += free + 16;
        const w = (v.win[1] - v.win[0]) / n, r = detailView(S, g, v, x + w / 2, cy, n, marks, j === 0);
        if (j && v.cut) S.T(t('sheet.field.section'), x + w / 2, cy + (v.win[3] - v.win[2]) / 2 / n + 2, 2.1, { align: 'center', bold: true });
        else if (j) S.T(t('sheet.view.top'), x + w / 2, cy + (v.win[3] - v.win[2]) / 2 / n + 2, 2.1, { align: 'center', bold: true });
        if (!j) for (const wd of g.fieldWelds) {   // the arrow on the plate's edge where the brace runs over it
          const brace = g.parts.find((p) => wd.between.includes(p.id)), plate = g.plates.find((p) => wd.between.includes(p.id));
          if (!brace || !plate) continue;
          const e = [brace.start, brace.end].sort((a, b) => len(sub(a, g.o)) - len(sub(b, g.o)))[0], q = r.loc(e), side = brace.profile.depth / 2, dir = r.loc(add(brace.frame.o, mul(brace.frame.x, brace.length)));
          const b0 = r.loc(brace.frame.o), L = Math.hypot(dir[0] - b0[0], dir[1] - b0[1]) || 1, nrm = [-(dir[1] - b0[1]) / L, (dir[0] - b0[0]) / L], sg = nrm[1] >= 0 ? 1 : -1;
          const far = len(sub(brace.start, g.o)) < len(sub(brace.end, g.o)) ? 1 : -1, along = [(dir[0] - b0[0]) / L * far * 40, (dir[1] - b0[1]) / L * far * 40];
          fieldWeld(S, [r.X(q[0] + along[0] + sg * nrm[0] * side), r.Y(q[1] + along[1] + sg * nrm[1] * side)], wd.size, nrm[0] * sg <= 0 ? -1 : 1);
        }
        x += w;
      });
      let y = y1 - ch + 4 + foot - 5;
      notes.slice(0, 5).forEach((s, j) => { S.T(s, x0 + 4, y, 2.1); y -= 3.4; if (j === 4 && notes.length > 5) S.T('…', x0 + 4, y + 1, 2.1); });
    });
    out.push({ id: 'field:' + (k + 1), kind: 'field', title, scale: scales.size === 1 ? ratio([...scales][0]) : t('sheet.field.scales'), S, sortKey: k, field: types.slice(k * per, (k + 1) * per).map((g) => ({ type: g.type, count: g.count, places: g.places })) });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Anchor bolt plan (0.4 D18)

const DIAG_ROOM = 24;   // mm on the paper: a bay's diagonals are drawn from this length up, so their figure fits beside the marks

/**
 * The diagonals a layout is squared with: { bays: [{ x0, y0, x1, y1, d }], overall: { from, to, d } }, from and to
 * naming opposite corners as A/1; null with fewer than two grids each way. Grids are square to each other, so the
 * two diagonals of a bay are the same length: one figure says both.
 */
export function anchorDiagonals(grids) {
  const byAt = (list) => [...list].sort((a, b) => a.at - b.at), gx = byAt(grids.x), gy = byAt(grids.y);
  if (gx.length < 2 || gy.length < 2) return null;
  const bays = [];
  for (let i = 1; i < gx.length; i++) for (let j = 1; j < gy.length; j++) {
    const [x0, x1, y0, y1] = [gx[i - 1].at, gx[i].at, gy[j - 1].at, gy[j].at];
    if (x1 - x0 > 0.5 && y1 - y0 > 0.5) bays.push({ x0, y0, x1, y1, d: Math.hypot(x1 - x0, y1 - y0) });
  }
  const [a, b, c, d] = [gx[0], gx[gx.length - 1], gy[0], gy[gy.length - 1]];
  return { bays, overall: { from: c.label + '/' + a.label, to: d.label + '/' + b.label, d: Math.hypot(b.at - a.at, d.at - c.at) } };
}

/**
 * The anchor bolt plan: every base plate in plan with its column's section and its rods, the grids with chained
 * dimensions, a typical detail per rod pattern at a larger scale (rod spacing, edge distances, the column's center
 * lines), and two schedules: anchor rods by mark (quantity, diameter, length, projection above the plate, embedment,
 * grade) and base plates by grid (plate mark and size, pattern, rods, top of plate). Rod groups are set out from the
 * grid intersection their column stands on; a group off it says by how much. Each bay carries its diagonals, drawn
 * and figured where there is room, and a note gives the one from corner to corner: equal diagonals mean a square
 * layout. Null when there are no base plates.
 */
export function anchorSheet(state, built, marks, i) {
  const conns = state.connections.filter((c) => c.type === 'baseplate');
  const groups = [];
  for (const c of conns) {
    const plate = built.byId.get(c.id + '.plate'), col = built.byId.get(c.column) || built.byId.get(plate?.attachTo);   // Manafe3 (field fix 10): a built-up column = its bottom segment's web
    const rods = built.bolts.filter((b) => b.conn === c.id && b.kind === 'ANCHORBOLT');
    if (!plate || !col || !rods.length) continue;
    const p = c.params;
    groups.push({ c, plate, col, rods, p, top: Math.max(...rods.map((r) => r.head[2])) - p.projection });
  }
  if (!groups.length) return null;
  // marks: rods by (diameter, length, projection, embedment, grade); patterns by (sx, sy, plate size, rods)
  const rodKey = (g) => [g.p.rodD, g.rods[0].length, g.p.projection, g.p.embed, g.p.grade].join('|');
  const patKey = (g) => [g.p.sx, g.p.sy, g.plate.profileName, g.plate.length, g.rods.length, g.p.hole].join('|');
  const rodMark = new Map(), patMark = new Map();
  for (const g of groups) { if (!rodMark.has(rodKey(g))) rodMark.set(rodKey(g), 'R' + (rodMark.size + 1)); if (!patMark.has(patKey(g))) patMark.set(patKey(g), 'BP' + (patMark.size + 1)); }
  const gx = state.grids.x, gy = state.grids.y;
  const near = (list, v) => list.reduce((b, g) => (!b || Math.abs(g.at - v) < Math.abs(b.at - v) ? g : b), null);
  const where = (g) => { const x = near(gx, g.col.start[0]), y = near(gy, g.col.start[1]); return x && y && Math.abs(x.at - g.col.start[0]) < 0.5 && Math.abs(y.at - g.col.start[1]) < 0.5 ? y.label + '/' + x.label : '(' + fmt(g.col.start[0]) + ', ' + fmt(g.col.start[1]) + ')'; };

  const S = sheetBuilder();
  frameOfSheet(S);
  // tables on the right, the plan in what is left of the drawing area
  const rodRows = [[t('dwg.anchor.col.mark'), t('dwg.anchor.col.qty'), t('dwg.anchor.col.dia'), t('dwg.anchor.col.length'), t('dwg.anchor.col.proj'), t('dwg.anchor.col.embed'), t('dwg.anchor.col.grade')]];
  for (const [k, m] of rodMark) { const [d, len, pr, em, gr] = k.split('|'); rodRows.push([m, String(groups.filter((g) => rodKey(g) === k).reduce((t, g) => t + g.rods.length, 0)), d, len, pr, em, gr]); }
  const bpRows = [[t('dwg.anchor.col.grid'), t('dwg.anchor.col.column'), t('dwg.anchor.col.pattern'), t('dwg.anchor.col.plate'), t('dwg.anchor.col.rods'), t('dwg.anchor.col.top')]];
  for (const g of [...groups].sort((a, b) => where(a).localeCompare(where(b), 'en', { numeric: true }))) bpRows.push([where(g), marks.asmMark.get(marks.asmOf.get(g.col.id)) || '', patMark.get(patKey(g)), g.plate.profileName + ' x ' + fmt(g.plate.length), g.rods.length + ' ' + rodMark.get(rodKey(g)), (g.top >= 0 ? '+' : '') + fmt(g.top)]);
  const colW = (rows) => rows[0].map((_, c) => Math.max(...rows.map((r) => textWidth(r[c], 2.2, true))) + 3);
  const wR = colW(rodRows), wB = colW(bpRows);
  const tableW = Math.max(wR.reduce((a, b) => a + b, 0), wB.reduce((a, b) => a + b, 0));
  const right = AREA.x1, tx0 = right - Math.max(tableW, 70);
  const drawTable = (rows, widths, title, y) => {
    S.T(title, tx0, y, 2.8, { bold: true });
    y -= 5;
    rows.forEach((r, ri) => {
      let x = tx0;
      r.forEach((c, ci) => { S.T(c, x, y, 2.2, { bold: ri === 0 }); x += widths[ci]; });
      if (ri === 0) S.P([[tx0, y - 1.3], [tx0 + widths.reduce((a, b) => a + b, 0), y - 1.3]], STYLE.thin);
      y -= 4.4;
    });
    return y - 4;
  };
  let ty = AREA.y1 - 2;
  // typical pattern details, then the schedules
  // pattern details get what the schedules leave (at most 70 mm tall each, none under 30)
  const diags = anchorDiagonals(state.grids);
  const tablesH = (rodRows.length + bpRows.length) * 4.4 + 2 * 9 + (diags ? 16.4 : 10);   // the notes under them: two lines, four with diagonals
  const detW = Math.max(tableW, 70), detH = Math.min(70, (AREA.y1 - AREA.y0 - 6 - tablesH) / patMark.size - 10);
  for (const [k, pm] of patMark) {
    const g = groups.find((x) => patKey(x) === k);
    if (detH < 30) break;
    const cx = tx0 + detW / 2, cy = ty - 6 - detH / 2;
    const pl = hull(boxCorners(g.plate).map((w) => [w[0], w[1]]));
    const cc = [g.col.start[0], g.col.start[1]];
    const ext = Math.max(...pl.map((q) => Math.max(Math.abs(q[0] - cc[0]), Math.abs(q[1] - cc[1])))) * 2 + 60;
    const n = pickScale(ext, Math.min(detW, detH) - 14);
    const D = ([x, y]) => [cx + (x - cc[0]) / n, cy + (y - cc[1]) / n];
    S.P(pl.map(D), { ...STYLE.outline, closed: true });
    for (const loop of g.col.profile.loops) S.P(loop.map(([u, v]) => { const w = toWorld(g.col.frame, 0, u, v, g.col.voff); return D([w[0], w[1]]); }), { ...STYLE.thin, closed: true });
    const half = ext / 2 / n;
    S.P([[cx - half, cy], [cx + half, cy]], STYLE.center); S.P([[cx, cy - half], [cx, cy + half]], STYLE.center);
    const xs = uniq(g.rods.map((r) => r.head[0])), ys = uniq(g.rods.map((r) => r.head[1]));
    for (const r of g.rods) { const q = D([r.head[0], r.head[1]]); S.C(q, Math.max(0.5, g.p.rodD / 2 / n), { w: 0.3 }); }
    const px = pl.map((q) => q[0]), py = pl.map((q) => q[1]);
    S.chainH(uniq([Math.min(...px), ...xs, Math.max(...px)]), (v) => D([v, 0])[0], cy - half - 3, D([0, Math.min(...py)])[1] - 1, -5, 'anchor');
    S.chainV(uniq([Math.min(...py), ...ys, Math.max(...py)]), (v) => D([0, v])[1], cx - half - 3, D([Math.min(...px), 0])[0] - 1, -5, 'anchor');
    S.T(pm + '  ' + ratio(n), tx0, ty, 2.6, { bold: true });
    S.T(t('dwg.anchor.typical', { n: g.rods.length, mark: rodMark.get(rodKey(g)), hole: fmt(g.p.hole) }), tx0 + 22, ty, 2.1);
    ty -= detH + 10;
  }
  ty = drawTable(rodRows, wR, t('dwg.anchor.rods'), ty);
  ty = drawTable(bpRows, wB, t('dwg.anchor.plates'), ty);
  S.T(t('dwg.anchor.note1'), tx0, ty, 1.9);
  S.T(t('dwg.anchor.note2'), tx0, ty - 3.2, 1.9);
  if (diags) {
    const { from, to, d } = diags.overall;
    S.T(t('dwg.anchor.note3'), tx0, ty - 6.4, 1.9);
    S.T(t('dwg.anchor.note4', { from, to, d: fmt(d) }), tx0, ty - 9.6, 1.9);
  }

  // the plan: plates, column sections, rods, grids with chained dimensions
  const pts = groups.flatMap((g) => boxCorners(g.plate).map((w) => [w[0], w[1]]));
  let bb = { x0: Math.min(...pts.map((q) => q[0])), y0: Math.min(...pts.map((q) => q[1])), x1: Math.max(...pts.map((q) => q[0])), y1: Math.max(...pts.map((q) => q[1])) };
  if (gx.length) bb = grow(bb, Math.min(...gx.map((g) => g.at)), bb.y0, Math.max(...gx.map((g) => g.at)), bb.y1);
  if (gy.length) bb = grow(bb, bb.x0, Math.min(...gy.map((g) => g.at)), bb.x1, Math.max(...gy.map((g) => g.at)));
  const saved = AREA;
  AREA = { ...AREA, x1: tx0 - 8 };
  const { s, M } = fit(bb, { l: gy.length ? 34 : 6, r: gy.length ? 18 : 6, b: gx.length ? 18 : 6, t: gx.length ? 34 : 6 });
  AREA = saved;
  const [px0, py0] = M([bb.x0, bb.y0]), [px1, py1] = M([bb.x1, bb.y1]);
  for (const g of gx) { const [x] = M([g.at, 0]); S.P([[x, py0 - 6], [x, py1 + 6]], STYLE.grid); gridBubble(S, [x, py1 + 10], g.label); gridBubble(S, [x, py0 - 10], g.label); }
  for (const g of gy) { const [, y] = M([0, g.at]); S.P([[px0 - 6, y], [px1 + 6, y]], STYLE.grid); gridBubble(S, [px0 - 10, y], g.label); gridBubble(S, [px1 + 10, y], g.label); }
  if (gx.length > 1) S.chainH(gx.map((g) => g.at), (v) => M([v, 0])[0], py1 + 19, py1 + 15, 7, 'grids');
  if (gy.length > 1) S.chainV(gy.map((g) => g.at), (v) => M([0, v])[1], px0 - 19, px0 - 15, -7, 'grids');
  for (const g of groups) {
    const pl = hull(boxCorners(g.plate).map((w) => [w[0], w[1]]));
    S.P(pl.map(M), { ...STYLE.outline, closed: true });
    S.region('part:' + g.plate.id, pl.map(M));
    for (const loop of g.col.profile.loops) S.P(loop.map(([u, v]) => { const w = toWorld(g.col.frame, 0, u, v, g.col.voff); return M([w[0], w[1]]); }), { ...STYLE.thin, closed: true });
    for (const r of g.rods) S.C(M([r.head[0], r.head[1]]), Math.max(0.4, g.p.rodD / 2 / s), { w: 0.25 });
    const cx = g.rods.reduce((t, r) => t + r.head[0], 0) / g.rods.length, cy = g.rods.reduce((t, r) => t + r.head[1], 0) / g.rods.length;
    const off = Math.hypot(cx - g.col.start[0], cy - g.col.start[1]) > 0.5 ? ' ' + t('dwg.anchor.off', { x: fmt(cx - g.col.start[0]), y: fmt(cy - g.col.start[1]) }) : '';
    const q = pl.map(M), x1 = Math.max(...q.map((v) => v[0])), y1 = Math.max(...q.map((v) => v[1])), x0 = Math.min(...q.map((v) => v[0])), y0 = Math.min(...q.map((v) => v[1]));
    S.labelFree(patMark.get(patKey(g)) + off, [[x1 + 1, y1 + 0.8, {}], [x0 - 1, y1 + 0.8, { align: 'right' }], [x1 + 1, y0 - 3, {}], [x0 - 1, y0 - 3, { align: 'right' }]]);
  }
  // the bays' diagonals, last: their figures keep clear of the pattern marks
  for (const b of diags ? diags.bays : []) {
    const [a, c] = [M([b.x0, b.y0]), M([b.x1, b.y1])], len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (len < DIAG_ROOM) continue;
    const at = (p, q, k) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
    for (const [p, q] of [[a, c], [[a[0], c[1]], [c[0], a[1]]]]) S.P([at(p, q, 0.08), at(p, q, 0.92)], STYLE.center);
    const rot = Math.atan2(c[1] - a[1], c[0] - a[0]), off = [-Math.sin(rot) * 0.7, Math.cos(rot) * 0.7];
    S.labelFree(fmt(b.d), [0.72, 0.28, 0.64, 0.36].map((k) => { const q = at(a, c, k); return [q[0] + off[0], q[1] + off[1], { align: 'center', rot }]; }));
  }
  const lowest = Math.min(...groups.map((g) => g.top));
  S.T(t('dwg.anchor.title') + '  ' + ratio(s), AREA.x0 + 2, AREA.y1 + 8, 3.5, { bold: true });
  S.T(t('dwg.anchor.sub', { z: (lowest >= 0 ? '+' : '') + fmt(lowest) }), AREA.x0 + 2, AREA.y1 + 3.5, 2);
  return { id: 'anchor', kind: 'anchor', title: t('dwg.anchor.title'), scale: ratio(s), S, sortKey: i, rods: { marks: [...rodMark.values()], count: groups.reduce((t, g) => t + g.rods.length, 0), rows: rodRows, plates: bpRows } };
}

// ---------------------------------------------------------------------------------------------

/** The model ref printed in title blocks: CRC-32 of the model text, 8 hex digits. */
export function modelRef(state) {
  return crc32(new TextEncoder().encode(JSON.stringify(state))).toString(16).toUpperCase().padStart(8, '0');
}

/** Every GA plan and elevation, then every assembly drawing, with title blocks. */
export function drawingSet(state, built, marks, { date = '', paper = DEFAULT_PAPER, hiddenLines = true, titleBlock: ptb = null, m3 = null } = {}) {   // ptb: the project's title block (0.10); m3: Manafe3's drawing settings
  OPT = m3 ? cleanDrawingSettings(m3) : UPSTREAM;   // Manafe3 (field fixes 18, 19, 24)
  FIXED = state.m3complete ? (ids) => fixLines(state, built.parts.filter((p) => p.member && ids.includes(marks.asmOf.get(p.id))).map((p) => p.member)) : null;   // Manafe3 (complete.js)
  F1NOTES = f1SheetNotes(state, built, marks);   // Manafe3 (F1 step 6)
  usePaper(paper);
  HIDDEN = hiddenLines;
  try { return makeSet(state, built, marks, date, ptb, paper); } finally { OPT = UPSTREAM; CUR = null; usePaper(DEFAULT_PAPER); HIDDEN = true; F1NOTES = null; FIXED = null; }
}
/** The sheet's content hash (issues.js): CRC-32 of what is drawn, before the title block and revision table. */
function contentHash(items) {
  const r = (v) => Math.round(v * 100) / 100;
  const flat = items.map((it) => it.k === 'text' ? ['t', it.s, r(it.x), r(it.y), r(it.h), r(it.rot || 0), it.align] : it.k === 'circle' ? ['c', r(it.c[0]), r(it.c[1]), r(it.r)] : ['p', it.pts.map((p) => [r(p[0]), r(p[1])]), it.closed, it.dash]);
  return crc32(new TextEncoder().encode(JSON.stringify(flat))).toString(16).toUpperCase().padStart(8, '0');
}

/**
 * Prints of every part and footing (0.4 D19), CRC-32 of what a sheet shows of it, so a cloud marks only a change you can
 * see there: { detail (assembly drawings, anchor plan): profile, material, ends, turn, holes, cuts; ga (plans and
 * elevations, which draw no holes or copes): profile, material, ends, turn, and the assembly mark written beside it }.
 * A footing: its size, place, bars and mark.
 */
export function partPrints(built, marks) {
  const r = (v) => Math.round(v * 10) / 10;
  const crc = (o) => crc32(new TextEncoder().encode(JSON.stringify(o))).toString(16).toUpperCase().padStart(8, '0');
  const detail = new Map(), ga = new Map();
  for (const p of built.parts) {
    const body = [p.profileName, p.material, p.start.map(r), p.end.map(r), r(p.rotation || 0), r(p.voff || 0), r(p.length)];
    detail.set('part:' + p.id, crc([...body, p.holes.map((h) => [h.face, r(h.x), r(h.y), r(h.d), ...(h.sl ? [r(h.sl), r(h.sa)] : [])]), (p.cuts || []).map((c) => [c.kind, c.end, c.side, r(c.length), r(c.depth)])]));
    ga.set('part:' + p.id, crc([...body, marks.asmOf.get(p.id) === p.id ? marks.asmMark.get(p.id) || '' : '']));
  }
  for (const ft of built.footings || []) { const { id, ...f } = ft.f; const v = crc([f, marks.footingMark?.get(id) || '']); detail.set('footing:' + id, v); ga.set('footing:' + id, v); }
  return { detail, ga };
}

/**
 * Revision clouds (0.4 D19) round every region whose part is new or changed since the sheet's cloud base (issues.js
 * cloudBase), each with a revision triangle carrying the revision letter. Scalloped: arcs bulging outward, about 4 mm.
 * Drawn after the content hash, so a cloud never counts as a change itself. Returns the clouds' boxes.
 */
function revisionClouds(S, prints, base) {
  const byKey = new Map();
  for (const g of S.regions) {
    if (base.parts[g.key] !== undefined && base.parts[g.key] === prints.get(g.key)) continue;
    (byKey.get(g.key) || byKey.set(g.key, []).get(g.key)).push(g);
  }
  const clouds = [];
  for (const [key, list] of byKey) for (const g of list) {
    const pad = 2.5;
    const b = { x0: Math.max(AREA.x0, g.x0 - pad), y0: Math.max(11, g.y0 - pad), x1: Math.min(SHEET.w - 11, g.x1 + pad), y1: Math.min(SHEET.h - 11, g.y1 + pad) };
    if (clouds.some((c) => c.key === key && c.x0 <= b.x0 + 0.1 && c.y0 <= b.y0 + 0.1 && c.x1 >= b.x1 - 0.1 && c.y1 >= b.y1 - 0.1)) continue;
    S.P(cloudPath(b), { w: 0.3, closed: true });
    // the revision triangle at the cloud's top right corner
    const tx = b.x1, ty = b.y1 + 0.6;
    S.P([[tx - 2.6, ty], [tx + 2.6, ty], [tx, ty + 4.5]], { w: 0.25, closed: true });
    S.T(base.rev, tx, ty + 0.9, 2, { align: 'center' });
    clouds.push({ key, ...b });
  }
  return clouds;
}
/** A closed scalloped outline round a box (counter-clockwise, arcs bulging out). */
function cloudPath(b) {
  const pts = [], side = (ax, ay, bx, by) => {
    const L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(L / 4)), nx = (by - ay) / L, ny = -(bx - ax) / L;   // outward normal (ccw)
    for (let i = 0; i < n; i++) for (let j = 0; j < 6; j++) {
      const f = (i + j / 6) / n, bulge = Math.sin(Math.PI * j / 6) * Math.min(1.3, L / n / 3);
      pts.push([ax + (bx - ax) * f + nx * bulge, ay + (by - ay) * f + ny * bulge]);
    }
  };
  side(b.x0, b.y0, b.x1, b.y0); side(b.x1, b.y0, b.x1, b.y1); side(b.x1, b.y1, b.x0, b.y1); side(b.x0, b.y1, b.x0, b.y0);
  return pts;
}

/** The revision table beside the title block (to its left, in the bottom band): latest issue first, at most 6 rows. */
function revisionTable(S, log) {
  if (!log.length) return;
  const x1 = SHEET.w - 172, x0 = x1 - 108, h = 5.2;
  // as many rows (up to 6) as fit under whatever is already drawn in that corner (a small sheet's part list)
  let low = 52;
  for (const it of S.items) {
    const ys = it.k === 'text' ? (() => { const b = textBox(it.s, it.x, it.y, it.h, it); return b.x1 > x0 && b.x0 < x1 ? [b.y0] : []; })()
      : it.k === 'circle' ? (it.c[0] + it.r > x0 && it.c[0] - it.r < x1 ? [it.c[1] - it.r] : []) : it.pts.filter((p) => p[0] > x0 && p[0] < x1).map((p) => p[1]);
    for (const y of ys) if (y > 11 && y < low + 1.5) low = Math.min(low, y - 1.5);
  }
  const fit = Math.floor((low - 10) / h) - 1;
  if (fit < 1) return;
  const rows = log.slice(-Math.min(6, fit)).reverse();
  const y1 = Math.min(52, low), y0 = y1 - h * (rows.length + 1);
  S.rect(x0, y0, x1, y1, STYLE.thin);
  S.P([[x0 + 12, y0], [x0 + 12, y1]], STYLE.thin); S.P([[x0 + 33, y0], [x0 + 33, y1]], STYLE.thin);
  for (const [s, x] of [[t('dwg.rev.rev'), x0 + 2], [t('dwg.rev.date'), x0 + 14], [t('dwg.rev.desc'), x0 + 35]]) S.T(s, x, y1 - h + 1.6, 2, { bold: true });
  S.P([[x0, y1 - h], [x1, y1 - h]], STYLE.thin);
  rows.forEach((r, i) => {
    const y = y1 - h * (i + 2) + 1.6;
    S.T(r.rev, x0 + 2, y, 2.2, { bold: i === 0 }); S.T(r.date, x0 + 14, y, 2); S.T(String(r.note || '').slice(0, 40), x0 + 35, y, 2);
  });
}

const memberLength = (state, part) => { const m = state.members.find((q) => q.id === part.member); return m ? len(sub(m.end, m.start)) : 0; };
/** Manafe3 (imported buildings): frame lines with the same steel and marks on them share one sheet, which names them all. */
function oneOfEachFrame(raw) {
  const first = new Map();
  for (let i = 0; i < raw.length; i++) {
    const r = raw[i];
    if (r.kind !== 'elevation') continue;
    const label = r.id.split(':').slice(2).join(':'), key = r.id.split(':')[1] + contentHash(r.S.items.filter((it) => !(it.k === 'text' && it.m3line)));
    const f = first.get(key);
    if (!f) { first.set(key, { r, labels: [label] }); continue; }
    f.labels.push(label); raw.splice(i--, 1);
  }
  for (const { r, labels } of first.values()) if (labels.length > 1) {
    const also = `Grid lines ${labels.join(', ')}`;   // i18n-ignore: Manafe3 words
    r.title = also; r.S.items.find((it) => it.m3line).s = also + '  ' + r.scale;
  }
}

/** Manafe3 (F2 batch 1): the upstream assembly sheet of the column "Connection parts…" detailed, as a PREVIEW: stamped NOT FOR
 *  ISSUE (built-up assembly sheets proper are Phase 6; the web is drawn by its bounding box). */
export const M3_IFC_STAMP = 'NOT FOR ISSUE - as modelled in the imported IFC file; bolts, holes and weld sizes are not in it and are not shown';   // Manafe3 (imported assemblies)
export const M3_PREVIEW_STAMP = 'PREVIEW - NOT FOR ISSUE (connection parts and welds from the engine; its checks are not verified)';
function m3Preview(sh, stamp = M3_PREVIEW_STAMP) {
  if (!sh) return sh;
  sh.S.T(stamp, 16, 14, SHEET.k > 1 ? 4 : 2.8, { bold: true });   // bottom left, clear of the heading and the part list   // i18n-ignore: Manafe3 words
  sh.title = (sh.title || '') + ' - PREVIEW, NOT FOR ISSUE';   // i18n-ignore: Manafe3 words
  sh.m3preview = true;
  return sh;
}

/** Manafe3 (IFC fabrication data): the stamp of a file that has holes and weld sizes, and what its shop sheets say is still missing. */
export const M3_IFC_FAB_STAMP = 'NOT FOR ISSUE - holes, bolts and plate welds are as the imported IFC file gives them; Manafe3 has not checked the design';   // i18n-ignore: Manafe3 words
const FAB_MISSING = 'NOT IN THE IFC FILE: the weld between web and flanges. Get it from the designer before welding. CONFIRM what is marked ASSUMED.';   // i18n-ignore: Manafe3 words
const M3_IFC_HOLES_STAMP = 'NOT FOR ISSUE - holes are as the imported IFC file gives them; weld sizes are not in it. Manafe3 has not checked the design';   // i18n-ignore: Manafe3 words
const WELDS_MISSING = 'NOT IN THE IFC FILE: weld sizes. Get them from the designer before welding.';   // i18n-ignore: Manafe3 words
const webWeldLine = (state, main) => { const w = state.members.find((q) => q.id === main.member)?.m3wf; return w ? `Weld web to flanges: ${w.cjp ? 'complete penetration' : w.s + ' both sides'}, full length (ASSUMED by Manafe3, see the sheet "Assumptions and open points")` : FAB_MISSING; };   // Manafe3 (complete.js); i18n-ignore
const hasFab = (state) => state.members.some((m) => m.holes?.length), hasWelds = (state) => state.members.some((m) => m.m3fwelds);
const DONE_STAMP = 'NOT FOR ISSUE - from the imported IFC file, completed by Manafe3: see the sheet "Assumptions and open points". Manafe3 has not checked the design';   // i18n-ignore: Manafe3 words
const ifcStamp = (state) => (state.m3complete ? DONE_STAMP : !hasFab(state) ? M3_IFC_STAMP : hasWelds(state) ? M3_IFC_FAB_STAMP : M3_IFC_HOLES_STAMP);
/** A plate's welds from the file in a few words: "8 both sides at flanges, 6 both sides at web". */
function weldShort(rows) {
  const where = (w) => (rows.length < 2 ? '' : /flange/i.test(w.where) ? ' at flanges' : /web/i.test(w.where) ? ' at web' : '');   // i18n-ignore: Manafe3 words
  return [...new Set(rows.map((w) => `${w.size}${w.around ? ' all round' : w.both ? ' both sides' : ' one side'}${w.site ? ' FIELD' : ''}${where(w)}${/ASSUMED/.test(w.status) ? ' (ASSUMED)' : ''}`))].join(', ');   // i18n-ignore: Manafe3 words
}
/** Manafe3 (imported buildings): a model read from another program's IFC with built-up members in it. */
const fromFile = (state) => state.members.some((q) => q.bu?.fileSizes);
/** Manafe3 (imported buildings): the parts in a 3D view, at most `room` = { x0, y0, x1, y1 } on the paper. Returns the scale. */
function drawIso(S, parts, room, style = { w: 0.13 }, opts = {}) {
  const v = isoView(parts, opts), W = v.bbox.x1 - v.bbox.x0, H = v.bbox.y1 - v.bbox.y0;
  const s = Math.max(W / (room.x1 - room.x0), H / (room.y1 - room.y0));   // not to scale: it fills its room
  const ox = (room.x0 + room.x1) / 2 - (v.bbox.x0 + v.bbox.x1) / 2 / s, oy = (room.y0 + room.y1) / 2 - (v.bbox.y0 + v.bbox.y1) / 2 / s;
  for (const l of isoLines(v, s)) S.P(l.map(([x, y]) => [ox + x / s, oy + y / s]), style);
  return s;
}
function isoSheet(state, built) {
  const S = sheetBuilder();
  frameOfSheet(S);
  drawIso(S, built.parts.filter((p) => !p.hardware), { x0: AREA.x0 + 4, y0: AREA.y0 + 2, x1: AREA.x1 - 4, y1: AREA.y1 - 2 });
  S.T('3D view of the model', AREA.x0 + 2, AREA.y1 + 8, 3.5, { bold: true });   // i18n-ignore: Manafe3 words
  S.T('Seen from the front left corner, above; hidden lines left out. Not to scale.', AREA.x0 + 2, AREA.y1 + 3.5, 2);   // i18n-ignore: Manafe3 words
  return { id: 'view3d', kind: 'plan', title: '3D view', scale: '-', S, sortKey: -1 };   // i18n-ignore: Manafe3 words
}
/** Manafe3 (imported buildings): what the file calls the members of an assembly mark: "Purlin", "Girt", … (its names without numbers and codes). */
function fileWords(state, built, row) {
  const seen = new Set(), known = [[/purlin/i, 'Purlin'], [/girt/i, 'Girt'], [/eave (strut|tie)/i, 'Eave strut'], [/bracing/i, 'Bracing'], [/strut/i, 'Strut'], [/joist/i, 'Joist'], [/runway|crane beam/i, 'Crane runway beam'], [/crane bracket/i, 'Crane bracket'], [/rafter/i, 'Rafter'], [/gable post/i, 'Gable post'], [/mezz(anine)? column/i, 'Mezzanine column'], [/mezz(anine)? beam/i, 'Mezzanine beam'], [/column/i, 'Column']];   // i18n-ignore: Manafe3 words
  const byId = new Map(state.members.map((m) => [m.id, m.name || '']));
  for (const id of row.ids) { const n = byId.get(built.byId.get(id)?.member) || '', w = known.find(([re]) => re.test(n)); seen.add(w ? w[1] : ''); }
  return seen.size && !seen.has('') ? [...seen].sort().join(' / ') : null;
}

function makeSet(state, built, marks, date, ptb = null, setPaper = DEFAULT_PAPER) {   // Manafe3: setPaper (field fix 19)
  const file = fromFile(state);   // Manafe3 (imported buildings)
  if (file && OPT !== UPSTREAM) OPT = { ...OPT, lightMarks: true };
  const ref = modelRef(state);
  const raw = [];
  // Manafe3 (field fix 19): each sheet on its own paper — chosen for it, else GA sheets on the GA paper (A1), else the set's
  const on = (id, ga, make) => { CUR = id; usePaper(OPT.sheets[id]?.paper || (typeof ga === 'string' ? ga : ga && OPT.gaPaper) || setPaper); const s = make(); if (s) { s.paper = SHEET.key; raw.push(s); } };
  if (file) on('view3d', true, () => isoSheet(state, built));
  if (file && hasFab(state)) on('notes', 'A1', () => { const S = sheetBuilder(); frameOfSheet(S); notesSheet(S, { W: SHEET.w, H: SHEET.h, state, built, holes: built.parts.flatMap((p) => (p.holes || []).map((h) => holeGeom(p, h))) }); return { id: 'notes', kind: 'plan', title: 'General notes', scale: '-', S, sortKey: 0 }; });   // Manafe3 (IFC fabrication data); i18n-ignore
  if (state.m3complete) {   // Manafe3 (complete.js): what was assumed, and a sheet for each proposal
    const o = () => ({ W: SHEET.w, H: SHEET.h, state, built, markOf: (id) => { const p = built.parts.find((q) => q.member === id); return p ? marks.asmMark.get(marks.asmOf.get(p.id)) || marks.partMark.get(p.id) : null; } });
    const one = (id, title, draw) => on(id, 'A2', () => { const S = sheetBuilder(); frameOfSheet(S); draw(S); return { id, kind: 'plan', title, scale: '-', S, sortKey: 0 }; });
    one('assumed', 'Assumptions and open points', (S) => assumedSheet(S, o()));   // i18n-ignore: Manafe3 words
    for (const p of state.m3complete.proposals) one('proposal:' + p.id, `Proposal ${p.id}${p.approved ? '' : ', NOT APPROVED'}`, (S) => proposalSheet(S, p, o()));   // i18n-ignore: Manafe3 words
  }
  [...state.levels].sort((a, b) => a.z - b.z).forEach((lv, i) => on('plan:' + lv.name, true, () => planSheet(state, built, marks, lv, i)));
  for (const g of state.grids.y) on('elevation:y:' + g.label, true, () => elevationSheet(state, built, marks, g, 'y'));
  for (const g of state.grids.x) on('elevation:x:' + g.label, true, () => elevationSheet(state, built, marks, g, 'x'));
  if (file) oneOfEachFrame(raw);
  if (file && built.bolts.some((b) => b.loose)) {   // Manafe3 (IFC fabrication data): the anchor rods and the bolts of the file
    const list = built.bolts.filter((b) => b.loose).map((b) => ({ ...b, ...state.bolts.find((q) => q.id === b.loose) }));
    const one = (id, title, draw) => on(id, 'A1', () => { const S = sheetBuilder(); frameOfSheet(S); return draw(S, list, { W: SHEET.w, H: SHEET.h, state, built, marks }) ? { id, kind: 'plan', title, scale: '-', S, sortKey: 0 } : null; });
    one('anchor-rods', 'Anchor rods', anchorPlan); one('bolts', 'Bolt list', boltSheet);   // i18n-ignore: Manafe3 words
  }
  on('anchor', true, () => anchorSheet(state, built, marks, raw.length));
  // Manafe3 (0.16 merge): upstream's field connection detail sheets, on the set's paper
  { CUR = 'field'; usePaper(setPaper); for (const s of fieldSheets(state, built, marks)) { s.paper = SHEET.key; raw.push(s); } }
  const nGa = raw.length;
  const builtUpLeftOut = [];   // Manafe3 (changed file): the built-up members of a building without connection parts
  const m3pv = new Set(Object.keys(state.m3conn || {}));   // Manafe3 (F3): the buildings with their connection parts: every built-up member's sheet, on A2 (A1 when longer than 9 m)
  const shopFloor = (a) => {   // Manafe3 (imported buildings): how it goes together, and its plates to cut (manafe3/fab-sheet.js)
    const G = assemblyGeometry(built, marks, a.ids[0]), name = fileWords(state, built, a) || 'Assembly', id = 'assembly:' + a.mark;   // i18n-ignore: Manafe3 words
    const o = () => ({ W: SHEET.w, H: SHEET.h, markOf: (q) => marks.partMark.get(q), name, mark: a.mark, count: a.count, ...fab }), sheet = (S, key, title) => ({ id: id + ':' + key, kind: 'assembly', title: `${name} ${a.mark} - ${title}`, scale: '-', S, sortKey: 0 });
    const of = (k) => state.members.find((q) => q.id === built.byId.get(k)?.member), tags = a.ids.map((k) => of(k)?.m3tag).filter(Boolean);
    const says = [...new Set([a.ids[0], ...G.subs.map((q) => q.id)].map((k) => of(k)?.m3say).filter(Boolean)), ...(FIXED ? FIXED(a.ids) : [])];
    const byPart = new Map();
    for (const w of built.welds) if (w.m3 && !w.unknown && w.size) { const k = w.between[1]; if (!byPart.has(k)) byPart.set(k, []); byPart.get(k).push(w); }
    const fab = hasFab(state) ? { weldOf: (k) => (byPart.has(k) ? weldShort(byPart.get(k)) : ''), missing: !hasWelds(state) ? WELDS_MISSING : G.main.profile.kind === 'SPL' ? webWeldLine(state, G.main) : '', says, tags } : { tags: [] };
    const kept = OPT; OPT = { ...OPT, dimText: Math.max(OPT.dimText, 3.2) };   // read at arm's length
    if (G.main.profile.kind === 'SPL') on(id + ':fit', 'A1', () => { const S = sheetBuilder(); frameOfSheet(S); fitSheet(S, G, o()); return sheet(S, 'fit', 'fit-up'); });   // i18n-ignore: Manafe3 words
    const rows = new Map();
    for (const p of [built.byId.get(a.ids[0]), ...G.subs]) { const m = marks.partMark.get(p.id), r = rows.get(m); if (r) r.n++; else rows.set(m, { part: p, mark: m, n: 1 }); }
    usePaper(G.main.profile.kind === 'SPL' ? 'A1' : 'A3');
    plateSheets(() => { const S = sheetBuilder(); frameOfSheet(S); return S; }, [...rows.values()], o()).forEach((S, k) => on(id + ':plates' + (k ? k + 1 : ''), SHEET.key, () => sheet(S, 'plates' + (k ? k + 1 : ''), 'plates')));   // i18n-ignore: Manafe3 words
    OPT = kept;
  };
  for (const a of marks.assemblies) {
    const bu = built.byId.get(a.ids[0]);
    if (bu?.builtUp && m3pv.has(buildingOfMember(state.members.find((q) => q.id === bu.member)))) { on('assembly:' + a.mark, bu.length > 9000 ? 'A1' : 'A2', () => m3Preview(assemblySheet(built, marks, a))); continue; }   // Manafe3 (F2 batch 1)
    if (bu?.builtUp && state.members.find((q) => q.id === bu.member)?.bu?.fileSizes) { on('assembly:' + a.mark, a.length > 9000 || memberLength(state, bu) > 9000 ? 'A1' : 'A2', () => m3Preview(assemblySheet(built, marks, a, 0, fileWords(state, built, a), true), ifcStamp(state))); shopFloor(a); continue; }   // Manafe3 (imported assemblies): as in the file
    if (bu?.builtUp) { builtUpLeftOut.push(a.mark); continue; }
    const read = state.members.some((q) => q.m3ifc) && a.ids.some((id) => built.parts.some((p) => p.attachTo === id && state.members.find((q) => q.id === p.member)?.m3ifc));   // Manafe3 (imported assemblies)
    on('assembly:' + a.mark, read && a.members.length > 8 ? 'A1' : false, () => { const sh = assemblySheet(built, marks, a, 0, file ? fileWords(state, built, a) || '' : null); return read ? m3Preview(sh, ifcStamp(state)) : sh; });
    if (read) shopFloor(a);
  }
  for (const st of state.stairs || []) if (st.gen && built.byId.has(st.id + '.f1stringerL')) on('stair:' + st.id, false, () => stairSheet(state, built, marks, st, raw.length));   // 0.10 SU.1814c (Manafe3: through on(), the sheet's paper)
  if (file) for (const r of raw) if (!r.m3preview) { usePaper(r.paper); m3Preview(r, ifcStamp(state)); }   // Manafe3 (imported buildings): every sheet says what it is
  const printSets = partPrints(built, marks);
  const sheets = raw.map((r, k) => {
    usePaper(r.paper); CUR = r.id;   // Manafe3: the title block on the sheet's own paper
    const number = OPT.sheets[r.id]?.number || (r.kind === 'assembly' ? 'A-' + r.id.slice('assembly:'.length).replace(':', '-') : r.kind === 'stair' ? 'ST-' + (marks.asmMark.get(r.id.slice('stair:'.length) + '.f1stringerL') || r.id.slice('stair:'.length)) : 'GA-' + String(k + 1).padStart(2, '0'));
    const hash = contentHash(r.S.items);
    const log = (state.issues || []).filter((x) => x.sheet === r.id);
    const rev = log.length ? log[log.length - 1].rev : (OPT.title?.revision || '');   // Manafe3: the title block's revision when none is issued
    const allPrints = r.kind === 'plan' || r.kind === 'elevation' ? printSets.ga : printSets.detail;
    const prints = {};
    for (const g of r.S.regions) if (allPrints.has(g.key)) prints[g.key] = allPrints.get(g.key);
    const base = cloudBase(log, hash);
    const clouds = base ? revisionClouds(r.S, allPrints, base) : [];
    titleBlock(r.S, { title: r.title, subtitle: r.kind === 'assembly' ? t('sheet.sub.assembly') : r.kind === 'stair' ? t('sheet.sub.stair') : t('sheet.sub.ga'), number: (rev || ptb?.revision) ? t('dwg.rev.number', { number, rev: rev || ptb.revision }) : number, project: ptb ? [ptb.project, ptb.client && `${ptb.labels?.client || ''}: ${ptb.client}`, ptb.drawnBy && `${ptb.labels?.drawn_by || ''}: ${ptb.drawnBy}`].filter(Boolean) : null, scale: r.scale, model: state.name, ref, date, sheet: t('sheet.tb.sheet-of', { n: k + 1, total: raw.length }) + '  ' + SHEET.key.replace('-', ' ') });
    revisionTable(r.S, log);
    return { id: r.id, kind: r.kind, number, title: r.title, scale: r.scale, w: SHEET.w, h: SHEET.h, paper: SHEET.key, items: r.S.items, dims: r.S.dims, labels: r.S.labels, asm: r.asm, rods: r.rods, field: r.field, welds: r.S.welds, hash, rev, prints, clouds };
  });
  return { sheets, ref, gaCount: nGa, paper: SHEET.key, builtUpLeftOut };
}
