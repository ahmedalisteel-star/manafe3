# Manafe3 engine. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE).
"""The engine's HTTP API (FastAPI). Run: `python manafe3.py` (or `uv run uvicorn engine.api:app --port 8765`).

    GET  /health      engine, PyNite, bimsteelauto (and anastruct) versions; which per-machine paths are set
    POST /peb/frame   {span, eave_height, roof_slope, bay_spacing, n_bays} -> a portal frame as members (mm)
    POST /section/builtup  {segments: [...], x?: [...]} -> A, Ix, Iy, Zx, Sx_top/bot along a built-up member
    POST /peb/frame/defaults  {span} -> the built-up placeholder sizes from the span rules
    POST /peb/design  {building, loads, settings, action: check | size} -> {job}; GET /peb/design/{job} -> progress / result
                      (Phase 4 step 9: every member check, the sizing loop; NOT FOR ISSUE; nothing is stored)
    POST /ifc/complete  {web_flange, plate_welds, rod_ends, rod_lifts, flange_braces, bolted_flanges} -> assumed weld sizes and the numbers of
                      the proposals for an imported IFC model (2026-12-26; NOT FOR ISSUE)
    /peb/frame takes section "builtup" (default, Phase 1) or "hot_rolled" (Phase 0), and optional sizes
"""

from __future__ import annotations

from importlib.metadata import PackageNotFoundError, version

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from . import __version__, settings
from typing import Literal

from .analysis.building_analysis import analyse_building
from .peb.building import BuildingInput, peb_building
from .peb.builtup_frame import BuiltUpSizes, apex_defaults, default_sizes, sizes_dict
from .peb.loads_input import LoadsInput
from .peb.secondary import RoofSide, Sections, Wall
from .peb.frame import FrameInput, portal_frame
from .sections.builtup import BuiltUpError, BuiltUpMember

app = FastAPI(title="Manafe3 engine", version=__version__)

# The browser app is served from port 8000 (another origin); it may call the engine, nothing else may.
_WEB = settings.get("MANAFE3_WEB_PORT", "8000")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[f"http://localhost:{_WEB}", f"http://127.0.0.1:{_WEB}"],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


def _version(dist: str) -> str | None:
    try:
        return version(dist)
    except PackageNotFoundError:
        return None


@app.get("/health")
def health() -> dict:
    peb = settings.get_path("BIMSTEELAUTO_PEB_PATH")
    return {
        "status": "ok",
        "engine": __version__,
        "pynite": _version("PyNiteFEA"),
        "bimsteelauto": _version("bimsteelauto"),
        "anastruct": _version("anastruct"),
        "private_peb": {"configured": peb is not None, "found": bool(peb and peb.is_dir())},
    }


class SizesIn(BaseModel):
    hw_knee: float
    hw_base: float
    hw_rafter: float
    haunch_length: float
    bf: float
    tf: float
    grade: str = "S355"
    tw_column: float | None = None
    tw_haunch: float | None = None
    tw_rafter: float | None = None
    apex_haunch_length: float = Field(0.0, ge=0, description="mm along the rafter from the ridge end; 0 = no apex haunch (open item 17)")
    hw_apex: float | None = Field(None, gt=0, description="web depth at the ridge, mm (apex haunch ON)")


class SectionOverrideIn(BaseModel):
    hw: float = Field(..., gt=0)
    tw: float = Field(..., gt=0)
    bf: float = Field(..., gt=0)
    tf: float = Field(..., gt=0)
    grade: str = "S355"


class FrameRequest(BaseModel):
    span: float = Field(..., description="mm, column line A to B")
    eave_height: float = Field(..., description="mm")
    roof_slope: float = Field(..., description="rise/run, 0.1 = 1:10")
    bay_spacing: float = Field(..., description="mm")
    n_bays: int = Field(..., description="number of bays; frames = n_bays + 1")
    section: Literal["builtup", "hot_rolled"] = "builtup"
    sizes: SizesIn | None = Field(None, description="built-up sizes, mm; default: the span rules (POST /peb/frame/defaults)")


class SegmentIn(BaseModel):
    length: float
    hw_start: float = Field(..., description="web plate depth at the segment start, mm")
    hw_end: float = Field(..., description="web plate depth at the segment end, mm")
    tw: float
    bf_top: float
    tf_top: float
    bf_bot: float
    tf_bot: float
    grade: str = "S355"
    straight: str = "top"
    joint: str = Field("splice", description="the segment's start boundary: splice (field) or shop (shop-welded, open item 17)")


class BuiltUpRequest(BaseModel):
    segments: list[SegmentIn]
    x: list[float] | None = Field(None, description="stations along the member, mm; default: ends, splices, quarters")


