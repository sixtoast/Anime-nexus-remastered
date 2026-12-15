import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createCanonicalAnimeId,
  createProviderIdentifier,
  createIdentityMappingEvidence,
  type IdentityAssignment,
} from "./domain/anime-identity.ts";
import { resolveAnimeIdentity } from "./domain/anime-identity-resolver.ts";

const mal = createProviderIdentifier("mal", 100);
const anilist = createProviderIdentifier("anilist", 200);
const kitsu = createProviderIdentifier("kitsu", 300);
const canonicalA = createCanonicalAnimeId("01JEXAMPLE9ABC");
const canonicalB = createCanonicalAnimeId("01JEXAMPLE9ABD");
const fresh = createCanonicalAnimeId("01JEXAMPLE9ABE");

function mapping(
  source = mal,
  target = anilist,
  method: "provider-cross-reference" | "title-match" = "provider-cross-reference",
  confidence = 0.95,
) {
  return createIdentityMappingEvidence({
    source,
    target,
    method,
    confidence,
    observedAt: "2026-12-11T00:00:00.000Z",
  });
}

describe("pure anime identity resolution", () => {
  it("creates a provider-only canonical record when no cross-reference exists", () => {
    const result = resolveAnimeIdentity({
      observed: mal,
      evidence: [],
      assignments: [],
      newCanonicalId: fresh,
    });
    assert.equal(result.status, "resolved");
    if (result.status !== "resolved") return;
    assert.equal(result.disposition, "created-provider-only");
    assert.equal(result.identity.canonicalId, fresh);
    assert.equal(result.identity.mappingStatus, "provider-only");
    assert.deepEqual(result.identity.identifiers, [mal]);
  });

  it("creates a cross-provider identity only from authoritative evidence", () => {
    const result = resolveAnimeIdentity({
      observed: mal,
      evidence: [mapping()],
      assignments: [],
      newCanonicalId: fresh,
    });
    assert.equal(result.status, "resolved");
    if (result.status !== "resolved") return;
    assert.equal(result.disposition, "created-cross-provider");
    assert.equal(result.identity.mappingStatus, "cross-provider-verified");
    assert.deepEqual(
      result.identity.identifiers.map((item) => item.provider).sort(),
      ["anilist", "mal"],
    );
  });

  it("reuses the existing canonical ID when a verified mapping reaches it", () => {
    const assignments: IdentityAssignment[] = [
      { identifier: anilist, canonicalId: canonicalA },
    ];
    const result = resolveAnimeIdentity({
      observed: mal,
      evidence: [mapping()],
      assignments,
      newCanonicalId: fresh,
    });
    assert.equal(result.status, "resolved");
    if (result.status !== "resolved") return;
    assert.equal(result.disposition, "matched-existing");
    assert.equal(result.identity.canonicalId, canonicalA);
  });

  it("returns a conflict instead of merging two canonical identities", () => {
    const assignments: IdentityAssignment[] = [
      { identifier: mal, canonicalId: canonicalA },
      { identifier: anilist, canonicalId: canonicalB },
    ];
    const result = resolveAnimeIdentity({
      observed: mal,
      evidence: [mapping()],
      assignments,
      newCanonicalId: fresh,
    });
    assert.equal(result.status, "conflicted");
    if (result.status !== "conflicted") return;
    assert.equal(result.identity.canonicalId, null);
    assert.equal(result.identity.conflicts.length, 2);
  });

  it("rejects two different IDs from the same provider joined through one cross-reference", () => {
    const secondAniList = createProviderIdentifier("anilist", 201);
    const result = resolveAnimeIdentity({
      observed: mal,
      evidence: [mapping(mal, anilist), mapping(mal, secondAniList)],
      assignments: [],
      newCanonicalId: fresh,
    });
    assert.equal(result.status, "conflicted");
    if (result.status !== "conflicted") return;
    assert.equal(result.identity.reason, "provider-identifier-collision");
    assert.equal(result.identity.canonicalId, null);
    assert.equal(result.identity.conflicts.length, 0);
    assert.equal(result.identity.conflictEvidence.length, 2);
    assert.deepEqual(
      result.identity.identifiers.filter(item => item.provider === "anilist").map(item => item.id),
      ["200", "201"],
    );
  });

  it("also detects one provider ID assigned to two different canonical IDs", () => {
    const assignments: IdentityAssignment[] = [
      { identifier: mal, canonicalId: canonicalA },
      { identifier: mal, canonicalId: canonicalB },
    ];
    const result = resolveAnimeIdentity({
      observed: mal,
      evidence: [],
      assignments,
      newCanonicalId: fresh,
    });
    assert.equal(result.status, "conflicted");
    if (result.status !== "conflicted") return;
    assert.equal(result.identity.conflicts.length, 2);
  });

  it("does not traverse or merge title-only matches, but preserves their evidence", () => {
    const titleEvidence = mapping(mal, anilist, "title-match", 0.99);
    const result = resolveAnimeIdentity({
      observed: mal,
      evidence: [titleEvidence],
      assignments: [{ identifier: anilist, canonicalId: canonicalA }],
      newCanonicalId: fresh,
    });
    assert.equal(result.status, "resolved");
    if (result.status !== "resolved") return;
    assert.equal(result.disposition, "created-provider-only");
    assert.equal(result.identity.canonicalId, fresh);
    assert.deepEqual(result.identity.identifiers, [mal]);
    assert.equal(result.identity.evidence.length, 1);
    assert.equal(result.identity.mappingStatus, "provider-only");
  });

  it("ignores unrelated evidence and assignments", () => {
    const unrelated = createIdentityMappingEvidence({
      source: kitsu,
      target: anilist,
      method: "provider-cross-reference",
      confidence: 0.95,
      observedAt: "2026-12-11T00:00:00.000Z",
    });
    const result = resolveAnimeIdentity({
      observed: mal,
      evidence: [unrelated],
      assignments: [{ identifier: kitsu, canonicalId: canonicalA }],
      newCanonicalId: fresh,
    });
    assert.equal(result.status, "resolved");
    if (result.status !== "resolved") return;
    assert.equal(result.identity.canonicalId, fresh);
    assert.deepEqual(result.identity.identifiers, [mal]);
    assert.equal(result.identity.evidence.length, 0);
  });
});
