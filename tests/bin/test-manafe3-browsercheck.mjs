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
 * 3. Design colours (check 2): after a one-member edit the edited member reads grey (NOT EVALUATED, #8a8a8a) until
 *    Design runs again; unedited members keep their colours (negative control); a rename keeps the colour; a member
 *    made after the run reads grey. Through the real 3D view (view3d.js, partial update) when three.js is in the mirror.
 *    Negative control: the plain colour map (before the fix) keeps the edited member's old colour.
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

// ---- 3. Design colours after a one-member edit ---------------------------------------------------------------------------------
{
  const D = await mod('manafe3/design.js');
  const GREY = D.NOT_EVALUATED_COLOR;
  const m = new Model(emptyState('colours'));
  m.change('PEB building', (tx) => B.applyBuilding(tx, RES, { ...B.BUILDING_DEFAULTS, name: 'B1' }));
  m.change('no grids', (tx) => tx.setGrids({ x: [], y: [] }));
  const bid = m.state.m3buildings[0].id;
  const rows = [{ id: 'F3-RA', kind: 'rafter', code: 'AISC', ratio: 0.95 }, { id: 'F3-CA', kind: 'column', code: 'AISC', ratio: 0.40 }, { id: 'RA3', kind: 'purlin', code: 'AISI', ratio: 1.2 }];
  const purlinPiece = m.state.members.find((x) => x.m3role === 'purlin' && x.name.startsWith('RA3'));
  rows[2].id = purlinPiece.name;
  const res = { settings: { governing: 'AISC', code_basis: 'AISC' }, rows };
  const snap = D.designSnapshot(m.state, bid);                 // the request is made from this state
  const id = (n) => m.state.members.find((x) => x.name === n).id;
  const raf = id('F3-RA'), col = id('F3-CA'), pur = purlinPiece.id;
  const live = D.liveColorMap(m.state, res, bid, snap, () => m);
  const plain = D.colorMap(m.state, res, bid);
  ok(live.size === 3 && live.get(raf) === D.ratioColor(0.95) && live.get(col) === D.ratioColor(0.40) && live.get(pur) === D.ratioColor(1.2), 'right after the run: the three members in their band colours', [live.get(raf), live.get(col), live.get(pur)]);
  // edit ONE member: the coloured column moves 10 mm along x at its top
  const e0 = [...m.state.members.find((x) => x.id === col).end];
  m.change('move', (tx) => tx.updateMember(col, { end: [e0[0] + 10, e0[1], e0[2]] }));
  ok(live.get(col) === GREY, 'the edited member reads grey (NOT EVALUATED) until Design runs again', live.get(col));
  ok(live.get(raf) === D.ratioColor(0.95) && live.get(pur) === D.ratioColor(1.2), 'negative control: the members not edited keep their colours', [live.get(raf), live.get(pur)]);
  ok(plain.get(col) === D.ratioColor(0.40), 'negative control: the plain map (before the fix) keeps the edited member\'s old colour', plain.get(col));
  m.change('rename', (tx) => tx.updateMember(raf, { name: 'F3-RA renamed' }));
  ok(live.get(raf) === D.ratioColor(0.95), 'a rename changes no result: the colour stays');
  const nid = m.change('add', (tx) => tx.addMember({ ...m.state.members.find((x) => x.id === pur), id: undefined, name: 'RA3-new', holes: [], cuts: [] }));
  ok(live.get(nid) === GREY, 'a member of the building made after the run reads grey', live.get(nid));
  m.change('back', (tx) => tx.updateMember(col, { end: e0 }));
  ok(live.get(col) === D.ratioColor(0.40), 'moved back to the state of the run: its colour again', live.get(col));

  // the real 3D view: a partial update redraws the edited member grey, the others keep their instances and colours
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
    const m2 = new Model(emptyState('view'));
    m2.change('PEB building', (tx) => B.applyBuilding(tx, RES, { ...B.BUILDING_DEFAULTS, name: 'B1' }));
    m2.change('no grids', (tx) => tx.setGrids({ x: [], y: [] }));
    const b2 = m2.state.m3buildings[0].id;
    const cache = {};
    let ver = m2.version;
    const rebuild = () => { const b = build(m2.state, { cache, dirty: m2.dirtySince(ver) }); ver = m2.version; return b; };
    v.setModel(m2.state, rebuild(), null);
    const snap2 = D.designSnapshot(m2.state, b2);
    const res2 = { settings: { governing: 'AISC', code_basis: 'AISC' }, rows: [{ id: 'F3-RA', kind: 'rafter', code: 'AISC', ratio: 0.95 }, { id: 'F3-CA', kind: 'column', code: 'AISC', ratio: 0.40 }, { id: purlinPiece.name, kind: 'purlin', code: 'AISI', ratio: 1.2 }] };
    v.setColors(D.liveColorMap(m2.state, res2, b2, snap2, () => m2));
    const idOf = (n) => m2.state.members.find((x) => x.name === n).id;
    const r2 = idOf('F3-RA'), p2 = idOf(purlinPiece.name), c2 = idOf('F3-CA');
    const mats = (mid) => [...v.inc.parts.values()].filter((r) => r.p.member === mid).map((r) => r.bm.userData.mat);
    ok(mats(r2).length >= 3 && mats(r2).every((k) => k === 'util:' + D.ratioColor(0.95)) && mats(p2).every((k) => k === 'util:' + D.ratioColor(1.2)), 'in 3D: the rafter and the purlin in their colours', [mats(r2)[0], mats(p2)[0]]);
    const lift = (mid) => { const p0 = m2.state.members.find((x) => x.id === mid), s0 = [...p0.start], e1 = [...p0.end]; m2.change('move', (tx) => tx.updateMember(mid, { start: [s0[0], s0[1], s0[2] + 5], end: [e1[0], e1[1], e1[2] + 5] })); };
    lift(p2);
    v.lastUpdate = null;
    v.setModel(m2.state, rebuild(), null);   // the first grey part: no grey batch yet, so this one redraw is whole (view3d updateParts → false)
    ok(mats(p2).length > 0 && mats(p2).every((k) => k === 'util:' + GREY), 'in 3D: the edited purlin is grey', mats(p2));
    ok(mats(r2).every((k) => k === 'util:' + D.ratioColor(0.95)), 'negative control in 3D: the rafter not edited keeps its colour', mats(r2));
    // a second one-member edit (the coloured rafter itself): a PARTIAL update, the rafter grey, the purlin still grey
    const r0 = m2.state.members.find((x) => x.id === r2), rs = [...r0.start], re = [...r0.end];
    m2.change('move rafter', (tx) => tx.updateMember(r2, { start: [rs[0], rs[1], rs[2] + 5], end: [re[0], re[1], re[2] + 5] }));
    v.lastUpdate = null;
    v.setModel(m2.state, rebuild(), null);
    ok(v.lastUpdate && v.lastUpdate.added >= 3 && mats(r2).every((k) => k === 'util:' + GREY) && mats(p2).every((k) => k === 'util:' + GREY), 'in 3D (partial update): the edited rafter turns grey too, the purlin stays grey', [v.lastUpdate, mats(r2)[0]]);
    ok(mats(c2).length >= 3 && mats(c2).every((k) => k === 'util:' + D.ratioColor(0.40)), 'negative control in the partial update: the column not edited keeps its colour', mats(c2));
  }
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
