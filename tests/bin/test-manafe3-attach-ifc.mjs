#!/usr/bin/env node
/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * test-manafe3-attach-ifc.mjs — fast track F1, build step 5: attached plates through IFC (app/ifc.js, app/ifc-import.js).
 * docs/reports/fast-track-f1.md, "IFC (decision 4)" and Q7.
 *
 * The link is the standard one: an attached plate is in its host's IfcElementAssembly through IfcRelAggregates. The plate also
 * carries a property set Manafe3_Plate { Role[, Design] } that only says what it is (cleat / cap_plate; Design = NOT DESIGNED on
 * the long cleats and the cap plates): IFC4 has no standard IfcPlate type for it (Q7). Since F1 step 6 (user 2026-12-02,
 * answer 2) every generated cleat and cap plate carries it, attached or not. Import takes the host from the relation: the member rebuilt from the assembly that holds the plate.
 *
 * 1. Round trips (building1, apex, building1 with post-and-beam end walls): every attached plate comes back welded to the same
 *    host piece (176 on each: 170 + 6 cap plates, 170 + 6, 166 + 10), every cleat with no host comes back loose with no link
 *    (26, 26, 30); the same parts, weight, part and assembly marks; no problem.
 * 2. The relation read directly from the file text, no Manafe3 property used: each host piece's assembly holds exactly the
 *    plates the app attached to it (176 on building1).
 * 3. An IFC exported before F1 imports exactly as before. The pre-F1 file is made here by today's writer from the model with
 *    its links removed and every cleat PL8x100 (what the pre-F1 app made). Checked once against the app at c7544d8d
 *    (D:\Manafe3-pending\fast-track-f1\step4\oldifc.mjs, 2026-12-02): the same bytes, and today's importer gives the old
 *    importer's whole state and report on all three. The hashes below are the old importer's imported members.
 * Negative controls: the plates taken out of the relation (a scratch copy of the text) → the direct read and the round trip
 * both fail; the marker taken away → the plates are read as the built-up member's own and are not restored.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(REPO, 'public_html/assets/apps/detailcraft/dev');
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
const B = await mod('manafe3/peb-building.js');
const { Model, emptyState } = await mod('model.js');
const { build } = await mod('build.js');
const { markParts, bomTables } = await mod('marks.js');
const { writeIfc } = await mod('ifc.js');
const { importIfc } = await mod('ifc-import.js');
const Rb = await mod('rebar.js');
const { W, api } = await (await import(pathToFileURL(path.join(REPO, 'tools/detailcraft-test/webifc-node.mjs')).href)).loadCcIfc(APP);
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 700) : '')); } };
const fx = (n) => JSON.parse(fs.readFileSync(path.join(REPO, 'fixtures/manafe3', n), 'utf8'));
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);

