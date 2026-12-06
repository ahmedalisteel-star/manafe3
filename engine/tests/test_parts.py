# Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE).
"""F2 step 1 (user 2026-12-06): the column part list (engine/connections/parts.py) and the frame-base rod layout 100 x 120
(BaseSettings.frame_rods). Every expected number is hand-worked here from the geometry, not read from the code:

Column F2-CA: line point (6000, 0), rotation 270 -> depth +Y, width -X; base section d 320, bf 200, tf 10, tw 6; plate
370 x 250 x 12. Plate centre (6000, 160), top at z 0 -> centre z -6. Rods 100 along Y x 120 across X:
(6000 -+ 60, 160 -+ 50) = (6060, 110), (6060, 210), (5940, 110), (5940, 210). Rod to plate edge 185 - 50 = 135 along,
125 - 60 = 65 across. Plate washers 63.5 x 7.9 on the plate: centre z 3.95.
Column F2-CB: (6000, 24000), rotation 90 -> depth -Y: centre (6000, 23840).
Wind column WF1: (-100, 6000), rotation 180 -> depth +X, d 316: centre x -100 + 158 = 58. Independent check: the
generator's cap plate WF1-CAP runs x -120 ... 236 (centre 58); WL1 (24100, rotation 0): 24100 - 158 = 23942 = the centre
of WL1-CAP 24120 ... 23764. Frame columns: the generator starts rafter A at y = 0 + 495 (the column depth at the eave)
and rafter B at 24000 - 495 = 23505, the same depth direction.
Base welds (the welds result) checked longhand: frame flanges 2 x 200 + 2 x (200 - 6) = 788, web 2 x (320 - 2 x 10) =
600, total 1388; wind columns 2 x 150 + 2 x (150 - 6) = 588 + 2 x (316 - 2 x 8) = 600 -> 1188.
Inside-rod plate t (DG 1 cantilever, t ~ sqrt(lever / b_eff), b_eff = (2 lever + s_along) / 2): rods 80 x 100 -> lever
47, b_eff 87; 100 x 120 -> lever 57, b_eff 107: t_new = t_old x sqrt((57/107) / (47/87)) = 0.9930 t_old (9.63 -> 9.56).
NEGATIVE CONTROLS: frame_rods None -> the rods go back to 80 x 100 at the hand positions; a rotation flipped 270 -> 90 puts
the plate at y -160; frame_rods 300 x 120 (does not fit between the flanges: 150 + 45 > 150) -> every frame base refused and listed NOT
MODELLED, no plate. frame_rods works as a MINIMUM (max of the rule and the setting): 60 x 60 keeps the rule's 80 x 100."""
from __future__ import annotations

import json
import math

import pytest

from engine.connections import parts as P
from engine.connections.baseplates import BaseSettings, building_bases, frame_rod_layout, layout_geometry

SEC = {"d": 320.0, "bf": 200.0, "tf": 10.0, "tw": 6.0}


def test_frame_rod_layout_longhand_and_refusals():
    g = frame_rod_layout(layout_geometry(SEC, 20.0, "inside"), SEC, (100.0, 120.0))
    assert g["fits"] and (g["s_along_d"], g["s_across"], g["f"], g["lever_to_web"], g["N"], g["B"]) == (100, 120, 50, 57, 370, 250)
    low = frame_rod_layout(layout_geometry(SEC, 20.0, "inside"), SEC, (60.0, 60.0))   # a minimum: the rule's 80 x 100 stays
    assert low["fits"] and (low["s_along_d"], low["s_across"]) == (80, 100)
    big = frame_rod_layout(layout_geometry(SEC, 30.0, "inside"), SEC, (100.0, 120.0))  # M30: 4 d = 120 > 100 along the depth
    assert big["s_along_d"] == layout_geometry(SEC, 30.0, "inside")["s_along_d"] == 120
    shallow = {"d": 200.0, "bf": 200.0, "tf": 10.0, "tw": 6.0}            # 50 + 45 = 95 > 200/2 - 10 = 90
    g2 = frame_rod_layout(layout_geometry(shallow, 20.0, "inside"), shallow, (100.0, 120.0))
    assert not g2["fits"] and "do not fit between the flanges" in g2["why"]
    with pytest.raises(ValueError):
        BaseSettings(frame_rods=(100.0,)).check()
    assert BaseSettings.from_dict({"frame_rods": [100, 120]}).frame_rods == (100, 120)


