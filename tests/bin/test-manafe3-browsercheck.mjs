#!/usr/bin/env node
/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * The user's browser check of branch upstream-merge-011 (2026-11-29): the two FAILs, reproduced in Node.
 *
 * 1. Clashes panel (check 4). The REAL report panel (report-panel-ui.js renderReport) renders the REAL clash panel
 *    (clash-ui.js) on a minimal DOM; "Check now" is clicked on building 1 (fixtures/manafe3/building1.json).
 *    Hand values (test-manafe3-fieldfixes.mjs field fix 16): 404 clashes in 13 type groups; "hide generated" → 400
 *    hidden, 4 shown (cap plate × flange brace, open item 18). The tab count reads "(404)".
 *    Negative control: the line as it was (hideBox.dataset.ctx.clashHideGen = '', a 0.10-merge rename slip) put back in
 *    a copy of clash-ui.js in the test mirror throws "Cannot set properties of undefined (setting 'clashHideGen')".
 * 2. File › New keeps "(448)" on the Clashes tab: detailcraft.js setModel() must drop the clash result; with it dropped
 *    the panel shows its intro and the count is empty. (setModel lives inside start(), which needs the whole page: its
 *    one line is checked in the source, its effect through the real panel.)
 * 3. Design colours (check 2, rule corrected by the user 2026-11-29): an edit changes the forces in members not edited,
 *    so after ANY edit that touches a building (a member, a connection / support, its Building… input, the loads) EVERY
 *    Design colour of that building reads grey (NOT EVALUATED, #8a8a8a) and the panel says "Design results out of date -
 *    run Design"; undo back to the run's state brings the colours back; a rename keeps them. Edit one rafter → the column
 *    of the same frame and a purlin of the same building grey. Negative controls: a member of a second building keeps
 *    its colour; the plain map (before the fix) keeps the stale colour. Through the real 3D view when three.js is there.
 */
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(REPO, 'public_html/assets/apps/detailcraft/dev');
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };

// ---- a minimal DOM: what ui-util-core.js el() and the two panels use -------------------------------------------------------
class E {
  constructor(tag) { this.tagName = String(tag).toUpperCase(); this.children = []; this.dataset = {}; this.attrs = {}; this.on = {}; this.className = ''; this.checked = false; this.colSpan = 1; this.id = ''; this.disabled = false; this.value = ''; this._text = ''; }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'id') this.id = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  addEventListener(t, f) { (this.on[t] ||= []).push(f); }
  dispatchEvent(e) { for (const f of this.on[e.type] || []) f(e); return true; }
  append(...c) { this.children.push(...c); }
  replaceChildren(...c) { this.children = c; }
  set textContent(v) { this._text = String(v); this.children = []; }
  get textContent() { return this._text + this.children.map((c) => (c instanceof E ? c.textContent : String(c))).join(''); }
  all(pred, out = []) { for (const c of this.children) if (c instanceof E) { if (pred(c)) out.push(c); c.all(pred, out); } return out; }
  querySelectorAll() { return []; }
}
globalThis.document ??= {};
globalThis.document.createElement = (tag) => new E(tag);
globalThis.document.documentElement ??= {};
globalThis.window ??= globalThis;

const B = await mod('manafe3/peb-building.js');
const { Model, emptyState } = await mod('model.js');
const { build } = await mod('build.js');
const { markParts } = await mod('marks.js');
const { mountClash } = await mod('clash-ui.js');
const { mountReportPanel } = await mod('report-panel-ui.js');
const RES = JSON.parse(fs.readFileSync(path.join(REPO, 'fixtures/manafe3/building1.json'), 'utf8'));

