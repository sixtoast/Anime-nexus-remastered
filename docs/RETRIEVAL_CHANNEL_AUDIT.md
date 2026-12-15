# Retrieval channel audit and benchmark integration

## Purpose

The retrieval pipeline has three distinct candidate-set stages:

1. **Pre-quota:** IDs returned by an individual retrieval channel within its bounded local scan.
2. **Post-quota:** IDs retained by that channel's configured quota, before the global cap.
3. **Final admission:** candidates retained by the multi-channel union under the global candidate cap.

These sets must remain distinct. A channel can discover a relevant item that is later removed by its own quota or by the global cap. Reporting only final admissions makes channel quality and quota effects indistinguishable.

## Retrieval audit contract

Each `CandidateRetrievalResult` includes a private `channelCandidates` sidecar:
- `candidateIds`: pre-quota IDs observed from that channel;
- `postQuotaCandidateIds`: IDs retained by that channel quota;
- `sourceTruncated`: the channel reached its bounded scan limit, so additional candidates may exist.

IDs are sorted in the sidecar. Retrieval rank and score are not exposed there. The final `candidates` list remains the production admission result. Query anchors are excluded from every channel before quota application; the number excluded is reported separately.

When a request includes both a preference snapshot and explicit feature targets, these are retrieved independently: long-term/recent/session taste evidence belongs to `preference-profile`, while current request targets belong to `explicit-feature-target`. The two channels retain separate pre-quota candidate sets and quotas, even when they discover the same item. This prevents explicit intent from disappearing into the preference channel's audit and quota accounting.

Current bounded scans:
- local feature, neighbour, lexical and relationship channels: 500;
- preference-profile channel: 5,000.

`sourceTruncated` is conservative: reaching the cap does not prove that another result exists, but it warns that the scan may be incomplete. `quotaDroppedCount` counts observed results beyond the quota and is a lower bound when `sourceTruncated` is true.

Retrieval policies must provide exactly one integer quota for each of the five known channels. A quota of zero intentionally disables a channel; missing or unknown channel keys are rejected rather than silently treated as disabled. Each quota is bounded from 0 to 500, and the global maximum is bounded from 1 to 5,000.

## Evaluation contract

Candidate recall reports:
- final recall after the global cap;
- pre-quota channel recall;
- post-quota channel recall;
- relevant candidates lost to the channel quota;
- relevant candidates lost to the global cap;
- channel-exclusive relevant contribution measured before quotas;
- pre-quota pairwise channel Jaccard overlap;
- bounded-scan warnings;
- anchor-exclusion counts.

Overall recall remains based on the final admitted candidate set. No Recall@K or MRR is inferred from retrieval admission order.

## Blinded benchmark integration

`createRecommendationBenchmarkReviewPacketFromRetrieval` maps the pre-quota candidate sets into the existing blind pool builder, adds optional baseline-popular/editorial controls and reproducible random controls, and keeps retrieval audit details in the private sidecar. The reviewer-facing packet continues to omit source, rank, score, popularity, catalogue links and provenance. Query anchors are excluded from candidate pools and random controls.

All candidates are checked against the exact frozen catalogue snapshot by the existing pool builder. Human labels remain separate from retrieval evidence.

## Boundaries

Backend-only. No UI, ranking weights, cross-channel score blending or live provider calls. The work improves measurement and auditability; it does not claim that any channel is more relevant until human judgements exist.


## Preference retrieval index efficiency

Preference-profile lookup traverses the inverted posting list for each positive preference channel instead of scanning every catalogue profile repeatedly. Its diagnostics expose `featurePostingVisitCount`, the total posting entries visited across channels. This is an operational work counter, not a relevance or ranking signal. It makes sparse-query behaviour observable and allows future catalogue-scale benchmarks to compare work against the total profile count without relying on wall-clock timing.


## Item-neighbour retrieval index efficiency

Item-neighbour search uses the union of inverted feature postings for the known anchor profiles. Since weighted Jaccard similarity is zero for profiles with no shared indexed features, unrelated catalogue entries do not need a similarity calculation. The diagnostic form `searchSimilarWithDiagnostics` reports anchor count, posting visits, candidate profiles and total index profiles. The existing `searchSimilar` API remains a hits-only wrapper for callers that do not need diagnostics. Posting visits count repeated entries across anchor features; `candidateProfileCount` counts non-anchor profiles actually evaluated for similarity. Neither is a relevance signal.


## Lexical retrieval index efficiency

The local BM25 lexical index maintains an inverted term-to-document posting map alongside document frequencies. Query evaluation unions the postings for normalised query terms and scores only documents containing at least one query term; document-frequency and average-document-length statistics still use the full indexed catalogue. `searchLexicalWithDiagnostics` reports query-term count, posting visits, candidate-document count and total indexed documents. The existing `searchLexical` method remains a hits-only compatibility wrapper. Posting visits count repeated document entries across query terms.


## Relationship-graph retrieval index efficiency

The local index maintains reverse relationship adjacency keyed by target canonical ID. Graph retrieval reads each anchor's outgoing relationships and the incoming relationships indexed for that anchor, rather than scanning every catalogue profile for reverse edges. `searchRelatedWithDiagnostics` reports unique anchor count, relationship-edge visits, non-anchor candidate-profile count and total indexed profiles. The existing `searchRelated` method remains a hits-only compatibility wrapper. Edge visits include conflicted or relation-filtered edges because those edges are still inspected before eligibility filtering.


## Constant-time index posting diagnostics

The feature posting total is maintained incrementally as unique profile-feature memberships are inserted during index construction. Reading `index.diagnostics.postingCount` therefore does not traverse every feature posting list. This matters because preference retrieval includes the total posting count in its request diagnostics; computing it by reduction on each request would reintroduce a catalogue-wide scan on the retrieval path.


## Preference breadth ordering efficiency

Preference candidate breadth metadata (the number of distinct positive preference features matched) is computed once per candidate before sorting. The sort comparator then reads the precomputed count instead of rebuilding a `Set` for both candidates on every comparison. Ordering remains: distinct matched feature count descending, matched channel count descending, then canonical ID ascending.


## Weighted-Jaccard comparison allocation

The item-neighbour similarity calculation now iterates the left feature map for shared and left-only terms, then the right map only for right-only terms. It no longer allocates a temporary union `Set` for every anchor/candidate pair. The weighted min/max sums and resulting similarity are unchanged; regression coverage checks equal one-sided feature contributions.
