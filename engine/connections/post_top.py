# Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE).
"""Item 14 (2026-12-23): the top of each wind column under an END RAFTER (an end wall that is not expandable). NOT FOR ISSUE.

The end rafter sits on the wind columns and moves with them, so nothing slides and there are no slots: the generator's cap
plate (PL10, shop welded to the column, on the roof slope) is bolted to the rafter's bottom flange with 4 bolts in standard
holes, two each side of the rafter's web and two each side of the column's web.

    demand     every combination envelope together (conservative, Claude's choice): the column's C&C reaction along the building,
               the force the rafter hands it in the wall's plane (the corner column's side wind and the end-wall bracing),
               the uplift on the rafter, or the rafter's weight on the column
    lateral    the column pushes the rafter's bottom flange along the building: the flange brace(s) beside it take that push
               into the purlin (brace_rows, main end frames too), the flange spans to them (eave_transfer). The purlin's own check does
               not include it: open
    ridge      the flanges fall away both sides of the ridge under a flat cap: the seat is not detailed, so the ridge top is
               checked for strength, reads PARTIAL and is NOT MODELLED

Longhand (AISC 360-16 LRFD; prying from bimsteelauto_connections), no other program has checked it: VERIFIED False.
"""
from __future__ import annotations

import math

from bimsteelauto_connections.bolts import bolt_shear_capacity, evaluate_bolt_row, get_grade

from ..peb.endwall import CAP_EDGE, CAP_T
from .kink import web_crippling, web_local_yielding
from .parts import bolt_length
from .wc_top import FILLET, fillet_strength

BANNER = "NOT FOR ISSUE - end-rafter post top (longhand checks, VERIFIED False)"
BOLT_D, BOLT_GRADE, D0 = 16.0, "8.8", 18.0
PITCH = 90.0                # the bolts across the column's web (along the rafter)
GAUGE_MAX, FLANGE_EDGE, WEB_ROOM = 100.0, 30.0, 30.0    # across the rafter's web; bolt to a flange edge / to a web's face, at least
VERIFIED = {"post_top": False, "envelope": False, "brace_takes_the_push": False}


def _r(v: float) -> float:
    return round(v + 0.0, 3)


def gauge_for(bf: float, tw: float) -> float:
    """The bolts' gauge across the rafter's web: 100, less on a narrow flange. Refuses a flange with no room."""
    g = min(GAUGE_MAX, math.floor((bf - 2 * FLANGE_EDGE) / 5.0) * 5.0)
    if (g - tw) / 2 < WEB_ROOM:
        raise ValueError(f"the end rafter's {bf:g} mm flange has no room for two M{BOLT_D:g} bolts either side of its web")
    return g


