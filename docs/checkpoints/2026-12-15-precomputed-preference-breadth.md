# Precomputed preference breadth ordering checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/precompute-preference-breadth`  
**Base:** `3e42d797c538cdb23c506f1aa25564f2a3a1387d`  
**Scope:** Backend preference-retrieval ordering efficiency only. No UI changes.

## Problem

The breadth-first preference candidate sort computed the distinct matched-feature count inside its comparator. Sorting invokes the comparator repeatedly, so the same candidates repeatedly allocated temporary arrays and Sets to recompute invariant metadata.

## Change

- Precompute each candidate's distinct matched-feature count once after candidate collection.
- Sort using that cached count, then matched channel count, then canonical ID.
- Preserve the exact breadth-first ordering contract.
- Extend the existing multi-interest fixture to assert the complete deterministic order and matched-feature counts.
- Document the ordering and its tie-breaks.

## Expected complexity

Distinct-feature counting is performed once per candidate rather than repeatedly during O(C log C) comparisons. Sorting remains O(C log C); this change reduces repeated allocation and repeated feature-count work. No wall-clock performance claim is made.

## Boundaries

- No candidate membership, channel contributions, retrieval limits, scoring, ranking weights, quotas, UI, provider behaviour or dependencies changed.

## Validation

Pending pull-request CI.
