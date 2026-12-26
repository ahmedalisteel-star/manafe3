/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * welds.js — a weld row for every welded part the engine makes (F2, 2026-12-23). No DOM. NOT FOR ISSUE.
 *
 * Upstream works its welds out from the connections in the model. The engine's plates and built-up members are not such connections, so
 * their welds come from the engine's results and are kept with the building:
 *   state.m3welds[buildingId] = { gen: [row], conn: [row] }   gen: the building's own (brace clips), conn: "Connection parts…"
 *   row = { p, h, to?, w?, seg?, kind: 'fillet' | 'cjp', size, length, both?, site?, status, note }
 *         p = the welded plate's member id, h = the host member's id, to = the plate it is welded to when that is not the host itself;
 *         a built-up member's flange-to-web row has no p: w = 'flange_web', seg = the segment (1 = the first)
 * build.js adds built.welds rows from them (m3Welds), of upstream's shape + { m3: true, both, site, status, note }:
 *   size null = the size is BLANK (not designed): every output prints BLANK, never a number.
 *   Every attached generated plate without a row gets a blank one, every plate piece butt-welded in a shop joint a CJP row, and
 *   every loose plate washer its blank field weld, so that nothing welded is missing from the lists.
 */
import { weldStatus, BY_MANAFE3 } from './ifc-fab.js';
import { PLATE_ROLES, NOT_DESIGNED } from './attach.js';

export const BLANK = 'size BLANK';
export const NOT_IN_FILE = 'NOT GIVEN in the imported IFC file';
const CJP_NOTE = 'shop butt joint of the plate, complete penetration';
const isCjp = (type) => /cjp|groove/i.test(String(type || ''));
const num = (v) => (v == null || !Number.isFinite(Number(v)) || Number(v) <= 0 ? null : Number(v));

function stored(w, more) {
  const kind = isCjp(w.type) ? 'cjp' : 'fillet', size = kind === 'cjp' ? null : num(w.leg);
  return { ...more, kind, size, length: num(w.length), ...(/^double/.test(w.type || '') || w.sides === 2 ? { both: true } : {}), ...(w.site ? { site: true } : {}),
    status: size == null && kind === 'fillet' ? NOT_DESIGNED : String(w.status || NOT_DESIGNED), note: String(w.note || '') };
}

/** The building result's welds ([clip, host] pairs) → rows; idOf: engine id → member id. */
export function buildingWeldRows(result, idOf) {
  const out = [];
  for (const w of result.welds || []) {
    const [p, h] = (w.between || []).map((x) => idOf.get(x));
    if (p && h) out.push(stored(w, { p, h }));
  }
  return out;
}

/**
 * The connection result's welds → rows. idOf: an engine part's or member's id → the member id here; cleats: the building's cleat member ids in the
 * engine's order. The base plate's and the plate washers' rows are left out: upstream's base plate connection and m3Welds make those.
 */
export function connectionWeldRows(result, idOf, cleats) {
  const out = [], kinds = new Map((result.parts || []).map((p) => [p.id, p.kind]));
  for (const w of result.welds || []) {
    const [a, b] = w.between || [];
    if (kinds.get(a) === 'base_plate' || kinds.get(b) === 'base_plate') continue;
    const p = idOf.get(a), h = idOf.get(b);
    if (!p || !h) continue;
    out.push(stored(w, kinds.has(b) ? { p, h, to: h } : { p, h }));   // plate to plate, or plate to member
  }
  for (const w of result.member_welds || []) { const h = idOf.get(w.host_id); if (h) out.push(stored(w, { h, w: 'flange_web', seg: Number(w.segment) || 1 })); }
  for (const w of result.cleat_welds || []) { const p = cleats[w.cleat], h = idOf.get(w.host_id); if (p && h) out.push(stored(w, { p, h })); }
  return out;
}

/** Keep one kind of rows for a building ('gen' | 'conn'); no rows: that kind goes. */
export function keepWelds(tx, id, kind, rows) {
  const all = { ...(tx.s.m3welds || {}) }, one = { ...(all[id] || {}) };
  if (rows && rows.length) one[kind] = rows; else delete one[kind];
  if (Object.keys(one).length) all[id] = one; else delete all[id];
  if (Object.keys(all).length) tx.s.m3welds = all; else delete tx.s.m3welds;
}
export const forgetWelds = (tx, id) => { keepWelds(tx, id, 'gen', null); keepWelds(tx, id, 'conn', null); };

