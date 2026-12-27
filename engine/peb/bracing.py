# Manafe3 engine. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE).
"""Phase 2 step 4: sag rods, X-bracing, flange braces. Geometry only, NOT designed (Phase 4).

User decisions (2026-11-05):
    sag rods      M12; 1 row at mid-bay for bays ≤ 7.5 m, 2 rows (third points) above; purlin to purlin from the eave strut
                  to the ridge purlin, plus one across the ridge between the two ridge purlins; through the webs at ONE
                  THIRD OF THE DEPTH BELOW THE TOP FLANGE (2H/3 above the roof)
    X-bracing     in the chosen bays, roof and side walls; rods M20 by default, or angles (L75x6); roof nodes near 45°
                  (panels about as long up the roof as the bay is wide, snapped to the nearest purlin line; the FIRST
                  PURLIN PAST THE KNEE — user decision 2026-11-11, was the eave strut — and the ridge purlin always
                  nodes); walls: one X if eave ≤ 1.5 × bay, else two panels with a node at the girt nearest mid-height
    flange braces L50x5, a PAIR (one each side of the frame web) at 45°: roof — every purlin over the haunch plus the next
                  one, at every frame (end frames: the inward brace only — user, 2026-11-08); columns — the top two girts
                  of every column (end columns: the inward brace only)
Claude's detailing defaults (flagged to the user, editable): a sag-rod piece ends in its own hole, adjacent pieces 80 mm
apart along the purlin (two rods cannot share one hole), 50 mm of thread each end; roof brace rods pass through the rafter
web 75 mm below the top flange; wall braces lie in the column web plane at mid-height, from the base to 100 mm below the
eave; a flange brace meets the purlin / girt 50 mm into it from the frame; column flange braces are horizontal in plan.
Axes and roof distance s as in secondary.py.
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass, field

from .builtup_frame import BuiltUpSizes
from .secondary import HOLE, cf_dims, roof_point

SAG_HOLE_OFFSET = 40.0       # each rod end 40 mm from the row line (adjacent pieces 80 mm apart)
THREAD = 50.0                # per rod end, added to the web-to-web length
ROOF_BRACE_BELOW = 75.0      # below the rafter's top flange
WALL_BRACE_TOP = 100.0       # below the eave
INTO_SECONDARY = 50.0        # flange brace end into the purlin / girt (the bolt's work point, item 20)
# item 20 (user 2026-12-16: brace lengths and weights may change): the brace's connected leg bears on ONE face of the
# purlin / girt web, on the side the section leaves free of its bottom flange (a Z: +u, toward the top flange's side; a C:
# the back of its web, -u); one M12 bolt through the leg's gauge line and the web at the work point above; the brace runs
# on past the bolt by the end distance. Both values are the stability-brace check's settings (StabilitySettings
# end_distance / gauge, VERIFIED False) so the model and the check use the same bolt.
BRACE_END_DISTANCE = 25.0
BRACE_GAUGE = 28.0           # from the heel, in the connected leg
BRACE_BOLT = "M12"
BRACE_PITCH = 36.0           # 3 d: the second bolt through the purlin web, past the first (item 14, 2026-12-23: a brace that takes a wind column's push)
# item 18 (N7, user 2026-11-30): a wind-column-top brace's low end moves along the rafter until its end (the angle plus the
# N6 frame-end clip PL8 on its bearing side, NOT built yet) is 25 mm clear of the column's cap plate and its 5 mm weld
WC_CAP_CLEAR = 25.0
WC_CAP_WELD = 5.0            # the cap weld (CAP_WELD in connections/parts.py, user 2026-12-06)
FRAME_CLIP_T = 8.0           # N6 clip PL8x60x100 (VERIFIED False)
NODE_TIE = 1.0               # mm: roof-brace node candidates this close in distance are a tie → the one nearer the eave


@dataclass(frozen=True)
class BracingInput:
    span: float
    eave_height: float
    roof_slope: float
    frames: list[float]                     # frame line x, ascending
    sizes: BuiltUpSizes                     # the main frames (column and rafter depths)
    braced_bays: list[int] = field(default_factory=list)   # 0-based bay indices
    brace_type: str = "rod"                 # "rod" or "angle"
    brace_rod: str = "RD20"
    brace_angle: str = "L75x6"
    sag_rod: str = "RD12"
    ridge_tie: str = "rod"                # across the apex between the two ridge purlins: "rod" (the sag rod) or "strap"
    ridge_strap: str = "PL3x50"            # the strap: a flat 3 x 50, one bolt each end (CONFIRMED by the user)
    flange_brace: str = "L50x5"
    ridge_flange_braces: bool = True        # flange braces at the ridge purlin too, both sides (user 2026-11-16, open item 11)
    kink_flange_braces: bool = True         # apex haunch ON: a pair at the purlin nearest the kink, eave side (open item 17b)
    wc_top_ys: dict = field(default_factory=dict)   # frame x → the wind columns' y under that END frame's rafter: a flange
                                            # brace at the purlin nearest each (user 2026-11-17, step 5d; setting on)
    seat: object = None                     # item 20: seat(line id, work point) → (w, δ): the unit direction off the web
                                            # toward the free face, and how far the brace line moves that way; None = as before
    wc_cap_half: float = 0.0                # item 18: half the wind-column cap plate along the slope (0 = no move)
    wc_caps: dict = field(default_factory=dict)     # item 18: frame x → the (y, z) of each wind-column cap's centre
    posts_only: bool = False                # item 14: an end rafter on wind columns: only the braces at their tops (wc_top_ys)
    wc_top_rule: str = "next_purlin"        # item 18: "next_purlin" (the nearest purlin whose seated brace clears the cap,
                                            # Claude's proposal 2026-12-16, TO CONFIRM) or "slide" (N7: the low end slides
                                            # along the rafter; the brace leaves the purlin web plane)


def _r(v: float) -> float:
    return round(v + 0.0, 3)


def _n(side: str, slope: float) -> tuple[float, float]:
    """Roof normal (y, z), pointing out of the roof."""
    c = 1 / math.sqrt(1 + slope * slope)
    return (-slope * c, c) if side == "A" else (slope * c, c)


def _up(side: str, slope: float) -> tuple[float, float]:
    """Up-slope direction (y, z)."""
    c = 1 / math.sqrt(1 + slope * slope)
    return (c, slope * c) if side == "A" else (-c, slope * c)


def frame(s, e, rotation=0.0):
    """(x, u, v) unit vectors of a member, exactly as the app's geom.js frame()."""
    d = [e[i] - s[i] for i in range(3)]
    L = math.sqrt(sum(c * c for c in d))
    x = [c / L for c in d] if L > 0 else [1.0, 0.0, 0.0]
    if abs(x[2]) > 0.999999:
        v = [1.0, 0.0, 0.0]
    else:
        v = [-x[0] * x[2], -x[1] * x[2], 1.0 - x[2] * x[2]]
        n = math.sqrt(sum(c * c for c in v))
        v = [c / n for c in v]
    u = _cross(v, x)
    if rotation:
        a = math.radians(rotation)
        c, sn = math.cos(a), math.sin(a)
        u, v = [c * u[i] + sn * v[i] for i in range(3)], [-sn * u[i] + c * v[i] for i in range(3)]
    return x, u, v


