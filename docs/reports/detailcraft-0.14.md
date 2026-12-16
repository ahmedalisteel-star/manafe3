# DetailCraft 0.13.0 / 0.14.0 / 0.14.2 vs 0.12.1 — what touches Manafe3 (REPORT ONLY, 2026-12-16)

Tags fetched from upstream (github.com/getcadcraft/detailcraft): `detailcraft-v0.13.0` (6 Dec 2026), `detailcraft-v0.14.0`
(11 Dec), `detailcraft-v0.14.2` (13 Dec, the latest; upstream `main` is the same release line). Our last upstream merge is
0.12.1 (`6e1edcab`, the merge base with `f2-batch2`). **Nothing merged, no code changed.** Licence unchanged (Apache-2.0;
`LICENSE`, `NOTICE`, `TRADEMARKS.md` not touched upstream).

Method: `git diff detailcraft-v0.12.1 detailcraft-v0.14.2` per file and the commit messages; a dry-run merge
`git merge-tree --write-tree HEAD detailcraft-v0.14.2` into `f2-batch2` at `6fbac57f` (writes no files, moves no branch).
Upstream 0.12.1 -> 0.14.2: 5 232 files (+1 307 592 / -26 572), almost all other CadCraft apps, help and language files; in
`app/` 2 139 files, of which 61 top-level `app/*.js` (+3 112 / -732).

## 1. What changed upstream that matters to the connection drawings

| Change | What it does | Where | Touches Manafe3 |
|---|---|---|---|
| **Plate drawings with an outline (FX.852)** | A plate with its own outline gets its own part sheet: the true shape, corners numbered, corner positions chained along the bottom and up the side, a point table (X, Y, edge radius), hole positions, cut-outs, a section with t | `shop.js` (+106) | **Yes, F3 item 8** (single-part sheets for shaped webs and flanges): may give the tapered web / cut flange part sheets almost for free. Our shaped plates (`SPL`, `m3spl`) must feed `part.outline` |
| **Built-up main plates face on (FX.852)** | In an assembly view, a plate that is the main part of a built-up member is drawn with its face to the front, its true corners, the web depth at each end and the overall height; the flange's mark sits on the flange | `drawings.js` `assemblyGeometry` / `assemblySheet` (+68) | **Yes, F3 item 3 / 4 and note #12** (draw the tapered web, both depths, not its bounding box). Conflicts with our F1 / F2 preview hooks in the same functions (1 hunk) |
| **Column stiffeners at an end plate (MW.502)** | The upstream end plate connection can add stiffeners in the column in line with the beam flanges (pair / one side, t, width, clip 20, weld 6) | `connections.js` (+109) | Overlaps our engine knee stiffeners only in idea: ours come from the engine (`parts.py`), upstream's are for its own rolled-section end plate. Keep ours; no conflict |
| Skewed end plates (FX.1100) | An end plate on a column face the beam meets at an angle: the beam is cut on the plate's plane | `connections.js` | Not used by PEB knees (our knee is engine geometry) |
| Connection templates | A connection's settings kept as a named template for many joints | `connections.js`, `conn-props-ui.js` | No (could help item 14 later) |
| EN 1993-1-8 checks (0.13 FX.745) | Typed forces and an EN check block on end plates, shear tabs, gussets, base plates | `connections.js`, `analysis*.js` | Cross-check only, like the 0.11 weld checks; the Analysis tab still skips PEB members |
| **NC1 (DSTV) fidelity (#7)** | Round HSS with holes refused (was NaN); the reader takes real-file forms; import says what it dropped | `nc1.js` (+112) | Yes: our NC hooks (NOT DESIGNED / FIELD WELD headers, shaped plate contour + note) sit in the same file: 3 conflict hunks |
| Marks (FX.852, FX.745) | A shaped main part keeps its own canonical ways of lying; guard rails `hr` and ladders `ld` get their own prefixes | `marks.js` (+53) | Yes: next to our shaped-plate signature and today's rounding fix: 3 conflict hunks |
| IFC B-spline ends (#8), IFC import | Unclamped curves end where the curve ends; more import forms | `ifc.js`, `ifc-import.js` | Our IFC writer hooks (brep for shaped plates, flags): 4 + 1 hunks |
| Model / view / app | 0.14 model changes (+270 in `model.js`), view cube, viewports, Esc stops slow work, assistant tools to edit connections and members | `model.js`, `view3d.js`, `detailcraft.js`, `agents.js` | Our hooks: 5 + 1 + 4 hunks; assistants stay off PEB members (N2) |

Upstream's `app/help/whats-new.md` at 0.14.2 still describes 0.12.1 (with a short "In the 0.14 lab build" list); the table
above comes from the code and the commit messages.

## 2. Conflicts (dry run into `f2-batch2`)

247 conflicted paths: **227 help / language files** (taken from upstream and re-branded, as in 0.10 / 0.11 / 0.12.1),
`devshell/index.html` (upstream's + our app-bar mark), `tests/bin/test-detailcraft.mjs`, and **12 code files, 31 hunks**:

| File | Hunks | File | Hunks |
|---|---|---|---|
| `app/build.js` | 5 | `app/model.js` | 5 |
| `app/ifc.js` | 4 | `app/detailcraft.js` | 4 |
| `app/marks.js` | 3 | `app/nc1.js` | 3 |
| `app/analysis-ui.js` | 2 | `app/drawings.js` | 1 |
| `app/view3d.js` | 1 | `app/clipboard.js` | 1 |
| `app/member-props-ui.js` | 1 | `app/ifc-import.js` | 1 |

Size: like the 0.11 merge (11 code conflicts) and the 0.12.1 merge (12): about one session, then the full suites and the
browser check.

## 3. Recommendation (Claude's; the user decides)

Merge 0.14.2 on a trial branch (`upstream-merge-0142` from `fast-track` after batch 2 is in it) **before F3**: FX.852
already draws a built-up member's web face on with both end depths and gives shaped plates their own part sheets with a
point table, which is a large part of F3 items 3, 4, 8 and note #12. Building F3 on 0.12.1 first would mean writing those
pieces and then resolving them against upstream's in the same functions (`assemblySheet`, `assemblyGeometry`).

Same rules as before: report first (this file), no merge until the user approves; re-brand (`node tools/manafe3-rebrand.mjs`),
full engine (uncached) + app suites, UI smoke, the user's browser check, `docs/pre-merge-checklist.md`.

## Not closed by this report

- Upstream's own suite at 0.14.2 was not run here (old -> new test numbers come with the trial merge).
- Whether FX.852's face-on drawing takes our `SPL` tapered web as it is, or needs `part.outline` set from it: to try on
  the trial branch.