@app.post("/section/builtup")
def section_builtup(req: BuiltUpRequest) -> dict:
    """Section properties of a built-up member along its length (bimsteelauto's WeldedI at each station)."""
    try:
        m = BuiltUpMember.from_dicts([s.model_dump() for s in req.segments])
        xs = req.x if req.x is not None else m.stations()
        rows = [m.properties_at(x) for x in xs]
    except BuiltUpError as e:
        raise HTTPException(status_code=422, detail=str(e)) from e
    return {
        "units": {"length": "mm", "A": "mm2", "I": "mm4", "S": "mm3", "Z": "mm3", "mass": "kg"},
        "length": m.length, "splices": m.splices, "mass_axis": m.mass_axis(), "stations": rows,
        "source": "bimsteelauto.sections.WeldedI (closed form); cross-checked against sectionproperties in the tests",
    }


@app.post("/peb/frame")
def peb_frame(req: FrameRequest) -> dict:
    try:
        d = req.model_dump()
        sizes = BuiltUpSizes(**d.pop("sizes")) if req.sizes else None
        d.pop("sizes", None)
        return portal_frame(FrameInput(**d, sizes=sizes))
    except (ValueError, BuiltUpError) as e:
        raise HTTPException(status_code=422, detail=str(e)) from e


class RoofSideIn(BaseModel):
    spacing: float = 1250
    first: float = 0
    apex_gap: float = 200


class WallIn(BaseModel):
    spacing: float = 1250
    first: float = 1250
    top_gap: float = 300


class SectionsIn(BaseModel):
    purlin: str = "Z200x65x20x2.0"
    eave_strut: str = "C200x65x20x2.0"
    girt: str = "Z200x65x20x2.0"
    lines: dict[str, str] = Field(default_factory=dict, description="per-line gauge {line or piece id: profile}, same kind / H / B / D as the role's (open item 16.1)")


class OpeningIn(BaseModel):
    wall: Literal["A", "B", "first", "last"]
    at: float
    width: float
    sill: float = 0
    height: float


class BuildingRequest(BaseModel):
    span: float
    eave_height: float
    roof_slope: float
    bay_spacing: float
    n_bays: int
    sizes: SizesIn | None = None
    roof_a: RoofSideIn = RoofSideIn()
    roof_b: RoofSideIn = RoofSideIn()
    wall_a: WallIn = WallIn()
    wall_b: WallIn = WallIn()
    gable: WallIn = WallIn()
    sections: SectionsIn = SectionsIn()
    end_first: Literal["frame", "rafter"] = "frame"
    end_last: Literal["frame", "rafter"] = "frame"
    braced_bays: list[int] | None = Field(None, description="1-based; default the first and the last bay")
    end_braced_bays: list[int] | None = Field(None, description="end-wall bays, 1-based from line A; default 1 on an end-rafter wall, none on a main-frame wall")
    brace_type: Literal["rod", "angle"] = "rod"
    ridge_tie: Literal["rod", "strap"] = "rod"
    bolt: Literal["M12", "M16"] = "M12"
    fixed_lap: float | None = Field(None, description="mm each side of a frame; default 10 % of each bay")
    openings: list[OpeningIn] = []
    bays: list[float] | None = Field(None, description="uneven bays, mm frame line to frame line (field fix 6); overrides bay_spacing x n_bays")
    span_ref: Literal["outside", "centreline", "grid"] = Field("outside", description="what span measures (field fix 7)")
    grid_inset: float = Field(0.0, description="span_ref grid: grid line to the columns' outer face, mm")
    wc_braces_first: int = Field(2, ge=0, le=10, description="wind-column flange braces at every n-th gable girt, first end wall; 0 = none")
    wc_braces_last: int = Field(2, ge=0, le=10, description="the same, last end wall")
    ridge_flange_braces: bool = Field(True, description="rafter flange braces at the ridge purlin, both sides (open item 11)")
    gable_top_row_clear: bool = Field(True, description="the top gable girt row 50 mm down where that clears a sliding wind-column top (item 24)")
    wc_top_flange_braces: bool = Field(True, description="end-frame rafter flange braces at the wind-column tops (step 5d)")
    kink_flange_braces: bool = Field(True, description="apex haunch ON: rafter flange braces at the purlin nearest the bottom-flange kink, eave side (open item 17b)")
    brace_axial: bool = Field(True, description="the bracing's axial forces in the frame lines and the struts (open item 7)")
    wind_column: SectionOverrideIn | None = Field(None, description="wind columns' built-up section (Design… sizes it); default the placeholder")
    end_rafter: SectionOverrideIn | None = Field(None, description="end rafters' built-up section; default the main rafter's")
    roof_type: Literal["through_fastened", "standing_seam"] | None = Field(
        None, description="roof panel (open item 15): required for the R-factor (I6.2.1) and I6.2.3; not given → strict, bare DSM")
    fastener_x: float = Field(0.33, gt=0, le=1, description="AISI S100-16 I6.2.3 fastener position x (TO CONFIRM)")
    cleat_sizes: dict[str, str] | None = Field(None, description='item 32: {"RA1@3": "PL10x100"}, the cleat of a line at a frame line (1-based)')


