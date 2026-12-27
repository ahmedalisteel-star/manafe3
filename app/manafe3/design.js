/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * design.js — PEB › "Design…" data side, DOM-free (tests/bin/test-manafe3-design.mjs). Phase 4 step 9.
 * The engine runs the checks and the sizing (POST /peb/design → job, GET /peb/design/{job}); nothing is stored in the
 * model except what "Apply" writes (the proposed sizes, as ONE undo step through applyBuilding). NOT FOR ISSUE while any
 * VERIFIED flag a result rests on is False.
 *
 *   DESIGN_DEFAULTS, cleanSettings(s)       code basis AISC / ECP / both, governing code, target 0.90, limits, uplift mode
 *   designRequest(state, {building, settings, action})   the engine body ("check" | "size")
 *   startDesign(body, fetch) → job;  pollDesign(job, fetch) → {status, progress, result?, error?}
 *   RATIO_BANDS, ratioColor(ratio)          blue < 0.5, green 0.5–0.90, orange 0.90–1.00, red > 1.00, grey NOT EVALUATED
 *   governingRows(result)                   one row per member: the governing code's for the main frames
 *   colorMap(state, result, buildingId, names?)  Map(model member id → colour) for the 3D view
 *   buildingKey / liveColorMap / DESIGN_STALE   the same colours; every member of a building edited after its run grey
 *   memberIdsOf(state, buildingId, ids, names?)  engine ids (= member names) → model member ids (names: namesOf at the run)
 *   tableRows(result, {filter, sort, dir, code})   the results table
 *   proposalRows(spec, proposed)            what Size proposes, field by field (before → after)
 *   specWithProposal(spec, proposed)        the building spec with the proposed sizes (what Apply hands applyBuilding),
 *                                           per-line gauges included (spec.line_profiles, open item 16.4)
 *   calcSheetsHtml(result, keys, meta)      one HTML document, a calc sheet per member, print → PDF
 */
import { ENGINE_URL } from './peb-frame.js';
import { analysisRequest } from './frame-analysis.js';
import { membersOfBuilding, buildingsOf, buildingOfMember } from './peb-building.js';
import { designView } from './conn-parts.js';

export const BANNER = 'NOT FOR ISSUE — design results rest on unconfirmed (VERIFIED False) items; see the summary';
export const DESIGN_DEFAULTS = { code_basis: 'both', governing: 'AISC', target: 0.9, sway: 100, rafter_Lr: 180, purlin: 150, uplift_method: 'r_factor', stability: 'dg25' };
export const RATIO_BANDS = [
  { key: 'low', label: '< 0.50', color: '#2f6fd6', test: (r) => r < 0.5 },
  { key: 'ok', label: '0.50 – 0.90', color: '#2e9e4f', test: (r) => r >= 0.5 && r <= 0.9 },
  { key: 'high', label: '0.90 – 1.00', color: '#f08c00', test: (r) => r > 0.9 && r <= 1.0 },
  { key: 'over', label: '> 1.00', color: '#d62828', test: (r) => r > 1.0 },
  { key: 'ne', label: 'NOT EVALUATED', color: '#8a8a8a', test: () => false },
];

export function ratioColor(r) {
  if (r === null || r === undefined || !Number.isFinite(Number(r))) return RATIO_BANDS[4].color;
  return (RATIO_BANDS.find((b) => b.test(Number(r))) || RATIO_BANDS[3]).color;
}

export function cleanSettings(s = {}) {
  const o = { ...DESIGN_DEFAULTS, ...s };
  const pos = (k, lo, hi) => { const v = Number(o[k]); if (!Number.isFinite(v) || v < lo || v > hi) throw new Error(`Design setting ${k}: ${lo} to ${hi}`); return v; };
  if (!['AISC', 'ECP', 'both'].includes(o.code_basis)) throw new Error('Code basis: AISC, ECP or both');
  if (!['AISC', 'ECP'].includes(o.governing)) throw new Error('Governing code: AISC or ECP');
  const governing = o.code_basis === 'both' ? o.governing : o.code_basis;
  return {
    code_basis: o.code_basis, governing, target: pos('target', 0.5, 1.0),
    limits: { sway: pos('sway', 20, 1000), rafter_Lr: pos('rafter_Lr', 50, 1000), purlin: pos('purlin', 50, 1000) },
    uplift_method: o.uplift_method === 'strict' ? 'strict' : 'r_factor', stability: o.stability === 'prismatic' ? 'prismatic' : 'dg25',
  };
}

