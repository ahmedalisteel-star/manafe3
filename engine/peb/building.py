# Manafe3 engine. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE).
"""Phase 2 step 7: the whole PEB building in one call — main frames (Phase 1), secondary steel (steps 2–4), end walls
(step 5), openings (step 6) and cleats. Geometry only, NOT designed (Phase 4).

Every member carries `gen: "peb"` so the app can replace the generated members when the building is edited, and either
`section` (a built-up member, engine/peb/builtup_frame.py format) or `profile` (+ `holes`).
"""

from __future__ import annotations

import dataclasses
import math
import re
import string
from dataclasses import dataclass, field

from .bracing import (BRACE_BOLT, CLIP_T, CLIP_W, CLIP_WELD, BracingInput, angle_leg, brace_hole_point, flange_braces, frame, frame_clip, host_face, sag_rods, seat_delta,
                      x_bracing)
from .builtup_frame import BuiltUpSizes, builtup_frame_members, default_sizes
from .endwall import check_section, end_wall, endwall_braces, wind_column_braces, wind_column_section
from .openings import apply_openings
from .secondary import HOLE, RoofSide, SecondaryInput, Sections, Wall, cf_dims, gauge, plate_t, secondary_lines, secondary_members

SPAN_REFS = ("outside", "centreline", "grid")
ROLE_TYPE = {"column": "column", "rafter": "beam", "wind_column": "column", "end_rafter": "beam", "jamb": "column", "cap_plate": "plate"}


@dataclass(frozen=True)
class BuildingInput:
    span: float
    eave_height: float
    roof_slope: float
    bay_spacing: float
    n_bays: int
    sizes: BuiltUpSizes | None = None
    roof_a: RoofSide = field(default_factory=RoofSide)
    roof_b: RoofSide = field(default_factory=RoofSide)
    wall_a: Wall = field(default_factory=Wall)
    wall_b: Wall = field(default_factory=Wall)
    gable: Wall = field(default_factory=Wall)
    sections: Sections = field(default_factory=Sections)
    end_first: str = "frame"            # "frame" or "rafter"
    end_last: str = "frame"
    braced_bays: tuple[int, ...] | None = None   # 1-based; None = the first and the last bay
    end_braced_bays: tuple[int, ...] | None = None   # end-wall bays (1-based from line A); None = (1,) on an end-rafter wall, none on a main-frame wall
    brace_type: str = "rod"
    ridge_tie: str = "rod"              # "rod" or "strap" across the apex
    bolt: str = "M12"
    fixed_lap: float | None = None
    openings: tuple[dict, ...] = ()
    bays: tuple[float, ...] | None = None   # field fix 6: uneven bays, frame line to frame line; None = n_bays x bay_spacing
    span_ref: str = "outside"               # field fix 7: what `span` measures — outside (of steel: the columns' outer
                                            # faces), centreline (of the columns at the base) or grid (grid_inset outside steel)
    grid_inset: float = 0.0                 # span_ref "grid": from a grid line in to the columns' outer face, mm
    wc_braces_first: int = 2                # wind-column flange braces at every n-th gable girt (from the top), end wall at
    wc_braces_last: int = 2                 # the first / last frame line; 0 = none (user, 2026-11-09)
    ridge_flange_braces: bool = True        # rafter flange braces at the ridge purlin, both sides (user 2026-11-16, item 11)
    gable_top_row_clear: bool = True        # item 24 (2026-12-23): the top gable row goes 50 mm down where that clears a
                                            # sliding wind-column top (endwall.top_row_shift); False = the rows as spaced
    wc_top_flange_braces: bool = True       # end-frame rafter flange braces at the wind-column tops (user 2026-11-17, 5d)
    kink_flange_braces: bool = True         # apex haunch ON: rafter flange braces at the purlin nearest the kink (item 17b)
    brace_axial: bool = True                # open item 7: the bracing's axial forces in the frame lines and struts (user 2026-11-17)
    wind_column: dict | None = None         # Phase 4 step 9: the wind columns' section {hw, tw, bf, tf}; None = the placeholder
    end_rafter: dict | None = None          # the end rafters' section {hw, tw, bf, tf}; None = the main rafter's
    roof_type: str | None = None            # open item 15 (user 2026-11-18), REQUIRED for the R-factor / I6.2.3:
                                            # "through_fastened" or "standing_seam"; None = not given → strict, bare DSM
    fastener_x: float = 0.33                # I6.2.3 fastener position x (project input, TO CONFIRM)
    cleat_sizes: dict | None = None         # item 32 (2026-12-24): {"RA1@3": "PL10x100"}: the cleat of line RA1 at frame line
                                            # 3 (1-based); Connection parts fills it (connections/cleats.cleat_fixes)

    def bay_list(self) -> tuple[float, ...]:
        return tuple(float(v) for v in self.bays) if self.bays else (float(self.bay_spacing),) * int(self.n_bays)

    def frame_xs(self) -> list[float]:
        xs = [0.0]
        for v in self.bay_list():
            xs.append(xs[-1] + v)
        return xs

    def check(self) -> None:
        if not (6000 <= self.span <= 90000):
            raise ValueError("span must be 6000 to 90000 mm")
        if not (3000 <= self.eave_height <= 20000):
            raise ValueError("eave height must be 3000 to 20000 mm")
        if not (0.02 <= self.roof_slope <= 0.5):
            raise ValueError("roof slope must be 0.02 to 0.5 (rise/run) for a purlin roof")
        bays = self.bay_list()
        if not (1 <= len(bays) <= 40):
            raise ValueError("number of bays must be 1 to 40")
        for k, v in enumerate(bays):
            if not (3000 <= v <= 12000):
                raise ValueError(f"bay {k + 1}: spacing {v:g} mm - must be 3000 to 12000 mm")
        if self.span_ref not in SPAN_REFS:
            raise ValueError(f"span reference must be one of {', '.join(SPAN_REFS)}")
        for k in ("wc_braces_first", "wc_braces_last"):
            if not (isinstance(getattr(self, k), int) and 0 <= getattr(self, k) <= 10):
                raise ValueError("wind-column flange braces: every n-th girt, n a whole number 0 (none) to 10")
        for k, p in (self.cleat_sizes or {}).items():
            m = re.fullmatch(r"([RG][AB]\d+)@(\d+)", str(k))
            if not m or not 1 <= int(m[2]) <= len(bays) + 1:
                raise ValueError(f"cleat sizes: {k} is not a purlin / girt line at a frame line (e.g. RA1@3)")
            if p not in CLEAT_SIZES:
                raise ValueError(f"cleat sizes: {k}: {p} must be one of {', '.join(CLEAT_SIZES)}")
        check_section("wind column section", self.wind_column)
        check_section("end rafter section", self.end_rafter)


