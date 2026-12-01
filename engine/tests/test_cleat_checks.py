# Manafe3 engine. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE).
"""Fast track F1, build step 3 (open item 22, user 2026-12-01): the checks take a cleat's host from host_id, never the
nearest member. A cleat with no host and a long cleat (designed False) read NOT EVALUATED with the reason and no U, and no
flange brace or weld result may use one.

Building 1 (span 24 000, 4 bays; hosts by hand in test_cleat_hosts.py): 196 cleats. Not evaluated: 10 eave-strut + 16
corner gable cleats (no host) + 4 long cleats = 30; the other 166 are DESIGNED (V 45, exposure C, through-fastened).

Flange braces, by hand:
    WF2 has brace points at z 1 250, 3 750 and 6 250 (column top 6 763.8): the longer side of each is 2 500. Without the one
    at 3 750, both its neighbours have 6 250 − 1 250 = 5 000.
    frame 3's ridge pair (RA10 and RB10, 4 braces) is one group: 0.25 per brace, half the force into each cleat. Without
    RA10's cleat, RB10's 2 braces are alone: 0.5 each, all of the force into RB10's cleat, half the stiffness. Its
    unbraced length grows by the distance between the two points, 2 × (rafter length − s).
Flange-to-web welds, by hand: lb = t_cleat + 5 (tf + 5). Wind column, tf 8: 8 + 5 × 13 = 73 (a PL6 cleat: 71; CL1 is the
    eave-strut cleat with no host, so a PL20 there must change nothing). The 4 long cleats are 6 000 from the eave along Y, √1.01 ×
    6 000 = 6 030 along the rafter, past the 3 000-odd mm haunch piece: segment 2 of F1-RA, F1-RB, F5-RA and F5-RB.

Every check has a negative control: without the new rule, or with its trigger removed, the old result comes back.
The frames' moments and shears are constants here (no analysis): only the rules are tested, not the forces.
"""

import copy
import json
import math
from collections import Counter

import pytest

import engine.connections.cleats as C
import engine.connections.stability_braces as S
import engine.connections.welds as W
from engine.connections.joints import cleat_unsupported, joint_list
from engine.design.cfs_checks import LONG_CLEAT_NOTE, cfs_checks, long_cleat_rows
from engine.design.design_run import secondary_rows
from engine.peb.building import BuildingInput, peb_building, resolve
from engine.peb.loads_input import LoadsInput

B1 = dict(span=24000, eave_height=6000, roof_slope=0.1, bay_spacing=6000, n_bays=4, roof_type="through_fastened")
LI = LoadsInput(V=45, exposure="C")
LONG = {"CL171": "F1-RA", "CL173": "F1-RB", "CL194": "F5-RA", "CL196": "F5-RB"}
RESULTS = {"checks", "governing", "weld_leg", "host", "cases", "weld_flow_max"}       # what a NOT EVALUATED cleat never has


@pytest.fixture(scope="module")
def made():
    b, _ = resolve(BuildingInput(**B1))
    return b, peb_building(b)


def cl(out, line, x):
    """(index, cleat) of the cleat of a line at a support."""
    found = [(i, c) for i, c in enumerate(out["cleats"]) if c["line"] == line and round(c["x"]) == x]
    assert len(found) == 1
    return found[0]


def joints(b, out):
    return {"joints": joint_list(b, out)}


def hosts_of(j):
    return [m["id"] for m in j["members"] if "distance" in m]


def status(r):
    return {x["joint"]: x["status"] for x in r["cleats"]}


# ------------------------------------------------------------------------------------------------- joints and cleats

