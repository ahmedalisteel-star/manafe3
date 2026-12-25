#!/usr/bin/env node
/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * IFC import of steel models written by other PEB programs (app/manafe3/ifc-solids.js, app/ifc-import.js): the shapes MySteel
 * Studio writes, in small files made here (no client data). Expected values are by hand from the numbers in this file.
 *
 *  1. column of three tapered I extrusions (web 250 → 700, a 4 mm step at each meeting) + base plate → one built-up member + plate
 *  2. rafter: haunch as three plates in IfcCsgSolid with a plumb cut + a tapered extrusion + an end plate cut by two planes
 *  3. lipped C and Z and angles drawn as outlines, every turn and mirror; sharp and rounded corners
 *  4. round bars: IfcCircleProfileDef and IfcSweptDiskSolid
 *  5. what cannot be read is listed by name, type, GlobalId and reason; nothing is counted twice
 *  6. a section drawn otherwise than its name: the file's weight decides; without one it stays as drawn (negative controls)
 *  8. what ships as one piece (ifc-assemble.js): a column in two elements, its crane bracket, a girt's cleat; its assembly sheet; what
 *     must NOT be joined (general names, a splice plate, over 12 m)
 *  9. the drawing set of a building whose file has no grid (ifc-grid.js, iso.js): grid lines, levels, 3D view, roof plan, one sheet for
 *     equal frames, names; skew columns get no grid, a hidden part is not in the 3D view (negative controls)
 * 10. the shop floor's sheets (fab-sheet.js): sizes, angles, diagonals and positions by hand; nothing said of holes and welds but that they are missing
 *  7. files in metres and in millimetres give the same model; rotated placements; save / open; Manafe3's IFC out and back in
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(REPO, 'public_html/assets/apps/detailcraft/dev');
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
const { Model } = await mod('model.js');
const { build } = await mod('build.js');
const { markParts } = await mod('marks.js');
const { writeIfc } = await mod('ifc.js');
const { importIfc, reportLines } = await mod('ifc-import.js');
const { outlineSection, clippedPlate } = await mod('manafe3/ifc-solids.js');
const { cleanBuiltUp } = await mod('manafe3/builtup.js');
const { setField } = await mod('manafe3/builtup-ui.js');
const { m3Shape, cfArea } = await mod('manafe3/coldformed.js');
const { getProfile } = await mod('profiles.js');
const Rb = await mod('rebar.js');
const { W, api } = await (await import(pathToFileURL(path.join(REPO, 'tools/detailcraft-test/webifc-node.mjs')).href)).loadCcIfc(APP);
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const near = (a, b, tol = 0.01) => Math.abs(a - b) <= tol;
const nearP = (p, q, tol = 0.01) => p.every((v, i) => near(v, q[i], tol));

// ---- a small IFC4 writer (lengths given in mm, written in the file's unit) ----
function file(unit = 'm') {
  const k = unit === 'm' ? 0.001 : 1, rows = [], els = [];
  let guid = 0;
  const num = (v) => { const s = String(+(+v).toPrecision(15)); return /[.e]/.test(s) ? s.replace('e', 'E') : s + '.'; };
  const add = (t) => { rows.push(t); return '#' + rows.length; };
  const pt = (p) => add(`IFCCARTESIANPOINT((${p.map((v) => num(v * k)).join(',')}))`);
  const dir = (d) => add(`IFCDIRECTION((${d.map(num).join(',')}))`);
  const ax3 = (o, z = [0, 0, 1], x = [1, 0, 0]) => add(`IFCAXIS2PLACEMENT3D(${pt(o)},${dir(z)},${dir(x)})`);
  const ax2 = (o) => add(`IFCAXIS2PLACEMENT2D(${pt(o)},$)`);
  const ctx = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${ax3([0, 0, 0])},$)`);
  const units = add(`IFCUNITASSIGNMENT((${add(`IFCSIUNIT(*,.LENGTHUNIT.,${unit === 'm' ? '$' : '.MILLI.'},.METRE.)`)}))`);
  add(`IFCPROJECT('0000000000000000000001',$,'t',$,$,$,$,(${ctx}),${units})`);
  const F = {
    add, pt, dir, ax3,
    I: (d, bf, tw, tf, vc = 0) => add(`IFCISHAPEPROFILEDEF(.AREA.,'BU',${ax2([0, vc])},${[bf, d, tw, tf].map((v) => num(v * k)).join(',')},$,$,$)`),
    rect: (x, y, name = 'PL') => add(`IFCRECTANGLEPROFILEDEF(.AREA.,'${name}',${ax2([0, 0])},${num(x * k)},${num(y * k)})`),
    circle: (r) => add(`IFCCIRCLEPROFILEDEF(.AREA.,'ROD',${ax2([0, 0])},${num(r * k)})`),
    poly: (pts, name = 'X') => add(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,'${name}',${add(`IFCPOLYLINE((${[...pts, pts[0]].map(pt).join(',')}))`)})`),
    ext: (prof, o, z, x, L, d = [0, 0, 1]) => add(`IFCEXTRUDEDAREASOLID(${prof},${ax3(o, z, x)},${dir(d)},${num(L * k)})`),
    taper: (p0, p1, o, z, x, L) => add(`IFCEXTRUDEDAREASOLIDTAPERED(${p0},${ax3(o, z, x)},${dir([0, 0, 1])},${num(L * k)},${p1})`),
    disk: (a, b, r) => add(`IFCSWEPTDISKSOLID(${add(`IFCPOLYLINE((${pt(a)},${pt(b)}))`)},${num(r * k)},$,$,$)`),
    // the steel on n's side of p is kept: the half-space taken off is the side of the plane's normal (AgreementFlag .F.), so the normal is −n
    cut: (s, p, n) => add(`IFCBOOLEANCLIPPINGRESULT(.DIFFERENCE.,${s},${add(`IFCHALFSPACESOLID(${add(`IFCPLANE(${ax3(p, n.map((v) => -v), Math.abs(n[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1])})`)},.F.)`)})`),
    csg: (s) => add(`IFCCSGSOLID(${s})`),
    el(cls, name, solids, { type = 'Steel', at = null, weight = null, tag = 'T' } = {}) {
      const g = '1' + String(++guid).padStart(21, '0');
      const place = add(`IFCLOCALPLACEMENT($,${at ? ax3(...at) : ax3([0, 0, 0])})`);
      const shape = add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${add(`IFCSHAPEREPRESENTATION(${ctx},'Body','SolidModel',(${solids.join(',')}))`)}))`);
      const e = add(`${cls}('${g}',$,'${name}',$,'${type}',${place},${shape},'${tag}',$)`);
      if (weight !== null) add(`IFCRELDEFINESBYPROPERTIES('2${g.slice(1)}',$,$,$,(${e}),${add(`IFCPROPERTYSET('3${g.slice(1)}',$,'Any_Member',$,(${add(`IFCPROPERTYSINGLEVALUE('Weight',$,IFCMASSMEASURE(${num(weight)}),$)`)}))`)})`);
      els.push(e);
      return g;
    },
    text() {
      add(`IFCRELASSOCIATESMATERIAL('4000000000000000000000',$,$,$,(${els.join(',')}),${add(`IFCMATERIAL('ASTM A572 Gr.50',$,'Steel')`)})`);
      return `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('','',(''),(''),'','','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n${rows.map((r, i) => `#${i + 1}=${r};`).join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
    },
  };
  return F;
}
const read = async (F) => { const r = await importIfc(W, api, new TextEncoder().encode(F.text()), { name: 't' }); const b = build(r.state); return { ...r, b, by: (n) => r.state.members.find((m) => m.name === n), kg: (id) => b.parts.filter((p) => p.member === id).reduce((s, p) => s + (p.plateWeight ?? p.weight), 0) }; };
const total = (r) => Object.values(r.report.converted).reduce((a, n) => a + n, 0) + r.report.notConverted.reduce((a, q) => a + q.n, 0);

