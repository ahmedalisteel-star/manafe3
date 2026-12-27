# Manafe3 engine. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE).
"""Fast track F1, build steps 1 and 2: host_id on cleats and cap plates, the PL12 cleats beside the web, and option A's
long gable-girt cleats (user 2026-12-01).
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
                row 6 250 at WF1 / WF3 (column top 6 163.8): 2 × 2 walls = 4, above the columns: lengthened to the rafter
                web (build step 2, below), so rafters 100 + 4 = 104
    total       104 + 40 + 26 = 170 with a host, 10 + 16 = 26 without; the 6 cap plates: their wind columns
End-rafter end walls at both ends (frame lines 1 and 5 have no main frame; posts at y 125, 6 000 … 23 875):
    purlins on the end rafters 2 walls × 20 = 40 (rafters 60); gable girts on the posts: full rows 4 × 5 posts + row 6 250
    on WF3 only = 21 per wall → 42 (the corner posts at y 125 are 50 … 200 wide and take the feet 75 … 175)
    end side girts: foot y = 0, the corner post starts at y = 50: 2 walls × 8 = 16, no host; side girts on columns 3 × 8 = 24
    none: eave struts 10, end side girts 16, row 6 250 at the quarter posts 4 = 30

PL12 strut cleats: centre (t_web + t_cleat) / 2 = (2 + 12) / 2 = 7 from the web centre (it was 5 = (2 + 8) / 2 for every
cleat, so a PL12 cut 2 mm into the web). CL6 (line RA1, frame 1): 2 mm up the slope, 2 cos θ = 1.990 and 2 sin θ = 0.199:
    start y 1 185.074 → 1 187.064, z 6 118.508 → 6 118.707;  end y 1 167.162 → 1 169.152, z 6 297.614 → 6 297.813

Long cleats (build step 2, option A), CL171 / 173 / 194 / 196 on row 6 250: the rafter web is 6 mm at x = 0 and 24 000, so the
foot is at x −3 / 24 003, the old foot was at −125 / 24 125, ext = 122 and the length is 180 + 122 = 302. The outer end (x −305 /
24 305) and the holes stay: a hole 45 from the old foot (x −170) is 167 from the new one (−3 − 167 = −170).
    At y 6 000 the roof is 6 600. The web is 12 … 412 mm below it, square to the roof: × √1.01 = 12.060 … 414.055 vertically,
    z 6 185.945 … 6 587.940; 5 mm lower at y 5 950 and 5 mm higher at y 6 050. The whole foot is on the web while its lower
    face is above 6 190.945 (at y 6 050) and its upper face is below 6 582.940 (at y 5 950). Here the faces are
    6 241 … 6 249 (first wall) and 6 251 … 6 259 (last).
    Length = (H − 20) + bf / 2 − tw / 2: Z225 205 + 122 = 327 and Z250 230 + 122 = 352; 36 m span (flange 300) 180 + 150 − 3 = 327; all
    over 302, so no host and a note. The corner cleats would be 180 + 125 − 4 = 301 to the column web, under 302, but a corner
    has no wind column: they are never lengthened.

Negative controls: a foot lifted 2 mm off the flange, moved past its edge or moved past the member's end; another
frame's column; the sloped wind-column top (its low side and its high side); a cleat placed the old way; a long cleat
whose foot is on a flange, across a change of web thickness or past the ridge; the 302 mm limit; and the frames' dead load.
"""

import copy
import math
from collections import Counter

import pytest
from fastapi.testclient import TestClient

from engine.analysis.secondary_weight import secondary_kpa
from engine.api import app
from engine.peb.building import BuildingInput, foot_on_flange, peb_building, web_t_at_foot
from engine.peb.secondary import Sections, plate_t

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
    # no steel at the foot: the eave strut and the corner; the row above the quarter-span wind columns is lengthened
    eave = cleat(out, "RA0", 1)
    assert eave["host_id"] is None and eave["start"][1] == pytest.approx(-36.5 / math.sqrt(1.01), abs=1e-3)
    corner = cleat(out, "GF1250", x=125)
    assert corner["host_id"] is None and corner["start"] == [-125, 125, 1245]
    assert cleat(out, "GF6250", x=6000)["host_id"] == "F1-RA" and cleat(out, "GL6250", x=18000)["host_id"] == "F5-RB"