export function designRequest(state, { building = null, settings = {}, action = 'check' } = {}) {
  const base = analysisRequest(state, { building });
  return { building: base.building, loads: base.loads, settings: cleanSettings({ ...(state.m3design || {}), ...settings }), action: action === 'size' ? 'size' : 'check' };
}

async function call(url, opts, fetchFn) {
  let r;
  try { r = await fetchFn(url, opts); } catch { throw new Error(`The Manafe3 engine is not running at ${ENGINE_URL}. Start everything with: python manafe3.py`); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { const d = data.detail; throw new Error('Engine: ' + (typeof d === 'string' ? d : Array.isArray(d) ? d.map((x) => (x.loc || []).slice(1).join('.') + ' ' + x.msg).join('; ') : `HTTP ${r.status}`)); }
  return data;
}
export async function startDesign(body, fetchFn = globalThis.fetch, base = ENGINE_URL) {
  return (await call(base + '/peb/design', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, fetchFn)).job;
}
export async function pollDesign(job, fetchFn = globalThis.fetch, base = ENGINE_URL) {
  return call(base + '/peb/design/' + encodeURIComponent(job), { method: 'GET' }, fetchFn);
}

/** One row per member: main frames by the governing code, everything else by its only code. */
export function governingRows(result) {
  const gov = result.settings?.governing || 'AISC';
  const out = new Map();
  for (const r of result.rows || []) {
    const frame = r.kind === 'column' || r.kind === 'rafter';
    if (frame && r.code !== gov && (result.settings?.code_basis === 'both')) continue;
    out.set(r.id, r);
  }
  return [...out.values()];
}

/**
 * Engine name → model member id. `names` (namesOf at the run's request, kept with the run) wins over the members' names
 * now: a member renamed since the run keeps its OWN result, and a member renamed to another's old engine name never
 * shows that member's colour (browser check 2026-11-29, item 3). Without it, the names now (the old behaviour).
 */
export function namesOf(state, buildingId) { return new Map(membersOfBuilding(state, buildingId).map((m) => [m.id, m.name])); }
function idByName(state, buildingId, names) {
  if (!names) return new Map(membersOfBuilding(state, buildingId).map((m) => [m.name, m.id]));
  const live = new Set(state.members.map((m) => m.id));
  return new Map([...names].filter(([id]) => live.has(id)).map(([id, n]) => [n, id]));
}
export function memberIdsOf(state, buildingId, ids, names) {
  const want = new Set(ids);
  if (!names) return membersOfBuilding(state, buildingId).filter((m) => want.has(m.name)).map((m) => m.id);
  const live = new Set(state.members.map((m) => m.id));
  return [...names].filter(([id, nm]) => want.has(nm) && live.has(id)).map(([id]) => id);
}

export function colorMap(state, result, buildingId, names) {
  const byName = idByName(state, buildingId, names);
  const map = new Map();
  for (const r of governingRows(result)) { const id = byName.get(r.id); if (id) map.set(id, ratioColor(r.ratio)); }
  return map;
}

/**
 * Browser check 2026-11-29 (user, rule as corrected the same day): in a frame an edit changes the forces in members that
 * were not edited, so after ANY model edit that touches a building (one of its members, its connections, its Building…
 * inputs, the loads and supports, the project design settings) EVERY Design colour of that building reads grey (NOT
 * EVALUATED) and the Design panel says DESIGN_STALE. Back at the run's exact state (undo) the colours return. A rename
 * changes no result (names are left out of the key). Members of other buildings keep theirs (each building has its own key).
 */
export const NOT_EVALUATED_COLOR = RATIO_BANDS[4].color;
export const DESIGN_STALE = 'Design results out of date - run Design';
export function memberKey(m) { if (!m) return null; const { name, ...rest } = m; return JSON.stringify(rest); }
/** True when any value in `v`, at any depth (arrays, nested objects such as params or a host), is one of `ids`. Every
 *  connection type today keeps its members in top-level fields (a / b, beam / column, brace / support); this also finds
 *  ids kept deeper (members: [a, b], host: { id }), so a later connection shape cannot drop out of the key (item 1). */
export function refersTo(v, ids) {
  if (typeof v === 'string') return ids.has(v);
  if (Array.isArray(v)) return v.some((x) => refersTo(x, ids));
  if (v && typeof v === 'object') return Object.values(v).some((x) => refersTo(x, ids));
  return false;
}
/** What a building's Design result depends on, as one string (taken from the state the request is made from). */
export function buildingKey(state, buildingId) {
  const v = designView(state, buildingId);   // F2 #16 (user 2026-12-08): Connection parts changes no design input
  const ms = v.members;
  const ids = new Set(ms.map((m) => m.id));
  const conns = v.connections.filter((c) => refersTo(c, ids));
  const b = buildingsOf(state).find((x) => x.id === buildingId);
  const { name, cleat_sizes, ...spec } = b?.spec || {};   // item 32: cleat_sizes comes from Connection parts (#16)
  return JSON.stringify({ members: ms.map(memberKey), conns, spec, loads: state.m3loads ?? null, design: state.m3design ?? null });
}
/**
 * The colour map the 3D view reads (view3d colorKey → map.get(member id)). runs: [{ result, buildingId, key, names }] —
 * one per building checked (key = buildingKey and names = namesOf at its request). A member of a building whose key no longer matches reads grey;
 * the check is made once per model version. stale() → the ids of the buildings out of date (sorted).
 */
export class LiveColorMap extends Map {
  constructor(entries, runs, getModel) {
    super(entries);
    this.keys0 = new Map(runs.map((r) => [r.buildingId, r.key])); this.getModel = getModel; this.ver = null; this.out = new Set();
  }
  refresh() {
    const m0 = this.getModel?.();
    if (!m0 || this.ver === m0.version) return;
    this.ver = m0.version;
    this.out = new Set([...this.keys0].filter(([bid, k]) => k == null || buildingKey(m0.state, bid) !== k).map(([bid]) => bid));
    this.bidOf = this.out.size ? new Map(m0.state.members.map((m) => [m.id, buildingOfMember(m)])) : null;   // one pass, not a search per part
  }
  stale() { this.refresh(); return [...this.out].sort(); }
  get(id) {
    this.refresh();
    if (this.out.size && this.out.has(this.bidOf.get(id))) return NOT_EVALUATED_COLOR;
    return super.get(id);
  }
}
export function liveColorMap(state, runs, getModel) {
  const entries = runs.flatMap((r) => [...colorMap(state, r.result, r.buildingId, r.names)]);
  return new LiveColorMap(entries, runs, getModel);
}

const KEYS = { id: (r) => r.id, section: (r) => r.section, ratio: (r) => (r.ratio ?? Infinity), governing: (r) => r.governing, combo: (r) => r.combo, code: (r) => r.code, kind: (r) => r.kind };
export function tableRows(result, { filter = '', sort = 'ratio', dir = -1, code = 'governing', band = '' } = {}) {
  let rows = code === 'governing' ? governingRows(result) : (result.rows || []).filter((r) => code === 'all' || r.code === code);
  const f = String(filter).trim().toLowerCase();
  if (f) rows = rows.filter((r) => [r.id, r.kind, r.section, r.governing, r.clause, r.combo, r.code].some((v) => String(v ?? '').toLowerCase().includes(f)));
  if (band) rows = rows.filter((r) => (band === 'ne' ? r.ratio === null : r.ratio !== null && RATIO_BANDS.find((b) => b.key === band)?.test(r.ratio)));
  const k = KEYS[sort] || KEYS.ratio;
  return [...rows].sort((a, b) => { const x = k(a), y = k(b); return (x < y ? -1 : x > y ? 1 : String(a.id).localeCompare(String(b.id), undefined, { numeric: true })) * dir; });
}

const SIZE_KEYS = ['hw_knee', 'hw_base', 'hw_rafter', 'haunch_length', 'bf', 'tf', 'tw_column', 'tw_haunch', 'tw_rafter', 'apex_haunch_length', 'hw_apex'];   // open item 17: the apex haunch (hw_apex follows 1.5 × hw_rafter in the sizing)
const SEC_KEYS = ['hw', 'tw', 'bf', 'tf'];
export function proposalRows(spec, proposed) {
  const rows = [];
  const s = proposed?.sizes || {};
  for (const k of SIZE_KEYS) if (s[k] != null) rows.push({ group: 'Main frames', field: k, before: spec?.[k] === '' || spec?.[k] == null ? '(span rule)' : spec[k], after: s[k] });
  for (const k of ['purlin', 'eave_strut', 'girt']) if (proposed?.sections?.[k]) rows.push({ group: 'Cold-formed', field: k, before: spec?.[k] ?? '', after: proposed.sections[k] });
  for (const g of ['wind_column', 'end_rafter']) {
    const v = proposed?.[g];
    if (v) for (const k of SEC_KEYS) rows.push({ group: g === 'wind_column' ? 'Wind columns' : 'End rafters', field: k, before: spec?.[g]?.[k] ?? '(default)', after: v[k] });
  }
  // Manafe3 open item 16.4: the per-line gauges (strut lines) — a line not in the proposal goes back to its role's profile
  if (proposed?.line_profiles) {
    const was = spec?.line_profiles || {}, now = proposed.line_profiles;
    for (const id of [...new Set([...Object.keys(was), ...Object.keys(now)])].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))) {
      if (was[id] !== now[id]) rows.push({ group: 'Cold-formed lines', field: id, before: was[id] ?? '(role profile)', after: now[id] ?? '(role profile)' });
    }
  }
  return rows;
}

