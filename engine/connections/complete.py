# Manafe3 engine. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE).
"""What an imported IFC file leaves open for the workshop: sizes that do not need the design forces, and the numbers of a
proposal for what does (user 2026-12-26). NOT FOR ISSUE. SI: mm, kN, MPa. Record: docs/reports/ifc-complete.md.

An IFC file holds no design forces. So nothing here is "designed for the load". Two kinds of answer, never mixed:

    ASSUMED    a weld that is as strong as the plate it holds. Whatever force the plate can take, the weld can take too, so
               the size is safe without knowing the force. It says nothing about the plate itself.
    PROPOSAL   a detail with the force it can carry, or how much strength a brace spacing keeps. A design engineer compares
               it with the design and approves it, or changes it. Never applied to the model without that approval.

    web_flange     both sides, developing the web's shear strength 0.6 Fy tw (welds.size_line, develops_plate)
    plate_welds    both sides, developing the plate: the larger leg of shear yielding 0.6 Fy t along the weld (J4.2, phi 1.0) and
                   tension yielding 0.9 Fy t across it (J4.1, with the directional increase of J2.4); over 12 mm: CJP
    rod_end        a rod's missing end: bolts, plates and welds against the rod's own full tension 0.9 Fy A
    flange_braces  inner flange held at `spacing`: the share of full strength kept in lateral-torsional buckling (F4 / F5
                   lengths, Cb 1), and the brace force 2 % of the flange's full yield force (App. 6)
    bolted_flange  the flange thickness at which the bolts reach their full tension without prying, and what the present one gives
Every fact row carries a `key`, given back with its answer. A grade the engine does not know: NOT EVALUATED, never a size.
"""

from __future__ import annotations

import math
import re

from bimsteelauto_connections.bolts import BOLT_GRADES, get_grade
from bimsteelauto_connections.welds import min_weld_size

from .stability_braces import angle_compression
from .welds import WeldSettings, size_line, weld_metal

E_STEEL = 200000.0
NOT_EVALUATED = "NOT EVALUATED"
BANNER = "NOT FOR ISSUE - assumptions and proposals made without the design forces; a design engineer must confirm them"
#: nothing here has an independent source yet, except what the tests compute longhand
VERIFIED = {"weld_as_strong_as_plate": False, "flange_brace_lengths_F4_F5": False, "tee_no_prying": False, "rod_end": False}
# AISC Table J3.2 stresses act on the nominal bolt area
BRACE = {"b": 50.0, "t": 5.0, "grade": "A36", "bolt": 12.0}
KEEP = 0.90          # a brace spacing is proposed when it keeps at least this share of the full strength
FEXX = 482.0         # MPa, E70XX


def strengths(grade: str, t: float) -> tuple[float, float] | None:
    """(Fy, Fu) of a grade as programs write it ("A572 Gr50", "ASTM A36M", "S355JR"), or None when it is not known."""
    g = str(grade or "").upper()
    if re.search(r"A\s*572.*50|A\s*992", g):
        g = "A572-50"
    elif re.search(r"A\s*36", g):
        g = "A36"
    else:
        m = re.search(r"S\s*(235|275|355)", g)
        g = f"S{m.group(1)}JR" if m else g
    try:
        return get_grade(g, t)
    except Exception:   # noqa: BLE001 - the library's own GradeNotFound / GeometryError: an unknown grade gives no size
        return None


def _lib_grade(grade: str) -> str:
    g = str(grade or "").upper()
    m = re.search(r"S\s*(235|275|355)", g)
    return "A36" if re.search(r"A\s*36", g) else f"S{m.group(1)}JR" if m else "A572-50"


def web_flange(row: dict) -> dict:
    s = strengths(row["grade"], row["tw"])
    if s is None:
        return {"key": row["key"], "status": NOT_EVALUATED, "why": f"grade {row['grade']!r} is not known"}
    w = size_line(0.6 * s[0] * row["tw"] / 2, 0.0, row["tw"], min(row["tw"], row["tf"]), _lib_grade(row["grade"]), WeldSettings(),
                  develops_plate=True)
    return {"key": row["key"], "status": "ASSUMED", "leg": w["leg"], "cjp": w["leg"] == 0, "both": True,
            "ref": "AISC 360-16 J2.4, Table J2.4; as strong as the web in shear"}


def plate_weld(row: dict) -> dict:
    """row: t, grade, t_host, and leg / both when the file gives a size it is not sure of."""
    t, s = row["t"], strengths(row["grade"], row["t"])
    if s is None:
        return {"key": row["key"], "status": NOT_EVALUATED, "why": f"grade {row['grade']!r} is not known"}
    st, g, thin = WeldSettings(), _lib_grade(row["grade"]), min(t, row.get("t_host") or t)
    a = size_line(0.6 * s[0] * t / 2, 0.0, t, thin, g, st, develops_plate=True)
    b = size_line(0.9 * s[0] * t / 2, 90.0, t, thin, g, st, develops_plate=True, mode="tension")
    cjp = 0 in (a["leg"], b["leg"])
    need = 0.0 if cjp else max(a["leg"], b["leg"])
    has = row.get("leg")
    enough = bool(has) and not cjp and bool(row.get("both")) and has >= need
    return {"key": row["key"], "status": "ASSUMED", "leg": has if enough else need, "cjp": cjp, "both": True, "file_enough": enough,
            "min_leg": min_weld_size(thin), "ref": "AISC 360-16 J2.4, J4.1, J4.2; as strong as the plate it holds"}


