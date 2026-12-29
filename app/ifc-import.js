/* SPDX-License-Identifier: Apache-2.0 */
import { cleanDapped } from './dapped.js';
import { cleanCorbel } from './corbel.js';
import { t } from './i18n.js';
/**
 * ifc-import.js — opens an IFC2X3 or IFC4 file with cc-ifc (./ifc/api.js, passed in; it has web-ifc's call surface) and turns
 * what it can into a DetailCraft model. No DOM.
 *
 *   importIfc(WebIFC, api, bytes, { name }) → { state, report }
 *   report = { schema, unit, converted: { IfcBeam: n, … }, notConverted: [{ cls, n, why }], grids, levels, warnings: [] }
 *
 * Steel: IfcBeam / IfcColumn / IfcMember / IfcPlate (and their IFC4 …StandardCase types) become DetailCraft
 * beams / columns / braces / plates when their body is ONE IfcExtrudedAreaSolid (also through an
 * IfcMappedItem, or as the first operand of an IfcBooleanClippingResult — the clipping is then left
 * out and said in the report) of a profile DetailCraft can draw:
 *   IfcIShapeProfileDef → an I-shape; IfcUShapeProfileDef → a channel; IfcLShapeProfileDef (equal legs, or unequal when the catalog has the size)
 *   → an angle; IfcRectangleHollowProfileDef → rectangular HSS; IfcCircleHollowProfileDef → round HSS;
 *   IfcRectangleProfileDef → a plate PL<t>x<w> (IfcPlate, or anything thin) or a flat bar;
 *   IfcArbitraryClosedProfileDef that is a rectangle → as IfcRectangleProfileDef.
 * Plates of any outline (FX.852): an IfcArbitraryClosedProfileDef (or …WithVoids; polyline, indexed curve with arcs,
 * composite curve, circle) or an IfcCircleProfileDef, extruded square to its own plane by no more than the plate's narrow
 * side (and, for a class other than IfcPlate, thin), becomes a plate with that outline, wherever it is placed; round voids
 * become holes, other voids cutouts (ifc-outline.js reads the curves). IfcElementAssembly keeps its parts together: the
 * heaviest member that is not a plate, else the heaviest plate, is the main part and the others are attached to it. Our own
 * export's weld sizes and tapered-beam sizes (the "DetailCraft" property set) come back with them.
 * The profile is matched to the catalog when every dimension agrees within 0.5 mm (fillet radius not
 * compared: catalogs differ on it), otherwise kept as a custom parametric profile named after the file's
 * ProfileName. The member axis is the extrusion: start at the profile's position, end at Depth along the
 * extrusion direction, the section turned to match (rotation found from the profile's X axis); a profile
 * offset by half its depth comes in as position top / bottom. Plates: the thinnest of the three sizes is
 * the thickness, the longer of the other two the length.
 * IfcGrid axes parallel to world X / Y become grids (numbered: lines x = const; lettered: y = const);
 * IfcBuildingStorey → levels (elevation from the placement, else the Elevation attribute).
 * Every other product (walls, slabs, bolts, openings, footings, bars, spaces, annotations …; all but the
 * site, building, storeys and grids) is counted by class in the report with the reason; nothing is
 * dropped silently (the test checks the counts against IfcOpenShell's). Connections are not rebuilt (an IFC carries their
 * plates and bolts, not the rule).
 * Holes and copes (0.4 D11): an IfcOpeningElement voiding (IfcRelVoidsElement) a member that came in becomes
 *   - a hole when it is a round extrusion (IfcCircleProfileDef) square to a face the part has: an I-shape's or channel's
 *     web (axis along u) or flanges (along v; top or bottom by which side its middle is on), a tube's side walls or top
 *     and bottom, a plate's face, an angle's legs; one hole through both walls of a tube is kept once;
 *   - a cope when it is a rectangular extrusion that takes the full width of an I-shape or channel from one end down
 *     from the top or up from the bottom (length and depth = how far it reaches into the part);
 *   anything else (a slot, a round tube's hole, a notch in the middle) is reported with its reason.
 * Bolts (0.4 D11): IfcMechanicalFastener / IfcFastener become loose bolts (model bolts): head = where the body's
 *   extrusion starts (else the placement), axis = the extrusion (else the placement's Z), diameter and length from
 *   NominalDiameter / NominalLength (else the body), one with several rods in it as so many bolts, grade from ObjectType (else the material), ANCHORBOLT kept.
 * Manafe3 (changed file, MANAFE3-CHANGES.md): files of other PEB programs (MySteel Studio …), docs/reports/ifc-import-solids.md:
 *   - an element of several solids: its section (or tapered run) is the member, the other solids come in as plates linked to it;
 *   - IfcExtrudedAreaSolidTapered of an I, end to end, and a web and two flanges drawn as plates → ONE built-up member;
 *   - IfcCsgSolid is opened; half-space cuts across a built-up member's or a plate's end are kept;
 *   - angles, lipped C and lipped Z drawn as outlines, and solid round bars (also IfcSweptDiskSolid), from any file;
 *   - every element, and every solid of an element, that did not come in is listed by name, type and GlobalId (report.items).
 * Length units: IfcSIUnit (any prefix) or an IfcConversionBasedUnit (foot, inch) — all converted to mm.
 */
import { CATALOG, getProfile, cleanCustom, plateName } from './profiles.js';
import { m3Parse, m3Check, cfArea } from './manafe3/coldformed.js';   // Manafe3: lipped C/Z, rods, metric angles by name
import { outlineSection, segmentFromPlates, joinSegments, clippedPlate, STEP_MAX } from './manafe3/ifc-solids.js';   // Manafe3: tapered members, sections and cut plates of other programs
import { plateWeights } from './manafe3/builtup.js';
import { frameGrid } from './manafe3/ifc-grid.js';   // Manafe3: grid lines and levels from the columns
import { weldRows, slotOf, holeOnPlates, inSlots } from './manafe3/ifc-fab.js';   // Manafe3: weld sizes, slots, holes in built-up members
import { builtUpParts } from './manafe3/builtup-parts.js';
import { joinElements, shipWithHost } from './manafe3/ifc-assemble.js';   // Manafe3: what ships as one piece
import { build } from './build.js';
import { emptyState, Model, cleanText } from './model.js';
import { cleanSettingsRc } from './rc-detail.js';
import { holeSpot } from './drawings.js';
import { faceCut, frame, cross, dot, norm, sub, add, mul, len, toLocal, voffFor } from './geom.js';
import { readRebar } from './rc/loose.js';   // 0.9 RC.1: IfcReinforcingBar back to its bars
import { BARS } from './rebar.js';
import { slotOfLoop } from './slot.js';
import { barFor } from './rc/loose.js';
import { centerLength } from './rc/bars.js';
import { plateFromWorld, tessellate, outlineArea, outlinePerimeter, rectOutline } from './plate.js';
import { curveReader } from './ifc-outline.js';
import { faceReader, prismOf } from './ifc-prism.js';   // FX.1358
import { cleanBuiltup } from './builtup.js';

const MAX_MEMBERS = 20000;
const MAX_ITEMS = 2000;     // Manafe3: the elements the report lists one by one
const TOL = 0.5;            // mm, catalog match

/** 4×4 affine as [X, Y, Z, O] (columns: axes then origin). */
const SCALED = {};   // marks a scaled mapped item in bodySolid
const I4 = () => ({ X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1], O: [0, 0, 0] });
const apply = (M, p) => add(add(add(M.O, mul(M.X, p[0])), mul(M.Y, p[1])), mul(M.Z, p[2] || 0));
const applyDir = (M, d) => add(add(mul(M.X, d[0]), mul(M.Y, d[1])), mul(M.Z, d[2] || 0));
const compose = (A, B) => ({ X: applyDir(A, B.X), Y: applyDir(A, B.Y), Z: applyDir(A, B.Z), O: apply(A, B.O) });

