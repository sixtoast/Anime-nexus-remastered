# Shared feature evidence summary

## Purpose

Candidate retrieval and preference matching must interpret the same item-level feature evidence consistently. Previously, each subsystem implemented its own aggregation. This module provides one deterministic projection for scaled and boolean feature observations.

## Aggregation contract

For each feature:

1. Categorical values abstain from numeric comparison.
2. Source allow-lists and deny-lists are applied before aggregation.
3. Repeated observations with the same exact `sourceRef` are one evidence source. Only the newest `observedAt` observation is retained; older repeats are counted in diagnostics.
4. Distinct source references are combined with `confidence × coverage` weights.
5. Coverage is the maximum source coverage, never a sum.
6. Disagreement is the weighted mean absolute deviation from the combined value.
7. Source count is reported as a diagnostic, not treated as independent corroboration.

The resulting confidence is the confidence-weighted projection already used by preference matching. Disagreement remains a separate value and is not silently folded into confidence or retrieval score. Any later penalty or calibration must be justified by offline relevance evaluation.

## Consumer policies

- Preference matching excludes `synopsis-rule` and `derived-rule` interpretations and keeps its existing threshold policy.
- The local index applies its configured minimum confidence and coverage floors before aggregation.
- The local retrieval index uses its explicit eligible-source allow-list, defaulting to provider tags, structured metadata and human annotations.
- Both consumers use the same aggregation math and receive source references, observation count and disagreement.

## Diagnostics

The summary reports accepted observations, deduplicated repeats and the number of features with multiple distinct source references. The local index surfaces aggregate counts alongside posting counts.

## Validation

Tests cover weighted values, confidence, maximum coverage, disagreement, repeated-source deduplication, source allow-lists, categorical abstention, index postings and preference-matching integration.

## Boundaries

This is a backend-only evidence projection. It does not change UI, ranking weights, recommendation list optimisation, user preference aggregation or production persistence. It does not claim that multiple source references are statistically independent.
