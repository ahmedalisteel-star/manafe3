# IFC import: files made for fabrication (2026-12-25)

A second kind of file came from MySteel Studio: every plate an element of its own, with holes, slots, bolts, anchor rods and weld sizes.
Manafe3 now reads all of that and puts it on the sheets. The file is the user's and is not in the repository; only totals are given here.

## What is read now

| In the file | Before | Now |
|---|---|---|
| Holes in a tapered member's web and flanges | listed as skipped | on the plate they go through (`app/manafe3/ifc-fab.js` `holeOnPlates`) |
| Slots (a closed outline with round ends) | skipped | a slot: width, overall length, direction (`hole.sl`, `hole.sa`) |
| A round hole and a slot at the same bolt | - | the slot only; the number left out is said |
| Weld sizes (a property set whose name ends in weld; "Shop weld" relations) | "not given" | size, both sides / all round, and ASSUMED where the file itself says so |
| Nuts, washers, joint names of bolts | not kept | kept (`bolt.nw`, `bolt.joint`) |
| The file's own piece marks (`Tag`) | not kept | on the sheets, "Mark in the IFC file" |

New sheets: **anchor rods** (plan and rod patterns) and **bolt list**. The plate sheets give every hole's distance to the edges; a long flange has one row of
holes drawn larger. The fit-up sheet has the weld under each plate's name and in the position table.

## Faults of the file that are said, not hidden
1. **Members turned over.** Beams, columns and members are written upside down about their line (the placement's axis is reversed); plates, holes and bolts are right.
   The file's own holes tell: read as written, 892 of 892 holes in columns and rafters miss their steel; turned back, 892 of 892 are on it. The import then turns the
   members back and says CHECK. It does this only when at least 4 holes miss, more miss than hit, and at most 5 % miss afterwards.
2. **Rafter ends stop short** of the plane that cuts them (up to 65 mm at the bottom of the haunch): drawn to the plane, CHECK on the sheet. The file's weld lengths there are the short ones.
3. **C / Z sections drawn 3 mm thick** while their names say 1.8 and 2: the name is used. That is why the total differs: 52 517 kg here, 56 916 kg by the file's weights.
4. **18 crane brackets** have one end cut at 2.4 degrees: drawn square, CHECK on the sheet.
5. **Not in the file:** the weld between web and flanges, grid lines (made from the columns). **ASSUMED in the file:** the welds of 18 brackets and 8 shear plates.

## Checks
- Every one of 1 822 bolts goes through exactly two holes of its size (d to d + 8) and every one of 128 anchor rods through one; none of the 3 772 holes is without its bolt.
  Positions of bolts and holes are written separately in the file, so this also checks the turning back.
- The members' boxes were compared with web-ifc's own mesh of the same file (that is how fault 1 was confirmed).
- `tests/bin/test-manafe3-ifc-fab.mjs`: small made-up files, values by hand. Negative controls: a right file is not turned; without holes it is taken as written; a hole beside the
  steel is listed; a rectangle and a round hole are no slots; no weld size is written when the file has none; no bolt sheets without bolts.
- The earlier building (no holes in its file) gives the same set as before.

## Not closed
- No strength check of any joint: the sizes are the file's. All sheets stay NOT FOR ISSUE.
- What the checks cannot tell: whether the file's hole patterns, bolt lengths and weld sizes are the designer's.
- Weld properties are read in the wording MySteel writes ("8 mm fillet both sides, 840 mm: ..."), or as WeldSize / WeldLength / BothSides / AllAround. Another program's wording needs a sample.

## Review of the sheets (2026-12-26)
Looked at as a workshop would; four faults of ours, all corrected:

| Fault | Before | After |
|---|---|---|
| Position table on the fit-up sheet | 6 columns with many pieces: the table ran into the pictures of the order of assembly | rows close up; the pictures keep clear of a table that is still too long |
| Holes in a lipped C's web | drawn, and taken by the clash check, in the middle of the flange (31.5 mm off the web for C200x65) | on the web |
| C and Z sections | only depth and overall width; the thickness in the name only | flange, lip and thickness on the section |
| General notes | none | one sheet: grades, bolts with their holes, weld sizes, electrode, what is ASSUMED, and a blank line for each thing the file does not say |

The set of the test building goes from 203 to 204 sheets; its weight stays 52 517.1 kg.
The faults of the building itself (loose brace ends, holes at a girt's end, nuts against plates, missing flange braces ...) are the designer's: they went to the user, nothing was changed for them.