export async function importIfc(WebIFC, api, bytes, { name = '' } = {}) {
  const mid = api.OpenModel(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  if (mid < 0) throw new Error(t('ifc.err.open'));
  try {
    const r = convert(WebIFC, api, mid, name);
    // Manafe3 (docs/reports/ifc-import-fabrication.md): some files write every member's section upside down about its line (the placement's axis
    // reversed) while the plates and holes are right. The file's own holes tell: read as written they miss the steel they go through.
    if (r.onSteel.off <= r.onSteel.on || r.onSteel.off < 4) return r;
    const q = convert(WebIFC, api, mid, name, true);
    if (q.onSteel.off > 0.05 * (q.onSteel.on + q.onSteel.off)) return r;
    q.report.warnings.unshift(`CHECK: the file writes its beams, columns and members turned over about their line: read as written, ${r.onSteel.off} of ${r.onSteel.on + r.onSteel.off} holes in columns and rafters miss their steel, and the plates stand beside it. They were turned back; ${q.onSteel.on} holes are now on their steel. Ask the program that wrote the file to correct its export.`);   // i18n-ignore: Manafe3 words
    return q;
  }
  finally { api.CloseModel(mid); }
}

function convert(W, api, mid, fallbackName, turnedOver = false) {
  const onSteel = { on: 0, off: 0 };   // Manafe3: holes of built-up members, on their steel or not
  const schema = String(api.GetModelSchema(mid) || '');
  if (!/^IFC(2X3|4)/i.test(schema)) throw new Error(t('ifcimp.err.schema', { schema: schema || t('ifcimp.schema.unknown') }));
  const line = (id) => api.GetLine(mid, id, false);
  const ref = (x) => (x && typeof x === 'object' && 'value' in x && x.type === 5 ? x.value : (typeof x === 'number' ? x : null));
  const val = (x) => (x && typeof x === 'object' && 'value' in x ? x.value : x);
  const ids = (type) => { if (type === undefined) return []; const v = api.GetLineIDsWithType(mid, type), o = []; for (let i = 0; i < v.size(); i++) o.push(v.get(i)); return o; };
  const clsName = (l) => (l && l.constructor && /^Ifc/.test(l.constructor.name) ? l.constructor.name : 'IfcEntity');
  const warnings = [];

  // ---- units ----
  let toMm = 1000, unitName = 'metre';
  const prefix = { EXA: 1e18, PETA: 1e15, TERA: 1e12, GIGA: 1e9, MEGA: 1e6, KILO: 1e3, HECTO: 100, DECA: 10, DECI: 0.1, CENTI: 0.01, MILLI: 1e-3, MICRO: 1e-6, NANO: 1e-9 };
  const siScale = (u) => (u && val(u.Name) === 'METRE' ? (u.Prefix ? prefix[val(u.Prefix)] ?? 1 : 1) : null);
  for (const ua of ids(W.IFCUNITASSIGNMENT).slice(0, 1)) {
    for (const r of line(ua).Units || []) {
      const u = line(ref(r));
      if (!u || val(u.UnitType) !== 'LENGTHUNIT') continue;
      const s = siScale(u);
      if (s !== null) { toMm = s * 1000; unitName = (u.Prefix ? String(val(u.Prefix)).toLowerCase() : '') + 'metre'; }
      else if (u.ConversionFactor) {
        const mwu = line(ref(u.ConversionFactor));
        const f = Number(val(mwu?.ValueComponent));
        const base = siScale(line(ref(mwu?.UnitComponent)));
        if (Number.isFinite(f) && base !== null) { toMm = f * base * 1000; unitName = String(val(u.Name) || t('ifcimp.unit.converted')).toLowerCase(); }
        else warnings.push(t('ifcimp.warn.unit'));
      }
    }
  }

  // plane angles (trimmed circles in a profile): radians unless the file says degrees
  let angle = 1;
  for (const ua of ids(W.IFCUNITASSIGNMENT).slice(0, 1)) {
    for (const r of line(ua).Units || []) {
      const u = line(ref(r));
      if (!u || val(u.UnitType) !== 'PLANEANGLEUNIT' || !u.ConversionFactor) continue;
      const f = Number(val(line(ref(u.ConversionFactor))?.ValueComponent));
      if (f > 0) angle = f;
    }
  }
  const readCurve = curveReader({ line, ref, val, clsName, angle });
  const readFaces = faceReader({ line, ref, val, clsName });   // FX.1358

  // ---- placements ----
  const placeCache = new Map();
  const axis3 = (id) => {
    const a = line(id);
    if (!a) return I4();
    const O = coords(ref(a.Location));
    if (clsName(a) === 'IfcAxis2Placement2D') {
      const X = a.RefDirection ? norm(dirOf(ref(a.RefDirection))) : [1, 0, 0];
      return { X, Y: [-X[1], X[0], 0], Z: [0, 0, 1], O };
    }
    const Z = a.Axis ? norm(dirOf(ref(a.Axis))) : [0, 0, 1];
    let X = a.RefDirection ? dirOf(ref(a.RefDirection)) : (Math.abs(Z[0]) > 0.9 ? [0, 0, 1] : [1, 0, 0]);
    X = norm(sub(X, mul(Z, dot(X, Z))));
    if (len(X) < 0.5) X = norm(cross(Math.abs(Z[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0], Z));
    return { X, Y: cross(Z, X), Z, O };
  };
  function coords(id) { const p = line(id); const c = (p?.Coordinates || []).map((v) => Number(val(v))); return [c[0] || 0, c[1] || 0, c[2] || 0]; }
  function dirOf(id) { const d = line(id); const r = (d?.DirectionRatios || []).map((v) => Number(val(v))); return [r[0] || 0, r[1] || 0, r[2] || 0]; }
  const placement = (id, depth = 0) => {
    if (!id || depth > 50) return I4();
    if (placeCache.has(id)) return placeCache.get(id);
    const lp = line(id);
    let M = I4();
    if (lp && clsName(lp) === 'IfcLocalPlacement') {
      const rel = ref(lp.RelativePlacement);
      const local = rel ? axis3(rel) : I4();
      const parent = ref(lp.PlacementRelTo);
      M = parent ? compose(placement(parent, depth + 1), local) : local;
    } else if (lp) warnings.push(t('ifcimp.warn.placement', { cls: clsName(lp) }));
    placeCache.set(id, M);
    return M;
  };
  const cartOp = (id) => {
    const op = line(id);
    if (!op) return I4();
    const s = op.Scale !== undefined && op.Scale !== null ? Number(val(op.Scale)) : 1;
    const X = op.Axis1 ? norm(dirOf(ref(op.Axis1))) : [1, 0, 0];
    let Z = op.Axis3 ? norm(dirOf(ref(op.Axis3))) : [0, 0, 1];
    let Y = op.Axis2 ? norm(dirOf(ref(op.Axis2))) : norm(cross(Z, X));
    if (!op.Axis3) Z = cross(X, Y);
    return { X: mul(X, s), Y: mul(Y, s), Z: mul(Z, s), O: coords(ref(op.LocalOrigin)), scale: s };
  };

  // ---- the solids of an element (through mapped items, boolean results and CSG solids) ----
  // Manafe3: every solid with the half-spaces that cut it, not only a single one. solid = { solid, M, tapered, clips: [{ p, n }] (item
  // coordinates turned by M, file units; the steel kept is on n's side), clipped (a cut that is not a plain half-space) } | { disk } | { bad }
  function bodySolids(el) {
    const pds = line(ref(el.Representation));
    if (!pds) return { why: t('ifcimp.why.no-shape') };
    const reps = (pds.Representations || []).map((r) => line(ref(r))).filter(Boolean);
    const rep = reps.find((r) => /^body$/i.test(val(r.RepresentationIdentifier) || '')) || reps.find((r) => /swept|solid|brep|clipping|csg|mapped/i.test(val(r.RepresentationType) || '')) || reps[0];
    if (!rep) return { why: t('ifcimp.why.no-body') };
    const found = [];
    const halfSpace = (id, op, M) => {   // the plane of a half-space taken off (DIFFERENCE) or kept (INTERSECTION); null = not a plain one
      const h = line(ref(id));
      if (!h || clsName(h) !== 'IfcHalfSpaceSolid' || !/^(DIFFERENCE|INTERSECTION)$/.test(op)) return null;
      const pl = line(ref(h.BaseSurface));
      if (!pl || clsName(pl) !== 'IfcPlane') return null;
      const P = compose(M, axis3(ref(pl.Position))), flag = val(h.AgreementFlag), agree = !(flag === false || flag === 'F');
      // AgreementFlag true: the half-space's material is on the side the normal points away from
      return { p: P.O, n: norm(mul(P.Z, agree === (op === 'DIFFERENCE') ? 1 : -1)) };
    };
    const walk = (id, M, d = 0, cut = { clips: [], clipped: false }) => {
      const it = line(id);
      if (!it || d > 10) return;
      const c = clsName(it);
      if (c === 'IfcExtrudedAreaSolid' || c === 'IfcExtrudedAreaSolidTapered') found.push({ solid: it, M, tapered: c !== 'IfcExtrudedAreaSolid', clips: cut.clips, clipped: cut.clipped });
      else if (c === 'IfcCsgSolid') walk(ref(it.TreeRootExpression), M, d + 1, cut);
      else if (c === 'IfcBooleanClippingResult' || c === 'IfcBooleanResult') {
        const h = halfSpace(it.SecondOperand, String(val(it.Operator)), M);
        walk(ref(it.FirstOperand), M, d + 1, h ? { clips: [...cut.clips, h], clipped: cut.clipped } : { clips: cut.clips, clipped: true });
      } else if (c === 'IfcSweptDiskSolid' && !it.InnerRadius) {
        const cv = line(ref(it.Directrix)), pts = cv && clsName(cv) === 'IfcPolyline' ? (cv.Points || []).map((p) => apply(M, coords(ref(p)))) : [];
        found.push(pts.length === 2 ? { disk: { a: pts[0], b: pts[1], r: Number(val(it.Radius)) }, clips: cut.clips, clipped: cut.clipped || cut.clips.length > 0 } : { bad: c });
      } else if (c === 'IfcMappedItem') {
        const src = line(ref(it.MappingSource));
        const origin = src ? axis3(ref(src.MappingOrigin)) : I4();
        const target = cartOp(ref(it.MappingTarget));
        if (target.scale !== undefined && Math.abs(target.scale - 1) > 1e-9) { found.push({ bad: SCALED }); return; }
        const rp = src ? line(ref(src.MappedRepresentation)) : null;
        for (const sub of rp?.Items || []) walk(ref(sub), compose(compose(M, target), origin), d + 1, cut);
      } else found.push({ bad: c, item: it, M, cut: cut.clipped || cut.clips.length > 0 });
    };
    for (const it of rep.Items || []) walk(ref(it), I4());
    return found.length ? { found } : { why: t('ifcimp.why.no-extrusion') };
  }
  const badWhy = (f) => (f.bad === SCALED ? t('ifcimp.why.scaled') : t('ifcimp.why.not-extrusion', { cls: f.bad }));
  /** The one plain extrusion of an opening or a fastener, or { why }. */
  function bodySolid(el) {
    const b = bodySolids(el);
    if (b.why) return b;
    const bad = b.found.find((f) => f.bad || f.disk);
    if (bad) return { all: b.found, why: badWhy(bad.disk ? { bad: 'IfcSweptDiskSolid' } : bad) };
    if (b.found.length !== 1) return { all: b.found, why: t('ifcimp.why.solids', { n: b.found.length }) };
    if (b.found[0].tapered) return { why: t('ifcimp.why.tapered') };
    return b.found[0];
  }

  /** The half spaces that cut a member's ends, as its cuts: { cuts, lost } (lost: one that is something else). */
  function endCutsOf(planes, name, start, end, rot, voff) {   // Manafe3: planes = [{ p, n }], world mm, n into the steel kept
    const pr = getProfile(name, [...customs.values()].map((c) => c.profile));
    if (!pr) return { cuts: [], lost: true, start, end };
    const f = frame(start, end, rot), cuts = []; let lost = false;
    for (const q of planes) {
      const n = mul(q.n, -1), p = q.p, nx = dot(n, f.x), e = nx < 0 ? 'start' : 'end';
      if (Math.abs(nx) < 0.1 || cuts.some((c) => c.end === e)) { lost = true; continue; }
      const F = { c: (dot(n, sub(p, f.o)) - voff * dot(n, f.v)) / nx, ku: -dot(n, f.u) / nx, kv: -dot(n, f.v) / nx }, c = faceCut(F, e, f, pr.width, pr.depth, e === 'start' ? 0 : f.len);
      if (c) cuts.push(c); else if (c === null) lost = true;
    }
    // Manafe3: the line starts where the steel starts, not `back` short of it: a part's holes are measured from its own end, and would move with it
    for (const c of cuts) if (c.back > 0) { if (c.end === 'start') start = add(start, mul(f.x, c.back)); else end = sub(end, mul(f.x, c.back)); c.back = 0; }
    return { cuts, lost, start, end };
  }

  // ---- profiles ----
  const n = (x) => Number(val(x)) * toMm;
  function readProfile(pd, own = false) {
    const c = clsName(pd);
    const pname = cleanText(val(pd.ProfileName) || '', 40);
    const pos = pd.Position ? axis3(ref(pd.Position)) : I4();      // 2D position in the profile plane
    // Manafe3 (changed file): our lipped C / Z, rods and metric angles come back by their profile name (ifc.js writes it) —
    // only from elements Manafe3 wrote (`own`: their part property set names the profile); other files import as before
    const m3 = own ? m3Parse(pname) : null;
    if (m3 && ['IfcCShapeProfileDef', 'IfcCircleProfileDef', 'IfcLShapeProfileDef', 'IfcArbitraryClosedProfileDef'].includes(c)) {
      if (c !== 'IfcArbitraryClosedProfileDef') return { kind: 'M3', pname, pos, dims: {}, m3name: m3.name };
      const cv = line(ref(pd.OuterCurve));
      const pts = clsName(cv) === 'IfcPolyline' ? (cv.Points || []).map((p) => coords(ref(p))) : [];
      if (pts.length < 3) return { why: t('ifcimp.why.not-rect') };
      const us = pts.map((p) => p[0]), vs = pts.map((p) => p[1]);   // the outline's box centre = the section centre (file units)
      return { kind: 'M3', pname, dims: {}, m3name: m3.name, pos: { X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1], O: [(Math.min(...us) + Math.max(...us)) / 2, (Math.min(...vs) + Math.max(...vs)) / 2, 0] } };
    }
    switch (c) {
      case 'IfcIShapeProfileDef': return { kind: 'I', pname, pos, dims: { d: n(pd.OverallDepth), bf: n(pd.OverallWidth), tw: n(pd.WebThickness), tf: n(pd.FlangeThickness), r: pd.FilletRadius ? n(pd.FilletRadius) : 0 } };
      case 'IfcUShapeProfileDef': return { kind: 'C', pname, pos, dims: { d: n(pd.Depth), bf: n(pd.FlangeWidth), tw: n(pd.WebThickness), tf: n(pd.FlangeThickness) } };
      case 'IfcLShapeProfileDef': {
        const d = n(pd.Depth), w = pd.Width ? n(pd.Width) : d;
        if (Math.abs(d - w) > TOL) {
          const dims = { b: w, h: d, t: n(pd.Thickness) };
          if (!catalogMatch('L', dims, pname)) return { why: t('ifcimp.why.unequal-angle', { w: r1(w), d: r1(d) }) };
          return { kind: 'L', pname, pos, dims };
        }
        return { kind: 'L', pname, pos, dims: { b: d, t: n(pd.Thickness) } };
      }
      case 'IfcRectangleHollowProfileDef': return { kind: 'RHS', pname, pos, dims: { h: n(pd.YDim), b: n(pd.XDim), t: n(pd.WallThickness) } };
      case 'IfcCircleHollowProfileDef': return { kind: 'CHS', pname, pos, dims: { D: 2 * n(pd.Radius), t: n(pd.WallThickness) } };
      case 'IfcRectangleProfileDef': return { kind: 'RECT', pname, pos, dims: { x: n(pd.XDim), y: n(pd.YDim) } };
      case 'IfcArbitraryClosedProfileDef': {
        const rect = rectangleOf(ref(pd.OuterCurve));
        if (!rect) {   // Manafe3: an angle or a lipped C / Z drawn as an outline
          const sh = shapeProfile(pd, pname);
          const sec = sh.loops && sh.loops.length === 1 && !sh.circles.length ? outlineSection(sh.loops[0].map((q) => [q[0] * toMm, q[1] * toMm, q[2] || 0])) : null;
          return sec ? { kind: sec.kind, pname, dims: sec.dims, pos: { ...sec.pos, O: mul(sec.pos.O, 1 / toMm) }, sheet: sh } : sh;
        }
        const M = { X: rect.X, Y: rect.Y, Z: [0, 0, 1], O: rect.c };
        return { kind: 'RECT', pname, pos: M, dims: { x: rect.w, y: rect.h } };
      }
      case 'IfcArbitraryProfileDefWithVoids': return shapeProfile(pd, pname);
      case 'IfcCircleProfileDef': {
        const r = Number(val(pd.Radius)), o = pos.O;
        return { kind: 'SHAPE', round: true, pname, pos: I4(), loops: [[[o[0] - r, o[1], 1], [o[0] + r, o[1], 1]]], circles: [] };
      }
      default: return { why: t('ifcimp.why.profile-kind', { cls: c }) };
    }
  }
  /** An arbitrary profile as loops in the profile plane (file units): { kind: 'SHAPE', loops: [outer, …cutouts], circles } or { why }. */
  function shapeProfile(pd, pname) {
    const full = (c) => [[c.c[0] - c.r, c.c[1], 1], [c.c[0] + c.r, c.c[1], 1]];
    const outer = readCurve(ref(pd.OuterCurve));
    if (!outer) return { why: t('ifcimp.why.outline-curve') };
    const loops = [outer.circle ? full(outer.circle) : outer.loop], circles = [];
    for (const v of pd.InnerCurves || []) {
      const c = readCurve(ref(v));
      if (!c) return { why: t('ifcimp.why.outline-curve') };
      if (c.circle && 2 * c.circle.r * toMm <= 200) circles.push(c.circle);        // a round void is a hole
      else loops.push(c.circle ? full(c.circle) : c.loop);
    }
    return { kind: 'SHAPE', pname, pos: I4(), loops, circles };
  }
  /** A closed IfcPolyline / IfcIndexedPolyCurve that is a rectangle: { c, X, Y, w, h } (mm) or null. */
  function rectangleOf(id) {
    const cv = line(id);
    if (!cv) return null;
    let pts = [];
    if (clsName(cv) === 'IfcPolyline') pts = (cv.Points || []).map((p) => coords(ref(p)));
    else if (clsName(cv) === 'IfcIndexedPolyCurve' && !cv.Segments) {
      const list = line(ref(cv.Points));
      pts = (list?.CoordList || []).map((p) => p.map((v) => Number(val(v))).concat([0]).slice(0, 3));
    } else return null;
    if (pts.length > 1 && len(sub(pts[0], pts[pts.length - 1])) < 1e-6) pts.pop();
    if (pts.length !== 4) return null;
    const e = pts.map((p, i) => sub(pts[(i + 1) % 4], p));
    for (let i = 0; i < 4; i++) if (Math.abs(dot(norm(e[i]), norm(e[(i + 1) % 4]))) > 1e-4) return null;
    const c = mul(pts.reduce((s, p) => add(s, p), [0, 0, 0]), 0.25);
    return { c, X: norm(e[0]), Y: norm(cross([0, 0, 1], norm(e[0]))), w: len(e[0]) * toMm, h: len(e[1]) * toMm };   // c in file units, like any placement
  }

  /** Catalog name for profile dims of a kind, or null. */
  function catalogMatch(kind, d, pname) {
    const fit = (p) => {
      switch (kind) {
        case 'I': return p.kind === 'I' && close(p.d, d.d) && close(p.bf, d.bf) && close(p.tw, d.tw) && close(p.tf, d.tf);
        case 'C': return p.kind === 'C' && close(p.d, d.d) && close(p.bf, d.bf) && close(p.tw, d.tw) && close(p.tf, d.tf);
        case 'L': return p.kind === 'L' && close(p.b, d.b) && close(p.h ?? p.b, d.h ?? d.b) && close(p.t, d.t);
        case 'RHS': return p.kind === 'RHS' && close(p.t, d.t) && ((close(p.h, d.h) && close(p.b, d.b)) || (close(p.h, d.b) && close(p.b, d.h)));
        case 'CHS': return p.kind === 'CHS' && close(p.D, d.D) && close(p.t, d.t);
        default: return false;
      }
    };
    const byName = pname && (CATALOG.get(pname.toUpperCase().replace(/\s+/g, '')) || getProfile(pname));
    if (byName && fit(byName)) return byName.name;
    // Manafe3: the nearest of the sizes within the tolerance (a 4.0 mm wall is not a 3.6 mm one); the first of equals, as before
    const off = (p) => (kind === 'RHS' ? Math.abs(p.t - d.t) + Math.abs(p.h + p.b - d.h - d.b) : ['d', 'bf', 'tw', 'tf', 'b', 't', 'D'].reduce((s, k) => s + (p[k] !== undefined && d[k] !== undefined ? Math.abs(p[k] - d[k]) : 0), 0));
    let best = null, least = Infinity;
    for (const p of CATALOG.values()) if (fit(p) && off(p) < least - 1e-9) { best = p.name; least = off(p); }
    return best;
  }
  const close = (a, b) => Math.abs(a - b) <= TOL;

  // ---- the new model ----
  const projects = ids(W.IFCPROJECT);
  const projName = projects.length ? cleanText(val(line(projects[0]).Name) || '', 80) : '';
  const state = emptyState(projName || fallbackName || t('ifcimp.name.default'));
  const model = new Model(state);
  const converted = {}, notConverted = new Map();
  // Manafe3: what did not come in, one by one (el: the file's element; what: a solid of an element that did come in)
  const items = [];
  const listItem = (el, cls, why, what = '') => { if (items.length < MAX_ITEMS) items.push({ cls, name: cleanText(val(el.Name) || val(el.Tag) || '', 60), type: cleanText(val(el.ObjectType) || val(el.PredefinedType) || '', 40), guid: cleanText(val(el.GlobalId) || '', 22), why, what }); };
  const skip = (cls, why, el = null) => { const k = cls + '|' + why; notConverted.set(k, (notConverted.get(k) || 0) + 1); if (el) listItem(el, cls, why); };

  // levels
  const levels = [];
  for (const id of ids(W.IFCBUILDINGSTOREY)) {
    const s = line(id);
    const M = s.ObjectPlacement ? placement(ref(s.ObjectPlacement)) : null;
    let z = M ? M.O[2] * toMm : null;
    if ((z === null || (z === 0 && s.Elevation)) && s.Elevation !== null && s.Elevation !== undefined) z = Number(val(s.Elevation)) * toMm;
    let nm = cleanText(val(s.Name) || '', 40) || t('ifcimp.level.default', { n: levels.length + 1 });
    while (levels.some((l) => l.name === nm)) nm = nm.slice(0, 36) + ' (' + (levels.length + 1) + ')';
    if (Number.isFinite(z)) levels.push({ name: nm, z: round3(z) });
  }

  // grids
  const gx = [], gy = [];
  let skewAxes = 0;
  for (const id of ids(W.IFCGRID)) {
    const g = line(id);
    const M = g.ObjectPlacement ? placement(ref(g.ObjectPlacement)) : I4();
    for (const list of [g.UAxes, g.VAxes, g.WAxes]) for (const a of list || []) {
      const ax = line(ref(a));
      const cv = ax ? line(ref(ax.AxisCurve)) : null;
      const pts = cv && clsName(cv) === 'IfcPolyline' ? (cv.Points || []).map((p) => apply(M, coords(ref(p))).map((v) => v * toMm)) : [];
      if (pts.length < 2) { skewAxes++; continue; }
      const dvec = norm(sub(pts[pts.length - 1], pts[0]));
      const tag = cleanText(val(ax.AxisTag) || '', 8) || '?';
      if (Math.abs(dvec[1]) > 0.9999) gx.push({ label: tag, at: round3(pts[0][0]) });
      else if (Math.abs(dvec[0]) > 0.9999) gy.push({ label: tag, at: round3(pts[0][1]) });
      else skewAxes++;
    }
  }
  if (skewAxes) skip('IfcGridAxis', t('ifcimp.why.grid-skew'));
  const tidy = (list) => {
    const out = [];
    for (const g of list.sort((a, b) => a.at - b.at)) {
      if (out.some((o) => Math.abs(o.at - g.at) < 0.5)) continue;
      let label = g.label, k = 2;
      while (out.some((o) => o.label === label)) label = g.label.slice(0, 6) + "'" + (k++);
      out.push({ label, at: g.at });
    }
    return out.slice(0, 60);
  };

  // Manafe3 (changed file, MANAFE3-CHANGES.md): built-up members — assemblies carrying the Manafe3_BuiltUp property set
  // (ifc.js) — come back as one member each, from the member written there (mm); their plates are not imported again
  const m3Asm = new Set(), m3Parts = new Set(), m3Members = new Map();
  const m3Own = new Set();   // elements whose part property set names a Manafe3 profile (C/Z, rod, metric angle): ours
  // F1 steps 5, 6: plates marked Manafe3_Plate (ifc.js; the marker says only what the plate is) come in as plates with their role; one
  // in a built-up assembly is welded to the member rebuilt from THAT assembly (IfcRelAggregates is the link). Without markers: as before.
  const m3Att = new Map(), m3AsmKey = new Map(), m3WeldIn = new Map();   // element → { role, nd }; assembly → member key; plate → assembly
  for (const rid of ids(W.IFCRELDEFINESBYPROPERTIES)) {
    const r = line(rid), def = r ? line(ref(r.RelatingPropertyDefinition)) : null;
    if (def && clsName(def) === 'IfcPropertySet' && val(def.Name) === 'Manafe3_Plate') {
      let role = 'plate', nd = false;
      for (const pr of def.HasProperties || []) { const p = line(ref(pr)); if (p && val(p.Name) === 'Role') role = String(val(p.NominalValue) || 'plate').slice(0, 20); if (p && val(p.Name) === 'Design') nd = String(val(p.NominalValue)) === 'NOT DESIGNED'; }
      for (const o of r.RelatedObjects || []) { const e = ref(o); if (e !== null) m3Att.set(e, { role, nd }); }
      continue;
    }
    if (def && clsName(def) === 'IfcPropertySet' && val(def.Name) === 'DetailCraft') {
      for (const pr of def.HasProperties || []) {
        const p = line(ref(pr));
        if (p && val(p.Name) === 'Profile' && m3Parse(String(val(p.NominalValue) || ''))) for (const o of r.RelatedObjects || []) m3Own.add(ref(o));
      }
      continue;
    }
    if (!def || clsName(def) !== 'IfcPropertySet' || val(def.Name) !== 'Manafe3_BuiltUp') continue;
    const props = new Map();
    for (const pr of def.HasProperties || []) { const p = line(ref(pr)); if (p) props.set(val(p.Name), val(p.NominalValue)); }
    let mem = null;
    try { mem = JSON.parse(String(props.get('Member'))); } catch { mem = null; }
    if (!mem || !mem.bu) { warnings.push('A built-up member in this file could not be read; its plates come in as plates.'); continue; }   // i18n-ignore: Manafe3 words (English for now)
    const key = String(props.get('MemberRef') || rid);
    for (const o of r.RelatedObjects || []) { const a = ref(o); if (a !== null) { m3Asm.add(a); m3AsmKey.set(a, key); } }
    if (!m3Members.has(key)) m3Members.set(key, mem);
  }
  for (const rid of ids(W.IFCRELAGGREGATES)) {
    const r = line(rid), asm = r ? ref(r.RelatingObject) : null;
    if (r && m3Asm.has(asm)) for (const o of r.RelatedObjects || []) { const e = ref(o); if (m3Att.has(e)) m3WeldIn.set(e, asm); else m3Parts.add(e); }
  }

  // steel
  const STEEL = [
    ['IFCBEAM', 'beam'], ['IFCBEAMSTANDARDCASE', 'beam'], ['IFCCOLUMN', 'column'], ['IFCCOLUMNSTANDARDCASE', 'column'],
    ['IFCMEMBER', 'brace'], ['IFCMEMBERSTANDARDCASE', 'brace'], ['IFCPLATE', 'plate'], ['IFCPLATESTANDARDCASE', 'plate'],
  ];
  const materialOf = materialMap(W, api, mid, ids, line, ref, val, clsName);
  // Manafe3: the welds, bolts and welded pairs another program writes (manafe3/ifc-fab.js)
  const fileProps = new Map();   // element → Map of its weld and bolt properties
  for (const rid of ids(W.IFCRELDEFINESBYPROPERTIES)) {
    const r = line(rid), ps = line(ref(r?.RelatingPropertyDefinition));
    if (!ps || !/(weld|bolt|part)$/i.test(String(val(ps.Name) || ''))) continue;
    const props = new Map();
    for (const x of ps.HasProperties || []) { const p = line(ref(x)); if (p) props.set(String(val(p.Name)), val(p.NominalValue)); }
    for (const o of r.RelatedObjects || []) fileProps.set(ref(o), new Map([...(fileProps.get(ref(o)) || []), ...props]));
  }
  const weldedOn = new Map();   // element → the element it is shop welded to
  for (const rid of ids(W.IFCRELCONNECTSELEMENTS)) { const r = line(rid); if (/shop weld/i.test(String(val(r.Name) || ''))) { const a = ref(r.RelatedElement); if (!weldedOn.has(a)) weldedOn.set(a, []); weldedOn.get(a).push(ref(r.RelatingElement)); } }
  const steelIds = new Set();
  // ---- reinforced concrete (0.9 RC.1) ----
  // DetailCraft's own concrete elements carry their definition (property "Definition") in the "DetailCraft" property set: they come back as themselves, and the
  // bars aggregated to them are made again from it (not doubled as loose bars). Any other IfcReinforcingBar comes in as a loose bar
  // (its swept disk back to legs and bends, lib/rc/loose.js). A beam, column, slab or wall that hosts bars, or whose material is
  // concrete, is not steel: it is reported, not drawn as a flat bar or a plate.
  const rcDefs = new Map();
  const rcPlaced = new Map();   // MW.1506: the dapped ends and corbels of a member of ours
  const handBars = new Set(), handRecs = [];   // MW.1513: our own bars placed by hand
  const handFits = new Set();   // MW.1656: the fittings on them come back with the bar's record, not as loose bolts or parts
  let rcSettings = null;   // the settings its bars were worked out with (one set for the model)
  for (const rid of ids(W.IFCRELDEFINESBYPROPERTIES)) {
    const r = line(rid), ps = line(ref(r?.RelatingPropertyDefinition));
    if (!ps || !/^DetailCraft( RC)?$/.test(String(val(ps.Name) || ''))) continue;
    const own = (ps.HasProperties || []).map((x) => line(ref(x)));
    if (own.some((x) => x && val(x.Name) === 'Fitting')) { for (const o of r.RelatedObjects || []) if (clsName(line(ref(o))) === 'IfcDiscreteAccessory') handFits.add(ref(o)); continue; }
    const prop = own.find((x) => x && val(x.Name) === 'Definition');
    let def = null;
    try { def = JSON.parse(String(val(prop?.NominalValue) || '')); } catch { def = null; }
    if (def?.format === 'detailcraft-hand') {   // MW.1513
      for (const o of r.RelatedObjects || []) handBars.add(ref(o));
      if (def.record && handRecs.length < 20000) handRecs.push(def.record);
      continue;
    }
    if (!def || def.format !== 'detailcraft-rc' || !def.element) continue;
    for (const o of r.RelatedObjects || []) { rcDefs.set(ref(o), def.element); if (def.placed) rcPlaced.set(ref(o), def.placed); }
    if (def.settings && typeof def.settings === 'object') rcSettings ??= cleanSettingsRc(def.settings);
  }
  const hostIds = new Set();
  for (const rid of [...ids(W.IFCRELAGGREGATES), ...ids(W.IFCRELNESTS)]) {
    const r = line(rid);
    if ((r.RelatedObjects || []).some((o) => clsName(line(ref(o))) === 'IfcReinforcingBar')) hostIds.add(ref(r.RelatingObject));
  }
  const CONCRETE = /concrete|hormig|b[ée]ton|bet[ãa]o|calcestruzzo|^C\d{2}\/\d{2}|^HA-?\d/i;
  const isConcrete = (id) => hostIds.has(id) || CONCRETE.test(materialOf.get(id) || '');
  const handledRc = new Set(rcDefs.keys());
  const members = [], customs = new Map();
  /** A shaped extrusion as a plate member (millimeters), or { why }. */
  function shapedPlate(Msolid, prof, solid, type) {
    const normal = norm(cross(Msolid.X, Msolid.Y));                 // the side the profile's points run counter-clockwise on
    const ext = norm(applyDir(Msolid, dirOf(ref(solid.ExtrudedDirection))));
    const depth = Number(val(solid.Depth)) * toMm;
    if (!(depth > 0)) return { why: t('ifcimp.why.zero-length') };
    const along = dot(ext, normal);
    if (Math.abs(along) < 0.99999) return { why: t('ifcimp.why.not-square') };
    const half = mul(ext, depth / 2);
    const world = (p) => add(mul(apply(Msolid, [p[0], p[1], 0]), toMm), half);
    const loops3 = prof.loops.map((l) => l.map((p) => { const w = world(p); return p[2] ? [w[0], w[1], w[2], p[2]] : w; }));
    if (loops3.flat(2).some((v) => !Number.isFinite(v) || Math.abs(v) > 1e7)) return { why: t('ifcimp.why.far') };
    const thickness = depth * Math.abs(along);
    const p = plateFromWorld({ loops3, normal, thickness, holes: prof.circles.map((c) => ({ at: world(c.c), d: r2(2 * c.r * toMm) })) });
    if (p.error) return { why: t('plate.err.' + p.error) };
    // a profile extruded further than the face is wide is a cross-section (a bent or rolled shape), not a flat plate
    if (p.t > p.w + 0.01 || (type !== 'plate' && p.t > 0.25 * p.w)) return { why: t('ifcimp.why.not-plate') };
    const strip = p.outline ? stripWidth(p.outline) : 0;           // a narrow bent plate, seen from its side: its thickness is the strip's
    if (strip > 0 && strip < 0.99 * p.t) return { why: t('ifcimp.why.not-plate') };
    const profileName = plateName(p.t, p.w);
    if (!getProfile(profileName)) return { why: t('ifcimp.why.plate-range') };
    return { member: { profile: profileName, start: p.start, end: p.end, rotation: p.rotation, position: 'middle', ...(p.outline ? { outline: p.outline } : {}), faceHoles: p.holes } };
  }
  /** FX.1358: a faceted body that is a prism as a plate member, or { why }. */
  function facetedPlate(M, item, type) {
    const no = { why: t('ifcimp.why.not-extrusion', { cls: clsName(item) }) };
    const faces = readFaces(item);
    if (!faces) return no;
    const world = faces.map((f) => f.map((l) => l.map((q) => mul(apply(M, q), toMm))));
    const pr = prismOf(world);
    if (!pr) return no;
    if (pr.loops.flat(2).some((v) => !Number.isFinite(v) || Math.abs(v) > 1e7)) return { why: t('ifcimp.why.far') };
    const p = plateFromWorld({ loops3: pr.loops, normal: pr.normal, thickness: pr.thickness });
    if (p.error) return { why: t('plate.err.' + p.error) };
    if (p.t > p.w + 0.01 || (type !== 'plate' && p.t > 0.25 * p.w)) return { why: t('ifcimp.why.not-plate') };
    const profileName = plateName(p.t, p.w);
    if (!getProfile(profileName)) return { why: t('ifcimp.why.plate-range') };
    return { member: { profile: profileName, start: p.start, end: p.end, rotation: p.rotation, position: 'middle', ...(p.outline ? { outline: p.outline } : {}), faceHoles: p.holes } };
  }
  // ---- Manafe3: elements of other programs (ifc-solids.js; docs/reports/ifc-import-solids.md) ----
  const made = { tapered: 0, linked: 0, hosts: 0, lost: 0, closed: 0, small: 0, short: [], standNames: new Map(), welded: 0, named: new Map(), unnamed: new Map(), split: 0, joined: 0, lengths: 0, moved: 0, brackets: 0 };
  const toWorld = (M) => (f) => f.clips.map((c) => ({ p: mul(apply(M, c.p), toMm), n: norm(applyDir(M, c.n)) }));
  let over = false;   // this element's sections are written turned over (importIfc above)
  const solidFrame = (f, Mel) => { const P = f.solid.Position ? axis3(ref(f.solid.Position)) : I4(); return compose(compose(Mel, f.M), over ? { ...P, Y: mul(P.Y, -1) } : P); };
  /** A tapered or constant I extrusion as a segment (ifc-solids.js), or { why }. */
  function iSegment(f, Mel) {
    const pds = [f.solid.SweptArea, f.tapered ? f.solid.EndSweptArea : f.solid.SweptArea].map((x) => line(ref(x)));
    if (pds.some((pd) => !pd || clsName(pd) !== 'IfcIShapeProfileDef')) return { why: t('ifcimp.why.tapered') + ' of ' + [...new Set(pds.map((pd) => (pd ? clsName(pd) : '?')))].join(' to ') + ' (only an I is read)' };   // i18n-ignore: Manafe3 words (English for now)
    const [p, q] = pds.map((pd) => readProfile(pd)), Ms = solidFrame(f, Mel);
    if (['bf', 'tw', 'tf'].some((k) => Math.abs(p.dims[k] - q.dims[k]) > 0.01)) return { why: t('ifcimp.why.tapered') + ' whose flanges or web change size' };   // i18n-ignore
    const X = norm(applyDir(Ms, dirOf(ref(f.solid.ExtrudedDirection)))), L = Number(val(f.solid.Depth)) * toMm;
    if (!(L > 0)) return { why: t('ifcimp.why.zero-length') };
    const Mp = compose(Ms, p.pos), Mq = compose(Ms, q.pos), V = norm(Mp.Y);
    if (Math.abs(dot(X, norm(Mp.X))) > 1e-4 || Math.abs(dot(X, V)) > 1e-4) return { why: t('ifcimp.why.not-square') };
    const B = mul(Mp.O, toMm), shift = sub(mul(Mq.O, toMm), B), dv = dot(shift, V), U = cross(V, X);
    if (dot(norm(Mq.Y), V) < 0.99999 || Math.abs(dot(shift, U)) > TOL) return { why: t('ifcimp.why.tapered') + ' that turns or moves sideways' };   // i18n-ignore
    const fl = { b: round3(p.dims.bf), t: round3(p.dims.tf) };
    return { B, X, U, V, L, top0: p.dims.d / 2, bot0: -p.dims.d / 2, top1: dv + q.dims.d / 2, bot1: dv - q.dims.d / 2, tw: round3(p.dims.tw), top: { ...fl }, bot: { ...fl }, clips: toWorld(Mel)(f), unread: f.clipped ? 1 : 0 };
  }
  /** A flat polygon extruded square to its plane, in world mm: { pts, dir, depth, clips }, or null. */
  function flatSolid(f, Mel, prof) {
    const Ms = solidFrame(f, Mel), dir = norm(applyDir(Ms, dirOf(ref(f.solid.ExtrudedDirection)))), depth = Number(val(f.solid.Depth)) * toMm;
    let pts;
    if (prof.kind === 'RECT') { const M = compose(Ms, prof.pos), x = prof.dims.x / 2 / toMm, y = prof.dims.y / 2 / toMm; pts = [[-x, -y], [x, -y], [x, y], [-x, y]].map((q) => mul(apply(M, [q[0], q[1], 0]), toMm)); }
    else if (prof.kind === 'SHAPE' && !prof.round && prof.loops.length === 1 && !prof.circles.length) pts = tessellate(prof.loops[0]).map((q) => mul(apply(Ms, [q[0], q[1], 0]), toMm));
    else return null;
    const nrm = norm(cross(Ms.X, Ms.Y));
    return depth > 0 && Math.abs(dot(dir, nrm)) > 0.99999 ? { pts, dir, depth, clips: toWorld(Mel)(f) } : null;
  }
  let weightOf = null;
  /** The weight (kg) the file gives an element: a property of type IfcMassMeasure called Weight or Mass. */
  function fileWeight(id) {
    if (!weightOf) {
      weightOf = new Map();
      for (const rid of ids(W.IFCRELDEFINESBYPROPERTIES)) {
        const r = line(rid), ps = line(ref(r?.RelatingPropertyDefinition));
        for (const x of ps?.HasProperties || []) {
          const p = line(ref(x));
          if (p && p.NominalValue?.name === 'IFCMASSMEASURE' && /weight|mass/i.test(String(val(p.Name)))) for (const o of r.RelatedObjects || []) weightOf.set(ref(o), Number(val(p.NominalValue)));
        }
      }
    }
    return weightOf.get(id);
  }
  /**
   * The section a profile's NAME gives when the file draws something else: a tube drawn as a solid bar (T120X120X3, SHS …), a
   * lipped C / Z drawn thicker than its name. → { kind, dims, area, how } or null. nameOrDrawn() below decides which is used.
   */
  function namedSection(prof) {
    if (prof.kind === 'CFC' || prof.kind === 'CFZ') {
      const q = m3Parse(prof.pname), d = prof.dims;
      if (!q || q.kind !== prof.kind || Math.abs(q.t - d.t) <= 0.05 || !close(q.H, d.H) || !close(q.D, d.D) || Math.abs(q.B - d.B) > d.t) return null;
      const dims = { H: q.H, B: q.B, D: q.D, t: q.t, r: d.r };
      return { kind: q.kind, dims, area: cfArea(dims), how: 'drawn ' + r2(d.t) + ' mm thick' };   // i18n-ignore
    }
    const m = prof.kind === 'RECT' && String(prof.pname).match(/^(?:T|TUBE|SHS|RHS|HSS|CFSHS|CFRHS)\s*(\d+(?:\.\d+)?)\s*[xX*]\s*(\d+(?:\.\d+)?)\s*[xX*]\s*(\d+(?:\.\d+)?)$/);
    if (!m) return null;
    const [a, b, th] = m.slice(1).map(Number), { x, y } = prof.dims;
    if (!((close(a, x) && close(b, y)) || (close(a, y) && close(b, x))) || !(th > 0 && 2 * th < Math.min(x, y))) return null;
    return { kind: 'RHS', dims: { h: y, b: x, t: th }, area: x * y - (x - 2 * th) * (y - 2 * th), how: 'drawn as a solid bar' };   // i18n-ignore
  }
  /** The profile's name for a kind and its sizes: the catalog's, else a custom one named after the file's. */
  function profileFor(kind, dims, pname) {
    const cat = catalogMatch(kind, dims, pname);
    if (cat) return cat;
    const p = { kind, ...dims };
    if (kind === 'I' && !(p.r >= 0)) p.r = 0;
    return custom(customs, pname, p, kind + ' ' + Object.values(dims).map(r1).join('x'));
  }
  /**
   * The name's section only when the element's weight in the file agrees with it: within 10 % (programs weigh a member over a
   * length a little other than the one they draw; the element's other solids are counted) and at least 4 times nearer than the
   * drawn section. Without a weight, or when it does not agree, what the file draws is kept and the report says so.
   */
  let drawnT = null;
  /** Is this C / Z drawn with a thickness the file also draws for sections named with another one ("x2" and "x1.8", both 3 mm)? Then it is a stand-in. */
  function standIn(named, drawn) {
    if (named.dims.t === undefined || drawn.dims?.t === undefined) return false;
    if (!drawnT) {
      drawnT = new Map();
      const seen = new Set();
      for (const pid of ids(W.IFCARBITRARYCLOSEDPROFILEDEF)) {
        const pd = line(pid), nm = String(val(pd.ProfileName) || '');
        if (!nm || seen.has(nm)) continue;
        seen.add(nm);
        const p = readProfile(pd), q = p.why ? null : namedSection(p);
        if (q && p.dims.t) { const k = r2(p.dims.t); if (!drawnT.has(k)) drawnT.set(k, new Set()); drawnT.get(k).add(r2(q.dims.t)); }
      }
    }
    return (drawnT.get(r2(drawn.dims.t))?.size || 0) > 1;
  }
  function nameOrDrawn(m, others, id) {
    const { named, drawn, pname } = m.pick, L = len(sub(m.end, m.start)), kg = fileWeight(id);
    const rest = others.reduce((a, o) => a + volumeOf(o), 0), off = (area) => Math.abs(kg - (area * L + rest) * 7.85e-6);
    const stand = standIn(named, drawn);   // the drawn thickness cannot be the real one
    const yes = stand || (kg > 0 && off(named.area) <= 0.1 * kg && 4 * off(named.area) <= off(drawn.area));
    if (stand && kg > 0 && off(named.area) > 0.1 * kg) made.standIn = drawn.dims.t;   // the weight is of the drawing
    const list = stand ? made.standNames : yes ? made.named : made.unnamed, key = pname + ' (' + named.how + ')';
    list.set(key, (list.get(key) || 0) + 1);
    const q = yes ? named : drawn;
    m.profile = q.key ? custom(customs, pname, { kind: q.kind, ...q.dims }, q.key) : profileFor(q.kind, q.dims, pname);
    delete m.pick;
    return m.profile !== null;
  }
  /** One solid of an element as a member { type, profile, start, … }, or { why }. */
  function oneSolid(b, el, id, type) {
    const Mel = el.ObjectPlacement ? placement(ref(el.ObjectPlacement)) : I4();
    let prof, U, V, ext, start, end, depth, clipped = !!b.clipped, Msolid = null;
    let clips = toWorld(Mel)(b);
    if (b.disk) {   // a straight round bar swept along its line
      start = mul(apply(Mel, b.disk.a), toMm); end = mul(apply(Mel, b.disk.b), toMm); depth = len(sub(end, start)); ext = norm(sub(end, start));
      const f = frame(start, end, 0); U = f.u; V = f.v;
      const rod = rodProfile(2 * b.disk.r * toMm);
      if (rod.why) return rod;
      prof = { ...rod, pname: rod.m3name, dims: {}, pos: I4() };
    } else {
      if (b.tapered) return { why: t('ifcimp.why.tapered') };
      const pd = line(ref(b.solid.SweptArea));
      prof = pd ? readProfile(pd, m3Own.has(id)) : { why: t('ifcimp.why.no-profile') };   // Manafe3: own elements
      if (prof.why) return prof;
      // the solid in world: element placement ∘ item transform ∘ solid position ∘ profile position
      Msolid = solidFrame(b, Mel);
      depth = Number(val(b.solid.Depth)) * toMm;
      if (prof.round && type !== 'plate') {   // Manafe3: longer than it is thick = a round bar, not a disc plate
        const o = prof.loops[0][0], o2 = prof.loops[0][1], rod = rodProfile(Math.abs(o2[0] - o[0]) * toMm);
        if (rod.why) return rod;
        prof = { ...rod, pname: rod.m3name, dims: {}, pos: { ...I4(), O: [(o[0] + o2[0]) / 2, (o[1] + o2[1]) / 2, 0] } };
      }
      if (prof.sheet && (type === 'plate' || !shapedPlate(Msolid, prof.sheet, b.solid, type).why)) prof = prof.sheet;   // the outline of a flat plate, not a section
      if (clips.length && (type === 'plate' || prof.kind === 'SHAPE')) {   // Manafe3: a plate cut by planes
        const pr = flatSolid(b, Mel, prof), cut = pr && clippedPlate(pr);
        const p = cut && plateFromWorld({ loops3: [cut.loop], normal: cut.normal, thickness: cut.thickness });
        if (p && !p.error && getProfile(plateName(p.t, p.w))) return { member: { type: 'plate', profile: plateName(p.t, p.w), start: p.start, end: p.end, rotation: p.rotation, position: 'middle', ...(p.outline ? { outline: p.outline } : {}), clipped } };
        clipped = true; clips = [];
      }
      if (prof.kind === 'SHAPE') {   // FX.852: a plate of any outline: the profile is its face, the extrusion its thickness
        const got = shapedPlate(Msolid, prof, b.solid, type);
        return got.why ? got : { member: { type: 'plate', clipped, ...got.member } };
      }
      const Mprof = compose(Msolid, prof.pos);
      const O = mul(apply(Msolid, prof.pos.O), toMm);                    // the profile's origin (section center), mm
      ext = norm(applyDir(Msolid, dirOf(ref(b.solid.ExtrudedDirection))));
      U = norm(Mprof.X); V = norm(Mprof.Y);
      start = O; end = add(O, mul(ext, depth));
    }
    if (Math.abs(dot(ext, U)) > 1e-4 || Math.abs(dot(ext, V)) > 1e-4) return { why: t('ifcimp.why.not-square') };
    if (!(depth > 0)) return { why: t('ifcimp.why.zero-length') };
    // Manafe3: a plane square to the member just shortens it; any other cut is left out and said in the report
    const planes = [];   // 0.17: a plane across an end at an angle is the member's own end cut (endCutsOf)
    for (const c of clips) {
      const nx = dot(c.n, ext), at = dot(sub(c.p, start), ext);
      if (Math.abs(nx) < 0.99999) { planes.push(c); continue; }
      if (nx > 0 ? at <= 0 : at >= depth) continue;
      if (nx > 0 ? at >= depth : at <= 0) return { why: t('ifcimp.why.zero-length') };
      if (nx > 0) { start = add(start, mul(ext, at)); depth -= at; } else { end = add(start, mul(ext, at)); depth = at; }
    }
    const mid = add(start, mul(ext, depth / 2));
    // DetailCraft's frame: (u, v, x) right-handed; a mirrored placement is walked the other way
    if (dot(cross(U, V), ext) < 0) [start, end] = [end, start];
    let profileName, pick = null, voff = 0, position = 'middle';
    const kind = prof.kind, named = type !== 'plate' ? namedSection(prof) : null;
    if (kind === 'RECT') {
      // plate or flat bar: thinnest size = thickness, along v
      const sizes = [['x', prof.dims.x, U], ['y', prof.dims.y, V], ['z', depth, ext]].sort((a, c) => a[1] - c[1]);
      const ft = type === 'plate' ? Number(fileProps.get(id)?.get('Thickness')) : NaN;   // Manafe3: a strip narrower than its plate is thick (a spacer): the file says which is the thickness
      if (ft > 0 && !close(sizes[0][1], ft) && close(sizes[1][1], ft)) sizes.splice(0, 2, sizes[1], sizes[0]);
      const [thin, mid2, long] = sizes;
      if (type === 'plate' || thin[1] < 0.25 * mid2[1]) {
        const c = mid;                                                // box center
        const xDir = long[2], vDir = thin[2];
        const uDir = cross(vDir, xDir);
        start = sub(c, mul(xDir, long[1] / 2)); end = add(c, mul(xDir, long[1] / 2));
        U = uDir; V = vDir;
        profileName = plateName(thin[1], mid2[1]);
        if (!getProfile(profileName)) return { why: t('ifcimp.why.plate-range') };
      } else {
        const pl = /^PL\s*\d/i.test(prof.pname) ? getProfile(prof.pname) : null;   // the file calls it a plate of its own size: it is one
        const key = 'FLAT ' + r1(prof.dims.x) + 'x' + r1(prof.dims.y), flat = { b: prof.dims.x, t: prof.dims.y };
        if (named) pick = { named, drawn: { kind: 'FLAT', dims: flat, key, area: flat.b * flat.t }, pname: prof.pname };
        else profileName = pl && close(pl.b, prof.dims.x) && close(pl.t, prof.dims.y) ? pl.name : custom(customs, prof.pname, { kind: 'FLAT', b: prof.dims.x, t: prof.dims.y }, key);
      }
    } else {
      if (kind === 'L' && prof.dims.h !== undefined && !catalogMatch(kind, prof.dims, prof.pname)) return { why: t('ifcimp.why.unequal-angle', { w: r1(prof.dims.b), d: r1(prof.dims.h) }) };   // Manafe3: from an outline
      if (named) pick = { named, drawn: { kind, dims: prof.dims, area: cfArea(prof.dims) }, pname: prof.pname };
      else profileName = kind === 'M3' ? prof.m3name : profileFor(kind, prof.dims, prof.pname);   // Manafe3: M3 = ours, by name
      let off = prof.pos.O.map((v) => v * toMm);
      const tube = kind === 'RHS' && !pick ? getProfile(profileName, [...customs.values()].map((c) => c.profile)) : null;
      if (tube && !(close(tube.h, prof.dims.h) && close(tube.b, prof.dims.b))) { [U, V] = [V, mul(U, -1)]; off = [off[1], -off[0]]; }   // a tube lying on its side: the catalog's standing one, turned 90 degrees
      // a profile offset by half its depth along v: top / bottom of steel on the line (or along X, for a tube turned on its side)
      if (Math.abs(off[0]) < 0.01 && off[1] !== 0) {
        const pr = pick ? null : getProfile(profileName, [...customs.values()].map((c) => c.profile));
        const dd = pick ? prof.dims.H : pr ? pr.depth : 0;
        if (Math.abs(off[1] + dd / 2) < 0.01) { position = 'top'; voff = off[1]; }
        else if (Math.abs(off[1] - dd / 2) < 0.01) { position = 'bottom'; voff = off[1]; }
      }
    }
    if (profileName === null) return { why: t('ifcimp.why.profile-hold') };
    // move the line from the section center back to the reference line for top / bottom
    if (voff) { start = sub(start, mul(V, voff)); end = sub(end, mul(V, voff)); }
    const rot = turnFor(start, end, U, V);
    if (rot === null) return { why: t('ifcimp.why.axes') };
    const ends = planes.length ? endCutsOf(planes, profileName, start, end, rot, voff) : { cuts: [], lost: false, start, end };
    ({ start, end } = ends);
    if (ends.lost) clipped = true;
    return { member: { type, profile: profileName, ...(ends.cuts.length ? { cuts: ends.cuts } : {}), start: start.map(round3), end: end.map(round3), rotation: rot, position, clipped, ...(pick ? { pick } : {}) } };
  }
  function rodProfile(d) { const p = m3Parse('RD' + round3(d)); return p && !m3Check(p) ? { kind: 'M3', m3name: p.name } : { why: 'a round bar of ' + r1(d) + ' mm (up to 100 mm is read)' }; }   // i18n-ignore
  /** The rotation (deg) that gives the member start → end these section axes, or null. */
  function turnFor(start, end, U, V) {
    const f0 = frame(start, end, 0);
    const rot = Math.atan2(dot(U, f0.v), dot(U, f0.u)) * 180 / Math.PI;
    const f1 = frame(start, end, rot);
    if (len(sub(f1.u, U)) > 1e-4 || len(sub(f1.v, V)) > 1e-4) return null;
    return round3(((rot % 360) + 360) % 360);
  }
  const volumeOf = (m) => {
    const L = len(sub(m.end, m.start));
    if (m.pick) return m.pick.named.area * L;
    if (m.bu) return plateWeights(m.bu, L).reduce((a, r) => a + r.total, 0) / 7.85e-6;
    const pr = getProfile(m.profile, [...customs.values()].map((c) => c.profile));
    return m.outline ? outlineArea(m.outline) * pr.t : pr.area * L;
  };
  /** What an element is made of: { main, parts: [member…], lost: [why…] } or { why }. */
  const shortOf = (r) => (r.short ? { short: r.short, m3say: `CHECK: in the IFC file the steel of this piece stops up to ${Math.round(r.short)} mm short of the plane that cuts its end; it is drawn to the plane. The weld lengths there are the file's.` } : {});   // i18n-ignore: Manafe3 words
  function readElement(el, id, type) {
    over = turnedOver && type !== 'plate';
    const got = bodySolids(el);
    if (got.why) return got;
    const good = got.found.filter((f) => !f.bad), lost = got.found.filter((f) => f.bad).map(badWhy);
    if (got.found.length === 1 && !good.length && !got.found[0].cut && /^Ifc(FacetedBrep|PolygonalFaceSet)$/.test(got.found[0].bad)) {   // FX.1358: one faceted body may still be a flat plate
      const f = got.found[0], r = facetedPlate(compose(el.ObjectPlacement ? placement(ref(el.ObjectPlacement)) : I4(), f.M), f.item, type);
      return r.why ? r : { main: { type: 'plate', clipped: false, ...r.member }, parts: [], lost: [] };
    }
    if (!good.length) return { why: lost[0] };
    if (good.length === 1 && !good[0].tapered) {
      const r = oneSolid(good[0], el, id, type);
      const f = good[0], seg = !r.why && !lost.length && type !== 'plate' && !f.disk && clsName(line(ref(f.solid.SweptArea))) === 'IfcIShapeProfileDef' ? iSegment(f, el.ObjectPlacement ? placement(ref(el.ObjectPlacement)) : I4()) : null;
      if (r.why || !lost.length) return r.why ? r : { main: r.member, parts: [], lost, segs: seg && !seg.why ? [seg] : null };   // segs: joinElements() below
      return r.member.type === 'plate' || /^PL/.test(r.member.profile) ? { why: lost[0] } : { main: r.member, parts: [], lost };   // the solid not read may be the member itself
    }
    const Mel = el.ObjectPlacement ? placement(ref(el.ObjectPlacement)) : I4();
    const profs = good.map((f) => { const pd = f.disk ? null : line(ref(f.solid.SweptArea)); return pd ? readProfile(pd) : null; });
    // the tapered run: I extrusions and I shapes made of three plates
    const used = new Set(), runs = [], segs = [];
    if (type !== 'plate') {
      const flat = good.map((f, i) => ({ i, prism: !f.disk && !f.tapered && !f.clipped && profs[i] && ['RECT', 'SHAPE'].includes(profs[i].kind) ? flatSolid(f, Mel, profs[i]) : null })).filter((q) => q.prism).slice(0, 30);
      for (let a = 0; a < flat.length; a++) for (let b = a + 1; b < flat.length; b++) for (let c = b + 1; c < flat.length; c++) {
        const three = [flat[a], flat[b], flat[c]];
        if (three.some((q) => used.has(q.i))) continue;
        const s = segmentFromPlates(three.map((q) => q.prism));
        if (s) { segs.push(s); for (const q of three) used.add(q.i); }
      }
      if (segs.length || good.some((f) => f.tapered)) {
        good.forEach((f, i) => {
          if (f.disk || !(f.tapered || (profs[i] && profs[i].kind === 'I'))) return;
          const s = iSegment(f, Mel);
          used.add(i);
          if (s.why) lost.push(s.why); else segs.unshift(s);   // an extrusion's own direction is the member's
        });
        const j = segs.length ? joinSegments(segs) : [];
        if (j.why) lost.push(j.why); else runs.push(...j);
      }
    }
    const mat = cleanText(materialOf.get(id) || '', 30) || 'A992', out = [];
    for (const r of runs) {
      const rot = turnFor(r.start, r.end, r.U, r.V);
      if (rot === null) { lost.push(t('ifcimp.why.axes')); continue; }
      for (const s of r.bu.segments) s.grade = mat;
      const m = { type, start: r.start.map(round3), end: r.end.map(round3), rotation: rot, position: 'middle', bu: r.bu, clipped: r.unread > 0, ...shortOf(r) };
      made.closed += r.closed; if (r.small) made.small++;
      out.push(m);
    }
    const rest = [];
    good.forEach((f, i) => {
      if (used.has(i)) return;
      const flat = profs[i] && (profs[i].kind === 'RECT' || (profs[i].kind === 'SHAPE' && !profs[i].round));
      const r = oneSolid(f, el, id, flat ? 'plate' : type);
      if (r.why) lost.push(r.why); else rest.push(r.member);
    });
    const big = (a, b) => volumeOf(b) - volumeOf(a), steel = rest.filter((m) => m.type !== 'plate').sort(big), flat = rest.filter((m) => m.type === 'plate').sort(big);
    out.sort(big);
    const main = out[0] || steel[0] || (lost.length ? null : flat[0]);   // plates alone are the member only when every solid was read
    if (!main) return { why: lost[0] };
    const parts = [...out.slice(1).map((m) => ({ ...m, apart: true })), ...steel, ...flat].filter((m) => m !== main);
    return { main, parts, lost, segs: main.bu && out.length === 1 && !lost.length ? segs : null };
  }
  for (const [T, type] of STEEL) {
    for (const id of ids(W[T])) {
      steelIds.add(id);
      if (m3Parts.has(id)) continue;   // Manafe3: a plate of a built-up member (rebuilt from its assembly)
      const el = line(id);
      const cls = clsName(el);
      if (rcDefs.has(id)) continue;   // DetailCraft's own concrete element: below
      if (isConcrete(id)) { skip(cls, t('ifcimp.why.concrete'), el); continue; }
      if (members.length >= MAX_MEMBERS) { skip(cls, t('ifcimp.why.too-many', { max: MAX_MEMBERS }), el); continue; }
      const r = readElement(el, id, type);
      if (r.why) { skip(cls, r.why, el); continue; }
      const all = [r.main, ...r.parts];
      if (all.some((m) => m.pick && !nameOrDrawn(m, all.filter((o) => o !== m), id))) { skip(cls, t('ifcimp.why.profile-hold'), el); continue; }
      if ([r.main, ...r.parts].some((m) => [...m.start, ...m.end].some((v) => !Number.isFinite(v) || Math.abs(v) > 1e7))) { skip(cls, t('ifcimp.why.far'), el); continue; }
      const bare = cleanText(val(el.Name) || val(el.Tag) || '', 40), kindWord = cleanText(val(el.ObjectType) || '', 24);
      const name = /^M?\d+( \(\d+\))?$/.test(bare) && /^[A-Za-z][a-z]+( [a-z]+)*$/.test(kindWord) ? kindWord + ' ' + bare : bare, material = cleanText(materialOf.get(id) || '', 30);
      members.push({ ...r.main, material, name, cls, src: id, el, segs: r.segs });
      for (const m of r.parts) {   // Manafe3: the element's other solids, linked to its member below
        const what = m.bu ? '(part)' : m.profile;
        members.push({ ...m, material, name: name.slice(0, 39 - what.length) + ' ' + what, cls, host: id, el });
      }
      for (const why of r.lost) { made.lost++; listItem(el, cls, why, 'a solid of an element that came in'); }   // i18n-ignore
    }
  }

  // Manafe3: one column or rafter written as several elements, end to end, comes in as one member (manafe3/ifc-assemble.js)
  const joints = joinElements(members);
  for (const g of joints.joined) {
    const rot = turnFor(g.run.start, g.run.end, g.run.U, g.run.V), m = g.list[0];
    if (rot === null) continue;
    for (const s of g.run.bu.segments) s.grade = m.material || 'A992';
    Object.assign(m, { profile: undefined, start: g.run.start.map(round3), end: g.run.end.map(round3), rotation: rot, position: 'middle', bu: g.run.bu, clipped: g.list.some((q) => q.clipped), also: g.list.slice(1).map((q) => ({ src: q.src, cls: q.cls })) });
    made.closed += g.closed; made.joined++; made.lengths += g.list.length;
    if (g.list.filter((q) => q.bu).length > 1) made.small -= g.list.filter((q) => q.bu).length - 1;
    for (const q of g.list.slice(1)) members.splice(members.indexOf(q), 1);
  }

  // openings (holes, copes) and fasteners: handled below, so not counted again with "everything else"
  const handled = new Set();
  const voidsOf = new Map();
  for (const rid of ids(W.IFCRELVOIDSELEMENT)) {
    const r = line(rid), el = ref(r?.RelatingBuildingElement), op = ref(r?.RelatedOpeningElement);
    if (el && op) { if (!voidsOf.has(op)) voidsOf.set(op, el); }
  }
  const openingIds = [...ids(W.IFCOPENINGELEMENT), ...ids(W.IFCOPENINGSTANDARDCASE)];
  const fastenerIds = [...ids(W.IFCMECHANICALFASTENER), ...ids(W.IFCFASTENER)];
  for (const x of [...openingIds, ...fastenerIds, ...handledRc, ...ids(W.IFCREINFORCINGBAR), ...handFits]) handled.add(x);
  // openings voiding a concrete element of ours are part of its definition (made again from it)
  const rcOpenings = new Set([...voidsOf].filter(([, el]) => rcDefs.has(el)).map(([op]) => op));
  /** An opening's or fastener's extrusion in world mm: { O (base of the profile's center), ext, depth, prof } or { why }. */
  const extrusionOf = (el) => {
    const b = bodySolid(el);
    if (b.why) return { why: b.why, all: b.all };
    if (b.faceted) return { why: t('ifcimp.why.no-extrusion') };
    return extrusionAt(el, b);
  };
  const extrusionAt = (el, b) => {
    const pd = line(ref(b.solid.SweptArea));
    if (!pd) return { why: t('ifcimp.why.no-profile') };
    const Mel = el.ObjectPlacement ? placement(ref(el.ObjectPlacement)) : I4();
    const Ms = compose(compose(Mel, b.M), b.solid.Position ? axis3(ref(b.solid.Position)) : I4());
    const c = clsName(pd);
    const pos = pd.Position ? axis3(ref(pd.Position)) : I4();
    const O = mul(apply(Ms, pos.O), toMm), ext = norm(applyDir(Ms, dirOf(ref(b.solid.ExtrudedDirection)))), depth = Number(val(b.solid.Depth)) * toMm;
    if (c === 'IfcCircleProfileDef') return { O, ext, depth, prof: { kind: 'circle', r: n(pd.Radius) } };
    if (c === 'IfcRectangleProfileDef') return { O, ext, depth, prof: { kind: 'rect', x: n(pd.XDim), y: n(pd.YDim), X: norm(applyDir(Ms, pos.X)), Y: norm(applyDir(Ms, pos.Y)) } };
    // a slot: a rounded rectangle with half circles for ends, or the same drawn as a curve
    if (c === 'IfcRoundedRectangleProfileDef') {
      const x = n(pd.XDim), y = n(pd.YDim);
      if (Math.abs(n(pd.RoundingRadius) - Math.min(x, y) / 2) < 0.1 && Math.abs(x - y) > 0.1) return { O, ext, depth, prof: { kind: 'slot', r: Math.min(x, y) / 2, run: Math.abs(x - y), dir: norm(applyDir(Ms, x > y ? pos.X : pos.Y)) } };
    }
    const slot = c === 'IfcArbitraryClosedProfileDef' ? slotOfLoop(readCurve(ref(pd.OuterCurve))?.loop) : null;
    if (slot) return { O: mul(apply(Ms, [...slot.c, 0]), toMm), ext, depth, prof: { kind: 'slot', r: slot.r * toMm, run: slot.run * toMm, dir: norm(applyDir(Ms, [...slot.dir, 0])) } };
    if (c === 'IfcArbitraryClosedProfileDef') {   // Manafe3: a slot drawn as an outline of short lines
      const cv = readCurve(ref(pd.OuterCurve)), q = cv && cv.loop ? slotOf(tessellate(cv.loop).map((p) => [p[0] * toMm, p[1] * toMm])) : null;
      if (q) return { O: mul(apply(Ms, [q.c[0] / toMm, q.c[1] / toMm, 0]), toMm), ext, depth, prof: { kind: 'slot', r: q.d / 2, run: q.sl - q.d, dir: norm(applyDir(Ms, [q.dir[0], q.dir[1], 0])) } };
    }
    return { why: t('ifcimp.why.opening-shape', { cls: c }) };
  };
  /** The bolts in a fastener of several bodies: its round extrusions longer than thick (a head, a nut or a washer is not), those that touch on one line taken as one. None when they do not all run the same way: a bent rod. */
  const rodsOf = (el, all) => {
    const rods = [], round = all.filter((f) => f.solid && !f.tapered).map((f) => extrusionAt(el, f)).filter((x) => x.prof?.kind === 'circle' && x.depth > 2 * x.prof.r).sort((a, b) => b.depth - a.depth);
    if (round.some((e) => Math.abs(dot(e.ext, round[0].ext)) < 0.9999)) return rods;
    for (const e of round) {
      const same = (r) => {
        const v = sub(e.O, r.O), from = dot(v, r.ext), to = from + e.depth * dot(e.ext, r.ext);
        return len(cross(v, r.ext)) < 1 && Math.min(from, to) < r.depth + 1 && Math.max(from, to) > -1;
      };
      if (!rods.some(same)) rods.push(e);
    }
    return rods;
  };

  // everything else that is a physical element, counted by class
  // assemblies (FX.852): handled below, after their parts are members
  const assemblyIds = ids(W.IFCELEMENTASSEMBLY);
  for (const x of assemblyIds) handled.add(x);
  const kids = new Map();
  for (const rid of [...ids(W.IFCRELAGGREGATES), ...ids(W.IFCRELNESTS)]) {
    const r = line(rid), parent = ref(r?.RelatingObject);
    if (parent === null) continue;
    if (!kids.has(parent)) kids.set(parent, []);
    kids.get(parent).push(...(r.RelatedObjects || []).map(ref));
  }
  const ownProps = new Map();   // our own export's weld and built-up sizes, and phases
  for (const rid of ids(W.IFCRELDEFINESBYPROPERTIES)) {
    const r = line(rid), ps = line(ref(r?.RelatingPropertyDefinition));
    if (!ps || String(val(ps.Name) || '') !== 'DetailCraft') continue;
    const props = {};
    for (const x of ps.HasProperties || []) { const p = line(ref(x)); const k = String(val(p?.Name) || ''); if (k === 'WeldSize' || k === 'BuiltUp' || k === 'Phase') props[k] = val(p.NominalValue); }
    if (Object.keys(props).length) for (const o of r.RelatedObjects || []) ownProps.set(ref(o), props);
  }
  const REASON = {
    IfcFooting: 'ifcimp.why.footings',
    IfcReinforcingBar: 'ifcimp.why.rebar',
  };
  // loose bars: every IfcReinforcingBar not aggregated to one of our own concrete elements
  const rebar = readRebar({
    ids: (k) => (k === W.IFCREINFORCINGBAR ? ids(k).filter((x) => !handBars.has(x)) : ids(k)), line, ref, val, clsName, toMm, apply,
    placementOf: (el) => (el.ObjectPlacement ? placement(ref(el.ObjectPlacement)) : I4()),
    axisOf: (id, M) => compose(M, axis3(id)),
    mapped: (M, src, it) => compose(compose(M, cartOp(ref(it.MappingTarget))), src ? axis3(ref(src.MappingOrigin)) : I4()),
    T: { REINFORCINGBAR: W.IFCREINFORCINGBAR, RELAGGREGATES: W.IFCRELAGGREGATES, RELNESTS: W.IFCRELNESTS },
  });
  const ownGuids = new Set([...rcDefs.keys()].map((id) => String(val(line(id)?.GlobalId) || '')));
  const looseIn = rebar.bars.filter((b) => !(b.host && ownGuids.has(b.host.guid)));
  const regenerated = rebar.bars.length - looseIn.length;
  for (const sk of rebar.skipped) for (let i = 0; i < sk.n; i++) skip('IfcReinforcingBar', t('ifcimp.why.bar-' + sk.code));
  // MW.1506: the corbels of our own columns come back from the column's definition
  for (const rid of ids(W.IFCRELAGGREGATES)) {
    const r = line(rid);
    if (!rcDefs.has(ref(r?.RelatingObject))) continue;
    for (const o of r.RelatedObjects || []) { const p = line(ref(o)); if (clsName(p) === 'IfcBuildingElementProxy' && String(val(p.ObjectType) || '') === 'CORBEL') handled.add(ref(o)); }
  }
  for (const ty of api.GetAllTypesOfModel(mid) || []) {
    if (!api.IsIfcElement(ty.typeID) || /^IFC(SITE|BUILDING|BUILDINGSTOREY|GRID|PROJECT)$/i.test(String(ty.typeName))) continue;
    const list = ids(ty.typeID).filter((x) => !steelIds.has(x) && !handled.has(x) && !m3Asm.has(x));   // Manafe3: + built-up assemblies
    if (!list.length) continue;
    const cls = clsName(line(list[0]));
    const why = t(REASON[cls] || 'ifcimp.why.not-steel');
    for (const x of list) skip(cls, why, line(x));   // Manafe3: listed one by one
  }

  const ownFile = ids(W.IFCPROPERTYSET).some((id) => /^(DetailCraft|Manafe3)/.test(String(val(line(id)?.Name) || '')));   // Manafe3: written by this program: what it leaves out is known
  let boltsN = 0, bundleN = 0;   // loose bolts made; fasteners of several bodies that could not be told apart
  let clippedN = 0, plateGroups = 0, builtUpN = 0, weldedN = 0;   // FX.1152: what the report says about plate groups
  const rcReport = { elements: 0, openings: 0, regenerated, loose: 0, sizes: {}, unknownSize: 0, lengthDiff: 0, hosts: new Map() };
  model.change(t('ifcimp.undo'), (tx) => {
    if (levels.length) tx.setLevels(levels);
    if (rcSettings) tx.setRcSettings(rcSettings);
    for (const [id, def] of rcDefs) {
      const el = line(id), cls = clsName(el);
      try {
        const nid = tx.addRc(def);
        converted[cls] = (converted[cls] || 0) + 1; rcReport.elements++;
        const placed = rcPlaced.get(id);   // MW.1506: untrusted, so cleaned record by record
        if (placed) {
          const take = (key, list, clean, prefix) => {
            for (const raw of (Array.isArray(list) ? list : []).slice(0, 8)) {
              const rec = clean({ ...raw, host: { ...raw?.host, el: nid } });
              if (!rec?.host) continue;
              const have = tx.s[key] || [];
              let n = 1; while (have.some((x) => x.id === rec.id)) rec.id = prefix + ++n;
              if (have.length < 50) tx.s[key] = [...have, rec];
            }
          };
          take('dappedEnds', placed.dap, cleanDapped, 'de');
          take('corbels', placed.corbel, cleanCorbel, 'cb');
        }
      } catch (e) { skip(cls, e.message); }
    }
    if (looseIn.length) {
      const list = [];
      for (const b of looseIn) {
        const size = barFor(b.db, BARS);
        const bar = size ? size.name : 'Ø' + Math.round(b.db * 10) / 10;
        if (!size) rcReport.unknownSize++;
        rcReport.sizes[bar] = (rcReport.sizes[bar] || 0) + 1;
        const hk = b.host ? (b.host.name || b.host.cls) : '';
        if (hk) rcReport.hosts.set(hk, (rcReport.hosts.get(hk) || 0) + 1);
        const item = { bar, db: b.db, pts: b.pts, rc: b.rc, ...(b.radii ? { radii: b.radii } : {}), mark: cleanText(b.mark, 20) };
        if (b.host) item.host = { guid: cleanText(b.host.guid, 22), cls: cleanText(b.host.cls, 40), name: cleanText(b.host.name, 60) };
        if (b.fileLength) { item.fileLength = b.fileLength; if (Math.abs(centerLength(b.pts, b.radii || b.rc) - b.fileLength) > 1) rcReport.lengthDiff++; }
        list.push(item);
      }
      tx.addLoose(list);
      rcReport.loose = list.length;
      converted.IfcReinforcingBar = (converted.IfcReinforcingBar || 0) + list.length;
    }
    if (regenerated) converted.IfcReinforcingBar = (converted.IfcReinforcingBar || 0) + regenerated;
    let handBack = 0;
    for (const rec of handRecs) { try { const { id: _i, host: _h, ...rest } = rec; tx.addPlaced(rest); handBack++; } catch (e) { skip('IfcReinforcingBar', e.message); } }   // MW.1513: untrusted, cleaned by addPlaced
    if (handBack) converted.IfcReinforcingBar = (converted.IfcReinforcingBar || 0) + handBars.size;
    if (handBack && handFits.size) converted.IfcDiscreteAccessory = handFits.size;   // MW.1656
    tx.setGrids({ x: tidy(gx), y: tidy(gy) });
    for (const c of customs.values()) tx.addProfile(c.profile);
    const memberOf = new Map(), extra = new Map();   // extra (Manafe3): element → the members made from its other solids
    for (const m of members) {
      try {
        if (m.host !== undefined && !memberOf.has(m.host)) continue;   // Manafe3: its member did not come in (listed)
        const nid = tx.addMember({ ...m, cuts: undefined, material: m.material || undefined, phase: Number(ownProps.get(m.src)?.Phase) || undefined }); for (const c of m.cuts || []) tx.addCut(nid, c); if (m.clipped) clippedN++;
        for (const h of m.faceHoles || []) tx.addHole(nid, h);
        if (m.bu) made.tapered++;
        if (m.short) { made.short.push(m.short); }
        if (m.host === undefined) for (const q of [m, ...(m.also || [])]) { memberOf.set(q.src, nid); converted[q.cls] = (converted[q.cls] || 0) + 1; } else if (m.apart) made.split++; else { if (!extra.has(m.host)) extra.set(m.host, []); extra.get(m.host).push(nid); made.linked++; }
      } catch (e) { if (m.host === undefined) skip(m.cls, e.message, m.el); else { made.lost++; listItem(m.el, m.cls, e.message, m.name); } }
    }
    for (const [host, list] of extra) { weldOn(tx, list, memberOf.get(host)); made.hosts++; }
    const m3New = new Map();   // member key → the rebuilt member's id
    for (const [key, b] of m3Members) {   // Manafe3: built-up members, as they were written
      try {
        m3New.set(key, tx.addMember({ type: b.type, name: b.name, start: b.start, end: b.end, rotation: b.rotation, phase: b.phase, material: b.material, position: 'middle', bu: b.bu }));
        converted['Manafe3 built-up member'] = (converted['Manafe3 built-up member'] || 0) + 1;   // i18n-ignore: Manafe3 words
      } catch (e) { skip('IfcElementAssembly', e.message); }
    }
    // F1 steps 5, 6: each marked plate gets its role back (and NOT DESIGNED); one in a built-up assembly is welded to the member
    // rebuilt from that assembly (build.js then checks its foot). A loose marked plate keeps no link: NOT ATTACHED.
    for (const [el, mk] of m3Att) {
      const nid = memberOf.get(el);
      if (nid === undefined) continue;
      const host = m3WeldIn.has(el) ? m3New.get(m3AsmKey.get(m3WeldIn.get(el))) : undefined;
      tx.updateMember(nid, { m3role: mk.role, ...(mk.nd ? { m3nd: true } : {}), ...(host !== undefined ? { m3weldTo: host } : {}) });
    }
    const got = (cls) => { converted[cls] = (converted[cls] || 0) + 1; };
    keepAssemblies(tx, memberOf, got);
    // Manafe3: what the file says of the welds and marks
    const member = (id) => tx.s.members.find((x) => x.id === id);
    if (weldedOn.size || fileProps.size) for (const [src, nid] of memberOf) {
      const m = member(nid), rows = m.type === 'plate' || weldedOn.has(src) ? weldRows(fileProps.get(src) || new Map()) : [];
      const tag = cleanText(val(line(src)?.Tag) || '', 30);
      if (rows.length) { m.m3fwelds = rows; made.fileWelds = (made.fileWelds || 0) + 1; }
      if (tag && !m.m3tag) m.m3tag = tag;
      const cuts = members.find((q) => q.src === src)?.clipped && !m.bu ? String(fileProps.get(src)?.get('CutAngles') || '') : '';
      if (cuts) m.m3say = `CHECK: an end of ${tag || 'this piece'} is cut at an angle in the IFC file (${cuts}); it is drawn square.`;   // i18n-ignore: Manafe3 words
      const mid = (q) => mul(add(q.start, q.end), 0.5), near = (weldedOn.get(src) || []).map((q) => memberOf.get(q)).filter((q) => q !== undefined && q !== nid);
      const on = near.length > 1 && near.every((q) => member(q).type === 'plate') ? near.reduce((a, b) => (len(sub(mid(member(b)), mid(m))) < len(sub(mid(member(a)), mid(m))) ? b : a)) : near[0];
      if (on === undefined) continue;
      if (m.m3weldTo && m.m3weldTo !== on && member(on).type === 'plate') tx.updateMember(nid, { m3weldTo: on });   // a plate on a plate of the same assembly
      else if (!m.m3weldTo && !m.attach) { weldOn(tx, [nid], on); made.welded++; }
    }
    // holes and copes
    const plateOf = new Map();   // Manafe3
    for (const oid of openingIds) {
      const op = line(oid), cls = clsName(op);
      if (rcOpenings.has(oid)) { got(cls); rcReport.openings++; continue; }
      const host = voidsOf.get(oid), mid2 = host !== undefined ? memberOf.get(host) : undefined;
      if (mid2 === undefined) { skip(cls, t(host === undefined ? 'ifcimp.why.opening-alone' : 'ifcimp.why.opening-host'), op); continue; }
      const e = extrusionOf(op);
      if (e.why) { skip(cls, e.why, op); continue; }
      const m = tx.s.members.find((x) => x.id === mid2);
      const slot = (f, w) => (e.prof.dir ? { slot: { run: Math.round(e.prof.run * 10) / 10, a: Math.atan2(dot(e.prof.dir, w), dot(e.prof.dir, f.x)) * 180 / Math.PI } } : {});   // Manafe3: also for a built-up member's plates
      if (m.bu) {   // Manafe3: through the web or a flange plate of a built-up member
        if (!['circle', 'slot'].includes(e.prof.kind)) { skip(cls, 'an opening in a built-up member that is not a hole', op); continue; }   // i18n-ignore
        if (!plateOf.has(mid2)) plateOf.set(mid2, builtUpParts(m).parts);
        const F = frame(m.start, m.end, m.rotation), at = holeOnPlates(plateOf.get(mid2), F, add(e.O, mul(e.ext, e.depth / 2)), e.ext, e.depth);
        if (!at) { onSteel.off++; skip(cls, 'a hole beside the web and flanges of its built-up member', op); continue; }   // i18n-ignore
        if (at.s <= at.part.profile.t / 2 + 0.5) onSteel.on++; else onSteel.off++;   // its middle in the plate, not only touching it
        const h = { face: at.face, x: round3(at.x), y: round3(at.y), d: r2(2 * e.prof.r), ...slot(at.part.frame, at.face === 'web' ? F.v : F.u) };
        if (!m.holes.some((q) => q.face === h.face && Math.abs(q.x - h.x) < 0.5 && Math.abs(q.y - h.y) < 0.5 && Math.abs(q.d - h.d) < 0.05)) { try { tx.addHole(mid2, h); } catch (err) { skip(cls, err.message, op); continue; } }
        got(cls);
        continue;
      }
      const pr = getProfile(m.profile, tx.s.profiles);
      const f = frame(m.start, m.end, m.rotation), voff = voffFor(m.position, pr.depth);
      const ax = dot(e.ext, f.x), au = dot(e.ext, f.u), av = dot(e.ext, f.v);
      if (e.prof.kind === 'circle' || e.prof.kind === 'slot') {
        const mid = add(e.O, mul(e.ext, e.depth / 2)), l = toLocal(f, mid, voff);
        const k = pr.kind;
        let faces = [], y = 0;
        if (Math.abs(ax) > 0.02) { skip(cls, t('ifcimp.why.hole-slanted'), op); continue; }
        if (k === 'CHS') { skip(cls, t('ifcimp.why.hole-tube'), op); continue; }
        if (Math.abs(au) > 0.98 && k !== 'PL') { faces = ['web']; y = l.v; }
        else if (Math.abs(av) > 0.98) {
          y = l.u;
          if (k === 'PL') faces = ['plate']; else if (k === 'L') faces = ['bottom'];
          else faces = ['top', 'bottom'].filter((face) => Math.abs(l.v - holeSpot(pr, { face, y }).v) < e.depth / 2);   // each flange or wall it goes through
          if (!faces.length) faces = [l.v > 0 ? 'top' : 'bottom'];
        }
        if (!faces.length) { skip(cls, t('ifcimp.why.hole-face'), op); continue; }
        if (l.x < -0.5 || l.x > f.len + 0.5) { skip(cls, t('ifcimp.why.hole-off'), op); continue; }
        const wall = k === 'RHS' && faces[0] === 'web' && e.depth < pr.b / 2 && Math.abs(l.u) > pr.b / 4 ? Math.sign(l.u) : 0;   // an opening in one wall of a tube
        const d = r2(2 * e.prof.r), x = round3(l.x), yy = round3(y);
        let failed = '';
        for (const face of faces) if (!m.holes.some((h) => h.face === face && Math.abs(h.x - x) < 0.5 && Math.abs(h.y - yy) < 0.5 && Math.abs(h.d - d) < 0.05 && (h.wall || 0) === wall)) {
          try { tx.addHole(mid2, { face, x, y: yy, d, ...slot(f, face === 'web' ? f.v : f.u), ...(wall ? { wall } : {}) }); } catch (err) { failed = err.message; }
        }
        if (failed) skip(cls, failed); else got(cls);
        continue;
      }
      // a rectangle: a cope when it takes the full width from one end, from the top or the bottom
      const pts = [];
      for (const s0 of [0, e.depth]) for (const a of [-1, 1]) for (const b of [-1, 1]) pts.push(toLocal(f, add(add(add(e.O, mul(e.ext, s0)), mul(e.prof.X, a * e.prof.x / 2)), mul(e.prof.Y, b * e.prof.y / 2)), voff));
      const lo = (k) => Math.min(...pts.map((q) => q[k])), hi = (k) => Math.max(...pts.map((q) => q[k]));
      const L = f.len, h2 = pr.depth / 2, w2 = pr.width / 2;
      const okKind = pr.kind === 'I' || pr.kind === 'C';
      const atStart = lo('x') <= 0.5 && hi('x') > 0.5, atEnd = hi('x') >= L - 0.5 && lo('x') < L - 0.5;
      const fromTop = hi('v') >= h2 - 0.5 && lo('v') > -h2 + 0.5, fromBottom = lo('v') <= -h2 + 0.5 && hi('v') < h2 - 0.5;
      if (!okKind || lo('u') > -w2 + 0.5 || hi('u') < w2 - 0.5 || atStart === atEnd || fromTop === fromBottom) { skip(cls, t('ifcimp.why.opening-rect'), op); continue; }
      const length = Math.round((atStart ? Math.min(hi('x'), L) : L - Math.max(lo('x'), 0)) * 2) / 2;
      const depth = Math.round((fromTop ? h2 - lo('v') : hi('v') + h2) * 2) / 2;
      try { tx.addCut(mid2, { kind: 'cope', end: atStart ? 'start' : 'end', side: fromTop ? 'top' : 'bottom', length, depth }); got(cls); }
      catch (err) { skip(cls, err.message, op); }
    }
    for (const m of tx.s.members) if (m.holes?.some((h) => h.slot)) for (const h of inSlots(m.holes)) { tx.removeHole(m.id, h.id); made.inSlot = (made.inSlot || 0) + 1; }   // Manafe3: a round hole inside a slot takes no steel
    // bolts
    const jointOf = (fid) => { const p = fileProps.get(fid); if (!p) return {}; const say = (k, n) => (p.get(k) ? `${Number(p.get(n)) || 1} ${p.get(k)}` : ''); return { joint: p.get('Connection'), nw: [say('Nut', 'Nuts'), say('Washer', 'Washers')].filter(Boolean).join(' + ') }; };   // Manafe3
    for (const fid of fastenerIds) {
      const fe = line(fid), cls = clsName(fe);
      const e = extrusionOf(fe);
      const Mel = fe.ObjectPlacement ? placement(ref(fe.ObjectPlacement)) : I4();
      const rods = e.all?.length > 1 ? rodsOf(fe, e.all) : [];
      const list = (rods.length > 1 ? rods : [e]).map((b) => ({
        head: b.why ? mul(Mel.O, toMm) : b.O, axis: b.why ? norm(Mel.Z) : b.ext,
        d: fe.NominalDiameter !== undefined && fe.NominalDiameter !== null ? n(fe.NominalDiameter) : b.prof?.kind === 'circle' ? 2 * b.prof.r : NaN,
        L: fe.NominalLength !== undefined && fe.NominalLength !== null ? n(fe.NominalLength) : b.why ? NaN : b.depth,
      }));
      if (list.some(({ d, L }) => !(d > 0) || !(L > 0))) { skip(cls, t('ifcimp.why.bolt-size'), fe); continue; }
      if (e.all?.length > 1 && !rods.length) bundleN++;
      const kind = /ANCHOR/i.test(String(val(fe.PredefinedType) || '')) ? 'ANCHORBOLT' : 'BOLT';
      const grade = cleanText(val(fe.ObjectType) || materialOf.get(fid) || '', 20);
      try { for (const { d, L, head, axis } of list) { tx.addBolt({ d: r2(d), length: r2(L), grade, kind, head: head.map(round3), axis, ...jointOf(fid) }); boltsN++; } got(cls); }
      catch (err) { skip(cls, err.message, fe); }
    }
  });
  /** Manafe3: members welded to a main one: a plain member by `attach`, a built-up one by m3weldTo (build.js finds the piece that holds the plate). */
  function weldOn(tx, list, mainId, weld = 0) {
    const main = tx.s.members.find((x) => x.id === mainId);
    if (!main.bu) { tx.setAttach(list, mainId, weld); if (!(weld > 0) && !ownFile) for (const id of list) if (tx.s.members.find((x) => x.id === id).attach) tx.updateMember(id, { m3ifc: true }); return; }
    for (const id of list) if (!tx.s.members.find((x) => x.id === id).bu) tx.updateMember(id, { m3weldTo: mainId, m3ifc: true });
  }
  /** Each IfcElementAssembly whose parts came in welds them to its main one. Inside the import's change. */
  function keepAssemblies(tx, memberOf, got) {
    const inner = new Set(assemblyIds.flatMap((a) => (kids.get(a) || []).filter((c) => assemblyIds.includes(c))));
    const partsOf = (a, d = 0) => (d > 8 ? [] : (kids.get(a) || []).flatMap((c) => (memberOf.has(c) ? [c] : partsOf(c, d + 1))));
    const used = new Set();
    for (const a of assemblyIds) {
      if (m3Asm.has(a)) continue;   // Manafe3 (changed file, 0.14.2 merge): a built-up member's assembly came back as that member (above), not as welded parts
      const el = line(a), cls = clsName(el);
      const src = partsOf(a).filter((c) => !used.has(c));
      if (!src.length) { skip(cls, t('ifcimp.why.assembly-empty'), el); continue; }
      got(cls);
      if (inner.has(a)) continue;                                  // its parts belong to the assembly around it
      for (const c of src) used.add(c);
      const rows = src.map((c) => {
        const m = tx.s.members.find((x) => x.id === memberOf.get(c));
        if (m.bu) return { src: c, id: m.id, plate: false, bu: true, volume: volumeOf(m) };   // Manafe3: a built-up member read from the file
        const pr = getProfile(m.profile, tx.s.profiles), L = len(sub(m.end, m.start));
        return { src: c, id: m.id, plate: m.type === 'plate', volume: m.type === 'plate' ? outlineArea(m.outline || rectOutline(L, pr.b)) * pr.t : pr.area * L };
      }).sort((x, y) => x.plate - y.plate || y.volume - x.volume);
      const main = rows[0], mark = cleanText(val(el.Tag) || '', 30);
      if (mark && fileProps.size) { const m = tx.s.members.find((x) => x.id === main.id); m.m3tag = mark; }   // Manafe3: the shipped piece's mark
      for (const r of rows.slice(1)) {
        const w = Number(ownProps.get(r.src)?.WeldSize);
        if (r.bu) continue;   // Manafe3: it ships as its own pieces
        weldOn(tx, [r.id], main.id, w > 0 && w <= 100 ? w : 0);
        if (w > 0 && w <= 100) weldedN++;
      }
      if (rows.length < 2) continue;
      if (main.plate && rows.every((r) => r.plate)) plateGroups++;
      const tag = String(val(el.Tag) || val(el.Name) || '');
      const patch = {};
      if (main.plate && /^(\d+-)?B\d+$/.test(tag)) patch.asmAs = 'beam';
      else if (main.plate && /^(\d+-)?C\d+$/.test(tag)) patch.asmAs = 'column';
      const m = tx.s.members.find((x) => x.id === main.id);
      Object.assign(m, patch);
      for (const r of rows) {   // a tapered beam of ours: the sizes and which plate is which
        let b = null;
        try { b = JSON.parse(String(ownProps.get(r.src)?.BuiltUp || '')); } catch { b = null; }
        if (!b || !['web', 'top', 'bottom'].includes(b.role)) continue;
        const q = tx.s.members.find((x) => x.id === r.id);
        const spec = b.role === 'web' ? cleanBuiltup(b) : null;
        if (b.role === 'web' ? r.id !== main.id || !spec.ok : r.id === main.id) continue;
        q.role = b.role;
        if (spec) { q.builtup = spec.spec; builtUpN++; }
      }
    }
  }
  // Manafe3: cleats and brackets go with the column or rafter they stand on (manafe3/ifc-assemble.js); not in a file of our own
  if (made.linked && !ownFile) model.change(t('ifcimp.undo'), (tx) => Object.assign(made, shipWithHost(tx, build(tx.s), weldOn)));
  // Manafe3: a file with no grid gets the lines its main columns stand on (manafe3/ifc-grid.js): the elevations and dimensions need them
  if (!ownFile && !model.state.grids.x.length && !model.state.grids.y.length && model.state.members.some((m) => m.bu)) {
    const g = frameGrid(model.state.members, build(model.state).parts);
    if (g) {
      const lv = [...model.state.levels];
      for (const l of g.levels) if (!lv.some((q) => Math.abs(q.z - l.z) < 100 || q.name === l.name)) lv.push(l);
      model.change(t('ifcimp.undo'), (tx) => { tx.setGrids(g.grids); tx.setLevels(lv); });
      warnings.push('The file has no grid lines: ' + (g.grids.x.length + g.grids.y.length) + ' were made through the main columns\' centres at the base, and the levels ' + g.levels.map((l) => l.name + ' +' + l.z).join(', ') + ' were read from the steel. CHECK the labels against your drawings.');   // i18n-ignore: Manafe3 words
    }
  }
  if (clippedN) warnings.push(t('ifcimp.warn.clipped', { n: clippedN }));
  if (bundleN) warnings.push(t('ifcimp.warn.bolt-bodies', { n: bundleN }));
  if (plateGroups > builtUpN && !made.fileWelds) warnings.push(t('ifcimp.warn.plate-groups', { n: plateGroups - builtUpN }));   // FX.1152
  // Manafe3; i18n-ignore: Manafe3 words (English for now)
  const counts = (m) => [...m].map(([k, c]) => c + ' × ' + k).join(', ') + '.';
  if (made.named.size) warnings.push('The file draws these sections otherwise than their name; the name\'s section is used because the file\'s own weight agrees with it: ' + counts(made.named));
  if (made.unnamed.size) warnings.push('CHECK: the file draws these sections otherwise than their name, and gives no weight that settles it; they are kept as drawn: ' + counts(made.unnamed));
  if (made.closed) warnings.push(made.closed + ' small step(s) in depth (up to ' + STEP_MAX + ' mm) between the lengths of tapered members were closed; the depths at the member ends are the file\'s.');
  if (made.small) warnings.push(made.small + ' built-up member(s) have a web under 6 mm or a flange under 8 mm (your shop minimums): the file\'s sizes are kept.');
  if (made.joined) warnings.push(made.lengths + ' elements were joined end to end into ' + made.joined + ' columns and rafters of one piece: same element name, one line, no plate between them in the file. CHECK if you want a field splice there.');
  if (joints.long) warnings.push(joints.long + ' columns or rafters were left in lengths: one piece would be over 12 m.');
  if (made.moved) warnings.push(made.moved + ' cleat plates written with a purlin or girt were linked to the column or rafter they stand on.');
  if (made.brackets) warnings.push(made.brackets + ' short brackets were linked to the column they stand on (taken as shop welded: the file does not say).');
  if (made.linked && !fastenerIds.length && !openingIds.length) warnings.push('The file has no bolts, no holes and no weld sizes: the drawings show the plates and leave those out.');
  if (made.split) warnings.push(made.split + ' more built-up member(s): an element whose lengths do not meet came in as more than one member.');
  const notList = [...notConverted].map(([k, nn]) => { const [cls, why] = k.split('|'); return { cls, n: nn, why }; }).sort((a, b) => b.n - a.n || a.cls.localeCompare(b.cls));
  if (made.standNames.size) warnings.push('CHECK: the file draws lipped C and Z sections of different thicknesses all with one thickness. The thickness in the section\'s name is used' + (made.standIn ? '; the file\'s weights are of the drawn ' + made.standIn + ' mm, so the weights here are lower' : '') + ': ' + counts(made.standNames));
  if (made.inSlot) warnings.push(made.inSlot + ' round holes inside a slot of the same plate were left out: the slot is what is cut.');   // Manafe3 (i18n-ignore)
  if (made.short.length) warnings.push('CHECK: ' + made.short.length + ' tapered members stop up to ' + Math.round(Math.max(...made.short)) + ' mm short of the plane that cuts their end in the file (a haunch that does not reach its end plate). They are drawn to that plane.');
  if (made.welded) warnings.push(made.welded + ' members were linked to the piece the file says they are shop welded to.');   // i18n-ignore: Manafe3 words
  return {
    onSteel,
    state: model.state,
    report: { schema, unit: unitName, toMm, converted, notConverted: notList, rc: { ...rcReport, hosts: [...rcReport.hosts].map(([name, n]) => ({ name, n })) }, grids: model.state.grids.x.length + model.state.grids.y.length, levels: levels.length, customProfiles: [...customs.values()].map((c) => c.profile.name), items, tapered: made.tapered, linked: { n: made.linked, hosts: made.hosts }, lost: made.lost, bolts: boltsN, builtUp: builtUpN, welded: weldedN, warnings: [...new Set(warnings)] },
  };
}

/** A custom profile for dims: reuses one with the same dims; name from the file (made unique). Returns its name or null. */
function custom(customs, pname, p, fallback) {
  const key = JSON.stringify(Object.entries(p).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 100) / 100 : v]));
  if (customs.has(key)) return customs.get(key).profile.name;
  let base = cleanText(pname || fallback, 34).trim() || fallback;
  if (/^PL\s*\d/i.test(base)) base = fallback;   // a plate's name is never free, whatever follows it
  let name = base, i = 2;
  const ending = (end) => base.slice(0, 40 - end.length).trim() + end;   // a name has 40 characters at most (profiles.js cleanCustom)
  const taken = (nm) => CATALOG.has(nm.toUpperCase()) || /^PL\s*\d/i.test(nm) || [...customs.values()].some((c) => c.profile.name.toUpperCase() === nm.toUpperCase());
  if (taken(name)) name = ending(' (file)');
  while (taken(name)) name = ending(' (' + i++ + ')');
  const r = cleanCustom({ ...p, name });
  if (!r.ok) return null;
  customs.set(key, r);
  return r.profile.name;
}

