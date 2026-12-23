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
from engine.connections.eave_transfer import EaveSettings, _shares, building_eave_transfer
from engine.connections.endplates import building_endplates
from engine.connections.post_top import VERIFIED, brace_rows, gauge_for, post_checks, post_tops
from engine.connections.wc_top import ridge_checks, wind_column_tops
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
    assert len(tops) == 10 and {w for w, r in tops.items() if r["status"] == "DESIGNED"} == set(tops)
    assert {w for w, r in tops.items() if r["ridge"]} == {"WF3", "WL3"}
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
    assert not pt["not_modelled"]                                           # the ridge columns: test_ridge_joint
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


def test_ridge_checks_by_hand():
    d = {"Vx": 17.75, "Vy": 0.0, "T": 11.422, "P": 26.394}
    kw = dict(tw_col=6.0, fu_col=490.0, edge_col=40.0)
    r = ridge_checks(d, 60.0, EaveSettings(), **kw)
    # one of two M16 at 70: 17.75 / 2 = 8.875 sideways; 26.394 / 2 + 17.75 x 60 / 70 = 28.411 up and down: 29.765 kN on 54.29
    b = U(r, "one bolt in shear")
    assert b["demand"] == pytest.approx(29.765, abs=2e-3) and b["U"] == pytest.approx(29.765 / 54.29, abs=1e-3)
    # web tear-out: 40 - 9 = 31, 1.2 x 31 = 37.2 < 2.4 x 16 = 38.4: 0.75 x 37.2 x 6 x 490 = 82.03 kN
    assert U(r, "column web")["capacity"] == pytest.approx(82.026, abs=1e-2)
    # clip PL10x150, Fy 355: K L / r = 2.1 x 60 / 2.8868 = 43.65, Fe = 1036.1, 0.658^(355 / 1036.1) = 0.8664: 0.9 x 1500 x 0.3076 = 415.2
    assert U(r, "clip in compression")["capacity"] == pytest.approx(415.2, abs=0.4)
    # NEGATIVE CONTROL: three times the lever and the bolt fails
    assert U(ridge_checks(d, 180.0, EaveSettings(), **kw), "one bolt in shear")["U"] > 1.0


@pytest.mark.slow
def test_ridge_joint(pb):
    j = {q["joint"]: q for q in pb["ep"]["joints"] if q["type"] == "end_rafter_ridge"}
    assert set(j) == {"EF-R", "EL-R"} and all(q["status"] == "DESIGNED" for q in j.values())
    a = pb["full"]
    pl = sorted((p for p in a["parts"] if p.get("joint") == "EF-R"), key=lambda p: p["centre"][1])
    # two plumb PL15 back to back on the ridge line y 12000, their tops at the apex 6000 + 0.1 x 12000 = 7200
    assert [(p["centre"][1], p["profile"], p["host_id"]) for p in pl] == [(11992.5, "PL15x250", "EFRA"), (12007.5, "PL15x250", "EFRB")]
    assert all(p["centre"][2] + p["length"] / 2 == pytest.approx(7200, abs=0.01) for p in pl)
    bottom = 7200 - pl[0]["length"]
    assert bottom == 6805.0 and sum(b["joint"] == "EF-R" for b in a["bolts"]) == 6
    # the column under them: 20 clear, 6785, its bolts 40 lower; the clip against the uphill side of its 6 web (3 + 10 / 2), under plate B
    col = next(c for c in a["wc_tops"]["columns"] if c["host_id"] == "WF3")
    assert col["bolted"] and col["length"] == pytest.approx([6868.354, bottom - 20], abs=1e-3)
    clip = next(p for p in a["parts"] if p["id"] == "WF3-T-CL")
    assert clip["weld_to"] == "EF-R-EP-EFRB" and clip["centre"] == [0.0, 12008.0, bottom - clip["length"] / 2] and "slots" not in clip
    h = [x for x in a["holes"] if x["joint"] == "WF3-T"]
    assert len(h) == 4 and {x["d"] for x in h} == {18.0} and {(x["at"][0], x["at"][2]) for x in h} == {(-35.0, 6745.0), (35.0, 6745.0)}
    # M16 through 6 + 10: + 3 + 14.8 + 4 = 37.8 -> 40, ordinary nuts, no plate washer
    b = [x for x in a["bolts"] if x["joint"] == "WF3-T"]
    assert [(x["length"], x["nut"]) for x in b] == [(40.0, "ISO 4032")] * 2 and not any(p["kind"] == "slot_washer" for p in a["parts"])


@pytest.mark.slow
def test_ridge_joint_refused(pb):
    """NEGATIVE CONTROLS: no ridge plates: the column's top is not evaluated, never a pass; a force the bolts do not carry is not drawn."""
    ep = {**pb["ep"], "joints": [q for q in pb["ep"]["joints"] if q["type"] != "end_rafter_ridge"]}
    ea = building_eave_transfer(pb["b"], pb["jr"], pb["out"], pb["an"], ep)
    r = next(x for x in ea["wind_column_tops"] if x["wind_column"] == "WF3")
    assert r["status"] == "PARTIAL" and any("NOT EVALUATED" in n for n in r["notes"])
    ea = copy.deepcopy(pb["ea"])
    next(x for x in ea["wind_column_tops"] if x["wind_column"] == "WF3")["demand"]["P"] = 200.0
    got = wind_column_tops(pb["out"], ea, pb["full"]["parts"])
    assert [c["host_id"] for c in got["columns"]] == ["WL3"] and any(n["host_id"] == "WF3" for n in got["not_modelled"])
