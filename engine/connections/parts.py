# Manafe3 engine. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE).
"""F2 step 1 (user 2026-12-06): the part list of the COLUMN parts, converted from the engine's connection results (N1:
this file converts results only; it designs nothing and invents no size). NOT FOR ISSUE.

What it lists, per column base (frame columns and wind columns, building_bases results):
    base plate     N (along the column depth) x B (across the web) x t, plate grade, centred on the column footprint;
                   its TOP face at the column's start level (z of the member start); the app draws it so (F2 batch 1:
                   its own baseplate connection moved below the built-up column, app/manafe3/engine-base.js; flag below)
    anchor holes   4 per plate, at the base result's rod spacing (frame bases: 100 x 120, user 2026-12-06), hole from
                   DG 1 Table 2.3 by the next inch rod size up (D4 open, VERIFIED False)
    plate washers  1 per rod, on the plate; LOOSE parts, shipped loose and FIELD WELDED to the plate after the rods are set
                   (user 2026-12-08, #3; replaces "welded" of 2026-11-11); its hole is BLANK (no N9 value)
    weld rows      column to plate (the welds result: type, leg, lengths); each plate washer to the plate (leg BLANK)
and, per frame column with a DESIGNED knee end plate result (user decisions 2026-12-06, docs/reports/f2-prep.md 9):
    column top     K1 (a): the web + inner flange raised from q = 100 (the step, clear of the eave strut) to the inner face,
                   the column top at the inner face = the end plate top rounded up to 5 (building1: 6 130, +80.5), the
                   inner flange's taper continued; q 0 - 100 lowered by the outer cap's thickness (reported, with the
                   column length and weight old -> new; the column itself, not a part)
    inner cap      PL12 x bf over the extension, NOT DESIGNED; weld 5 all round, "J2.4 MINIMUM, NOT DESIGNED"
    outer cap      option A: the outer end of the top stiffener, its thickness (PL15 interior / PL12 end), top on the roof
                   line (the eave strut bears on it); weld max(5, the stiffener's flange weld), NOT DESIGNED
    stiffeners     top pair from the step to the inner flange, top flush with the rafter top flange face (2.5 / 1 mm off
                   the flange centreline, Claude's judgement); bottom pair in line with and parallel to the rafter's bottom
                   flange as the app draws it (user 2026-12-08: building1 9.80 deg); clip 20; t, bs and weld legs from
                   the end plate result; square-ended rectangles set back so no plate overlaps another (end gaps listed)
    diagonal       the pair from the result (interior knees), outer-top corner to inner-bottom corner, ends set back
                   the same way
    set-out        the end plate rows and the bottom stiffeners follow the rafter's flanges as builtup.js draws them
                   (RafterPlane: the first segment's flange lines run from the start cut), not the design's hw(x) line
    holes / bolts  8 x hole 27 in the inner flange on the TILTED plate's rows (K2 (b): the plate lies on the tapered
                   flange); 8 x M24 8.8 x L (N10), ISO 4032 nut, one ISO 7089 washer; column assembly (user 2026-12-06)
    rafter detail  the K2 end cut and the end plate 655 (the rafter assembly's; listed, not a column part)
NOT MODELLED (listed with the reason; never given an invented size):
    anchor rods                 D6: no length (no pedestal: embedment NOT EVALUATED, N13)

Axes: Manafe3 model axes (X along the building, Y across the span, Z up; mm). A column's plan orientation comes from ONE
function, depth_frame(): the section hangs from the member line along (-cos r, -sin r), r = the member's rotation
(builtup_frame.py: frame columns 270 / 90 hang into the building from their outer flange face; endwall.py: wind columns
180 / 0). engine/tests/test_parts.py checks it against the generator's own rafter starts and cap plates.
"""
from __future__ import annotations

import dataclasses
import math

BANNER = "NOT FOR ISSUE - F2 column part list (converted from the connection results; nothing here is designed by this file)"
#: Claude's choices and copied values this list rests on (all False until checked)
VERIFIED = {
    "dg1_hole_and_plate_washer": False,      # D4: DG 1 Table 2.3, next inch rod size up, copied from the upstream app
    "base_plate_level": False,               # plate top = the column start level (Claude's choice; the app follows it, F2 batch 1)
    "depth_frame_rule": False,               # (-cos r, -sin r), read from the generator's conventions
    "cap_weld_j2_4_minimum": False,          # 5 mm = AISC J2.4 minimum by the thinner part (memory; Unverified sources)
    "outer_cap_weld_from_stiffener": False,  # the outer cap welds take the top stiffener's legs (Claude's reading)
    "top_stiffener_flush_offset": False,     # 2.5 / 1 mm off the flange centreline (Claude's judgement, option A)
    "n10_bolt_lengths": False,               # ISO 7089 / 4032 sizes from memory until the catalogue
    "knee_hole_27": False,                   # AISC J3.3M, until the user checks the page
    "diagonal_corners": False,               # outer-top to inner-bottom corner (Claude's reading of "corner to corner")
}


def _r(v: float) -> float:
    return round(v + 0.0, 3)


def depth_frame(m: dict) -> tuple[tuple[float, float], tuple[float, float]]:
    """Plan unit vectors of a vertical member: (depth: the section hangs from the member line this way, width: across
    the web). The only place the rotation is read."""
    r = math.radians(float(m.get("rotation", 0.0)))
    dx, dy = -math.cos(r), -math.sin(r)
    dx, dy = (0.0 if abs(dx) < 1e-12 else dx), (0.0 if abs(dy) < 1e-12 else dy)
    return (dx, dy), (-dy, dx)


def _plan(origin, depth, width, a: float, b: float) -> list[float]:
    """The plan point a along the depth and b across the web from the member line point origin."""
    return [_r(origin[0] + a * depth[0] + b * width[0]), _r(origin[1] + a * depth[1] + b * width[1])]


def base_parts(base: dict, member: dict, weld: dict | None) -> tuple[list[dict], list[dict]]:
    """The parts and weld rows of ONE column base (a building_bases record) and its member."""
    g, sec, t = base["geometry"], base["section"], float(base["t"])
    depth, width = depth_frame(member)
    x0, y0, z0 = member["start"]
    flags = ["NOT FOR ISSUE", "anchor holes and plate washers: DG 1 Table 2.3, next inch rod size up (D4 open, VERIFIED False)",
             "plate top at the column start level, the column standing on it (Claude's choice, F2 batch 1; VERIFIED False)"]
    host = member["id"]
    plate_id = f"{base['joint']}-BP"
    centre = _plan((x0, y0), depth, width, sec["d"] / 2, 0.0)
    common = {"host_id": host, "joint": base["joint"], "status": base["status"], "designed": False, "not_for_issue": True}
    holes, washers, rows = [], [], []
    for i, (a, b) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
        at = _plan((x0, y0), depth, width, sec["d"] / 2 + a * g["s_along_d"] / 2, b * g["s_across"] / 2)
        holes.append({"at": [at[0], at[1], _r(z0)], "d": g["hole"]})
        washers.append({"id": f"{base['joint']}-PW{i + 1}", "kind": "plate_washer", **common,
                        "profile": f"PL{g['washer_t']:g}x{g['washer']:g}", "t": g["washer_t"], "length": g["washer"],
                        "width": g["washer"], "centre": [at[0], at[1], _r(z0 + g["washer_t"] / 2)],
                        "length_dir": [depth[0], depth[1], 0.0], "width_dir": [width[0], width[1], 0.0],
                        "hole": None, "material": base.get("plate_grade"), "loose": True, "field_weld": True,
                        "flags": flags + ["plate washer hole BLANK (no N9 value)"]})
        rows.append({"id": f"{base['joint']}-WW{i + 1}", "kind": "weld", "between": [washers[-1]["id"], plate_id],
                     "type": "fillet", "leg": None, "site": True, "status": "NOT DESIGNED",
                     "note": "plate washer LOOSE, FIELD WELDED to the base plate after the rods are set (user 2026-12-08); weld size BLANK (no N9 value)"})
    plate = {"id": plate_id, "kind": "base_plate", **common, "profile": f"PL{t:g}x{g['B']:g}", "t": t, "length": g["N"],
             "width": g["B"], "centre": [centre[0], centre[1], _r(z0 - t / 2)],
             "length_dir": [depth[0], depth[1], 0.0], "width_dir": [width[0], width[1], 0.0], "holes": holes,
             "rod": dict(base["rod"]), "rods_from": g.get("rods_from", "the spacing rule"), "material": base.get("plate_grade"),
             "flags": flags}
    if weld:
        rows.insert(0, {"id": f"{base['joint']}-W1", "kind": "weld", "between": [host, plate_id], "type": "double fillet",
                        "leg": weld.get("leg"), "length": (weld.get("lengths") or {}).get("total"),
                        "lengths": dict(weld.get("lengths") or {}), "faces": weld.get("pattern"), "site": False,
                        "status": weld.get("status")})
    return [plate] + washers, rows