/** Element id → material name (IfcMaterial, or the first of a layer / profile / constituent set), its own or else its type's. */
function materialMap(W, api, mid, ids, line, ref, val, clsName) {
  const out = new Map();
  const nameOf = (id, d = 0) => {
    const m = line(id);
    if (!m || d > 4) return '';
    const c = clsName(m);
    if (c === 'IfcMaterial') return val(m.Name) || '';
    if (c === 'IfcMaterialProfileSetUsage' || c === 'IfcMaterialProfileSetUsageTapering') return nameOf(ref(m.ForProfileSet), d + 1);
    if (c === 'IfcMaterialLayerSetUsage') return nameOf(ref(m.ForLayerSet), d + 1);
    if (c === 'IfcMaterialProfileSet') return nameOf(ref((m.MaterialProfiles || [])[0]), d + 1);
    if (c === 'IfcMaterialLayerSet') return nameOf(ref((m.MaterialLayers || [])[0]), d + 1);
    if (c === 'IfcMaterialConstituentSet') return nameOf(ref((m.MaterialConstituents || [])[0]), d + 1);
    if (c === 'IfcMaterialProfile' || c === 'IfcMaterialLayer' || c === 'IfcMaterialConstituent') return nameOf(ref(m.Material), d + 1);
    if (c === 'IfcMaterialList') return nameOf(ref((m.Materials || [])[0]), d + 1);
    return '';
  };
  for (const id of ids(W.IFCRELASSOCIATESMATERIAL)) {
    const r = line(id);
    const nm = nameOf(ref(r.RelatingMaterial));
    if (!nm) continue;
    for (const o of r.RelatedObjects || []) out.set(ref(o), nm);
  }
  for (const id of ids(W.IFCRELDEFINESBYTYPE)) {
    const r = line(id), nm = out.get(ref(r.RelatingType));
    if (nm) for (const o of r.RelatedObjects || []) if (!out.has(ref(o))) out.set(ref(o), nm);
  }
  return out;
}

