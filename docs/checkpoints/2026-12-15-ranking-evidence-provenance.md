# Ranking evidence provenance checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/ranking-evidence-provenance`  
**Scope:** Backend evidence aggregation and matching provenance. No rank weights or UI changes.

## Changes

- Preserve the source event IDs contributing to each directional preference aggregate feature.
- Add candidate-side source references and preference-side source event IDs to each matched feature summary.
- Validate optional aggregate source-event ID lists for non-empty, unique identifiers.
- Keep source IDs sorted for deterministic output.
- Carry provenance through the existing `PreferenceMatchingResult` used by ranking evidence and downstream explanation systems.
- Preserve backward compatibility for aggregate fixtures without source IDs; these report an empty preference provenance list.
- Add tests for aggregate source-event provenance and candidate/preference provenance in feature matches.

## Boundaries

- This does not add source-event IDs to taste-cluster feature summaries, whose current cluster contract does not retain exact supporting item/event membership. Those clusters remain separately identified by cluster ID, feature, support count and cohesion.
- Provenance identifiers are references for audit/explanation, not additional preference weights.
- No score blending, ranking calibration, outcome prediction, UI or paid inference changes.
