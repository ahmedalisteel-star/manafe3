#!/usr/bin/env node
/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * The DetailCraft 0.11 merge (user 2026-11-24, docs/reports/detailcraft-0.11.md): the risks of 0.11's incremental build,
 * 3D update and session ids against Manafe3's hooks. Run by npm test.
 *
 * Model: building 1 with the apex haunch (fixtures/manafe3/building1-apex-result.json = the engine's peb_building() for
 * fixtures/manafe3/building1-apex.json, written once with
 *   python -c "...peb_building(BuildingInput(**fx['building'], sizes=BuiltUpSizes(**fx['sizes'])))"
 * — the engine's own tests check that building by hand: test_apex_haunch.py) + one base plate added on a built-up column.
 *
 * 1. Build cache (build.js, 0.11 PERF.36): after every edit of a run, build(state, { cache, dirty }) gives exactly the
 *    JSON of a build without a cache (upstream's own rule, test-perf-11.mjs). An edit elsewhere keeps the built-up parts
 *    and the base plate as the SAME objects (the cache works); an edit of the built-up column rebuilds both, and the base
 *    plate follows the column's new bottom depth. Negative control: the column's version held back in the cache → the
 *    cached build is NOT the uncached one (so test 1 can see a stale base plate).
 * 2. Ids (0.11 DC.27): Model.replace takes an id block (new members get numbers of a session tag ≥ 2^21), in the same
 *    undo step; undo gives back the previous model exactly, counter included.
 * 3. Design… colours after a partial 3D redraw (view3d.js updateParts): colour two members, edit one other member: the
 *    redraw is partial and every part's batch material is the one a whole rebuild gives (colour, built-up look); a new
 *    colour map redraws everything. Negative control: the same colour change without setColors' reset keeps old colours.
 * 4. Clash (clash.js, 0.11 cached section points): a tapered web (SPL) is sampled and tested on its strip at each
 *    station, never its box: a point in the box's empty corner is outside; a plate there does not clash; a plate inside
 *    the web does. Negative control: the same web as a rectangle (outline dropped) holds the corner point.
 * 5. Apex (open item 17) through the merged build: each apex rafter = ONE web plate over s2 + s3 (134.781 kg by hand,
 *    test-manafe3-apex.mjs), a second bottom flange plate with a CJP at the kink, all in one assembly.
 * 6. Kink flange braces (open item 17b): 16 at RA8 / RB8 (152 in all, 136 without), each built as an L50x5 part; the
 *    rafter-A brace's flange end lies 971.97 mm (hand, docs/reports/item17.md) before the kink, measured here on the
 *    app's own bottom-flange plates (an independent route: the engine places the brace, the app cuts the plates).
 */
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(REPO, 'public_html/assets/apps/detailcraft/dev');
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 400) : '')); } };
const near = (a, b, tol = 1e-3) => Math.abs(a - b) <= tol;

const Bld = await mod('manafe3/peb-building.js');
const { Model, emptyState } = await mod('model.js');
const { build } = await mod('build.js');
const RES = JSON.parse(fs.readFileSync(path.join(REPO, 'fixtures/manafe3/building1-apex-result.json'), 'utf8'));
const dump = (b) => JSON.stringify({ parts: b.parts, bolts: b.bolts, welds: b.welds, problems: b.problems, infos: [...b.infos] });

const model = new Model(emptyState('merge 0.11'));
model.change('PEB building', (tx) => Bld.applyBuilding(tx, RES, { ...Bld.BUILDING_DEFAULTS, name: 'B1' }));
const col = model.state.members.find((m) => m.bu && m.type === 'column' && m.m3role === 'column');
const other = model.state.members.find((m) => m.m3role === 'purlin');
model.change('base plate', (tx) => tx.addConnection({ type: 'baseplate', column: col.id }));
const bpId = model.state.connections.find((c) => c.type === 'baseplate').id;

