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

import copy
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
    from engine.connections.eave_transfer import building_eave_transfer
    from engine.connections.endplates import building_endplates
    from engine.connections.stability_braces import building_stability_braces
    from engine.connections.welds import building_welds
    from engine.peb.building import BuildingInput, peb_building, resolve
    from engine.peb.builtup_frame import BuiltUpSizes
    from engine.peb.loads_input import LoadsInput
    from engine.tests.test_app_fixtures import FIX
    fx = json.loads((FIX / "building1-sized.json").read_text(encoding="utf-8"))
    b0, li = BuildingInput(**fx["building"], sizes=BuiltUpSizes(**fx["sizes"])), LoadsInput(**fx["loads"])
    b, _ = resolve(b0)
    out0 = peb_building(b)
    an = analyse_building(b, li)
    cl0 = building_stability_braces(building_joints(b0, li, analysis=an, out=out0), out0, an, li, b=b)["cleats"]
    b, out = P.fit_cleats(b, li, out0, an)       # item 32: 10 cleats PL8 -> PL10
    jr = building_joints(b0, li, analysis=an, out=out)
    bs = building_bases(jr, out, BaseSettings(), analysis=an)
    wr = building_welds(jr, out, an, bs, base_settings=BaseSettings(), li=li)
    ep = building_endplates(jr, out)
    ea = building_eave_transfer(b, jr, out, an, ep)
    cl = building_stability_braces(jr, out, an, li, b=b)["cleats"]
    full = P.column_parts(out, bs, wr, ep)
    answer = P.complete_parts(copy.deepcopy(full), out, bs, wr, ea, cl)
    answer["cleat_sizes"] = P.cleat_size_rows(b, out)
    return {"b": b, "li": li, "out": out, "out0": out0, "cl0": cl0, "an": an, "jr": jr, "bs": bs, "wr": wr, "ep": ep,
            "list": P.column_parts(out, bs, wr), "full": full,
            "eave": ea, "cl": cl, "answer": answer}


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
    assert lst["counts"] == {"base_plate": 16, "plate_washer": 64, "anchor_hole": 64, "knee_hole": 0, "bolt": 0, "weld": 16 + 64}
    w = {r["id"]: r for r in lst["welds"]}
    assert (w["F2-BA-W1"]["leg"], w["F2-BA-W1"]["length"], w["F2-BA-W1"]["lengths"]["flanges"], w["F2-BA-W1"]["lengths"]["web"]) == (5.0, 1388.0, 788.0, 600.0)
    assert (w["WF1-B-W1"]["lengths"]["flanges"], w["WF1-B-W1"]["lengths"]["web"], w["WF1-B-W1"]["length"]) == (588.0, 600.0, 1188.0)
    assert w["F2-BA-WW1"]["leg"] is None and "BLANK" in w["F2-BA-WW1"]["note"]
    # #3 (user 2026-12-08): plate washers LOOSE, field welded on site; the base plate itself is not
    pw = [p for p in lst["parts"] if p["kind"] == "plate_washer"]
    assert len(pw) == 64 and all(p["loose"] and p["field_weld"] for p in pw) and w["F2-BA-WW1"]["site"] is True
    assert not any(p.get("loose") for p in lst["parts"] if p["kind"] != "plate_washer")
    what = [n["what"] for n in lst["not_modelled"]]
    assert what.count("anchor rods") == 16
    # negative control: no end plate result -> every knee's column parts listed NOT MODELLED, no cap / stiffener / hole
    assert sum(1 for x in what if x.startswith("knee column parts")) == 10
    assert not any(p["kind"] in ("cap_plate", "stiffener", "diagonal_stiffener") for p in lst["parts"])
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
            # both t_inside values are rounded to 0.01: the ratio holds to 0.005 (1 + k) (was 0.006, which item 20's slightly
            # changed reactions crossed: 7.99 vs 7.9838, 2026-12-16)
            assert x["t_inside"] == pytest.approx(y["t_inside"] * k, abs=0.005 * (1 + k) + 1e-9)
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



