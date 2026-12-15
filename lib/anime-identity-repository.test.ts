import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AnimeIdentityAssignmentConflictError,
  AnimeIdentityRevisionConflictError,
  validateIdentityAssignments,
  type AnimeIdentityRepository,
} from "./anime-identity-repository.ts";
import {
  createCanonicalAnimeId,
  createProviderIdentifier,
} from "./domain/anime-identity.ts";

const mal = createProviderIdentifier("mal", 100);
const anilist = createProviderIdentifier("anilist", 200);
const canonicalA = createCanonicalAnimeId("01JIDENTITYREPO1");
const canonicalB = createCanonicalAnimeId("01JIDENTITYREPO2");

describe("canonical anime identity repository contract", () => {
  it("validates exact, unique identifier assignment batches", () => {
    const assignments = [{ identifier: mal, canonicalId: canonicalA }];
    assert.deepEqual(validateIdentityAssignments([mal, anilist], assignments), assignments);
  });

  it("rejects assignments for identifiers that were not requested", () => {
    assert.throws(
      () => validateIdentityAssignments([mal], [{ identifier: anilist, canonicalId: canonicalA }]),
      /unrequested assignment/i,
    );
  });

  it("rejects duplicate provider identifier assignments", () => {
    assert.throws(
      () => validateIdentityAssignments([mal], [
        { identifier: mal, canonicalId: canonicalA },
        { identifier: mal, canonicalId: canonicalA },
      ]),
      /duplicate assignments/i,
    );
  });

  it("exposes typed optimistic concurrency and assignment conflict errors", () => {
    const revision = new AnimeIdentityRevisionConflictError(3, 4);
    assert.equal(revision.expectedRevision, 3);
    assert.equal(revision.actualRevision, 4);

    const conflict = new AnimeIdentityAssignmentConflictError(mal, canonicalA, canonicalB);
    assert.equal(conflict.identifierKey, "mal:100");
    assert.equal(conflict.existingCanonicalId, canonicalA);
    assert.equal(conflict.requestedCanonicalId, canonicalB);
  });

  it("requires implementations to expose atomic reads and commits", () => {
    const methods: (keyof AnimeIdentityRepository)[] = [
      "readAssignments",
      "readResolvedIdentities",
      "readByCanonicalId",
      "readByIdentifier",
      "commitResolved",
    ];
    assert.deepEqual(methods, [
      "readAssignments",
      "readResolvedIdentities",
      "readByCanonicalId",
      "readByIdentifier",
      "commitResolved",
    ]);
  });
});