// ---- 1. tapered column + base plate ----------------------------------------------------------------------------------
// outer face at x = −133, section into the building (+x): profile Y = −x when Z is up and X is along +y
function column(F, opts) {
  const lengths = [[270, 416], [420, 566], [570, 716]].map(([a, b], i) => F.taper(F.I(a, 250, 5, 10, -a / 2), F.I(b, 250, 5, 10, -b / 2), [-133, 0, 2000 * i], [0, 0, 1], [0, 1, 0], 2000));
  return F.el('IFCCOLUMN', 'C1', [lengths[0], F.ext(F.rect(350, 366), [0, 0, -25], [0, 0, -1], [0, 1, 0], 25, [0, 0, -1]), lengths[1], lengths[2]], opts);
}
{
  const F = file(); column(F);
  const r = await read(F), c = r.by('C1'), p = r.state.members.find((m) => m.type === 'plate');
  ok(r.state.members.length === 2 && r.report.converted.IfcColumn === 1 && !r.report.notConverted.length && !r.report.items.length, '1: one column and its plate, counted once', r.report);
  ok(c.type === 'column' && c.bu.segments.length === 1, '1: one straight taper', c.bu);
  const s = c.bu.segments[0];
  ok(near(s.hwStart, 250) && near(s.hwEnd, 696) && s.tw === 5 && s.top.b === 250 && s.top.t === 10 && s.bot.b === 250 && s.bot.t === 10, '1: start 270, end 716 deep as in the file; web 5, flanges 250 × 10', s);
  ok(nearP(c.start, [-133, 0, 0]) && nearP(c.end, [-133, 0, 6000]), '1: the line is the straight outer face', [c.start, c.end]);
  const web = r.b.parts.find((q) => q.id === c.id + '.s1.web'), inner = web.frame.v.map((v) => -v);
  ok(nearP(inner, [1, 0, 0], 1e-6), '1: the section hangs into the building (+x)', inner);
  // by hand: webs (250 + 696) / 2 × 6000 × 5, outer flange 250 × 10 × 6000, inner the same over √(6000² + 446²)
  const kg = ((250 + 696) / 2 * 6000 * 5 + 2500 * 6000 + 2500 * Math.hypot(6000, 446)) * 7.85e-6;
  ok(near(r.kg(c.id), kg, 0.01), '1: weight ' + kg.toFixed(2) + ' kg', r.kg(c.id));
  ok(p.profile === 'PL25x350' && p.m3weldTo === c.id && near(r.kg(p.id), 350 * 366 * 25 * 7.85e-6, 0.001), '1: the base plate 25 × 350 × 366 is linked to the column', p);
  ok(r.b.parts.find((q) => q.id === p.id).attachTo === c.id + '.s1.web', '1: and ships with it');
  ok(nearP([0, 1, 2].map((i) => (p.start[i] + p.end[i]) / 2), [0, 0, -12.5]), '1: the plate lies from z −25 to 0', [p.start, p.end]);
  ok(c.material === 'ASTM A572 Gr.50' && web.material === 'ASTM A572 Gr.50' && p.material === 'ASTM A572 Gr.50', '1: material as in the file');
  ok(r.report.warnings.some((w) => /^2 small step/.test(w)) && r.report.warnings.some((w) => /^1 built-up member\(s\) have a web under 6/.test(w)), '1: the closed steps and the thin web are said', r.report.warnings);
  ok(reportLines(r.report).some((l) => /linked to their member: 1, on 1/.test(l)), '1: the report counts the linked plate');
  // the shop minimums still hold for a member that was not read from a file (negative control), and an edit keeps the freedom
  const plain = { segments: c.bu.segments.map((q) => ({ ...q, grade: 'S355' })) };
  let err = ''; try { cleanBuiltUp(plain, 6000); } catch (e) { err = e.message; }
  ok(/shop minimum 6 mm/.test(err), '1: without the file mark the 5 mm web is still refused', err);
  ok(cleanBuiltUp(setField(c.bu, 0, 'hwEnd', 650), 6000).segments[0].tw === 5, '1: a depth can be edited');
}
{ // a taper that does bend stays two segments, shop-joined; a step too large is two members
  const F = file();
  const seg = (a, b, z) => F.taper(F.I(a, 200, 6, 10, -a / 2), F.I(b, 200, 6, 10, -b / 2), [0, 0, z], [0, 0, 1], [0, 1, 0], 2000);
  F.el('IFCCOLUMN', 'BEND', [seg(300, 600, 0), seg(600, 600, 2000)]);
  F.el('IFCCOLUMN', 'STEP', [seg(300, 400, 0), seg(500, 600, 2000)]);
  const r = await read(F), m = r.by('BEND');
  ok(m.bu.segments.length === 2 && m.bu.segments[1].joint === 'shop' && m.bu.segments[0].hwEnd === 580, '1: a bend keeps its place', m.bu.segments);
  const st = r.state.members.filter((q) => q.name.startsWith('STEP'));
  ok(st.length === 2 && st.every((q) => q.bu) && r.report.warnings.some((w) => /1 more built-up member/.test(w)) && total(r) === 2, '1: a 100 mm step is not hidden: two members, and said', st.map((q) => q.name));
}
{ // symmetric taper: the line is the middle
  const F = file();
  F.el('IFCBEAM', 'SYM', [F.taper(F.I(300, 200, 6, 10), F.I(500, 200, 6, 10), [0, 0, 0], [1, 0, 0], [0, 1, 0], 4000)]);
  F.el('IFCBEAM', 'SKEW', [F.taper(F.I(300, 200, 6, 10, 0), F.I(500, 200, 6, 10, 30), [0, 500, 0], [1, 0, 0], [0, 1, 0], 4000)]);
  const r = await read(F);
  ok(r.by('SYM').bu.segments[0].straight === 'centre' && nearP(r.by('SYM').end, [4000, 0, 0]), '1: symmetric taper', r.by('SYM'));
  ok(!r.by('SKEW') && r.report.items.length === 1 && /neither flange/.test(r.report.items[0].why), '1: neither flange straight: listed, not guessed', r.report.items);
}