# ---- knee column parts: K1 (a) stepped top, K2 (b) tilted end plate 655, option A, caps (user 2026-12-06) ---------------
# Hand values for building1-sized (and apex: same columns and haunch). Column BU 300-475x6 200x10, eave 6 000, roof 1:10.
# The app draws the inner flange mid-line from (q 315, z 0) to (q 490, z 6 049) (builtup.js segmentPlates, run 2026-12-06:
# bot flange a [0, -315], c [6049, -490]); its outer face (the end plate seat) is 5 sqrt(1 + kq^2) further out:
# kq = 175/6049 = 0.028930, q = 320.002 + 0.028930 z; at the eave inner corner z 6 049.5 -> q 495.017.
# alpha = atan(kq) = 1.6571 deg; the rafter start cut tan(atan 0.1 + alpha) = (0.1 + 0.02893) / (1 - 0.002893) = 0.129304.
# Rafter depth in the plate plane 495 / cos(7.3678 deg) = 499.12 (design line); on the DRAWN flange 500.22 (user
# 2026-12-08); plate up5(500.22 + 2 x 76 = 652.22) = 655 (bottom extension 655 - 76 - 500.22 = 78.78).
# The seat meets the roof line at (495.017, 6 049.502); plate top = +76 along the plate: z 6 049.502 + 76 cos alpha =
# 6 125.47 -> column top at the inner face up5 = 6 130, extension 6 130 - 6 049.5 = 80.5.
# Rows along the plate (s): +40, -(10/0.991743 = 10.08) - 40 = -50.08 (top two, unchanged); the bottom two from the
# bottom flange AS THE APP DRAWS IT (user 2026-12-08, option (a); old 5 600.65 / 5 510.61 from the design depth 499.12):
# its outer face meets the seat at s = -500.22, inner face -490.18 -> rows -450.18, -540.22 -> z 5 599.67, 5 509.50.
# Old plumb plate bottom z 6 049.5 - 497.47 - 76 = 5 476.0: seat there q = 320.002 + 0.02893 x 5 476 = 478.43 -> gap
# 495.017 - 478.43 = 16.59 (NEGATIVE CONTROL: the plumb plate of the design geometry; the tilted plate lies on the seat).
# Caps: inner (497.35 - 100) / cos 5.7106 = 399.33 x 200 x 12; outer 100 / cos = 100.50 x 200 x (15 interior / 12 end).
# Top stiffener PL15 (interior), a square-ended rectangle (user 2026-12-08: no overlap; old 386.68 = mid-plane contact):
# its LOWER face z = roof - 15/cos meets the inner flange's inner face q = 310.0 + kq z at q = (310.0 + 0.02893 (6 000 -
# 15.075)) / (1 - 0.002893) = 484.546; the lower face starts 7.5 sin = 0.746 past the step -> (484.546 - 100 - 0.746) /
# cos = 385.71.
# Bottom stiffener, in line with the bottom flange AS THE APP DRAWS IT (builtup.js: the flange mid-line from the start
# cut x = -0.1 x 490 = -49 at depth 490 to x = 2 400 at depth 315): 5.7106 + atan(175 / 2 449) = 5.7106 + 4.0870 =
# 9.798 deg (old 9.881 from the design line 175 / 2 400). Lengths 464.65 / diagonal 616.44 at 42.71 deg: clear_span's
# own numbers (regression values, not checked by an independent source; VERIFIED False).
# F2 #6 (user 2026-12-08): the ends SHAPED through the thickness onto the faces (gaps closed): the lengths are now at
# mid-thickness = the square length + half of each end's old gap: top 385.71 + 1.94 / 2 = 386.68 (= the old mid-plane
# contact); bottom 464.65 + (2.59 + 3.04) / 2 = 467.46; diagonal 616.44 + (11.08 + 10.45) / 2 = 627.20 (corner to corner).
# Every end's left gap / overlap (residual) is 0.00; the app test checks each shaped corner against the app's own column
# solids (test-manafe3-connparts.mjs, 5b).
# Column mass: old 299.08 kg (the APP's own plateWeights, JavaScript, run 2026-12-06 - an independent implementation);
# new, longhand: + web (487.33 - 100) x 80.5 x 6 + inner flange 80.53 x 200 x 10 - outer part (90 x drop x 6 + drop x 200 x
# 10), drop = t / cos: end frames 12.06 -> +2.49 kg, interior 15.08 -> +2.43 kg.
# Bolt N10: grip 18 + 10 = 28, + 4 + 21.5 + 2 x 3 = 59.5 -> 60.


def _knee(lst, jid, kind=None):
    return [p for p in lst["parts"] if p["joint"] == jid and (kind is None or p["kind"] == kind)]


