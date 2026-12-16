# Focused fantasy progression reviewer pack

Date: 2026-12-16
Repository: `sixtoast/Anime-nexus-remustered`
Related change: PR #154

## Purpose

The full retrieval pool for `for-you-fantasy-progression` contains 1,021 candidate IDs. That pool is useful for internal recall evaluation, but it is an unreasonable manual-review workload for inspecting the current experimental ranking.

The focused pack contains only the raw relevance top 30 and bottom 30: 60 unique candidates total. Their order is deterministically shuffled, and the reviewer-facing files do not disclose which candidates came from the top or bottom.

## Blinding and content boundary

Reviewer-facing files contain:
- candidate entity ID;
- title and title variants;
- format, release status, release year, episode count and duration;
- genres;
- query intent and as-of date;
- blank diagnostic rating fields.

They do not contain:
- raw rank or top/bottom membership;
- relevance scores or score breakdowns;
- retrieval channel, source provenance or private diagnostics;
- synopsis evidence spans or raw synopsis descriptions;
- the full catalogue snapshot or broad 1,021-candidate pool.

The private diagnostic report retains the rank mapping. The shareable pack does not.

## Diagnostic-only status

The pack and its rating template are explicitly marked `diagnosticOnly`. They are not a representative sample and must not be used to calculate candidate recall, precision, NDCG or official benchmark metrics. The rating template intentionally differs from the official annotation compiler schema to prevent accidental compilation as full-pool labels.

For formal benchmark metrics, use the complete blinded pool, two independent ratings per candidate and the documented adjudication gate.

## Determinism and validation

The builder:
- requires a v2 fantasy progression private diagnostic report;
- requires exactly 30 top and 30 bottom candidates;
- rejects overlapping or duplicate IDs;
- validates the query and catalogue snapshot IDs against the source blinded pool;
- verifies that every selected ID exists in the source pool;
- deterministically shuffles IDs using a SHA-256 key derived from benchmark, query and snapshot IDs;
- copies only the allow-listed non-ranking candidate fields.

Unit tests cover 60-item count, unique IDs, deterministic order, private-field exclusion, overlap rejection, missing candidates and snapshot mismatch.

The GitHub workflow is manual-only and publishes this focused pack without the full snapshot, raw descriptions, manifest, prepared run file or private report.
