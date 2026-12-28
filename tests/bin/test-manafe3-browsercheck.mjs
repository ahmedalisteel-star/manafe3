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
 *    Follow-up (user, 2026-11-29): (1) an end plate's parameters edited → its building grey, the other not; member ids kept
 *    deeper in a connection (members: [a, b], host: { id }) are in the key too (negative control: the old top-level filter
 *    misses them); (3) a member renamed to another member's old engine name never shows that member's colour (the run
 *    keeps its names; negative control: the map by the names now gives the wrong colour).
 *    Re-check (user, 2026-11-29): with "hide generated" ticked the Clashes tab reads "(4 of 404)" (shown of all), on any
 *    tab; unticked "(404)". Negative control: renderReport without clash-ui's count (upstream's line) says "(404)".
 *    Items 20 / 18 (2026-12-16): the flange braces seated on their webs and the wind-column-top braces off the cap plates:
 *    404 -> 378 clashes in 13 -> 9 type groups; ticked: all 378 hidden, 0 shown (the cap plate × flange brace group is gone),
 *    "(0 of 378)"; unticked "(378)".
 *    N6 (2026-12-23, the flange-brace clips; every brace x frame / brace x brace clash gone): 378 -> 72 clashes in 9 -> 5 groups,
 *    ticked all 72 hidden, 0 shown, "(0 of 72)"; unticked "(72)".
 * 4. File › New / Open (setModel → modelLoaded) on the REAL Design panel (design-ui.js on the minimal DOM, the engine
 *    stubbed): the stored runs, the 3D colours and the out-of-date banner go; a run still running when another model is
 *    opened is dropped. Negative control: design-ui.js without that guard in the mirror colours the new model.
 *    Re-check: the dialog's choices (Codes: AISC only) survive close / reopen for the session; "Keep as project settings"
 *    puts them in the model and the saved file; File › New drops the session's. Negative control: the dialog filled from
 *    the model alone (the old fillSettings, in the mirror) is back at "side by side" on reopen.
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
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'id') this.id = String(v); if (k.startsWith('data-')) this.dataset[k.slice(5).replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase())] = String(v); if (k === 'value') this.value = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  addEventListener(t, f) { (this.on[t] ||= []).push(f); }
  dispatchEvent(e) { for (const f of this.on[e.type] || []) f(e); return true; }
  append(...c) { this.children.push(...c); }
  replaceChildren(...c) { this.children = c; }
  set textContent(v) { this._text = String(v); this.children = []; }
  get textContent() { return this._text + this.children.map((c) => (c instanceof E ? c.textContent : String(c))).join(''); }
  all(pred, out = []) { for (const c of this.children) if (c instanceof E) { if (pred(c)) out.push(c); c.all(pred, out); } return out; }
  querySelectorAll() { return []; }
  // for design-ui.js / peb-menu.js
  style = { cssText: '' }; hidden = false; open = false;
  set innerHTML(v) { this._html = String(v); }
  get options() { return this.children; }
  after() {} contains() { return false; } getBoundingClientRect() { return {}; }
  showModal() { this.open = true; } close() { this.open = false; }
}
globalThis.document ??= {};
globalThis.document.createElement = (tag) => new E(tag);
globalThis.document.querySelector ??= () => null;
globalThis.document.addEventListener ??= () => {};
globalThis.document.body ??= new E('body');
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
  const { clashPanel, clashCount } = mountClashFn({
    get clashHideGen() { return clashHideGen; }, set clashHideGen(v) { clashHideGen = v; },
    hiddenPhases: new Set(), print: noop, exists: () => true, setTool: noop, setSelection: noop, numIn: () => new E('input'), renderReport: () => renderReport(),
    get model() { return ST.model; }, get clashRes() { return ST.clashRes; }, set clashRes(v) { ST.clashRes = v; }, get built() { return ST.built; },
    get clashTol() { return ST.clashTol; }, set clashTol(v) { ST.clashTol = v; }, get reportTab() { return ST.reportTab; }, set reportTab(v) { ST.reportTab = v; },
    get marks() { return ST.marks; }, get tool() { return ST.tool; }, get view() { return ST.view; },
  });
  const rp = mountReportPanel({ ST, ui, setTool: noop, select: noop, refForPart: () => null, nestPanel: () => [], root: new E('div'), get clashPanel() { return clashPanel; }, get clashCount() { return h0.withCount ? clashCount : undefined; } });
  const h0 = { withCount: true };
  renderReport = () => { try { rp.renderReport(); } catch (e) { errors.push(e); } };
  const rows = () => ui.report.all((n) => n.tagName === 'TR' && 'clash' in n.dataset);
  const groups = () => ui.report.all((n) => 'clashCause' in n.dataset);
  const said = () => ST.clashRes.review.groups.filter((g) => groups().some((q) => q.dataset.clashCause === g.cause)).reduce((s, g) => s + g.count, 0);
  const hideBox = () => ui.report.all((n) => n.id === 'dc-clash-hidegen')[0];
  const run = () => ui.report.all((n) => n.tagName === 'BUTTON' && 'clashRun' in n.dataset)[0];
  return { ST, ui, errors, renderReport, rows, groups, said, hideBox, run, h0 };
}