@pytest.mark.slow
def test_knee_set_out_by_hand(sized):
    full = sized["full"]
    mem = {m["id"]: m for m in sized["out"]["members"] if m.get("id")}
    cp = P.ColumnPlane(mem["F2-CA"], 0.1)
    assert cp.inner_q(0.0, +1) == pytest.approx(320.002, abs=1e-3) and cp.inner_q(6049.5, +1) == pytest.approx(495.017, abs=1e-3)
    r = next(x for x in full["rafter_details"] if x["joint"] == "F2-KA")
    assert r["end_cut"] == [0.1, pytest.approx(0.129304, abs=1e-6)] and r["plate_angle_deg"] == pytest.approx(1.6571, abs=1e-4)
    assert (r["depth_in_plate_plane"], r["end_plate"]["length"], r["end_plate"]["profile"]) == (pytest.approx(500.22, abs=0.01), 655.0, "PL18x250")
    assert r["end_plate"]["top"][2] == pytest.approx(6125.47, abs=0.01) and r["gap"][0] == pytest.approx(16.59, abs=0.01)
    top = next(x for x in full["column_tops"] if x["host_id"] == "F2-CA")
    assert (top["z_top_inner_face"], top["extension"], top["step_q"]) == (6130.0, 80.5, 100.0)
    assert top["inner_face_length"] == [6049.5, 6130.0] and top["outer_face_length"] == [6000.0, pytest.approx(6000 - 15 / math.cos(math.atan(0.1)), abs=1e-3)]
    holes = [h for h in full["holes"] if h["joint"] == "F2-KA"]
    assert sorted({h["at"][2] for h in holes}, reverse=True) == pytest.approx([6089.48, 5999.44, 5599.67, 5509.50], abs=0.01)
    assert len(holes) == 8 and all(h["d"] == 27.0 for h in holes) and {h["at"][0] for h in holes} == {5950.0, 6050.0}
    b = next(x for x in full["bolts"] if x["joint"] == "F2-KA")
    assert (b["label"], b["length"], b["assembly"]) == ("M24 8.8 x 60", 60.0, "column")
    c = {p["id"]: p for p in _knee(full, "F2-KA")}
    assert (c["F2-KA-CAPI"]["profile"], c["F2-KA-CAPI"]["length"]) == ("PL12x200", pytest.approx(399.33, abs=0.01))
    assert (c["F2-KA-CAPO"]["profile"], c["F2-KA-CAPO"]["length"]) == ("PL15x200", pytest.approx(100.50, abs=0.01))
    assert c["F2-KA-STT1"]["length"] == pytest.approx(386.68, abs=0.01) and c["F2-KA-STT1"]["offset_from_flange_centre"] == 2.5
    assert c["F2-KA-STB1"]["angle_deg"] == pytest.approx(9.798, abs=1e-3) and c["F2-KA-STB1"]["length"] == pytest.approx(467.46, abs=0.01)
    dg = c["F2-KA-DG1"]
    assert dg["length"] == pytest.approx(627.20, abs=0.01) and dg["angle_deg"] == pytest.approx(42.71, abs=0.01)
    # F2 #6: the square ends' gaps (batch 1) kept for the record; the shaped ends leave none; the clips where approved
    assert c["F2-KA-STT1"]["square_end_gap"] == pytest.approx(1.94, abs=0.01) and c["F2-KA-STB1"]["square_end_gaps"] == pytest.approx([2.59, 3.04], abs=0.01)
    assert dg["square_end_gaps"] == pytest.approx([11.08, 10.45], abs=0.01)
    shaped = [p for p in full["parts"] if p["kind"] in ("stiffener", "diagonal_stiffener")]
    assert shaped and all(max(p["end_gaps"]) <= 1e-3 and p["shape"]["clip"] == 20.0 for p in shaped)
    assert c["F2-KA-STT1"]["shape"]["clip_ends"] == ["end"] and c["F2-KA-STB1"]["shape"]["clip_ends"] == dg["shape"]["clip_ends"] == ["start", "end"]
    assert c["F2-KA-STT1"]["shape"]["web_side"] == -c["F2-KA-STT2"]["shape"]["web_side"]
    assert r["trim_start"]["k"] == pytest.approx(0.129304, abs=1e-6) and r["end_plate"]["ext_bottom"] == pytest.approx(78.78, abs=0.01)
    e1 = {p["id"]: p for p in _knee(full, "F1-KA")}
    assert e1["F1-KA-CAPO"]["profile"] == "PL12x200" and e1["F1-KA-STT1"]["offset_from_flange_centre"] == 1.0
    assert not _knee(full, "F1-KA", "diagonal_stiffener") and len(_knee(full, "F2-KA", "diagonal_stiffener")) == 2
    # side B is the mirror of side A about the mid-span
    assert c["F2-KA-CAPI"]["centre"][1] + next(p for p in full["parts"] if p["id"] == "F2-KB-CAPI")["centre"][1] == pytest.approx(24000.0, abs=1e-3)