def test_building_1_hosts_counted_by_hand():
    out, mem = build()
    assert by_role(out, mem) == {"rafter": 104, "column": 40, "wind_column": 26, None: 26}
    none = Counter("eave" if c["line"] in ("RA0", "RB0") else "corner" if c["x"] in (125, 23875) else "top row"
                   for c in out["cleats"] if c["host_id"] is None)
    assert none == {"eave": 10, "corner": 16}
    caps = {m["id"]: m["host_id"] for m in out["members"] if m["role"] == "cap_plate"}
    assert caps == {f"{w}-CAP": w for w in ("WF1", "WF2", "WF3", "WL1", "WL2", "WL3")} and set(caps.values()) <= set(mem)
    # every host is on the cleat's own frame line, or is the cleat's own wind column (the long cleats: their own test)
    for c in out["cleats"]:
        if c["host_id"] and "designed" not in c:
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
    off = lambda q: math.dist(q["start"], q["base"])          # the long cleats too: their base moves with the foot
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
    assert all("host_id" in c for c in j["cleats"]) and sum(c["host_id"] is None for c in j["cleats"]) == 26
    assert [c["height"] for c in j["cleats"] if c.get("designed") is False and c["note"]] == [302] * 4
    assert all(m["host_id"] == m["id"][:-4] for m in j["members"] if m["role"] == "cap_plate")

NOTE = ("Long gable-girt cleat PL8x100x302: flexible, NOT DESIGNED; check NOT EVALUATED. GF5/GL5 result depends on these "
        "unchecked supports; load into the rafter web NOT EVALUATED.")


def test_long_cleats_by_hand():
    out, mem = build()
    long_ = {f"CL{i + 1}": c for i, c in enumerate(out["cleats"]) if "designed" in c}
    assert {k: (c["line"], c["x"], c["host_id"], c["host"]) for k, c in long_.items()} == {
        "CL171": ("GF6250", 6000, "F1-RA", "rafter A"), "CL173": ("GF6250", 18000, "F1-RB", "rafter B"),
        "CL194": ("GL6250", 6000, "F5-RA", "rafter A"), "CL196": ("GL6250", 18000, "F5-RB", "rafter B")}
    for c in long_.values():
        first = c["line"] == "GF6250"
        foot, tip, z, sg = (-3, -305, 6245, -1) if first else (24003, 24305, 6255, 1)
        assert c["start"] == [foot, c["x"], z] and c["end"] == [tip, c["x"], z] and c["base"] == [foot, c["x"], 6250]
        assert c["height"] == 302 == math.dist(c["start"], c["end"]) and c["profile"] == "PL8x100"
        assert [h["up"] for h in c["holes"]] == [167, 277]
        assert [foot + sg * h["up"] for h in c["holes"]] == ([-170, -280] if first else [24170, 24280])   # not moved in space
        assert c["designed"] is False and c["note"] == NOTE
        # the girt's own holes at this support are still where the cleat's are: gauge 110, centred in the 200 mm web
        row = [g for g in out["members"] if g["role"] == "gable_girt" and g["z"] == 6250 and g["start"][0] == (-125 if first else 24125)]
        at = {round(abs(g["start"][0] + sg * (100 + h["y"]) - (foot + sg * k["up"])), 3) for g in row for h in g["holes"]
              for k in c["holes"] if abs(g["start"][1] + h["x"] - c["x"]) < 1e-6}
        assert 0 in at and at <= {0, 110}
    # the row's other cleat is on its own wind column, as before; no other cleat has the two new keys
    assert cleat(out, "GF6250", x=12000)["height"] == 180
    assert sum("designed" in c for c in out["cleats"]) == sum("note" in c for c in out["cleats"]) == 4
    # the long cleats' weight (by hand): 4 × 8 × 100 × 122 × 7.85e-6 = 3.065 kg more than at 180
    kg = sum(8 * 100 * c["height"] * 7.85e-6 for c in long_.values())
    assert kg - 4 * 8 * 100 * 180 * 7.85e-6 == pytest.approx(3.06464, abs=1e-5)


def test_the_whole_foot_must_be_on_the_rafter_web():
    out, mem = build()
    c, raf = cleat(out, "GF6250", x=6000), mem["F1-RA"]
    face = lambda low: moved(c, dz=low - 6241)                # `low` = the foot's lower face (now 6 241); upper = low + 8
    assert web_t_at_foot(c, raf) == 6
    assert web_t_at_foot(face(6191.0), raf) == 6 and web_t_at_foot(face(6190.9), raf) is None      # 6 190.945: the bottom flange
    assert web_t_at_foot(face(6574.9), raf) == 6 and web_t_at_foot(face(6575.0), raf) is None      # 6 582.940 − 8 = 6 574.940
    assert web_t_at_foot(c, mem["F1-RB"]) is None             # the other half of the frame
    # at the ridge the rafter ends plumb at y 12 000: the foot's far side is y 11 999, then 12 001 (z 6 945, mid-web: the web
    # is about z 6 786 … 7 188 there)
    assert web_t_at_foot(moved(c, dy=5949, dz=700), raf) == 6 and web_t_at_foot(moved(c, dy=5951, dz=700), raf) is None
    # the haunch web is 8 mm and the rafter web 6 mm; they meet 2 400 along the roof from y 824: y 824 + 2 400 cos θ = 3 212.1
    # at the top flange. A foot across that line has no single face; in the haunch alone it is 8 mm
    assert web_t_at_foot(moved(c, dy=3212 - 6000, dz=-220), raf) is None
    assert web_t_at_foot(moved(c, dy=3000 - 6000, dz=-220), raf) == 8
    # side B mirrors side A, and the last wall's frame is the same
    d = cleat(out, "GL6250", x=18000)
    assert web_t_at_foot(d, mem["F5-RB"]) == 6 and web_t_at_foot(moved(d, dz=-61), mem["F5-RB"]) is None   # 6 251 − 61 = 6 190