def test_depth_frame_four_rotations():
    assert P.depth_frame({"rotation": 270.0}) == ((0.0, 1.0), (-1.0, 0.0))
    assert P.depth_frame({"rotation": 90.0}) == ((0.0, -1.0), (1.0, 0.0))
    assert P.depth_frame({"rotation": 180.0})[0] == (1.0, 0.0)
    assert P.depth_frame({"rotation": 0.0})[0] == (-1.0, 0.0)


@pytest.fixture(scope="module")
def sized():
    from engine.analysis.building_analysis import analyse_building
    from engine.connections.joints import building_joints
    from engine.connections.welds import building_welds
    from engine.peb.building import BuildingInput, peb_building, resolve
    from engine.peb.builtup_frame import BuiltUpSizes
    from engine.peb.loads_input import LoadsInput
    from engine.tests.test_app_fixtures import FIX
    fx = json.loads((FIX / "building1-sized.json").read_text(encoding="utf-8"))
    b0, li = BuildingInput(**fx["building"], sizes=BuiltUpSizes(**fx["sizes"])), LoadsInput(**fx["loads"])
    b, _ = resolve(b0)
    out = peb_building(b)
    an = analyse_building(b, li)
    jr = building_joints(b0, li, analysis=an, out=out)
    bs = building_bases(jr, out, BaseSettings(), analysis=an)
    wr = building_welds(jr, out, an, bs, base_settings=BaseSettings(), li=li)
    return {"out": out, "an": an, "jr": jr, "bs": bs, "wr": wr, "list": P.column_parts(out, bs, wr)}


def _part(lst, pid):
    return next(p for p in lst["parts"] if p["id"] == pid)


@pytest.mark.slow
def test_column_base_positions_by_hand(sized):
    lst = sized["list"]
    a = _part(lst, "F2-BA-BP")
    assert (a["host_id"], a["profile"], a["length"], a["width"], a["t"]) == ("F2-CA", "PL12x250", 370, 250, 12)
    assert a["centre"] == [6000.0, 160.0, -6.0] and a["length_dir"] == [0.0, 1.0, 0.0]
    assert [h["at"][:2] for h in a["holes"]] == [[6060.0, 110.0], [6060.0, 210.0], [5940.0, 110.0], [5940.0, 210.0]]
    assert all(h["d"] == 39.7 and h["at"][2] == 0.0 for h in a["holes"])
    # edge distances: rod to plate edge along the depth and across
    along = min(abs((h["at"][1] - a["centre"][1])) for h in a["holes"])
    across = min(abs((h["at"][0] - a["centre"][0])) for h in a["holes"])
    assert (a["length"] / 2 - along, a["width"] / 2 - across) == (135.0, 65.0)
    b = _part(lst, "F2-BB-BP")
    assert b["centre"][:2] == [6000.0, 23840.0]
    w = _part(lst, "F2-BA-PW1")
    assert (w["profile"], w["centre"], w["hole"]) == ("PL7.9x63.5", [6060.0, 110.0, 3.95], None)
    wf = _part(lst, "WF1-B-BP")
    assert wf["centre"][:2] == [58.0, 6000.0] and (wf["length"], wf["width"]) == (370, 200)
    assert [h["at"][:2] for h in wf["holes"]] == [[25.5, 5955.0], [90.5, 5955.0], [25.5, 6045.0], [90.5, 6045.0]]
    wl = _part(lst, "WL1-B-BP")
    assert wl["centre"][0] == 23942.0


@pytest.mark.slow
def test_depth_direction_against_the_generator(sized):
    mem = {m["id"]: m for m in sized["out"]["members"] if m.get("id")}
    for wc in ("WF1", "WF2", "WF3", "WL1", "WL2", "WL3"):
        cap = mem[f"{wc}-CAP"]
        plate = _part(sized["list"], f"{wc}-B-BP")
        assert plate["centre"][0] == pytest.approx((cap["start"][0] + cap["end"][0]) / 2, abs=1e-6)
    for line in "12345":
        for side in "AB":
            col, raf = mem[f"F{line}-C{side}"], mem[f"F{line}-R{side}"]
            dep, _ = P.depth_frame(col)
            assert col["start"][1] + 495.0 * dep[1] == pytest.approx(raf["start"][1], abs=1e-6)