@app.post("/peb/building")
def peb_building_api(req: BuildingRequest) -> dict:
    """The whole PEB building: main frames, purlins, girts, eave struts, sag rods, bracing, flange braces, end walls,
    openings and cleats (Phase 2). Geometry only, not designed."""
    try:
        return peb_building(_building_input(req))
    except (ValueError, BuiltUpError) as e:
        raise HTTPException(status_code=422, detail=str(e)) from e


def _building_input(req: BuildingRequest) -> BuildingInput:
    return BuildingInput(
        span=req.span, eave_height=req.eave_height, roof_slope=req.roof_slope, bay_spacing=req.bay_spacing, n_bays=req.n_bays,
        sizes=BuiltUpSizes(**req.sizes.model_dump()) if req.sizes else None,
        roof_a=RoofSide(**req.roof_a.model_dump()), roof_b=RoofSide(**req.roof_b.model_dump()),
        wall_a=Wall(**req.wall_a.model_dump()), wall_b=Wall(**req.wall_b.model_dump()), gable=Wall(**req.gable.model_dump()),
        sections=Sections(**req.sections.model_dump()), end_first=req.end_first, end_last=req.end_last,
        braced_bays=tuple(req.braced_bays) if req.braced_bays is not None else None, brace_type=req.brace_type, ridge_tie=req.ridge_tie,
        end_braced_bays=tuple(req.end_braced_bays) if req.end_braced_bays is not None else None,
        bolt=req.bolt, fixed_lap=req.fixed_lap, openings=tuple(o.model_dump() for o in req.openings),
        bays=tuple(req.bays) if req.bays else None, span_ref=req.span_ref, grid_inset=req.grid_inset,
        wc_braces_first=req.wc_braces_first, wc_braces_last=req.wc_braces_last, ridge_flange_braces=req.ridge_flange_braces,
        wc_top_flange_braces=req.wc_top_flange_braces, gable_top_row_clear=req.gable_top_row_clear, kink_flange_braces=req.kink_flange_braces,
        brace_axial=req.brace_axial, roof_type=req.roof_type, fastener_x=req.fastener_x, cleat_sizes=req.cleat_sizes,
        wind_column=req.wind_column.model_dump() if req.wind_column else None, end_rafter=req.end_rafter.model_dump() if req.end_rafter else None)


class LoadsIn(BaseModel):
    V: float | None = None
    exposure: Literal["B", "C", "D"] | None = None
    enclosure: Literal["enclosed", "partially_enclosed", "partially_open", "open"] = "enclosed"
    Kzt: float = 1.0
    risk: Literal["I", "II", "III", "IV"] = "II"
    roof_cladding: Literal["single", "sandwich"] = "single"
    roof_cladding_kpa: float | None = None
    wall_cladding: Literal["single", "sandwich"] = "single"
    wall_cladding_kpa: float | None = None
    collateral: float = 0.10
    Lo: float = 0.96
    base: Literal["pinned", "fixed"] = "pinned"
    lrfd: bool = True
    asd: bool = True


@app.post("/peb/loads/check")
def peb_loads_check(req: LoadsIn) -> dict:
    """The job's load inputs, checked, with what follows from them (Kd, GCpi, the sheeting values used)."""
    try:
        return LoadsInput(**req.model_dump()).summary()
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e)) from e


class AnalysisRequest(BaseModel):
    building: BuildingRequest
    loads: LoadsIn
    p_delta: bool = True


@app.post("/peb/analysis")
def peb_analysis(req: AnalysisRequest) -> dict:
    """Phase 3: every frame line, the end walls and the longitudinal bracing for all load cases (unfactored) and the
    LRFD / ASD combinations. Run on demand, not stored. NOT FOR ISSUE: analysis only, members not designed."""
    try:
        return analyse_building(_building_input(req.building), LoadsInput(**req.loads.model_dump()), p_delta=req.p_delta)
    except (ValueError, BuiltUpError) as e:
        raise HTTPException(status_code=422, detail=str(e)) from e


class ConnectionsRequest(BaseModel):
    building: BuildingRequest
    loads: LoadsIn


