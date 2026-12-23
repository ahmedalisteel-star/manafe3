#!/usr/bin/env node
/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * manafe3-rebrand.mjs — Manafe3 file (not part of upstream DetailCraft).
 *
 * Replaces the visible upstream product names with "Manafe3", as TRADEMARKS.md asks of a fork: the app bar, the
 * page title, devshell/app.json, the language files and the help. Re-run it after every merge of an upstream
 * DetailCraft release (`git merge detailcraft-vX.Y.Z`), then run the tests. It is idempotent.
 *
 *   node tools/manafe3-rebrand.mjs            rewrite the files
 *   node tools/manafe3-rebrand.mjs --check    list files that still need it; exit 1 if any
 *
 * Not touched on purpose (see HANDOVER.md § Rename): internal ids (slug "detailcraft", file names, the
 * detailcraft-clip / .detailcraft.json formats), code comments, and the producer strings written into exported
 * files (NC, IFC, PDF, KISS, USD), which upstream tests assert; those move in a later phase together with their tests.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NAME = 'Manafe3';

/** Ordered: longer phrases first. Case-sensitive, so lowercase ids and getcadcraft.com URLs are never touched. */
const RULES = [
  ['CadCraft Studio', `${NAME} Desktop`],
  ['CadCraft classic', 'Classic'],
  ['DetailCraft', NAME],
  ['CadCraft', NAME],
];

/** Files whose every occurrence is visible text. */
function targets() {
  const out = [];
  const walk = (dir, test) => {
    if (!fs.existsSync(dir)) return;
    for (const n of fs.readdirSync(dir)) {
      const p = path.join(dir, n);
      if (fs.statSync(p).isDirectory()) walk(p, test);
      else if (test(p)) out.push(p);
    }
  };
  walk(path.join(ROOT, 'app/lang'), (p) => p.endsWith('.json'));
  walk(path.join(ROOT, 'app/help'), (p) => /\.(md|js)$/.test(p));
  walk(path.join(ROOT, 'devshell/site/assets/lang'), (p) => p.endsWith('.json'));
  walk(path.join(ROOT, 'devshell/site/assets/help'), (p) => p.endsWith('.md'));
  // add-on language files (DetailCraft 0.10: app/addons/regs/lang/*.json) — visible text; addon.json (author) and the
  // add-ons' code comments are not touched (user 2026-11-18: app/addons/ added to the rebrand)
  walk(path.join(ROOT, 'app/addons'), (p) => p.endsWith('.json') && path.basename(path.dirname(p)) === 'lang');
  for (const f of ['devshell/index.html']) out.push(path.join(ROOT, f));
  return out;
}

/** Visible strings inside code files: [file, exact upstream text, replacement]. */
const SPOTS = [
  ['devshell/app.json', '"name": "DetailCraft"', '"name": "Manafe3"'],
  ['app/detailcraft.js', "model.state.name + ' — DetailCraft'", "model.state.name + ' — Manafe3'"],
  ['app/detailcraft.js', "model.state.name + ' — DetailCraft | CadCraft'", "model.state.name + ' — Manafe3'"],   // 0.10: the fallback beside ccSetDocTitle
  ['app/detailcraft.js', "[{ description: 'DetailCraft', extensions", "[{ description: 'Manafe3', extensions"],
  ['app/detailcraft.js', "[{ description: 'DetailCraft, IFC, project bundle'", "[{ description: 'Manafe3, IFC, project bundle'"],
];

/**
 * Exceptions (user 2026-11-24, DetailCraft 0.11 merge): visible texts where the plain renaming would say something false.
 * 0.11 DC.27's "Save for 0.10" names an upstream version ("DetailCraft 0.10 and older"): renamed it would read
 * "Manafe3 0.10", a version Manafe3 never had. Applied after RULES to the same files, so the next merge keeps our text
 * (the left side is the text after RULES; the plain "Save for 0.10" label too). Keep the en.json strings and the copies
 * in devshell/index.html (button, title, the page's embedded strings) together.
 */