def _cross(a, b):
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]


def _dot(a, b):
    return sum(a[i] * b[i] for i in range(3))


def rotation_for(a, c, u) -> float:
    """The roll that turns a member's u toward u (the app's builtup-parts.js rotationFor), degrees in [0, 360)."""
    _, u0, v0 = frame(a, c, 0.0)
    return round(math.degrees(math.atan2(_dot(u, v0), _dot(u, u0))) % 360.0, 3)


def angle_leg(profile: str) -> tuple[float, float]:
    """(leg b, thickness t) of an equal angle name L<b>x<t>."""
    m = re.fullmatch(r"L(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)", profile.strip())
    if not m:
        raise ValueError(f"{profile} is not an equal angle name (e.g. L50x5)")
    return float(m[1]), float(m[2])


def seat_delta(section: str, leg: float) -> tuple[float, float]:
    """(sign along the secondary's u of the free face, distance from its member line to the brace line) — item 20.
    A Z (web centred on the line): +u, t/2 + b/2; a C (web at its back, -B/2): -u, B/2 + b/2. The angle's line is the
    centre of its b × b box, its connected leg's outer face b/2 from it."""
    dm = cf_dims(section)
    return (1.0, dm["t"] / 2 + leg / 2) if dm["kind"] == "Z" else (-1.0, dm["B"] / 2 + leg / 2)


