# Manafe3 engine. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE).
"""F2 D5 / D7 (2026-12-23): the sliding joint at each wind-column top, as parts for the drawings. NOT FOR ISSUE.

The end-frame rafter moves up and down over the wind column in service (eave_transfer: the slot's delta_down / delta_up), so
the column may push it sideways (along the building) but must not hold it up. The generator's cap plate touches the rafter
and would. This joint replaces it, in "Connection parts" only: the generator, the analysis and the bases keep the column
as it was, and removing the connection parts puts the cap plate back.

    column     no cap plate; its sloped top stops `gap` below the steel over it: room for delta_down + 5, at least 35
               (endwall.WC_SLIDE_GAP); two standard holes side by side in its web
    clip       PL10 x 150 (EaveSettings) against the web's uphill face, centred under the rafter's web, two vertical slots.
               SIDE columns: fillet welded to the rafter's bottom flange. RIDGE columns: the ridge end plates hang below the
               flange right over the column, so the clip is CJP welded to the lower edge of the end plate it lines up with
    slots      one per bolt, off centre: up = delta_down + d0 / 2 + tol / 2, down = delta_up + d0 / 2 + tol / 2; their sum
               is the engine's slot length. Longer than the AISC long slot: a plate washer that covers both
    washer     one PL8 plate with two standard holes over both slots, on the clip (RCSC: a long slot in an outer ply is
               covered by a washer at least 5/16 in thick; the 6 mm picked on 2026-12-16 was too thin)
    bolts      2 x M16 8.8, finger tight with the nuts LOCKED so that the joint can slide
    stiffeners SIDE columns: a pair in the rafter, square to it, over the clip, narrower at the top where the roof rod passes. Without them the couple F x lever has to
               go through the rafter's 6 mm web in bending (`web_alone`: the length of web that would need). At the ridge
               the end plate itself carries it.

BOLTED ridge top (item 14, 2026-12-23): the ridge column under an END rafter carries it, so nothing slides: the same clip on the same
kind of ridge end plate, but standard holes, no washer plate, ordinary nuts, and the column BOLTED_GAP short of the plates. Its checks
are post_top.ridge_checks (the rafter's load and uplift with the wind).

Two bolts side by side: with vertical slots a bolt cannot be held vertically, so if the slots slide freely each bolt takes F / 2.
The check does not count on that: it takes the couple F x lever on the bolts as well (stuck slots), the larger answer.

joint_checks() is longhand (AISC 360-16 LRFD, elastic lines) and is not checked by another program: VERIFIED False.
"""
from __future__ import annotations

import math

from bimsteelauto_connections.bolts import bolt_shear_capacity, get_grade

from ..peb.endwall import CAP_T, CLEAT_WELD, WC_SLIDE_GAP
from .parts import bolt_length

BANNER = "NOT FOR ISSUE - wind-column top joint (longhand checks, VERIFIED False)"
WASHER_T = 8.0              # RCSC, plate washer over a long slot in an outer ply: 5/16 in; from memory, VERIFIED False
BOLTED_D0 = 18.0            # M16 standard hole
BOLTED_GAP = 20.0           # the bolted ridge top: the column's top under the end plates, room to fit up (Claude's choice)
SLIDE_CLEAR = 5.0           # left between the parts at the full downward movement (Claude's choice)
WEB_EDGE = 40.0             # bolt to the column web's cut top, at least (= the clip's edge distance)
STIFF_T, STIFF_B, STIFF_CLIP = 8.0, 90.0, 20.0   # inside the 200 flange; the clip as the knee stiffeners' (Claude's choice)
STIFF_TOP, STIFF_TOP_DEEP = 50.0, 100.0      # its upper part is narrower: the roof rod runs 75 below the top flange, past the web
FILLET = 5.0                # shop minimum
E70 = 482.0                 # MPa
VERIFIED = {"wc_top_joint": False, "washer_8": False, "stiffener_pair": False, "locked_nuts": False}


def _r(v: float) -> float:
    return round(v + 0.0, 3)


def _up5(v: float) -> float:
    return math.ceil(v / 5.0 - 1e-9) * 5.0


def _down5(v: float) -> float:
    return math.floor(v / 5.0 + 1e-9) * 5.0


def fillet_strength(leg: float) -> float:
    """phi Rn of one fillet line, kN / mm (J2.4: 0.75 x 0.6 x 482 x 0.707 leg)."""
    return 0.75 * 0.6 * E70 * 0.707 * leg / 1000.0


