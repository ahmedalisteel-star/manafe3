# Fast track F1 (field-test step 4(a)): plan, old → new, decisions (2026-12-01)

NOT FOR ISSUE. This is the approved plan and its record; build steps 1, 2, 3, 3b, 4 and 5 are done. `fast-track` had no code change
when the old → new tables (s0–s4) were measured (commit `252478b8`, ENG04-PC).

**Order (user 2026-12-01):** F1 → DetailCraft 0.12.1 merge (report-only first) → item 14 → F2 → F3. Item 13 option B stays
after the fast track. The fast-track rules and decisions (N1–N13, detailing only, no new connection checks) are in
HANDOVER, "NEXT — FAST TRACK". The 2026-11-29 decisions are in
`D:\Manafe3-pending\field-test-TEST-WH-30x45\DECISIONS-2026-11-29.md` (outside the repo, ENG04-PC only). They still apply,
except where a 2026-11-30 or 2026-12-01 decision replaces them. They go into HANDOVER in F1 (their decision 2).

## START HERE (next session)

1. Read HANDOVER, then this file.
2. **Option B was measured and rejected; the user chose option A (2026-12-01).** See "Option B result".
3. Where the build is:
   - The plan for build steps 1–7 and the Q2 lengths are approved. See "Build steps: the user's answers".
   - Done: step 1 (`00c73e10`), step 2 (`7260a1ad`), step 3 (`1dcc7c5f`), step 3b (`c7544d8d`), and steps 4 and 5 in one
     commit (user 2026-12-02). Step 6 waits for the user's approval; before it, bring the old → new marks for splitting p3.
   - The old s4 approval is VOID. The new s4 values are approved. See "s4 re-measured with the foot rule".
   - Use small steps, with tests after each one. Commit each green step.
   - Stop for the user's approval after every build step.
   - At the end of every step, run the full engine suite, the full app suite and the UI smoke test (user 2026-12-01).
   - No push or merge without the user's word.
4. **Stop rule:** report any changed value that the user has not approved (old → new) before editing an expected value.
   See "What is approved" for what is already approved.
5. Remove scratch worktrees links first. `.cc-test` holds links, and deleting through one can reach real folders. Delete
   each link with `[IO.Directory]::Delete`, then run `git worktree remove`. `devshell/vendor` had 125 files before and
   after the last clean-up.

## User decisions (2026-12-01)

1. **Floating gable-girt cleats: option B, measure first.** The top gable girt row must land on its wind column with
   clearance below the rafter; a row that falls in the rafter zone is lowered or dropped. Report old → new (girt rows,
   cleats, weights, clashes) before building it. **If B turns out large, fall back to option A:** PL8x100x302, NOT
   DESIGNED, check NOT EVALUATED. **RESULT (user 2026-12-01): option A**, by this rule. The 4 floating cleats on
   building 1 become PL8x100x302, NOT DESIGNED, check NOT EVALUATED, and the drawing notes say that the long cleat is
   flexible and not designed. The 25 mm girt clearance is NOT adopted: it is a proposal only.
2. **Field-test test: changed as recommended.** The host check becomes "the cleat's foot touches the steel it is attached
   to", worked out from geometry and independently of `host_id`, instead of "the nearest centreline". The flange-brace
   count goes from 68 to 128.
3. **The 24 strut cleats become PL12 and move 2 mm, together.**
4. **The IFC fix is part of F1.** The plate-to-member link in IFC must use the standard IfcRelAggregates /
   IfcElementAssembly relation, so other programs read it. Add a round-trip test with a negative control, and a
   MANAFE3-CHANGES row (upstream files).
5. **The 4 eave-strut cleats on post-and-beam end walls: no host until item 14.** They stay loose, are listed in Problems
   and read NOT EVALUATED.
6. **The assembly mark changes are accepted**, because the marks split where the attached plates differ.
7. **The item 13 note is part of F1** ("roof rod position open (item 13) - holes may move"):
   - It covers the 8 rafters on frames 1, 2, 4 and 5 of each fixture building.
   - It goes in one Problems entry per rafter, on the first GA sheet, and in a notes section below the BOM and in its CSV.
     The BOM columns stay the same.
   - It goes on the assembly mark, not the web part mark: web mark b2 also covers frame 3, which has no roof rods.
   - Other Problems entries: one for all the missing clips, and one per building for unlinked cleats.
   - All of these stay out of the geometry-error list (`built.problems`) that existing tests check.
8. **Open item 22** (HANDOVER), "a cleat with no supporting steel can read DESIGNED", is fixed in F1: **no host → NOT
   EVALUATED, never DESIGNED.**

Also decided earlier for F1 (2026-11-29):
- `host_id` comes from the engine only; the browser never guesses a host.
- A cleat or cap plate with no link (an old file) → a Problems entry "cleat not linked to host".
- The missing wind-column top clip PL10x150 + 2 × M16 → a NOT MODELLED Problems entry.
- The app uses the engine's cleat profile, not a fixed PL8x100.
- A NOT DRAWN list on the sheet index or the first GA sheet, and in Problems.
- Attach hook only: the weld rows stay in step 7 (now F2).

## What is approved, and what is not

| Change | Status |
|---|---|
| Attach the plates, PL12 + 2 mm, the IFC fix, the item 13 note, `host_id` | Approved |
| The common tables below (stage s3): weights, part marks, PL12 positions | Accepted (decision 3); still valid |
| The s3 tables: assembly marks, assemblies, loose cleats and what is attached | **No longer valid:** they count cleats with no steel at the foot as attached. Use the re-measured values below |
| Anything option B changes: girt rows, cleats, weights, marks, hashes, design results | **Rejected, not used** (user 2026-12-01) |
| The option A tables (stage s4) | **APPROVAL VOID (user 2026-12-01):** 26 of the attached cleats have no steel at the foot. Kept as a record only |
| The re-measured s4 values ("s4 re-measured with the foot rule") | **Approved** (user 2026-12-01). Any different result goes back to the user first |
| Build step 1: both app fixtures | **Approved and committed** (`00c73e10`). Hashes: building1 `1ea65d4a…`, apex result `ccf118d1…` |
| Build step 2: building1's fixture | **Approved and committed** (`7260a1ad`): `1ea65d4a…` → `61b5939f…`. Apex result unchanged |
| Build step 3: the test expectations and the other values in its record | **Approved** (user 2026-12-01) |
| Build steps 4 + 5: the new post-and-beam fixture `building1-post-beam.json` | **Approved and committed** (`bee01c38`; user 2026-12-02). Hash `7becd30a…` (`7becd30a5ee6e8f27a392f42e3efab161da7d6ed13b60dfb73fcc058cebbadb9`) |
| Final fixture hashes | building1 `61b5939f…`, apex result `ccf118d1…`, post-and-beam `7becd30a…`. Report any further change |
| Any other expected value | Not approved: report it first |

## Findings

Measured in the scratch copy unless marked.
1. **Floating cleats that pass (item 22).** On building 1 at default sizes, the gable row at z 6250 is 86.2 mm above its
   quarter-span wind columns (6163.8), in front of the end-frame rafter's web. CL171, 173, 194 and 196 read DESIGNED at
   U 0.141. Extended to 302 mm (option A), the same check still says DESIGNED (0.301), and that is not a real check of the
   longer cleat. Loads: `building1-sized.json`; `building_cleats`, before the flange-brace forces.
   - At TEST-WH-30x45's dimensions with default sizes (its real inputs are not in hand), 4 cleats float as well.
   - `building1-sized` and `building1-apex` have none. Their column top is 6268.4, **only 18.4 mm above the row**, so
     option B's clearance may change these two as well.
2. **PL12 drawn as PL8.** The engine makes 24 strut cleats PL12x100 (lines RA1, RA5, RA10, RB1, RB5 and RB10 at frames 1,
   2, 4 and 5). `cleatMember` in `peb-building.js` draws all 196 as PL8x100. The engine also places every cleat as if it
   were 8 mm thick: 5 mm from the web centre of a 2 mm purlin. A PL12 there cuts 2 mm into the purlin web: 36 more clashes
   on each fixture building. With the offset at web t / 2 + cleat t / 2, the counts return to today's.
3. **IFC import drops attached plates.** The export writes them: each assembly is an IfcElementAssembly, with its parts in
   an IfcRelAggregates. `ifc-import.js` (`m3Parts`) treats every part in a built-up assembly as that member's own web or
   flange and skips it. Building 1 loses 202 plates (708 → 506 parts), 404 holes (2088 → 1684) and 270 kg
   (21,427.97 → 21,157.93). These are stage s4 (option A) values.
4. **Post-and-beam end walls.** There is no main-frame column at such an end wall. The scratch version first looked for
   `F1-CA` there and caused 17 false test failures and errors. With hosts on the posts and end rafters, every `host_id`
   exists. At the end walls, the 4 eave-strut cleats are at z 6000, 423.7 mm above the corner posts (5576.3). The nearest
   member is the end rafter, but it is NOT confirmed that there is steel there to weld to (decision 5: no host).
