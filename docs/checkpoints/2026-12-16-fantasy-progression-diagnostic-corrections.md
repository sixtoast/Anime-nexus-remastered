# Fantasy progression diagnostic: baseline findings and corrective stage

Date: 2026-12-16

## Baseline run

- Workflow run: `49812655399`
- Private diagnostic artifact: `17005944271` (retention: 7 days)
- Shareable blinded reviewer artifact: `17006019073` (separate from the private report)
- Catalogue snapshot: `anilist-2026-12-16-b41728a33c54054d`
- Baseline feature map: `anilist-benchmark-feature-map-v2`
- Candidate flow: 300 retrieved; 258 eligible and scored; 42 excluded by the released-only gate; 20 selected.
- Scoring remains experimental and uncalibrated. The diagnostic is not a production recommendation-quality claim.

## Findings

1. **Tone evidence was missing.** The v2 feature map did not interpret several explicit AniList tags that signal grimness, including Gore, Body Horror, Dystopian and Tragedy. Consequently, candidates with strong dark-content signals could be ranked without a meaningful penalty against the request to avoid grimness as the main attraction.
2. **Low-grimness evidence was absent.** Tags such as Iyashikei did not provide explicit evidence that a title is comparatively light. Missing tags must remain unknown; they must not be silently interpreted as positive or negative.
3. **MMR could promote uncomparable candidates.** When a candidate had too few shared features to calculate similarity against the selected list, it received no diversity penalty. This allowed weakly evidenced candidates to jump ahead of candidates with measurable similarity. The old test encoded this undesirable behaviour.
4. **The benchmark admitted music videos.** The fantasy-adventure request had no format constraint, so an AniList MUSIC entry could enter the selected list.

## Corrective stage

- Defer candidates with unknown similarity while at least one remaining candidate can be compared with the current selection. Once comparable candidates are exhausted, fill by relevance.
- Extend the existing v3 semantic taxonomy with explicit, conservative mappings for additional grimness signals and explicit low-grimness signals. Preserve unknown for absent evidence.
- Bump the AniList feature-map version to v4.
- Exclude MUSIC from this fantasy-adventure benchmark query; other formats remain available.
- Add regression tests for unknown-similarity selection and directional tone evidence.

## Validation required

- Domain/library tests and quality checks must pass on the latest PR head.
- After merge, rerun the private diagnostic from a fresh catalogue snapshot.
- Compare top 30, bottom 30 and selected 20 against the baseline. Inspect whether grim titles are demoted for explicit evidence, whether low-grimness evidence increases coverage, whether MUSIC entries are absent, and whether unknown-similarity candidates no longer jump ahead.
- Do not merge unrelated work into a long-lived branch; keep this branch current with `main` and merge promptly after checks pass.
