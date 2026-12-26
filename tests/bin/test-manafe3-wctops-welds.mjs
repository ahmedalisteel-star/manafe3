#!/usr/bin/env node
/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * test-manafe3-wctops-welds.mjs — the wind-column tops (D5 / D7, 2026-12-23) and the weld rows (app/manafe3/welds.js) in the model.
 *
 * Expected values by hand or from the engine (Python), never from the app code tested:
 *   side column WF1: its web stops 35 mm (square to the slope, less the flange slope) under the rafter's bottom flange: 6268.354 -> 6243.404;
 *     ridge column WF2: 70 mm under the end plates' lower edge (6800): 6868.354 -> 6730.
 *   bolts M16 at z 6195 / 6655, x -+35: the web hole, the washer hole and the bolt on one line; the clip slot lets the roof go 28.7 down (room over the bolt) + 24.2 up (room under it).
 *   NC1 of the column's web: two 18 mm holes, 6195 from its foot (the column starts at z 0), 70 mm apart.
 *   welds: every part that is attached to another has a row; the 532 engine rows are kept; sizes the engine leaves out stay BLANK.
 * NEGATIVE CONTROLS: a row taken out of m3welds comes back as BLANK / NOT DESIGNED, never as the old size; removing the connection
 * parts brings the cap plates back; a bad row in a file is dropped.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = fs.existsSync(path.join(REPO, 'public_html')) ? path.join(REPO, 'public_html/assets/apps/detailcraft/dev') : path.join(REPO, '..', 'app');
const FIXD = fs.existsSync(path.join(REPO, 'fixtures')) ? path.join(REPO, 'fixtures/manafe3') : path.join(REPO, '..', 'fixtures/manafe3');
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const near = (a, b, tol = 0.05) => Math.abs(a - b) <= tol;

const Bld = await mod('manafe3/peb-building.js'), CP = await mod('manafe3/conn-parts.js'), W = await mod('manafe3/welds.js');
const { Model, emptyState } = await mod('model.js'), { build } = await mod('build.js'), { markParts } = await mod('marks.js');
const WL = await mod('weld-list.js'), NC = await mod('nc1.js'), { holeGeom } = await mod('drawings.js');
const CON = JSON.parse(fs.readFileSync(path.join(FIXD, 'building1-sized-connections.json'), 'utf8'));
const RES = JSON.parse(fs.readFileSync(path.join(FIXD, 'building1-sized-result.json'), 'utf8'));
const model = new Model(emptyState('wctops'));
model.change('PEB building', (tx) => Bld.applyBuilding(tx, RES, { ...Bld.BUILDING_DEFAULTS, name: 'B1' }));
const capsBefore = build(model.state).parts.filter((p) => /^W[FL]\d-CAP$/.test(model.state.members.find((m) => m.id === p.member)?.name || '')).length;
let sum;
model.change('Connection parts', (tx) => { sum = CP.applyConnections(tx, CON, 'B1'); });
const st = model.state, b = build(st), marks = markParts(b);
const mem = (n) => st.members.find((m) => m.name === n), part = (n) => b.byId.get(mem(n)?.id), nameOf = (p) => st.members.find((m) => m.id === p?.member)?.name;

// ---- 1. the columns stop short, the cap plates are not built ------------------------------------------------------------------
ok(sum.tops === 6 && capsBefore === 6, '6 tops; 6 cap plates before them', [sum.tops, capsBefore]);
for (const [n, len] of [['WF1', 6243.404], ['WF2', 6730], ['WF3', 6243.404], ['WL1', 6243.404], ['WL2', 6730], ['WL3', 6243.404]]) {
  const web = b.parts.find((p) => p.member === mem(n).id && p.profile.kind === 'SPL');
  ok(web && near(web.frame.o[2] + web.length, len), `${n}: the web ends at ${len}`, web && web.length);
  ok(mem(n + '-CAP').m3off === true && !b.parts.some((p) => p.member === mem(n + '-CAP').id), `${n}: its cap plate is kept in the model, not built`);
}

