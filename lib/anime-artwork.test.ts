import test from "node:test";
import assert from "node:assert/strict";
import { ANIME_ARTWORK_INDEX } from "./anime-artwork-index.ts";

test("catalogue artwork index contains no unreviewed or invented sample associations", () => {
  assert.deepEqual(Object.keys(ANIME_ARTWORK_INDEX), []);
});