function harness(mountClashFn) {
  const model = new Model(emptyState('t'));
  model.change('PEB building', (tx) => B.applyBuilding(tx, RES, { ...B.BUILDING_DEFAULTS }));
  const built = build(model.state);
  const ST = { model, built, marks: markParts(built), clashRes: null, clashTol: 1, reportTab: 'clashes', tool: 'select', view: null, schedule: { rows: [] }, settings: {} };
  const ui = { countProblems: new E('span'), countClashes: new E('span'), report: new E('div') };
  let clashHideGen = false, errors = [];
  const noop = () => {};
  let renderReport = () => {};
  const { clashPanel } = mountClashFn({
    get clashHideGen() { return clashHideGen; }, set clashHideGen(v) { clashHideGen = v; },
    hiddenPhases: new Set(), print: noop, exists: () => true, setTool: noop, setSelection: noop, numIn: () => new E('input'), renderReport: () => renderReport(),
    get model() { return ST.model; }, get clashRes() { return ST.clashRes; }, set clashRes(v) { ST.clashRes = v; }, get built() { return ST.built; },
    get clashTol() { return ST.clashTol; }, set clashTol(v) { ST.clashTol = v; }, get reportTab() { return ST.reportTab; }, set reportTab(v) { ST.reportTab = v; },
    get marks() { return ST.marks; }, get tool() { return ST.tool; }, get view() { return ST.view; },
  });
  const rp = mountReportPanel({ ST, ui, setTool: noop, select: noop, refForPart: () => null, nestPanel: () => [], root: new E('div'), get clashPanel() { return clashPanel; } });
  renderReport = () => { try { rp.renderReport(); } catch (e) { errors.push(e); } };
  const rows = () => ui.report.all((n) => n.tagName === 'TR' && 'clash' in n.dataset);
  const groups = () => ui.report.all((n) => n.tagName === 'TR' && 'clashGroup' in n.dataset);
  const hideBox = () => ui.report.all((n) => n.id === 'dc-clash-hidegen')[0];
  const run = () => ui.report.all((n) => n.tagName === 'BUTTON' && 'clashRun' in n.dataset)[0];
  return { ST, ui, errors, renderReport, rows, groups, hideBox, run };
}

// ---- 1. Check now → the list and the hide-generated box ------------------------------------------------------------------------
{
  const h = harness(mountClash);
  h.renderReport();
  ok(h.errors.length === 0 && h.run(), 'the clash tab renders with its Check now button', h.errors.map(String));
  h.run().dispatchEvent(new Event('click'));
  ok(h.errors.length === 0, 'Check now: no exception while rendering', h.errors.map(String));
  ok(h.ST.clashRes?.clashes.length === 404 && h.ui.countClashes.textContent === '(404)', 'building 1: 404 clashes, tab count (404)', [h.ST.clashRes?.clashes.length, h.ui.countClashes.textContent]);
  ok(h.rows().length === 404 && h.groups().length === 13, 'the list: 404 rows in 13 type groups', [h.rows().length, h.groups().length]);
  const box = h.hideBox();
  ok(box && box.tagName === 'INPUT' && 'clashHideGen' in box.dataset && box.checked === false, 'the hide-generated box is there, unticked');
  box.checked = true; box.dispatchEvent(new Event('change'));
  ok(h.errors.length === 0 && h.rows().length === 4 && /400 hidden, 4 shown/.test(h.ui.report.textContent), 'ticked: 400 hidden, 4 shown (cap plate × flange brace)', [h.rows().length, h.errors.map(String)]);
  ok(h.groups().length === 1 && h.groups()[0].dataset.clashGroup === 'cap_plate×flange_brace', 'the one group shown is cap plate × flange brace', h.groups().map((g) => g.dataset.clashGroup));
  ok(h.hideBox()?.checked === true, 'the box stays ticked after the redraw');

  // 2. File › New: setModel drops the clash result (source line), and with it dropped the panel and the count are reset
  const src = fs.readFileSync(path.join(APP, 'detailcraft.js'), 'utf8');
  const body = src.slice(src.indexOf('function setModel(m)'), src.indexOf('// ---- toolbar ----'));
  ok(/ST\.clashRes = null;/.test(body), 'detailcraft.js setModel() drops the clash result');
  h.ST.model = new Model(emptyState('new')); h.ST.built = build(h.ST.model.state); h.ST.marks = markParts(h.ST.built);
  h.ST.clashRes = null;   // what setModel does
  h.renderReport();
  ok(h.errors.length === 0 && h.ui.countClashes.textContent === '' && h.rows().length === 0 && !h.hideBox(), 'after File › New: no count, no list', [h.ui.countClashes.textContent, h.rows().length]);
}

// ---- negative control: the line as it was --------------------------------------------------------------------------------------
{
  const fixed = "hideBox.dataset.clashHideGen = '';";
  const src = fs.readFileSync(path.join(APP, 'clash-ui.js'), 'utf8');
  ok(src.includes(fixed), 'clash-ui.js has the fixed line');
  const neg = path.join(APP, 'clash-ui-negctl.js');
  fs.writeFileSync(neg, src.replace(fixed, "hideBox.dataset.ctx.clashHideGen = '';"));
  try {
    const { mountClash: bad } = await import(pathToFileURL(neg).href);
    const h = harness(bad);
    h.renderReport();
    h.run().dispatchEvent(new Event('click'));
    ok(h.errors.some((e) => e instanceof TypeError && /setting 'clashHideGen'/.test(e.message)) && h.rows().length === 0 && !h.hideBox(),
      'negative control: the old line throws "Cannot set properties of undefined (setting \'clashHideGen\')" and leaves no list', h.errors.map(String));
  } finally { fs.rmSync(neg, { force: true }); }
}