export function specWithProposal(spec, proposed) {
  const out = JSON.parse(JSON.stringify(spec || {}));
  const s = proposed?.sizes || {};
  for (const k of SIZE_KEYS) if (s[k] != null) out[k] = s[k];
  if (s.grade) out.grade = s.grade;
  for (const k of ['purlin', 'eave_strut', 'girt']) if (proposed?.sections?.[k]) out[k] = proposed.sections[k];
  for (const g of ['wind_column', 'end_rafter']) if (proposed?.[g]) out[g] = Object.fromEntries(SEC_KEYS.map((k) => [k, Number(proposed[g][k])]));
  if (proposed?.line_profiles) out.line_profiles = { ...proposed.line_profiles };   // open item 16.4: per-line gauges, the whole set
  return out;
}

// ---- calc sheets (HTML → the browser's print → PDF) --------------------------------------------------------------------

const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = (v, d = 3) => (v === null || v === undefined ? 'NOT EVALUATED' : typeof v === 'number' ? (Number.isInteger(v) ? String(v) : v.toFixed(d)) : esc(v));
function kv(obj) {
  if (!obj || typeof obj !== 'object') return '';
  return '<table class="kv">' + Object.entries(obj).filter(([, v]) => v !== null && v !== undefined && typeof v !== 'object').map(([k, v]) => `<tr><th>${esc(k)}</th><td>${num(v)}</td></tr>`).join('')
    + Object.entries(obj).filter(([, v]) => v && typeof v === 'object').map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(Array.isArray(v) ? v.join(', ') : JSON.stringify(v))}</td></tr>`).join('') + '</table>';
}

/** keys: calc keys "id|CODE" (result.calc). meta: {project, building, date}. */
export function calcSheetsHtml(result, keys, meta = {}) {
  const sheets = [];
  for (const key of keys) {
    const c = result.calc?.[key];
    if (!c) continue;
    const open = (c.flags || []).length > 0;
    const rows = (c.checks || []).map((k) => `<tr class="${k.ratio === null ? 'ne' : k.ratio > 1 ? 'over' : ''}"><td>${esc(k.name)}</td><td>${esc(k.reference || k.clause || '')}</td><td class="n">${num(k.demand)}</td><td class="n">${num(k.capacity)}</td><td>${esc(k.unit || '')}</td><td class="n">${num(k.ratio, 4)}</td><td>${esc([k.governing, k.note].filter(Boolean).join(' — '))}</td></tr>`).join('');
    const ratio = Math.max(...(c.checks || []).map((k) => (k.ratio === null ? Infinity : Number(k.ratio))), -Infinity);
    sheets.push(`<section class="sheet">
