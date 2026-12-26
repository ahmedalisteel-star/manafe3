# DetailCraft 0.12.1 vs 0.11.0 — what touches Manafe3 (REPORT ONLY, 2026-12-02)

Tags `detailcraft-v0.12.0` (upstream `9bc491c8`, 30 Nov 2026) and `detailcraft-v0.12.1` (`6e1edcab`, 30 Nov 2026), fetched
from `upstream` (github.com/getcadcraft/detailcraft); **nothing merged, no code changed.** Our last upstream merge is 0.11.0
(`d8a427e6`, the merge base of `fast-track` and of `main` with 0.12.1). Upstream 0.11.0 → 0.12.1: 1 746 files (+177 652 / −7 434),
almost all of it other CadCraft apps' engines, upstream test tools, help and language files. 0.12.0 → 0.12.1 alone: 98 files
(+260 / −125): in DetailCraft only help pages, the page's settings / start card and the README.

Method: `git diff detailcraft-v0.11.0 detailcraft-v0.12.1` per file; a dry-run merge `git merge-tree --write-tree --name-only
<branch> detailcraft-v0.12.1` into `fast-track` (tree `c45b0c36`) and into `main` (tree `5b15cc21`); it writes no files and moves
no branch. Upstream's own suites run at both tags in scratch worktrees (§6). One scratch probe of IFC 4.3 (§4). Evidence:
`D:\Manafe3-pending\merge-0121\`.

## 1. What 0.12.0 and 0.12.1 change upstream (DetailCraft)

Sources: [W12] `app/help/whats-new-0-12.md` (0.12.0's notes), [W121] `app/help/whats-new.md` at 0.12.1, and the code (the
upstream task ids in comments are given). Upstream's own notes do not list the four items the user named; they are in the code.

| Change | What it does | Source | Touches Manafe3 |
|---|---|---|---|
| **Elevation depth per grid** (DC.132) | An elevation shows what lies within a depth of its grid line on each side: per grid `grid.depth` (mm), a project default `state.elevDepth`, else 1 000 mm as before (50–100 000). New `app/elevdepth.js`; the GA elevation sheets (`drawings.js`), the 3D elevation cut (`view3d.js`, `winsel.js`), a depth box in the view bar and a form under Grids (`detailcraft.js`, `ui.inc`), save / open (`model.js`: `setElevDepth`, `setGridDepth`, kept by `setGrids`) | code, `app/elevdepth.js` header | Yes: our x-grid elevations (field fix 17) and F1's GA notes sit in the same lines (§2) |
| **IFC 4.3 on export** (IFC43.2) | Export IFC asks IFC4 or IFC 4.3 (`IFC4X3_ADD2`), remembering the last pick, **default 4.3**. The writer still writes IFC4; `app/ifc/export-schema.js` converts the finished text (`convert.js`, `upgrade.js`, `upgrade23.js`, `conform.js`); if conversion is refused the original is kept and the app says so. The Export-set route passes IFC4 unless asked. `ifc/api.js`: a defined type is written bare outside a SELECT (ISO 10303-21 §12.1.1.4) | code, `export-schema.js` / `export-ui.js` / `drawings-ui.js` | Yes (§4) |
| **`.detailcraft` file type** (DC.130) | Save writes `<name>.detailcraft` (was `<name>.detailcraft.json`; the same JSON inside); Open and the picker take `.detailcraft` and the older `.json`; "Save for 0.10" writes `<name> (0.10).detailcraft` | code, `detailcraft.js`, `ui.inc`; help "Save and open" | Yes (§5) |
| **4 views** (FX.306) | The "Multi-view" interface style splits the 3D area into Top / Perspective / Front / Right, one active (new `app/viewports-detailcraft.js`, hooked in `workspace-detailcraft.js`) | code header | Only through the `rhino` layout, which Manafe3 keeps disabled (no layout file; §6). Import conflicts with our `views.js` hook |
| My objects (PO.3) | Edit › More › My objects: the person's Library objects; "Place as a picture" | [W12]; `myobjects/my-objects.js`, `object-picture.js` | No (new files; one import block in `detailcraft.js`) |
| Simple layout | A first-session layout with big buttons (`simple-detailcraft` in the manifest; disabled on upstream's own page) | [W12] | Settings lists 13 styles instead of 12 (§6) |
| File › Close (FX.666) | Close = back to an empty model (asks about unsaved changes) | code; `ui.inc` | No |
| Recent files | A file the app could not open leaves Recent files (`host.js`, `ifc-import-ui.js`, `detailcraft.js`) | code | No |
| Autosave, add-ons, busy | `app-autosave.js` (+67), `addons.js` (+300), `app-busy.js`, `addon-job-worker.js`; add-on API 1.4 → 1.5 | code, [W121] | No (we change none of them) |
| DWG writer | `dwg/write.js`, `container-write.js`, `objects-write.js` (+4 −3) | code | `objects-write.js` is ours too (auto-merges) |
| **New Problems panel** | The page now loads the shell's Problems store and panel (`cc-problems`, `devshell/site/assets/js/problems.js`, `app-problems.js`, `problems-pdf.js`) | [W121] "A new version of the Problems panel"; `devshell/index.html` | Yes: today our page has no `cc-problems`, so the app's Problems sources (F1's `manafe3.f1` included) would show in the shell panel for the first time |
| 0.12.1 interface | Guided tour, menus kept on screen, tear-off toolbars, full-screen crosshair, two-stage tooltips, units asked on import, the finished PRO-cad1 layout, Settings reordered, About › Report a problem | [W121] | Only the page (`devshell/index.html`, `site.css`, `app-settings.inc`) |
| File / Edit / View first | The toolbox and the tools bar put File, Edit and View first (ORS4 menu) | `workspace-detailcraft.js`, `ui.inc` | Auto-merge / conflict in `workspace-detailcraft.js` |

## 2. Conflicts and changed files (every file in `MANAFE3-CHANGES.md` that upstream also changed)

Dry run into `fast-track`: **201 conflicted paths: 189 help / language files** (80 `app/help`, 22 `app/help/pt-BR`+`zh-Hans`,
11 shell help, 76 shell language files; taken from upstream and re-branded, as in 0.10 / 0.11) **and 12 others**. Into `main`:
200 (the same less `app/drawings.js`, whose conflict is F1's).

| File | Upstream change | Dry run (fast-track) | Hard? | Plan |
|---|---|---|---|---|
| `app/detailcraft.js` | +77 −17: elevation depth (view bar, Grids form), My objects, Close, `.detailcraft`, recent files | **4 hunks** | Medium | (1) imports: keep F1's `f1Problems` and add `elevDepthOf`. (2) `syncViewSelects`: keep our `elevationChoices` (x and y grids) and add `syncDepth()`, with `syncDepth` finding the grid on either axis (ours are `x:<label>` values). (3) `setView`: our `x:` value and upstream's `depth: elevDepthOf(state, grid)`. (4) file types: by the §5 decision. Also check the depth box's `setGridDepth('y', …)` → the grid's own axis |
| `app/drawings.js` (F1) | +6 −4: the elevation sheet's depth | **1 hunk** (imports) | Easy | both imports. Auto-merged: `elevationSheet` takes `elevDepthOf(state, grid)`; check our x-grid elevation sheets take the depth of an x grid too; F1's NOTES column untouched |
| `app/model.js` (F1) | +29 −4: `setElevDepth`, `setGridDepth`, `setGrids` keeps a depth, `readModel` reads it | **1 hunk** (imports) | Easy | both imports; F1's `m3weldTo` / `m3nd` lines auto-merge (different lines); test save / open keeps `depth` and F1's fields |
| `app/view3d.js` | +8 −4: the elevation cut uses `elevDepth()` | **2 hunks** | Medium | our x-grid normal (`elevAxis()`) with upstream's depth `dp` in both places (cut planes for winsel and the clipping planes) |
| `app/workspace-detailcraft.js` | +11 −5: 4-view hook, toolbox order | **1 hunk** (imports) | Easy | both imports; the toolbox order auto-merges |
| `devshell/index.html` | +94 −49: the page (settings, problems, add-ons, layouts) | **5 hunks** | Medium (mechanical) | upstream's page, then our marks: "Manafe3" texts (rebrand tool), the 9 layouts stay disabled (no layout files; `test-manafe3-layouts.mjs`), the new `simple-detailcraft` stays disabled; the `cc-lang` blob from upstream then re-branded. As in 0.10 / 0.11 |
| `README.md`, `android/ linux/ macos/ web/ windows/README.md` | release links | conflicts | Easy | ours; delete the platform folders again (user 2026-11-23) |
| `app/export-ui.js` (F1) | +22 −2: the IFC version question | auto-merged | Easy | check: F1's BOM CSV Notes section and our `bn()` edits kept; the IFC choice (§4) |
| `app/drawings-ui.js` | Export set passes `ifcSchema` (IFC4 by default) | auto-merged | Easy | ours is a separate line; check |
| `app/dwg/objects-write.js`, `tests/lib/dwg/objects-write.js` | +4 −3 | auto-merged | Easy | check our edit is kept |
| `devshell/render.php`, `devshell/app.json`, `devshell/site/assets/js/app-workspace.js` | page code, version | auto-merged | Easy | re-brand; check by eye |
| **F1 files unchanged upstream** | `app/build.js`, `app/marks.js`, `app/clipboard.js`, `app/ifc.js`, `app/ifc-import.js`, `app/nc1.js`, `app/report-panel-ui.js` (and every `app/manafe3/*` file) | no conflict | None | carry over as they are |

Other files of ours that upstream did not change: `analysis*.js`, `clash*.js`, `footing-stair-ui.js`, `member-props-ui.js`,
`nest.js`, `profiles.js`, `rebar.js`, `transform.js`, `tests/bin/test-detailcraft.mjs`, `app/lang/*.json` (upstream changed
them; ours are only re-branded: taken from upstream and re-branded).

**Semantic risks to test after the merge (not conflicts):** (a) elevation depth on **x grids**: upstream's view bar and its 3D
cut only know lettered (y) grids; ours show numbered (x) ones too — the depth must work on both, and a depth set on an x grid
must reach the x elevation sheet; (b) the shell Problems panel: F1's 12 entries per building (and `built.problems`) now show in
it — check the counts match the report tab, and no console error (UI smoke); (c) Save / Open with the new file type; (d) the IFC
question on export (§4).

## 3. Target: a trial branch from `fast-track` (recommended)

**Recommendation: a trial branch `upstream-merge-0121` from `fast-track`, merge 0.12.1 there, resolve, test; when green and
approved, `fast-track` moves to it (fast-forward); `fast-track` (F1 + 0.12.1) goes to `main` later in one step with
`docs/pre-merge-checklist.md`, when the user says.** As with `upstream-merge-011`, keep the branch until the user says.
- F1 is only on `fast-track`, and three of the conflicts are F1's lines (`detailcraft.js` imports, `drawings.js`, `model.js`).
  Merging into `main` first would resolve the 0.12.1 side without F1, and the same lines would conflict again when
  `fast-track` reaches `main`: two resolutions of the same files, and the second one untested by the 0.12 merge's checks.
- The F1 tests (`test-manafe3-attach*.mjs`, `test-manafe3-f1-outputs.mjs`, `test-manafe3-assemblies.mjs`) then run against
  0.12.1's code before anything reaches `main`: one tested combination.
- `main` stays as it is (0.11, no F1) until the user approves `fast-track` into `main`; a failed trial is a deleted branch.
- Against: `fast-track` grows (F1 + upstream) and its eventual merge into `main` is larger. The trial branch keeps the upstream
  merge a separate, reviewable merge commit inside it.

## 4. IFC 4.3

- **The merged app's writer still writes IFC4** (`app/ifc.js` is unchanged upstream). Export IFC then **asks IFC4 or IFC 4.3,
  default IFC 4.3** (the last pick is remembered per browser); 4.3 is upstream's converter applied to the IFC4 text. The
  Export-set route (drawings) passes IFC4 unless told otherwise.
- **Probe (scratch, 2026-12-02; today's `fast-track` app + upstream 0.12.1's `app/ifc/{convert,upgrade,upgrade23,conform,
  export-schema}.js` only, in the test mirror; `zz-ifc43-probe.mjs`, `ifc43-probe.json`):** building1 and post-and-beam
  exported as IFC4 and converted to `IFC4X3_ADD2`: converted, 0 problems. In the 4.3 file every `Manafe3_Plate` set is kept
  (202 / 206), its `Design` NOT DESIGNED (10 / 10), the `Manafe3_BuiltUp` sets (36), the IfcRelAggregates (39) and assemblies
  (36), and the IfcPlate PredefinedType stays `SHEET`. **Today's importer reads the 4.3 file exactly as the IFC4 one:** 626 /
  614 members, 176 plates linked and attached, 10 NOT DESIGNED, 26 built-up members, 54 / 51 and 64 / 55 part / assembly marks,
  no warning (report schema `IFC4X3`). The full merged app was not run (it does not exist yet).
- **Open item 30 (the marker):** the conversion does not change PredefinedType: plates stay `SHEET` in 4.3 too, so the marker
  stays necessary. Using IFC4X3's `WEB_PLATE` / `FLANGE_PLATE` / `STIFFENER_PLATE` would need our own mapping in the converted
  file (or in the writer), and the importer would read both the marker and the type. **Suggested: keep `Manafe3_Plate` as it
  is; revisit only if a receiving program needs the 4.3 type** (the user's decision; item 30 stays open).
- **Files already exported (IFC4)** open as before: nothing in the importer changes, and the probe's IFC4 round trip equals the
  committed one. Files exported after the merge as 4.3 open in Manafe3 the same way (probe). A receiving program must read IFC
  4.3 if the user keeps the default; the question can default to IFC4 for Manafe3 (a one-line change of `lastChoice()`'s
  default, or answering IFC4 once) — **the user's decision**; suggested: default IFC4 until a receiving program is confirmed to
  read 4.3.

## 5. The file extension (the user decides)

Today Manafe3 saves `<name>.detailcraft.json` (the `.detailcraft.json` format kept on purpose, HANDOVER "Rename"), file type
label "Manafe3". The JSON inside says `format: 'detailcraft'` in every option.

| Option | Save writes | Opens | For | Against |
|---|---|---|---|---|
| A. Upstream's | `.detailcraft` | `.detailcraft`, `.json` | no divergence; files open in DetailCraft | the upstream product name in every file name the user sends (TRADEMARKS: our visible name is Manafe3); a new name for existing users' habits |
| B. Keep today's | `.detailcraft.json` | `.detailcraft`, `.json` | nothing changes for the user; DetailCraft opens it | keeps "detailcraft" in the name; two lines diverge from upstream |
| C. Our own | `.manafe3` | `.manafe3`, `.detailcraft`, `.json` | our name on our files; still opens every older and DetailCraft file | DetailCraft does not offer `.manafe3` in its picker (a rename to `.json` opens it); 3 lines + the help pages diverge; OS file association none (no desktop build) |

**Recommendation: C (`.manafe3`)**, because the file name is the most visible place the product name appears and Manafe3's
files are not meant for DetailCraft; Open keeps reading `.detailcraft` and `.json`, so no file becomes unreadable. If keeping
upstream merges smallest matters more, B. Either way the `format` inside stays `detailcraft` (tests and older apps read it).

## 6. Expected test impact (old → new) and the pre-merge checklist

| Suite | Today (`fast-track`, `3c891cfd`) | Expected after the merge | Why |
|---|---|---|---|
| Engine (full, slow included) | 370 passed | **370, unchanged** | the engine does not use the app |
| App suite files | 26 of 26 | **27 of 27** (upstream's new elevdepth test) after its CRLF fix; without the fix **26 of 27** | |
| Upstream checks (`test-detailcraft.mjs` + `-live-where`) | 12 997 + 13 | **12 997 + 13 + 33** (the new `test-detailcraft-elevdepth.mjs`), if its CRLF crash is fixed (below) | upstream 0.12.1's own suite, measured |
| `test-manafe3-layouts.mjs` | 12 styles | **13 styles** (+ `simple-detailcraft`, disabled) — the expected value is an old → new edit for the user's approval | §1 |
| UI smoke | passed; Design rows 352, clashes 432 (4 shown) | pass expected; Problems: the shell panel now present (new); no other value expected to change | §2 (b) |
| F1 values (marks, weights, clashes, Problems 12 / 12 / 12 / 11, IFC 202 / 202 / 206) | as committed | **unchanged** expected (no F1 file changed upstream except imports) | §2 |

Upstream's own suites (scratch worktrees, `--offline`): 0.11.0 **12 997 + 13** passed, 2 of 2 files (equal to ours today);
0.12.1 **12 997 + 13** passed and **2 of 3 files**: the new `test-detailcraft-elevdepth.mjs` crashes on this PC's checkout
(its regex reads `view3d.js` expecting LF line ends; git here checks out CRLF): `TypeError … reading '1'` at line 124. With
that file's line ends changed to LF in the scratch copy it passes **33 of 33**. After the merge it will crash here too: a fix
is needed (the test's regex taking `\r?\n`, a changed upstream test with its MANAFE3-CHANGES row; or `.gitattributes`
`app/view3d.js eol=lf`). Its section 4 reads the body of `elevDepth()` and the cut planes of `view3d.js`: with our x-grid
version of those lines it may need the same old → new treatment (to be measured on the trial branch).

**Tests to add with the merge:** elevation depth on an x grid (view cut and sheet) and on a y grid; save / open keeps `depth`,
`elevDepth`, `m3weldTo`, `m3nd`; the chosen file extension (save name, open of all accepted types); an IFC 4.3 round trip of
building1 (the probe as a test: markers, links, marks); the shell Problems panel lists F1's entries (UI smoke).

**Steps (`docs/pre-merge-checklist.md` and HANDOVER "Rename"), on the trial branch:**
1. `git switch -c upstream-merge-0121 fast-track`; `git merge detailcraft-v0.12.1` (no fast-forward); resolve §2; take the 189
   help / language files from upstream.
2. Delete the platform folders again; `node tools/manafe3-rebrand.mjs`, then `--check` (no leftovers).
3. `MANAFE3-CHANGES.md`: update the rows of `detailcraft.js`, `drawings.js`, `model.js`, `view3d.js`,
   `workspace-detailcraft.js`, `devshell/index.html`; a row for any new hook.
4. `npm test` (full app suite) green; old → new values reported before any expected value is edited (layouts 12 → 13).
5. The full engine suite (on `fast-track` there is no analysis cache: the normal full run is the uncached run).
6. UI smoke with the app and the engine running (`node tools/manafe3-ui-smoke.mjs`), and the user's browser check (Edge).
7. Only then, with the user's word: `fast-track` to the trial branch; later `fast-track` into `main` with the checklist again.

## Decisions for the user

1. **Target:** trial branch from `fast-track` (recommended) or `main`.
2. **File extension:** A `.detailcraft`, B `.detailcraft.json` (today), or C `.manafe3` (recommended).
3. **IFC export default:** IFC4 (suggested until a receiver reads 4.3) or upstream's IFC 4.3.
4. **Open item 30:** keep `Manafe3_Plate` (suggested; 4.3 keeps `SHEET`) or map to the 4.3 plate types.
5. **The new Problems panel:** accept it showing the app's Problems sources (F1's included), or keep it off on our page.
6. **Upstream's elevation-depth test on CRLF checkouts:** fix the test's regex (`\r?\n`, a changed upstream test, recommended)
   or pin `app/view3d.js` to LF with `.gitattributes`.

## Merge record (user decisions 2026-12-02; branch `upstream-merge-0121` from `fast-track`)

**Decisions:** 1 trial branch from `fast-track`; 2 Save `.manafe3` ("Save for 0.10" `<name> (0.10).manafe3`), Open reads
`.manafe3`, `.detailcraft`, `.json`; 3 IFC export default IFC4, IFC 4.3 selectable; 4 keep `Manafe3_Plate`; 5 the shell
Problems panel on, with the app's sources (F1's included); 6 `.gitattributes` `app/view3d.js eol=lf` (the upstream test not
edited). Layouts (approved the same day): 12 -> 13 styles, 9 -> 10 disabled (Simple, disabled by upstream), reference page
upstream 0.12.1, UI smoke 9 -> 10 disabled and enabled 3 -> 4 (Drafting: 0.12.1's page is a lab page, `body.shell-lab`,
upstream FX.692; Drafting's layout file is in Manafe3).

**Conflicts (201):** 189 help / language files taken from upstream, then `node tools/manafe3-rebrand.mjs`; README ours,
platform folders deleted again; imports only in `drawings.js`, `model.js`, `workspace-detailcraft.js` (both sides kept);
`view3d.js` (2) and `detailcraft.js` (4) by hand: upstream's depth on our x-grid elevations, the depth box writes the
shown grid's own axis, the file types; `devshell/index.html` (5) upstream's side, then the rebrand (which now also writes
`.manafe3` in the visible texts and the file input). MANAFE3-CHANGES: 4 rows.

**Old -> new:**

| Run | `fast-track` before (`9f5ddff7` / `3c891cfd`) | after the merge |
|---|---|---|
| engine | 370 passed | 370 passed (36 min 45 s) |
| app files | 26 of 26 | 28 of 28 (+ upstream `test-detailcraft-elevdepth.mjs` 33, + `test-manafe3-merge0121.mjs` 28) |
| upstream checks | 12 997 + 13 | 12 997 + 13 + 33 |
| layouts test | 12 styles, 9 disabled | 13 styles, 10 disabled (17 checks) |
| F1 tests (assemblies 36, attach-ifc 23, attach 44, f1-outputs 51) | pass | pass, the same values |
| UI smoke | pass; Design 157 s, 352 rows | pass; Design 191 s, 352 rows; layouts 10 disabled, 4 enabled; no page error |

**Elevation depth on building1** (`test-manafe3-merge0121.mjs`): no depth set -> the 7 elevation sheets (A, B, 1-5) byte for
byte as before; numbered grid 2 at 6 500 mm: 264 -> 791 items; lettered A at 24 500 mm: 332 -> 1 318 items; grids 3 and B
unchanged; the depth survives save / open; the 3D cut of grid 2 is along x. Negative controls: the depth on the wrong axis is
refused; a choice without its depth gives 1 000; the same line as a lettered one is cut along y. F1's plates survive save /
open unchanged (176 links; 4 NOT DESIGNED cleats in the model; the IFC writes 10 = those 4 + the 6 cap plates, counted by
role after an import).

**The new shell Problems panel on building1 (Building… defaults):** 28 entries, 11 warnings and 17 notes. Of these, 12 come
from F1 (`manafe3.f1`): item 13 8, not modelled 1, not attached 1, long cleat 1, not drawn 1. The other 16 come from upstream:

| Source | Code (severity) | Text | Count | Members | Real or noise |
|---|---|---|---|---|---|
| `detailcraft.autopilot` | `auto.no-profile` (note) | "{mark}: no section to size a connection from." | 16 | the 10 frame columns F1-CA ... F5-CB (`BU 300-800x8 250x12/250x12`) and the 6 wind columns WF1-3, WL1-3 (`BU 300x6 150x8/150x8`) | **A known gap, reported by a tool that must not fix it.** Autopilot's base-plate pass finds 16 columns on the ground with no base plate (building1 has 0 base-plate connections) and cannot size one from a built-up `BU` section. The missing base plates are real but known: F2 adds the base plate geometry (engine steps 2 / 2b are done). The note itself is noise for Manafe3, because Autopilot stays off PEB members (standing rule). No fix now. Not checked: whether the report panel's Autopilot tab listed the same 16 before the merge. |

No error, and no upstream entry about anything other than these 16 columns.
