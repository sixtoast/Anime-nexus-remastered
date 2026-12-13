# Candidate recall evaluation CLI checkpoint — 2026-12-13

## Scope

Offline backend evaluation only. No UI changes or live provider requests.

## Added

- `scripts/evaluate-candidate-recall.ts`
- `lib/candidate-recall-evaluation-cli.test.ts`
- npm command `benchmark:recall:evaluate`
- Compiled relevance labels now preserve the original recommendation task, allowing task-to-retrieval validation.

## Inputs and checks

- Frozen AniList catalogue snapshot.
- Compiled human relevance labels from the annotation compiler.
- Retrieval results for exactly the same query set.
- Same benchmark and snapshot IDs across all files.
- Query task must match retrieval task.
- Relevant IDs, final candidates and pre/post-quota channel candidates must belong to the frozen catalogue.
- Candidate/channel diagnostics, channel sets and quota/global-cap counts are cross-validated.
- Private provenance sidecars are rejected as inputs.

## Metrics

The CLI writes a local candidate-recall report with overall, task and slice recall; pre-quota, post-quota and final channel recall; relevant losses due to channel quotas and global cap; exclusive contribution; channel overlap; anchor exclusions; and bounded-scan warnings.

No Recall@K/MRR is inferred from retrieval admission order. No relevance labels or ranking weights are fabricated.

## Validation

Pending CI.