def post_checks(d: dict, col: dict, raf: dict) -> tuple[list[dict], dict]:
    """d: {Vx, Vy, T, P} kN (along the building, in the wall's plane, uplift, compression). col / raf: a segment's
    {hw, tw, bf, tf, grade}; raf also end_distance (mm along the rafter to its nearer end). Returns (rows, geometry)."""
    rows = []

    def row(name, ref, dem, cap, U=None, unit="kN"):
        rows.append({"name": name, "ref": ref, "demand": _r(dem), "capacity": _r(cap), "unit": unit, "U": round(float(dem / cap if U is None else U), 4)})

    g, w_cap = gauge_for(raf["bf"], raf["tw"]), col["bf"] + 2 * CAP_EDGE
    fy_r, fu_r = get_grade(raf["grade"], raf["tf"])
    _, fu_c = get_grade(col["grade"], CAP_T)
    v, t = math.hypot(d["Vx"], d["Vy"]) / 4, d["T"] / 4
    row("one bolt in shear", "AISC 360-16 J3.6", v, bolt_shear_capacity(BOLT_GRADE, BOLT_D, threads="N"))
    for what, plate, tp, b, a, p in (
            ("the rafter's flange", raf["grade"], raf["tf"], (g - raf["tw"]) / 2, (raf["bf"] - g) / 2, PITCH),
            ("the cap plate", col["grade"], CAP_T, (PITCH - col["tw"]) / 2, (w_cap - PITCH) / 2, g)):
        k = evaluate_bolt_row(Tu=max(t, 1e-6), Vu=v, bolt_grade=BOLT_GRADE, d_bolt=BOLT_D, plate_grade=plate, t_plate=tp, b=b, a=a, p=min(p, 2 * b), d_hole=D0)
        row(f"one bolt in tension with prying and shear, {what} bending", "AISC 360-16 J3.7, Manual Part 9", t, k.T_available, U=k.utilization)
    for what, tp, fu, edge in (("the rafter's flange", raf["tf"], fu_r, (raf["bf"] - g) / 2), ("the cap plate", CAP_T, fu_c, (w_cap - PITCH) / 2)):
        row(f"bearing / tear-out on {what}", "AISC 360-16 J3.10", v, 0.75 * min(1.2 * (edge - D0 / 2), 2.4 * BOLT_D) * tp * fu / 1000)
    # the cap's fillets: the uplift through the web beside the bolts (a length g, both sides), with the push along the web
    row(f"cap plate to the column web, fillets {FILLET:g}", "AISC 360-16 J2.4", math.hypot(d["T"] / (2 * g), d["Vx"] / (2 * col["hw"])), fillet_strength(FILLET), unit="kN/mm")
    row(f"cap plate to the column flanges, fillets {FILLET:g}", "AISC 360-16 J2.4", d["Vy"] / (3 * col["bf"]), fillet_strength(FILLET), unit="kN/mm")
    depth, lb = raf["hw"] + 2 * raf["tf"], col["tw"] + 2 * CAP_T
    cy, cc = web_local_yielding(fy_r, raf["tw"], raf["tf"], lb), web_crippling(fy_r, raf["tw"], raf["tf"], depth, lb)
    if raf["end_distance"] < depth:                                    # J10-3 near the end: 2.5 k + lb
        cy = fy_r * raf["tw"] * (2.5 * raf["tf"] + lb) / 1000
    if raf["end_distance"] < depth / 2:                                # J10-5a near the end: half
        cc /= 2
    row("rafter web yielding over the column", "AISC 360-16 J10.2", d["P"], cy)
    row("rafter web crippling over the column", "AISC 360-16 J10.3", d["P"], cc)
    return rows, {"gauge": g, "pitch": PITCH, "bolts": 4, "d0": D0, "cap_width": w_cap}


def brace_rows(R: float, brace: dict, purlin: tuple | None, bolt_d: float = 12.0) -> list[dict]:
    """The push R (kN, along the building) at one flange brace: its axial force R / cos (45 deg), the angle (one leg bolted: H2 as
    step 5c), the M12 at its frame end, and its M12s through the purlin web (one or two: the brace's own holes). purlin: (t, Fy, Fu); None
    reads U = inf. AISI bearing with no washers against the web (mf 0.75), as step 5c. Step 5c's stability force is NOT added."""
    from ..design.inputs import plate_strength
    from .cleats import aisi_bolt_bearing
    from .stability_braces import StabilitySettings, angle_eccentric
    L = math.dist(brace["start"], brace["end"])
    N = R * L / abs(brace["end"][0] - brace["start"][0])
    n = sum(1 for h in brace.get("holes", []) if h["end"] == "secondary")
    b, t = (float(q) for q in brace["profile"][1:].split("x"))
    U = angle_eccentric(b, t, L, plate_strength(brace["material"], t)["Fy"], N, StabilitySettings().gauge)["U"]
    shear = bolt_shear_capacity("8.8", bolt_d, threads="N")
    web = n * aisi_bolt_bearing(bolt_d, purlin[0], 60.0, purlin[1], purlin[2], 0.75) if purlin else 0.0
    rows = [("compression on the gauge line", "AISC 360-16 H2-1, E3, F10", N / U if U else 0.0), (f"its M{bolt_d:g} at the frame end in shear", "AISC 360-16 J3.6", shear),
            (f"{n} x M{bolt_d:g} bearing on the purlin web", "AISI S100-16 J3.3.1 (VERIFIED False)", web)]
    return [{"name": "flange brace taking the wind columns' push: " + a, "ref": r, "demand": _r(N), "capacity": _r(c), "U": round(N / c, 4) if c else math.inf} for a, r, c in rows]