// ---- 2. rafter with a haunch in plates, plumb cuts and an end plate ----------------------------------------------------
// roof slope 1:10; the line starts at x 500; the haunch (700 → 500 over 1500) is cut plumb at x 608
const c10 = 1 / Math.hypot(1, 0.1), s10 = 0.1 * c10, RX = [c10, 0, s10], RV = [-s10, 0, c10];
const onR = (x, v, y = 0) => [500 + x * RX[0] + v * RV[0], y, 9000 + x * RX[2] + v * RV[2]];
function rafter(F, name = 'RF1', extra = []) {
  const flat = (pts, t) => F.cut(F.ext(F.poly(pts), onR(0, 0, -t / 2), [0, -1, 0], RX, t, [0, 0, -1]), [608, 0, 0], [1, 0, 0]);   // drawn in the web's plane, extruded towards +y
  const top = flat([[0, -10], [1500, -10], [1500, 0], [0, 0]], 175), bot = flat([[0, -700], [1500, -500], [1500, -490], [0, -690]], 175);
  const web = flat([[0, -690], [1500, -490], [1500, -10], [0, -10]], 4);
  const tail = F.taper(F.I(500, 175, 4, 10, -250), F.I(400, 175, 4, 10, -200), onR(1500, 0), RX, [0, 1, 0], 2500);
  // the end plate: a block along the rafter cut by x = 583 and x = 608, 25 thick and plumb
  const block = F.ext(F.rect(195, 760), onR(-20, -380), RX, [0, 1, 0], 250);
  const plate = F.cut(F.cut(block, [583, 0, 0], [1, 0, 0]), [608, 0, 0], [-1, 0, 0]);
  return F.el('IFCBEAM', name, [F.csg(plate), F.csg(top), F.csg(bot), F.csg(web), tail, ...extra.map((f) => f(F))], { type: 'Rafter' });
}
{
  const F = file(); rafter(F);
  const r = await read(F), m = r.by('RF1'), p = r.state.members.find((q) => q.type === 'plate');
  ok(r.state.members.length === 2 && total(r) === 1 && !r.report.items.length && !r.report.lost, '2: one rafter and one end plate', r.report);
  ok(m.bu.segments.length === 2 && m.bu.segments[1].joint === 'shop', '2: haunch + rafter', m.bu.segments);
  const [a, b] = m.bu.segments, x0 = 108 / c10;   // x = 608 on the roof line, along the rafter
  ok(near(b.hwStart, 480) && near(b.hwEnd, 380) && a.tw === 4 && a.top.b === 175 && a.top.t === 10 && a.bot.t === 10, '2: 500 → 400 deep, web 4, flanges 175 × 10', [a, b]);
  ok(near(a.hwStart, 700 - 200 * x0 / 1500 - 20, 0.01) && near(a.length, 1500 - x0, 0.01), '2: the depth where the cut meets the roof line', a);
  ok(near(m.start[0], 608) && near(m.start[2], 9000 + 10.8) && nearP(m.end, onR(4000, 0)), '2: the line starts on the plumb cut', [m.start, m.end]);
  const web = r.b.parts.find((q) => q.id === m.id + '.s1.web'), pt = ([x, v]) => web.frame.o.map((o, i) => o + web.frame.x[i] * x + web.frame.v[i] * v);
  const face = web.profile.outline.map(pt).filter((q) => q[0] < 640);
  ok(face.length === 2 && face.every((q) => near(q[0], 608)), '2: the web ends plumb at x = 608 over its whole depth', face);
  const flange = r.b.parts.find((q) => q.id === m.id + '.s1.bot');
  // the lower flange keeps the haunch's own line: its middle at x along 1500 is 495 below, slope 200 / 1500
  ok(near(Math.atan2(dot(flange.frame.x, RV), dot(flange.frame.x, RX)), Math.atan(200 / 1500), 1e-4), '2: the haunch flange keeps its slope', flange.frame.x);
  ok(!m.clipped && !r.report.warnings.some((w) => /clip/i.test(w)), '2: no cut left out', r.report.warnings);
  ok(p.profile === 'PL25x195' && p.m3weldTo === m.id && near(r.kg(p.id), 195 * 760 / c10 * 25 * 7.85e-6, 0.02), '2: plumb end plate 25 × 195 × 763.8', [p, r.kg(p.id)]);
  ok(near(p.start[0], 595.5) && near(p.end[0], 595.5), '2: between x 583 and 608', [p.start, p.end]);
  ok(r.b.parts.find((q) => q.id === p.id).attachTo === m.id + '.s1.web' && !r.b.parts.some((q) => q.weldProblem), '2: linked to the rafter it touches');
  // save / open and our own IFC keep the member as it is
  const M = new Model(r.state), back = new Model(); const w = back.load(M.toJSON());
  ok(!w.warnings.length && JSON.stringify(back.state.members) === JSON.stringify(r.state.members), '2: saved and opened: the same members', w.warnings);
  const mk = markParts(r.b, {}); const txt = writeIfc(r.state, r.b, Object.assign(mk, { footingMark: new Map() }), Rb.bendingSchedule([]), {});
  const again = await importIfc(W, api, new TextEncoder().encode(txt), { name: 'again' }), m2 = again.state.members.find((q) => q.bu);
  ok(m2 && JSON.stringify(m2.bu) === JSON.stringify(m.bu), '2: Manafe3\'s own IFC out and back in keeps the segments and cuts', m2 && m2.bu);
}
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
{ // cuts of other members: square ones shorten, others are left out and said, as before
  const F = file();
  const bar = (o) => F.ext(F.I(300, 150, 7, 11), o, [1, 0, 0], [0, 1, 0], 5000);
  F.el('IFCBEAM', 'SQ', [F.csg(F.cut(F.cut(bar([0, 0, 0]), [100, 0, 0], [1, 0, 0]), [4800, 0, 0], [-1, 0, 0]))]);
  F.el('IFCBEAM', 'OB', [F.cut(bar([0, 900, 0]), [100, 0, 0], [0.8, 0, 0.6])]);
  const r = await read(F);
  ok(near(r.by('SQ').start[0], 100) && near(r.by('SQ').end[0], 4800), '2: a square cut shortens the beam', r.by('SQ'));
  ok(near(r.by('OB').start[0], 0) && r.report.warnings.length === 1, '2: an oblique cut on a plain beam is left out and said', r.report.warnings);
  const P = clippedPlate({ pts: [[0, 0, 0], [100, 0, 0], [100, 100, 0], [0, 100, 0]], dir: [0, 0, 1], depth: 10, clips: [{ p: [50, 0, 0], n: [Math.SQRT1_2, Math.SQRT1_2, 0] }] });
  ok(P && P.loop.length === 5 && near(P.thickness, 10), '2: a corner cut off a plate: five corners', P);
}

