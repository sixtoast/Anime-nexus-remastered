# Metadata provider coverage benchmark

Date: 2026-12-16
Branch: `feat/benchmark-animap-anidb-ann-coverage`

## Purpose

Compare candidate public metadata sources against the same deterministic AniList catalogue sample before adopting any provider. This is a metadata-quality experiment only; it must not modify retrieval, feature extraction, scoring, ranking or production persistence.

## Providers

- AniList: existing frozen baseline.
- Tenrai: unauthenticated, unofficial MAL-compatible API exposing anime detail including synopsis, background, genres, themes and demographics. Tenrai documents 120 requests/minute and 4 requests/second; the benchmark spaces requests by 1.1 seconds. The public Jikan API was discontinued on 1 October 2026, so it is not a live provider candidate; Jikan remains an option only if we later evaluate self-hosting its open-source parser/API.
- Kitsu: unauthenticated public JSON:API read endpoints, queried through the MAL external-ID mapping (`include=item`) followed by the resolved anime record (`include=categories`). Kitsu does not publish a numeric rate limit in its API docs; requests are conservatively paced.
- AniMap: unauthenticated read-only aggregation and cross-service mapping API. The benchmark resolves MAL IDs through `/api/v1/map/mal/{id}`, then reads cached AniDB and ANN detail where IDs exist. AniDB contributes synopsis plus weighted tags; ANN contributes genre/theme distinctions and plot summaries. AniMap says it currently imposes no usage limit, but the API is actively developed and snapshot-based.
- AniDB: specialist tag source surfaced through AniMap. AniDB data is CC BY-NC-SA 4.0; this is a research candidate only until the licence is reviewed for the site's intended use.
- Anime News Network: ANN data surfaced through AniMap. ANN requires attribution and a link to its encyclopedia entry when displaying data; its direct API docs also request conservative caching and one request per second.

## Sampling

The workflow exports a fresh frozen AniList snapshot and chooses a deterministic systematic sample across AniList popularity order. Default pilot: 100 titles with a MAL ID. It is not a random sample and does not support a full-catalogue coverage claim. A later larger run should validate the findings.

## Metrics

- MAL ID coverage in the AniList catalogue.
- Provider match rate against MAL IDs.
- Synopsis and background availability.
- Presence of provider taxonomy labels, including AniDB weighted tag labels and ANN genre/theme distinctions.
- AniMap crosswalk match rate and availability of linked AniDB and ANN detail records.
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

- Tenrai: https://api.tenrai.org/documentation and https://api.tenrai.org/llms.txt
- Jikan public API discontinuation notice: https://github.com/jikan-me/jikan-rest/issues/613
- Jikan self-hostable implementation: https://github.com/jikan-me/jikan-rest
- Kitsu API: https://hummingbird-me.github.io/api-docs/
- AniList API: https://docs.anilist.co/
- AniDB API: https://wiki.anidb.net/API
- AniMap API and data attribution: https://animap.id/ and https://animap.id/docs/map
- AniMap AniDB fields and tag weights: https://animap.id/docs/anidb
- AniMap ANN fields and attribution: https://animap.id/docs/ann
- Anime News Network Encyclopedia API terms: https://my.worldacg.com/encyclopedia/api.php


## First live pilot results

Workflow: `49837027857` (completed successfully on 2026-12-16).
Private artifact: `17019017820`.
Snapshot: `anilist-2026-12-16-a390cf7c18075ceb` (1,301 catalogue records).
Sample: 100 titles selected systematically across AniList popularity order; 91.85% of snapshot records had a MAL ID.

| Source | Match rate | Synopsis | Background | Structured labels |
|---|---:|---:|---:|---:|
| AniList baseline | 100% (snapshot-native) | 96% | Not captured | 86% |
| Tenrai | 100% | 97% | 38% | 100% |
| Kitsu | Not measurable | Not measurable | Not measurable | Not measurable |

Tenrai feature-label candidates (counts out of 100; labels were read from themes/demographics, not broad genres):
- Fantasy setting: 15
- Adventure structure: 8
- Skill progression: 4
- Character growth: 0
- Party dynamics: 0
- Humour prominence: 4
- Grimness indicators: 6

Interpretation: Tenrai is a strong MAL crosswalk/detail fallback and has high synopsis availability, but its structured taxonomy does not materially solve coverage for the nuanced features this recommender needs. The 100% label-presence figure is not the same as 100% useful semantic evidence. Kitsu returned HTTP 400 on the first three calls and its circuit breaker skipped the remaining 97; this is an integration failure, not a coverage result.

The initial report incorrectly showed AniList baseline matchRate as 0 because the frozen snapshot baseline did not increment its matched counter. PR #161 corrects the denominator to treat snapshot-native records as matched. The corrected report must be used for comparisons.