def post_tops(out: dict, eave_result: dict) -> dict:
    """Every end-rafter wall's column tops as parts, the shape of wc_top.wind_column_tops; a top not drawn is listed NOT MODELLED."""
    mem = {m["id"]: m for m in out["members"] if m.get("id")}
    slope = float(out["input"]["roof_slope"])
    res = {"holes": [], "bolts": [], "welds": [], "posts": [], "not_modelled": []}
    for rec in eave_result.get("wind_column_tops", []):
        if (mem.get(rec.get("rafter")) or {}).get("role") != "end_rafter":
            continue
        try:
            one = post_parts(rec, mem, slope)
        except ValueError as e:
            res["not_modelled"].append({"what": "end-rafter post top: bolts and holes", "host_id": rec["wind_column"], "joint": rec["joint"], "why": str(e)})
            continue
        for k in ("holes", "bolts", "welds"):
            res[k] += one[k]
        res["posts"].append(one["post"])
    return res


def post_parts(rec: dict, mem: dict, slope: float) -> dict:
    """The bolted top as parts: holes in the cap plate and in the rafter's bottom flange, 4 bolts, the cap's weld. rec:
    eave_transfer's record of the top. Raises ValueError where nothing should be drawn (failed, or the ridge)."""
    jid, g = rec["joint"], rec.get("geometry")
    col, raf, cap = mem.get(rec["wind_column"]), mem.get(rec.get("rafter")), mem.get(f"{rec['wind_column']}-CAP")
    if not g or col is None or raf is None or cap is None:
        raise ValueError("no check result, rafter or cap plate for this top")
    if rec.get("ridge"):
        raise ValueError("ridge: the rafter's flanges fall away both sides of the flat cap, and the end rafter's ridge plates are not designed")
    worst = max((r for r in rec["checks"] if r["key"] == "post"), key=lambda r: r["U"])
    if worst["U"] > 1.0:
        raise ValueError(f"{worst['name']}: U {worst['U']:.2f}")
    c = math.sqrt(1 + slope * slope)
    sg = 1.0 if raf["side"] == "A" else -1.0
    e, n = [0.0, sg / c, slope / c], [0.0, -sg * slope / c, 1.0 / c]          # up the slope; square to it, upwards
    x0, seg = float(raf["start"][0]), raf["section"]["segments"][0]
    tf = float(seg["tf_bot"])
    mid = [x0, float(cap["start"][1]), float(cap["start"][2])]                # the cap's mid-plane, under the rafter's web
    L = bolt_length(CAP_T + tf, BOLT_D)
    if L is None:
        raise ValueError(f"no N10 length for M{BOLT_D:g}")
    at = lambda sx, se, h: [_r(mid[k] + (sx * g["gauge"] / 2 if k == 0 else 0.0) + se * PITCH / 2 * e[k] + h * n[k]) for k in range(3)]
    holes, bolts = [], []
    for i, (sx, se) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
        base = {"joint": jid, "axis": [_r(q) if abs(q) in (0.0, 1.0) else round(q, 6) for q in n], "d": D0}
        holes.append({**base, "id": f"{jid}-HC{i + 1}", "kind": "post_cap_hole", "host_id": cap["id"], "at": at(sx, se, 0.0), "through": CAP_T})
        holes.append({**base, "id": f"{jid}-HF{i + 1}", "kind": "post_flange_hole", "host_id": raf["id"], "at": at(sx, se, CAP_T / 2 + tf / 2), "through": tf})
        bolts.append({"id": f"{jid}-B{i + 1}", "kind": "bolt", "joint": jid, "assembly": "field (loose)", "label": f"M{BOLT_D:g} {BOLT_GRADE} x {L:g}", "d": BOLT_D, "grade": BOLT_GRADE,
                      "length": L, "at": at(sx, se, -CAP_T / 2), "axis": base["axis"], "nut": "ISO 4032", "washer": "one ISO 7089 under the nut", "standard": "ISO 4014 / 4017",
                      "grip": CAP_T + tf, "flags": ["N10 lengths VERIFIED False until the catalogue"]})
    cs = col["section"]["segments"][-1]
    weld = {"id": f"{jid}-WC", "kind": "weld", "between": [cap["id"], col["id"]], "type": "double fillet", "leg": FILLET, "site": False, "status": "DESIGNED",
            "length": _r(2 * float(cs["hw_end"]) + 3 * float(cs["bf_top"])), "note": "cap plate to the column's web both sides, the inner flange both sides, the outer flange inside only (the plate is flush there)"}
    return {"holes": holes, "bolts": bolts, "welds": [weld],
            "post": {"joint": jid, "wind_column": col["id"], "rafter": raf["id"], "cap_id": cap["id"], "gauge": g["gauge"], "pitch": PITCH,
                     "governing": {"name": worst["name"], "U": worst["U"]}, "verified": dict(VERIFIED)}}