function model(res, { preF1 = false } = {}) {
  const m = new Model(emptyState('b1'));
  m.change('PEB building', (tx) => B.applyBuilding(tx, res, {}));
  if (preF1) m.change('pre-F1', (tx) => { for (const x of tx.s.members) { delete x.m3weldTo; delete x.m3nd; if (x.m3role === 'cleat') x.profile = 'PL8x100'; if (x.m3role === 'cleat' || x.m3role === 'cap_plate') delete x.m3role; } tx.s.members = tx.s.members.filter((x) => x.m3role !== 'brace_clip'); });   // N6: no clips before F1
  return m;
}
const exportOf = (state) => { const b = build(state), k = markParts(b); return writeIfc(state, b, Object.assign(k, { footingMark: new Map() }), Rb.bendingSchedule([]), { now: new Date('2026-11-05T00:00:00Z') }); };
const importOf = async (txt) => (await importIfc(W, api, new TextEncoder().encode(txt))).state;
const isPlate = (x) => x.type === 'plate' && x.profile && /^PL/.test(x.profile);
const key = (x) => [...x.start, ...x.end].map((v) => Math.round(v)).join(',');
/** Each plate member (by its line) → the host piece it ships with ("F1-RA s1"), or null when loose. */
function pieces(state) {
  const b = build(state), k = markParts(b), byId = new Map(state.members.map((x) => [x.id, x])), out = new Map();
  for (const x of state.members) {
    if (!isPlate(x)) continue;
    const main = k.asmOf.get(x.id);
    out.set(key(x), { piece: main === x.id ? null : byId.get(b.byId.get(main).member)?.name + ' s' + b.byId.get(main).segment, link: !!x.m3weldTo });
  }
  const bom = bomTables(k, b.bolts);
  return { out, sum: { parts: b.parts.length, kg: +bom.totalWeight.toFixed(3), partMarks: k.parts.length, asmMarks: k.assemblies.length, problems: b.problems.length } };
}
/** The round trip: { attached, loose, wrong (plates not back on the same piece / not loose), same (totals equal) }. */
async function roundTrip(m, txt) {
  const a = pieces(m.state), b = pieces(await importOf(txt));
  let attached = 0, loose = 0; const wrong = [];
  for (const [k, v] of a.out) {
    const w = b.out.get(k);
    if (!w || w.piece !== v.piece) { wrong.push([k, v.piece, w ? w.piece : 'missing']); continue; }
    if (v.piece) attached++; else if (!w.link) loose++; else wrong.push([k, 'loose with a link']);
  }
  return { attached, loose, wrong, same: JSON.stringify(a.sum) === JSON.stringify(b.sum), sums: [a.sum, b.sum] };
}