def resolve(b: BuildingInput) -> tuple[BuildingInput, float]:
    """The steel geometry of a building input (field fixes 6, 7) and the shift y0 that puts it on its reference lines.

    The generator and the analysis work on the STEEL span (the columns' outer faces at y = 0 and y = span) and an explicit
    list of bays. `span` as typed may be measured to the column centrelines (at the base: outer face + d_base / 2,
    d_base = hw_base + 2 tf) or to grid lines grid_inset outside the outer faces:
        outside      steel span = span                     y0 = 0
        centreline   steel span = span + d_base            y0 = -d_base / 2  (centrelines land on y = 0 and y = span)
        grid         steel span = span - 2 grid_inset      y0 = +grid_inset  (grid lines on y = 0 and y = span)
    The sizes are fixed from the TYPED span (default_sizes(span)) so the steel span cannot change them. Idempotent."""
    if b.span_ref not in SPAN_REFS:
        raise ValueError(f"span reference must be one of {', '.join(SPAN_REFS)}")
    z = b.sizes or default_sizes(b.span)
    if b.span_ref == "centreline":
        d = z.hw_base + 2 * z.tf
        span, y0 = b.span + d, -d / 2
    elif b.span_ref == "grid":
        if not (0 <= b.grid_inset <= 2000):
            raise ValueError("grid inset (grid line to the columns' outer face) must be 0 to 2000 mm")
        span, y0 = b.span - 2 * b.grid_inset, b.grid_inset
    else:
        span, y0 = b.span, 0.0
    bays = b.bay_list()
    r = dataclasses.replace(b, span=span, sizes=z, span_ref="outside", grid_inset=0.0, bays=bays, bay_spacing=bays[0], n_bays=len(bays))
    return r, y0


def _r(v: float) -> float:
    return round(v + 0.0, 3)


