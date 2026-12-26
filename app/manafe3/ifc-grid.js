/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * ifc-grid.js — grid lines and levels of an imported building whose file has none (used by ifc-import.js). DOM-free.
 * Record: docs/reports/ifc-import-drawings.md; tests: tests/bin/test-manafe3-ifc-solids.mjs (part 9).
 *
 *   frameGrid(members, parts) → { grids: { x, y }, levels, frames, columns } | null
 *       Lines through the main columns' centres AT THE BASE: the tapered (built-up) columns where there are any, else every column. The
 *       positions are the model's; only the labels are given here: 1, 2, … along the building and A, B, … across the span (the
 *       span runs the way the built-up beams run, else the way with fewer lines). null when the columns do not stand on lines
 *       parallel to X and Y (a line needs two columns).
 *       levels: Eave = the top of the main columns; a floor = the top of ≥ 4 level beams with ≥ 2 directions or ≥ 8 pieces.
 */
import { sub, len, toWorld } from '../geom.js';

const TOL = 60;   // mm: columns this close to one line stand on it
const letters = (i) => (i < 26 ? '' : String.fromCharCode(64 + Math.floor(i / 26))) + String.fromCharCode(65 + (i % 26));
const r1 = (v) => Math.round(v * 10) / 10 + 0;

function lines(vals) {
  const out = [];
  for (const v of [...vals].sort((a, b) => a - b)) { const l = out[out.length - 1]; if (l && v - l[0] <= TOL) l.push(v); else out.push([v]); }
  return out.map((l) => ({ at: Math.round(l[l.length >> 1]), n: l.length }));
}

/** The centre of a member's section at its foot. A tapered column's own line may run along its flange: the middle of its web's end there. */
function foot(m, parts) {
  const low = m.start[2] <= m.end[2] ? 'start' : 'end', web = parts.filter((p) => p.profile.kind === 'SPL').sort((a, b) => Math.min(a.start[2], a.end[2]) - Math.min(b.start[2], b.end[2]))[0];
  if (!web) return m[low];
  const x0 = web.start[2] <= web.end[2] ? 0 : web.length, v = web.profile.outline.filter(([x]) => Math.abs(x - x0) < 1).map((q) => q[1]);
  return v.length < 2 ? m[low] : toWorld(web.frame, x0, 0, (Math.min(...v) + Math.max(...v)) / 2);   // a web's outline has its own heights: no voff
}

export function frameGrid(members, parts) {
  const upright = members.filter((m) => m.type === 'column' && Math.abs(m.end[2] - m.start[2]) > 0.98 * len(sub(m.end, m.start)));
  const main = upright.some((m) => m.bu) ? upright.filter((m) => m.bu) : upright;
  if (main.length < 4) return null;
  const of = new Map(main.map((m) => [m.id, []]));
  for (const p of parts) if (of.has(p.member)) of.get(p.member).push(p);
  const feet = main.map((m) => foot(m, of.get(m.id))), X = lines(feet.map((p) => p[0])), Y = lines(feet.map((p) => p[1]));
  if ([X, Y].some((l) => l.length < 2 || l.length > 60 || l.some((q) => q.n < 2))) return null;
  const run = [0, 0];
  for (const m of members) if (m.bu && m.type === 'beam') for (const i of [0, 1]) run[i] += Math.abs(m.end[i] - m.start[i]);
  const spanX = run[0] !== run[1] ? run[0] > run[1] : X.length < Y.length;
  const named = (l, across) => l.map((q, i) => ({ label: across ? letters(i) : String(i + 1), at: q.at }));
  const top = (m) => Math.max(m.start[2], m.end[2]), base = (m) => Math.min(m.start[2], m.end[2]);
  const ground = Math.min(...main.map(base)), eave = r1(Math.min(...main.map(top)));
  const levels = [{ name: 'Eave', z: eave }];
  // floors: level beams (not tapered, not the short brackets) by the height of their top
  const byTop = [];
  for (const m of members) {
    if (m.type !== 'beam' || m.bu || m.m3weldTo || Math.abs(m.end[2] - m.start[2]) > 1) continue;
    const p = parts.find((q) => q.member === m.id);
    if (!p || p.profile.kind !== 'I') continue;
    const z = m.start[2] + Math.abs(p.frame.v[2]) * p.profile.depth / 2 + (m.position === 'middle' || !m.position ? 0 : NaN);
    if (!Number.isFinite(z)) continue;
    const g = byTop.find((q) => Math.abs(q.z - z) < 5), dir = Math.abs(m.end[0] - m.start[0]) > Math.abs(m.end[1] - m.start[1]) ? 0 : 1;
    if (g) { g.n++; g.dirs.add(dir); g.names.push(m.name || ''); } else byTop.push({ z, n: 1, dirs: new Set([dir]), names: [m.name || ''] });
  }
  for (const g of byTop.sort((a, b) => a.z - b.z)) {
    if (g.n < 4 || (g.dirs.size < 2 && g.n < 8) || g.z < ground + 1500 || g.z > eave - 500) continue;
    const w = [[/mezz/i, 'Mezzanine'], [/runway|crane/i, 'Crane beam']].find(([re]) => g.names.filter((s) => re.test(s)).length > g.n / 2)?.[1] || 'Floor';   // the file's own names
    levels.push({ name: levels.some((l) => l.name === w) ? `${w} +${Math.round(g.z)}` : w, z: r1(g.z) });
  }
  return { grids: { x: named(X, spanX), y: named(Y, !spanX) }, levels: levels.sort((a, b) => a.z - b.z), frames: spanX ? Y.length : X.length, columns: main.length };
}
