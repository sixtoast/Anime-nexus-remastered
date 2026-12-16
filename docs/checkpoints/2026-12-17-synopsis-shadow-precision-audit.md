# Synopsis shadow precision audit

Date: 2026-12-17
Branch: `audit/synopsis-shadow-precision`
Base: `main` at `3d8fe2e5fb5b91610ec61794c7ff8cc480512b06`

## Purpose

Continue the recommendation-quality investigation after the v5 feature-evidence audit. Inspect the existing private synopsis shadow evidence against the frozen fantasy-progression benchmark. This is an audit-only change; no production retrieval, feature matching, scoring, ranking, list optimisation or persistence behaviour is changed.

## Frozen evidence inspected

- Offline benchmark workflow: `49829230802`.
- Private diagnostic artifact: `17015226576`.
- Shareable benchmark artifact: `17014676887`.
- Benchmark: `anime-nexus-query-suite-v1`.
- Snapshot: `anilist-2026-12-16-cdff9b46598aeaec` (1,301 catalogue items).
- Query: `for-you-fantasy-progression`.
- Feature map: `anilist-benchmark-feature-map-v5`.
- Synopsis rules: `anilist-synopsis-shadow-v1`.
- 271 eligible/scored candidates; 268 descriptions present and 3 missing.

The private report records 12 candidates with 12 evidence observations:
- Adventure structure: 5.
- Skill progression: 4.
- Character growth: 1.
- Humour prominence: 2.
- Party dynamics: 0.

This is 12/271 (4.43%) of eligible candidates with any shadow match. It is not a precision or recall estimate: there are no independent human feature labels.

## Match audit

The frozen snapshot was rechecked against the exact v1 phrase rules and the 271 eligible candidate IDs. The observed matches were:

| Feature | Candidate | Matched phrase | Audit note |
|---|---|---|---|
| Adventure structure | Plunderer | quest to find | Explicit goal-directed quest. |
| Adventure structure | Pocket Monsters | embarks on a journey | Journey is explicit; destination/structure is broad. |
| Adventure structure | Isekai wa Smartphone to Tomo ni. | sets off on a journey | The synopsis describes loosely directed travel; structural strength is uncertain. |
| Adventure structure | NARUTO: Shippuuden | quest to save | Explicit rescue objective. |
| Adventure structure | SPY×FAMILY | embark on an adventure | Generic promotional phrasing; weak evidence of sustained adventure structure. |
| Skill progression | ARIA The NATURAL | training to become | Occupational training to become a professional gondolier; not fantasy/combat progression. |
| Skill progression | Dragon Ball | trains to become | Training to become a stronger martial artist; direct progression evidence. |
| Skill progression | Soul Eater | become stronger | Generic aspiration; progression mechanism and prominence are unclear. |
| Skill progression | Uchuu Kyoudai | training to be | Astronaut career training; not fantasy/adventure skill progression. |
| Character growth | Fate/Zero 2nd Season | find his purpose | Motivation/purpose wording alone does not establish character growth. |
| Humour prominence | Gintama° | humor | Direct humour description. |
| Humour prominence | Gintama': Enchousen | slapstick | Direct comedy-style description. |

The exact phrases above are short evidence spans, not reproductions of full synopsis text.

## Findings

1. **Party dynamics remains completely uncovered** by this synopsis rule set on this candidate pool.
2. **Adventure structure has mixed semantic strength.** The quest-to-find and quest-to-save examples are direct; generic journey/adventure wording can overstate structural evidence.
3. **Skill progression has cross-domain false-positive risk.** Career training and general aspirations can match without representing the fantasy progression intended by this query.
4. **Character growth has a weak match.** Finding a purpose may describe motivation rather than demonstrated change.
5. **Humour matches are the clearest examples**, but two observations are far too few to claim adequate coverage.
6. No rule should be broadened merely to increase hit counts. A larger number of weak matches would make the evidence layer less trustworthy.
7. These observations remain shadow-only and do not affect candidate retrieval, preference matching, relevance scores or final list selection.

## Code change in this branch

The prior private report exposed:
- aggregate counts across all eligible candidates; and
- matched evidence spans only on the raw top 30, bottom 30 and selected list.

That meant the complete set of 12 matches could not be inspected directly from the private report. The report now adds `synopsisShadowAudit.matches`, a private list containing each matched candidate's benchmark ID, title, raw relevance rank and evidence observations.

The list is generated from the same already-computed shadow evidence map. It does not add new rules, fetch data, persist synopsis text or affect scoring. The existing top/bottom and selected-list details remain unchanged.

A regression test verifies that all matched feature observations, title and rank are present in the private audit list. Full local test/typecheck/build validation is still pending.

## Next steps

1. Run the focused diagnostic-report test and full library tests on Node 22.
2. Regenerate the private fantasy-progression diagnostic from the same frozen snapshot using this branch; confirm the full match list is present and scores/ranks remain identical.
3. Use the full match list to prepare a small, independent feature-evidence adjudication sample. Keep relevance judgements and feature-presence judgements separate.
4. Review the existing 60-title blinded top/bottom diagnostic pack separately; do not use it for candidate recall or formal ranking metrics.
5. Do not modify phrase rules, scorer weights or production ranking until independent judgements support a specific change.

## Safety and branch boundaries

- No synopsis body text is copied into the report; only short matched spans are retained.
- The full match list remains inside the private diagnostic artifact, never reviewer pools or public manifests.
- No paid services, external model inference, production writes or user data are involved.
- Keep PR #161 separate. This work is on `audit/synopsis-shadow-precision`; do not merge without review and explicit approval.
