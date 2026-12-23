# Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE).
"""Item 14 (2026-12-23): an end wall that is not expandable: the end rafter bolted on its wind columns (engine/connections/post_top.py),
the wind columns' push on the flange braces, the end rafter's splice plates and its eave nodes. Hand arithmetic below; no other
program has checked these rules, so they stay VERIFIED False."""
import copy
import json
import math
from pathlib import Path

import pytest

from engine.connections import parts as P
from engine.connections.eave_transfer import _shares, building_eave_transfer
from engine.connections.endplates import building_endplates
from engine.connections.post_top import VERIFIED, brace_rows, gauge_for, post_checks, post_tops
from engine.peb.builtup_frame import default_sizes
from engine.peb.endwall import _er_segments

COL = {"hw": 300.0, "tw": 6.0, "bf": 150.0, "tf": 8.0, "grade": "S355JR"}
RAF = {"hw": 300.0, "tw": 6.0, "bf": 200.0, "tf": 10.0, "grade": "S355JR", "end_distance": 6000.0}


def U(rows, words):
    return next(r for r in rows if words in r["name"])


def test_gauge():
    assert (gauge_for(200, 6), gauge_for(150, 6), gauge_for(163, 6)) == (100.0, 90.0, 100.0)
    with pytest.raises(ValueError, match="no room"):                      # NEGATIVE CONTROL: 120 - 2 x 30 = 60, (60 - 6) / 2 = 27 < 30
        gauge_for(120, 6)


def test_post_checks_by_hand():
    rows, g = post_checks({"Vx": 24.0, "Vy": 7.0, "T": 20.0, "P": 31.0}, COL, RAF)
    assert g == {"gauge": 100.0, "pitch": 90.0, "bolts": 4, "d0": 18.0, "cap_width": 190.0} and not any(VERIFIED.values())
    # shear: sqrt(24^2 + 7^2) / 4 = 6.25 kN on one M16 8.8 (threads in): 0.75 x 0.45 x 800 x 201.06 = 54.29 kN
    s = U(rows, "one bolt in shear")
    assert s["demand"] == 6.25 and s["capacity"] == pytest.approx(54.29, rel=0.03)
    # tear-out on the rafter flange: edge (200 - 100) / 2 = 50, lc = 50 - 9 = 41 -> 1.2 x 41 = 49.2 > 2.4 x 16 = 38.4: 0.75 x 38.4 x 10 x Fu
    assert U(rows, "tear-out on the rafter's flange")["capacity"] == pytest.approx(0.75 * 38.4 * 10 * 0.470, rel=0.05)
    # J10.2 inside the member: Fy tw (5 k + lb), lb = 6 + 2 x 10 = 26: 355 x 6 x (50 + 26) = 161.9 kN; at the end 2.5 k: 108.6
    y = "rafter web yielding"
    assert U(rows, y)["capacity"] == pytest.approx(161.88, abs=0.01) and U(rows, y)["U"] == pytest.approx(31 / 161.88, abs=1e-4)
    end, _ = post_checks({"Vx": 24.0, "Vy": 7.0, "T": 20.0, "P": 31.0}, COL, {**RAF, "end_distance": 100.0})
    assert U(end, y)["capacity"] == pytest.approx(355 * 6 * (25 + 26) / 1000, abs=0.01)
    assert U(end, "crippling")["capacity"] == pytest.approx(U(rows, "crippling")["capacity"] / 2, abs=0.001)
    # NEGATIVE CONTROL: ten times the uplift on the same bolts fails by prying
    bad, _ = post_checks({"Vx": 24.0, "Vy": 7.0, "T": 400.0, "P": 31.0}, COL, RAF)
    assert max(r["U"] for r in bad) > 1.0


def test_shares_of_the_push():
    pts = [0.0, 1000.0, 3000.0]
    assert _shares(250.0, pts) == {0.0: 0.75, 1000.0: 0.25} and _shares(1000.0, pts) == {1000.0: 1.0, 3000.0: 0.0}
    assert _shares(3500.0, pts) == {1000.0: 0.25, 3000.0: 1.25}             # past the last brace: a lever
    assert _shares(10.0, [5.0]) == {5.0: 1.0} and _shares(10.0, []) == {}