def column_parts(out: dict, bases_result: dict, welds_result: dict | None = None, endplates_result: dict | None = None) -> dict:
    """The column part list of a building: every column base's parts and weld rows, every frame column's knee parts
    (with an end plate result), and what is NOT MODELLED (why)."""
    mem = {m["id"]: m for m in out["members"] if m.get("id")}
    wby = {w["joint"]: w for w in (welds_result or {}).get("bases", [])}
    parts, welds, not_modelled = [], [], []
    for base in bases_result.get("bases", []):
        m = mem.get(base["member"])
        if m is None or not base.get("geometry") or base.get("t") is None or not base["geometry"].get("fits", True):
            not_modelled.append({"what": "base plate", "host_id": base.get("member"), "joint": base.get("joint"),
                                 "why": "no designed plate in the base result: " + "; ".join(base.get("missing") or ["no geometry"])})
            continue
        p, w = base_parts(base, m, wby.get(base["joint"]))
        parts += p
        welds += w
        if not wby.get(base["joint"]):
            not_modelled.append({"what": "column-to-base-plate weld", "host_id": m["id"], "joint": base["joint"],
                                 "why": "no welds result given"})
        not_modelled.append({"what": "anchor rods", "host_id": m["id"], "joint": base["joint"],
                             "why": "D6: no rod length (no pedestal: the embedment is NOT EVALUATED, N13)"})
    kby = {k["joint"]: k for k in (endplates_result or {}).get("joints", []) if k.get("type") == "knee"}
    slope = float(out["input"]["roof_slope"])
    holes, bolts, tops, rafters = [], [], [], []
    for m in out["members"]:
        if m.get("role") != "column":
            continue
        jid = f"F{m.get('frame_line')}-K{m.get('side')}"
        k = kby.get(jid)
        raf = mem.get(f"F{m.get('frame_line')}-R{m.get('side')}")
        if k is None or raf is None or k.get("status") != "DESIGNED" or "column_side" not in k:
            not_modelled.append({"what": "knee column parts (extension, caps, stiffeners, diagonal, holes, bolts)",
                                 "host_id": m["id"], "joint": jid,
                                 "why": "no end plate result given" if endplates_result is None else
                                        f"the knee {jid} has no DESIGNED end plate result"})
            continue
        kp = knee_parts(m, raf, k, slope)
        parts += kp["parts"]
        welds += kp["welds"]
        holes += kp["holes"]
        bolts += kp["bolts"]
        tops.append(kp["column_top"])
        rafters.append(kp["rafter"])
        welds += end_plate_weld_rows(k, f"{jid}-EP", raf["id"])   # 2026-12-23: the knee end plate's own welds (were missing)
    rj = rafter_joint_parts(out, endplates_result) if endplates_result is not None else None
    if rj is not None:                                     # F2 batch 2 (2): ridge / splice end plates, option (a)
        parts += rj["plates"]
        welds += rj["welds"]
        holes += rj["holes"]
        bolts += rj["bolts"]
        not_modelled += rj["not_modelled"]
    counts: dict[str, int] = {}
    for p in parts:
        counts[p["kind"]] = counts.get(p["kind"], 0) + 1
    counts["anchor_hole"] = sum(len(p.get("holes", [])) for p in parts)
    counts["knee_hole"] = sum(1 for h in holes if h.get("kind") == "knee_hole")
    if rj is not None:
        counts["end_plate_hole"] = sum(1 for h in holes if h.get("kind") == "end_plate_hole")
    counts["bolt"] = len(bolts)
    counts["weld"] = len(welds)
    return {"banner": BANNER, "designed": False, "parts": parts, "welds": welds, "holes": holes, "bolts": bolts,
            "column_tops": tops, "rafter_details": rafters, "rafter_trims": rj["trims"] if rj else [], "not_modelled": not_modelled,
            "counts": counts, "verified": dict(VERIFIED)}


# ---- knee column parts (F2 step 1, user 2026-12-06: K1 (a) stepped top, K2 (b) tilted end plate 655, option A) --------
#: N10 (user 2026-12-03, APPROVED lengths, VERIFIED False until the catalogue): ISO 7089 washer t, ISO 4032 nut m, pitch
N10 = {24.0: {"washer_t": 4.0, "nut_m": 21.5, "pitch": 3.0},
       # M12 (coordinator's pick for the user, 2026-12-23: the flange-brace bolts by the N10 rule): ISO 7089 h 2.5, ISO 4032
       # m 10.8, coarse pitch 1.75 (standard tables, VERIFIED False until the catalogue)
       12.0: {"washer_t": 2.5, "nut_m": 10.8, "pitch": 1.75},
       # M16 (2026-12-23, the wind-column tops, the same rule): ISO 7089 h 3, ISO 4032 m 14.8, pitch 2 (VERIFIED False)
       16.0: {"washer_t": 3.0, "nut_m": 14.8, "pitch": 2.0},
       # M20 (2026-12-23, the end-rafter splice, the same rule): ISO 7089 h 3, ISO 4032 m 18, pitch 2.5 (VERIFIED False)
       20.0: {"washer_t": 3.0, "nut_m": 18.0, "pitch": 2.5}}
STEP_Q = 100.0           # user 2026-12-06: the column top steps at q = 100 from the outer flange face (eave strut clear)
INNER_CAP_T = 12.0       # user 2026-12-06: inner cap PL12, NOT DESIGNED
CAP_WELD = 5.0           # user 2026-12-06: cap welds 5 mm fillet all round
CAP_WELD_MARK = "J2.4 MINIMUM, NOT DESIGNED"
CLIP = 20.0              # user 2026-12-06: stiffener corner clip
RHO = 7850e-9            # kg / mm3, as builtup.js


def _up5(v: float) -> float:
    return math.ceil(v / 5.0 - 1e-9) * 5.0


def bolt_length(grip: float, db: float) -> float | None:
    """N10 (user 2026-12-03): L = grip + one ISO 7089 washer + ISO 4032 nut + 2 threads, rounded up to 5. VERIFIED False
    until the washer / nut sizes are confirmed from a catalogue. None for a size without N10 values."""
    n = N10.get(float(db))
    return None if n is None else _up5(grip + n["washer_t"] + n["nut_m"] + 2 * n["pitch"])


class ColumnPlane:
    """A frame column in its frame plane: q = distance from the column line (outer flange face) into the building, along
    depth_frame()'s depth; z up. The flanges follow the app's drawing (app/manafe3/builtup.js segmentPlates): a flange's
    mid-line runs from the segment start to the end cut; the end face is x = end + k q (k = the roof slope here)."""

    def __init__(self, m: dict, slope: float):
        sec = m["section"]
        segs = sec["segments"]
        s = segs[-1]
        self.m, self.slope = m, float(slope)
        self.z0, self.eave = float(m["start"][2]), float(m["end"][2])
        self.x1 = sum(float(g["length"]) for g in segs)
        self.x0 = self.x1 - float(s["length"])
        self.ks = float(sec.get("cut_start", 0.0)) if len(segs) == 1 else 0.0
        self.k = -float(sec.get("cut_end", 0.0))
        self.tt, self.tb, self.tw = float(s["tf_top"]), float(s["tf_bot"]), float(s["tw"])
        self.bf = float(s["bf_top"])
        self.hw0, self.hw1 = float(s["hw_start"]), float(s["hw_end"])
        v0, v1 = self.tt + self.hw0 + self.tb / 2, self.tt + self.hw1 + self.tb / 2
        self.A = (v0, self.z0 + self.x0 - self.ks * v0)     # inner flange mid-line ends (q, z)
        self.C = (v1, self.z0 + self.x1 + self.k * v1)
        dq, dz = self.C[0] - self.A[0], self.C[1] - self.A[1]
        ln = math.hypot(dq, dz)
        self.kq = dq / dz
        self.n = (dz / ln, -dq / ln)                        # unit normal towards +q
        self.d_top = self.tt + self.hw1 + self.tb

    def face_line(self, face: int) -> tuple[float, float]:
        """(a, b) of q = a + b z for the inner flange's outer face (+1, the end plate seat) or inner face (-1)."""
        q0 = self.A[0] + face * self.n[0] * self.tb / 2
        z0 = self.A[1] + face * self.n[1] * self.tb / 2
        return q0 - self.kq * z0, self.kq

    def inner_q(self, z: float, face: int) -> float:
        a, b = self.face_line(face)
        return a + b * z

    def roof(self, q: float) -> float:
        return self.eave + self.slope * q

    def meet(self, face: int, off: float = 0.0) -> tuple[float, float]:
        """Where the inner flange face meets the line z = roof(q) + off."""
        a, b = self.face_line(face)
        q = (a + b * (self.eave + off)) / (1 - b * self.slope)
        return q, self.roof(q) + off


