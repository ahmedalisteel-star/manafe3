#!/usr/bin/env node
/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * test-manafe3-connparts.mjs — F2 batch 1 (user 2026-12-06 / 12-08): PEB › "Connection parts…" (app/manafe3/conn-parts.js)
 * on building1-sized: fixtures/manafe3/building1-sized-result.json (peb_building) and building1-sized-connections.json
 * (POST /peb/connections), both tied to today's engine by engine/tests/test_parts.py (test_connection_fixtures_match_the_engine).
 *
 * Expected values come from the ENGINE's part list (another implementation, Python) or by hand, never from this app code:
 *   base plate F2-BA: the engine's part centre (6000, 160, -6), 370 x 250 x 12 -> the app's upstream baseplate connection
 *     must put its plate there (plate top = the column start, z 0); 4 holes 39.7 at (6000 -+ 60, 160 -+ 50); 4 plate
 *     washers PL7.9 x 63.5 centred z 3.95, LOOSE with FIELD WELD (#3, user 2026-12-08) on the column's BOM row, the
 *     BOM notes, the assembly sheet notes and the NC header; no anchor rod (D6).
 *   column F2-CA (K1 (a)): the app's own weighing of the stepped top = the engine's kg new 301.51 (interior; old 299.08:
 *     both are the APP's plateWeights vs the engine's longhand difference +2.43); its inner face top 6 130 (6 049.5 + 80.5).
 *   rafter F2-RA (K2 (b)): the trimmed web start on the face x = 18.167 + 0.129304 v; the bottom flange keeps its line
 *     (by hand: the untrimmed line from (-49, -485) to (2 400, -310) at mid-thickness ... its slope 175 / 2 449).
 *   knee holes: 8 in the column's inner flange plate and 8 in the end plate; each pair on one bolt line (world points
 *     agree to 0.05 mm: an independent check of both hole conversions); 8 bolts M24 x 60.
 *   knee plates: attached to the column's piece (cap, stiffeners, diagonals) and the end plate to the rafter's.
 * NEGATIVE CONTROLS: a manual base plate (no m3conn) keeps the upstream / field fix 10 place (plate bottom at z 0) and its
 * rods; a member hole off the web stays a problem; removeConnectionParts leaves the model as before
 * (members, connections, bolts, bu); regenerating the building takes the bolts out.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = fs.existsSync(path.join(REPO, 'public_html')) ? path.join(REPO, 'public_html/assets/apps/detailcraft/dev') : path.join(REPO, '..', 'app');
const FIXD = fs.existsSync(path.join(REPO, 'fixtures')) ? path.join(REPO, 'fixtures/manafe3') : path.join(REPO, '..', 'fixtures/manafe3');
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const near = (a, b, tol = 1e-3) => Math.abs(a - b) <= tol;
const nearV = (a, b, tol = 1e-3) => a && b && a.every((v, i) => near(v, b[i], tol));

const Bld = await mod('manafe3/peb-building.js');
const CP = await mod('manafe3/conn-parts.js');
const { Model, emptyState } = await mod('model.js');
const { build } = await mod('build.js');
const { markParts, bomTables } = await mod('marks.js');
const F1O = await mod('manafe3/f1-outputs.js');
const NC = await mod('nc1.js');
const { drawingSet, M3_PREVIEW_STAMP } = await mod('drawings.js');
const { plateWeights } = await mod('manafe3/builtup.js');
const { holeGeom } = await mod('drawings.js');
const RES = JSON.parse(fs.readFileSync(path.join(FIXD, 'building1-sized-result.json'), 'utf8'));
const CON = JSON.parse(fs.readFileSync(path.join(FIXD, 'building1-sized-connections.json'), 'utf8'));
const enginePart = (id) => CON.parts.find((p) => p.id === id);

const model = new Model(emptyState('connparts'));
model.change('PEB building', (tx) => Bld.applyBuilding(tx, RES, { ...Bld.BUILDING_DEFAULTS, name: 'B1' }));
const before = JSON.stringify({ m: model.state.members, c: model.state.connections, b: model.state.bolts || [] });
// F2 #16 (user 2026-12-08): Design's key and request taken before Connection parts (the result: a fixed check run on two members)
const D = await mod('manafe3/design.js');
model.change('loads', (tx) => { tx.s.m3loads = { V: 45, exposure: 'C' }; });
const dKey0 = D.buildingKey(model.state, 'B1'), dReq0 = JSON.stringify(D.designRequest(model.state, { building: 'B1' }));
const dRes = { settings: { governing: 'AISC', code_basis: 'AISC' }, summary: {}, calc: {}, rows: [{ id: 'F2-RA', kind: 'rafter', code: 'AISC', ratio: 0.95 }, { id: 'F2-CA', kind: 'column', code: 'AISC', ratio: 0.4 }] };
const dRun = [{ result: dRes, buildingId: 'B1', key: dKey0, names: D.namesOf(model.state, 'B1') }];
const dCol0 = (() => { const lm = D.liveColorMap(model.state, dRun, () => model); return [lm.get(byNameEarly('F2-RA').id), lm.get(byNameEarly('F2-CA').id)]; })();
function byNameEarly(n) { return model.state.members.find((m) => m.name === n); }
const byName = (s, n) => s.members.find((m) => m.name === n);
let sum;
model.change('Connection parts', (tx) => { sum = CP.applyConnections(tx, CON, 'B1'); });
const st = model.state, built = build(st);
const col = byName(st, 'F2-CA'), raf = byName(st, 'F2-RA');

