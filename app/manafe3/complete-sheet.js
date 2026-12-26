/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * complete-sheet.js — the sheets of a building that complete.js completed (used by drawings.js). DOM-free. NOT FOR ISSUE.
 * Record: docs/reports/ifc-complete.md; tests: tests/bin/test-manafe3-complete.mjs.
 *
 *   assumedSheet(S, { W, H, state, markOf })          what Manafe3 assumed (A1 …) with its reference, and what only the designer has
 *   proposalSheet(S, p, { W, H, state, built, markOf })  one proposal: what, the drawing, the checks, what stays open, the engineer's line
 *   markOf(member id) → the mark of the piece it ships in
 */
import { add, sub, mul, dot, norm } from '../geom.js';
import { rodEnds, braceStations, raised, ends2 } from './complete.js';
import { hull } from '../drawings.js';
import { hardwareOf, rodClashes } from './complete-find.js';
import { build } from '../build.js';
import { worldLoops } from '../plate.js';

const n1 = (v) => String(Math.round(v * 10) / 10);
export function wrap(text, width, h) {   // width in mm of the sheet, h the letter height: 0.52 h a letter is wide enough for the sheet's font
  const room = Math.max(8, Math.floor(width / (h * 0.52))), out = [];
  let s = '';
  for (const w of String(text).split(' ')) { if (s && (s + ' ' + w).length > room) { out.push(s); s = w; } else s = s ? s + ' ' + w : w; }
  if (s) out.push(s);
  return out;
}
const sorted = (l) => [...new Set(l.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
const short = (l, n) => (l.length > n ? l.slice(0, n).join(', ') + ` and ${l.length - n} more` : l.join(', '));   // i18n-ignore

/* i18n-ignore-start: Manafe3 words */
export function assumedSheet(S, { W, H, state, markOf }) {
  const c = state.m3complete, x0 = 22;
  S.T('What Manafe3 completed', x0, H - 18, 4.2, { bold: true });
  S.T('The imported file left these points open. Manafe3 closed them with an assumption, so the shop can work. The sheets of these pieces already show it.', x0, H - 24, 2.8);
  let y = H - 36;
  const cols = [0, 12, 82, 175, 290, 392], ends = [10, 66, 89, 111, 98, W - 26 - x0 - 392];
  ['', 'Point', 'In the file', 'Now', 'Reference', 'Pieces'].forEach((q, i) => S.T(q, x0 + cols[i], y, 3, { bold: true }));
  S.P([[x0, y - 2], [W - 22, y - 2]], { w: 0.25 });
  y -= 8;
  for (const i of c.items) {
    const marks = sorted(i.members.map(markOf)), cells = [[i.id], wrap(i.title, ends[1], 2.8), wrap(i.was, ends[2], 2.8), [...wrap(i.now, ends[3], 2.8), ...wrap(i.note || '', ends[3], 2.4)], wrap(i.ref, ends[4], 2.6), wrap(short(marks, 24), ends[5], 2.6)], now = wrap(i.now, ends[3], 2.8).length;
    cells.forEach((l, k) => l.forEach((q, n) => S.T(q, x0 + cols[k], y - n * 4.4, k === 3 && n >= now ? 2.4 : k > 3 ? 2.6 : 2.8, { bold: k === 0 || (k === 3 && n < now) })));
    y -= Math.max(...cells.map((l) => l.length)) * 4.4 + 3;
    S.P([[x0, y + 3.6], [W - 22, y + 3.6]], { w: 0.1 });
  }
  y -= 8;
  const mid = W * 0.6, top = y;
  S.T('Only the design engineer can answer', x0, y, 3.6, { bold: true }); y -= 7;
  c.questions.forEach((q, i) => {
    S.T(`Q${i + 1}  ${q.title}`, x0, y, 2.8, { bold: true }); y -= 4.8;
    for (const l of [...wrap(q.text, mid - x0 - 20, 2.8), ...(q.ref ? ['Reference: ' + q.ref] : [])]) { S.T(l, x0 + 9, y, 2.8); y -= 4.6; }
    y -= 2.4;
  });
  y = top;
  S.T('Proposals: not for fabrication until the design engineer approves them', mid, y, 3.6, { bold: true }); y -= 7;
  for (const p of c.proposals) {
    S.T(`${p.id}  ${p.title}`, mid, y, 2.8, { bold: true }); y -= 4.8;
    S.T(p.approved ? `Approved by ${p.approved.by}${p.approved.date ? ', ' + p.approved.date : ''}. It is on the sheets of its pieces.` : 'NOT approved. It is on its own sheet only, not on the pieces\' sheets.', mid + 9, y, 2.8, { bold: !p.approved }); y -= 7;
  }
  if (!c.proposals.length) S.T('None.', mid, y, 2.8);
  return true;
}

/** A bar's missing end, seen square to its two plates. */
function drawRodEnd(S, e, room) {
  const T = e.dirs.tan, N = e.dirs.N, O = e.dirs.foot, to = (P) => { const d = sub(P, O); return [dot(d, T), dot(d, N)]; };
  const g = e.loops.gusset.map(to), t = e.loops.tongue.map(to), E = to(e.newEnd), a = norm(sub(t[1], t[0]).slice(0, 2).concat(0)), back = [E[0] - a[0] * 260, E[1] - a[1] * 260];
  const all = [...g, ...t, back], bx = [Math.min(...all.map((p) => p[0])) - 30, Math.max(...all.map((p) => p[0])) + 30], by = [-e.hostT - 40, Math.max(...all.map((p) => p[1])) + 30];
  const s = Math.max((bx[1] - bx[0]) / (room.x1 - room.x0 - 60), (by[1] - by[0]) / (room.y1 - room.y0 - 40)), X = (v) => room.x0 + 40 + (v - bx[0]) / s, Y = (v) => room.y0 + 25 + (v - by[0]) / s, P = (l, o) => S.P(l.map(([p, q]) => [X(p), Y(q)]), o);
  P([[bx[0], 0], [bx[1], 0], [bx[1], -e.hostT], [bx[0], -e.hostT]], { w: 0.35, closed: true });
  P(g, { w: 0.5, closed: true }); P(t, { w: 0.35, closed: true, dash: [3, 1.5] });
  const n = [-a[1] * e.row.d / 2, a[0] * e.row.d / 2];
  P([[back[0] + n[0], back[1] + n[1]], [E[0] + n[0], E[1] + n[1]], [E[0] - n[0], E[1] - n[1]], [back[0] - n[0], back[1] - n[1]]], { w: 0.35 });
  const holes = e.holesAt.gusset.map(to);
  for (const h of holes) { S.C([X(h[0]), Y(h[1])], e.hole / 2 / s, { w: 0.35 }); }
  const xs = [...new Set(g.map((p) => Math.round(p[0])))].sort((p, q) => p - q), foot = g.filter((p) => Math.abs(p[1]) < 0.5).map((p) => p[0]).sort((p, q) => p - q);
  S.dimH(X(foot[0]), X(foot[1]), Y(-e.hostT) - 8, Y(-e.hostT) - 1, foot[1] - foot[0], 'P');
  const edge = Math.max(...xs), hx = holes.map((h) => h[0]).sort((p, q) => p - q);
  S.chainH([...hx, edge], X, Y(-e.hostT) - 16, Y(-e.hostT) - 9, -7, 'P');
  const right = X(edge) + 10, hs = holes.map((h) => h[1]).sort((p, q) => p - q), top = Math.max(...g.map((p) => p[1]));
  S.chainV([0, ...hs, top], Y, right, right - 8, 7, 'P');
  S.T(`${e.name}, bar ${n1(e.row.d)} dia.`, room.x0 + 40, room.y1 - 1, 2.8, { bold: true });
  S.T(`New gusset PL ${n1(e.t)}, ${e.grade}, welded ${e.row.leg} both sides to the top flange of ${e.hostName}`, room.x0 + 40, room.y1 - 6, 2.8);
  S.T(`New end plate PL ${n1(e.t)} x ${n1(e.B)} (dashed, behind), as the bar's other end. ${holes.length} bolts M${e.bolt.d} x ${n1(e.bolt.length)} ${e.bolt.grade}, holes ${n1(e.hole)} dia.`, room.x0 + 40, room.y1 - 11, 2.8);
  S.T(`Scale 1:${n1(s)}`, room.x0 + 40, room.y1 - 16, 2.4);
}

/** One flange brace, cut square through the rafter or column. */
function drawBrace(S, r, web, p, room) {
  const t = web.profile.t, out = r.outer, H = p.profile.H, B = p.profile.B, tp = p.profile.t, seg = r.seg, inn = seg[out > 0 ? 'bot' : 'top'], ex = seg[out > 0 ? 'top' : 'bot'];
  // inner flange down on the paper: y = distance from the web's inner edge
  const D = r.depth, pv = Math.abs(r.v - r.inner), C = [t / 2 + 55, 45], Q = [C[0] + pv - C[1], pv], xr = Q[0] + 180, xl = -Math.max(inn.b, ex.b) / 2 - 40, s = Math.max((xr - xl) / (room.x1 - room.x0 - 70), (pv + H / 2 + 60) / (room.y1 - room.y0 - 40));
  const X = (v) => room.x0 + 35 + (v - xl) / s, Y = (v) => room.y0 + 24 + (v + inn.t) / s, box = (x0, y0, x1, y1, o) => S.P([[X(x0), Y(y0)], [X(x1), Y(y0)], [X(x1), Y(y1)], [X(x0), Y(y1)]], { closed: true, ...o });
  box(-t / 2, 0, t / 2, D, { w: 0.35 }); box(-inn.b / 2, -inn.t, inn.b / 2, 0, { w: 0.5 }); box(-ex.b / 2, D, ex.b / 2, D + ex.t, { w: 0.5 });
  box(xl, pv - H / 2, xr, pv + H / 2, { w: 0.35 }); for (const v of [pv - H / 2 + tp, pv + H / 2 - tp]) S.P([[X(xl), Y(v)], [X(xr), Y(v)]], { w: 0.13, dash: [3, 1.5] });
  box(t / 2, 0, t / 2 + 90, 90, { w: 0.5 });
  const k = Math.SQRT1_2, at = (P, a, n) => [X(P[0] + (a - n) * k), Y(P[1] + (a + n) * k)], L = Math.hypot(Q[0] - C[0], Q[1] - C[1]);
  S.P([at(C, -25, -28), at(C, L + 25, -28), at(C, L + 25, 22), at(C, -25, 22)], { closed: true, w: 0.5 }); S.P([at(C, -25, -23), at(C, L + 25, -23)], { w: 0.13 });
  for (const h of [C, Q]) S.C([X(h[0]), Y(h[1])], 7 / s, { w: 0.35 });
  S.dimH(X(0), X(C[0]), Y(-inn.t) - 8, Y(-inn.t) - 1, C[0], 'P'); S.dimH(X(0), X(Q[0]), Y(-inn.t) - 15, Y(-inn.t) - 1, Q[0], 'P');
  S.dimV(Y(0), Y(C[1]), X(xl) - 6, X(-inn.b / 2) - 1, C[1], 'P'); S.dimV(Y(0), Y(Q[1]), X(xl) - 13, X(xl) - 1, Q[1], 'P');
  const x = room.x0 + 35, y = room.y1;
  S.T(`Example: ${r.name}, web depth here ${n1(D)}. Angle L50x50x5, ${n1(L + 50)} long, 2 holes 14 dia., 25 from each end, 28 from the heel.`, x, y - 6, 2.8);
  S.T(`Clip PL 6 x 90 x 90, one hole 14 dia., welded 5 both sides to web and inner flange. Hole 14 dia. in the ${r.word} web. 2 bolts M12 x 35 class 8.8.`, x, y - 11, 2.8);
  S.T(`The slope to 45 degrees fixes the hole in the ${r.word}: ${n1(Q[0])} from the web's middle at this depth. Scale 1:${n1(s)}`, x, y - 16, 2.4);
}

/** The foot of a brace on its column, seen along the building's frame: the plate as in the file (dashed) and as proposed. */
function drawLift(S, e, room) {
  const { host, base, was, now, tongue, rod, lift, name } = e, H = hardwareOf(rod), f = host.frame, up = lift.up, o = add(f.o, mul(up, dot(sub(rod.head, f.o), up))), side = Math.sign(dot(sub(was.start, o), f.u) + dot(sub(was.end, o), f.u)) || 1;
  const top = Math.max(...worldLoops(base).flat().map((P) => dot(sub(P, f.o), up))) + base.profile.t / 2, to = (P) => { const d = sub(P, f.o); return [side * dot(d, f.u), dot(d, up) - top]; }, t = host.profile.t / 2;
  const out = (p) => hull(worldLoops(p)[0].flatMap((q) => [0.5, -0.5].map((g) => to(add(q, mul(p.frame.v, g * p.profile.t)))))), a = out(was), b = out(now), a2 = tongue.map(out), ys = [...a, ...b, ...a2.flat()].map((p) => p[1]), h = Math.max(...ys) + 40, x1 = Math.max(...[...a, ...b, ...a2.flat()].map((p) => p[0])) + 60, r = to(rod.head);
  const s = Math.max((x1 + 60) / (room.x1 - room.x0 - 70), (h + 45) / (room.y1 - room.y0 - 40)), X = (v) => room.x0 + 45 + (v + 60) / s, Y = (v) => room.y0 + 18 + (v + 45) / s, P = (l, q) => S.P(l.map(([p, z]) => [X(p), Y(z)]), q);
  P([[-t, h], [-t, 0]], { w: 0.35 }); P([[t, h], [t, 0]], { w: 0.35 });
  P([[-50, 0], [x1, 0], [x1, -base.profile.t], [-50, -base.profile.t]], { w: 0.35, closed: true });
  P([[r[0] - rod.d / 2, -base.profile.t - 12], [r[0] - rod.d / 2, r[1]], [r[0] + rod.d / 2, r[1]], [r[0] + rod.d / 2, -base.profile.t - 12]], { w: 0.35 });
  P([[r[0] - H.r, 4], [r[0] + H.r, 4], [r[0] + H.r, 4 + H.nut], [r[0] - H.r, 4 + H.nut]], { w: 0.35, closed: true });
  for (const q of [a, a2[0]]) P(q, { w: 0.25, closed: true, dash: [2, 1.2] });
  P(a2[1], { w: 0.3, closed: true }); P(b, { w: 0.6, closed: true });
  if (Math.abs(dot(now.frame.v, f.v)) > 0.9) for (const q of now.holes || []) S.C(((c) => [X(c[0]), Y(c[1])])(to(add(add(now.frame.o, mul(now.frame.x, q.x)), mul(now.frame.u, q.y)))), q.d / 2 / s, { w: 0.35 });
  const near = (l) => Math.min(...l.filter((p) => p[0] < t + 6).map((p) => p[1])), y0 = near(a), y1 = near(b);
  if (Number.isFinite(y0) && Number.isFinite(y1)) S.dimV(Y(0), Y(y1), X(-60) - 4, X(-t) - 1, y1, 'P');
  S.dimH(X(0), X(r[0]), Y(-base.profile.t) - 9, Y(-base.profile.t) - 3, r[0], 'P');
  S.T(name, room.x0 + 45, room.y1 - 1, 2.8, { bold: true });
  S.T(`Dashed: the two plates in the file, on the rod. Solid: the same plates ${lift.d} mm higher; heavy is the one welded to the column. The number at the left is from the base plate to the plate at the web.`, room.x0 + 45, room.y1 - 6, 2.4);
  S.T(`Rod M${rod.d}, ${n1(r[1])} above the base plate. Scale 1:${n1(s)}`, room.x0 + 45, room.y1 - 10.5, 2.4);
}

export function proposalSheet(S, p, { W, H, state, built, markOf }) {
  const x0 = 22, x1 = W * 0.6, width = W - 26 - x1;
  let y = H - 36;
  S.T(`Proposal ${p.id}: ${p.title}`, x0, H - 18, 4.2, { bold: true });
  S.T(p.approved ? `Approved by ${p.approved.by}${p.approved.date ? ', ' + p.approved.date : ''}. ${p.placed} placed in the model; the parts are on the sheets of their pieces.` : 'NOT APPROVED. DO NOT FABRICATE. It is not in the model and not on the pieces\' sheets until the design engineer approves it.', x0, H - 25, 3.2, { bold: true });
  const head = (t) => { y -= 3; S.T(t, x1, y, 3.4, { bold: true }); y -= 7; }, say = (t, o = {}) => { for (const l of wrap(t, width, 2.8)) { S.T(l, x1, y, 2.8, o); y -= 4.8; } y -= 1.4; };
  head('What'); p.what.forEach((q) => say(q));
  say('Pieces: ' + short(sorted(p.members.map(markOf)), 40));
  head('Checks (AISC 360-16, LRFD)'); say(p.basis);
  for (const [w, ref, U, note] of p.checks) say(`${w} (${ref}): ${U == null ? 'NOT EVALUATED' : `${n1(U * 100)} % used`}${note ? '; ' + note : ''}`, { bold: U == null || U > 1 });
  say('These checks were made by Manafe3 only. No second program or engineer has checked them.');
  head('What the design engineer must look at'); say(p.open);
  if (p.left?.length) { head('Places without room for it'); say(p.left.join('; ') + ' mm from the start of the piece. Place these on site or leave them out: the engineer decides.', { bold: true }); }
  head('Approval');
  if (p.approved) say(`${p.approved.by}   ${p.approved.date}`, { bold: true });
  else for (const q of ['Name', 'Signature', 'Date']) { S.T(q, x1, y, 2.8); S.P([[x1 + 26, y - 1], [x1 + 130, y - 1]], { w: 0.13 }); y -= 10; }
  const room = { x0, x1: x1 - 12, y0: 75, y1: H - 38 };
  if (p.kind === 'rod_end' && !p.approved) {
    const ends = rodEnds(state, built).filter((e) => e.row && p.members.includes(e.member.id)), h = (room.y1 - room.y0) / Math.min(2, ends.length || 1);
    ends.slice(0, 2).forEach((e, i) => drawRodEnd(S, { ...e, name: `${markOf(e.member.id)} (${e.member.m3tag || e.member.name})`, hostName: markOf(e.host) }, { ...room, y1: room.y1 - i * h, y0: room.y1 - (i + 1) * h + 6 }));
  }
  if (p.kind === 'rod_lift' && !p.approved) {   // one drawing for each height
    const one = [...new Map((p.lifts || []).map((l) => [l.d, l])).values()].slice(0, 2), h = (room.y1 - room.y0) / (one.length || 1), blocked = rodClashes(state, built);
    one.forEach((l, i) => {
      const E = ends2(state, built, l.m, l.end)?.low;
      if (!E) return;
      const was = E.gusset, host = built.byId.get(was.attachTo), rod = blocked.find((c) => [was.member, E.tongue.member].includes(c.part.member))?.bolt;
      if (!rod || !host) return;
      const base = built.parts.filter((q) => q.type === 'plate' && !q.builtUp && Math.abs(dot(q.frame.v, l.up)) > 0.99 && Math.hypot(...sub(q.start, rod.head)) < 600).reduce((a, q) => (!a || q.profile.t > a.profile.t ? q : a), null), after = build(raised(state, { member: l.m, end: l.end, d: l.d, k: l.k || 0, up: l.up }));
      if (base) drawLift(S, { host, base, was, now: after.byId.get(was.id), tongue: [E.tongue, after.byId.get(E.tongue.id)], rod, lift: l, name: `${markOf(host.member)}: foot of bar ${markOf(l.m)} (${p.lifts.filter((q) => q.d === l.d).length} places like this)` }, { ...room, y1: room.y1 - i * h, y0: room.y1 - (i + 1) * h + 6 });
    });
    const at = p.lifts.map((l) => `${markOf(l.m)} +${l.d}`);
    S.T('Bars and rise in mm: ' + at.join(', '), x0, 66, 2.8, { bold: true });
  }
  if (p.kind === 'flange_braces') {
    const hosts = braceStations(state, built).filter((h) => p.members.includes(h.id)), M = new Map(state.members.map((m) => [m.id, m])), pick = [hosts.find((h) => M.get(h.id).type !== 'column'), hosts.find((h) => M.get(h.id).type === 'column')].filter(Boolean), h = (room.y1 - room.y0) / (pick.length || 1);
    pick.forEach((q, i) => { const r = q.rows[Math.floor(q.rows.length / 2)], m = M.get(q.id); drawBrace(S, { ...r, seg: m.bu.segments[0], name: markOf(q.id), word: m.type === 'column' ? 'girt' : 'purlin' }, q.web, r.secs[0].part, { ...room, y1: room.y1 - i * h, y0: room.y1 - (i + 1) * h + 6 }); });
  }
  return true;
}
/* i18n-ignore-end */
