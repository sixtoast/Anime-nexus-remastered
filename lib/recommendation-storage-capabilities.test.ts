import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  inspectRecommendationStorage,
  requestRecommendationStoragePersistence,
  type RecommendationStorageManager,
} from "./recommendation-storage-capabilities.ts";

describe("recommendation storage capabilities", () => {
  it("reports approximate usage, quota and persistence status", async () => {
    const storage: RecommendationStorageManager = {
      estimate: async () => ({ usage: 25, quota: 100 }),
      persisted: async () => false,
      persist: async () => true,
    };
    assert.deepEqual(await inspectRecommendationStorage(storage), {
      estimateSupported: true,
      persistenceStatusSupported: true,
      persistenceRequestSupported: true,
      usageBytes: 25,
      quotaBytes: 100,
      usageRatio: 0.25,
      persisted: false,
    });
  });

  it("handles unsupported or failing browser APIs without inventing estimates", async () => {
    const storage: RecommendationStorageManager = {
      estimate: async () => { throw new Error("estimate unavailable"); },
      persisted: async () => { throw new Error("status unavailable"); },
    };
    assert.deepEqual(await inspectRecommendationStorage(storage), {
      estimateSupported: true,
      persistenceStatusSupported: true,
      persistenceRequestSupported: false,
      usageBytes: null,
      quotaBytes: null,
      usageRatio: null,
      persisted: null,
    });
    assert.deepEqual(await inspectRecommendationStorage({}), {
      estimateSupported: false,
      persistenceStatusSupported: false,
      persistenceRequestSupported: false,
      usageBytes: null,
      quotaBytes: null,
      usageRatio: null,
      persisted: null,
    });
  });

  it("does not request persistence as a side effect of diagnostics", async () => {
    let requests = 0;
    const storage: RecommendationStorageManager = {
      persisted: async () => false,
      persist: async () => {
        requests += 1;
        return true;
      },
    };
    await inspectRecommendationStorage(storage);
    assert.equal(requests, 0);
  });

  it("requests persistence only through the explicit request function", async () => {
    let requests = 0;
    let persisted = false;
    const storage: RecommendationStorageManager = {
      persisted: async () => persisted,
      persist: async () => {
        requests += 1;
        persisted = true;
        return true;
      },
    };
    const result = await requestRecommendationStoragePersistence(storage);
    assert.deepEqual(result, {
      supported: true,
      requested: true,
      granted: true,
      persisted: true,
    });
    assert.equal(requests, 1);
  });

  it("does not repeat a request when persistence has already been granted", async () => {
    let requests = 0;
    const result = await requestRecommendationStoragePersistence({
      persisted: async () => true,
      persist: async () => {
        requests += 1;
        return true;
      },
    });
    assert.deepEqual(result, {
      supported: true,
      requested: false,
      granted: true,
      persisted: true,
    });
    assert.equal(requests, 0);
  });

  it("reports unsupported persistence requests without pretending they were granted", async () => {
    const result = await requestRecommendationStoragePersistence({
      persisted: async () => false,
    });
    assert.deepEqual(result, {
      supported: false,
      requested: false,
      granted: null,
      persisted: false,
    });
  });
});