## Current follow-up

PR #161: https://github.com/sixtoast/Anime-nexus-remustered/pull/161
Branch: `feat/benchmark-animap-anidb-ann-coverage`
Adds AniMap MAL-ID crosswalk coverage, then cached AniDB weighted tags and ANN genres/themes/plot-summary presence. It also corrects Kitsu's mapping flow to `include=item` followed by `/anime/{id}?include=categories`.

Validation is currently blocked by GitHub Actions runner allocation, not a reported test assertion: failed jobs show `runner_id: 0`, no runner name, no steps and no downloadable logs. The repository is private. Do not infer the precise cause without the run annotation; check account Actions minutes/spending limit, payment status and Actions policy before spending or upgrading anything. Do not merge PR #161 until CI is genuinely validated or an explicitly approved alternative is agreed.


## Confirmed CI billing blocker

The user supplied the exact GitHub Actions startup message on 2026-12-16: "The job was not started because recent account payments have failed or your spending limit needs to be increased. Please check the 'Billing & plans' section in your settings."

This confirms the runner allocation failures are account billing/spending enforcement, not a code failure. Do not increase spending limits, upgrade plans, enable paid Actions usage, or otherwise incur cost without explicit user approval. Keep PR #161 open and unmerged. Continue with static review and local/free validation where possible. Once the account's payment issue is resolved without adding unapproved spend, rerun the existing failed checks and the provider benchmark. Alternative: run validation locally on the user's machine with Node 22 and the repo's lockfile, without GitHub-hosted runner minutes.

## Follow-up static review corrections (2026-12-16)

A review of the benchmark implementation found that the Kitsu consecutive-error counter was reset after the MAL mapping request, before the resolved anime detail request. Repeated detail-endpoint failures could therefore be incorrectly treated as non-consecutive and prevent the circuit breaker from opening. The reset now occurs only after a successful end-to-end detail lookup, or after a successful mapping lookup that legitimately returns no anime mapping. Detail lookup failures now contribute to the consecutive-error threshold.

The AniMap summary now reports AniDB and ANN field rates against their own matched-detail denominators, in addition to the crosswalk-level rates. This avoids presenting synopsis/tag/theme coverage as though every MAL crosswalk had successfully resolved a corresponding AniDB or ANN detail record. Specifically: `anidbSynopsisRateOfMatched`, `anidbTagRateOfMatched`, `annSynopsisRateOfMatched`, and `annGenreThemeRateOfMatched`.

These are benchmark-accounting corrections only. They do not alter recommendation retrieval, evidence extraction, scoring, ranking or production persistence. Full project validation remains outstanding because GitHub Actions runner allocation is blocked by the confirmed account billing enforcement; do not merge until validation is completed through a no-cost route or the billing issue is resolved without unapproved spend.

## Latest branch verification

- Latest checkpoint commit: `e8fcf632615c59a41894af91376f9b894d9fd2d2`.
- Branch comparison against `main` at `3d8fe2e5fb5b91610ec61794c7ff8cc480512b06`: 9 commits ahead, 0 behind.
- Latest combined commit status reports a Vercel failure linking to the account's build-rate-limit page. No pull-request workflow runs were returned for this latest commit. This is a separate external build-limit status, not evidence that TypeScript or tests failed.
- The repository declares Node 22, `npm run typecheck` (`tsc --noEmit`), `npm run test:visual` (Node test runner with type stripping), and `npm run build`. These have not been executed in this environment. Full validation remains pending.

## Latest CI recheck

After the static-review commits, the latest branch head triggered workflow runs:
- Quality checks: run `49846924646`, job `153595347762`, conclusion `failure`.
- Domain and library tests: run `49846924601`, job `153595348206`, conclusion `failure`.

Both jobs returned no steps, and the job-log download returned 404 (no log blob). This is consistent with the previously confirmed runner-startup billing enforcement, not evidence of a failing test assertion. The latest combined commit status also reports Vercel failure at the account build-rate-limit page. Branch comparison now reports 10 commits ahead of `main`, 0 behind. Keep PR #161 unmerged; the branch is not ready for merge until checks run successfully through an approved no-cost validation path.

## Detail-endpoint error accounting correction (2026-12-16)

Static review found that AniDB and ANN detail endpoint failures were retained on individual benchmark rows but were not included in aggregate provider statistics. The benchmark now increments dedicated `anidbErrors` and `annErrors` counters when those detail requests fail. This separates failed detail retrieval from a missing AniDB/ANN crosswalk and makes the endpoint-level match/error rates auditable. This remains benchmark-only; no recommendation or production data path changes.