def test_joints_take_the_host_from_host_id(made):
    b, out = made
    js = {j["id"]: j for j in joint_list(b, out) if j["type"] == "cleat"}
    for i, c in enumerate(out["cleats"]):
        assert hosts_of(js[f"CL{i + 1}"]) == ([c["host_id"]] if c["host_id"] else [])
    mem = {m["id"]: m for m in out["members"]}
    assert Counter(mem[h]["role"] for j in js.values() for h in hosts_of(j)) == {"rafter": 104, "column": 40, "wind_column": 26}
    assert "no steel under the cleat's whole foot" in js["CL1"]["notes"][0] and "notes" not in js["CL6"]
    assert hosts_of(js["CL171"]) == ["F1-RA"] and js["CL171"]["notes"] == [out["cleats"][170]["note"]]
    # NEGATIVE CONTROL: the nearest member to CL1 is a real one, 0 mm away; it is not used. Another host_id is followed
    other = copy.deepcopy(out)
    other["cleats"][0]["host_id"] = "F1-CB"
    j = next(j for j in joint_list(b, other) if j["id"] == "CL1")
    assert hosts_of(j) == ["F1-CB"] and j["members"][-1]["distance"] > 20000, "test-only host; the real cleats have no host, item 28"


def test_no_host_and_long_cleats_are_not_evaluated(made):
    b, out = made
    r = C.building_cleats(joints(b, out), out, LI, b=b)
    assert r["counts"] == {"DESIGNED": 166, C.NOT_EVALUATED: 30}
    ne = {x["joint"]: x for x in r["cleats"] if x["status"] == C.NOT_EVALUATED}
    no_host = {f"CL{i + 1}" for i, c in enumerate(out["cleats"]) if c["line"] in ("RA0", "RB0") or c["x"] in (125, 23875) and c["frame"] is None}
    assert len(no_host) == 26 and set(ne) == no_host | set(LONG)
    for k, x in ne.items():
        assert not RESULTS & set(x) and x["missing"]
        assert ("no steel under the cleat's whole foot" in x["missing"][0]) == (k in no_host)
    assert all(ne[k]["missing"] == [out["cleats"][int(k[2:]) - 1]["note"]] for k in LONG)
    # NEGATIVE CONTROLS: the same cleats are checked once the trigger is removed (a host_id; no designed False)
    free = copy.deepcopy(out)
    for k, h in LONG.items():
        del free["cleats"][int(k[2:]) - 1]["designed"]
    free["cleats"][0]["host_id"] = "F1-RA"                    # CL1: test-only host; the real cleats have no host, item 28
    s = status(C.building_cleats(joints(b, free), free, LI, b=b))
    assert (all(s[k] == "DESIGNED" for k in [*LONG, "CL1"])
            and Counter(s.values()) == {"DESIGNED": 171, C.NOT_EVALUATED: 25}), "test-only host; the real cleats have no host, item 28"


def test_every_way_a_cleat_can_have_no_usable_host(made):
    b, out = made
    mem = {m["id"]: m for m in out["members"]}
    bad = copy.deepcopy(out)
    i = [5, 6, 7, 8]                                          # CL6 … CL9: DESIGNED on the real building
    del bad["cleats"][i[0]]["host_id"]                        # a file from before host_id
    bad["cleats"][i[1]]["host_id"] = "F9-RA"                  # a member that is not in the model
    bad["cleats"][i[2]].update(host_id=None, note="Long cleat needs a detail: 327 mm")
    bad["cleats"][i[3]]["designed"] = False                   # not designed, no note
    assert all(cleat_unsupported(out["cleats"][k], mem) == [] for k in i)
    r = {x["joint"]: x for x in C.building_cleats(joints(b, bad), bad, LI, b=b)["cleats"]}
    texts = ("not linked to a member", "F9-RA is not in the model", "no steel under", "NOT DESIGNED")
    for k, t in zip(i, texts):
        x = r[f"CL{k + 1}"]
        assert x["status"] == C.NOT_EVALUATED and t in x["missing"][0] and not RESULTS & set(x)
    assert r["CL8"]["missing"][1] == "Long cleat needs a detail: 327 mm"        # the over-the-limit note is kept
    # joints made with another host (as the old nearest-member rule would): not used
    jr = joints(b, out)
    j = next(j for j in jr["joints"] if j["id"] == "CL6")
    j["members"][-1]["id"] = "F1-CA"
    x = next(x for x in C.building_cleats(jr, out, LI, b=b)["cleats"] if x["joint"] == "CL6")
    assert x["status"] == C.NOT_EVALUATED and "F1-CA is not the cleat's host_id F1-RA" in x["missing"][0] and not RESULTS & set(x)


