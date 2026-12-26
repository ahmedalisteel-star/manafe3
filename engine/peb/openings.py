# Manafe3 engine. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE).
"""Phase 2 step 6: framed openings (doors, windows). Geometry only, NOT designed.

User decision (2026-11-05): framed openings per wall — girts cut at the opening, C jambs + header (+ sill for windows).
Claude's set-out (flagged to the user, editable):
    an opening = { wall: A | B (side walls) | first | last (end walls), at: start along the wall (x on side walls, y on
    end walls), width, sill (0 = a door), height }
    * girt rows with sill < z < head are cut between the jambs; each new end gets 2 holes 40 mm from it (to the jamb's
      cleat); holes that fell in the opening go
    * jambs (C, the eave-strut section) at both sides, from the floor (doors) or the girt row at or below the sill
      (windows; the floor when there is none) to the first girt row at or above the head (the eave when there is none)
    * header (C) at the head and, for windows, a sill (C) at the sill, between the jambs — unless a girt row already sits
      at that height
    * jambs, header and sill lie in the girt plane, depth out of the building like the girts
2026-12-23 (item 19, the clash closure; detailing choice by Claude): the opening is its CLEAR size. The jambs' and the header's / sill's
webs face it and stand outside it (they were centred on its edges: 32.5 mm lost on each side with C200x65), the header's depth is
out of the building on every wall (it was inside on wall B), and everything stops GAP short of what it meets: the cut girts at the
jamb's flange tips, the header between the jambs, the jambs under / over the girt rows.
"""

from __future__ import annotations

from .secondary import HOLE, LAP_END_EDGE, cf_dims, gauge

GAP = 10.0      # between an opening member and what it meets, mm (5 at the header's ends: its clip's flat face)
# (runs with the axis?, rotation) of a C whose depth is out of the building. Jambs: by the side its web faces, +1 = along the wall, -1 = back;
# header and sill: by the side its web faces, -1 = down, +1 = up. Read off the app's section frames (geom.js); test_openings.py checks them.
JAMB = {"A": {1: (True, 270.0), -1: (False, 90.0)}, "B": {1: (False, 270.0), -1: (True, 90.0)},
        "first": {1: (False, 180.0), -1: (True, 180.0)}, "last": {1: (True, 0.0), -1: (False, 0.0)}}
RAIL = {"A": {-1: (True, 90.0), 1: (False, 270.0)}, "B": {-1: (False, 90.0), 1: (True, 270.0)},
        "first": {-1: (False, 90.0), 1: (True, 270.0)}, "last": {-1: (True, 90.0), 1: (False, 270.0)}}


def _r(v: float) -> float:
    return round(v + 0.0, 3)


def _check(o: dict) -> None:
    if o["wall"] not in JAMB:
        raise ValueError("an opening's wall must be A, B, first or last")
    if not (o["width"] >= 300 and o["height"] >= 300 and o["sill"] >= 0):
        raise ValueError("an opening must be at least 300 × 300 mm, with its sill at 0 or above")