// ---- #16: Connection parts marks no Design out of date and changes no Design input ------------------------------------------
{
  const lm = D.liveColorMap(st, dRun, () => model);
  ok(D.buildingKey(st, 'B1') === dKey0 && !lm.stale().length, '#16 Design still current after Connection parts', lm.stale());
  // item 32 (2026-12-24), old -> new: the same request -> the same but for the 10 PL10 cleats, which Design's cleat rows need
  const rq = D.designRequest(st, { building: 'B1' }), cs = rq.building.cleat_sizes;
  delete rq.building.cleat_sizes;
  ok(JSON.stringify(rq) === dReq0 && Object.keys(cs || {}).length === 10 && cs['RA1@3'] === 'PL10x100', '#16 the same Design request, plus the 10 cleat sizes', cs);
  ok(lm.get(col.id) === dCol0[1] && lm.get(raf.id) === dCol0[0] && dCol0[0] !== D.NOT_EVALUATED_COLOR, '#16 the same colours', [dCol0, lm.get(col.id)]);
  // negative control: a real design edit (a rafter end moved 10 mm) still marks it out of date
  const m2 = new Model(JSON.parse(JSON.stringify(st)));
  m2.change('move', (tx) => tx.updateMember(raf.id, { end: [raf.end[0], raf.end[1], raf.end[2] + 10] }));
  ok(D.buildingKey(m2.state, 'B1') !== dKey0, '#16 negative control: a moved rafter is still out of date');
}

// ---- item 32: the 10 cleats whose 6 mm weld fails on PL8 ---------------------------------------------------------------------
{
  const cl = (s) => s.members.filter((m) => m.m3role === 'cleat'), old = JSON.parse(before).m.filter((m) => m.m3role === 'cleat'), now = cl(st);
  const ch = now.map((m, i) => [old[i], m]).filter(([a, b]) => JSON.stringify(a) !== JSON.stringify(b));
  ok(sum.cleats === 10 && ch.length === 10 && ch.every(([a, b]) => a.profile === 'PL8x100' && b.profile === 'PL10x100' && near(Math.hypot(...a.start.map((v, i) => v - b.start[i])), 1, 2e-3)
    && JSON.stringify(a.holes) === JSON.stringify(b.holes)), '10 cleats PL8 -> PL10, moved 1 mm off the web, the holes as they were', ch.length);
  const parts = ch.map(([, b]) => built.parts.find((p) => p.member === b.id));
  ok(parts.every((p) => p && p.attachTo && /^PL10x100/.test(p.profileName) && !p.m3na), 'each still stands on its rafter or column', parts.map((p) => p?.profileName));
  // regenerated with the building's stored sizes; Remove puts the PL8 plates back
  ok(Bld.buildingRequest(st.m3buildings[0].spec, st).cleat_sizes?.['GB4@4'] === 'PL10x100', 'Building... sends the sizes again');
  ok(Bld.keptCleatSizes(st.m3buildings[0].spec, { ...st.m3buildings[0].spec, cleat_sizes: undefined })?.['RA1@3'] === 'PL10x100'
    && Bld.keptCleatSizes(st.m3buildings[0].spec, { ...st.m3buildings[0].spec, roof_spacing_a: '1234' }) === null, 'kept with the same lines, cleared with other purlin spacing');
  const m3 = new Model(JSON.parse(JSON.stringify(st)));
  m3.change('remove', (tx) => CP.removeConnectionParts(tx, 'B1'));
  ok(JSON.stringify(cl(m3.state).map((m) => [m.profile, m.start, m.end])) === JSON.stringify(old.map((m) => [m.profile, m.start, m.end])) && !m3.state.m3buildings[0].spec.cleat_sizes, 'Remove: every cleat as before');
  const m4 = new Model(JSON.parse(JSON.stringify(st)));
  m4.change('again', (tx) => CP.applyConnections(tx, CON, 'B1'));
  ok(JSON.stringify(cl(m4.state)) === JSON.stringify(now), 'run twice: the same cleats');
}

// ---- 0. what was added ------------------------------------------------------------------------------------------------------
ok(sum.bases === 16 && !sum.basesSkipped.length && sum.columns === 10 && sum.rafters === 10 && !sum.missing.length, '16 base plates, 10 column tops, 10 rafter trims', sum);
// F2 batch 2 (2), option (a) (2026-12-16), old -> new: plates 82 -> 112 (+30 ridge / splice end plates: 5 frames x (2 splices x 2 + 2
// ridge)), bolts 80 -> 200 (+120 = 15 joints x 8), holes 160 -> 400 (+240 = 30 plates x 8)
// D7 (2026-12-23), old -> new: + 20 plates (6 clips, 6 slot washers, 4 x 2 rafter stiffeners), + 12 bolts, + 24 holes (12 column webs, 12 washers)
ok(sum.plates === 20 + 40 + 12 + 10 + 30 + 20 && sum.bolts === 80 + 120 + 12 && sum.holes === 160 + 240 + 24 && sum.tops === 6, 'plates 132, 212 bolts, 424 holes, 6 wind-column tops', sum);
ok(st.m3conn?.B1?.preview === col.id && sum.preview === 'F2-CA', 'the preview column is F2-CA', st.m3conn?.B1?.preview);
ok(!built.problems.some((p) => p.hard), 'no hard build problem', built.problems.filter((p) => p.hard).slice(0, 3));