# ------------------------------------------------------------------------------------------------- flange braces

@pytest.fixture
def constant_moment(monkeypatch):
    """Every host: 100 kN·m of inner-flange compression all along (no inflection points, Cd = 1)."""
    monkeypatch.setattr(S, "_moment_rows", lambda host, analysis, wc: {"C": [(0.0, -100.0), (20000.0, -100.0)]})


def braces(b, out):
    return S.building_stability_braces(joints(b, out), out, {"frames": []}, LI, b=b)


def points(r, host):
    return {round(x["s"]): x for x in r["flange_braces"] if x["host"] == host}


def uses_a_bad_cleat(out, r):
    """Independent of the code under test: every brace point with a result whose cleat is NOT EVALUATED, found from the
    point's own text ("<line> at <x>")."""
    bad = {(c["line"], f"{c['x']:g}") for c, x in zip(out["cleats"], r["cleats"]["cleats"]) if x["status"] == S.NOT_EVALUATED}
    return [x for x in r["flange_braces"] if "cleat" in x and tuple(x["cleat"].split(" at ")) in bad]


def test_no_flange_brace_on_building_1_uses_a_not_evaluated_cleat(made, constant_moment):
    b, out = made
    r = braces(b, out)
    assert r["cleats"]["counts"][S.NOT_EVALUATED] == 30
    assert uses_a_bad_cleat(out, r) == [] and len(r["flange_braces"]) == 78
    assert all(x["status"] != S.NOT_EVALUATED for x in r["flange_braces"])
    bad = {f"{c['line']}@{round(c['x'])}" for c in out["cleats"] if c["host_id"] is None or "designed" in c}
    assert not bad & set(r["flange_brace_N"])


@pytest.mark.parametrize("change", [{"host_id": None}, {"designed": False}])
def test_a_wind_column_brace_on_a_not_evaluated_cleat(made, constant_moment, change):
    b, out = made
    p0 = points(braces(b, out), "WF2")
    assert {k: x["demand"]["Lbr"] for k, x in p0.items()} == {1250: 2500.0, 3750: 2500.0, 6250: 2500.0}
    cut = copy.deepcopy(out)
    i, c = cl(cut, "GF3750", 12000)
    c.update(change)
    r = braces(b, cut)
    p = points(r, "WF2")
    x = p[3750]
    assert x["status"] == S.NOT_EVALUATED and f"its cleat CL{i + 1} (the brace's support) is NOT EVALUATED" in x["missing"][0]
    assert not {"checks", "governing", "demand", "stiffness", "split", "angle"} & set(x)
    assert "GF3750@12000" not in r["flange_brace_N"] and uses_a_bad_cleat(cut, r) == []
    assert p[1250]["demand"]["Lbr"] == p[6250]["demand"]["Lbr"] == 5000.0         # it braces nothing for its neighbours
    assert r["counts"]["flange_braces"][S.NOT_EVALUATED] == 1


def test_a_ridge_group_never_shares_its_force_with_a_not_evaluated_cleat(made, constant_moment):
    b, out = made
    r0 = braces(b, out)
    a0, b0 = points(r0, "F3-RA")[11032], points(r0, "F3-RB")[11032]
    assert a0["split"]["group"] == b0["split"]["group"] and b0["split"]["shares"] == [0.25, 0.25]
    cut = copy.deepcopy(out)
    cl(cut, "RA10", 12000)[1]["host_id"] = None
    r = braces(b, cut)
    x, y = points(r, "F3-RA")[11032], points(r, "F3-RB")[11032]
    assert x["status"] == S.NOT_EVALUATED and not {"checks", "governing"} & set(x) and uses_a_bad_cleat(cut, r) == []
    assert y["split"]["shares"] == [0.5, 0.5] and (y["split"]["group_points"], y["split"]["group_braces"]) == (1, 2)
    assert y["stiffness"]["group_system"] == pytest.approx(b0["stiffness"]["group_system"] / 2, abs=1e-3)
    ra = next(m for m in out["members"] if m["id"] == "F3-RA")
    gap = 2 * (math.dist(ra["start"], ra["end"]) - a0["s"])
    assert y["demand"]["Lbr"] == pytest.approx(b0["demand"]["Lbr"] + gap, abs=0.3)
    N0, N = r0["flange_brace_N"], r["flange_brace_N"]
    assert N0["RB10@12000"] == pytest.approx(b0["demand"]["Prb_amplified"] / 2, abs=1e-3)
    assert N["RB10@12000"] == pytest.approx(y["demand"]["Prb_amplified"], abs=1e-3) and "RA10@12000" not in N


