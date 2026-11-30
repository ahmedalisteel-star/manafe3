# Pre-merge checklist (an upstream release or a long branch into `main`)

Every line must hold before the merge into `main`. The HANDOVER line that points here goes in at the merge into `main`
(user 2026-11-29).

1. **A fully uncached engine run** (user rule 2026-11-25; it is written on branch `test-speedup`,
   `docs/reports/test-speedup.md`, and needs that branch's `-NoCache` switch):
   `powershell -ExecutionPolicy Bypass -File .\end-work.ps1 -NoCache -Message "..."` (or `-NoCache -DryRun`).
   The same run is required once a week.
   **Until `test-speedup` is merged, `main` has no analysis cache:** the normal full engine suite on `main`
   (`.\end-work.ps1 -Message "..."`, or `uv run pytest -q` over the full set) already solves every analysis and counts as
   the uncached run. After `test-speedup` is merged, use `-NoCache`.
2. **The UI smoke test must pass** (user 2026-11-29), with the app and the engine running
   (`python manafe3.py`, or the engine on 8765 and `node devshell/serve.mjs --port 8000`):
   `node tools/manafe3-ui-smoke.mjs`
   It makes building 1 with Building…, clicks Clashes › Check now and the hide-generated box, renders every report-panel
   tab and runs Design… Check with the out-of-date banner. It fails on any page exception, console error or empty panel.
   It is not part of `npm test`, because it needs the live app.
3. `npm test` (the full app suite) and `uv run pytest -q` are green on the branch.
4. After an upstream merge: delete the platform folders again, run `node tools/manafe3-rebrand.mjs`, then `npm test`
   (HANDOVER, Rename).