// ---- 1. base plate F2-BA against the engine's part ----------------------------------------------------------------------------
{
  const conn = st.connections.find((c) => c.type === 'baseplate' && c.column === col.id);
  const plate = built.parts.find((p) => p.conn === conn.id && /^PL12x250/.test(p.profileName));
  const e = enginePart('F2-BA-BP');
  const mid = plate && plate.start.map((s, i) => (s + plate.end[i]) / 2);
  ok(plate && nearV(mid, e.centre, 1e-6) && near(plate.length, 370), 'F2-BA plate centre = the engine part centre (6000, 160, -6), 370 long', [mid, plate?.length]);
  const hs = plate ? plate.holes.map((h) => holeGeom(plate, h).c) : [];
  const want = e.holes.map((h) => h.at);
  ok(hs.length === 4 && want.every((w) => hs.some((h) => near(h[0], w[0], 1e-6) && near(h[1], w[1], 1e-6))) && plate.holes.every((h) => h.d === 39.7), 'four holes 39.7 at the engine rods (6000 -+ 60, 160 -+ 50)', hs);
  const ws = built.parts.filter((p) => p.conn === conn.id && /^PL7\.9x63\.5/.test(p.profileName));
  ok(ws.length === 4 && ws.every((w) => near((w.start[2] + w.end[2]) / 2, 3.95, 1e-6) && w.loose && w.m3fw && w.attachTo === col.id + '.s1.web'), 'four plate washers PL7.9x63.5 at z 3.95, LOOSE, field weld, on the column assembly', ws.map((w) => [w.start[2], w.loose, w.attachTo]));
  // #3: shown on the column's BOM as loose with FIELD WELD
  const mk = markParts(built), wm = mk.partMark.get(ws[0].id), row = mk.parts.find((r) => r.mark === wm);
  const asm = mk.assemblies.find((a) => a.ids.includes(col.id + '.s1.web'));
  const bt = bomTables(mk, built.bolts);
  ok(row?.fw && bt.parts.some((r) => r[0] === wm && /LOOSE, FIELD WELD/.test(r[1])) && bt.notes.some((r) => r[0] === wm && /FIELD WELD/.test(r[1])), '#3 the washer row and note read LOOSE, FIELD WELD', [wm, row]);
  ok(asm && asm.members.includes(wm), '#3 the washers are on the column assembly', asm?.members);
  ok(F1O.f1AsmNotes(ws, mk.partMark).some((l) => l.startsWith(wm + ':') && /FIELD WELD/.test(l)), '#3 the assembly sheet note');
  ok(/FIELD WELD/.test(NC.writeNc1(ws[0], { mark: wm, order: 'x', grade: 'S355', count: 1 })), '#3 the NC header');
  // negative control: the column's own (shop) parts are not flagged
  ok(!mk.parts.some((r) => r.fw && r.type !== 'plate'), '#3 negative control: no shop part reads FIELD WELD');
  ok(!built.bolts.some((b) => b.conn === conn.id), 'no anchor rods (D6, NOT MODELLED)');
  ok(built.problems.some((p) => p.ref === conn.id && /Anchor rods NOT MODELLED/.test(p.text)), 'the rods are said NOT MODELLED');
}
// NEGATIVE CONTROL: a base plate the user adds by hand (not in m3conn) keeps the upstream / field fix 10 place and its rods
{
  const m2 = new Model(emptyState('manual'));
  m2.change('b', (tx) => Bld.applyBuilding(tx, RES, { ...Bld.BUILDING_DEFAULTS, name: 'B1' }));
  const c2 = byName(m2.state, 'F2-CA');
  m2.change('bp', (tx) => tx.addConnection({ type: 'baseplate', column: c2.id, params: { ...CON.base_connections.find((r) => r.host_id === 'F2-CA').params } }));
  const b2 = build(m2.state), j = m2.state.connections.find((c) => c.type === 'baseplate').id;
  const pl = b2.parts.find((p) => p.conn === j && /^PL12x250/.test(p.profileName));
  ok(pl && near(pl.start[2], 6, 1e-6) && b2.bolts.filter((b) => b.conn === j && b.kind === 'ANCHORBOLT').length === 4, 'NEGATIVE CONTROL: a manual base plate stays as upstream (centre z +6, 4 rods)', [pl?.start, b2.bolts.filter((b) => b.conn === j).length]);
}

// ---- 1b. one mark for the 40 plate washers (F2 batch 2 RESUME bug "washer marks p2/p3", 2026-12-16) -----------------------------
// By hand: building1-sized has 10 frame bases x 4 washers = 40 identical loose PL7.9x63.5 (one centred hole), so ONE part mark.
// Before the fix one washer per CA base (5) came out 63.499999999999986 long (float noise in the upstream base plate's frame)
// and r(63.4999…, 1) = 63 vs r(63.5, 1) = 64 split them p2 35 / p3 5.
{
  const ws = built.parts.filter((p) => /^PL7\.9x63\.5/.test(p.profileName)), mk = markParts(built);
  const marks = new Set(ws.map((w) => mk.partMark.get(w.id)));
  ok(ws.length === 40 && marks.size === 1, 'the 40 plate washers share one part mark', [ws.length, [...marks]]);
  ok(ws.some((w) => w.length !== 63.5), 'the float noise is still there (so the test means something)', ws.map((w) => w.length).filter((l) => l !== 63.5).slice(0, 2));
  // NEGATIVE CONTROL: the old rounding (no snap) splits exactly these lengths
  const oldR = (v, tol) => Math.round(v / tol) * tol;
  ok(new Set(ws.map((w) => oldR(w.length, 1))).size === 2, 'negative control: the old rounding gives two lengths (two marks)', [...new Set(ws.map((w) => oldR(w.length, 1)))]);
}

