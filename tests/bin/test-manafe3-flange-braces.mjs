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
ok(braces.length === 128 && braces.every((p) => p.holes.length === 1), '128 flange braces, one bolt hole each', [braces.length]);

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
for (const br of braces) {
  const e = engine.get(nameOf.get(br.member)) || {};
  const H = holeAt(br, br.holes[0]);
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

console.log(`flange braces (items 18 / 20): ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
