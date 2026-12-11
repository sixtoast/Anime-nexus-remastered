# Catalogue-to-artwork integration

## Purpose

This is the boundary between anime catalogue records and the local artwork-analysis manifest. It prevents the renderer from treating a discovered image URL or a successful image analysis as permission to display an asset.

## Current implementation

- `lib/catalogue-artwork.ts` validates manifest schema version 1, relative paths, unique assets, checksums and review-state metadata.
- `lib/anime-artwork-index.ts` is the explicit, human-maintained association between canonical AniList IDs and local artwork references.
- `lib/anime-artwork-loader.ts` reads the local manifest on the server and resolves only the indexed asset.
- `components/anime/approved-artwork.tsx` consumes only a successful resolver result and selects a deterministic layout from its stored visual profile.
- A successful resolution requires a matching manifest entry, approved rights, explicit spoiler-safe review and a valid checksum when pinned by the reference.
- Missing index entries, missing manifests, malformed manifests and rejected reviews return no artwork; the detail page retains its original non-provider fallback.

## Catalogue record contract

A title's catalogue record references artwork by stable relative path and checksum, not by a guessed URL:

```ts
interface CatalogueArtworkRef {
  assetPath: string;
  sha256?: string;
  role: "key-visual" | "poster" | "character" | "ensemble" | "background";
  alt: string;
}
```

The anime identity remains separate from artwork identity. AniList ID is the canonical anime ID for this first adapter; external IDs and provider provenance belong to the catalogue record, not the image manifest.

## Explicit association workflow

1. Place a permitted local asset under `public/artwork/`.
2. Generate its visual profile and manifest entry with the local scripts.
3. Record evidence and attribution in `rightsReview`; set `approvedForUse: true` and `status: "approved"` only after permission is established.
4. Have a reviewer inspect it for spoilers and set `spoilerReview.status: "safe"` only after review.
5. Review its visual profile and override composition if necessary.
6. Add a catalogue ID association to `ANIME_ARTWORK_INDEX`, including the expected SHA-256 and useful alt text.

The repository currently has no approved sample assets, so the association index intentionally remains empty. Do not add AniList cover/banner URLs as a substitute.

## Safety and data integrity

- Rights approval and spoiler approval are independent gates.
- A visual review or composition override is not rights approval.
- A rights approval is not spoiler approval.
- A checksum mismatch means the catalogue reference is stale and must be re-ingested or reviewed.
- Missing manifest entries produce a deliberate unavailable result, not a remote fallback.
- The caller must display a neutral artwork fallback when resolution is unavailable.

## Next steps

1. Build a small human-reviewed sample set with documented rights and spoiler approvals.
2. Validate the deterministic layouts on varied artwork and responsive breakpoints.
3. Prototype video seeking and local frame-sequence scrubbing only after media provenance, rights and spoiler metadata are in place.
4. Continue the broader platform roadmap: search/browse, personal library, and the separately planned recommendation overhaul.

No paid AI usage or token consumption is required for artwork analysis, association or layout selection.