<header><div class="banner${open ? '' : ' ok'}">${open ? 'NOT FOR ISSUE — rests on unconfirmed items: ' + esc((c.flags || []).join('; ')) : 'Checks on confirmed items only — still subject to the engineer\'s review'}</div>
<h1>${esc(c.id)} <small>${esc(c.code)} — ${esc(c.design_member || '')}</small></h1>
<p class="meta">${esc(meta.project || '')} · ${esc(meta.building || '')} · ${esc(meta.date || '')} · Manafe3 engine</p></header>
<h2>Member and section</h2>${kv({ section: c.section, length: c.length, Fy: c.Fy, pieces: c.pieces, zones: c.zones })}
${c.section && typeof c.section === 'object' ? '<h2>Properties</h2>' + kv(c.section) : ''}
<h2>Restraints</h2>${kv(c.restraints) || '<p>—</p>'}
${c.loads ? '<h2>Loads (kN/m)</h2>' + kv(c.loads) : ''}
<h2>Forces at the governing station</h2>${kv(c.forces)}
<h2>Checks</h2><table class="checks"><thead><tr><th>Check</th><th>Clause / equation</th><th>Demand</th><th>Capacity</th><th>Unit</th><th>Ratio</th><th>Basis</th></tr></thead><tbody>${rows}</tbody></table>
${c.strict ? `<p>Strict rule (free flange braced at supports / flange braces only): ratio ${num(c.strict.ratio, 4)} — ${esc(c.strict.governing)}</p>` : ''}
${c.r_factor ? '<h2>R-factor (AISI S100-16 I6.2.1) — R VERIFIED ' + (c.r_factor.VERIFIED ? 'True' : 'False') + '</h2>' + kv({ R: c.r_factor.R, system: c.r_factor.system, applicable_from_model: c.r_factor.applicable_from_model })
  + '<table class="kv">' + (c.r_factor.conditions || []).map((x) => `<tr><th>${esc(x.name)}</th><td>${num(x.value)}</td><td>${x.ok ? 'ok' : 'NOT MET'}</td></tr>`).join('') + '</table><p>To confirm (not in the model): ' + esc((c.r_factor.to_confirm || []).join('; ')) + '</p>' : ''}