def finish_brace(br: dict, w, bolts: int = 1) -> dict:
    """Item 20: the brace's roll (its connected leg's outer face toward -w, onto the web), its run past the bolt (the end
    distance) and the bolt hole(s) in its leg (the first at the work point, the others BRACE_PITCH further on). `end` comes in as the work point in the secondary; `work_end` keeps it."""
    b, t = angle_leg(br["profile"])
    a, wp = br["start"], br["end"]
    L0 = math.dist(a, wp)
    x = [(wp[i] - a[i]) / L0 for i in range(3)]
    past = BRACE_END_DISTANCE + BRACE_PITCH * (bolts - 1)
    e = [wp[i] + past * x[i] for i in range(3)]
    L = math.dist(a, e)
    br.update(end=[_r(c) for c in e], work_end=wp, length=_r(L), width_dir=[round(c, 9) for c in w],
              rotation=rotation_for(a, e, w),
              holes=[{"face": "web", "x": _r(L - past + BRACE_PITCH * k), "y": _r(BRACE_GAUGE - b / 2), "d": HOLE[BRACE_BOLT],
                      "bolt": BRACE_BOLT, "end": "secondary"} for k in range(bolts)])
    return br


def brace_hole_point(br: dict, k: int = 0) -> list[float]:
    """World centre of the brace's bolt hole k on its leg's gauge line (on the leg's outer face plane, -b/2 along u)."""
    b, _ = angle_leg(br["profile"])
    x, u, v = frame(br["start"], br["end"], br.get("rotation", 0.0))
    h = br["holes"][k]
    return [br["start"][i] + h["x"] * x[i] + h["y"] * v[i] - b / 2 * u[i] for i in range(3)]



# N6 (user 2026-11-30): the frame-end clip of a flange brace, PL8x60x100 S355 welded to the inner flange (5 mm fillet both
# sides), one 14 hole, NOT DESIGNED, size VERIFIED False. Set-out (Claude, 2026-12-23, a detailing choice): the clip stands
# on the flange's inner face in the brace's bearing plane, on the web side of the angle's leg (its face = the leg's face);
# its hole at mid-height (50) on the brace's gauge line, mid-width; the angle stops 25 past that hole (the end distance).
# The clip stays on the flange: where its hole would be less than 25 from the flange tip (a narrow wind-column flange) the
# hole moves down the gauge line to 25 from the tip, and the clip is flush with the tip (the hole off its mid-width).
CLIP_T, CLIP_W, CLIP_H, CLIP_WELD = 8.0, 60.0, 100.0, 5.0


def host_face(host: dict, S, f) -> float | None:
    """The distance along f from S to the host's flange face on the f side, as the app builds the built-up member
    (builtup.js segmentPlates: each line runs from x0 + cut_start·v to x1 + cut_end·v at the member's ends, so a tapered
    flange's line follows the end cuts). Faces tried: the inner faces of both flanges (webTop / webBot levels); the one
    within 0 … 40 mm along f is it. None: no section, or no face there."""
    sec = host.get("section")
    if not sec:
        return None
    x, _, v = frame(host["start"], host["end"], host.get("rotation", 0.0))
    o = host["start"]
    d = [S[i] - o[i] for i in range(3)]
    xs, vs, fx, fv = _dot(d, x), _dot(d, v), _dot(f, x), _dot(f, v)
    segs, ks, ke = sec["segments"], float(sec.get("cut_start", 0.0)), float(sec.get("cut_end", 0.0))
    best, x0 = None, 0.0
    for k, g in enumerate(segs):
        x1 = x0 + g["length"]
        for hw0, hw1, side in ((g["hw_start"], g["hw_end"], "bot"), (g["hw_start"], g["hw_end"], "top")):
            tt, tb = g["tf_top"], g["tf_bot"]
            if g.get("straight", "top") == "top":
                lv = (lambda hw: -tt - hw) if side == "bot" else (lambda hw: -tt)
            elif g["straight"] == "bottom":
                lv = (lambda hw: tb) if side == "bot" else (lambda hw: tb + hw)
            else:
                lv = (lambda hw: -hw / 2) if side == "bot" else (lambda hw: hw / 2)
            v0, v1 = lv(hw0), lv(hw1)
            P = (x0 + (ks * v0 if k == 0 else 0.0), v0)
            Q = (x1 + (ke * v1 if k == len(segs) - 1 else 0.0), v1)
            # S + t f meets P + w (Q - P): solve the 2 x 2 in (x, v)
            ax, av = Q[0] - P[0], Q[1] - P[1]
            det = fx * (-av) - fv * (-ax)
            if abs(det) < 1e-12:
                continue
            rx, rv = P[0] - xs, P[1] - vs
            t = (rx * (-av) - rv * (-ax)) / det
            w = (fx * rv - fv * rx) / det
            if -1e-6 <= w <= 1 + 1e-6 and 0.0 < t < 40.0 and (best is None or t < best):
                best = t
        x0 = x1
    return best