def _u(demand: float, cap: float) -> float:
    return round(demand / cap, 3) if cap > 0 else math.inf


def rod_end(row: dict) -> dict:
    """The end of a round bar on a plate, bolted to a gusset that stands on a flange. row: d, grade, n, bolt_d, bolt_grade, hole,
    t, b (both plates), plate_grade, edge (end distance), weld_len (gusset to flange), arm (the rod's line above that weld's middle),
    angle (rod to the flange, degrees), leg."""
    rod, pl = strengths(row["grade"], row["d"]), strengths(row["plate_grade"], row["t"])
    if rod is None or pl is None:
        return {"key": row["key"], "status": NOT_EVALUATED, "why": "a grade is not known"}
    T = 0.9 * rod[0] * math.pi * row["d"] ** 2 / 4 / 1000
    bolt = next((v for k, v in BOLT_GRADES.items() if k in str(row["bolt_grade"]).upper()), None)
    t, d = row["t"], row["bolt_d"]
    rows = []
    if bolt is None:
        rows.append(["bolts in shear", "AISC 360-16 J3.6", math.inf, NOT_EVALUATED])
    else:
        rows.append(["bolts in shear", "AISC 360-16 J3.6", _u(T, row["n"] * 0.75 * bolt.Fnv_N * math.pi * d * d / 4 / 1000), ""])
    lc = row["edge"] - row["hole"] / 2
    rows.append(["bolts on the plate (every bolt taken as the end one)", "AISC 360-16 J3.10",
                 _u(T, row["n"] * 0.75 * min(1.2 * lc, 2.4 * d) * t * pl[1] / 1000), ""])
    rows.append(["plate, gross and net", "AISC 360-16 J4.1", _u(T, min(0.9 * pl[0] * row["b"] * t, 0.75 * pl[1] * (row["b"] - row["hole"] - 2) * t) / 1000), ""])
    a, L = math.radians(row["angle"]), row["weld_len"]
    H, V, M = T * math.cos(a), T * math.sin(a), T * math.cos(a) * row["arm"]
    flow = math.hypot(H / (2 * L), V / (2 * L) + M / (2 * L * L / 6)) * 1000
    rows.append([f"gusset weld {row['leg']:g} both sides", "AISC 360-16 J2.4", _u(flow, weld_metal(row["leg"], 0.0, directional=False)), "elastic, no directional increase"])
    return {"key": row["key"], "status": "PROPOSAL", "T": round(T, 1), "H": round(H, 1), "V": round(V, 1), "rows": rows,
            "ok": all(r[2] <= 1 for r in rows), "open": "the member the gusset stands on, and its end connection, under these forces: NOT EVALUATED"}


def rod_lift(row: dict) -> dict:
    """The lower end of a bracing bar moved up its column by `lift`. row: d, grade, angle (bar to the horizontal, degrees), lift, foot (gusset
    on the web, mm), leg, bf, tf, host_grade (the column's thinner flange). The column bends about its weak axis over the lift, taken as a
    free end: safe side."""
    rod, host = strengths(row["grade"], row["d"]), strengths(row["host_grade"], row["tf"] or 10)
    if rod is None or host is None or not row["d"]:
        return {"key": row["key"], "status": NOT_EVALUATED, "why": "a grade or the bar's size is not known"}
    T = 0.9 * rod[0] * math.pi * row["d"] ** 2 / 4 / 1000
    a = math.radians(row["angle"])
    H, V = T * math.cos(a), T * math.sin(a)
    M = H * row["lift"] / 1000
    Zy = 2 * row["tf"] * row["bf"] ** 2 / 4
    weld = 2 * 0.75 * 0.6 * FEXX * row["leg"] / math.sqrt(2) * row["foot"] / 1000
    rows = [["column, bent sideways by the bar over that height", "AISC 360-16 F6.1", _u(M, 0.9 * host[0] * Zy / 1e6), "the flanges only"],
            [f"gusset weld {row['leg']:g} both sides, {row['foot']:g} long", "AISC 360-16 J2.4", _u(T, weld), "no directional increase"]]
    return {"key": row["key"], "status": "PROPOSAL", "T": round(T, 1), "H": round(H, 1), "V": round(V, 1), "M": round(M, 2), "rows": rows}