Latest branch comparison before this correction: 11 commits ahead of `main`, 0 behind. The previous checkpoint's 10-commit statement was stale. GitHub Actions remains blocked before runner allocation by the user's confirmed account billing/spending enforcement; Vercel's separate build-rate-limit failure is not a code-test result. Do not enable paid usage or increase spending limits without explicit approval. Keep PR #161 unmerged until no-cost local validation or a permitted successful CI run is completed.


## Frozen-snapshot comparison and ANN upstream-presence accounting (2026-12-16)

The 100-title PR-branch benchmark completed against the same frozen snapshot used for the main baseline:
- Snapshot: `anilist-2026-12-16-8cb60263b4`; catalogue MAL-ID coverage 91.85%.
- AniList baseline: 100/100 matched, 96% synopsis, 86% structured labels. This corrects the earlier main report's erroneous 0/100 matched counter.
- Tenrai: 100/100 matched, 97% synopsis, 38% background, 100% structured labels.
- Kitsu: 79/100 matched (21 not found, zero request errors), 77/79 synopsis (97.47%), 79/79 structured labels.
- AniMap crosswalk: 100/100 matched; 73% combined synopsis availability and 81% combined structured-label availability.
- AniDB detail: 76/76 retrieved; synopsis 68/76 (89.47%); tags present 76/76; 3,490 tag observations.
- ANN detail: 75/75 retrieved; synopsis 56/75 (74.67%); genres/themes 66/75 (88%).

Feature-label candidates are taxonomy substring/exact matches, not validated semantic judgements. AniMap counts: fantasy 41, adventure 16, skill progression 12, character growth 14, party dynamics 10, humour 18, grimness 42. Do not treat these counts as recommendation truth.

### ANN archived-record distinction

The current AniMap ANN documentation defines `absent` as a boolean: `true` means the upstream ANN record is missing while an archived record remains available; `false` means present upstream. See https://animap.id/docs/ann.

The benchmark previously treated every successfully retrieved cached ANN detail response as an ANN match. The script now preserves `annMatched` as the count of retrievable cached detail records, and separately records:
- `annAbsent`: retrieved records marked absent upstream.
- `annPresentUpstream`: retrieved records explicitly marked present upstream.
- `annUpstreamStatusUnknown`: records whose `absent` field is not boolean.
- `annSynopsisPresentUpstream` and `annGenreThemePresentUpstream`: evidence counts restricted to explicitly present upstream records.
- `annPresentUpstreamRateOfRetrieved`, `annSynopsisRateOfPresentUpstream`, and `annGenreThemeRateOfPresentUpstream`: corresponding rates with explicit denominators.

Per-record ANN output now records upstream status and `absent_at`. Existing all-retrieved ANN synopsis and genre/theme rates remain available but must be interpreted as cached-record coverage, not upstream-current coverage.

Implementation commit: `386e83ee16cf8a929fe2c464391bfd517aae4906`.

This accounting change has been committed to the PR branch through GitHub. It has **not yet been executed or typechecked locally**, and GitHub Actions remains blocked by the confirmed account billing enforcement. The user must run the local typecheck, test suite and build in Codespaces before merge. Do not merge until that validation and review are complete.


## Final local validation on the current PR head (2026-12-16)

The user pulled the latest PR branch head `ea9334aa466eeb643cb84e035723dea08c6b9f0c` into Codespaces and completed the following checks using Node.js `v22.24.0`:

- `npm run typecheck`: passed; `tsc --noEmit` completed without diagnostics.
- `npm run test:visual`: passed; 486 tests across 59 suites, 486 passed, 0 failed, 0 cancelled, 0 skipped, 0 todo.
- `npm run build`: passed; Next.js 16.5.1/Turbopack compiled successfully, TypeScript completed, page data collected, static pages generated, and route optimisation finalised. Routes: static `/`, static `/_not-found`, dynamic `/anime/[id]`.
- The test runner emitted repeated Node `MODULE_TYPELESS_PACKAGE_JSON` warnings for TypeScript test files. They were non-fatal; do not add `"type": "module"` to the root package manifest solely to silence them without a separate compatibility review.

The provider benchmark was also rerun against the frozen snapshot `data/benchmarks/catalogue-snapshots/anilist-2026-12-16.json` with a 100-title sample. Its generated local report is `data/benchmarks/metadata-provider-results/metadata-provider-coverage-report.json`; this generated report is a local benchmark artifact and is not one of the two PR files.