def joint_checks(F: float, lever: float, st, *, tw_col: float, fu_col: float, slot: float, d0: float, raf: dict | None,
                 flange_check: dict | None = None) -> tuple[list[dict], dict]:
    """The joint for F (kN, along the building) acting `lever` mm below the weld. raf: the rafter over a side column
    {d, tw, tf, bf, fy}; None at the ridge (CJP to an end plate). flange_check: eave_transfer's rafter-flange row and its lateral
    moment. Returns (rows, web_alone)."""
    rows = []

    def row(name, ref, dem, cap, U=None, unit="kN"):
        rows.append({"name": name, "ref": ref, "demand": _r(dem), "capacity": _r(cap), "unit": unit, "U": round(U if U is not None else dem / cap, 3)})

    b, t, p, db = st.clip_width, st.clip_t, st.wc_bolt_pitch, st.wc_bolt_d
    fy, fu = get_grade(st.clip_grade, t)
    each = math.hypot(F / 2.0, F * lever / p)
    row("one bolt in shear, the couple on the pair", "J3.6", each, bolt_shear_capacity(st.wc_bolt_grade, db, threads=st.threads))
    row("bearing on the column web", "J3.10", each, 0.75 * 2.4 * db * tw_col * fu_col / 1000.0)
    lc = st.clip_edge - d0 / 2.0
    row("bearing / tear-out on the clip, slots across the force", "J3.10", each,
        0.75 * min(1.0 * lc, 2.0 * db) * t * fu / 1000.0)
    M = F * lever / 1000.0
    row("clip bending at the weld", "F11", M, 0.9 * fy * t * b * b / 4.0 / 1e6, unit="kNm")
    strip = b / 2.0 - p / 2.0 - d0 / 2.0                      # the clip outside a slot, bent by F / 2 over the slot's length
    row("clip strip beside a slot", "F11", F / 2.0 * slot / 8.0 / 1000.0, 0.9 * fy * t * strip * strip / 4.0 / 1e6, unit="kNm")
    if raf is None:
        row("clip to the end plate (CJP: the clip's own strength)", "J2 / H1", 1.0,
            1.0, U=M / (0.9 * fy * t * b * b / 6.0 / 1e6) + F / (0.6 * fy * t * b / 1000.0), unit="-")
        return rows, {}
    flow = math.hypot(F / (2 * b), 6.0 * F * lever / (2 * b * b))
    row(f"clip fillets {FILLET:g}, both sides", "J2.4", flow, fillet_strength(FILLET), unit="kN/mm")
    arm = raf["tw"] + STIFF_B + STIFF_CLIP                  # between the middles of the two stiffeners' flange welds
    couple = F * lever / arm
    line = 2 * (STIFF_B - STIFF_CLIP) * fillet_strength(FILLET)
    row(f"stiffener to flange fillets {FILLET:g}", "J2.4", couple, line)
    row("stiffener on its clipped end", "J4.1", couple, 0.9 * raf["fy"] * STIFF_T * (STIFF_B - STIFF_CLIP) / 1000.0)
    if flange_check:
        k = 1.0 + lever / raf["d"]                           # F, and the couple as a pair of flange forces F lever / d
        axial = max(0.0, flange_check["U"] - 8.0 / 9.0 * flange_check["M_lat"] / flange_check["Mc"])
        ml = k * flange_check["M_lat"] / flange_check["Mc"]
        row("rafter bottom flange sideways, with the couple's share", "H1-1 (rule 7a)", 1.0, 1.0, unit="-",
            U=axial + 8.0 / 9.0 * ml if axial >= 0.2 else axial / 2.0 + ml)
    need = F * 1000.0 * lever / (0.9 * raf["fy"] * raf["tw"] ** 2 / 4.0)
    return rows, {"length_needed": round(need, 1), "tw": raf["tw"],
                  "note": f"without stiffeners the couple would need {need:.0f} mm of the {raf['tw']:g} mm rafter web in bending"}


def _segment(m: dict, s: float) -> dict:
    x = 0.0
    for g in m["section"]["segments"]:
        x += float(g["length"])
        if s <= x + 1e-6:
            return g
    return m["section"]["segments"][-1]


