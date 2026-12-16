# AniList API retention and reviewer-artifact checkpoint

Date: 2026-12-16
Repository: `sixtoast/Anime-nexus-remustered`
Related change: PR #153

## Official terms review

The official AniList API terms state:
- the API is free for non-commercial use;
- using the API as a backup or data-storage service is prohibited;
- hoarding or mass collection is prohibited;
- use in competing, non-complementary services of the same nature is restricted, with anime/manga list and tracker services given as examples.

Official sources:
- https://docs.anilist.co/guide/terms-of-use
- https://docs.anilist.co/guide/introduction
- https://docs.anilist.co/reference/object/media

The project is a recommendation/discovery service, not a list tracker, but whether its intended production use qualifies as complementary is not confirmed here. Non-commercial status alone does not waive the other restrictions. Do not assume that a benchmark snapshot or a persistent AniList-derived catalogue is automatically permitted.

## Changes in PR #153

1. Change the offline AniList benchmark workflow to manual `workflow_dispatch` only. It no longer exports a full catalogue automatically on relevant code pushes.
2. Remove the full frozen snapshot and prepared run file from the shareable reviewer artifact.
3. Keep only the aggregate manifest, blinded reviewer pools and empty annotation templates in the shareable artifact.
4. Keep private diagnostic scores, provenance and derived synopsis evidence in the separate private artifact.
5. Update the workflow README and benchmark documentation to make these boundaries explicit.

## Important current-run caveat

The latest benchmark runs before PR #153 was merged still generated shareable artifacts containing the full frozen snapshot:
- `49827428298`
- `49828442056`
- `49829230802`

Do not distribute those earlier artifacts externally. Future manual runs after PR #153 will use the reduced reviewer-artifact packaging.

## Next policy decision

Before using AniList as a persistent production metadata source, verify that the planned recommendation service is permitted under the current terms. If that cannot be established, use a provider/dataset with an explicit licence that permits the intended retrieval, caching, derived feature extraction and recommendation use. Keep AniList exports bounded and manual in the meantime.