// ---- 2. column F2-CA: the stepped top (K1 (a)) ----------------------------------------------------------------------------------
{
  const top = CON.column_tops.find((x) => x.host_id === 'F2-CA');
  const F = Math.hypot(...col.end.map((v, i) => v - col.start[i]));   // the column line (z 0 -> 6 000 at the outer face)
  const kg0 = plateWeights({ ...col.bu, top: undefined }, F).reduce((s, x) => s + x.total, 0);
  const kg1 = plateWeights(col.bu, F).reduce((s, x) => s + x.total, 0);
  ok(near(kg0, top.kg[0], 0.01) && near(kg1, top.kg[1], 0.01), 'F2-CA weight old -> new = the engine (299.08 -> 301.51)', [kg0, kg1, top.kg]);
  const web = built.byId.get(col.id + '.s1.web');
  // by hand (x up the column from its start, v from the outer face; end face x = 6 000 - 0.1 v): the web's inner corner on
  // x = 6 000 + 80.5 - 0.1 v at the inner flange's inner face v = -487.336 -> 6 129.234; the step at v = -100: 6 090.5 and
  // 6 000 - 15.075 + 10 = 5 994.925; the outer corner at v = -10: 5 985.925. The column's inner face (v -497.34) top 6 130.
  const o = web.profile.outline, want = [[6129.234, -487.336], [6090.5, -100], [5994.925, -100], [5985.925, -10]];
  ok(o.length === 6 && web.start[2] === 0 && want.every((w, i) => near(o[i + 1][0], w[0], 0.002) && near(o[i + 1][1], w[1], 0.002)), 'the web has the step: corners by hand', o);
  const fi = built.byId.get(col.id + '.s1.bot');
  ok(near(fi.end[2], 6080.5 + 0.1 * 492.336, 0.01), 'the inner flange mid-line ends on 6 080.5 - 0.1 v at v = -492.336 (6 129.73): its outer face reaches 6 130', fi.end);
  const ff = built.byId.get(col.id + '.s1.top');
  // by hand: its mid-line (v = -5) ends on x = 6 000 - drop + (-0.1)(-5) = 6 000 - 15.075 + 0.5 = 5 985.425
  ok(near(ff.end[2], 6000 - top.outer_drop + 0.5, 0.01), 'the outer flange stops under the outer cap (5 985.43)', [ff.end, top.outer_drop]);
}
// ---- 3. rafter F2-RA: cut back to the end plate (K2 (b)) ----------------------------------------------------------------------
{
  const r = CON.rafter_details.find((x) => x.host_id === 'F2-RA');
  const web = built.byId.get(raf.id + '.s1.web');
  const o = web.profile.outline, xa = web.start;   // outline x is from the web part's start (its smallest x)
  const F = (await mod('geom.js')).frame(raf.start, raf.end, raf.rotation);
  const xOf = (q) => (q[0] + ((xa[0] - F.o[0]) * F.x[0] + (xa[1] - F.o[1]) * F.x[1] + (xa[2] - F.o[2]) * F.x[2]));
  const startPts = [o[0], o[o.length - 1]];
  ok(startPts.every((q) => near(xOf(q), r.trim_start.a + r.trim_start.k * q[1], 1e-3)), 'the rafter web starts on the face x = 18.167 + 0.129304 v', startPts.map((q) => [xOf(q), q[1]]));
  const bot = built.byId.get(raf.id + '.s1.bot');
  const slope = (bot.end[2] - bot.start[2]) / Math.hypot(bot.end[0] - bot.start[0], bot.end[1] - bot.start[1]);
  const ang = Math.atan(slope) * 180 / Math.PI;
  ok(near(ang, 5.7106 + Math.atan(175 / 2449) * 180 / Math.PI, 1e-3), 'the bottom flange keeps its drawn line (5.7106 + atan(175 / 2 449) = 9.798 deg vs the roof... by hand)', ang);
  ok(near(Math.atan2(enginePart('F2-KA-STB1').length_dir[2], enginePart('F2-KA-STB1').length_dir[1]) * 180 / Math.PI, ang, 0.1), 'the engine bottom stiffener lies in line with the drawn bottom flange (9.798 deg)', enginePart('F2-KA-STB1').angle_deg);
}
// ---- 4. knee holes and bolts ------------------------------------------------------------------------------------------------------
{
  const fl = built.byId.get(col.id + '.s1.bot');
  const ep = built.parts.find((p) => p.member === byName(st, 'F2-KA-EP').id);
  const fh = fl.holes.map((h) => holeGeom(fl, h)), eh = ep.holes.map((h) => holeGeom(ep, h));
  ok(fh.length === 8 && eh.length === 8 && fl.holes.every((h) => h.d === 27), '8 holes 27 in the inner flange, 8 in the end plate', [fh.length, eh.length]);
  const line = (g) => ({ c: g.c, a: g.axis });
  const onLine = (p, l) => { const d = p.c.map((v, i) => v - l.c[i]), k = d[0] * l.a[0] + d[1] * l.a[1] + d[2] * l.a[2]; return Math.hypot(...d.map((v, i) => v - k * l.a[i])); };
  const worst = Math.max(...fh.map((g) => Math.min(...eh.map((e) => onLine(line(e), line(g))))));
  ok(worst < 0.05, 'each flange hole lines up with an end plate hole (< 0.05 mm)', worst);
  const want = CON.holes.filter((h) => h.joint === 'F2-KA').map((h) => h.at);
  const w2 = Math.max(...want.map((w) => Math.min(...fh.map((g) => onLine({ c: w }, line(g))))));
  ok(w2 < 0.05, 'and with the engine hole points', w2);
  const bs = (st.bolts || []).filter((b) => st.m3conn.B1.bolts.includes(b.id));
  const knee = bs.filter((b) => b.length === 60), rj = bs.filter((b) => b.length === 70);
  ok(knee.length === 80 && rj.length === 120 && bs.length === 212 && bs.filter((b) => b.d === 16 && b.length === 50).length === 12 && [...knee, ...rj].every((b) => b.d === 24 && b.kind === 'BOLT'), '80 knee bolts M24 x 60 and 120 ridge / splice bolts M24 x 70 (N10: grip 2 x 18)', [knee.length, rj.length, bs.length]);
  // #9 (user 2026-12-08): the knee bolts are in the building's field bolt list (the BOM's fasteners table, the report's list)
  const bt = bomTables(markParts(built), built.bolts).bolts, row = bt.find((r) => r[1] === '24' && r[2] === '60');
  ok(row && row[3] === '8.8' && row[4] === '80', '#9 the BOM fasteners: M24 x 60 8.8, 80', row);
  ok(built.bolts.filter((b) => b.loose && b.d === 24 && b.length === 60).length === 80, '#9 all 80 in the built bolts (report, IFC, KISS)');
  // negative control: the fasteners table without the model's loose bolts has no M24 x 60
  ok(!bomTables(markParts(built), built.bolts.filter((b) => !b.loose)).bolts.some((r) => r[1] === '24' && r[2] === '60'), '#9 negative control: none without them');
}
// ---- 5. knee plates attached ---------------------------------------------------------------------------------------------------
{
  const asm = (id) => { let p = built.byId.get(id), g = 0; while (p?.attachTo && g++ < 10) p = built.byId.get(p.attachTo); return p?.id; };
  const knee = st.members.filter((m) => m.gen === 'peb:B1' && /^F2-KA-/.test(m.name) && m.m3role !== 'end_plate');
  ok(knee.length === 2 + 4 + 2 && knee.every((m) => asm(m.id) === col.id + '.s1.web'), 'F2-KA caps, stiffeners, diagonals: in the column piece', knee.map((m) => [m.name, asm(m.id), built.byId.get(m.id)?.weldProblem]));
  const ep = byName(st, 'F2-KA-EP');
  ok(asm(ep.id) === raf.id + '.s1.web', 'the end plate: in the rafter piece', [asm(ep.id), built.byId.get(ep.id)?.weldProblem]);
  ok(built.byId.get(byName(st, 'F2-KA-CAPI').id).m3nd && !built.byId.get(byName(st, 'F2-KA-STT1').id).m3nd, 'caps NOT DESIGNED, stiffeners not flagged');
}
// ---- 5b. #6 (user 2026-12-08): 20 mm clips cut, the ends shaped onto the faces they meet (gaps closed to 1 mm or less) ---------
{
  const SP = await mod('manafe3/shaped-plate.js');
  const { toWorld, toLocal } = await mod('geom.js');
  const knee = st.members.filter((m) => m.gen === 'peb:B1' && /^F2-KA-(STT|STB|DG)/.test(m.name)).map((m) => built.byId.get(m.id));
  ok(knee.length === 6 && knee.every((p) => p.profile.kind === 'SPL' && p.profile.bevel), '#6 the 6 F2-KA stiffeners and diagonals are shaped plates', knee.map((p) => p?.profile.kind));
  // the clips: by hand, a 20 x 20 corner (one edge of length 20 sqrt 2 at 45 deg) at each clipped end, on the web side
  const clipEdges = (p) => { const o = p.profile.outline; let n = 0; for (let i = 0; i < o.length; i++) { const a = o[i], b = o[(i + 1) % o.length]; if (near(Math.abs(b[0] - a[0]), 20, 1e-3) && near(Math.abs(b[1] - a[1]), 20, 1e-3)) n++; } return n; };
  ok(knee.every((p) => clipEdges(p) === (/STT/.test(p.name) ? 1 : 2)), '#6 clips: 1 on each top stiffener (its flange end), 2 on each bottom stiffener and diagonal', knee.map((p) => [p.name, clipEdges(p)]));
  // the web side: a clip's corner lies within 1 mm of the column web face (|u| = tw / 2 in the web's frame)
  const web = built.byId.get(col.id + '.s1.web');
  const clipOnWeb = knee.every((p) => { const o = p.profile.outline, i = o.findIndex((q, k) => !p.profile.bevel[k]); const w = toWorld(p.frame, o[i][0], 0, o[i][1] - p.voff, p.voff); return Math.abs(Math.abs(toLocal(web.frame, w, web.voff).u) - web.profile.t / 2) < 1; });
  ok(clipOnWeb, '#6 the clips are on the web side');
  // the shaped ends: every end corner (both faces and mid-thickness) ON a face of the steel it meets: the column flanges,
  // the outer cap, the bottom stiffener (independent: the app's own column / cap / stiffener solids, not the engine)
  const others = [...built.parts.filter((q) => q.member === col.id && /\.(top|bot)$/.test(q.id)), built.byId.get(byName(st, 'F2-KA-CAPO').id), ...knee.filter((q) => /STB/.test(q.name))];
  const faceDist = (P, q) => {   // signed distance from P to q's box surface (negative = inside), null when P is not near q
    const L = toLocal(q.frame, P, q.voff), spl = q.profile.kind === 'SPL';
    const e = [Math.abs(L.x - q.length / 2) - q.length / 2, Math.abs(L.u) - (spl ? q.profile.t : q.profile.width) / 2, Math.abs(L.v) - (spl ? q.profile.depth : q.profile.depth) / 2];
    if (Math.max(...e) > 1) return null;
    const out = Math.hypot(...e.map((x) => Math.max(x, 0)));
    return out > 0 ? out : Math.max(...e);
  };
  let worst = 0, inside = 0, lost = [];
  for (const p of knee) {
    const h = p.profile.t / 2;
    p.profile.outline.forEach((q, i) => {
      if (!p.profile.bevel[i]) return;
      for (const u of [-h, 0, h]) {
        const P = toWorld(p.frame, SP.bevelX(p.profile, i, u), u, q[1] - p.voff, p.voff);
        const ds = others.filter((o) => o !== p).map((o) => faceDist(P, o)).filter((d) => d !== null);
        if (!ds.length) { lost.push([p.name, i, u]); continue; }
        const d = ds.reduce((a, b) => (Math.abs(a) < Math.abs(b) ? a : b));
        worst = Math.max(worst, Math.abs(d)); if (d < -0.2) inside++;
      }
    });
  }
  ok(!lost.length && worst <= 0.2 && !inside, '#6 every shaped end corner on the face it meets (<= 0.2 mm: the parts are kept to 0.001 mm; was up to 11.08 square)', { worst, inside, lost: lost.slice(0, 4) });
  // NEGATIVE CONTROL: the same check on the batch-1 square ends (no bevel) finds the old gaps (bottom 2.59 / 3.04, diagonal 11.08 / 10.45)
  let sq = 0;
  for (const p of knee) {
    const flat = { ...p, profile: { ...p.profile, bevel: p.profile.bevel.map((s) => (s ? [0, 0] : null)) } }, h = p.profile.t / 2;
    p.profile.outline.forEach((q, i) => { if (!p.profile.bevel[i]) return; for (const u of [-h, h]) { const P = toWorld(p.frame, SP.bevelX(flat.profile, i, u), u, q[1] - p.voff, p.voff); const ds = others.filter((o) => o !== p).map((o) => faceDist(P, o)).filter((d) => d !== null); if (ds.length) sq = Math.max(sq, Math.min(...ds.map(Math.abs))); } });
  }
  ok(sq > 4, '#6 negative control: square ends leave a gap > 4 mm somewhere', sq);
  // weight: the shaped plate weighs its mean face area x t (by hand for STB1: the outline at mid-thickness less two clips)
  const stb = knee.find((p) => p.name === 'F2-KA-STB1'), eng = enginePart('F2-KA-STB1');
  const byHand = (eng.length * eng.width - 2 * 200) * eng.t * 7850e-9;   // the bevel is +-, so the mean = the mid-plane area
  ok(near(stb.weight, byHand, 0.01), '#6 STB1 weight = (L x b - 2 clips) x t x 7850 by hand', [stb.weight, byHand]);
}
// ---- 6. the built-up sheets (F3, 2026-12-23: all 20, item 32: frame 3's columns are their own mark (19 before 2026-12-24); was the preview of F2-CA alone; test-manafe3-f3-sheets.mjs reads them) ---------------------------------------------------------------------------------------------------------
{
  const marks = markParts(built);
  const set = drawingSet(st, built, marks, { date: '2026-12-08' });
  const pv = set.sheets.filter((s) => / - PREVIEW, NOT FOR ISSUE$/.test(s.title));
  ok(pv.length === 20 && pv.every((s) => s.kind === 'assembly' && s.items.some((it) => it.k === 'text' && it.s === M3_PREVIEW_STAMP)), '20 built-up assembly sheets, each stamped NOT FOR ISSUE', set.sheets.map((s) => s.title).slice(-3));
  ok(set.builtUpLeftOut.length === 0, 'no built-up assembly left out');
}
const f2ca = (set, marks) => set.sheets.find((s) => s.id === 'assembly:' + marks.asmMark.get(marks.asmOf.get(col.id + '.s1.web')));   // F2-CA's sheet
// 0.16 merge (2026-12-23): the paint column and the notes block, read off the sheet the user gets (the title block with the job's fields)
{
  const { paintArea } = await mod('report.js');
  (await mod('i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });   // the words as printed: note lengths and one note per hole size
  const marks = markParts(built);
  const pv = f2ca(drawingSet(st, built, marks, { date: '2026-12-08', m3: {} }), marks);
  const texts = pv.items.filter((it) => it.k === 'text');
  ok(!texts.some((it) => /NaN|undefined/.test(it.s)), 'no NaN on the preview sheet (the paint column of a built-up web)', texts.filter((it) => /NaN|undefined/.test(it.s)).map((it) => it.s));
  ok(built.parts.every((q) => Number.isFinite(paintArea(q)) && paintArea(q) > 0), 'every part has a paint surface');
  // by hand, from the part's weight (not from its outline): a face = kg / (7850 t); the edges = 2 lengths + 2 depths within 1 %
  const web = built.parts.find((q) => q.profile.kind === 'SPL' && q.member === col.id), t = web.profile.t / 1000;
  const xs = web.profile.outline.map((q) => q[0]), face = web.weight / (7850 * t), edge = 2 * (Math.max(...xs) - Math.min(...xs)) / 1000 * t;
  ok(paintArea(web) > 2 * face + edge && paintArea(web) < 2 * face + edge * 1.35, 'the web: two faces from its weight, and its edges', [paintArea(web), face, edge]);
  // the notes over the title block (top at 69 with the job fields): this column has 7 notes and fits either way, so eleven extra
  // hole sizes on one of its plates make a long list, like the 14 of the app's default building (UI smoke 2026-12-23: 5 ran into it)
  const lines = (sh) => sh.items.filter((it) => it.k === 'text' && it.h === 2.1 && it.x > 120);
  const low = (sh) => lines(sh).filter((it) => it.x > sh.w - 170 && it.y > 10 && it.y < 69);
  const drilled = built.parts.find((q) => q.attachTo && q.member !== col.id && q.holes?.length && marks.partMark.get(q.id) && texts.some((it) => new RegExp('\\b' + marks.partMark.get(q.id) + '\\b').test(it.s) && it.h === 2.1));
  const same = built.parts.filter((q) => q.holes?.length && marks.partMark.get(q.id) === marks.partMark.get(drilled.id)), keep = same.map((q) => q.holes);   // every instance: the sheet draws the mark's first
  for (const q of same) q.holes = [...q.holes, ...Array.from({ length: 11 }, (_, k) => ({ ...q.holes[0], d: 30.5 + k }))];
  const long = f2ca(drawingSet(st, built, marks, { date: '2026-12-08', m3: {} }), marks);
  same.forEach((q, i) => { q.holes = keep[i]; });
  ok(lines(long).length >= 14 && low(pv).length === 0 && low(long).length === 0, 'the notes stay above the title block, 7 or 18 of them', [lines(pv).length, lines(long).length, low(long).map((it) => [it.s, it.y]).slice(0, 4)]);
}
// ---- 6b. F2 batch 2 (2), option (a) (user 2026-12-16): ridge and splice end plates ----------------------------------------------
// By hand (building1-sized rafter BU 300-475x6 200x10, slope 1:10, splice at 2 400 along the member line, end plates PL18x250):
//   splice: plate = 320 + 76 = 396 -> 400; the lower segment's steel stops 18 before the splice and the upper one starts 18
//   after it (gap 36); ridge: plumb, the rafter end moved back 18 / cos(5.711 deg) = 18.09 along the member; plate 400.
//   Weight 400 x 250 x 18 x 7.85e-6 = 14.13 kg. The two plates of a joint have their 8 holes on the same 8 bolt lines (an
//   independent check of both hole conversions), and each plate's back face lies on the rafter steel it is welded to.
{
  const { clashCheck } = await mod('clash.js');
  const { holeGeom: hg } = await mod('drawings.js');
  const { frame } = await mod('geom.js');
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const eps = st.members.filter((m) => m.m3role === 'end_plate' && /-(S[AB]1-EP[12]|R-EP-)/.test(m.name));
  ok(eps.length === 30 && eps.every((m) => m.profile === 'PL18x250' && m.m3weldTo), '30 ridge / splice end plates PL18x250, welded to their rafter', eps.length);
  const partOf = (name) => built.parts.find((p) => p.member === byName(st, name)?.id);
  const ep1 = partOf('F2-SA1-EP1'), ep2 = partOf('F2-SA1-EP2'), er = partOf('F2-R-EP-F2-RA'), eb = partOf('F2-R-EP-F2-RB');
  ok([ep1, ep2, er, eb].every((p) => p && near(p.length, 400, 0.01)), 'plates 400 long (option (a); the app stores ends to 0.001)', [ep1, ep2, er, eb].map((p) => p?.length));
  ok(near(ep1.weight, 400 * 250 * 18 * 7.85e-6, 0.01), 'weight 14.13 kg', ep1.weight);
  // the two plates' holes on the same bolt lines
  const pts = (p) => p.holes.map((h) => hg(p, h).c);
  const pair = (a, b) => Math.max(...pts(a).map((q) => Math.min(...pts(b).map((r) => Math.hypot(q[0] - r[0], q[1] - r[1], q[2] - r[2]) - 18 /* the other plate's mid-plane */))));
  ok(ep1.holes.length === 8 && ep2.holes.length === 8 && Math.abs(pair(ep1, ep2)) < 0.05, 'splice: 8 + 8 holes, pairwise on one bolt line (18 apart, the plate thickness)', pair(ep1, ep2));
  ok(er.holes.length === 8 && eb.holes.length === 8 && Math.abs(pair(er, eb)) < 0.05, 'ridge: 8 + 8 holes, pairwise on one bolt line', pair(er, eb));
  // the rafter's room: the drawn segments stop 18 short of the splice on each side
  const R = byName(st, 'F2-RA'), F = frame(R.start, R.end, R.rotation);
  const xOf = (w) => dot(sub(w, R.start), F.x);
  const w1 = built.parts.find((p) => p.id === R.id + '.s1.web'), w2 = built.parts.find((p) => p.id === R.id + '.s2.web');
  const x1max = Math.max(...w1.profile.outline.map((q) => q[0])) + xOf(w1.start), x2min = xOf(w2.start);
  ok(near(x1max, 2400 - 18, 1e-3) && near(x2min, 2400 + 18, 1e-3), 'splice room: web s1 ends at 2 382, s2 starts at 2 418 (gap 36)', [x1max, x2min]);
  // the plates' faces (along the member, from the app's own plate solids) against the steel's ends: touching, no overlap
  const span = (p) => { const c = dot(sub(p.start.map((v, i) => (v + p.end[i]) / 2), R.start), F.x), h = 9 * Math.abs(dot(p.frame.v, F.x)) + 9 * Math.abs(dot(p.frame.u, F.x)) * 0; return [c - 9, c + 9]; };
  const [a1, b1] = span(ep1), [a2, b2] = span(ep2);
  ok(near(b1, a2, 0.01) && near(a1, x1max, 0.01) && near(b2, x2min, 0.01), 'splice: EP1 2 382 - 2 400 on the end of s1, EP2 2 400 - 2 418 on the start of s2 (touching, no overlap, no gap)', [a1, b1, a2, b2]);
  // NEGATIVE CONTROL: the same rafter without the room (no gaps / trimEnd): s1 runs to 2 400 and overlaps EP1 by 18
  const st2 = JSON.parse(JSON.stringify(st)), R2 = st2.members.find((m) => m.id === R.id);
  delete R2.bu.gaps; delete R2.bu.trimEnd;
  const b2p = build(st2).parts.find((p) => p.id === R.id + '.s1.web');
  const x1old = Math.max(...b2p.profile.outline.map((q) => q[0])) + xOf(b2p.start);
  ok(near(x1old - a1, 18, 0.01), 'negative control: without the room web s1 reaches 2 400, 18 into EP1', x1old - a1);
  // ridge: the RA plate's inner face on the rafter's trimmed end (plumb): its mid-plane 9 + 0 from the end along the plan
  const rEnd = built.parts.find((p) => p.id === R.id + '.s2.web'), xEnd = Math.max(...rEnd.profile.outline.map((q) => q[0])) + xOf(rEnd.start);
  // the web's farthest corner is its top one (v = -10 under the 10 mm top flange) on the plumb face x = L - by + 0.1 v
  ok(near(xEnd, F.len - 18.09 - 1.0, 0.02), 'ridge room: the rafter end moved back 18.09 along the member (18 / cos; web top corner at L - 18.09 - 1.0)', [F.len, xEnd]);
  // each plate welded into the assembly of the segment it touches
  const mk = markParts(built), asmOf = (p) => mk.asmOf.get(p.id) || p.id;
  ok(asmOf(ep1) === asmOf(w1) && asmOf(ep2) === asmOf(w2) && asmOf(ep1) !== asmOf(ep2) && asmOf(er) === asmOf(w2), 'EP1 ships with segment 1, EP2 and the ridge plate with segment 2', [asmOf(ep1), asmOf(ep2), asmOf(er)]);
}
// ---- 7. NEGATIVE CONTROLS: web holes; remove; regenerate ---------------------------------------------------------------------
{
  const m3 = new Model(emptyState('web hole'));
  m3.change('b', (tx) => Bld.applyBuilding(tx, RES, { ...Bld.BUILDING_DEFAULTS, name: 'B1' }));
  const c3 = byName(m3.state, 'F2-CA');
  m3.change('h', (tx) => tx.addHole(c3.id, { face: 'web', x: 100, y: 0, d: 22 }));
  ok(build(m3.state).problems.some((p) => p.ref === c3.id && /Holes off the web of a built-up member: 1 left out/.test(p.text)), 'NEGATIVE CONTROL: a hole off the web (y 0 = the outer flange face) is reported, not built');
  model.change('remove', (tx) => CP.removeConnectionParts(tx, 'B1'));
  const after = JSON.stringify({ m: model.state.members, c: model.state.connections, b: model.state.bolts || [] });
  ok(after === before && !model.state.m3conn, 'removeConnectionParts leaves the model as it was (members, connections, bolts, bu)', [after.length, before.length]);
  model.undo();
  // item 14 (2026-12-23): + 8, the second purlin bolt at the wind columns (272 -> 280; 36 x 25 -> 44 x 25)
  // 2026-12-23: + the building's 272 flange-brace M12 bolts: 136 at the purlins / girts (36 x 25, 100 x 30 at laps) and 136 at
  // the frame-end clips (N6: 8 + 5 grip -> 30); was 200 before them; + 12 M16 at the wind-column tops (D7)
  ok((model.state.bolts || []).length === 200 + 280 + 12, 'undo brings them back (one step)', (model.state.bolts || []).length);
  model.change('again', (tx) => Bld.applyBuilding(tx, RES, { ...Bld.BUILDING_DEFAULTS, name: 'B1' }, { id: 'B1' }));
  const fbIds = model.state.m3fbolts?.B1 || [], bl = model.state.bolts || [];
  ok(bl.length === 280 && fbIds.length === 280 && bl.every((b) => fbIds.includes(b.id)) && !model.state.m3conn && !model.state.connections.length,
    'regenerating the building takes the connection bolts, base plates and m3conn out; only its 280 new flange-brace bolts are left (no doubles)', [bl.length, fbIds.length, model.state.connections.length]);
  ok(bl.filter((b) => b.length === 25).length === 44 && bl.filter((b) => b.length === 30).length === 100 + 136 && bl.every((b) => b.d === 12 && b.grade === '8.8'), 'flange-brace bolts: M12 8.8, 44 x 25 and 236 x 30 (the engine\'s N10 lengths)');
  model.change('rm', (tx) => Bld.removeBuilding(tx, 'B1'));
  ok(!(model.state.bolts || []).length && !model.state.m3fbolts, 'removing the building takes its flange-brace bolts out too', (model.state.bolts || []).length);
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