def _line_face(p, d, ab) -> tuple[float, float]:
    """The point of the line p + t d on the line q = a + b z."""
    a, b = ab
    t = (a + b * p[1] - p[0]) / (d[0] - b * d[1])
    return p[0] + t * d[0], p[1] + t * d[1]


class RafterPlane:
    """A frame rafter in the column's frame plane (q, z), its flange lines AS THE APP DRAWS THEM (builtup.js
    segmentPlates: the first segment's flange mid-lines run from the start cut x = ks v to the segment end), so the knee
    parts line up with the drawn haunch (F2 batch 1: the design's hw(x) line from x = 0 lies 3.5 mm off it)."""

    def __init__(self, raf: dict, col: dict, slope: float):
        dep, _ = depth_frame(col)
        x0, y0 = float(col["start"][0]), float(col["start"][1])
        self.S = ((float(raf["start"][0]) - x0) * dep[0] + (float(raf["start"][1]) - y0) * dep[1], float(raf["start"][2]))
        th = math.atan(slope)
        self.r, self.n = (math.cos(th), math.sin(th)), (math.sin(th), -math.cos(th))   # axis; depth (down)
        sec = raf["section"]
        s = sec["segments"][0]
        self.ks = float(sec.get("cut_start", 0.0))
        self.tt, self.tb = float(s["tf_top"]), float(s["tf_bot"])
        self.hw0, self.hw1, self.L1 = float(s["hw_start"]), float(s["hw_end"]), float(s["length"])
        self.last = len(sec["segments"]) == 1
        self.ke = float(sec.get("cut_end", 0.0))

    def P(self, x: float, d: float) -> tuple[float, float]:
        return (self.S[0] + x * self.r[0] + d * self.n[0], self.S[1] + x * self.r[1] + d * self.n[1])

    def bottom_line(self, off: float = 0.0) -> tuple[tuple, tuple]:
        """(point, unit direction) of the bottom flange line at depth tt + hw + tb/2 + off (off -tb/2 inner face, +tb/2
        outer face; offset perpendicular to the flange)."""
        d0, d1 = self.tt + self.hw0 + self.tb / 2, self.tt + self.hw1 + self.tb / 2
        x0 = -self.ks * d0
        x1 = self.L1 + (-self.ke * d1 if self.last else 0.0)
        a, b = self.P(x0, d0), self.P(x1, d1)
        dq, dz = b[0] - a[0], b[1] - a[1]
        ln = math.hypot(dq, dz)
        u = (dq / ln, dz / ln)
        nd = (u[1], -u[0])                                 # perpendicular, pointing down (away from the top flange)
        if nd[0] * self.n[0] + nd[1] * self.n[1] < 0:
            nd = (-nd[0], -nd[1])
        return (a[0] + off * nd[0], a[1] + off * nd[1]), u


def _meet(p, d, lp, ld) -> float:
    """t with p + t d on the line lp + s ld."""
    det = d[0] * -ld[1] - d[1] * -ld[0]
    rx, rz = lp[0] - p[0], lp[1] - p[1]
    return (rx * -ld[1] - rz * -ld[0]) / det


def clear_span(p, d, h, start_lines, end_lines):
    """A plate whose mid-line is p + t d (thickness 2h in the plane) fitted between bounding lines with NO overlap: both
    face lines (p +- h n) clear every start line and every end line. Returns (t0, t1, gap0, gap1): the ends, and the
    largest gap left at each end (the spread of the face contacts), mm."""
    n = (-d[1], d[0])
    faces = [(p[0] + h * n[0], p[1] + h * n[1]), (p[0] - h * n[0], p[1] - h * n[1])]
    ts0 = [_meet(f, d, lp, ld) for f in faces for lp, ld in start_lines]
    ts1 = [_meet(f, d, lp, ld) for f in faces for lp, ld in end_lines]
    t0, t1 = max(ts0), min(ts1)
    return t0, t1, t0 - min(ts0), max(ts1) - t1


def shaped_span(p, d, h, start_lines, end_lines, n_check: int = 40) -> dict:
    """F2 #6 (user 2026-12-08): a plate whose mid-line is p + t d (thickness 2h in the plane) with its ENDS SHAPED through
    the thickness onto the bounding lines, so neither end leaves a gap or overlaps: at a thickness offset u (from the
    mid-plane, along n = (-d1, d0)) the start is max over the start lines and the end min over the end lines. Stored as the
    end at u = -h, 0, +h (exact when a corner of two lines lies on the mid-line, as the diagonal's do, or there is one line).
    Returns t0 / t1 (the ends at u = 0), "start" / "end" = the end's shift along d at u = -h, 0, +h (mm, from the u = 0 end),
    and "residual" = the largest gap or overlap left at each end (checked at n_check + 1 points across the thickness)."""
    n = (-d[1], d[0])
    face = lambda u: (p[0] + u * n[0], p[1] + u * n[1])
    ts = lambda u: max(_meet(face(u), d, lp, ld) for lp, ld in start_lines)
    te = lambda u: min(_meet(face(u), d, lp, ld) for lp, ld in end_lines)
    us = (-h, 0.0, h)
    a, b = [ts(u) for u in us], [te(u) for u in us]
    lin = lambda vals, u: vals[1] + (vals[0] - vals[1]) * (-u / h) if u < 0 else vals[1] + (vals[2] - vals[1]) * (u / h)
    grid = [-h + 2 * h * i / n_check for i in range(n_check + 1)]
    res0 = max(abs(lin(a, u) - ts(u)) for u in grid)
    res1 = max(abs(lin(b, u) - te(u)) for u in grid)
    return {"t0": a[1], "t1": b[1], "start": [a[0] - a[1], 0.0, a[2] - a[1]], "end": [b[0] - b[1], 0.0, b[2] - b[1]],
            "residual": (res0, res1), "n": n}


def column_kg(m: dict, e: float = 0.0, step: float | None = None, drop: float = 0.0) -> float:
    """Gross plate mass of a built-up column as the app weighs it (builtup.js plateWeights: web outline x tw, flanges
    b x t x mid-line length), with the K1 top on the last segment: q >= step raised by e along the end cut, q < step
    lowered by drop. e = drop = 0, step None: the generator's column."""
    sec = m["section"]
    segs = sec["segments"]
    k = -float(sec.get("cut_end", 0.0))
    kg, x = 0.0, 0.0
    for i, s in enumerate(segs):
        L = float(s["length"])
        tt, tb, tw = float(s["tf_top"]), float(s["tf_bot"]), float(s["tw"])
        hw0, hw1 = float(s["hw_start"]), float(s["hw_end"])
        last = i == len(segs) - 1
        ks = float(sec.get("cut_start", 0.0)) if i == 0 else 0.0
        x0 = lambda q: x - ks * q
        x1 = (lambda q: x + L + k * q) if last else (lambda q: x + L)

        def to_top(q0, q1):
            """Length fraction t at which the line (x0(q0), q0) -> (x1(q1), q1) reaches the raised top x1(q) + e."""
            if not (last and e):
                return 1.0
            xa, xb = x0(q0), x1(q1)
            return (x + L + e + k * q0 - xa) / ((xb - xa) - k * (q1 - q0))
        wb0, wb1 = tt + hw0, tt + hw1
        t = to_top(wb0, wb1)
        pin = (x0(wb0) + t * (x1(wb1) - x0(wb0)), wb0 + t * (wb1 - wb0))
        pts = [(x0(tt), tt), (x0(wb0), wb0), pin]
        pts += ([(x1(step) + e, step), (x1(step) - drop, step), (x1(tt) - drop, tt)] if last and step is not None
                else [(x1(tt), tt)])
        area = abs(sum(pts[j][0] * pts[(j + 1) % len(pts)][1] - pts[(j + 1) % len(pts)][0] * pts[j][1]
                       for j in range(len(pts)))) / 2
        top_len = x1(tt / 2) - (drop if last and step is not None else 0.0) - x0(tt / 2)
        v0, v1 = tt + hw0 + tb / 2, tt + hw1 + tb / 2
        bot_len = to_top(v0, v1) * math.hypot(x1(v1) - x0(v0), v1 - v0)
        kg += (area * tw + top_len * float(s["bf_top"]) * tt + bot_len * float(s["bf_bot"]) * tb) * RHO
        x += L
    return kg


