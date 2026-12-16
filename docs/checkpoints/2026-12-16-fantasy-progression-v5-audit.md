# Fantasy progression diagnostic — v5 audit checkpoint

Date: 2026-12-16
Repository: `sixtoast/Anime-nexus-remustered`
Base branch: `main`
Feature map: `anilist-benchmark-feature-map-v5`
Scorer: `fantasy-progression-diagnostic-v1` (experimental; not calibrated)

## Run and artefact provenance

- Benchmark workflow run: [49824471450](https://github.com/sixtoast/Anime-nexus-remustered/actions/runs/49824471450) — success.
- Quality workflow run: [49824471664](https://github.com/sixtoast/Anime-nexus-remustered/actions/runs/49824471664) — success.
- Library workflow run: [49824471518](https://github.com/sixtoast/Anime-nexus-remustered/actions/runs/49824471518) — success.
- Private diagnostic artifact: `17011029416` (`anime-nexus-private-diagnostic-49824471450`).
- Shareable benchmark artifact: `17013177500` (`anime-nexus-offline-benchmark-49824471450`).
- Snapshot: `anilist-2026-12-16-67056c3e371354a2`, captured 2026-12-16.
- v5 report: `fantasy-progression-diagnostic-report.json`.
- Report remains private. Never copy raw scores, private provenance or diagnostics into blinded reviewer packets.

## Scope and query

Query ID: `for-you-fantasy-progression`

> Recommend fantasy adventures with meaningful character growth, satisfying progression, lively party dynamics and humour, without making grimness the main attraction.

Targets: fantasy-setting, adventure-structure, character-growth, skill-progression, party-dynamics, humour-prominence; avoid grimness-prominence.

Hard eligibility:
- Released-only: FINISHED, RELEASING, HIATUS accepted; NOT_YET_RELEASED and CANCELLED excluded; unknown release status fails closed pending evidence.
- Allowed formats: TV, TV_SHORT, MOVIE, SPECIAL, OVA, ONA. MUSIC excluded.

## Workflow and eligibility result

- Retrieved: 300.
- Eligible and scored: 271.
- Excluded: 29.
- Needs evidence: 0.
- Selected by list optimiser: 20.
- Exclusions: 26 NOT_YET_RELEASED, 3 format mismatch, 2 unknown format.
- Release status is not proof of legal streaming availability in a user's region.

All three workflows passed. Benchmark steps included catalogue-depth validation, frozen catalogue export, benchmark preparation, private diagnostic generation, and separate uploads for private and blinded/shareable outputs.

## v4 → v5 taxonomy regression check

The v5 feature-map correction removed two invalid semantic mappings while leaving scorer mathematics unchanged:

1. `Found Family` no longer maps to `party-dynamics`; it remains mapped to `found-family`.
2. `Travel` no longer maps to `adventure-structure`.

Observed on the same candidate identities:
- Fruits Basket: 1st Season: v4 raw rank 1, score 0.5692; v5 raw rank 3, score 0.5569. In v5 its party-dynamics fit is unknown, not positive. It retains separate character-growth evidence.
- K-ON! Movie: v4 raw rank 9, score 0.5488; v5 raw rank 72, score 0.5244. It no longer receives adventure-structure fit from Travel.

Important comparison caveat: v4 snapshot was `anilist-2026-12-16-e0cea6b5e7f7efc3`; v5 snapshot is `anilist-2026-12-16-67056c3e371354a2`. Because the frozen snapshots differ, score/rank changes cannot be causally attributed to the mapping correction alone. The direct v5 feature evidence confirms that the false-positive mappings are absent.

## Main diagnostic findings

1. Taxonomy correction worked for the two audited mappings.
2. Overall evidence coverage remains poor. The v5 raw top 30 have approximately 8.3%–20.3% coverage. A high score is not evidence that a candidate satisfies all major parts of the query.
3. Dungeon Meshi ranks first with strong fantasy-setting and adventure-structure evidence, but growth, skill progression, party dynamics and humour prominence are unknown in this report. Its grimness fit is 0.80.
4. Party-dynamics is unknown across the inspected top 30; the current AniList feature mapping does not yet provide usable direct coverage for this query.
5. Raw relevance ranking and list-optimised selection are separate outputs. The list optimiser can substantially reorder candidates due to diversity penalties. It must not be presented as the raw ranking.
6. The scorer and its weights remain experimental and not calibrated. Do not wire this diagnostic into production or tune weights against this small diagnostic without independent adjudicated evaluation.
7. Do not change scorer mathematics in the next step. First audit feature coverage and the list optimiser separately, using the documented benchmark and reviewer protocols.

## v5 raw relevance top 30

| Rank | Candidate | Score | Evidence coverage |
|---:|---|---:|---:|
| 1 | Dungeon Meshi | 0.5625 | 16.8% |
| 2 | Dandadan 2nd Season | 0.5617 | 19.5% |
| 3 | Fruits Basket: 1st Season | 0.5569 | 16.9% |
| 4 | Majo no Takkyuubin | 0.5524 | 11.8% |
| 5 | Ore dake Level Up na Ken: Season 2 - Arise from the Shadow | 0.5502 | 20.3% |
| 6 | Mob Psycho 100 II | 0.5489 | 14.3% |
| 7 | Hotarubi no Mori e | 0.5478 | 12.2% |
| 8 | One Punch Man 3 | 0.5477 | 12.1% |
| 9 | Bakemonogatari | 0.5475 | 14.3% |
| 10 | Fruits Basket: 2nd Season | 0.5475 | 11.9% |
| 11 | Kobayashi-san Chi no Maidragon | 0.5459 | 15.4% |
| 12 | Dandadan | 0.5428 | 11.9% |
| 13 | Nisemonogatari | 0.5427 | 17.8% |
| 14 | ARIA The NATURAL | 0.5426 | 11.9% |
| 15 | CLANNAD: After Story | 0.5399 | 13.9% |
| 16 | Monogatari Series: Second Season | 0.5395 | 8.9% |
| 17 | Ore dake Level Up na Ken | 0.5393 | 19.4% |
| 18 | JoJo no Kimyou na Bouken: Diamond wa Kudakenai | 0.5393 | 19.2% |
| 19 | CLANNAD | 0.5375 | 13.9% |
| 20 | Yuu☆Yuu☆Hakusho | 0.5374 | 10.8% |
| 21 | Shoujo Kakumei Utena | 0.5371 | 12.9% |
| 22 | Monogatari Series: Off & Monster Season | 0.5367 | 14.5% |
| 23 | Kobayashi-san Chi no Maidragon S | 0.5365 | 14.7% |
| 24 | K-ON!! | 0.5365 | 10.5% |
| 25 | Dungeon ni Deai wo Motomeru no wa Machigatteiru Darou ka | 0.5363 | 13.3% |
| 26 | Tempal: Item no Chikara | 0.5350 | 10.1% |
| 27 | Wonder Egg Priority | 0.5350 | 8.9% |
| 28 | FLCL | 0.5346 | 14.8% |
| 29 | Horimiya: piece | 0.5346 | 8.3% |
| 30 | Seishun Buta Yarou wa Bunny Girl Senpai no Yume wo Minai | 0.5341 | 8.9% |

## v5 raw relevance bottom 30

| Rank | Candidate | Score | Evidence coverage |
|---:|---|---:|---:|
| 242 | Shixiong A Shixiong Final | 0.5000 | 0.0% |
| 243 | Zeri Feisheng | 0.5000 | 0.0% |
| 244 | Taigu Shen Zun | 0.5000 | 0.0% |
| 245 | Sarangui Heartsping: Goraeboseok-ui Jeonseol | 0.5000 | 0.0% |
| 246 | ROAD OF NARUTO | 0.5000 | 0.0% |
| 247 | Menghuan Xiyou: Lei Nu Weiji | 0.5000 | 0.0% |
| 248 | Wanmei Shijie 7 | 0.5000 | 0.0% |
| 249 | Uchuu Kyoudai | 0.5000 | 0.0% |
| 250 | Unko-san: Tsuiteru Hito ni Shika Mienai Yousei Junjou Ha | 0.5000 | 0.0% |
| 251 | Jueshi Zhan Hun 2 | 0.5000 | 0.0% |
| 252 | Toruru's Adventure | 0.5000 | 0.0% |
| 253 | Code Geass: Hangyaku no Lelouch | 0.4998 | 16.6% |
| 254 | Hikaru ga Shinda Natsu | 0.4992 | 13.3% |
| 255 | Gintama. | 0.4988 | 8.3% |
| 256 | Nanatsu no Taizai: Kamigami no Gekirin | 0.4986 | 8.1% |
| 257 | Hagane no Renkinjutsushi: FULLMETAL ALCHEMIST | 0.4972 | 22.8% |
| 258 | Gintama.: Shirogane no Tamashii-hen | 0.4971 | 8.3% |
| 259 | Elfen Lied | 0.4958 | 18.5% |
| 260 | Fate/stay night | 0.4946 | 11.2% |
| 261 | Bai Ri Cheng Wang | 0.4946 | 16.2% |
| 262 | Tate no Yuusha no Nariagari Season 3 | 0.4943 | 11.4% |
| 263 | Ginga Eiyuu Densetsu | 0.4937 | 7.4% |
| 264 | Cyberpunk: Edgerunners | 0.4937 | 7.6% |
| 265 | Dou Po Cangqiong: Nian Fan 3 | 0.4926 | 2.4% |
| 266 | Dou Po Cangqiong 4 | 0.4926 | 2.4% |
| 267 | Yao Shen Ji 10 | 0.4926 | 2.4% |
| 268 | Dou Po Cangqiong: Nian Fan 2 | 0.4926 | 2.4% |
| 269 | Nippon Sangoku | 0.4923 | 10.0% |
| 270 | Gintama.: Shirogane no Tamashii-hen - Kouhan-sen | 0.4913 | 8.3% |
| 271 | Nanatsu no Taizai: Funnu no Shinpan | 0.4893 | 8.1% |

The zero-coverage bottom entries are uninformative negatives: their scores remain near the neutral prior because the system lacks evidence. They should not be labelled bad recommendations solely from this rank.

## v5 list-optimised selected 20

This is the optimiser output order (not raw relevance order):
1. Dungeon Meshi
2. Fruits Basket: 1st Season
3. Dandadan 2nd Season
4. Ore dake Level Up na Ken: Season 2 - Arise from the Shadow
5. Majo no Takkyuubin
6. Hotarubi no Mori e
7. Nisemonogatari
8. Bakemonogatari
9. Mob Psycho 100 II
10. Kobayashi-san Chi no Maidragon
11. ARIA The NATURAL
12. Fruits Basket: 2nd Season
13. One Punch Man 3
14. CLANNAD: After Story
15. JoJo no Kimyou na Bouken: Diamond wa Kudakenai
16. Shoujo Kakumei Utena
17. Ore dake Level Up na Ken
18. Dandadan
19. CLANNAD
20. K-ON!!

## Next investigation — no scorer edits yet

1. Audit why the target feature taxonomy/evidence layer has almost no party-dynamics evidence and weak coverage for skill progression, character growth and humour prominence. Do not add broad synonyms without validating semantic precision.
2. Inspect the group aggregation and coverage policy. Unknown groups are not directly penalised, but sparse evidence still permits high ranks. Consider a minimum-evidence/coverage eligibility for explanations or a separate confidence tier, not an arbitrary score penalty.
3. Audit list-optimiser behaviour independently. Diversity penalties around 0.10–0.12 are large relative to the narrow raw-score spread (roughly 0.49–0.56), and can materially reorder output. Evaluate whether this is intended and whether the selected list remains relevant to explicit intent.
4. Add adversarial query-specific checks: fantasy slice-of-life, found-family without quest structure, journey/travel without adventure structure, skill progression without fantasy, grim fantasy with strong progression, and party-based adventures with humour.
5. Keep the offline diagnostic private and experimental. Do not make production ranking changes until independent blinded annotations and ranking metrics support them.

## Documentation guardrails

Follow:
- `docs/OFFLINE_RECOMMENDATION_BENCHMARK.md`
- `docs/RECOMMENDATION_DIAGNOSTIC_BASELINE_PLAN.md`
- `docs/RECOMMENDATION_BENCHMARK_ANNOTATION_PROTOCOL.md`
- `docs/RECOMMENDATION_BENCHMARK_POOLING.md`
- `docs/RECOMMENDATION_BENCHMARK_QUERY_SUITE.md`
- `docs/RECOMMENDATION_BENCHMARK_RANKING_EVALUATION.md`
- `docs/RECOMMENDATION_BENCHMARK_REVIEW_PROTOCOL.md`

The private report is an audit instrument, not a production recommendation list or a reviewer-facing artefact.