@app.post("/peb/connections")
def peb_connections(req: ConnectionsRequest) -> dict:
    """F2 batch 1: the connection part list of a building (column bases, knee parts, holes, bolts, the K1 / K2 member
    detail) and the parameters of the app's own base plate connections. Runs the analysis; nothing stored. NOT FOR ISSUE."""
    from .connections.parts import building_connection_parts
    try:
        return building_connection_parts(_building_input(req.building), LoadsInput(**req.loads.model_dump()))
    except (ValueError, BuiltUpError) as e:
        raise HTTPException(status_code=422, detail=str(e)) from e


class DefaultsRequest(BaseModel):
    span: float


class CompleteRequest(BaseModel):
    """The facts of an imported IFC model (app/manafe3/complete.js); engine/connections/complete.py says what each row holds."""
    web_flange: list[dict] = Field(default_factory=list, max_length=5000)
    plate_welds: list[dict] = Field(default_factory=list, max_length=20000)
    rod_ends: list[dict] = Field(default_factory=list, max_length=500)
    rod_lifts: list[dict] = Field(default_factory=list, max_length=500)
    flange_braces: list[dict] = Field(default_factory=list, max_length=500)
    bolted_flanges: list[dict] = Field(default_factory=list, max_length=500)


@app.post("/ifc/complete")
def ifc_complete(req: CompleteRequest) -> dict:
    """Sizes for what an imported IFC file leaves open and that need no design forces, and the numbers of the proposals a design
    engineer has to approve. Nothing stored. NOT FOR ISSUE."""
    from .connections.complete import complete
    try:
        return complete(req.model_dump())
    except (KeyError, TypeError, ValueError, ZeroDivisionError) as e:
        raise HTTPException(status_code=422, detail=f"{type(e).__name__}: {e}") from e


@app.post("/peb/frame/defaults")
def peb_frame_defaults(req: DefaultsRequest) -> dict:
    """The built-up placeholder sizes the span rules give (HANDOVER.md, Phase 1 decisions); the form shows them for editing."""
    z = default_sizes(req.span)
    # open item 17: the apex haunch defaults a NEW building starts with (the form fills them; saved projects stay OFF)
    return {"sizes": sizes_dict(z), "apex_defaults": apex_defaults(req.span, z.hw_rafter), "designed": False}


# --------------------------------------------------------------------------------------------- Phase 4 step 9: Design…

class DesignSettingsIn(BaseModel):
    code_basis: Literal["AISC", "ECP", "both"] = "both"
    governing: Literal["AISC", "ECP"] = "AISC"
    target: float = Field(0.90, ge=0.5, le=1.0)
    limits: dict | None = Field(None, description="serviceability: sway (H / n), rafter_Lr (L / n), purlin (L / n)")
    uplift_method: Literal["r_factor", "strict"] = "r_factor"
    stability: Literal["dg25", "prismatic"] = "dg25"


class DesignRequest(BaseModel):
    building: BuildingRequest
    loads: LoadsIn
    settings: DesignSettingsIn = DesignSettingsIn()
    action: Literal["check", "size"] = "check"


_JOBS: dict[str, dict] = {}


def _design_job(job: str, req: DesignRequest) -> None:
    from .design.design_run import DesignSettings, check_building, size_building
    rec = _JOBS[job]
    try:
        b = _building_input(req.building)
        li = LoadsInput(**req.loads.model_dump())
        s = DesignSettings(**req.settings.model_dump()).check()
        f = check_building if req.action == "check" else size_building
        rec["result"] = f(b, li, s, progress=lambda m: rec.update(progress=m))
        rec["status"] = "done"
    except Exception as e:                      # reported to the browser, never swallowed
        rec.update(status="error", error=f"{type(e).__name__}: {e}")


@app.post("/peb/design")
def peb_design(req: DesignRequest) -> dict:
    """Phase 4 step 9: start a design run (check, or size + check) for one building; poll GET /peb/design/{job}.
    NOT FOR ISSUE while any VERIFIED flag a result rests on is False (listed in the result's summary)."""
    import threading
    import uuid
    try:
        _building_input(req.building).check()
        LoadsInput(**req.loads.model_dump()).check()
    except (ValueError, BuiltUpError) as e:
        raise HTTPException(status_code=422, detail=str(e)) from e
    for k in [k for k, v in _JOBS.items() if v["status"] != "running"][:-4]:
        _JOBS.pop(k, None)                      # keep the last few finished runs
    job = uuid.uuid4().hex[:12]
    _JOBS[job] = {"status": "running", "progress": "starting…", "action": req.action}
    threading.Thread(target=_design_job, args=(job, req), daemon=True).start()
    return {"job": job}


@app.get("/peb/design/{job}")
def peb_design_job(job: str) -> dict:
    rec = _JOBS.get(job)
    if rec is None:
        raise HTTPException(status_code=404, detail="no such design run (the engine restarted?)")
    return {"job": job, **rec}
