# Taste-cluster provenance checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/taste-cluster-provenance`  
**Scope:** Backend taste-cluster evidence traceability. No ranking or UI changes.

## Changes

- Extend the internal positive-like seed record with its exact source event ID.
- Preserve the selected positive-like event for each supporting anime item when a taste cluster is built.
- Add optional `supportingEventIds` to `PreferenceCluster`, sorted deterministically and aligned one-to-one with `supportingItemCount`.
- Validate that provided support IDs are non-empty, unique and exactly match the supporting item count.
- Pass cluster support event IDs through preference matching into each matched feature's `preferenceSourceEventIds`.
- Add tests verifying cluster build output and downstream match provenance.

## Boundaries

- The field is optional for compatibility with previously constructed profiles; newly generated clusters include it.
- The builder retains the strongest selected explicit-like event per supporting item, consistent with the existing cluster seed selection rule.
- These identifiers explain which user events support a cluster; they do not add weight or change cluster discovery.
- No ranking weights, UI, paid inference or cloud sync changes.
