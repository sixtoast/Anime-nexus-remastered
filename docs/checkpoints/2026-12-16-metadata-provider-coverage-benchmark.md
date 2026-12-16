# Metadata provider coverage benchmark

Date: 2026-12-16
Branch: `feat/metadata-provider-coverage-benchmark`

## Purpose

Compare candidate public metadata sources against the same deterministic AniList catalogue sample before adopting any provider. This is a metadata-quality experiment only; it must not modify retrieval, feature extraction, scoring, ranking or production persistence.

## Providers

- AniList: existing frozen baseline.
- Tenrai: unauthenticated, unofficial MAL-compatible API exposing anime detail including synopsis, background, genres, themes and demographics. Tenrai documents 120 requests/minute and 4 requests/second; the benchmark spaces requests by 1.1 seconds. The public Jikan API was discontinued on 1 October 2026, so it is not a live provider candidate; Jikan remains an option only if we later evaluate self-hosting its open-source parser/API.
- Kitsu: unauthenticated public JSON:API read endpoints, queried through the MAL external-ID mapping and nested item/categories include. Kitsu does not publish a numeric rate limit in its API docs; the benchmark conservatively spaces calls by 1.05 seconds.
- AniDB: deliberately deferred from this first automated pass. Its specialist metadata is promising, but its HTTP/UDP interfaces have stricter client and rate-limit requirements. Assess separately before integration.

## Sampling

The workflow exports a fresh frozen AniList snapshot and chooses a deterministic systematic sample across AniList popularity order. Default pilot: 100 titles with a MAL ID. It is not a random sample and does not support a full-catalogue coverage claim. A later larger run should validate the findings.

## Metrics

- MAL ID coverage in the AniList catalogue.
- Provider match rate against MAL IDs.
- Synopsis and background availability.
- Presence of provider taxonomy labels.
- Candidate counts with labels matching a controlled set of target feature signals.
- Per-title provider matches and label evidence for manual audit.
- Provider requests have a 10-second timeout, at most two attempts, and a circuit breaker after three consecutive failures; remaining sample rows are marked skipped for that provider rather than hanging the workflow.

Feature-label matching is a coverage proxy, not semantic truth. Generic labels are not promoted to validated feature evidence. In particular, broad Comedy is not treated as proof of humour prominence; Found Family is not treated as proof of party dynamics; Adventure genre alone is not proof of quest/adventure structure.

## Data handling

Synopsis/background text is fetched and inspected in memory, but is not written to the artifact. The private report contains presence flags, taxonomy labels, match status, counts and source metadata only. No recommendation ranking is changed.

## Acceptance criteria for adoption

A provider should only be integrated if it:
1. Has a meaningful match rate on the shared sample.
2. Improves structured target-feature coverage over AniList by a measurable margin.
3. Adds evidence that is specific enough to avoid the false-positive mappings already identified.
4. Has usable terms, stable access, acceptable freshness and no mandatory paid tier/API key.
5. Can be cached locally with source, retrieval time, provider ID and field-level provenance.

## References

- Tenrai: https://api.tenrai.org/documentation and https://api.tenrai.org/llms.txt\n- Jikan public API discontinuation notice: https://github.com/jikan-me/jikan-rest/issues/613\n- Jikan self-hostable implementation: https://github.com/jikan-me/jikan-rest
- Kitsu API: https://hummingbird-me.github.io/api-docs/
- AniList API: https://docs.anilist.co/
- AniDB API: https://wiki.anidb.net/API
