import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ANILIST_BENCHMARK_QUERY,
  ANILIST_BENCHMARK_QUERY_WITH_IDS,
  ANILIST_BENCHMARK_QUERY_SHA256,
  applyCanonicalAniListBenchmarkRecords,
  buildAniListBenchmarkRequest,
  createAniListBenchmarkSnapshot,
  createBenchmarkEntityId,
  validateAniListBenchmarkSnapshot,
  type AniListBenchmarkMedia,
} from "./anilist-benchmark-snapshot.ts";
function media(overrides: Partial<AniListBenchmarkMedia> = {}): AniListBenchmarkMedia {
  return { id:1,idMal:2,title:{userPreferred:"Example",english:"Example",romaji:"Example",native:null},description:"Example synopsis",
    format:"TV",status:"FINISHED",season:"SPRING",seasonYear:2024,startDate:{year:2024},episodes:12,duration:24,genres:["Action"],
    averageScore:80,popularity:1000,favourites:50,isAdult:false,
    tags:[{id:10,name:"Coming of Age",category:"Theme",rank:80,isGeneralSpoiler:false,isMediaSpoiler:false,isAdult:false}],
    relations:{edges:[{relationType:"SEQUEL",node:{id:3}}]},siteUrl:"https://anilist.co/anime/1",updatedAt:1,...overrides };
}
function snapshot(records: readonly AniListBenchmarkMedia[] = [media()]) {
  return createAniListBenchmarkSnapshot({capturedAt:"2026-12-13T12:00:00.000Z",pagesPerSliceLimit:2,
    slices:[{id:"popular",sort:"POPULARITY_DESC",perPage:50,pagesRequested:1,pagesFetched:1,hasNextPage:false,records}]});
}
describe("AniList benchmark catalogue snapshots", () => {
  it("creates deterministic benchmark-only identities without exposing provider IDs", () => {
    const first=createBenchmarkEntityId(123); assert.equal(first,createBenchmarkEntityId(123)); assert.notEqual(first,createBenchmarkEntityId(124)); assert.match(first,/^anime:bench-anilist-[a-f0-9]{32}$/);
  });
  it("records provider provenance, selection policy and source facts", () => {
    const value=snapshot(); assert.equal(value.source.provider,"anilist"); assert.equal(value.selection.adultPolicy,"exclude-true-and-unknown");
    assert.equal(value.schemaVersion,2); assert.equal(value.items[0].description,"Example synopsis"); assert.equal(value.items[0].providerIdentifier.id,"1"); assert.equal(value.items[0].malId,2); assert.equal(value.items[0].tags?.[0]?.rank,80);
    assert.equal(value.items[0].relations?.[0].relatedProviderIdentifier.id,"3"); assert.equal(value.items[0].titles.preferred,"Example"); validateAniListBenchmarkSnapshot(value);
  });
  it("rejects malformed snapshot descriptions", () => {
    const value = snapshot();
    const malformed = { ...value, items: value.items.map(item => ({ ...item, description: 42 })) } as unknown as typeof value;
    assert.throws(() => validateAniListBenchmarkSnapshot(malformed), /description must be a string or null/);
  });

  it("fingerprints capture time and the configured page budget even for empty snapshots", () => {
    const slices=[{id:"popular",sort:"POPULARITY_DESC" as const,perPage:50,pagesRequested:1,pagesFetched:1,hasNextPage:false,records:[]}];
    const first=createAniListBenchmarkSnapshot({
      capturedAt:"2026-12-13T12:00:00.000Z",pagesPerSliceLimit:1,slices,
    });
    const laterCapture=createAniListBenchmarkSnapshot({
      capturedAt:"2026-12-13T12:01:00.000Z",pagesPerSliceLimit:1,slices,
    });
    const largerBudget=createAniListBenchmarkSnapshot({
      capturedAt:"2026-12-13T12:00:00.000Z",pagesPerSliceLimit:2,slices,
    });
    assert.notEqual(first.snapshotId,laterCapture.snapshotId);
    assert.notEqual(first.snapshotId,largerBudget.snapshotId);
  });

  it("deduplicates provider records across slices", () => {
    const value=createAniListBenchmarkSnapshot({capturedAt:"2026-12-13T12:00:00.000Z",pagesPerSliceLimit:1,slices:[
      {id:"popular",sort:"POPULARITY_DESC",perPage:50,pagesRequested:1,pagesFetched:1,hasNextPage:false,records:[media()]},
      {id:"score",sort:"SCORE_DESC",perPage:50,pagesRequested:1,pagesFetched:1,hasNextPage:false,records:[media(),media({id:4,idMal:null})]}]});
    assert.equal(value.items.length,2); assert.equal(value.selection.slices[1].itemCount,2);
  });
  it("hydrates overlapping discovery slices from one canonical record per provider ID", () => {
    const discovery = [
      {id:"popular",sort:"POPULARITY_DESC" as const,perPage:50,pagesRequested:1,pagesFetched:1,hasNextPage:false,records:[media(),media({id:4,idMal:null})]},
      {id:"score",sort:"SCORE_DESC" as const,perPage:50,pagesRequested:1,pagesFetched:1,hasNextPage:false,records:[media({averageScore:82}),media({id:5,idMal:null})]},
    ];
    const canonical = [media({averageScore:83}),media({id:4,idMal:null}),media({id:5,idMal:null})];
    const hydrated = applyCanonicalAniListBenchmarkRecords(discovery, canonical);
    assert.equal(hydrated[0].records[0].averageScore,83);
    assert.equal(hydrated[1].records[0].averageScore,83);
    assert.equal(hydrated[0].records[0],hydrated[1].records[0]);
    assert.doesNotThrow(() => createAniListBenchmarkSnapshot({
      capturedAt:"2026-12-13T12:00:00.000Z",pagesPerSliceLimit:1,slices:hydrated,
    }));
    assert.throws(() => applyCanonicalAniListBenchmarkRecords(discovery,canonical.slice(1)),/missing IDs: 1/);
    assert.throws(() => applyCanonicalAniListBenchmarkRecords(discovery,[...canonical,media({id:99,idMal:null})]),/unexpected IDs: 99/);
    assert.throws(() => applyCanonicalAniListBenchmarkRecords(discovery,[...canonical,media({id:1})]),/duplicate ID 1/);
  });

  it("rejects conflicting provider facts for the same ID across slices", () => {
    assert.throws(() => createAniListBenchmarkSnapshot({capturedAt:"2026-12-13T12:00:00.000Z",pagesPerSliceLimit:1,slices:[
      {id:"popular",sort:"POPULARITY_DESC",perPage:50,pagesRequested:1,pagesFetched:1,hasNextPage:false,records:[media()]},
      {id:"score",sort:"SCORE_DESC",perPage:50,pagesRequested:1,pagesFetched:1,hasNextPage:false,records:[media({averageScore:91})]},
    ]}),/changed between catalogue slices/);
  });

  it("supports exact required-ID slices and deduplicates them into the frozen catalogue", () => {
    assert.doesNotMatch(ANILIST_BENCHMARK_QUERY,/id_in:/);
    assert.match(ANILIST_BENCHMARK_QUERY_WITH_IDS,/id_in:\s*\$ids/);
    const unfiltered = buildAniListBenchmarkRequest({ page: 1, perPage: 50, sort: "POPULARITY_DESC" });
    assert.equal(unfiltered.query, ANILIST_BENCHMARK_QUERY);
    assert.equal("ids" in unfiltered.variables, false);
    const filtered = buildAniListBenchmarkRequest({ page: 1, perPage: 50, sort: "ID_DESC", ids: [171018, 20464] });
    assert.equal(filtered.query, ANILIST_BENCHMARK_QUERY_WITH_IDS);
    assert.deepEqual(filtered.variables.ids, [171018, 20464]);
    assert.throws(() => buildAniListBenchmarkRequest({ page: 1, perPage: 50, sort: "ID_DESC", ids: [] }), /1 to 50 unique positive IDs/);
    assert.throws(() => buildAniListBenchmarkRequest({ page: 1, perPage: 50, sort: "ID_DESC", ids: [1, 1] }), /1 to 50 unique positive IDs/);
    assert.throws(() => buildAniListBenchmarkRequest({ page: 0, perPage: 50, sort: "ID_DESC" }), /positive safe integer/);
    assert.throws(() => buildAniListBenchmarkRequest({ page: 1, perPage: 51, sort: "ID_DESC" }), /integer from 1 to 50/);
    assert.equal(snapshot().source.querySha256, ANILIST_BENCHMARK_QUERY_SHA256);
    const value=createAniListBenchmarkSnapshot({capturedAt:"2026-12-13T12:00:00.000Z",pagesPerSliceLimit:1,slices:[
      {id:"popular",sort:"POPULARITY_DESC",perPage:50,pagesRequested:1,pagesFetched:1,hasNextPage:false,records:[media()]},
      {id:"required-ids",sort:"ID_DESC",perPage:50,pagesRequested:1,pagesFetched:1,hasNextPage:false,records:[media(),media({id:8,idMal:null})]},
    ]});
    assert.equal(value.items.length,2);
    assert.equal(value.selection.slices[1].id,"required-ids");
    assert.equal(value.selection.slices[1].itemCount,2);
    validateAniListBenchmarkSnapshot(value);
  });
  it("fails closed on adult or unknown adult records", () => {
    assert.throws(()=>snapshot([media({isAdult:true})]),/adult or has unknown/); assert.throws(()=>snapshot([media({isAdult:null})]),/adult or has unknown/);
  });
  it("rejects invalid pagination limits and duplicate slices", () => {
    assert.throws(()=>createAniListBenchmarkSnapshot({capturedAt:"2026-12-13T12:00:00.000Z",pagesPerSliceLimit:101,slices:[
      {id:"p",sort:"POPULARITY_DESC",perPage:50,pagesRequested:1,pagesFetched:1,hasNextPage:false,records:[media()]}]}),/between 1 and 100/);
    assert.throws(()=>createAniListBenchmarkSnapshot({capturedAt:"2026-12-13T12:00:00.000Z",pagesPerSliceLimit:1,slices:[
      {id:"same",sort:"POPULARITY_DESC",perPage:50,pagesRequested:1,pagesFetched:1,hasNextPage:false,records:[media()]},
      {id:"same",sort:"SCORE_DESC",perPage:50,pagesRequested:1,pagesFetched:1,hasNextPage:false,records:[media()]}]}),/unique and non-empty/);
  });

  it("records a page-limit-truncated slice explicitly and rejects early termination claims", () => {
    const truncated = createAniListBenchmarkSnapshot({
      capturedAt:"2026-12-13T12:00:00.000Z",
      pagesPerSliceLimit:2,
      slices:[{id:"popular",sort:"POPULARITY_DESC",perPage:50,pagesRequested:2,pagesFetched:2,hasNextPage:true,records:[media(),media({id:4,idMal:null})]}],
    });
    assert.equal(truncated.selection.slices[0].pagesRequested,2);
    assert.equal(truncated.selection.slices[0].pagesFetched,2);
    assert.equal(truncated.selection.slices[0].hasNextPage,true);
    assert.throws(() => createAniListBenchmarkSnapshot({
      capturedAt:"2026-12-13T12:00:00.000Z",
      pagesPerSliceLimit:2,
      slices:[{id:"popular",sort:"POPULARITY_DESC",perPage:50,pagesRequested:1,pagesFetched:1,hasNextPage:true,records:[media()]}],
    }),/only when its configured page limit was reached/);
    assert.throws(() => createAniListBenchmarkSnapshot({
      capturedAt:"2026-12-13T12:00:00.000Z",
      pagesPerSliceLimit:2,
      slices:[{id:"popular",sort:"POPULARITY_DESC",perPage:50,pagesRequested:2,pagesFetched:1,hasNextPage:false,records:[media()]}],
    }),/pagesRequested must equal/);
  });

  it("rejects duplicate records within a slice and records beyond fetched page capacity", () => {
    assert.throws(() => createAniListBenchmarkSnapshot({
      capturedAt:"2026-12-13T12:00:00.000Z",
      pagesPerSliceLimit:1,
      slices:[{id:"popular",sort:"POPULARITY_DESC",perPage:50,pagesRequested:1,pagesFetched:1,hasNextPage:false,records:[media(),media()]}],
    }),/more than once within slice/);
    assert.throws(() => createAniListBenchmarkSnapshot({
      capturedAt:"2026-12-13T12:00:00.000Z",
      pagesPerSliceLimit:1,
      slices:[{id:"popular",sort:"POPULARITY_DESC",perPage:1,pagesRequested:1,pagesFetched:1,hasNextPage:false,records:[media(),media({id:4,idMal:null})]}],
    }),/exceeds the fetched page capacity/);
  });

  it("rejects corrupted catalogue slice metadata", () => {
    const value = snapshot();
    assert.throws(() => validateAniListBenchmarkSnapshot({
      ...value,
      selection: { ...value.selection, slices: [{ ...value.selection.slices[0], pagesFetched: 0 }] },
    }), /pagination or item-count metadata/);
    assert.throws(() => validateAniListBenchmarkSnapshot({
      ...value,
      selection: { ...value.selection, slices: [{ ...value.selection.slices[0], itemCount: 101 }] },
    }), /pagination or item-count metadata/);
    assert.throws(() => validateAniListBenchmarkSnapshot({
      ...value,
      selection: { ...value.selection, slices: [{ ...value.selection.slices[0], id: "" }] },
    }), /slice IDs/);
  });

  it("rejects slice metadata that cannot account for the unique catalogue", () => {
    const value = snapshot();
    assert.throws(() => validateAniListBenchmarkSnapshot({
      ...value,
      selection: { ...value.selection, slices: [{ ...value.selection.slices[0], itemCount: 0 }] },
    }), /cannot account/);
  });

  it("detects edits to frozen provider facts after the snapshot ID is assigned", () => {
    const value = snapshot();
    const corrupted = {
      ...value,
      items: [{ ...value.items[0], averageScore: 99 }],
    } as typeof value;
    assert.throws(() => validateAniListBenchmarkSnapshot(corrupted), /Snapshot ID does not match/);
  });

  it("rejects inconsistent snapshot identity", () => {
    const value=snapshot(); const corrupted={...value,items:[{...value.items[0],benchmarkEntityId:createBenchmarkEntityId(99)}]} as typeof value;
    assert.throws(()=>validateAniListBenchmarkSnapshot(corrupted),/does not match/);
  });
});
