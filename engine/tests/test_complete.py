# Manafe3 engine. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE).
"""Sizes and proposal numbers for an imported IFC building (engine/connections/complete.py), against longhand in this file."""

import math

import pytest
from fastapi.testclient import TestClient

from engine.api import app
from engine.connections.complete import complete

client = TestClient(app)
FEXX = 482.0


def fillet(leg: float) -> float:
    """One fillet, N per mm: 0.75 x 0.6 FEXX x 0.707 leg (AISC 360-16 J2.4)."""
    return 0.75 * 0.6 * FEXX * leg / math.sqrt(2)


def one(kind: str, **row) -> dict:
    return complete({kind: [{"key": "k", **row}]})[kind][0]


def test_web_to_flange_weld_carries_all_the_web_can_give():
    r = one("web_flange", tw=6, tf=10, grade="A572 Gr50")
    web = 0.6 * 345 * 6                       # shear yield, phi 1.0 (G2.1)
    assert (r["status"], r["leg"], r["cjp"], r["both"]) == ("ASSUMED", 5, False, True)
    assert 2 * fillet(r["leg"]) >= web > 2 * fillet(4)     # one size less would not do


@pytest.mark.parametrize("t,leg", [(10, 8), (12, 10)])
def test_plate_weld_is_as_strong_as_the_plate(t, leg):
    r = one("plate_welds", t=t, grade="A572 Gr50", t_host=10)
    assert r["leg"] == leg and not r["cjp"]
    assert 2 * 1.5 * fillet(leg) >= 0.9 * 345 * t          # pulled across the weld: 1.5 (J2-5)


def test_file_size_is_kept_only_when_it_is_enough():
    assert one("plate_welds", t=10, grade="A572 Gr50", t_host=6, leg=8, both=True)["file_enough"] is True
    small = one("plate_welds", t=12, grade="A572 Gr50", t_host=6, leg=6, both=True)
    assert (small["file_enough"], small["leg"]) == (False, 10)
    assert one("plate_welds", t=10, grade="A572 Gr50", t_host=6, leg=8, both=False)["file_enough"] is False   # one side only


def test_an_unknown_grade_gets_no_size():
    for kind, row in (("web_flange", {"tw": 6, "tf": 10}), ("plate_welds", {"t": 10, "t_host": 10})):
        r = one(kind, grade="XYZ 999", **row)
        assert r["status"] == "NOT EVALUATED" and "leg" not in r


def test_flange_brace_numbers():
    r = one("flange_braces", hw=582.3, tw=6, bf=200, tf=10, grade="A572 Gr50", length=10566, spacing=1624.7, brace_len=979, brace_angle=45)
    aw = 582.3 * 6 / (200 * 10)
    rt = 200 / math.sqrt(12 * (1 + aw / 6))
    lp, lr = 1.1 * rt * math.sqrt(200000 / 345), math.pi * rt * math.sqrt(200000 / (0.7 * 345))
    assert r["rt"] == pytest.approx(rt, abs=0.1)
    assert r["kept"] == pytest.approx(1 - 0.3 * (1624.7 - lp) / (lr - lp), abs=0.01)
    assert r["kept_now"] == pytest.approx(math.pi ** 2 * 200000 / (10566 / rt) ** 2 / 345, abs=0.01)
    assert r["every"] == 1 and r["kept_second"] < 0.9
    P = 0.02 * 345 * 200 * 10 / 1000 / math.cos(math.pi / 4)
    assert r["P"] == pytest.approx(P, abs=0.1)
    assert r["rows"][1][2] == pytest.approx(P / (0.75 * 0.45 * 800 * math.pi * 36 / 1000), abs=0.01)   # M12, 8.8: 0.45 Fu (Table J3.2)


def test_rod_end_is_checked_for_the_rods_own_tension():
    row = {"d": 20, "grade": "ASTM A36M", "n": 2, "bolt_d": 16, "bolt_grade": "A325 (Group A)", "hole": 18, "t": 10, "b": 64, "plate_grade": "A572 Gr50",
           "edge": 40, "weld_len": 203.1, "arm": 70.8, "angle": 18.4, "leg": 6}
    r = one("rod_ends", **row)
    T = r["T"]
    assert T == pytest.approx(0.9 * 250 * math.pi * 100 / 1000, rel=0.01)
    assert (r["H"], r["V"]) == (pytest.approx(T * math.cos(math.radians(18.4)), abs=0.1), pytest.approx(T * math.sin(math.radians(18.4)), abs=0.1))
    assert r["rows"][0][2] == pytest.approx(T / (2 * 0.75 * 372 * math.pi * 64 / 1000), abs=0.01)
    assert r["ok"] and "NOT EVALUATED" in r["open"]
    # an unknown bolt is not a pass, and goes out as null
    bad = one("rod_ends", **{**row, "bolt_grade": "?"})
    assert bad["rows"][0][2] is None and not bad["ok"]
    assert client.post("/ifc/complete", json={"rod_ends": [{"key": "k", **row, "bolt_grade": "?"}]}).status_code == 200


def test_rod_lift_bends_the_column_sideways():
    row = {"d": 20, "grade": "ASTM A36M", "lift": 85, "angle": 45, "foot": 89.8, "leg": 6, "bf": 200, "tf": 10, "host_grade": "A572 Gr50"}
    r = one("rod_lifts", **row)
    T = 0.9 * 250 * math.pi * 100 / 1000
    H = T / math.sqrt(2)
    assert r["status"] == "PROPOSAL" and r["T"] == pytest.approx(T, rel=0.01) and r["H"] == pytest.approx(H, rel=0.01)
    assert r["M"] == pytest.approx(H * 0.085, rel=0.01)
    # two flanges 10 x 200 on edge: Z = 2 x 10 x 200^2 / 4 = 200 000 mm3; 0.9 x 345 x Z = 62.1 kNm
    assert r["rows"][0][2] == pytest.approx(H * 0.085 / 62.1, abs=0.002)
    # two fillets of 6: 0.75 x 0.6 x 482 x 4.243 x 89.8 x 2 = 165.3 kN
    assert r["rows"][1][2] == pytest.approx(T / 165.3, abs=0.005)
    # twice the rise, twice the moment; an unknown grade is not a pass
    assert one("rod_lifts", **{**row, "lift": 170})["M"] == pytest.approx(2 * r["M"], rel=0.01)
    assert "rows" not in one("rod_lifts", **{**row, "host_grade": "?"})


def test_knee_flange_thickness():
    r = one("bolted_flanges", d=24, bolt_grade="A325 (Group A)", gauge=100, pitch=110, tw=6, leg=5, t=10, grade="A572 Gr50")
    T = 0.75 * 620 * math.pi * 144 / 1000
    t = math.sqrt(4 * T * 1000 * ((100 - 6) / 2 - 12) / (0.9 * 110 * 450))
    assert r["bolt_T"] == pytest.approx(T, abs=0.2) and r["t_full"] == pytest.approx(t, abs=0.1) and r["share"] == pytest.approx((10 / t) ** 2, abs=0.01)


def test_api():
    ok = client.post("/ifc/complete", json={"web_flange": [{"key": "m1", "tw": 6, "tf": 10, "grade": "A572 Gr50"}]})
    assert ok.status_code == 200 and ok.json()["web_flange"][0]["leg"] == 5
    assert "NOT FOR ISSUE" in ok.json()["banner"] and not any(ok.json()["verified"].values())
    assert client.post("/ifc/complete", json={"web_flange": [{"key": "m1"}]}).status_code == 422