<p class="result">Result: utilisation ${Number.isFinite(ratio) ? ratio.toFixed(4) : 'NOT EVALUATED'} — ${Number.isFinite(ratio) && ratio <= 1 ? 'adequate on the checks above' : 'NOT ADEQUATE / NOT EVALUATED'}</p>
</section>`);
  }
  const css = `body{font:11px/1.35 system-ui,Segoe UI,Arial,sans-serif;color:#111;margin:0}.sheet{padding:14mm;page-break-after:always}
.banner{background:#b00020;color:#fff;font-weight:700;padding:4px 8px;margin-bottom:6px}.banner.ok{background:#2e7d32}
h1{font-size:16px;margin:4px 0}h1 small{font-weight:400;color:#555}h2{font-size:12px;margin:10px 0 3px;border-bottom:1px solid #999}
table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:2px 4px;text-align:left;vertical-align:top}.n{text-align:right;font-variant-numeric:tabular-nums}
.kv th{width:30%;background:#f4f4f4}tr.over td{background:#fde2e2}tr.ne td{background:#eee}.meta{color:#555;margin:0}.result{font-weight:700}
@media print{.sheet{padding:10mm}}`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Manafe3 calc sheets — NOT FOR ISSUE</title><style>${css}</style></head><body>${sheets.join('\n') || '<p>No calc sheet selected.</p>'}</body></html>`;
}
