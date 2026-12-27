# Manafe3 engine. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE).
"""Phase 2 step 7: the whole building — building 1 (span 24 000, eave 6 000, slope 0.1, 4 bays of 6 000), composed from
the component cases checked by hand in test_secondary_*, test_bracing, test_endwall, test_openings.

Main frames at both ends (default), braced bays 1 and 4 (default):
    main frame members 5 lines × 4 = 20
    roof: 10 Z lines a side × 4 pieces = 80; eave struts 2 lines × 4 = 8; side girts 8 lines × 4 = 32
    sag rods 80 + ridge ties 4 (one per sag row, across the apex); X-bracing 16 roof + 8 wall = 24; flange braces: rafters 3 interior frames × 2 sides × 3 × 2 = 36 + the end frames'
    INWARD braces 2 × 2 × 3 = 12 (user, 2026-11-08), columns 32 → 80
    wind columns 3 per end = 6 + their cap plates 6; gable girts 18 per end = 36      → 376 members
    cleats: 30 lines × 5 frames = 150 + gable girts on the wind/corner columns per end: 4 full rows × 5 supports + the
    6 250 row × 3 = 23 → 46 → 196
End rafter at the first end instead: −4 main frame members, +5 wind columns + 2 end rafters − 3 = +4, and the 4 column
flange braces at x = 0 go (2 girts × 2 walls, the end columns' inward braces) → 354; + 5 + 3 cap plates → 362.
Since 2026-11-08: + the default end-wall X in that end-rafter wall (2 diagonals) + the LAST end frame's 6 inward rafter
flange braces (the first end has no main frame, so none there) → 370.
COUNT IS NOT CORRECTNESS: the positions behind these numbers are checked in the component tests; here a few are spot-checked
again through the whole-building call.
"""

from collections import Counter

import pytest
from fastapi.testclient import TestClient

from engine.api import app
from engine.peb.building import BuildingInput, peb_building
from engine.sections.builtup import BuiltUpMember

B1 = dict(span=24000, eave_height=6000, roof_slope=0.1, bay_spacing=6000, n_bays=4)


def roles(out):
    return Counter(m["role"] for m in out["members"])


def test_building_1_composition():
    out = peb_building(BuildingInput(**B1))
    r = roles(out)
    assert r["column"] + r["rafter"] == 20
    assert r["purlin"] + r["ridge_purlin"] == 80 and r["eave_strut"] == 8 and r["girt"] == 32
    # + wind-column braces (2026-11-09); + 16 rafter braces at the ridge purlin (open item 11, 2026-11-16); + 4 end-frame
    # rafter braces at the wind-column tops (step 5d, 2026-11-17: 2 end frames × 2 quarter-span columns): 80 + 16 + 4 + 28
    assert r["sag_rod"] == 80 and r["ridge_tie"] == 4 and r["cap_plate"] == 6 and r["roof_brace"] == 16 and r["wall_brace"] == 8 and r["flange_brace"] == 80 + 16 + 4 + 28
    assert r["wind_column"] == 6 and r["gable_girt"] == 36
    assert len(out["members"]) == 376 + 28 + 16 + 4 and len(out["cleats"]) == 196
    wc_off = peb_building(BuildingInput(**B1, wc_top_flange_braces=False))         # NEGATIVE CONTROL: the 5d setting off
    assert roles(wc_off)["flange_brace"] == 80 + 16 + 28 and len(wc_off["members"]) == 376 + 28 + 16
    # NEGATIVE CONTROL: the ridge braces off gives the old counts
    off = peb_building(BuildingInput(**B1, ridge_flange_braces=False, wc_top_flange_braces=False))
    assert roles(off)["flange_brace"] == 80 + 28 and len(off["members"]) == 376 + 28
    assert out["braced_bays"] == [1, 4] and out["designed"] is False
    assert len({m["id"] for m in out["members"]}) == 376 + 28 + 16 + 4 and all(m["gen"] == "peb" for m in out["members"])   # + 16 ridge, + 4 wind-column-top braces
    for m in out["members"]:
        if "section" in m:
            BuiltUpMember.from_dicts(m["section"]["segments"])
    # item 20 (2026-12-16): one M12 bolt per flange brace at its purlin / girt end (128 braces). Its length (2026-12-23, N10 rule,
    # coordinator's pick): grip = the angle's leg 5 + each web 2 (two at a lap) -> 7 + 2.5 washer + 10.8 nut + 2 x 1.75 = 23.8 -> 25;
    # at a lap 9 -> 25.8 -> 30 (by hand, below; was "length BLANK")
    # N6 (2026-12-23): + one M12 per brace at its frame-end clip, grip 8 + 5 = 13 -> 29.8 -> 30: 128 + 128 bolts (76 x 25, 180 x 30)
    fb_bolts = [f for f in out["fasteners"] if f["item"].startswith("bolt M12 x ")]
    assert out["fasteners"][:2] == [{"item": "nut M12", "count": 336}, {"item": "washer M12", "count": 336}]
    assert [f["item"][:15] for f in fb_bolts] == ["bolt M12 x 25 8", "bolt M12 x 30 8"] and sum(f["count"] for f in fb_bolts) == 256 + 8
    # item 14 (2026-12-23): a second M12 at the purlin for the braces that take a wind column's push: 4 beside the quarter-span
    # columns and the ridge pair at both end frames (2 x 2) = 8; 1 bolt failed there (post_top.brace_rows)
    fbh = [h for m in out["members"] if m["role"] == "flange_brace" for h in m["holes"]]
    assert all((h["grip"], h["bolt_length"]) == (13.0, 30.0) for h in fbh if h["end"] == "frame") and 13 + 16.8 == 29.8
    assert all((h["grip"], h["bolt_length"]) in ((7.0, 25.0), (9.0, 30.0)) for h in fbh if h["end"] == "secondary")
    assert [sum(h["bolt_length"] == L for h in fbh) for L in (25.0, 30.0)] == [f["count"] for f in fb_bolts]
    assert 7 + 2.5 + 10.8 + 2 * 1.75 == 23.8 and 9 + 2.5 + 10.8 + 3.5 == 25.8   # longhand, rounded up to 5


