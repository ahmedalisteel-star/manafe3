# Manafe3 engine. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE).
"""Fixture drift (user 2026-11-24): the app tests read engine output saved as a file. This test rebuilds that output
with today's engine and compares a hash of it with a hash of the file, so the app tests can never run on a building the
engine no longer makes.

fixtures/manafe3/building1-apex-result.json = peb_building() for fixtures/manafe3/building1-apex.json (written
2026-11-24, DetailCraft 0.11 merge; read by tests/bin/test-manafe3-merge011.mjs). If the engine output changes on
purpose, write the file again with the command in that test's header, and re-check the app test values.

fixtures/manafe3/building1.json = POST /peb/building with the app's own request for "Building…" at its defaults + one
door (A 7000 4000 0 4000), BUILDING1_REQUEST below (= app/manafe3/peb-building.js buildingRequest). Regenerated
2026-11-24 (user-approved; 370 → 430 members): read by test-manafe3-building, -design, -fieldfixes, -merge,
-secondary-out and -merge011. Write it again with: the request below through TestClient, json.dumps(compact).

Both files were written again 2026-12-01 for fast track F1, build step 1 (user-approved): host_id on every cleat and cap
plate, and the 24 PL12 strut cleats 2 mm further up the slope (start, end). No other key and no app value changed.
building1.json was written once more for build step 2 (user-approved 2026-12-01): only the 4 long gable-girt cleats
(302 mm, on the rafter web, designed false + note) differ. App values: part marks 51 -> 52, assembly marks 43 -> 44,
21,411.342 -> 21,414.407 kg (interim: the app attaches the plates in step 4). The apex result did not change.

The hash is SHA-256 of canonical JSON (keys sorted, no spaces): the file's own layout does not matter, every value does.
Negative controls: the apex building with the kink flange braces off (17b), and building 1 without its door (424
members), hash differently.

Request drift (user 2026-11-29): tests/bin/test-manafe3-requests.mjs compares the app's own requests field by field with
the two copies here — BUILDING1_REQUEST (defaults + the door) and BUILDING1_APEX_DEFAULT_REQUEST (a NEW building as
Building… starts it: the defaults, the span rules' frame sizes from POST /peb/frame/defaults as the form fills them, and
the apex haunch ON by apex_defaults). The test below ties the second copy to the engine's own span rules and apex rule.
"""

import dataclasses
import hashlib
import json
import pathlib

from fastapi.testclient import TestClient

from engine.api import app
from engine.peb.builtup_frame import BuiltUpSizes
from engine.peb.building import BuildingInput, peb_building

FIX = pathlib.Path(__file__).resolve().parents[2] / "fixtures" / "manafe3"
BUILDING1_REQUEST = json.loads('{"span": 24000, "eave_height": 6000, "roof_slope": 0.1, "bay_spacing": 6000, "n_bays": 4, "roof_a": {"spacing": 1250, "first": 0, "apex_gap": 200}, "roof_b": {"spacing": 1250, "first": 0, "apex_gap": 200}, "wall_a": {"spacing": 1250, "first": 1250}, "wall_b": {"spacing": 1250, "first": 1250}, "gable": {"spacing": 1250, "first": 1250}, "sections": {"purlin": "Z200x65x20x2.0", "eave_strut": "C200x65x20x2.0", "girt": "Z200x65x20x2.0"}, "end_first": "frame", "end_last": "frame", "brace_type": "rod", "ridge_tie": "rod", "bolt": "M12", "fixed_lap": null, "braced_bays": null, "end_braced_bays": null, "openings": [{"wall": "A", "at": 7000, "width": 4000, "sill": 0, "height": 4000}], "span_ref": "outside", "grid_inset": 0, "wc_braces_first": 2, "wc_braces_last": 2}')
BUILDING1_APEX_DEFAULT_REQUEST = json.loads('{"span": 24000, "eave_height": 6000, "roof_slope": 0.1, "bay_spacing": 6000, "n_bays": 4, "roof_a": {"spacing": 1250, "first": 0, "apex_gap": 200}, "roof_b": {"spacing": 1250, "first": 0, "apex_gap": 200}, "wall_a": {"spacing": 1250, "first": 1250}, "wall_b": {"spacing": 1250, "first": 1250}, "gable": {"spacing": 1250, "first": 1250}, "sections": {"purlin": "Z200x65x20x2.0", "eave_strut": "C200x65x20x2.0", "girt": "Z200x65x20x2.0"}, "end_first": "frame", "end_last": "frame", "brace_type": "rod", "ridge_tie": "rod", "bolt": "M12", "fixed_lap": null, "braced_bays": null, "end_braced_bays": null, "openings": [], "span_ref": "outside", "grid_inset": 0, "wc_braces_first": 2, "wc_braces_last": 2, "sizes": {"hw_knee": 800, "hw_base": 300, "hw_rafter": 400, "haunch_length": 2400, "bf": 250, "tf": 12, "grade": "S355", "apex_haunch_length": 1600, "hw_apex": 600}}')