def test_the_taper_is_followed_in_the_haunch():
    # the haunch web is 800 → 400 over 2 400 mm. 1 200 along it: the line is at y 824 + 1 200 cos θ = 2 018.045, z 6 201.804,
    # and the web is 600 deep. Its bottom edge, 612 below the line square to the roof, is at y + 612 sin θ = 2 078.942 and
    # z − 612 cos θ = 5 592.842. The edge drops 400 per 2 400 (1 / 6) against the roof, so it rises at
    # (0.1 + 1 / 6) / (1 − 0.1 / 6) = 0.27119: the foot's far side (y + 50) is 13.559 higher → 5 606.40
    out, mem = build()
    c = cleat(out, "GF6250", x=6000)
    at = lambda low: moved(c, dy=2078.942 - 6000, dz=low - 6241)
    assert web_t_at_foot(at(5606.5), mem["F1-RA"]) == 8 and web_t_at_foot(at(5606.3), mem["F1-RA"]) is None


@pytest.mark.parametrize("kw, mm, n", [(dict(sections=Sections(girt="Z225x65x20x1.5")), 327, 4),
                                       (dict(sections=Sections(girt="Z250x65x20x1.8")), 352, 4), (dict(span=36000), 327, 4)])
def test_over_302_mm_gets_no_host(kw, mm, n):
    out = peb_building(BuildingInput(**{**B1, **kw}))
    over = [c for c in out["cleats"] if "note" in c]
    assert len(over) == n and not any("designed" in c for c in out["cleats"])
    for c in over:
        assert c["host_id"] is None and c["host"].startswith("wind column")
        assert c["note"] == f"Long cleat needs a detail: {mm} mm to the rafter web is over the 302 mm limit."
        assert c["height"] == math.dist(c["start"], c["end"]) and c["height"] < 302                # left as it was


def test_the_302_mm_limit_is_exact(monkeypatch):
    import engine.peb.building as building
    made = lambda: sum("designed" in c for c in build()[0]["cleats"])
    assert made() == 4                                        # exactly 302 is allowed
    monkeypatch.setattr(building, "LONG_CLEAT_MAX", 301.999)
    assert made() == 0
    # a corner cleat would be 301 to the column web: raising the limit still lengthens no corner cleat
    monkeypatch.setattr(building, "LONG_CLEAT_MAX", 1000.0)
    out, _ = build()
    assert made() == 4 and all(c["host_id"] is None and c["height"] == 180 for c in out["cleats"] if c["x"] in (125, 23875) and c["frame"] is None)


def test_end_rafter_walls_and_the_30_m_building():
    out, _ = build(end_first="rafter", end_last="rafter")     # post-and-beam: no long cleats until item 14
    assert not any("note" in c or "designed" in c for c in out["cleats"])
    mixed, _ = build(end_first="rafter")                      # only the main-frame wall gets them
    assert {c["host_id"] for c in mixed["cleats"] if "designed" in c} == {"F5-RA", "F5-RB"}
    assert all("GL5 result" in c["note"] for c in mixed["cleats"] if "designed" in c)
    wh = peb_building(BuildingInput(span=30000, eave_height=8000, roof_slope=0.1, bay_spacing=7500, n_bays=6))
    long_ = {f"CL{i + 1}": c for i, c in enumerate(wh["cleats"]) if "designed" in c}
    assert {k: (c["host_id"], c["height"]) for k, c in long_.items()} == {
        "CL303": ("F1-RA", 302), "CL304": ("F1-RB", 302), "CL341": ("F7-RA", 302), "CL342": ("F7-RB", 302)}
    assert all("GF7/GL7 result depends" in c["note"] for c in long_.values())
    assert sum(c["host_id"] is None for c in wh["cleats"]) == 42 - 4


def test_long_cleats_do_not_change_the_frames_dead_load():
    out, _ = build()
    as_before = copy.deepcopy(out)
    for c in as_before["cleats"]:
        if "designed" in c:
            c["host"], c["height"] = "wind column " + ("first" if c["line"].startswith("GF") else "last"), 180.0
    assert secondary_kpa(out) == secondary_kpa(as_before)
    # NEGATIVE CONTROL: a real rafter cleat (on a frame line) that gets longer does change it
    longer = copy.deepcopy(out)
    cleat(longer, "RA1", 1)["height"] = 302.0
    assert secondary_kpa(longer) != secondary_kpa(out)