def test_spot_positions_through_the_whole_call():
    out = peb_building(BuildingInput(**B1))
    by = {m["id"]: m for m in out["members"]}
    assert by["F2-RA"]["start"] == [6000, 824, 6082.4]                                   # Phase 1 case A
    p = by["RA1-2"]                                                                      # piece 5 400 → 12 600
    assert p["start"][0] == 5400 and p["length"] == 7200
    assert sorted({h["x"] for h in p["holes"] if abs(h["y"] - 33.333) < 1e-3}) == [3560, 3640]   # sag rods at 8 960 / 9 040
    assert by["WF1"]["start"] == [-125, 6000, 0] and by["WF1"]["end"][2] == pytest.approx(6163.835, abs=1e-3)
    gc = [c for c in out["cleats"] if c["host"] == "wind column first" and c["base"][1] == 6000 and c["base"][2] == 1250][0]
    # first end: gable girt rotation 270 → its u = (0, 0, −1), v = (−1, 0, 0): the cleat starts 5 below and runs 180 out (−X)
    assert gc["start"] == [-125, 6000, 1245] and gc["end"] == [-305, 6000, 1245] and gc["width_dir"] == [0, 1, 0]
    assert {m["profile"] for m in out["members"] if m["role"] in ("sag_rod",)} == {"RD12"}


