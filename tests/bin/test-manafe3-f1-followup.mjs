#!/usr/bin/env node
/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * F1 follow-up (user browser test 2026-12-02, decisions 2026-12-03). Run by npm test.
 *
 * 1. Assembly sheets carry their parts' F1 flags (app/manafe3/f1-outputs.js f1AsmNotes, hooked in drawings.js):
 *    - building1 / apex / post-and-beam: A-P1 and A-P2 (the NOT ATTACHED cleats) say "<mark>: NOT ATTACHED - needs detail
 *      (item 28)"; every other sheet of the set is byte for byte as before (hashes measured at dfb23efd, before the change:
 *      D:\Manafe3-pending\f1-followup\old.json); no other sheet says NOT ATTACHED or NOT DESIGNED.
 *    - a cap plate and a long cleat made loose (their link cleared) get sheets that say NOT ATTACHED and NOT DESIGNED.
 *    Negative control: A-P1 drawn with its parts' flags cleared is exactly the sheet before the change (old hash), so the
 *    note is the only change and it comes from the flag.
 * 2. Building… on an untouched File > New starter (grids 1-2-3, A-B at 6 m; levels at 0 and 4 000), 'merge' (building1):
 *    lettered grids A@0 B@6000 B'@24000 → A@0 B@24000; levels Level 1, Level 2@4000, Eave → Level 1, Eave; numbered grids
 *    1-5 as before; the drawing set has one elevation sheet and one plan sheet fewer.
 *    Negative controls: the starter with grid B moved (7 000) or with a member in it merges as before (B kept, B' added,
 *    Level 2 kept); 'none' leaves the starter's grids.
 * 3. Select assembly (app/manafe3/select-assembly.js): column F2-CA selects itself and its 4 attached cleats = the BOM row
 *    of its assembly C7 (c3, p3 × 4, p13, p12: the column's web and flanges are one member, the 4 p3 cleats four more) —
 *    5 members; Shift adds them to the selection. Negative control: a loose cleat (P2) selects only itself; a member of
 *    another column of the same mark C7 is not taken (the assembly, not the mark).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(REPO, 'public_html/assets/apps/detailcraft/dev');
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await mod('i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const B = await mod('manafe3/peb-building.js');
const { Model, emptyState, starterState } = await mod('model.js');
const { build } = await mod('build.js');
const { markParts } = await mod('marks.js');
const Dw = await mod('drawings.js');
const SA = await mod('manafe3/select-assembly.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
const section = (s) => console.log('\n' + s);
const fx = (n) => JSON.parse(fs.readFileSync(path.join(REPO, 'fixtures/manafe3', n), 'utf8'));
const sha = (s, n = 12) => crypto.createHash('sha256').update(s).digest('hex').slice(0, n);
const texts = (sh) => sh.items.filter((i) => i.k === 'text').map((i) => String(i.s));
function make(name, st = emptyState('t'), opts = {}) { const m = new Model(st); let out; m.change('PEB building', (tx) => { out = B.applyBuilding(tx, fx(name), { ...B.BUILDING_DEFAULTS }, opts); }); return { m, out }; }

// ---- 1. assembly sheets --------------------------------------------------------------------------------------------------------------
section('1. NOT ATTACHED / NOT DESIGNED on assembly sheets');
// before the change (dfb23efd, English strings loaded): the other sheets' combined hash, A-P1, A-P2, and the part marks of the loose cleats.
// Items 20 / 18 (2026-12-16) changed the fixtures' braces and secondaries (more part marks, so more sheets): re-measured on the new
// fixtures with today's code and the F1 flags cleared (A-P1 / A-P2) — on the OLD fixtures today's code still gave the dfb23efd values
// (d7943795b0c3e805 / 74d6d0582eeb / 395fcf7a0df1; 39d7f2cecb23d33b / af5cd5f5e042 / ec3352f07194; 0f86a6af3e21093f / 9462530ad531 /
// b52660e3f5ec), checked 2026-12-16 before this change; so the flag note is still the only F1 change.
// 2026-12-23: the flange-brace M12 bolts are in the model now (bolt_length in the fixtures): re-measured again; with the fixtures'
// bolt_length taken out the 2026-12-16 values below still hold (checked 2026-12-23), so the bolts are the only change. Was:
// 57c48c04b71f58e5 / 76a040ffcd36; 5e73b76cf19d0860 / 2988be25c6f1; 86ec7f2fb06c43a4 / 7d67d9959de5.
// N6 (2026-12-23): the flange-brace clips (3 new part marks first, so the loose cleats' marks move p2 / p4 -> p5 / p7 and
// p1 / p3 -> p4 / p6; 6 to 7 more sheets): re-measured. Was [66, 5f4f87f0712eb643] / 03a9cee2bac6; [64, 0a2fbb397f00baf8] /
// a45e442ad6ea; [66, 975c3824f3c58dd4] / a2d567cad2eb (the fixtures of the bolts step: those values hold on them).
const OLD = {
  // 2026-12-26: the holes in a lipped C's web are drawn on the web, not in the middle of the flange: the six eave-strut sheets of each building only, every
  // figure on them unchanged, all other sheets identical (compared sheet by sheet with e58fd923). rest was 0f7b6d68727aa600, 894d46e288c23ed8, 13c86054079245b4
  // item 14 (2026-12-23): the second purlin bolt, the end rafters' braces and splice in the fixtures, and "expandable" default NO in the stored form (the model ref
  // in every title block). On the fixtures before it, with the form's end walls set to 'frame', today's code still gives rest / P1: 9750ece518c627d9 /
  // 4d70ecaa5fc5, 6c8b529eab6e32c8 / bd5924ca7766, 73b9bdd344b5facd / aee34091be3a (checked)
  // item 19 (2026-12-23): the girts and the door framing trimmed in the fixtures; today's code on the fixtures before it still gives rest / P1:
  // 226958eae1f2abda / e3f4840a9323, 4ca781c44f35404a / 644ba5029eb4, c2256c8274c7ef10 / 246ef67224d2 (checked)
  // F3 (2026-12-23): the first GA sheet's NOT DRAWN note says "make the connection parts first" (the only text changed on building1, checked):
  // rest was 19e94dc8e884805f, 49710afa2167f636, 209357bc01ee3ea1
  // item 24 (2026-12-23): the engine input has a new key (gable_top_row_clear), so the "Model ref" number in every title block is new; with
  // that number masked all 74 building1 sheets are identical to 982cdd5c (checked). apex: the lowered top gable row too. Was, rest / P1:
  // 72796fb72b8b9db9 / cff4ca454dc7, c854b4e4eeab9e89 / 880d426d0d43, 7a6ca9016c00621f / 9c24faa9325a
  // DetailCraft 0.16.0 merge (2026-12-23): upstream's assembly-sheet changes (plate marks and weld symbols kept readable, notes
  // clear of the title block, paint surface in the part list) re-measured rest / P1: ea823e435707da0e / a080ab38310b,
  // 99be2bcb0770bb96 / 4315b67107fb, 8294e3948f9d5b80 / 349ae91cba4b before (pre-merge code d736ca2a gives those, checked)
  // DetailCraft 0.17.0 merge (2026-12-28): 5 sheets of field connection details join each set, dimension rows and the 3D view of the assembly sheets are
  // upstream's new ones (docs/reports/detailcraft-0.17.md). Was, rest / P1: 76 4b5ae89b16afb82b / 8072d271db9f, 75 601b61910b107baa / 855aaf46d744,
  // 78 683c5e18bc23de69 / 9802aa36a3ae
  'building1.json': { rest: [81, '8fbf1d9aefaa20c6'], P1: '4eeb16edc677', P2: 'a9a6d54e376c', marks: ['p5', 'p7'] },
  'building1-apex-result.json': { rest: [80, '6fb20728f63f8921'], P1: '6ecab3d3b5df', P2: '6555598eb1f2', marks: ['p4', 'p6'] },
  'building1-post-beam.json': { rest: [83, '2bcd98ad61901d53'], P1: 'a2caf95bcd20', P2: 'eb43399d7779', marks: ['p4', 'p6'] },
};
const NA = 'NOT ATTACHED - needs detail (item 28)';
for (const [name, o] of Object.entries(OLD)) {
  const { m } = make(name);
  const s = m.state, b = build(s), k = markParts(b);
  const set = Dw.drawingSet(s, b, k, {});
  const h = Object.fromEntries(set.sheets.map((sh) => [sh.id, sha(JSON.stringify(sh.items))]));
  const rest = Object.entries(h).filter(([id]) => id !== 'assembly:P1' && id !== 'assembly:P2').sort((x, y) => (x[0] < y[0] ? -1 : 1));
  ok(rest.length === o.rest[0] && sha(JSON.stringify(rest), 16) === o.rest[1], `${name}: the other ${o.rest[0]} sheets are byte for byte as before`, [rest.length, sha(JSON.stringify(rest), 16)]);
  const p1 = set.sheets.find((x) => x.id === 'assembly:P1'), p2 = set.sheets.find((x) => x.id === 'assembly:P2');
  ok(texts(p1).includes(`${o.marks[0]}: ${NA}`) && texts(p2).includes(`${o.marks[1]}: ${NA}`), `${name}: A-P1 "${o.marks[0]}: NOT ATTACHED …", A-P2 "${o.marks[1]}: NOT ATTACHED …"`, [texts(p1).filter((x) => /NOT/.test(x)), texts(p2).filter((x) => /NOT/.test(x))]);
  ok(h['assembly:P1'] !== o.P1 && h['assembly:P2'] !== o.P2, `${name}: A-P1 and A-P2 changed`);
  const flagged = set.sheets.filter((sh) => texts(sh).some((x) => /NOT ATTACHED|NOT DESIGNED/.test(x)) && sh.kind === 'assembly').map((sh) => sh.id);
  ok(JSON.stringify(flagged) === JSON.stringify(['assembly:P1', 'assembly:P2']), `${name}: no other assembly sheet says NOT ATTACHED / NOT DESIGNED`, flagged);
  // negative control: the flags cleared → A-P1 is the sheet before the change
  for (const p of b.parts) delete p.m3na;
  const p1x = Dw.drawingSet(s, b, k, {}).sheets.find((x) => x.id === 'assembly:P1');
  ok(sha(JSON.stringify(p1x.items)) === o.P1, `negative control ${name}: A-P1 with the flags cleared = the sheet before the change`, sha(JSON.stringify(p1x.items)));
}
{
  // a cap plate and a long cleat made loose: their own sheets say NOT ATTACHED and NOT DESIGNED
  const { m } = make('building1.json');
  const cap = m.state.members.find((x) => x.m3role === 'cap_plate'), long = m.state.members.find((x) => x.m3role === 'cleat' && x.m3nd);
  m.change('loose', (tx) => { tx.updateMember(cap.id, { m3weldTo: null }); tx.updateMember(long.id, { m3weldTo: null }); });
  const s = m.state, b = build(s), k = markParts(b);
  const set = Dw.drawingSet(s, b, k, {});
  const of = (id) => set.sheets.find((sh) => sh.id === 'assembly:' + k.asmMark.get(k.asmOf.get(id)));
  const cs = of(cap.id), ls = of(long.id), cm = k.partMark.get(cap.id), lm = k.partMark.get(long.id);
  ok(cs && texts(cs).includes(`${cm}: ${NA}`) && texts(cs).includes(`${cm}: cap plate, NOT DESIGNED`), `a loose cap plate's sheet: "${cm}: NOT ATTACHED …" and "${cm}: cap plate, NOT DESIGNED"`, cs && texts(cs).filter((x) => /NOT/.test(x)));
  ok(ls && texts(ls).includes(`${lm}: ${NA}`) && texts(ls).includes(`${lm}: long cleat, NOT DESIGNED; check NOT EVALUATED (item 22)`), `a loose long cleat's sheet: NOT ATTACHED and "long cleat, NOT DESIGNED"`, ls && texts(ls).filter((x) => /NOT/.test(x)));
}

// ---- 2. the File > New starter ---------------------------------------------------------------------------------------------------------
section('2. Building… on an untouched File > New model');
{
  const g = (st, a) => st.grids[a].map((x) => x.label + '@' + x.at).join(' ');
  const lv = (st) => st.levels.map((l) => l.name + '@' + l.z).join(', ');
  ok(B.isUntouchedStarter(starterState()) && !B.isUntouchedStarter(emptyState('t')), 'the starter is recognised; an empty model is not');
  const { m, out } = make('building1.json', starterState(), { grids: 'merge' });
  ok(g(m.state, 'y') === 'A@0 B@24000', "lettered grids: A@0 B@6000 B'@24000 → A@0 B@24000", g(m.state, 'y'));
  ok(g(m.state, 'x') === '1@0 2@6000 3@12000 4@18000 5@24000', 'numbered grids 1-5 as before', g(m.state, 'x'));
  ok(lv(m.state) === 'Level 1@0, Eave@6000', 'levels: Level 1, Level 2@4000, Eave → Level 1, Eave', lv(m.state));
  ok(out.starter === true && out.gridsAdded === 7, 'the result says so (starter, 7 grid lines)', [out.starter, out.gridsAdded]);
  const old = make('building1.json', (() => { const s = starterState(); s.grids.y[1].at = 7000; return s; })(), { grids: 'merge' });
  const st = old.m.state, b1 = build(st), k1 = markParts(b1), s1 = Dw.drawingSet(st, b1, k1, {});
  const b2 = build(m.state), k2 = markParts(b2), s2 = Dw.drawingSet(m.state, b2, k2, {});
  const n = (set, kind) => set.sheets.filter((x) => x.kind === kind).length;
  ok(g(st, 'y') === "A@0 B@7000 B'@24000" && lv(st) === 'Level 1@0, Level 2@4000, Eave@6000' && !old.out.starter, "negative control: grid B moved to 7 000 → merged as before (B kept, B' added, Level 2 kept)", [g(st, 'y'), lv(st)]);
  ok(n(s2, 'elevation') === n(s1, 'elevation') - 1 && n(s2, 'plan') === n(s1, 'plan') - 1, 'one elevation sheet and one plan sheet fewer than a merge', [n(s1, 'elevation'), n(s2, 'elevation'), n(s1, 'plan'), n(s2, 'plan')]);
  const withMember = starterState(); const mm = new Model(withMember);
  mm.change('a beam', (tx) => tx.addMember({ type: 'beam', profile: 'W12x50', start: [0, 0, 4000], end: [6000, 0, 4000] }));
  ok(!B.isUntouchedStarter(mm.state), 'negative control: a starter with a member in it is not untouched');
  let o3; mm.change('PEB building', (tx) => { o3 = B.applyBuilding(tx, fx('building1.json'), { ...B.BUILDING_DEFAULTS }, { grids: 'merge' }); });
  ok(g(mm.state, 'y') === "A@0 B@6000 B'@24000" && !o3.starter, 'and merges as before', g(mm.state, 'y'));
  const none = make('building1.json', starterState(), { grids: 'none' });
  ok(g(none.m.state, 'y') === 'A@0 B@6000' && !none.out.starter, "'none' leaves the starter's grids", g(none.m.state, 'y'));
}

// ---- 3. Select assembly ----------------------------------------------------------------------------------------------------------------
section('3. Select assembly');
{
  const { m } = make('building1.json');
  const s = m.state, b = build(s), k = markParts(b);
  const mem = new Map(s.members.map((x) => [x.id, x]));
  const col = s.members.find((x) => x.name === 'F2-CA');
  const ids = SA.assemblyMembers(b, k, col.id);
  const mark = SA.assemblyMark(b, k, col.id), row = k.assemblies.find((a) => a.mark === mark);
  // the BOM row: its parts' members — the column (its web and flanges) and one member per cleat
  const bomCleats = row.members.filter((pm) => s.members.some((x) => x.m3role === 'cleat' && k.partMark.get(x.id) === pm)).length;
  // N6 (2026-12-23): + its 4 flange-brace clips (p1); the cleat mark p3 -> p6, flanges p13 / p12 -> p16 / p15
  ok(mark === 'C7' && JSON.stringify(row.members) === JSON.stringify(['c3', 'p6', 'p6', 'p6', 'p6', 'p1', 'p1', 'p1', 'p1', 'p16', 'p15']) && bomCleats === 4, 'F2-CA: assembly C7, BOM row c3 + p6 × 4 + p1 × 4 (clips) + p16 + p15 (4 cleats)', [mark, row.members, bomCleats]);
  const roles = ids.map((id) => mem.get(id).m3role).sort();
  ok(ids.length === 1 + bomCleats + 4 && ids.includes(col.id) && JSON.stringify(roles) === JSON.stringify(['brace_clip', 'brace_clip', 'brace_clip', 'brace_clip', 'cleat', 'cleat', 'cleat', 'cleat', 'column']), 'Select assembly on F2-CA: itself + its 4 attached cleats + 4 clips = 9 members', roles);
  ok(ids.every((id) => mem.get(id).m3role === 'column' || mem.get(id).m3weldTo === col.id), 'every cleat taken is welded to F2-CA (m3weldTo)');
  const cur = [{ kind: 'member', id: 'x1' }];
  const r1 = SA.assemblyRefs(b, k, cur, { kind: 'member', id: col.id }, false), r2 = SA.assemblyRefs(b, k, cur, { kind: 'member', id: col.id }, true);
  ok(r1.length === 9 && r1[0].id === col.id && r2.length === 10 && r2[0].id === 'x1', 'the selection: the assembly (9), or with Shift the current selection + the assembly (10)', [r1.length, r2.length]);
  // negative controls
  const loose = s.members.find((x) => x.m3role === 'cleat' && b.byId.get(x.id)?.m3na);
  ok(JSON.stringify(SA.assemblyMembers(b, k, loose.id)) === JSON.stringify([loose.id]), `negative control: a loose cleat (${loose.name}, ${SA.assemblyMark(b, k, loose.id)}) selects only itself`);
  const other = s.members.find((x) => x.name === 'F3-CA');
  ok(SA.assemblyMark(b, k, other.id) === 'C7' && !ids.includes(other.id) && SA.assemblyMembers(b, k, other.id).every((id) => !ids.includes(id)), 'negative control: F3-CA has the same mark C7 but is not taken (the assembly, not the mark)');
  ok(SA.assemblyRefs(b, k, [], { kind: 'conn', id: 'c1' }) === null && SA.assemblyRefs(b, k, [], null) === null, 'negative control: nothing for a connection or no selection');
}

console.log(`\ntest-manafe3-f1-followup: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
