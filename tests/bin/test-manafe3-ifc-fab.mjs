#!/usr/bin/env node
/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * What an IFC file says for the shop (app/manafe3/ifc-fab.js, ifc-import.js, bolt-sheet.js, fab-sheet.js), in small files made here (no client data).
 * Expected values are by hand from the numbers in this file. Record: docs/reports/ifc-import-fabrication.md.
 *
 *  1. holes in the web and flanges of a tapered member; one beside the steel is listed, not moved (negative control)
 *  2. a file that writes its members turned over about their line: turned back, and said; a right-way file is not turned (negative control)
 *  3. slots: read, drawn once, a round hole inside one left out; a rectangle and a round hole are not slots (negative controls)
 *  4. weld sizes: read from the property set, ASSUMED said on the sheet, nothing made up where the file says nothing
 *  5. bolts: joints, nuts and washers, the bolt list and the anchor rod patterns; no such sheets without bolts (negative control)
 *  6. save and open keep all of it
 *  7. general notes, sizes on cold-formed sections, holes on a lipped C's web, a long position table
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
const { importIfc } = await mod('ifc-import.js');
const { drawingSet } = await mod('drawings.js');
const i18n = await mod('i18n.js'), EN = JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8'));
const { slotOf, weldRows, weldStatus, inSlots, ASSUMED, FROM_FILE } = await mod('manafe3/ifc-fab.js');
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
      els.push(e); F.last = e;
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