def test_the_inflection_factor_skips_a_not_evaluated_brace(made, monkeypatch):
    """Cd = 2 goes to the brace point nearest the inflection point: 3 700 → the point at 3 750, else the one at 5 000."""
    b, out = made
    monkeypatch.setattr(S, "_moment_rows", lambda host, analysis, wc: {"C": [(0.0, 3.7), (3700.0, 0.0), (20000.0, -16.3)]})
    seen = {}
    real = S.cd_factors
    monkeypatch.setattr(S, "cd_factors", lambda pts, rows: seen.setdefault(tuple(pts), real(pts, rows)))
    braces(b, out)
    assert seen[(3750.0, 5000.0)] == {3750.0: 2.0, 5000.0: 1.0}
    seen.clear()
    cut = copy.deepcopy(out)
    cl(cut, "GA3", 12000)[1]["host_id"] = None
    braces(b, cut)
    assert seen[(5000.0,)] == {5000.0: 2.0}


def test_any_reason_for_not_evaluated_counts(made, constant_moment):
    """Not only a missing host: rafter F2-RA's flanges cut to 8 mm make its 10 mm-fillet PL12 strut cleats NOT EVALUATED."""
    b, out = made
    thin = copy.deepcopy(out)
    ra = next(m for m in thin["members"] if m["id"] == "F2-RA")
    ra["section"] = json.loads(json.dumps(ra["section"]))     # its own copy: the generator's F2-RB shares these segments
    for g in ra["section"]["segments"]:
        g["tf_top"] = g["tf_bot"] = 8.0
    r = braces(b, thin)
    ne = {k for k, v in status(r["cleats"]).items() if v == S.NOT_EVALUATED}
    assert {"CL7", "CL27", "CL52"} <= ne and len(ne) == 33
    p = points(r, "F2-RA")
    off = {k for k, x in p.items() if x["status"] == S.NOT_EVALUATED}
    assert off == {358, 11032} and all("CL7 " in p[358]["missing"][0] or "CL52" in p[k]["missing"][0] for k in off)
    assert uses_a_bad_cleat(thin, r) == []


# ------------------------------------------------------------------------------------------------- flange-to-web welds

@pytest.fixture
def constant_shear(monkeypatch):
    """Every frame member: V = 50 → 40 kN along it, M = 100 kN·m (one combination)."""
    ids = [f"F{n}-{k}{s}" for n in range(1, 6) for k in "CR" for s in "AB"]
    fres = {"members": [{"id": i} for i in ids]}
    monkeypatch.setattr(W, "_frame_result", lambda an, x: (fres, f"F{round(x / 6000) + 1}-"))
    monkeypatch.setattr(W, "_member_stations", lambda f, mid: [("C", [(k * 1000.0, 50.0 - k, 100.0) for k in range(11)])])


def welds(b, out, **kw):
    r = W.building_welds(joints(b, out), out, {"frames": []}, li=LI, **kw)
    return r, {x["member"]: x for x in r["flange_web"]}


def lb(row):
    return {s["governing"]["lb"] for s in row["segments"]}