def brace_clips(members: list[dict], z: BuiltUpSizes, wc: dict) -> tuple[list[dict], list[dict]]:
    """N6 (user 2026-11-30): a clip PL8x60x100 at each flange brace's frame end, welded to its host's inner flange (the
    rafter, the column or the wind column the brace's `host` names), and the brace cut back to it (bracing.frame_clip).
    The bolt (clip + leg) gets its N10 length on the brace's frame-end hole. Returns (clips, welds); NOT DESIGNED."""
    from ..connections.parts import bolt_length
    by_id = {m["id"]: m for m in members}
    frames = [m for m in members if m["role"] in ("rafter", "column", "end_rafter")]
    clips, welds = [], []
    for br in [m for m in members if m["role"] == "flange_brace" and m.get("holes")]:
        kind, _, tag = br["host"].rpartition(" ")
        if kind == "wind column":
            host, e_w, tf, bf = by_id.get(tag), [0.0, 1.0, 0.0], wc["tf"], wc["bf"]
        else:
            role = kind.split()[-1] if kind else br["host"].split()[0]
            host = next((m for m in frames if m["role"] in ((role, "end_rafter") if role == "rafter" else (role,)) and m.get("side") == tag and abs(m["start"][0] - br["start"][0]) < 1.0), None)
            if host is None and role == "column":
                host = next((m for m in frames if m["role"] == "column" and m["id"].endswith("-C" + tag) and abs(m["start"][0] - br["start"][0]) < 1.0), None)
            e_w, tf, bf = [1.0, 0.0, 0.0], z.tf, z.bf
            if host is not None and host["role"] == "end_rafter":
                g = host["section"]["segments"][0]
                tf, bf = float(g["tf_bot"]), float(g["bf_bot"])
        S, E = br["start"], br["end"]
        dd = [E[i] - S[i] for i in range(3)]
        dw = sum(dd[i] * e_w[i] for i in range(3))
        f = [dd[i] - dw * e_w[i] for i in range(3)]
        f = [q / math.sqrt(sum(q * q for q in f)) for q in f]
        # the flange face as the app builds the member (a tapered flange's line follows the end cuts: up to ~7 mm off the
        # engine's own depth at the work point - the work point stays, the clip sits on the face)
        _, ub, _ = frame(S, E, br.get("rotation", 0.0))
        b2 = angle_leg(br["profile"])[0] / 2 + CLIP_T / 2       # the clip's mid-plane, off the brace's line
        Sc = [S[i] - b2 * ub[i] for i in range(3)]
        c = frame_clip(br, e_w, tf, bf, host_face(host, Sc, f) if host else None)
        cid = f"{br['id']}-CL"
        b_leg, t_leg = angle_leg(br["profile"])
        h = br["holes"][-1]
        x, u, v = frame(br["start"], br["end"], br.get("rotation", 0.0))
        P = [br["piece_start"][i] + h["x"] * x[i] + h["y"] * v[i] - b_leg / 2 * u[i] for i in range(3)]
        grip = CLIP_T + t_leg
        h.update(grip=_r(grip), bolt_length=bolt_length(grip, float(h["bolt"][1:])),
                 head=[_r(P[i] + t_leg * u[i]) for i in range(3)], axis=[round(-c_, 6) + 0.0 for c_ in u])
        clips.append({"id": cid, "role": "brace_clip", "for": br["id"], "host_id": host["id"] if host else None,
                      "type": "plate", "position": "middle", "rotation": 0.0, "material": "S355", "designed": False,
                      "status": "NOT DESIGNED", "verified": False, "gen": "peb", **c})
        welds.append({"id": f"{cid}-W", "kind": "weld", "between": [cid, host["id"] if host else None], "type": "double fillet",
                      "leg": CLIP_WELD, "length": _r(2 * CLIP_W), "site": False, "status": "NOT DESIGNED",
                      "note": f"N6 clip to the inner flange, {CLIP_WELD:g} fillet both sides ({CLIP_W:g} each), VERIFIED False"})
    return clips, welds


