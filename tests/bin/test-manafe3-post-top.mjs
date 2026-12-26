#!/usr/bin/env node
/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * test-manafe3-post-top.mjs — item 14 (user 2026-11-26, built 2026-12-23): an end wall that is not expandable. The end rafter's bolted
 * column top in the model (app/manafe3/conn-parts.js, model.js m3pt, attach.js) on building1-post-beam, and the "expandable" default.
 * The connection rows below are set out by hand (engine/connections/post_top.py has its own tests, engine/tests/test_post_top.py):
 *   4 holes 18 in the cap WF2-CAP at -+50 across the rafter's web and -+45 up the slope from the cap's middle, and the same 4 in the
 *   rafter's bottom flange, 10 (= 10 / 2 + 10 / 2) higher along the slope's normal; 4 bolts M16 x 45.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = fs.existsSync(path.join(REPO, 'public_html')) ? path.join(REPO, 'public_html/assets/apps/detailcraft/dev') : path.join(REPO, '..', 'app');
const FIXD = fs.existsSync(path.join(REPO, 'fixtures')) ? path.join(REPO, 'fixtures/manafe3') : path.join(REPO, '..', 'fixtures/manafe3');
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
const { Model, emptyState, readModel } = await mod('model.js');
const { build } = await mod('build.js');
const B = await mod('manafe3/peb-building.js');
const CP = await mod('manafe3/conn-parts.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };

const RES = JSON.parse(fs.readFileSync(path.join(FIXD, 'building1-post-beam.json'), 'utf8'));
const model = new Model(emptyState('post top'));
model.change('b', (tx) => B.applyBuilding(tx, RES, { ...B.BUILDING_DEFAULTS, name: 'B1' }));
const by = (n) => model.state.members.find((m) => m.name === n);
const src = RES.members.find((m) => m.id === 'WF2-CAP');
const c = 1 / Math.sqrt(1.01), e = [0, c, 0.1 * c], n = [0, -0.1 * c, c], mid = [0, src.start[1], src.start[2]];
const at = (sx, se, h) => [0, 1, 2].map((k) => mid[k] + (k === 0 ? sx * 50 : 0) + se * 45 * e[k] + h * n[k]);
const four = [[-1, -1], [1, -1], [-1, 1], [1, 1]], J = 'WF2-T';
const result = {
  parts: [], welds: [], member_welds: [], cleat_welds: [],
  holes: four.flatMap(([a, b]) => [{ joint: J, kind: 'post_cap_hole', at: at(a, b, 0), axis: n, d: 18 }, { joint: J, kind: 'post_flange_hole', at: at(a, b, 10), axis: n, d: 18 }]),
  bolts: four.map(([a, b]) => ({ joint: J, d: 16, length: 45, grade: '8.8', at: at(a, b, -5), axis: n })),
  wc_tops: { columns: [], posts: [{ joint: J, wind_column: 'WF2', rafter: 'EFRA', cap_id: 'WF2-CAP' }] },
};
const before = JSON.stringify([model.state.members, model.state.bolts]);
const nd = () => build(model.state).byId.get(by('WF2-CAP').id).m3nd;
ok(nd() === true, 'before: the cap plate is NOT DESIGNED');
let out;
model.change('conn', (tx) => { out = CP.applyConnections(tx, result, 'B1'); });
ok(out.posts === 1 && out.holes === 8 && out.bolts === 4 && !out.missing.length, 'one post top: 8 holes, 4 bolts, nothing missing', out);
ok(by('WF2-CAP').m3pt === true && !nd() && build(model.state).byId.get(by('WF1-CAP').id).m3nd === true, 'its cap plate is designed; WF1\'s, with no result, still is not');

// the holes of the BUILT parts, in the world: each cap hole and its flange hole are one bolt line, 10 apart, where the hand set-out puts them
const built = build(model.state), world = (p, h) => [0, 1, 2].map((k) => p.frame.o[k] + p.frame.x[k] * h.x + p.frame.u[k] * h.y);
const off = (P, Q) => { const d = P.map((v, k) => v - Q[k]), a = d.reduce((s, v, k) => s + v * n[k], 0); return Math.hypot(...d.map((v, k) => v - a * n[k])); };
const cap = built.byId.get(by('WF2-CAP').id), fl = built.parts.filter((p) => p.member === by('EFRA').id && (p.holes || []).some((h) => h.d === 18));
ok(cap.holes.length === 4 && fl.length === 1 && fl[0].holes.filter((h) => h.d === 18).length === 4, '4 holes in the cap and 4 in ONE flange plate of the end rafter', [cap.holes.length, fl.map((p) => p.id)]);
for (const [name, p] of [['cap', cap], ['rafter flange', fl[0]]]) {
  const worst = Math.max(...four.map(([a, b]) => Math.min(...p.holes.filter((h) => h.d === 18).map((h) => off(world(p, h), at(a, b, 0))))));
  ok(worst < 0.05, `${name}: each hole on its bolt line within 0.05 mm`, worst);
}
ok(/b/.test(String(fl[0].id)) && fl[0].frame.o[2] < by('EFRA').start[2] - 200, 'the plate with the holes is the BOTTOM flange', fl[0].frame.o);

const back = readModel(model.toJSON());
ok(!back.warnings.length && back.state.members.find((m) => m.name === 'WF2-CAP').m3pt === true, 'save and open keep the flag', back.warnings);
ok(!JSON.stringify(CP.designView(model.state, 'B1').find?.((m) => m.name === 'WF2-CAP') ?? {}).includes('m3pt'), 'the design view does not see the added parts');
model.change('remove', (tx) => CP.removeConnectionParts(tx, 'B1'));
ok(JSON.stringify([model.state.members, model.state.bolts]) === before && nd() === true, 'removing the connection parts leaves the model as it was, the cap NOT DESIGNED again');
// NEGATIVE CONTROL: a rafter the model does not have is reported, nothing is drilled
model.change('bad', (tx) => { out = CP.applyConnections(tx, { ...result, bolts: [], wc_tops: { columns: [], posts: [{ ...result.wc_tops.posts[0], rafter: 'nope' }] } }, 'B1'); });
ok(out.missing.includes('nope') && !out.posts && !out.holes && !by('WF2-CAP').m3pt, 'NEGATIVE CONTROL: no such rafter: missing, no holes', out);

// the ridge column's bolted top (2026-12-23), set out by hand: end plate PL15x250x495 of EFRB, apex 7200 → its lower edge 6705; the column
// (outside x -125, 316 deep: its web's middle at x 33) stops at 6685; the clip PL10x150x100 hangs 6705 … 6605 beside the 6 web
// (y 12000 + 3 + 5); 2 M16 at 70, z 6645
const own = { material: 'S355', status: 'DESIGNED', not_for_issue: true, length_dir: [0, 0, -1] }, xs = [33 - 35, 33 + 35], R = 'WF3-T', L0 = 6763.835;
const ridge = {
  parts: [
    { ...own, id: 'EP', kind: 'end_plate', joint: 'EF-R', host_id: 'EFRB', profile: 'PL15x250', t: 15, width: 250, length: 495, centre: [0, 12007.5, 6952.5], width_dir: [-1, 0, 0], thickness_dir: [0, -1, 0] },
    { ...own, id: 'CL', kind: 'wc_clip', joint: R, host_id: 'EFRA', weld_to: 'EP', profile: 'PL10x150', t: 10, width: 150, length: 100, centre: [33, 12008, 6655], width_dir: [1, 0, 0], thickness_dir: [0, 1, 0], bolted: true }],
  welds: [], member_welds: [], cleat_welds: [],
  holes: xs.flatMap((x) => [{ kind: 'wc_top_hole', host_id: 'WF3', joint: R, at: [x, 12000, 6645], axis: [0, 1, 0], d: 18 }, { kind: 'wc_clip_hole', plate: 'CL', joint: R, at: [x, 12008, 6645], axis: [0, 1, 0], d: 18 }]),
  bolts: xs.map((x) => ({ joint: R, d: 16, length: 40, grade: '8.8', at: [x, 12013, 6645], axis: [0, -1, 0] })),
  wc_tops: { columns: [{ host_id: 'WF3', cap_id: 'WF3-CAP', bolted: true, trim_end: L0 - 6685 }], posts: [] },
};
const was = JSON.stringify([model.state.members, model.state.bolts]);
model.change('ridge', (tx) => { out = CP.applyConnections(tx, ridge, 'B1'); });
const B2 = build(model.state), web = B2.byId.get(by('WF3').id + '.s1.web'), clip = B2.parts.find((p) => p.m3role === 'wc_clip' || model.state.members.find((m) => m.id === p.id)?.m3role === 'wc_clip');
ok(out.bolts === 2 && !out.missing.length && web && clip, 'the ridge column top is applied', out);
// (a built-up web's hole y is from the web's middle, along the plate frame's v)
const webW = (p, h) => [0, 1, 2].map((k) => p.frame.o[k] + p.frame.x[k] * h.x + p.frame.v[k] * ((p.profile.vmin + p.profile.vmax) / 2 + h.y));
const holesAt = (p, to = world) => (p.holes || []).filter((h) => h.d === 18).map((h) => to(p, h)).filter((q) => Math.abs(q[2] - 6645) < 0.05).map((q) => Math.round(q[0])).sort((a, b) => a - b);
ok(JSON.stringify([holesAt(web, webW), holesAt(clip)]) === '[[-2,68],[-2,68]]', 'two holes in the column web and two in the clip, on the same bolts', [web.holes, clip.holes]);
ok(Math.abs(Math.max(...B2.parts.filter((p) => p.member === by('WF3').id).flatMap((p) => [p.frame.o[2], p.frame.o[2] + p.frame.x[2] * p.length])) - 6685) < 0.01, 'the column stops at 6685, 20 under the end plate');
ok(!web.m3wct && !clip.m3wct, 'no sliding-top note: it is bolted');
model.change('slide', (tx) => tx.updateMember(by('WF3').id, { m3pt: false }));
ok(build(model.state).byId.get(web.id).m3wct === true, 'NEGATIVE CONTROL: without the bolted flag the note is back');
model.change('remove 2', (tx) => { tx.updateMember(by('WF3').id, { m3pt: true }); CP.removeConnectionParts(tx, 'B1'); });
ok(JSON.stringify([model.state.members, model.state.bolts]) === was, 'removing it leaves the model as it was');
const W = await mod('manafe3/bu-sheet.js'), box = (id, a, b) => ({ part: { id, profile: { t: 10 } }, pts: [...Array(4).fill([5, 0, a]), ...Array(4).fill([5, 0, b])] });
const cjp = { where: 'clip to the lower edge of the ridge end plate', between: ['EP', 'CL'] };
ok(W.weldPlace(cjp, box('EP', -100, 300), [0, 300], 'end')?.[1] === -100 && W.weldPlace(cjp, box('CL', -200, -100), [0, 300], 'end')?.[1] === -100, 'the clip\'s CJP arrow: the end plate\'s lower edge = the clip\'s upper edge');

// "expandable" (user 2026-11-26): default NO on both walls = the end rafter on wind columns
ok(B.BUILDING_DEFAULTS.end_first === 'rafter' && B.BUILDING_DEFAULTS.end_last === 'rafter', 'a new building: both end walls not expandable');
ok(B.buildingRequest({ ...B.BUILDING_DEFAULTS, end_first: 'frame' }).end_first === 'frame', 'expandable: the rigid end frame is asked for');

console.log(`\ntest-manafe3-post-top: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