// ---- 1. Check now → the list and the hide-generated box ------------------------------------------------------------------------
{
  const h = harness(mountClash);
  h.renderReport();
  ok(h.errors.length === 0 && h.run(), 'the clash tab renders with its Check now button', h.errors.map(String));
  h.run().dispatchEvent(new Event('click'));
  ok(h.errors.length === 0, 'Check now: no exception while rendering', h.errors.map(String));
  ok(h.ST.clashRes?.clashes.length === 72 && h.ui.countClashes.textContent === '(72)', 'building 1: 72 clashes, tab count (72)', [h.ST.clashRes?.clashes.length, h.ui.countClashes.textContent]);
  // 0.17: the list is by cause and assembly, like places in one line; the counts said in the headings are still all 72
  const LINES = h.rows().length;
  ok(LINES === 17 && h.groups().length > 0 && h.said() === 72, 'the list: 17 lines, under their causes they stand for all 72 clashes', [LINES, h.groups().length, h.said()]);
  const box = h.hideBox();
  ok(box && box.tagName === 'INPUT' && 'clashHideGen' in box.dataset && box.checked === false, 'the hide-generated box is there, unticked');
  box.checked = true; box.dispatchEvent(new Event('change'));
  ok(h.errors.length === 0 && h.rows().length === 0 && /72 hidden, 0 shown/.test(h.ui.report.textContent), 'ticked: 72 hidden, 0 shown', [h.rows().length, h.errors.map(String)]);
  ok(h.groups().length === 0, 'no group shown (the cap plate × flange brace group is gone: item 18)', h.groups().map((g) => g.dataset.clashCause));
  ok(h.hideBox()?.checked === true, 'the box stays ticked after the redraw');
  ok(h.ui.countClashes.textContent === '(0 of 72)', 'ticked: the Clashes tab reads "(0 of 72)"', h.ui.countClashes.textContent);
  h.ST.reportTab = 'problems'; h.renderReport();
  ok(h.ui.countClashes.textContent === '(0 of 72)', 'on another tab too', h.ui.countClashes.textContent);
  h.h0.withCount = false; h.renderReport();
  ok(h.ui.countClashes.textContent === '(72)', 'negative control: without the count from clash-ui (the upstream line) the tab says "(72)" with the box ticked', h.ui.countClashes.textContent);
  h.h0.withCount = true; h.ST.reportTab = 'clashes'; h.renderReport();
  const box2 = h.hideBox(); box2.checked = false; box2.dispatchEvent(new Event('change'));
  ok(h.ui.countClashes.textContent === '(72)' && h.rows().length === LINES && h.said() === 72, 'unticked: "(72)" and the whole list again', h.ui.countClashes.textContent);
  h.hideBox().checked = true; h.hideBox().dispatchEvent(new Event('change'));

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

  // item 1: an end plate on building 1, its parameters edited → building 1 out of date, building 2 not
  m.change('end plate', (tx) => tx.addConnection({ type: 'endplate', beam: raf, end: 'start', column: col }));
  const jp = m.state.connections.find((c) => c.type === 'endplate' && c.beam === raf);
  const pk = Object.keys(jp?.params || {}).find((k) => typeof jp.params[k] === 'number');
  ok(jp && pk, 'an end plate on a building 1 rafter, with a number parameter', jp);
  const liveE = D.liveColorMap(m.state, [{ result: res, buildingId: b1, key: D.buildingKey(m.state, b1) }, { result: res, buildingId: b2, key: D.buildingKey(m.state, b2) }], () => m);
  ok(liveE.stale().length === 0, 'runs taken with the end plate: in date');
  m.change('end plate edit', (tx) => tx.updateConnection(jp.id, { [pk]: jp.params[pk] + 2 }));
  ok(JSON.stringify(liveE.stale()) === JSON.stringify([b1]) && liveE.get(pur) === GREY && liveE.get(col2) === want.col,
    'an end-plate edit: building 1 grey (a purlin too); negative control: building 2 keeps its colour', [liveE.stale(), pk]);
  m.undo(); ok(liveE.stale().length === 0, 'undo the end-plate edit: in date'); m.undo();
  // ids kept deeper in a connection (no connection type does this today: every type keeps them in top-level fields)
  const conn = (c) => ({ ...m.state, connections: [c] });
  const deep = [[{ id: 'jx', type: 'future', members: [raf, col], params: { t: 10 } }, { id: 'jx', type: 'future', members: [raf, col], params: { t: 12 } }],
    [{ id: 'jy', type: 'future', host: { id: col }, params: { t: 8 } }, { id: 'jy', type: 'future', host: { id: col }, params: { t: 9 } }]];
  for (const [c0, c1] of deep) {
    const k = (c, bid) => D.buildingKey(conn(c), bid);
    ok(k(c0, b1) !== k(c1, b1) && k(c0, b2) === k(c1, b2), `a connection with its ids in ${c0.members ? 'members: [a, b]' : 'host: { id }'}: edited → building 1's key changes, building 2's not`);
    const oldFilter = (c, bid) => { const ids = new Set(B.membersOfBuilding(m.state, bid).map((x) => x.id)); return Object.values(c).some((v) => typeof v === 'string' && ids.has(v)); };
    ok(!oldFilter(c0, b1) && D.refersTo(c0, new Set([col])), 'negative control: the old top-level filter misses it, the nested search finds it');
  }

  // item 3: X (the rafter) renamed to Y's (the column's) old engine name, Y renamed away; a colour map made AFTER that
  const runsN = [{ result: res, buildingId: b1, key: D.buildingKey(m.state, b1), names: D.namesOf(m.state, b1) }];
  m.change('swap names', (tx) => { tx.updateMember(col, { name: 'F3-CA old' }); tx.updateMember(raf, { name: 'F3-CA' }); });
  ok(m.state.members.find((x) => x.id === raf).name === 'F3-CA', 'the rafter now carries the column\'s old engine name');
  const afterRename = D.liveColorMap(m.state, runsN, () => m);
  ok(afterRename.get(raf) === want.raf && afterRename.get(col) === want.col && afterRename.stale().length === 0,
    'a map made after the rename: the rafter keeps ITS colour, never the column\'s; the column keeps its own', [afterRename.get(raf), afterRename.get(col)]);
  ok(D.colorMap(m.state, res, b1).get(raf) === want.col, 'negative control: the map by the names now gives the rafter the column\'s colour (the old way)');
  ok(JSON.stringify(D.memberIdsOf(m.state, b1, ['F3-CA'], runsN[0].names)) === JSON.stringify([col]) && JSON.stringify(D.memberIdsOf(m.state, b1, ['F3-CA'])) === JSON.stringify([raf]),
    'a click on the F3-CA row selects the column it was (by the run\'s names), not the renamed rafter');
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

// ---- 4. File › New / Open on the real Design panel: runs, colours and the banner go; a late run is dropped ---------------------
{
  const { modelLoaded } = await mod('manafe3/panels.js');
  const D = await mod('manafe3/design.js');
  const src = fs.readFileSync(path.join(APP, 'detailcraft.js'), 'utf8');
  const body = src.slice(src.indexOf('function setModel(m)'), src.indexOf('// ---- toolbar ----'));
  ok(/m3ModelLoaded\(\)/.test(body), 'detailcraft.js setModel() tells the Manafe3 panels (modelLoaded)');
  const fresh = () => { const x = new Model(emptyState('d')); x.change('B1', (tx) => B.applyBuilding(tx, RES, { ...B.BUILDING_DEFAULTS, name: 'B1' })); x.change('loads', (tx) => { tx.s.m3loads = { V: 45, exposure: 'C' }; }); return x; };
  const summary = { weight: { t: 1, kg_m2: 1, plan_m2: 1 }, max_ratio: 0.95, not_evaluated: 0, unverified_rows: 0, max_by_type: {}, service: [], unverified_items: [] };
  const result = { settings: { governing: 'AISC', code_basis: 'AISC' }, summary, calc: {}, rows: [{ id: 'F3-RA', kind: 'rafter', code: 'AISC', ratio: 0.95 }, { id: 'F3-CA', kind: 'column', code: 'AISC', ratio: 0.4 }] };
  let release = null;   // the engine stub: a poll answers "done" at once, or only once released
  globalThis.fetch = async (url) => ({ ok: true, json: async () => (/design$/.test(url) ? { job: 'j1' } : release ? (await release, { status: 'done', result }) : { status: 'done', result }) });
  const mount = async (file) => {
    let cur = fresh(); const colours = []; const printed = [];
    const ui = (await import(pathToFileURL(path.join(APP, file)).href)).mountDesign({ model: () => cur, edit: () => true, print: (t) => printed.push(t), select: () => {}, colorize: (map) => colours.push(map), download: () => {} });
    const q = (pred) => ui.dialog.all(pred)[0];
    const stale = q((n) => 'm3DStale' in n.dataset), note = q((n) => 'm3DNote' in n.dataset), check = q((n) => 'm3DCheck' in n.dataset);
    const until = async (cond) => { for (let i = 0; i < 100 && !cond(); i++) await new Promise((r) => setTimeout(r, 100)); };
    return { get m() { return cur; }, set m(v) { cur = v; }, ui, colours, printed, stale, note, check, until, open: () => ui.button.dispatchEvent(new Event('click')) };
  };
  const p = await mount('manafe3/design-ui.js');
  p.open(); p.check.dispatchEvent(new Event('click'));
  await p.until(() => /done in/.test(p.note.textContent));
  const raf = B.membersOfBuilding(p.m.state, p.m.state.m3buildings[0].id).find((x) => x.name === 'F3-RA').id;
  const lastMap = () => p.colours[p.colours.length - 1];
  ok(/done in/.test(p.note.textContent) && lastMap()?.get(raf) === D.ratioColor(0.95) && p.stale.hidden, 'the real panel: a Check run, 3D colours on, no banner', [p.note.textContent, p.stale.hidden]);
  const r0 = p.m.state.members.find((x) => x.id === raf);
  p.m.change('move rafter', (tx) => tx.updateMember(raf, { end: [r0.end[0], r0.end[1], r0.end[2] + 10] }));
  ok(!p.stale.hidden && /Design results out of date - run Design/.test(p.stale.textContent) && lastMap()?.get(raf) === D.NOT_EVALUATED_COLOR, 'an edit: the banner shows, the rafter grey', p.stale.textContent);
  p.m = fresh(); modelLoaded();   // File › New / Open: setModel → modelLoaded
  ok(p.stale.hidden && lastMap() === null && !p.ui.dialog.open, 'after File › New / Open: no banner, the 3D colours off, the dialog closed');
  p.open();
  ok(/Check a building/.test(p.note.textContent) && !p.ui.dialog.all((n) => 'm3DRow' in n.dataset).length, 'the panel reopened: no stored run, no rows (the old model\'s runs dropped)', p.note.textContent);
  p.m.change('move rafter', (tx) => tx.updateMember(p.m.state.members.find((x) => x.m3role === 'rafter').id, { name: 'renamed' }));
  ok(p.stale.hidden, 'an edit on the new model: no banner (no run of the old model left to go out of date)');
  // the dialog's choices: Codes "AISC 360-16 only" survives close / reopen; kept in the model → in the saved file; File › New drops it
  const codes = (q) => q.ui.dialog.all((n) => n.dataset.m3D === 'code_basis')[0];
  const pick = (q, v) => { const e = codes(q); e.value = v; e.dispatchEvent(new Event('change')); };
  const reopen = (q) => { q.ui.dialog.close(); q.open(); };
  {
    const q = await mount('manafe3/design-ui.js');
    q.open();
    ok(codes(q).value === 'both', 'a new model: Codes reads side by side (the default)', codes(q).value);
    pick(q, 'AISC'); reopen(q);
    ok(codes(q).value === 'AISC', 'AISC only, closed and reopened: still AISC only', codes(q).value);
    ok(q.m.state.m3design === undefined, 'a choice alone is not a model edit (nothing goes out of date, no undo step)');
    q.ui.dialog.all((n) => 'm3DSave' in n.dataset)[0].dispatchEvent(new Event('click'));
  }
  {
    // "Keep as project settings" through the real edit: then the saved file carries it and an opened copy shows it
    let cur = fresh();
    const ui = (await import(pathToFileURL(path.join(APP, 'manafe3/design-ui.js')).href)).mountDesign({ model: () => cur, edit: (label, fn) => cur.change(label, fn), print: () => {}, select: () => {}, colorize: () => {}, download: () => {} });
    const q = { ui, open: () => ui.button.dispatchEvent(new Event('click')) };
    q.open(); pick(q, 'AISC');
    ui.dialog.all((n) => 'm3DSave' in n.dataset)[0].dispatchEvent(new Event('click'));
    ok(cur.state.m3design?.code_basis === 'AISC', 'Keep as project settings: the model holds AISC only', cur.state.m3design);
    const { readModel } = await mod('model.js');
    const back = readModel(cur.toJSON());   // toJSON gives the file text
    const st = back.state || back;
    ok(st.m3design?.code_basis === 'AISC', 'saved and opened again: AISC only', st.m3design);
    cur = new Model(emptyState('other')); modelLoaded(); q.open();
    ok(codes(q).value === 'both', 'File › New: the new model\'s settings (the default), not the old session choice', codes(q).value);
    pick(q, 'ECP'); reopen(q); ok(codes(q).value === 'ECP', 'a choice on the new model survives a reopen too');
  }
  {
    // negative control: the dialog filled from the model alone (the old fillSettings) forgets the choice
    const fixed = '...(model().state.m3design || {}), ...(chosen || {}) };';
    const dsrc = fs.readFileSync(path.join(APP, 'manafe3/design-ui.js'), 'utf8');
    ok(dsrc.includes(fixed), 'design-ui.js fills the dialog with the session choices');
    const neg = path.join(APP, 'manafe3/design-ui-negctl2.js');
    fs.writeFileSync(neg, dsrc.replace(fixed, '...(model().state.m3design || {}) };'));
    try { const q = await mount('manafe3/design-ui-negctl2.js'); q.open(); pick(q, 'AISC'); reopen(q); ok(codes(q).value === 'both', 'negative control: without them, reopened → side by side again (the bug)', codes(q).value); }
    finally { fs.rmSync(neg, { force: true }); }
  }

  // a run still running when another model is opened
  const late = async (q) => {
    let go; release = new Promise((r) => { go = r; });
    q.open(); q.check.dispatchEvent(new Event('click'));
    await new Promise((r) => setTimeout(r, 100));
    q.m = fresh(); modelLoaded(); const n0 = q.colours.length;
    go(); await q.until(() => !/Checking/.test(q.note.textContent)); release = null;
    return q.colours.slice(n0).filter(Boolean).length;
  };
  ok(await late(p) === 0 && p.stale.hidden && /dropped/.test(p.note.textContent), 'a run that ends after File › Open is dropped: no colours on the new model', p.note.textContent);
  // negative control: design-ui.js without the guard (in the mirror) colours the new model with the old model's result
  const guard = "if (loadAt !== loads) { note.textContent = 'A different model was opened while Design ran: its result was dropped.'; return; }";
  const dsrc = fs.readFileSync(path.join(APP, 'manafe3/design-ui.js'), 'utf8');
  ok(dsrc.includes(guard), 'design-ui.js has the guard');
  const neg = path.join(APP, 'manafe3/design-ui-negctl.js');
  fs.writeFileSync(neg, dsrc.replace(guard, ''));
  try { ok(await late(await mount('manafe3/design-ui-negctl.js')) > 0, 'negative control: without the guard the late run colours the new model'); }
  finally { fs.rmSync(neg, { force: true }); }
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
