/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * notes-sheet.js — the general notes of an imported building (used by drawings.js). DOM-free.
 * Record: docs/reports/ifc-import-fabrication.md; tests: tests/bin/test-manafe3-ifc-fab.mjs.
 *
 *   noteFacts(state, built, holes) → { steel: [[grade, pieces, kg]], bolts: [[size, grade, [holes], n]], welds: [[size, plates]], electrodes, assumed, says }
 *       what the file says, counted; nothing is added to it. holes = [{ c, d }] in the world (a hole counts for a bolt when it stands on its line)
 *   notesSheet(S, { W, H, state, built })     those facts, how to read the set, and a line to fill in for each thing the file does not say
 */
import { boltRows } from './bolt-sheet.js';

const n1 = (v) => String(Math.round(v * 10) / 10);
/** What no IFC file so far has said: a blank line each, for the designer. */
export const TO_FILL = ['Design code', 'Weld between web and flanges (size, one or both sides)', 'Weld inspection', 'Bolt tightening (snug or pretensioned)', 'Surface preparation', 'Paint or galvanizing', 'Fabrication tolerances'];   // i18n-ignore: Manafe3 words

const onLine = (b, h) => { const q = h.c.map((v, i) => v - b.head[i]), t = q[0] * b.axis[0] + q[1] * b.axis[1] + q[2] * b.axis[2]; return t > -60 && t < b.length + 20 && Math.hypot(...q.map((v, i) => v - b.axis[i] * t)) < 3; };
export function noteFacts(state, built, holes = []) {
  const steel = new Map(), welds = new Map(), electrodes = new Set(), sizes = new Map();
  for (const p of built.parts) { const k = p.material || '(no grade in the file)', r = steel.get(k) || [k, 0, 0]; r[1]++; r[2] += p.plateWeight ?? p.weight; steel.set(k, r); }   // i18n-ignore
  let assumed = 0;
  for (const m of state.members) {
    if (!m.m3fwelds) continue;
    for (const s of new Set(m.m3fwelds.map((w) => w.s))) welds.set(s, (welds.get(s) || 0) + 1);
    for (const w of m.m3fwelds) if (w.e) electrodes.add(w.e);
    if (m.m3fwelds.some((w) => /ASSUMED/i.test(w.n))) assumed++;
  }
  for (const r of boltRows(state.bolts)) {
    const k = r.d + '|' + r.grade + '|' + r.kind, q = sizes.get(k) || [`${r.kind === 'ANCHORBOLT' ? 'Rod ' : ''}M${n1(r.d)}`, r.grade, [...new Set(state.bolts.filter((b) => b.d === r.d && b.grade === r.grade && b.kind === r.kind).flatMap((b) => holes.filter((h) => onLine(b, h)).map((h) => h.d)))].sort((a, b) => a - b), 0]; q[3] += r.n; sizes.set(k, q);   // i18n-ignore
  }
  return { steel: [...steel.values()].sort((a, b) => b[2] - a[2]), bolts: [...sizes.values()], welds: [...welds].sort((a, b) => a[0] - b[0]), electrodes: [...electrodes].sort(), assumed, says: state.members.filter((m) => m.m3say).length };
}

export function notesSheet(S, { W, H, state, built, holes }) {
  const f = noteFacts(state, built, holes), x0 = 22, x1 = W / 2 + 10;
  let x = x0, y = H - 36;
  const head = (t) => { y -= 6; S.T(t, x, y, 3.4, { bold: true }); y -= 7; }, line = (t, o = {}) => { S.T(t, x, y, 2.8, o); y -= 5.6; };
  const table = (cols, rows) => { rows.forEach((r, i) => { r.forEach((q, k) => S.T(String(q), x + cols[k], y, 2.8, { bold: i === 0 })); if (!i) S.P([[x, y - 1.6], [x + 300, y - 1.6]], { w: 0.18 }); y -= 5.6; }); };
  S.T('General notes', x0, H - 18, 4.2, { bold: true });   // i18n-ignore: Manafe3 words
  S.T('What the imported IFC file says of the whole building. What it does not say is left open, not assumed.', x0, H - 24, 2.8);   // i18n-ignore: Manafe3 words
  /* i18n-ignore-start: Manafe3 words */
  head('How to read the sheets');
  ['Sizes in mm, weights in kg. The written sizes govern: do not measure the drawing.',
    'C = column, B = rafter or beam, BR = purlin, girt, strut or bracing, P = plates shipped on their own. These capital marks are the pieces to ship.',
    'Small letters (c, b, br, p) are the parts a piece is made of. The same mark is the same part.',
    'PL 10x200x650 = plate 10 thick, 200 wide, 650 long.',
    'Weld "6 both sides" = fillet weld, 6 leg, on both sides of the plate. "ASSUMED" = the file itself is not sure: confirm first.'].forEach((t) => line(t));
  head('Steel');
  table([0, 90, 130], [['Grade', 'Parts', 'kg'], ...f.steel.map((r) => [r[0], r[1], Math.round(r[2])])]);
  head('Bolts and anchor rods');
  if (f.bolts.length) { table([0, 40, 110, 150], [['Size', 'Grade', 'Hole', 'Number'], ...f.bolts.map((r) => [r[0], r[1], r[2].length ? 'dia ' + r[2].map(n1).join(', ') : '', r[3]])]); line('Lengths, nuts, washers and joints: see the bolt list.'); } else line('None in the file.');
  x = x1; y = H - 36;
  head('Welds');
  if (f.welds.length) {
    table([0, 40], [['Fillet leg', 'Plates and brackets that have it'], ...f.welds.map((r) => [n1(r[0]), r[1]])]);
    line('Electrode: ' + (f.electrodes.length ? f.electrodes.join(', ') + ' (from the file)' : 'not in the file'));
    if (f.assumed) line(`${f.assumed} pieces have a weld the file only ASSUMES. Confirm them before welding.`, { bold: true });
  } else line('No weld sizes in the file. Get them from the designer before welding.', { bold: true });
  if (f.says) line(`${f.says} pieces have a CHECK note on their own sheet: read it before cutting.`, { bold: true });
  head('To be filled in by the designer (not in the file)');
  for (const t of TO_FILL) { S.T(t, x, y, 2.8); S.P([[x + 112, y - 1], [x + 300, y - 1]], { w: 0.13 }); y -= 9; }
  /* i18n-ignore-end */
  return true;
}
