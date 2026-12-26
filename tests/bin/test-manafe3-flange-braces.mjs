#!/usr/bin/env node
/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * test-manafe3-flange-braces.mjs — open items 20 and 18 (F2c, user 2026-12-16: brace lengths and weights may change).
 * Every flange brace of building1 (fixtures/manafe3/building1.json, the engine's own output) is checked on the APP's parts
 * (build.js frames, getProfile shapes), independently of the engine's arithmetic:
 *   - the angle's connected leg (its outer face, u = -b/2) lies ON the purlin / girt / gable-girt web face it bears on, at
 *     its end and 50 mm back, toe and heel (within 0.05 mm), and the angle is on the web's free side (no flange inside it);
 *   - its M12 hole (14) and the web's hole are one bolt line: the two hole centres on the same axis (0.05 mm);
 *   - clashCheck (with the dense thin pass, item 19) finds no brace x secondary clash for these braces.
 * The 4 wind-column-top braces (item 18; Claude's "next purlin" proposal 2026-12-16, TO CONFIRM by the user) go to the nearest purlin
 * whose seated brace clears the column's cap plate: checked here on the app's cap part, the angle + the N6 clip (8) at least
 * 25 mm clear of the cap and its 5 mm weld, and like every other brace flat on its web.
 * NEGATIVE CONTROL: a brace moved back onto the web's centre plane (the old geometry, by -w x the seat distance) clashes with its
 * secondary again and its leg face is off the web by the seat distance.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = fs.existsSync(path.join(REPO, 'public_html')) ? path.join(REPO, 'public_html/assets/apps/detailcraft/dev') : path.join(REPO, '..', 'app');
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
const B = await mod('manafe3/peb-building.js');
const { Model, emptyState } = await mod('model.js');
const { build } = await mod('build.js');
const { clashCheck } = await mod('clash.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 700) : '')); } };
const FIXDIR = fs.existsSync(path.join(REPO, 'fixtures/manafe3')) ? path.join(REPO, 'fixtures/manafe3') : path.join(REPO, '..', 'fixtures/manafe3');
const res = JSON.parse(fs.readFileSync(path.join(FIXDIR, 'building1.json'), 'utf8'));
const add = (a, b) => a.map((v, i) => v + b[i]), mul = (a, k) => a.map((v) => v * k), sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(...a);

const m = new Model(emptyState('b1'));
m.change('PEB building', (tx) => B.applyBuilding(tx, res, {}));
const state = m.state;
const b = build(state);
const roleOf = new Map(state.members.map((x) => [x.id, x.m3role]));
const nameOf = new Map(state.members.map((x) => [x.id, x.name]));
const parts = b.parts.filter((p) => p.member);
const braces = parts.filter((p) => roleOf.get(p.member) === 'flange_brace');
const SEC = new Set(['purlin', 'ridge_purlin', 'eave_strut', 'girt', 'gable_girt']);
const secs = parts.filter((p) => SEC.has(roleOf.get(p.member)));
const engine = new Map(res.members.map((x) => [x.id, x]));
// N6 (2026-12-23): + the frame-end hole (25 from the piece's start, at its clip): two holes each (was one)
ok(braces.length === 128 && braces.filter((p) => p.holes.length === 2).length === 120 && braces.filter((p) => p.holes.length === 3).length === 8, '128 flange braces, two bolt holes each (purlin / girt end + frame-end clip), three on the 8 that take a wind column\'s push (item 14)', [braces.length]);
const secHole = (p) => p.holes.reduce((a, h) => (h.x > a.x ? h : a)), frameHole = (p) => p.holes.reduce((a, h) => (h.x < a.x ? h : a));

const world = (p, u, v, x) => add(add(add(p.frame.o, mul(p.frame.x, x)), mul(p.frame.u, u)), mul(p.frame.v, v + p.voff));
/** A web hole's centre and axis, as view3d.js draws it. */
function holeAt(p, h) {
  const pr = p.profile;
  const u = pr.kind === 'CFC' ? -pr.B / 2 + pr.t / 2 : pr.kind === 'L' ? -pr.b / 2 + pr.t / 2 : 0;
  return { c: world(p, u, h.y, h.x), ax: p.frame.u };
}
/** The web face on the free side: its signed offset along the secondary's u, and the side (+1 / -1). */
const freeFace = (pr) => (pr.kind === 'CFZ' ? [pr.t / 2, 1] : [-pr.B / 2, -1]);

let worstFace = 0, worstAxis = 0;
const wcOff = [];
const pairOf = new Map();
const boltRows = [];   // 2026-12-23: each brace's bolt, checked below
for (const br of braces) {
  const e = engine.get(nameOf.get(br.member)) || {};
  const H = holeAt(br, secHole(br));
  // the secondary piece(s) whose web hole is on this bolt's axis
  const on = [];
  for (const s of secs) for (const h of s.holes) {
    if (h.face !== 'web') continue;
    const S = holeAt(s, h), dd = sub(S.c, H.c);
    if (len(dd) < 80 && len(cross(dd, H.ax)) < 6) on.push({ s, S, off: len(cross(dd, H.ax)) });
  }
  ok(on.length >= 1, 'the brace hole meets a web hole', [nameOf.get(br.member)]);
  if (!on.length) continue;
  pairOf.set(br.id, on.map((o) => o.s.id));
  boltRows.push({ br, H, grip: br.profile.t + on.reduce((a, o) => a + o.s.profile.t, 0) });
  const { s } = on[0], [fu, sg] = freeFace(s.profile);
  // the leg's outer face corners at the end and 50 back, heel and toe, measured from the web face along the secondary's u
  const b2 = br.profile.b / 2, L = br.length;
  let dmax = 0;
  for (const x of [L, L - 50]) for (const v of [-b2, b2]) {
    const P = world(br, -b2, v, x);
    const du = dot(sub(P, s.frame.o), s.frame.u) - fu;
    dmax = Math.max(dmax, Math.abs(du));
  }
  // the angle's body is on the free side: its far corner is b past the face, the same way
  const far = dot(sub(world(br, b2, b2, L - 25), s.frame.o), s.frame.u) - fu;
  if (e.wc_top) { wcOff.push(+dmax.toFixed(2)); continue; }
  worstFace = Math.max(worstFace, dmax); worstAxis = Math.max(worstAxis, ...on.map((o) => o.off));
  ok(sg * far > br.profile.b - 0.1, 'the angle sits on the free side of the web', [nameOf.get(br.member), far]);
}
ok(worstFace < 0.05, 'every leg face on its web face (end and 50 back, heel and toe) within 0.05 mm', worstFace);
ok(worstAxis < 0.05, 'brace hole and web hole on one bolt axis within 0.05 mm', worstAxis);
ok(wcOff.length === 4 && Math.max(...wcOff) < 0.05, 'the 4 wind-column-top braces (item 18) flat on their purlin web too', wcOff);
// 2026-12-23: the M12 bolt of each brace. Measured from the 3D parts (not the engine's numbers): its axis is the hole's axis,
// its head on the leg's outer face, its length the N10 rule on the grip the parts give (leg + each web on the axis):
// grip + 2.5 washer + 10.8 nut + 2 x 1.75 thread, up to the next 5 (7 -> 25, a lap's 9 -> 30)
const bolts = state.bolts || [], up5 = (v) => Math.ceil(v / 5 - 1e-9) * 5;
let bWorst = 0, bBad = [];
for (const { br, H, grip } of boltRows) {
  const t2 = br.profile.t / 2, want = add(H.c, mul(H.ax, t2));
  const k = bolts.find((x) => len(sub(x.head, want)) < 1);
  if (!k) { bBad.push([nameOf.get(br.member), 'no bolt']); continue; }
  bWorst = Math.max(bWorst, len(sub(k.head, want)), len(add(k.axis, H.ax)));
  if (k.length !== up5(grip + 2.5 + 10.8 + 3.5) || k.d !== 12) bBad.push([nameOf.get(br.member), grip, k.length]);
}
ok(bolts.length === 264 && !bBad.length, '264 bolts (128 + item 14\'s 8; 128 at the purlins / girts checked here), one per brace hole, each M12 with the N10 length of its own grip', [bolts.length, bBad.slice(0, 5)]);
ok(bWorst < 0.01, 'each bolt: head on the leg outer face on the hole axis, pointing into the web (within 0.01)', bWorst);
const lens = boltRows.map((r) => up5(r.grip + 16.8));
ok(lens.filter((v) => v === 25).length + lens.filter((v) => v === 30).length === 128, 'grips 7 (one web) -> 25 and 9 (a lap) -> 30 only', [...new Set(boltRows.map((r) => r.grip))]);
// NEGATIVE CONTROL: a bolt of the old length rule (without a lap's second web) is short at a lap
ok(boltRows.some((r) => r.grip === 9 && up5(7 + 16.8) < up5(r.grip + 16.8)), 'negative control: at a lap a 25 bolt is 5 short of the rule');
// item 18: clear of the cap plate (its width along the slope is its frame u)
const caps = parts.filter((p) => roleOf.get(p.member) === 'cap_plate');
const wcBr = braces.filter((p) => engine.get(nameOf.get(p.member))?.wc_top);
const gaps = wcBr.map((br) => Math.min(...caps.map((c) => {
  const lo = world(br, 0, 0, 0), along = dot(sub(lo, c.frame.o), c.frame.u), across = dot(sub(lo, c.frame.o), c.frame.x);
  return across < -100 || across > c.length + 100 ? Infinity : Math.abs(along) - c.profile.b / 2 - 5 - (br.profile.b / 2 + 8);
})));
ok(caps.length === 6 && gaps.every((g) => g >= 25 - 0.01), 'item 18: each wind-column-top brace (angle + clip) 25 mm or more clear of its cap and weld', gaps.map((g) => +g.toFixed(1)));

// clashes: brace x secondary, every brace with every secondary (dense thin pass on)
const run = (ps) => clashCheck({ connections: [], footings: [] }, { parts: ps, bolts: [] }, { tol: 1, thin: true }).clashes;
const withBrace = (cs, br) => cs.filter((c) => c.aPart === br.id || c.bPart === br.id);   // a lap's two pieces overlap each other (lap nesting: not this item)
const wcIds = new Set(braces.filter((p) => engine.get(nameOf.get(p.member))?.wc_top).map((p) => p.id));
const secOf = (p) => secs.filter((s) => (pairOf.get(p.id) || []).includes(s.id));
let found = [];
for (const br of braces) {
  if (wcIds.has(br.id)) continue;
  const c = withBrace(run([br, ...secOf(br)]), br);
  if (c.length) found.push([nameOf.get(br.member), c.map((x) => [x.depth, x.at])]);
}
ok(found.length === 0, 'no clash between a seated brace and its purlin / girt (thin pass on)', found.slice(0, 5));
const wcClash = braces.filter((p) => wcIds.has(p.id)).map((br) => withBrace(run([br, ...secOf(br)]), br).map((x) => +x.depth.toFixed(2)));
console.log('item 18 braces x their purlin: ' + JSON.stringify(wcClash));

// NEGATIVE CONTROL: one seated brace moved back by the seat distance onto the web's centre plane (the old geometry)
const br0 = braces.find((p) => !wcIds.has(p.id) && roleOf.get(secOf(p)[0]?.member) === 'purlin');
const s0 = secOf(br0)[0], seat = s0.profile.t / 2 + br0.profile.b / 2;
const back = { ...br0, frame: { ...br0.frame, o: sub(br0.frame.o, mul(br0.frame.u, seat)) } };
const cb = withBrace(run([back, s0]), back);
ok(cb.length >= 1, 'negative control: the brace back on the web centre plane clashes with its purlin', cb.map((x) => x.depth));
const P0 = world(back, -br0.profile.b / 2, 0, back.length);
ok(Math.abs(dot(sub(P0, s0.frame.o), s0.frame.u) - s0.profile.t / 2 + seat) < 0.05, 'negative control: its leg face is the seat distance off the web face');

// N6 (2026-12-23): the frame-end clip of each brace, measured on the 3D parts: the brace's frame-end hole on the clip's hole
// axis; the clip's face on the angle's leg face; its foot on the host flange (no gap: 1.5 mm into the flange is a clash);
// the bolt there: head on the leg, through leg + clip, grip 13 -> 30. Nothing of the angle or the clip clashes with the frame.
const clipOf = new Map(parts.filter((p) => roleOf.get(p.member) === 'brace_clip').map((p) => [String(nameOf.get(p.member)).replace(/-CL$/, ''), p]));
let cAxis = 0, cFace = 0, cBolt = [], cClash = [], cGap = [];
const hostParts = (cp) => parts.filter((q) => q.member === state.members.find((x) => x.id === cp.member)?.m3weldTo).map((q) => ({ ...q, attachTo: null }));
for (const br of braces) {
  const cp0 = clipOf.get(nameOf.get(br.member)), cp = cp0 && { ...cp0, attachTo: null };   // unwelded copy: clash.js skips the parts of one welded assembly (FX.852)
  if (!cp) { cBolt.push([nameOf.get(br.member), 'no clip']); continue; }
  const H = holeAt(br, frameHole(br)), ch = cp.holes[0];
  const C = add(add(cp.frame.o, mul(cp.frame.x, ch.x)), mul(cp.frame.u, ch.y));   // the plate's hole centre (mid-thickness)
  cAxis = Math.max(cAxis, len(cross(sub(C, H.c), H.ax)));
  // the leg's bearing face (u = -b/2) and the clip face toward it (mid-plane +/- t/2 along the clip's v)
  const legFace = dot(sub(H.c, br.frame.o), br.frame.u) - br.profile.t / 2;   // H.c is mid-leg: -b/2 + t/2
  const cpFaces = [-1, 1].map((sg) => dot(sub(add(cp.frame.o, mul(cp.frame.v, sg * cp.profile.t / 2)), br.frame.o), br.frame.u));
  cFace = Math.max(cFace, Math.min(...cpFaces.map((f) => Math.abs(f - legFace))));
  const k = bolts.find((x) => len(sub(x.head, add(H.c, mul(H.ax, br.profile.t / 2)))) < 1);
  if (!k || k.length !== up5(br.profile.t + cp.profile.t + 16.8)) cBolt.push([nameOf.get(br.member), k?.length]);
  const hp = hostParts(cp);
  const cs = run([br, cp, ...hp]).filter((c) => (c.aPart === br.id || c.bPart === br.id || c.aPart === cp.id || c.bPart === cp.id));
  if (cs.length) cClash.push([nameOf.get(br.member), cs.map((c) => [c.aPart, c.bPart, c.depth])]);
  const into = { ...cp, frame: { ...cp.frame, o: sub(cp.frame.o, mul(cp.frame.x, 1.5)) } };
  if (!run([into, ...hp]).some((c) => c.aPart === into.id || c.bPart === into.id)) cGap.push(nameOf.get(br.member));
}
ok(clipOf.size === 128 && !cBolt.length, '128 clips, one per brace; each frame-end bolt M12 x 30 (grip 5 + 8)', cBolt.slice(0, 5));
ok(cAxis < 0.05, 'frame-end hole on the clip hole axis within 0.05 mm', cAxis);
ok(cFace < 0.05, 'the clip face on the angle leg face within 0.05 mm', cFace);
ok(!cClash.length, 'no clash: angle, clip and the frame member (tolerance 1 mm)', cClash.slice(0, 3));
ok(!cGap.length, 'no gap at the clip foot: moved 1.5 mm into the flange it clashes (all 128)', cGap.slice(0, 5));
// NEGATIVE CONTROL: the angle run on to its old work point (not cut back) clashes with the frame flange
{
  const br = braces.find((p) => roleOf.get(state.members.find((x) => x.id === clipOf.get(nameOf.get(p.member))?.member)?.m3weldTo) === 'rafter');
  const e = engine.get(nameOf.get(br.member)), back = dot(sub(e.piece_start, e.start), br.frame.x);
  const long = { ...br, length: br.length + back, frame: { ...br.frame, o: sub(br.frame.o, mul(br.frame.x, back)) } };
  ok(run([long, ...hostParts(clipOf.get(nameOf.get(br.member)))]).some((c) => c.aPart === long.id || c.bPart === long.id), 'negative control: the angle not cut back clashes with the rafter flange', back);
}
console.log(`flange braces (items 18 / 20): ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