// ---- 3. outlines: C, Z, angles --------------------------------------------------------------------------------------
{
  const turn = (loop, deg, mir) => { const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180); return loop.map(([x, y]) => { const X = mir ? -x : x; return [X * c - y * s + 30, X * s + y * c - 12]; }); };
  let n = 0;
  for (const [kind, r] of [['CFC', 0], ['CFC', 2], ['CFZ', 0], ['CFZ', 3]]) for (const deg of [0, 90, 180, 270, 17]) for (const mir of [false, true]) {
    const p = { kind, H: 200, B: 65, D: 20, t: 2, r };
    const drawn = r ? m3Shape(p).loops[0] : m3Shape({ ...p, r: 0 }).loops[0];
    const g = outlineSection(turn(drawn, deg, mir));
    const same = g && g.kind === kind && near(g.dims.H, 200, 0.05) && near(g.dims.B, 65, 0.05) && near(g.dims.D, 20, 0.05) && near(g.dims.t, 2, 0.05) && near(g.dims.r, r, 0.3);
    // the section put back with its axes covers the drawn outline
    const back = same && m3Shape({ ...p }).loops[0].map(([u, v]) => [0, 1].map((i) => g.pos.O[i] + g.pos.X[i] * u + g.pos.Y[i] * v));
    const lies = back && back.every((q) => turn(drawn, deg, mir).some((d) => Math.hypot(d[0] - q[0], d[1] - q[1]) < 0.6));
    if (same && lies) n++; else console.log('  ', kind, r, deg, mir, g);
  }
  ok(n === 40, '3: C and Z, sharp and rounded, five turns, both hands: size and place', n);
  ok(outlineSection([[0, 0], [100, 0], [100, 10], [10, 10], [10, 60], [0, 60]])?.dims.h === 60, '3: an unequal angle: 100 along u, 60 along v');
  ok(outlineSection([[0, 0], [100, 0], [100, 12], [10, 12], [10, 100], [0, 100]]) === null, '3: legs of two thicknesses are not an angle');
  ok(outlineSection([[0, 0], [200, 0], [200, 10], [105, 10], [105, 200], [95, 200], [95, 10], [0, 10]]) === null, '3: a T is not read as one of them');
}
{
  const F = file(), z = [[1, -100], [-64, -100], [-64, -80], [-62, -80], [-62, -98], [-1, -98], [-1, 100], [64, 100], [64, 80], [62, 80], [62, 98], [1, 98]];
  const mirror = z.map(([x, y]) => [-x, y]), L = [[60, -48], [60, -60], [-60, -60], [-60, 60], [-48, 60], [-48, -48]];
  F.el('IFCMEMBER', 'PU', [F.ext(F.poly(z, 'Z 200x65x20x2'), [0, 0, 5000], [0, 1, 0], [1, 0, 0], 6000)], { type: 'Purlin' });
  F.el('IFCMEMBER', 'PM', [F.ext(F.poly(mirror, 'Z 200x65x20x2'), [1500, 0, 5000], [0, 1, 0], [1, 0, 0], 6000)], { type: 'Purlin' });
  F.el('IFCMEMBER', 'BR', [F.ext(F.poly(L, 'L120X120X12'), [0, 0, 0], [0, 0.6, 0.8], [1, 0, 0], 5000)]);
  F.el('IFCPLATE', 'GP', [F.ext(F.poly([[0, 0], [300, 0], [300, 100], [100, 100], [100, 300], [0, 300]]), [0, 0, 0], [0, 0, 1], [1, 0, 0], 10)]);
  F.el('IFCMEMBER', 'PC', [F.ext(F.poly(z, 'Z 200x65x20x2'), [3000, 0, 5000], [0, 1, 0], [1, 0, 0], 6000), F.ext(F.rect(250, 200), [3000, -100, 5000], [0, 0, 1], [0, 1, 0], 6)], { type: 'Purlin' });
  const r = await read(F), pu = r.by('PU'), prof = getProfile(pu.profile, r.state.profiles);
  ok(r.state.members.length === 6 && total(r) === 5 && !r.report.items.length, '3: all in', r.report);
  ok(prof.kind === 'CFZ' && prof.H === 200 && prof.B === 65 && prof.D === 20 && prof.t === 2, '3: Z 200 × 65 × 20 × 2', prof);
  // by hand (sharp inside, r = 0): 2 × [196 + 2 × 61 + 2 × 18 + 4 × (π / 2) × 1] = 720.566 mm² × 6 m
  ok(near(r.kg(pu.id), 720.566 * 6000 * 7.85e-6, 0.01), '3: 33.94 kg', r.kg(pu.id));
  const topFlange = (m) => { const q = r.b.parts.find((x) => x.id === m.id); return Math.sign(q.frame.u[0] * q.frame.v[2]); };   // Manafe3's Z: top flange towards +u
  ok(topFlange(pu) === -1 && topFlange(r.by('PM')) === 1, '3: the Z and its mirror image point opposite ways (drawn upside down: profile Y = −z, so the upper flange of the first points to −x)', [topFlange(pu), topFlange(r.by('PM'))]);
  ok(near(pu.start[1], 0) && near(pu.end[1], 6000) || near(pu.start[1], 6000) && near(pu.end[1], 0), '3: the purlin runs along the building', pu);
  const br = getProfile(r.by('BR').profile, r.state.profiles);
  ok(br.kind === 'L' && br.b === 120 && br.t === 12 && nearP(r.by('BR').end, [0, 3000, 4000]), '3: L120 × 12 bracing', r.by('BR'));
  ok(r.by('GP').type === 'plate' && r.by('GP').outline.pts.length === 6, '3: an L-shaped plate stays a plate (negative control)', r.by('GP'));
  ok(r.state.members.find((m) => m.type === 'plate' && m.attach === r.by('PC').id), '3: a purlin\'s plate is linked to it');
}
// ---- 4. round bars ---------------------------------------------------------------------------------------------------
{
  const F = file();
  F.el('IFCMEMBER', 'R20', [F.ext(F.circle(10), [0, 0, 0], [1, 0, 0], [0, 1, 0], 3000)]);
  F.el('IFCMEMBER', 'R16', [F.disk([0, 500, 0], [0, 500, 2500], 8)]);
  F.el('IFCPLATE', 'DISC', [F.ext(F.circle(100), [0, 900, 0], [0, 0, 1], [1, 0, 0], 10)]);
  F.el('IFCMEMBER', 'R200', [F.ext(F.circle(100), [0, 2000, 0], [1, 0, 0], [0, 1, 0], 3000)]);
  const r = await read(F);
  ok(r.by('R20').profile === 'RD20' && nearP(r.by('R20').end, [3000, 0, 0]) && near(r.kg(r.by('R20').id), Math.PI * 100 * 3000 * 7.85e-6, 0.001), '4: a 20 mm rod', r.by('R20'));
  ok(r.by('R16').profile === 'RD16' && nearP(r.by('R16').end, [0, 500, 2500]), '4: a swept 16 mm rod', r.by('R16'));
  ok(r.by('DISC').type === 'plate', '4: a disc stays a plate');
  ok(!r.by('R200') && /200 mm/.test(r.report.items[0].why), '4: a 200 mm round is listed', r.report.items);
}