// ---- what a fabrication file has besides the shapes ----
let gid = 0;
const guid = () => '5' + String(++gid).padStart(21, '0');
const num = (v) => { const s = String(v); return /\./.test(s) ? s : s + '.'; };
function shapeOf(F, solid) {
  const ctx = '#' + (F.ctx ||= Number(F.text().match(/#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT/)[1]));
  return [F.add(`IFCLOCALPLACEMENT($,${F.ax3([0, 0, 0])})`), F.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${F.add(`IFCSHAPEREPRESENTATION(${ctx},'Body','SweptSolid',(${solid}))`)}))`)];
}
function opening(F, host, solid) {
  const [place, shape] = shapeOf(F, solid), o = F.add(`IFCOPENINGELEMENT('${guid()}',$,'hole',$,$,${place},${shape},$,.OPENING.)`);
  F.add(`IFCRELVOIDSELEMENT('${guid()}',$,$,$,${host},${o})`);
}
const across = { x: [0, 1, 0], y: [1, 0, 0], z: [1, 0, 0] };
const hole = (F, host, at, axis, d, depth) => { const z = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }[axis]; opening(F, host, F.ext(F.circle(d / 2), at, z, across[axis], depth)); };
const props = (F, el, set, o) => F.add(`IFCRELDEFINESBYPROPERTIES('${guid()}',$,$,$,(${el}),${F.add(`IFCPROPERTYSET('${guid()}',$,'${set}',$,(${Object.entries(o).map(([k, v]) => F.add(`IFCPROPERTYSINGLEVALUE('${k}',$,${typeof v === 'boolean' ? `IFCBOOLEAN(${v ? '.T.' : '.F.'})` : typeof v === 'number' ? `IFCREAL(${num(v)})` : `IFCLABEL('${v}')`},$)`)).join(',')}))`)})`);
const weldTo = (F, a, b) => F.add(`IFCRELCONNECTSELEMENTS('${guid()}',$,'Shop weld',$,$,${b},${a})`);
const bolt = (F, at, z, d, L, joint, kind = 'BOLT', grade = 'A325') => {
  const [place, shape] = shapeOf(F, F.ext(F.circle(d / 2), at, z, Math.abs(z[0]) > 0.5 ? [0, 1, 0] : [1, 0, 0], L));
  const b = F.add(`IFCMECHANICALFASTENER('${guid()}',$,'b',$,'${grade}',${place},${shape},$,${num(d / 1000)},${num(L / 1000)},.${kind}.)`);
  props(F, b, 'X_Bolt', { Connection: joint, Nut: 'Hex nut', Nuts: 1, Washer: 'Washer', Washers: 2 });
};
const draw = (r) => { const M = markParts(r.b, r.state), set = drawingSet(r.state, r.b, M, { date: '', m3: {} }); return { M, set, ids: set.sheets.map((q) => q.id), txt: (id) => (set.sheets.find((q) => q.id === id)?.items || []).filter((i) => i.k === 'text').map((i) => String(i.s)) }; };
const has = (l, re) => l.some((q) => re.test(q));

// column: outer face at x = -135, web 250 -> 700 over z 0 ... 6000 into the building (+x), web 5, flanges 250 x 10; `over` writes it on the wrong side
const HOLES = [[-60, 1000], [-60, 1100], [0, 3000], [0, 3100]];   // web: x, z
function column(F, over = false) {
  const I = (d) => F.I(d, 250, 5, 10, -d / 2);
  F.el('IFCCOLUMN', 'COL', [F.taper(I(270), I(720), [-135, 0, 0], [0, 0, 1], [0, over ? -1 : 1, 0], 6000)], { tag: 'c1-9' });
  const col = F.last;
  for (const [x, z] of HOLES) hole(F, col, [x, -20, z], 'y', 18, 40);
  for (const y of [-50, 50]) hole(F, col, [-150, y, 2000], 'x', 14, 40);          // the straight outer flange
  hole(F, col, [340, 40, 3000], 'x', 22, 40);                                       // the sloped inner one: 495 deep at z 3000, its outer face at x 360
  return col;
}
function seat(F, col, welds, tag = 'pl-1') {   // a plate 12 x 100 x 200 on the web, z 1950 ... 2050
  F.el('IFCPLATE', 'seat', [F.ext(F.rect(100, 200), [65, 2.5, 2000], [0, 1, 0], [0, 0, 1], 12)], { tag });
  const p = F.last; weldTo(F, p, col);
  if (welds) props(F, p, 'X_Weld', welds);
  return p;
}

// ---- 1. holes of a built-up member ----
const right = file(); column(right); seat(right, '#' + right.text().match(/#(\d+)=IFCCOLUMN/)[1], null);
const R = await read(right);
{
  const h = R.by('COL').holes, web = h.filter((q) => q.face === 'web'), top = h.filter((q) => q.face === 'top'), bottom = h.filter((q) => q.face === 'bottom');
  ok(h.length === 7 && web.length === 4 && h.length === R.report.converted.IfcOpeningElement, '1: seven holes, four in the web', h);
  // by hand: along the line = z; from the outer face, towards the inner flange = x + 135
  ok(HOLES.every(([x, z]) => web.some((q) => near(q.x, z) && near(Math.abs(q.y), x + 135) && q.d === 18)), '1: the web holes stand 75 and 135 from the outer face', web);
  const flat = [top, bottom].find((q) => q.length === 2), one = [top, bottom].find((q) => q.length === 1);
  ok(flat && one && flat.every((q) => near(q.x, 2000) && near(Math.abs(q.y), 50) && q.d === 14) && near(one[0].x, 3000, 2) && near(Math.abs(one[0].y), 40) && one[0].d === 22, '1: two in the outer flange, one in the sloped inner flange', [top, bottom]);
  const W0 = R.b.parts.filter((p) => p.holes?.length);
  ok(W0.reduce((s, p) => s + p.holes.length, 0) === 7, '1: each on its own plate', W0.map((p) => [p.id, p.holes.length]));
  const D = draw(R), mark = D.M.asmMark.get(R.by('COL').id + '.s1.web'), pl = D.txt(`assembly:${mark}:plates`), fit = D.txt(`assembly:${mark}:fit`);
  ok(has(pl, /holes: .*dia 18/) && has(pl, /2 x dia 14/) && has(pl, /1 x dia 22|dia 22/), '1: the holes are said on the plate sheet', pl.filter((q) => /dia/.test(q)));
  ok(has(fit, /NOT IN THE IFC FILE: weld sizes/) && !has(fit, /weld \d/), '1: no weld size in the file: none is written (negative control)', fit);
  ok(!R.report.warnings.some((w) => /turned over/.test(w)), '1: a file that is right is not turned (negative control)', R.report.warnings);
}
{
  const F = file(), col = column(F); hole(F, col, [400, -20, 1000], 'y', 18, 40);   // the member ends at x 210 there
  const r = await read(F);
  ok(r.by('COL').holes.length === 7 && JSON.stringify(r.report.notConverted.concat(r.report.items)).includes('beside the web and flanges'), '1: a hole beside the steel is listed, not moved (negative control)', r.report.notConverted);
}

// ---- 2. members written turned over about their line ----
{
  const F = file(); column(F, true); seat(F, '#' + F.text().match(/#(\d+)=IFCCOLUMN/)[1], null);
  const r = await read(F), a = r.by('COL'), b = R.by('COL');
  ok(/turned over/.test(r.report.warnings[0] || ''), '2: it is said, first of all', r.report.warnings);
  const S = (m) => m.holes.map((h) => [h.face, h.x, Math.round(h.y * 10) / 10, h.d].join()).sort().join(' ');
  ok(nearP(a.start, b.start) && nearP(a.end, b.end) && S(a) === S(b), '2: and is then the same column as the right file gives', [S(a), S(b)]);
  const box = (q) => { const w = q.b.parts.find((p) => p.id === q.by('COL').id + '.s1.web'); return w.frame.v.map((v) => Math.round(v * 1e6) / 1e6 + 0); };
  ok(box(r).join() === box(R).join(), '2: its web hangs to the same side', [box(r), box(R)]);
  // NEGATIVE CONTROL: without holes nothing tells it, and the file is taken as written
  const G = file(), I = (d) => G.I(d, 250, 5, 10, -d / 2);
  G.el('IFCCOLUMN', 'COL', [G.taper(I(270), I(720), [-135, 0, 0], [0, 0, 1], [0, -1, 0], 6000)]);
  const g = await read(G);
  ok(box(g).join() !== box(R).join() && !g.report.warnings.some((w) => /turned over/.test(w)), '2: no holes: taken as written (negative control)');
}

// ---- 3. slots ---- (0.17: kept as upstream's slot { run, a }, run = overall length - d)
const slotPts = (sl, d, c, n = 8) => { const r = d / 2, a = sl / 2 - r; return [1, -1].flatMap((s) => Array.from({ length: n + 1 }, (_, i) => { const w = s * -Math.PI / 2 + i * Math.PI / n; return [c[0] + s * a + r * Math.cos(w), c[1] + r * Math.sin(w)]; })); };
{
  const s = slotOf(slotPts(100, 22, [20, -30]));
  ok(s && near(s.c[0], 20, 0.01) && near(s.c[1], -30, 0.01) && near(s.d, 22, 0.01) && near(s.sl, 100, 0.01), '3: a slot 22 x 100', s);
  ok(slotOf([[0, 0], [100, 0], [100, 22], [0, 22]]) === null, '3: a rectangle is not a slot (negative control)');
  ok(slotOf(Array.from({ length: 32 }, (_, i) => [11 * Math.cos(i * Math.PI / 16), 11 * Math.sin(i * Math.PI / 16)])) === null, '3: nor is a round hole (negative control)');
  const S = { id: 's', face: 'plate', x: 100, y: 0, d: 22, slot: { run: 78, a: 0 } }, at = (x, y, d = 22, face = 'plate') => inSlots([S, { id: 'h', face, x, y, d }]).length;
  ok(at(100, 0) === 1 && at(139, 0) === 1 && at(140, 0) === 0 && at(100, 1) === 0 && at(100, 0, 24) === 0 && at(100, 0, 22, 'web') === 0, '3: only a hole wholly inside the slot is left out');
  const F = file();
  F.el('IFCPLATE', 'clip', [F.ext(F.rect(220, 200), [0, 0, 0], [0, 0, 1], [1, 0, 0], 6)]);
  const p = F.last;
  opening(F, p, F.ext(F.poly(slotPts(100, 22, [20, -30])), [0, 0, -5], [0, 0, 1], [1, 0, 0], 16));
  hole(F, p, [10, -30, -5], 'z', 22, 16);    // the bolt's hole, inside the slot
  hole(F, p, [-80, 60, -5], 'z', 18, 16);
  const r = await read(F), h = r.by('clip').holes;
  ok(h.length === 2 && h.filter((q) => q.slot).length === 1 && h.some((q) => q.d === 18 && !q.slot) && r.report.warnings.some((w) => /^1 round holes inside a slot/.test(w)), '3: the slot and the other hole stay', [h, r.report.warnings]);
  // on the steel: the slot's middle at (20, -30), its length along x
  const part = r.b.parts.find((q) => q.member === r.by('clip').id || q.id === r.by('clip').id), q = h.find((k) => k.slot), f = part.frame, c = [0, 1].map((i) => f.o[i] + f.x[i] * q.x + f.u[i] * q.y), a = q.slot.a * Math.PI / 180, way = [0, 1].map((i) => f.x[i] * Math.cos(a) + f.u[i] * Math.sin(a));
  ok(near(c[0], 20, 0.1) && near(c[1], -30, 0.1) && near(Math.abs(way[0]), 1, 1e-3) && near(q.slot.run + q.d, 100, 0.1) && near(q.d, 22, 0.1), '3: at its place, along its line', [c, way, q]);
  i18n.init({ strings: EN }); const D = draw(r), all = D.ids.flatMap(D.txt); i18n.init({ strings: {} });
  ok(has(all, /22x100 slotted/), '3: and said on the sheet (0.17 words: width x overall length)', all);
}

// ---- 3b. an end cut at an angle (0.17) ---- a bracket W 500 deep, cut at atan(0.04) = 2.2906 deg through x = 100 at mid depth
{
  const F = file();
  F.el('IFCBEAM', 'BK', [F.cut(F.ext(F.I(520, 200, 8, 10), [0, 0, 0], [1, 0, 0], [0, 1, 0], 500), [100, 0, 0], [1, 0, 0.04].map((v) => v / Math.hypot(1, 0.04)))]);
  hole(F, F.last, [400, 50, 240], 'z', 22, 40);
  const r = await read(F), m = r.by('BK'), p = r.b.parts.find((q) => q.member === m.id), h = p.holes[0];
  // by hand: 260 x 0.04 = 10.4, so the steel runs from x = 89.6 (one flange) and x = 110.4 (the other) to 500
  ok(near(m.start[0], 89.6) && near(p.length, 410.4) && m.cuts.length === 1 && near(Math.abs(m.cuts[0].web), 2.2906, 0.001), '3b: the line starts at the longest point of the cut', [m.start, p.length, m.cuts]);
  ok(p.holes.length === 1 && near(p.frame.o[0] + p.frame.x[0] * h.x, 400), '3b: the hole stays at x = 400', [p.frame.o, h]);
}

// ---- 4. welds ----
{
  const m = (o) => new Map(Object.entries(o));
  const w = weldRows(m({ Shop: true, Welds: '8 mm fillet both sides, 840 mm: flanges to end plate -> rf1; 6 mm fillet, 400 mm: web to end plate -> rf1' }));
  ok(w.length === 2 && w[0].s === 8 && w[0].b && w[0].l === 840 && w[1].s === 6 && !w[1].b && w[0].n === 'flanges to end plate', '4: each run of the file is a row', w);
  ok(weldRows(m({ WeldType: 'CJP groove', WeldSize: 10 })).length === 0 && weldRows(m({})).length === 0, '4: another weld than a fillet is not guessed (negative control)');
  ok(weldStatus({ n: 'ASSUMED 6 mm' }) === ASSUMED && weldStatus({ n: 'x' }) === FROM_FILE, '4: what the file itself assumes is said');
  const F = file(), col = column(F); seat(F, col, { Shop: true, Welds: '6 mm fillet both sides, 200 mm: seat to web (ASSUMED) -> c1' });
  const r = await read(F), D = draw(r), mark = D.M.asmMark.get(r.by('COL').id + '.s1.web'), fit = D.txt(`assembly:${mark}:fit`);
  ok(r.b.parts.find((q) => q.member === r.by('seat').id || q.id === r.by('seat').id).attachTo === r.by('COL').id + '.s1.web', '4: a plate the file says is shop welded ships with its column');
  ok(has(fit, /c1-9/), '4: with the mark the file has', fit);
  ok(has(fit, /^weld 6 both sides \(ASSUMED\)$/) && has(fit, /weld between web and flanges/), '4: the size at its plate; the weld the file leaves out is named', fit.filter((q) => /weld/i.test(q)));
}

// ---- 5. bolts and anchor rods ----
const BF = file();
{
  column(BF);
  BF.el('IFCCOLUMN', 'COL2', [BF.ext(BF.I(300, 150, 7, 11), [6000, 0, 0], [0, 0, 1], [0, 1, 0], 6000)]);
  for (const x of [0, 6000]) for (const dx of [-50, 50]) for (const y of [-45, 45]) bolt(BF, [x + dx, y, 40], [0, 0, -1], 24, 395, 'B' + (x ? 2 : 1), 'ANCHORBOLT', 'F1554');
  for (const y of [-40, 40]) bolt(BF, [-160, y, 2000], [1, 0, 0], 12, 35, 'CL1');
  const r = await read(BF), D = draw(r);
  ok(r.state.bolts.length === 10 && r.state.bolts.filter((q) => q.kind === 'ANCHORBOLT').length === 8, '5: ten bolts', r.state.bolts.length);
  const l = D.txt('bolts'), a = D.txt('anchor-rods');
  ok(has(l, /^Rod M24 x 395$/) && has(l, /^M12 x 35$/) && has(l, /4 in each of 2: B1, B2/) && has(l, /2 in each of 1: CL1/) && has(l, /^2 bolts and 8 anchor rods$/) && has(l, /^1 Hex nut \+ 2 Washer$/), '5: the bolt list', l);
  ok(has(a, /2 bases, 4 rods each/) && a.includes('100') && a.includes('90'), '5: one rod pattern, 100 x 90', a);
  ok(!draw(R).ids.some((q) => q === 'bolts' || q === 'anchor-rods'), '5: no bolts, no such sheets (negative control)');
  // ---- 6. save and open ----
  const S = r.state, again = new Model(); again.load(JSON.parse(JSON.stringify(S)));
  ok(JSON.stringify(again.state.bolts) === JSON.stringify(S.bolts) && JSON.stringify(again.state.members) === JSON.stringify(S.members), '6: saved and opened: the same');
}

// ---- 7. general notes, cold-formed sections, long position tables (review of 2026-12-26) ----
{
  const F = file(), col = column(F), Zs = (t) => [[t / 2, -100], [-64.1, -100], [-64.1, -80], [-64.1 + t, -80], [-64.1 + t, -100 + t], [-t / 2, -100 + t], [-t / 2, 100], [64.1, 100], [64.1, 80], [64.1 - t, 80], [64.1 - t, 100 - t], [t / 2, 100 - t]];
  for (let i = 0; i < 28; i++) {   // 28 plates on the web, 150 apart
    F.el('IFCPLATE', 'cleat', [F.ext(F.rect(100, 60 + i), [20, 2.5, 700 + 150 * i], [0, 1, 0], [0, 0, 1], 12)]); const p = F.last; weldTo(F, p, col);
    props(F, p, 'X_Weld', { Shop: true, Electrode: 'E70XX', Welds: '6 mm fillet both sides, 100 mm: cleat' + (i ? '' : ' (ASSUMED)') + ' -> c1' });
  }
  F.el('IFCMEMBER', 'girt', [F.ext(F.poly(Zs(1.8), 'Z 200x65x20x1.8'), [0, -250, 1980], [1, 0, 0], [0, 1, 0], 3000)]);
  // a lipped C, 200 x 65 x 20 x 2, web at x 3000, open to +x; a hole through its web
  F.el('IFCMEMBER', 'strut', [F.ext(F.poly([[0, -100], [65, -100], [65, -80], [63, -80], [63, -98], [2, -98], [2, 98], [63, 98], [63, 80], [65, 80], [65, 100], [0, 100]], 'C 200x65x20x2'), [3000, 0, 5000], [0, -1, 0], [1, 0, 0], 2000)]);
  hole(F, F.last, [2990, -500, 5000], 'x', 18, 30);
  for (const y of [-50, 50]) bolt(F, [-160, y, 2000], [1, 0, 0], 12, 35, 'CL1');
  const r = await read(F), D = draw(r), notes = D.txt('notes'), mark = (n) => D.M.asmMark.get(r.by(n).bu ? r.by(n).id + '.s1.web' : r.by(n).id);
  ok(has(notes, /^Electrode: E70XX/) && has(notes, /^1 pieces have a weld the file only ASSUMES/) && has(notes, /^dia 14$/) && has(notes, /^Weld between web and flanges/) && notes.includes('28'), '7: the notes say what the file says, and what it does not', notes);
  const kg = notes[notes.indexOf('ASTM A572 Gr.50') + 2], sum = r.b.parts.reduce((s, p) => s + (p.plateWeight ?? p.weight), 0);
  ok(near(Number(kg), sum, 1), '7: the steel adds up', [kg, sum]);
  ok(!draw(R).txt('notes').some((q) => /^Electrode: E/.test(q)), '7: no electrode in the file, none written (negative control)');
  const z = D.txt('assembly:' + mark('girt')), c = D.txt('assembly:' + mark('strut'));
  ok(z.includes('t = 1.8') && z.includes('65') && z.includes('20') && c.includes('t = 2') && c.includes('20'), '7: thickness, flange and lip on the section, not rounded', [z, c]);
  const { holeGeom } = await mod('drawings.js'), part = r.b.parts.find((p) => p.member === r.by('strut').id || p.id === r.by('strut').id);
  ok(part.holes.length === 1 && near(holeGeom(part, part.holes[0]).c[0], 3001, 0.6), '7: a lipped C has its hole on the web, not in the middle of the flange', part.holes.map((h) => holeGeom(part, h).c));
  const fit = D.set.sheets.find((q) => q.id === `assembly:${mark('COL')}:fit`).items.filter((q) => q.k === 'text'), yOf = (re) => fit.filter((q) => re.test(String(q.s))).map((q) => q.y ?? q.p?.[1] ?? q.at?.[1]);
  ok(yOf(/^Flange = the outer/)[0] > yOf(/^Order of assembly/)[0] && fit.filter((q) => /^PL 12x/.test(String(q.s))).length >= 28, '7: 28 rows end above the order of assembly', [yOf(/^Flange = the outer/), yOf(/^Order of assembly/)]);
}

console.log(`test-manafe3-ifc-fab: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