def test_end_rafter_variant_openings_and_options():
    out = peb_building(BuildingInput(**B1, end_first="rafter", bolt="M16", braced_bays=(2,),
                                     openings=({"wall": "A", "at": 7000, "width": 4000, "sill": 0, "height": 4000},)))
    r = roles(out)
    assert "F1-CA" not in {m["id"] for m in out["members"]} and r["end_rafter"] == 2 and r["wind_column"] == 8
    assert r["jamb"] == 2 and r["header"] == 1
    assert all(h["d"] in (18, 14) for m in out["members"] for h in m.get("holes", []))      # M16 frame/lap holes, Ø14 sag-rod holes
    assert any(h["d"] == 18 for m in out["members"] for h in m.get("holes", []))
    assert out["braced_bays"] == [2]
    base = peb_building(BuildingInput(**B1, end_first="rafter"))
    # + 14 ridge-purlin braces (open item 11): 3 interior frames × 2 sides × a pair + the last end frame's 2 inward
    assert len(peb_building(BuildingInput(**B1, end_first="rafter", ridge_flange_braces=False, wc_top_flange_braces=False))["members"]) == 370 + 32
    # + 2 wind-column-top braces at the last end frame only (the end-rafter wall at line 1 has no main frame; step 5d)
    assert len(base["members"]) == 370 + 32 + 14 + 2 + 6   # + 6 at the end rafter's post tops (item 14: 2 corners, WF2, WF4, the ridge pair); 362 + the end-wall X (2) + the last end frame's 6 inward rafter flange braces;
    # + wind-column flange braces: the end-rafter wall 18 (corners 2 + 2, inward only — the girt stops at −200; WF2, WF4 4 each,
    # WF3 6), the main-frame wall 14
    strap = peb_building(BuildingInput(**B1, ridge_tie="strap"))
    ties = [m for m in strap["members"] if m["role"] == "ridge_tie"]
    assert len(ties) == 4 and {m["profile"] for m in ties} == {"PL3x50"}
    assert {"item": "bolt M12 with nut and washer", "count": 8} in strap["fasteners"]
    assert strap["fasteners"][0] == {"item": "nut M12", "count": 320}                    # 80 sag rods × 4


def test_api():
    c = TestClient(app)
    r = c.post("/peb/building", json={**B1, "openings": [{"wall": "B", "at": 3000, "width": 3000, "height": 3500}]})
    assert r.status_code == 200 and len(r.json()["members"]) > 350
    bad = c.post("/peb/building", json={**B1, "braced_bays": [9]})
    assert bad.status_code == 422 and "bay 9" in bad.json()["detail"]