// ---- 5. what cannot be read is listed --------------------------------------------------------------------------------
{
  const F = file();
  const brep = () => { const v = [[0, 0, 0], [100, 0, 0], [0, 100, 0], [0, 0, 100]].map(F.pt), f = [[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3]].map((q) => F.add(`IFCFACE((${F.add(`IFCFACEOUTERBOUND(${F.add(`IFCPOLYLOOP((${q.map((i) => v[i]).join(',')}))`)},.T.)`)}))`)); return F.add(`IFCFACETEDBREP(${F.add(`IFCCLOSEDSHELL((${f.join(',')}))`)})`); };
  const g1 = F.el('IFCBEAM', 'ODD', [brep()], { type: 'Crane rail' });
  const g2 = F.el('IFCCOLUMN', 'HALF', [brep(), F.ext(F.rect(300, 300), [0, 0, 0], [0, 0, 1], [1, 0, 0], 20)], { type: 'Column' });
  const g3 = F.el('IFCCOLUMN', 'MOST', [F.ext(F.I(300, 200, 6, 10), [900, 0, 0], [0, 0, 1], [1, 0, 0], 3000), brep()], { type: 'Column' });
  const r = await read(F), it = r.report.items;
  ok(it.length === 3 && total(r) === 3, '5: three lines, three elements counted once', r.report);
  ok(it[0].name === 'ODD' && it[0].type === 'Crane rail' && it[0].guid === g1 && it[0].cls === 'IfcBeam' && it[0].why && !it[0].what, '5: name, type, GlobalId and reason', it[0]);
  ok(it[1].guid === g2 && !r.by('HALF') && r.state.members.length === 1, '5: a column whose shaft cannot be read does not come in as its base plate', it[1]);
  ok(r.by('MOST') && it[2].guid === g3 && it[2].what && r.report.lost === 1, '5: a piece not read of a column that came in is listed too', it[2]);
}

// ---- 6. drawn otherwise than named -----------------------------------------------------------------------------------
{
  const F = file(), box = [[60, 60], [-60, 60], [-60, -60], [60, -60]], tube = (120 * 120 - 114 * 114) * 6000 * 7.85e-6;   // 66.13 kg
  const z3 = [[1.5, -100], [-65, -100], [-65, -80], [-62, -80], [-62, -97], [-1.5, -97], [-1.5, 100], [65, 100], [65, 80], [62, 80], [62, 97], [1.5, 97]];
  const bar = (name, x, prof, weight) => F.el('IFCMEMBER', name, [F.ext(prof, [x, 0, 0], [0, 1, 0], [1, 0, 0], 6000)], { weight });
  bar('TUBE', 0, F.poly(box, 'T120X120X3'), tube);
  bar('NOKG', 500, F.poly(box, 'T120X120X3'), null);
  bar('TEE', 1000, F.poly(box, 'T120X120X3'), (120 * 3 + 117 * 3) * 6000 * 7.85e-6);   // the weight of a T: not a tube
  bar('Z18', 1500, F.poly(z3, 'Z 200x65x20x1.8'), cfArea({ H: 200, B: 65, D: 20, t: 1.8, r: 0 }) * 6000 * 7.85e-6);
  bar('Z3', 2000, F.poly(z3, 'Z 200x65x20x1.8'), null);
  const r = await read(F), pr = (n) => getProfile(r.by(n).profile, r.state.profiles);
  ok(pr('TUBE').kind === 'RHS' && pr('TUBE').t === 3 && pr('TUBE').b === 120, '6: a tube drawn solid is a tube when the weight says so', pr('TUBE'));
  ok(pr('NOKG').kind === 'PL' && pr('TEE').kind === 'PL', '6: without that weight it stays the solid bar the file draws', [pr('NOKG').kind, pr('TEE').kind]);
  ok(pr('Z18').t === 1.8 && pr('Z18').B === 65 && pr('Z3').t === 3, '6: Z 1.8 drawn 3 mm thick: 1.8 with the weight, 3 without', [pr('Z18').t, pr('Z3').t]);
  ok(r.report.warnings.some((w) => /^The file draws/.test(w) && /1 × T120X120X3/.test(w) && /1 × Z 200x65x20x1.8/.test(w)) && r.report.warnings.some((w) => /^CHECK/.test(w) && /2 × T120X120X3/.test(w)), '6: both are said', r.report.warnings);
}
{ const F = file(); F.el('IFCMEMBER', 'S4', [F.ext(F.add(`IFCRECTANGLEHOLLOWPROFILEDEF(.AREA.,'SHS',$,0.1,0.1,0.004,$,$)`), [0, 0, 0], [0, 1, 0], [1, 0, 0], 3000)]); const r = await read(F); ok(getProfile(r.by('S4').profile, r.state.profiles).t === 4, '6: a 4.0 mm wall takes the 4.0 mm size, not the first within 0.5 mm', r.by('S4').profile); }

