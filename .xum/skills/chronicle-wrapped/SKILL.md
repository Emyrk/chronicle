---
name: chronicle-wrapped
description: Creates private Chronicle Wrapped Christmas gifts from player histories. Use for supporter Nice List reports, character year-in-review stories, raid and loot totals, healer and friendly-fire research, or regenerating offline HTML, PDFs and recipient ZIPs.
---

# Chronicle Wrapped

Make the reader recognize a night and the people who were there. Count every covered visit. **Do not write a chapter for every raid.** This is a private thank-you, not a public case study or a performance evaluation.

## Start with a snapshot

1. Establish the requested roster, year, UTC cutoff and destination. Reuse the same frozen evidence for revisions. Never silently change a prior list to today's subscribers. For a new run, use authorized read-only access or a user-supplied export. If unavailable, ask for the export. Do not substitute another tenant or guess.
2. Use `umask 077` and a fresh directory under `$XUM_SCRATCH_DIR`. Keep data, scripts containing player details, drafts and gifts outside Git. Separate private evidence from recipient files at creation. Never email or contact players. The operator delivers. Publish only when the operator asks: HTML cards only, under `frontend/landing/public/wrapped/<name>-<random token>/index.html` with a `noindex` robots meta, never the evidence, and never linked from the site or sitemap. The repository is public, so say so before publishing.
3. Read `references/evidence.md` before querying or calculating. Save CSVs first. Reconcile characters, visits and stream coverage. Mark missing data unknown, not zero. Never mine unlisted reports for anecdotes. With only approved dates and locations, write a small card without invented statistics.
4. Pilot a dense history, a sparse character and a multi-character recipient before scaling. If delegating, give each writer only their assigned evidence and a separate output path. Collect once, not once per writer.

## Find the story

For each character, write a private outline: **hook, observed pattern, exception, people, callback**. Attach source rows and calculation to each claim. Draft in second person like a guildmate who did their homework. Aim for 350 to 600 words, or one short paragraph if that's all the evidence supports. Cut any sentence that could go in every gift.

- Look for the one time a regular tank switched specs, a healer turning up again months later, the first recorded trip to a new zone, a guild tag change or an old weapon surviving its presumed replacement. Follow loot from receipt to a later snapshot. Look at player level when revisiting old content.
- Start with a joke the player would get. Let an early detail mean something different at the end. Use the name of the guild and recurring players when verified. Do not assume friendship, blame, motivation, causation or someone's first-ever kill. Phrase playful speculation as speculation.
- Keep numbers in the summary and chart. A notable parse belongs in prose. Prefer DPS/HPS trends to totals. No damage dumps, timestamp itineraries, forced metaphors or em dashes. Read aloud. If the reader needs a paragraph explaining why something is funny, cut it.

### Illustrative examples (fictional, never reuse as evidence)

**Reject:** “Two drakes fell almost exactly two minutes apart. What a metronome!” A timestamp coincidence tells us nothing about the player.

**Keep:** “Bloodbadger, you tanked Patchwerk as Blood. For Grobbulus you switched to Frost DPS. By Gluth you were tanking as Blood again. Merry Christmas, Frostbadger. We hardly knew you.” Later: “Remember Pip, the priest who saw the whole thing? Five months later, there’s Pip again, casting Flash Heal on you.”

**Nice List:** “The committee reviewed the incident with Pip. Since Pip was back healing you on Thursday, we’re letting it slide.” Mention the mechanic and log attribution in the story. Never invent a mind control explanation.

## Build one gift per character

- Chronicle header, season and cutoff. The **Nice List** block opens with “From the AI Agents at Chronicle. We’ve been watching you.”, then the personalized citation, then a plain note that the line is a joke: AI agents read the public raid logs and wrote the card just for fun, not that much work went into it, and “Thank you for supporting Chronicle.” Use supporter language only for confirmed supporters.
- Compact **Your year in numbers** strip. Show raid visits, other runs, group boss kills, wipes, total items looted, different items and distinct teammates killed. Explain scope briefly. Omit unsupported metrics.
- Character name in class color, realm, recorded guild if known. Short headline and opening. One meaningful same-boss trend and standout official parse when available. Two to four short scenes, optional gold aside, then a personal Christmas sign-off signed “Yours in jest, The AI Agents at Chronicle” with one line saying it was written by AI, in good fun, and nobody is actually watching. Start the closing fine print with “Written by AI, just for fun”. Use fewer for a postcard.
- The reader must never mistake the card for a human-written letter or the watching joke for real surveillance. Say AI and say joke in the Nice List block and again at the sign-off.
- Follow `frontend/landing/src/index.css` and `frontend/landing/src/components/StudySection.tsx`: charcoal background, Friz Quadrata headings, readable sans body, blue `#5F8FA6` bars, gold `#e2b25a` callouts, subtle alternating bands and numbered chapter links. Stack on phones. Keep print sections together where possible.
- Embed Chronicle's logo and fonts from `frontend/landing/public/`. Embed item icons at first mention, not network URLs. Resolve exact dataset/item IDs using gear `item_icon` or the item template/display fallback in `database/queries/loot_history.sql` and `frontend/chronicle/src/config/iconUrl.ts`. Provide hover and focus details distinguishing looted from seen equipped. Never substitute a similar-looking item. Escape all dynamic text. No analytics, remote scripts or hidden research in HTML.

## Save and verify

1. Produce self-contained HTML and a Chromium PDF with backgrounds, after fonts load. Test offline at 320, 390 and 1280 px. Check chapter targets, overflow, images, tooltip focus and print page breaks. Review the actual text against the evidence, especially the opening and callback.
2. Use a fresh versioned folder at the requested destination (for local handoff, `~/Downloads/Chronicle-Wrapped-<year>-<edition>/`). Sanitize filenames and disambiguate collisions by realm. ZIP only an explicit allowlist of that recipient's HTML/PDF pairs. Never recursively zip the workspace. Group alts by confirmed owner, not guild or character name.
3. Save a separate private research ZIP and totals CSV **outside** the delivery folder. Include the data dictionary, cutoff, coverage gaps, methodology and evidence for revisions. Do not rely on scratch surviving workspace deletion.
4. Reopen every ZIP, verify CRCs, exact membership against the private owner map and one pair per character. Verify no other recipient's gift, account identifiers or research slipped in. Report paths, counts and limitations. Preserve earlier editions.
