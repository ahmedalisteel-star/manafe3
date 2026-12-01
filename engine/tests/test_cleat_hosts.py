# Manafe3 engine. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE).
"""Fast track F1, build step 1: host_id on cleats and cap plates, and the PL12 cleats beside the web (user 2026-12-01).
A host must exist AND have steel at the WHOLE foot of the cleat; otherwise host_id is None (never the nearest member).

Building 1 (span 24 000, eave 6 000, slope 0.1, 4 bays of 6 000; frame flanges 250x12, columns 300-800x8), by hand:
    purlin      stands on the rafter's top flange (the roof line): 10 lines × 2 sides × 5 frames = 100 on the rafters
    side girt   foot at y = 0 (the column's outer flange face), x ± 50 inside the flange's ± 125, z 1 255 of 6 000:
                8 lines × 5 frames = 40 on the columns
    eave strut  C200x65: the cleat is 65/2 + 8/2 = 36.5 from the line, down the slope: y = −36.5 cos θ = −36.319, OUTSIDE the
                column's outer face (y = 0): no steel, 2 × 5 = 10 without a host
    gable girt  wind column WF1 (y 6 000, flange 150 → y 5 925 … 6 075; its foot 5 950 … 6 050): on it, 4 rows below 6 163.8;
                WF2 (y 12 000, top 6 763.8): 5 rows → per wall 4 + 5 + 4 = 13, 26 in all
                corner (y 125, x −125): the main column's outer flange is y 0 … 12 and its web is at x ± 4. The foot
                (y 75 … 175 at the flange tips) is over the open space beside the web: 2 corners × 4 rows × 2 walls = 16, no host
                row 6 250 at WF1 / WF3 (column top 6 163.8): 2 × 2 walls = 4, no host (option A comes in build step 2)
    total       100 + 40 + 26 = 166 with a host, 10 + 16 + 4 = 30 without; the 6 cap plates: their wind columns
End-rafter end walls at both ends (frame lines 1 and 5 have no main frame; posts at y 125, 6 000 … 23 875):
    purlins on the end rafters 2 walls × 20 = 40 (rafters 60); gable girts on the posts: full rows 4 × 5 posts + row 6 250
    on WF3 only = 21 per wall → 42 (the corner posts at y 125 are 50 … 200 wide and take the feet 75 … 175)
    end side girts: foot y = 0, the corner post starts at y = 50: 2 walls × 8 = 16, no host; side girts on columns 3 × 8 = 24
    none: eave struts 10, end side girts 16, row 6 250 at the quarter posts 4 = 30

PL12 strut cleats: centre (t_web + t_cleat) / 2 = (2 + 12) / 2 = 7 from the web centre (it was 5 = (2 + 8) / 2 for every
cleat, so a PL12 cut 2 mm into the web). CL6 (line RA1, frame 1): 2 mm up the slope, 2 cos θ = 1.990 and 2 sin θ = 0.199:
    start y 1 185.074 → 1 187.064, z 6 118.508 → 6 118.707;  end y 1 167.162 → 1 169.152, z 6 297.614 → 6 297.813

Negative controls: a foot lifted 2 mm off the flange, moved past its edge or moved past the member's end; another
frame's column; the sloped wind-column top (its low side and its high side); and a cleat placed the old way.
"""

import copy
import math
from collections import Counter

import pytest
from fastapi.testclient import TestClient

from engine.api import app
from engine.peb.building import BuildingInput, foot_on_flange, peb_building
from engine.peb.secondary import plate_t

B1 = dict(span=24000, eave_height=6000, roof_slope=0.1, bay_spacing=6000, n_bays=4)


def build(**kw):
    out = peb_building(BuildingInput(**B1, **kw))
    return out, {m["id"]: m for m in out["members"]}


def cleat(out, line, frame=None, x=None):
    found = [c for c in out["cleats"] if c["line"] == line and (c["frame"] == frame if x is None else c["x"] == x)]
    assert len(found) == 1
    return found[0]


def moved(c, dx=0.0, dy=0.0, dz=0.0):
    c = copy.deepcopy(c)
    for k in ("start", "end"):
        c[k] = [c[k][0] + dx, c[k][1] + dy, c[k][2] + dz]
    return c


def by_role(out, mem):
    return Counter(mem[c["host_id"]]["role"] if c["host_id"] else None for c in out["cleats"])


