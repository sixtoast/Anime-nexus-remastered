import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mapAniListIdentityObservation } from "./domain/anilist-identity.ts";

describe("AniList identity evidence adapter", () => {
  it("maps AniList idMal into an explicit cross-provider reference", () => {
    const result = mapAniListIdentityObservation({
      anilistId: 100,
      malId: 200,
      observedAt: "2026-12-11T00:00:00.000Z",
    });
    assert.equal(result.mappingStatus, "cross-provider-verified");
    assert.deepEqual(
      result.identifiers.map((item) => item.provider + ":" + item.id),
      ["anilist:100", "mal:200"],
    );
    assert.equal(result.evidence[0]?.method, "provider-cross-reference");
    assert.equal(result.evidence[0]?.confidence, 1);
    assert.equal(result.evidence[0]?.evidenceRef, "AniList Media.idMal");
  });

  it("keeps AniList-only records provider-only when idMal is absent", () => {
    const result = mapAniListIdentityObservation({
      anilistId: 100,
      malId: null,
      observedAt: "2026-12-11T00:00:00.000Z",
    });
    assert.equal(result.mappingStatus, "provider-only");
    assert.deepEqual(
      result.identifiers.map((item) => item.provider + ":" + item.id),
      ["anilist:100"],
    );
    assert.deepEqual(result.evidence, []);
  });

  it("rejects invalid provider IDs rather than manufacturing fallback IDs", () => {
    assert.throws(() => mapAniListIdentityObservation({
      anilistId: 0,
      malId: null,
      observedAt: "2026-12-11T00:00:00.000Z",
    }));
    assert.throws(() => mapAniListIdentityObservation({
      anilistId: 100,
      malId: 0,
      observedAt: "2026-12-11T00:00:00.000Z",
    }));
  });

  it("requires a valid observation timestamp", () => {
    assert.throws(() => mapAniListIdentityObservation({
      anilistId: 100,
      malId: 200,
      observedAt: "not-a-date",
    }));
  });
});