// ---- 1. the build cache ----------------------------------------------------------------------------------------------
{
  const cache = {};
  let ver = model.version;
  const cached = () => { const b = build(model.state, { cache, dirty: model.dirtySince(ver) }); ver = model.version; return b; };
  let b0 = cached();
  ok(dump(b0) === dump(build(model.state)), 'first cached build = uncached build');
  const bp0 = b0.parts.find((p) => p.conn === bpId && p.type === 'plate');
  const bottom = col.start[2] <= col.end[2] ? 1 : col.bu.segments.length;
  ok(bp0 && bp0.attachTo === col.id + '.s' + bottom + '.web', 'the base plate belongs to the bottom segment web', bp0?.attachTo);
  const buIds = b0.parts.filter((p) => p.member === col.id).map((p) => p.id);
  // (a) an edit elsewhere: the same objects
  model.change('purlin name', (tx) => tx.updateMember(other.id, { name: 'X1' }));
  const b1 = cached();
  ok(dump(b1) === dump(build(model.state)), 'after an edit elsewhere: cached = uncached');
  ok(b1.parts.find((p) => p.conn === bpId && p.type === 'plate') === bp0, 'edit elsewhere: the base plate part is the same object (kept)');
  ok(buIds.length >= 3 && buIds.every((id) => b1.byId.get(id) === b0.byId.get(id)), 'edit elsewhere: the built-up column parts are the same objects', buIds.length);
  // (b) the built-up column's bottom web depth 300 → 400: its parts and the base plate are rebuilt
  const segs = JSON.parse(JSON.stringify(col.bu.segments)), k = bottom - 1, key = bottom === 1 ? 'hwStart' : 'hwEnd', old = segs[k][key];
  segs[k][key] = old + 100;
  model.change('column base deeper', (tx) => tx.updateMember(col.id, { bu: { ...col.bu, segments: segs } }));
  const b2 = cached();
  ok(dump(b2) === dump(build(model.state)), 'after editing the built-up column: cached = uncached');
  const bp2 = b2.parts.find((p) => p.conn === bpId && p.type === 'plate');
  ok(bp2 && bp2 !== bp0, 'the base plate part is made again when its column changes');
  // by hand: the plate stays PL25x400 x 450 (it already covers the column) and is centred on the base section, which is
  // 100 mm deeper with a straight outer flange → its centre moves 100 / 2 = 50 mm across the frame (y), nothing else
  ok(bp2 && bp2.profileName === bp0.profileName && bp2.length === bp0.length && near(bp2.start[1] - bp0.start[1], 50, 1e-6) && near(bp2.end[1] - bp0.end[1], 50, 1e-6)
    && near(bp2.start[0], bp0.start[0], 1e-6) && near(bp2.start[2], bp0.start[2], 1e-6), 'the base plate follows the deeper column: same plate, centre +50 mm (hand)', [bp0.start, bp2?.start]);
  const web2 = b2.byId.get(col.id + '.s' + bottom + '.web'), web0 = b0.byId.get(col.id + '.s' + bottom + '.web');
  ok(web2 !== web0 && web2.weight > web0.weight, 'the bottom web is rebuilt and heavier', [web0.weight, web2.weight]);
  // (c) undo: back to the first answer
  model.undo();
  const b3 = cached();
  ok(dump(b3) === dump(b1), 'undo: the cached build is the one before the edit');
  // negative control: the column's version held back (its text taken as seen) → the stale base plate and webs are reused
  model.redo();
  const st = JSON.stringify(model.state.members.find((m) => m.id === col.id));
  const heldVer = cache.mver.get(col.id);
  cache.mtext.set(col.id, st); cache.mver.set(col.id, heldVer);
  const bad = build(model.state, { cache, dirty: null });
  ok(dump(bad) !== dump(build(model.state)), 'negative control: a column version held back gives a stale (different) build');
}

// ---- 2. ids: Model.replace takes an id block ---------------------------------------------------------------------------
{
  const { TAG_SPAN } = await mod('history/ids.js');
  const m = new Model(emptyState('ids'));
  m.change('one', (tx) => tx.addMember({ type: 'beam', profile: 'IPE200', material: 'S355', start: [0, 0, 0], end: [5000, 0, 0] }));
  const before = m.toJSON(), seq0 = m.state.seq, n0 = m.undoStack.length;
  const file = new Model(emptyState('file'));
  file.change('two', (tx) => { tx.addMember({ type: 'beam', profile: 'IPE200', material: 'S355', start: [0, 0, 0], end: [4000, 0, 0] }); tx.addMember({ type: 'column', profile: 'HEA200', material: 'S355', start: [0, 0, 0], end: [0, 0, 3000] }); });
  m.replace('open in place', file.toJSON());
  ok(m.undoStack.length === n0 + 1 && m.state.members.length === 2, 'Model.replace is ONE undo step', m.undoStack.length - n0);
  ok(m.state.seq > TAG_SPAN, 'Model.replace takes an id block (counter in a session tag)', m.state.seq);
  const id = m.change('add', (tx) => tx.addMember({ type: 'beam', profile: 'IPE200', material: 'S355', start: [0, 0, 1000], end: [4000, 0, 1000] }));
  const num = Number(String(id).slice(1));
  ok(num > TAG_SPAN && !m.state.members.some((x) => x.id !== id && x.id === id), 'a member added after the replace takes a tagged id', id);
  m.undo(); m.undo();
  ok(m.toJSON() === before && m.state.seq === seq0, 'undo gives back the previous model exactly, counter included', [m.state.seq, seq0]);
}