// ---- 2. holes, slots, bolts on one line --------------------------------------------------------------------------------------
for (const [n, z, up, down] of [['WF1', 6195, 28.7, 24.23], ['WF2', 6655, 62.38, 49.36]]) {
  const web = b.parts.find((p) => p.member === mem(n).id && p.profile.kind === 'SPL');
  const at = (p) => p.holes.map((h) => holeGeom(p, h).c).map((c) => [c[0], c[2]]).sort((x, y) => x[0] - y[0]);
  const hw = at(web), hs = at(part(n + '-T-SW'));
  ok(hw.length === 2 && [-35, 35].every((x, i) => near(hw[i][0], x) && near(hw[i][1], z)), `${n}: 2 web holes at x -+35, z ${z}`, hw);
  ok(hs.length === 2 && [-35, 35].every((x, i) => near(hs[i][0], x) && near(hs[i][1], z)), `${n}: the washer's holes on the same lines`, hs);
  ok((st.bolts || []).filter((q) => q.d === 16 && near(q.head[2], z)).length === (n === 'WF1' ? 8 : 4), `${n}: M16 bolts at z ${z}`, (st.bolts || []).filter((q) => q.d === 16).map((q) => q.head));
  // the slot in world z: its outline's points are the round ends' centres' heights (r 9); an M16's centre goes 9 - 8 = 1 mm past them
  const cl = part(n + '-T-CL'), inner = cl.outline?.inner || [];
  const zs = inner.map((l) => l.map(([x, y]) => cl.frame.o[2] + cl.frame.x[2] * x + cl.frame.u[2] * y));
  ok(inner.length === 2 && zs.every((q) => Math.max(...q) + 1 >= z + up && Math.min(...q) - 1 <= z - down), `${n}: both slots let the clip go ${up} down and ${down} up past the bolt`, zs.map((q) => [Math.min(...q), Math.max(...q)]));
  ok(cl.weight < 0.01 * 15 * cl.length / 10 * 7.85, `${n}: the slots are taken off the clip's weight`, cl.weight);
}

// ---- 3. NC1 of the wind column's web -----------------------------------------------------------------------------------------
{
  const web = b.parts.find((p) => p.member === mem('WF1').id && p.profile.kind === 'SPL');
  const nc = NC.writeNc1(web, { mark: 'x', project: 'p' }), txt = typeof nc === 'string' ? nc : nc.text || JSON.stringify(nc);
  const bo = [...txt.matchAll(/^\s+v\s+([\d.]+)[a-z]?\s+([\d.]+)[a-z]?\s+18\.0+/gm)].map((m) => [Number(m[1]), Number(m[2])]).sort((p, q) => p[1] - q[1]);
  ok(bo.length === 2 && bo.every((r) => near(r[0], 6195 - web.frame.o[2])) && near(bo[1][1] - bo[0][1], 70), 'NC1: 2 holes of 18 at 6195, 70 apart', [bo, txt.slice(0, 300)]);
}