def test_wind_column_flange_braces():
    """User 2026-11-09: flange braces from the gable girts to the wind columns' inner flange, every second girt from the
    top by default, per wall, 0 = none. Hand values on building 1 (both end walls main frames, columns at y 6 / 12 / 18 m)."""
    out = peb_building(BuildingInput(**B1))
    fb = [m for m in out["members"] if m["role"] == "flange_brace" and m["host"].startswith("wind column")]
    at = lambda cid: sorted({m["start"][2] for m in fb if m["host"] == "wind column " + cid})
    # WF1 (top 6 163.8) carries rows 1250 … 5000 → from the top every second: 5000, 2500; WF2 (top 6 764) also 6250 → 6250, 3750, 1250
    # item 20 (2026-12-16): each brace 26 mm (t/2 + b/2 = 1 + 25) below its girt row, on the Z200 gable girt web's free
    # face (rotation 270: the girt's u = -Z, a Z's free side +u): rows 2500 → 2474 and so on (old → new, f2-prep 13)
    assert at("WF1") == [2474, 4974] and at("WF2") == [1224, 3724, 6224] and len(fb) == 2 * (2 + 3 + 2) * 2
    b = next(m for m in fb if m["host"] == "wind column WF1" and m["start"][2] == 2474 and m["end"][1] < 6000)
    # inner flange mid-thickness x = −125 + 316 − 4 = 187; 50 into the girt x = −175 (the bolt, work_end); run 362 → y 5 638;
    # the angle runs on 25 mm past the bolt (end distance): end = work end + 25 (−1, −1, 0)/√2; length 362 √2 + 25
    e = 25 / 2 ** 0.5
    assert b["start"] == [187, 6000, 2474] and b["work_end"] == [-175, 5638, 2474]
    assert b["end"] == [pytest.approx(-175 - e, abs=1e-3), pytest.approx(5638 - e, abs=1e-3), 2474]
    assert b["length"] == pytest.approx(362 * 2 ** 0.5 + 25, abs=1e-3)
    # N6 (2026-12-23) by hand: the clip on the inner flange's face x 187 - 4 = 183, in the leg's bearing plane (z 2474 + 25), on
    # the web side. Its hole on the gauge line (3 off the leg's centre, v = (1, -1, 0)/sqrt2 here): at mid-height (50 off the
    # face) it would be X = 54 + 3 sqrt2 = 58.243 from the web's centre, more than 150/2 - 25 = 50 (the WF flange's tip less 25),
    # so it moves down the gauge line to X = 50: a/sqrt2 = 50 - 3/sqrt2 = 47.879 (a along the brace from the work point),
    # n = 47.879 - 2.121 - 4 = 41.757. The angle starts 25 before it: a0 = 47.879 sqrt2 - 25 = 42.711 -> piece start
    # (187 - 30.201, 6000 - 30.201); its hole to the girt moves to 362 sqrt2 - 42.711 = 469.234 on the piece
    a0 = 47.879 * 2 ** 0.5 - 25
    assert b["piece_start"] == [pytest.approx(187 - a0 / 2 ** 0.5, abs=2e-3), pytest.approx(6000 - a0 / 2 ** 0.5, abs=2e-3), 2474.0]
    assert b["piece_length"] == pytest.approx(362 * 2 ** 0.5 + 25 - a0, abs=2e-3)
    assert b["width_dir"] == [0.0, 0.0, -1.0] and b["holes"][0]["x"] == pytest.approx(362 * 2 ** 0.5 - a0, abs=2e-3)
    assert {k: b["holes"][0][k] for k in ("face", "y", "d", "bolt", "end", "grip", "bolt_length")} == {
        "face": "web", "y": 3.0, "d": 14.0, "bolt": "M12", "end": "secondary", "grip": 9.0, "bolt_length": 30.0}   # a gable-girt lap: 5 + 2 + 2
    assert {k: b["holes"][1][k] for k in ("x", "y", "end", "grip", "bolt_length")} == {"x": 25.0, "y": 3.0, "end": "frame", "grip": 13.0, "bolt_length": 30.0}
    c = next(x for x in out["brace_clips"] if x["for"] == b["id"])
    assert c["host_id"] == "WF1" and c["profile"] == "PL8x60" and c["length"] == 100.0 and c["designed"] is False
    assert c["start"] == [183.0, 6000 - 45.0, 2474 + 25 + 4] and c["end"] == [83.0, 5955.0, 2503.0]   # flush with the tip: mid-width 75 - 30
    assert c["n_hole"] == pytest.approx(41.757, abs=2e-3) and c["X_hole"] == 50.0 and c["holes"] == [{"face": "plate", "x": 41.757, "y": 5.0, "d": 14.0}]
    w = next(x for x in out["welds"] if x["between"][0] == c["id"])
    assert (w["between"][1], w["type"], w["leg"], w["length"], w["status"]) == ("WF1", "double fillet", 5.0, 120.0, "NOT DESIGNED")
    assert b["profile"] == "L50x5" and b["type"] == "brace"
    off = peb_building(BuildingInput(**B1, wc_braces_first=0))
    fb0 = [m for m in off["members"] if m["role"] == "flange_brace" and m["host"].startswith("wind column")]
    assert len(fb0) == 14 and all(m["wall"] == "last" for m in fb0)                      # switched off on the first wall only
    every3 = peb_building(BuildingInput(**B1, wc_braces_last=3))
    assert sorted({m["start"][2] for m in every3["members"] if m.get("host") == "wind column WL2"}) == [2526, 6276]   # 6250, then every third
    # (item 20: the last wall's gable girts are turned the other way, rotation 90, u = +Z: its braces go UP 26 to the free face)
    with pytest.raises(ValueError, match="whole number"):
        peb_building(BuildingInput(**B1, wc_braces_first=-1))