// ---- 3. Design… colours after a partial 3D redraw ----------------------------------------------------------------------
{
  const VENDOR = pathToFileURL(path.join(REPO, 'public_html/assets/vendor/three/0.186.1/')).href;
  if (!fs.existsSync(fileURLToPath(VENDOR + 'three.module.js'))) {
    console.log('SKIP view3d colour test: three.js is not in the test mirror (run npm test, which fetches it)');
  } else {
    register('data:text/javascript,' + encodeURIComponent(
      `export async function resolve(s, c, n) {
         if (s === 'three') return { url: ${JSON.stringify(VENDOR + 'three.module.js')}, shortCircuit: true };
         if (s.startsWith('three/addons/')) return { url: ${JSON.stringify(VENDOR + 'addons/')} + s.slice(13), shortCircuit: true };
         return n(s, c);
       }`));
    globalThis.getComputedStyle ??= () => ({ getPropertyValue: () => '' });
    globalThis.document ??= { documentElement: {} };
    const THREE = await import('three');
    const { View3D } = await mod('view3d.js');
    // a View3D without a canvas or WebGL: the scene graph only (setModel / updateParts are plain three.js objects)
    const v = Object.create(View3D.prototype);
    Object.assign(v, { scene: new THREE.Scene(), root: new THREE.Group(), overlay: new THREE.Group(), mode: '3d', modeOpts: {}, selection: [], hiddenPhases: new Set(),
      showBolts: true, pickables: [], picTex: new Map(), picMats: [], box: new THREE.Box3(), fitted: true, render() {}, label: () => new THREE.Group(), bubble: () => new THREE.Group() });
    v.applyTheme();
    const m = new Model(emptyState('colours'));
    m.change('PEB building', (tx) => Bld.applyBuilding(tx, RES, { ...Bld.BUILDING_DEFAULTS, name: 'B1' }));
    m.change('no grids', (tx) => tx.setGrids({ x: [], y: [] }));   // no grid labels (they need a canvas)
    const cache = {};
    let ver = m.version;
    const rebuild = () => { const b = build(m.state, { cache, dirty: m.dirtySince(ver) }); ver = m.version; return b; };
    let b = rebuild();
    v.setModel(m.state, b, null);
    const rafter = m.state.members.find((x) => x.bu && x.m3role === 'rafter'), purl = m.state.members.find((x) => x.m3role === 'purlin');
    const editMe = m.state.members.filter((x) => x.m3role === 'purlin')[5];
    const colours = new Map([[rafter.id, '#ff0000'], [purl.id, '#00ff00']]);
    v.setColors(colours);
    const matsOk = () => { let bad = 0, n = 0; for (const r of v.inc.parts.values()) { n++; if (r.bm.userData.mat !== v.partMatKey(r.p)) bad++; } return { n, bad }; };
    const k0 = matsOk();
    ok(v.inc && k0.n > 600 && k0.bad === 0, 'after setColors every part sits in its own material batch', k0);
    const redParts = [...v.inc.parts.values()].filter((r) => r.p.member === rafter.id);
    ok(redParts.length >= 3 && redParts.every((r) => r.bm.userData.mat === 'util:#ff0000'), 'the coloured built-up rafter is red (all its plates)', redParts.length);
    // edit another purlin: a partial redraw
    m.change('rename', (tx) => tx.updateMember(editMe.id, { profile: 'Z200x65x20x2.5' }));
    b = rebuild();
    v.lastUpdate = null;
    v.setModel(m.state, b, null);
    ok(v.lastUpdate && v.lastUpdate.added >= 1 && v.lastUpdate.kept > 600, 'the edit is drawn by the partial update', v.lastUpdate);
    const k1 = matsOk();
    ok(k1.bad === 0, 'after the partial redraw every part has the material a rebuild gives', k1);
    ok([...v.inc.parts.values()].filter((r) => r.p.member === rafter.id).every((r) => r.bm.userData.mat === 'util:#ff0000')
      && [...v.inc.parts.values()].filter((r) => r.p.member === purl.id).every((r) => r.bm.userData.mat === 'util:#00ff00'), 'the coloured members keep their colours');
    // edit the coloured built-up rafter itself (its plates are made again): still red after the partial update
    m.change('rename rafter', (tx) => tx.updateMember(rafter.id, { name: 'F1-RA*' }));
    b = rebuild();
    v.lastUpdate = null;
    v.setModel(m.state, b, null);
    const red2 = [...v.inc.parts.values()].filter((r) => r.p.member === rafter.id);
    ok(v.lastUpdate && v.lastUpdate.added >= 3 && red2.length === redParts.length && red2.every((r) => r.bm.userData.mat === 'util:#ff0000'), 'the edited coloured rafter is redrawn partially and stays red', [v.lastUpdate, red2.map((r) => r.bm.userData.mat)]);
    ok(matsOk().bad === 0, 'and every other part keeps the material a rebuild gives');
    // the built-up look of a flange: the partial update and the rebuild agree (upstream's rule alone would give 'plate')
    const flange = [...v.inc.parts.keys()].find((p) => p.look && p.member !== rafter.id);
    ok(flange && v.inc.parts.get(flange).bm.userData.mat === flange.look, 'a built-up flange is drawn as its member', flange && [flange.look, v.inc.parts.get(flange).bm.userData.mat]);
    // a new colour map: everything redrawn in the new colours
    v.setColors(new Map([[rafter.id, '#0000ff']]));
    const k2 = matsOk();
    ok(k2.bad === 0 && [...v.inc.parts.values()].filter((r) => r.p.member === rafter.id).every((r) => r.bm.userData.mat === 'util:#0000ff')
      && [...v.inc.parts.values()].filter((r) => r.p.member === purl.id).every((r) => r.bm.userData.mat === 'purlin' || !r.bm.userData.mat.startsWith('util:')), 'a new colour map recolours everything', k2);
    // negative control: a colour change without setColors' reset (setModel straight away) keeps the old colours
    v.colorMap = new Map([[rafter.id, '#123456']]);
    v.setModel(m.state, b, null);
    const k3 = matsOk();
    ok(k3.bad > 0, 'negative control: without the reset the partial update keeps stale colours', k3);
    v.setColors(null);
    ok(matsOk().bad === 0, 'colours cleared: every part back to its own material');
  }
}