def peb_building(b: BuildingInput) -> dict:
    b.check()
    typed = b
    b, y0 = resolve(b)
    b.check()
    z = b.sizes
    frames = b.frame_xs()
    L = frames[-1]
    braced = [i - 1 for i in (b.braced_bays if b.braced_bays is not None else sorted({1, b.n_bays}))]
    members: list[dict] = []

    # main frames (an end line with an end rafter has none)
    for i, x in enumerate(frames):
        if (i == 0 and b.end_first == "rafter") or (i == b.n_bays and b.end_last == "rafter"):
            continue
        for m in builtup_frame_members(b.span, b.eave_height, b.roof_slope, x, str(i + 1), z):
            members.append({**m, "type": ROLE_TYPE[m["role"]]})

    # purlins, girts, eave struts with all their holes; sag rods; bracing; flange braces
    lines = secondary_lines(SecondaryInput(span=b.span, eave_height=b.eave_height, roof_slope=b.roof_slope, length=L,
                                           roof_a=b.roof_a, roof_b=b.roof_b, wall_a=b.wall_a, wall_b=b.wall_b, sections=b.sections))
    bi = BracingInput(span=b.span, eave_height=b.eave_height, roof_slope=b.roof_slope, frames=frames, sizes=z,
                      braced_bays=braced, brace_type=b.brace_type, ridge_tie=b.ridge_tie,
                      ridge_flange_braces=b.ridge_flange_braces, kink_flange_braces=b.kink_flange_braces)
    rods = sag_rods(lines, bi)
    overhang = z.bf / 2 + cf_dims(b.sections.girt)["H"]     # to the end-wall girt line
    xb = x_bracing(lines, lines["walls"], bi)
    sec = secondary_members(lines, frames, end_overhang=overhang, bolt=b.bolt, fixed_lap=b.fixed_lap, extra_holes=rods["holes"],
                            cleat_profiles=cleat_profiles(b, lines, strut_purlin_cleats(lines, xb, braced, b.roof_slope)))
    girts = [m for m in sec["members"] if m["role"] == "girt"]
    others = [m for m in sec["members"] if m["role"] != "girt"]
    rafter_ends = {x for i, x in ((0, frames[0]), (b.n_bays, L)) if (b.end_first if i == 0 else b.end_last) == "rafter"}

    # end walls
    gable_sets = []
    end_walls = []
    wc_ys = {}
    for end, kind, x in (("first", b.end_first, frames[0]), ("last", b.end_last, L)):
        w = end_wall(kind, end, b.span, b.eave_height, b.roof_slope, x, z, wall=b.gable, girt=b.sections.girt, bolt=b.bolt,
                     wc=b.wind_column, er=b.end_rafter, top_row_clear=b.gable_top_row_clear)
        members += [{**m, "type": ROLE_TYPE[m["role"]]} for m in w["members"]]
        girts += w["girts"]
        gable_sets.append((end, w["supports"]))
        eb = b.end_braced_bays if b.end_braced_bays is not None else ((1,) if kind == "rafter" else ())
        tops = {round(m["start"][1], 3): m["end"][2] for m in w["members"] if m["role"] == "wind_column"}
        prof = "RD20" if b.brace_type == "rod" else "L75x6"
        for m in endwall_braces(end, w["x_face"], b.span, b.eave_height, w["supports"], tops, tuple(eb), prof, wc=b.wind_column):
            members.append({**m, "type": "brace", "position": "middle", "rotation": 0.0})
        end_walls.append({"end": end, "kind": kind, "x_frame": _r(x), "x_face": w["x_face"], "supports": w["supports"]})
        if b.wc_top_flange_braces:
            wc_ys[x] = sorted(m["start"][1] for m in w["members"] if m["role"] == "wind_column")
    # flange braces (after the end walls: the end frames' rafters are braced at their wind-column tops too — step 5d);
    # item 20: each one seated on its purlin / girt web's free face (the pieces are found by line and position)
    seats = SeatFinder(angle_leg(bi.flange_brace)[0])
    seats.add(others + girts)
    caps = [m for m in members if m["role"] == "cap_plate"]
    cap_half = float(caps[0]["profile"].split("x")[1]) / 2 if caps else 0.0
    wc_caps = {}
    for m in caps:                       # the cap's centre (its line runs along X across the column)
        xs = [x for x in wc_ys if min(m["start"][0], m["end"][0]) - z.bf <= x <= max(m["start"][0], m["end"][0]) + z.bf]
        for x in xs:
            wc_caps.setdefault(x, []).append((m["start"][1], m["start"][2]))
    fb = [m for m in flange_braces(lines, dataclasses.replace(bi, wc_top_ys=wc_ys, seat=seats, wc_cap_half=cap_half, wc_caps=wc_caps))
          if m["start"][0] not in rafter_ends]
    # item 14 (2026-12-23): an end rafter on wind columns gets a flange brace at each of their tops: the column pushes its bottom
    # flange along the building there (the corner columns too), and nothing else holds that flange
    if rafter_ends and b.wc_top_flange_braces:
        e = b.end_rafter or {}
        hw = float(e.get("hw", z.hw_rafter))
        zr = dataclasses.replace(z, hw_knee=hw, hw_rafter=hw, haunch_length=0.0, bf=float(e.get("bf", z.bf)), tf=float(e.get("tf", z.tf)), apex_haunch_length=0.0, hw_apex=None)
        fb += [m for m in flange_braces(lines, dataclasses.replace(bi, sizes=zr, posts_only=True, wc_top_ys=wc_ys, seat=seats, wc_cap_half=cap_half, wc_caps=wc_caps))
               if m["start"][0] in rafter_ends]

    op = apply_openings(girts, list(b.openings), b.eave_height, jamb=b.sections.eave_strut, bolt=b.bolt)
    # wind-column flange braces from the gable girts (after the openings: only where a girt piece runs)
    for ew in end_walls:
        tag = "W" + ew["end"][0].upper()
        cols = [m for m in members if m["role"] == "wind_column" and m["id"].startswith(tag)]
        gg = [g for g in op["girts"] if g.get("role") == "gable_girt" and g["id"].startswith("G" + ew["end"][0].upper())]
        every = b.wc_braces_first if ew["end"] == "first" else b.wc_braces_last
        seats.add(gg)
        for m in wind_column_braces(ew["end"], ew["x_face"], cols, gg, every, wc=b.wind_column, seat=seats, under_rafter=ew["kind"] == "rafter"):
            members.append({**m, "type": "brace", "position": "middle", "rotation": m.get("rotation", 0.0)})
    cleats = sec["cleats"] + [c for end, sup in gable_sets for c in gable_cleats(op["girts"], end, sup, b.bolt)]
    for m in others + op["girts"] + op["members"]:
        members.append({**m, "type": ROLE_TYPE.get(m["role"], "beam")})
    for m in rods["members"] + xb + fb:
        members.append({**m, "type": "brace", "position": "middle", "rotation": m.get("rotation", 0.0)})
    for k, m in enumerate(members):
        m.setdefault("id", f"P{k + 1}")
        m["gen"] = "peb"
        m.setdefault("material", "S350GD" if "profile" in m and m["profile"][:1] in "CZ" and "section" not in m else z.grade)
    final = SeatFinder(seats.leg)                 # the pieces as built (after the openings split the girts)
    final.add(members)
    n_fb_bolts = final.web_holes([m for m in members if m["role"] == "flange_brace"])
    clips, clip_welds = brace_clips(members, z, wind_column_section(b.wind_column))
    for c in clips:                              # N6: the frame-end bolt (the clip + the angle's leg)
        h = next(m for m in members if m["id"] == c["for"])["holes"][-1]
        n_fb_bolts[h["bolt_length"]] = n_fb_bolts.get(h["bolt_length"], 0) + 1

    set_cleat_hosts(cleats, members, len(frames), b.span)
    lengthen_gable_cleats(cleats, members, len(frames), b.span)

    labels = list(string.ascii_uppercase)
    return {
        "units": {"length": "mm"}, "section": "builtup", "designed": False,
        "input": {"span": b.span, "eave_height": b.eave_height, "roof_slope": b.roof_slope, "bay_spacing": b.bay_spacing, "n_bays": b.n_bays,
                  "bays": list(b.bay_list()), "span_typed": typed.span, "span_ref": typed.span_ref, "grid_inset": typed.grid_inset,
                  "wc_braces_first": b.wc_braces_first, "wc_braces_last": b.wc_braces_last,
                  "ridge_flange_braces": b.ridge_flange_braces, "wc_top_flange_braces": b.wc_top_flange_braces, "gable_top_row_clear": b.gable_top_row_clear,
                  "brace_axial": b.brace_axial,
                  **({"kink_flange_braces": b.kink_flange_braces} if getattr(z, "apex", False) else {}),   # item 17b: only with the apex haunch
                  "wind_column": b.wind_column, "end_rafter": b.end_rafter},
        # the members are in STEEL coordinates (column A's outer face on y = 0); y_shift moves them onto the reference
        # lines, where the grids are — the app applies it together with the placement (field fixes 5, 7)
        "y_shift": _r(y0),
        "grids": {"x": [{"label": str(i + 1), "at": _r(x)} for i, x in enumerate(frames)], "y": [{"label": labels[0], "at": 0.0}, {"label": labels[1], "at": _r(typed.span)}]},
        "levels": [{"name": "Ground", "z": 0.0}, {"name": "Eave", "z": _r(b.eave_height)}],
        "members": members, "cleats": cleats, "bolt": b.bolt, "brace_clips": clips, "welds": clip_welds,
        "fasteners": rods["fasteners"] + [{"item": f"bolt {BRACE_BOLT} x {L:g} 8.8, ISO 4032 nut, 1 ISO 7089 washer (flange brace to "
                                           f"purlin / girt web and to its frame-end clip; N10, VERIFIED False)", "count": c} for L, c in sorted(n_fb_bolts.items())],
        "braced_bays": [j + 1 for j in braced], "end_walls": end_walls, "apex_height": _r(b.eave_height + b.roof_slope * b.span / 2),
        "notes": ["Geometry only: NOT designed (Phase 4). Splices, knee, ridge and brace connections are points only (Phase 5).",
                  "Cold-formed design properties come from the supplier's catalogue (needed before Phase 4)."],
    }