def _canon_hash(obj) -> str:
    return hashlib.sha256(json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")).hexdigest()


def _apex_input() -> BuildingInput:
    fx = json.loads((FIX / "building1-apex.json").read_text(encoding="utf-8"))
    return BuildingInput(**fx["building"], sizes=BuiltUpSizes(**fx["sizes"]))


def test_apex_result_fixture_matches_the_engine():
    saved = json.loads((FIX / "building1-apex-result.json").read_text(encoding="utf-8"))
    rebuilt = json.loads(json.dumps(peb_building(_apex_input())))   # through JSON, as the API sends it
    assert _canon_hash(rebuilt) == _canon_hash(saved), (
        "fixtures/manafe3/building1-apex-result.json no longer matches the engine: write it again "
        "(tests/bin/test-manafe3-merge011.mjs header) and re-check the app test values")
    # count is not correctness: a few values the app test relies on, read from the rebuilt output
    fb = [m for m in rebuilt["members"] if m.get("role") == "flange_brace"]
    assert len(fb) == 152 and sum(1 for m in fb if m.get("line") in ("RA8", "RB8")) == 16


def test_negative_control_another_building_hashes_differently():
    saved = json.loads((FIX / "building1-apex-result.json").read_text(encoding="utf-8"))
    other = json.loads(json.dumps(peb_building(dataclasses.replace(_apex_input(), kink_flange_braces=False))))
    assert _canon_hash(other) != _canon_hash(saved)


def test_building1_fixture_matches_the_engine():
    saved = json.loads((FIX / "building1.json").read_text(encoding="utf-8"))
    r = TestClient(app).post("/peb/building", json=BUILDING1_REQUEST)
    assert r.status_code == 200, r.text
    rebuilt = r.json()
    assert _canon_hash(rebuilt) == _canon_hash(saved), (
        "fixtures/manafe3/building1.json no longer matches the engine: write it again (header) and re-check the app tests")
    # the hand counts the app tests rest on (test-manafe3-building.mjs header): 430 members, 196 cleats, 128 flange braces
    roles = [m["role"] for m in rebuilt["members"]]
    assert len(roles) == 430 and len(rebuilt["cleats"]) == 196 and roles.count("flange_brace") == 128
    assert roles.count("jamb") == 2 and roles.count("header") == 1          # the door is in it


POST_BEAM_REQUEST = {**BUILDING1_REQUEST, "end_first": "rafter", "end_last": "rafter"}


def test_building1_post_beam_fixture_matches_the_engine():
    """F1 step 5 (tests/bin/test-manafe3-attach-ifc.mjs): building1 with both end walls post-and-beam, as the API sends it."""
    saved = json.loads((FIX / "building1-post-beam.json").read_text(encoding="utf-8"))
    rebuilt = TestClient(app).post("/peb/building", json=POST_BEAM_REQUEST).json()
    assert _canon_hash(rebuilt) == _canon_hash(saved), (
        "fixtures/manafe3/building1-post-beam.json no longer matches the engine: write it again and re-check the app test")
    # what the app test rests on: 196 cleats, 166 with a host, 10 cap plates with a host
    assert len(rebuilt["cleats"]) == 196 and sum(1 for c in rebuilt["cleats"] if c["host_id"]) == 166
    assert sum(1 for m in rebuilt["members"] if m.get("host_id")) == 10


def test_building1_post_beam_negative_control_frame_walls_differ():
    saved = json.loads((FIX / "building1-post-beam.json").read_text(encoding="utf-8"))
    other = TestClient(app).post("/peb/building", json={**POST_BEAM_REQUEST, "end_last": "frame"}).json()
    assert _canon_hash(other) != _canon_hash(saved)


def test_building1_negative_control_without_the_door():
    saved = json.loads((FIX / "building1.json").read_text(encoding="utf-8"))
    other = TestClient(app).post("/peb/building", json={**BUILDING1_REQUEST, "openings": []}).json()
    assert len(other["members"]) == 424 and _canon_hash(other) != _canon_hash(saved)


def test_apex_default_request_is_the_span_rules_and_the_apex_rule():
    # the copy's frame sizes are the engine's span rules for its span (what the form fills in), its apex the apex rule
    d = TestClient(app).post("/peb/frame/defaults", json={"span": BUILDING1_APEX_DEFAULT_REQUEST["span"]}).json()
    z = BUILDING1_APEX_DEFAULT_REQUEST["sizes"]
    for k in ("hw_knee", "hw_base", "hw_rafter", "haunch_length", "bf", "tf", "grade"):
        assert z[k] == d["sizes"][k], k
    assert {k: z[k] for k in ("apex_haunch_length", "hw_apex")} == d["apex_defaults"] == {"apex_haunch_length": 1600, "hw_apex": 600}
    assert {k: v for k, v in BUILDING1_APEX_DEFAULT_REQUEST.items() if k != "sizes"} == {**BUILDING1_REQUEST, "openings": []}
    # the engine makes it: the apex ON (kink braces echoed only then), 440 members, 144 flange braces, 196 cleats
    r = TestClient(app).post("/peb/building", json=BUILDING1_APEX_DEFAULT_REQUEST)
    assert r.status_code == 200, r.text
    j = r.json()
    roles = [m["role"] for m in j["members"]]
    assert "kink_flange_braces" in j["input"] and len(roles) == 440 and roles.count("flange_brace") == 144 and len(j["cleats"]) == 196