// ---- 4. clash: a shaped plate is its strip, never its box --------------------------------------------------------------
{
  const C = await mod('clash.js');
  const m = new Model(emptyState('clash'));
  m.change('profiles', (tx) => { const s = tx.s; s.grids = { x: [], y: [] }; });
  // one tapered built-up beam along x, web 300 → 800 deep (straight top), 6 000 long
  const bu = { segments: [{ length: 6000, hwStart: 300, hwEnd: 800, tw: 6, top: { b: 200, t: 10 }, bot: { b: 200, t: 10 }, grade: 'S355', straight: 'top' }], cuts: { start: 0, end: 0 } };
  const beam = m.change('bu', (tx) => tx.addMember({ type: 'beam', profile: 'IPE200', material: 'S355', start: [0, 0, 3000], end: [6000, 0, 3000], bu }));
  const b = build(m.state);
  const S = C.solids(m.state, b, null);
  const web = S.find((q) => q.member === beam && q.outline);
  ok(web, 'the web is a shaped solid (outline kept)');
  // the web's own frame: at x = 300 mm the web is ~325 deep; its box reaches the 800 deep end. A point 600 below the
  // top, 300 along: inside the box, outside the taper
  const { toWorld } = await mod('geom.js');
  const lo = Math.min(...web.outline.map((p) => p[1])) - web.voff, hi = Math.max(...web.outline.map((p) => p[1])) - web.voff;
  const pIn = toWorld(web.frame, 5700, 0, (lo + hi) / 2, web.voff), pCorner = toWorld(web.frame, 300, 0, lo + 20, web.voff);
  ok(C.depthIn(web, pIn) > 0, 'a point inside the deep end of the web is inside');
  ok(C.depthIn(web, pCorner) === 0, 'a point in the box corner outside the taper is OUTSIDE (no cuts on the web: 0.11 fast path)');
  const rect = { ...web, outline: null };
  ok(C.depthIn(rect, pCorner) > 0, 'negative control: the same web as a box holds the corner point');
  // a small plate in that corner does not clash; one at the deep end does
  const plate = (x, name) => m.change('plate', (tx) => tx.addMember({ type: 'plate', profile: 'PL20x100', material: 'S355', name, start: x, end: [x[0], x[1], x[2] + 100] }));
  const corner = toWorld(web.frame, 300, 0, lo + 30, web.voff), deep = toWorld(web.frame, 5700, 0, (lo + hi) / 2 - 50, web.voff);
  const pc = plate(corner, 'corner'), pd = plate(deep, 'deep');
  const r = C.clashCheck(m.state, build(m.state), { tol: 1 });
  const hits = (id) => r.clashes.filter((c) => [c.a?.id, c.b?.id, c.a, c.b].some((x) => x === id || x?.id === id) || JSON.stringify(c).includes('"' + id + '"'));
  ok(hits(pd).length > 0, 'a plate inside the web clashes with it', r.clashes.length);
  ok(hits(pc).length === 0, 'a plate in the empty corner of the web box does not clash', hits(pc).map((c) => JSON.stringify(c).slice(0, 120)));
  const S2 = C.solids(m.state, build(m.state), null);
  C.clashCheck(m.state, build(m.state), { tol: 1 });
  ok(!S2.find((q) => q.member === beam && q.outline)._sec, 'no cached rectangle points are kept for a shaped plate');
}