/**
 * The width of the strip an outline is, when it is one all along (a bent plate seen from its side: two faces the same distance apart), else 0.
 * A strip of length L and width w has the area L·w and half the perimeter L + w; then most of its edge must have the other face at w.
 * A bend is round on its outside, so a bent plate has four sharp corners, those of its ends; an L or U cut from plate has more.
 */
function stripWidth(o) {
  if (o.inner?.length) return 0;
  const half = outlinePerimeter(o) / 2, d = half * half - 4 * outlineArea(o);
  if (d < 0) return 0;
  const w = (half - Math.sqrt(d)) / 2, poly = tessellate(o.pts), step = Math.max(w / 2, half / 400);
  const edges = poly.map((a, i) => { const b = poly[(i + 1) % poly.length]; return { a, d: [b[0] - a[0], b[1] - a[1]] }; }).filter((e) => Math.hypot(...e.d) > 1e-6);
  const sharp = edges.filter(({ d: q }, i) => { const p = edges.at(i - 1).d; return Math.atan2(p[0] * q[1] - p[1] * q[0], p[0] * q[0] + p[1] * q[1]) > Math.PI / 6; });
  if (sharp.length > 4) return 0;
  let same = 0;
  for (const { a, d: [dx, dy] } of edges) {
    const l = Math.hypot(dx, dy), k = Math.max(1, Math.ceil(l / step)), nx = -dy / l, ny = dx / l;   // into the plate: the outline runs counter-clockwise
    for (let i = 0; i < k; i++) {
      const s = (i + 0.5) / k, px = a[0] + dx * s, py = a[1] + dy * s;
      let near = Infinity;
      for (const q of edges) {
        const c = nx * q.d[1] - ny * q.d[0];
        if (Math.abs(c) < 1e-9) continue;
        const ex = q.a[0] - px, ey = q.a[1] - py, far = (ex * q.d[1] - ey * q.d[0]) / c, at = (ex * ny - ey * nx) / c;
        if (far > 1e-6 && far < near && at >= 0 && at <= 1) near = far;
      }
      if (Math.abs(near - w) <= 0.05 * w) same += l / k;
    }
  }
  return same > half ? w : 0;
}

