# DetailCraft 0.17.0 merged (2026-12-28)

Merged on `claude/project-thread-iqr0po` from `fast-track` a25a4f13. Not in `fast-track` until the user says so. The previous merge was 0.16.0.
Two things were compared before and after: our building 1 (`building1`, and `building1-sized` with its connection parts), and two imported IFC buildings
(model04, and the 22 x 48 sample). The IFC files stay outside the repository.

## What it brings that Manafe3 uses
- **3D view on every assembly sheet**, and running positions beside a crowded row of dimensions.
- **Field connections sheets**: one detail of each site joint, with its bolts and the places it is used. D1, D2 … on the plans point to them.
- **Clashes** listed by cause and assembly, each with a proposed fix that is tried first. One clash per place in the list, all of them counted.
- **Slots in NC files**, oblique end cuts read from IFC, faceted plates and tubes read from IFC.
- **Bolt spacing and edge distances** of loose bolts checked against AISC 360-22 J3.4 to J3.6 (EN 1993-1-8 for EN bolts).
- **In-app joint and weld checks corrected** (below). Our own joint design is in the engine and did not change.
- Upstream took its other apps (cadcraft, bimcraft, partcraft …) out of the repository: about 4 770 files fewer. Nothing of ours used them.

## Values: old -> new
| Building | Same as before | Changed |
|---|---|---|
| building1 | 754 members, 836 parts, 21 439.86 kg, 90 part / 88 assembly marks, 264 bolts, 304 welds, 72 clashes, 0 problems, all 90 NC files | sheets 78 -> 87 (9 field connections sheets) |
| building1-sized with connections | 896 members, 1 052 parts, 18 018.24 kg, 111 / 85 marks, 492 bolts, 824 welds, 81 clashes, 32 problems, all 111 NC files | sheets 94 -> 105 (11 field connections sheets) |
| model04 (IFC) | 713 members, 911 parts, 72 906.38 kg, 51 / 27 marks, 404 welds, 553 clashes, all 51 NC files, 56 sheets | 8 clash depths 4.2 -> 4.1 mm |
| 22 x 48 sample (IFC) | 1 135 members, 1 243 parts, 152 / 93 marks, 1 950 bolts, 864 welds, 0 clashes | the rows below |

22 x 48 sample:
- **18 crane brackets: 342.4 -> 304.2 mm long, 21.51 -> 19.11 kg each; building 52 517.04 -> 52 473.85 kg.** The file cuts the bracket at 2.4 degrees to lie on
  the sloped column flange. Before, that cut was left out (and said): the bracket ran 38 mm into the column. By hand: the flange's outer face is at
  x = 391.2 at the bracket's lower edge, the bracket now starts at 390.8; 38.21 mm x 62.8 kg/m = 2.40 kg.
- **NC files of p2 and p62 (slotted plates): two slots 22 x 100 and 22 x 120. Before, the file had round 22 mm holes there: wrong.** Any p2 / p62 cut from the
  earlier NC files must be checked.
- NC files of b10, b11, b12 (the brackets) follow the new length and cut.
- **Problems 0 -> 142**, all bolts further apart than AISC 360-22 J3.6 allows (24 t, not over 300 mm). 88 are 60 mm on 1.8 and 2 mm purlins (limit 43 and 48 mm).
  J3.6 is a rule for hot-rolled steel; cold-formed purlins go by AISI S100. Those are for an engineer to judge, not faults of the drawing.
  The other 54 are the 330 and 530 mm bolt spacing at the end plates and column flanges.
- Sheets 204 -> 250 (44 field connections sheets, 2 more plate sheets).

KISS file: the thickness of holes in Z, C and shaped webs was `NaN`, now the steel's thickness (61 lines in building1-sized). Ten site welds are no longer listed as shop work.
IFC file: only the form of 2D point lists. Dimension figures: some differ by 1 mm, because a chain now adds up to its overall length (153 + 65 + 153 -> 152 + 65 + 153 = 370).

## In-app joint and weld checks (EN joints, AISC weld groups)
Our buildings gave no result there before or after (their bolts and plates have no EN grades), so nothing changes for them. For joints drawn by hand:
- Moments were counted 1 000 times too small: 60 kN m was checked as 0.06. Now 60. **Any joint with a moment passed by this panel before must be run again.**
- Fillet welds across the load: 1 842.7 -> 1 228.5 N/mm for the same weld (no directional increase with the elastic method, AISC 360 J2.4).
- Two fillets on one web share its thickness: ratio 0.631 -> 1.261 in upstream's example. An axial force or uplift the method does not cover now reads "not checked".
These are upstream's numbers from its own tests, run on both versions here.

## Found by looking, not by the tests, and corrected
1. Holes in our shaped webs were called "on a face the section does not have", and the NC files of c1 and c2 were refused (`app/profiles.js`).
2. The bolt holes of a member with an oblique end cut moved with its end: 38 mm off their bolts in the crane brackets (`app/ifc-import.js`).
3. The field connections sheets took a tapered member's flange for a plate of the joint (a knee drawn 6 m high at 1:50) and drew one joint at 1:10 000 (`app/field-details.js`).
   They now also carry the NOT FOR ISSUE stamp.
4. The plate sheet of a bracket shows its web with the angle and each flange with its own length (`app/manafe3/fab-sheet.js`).
Each of 1 to 3 has a check in `test-manafe3-merge017.mjs` or `test-manafe3-ifc-fab.mjs`.

## Expected values changed in our tests
- Sheet sums in `-merge0121`, `-f1-followup` and upstream's `-groove`, `-flange-plates`, `-ncmark`: re-measured, old ones in the comments. The upstream three give upstream's own
  sums when only our name in the footer and our rounding of marks are put back.
- `-clash-thin`: the dense pass alone found 48 of 61 positions; upstream's own samples now find all 61.
- `-complete`: the test model has one true warning (M24 bolt 25 mm from an edge, 30 needed). `-browsercheck` and the UI smoke: the new clash list.
- `-ifc-fab`: slots are kept as upstream's `slot { run, a }`. Files saved with our earlier form still open.

## Not closed
- Field connections sheets repeat like joints on tapered members (44 sheets in the sample) and some views are bare. They need a review by the user.
- The 12 extra layouts stay off until the user checks them.
- `.github/workflows/security-audit.yml` has upstream's small changes. GitHub now blocks its trigger in public repositories unless a policy allows it.
- No library of the app changed. One upstream test now wants TypeScript: `npm run fetch-vendor` fetches it (optional).

## Checked
App suite: 107 of 107 files. Engine suite: 429 passed (no engine file changed). UI smoke in a real browser with the engine, no PHP: Building, Clashes, every report tab,
Design, Connection parts, layouts: no fault.
