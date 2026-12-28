#!/usr/bin/env node
/* Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). */
/**
 * test-manafe3-merge017.mjs — what the DetailCraft 0.17.0 merge must keep for built-up members (docs/reports/detailcraft-0.17.md):
 *  1. a hole in a shaped web is on a face the web has: no warning, and its NC file is written (negative control: a top flange hole on it)
 *  2. the field connection sheets show a built-up member whole: its flanges are no plates of the joint, no detail is smaller than 1:20
 *  3. those sheets are stamped NOT FOR ISSUE when the building has connection parts
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(REPO, 'public_html/assets/apps/detailcraft/dev');
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
(await mod('i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Model, emptyState } = await mod('model.js'), { build } = await mod('build.js'), { markParts } = await mod('marks.js');
const { missesSteel } = await mod('profiles.js'), { ncRefusal } = await mod('nc1.js');
const { fieldTypes } = await mod('field-details.js'), { fieldSheets, drawingSet, M3_PREVIEW_STAMP } = await mod('drawings.js');
const B = await mod('manafe3/peb-building.js'), CP = await mod('manafe3/conn-parts.js');
const FX = (n) => JSON.parse(fs.readFileSync(path.join(REPO, 'fixtures/manafe3', n), 'utf8'));
const m = new Model(emptyState('f'));
m.change('b', (tx) => B.applyBuilding(tx, FX('building1-sized-result.json'), { ...B.BUILDING_DEFAULTS, name: 'B1' }));
m.change('c', (tx) => CP.applyConnections(tx, FX('building1-sized-connections.json'), 'B1'));
const b = build(m.state), k = markParts(b, m.state);

const webs = b.parts.filter((p) => p.profile.kind === 'SPL' && p.holes.length);
ok(webs.length > 0 && !b.problems.some((p) => /hole is on a face/.test(p.text)), '1: no warning for the holes in the shaped webs', b.problems.map((p) => p.text));
ok(webs.every((p) => !ncRefusal(p)), '1: the NC file of each is written', webs.map(ncRefusal));
ok(webs.length > 0 && missesSteel(webs[0].profile, { face: 'top' }), '1: a flange hole on a web is still refused (negative control)');

const types = fieldTypes(m.state, b, k), all = types.flatMap((g) => g.plates.map((p) => p.id));
ok(types.length > 0 && !all.some((id) => /\.s\d+\.(web|top|bot)$/.test(id)), '2: no flange among the plates of a joint', all);
const knee = types.find((g) => g.parts[0].type === 'column' && g.parts[1]?.type === 'beam' && g.plates.length);
ok(knee && knee.pieces.length >= 4 && knee.main.win[3] - knee.main.win[2] < 1500, '2: the knee shows the flanges of the column and the rafter, and only the joint (the column is 6 m)', knee && [knee.pieces.length, knee.main.win]);
const scales = fieldSheets(m.state, b, k, types).flatMap((s) => s.S.items.filter((i) => i.k === 'text' && /^Bolted joint/.test(i.s)).map((i) => Number(i.s.split('1:')[1])));
ok(scales.length === types.length && scales.every((s) => s <= 20), '2: every detail at 1:20 or larger', scales);

const set = drawingSet(m.state, b, k, { m3: {} }).sheets.filter((s) => s.id.startsWith('field:'));
ok(set.length > 0 && set.every((s) => s.items.some((i) => i.s === M3_PREVIEW_STAMP)), '3: each field sheet is stamped NOT FOR ISSUE', set.length);
console.log(`test-manafe3-merge017: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
