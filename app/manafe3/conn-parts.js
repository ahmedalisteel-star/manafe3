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
 *     cleats       (item 32, 2026-12-24) a cleat whose 6 mm weld fails on PL8 becomes PL10 (result.cleat_sizes): the member's
 *                  plate and place, and the building's spec.cleat_sizes, so a regenerated building and Design keep it
 *     state.m3conn[buildingId] = { bases, bolts, holes, cleats, preview, banner }   what this put in, so a re-run or a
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
import { connectionWeldRows, keepWelds } from './welds.js';

export const BANNER = 'NOT FOR ISSUE - connection parts converted from the engine (F2 batch 1); weld rows and marks come in F2 steps 6 and 7';
/** engine part kind → the member's m3role (attach.js: how it is welded to its host); never the generator's own roles */
export const ROLE_OF = { cap_plate: 'knee_cap', stiffener: 'knee_stiffener', diagonal_stiffener: 'knee_diagonal', wc_clip: 'wc_clip', wc_stiffener: 'wc_stiffener', slot_washer: 'slot_washer' };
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
  const was = new Map(mc?.cleats || []);   // item 32: a cleat as it was before Connection parts
  const members = membersOfBuilding(state, buildingId).filter((m) => !ROLES.has(m.m3role)).map((m0) => {
    const m = was.has(m0.id) ? { ...m0, ...was.get(m0.id) } : m0;
    const p = plain(m.bu), hs = holes.get(m.id);
    if (!p && !hs && !m.m3off && !m.m3pt) return m;
    const { m3off, m3pt, ...rest } = m;   // D7: a cap plate the wind-column top joint replaces
    return { ...rest, ...(p ? { bu: p } : {}), ...(hs ? { holes: m.holes.filter((h) => !hs.has(h.id)) } : {}) };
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
    for (const [mid, w] of mc.cleats || []) if (tx.s.members.some((m) => m.id === mid)) tx.updateMember(mid, w);   // item 32
    setCleatSizes(tx, buildingId, null);
    for (const [mid, hid] of mc.holes || []) if (tx.s.members.some((m) => m.id === mid)) tx.removeHole(mid, hid);
  }
  for (const m of membersOfBuilding(tx.s, buildingId)) { const p = plain(m.bu); if (p || m.m3off || m.m3pt) tx.updateMember(m.id, { ...(p ? { bu: p } : {}), ...(m.m3off ? { m3off: null } : {}), ...(m.m3pt ? { m3pt: null } : {}) }); }   // D7: the cap plates come back
  keepWelds(tx, buildingId, 'conn', null);
  if (tx.s.m3conn && buildingId in tx.s.m3conn) { const next = { ...tx.s.m3conn }; delete next[buildingId]; tx.s.m3conn = Object.keys(next).length ? next : undefined; if (!tx.s.m3conn) delete tx.s.m3conn; }
  return { removed: old.length };
}

