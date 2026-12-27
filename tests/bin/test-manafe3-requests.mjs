#!/usr/bin/env node
/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * Request drift (user 2026-11-29, step 2): the engine tests build "building 1" from their own COPY of the app's
 * Building… request (engine/tests/test_app_fixtures.py), and the app tests read the engine output made from it. If a
 * Building… default changes in the app (peb-building.js BUILDING_DEFAULTS, buildingRequest; peb-frame.js apexDefaults,
 * sizesOf) and the copy does not, the two sides test different buildings without noticing. This test builds the app's
 * requests and compares them with the copies FIELD BY FIELD, naming every field that differs.
 *   1. BUILDING1_REQUEST = Building… at its defaults + one door (A 7000 4000 0 4000).
 *   2. BUILDING1_APEX_DEFAULT_REQUEST = a NEW building as Building… starts it: the defaults (grade S355), the frame sizes
 *      the form fills in from the engine's span rules (POST /peb/frame/defaults; the engine test ties the copy's sizes to
 *      them, so they are taken from the copy here, rounded as the form rounds them) and the apex haunch ON (apexDefaults).
 * Negative controls: a copy of peb-building.js with ONE default changed (apex_gap 200 → 250), and a copy of peb-frame.js
 * with the apex rule changed (1.5 → 1.25 × hw_rafter), both in the test mirror: the comparison must fail and name the field.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const MIRROR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = path.dirname(fs.realpathSync(path.join(MIRROR, 'fixtures')));   // the repo (fixtures/ is linked into the mirror)
const APP = path.join(MIRROR, 'public_html/assets/apps/detailcraft/dev');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 900) : '')); } };

/** The engine tests' copies: the json.loads('…') literals of test_app_fixtures.py. */
const py = fs.readFileSync(path.join(ROOT, 'engine/tests/test_app_fixtures.py'), 'utf8');
const copy = (name) => { const m = new RegExp('^' + name + " = json\\.loads\\('(.*)'\\)\\s*$", 'm').exec(py); return m ? JSON.parse(m[1]) : null; };
const ENGINE_DEFAULT = copy('BUILDING1_REQUEST'), ENGINE_APEX = copy('BUILDING1_APEX_DEFAULT_REQUEST');
ok(ENGINE_DEFAULT && ENGINE_APEX, 'the two copies are in engine/tests/test_app_fixtures.py');

/** Every field that differs, by its path: "roof_a.apex_gap: app 250, engine 200"; a missing field reads "(absent)". */
function diff(app, eng, at = '') {
  const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
  if (isObj(app) && isObj(eng)) return [...new Set([...Object.keys(app), ...Object.keys(eng)])].sort().flatMap((k) => diff(app[k], eng[k], at ? at + '.' + k : k));
  if (Array.isArray(app) && Array.isArray(eng) && app.length === eng.length) return app.flatMap((v, i) => diff(v, eng[i], `${at}[${i}]`));
  const show = (v) => (v === undefined ? '(absent)' : JSON.stringify(v));
  return JSON.stringify(app) === JSON.stringify(eng) ? [] : [`${at}: app ${show(app)}, engine ${show(eng)}`];
}

/** The app's two requests, through the given modules (the real ones, or a negative-control copy). */
function requests(B, PF) {
  // item 14 (2026-12-23): the app asks "expandable", default NO = 'rafter'; the engine's two copies are the expandable building (rigid end frames)
  const YES = { end_first: 'frame', end_last: 'frame' };
  const plain = B.buildingRequest({ ...B.BUILDING_DEFAULTS, ...YES, openings: 'A 7000 4000 0 4000' });
  // a new building as the form starts it (peb-building-ui.js load + fill): defaults, grade S355, the span rules' sizes, the apex rule
  const form = { ...B.BUILDING_DEFAULTS, ...YES, grade: 'S355' };
  for (const k of PF.SIZE_FIELDS) form[k] = String(Math.round(ENGINE_APEX.sizes[k] * 10) / 10);
  const ad = PF.apexDefaults(form.span, form.hw_rafter);
  for (const k of PF.APEX_FIELDS) form[k] = String(ad[k]);
  return { plain, apex: B.buildingRequest(form) };
}