const OLDER = 'Older file format (before 0.11)';
/** The built-in layout styles without a layout file in Manafe3 (browser check 2026-11-29). Exported for the test. */
export const OFF_LAYOUTS = ['autorev', 'duncan', 'vector', 'sketch', 'rhino', 'pro-cad1', 'pro-cad2', 'pro-cad3', 'pro-cad4', 'simple', 'rail', 'focus'];   // 0.14.2 merge: upstream's renamed 'simple' layout too (its file now ships; enabling the layouts is the user's call); 0.16.0 merge: its new Rail and Focus too
const EXCEPTIONS = [
  ['Save a copy that Manafe3 0.10 and older open: the ids of new members are numbered again into the range those builds read',
    `Save a copy in the ${OLDER.toLowerCase()}: the ids of new members are numbered again into the range older builds read`],
  ['Save a copy for Manafe3 0.10 and older', `Save a copy in the ${OLDER.toLowerCase()}`],
  ['a copy for Manafe3 0.10 and older.', `a copy in the ${OLDER.toLowerCase()}.`],
  ['"Save for 0.10"', `"${OLDER}"`],                     // en.json and the page's embedded strings
  ['<span>Save for 0.10</span>', `<span>${OLDER}</span>`],   // devshell/index.html: the button
  // Browser check 2026-11-29 (FAIL 5): the Settings › Layout styles whose layout files are not in Manafe3 (only docked,
  // toolbox and drafting ship in devshell/site/assets/workspaces) are disabled with "(not in Manafe3 yet)", as they were
  // up to 0.10; 0.11's page enabled them, and a pick was saved but did nothing. A [RegExp, replacement] entry: it catches
  // the label whatever its icon and name, and leaves a disabled one (is-off) alone, so it is idempotent.
  [new RegExp(`<label class="shell-ws-opt"><input type="radio" name="workspace" value="(${OFF_LAYOUTS.join('|')})">( <i class="bi [a-z0-9-]+" aria-hidden="true"></i> <span><span class="shell-ws-name">)([^<]*)</span>`, 'g'),
    '<label class="shell-ws-opt is-off"><input type="radio" name="workspace" value="$1" disabled>$2$3 <span class="shell-hint-text">(not in Manafe3 yet)</span></span>'],
  // DetailCraft 0.12.1 merge (user 2026-12-02): Save writes <name>.manafe3, not upstream's <name>.detailcraft (0.12 DC.130); Open
  // still reads .detailcraft and .json. The visible extension `.detailcraft` (not a key like "shell.newhere.app.detailcraft",
  // not the older `.detailcraft.json`) reads `.manafe3`; then the page's file picker keeps .detailcraft. Idempotent.
  [/(?<![\w,])\.detailcraft(?![.\w-])|(?<=Untitled|\\u003E|name>)\.detailcraft(?![.\w-])/g, '.manafe3'],
  ['accept=".manafe3,.json,', 'accept=".manafe3,.detailcraft,.json,'],
];

/** The renaming of one file's text (exported for tests/bin/test-manafe3-layouts.mjs). */
export function apply(text) {
  for (const [a, b] of RULES) text = text.split(a).join(b);
  for (const [a, b] of EXCEPTIONS) text = a instanceof RegExp ? text.replace(a, b) : text.split(a).join(b);
  return text;
}

const main = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);   // run, not imported by a test
const check = process.argv.includes('--check');
const pending = [];
if (main) for (const f of targets()) {
  const src = fs.readFileSync(f, 'utf8');
  const dst = apply(src);
  if (dst !== src) { pending.push(path.relative(ROOT, f)); if (!check) fs.writeFileSync(f, dst); }
}
if (main) for (const [rel, a, b] of SPOTS) {
  const f = path.join(ROOT, rel);
  const src = fs.readFileSync(f, 'utf8');
  if (src.includes(a)) { pending.push(rel + ' (' + b + ')'); if (!check) fs.writeFileSync(f, src.split(a).join(b)); }
}
if (main) console.log(`${check ? 'needs rebrand' : 'rebranded'}: ${pending.length} file(s)`);
if (main && check && pending.length) { for (const p of pending.slice(0, 40)) console.log('  ' + p); process.exit(1); }