@pytest.mark.slow
def test_knee_weights_counts_welds(sized):
    full = sized["full"]
    tops = {x["host_id"]: x for x in full["column_tops"]}
    web = (487.33 - 100) * 80.5 * 6
    fl = 80.53 * 200 * 10
    for host, drop in (("F1-CA", 12 / math.cos(math.atan(0.1))), ("F2-CA", 15 / math.cos(math.atan(0.1)))):
        longhand = (web + fl - (90 * drop * 6 + drop * 200 * 10)) * 7850e-9
        old, new = tops[host]["kg"]
        assert old == pytest.approx(299.08, abs=0.01) and new - old == pytest.approx(longhand, abs=0.02)
    assert full["counts"] == {"base_plate": 16, "plate_washer": 64, "cap_plate": 20, "stiffener": 40, "diagonal_stiffener": 12,
                              "anchor_hole": 64, "knee_hole": 80, "bolt": 80, "weld": full["counts"]["weld"],
                              # F2 batch 2 (2), option (a), old -> new (2026-12-16): + 30 end plates, 240 holes, 120 bolts
                              "end_plate": 30, "end_plate_hole": 240} | {"bolt": 80 + 120}
    w = {x["id"]: x for x in full["welds"]}
    assert (w["F2-KA-WCI"]["leg"], w["F2-KA-WCI"]["status"]) == (5.0, "NOT DESIGNED") and "J2.4 MINIMUM, NOT DESIGNED" in w["F2-KA-WCI"]["note"]
    assert w["F2-KA-WCO"]["leg"] == 10.0 and w["F1-KA-WCO"]["leg"] == 5.0          # max(5, the stiffener's flange weld)
    assert w["F2-KA-WTC1"]["leg"] is None and (w["F2-KA-WTF1"]["leg"], w["F2-KA-WTF1"]["status"]) == (10.0, "DESIGNED")
    assert not [n for n in full["not_modelled"] if n["what"].startswith("knee")]
    assert all(p["not_for_issue"] and not p["designed"] for p in full["parts"])


@pytest.mark.slow
def test_knee_negative_controls(sized):
    # a knee whose end plate result is not DESIGNED: its column parts NOT MODELLED, the others still listed
    ep = json.loads(json.dumps(sized["ep"]))
    next(k for k in ep["joints"] if k["joint"] == "F2-KA")["status"] = "FAILS"
    lst = P.column_parts(sized["out"], sized["bs"], sized["wr"], ep)
    assert not _knee(lst, "F2-KA") and _knee(lst, "F2-KB")
    assert [n["joint"] for n in lst["not_modelled"] if n["what"].startswith("knee")] == ["F2-KA"]
    # the gap of the plumb plate (16.59) vs the plate on the seat: the hole axes are normal to the seat, not horizontal
    h = next(x for x in sized["full"]["holes"] if x["joint"] == "F2-KA")
    assert h["axis"][1] == pytest.approx(-math.cos(math.atan(175 / 6049)), abs=1e-3) and h["axis"][2] == pytest.approx(0.029, abs=1e-3)