class SeatFinder:
    """Item 20 (user 2026-12-16): where a flange brace bears on its purlin / girt / gable girt. Called with the brace's
    line id and its work point in the secondary; finds the piece of that line the point lies on and returns (w, δ): the
    unit direction from the web to its free face (bracing.seat_delta) and the distance from the piece's line to the
    brace line. web_holes() then puts the matching bolt hole in every piece of the line at the brace's hole."""

    ROLES = ("purlin", "ridge_purlin", "eave_strut", "girt", "gable_girt")

    def __init__(self, leg: float):
        self.leg, self.by_line, self.missed = leg, {}, []

    @staticmethod
    def _key(line: str) -> str:
        return line.split("-")[0]

    def add(self, pieces: list[dict]) -> None:
        for p in pieces:
            if p.get("role") in self.ROLES and p.get("profile", "")[:1] in "CZ":
                self.by_line.setdefault(self._key(p.get("line") or p["id"]), []).append(p)

    def _on(self, line: str, pt) -> list[tuple[dict, float]]:
        out = []
        for p in self.by_line.get(self._key(line), []):
            x, _, _ = frame(p["start"], p["end"], p.get("rotation", 0.0))
            t = sum((pt[i] - p["start"][i]) * x[i] for i in range(3))
            if -1.0 <= t <= math.dist(p["start"], p["end"]) + 1.0:
                out.append((p, t))
        return out

    def __call__(self, line: str, pt):
        on = self._on(line, pt)
        if not on:
            self.missed.append((line, list(pt)))
            return None
        p = on[0][0]
        sg, dl = seat_delta(p["profile"], self.leg)
        _, u, _ = frame(p["start"], p["end"], p.get("rotation", 0.0))
        return [sg * c for c in u], dl

    def web_holes(self, braces: list[dict]) -> dict:
        """Add each seated brace's bolt hole to the web of every piece it passes (two at a lap); set the bolt's grip (the
        angle's leg + each web) and its N10 length on the brace hole; returns {length: count} (None = no N10 length)."""
        from ..connections.parts import bolt_length
        n: dict = {}
        for br in braces:
            if not br.get("holes"):
                continue
            _, ub, _ = frame(br["start"], br["end"], br.get("rotation", 0.0))
            lt = angle_leg(br["profile"])[1]
            for k, h in enumerate([h for h in br["holes"] if h["end"] == "secondary"]):
                P = brace_hole_point(br, k)
                on = self._on(br["line"], P)
                for p, t in on:
                    _, _, v = frame(p["start"], p["end"], p.get("rotation", 0.0))
                    H = cf_dims(p["profile"])["H"]
                    voff = H / 2 if p.get("position") == "bottom" else -H / 2 if p.get("position") == "top" else 0.0
                    y = sum((P[i] - p["start"][i]) * v[i] for i in range(3)) - voff
                    p.setdefault("holes", []).append({"face": "web", "x": _r(t), "y": _r(y), "d": h["d"], "bolt": h["bolt"], "for": br["id"]})
                if on:
                    grip = lt + sum(cf_dims(p["profile"])["t"] for p, _ in on)
                    L = bolt_length(grip, float(h["bolt"][1:]))
                    # the bolt: head on the angle's outer leg face, its axis through the leg into the web (-u of the brace)
                    h.update(grip=_r(grip), bolt_length=L, head=[_r(P[i] + lt * ub[i]) for i in range(3)], axis=[round(-c, 6) + 0.0 for c in ub])
                    n[L] = n.get(L, 0) + 1
        return n