const r1 = (v) => String(Math.round(v * 10) / 10);
const r2 = (v) => Math.round(v * 100) / 100;
const round3 = (v) => Math.round(v * 1000) / 1000 + 0;

/** The report as plain lines (for the dialog and the status bar). */
export function reportLines(report) {
  const conv = Object.entries(report.converted);
  const lines = [];
  lines.push(t('ifcimp.rep.schema', { schema: report.schema, unit: report.unit, factor: Number(report.toMm.toPrecision(6)) }));
  lines.push(t('ifcimp.rep.brought', { what: conv.length ? conv.map(([k, nn]) => nn + ' ' + k).join(', ') : t('ifcimp.rep.no-steel'), levels: report.levels, grids: report.grids }));
  if (report.customProfiles.length) lines.push(t('ifcimp.rep.custom', { list: report.customProfiles.join(', ') }));
  const holes = (report.converted.IfcOpeningElement || 0) + (report.converted.IfcOpeningStandardCase || 0) - (report.rc?.openings || 0), bolts = report.bolts || 0;
  if (holes || bolts) lines.push(t('ifcimp.rep.holes', { holes, bolts }));
  if (report.builtUp) lines.push(t('ifcimp.rep.builtup', { n: report.builtUp, welds: report.welded || 0 }));   // FX.1152
  // Manafe3; i18n-ignore: Manafe3 words (English for now)
  if (report.tapered) lines.push('Built-up (welded I) members: ' + report.tapered + '.');
  if (report.linked?.n) lines.push('Plates and other pieces linked to their member: ' + report.linked.n + ', on ' + report.linked.hosts + ' member(s).');
  if (report.lost) lines.push('Pieces of those members that did not come in: ' + report.lost + ' (listed below).');
  const rc = report.rc;   // 0.9 RC.1: what was read of the reinforcement
  if (rc && (rc.elements || rc.loose || rc.regenerated)) {
    if (rc.elements) lines.push(t('ifcimp.rep.rc-elements', { n: rc.elements, bars: rc.regenerated }));
    if (rc.loose) lines.push(t('ifcimp.rep.rc-loose', { n: rc.loose, sizes: Object.entries(rc.sizes).map(([k, v]) => v + ' × ' + k).join(', '), hosts: rc.hosts.length }));   // i18n-ignore: counts
    if (rc.unknownSize) lines.push(t('ifcimp.rep.rc-unknown', { n: rc.unknownSize }));
    if (rc.lengthDiff) lines.push(t('ifcimp.rep.rc-length', { n: rc.lengthDiff }));
  }
  return lines;
}