const B = await import(pathToFileURL(path.join(APP, 'manafe3/peb-building.js')).href);
const PF = await import(pathToFileURL(path.join(APP, 'manafe3/peb-frame.js')).href);
{
  const { plain, apex } = requests(B, PF);
  const d1 = diff(plain, ENGINE_DEFAULT), d2 = diff(apex, ENGINE_APEX);
  ok(d1.length === 0, 'Building… defaults + the door: the app request = the engine tests\' BUILDING1_REQUEST, field by field', d1);
  ok(d2.length === 0, 'a new building (span-rule sizes, apex haunch ON): the app request = BUILDING1_APEX_DEFAULT_REQUEST, field by field', d2);
  const dn = diff(B.buildingRequest({ ...B.BUILDING_DEFAULTS, openings: 'A 7000 4000 0 4000' }), ENGINE_DEFAULT);
  ok(dn.join(' | ') === 'end_first: app "rafter", engine "frame" | end_last: app "rafter", engine "frame"', 'the defaults themselves differ only by the two end walls: not expandable', dn);
  ok(!('sizes' in plain) && apex.sizes.apex_haunch_length === 1600 && apex.sizes.hw_apex === 600, 'the plain defaults send no sizes (span rules); the new building sends the apex haunch 1600 / 600', apex.sizes);
  ok(Object.keys(plain).length === Object.keys(ENGINE_DEFAULT).length && Object.keys(plain).length > 20, 'the comparison covers every top-level field', Object.keys(plain).length);
  ok(diff({ a: { b: 1 } }, { a: { b: 2 }, c: 3 }).join(' | ') === 'a.b: app 1, engine 2 | c: app (absent), engine 3', 'a difference is named by its field path (and a missing field)');
}

// ---- negative controls: one default changed in a copy of the app module (in the test mirror) ------------------------------------
{
  const src = fs.readFileSync(path.join(APP, 'manafe3/peb-building.js'), 'utf8');
  const was = 'roof_first_a: 0, roof_first_b: 0, apex_gap: 200,';
  ok(src.includes(was), 'peb-building.js has the apex_gap default 200');
  const neg = path.join(APP, 'manafe3/peb-building-negctl.js');
  fs.writeFileSync(neg, src.replace(was, 'roof_first_a: 0, roof_first_b: 0, apex_gap: 250,'));
  try {
    const { plain, apex } = requests(await import(pathToFileURL(neg).href), PF);
    const d1 = diff(plain, ENGINE_DEFAULT), d2 = diff(apex, ENGINE_APEX);
    ok(d1.length === 2 && d1.every((x) => /^roof_[ab]\.apex_gap: app 250, engine 200$/.test(x)), 'negative control: apex_gap 250 in a copy → the defaults request differs at roof_a.apex_gap and roof_b.apex_gap', d1);
    ok(d2.length === 2 && d2[0].startsWith('roof_a.apex_gap'), 'negative control: … and the new-building request too', d2);
  } finally { fs.rmSync(neg, { force: true }); }
}
{
  const src = fs.readFileSync(path.join(APP, 'manafe3/peb-frame.js'), 'utf8');
  const was = 'hw_apex: Math.round(1.5 * Number(hwRafter) / 50) * 50';
  ok(src.includes(was), 'peb-frame.js has the apex rule 1.5 × hw_rafter');
  const neg = path.join(APP, 'manafe3/peb-frame-negctl.js');
  fs.writeFileSync(neg, src.replace(was, 'hw_apex: Math.round(1.25 * Number(hwRafter) / 50) * 50'));
  try {
    const { plain, apex } = requests(B, await import(pathToFileURL(neg).href));
    const d2 = diff(apex, ENGINE_APEX);
    ok(diff(plain, ENGINE_DEFAULT).length === 0 && JSON.stringify(d2) === JSON.stringify(['sizes.hw_apex: app 500, engine 600']),
      'negative control: the apex rule 1.25 in a copy → only the new-building request differs, at sizes.hw_apex (500 vs 600)', d2);
  } finally { fs.rmSync(neg, { force: true }); }
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
