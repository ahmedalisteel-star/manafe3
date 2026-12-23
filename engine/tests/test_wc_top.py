# Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE).
"""D5 / D7 and item 24 (2026-12-23): the sliding wind-column tops (engine/connections/wc_top.py), the top gable row's 50 mm drop
(endwall.top_row_shift) and the new weld rows (parts.py). Expected numbers are worked here by hand from building1-sized:

Side column WF1 (y 6000): the rafter's underside = column top 6268.354 + cap 10 x sqrt(1.01) = 6278.404. Gap 35: the column stops at
6243.404, its flange's low corner 0.1 x 75 = 7.5 lower, 6235.9. The gable cleats: top face 6199 (first wall) and 6209 (last), + a 6
weld = 6215 at most: clear by 20.9. With the row at 6250 the last wall's reach 6265: NOT clear (the negative control).
The clip (y 6003 ... 6013) meets the underside at 6278.404 + 0.1 x 3 = 6278.704. Slot 77 = 28.7 + 24.23 + 18 + 6.07: up
28.7 + 12.035 = 40.735, down 36.265. Washer half 41 + 2 = 43. Bolt: 6278.704 - 5 weld - 28.7 - 5 - 43 = 6197.0 -> 6195.
Ridge column WF2: the end plates end at 7200 - 400 = 6800; 62.38 + 5 -> gap 70, the column stops at 6730. Washer half 75 + 2 = 77:
6800 - 62.38 - 5 - 77 = 6655.6 -> 6655, lever 145.
Bolt, F 17.75: F / 2 = 8.875 and 17.75 x 145 / 70 = 36.77 -> 37.82 kN against M16 8.8, threads in the shear plane:
0.75 x 0.45 x 800 x 201.06 = 54.29 -> 0.697."""
from __future__ import annotations

import copy
import math

import pytest

from engine.connections import parts as P
from engine.connections.eave_transfer import EaveSettings
from engine.connections.wc_top import fillet_strength, joint_checks, wind_column_tops
from engine.peb.endwall import top_row_shift
from engine.tests.test_parts import sized  # noqa: F401  (the module's fixture: one analysis)


def test_top_row_shift():
    low = 6278.404 - 35 - 7.5
    assert top_row_shift(6250.0, [low, 6843.4, low]) == 50.0
    assert top_row_shift(6200.0, [low]) == 0.0                    # clears already: 6215 < 6235.9
    assert top_row_shift(6250.0, [6173.8 - 42.5]) == 0.0          # building1 (default sizes): one drop does not clear it, no move
    assert top_row_shift(6250.0, []) == 0.0                       # an end-rafter wall, or the switch off


def test_joint_checks_by_hand():
    st = EaveSettings()
    kw = dict(tw_col=6.0, fu_col=490.0, slot=136.0, d0=18.0)
    rows, web = joint_checks(17.75, 145.0, st, raf=None, **kw)
    bolt = next(r for r in rows if r["name"].startswith("one bolt"))
    assert bolt["demand"] == pytest.approx(math.hypot(8.875, 17.75 * 145 / 70), abs=1e-3)
    assert bolt["capacity"] == pytest.approx(0.75 * 0.45 * 800 * math.pi * 64 / 1000, abs=0.02) and bolt["U"] == pytest.approx(0.697, abs=1e-3)
    assert web == {}
    assert fillet_strength(5.0) == pytest.approx(0.7668, abs=1e-4)
    raf = {"d": 320.0, "tw": 6.0, "tf": 10.0, "bf": 200.0, "hw": 300.0, "fy": 355.0}
    rows, web = joint_checks(16.186, 83.704, st, raf=raf, **{**kw, "slot": 77.0})
    # the couple 16.186 x 83.704 = 1354.8 kNmm on a 6 mm web: 0.9 x 355 x 9 = 2875.5 Nmm / mm -> 471 mm of web: hence the stiffeners
    assert web["length_needed"] == pytest.approx(1354833 / 2875.5, abs=0.5)
    # NEGATIVE CONTROL: twice the lever and the bolt fails
    assert next(r for r in joint_checks(17.75, 290.0, st, raf=None, **kw)[0] if r["name"].startswith("one bolt"))["U"] > 1.0


