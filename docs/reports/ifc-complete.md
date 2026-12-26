# Completing an imported IFC building for the shop (2026-12-26)

User (2026-12-26): design is not their field and they do not want to go back to the program that wrote the file. Manafe3 should close what an IFC4 file
leaves open, from any program, with assumptions that have a reference. **PEB › "Complete for fabrication…"** does it, as one undo step. NOT FOR ISSUE.

Two kinds of answer, never mixed:

| | What | Where it shows |
|---|---|---|
| **Assumed** (A1, A2 …) | detailing that does not change how the building carries its load | in the model, on the sheets of its pieces, and on the sheet "Assumptions and open points" with its reference |
| **Proposal** (P1, P2 …) | what does change it | on its own sheet, "NOT APPROVED. DO NOT FABRICATE". In the model only after a design engineer's name is entered |
| **Question** (Q1 …) | what only the designer has | on the same sheet, with a number to compare with |

## What it closes
| | How |
|---|---|
| Weld between web and flanges | as strong as the web in shear, so it does for any shear the web can take (AISC 360-16 J2.4) |
| Flange made of two lengths | complete penetration |
| Plate weld missing, or "ASSUMED" in the file | as strong as the plate; the file's size stays when it is enough |
| Hole nearer than 1.5 d to the joint of two members on one line | the joint moves midway between the holes |
| Nut or head on a plate's weld | the bolts and their holes move 5 mm at a time, at most 15, never nearer than 2 2/3 d to the next bolt |
| Brace bolts in another plate | the brace, its end plates and bolts slide along the bolts, at most 60 |
| Two nuts on an anchor rod with room for one | one is the levelling nut |
| General notes | code, inspection, tightening, surface, paint, tolerances, each ASSUMED |
| Proposal: a round bar's end without a connection | gusset on the flange it ends at, the other end's plate and bolts copied; sized for the bar's own tension |
| Proposal: no brace to the inner flanges | L50x5 at 45 degrees, spacing from AISC F4 / F5 with Cb = 1; places without room are listed |

A move is tried on a copy first. It is not made if it brings a new clash, takes a plate off its member or takes a bolt out of a hole; then it becomes a question.

## The 22 x 48 m sample (totals only; the file is the user's)
| | Before | After | Both proposals approved (trial) |
|---|---|---|---|
| Bolt heads and nuts standing in other steel | 50 | 0 | 0 |
| Holes too near an end | 10 | 0 | 0 |
| Welds not given | 108 | 0 | 0 |
| Brace ends without a connection | 2 | 2 (P1) | 0 |
| Bolts through exactly two holes | 1 822 of 1 822 | 1 822 of 1 822 | 2 230 of 2 230 |
| Clashes | 0 | 0 | 0 |
| Steel, kg | 52 517.1 | 52 517.1 | 53 205.1 |
| Sheets | 204 | 205 | 231 |

14 of the 216 flange brace places have no room; they are named on sheet P2.
Also corrected: a part list longer than its room ran off the bottom of the sheet; its lines now close up.

## Limits
- A file with no holes, bolts or connections at all still needs a connection design. Only its welds and notes are completed.
- Fatigue of crane brackets, prying, column stiffeners, and the beam under a new gusset are NOT EVALUATED.
- No number here has a second program or an engineer behind it: `VERIFIED` in `engine/connections/complete.py` is False throughout. The tests check them by longhand.
- Nut sizes: ASME B18.2.4.6M checked against a published table; the ISO 4032 sizes, head and washer thicknesses are from memory, not checked.
- Tried on one real file. Files from Tekla or Revit are not tried.

Files: `app/manafe3/complete.js`, `complete-find.js`, `complete-sheet.js`, `complete-ui.js`; `engine/connections/complete.py`, `POST /ifc/complete`.
Tests: `tests/bin/test-manafe3-complete.mjs`, `engine/tests/test_complete.py`.
