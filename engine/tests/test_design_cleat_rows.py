# Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE).
"""F1 build step 6 (user 2026-12-02, option a): Design Check has one row per NOT EVALUATED cleat, with no ratio, so the Design
panel counts and shows every one (before step 6 building1 read "0 not evaluated" with 30 NOT EVALUATED cleats).

The test fails if the Design rows and the cleat checks' NOT EVALUATED cleats differ, on the three app fixtures: building1 30,
apex 26, post-and-beam 30 (the step 3 record). NEGATIVE CONTROL: a cleat given a host it does not have in the cleat checks'
input only → the lists differ.

And one row per FAILS cleat (answer 8, approved 2026-12-02 as measured): with the flange-brace forces, apex and sized have 10
each (weld metal at 6 mm on PL8), their U the ratio and the cleat checks' fix options shown; the model is not resized (N11).
NEGATIVE CONTROL: without the flange-brace forces no cleat fails."""
from __future__ import annotations

import copy
import dataclasses
import json

import pytest

from engine.connections.cleats import building_cleats
from engine.connections.joints import joint_list
from engine.design.design_run import cleat_rows
from engine.peb.building import BuildingInput, peb_building, resolve
from engine.peb.builtup_frame import BuiltUpSizes
from engine.peb.loads_input import LoadsInput
from engine.tests.test_app_fixtures import BUILDING1_REQUEST, FIX, POST_BEAM_REQUEST

LI = LoadsInput(V=45, exposure="C")


def _from_request(req):
    from engine.api import BuildingRequest, _building_input
    return resolve(_building_input(BuildingRequest(**req)))[0]


def _apex():
    f = json.loads((FIX / "building1-apex.json").read_text(encoding="utf-8"))
    return resolve(BuildingInput(**f["building"], sizes=BuiltUpSizes(**f["sizes"])))[0]


CASES = {"building1": (lambda: _from_request(BUILDING1_REQUEST), 30), "apex": (_apex, 26),
         "post-and-beam": (lambda: _from_request(POST_BEAM_REQUEST), 30)}


def _ne(b, out):
    return sorted(x["joint"] for x in building_cleats({"joints": joint_list(b, out)}, out, LI, b=b)["cleats"] if x["status"] == "NOT EVALUATED")


@pytest.mark.parametrize("name", [pytest.param(n, marks=() if n == "building1" else pytest.mark.slow) for n in CASES])
def test_design_rows_are_the_not_evaluated_cleats(name):
    make, n = CASES[name]
    b = make()
    out = peb_building(b)
    rows = cleat_rows(out)
    assert sorted(r["id"] for r in rows) == _ne(b, out), "the Design cleat rows differ from the cleat checks' NOT EVALUATED cleats"
    assert len(rows) == n
    assert all(r["ratio"] is None and r["not_evaluated"] and not r["verified"] and r["kind"] == "cleat" for r in rows)
    assert all(r["governing"].startswith("NOT EVALUATED: ") for r in rows)


def test_negative_control_the_counts_differ():
    b = _from_request(BUILDING1_REQUEST)
    out = peb_building(b)
    rows = cleat_rows(out)
    hosted = copy.deepcopy(out)
    i = int(rows[0]["id"][2:]) - 1
    hosted["cleats"][i]["designed"] = False                    # one more cleat NOT EVALUATED in the checks' input only
    k = next(j for j, c in enumerate(hosted["cleats"]) if c.get("host_id") and c.get("designed") is not False)
    hosted["cleats"][k]["designed"] = False
    assert sorted(r["id"] for r in rows) != _ne(b, hosted)


# ---- the FAILS rows (answer 8; user 2026-12-02: approved as measured, the fix options shown, no resize — N11) --------------------
# V 45, exposure C, through-fastened roof, AISC (the measure: D:\Manafe3-pending\fast-track-f1\step6\fails.py)
# items 20 / 18 (2026-12-16, old -> new in f2-prep 13): the flange braces 26 up the slope and 25 longer change the brace
# forces at these cleats: apex 1.0431 / 1.0101 / 1.002 -> 1.0407 / 1.0071 / 1.0046; sized 1.0639 / 1.0369 / 1.0183 ->
# 1.0616 / 1.0341 / 1.021. Same 10 cleats, all still FAILS, no resize.
U_APPROVED = {"apex": {"CL8": 1.0407, "CL63": 1.0407, "CL12": 1.0071, "CL14": 1.0071, "CL67": 1.0071, "CL69": 1.0071,
                       "CL127": 1.0046, "CL129": 1.0046, "CL147": 1.0046, "CL149": 1.0046},
              "sized": {"CL8": 1.0616, "CL63": 1.0616, "CL12": 1.0341, "CL14": 1.0341, "CL67": 1.0341, "CL69": 1.0341,
                        "CL127": 1.021, "CL129": 1.021, "CL147": 1.021, "CL149": 1.021}}


def _fixture_tf(name):
    f = json.loads((FIX / f"{name}.json").read_text(encoding="utf-8"))
    return resolve(dataclasses.replace(BuildingInput(**f["building"], sizes=BuiltUpSizes(**f["sizes"])), roof_type="through_fastened"))[0]


@pytest.mark.slow
@pytest.mark.parametrize("name", ["apex", "sized"])
def test_fails_rows_as_approved(name):
    from engine.design.design_run import DesignSettings, check_building
    b = _fixture_tf("building1-apex" if name == "apex" else "building1-sized")
    out = peb_building(b)
    from engine.api import DesignSettingsIn
    d = check_building(b, LI, DesignSettings(**DesignSettingsIn(code_basis="AISC").model_dump()))   # as measured (the API defaults)
    rows = [r for r in d["rows"] if r["kind"] == "cleat" and r["ratio"] is not None]
    got = {r["id"]: r["ratio"] for r in rows}
    assert got == U_APPROVED[name], got
    s = d["summary"]                                   # approved old -> new: rows, not evaluated, largest ratio
    assert (len(d["rows"]), s["not_evaluated"], s["max_ratio"]) == {"apex": (358, 26, 1.0407), "sized": (342, 26, 1.0616)}[name]
    assert s["max_by_type"]["cleat"]["max_ratio"] == s["max_ratio"] and s["max_by_type"]["cleat"]["not_evaluated"] == 26
    for r in rows:
        assert r["kind"] == "cleat" and not r["verified"] and not r["not_evaluated"] and r["status"].startswith("FAILS")
        assert r["governing"].startswith("weld metal (6 mm both sides")
        assert any("a PL10 cleat (J2.2b max 8 mm)" in o for o in r["fix_options"]), r["fix_options"]
        assert out["cleats"][int(r["id"][2:]) - 1]["profile"] == r["section"]          # no resize: the model's own cleat
    # the FAILS and NOT EVALUATED rows never share a cleat
    assert not set(got) & {r["id"] for r in cleat_rows(out)}


@pytest.mark.slow
def test_fails_rows_negative_control():
    """NEGATIVE CONTROL: the same apex cleats without the flange-brace forces (the 5a checks alone) fail nowhere, so the rows
    above come from the flange-brace forces, as measured."""
    from engine.connections.cleats import building_cleats
    b = _fixture_tf("building1-apex")
    out = peb_building(b)
    before = building_cleats({"joints": joint_list(b, out)}, out, LI, b=b)["cleats"]
    assert not [x for x in before if str(x["status"]).startswith("FAILS")]
