#!/usr/bin/env node
/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * test-manafe3-clash-thin.mjs — open item 19 (F2 batch 2, user 2026-12-08): clashCheck must find a thin overlap whatever
 * the sample grid's alignment. A 2 mm web (PL2x200 standing on edge along X, like a purlin web) is crossed by a 5 mm plate
 * (PL5x50 on edge, 50 tall, 1 000 long at 45 deg in plan, like a flange-brace leg); the plate is moved along the web in 0.5 mm steps
 * over 30 mm (more than one coarse station spacing, about 22 mm here), so both the alignments the coarse samples find and the ones they
 * miss are covered.
 * Expected by hand: the web's 2 mm all lies inside the 5 mm plate where they cross -> a clash every time; found by the
 * dense pass its depth (depth in one + depth in the other at the deepest common point) is 2 … 3.5 (1 + 2.5); found by the
 * coarse samples it stays as before (the deepest sample's depth in the other, over 1).
 * NEGATIVE CONTROLS: the plate moved 200 mm clear of the sheet -> none; a 5 mm plate lying flat ON the sheet with a
 * 0.5 mm overlap face to face -> none (under tol 1); the same with a 1.5 mm overlap -> one clash, depth 1.5 +- 0.3.
 * Two 2 mm sheets crossing at 45 deg (no point is more than 1 mm inside either) -> a clash, depth 2 (1 + 1).
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = fs.existsSync(path.join(REPO, 'public_html')) ? path.join(REPO, 'public_html/assets/apps/detailcraft/dev') : path.join(REPO, '..', 'app');
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
const { clashCheck } = await mod('clash.js');
const { getProfile } = await mod('profiles.js');
const { frame } = await mod('geom.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 400) : '')); } };

const part = (id, prof, s, e, rotation = 0, voff = 0) => {
  const profile = getProfile(prof), f = frame(s, e, rotation);
  return { id, member: id, conn: null, type: 'plate', profile, profileName: profile.name, material: 'S355', frame: f, voff, length: f.len, start: s, end: e, holes: [], cuts: [], phase: 1 };
};
const run = (parts) => clashCheck({ connections: [], footings: [] }, { parts, bolts: [] }, { tol: 1, thin: true });
const sheet = part('sheet', 'PL2x200', [0, 0, 0], [1000, 0, 0], 90);
ok(sheet.profile.depth === 2 && Math.abs(Math.abs(sheet.frame.u[2]) - 1) < 1e-9, 'the web: 200 tall (u vertical), 2 thick (v across)', [sheet.frame.u, sheet.frame.v]);

// the 5 mm plate: a brace-like plate 1 000 long along the 45 deg line in plan, 50 tall (z -25 … 25), 5 mm thick across
// (its box is long, so the web's coarse stations over that reach are about 20 mm apart: the item 19 situation)
// (it crosses the web at x0, off its own middle, so the stations are not centred on the crossing)
const leg = (x0, y0 = 0) => part('leg', 'PL5x50', [x0 - 150, y0 - 150, 0], [x0 + 557, y0 + 557, 0], 90);
const depths = [], thin = [];
for (let k = 0; k <= 60; k++) {
  const r = run([sheet, leg(500 + k * 0.5)]);
  const c = r.clashes[0];
  depths.push(c ? c.depth : 0); if (c?.pass === 'thin') thin.push(k * 0.5);
}
ok(depths.every((d) => d > 1), 'a clash (over tol 1) in every alignment', depths);
ok(thin.every((x) => { const d = depths[x / 0.5]; return d >= 2 - 0.2 && d <= 3.5 + 0.2; }), 'the dense pass reports depth 2 … 3.5 (one + the other)', depths);
ok(thin.length > 0, 'some alignments are found only by the dense pass (the coarse samples miss them: the old item 19 defect)', thin);
ok(thin.length < 61, 'and some by the coarse samples (both alignments covered)', thin.length);

ok(run([sheet, leg(500, 400)]).clashes.length === 0, 'negative control: 400 mm clear, no clash');
const flat = (ov) => part('pad', 'PL5x50', [400, 1 + 2.5 - ov, 0], [600, 1 + 2.5 - ov, 0], 90);
ok(run([sheet, flat(0.5)]).clashes.length === 0, 'negative control: a plate on the sheet overlapping 0.5 mm, no clash');
const c15 = run([sheet, flat(1.5)]).clashes;
ok(c15.length === 1 && Math.abs(c15[0].depth - 1.5) <= 0.3, 'a plate overlapping 1.5 mm: one clash, depth 1.5', c15);

// two 2 mm webs crossing at 45 deg in plan, both on edge
const sheet2 = part('sheet2', 'PL2x200', [400, -100, 0], [600, 100, 0], 90);
const c2 = run([sheet, sheet2]).clashes;
ok(c2.length === 1 && Math.abs(c2[0].depth - 2) <= 0.2, 'two 2 mm sheets crossing: a clash, depth 2', c2);

// the pass is opt-in (off in the app until the user approves it): without `thin` the old coarse result comes back
const off = [];
for (let k = 0; k <= 60; k++) off.push(clashCheck({ connections: [], footings: [] }, { parts: [sheet, leg(500 + k * 0.5)], bolts: [] }, { tol: 1 }).clashes.length);
ok(off.filter((n) => n === 0).length === thin.length, 'negative control: without thin: true the dense-only alignments are missed again (the app default today)', off);

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
