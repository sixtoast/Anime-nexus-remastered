import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createCanonicalAnimeId,
  parseCanonicalAnimeId,
  createProviderIdentifier,
  providerIdentifierKey,
  createIdentityMappingEvidence,
  isAuthoritativeIdentityMapping,
  createResolvedAnimeIdentity,
  createUnresolvedAnimeIdentity,
  createConflictedAnimeIdentity,
} from "./domain/anime-identity.ts";

describe("provider-neutral anime identity", () => {
  it("creates opaque Nexus IDs without embedding provider IDs", () => {
    const id = createCanonicalAnimeId("01JEXAMPLE9ABC");
    assert.equal(id, "anime:01JEXAMPLE9ABC");
    assert.equal(parseCanonicalAnimeId(id), id);
    assert.equal(parseCanonicalAnimeId("anilist:123"), null);
  });

  it("rejects empty, malformed and provider-shaped canonical tokens", () => {
    assert.throws(() => createCanonicalAnimeId(""));
    assert.throws(() => createCanonicalAnimeId("a"));
    assert.throws(() => createCanonicalAnimeId("123456789012"));
    assert.throws(() => createCanonicalAnimeId("anilist:123"));
  });

  it("validates provider-native identifiers and keeps their namespaces distinct", () => {
    const mal = createProviderIdentifier("mal", 123);
    const anilist = createProviderIdentifier("anilist", 123);
    assert.equal(providerIdentifierKey(mal), "mal:123");
    assert.notEqual(providerIdentifierKey(mal), providerIdentifierKey(anilist));
    assert.throws(() => createProviderIdentifier("anilist", 0));
    assert.throws(() => createProviderIdentifier("imdb", "123"));
    assert.equal(
      providerIdentifierKey(createProviderIdentifier("imdb", "tt12345")),
      "imdb:tt12345",
    );
  });

  it("gives a provider-only import its own canonical identity without inventing an AniList ID", () => {
    const identity = createResolvedAnimeIdentity({
      canonicalId: createCanonicalAnimeId("01JEXAMPLE9ABC"),
      identifiers: [createProviderIdentifier("mal", 987)],
      mappingStatus: "provider-only",
    });
    assert.equal(identity.state, "resolved");
    assert.equal(identity.mappingStatus, "provider-only");
    assert.equal(identity.identifiers[0]?.provider, "mal");
    assert.equal(identity.identifiers.some((identifier) => identifier.provider === "anilist"), false);
  });

  it("never promotes title-only matches to authoritative mappings", () => {
    const source = createProviderIdentifier("mal", 987);
    const target = createProviderIdentifier("anilist", 654);
    const titleMatch = createIdentityMappingEvidence({
      source,
      target,
      method: "title-match",
      confidence: 0.99,
      observedAt: "2026-12-11T00:00:00.000Z",
    });
    const crossReference = createIdentityMappingEvidence({
      source,
      target,
      method: "provider-cross-reference",
      confidence: 0.9,
      observedAt: "2026-12-11T00:00:00.000Z",
    });
    assert.equal(isAuthoritativeIdentityMapping(titleMatch), false);
    assert.equal(isAuthoritativeIdentityMapping(crossReference), true);
    assert.throws(() => createResolvedAnimeIdentity({
      canonicalId: createCanonicalAnimeId("01JEXAMPLE9ABC"),
      identifiers: [source, target],
      mappingStatus: "cross-provider-verified",
      evidence: [titleMatch],
    }));
    assert.equal(createResolvedAnimeIdentity({
      canonicalId: createCanonicalAnimeId("01JEXAMPLE9ABC"),
      identifiers: [source, target],
      mappingStatus: "cross-provider-verified",
      evidence: [crossReference],
    }).mappingStatus, "cross-provider-verified");
  });

  it("rejects invalid confidence and timestamps", () => {
    const source = createProviderIdentifier("mal", 987);
    const target = createProviderIdentifier("anilist", 654);
    assert.throws(() =>
      createIdentityMappingEvidence({
        source, target, method: "verified-dataset",
        confidence: 1.1, observedAt: "2026-12-11T00:00:00.000Z",
      }),
    );
    assert.throws(() =>
      createIdentityMappingEvidence({
        source, target, method: "verified-dataset",
        confidence: 0.9, observedAt: "not-a-date",
      }),
    );
  });

  it("requires provider evidence for resolved identities", () => {
    const canonicalId = createCanonicalAnimeId("01JEXAMPLE9ABC");
    assert.throws(() => createResolvedAnimeIdentity({
      canonicalId, identifiers: [], mappingStatus: "provider-only",
    }));
    assert.equal(
      createResolvedAnimeIdentity({
        canonicalId,
        identifiers: [createProviderIdentifier("mal", 987)],
        mappingStatus: "provider-only",
      }).state,
      "resolved",
    );
  });

  it("requires evidence for same-provider identifier collision conflicts", () => {
    const malOne = createProviderIdentifier("mal", 987);
    const malTwo = createProviderIdentifier("mal", 988);
    const anilist = createProviderIdentifier("anilist", 654);
    const evidence = createIdentityMappingEvidence({
      source: malOne,
      target: anilist,
      method: "provider-cross-reference",
      confidence: 0.95,
      observedAt: "2026-12-11T00:00:00.000Z",
    });
    assert.throws(() => createConflictedAnimeIdentity({
      identifiers: [malOne, malTwo, anilist],
      conflicts: [],
      reason: "provider-identifier-collision",
    }));
    assert.equal(createConflictedAnimeIdentity({
      identifiers: [malOne, malTwo, anilist],
      conflicts: [],
      reason: "provider-identifier-collision",
      conflictEvidence: [evidence],
    }).reason, "provider-identifier-collision");
  });

  it("requires at least two competing identifiers for a conflict", () => {
    const one = createProviderIdentifier("mal", 987);
    const canonicalA = createCanonicalAnimeId("01JEXAMPLE9ABC");
    const canonicalB = createCanonicalAnimeId("01JEXAMPLE9ABD");
    assert.throws(() => createConflictedAnimeIdentity({
      identifiers: [one],
      conflicts: [{ identifier: one, canonicalId: canonicalA }],
    }));
    assert.equal(createConflictedAnimeIdentity({
      identifiers: [one],
      conflicts: [
        { identifier: one, canonicalId: canonicalA },
        { identifier: one, canonicalId: canonicalB },
      ],
    }).state, "conflicted");
  });
});