5. **The checks choose their own host.** `joints.py` (`_host`) takes the nearest member. Except for floating or
   post-and-beam cleats, it agrees with `host_id` on all 5 buildings tried. For option A's 4 cleats it still picks the wind
   column, and for the 4 post-and-beam eave-strut cleats it picks the end rafter.

## Old → new

**These tables (stages s1–s4) were measured before the foot rule.** Their weights and part marks still hold. Their assembly
marks, assemblies, attached cleats, cleat hosts and cleat check counts do not. Use "s4 re-measured with the foot rule".

Stages: **s0** today; **s1** plates attached; **s2** + PL12 (no move); **s3** + the 2 mm move; **s4** + option A's long
cleats. "Building 1" is `fixtures/manafe3/building1.json`; "apex" is `building1-apex-result.json`. Weights are from the
app's parts. Assembly weights are in kg per assembly.

### Totals

| | B1 s0 | B1 s1 | B1 s2 | **B1 s3** | B1 s4 (A only) | Apex s0 | Apex s1 | Apex s2 | **Apex s3 = s4** |
|---|---|---|---|---|---|---|---|---|---|
| Parts | 708 | 708 | 708 | **708** | 708 | 736 | 736 | 736 | **736** |
| Part marks | 51 | 51 | 52 | **52** | 53 | 49 | 49 | 50 | **50** |
| Assembly marks | 43 | 47 | 49 | **49** | 53 | 40 | 44 | 46 | **46** |
| Assemblies | 636 | 434 | 434 | **434** | 434 | 654 | 452 | 452 | **452** |
| Built-up marks (NOT DRAWN) | 6 | 13 | 15 | **15** | 19 | 6 | 13 | 15 | **15** |
| Loose cleats + cap plates | 202 | 0 | 0 | **0** | 0 | 202 | 0 | 0 | **0** |
| Total kg | 21,411.342 | 21,411.342 | 21,424.907 | **21,424.907** | 21,427.971 | 16,956.239 | 16,956.239 | 16,969.804 | **16,969.804** |
| Clashes, total / shown | 404 / 4 | 404 / 4 | 440 / 40 | **404 / 4** | 404 / 4 | 524 / 14 | 524 / 14 | 560 / 50 | **524 / 14** |

- **s3 is the common part:** it does not depend on decision 1. It attaches all 202 plates, so on building 1 the 4
  floating cleats hang on their wind columns. That is a measuring stage, not a solution.
- The clash groups are the same in s0 and s4. Shown: building 1 has 4 × cap plate × flange brace (item 18). Apex has
  12 × cap plate × flange brace and 2 × cap plate × gable girt. F1 neither adds nor fixes any of them.

### Part marks

| | s0 | **s3 (common)** | s4 (option A only) |
|---|---|---|---|
| B1 PL8x100x180 | p1 ×6, p2 ×190 | p1 ×6, p2 ×166 | p2 ×6, p3 ×162 |
| B1 PL12x100x180 (1.130 → 1.696 kg each) | — | p7 ×24 | p8 ×24 |
| B1 PL8x100x302 (1.897 kg each) | — | — | p1 ×4 |
| B1 other plates, unchanged | p3–p6; p7–p12 | p3–p6; p8–p13 | p4–p7; p9–p14 |
| Apex PL8x100x180 | p1 ×6, p2 ×190 | p1 ×6, p2 ×166 | as s3 |
| Apex PL12x100x180 | — | p14 ×24 | as s3 |

In s4, old p4 and p5 (cut wind-column flanges) have the same listed sizes. Their new numbers, p5 and p6, are worked out
from the order.

### Assembly marks, building 1

| s0 | **s3 (common)** | s4 (option A only) |
|---|---|---|
| C1 ×2 (223.0) WF2, WL2 | C1 WF2, C2 WL2 (234.0 each) | the same |
| C2 ×2 (203.2) WF1, WL3 | C3 WF1, C5 WL3 (214.2 each, 9 parts) | 213.1 each, 8 parts |
| C3 ×2 (203.2) WF3, WL1 | C4 WF3, C6 WL1 (214.2 each, 9 parts) | 213.1 each, 8 parts |
| C4 ×10 (493.1) columns | C7 ×6 frames 2–4 (498.7); C8 F1-CB, C9 F1-CA, C10 F5-CA, C11 F5-CB (503.2 each) | the same |
| C5 ×2 jambs | C12 ×2 | the same |
| B1 ×10 (581.0) rafter piece s2 | B1 ×2 frame 3 (590.0); B2 ×8 frames 1, 2, 4, 5 (591.1) | B1 F1-RB, B2 F1-RA, B3 F5-RA, B4 F5-RB (593.0 each); B5 ×2 frame 3 (590.0); B6 ×4 frames 2, 4 (591.1) |
| B2 ×10 (207.2) rafter piece s1 | **B3 ×8 frames 1, 2, 4, 5 (210.0)**; B4 ×2 frame 3 (209.5) | B7 ×8 (210.0); B8 ×2 (209.5) |
| B3–B23 (eave struts, header, purlins, girts) | B5–B25 (numbers change, pieces do not) | B9–B29 |
| P1 ×6, P2 ×190 (cleats), P3 ×6 (cap plates) | gone (attached) | gone |

### Assembly marks, apex (s4 = s3)

| s0 | **s3 (common)** |
|---|---|
| C1 ×2 (221.5) | C1 WF2, C2 WL2 (232.4 each) |
| C2 ×2 (206.7) | C3 WF1, C5 WL3 (217.6 each) |
| C3 ×2 (206.7) | C4 WF3, C6 WL1 (217.6 each) |
| C4 ×10 (299.1) | C7 ×6 frames 2–4 (304.7); C8 F1-CB, C9 F1-CA, C10 F5-CA, C11 F5-CB (309.3 each) |
| B1 ×10 (421.9) piece s2 | B1 ×8 frames 1, 2, 4, 5 (432.0); B2 ×2 frame 3 (430.9) |
| B2 ×10 (120.4) piece s1 | **B3 ×8 frames 1, 2, 4, 5 (123.2)**; B4 ×2 frame 3 (122.7) |
| B3–B20 | B5–B22 (numbers change, pieces do not) |
| P1 ×6, P2 ×190, P3 ×6 | gone (attached) |

**Item 13 note:** it goes on the assembly mark of the rafter's s1 piece at frames 1, 2, 4 and 5. In s3 that mark is **B3
on both buildings**; in s4 building 1 it is B7, the number in the plan the user answered. Find it from the rafter, never
from a fixed mark number, because the marks can be renumbered.

### Fixtures

- **Both:** `host_id` on 196 cleats and 6 cap plates. The 24 PL12 cleats change `start` and `end` (2 mm). Example, CL6:
  start y / z 1185.074 / 6118.508 → 1187.064 / 6118.707; end 1167.162 / 6297.614 → 1169.152 / 6297.813. No other key
  changes.