Latest GitHub review at this checkpoint:
- PR #161 remains open and unmerged.
- Branch comparison: 15 commits ahead of `main`, 0 behind.
- PR changes exactly two tracked files: this checkpoint and `scripts/benchmark-metadata-provider-coverage.ts`.
- No submitted reviews or inline review threads were returned.
- GitHub Actions workflow runs for the current head still report failure; the account's exact startup message previously supplied by the user confirms billing/spending enforcement before runner allocation. This is not a test assertion failure and must not be addressed by enabling paid usage or increasing spending limits without explicit approval.

Local validation is now complete for typecheck, all 486 tests, and production build. Keep generated/unrelated working-tree files separate from the PR. Before merging, inspect `git status --short` and review the local diffs, preserving the user's existing `tsconfig.json`, `next-env.d.ts`, `package-lock.json`, and generated benchmark artifacts unless their purpose is established. Do not discard or commit them blindly.


## Verification reconciliation: tested code commit vs latest PR head (2026-12-16)

A fresh GitHub-side comparison was performed after the user's local validation:

- Locally validated code commit recorded by the user: `ea9334aa466eeb643cb84e035723dea08c6b9f0c`.
- Current PR head at review time: `053bc76bc96329e751e0606e3546556bbca3113b`.
- GitHub commit comparison confirms the current PR head is exactly one commit ahead of the validated commit, with **only this checkpoint document changed**. The benchmark implementation file is unchanged between those commits.
- Therefore, the reported `npm run typecheck`, `npm run test:visual` (486/486 passing across 59 suites), `npm run build`, and 100-title provider benchmark run cover the exact current benchmark code. The latest documentation-only commit itself was not separately built, which is not material to the executable code validation.
- Current PR comparison against `main`: 16 commits ahead, 0 behind; exactly two tracked files changed.
- No submitted PR reviews or inline review threads were returned.
- Latest GitHub Actions runs for the current PR head are still marked failed before usable runner execution. The user previously supplied GitHub's explicit billing/spending-enforcement startup message. Do not enable paid Actions usage or increase spending limits.
- Latest Vercel combined status at review time is successful. This does not replace the local typecheck, test and build results.
- No merge was performed. The user's uncommitted Codespaces files and local benchmark artifacts remain outside the PR and must be preserved.

The user does not need to rerun `git rev-parse HEAD` merely to continue the GitHub-side review. Request it only if an exact local working-tree/branch identity check becomes necessary before a later operation.



## Latest PR-head review and benchmark audit (2026-12-16)

Latest PR head: `6e5ca8784e68a08f23f28c5402014d20394e57eb`.

- PR #161 remains open, unmerged and mergeable.
- Branch comparison against `main`: 17 commits ahead, 0 behind.
- Exactly two tracked files remain changed: this checkpoint and `scripts/benchmark-metadata-provider-coverage.ts`.
- Vercel combined commit status is `success` on this exact head.
- GitHub Actions run `49897931871` (Quality checks) and run `49897931778` (Domain and library tests) both concluded `failure` within approximately two seconds. Their jobs have empty step arrays, `runner_id: 0`, and no runner name. This is consistent with the previously confirmed account billing/spending enforcement before runner allocation, not evidence of failing test assertions. Do not increase spending or enable paid usage to address this.
- No submitted PR reviews or inline review threads were returned.

### Validation reconciliation

The user's local typecheck, 486/486 visual tests, production build and 100-title benchmark were run at `ea9334aa466eeb643cb84e035723dea08c6b9f0c`. All commits after that validation through the current head changed only this checkpoint document; the benchmark implementation script is unchanged. The local validation therefore covers the exact executable benchmark code at the current PR head. The latest documentation-only commit itself was not separately built.

### Static benchmark audit

- Rechecked the current AniMap ANN documentation: `absent` is boolean; `true` means the upstream ANN record is missing while the archive remains available, and `false` means present upstream. The script's separation of retrieved cached records from confirmed upstream-present records is consistent with this definition. ANN data must be credited and linked to the entry URL if displayed.
- Rechecked Kitsu JSON:API documentation and current implementation examples: the mapping query with `include=item`, followed by an anime detail query with `include=categories`, is consistent with the documented JSON:API relationship inclusion model.
- The AniMap crosswalk's `matched` count means the MAL mapping endpoint returned a record with a `sources` array; it does not mean both AniDB and ANN detail records were found. Their attempted/matched/error counts remain separate.
- Feature signals are deliberately broad exact/substring taxonomy matches. They measure candidate metadata availability only, not validated semantic truth or recommendation quality. Do not tune recommendation weights from these counts.
- No code defect requiring a change was identified in this review.

The user's local uncommitted `tsconfig.json`, `next-env.d.ts`, `package-lock.json` and generated benchmark artifacts must remain untouched. Keep PR #161 open until the user authorises merge and the CI billing blocker has an agreed no-cost treatment. No paid settings were changed and no merge was performed.
