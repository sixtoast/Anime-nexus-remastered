# Benchmark artifact audit and reviewer availability context — 2026-12-16

## Artifact inspected

- GitHub Actions run: `49672871356`
- Uploaded archive: `anime-nexus-offline-benchmark-49672871356.zip`
- Benchmark: `anime-nexus-query-suite-v1`
- Frozen snapshot: `anilist-2026-12-15-fae13a5611c80183`
- Snapshot capture: `2026-12-15T23:23:48.529Z`

The ZIP was inspected locally. The archive contains the frozen AniList catalogue, authored query suite, aggregate manifest, 14 blinded reviewer pools and 14 empty annotation templates. It does not contain private retrieval provenance, scores or channel diagnostics.

## Integrity checks

- 1,301 snapshot items; benchmark entity IDs and AniList provider IDs are unique.
- The snapshot source query uses `isAdult: false`; the snapshot mapper rejects records unless `isAdult === false`.
- 14 authored queries cover all seven task types.
- 14 reviewer pools contain 8,101 candidates in total.
- Every candidate ID resolves to the frozen snapshot and all exposed candidate fields match the snapshot.
- No duplicate candidates, anchor leakage, template/pool ID mismatches or pre-filled ratings/adjudications.
- Reviewer packets expose no score, popularity, favourites, source URL, retrieval channel, retrieval order or provenance.
- The 14 annotation templates are empty and tied to the same snapshot ID.

## Known benchmark limits

- The popular, score-sorted and descending-ID discovery slices each fetched 10 pages of 50 and ended with `hasNextPage=true`. They are explicitly bounded/truncated samples, not a complete AniList catalogue.
- Several retrieval channels reached their 500-record source cap (`sourceTruncated=true`). These limits remain visible in the aggregate diagnostics; they must be considered when interpreting candidate recall.
- The reviewer workload is 8,101 candidates × two independent initial reviewers = 16,202 initial candidate ratings, before any adjudications.
- This artifact is retrieval/pooling output only. It contains no human labels and no ranked `RecommendationServiceResult` replay, so it cannot yet support ranking metrics or weight calibration.

## Issue found before annotation

The reviewer-facing candidate schema omitted AniList `status`, although the frozen snapshot contains it. This prevents reviewers from reliably determining whether a title was available on the query's as-of date.

The issue materially affects time-sensitive tasks:
- `tonight-short-comedy`: 82 of 534 candidates have snapshot status `NOT_YET_RELEASED`.
- `tonight-movie-adventure`: 51 of 382 candidates have snapshot status `NOT_YET_RELEASED`.
- `franchise-next-rezero-season-two`: 35 of 221 candidates have snapshot status `NOT_YET_RELEASED`.

The old reviewer pools only expose release year, which may be null, so reviewers cannot consistently judge as-of availability from the packet. Do not send this artifact for annotation.

## Fix on this branch

- Add the frozen non-ranking `status` field to reviewer-facing candidate and anchor details.
- Add a regression test proving `NOT_YET_RELEASED` survives into the blind packet.
- Clarify the annotation/reviewer protocol: for the current `tonight` and `franchise_next` fixtures, `NOT_YET_RELEASED` at `asOfDate` is hard-constraint `fail`; missing status is `unknown`. Other tasks do not fail on status alone unless their query requires current availability.
- Update the pooling documentation to explain why status is included and that it is not a ranking signal.

No recommendation retrieval/scoring/ranking code, weights, production data, Neon schema, database writes, paid services or user profiles were changed.

## Next steps

1. Pass the library/domain test suite and review CI.
2. Merge the reviewer-context fix.
3. Rerun the manual offline benchmark workflow to produce a fresh snapshot and reviewer packets containing status.
4. Only then prepare two separate copies of each annotation template for independent reviewers. Do not share ratings before both initial reviews are complete.
5. Run agreement analysis, adjudicate disagreements, compile labels, then replay the recommendation service and evaluate raw relevance rank and final list separately.
