import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createAniListBenchmarkSnapshot, type AniListBenchmarkMedia } from "./anilist-benchmark-snapshot.ts";
import { compileOfflineBenchmarkRunFile } from "./offline-benchmark-query-suite.ts";
import { runOfflineRecommendationBenchmark } from "./offline-recommendation-benchmark.ts";

const capturedAt="2026-12-13T12:00:00.000Z";
function media(id:number,genres:readonly string[],popularity:number,relations:AniListBenchmarkMedia["relations"]=null):AniListBenchmarkMedia {
  return {
    id,idMal:null,
    title:{userPreferred:`Suite title ${id}`,english:`Suite title ${id}`,romaji:null,native:null},
    format:"TV",status:"FINISHED",season:"SPRING",seasonYear:2024,startDate:{year:2024},
    episodes:12,duration:24,genres,averageScore:75,popularity,favourites:10,isAdult:false,
    tags:[],relations,siteUrl:`https://anilist.co/anime/${id}`,updatedAt:1,
  };
}
function fixture() {
  const snapshot=createAniListBenchmarkSnapshot({
    capturedAt,pagesPerSliceLimit:10,
    slices:[{id:"popular",sort:"POPULARITY_DESC",perPage:50,pagesRequested:1,pagesFetched:1,hasNextPage:false,records:[
      media(1,["Action"],900,{edges:[{relationType:"SEQUEL",node:{id:3}}]}),
      media(2,["Romance"],500),
      media(3,["Comedy"],200),
      media(4,["Romance"],100),
      media(5,["Fantasy"],50),
      media(6,["Adventure"],10),
    ]}],
  });
  const idFor=(id:string)=>snapshot.items.find(item=>item.providerIdentifier.id===id)!.benchmarkEntityId;
  const suite={
    schemaVersion:1 as const,
    benchmarkId:"query-suite-compiler-v1",
    randomSeed:"suite-seed",
    randomControlCount:0,
    baselinePopularCount:0,
    queries:[{
      query:{
        queryId:"suite-romance-action",
        task:"similar_to_title" as const,
        intentText:"Find romantic action series with strong character chemistry.",
        anchorProviderIds:[1],
        sliceLabels:["romance","action"],
      },
      request:{
        task:"similar_to_title" as const,
        anchorProviderIds:["1"],
        featureTargets:[{feature:"romance" as const,direction:"prefer" as const,importance:"strong" as const}],
        limit:10,
        requestId:"suite-romance-action-request",
      },
      lexicalTerms:["romance"],
      preferenceEvidence:[{
        itemProviderId:2,
        feature:"romance" as const,
        event:"explicit-like" as const,
        direction:"positive" as const,
        evidenceClass:"explicit-positive" as const,
        strength:1,
        confidence:0.9,
        ageDays:7,
        sourceEventId:"suite-persona-romance-like",
      }],
      editorialControlProviderIds:[5],
    }],
  };
  return {snapshot,idFor,suite};
}
describe("offline benchmark query suite compiler",()=>{
  it("injects snapshot timestamps and resolves all provider references",()=>{
    const {snapshot,idFor,suite}=fixture();
    const prepared=compileOfflineBenchmarkRunFile({
      suite,snapshot,
      snapshotPath:"data/benchmarks/catalogue-snapshots/anilist-2026-12-13.json",
      createdAt:"2026-12-13T12:30:00.000Z",
    });
    const query=prepared.queries[0];
    assert.equal(query.query.asOfDate,snapshot.asOfDate);
    assert.equal(query.request.requestedAt,snapshot.capturedAt);
    assert.deepEqual(query.query.anchorEntityIds,[idFor("1")]);
    assert.deepEqual(query.request.anchorIds,[idFor("1")]);
    assert.deepEqual(query.editorialControlIds,[idFor("5")]);
    assert.equal(query.preferenceEvidence?.[0].itemId,idFor("2"));
    assert.equal(query.preferenceEvidence?.[0].occurredAt,"2026-12-06T12:00:00.000Z");
    assert.equal("ageDays" in (query.preferenceEvidence?.[0]??{}),false);

    const {schemaVersion:_schemaVersion,snapshotPath:_snapshotPath,...runInput}=prepared;
    const result=runOfflineRecommendationBenchmark({...runInput,snapshot});
    assert.ok(result.queries[0].retrieval.channelCandidates?.some(channel=>channel.channel==="preference-profile"));
  });

  it("rejects unknown provider IDs, mismatched anchors and future timestamps",()=>{
    const {snapshot,suite}=fixture();
    const unknown={
      ...suite,
      queries:[{...suite.queries[0],query:{...suite.queries[0].query,anchorProviderIds:[999]}}],
    };
    assert.throws(()=>compileOfflineBenchmarkRunFile({
      suite:unknown,snapshot,snapshotPath:"snapshot.json",createdAt:"2026-12-13T12:30:00.000Z",
    }),/absent from the frozen snapshot/);

    const mismatch={
      ...suite,
      queries:[{...suite.queries[0],request:{...suite.queries[0].request,anchorProviderIds:[2]}}],
    };
    assert.throws(()=>compileOfflineBenchmarkRunFile({
      suite:mismatch,snapshot,snapshotPath:"snapshot.json",createdAt:"2026-12-13T12:30:00.000Z",
    }),/anchors do not match/);

    const future={
      ...suite,
      queries:[{...suite.queries[0],preferenceEvidence:[{
        ...suite.queries[0].preferenceEvidence[0],ageDays:undefined,occurredAt:"2026-12-13T12:01:00.000Z",
      }]}],
    };
    assert.throws(()=>compileOfflineBenchmarkRunFile({
      suite:future,snapshot,snapshotPath:"snapshot.json",createdAt:"2026-12-13T12:30:00.000Z",
    }),/cannot occur after the request time/);
  });

  it("rejects creation before snapshot capture and invalid preference ages",()=>{
    const {snapshot,suite}=fixture();
    assert.throws(()=>compileOfflineBenchmarkRunFile({
      suite,snapshot,snapshotPath:"snapshot.json",createdAt:"2026-12-13T11:59:00.000Z",
    }),/cannot precede snapshot capture/);
    const invalidAge={
      ...suite,
      queries:[{...suite.queries[0],preferenceEvidence:[{
        ...suite.queries[0].preferenceEvidence[0],ageDays:-1,
      }]}],
    };
    assert.throws(()=>compileOfflineBenchmarkRunFile({
      suite:invalidAge,snapshot,snapshotPath:"snapshot.json",createdAt:"2026-12-13T12:30:00.000Z",
    }),/ageDays must be an integer/);
  });
});
