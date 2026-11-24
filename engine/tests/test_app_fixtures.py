# Manafe3 engine. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE).
"""Fixture drift (user 2026-11-24): the app tests read engine output saved as a file. This test rebuilds that output
with today's engine and compares a hash of it with a hash of the file, so the app tests can never run on a building the
engine no longer makes.

fixtures/manafe3/building1-apex-result.json = peb_building() for fixtures/manafe3/building1-apex.json (written
2026-11-24, DetailCraft 0.11 merge; read by tests/bin/test-manafe3-merge011.mjs). If the engine output changes on
purpose, write the file again with the command in that test's header, and re-check the app test values.

The hash is SHA-256 of canonical JSON (keys sorted, no spaces): the file's own layout does not matter, every value does.
Negative control: the same building with the kink flange braces off (17b) hashes differently.
"""

import dataclasses
import hashlib
import json
import pathlib

from engine.peb.builtup_frame import BuiltUpSizes
from engine.peb.building import BuildingInput, peb_building

FIX = pathlib.Path(__file__).resolve().parents[2] / "fixtures" / "manafe3"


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
