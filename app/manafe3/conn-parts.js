/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * conn-parts.js — PEB › "Connection parts…" data side, DOM-free (tests/bin/test-manafe3-connparts.mjs). F2 batch 1
 * (user 2026-12-06 / 12-08): the engine's connection part list (POST /peb/connections) drawn in the model. NOT FOR ISSUE.
 *
 *   connectionsRequest(state, buildingId)   the engine body {building, loads} (the analysis request's)
 *   requestConnections(body, fetch)         POST /peb/connections
 *   applyConnections(tx, result, buildingId) → summary   ONE undo step (the caller's model.change):
 *     base plates  the app's OWN baseplate connection (DetailCraft buildBasePlate, decision 2a) with the engine's
 *                  parameters; build.js draws an engine base below the column (plate top = the column start), its plate
 *                  washers LOOSE with FIELD WELD (#3) and the anchor rods NOT MODELLED (D6) - see build.js, buBasePlate
 *     knee         the column's stepped top (bu.top: K1 (a)) and the rafter cut back to the end plate (bu.trim: K2 (b));
 *                  caps, stiffeners and diagonals as plate members welded to the column (m3weldTo); the end plate a plate
 *                  member welded to the rafter, its 8 holes; 8 holes in the column's inner flange (member holes, face
 *                  'bottom'); 8 bolts (loose bolts of the model, the column's phase)
 *     ridge / splice  (F2 batch 2 (2), option (a), user 2026-12-16) the end plates welded to the rafter, 8 holes each, the
 *                  bolts through each pair; the rafter's room for them (bu.gaps at a field splice, bu.trimEnd at the ridge)
 *     state.m3conn[buildingId] = { bases, bolts, holes, preview, banner }   what this put in, so a re-run or a
 *                  regenerated building (peb-building.js) takes it out again; preview = the column whose assembly sheet
 *                  drawings.js draws as the F2 preview (NOT FOR ISSUE)
 *   removeConnectionParts(tx, buildingId)   takes all of that out again
 * Base plate and plate washer PARTS of the engine list are not added as members: the upstream connection draws them.
 *   designView(state, buildingId)          the building's members and connections WITHOUT what applyConnections put in
 *                  (its plates, bu.top / bu.trim, its holes and base plates): what design.js buildingKey reads, so
 *                  Connection parts never marks Design out of date (no design input changes; user 2026-12-08, #16)
 */
import { ENGINE_URL } from './peb-frame.js';
import { analysisRequest } from './frame-analysis.js';
import { membersOfBuilding, genOf, placementXf, buildingsOf } from './peb-building.js';
import { rotationFor } from './builtup-parts.js';
import { applyPt, applyDir } from '../transform.js';
import { frame } from '../geom.js';

export const BANNER = 'NOT FOR ISSUE - connection parts converted from the engine (F2 batch 1); weld rows and marks come in F2 steps 6 and 7';
/** engine part kind → the member's m3role (attach.js: how it is welded to its host); never the generator's own roles */
export const ROLE_OF = { cap_plate: 'knee_cap', stiffener: 'knee_stiffener', diagonal_stiffener: 'knee_diagonal' };
export const END_PLATE_ROLE = 'end_plate';
const ROLES = new Set([...Object.values(ROLE_OF), END_PLATE_ROLE]);
/** the column whose assembly sheet is the F2 preview: an interior frame column of line A, else the first with a knee */
export const PREVIEW_COLUMN = 'F2-CA';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const addv = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const n = Math.hypot(...a); return mul(a, 1 / n); };
const r3 = (v) => Math.round(v * 1000) / 1000;

export function connectionsRequest(state, buildingId = null) {
  const b = analysisRequest(state, { building: buildingId });
  return { building: b.building, loads: b.loads };
}

export async function requestConnections(body, fetchFn = globalThis.fetch, base = ENGINE_URL) {
  let r;
  try { r = await fetchFn(base + '/peb/connections', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
  catch { throw new Error(`The Manafe3 engine is not running at ${base}. Start everything with: python manafe3.py`); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { const d = data.detail; throw new Error('Engine: ' + (typeof d === 'string' ? d : Array.isArray(d) ? d.map((x) => (x.loc || []).slice(1).join('.') + ' ' + x.msg).join('; ') : `HTTP ${r.status}`)); }
  return data;
}

export function designView(state, buildingId) {
  const mc = state.m3conn?.[buildingId];
  const holes = new Map();
  for (const [mid, hid] of mc?.holes || []) { const l = holes.get(mid); if (l) l.add(hid); else holes.set(mid, new Set([hid])); }
  const members = membersOfBuilding(state, buildingId).filter((m) => !ROLES.has(m.m3role)).map((m) => {
    const p = plain(m.bu), hs = holes.get(m.id);
    if (!p && !hs) return m;
    return { ...m, ...(p ? { bu: p } : {}), ...(hs ? { holes: m.holes.filter((h) => !hs.has(h.id)) } : {}) };
  });
  const bases = new Set(mc?.bases || []);
  return { members, connections: (state.connections || []).filter((c) => !bases.has(c.id)) };
}

/** A member's bu without the knee detail and the end plate room (null when it had none). */
const plain = (bu) => { if (!bu || (!bu.top && !bu.trim && !bu.gaps && !bu.trimEnd)) return null; const { top, trim, gaps, trimEnd, ...rest } = bu; return rest; };

export function removeConnectionParts(tx, buildingId) {
  const mc = tx.s.m3conn?.[buildingId];
  const gen = genOf(buildingId);
  const old = tx.s.members.filter((m) => m.gen === gen && ROLES.has(m.m3role)).map((m) => m.id);
  if (old.length) tx.removeMembers(old);
  if (mc) {
    const have = new Set(tx.s.connections.map((c) => c.id));
    const bases = (mc.bases || []).filter((id) => have.has(id));
    if (bases.length) tx.removeConnections(bases);
    if ((mc.bolts || []).length) tx.removeBolts(mc.bolts);
    for (const [mid, hid] of mc.holes || []) if (tx.s.members.some((m) => m.id === mid)) tx.removeHole(mid, hid);
  }
  for (const m of membersOfBuilding(tx.s, buildingId)) { const p = plain(m.bu); if (p) tx.updateMember(m.id, { bu: p }); }
  if (tx.s.m3conn && buildingId in tx.s.m3conn) { const next = { ...tx.s.m3conn }; delete next[buildingId]; tx.s.m3conn = Object.keys(next).length ? next : undefined; if (!tx.s.m3conn) delete tx.s.m3conn; }
  return { removed: old.length };
}

/** A plate member from its engine centre / length / directions (engine coordinates), placed on site by xf. */
function plateMember(p, gen, role, xf) {
  const L = Number(p.length), ld = unit(p.length_dir.map(Number)), wd = unit(p.width_dir.map(Number));
  const s = sub(p.centre, mul(ld, L / 2)), e = addv(p.centre, mul(ld, L / 2));
  const S = applyPt(xf, s), E = applyPt(xf, e), W = applyDir(xf, wd);
  return { type: 'plate', profile: p.profile, material: p.material || 'S355', name: String(p.id).slice(0, 40), gen, m3role: role, position: 'middle',
    start: S.map(r3), end: E.map(r3), rotation: rotationFor(S, E, W), ...(p.status === 'NOT DESIGNED' || p.kind === 'cap_plate' ? { m3nd: true } : {}) };
}

/** F2 #6: a stiffener / diagonal with shaped ends and corner clips (shaped-plate.js): the member runs over the farthest its
 *  ends reach, its frame u = the engine's thickness direction, m3spl = the shape. */
function shapedMember(p, gen, role, xf) {
  const L = Number(p.length), ld = unit(p.length_dir.map(Number)), sh = p.shape;
  const sS = sh.ends.start, sE = sh.ends.end, x0 = Math.min(0, sS[0], sS[2]), xe = -x0 + L, xmax = Math.max(xe, xe + sE[0], xe + sE[2]);
  const s = addv(p.centre, mul(ld, -L / 2 + x0)), e = addv(s, mul(ld, xmax));
  const S = applyPt(xf, s), E = applyPt(xf, e), T = applyDir(xf, unit(sh.thickness_dir.map(Number))), W = applyDir(xf, unit(p.width_dir.map(Number)));
  const rotation = rotationFor(S, E, T), F = frame(S, E, rotation);
  const webV = Math.sign(dot(F.v, W)) * sh.web_side;
  return { type: 'plate', profile: p.profile, material: p.material || 'S355', name: String(p.id).slice(0, 40), gen, m3role: role, position: 'middle',
    start: S.map(r3), end: E.map(r3), rotation, m3spl: { t: Number(p.t), b: Number(p.width), L: r3(L), ends: { start: sS, end: sE }, clipEnds: sh.clip_ends, clip: sh.clip, webV },
    ...(p.status === 'NOT DESIGNED' ? { m3nd: true } : {}) };
}

export function applyConnections(tx, result, buildingId = null) {
  if (!result || !Array.isArray(result.parts)) throw new Error('The engine returned no connection parts');
  const list = buildingsOf(tx.s);
  const b = buildingId ? list.find((x) => x.id === buildingId) : list[0];
  if (!b) throw new Error('No PEB building in this model: make it first (PEB › Building…).');
  const id = b.id, gen = genOf(id);
  removeConnectionParts(tx, id);
  const xf = placementXf(b.spec || {}, result.y_shift || 0);
  const byName = new Map(membersOfBuilding(tx.s, id).map((m) => [m.name, m]));
  const out = { bases: 0, basesSkipped: [], plates: 0, holes: 0, bolts: 0, columns: 0, rafters: 0, missing: [] };
  const mc = { bases: [], bolts: [], holes: [], preview: null, banner: BANNER };
  // base plates: the upstream connection with the engine's parameters
  for (const r of result.base_connections || []) {
    const col = byName.get(r.host_id);
    if (!col) { out.missing.push(r.host_id); continue; }
    try { mc.bases.push(tx.addConnection({ type: 'baseplate', column: col.id, params: { ...r.params } })); out.bases++; }
    catch (e) { out.basesSkipped.push(r.host_id + ': ' + e.message); }   // a base plate the user put there stays
  }
  // K1 (a): the stepped column top; K2 (b): the rafter cut back to the end plate
  for (const top of result.column_tops || []) {
    const col = byName.get(top.host_id);
    if (!col?.bu) { out.missing.push(top.host_id); continue; }
    tx.updateMember(col.id, { bu: { ...col.bu, top: { step: top.step_q, ext: top.extension, drop: top.outer_drop } } });
    out.columns++;
  }
  const holesOf = new Map();
  for (const h of result.holes || []) if (h.kind === 'knee_hole') { const l = holesOf.get(h.joint); if (l) l.push(h); else holesOf.set(h.joint, [h]); }
  for (const r of result.rafter_details || []) {
    const raf = byName.get(r.host_id);
    if (!raf?.bu || !r.trim_start) { out.missing.push(r.host_id); continue; }
    tx.updateMember(raf.id, { bu: { ...raf.bu, trim: { a: r.trim_start.a, k: r.trim_start.k } } });
    out.rafters++;
    // the end plate (the rafter assembly's): on the seat, its mid-plane t / 2 into the rafter (n = − the hole axis)
    const ep = r.end_plate, hs = holesOf.get(r.joint) || [];
    if (!ep || !hs.length) continue;
    const n = unit(mul(hs[0].axis, -1)), ld = unit(sub(ep.bottom, ep.top));
    const wd = unit([ld[1] * n[2] - ld[2] * n[1], ld[2] * n[0] - ld[0] * n[2], ld[0] * n[1] - ld[1] * n[0]]);   // across the plate
    const s = addv(ep.top, mul(n, ep.t / 2)), e = addv(ep.bottom, mul(n, ep.t / 2));
    const S = applyPt(xf, s), E = applyPt(xf, e);
    const mid = tx.addMember({ type: 'plate', profile: ep.profile, material: 'S355', name: (r.joint + '-EP').slice(0, 40), gen, m3role: END_PLATE_ROLE, position: 'middle',
      start: S.map(r3), end: E.map(r3), rotation: rotationFor(S, E, applyDir(xf, wd)), m3weldTo: raf.id });
    out.plates++;
    const F = frame(S, E, tx.s.members.find((m) => m.id === mid).rotation);
    for (const h of hs) {
      const P = sub(applyPt(xf, addv(h.at, mul(n, ep.t / 2))), F.o);
      tx.addHole(mid, { face: 'plate', x: r3(dot(P, F.x)), y: r3(dot(P, F.u)), d: h.d }); out.holes++;
    }
  }
  // F2 batch 2 (2), option (a) (user 2026-12-16): the ridge / splice end plates - room in the rafter (bu.gaps at a field
  // splice, bu.trimEnd at the ridge), the plates welded to the rafter (the segment they touch), their 8 holes, the bolts
  const trims = new Map();
  for (const r of result.rafter_trims || []) { const l = trims.get(r.host_id); if (l) l.push(r); else trims.set(r.host_id, [r]); }
  for (const [host, rs] of trims) {
    const raf = byName.get(host), m = raf && tx.s.members.find((x) => x.id === raf.id);
    if (!m?.bu) { out.missing.push(host); continue; }
    const gaps = rs.filter((r) => r.gap).map((r) => ({ x: r.splice_x, a: r.gap[0], b: r.gap[1] }));
    const end = rs.find((r) => r.end === 'end');
    tx.updateMember(m.id, { bu: { ...m.bu, ...(gaps.length ? { gaps } : {}), ...(end ? { trimEnd: { by: end.by } } : {}) } });
  }
  const epHoles = new Map();
  for (const h of result.holes || []) if (h.kind === 'end_plate_hole') { const l = epHoles.get(h.plate); if (l) l.push(h); else epHoles.set(h.plate, [h]); }
  for (const p of result.parts.filter((q) => q.kind === 'end_plate')) {
    const raf = byName.get(p.host_id);
    if (!raf) { out.missing.push(p.host_id); continue; }
    const mid = tx.addMember({ ...plateMember(p, gen, END_PLATE_ROLE, xf), m3weldTo: raf.id });
    out.plates++;
    const pm = tx.s.members.find((x) => x.id === mid), F = frame(pm.start, pm.end, pm.rotation);
    for (const h of epHoles.get(p.id) || []) {
      const P = sub(applyPt(xf, h.at), F.o);
      tx.addHole(mid, { face: 'plate', x: r3(dot(P, F.x)), y: r3(dot(P, F.u)), d: h.d }); out.holes++;
    }
  }
  for (const bt of (result.bolts || []).filter((x) => x.length && /(-S[AB]\d+|-R)$/.test(x.joint))) {
    const ax = unit(bt.axis), raf = byName.get(String(bt.joint).split('-')[0] + '-RA');
    mc.bolts.push(tx.addBolt({ d: bt.d, length: bt.length, grade: bt.grade, head: applyPt(xf, bt.at), axis: applyDir(xf, ax), kind: 'BOLT', phase: raf?.phase || 1 }));
    out.bolts++;
  }
  // knee plates (caps, stiffeners, diagonals), welded to their column
  for (const p of result.parts) {
    const role = ROLE_OF[p.kind];
    if (!role) continue;   // base plates and plate washers: the upstream connection's
    const col = byName.get(p.host_id);
    if (!col) { out.missing.push(p.host_id); continue; }
    tx.addMember({ ...(p.shape ? shapedMember(p, gen, role, xf) : plateMember(p, gen, role, xf)), m3weldTo: col.id });
    out.plates++;
  }
  // the column's knee holes (inner flange, member holes at the flange mid-thickness) and the bolts (column assembly)
  for (const [joint, hs] of holesOf) {
    const col = byName.get(hs[0].host_id);
    if (!col) continue;
    const m = tx.s.members.find((x) => x.id === col.id), F = frame(m.start, m.end, m.rotation);
    for (const h of hs) {
      const ax = unit(h.axis), P = sub(applyPt(xf, addv(h.at, mul(ax, h.through / 2))), F.o);
      mc.holes.push([col.id, tx.addHole(col.id, { face: 'bottom', x: r3(dot(P, F.x)), y: r3(dot(P, F.u)), d: h.d })]); out.holes++;
    }
    const tp = (result.rafter_details || []).find((r) => r.joint === joint)?.end_plate?.t || 0;
    for (const bt of (result.bolts || []).filter((x) => x.joint === joint && x.length)) {
      const ax = unit(bt.axis);
      mc.bolts.push(tx.addBolt({ d: bt.d, length: bt.length, grade: bt.grade, head: applyPt(xf, sub(bt.at, mul(ax, tp))), axis: applyDir(xf, ax), kind: 'BOLT', phase: m.phase || 1 }));
      out.bolts++;
    }
  }
  const pv = byName.get(PREVIEW_COLUMN) || byName.get(result.column_tops?.[0]?.host_id);
  mc.preview = pv ? pv.id : null;
  tx.s.m3conn = { ...(tx.s.m3conn || {}), [id]: mc };
  out.building = id; out.preview = pv?.name || null; out.missing = [...new Set(out.missing)];
  return out;
}