#: the cleat of a strut purlin at a braced-bay frame line (open item 16.2, user 2026-11-18: PL10 — the PL8 cleat fails in
#: compression + bending under the roof-X strut force; user 2026-11-23: PL12 with a 10 mm fillet both sides — PL10's 8 mm
#: weld failed at the design-side sizes; recheck after AISI J3.3 is verified)
STRUT_CLEAT = "PL12x100"
GABLE_CLEAT = "PL8x100"
#: the plates a cleat may be given (BuildingInput.cleat_sizes, item 32)
CLEAT_SIZES = ("PL8x100", "PL10x100", "PL12x100")


def cleat_profiles(b, lines: dict, struts: dict) -> dict:
    """The strut cleats plus the job's own (item 32); the thicker plate stays where both name one cleat."""
    out, ids = dict(struts), {ln["id"] for ln in lines["roof"] + lines["walls"]}
    for k, p in (b.cleat_sizes or {}).items():
        line, frame_no = k.split("@")
        if line not in ids:
            raise ValueError(f"cleat sizes: no purlin or girt line {line} in this building")
        at = (line, int(frame_no) - 1)
        if at not in out or plate_t(p) > plate_t(out[at]):
            out[at] = p
    return out


def strut_purlin_cleats(lines: dict, roof_braces: list[dict], braced: list[int], slope: float) -> dict:
    """{(line id, frame index): STRUT_CLEAT} for the purlins at the roof-X nodes (within NODE_TOL along the slope of a
    roof-brace end, open item 7's rule) at the two frame lines of each braced bay (0-based bay j: frames j and j + 1)."""
    from ..analysis.brace_axial import NODE_TOL
    cos = 1.0 / math.sqrt(1.0 + slope * slope)
    out = {}
    for j in braced:
        for side in "AB":
            ys = {p[1] for m in roof_braces if m["role"] == "roof_brace" and m["bay"] == j and m["side"] == side
                  for p in (m["start"], m["end"])}
            for ln in lines["roof"]:
                if ln["side"] == side and ln["role"] in ("purlin", "ridge_purlin") and any(abs(ln["start"][1] - y) / cos < NODE_TOL for y in ys):
                    out[(ln["id"], j)] = out[(ln["id"], j + 1)] = STRUT_CLEAT
    return out


#: how far a cleat's foot may be from its host's flange and still touch it (the fast track's 1 mm gap rule, N3)
FOOT_TOL = 1.0