/** From a file: only rows of the shape above. */
export function cleanWelds(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const id = (v) => (/^m\d{1,9}$/.test(String(v)) ? String(v) : null), out = {};
  for (const [b, v] of Object.entries(raw).slice(0, 50)) {
    if (!/^B\d{1,3}$/.test(b) || !v || typeof v !== 'object') continue;
    for (const kind of ['gen', 'conn']) {
      const rows = (Array.isArray(v[kind]) ? v[kind] : []).slice(0, 50000).filter((r) => r && id(r.h) && (id(r.p) || r.w === 'flange_web')).map((r) => ({
        ...(id(r.p) ? { p: id(r.p) } : {}), h: id(r.h), ...(id(r.to) ? { to: id(r.to) } : {}), ...(r.w === 'flange_web' ? { w: r.w, seg: Math.max(1, Math.round(Number(r.seg)) || 1) } : {}),
        kind: r.kind === 'cjp' ? 'cjp' : 'fillet', size: num(r.size), length: num(r.length), ...(r.both === true ? { both: true } : {}), ...(r.site === true ? { site: true } : {}),
        status: String(r.status || NOT_DESIGNED).slice(0, 40), note: String(r.note || '').replace(/[\u0000-\u001f]/g, '').slice(0, 300) }));
      if (rows.length) (out[b] = out[b] || {})[kind] = rows;
    }
  }
  return Object.keys(out).length ? out : null;
}

/** built.welds rows of everything Manafe3 welds (header). parts / byId: the build's parts, attachments done. */
export function m3Welds(state, parts, byId) {
  const out = [], has = new Set();
  const row = (r, between, length = r.length) => ({ member: r.h, kind: r.kind, size: r.size, between, length, where: r.note, m3: true,
    ...(r.both ? { both: true } : {}), ...(r.site ? { site: true } : {}), status: r.status, ...(r.unknown ? { unknown: true } : {}) });
  for (const v of Object.values(state.m3welds || {})) for (const r of [...(v.gen || []), ...(v.conn || [])]) {
    if (r.w === 'flange_web') {
      // a web or a flange may run on over shop joints: the plate that covers this segment is the last one that starts at or before it
      const at = (k) => { for (let n = r.seg; n > 0; n--) { const q = byId.get(`${r.h}.s${n}.${k}`); if (q) return q; } return null; };
      const web = at('web');
      for (const side of ['top', 'bot']) { const f = at(side); if (web && f) out.push(row(r, [web.id, f.id], r.length == null ? null : r.length / 2)); }
      continue;
    }
    const p = byId.get(r.p);
    if (!p) continue;
    has.add(p.id);
    const to = r.to ? byId.get(r.to)?.id : p.attachTo;
    if (to) out.push(row(r, [to, p.id]));
  }
  const roles = new Map(state.members.filter((m) => PLATE_ROLES.has(m.m3role)).map((m) => [m.id, m]));
  // imported assemblies: the file does not give the weld, so the row says that and nothing else
  const read = new Set(state.members.filter((m) => m.m3ifc || m.bu?.fileSizes).map((m) => m.id));
  const blank = (h, note) => ({ h, kind: 'fillet', size: null, length: null, status: NOT_IN_FILE, note, unknown: true });
  let basePlates = null;
  const given = new Map(state.members.filter((m) => m.m3fwelds).map((m) => [m.id, m.m3fwelds]));   // the welds the imported file gives
  const webWeld = new Map(state.members.filter((m) => m.m3wf).map((m) => [m.id, m.m3wf]));
  for (const p of parts) {
    if (p.attachTo && given.has(p.member) && !p.builtUp) {
      for (const g of given.get(p.member)) out.push({ ...row({ h: p.member, kind: g.g ? 'cjp' : 'fillet', size: g.g ? null : g.s, length: g.l ?? null, both: g.b && !g.g, site: g.f, status: weldStatus(g), note: g.n }, [p.attachTo, p.id]), ...(g.a ? { around: true } : {}) });
      continue;
    }
    const wf = p.builtUp && !p.cjp && p.attachTo && webWeld.get(p.member);   // complete.js
    if (wf) { out.push(row({ h: p.member, kind: wf.cjp ? 'cjp' : 'fillet', size: wf.cjp ? null : wf.s, length: p.length, both: !wf.cjp, status: BY_MANAFE3, note: 'flange to web' }, [p.attachTo, p.id])); continue; }
    if (p.builtUp && p.cjp && p.attachTo && webWeld.has(p.member)) { out.push(row({ h: p.member, kind: 'cjp', size: null, length: p.profile.b || p.profile.depth, status: BY_MANAFE3, note: 'joint of the two lengths' }, [p.attachTo, p.id])); continue; }
    if (p.member && read.has(p.member) && p.attachTo && !has.has(p.id)) { out.push(row(blank(p.member, p.cjp ? 'joint of the two lengths' : p.builtUp ? 'flange to web' : 'to its member'), [p.attachTo, p.id])); continue; }
    if (p.cjp && p.attachTo) out.push(row({ h: p.member, kind: 'cjp', size: null, length: p.profile.kind === 'SPL' ? p.profile.depth : p.profile.b, status: NOT_DESIGNED, note: CJP_NOTE }, [p.attachTo, p.id]));
    const m = p.member && roles.get(p.member);
    if (m && m.m3weldTo && p.attachTo && !has.has(p.id)) out.push(row({ h: m.m3weldTo, kind: 'fillet', size: null, length: null, status: NOT_DESIGNED, note: 'to its member' }, [p.attachTo, p.id]));
    if (p.m3fw) {
      if (!basePlates) basePlates = new Map(parts.filter((q) => q.conn && !q.loose && q.type === 'plate').map((q) => [q.conn, q]).reverse());
      const bp = basePlates.get(p.conn);
      if (bp) out.push({ conn: p.conn, ...row({ h: undefined, kind: 'fillet', size: null, length: null, site: true, status: NOT_DESIGNED, note: 'plate washer to the base plate, after the rods are set' }, [bp.id, p.id]) });
    }
  }
  return out;
}