def test_one_bolt_at_the_purlin_is_not_enough():
    b = {"start": [0.0, 0.0, 0.0], "end": [360.0, 0.0, 360.0], "profile": "L50x5", "material": "S355"}
    hole = lambda e: {"end": e}
    two = brace_rows(14.70, {**b, "holes": [hole("secondary"), hole("secondary"), hole("frame")]}, (2.0, 350.0, 420.0))
    one = brace_rows(14.70, {**b, "holes": [hole("secondary"), hole("frame")]}, (2.0, 350.0, 420.0))
    assert two[0]["demand"] == pytest.approx(14.70 * math.sqrt(2), abs=0.001)
    w = "bearing on the purlin web"
    assert U(one, w)["U"] == pytest.approx(2 * U(two, w)["U"], abs=1e-3) and U(one, w)["U"] > 1.0 > U(two, w)["U"]
    assert U(brace_rows(14.70, {**b, "holes": [hole("secondary")]}, None), w)["U"] == math.inf        # no purlin: never a pass


def test_splice_clear_of_the_posts():
    z = default_sizes(24000)
    c = math.sqrt(1.01)
    lengths = lambda posts: [round(s["length"], 1) for s in _er_segments(12000 * c, z, None, posts)]
    assert lengths([]) == [6029.9, 6029.9]                                 # the middle
    assert lengths([6000 * c]) == [7537.4, 4522.4]                         # a post there: a quarter of the half toward the ridge
    assert lengths([4000 * c, 8000 * c]) == [6029.9, 6029.9]               # NEGATIVE CONTROL: posts far from it change nothing


@pytest.fixture(scope="module")
def pb():
    """building1-sized with both end walls NOT expandable."""
    from engine.analysis.building_analysis import analyse_building
    from engine.connections.baseplates import BaseSettings, building_bases
    from engine.connections.joints import building_joints
    from engine.connections.stability_braces import building_stability_braces
    from engine.connections.welds import building_welds
    from engine.peb.building import BuildingInput, peb_building, resolve
    from engine.peb.builtup_frame import BuiltUpSizes
    from engine.peb.loads_input import LoadsInput
    fx = json.loads((Path(__file__).resolve().parents[2] / "fixtures/manafe3/building1-sized.json").read_text(encoding="utf-8"))
    b0 = BuildingInput(**{**fx["building"], "end_first": "rafter", "end_last": "rafter"}, sizes=BuiltUpSizes(**fx["sizes"]))
    li = LoadsInput(**fx["loads"])
    b, _ = resolve(b0)
    out = peb_building(b)
    an = analyse_building(b, li)
    jr = building_joints(b0, li, analysis=an, out=out)
    ep = building_endplates(jr, out)
    ea = building_eave_transfer(b, jr, out, an, ep)
    bs = building_bases(jr, out, BaseSettings(), analysis=an)
    wr = building_welds(jr, out, an, bs, base_settings=BaseSettings(), li=li)
    sb = building_stability_braces(jr, out, an, li, b=b)
    full = P.complete_parts(P.column_parts(out, bs, wr, ep), out, bs, wr, ea, sb["cleats"])
    return dict(b=b, li=li, out=out, an=an, jr=jr, ep=ep, ea=ea, wr=wr, full=full)


@pytest.mark.slow
def test_eave_nodes_and_post_tops(pb):
    er = {m["id"] for m in pb["out"]["members"] if m["role"] == "end_rafter"}
    nodes = [r for r in pb["ea"]["eave"] if r["rafter"] in er]
    assert len(nodes) == 4 and all(r["status"] == "DESIGNED" and r["a"] == 993.2 for r in nodes)
    tops = {r["wind_column"]: r for r in pb["ea"]["wind_column_tops"]}
    assert len(tops) == 10 and {w for w, r in tops.items() if r["status"] == "DESIGNED"} == {f"W{e}{n}" for e in "FL" for n in (1, 2, 4, 5)}
    assert all(tops[w]["status"] == "PARTIAL" and tops[w]["ridge"] for w in ("WF3", "WL3"))
    assert all(c["U"] <= 1.0 for r in tops.values() for c in r["checks"])
    # WF2 pushes 14.70 kN into the brace beside it (13.06 its own share + 1.64 from the ridge column's lever): x sqrt 2 along the 45 deg angle
    row = next(c for c in tops["WF2"]["checks"] if "compression on the gauge line" in c["name"])
    assert row["demand"] == pytest.approx(14.70 * math.sqrt(2), rel=2e-3)
    # NEGATIVE CONTROL: no flange braces on the end rafters: the push goes nowhere, inf, never a pass
    out = copy.deepcopy(pb["out"])
    out["members"] = [m for m in out["members"] if not (m["role"] == "flange_brace" and m["host"].startswith("rafter"))]
    bad = building_eave_transfer(pb["b"], pb["jr"], out, pb["an"], pb["ep"])["wind_column_tops"]
    assert all(any(c["U"] == math.inf for c in r["checks"]) and r["status"] != "DESIGNED" for r in bad)


