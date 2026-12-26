# Manafe3 engine. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE).
"""Phase 3 step 8 (engine side): the whole building's analysis, on demand (results are not stored in the model).

    frame lines   every main frame line (step 4) with the model's secondary steel weighed into case D
                  (secondary_weight.py); identical lines (same members, same loads — e.g. frames 2 and 4 of a symmetric
                  building) are solved ONCE and the others point to it ("same_as"); the distinct lines are solved in
                  parallel processes
    end walls     an end-rafter end wall: its frame (step 7); every end wall: the wind columns out of plane (step 7)
    longitudinal  the tension-only bracing system (step 6)
Taper slicing: max_taper_step 0.10 — CONVERGED: within 0.2 % of 0.025 on building 1 (apex, sway, moments, thrust;
engine/tests/test_building_analysis.py keeps that check), at ~2.5 × less time than 0.05.
Every output carries NOT FOR ISSUE: nothing here is a verified design (Phase 4 designs; this is analysis only).
"""

from __future__ import annotations

import copy
from concurrent.futures import ProcessPoolExecutor

from ..peb.building import BuildingInput, peb_building, resolve
from ..settings import analysis_workers
from ..peb.builtup_frame import builtup_frame_members, default_sizes
from ..peb.loads_input import LoadsInput
from ..design.inputs import section_strength
from ..design.serviceability import ServiceLimits, frame_serviceability
from . import analysis_cache
from .brace_axial import brace_loads
from .bracing_system import longitudinal_bracing
from .endwall_analysis import _geom, end_rafter_frame, longitudinal_feed, wind_columns
from .frame_loads import frame_loads
from .frame_model import frame_line_model
from .secondary_weight import secondary_kpa
from .solve import analyse_frame_line
from .staad import staad_frame

TAPER_STEP = 0.10
BANNER = "NOT FOR ISSUE — analysis only, members not designed (Phase 4)"


_BRACE_MEMO: dict = {}


def building_brace_loads(b: BuildingInput, li: LoadsInput) -> dict | None:
    """Open item 7: the brace loads of a building (memoised per building and loads; None with the setting off or no
    bracing). The bracing result does not depend on the frame sizes, only on the geometry and the end walls."""
    if not getattr(b, "brace_axial", True):
        return None
    key = (repr(b), repr(li))
    if key not in _BRACE_MEMO:
        out = peb_building(b)
        braces = [m for m in out["members"] if m["role"] in ("roof_brace", "wall_brace")]
        if not braces or not out.get("braced_bays"):
            _BRACE_MEMO[key] = None
        else:
            bs = longitudinal_bracing(_geom(out["input"]), braces, [j - 1 for j in out["braced_bays"]], longitudinal_feed(out, li))
            _BRACE_MEMO[key] = brace_loads(out, bs)
        if len(_BRACE_MEMO) > 64:
            _BRACE_MEMO.pop(next(iter(_BRACE_MEMO)))
    return _BRACE_MEMO[key]


def _line_setup(b: BuildingInput, li: LoadsInput, i: int, sec: dict, step: float, with_fy: bool = False):
    b, _ = resolve(b)                                   # the steel span and the list of bays (field fixes 6, 7)
    sizes = b.sizes
    ms = builtup_frame_members(b.span, b.eave_height, b.roof_slope, b.frame_xs()[i], str(i + 1), sizes)
    info = frame_line_model(ms, b.span, b.eave_height, b.roof_slope, b.bay_list(), base=li.base, max_taper_step=step)
    bl = building_brace_loads(b, li)
    fl = frame_loads(info, i, li, roof_secondary_kpa=sec["roof_kpa"], wall_secondary_kpa=sec["wall_kpa"],
                     brace=(bl or {}).get("lines", {}).get(i))
    return (info, fl, fy_by_mark(ms)) if with_fy else (info, fl)


def fy_by_mark(ms: list[dict]) -> dict:
    """{analysis member mark: Fy MPa, the lowest of its plates} — column CA / CB, rafter segments RA1, RA2, … """
    out = {}
    for m in ms:
        segs = m["section"]["segments"]
        if m["role"] == "column":
            out["C" + m["side"]] = section_strength(segs[0])["Fy"]
        else:
            for k, s in enumerate(segs):
                out[f"R{m['side']}{k + 1}"] = section_strength(s)["Fy"]
    return out


def _solve_line(args):
    b, li, i, sec, step, p_delta = args
    info, fl, fy = _line_setup(b, li, i, sec, step, with_fy=True)
    r = analyse_frame_line(info, fl, p_delta=p_delta, label=f"Frame line {i + 1}", fy=fy)
    r["staad"] = staad_frame(info, fl, title=f"Manafe3 frame line {i + 1} (NOT FOR ISSUE)", base=li.base)   # for STAAD.Pro
    return r


