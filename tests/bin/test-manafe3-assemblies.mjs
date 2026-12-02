#!/usr/bin/env node
/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * test-manafe3-assemblies.mjs — the field test TEST-WH-30x45 (user 2026-11-29, decision 3 and F1 build step 4), adapted to the
 * F1 code (user 2026-12-02; the prototype's version, outside the repo, expected every cleat attached and set.problems).
 *
 * 1. Welded plates in the assembly of the piece they sit on — the host found from GEOMETRY ALONE, never from host_id or
 *    m3weldTo: a cleat's foot (its start end: the middle and both edges, ± b / 2 across) touches a built-up part when every
 *    foot point is within 1 mm of that part's steel (its own cross-section / web outline, written here, not attach.js's).
 *      - foot on steel → the cleat is in the assembly of that piece's main part (the web of the shipping piece it touches);
 *      - foot on no steel → the cleat is loose (its own main part) and flagged NOT ATTACHED (m3na; item 28).
 *    building1 (the field test's model, with its opening): 170 on steel, 26 on none (the approved s4 / F1 values). The 4 cleats
 *    above the wind-column tops are fixed (decision 3: "fixed, not exempted"): long cleats with their foot on the rafter web,
 *    attached. A cap plate caps its wind column: the middle of one face on steel at the END of exactly one member (it also
 *    touches the rafter that sits on it, and under the ridge the rafters' ends, so plain contact is ambiguous): the member whose
 *    axis is along the plate's normal (± 10°) → in that piece's assembly.
 *    Also apex (170 / 26) and post-and-beam (166 / 30).
 * 2. Bolted parts stay loose: every flange brace (128 L50x5 on building1) and every rod (80 sag rods, 4 ridge ties, 16 roof and
 *    8 wall braces: 108) is its own main part with nothing attached to it; purlins, girts and eave struts are their own assemblies.
 * 3. Silent omission (decision 3): every built-up assembly mark is NOT DRAWN on the first GA sheet of the set and in Problems.
 * Negative controls (the same checks on altered results): a cleat moved to another piece's assembly, a loose cleat put into an
 * assembly, a flange brace and a rod put into a rafter's assembly, a cleat 5 mm off its host's steel (geometry), one built-up
 * mark left out of the notes → each makes its check fail.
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
const { markParts } = await mod('marks.js');
const { drawingSet } = await mod('drawings.js');
const { f1Problems } = await mod('manafe3/f1-outputs.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
const fx = (n) => JSON.parse(fs.readFileSync(path.join(REPO, 'fixtures/manafe3', n), 'utf8'));

// ---- geometry, written for this test -------------------------------------------------------------------------------------------
const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const addv = (a, d, s) => a.map((v, i) => v + s * d[i]);
/** distance from (p, q) to a closed 2D polygon (0 inside): ray-crossing parity and the nearest edge */
function poly2(p, q, P) {
  let inside = false, best = Infinity;
  for (let i = 0; i < P.length; i++) {
    const [x1, y1] = P[i], [x2, y2] = P[(i + 1) % P.length];
    if ((y1 > q) !== (y2 > q) && p < x1 + (q - y1) * (x2 - x1) / (y2 - y1)) inside = !inside;
    const dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((p - x1) * dx + (q - y1) * dy) / L)) : 0;
    best = Math.min(best, Math.hypot(p - x1 - t * dx, q - y1 - t * dy));
  }
  return inside ? 0 : best;
}
/** distance (mm) from a world point to a built-up plate part: a flat plate (PL: its cross-section b × t, extruded along its
 *  length) or a shaped web (SPL: its outline in the length / depth plane, thickness t) */
function steelDist(P, q) {
  const r = sub(P, q.frame.o), x = dot(r, q.frame.x), u = dot(r, q.frame.u), v = dot(r, q.frame.v), pr = q.profile;
  if (pr.kind === 'SPL') return Math.hypot(poly2(x, v, pr.outline), Math.max(0, Math.abs(u) - pr.t / 2));
  if (pr.kind !== 'PL') throw new Error('unexpected built-up part ' + pr.kind);
  const off = Math.max(0, -x, x - q.length);
  return Math.hypot(off, Math.max(0, Math.abs(u) - pr.b / 2), Math.max(0, Math.abs(v - (q.voff || 0)) - pr.t / 2));
}
const TOL = 1;   // mm, the contact rule

/** The geometric host of every cleat and cap plate: { id → main part id of the piece its foot / face is on, or null } */
function geometricHosts(state, built) {
  const bu = built.parts.filter((p) => p.builtUp);
  const mainOf = (p) => { let q = p, g = 0; while (q.attachTo && built.byId.get(q.attachTo) && g++ < 10) q = built.byId.get(q.attachTo); return q.id; };
  const out = new Map(), gap = new Map();
  for (const m of state.members) {
    if (m.m3role !== 'cleat' && m.m3role !== 'cap_plate') continue;
    const part = built.byId.get(m.id);
    let pts;
    if (m.m3role === 'cleat') pts = [[0], [-part.profile.b / 2], [part.profile.b / 2]].map(([a]) => addv(part.start, part.frame.u, a));
    else { const mid = part.start.map((s, i) => (s + part.end[i]) / 2); pts = [-part.profile.t / 2, part.profile.t / 2].map((a) => addv(mid, part.frame.v, a)); }
    let host = null, best = Infinity;
    if (m.m3role === 'cleat') {        // every foot point on one member's steel; the piece = the part under the foot's middle
      const near = (P) => bu.map((q) => ({ q, d: steelDist(P, q) })).sort((a, b) => a.d - b.d)[0];
      const n = pts.map(near), worst = Math.max(...n.map((x) => x.d));
      best = worst;
      if (worst <= TOL && n.every((x) => x.q.member === n[0].q.member)) host = mainOf(n[0].q);
    } else {   // a face middle on steel AT THE END of a member: a cap plate caps its member's end. It also touches the rafter
      // that sits on it (mid-length), so contact alone is ambiguous; one member's end, or no host
      const ends = new Set();
      for (const P of pts) for (const q of bu) {
        const d = steelDist(P, q), x = dot(sub(P, q.frame.o), q.frame.x);
        best = Math.min(best, d);
        const square = Math.abs(dot(q.frame.x, part.frame.v)) > Math.cos(Math.PI / 18);   // the member's axis along the plate's normal (± 10°)
        if (d <= TOL && square && (Math.abs(x) <= TOL || Math.abs(x - q.length) <= TOL)) ends.add(mainOf(q));
      }
      if (ends.size === 1) host = [...ends][0];
    }
    out.set(m.id, host); gap.set(m.id, best);
  }
  return { hosts: out, gap };
}

/** check 1 on (state, built, asmOf): returns the counts and the lists of disagreements */
function plateCheck(state, built, asmOf, geo) {
  const r = { onSteel: 0, onNone: 0, wrong: [], looseNotFlagged: [], capsIn: 0 };
  for (const m of state.members) {
    if (m.m3role !== 'cleat' && m.m3role !== 'cap_plate') continue;
    const host = geo.hosts.get(m.id), asm = asmOf.get(m.id), part = built.byId.get(m.id);
    if (host) {
      if (m.m3role === 'cleat') r.onSteel++; else if (asm === host) r.capsIn++;
      if (asm !== host) r.wrong.push({ plate: m.name, asm, host });
    } else {
      if (m.m3role === 'cleat') r.onNone++;
      if (asm !== m.id) r.wrong.push({ plate: m.name, asm, host: 'none (loose)' });
      if (!part.m3na) r.looseNotFlagged.push(m.name);
    }
  }
  return r;
}

/** check 2: bolted parts loose, nothing attached to them */
function looseCheck(state, asmOf) {
  const attachedTo = new Set([...asmOf].filter(([id, main]) => id !== main).map(([, main]) => main));
  const bolted = state.members.filter((x) => /^(flange_brace|sag_rod|ridge_tie|roof_brace|wall_brace|endwall_brace)$/.test(x.m3role));
  const cf = state.members.filter((x) => /^(purlin|ridge_purlin|eave_strut|girt|gable_girt)$/.test(x.m3role));
  return { bad: bolted.filter((x) => asmOf.get(x.id) !== x.id || attachedTo.has(x.id)).map((x) => x.name), cfBad: cf.filter((x) => asmOf.get(x.id) !== x.id).map((x) => x.name), cf: cf.length };
}

function load(file, opts = {}) {
  const m = new Model(emptyState('t'));
  m.change('PEB building', (tx) => B.applyBuilding(tx, fx(file), { ...B.BUILDING_DEFAULTS, ...opts }));
  return m;
}

const CASES = [
  // [name, file, options, cleats on steel, on none, cap plates]
  ['building1 (the field test: with its opening)', 'building1.json', { openings: 'A 7000 4000 0 4000' }, 170, 26, 6],
  ['apex', 'building1-apex-result.json', {}, 170, 26, 6],
  ['post-and-beam', 'building1-post-beam.json', {}, 166, 30, 10],
];
let B1 = null;
for (const [name, file, opts, nOn, nNone, nCaps] of CASES) {
  const m = load(file, opts), state = m.state, built = build(state), marks = markParts(built), geo = geometricHosts(state, built);
  if (!B1) B1 = { m, state, built, marks, geo };
  const r = plateCheck(state, built, marks.asmOf, geo);
  ok(r.onSteel === nOn && r.onNone === nNone, `${name}: cleats with the foot on steel / on none (geometry) = ${nOn} / ${nNone}`, [r.onSteel, r.onNone]);
  ok(r.wrong.length === 0, `${name}: every cleat on steel is in that piece's assembly, every other one loose; cap plates on their piece`, r.wrong.slice(0, 4));
  ok(r.capsIn === nCaps, `${name}: ${nCaps} cap plates in the assembly of the piece they lie on`, r.capsIn);
  ok(r.looseNotFlagged.length === 0, `${name}: every loose plate flagged NOT ATTACHED`, r.looseNotFlagged.slice(0, 4));
  // the contact rule is not marginal: attached feet touch, loose ones are clearly off the steel
  const isCleat = new Set(state.members.filter((x) => x.m3role === 'cleat').map((x) => x.id));
  const g = [...geo.gap].filter(([id]) => isCleat.has(id)).map(([id, d]) => ({ d, on: !!geo.hosts.get(id) }));
  const maxOn = Math.max(...g.filter((x) => x.on).map((x) => x.d)), minOff = Math.min(...g.filter((x) => !x.on).map((x) => x.d));
  ok(maxOn <= 0.01 && minOff > 20, `${name}: contact is clear-cut (cleats: on steel ≤ 0.01 mm, off steel > 20 mm)`, [maxOn, minOff]);
  const L = looseCheck(state, marks.asmOf);
  ok(L.bad.length === 0, `${name}: flange braces and rods are their own main parts, nothing attached`, L.bad.slice(0, 5));
  ok(L.cf > 0 && L.cfBad.length === 0, `${name}: purlins / girts / eave struts are their own assemblies`, L.cfBad.slice(0, 5));
}

// ---- building1, the field test's counts ---------------------------------------------------------------------------------------
{
  const { state, built, marks, geo } = B1;
  const n = (re) => state.members.filter((x) => re.test(x.m3role || '')).length;
  ok(state.members.filter((x) => x.bu).length === 26, 'built-up members: 10 columns + 10 rafters + 6 wind columns', state.members.filter((x) => x.bu).length);
  const fb = state.members.filter((x) => x.m3role === 'flange_brace');
  ok(fb.length === 128 && fb.every((x) => x.profile === 'L50x5'), '128 flange braces, all L50x5', [fb.length, [...new Set(fb.map((x) => x.profile))]]);
  ok(n(/^sag_rod$/) === 80 && n(/^ridge_tie$/) === 4 && n(/^roof_brace$/) === 16 && n(/^wall_brace$/) === 8, '108 rods: 80 sag rods, 4 ridge ties, 16 roof braces, 8 wall braces',
    [n(/^sag_rod$/), n(/^ridge_tie$/), n(/^roof_brace$/), n(/^wall_brace$/)]);
  // the 4 cleats above the wind-column tops: fixed (long cleats on the rafter web), attached, not exempted
  const long = state.members.filter((x) => x.m3role === 'cleat' && x.m3nd);
  const rafterMain = (id) => { const p = built.byId.get(id); return p && state.members.find((x) => x.id === p.member)?.m3role === 'rafter'; };
  ok(long.length === 4 && long.every((x) => geo.hosts.get(x.id) && rafterMain(marks.asmOf.get(x.id))), 'the 4 cleats above the wind-column tops: long cleats with the foot on a rafter web, attached',
    long.map((x) => [x.name, marks.asmOf.get(x.id)]));

  // ---- 3. NOT DRAWN on the set and in Problems
  const set = drawingSet(state, built, marks, { date: '2026-11-29' });
  const buMarks = marks.assemblies.filter((a) => built.byId.get(a.ids[0])?.builtUp).map((a) => a.mark).sort();
  const mixed = marks.assemblies.filter((a) => new Set(a.ids.map((id) => !!built.byId.get(id)?.builtUp)).size > 1);
  ok(mixed.length === 0, 'no assembly mixes built-up and rolled main parts (ids[0] is representative)', mixed.map((a) => a.mark));
  const drawn = new Set(set.sheets.filter((s) => s.kind === 'assembly').map((s) => s.id.slice('assembly:'.length)));
  const notDrawn = buMarks.filter((k) => !drawn.has(k));
  ok(notDrawn.length === buMarks.length && buMarks.length > 0, 'no built-up assembly has an assembly sheet yet (F3)', { buMarks, drawn: [...drawn].filter((k) => buMarks.includes(k)) });
  const text = (s) => s.items.filter((it) => it.k === 'text').map((it) => String(it.s)).join('\n');
  const listed = (txt, ks) => /NOT DRAWN/.test(txt) && ks.every((k) => new RegExp('(^|[^A-Za-z0-9])' + k + '([^A-Za-z0-9]|$)').test(txt));
  const ga = set.sheets.find((s) => s.kind !== 'index' && text(s).includes('NOTES (F1'));
  ok(ga && listed(text(ga), notDrawn), 'every built-up assembly not drawn is listed as NOT DRAWN on the first GA sheet', { sheet: ga?.id, notDrawn });
  const pr = f1Problems(state, built, marks).filter((p) => /NOT DRAWN/.test(p.text));
  ok(pr.length === 1 && listed(pr[0].text, notDrawn), 'and in Problems (one NOT DRAWN entry with every mark)', pr.map((p) => p.text));

  // ---- negative controls: the same checks on altered results
  const firstOn = state.members.find((x) => x.m3role === 'cleat' && geo.hosts.get(x.id));
  const firstOff = state.members.find((x) => x.m3role === 'cleat' && !geo.hosts.get(x.id));
  const otherMain = [...new Set(geo.hosts.values())].find((h) => h && h !== geo.hosts.get(firstOn.id));
  const alt = (id, main) => new Map([...marks.asmOf, [id, main]]);
  ok(plateCheck(state, built, alt(firstOn.id, otherMain), geo).wrong.length === 1, 'negative control: a cleat in another piece\'s assembly → found');
  ok(plateCheck(state, built, alt(firstOff.id, otherMain), geo).wrong.length === 1, 'negative control: a loose cleat put into an assembly → found');
  const fb0 = fb[0], rod0 = state.members.find((x) => x.m3role === 'sag_rod');
  ok(looseCheck(state, alt(fb0.id, otherMain)).bad.length === 1, 'negative control: a flange brace in a rafter assembly → found');
  ok(looseCheck(state, alt(rod0.id, otherMain)).bad.length === 1, 'negative control: a sag rod in a rafter assembly → found');
  ok(looseCheck(state, new Map([...marks.asmOf, [firstOn.id, fb0.id]])).bad.includes(fb0.name), 'negative control: a plate attached TO a flange brace → found');
  // geometry: the same cleat 5 mm off its host's steel (along its own length) has no geometric host
  const moved = new Model(emptyState('t'));
  moved.change('b', (tx) => B.applyBuilding(tx, fx('building1.json'), { ...B.BUILDING_DEFAULTS, openings: 'A 7000 4000 0 4000' }));
  const mm = moved.state.members.find((x) => x.name === firstOn.name && x.m3role === 'cleat' && dot(sub(x.start, firstOn.start), sub(x.start, firstOn.start)) < 1e-6);
  const dir = sub(mm.end, mm.start), Ld = Math.hypot(...dir), sh = dir.map((v) => (5 * v) / Ld);
  moved.change('move', (tx) => tx.updateMember(mm.id, { start: addv(mm.start, sh, 1), end: addv(mm.end, sh, 1) }));
  const bm = build(moved.state), gm = geometricHosts(moved.state, bm);
  ok(gm.hosts.get(mm.id) === null && gm.gap.get(mm.id) > 4, 'negative control: a cleat 5 mm off its host\'s steel → no geometric host', gm.gap.get(mm.id));
  const one = notDrawn[0], cut = (s) => s.split(new RegExp('(^|[^A-Za-z0-9])' + one + '(?=[^A-Za-z0-9]|$)')).join('$1');
  ok(!listed(cut(text(ga)), notDrawn), 'negative control: one built-up mark left out of the notes → found');
}

console.log(`test-manafe3-assemblies: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