def frame_clip(br: dict, e_w, tf: float, bf: float, face: float | None = None) -> dict:
    """N6: the clip at the brace's low end (its `start`, the work point on the inner flange's mid-thickness in the web
    plane) and the brace cut back to it. e_w: the host's web normal. Sets piece_start / piece_length on the brace and moves
    its hole x onto the piece; adds the frame-end hole. Returns the clip: start (on the flange face, the plate's centre),
    end (100 out), width_dir, its hole, and the set-out numbers (X: from the web's centre plane, n: from the flange face)."""
    b, t = angle_leg(br["profile"])
    S, E = br["start"], br["end"]
    x, u, v = frame(S, E, br.get("rotation", 0.0))
    d = [E[i] - S[i] for i in range(3)]
    dw = _dot(d, e_w)
    sw = 1.0 if dw > 0 else -1.0
    f = [d[i] - dw * e_w[i] for i in range(3)]
    nf = math.sqrt(_dot(f, f))
    f = [c / nf for c in f]
    yh = BRACE_GAUGE - b / 2
    fc = tf / 2 if face is None else face                                       # S to the flange face, along f
    a_h = (fc + CLIP_H / 2 - yh * _dot(v, f)) / _dot(x, f)
    Xof = lambda a: sw * _dot([a * x[i] + yh * v[i] - b / 2 * u[i] for i in range(3)], e_w)
    X_lim = bf / 2 - BRACE_END_DISTANCE
    if Xof(a_h) > X_lim:                                                          # down the gauge line, 25 from the tip
        a_h = (X_lim - Xof(0.0)) / (sw * _dot(x, e_w))
    G = [S[i] + a_h * x[i] + yh * v[i] - b / 2 * u[i] for i in range(3)]      # the hole on the bearing face
    X_h = sw * _dot([G[i] - S[i] for i in range(3)], e_w)
    n_h = _dot([G[i] - S[i] for i in range(3)], f) - fc
    X_c = min(X_h, bf / 2 - CLIP_W / 2)                                           # the clip's mid-width
    a0 = a_h - BRACE_END_DISTANCE
    P0 = [S[i] + a0 * x[i] for i in range(3)]
    # the angle's corners at its new end (both legs: u in [-b/2, b/2] at the heel, v in [-b/2, b/2] on the bearing face)
    # (geom.js L: the connected 'web' leg on u = -b/2, the outstanding 'bottom' leg on v = -b/2, its toe at u = +b/2)
    corners = [[P0[i] + cv * v[i] + cu * u[i] for i in range(3)] for cv, cu in ((-b / 2, -b / 2), (b / 2, -b / 2), (-b / 2, b / 2))]
    n_min = min(_dot([c[i] - S[i] for i in range(3)], f) - fc for c in corners)
    X_min = min(sw * _dot([c[i] - S[i] for i in range(3)], e_w) for c in corners)
    L = math.dist(P0, E)
    for h in br.get("holes", []):
        h["x"] = _r(h["x"] - a0)
    br.update(piece_start=[_r(c) for c in P0], piece_length=_r(L))
    br.setdefault("holes", []).append({"face": "web", "x": _r(BRACE_END_DISTANCE), "y": _r(yh), "d": HOLE[BRACE_BOLT],
                                       "bolt": BRACE_BOLT, "end": "frame"})
    c0 = [S[i] + fc * f[i] + X_c * sw * e_w[i] - b / 2 * u[i] - CLIP_T / 2 * u[i] for i in range(3)]
    return {"profile": f"PL{CLIP_T:g}x{CLIP_W:g}", "length": CLIP_H, "start": [_r(c) for c in c0],
            "end": [_r(c0[i] + CLIP_H * f[i]) for i in range(3)],
            "width_dir": [round(sw * c, 9) + 0.0 for c in e_w], "thickness_dir": [round(c, 9) + 0.0 for c in u],
            "X_hole": _r(X_h), "n_hole": _r(n_h), "X_inner": _r(X_c - CLIP_W / 2), "X_outer": _r(X_c + CLIP_W / 2),
            "corner_n_min": _r(n_min), "corner_X_min": _r(X_min), "face_off": _r(fc - tf / 2),
            "holes": [{"face": "plate", "x": _r(n_h), "y": _r(X_h - X_c), "d": HOLE[BRACE_BOLT]}]}