def _kept(Lb: float, rt: float, Fy: float) -> float:
    """Share of the full bending strength left at an unbraced length Lb, Cb 1: Lp = 1.1 rt sqrt(E/Fy) (F4-7), Lr = pi rt sqrt(E / 0.7 Fy)
    (F5-5), a straight line between them to 0.7, elastic beyond."""
    Lp, Lr = 1.1 * rt * math.sqrt(E_STEEL / Fy), math.pi * rt * math.sqrt(E_STEEL / (0.7 * Fy))
    if Lb <= Lp:
        return 1.0
    if Lb <= Lr:
        return 1 - 0.3 * (Lb - Lp) / (Lr - Lp)
    return math.pi ** 2 * E_STEEL / (Lb / rt) ** 2 / Fy


def flange_braces(row: dict) -> dict:
    """row: hw (deepest), tw, bf, tf (inner flange), grade, length (unbraced now), spacing (purlins or girts), brace_len, brace_angle (deg to the
    purlin)."""
    s = strengths(row["grade"], row["tf"])
    if s is None:
        return {"key": row["key"], "status": NOT_EVALUATED, "why": f"grade {row['grade']!r} is not known"}
    aw = row["hw"] * row["tw"] / (row["bf"] * row["tf"])
    rt = row["bf"] / math.sqrt(12 * (1 + aw / 6))
    every = 1
    while every < 4 and _kept((every + 1) * row["spacing"], rt, s[0]) >= KEEP:
        every += 1
    P = 0.02 * s[0] * row["bf"] * row["tf"] / 1000 / math.cos(math.radians(row["brace_angle"]))
    bs = strengths(BRACE["grade"], BRACE["t"])
    c = angle_compression(BRACE["b"], BRACE["t"], row["brace_len"], bs[0])
    b46 = 0.75 * 0.45 * 400 * math.pi * BRACE["bolt"] ** 2 / 4 / 1000   # one M12 of class 4.6, threads in the shear plane: 0.45 Fu (Table J3.2)
    b88 = 0.75 * BOLT_GRADES["8.8"].Fnv_N * math.pi * BRACE["bolt"] ** 2 / 4 / 1000
    return {"key": row["key"], "status": "PROPOSAL", "rt": round(rt, 1), "every": every, "spacing": round(every * row["spacing"]),
            "kept": round(_kept(every * row["spacing"], rt, s[0]), 2), "kept_second": round(_kept(2 * row["spacing"], rt, s[0]), 2),
            "kept_now": round(_kept(row["length"], rt, s[0]), 2), "P": round(P, 1), "brace": BRACE,
            "rows": [["angle in compression", "AISC 360-16 E3, E5", _u(P, c["phiPn"]), ""],
                     ["one M12 class 8.8 in shear", "AISC 360-16 J3.6", _u(P, b88), f"one of class 4.6: {100 * _u(P, b46):.0f} %"]],
            "ref": "AISC 360-16 F4, F5 (Cb = 1), Appendix 6 (2 % of the flange force)"}


def bolted_flange(row: dict) -> dict:
    """A flange pulled by a pair of bolts, one each side of the web, stiffeners left out: t = sqrt(4 T b' / (0.9 p Fu)), b' = b - d/2.
    row: d, bolt_grade, gauge, pitch, tw, leg, t, grade."""
    s = strengths(row["grade"], row["t"])
    bolt = next((v for k, v in BOLT_GRADES.items() if k in str(row["bolt_grade"]).upper()), None)
    if s is None or bolt is None:
        return {"key": row["key"], "status": NOT_EVALUATED, "why": "a grade is not known"}
    T = 0.75 * bolt.Fnt * math.pi * row["d"] ** 2 / 4 / 1000
    b1 = (row["gauge"] - row["tw"]) / 2 - row["d"] / 2
    t = math.sqrt(4 * T * 1000 * b1 / (0.9 * row["pitch"] * s[1]))
    return {"key": row["key"], "status": "PROPOSAL", "bolt_T": round(T, 1), "t_full": round(t, 1), "t": row["t"],
            "share": round(min(1.0, (row["t"] / t) ** 2), 2), "ref": "AISC Manual 15th ed. Part 9, no prying; stiffeners left out (safe side)"}


def _plain(answer: dict) -> dict:
    """JSON has no infinity: a check that was not evaluated goes out as null (the sheet prints NOT EVALUATED), never as a number."""
    if "rows" in answer:
        answer["rows"] = [[w, ref, None if u == math.inf else u, note] for w, ref, u, note in answer["rows"]]
    return answer


def complete(facts: dict) -> dict:
    do = {"web_flange": web_flange, "plate_welds": plate_weld, "rod_ends": rod_end, "rod_lifts": rod_lift, "flange_braces": flange_braces, "bolted_flanges": bolted_flange}
    bad = set(facts) - set(do)
    if bad:
        raise ValueError(f"unknown facts: {', '.join(sorted(bad))}")
    return {"banner": BANNER, "verified": VERIFIED, **{k: [_plain(f(r)) for r in facts.get(k) or []] for k, f in do.items()}}
