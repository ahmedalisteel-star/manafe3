#!/usr/bin/env node
/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * Completing an imported building for the shop (app/manafe3/complete.js, complete-find.js, complete-sheet.js), on a small model made here (no client data).
 * The engine's answer is written in this file; engine/tests/test_complete.py tests the engine. Record: docs/reports/ifc-complete.md.
 *
 *  1. finders: each fault made here is found, and a sound neighbour is not (negative controls)
 *  2. applyCompletion: joint, bolt row and brace moved by the hand-worked amounts; welds; one undo step; no second run
 *  3. proposals stay out of the model until a named engineer approves them; then the parts are in, with no clash
 *  3b. a bracing plate over an anchor rod is found, moved up only as a proposal, and clear after approval; one 90 higher is left alone (negative control)
 *  4. sheets say what was assumed; the same building without completion has none of it (negative control)
 *  5. save and open keep it; a spoiled record is cleaned
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(REPO, 'public_html/assets/apps/detailcraft/dev');
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await mod('i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Model } = await mod('model.js');
const { build } = await mod('build.js');
const { markParts } = await mod('marks.js');
const { drawingSet } = await mod('drawings.js');
const { clashCheck } = await mod('clash.js');
const { plateFromWorld } = await mod('plate.js');
const F = await mod('manafe3/complete-find.js');
const C = await mod('manafe3/complete.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const near = (a, b, tol = 0.01) => Math.abs(a - b) <= tol;
const refuses = (fn) => { try { fn(); return false; } catch { return true; } };

// ---- the model ----
const G = 'A572 Gr50', A325 = { grade: 'A325 (Group A)', nw: '1 Heavy hex nut ASTM A563M + 1 Washer' };
const m = new Model(), id = {};
m.change('make', (tx) => {
  const plate = (key, s, e, w, t, rotation, host, welds, holes = [], more = {}) => { id[key] = tx.addMember({ type: 'plate', profile: `PL${t}x${w}`, material: G, start: s, end: e, rotation, position: 'middle', name: key, m3ifc: true, ...(host ? { m3weldTo: id[host] } : {}), ...(welds ? { m3fwelds: welds } : {}), ...more }); for (const h of holes) tx.addHole(id[key], { face: 'plate', d: 18, y: 0, ...h }); };
  // an upright plate at x, 200 wide, from z 700 up to z1, with the bolt's hole at z 970
  const flat = (key, x, z1) => { const p = plateFromWorld({ loops3: [[[x, -100, 700], [x, 100, 700], [x, 100, z1], [x, -100, z1]]], normal: [1, 0, 0], thickness: 10, holes: [{ at: [x, 0, 970], d: 26 }] }); id[key] = tx.addMember({ type: 'plate', profile: `PL10x${p.w}`, material: G, start: p.start, end: p.end, rotation: p.rotation, position: 'middle', name: key }); for (const h of p.holes) tx.addHole(id[key], h); };
  // a built-up column read from a file, no web weld in it
  id.col = tx.addMember({ type: 'column', profile: 'BU', material: G, start: [0, 0, 0], end: [0, 0, 5000], rotation: 0, position: 'middle', name: 'Column', bu: { fileSizes: true, segments: [{ length: 5000, hwStart: 400, hwEnd: 400, tw: 6, top: { b: 200, t: 10 }, bot: { b: 200, t: 10 }, grade: G }] } });
  // girts end to end at x = 9000: one hole 2 from the joint, the other 45
  const girt = (key, x0, x1, hs, z) => { id[key] = tx.addMember({ type: 'brace', profile: 'Z200x65x20x2', material: G, start: [x0, 9000, z], end: [x1, 9000, z], rotation: 90, position: 'middle', name: key }); for (const x of hs) tx.addHole(id[key], { face: 'top', x, y: 0, d: 14 }); };
  girt('girtA', 6000, 9000, [45, 2998], 2000); girt('girtB', 9000, 12000, [45, 2955], 2000);
  girt('goodA', 6000, 9000, [45, 2955], 3000); girt('goodB', 9000, 12000, [45, 2955], 3000);
  // two bolted plates and a third one welded across beside the bolt: its underside is 30 from the bolt, its weld 8
  flat('hang', 20000, 1000);  flat('pair', 20010, 995);
  plate('cap', [19900, 0, 1005], [20100, 0, 1005], 200, 10, 0, 'hang', [{ s: 8, b: true, n: 'to the plate' }]);
  tx.addBolt({ d: 24, length: 60, kind: 'BOLT', head: [19995, 0, 970], axis: [1, 0, 0], joint: 'K1', ...A325 });
});
const at = (key) => m.state.members.find((q) => q.id === id[key]);
const look = () => { const b = build(m.state), st = F.stacks(m.state, b); return { b, st, hw: F.hardwareClashes(m.state, b, st), short: F.shortEnds(m.state, b), clashes: clashCheck(m.state, b, { tol: 1 }).clashes.length }; };

// ---- 1. finders ----
const L0 = look();
// 0.17 also checks the edge distances of loose bolts (bolt-limits.js): the M24 hole is 995 - 970 = 25 from the plate's edge, AISC 360-22 Table J3.4M asks 30
ok(L0.b.problems.length === 1 && /25 mm from an edge, under the minimum 30 mm.*J3\.4M/.test(L0.b.problems[0].text) && L0.clashes === 0, '1: the model is sound to start with, but for the short edge of its M24 bolt', [L0.b.problems, L0.clashes]);
ok(L0.st.length === 1 && L0.st[0].plies.length === 2, '1: the bolt goes through its two plates', L0.st.map((q) => q.plies.length));
ok(L0.hw.map((q) => q.side).sort().join() === 'head,nut' && L0.hw.every((q) => q.weld && q.part.member === id.cap), '1: the head and the nut stand on the weld of the cap (23.67 + 8 > 30)', L0.hw.map((q) => [q.side, q.weld, q.part.name]));
ok(L0.short.length === 1 && L0.short[0].member.id === id.girtA && L0.short[0].end === 'end' && near(L0.short[0].e, 2), '1: one hole too near its end; the sound pair is not named', L0.short.map((q) => [q.member.name, q.end, q.e]));

// ---- 2. apply ----
const ask = C.completeFacts(m.state, L0.b);
ok(ask.body.web_flange.length === 1 && ask.body.web_flange[0].tw === 6 && ask.body.web_flange[0].tf === 10, '2: the web weld is asked for', ask.body.web_flange);
const REF = 'AISC 360-16 J2.4', answer = { web_flange: [{ key: id.col, status: 'ASSUMED', leg: 5, cjp: false, ref: REF }], plate_welds: [], rod_ends: [], flange_braces: [], bolted_flanges: [] };
ok(L0.b.welds.filter((w) => w.unknown).length === 2, '2: before, the two flange welds are not given');
const text0 = JSON.stringify(m.state), W0 = L0.b.parts.reduce((a, p) => a + p.weight, 0);
m.change('Complete', (tx) => C.applyCompletion(tx, ask, answer));
const L1 = look(), c = m.state.m3complete, item = (k) => c.items.find((i) => i.kind === k);
ok(L1.hw.length === 0 && L1.short.length === 0 && L1.clashes === 0 && L1.b.problems.length === 0 && L1.st[0].plies.length === 2, '2: nothing left to find', [L1.hw.length, L1.short.length, L1.clashes, L1.b.problems]);
ok(near(at('girtA').end[0], 9021.5) && near(at('girtB').start[0], 9021.5), '2: the joint is midway between the holes: (45 - 2) / 2 = 21.5', [at('girtA').end, at('girtB').start]);
ok(near(at('girtA').holes[1].x, 2998) && at('girtB').holes.some((h) => near(h.x, 23.5)) && at('girtB').holes.some((h) => near(h.x, 2933.5)), '2: the holes stay where they are in the building', at('girtB').holes);
ok(near(at('goodA').end[0], 9000) && near(at('goodB').start[0], 9000), '2: the sound joint is not touched');
ok(near(m.state.bolts[0].head[2], 965), '2: the bolt is 5 lower (35 >= 23.67 + 8)', m.state.bolts[0].head);
ok(near(L1.b.parts.reduce((a, p) => a + p.weight, 0), W0, 0.01), '2: no steel added or lost');
const webW = L1.b.welds.filter((w) => w.where === 'flange to web');
ok(webW.length === 2 && webW.every((w) => w.size === 5 && w.both && w.status === 'ASSUMED by Manafe3') && !L1.b.welds.some((w) => w.unknown), '2: both flanges have the assumed weld', webW);
ok(c.items.length === 3 && c.items.every((i, k) => i.id === 'A' + (k + 1) && i.ref && i.members.length) && item('joint').members.length === 2 && item('row'), '2: every change is listed with a reference and its pieces', c.items);
ok(refuses(() => m.change('again', (tx) => C.applyCompletion(tx, ask, answer))), '2: no second run');
m.undo(); ok(JSON.stringify(m.state) === text0, '2: one undo brings the file back'); m.redo();
{ // an answer that is not evaluated changes nothing and becomes a question (negative control)
  const n = new Model(); n.load ? n.load(JSON.parse(text0)) : (n.state = JSON.parse(text0));
  n.change('c', (tx) => C.applyCompletion(tx, ask, { web_flange: [{ key: id.col, status: 'NOT EVALUATED', why: 'grade not known' }] }));
  ok(!n.state.members.some((q) => q.m3wf) && n.state.m3complete.questions.some((q) => /grade not known/.test(q.text)) && build(n.state).welds.filter((w) => w.unknown).length === 2, '2: no size without an answer', n.state.m3complete.questions);
}

// ---- 3. a brace with one end not made ----
const r = new Model();
r.change('make', (tx) => {
  id.beam = tx.addMember({ type: 'beam', profile: 'IPE300', material: G, start: [0, 0, 4000], end: [0, 6000, 4000], rotation: 0, position: 'middle', name: 'Joist' });
  id.post = tx.addMember({ type: 'column', profile: 'HEA200', material: G, start: [0, 6200, 0], end: [0, 6200, 7000], rotation: 0, position: 'middle', name: 'Post' });
  const s = [10, 600, 4162], e = [10, 5600, 5828.667];   // slope 1 in 3, stops 12 above the top flange (4150)
  id.rod = tx.addMember({ type: 'brace', profile: 'RD20', material: 'ASTM A36M', start: s, end: e, rotation: 0, position: 'middle', name: 'Bracing' });
  const L = Math.hypot(5000, 1666.667), d = [0, 5000 / L, 1666.667 / L], p = (t, x) => [x, e[1] + d[1] * t, e[2] + d[2] * t];
  id.tongue = tx.addMember({ type: 'plate', profile: 'PL10x64', material: G, start: p(-100, 25), end: p(155, 25), rotation: 0, position: 'middle', name: 'TONGUE PLATE', m3ifc: true, m3fwelds: [{ s: 6, b: true, n: 'rod on the tongue' }] });
  id.gus = tx.addMember({ type: 'plate', profile: 'PL10x90', material: G, start: p(20, 35), end: p(400, 35), rotation: 0, position: 'middle', name: 'GUSSET PLATE', m3ifc: true });
});
{ // both plates stand upright, their faces to x
  const { rotationFor } = await mod('plate.js').then(async (q) => (q.rotationFor ? q : await mod('geom.js')));
  r.change('turn', (tx) => { for (const k of ['tongue', 'gus']) { const q = r.state.members.find((x) => x.id === id[k]); tx.updateMember(q.id, { rotation: rotationFor ? rotationFor(q.start, q.end, [1, 0, 0]) : 90 }); }
    for (const x of [155, 215]) tx.addHole(id.tongue, { face: 'plate', x, y: 0, d: 18 }); for (const x of [35, 95]) tx.addHole(id.gus, { face: 'plate', x, y: 0, d: 18 });
    tx.setAttach([id.tongue], id.rod, 0);
    const L = Math.hypot(5000, 1666.667), y = (t) => [20, 5600 + 5000 / L * t, 5828.667 + 1666.667 / L * t];
    for (const t of [55, 115]) tx.addBolt({ d: 16, length: 50, kind: 'BOLT', head: y(t), axis: [1, 0, 0], joint: 'WB', ...A325 }); });
}
const Lr = (() => { const b = build(r.state); return { b, st: F.stacks(r.state, b), free: F.freeEnds(r.state, b) }; })();
ok(Lr.free.length === 1 && Lr.free[0].member.id === id.rod && Lr.free[0].end === 'start' && Lr.st.every((q) => q.plies.length === 2), '3: the lower end has no connection', [Lr.free.map((q) => q.end), Lr.st.map((q) => q.plies.length)]);
const askR = C.completeFacts(r.state, Lr.b), key = id.rod + ':start';
ok(askR.body.rod_ends.length === 1 && askR.body.rod_ends[0].key === key && near(askR.body.rod_ends[0].angle, 18.43, 0.1) && askR.body.rod_ends[0].n === 2, '3: the end is measured: 18.4 degrees, 2 bolts', askR.body.rod_ends.length ? askR.body.rod_ends : askR.see.ends.map((q) => q.why));
const nM = r.state.members.length;
r.change('Complete', (tx) => C.applyCompletion(tx, askR, { rod_ends: [{ key, status: 'PROPOSAL', T: 70.7, H: 67.1, V: 22.3, rows: [['bolts in shear', 'AISC 360-16 J3.6', 0.63, ''], ['odd', 'x', null, 'NOT EVALUATED']] }] }));
ok(r.state.members.length === nM && r.state.m3complete.proposals.length === 1 && !r.state.m3complete.proposals[0].approved, '3: a proposal adds nothing to the model');
const set = (q) => { const b = build(q.state); return drawingSet(q.state, b, markParts(b), { date: '2026-12-26', m3: {} }); }, words = (s) => s.items.filter((i) => i.k === 'text').map((i) => i.s).join('\n');
const before = set(r), sheetP = before.sheets.find((s) => s.id === 'proposal:P1');
ok(sheetP && /DO NOT FABRICATE/.test(words(sheetP)) && /NOT EVALUATED/.test(words(sheetP)) && /NOT APPROVED/.test(sheetP.title), '3: its sheet says it is not approved, and what was not evaluated');
ok(refuses(() => r.change('a', (tx) => C.approveProposal(tx, 'P1', {}))) && refuses(() => r.change('a', (tx) => C.approveProposal(tx, 'P1', { by: ' ' }))) && r.state.members.length === nM, '3: no approval without a name');
r.change('Approve', (tx) => C.approveProposal(tx, 'P1', { by: 'Eng. Test', date: '2026-12-26' }));
{ const b = build(r.state), st = F.stacks(r.state, b), plates = b.parts.filter((p) => p.type === 'plate').length;
  ok(plates === 4 && st.length === 4 && st.every((q) => q.plies.length === 2) && F.freeEnds(r.state, b).length === 0, '3: approved: one end plate, one gusset, two bolts, each in two holes', [plates, st.map((q) => q.plies.length)]);
  ok(b.problems.length === 0 && clashCheck(r.state, b, { tol: 1 }).clashes.length === 0 && F.hardwareClashes(r.state, b, st).length === 0, '3: and nothing clashes', [b.problems, clashCheck(r.state, b, { tol: 1 }).clashes]);
  ok(refuses(() => r.change('a', (tx) => C.approveProposal(tx, 'P1', { by: 'Eng. Test' }))), '3: not twice'); }

// ---- 3b. a bracing plate over an anchor rod ----
/** Two columns 3000 apart, a rod between them at 45 degrees on gussets; its lower end starts `rise` above the base plate. */
function bay(rise) {
  const q = new Model(), I = {};
  q.change('make', (tx) => {
    const col = (x) => tx.addMember({ type: 'column', profile: 'BU', material: G, start: [x, 140, 0], end: [x, 140, 5000], rotation: 90, position: 'middle', name: 'Column', bu: { fileSizes: true, segments: [{ length: 5000, hwStart: 260, hwEnd: 260, tw: 6, top: { b: 200, t: 10 }, bot: { b: 200, t: 10 }, grade: G }] } });
    I.c1 = col(0); I.c2 = col(3000);
    const put = (name, host, loops3, normal, holes, thickness = 10) => { const p = plateFromWorld({ loops3: [loops3], normal, thickness, holes }); const k = tx.addMember({ type: 'plate', profile: `PL${thickness}x${p.w}`, material: G, start: p.start, end: p.end, rotation: p.rotation, position: 'middle', name, m3ifc: true, ...(host === I.bar ? {} : { m3weldTo: host }), ...(p.outline ? { outline: p.outline } : {}), m3fwelds: [{ s: 6, b: true, n: 'x' }] }); for (const h of p.holes) tx.addHole(k, h); if (host === I.bar) tx.setAttach([k], host, 0); return k; };
    const c = Math.SQRT1_2, z0 = rise + 45, at = (t, w, y) => [3 + (t - w) * c, y, z0 + (t + w) * c], T = 2994 * Math.SQRT2;   // along the bar from the first web, across it, and the face
    const strip = (a, b, y) => [at(a, -32, y), at(b, -32, y), at(b, 32, y), at(a, 32, y)];
    // gussets cut upright to the webs, tongues beside them
    I.g1 = put('GUSSET PLATE', I.c1, [at(-32, -32, 0), at(150, -32, 0), at(150, 32, 0), at(32, 32, 0)], [0, 1, 0], [{ at: at(60, 0, 0), d: 18 }, { at: at(110, 0, 0), d: 18 }]);
    I.g2 = put('GUSSET PLATE', I.c2, [at(T - 150, -32, 0), at(T - 32, -32, 0), at(T + 32, 32, 0), at(T - 150, 32, 0)], [0, 1, 0], [{ at: at(T - 60, 0, 0), d: 18 }, { at: at(T - 110, 0, 0), d: 18 }]);
    I.bar = tx.addMember({ type: 'brace', profile: 'RD20', material: 'ASTM A36M', start: at(170, 0, 10), end: at(T - 170, 0, 10), rotation: 0, position: 'middle', name: 'Bracing' });
    put('TONGUE PLATE', I.bar, strip(36, 169.9, 10), [0, 1, 0], [{ at: at(60, 0, 10), d: 18 }, { at: at(110, 0, 10), d: 18 }]);
    put('TONGUE PLATE', I.bar, strip(T - 169.9, T - 36, 10), [0, 1, 0], [{ at: at(T - 60, 0, 10), d: 18 }, { at: at(T - 110, 0, 10), d: 18 }]);
    for (const t of [60, 110, T - 60, T - 110]) tx.addBolt({ d: 16, length: 50, kind: 'BOLT', head: at(t, 0, -5), axis: [0, 1, 0], joint: 'WB', ...A325 });
    const rods = [[50, 0], [-50, 0]];
    I.base = put('BASE PLATE', I.c1, [[-150, -200, -12.5], [150, -200, -12.5], [150, 200, -12.5], [-150, 200, -12.5]], [0, 0, 1], rods.map(([x, y]) => ({ at: [x, y, -12.5], d: 30 })), 25);
    for (const [x, y] of rods) tx.addBolt({ d: 24, length: 600, kind: 'ANCHORBOLT', head: [x, y, 40], axis: [0, 0, -1], joint: 'B1', grade: 'F1554 Gr36' });
  });
  return { q, I };
}
const seen = (q) => { const b = build(q.state), st = F.stacks(q.state, b); return { b, st, rods: F.rodClashes(q.state, b, st), clashes: clashCheck(q.state, b, { tol: 1 }).clashes, hw: F.hardwareClashes(q.state, b, st) }; };
{ const { q, I } = bay(0), L = seen(q);
  ok(L.b.problems.length === 0 && L.clashes.length === 0 && L.hw.length === 0 && L.st.every((x) => x.plies.length === (x.bolt.kind === 'BOLT' ? 2 : 1)), '3b: nothing else is wrong with the model', [L.b.problems, L.clashes.length, L.hw.length, L.st.map((x) => x.plies.length)]);
  ok(L.rods.length === 1 && L.rods[0].bolt.head[0] === 50 && [I.g1, I.bar].includes(L.b.byId.get(L.rods[0].part.attachTo)?.member === I.bar ? I.bar : L.rods[0].part.member), '3b: the rod under the plate is found, the one on the other side is not', L.rods.map((x) => [x.bolt.head, x.part.name, x.free]));
  const askL = C.completeFacts(q.state, L.b), row = askL.body.rod_lifts[0];
  ok(askL.body.rod_lifts.length === 1 && row.key === I.bar + ':start' && row.lift > 0 && row.lift <= 150 && row.d === 20 && row.leg === 6 && row.bf === 200 && row.tf === 10, '3b: the rise is found on the model', row);
  const parts0 = L.b.parts.length, had = JSON.stringify(q.state.members);
  q.change('Complete', (tx) => C.applyCompletion(tx, askL, { rod_lifts: [{ key: row.key, status: 'PROPOSAL', T: 70.7, H: 50, V: 50, M: 1, rows: [['column', 'AISC 360-16 F6.1', 0.03, '']] }] }));
  const p = q.state.m3complete.proposals.find((x) => x.kind === 'rod_lift');
  ok(p && !p.approved && JSON.stringify(q.state.members) === had && seen(q).rods.length === 1, '3b: a proposal moves nothing');
  ok(C.fixLines(q.state, [I.c1]).some((l) => /^STOP: .*anchor rods/.test(l)) && C.fixLines(q.state, [I.bar]).some((l) => /^WAIT: do not cut/.test(l)) && C.fixLines(q.state, [I.c2]).some((l) => /^WAIT: do not weld the upper/.test(l)), '3b: the shop is told to stop at the column and to wait with the bar', C.fixLines(q.state, [I.c1, I.c2, I.bar]));
  const sh = set(q).sheets.find((x) => x.id === 'proposal:' + p.id);
  ok(sh && /DO NOT FABRICATE/.test(words(sh)) && /foot of bar/.test(words(sh)), '3b: its sheet has the drawing');
  const kept = C.cleanComplete(JSON.parse(JSON.stringify(q.state.m3complete)));
  ok(['title', 'members', 'what', 'checks', 'stop', 'lifts'].every((k) => JSON.stringify(kept.proposals[0][k]) === JSON.stringify(p[k])) && p.lifts.length === 1, '3b: kept through save and open', kept.proposals);
  q.change('Approve', (tx) => C.approveProposal(tx, p.id, { by: 'Eng. Test' }));
  const N = seen(q), g = N.b.parts.find((x) => x.member === I.g1);
  ok(N.rods.length === 0 && N.clashes.length === 0 && N.hw.length === 0 && N.b.problems.length === 0 && N.b.parts.length === parts0, '3b: approved: the rod is free and nothing new clashes', [N.rods.length, N.clashes.length, N.hw.length, N.b.problems]);
  ok(N.st.every((x) => x.plies.length === (x.bolt.kind === 'BOLT' ? 2 : 1)) && g.holes.length === 2, '3b: every bolt still in its two holes', N.st.map((x) => x.plies.length));
  const bar0 = JSON.parse(had).find((x) => x.id === I.bar), bar1 = q.state.members.find((x) => x.id === I.bar);
  // longhand: only the lower end goes up, so the bar (45 degrees) turns by about lift / its length x cos 45
  ok(near(bar1.start[2] - bar0.start[2], row.lift, 3) && near(bar1.end[2] - bar0.end[2], 0, 13) && !C.fixLines(q.state, [I.c1]).some((l) => /^STOP/.test(l)), '3b: the lower end is up by the rise, and the STOP is gone', [row.lift, bar0.start, bar1.start, bar0.end, bar1.end]);
}
{ const { q } = bay(90), L = seen(q);
  ok(L.rods.length === 0 && L.clashes.length === 0 && C.completeFacts(q.state, L.b).body.rod_lifts.length === 0, '3b: the same bay 90 higher needs nothing (negative control)', L.rods.map((x) => [x.part.name, x.free])); }

// ---- 4. sheets ----
const done = set(m), assumed = done.sheets.find((s) => s.id === 'assumed'), t4 = words(assumed);
ok(assumed && c.items.every((i) => t4.includes(i.id)) && /AISC 360-16 J2\.4/.test(t4), '4: the sheet of assumptions lists each one with its reference');
const colSheet = done.sheets.find((s) => s.kind === 'assembly' && /:fit$/.test(s.id) && /Weld web to flanges: 5 both sides.*ASSUMED by Manafe3/.test(words(s)));
ok(colSheet, '4: the column\'s own sheet says the assumed weld', done.sheets.map((s) => s.id));
ok(done.sheets.some((s) => s.kind === 'assembly' && /A\d ASSUMED by Manafe3: Joint of two girts/.test(words(s))), '4: and the girt\'s sheet its moved joint');
ok(done.sheets.every((s) => /NOT FOR ISSUE/.test(words(s))), '4: every sheet is still NOT FOR ISSUE');
m.undo(); const raw = set(m); m.redo();
ok(!raw.sheets.some((s) => s.id === 'assumed' || /ASSUMED by Manafe3/.test(words(s))), '4: without completion no sheet says so (negative control)');

// ---- 5. save and open ----
const n = new Model(), txt = JSON.stringify(r.toJSON ? r.toJSON() : r.state); (n.load || n.fromJSON || n.open).call(n, JSON.parse(txt));
ok(JSON.stringify(n.state.m3complete) === JSON.stringify(C.cleanComplete(r.state.m3complete)) && n.state.m3complete.proposals[0].approved.by === 'Eng. Test', '5: kept through save and open', n.state.m3complete);
const n2 = new Model(); (n2.load || n2.fromJSON || n2.open).call(n2, JSON.parse(JSON.stringify(m.toJSON ? m.toJSON() : m.state)));
ok(n2.state.members.find((q) => q.id === id.col).m3wf.s === 5, '5: the web weld too');
const dirty = C.cleanComplete({ v: 1, items: [{ kind: 'nope' }, { kind: 'row', id: 'A1', title: '<b>x', members: ['m1', '../x'] }], proposals: [{ kind: 'rod_end', id: 'P1', what: 'x', checks: 7, approved: { by: '' } }], questions: 'x' });
ok(dirty.items.length === 1 && dirty.items[0].title === ' b x' && dirty.items[0].members.length === 1 && !dirty.proposals[0].approved && dirty.questions.length === 0 && C.cleanComplete({ v: 2 }) === null, '5: a spoiled record is cleaned, an empty approval is none', dirty);

console.log(`test-manafe3-complete: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
