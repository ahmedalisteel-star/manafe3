# Full column and rafter drawings of an imported building (2026-12-24)

User: the imported building showed no column or rafter with all its plates. **NOT FOR ISSUE.** The IFC is a project file and is not in the
repository.

## Causes
- Tapered (built-up) members were drawn only after Manafe3's own "Connection parts"; an imported building has none.
- The file writes each main column and each rafter as two elements that meet end to end, so none was one piece.
- Purlin and girt cleats and the crane brackets were not part of the column or rafter they stand on.

## What the import does now (`app/manafe3/ifc-assemble.js`)
| Rule | Same test building, old | new |
|---|---|---|
| elements with the same name, alone with that name, on one line, no plate between, up to 12 m: one piece | 72 lengths | 18 columns of 9 000, 18 rafters of 10 488 |
| cleats written with a purlin or girt go with the steel they touch | with the purlin / girt | 100 plates moved |
| an I up to 1 m on a tapered member's flange goes with it | loose, 18 | on their columns, 18 |
| tapered marks with a sheet | 0 of 4 | 6 of 6 (4 columns, 2 rafters) |
| steel | 72 902.6 kg | 72 906.4 kg |

The 3.8 kg: at the joint of 8 columns the lower web is drawn 696 deep and the upper 700; the lower one is now 700 there. A flange that changes
from 10 to 6 keeps the file's plates and web depth (its web edge steps 4).

## On the sheets
The whole piece with every web and flange plate, base and end plates, cleats, bracket, the depths and positions where plates change, part list. The file has **no bolts, no holes and no
weld sizes**: the sheets say so, draw no weld symbol and assume nothing.

## The whole set (2026-12-25)
User: the sheets are not complete, no 3D view, the columns not whole. The file has no grid and one level, so the set had one plan and no
elevation.

| | old | new |
|---|---|---|
| sheets | 28 | 41 |
| 3D view | none | one of the building, one on each tapered column and rafter sheet |
| grid lines | none | 2 across, 9 along (`ifc-grid.js`), through the main columns' centres at the base |
| levels | ground | ground, mezzanine, crane beam, eave |
| plans / elevations | 1 / 0 | 4 / 9 (equal frame lines share a sheet that names them) |
| purlins, girts, struts | "Brace" | the file's names; the marks (BR…) are unchanged |
| rafter sheet | A2, 1:50 along and 1:20 across | A1, 1:20 both ways |
| steel | 72 906.4 kg | 72 906.4 kg |

The labels 1-9 and A-B are ours: compare with your drawings. Columns that do not stand on lines parallel to X and Y get no grid.
A building imported before this must be imported again.

## Sheets to build from (2026-12-25)
User: better, but a fabricator cannot build from them; the reader is a fitter with the cut plates in front of him who barely reads a drawing.
`app/manafe3/fab-sheet.js` adds, for every piece with welded plates (41 sheets -> 56):

| Sheet | What it says |
|---|---|
| fit-up (tapered columns and rafters) | the pieces pulled apart in 3D, each with mark, thickness x width x length and number; distances from the end of the web as on a tape, and from the flange's face; the same in a table; four pictures of the order of assembly (suggested) |
| plates | every plate flat, one scale both ways: sides, inside angles in degrees, the diagonals of a web, length along the slope, thickness, number per piece and in all |
| assembly | + cut angles, + size beside each flange's mark |

All of it is measured on the file's steel. **Not in the file, so not drawn and said on every sheet:** holes (and so their spacing and edge distances), bolts,
weld sizes, the side girts' cleats on the columns. When a file has holes, the plate sheet dimensions them.
A crane bracket has one mark for its three plates (web, two flanges).

## To confirm by the user
- Joining is read from the file's shape, not stated by it: check that no field splice is wanted at 6 000 (columns) and 4 484 (rafters).
- Brackets and cleats are taken as shop welded.

## Not closed
- The knee has one 25 mm end plate in the file, on the rafter; the column side has none. Anchor holes, bolts and welds need a design.
- Weights checked longhand on made-up members (`test-manafe3-ifc-solids.mjs`, part 8), with negative controls; the real building only by its totals.