// ---- 5. apex shop-joined parts and 6. kink flange braces, through the merged build ----------------------------------------
{
  const b = build(model.state, { cache: {} });
  const apex = model.state.members.filter((m) => m.bu && m.bu.segments.some((s) => s.joint === 'shop'));
  ok(apex.length === 10, 'ten apex rafters (5 frame lines × 2 sides)', apex.length);
  const { marks: markParts } = await mod('marks.js').then((x) => ({ marks: x.markParts }));
  const mk = markParts(b);
  let okPieces = 0;
  for (const r of apex) {
    const ids = b.parts.filter((p) => p.member === r.id).map((p) => p.id).sort();
    const w2 = b.byId.get(r.id + '.s2.web'), k = b.byId.get(r.id + '.s3.bot');
    if (!b.byId.has(r.id + '.s3.web') && !b.byId.has(r.id + '.s3.top') && w2 && near(w2.weight, 134.781) && k && k.cjp === true && k.attachTo === r.id + '.s2.web'
      && mk.asmOf.get(k.id) === mk.asmOf.get(w2.id) && mk.asmOf.get(r.id + '.s2.top') === mk.asmOf.get(w2.id) && ids.length === 7) okPieces++;
  }
  ok(okPieces === 10, 'every apex rafter: one web plate 134.781 kg over s2 + s3, a CJP bottom flange at the kink, one assembly', okPieces);
  const braces = model.state.members.filter((m) => m.m3role === 'flange_brace');
  const kinkB = braces.filter((m) => /^P\d+$/.test(m.name) && RES.members.find((x) => x.id === m.name)?.line?.match(/^R[AB]8$/));
  ok(braces.length === 152 && kinkB.length === 16, '152 flange braces, 16 of them at the kink purlins RA8 / RB8', [braces.length, kinkB.length]);
  ok(kinkB.every((m) => b.byId.get(m.id)?.profileName === 'L50x5' && near(b.byId.get(m.id).length, 516.188, 0.01)), 'each kink brace is built: L50x5, 516.188 long', kinkB.map((m) => b.byId.get(m.id)?.length));
  // rafter F3-RA: the brace's flange end vs the kink on the app's bottom-flange plates (971.97 by hand)
  const raf = apex.find((m) => m.name === 'F3-RA'), kp = b.byId.get(raf.id + '.s3.bot'), fl = b.byId.get(raf.id + '.s2.bot');
  const br = kinkB.find((m) => Math.abs(m.start[0] - raf.start[0]) < 1 && m.start[1] < 12000);
  const d = br && Math.hypot(...[0, 1, 2].map((i) => kp.start[i] - br.start[i]));
  ok(br && near(d, 971.97, 0.01), 'kink → the kink brace 971.97 mm (hand) on the app plates', { d, kink: kp?.start, brace: br?.start });
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