def knee_geometry(col: dict, raf: dict, knee: dict, slope: float) -> dict:
    """K1 / K2 set-out of one knee in the column's frame plane (q, z), from the generator geometry and the end plate
    result. Detailing only: the end plate's design values (t, rows, bolts) are the result's, unchanged."""
    cp = ColumnPlane(col, slope)
    th = math.atan(slope)
    rs = raf["section"]["segments"][0]
    d_r = float(rs["hw_start"]) + float(rs["tf_top"]) + float(rs["tf_bot"])
    side = next(iter(knee["sides"].values()))
    rows = side["rows"]
    pf, de = float(rows["pfo"]), float(rows["de"])
    ext = pf + de
    alpha = math.atan(cp.kq)                               # K2: the plate lies on the tapered inner flange
    beta = th + alpha
    T = cp.meet(+1)                                        # the rafter top flange face (roof line) on the seat
    pu = (math.sin(alpha), math.cos(alpha))
    at = lambda s: (T[0] + s * pu[0], T[1] + s * pu[1])
    rp = RafterPlane(raf, col, slope)
    tf_t = float(rs["tf_top"]) / math.cos(beta)
    s_of = lambda off: _meet(T, pu, *rp.bottom_line(off))  # where the drawn bottom flange (a face) meets the seat
    s_bo, s_bi = s_of(rp.tb / 2), s_of(-rp.tb / 2)         # outer face, inner face (negative: below T)
    d_plane, tf_b = -s_bo, s_bi - s_bo
    length = _up5(d_plane + 2 * ext)                       # user 2026-12-06: 655 for detailing
    top = at(ext)
    z_top_in = _up5(top[1])                                # K1: column top at the inner face = the plate top, up 5
    e = z_top_in - cp.roof(cp.d_top)
    old_bottom = T[1] - (d_r / math.cos(th) + ext)         # the plumb plate of the design geometry
    return {"cp": cp, "theta": th, "alpha": alpha, "T": T, "pu": pu, "d_plane": d_plane,
            "plate": {"length": length, "width": float(side["bp"]), "t": float(knee["t"]), "top": top,
                      "bottom": at(ext - length), "ext_top": ext, "ext_bottom": length - ext - d_plane},
            "row_s": [pf, -tf_t - pf, s_bi + pf, s_bo - pf], "gauge": float(side["g"]), "rafter_plane": rp,
            "z_top_in": z_top_in, "extension": e, "cut_old": slope, "cut_new": math.tan(beta),
            "gap_old": T[0] - cp.inner_q(old_bottom, +1), "old_bottom_z": old_bottom}