def wind_column_tops(out: dict, eave_result: dict, parts: list[dict], settings=None) -> dict:
    """Every main-frame wind-column top as parts: {plates, holes, bolts, welds, columns, joints, not_modelled}. eave_result:
    building_eave_transfer (F, slot, flange); parts: the ridge end plates already listed. A joint that lacks a result, does not
    fit or fails its check is left as the generator made it (the cap plate) and listed NOT MODELLED with the reason."""
    from .eave_transfer import EaveSettings
    st = settings or EaveSettings()
    mem = {m["id"]: m for m in out["members"] if m.get("id")}
    slope = float(out["input"]["roof_slope"])
    c = math.sqrt(1.0 + slope * slope)
    res = {"plates": [], "holes": [], "bolts": [], "welds": [], "columns": [], "joints": [], "not_modelled": []}
    for rec in eave_result.get("wind_column_tops", []):
        if (mem.get(rec.get("rafter")) or {}).get("role") == "end_rafter" and not rec.get("ridge"):      # item 14: bolted, post_top.py
            continue
        try:
            one = _joint(out, mem, rec, parts, st, slope, c)
        except ValueError as e:
            res["not_modelled"].append({"what": "end-rafter post top at the ridge: clip, bolts and holes" if rec.get("ridge") else "wind-column top joint (the cap plate stays and would stop the rafter moving)",
                                        "host_id": rec.get("wind_column"), "joint": rec.get("joint"), "why": str(e)})
            continue
        for k in ("plates", "holes", "bolts", "welds"):
            res[k] += one[k]
        res["columns"].append(one["column"])
        res["joints"].append(one["joint"])
    return res


def _thick(profile: str) -> float:
    return float(profile[2:].split("x")[0])


def _stiffener_outline(L: float, web: float) -> list[list[float]]:
    """(x up from the bottom flange, y across the plate, `web` = the side the rafter web is on: +1 / -1): the web side's corners
    clipped, the outer edge set in over the top STIFF_TOP_DEEP so that the roof rod passes."""
    h, q, a, z = STIFF_B / 2, STIFF_CLIP, STIFF_B - STIFF_TOP, L - STIFF_TOP_DEEP
    pts = [(0.0, h - q), (q, h), (L - q, h), (L, h - q), (L, a - h), (z, a - h), (z - a, -h), (0.0, -h)]
    return [[_r(x), _r(y * web)] for x, y in pts]


def ridge_checks(d: dict, lever: float, st, *, tw_col: float, fu_col: float, edge_col: float) -> list[dict]:
    """The bolted ridge top (item 14). d: {Vx along the building, Vy in the wall's plane, T uplift, P load} kN, all enveloped together.
    Vx acts `lever` mm below the clip's weld and its couple is taken by the bolts AND by the clip at the weld (conservative, as
    joint_checks). Vy is at least 2 % of P (the clip holds the column's top against sidesway)."""
    rows = []

    def row(name, ref, dem, cap, U=None, unit="kN"):
        rows.append({"name": name, "ref": ref, "demand": _r(dem), "capacity": _r(cap), "unit": unit, "U": round(float(U if U is not None else dem / cap), 4)})

    b, t, p, db, d0 = st.clip_width, st.clip_t, st.wc_bolt_pitch, st.wc_bolt_d, BOLTED_D0
    fy, fu = get_grade(st.clip_grade, t)
    F, N, Vy = d["Vx"], max(d["T"], d["P"]), max(d["Vy"], 0.02 * d["P"])
    each = math.hypot(F / 2.0, N / 2.0 + F * lever / p)
    row("one bolt in shear, the load and the couple on the pair", "AISC 360-16 J3.6", each, bolt_shear_capacity(st.wc_bolt_grade, db, threads=st.threads))
    row("bearing / tear-out on the column web", "AISC 360-16 J3.10", each, 0.75 * min(1.2 * (edge_col - d0 / 2), 2.4 * db) * tw_col * fu_col / 1000.0)
    lc = min(st.clip_edge, (b - p) / 2.0) - d0 / 2.0
    row("bearing / tear-out on the clip", "AISC 360-16 J3.10", each, 0.75 * min(1.2 * lc, 2.4 * db) * t * fu / 1000.0)
    row("clip in tension on its net width", "AISC 360-16 J4.1", d["T"], 0.75 * fu * t * (b - 2 * (d0 + 2.0)) / 1000.0)
    r = t / math.sqrt(12.0)                                  # E3 on the clip as a cantilever, K 2.1
    Fe = math.pi ** 2 * 200000.0 / (2.1 * lever / r) ** 2
    Pc = 0.9 * b * t / 1000.0 * (0.658 ** (fy / Fe) * fy if fy / Fe <= 2.25 else 0.877 * Fe)
    row("clip in compression, free below the end plate", "AISC 360-16 E3", d["P"], Pc)
    Ms, Mw = F * lever / 1000.0, Vy * lever / 1000.0
    row("clip and its CJP weld: load, bending both ways and shear added", "AISC 360-16 H1, F11, J2", 1.0, 1.0, unit="-",
        U=N / Pc + Ms / (0.9 * fy * t * b * b / 6.0 / 1e6) + Mw / (0.9 * fy * b * t * t / 6.0 / 1e6) + F / (0.6 * fy * t * b / 1000.0))
    return rows