@pytest.mark.slow
def test_design_result_identical_with_knee_detail(sized, monkeypatch):
    """Item-33 style: the Design result (check_building) with the generator output carrying the K1 / K2 detailing equals
    the plain one, byte for byte. NEGATIVE CONTROL: the same extension written into a field Design reads (the column's
    last segment length) changes the Design weight."""
    import copy
    from engine.api import DesignSettingsIn
    from engine.design import design_run as dr
    full = sized["full"]
    settings = lambda: dr.DesignSettings(**DesignSettingsIn(code_basis="AISC").model_dump())
    plain = dr.check_building(sized["b"], sized["li"], settings())
    real = dr.peb_building
    seen = []

    def detailed(b):
        o = P.apply_knee_detail(real(b), full)
        seen.append(sum(1 for m in o["members"] if "detail" in m))
        return o
    monkeypatch.setattr(dr, "peb_building", detailed)
    with_detail = dr.check_building(sized["b"], sized["li"], settings())
    assert seen and all(n == 20 for n in seen)                                   # 10 columns + 10 rafters carried it
    assert json.dumps(with_detail, sort_keys=True, default=str) == json.dumps(plain, sort_keys=True, default=str)
    leak = copy.deepcopy(sized["out"])
    next(m for m in leak["members"] if m.get("id") == "F2-CA")["section"]["segments"][-1]["length"] += 80.5
    assert dr.building_weight(leak)["kg"] != dr.building_weight(sized["out"])["kg"]


# ---- F2 batch 1, step 2: the app's own base plate connections and POST /peb/connections ------------------------------------
# F2-BA by hand: the base result's app_params (plate 370 x 250 x 12, rods M20 4.6 at 100 x 120, hole 39.7, plate washers
# 63.5 x 7.9, S355JR) + weld = the base weld's designed leg 5 (welds result). Every key must be a parameter of the
# upstream baseplate connection (read from app/connections.js BASEPLATE_DEFAULTS - another implementation's own list).

def _upstream_base_keys() -> set:
    import re
    src = (FIX_ROOT / "app" / "connections.js").read_text(encoding="utf-8")
    body = src[src.index("export const BASEPLATE_DEFAULTS"):]
    body = body[:body.index("});")]
    return set(re.findall(r"(\w+):", body.split("{", 1)[1]))


FIX_ROOT = __import__("pathlib").Path(__file__).resolve().parents[2]


@pytest.mark.slow
def test_base_connections_for_the_app(sized):
    rows = {r["joint"]: r for r in P.base_connections(sized["bs"], sized["wr"])}
    assert len(rows) == 16
    assert rows["F2-BA"]["host_id"] == "F2-CA" and rows["F2-BA"]["params"] == {
        "length": 370.0, "width": 250.0, "tp": 12.0, "rodD": 20.0, "hole": 39.7, "sx": 100.0, "sy": 120.0, "grade": "4.6",
        "plateGrade": "S355JR", "washers": 1, "washerSize": 63.5, "washerT": 7.9, "weld": 5.0}
    keys = _upstream_base_keys()
    assert {"tp", "length", "washerT", "plateGrade"} <= keys and "layout" not in keys
    assert all(set(r["params"]) <= keys for r in rows.values())
    # NEGATIVE CONTROL: a base with no app_params (not designed) is left out, never given invented parameters
    bs = json.loads(json.dumps(sized["bs"]))
    bs["bases"][0].pop("app_params")
    assert len(P.base_connections(bs, sized["wr"])) == 15


@pytest.mark.slow
def test_connection_fixtures_match_the_engine(sized):
    """fixtures/manafe3/building1-sized-result.json (peb_building) and -connections.json (POST /peb/connections) for
    building1-sized, read by tests/bin/test-manafe3-connparts.mjs. Written 2026-12-08 (F2 batch 1)."""
    from engine.tests.test_app_fixtures import FIX, _canon_hash
    full = json.loads(json.dumps(sized["answer"]))       # 2026-12-23: the endpoint's whole answer (tops, member and cleat welds)
    assert _canon_hash(json.loads(json.dumps(sized["out0"]))) == _canon_hash(json.loads((FIX / "building1-sized-result.json").read_text(encoding="utf-8")))
    assert _canon_hash(json.loads(json.dumps(full))) == _canon_hash(json.loads((FIX / "building1-sized-connections.json").read_text(encoding="utf-8")))


def test_connections_endpoint(monkeypatch):
    from fastapi.testclient import TestClient
    from engine.api import app
    from engine.tests.test_app_fixtures import FIX
    seen = {}

    def fake(b0, li):
        seen["span"], seen["V"] = b0.span, li.V
        return {"parts": [], "base_connections": [], "y_shift": 0.0}
    monkeypatch.setattr(P, "building_connection_parts", fake)
    fx = json.loads((FIX / "building1-sized.json").read_text(encoding="utf-8"))
    body = {"building": {**fx["building"], "sizes": fx["sizes"]}, "loads": fx["loads"]}
    r = TestClient(app).post("/peb/connections", json=body)
    assert r.status_code == 200, r.text
    assert r.json()["base_connections"] == [] and seen["span"] == fx["building"]["span"]
    def refuse(b0, li):
        raise ValueError("no frame")
    monkeypatch.setattr(P, "building_connection_parts", refuse)   # a refusal reads as 422 with its message
    bad = TestClient(app).post("/peb/connections", json=body)
    assert bad.status_code == 422 and bad.json()["detail"] == "no frame"