def knee_parts(col: dict, raf: dict, knee: dict, slope: float) -> dict:
    """The column's knee parts (K1 inner extension + stepped top, both caps, stiffeners, diagonal, holes, bolts) and the
    rafter's K2 detail. Sizes come from the end plate result (column_side); positions from knee_geometry()."""
    g = knee_geometry(col, raf, knee, slope)
    cp, th = g["cp"], g["theta"]
    c, s_ = math.cos(th), math.sin(th)
    dep, wid = depth_frame(col)
    x0, y0 = float(col["start"][0]), float(col["start"][1])
    P = lambda q, z, w=0.0: [_r(x0 + q * dep[0] + w * wid[0]), _r(y0 + q * dep[1] + w * wid[1]), _r(z)]
    D = lambda dq, dz: [_r(dq * dep[0]), _r(dq * dep[1]), _r(dz)]
    W = [_r(wid[0]), _r(wid[1]), 0.0]
    cs = knee["column_side"]
    ts = cs["transverse_stiffeners"]
    t_st, bs = float(ts["t"]), float(ts["bs"])
    leg_f, leg_w = float(ts["weld"]["to_flange"]["leg"]), float(ts["weld"]["to_web"]["leg"])
    st_status = ts["weld"].get("status", "DESIGNED")
    tf_raf = float(raf["section"]["segments"][0]["tf_top"])
    host, jid = col["id"], knee["joint"]
    flags = ["NOT FOR ISSUE", "detailing geometry (user 2026-12-06): the analysis and design values are unchanged"]
    common = {"host_id": host, "joint": jid, "designed": False, "not_for_issue": True, "material": col.get("material")}
    parts, welds = [], []
    up = (c, s_)                                           # along the roof slope (q, z)

    def plate(pid, kind, t, length, width, centre, ldir, extra=None, status="NOT DESIGNED"):
        p = {"id": pid, "kind": kind, **common, "status": status, "profile": f"PL{t:g}x{width:g}", "t": t,
             "length": _r(length), "width": width, "centre": centre, "length_dir": ldir, "width_dir": W,
             "flags": list(flags)}
        p.update(extra or {})
        parts.append(p)
        return p

    def weld(wid_, between, leg, length, note, status="NOT DESIGNED", wtype="fillet"):
        welds.append({"id": wid_, "kind": "weld", "between": between, "type": wtype, "leg": leg,
                      "length": None if length is None else _r(length), "site": False, "status": status, "note": note})

    def shape(sh, clip_ends, web_side):
        """F2 #6: the shaped plate for the app: thickness direction (world), the end shifts along length_dir at the faces
        (-t/2, 0, +t/2 along thickness_dir), the 20 mm corner clips (user 2026-12-06) at clip_ends on the web side
        (web_side: +1 / -1 along width_dir)."""
        return {"thickness_dir": D(*sh["n"]), "ends": {"start": [_r(x) for x in sh["start"]], "end": [_r(x) for x in sh["end"]]},
                "clip": CLIP, "clip_ends": clip_ends, "web_side": web_side}

    # K1: the column top (the column itself; reported, not a separate part)
    e, step = g["extension"], STEP_Q
    drop = t_st / c
    top = {"host_id": host, "joint": jid, "step_q": step, "extension": _r(e), "z_top_inner_face": g["z_top_in"],
           "outer_drop": _r(drop), "z_top_outer_face": _r(cp.eave - drop),
           "inner_face_length": [_r(cp.roof(cp.d_top) - cp.z0), _r(g["z_top_in"] - cp.z0)],
           "outer_face_length": [_r(cp.eave - cp.z0), _r(cp.eave - drop - cp.z0)],
           "kg": [round(column_kg(col), 2), round(column_kg(col, e, step, drop), 2)],
           "web_depth_top": [_r(cp.hw1), _r(cp.hw1 + (cp.hw1 - cp.hw0) / (cp.C[1] - cp.A[1]) * e)],
           "note": "K1 (a): web + inner flange raised from q = 100 to the inner face, the taper continued (one plane for "
                   "the end plate); q 0 - 100 cut below the roof line by the outer cap (the eave strut sits on it)"}
    # inner cap PL12 over the extension
    qi = cp.meet(+1, e)[0]
    Li = (qi - step) / c
    qm = (qi + step) / 2
    ic = plate(f"{jid}-CAPI", "cap_plate", INNER_CAP_T, Li, cp.bf,
               P(qm, cp.roof(qm) + e + INNER_CAP_T / 2 / c), D(*up), {"cap": "inner"})
    weld(f"{jid}-WCI", [ic["id"], host], CAP_WELD, 2 * Li + 2 * cp.bf, f"inner cap all round: {CAP_WELD_MARK}")
    # outer cap = the outer end of the top stiffener (option A): t of the stiffener, top on the roof line
    oc = plate(f"{jid}-CAPO", "cap_plate", t_st, step / c, cp.bf, P(step / 2, cp.roof(step / 2) - t_st / 2 / c), D(*up),
               {"cap": "outer", "note": "option A (user 2026-12-06): the outer cap is the outer end of the top stiffener "
                                         "and takes its thickness; the eave strut bears on it"})
    weld(f"{jid}-WCO", [oc["id"], host], max(CAP_WELD, leg_f), 2 * step / c + 2 * cp.bf,
         f"outer cap all round: {CAP_WELD_MARK}; leg = max(5, the top stiffener's designed flange weld {leg_f:g}) "
         "because the cap is the stiffener's outer end (Claude's reading, VERIFIED False)")
    # top stiffener pair: one plane with the outer cap, top flush with the rafter top flange face (the roof line)
    a_ii, b_ii = cp.face_line(-1)
    inner_ii = ((a_ii, 0.0), (b_ii, 1.0))                  # the inner flange's inner face (q = a + b z)
    outer_ii = ((cp.tt, 0.0), (0.0, 1.0))                  # the outer flange's inner face
    pm = (step, cp.roof(step) - t_st / 2 / c)              # the top pair's mid-plane at the step (its square start end)
    _, _, _, g1 = clear_span(pm, up, t_st / 2, [(pm, (-s_, c))], [inner_ii])   # the square end's gap (batch 1), for the record
    sh = shaped_span(pm, up, t_st / 2, [(pm, (-s_, c))], [inner_ii])           # F2 #6: the end shaped onto the flange face
    Lt = sh["t1"] - sh["t0"]
    qt, zt = pm[0] + (sh["t0"] + sh["t1"]) / 2 * c, pm[1] + (sh["t0"] + sh["t1"]) / 2 * s_
    off = cp.tw / 2 + bs / 2
    for k, w in enumerate((-off, off)):
        p = plate(f"{jid}-STT{k + 1}", "stiffener", t_st, Lt, bs, P(qt, zt, w), D(*up),
                  {"level": "top", "clip": CLIP, "offset_from_flange_centre": _r(t_st / 2 - tf_raf / 2),
                   "shape": shape(sh, ["end"], 1 if w < 0 else -1), "end_gaps": [_r(x) for x in sh["residual"]], "square_end_gap": _r(g1),
                   "note": "top flush with the rafter top flange face (option A): its centre is "
                           f"{t_st / 2 - tf_raf / 2:g} mm below the flange centreline (Claude's judgement, VERIFIED False)"},
                  status=st_status)
        weld(f"{jid}-WTF{k + 1}", [p["id"], host], leg_f, bs - CLIP, "top stiffener to the inner flange (designed leg)", st_status)
        weld(f"{jid}-WTW{k + 1}", [p["id"], host], leg_w, Lt - CLIP, "top stiffener to the web (designed leg)", st_status)
        weld(f"{jid}-WTC{k + 1}", [p["id"], oc["id"]], None, bs, "top stiffener to the outer cap at the step: BLANK, NOT DESIGNED")
    # bottom stiffener pair: in line with and parallel to the rafter's bottom flange (user 2026-12-06)
    p0, d = g["rafter_plane"].bottom_line(0.0)             # the drawn bottom flange's mid-line
    _, _, gb0, gb1 = clear_span(p0, d, t_st / 2, [outer_ii], [inner_ii])     # the square ends' gaps (batch 1), for the record
    sb = shaped_span(p0, d, t_st / 2, [outer_ii], [inner_ii])                # F2 #6: both ends shaped onto the flange faces
    tb0, tb1 = sb["t0"], sb["t1"]
    Lb = tb1 - tb0
    mid = (p0[0] + (tb0 + tb1) / 2 * d[0], p0[1] + (tb0 + tb1) / 2 * d[1])
    bottom_angle = math.degrees(math.atan2(d[1], d[0]))
    for k, w in enumerate((-off, off)):
        p = plate(f"{jid}-STB{k + 1}", "stiffener", t_st, Lb, bs, P(mid[0], mid[1], w), D(*d),
                  {"level": "bottom", "clip": CLIP, "angle_deg": _r(bottom_angle), "shape": shape(sb, ["start", "end"], 1 if w < 0 else -1),
                   "end_gaps": [_r(x) for x in sb["residual"]], "square_end_gaps": [_r(gb0), _r(gb1)],
                   "note": "in line with and parallel to the rafter's bottom flange AS THE APP DRAWS IT (user 2026-12-08, option (a)); "
                           "not 1:10 (the haunch web tapers); both ends shaped onto the flange faces (F2 #6)"}, status=st_status)
        weld(f"{jid}-WBF{k + 1}", [p["id"], host], leg_f, 2 * (bs - CLIP), "bottom stiffener to both flanges (designed leg)", st_status)
        weld(f"{jid}-WBW{k + 1}", [p["id"], host], leg_w, Lb - 2 * CLIP, "bottom stiffener to the web (designed leg)", st_status)
    # panel-zone diagonal pair (where the result has one): the outer-top corner to the inner-bottom corner
    diag = (cs.get("panel_zone") or {}).get("diagonal_stiffener")
    dg = None
    if diag:
        c1 = (cp.tt, cp.roof(cp.tt) - t_st / c)            # outer flange inner face x the outer cap's underside
        nup = (-d[1], d[0])                                # normal to the bottom stiffener, upwards
        p_top = (p0[0] + t_st / 2 * nup[0], p0[1] + t_st / 2 * nup[1])
        c2 = _line_face(p_top, d, cp.face_line(-1))        # inner flange inner face x the bottom stiffener's top
        ang = math.degrees(math.atan2(c1[1] - c2[1], c2[0] - c1[0]))
        dt, dbs = float(diag["t"]), float(diag["pair_bs"])
        L0 = math.hypot(c2[0] - c1[0], c2[1] - c1[1])
        dd = ((c2[0] - c1[0]) / L0, (c2[1] - c1[1]) / L0)
        cap_under = ((0.0, cp.eave - t_st / c), (c, s_))
        stb_top = (p_top, d)
        _, _, gd0, gd1 = clear_span(c1, dd, dt / 2, [outer_ii, cap_under], [inner_ii, stb_top])   # square ends (batch 1)
        sd = shaped_span(c1, dd, dt / 2, [outer_ii, cap_under], [inner_ii, stb_top])   # F2 #6: each end shaped into its corner
        td0, td1 = sd["t0"], sd["t1"]
        Ld = td1 - td0
        c1, c2 = (c1[0] + td0 * dd[0], c1[1] + td0 * dd[1]), (c1[0] + td1 * dd[0], c1[1] + td1 * dd[1])
        dleg_e, dleg_w = float(diag["weld"]["ends"]["leg"]), float(diag["weld"]["web"]["leg"])
        for k, w in enumerate((-(cp.tw / 2 + dbs / 2), cp.tw / 2 + dbs / 2)):
            p = plate(f"{jid}-DG{k + 1}", "diagonal_stiffener", dt, Ld, dbs,
                      P((c1[0] + c2[0]) / 2, (c1[1] + c2[1]) / 2, w), D(*dd),
                      {"corners": [P(*c1), P(*c2)], "angle_deg": _r(ang), "cos_theta_detailed": _r(math.cos(math.radians(ang))),
                       "cos_theta_design": diag.get("cos_theta"), "shape": shape(sd, ["start", "end"], 1 if w < 0 else -1),
                       "end_gaps": [_r(x) for x in sd["residual"]], "square_end_gaps": [_r(gd0), _r(gd1)],
                       "note": "corner to corner; each end shaped into its corner through the thickness (F2 #6)"},
                      status=diag["weld"].get("status", "DESIGNED"))
            weld(f"{jid}-WDE{k + 1}", [p["id"], host], dleg_e, 2 * dbs, "diagonal ends (designed leg)", diag["weld"].get("status", "DESIGNED"))
            weld(f"{jid}-WDW{k + 1}", [p["id"], host], dleg_w, Ld, "diagonal to the web (designed leg)", diag["weld"].get("status", "DESIGNED"))
        dg = {"angle_deg": _r(ang), "length": _r(Ld)}
    # holes in the column inner flange on the tilted plate's rows, and the bolts (column assembly, user 2026-12-06)
    bolt = knee["bolt"]
    nrm = (-math.cos(g["alpha"]), math.sin(g["alpha"]))
    holes, bolts = [], []
    L_b = bolt_length(g["plate"]["t"] + cp.tb, bolt["d"])
    for i, sr in enumerate(g["row_s"]):
        q, z = g["T"][0] + sr * g["pu"][0], g["T"][1] + sr * g["pu"][1]
        for j, w in enumerate((-g["gauge"] / 2, g["gauge"] / 2)):
            holes.append({"id": f"{jid}-H{i + 1}{j + 1}", "kind": "knee_hole", "host_id": host, "joint": jid,
                          "at": P(q, z, w), "axis": D(*nrm), "d": bolt["hole"], "through": cp.tb, "row": i + 1})
            bolts.append({"id": f"{jid}-B{i + 1}{j + 1}", "kind": "bolt", "host_id": host, "joint": jid, "assembly": "column",
                          "label": f"{bolt['label']} {bolt['grade']} x {L_b:g}" if L_b else None, "d": bolt["d"],
                          "grade": bolt["grade"], "length": L_b, "at": P(q, z, w), "axis": D(*nrm),
                          "nut": "ISO 4032", "washer": "one ISO 7089 under the nut", "standard": "ISO 4014 / 4017",
                          "grip": g["plate"]["t"] + cp.tb, "flags": ["N10 lengths VERIFIED False until the catalogue",
                                                                       "hole 27 (J3.3M) VERIFIED False"]})
    pl = g["plate"]
    rp = g["rafter_plane"]
    nseat = (math.cos(g["alpha"]), -math.sin(g["alpha"]))  # the seat's normal, into the rafter
    P0 = (g["T"][0] + pl["t"] * nseat[0], g["T"][1] + pl["t"] * nseat[1])
    xr = (P0[0] - rp.S[0]) * rp.r[0] + (P0[1] - rp.S[1]) * rp.r[1]
    dr = (P0[0] - rp.S[0]) * rp.n[0] + (P0[1] - rp.S[1]) * rp.n[1]
    trim = xr + g["cut_new"] * dr                          # the rafter's new start face x = trim - k d (k = the new cut)
    rafter = {"host_id": raf["id"], "joint": jid, "assembly": "rafter (user 2026-12-06)",
              "end_cut": [_r(g["cut_old"]), round(g["cut_new"], 6)], "plate_angle_deg": round(math.degrees(g["alpha"]), 4),
              "end_plate": {"profile": f"PL{pl['t']:g}x{pl['width']:g}", "length": pl["length"], "t": pl["t"],
                            "width": pl["width"], "top": P(*pl["top"]), "bottom": P(*pl["bottom"]),
                            "ext_top": _r(pl["ext_top"]), "ext_bottom": _r(pl["ext_bottom"])},
              "depth_in_plate_plane": _r(g["d_plane"]), "gap": [_r(g["gap_old"]), 0.0],
              "trim_start": {"a": _r(trim), "k": round(g["cut_new"], 6),
                             "note": "the rafter steel stops at the end plate: start face x = a - k d (rafter axes, d down)"},
              "note": "K2 (b): the end plate lies on the tapered inner flange; detailing only, design values unchanged"}
    return {"parts": parts, "welds": welds, "holes": holes, "bolts": bolts, "column_top": top, "rafter": rafter,
            "diagonal": dg, "geometry": g}


