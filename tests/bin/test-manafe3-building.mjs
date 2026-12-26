#!/usr/bin/env node
/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * "PEB building…" mapping (app/manafe3/peb-building.js) with the engine's real answer for building 1 + a door
 * (fixtures/manafe3/building1.json, made by engine/peb/building.py; engine tests check its geometry by hand).
 *
 * Hand counts: 430 members (424 + the door: 3 girt rows each cut into one more piece, 2 jambs, 1 header) and 196 cleats
 * (150 on frames + 46 gable-girt cleats on the wind / corner columns). 424 = the 364 of 2026-11-05 + 60 flange braces added
 * since (fixture regenerated 2026-11-24, user-approved): 28 wind-column braces from the gable girts (5cd76e6c), 12 end-frame
 * rafter braces (192a153f), 16 ridge braces (9dfb7246), 4 at the purlin nearest each wind-column top (6d57e107); the 8
 * eave-end roof-brace segments start at the first purlin past the knee (867b6893); 24 strut cleats PL12x100 (96d8a582).
 * Parts: main frames 5 × (2 columns × 3 + 2 rafters × 2 segments × 3) = 90; wind columns 6 × 3 = 18; the other
 * 430 − 20 − 6 = 404 members one part each (incl. 6 cap plates); 196 cleats → 90 + 18 + 404 + 196 = 708 parts.
 * Wind column WF1 (y 6 000, top 6 163.835): flanges 150×8 cut across along the roof (0.1): a trapezoid, x 0 → L ∓ 7.5 at
 * w = ∓75; area = 150 × 6 163.835 → 150 × 6 163.835 × 8 × 7.85e-6 = 58.063 kg.
 * A girt cleat (wall A): PL8x100 from (x, 0, z + 5) to (x, −180, z + 5), its width along X → its section u = ±X.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(REPO, 'public_html/assets/apps/detailcraft/dev');
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
const B = await mod('manafe3/peb-building.js');
const { Model, emptyState, readModel } = await mod('model.js');
const { build } = await mod('build.js');
const { markParts } = await mod('marks.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
const throwsMsg = (f, re) => { try { f(); return 'no throw'; } catch (e) { return re.test(e.message) ? true : e.message; } };
const RES = JSON.parse(fs.readFileSync(path.join(REPO, 'fixtures/manafe3/building1.json'), 'utf8'));

// ---- 1. the form → request ------------------------------------------------------------------------------------------
{
  const f = Object.fromEntries(Object.entries(B.BUILDING_DEFAULTS).map(([k, v]) => [k, String(v)]));
  const body = B.buildingRequest({ ...f, braced_bays: '1, 4', lap: '500', openings: 'A 7000 4000 0 4000\nfirst 9000 6000 0 4500' });
  ok(body.span === 24000 && body.n_bays === 4 && body.roof_a.spacing === 1250 && body.roof_b.apex_gap === 200 && body.wall_a.first === 1250, 'numbers', body);
  ok(JSON.stringify(body.braced_bays) === '[1,4]' && body.fixed_lap === 500 && body.bolt === 'M12' && body.end_first === 'rafter' && body.end_last === 'rafter' && B.buildingRequest({ ...f, end_last: 'frame' }).end_last === 'frame', 'bays, lap, bolt, end walls (item 14: not expandable by default)');
  ok(body.openings.length === 2 && body.openings[1].wall === 'first' && body.openings[0].height === 4000, 'openings parsed', body.openings);
  ok(B.buildingRequest(f).braced_bays === null && B.buildingRequest(f).fixed_lap === null && !('sizes' in B.buildingRequest(f)), 'empty fields → the engine\'s defaults');
  ok(throwsMsg(() => B.parseOpenings('C 1 2 3 4'), /Opening line 1/) === true && throwsMsg(() => B.parseBays('1, x'), /Braced bays/) === true, 'bad text refused');
  // open item 15: the roof panel — blank (the default) = not given: no roof_type in the request (the engine's strict
  // rule, flagged) and the visible flag; through_fastened / standing_seam pass through; anything else is refused
  ok(B.BUILDING_DEFAULTS.roof_type === '' && !('roof_type' in B.buildingRequest(f)), 'roof panel blank → absent from the request', B.buildingRequest(f).roof_type);
  ok(B.roofTypeFlag(f) === B.ROOF_TYPE_BLANK_FLAG && /strict/.test(B.ROOF_TYPE_BLANK_FLAG), 'blank → the visible flag');
  ok(B.buildingRequest({ ...f, roof_type: 'through_fastened' }).roof_type === 'through_fastened' && B.roofTypeFlag({ ...f, roof_type: 'through_fastened' }) === null, 'through_fastened passes, no flag');
  ok(B.buildingRequest({ ...f, roof_type: 'standing_seam' }).roof_type === 'standing_seam', 'standing_seam passes');
  ok(throwsMsg(() => B.buildingRequest({ ...f, roof_type: 'sandwich' }), /Roof panel/) === true, 'an unknown roof panel is refused');
  ok(JSON.stringify(B.ROOF_TYPES) === '["","through_fastened","standing_seam"]', 'the three choices of the form');
}

// ---- 2. the engine's building into a model ---------------------------------------------------------------------------
const m = new Model(emptyState('t'));
const mine = m.change('mine', (tx) => tx.addMember({ type: 'beam', profile: 'IPE300', material: 'S355', start: [0, -3000, 3000], end: [6000, -3000, 3000] }));
const spec = { ...B.BUILDING_DEFAULTS, openings: 'A 7000 4000 0 4000' };
const r = m.change('PEB building', (tx) => B.applyBuilding(tx, RES, spec));
ok(r.members === 430 && r.cleats === 196 && r.replaced === 0, 'members and cleats added', r);
const b = build(m.state);
ok(b.problems.length === 0, 'the whole building builds without problems', b.problems.slice(0, 5));
// N6 (2026-12-23): + 128 flange-brace clips, one part each (708 -> 836)
ok(b.parts.length === 708 + 128 + 1 && m.state.members.filter((x) => x.m3role === 'brace_clip').length === 128, '836 parts by hand: 708 + 128 clips (+ my own beam)', b.parts.length);
{
  const gc = m.state.members.find((x) => x.name === 'Cleat GA1' && x.start[0] === 6000);
  const part = b.byId.get(gc.id);
  ok(Math.abs(Math.abs(part.frame.u[0]) - 1) < 1e-9 && part.length === 180 && part.holes.length === 2, 'girt cleat: width along X, 180 long, 2 holes', { u: part.frame.u, L: part.length });
  const pieces = m.state.members.filter((x) => x.name === 'RA1-2');
  // + 2 flange-brace bolt holes (items 20 / 18, 2026-12-16): the braces from frame 6 000 toward +X (bolt at x 6 804.0) and from
  // 12 000 toward −X (11 196.0); the other two of these pairs end at 5 196.0 and 12 804.0, outside the piece
  ok(pieces.length === 1 && pieces[0].holes.length === 16, 'purlin piece 5 400 → 12 600: 12 frame/lap holes + 2 sag-rod holes (row 9 000: x 8 960, 9 040) + 2 flange-brace holes', pieces[0]?.holes.length);
  const fbh = pieces[0].holes.filter((h) => h.x > 1300 && h.x < 1500 || h.x > 5700 && h.x < 5900).map((h) => h.x + 5400);
  ok(fbh.length === 2 && Math.abs(fbh[0] - 6801.9) < 0.1 && Math.abs(fbh[1] - 11193.857) < 0.1, 'the brace holes at x 6 801.9 / 11 193.9 (the bolt 6 804.0 / 11 196.0, gauge line 3 off at 45°: ∓2.1)', fbh);
  const mk = markParts(b);
  ok(mk.parts.length > 20 && mk.assemblies.length > 5, 'marks made', [mk.parts.length, mk.assemblies.length]);
}

// ---- 3. edit = replace the generated members only; save and open keep everything ----------------------------------------
{
  const r2 = m.change('PEB building', (tx) => B.applyBuilding(tx, RES, spec, { id: r.id }));   // field fix 8: regenerate THIS building
  ok(r2.replaced === 430 + 196 + 128 && r2.clips === 128 && m.state.members.length === 430 + 196 + 128 + 1 && m.state.members.some((x) => x.id === mine), 'regenerating replaces the generated members, mine stays', r2);
  const back = readModel(m.toJSON());
  ok(back.warnings.length === 0 && back.state.members.length === 755 && back.state.members.filter((x) => x.gen === 'peb:B1').length === 754 && back.state.m3fbolts?.B1?.length === 264, 'save / open keep the members and their gen tag', back.warnings);
  ok(back.state.m3buildings?.length === 1 && back.state.m3buildings[0].id === 'B1' && back.state.m3buildings[0].spec.openings === 'A 7000 4000 0 4000', 'the building inputs are kept for "Edit building" (m3buildings, field fix 8)');
  m.undo();
  ok(m.state.members.length === 755, 'one undo step per building edit');
}
{
  const wc = m.state.members.find((x) => x.name === 'WF1');
  const f = build(m.state).byId.get(wc.id + '.s1.top');
  const o = f.profile.outline, L = 6163.835;
  ok(f.profile.kind === 'SPL' && Math.abs(o[1][0] - (L - 7.5)) < 1e-3 && Math.abs(o[2][0] - (L + 7.5)) < 1e-3 && o[0][1] === -75 && o[2][1] === 75, 'wind column flange: a trapezoid cut along the roof', o);
  ok(Math.abs(f.weight - 58.063) < 1e-3, 'its weight by hand 58.063 kg', f.weight);
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