def _pt(side, s, h, slope, span, eave, along=0.0):
    """(y, z) of the point s along the roof, h along the roof normal, `along` up-slope."""
    y, z = roof_point(s, side, span, eave, slope)
    ny, nz = _n(side, slope)
    uy, uz = _up(side, slope)
    return (y + h * ny + along * uy, z + h * nz + along * uz)


def rafter_depth(s: float, inp: BracingInput) -> float:
    """Overall rafter depth at roof distance s (built-up frame: haunch from the column's inner face, then constant; with
    the apex haunch ON (open item 17) a taper hw_rafter → hw_apex over the last apex_haunch_length before the ridge)."""
    z = inp.sizes
    c = math.sqrt(1 + inp.roof_slope ** 2)
    s0 = (z.hw_knee + 2 * z.tf) * c
    d = s - s0
    hw = z.hw_rafter if d >= z.haunch_length else z.hw_knee + (z.hw_rafter - z.hw_knee) * max(d, 0) / z.haunch_length
    if getattr(z, "apex", False):
        to_ridge = inp.span / 2.0 * c - s           # roof distance to the ridge (the rafter's plumb end at the apex)
        if to_ridge < z.apex_haunch_length:
            hw = z.hw_rafter + (z.hw_apex - z.hw_rafter) * (z.apex_haunch_length - max(to_ridge, 0.0)) / z.apex_haunch_length
    return hw + 2 * z.tf


def column_depth(zh: float, inp: BracingInput) -> float:
    z = inp.sizes
    return z.hw_base + (z.hw_knee - z.hw_base) * zh / inp.eave_height + 2 * z.tf


def sag_rods(lines: dict, inp: BracingInput) -> dict:
    span, eave, slope = inp.span, inp.eave_height, inp.roof_slope
    rows = []
    for x0, x1 in zip(inp.frames, inp.frames[1:]):
        b = x1 - x0
        rows += [x0 + b / 2] if b <= 7500 else [x0 + b / 3, x0 + 2 * b / 3]
    rod_d = float(inp.sag_rod[2:])
    members, holes = [], []
    by_side = {s: sorted([m for m in lines["roof"] if m["side"] == s], key=lambda m: m["s"]) for s in "AB"}

    def web(m):   # the web line's up-slope offset from the member line (a C's web is at its back)
        d = cf_dims(m["profile"])
        return -(d["B"] / 2 - d["t"] / 2) if d["kind"] == "C" else 0.0

    def h_rod(m):
        return 2 * cf_dims(m["profile"])["H"] / 3

    for xr in rows:
        ends = []   # (side, line, point) chain eave → ridge per side, then the ridge rod
        for side in "AB":
            ls = by_side[side]
            for k in range(len(ls) - 1):
                a, b = ls[k], ls[k + 1]
                xa = xr + (SAG_HOLE_OFFSET if k % 2 else -SAG_HOLE_OFFSET)
                pa = _pt(side, a["s"], h_rod(a), slope, span, eave, web(a))
                pb = _pt(side, b["s"], h_rod(b), slope, span, eave, web(b))
                ends.append((side, a, b, xa, pa, pb))
        ra, rb = by_side["A"][-1], by_side["B"][-1]
        # the ridge rod's holes must miss the last chain hole in BOTH ridge purlins
        oa, ob = (SAG_HOLE_OFFSET if (len(by_side[s]) - 2) % 2 else -SAG_HOLE_OFFSET for s in "AB")
        x_ridge = xr - oa if oa == ob else xr
        ends.append(("ridge", ra, rb, x_ridge, _pt("A", ra["s"], h_rod(ra), slope, span, eave), _pt("B", rb["s"], h_rod(rb), slope, span, eave)))
        for side, a, b, xa, pa, pb in ends:   # the last one is the ridge tie (user, 2026-11-05: ties the ridge purlins so sag forces balance)
            web_len = math.hypot(pa[0] - pb[0], pa[1] - pb[1])
            tie = side == "ridge"
            prof = (inp.ridge_strap if inp.ridge_tie == "strap" else inp.sag_rod) if tie else inp.sag_rod
            members.append({"role": "ridge_tie" if tie else "sag_rod", "side": side, "profile": prof, "start": [_r(xa), _r(pa[0]), _r(pa[1])],
                            "end": [_r(xa), _r(pb[0]), _r(pb[1])], "cut_length": _r(web_len + 2 * THREAD), "designed": False})
            for m in (a, b):
                holes.append({"line": m["id"], "x": _r(xa), "y": _r(h_rod(m) - cf_dims(m["profile"])["H"] / 2), "d": rod_d + 2})
    if inp.ridge_tie not in ("rod", "strap"):
        raise ValueError("ridge tie must be rod or strap")
    straps = sum(1 for m in members if m["role"] == "ridge_tie" and inp.ridge_tie == "strap")
    n = len(members) - straps
    fasteners = [{"item": f"nut M{rod_d:g}", "count": 4 * n}, {"item": f"washer M{rod_d:g}", "count": 4 * n}]
    if straps:
        fasteners.append({"item": f"bolt M{rod_d:g} with nut and washer", "count": 2 * straps})
    return {"members": members, "holes": holes, "rows": [_r(x) for x in rows], "fasteners": fasteners,
            "fastener_rule": "per rod: a nut and a washer each side of each web it ends at (4 + 4); per strap: one bolt each end"}


