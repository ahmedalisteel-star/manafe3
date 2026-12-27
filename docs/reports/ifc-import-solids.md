# IFC import: full steel building models from other programs (2026-12-24)

Request (user): read a complete building exported from MySteel Studio (valid IFC4). The file is a project model: it is
not in the repository, and only totals are given here. **NOT FOR ISSUE** until the user has reviewed the import.

## Causes found

| Cause | Items | Now |
|---|---|---|
| C, Z and L sections drawn as plain outlines | 306 IfcMember | section found from the outline, any turn or mirror |
| Several solids in one element (shaft + end plates) | 44 IfcColumn, 40 IfcMember | main solid = member, others = plates linked to it |
| `IfcCsgSolid` around the shape (tapered rafters) | 36 IfcBeam | unwrapped; planar end cuts kept |
| Tapered web and flanges | among the columns and rafters above | built-up member, depths, web and flanges from the file |
| Solid round bar from another program | none in this file | read, tested with a made-up file |

Two further faults of the file itself: C/Z sections are all drawn 3 mm thick, and square tubes are drawn solid.
The size in the name is used instead **only when the file's own Weight agrees with it** (within 10 % and at least
4 times nearer than the drawn section). Otherwise the drawn section stays, with a CHECK line in the report.

## Before and after (same file)

| | Before | After |
|---|---:|---:|
| Elements brought in | 135 of 561 | 561 of 561 |
| IfcBeam | 91 | 127 |
| IfcColumn | 18 | 62 |
| IfcMember | 26 | 372 |
| Not brought in | 426 | 0 |
| Linked plates | 0 | 188 on 120 members |
| Steel | 47,420.7 kg | 72,902.6 kg |

The 47,420.7 kg was also wrong for what it held: 26 square tubes counted as solid bars, 15,561.8 kg instead of about
1,751 kg. The status bar counts 749 "members" because Manafe3 stores a loose plate as a member: 561 + 188.
One level and no grids is correct: the file has one storey and no IfcGrid.

## Weight against MySteel Studio (71.40 t)

- Sum of the Weight values in the file 73,370.0 kg, less the linked plates 1,972.4 kg = 71,397.6 kg. So 71.40 t is
  **inferred** to be the members without connection plates; it matches to rounding, MySteel does not say so.
- Import: members 70,930.1 kg + plates 1,972.4 kg = 72,902.6 kg. Members are 467 kg (0.65 %) under 71.40 t.
- Reason: MySteel weighs analysis lengths, Manafe3 the steel as drawn. Upper columns +401; rafters -329; crane
  brackets -235; mezzanine columns -166; mezzanine beams -62; joists -51; gable posts -51; others about +26 kg.

## Checks

- Positions: the bounding box of all 561 elements agrees with IfcOpenShell (independent reader) within 1.25 mm.
  Frames on 9 lines, 0 to 48 m at 6 m. Looked at in 3D as well.
- Tapered weights: longhand in `tests/bin/test-manafe3-ifc-solids.mjs` (61 checks). IfcOpenShell's volumes of tapered
  solids are not reliable and were not used.
- **Not closed by these checks:** the true thickness of the C/Z and tubes (name and Weight come from the same
  program), and steel grades.

## Upstream test values changed (`tests/bin/test-detailcraft.mjs`, two fixtures)

| Value | Old | New | Why |
|---|---:|---:|---|
| IfcBeam brought in | 4 | 5 | the round bar is read (RD30, 6000 long) |
| Classes not converted | 3 | 2 | wall and slab remain |
| B-2 end y | 7000 | 6990 | its square 10 mm end cut is applied |
| "clipped ends" warning | shown | not shown | the cut is no longer left out |

## Limits

- Oblique end cuts on plain rolled members are still left out and reported. Built-up members keep them.
- 16 steps of about 4 mm between two tapered lengths are closed and reported.
- All 54 built-up members have a web under 6 mm or a flange under 8 mm (the shop minimums). The file's sizes are
  kept and reported, not raised.
- Assembly drawings: done 2026-12-24, `docs/reports/ifc-import-drawings.md`.