def apply_knee_detail(out: dict, lst: dict) -> dict:
    """A copy of the generator output whose frame columns and rafters carry the K1 / K2 detailing (member["detail"]).
    The analysis and Design never read it (engine/tests/test_parts.py proves the Design result is byte-identical)."""
    import copy
    o = copy.deepcopy(out)
    tops = {t["host_id"]: t for t in lst.get("column_tops", [])}
    rafs = {r["host_id"]: r for r in lst.get("rafter_details", [])}
    for m in o["members"]:
        if m.get("id") in tops:
            t = tops[m["id"]]
            m["detail"] = {"top_step_q": t["step_q"], "top_extension": t["extension"], "top_outer_drop": t["outer_drop"]}
        elif m.get("id") in rafs:
            r = rafs[m["id"]]
            m["detail"] = {"cut_start": r["end_cut"][1], "end_plate_length": r["end_plate"]["length"]}
    return o


#: the upstream baseplate connection's numeric / text parameters the app takes from a base result (F2 step 2)
APP_BASE_KEYS = ("length", "width", "tp", "rodD", "hole", "sx", "sy", "grade", "plateGrade", "washers", "washerSize", "washerT")


def base_connections(bases_result: dict, welds_result: dict | None = None) -> list[dict]:
    """F2 step 2 (decision 2a): per column base, the parameters of the app's OWN baseplate connection (DetailCraft's
    buildBasePlate draws the plate, its holes and the plate washers), from the base result's app_params; weld = the base
    weld's designed leg. A base with no app_params (not designed) is left out (the part list says NOT MODELLED)."""
    legs = {w["joint"]: w.get("leg") for w in (welds_result or {}).get("bases", [])}
    rows = []
    for b in bases_result.get("bases", []):
        ap = b.get("app_params")
        if not ap:
            continue
        params = {k: ap[k] for k in APP_BASE_KEYS if ap.get(k) is not None}
        if legs.get(b["joint"]) is not None:
            params["weld"] = float(legs[b["joint"]])
        rows.append({"joint": b["joint"], "host_id": b["member"], "status": b.get("status"), "params": params})
    return rows


def member_weld_rows(out: dict, welds_result: dict) -> list[dict]:
    """F2 (weld rows, 2026-12-23): the DESIGNED flange-to-web welds of every built-up member (building_welds flange_web) as
    rows for the drawings: the body weld per segment (a one-sided continuous fillet, both flanges) and the end zones where
    the weld runs on both sides. `length` is what the designed layout measures along the member line, both flanges; an end
    zone counts only the SECOND side it adds, so body + zones is the whole weld. A member with no DESIGNED weld gets a row with a
    blank leg, never a value. Lengths are along the member line (the tapered flange is longer by its slope: NOT counted)."""
    mem = {m["id"]: m for m in out["members"] if m.get("id")}
    rows = []
    for r in welds_result.get("flange_web", []):
        m = mem.get(r["member"])
        if m is None:
            continue
        for sg in r.get("segments") or [{"segment": 1, "status": r.get("status")}]:
            w, seg = sg.get("weld") or {}, m["section"]["segments"][int(sg["segment"]) - 1]
            ok = sg.get("status") == "DESIGNED" and w.get("ok") and w.get("leg")
            two = ok and str(w.get("sides", "")).startswith("both")
            rows.append({"id": f"{r['member']}-FW{sg['segment']}", "kind": "weld", "host_id": r["member"], "segment": int(sg["segment"]),
                         "type": w.get("type", "fillet"), "leg": w["leg"] if ok else None, "sides": 2 if two else 1,
                         "length": _r(float(seg["length"]) * 2 * (2 if two else 1)), "site": False,
                         "status": "DESIGNED" if ok else "NOT DESIGNED", "what": "flange_web",
                         "note": f"web to both flanges, {w.get('sides') or 'size BLANK'}"})
            if two:                                        # the whole weld already runs on both sides
                continue
            for k, z in enumerate(r.get("end_zones", []) if sg["segment"] == 1 else []):
                zw = z.get("weld") or {}
                zok = bool(zw.get("ok") and zw.get("leg"))
                rows.append({"id": f"{r['member']}-FZ{k + 1}", "kind": "weld", "host_id": r["member"], "segment": 1, "joint": z["joint"],
                             "type": zw.get("type", "fillet"), "leg": zw["leg"] if zok else None, "sides": 1,
                             "from": z["from"], "to": z["to"], "length": _r((z["to"] - z["from"]) * 2), "site": False,
                             "status": "DESIGNED" if zok else "NOT DESIGNED", "what": "flange_web_zone",
                             "note": f"end zone {z['from']:g} to {z['to']:g} at {z['joint']}: web to both flanges, the second side"})
    return rows


def cleat_weld_rows(out: dict, cleats_result: dict) -> list[dict]:
    """F2 (weld rows): every cleat's weld to its frame flange, one leg per cleat type (building_cleats weld_legs, after the
    flange-brace force: stability_braces "cleats"). `cleat` = the index in out["cleats"]. A cleat that is not DESIGNED, or FAILS, is
    said so; a cleat with no result has a blank leg. Length = 2 x the cleat's width (a fillet on both faces)."""
    legs = (cleats_result.get("detail") or {}).get("weld_legs") or {}
    by = {x["joint"]: x for x in cleats_result.get("cleats", [])}
    rows = []
    for i, c in enumerate(out["cleats"]):
        x = by.get(f"CL{i + 1}") or {}
        evaluated = x.get("status") not in (None, "NOT EVALUATED")
        leg = legs.get(c["profile"]) if evaluated else None
        width = float(c["profile"].split("x")[1])
        rows.append({"id": f"CL{i + 1}-W", "kind": "weld", "cleat": i, "host_id": c.get("host_id"), "type": "double fillet", "leg": leg,
                     "length": _r(2 * width), "site": False, "what": "cleat",
                     "status": x.get("status", "NOT DESIGNED") if leg else "NOT DESIGNED",
                     "note": "cleat to the flange, both faces" + ("" if leg else ": size BLANK, " + "; ".join(x.get("missing") or ["no cleat result"]))})
    return rows