def _joint(out: dict, mem: dict, rec: dict, parts: list[dict], st, slope: float, c: float) -> dict:
    bolted = bool(rec.get("ridge"))                           # item 14: under an end rafter
    jid, F = rec["joint"], rec.get("F")
    slot = {"delta_down": 0.0, "delta_up": 0.0, "d0": BOLTED_D0, "length": BOLTED_D0} if bolted else rec.get("slot")
    col, raf, cap = mem.get(rec["wind_column"]), mem.get(rec.get("rafter")), mem.get(f"{rec['wind_column']}-CAP")
    if F is None or not slot or slot.get("length") is None or raf is None or col is None or cap is None:
        raise ValueError("no top force, slot, rafter or cap plate in the results")
    x0, yc = float(raf["start"][0]), float(col["start"][1])
    seg = col["section"]["segments"][-1]
    tw, bf, tf = float(seg["tw"]), float(seg["bf_top"]), float(seg["tf_top"])
    z_old = float(col["end"][2])
    out_dir = -1.0 if col["start"][0] < x0 else 1.0
    span = float(out["input"]["span"])
    rise = 0.0 if abs(yc - span / 2) < 1.0 else (slope if yc < span / 2 else -slope)
    under = lambda y: z_old + CAP_T * c + (rise * (y - yc) if rise else -slope * abs(y - yc))   # the rafter's underside
    dd, du, d0 = float(slot["delta_down"]), float(slot["delta_up"]), float(slot["d0"])
    up = dd + (float(slot["length"]) - dd - du) / 2.0          # from the bolt to the slot's ends (half of d0 + tol each)
    down = float(slot["length"]) - up
    fy = -1.0 if rise < 0 else 1.0                           # the clip's side of the web: uphill, so both halves of the frame mirror
    y_in, y_out = yc + fy * tw / 2.0, yc + fy * (tw / 2.0 + st.clip_t)      # its face on the web, its outer face
    y0, y1 = min(y_in, y_out), max(y_in, y_out)
    ridge = [p for p in parts if p["kind"] == "end_plate" and abs(p["centre"][0] - x0) < 1.0 and abs(p["length_dir"][2]) > 0.999
             and abs(p["centre"][1] - yc) < bf / 2 + p["t"]]
    if ridge:
        over = next((p for p in ridge if p["centre"][1] - p["t"] / 2 <= y0 + 1e-6 and y1 <= p["centre"][1] + p["t"] / 2 + 1e-6), None)
        if over is None or over["width"] < st.clip_width:
            raise ValueError("the clip does not line up with a ridge end plate")
        host, z_weld = over["id"], min(p["centre"][2] - p["length"] / 2 for p in ridge)
        gap, steel = BOLTED_GAP if bolted else _up5(dd + SLIDE_CLEAR), z_weld
    elif bolted:
        raise ValueError("no ridge end plates over the column to weld the clip to")
    else:
        host, z_weld = raf["id"], min(under(y0), under(y1))
        gap, steel = max(WC_SLIDE_GAP, _up5(dd + SLIDE_CLEAR)), under(yc)
    z_top = steel - gap                                      # the column's top on its centreline; it keeps its slope
    low = z_top - abs(rise) * bf / 2                         # the lower corner of its flange
    for cl in out.get("cleats", []):                         # every girt cleat on this column must still land on it
        if cl.get("host_id") == col["id"] and float(cl["start"][2]) + _thick(cl["profile"]) / 2 + CLEAT_WELD > low + 1e-6:
            raise ValueError(f"the gable girt cleat {cl['line']} (top {float(cl['start'][2]) + _thick(cl['profile']) / 2:g}) would stand above the shortened column ({low:.1f})")
    half = 0.0 if bolted else math.ceil(max(up, down)) + 2.0                    # the washer covers both slots, the bolts at its middle
    fil = 0.0 if ridge else FILLET
    z_b = _down5(min(low - WEB_EDGE, z_weld - fil - dd - SLIDE_CLEAR - half))
    lever = z_weld - z_b
    if abs(x0 - (col["start"][0] - out_dir * (tf + float(seg["hw_end"]) / 2))) + st.clip_width / 2 > float(seg["hw_end"]) / 2 - 5.0:
        raise ValueError("the clip does not fit between the column's flanges")
    L = _up5(z_weld - (z_b - down + d0 / 2 - st.clip_edge))
    rs = None
    if not ridge:
        g = _segment(raf, math.dist(raf["start"][:2], [x0, yc]) * c)
        if abs(float(g["hw_start"]) - float(g["hw_end"])) > 1e-6:
            raise ValueError("the rafter tapers over the wind column: no stiffener detail for that")
        rs = {"d": float(g["hw_start"]) + float(g["tf_top"]) + float(g["tf_bot"]), "tw": float(g["tw"]), "tf": float(g["tf_bot"]),
              "bf": float(g["bf_bot"]), "hw": float(g["hw_start"]), "fy": get_grade(g["grade"], STIFF_T)[0]}
        if rs["tw"] / 2 + STIFF_B > rs["bf"] / 2 or st.clip_width > rs["bf"]:
            raise ValueError("the rafter flange is narrower than the clip or the stiffeners")
    fc = next((r for r in rec["checks"] if r["name"].startswith("rafter bottom flange")), None)
    seg_fu = get_grade(seg["grade"], tw)[1]
    checks, web = (ridge_checks(rec["demand"], lever, st, tw_col=tw, fu_col=seg_fu, edge_col=z_top - z_b), {}) if bolted else joint_checks(F, lever, st, tw_col=tw, fu_col=seg_fu, slot=float(slot["length"]), d0=d0, raf=rs,
                               flange_check=None if fc is None else {"U": fc["U"], "M_lat": fc["demand"], "Mc": fc["capacity"]})
    worst = max(checks, key=lambda r: r["U"])
    if worst["U"] > 1.0:
        raise ValueError(f"{worst['name']}: U {worst['U']:.2f}")
    # ---- parts
    wt = 0.0 if bolted else WASHER_T
    bolt_L = bolt_length(tw + st.clip_t + wt, st.wc_bolt_d)
    if bolt_L is None:
        raise ValueError(f"no N10 length for M{st.wc_bolt_d:g}")
    flags = ["NOT FOR ISSUE", "longhand checks, VERIFIED False"]
    base = {"joint": jid, "designed": False, "status": "DESIGNED", "not_for_issue": True, "material": st.clip_grade[:4], "flags": flags}
    X, DOWN = [1.0, 0.0, 0.0], [0.0, 0.0, -1.0]
    ym, yw = (y0 + y1) / 2, y_out + fy * WASHER_T / 2
    clip = {**base, "id": f"{jid}-CL", "kind": "wc_clip", "host_id": raf["id"], "weld_to": host, "profile": f"PL{st.clip_t:g}x{st.clip_width:g}", "t": st.clip_t,
            "width": st.clip_width, "length": L, "centre": [_r(x0), _r(ym), _r(z_weld - L / 2)], "length_dir": DOWN, "width_dir": X, "thickness_dir": [0.0, 1.0, 0.0],
            **({"bolted": True} if bolted else {"slots": [{"across": sx * st.wc_bolt_pitch / 2, "from_top": _r(z_weld - z_b - up), "length": float(slot["length"]), "d": d0} for sx in (-1, 1)]}),
            "note": "two standard holes; CJP to the end plate's lower edge" if bolted else f"two slots {d0:g}x{slot['length']:g} for {dd:g} down and {du:g} up; " + ("CJP to the end plate's lower edge" if ridge else "fillet welded to the rafter's bottom flange")}
    washer = {**base, "id": f"{jid}-SW", "kind": "slot_washer", "host_id": None, "profile": f"PL{WASHER_T:g}x{st.clip_width:g}", "t": WASHER_T,
              "width": st.clip_width, "length": 2 * half, "centre": [_r(x0), _r(yw), _r(z_b)], "length_dir": DOWN, "width_dir": X,
              "thickness_dir": [0.0, 1.0, 0.0], "note": "plate washer over both slots, loose with the bolts"}
    plates = [clip] if bolted else [clip, washer]
    holes, bolts = [], []
    for i, sx in enumerate((-1, 1)):
        x = x0 + sx * st.wc_bolt_pitch / 2
        holes.append({"id": f"{jid}-H{i + 1}", "kind": "wc_top_hole", "host_id": col["id"], "joint": jid, "at": [_r(x), _r(yc), _r(z_b)], "axis": [0.0, 1.0, 0.0], "d": d0, "through": tw})
        holes.append({"id": f"{jid}-CL-H{i + 1}", "kind": "wc_clip_hole", "plate": clip["id"], "joint": jid, "at": [_r(x), _r(ym), _r(z_b)], "axis": [0.0, 1.0, 0.0], "d": d0, "through": st.clip_t} if bolted else
                     {"id": f"{jid}-SW-H{i + 1}", "kind": "slot_washer_hole", "plate": washer["id"], "joint": jid, "at": [_r(x), _r(yw), _r(z_b)], "axis": [0.0, 1.0, 0.0], "d": d0, "through": WASHER_T})
        bolts.append({"id": f"{jid}-B{i + 1}", "kind": "bolt", "joint": jid, "assembly": "field (loose)", "label": f"M{st.wc_bolt_d:g} {st.wc_bolt_grade} x {bolt_L:g}", "d": st.wc_bolt_d,
                      "grade": st.wc_bolt_grade, "length": bolt_L, "at": [_r(x), _r(y_out + fy * wt), _r(z_b)], "axis": [0.0, -fy, 0.0], "nut": "ISO 4032" if bolted else "ISO 4032, LOCKED, finger tight",
                      "washer": "one ISO 7089 under the nut", "standard": "ISO 4014 / 4017", "grip": tw + st.clip_t + wt, "flags": ["N10 lengths VERIFIED False until the catalogue"]})
    W = lambda k, between, typ, leg, length, note: {"id": f"{jid}-{k}", "kind": "weld", "between": between, "type": typ, "leg": leg, "length": _r(length), "site": False,
                                                    "status": "DESIGNED", "note": note}
    if ridge:
        welds = [W("WC", [clip["id"], host], "CJP groove weld", 0.0, st.clip_width, "clip to the lower edge of the ridge end plate")]
    else:
        welds = [W("WC", [clip["id"], host], "double fillet", FILLET, 2 * st.clip_width, "clip to the rafter's bottom flange, both sides")]
        sgn = 1.0 if raf["side"] == "A" else -1.0
        e = [0.0, sgn / c, slope / c]                        # along the rafter, uphill
        n = [0.0, -sgn * slope / c, 1.0 / c]                 # square to it, upwards
        foot = [x0, ym, under(ym)]
        cen = [foot[k] + (rs["tf"] + rs["hw"] / 2) * n[k] for k in range(3)]
        for i, sx in enumerate((-1.0, 1.0)):
            p = {**base, "id": f"{jid}-ST{i + 1}", "kind": "wc_stiffener", "host_id": raf["id"], "profile": f"PL{STIFF_T:g}x{STIFF_B:g}", "t": STIFF_T, "width": STIFF_B, "length": rs["hw"], "material": "S355",
                 "outline": _stiffener_outline(rs["hw"], -sx), "centre": [_r(x0 + sx * (rs["tw"] / 2 + STIFF_B / 2)), _r(cen[1]), _r(cen[2])], "length_dir": n, "width_dir": X, "thickness_dir": e,
                 "note": "rafter web stiffener over the clip, square to the rafter, both ends to the flanges"}
            plates.append(p)
            welds.append(W(f"WSF{i + 1}", [p["id"], raf["id"]], "double fillet", FILLET, 2 * (STIFF_B - STIFF_CLIP) + 2 * (STIFF_TOP - STIFF_CLIP), "stiffener to both flanges, both sides"))
            welds.append(W(f"WSW{i + 1}", [p["id"], raf["id"]], "double fillet", FILLET, 2 * (rs["hw"] - 2 * STIFF_CLIP), "stiffener to the web, both sides"))
    return {"plates": plates, "holes": holes, "bolts": bolts, "welds": welds,
            "column": {**({"bolted": True} if bolted else {}), "host_id": col["id"], "joint": jid, "cap_id": cap["id"], "trim_end": _r(z_old - z_top), "length": [_r(z_old - col["start"][2]), _r(z_top - col["start"][2])]},
            "joint": {"joint": jid, "wind_column": col["id"], "where": "ridge" if ridge else "side", "F": F, "gap": _r(gap), "lever": _r(lever), "bolt_z": z_b, "clip_id": clip["id"], "slot": None if bolted else {"up": _r(up), "down": _r(down), "length": slot["length"]},
                      "checks": sorted(checks, key=lambda r: -r["U"]), "web_alone": web, "governing": {"name": worst["name"], "U": worst["U"]}, "verified": dict(VERIFIED)}}