@pytest.mark.slow
def test_tops_by_hand(sized):  # noqa: F811
    a = sized["answer"]
    tops, joints = {t["host_id"]: t for t in a["wc_tops"]["columns"]}, {j["wind_column"]: j for j in a["wc_tops"]["joints"]}
    assert sorted(tops) == ["WF1", "WF2", "WF3", "WL1", "WL2", "WL3"]
    assert {g["z"] for g in sized["out"]["members"] if g["role"] == "gable_girt"} == {1250.0, 2500.0, 3750.0, 5000.0, 6200.0}
    under = 6268.354 + 10 * math.sqrt(1.01)
    assert tops["WF1"]["trim_end"] == pytest.approx(35 - 10 * math.sqrt(1.01), abs=1e-3)
    assert tops["WF2"]["length"] == pytest.approx([6868.354, 6730.0], abs=1e-3)
    assert (joints["WF1"]["bolt_z"], joints["WF1"]["gap"], joints["WF2"]["bolt_z"], joints["WF2"]["gap"]) == (6195.0, 35.0, 6655.0, 70.0)
    assert joints["WF1"]["lever"] == pytest.approx(under + 0.3 - 6195, abs=1e-3)
    assert joints["WF1"]["slot"]["up"] == pytest.approx(28.7 + (77 - 28.7 - 24.23) / 2, abs=0.01)
    assert all(j["governing"]["U"] <= 1.0 for j in joints.values()) and joints["WF2"]["governing"]["U"] == pytest.approx(0.697, abs=2e-3)
    # nothing touches over the whole movement: the rafter down, the column's top and the washer stay below it
    for w, j in joints.items():
        t = next(r for r in sized["eave"]["wind_column_tops"] if r["wind_column"] == w)["slot"]
        steel = 6800.0 if w[2] == "2" else under
        assert steel - t["delta_down"] > tops[w]["length"][1] and j["slot"]["up"] > t["delta_down"] + 9 and j["slot"]["down"] > t["delta_up"] + 9
        sw = next(p for p in a["parts"] if p["id"] == f"{w}-T-SW")
        assert sw["centre"][2] + sw["length"] / 2 < steel - 0.6 - t["delta_down"] - (0 if w[2] == "2" else 5)
        assert sw["length"] / 2 >= max(j["slot"]["up"], j["slot"]["down"])                       # it covers the slots
    clip = next(p for p in a["parts"] if p["id"] == "WF2-T-CL")
    assert clip["weld_to"] == "F1-R-EP-F1-RB" and clip["centre"] == [0.0, 12008.0, 6680.0]
    # the stiffener's upper part ends 3 + 50 = 53 from the web's middle; the roof rod's skew edge passes at about 77 - 14 = 63
    st = next(p for p in a["parts"] if p["id"] == "WF1-T-ST2")
    assert st["length"] == 300 and [300.0, 5.0] in st["outline"] and [200.0, 5.0] in st["outline"] and st["centre"][0] == 48.0
    # the last wall mirrors the first about the building's middle (x 12000)
    wl = next(p for p in a["parts"] if p["id"] == "WL1-T-CL")
    assert wl["centre"][0] == 24000.0 and wl["centre"][1:] == next(p for p in a["parts"] if p["id"] == "WF1-T-CL")["centre"][1:]


@pytest.mark.slow
def test_tops_refused(sized):  # noqa: F811
    """NEGATIVE CONTROLS: the row back at 6250; no slot result; a force the bolts do not carry. The cap plate then stays."""
    ep = [p for p in sized["full"]["parts"] if p["kind"] == "end_plate"]
    out = copy.deepcopy(sized["out"])
    for c in out["cleats"]:
        if c["line"] in ("GF6200", "GL6200"):
            c["start"][2] += 50.0
    r = wind_column_tops(out, sized["eave"], ep)
    assert [t["host_id"] for t in r["columns"]] == ["WF2", "WL2"] and all("cleat" in n["why"] for n in r["not_modelled"]) and len(r["not_modelled"]) == 4
    ea = copy.deepcopy(sized["eave"])
    ea["wind_column_tops"][0]["slot"] = None
    ea["wind_column_tops"][1]["F"] *= 2
    why = {n["host_id"]: n["why"] for n in wind_column_tops(sized["out"], ea, ep)["not_modelled"]}
    assert "slot" in why["WF1"] and "one bolt" in why["WF2"] and len(why) == 2


@pytest.mark.slow
def test_weld_rows(sized):  # noqa: F811
    a = sized["answer"]
    w = {x["id"]: x for x in a["welds"]}
    # the knee end plates' own welds (missing before 2026-12-23): 10 knees x 3; flanges 4 lines x 200; web 487.33 deep zone split
    knee = [x for x in w if "-EP-W" in x and x.split("-")[1] in ("KA", "KB")]
    assert len(knee) == 30 and (w["F2-KA-EP-WF"]["leg"], w["F2-KA-EP-WF"]["length"]) == (8.0, 800.0)
    k = next(j for j in sized["ep"]["joints"] if j["joint"] == "F2-KA")["welds"]["web"]
    assert w["F2-KA-EP-WS"]["length"] == pytest.approx(2 * k["shear"]["length"]) and w["F2-SA1-EP1-WS"]["length"] == 124.0   # CJP: once
    # flange to web: WF1's 6268.4 long column, one side, two flanges
    m = {x["id"]: x for x in a["member_welds"]}
    assert m["WF1-FW1"]["length"] == pytest.approx(2 * 6268.354, abs=0.01) and m["WF1-FW1"]["sides"] == 1 and m["WF1-FW1"]["leg"] == 5.0
    assert {x["host_id"] for x in a["member_welds"]} == {x["id"] for x in sized["out"]["members"] if x.get("section")}
    # cleats: one row each, blank when the cleat has no host
    cl = a["cleat_welds"]
    assert len(cl) == len(sized["out"]["cleats"]) and all((x["leg"] is None) == (x["host_id"] is None) for x in cl)
    # NEGATIVE CONTROL: a weld that is not designed has no size, never a value
    wr = copy.deepcopy(sized["wr"])
    r = next(x for x in wr["flange_web"] if x["member"] == "WF1")
    r["segments"][0]["status"] = "FAILS"
    bad = next(x for x in P.member_weld_rows(sized["out"], wr) if x["id"] == "WF1-FW1")
    assert bad["leg"] is None and bad["status"] == "NOT DESIGNED"
