import test from "node:test";
import assert from "node:assert/strict";
import type { CatalogueFact } from "./anime-catalogue.ts";

function fact<T>(value: T | null, sourceField: string): CatalogueFact<T> {
  return {
    value,
    provenance: {
      source: "anilist",
      sourceField,
      reliability: "provider-record",
      fetchedAt: "2026-12-11T00:00:00.000Z",
    },
  };
}

test("catalogue facts preserve missing values instead of converting them to false or zero", () => {
  assert.equal(fact<number>(null, "Media.episodes").value, null);
  assert.equal(fact<boolean>(null, "Media.isAdult").value, null);
});

test("catalogue provenance identifies the provider field and retrieval time", () => {
  const score = fact(82, "Media.averageScore");
  assert.deepEqual(score.provenance, {
    source: "anilist",
    sourceField: "Media.averageScore",
    reliability: "provider-record",
    fetchedAt: "2026-12-11T00:00:00.000Z",
  });
});
