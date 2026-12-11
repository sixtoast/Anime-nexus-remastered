# Catalogue-to-artwork integration

## Purpose

This is the boundary between anime catalogue records and the local artwork-analysis manifest. It prevents the renderer from treating a discovered image URL or a successful image analysis as permission to display an asset.

## Current implementation

- `lib/catalogue-artwork.ts` defines the catalogue artwork reference and validates manifest schema version 1.
- Manifest paths must be relative, unique and traversal-free.
- A catalogue reference can optionally pin the expected SHA-256 checksum. If supplied, it must match the current manifest entry.
- Display resolution requires both `rightsReview.status === "approved"` and `rightsReview.approvedForUse === true`.
- It separately requires `spoilerReview.status === "safe"`.
- Unknown, rejected and unreviewed states fail closed.
- A successful resolution returns the local public path, alt text, role, checksum and precomputed `VisualProfile` for `selectArtworkLayout`.

The resolver does not fetch remote URLs, copy media, infer licences, or perform analysis at request time. It only resolves assets that have already been placed in the local public asset tree and reviewed.

## Catalogue record contract

A title's catalogue record should reference artwork by stable relative path and checksum, not by a guessed URL:

```ts
interface CatalogueArtworkRef {
  assetPath: string;
  sha256?: string;
  role: "key-visual" | "poster" | "character" | "ensemble" | "background";
  alt: string;
}
```

The anime identity remains separate from artwork identity. AniList ID is the canonical anime ID where available; external IDs and provider provenance belong to the catalogue record, not the image manifest.

## Safety and data integrity

- Rights approval and spoiler approval are independent gates.
- A visual review or composition override is not rights approval.
- A rights approval is not spoiler approval.
- A checksum mismatch means the catalogue reference is stale and must be re-ingested or reviewed.
- Missing manifest entries produce a deliberate unavailable result, not a remote fallback.
- The caller must display a neutral artwork fallback when resolution is unavailable.

## Next integration steps

1. Add the provider-neutral anime detail record and AniList adapter, retaining source provenance and missing-data semantics.
2. Add a build/ingest command that associates approved manifest entries with catalogue IDs.
3. Add a small human-reviewed sample set with documented rights and spoiler approvals.
4. Build the first detail-page composition using only resolved assets; keep a complete static fallback.
5. Validate desktop and mobile layouts against the reference synthesis in `WEBSITE_REFERENCE_EXTRACTION_AUDIT.md` and the experience requirements in `ANIME_WORLD_EXPERIENCE.md`.

No catalogue sample is fabricated in this integration layer. Until a real catalogue record and an approved local asset exist, the detail page must not pretend that the artwork pipeline is populated.