def test_flange_brace_seats_items_20_and_18():
    """Item 20 (user 2026-12-16: lengths and weights may change): every flange brace's connected leg on ONE face of its
    purlin / girt web (the side free of the bottom flange), one M12 hole in the brace 25 from its end, and the matching hole
    in the web. Item 18 (Claude's "next purlin" proposal, TO CONFIRM): a wind-column-top brace goes to the nearest purlin
    whose seated brace clears the cap plate (95 each way along the slope) + 5 weld + 25, the angle + the N6 clip (25 + 8)."""
    import math
    from engine.peb.bracing import frame
    from engine.peb.building import resolve
    out = peb_building(BuildingInput(**B1))
    fb = [m for m in out["members"] if m["role"] == "flange_brace"]
    assert len(fb) == 128 and all({h["d"] for h in m["holes"]} == {14.0} for m in fb) and Counter(len(m["holes"]) for m in fb) == {2: 120, 3: 8}   # + N6's frame-end hole
    # N6 (2026-12-23): one clip per brace, on its host's inner flange (inside the tip, clear of the web: tw <= 8 here), the
    # angle's end corners clear of the flange face and the web (set-out numbers from the clip's own frame)
    clips = {c["for"]: c for c in out["brace_clips"]}
    assert set(clips) == {m["id"] for m in fb} and all(c["host_id"] for c in clips.values())
    for c in clips.values():
        half = 75.0 if c["host_id"].startswith("W") else 125.0
        assert 4.0 < c["X_inner"] and c["X_outer"] <= half + 1e-6 and c["corner_n_min"] > 5 and c["corner_X_min"] > 4.0 + 5
        assert 25 - 1e-6 <= c["n_hole"] <= 50 + 1e-6 and c["X_outer"] - c["X_hole"] >= 25 - 1e-6
    # NEGATIVE CONTROL: the angle NOT cut back (ending at its work point, the flange's mid-thickness) has corners in the flange
    m0 = next(m for m in fb if m["host"] == "rafter A")
    x, u, v = frame(m0["start"], m0["end"], m0["rotation"])
    d = [m0["end"][k] - m0["start"][k] for k in range(3)]
    f = [0.0, d[1], d[2]]
    f = [q / math.hypot(*f) for q in f]
    n0 = min(sum((cv * v[k] + cu * u[k]) * f[k] for k in range(3)) - 6.0 for cv, cu in ((-25, -25), (25, -25), (-25, 25)))
    assert n0 < -6.0 and clips[m0["id"]]["corner_n_min"] > 5
    for m in fb:                                   # the brace runs in a plane parallel to the web: its axis ⊥ w
        x, _, _ = frame(m["start"], m["end"])
        assert abs(sum(x[i] * m["width_dir"][i] for i in range(3))) < 1e-4      # (coordinates to 0.001 mm)
        assert m["length"] == pytest.approx(math.dist(m["start"], m["work_end"]) + 25 + 36 * (len(m["holes"]) - 2), abs=2e-3)   # 36 per extra M12 (3 d, item 14)
    # by hand, a column brace: side A girt GA3 at z 3750, Z200 at rotation 90 (u = +Z, the free side): 1 + 25 = 26 up
    z = resolve(BuildingInput(**B1))[0].sizes
    d = z.hw_base + (z.hw_knee - z.hw_base) * 3776 / 6000 + 2 * z.tf
    b = next(m for m in fb if m["line"] == "GA3" and m["start"][0] == 6000.0 and m["work_end"][0] < 6000)
    assert b["start"] == [6000.0, pytest.approx(d - z.tf / 2, abs=1e-3), 3776.0]
    assert b["work_end"] == [pytest.approx(6000 - (d - z.tf / 2 + 50), abs=1e-3), -50.0, 3776.0] and b["width_dir"] == [0.0, 0.0, 1.0]
    # the web holes: every brace's hole in a piece of its line ("for" = the brace), two where the pieces lap
    web = Counter(h["for"] for m in out["members"] if m["role"] in ("purlin", "ridge_purlin", "girt", "gable_girt", "eave_strut")
                  for h in m.get("holes", []) if "for" in h)
    assert set(web) == {m["id"] for m in fb} and set(web.values()) <= {1, 2}
    # item 18 by hand: the roof distance along up = (0.995037, 0.0995037) from the eave point (0, 6000)
    up = (1 / math.sqrt(1.01), 0.1 / math.sqrt(1.01))
    s = lambda y, zz: y * up[0] + (zz - 6000) * up[1]
    cap = next(m for m in out["members"] if m["id"] == "WF1-CAP")
    s_wc = s(cap["start"][1], cap["start"][2])
    line = {m["line"]: m for m in out["members"] if m["role"] == "purlin" and m["side"] == "A"}
    near = lambda ln: abs(s(line[ln]["start"][1], line[ln]["start"][2]) + 26 - s_wc)
    assert near("RA5") < 95 + 5 + 25 + 33 < near("RA6")      # NEGATIVE CONTROL: the nearest purlin (RA5, old) does not clear
    wc = [m for m in fb if m.get("wc_top")]
    assert len(wc) == 4 and {m["line"] for m in wc} == {"RA6", "RB6"}
