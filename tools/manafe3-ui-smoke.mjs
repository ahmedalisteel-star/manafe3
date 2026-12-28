#!/usr/bin/env node
/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * manafe3-ui-smoke.mjs — the UI smoke test of the user's browser check (2026-11-29): the test that would have caught the
 * 0.10 `clashHideGen` bug. In headless Chrome / Edge over the DevTools Protocol (no packages), on the REAL app:
 *   1. Building… with its defaults (building 1: 24 m span, 4 × 6 m, apex haunch ON as a new building starts);
 *   2. Clashes tab → Check now: the list rows and the "hide generated" box must exist; ticking the box must redraw;
 *   3. EVERY report-panel tab ([data-tab]) rendered in turn: no exception, no console error, no empty panel;
 *   4. Design… Check (AISC, station by station — the UI, not the engine's speed, is under test) with 3D colours on: the
 *      panel's summary, legend and table must be filled; one rafter edited → "Design results out of date - run Design"
 *      shown; undo → hidden again; Codes "AISC only" kept after close / reopen; the Clashes tab "(4 of 432)" when ticked;
 *   4b. PEB › Connection parts (F2)… (F2 batch 1): the engine's parts drawn (base plates, knee plates, bolts, m3conn);
 *      Drawings opened on the preview sheet (an assembly sheet stamped PREVIEW - NOT FOR ISSUE); the sheet's canvas saved
 *      as PNG (--shot <file>, default <temp>/manafe3-f2-preview.png) and a screenshot of the page beside it (-page.png);
 *   5. Settings › Layout: the nine styles without a layout file disabled, and Simple (off upstream): 10 (DetailCraft 0.12.1
 *      merge, user 2026-12-02; was 9); enabled Classic, Ribbon, Toolbox and Drafting (0.12.1's page is a lab page,
 *      body.shell-lab, upstream FX.692, which also offers Drafting: its layout file is in Manafe3; was 3); a saved
 *      "autorev" → Classic with a status note.
 * FAILS (exit 1) on any page exception, console error, empty panel or missing element. Start the app first
 * (python manafe3.py, or the engine on 8765 and `node devshell/serve.mjs --port 8000`), then:
 *   node tools/manafe3-ui-smoke.mjs [http://localhost:8000/]
 * Browser: MANAFE3_CHROME, else Chrome or Edge in their standard Program Files folders. The profile is a temp folder.
 * Not part of npm test (it needs the app and the engine running); the Node-only check of the same panels is
 * tests/bin/test-manafe3-browsercheck.mjs.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const CHROME = [process.env.MANAFE3_CHROME, ...['ProgramFiles', 'ProgramFiles(x86)'].flatMap((k) => process.env[k] ? [path.join(process.env[k], 'Google/Chrome/Application/chrome.exe'), path.join(process.env[k], 'Microsoft/Edge/Application/msedge.exe')] : [])].find((p) => p && fs.existsSync(p));
if (!CHROME) { console.error('No Chrome or Edge found: set MANAFE3_CHROME to its path.'); process.exit(2); }
const ARGS = process.argv.slice(2), SHOT_AT = ARGS.indexOf('--shot');
const SHOT = SHOT_AT >= 0 ? path.resolve(ARGS[SHOT_AT + 1]) : path.join(os.tmpdir(), 'manafe3-f2-preview.png');
const URL0 = ARGS.find((a, i) => !a.startsWith('--') && ARGS[i - 1] !== '--shot') || 'http://localhost:8000/';
const PROFILE = fs.mkdtempSync(path.join(os.tmpdir(), 'manafe3-ui-smoke-'));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=9334', '--user-data-dir=' + PROFILE, '--no-first-run', '--no-default-browser-check', '--window-size=1600,1000', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ver;
for (let i = 0; i < 40 && !ver; i++) { try { ver = await (await fetch('http://127.0.0.1:9334/json/version')).json(); } catch { await sleep(250); } }
if (!ver) { console.error('The browser did not start.'); chrome.kill(); process.exit(2); }
const tgt = await (await fetch('http://127.0.0.1:9334/json/new?about:blank', { method: 'PUT' })).json();
const ws = new WebSocket(tgt.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const wait = new Map(); const problems = [];
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); return; }
  if (m.method === 'Runtime.exceptionThrown') problems.push('EXCEPTION ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('CONSOLE.error ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const run = async (expr) => { const r = await send('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) return { error: r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text }; return r.result?.result?.value; };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate', { url: URL0 });
await sleep(8000);
const H = `const $ = (s) => document.querySelector(s); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const M = () => { let m; window.ccAddonModel.read((x) => { m = x; }); return m; };
  const set = (sel, v) => { const e = $(sel); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); };
  const rep = () => $('[data-report]');`;
/** One step: its value; `fails(v)` lists what is wrong with it (missing elements, empty panels); page errors are added. */
const step = async (name, expr, fails = () => []) => {
  const before = problems.length;
  const v = await run(expr);
  const bad = v && v.error ? ['STEP ERROR ' + v.error] : fails(v || {});
  for (const b of bad) problems.push(name + ': ' + b);
  console.log((bad.length || problems.length > before ? 'FAIL ' : 'ok   ') + name + ': ' + JSON.stringify(v).slice(0, 400));
  for (const p of problems.slice(before)) console.log('     ' + p);
};
if (problems.length) { console.log('page load:'); for (const p of problems) console.log('     ' + p); }

await step('Building… with its defaults', H + `
  $('[data-m3-act="peb-building"]').click(); await sleep(2500);
  $('[data-m3-b-add]').click();
  for (let i = 0; i < 40 && $('dialog[data-m3-building]').open; i++) await sleep(500);
  return { members: M().state.members.length, buildings: (M().state.m3buildings || []).length, note: $('[data-m3-b-note]')?.textContent.slice(0, 120) };`,
(v) => (v.members > 300 && v.buildings === 1 ? [] : ['no building made']));

await step('Clashes: Check now, the list and the hide-generated box', H + `
  const tab = document.querySelector('[data-tab="clashes"]'); tab.click(); await sleep(500);
  const runBtn = rep().querySelector('[data-clash-run]'); if (!runBtn) return { noButton: true };
  runBtn.click(); await sleep(4000);
  const rows = rep().querySelectorAll('[data-clash]').length, groups = rep().querySelectorAll('[data-clash-cause]').length;
  const box = rep().querySelector('#dc-clash-hidegen'), count = document.querySelector('[data-count-clashes]').textContent;
  let after = null;
  if (box) { box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); await sleep(800); after = { rows: rep().querySelectorAll('[data-clash]').length, text: rep().textContent.match(/\\d+ hidden, \\d+ shown/)?.[0] || '', count: document.querySelector('[data-count-clashes]').textContent }; }
  return { rows, groups, box: !!box, count, after };`,
(v) => [...(v.noButton ? ['no Check now button'] : []), ...(v.rows > 0 ? [] : ['no clash rows']), ...(v.box ? [] : ['no hide-generated box']), ...(v.after && v.after.text ? [] : ['the box did not redraw the list']),
  ...(v.after && v.after.text && v.after.count === '(' + v.after.text.match(/, (\d+) shown/)[1] + ' of ' + v.count.slice(1) ? [] : ['the Clashes tab does not read "(shown of all)" with the box ticked: ' + v.after?.count])]);

await step('Every report-panel tab renders', H + `
  const out = [];
  for (const t of document.querySelectorAll('[data-tab]')) {
    t.click(); await sleep(700);
    const r = rep();
    out.push({ tab: t.dataset.tab, children: r.childElementCount, text: r.textContent.trim().length });
  }
  document.querySelector('[data-tab="problems"]')?.click();
  return { tabs: out };`,
(v) => [...(v.tabs?.length ? [] : ['no tabs found']), ...(v.tabs || []).filter((t) => !t.children || !t.text).map((t) => 'EMPTY panel: ' + t.tab)]);

await step('Design… Check, panel filled, colours, out of date after an edit, back on undo', H + `
  M().change('loads for the UI smoke test', (tx) => { tx.s.m3loads = { V: 45, exposure: 'C' }; });
  $('[data-m3-act="design"]').click(); await sleep(800);
  const d = $('dialog[data-m3-design]'); if (!d || !d.open) return { notOpen: true };
  set('[data-m3-d="code_basis"]', 'AISC'); set('[data-m3-d="stability"]', 'prismatic');
  $('[data-m3-d-check]').click();
  let note = '';
  for (let i = 0; i < 300; i++) { await sleep(3000); note = $('[data-m3-d-note]').textContent; if (/done in|Engine:|not running|No /.test(note)) break; }
  const filled = { summary: d.querySelector('[data-m3-d-summary]').textContent.trim().length, legend: d.querySelectorAll('[data-m3-d-legend] > span').length,
    rows: d.querySelectorAll('[data-m3-d-row]').length, colours: $('[data-m3-d-colours]').textContent };
  const staleBefore = !d.querySelector('[data-m3-d-stale]').hidden;
  window.__m3d1 = d.querySelector('[data-m3-d-summary]').textContent + '|' + [...d.querySelectorAll('[data-m3-d-row]')].map((x) => x.textContent).join('|');   // F2 #16
  const raf = M().state.members.find((m) => m.m3role === 'rafter');
  M().change('UI smoke: move a rafter', (tx) => tx.updateMember(raf.id, { end: [raf.end[0], raf.end[1], raf.end[2] + 10] })); await sleep(1500);
  const st = d.querySelector('[data-m3-d-stale]'), staleAfter = !st.hidden, staleText = st.textContent;
  M().undo(); await sleep(1500);
  const staleUndo = !d.querySelector('[data-m3-d-stale]').hidden;
  d.close(); $('[data-m3-act="design"]').click(); await sleep(500);
  const codesReopened = $('[data-m3-d="code_basis"]').value;
  d.close();
  return { note: note.slice(0, 160), ...filled, staleBefore, staleAfter, staleText, staleUndo, codesReopened };`,
(v) => [...(v.notOpen ? ['Design dialog did not open'] : []), ...(/done in/.test(v.note || '') ? [] : ['Design check not done: ' + v.note]),
  ...(v.summary > 0 && v.legend >= 5 && v.rows > 0 ? [] : ['EMPTY Design panel (summary / legend / table)']), ...(/on/.test(v.colours || '') ? [] : ['3D colours not on']),
  ...(!v.staleBefore && v.staleAfter && /Design results out of date - run Design/.test(v.staleText || '') && !v.staleUndo ? [] : ['out-of-date banner wrong (before / after edit / after undo)']),
  ...(v.codesReopened === 'AISC' ? [] : ['Codes "AISC only" not kept after close / reopen: ' + v.codesReopened])]);

// F2 batch 1: Connection parts (F2)… on the same building and loads, then the preview sheet in Drawings
await step('Connection parts (F2): parts drawn, Design still current and the same, preview sheet shown', H + `
  const item = $('[data-m3-act="conn-parts"]'); if (!item) return { noItem: true };
  item.click();
  for (let i = 0; i < 200 && item.dataset.m3State !== 'done' && item.dataset.m3State !== 'error'; i++) await sleep(3000);
  const s = M().state, mc = Object.values(s.m3conn || {})[0] || {};
  const r = { state: item.dataset.m3State, bases: (mc.bases || []).length, bolts: (mc.bolts || []).length, knee: s.members.filter((m) => /^knee_|^end_plate$/.test(m.m3role || '')).length, preview: !!mc.preview };
  // F2 #16 (user 2026-12-08): Connection parts changes no design input: Design still current, and a re-run gives the same result
  $('[data-m3-act="design"]').click(); await sleep(800);
  const d = $('dialog[data-m3-design]');
  r.designStale = !d.querySelector('[data-m3-d-stale]').hidden;
  $('[data-m3-d-check]').click(); let note = '';
  for (let i = 0; i < 300; i++) { await sleep(3000); note = $('[data-m3-d-note]').textContent; if (/done in|Engine:|not running|No /.test(note)) break; }
  r.designSame = window.__m3d1 === d.querySelector('[data-m3-d-summary]').textContent + '|' + [...d.querySelectorAll('[data-m3-d-row]')].map((x) => x.textContent).join('|');
  r.designStaleAfter = !d.querySelector('[data-m3-d-stale]').hidden;
  d.close();
  document.querySelector('[data-act="drawings"]').click(); await sleep(2500);
  const sel = $('[data-dwg-sheet]'), opt = [...sel.options].find((o) => /^A-.*PREVIEW, NOT FOR ISSUE/.test(o.textContent));
  r.sheet = opt ? opt.textContent.slice(0, 120) : null;
  if (opt) { sel.value = opt.value; sel.dispatchEvent(new Event('change', { bubbles: true })); await sleep(2000); }
  const cv = $('[data-dwg-canvas]'); r.png = opt && cv ? cv.toDataURL('image/png').length : 0;
  return r;`,
(v) => [...(v.noItem ? ['no Connection parts menu item'] : []), ...(v.state === 'done' ? [] : ['Connection parts not done: ' + v.state]),
  ...(v.bases > 0 && v.bolts > 0 && v.knee > 0 && v.preview ? [] : ['no parts drawn']),
  ...(v.designStale === false && v.designStaleAfter === false && v.designSame ? [] : ['Design out of date or changed after Connection parts (#16): ' + JSON.stringify([v.designStale, v.designStaleAfter, v.designSame])]), ...(v.sheet ? [] : ['no preview sheet in Drawings']), ...(v.png ? [] : ['no preview canvas'])]);
{
  const r = await run(`const cv = document.querySelector('[data-dwg-canvas]'); return cv ? cv.toDataURL('image/png') : null;`);
  if (typeof r === 'string' && r.startsWith('data:image/png;base64,')) { fs.writeFileSync(SHOT, Buffer.from(r.slice(22), 'base64')); console.log('     preview sheet PNG: ' + SHOT); }
  const pg = await send('Page.captureScreenshot', { format: 'png' });
  if (pg.result?.data) { const f = SHOT.replace(/\.png$/i, '') + '-page.png'; fs.writeFileSync(f, Buffer.from(pg.result.data, 'base64')); console.log('     page screenshot: ' + f); }
  await run(`document.querySelector('[data-dwg]')?.close?.();`);
}

// Settings › Layout (browser re-check, FAIL 5): the styles with no layout file are disabled; a saved one falls back to
// Classic with a status note after a reload
await step('Layouts: the twelve of OFF_LAYOUTS disabled', H + `
  const r = [...document.querySelectorAll('input[name="workspace"]')];
  return { all: r.length, disabled: r.filter((x) => x.disabled).map((x) => x.value), enabled: r.filter((x) => !x.disabled).map((x) => x.value) };`,
(v) => (v.disabled?.length === 12 && ['simple', 'rail', 'focus'].every((x) => v.disabled.includes(x)) && JSON.stringify(v.enabled) === JSON.stringify(['standard', 'docked', 'toolbox']) ? [] : ['layout styles not as expected']));
await run(`localStorage.setItem('cc-workspace', 'autorev');`);
await send('Page.reload', { ignoreCache: true }); await sleep(8000);
// since 0.14.2 upstream ships AutoRev's file: a choice saved earlier still opens it (it can't be picked anew); the no-file note is in test-manafe3-layouts
await step('Layouts: a saved AutoRev still opens (its file ships since 0.14.2)', `
  const said = (document.body.innerText.match(/The layout AutoRev could not be used here.*/) || [''])[0];
  const cls = document.body.className;
  localStorage.removeItem('cc-workspace');
  return { said, autorev: cls.includes('ws-layout-autorev'), wsOn: cls.split(' ').includes('ws-on') };`,
(v) => (v.autorev && v.wsOn && !v.said ? [] : ['the saved AutoRev did not open']));

console.log(problems.length ? `\nUI SMOKE FAILED: ${problems.length} problem(s)` : '\nUI smoke: no exception, no empty panel');
ws.close(); chrome.kill();
process.exit(problems.length ? 1 : 0);