def foot_on_flange(cleat: dict, host: dict) -> bool:
    """Is the WHOLE foot of the cleat (width × thickness) on the outer face of the host's straight ("top") flange?

    Every host's line lies on that face, in its middle. The flange is bf wide along X (columns, rafters, end rafters) or
    along Y (wind columns) and runs from end to end of the line; a wind column's top is cut to the roof slope across its
    flanges (cut_end_u). Nothing else counts as steel here: a foot over the open space beside a column's web has no host."""
    segs = host["section"]["segments"]
    if any(g["straight"] != "top" for g in segs):
        return False
    a, e = host["start"], host["end"]
    L = math.dist(a, e)
    ax = [(e[i] - a[i]) / L for i in range(3)]
    k = 1 if host["role"] == "wind_column" else 0                        # the flange width's axis
    out = [0.0, 0.0, 0.0]                                                # square to the flange: line × width axis
    out[(k + 1) % 3], out[(k + 2) % 3] = ax[(k + 2) % 3], -ax[(k + 1) % 3]
    # dz/dy of a wind column's cut top: its u axis is +Y at rotation 180 (first end), −Y at rotation 0 (last end)
    rise = host["section"].get("cut_end_u", 0.0) * (1.0 if host["rotation"] == 180.0 else -1.0)
    up = [(cleat["end"][i] - cleat["start"][i]) / math.dist(cleat["start"], cleat["end"]) for i in range(3)]
    w = cleat["width_dir"]
    n = [up[1] * w[2] - up[2] * w[1], up[2] * w[0] - up[0] * w[2], up[0] * w[1] - up[1] * w[0]]   # its thickness direction
    tc, width = plate_t(cleat["profile"]), float(cleat["profile"].split("x")[1])
    for sw in (-0.5, 0.5):
        for st in (-0.5, 0.5):
            d = [cleat["start"][i] + sw * width * w[i] + st * tc * n[i] - a[i] for i in range(3)]
            s = sum(d[i] * ax[i] for i in range(3))
            if abs(sum(d[i] * out[i] for i in range(3))) > FOOT_TOL or not (-FOOT_TOL <= s <= L + rise * d[k] + FOOT_TOL):
                return False
            run, seg = 0.0, segs[-1]
            for g in segs:
                run += g["length"]
                if s <= run:
                    seg = g
                    break
            if abs(d[k]) > seg["bf_top"] / 2 + FOOT_TOL:
                return False
    return True


def set_cleat_hosts(cleats: list[dict], members: list[dict], n_frames: int, span: float) -> None:
    """host_id on every cleat (fast track F1, user 2026-11-29 / 2026-12-01): the member it is welded to, from how the
    building is set out (never the nearest member), or None. The member must exist AND its steel must be at the cleat's
    foot (foot_on_flange). Never guessed: no steel → None.

    frame lines            the frame's rafter (purlins) or column (girts, eave struts) on the line's side
    end-rafter end walls   purlins: the end rafter; side girts: the corner post; eave struts: none until open item 14
    gable girts            the wind column on that line; at a main-frame wall's corners, the frame column"""
    ids = {m["id"]: m for m in members}
    posts = {tag: sorted((m for m in members if m["role"] == "wind_column" and m["id"].startswith("W" + tag)), key=lambda m: m["start"][1])
             for tag in "FL"}
    for c in cleats:
        hid = None
        if c["frame"] is None:                                           # a gable girt (line G<end><z>)
            tag = c["line"][1]
            hid = next((m["id"] for m in posts[tag] if abs(m["start"][1] - c["x"]) < FOOT_TOL), None)
            if hid is None:
                hid = f"F{1 if tag == 'F' else n_frames}-C{'A' if c['x'] < span / 2 else 'B'}"
        else:
            what, side = c["host"].split()
            hid = f"F{c['frame'] + 1}-{'C' if what == 'column' else 'R'}{side}"
            if hid not in ids:                                           # an end-rafter end wall: no main frame on this line
                tag = "F" if c["frame"] == 0 else "L"
                if what == "rafter":
                    hid = f"E{tag}R{side}"
                elif c["line"].startswith("G") and posts[tag]:
                    hid = posts[tag][0 if side == "A" else -1]["id"]
                else:
                    hid = None
        host = ids.get(hid)
        c["host_id"] = hid if host is not None and foot_on_flange(c, host) else None


#: the longest gable-girt cleat that may reach the rafter web (user 2026-12-01: the 302 mm cap stays); a longer one gets
#: no host ("long cleat needs a detail", the real detail is F2 work)
LONG_CLEAT_MAX = 302.0


def web_t_at_foot(cleat: dict, rafter: dict) -> float | None:
    """The thickness of the main-frame rafter's web behind the WHOLE foot of a gable cleat (width × thickness), or None
    when any corner of the foot is not on it. In the rafter's own axes: the web lies between the flanges, tf_top to
    tf_top + hw below the top flange face (the member's line), between the rafter's plumb ends (y); one thickness."""
    segs = rafter["section"]["segments"]
    if any(g["straight"] != "top" for g in segs):
        return None
    a, e = rafter["start"], rafter["end"]
    L = math.dist(a, e)
    ay, az = (e[1] - a[1]) / L, (e[2] - a[2]) / L
    ny, nz = (-az, ay) if ay > 0 else (az, -ay)                          # square to the line, upwards
    tc, width = plate_t(cleat["profile"]), float(cleat["profile"].split("x")[1])
    found = set()
    for sw in (-0.5, 0.5):
        for st in (-0.5, 0.5):
            y, z = cleat["start"][1] + sw * width, cleat["start"][2] + st * tc
            if not (min(a[1], e[1]) <= y <= max(a[1], e[1])):
                return None
            s = (y - a[1]) * ay + (z - a[2]) * az
            below = -((y - a[1]) * ny + (z - a[2]) * nz)
            run, seg = 0.0, segs[-1]
            for g in segs:
                if s <= run + g["length"]:
                    seg = g
                    break
                run += g["length"]
            else:
                run -= seg["length"]
            f = max(0.0, min(1.0, (s - run) / seg["length"]))
            hw = seg["hw_start"] + (seg["hw_end"] - seg["hw_start"]) * f
            if not (seg["tf_top"] <= below <= seg["tf_top"] + hw):
                return None
            found.add(seg["tw"])
    return found.pop() if len(found) == 1 else None