@pytest.mark.slow
def test_post_parts(pb):
    pt = post_tops(pb["out"], pb["ea"])
    assert (len(pt["posts"]), len(pt["bolts"]), len(pt["holes"]), len(pt["welds"])) == (8, 32, 64, 8)
    assert {n["host_id"] for n in pt["not_modelled"]} == {"WF3", "WL3"} and all("ridge" in n["why"] for n in pt["not_modelled"])
    # M16: grip 10 + 10, + 3 + 14.8 + 4 = 41.8 -> 45
    assert {b["length"] for b in pt["bolts"]} == {45.0} and {b["grade"] for b in pt["bolts"]} == {"8.8"}
    # positions by hand at WF2 (y 6000, the cap's middle 5999.5): two each side, 90 apart up the slope, 100 across the web
    h = [x["at"] for x in pt["holes"] if x["kind"] == "post_cap_hole" and x["joint"] == "WF2-T"]
    assert sorted({x[0] for x in h}) == [-50.0, 50.0]
    ys = sorted({x[1] for x in h})
    assert ys[1] - ys[0] == pytest.approx(90 / math.sqrt(1.01), abs=2e-3) and sum(ys) / 2 == pytest.approx(5999.5, abs=0.01)
    # NEGATIVE CONTROL: a failed bolt check is not drawn
    ea = copy.deepcopy(pb["ea"])
    rec = next(r for r in ea["wind_column_tops"] if r["wind_column"] == "WF2")
    next(c for c in rec["checks"] if c["key"] == "post")["U"] = 1.2
    bad = post_tops(pb["out"], ea)
    assert len(bad["posts"]) == 7 and any(n["host_id"] == "WF2" and "1.20" in n["why"] for n in bad["not_modelled"])


@pytest.mark.slow
def test_end_rafter_splice_and_web_weld(pb):
    s = {j["joint"]: j for j in pb["ep"]["joints"] if j["type"] == "end_rafter_splice"}
    assert set(s) == {"EFRA-S1", "EFRB-S1", "ELRA-S1", "ELRB-S1"} and all(j["status"] == "DESIGNED" for j in s.values())
    j = s["EFRA-S1"]
    f = next(x for x in pb["jr"]["joints"] if x["id"] == "EFRA-S1")["forces"]
    # M + T x lever / 2, the lever between the flange centres 320 - 10 = 310
    assert j["demands"]["+M"]["Mu_eq"] == pytest.approx(f["M_abs"] + f["P_abs"] * 0.310 / 2, abs=2e-3)
    pl = [p for p in pb["full"]["parts"] if p.get("joint") == "EFRA-S1"]
    bl = [b for b in pb["full"]["bolts"] if b.get("joint") == "EFRA-S1"]
    # two plates; bolts: grip 2 x 15 + 3 + 18 + 5 = 56 -> 60
    assert len(pl) == 2 and {p["host_id"] for p in pl} == {"EFRA"} and len(bl) == 6 and {(b["d"], b["length"]) for b in bl} == {(20.0, 60.0)}
    c = math.sqrt(1.01)
    mid = [sum(p["centre"][k] for p in pl) / 2 for k in range(3)]
    assert abs(mid[1] / c - 7500 / c) < 25                                  # at the splice (y 7500; the plate hangs square to the slope)
    # the web weld: the largest reaction on the bottom flange over the lesser of the bolts' pitch and the cap's spread 10 + 5 x 15 = 85
    fw = {r["member"]: r for r in pb["wr"]["flange_web"] if r["role"] == "end_rafter"}
    assert len(fw) == 4 and all(r["status"] == "DESIGNED" for r in fw.values())
    g = fw["EFRA"]["segments"][0]["governing"]
    assert g["R_post"] == max(abs(r["column_P"]["WF2"]) for r in pb["an"]["end_frames"][0]["results"].values() if r["set"] == "LRFD")
    assert g["p_local"] == pytest.approx(g["R_post"] * 1000 / 85, abs=0.02)
    # and an unevaluated splice is NOT EVALUATED, never drawn
    jr = copy.deepcopy(pb["jr"])
    next(x for x in jr["joints"] if x["id"] == "EFRA-S1").update(status="NOT EVALUATED", design=None, forces=None)
    ep = building_endplates(jr, pb["out"])
    assert next(q for q in ep["joints"] if q["joint"] == "EFRA-S1")["status"] == "NOT EVALUATED"
    assert any(n["joint"] == "EFRA-S1" for n in P.rafter_joint_parts(pb["out"], ep)["not_modelled"])
