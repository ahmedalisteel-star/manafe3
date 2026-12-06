# Manafe3 engine. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE).
"""F2 step 1 (user 2026-12-06): the part list of the COLUMN parts, converted from the engine's connection results (N1:
this file converts results only; it designs nothing and invents no size). NOT FOR ISSUE.

What it lists, per column base (frame columns and wind columns, building_bases results):
    base plate     N (along the column depth) x B (across the web) x t, plate grade, centred on the column footprint;
                   its TOP face at the column's start level (z of the member start) - the app's own baseplate connection
                   sets the final convention in F2 step 2 (flag below)
    anchor holes   4 per plate, at the base result's rod spacing (frame bases: 100 x 120, user 2026-12-06), hole from
                   DG 1 Table 2.3 by the next inch rod size up (D4 open, VERIFIED False)
    plate washers  1 per rod, on the plate, WELDED to it (user 2026-11-11); its hole is BLANK (no N9 value)
    weld rows      column to plate (the welds result: type, leg, lengths); each plate washer to the plate (leg BLANK)
NOT MODELLED (listed with the reason; never given an invented size):
    anchor rods                 D6: no length (no pedestal: embedment NOT EVALUATED, N13)
    knee column parts           the column-flange holes, transverse stiffeners and diagonal of every frame column: the
                                knee geometry findings K1 / K2 (docs/reports/f2-prep.md section 9) need the user's decision
    frame-column cap plates     wanted by the user (2026-12-06, NOT DESIGNED, footprint = the column); its level depends
                                on K1 and its thickness proposal waits for the user's approval

Axes: Manafe3 model axes (X along the building, Y across the span, Z up; mm). A column's plan orientation comes from ONE
function, depth_frame(): the section hangs from the member line along (-cos r, -sin r), r = the member's rotation
(builtup_frame.py: frame columns 270 / 90 hang into the building from their outer flange face; endwall.py: wind columns
180 / 0). engine/tests/test_parts.py checks it against the generator's own rafter starts and cap plates.
"""
from __future__ import annotations

import math

BANNER = "NOT FOR ISSUE - F2 column part list (converted from the connection results; nothing here is designed by this file)"
#: Claude's choices and copied values this list rests on (all False until checked)
VERIFIED = {
    "dg1_hole_and_plate_washer": False,      # D4: DG 1 Table 2.3, next inch rod size up, copied from the upstream app
    "base_plate_level": False,               # plate top = the column start level; the app's baseplate connection decides
    "depth_frame_rule": False,               # (-cos r, -sin r), read from the generator's conventions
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
             "plate top at the column start level (the app's baseplate connection decides, F2 step 2; VERIFIED False)"]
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
                        "hole": None, "material": base.get("plate_grade"),
                        "flags": flags + ["plate washer hole BLANK (no N9 value)"]})
        rows.append({"id": f"{base['joint']}-WW{i + 1}", "kind": "weld", "between": [washers[-1]["id"], plate_id],
                     "type": "fillet", "leg": None, "site": True, "status": "NOT DESIGNED",
                     "note": "plate washer WELDED to the base plate (user 2026-11-11); weld size BLANK (no N9 value)"})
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


def column_parts(out: dict, bases_result: dict, welds_result: dict | None = None) -> dict:
    """The column part list of a building: every column base's parts and weld rows, and what is NOT MODELLED (why)."""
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
    for m in out["members"]:
        if m.get("role") != "column":
            continue
        not_modelled.append({"what": "knee column parts (column-flange holes, transverse stiffeners, diagonal)", "host_id": m["id"],
                             "why": "knee geometry findings K1 / K2 wait for the user's decision (docs/reports/f2-prep.md section 9)"})
        not_modelled.append({"what": "frame-column cap plate", "host_id": m["id"],
                             "why": "its level depends on K1; its thickness proposal waits for the user's approval"})
    counts: dict[str, int] = {}
    for p in parts:
        counts[p["kind"]] = counts.get(p["kind"], 0) + 1
    counts["anchor_hole"] = sum(len(p.get("holes", [])) for p in parts)
    counts["weld"] = len(welds)
    return {"banner": BANNER, "designed": False, "parts": parts, "welds": welds, "not_modelled": not_modelled,
            "counts": counts, "verified": dict(VERIFIED)}