def test_rafter_end_plates_option_a_by_hand(sized):
    """F2 batch 2 (2), option (a) (user 2026-12-16): ridge / splice end plates flush at the top with the designed 4E
    extension below. Hand values (building1-sized: rafter top line from (y 495, z 6 049.5) at slope 1:10, splice at 2 400
    along the member, t 18, bp 250, g 100, M24 hole 27)."""
    full = sized["full"]
    th = math.atan(0.1)
    c, s = math.cos(th), math.sin(th)
    eps = [p for p in full["parts"] if p["kind"] == "end_plate"]
    assert len(eps) == 30 and all(p["profile"] == "PL18x250" and p["length"] == 400.0 for p in eps)
    sp = next(p for p in eps if p["id"] == "F2-SA1-EP1")
    # its mid-plane 9 before the splice (x 2 391), its centre 200 down from the top face
    assert sp["centre"] == pytest.approx([6000.0, 495 + 2391 * c + 200 * s, 6049.5 + 2391 * s - 200 * c], abs=1e-3)
    rp = next(p for p in eps if p["id"] == "F2-R-EP-F2-RA")
    assert rp["centre"] == pytest.approx([6000.0, 12000 - 9, 7200 - 200], abs=1e-3)
    # rows: 40 below the top flange's inner face and 40 below the bottom face (+M), at the weld face (12 000 - 18)
    hs = sorted((h for h in full["holes"] if h.get("plate") == rp["id"]), key=lambda h: -h["at"][2])
    z_top_w = 7200 - 18 * 0.1
    assert len(hs) == 8 and hs[0]["at"][2] == pytest.approx(z_top_w - 10 / c - 40, abs=1e-3)
    assert hs[-1]["at"][2] == pytest.approx(z_top_w - 320 / c - 40, abs=1e-3)
    assert {h["d"] for h in hs} == {27.0}
    # the mating plate's holes on the same lines
    hb = sorted((h for h in full["holes"] if h.get("plate") == "F2-R-EP-F2-RB"), key=lambda h: (-h["at"][2], h["at"][0]))
    ha = sorted(hs, key=lambda h: (-h["at"][2], h["at"][0]))
    assert all(a["at"][0] == b["at"][0] and a["at"][2] == b["at"][2] and b["at"][1] - a["at"][1] == pytest.approx(18) for a, b in zip(ha, hb))
    rb = [b for b in full["bolts"] if b["joint"] in ("F2-SA1", "F2-SB1", "F2-R")]
    assert len(rb) == 24 and {b["length"] for b in rb} == {70.0} and {b["grip"] for b in rb} == {36.0}
    tr = {(t["host_id"], t["joint"]): t for t in full["rafter_trims"]}
    assert tr[("F2-RA", "F2-SA1")]["splice_x"] == 2400.0 and tr[("F2-RA", "F2-SA1")]["gap"] == [18.0, 18.0]
    assert tr[("F2-RA", "F2-R")]["by"] == pytest.approx(18 / c, abs=1e-3)
    # NEGATIVE CONTROL: a ridge without a DESIGNED result is NOT MODELLED with the reason, never given a plate
    ep = json.loads(json.dumps(sized["ep"]))
    next(j for j in ep["joints"] if j["joint"] == "F2-R")["status"] = "FAILS"
    lst = P.column_parts(sized["out"], sized["bs"], sized["wr"], ep)
    assert not any(p["id"].startswith("F2-R-EP") for p in lst["parts"])
    assert any(n["joint"] == "F2-R" and "DESIGNED" in n["why"] for n in lst["not_modelled"])