def fit_cleats(b, li, out: dict, an: dict) -> tuple:
    """Item 32 (2026-12-24): the cleats checked with the flange-brace forces; where a PL8 cleat fails only in its weld metal, it
    becomes PL10 (cleats.cleat_fixes) and the building is generated again. Returns (b, out); no failure: the same two."""
    from engine.connections.cleats import cleat_fixes
    from engine.connections.joints import joint_list
    from engine.connections.stability_braces import building_stability_braces
    from engine.peb.building import peb_building
    fixes = cleat_fixes(out, building_stability_braces({"joints": joint_list(b, out)}, out, an, li, b=b)["cleats"])
    if not fixes:
        return b, out
    b2 = dataclasses.replace(b, cleat_sizes={**(b.cleat_sizes or {}), **fixes})
    return b2, peb_building(b2)


def cleat_size_rows(b, out: dict) -> list[dict]:
    """Every cleat with a given size (item 32), with the plate the generator puts there without it: what the app swaps and restores."""
    from engine.peb.building import peb_building
    if not b.cleat_sizes:
        return []
    old = peb_building(dataclasses.replace(b, cleat_sizes=None))["cleats"]
    pick = lambda c: {k: c[k] for k in ("profile", "start", "end")}
    return [{"cleat": i, "key": f"{c['line']}@{c['frame'] + 1}", "host_id": c.get("host_id"), "from": pick(old[i]), "to": pick(c)}
            for i, c in enumerate(out["cleats"]) if c.get("frame") is not None and c["profile"] != old[i]["profile"]]


def building_connection_parts(b0, li) -> dict:
    """POST /peb/connections: the generator, the analysis and the connection results run in turn, then the part list
    (column_parts, with the knee detail) and the base connections for the app. Nothing is stored. NOT FOR ISSUE."""
    from engine.analysis.building_analysis import analyse_building
    from engine.connections.baseplates import BaseSettings, building_bases
    from engine.connections.eave_transfer import building_eave_transfer
    from engine.connections.endplates import building_endplates
    from engine.connections.joints import building_joints
    from engine.connections.stability_braces import building_stability_braces
    from engine.connections.welds import building_welds
    from engine.peb.building import peb_building, resolve
    b, _ = resolve(b0)
    out = peb_building(b)
    an = analyse_building(b, li)
    b, out = fit_cleats(b, li, out, an)          # item 32: before the joints, so every result sees the same cleats
    jr = building_joints(b0, li, analysis=an, out=out)
    bs = building_bases(jr, out, BaseSettings(), analysis=an)
    wr = building_welds(jr, out, an, bs, base_settings=BaseSettings(), li=li)
    ep = building_endplates(jr, out)
    lst = column_parts(out, bs, wr, ep)
    braces = building_stability_braces(jr, out, an, li, b=b)
    res = complete_parts(lst, out, bs, wr, building_eave_transfer(b, jr, out, an, ep), braces["cleats"])
    res["cleat_sizes"] = cleat_size_rows(b, out)
    return res


def complete_parts(lst: dict, out: dict, bases_result: dict, welds_result: dict, eave_result: dict, cleats_result: dict) -> dict:
    """The rest of the answer, on column_parts' list: the wind-column tops (wc_top.py), the base connections for the app and the
    weld rows of the built-up members and the cleats."""
    from engine.connections.wc_top import wind_column_tops
    from engine.connections.post_top import post_tops
    wt, pt = wind_column_tops(out, eave_result, lst["parts"]), post_tops(out, eave_result)
    lst["parts"] = lst["parts"] + wt["plates"]
    for k in ("welds", "holes", "bolts", "not_modelled"):
        lst[k] = lst[k] + wt[k] + pt[k]
    lst["wc_tops"] = {"columns": wt["columns"], "joints": wt["joints"], **({"posts": pt["posts"]} if pt["posts"] else {})}   # posts: item 14, end-rafter walls
    for p in wt["plates"]:
        lst["counts"][p["kind"]] = lst["counts"].get(p["kind"], 0) + 1
    lst["counts"].update(bolt=len(lst["bolts"]), weld=len(lst["welds"]), wc_top_hole=sum(1 for h in wt["holes"] if h["kind"] == "wc_top_hole"))
    lst["base_connections"] = base_connections(bases_result, welds_result)
    lst["y_shift"] = out.get("y_shift", 0.0)
    lst["member_welds"] = member_weld_rows(out, welds_result)
    lst["cleat_welds"] = cleat_weld_rows(out, cleats_result)
    return lst


# ---- ridge and splice end plates (F2 batch 2 item (2), option (a), user 2026-12-16) -------------------------------------
#: option (a): the plate is flush at the top and runs to the engine's designed 4E extension below the bottom flange; its
#: length = (depth in the plate's plane + that extension), rounded up to 5 (building1: splice 320 + 76 = 396 -> 400; ridge
#: 321.6 + 1.8 (the plumb plate's top at the apex) + 76 -> 400). No design value changes: the rows are the design's h rows.
RAFTER_EP_OPTION = "(a) flush top + the designed 4E extension below (user 2026-12-16)"


def _field_splices(raf: dict) -> list[float]:
    """x (along the member line from its start) of each FIELD joint between segments (a 'shop' joint is welded)."""
    xs, x = [], 0.0
    segs = raf["section"]["segments"]
    for i, s in enumerate(segs[:-1]):
        x += float(s["length"])
        if segs[i + 1].get("joint") != "shop":
            xs.append(x)
    return xs


def end_plate_weld_rows(joint: dict, pid: str, host: str) -> list[dict]:
    """The designed welds of one end plate to its rafter (knee, ridge, splice), from the end plate result: both flanges, the web's
    tension-bolt zones, and the web between them (its shear weld: a double fillet counts both sides, a groove weld one length)."""
    wf, ww = joint["welds"]["flanges"], joint["welds"]["web"]
    base = {"kind": "weld", "between": [pid, host], "site": False, "status": "DESIGNED"}
    rows = [{**base, "id": f"{pid}-WF", "type": wf["type"], "leg": wf["leg"], "length": _r(2 * 2 * float(wf["length"])),
             "note": f"both flanges, {wf['type']} {wf['leg']:g} (2 lines x {float(wf['length']):g} per flange)"},
            {**base, "id": f"{pid}-WW", "type": "double fillet", "leg": ww["leg"], "length": _r(2 * 2 * float(ww["zone_length"])),
             "note": f"web, double fillet {ww['leg']:g} over each tension-bolt zone ({float(ww['zone_length']):g} each)"}]
    sh = ww.get("shear") or {}
    if sh:
        lines = 2 if "fillet" in sh.get("type", "") else 1
        rows.append({**base, "id": f"{pid}-WS", "type": sh.get("type", ""), "leg": sh.get("leg"), "length": _r(lines * float(sh.get("length") or 0.0)),
                     "note": "web between the tension zones (shear), as designed"})
    return rows


