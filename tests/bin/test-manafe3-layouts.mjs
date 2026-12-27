#!/usr/bin/env node
/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * Browser re-check 2026-11-29, FAIL 5: in Settings › Layout, AutoRev and PRO-cad (and the other built-in styles whose
 * layout files are not in Manafe3) could be picked and saved but did nothing. Up to 0.10 they were disabled with
 * "(not in Manafe3 yet)"; 0.11's page enabled them again.
 *   1. devshell/index.html: every ENABLED style is Classic or a layout the page carries (cc-workspace "layouts", each with
 *      its file in devshell/site/assets/workspaces); the nine others are disabled with "(not in Manafe3 yet)".
 *      DetailCraft 0.12.1 merge (user 2026-12-02): 12 -> 13 styles, 9 -> 10 disabled: upstream's own page adds Simple
 *      (simple-detailcraft) and ships it disabled; the rebrand gives it the same note.
 *   2. tools/manafe3-rebrand.mjs (EXCEPTIONS, OFF_LAYOUTS) writes that on upstream's own page (0.12.1, tag detailcraft-v0.12.1;
 *      until the 0.12.1 merge 0.11, git 219a7117^2), and
 *      is idempotent. Negative control: upstream's page as it is fails check 1 (nine enabled styles with no file).
 *   3. app-workspace.js decide(): a SAVED style with no layout file falls back to Classic with a status note. The real
 *      lines of decide()'s `if (!found)` branch are run with stubs; negative control: upstream's lines say nothing.
 * The same in the live page: tools/manafe3-ui-smoke.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
const MIRROR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = path.dirname(fs.realpathSync(path.join(MIRROR, 'fixtures')));   // the repo (fixtures/ is linked into the mirror)
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };

const { apply, OFF_LAYOUTS } = await import(pathToFileURL(path.join(ROOT, 'tools/manafe3-rebrand.mjs')).href);
/** Styles upstream's own page ships disabled (0.12.1: Simple), after the nine of OFF_LAYOUTS. */
const UP_OFF = [];   // 0.14.2 merge: upstream ships Simple enabled (value 'simple'); it is in OFF_LAYOUTS now
const F = await import(pathToFileURL(path.join(ROOT, 'devshell/site/assets/js/app-workspace-format.js')).href);

/** The page's styles: [{ value, disabled, off, name, note }] and its built-in layouts. */
function styles(html) {
  const cfg = JSON.parse(/<script type="application\/json" id="cc-workspace">([\s\S]*?)<\/script>/.exec(html)[1]);
  const out = [...html.matchAll(/<label class="shell-ws-opt( is-off)?"><input type="radio" name="workspace" value="([a-z0-9-]+)"( disabled)?>[^]*?<span class="shell-ws-name">([^<]*)(<span class="shell-hint-text">\(not in Manafe3 yet\)<\/span>)?/g)]
    .map((m) => ({ value: m[2], off: !!m[1], disabled: !!m[3], name: m[4].trim(), note: !!m[5] }));
  return { cfg, out };
}
/** Check 1 on a page: the problems (an enabled style without a layout, a disabled one without the note). */
function problems(html) {
  const { cfg, out } = styles(html);
  const real = new Set(['standard', ...(cfg.layouts || [])]);
  return [...out.filter((s) => !s.disabled && !real.has(s.value)).map((s) => 'enabled with no layout file: ' + s.value),
    ...out.filter((s) => s.disabled && !(s.off && s.note)).map((s) => 'disabled without "(not in Manafe3 yet)": ' + s.value)];
}

// ---- 1. the page as it is --------------------------------------------------------------------------------------------------
const page = fs.readFileSync(path.join(ROOT, 'devshell/index.html'), 'utf8');
{
  const { cfg, out } = styles(page);
  ok(out.length === 15, 'Settings › Layout lists 15 styles (0.12.1 adds Simple; 0.16.0 adds Rail and Focus)', out.map((s) => s.value));
  // 0.14.2 merge (2026-12-16): upstream now SHIPS every layout file (cc-workspace layouts lists all 13); Manafe3 keeps the ten
  // off until the user has checked the PEB menus in each of them in the browser (tools/manafe3-rebrand.mjs OFF_LAYOUTS)
  ok(problems(page).length === 0, 'every enabled style is Classic or a layout with its file; the others are disabled with "(not in Manafe3 yet)"', problems(page));
  const enabled = out.filter((s) => !s.disabled).map((s) => s.value);
  ok(JSON.stringify(enabled) === JSON.stringify(['standard', 'docked', 'toolbox']), 'enabled: Classic, Ribbon and project browser, Toolbox and info box', enabled);
  ok(JSON.stringify(out.filter((s) => s.disabled).map((s) => s.value)) === JSON.stringify([...OFF_LAYOUTS, ...UP_OFF]), 'disabled: the twelve of OFF_LAYOUTS (AutoRev, Duncan, Vector, Sketch, Multi-view, PRO-cad1–4, Simple, Rail, Focus)');
  const files = new Set(fs.readdirSync(path.join(ROOT, 'devshell/site/assets/workspaces')).map((f) => f.replace(/\.ccworkspace\.json$/, '')));
  ok((cfg.layouts || []).every((id) => files.has(id)) && OFF_LAYOUTS.every((id) => files.has(id) && (cfg.layouts || []).includes(id)),
    'each built-in layout of the page has its file; since 0.14.2 the ten off ones have theirs too (off by choice, not for want of a file)', [cfg.layouts, [...files]]);
  ok(styles(page).out.find((s) => s.value === 'autorev').name === 'AutoRev', 'the AutoRev label keeps its name');
}

