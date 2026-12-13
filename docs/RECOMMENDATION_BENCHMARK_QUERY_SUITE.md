# Recommendation benchmark query suite v1

## Purpose

The versioned suite in `data/benchmarks/query-suites/anime-nexus-v1.json` provides a balanced first evaluation set for all seven recommendation tasks. It is designed to expose retrieval strengths and failure modes, not to encode expected rankings or act as ground-truth relevance labels.

## Coverage

The suite contains 14 authored queries, two per task:

| Task | Query cases | Main dimensions |
|---|---|---|
| `for_you` | fantasy progression; action + romance | synthetic preference profile, broad taste |
| `tonight` | short comedy; under-two-hour film | runtime and format constraints |
| `similar_to_title` | Dandadan; Haikyuu | anchor similarity, feature and lexical retrieval |
| `because_you_liked` | Mushoku Tensei; KonoSuba | anchor context plus synthetic preference evidence |
| `hidden_gems` | fantasy; romance | novelty pressure against a separate popularity baseline |
| `franchise_next` | Re:Zero season 1; Re:Zero season 2 | directed sequel relationships |
| `mood` | bittersweet/hopeful; light comedy | emotional feature retrieval and lexical intent |

Each query requests 20 candidates. The suite samples up to 8 popularity-baseline controls and 8 deterministic random controls per query. Baseline candidates may overlap with retrieved candidates; duplicates are deduplicated while retaining all provenance. Control sources are recorded only in the private sidecar, never in reviewer-facing packets.

## Anchor catalogue references

The suite uses AniList provider IDs so it remains human-readable. The preparation compiler resolves them against the exact frozen snapshot and fails if any are missing.

- Dandadan — AniList 171018: https://anilist.co/anime/171018
- Haikyuu!! — AniList 20464: https://anilist.co/anime/20464
- Mushoku Tensei — AniList 108465: https://anilist.co/anime/108465
- KonoSuba — AniList 21202: https://anilist.co/anime/21202
- Re:Zero — AniList 21355: https://anilist.co/anime/21355
- Re:Zero Season 2 — AniList 108632: https://anilist.co/anime/108632
- Re:Zero Season 2 Part 2 — AniList 119661: https://anilist.co/anime/119661

The two franchise-next cases test the Re:Zero sequel chain. They rely on the snapshot's directed AniList relations, not title-string matching.

## Synthetic preference profiles

The `for_you` and `because_you_liked` cases include synthetic explicit-like events attached to selected catalogue items. These events exist only to exercise the preference-profile retrieval channel and are not copied from the user's actual history or account.

The suite uses recent synthetic events (seven days before snapshot capture) so they contribute to both stable and recent preference summaries. The compiler converts `ageDays` into exact timestamps for the selected snapshot.

## Feature coverage

The cases exercise:
- narrative: world-building, character-focus, stakes;
- emotional: humour, warmth, melancholy, hope, wonder, romance, darkness;
- experience: action-intensity;
- relationships: chemistry, ensemble-focus, rivalry, relationship-progression.

The AniList profile mapper has explicit low-confidence mappings for selected tags such as Tragedy, Iyashikei and Rehabilitation. These are weak descriptive signals, not definitive mood labels. Missing tags remain unknown.

## Prepare and run

1. Export a frozen catalogue snapshot:
   ```bash
   npm run benchmark:catalogue:anilist -- --pages-per-slice=10 --include-ids=171018,20464,108465,21202,21355,108632,119661
   ```
2. Compile the suite for that snapshot. Replace the date in the example with the actual exported file:
   ```bash
   npm run benchmark:run:prepare -- --suite data/benchmarks/query-suites/anime-nexus-v1.json --snapshot data/benchmarks/catalogue-snapshots/anilist-YYYY-MM-DD.json
   ```
3. Run the prepared file:
   ```bash
   npm run benchmark:run:offline -- --input data/benchmarks/queries/prepared/anime-nexus-query-suite-v1-YYYY-MM-DD.json
   ```

The export command includes all seven suite anchor/franchise IDs explicitly, in addition to the bounded popularity, score and ID slices. The exporter verifies every requested ID is returned and deduplicates it into the frozen snapshot. The preparation command injects the snapshot's as-of date and capture timestamp, resolves provider IDs into benchmark IDs, and dates synthetic preference events. Both commands refuse to overwrite prior outputs.

## Human evaluation protocol

The suite does not generate labels. Two reviewers independently score every candidate using the existing annotation rubric for relevance, constraint fit, diversity/novelty and confidence. Reviewers receive only the blind reviewer-pool JSON. Keep retrieval results and provenance sidecars private until independent scoring is complete.

Adjudicate disagreements before compiling the relevance set. Use the compiled labels to measure per-channel recall, marginal contribution, quota loss, candidate duplication and task-level quality. Do not optimise against popularity baselines or model-generated relevance labels.