def _signature(fl) -> tuple:
    return (tuple((ld.case, ld.member_mark, round(ld.w, 9), ld.direction.name, None if ld.w_end is None else round(ld.w_end, 9)) for ld in fl.loads)
            + tuple((c, mk, round(x, 6), round(fx, 9), round(fy, 9)) for c, mk, x, fx, fy in fl.points)
            + tuple(n for n, _, _ in fl.combinations))


def analyse_building(b: BuildingInput, li: LoadsInput, *, p_delta: bool = True, step: float = TAPER_STEP, workers: int | None = None,
                     limits: ServiceLimits | None = None) -> dict:
    """The whole building. Through analysis_cache when the test runner turns it on (off in the app); workers is not in
    the key — the result does not depend on it."""
    return analysis_cache.cached("building", {"b": b, "li": li, "p_delta": p_delta, "step": step, "limits": limits},
                                 lambda: _analyse_building(b, li, p_delta=p_delta, step=step, workers=workers, limits=limits))


def analysis_with_lines(b: BuildingInput, li: LoadsInput, line_results: dict) -> dict:
    """Open item 33 (user 2026-12-03): the building analysis with its frame lines taken from line_results {0-based line
    index: analyse_frame_line result} that the caller already has, i.e. Design Check's AISC frame evaluation
    (design.sizing.evaluate -> _solve: the same _line_setup at step 0.10 = TAPER_STEP with fy, the same analyse_frame_line
    with p_delta True). A line missing from line_results is solved here as in analyse_building. Default limits, as the
    cleat rows always used. Not cached; a reused line carries no STAAD text (nothing downstream of Design Check reads it).
    engine/tests/test_design_run.py checks the result against analyse_building, value for value."""
    return _analyse_building(b, li, solved_lines=line_results)


def _analyse_building(b: BuildingInput, li: LoadsInput, *, p_delta: bool = True, step: float = TAPER_STEP, workers: int | None = None,
                      limits: ServiceLimits | None = None, solved_lines: dict | None = None) -> dict:
    li.check()
    b.check()
    b, _ = resolve(b)                                   # steel span, explicit bays: every line below uses them
    limits = (limits or ServiceLimits()).check()
    out = peb_building(b)
    sec = secondary_kpa(out)
    kinds = {0: b.end_first, b.n_bays: b.end_last}
    lines = [i for i in range(b.n_bays + 1) if kinds.get(i, "frame") == "frame"]
    first_of: dict[tuple, int] = {}
    same_as: dict[int, int] = {}
    for i in lines:
        _, fl = _line_setup(b, li, i, sec, step)
        same_as[i] = first_of.setdefault(_signature(fl), i)
    unique = sorted(set(same_as.values()))
    given = solved_lines or {}                               # open item 33: lines the caller has already solved
    todo = [i for i in unique if i not in given]
    jobs = [(b, li, i, sec, step, p_delta) for i in todo]
    solved = {i: copy.deepcopy(given[i]) for i in unique if i in given}
    n = analysis_workers(workers, len(jobs))                 # explicit > MANAFE3_WORKERS > one per job up to CPUs - 1
    if n > 1:
        with ProcessPoolExecutor(max_workers=n) as ex:
            solved.update(zip(todo, ex.map(_solve_line, jobs)))
    else:
        solved.update({i: _solve_line(j) for i, j in zip(todo, jobs)})
    frames = []
    for i in lines:
        f = {"line": str(i + 1), "x": b.frame_xs()[i], "kind": "frame", "same_as": str(same_as[i] + 1)}
        bl = building_brace_loads(b, li)
        if bl and i in bl.get("lines", {}):
            f["brace"] = bl["lines"][i]                  # open item 7: this line's OWN brace record (directions)
        if same_as[i] == i:
            f["result"] = solved[i]
            f["serviceability"] = frame_serviceability(solved[i], b.span, limits)   # Phase 4 step 4
        frames.append(f)
    end_frames = [end_rafter_frame(out, end, li, roof_secondary_kpa=sec["roof_kpa"], wall_secondary_kpa=sec["wall_kpa"])
                  for end, kind in (("first", b.end_first), ("last", b.end_last)) if kind == "rafter"]
    braces = [m for m in out["members"] if m["role"] in ("roof_brace", "wall_brace")]
    return {
        "banner": BANNER, "designed": False, "p_delta": p_delta, "taper_step": step,
        "loads": li.summary(), "secondary": sec,
        "frames": frames, "end_frames": end_frames,
        "wind_columns": wind_columns(out, li),
        "bracing": longitudinal_bracing(_geom(out["input"]), braces, [j - 1 for j in out["braced_bays"]], longitudinal_feed(out, li)),
        "sets": {"strength": "LRFD", "serviceability": "ASD", "foundation": "case (unfactored)"},
        "input": {**out["input"], "end_first": b.end_first, "end_last": b.end_last, "base": li.base},
    }