def test_the_weld_thickness_never_comes_from_a_not_evaluated_cleat(made, constant_shear):
    b, out = made
    r0, w0 = welds(b, out)
    assert out["cleats"][0]["host_id"] is None and lb(w0["WF1"]) == {73.0} and w0["WF1"]["status"] == "DESIGNED"
    # CL1 (no host) and the long CL171 thick: nothing changes. Before step 3, CL1 set every member's lb (NEGATIVE CONTROL)
    thick = copy.deepcopy(out)
    for k in (0, 170):
        thick["cleats"][k]["profile"] = "PL20x100"
    assert welds(b, thick)[0]["flange_web"] == r0["flange_web"]
    # a cleat that IS evaluated counts, on its own member only (the thinnest)
    thin = copy.deepcopy(out)
    cl(thin, "GF1250", 6000)[1]["profile"] = "PL6x100"
    w = welds(b, thin)[1]
    assert lb(w["WF1"]) == {71.0} and {k for k in w if w[k] != w0[k]} == {"WF1"}


@pytest.mark.parametrize("settings", [None, W.WeldSettings(cleat_thickness=8.0)])
def test_a_member_with_no_evaluated_cleat_has_no_weld_result(made, constant_shear, settings):
    b, out = made
    cut = copy.deepcopy(out)
    for c in cut["cleats"]:
        if c["host_id"] in ("WF1", "F3-CA"):
            c["host_id"] = None
    for c in cut["cleats"]:
        if c["host_id"] == "F3-RA":
            c["designed"] = False
    r0, w0 = welds(b, out, settings=settings)
    r, w = welds(b, cut, settings=settings)                   # a typed thickness does not replace the missing cleats
    for k in ("WF1", "F3-CA", "F3-RA"):
        assert w0[k]["status"] == "DESIGNED"
        assert w[k]["status"] == W.NOT_EVALUATED and "no evaluated cleat on this member" in w[k]["missing"][0]
        assert not {"segments", "end_zones"} & set(w[k])
    assert {k for k in w if w[k] != w0[k]} == {"WF1", "F3-CA", "F3-RA"}


def has_u(x):
    return isinstance(x, dict) and ("U" in x or any(has_u(v) for v in x.values())) or isinstance(x, list) and any(map(has_u, x))


def test_the_long_cleats_rafters_are_not_designed(made, constant_shear):
    b, out = made
    r, w = welds(b, out)
    assert r["counts"]["flange_web"] == {"DESIGNED": 22, W.PARTIAL_CLEAT: 4}
    assert {k for k, x in w.items() if "paths_not_evaluated" in x} == set(LONG.values())
    for k, h in LONG.items():
        x = w[h]
        assert x["status"] == W.PARTIAL_CLEAT and [p["cleat"] for p in x["paths_not_evaluated"]] == [k]
        assert [s["status"] for s in x["segments"]] == ["DESIGNED", W.PARTIAL_CLEAT]
    paths = r["cleat_paths_not_evaluated"]
    assert len(paths) == 30 and all(p["status"] == W.NOT_EVALUATED and p["missing"] and not has_u(p) for p in paths)
    assert {p["cleat"] for p in paths if p["host"]} == set(LONG) and has_u(w["WF1"])                # has_u() does find a U
    # NEGATIVE CONTROL: without designed False the four rafters read DESIGNED again, with the same weld
    free = copy.deepcopy(out)
    for c in free["cleats"]:
        c.pop("designed", None)
    w1 = welds(b, free)[1]
    for h in LONG.values():
        assert w1[h]["status"] == "DESIGNED" and "paths_not_evaluated" not in w1[h]
        assert [s["weld"] for s in w1[h]["segments"]] == [s["weld"] for s in w[h]["segments"]]