// ---- 3. Design colours after an edit: the whole building out of date ---------------------------------------------------------
{
  const D = await mod('manafe3/design.js');
  const GREY = D.NOT_EVALUATED_COLOR;
  const m = new Model(emptyState('colours'));
  m.change('B1', (tx) => B.applyBuilding(tx, RES, { ...B.BUILDING_DEFAULTS, name: 'B1' }));
  m.change('B2', (tx) => B.applyBuilding(tx, RES, { ...B.BUILDING_DEFAULTS, name: 'B2', origin_x: 60000 }));   // a second building
  m.change('no grids', (tx) => tx.setGrids({ x: [], y: [] }));
  const [b1, b2] = m.state.m3buildings.map((b) => b.id);
  ok(b1 && b2 && b1 !== b2, 'two buildings', [b1, b2]);
  const of = (bid, n) => B.membersOfBuilding(m.state, bid).find((x) => x.name === n).id;
  const purlinName = B.membersOfBuilding(m.state, b1).find((x) => x.m3role === 'purlin').name;
  const rows = [{ id: 'F3-RA', kind: 'rafter', code: 'AISC', ratio: 0.95 }, { id: 'F3-CA', kind: 'column', code: 'AISC', ratio: 0.40 }, { id: purlinName, kind: 'purlin', code: 'AISI', ratio: 1.2 }];
  const res = { settings: { governing: 'AISC', code_basis: 'AISC' }, rows };
  // one run per building, each with the state its request was made from
  const runs = [{ result: res, buildingId: b1, key: D.buildingKey(m.state, b1) }, { result: res, buildingId: b2, key: D.buildingKey(m.state, b2) }];
  const live = D.liveColorMap(m.state, runs, () => m);
  const raf = of(b1, 'F3-RA'), col = of(b1, 'F3-CA'), pur = of(b1, purlinName), col2 = of(b2, 'F3-CA');
  const want = { raf: D.ratioColor(0.95), col: D.ratioColor(0.40), pur: D.ratioColor(1.2) };
  ok(live.get(raf) === want.raf && live.get(col) === want.col && live.get(pur) === want.pur && live.get(col2) === want.col && live.stale().length === 0, 'right after the runs: band colours in both buildings, nothing out of date');
  // edit ONE rafter of building 1: every Design colour of building 1 reads grey
  const s0 = [...m.state.members.find((x) => x.id === raf).end];
  m.change('move rafter', (tx) => tx.updateMember(raf, { end: [s0[0], s0[1], s0[2] + 10] }));
  ok(live.get(raf) === GREY, 'the edited rafter reads grey', live.get(raf));
  ok(live.get(col) === GREY && live.get(pur) === GREY, 'the column of the same frame and a purlin of the same building read grey too (their forces changed)', [live.get(col), live.get(pur)]);
  ok(JSON.stringify(live.stale()) === JSON.stringify([b1]), 'building 1 is out of date, building 2 is not', live.stale());
  ok(live.get(col2) === want.col, 'negative control: a member of building 2 keeps its colour', live.get(col2));
  ok(D.DESIGN_STALE === 'Design results out of date - run Design', 'the panel text');
  // undo → the run's exact state: the colours come back
  m.undo();
  ok(live.get(raf) === want.raf && live.get(col) === want.col && live.get(pur) === want.pur && live.stale().length === 0, 'undo to the run\'s state: the colours are back', [live.get(raf), live.get(col), live.stale()]);
  // a rename only: still in date
  m.change('rename', (tx) => tx.updateMember(col, { name: 'F3-CA renamed' }));
  ok(live.get(col) === want.col && live.stale().length === 0, 'a rename keeps the colours');
  m.undo();   // (a colour map made AFTER a rename would not find the member: rows go by engine name)
  // other edits that touch building 1: its Building… input, the loads, a connection on one of its columns
  m.change('spec', (tx) => { tx.s.m3buildings = tx.s.m3buildings.map((b) => (b.id === b1 ? { ...b, spec: { ...b.spec, roof_type: 'through_fastened' } } : b)); });
  ok(live.get(pur) === GREY && live.get(col2) === want.col, 'a Building… input of building 1: building 1 grey, building 2 not');
  m.undo();
  m.change('loads', (tx) => { tx.s.m3loads = { V: 46, exposure: 'C' }; });
  ok(live.get(col) === GREY && live.get(col2) === GREY, 'the loads (both buildings stand under them): both grey', live.stale());
  m.undo();
  ok(live.stale().length === 0, 'undo: in date again');
  m.change('base plate', (tx) => tx.addConnection({ type: 'baseplate', column: col }));
  ok(JSON.stringify(live.stale()) === JSON.stringify([b1]), 'a support (base plate) on a building 1 column: building 1 out of date', live.stale());
  m.undo();
  // negative control: the plain colour map (before the fix) keeps the old colours after the edit
  const plain = D.colorMap(m.state, res, b1);
  m.change('move rafter again', (tx) => tx.updateMember(raf, { end: [s0[0], s0[1], s0[2] + 10] }));
  ok(plain.get(col) === want.col && live.get(col) === GREY, 'negative control: the plain map keeps the column\'s stale colour, the live map does not');
  m.undo();

  // the real 3D view: the redraw at the change of state makes every member of the building grey, then back on undo
  const VENDOR = pathToFileURL(path.join(REPO, 'public_html/assets/vendor/three/0.186.1/')).href;
  if (!fs.existsSync(fileURLToPath(VENDOR + 'three.module.js'))) console.log('SKIP view3d part: three.js is not in the test mirror (run npm test, which fetches it)');
  else {
    register('data:text/javascript,' + encodeURIComponent(
      `export async function resolve(s, c, n) {
         if (s === 'three') return { url: ${JSON.stringify(VENDOR + 'three.module.js')}, shortCircuit: true };
         if (s.startsWith('three/addons/')) return { url: ${JSON.stringify(VENDOR + 'addons/')} + s.slice(13), shortCircuit: true };
         return n(s, c);
       }`));
    globalThis.getComputedStyle ??= () => ({ getPropertyValue: () => '' });
    const THREE = await import('three');
    const { View3D } = await mod('view3d.js');
    const v = Object.create(View3D.prototype);
    Object.assign(v, { scene: new THREE.Scene(), root: new THREE.Group(), overlay: new THREE.Group(), mode: '3d', modeOpts: {}, selection: [], hiddenPhases: new Set(),
      showBolts: true, pickables: [], picTex: new Map(), picMats: [], box: new THREE.Box3(), fitted: true, render() {}, label: () => new THREE.Group(), bubble: () => new THREE.Group() });
    v.applyTheme();
    const cache = {};
    let ver = m.version;
    const rebuild = () => { const b = build(m.state, { cache, dirty: m.dirtySince(ver) }); ver = m.version; return b; };
    v.setModel(m.state, rebuild(), null);
    // what design-ui does: colorize(map), and a whole redraw when the set of buildings out of date changes
    const map3 = D.liveColorMap(m.state, runs, () => m);
    v.setColors(map3);
    let was = map3.stale().join(',');
    const edit = (label, fn) => { m.change(label, fn); v.setModel(m.state, rebuild(), null); const now = map3.stale().join(','); if (now !== was) { was = now; v.setColors(map3); } };
    const mats = (mid) => [...v.inc.parts.values()].filter((r) => r.p.member === mid).map((r) => r.bm.userData.mat);
    const all = (mid, c) => mats(mid).length > 0 && mats(mid).every((k) => k === 'util:' + c);
    ok(all(raf, want.raf) && all(col, want.col) && all(pur, want.pur) && all(col2, want.col), 'in 3D: both buildings in their colours');
    edit('move rafter', (tx) => tx.updateMember(raf, { end: [s0[0], s0[1], s0[2] + 10] }));
    ok(all(raf, GREY) && all(col, GREY) && all(pur, GREY), 'in 3D: the edited rafter, the column of its frame and a purlin all grey', [mats(col)[0], mats(pur)[0]]);
    ok(all(col2, want.col), 'negative control in 3D: building 2 keeps its colours', mats(col2)[0]);
    m.undo(); v.setModel(m.state, rebuild(), null); { const now = map3.stale().join(','); if (now !== was) { was = now; v.setColors(map3); } }
    ok(all(raf, want.raf) && all(col, want.col) && all(pur, want.pur), 'in 3D: undo brings the colours back', [mats(col)[0]]);
  }
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