def test_one_cleat_of_each_kind_by_hand():
    out, _ = build()
    assert cleat(out, "RA1", 0)["host_id"] == "F1-RA" and cleat(out, "RB10", 4)["host_id"] == "F5-RB"
    assert cleat(out, "GA1", 1)["host_id"] == "F2-CA" and cleat(out, "GB4", 4)["host_id"] == "F5-CB"
    assert cleat(out, "GF1250", x=6000)["host_id"] == "WF1" and cleat(out, "GL5000", x=18000)["host_id"] == "WL3"
    assert cleat(out, "GF6250", x=12000)["host_id"] == "WF2"
    # no steel at the foot: the eave strut, the corner, and the row above the quarter-span wind columns
    eave = cleat(out, "RA0", 1)
    assert eave["host_id"] is None and eave["start"][1] == pytest.approx(-36.5 / math.sqrt(1.01), abs=1e-3)
    corner = cleat(out, "GF1250", x=125)
    assert corner["host_id"] is None and corner["start"] == [-125, 125, 1245]
    assert cleat(out, "GF6250", x=6000)["host_id"] is None and cleat(out, "GL6250", x=18000)["host_id"] is None


def test_building_1_hosts_counted_by_hand():
    out, mem = build()
    assert by_role(out, mem) == {"rafter": 100, "column": 40, "wind_column": 26, None: 30}
    none = Counter("eave" if c["line"] in ("RA0", "RB0") else "corner" if c["x"] in (125, 23875) else "top row"
                   for c in out["cleats"] if c["host_id"] is None)
    assert none == {"eave": 10, "corner": 16, "top row": 4}
    caps = {m["id"]: m["host_id"] for m in out["members"] if m["role"] == "cap_plate"}
    assert caps == {f"{w}-CAP": w for w in ("WF1", "WF2", "WF3", "WL1", "WL2", "WL3")} and set(caps.values()) <= set(mem)
    # every host is on the cleat's own frame line, or is the cleat's own wind column
    for c in out["cleats"]:
        if c["host_id"]:
            h = mem[c["host_id"]]
            assert (abs(h["start"][1] - c["x"]) < 1e-6) if c["frame"] is None else (h["start"][0] == c["x"]), c["line"]


def test_end_rafter_walls_by_hand():
    out, mem = build(end_first="rafter", end_last="rafter")
    assert by_role(out, mem) == {"rafter": 60, "end_rafter": 40, "column": 24, "wind_column": 42, None: 30}
    assert cleat(out, "RA1", 0)["host_id"] == "EFRA" and cleat(out, "RB1", 4)["host_id"] == "ELRB"
    assert cleat(out, "GF1250", x=125)["host_id"] == "WF1" and cleat(out, "GF1250", x=23875)["host_id"] == "WF5"
    assert cleat(out, "GF6250", x=12000)["host_id"] == "WF3"
    for c in (cleat(out, "RA0", 0), cleat(out, "GA1", 0), cleat(out, "GB1", 4), cleat(out, "GF6250", x=6000)):
        assert c["host_id"] is None                           # eave strut (item 14), corner side girts, the top row


