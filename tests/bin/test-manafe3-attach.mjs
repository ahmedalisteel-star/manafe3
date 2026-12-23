#!/usr/bin/env node
/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * test-manafe3-attach.mjs — fast track F1, build step 4: the plates the engine welds to a member (cleats, cap plates) are
 * attached to that member in the app (`m3weldTo`, app/manafe3/attach.js, build.js). docs/reports/fast-track-f1.md.
 *
 * 1. The approved s4 values (user 2026-12-01; the s4 table in the report), today's app on the committed fixtures:
 *      building1  53 part marks, 51 assembly marks, 460 assemblies, 21 427.971 kg, 404 clashes (4 shown)
 *      apex       50 part marks, 44 assembly marks, 478 assemblies, 16 969.804 kg, 524 clashes (14 shown)
 *    Build step 6 (user 2026-12-02, approved): the NOT ATTACHED plates get their own part mark: 53 → 54, 50 → 51. And a plate's
 *    link problem (host gone, foot off) is no longer in built.problems: it is on the part (weldProblem) for the Manafe3 Problems source.
 *    170 cleats attached and 26 loose (no host_id: NOT ATTACHED, item 28), 6 cap plates attached, no problem.
 *    (building1-sized: 48 / 43, 462, 16 883.671 kg, 480 (14) — measured on the engine's output, no fixture: report.)
 * 2. Every attached cleat is in the assembly of the piece the ENGINE names: its host_id, and the host's segment that holds
 *    the foot, found from the engine's own segment lengths (not from the app's parts). Every loose cleat has no host_id.
 * 3. Hand checks (station = the foot's distance along the host's line from its start, engine data):
 *      CL6   RA1 at frame 1, PL12x100   F1-RA  station   364.9 in segment 1 (0–2 400)          → F1-RA s1
 *      CL17  RA3 at frame 2             F2-RA  station 2 734.8 in segment 2 (2 400–11 231.7)   → F2-RA s2
 *      CL111 GA1 at frame 1 (column)    F1-CA  station 1 255.0 (one segment, 6 000)            → F1-CA s1
 *      CL152 gable girt 1 250, x 6 000  WF1    station 1 245.0 (one segment, 6 163.8)          → WF1 s1
 *      WF1-CAP                          WF1 (lies on its top)                                  → WF1 s1
 *    PL12: 24 cleats PL12x100 × 180; each 4 mm thicker than PL8: 4 × 100 × 180 × 7.85e-6 = 0.5652 kg; 24 × 0.5652 =
 *    13.565 kg; 21 414.407 (the step 2 app, all PL8) + 13.565 = 21 427.972 ≈ 21 427.971 kg.
 *    Items 20 / 18 (2026-12-16, f2-prep 13): the fixtures' flange braces seated on their webs with M12 holes, 25 longer:
 *      building1  54 -> 77 part marks, 51 -> 74 assembly marks (purlins 3 -> 14, girts 5 -> 13, gable girts 6 -> 10: the brace
 *                 holes; the braces stay 6), 21 427.971 -> 21 439.538 kg (+ 3 101.9 mm of L50x5 at 3.72875 kg/m = 11.566),
 *                 404 -> 378 clashes, 4 -> 0 shown (the 4 cap plate x flange brace clashes gone: item 18)
 *      apex       51 -> 75 / 44 -> 68, 16 969.804 -> 16 983.987 kg, 524 -> 446 clashes, 14 -> 6 shown
 * 4. Save and open keep every link and every value. An old file (no links) builds as before F1: every plate loose, no problem.
 * 5. The host deleted: its plates are loose, each with a problem; undo brings back the same marks; cached build = uncached.
 *    The host moved off the feet: loose with a problem; moved back: attached. Cached = uncached at every step.
 * 6. Copy with the host: the copies are welded to the host's copy. Without it: no link, loose, no problem.
 * 7. Rotate and mirror the whole building: every plate stays attached. Rotate only a host: its plates are loose.
 * 8. Edit building: the regenerated plates are welded to the regenerated members; the values are the same.
 * Negative controls: a wrong host (another rafter) → loose with a problem; an older engine result without `profile` → PL8x100.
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
const { clashCheck } = await mod('clash.js');
const CG = await mod('manafe3/clash-groups.js');
const { copyClip, readClip, pasteInto } = await mod('clipboard.js');
const { transformRefs, rotateXf, mirrorXf, moveXf } = await mod('transform.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
const fx = (n) => JSON.parse(fs.readFileSync(path.join(REPO, 'fixtures/manafe3', n), 'utf8'));
const RES = fx('building1.json'), APX = fx('building1-apex-result.json');

function load(res) { const m = new Model(emptyState('t')); m.change('PEB building', (tx) => B.applyBuilding(tx, res, { ...B.BUILDING_DEFAULTS })); return m; }
const byName = (m, name) => m.state.members.find((x) => x.name === name);
const plates = (m, role) => m.state.members.filter((x) => x.m3role === role);
function vals(m, { clashes = false } = {}) {
  const b = build(m.state), k = markParts(b), bom = bomTables(k, b.bolts);
  const att = (x) => k.asmOf.get(x.id) !== x.id;
  const v = { partMarks: k.parts.length, asmMarks: k.assemblies.length, assemblies: k.assemblies.reduce((s, a) => s + a.count, 0), kg: +bom.totalWeight.toFixed(3),
    attached: plates(m, 'cleat').filter(att).length, loose: plates(m, 'cleat').filter((x) => !att(x)).length, caps: plates(m, 'cap_plate').filter(att).length, clips: plates(m, 'brace_clip').filter(att).length, problems: b.problems.length + weldOf(b).length };
  if (clashes) { const cl = clashCheck(m.state, b, { tol: 1 }).clashes; v.clashes = cl.length; v.shown = CG.groupClashes(m.state, cl, { hideGenerated: true }).shown; }
  return { v, b, k };
}
/** The host piece (member name + segment) a plate's part ships in, or null when it is loose. */
const pieceOf = (m, b, k, id) => { const main = k.asmOf.get(id); if (main === id) return null; const p = b.byId.get(main); return byName2(m, p.member) + ' s' + p.segment; };
const byName2 = (m, id) => m.state.members.find((x) => x.id === id)?.name;
/** Cached build after the edits so far = a build with no cache (attachments and problems). */
const sig = (b) => JSON.stringify([b.parts.map((p) => [p.id, p.attachTo, p.weldProblem || null]), b.problems]);
/** The link problems (step 6: on the parts, for the Manafe3 Problems source; never in built.problems). */
function weldOf(b) { return b.parts.filter((p) => p.weldProblem).map((p) => ({ ref: p.member, text: p.weldProblem })); }

// ---- 1. the approved s4 values ---------------------------------------------------------------------------------------------
const m1 = load(RES);
{
  const { v } = vals(m1, { clashes: true });
  // N6 (2026-12-23): + 128 frame-end clips (3 part marks: 100 on frames, 2 x 14 on wind columns), the braces cut back to them
  // (new brace lengths: + 6 part marks), the hosts' assemblies with their clips (+ 10 assembly marks, assemblies unchanged)
  ok(v.partMarks === 90 && v.asmMarks === 88 && v.assemblies === 460 && v.kg === 21439.888 && v.clips === 128, 'building1: 90 part marks (77 + N6 + item 14), 88 assembly marks (74 + N6 + item 14), 460 assemblies, 21 439.888 kg, 128 clips welded in', v);
  ok(v.clashes === 72 && v.shown === 0, 'building1: 72 clashes, 0 shown (N6: was 378, 0 - every brace x frame and brace x brace clash gone)', v);
  ok(v.attached === 170 && v.loose === 26 && v.caps === 6 && v.problems === 0, 'building1: 170 cleats attached, 26 loose, 6 cap plates attached, no problem', v);
  const a = vals(load(APX), { clashes: true }).v;
  // item 24 (2026-12-23), old -> new: the top gable row 6250 -> 6200 is 13 -> 14 m long on each end wall: 2 m x 5.6 kg/m = + 11.2 kg
  // (17 012.184 before); 82 clashes (6 shown) -> 71 (2): the row's flange no longer passes through the cap plates
  ok(a.partMarks === 89 && a.asmMarks === 85 && a.assemblies === 478 && a.kg === 17005.639 && a.clashes === 71 && a.shown === 2, 'apex: 89 / 85, 478 assemblies, 17 005.639 kg, 71 clashes (2 shown)', a);
  ok(a.attached === 170 && a.loose === 26 && a.caps === 6 && a.problems === 0, 'apex: 170 / 26 cleats, 6 cap plates, no problem', a);
}

// ---- 2. every attached cleat in the piece the engine names --------------------------------------------------------------------
function enginePiece(res, plate) {
  const h = res.members.find((x) => x.id === plate.host_id);
  const L = Math.hypot(...h.end.map((v, j) => v - h.start[j])), d = h.end.map((v, j) => (v - h.start[j]) / L);
  const s = plate.start.reduce((a, v, j) => a + (v - h.start[j]) * d[j], 0);
  let run = 0, first = 1;
  for (const [i, g] of h.section.segments.entries()) {
    if (g.joint !== 'shop') first = i + 1;                  // a shop joint keeps the piece going (builtup-parts.js)
    if (s <= run + g.length + 1e-6) return h.id + ' s' + first;
    run += g.length;
  }
  return null;
}
for (const [name, res] of [['building1', RES], ['apex', APX]]) {
  const m = name === 'building1' ? m1 : load(res), { b, k } = vals(m), cl = plates(m, 'cleat');
  let right = 0, wrong = [], looseOk = 0, looseBad = [];
  res.cleats.forEach((c, i) => {
    const got = pieceOf(m, b, k, cl[i].id);
    if (c.host_id) { if (got === enginePiece(res, c)) right++; else wrong.push(['CL' + (i + 1), got, enginePiece(res, c)]); }
    else if (got === null && !cl[i].m3weldTo) looseOk++; else looseBad.push('CL' + (i + 1));
  });
  ok(right === 170 && !wrong.length, name + ': all 170 attached cleats in the engine host\'s piece that holds the foot', wrong.slice(0, 5));
  ok(looseOk === 26 && !looseBad.length, name + ': the 26 cleats with no host_id have no link and are loose', looseBad.slice(0, 5));
}

// ---- 3. hand checks --------------------------------------------------------------------------------------------------------
{
  const { b, k } = vals(m1), cl = plates(m1, 'cleat'), at = (i) => pieceOf(m1, b, k, cl[i - 1].id);
  ok(at(6) === 'F1-RA s1' && cl[5].profile === 'PL12x100', 'CL6 (RA1, frame 1, PL12): F1-RA s1 (station 364.9 < 2 400)', [at(6), cl[5].profile]);
  ok(at(17) === 'F2-RA s2', 'CL17 (RA3, frame 2): F2-RA s2 (station 2 734.8 > 2 400)', at(17));
  ok(at(111) === 'F1-CA s1', 'CL111 (GA1, frame 1): F1-CA s1 (column)', at(111));
  ok(at(152) === 'WF1 s1', 'CL152 (gable girt at x 6 000): WF1 s1 (wind column)', at(152));
  ok(pieceOf(m1, b, k, byName(m1, 'WF1-CAP').id) === 'WF1 s1', 'WF1-CAP: WF1 s1 (lies on its top)');
  const pl12 = cl.filter((x) => x.profile === 'PL12x100'), w = pl12.map((x) => b.byId.get(x.id));
  ok(pl12.length === 24 && w.every((p) => Math.abs(p.length - 180) < 0.01), '24 PL12x100 cleats, each 180 long', [pl12.length, w.map((p) => p.length).slice(0, 3)]);
  // items 20 / 18: + the flange braces' 3 101.9 mm more L50x5 (engine fixture lengths, 103 423.4 -> 106 525.3) at 3.72875 kg/m
  // item 14 (2026-12-23): 8 braces are 36 longer for a second purlin bolt: + 8 x 0.036 x 3.72875 = + 1.074 kg, + 4 marks; was 86 / 84 marks, 21 438.814; apex 85 / 81, 17 004.565
  // N6 (2026-12-23): + 128 clips 8 x 60 x 100 (0.3768 kg each) - the 7 163.91 mm cut off the braces (engine fixture lengths) at 3.72875 kg/m
  // item 19 (2026-12-23): the gable girts 16 x 210 mm shorter (corners), at the door 6 girts x 75, 2 jambs x 75 and the header 10 mm: - 3.97 m of
  // 200x65x20x2 at 5.60254 kg/m by hand (centreline 198 + 2 x 63 + 2 x 19 - 4 x 0.4292 x 3 = 356.85 mm, x 2 x 7.85e-3); was 21 461.056
  ok(Math.abs(21414.407 + 24 * 4 * 100 * 180 * 7.85e-6 + 3.1019 * 3.72875 + 128 * 8 * 60 * 100 * 7.85e-6 - 7.16391 * 3.72875 - 3.97 * 5.60254 + 8 * 0.036 * 3.72875 - vals(m1).v.kg) < 0.002, 'weight: 21 439.537 + 128 × 0.3768 - 7.16391 m × 3.72875 - 3.97 m × 5.60254 kg + 8 × 0.036 × 3.72875 = 21 439.887 ≈ 21 439.888', vals(m1).v.kg);
}

// ---- 4. save and open; an old file ---------------------------------------------------------------------------------------------
{
  const text = m1.toJSON(), m2 = new Model(emptyState('t'));
  m2.load(text);
  const links = (m) => m.state.members.filter((x) => x.m3weldTo).map((x) => x.id + '>' + x.m3weldTo).join(',');
  ok(links(m2) === links(m1) && links(m1).split(',').length === 304, 'save and open: the same 304 links (170 cleats + 6 cap plates + 128 N6 clips)', links(m2).split(',').length);
  ok(JSON.stringify(vals(m2).v) === JSON.stringify(vals(m1).v), 'save and open: the same values', vals(m2).v);
  const old = JSON.parse(text);
  for (const x of old.members) delete x.m3weldTo;
  const m3 = new Model(emptyState('t'));
  m3.load(JSON.stringify(old));
  const v = vals(m3).v;
  ok(v.attached === 0 && v.caps === 0 && v.clips === 0 && v.loose === 196 && v.problems === 0, 'an old file (no links): every plate loose, no problem, as before F1', v);
}

// ---- 5. the host deleted, undone, moved ---------------------------------------------------------------------------------------
{
  const m = load(RES), cache = {}, host = byName(m, 'F2-RA'), mine = m.state.members.filter((x) => x.m3weldTo === host.id && x.m3role === 'cleat');
  const clipsOf = m.state.members.filter((x) => x.m3weldTo === host.id && x.m3role === 'brace_clip');   // N6: its 8 flange-brace clips too
  const before = vals(m), cached = () => build(m.state, { cache });
  ok(sig(cached()) === sig(build(m.state)), 'cache: a first build = no cache');
  m.change('delete', (tx) => tx.removeMembers([host.id]));
  let b = cached(), v = vals(m).v;
  ok(b.problems.length === 0, 'host deleted: built.problems stays empty (step 6)', b.problems.length);
  const gone = weldOf(b).filter((p) => /is not in the model - the plate is loose/.test(p.text) && mine.some((x) => x.id === p.ref));
  ok(clipsOf.length === 8 && clipsOf.every((x) => b.byId.get(x.id).attachTo === null), 'host F2-RA deleted: its 8 clips loose too', clipsOf.length);
  const fromEngine = RES.cleats.filter((c) => c.host_id === 'F2-RA').length;
  ok(mine.length === fromEngine && mine.length === 10 && gone.length === 10 && mine.every((x) => b.byId.get(x.id).attachTo === null), 'host F2-RA deleted: each of its 10 cleats (the engine\'s host_id F2-RA) loose, with a problem', [mine.length, fromEngine, gone.length]);
  ok(sig(b) === sig(build(m.state)), 'host deleted: cached build = uncached');
  ok(sig(cached()) === sig(build(m.state)), 'host deleted, built again from the cache (kept parts): the same problems');
  ok(v.loose === 26 + mine.length, 'loose cleats 26 + ' + mine.length, v.loose);
  m.undo();
  b = cached();
  ok(JSON.stringify(vals(m).v) === JSON.stringify(before.v) && weldOf(b).length === 0, 'undo: attached again, the same values, no problem', vals(m).v);
  ok(sig(b) === sig(build(m.state)), 'undo: cached build = uncached');
  m.redo();
  ok(sig(cached()) === sig(build(m.state)) && vals(m).v.loose === 26 + mine.length, 'redo: loose again; cached = uncached');
  m.undo();
  // moved off its cleats' feet (500 up), then back
  const up = (dz) => m.change('move', (tx) => transformRefs(tx, m.state, [{ kind: 'member', id: host.id }], moveXf(0, 0, dz)));
  cached();
  up(500);
  b = cached();
  const off = weldOf(b).filter((p) => /its foot is not on the member it is welded to \(F2-RA\)/.test(p.text) && mine.some((x) => x.id === p.ref));
  ok(off.length === mine.length && mine.every((x) => b.byId.get(x.id).attachTo === null), 'host moved 500 up: its cleats loose, each with a problem', off.length);
  ok(sig(b) === sig(build(m.state)), 'host moved: cached build = uncached (the host\'s version is in the cleat\'s key)');
  up(-500);
  b = cached();
  ok(sig(b) === sig(build(m.state)) && JSON.stringify(vals(m).v) === JSON.stringify(before.v), 'moved back: attached again; cached = uncached', vals(m).v);
}

// ---- 6. copy and paste ---------------------------------------------------------------------------------------------------------
{
  const m = load(RES), host = byName(m, 'F2-RA'), mine = m.state.members.filter((x) => x.m3weldTo === host.id);
  const refs = [host, ...mine].map((x) => ({ kind: 'member', id: x.id }));
  const clip = readClip(JSON.stringify(copyClip(m.state, refs).clip));   // through the text, as localStorage keeps it
  const r = m.change('paste', (tx) => pasteInto(tx, clip, [0, 40000, 0]));
  const ids = r.refs.map((x) => x.id), newHost = ids[0], copies = ids.slice(1).map((id) => m.state.members.find((x) => x.id === id));
  const { b, k } = vals(m);
  ok(copies.length === mine.length && copies.every((x) => x.m3weldTo === newHost), 'copied with the host: each copy is welded to the host\'s copy', copies.map((x) => x.m3weldTo).slice(0, 3));
  ok(copies.every((x) => b.byId.get(k.asmOf.get(x.id)).member === newHost) && weldOf(b).length === 0, 'and ships in the copy\'s assembly, no problem');
  const clip2 = readClip(JSON.stringify(copyClip(m.state, mine.map((x) => ({ kind: 'member', id: x.id }))).clip));
  const r2 = m.change('paste', (tx) => pasteInto(tx, clip2, [0, 0, 3000]));
  const b2 = build(m.state), k2 = markParts(b2), alone = r2.refs.map((x) => m.state.members.find((y) => y.id === x.id));
  ok(alone.every((x) => !x.m3weldTo && k2.asmOf.get(x.id) === x.id) && b2.problems.length === 0 && weldOf(b2).length === 0, 'copied without the host: no link, loose, no problem', alone.map((x) => x.m3weldTo || null).slice(0, 3));
}

// ---- 7. rotate and mirror ------------------------------------------------------------------------------------------------------
{
  const all = (m) => m.state.members.map((x) => ({ kind: 'member', id: x.id }));
  const m = load(RES);
  m.change('rotate', (tx) => transformRefs(tx, m.state, all(m), rotateXf([0, 0], 90)));
  let v = vals(m).v;
  ok(v.attached === 170 && v.caps === 6 && v.clips === 128 && v.problems === 0 && v.asmMarks === 88, 'the whole building rotated 90°: every plate still attached, 88 assembly marks', v);
  m.change('mirror', (tx) => transformRefs(tx, m.state, all(m), mirrorXf([0, 0], [1, 0])));
  v = vals(m).v;
  ok(v.attached === 170 && v.caps === 6 && v.clips === 128 && v.problems === 0 && v.asmMarks === 88, 'then mirrored about X: every plate still attached, 88 assembly marks', v);
  // a skew mirror and a 30° turn: the plates stay attached (the marks are not compared: a skew mirror splits 3 gable-girt part
  // marks by rounding with or without the links, which is not this step's)
  m.change('mirror', (tx) => transformRefs(tx, m.state, all(m), mirrorXf([0, 0], [1, 0.3])));
  m.change('rotate', (tx) => transformRefs(tx, m.state, all(m), rotateXf([5000, 2000], 30)));
  v = vals(m).v;
  ok(v.attached === 170 && v.caps === 6 && v.clips === 128 && v.problems === 0, 'then a skew mirror and a 30° turn: every plate still attached, no problem', v);
  const m2 = load(RES), host = byName(m2, 'F2-RA'), mine = m2.state.members.filter((x) => x.m3weldTo === host.id);
  m2.change('rotate', (tx) => transformRefs(tx, m2.state, [{ kind: 'member', id: host.id }], rotateXf([6000, 0], 30)));
  const b = build(m2.state);
  ok(mine.every((x) => b.byId.get(x.id).attachTo === null) && weldOf(b).length === mine.length && b.problems.length === 0, 'only the host rotated: its cleats loose, each with a problem', weldOf(b).length);
}

// ---- 8. Edit building -----------------------------------------------------------------------------------------------------------
{
  const m = load(RES), before = vals(m).v, oldIds = new Set(m.state.members.map((x) => x.id));
  const r = m.change('PEB building', (tx) => B.applyBuilding(tx, RES, { ...B.BUILDING_DEFAULTS }, { id: 'B1' }));
  const linked = m.state.members.filter((x) => x.m3weldTo);
  ok(r.replaced === 754 && linked.length === 304 && linked.every((x) => !oldIds.has(x.id) && !oldIds.has(x.m3weldTo) && m.state.members.some((y) => y.id === x.m3weldTo)), 'Edit building: 304 new plates (176 + 128 N6 clips) welded to the new members', [r.replaced, linked.length]);
  ok(JSON.stringify(vals(m).v) === JSON.stringify(before), 'Edit building: the same values', vals(m).v);
}

// ---- negative controls ----------------------------------------------------------------------------------------------------------
{
  const m = load(RES), cl = plates(m, 'cleat')[16], other = byName(m, 'F3-RA');
  m.change('wrong host', (tx) => tx.updateMember(cl.id, { m3weldTo: other.id }));
  const b = build(m.state);
  ok(b.byId.get(cl.id).attachTo === null && weldOf(b).some((p) => p.ref === cl.id && /foot is not on the member it is welded to \(F3-RA\)/.test(p.text)), 'negative control: CL17 linked to F3-RA (a wrong host) → loose, with a problem', b.problems.map((p) => p.text));
  m.change('clear', (tx) => tx.updateMember(cl.id, { m3weldTo: null }));
  ok(!m.state.members.find((x) => x.id === cl.id).m3weldTo && weldOf(build(m.state)).length === 0, 'm3weldTo null clears the link (loose, no problem)');
  const { profile: _p, ...older } = RES.cleats[5];
  ok(B.cleatMember(older).profile === 'PL8x100' && B.cleatMember(RES.cleats[5]).profile === 'PL12x100', 'an engine result without profile → PL8x100; with it → PL12x100');
  ok(B.cleatMember({ ...RES.cleats[5], profile: 'W12x50' }).profile === 'PL8x100', 'a profile that is not a plate is not taken');
}

console.log(`test-manafe3-attach: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