// ---- 7. units and placements -----------------------------------------------------------------------------------------
{
  const both = [];
  for (const unit of ['m', 'mm']) { const F = file(unit); column(F, { at: [[7000, 1000, 250], [0, 0, 1], [0, 1, 0]] }); rafter(F); both.push(await read(F)); }
  const [a, b] = both.map((r) => r.state.members);
  ok(a.length === 4 && a.every((m, i) => nearP(m.start, b[i].start, 0.002) && nearP(m.end, b[i].end, 0.002) && m.profile === b[i].profile), '7: metres and millimetres: the same model', [a.length, b.length]);
  const c = both[0].by('C1');   // turned a quarter: the outer face (−133 along the building's x) is now −133 along y
  ok(nearP(c.start, [7000, 867, 250]) && nearP(c.end, [7000, 867, 6250]), '7: a turned and moved element', [c.start, c.end]);
}

// ---- 8. one piece in the shop, and its sheet -------------------------------------------------------------------------
{
  const { drawingSet } = await mod('drawings.js');
  // the outer face at x -133, inwards +x: depth 270 → 720 over 6000, then 720 for 3000 (web 4 there, 5 below)
  const lower = (F, name, z = 0, o = {}) => F.el('IFCCOLUMN', name, [F.taper(F.I(270, 250, 5, 10, -135), F.I(720, 250, 5, 10, -360), [-133, 0, z], [0, 0, 1], [0, 1, 0], 6000), ...(o.base === false ? [] : [F.ext(F.rect(350, 366), [0, 0, z - 25], [0, 0, -1], [0, 1, 0], 25, [0, 0, -1])])]);
  const upper = (F, name, { z = 6000, L = 3000, extra = [] } = {}) => F.el('IFCCOLUMN', name, [F.ext(F.I(720, 250, 4, 10, -360), [-133, 0, z], [0, 0, 1], [0, 1, 0], L), ...extra]);
  const F = file();
  lower(F, 'F1 Column L'); upper(F, 'F1 Column L');
  F.el('IFCBEAM', 'F1 bracket', [F.ext(F.I(520, 200, 8, 10), [587, 0, 5000], [1, 0, 0], [0, 1, 0], 367)]);   // 587 = 720 - 133: on the inner flange (at z 5000 the face is 75 back)
  F.el('IFCBEAM', 'F2 bracket', [F.ext(F.I(520, 200, 8, 10), [587, 0, 7000], [1, 0, 0], [0, 1, 0], 367)]);
  F.el('IFCBEAM', 'runway', [F.ext(F.I(300, 200, 8, 10), [587, 0, 8000], [1, 0, 0], [0, 1, 0], 5000)]);
  const z3 = [[1.5, -100], [-65, -100], [-65, -80], [-62, -80], [-62, -97], [-1.5, -97], [-1.5, 100], [65, 100], [65, 80], [62, 80], [62, 97], [1.5, 97]];
  F.el('IFCMEMBER', 'girt', [F.ext(F.poly(z3, 'Z 200x65x20x3'), [0, -250, 7500], [1, 0, 0], [0, 1, 0], 5000),
    F.ext(F.rect(100, 200), [227, -138, 7520], [0, -1, 0], [0, 0, 1], 12),          // the seat, on the gusset's end (y -138 … -150)
    F.ext(F.rect(125, 8), [227, -2, 7520], [0, -1, 0], [0, 0, 1], 136)]);            // the gusset, from the web's face (y -2) out
  const r = await read(F), S = r.state, c = r.by('F1 Column L');
  ok(S.members.filter((m) => m.bu).length === 1 && r.report.converted.IfcColumn === 2 && total(r) === 6, '8: two elements of one name are one column, both counted', r.report.converted);
  ok(nearP(c.start, [-133, 0, 0]) && nearP(c.end, [-133, 0, 9000]) && c.bu.segments.length === 2 && c.bu.segments[1].joint === 'shop' && near(c.bu.segments[0].length, 6000) && c.bu.segments[1].hwStart === 700, '8: 6000 + 3000 on the outer face, one shipping piece', c.bu);
  // by hand: webs (250 + 700) / 2 × 6000 × 5 and 700 × 3000 × 4; outer flange 9000, inner √(6000² + 450²) + 3000, all 250 × 10
  const kg = (475 * 6000 * 5 + 700 * 3000 * 4 + 2500 * (9000 + Math.hypot(6000, 450) + 3000)) * 7.85e-6;
  ok(near(r.kg(c.id), kg, 0.02), '8: weight ' + kg.toFixed(2), r.kg(c.id));
  const M = markParts(r.b, S), main = c.id + '.s1.web', inAsm = (n) => { const m = r.by(n); return M.asmOf.get(r.b.parts.find((p) => p.member === m.id).id) === main; };
  ok(inAsm('F2 bracket') && !inAsm('F1 bracket') && !inAsm('runway'), '8: the bracket on the flange ships with the column; one off its face and a 5 m beam do not');
  const cl = S.members.filter((m) => m.type === 'plate' && m.name.startsWith('girt'));
  ok(cl.length === 2 && cl.every((m) => inAsm(m.name)) && !inAsm('girt'), '8: the gusset on the web and the seat on the gusset go with the column, the girt does not', cl.map((m) => [m.name, m.m3weldTo]));
  const w = r.b.welds.filter((q) => q.m3);
  ok(w.length && w.every((q) => q.unknown && q.size === null && /NOT GIVEN/.test(q.status)), '8: no weld size is made up', w.slice(0, 2));
  const set = drawingSet(S, r.b, M, { date: '' }), sh = set.sheets.find((q) => q.id === 'assembly:' + M.asmMark.get(main)), txt = sh.items.filter((q) => q.k === 'text').map((q) => String(q.s));
  ok(!set.builtUpLeftOut.length && sh && txt.some((q) => /NOT FOR ISSUE/.test(q)) && txt.some((q) => /weld - NOT GIVEN/.test(q)) && !sh.welds.length, '8: the full column has a sheet: stamped, no weld symbol', txt.slice(0, 5));
  ok(['6000', '3000', '9000', '700'].every((q) => txt.includes(q)) && !txt.some((q) => /NaN|undefined/.test(q)), '8: its lengths and depth are dimensioned', txt);
  ok(near(Number(txt.filter((q) => /^\d+\.\d$/.test(q)).map(Number).sort((a, b) => b - a)[0]), Math.round(10 * r.b.parts.filter((p) => M.asmOf.get(p.id) === main).reduce((s, p) => s + (p.plateWeight ?? p.weight), 0)) / 10, 0.11), '8: the part list adds up to the parts');
  // NEGATIVE CONTROLS
  const F2 = file();
  lower(F2, 'COLUMN'); upper(F2, 'COLUMN'); upper(F2, 'COLUMN', { z: 20000 });
  lower(F2, 'SPLICED', 30000); upper(F2, 'SPLICED', { z: 36000, extra: [F2.ext(F2.rect(250, 720), [227, 0, 36000], [0, 0, 1], [0, 1, 0], 20)] });
  lower(F2, 'LONG', 50000); upper(F2, 'LONG', { z: 56000, L: 7000 });
  const q = await read(F2), n = (x) => q.state.members.filter((m) => m.name === x).length;
  ok(n('COLUMN') === 3 && n('SPLICED') === 2 && n('LONG') === 2, '8: not joined: a general name, a plate at the joint, 13 m', [n('COLUMN'), n('SPLICED'), n('LONG')]);
  ok(q.report.warnings.some((x) => /^1 columns or rafters were left in lengths/.test(x)), '8: the long one is said');
  // a rafter whose flange changes 10 → 6 (straight top): the plates stay as in the file
  const F3 = file(), I = (d, tf) => F3.I(d, 175, 4, tf, -d / 2);
  F3.el('IFCBEAM', 'R1', [F3.taper(I(570, 10), I(370, 10), [0, 0, 5000], [1, 0, 0], [0, -1, 0], 4000)]);
  F3.el('IFCBEAM', 'R1', [F3.taper(I(362, 6), I(412, 6), [4000, 0, 5000], [1, 0, 0], [0, -1, 0], 6000)]);
  const u = await read(F3), b = u.by('R1'), hand = (450 * 4000 * 4 + 375 * 6000 * 4 + 1750 * (4000 + Math.hypot(4000, 200)) + 1050 * (6000 + Math.hypot(6000, 50))) * 7.85e-6;
  ok(u.state.members.length === 1 && b.bu.segments.map((s) => s.top.t).join() === '10,6' && near(u.kg(b.id), hand, 0.02), '8: a flange change is one piece, weight ' + hand.toFixed(2), [u.kg(b?.id), b?.bu]);
}