def roof_nodes(ss: list[float], bay: float) -> list[float]:
    """Node s values near 45°: n panels = max(1, round(run / bay)), each target snapped to the nearest purlin line.
    Tie rule (user decision 2026-11-11): two lines within NODE_TIE (1 mm) of the same distance → the one nearer the eave
    (smaller s) — an explicit rule, not the 0.001 mm rounding of the line positions."""
    run = ss[-1] - ss[0]
    n = max(1, round(run / bay))
    out = [ss[0]]
    for i in range(1, n):
        t = ss[0] + run * i / n
        dmin = min(abs(s - t) for s in ss)
        best = min(s for s in ss if abs(s - t) <= dmin + NODE_TIE)
        if best not in out and best != ss[-1]:
            out.append(best)
    return out + [ss[-1]]


def roof_brace_lines(ss: list[float], inp: BracingInput) -> list[float]:
    """The purlin lines the roof X-bracing may use: from the FIRST PURLIN PAST THE KNEE to the ridge purlin (user decision
    2026-11-11). The eave strut line (s = 0, the roof line at the column's OUTER face) is not a roof-brace node: there is
    no rafter there — the rafter starts at the column's inner face, s = (hw_knee + 2 tf) · √(1 + slope²) — and the rod's
    "75 mm below the rafter's top flange" landed inside the column's outer flange (Phase 2 defect, found 2026-11-11)."""
    z = inp.sizes
    s_knee = (z.hw_knee + 2 * z.tf) * math.sqrt(1 + inp.roof_slope ** 2)
    past = [s for s in ss if s > s_knee + 1e-6]
    if len(past) < 2:
        raise ValueError(f"roof X-bracing: fewer than two purlin lines past the knee (s > {s_knee:.0f} mm) on a slope")
    return past


def x_bracing(lines: dict, girts: dict, inp: BracingInput) -> list[dict]:
    span, eave, slope, z = inp.span, inp.eave_height, inp.roof_slope, inp.sizes
    prof = inp.brace_rod if inp.brace_type == "rod" else inp.brace_angle
    if inp.brace_type not in ("rod", "angle"):
        raise ValueError("brace type must be rod or angle")
    out = []
    nb = len(inp.frames) - 1
    for j in inp.braced_bays:
        if not (0 <= j < nb):
            raise ValueError(f"braced bay {j + 1} does not exist (the building has {nb} bays)")
        x0, x1 = inp.frames[j], inp.frames[j + 1]
        bay = x1 - x0
        for side in "AB":
            ss = sorted(m["s"] for m in lines["roof"] if m["side"] == side)
            nodes = roof_nodes(roof_brace_lines(ss, inp), bay)
            for sa, sb in zip(nodes, nodes[1:]):
                pa = _pt(side, sa, -(z.tf + ROOF_BRACE_BELOW), slope, span, eave)
                pb = _pt(side, sb, -(z.tf + ROOF_BRACE_BELOW), slope, span, eave)
                for (xa, a), (xb, b) in (((x0, pa), (x1, pb)), ((x1, pa), (x0, pb))):
                    out.append({"role": "roof_brace", "side": side, "bay": j, "profile": prof, "start": [_r(xa), _r(a[0]), _r(a[1])],
                                "end": [_r(xb), _r(b[0]), _r(b[1])], "length": _r(math.dist((xa, *a), (xb, *b))), "designed": False})
            # wall of this side
            yw = column_depth(eave / 2, inp) / 2
            y = yw if side == "A" else span - yw
            top = eave - WALL_BRACE_TOP
            zs = [0.0, top]
            if eave > 1.5 * bay:
                gz = [g["z"] for g in girts if g["side"] == side]
                if gz:
                    zs = [0.0, min(gz, key=lambda h: abs(h - eave / 2)), top]
            for za, zb in zip(zs, zs[1:]):
                for xa, xb in ((x0, x1), (x1, x0)):
                    out.append({"role": "wall_brace", "side": side, "bay": j, "profile": prof, "start": [_r(xa), _r(y), _r(za)],
                                "end": [_r(xb), _r(y), _r(zb)], "length": _r(math.hypot(bay, zb - za)), "designed": False})
    return out


