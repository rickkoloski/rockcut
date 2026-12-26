# D69: decisions held for Matt

Matt was away 2026-12-25 from about 12:30 Denver ("keep going … holding questions if possible"). The lead made these
calls to keep going; each is easy to change. Confirm or change each when back.

**Matt confirmed items 1–4 on 2026-12-25 ("I'm good with your four other calls").** Item 5 he decided himself. **Item 6 confirmed 2026-12-25 ("confirmed").**

| # | Stop | Question | Lead's default | Where |
|---|---|---|---|---|
| 1 | 4 | Add to pitch: a day or a time? | A day, as brew-day pitches (D66 `pitched_on`); the save time shows when saved that day | `prompts/d69_lead_decisions_4_1.md` #2 |
| 2 | 4 | Does Add to pitch lower the turn screen's "more needed"? | No: that's brew day's pitch against its target; Add to pitch is extra yeast later | `prompts/d69_lead_decisions_4_1.md` #3 |
| 3 | 6 | Edit Batch's seven removed fields (spec §9 says the API stops accepting them, 422) | Refuse only a value that **differs** from what's stored, so an old cached app that still echoes them on save doesn't break editing until it reloads; a real change still gets the 422 sentence | `prompts/d69_builder_brief_stop6.md`, "Who still sends the seven fields" |
| 4 | 5 | A stored FG ABV vs the readings table after a later correction (e.g. a corrected knockout) | Keep the stored FG and ABV; the FG box adds "ABV now 6.8 % · Change… to update" when they differ | `prompts/d69_lead_decisions_5_2.md` #2 |
| 5 | 6 | Batches list and Dashboard OG/FG/ABV/ferm start columns | Matt: switch to the ledger and Set FG values (typed values as fallback) | `prompts/d69_lead_decisions_6_1.md` #1 |
| 6 | QA fix 1 | Spec L12: Set FG from a reading: which eOG does its ABV use? (QA gap 6: a sugar checked after the reading changed nothing) | **Amend L12:** the eOG in force now (later sugars count); "ABV now … · Change… to update" compares against it | `prompts/d69_builder_brief_qa_fix_1.md` #8, builder's question 2026-12-25 23:30 |