def lengthen_gable_cleats(cleats: list[dict], members: list[dict], n_frames: int, span: float) -> None:
    """Option A (fast track F1, user 2026-12-01): a gable-girt cleat above its wind column's top is lengthened back to the
    rafter's web, only at a main-frame end wall, only where a wind column stands on its line (never at a corner), and only
    when the whole foot lands on the web. Its length follows from the geometry. The outer end and the holes do not move in
    space. It is NOT DESIGNED: `designed` False and `note`. Over LONG_CLEAT_MAX the cleat is left as it is, with no host
    and a note. Call after set_cleat_hosts()."""
    ids = {m["id"]: m for m in members}
    made = []
    for c in cleats:
        if c["frame"] is not None or c["host_id"] is not None:
            continue
        tag = c["line"][1]
        if not any(m["role"] == "wind_column" and m["id"][1] == tag and abs(m["start"][1] - c["x"]) < FOOT_TOL for m in members):
            continue
        rafter = ids.get(f"F{1 if tag == 'F' else n_frames}-R{'A' if c['x'] <= span / 2 else 'B'}")
        tw = web_t_at_foot(c, rafter) if rafter is not None else None
        if tw is None:
            continue
        foot = rafter["start"][0] + (-1.0 if tag == "F" else 1.0) * tw / 2
        ext = abs(c["start"][0] - foot)
        length = _r(c["height"] + ext)
        if length > LONG_CLEAT_MAX:
            c["note"] = f"Long cleat needs a detail: {length:g} mm to the rafter web is over the {LONG_CLEAT_MAX:g} mm limit."
            continue
        c["start"] = [_r(foot), c["start"][1], c["start"][2]]
        c["base"] = [_r(foot), c["base"][1], c["base"][2]]
        c["holes"] = [{**h, "up": _r(h["up"] + ext)} for h in c["holes"]]
        c["height"], c["host"], c["host_id"] = length, "rafter " + rafter["side"], rafter["id"]
        made.append((c, next(m["id"].split("-")[0] for m in members if m["role"] == "gable_girt"
                             and m["id"].startswith("G" + tag) and m["z"] == c["base"][2])))
    rows = list(dict.fromkeys(row for _, row in made))                   # the girt rows on these cleats, e.g. GF5, GL5
    for c, _ in made:
        c["designed"] = False
        c["note"] = (f"Long gable-girt cleat {c['profile']}x{c['height']:g}: flexible, NOT DESIGNED; check NOT EVALUATED. "
                     f"{'/'.join(rows)} result depends on these unchecked supports; load into the rafter web NOT EVALUATED.")


def gable_cleats(girts: list[dict], end: str, supports: list[float], bolt: str) -> list[dict]:
    """Cleats for the gable girts on the wind columns (user, 2026-11-05), after openings: one per girt row per support that a
    girt piece of that row actually spans. Same rule as the side-girt cleats (secondary.py): PL8 x (depth - 20) x 100 beside
    the web on the girt's +u side, 2 holes at gauge depth - 2(lip + 25), centred on the web."""
    tag = "G" + end[0].upper()
    rows: dict[float, list[dict]] = {}
    for g in girts:
        if g.get("role") == "gable_girt" and g["id"].startswith(tag):
            rows.setdefault(g["z"], []).append(g)
    out = []
    for zr, ps in sorted(rows.items()):
        d = cf_dims(ps[0]["profile"])
        g, h = gauge(ps[0]["profile"]), d["H"] - 20.0
        a = math.radians(ps[0]["rotation"])
        u = (-math.cos(a), 0.0, math.sin(a))       # a gable girt runs +Y: geom.js frame() u0 = (-1, 0, 0), v0 = Z
        v = (math.sin(a), 0.0, math.cos(a))
        off = (d["t"] + plate_t(GABLE_CLEAT)) / 2
        x0 = ps[0]["start"][0]
        for y in supports:
            if not any(min(p["start"][1], p["end"][1]) < y < max(p["start"][1], p["end"][1]) for p in ps):
                continue
            st = [x0 + off * u[0], y, zr + off * u[2]]
            out.append({"start": [round(c, 3) for c in st], "end": [round(st[0] + h * v[0], 3), round(y, 3), round(st[2] + h * v[2], 3)],
                        "width_dir": [0.0, 1.0, 0.0], "line": f"{tag}{zr:g}", "frame": None, "x": round(y, 3), "base": [x0, round(y, 3), zr],
                        "rotation": ps[0]["rotation"], "profile": GABLE_CLEAT, "height": h, "side": "up",
                        "holes": [{"along": 0.0, "up": round(d["H"] / 2 + sy * g / 2, 3), "d": HOLE[bolt]} for sy in (-1, 1)],
                        "host": "wind column " + end})
    return out