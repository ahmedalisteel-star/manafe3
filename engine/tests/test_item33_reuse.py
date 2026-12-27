# Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE).
"""Open item 33 (user 2026-12-03): Design Check reuses its own AISC frame-line results for the flange-brace cleat forces
instead of running the building analysis a second time (design_run.cleat_fail_rows(..., line_results)).

On the apex fixture (10 FAILS cleats with the flange-brace forces, test_design_cleat_rows):
- the analysis built from Design Check's AISC lines (analysis_with_lines) equals analyse_building value for value, except
  the STAAD text a reused line does not carry;
- the same with one frame line left out (that line is solved inside, as before);
- the cleat FAILS rows from the reused lines equal the rows from a fresh building analysis.
NEGATIVE CONTROL: the reused lines with every moment scaled by 1.5 give different cleat rows, so the rows do read the
reused results (a function that ignored them would pass the identity check)."""
from __future__ import annotations

import json

import pytest

from engine.analysis.building_analysis import analyse_building, analysis_with_lines
from engine.design.design_run import DesignSettings, cleat_fail_rows
from engine.design.serviceability import ServiceLimits
from engine.design.sizing import evaluate, explicit
from engine.peb.building import BuildingInput, peb_building, resolve
from engine.peb.builtup_frame import BuiltUpSizes
from engine.peb.loads_input import LoadsInput
from engine.tests.test_app_fixtures import FIX

pytestmark = pytest.mark.slow


def _canon(x) -> str:
    return json.dumps(x, sort_keys=True, default=str, allow_nan=True)


def _no_staad(an: dict) -> dict:
    an = json.loads(_canon(an))
    for f in an["frames"]:
        (f.get("result") or {}).pop("staad", None)
    return an


@pytest.fixture(scope="module")
def apex():
    f = json.loads((FIX / "building1-apex.json").read_text(encoding="utf-8"))
    b = resolve(BuildingInput(**f["building"], sizes=BuiltUpSizes(**f["sizes"])))[0]
    li = LoadsInput(**f["loads"])
    s = DesignSettings(stability="prismatic").check()
    ev = evaluate(b, li, explicit(b.sizes), code="AISC", stability=s.stability, limits=ServiceLimits.from_dict(s.limits))
    lines = {k - 1: l["result"] for l in ev["lines"] for k in l["lines"]}      # as check_building builds them
    return {"b": b, "li": li, "lines": lines, "fresh": analyse_building(b, li), "out": peb_building(b)}


def test_analysis_from_design_lines_equals_analyse_building(apex):
    reused = analysis_with_lines(apex["b"], apex["li"], apex["lines"])
    assert _canon(_no_staad(reused)) == _canon(_no_staad(apex["fresh"]))
    assert all("staad" not in (f.get("result") or {}) for f in reused["frames"])   # reused lines: no STAAD text


def test_a_missing_line_is_solved_inside(apex):
    some = dict(apex["lines"])
    gone = max(int(f["same_as"]) - 1 for f in apex["fresh"]["frames"])   # a line solved on its own (not "same as")
    some.pop(gone)
    reused = analysis_with_lines(apex["b"], apex["li"], some)
    assert _canon(_no_staad(reused)) == _canon(_no_staad(apex["fresh"]))
    solved_here = [f for f in reused["frames"] if f.get("result") and "staad" in f["result"]]
    assert solved_here, "the line left out was not solved inside"


def test_cleat_rows_identical_and_negative_control(apex):
    b, li, out = apex["b"], apex["li"], apex["out"]
    before = cleat_fail_rows(b, out, li)                       # the old path: a fresh building analysis
    after = cleat_fail_rows(b, out, li, apex["lines"])
    assert len(before) == 10                                    # test_design_cleat_rows: apex has 10 FAILS cleats
    assert _canon(after) == _canon(before)
    # NEGATIVE CONTROL: scale every moment of the reused lines by 1.5 -> the rows change
    scaled = {int(k): v for k, v in json.loads(_canon(apex["lines"])).items()}
    for res in scaled.values():
        for c in res["results"].values():
            for sts in c["members"].values():
                for st in sts:
                    st[3] *= 1.5
    assert _canon(cleat_fail_rows(b, out, li, scaled)) != _canon(before)