/** "5 mm fillet weld both sides", "CJP groove weld", "fillet weld, size BLANK": what a row says before its place. */
export function weldWords(w) {
  if (w.unknown) return 'weld';
  const s = w.kind === 'cjp' ? 'CJP groove weld' : w.size == null ? `fillet weld, ${BLANK}` : `${w.size} mm fillet weld`;
  return s + (w.both ? ' both sides' : '') + (w.around ? ' all round' : '') + (w.site ? ', FIELD' : '');
}
/** The weld list's last column: the design state and the place. */
export const weldName = (w) => (w.m3 ? [w.status, w.site ? 'FIELD WELD' : '', w.both ? 'both sides' : '', w.where].filter(Boolean).join('; ') : '');
/** An assembly sheet's note lines for these welds: one line per size and design state, with the marks and how many (the places: weld list). */
export function weldNotes(welds, partMark, others = []) {
  const g = new Map();
  for (const w of welds.filter((x) => x.m3)) {
    const at = /^web/.test(w.where || '') ? ', ' + w.where.replace(/,? ?double fillet \d+/, '').replace(', as designed', '') : '';   // an end plate's web welds: which length
    const say = weldWords(w) + at + (w.status === 'DESIGNED' ? '' : ' - ' + w.status);
    if (!g.has(say)) g.set(say, new Map());
    const mk = partMark.get(w.between[1]) || w.between[1];
    g.get(say).set(mk, (g.get(say).get(mk) || 0) + 1);
  }
  // the sheet stands for every piece of its mark: a state worse than DESIGNED that only other pieces have is said too
  for (const w of others) {
    if (w.status === 'DESIGNED') continue;
    const say = weldWords(w) + ' - ' + w.status, mk = partMark.get(w.between[1]) || w.between[1];
    const has = [...g].some(([s, marks]) => s.startsWith(weldWords(w)) && s.endsWith(' - ' + w.status) && marks.has(mk));
    if (!has) { const key = say + ' on some of the pieces'; if (!g.has(key)) g.set(key, new Map()); g.get(key).set(mk, 1); }
  }
  return [...g].map(([say, marks]) => `${[...marks].sort((a, b) => a[0].localeCompare(b[0], 'en', { numeric: true })).map(([m, n]) => (n > 1 ? `${m} x${n}` : m)).join(', ')}: ${say}`);
}
/** The Manafe3 welds of an assembly mark's other pieces (ids: the main part of each; the first is the one drawn). */
export function otherWelds(welds, asmOf, ids) {
  const rest = new Set(ids.slice(1));
  return welds.filter((w) => w.m3 && rest.has(asmOf.get(w.between[0])) && asmOf.get(w.between[0]) === asmOf.get(w.between[1]));
}
