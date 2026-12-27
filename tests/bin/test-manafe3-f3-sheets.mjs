#!/usr/bin/env node
/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * test-manafe3-f3-sheets.mjs — F3 (2026-12-23): the assembly sheets of the built-up columns and rafters, building1-sized with its connection
 * parts. Read off the sheets the user gets (drawingSet's items and dimensions), checked against the ENGINE's results and longhand:
 *   every built-up mark has one sheet, stamped NOT FOR ISSUE, no NaN; the marks of every part and a symbol for every weld size are on it;
 *   the inner column F2-CA: its web 300 deep at the foot; the bolt holes of the knee at the engine's heights and 100 gauge; the web is drawn
 *   tapered; the part list's kg = the parts' kg;
 *   the wind column WF1: two web holes 70 apart, 6195 from the foot.
 * NEGATIVE CONTROLS: without connection parts no built-up sheet is drawn and all the marks are listed as left out; on A3 the enlarged ends
 * do not fit, and the front view then carries every mark itself.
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

(await mod('i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const Bld = await mod('manafe3/peb-building.js'), CP = await mod('manafe3/conn-parts.js'), BS = await mod('manafe3/bu-sheet.js');
const { Model, emptyState } = await mod('model.js'), { build } = await mod('build.js'), { markParts } = await mod('marks.js');
const { drawingSet, M3_PREVIEW_STAMP } = await mod('drawings.js');
const CON = JSON.parse(fs.readFileSync(path.join(FIXD, 'building1-sized-connections.json'), 'utf8'));
const RES = JSON.parse(fs.readFileSync(path.join(FIXD, 'building1-sized-result.json'), 'utf8'));
const model = new Model(emptyState('f3'));
model.change('PEB building', (tx) => Bld.applyBuilding(tx, RES, { ...Bld.BUILDING_DEFAULTS, name: 'B1' }));
const draw = (st, m3 = {}) => { const b = build(st), k = markParts(b); return { b, k, set: drawingSet(st, b, k, { date: '2026-12-23', m3 }) }; };
{
  const { set, k, b } = draw(model.state), bu = k.assemblies.filter((a) => b.byId.get(a.ids[0]).builtUp).map((a) => a.mark);
  ok(bu.length > 10 && set.builtUpLeftOut.join() === bu.join() && !set.sheets.some((s) => /PREVIEW/.test(s.title)), 'negative control: no connection parts, no built-up sheet; every mark listed as left out', set.builtUpLeftOut);
}
model.change('Connection parts', (tx) => CP.applyConnections(tx, CON, 'B1'));
const st = model.state, { b, k, set } = draw(st);
const rows = k.assemblies.filter((a) => b.byId.get(a.ids[0]).builtUp), sheetOf = (mark, s = set) => s.sheets.find((q) => q.id === 'assembly:' + mark);
const rowOf = (n) => { const id = st.members.find((m) => m.name === n).id; return rows.find((a) => a.ids.some((i) => b.byId.get(i).member === id)); };
const texts = (s) => s.items.filter((it) => it.k === 'text');
// item 32 (2026-12-24), old -> new: 19 -> 20 marks: the PL10 cleat of frames 2 and 4 makes frame 3's columns their own mark
ok(rows.length === 20 && !set.builtUpLeftOut.length && rows.every((a) => set.sheets.filter((s) => s.id === 'assembly:' + a.mark).length === 1), 'one sheet for each of the 20 built-up marks (10 columns, 10 rafters)', [rows.length, set.builtUpLeftOut]);

for (const a of rows) {
  const s = sheetOf(a.mark), T = texts(s), all = T.map((t) => t.s).join(' | '), main = b.byId.get(a.ids[0]);
  const parts = b.parts.filter((p) => k.asmOf.get(p.id) === a.ids[0]);
  ok(T.some((t) => t.s === M3_PREVIEW_STAMP) && /PREVIEW, NOT FOR ISSUE$/.test(s.title), `${a.mark}: stamped NOT FOR ISSUE`);
  ok(!/NaN|undefined|Infinity/.test(all) && s.items.every((it) => it.k !== 'path' || it.pts.flat().every(Number.isFinite)), `${a.mark}: no NaN`);
  // on the views (h 2.2 / 2.6 labels), not only in the part list
  const lab = new Set(s.labels);
  ok(parts.every((p) => lab.has(k.partMark.get(p.id))), `${a.mark}: every part's mark is on a view`, parts.map((p) => k.partMark.get(p.id)).filter((m) => !lab.has(m)));
  // a symbol for every size and kind of weld of this assembly
  const ids = new Set(parts.map((p) => p.id)), W = b.welds.filter((w) => w.between.every((i) => ids.has(i)));
  const key = (w) => [w.kind === 'cjp' ? 'cjp' : w.size, !!w.both].join(), drawn = new Set(s.welds.map((w) => [w.cjp ? 'cjp' : w.size, !!w.both].join()));
  ok(W.length > 0 && W.every((w) => drawn.has(key(w))), `${a.mark}: a symbol for every weld size`, [...new Set(W.map(key))].filter((x) => !drawn.has(x)));
  // the list's total is the parts' own weights
  const kg = parts.reduce((t, p) => t + p.weight, 0), last = T.filter((t) => t.bold && t.s === kg.toFixed(1));
  ok(last.length >= 1, `${a.mark}: part list total ${kg.toFixed(1)} kg`);
  ok(T.every((t) => t.x >= 10 && t.x <= s.w - 10 && t.y >= 8 && t.y <= s.h - 8), `${a.mark}: every text inside the frame`, T.filter((t) => t.x < 10 || t.x > s.w - 10 || t.y < 8 || t.y > s.h - 8).map((t) => t.s));
  void main;
}

// ---- F2-CA against the engine ------------------------------------------------------------------------------------------------
{
  const s = sheetOf(rowOf('F2-CA').mark), H = (view) => s.dims.filter((d) => d.dir === 'h' && d.view === view).map((d) => d.value), V = (view) => s.dims.filter((d) => d.dir === 'v' && d.view === view).map((d) => d.value);
  const z = [...new Set(CON.holes.filter((h) => h.host_id === 'F2-CA' && h.joint === 'F2-KA').map((h) => Math.round(h.at[2] * 10) / 10))].sort((p, q) => p - q);
  const top = H('top');
  ok(z.length === 4, 'the engine has 4 rows of knee bolts', z);
  ok(Math.abs(top[0] - z[0]) <= 1 && [1, 2, 3].every((i) => Math.abs(top[i] - (z[i] - z[i - 1])) <= 1), 'the hole chain gives the engine\'s bolt heights', [top, z]);
  ok(V('top').includes(100), 'gauge 100 across the flange', V('top'));
  ok(V('front').includes(300), 'the web is 300 deep at the foot', V('front'));
  // the web is drawn as its own outline: one closed path whose left edge is 300 and right part deeper, at the view's scale
  const scale = Number(s.scale.split(':')[1]);
  const loop = s.items.filter((it) => it.k === 'path' && it.closed && it.pts.length >= 5).map((it) => it.pts).find((p) => { const xs = p.map((q) => q[0]); return (Math.max(...xs) - Math.min(...xs)) * scale > 5000; });
  const xs = loop.map((q) => q[0]), left = loop.filter((q) => q[0] < Math.min(...xs) + 0.1).map((q) => q[1]), ys = loop.map((q) => q[1]);
  ok(Math.abs((Math.max(...left) - Math.min(...left)) * scale - 300) < 1 && (Math.max(...ys) - Math.min(...ys)) * scale > 460, 'the front view draws the tapered, stepped web', [(Math.max(...left) - Math.min(...left)) * scale, (Math.max(...ys) - Math.min(...ys)) * scale]);
  ok(['Detail at the start', 'Detail at the end'].every((q) => texts(s).some((it) => it.s.startsWith(q))), 'both ends enlarged');
}
{
  const s = sheetOf(rowOf('WF1').mark), V = s.dims.filter((d) => d.dir === 'v' && d.view === 'front').map((d) => d.value), H = s.dims.filter((d) => d.dir === 'h' && d.view === 'top').map((d) => d.value);
  ok(V.includes(70) && H.includes(6195), 'WF1: the slotted joint\'s web holes 70 apart, 6195 from the foot', [V, H]);
}
// ---- a check that fails on some pieces of a mark only: the state before item 32 (PL8 cleats, their 6 mm welds FAILS), where F2-CA
// and F3-CA are one mark (the same steel, other cleat forces); with the PL10 cleats no sheet reads FAILS -----------------------------
{
  ok(rows.every((a) => !texts(sheetOf(a.mark)).some((t) => /FAILS/.test(t.s))), 'no built-up sheet reads FAILS');
  const up = new Set(CON.cleat_sizes.map((r) => r.cleat)), m0 = new Model(emptyState('f3-old'));
  const was = { ...CON, cleat_sizes: [], cleat_welds: CON.cleat_welds.map((w) => (up.has(w.cleat) ? { ...w, leg: 6, status: 'FAILS' } : w)) };
  m0.change('PEB building', (tx) => Bld.applyBuilding(tx, RES, { ...Bld.BUILDING_DEFAULTS, name: 'B1' }));
  m0.change('Connection parts', (tx) => CP.applyConnections(tx, was, 'B1'));
  const st0 = m0.state, { b: b0, k: k0 } = draw(st0), nameOf = (i) => st0.members.find((m) => m.id === b0.byId.get(i).member).name;
  const row = k0.assemblies.find((a) => a.ids.some((i) => nameOf(i) === 'F2-CA'));
  const notes = (r) => texts(drawingSet(st0, b0, { ...k0, assemblies: k0.assemblies.map((a) => (a.mark === r.mark ? r : a)) }, { m3: {} }).sheets.find((q) => q.id === 'assembly:' + r.mark)).map((t) => t.s);
  const good = row.ids.filter((i) => /^F3-C/.test(nameOf(i))), bad = row.ids.filter((i) => !good.includes(i));
  ok(good.length === 2 && bad.length === 4, 'the mark has pieces of frame 3 and of frames 2 and 4', [good.length, bad.length]);
  ok(notes({ ...row, ids: [...good, ...bad] }).some((s) => /FAILS on some of the pieces$/.test(s)), 'drawn from a piece that passes, the sheet still says FAILS on some of the pieces');
  ok(!notes({ ...row, ids: good }).some((s) => /FAILS/.test(s)), 'negative control: only the pieces that pass, no FAILS');
}
// ---- A3: no room for the enlarged ends ----------------------------------------------------------------------------------------
{
  const row = rowOf('F2-CA'), small = draw(st, { sheets: { ['assembly:' + row.mark]: { paper: 'A3' } } }).set, s = sheetOf(row.mark, small);
  const parts = b.parts.filter((p) => k.asmOf.get(p.id) === row.ids[0]);
  ok(s.paper === 'A3' && !texts(s).some((t) => /^Detail at/.test(t.s)) && parts.every((p) => s.labels.includes(k.partMark.get(p.id))), 'A3: no enlarged ends, every mark on the front view', [s.paper, texts(s).filter((t) => /^Detail at/.test(t.s)).map((t) => t.s)]);
}
// ---- bu-sheet.js by hand ------------------------------------------------------------------------------------------------------
{
  // a web 1000 long, 200 deep at the start, 300 at the end, its end cut sloped by 50: just inside the cut the depth is 200 + 100 * 950 / 1000
  const pts = [[0, 0], [950, 0], [1000, 300], [0, 200]];
  const a = BS.webSpan(pts, 1000, 'start'), e = BS.webSpan(pts, 1000, 'end');
  ok(Math.abs(a[1] - a[0] - 200) < 0.01 && Math.abs(e[1] - e[0] - 295) < 0.01, 'webSpan: 200 and 295 by hand', [a, e]);
  const c = BS.clipSeg([0, 0], [100, 100], { x0: 25, x1: 60, v0: -500, v1: 500 });
  ok(c && c[0][0] === 25 && c[0][1] === 25 && c[1][0] === 60 && BS.clipSeg([0, 0], [10, 0], { x0: 25, x1: 60, v0: -500, v1: 500 }) === null, 'clipSeg: 25 to 60; outside is null', c);
}
console.log(`test-manafe3-f3-sheets: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