// ---- 1. round trips ---------------------------------------------------------------------------------------------------------
// N6 (2026-12-23): + the flange-brace clips, each welded to its frame / wind column (128, 152, 108)
const CASES = [['building1', 'building1.json', 304, 26], ['apex', 'building1-apex-result.json', 328, 26], ['post-and-beam', 'building1-post-beam.json', 296, 30]];   // item 14 (2026-12-23): post-and-beam + 12 clips (the end rafters' braces at the posts), was 284
// F1 step 6 (user 2026-12-02, answer 2, approved old -> new): Manafe3_Plate sets [all, cleat, cap_plate, Design NOT DESIGNED]
// N6 (2026-12-23): + one set per clip (Role brace_clip, Design NOT DESIGNED): was [202, 196, 6, 10] / [202, 196, 6, 6] / [206, 196, 10, 10]
const MARKERS = { building1: [330, 196, 6, 138, 128], apex: [354, 196, 6, 158, 152], 'post-and-beam': [326, 196, 10, 130, 120] };
const M = new Map();
for (const [name, file, nAtt, nLoose] of CASES) {
  const m = model(fx(file)), txt = exportOf(m.state);
  M.set(name, { m, txt });
  {
    const L = new Map(txt.split(/\r?\n/).map((ln) => /^#(\d+)=(.*)$/.exec(ln)).filter(Boolean).map((mm) => [mm[1], mm[2]]));
    const props = [...L.values()].filter((v) => /^IFCPROPERTYSET\('[^']*',[^,]*,'Manafe3_Plate'/.test(v))
      .map((v) => /\(([^()]*)\)\);$/.exec(v)[1].split(',').map((s) => L.get(s.trim().slice(1))));
    const role = (r) => props.filter((ps) => ps[0].includes(`IFCLABEL('${r}')`)).length;
    const got = [props.length, role('cleat'), role('cap_plate'), props.filter((ps) => ps.length === 2 && ps[1].includes("IFCLABEL('NOT DESIGNED')")).length, role('brace_clip')];
    ok(JSON.stringify(got) === JSON.stringify(MARKERS[name]), `${name}: Manafe3_Plate sets [all, cleat, cap_plate, NOT DESIGNED, brace_clip] = ${JSON.stringify(MARKERS[name])}`, got);
  }
  const r = await roundTrip(m, txt);
  ok(r.attached === nAtt && !r.wrong.length, `${name}: all ${nAtt} attached plates back on the same host piece`, [r.attached, r.wrong.slice(0, 4)]);
  ok(r.loose === nLoose, `${name}: the ${nLoose} cleats with no host back loose, with no link`, r.loose);
  ok(r.same && r.sums[1].problems === 0, `${name}: the same parts, weight, part and assembly marks; no problem`, r.sums);
}

// ---- 2. the relation, read directly from the text --------------------------------------------------------------------------
function relation(txt, names) {
  const ent = new Map();
  for (const ln of txt.split(/\r?\n/)) {
    const mm = /^#(\d+)=(IFC[A-Z]+)\((.*)\);$/.exec(ln);
    if (mm) ent.set(mm[1], { cls: mm[2], args: mm[3] });
  }
  const nameOf = (id) => { const e = ent.get(id); const q = e && /^'[^']*',[^,]*,'([^']*)'/.exec(e.args); return q ? q[1] : null; };
  const got = new Map();
  for (const e of ent.values()) {
    if (e.cls !== 'IFCRELAGGREGATES') continue;
    const mm = /,#(\d+),\(([^)]*)\)$/.exec(e.args);
    if (!mm || ent.get(mm[1])?.cls !== 'IFCELEMENTASSEMBLY') continue;
    const rel = mm[2].split(',').map((s) => s.trim().slice(1));
    const main = rel.map(nameOf).find((n) => names.mains.has(n));
    const plates = rel.filter((id) => ent.get(id)?.cls === 'IFCPLATE' && names.plates.has(nameOf(id))).map(nameOf).sort();
    if (main && plates.length) got.set(main, [...(got.get(main) || []), ...plates].sort());
  }
  return got;
}
function expected(m) {
  const b = build(m.state), k = markParts(b), byId = new Map(m.state.members.map((x) => [x.id, x])), want = new Map();
  const names = { mains: new Set(), plates: new Set() };
  for (const x of m.state.members) {
    if (x.m3role !== 'cleat' && x.m3role !== 'cap_plate' && x.m3role !== 'brace_clip') continue;
    names.plates.add(x.name);
    const main = k.asmOf.get(x.id);
    if (main === x.id) continue;
    const mn = b.byId.get(main).name;
    names.mains.add(mn);
    want.set(mn, [...(want.get(mn) || []), x.name].sort());
  }
  return { want, names, n: [...want.values()].reduce((s, l) => s + l.length, 0) };
}
const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
{
  const { m, txt } = M.get('building1'), e = expected(m), got = relation(txt, e.names);
  ok(e.n === 304 && same(got, e.want), 'the relation read directly: each host piece\'s assembly holds exactly its 304 attached plates (no Manafe3 property read)', [e.n, got.size, e.want.size]);
  {
    const L = new Map(txt.split(/\r?\n/).map((ln) => /^#(\d+)=(.*)$/.exec(ln)).filter(Boolean).map((mm) => [mm[1], mm[2]]));
    // F1 step 6 (user 2026-12-02, answer 2, approved old -> new): 176 Manafe3_AttachedPlate sets -> 202 Manafe3_Plate sets
    const sets = [...L.values()].filter((v) => /^IFCPROPERTYSET\('[^']*',[^,]*,'Manafe3_Plate'/.test(v));
    const props = sets.map((v) => /\(([^()]*)\)\);$/.exec(v)[1].split(',').map((s) => L.get(s.trim().slice(1))));
    const roles = props.map((ps) => /^IFCPROPERTYSINGLEVALUE\('Role',\$,IFCLABEL\('(cleat|cap_plate|brace_clip)'\),\$\);?$/.exec(ps[0])?.[1] ?? null);
    const nd = props.filter((ps) => ps.length === 2 && /^IFCPROPERTYSINGLEVALUE\('Design',\$,IFCLABEL\('NOT DESIGNED'\),\$\);?$/.test(ps[1])).length;
    ok(sets.length === 330 && roles.filter((r) => r === 'cleat').length === 196 && roles.filter((r) => r === 'cap_plate').length === 6 && roles.filter((r) => r === 'brace_clip').length === 128
      && nd === 138 && props.every((ps) => ps.length <= 2), 'the marker: 330 sets, each one Role label (196 cleat, 6 cap_plate, 128 brace_clip), 138 with Design NOT DESIGNED, no reference to a member', [sets.length, nd, props[0]]);
  }

  // negative controls on a scratch copy of the text
  const plateIds = new Set();
  for (const ln of txt.split(/\r?\n/)) { const mm = /^#(\d+)=IFCPLATE\('[^']*',[^,]*,'([^']*)'/.exec(ln); if (mm && e.names.plates.has(mm[2])) plateIds.add(mm[1]); }
  const out = txt.split(/\r?\n/).map((ln) => (/^#\d+=IFCRELAGGREGATES\(/.test(ln) ? ln.replace(/\(([^()]*)\)\);$/, (all, list) => '(' + list.split(',').filter((s) => !plateIds.has(s.trim().slice(1))).join(',') + '));') : ln)).join('\n');
  const got2 = relation(out, e.names), r2 = await roundTrip(m, out);
  ok(!same(got2, e.want) && got2.size === 0, 'negative control: plates taken out of the relation → the direct read finds none', got2.size);
  ok(r2.attached === 0 && r2.wrong.length === 304, 'negative control: … and the round trip restores none (304 wrong)', [r2.attached, r2.wrong.length]);
  const r3 = await roundTrip(m, txt.replace(/Manafe3_Plate/g, 'Some_Other_Set'));
  ok(r3.attached === 0 && r3.wrong.length === 304, 'negative control: the marker taken away → the plates are read as the member\'s own and not restored', [r3.attached, r3.wrong.length]);
}

// ---- 3. an IFC exported before F1 ------------------------------------------------------------------------------------------------
// items 20 / 18 (2026-12-16): the fixtures' flange braces changed (seated, holes); with the old fixtures these were fe3932cc26328486 / 78ee4fa3120af220 / 04e6db5ac347a80d (the importer unchanged)
// N6 (2026-12-23): the braces cut back to their clips (piece_start, the frame-end hole) in the fixtures: re-measured; today's code on
// the 2026-12-16 fixtures still gives f5af58fc75c99d52 / a3f87c20674b838f / b5e82d6d7e90fa8d (checked 2026-12-23)
// item 24 (2026-12-23): apex re-measured (was a013d5eacefa1fde): its top gable row is 50 mm lower in the fixture; the other two unchanged
// item 19 (2026-12-23): the girts and the door framing trimmed in the fixtures; today's code on the fixtures before it still gives
// 2ab8fea86b4e7170 / 02b515c628dcd29d / cd69689a31447a92 (checked)
// item 14 (2026-12-23): the second purlin bolt at the wind columns (and the end rafters' braces and splice) in the fixtures; today's code on the fixtures
// before it still gives a28acbbe18344590 / 3cbf316281880416 / bf0f95a1db82ddb3 (checked)
const OLD_IMPORT = { 'building1.json': 'addb5804fa8c3ec1', 'building1-apex-result.json': 'e8d671fcf25a9a28', 'building1-post-beam.json': 'ef6b199c9782743c' };
for (const [name, file] of CASES) {
  const old = exportOf(model(fx(file), { preF1: true }).state);
  ok(!/Manafe3_(Plate|AttachedPlate)/.test(old), `${name}: the pre-F1 file has no marker`);
  const st = await importOf(old);
  ok(sha(JSON.stringify(st.members)) === OLD_IMPORT[file] && !st.members.some((x) => x.m3weldTo), `${name}: a pre-F1 file imports exactly as before (the old importer's members), no link`, sha(JSON.stringify(st.members)));
}

console.log(`test-manafe3-attach-ifc: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