def rafter_end_parts(raf: dict, joint: dict, kind: str, x_joint: float | None, ridge_side_plates: bool = True) -> dict:
    """The end plates of ONE ridge or rafter-splice joint on rafter `raf` (engine coordinates, mm). kind 'ridge': one plumb
    plate at the rafter's end (the other rafter gets its own from its call); kind 'rafter_splice': two plates square to the
    member at x_joint (one on each segment). Rows from the end plate result's h rows (DG 4 / DG 16 convention: h from the
    compression flange's centre), gauge g, width bp, t; holes = the result's hole; bolts M x L (N10) through both plates.
    Returns {plates, holes, bolts, welds, trim} - trim says how far the rafter steel stops short of the joint."""
    S = [float(v) for v in raf["start"]]
    E = [float(v) for v in raf["end"]]
    ph = math.hypot(E[0] - S[0], E[1] - S[1])
    e = ((E[0] - S[0]) / ph, (E[1] - S[1]) / ph)          # plan direction, start -> end
    th = math.atan2(E[2] - S[2], ph)
    c, s_ = math.cos(th), math.sin(th)
    W = [_r(e[1]), _r(-e[0]), 0.0]                          # across the frame (horizontal)
    t, sec = float(joint["t"]), joint["rafter_section"]
    d, tft, tfb = float(sec["d"]), float(sec["tf_top"]), float(sec["tf_bot"])
    sides = joint["sides"]
    neg = next(v for k, v in sides.items() if k.startswith("-M"))
    pos = next(v for k, v in sides.items() if k.startswith("+M"))
    bp, g, ext = float(pos["bp"]), float(pos["g"]), float(pos["rows"].get("extension") or 0.0)
    bolt = joint["bolt"]
    jid, host = joint["joint"], raf["id"]
    w3 = lambda hh, z: [_r(S[0] + hh * e[0]), _r(S[1] + hh * e[1]), _r(z)]
    plates, holes, bolts, welds = [], [], [], []
    flags = ["NOT FOR ISSUE", "option " + RAFTER_EP_OPTION, "hole 27 (J3.3M) VERIFIED False"]

    def rows(z_top_face: float, cosv: float) -> list[float]:
        """Row levels along the plate (measured downwards from the top face, in the plate's plane)."""
        tc, bc = tft / 2 / cosv, d / cosv - tfb / 2 / cosv     # flange centres below the top face
        lv = [bc - h for h in neg["rows"]["h_rows"]] + [tc + h for h in pos["rows"]["h_rows"]]
        out = []
        for v in sorted(lv):
            if not any(abs(v - o) < 0.5 for o in out):
                out.append(v)
        return out

    def make(pid, centre, ldir, tdir, L, row_pts, side_note):
        p = {"id": pid, "kind": "end_plate", "joint": jid, "host_id": host, "designed": False, "status": joint.get("status"),
             "not_for_issue": True, "material": raf.get("material"), "profile": f"PL{t:g}x{bp:g}", "t": t, "width": bp,
             "length": _r(L), "centre": centre, "length_dir": ldir, "width_dir": W, "thickness_dir": tdir,
             "option": RAFTER_EP_OPTION, "flags": list(flags), "note": side_note}
        plates.append(p)
        for i, (pt, depth) in enumerate(row_pts):
            for j, wv in enumerate((-g / 2, g / 2)):
                holes.append({"id": f"{pid}-H{i + 1}{j + 1}", "kind": "end_plate_hole", "plate": pid, "host_id": host, "joint": jid,
                              "at": [_r(pt[k] + wv * W[k]) for k in range(3)], "axis": tdir, "d": bolt["hole"], "through": t,
                              "row": i + 1, "depth_from_top": _r(depth)})
        welds.extend(end_plate_weld_rows(joint, pid, host))
        return p

    L_b = bolt_length(2 * t, bolt["d"])
    if kind == "ridge":
        H = ph                                              # the plumb end face (cut_end), at the rafter's end
        zt = lambda hh: S[2] + hh * math.tan(th)
        hw = H - t                                          # the weld face (the rafter's steel stops here)
        L = _up5(zt(H) - (zt(hw) - d / c) + ext)
        lvl = rows(zt(hw), c)
        pts = [(w3(H - t / 2, zt(hw) - dv), dv) for dv in lvl]
        make(f"{jid}-EP-{host}", w3(H - t / 2, zt(H) - L / 2), [0.0, 0.0, -1.0], [_r(e[0]), _r(e[1]), 0.0], L, pts,
             "plumb, top at the apex (flush), the designed extension below the bottom flange")
        for i, (pt, _) in enumerate(pts):
            for j, wv in enumerate((-g / 2, g / 2)):
                if ridge_side_plates:
                    head = [_r(pt[k] + wv * W[k] - t / 2 * (e[0], e[1], 0.0)[k]) for k in range(3)]
                    bolts.append({"id": f"{jid}-B{i + 1}{j + 1}", "kind": "bolt", "joint": jid, "assembly": "field (loose)",
                                  "label": f"{bolt['label']} {bolt['grade']} x {L_b:g}" if L_b else None, "d": bolt["d"],
                                  "grade": bolt["grade"], "length": L_b, "at": head, "axis": [_r(e[0]), _r(e[1]), 0.0],
                                  "nut": "ISO 4032", "washer": "one ISO 7089 under the nut", "standard": "ISO 4014 / 4017",
                                  "grip": 2 * t, "flags": ["N10 lengths VERIFIED False until the catalogue", "hole 27 (J3.3M) VERIFIED False"]})
        trim = {"host_id": host, "joint": jid, "end": "end", "by": _r(t / c),
                "note": "the rafter's plumb end face moved back by the plate's thickness (t / cos along the member)"}
    else:
        xs = float(x_joint)
        r3 = [e[0] * c, e[1] * c, s_]                      # along the member (unrounded: they multiply metres)
        nd = [e[0] * s_, e[1] * s_, -c]                    # perpendicular, down (the plate's length direction)
        P = lambda x, v: [_r(S[k] + x * r3[k] + v * nd[k]) for k in range(3)]
        L = _up5(d + ext)
        lvl = rows(0.0, 1.0)
        for side, (xc, tag) in enumerate(((xs - t / 2, "lower"), (xs + t / 2, "upper"))):
            pts = [(P(xc, dv), dv) for dv in lvl]
            make(f"{jid}-EP{side + 1}", P(xc, L / 2), [round(v, 9) for v in nd], [round(v, 9) for v in r3], L, pts,
                 f"square to the member, on the {tag} segment's end; top flush, the designed extension below")
        for i, dv in enumerate(lvl):
            for j, wv in enumerate((-g / 2, g / 2)):
                at = P(xs - t, dv)
                bolts.append({"id": f"{jid}-B{i + 1}{j + 1}", "kind": "bolt", "joint": jid, "assembly": "field (loose)",
                              "label": f"{bolt['label']} {bolt['grade']} x {L_b:g}" if L_b else None, "d": bolt["d"],
                              "grade": bolt["grade"], "length": L_b, "at": [_r(at[k] + wv * W[k]) for k in range(3)], "axis": [round(v, 9) for v in r3],
                              "nut": "ISO 4032", "washer": "one ISO 7089 under the nut", "standard": "ISO 4014 / 4017",
                              "grip": 2 * t, "flags": ["N10 lengths VERIFIED False until the catalogue", "hole 27 (J3.3M) VERIFIED False"]})
        trim = {"host_id": host, "joint": jid, "splice_x": _r(xs), "gap": [t, t],
                "note": "the lower segment ends t before the splice, the upper one starts t after it (square)"}
    return {"plates": plates, "holes": holes, "bolts": bolts, "welds": welds, "trim": trim}


def rafter_joint_parts(out: dict, endplates_result: dict) -> dict:
    """Every DESIGNED ridge / rafter-splice joint of an end plate result as end plates, holes, bolts, welds and rafter trims
    (option (a)). A joint that is not DESIGNED, or whose rafter is not found, is listed NOT MODELLED with the reason."""
    mem = {m["id"]: m for m in out["members"] if m.get("id")}
    res = {"plates": [], "holes": [], "bolts": [], "welds": [], "trims": [], "not_modelled": []}
    for j in endplates_result.get("joints", []):
        if j.get("type") not in ("ridge", "rafter_splice", "end_rafter_splice", "end_rafter_ridge"):
            continue
        jid = j["joint"]
        if j.get("status") != "DESIGNED" or "sides" not in j:
            res["not_modelled"].append({"what": f"{j['type']} end plates", "joint": jid, "why": f"the joint has no DESIGNED end plate result ({j.get('status')})"})
            continue
        fl = jid.split("-")[0][1:]
        if j["type"] == "ridge":
            calls = [(mem.get(f"F{fl}-RA"), None, True), (mem.get(f"F{fl}-RB"), None, False)]
        elif j["type"] == "end_rafter_ridge":               # item 14: 'EF-R'
            calls = [(mem.get(f"{jid[:2]}RA"), None, True), (mem.get(f"{jid[:2]}RB"), None, False)]
        elif j["type"] == "end_rafter_splice":              # item 14: 'EFRA-S1' -> the 1st splice of EFRA
            rid, n = jid.rsplit("-S", 1)
            xs = _field_splices(mem[rid]) if rid in mem else []
            calls = [(mem.get(rid), xs[int(n) - 1] if int(n) <= len(xs) else None, True)]
        else:
            tag = jid.split("-")[1]                         # 'SA1' -> side A, the 1st field splice
            raf = mem.get(f"F{fl}-R{tag[1]}")
            xs = _field_splices(raf) if raf else []
            n = int(tag[2:]) - 1
            calls = [(raf, xs[n] if 0 <= n < len(xs) else None, True)]
        for raf, xs, with_bolts in calls:
            if raf is None or ("splice" in j["type"] and xs is None):
                res["not_modelled"].append({"what": f"{j['type']} end plates", "joint": jid, "why": "its rafter or splice point is not in the generator output"})
                continue
            r = rafter_end_parts(raf, j, "ridge" if j["type"].endswith("ridge") else j["type"], xs, with_bolts)
            for k in ("plates", "holes", "bolts", "welds"):
                res[k] += r[k]
            res["trims"].append(r["trim"])
            if with_bolts and any(q["length"] is None for q in r["bolts"]):
                res["not_modelled"].append({"what": f"{j['type']} bolts", "joint": jid, "why": f"no N10 length for M{j['bolt']['d']:g}: the bolts are not drawn"})
    return res
