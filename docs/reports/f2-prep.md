# F2 preparation — report only (2026-12-03)

NOT FOR ISSUE. No code changed, nothing merged. Branch `fast-track` at `a94d3be7`. Sources: the engine run on
`fixtures/manafe3/building1-sized.json` and `building1-apex.json` (scratch script outside the repo, same functions the
engine tests call), the `origin/test-speedup` branch, HANDOVER, and the user's BIMSteelAuto public copy
(`bimsteelauto-public`, read-only).

**Summary**
1. `test-speedup` merges cleanly. Recommendation: merge it into `fast-track` before F2a, on a trial branch, with one
   uncached and one cached suite run that must agree (section 1).
2. The Design Check slowdown is **not a code change**: the engine and `design.js` are byte-identical from `9f5ddff7` to
   `a94d3be7`. Measured today with nothing else running: 346 / 234 s (one server, twice) and 319 s (fresh server). The CPU
   ran at 77–126 % of its 1.9 GHz base clock, mean 89.5 %. So it is the machine's speed state plus in-process caches,
   not a slowdown in the code. Item 33's second analysis is about a third of every run (section 2).
3. Draft N9 table: section 3. Every value has a source; **every VERIFIED is False**. 5 conflicts or blanks need your
   decision before F2a.
4. Draft N10 bolt lengths: section 4, rule plus one length per joint type, for your approval.
5. What to bring from A1–A12 / B1–B9: section 5. The lists are not on this PC, so it gives topics, not numbers.

---

## 1. The `test-speedup` branch

**What it is** (`origin/test-speedup`, 2 commits on top of `aad723da` = main 2026-11-24; its own record is
`docs/reports/test-speedup.md` on that branch):

| Commit | Content |
|---|---|
| `1fd3e84b` | the analysis cache + parallel test files (14 files, +919 / −59) |
| `5777d6f9` | report only: `docs/reports/items-13-14.md` (open items 13 and 14, options compared) |

- `engine/analysis/analysis_cache.py` (new): `analyse_building` goes through `analysis_cache.cached(...)`. The key is a
  sha256 of two things: a code fingerprint and the canonical JSON of every input. The fingerprint covers every
  `engine/**/*.py` except tests, `uv.lock`, Python, and the numpy / scipy / PyNiteFEA / bimsteelauto / ecp205-lrfd
  versions. One pickle per key in `.cache/analysis` (git-ignored), with a lock per key. **The cache is off unless
  `MANAFE3_ANALYSIS_CACHE` is set.** Only the test runner sets it; the app never does.
- `engine/tests/conftest.py` (new): the cache is OFF for any test that uses `monkeypatch` or is marked `no_analysis_cache`.
- `engine/tests/test_analysis_cache.py` (new, 10 tests, negative controls (a)–(e)); `test_apex_haunch.py` + 1 slow test.
- `tools/run-tests-by-file.py`: `--jobs` (default 3), a free-memory gate, longest-first order, `--no-cache`.
- `start-work.ps1`, `end-work.ps1`: `-NoCache`; `pyproject.toml` marker; `.gitignore` `.cache/`.

**Conflicts with `fast-track`:** none. `git merge-tree` of `fast-track` (`a94d3be7`) and `origin/test-speedup` gives a
clean tree with no conflicted file. `fast-track` has not touched any of the 14 files since `aad723da`. Some changes
overlap in meaning without conflicting; watch these:
- 4 test files on `fast-track` use `monkeypatch`: `test_cleat_checks.py`, `test_cleat_hosts.py`, `test_design_run.py`
  and `test_joints.py`. The conftest turns the cache off for those tests, so they solve fresh, as today.
- F1's Design Check calls `analyse_building` twice (open item 33). In a cached suite run the second call is a cache hit,
  so **the suite would hide item 33's cost**. The app and the UI smoke never use the cache, so the UI timing still shows it.
- The slow apex test the branch adds has never run here; it would run for the first time.

**Engine suite time:**

| | Tests | Time | Source |
|---|---|---|---|
| Before the branch (its baseline) | 310 passed | 2 480 s (41 min) | branch report, ENG04-PC 2026-11-24 |
| Today, `fast-track`, single process, no cache | 370 passed | **2 205 s (36 min 45 s)** | measured at `dfb23efd`, ENG04-PC, 2026-12-02 |
| After the merge, cached runner, `--jobs 3` | 370 + 10 + 1 = **381** expected | **~8–14 min, estimate only** | the branch's estimate for 310 tests. Not measured on `fast-track`. F1 added analyses, so treat it as "roughly a third". |
| After the merge, `-NoCache` | 381 | ~2 205 s plus the new tests (control (e) solves twice: 157 s cold in the branch report) | estimate |

**Risk to the test results (cached vs uncached):**
- A cached run checks the same numbers only if the key catches every change. The branch's mutation check proves the
  controls catch a broken key: forcing `input_hash` constant made 4 tests fail, and forcing `code_fingerprint` constant
  made 2 fail.
- What the key cannot see: a monkeypatched function (the conftest guard handles it, not the key), and a library changed
  inside `.venv` without a version change (only an uncached run catches that).
- Control (e), "cached = fresh solve, value for value", passed in the branch report: 157 s cold, 53 s warm. It has not
  been rerun on `fast-track`.
- The rule is already written (user 2026-11-25; `docs/pre-merge-checklist.md` step 1): a fully uncached run before any
  upstream merge into main, and once a week.

**Recommendation: merge it into `fast-track` before F2a, as its own small step.** F2 runs the full engine suite after
every build step, and each run costs ~37 min today. Conditions:
1. Do it on a trial branch from `fast-track`.
2. Run the suite twice, `-NoCache` and cached. Both must give 381 passed with the same per-file results.
3. Run control (e) here.
4. Move the branch's "For HANDOVER" notes into HANDOVER (the branch does not edit HANDOVER).
5. Item 33 stays open, and its cost stays visible in the UI smoke.

Do not merge it into main before the `fast-track` merge.

**Result (user decision 2026-12-03: merge on a trial branch; done):** `speedup-trial` = `fast-track` + `origin/test-speedup`
(merge `4c76ae85`), then fast-forwarded into `fast-track`.

| | Old (`fast-track` before) | New |
|---|---|---|
| Engine tests | 370 passed | **381 passed** (+10 `test_analysis_cache.py`, +1 slow apex test) |
| Uncached (`--no-cache`, 3 jobs) | 2 205 s, single process, at `dfb23efd` (2026-12-02) | **381 passed, 3 032 s** (2026-12-03) |
| Cached, cold cache (3 jobs) | - | **381 passed, 2 167 s** |
| Per-file results, uncached vs cached | - | identical in all 48 files |
| Control (e) cached = fresh solve | laptop only | **passed here in both runs** (240 s / 120 s) |

