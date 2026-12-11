import test from "node:test";
import assert from "node:assert/strict";
import {
  parseArtworkManifest,
  resolveCatalogueArtwork,
  type ArtworkManifest,
  type CatalogueArtworkRef,
} from "./catalogue-artwork.ts";

const profile = {
  version: 1,
  composition: "landscape" as const,
  focalPoint: { x: 0.7, y: 0.5 },
  safeRegions: [{ region: "left" as const, area: 0.2, confidence: 0.9 }],
  confidence: 0.9,
  brightness: 0.5,
  contrast: 0.6,
};

const entry = {
  assetPath: "frieren/key-visual.webp",
  sha256: "a".repeat(64),
  visualProfile: profile,
  rightsReview: {
    status: "approved",
    basis: "Documented permission",
    attribution: "Required attribution",
    approvedForUse: true,
  },
  spoilerReview: { status: "safe", reviewedAt: "2026-12-11T00:00:00Z" },
  visualReview: { status: "reviewed", compositionWasOverridden: false },
};

const manifest: ArtworkManifest = { schemaVersion: 1, assets: [entry] };
const reference: CatalogueArtworkRef = {
  assetPath: entry.assetPath,
  sha256: entry.sha256,
  role: "key-visual",
  alt: "Approved key visual",
};

test("manifest parser accepts the documented v1 schema", () => {
  assert.deepEqual(parseArtworkManifest(manifest), manifest);
});

test("manifest parser rejects duplicate paths and traversal paths", () => {
  assert.equal(parseArtworkManifest({ ...manifest, assets: [entry, entry] }), null);
  assert.equal(parseArtworkManifest({
    ...manifest,
    assets: [{ ...entry, assetPath: "../outside.webp" }],
  }), null);
});

test("approved and spoiler-reviewed asset resolves with its visual profile", () => {
  const result = resolveCatalogueArtwork(reference, manifest);
  assert.equal(result.status, "approved");
  if (result.status === "approved") {
    assert.equal(result.src, "/frieren/key-visual.webp");
    assert.equal(result.profile.composition, "landscape");
  }
});

test("unknown rights state is never rendered", () => {
  const result = resolveCatalogueArtwork(reference, {
    ...manifest,
    assets: [{ ...entry, rightsReview: { ...entry.rightsReview, status: "unknown", approvedForUse: false } }],
  });
  assert.deepEqual(result, { status: "unavailable", reason: "rights-not-approved" });
});

test("unreviewed spoiler state is never rendered", () => {
  const result = resolveCatalogueArtwork(reference, {
    ...manifest,
    assets: [{ ...entry, spoilerReview: { status: "unreviewed", reviewedAt: null } }],
  });
  assert.deepEqual(result, { status: "unavailable", reason: "spoiler-not-reviewed" });
});

test("checksum mismatch prevents stale manifest-to-catalogue links", () => {
  const result = resolveCatalogueArtwork({ ...reference, sha256: "b".repeat(64) }, manifest);
  assert.deepEqual(result, { status: "unavailable", reason: "checksum-mismatch" });
});

test("missing manifest entry and malformed reference fail closed", () => {
  assert.deepEqual(resolveCatalogueArtwork(reference, { schemaVersion: 1, assets: [] }), {
    status: "unavailable",
    reason: "not-in-manifest",
  });
  assert.deepEqual(resolveCatalogueArtwork({ ...reference, assetPath: "../escape.webp" }, manifest), {
    status: "unavailable",
    reason: "invalid-reference",
  });
});