@pytest.mark.slow
def test_counts_welds_and_not_modelled(sized):
    lst = sized["list"]
    assert lst["counts"] == {"base_plate": 16, "plate_washer": 64, "anchor_hole": 64, "weld": 16 + 64}
    w = {r["id"]: r for r in lst["welds"]}
    assert (w["F2-BA-W1"]["leg"], w["F2-BA-W1"]["length"], w["F2-BA-W1"]["lengths"]["flanges"], w["F2-BA-W1"]["lengths"]["web"]) == (5.0, 1388.0, 788.0, 600.0)
    assert (w["WF1-B-W1"]["lengths"]["flanges"], w["WF1-B-W1"]["lengths"]["web"], w["WF1-B-W1"]["length"]) == (588.0, 600.0, 1188.0)
    assert w["F2-BA-WW1"]["leg"] is None and "BLANK" in w["F2-BA-WW1"]["note"]
    what = [n["what"] for n in lst["not_modelled"]]
    assert what.count("anchor rods") == 16 and what.count("frame-column cap plate") == 10
    assert sum(1 for x in what if x.startswith("knee column parts")) == 10
    assert all(p["not_for_issue"] and not p["designed"] for p in lst["parts"])


@pytest.mark.slow
def test_frame_rods_keep_plate_and_status_old_new(sized):
    """Old (the rule, 80 x 100) -> new (100 x 120): plate 370 x 250 x 12 and every status unchanged; t_inside by the
    longhand ratio."""
    old = building_bases(sized["jr"], sized["out"], BaseSettings(frame_rods=None), analysis=sized["an"])
    o = {x["joint"]: x for x in old["bases"]}
    k = math.sqrt((57 / 107) / (47 / 87))
    for x in sized["bs"]["bases"]:
        y = o[x["joint"]]
        assert (x["t"], x["status"], x["geometry"]["N"], x["geometry"]["B"]) == (y["t"], y["status"], y["geometry"]["N"], y["geometry"]["B"])
        if x["type"] == "base":
            assert (y["geometry"]["s_along_d"], y["geometry"]["s_across"]) == (80, 100)
            assert (x["geometry"]["s_along_d"], x["geometry"]["s_across"]) == (100, 120)
            assert x["t_inside"] == pytest.approx(y["t_inside"] * k, abs=0.006)
        else:                                                     # wind-column bases keep the rule
            assert x["geometry"]["s_along_d"] == y["geometry"]["s_along_d"] == 65
    assert {x["joint"]: x["t_inside"] for x in sized["bs"]["bases"] if x["joint"] in ("F1-BA", "F1-BB", "F2-BA")} == {
        "F1-BA": 7.99, "F1-BB": 7.15, "F2-BA": 9.56}


@pytest.mark.slow
def test_negative_controls(sized):
    # 1) frame_rods None: the part list follows the base result back to 80 x 100
    old = building_bases(sized["jr"], sized["out"], BaseSettings(frame_rods=None), analysis=sized["an"])
    a = _part(P.column_parts(sized["out"], old, sized["wr"]), "F2-BA-BP")
    assert [h["at"][:2] for h in a["holes"]] == [[6050.0, 120.0], [6050.0, 200.0], [5950.0, 120.0], [5950.0, 200.0]]
    # 2) a flipped rotation moves the plate out of the building
    col = next(m for m in sized["out"]["members"] if m.get("id") == "F2-CA")
    base = next(x for x in sized["bs"]["bases"] if x["joint"] == "F2-BA")
    flipped, _ = P.base_parts(base, {**col, "rotation": 90.0}, None)
    assert flipped[0]["centre"][:2] == [6000.0, -160.0]
    # 3) frame rods that do not fit between the flanges: every frame base refused, no plate, listed NOT MODELLED
    bad = building_bases(sized["jr"], sized["out"], BaseSettings(frame_rods=(300.0, 120.0)), analysis=sized["an"])
    lst = P.column_parts(sized["out"], bad, sized["wr"])
    assert lst["counts"]["base_plate"] == 6                               # the 6 wind-column bases only
    assert sum(1 for n in lst["not_modelled"] if n["what"] == "base plate") == 10