def _cap_target(side, s1, w, xf, inp: BracingInput):
    """Item 18: the roof distance a wind-column-top brace's low end must move to so that the angle and the N6 clip on its
    bearing side are WC_CAP_CLEAR clear of the cap plate and its weld (the cap lies on the slope, centred on the column,
    wc_cap_half each way); None when the brace line s1 is already clear."""
    span, eave, slope = inp.span, inp.eave_height, inp.roof_slope
    uy, uz = _up(side, slope)
    sg = 1.0 if w[1] * uy + w[2] * uz > 0 else -1.0       # w up-slope (+1) or down-slope (-1)
    b, _ = angle_leg(inp.flange_brace)
    # along the slope, from the brace line: the angle to +b/2 on the w side, the clip on the bearing (-w) side
    lo, hi = sorted((sg * b / 2, -sg * (b / 2 + FRAME_CLIP_T)))
    clear = inp.wc_cap_half + WC_CAP_WELD + WC_CAP_CLEAR
    best = None
    y0 = 0.0 if side == "A" else span
    for y, zc in inp.wc_caps.get(xf, []):
        if (y < span / 2) != (side == "A") or abs(y - span / 2) < 1.0:
            continue
        s_wc = (y - y0) * uy + (zc - eave) * uz                    # the cap centre's distance along the slope
        if s1 + hi <= s_wc - clear or s1 + lo >= s_wc + clear:
            continue                                               # already clear
        best = s_wc - clear - hi if s1 <= s_wc else s_wc + clear - lo
    return best


def _seated_s(side, m, xf, sx, run0, inp: BracingInput):
    """Item 20: (roof distance of the brace plane, w) for a rafter brace to purlin line m; (m["s"], None) unseated."""
    if inp.seat is None:
        return m["s"], None
    h0 = _pt(side, m["s"], INTO_SECONDARY, inp.roof_slope, inp.span, inp.eave_height)
    st = inp.seat(m["id"], [xf + sx * run0, h0[0], h0[1]])
    if st is None:
        return m["s"], None
    w, dl = st
    uy, uz = _up(side, inp.roof_slope)
    return m["s"] + dl * (1.0 if w[1] * uy + w[2] * uz > 0 else -1.0), w


