# D73 builder brief: Stop 7e follow-up (the notes box after Retry meets someone else's change)

2027-01-01 · lead → builder. Found by the lead's probe on `15d6e4e7`. Continue from Stop 7e; same rules.

**Seen (notes, 1440, no staff code):** type "Mine" with the save cut: "Not saved". brewer2 saves "Theirs", and the 12 s live refresh brings it. Press
Retry. The message is right ("Someone changed the notes… They show what they are now. You wrote: Mine"), but **the box still shows "Mine"**
and "Theirs" is what's stored. It stayed that way 3 s later.

**Cause (lead, from the code; confirm it):** in `turn/useReadingText.ts` the stored version is taken into `base` while the unsaved entry is shown.
When the conflict then clears `entered`, nothing shows the stored text, because its version has already arrived.

- **Required:** after someone else's change is reported, the box shows what's stored, whether that arrived before or after the refusal. What's being
  typed at that moment still stays, and after a normal save the text still doesn't flash back to the old one.
- **Readings:** my pH probe of the same steps came out right (the box showed 5.2), but I don't know why, since they share the hook. Find out, and
  cover times, a CommitField reading, and gravity if they can reach it. Also cover the same order without Retry: a slow first save, with the
  refresh landing before its refusal.
- **Tests:** seen failing first, in `d73-stop7e.spec.ts` or vitest, whichever shows it honestly; at least the notes case in the browser.
- **Checks:** typecheck, lint, vitest, build, the selector log check, the dry run, and Playwright `d73-stop7e`, `d73-stop7d`, `d66-readings`,
  `d73-turn-times`, and `d73-stop7b-turn` with `--no-deps`, in their own tab. No `--changed`, no full suite.
- **Check-off lines:** your question is going to Matt. Leave them alone until I say.

Update the Stop 7e section and Runs, commit, and report briefly.