def apply_openings(girts: list[dict], openings: list[dict], eave: float, jamb: str = "C200x65x20x2.0", bolt: str = "M12") -> dict:
    """girts: wall girt pieces (secondary_members side-wall girts with side A/B, endwall gable girts with id G F… / G L…),
    each with start/end/holes. Returns the new girt list and the opening members."""
    d0, B = HOLE[bolt], cf_dims(jamb)["B"]
    out_members = []
    pieces = list(girts)
    for n, o in enumerate(openings, 1):
        _check(o)
        wall, t0, t1, sill = o["wall"], o["at"], o["at"] + o["width"], o["sill"]
        head = sill + o["height"]
        if head >= eave and wall in ("A", "B"):
            raise ValueError(f"opening {n}: its head ({head:g}) must be under the eave ({eave:g})")
        ax = 0 if wall in ("A", "B") else 1
        mine = [p for p in pieces if _wall_of(p) == wall]
        if not mine:
            raise ValueError(f"opening {n}: wall {wall} has no girts")
        rows = sorted({p["start"][2] for p in mine})
        face = mine[0]["start"][1 - ax]                  # the girt line (y on side walls, x on end walls)
        bg = cf_dims(mine[0]["profile"])["B"]
        c0, c1 = t0 - B - GAP, t1 + B + GAP                # the cut girts stop at the jambs' flange tips
        kept = []
        for p in pieces:
            z = p["start"][2]
            ta, tb = sorted((p["start"][ax], p["end"][ax]))
            if _wall_of(p) != wall or not (sill < z < head) or tb <= c0 or ta >= c1:
                kept.append(p)
                continue
            for lo, hi in ((ta, min(tb, c0)), (max(ta, c1), tb)):
                if hi - lo > 2 * LAP_END_EDGE:
                    kept.append(_part(p, ax, lo, hi, c0, c1, gauge(p["profile"]), d0))
        pieces = kept
        below, above = [r for r in rows if r <= sill], [r for r in rows if r >= head]
        z_lo = max(below) + bg + GAP if sill > 0 and below else 0.0
        z_hi = min(above) - bg - GAP if above else eave
        for k, t, web in ((1, t0 - B / 2, 1), (2, t1 + B / 2, -1)):
            up, rot = JAMB[wall][web]
            out_members.append(_member(f"O{n}-J{k}", "jamb", jamb, ax, face, t, t, *((z_lo, z_hi) if up else (z_hi, z_lo)), rot, vertical=True))
        rails = ([("H", "header", head + B / 2, -1)] if head not in rows else []) + ([("S", "sill", sill - B / 2, 1)] if sill > 0 and sill not in rows else [])
        for tag, role, zc, web in rails:
            fwd, rot = RAIL[wall][web]
            a, b = t0 + GAP / 2, t1 - GAP / 2
            out_members.append(_member(f"O{n}-{tag}", role, jamb, ax, face, *((a, b) if fwd else (b, a)), zc, zc, rot))
    return {"girts": pieces, "members": out_members}


def _wall_of(p: dict) -> str:
    if p.get("role") == "gable_girt":
        return "first" if p["id"].startswith("GF") else "last"
    return p.get("side", "")


def _point(ax: int, face: float, t: float, z: float) -> list[float]:
    return [_r(t), _r(face), _r(z)] if ax == 0 else [_r(face), _r(t), _r(z)]


def _part(p: dict, ax: int, lo: float, hi: float, t0: float, t1: float, g: float, d0: float) -> dict:
    """The piece of girt p between lo and hi (t along the wall), in p's own direction, with its holes kept and 2 new
    holes 40 mm from each end that the opening made."""
    fwd = p["end"][ax] > p["start"][ax]
    s0 = p["start"][ax]
    world = [(s0 + h["x"] if fwd else s0 - h["x"], h) for h in p["holes"]]
    a, b = (lo, hi) if fwd else (hi, lo)                   # the new start and end, in p's direction
    def local(t):
        return t - a if fwd else a - t
    holes = [{**h, "x": _r(local(t))} for t, h in world if lo < t < hi]
    for cut, inward in ((t0, -1), (t1, 1)):                # a cut end: t0 is a right end, t1 a left end
        if lo - 1e-6 <= cut <= hi + 1e-6 and (cut == hi if inward < 0 else cut == lo):
            t = cut + inward * LAP_END_EDGE
            holes += [{"face": "web", "x": _r(local(t)), "y": _r(sy * g / 2), "d": d0} for sy in (-1, 1)]
    q = {**p, "id": p["id"] + ("a" if lo < t0 else "b"), "holes": sorted(holes, key=lambda h: (h["x"], h["y"])), "length": _r(hi - lo)}
    q["start"] = _point(ax, p["start"][1 - ax], a, p["start"][2])
    q["end"] = _point(ax, p["start"][1 - ax], b, p["start"][2])
    return q


def _member(mid, role, prof, ax, face, ta, tb, za, zb, rot, vertical=False):
    return {"id": mid, "role": role, "profile": prof, "start": _point(ax, face, ta, za), "end": _point(ax, face, tb, zb),
            "rotation": rot, "position": "bottom", "designed": False, "length": _r(abs(zb - za) if vertical else abs(tb - ta))}