@pytest.mark.slow
def test_failing_cleat_welds_become_pl10(sized):
    """Item 32 (2026-12-24): the 10 PL8 cleats whose 6 mm weld fails become PL10 with 8 mm; nothing else changes."""
    from engine.connections.cleats import cleat_fixes
    by = lambda r: {x["joint"]: x for x in r["cleats"]}
    old, new = by(sized["cl0"]), by(sized["cl"])
    failed = {j for j, x in old.items() if x["status"] == "FAILS"}
    assert failed == {"CL8", "CL12", "CL14", "CL63", "CL67", "CL69", "CL127", "CL129", "CL147", "CL149"}
    assert {j for j in old if old[j] != new[j]} == failed
    assert all((old[j]["cleat"], new[j]["cleat"], new[j]["weld_leg"], new[j]["status"]) == ("PL8x100", "PL10x100", 8.0, "DESIGNED") for j in failed)
    assert [old["CL8"]["governing"]["U"], new["CL8"]["governing"]["U"]] == [1.0616, 0.7702]
    # longhand, CL8: only the couple |R| (tc + tw) / 2 over tc W depends on the plate, so the flow across the weld falls by
    # exactly |R| tw / (2 W) (1 / 8 - 1 / 10) (tc / tc cancels); F_out's couple goes with 1 / tc
    c = next(q for q in new["CL8"]["cases"] if q["combo"] == new["CL8"]["governing"]["combo"])
    g, tw = new["CL8"]["geometry"], new["CL8"]["materials"]["web"]["t"]
    yc = (g["up_low"] + g["up_high"]) / 2
    def flow(tc):
        R, F, N = abs(c["R"]) * 1000, c["F_out"] * 1000, abs(sum(c["N"])) * 1000
        z = R / 200 + 3 * N * yc / 1e4 + (F * yc + R * (tc + tw) / 2) / (tc * 100)
        return (z * z + (F / 200) ** 2 + (N / 200) ** 2) ** 0.5
    assert flow(8) == pytest.approx(old["CL8"]["weld_flow_max"], rel=1e-3) and flow(10) == pytest.approx(new["CL8"]["weld_flow_max"], rel=1e-3)
    assert flow(10) / (0.75 * 0.6 * 70 * 6.894757 * 0.70710678 * 8) == pytest.approx(0.7702, rel=3e-3)       # E70, J2.4
    # the plate still bears on the purlin's web: its start moves half the 2 mm; the holes and the height stay
    for r in sized["answer"]["cleat_sizes"]:
        a, b = sized["out0"]["cleats"][r["cleat"]], sized["out"]["cleats"][r["cleat"]]
        assert math.dist(r["from"]["start"], r["to"]["start"]) == pytest.approx(1.0, abs=2e-3)
        assert a["holes"] == b["holes"] and a["height"] == b["height"] and a["host_id"] == b["host_id"]
    assert len(sized["answer"]["cleat_sizes"]) == 10
    # negative controls: a cleat that also fails something else is not changed; the passing building gives no change
    also = json.loads(json.dumps(sized["cl0"]))
    next(x for x in also["cleats"] if x["joint"] == "CL8")["checks"].append({"name": "bolt shear", "U": 1.2})
    assert len(cleat_fixes(sized["out0"], also)) == 9
    assert cleat_fixes(sized["out"], sized["cl"]) == {}


def test_cleat_sizes_are_checked():
    from engine.peb.building import BuildingInput, peb_building
    kw = dict(span=24000, eave_height=6000, roof_slope=0.1, bay_spacing=6000, n_bays=4)
    a, b = peb_building(BuildingInput(**kw)), peb_building(BuildingInput(**kw, cleat_sizes={"RA1@3": "PL10x100"}))
    diff = [(x["line"], x["frame"], y["profile"]) for x, y in zip(a["cleats"], b["cleats"]) if x != y]
    assert diff == [("RA1", 2, "PL10x100")] and a["members"] == b["members"]
    strut = next(c for c in a["cleats"] if c["profile"] == "PL12x100")      # a thicker strut cleat is never made thinner
    same = peb_building(BuildingInput(**kw, cleat_sizes={f"{strut['line']}@{strut['frame'] + 1}": "PL10x100"}))
    assert same["cleats"] == a["cleats"]
    for bad in ({"RA99@3": "PL10x100"}, {"RA1@9": "PL10x100"}, {"RA1@3": "PL9x100"}, {"RA1": "PL10x100"}):
        with pytest.raises(ValueError, match="cleat sizes"):
            peb_building(BuildingInput(**kw, cleat_sizes=bad))