def flange_braces(lines: dict, inp: BracingInput) -> list[dict]:
    span, eave, slope, z = inp.span, inp.eave_height, inp.roof_slope, inp.sizes
    out = []
    s0 = (z.hw_knee + 2 * z.tf) * math.sqrt(1 + slope ** 2)
    for side in "AB":
        purl = sorted([m for m in lines["roof"] if m["side"] == side and m["role"] != "eave_strut"], key=lambda m: m["s"])
        zone = [m for m in purl if s0 < m["s"] <= s0 + z.haunch_length]
        nxt = [m for m in purl if m["s"] > s0 + z.haunch_length][:1]
        ridge = [m for m in purl if m["role"] == "ridge_purlin" and m not in zone + nxt][:1] if inp.ridge_flange_braces else []
        # open item 17b (user 2026-11-24): with the apex haunch ON, the purlin nearest the bottom-flange KINK on its eave
        # side (s ≤ the kink's roof distance; the straight top flange puts the kink square below the top point) gets a pair
        kink = []
        if getattr(z, "apex", False) and inp.kink_flange_braces:
            s_k = span / 2.0 * math.sqrt(1 + slope ** 2) - z.apex_haunch_length
            kink = [m for m in purl if m["s"] <= s_k + 1e-6 and m not in zone + nxt + ridge][-1:]
        if inp.posts_only:
            zone, nxt, kink = [], [], []
            ridge = [m for m in purl if m["role"] == "ridge_purlin"][:1]
        for xf in inp.frames:                                # every frame line (end frames: user, 2026-11-08)
            # an end frame with wind columns: the purlin nearest each column top on this side (not at the ridge)
            wc = []
            for y in inp.wc_top_ys.get(xf, []):
                if abs(y - span / 2) < 1.0 or (y < span / 2) != (side == "A"):
                    continue
                order = sorted(purl, key=lambda m: abs(m["start"][1] - y))
                near = order[0]
                if inp.wc_top_rule == "next_purlin" and inp.seat is not None and inp.wc_cap_half > 0:
                    # item 18 (Claude's proposal, TO CONFIRM): the nearest purlin whose seated brace clears the cap
                    for m in order:
                        d0 = rafter_depth(m["s"], inp)
                        sx = 1 if xf == inp.frames[0] else -1
                        s1, w = _seated_s(side, m, xf, sx, d0 - z.tf / 2 + INTO_SECONDARY, inp)
                        if w is None or _cap_target(side, s1, w, xf, inp) is None:
                            near = m
                            break
                if near not in zone + nxt + ridge + kink + wc:
                    wc.append(near)
            for m in zone + nxt + ridge + kink + wc:
                d0 = rafter_depth(m["s"], inp)
                run0 = d0 - z.tf / 2 + INTO_SECONDARY        # 45°: the same distance along X
                for sx in (-1, 1):
                    if not (inp.frames[0] <= xf + sx * run0 <= inp.frames[-1]):
                        continue   # an end frame: only the brace that stays inside the building
                    s1, w = _seated_s(side, m, xf, sx, run0, inp)   # item 20: the brace plane on the web's free face
                    d = rafter_depth(s1, inp)
                    low = _pt(side, s1, -(d - z.tf / 2), slope, span, eave)
                    high = _pt(side, s1, INTO_SECONDARY, slope, span, eave)
                    run = d - z.tf / 2 + INTO_SECONDARY
                    if m in wc and inp.wc_top_rule == "slide" and inp.wc_cap_half > 0 and w is not None:
                        s_low = _cap_target(side, s1, w, xf, inp)     # N7: the low end slides along the rafter
                        if s_low is not None:
                            low = _pt(side, s_low, -(rafter_depth(s_low, inp) - z.tf / 2), slope, span, eave)
                    br = {"role": "flange_brace", "host": "rafter " + side, "line": m["id"], "profile": inp.flange_brace,
                          "start": [_r(xf), _r(low[0]), _r(low[1])], "end": [_r(xf + sx * run), _r(high[0]), _r(high[1])],
                          "length": _r(run * math.sqrt(2)), "designed": False}
                    if m in wc:
                        br["wc_top"] = True
                    if w is not None:
                        br["length"] = _r(math.dist(br["start"], br["end"]))
                        # the braces beside a wind column's top (the ridge one's: the ridge pair) carry its push: 2 bolts in the purlin web
                        push = m in wc or (m in ridge and any(abs(y - span / 2) < 1.0 for y in inp.wc_top_ys.get(xf, [])))
                        finish_brace(br, w, 2 if push else 1)
                    out.append(br)
    if inp.posts_only:
        return out
    # columns: the top two girts of every column, horizontal in plan
    for side, sgn, y0 in (("A", 1, 0.0), ("B", -1, span)):
        gs = sorted([g for g in lines["walls"] if g["side"] == side], key=lambda g: g["z"])[-2:]
        for xf in inp.frames:
            for g in gs:
                d0 = column_depth(g["z"], inp)
                run0 = d0 - z.tf / 2 + INTO_SECONDARY
                for sx in (-1, 1):
                    if not (inp.frames[0] <= xf + sx * run0 <= inp.frames[-1]) and xf in (inp.frames[0], inp.frames[-1]):
                        continue   # an end column: only the brace that stays inside the building
                    zb, w = g["z"], None
                    if inp.seat is not None:                 # item 20: a girt's web is horizontal; the brace moves up or down
                        st = inp.seat(g["id"], [xf + sx * run0, y0 - sgn * INTO_SECONDARY, g["z"]])
                        if st is not None:
                            w, dl = st
                            zb = g["z"] + dl * (1.0 if w[2] > 0 else -1.0)
                    d = column_depth(zb, inp)
                    y_in = y0 + sgn * (d - z.tf / 2)
                    y_out = y0 - sgn * INTO_SECONDARY
                    run = d - z.tf / 2 + INTO_SECONDARY
                    br = {"role": "flange_brace", "host": "column " + side, "line": g["id"], "profile": inp.flange_brace,
                          "start": [_r(xf), _r(y_in), _r(zb)], "end": [_r(xf + sx * run), _r(y_out), _r(zb)],
                          "length": _r(run * math.sqrt(2)), "designed": False}
                    if w is not None:
                        finish_brace(br, w)
                    out.append(br)
    return out
