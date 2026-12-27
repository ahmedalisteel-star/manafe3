# Manafe3 engine. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE).
"""Phase 2 step 6: framed openings — building 1, side wall A, by hand.

Wall A girt pieces (rows 1 250 / 2 500 / 3 750 / 5 000; pieces −325 → 6 600, 5 400 → 12 600, 11 400 → 18 600, 17 400 → 24 325;
holes of the piece 5 400 → 12 600 at x 5 440, 6 000, 6 560, 11 440, 12 000, 12 560).
Door at x 7 000, width 4 000, height 4 000:
    rows 1 250, 2 500, 3 750 are cut (0 < z < 4 000); 5 000 is not
    2026-12-23 (item 19): the opening is clear between the jambs' webs (C200x65: lines at 7 000 − 32.5 and 11 000 + 32.5) and the girts stop
    10 mm short of the jambs' flange tips (65 out): 7 000 − 75 = 6 925 and 11 075
    piece 5 400 → 12 600 becomes 5 400 → 6 925 (1 525) and 11 075 → 12 600 (1 525)
      left keeps 5 440, 6 000, 6 560 and gets 6 925 − 40 = 6 885 → from its start: 40, 600, 1 160, 1 485
      right keeps 11 440, 12 000, 12 560 and gets 11 115 → 40, 365, 925, 1 485
    jambs from the floor to 10 under the girt above the head (5 000 − 65 − 10 = 4 925); header 5 short of each jamb: 3 990 long, its web on
    the head: line at 4 000 + 32.5
Window at x 14 000, width 2 000, sill 1 000, height 1 500 (head 2 500):
    only row 1 250 is cut; a girt row sits at the head (2 500) → no header; a sill at 1 000
    no girt row at or under the sill → jambs from the floor to 2 500 − 75 = 2 425
    piece 11 400 → 18 600 at 1 250 becomes 11 400 → 13 925 (2 525, holes 40, 600, 1 160, 2 485) and 16 075 → 18 600
Wall A then has 6 + 5 + 5 + 4 = 20 girt pieces (16 before).
"""

import pytest

from engine.peb.openings import apply_openings
from engine.peb.secondary import SecondaryInput, secondary_lines, secondary_members

LINES = secondary_lines(SecondaryInput(span=24000, eave_height=6000, roof_slope=0.1, length=24000))
ALL = secondary_members(LINES, [0, 6000, 12000, 18000, 24000], end_overhang=325)["members"]
GIRTS = [m for m in ALL if m["role"] == "girt"]
DOOR = {"wall": "A", "at": 7000, "width": 4000, "sill": 0, "height": 4000}
WINDOW = {"wall": "A", "at": 14000, "width": 2000, "sill": 1000, "height": 1500}


def xs(p):
    return sorted({h["x"] for h in p["holes"]})


def test_door():
    out = apply_openings(GIRTS, [DOOR], eave=6000)
    a = [p for p in out["girts"] if p["side"] == "A" and p["start"][2] == 1250]
    left = [p for p in a if p["start"][0] == 5400][0]
    right = [p for p in a if p["start"][0] == 11075][0]
    assert left["end"][0] == 6925 and left["length"] == 1525 and xs(left) == [40, 600, 1160, 1485]
    assert right["end"][0] == 12600 and right["length"] == 1525 and xs(right) == [40, 365, 925, 1485]
    assert len([p for p in out["girts"] if p["side"] == "A" and p["start"][2] == 5000]) == 4          # above the door: untouched
    j = [m for m in out["members"] if m["role"] == "jamb"]
    assert [(m["start"], m["end"]) for m in j] == [([6967.5, 0, 0], [6967.5, 0, 4925]), ([11032.5, 0, 4925], [11032.5, 0, 0])]
    assert [m["rotation"] for m in j] == [270, 90] and all(m["profile"] == "C200x65x20x2.0" for m in j)
    h = [m for m in out["members"] if m["role"] == "header"]
    assert len(h) == 1 and h[0]["start"] == [7005, 0, 4032.5] and h[0]["end"] == [10995, 0, 4032.5] and h[0]["length"] == 3990
    assert len([p for p in out["girts"] if p["side"] == "B"]) == 16                                     # wall B untouched


def test_window_and_counts():
    out = apply_openings(GIRTS, [DOOR, WINDOW], eave=6000)
    assert len([p for p in out["girts"] if p["side"] == "A"]) == 20
    w = [m for m in out["members"] if m["id"].startswith("O2")]
    assert {m["role"] for m in w} == {"jamb", "sill"}                                                   # head on a girt row
    j = [m for m in w if m["role"] == "jamb"]
    assert all(sorted((m["start"][2], m["end"][2])) == [0, 2425] for m in j)
    s = [m for m in w if m["role"] == "sill"][0]
    assert s["start"] == [15995, 0, 967.5] and s["end"] == [14005, 0, 967.5]
    left = [p for p in out["girts"] if p["side"] == "A" and p["start"][2] == 1250 and p["start"][0] == 11400][0]
    assert left["end"][0] == 13925 and xs(left) == [40, 600, 1160, 2485]


def test_gable_door():
    """End wall (first): girts along y at x = −125 (endwall.py); door at y 9 000, 6 000 wide, 4 500 high → rows 1 250,
    2 500, 3 750 cut; jambs clear of y 9 000 and 15 000, floor to 4 925, rotation 180 (out of the building, −X)."""
    from engine.peb.builtup_frame import default_sizes
    from engine.peb.endwall import end_wall
    g = end_wall("rafter", "first", 24000, 6000, 0.1, 0.0, default_sizes(24000))["girts"]
    out = apply_openings(g, [{"wall": "first", "at": 9000, "width": 6000, "sill": 0, "height": 4500}], eave=6000)
    j = [m for m in out["members"] if m["role"] == "jamb"]
    assert [(m["start"], m["end"]) for m in j] == [([-125, 8967.5, 4925], [-125, 8967.5, 0]), ([-125, 15032.5, 0], [-125, 15032.5, 4925])]
    assert all(m["rotation"] == 180 for m in j)
    row = [p for p in out["girts"] if p["z"] == 1250]
    assert all(not (9000 < (p["start"][1] + p["end"][1]) / 2 < 15000) for p in row)                     # nothing left in the door
    # row 1 250 pieces 10 → 6 600 (untouched), 5 412.5 → 12 600 (keeps 5 412.5 → 8 925), 11 400 → 18 587.5 (keeps
    # 15 075 → 18 587.5), 17 400 → 23 990 (untouched): 4 pieces
    assert len(row) == 4
    assert sorted((p["start"][1], p["end"][1]) for p in row)[1] == (5412.5, 8925)


@pytest.mark.parametrize("bad, msg", [
    ({**DOOR, "wall": "C"}, "A, B, first or last"),
    ({**DOOR, "width": 100}, "at least 300"),
    ({**DOOR, "height": 6500}, "under the eave"),
])
def test_refusals(bad, msg):
    with pytest.raises(ValueError, match=msg):
        apply_openings(GIRTS, [bad], eave=6000)
