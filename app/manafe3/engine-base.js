/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * engine-base.js — F2 batch 1 (step 2): a base plate that PEB › "Connection parts…" made (conn-parts.js, state.m3conn) is
 * the app's OWN baseplate connection (DetailCraft buildBasePlate, decision 2a) with the engine's parameters, and then, as the
 * engine lists it (engine/connections/parts.py):
 *   - the plate lies BELOW the column: its top at the column's start level (a built-up column is not set back, so the
 *     upstream plate would sit inside it by tp);
 *   - the plate washers are LOOSE parts (shipped loose, field welded to the plate after the rods are set; user 2026-12-08,
 *     #3, replaces "welded in the shop" of 2026-11-11): kept loose as upstream makes them, flagged m3fw ("LOOSE, FIELD WELD"
 *     on the column's BOM, its assembly sheet and the NC header);
 *   - no anchor rods: NOT MODELLED (D6: no rod length; the embedment is NOT EVALUATED without a pedestal).
 *   engineBase(result, tp) → the generator result changed so. DOM-free (tests/bin/test-manafe3-connparts.mjs).
 */
export const FIELD_WELD = 'LOOSE, FIELD WELD (shipped loose; welded to the base plate on site after the rods are set)';
export const RODS_NOT_MODELLED = 'Anchor rods NOT MODELLED (D6: no rod length; the embedment is NOT EVALUATED without a pedestal)';

export function engineBase(r, tp) {
  const dz = -Number(tp || 0), down = (p) => [p[0], p[1], p[2] + dz];
  return {
    ...r,
    plates: r.plates.map((p) => ({ ...p, start: down(p.start), end: down(p.end), ...(p.loose ? { m3fw: true } : {}) })),
    holes: (r.holes || []).map((h) => (h.world ? { ...h, world: down(h.world) } : h)),
    bolts: (r.bolts || []).filter((b) => b.kind !== 'ANCHORBOLT'),
    problems: [...(r.problems || []), RODS_NOT_MODELLED],
  };
}
