# D69 DEV fix 2 (DEV gap 1's new test, on DEV)

The lead ran `dbb4341b`'s `d56-gantt` "DEV gap 1" against DEV (`E2E_TARGET=dev`, `--workers=1 --retries=0`, log
`/tmp/claude-501/pwlogs/d69-dev-d56gap1.log`): 4 passed, 1 failed, **1366 × 768**:

```
> 153 |   expect(await menu.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(scrolls)
Expected: false
Received: true
```

Line 152 (the menu's bottom above the snackbar) passed. The menu is right; the test's `scrolls` expectation is tied
to our seed's step-type count. DEV has 19 step types, so the list scrolls at 768 too, and prod will have its own
count. **Make the test independent of how many step types there are:** derive whether it should scroll from what's
on screen (the list's height against the room above the snackbar), or drop the scroll assertion and keep the rest
(menu above the snackbar; scroll to "Something else"; above the snackbar, under its own centre, clickable; Undo still
there). Keep at least one case that is sure to scroll with our seed (1366 × 480), so the scroll path is still tested
locally.

Still local only: no `fly`, no `E2E_TARGET=dev`, no deploy (DEV QA is running). Run the d56-gantt spec twice locally.
Add a row to the "DEV fix 1" section (or a short "DEV fix 2"), and a Runs row for the lead's DEV run above. Commit,
report, and stop. The lead reruns it on DEV.
