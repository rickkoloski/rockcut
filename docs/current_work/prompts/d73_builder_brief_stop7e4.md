# D73 builder brief: Stop 7e, part 4 (a refused line that someone else checks)

2027-01-01 · lead → builder. Found by the lead's probe on `7feba16b`, and caused by part 3. Continue; same rules. Very small.

**Seen (1440, brewer1):** 2,000,000 lb loose on a grain line, Check, refused as meant. brewer2 checks the same line by API. brewer1 saves a pH, whose answer
brings the check. The line shows "200 lb ✓ Added 21:07 · Riley" with **"Not saved: That amount is too large." still under it**. Its inputs are gone, so
nothing clears it, and leaving asks.

- **Required:** once the line is checked, or is gone from the turn, its refusal is gone too: no "Not saved", and leaving doesn't ask. Same for salts and
  added lines. If it's un-checked later, the line starts over, with no old reason. A lost save ("Not saved" with Retry) stays as it is.
- **Likely place (lead):** `useRefusedCheck`, given whether the line has a check.
- **Test:** one in `d73-stop7e.spec.ts`, seen failing first: a grain line and a salt.
- **Checks:** typecheck, lint, vitest, build, the selector log check, the dry run, and Playwright `d73-stop7e`, `d73-stop7b-turn`, and `d72-lines` with `--no-deps`.
  No `--changed`, no full suite: I start it as soon as you're done.
- **The pitch (your question):** leave it alone; I'll ask Matt.

Update the record, commit, close your tab, and report briefly **after your runs have finished**.