// ---- 4. weld rows ------------------------------------------------------------------------------------------------------------
const key = (w) => [...w.between].sort().join('|');
const has = new Set(b.welds.map(key));
const attached = b.parts.filter((p) => p.attachTo);
const missing = attached.filter((p) => !b.welds.some((w) => w.between.includes(p.id)));
ok(attached.length > 400 && !missing.length, `every one of the ${attached.length} attached parts has a weld row`, missing.slice(0, 5).map((p) => p.id));
ok(b.welds.every((w) => w.between.length === 2 && w.between.every((id) => b.byId.has(id)) && w.between[0] !== w.between[1]), 'every row joins two parts that are in the model');
ok(b.welds.every((w) => (w.size === null || w.size > 0) && (w.length === null || w.length > 0)), 'no size or length of 0 or NaN', b.welds.filter((w) => !(w.size === null || w.size > 0)).slice(0, 3));
{
  // the flange-to-web weld of F1-CA, by the engine: 12000 (2 flanges x 6000), 5 mm
  const eng = CON.member_welds.filter((w) => w.host_id === 'F1-CA' && w.what === 'flange_web').reduce((a, w) => a + w.length, 0);
  const app = b.welds.filter((w) => w.member === mem('F1-CA').id && /continuous/.test(w.where)).reduce((a, w) => a + w.length, 0);
  ok(eng === 12000 && near(app, eng), 'F1-CA: 12 000 mm of continuous flange-to-web weld', [eng, app]);
  const cl = b.welds.filter((w) => w.between.includes(part('WF1-T-CL').id));
  ok(cl.length === 1 && cl[0].size === 5 && cl[0].both && cl[0].length === 300, 'WF1-T clip: 5 mm both sides, 300 mm (2 x 150)', cl);
  const rc = b.welds.filter((w) => w.between.includes(part('WF2-T-CL').id));
  ok(rc.length === 1 && rc[0].kind === 'cjp' && rc[0].size === null && nameOf(b.byId.get(rc[0].between.find((i) => i !== part('WF2-T-CL').id))) === 'F1-R-EP-F1-RB', 'WF2-T clip: CJP to the ridge end plate', rc);
}
{
  const rows = WL.weldRows(st, b, marks), csv = WL.weldCsv(rows);
  ok(!/NaN|undefined|null/.test(csv), 'weld list CSV: no NaN, undefined or null');
  const blanks = b.welds.filter((w) => w.m3 && w.kind === 'fillet' && w.size === null);
  ok(blanks.length > 0 && blanks.every((w) => w.status === 'NOT DESIGNED' && /size BLANK/.test(W.weldWords(w))), `${blanks.length} fillets without a size: NOT DESIGNED, printed BLANK`);
  ok(rows.filter((r) => r.kind === 'fillet' && (r.size === null || r.size === '')).length >= blanks.length, 'and blank in the weld list');
}

// ---- 5. negative controls ----------------------------------------------------------------------------------------------------
{
  const s2 = JSON.parse(JSON.stringify(st)), clip = mem('WF1-T-CL').id;
  s2.m3welds.B1.conn = s2.m3welds.B1.conn.filter((r) => r.p !== clip);
  const w = build(new Model(s2).state).welds.filter((q) => q.between.some((id) => id === part('WF1-T-CL').id));
  ok(w.length === 1 && w[0].size === null && w[0].status === 'NOT DESIGNED', 'a clip whose row is gone gets a BLANK row, not the old size', w);
  const c = W.cleanWelds({ B1: { conn: [{ p: 'x', h: 'm1', size: 5 }, { p: 'm2', h: 'm1', size: 'abc', length: -3 }, null] }, bad: { conn: [{ p: 'm2', h: 'm1' }] } });
  ok(c && Object.keys(c).join() === 'B1' && c.B1.conn.length === 1 && c.B1.conn[0].size === null && c.B1.conn[0].length === null, 'a file\'s bad rows are dropped, bad numbers go blank', c);
  const n = W.weldNotes(b.welds.filter((q) => q.between.includes(part('WF1-T-CL').id)), marks.partMark);
  ok(n.length === 1 && /: 5 mm fillet weld both sides$/.test(n[0]), 'the sheet note of the clip', n);
}
{
  model.change('Remove', (tx) => CP.removeConnectionParts(tx, 'B1'));
  const s = model.state, b2 = build(s);
  const caps = b2.parts.filter((p) => /^W[FL]\d-CAP$/.test(s.members.find((m) => m.id === p.member)?.name || '')).length;
  ok(caps === 6 && !s.members.some((m) => m.m3off || /-T-(CL|SW|ST)/.test(m.name || '')) && !(s.m3welds?.B1?.conn), 'connection parts removed: the 6 cap plates are back, no clip, no connection weld left', [caps, Object.keys(s.m3welds || {})]);
}
console.log(`test-manafe3-wctops-welds: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