// ---- 2. the rebrand step on upstream 0.12.1's page --------------------------------------------------------------------------
{
  let up = null;
  try { up = execFileSync('git', ['show', 'detailcraft-v0.16.0:devshell/index.html'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { /* a shallow clone */ }
  if (!up) console.log('SKIP part 2: upstream 0.16.0 (tag detailcraft-v0.16.0) is not in this clone');   // 0.16.0 merge: the page of the release merged
  else {
    const upOn = styles(up).out.filter((s) => !s.disabled).map((s) => s.value);
    ok(OFF_LAYOUTS.every((id) => upOn.includes(id)), 'negative control: upstream 0.16.0\'s page has all twelve of OFF_LAYOUTS enabled', upOn);
    const done = apply(up);
    ok(problems(done).length === 0 && styles(done).out.filter((s) => s.disabled).length === 12, 'the rebrand step disables the twelve on upstream\'s page', problems(done));
    ok(apply(done) === done, 'the rebrand step is idempotent');
    const strip = (h) => h.replace(/<script type="application\/json" id="cc-lang">[\s\S]*?<\/script>/, '');
    ok(styles(done).out.map((s) => s.value + s.disabled).join() === styles(page).out.map((s) => s.value + s.disabled).join() && strip(done).includes('value="pro-cad2" disabled'),
      'the page in the repo is what the rebrand step makes of upstream\'s (same styles, same disabled)');
  }
}

// ---- 3. decide(): a saved style with no layout file → Classic, with a status note --------------------------------------------
{
  const branch = (src) => { const a = src.indexOf('    if (!found)'), b = src.indexOf('    if (!found.ok)'); return a > 0 && b > a ? src.slice(a, b) : null; };
  const run = (code, want) => {
    const said = [], used = [];
    const label = { querySelector: () => ({ firstChild: { textContent: 'AutoRev ' } }) };
    const document = { querySelector: (q) => (q.includes(`value="${want}"`) ? { closest: () => label } : null) };
    const tell = (name, why) => said.push({ name, why }), use = (next, asked) => used.push(next);
    new Function('F', 'want', 'tell', 'use', 'asked', 'document', 'const found = undefined;\n' + code)(F, want, tell, use, false, document);
    return { said, used };
  };
  const src = fs.readFileSync(path.join(ROOT, 'devshell/site/assets/js/app-workspace.js'), 'utf8');
  const mine = branch(src);
  ok(mine && /Manafe3 \(changed file, browser check 2026-11-29, FAIL 5\)/.test(mine), 'decide()\'s no-layout branch carries the Manafe3 change');
  const r = run(mine, 'autorev');
  ok(r.used.length === 1 && r.used[0] === null, 'a saved "autorev": Classic (use(null))', r.used);
  ok(r.said.length === 1 && r.said[0].name === 'AutoRev' && r.said[0].why === 'shell.ws.why.notbuilt', 'with a status note naming AutoRev: "Not built in Manafe3 yet."', r.said);
  const f = run(mine, 'file:gone');
  ok(f.said.length === 1 && f.said[0].why === 'shell.ws.why.unknown' && f.used[0] === null, 'an imported file that is gone: as upstream (unknown interface style)', f.said);
  ok(/T\(why, \{ app: appName \}\)/.test(src), 'tell() fills {app} in the reason');
  const en = JSON.parse(fs.readFileSync(path.join(ROOT, 'devshell/site/assets/lang/shell/en.json'), 'utf8'));
  ok(en['shell.ws.why.notbuilt'] === 'Not built in {app} yet.' && /The layout \{name\} could not be used here \(\{why\}\); \{app\} shows its classic layout\./.test(en['shell.ws.fallback']), 'the note\'s words (existing strings: every language has them)');
  let up = null;
  try { up = execFileSync('git', ['show', '219a7117^2:devshell/site/assets/js/app-workspace.js'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { /* a shallow clone */ }
  if (up) { const u = run(branch(up), 'autorev'); ok(u.said.length === 0 && u.used[0] === null, 'negative control: upstream\'s lines fall back with no note', u.said); }
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
