#!/usr/bin/env node
/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * test-manafe3-f1-outputs.mjs — fast track F1, build step 6 (user answers 2026-12-02; docs/reports/fast-track-f1.md, "Step 6").
 *
 * 1. The p3 split (approved as measured): part marks building1 53 → 54 (p3 ×162 → p3 ×142 + p4 ×20 NOT ATTACHED; p2 ×6 all
 *    loose, flagged), apex 50 → 51 (p2 ×166 → p2 ×146 + p3 ×20; p1 ×6), post-and-beam 63 → 64 (p2 ×166 → p2 ×142 + p3 ×24; p1 ×6).
 *    Assembly marks 51 / 44 / 55, weights unchanged. (Sized 48 → 49: measured on the engine's output, no fixture.)
 * 2. NOT ATTACHED is general: no host_id, host deleted, foot off its host, and after an IFC round trip; an old model file
 *    (no links) flags all 202.
 * 3. BOM: the flag in the row ("type" text; the assembly row's main part) AND a notes line per flagged mark; the same in the CSV.
 *    THE TEST THAT FAILS if a not-attached plate is in the BOM without the flag (with its negative control).
 *    Notes: building1 p2, p4 NOT ATTACHED, p1 long cleat, B7 item 13; post-and-beam p1, p3, B3, B5.
 * 4. NC: "** NOT ATTACHED - needs detail (item 28)" / "** NOT DESIGNED" comment lines; a reader skips them.
 * 5. GA: the first GA sheet carries the notes; no other sheet does.
 * 6. Problems (Manafe3 source, never built.problems): building1 12 (NOT ATTACHED 1, long cleats 1, NOT DRAWN 1 (15 marks),
 *    item 13 8 (B7), missing clips 1 (6)), apex 12 (Q8 1: Cleat GL6250 at WL1-CAP and WL3-CAP, 4.31 mm measured, the method
 *    stated, instead of the long cleats), post-and-beam 11 (item 13 on the end rafters (B3 ×4) and F2 / F4 (B5 ×4); 10 clips).
 * 7. IFC: NOT DESIGNED on the long cleats and the cap plates (building1 4 + 6), back after import.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(REPO, 'public_html/assets/apps/detailcraft/dev');
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
const B = await mod('manafe3/peb-building.js');
const { Model, emptyState } = await mod('model.js');
const { build } = await mod('build.js');
const { markParts, bomTables } = await mod('marks.js');
const { sectionsCsv, parseCsv } = await mod('csv.js');
const { writeNc1, readNc1 } = await mod('nc1.js');
const { drawingSet } = await mod('drawings.js');
const { writeIfc } = await mod('ifc.js');
const { importIfc } = await mod('ifc-import.js');
const Rb = await mod('rebar.js');
const { transformRefs, moveXf } = await mod('transform.js');
const F = await mod('manafe3/f1-outputs.js');
const { NOT_ATTACHED, NOT_DESIGNED, ITEM13_NOTE } = await mod('manafe3/attach.js');
const { W, api } = await (await import(pathToFileURL(path.join(REPO, 'tools/detailcraft-test/webifc-node.mjs')).href)).loadCcIfc(APP);
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
const fx = (n) => JSON.parse(fs.readFileSync(path.join(REPO, 'fixtures/manafe3', n), 'utf8'));
const RES = { building1: fx('building1.json'), apex: fx('building1-apex-result.json'), 'post-and-beam': fx('building1-post-beam.json') };

function load(res) { const m = new Model(emptyState('t')); m.change('PEB building', (tx) => B.applyBuilding(tx, res, {})); return m; }
const all = (m) => { const b = build(m.state), k = markParts(b); return { b, k, bom: bomTables(k, b.bolts) }; };
const row = (k, mark) => k.parts.find((p) => p.mark === mark);
const rowsOf = (k) => k.parts.filter((p) => /^PL8x100$/.test(p.profile) && Math.round(p.length) === 180).map((p) => `${p.mark} x${p.count}${p.na ? ' NA' : ''}`).join(', ');
/** THE CHECK: every part mark holding a not-attached plate has the flag in its BOM row and a notes line. → the marks that do not. */
function missingFlags(b, k, bom) {
  const want = new Set(b.parts.filter((p) => p.m3na).map((p) => k.partMark.get(p.id)));
  const flagged = new Set(bom.parts.filter((r) => String(r[1]).includes(NOT_ATTACHED)).map((r) => r[0]));
  const noted = new Set(bom.notes.filter((r) => r[1] === NOT_ATTACHED).map((r) => r[0]));
  return [...want].filter((mk) => !flagged.has(mk) || !noted.has(mk));
}

// ---- 1. the p3 split --------------------------------------------------------------------------------------------------------
const M = {};
// items 20 / 18 (2026-12-16): the flange braces seated with holes (+ marks for the secondaries with brace holes) and 25 longer;
// weights + the engine fixtures' extra L50x5 length × 3.72875 kg/m: building1 3 101.9 mm (+ 11.566), apex 3 803.7 (+ 14.183),
// post-and-beam 2 626.5 (+ 9.794). Was 54 / 51, 21 427.971; 51 / 44, 16 969.804; 64 / 55, 20 243.566.
// N6 (2026-12-23): + the flange-brace clips (3 part marks, sorted first: the cleat marks move up 3) and the braces cut back to
// them; weights + 0.3768 kg a clip - the cut L50x5 at 3.72875 kg/m (building1: + 128 x 0.3768 - 7.16391 x 3.72875 = + 21.518).
// Was 77 / 74, 21 439.538; 75 / 68, 16 983.987; 85 / 76, 20 253.36.
// item 19 (2026-12-23): girts, jambs and header stop clear of each other: - 3.97 m (apex, no door: - 3.36 m) of 200x65x20x2 at 5.60254 kg/m by
// hand = - 22.242 / - 18.825. Was 21 461.056; 17 023.389; 20 272.079.
// item 14 (2026-12-23): 8 braces are 36 longer for a second purlin bolt: + 8 x 0.036 x 3.72875 = + 1.074 kg, + 4 marks; was 86 / 84, 21 438.814; 85 / 81, 17 004.565. post-and-beam: + 12 end-rafter
// braces at the posts with their clips and the longer ones = + 34.441, the 10 cap plates 20 shorter = - 2.983: + 31.458; the splice off the post makes the two end rafters 2 marks; was 94 / 82, 20 249.837
for (const [name, want] of [['building1', [90, 88, 'p5 x6 NA, p6 x142, p7 x20 NA', 21439.888]], ['apex', [89, 85, 'p4 x6 NA, p5 x146, p6 x20 NA', 17005.639]], ['post-and-beam', [100, 90, 'p4 x6 NA, p5 x142, p6 x24 NA', 20281.295]]]) {
  const m = load(RES[name]), r = all(m);
  M[name] = { m, ...r };
  ok(r.k.parts.length === want[0] && r.k.assemblies.length === want[1], `${name}: ${want[0]} part marks, ${want[1]} assembly marks`, [r.k.parts.length, r.k.assemblies.length]);
  ok(rowsOf(r.k) === want[2], `${name}: PL8x100x180 marks ${want[2]}`, rowsOf(r.k));
  ok(+r.bom.totalWeight.toFixed(3) === want[3], `${name}: ${want[3]} kg, unchanged`, r.bom.totalWeight);
  ok(r.b.problems.length === 0, `${name}: built.problems empty`, r.b.problems.slice(0, 3));
}

// ---- 2. NOT ATTACHED is general -----------------------------------------------------------------------------------------------
{
  const na = (m) => build(m.state).parts.filter((p) => p.m3na).length;
  ok(na(M.building1.m) === 26 && na(M.apex.m) === 26 && na(M['post-and-beam'].m) === 30, 'no host_id: 26 / 26 / 30 flagged');
  const m = load(RES.building1), host = m.state.members.find((x) => x.name === 'F2-RA');
  m.change('delete', (tx) => tx.removeMembers([host.id]));
  ok(na(m) === 44, 'host deleted: 26 + its 10 cleats + its 8 clips (N6) flagged', na(m));
  m.undo();
  m.change('move', (tx) => transformRefs(tx, m.state, [{ kind: 'member', id: host.id }], moveXf(0, 0, 500)));
  ok(na(m) === 44, 'host moved off the feet: 26 + 10 + 8 flagged', na(m));
  m.undo();
  const r = all(m), txt = writeIfc(m.state, r.b, Object.assign(r.k, { footingMark: new Map() }), Rb.bendingSchedule([]), { now: new Date('2026-11-05T00:00:00Z') });
  const st = (await importIfc(W, api, new TextEncoder().encode(txt))).state, b2 = build(st);
  ok(b2.parts.filter((p) => p.m3na).length === 26 && b2.parts.filter((p) => p.m3nd).length === 138, 'IFC round trip: the 26 still NOT ATTACHED, the 138 still NOT DESIGNED (+ 128 clips)', [b2.parts.filter((p) => p.m3na).length, b2.parts.filter((p) => p.m3nd).length]);
  const old = JSON.parse(m.toJSON());
  for (const x of old.members) delete x.m3weldTo;
  const m3 = new Model(emptyState('t'));
  m3.load(JSON.stringify(old));
  ok(na(m3) === 330, 'an old model file (no links): all 196 cleats + 6 cap plates + 128 clips flagged', na(m3));
  const m4 = new Model(emptyState('t'));
  m4.load(m.toJSON());
  ok(build(m4.state).parts.filter((p) => p.m3nd).length === 138 && na(m4) === 26, 'save and open: the 138 NOT DESIGNED plates (4 long cleats + 6 cap plates + 128 clips) and the 26 NOT ATTACHED stay', build(m4.state).parts.filter((p) => p.m3nd).length);
}

// ---- 3. BOM and CSV ---------------------------------------------------------------------------------------------------------------
for (const name of Object.keys(M)) {
  const { b, k, bom } = M[name];
  ok(missingFlags(b, k, bom).length === 0, `${name}: every NOT ATTACHED mark flagged in its BOM row and in a notes line`, missingFlags(b, k, bom));
  ok(bom.parts.filter((r) => String(r[1]).includes(NOT_ATTACHED)).every((r) => k.parts.find((p) => p.mark === r[0])?.na), `${name}: no attached mark carries the flag`);
  ok(bom.parts[0].length === 8 && bom.parts.every((r) => r.length === 8), `${name}: the BOM columns are unchanged (8)`);
}
{
  const { bom, k } = M.building1;
  ok(JSON.stringify(bom.notes.slice(1)) === JSON.stringify([['p5', NOT_ATTACHED], ['p7', NOT_ATTACHED], ['p4', 'Long cleat PL8x100 x 302: flexible, NOT DESIGNED; check NOT EVALUATED (item 22)'], ['B7', ITEM13_NOTE], ['B8', ITEM13_NOTE], ['B10', ITEM13_NOTE]]), 'building1 notes: p5, p7 NOT ATTACHED; p4 long cleat; B7, B8, B10 item 13 (N6: the rafters with their clips are 3 marks)', bom.notes);
  ok(bom.assemblies.filter((r) => String(r[1]).includes(NOT_ATTACHED)).length === 2, 'building1: the 2 loose assembly rows (mains p5, p7) flagged too', bom.assemblies.filter((r) => String(r[1]).includes(NOT_ATTACHED)).map((r) => r[0]));
  ok(row(k, 'p4').long && !row(k, 'p4').na, 'p4 (PL8x100x302 ×4): the long cleats, attached');
  const csv = sectionsCsv([['Parts', bom.parts], ['Assemblies', bom.assemblies], ['Bolts', bom.bolts], ['Notes', bom.notes]]), rows = parseCsv(csv);
  ok(rows.some((r) => r[0] === 'p7' && r[1] === 'plate - ' + NOT_ATTACHED) && rows.some((r) => r[0] === 'B7' && r[1] === ITEM13_NOTE), 'CSV: the flagged row and the notes section', rows.filter((r) => r[0] === 'p7'));
  const pb = M['post-and-beam'].bom;
  ok(JSON.stringify(pb.notes.slice(1).map((r) => r[0])) === '["p4","p6","B3","B4","B7"]', 'post-and-beam notes: p4, p6, B3, B4, B7 (item 14: the two end rafters are not alike)', pb.notes);
  // NEGATIVE CONTROL: the same marks with the flags taken off → the check finds the 2 marks
  const bare = M.building1.b.parts.filter((p) => p.m3na);
  for (const p of bare) delete p.m3na;
  const k2 = markParts(M.building1.b), bom2 = bomTables(k2, M.building1.b.bolts);
  for (const p of bare) p.m3na = true;
  const k3 = markParts(M.building1.b);
  ok(missingFlags(M.building1.b, k3, bom2).length === 2, 'negative control: a BOM made without the flags → the check names p5 and p7', missingFlags(M.building1.b, k3, bom2));
  ok(k2.parts.length === 89, '… and without the split there are 89 part marks (85 before item 14; 76 before N6; 53 before items 20 / 18)', k2.parts.length);
}

// ---- 4. NC ------------------------------------------------------------------------------------------------------------------------
{
  const { b, k } = M.building1, first = (mark) => b.byId.get(row(k, mark).ids[0]);
  const nc = (mark) => writeNc1(first(mark), { order: 'J1', mark, count: row(k, mark).count });
  ok(nc('p7').includes('** ' + NOT_ATTACHED) && !nc('p7').includes('** ' + NOT_DESIGNED), 'p7 (loose cleats): ** NOT ATTACHED', nc('p7').split('\n').slice(0, 4));
  ok(nc('p4').includes('** ' + NOT_DESIGNED) && !nc('p4').includes(NOT_ATTACHED), 'p4 (long cleats): ** NOT DESIGNED');
  ok(nc('p1').includes('** ' + NOT_DESIGNED) && !nc('p1').includes(NOT_ATTACHED), 'p1 (N6 frame-end clips): ** NOT DESIGNED');
  const cap = k.parts.find((p) => p.profile === 'PL10x190');
  ok(nc(cap.mark).includes('** ' + NOT_DESIGNED), 'the cap plates: ** NOT DESIGNED', cap.mark);
  ok(!nc('p6').includes('** NOT'), 'p6 (attached cleats): no flag');
  ok(JSON.stringify(readNc1(nc('p7')).header) === JSON.stringify(readNc1(nc('p7').split('\n').filter((l) => !l.startsWith('** NOT')).join('\n')).header), 'a reader skips the comment lines');
}

// ---- 5. GA ------------------------------------------------------------------------------------------------------------------------
{
  const { m, b, k } = M.building1, set = drawingSet(m.state, b, k, { date: '2026-12-02' });
  const texts = (s) => s.items.filter((it) => it.k === 'text').map((it) => it.s).join(' | ');
  const ga = set.sheets.filter((s) => s.kind === 'plan' || s.kind === 'elevation');
  ok(/NOTES \(F1, NOT FOR ISSUE\)/.test(texts(ga[0])) && /NOT ATTACHED - needs detail \(item 28\): p5 x6, p7 x20/.test(texts(ga[0])) && /B7, B8, B10: roof rod position open/.test(texts(ga[0])) && /NOT DRAWN/.test(texts(ga[0])) && /Long cleats p4 x4/.test(texts(ga[0])), 'the first GA sheet carries the notes', texts(ga[0]).slice(0, 400));
  ok(set.sheets.slice(1).every((s) => !/NOTES \(F1/.test(texts(s))), 'no other sheet does');
}

// ---- 6. Problems ------------------------------------------------------------------------------------------------------------------
{
  const count = (name) => { const { m, b, k } = M[name]; const l = F.f1Problems(m.state, b, k); return { n: l.length, by: l.reduce((o, p) => (o[p.code] = (o[p.code] || 0) + 1, o), {}), l }; };
  const c1 = count('building1'), ca = count('apex'), cp = count('post-and-beam');
  ok(c1.n === 12 && JSON.stringify(c1.by) === '{"manafe3.not-attached":1,"manafe3.long-cleat":1,"manafe3.not-drawn":1,"manafe3.item13":8,"manafe3.not-modelled":1}', 'building1: 12 entries', c1.by);
  // item 24 (2026-12-23): the top gable row 50 mm lower clears the cap plates: no Q8 entry (12 -> 11)
  ok(ca.n === 11 && !ca.by['manafe3.cap-weld-fit'] && !ca.by['manafe3.long-cleat'], 'apex: 11 entries (no Q8, no long cleats)', ca.by);
  ok(cp.n === 11 && !cp.by['manafe3.cap-weld-fit'] && !cp.by['manafe3.long-cleat'], 'post-and-beam: 11 entries', cp.by);
  // the Q8 wording is checked on the old row (engine input gable_top_row_clear false gives the old apex file back, checked 2026-12-23): not in this fixture
  // N6 (2026-12-23): the frames with their clips: building1 15 -> 19 built-up marks (C1-C9, B1-B10); post-and-beam 17 (no change)
  ok(/: 19 built-up assembly marks/.test(c1.l.find((p) => p.code === 'manafe3.not-drawn').text) && /: 19 built-up/.test(cp.l.find((p) => p.code === 'manafe3.not-drawn').text), 'NOT DRAWN: 19 / 19 marks (post-and-beam 17 before item 14)');
  // N6: the end rafters carry clips on one side only, so the 8 rafters are 3 marks: F1-RA = F5-RB (B7, turned 180), F1-RB = F5-RA (B10), F2 / F4 (B8)
  const r13b = c1.l.filter((p) => p.code === 'manafe3.item13').map((p) => p.text.split(' ')[0] + ' ' + p.text.match(/assembly (B\d+)/)[1]).sort();
  ok(JSON.stringify(r13b) === '["F1-RA B7","F1-RB B10","F2-RA B8","F2-RB B8","F4-RA B8","F4-RB B8","F5-RA B10","F5-RB B7"]', 'item 13: building1 on all 8 rafters (B7, B8, B10)', r13b);
  const r13 = cp.l.filter((p) => p.code === 'manafe3.item13').map((p) => p.text.split(' ')[0] + ' ' + p.text.match(/assembly (B\d+)/)[1]).sort();
  ok(JSON.stringify(r13) === '["EFRA B3","EFRB B4","ELRA B4","ELRB B3","F2-RA B7","F2-RB B7","F4-RA B7","F4-RB B7"]', 'post-and-beam item 13: the end rafters on B3 / B4, F2 / F4 on B7', r13);
  ok(/at 6 wind-column tops/.test(c1.l.find((p) => p.code === 'manafe3.not-modelled').text) && /at 10 wind-column tops/.test(cp.l.find((p) => p.code === 'manafe3.not-modelled').text), 'missing clips: 6 / 10');
  // a deleted host: its link problems in the Manafe3 source, not in built.problems
  const m = load(RES.building1), host = m.state.members.find((x) => x.name === 'F2-RA');
  m.change('delete', (tx) => tx.removeMembers([host.id]));
  const b = build(m.state), k = markParts(b), l = F.f1Problems(m.state, b, k);
  ok(b.problems.length === 0 && l.filter((p) => p.code === 'manafe3.weld-link').length === 18, 'host deleted: 18 link entries (10 cleats + 8 clips) in the Manafe3 source, built.problems 0', [b.problems.length, l.filter((p) => p.code === 'manafe3.weld-link').length]);
}

// ---- 7. IFC NOT DESIGNED --------------------------------------------------------------------------------------------------------
{
  const { m, b, k } = M.building1, txt = writeIfc(m.state, b, Object.assign(k, { footingMark: new Map() }), Rb.bendingSchedule([]), { now: new Date('2026-11-05T00:00:00Z') });
  ok((txt.match(/'Design',\$,IFCLABEL\('NOT DESIGNED'\)/g) || []).length === 138, 'IFC: NOT DESIGNED on 138 plates (4 long cleats + 6 cap plates + 128 clips)', (txt.match(/'Design',\$,IFCLABEL\('NOT DESIGNED'\)/g) || []).length);
}

console.log(`test-manafe3-f1-outputs: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