def test_a_failed_weld_stays_failed_and_the_cleat_result_is_used(made, constant_shear):
    b, out = made
    m = next(x for x in out["members"] if x["id"] == "F1-RA")
    path = [{"cleat": "CL171", "host": "F1-RA"}]
    rec = {"status": "FAILS", "segments": [{"status": "DESIGNED"}, {"status": "FAILS"}]}
    W.mark_cleat_paths(rec, m, path, out["cleats"])
    assert rec["status"] == "FAILS" and [s["status"] for s in rec["segments"]] == ["DESIGNED", "FAILS"]
    # a cleat whose own check is NOT EVALUATED for another reason, when building_cleats()'s result is given
    res = {"cleats": [{"joint": "CL6", "status": W.NOT_EVALUATED, "missing": ["web grade 'XYZ'"]}]}
    assert out["cleats"][5]["host_id"] == "F1-RA"
    a, c = welds(b, out)[1]["F1-RA"], welds(b, out, cleats_result=res)[1]["F1-RA"]
    assert [p["cleat"] for p in a["paths_not_evaluated"]] == ["CL171"]
    assert [p["cleat"] for p in c["paths_not_evaluated"]] == ["CL6", "CL171"] and c["segments"][0]["status"] == W.PARTIAL_CLEAT
    # its thickness is not used either: the only PL6 cleat on F1-RA is CL6
    thin = copy.deepcopy(out)
    thin["cleats"][5]["profile"] = "PL6x100"
    mem = {x["id"]: x for x in out["members"]}
    assert W.cleat_paths(thin, mem)[0]["F1-RA"] == 6.0 and W.cleat_paths(thin, mem, res)[0]["F1-RA"] == 8.0


# ------------------------------------------------------------------------------------------------- the girt rows' note

def test_the_girt_rows_on_long_cleats_carry_the_note(made):
    b, out = made
    assert LONG_CLEAT_NOTE == "result depends on unchecked long-cleat supports; load into the rafter web NOT EVALUATED"
    cf = cfs_checks(b, LI, out=out)
    rows = [r for g in ("purlins", "eave_struts", "girts", "gable_girts") for r in cf[g]]
    assert {r["id"] for r in rows if "notes" in r} == {"GF5", "GL5"}
    assert all(r["notes"] == [LONG_CLEAT_NOTE] for r in rows if "notes" in r)
    # NEGATIVE CONTROL: no long cleats → no note; nothing else in any record, U included, changes
    free = copy.deepcopy(out)
    for c in free["cleats"]:
        c.pop("designed", None)
    cf0 = cfs_checks(b, LI, out=free)
    for r, r0 in zip(rows, (r for g in ("purlins", "eave_struts", "girts", "gable_girts") for r in cf0[g])):
        assert "notes" not in r0 and {k: v for k, v in r.items() if k != "notes"} == r0
    assert {r["id"]: round(r["ratio"], 4) for r in rows if "notes" in r} == {"GF5": 0.7268, "GL5": 0.7268}
    # Design…: every piece of the two rows, and their calc sheets, carry it with the row's name; nothing else does
    sc = {"wind_columns": [], "end_rafters": [], "bracing": [], "cold_formed": cf}
    drows, calc = secondary_rows(sc, None, out)
    flag = {r: f"{r}: {LONG_CLEAT_NOTE}" for r in ("GF5", "GL5")}
    got = {x["id"]: [f for f in x["flags"] if LONG_CLEAT_NOTE in f] for x in drows}
    pieces = {m["id"]: m["id"].split("-")[0] for m in out["members"] if m["role"] == "gable_girt"}
    assert {k for k, v in got.items() if v} == {k for k, v in pieces.items() if v in flag}
    assert all(v == [flag[pieces[k]]] for k, v in got.items() if v)
    assert {k for k, v in calc.items() if any(LONG_CLEAT_NOTE in f for f in v["flags"])} == {"GF5|AISI", "GL5|AISI"}
    drows0, _ = secondary_rows({**sc, "cold_formed": cf0}, None, free)
    assert [x["ratio"] for x in drows] == [x["ratio"] for x in drows0]


def test_the_row_names_come_from_the_model():
    rows = lambda **kw: long_cleat_rows(peb_building(resolve(BuildingInput(**{**B1, **kw}))[0]))
    assert rows() == {"GF5", "GL5"}
    assert rows(end_first="rafter") == {"GL5"}                                    # only the main-frame wall
    assert rows(end_first="rafter", end_last="rafter") == set()                   # post-and-beam: no long cleats
    assert rows(span=36000) == set()                                              # over 302 mm: not made
    assert rows(span=30000, eave_height=8000, bay_spacing=7500, n_bays=6) == {"GF7", "GL7"}