// ---- 9. a building without a grid: its lines, levels and general sheets ----------------------------------------------
{
  const { drawingSet } = await mod('drawings.js');
  const { isoView, isoLines, solidsOf } = await mod('manafe3/iso.js');
  const { frameGrid } = await mod('manafe3/ifc-grid.js');
  (await mod('i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
  // span 20000 (x), frames at y 0, 5000, 10000; the columns' outer faces are 133 outside the lines, their foot 266 deep: centres on the lines
  const Ys = [0, 5000, 10000], I = (F, d, tf = 8) => F.I(d, 250, 5, tf, -d / 2);
  const make = ({ skew = 0, names = true } = {}) => {
    const F = file();
    Ys.forEach((y, i) => {
      const n = names ? `F${i + 1} ` : '';
      for (const [side, x, dx] of [['L', -133, 1], ['R', 20133, -1]]) F.el('IFCCOLUMN', `${n}Column ${side}`, [F.taper(I(F, 266), I(F, 716), [x + skew * i, y, 0], [0, 0, 1], [0, dx, 0], 8000)]);
      for (const [side, x, dx] of [['L', 600, 1], ['R', 19400, -1]]) F.el('IFCBEAM', `${n}Rafter ${side}`, [F.taper(F.I(600, 200, 5, 8), F.I(400, 200, 5, 8), [x, y, 8300], [dx, 0, 0.1], [0, 1, 0], 9445)]);
    });
    const z3 = [[1.5, -100], [-65, -100], [-65, -80], [-62, -80], [-62, -97], [-1.5, -97], [-1.5, 100], [65, 100], [65, 80], [62, 80], [62, 97], [1.5, 97]];
    for (let k = 0; k < 6; k++) for (const y of [0, 5000]) F.el('IFCMEMBER', `Purlin ${k}`, [F.ext(F.poly(z3, 'Z 200x65x20x3'), [1500 + 1600 * k, y, 8800 + 160 * k], [0, 1, 0], [1, 0, 0], 5000)]);
    return F;
  };
  const r = await read(make()), S = r.state, lab = (l) => l.map((g) => g.label + g.at).join(' ');
  ok(lab(S.grids.x) === 'A0 B20000' && lab(S.grids.y) === '10 25000 310000', '9: lines through the columns\' centres at the base', S.grids);
  ok(S.levels.some((l) => l.name === 'Eave' && l.z === 8000), '9: the eave level', S.levels);
  ok(r.report.warnings.some((q) => /no grid lines: 5 were made/.test(q) && /CHECK/.test(q)), '9: the report says the lines were made', r.report.warnings);
  const M = markParts(r.b, S), set = drawingSet(S, r.b, M, { date: '', m3: {} }), ids = set.sheets.map((q) => q.id), by = (id) => set.sheets.find((q) => q.id === id);
  const txt = (q) => q.items.filter((i) => i.k === 'text').map((i) => String(i.s));
  ok(ids[0] === 'view3d' && by('view3d').items.length > 100, '9: the first sheet is the 3D view', ids);
  const frames = ids.filter((q) => q.startsWith('elevation:y')), named = frames.map((q) => by(q).title).join(' | ');
  ok(ids.filter((q) => q.startsWith('elevation:x')).length === 2 && [1, 2, 3].every((n) => new RegExp('\\b' + n + '\\b').test(named)), '9: every line has an elevation, or is named on one', named);
  ok(set.sheets.every((q) => txt(q).some((t) => /NOT FOR ISSUE/.test(t)) && !txt(q).some((t) => /NaN|undefined/.test(t))), '9: every sheet is stamped');
  ok(txt(by('plan:Eave')).filter((t) => /^BR\d+$/.test(t)).length >= 12, '9: the roof plan has the purlins above its band, by mark alone', txt(by('plan:Eave')));
  const sub = (re) => set.sheets.some((q) => q.kind === 'assembly' && txt(q).some((t) => re.test(t)));
  ok(sub(/^Purlin /) && sub(/^Rafter /) && !sub(/^Brace /), '9: assemblies carry the file\'s names');
  // a tapered web on the elevation is its outline: 266 deep at the foot, 716 at the top (with flanges), never its box
  const web = r.b.parts.find((p) => p.member === r.by('F1 Column L').id && p.profile.kind === 'SPL'), sol = solidsOf(web)[0], xAt = (z) => [...sol.a, ...sol.b].filter((q) => near(q[2], z, 0.5)).map((q) => q[0]);
  ok(near(Math.min(...xAt(0)), -125, 0.5) && near(Math.max(...xAt(0)), 125, 0.5) && near(Math.max(...xAt(8000)), 575, 0.5), '9: the web stands where the file has it', [xAt(0), xAt(8000)]);
  // NEGATIVE CONTROLS
  const box = (y, w) => ({ profile: { kind: 'PL', width: w, depth: w }, frame: { o: [0, y, (1000 - w) / 2], x: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] }, voff: 0, length: w }), at = (l) => isoLines(isoView(l, { dir: [0, -1, 0] }), 10).length;
  ok(at([box(0, 1000)]) === at([box(0, 1000), box(3000, 500)]) && at([box(0, 1000), box(-3000, 500)]) > at([box(0, 1000)]), '9: a part behind another is not drawn, one in front is');
  const sk = await read(make({ skew: 700 }));
  ok(!sk.state.grids.x.length && !sk.state.grids.y.length && !sk.report.warnings.some((q) => /no grid lines/.test(q)), '9: columns not on lines: no grid is made up', sk.state.grids);
  ok(frameGrid(S.members.filter((m) => m.type !== 'column'), r.b.parts) === null, '9: no columns, no grid');
}

// ---- 10. the shop floor's sheets --------------------------------------------------------------------------------------
{
  const { drawingSet } = await mod('drawings.js');
  const { corners, sizeOf, MISSING } = await mod('manafe3/fab-sheet.js');
  const F = file(), I = (d, tf = 10) => F.I(d, 250, 5, tf, -d / 2);
  // web 250 -> 700 over 6000 (flanges 10): bottom slope atan(450 / 6000) = 4.289 deg; base plate 25; a gusset and a seat on the web at z 2000
  F.el('IFCCOLUMN', 'F1 Column L', [F.taper(I(270), I(720), [-135, 0, 0], [0, 0, 1], [0, 1, 0], 6000), F.ext(F.rect(350, 366), [0, 0, -25], [0, 0, -1], [0, 1, 0], 25, [0, 0, -1])]);
  F.el('IFCMEMBER', 'girt', [F.ext(F.poly([[1.5, -100], [-65, -100], [-65, -80], [-62, -80], [-62, -97], [-1.5, -97], [-1.5, 100], [65, 100], [65, 80], [62, 80], [62, 97], [1.5, 97]], 'Z 200x65x20x3'), [0, -250, 1980], [1, 0, 0], [0, 1, 0], 5000),
    F.ext(F.rect(100, 200), [65, -138, 2000], [0, -1, 0], [0, 0, 1], 12), F.ext(F.rect(125, 8), [65, -2.5, 2000], [0, -1, 0], [0, 0, 1], 135.5)]);
  const r = await read(F), S = r.state, M = markParts(r.b, S), set = drawingSet(S, r.b, M, { date: '', m3: {} });
  const mark = M.asmMark.get(r.by('F1 Column L').id + '.s1.web'), sheet = (k) => set.sheets.find((q) => q.id === 'assembly:' + mark + ':' + k), txt = (q) => q.items.filter((i) => i.k === 'text').map((i) => String(i.s));
  const fit = sheet('fit'), pl = sheet('plates');
  ok(fit && pl, '10: a fit-up sheet and a plate sheet', set.sheets.map((q) => q.id));
  const p = txt(pl), f = txt(fit), has = (l, re) => l.some((q) => re.test(q));
  ok(['94.3\u00b0', '85.7\u00b0', '90\u00b0'].every((a) => p.includes(a)), '10: the web is cut at 94.3 and 85.7 degrees', p);
  // by hand: sqrt(6000^2 + 250^2) = 6005.2, sqrt(6000^2 + 700^2) = 6040.7, sqrt(6000^2 + 450^2) = 6016.9
  ok(has(p, /^diagonal 6005$/) && has(p, /^diagonal 6041$/) && has(p, /^6017 along the slope$/), '10: the diagonals and the sloped side', p);
  ok(has(p, /t = 5$/) && has(p, /^PL 5x700x6000 /) && has(p, /^PL 10x250x6000 /) && has(p, /^PL 10x250x6017 /) && has(p, /^PL 25x350x366 /) && has(p, /^PL 12x100x200 /) && has(p, /^PL 8x125x136 /), '10: every plate with its thickness and size', p);
  const plates = r.b.parts.filter((q) => M.asmOf.get(q.id) === r.by('F1 Column L').id + '.s1.web'), titles = p.filter((q) => /   t = /.test(q));
  ok(titles.length === new Set(plates.map((q) => M.partMark.get(q.id))).size && plates.every((q) => titles.some((t) => t.startsWith(M.partMark.get(q.id) + ' '))), '10: no plate left out', [titles, plates.length]);
  // the seat: z 1950 ... 2050 from the web's end; 100 below ... : its edges stand at x -35 and 165, the flange's face at -135
  const at = f.findIndex((q) => q === 'PL 12x100x200'), row = f.slice(at, at + 5);
  ok(row.join() === 'PL 12x100x200,1950,2050,100,300', '10: where the seat sits: 1950 to 2050 along, 100 to 300 from the flange', row);
  ok(['1', '2', '3', '4'].every((n) => f.includes(n)) && has(f, /^Fit the flanges to the web$/), '10: the order in pictures');
  ok([p, f].every((l) => l.includes(MISSING) && !has(l, /NaN|undefined/) && !has(l, /holes: |dia /)), '10: holes and welds are said to be missing, none is made up');
  ok(sizeOf(plates.find((q) => q.profileName === 'PL25x350')) === 'PL 25x350x366', '10: size words');
  // NEGATIVE CONTROLS: a square has only right angles; a point on a line and a 4 mm step are no corners; the inside angles add up
  ok(corners([[0, 0], [500, 0], [1000, 0], [1000, 300], [0, 300]]).every((q) => near(q.a, 90, 1e-6)) && corners([[0, 0], [500, 0], [1000, 0], [1000, 300], [0, 300]]).length === 4, '10: a point on a side is no corner');
  const up = [[0, 0], [1000, 0], [1400, 700], [300, 500]], sum = (l) => corners(l).reduce((s, q) => s + q.a, 0);
  ok(near(sum(up), 360, 1e-6) && near(sum([...up].reverse()), 360, 1e-6), '10: inside angles, either way round');
}

console.log(`test-manafe3-ifc-solids: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