Largest cached gains, in files whose analyses become cache hits: `test_baseplates.py` 217 -> 6 s,
`test_welds.py` 159 -> 6 s, `test_apex_haunch.py` 157 -> 5 s, `test_brace_axial.py` 343 -> 82 s. **The cached suite is
36 min, not the estimated 8-14 min:** `test_design_run.py` (1 391 s) and the other `monkeypatch` tests solve fresh by
design (conftest guard), and this PC ran slower today than on 2026-12-02 (the uncached 3-job run took longer than
yesterday's single-process run; see section 2 on the CPU clock). A warm-cache run was not measured.

---

## 2. Design Check timing (UI smoke 191 s → 373 s)

**Code path:** the engine (`engine/`, `pyproject.toml`, `uv.lock`) and `app/manafe3/design.js` have no diff between
`9f5ddff7`, `dfb23efd` and `a94d3be7`. The only change in the Design path is the weight label text in `design-ui.js`.
The `.venv` was last changed 2026-12-01 (markdown-it); numpy 2.5.1 and scipy 1.18.0 are unchanged.

**Measured today** (`POST /peb/design` with the exact body the UI sends, captured from the live page: AISC, prismatic,
V 45 m/s, exposure C, check; polled every 1 s; no other app, test or smoke running):

| Run | Total | Main frames | Wind columns … eave struts | Cleats with the flange-brace forces (item 33's second analysis) | Rows |
|---|---|---|---|---|---|
| A: server already up, 1st Design | 346.2 s | 141.4 s | 88.7 s | 114.0 s | 352 |
| B: same server, straight after | 234.4 s | 121.9 s | **5.5 s** | 105.9 s | 352 |
| C: fresh server, 1st Design | 318.7 s | 126.0 s | 87.8 s | 103.8 s | 352 |

**Machine during run C** (Windows performance counters, every 5 s): Intel i7-8665U (4 cores, laptop class), Balanced
power plan, on mains power. The processor ran at **77–126 % of its 1.9 GHz base clock, mean 89.5 %**: turbo only in
the first 10 s and for one 25 s burst. Processor utility averaged 37 %, i.e. mostly one busy core. Free memory was
about 7 GB of 16.

**Reading:**
- **Not a real slowdown in the code**: no code in the Design path changed between the 191 s run and the 373 s run.
- **Cause:** the machine's speed state. At ~1.7 GHz average with almost no turbo, a cold Design takes 320–350 s today,
  close to the 373 s smoke. That points to clock speed (power or thermal limit), not to other programs; nothing else was
  running. I cannot show what clock the 191 s run had, because it was not sampled. That cannot be closed now.
- **Run-to-run spread within one server:** run B's second phase took 5.5 s instead of ~88 s. The engine's in-process
  `lru_cache` of cold-formed section properties (`engine/design/cfs_section.py`) was warm. The UI smoke always starts a
  fresh server, so it always pays the cold cost (runs A and C).
- **Negative control:** the row count is the same in all three runs (352), so the slow runs did no extra work. (Only the
  count is compared, not the values.)
- **Link to open item 33:** the second `analyse_building` ("Cleats with the flange-brace forces") is **104–114 s of every
  run, 30–45 %**. That is the largest single saving available. Item 33 recorded 125 → 157 s (+32 s) on a faster day. The
  phase scales with the machine, so the fix (pass the analysis Design Check already has, plus an identical-rows test) is
  worth ~100 s per Design on this PC today. No change proposed now. Item 33 stays "no fix now" (user 2026-12-02).
- **For the next smoke run:** if timing matters, set the power plan to High performance (needs your OK: it is a system
  setting) or compare against a cold `/peb/design` run on the same day instead of a figure from an earlier day.

**Open item 33 fixed (user decision 2026-12-03, step 2).** Design Check keeps its AISC frame-line results and the
flange-brace cleat forces reuse them (`building_analysis.analysis_with_lines`, `design_run.cleat_fail_rows(..., line_results)`);
an ECP-only run or a caller without lines solves as before.

Results before (`98b5ae3b`) / after, the UI's settings (AISC, prismatic, check), `check_building` in a fresh process for
each building, one at a time, ENG04-PC:

| Building | Rows | Whole result JSON | FAILS cleat rows | Total time | Cleat phase |
|---|---|---|---|---|---|
| building1 | 339 -> 339 | identical | 0 | 234.3 -> **150.7 s** | 81.4 -> 1.9 s |
| apex | 358 -> 358 | identical | 10 | 185.0 -> **122.2 s** | 62.6 -> 2.0 s |
| sized | 342 -> 342 | identical | 10 | 148.9 -> **106.2 s** | 47.2 -> 2.1 s |
| post-and-beam | 315 -> 315 | identical | 0 | 268.2 -> **200.4 s** | 101.4 -> 36.7 s |

"Identical" = the whole result (rows, ratios, statuses, fix options, summary, calc) compared as sorted JSON text. The
post-and-beam cleat phase keeps 37 s: its building analysis still builds the two end-rafter frames and the wind columns,
which Design Check's frame evaluation does not have. UI smoke (building1 from the Building dialog): Design Check
**373 s (a94d3be7) -> 220 s**, 352 rows, every step ok. Engine tests **381 -> 384** (+3 `test_item33_reuse.py`, slow):
the full cached run gave 383 passed + 1 failed in that new file, a fault in the test (the line it dropped was a "same as"
line, never solved on its own); fixed and rerun: 3 passed. App files unchanged (app suite not rerun).

---

## 3. N9 detailing table (draft for approval)

**Rules for this table:**
- **Engine** = computed by the engine's checks on the fixture (endplates / bases / welds). It is the engine's design
  result, not checked by an independent source here.
- **Engine rule** = a detailing default in the engine. These are Claude's rules, accepted by you in steps 3–5; they are
  not from a document.
- **User** = your decision (date given).
- **BSA-pub** = your public BIMSteelAuto copy, `bimsteelauto/detailing.py` (byte-identical to the pinned 0.15.4 copy in
  `.venv`). Its `end_plate_layout`, `base_plate_layout` and `PlateLayout` defaults are function defaults, not code values.
- **Memory** = transcribed from memory.
- **VERIFIED is False on every row.** No value here has an independent source. The BSA-pub rows come from a document
  you gave, but they are function defaults, so I did not mark them True; that is your call.
- **Blank** = no source; the part stays NOT MODELLED until you give a value (N9).

Also checked: in the public copy, `endplate.py` and `baseplate.py` match the pinned library line for line (CR/LF
ignored). `bolts.py`, `welds.py` and `anchors.py` differ by 7 / 206 / 16 lines; the public copy says version 0.1.0 and
the engine pins 0.15.4. The engine uses the pinned copy.

### 3.1 End plates (all S355, Fy 355; bolts 8.8 pretensioned bearing-type, threads included)

| Joint (both fixtures unless named) | Count | Config | Bolts | Plate t × bp | Gauge g | Rows (pfo / pfi, de, pb) | Section at the joint | Source |
|---|---|---|---|---|---|---|---|---|
| Knee (F1…F5, A and B) | 10 | 4E extended both flanges | 4 × M24 8.8 per side (8) | 18 × 250 | 100 | pfo 40, pfi 40, de 36, extension 76 | rafter d 495, bf 200, tf 10, tw 6; cut cos 0.995 | Engine (t, bolt); Engine rule (bp = bf + 50, g 100 for ≤ M24, pf = max(40, d + 12), de 1.5 d) |
| Rafter splice | 10 | flush 4-bolt | 4 × M24 per side | 18 × 250 | 100 | pf 40, pb 72 (3 d) | d 320, bf 200, tf 10, tw 6; normal cut | Engine; Engine rule; Yp **DG 16 flush from memory, TO CONFIRM** |
| Ridge, building1 (F1…F5) | 5 | flush 4-bolt | 4 × M24 | 18 × 250 | 100 | pf 40, pb 72 | d 320, cut cos 0.995 | Engine; Engine rule; DG 16 from memory |
| Ridge, apex, end frames (F1, F5) | 2 | flush 4-bolt | 4 × M20 | 15 × 250 | 100 | pf 40, pb 60 | haunch d 470 | Engine; Engine rule; DG 16 from memory |
| Ridge, apex, interior (F2, F3, F4) | 3 | 4E | 4 × M20 per side | 15 × 250 | 100 | pfo 40, pfi 40, de 30, extension 70 | haunch d 470 | Engine; Engine rule |

Engine check status: 25 joints DESIGNED in both fixtures.

**Plate height, derived by Claude's arithmetic (VERIFIED False; the engine does not output a height):**
- 4E plate: d / cos + 2 × extension. Knee: 495 / 0.995 + 152 = **649.5 → 650**. Apex ridge: 470 / 0.995 + 140 =
  **612.4 → 615** (rounding up to 5 is my suggestion).
- Flush plate: **blank.** Neither the engine nor BSA-pub gives the plate's projection beyond the flange. Decision needed
  (D1).

**Outline:** a plain rectangle (BSA-pub `COVERAGE_GAPS`: clipped corners and shaped extensions are not given). User
decision needed only if you want shaped corners.

**HANDOVER drift (no change made):** HANDOVER 2026-11-12 says "plate 18, frame bases 375 × 300", and interior-knee
stiffeners 16 mm. The engine today gives 18 (same), **370 × 250** (frame bases) and **15** (interior-knee stiffeners).
The newer step 2b / step 4 sizing comes from the plate stock list 12, 15, 16, 18, …. The table uses today's engine.

### 3.2 Holes, edge distances, washers

| Item | Value | Source | Note |
|---|---|---|---|
| End-plate hole M24 | **27** | Engine `endplates.HOLE`, **memory** ("TO CONFIRM") | **Conflict (D2):** BSA-pub `end_plate_layout(hole_clearance=2.0)` gives **26** |
| End-plate hole M20 | 22 | Engine `HOLE`, memory; BSA-pub d + 2 = 22 | the two agree; still memory / default |
| Hole M16 (wind clip, wind column web) | 18 | Engine `HOLE`, memory; BSA-pub d + 2 = 18 | the two agree |
| Minimum edge distance (Table J3.4M) | M24 30, M20 26, M16 22 | Engine `EDGE_MIN`, **memory** | used only as minimums |
| Actual edge, plate side (bp − g) / 2 | 75 | Engine (geometry) | ≥ 30 |
| Actual edge, extension (de) | 36 (M24 knee), 30 (M20 apex ridge) | Engine rule 1.5 d | = J3.4M minimum + 6 / + 4 |
| Column flange edge (bf − g) / 2 | 50 | Engine | ≥ 30 |
| Wrench clearances (web, flange weld) | 42 / 32 needed ≥ 25.8 | Engine rule (nut corner + 5) | nut corner size from memory |
| Washers under bolt head and nut (end plates, clip) | 1 + 1 (N10) | User (N10) | **washer standard and size blank (D3)** |
| Anchor-rod hole M20 / M16 | **39.7 / 33.3** | Engine `DG1_TABLE_2_3` (DG 1 Table 2.3 copied from the upstream app, **not read from the printed guide**) | **Conflict (D4):** BSA-pub `base_plate_layout(hole_clearance=4.0)` gives 24 / 20 |
| Anchor plate washer M20 / M16 | 63.5 × 7.9 / 50.8 × 6.3, **welded to the base plate** | Engine DG 1 table (as above); welding: User 2026-11-11 | 1 per rod (`washers: 1`) |
| Wind-clip slot | vertical, 76 / 77 mm (quarter columns), 136 mm (ridge columns); beyond 2.5 d → "long slot with plate washer, TO CONFIRM" | Engine step 5d; slot rule = Claude's, TO CONFIRM (item 14) | **plate washer size blank (D5)**; N8 says the engine models them |

### 3.3 Base plates (both fixtures identical)

| Base | Count | Plate (N × B × t) | Rods | Spacing (along d × across) | Clearance c | Layout | Source |
|---|---|---|---|---|---|---|---|
| Frame columns (F1…F5, A and B; section d 320, bf 200, tf 10, tw 6) | 10 | **370 × 250 × 12**, S355JR | 4 × M20 ISO 4.6 headed | 80 × 100 | 45 | inside the flanges | Engine (t; status PLATE DESIGNED, ANCHORS NOT EVALUATED, N13); Engine rules (c = washer/2 + 8 + 5 → 5, s ≥ 4 d and washer + 10, plate = footprint + 25 each side) |
| Wind columns WF1-3, WL1-3 (d 316, bf 150, tf 8, tw 6) | 6 | **370 × 200 × 12** | 4 × M16 ISO 4.6 headed | 65 × 90 | 40 | inside | Engine; Engine rules |

**Anchor rod length: blank.** There is no pedestal, so the embedment is not evaluated (N13). BSA-pub defaults: projection
75, grout 25. **Conflict:** the engine's weld settings use grout **50**. The rod length needs the embedment, the
projection and the grout (D6).

### 3.4 Stiffeners, cap plates, wind-column top clip

| Part | Where | Size | Weld | Source |
|---|---|---|---|---|
| Column transverse stiffener pair at both rafter flange levels | end-frame knees F1, F5 (4) | **PL12**, bs 90, length 469.2 (full depth between flanges) | to the flanges 5 fillet, to the web 5 fillet (both double) | Engine (J10.7, t 7.2 needed, stock 12); width rule floor5((bf − tw)/2 − 5) = Engine rule; **J10.8 reading is Claude's** |
| Same, interior knees F2, F3, F4 | 6 | **PL15**, bs 90, length 469.2 | to the flanges **10** fillet (U 0.94), to the web 5 | Engine (t 13.5 needed) |
| Panel-zone diagonal stiffener pair | interior knees (6) | **PL12**, bs 90, θ 44.9° | ends 5 fillet, along the web 5 (continuity) | Engine (As 622 mm², panel U 1.25 without it) |
| Stiffener corner clip | all stiffeners | 20 | — | Engine rule (`stiffener_clip` 20, Claude's) |
| End-plate stiffeners (4ES / 8ES) | none on building1 or apex | — | — | Engine: no 4ES / 8ES chosen |
| Wind-column cap plate | 6 | **PL10** × 190 × 356 (model) | **blank: NOT DESIGNED** (F1 note) | Thickness: **User CONFIRMED 2026-11-05**; 190 × 356 = the generator's geometry (no source) |
| Wind-column top clip | 6 | **PL10 × 150** S355, height **blank**; 2 × M16 8.8 at 70 pitch, 40 from the edge in the force direction; to the wind-column web | 5 fillet both sides along the clip width, to the rafter bottom flange | Engine step 5d (U ≤ 0.50); "PL10 × 150, 40 edge, 2 × M16 to the web" = **Claude's TO CONFIRM batch**; step 5d approved as done by the user 2026-11-17 |

### 3.5 Welds (E70XX; a fillet over 12 mm becomes CJP)

| Joint | Flanges to end plate | Web to end plate | Source |
|---|---|---|---|
| Knee, splice, ridge (all 25) | **8** double fillet (U 0.87 at F1-KA) | **5** double fillet (tension zone 88 mm long, then shear) | Engine (full strength 0.9 Fy bf tf; Table J2.4 minimum 5 / 3) |
| Column to base plate (all 16) | 5 double fillet, both faces of both flanges | 5 double fillet, both faces of the web | Engine (`welds.bases`, DESIGNED); bearing without milling ≤ 50 mm **TO CONFIRM** |
| Shop minimum leg | 5 | — | Engine rule (`shop_min_leg`, accepted 2026-11-12) |

### 3.6 Decisions F2a needs on this table

- **D1** Flush plate height: **closed 2026-12-03 (user): the member depth measured in the plate's own plane, rounded up to 5 mm** - splice 320, building1 ridge 325, apex end-frame ridge 475 (section 4).
- **D2** End-plate hole for M24: **closed 2026-12-03, 27** (AISC J3.3M, VERIFIED False until the page is confirmed).
- **D3** Washer standard: **closed 2026-12-03, one ISO 7089 under the ISO 4032 nut** (section 4).
- **D4** Anchor holes: DG 1 Table 2.3 (39.7 / 33.3) or BSA-pub d + 4 (24 / 20).
- **D5** Plate washer for the wind-clip long slots: size and thickness.
- **D6** Anchor rod length: embedment (blank without a pedestal), projection (BSA-pub 75), grout (BSA-pub 25, engine 50).
- **D7** Wind-column top clip height, and its TO CONFIRM batch.
- **D8** Cap plate weld size, and the cap plate 190 × 356 outline.
- Every row above: approve, or give the value.

---

## 4. N10 bolt lengths (redone with the user's decisions of 2026-12-03)

**User decisions 2026-12-03, VERIFIED False until the user confirms the AISC page (as item 9.2):**
- M24 end-plate hole **27** (AISC 360 J3.3M). Closes D2.
- Flush end-plate height = **the member depth**. Closes D1.
- Bolts ISO 4014 / ISO 4017, grade 8.8, with an **ISO 4032 nut** and **one ISO 7089 washer under the nut** (none under the
  head). Closes D3.
- Length = grip + washer + nut + at least 2 threads, **rounded up to 5 mm**.

**Inputs from memory (VERIFIED False):**

| Size | ISO 7089 washer t | ISO 4032 nut m | Pitch (2 threads) |
|---|---|---|---|
| M16 | 3 | 14.8 | 2 (4) |
| M20 | 3 | 18 | 2.5 (5) |
| M24 | 4 | 21.5 | 3 (6) |

| Joint type | Bolt | Grip (plies) | Washer | Nut | 2 threads | Sum | **L new** | L old (draft 8af012fa) |
|---|---|---|---|---|---|---|---|---|
| Knee (end plate to column flange) | M24 8.8 | 18 + 10 = 28 | 4 | 21.5 | 6 | 59.5 | **60** | 65 |
| Rafter splice, ridge building1 (plate to plate) | M24 8.8 | 18 + 18 = 36 | 4 | 21.5 | 6 | 67.5 | **70** | 75 |
| Ridge apex (plate to plate) | M20 8.8 | 15 + 15 = 30 | 3 | 18 | 5 | 56 | **60** | 60 |
| Wind-column top clip to wind-column web | M16 8.8 | 10 + 6 = 16 | 3 | 14.8 | 4 | 37.8 | **40** | 45 |
| Same, with a plate washer on the slot (D5, size still blank; 8 mm shown as an example) | M16 8.8 | 16 + 8 = 24 | 3 | 14.8 | 4 | 45.8 | **50** | 50 |
| Anchor rods M20 / M16 | rod, not a bolt | - | - | - | - | - | **blank (D6)** | blank |
| Purlin / girt cleat bolts M12 (already in the BOM) | - | - | - | - | - | - | not F2 | - |

ISO 4014 (partly threaded) or ISO 4017 (fully threaded): whichever is made in that length; the engine checks the thread
in the shear plane ("threads included"), so either is covered.

**Flush plate height (user rule 2026-12-03): the member depth measured in the plate's own plane, rounded up to 5 mm.**
Applied (Claude's arithmetic, VERIFIED False): rafter splice, normal cut: 320 -> **320**; building1 ridge, vertical cut
through the 1:10 rafter: 320 / 0.995 = 321.6 -> **325**; apex end-frame ridges: 470 / 0.995 = 472.4 -> **475**.

**N10 table APPROVED by the user 2026-12-03** as redone above (M24 knee 60, splice / building1 ridge 70, M20 apex ridge
60, M16 clip 40, or 50 with an 8 mm plate washer); VERIFIED False until the washer and nut sizes are confirmed from a
catalogue.

**Checks for the build:** L against the grip in the 3D bolt solids (head, plies, washer, nut); negative control: a bolt
5 mm shorter must fail the 2-thread projection.

---

## 5. What F2a needs from your A1–A12 / B1–B9

The lists are on the laptop. HANDOVER line 50 only names them, and no file on this PC defines them. So these are the
topics F2a must have decided. Bring every item of A1–A12 / B1–B9 that covers one of them:

1. The N9 table approval: every row of section 3, and D1–D8.
2. N10: the bolt-length rule, ISO 4014 or 4017, and the washer / nut standard (D3).
3. Plate materials: end plates and stiffeners S355 (engine Fy 355), base plates S355JR, the clip S355. Confirm or change.
4. Part marks and assembly attachment for the new plates and bolts. F2a is the part list, and F1's marking rules (the
   assembly mark of the host member) would extend to them.
5. What a part with no approved size shows: NOT MODELLED plus a Problems entry (N9), as for the clip today.
6. Holes: drilled or punched, any tolerance note, and whether slots appear on single-part sheets (step 7 decision 3:
   DSTV slot syntax VERIFIED False).
7. Weld presentation: symbols on assembly sheets, or a weld list only (F2 "weld rows").
8. Items 18, 19 and 20 scope for F2c / F2d, if any of A / B speaks to them.

---

## 6. Step 3: the frame base plate, and 370 x 250 / PL15 against HANDOVER's 375 x 300 / 16 (report only, 2026-12-06)

No code changed in this step.

### 6.1 Frame base plate of building1-sized (and apex): plan, mm

Column BU, base section d 320, bf 200, tf 10, tw 6 (fixture sizes: hw_base 300, bf 200, tf 10, tw_column 6). Plate
370 x 250 x 12 S355JR; 4 x M20 ISO 4.6 headed rods inside the flanges, 2 each side of the web; holes 39.7; plate washers
63.5 x 63.5 x 7.9 welded to the plate; column-to-plate weld 5 mm double fillets all round (engine values, section 3.3).

```
 y (across the frame: plate B = 250)
 ^
 |  +-------------------------------------------------------------------+   -+-
 |  |                                                                   |    | 25  plate edge to flange tip
 |  |   +-----+                                               +-----+   |   -+-
 |  |   |     |                                               |     |   |    |
 |  |   |  F  |                                               |  F  |   |    | 50  flange tip to rod row
 |  |   |  L  |           [O]-------------80------------[O]   |  L  |   |   -+-
 |  |   |  A  |            |                              |   |  A  |   |    | 50  rod row to web centre
 |  |   |  N  |============|===========WEB tw 6===========|===|  N  |   |   -+-  web centreline
 |  |   |  G  |            |                              |   |  G  |   |    | 50
 |  |   |  E  |           [O]----------------------------[O]   |  E  |   |   -+-
 |  |   |     |                                               |     |   |    | 50
 |  |   |     |                                               |     |   |    |
 |  |   +-----+                                               +-----+   |   -+-
 |  |                                                                   |    | 25
 |  +-------------------------------------------------------------------+   -+-
 +-------------------------------------------------------------------------------> x (along the column depth)
    |<-25->|<10>|<---- 110 ---->|<----- 80 ----->|<---- 110 ---->|<10>|<-25->|
    |<------------------------------- N = 370 ------------------------------->|
           |<--------------------------- d = 320 --------------------------->|
 (not to scale; [O] = rod, hole 39.7, plate washer 63.5 square; 25 + 10 + 110 + 80 + 110 + 10 + 25 = 370;
  25 + 50 + 50 + 50 + 50 + 25 = 250)
```

| Distance | Value | Arithmetic (Claude's, VERIFIED False) | Against |
|---|---|---|---|
| Plate edge to flange outer face (along d) | 25 | (370 - 320) / 2 | engine rule PLATE_MARGIN 25 |
| Plate edge to flange tip (across) | 25 | (250 - 200) / 2 | same rule |
| Rod centre to plate edge, across | 75 | 125 - 50 | 3.75 d of the M20 rod |
| Rod centre to plate edge, along d | 145 | 185 - 40 | |
| Hole edge to plate edge, across / along | 55.2 / 125.2 | 75 - 39.7/2; 145 - 39.7/2 | |
| Rod centre to flange inner face | 110 | (320/2 - 10) - 40 | fits: s/2 + c = 40 + 45 = 85 <= 150 |
| Rod centre to web face | 47 | 100/2 - 6/2 | >= c = 45 (washer/2 + 8 assumed weld + 5, rounded up to 5) |
| Plate washer edge to web face / to the 5 mm weld toe | 15.3 / 10.3 | 47 - 63.5/2; 15.3 - 5 | |
| Washer edge to washer edge, along d (same side of the web) | **16.5** | 80 - 63.5 | see weld access |
| Washer edge to washer edge, across the web | 36.5 | 100 - 63.5 (web and both 5 mm welds inside it: 20.5 occupied) | |
| Washer edge to plate edge, across | 43.3 | 75 - 63.5/2 | |
| Rod spacing along d / across | 80 / 100 | 4 d = 80 (ACI 318-19 17.9.1, engine rule); tw + 2c = 96 -> 100 | |
| Plate thickness | 12 | needed 7.2 / 8.05 / 9.63 (inside-rod plate bending, engine) | palette minimum 12 |

**Weld access (Claude's reading, VERIFIED False):**
- Column to plate: 25 mm of plate beyond every flange face and tip, so a 5 mm fillet has 20 mm of plate beyond its toe.
  The web fillets run between the rod pairs; they are shop welds, made before the washers exist.
- **Plate washers welded to the base plate (user 2026-11-11), a site weld after the nuts are set:** the two washers on the
  same side of the web are only **16.5 mm apart**, and each washer is 10.3 mm from the web weld toe. A fillet along the
  facing edges in a 16.5 mm slot is hard to make and to inspect. Options, for your decision (no change made):
  (a) weld each washer on its three open sides only; (b) a larger rod spacing along d, e.g. 100 (s/2 + c = 95 <= 150, still
  fits between the flanges; the plate size does not change); (c) one plate washer bar across both rods of a side.
- Nut and socket: M20 nut 30 across flats / 34.6 across corners, socket about 45 diameter (memory); nut centre 47 from the
  web face and 80 from the next nut, so the socket clears the web weld and the next nut.

**Is this normal PEB practice?** (memory only, see "Unverified sources") Pinned PEB column bases with 4 rods inside the
flanges, 2 each side of the web, a plate a little larger than the column footprint and a 12 mm minimum plate are the
common pinned-base detail; plates are often 20-50 mm beyond the flanges, so 25 is at the small end but normal. A plate
**width equal to the flange width** is not what the engine gives here: the flange is 200 and the plate 250. The 250-wide
flange belongs to the PLACEHOLDER frames (and the 30 x 45 field-test building), whose plate is then 300 wide (6.2). A plate
flush with the flange tips would leave no room outside the flange fillet; the engine never does that (25 margin).

### 6.2 Why 370 x 250 and PL15, where HANDOVER records 375 x 300 and 16

**Base plate 375 x 300 vs 370 x 250: different sections, the same rule. Nothing changed.**
- HANDOVER line 419 (Phase 5 step 2, 2026-11-11) is for **building 1 with PLACEHOLDER frames**
  (`default_sizes(24000)`: bf 250, tf 12, hw_base 300, so d = 324, tw 8).
- The F2 table (section 3.3) is for the **sized fixture** (bf 200, tf 10, d 320, tw 6).
- The rule has been the same since `641a2b23` (2026-11-11): inside layout, N = up5(d + 2 x 25), B = up5(bf + 2 x 25).
  - Placeholder: up5(324 + 50) = 375 and up5(250 + 50) = 300.
  - Sized: up5(320 + 50) = 370 and up5(200 + 50) = 250.
- Rerun today on the current engine (scratch script, not committed):
  - building 1 with placeholder sizes: 10 frame bases **375 x 300 x 12**, rods 80 x 100;
  - the same `layout_geometry` call on the sized section: **370 x 250**.
  - The wind-column bases are 370 x 200 in both (same wind-column section).

**Interior-knee stiffener 16 vs 15: the stiffener width rule changed in `42af8a78` (2026-11-15, "Phase 5 step 4 review
fixes"), after the user's review of 2026-11-12.**
- HANDOVER line 471 ("16 mm") is the step 3 record of the sized fixture (`0600ea37` / `203c797f`, 2026-11-12).
- Old rule: bs = floor5(min(max(bf/3 - tw/2, 50), (bf - tw)/2)) = floor5(63.7) = **60**. The pair carries the J10.7 area
  As_req = Rst / (0.9 Fy) = 603.67 kN / (0.9 x 355) = 1 889 mm², so t >= 1 889 / (2 x 60) = 15.7 -> stock **16**.
  (Old code `203c797f`: `need = As / (2 * bs)`; the stiffener was then HALF depth, d/2. `42af8a78` also made knee
  stiffeners FULL depth between the flanges, user 2026-11-15: length 469.2.)
- New rule (the user's review: "near-full width"): bs = floor5((bf - tw)/2 - 5) = **90**.
  - The area alone then needs 1 889 / 180 = 10.5.
  - The flange contact governs (bs minus the 20 mm corner clip carries F/2, J4.1): 301.84 kN / (0.9 x 355 x 70) = 13.5
    -> stock **15**.
- HANDOVER already records the new result in the step 4 review entry (line ~560: "Interior knees: stiffeners 90 x 15 x
  469.2"). The step 3 line 471 was not updated. Proposal: add "(superseded by step 4 review: 90 x 15)" to line 471; not done
  without your OK.
- Longhand above (Claude's, VERIFIED False). The engine values match it: As_req 1889.4, t_contact 13.5, t 15.

### Unverified sources (memory, not from a document you gave)

- M20 nut 30 across flats, 34.6 across corners; socket outer diameter about 45.
- "Normal PEB practice": 4 rods inside the flanges for pinned bases, plates 20-50 mm beyond the flanges, 12 mm minimum
  plate. No manufacturer's manual or standard was consulted.
- The plate washer 63.5 x 7.9 and hole 39.7 (DG 1 Table 2.3, copied from the upstream app, not read from the printed
  guide; engine flag `dg1_table_2_3` False).
- That a 16.5 mm slot is too narrow to weld and inspect well (judgement, no reference).

## 7. Base plate questions (user 2026-12-06; report only, no code)

### 7.1 Where the hole 39.7 and the plate washer 63.5 x 63.5 x 7.9 come from (D4, the user decides after checking the page)

Yes: they are the DG 1 values for a **7/8 in rod**, used for M20 on purpose. The rule is "a metric rod takes the next inch
size up" (accepted by the user 2026-11-11, `engine/connections/baseplates.py` module docstring: "holes / plate washers AISC
DG 1 Table 2.3 (the next inch rod size up)"). M20 = 20 mm is larger than 3/4 in (19.05), so the 7/8 in row is used.

Where the numbers are in the engine:

- `engine/connections/baseplates.py`, the comment above the table: "AISC DG 1 2nd ed. Table 2.3 [rod, hole, min. washer
  dimension, min. washer thickness], inches - as tabulated in the upstream app (app/connections.js DG1_TABLE_2_3), NOT
  re-read from the printed guide (VERIFIED False)".
- `DG1_TABLE_2_3 = ((0.75, 1 + 5 / 16, 2, 0.25), (0.875, 1 + 9 / 16, 2.5, 5 / 16), (1, 1 + 13 / 16, 3, 0.375), ...)`.
- `dg1_row(d_rod)`: the first row with rod x 25.4 >= d_rod - 0.5.
- The flag: `VERIFIED["dg1_table_2_3"] = False`.
- Upstream source: `app/connections.js` `DG1_TABLE_2_3` and `dg1Row` ("a metric rod takes the next inch size up").
  Upstream has one more row (2-1/2 in), which the engine dropped.

**Unverified sources, VERIFIED False:** the table below is DG 1 2nd ed. Table 2.3 / AISC Manual Table 14-2 as Claude
remembers it. It matches the engine's copy; neither was read from the printed page.

| Rod | Row used | Hole | Plate washer (min. side x min. t) | Note |
|---|---|---|---|---|
| 3/4 in (19.05) | 3/4 | 1-5/16 in = **33.3** | 2 in x 1/4 in = **50.8 x 6.4** | the row below M20 |
| **M20** (engine today) | 7/8 (next inch size up) | 1-9/16 in = **39.7** | 2-1/2 in x 5/16 in = **63.5 x 7.9** | 19.7 mm clearance on the diameter |
| M20 if the 3/4 row were used | 3/4 | 33.3 | 50.8 x 6.4 | rod 20 > 19.05: outside the row; 13.3 clearance |
| 7/8 in (22.2) | 7/8 | 39.7 | 63.5 x 7.9 | |
| **M24** (engine rule) | 1 in (next inch size up) | 1-13/16 in = **46.0** | 3 in x 3/8 in = **76.2 x 9.5** | 22 mm clearance |
| M24 if the 7/8 row were used | 7/8 | 39.7 | 63.5 x 7.9 | rod 24 > 22.2: outside the row |
| 1 in (25.4) | 1 | 46.0 | 76.2 x 9.5 | |

The 50 x 50 x 6 washer in 7.2 is close to the 3/4 in row (50.8 x 6.4). Under it, a 39.7 hole leaves (50 - 39.7) / 2 =
5.2 mm of washer on each side of the hole (Claude's arithmetic). D4 stays open.

### 7.2 Rods at 100 along the depth x 120 across (60 each side of the web centre), plate 370 x 250 (Claude's arithmetic, VERIFIED False; nothing changed)

Column d 320, bf 200, tf 10, tw 6; 5 mm fillets on the web and flanges; hole 39.7 in both cases (D4 open). Rod centres
at x = +-50 (along d), y = +-60 (across); plate edges at x = +-185, y = +-125; web faces y = +-3; flange inner faces
x = +-150.

| Distance | Today (80 x 100), washer 63.5 | 100 x 120, washer 63.5 x 63.5 x 7.9 | 100 x 120, washer 50 x 50 x 6 |
|---|---|---|---|
| Rod to plate edge, across (y) | 75 | **65** (125 - 60) | 65 |
| Rod to plate edge, along (x) | 145 | **135** (185 - 50) | 135 |
| Hole edge to plate edge, across / along | 55.2 / 125.2 | 45.2 / 115.2 | 45.2 / 115.2 |
| Washer to washer, along (same side of the web) | 16.5 | **36.5** (100 - 63.5) | **50** (100 - 50) |
| Washer to washer, across the web | 36.5 | 56.5 (120 - 63.5) | 70 (120 - 50) |
| Washer to web weld toe | 10.3 | **20.3** (60 - 3 - 31.75 - 5) | **27** (60 - 3 - 25 - 5) |
| Washer to flange weld toe | 73.3 | **63.3** (150 - 50 - 31.75 - 5) | **70** (150 - 50 - 25 - 5) |
| Washer to plate edge, across / along | 43.3 / 113.3 | **33.3 / 103.3** (65 - 31.75; 135 - 31.75) | **40 / 110** (65 - 25; 135 - 25) |
| Rod spacing >= 4 d = 80 (engine rule) | 80 / 100 | 100 / 120: yes | yes |
| Fits between the flanges (s/2 + c <= d/2 - tf) | 40 + 45 = 85 <= 150 | 50 + 45 = 95 <= 150: yes | yes |

Not evaluated here (no code run):
- The rods move 10 mm further from the web: rod to web face 47 -> 57. That raises the inside-rod plate bending (today t
  needed 7.2-9.6 against 12 supplied).
- Every washer stays inside the flange width: rod y 60 + 31.75 = 91.75 < 100 (50 x 50: 85 < 100).
- With 120 across, c = 45 (rod centre to a steel face) is not the governing clearance any more: the rod centre is 57 from
  the web face.

### 7.3 The plate stock lists the engine uses

| Used for | Thicknesses (mm) | File |
|---|---|---|
| End plates, transverse and diagonal stiffeners | 12, 15, 16, 18, 20, 22, 25, 30, 35, 40, 50 | `engine/connections/endplates.py` line 93, `EndPlateSettings.plate_stock` |
| Shear lug (welds step) | 12, 15, 16, 18, 20, 22, 25, 30, 35, 40, 50 | `engine/connections/welds.py` line 98, `WeldSettings.plate_stock` |
| Base plates | 12, 16, 20, 25, 30, 32, 35, 40, 45, 50, 60, 70 | `bimsteelauto_connections/baseplate.py` `DEFAULT_PLATE_PALETTE` (the pinned library), used in `engine/connections/baseplates.py` line 372 |
| Built-up member flanges and webs (sizing, not connections) | 6, 8, 10, 12, 14, 16, 18, 20, 22, 25 | `engine/design/sizing.py` line 47, `PLATES` |

The base plate list has no 15 or 18 mm, while the end plate list has both. Cap plates (PL10) and the wind-column top clip
(PL10) are not taken from any list (user value / step 5d).

## 8. F2 build plan (proposal, no code; user 2026-12-06)

Basis:
- Step 7 decisions 1-8, N1-N13, and section 3 of this report.
- The last full run, at `b11012b3` (2026-12-06): engine 384 passed (2 541 s, cached runner), app 29 of 29 files, UI smoke
  6 steps ok.
- Every step:
  - one stop-rule step;
  - the full engine suite after an engine change, the app suite and the UI smoke after an app change;
  - every changed expected value reported old -> new before it is edited;
  - commit when green, on `fast-track`;
  - no merge into main.

Column parts first. "Blocked by" names the user's open inputs:
- J3.3M = the AISC J3.3M page (hole 27);
- CAT = the washer / nut catalogue (N10 lengths);
- D4 = anchor hole and plate washer;
- D5 = the clip slot plate washer;
- D6 = anchor rod length;
- A / B = the user's A1-A12 / B1-B9.

A value not yet confirmed can still be modelled when its row is approved: it carries VERIFIED False and NOT FOR ISSUE. A
part with no approved size is NOT MODELLED (N9).

1. **Engine part list for the column parts** (`engine/connections/parts.py`, `POST /peb/connections`, N1; converts
   results only, no new design).
   - Parts, per frame column:
     - base plate (`app_params` already in the base result);
     - 4 anchor holes;
     - 4 plate washers;
     - knee column-flange holes;
     - transverse stiffener pair at both rafter flange levels;
     - the diagonal pair (interior knees);
     - the wind-column cap plate (existing, F1);
     - weld rows.
   - Each part carries its member id, assembly host, position in model axes (one conversion function, CLAUDE.md), status
     and flags.
   - Decisions: approve the N9 rows for these parts (3.3, 3.4, 3.5).
   - Tests:
     - positions longhand from the column coordinates for one end and one interior column;
     - counts against the engine results (10 base plates, 40 rod holes; 20 stiffener pairs (4 x PL12 + 6 x PL15 knees x 2
       levels); 6 diagonal pairs);
     - negative control: a building with no knee stiffeners gives none.
   - Blocked by: the N9 approval only. D4 can stay flagged.
2. **Base plate and anchor holes in the app**: DetailCraft's own `baseplate` connection with the engine's parameters
   (decision 2a; the anchor bolt plan comes with it), attached to the column assembly.
   - Parts: plate 370 x 250 x 12 (sized) / 375 x 300 x 12 (placeholder), 4 holes, 4 plate washers welded to the plate
     (user 2026-11-11), the column weld 5 mm all round.
   - Decisions:
     - **D4** (hole 39.7 / 33.3, washer 63.5 / 50.8);
     - the rod layout (80 x 100 today, or 100 x 120, 7.2);
     - **D6**: until it is decided, the anchor rods are NOT MODELLED (holes only), or rods without a length are refused.
   - Tests:
     - plate outline and the 4 hole centres against 6.1 / 7.2 longhand;
     - hole and washer from the engine row, not hard-coded;
     - the BOM base-plate row and weight (370 x 250 x 12 x 7.85e-6 = 8.71 kg gross);
     - negative control: a placeholder building gives 375 x 300.
   - Blocked by: D4 (holes and washers flagged until decided), D6 (rods).
3. **Knee, column side**: holes in the column outer flange matching the knee end plate, the transverse stiffeners (PL12
   end knees, PL15 interior, 90 wide, full depth 469.2, corner clip 20) and the diagonal pair (PL12, interior knees), with
   their weld rows (stiffener to flange 5 or 10, to web 5; diagonal 5).
   - Decisions: confirm the corner clip 20 (a Claude default).
   - Tests:
     - stiffener positions at the rafter flange levels (in the cut plane, 1/cos as in `detailing.py`);
     - holes in line with the end plate rows (h_rows 532.4 / 442.4);
     - a zero-overlap check against the column flanges and web (N3, locally);
     - negative control: one stiffener moved 2 mm is caught.
   - Blocked by: J3.3M (hole 27, flagged until confirmed).
4. **Knee end plate and its bolts**: plate 18 x 250 x 650 (4E, d / cos + 2 x 76), 8 x M24 8.8 x 60 with an ISO 4032 nut
   and one ISO 7089 washer under the nut (N10), welds 8 (flanges) / 5 (web).
   - **Decision: which assembly owns the knee end plate.** Claude's reading: the RAFTER (it is welded to the rafter end
     and bolted to the column flange, which carries only holes). If so this step adds to the column only the holes and the
     bolts, and the plate itself comes with the rafter parts after step 8.
   - Tests:
     - bolt length = grip 28 + 4 + 21.5 + 6 -> 60;
     - BOM bolt / nut / washer counts per knee (8 / 8 / 8);
     - negative control: a 55 mm bolt is refused (projection < 2 threads).
   - Blocked by: J3.3M (hole), CAT (lengths VERIFIED False until the catalogue).
5. **Cap plates**: the wind-column cap plate PL10 x 190 x 356 exists (F1, NOT DESIGNED; user CONFIRMED PL10 2026-11-05);
   its weld size is blank (**D8**). Frame columns: the engine has no frame-column cap plate (the knee end plate closes the
   column top in a vertical-plate knee).
   - **Decision:** is a frame-column cap plate wanted? Today it would be NOT MODELLED (no size in N9).
   - Tests: the cap plate weld row appears only when D8 is given; negative control: blank D8 -> "weld NOT DESIGNED" note,
     no invented leg.
   - Blocked by: D8 (and a size, if a frame cap plate is wanted).
6. **Welds as rows**: every column part gets its weld rows (type, leg, length, faces, shop / site) on the part and in the
   assembly BOM.
   - Decisions: how welds appear (symbols on assembly sheets or a weld list only: an A / B topic).
   - Tests: weld lengths longhand (base weld 788 + 600 = 1 388 mm per frame base, from the weld result); negative control:
     a part with no weld result gets no row.
   - Blocked by: A / B (presentation); the rows themselves are not blocked.
7. **Attach every column part to the column assembly, marks and flags**: the F1 attach hook (attachTo + weld rows); part
   marks; status and NOT DESIGNED / NOT FOR ISSUE flags carried to BOM, NC header and IFC (decision 6).
   - Tests:
     - Select assembly on F2-CA lists the column plus every new part (count from the BOM);
     - the BOM row of the column assembly old -> new (reported first);
     - every other assembly unchanged (negative control: the sheet hashes of the other 40+ sheets);
     - no new clash on the column parts (N3 locally; full closure is F2d).
   - Blocked by: A / B (marks, materials).
8. **One-column preview on the existing upstream assembly sheet, NOT FOR ISSUE**: F2-CA (interior frame column) on
   DetailCraft's `assemblySheet` as it is today (F3 extends it later).
   - It shows the column with its base plate, anchor holes, stiffeners, diagonal, knee holes, weld rows and the BOM; the
     title block is forced to NOT FOR ISSUE and the sheet cannot be set to "For fabrication".
   - Tests:
     - the F2-CA sheet hash old -> new (reported first);
     - every other sheet unchanged;
     - the forced banner;
     - a UI smoke step that opens the sheet;
     - negative control: an end column (F1-CA, PL12 stiffeners, no diagonal) differs from F2-CA in exactly those parts.
   - Blocked by: nothing beyond the earlier steps; the user reviews the sheet in the browser before the rafter parts start.

After the column (not detailed yet, same pattern):
- rafter parts: knee end plate (if step 4 assigns it there), splice and ridge plates with the flush height rule (320 /
  325 / 475), their bolts;
- the wind-column top clip (PL10 x 150, its height **D7**, slot plate washer **D5**);
- the complete BOM bolt list (decision 5);
- F2c items 18 / 20;
- F2d item 19 and the clash and gap closure on building1, building1-apex and TEST-WH-30x45 (local only, N12).

**Blocking matrix:**

| Input | Steps it blocks | Without it |
|---|---|---|
| AISC J3.3M page | 3, 4 | hole 27 modelled, VERIFIED False |
| Washer / nut catalogue | 4 | lengths 60 / 70 / 60 / 40 modelled, VERIFIED False |
| D4 anchor hole / plate washer | 2 | 39.7 / 63.5 x 7.9 modelled flagged, or wait |
| D5 slot plate washer | wind-column clip (after 8) | clip slots without a plate washer, NOT MODELLED washer |
| D6 anchor rod length | 2 (rods) | holes only, rods NOT MODELLED |
| A1-A12 / B1-B9 | 6 (weld presentation), 7 (marks, materials); contents not on this PC | Claude cannot say which item answers which; bring them before step 6 |
| N9 row approvals | 1-5 | parts without an approved row are NOT MODELLED |

## 9. F2 step 1 - column parts (2026-12-06)

Status: 9.1 - 9.5 are the first round (stopped at the stop rule); 9.6 - 9.10 the user's decisions and what was built.

User decisions 2026-12-06:
- rods 100 along x 120 across with the washer 63.5 x 63.5 x 7.9;
- D4, hole 27 and the bolt lengths kept as they are, flagged VERIFIED False;
- the 20 mm stiffener corner clip approved;
- the knee end plate belongs to the RAFTER assembly (the column gets the holes and the bolts);
- frame-column cap plate: yes, NOT DESIGNED, footprint = the column, thickness proposed below.

### 9.1 The existing base plate check with rods 100 x 120 (no pedestal, as the buildings are; old -> new)

Run with the existing code, only the frame-base rod spacing changed (scratch wrapper, no repo change):

| Fixture | Bases | Rods | t needed, inside-rod plate | t bearing / DG 1 | t supplied | Status | Rod steel U max |
|---|---|---|---|---|---|---|---|
| building1-sized | F1 / F5 -BA | 80 x 100 -> 100 x 120 | 8.05 -> 7.99 | 12 -> 12 | 12 -> 12 | unchanged (PLATE DESIGNED - ANCHORS NOT EVALUATED) | 0.2803 -> 0.2803 |
| building1-sized | F1 / F5 -BB | same | 7.20 -> 7.15 | 12 | 12 | unchanged | 0.2803 |
| building1-sized | F2-F4 A / B | same | 9.63 -> 9.56 | 12 | 12 | unchanged | 0.5296 |
| building1-apex | F1 / F5 -BA | same | 8.05 -> 7.99 | 12 | 12 | unchanged | 0.2751 |
| building1-apex | F1 / F5 -BB | same | 7.20 -> 7.15 | 12 | 12 | unchanged | 0.2751 |
| building1-apex | F2-F4 A / B | same | 9.62 -> 9.56 | 12 | 12 | unchanged | 0.5189 |

The plate gets thinner, not thicker. The model is t ~ sqrt(lever / b_eff), with b_eff = (2 lever + s_along) / 2:
- 80 x 100: lever 47, b_eff 87, 47/87 = 0.540;
- 100 x 120: lever 57, b_eff 107, 57/107 = 0.533;
- so 9.63 x sqrt(0.533 / 0.540) = 9.56 (Claude's longhand; matches the engine).

Wind-column bases keep the rule (65 x 90).

### 9.2 What moved past the stop rule (why this step stopped)

The engine now uses 100 x 120 as the frame-base DEFAULT (`BaseSettings.frame_rods`, a minimum: each spacing = max(the rule,
the setting), so M27+ keep the rule). On the buildings (no pedestal) nothing changes beyond 9.1. **With a pedestal, the
existing test `test_baseplates.py::test_building_1_bases` (building 1, PLACEHOLDER frames, the test's small pedestal 600 x
500 x 700) changes status:**

| Bases | Old (80 x 100) | New (100 x 120) | Governing |
|---|---|---|---|
| F1-BA, F1-BB, F5-BA, F5-BB (end frames) | DESIGNED | **DESIGNED WITH ANCHOR REINFORCEMENT - DEVELOPMENT NOT EVALUATED** (1 hairpin) | 17.7.2 shear breakout U 0.984 -> 1.010 |
| F2-F4 A / B (interior frames) | WITH ANCHOR REINFORCEMENT (1 hairpin) | same (1 hairpin) | U 1.795 -> 1.841 |
| Counts | DESIGNED 10, WITH REINFORCEMENT 6 | **DESIGNED 6, WITH REINFORCEMENT 10** | |

Why: the rods move 10 mm towards the pedestal edge in the shear direction. The edge distance along the column depth goes
(600 - 80) / 2 = 260 -> (600 - 100) / 2 = 250 (Claude's arithmetic; the breakout itself is the library's).

Three more existing tests (`test_baseplates.py`: no pedestal, small pedestal, St 37) pin longhand on the RULE layout (lever
46, b_eff 86). They now build their settings with `RULE()` = `BaseSettings(frame_rods=None)`, so their expected values are
unchanged. Under the new default their values would be:
- inside-plate t 9.055 -> 8.999;
- the small-pedestal interaction 0.885 -> 0.878;
- the St 37 t 11.120 -> 11.052.

**Decision for the user:**
- (a) accept 100 x 120 as the default and the old -> new above: the slow test's counts become DESIGNED 6 / WITH
  REINFORCEMENT 10;
- (b) keep the rule as the default and set 100 x 120 per building;
- (c) another layout.

### 9.3 N9 rows for the column parts (for approval)

| Part | Size / value | Source | Status in the part list |
|---|---|---|---|
| Frame base plate | 370 x 250 x 12 S355JR (sized; 375 x 300 x 12 on placeholder frames) | engine (plate rule, t from the checks) | MODELLED |
| Frame anchor holes | 4 x 39.7 at 100 (along d) x 120 (across) | user 2026-12-06 (layout); D4 rule, VERIFIED False | MODELLED |
| Frame plate washers | 63.5 x 63.5 x 7.9, welded to the plate; washer hole **blank**; washer weld **blank** | DG 1 by the next inch size (D4), user 2026-11-11 (welded) | MODELLED, hole and weld leg blank |
| Wind-column base plate | 370 x 200 x 12, 4 x 33.3 at 65 x 90, washers 50.8 x 6.3 | engine rule | MODELLED |
| Column to base plate weld | 5 mm double fillets, both faces of both flanges and the web (frame 788 + 600 = 1 388 mm; wind 588 + 600 = 1 188) | engine (welds) | MODELLED (weld row) |
| Anchor rods | M20 / M16 ISO 4.6 headed, length **blank** | D6 | NOT MODELLED |
| Knee column-flange holes | 8 x 27 (M24) in line with the rafter end plate rows | J3.3M VERIFIED False | NOT MODELLED: K1 / K2 (9.4) |
| Knee bolts (on the column, user 2026-12-06) | 8 x M24 8.8 x 60, ISO 4032 nut, one ISO 7089 washer under the nut | N10 approved, VERIFIED False | NOT MODELLED: K1 / K2 |
| Transverse stiffeners | PL12 end knees / PL15 interior, bs 90, full depth 469.2, corner clip 20 (approved); welds 5 / 5 (end), 10 / 5 (interior) | engine | NOT MODELLED: K1 (the top pair sits at the rafter top flange level = the column top today) |
| Panel-zone diagonal pair | PL12, bs 90, interior knees; welds 5 | engine | NOT MODELLED: K1 / K2 |
| Frame-column cap plate | footprint = the column top (d 495 x bf 200 on the sized frames, on the roof slope), NOT DESIGNED; thickness **proposal below**; weld **blank** | user 2026-12-06 (wanted) | NOT MODELLED: K1 and the thickness approval |

**Cap plate thickness proposal (Claude, for the user's approval).** It depends on K1:

- **PL12 if the column is extended above the rafter (K1 option a)**, so the cap plate only closes the column top.
  - 12 is the smallest plate in the engine's end-plate / stiffener stock, so no new thickness is added to the shop list.
  - It is thicker than the column flange (tf 10), so the cap-to-flange fillet is sized by the flange.
  - The wind-column cap is PL10, a user value for a 150-wide flange.
- **If the column stays cut on the roof line (no extension)**, the cap plate sits at the rafter top flange level. It then
  is the top transverse stiffener and must be at least the stiffener: **PL12 on the end frames, PL15 on the interior
  frames**.

### 9.4 Knee geometry findings (found while setting out the column parts; need the user's decision)

Building1-sized, interior knee F2-KA: rafter d 495 on a 1:10 slope (cos 0.995); 4E end plate 18 x 250 x 650; bolt rows
40 beyond each flange face; extension 76. Claude's arithmetic from the generator geometry (`builtup_frame.py`: column
line = the OUTER flange face, outer flange straight, inner flange tapered web 300 -> 475 over 6 000 mm; the column top
follows the roof line; the rafter starts at the column inner face with its top flange face on the roof line):

- **K1 - the top bolt row and the top extension are above the column top.** The column top at its inner face is z 6
  049.5, the rafter's top flange face. The 4E top (tension under -M, the gravity case) row is 40 mm above it (z 6 089.5),
  and the plate top is at z 6 125.5. There is no column flange there to bolt to: 2 of the 8 bolts and the 76 mm
  extension have nothing behind them. Options:
  - (a) extend the frame columns above the roof line by at least the extension (column top at the inner face >= z 6 126;
    the cap plate then closes the extended top; the purlin / sheeting clearance over it must be checked);
  - (b) make the knee's top side flush (4E bottom only, or a flush top): a knee re-design, engine values change (stop rule);
  - (c) another knee type.
- **K2 - the plumb end plate does not sit on the tapered column flange.** The column's inner flange face leans 175 / 6 000
  (1.67 deg). The plate face is plumb at y 495 and touches the column only at the eave. At the plate bottom (z 5 476) the
  flange face is at y = 320 + 175 x 5 476 / 6 000 = 479.7, a **15.3 mm wedge gap** (N3 allows 1 mm). Options:
  - (a) a straight (untapered) inner flange over the knee zone (the column ends in a short prismatic segment);
  - (b) the rafter end plate cut to the column taper (not plumb);
  - (c) a tapered shim (not usual practice).

Both also apply to the apex fixture and to every tapered column in the generator. Until the user decides, the knee
column parts and the frame cap plates are listed NOT MODELLED with these reasons.

### 9.5 What was built (on the local branch `f2-step1`, NOT on `fast-track`, not pushed)

- `engine/connections/parts.py` (new): `depth_frame` (the one rotation reading), `base_parts`, `column_parts`. For each
  column base:
  - the base plate with its 4 anchor holes, and 4 plate washers;
  - weld rows: the column weld, and the washer welds (leg blank);
  - NOT MODELLED entries: rods (D6), knee column parts (K1 / K2), frame cap plates (K1 + thickness).
- `engine/connections/baseplates.py`:
  - `BaseSettings.frame_rods = (100, 120)` (a minimum);
  - `frame_rod_layout()` (refuses a layout that does not fit between the flanges).
- `engine/tests/test_parts.py` (new, 7 tests, all passing). Hand-worked positions:
  - F2-BA centre (6000, 160, -6), holes (6060, 110) ... (5940, 210), edge 135 / 65;
  - F2-BB centre (6000, 23840);
  - WF1 centre (58, 6000), holes (25.5, 5955) ...
  - Checked against the generator's own cap plates and rafter starts: the base plate centres are the cap plate centres,
    and the rafter starts sit at 495 from the column line.
  - Base welds longhand (1 388 / 1 188).
  - t_inside by the longhand ratio.
  - Negative controls: frame_rods None -> 80 x 100 holes; a flipped rotation -> y -160; rods that do not fit -> 10 frame
    bases NOT MODELLED.
- `engine/tests/test_baseplates.py`: `RULE()` for the 4 rule-longhand calls; `test_building_1_bases` left as it was and
  FAILING (9.2). (Superseded: 9.6, decision 1.)

### 9.6 The user's decisions (2026-12-06, three rounds)

1. **Frame rods 100 x 120 as the default (a minimum), option (a).** `test_building_1_bases` takes the new values; old -> new:
   the end-frame bases F1 / F5 go DESIGNED -> DESIGNED WITH ANCHOR REINFORCEMENT - DEVELOPMENT NOT EVALUATED, 17.7.2 shear
   breakout U 0.984 -> 1.010; counts DESIGNED 10 / WITH REINFORCEMENT 6 -> 6 / 10 (building 1, placeholder frames, the
   test's small pedestal 600 x 500 x 700). The three longhand tests stay on the rule (`RULE()`); a new test
   (`test_new_default_frame_rods_by_hand`) works the new default by hand: inside-plate t 9.055 -> 8.999, St 37 11.120 ->
   11.052 (ratio sqrt((56/106)/(46/86)) = 0.99383), interaction 0.885 -> 0.878 (hef' 173.33 -> 166.67, ANco 270 400 ->
   250 000, psi_ed 0.93077 -> 0.928: breakout x 1.01677, 90.35 -> 91.87).
2. **K1 option (a), then the stepped top.** Only the INNER part of the column (web + inner flange) is extended above the
   roof line, from a step at q = 100 (from the outer flange face) to the inner face; the column top at the inner face =
   the end plate top rounded up to 5 mm (6 130; +80.5). The outer part (q 0 - 100) is closed by a second cap at the roof
   line; the eave strut and sheeting do not change. Detailing only: the analysis, the member lengths it uses and every
   design value unchanged (proved: 9.9).
3. **K2 option (b).** The rafter end plate lies on the column's tapered inner flange: 1.657 deg from plumb; the rafter
   start cut 0.1 -> 0.129304 (5.71 -> 7.37 deg from the rafter normal); gap 16.6 -> 0 (N3: <= 1 mm). End plate **655**
   for detailing (651.1 needed to keep 76 above and below; the bottom extension becomes 79.9). Design values unchanged.
4. **Caps:** inner cap PL12 over the extension; outer cap (q 0 - 100) top on the roof line. Both NOT DESIGNED; welds 5 mm
   fillet all round, marked "J2.4 MINIMUM, NOT DESIGNED" (J2.4 in Unverified sources, VERIFIED False).
5. **Option A (stiffener and outer cap in one plane at the roof line):** the outer cap is the outer end of the top
   stiffener and takes its thickness (PL15 interior, PL12 end frames); from the step to the inner flange the stiffener
   pair runs in the same plane, top flush with the rafter top flange face. Its centre is then **2.5 mm (PL15) / 1 mm
   (PL12) below the flange centreline: Claude's judgement, VERIFIED False.**
6. **Knee transverse stiffeners parallel to and in line with the rafter flanges** (confirmed).
7. **The eave strut cleat with no column steel behind it** goes to HANDOVER open item 28 (not fixed now).

Corrected value: the plumb plate's gap is **16.6 mm**, not 15.3 (9.4 used the analysis taper 175 / 6 000; the drawn
flange runs 175 over 6 049 to the cut top).

### 9.7 Stepped top (approved 2026-12-06)

```
                                         inner cap PL12, top 6142.1 at the inner face, parallel to the roof
                              +==========================+   (sheeting underside there 6250.7 -> 108 clear)
   eave strut C200x65         |  extension 80.5           |##|  end plate top 6125.5
   (unchanged)    ___         |  web + inner flange only  |##|
           ______/   \___     | web edge at y = 100       |##|
   cleat  |  C200 on the  |   |   (step)                  |##|
   PL8 -> | outer cap     | 67.7 clear                    |##|
 =========|===============|===+----- roof line (1:10) -----|##|===== rafter top flange
   y -58  -52   0        32.3 100                        497.3
          outer cap (= the top stiffener's outer end), y 0..100, TOP ON THE ROOF LINE: the strut bears on it
```

Eave strut (from `secondary.py`: section centred on s = 0, bottom on the roof line): y -52.2 ... +32.3; its cleat y -58.2
... -32.3. Clear to the extension 67.7. Column mass per column (the app's own weighing, builtup.js plateWeights: old 299.08
kg): end frames 299.08 -> 301.57 (+2.49, outer drop 12.06), interior 299.08 -> 301.51 (+2.43, outer drop 15.08); 10
columns (4 end, 6 interior) +24.5 kg. Caps: inner PL12 399.3 x 200 (7.52 kg), outer 100.5 x 200 (PL12 1.89 / PL15 2.37 kg).

### 9.8 The existing end plate check with the detailed geometry (report only; design values stay as they are)

Inputs changed: the plate on the seat (cut 0.1 -> 0.1293; depth in the plate plane 497.5 -> 499.1, the bolt-row levers
1.65 longer) and plate 655. All 10 knees of each fixture stay DESIGNED; **plate t 18 -> 18**; bolts M24 8.8, welds 8 / 5
unchanged. **No value went up.**

| Largest over the knees | Sized old -> new | Apex old -> new |
|---|---|---|
| Bolts, top in tension (-M) | 0.8640 -> 0.8611 | 0.8458 -> 0.8430 |
| Bolts, bottom in tension (+M) | 0.5859 -> 0.5841 | 0.5779 -> 0.5761 |
| Plate bending -M / +M | 0.6993 -> 0.6969 / 0.4743 -> 0.4727 | 0.6846 -> 0.6822 / 0.4678 -> 0.4662 |
| Prying -M / +M | 0.9389 -> 0.9358 / 0.6367 -> 0.6348 | 0.9191 -> 0.9161 / 0.6280 -> 0.6261 |
| Bolt shear / bearing | 0.5468 -> 0.5468 | 0.5468 -> 0.5468 |
| Web shear weld | 0.5443 -> 0.5415 | same |
| Stiffener weld to flange | 0.9947 -> 0.9905 | same |
| Stiffener t_req (stock unchanged) | 13.50 -> 13.44 (PL15) | 13.17 -> 13.11 |
| Panel zone (diagonal still needed) | 1.2503 -> 1.2462 | 1.2240 -> 1.2200 |
| Diagonal end weld | 0.5336 -> 0.5257 | 0.4776 -> 0.4697 |
| Yp | 4 736.8 -> 4 753.2 | same |

- de kept 36 at both ends in the table (as designed). With the real bottom edge 39.9: +M prying about 0.632; bolt
  shear 0.466 if the bottom edge governs.
- The unstiffened column-side checks (above 1, closed by the stiffeners) drop about 0.3 % (largest 16.79 -> 16.74).
- What this cannot close: the existing check models the joint only through the cut angle; VERIFIED False.
- Script and output (not committed): `D:\Manafe3-pending\f2s1\ep-tilt.py`, `ep-tilt.txt`.

### 9.9 What was built (F2 step 1, branch `f2-step1`)

- `engine/connections/parts.py`, per frame column with a DESIGNED knee end plate result:
  - **column top** (reported, the column itself): step q 100, extension 80.5, top 6 130 at the inner face, outer part
    lowered by the outer cap's thickness (12.06 / 15.08), lengths and mass old -> new (9.7);
  - **inner cap** PL12 x 200 x 399.3 and **outer cap** PL12 / PL15 x 200 x 100.5 (option A), welds 5 "J2.4 MINIMUM,
    NOT DESIGNED"; the outer cap's weld takes max(5, the top stiffener's designed flange weld) = 10 on interior knees,
    because it is the stiffener's outer end (Claude's reading, VERIFIED False; the user said 5 for both caps - see below);
  - **top stiffener pair** from the step to the inner flange (PL15 interior: 386.7 long), top flush with the roof line;
    the joint to the outer cap at the step: weld BLANK, NOT DESIGNED;
  - **bottom stiffener pair** in line with and parallel to the rafter's bottom flange: **9.88 deg, not 1:10** - the
    haunch web tapers 475 -> 300 over 2 400, so its bottom flange lands at 5.71 + 4.17 deg (467.5 long, clip 20);
  - **diagonal pair** (interior knees, PL12 x 90): outer-top corner to inner-bottom corner, 629.6 long at 42.96 deg;
    cos theta 0.732 detailed against 0.7084 in the design (As_req needs cos theta: the detailed angle needs less area);
  - **8 holes 27** in the inner flange on the tilted plate's rows (z 6 089.48, 5 999.44, 5 600.65, 5 510.61; axes normal
    to the seat) and **8 bolts M24 8.8 x 60** (N10: 28 + 4 + 21.5 + 6 = 59.5 -> 60), ISO 4032 nut, one ISO 7089 washer,
    column assembly;
  - **rafter detail** (the rafter assembly's, listed, not a column part): end cut 0.1 -> 0.129304, end plate PL18 x 250
    x 655, its top and bottom points, gap 16.59 -> 0;
  - `apply_knee_detail(out, list)`: the generator output with `detail` on the 10 columns and 10 rafters.
- Tests `engine/tests/test_parts.py` (11): the set-out, caps, stiffeners, holes, bolts, side B mirror, weights against
  the app's own weighing (299.08) and a longhand difference, counts, welds; negative controls (no end plate result -> NOT
  MODELLED; one knee not DESIGNED -> only that knee NOT MODELLED; the plumb plate's 16.59 gap); and the **item-33-style
  Design test**: `check_building` on building1-sized with the detailing on the generator output equals the plain run
  byte for byte (both AISC, the API defaults); NEGATIVE CONTROL: the same 80.5 written into a field Design reads (the
  column's last segment length) changes the Design weight.
- The app does not draw the extension, the caps or the tilted plate yet (F2 step 2 onward).

**Departure from the user's words, for confirmation:** "cap plate welds (both caps): 5 mm". The outer cap is also the
top stiffener's outer end (option A); on interior knees the stiffener's flange weld is designed at 10 mm, so the outer
cap's weld is listed at max(5, 10) = 10 there (5 on the end frames). Say if it should be 5.

### 9.10 Unverified sources (this step)

- AISC 360-16 Table J2.4 minimum fillet (5 mm for a thinner part over 6 up to 13 mm): from memory, through
  `bimsteelauto_connections.min_weld_size` (not read from the printed table here).
- ISO 7089 M24 washer 4 mm, ISO 4032 M24 nut 21.5 mm, M24 pitch 3: memory (N10, VERIFIED False until the catalogue).
- The eave strut geometry read from `engine/peb/secondary.py` (section centred on its line, cleat at the back).

## 10. F2 batch 1 - steps 2, 3, 4, 5 and 8 (2026-12-08)

User 2026-12-06: F2 runs in batches; batch 1 = steps 2 - 5 and the one-column preview (8). User 2026-12-08: option (a)
for the knee set-out; detailing values written this week may move by up to 5 mm / 0.5 deg without a stop (listed here).

### 10.1 Option (a): the knee parts fitted to the rafter as the app draws it, no overlaps

The app draws the haunch's flanges from the rafter's start cut (builtup.js: the first segment's lines run from
x = 0.1 v); the engine's design line runs from x = 0, 3.5 mm off at the knee. The knee parts now follow the DRAWN
flanges (`RafterPlane` in `engine/connections/parts.py`), and every stiffener / diagonal is a square-ended rectangle set
back so no face overlaps another plate (`clear_span`); the gaps left at the ends are listed (`end_gap(s)`), F2d shapes
the ends. This replaces the accepted 9.88 deg / 42.96 deg (same rule: "in line with the drawn flange").

| Value (building1-sized, interior knee F2-KA) | Old | New | Approved in the option (a) table |
|---|---|---|---|
| Bottom stiffener angle | 9.881 deg | **9.798 deg** | yes |
| Bottom stiffener length | 467.47 | **464.65** | yes |
| Top stiffener length (lower face to the inner flange) | 386.68 | **385.71** | yes |
| Diagonal length / angle | 629.62 / 42.96 deg | **616.44 / 42.71 deg** | yes |
| Lower bolt rows z | 5 600.65 / 5 510.61 | **5 599.67 / 5 509.50** | yes |
| End plate bottom extension | 79.88 | **78.78** | yes |
| Rafter depth in the plate plane (detailing list only) | 499.12 | **500.22** (+1.10) | no: within the 5 mm rule |
| End gaps (new keys) | - | top stiffener 1.94; bottom 2.59 / 3.04; diagonal 11.08 / 10.45 | new |

Unchanged: the end plate 655, the top two bolt rows, the caps, the column top 6 130, the rafter cut 0.129304, every
design value (the Design result is still byte for byte the plain run: `test_design_result_identical_with_knee_detail`).
Independent checks: the angle by hand (5.7106 + atan(175 / 2 449)); the top stiffener longhand (lower face, square end
0.746 past the step); the bottom stiffener and diagonal lengths are `clear_span`'s own (regression values, VERIFIED False).

### 10.2 What was built

Engine:
- `POST /peb/connections` {building, loads}: generator, analysis, joints, bases, welds, end plates, then the part list
  (`column_parts`) + `base_connections` (the app's baseplate parameters from each base result's `app_params`, weld =
  the base weld's designed leg) + `y_shift`. Synchronous, nothing stored (`building_connection_parts`).
- Rafter detail `trim_start` {a, k}: the rafter's new start face x = a - k d (building1: a 18.167, k 0.129304).
- Fixtures for the app test: `fixtures/manafe3/building1-sized-result.json`, `building1-sized-connections.json`, tied to
  the engine by `test_connection_fixtures_match_the_engine`.

App (all in `app/manafe3/` except the hooks listed in MANAFE3-CHANGES.md):
- **Step 2, base plates:** `conn-parts.js` adds DetailCraft's OWN baseplate connection with the engine's parameters on
  every column (decision 2a); `engine-base.js` (hooked in build.js `buBasePlate`, only for bases listed in
  `state.m3conn`): the plate below the column (top = the column start, as the engine lists it), the plate washers
  welded (not loose), no anchor rods (NOT MODELLED, D6, said in Problems). Checked against the engine's part: centre
  (6000, 160, -6), the four holes 39.7, the washers at z 3.95. A base plate added by hand stays as upstream draws it
  (negative control).
- **Step 3, knee column side:** `bu.top` {step, ext, drop} in `builtup.js` (the web gets the step's two corners, the inner
  flange runs on along its line to the raised end face, the outer flange stops under the outer cap); the app's own
  weighing of F2-CA = the engine's 299.08 -> 301.51 kg. Stiffener pairs and diagonals as plate members welded to the
  column (`attach.js` role 'edge'). 8 holes 27 in the inner flange plate (member holes on face 'bottom';
  `builtup-parts.js` drills them in the flange plate; web holes are still reported, not built).
- **Step 4, end plate and bolts:** `bu.trim` {a, k}: the rafter's first segment starts on the end plate's face, its lines
  unchanged; the end plate PL18 x 250 x 655 as a plate member welded to the rafter (its assembly), mid-plane 9 mm off the
  seat, 8 holes 27 projected from the engine's hole points; each flange hole lines up with an end plate hole within
  0.05 mm (test); 8 bolts M24 8.8 x 60 per knee as model bolts, the column's phase.
- **Step 5, caps:** inner PL12 and outer (the top stiffener's t) as plate members on the column, NOT DESIGNED
  (role 'knee_cap', flagged m3nd).
- **Step 8, preview:** the upstream assembly sheet of ONE column (F2-CA) is drawn in Drawings, stamped "PREVIEW - NOT FOR
  ISSUE" (every other built-up assembly is still left out until Phase 6). PEB › "Connection parts (F2)…" runs it all
  as one undo step; running again replaces it; regenerating the building removes it.
- Tests: `tests/bin/test-manafe3-connparts.mjs` (30), `engine/tests/test_parts.py` (+3: base connections, fixtures,
  endpoint). UI smoke: a new step runs Connection parts on the smoke building and saves the preview sheet as PNG.

Preview: `docs/reports/f2-batch1-preview.png` - the UI smoke's building (Building... defaults, apex haunch ON), PEB ›
Connection parts (F2)… then Drawings, sheet A-C8 (C8 = the mark F2-CA shares with its identical columns, 5 off), the
upstream assembly sheet stamped PREVIEW - NOT FOR ISSUE. Found in the smoke and fixed: the preview column need not be
its mark's first instance (C8's first instance was another column).

### 10.3 Decisions taken for review (Claude's, all VERIFIED False)

| # | Decision | Why / what it rests on |
|---|---|---|
| 1 | Engine base plates drawn BELOW the column (plate top = the column start, z 0) | the engine's convention; the upstream path would put a built-up column's plate inside it by tp |
| 2 | Anchor rods not drawn; a Problems line says NOT MODELLED (D6) | no rod length without a pedestal (embedment NOT EVALUATED) |
| 3 | Plate washers welded to the plate (attached to the column), not loose | user 2026-11-11 (welded washers); upstream draws them loose |
| 4 | Washer hole = upstream's rod + 1/16 in (21.6 for M20) | the engine leaves it BLANK (no N9 value); upstream's DG 1 rule is used as drawn, to confirm |
| 5 | Base weld parameter = the base weld's designed leg (5) | welds result; weld rows proper are step 6 |
| 6 | Stiffeners and diagonals: square-ended rectangles set back for no overlap; clips 20 and end shapes not cut | the end gaps are listed for F2d |
| 7 | Stiffeners / diagonals attach edge-on: centre within b/2 + 1 mm of the column steel | attach.js 'edge'; caps and the end plate keep the face rule |
| 8 | End plate: mid-plane t/2 off the seat, welded to the rafter, material S355 | the engine lists no end plate material; S355 = the knee parts' |
| 9 | Knee bolts as model bolts (state.bolts), head on the end plate's outer face, axis into the column, the column's phase | the upstream assembly sheet lists only connection bolts: the preview does not list them |
| 10 | Rafter trim through the end plate's rafter-side face; the haunch lines kept | K2 (b), no change to the drawn haunch |
| 11 | Column holes placed at the flange mid-thickness; drilled square to the flange | the flange's own tilt is the plate's (1.657 deg) |
| 12 | Preview column F2-CA; the upstream sheet draws the web by its bounding box (the step is not in the outline) | built-up sheets proper are Phase 6 |
| 13 | Knee caps get their own role 'knee_cap' (not the generator's 'cap_plate') | removing the parts must not remove the generator's caps |
| 14 | Plate directions from the engine's 3-decimal unit vectors (plate ends within about 0.1 mm) | the part list's rounding |
| 15 | "Connection parts (F2)…" works on the model's first building | one building in the tests and the smoke |
| 16 | After it runs, Design shows its results out of date (the building's members changed) | design.js buildingKey; design values do not change (10.1) |

End run (2026-12-08, branch `f2-batch1`): engine 399 passed (396 + 3 new), app 30 of 30 files (+ test-manafe3-connparts,
31 checks), UI smoke ok (the new Connection parts step included).

### 10.4 Not closed by batch 1

- Weld rows (step 6) and marks (step 7): after the user's A / B answers.
- The plate washer hole, the rod length (D6), the bolt lengths (N10) and hole 27: still VERIFIED False.
- The preview is not a built-up assembly drawing (Phase 6); NOT FOR ISSUE.

## 11. F2 batch 2 (2026-12-08) - corrections done; rafter end plates and items 18 / 19 / 20 STOPPED

RESUME: rerun full tests, then merge batch 2 corrections; washer marks p2/p3 bug open; rafter end plate / items 18-20 question open; check GitHub 0/2

**2026-12-16 (cloud session, branch `claude/project-thread-8fz214` = `f2-batch2` + 1 commit):** washer marks p2/p3 FIXED
(`marks.js` rounding snapped to 6 decimals: the 40 washers are one mark; test connparts 1b with a negative control); the
item 19 dense clash pass is now OFF by default (`clashCheck(..., { thin: true })`): it was on in the WIP commit and failed
3 app test files (778 clashes vs 404). App 31 of 31 files. DetailCraft 0.14.2 is out: `docs/reports/detailcraft-0.14.md`
(report only). Still open: the rafter end plates (11.4 (2)), items 18 / 20, item 19 rules.

User 2026-12-08: batch 1 approved (`fast-track` 3ec8a25b); corrections #3, #6, #9, #16, #12; then the rafter end plates,
items 18 / 19 / 20 and a clash / gap test. Last fully uncached engine run: 2026-12-03 (381 passed, 3 032 s; 5 days, so
no new one was needed before the batch).

### 11.1 Done

- **#16 Design stays current after Connection parts.** `design.js` `buildingKey` reads `conn-parts.js` `designView`: the
  building without the connection plates, `bu.top` / `bu.trim`, the holes and base plates Connection parts put in. Tests:
  `test-manafe3-connparts.mjs` (same key, same Design request, same colours; NEGATIVE CONTROL: a rafter moved 10 mm is
  still out of date; the test fails 2 checks on the old `design.js`) and the UI smoke (Design, then Connection parts: the
  out-of-date banner stays hidden and a re-run gives the same summary and table text).
- **#3 Plate washers LOOSE, FIELD WELD.** Engine `parts.py`: each plate washer `loose: true`, `field_weld: true`, its weld
  row a site weld "after the rods are set" (leg still BLANK). App: kept loose (as upstream draws them), flagged; the column
  BOM part row reads `plate - LOOSE, FIELD WELD`, the BOM notes, the assembly sheet notes and the NC header say
  `LOOSE, FIELD WELD (shipped loose; welded to the base plate on site after the rods are set)`. The washers stay on the
  column assembly's list (shipped with it). NEGATIVE CONTROL: no shop part reads FIELD WELD.
- **#9 Knee bolts in the field bolt list.** They were already there: the BOM fasteners table has `M24 x 60 8.8, 80`
  (building1-sized), the report and the IFC read the same built bolts. Test added; NEGATIVE CONTROL: without the model's
  loose bolts the row is gone.
- **#6 Clips cut, ends shaped (F2d for the column knee).** Engine `shaped_span`: each stiffener / diagonal end is shaped
  through the thickness onto the faces it meets (one face: a bevel; the diagonal's corners: a V with its apex on the
  mid-plane, where the corner lies). Left gap / overlap at every end: **0.00** (was top 1.94, bottom 2.59 / 3.04,
  diagonal 11.08 / 10.45). The 20 mm clips at 45 deg on the web side: both ends of the bottom stiffeners and diagonals,
  the flange end of the top stiffeners (their other end butts the outer cap in its own plane). App: these plates are
  shaped plates (`member.m3spl`, `app/manafe3/shaped-plate.js`): drawn, clash-checked, exported to IFC (faceted brep),
  NC (the mid-thickness contour + a note with the end shifts) and marked with their shape. Independent check
  (`test-manafe3-connparts.mjs` 5b): every shaped end corner (both faces and mid-thickness) lies within 0.2 mm of the face
  of the app's own column flange, outer cap or bottom stiffener solid; NEGATIVE CONTROL: the same check on square ends
  finds the old gaps (> 4 mm). STB1 weight = (L x b - 2 clips) x t x 7850 by hand.
- **#12 (note for F3):** the built-up assembly sheet must draw the tapered web and the stepped column top (the preview
  draws the web by its bounding box). Also in HANDOVER (F3).

### 11.2 Old -> new (F2 detailing values; no design value, U or section changed)

| Value (building1-sized, F2-KA) | Old | New | Move |
|---|---|---|---|
| Top stiffener STT length (now at mid-thickness) | 385.71 | 386.68 | +0.97 |
| Bottom stiffener STB length | 464.65 | 467.46 | +2.81 |
| Diagonal DG length (corner to corner) | 616.44 | 627.20 | **+10.76 (ends +5.54 / +5.23 at mid-thickness)** |
| `end_gap(s)` reported | 1.94; 2.59 / 3.04; 11.08 / 10.45 | 0.00 (old values kept as `square_end_gap(s)`) | - |
| Weld rows to the web (L - clips) | from the old lengths | from the new lengths | same moves |
| Plate washers | welded (`loose: false`) | loose, FIELD WELD | #3 |

**Over the 5 mm line: the diagonal (+10.76).** It is the gap you asked to close (11.08 / 10.45): each end moves 5.2 -
5.5 mm at mid-thickness; the faces stay where they touched. Flagged rather than stopped because it is your correction's own
size; angle 42.71 deg unchanged.

### 11.3 Decisions taken for review (Claude's, all VERIFIED False)

| # | Decision | Why / what it rests on |
|---|---|---|
| 1 | Design's key leaves out exactly what Connection parts adds (its plates by role, `bu.top` / `bu.trim`, the holes and base plates listed in `m3conn`) | no design input changes (#16); any other edit still marks Design out of date |
| 2 | Loose washers keep their own part mark (FIELD WELD is part of the mark) | a shop-welded and a loose washer are not the same delivery |
| 3 | The loose washers stay listed on the column assembly | shipped with the column (as upstream); say if they belong on a loose-parts list instead |
| 4 | Ends shaped exactly (residual 0), not just under 1 mm | the shape is computed, not fitted |
| 5 | The diagonal ends are a V (two facets) with the apex on the mid-plane | both its corners lie on its centre line (batch 1 set-out) |
| 6 | Top stiffener: one clip only (flange end); the step end butts the outer cap | the outer cap is the stiffener's own outer end (option A) |
| 7 | Clip corner points are not moved by the end shaping | the clip's edge then varies by up to the end shift at the faces (5.5 mm on the diagonal) |
| 8 | The two plates of each pair are opposite hands: separate part marks | the shaped end turns the other way on the other side of the web |
| 9 | NC: the mid-thickness contour, the end shifts in a comment line | DSTV here carries no bevel; the shop cuts the bevel from the note |
| 10 | IFC: a faceted brep (`Brep`) for a shaped plate | an extrusion cannot carry a shaped end |
| 11 | Weight = the mean face area x t | exact for an end that shifts linearly through the thickness |
| 12 | Reported part length = the length at mid-thickness | it is the length on the centre line the set-out uses |

### 11.4 STOPPED - your word needed

**(2) Ridge and splice end plates - blocked: the flush rule and the engine's design disagree.** The engine checks each
ridge / splice on two sides (building1-sized, all 15 joints the same): the top side (-M) as DG 16 flush four-bolt, rows
h 265 / 193 (pf 40, pb 72), and the bottom side (+M) as **4E: rows h 355 / 265 (ridge 356.6 / 266.5 in the plate's plane), an
extension of 76 mm below the bottom flange** (pfo 40 + de 36); t 18, M24. A flush plate of the member's depth (your D1 rule: splice 320, building1 ridge 325) cannot hold
the +M row at h 355 (40 mm below the bottom flange). Options:
- (a) plate = depth + the designed bottom extension: splice 320 + 76 = 396 -> 400; building1 ridge 321.6 + 76.4 = 398 ->
  400 (Claude's arithmetic, VERIFIED False); 8 bolts per joint (2 flush rows at the top, 2 rows at the bottom). Changes D1.
- (b) keep the flush plates (320 / 325 / 475) and have the engine design the +M side as flush too: an engine design change
  (stop rule: values change).
Nothing of step 2 was built. The apex fixture was not checked here.

**(3) Items 18 and 20 - stop rule.** Moving the flange brace ends (item 20: off the purlin web centre line to bear on one
web face; item 18: 25 mm clear of the cap plate) changes the brace lengths, which the engine uses in the stability-brace
checks (U), the CFS checks and the secondary steel weight (`stability_braces.py`, `cfs_checks.py`,
`secondary_weight.py`). Keeping the engine's work points and shortening the brace only in the app would still change
pre-F2 app test values (part lengths, weights, BOM). Not started. Your choice: allow those value changes (listed old ->
new), or a detailing-only rule.

**(3) Item 19 - fixed in a branch patch, NOT merged; it opens new clashes.** The fix (a dense second pass for pairs with
an element under 2 (tol + 1), depth = depth in one + depth in the other; parallel pairs 3 stations) passes its own test
(a 2 mm web crossed by a 5 mm plate at 45 deg in 61 alignments: 48 found only by the new pass, 13 by the old; two 2 mm
webs crossing: depth 2; NEGATIVE CONTROLS: 400 mm clear and a 0.5 mm face overlap give none, 1.5 mm gives 1.5). On
building1-apex it raises the clashes from 524 to 902 and the check time from 4.5 s to 41 s. The 378 new ones:

| Pair | New | What it is |
|---|---|---|
| flange brace x purlin / girt / gable girt / ridge purlin | 60 + 28 + 64 + 12 | item 20 itself |
| purlin / ridge purlin x sag rod | 72 + 8 | the rods pass the webs where the holes are not modelled |
| purlin x purlin, girt x girt, gable girt x gable girt / girt, ridge purlin x ridge purlin | 54 + 24 + 26 + 16 + 6 | the lapped Z / C sections overlap 1 - 2 mm at their laps |
| ridge purlin x ridge tie | 8 | to look at |

These are clashes I cannot close without your rules (sag-rod holes, lap nesting, item 20), so the patch waits:
`D:\Manafe3-pending\f2b2\item19-clash.patch` and `test-manafe3-clash-thin.mjs` (also committed on `f2-batch2` as WIP,
after the merge). The 41 s also needs work before it goes into the app.

**(4) The clash / gap test** (building1, building1-sized, apex: no overlap > 1 mm, nothing hidden) depends on (2), (3)
and item 19: not written.

### 11.5 End run

Interrupted (user pause, 2026-12-08): app 30 of 30 files, UI smoke ok (preview docs/reports/f2-batch2-preview.png); the full engine run was stopped before it finished (test_parts.py alone: 14 passed). Not merged.

## Not closed by this report

- What clock speed the 191 s smoke ran at (not sampled then).
- Whether the cached suite gives 381 passed on `fast-track` (not run: report only).
- Every N9 / N10 value: VERIFIED False until checked against an independent source or your documents.

## 12. Ridge and splice end plates, option (a) (2026-12-16, cloud session)

User 2026-12-16 (through the project chat: "answer as an expert PEB detailer" -> option (a)). The plate is flush at the top
and runs to the engine's DESIGNED 4E extension below the bottom flange; length = depth in the plate's plane + that
extension, rounded up to 5. **No design value changes:** bolt rows are the design's h rows (DG 4 / DG 16: h from the
compression flange's centre), t, bp, g, hole, bolt from the end plate result; the weld rows are the result's (flanges double
fillet 8, web 5 over the tension zones, CJP for the shear between them), status DESIGNED.

| Value | Old (D1 flush rule, 2026-12-03) | New (option (a)) |
|---|---|---|
| Splice plate, building1-sized | 320 (not built) | **400** (320 + 76 = 396 -> 400), PL18x250 |
| Ridge plate, building1-sized | 325 (not built) | **400** (plumb: 321.6 in plane + 1.8 (top at the apex) + 76 -> 400) |
| Ridge plate, building1-apex | 475 (not built) | **545** (engine; t 15) |
| Bolts per ridge / splice joint | - | 8 x M24 8.8 x 70 (N10, grip 2 x 18) |
| Rafter steel at a splice | ran to the splice | each segment stops 18 short (gap 36 for the two plates) |
| Rafter at the ridge | ran to the apex | plumb end moved back 18 / cos = 18.09 along the member (apex 15.075) |
| Connection parts, building1-sized | 82 plates, 80 bolts, 160 holes | **112 plates, 200 bolts, 400 holes** |

Where each plate goes: the splice's lower plate ships with the lower segment, the upper one and the ridge plate with the last
segment (checked in `test-manafe3-connparts.mjs` 6b). Hand checks (engine `test_rafter_end_plates_option_a_by_hand`, app 6b):
plate centres, top / bottom row levels (top row 40 below the top flange's inner face; the outer +M row 40 below the bottom
face), the two plates' holes on one bolt line, the rafter's room; NEGATIVE CONTROLS: a ridge without a DESIGNED result is
NOT MODELLED; without the room the web reaches 18 into the plate.

Decisions taken (Claude's, VERIFIED False): the ridge plate's top is at the apex (the highest point of the rafter top), so it
stands 1.8 mm proud of the rafter top at its weld face; the 1.8 + rounding go into the bottom extension (76.6 instead of 76);
row levels are set on the weld face (where the flanges are); the bolts are loose field bolts with the heads on the lower /
RA side.

## 13. Flange brace ends: items 20 and 18 (2026-12-16, cloud session)

User 2026-12-16: "Yes, build both" (brace lengths and weights may change); item 18 by the card the same day: **the
wind-column-top brace moves to the next purlin** (replaces N7's "slide the low end"). Built in the engine
(`engine/peb/bracing.py`, `building.py`, `endwall.py`); the app takes the engine's `width_dir` (the angle's roll) and holes
as they are.

**Item 20.** Every flange brace (rafter, ridge, kink, wind-column top, column, wind-column to gable girt) now bears with its
connected leg on ONE face of the purlin / girt / gable-girt web, on the side the section leaves free of its bottom flange
(a Z: +u; a C: the back of its web). The brace plane moves off the web's centre plane by t/2 + b/2 (Z200x2.0: 1 + 25 =
**26 mm**); on a tapered rafter / column the low end is recomputed on the flange at the new place, so it stays on the
flange. The old end point (50 into the secondary) is now the bolt (`work_end`); the angle runs on **25 mm** past it (the
stability check's own `end_distance`), with one **M12 hole (14)** on its gauge line (28 from the heel, the check's
`gauge`) and the matching hole in every web piece it passes (two at a lap). Bolts: counted in `fasteners`, one per brace,
**length BLANK** (N10 has no M12 washer / nut sizes; by the N10 formula 7 grip + 2.5 + 10.8 + 3.5 = 23.8 -> 25, lap 30:
TO CONFIRM). The frame end (N6 clip PL8x60x100) is not built yet: the low end is still the work point on the flange.

**Item 18.** With N7 as written the 4 braces turned about 7 deg out of the purlin web (a straight angle cannot bear flat
if only its low end slides): leg up to 3.9 mm (building1-sized) / 5.7 mm (building1) off the web, and the engine's
stiffness check read them **FAILS** ("the brace is not in the web plane"). Built instead (your card): the brace goes to the
nearest purlin whose seated brace (the angle + the N6 clip's 8 mm) is 25 mm clear of the cap (95 each way) + its 5 mm weld:
**RA5 -> RA6** (and RB), 1 167 mm up the slope from the column top. The engine now FLAGS WF1 / WF3 / WL1 / WL3 "no flange
brace at the wind-column top": the rafter's bottom flange takes the column's lateral force between braces, M_lat 12.692
kN m, U **0.4786** (DESIGNED). The slide rule stays as a setting (`BracingInput.wc_top_rule = "slide"`).

Checks: app `test-manafe3-flange-braces.mjs` (on the app's own parts: every leg face within 0.05 mm of its web face, end
and 50 back, heel and toe; the two holes on one bolt axis; no brace x secondary clash with the item 19 thin pass on; the 4
wind-column-top braces 1 022 mm clear of their caps; NEGATIVE CONTROL: a brace moved back onto the web centre plane clashes
and is 26 off). Engine `test_flange_brace_seats_items_20_and_18` (a column brace by hand; NEGATIVE CONTROL: RA5's brace
would be 31 mm from the cap centre, inside the 158 needed).

### 13.1 Old -> new

| Value | Old | New |
|---|---|---|
| Brace length (each) | to the work point | + 25 (end distance); tapered hosts also -6 ... +2 from the new place |
| e.g. building1-sized rafter / column / wind column | 516.188 / 670.868 / 511.945 | 541.188 / 696.940 / 536.945 |
| Brace low end | under the secondary's web centre | 26 along the slope (rafters) or up / down (columns, wind columns) |
| Wind-column-top brace (4) | at RA5 / RB5 | at RA6 / RB6 (+ 1 186 + 26 along the rafter) |
| Flange-brace steel, building1 / -sized / -apex | 385.6 / 296.5 / 338.4 kg | 397.2 / 309.0 / 352.5 kg (L50x5 by length) |
| Holes, building1 / -sized / -apex | 1 684 / 1 672 / 1 672 | 1 992 / 2 044 / 2 088 |
| Secondary dead load, building1-sized roof / wall | 0.07046 / 0.05407 kPa | 0.07056 / 0.05417 kPa |
| Members, cleats, counts | - | unchanged |
| Rafter, column max U (design run, -sized) | 0.8294 / 0.8965 | 0.8295 / 0.8966 |
| Cleat FAILS rows (approved as measured 2026-12-02), -sized | 1.0639 / 1.0369 / 1.0183 | 1.0616 / 1.0341 / 1.0210 (same 10 cleats, still FAILS) |
| the same, -apex | 1.0431 / 1.0101 / 1.0020 | 1.0407 / 1.0071 / 1.0046 |
| Stability braces, building1-sized: counts | 82 PARTIAL | 82 PARTIAL |
| worst web bearing / H2 compression / stiffness | 0.9576 / 0.7891 / 0.3612 | 0.9610 / 0.8026 / 0.3644 |
| end-frame point 3060.4 -> 3086.5: web U; its cleats CL16/20/71/75 | 0.3699; 0.3111 | **0.6557; 0.4321** (the wind-column-top brace no longer next to it) |
| end-frame ridge point Lbr | 5 929.9 | 4 743.9 |
| PL12 strut cleat max U; largest cleat U_after | 0.8548; 1.0639 | 0.8536; 1.0616 |
| Ridge-off control, rafter across the ridge | 1.4387 | 1.4361 |
| Wind-column top WF1 rafter bottom flange | at a brace, M_lat 0 | **FLAG**, M_lat 12.692, U 0.4786 |
| 5d-off control, WF1 | 0.9393 | 0.9337 |
| Wind-column flange-brace rows (first wall / last wall) | 1250, 3750, 6250 | 1224 ... / 1276 ... (the last wall's girts face the other way) |
| Frame bases (braced bays): worst uplift F1-BA / F2-BA | -38.282 / -47.074 (control: -35.519 / -44.327) | -38.277 / -47.064 (-35.515 / -44.319) |
| Ridge-off control: inner flange segment across the ridge | 3086.8 ... 20058.6 | 3112.8 ... 20032.6 |

App values (today's app code passes every one of these files on the OLD fixtures, checked first, so each change below
comes from the fixtures):

| App value | Old | New |
|---|---|---|
| building1 part / assembly marks | 54 / 51 | 77 / 74 (purlins 3 -> 14, girts 5 -> 13, gable girts 6 -> 10 marks: the brace holes; braces stay 6) |
| apex / post-and-beam marks | 51 / 44; 64 / 55 | 75 / 68; 85 / 76 |
| building1 / apex / post-and-beam kg | 21 427.971 / 16 969.804 / 20 243.566 | 21 439.538 / 16 983.987 / 20 253.360 (each = the engine's extra L50x5 length x 3.72875 kg/m) |
| building1 clashes (hide generated) | 404 (4 shown: cap plate x flange brace) | **378 (0 shown)**; brace x purlin / girt / ridge purlin / cap 58 -> 0; brace x rafter 128 -> 136, brace x brace 26 -> 50 (the pairs' shared low ends: N6) |
| apex clashes | 524 (14 shown) | 446 (6 shown) |
| purlin RA1-2 holes | 14 | 16 (+ 2 brace bolts) |
| hashes of sheets / IFC import locks | measured before | re-measured on the new fixtures |

Not closed: the N6 frame-end clip and its hole (the brace's low end); M12 bolt length; lap nesting (the two lapped pieces
still overlap each other); the wind-column top is no longer braced at RA5 (your card accepted it; flagged in the output).

## 14. Flange-brace bolts and the N6 frame-end clip (2026-12-23, cloud session)

**M12 bolt length (N10 rule, the coordinator's pick for the user 2026-12-23).** N10 now holds M12: ISO 7089 washer 2.5,
ISO 4032 nut m 10.8, coarse pitch 1.75 (standard tables, VERIFIED False until the catalogue). L = grip + 2.5 + 10.8 +
2 x 1.75, up to the next 5. The grip is measured per bolt: the angle's leg 5 + each web it passes (Z200x2.0 t 2):
- one web: 7 + 16.8 = 23.8 -> **M12 x 25**;
- a lap (two webs): 9 + 16.8 = 25.8 -> **M12 x 30** (25 would be 0.8 short, so 30, as the rule says);
- the frame-end clip (N6): 8 + 5 = 13 + 16.8 = 29.8 -> **M12 x 30**.
Every bolt is now a bolt in the model (`state.m3fbolts`, regenerated and removed with its building): head on the angle's
outer leg face, axis through the leg into the web / clip.

**N6 clip (user 2026-11-30: PL8x60x100 S355, 5 mm fillet both sides, 1 hole 14, NOT DESIGNED, VERIFIED False).**
Set-out (Claude, a detailing choice): the clip stands on the host flange's inner face in the angle's bearing plane, on the
web side of the leg (its face = the leg's face); its hole at mid-height (50) on the brace's gauge line, mid-width; the
angle stops 25 past that hole (its end distance). Where that hole would be less than 25 from the flange tip (the wind
column's 150 flange) the hole moves down the gauge line to 25 from the tip and the clip sits flush with the tip (hole
5 off its mid-width, 41.8 up). The clip's foot is on the flange face **as the app builds the member** (a tapered
flange's line follows the end cuts; up to 8 mm off the engine's own depth at the work point, which stays as it is: the
analysis, the stability checks and the brace weights in the engine are unchanged). Each clip is welded into its host's
assembly (rafter, column, wind column), with a weld row (double fillet 5, 2 x 60, NOT DESIGNED).
Checks (3D, `test-manafe3-flange-braces.mjs`): every frame-end hole on its clip's hole axis and every clip face on its leg face
within 0.05 mm; no clash of angle or clip with the frame; no gap at any clip's foot (1.5 mm further is a clash, all 128);
negative control: an angle not cut back clashes with the rafter flange. Engine: the wind-column clip by hand
(`test_building.py`).

### 14.1 Old -> new
| Value | Old | New |
|---|---|---|
| flange-brace bolts (building1) | "bolt M12 8.8 ... length BLANK", 128 | M12 x 25: 76, M12 x 30: 180 (256: one at each end of 128 braces) |
| building1-sized bolts | (none in the model) | 272 (36 x 25, 236 x 30) |
| a brace's holes | 1 (secondary end) | 2 (+ the frame end, 25 from the piece start); hole x now from the piece start |
| brace piece (app) | from the work point on the flange | from `piece_start` (the work point stays `start`); building1: 7 163.9 mm less L50x5 |
| building1 / apex / post-and-beam kg | 21 439.538 / 16 983.987 / 20 253.360 | 21 461.056 / 17 012.184 / 20 272.079 (+ 0.3768 kg a clip - the cut x 3.72875) |
| building1 part / assembly marks | 77 / 74 | 86 / 84 (3 clip marks; the frames with their clips) |
| apex / post-and-beam marks | 75 / 68; 85 / 76 | 85 / 81; 94 / 82 |
| loose-cleat marks building1 | p2 / p4 (long cleat p1) | p5 / p7 (long cleat p4): the clip marks sort first |
| building1 clashes | 378 (0 shown) | **72 (0 shown)**: brace x rafter 136 -> 0, brace x brace 50 -> 0 |
| apex clashes | 446 (6 shown) | 82 (6 shown) |
| Manafe3_Plate IFC sets building1 | 202 (10 NOT DESIGNED) | 330 (138 NOT DESIGNED; + 128 brace_clip) |
| welded plates (links) building1 | 176 | 304 |
| members of building1 | 626 | 754 |
| hashes of sheets / IFC import locks | measured | re-measured; today's code on the previous fixtures still gives the previous values |

Upstream files changed: `app/model.js` (keeps `m3fbolts`), `app/build.js` (`FOOT_ROLES`: the clip is welded by its foot
like a cleat), `app/ifc.js` (the clip carries `Manafe3_Plate`). Not closed: the clip and its weld are NOT DESIGNED; the
clip size and the M12 washer / nut sizes VERIFIED False; clash.js does not check a welded plate against its own assembly
(upstream FX.852), so the clip-to-flange fit is checked by the test above, not by the Clashes panel.

## 15. Wind-column tops (D5 / D7), top gable row (item 24) and weld rows (2026-12-23, cloud session)
Technical choices by Claude as the detailing engineer (the user was told of the row change and can reverse it). NOT FOR ISSUE.

**Top gable row.** Lowered by one 50 mm step only on a main-frame end wall, and only when that step clears the shortened wind
column (`engine/peb/endwall.py` `top_row_shift`). building1 and post-and-beam do not move. Switch back:
`gable_top_row_clear=False`; checked on apex: the old file comes back, only the new input key added.

**The joint** (`engine/connections/wc_top.py`). The column stops short of the frame, so the roof can move; it leans on a slotted clip.
- Side columns: clip PL10x150 fillet welded (5, both sides) to the rafter's bottom flange, on the uphill face of the column web;
  a PL8x90 stiffener pair in the rafter web over it (upper 100 mm only 50 wide: the roof rod passes there).
- Ridge columns: the clip is CJP welded to the lower edge of the ridge end plate; the column stops 70 mm under that edge.
- Both: 2 x M16 8.8 x 50, finger tight with locked nuts, 18 mm holes in the column web, vertical slots, a PL8x150 plate washer.
- A joint that does not pass or does not fit is refused: the cap plate stays and the joint is listed NOT MODELLED with the reason.
- Checks are longhand only, VERIFIED False, the rafter flange and web included; the drawings say so. The 8 mm washer
  thickness rule is not confirmed by a source.

**Weld rows** (`app/manafe3/welds.js`). The engine's welds, a CJP row per shop butt joint, and a BLANK row for each other
attached part. A size the engine does not have prints BLANK, never a number.

### 15.1 Old -> new
| Value | Old | New |
|---|---|---|
| top gable row z, apex and sized | 6250 | 6200 |
| girts GF5 / GL5 (sized) | 0.727 | 0.648 |
| girts GF4 / GL4 | 0.624 | 0.611 |
| cleats on the top row, middle / sides | 0.416 / 0.142 | 0.395 / 0.169 |
| cleats on row 5000 | 0.362 / 0.288 | 0.357 / 0.284 |
| largest girt spacing / ridge above the row | 1 550 / 950 | 1 500 / 1 000 (sheeting itself is not checked by the engine) |
| apex kg | 17 012.184 | 17 023.389 (the row is 1 m longer on each end wall: 2 x 5.6) |
| apex clashes | 82 (6 shown) | 71 (2 shown) |
| apex problem entries | 12 | 11 (the cap-plate weld entry is closed) |
| side wind columns (4), length | 6 268.4 | 6 243.4; highest hand-check ratio 0.564 |
| ridge wind columns (2), length | 6 868.4 | 6 730.0; highest hand-check ratio 0.697 |
| plate washer over the slots | 6 mm (decision 2026-12-16) | 8 mm |
| building1-sized connection plates / bolts / holes | 112 / 200 / 400 | 132 / 212 / 424 (the 6 cap plates are not built) |
| hashes of sheets / apex IFC import | measured | re-measured; all 74 building1 sheets are identical with the "Model ref" number masked |

Tests: `engine/tests/test_wc_top.py`, `tests/bin/test-manafe3-wctops-welds.mjs` (hand values, negative controls).
Not closed: the joint checks are not verified by a second source; the washers and clips of the flange braces stay NOT DESIGNED;
a new Size run may pick a lighter girt (HANDOVER item 25), not run.

## 16. Item 19: the clash check, and the girts and door framing it caught (2026-12-23, cloud session)

**The check.** The dense pass for thin steel is on in the app. Two rules stop its false clashes: a point inside a part's own hole is not
steel (sag rods), and two generated purlin or girt pieces that lap on one line are counted as laps (110 on apex), not as clashes. Negative
controls: a rod 20 mm off its hole, a hole smaller than the rod, a piece twice, a piece within another, a line 10 mm off, a member drawn by
hand, a header: each is still a clash.

**What it caught** (thin pass, before the trims: sized 97, apex 87, building1 98 clashes; now 81 / 71 / 72, the counts of the old check):
gable girts through the side girts at the four corners (16 pieces), and on building1 the girts and the header into the door jambs (10).

**The trims** (detailing choices by Claude):

| | old | new |
|---|---|---|
| gable girt at a corner, rows at or under the eave | runs to y -200 / span + 200 | stops at y 10 / span - 10, 10 clear of the side girts (16 pieces, 210 shorter each) |
| its first hole from its end | 325 | 115 |
| door 4 000 wide, clear between the jambs | 3 935 | 4 000 |
| jamb line from the opening's edge (C200x65) | 0 | 32.5 outside, web to the opening |
| girts at the door | to the opening's edge | 10 short of the jamb's flanges (75 shorter each) |
| jamb top / foot at a girt row | on the row's line | 10 short of the girt's flange (4 925, was 5 000) |
| header 4 000 long, line on the head | 4 000, z 4 000 | 3 990, z 4 032.5 (its web on the head) |
| header, sill on wall B | depth into the building | depth out, like the girts |
| weight building1 / apex / post-and-beam | 21 461.056 / 17 023.389 / 20 272.079 kg | 21 438.814 / 17 004.565 / 20 249.837 kg |
| ratio of gable rows 1 to 3 / row 4, test building | 0.6235 / 0.611 | 0.6279 / 0.6153 (pass; every other cold-formed ratio unchanged) |

The weights are checked by hand (3.97 m, apex 3.36 m, of 200x65x20x2 at 5.6025 kg/m from its developed width 356.85 mm).

**Not closed:** the corner clip between a gable girt and the side girts, and the clips of the jambs, header and sill, are still not modelled
(item 28 for the corner). The clashes left are rods crossing each other (20), rods through webs (48, item 13), rod ends at the knee and base
plate (12, only with connection parts), and one 5.0 mm flange brace on the rafter's flange tip at the lowered top gable row (not resolved).

## 17. Item 14: the end wall that is not expandable (2026-12-23, cloud session)

User decision 2026-11-26: each end wall is asked "expandable?", default NO. **NO** = the end rafter bolted on its wind columns; **YES** =
the rigid end frame with the sliding wind-column tops (section 15). The Building form asks it per wall; a building saved before with no answer
stays a rigid frame. The engine's own default (a request without the field) is still the rigid frame.

**What was built** (detailing choices by Claude, TO CONFIRM by the user):
- **Column top** (`engine/connections/post_top.py`): the PL10 cap plate, shop welded, 4 x M16 8.8 x 45 to the rafter's bottom flange, 100 across
  the web, 90 along it. Checks: bolts, prying, bearing, cap welds, rafter web yielding and crippling, the flange pushed sideways.
- **Flange braces at every column top** on the end rafter: they carry the wind columns' push to the purlins.
- **The end rafter's splice** moved off the column (a quarter of the half span toward the ridge) with end plates by the main splices' method:
  PL15x250x390, 6 x M20 8.8 x 60, analysis forces (no 50 % rule).
- **Eave nodes** of the end rafters: the roof bracing's force along the rafter to the wall bracing, as the main frames' rule.
- **End columns:** the end rafter stands 58 mm (33 at default sizes) off the column's axis; that moment is now in the column's check.

**Two faults it found:**
- The push of the wind columns had no check on its way out of the flange. With one M12 at the purlin the purlin web fails (U up to 1.86), also
  at the main end frames, so those braces now have two.
- The end rafter's web weld read a column's reaction as a line load and FAILED (U 2.85). The reaction now goes in as a point load: U 0.48.

| | old | new |
|---|---|---|
| new building's end walls | rigid frame | end rafter on wind columns |
| purlin bolts of the 8 braces at the wind columns (all buildings with rigid end frames) | 1 x M12, 541 long | 2 x M12, 36 apart, brace 36 longer |
| weight building1 / apex | 21 438.814 / 17 004.565 kg | 21 439.888 / 17 005.639 kg (+ 8 x 0.036 m x 3.72875) |
| weight post-and-beam | 20 249.837 kg | 20 281.295 kg (12 braces with clips + 34.44, cap plates 20 shorter - 2.98) |
| marks building1 / apex / post-and-beam (part, assembly) | 86, 84 / 85, 81 / 94, 82 | 90, 88 / 89, 85 / 100, 90 |
| flange-brace bolts building1 | 256 | 264 |
| end-rafter segments, 24 m span | 6 029.9 / 6 029.9 | 7 537.4 / 4 522.4 |
| cap plate on an end-rafter wall | 20 past the outer flange | flush with it (the top girt passes there) |
| end-wall column tops / end-rafter eaves | NOT EVALUATED | 10 DESIGNED (the 2 ridge tops: below) / 4 DESIGNED |

Highest ratios, building1-sized with both walls not expandable: brace compression 0.90, purlin web 0.76, end-rafter top flange 0.55, flange
sideways 0.51, column-top bolts under 0.14.

Tests: `engine/tests/test_post_top.py`, `tests/bin/test-manafe3-post-top.mjs` (hand values, negative controls). On the fixtures before
it, today's code still gives the old sheets and imports.

**The end rafter's ridge joint over the ridge column** (2026-12-23, after the rest; Claude's choice, TO CONFIRM): two plumb end plates by
the main ridge's method for the end frame's own forces, and the ridge column stopped 20 under them, bolted to a clip that is CJP welded to
the lower edge of one plate. Standard holes: the end rafter moves with its columns, so nothing has to slide.

| building1-sized, both walls not expandable | old | new |
|---|---|---|
| end-rafter ridge joint | NOT DESIGNED, not drawn | 2 x PL15x250x395, 6 x M20 8.8 x 60; flange welds 8, web 5 |
| its highest ratios | - | bolts 0.164, plate 0.094, shear under 0.07 (Mu 12.33 kNm) |
| ridge column top | cap plate, PARTIAL, no bolts | clip PL10x150x100, 2 x M16 8.8 x 40, holes 18; DESIGNED |
| its ratios | - | bolt 0.548, column web 0.363, clip and weld 0.248; the flange brace there 0.633 |
| ridge column length | 6 868.4 | 6 785.0 (no cap plate) |
| end-rafter upper segment steel | 4 506 | 4 491 (the plate's 15 + the plumb cut) |
| bolts / holes / plates / weld rows in the model | 176 / 352 / 80 / 280 | 192 / 384 / 86 / 294 |
| cap plate x end rafter clashes at the ridge | 4 (4.9 mm) | 0, no new ones |

Rigid (expandable) walls keep section 15's sliding tops, side columns 6 243.4 and ridge columns 6 730.0. Not expandable: corner columns
5 678.4, side columns 6 268.4 (full length, bolted cap plate), ridge columns 6 785.0, no slots. The 10 cleats that fail on this building
are the same 10 in both versions and before item 14.

**Not closed:** everything here is longhand only, VERIFIED False (the ridge plates also use the flush side's DG 16 yield lines, unverified). The purlins' own
check does not include the push. A ridge slot beyond AISC J3 (YES walls) stays flagged. The M20 bolt length follows the N10 rule with ISO
washer and nut sizes, not checked against a catalogue.

## 18. The 10 failing cleats (open item 32, 2026-12-24)

User: "fix please". Ten PL8x100 purlin / girt cleats at flange-brace points failed only in their weld: the fillet on 8 mm plate stops at
6 mm (AISC J2.2b). They become PL10x100 with 8 mm. Same height, holes, bolts and host; the plate starts 1 mm further so it still bears on
the web. "Connection parts" does it (`cleats.cleat_fixes`, `parts.fit_cleats`), only for a PL8 cleat whose weld metal is its only failure. The
sizes are kept with the building (`cleat_sizes`, line@frame), used by Building… and by the next Design run, dropped when the purlin or girt lines
change; removing the connection parts puts PL8 back.

| building1-sized | cleats | weld load, N/mm old -> new | highest ratio old -> new |
|---|---|---|---|
| RA1, RB1 at frame 3 | CL8, CL63 | 976.8 -> 944.8 | 1.062 -> 0.770 |
| RA2, RB2 at frames 2 and 4 | CL12, 14, 67, 69 | 951.5 -> 910.4 | 1.034 -> 0.742 |
| GA4, GB4 at frames 2 and 4 | CL127, 129, 147, 149 | 939.4 -> 909.7 | 1.021 -> 0.742 |

| | old | new |
|---|---|---|
| cleats DESIGNED / FAILS / NOT EVALUATED | 160 / 10 / 26 | 170 / 0 / 26 |
| the 10 cleats | PL8x100x180, 1.13 kg, 6 mm | PL10x100x180, 1.41 kg, 8 mm |
| steel with connection parts | 18 015.4 kg | 18 018.2 kg |
| built-up assembly marks / sheets | 19 | 20 (frame 3's columns no longer match frames 2 and 4) |

No other cleat result changed. Checked: the load and the ratio of CL8 longhand (`test_parts.py::test_failing_cleat_welds_become_pl10`), with negative controls.
**Not closed:** the cleat rules stay VERIFIED False; the 26 NOT EVALUATED cleats (items 22, 28) are not touched. Buildings with other sizes were
not run, except this one with both walls not expandable (the same 10). The apex building was not re-run.