def test_negative_controls_the_foot_must_touch_the_flange():
    out, mem = build()
    g, col = cleat(out, "GA1", 1), mem["F2-CA"]               # foot y 0, x 6 000 ± 50, z 1 255 ± 4; flange x 6 000 ± 125
    assert foot_on_flange(g, col)
    assert not foot_on_flange(g, mem["F3-CA"])                # the wrong host: the next frame's column
    assert not foot_on_flange(g, mem["F2-CB"])                # the wrong side
    assert foot_on_flange(moved(g, dy=-0.9), col) and not foot_on_flange(moved(g, dy=-2), col)     # 2 mm off the face
    assert foot_on_flange(moved(g, dx=75), col) and not foot_on_flange(moved(g, dx=77), col)       # 127 > 125 + 1
    assert foot_on_flange(moved(g, dz=4741), col) and not foot_on_flange(moved(g, dz=4743), col)   # 6 002 > 6 000 + 1
    # a wind column's top follows the roof: WF1's top is 6 163.835 at y 6 000, so 6 158.835 at y 5 950 (the foot's low corner)
    # and 6 168.835 at y 6 050. The foot's upper face is 4 mm above its centre, which is now at z 1 245.
    w, wc = cleat(out, "GF1250", x=6000), mem["WF1"]
    up = lambda face: moved(w, dz=face - 1249)
    assert foot_on_flange(up(6159.8), wc) and not foot_on_flange(up(6159.9), wc)                   # 6 158.835 + 1 = 6 159.835
    # the last wall's columns have u = −Y: the same low corner at WL3 is y 18 050
    wl, wl3 = cleat(out, "GL1250", x=18000), mem["WL3"]
    up_l = lambda face: moved(wl, dz=face - 1259)
    assert foot_on_flange(up_l(6159.8), wl3) and not foot_on_flange(up_l(6159.9), wl3)
    # with the slope turned the other way, the foot's other corner decides: the same limit (a symmetric foot), so move
    # the foot 25 mm up the slope: its low corner is y 5 975 → 6 161.335 (+ 1 = 6 162.335)
    side = lambda face: moved(w, dy=25, dz=face - 1249)
    assert foot_on_flange(side(6162.3), wc) and not foot_on_flange(side(6162.4), wc)
    flipped = copy.deepcopy(wc)
    flipped["section"]["cut_end_u"] = -flipped["section"]["cut_end_u"]
    assert not foot_on_flange(side(6162.3), flipped)          # the slope's sign matters: 6 163.835 − 7.5 + 1 = 6 157.335
    # the last wall on its own (u = −Y there): WL3 falls towards +Y, so 25 mm up the slope is y 17 975, the low corner
    # y 18 025 → 6 161.335 (+ 1 = 6 162.335); with the slope the other way it would be 6 157.335
    side_l = lambda face: moved(wl, dy=-25, dz=face - 1259)
    assert foot_on_flange(side_l(6162.3), wl3) and not foot_on_flange(side_l(6162.4), wl3)


def test_pl12_cleats_bear_on_the_web_by_hand():
    out, mem = build()
    pl12 = [c for c in out["cleats"] if c["profile"] == "PL12x100"]
    assert len(pl12) == 24 and {c["line"] for c in pl12} == {"RA1", "RA5", "RA10", "RB1", "RB5", "RB10"}
    assert Counter(c["frame"] for c in pl12) == {0: 6, 1: 6, 3: 6, 4: 6}                           # frame 3 keeps PL8
    c = out["cleats"][5]                                      # CL6
    assert (c["line"], c["frame"], c["profile"]) == ("RA1", 0, "PL12x100")
    assert c["start"] == pytest.approx([0, 1187.064, 6118.707], abs=2e-3) and c["end"] == pytest.approx([0, 1169.152, 6297.813], abs=2e-3)
    assert sorted(h["up"] for h in c["holes"]) == [45, 155]   # the holes do not move along the cleat
    # every Z cleat's near face is on the web's face (gap 0): offset − t_cleat / 2 − t_web / 2, on both roof sides
    off = lambda q: math.dist(q["start"], q["base"])
    for q in out["cleats"]:
        if q["side"] == "up":
            assert off(q) - plate_t(q["profile"]) / 2 - 1.0 == pytest.approx(0, abs=2e-3), q["line"]
    assert off(c) == pytest.approx(7, abs=2e-3) and off(cleat(out, "RA1", 2)) == pytest.approx(5, abs=2e-3)
    # NEGATIVE CONTROL: at the old 5 mm a PL12 reaches 2 mm into the web
    assert 5.0 - plate_t(c["profile"]) / 2 - 1.0 == pytest.approx(-2)
    # the eave-strut (C) cleats are still PL8: 65 / 2 + 8 / 2 = 36.5
    assert {q["profile"] for q in out["cleats"] if q["side"] == "back"} == {"PL8x100"}
    assert off(cleat(out, "RA0", 1)) == pytest.approx(36.5, abs=2e-3)
    with pytest.raises(ValueError, match="not a plate name"):
        plate_t("L50x5")


def test_the_api_sends_host_id():
    r = TestClient(app).post("/peb/building", json=B1)
    assert r.status_code == 200
    j = r.json()
    assert all("host_id" in c for c in j["cleats"]) and sum(c["host_id"] is None for c in j["cleats"]) == 30
    assert all(m["host_id"] == m["id"][:-4] for m in j["members"] if m["role"] == "cap_plate")
