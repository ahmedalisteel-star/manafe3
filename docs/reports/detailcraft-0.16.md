# DetailCraft 0.15.0, 0.15.1 and 0.16.0: merged on the F2 branch (2026-12-23)

Merged on `claude/project-thread-8fz214` only; not in `fast-track`. The previous merge was 0.14.2.

## What it brings that Manafe3 uses
- Assembly sheets: plate marks and weld symbols kept readable, notes clear of the title block, a **paint surface** column.
- Plans and elevations: crowded marks moved off with a leader.
- A sheet of **field connection details** (new; it draws upstream's connection types).
- Marks: assemblies whose welded parts are turned another way get their own mark; marks stay once a drawing is issued.
- Cut list: shop splices to buy fewer bars. NC: weld preparation on plate edges. DXF/DWG: NCS layer names as a choice.
- Splices: a warning when the web bolt columns are too close.

## Values: old -> new
- **Steel weights, part counts, part / assembly marks, bolts, clashes: no change** (the pinned checks pass unedited).
- Drawing items only (leaders, a line and a dot each): elevation A 332 -> 422, B 317 -> 391, 1 359 -> 461, 2 278 -> 368,
  3 271 -> 361, 4 269 -> 357, 5 330 -> 436. With a depth: grid 2 811 -> 1 009, grid A 1 318 -> 1 626. Texts unchanged (98, 103).
- Sheet hashes in `test-manafe3-f1-followup` and `test-manafe3-merge0121` re-measured; the old ones are kept in the comments.
- New: paint surface of a built-up web. Example BUW8 300-800 x 6081: 6.731 m2 (by hand: 2 x 3.313 m2 + 13 207 mm x 8 mm).

## Found by looking at the printed sheet, not by the 57 test files
1. **NaN in the paint column** of every built-up column / rafter sheet and in the phase report: a built-up web has no
   perimeter. Fixed in `app/report.js`.
2. **Notes ran into the title block**: upstream's limit is for its own block (top at 52); ours is taller with the job's
   fields (69). Fixed in `app/drawings.js`.
Both have checks in `test-manafe3-connparts` that fail on the code before the fix.

## Not closed
- The dimensions at the top end of the column sheet still overlap (it was so before): F3 work.
- Rail and Focus, new layouts, are off like the other ten until the user has checked the PEB menus in them.
  A layout chosen before it was turned off (AutoRev) still opens; it cannot be picked anew.
- The PDF check with the Liberation Sans font is SKIPPED where the vendor fonts are not fetched (the cloud container).
  On the PCs run `npm run fetch-vendor` once; the check then runs.
- The steel-files cross-read is skipped (the add-on is not in this repository).

## Checked
App suite 57 of 57 files (37 before: upstream's portable tool tests now run too). UI smoke in a real browser, no PHP, engine
running: Building, Clashes, every report tab, Design, Connection parts, layouts. The engine code did not change (its suite was
last run on d736ca2a: 401 passed).