- **Option A only, `building1.json`:** CL171, 173, 194 and 196:
  - start and base x: −125 → −3 (first end), 24125 → 24003 (last end);
  - height (the cleat's length) 180 → 302, and hole `up` 45 / 155 → 167 / 277, so the holes do not move in space;
  - the host label changes from wind column to rafter A / B, with `host_id` F1-RA, F1-RB, F5-RA and F5-RB.
- **Hashes (`test_app_fixtures`), old:** `building1.json` `7a20a069…`, apex `8dbde6f4…`. The scratch s4 engine gave
  `49f017af…` and `a11f4b5d…`. **They are not the final values.** The apex hash changes again if the final fields differ.

### Other expected values

- **`test_joints`, cleat host roles:** rafter 100 → 104 and wind column 30 → 26, for **option A only**. The counts were
  measured separately; the test has not been run with the checks on `host_id`. Option B's counts are not known.
- **Cleat check, default-size building 1 (item 22):** today 196 DESIGNED. Under option A it should become 192 DESIGNED +
  4 NOT EVALUATED; this status change is not built. Option B: to be measured.
- **Field-test test:** flange braces 68 → 128 (the old number fails today too).
- **App tests:** no expected value changed in stage s4 (with the IFC trial).

## Test results so far (scratch copy, stage s4)

- **Engine:** all 44 files have a result, and only the 2 hash tests in `test_app_fixtures.py` fail. This was NOT one full
  run:
  - The first batch ran 39 files. 10 had failures or errors, and 29 passed.
  - After the post-and-beam fix, those 10 and the 5 files not yet run were run one at a time.
  - The 29 files that passed were not rerun after that fix.
  - The checks did not use `host_id` yet.
- **App:** 22 of 22 files passed with nothing skipped (upstream's main test: 12,997). This does not include the field-test
  test, and it includes the IFC trial. three.js must be in the copy's `devshell/vendor`, or the 3D checks are skipped
  without failing. `devshell/test.mjs --only` needs an exact file name; a partial name runs nothing.
- **Field-test test (before its changes):** 10 failures today → 5. Two are the NOT DRAWN checks (not built), two are the
  nearest-centreline rule (decision 2, option A's cleats) and one is the old brace count.
- **IFC trial (building 1, s4):** 708 of 708 parts, 202 of 202 host links, and 53 assemblies made up the same way. Both
  IFC test files passed unchanged. **It is not the approved design** (see the IFC section below).
- **Not built:** the Problems entries, NOT DRAWN, the item 13 note, the NOT EVALUATED status, reading the link back from a
  saved file, copying and deleting, the build-cache key, and the checks on `host_id`.
- **Not run at stage s4:** marks and clashes on post-and-beam walls or TEST-WH-30x45 (option B was measured later, below); the UI smoke test; a full engine run
  of the final code.

## Option B result (measured 2026-12-01): REJECTED, option A chosen

**User decision (2026-12-01): option A**, by the "large" fallback rule. Nothing from option B is built.

**Rule used (user):** "large" = any member size change, or any U moving more than 0.05, or girts outside the gables
affected. Then option A.

**Why it was rejected.** Lowering and dropping the row both break the rule on all three cases:

| Limit | Lower | Drop |
|---|---|---|
| A U moves more than 0.05 | Yes: GF5 / GL5 on all three; cleats too on building 1 | Yes: cleats with brace forces, on all three |
| A member size changes | Yes: the sizer's girt goes from Z225x65x20x1.5 to Z200x65x20x1.5, on all three | Yes, the same |
| Girts outside the gables are affected | Yes, through the sizer: one profile serves the gable and side-wall girts (HANDOVER open item 25) | Yes, the same |

In Check, nothing outside the gables changes: no geometry, cleat or U. Only automatic `P…` ids move (208–224 members,
where the number of flange braces changes). No item present both before and after changes status. The wind columns stay
at 300x6 / 150x8.

**Old → lower / drop.** The weights are from the app's parts.

| | building1 | building1-apex | building1-sized |
|---|---|---|---|
| Top row z, mm | 6250 → 6060 / 5000 | 6250 → 6165 / 5000 | as apex |
| Overhang past the quarter column, mm | 500 → 2400 / row removed | 500 → 1350 / row removed | as apex |
| Sheeting above the top row at the ridge, mm | 950 → 1140 / 2200 | 950 → 1035 / 2200 | as apex |
| Gable girt pieces; holes | 36 → 36 / 32; 352 → 352 / 320 | the same | the same |
| Cleats, total (gable) | 196 (46) → 196 (46) / 190 (40) | the same | the same |
| Floating cleats | 4 → 0 / 0 | 0 → 0 / 0 | 0 → 0 / 0 |
| Wind-column flange braces | 28 → 36 / 24 | 36 → 36 / 24 | 36 → 36 / 24 |
| Gable girts, kg | 1413.0 → 1455.5 / 1253.9 | 1413.2 → 1432.2 / 1254.1 | as apex |
| Total, kg | 21,411.3 → 21,469.2 / 21,237.8 | 16,956.2 → 16,975.3 / 16,767.4 | 16,870.1 → 16,889.2 / 16,681.3 |
| Part / assembly marks | 51/43 → 51/43 / 49/41 | 49/40 → 49/40 / 47/38 | 47/39 → 47/39 / 45/37 |
| Clashes, total (shown) | 404 (4) → 424 (4) / 394 (4) | 524 (14) → 506 (4) / 476 (4) | 480 (14) → 462 (4) / 432 (4) |
| GF5 / GL5, U | 0.727 → 0.503 / removed | 0.727 → 0.578 / removed | as apex |
| GF4 / GL4, U | 0.614 → 0.568 / 0.614 | 0.624 → 0.602 / 0.624 | as apex |
| Largest wind-column U change | +0.006 / +0.010 | 0 / +0.010 | 0 / +0.015 |
| Largest cleat U change, with brace forces | 0.108 / 0.087 | 0.047 / 0.086 | 0.047 / 0.090 |
| Cleats moving more than 0.05, with brace forces | 18 / 8 | 0 / 16 | 0 / 16 |
| Girt the sizer picks (Z…x65x20x1.5) | 225 → 200 / 200 | the same | the same |

**Conditions:** V 45 m/s, exposure C and a through-fastened roof for every case. Building 1's own request has no roof
type, so this one was added for the design runs. The lower row uses the proposed 25 mm, rounded down to 5 mm. A row less
than 300 mm above the next one (the engine's minimum girt spacing) would be dropped, but none of the three is.

**The lower U values do not show that option B is safer.** They come partly from the longer overhang and partly from how
the check counts the sheeting width (HANDOVER open item 23). *Correction:* the first option B report said that lowering
the row raises the real load at the ridge. That assumed the sheeting has no support at the rafter. If it is fixed to the
end-wall rafter (the usual PEB practice, from the user; VERIFIED False), the true width at the ridge is (7200 − 5000) / 2 =
1100 mm for any height of the top row above the 5000 row. With the row dropped, row 4 would carry 1725 mm at the ridge
against the 1250 mm counted.

**The 25 mm clearance: a proposal only, NOT ADOPTED, VERIFIED False.** It copied N7, which is for flange braces. The trial
rule was: row z ≤ column top − 12.5 − 25 − 64. The 64 mm is the girt's inner flange (65 − 2/2, from the web centre); it
points up at the first end wall and down at the last. With the clearance measured from the cleat alone (with an assumed
6 mm cleat weld), the rows would be at 6110 and 6215, and all three cases would have 2 cap plate × gable girt clashes.

**Where the 12.5 mm comes from.** The cap plate slopes with the roof, and so does the column's cut top:
- The plate's underside meets the column-top point on the column's centreline. At a quarter column it falls 0.1 mm per mm
  across the flange (which runs along Y), towards the eave.
- On the eave side, at the tip of the 150 mm flange, the underside is 0.1 × 75 = **7.5 mm** below the column-top point. An
  assumed 5 mm fillet there ends at about 7.5 + 5 = **12.5 mm**. The small effect of the slope on the fillet leg is ignored.
- The plate's own lowest edge (190 mm wide) is 9.5 mm below the column-top point.
- A flat plate needs only the 5 mm weld. That is the ridge column, where the slope is 0: 5 mm is right there and on any
  column's centreline. The gable girt crosses the full flange width, so at a quarter column it meets the low tip.
- **The cap weld is neither modelled nor sized.** Its 5 mm leg and its place on the flange's outer face are my assumptions
  (VERIFIED False). With no weld, the limit is 9.5 mm.
- On apex and sized (column top 6268.354), the zero-clearance limit is 6268.354 − 12.5 − 64 = **6191.9** with that weld and
  6268.354 − 9.5 − 64 = **6194.9** without it. The row is at 6250, so it conflicts either way (HANDOVER open item 24).

**What was checked, and what was not:**
- **Control:** with the switch off, the geometry is identical to the real engine on all 5 cases (these three,
  post-and-beam, and TEST-WH-30x45's dimensions at default sizes). Those last two had geometry, weights and clashes only,
  with no design runs. Lowering or dropping leaves them no floating gable cleats.
- **Sizing:** only the cold-formed and end-wall steps, from each case's current frames. The full Size action was not run.
  No frame U changed in Check.
- **Tests:** in the fast engine set, 8 tests fail if the row is lowered and 13 if it is dropped. These are failing tests,
  not a full list of changed values. The slow engine tests and the app tests were not run on either option, and the
  asserts were not wrapped to record every changed value.
- All of these numbers are this software's own output, not an independent check. NOT FOR ISSUE.

**Evidence** (outside the repo, ENG04-PC): `D:\Manafe3-pending\fast-track-f1\option-b\` has the scratch patch
(`option-b-scratch.patch`, not for merging), the scripts, `design-old-new.txt` and `results\`. The scratch worktree is
removed.

## Option B: what to measure (done; kept as the brief, result above)

**The rule (user):** the top gable girt row lands on its wind column with clearance below the rafter; a row that falls in
the rafter zone is lowered or dropped.

**Where:** `gable_girts` in `engine/peb/endwall.py` (rows, `top_gap`, `reach`, supports) and `gable_cleats` in
`engine/peb/building.py`. A gable row's height is one value for the whole end wall, while the columns have different tops.
On building 1 at default sizes the row at z 6250 is above the quarter-span columns (6163.8) but below the ridge column
(6763.8).

**For the user to decide; do not assume:**
- **The clearance.** No value was given. Propose one, with its source or VERIFIED False. Measure it from the whole cleat
  (its thickness, the 5 mm offset and the weld), not from the girt line.
- **Lower or drop.** Give both results where both are possible, with when each would apply.
- **What "large" means** for falling back to A. No limit was given: report the numbers with a recommendation, and let the
  user choose.

**Watch for:**
- **A longer row.** Above the eave, a row ends where the roof comes down to it (`reach`). By that formula, a row at about
  z 6110 on building 1 would run from y 4100 to 19900, not 5500 to 18500. The girt would then overhang its end columns
  (y 6000 and 18000) by about 1900 mm, not 500 mm. This is arithmetic only, not a run, and 6110 is only an example.
- **A dropped row** leaves the sheeting above the last row with no girt: report that height at the ridge. It also
  changes the wind columns' girt loads and their flange braces (`wind_column_braces` counts down from the top row).
- **`building1-sized` and `building1-apex`** clear their columns by only 18.4 mm at the row (cleat thickness and offset
  not included). A clearance may move their row too, and then design values change.
- **Post-and-beam end walls.** At default sizes the same row sits above the quarter posts (WF2, WF4, WL2 and WL4).
  Item 14 will change these walls.

**Report old → new:**
- for building 1 (`building1.json`), `building1-sized`, `building1-apex`, the post-and-beam variant, and TEST-WH-30x45's
  dimensions (measured locally, inputs never in git);
- the girt rows (height, end to end, overhang past the last column, unsupported sheeting), and the girts, laps and holes;
- the cleats (number, host, position), the flange braces, part and assembly marks, weights, and clashes (nothing hidden);
- the girt, wind-column and cleat checks, every engine and app expected value that changes, and the fixtures. Wrap the
  asserts in the failing tests so that each one is recorded and the test carries on, because a normal test stops at its
  first failure;
- a control run with today's geometry, which must show no changes;
- a clear recommendation: B, or the fallback to A.

## Build steps: the user's answers (2026-12-01)

Steps 1–7, as sent to the user, are approved: 1 engine hosts and PL12; 2 the long cleats; 3 the checks; 4 the app's
attached plates; 5 IFC; 6 drawings, BOM and Problems; 7 fixtures, records and the full tests. Details are in "F1 plan".
- **Q1, the s4 values: the approval is VOID** (user 2026-12-01). They counted 26 cleats with no steel at the foot as attached.
  The breakdown below is kept as a record: its weights and part marks still hold, but its assembly marks do not. The new
  values are in the next section and are approved (user 2026-12-01).
- **Q2:** the long-cleat rule applies to main-frame end walls where the foot meets the rafter web. The length is worked out
  from the geometry. **Longer than 302 mm → no host, NOT EVALUATED, and a Problems entry "long cleat needs a detail".**
  **The lengths below are approved and the 302 mm cap stays** (user 2026-12-01). **Build step 2, by design:** 300 mm frame
  flanges (spans 36–60 m) and Z225 / Z250 girts give 326–352 mm, so those cleats get no host and the "needs a detail"
  entry. The real detail is F2 work.
- **Q3:** the 4 floating gable cleats on post-and-beam walls keep their standard length until item 14: no host, loose,
  listed in Problems, NOT EVALUATED.
- **Q4:** the long cleats get `designed: false` and `note`.
- **Q5:** F1 also adds an NC comment and an IFC property saying NOT DESIGNED. `app/nc1.js` is in the F1 scope. The property
  is never the link.
- **Q6:** GF5 / GL5 keep their U. Add a note, with the row names from the model, that the result depends on unchecked
  supports and that the load into the rafter web is NOT EVALUATED. **In step 3 (user 2026-12-01), those girt check records
  carry:** "result depends on unchecked long-cleat supports; load into the rafter web NOT EVALUATED". U does not change.
- **Added to build step 3 (user 2026-12-01):** flange-brace and weld results that use a NOT EVALUATED cleat must not show
  DESIGNED or a U for that path, with a test that fails if they do.
- **Q7:** before step 5, check whether the IFC schema we export can mark attached plates with a standard IfcPlate
  PredefinedType. (The user recalls WEB_PLATE, FLANGE_PLATE and STIFFENER_PLATE in IFC 4.3: from memory, VERIFIED False.)
  Use it if possible; otherwise use a marker that only identifies the plates. Report which before step 5.
  **Checked 2026-12-02 (before step 5):** the app exports **IFC4** (`app/ifc.js`, FILE_SCHEMA). IFC4's IfcPlateTypeEnum has
  only CURTAIN_PANEL, SHEET, USERDEFINED and NOTDEFINED. WEB_PLATE, FLANGE_PLATE and STIFFENER_PLATE (with BASE_PLATE,
  COVER_PLATE, GUSSET_PLATE and SPLICE_PLATE) are in IFC4X3_ADD2 only. Two independent sources agree: ifcopenshell 0.8.5's
  schemas and the app's own schema tables (`lib/ifc/schema-ifc4.js`, `schema-ifc4x3.js`). So no standard IFC4 value marks a
  web, flange or stiffener plate: by Q7, step 5 uses a marker that only identifies the plates (the link stays
  IfcRelAggregates).
- **Q8:** the 4 tight last-end cleats on apex and sized (2 per building) stay DESIGNED. F1 adds a Problems entry:
  "cap-plate weld may not fit (4.35 mm < 5 mm), see item 24".
- **Added to build step 6 (user 2026-12-01): the loose cleats with no host** (P1, P2 and any others) must show on the **BOM,
  CSV, GA and NC** as **"NOT ATTACHED - needs detail (item 28)"**, so nobody reads them as normal loose shipping parts. **Test:
  it must fail if a cleat with no host appears in the BOM without that flag.**
  *To settle in step 6:* loose and attached cleats can share a part mark. On building1, part mark p3 (PL8x100x180, 162
  pieces) has 20 loose and 142 attached cleats, and an NC file is made per part mark. A flag on the whole mark would also
  cover attached cleats, and no flag would miss the loose ones. Splitting the mark would change the approved part marks,
  so it would be a stop-rule change. **The user's preference (2026-12-01): split the mark.** Loose, no-host cleats get their
  own part mark and NC file, flagged "NOT ATTACHED - needs detail (item 28)". Not approved yet: before step 6, bring the
  old → new marks for the split to the user with the other step 6 options.
- **Added to build step 6 (user 2026-12-02): the Design panel and Design Check count NOT EVALUATED cleats.** Every NOT
  EVALUATED cleat must be counted and shown as NOT EVALUATED. Today building1's Check reads "0 not evaluated" while 30
  cleats are NOT EVALUATED. **Test: it must fail if the two counts differ.**

**Q1 (a), weight of building 1** (one plate = 7.85e-6 kg/mm³ × its size):

| Change | Arithmetic | kg |
|---|---|---|
| Today (s0) | | 21,411.342 |
| Attaching the plates; the 2 mm move | no plate changes size | 0 |
| 24 strut cleats, PL8 → PL12 (decision 3) | 24 × 4 × 100 × 180 × 7.85e-6 | +13.565 |
| 4 long cleats, 180 → 302 mm | 4 × 8 × 100 × 122 × 7.85e-6 | +3.065 |
| **s4** | +16.629 in total | **21,427.971** |

No other profile or weight changes in the app's lists from s0 to s4.

**Q1 (b), assembly marks: 43 − 3 + 13 = 53.** Three go: P1, P2 and P3 (202 loose cleats and cap plates, now attached).
Splits add 13:

| Old | New marks in s4 | Added |
|---|---|---|
| C1 | C1 WF2; C2 WL2 | +1 |
| C2 | C3 WF1; C5 WL3 | +1 |
| C3 | C4 WF3; C6 WL1 | +1 |
| C4 | C7 ×6 (frames 2–4); C8 F1-CB; C9 F1-CA; C10 F5-CA; C11 F5-CB | +4 |
| B1 (s2 pieces) | B1 F1-RB; B2 F1-RA; B3 F5-RA; B4 F5-RB; B5 ×2 (frame 3); B6 ×4 (frames 2, 4) | +5 |
| B2 (s1 pieces) | B7 ×8 (frames 1, 2, 4, 5); B8 ×2 (frame 3) | +1 |

- **7 of the 13 come from a 10 mm offset between the two end walls.** The cleats are 5 mm below the girt row at the first
  wall and 5 mm above it at the last, so pieces that a 180° plan turn would match get different marks (C1/C2, C3/C5,
  C4/C6, C8/C10, C9/C11, B1/B3, B2/B4). Test: the real marking code on a scratch copy of the app prototype, with the
  last wall's gable cleats moved down 10 mm, gives **46 marks**. Control: moving both walls' cleats gives 53. This is only
  a test, not a possible fix: the moved cleats no longer fit their girts.
- **The other 6:** gable cleats on the end columns, left and right hand (+2); long cleats on the end-frame rafters, left
  and right hand (+2); frame 3 has PL8 cleats where frames 1, 2, 4 and 5 have PL12 (B1 and B2, +2).
- **Part marks: 51 + 2 = 53** (PL12x100x180 and PL8x100x302). By prefix: b 23, br 12, c 4, p 14.
- **The two 53s are a coincidence:** the assemblies are 19 built-up + 34 other marks, and the 34 do not change in number.

**Q2 lengths** (H = girt depth, bf = the frame's flange width, tw = the rafter web where the cleat meets it):
L = (H − 20) + bf / 2 − tw / 2.

| Case (default frame sizes) | Cleats | Z200 | Z225 | Z250 |
|---|---|---|---|---|
| Building 1 | CL171, 173, 194, 196 | 302 | **327** | **352** |
| TEST-WH-30x45 dimensions | CL303, 304, 341, 342 | 302 | **327** | **352** |

- With Z200, all 8 feet are on the flat of the rafter web (tw 6, piece 2), between the flanges. The length is exactly
  180 + 122 = 302, so it is not over the limit. TEST-WH-30x45's real inputs are not in hand; they could change this.
- **The limit is close.** From the engine's default sizes, at building 1's eave, slope and bays with Z200 girts: spans of
  24 and 30 m give 302. Spans of 36, 42, 48 and 60 m have a 300 mm flange and give 326–327: no host. Spans of 12, 18 and
  20 m have no floating gable cleats. On the default frame, Z225 (the profile the sizer picks, item 25) gives 327: after
  Size, if the frame keeps its 250 mm flange and its cleats still float, they get no host.

All of these lengths are this software's own geometry. **Evidence:** `D:\Manafe3-pending\fast-track-f1\q1-marks\` for the
marks test, and the stage results (`f1out-s0…s4-b1.json`) for the weights. The length scripts were not kept.

## s4 re-measured with the foot rule (2026-12-01) — APPROVED (user 2026-12-01)

**User decision (2026-12-01):** a cleat with no steel at its whole foot gets no host, stays loose, is listed in Problems and
reads NOT EVALUATED. The only exception is the 4 long cleats on building1: they get a host, but still read NOT EVALUATED.
"Old s4" below is the void version. **Sized was never in the old approval:** its old column was measured now, with the old
hosts.

| Old s4 → new s4 | building1 | building1-apex | building1-sized |
|---|---|---|---|
| Cleat hosts: rafter / column / wind column / none | 104 / 66 / 26 / 0 → **104 / 40 / 26 / 26** | 100 / 66 / 30 / 0 → **100 / 40 / 30 / 26** | 100 / 66 / 30 / 0 → **100 / 40 / 30 / 26** |
| Cleats attached / loose | 196 / 0 → **170 / 26** | 196 / 0 → **170 / 26** | 196 / 0 → **170 / 26** |
| Cap plates attached | 6 → 6 | 6 → 6 | 6 → 6 |
| NOT EVALUATED cleats | 4 → **30** (26 + 4 long) | 0 → **26** | 0 → **26** |
| DESIGNED, before the brace forces | 192 → **166** | 196 → **170** | 196 → **170** |
| DESIGNED / FAILS, with the brace forces | 192 / 0 → **166 / 0** | 186 / 10 → **160 / 10** | 186 / 10 → **160 / 10** |
| Part marks | 53 → 53 | 50 → 50 | 48 → 48 |
| Assembly marks (built-up / others) | 53 (19 / 34) → **51** (15 / 36) | 46 (15 / 31) → **44** (11 / 33) | 45 (15 / 30) → **43** (11 / 32) |
| Assemblies | 434 → **460** | 452 → **478** | 436 → **462** |
| Total, kg | 21,427.971 → 21,427.971 | 16,969.804 → 16,969.804 | 16,883.671 → 16,883.671 |
| Clashes, total (shown) | 404 (4) → 404 (4) | 524 (14) → 524 (14) | 480 (14) → 480 (14) |

The old NOT EVALUATED and DESIGNED counts are what option A was expected to give; they were never run.

**Why the assembly marks change (old s4 → new s4):**
- **−4:** C7–C11 become one mark, **C7 × 10**. The corner gable cleats, which made the four end columns differ, are loose now.
  On building1 a column weighs 497.6 kg with 7 parts (its eave-strut cleat is loose too); on apex and sized, 303.6 kg.
- **+2:** P1 × 6 (interior-frame eave-strut cleats, 4 holes) and P2 × 20 (4 end eave-strut + 16 corner cleats, 2 holes) are
  listed again as loose pieces. P3, the cap plates, stays gone.
- **No other mark's make-up changes**, and the wind-column and rafter marks keep their numbers. Building1 from today:
  43 − 1 (P3) + 9 (splits: C1–C3 +3, B1 +5, B2 +1) = 51.
- Open item 26's test now gives 51 → 46 (apex 44 → 41, sized 43 → 40).

**Checks.** The engine's own cleat checks were run in memory with every cleat's host taken from `host_id`, as build step 3
will do (V 45 m/s, exposure C, through-fastened roof). A long cleat gets no host in the check. Against today's
nearest-member checks, only the 30 / 26 / 26 cleats change: DESIGNED → NOT EVALUATED, with no U. No other cleat's status, U or
weld size changes (PL8 5 mm, or 6 mm with brace forces; PL12 10 mm), and neither do the flange-brace records or the
sag-rod and ridge-tie counts.

**Controls:**
- With the void s4's hosts, the same scripts reproduce the old totals for building1 and apex, and the recorded built-up marks.
- Without using `host_id` for the distance, each attached foot was measured against the solids of the assembly it is in:
  **26 were in the air under the old hosts (on each building), and none are under the new ones.** None is in the wrong
  assembly.

**Limits:** the geometry is the committed step 1 engine plus a scratch version of the long cleats. The marks, weights and
clashes come from the app prototype, not the final step 4 code. Step 2 and step 3 must give the same values, or the
differences come back to the user. Post-and-beam walls and TEST-WH-30x45's dimensions were counted for feet only; their s4
values were not measured. The UI smoke test was not run on the prototype. All numbers are this software's own output. **Evidence:**
`D:\Manafe3-pending\fast-track-f1\s4-foot-rule\`.

**Build step 1 record (`00c73e10`):** the engine sets `host_id` (foot rule), and the 24 PL12 cleats move 2 mm. Before the
fixtures were updated, the full engine suite (slow tests included) gave 319 passed and 2 failed, both fixture hashes. After
the update, all 11 tests in the fixture and host test files pass, but the full engine suite was not run again (the full run
at the end of step 2 covers it). **UI smoke test on the step 1 code: passed, exit 0** (run at `38819eb0`, which differs from
`00c73e10` only in the two docs): 636 members; Clashes 432, or 4 of 432 when ticked; Design… Check in 141 s; no exception and
no empty panel. The app suite
passes on the new fixtures (22 of 22 files; upstream 12,997). None of the 28 app values compared per fixture (marks,
weights, lists, clashes) changed. Only the two hashes changed: building1 `7a20a069…` → `1ea65d4a…`, apex result `8dbde6f4…` →
`ccf118d1…`.

**Build step 2 record (`7260a1ad`):** CL171, CL173, CL194 and CL196 on building1 are 302 mm long, with their feet on the rafter
web (hosts F1-RA, F1-RB, F5-RA and F5-RB), `designed` false and a note. The outer ends and holes do not move in space.
- **Approved by the user (2026-12-01):** building1's hash `1ea65d4a…` → `61b5939f…` (only those 4 cleats differ), and the
  interim app values: part marks 51 → 52, assembly marks 43 → 44, 21,411.342 → 21,414.407 kg. Step 4 brings them to the s4 values.
- **Over 302 mm:** no host, and the geometry stays as it was. The cleat's `note` gives the length and says it needs a detail
  (Z225 327 mm, Z250 352, 36 m span 327, 60 m span 326). Step 6 can use it for the Problems entry.
- **Also changed: `engine/analysis/secondary_weight.py`,** which was not in this plan's file list (disclosed and approved). Gable
  cleats stay out of the frames' dead load whatever their host label. Otherwise roof steel on every frame would go from 0.07165
  to 0.07178 kPa. The dead load is exactly as before.
- **Tests:** the full engine suite (slow tests included) gave 330 passed and 0 failed on an exact copy of the working tree with
  the new fixture. The app suite passed 22 of 22 files before the fixture update, on that copy, and in the working tree after
  the update. After the update, the 20 fixture and host tests also passed. The UI smoke test passed (exit 0) on the step 2 code. 17 of 18 deliberate faults
  were caught; the other one changes no result.
- **Between steps 2 and 3** the 4 long cleats read DESIGNED (U 0.141 → 0.301). That is not a real check, so **nothing is
  pushed or merged before step 3 is done (user 2026-12-01).**
- **Evidence:** `D:\Manafe3-pending\fast-track-f1\step2\`.

**Build step 3 record (`1dcc7c5f`, 2026-12-01; values approved by the user).** The checks take a cleat's host from `host_id`, never the
nearest member (`joints.py`, `cleats.py`). A cleat with no host and a long cleat read NOT EVALUATED, with the reason and no U
or weld size. All values: V 45, exposure C, through-fastened roof.

| Old → new | building1 | apex and sized (each) | post-and-beam |
|---|---|---|---|
| Cleats DESIGNED, before brace forces | 196 → **166** | 196 → **170** | 196 → **166** |
| Cleats DESIGNED / FAILS, with brace forces | 196 / 0 → **166 / 0** | 186 / 10 → **160 / 10** | 196 / 0 → **166 / 0** |
| Cleats NOT EVALUATED | 0 → **30** | 0 → **26** | 0 → **30** |
| PL8 cleats in the weld group | 172 → **142** | 172 → **146** | 172 → **142** |
| Cleats whose U changes with brace forces | 78 → **74** | 94 → **90** / 84 → **80** | 62 → **58** |
| PL8 weld load before brace forces, N/mm | 478.43 → **385.83** | 475.73 → **385.97** / 473.20 → **385.97** | 485.64 → **385.83** |
| PL8 weld leg, before / with brace forces, mm | 5 / 6, **unchanged** | 5 / 6, **unchanged** | 5 / 6, **unchanged** |

- **Never use the 386 value to reduce a weld (user 2026-12-01).** On building1, the PL8 weld load fell from 478.43 to 385.83
  N/mm ONLY because the governing eave-strut cleats are now NOT EVALUATED. When F2 details them (HANDOVER item 28), the
  demand returns to about 478. The leg was checked on all four buildings: the group's leg and every evaluated cleat's are
  unchanged. Every old value above the new maximum belongs to an eave-strut cleat.
- **GF5 / GL5** carry "result depends on unchecked long-cleat supports; load into the rafter web NOT EVALUATED" in their check
  records. In Design it is a flag with the row's name, on the 4 girt pieces and the 2 calc sheets. U stays at 0.7268. The
  unconfirmed items go from 20 to 22 (building1, AISC Check). In the Design panel it shows in that list and in the row's tooltip.
- **Flange braces:** a brace whose cleat is NOT EVALUATED (for any reason) reads NOT EVALUATED with no U. It takes no force and
  counts as no brace for its group or neighbours. On the four buildings no brace uses such a cleat, so no result changed.
- **Flange-to-web welds:** each member's bearing thickness is now its thinnest evaluated cleat's. Before, every member used the
  first cleat in the list, CL1, which has no host. It is 8 mm either way, so no U or size changed. If a member has purlin, girt
  or flange-brace loads but no evaluated cleat, its weld is NOT EVALUATED. On building1, F1-RA, F1-RB, F5-RA and F5-RB go from
  DESIGNED to "PARTIAL - cleat load NOT EVALUATED" (26 DESIGNED → 22 + 4): the long cleats' load is not in their weld result.
- **Tests:** `test_cleat_checks.py` has 16 new tests. Existing expectations changed as approved:
  - `test_joints`: column / rafter / wind-column hosts 66/100/30 → 40/104/26. Each cleat joint needs at least 1 purlin, girt or strut
    (the old check was 2 members, host included).
  - `test_cleats`: 196 → 170 + 26 NOT EVALUATED; panel-force control 190 + 6 → 174 + 22; the U ≤ 1 check covers only
    evaluated cleats; the missing-data test goes from 6 to 32 NOT EVALUATED.
  - `test_stability_braces`: 186/10 → 160/10 + 26; zero-slip control 196 → 170 + 26; AISI J3.3 notes 28 → 24 (CL2, 4, 57 and 59
    have no host).
  - **The CL2 reaction and panel-force checks use a test-only host; the real cleats have no host, item 28.** The comments and
    assert messages say so. CL2's hand values and the 6 panel-force cleats are unchanged.
- **Runs:**
  - Full engine suite, slow tests included: 346 passed, 0 failed, on a copy with those expectations. The test-only-host messages
    were added later: the 85 tests in the affected files then passed in the working tree.
  - App suite: 22 of 22 files, upstream 12,997 passed.
  - UI smoke test: passed (exit 0), 636 members, Clashes 432 (4 when ticked), Design Check in 103 s.
  - Deliberate faults: 26 of 26 caught.
- **Evidence:** `D:\Manafe3-pending\fast-track-f1\step3\`. All numbers are this software's own output, not independently verified.

**Build step 3b record (2026-12-01; asked for by the user).** Every member check row resting on a cleat with no host carries
"result depends on cleats with no host (NOT ATTACHED, item 28)" in its check record (`cfs_checks.py`). In Design it is a flag
with the row's name, on each piece and calc sheet. The rows come from the model: a row gets the note if a cleat at one of its
supports has no `host_id`, or its host is not in the model. **No U changes**, and nothing else in the cold-formed records,
their Design rows or calc sheets changes (every field compared, 7 layouts; V 45, exposure C, through-fastened roof).

| Layout | Check rows with the note, old → new | Pieces with the flag, old → new | Rows |
|---|---|---|---|
| building1 | 0 → **16** | 0 → **40** | 8 eave-strut spans (U 0.51–0.60), GF1–4 / GL1–4 (0.614) |
| apex and sized (each) | 0 → **16** | 0 → **40** | the same rows (0.51–0.60, 0.624) |
| post-and-beam | 0 → **18** | 0 → **71** | 8 eave-strut spans (0.51–0.60), GA1–4 / GB1–4 (0.59–0.66), GF5 / GL5 (0.727) |
| post-and-beam first wall only | 0 → **21** | 0 → **89** | the 8 spans, GA1–4 / GB1–4, GF5, GL1–4 |
| TEST-WH dimensions, default sizes | 0 → **24** | 0 → **72** | 12 eave-strut spans (0.87–1.127), GF1–6 / GL1–6 (0.640) |
| 36 m span | 0 → **20** | 0 → **72** | 8 eave-strut spans (0.52–0.74), RA1 / RB1 (0.669), GF1–5 / GL1–5 (0.60–0.65) |

- **Calc sheets:** one per row in the table. **building1's unconfirmed items in an AISC Check go from 22 to 38** (one per row,
  checked through the API). Its 309 result rows, 285 unverified rows, 0 not evaluated and largest ratio (0.7268) are unchanged.
  Distinct cold-formed flags elsewhere: apex and sized 9 → 25, post-and-beam 9 → 27, first wall only 10 → 31, TEST-WH
  dimensions 11 → 35, 36 m span 9 → 29.
- **Both notes can apply to one row.** GF5 / GL5 on building1 have hosts, so they keep only the long-cleat note. At a
  post-and-beam wall and at 36 m, their row gets only the no-host note.
- **Not from this step:** the TEST-WH dimensions' end eave-strut spans already had U 1.127.
- **Guard test:** it runs the real frame and wind-column checks with and without the flange braces whose cleat is NOT EVALUATED
  (for any reason) or missing. If a restraint changes (flange points, knee, ridge, or a wind column's bracing), a check counted
  such a brace, and the test fails. The frame checks run on made-up forces. It passes on all 7 layouts above; none has such a brace. Its negative control
  removes cleats under a column, wind-column, ridge and rafter brace, and the guard names exactly those members.
- **Limits:** this is a test on those layouts, not a change to the checks. They still do not read the cleats, so another
  layout could count such a brace. The guard does not cover the eave-transfer, wind-column-top or kink checks.
- **Tests:** 15 new tests (31 in `test_cleat_checks.py`). Step 3's GF5 / GL5 test now looks only at the long-cleat note: "rows with any note"
  would go from 2 to 18 (GF5 / GL5 + the 16 rows above). Its U values did not change. No other existing test changed.
- **Runs, all on the 3b working tree:**
  - Full engine suite, slow tests included: 361 passed, 0 failed.
  - App suite: 22 of 22 files, upstream 12,997 passed.
  - UI smoke test: passed (exit 0), 636 members, Clashes 432 (4 when ticked), Design Check in 102 s.
  - Deliberate faults: 17 of 17 caught, 3 of which blind the guard.
- **Evidence:** `D:\Manafe3-pending\fast-track-f1\step3b\`. All numbers are this software's own output, not independently verified.

**Build steps 4 and 5 record (2026-12-02; one commit, so no commit is red — user).** Step 4 alone broke the IFC round trip
(import read every part of a built-up assembly as the member's own plate: 708 → 532 parts, 21,427.97 → 21,187.32 kg, 2,088 →
1,748 holes). The user chose to do step 5's import in the same commit.
- **Step 4, the app's attached plates.** A generated cleat or cap plate carries `m3weldTo`, the app id of the engine's
  `host_id` (`app/manafe3/peb-building.js`); no host_id → no link. `app/model.js` keeps it on add, update, save / open and
  undo (`null` clears it). `app/build.js` + `app/manafe3/attach.js` attach the plate to the main part of the host piece
  that holds its foot (a cleat: the foot's middle and both edges within 1 mm of the host's steel; a cap plate: the middle of
  one face), with the host's version in the 0.11 cache key. Otherwise the plate is loose with a Problems entry (host deleted,
  or the foot not on the host). `app/clipboard.js`: a copy is welded to the copy of its host, or has no link. Cleats take the
  engine's profile (PL8 / PL12).
- **Values, old (the step 2 / 3 app) → new; all equal to the approved s4 table:**

| | building1 | apex | sized |
|---|---|---|---|
| Part / assembly marks | 52 / 44 → **53 / 51** | 49 / 40 → **50 / 44** | 47 / 39 → **48 / 43** |
| Assemblies | 636 → **460** | 654 → **478** | 638 → **462** |
| Total, kg | 21,414.407 → **21,427.971** | 16,956.239 → **16,969.804** | 16,870.106 → **16,883.671** |
| Clashes (shown) | 404 (4) → 404 (4) | 524 (14) → 524 (14) | 480 (14) → 480 (14) |
| Cleats attached / loose; cap plates attached | 0 / 196; 0 → **170 / 26; 6** | 0 / 196; 0 → **170 / 26; 6** | 0 / 196; 0 → **170 / 26; 6** |
| Problems | 0 → 0 | 0 → 0 | 0 → 0 |

- Every built-up, cleat and cap-plate assembly (mark, count, weight, parts, segments), the shown clash groups and the cleat
  part marks are identical to the s4 prototype's listing. Each of the 170 attached cleats is in the piece the engine names
  (host_id and the engine's own segment lengths); the 26 loose ones are those with no host_id; every attached foot is on its
  host's steel. (Sized: measured on the engine's output; there is no sized result fixture.)
- **Step 5, IFC.** The link is IfcRelAggregates (the export already put attached plates in their host's assembly). Each
  attached plate also carries `Manafe3_AttachedPlate { Role }`, which only says what it is (cleat / cap_plate): by Q7, IFC4 has
  no standard plate type for it. Import brings a marked plate back as a plate welded to the member rebuilt from the assembly
  that holds it, and keeps unmarked parts as the member's own plates, as before.
- **New fixture** `fixtures/manafe3/building1-post-beam.json` (building1's request with both end walls post-and-beam; 166 + 10
  attached, 30 loose), with an engine test that it matches the engine and a negative control.
- **Tests:** `tests/bin/test-manafe3-attach.mjs` (43) and `test-manafe3-attach-ifc.mjs` (20). Round trips of building1, apex
  and post-and-beam give back every attached plate on the same host piece (176 each) and every no-host cleat loose with no
  link (26 / 26 / 30). The relation read directly from the file text (no Manafe3 property) holds exactly the 176 plates. An
  IFC exported before F1 imports exactly as before: today's writer, with the links removed and every cleat PL8x100, gives the
  same bytes as the app at `c7544d8d`, and today's importer gives the old importer's whole state and report on all three
  (checked once; the test keeps the old importer's member hashes). Negative controls: plates out of the relation, and the
  marker removed, both make the round trip fail.
- **Runs (this working tree):**
  - Full engine suite, slow tests included: 363 passed, 0 failed (361 + the 2 new fixture tests).
  - App suite: 24 of 24 files, upstream 12,997 passed.
  - UI smoke test: passed (exit 0), 636 members, Clashes 432 (4 when ticked), Design Check in 143 s, 322 rows. As in 3b except
    the BOM tab's text (2,837 → 3,586 characters: the attached plates now list in their assemblies).
  - Deliberate faults: 16 of 16 caught (cache key, foot check, cap-plate rule, main part, profile, links, paste, open, clear,
    export marker, import marker, wrong host, role).
- **Not done here (step 6):** a Problems entry and the NOT ATTACHED flag for the cleats with no host. A host-gone link is not
  exported (the plate is loose then, and comes back loose with no link). Only built-up hosts are restored on import (every
  engine host is built-up).
- **Evidence:** `D:\Manafe3-pending\fast-track-f1\step4\`. All numbers are this software's own output, not independently verified.

**Step 6 options (2026-12-02): PROPOSED, NOT APPROVED, nothing built.** Measured on `bee01c38` with a scratch copy of the
app (`D:\Manafe3-pending\fast-track-f1\step6\`). "Not attached" = a member with role cleat or cap plate whose part is not
attached after the build.
- **p3 split** (a not-attached plate never shares a part mark with attached ones). Part marks: building1 53 → 54 (p3 ×162 →
  p3 ×142 + p4 ×20 NOT ATTACHED; p2 ×6 is all loose and keeps its number; p4–p14 → p5–p15). Apex 50 → 51 (p2 ×166 → p2 ×146
  + p3 ×20; p1 ×6 all loose; p3–p14 → p4–p15). Sized 48 → 49 (as apex; p3–p13 → p4–p14). Post-and-beam 63 → 64 (p2 ×166 →
  p2 ×142 + p3 ×24; p1 ×6 all loose; p3–p19 → p4–p20). Assembly marks unchanged in number (51 / 44 / 43 / 55); on
  post-and-beam B1 and B2 swap numbers (the same pieces). Weights unchanged. BOM part table 55 → 56, 52 → 53, 50 → 51, 65 → 66
  lines.
- **NOT ATTACHED, general:** 26 / 26 / 26 / 30 plates on the four layouts (all for no host_id). Open questions: a loose plate
  loses its role on IFC re-import (only attached plates carry the marker); a pre-F1 IFC file has no roles.
- **Problems entries (outside `built.problems`), old → new:** 0 → 12 / 12 / 12 / 11 (NOT ATTACHED 1 per building; long
  cleats 1 / 0 / 0 / 0; Q8 0 / 1 / 1 / 0; NOT DRAWN 1 each, listing 15 / 11 / 11 / 17 built-up marks; item 13 8 each; missing
  clips 1 each, for 6 / 6 / 6 / 10 wind-column tops). `built.problems` stays 0.
- **Item 13 marks:** building1 B7 ×8, apex B3 ×8, sized B3 ×8, post-and-beam B3 ×4 (the end rafters) + B5 ×4 (F2, F4). (Corrected 2026-12-02: the options sent to the user had B3 and B5
  the other way round; the marks and counts were right.) No
  other piece shares these marks.
- **Q8 cleats:** Cleat GL6250 at WL1 and WL3 on apex and on sized. Measured 4.31 mm (shortest distance, cleat corner to cap
  plate) against the approved text's 4.35 mm (item 24, coordinate arithmetic). None on building1 or post-and-beam.
- **Design Check:** today it runs no cleat checks, so its "not evaluated" count cannot include cleats.

**Build step 6 record (2026-12-02; the user's answers 1–8, and the approvals of the step 5 marker values, the FAILS rows and
the unverified-rows increase, the same day).**
- **Done as answered:** the p3 split (54 / 51 / 49 / 64 part marks); NOT ATTACHED for every generated cleat or cap plate whose
  part is not attached (no host, host deleted, foot off, link lost through IFC), in the BOM row ("type" text; the assembly
  row's main part) and a notes line, the CSV, the NC file (comment) and the first GA sheet, with one Problems entry per
  building; the plate-link problems moved out of `built.problems` into the Manafe3 Problems source (old → new on building1
  with F2-RA deleted: built.problems 10 → 0, the Manafe3 source 0 → 10); NOT DESIGNED (NC comment and IFC `Design`
  property) on the long cleats and the cap plates (building1 4 + 6); Q8 with the value measured at build (4.31 mm) and the
  method; item 13 on the end rafters too; the long-cleat note; NOT DRAWN; the missing clips; one Design row per NOT
  EVALUATED cleat (no ratio).
- **Values, old → new** (all as approved): part marks 53 → 54, 50 → 51, 48 → 49, 63 → 64; Problems entries (Manafe3 source)
  0 → 12, 12, 12, 11; `built.problems` 0 → 0; BOM part table 55 → 56, 52 → 53, 50 → 51, 65 → 66 lines; BOM notes 0 → 4, 3, 3,
  4 lines. Design Check (V 45, exposure C, through-fastened, AISC): rows 309 → 339 (building1), 322 → 348 (apex), 306 → 332
  (sized), 285 → 315 (post-and-beam); not evaluated 0 → 30 / 26 / 26 / 30; largest ratio unchanged. **Also changed, not in the
  approved list:** the cleat rows are not verified results, so the summary's unverified rows go up by the same 30 / 26 / 26
  / 30 (approved by the user 2026-12-02). UI smoke building: Design rows 322 → 352.
- **Approved (user 2026-12-02): the step 5 marker values** (answer 2: reported before editing). `Manafe3_AttachedPlate` →
  `Manafe3_Plate`, on every generated cleat and cap plate: marker sets 176 → 202 on building1 (cleat roles 170 → 196, cap
  plates 6 → 6), apex 176 → 202, post-and-beam 176 → 206; plus `Design` NOT DESIGNED on 10 / 6 / 10. Two checks in
  `test-manafe3-attach-ifc.mjs` were edited after the approval (the marker count, and the negative control's set name), and
  a check per fixture was added: [sets, cleat, cap_plate, NOT DESIGNED] = [202, 196, 6, 10], [202, 196, 6, 6], [206, 196, 10, 10].
- **Approved (user 2026-12-02): the FAILS rows** (answer 8: measured first, then approved as measured). With the flange-brace forces:

| | building1 | apex | sized | post-and-beam |
|---|---|---|---|---|
| Design rows, today → + NOT EVALUATED + FAILS cleats | 309 → 339 | 322 → 358 | 306 → 342 | 285 → 315 |
| Not evaluated | 0 → 30 | 0 → 26 | 0 → 26 | 0 → 30 |
| FAILS rows | 0 → 0 | 0 → **10** | 0 → **10** | 0 → 0 |
| Largest ratio | 0.7268 → 0.7268 | 0.8783 → **1.0431** | 0.8965 → **1.0639** | 0.7268 → 0.7268 |

  The 10 FAILS on apex and sized: CL8 / CL63 (RA1 / RB1), CL12, 14, 67, 69 (RA2 / RB2) and CL127, 129, 147, 149 (GA4 / GB4),
  all weld metal (6 mm both sides) with the flange-brace force; apex U 1.0431 / 1.0101 / 1.0020, sized 1.0639 / 1.0369 /
  1.0183. Coded as measured (`design_run.cleat_fail_rows`: the cleat checks with the flange-brace forces, as step 3): the row's
  ratio is the cleat's governing U, and it carries the fix option the cleat checks already give, e.g. "weld metal (6 mm both
  sides, no directional increase) (U 1.043): a PL10 cleat (J2.2b max 8 mm) → U 0.782 at 8 mm" (apex CL8; sized CL8 → U 0.798),
  shown in the Design panel (the row's tooltip and the note on click). No resize (N11). The coded rows were measured again on
  all four buildings: rows, not evaluated, FAILS rows and largest ratio exactly as the table. The FAILS rows are not verified
  results either, so the unverified rows go up by 10 more on apex and sized (Claude's derivation from the counts: apex 298 →
  334, sized 282 → 318, building1 285 → 315, post-and-beam 253 → 283 with both kinds of row; the new values measured, the old
  ones derived). Open item 32 (HANDOVER) holds the candidate fix (PL10 with an 8 mm fillet), the user's decision later, not F1.
- **Correction:** the step 6 options put post-and-beam's item 13 marks the wrong way round. B3 ×4 is the end rafters and
  B5 ×4 is F2 / F4. The marks and counts were right.
- **Tests:** `test-manafe3-f1-outputs.mjs` (51), `engine/tests/test_design_cleat_rows.py` (7, five slow; fails if the Design
  rows and the cleat checks' NOT EVALUATED cleats differ, or if the FAILS rows, their U, fix option, rows, not-evaluated count
  or largest ratio differ from the approved values on apex and sized; negative controls for both); `test-manafe3-attach.mjs` updated for
  answers 1 and 3 (54 / 51 marks; link problems on the parts); `test_design_run.py` building1 check: cleat rows are not
  model members, and 30 of them. The pre-F1 IFC check now removes the roles too (today's writer marks every generated plate):
  the bytes are again the same as the app at `c7544d8d`'s.
- **Runs (the step 6 commit):** full engine suite, slow tests included: 370 passed, 0 failed (363 + 7 new; 2,196 s;
  `test_check_building_1` 222 → 393 s, the Design Check now runs the building analysis and the flange-brace cleat checks). App
  suite: 25 of 25 files (upstream 12,997 passed; `test-manafe3-attach-ifc` 23). UI smoke test: passed (exit 0), 636 members,
  Clashes 432 (4 when ticked), Design Check 125 → 157 s, 352 rows (no FAILS cleat on that building). Deliberate faults: 15 of
  15 caught (app) and 6 of 6 (engine: 3 on the NOT EVALUATED rows, 3 on the FAILS rows); files restored.
- **Evidence:** `D:\Manafe3-pending\fast-track-f1\step6\`. All numbers are this software's own output, not independently verified.

## F1 plan (option A; build steps 1–7 approved, with the answers above): about 3–4 sessions (Claude's estimate, not a commitment)

1. **Engine.**
   - **`host_id` on every cleat and cap plate, set by construction:** frame lines → `F{n}-C{side}` / `F{n}-R{side}`; end
     walls → the wind column, or the corner column at a frame wall. At a post-and-beam wall: the end rafter for purlins,
     the corner post for side girts where the post reaches them, the post for gable girts, and no host for the end
     eave-strut cleats (decision 5). **These are only candidates:** with the foot rule, every eave-strut cleat, the corner gable
     cleats at frame walls and the post-and-beam end side girts have no host (HANDOVER items 22 and 28).
   - A host must exist AND have steel at the cleat's foot; otherwise there is no host.
   - The cleat offset is web t / 2 + cleat t / 2 (C sections: B / 2 + cleat t / 2).
   - The floating cleats follow decision 1.
   - Files: `engine/peb/secondary.py`, `building.py`, `endwall.py`, plus `engine/api.py` if a response model needs it.
2. **Checks (item 22).** `engine/connections/joints.py` takes the host from `host_id`, never the nearest member. In
   `cleats.py`, no host → NOT EVALUATED with the reason, and option A's long cleat (if used) → NOT EVALUATED. Check the
   other users of a cleat's host too (`stability_braces.py`, `welds.py`).
3. **App.**
   - `app/manafe3/peb-building.js`: the engine's cleat profile, and engine id → member id for the link (`m3weldTo`).
   - `app/model.js`: keep the link through add, save and open.
   - `app/build.js`: attach to the web of the piece that covers the plate's foot, with the host's version in the 0.11
     cache key.
   - `app/clipboard.js`: link a copied cleat to the copied host, or clear the link when the host was not copied.
   - If the host is deleted, the cleat is unlinked and listed in Problems.
   - Check rotate, mirror, undo and Edit building too.
4. **IFC:** `app/ifc.js`, `app/ifc-import.js` (next section).
5. **Reporting:** NOT DRAWN, the Problems entries and the item 13 note. Files: `app/drawings.js`, `app/drawings-ui.js`,
   `app/report-panel-ui.js`, `app/detailcraft.js`; `app/marks.js` and `app/export-ui.js` for the BOM notes and CSV. The
   cleats with no host are flagged "NOT ATTACHED - needs detail (item 28)" on the BOM, CSV, GA and NC (`app/nc1.js`), with
   the test described in "Build steps: the user's answers". (This is build step 6.)
6. **Records:** the approved fixtures and expected values, the 2026-11-29 decisions in HANDOVER, and open item 22 closed.
   Each changed upstream file gets a MANAFE3-CHANGES row and a "Manafe3 (changed file …)" comment.

### IFC (decision 4)

- **The link must be the standard one:** the plate and its member's parts are in the same IfcElementAssembly through
  IfcRelAggregates. The export already writes this. A custom property must NOT be the link.
- **The trial did not do this:** it stored the host's id in a custom property set, `Manafe3_Welded`. It shows only that
  the plates and links can come back. Do not copy its link.
- **Import:** take the host from the relation: the assembly that contains the plate, then the member it rebuilds (the
  `Manafe3_BuiltUp` set on that assembly).
- **Still to design:** how the import tells an attached plate from the member's own web and flanges, which it must not
  import twice. A marker may classify a part, but it must not carry the link. Files exported before F1 must import as
  they do today: their built-up assemblies can also hold attached plates, such as a base plate.
- **Tests:**
  - **Round trip on building 1 and apex:** parts, weight, holes, the host of every plate, and the make-up of the
    assemblies. Also run it at post-and-beam walls, where some cleats are loose.
  - **Read the relation directly:** follow the IfcRelAggregates in the exported file without any Manafe3 property. Each
    attached plate must be in its host's assembly.
  - **Negative control:** take the plates out of the relation (a scratch copy of the export) → the test must fail.
  - **An old file:** one exported before F1 imports as it does today.
- A MANAFE3-CHANGES row for `app/ifc.js` and for `app/ifc-import.js`.

### Tests

- **Hand checks:** one cleat of each host type; the 2 mm move (position and both hole lines); the weights (24 × 0.565 kg =
  13.56 kg for PL12, plus option A's or B's own change); frame and post-and-beam end walls; and the top gable row by
  decision 1.
- **The field-test test:** goes into `tests/bin/test-manafe3-assemblies.mjs` with decision 2's changes. Braces and rods
  must stay loose.
- **App behaviour:** undo, save and open, an old file ("cleat not linked to host"), a copy with and without the host,
  deleting the host, cached = uncached after moving a host, and the Problems, NOT DRAWN, NOT ATTACHED and item 13 text.
- **Negative controls; each must make a test fail:** a wrong host; PL12 without the 2 mm move; a floating cleat that reads
  DESIGNED; the host's version missing from the cache key; IFC plates left out of the relation; and a cleat with no host in
  the BOM without the NOT ATTACHED flag.
- **At the end of every build step:** the full engine suite as one run (`uv run python tools/run-tests-by-file.py`), the full app suite
  (`npm test`), and the UI smoke test with the app and engine running. Report the totals.

## Where the evidence is

Outside the repo, on ENG04-PC: `D:\Manafe3-pending\fast-track-f1\` holds the scratch prototype (`f1-prototype.patch`,
**not for merging as it is**), the measuring scripts, the results for each stage (JSON, and `f1diff.txt` with every mark
change) and the test logs. The patch applies to `252478b8`. Its changes are switched on by environment variables:
`F1_HOST`, `F1_OFF`, `F1_TOP` (option A), `F1_ATTACH` and `F1_PROF`. Its IFC part has no switch. It was never meant as F1
code: it uses the custom IFC link, gives the 4 post-and-beam eave-strut cleats a host (against decision 5), keeps
nearest-member hosts in the checks, and ignores the build cache.

Every number here is this software's own output, measured on 2026-11-30 / 2026-12-01. None is an independent check. The
VERIFIED flags do not change.
