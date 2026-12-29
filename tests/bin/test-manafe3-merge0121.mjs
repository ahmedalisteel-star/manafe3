#!/usr/bin/env node
/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * The DetailCraft 0.12.1 merge (user decisions 2026-12-02, docs/reports/merge-0121.md). Run by npm test.
 *
 * 1. Elevation depth (0.12 DC.132) on Manafe3's NUMBERED grids as well as lettered ones (field fix 17 shows both):
 *    - no depth set → building1's 7 elevation sheets are byte for byte the sheets of `fast-track` before the merge (hashes of
 *      the sheet items, measured there: D:\Manafe3-pending\merge-0121\elev\old.json);
 *    - grid 2 (x = 6 000, bays 6 000) at 6 500 mm: its sheet 264 → 791 items (frames 1 and 3 show); grid 3 unchanged;
 *      lettered A (y = 0, span 24 000) at 24 500 mm: 332 → 1 318 items; B unchanged;
 *    - the depth is saved and opened on a numbered grid; the view bar's choice 'x:2' (views.js) carries it, so the 3D cut
 *      of a numbered line is ± 6 500 mm along x (view3d.js cutPlanes / applyClipping, checked through a stand-in of the same
 *      code, as upstream's own test does); F1's links and flags survive the save / open (176 links, 4 NOT DESIGNED
 *      cleats in the model; the IFC writes 10 = those 4 + the 6 caps).
 *    Negative controls: the depth set on the wrong axis is refused (there is no lettered grid "2"); the choice without its
 *    depth (views.js as before the merge) falls back to 1 000; the cut of the same line as a lettered one is along y.
 * 2. File extension (user 2026-12-02): Save writes <name>.manafe3, "Save for 0.10" <name> (0.10).manafe3; Open reads .manafe3,
 *    .detailcraft and .json (the file check, the picker, the page's file input); the English message names .manafe3.
 *    Negative control: a .txt or .detailcraft.zip is refused by the same check.
 * 3. IFC (user 2026-12-02): the export's default is IFC4 (IFC 4.3 stays selectable); IFC4 is written unchanged. IFC 4.3 round
 *    trip of building1: 202 Manafe3_Plate sets (10 NOT DESIGNED) kept; the import gives the same members, links (176
 *    attached), NOT DESIGNED (10) and part / assembly marks (54 / 51) as the IFC4 file. Negative control: the 4.3 text with
 *    the plates taken out of the assemblies' relation restores none.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(REPO, 'public_html/assets/apps/detailcraft/dev');
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
const B = await mod('manafe3/peb-building.js');
const { Model, emptyState, readModel } = await mod('model.js');
const { build } = await mod('build.js');
const { markParts } = await mod('marks.js');
const Dw = await mod('drawings.js');
const { elevDepthOf } = await mod('elevdepth.js');
const { gridForChoice } = await mod('manafe3/views.js');
const { writeIfc } = await mod('ifc.js');
const { importIfc } = await mod('ifc-import.js');
const Rb = await mod('rebar.js');
const XS = await mod('ifc/export-schema.js');
const { W, api } = await (await import(pathToFileURL(path.join(REPO, 'tools/detailcraft-test/webifc-node.mjs')).href)).loadCcIfc(APP);
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
const section = (s) => console.log('\n' + s);
const fx = (n) => JSON.parse(fs.readFileSync(path.join(REPO, 'fixtures/manafe3', n), 'utf8'));
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);
function load() { const m = new Model(emptyState('t')); m.change('PEB building', (tx) => B.applyBuilding(tx, fx('building1.json'), { ...B.BUILDING_DEFAULTS })); return m; }

// ---- 1. elevation depth ----------------------------------------------------------------------------------------------------------
section('1. elevation depth on numbered and lettered grids (building1)');
const m = load();
{
  const built = build(m.state), marks = markParts(built);
  const sheet = (s, axis, label) => { const i = s.grids[axis].findIndex((g) => g.label === label); const sh = Dw.elevationSheet(s, built, marks, s.grids[axis][i], axis, i); return { items: sh.S.items.length, hash: sha(JSON.stringify(sh.S.items)) }; };
  // fast-track before the merge (old.json): [items, hash]. Items 20 / 18 (2026-12-16) changed the fixture's braces: re-measured
  // on the new fixture with today's code (on the OLD fixture today's code still gives the old.json values, checked 2026-12-16:
  // ad5ed240bcefa65d, 2199b0a349f3cba1, 4e9c4022a129607e, 04a24ada4438aa43, d380f510be30872a, 0c1d7c9b9a2b1656, x:5 330 9e41af0fefe58acf)
  // N6 (2026-12-23): the flange-brace clips and the cut-back braces in the fixture: re-measured again (on the 2026-12-16 fixture
  // today's code still gives f1159c958777d694 … c386a827106314b3, checked 2026-12-23); x:2 + 14 items, with depth 791 -> 811
  // DetailCraft 0.16.0 merge (2026-12-23): upstream's "marks that stay readable on crowded sheets" moves crowded marks off with a
  // leader (a path and a 0.4 dot each): + 45 paths and + 45 dots on y:A and x:2, text count unchanged (98 / 103). Before, with
  // the pre-merge code d736ca2a: y:A [332, fae58332f634c16a], y:B [317, 7414b627180e0d16], x:1 [359, 8e9e45cbc3aced1b],
  // x:2 [278, 331354afa4d8cb6a], x:3 [271, 6a6d6187e9276840], x:4 [269, cd6ef5f2b52dd48f], x:5 [330, 8a81d76efbfbecbd]
  // item 19 (2026-12-23): the girts and the door framing trimmed in the fixture; today's code on the fixture before it still gives y:A [422,
  // 5ad2d9ea011cfb58], y:B 5d9550485b5d1d31, x:1 [461, d5756490e2616ef2], x:2 [368, 23c2ef52634e04c4], x:3 5220f653d4f3f24d, x:5 [436, ab469a044abb305c] (checked)
  // item 14 (2026-12-23): the second purlin bolt at the wind columns in the fixture (item counts unchanged); today's code on the fixture before it still gives
  // c158c36b5a8f6b69, 837632a4b13bba3a, 833d86a436d62c99, fa9f2822acc719e9, f0218e72a23db71d, 3ca88dbaf2d939d2, 8c5c8f5178b96a0e (checked)
  // DetailCraft 0.17.0 merge (2026-12-28): each dimension item now carries what it measures (dim, dimRec); what is drawn is the same item for item
  // (checked against a25a4f13). Before: 3731e52235a4c1de, db2e9f2dac598e08, b5eb44ac5aa674a9, b1dbdeabb2ea5eb9, 229eb08d5b734371, d6227906800671b5, 901d4661d349ab98
  const OLD = { 'y:A': [440, 'f96aad456dabafe2'], 'y:B': [391, 'b19f0d53981a8473'], 'x:1': [459, '4ddfe07b1f1f7e62'], 'x:2': [376, 'eeae96d8775d1c51'],
    'x:3': [361, 'd5bdba25c16c0dae'], 'x:4': [357, '37cee9000de6e94a'], 'x:5': [440, 'bb21b3e646690aec'] };
  const now = Object.fromEntries(Object.keys(OLD).map((k) => { const [a, l] = k.split(':'); const r = sheet(m.state, a, l); return [k, [r.items, r.hash]]; }));
  ok(JSON.stringify(now) === JSON.stringify(OLD), 'no depth set: the 7 elevation sheets are byte for byte those before the merge', now);

  const d = new Model(m.state); d.change('depth', (tx) => { tx.setGridDepth('x', '2', 6500); tx.setGridDepth('y', 'A', 24500); });
  const s = d.state;
  const x2 = sheet(s, 'x', '2'), x3 = sheet(s, 'x', '3'), yA = sheet(s, 'y', 'A'), yB = sheet(s, 'y', 'B');
  ok(x2.items === 1006, 'numbered grid 2 at 6 500 mm: 376 → 1 006 items (1 009 before item 19; frames 1 and 3 show; 811 before the 0.16.0 leaders, 791 before N6)', x2.items);
  ok(yA.items === 1644, 'lettered grid A at 24 500 mm: 440 → 1 644 items (1 642 before item 14, 1 626 before item 19; 1 318 before the 0.16.0 leaders; unchanged by N6)', yA.items);
  ok(x3.hash === OLD['x:3'][1] && yB.hash === OLD['y:B'][1], 'grids 3 and B (no depth of their own) are unchanged', [x3, yB]);
  ok(elevDepthOf(s, s.grids.x.find((g) => g.label === '2')) === 6500 && elevDepthOf(s, s.grids.x.find((g) => g.label === '3')) === 1000, 'elevDepthOf: grid 2 6 500, grid 3 1 000');

  // save / open keeps the depth on the numbered grid, and F1's links and flags
  const back = readModel(JSON.stringify(s)).state;
  const g2 = back.grids.x.find((g) => g.label === '2'), gA = back.grids.y.find((g) => g.label === 'A');
  ok(g2?.depth === 6500 && gA?.depth === 24500, 'save / open keeps the depth of grid 2 and of grid A', [g2, gA]);
  const plates = (st) => st.members.filter((x) => x.m3role === 'cleat' || x.m3role === 'cap_plate');
  const f1 = (st) => plates(st).map((x) => [x.id, x.m3role, x.m3weldTo || null, !!x.m3nd]);
  ok(JSON.stringify(f1(back)) === JSON.stringify(f1(s)) && plates(back).filter((x) => x.m3weldTo).length === 176 && plates(back).filter((x) => x.m3nd).length === 4,
    'and F1\'s plates as saved: 176 links, 4 NOT DESIGNED cleats in the model (the IFC adds the 6 caps: 10)', [plates(back).filter((x) => x.m3weldTo).length, plates(back).filter((x) => x.m3nd).length]);

  // the view bar's choice of a numbered line carries the depth (views.js); the 3D cut is along x
  const c2 = gridForChoice(s, 'x:2');
  ok(c2.axis === 'x' && c2.depth === 6500 && elevDepthOf(s, c2) === 6500, "the view bar's 'x:2' carries the depth 6 500", c2);
  const src = fs.readFileSync(path.join(APP, 'view3d.js'), 'utf8');
  const body = (name) => src.match(new RegExp('\\n  ' + name + '\\(\\) \\{([^\\n]*)\\}\\n'))[1];
  const cutBody = src.match(/\n  cutPlanes\(\) \{\n([\s\S]*?)\n  \}\n/)[1];
  const stand = (grid, depth) => {
    const o = { mode: 'elevation', modeOpts: { grid, depth } };
    o.elevAxis = new Function('return function () {' + body('elevAxis') + '}')();
    o.elevDepth = new Function('return function () {' + body('elevDepth') + '}')();
    return new Function('return function () {\n' + cutBody + '\n}')().call(o);
  };
  const p2 = stand(c2, elevDepthOf(s, c2));
  ok(JSON.stringify(p2) === JSON.stringify([{ n: [-1, 0, 0], d: 6000 + 6500 }, { n: [1, 0, 0], d: -(6000 - 6500) }]), '3D cut of numbered line 2: x between −500 and 12 500 (± 6 500)', p2);
  const applySrc = src.match(/const y = this\.modeOpts\.grid\.at, k = this\.elevAxis\(\), dp = this\.elevDepth\(\);[^\n]*\n[^\n]*\(y \+ dp\) \* MM[^\n]*\(y - dp\) \* MM/);
  ok(!!applySrc, 'applyClipping uses the same axis and depth (no 1 000 left)');

  // negative controls
  let threw = false; try { new Model(m.state).change('wrong', (tx) => tx.setGridDepth('y', '2', 6500)); } catch { threw = true; }
  ok(threw, 'negative control: the depth on the wrong axis (lettered "2") is refused');
  const { depth, ...noDepth } = c2;
  ok(elevDepthOf(s, noDepth) === 1000, 'negative control: the choice without its depth (views.js before the merge) gives 1 000');
  const asY = stand({ ...c2, axis: 'y' }, 6500);
  ok(JSON.stringify(asY) !== JSON.stringify(p2) && asY[0].n[1] === -1, 'negative control: the same line as a lettered one is cut along y', asY);
}

// ---- 2. file extension ------------------------------------------------------------------------------------------------------------
section('2. Save .manafe3; Open .manafe3, .detailcraft, .json');
{
  const src = fs.readFileSync(path.join(APP, 'detailcraft.js'), 'utf8');
  ok(/const name = safeName\(\) \+ '\.manafe3';/.test(src), "Save writes <name>.manafe3");
  ok(/const name = safeName\(\) \+ ' \(0\.10\)\.manafe3';/.test(src), '"Save for 0.10" writes <name> (0.10).manafe3');
  ok(/MODEL_TYPES = \[\{ description: 'Manafe3', extensions: \['\.manafe3'\] \}\]/.test(src), "the save dialog's type: Manafe3 (.manafe3)");
  ok(/OPEN_TYPES = \[\{ description: 'Manafe3, IFC, project bundle', extensions: \['\.manafe3', '\.detailcraft', '\.json', '\.ifc', '\.ccbundle', '\.zip'\] \}\]/.test(src), 'the open dialog: .manafe3, .detailcraft, .json, .ifc, bundles');
  const re = new RegExp(src.match(/if \(!\/(\\\.\(manafe3\|detailcraft\|json\)\$)\/i\.test\(file\.name\)\)/)[1], 'i');
  ok(['a.manafe3', 'B.detailcraft', 'c.detailcraft.json', 'd.json'].every((n) => re.test(n)), 'Open accepts .manafe3, .detailcraft, .detailcraft.json, .json');
  ok(!['a.txt', 'b.detailcraft.zip', 'c.manafe3.bak'].some((n) => re.test(n)), 'negative control: .txt, .detailcraft.zip, .manafe3.bak refused');
  const acc = '.manafe3,.detailcraft,.json,.ifc,.ccbundle,.zip,application/json';
  const page = fs.readFileSync(path.join(REPO, 'public_html/assets/apps/detailcraft/dev/ui.inc'), 'utf8');
  ok(page.includes(`accept="${acc}"`), 'the file input (ui.inc) accepts the three');
  const en = JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8'));
  ok(/\(\.manafe3, or an older \.detailcraft\.json\)/.test(en['app.file.wrong-type.native']), 'the English message names .manafe3', en['app.file.wrong-type.native']);
}

// ---- 3. IFC ------------------------------------------------------------------------------------------------------------------------
section('3. IFC: default IFC4; an IFC 4.3 round trip of building1');
{
  ok(XS.lastChoice() === 'IFC4', 'the export default is IFC4 (no pick made)', XS.lastChoice());
  ok(XS.IFC_CHOICES.includes('IFC4X3_ADD2'), 'IFC 4.3 stays selectable');
  const b = build(m.state), k = markParts(b);
  const t4 = writeIfc(m.state, b, Object.assign(k, { footingMark: new Map() }), Rb.bendingSchedule([]), { now: new Date('2026-11-05T00:00:00Z') });
  const r4 = await XS.exportInSchema(t4, 'IFC4');
  ok(r4.text === t4 && !r4.converted, 'IFC4: the text as written');
  const r = await XS.exportInSchema(t4, 'IFC4X3_ADD2');
  ok(r.converted && !r.refused && r.n === 0 && /FILE_SCHEMA\(\('IFC4X3_ADD2'\)\)/.test(r.text), 'IFC 4.3: converted, no problem', [r.converted, r.n]);
  const cnt = (t, re) => (t.match(re) || []).length;
  ok(cnt(r.text, /'Manafe3_Plate'/g) === 330 && cnt(r.text, /'NOT DESIGNED'/g) === 138, 'the 4.3 file keeps 330 Manafe3_Plate sets, 138 NOT DESIGNED (N6: + 128 clips)', [cnt(r.text, /'Manafe3_Plate'/g), cnt(r.text, /'NOT DESIGNED'/g)]);
  const sum = async (t) => {
    const s = (await importIfc(W, api, new TextEncoder().encode(t))).state, bb = build(s), kk = markParts(bb);
    const pl = s.members.filter((x) => x.m3role === 'cleat' || x.m3role === 'cap_plate');
    return { members: s.members.length, attached: pl.filter((x) => kk.asmOf.get(x.id) !== x.id).length, nd: pl.filter((x) => x.m3nd).length, parts: kk.parts.length, asm: kk.assemblies.length };
  };
  const a4 = await sum(t4), a43 = await sum(r.text);
  ok(JSON.stringify(a43) === JSON.stringify(a4) && a4.attached === 176 && a4.nd === 10 && a4.parts === 90 && a4.asm === 88, 'the 4.3 import = the IFC4 import: 176 attached, 10 NOT DESIGNED cleats / caps, 90 / 88 marks (86 / 84 before item 14)', [a4, a43]);
  // negative control: the plates out of the assemblies' relation in the 4.3 text
  const plateIds = new Set();
  for (const ln of r.text.split(/\r?\n/)) { const mm = /^#(\d+)=IFCPLATE\(/.exec(ln); if (mm) plateIds.add(mm[1]); }
  const cut = r.text.split(/\r?\n/).map((ln) => (/^#\d+=IFCRELAGGREGATES\(/.test(ln) ? ln.replace(/\(([^()]*)\)\);$/, (all, list) => '(' + list.split(',').filter((x) => !plateIds.has(x.trim().slice(1))).join(',') + '));') : ln)).join('\n');
  const an = await sum(cut);
  ok(an.attached === 0, 'negative control: plates out of the relation → none attached', an);
}

console.log(`\ntest-manafe3-merge0121: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