/** Item 32: the building's cleat sizes (null: none), in a new list (the state's own list is never changed in place). */
function setCleatSizes(tx, id, sizes) {
  tx.s.m3buildings = buildingsOf(tx.s).map((b) => { if (b.id !== id) return b; const { cleat_sizes, ...spec } = b.spec || {}; return { ...b, spec: sizes ? { ...spec, cleat_sizes: sizes } : spec }; });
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

/** An engine plate's own outline and slots as upstream's outline (x along from the start, y along the frame's u, bulge 1 = a half circle). */
function outlineOf(p, m, xf) {
  const L = Number(p.length), b = Number(p.width) / 2, k = Math.sign(dot(frame(m.start, m.end, m.rotation).u, applyDir(xf, p.width_dir)));
  const pts = p.outline ? p.outline.map(([x, y]) => [x, k * y]) : [[0, -b], [L, -b], [L, b], [0, b]];
  const inner = (p.slots || []).map((s) => { const r = s.d / 2, a = s.from_top + r, z = s.from_top + s.length - r, y = k * s.across; return [[a, y - r], [z, y - r, 1], [z, y + r], [a, y + r, 1]]; });
  return { pts, ...(inner.length ? { inner } : {}) };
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
  const made = new Map();   // engine part id → the member made for it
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
    out.plates++; made.set(r.joint + '-EP', mid);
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
    out.plates++; made.set(p.id, mid);
    const pm = tx.s.members.find((x) => x.id === mid), F = frame(pm.start, pm.end, pm.rotation);
    for (const h of epHoles.get(p.id) || []) {
      const P = sub(applyPt(xf, h.at), F.o);
      tx.addHole(mid, { face: 'plate', x: r3(dot(P, F.x)), y: r3(dot(P, F.u)), d: h.d }); out.holes++;
    }
  }
  for (const bt of (result.bolts || []).filter((x) => x.length && /(-S[AB]?\d+|-R|-T)$/.test(x.joint))) {
    const ax = unit(bt.axis), raf = byName.get(String(bt.joint).split('-')[0] + '-RA') || byName.get(String(bt.joint).split('-')[0]);
    mc.bolts.push(tx.addBolt({ d: bt.d, length: bt.length, grade: bt.grade, head: applyPt(xf, bt.at), axis: applyDir(xf, ax), kind: 'BOLT', phase: raf?.phase || 1 }));
    out.bolts++;
  }
  // D7 (2026-12-23), the wind-column tops: the column stops short (bu.trimEnd), its cap plate is not built (m3off), its web holes
  for (const c of result.wc_tops?.columns || []) {
    const col = byName.get(c.host_id), cap = byName.get(c.cap_id);
    if (!col?.bu || !cap) { out.missing.push(c.host_id); continue; }
    tx.updateMember(col.id, { bu: { ...col.bu, trimEnd: { by: c.trim_end } }, ...(c.bolted ? { m3pt: true } : {}) });   // m3pt: bolted, not sliding (item 14)
    tx.updateMember(cap.id, { m3off: true });
    const m = tx.s.members.find((x) => x.id === col.id), F = frame(m.start, m.end, m.rotation);
    for (const h of (result.holes || []).filter((x) => x.kind === 'wc_top_hole' && x.host_id === c.host_id)) {
      const P = sub(applyPt(xf, h.at), F.o);
      mc.holes.push([col.id, tx.addHole(col.id, { face: 'web', x: r3(dot(P, F.x)), y: r3(dot(P, F.v)), d: h.d })]); out.holes++;
    }
    mc.tops = [...(mc.tops || []), col.id]; out.tops = (out.tops || 0) + 1;
  }
  // item 14 (2026-12-23), the column tops under an end rafter: the cap plate is designed (m3pt), its 4 holes and the 4 in the rafter's bottom flange
  for (const t of result.wc_tops?.posts || []) {
    const cap = byName.get(t.cap_id), raf = byName.get(t.rafter);
    if (!cap || !raf) { out.missing.push(cap ? t.rafter : t.cap_id); continue; }
    tx.updateMember(cap.id, { m3pt: true });
    for (const [host, kind, face] of [[cap, 'post_cap_hole', 'plate'], [raf, 'post_flange_hole', 'bottom']]) {
      const m = tx.s.members.find((x) => x.id === host.id), F = frame(m.start, m.end, m.rotation);
      for (const h of (result.holes || []).filter((x) => x.kind === kind && x.joint === t.joint)) {
        const P = sub(applyPt(xf, h.at), F.o);
        mc.holes.push([host.id, tx.addHole(host.id, { face, x: r3(dot(P, F.x)), y: r3(dot(P, F.u)), d: h.d })]); out.holes++;
      }
    }
    out.posts = (out.posts || 0) + 1;
  }
  // knee plates (caps, stiffeners, diagonals), welded to their column; the wind-column clips, stiffeners and slot washers
  for (const p of result.parts) {
    const role = ROLE_OF[p.kind];
    if (!role) continue;   // base plates and plate washers: the upstream connection's
    if (p.kind === 'slot_washer') {   // loose, with the bolts
      const mid = tx.addMember(plateMember(p, gen, role, xf)), pm = tx.s.members.find((x) => x.id === mid), F = frame(pm.start, pm.end, pm.rotation);
      for (const h of (result.holes || []).filter((x) => x.plate === p.id)) { const P = sub(applyPt(xf, h.at), F.o); tx.addHole(mid, { face: 'plate', x: r3(dot(P, F.x)), y: r3(dot(P, F.u)), d: h.d }); out.holes++; }
      out.plates++; made.set(p.id, mid);
      continue;
    }
    const col = byName.get(p.host_id), to = p.weld_to && made.get(p.weld_to);   // a ridge clip is welded to the end plate
    if (!col) { out.missing.push(p.host_id); continue; }
    const pl = p.shape ? shapedMember(p, gen, role, xf) : plateMember(p, gen, role, xf);
    made.set(p.id, tx.addMember({ ...pl, ...(p.slots || p.outline ? { outline: outlineOf(p, pl, xf) } : {}), ...(p.bolted ? { m3pt: true } : {}), m3weldTo: to || col.id }));
    if (p.bolted) {   // item 14: the ridge column's clip under an end rafter, standard holes
      const pm = tx.s.members.find((x) => x.id === made.get(p.id)), F = frame(pm.start, pm.end, pm.rotation);
      for (const h of (result.holes || []).filter((x) => x.plate === p.id)) { const P = sub(applyPt(xf, h.at), F.o); tx.addHole(pm.id, { face: 'plate', x: r3(dot(P, F.x)), y: r3(dot(P, F.u)), d: h.d }); out.holes++; }
    }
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
  for (const [n, m] of byName) if (!made.has(n)) made.set(n, m.id);
  const cl = membersOfBuilding(tx.s, id).filter((m) => m.m3role === 'cleat').map((m) => m.id);
  // item 32: the cleats the engine gave a thicker plate; `from` = the generator's plate, what Remove puts back
  mc.cleats = [];
  for (const r of result.cleat_sizes || []) {
    const m = tx.s.members.find((x) => x.id === cl[r.cleat]);
    if (!m) { out.missing.push('cleat ' + r.key); continue; }
    const at = (q) => ({ profile: q.profile, start: applyPt(xf, q.start.map(Number)).map(r3), end: applyPt(xf, q.end.map(Number)).map(r3) });
    tx.updateMember(m.id, at(r.to)); mc.cleats.push([m.id, at(r.from)]);
  }
  out.cleats = mc.cleats.length;
  if (out.cleats) setCleatSizes(tx, id, Object.fromEntries(result.cleat_sizes.map((r) => [r.key, r.to.profile])));
  const rows = connectionWeldRows(result, made, cl);
  keepWelds(tx, id, 'conn', rows); out.welds = rows.length;
  const pv = byName.get(PREVIEW_COLUMN) || byName.get(result.column_tops?.[0]?.host_id);
  mc.preview = pv ? pv.id : null;
  tx.s.m3conn = { ...(tx.s.m3conn || {}), [id]: mc };
  out.building = id; out.preview = pv?.name || null; out.missing = [...new Set(out.missing)];
  return out;
}
