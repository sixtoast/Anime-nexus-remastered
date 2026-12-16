import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createAniListBenchmarkSnapshot, type AniListBenchmarkMedia } from "./anilist-benchmark-snapshot.ts";
import { runOfflineRecommendationBenchmark } from "./offline-recommendation-benchmark.ts";
import type { EligibilityMetadataFreshnessPolicy } from "./eligibility-metadata.ts";

const capturedAt="2026-12-13T12:00:00.000Z";
const eligibilityFreshnessPolicy:EligibilityMetadataFreshnessPolicy={
policyVersion:"offline-benchmark-freshness-v1",
maxAgeMsByField:{
format:365*86_400_000,episodes:365*86_400_000,episodeDurationMinutes:365*86_400_000,
totalRuntimeMinutes:365*86_400_000,releaseYear:365*86_400_000,releaseStatus:365*86_400_000,audioLanguages:365*86_400_000,
hasDub:365*86_400_000,contentTags:365*86_400_000,availability:365*86_400_000
}
};
function media(id:number,genres:readonly string[],popularity:number,relations:AniListBenchmarkMedia["relations"]=null):AniListBenchmarkMedia {
  return {
    id,idMal:null,
    title:{userPreferred:`Benchmark title ${id}`,english:`Benchmark title ${id}`,romaji:null,native:null},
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
  const anchor=idFor("1");
  const query={
    queryId:"romance-action-v1",
    task:"similar_to_title" as const,
    intentText:"Find a romantic series with a contrasting action-adventure feel.",
    asOfDate:snapshot.asOfDate,
    anchorEntityIds:[anchor],
    sliceLabels:["romance","action-romance"],
  };
  const request={
    task:"similar_to_title" as const,
    anchorIds:[anchor],
    featureTargets:[{feature:"romance" as const,direction:"prefer" as const,importance:"strong" as const}],
    limit:10,
    requestId:"offline-benchmark-romance-action-v1",
    requestedAt:capturedAt,
  };
  return {snapshot,query,request,anchor,idFor};
}
describe("offline recommendation benchmark runner",()=>{
  it("builds a local index, runs retrieval and prepares blind review packets deterministically",()=>{
    const {snapshot,query,request,anchor,idFor}=fixture();
    const input={
      benchmarkId:"offline-retrieval-v1",
      createdAt:"2026-12-13T12:30:00.000Z",
      randomSeed:"offline-seed",
      randomControlCount:1,
      baselinePopularCount:2,
      snapshot,
      queries:[{
        query,request,lexicalTerms:["romance"],editorialControlIds:[idFor("5")],
      }],
    };
    const first=runOfflineRecommendationBenchmark(input);
    const second=runOfflineRecommendationBenchmark(input);
    const result=first.queries[0];
    assert.equal(first.indexDiagnostics.profileCount,6);
    assert.deepEqual(result.baselinePopularIds,[
      idFor("2"),
      idFor("3"),
    ]);
    assert.ok(result.retrieval.channelCandidates?.some(channel=>channel.channel==="explicit-feature-target"));
    assert.ok(result.retrieval.channelCandidates?.some(channel=>channel.channel==="lexical"));
    assert.equal(result.reviewerPacket.candidates.length,5);
    assert.equal(result.reviewerPacket.candidates.some(item=>item.candidateEntityId===anchor),false);
    assert.equal(result.annotationTemplate.candidatePools.length,1);
    assert.ok(result.privateSidecar.retrievalAudit?.some(item=>item.channel==="lexical"));
    assert.deepEqual(
      result.reviewerPacket.candidates.map(item=>item.candidateEntityId),
      second.queries[0].reviewerPacket.candidates.map(item=>item.candidateEntityId),
    );
  });

  it("rejects task, anchor and snapshot-date mismatches",()=>{
    const {snapshot,query,request,anchor}=fixture();
    const base={
      benchmarkId:"offline-invalid-v1",createdAt:"2026-12-13T12:30:00.000Z",
      randomSeed:"seed",randomControlCount:0,baselinePopularCount:0,snapshot,
    };
    assert.throws(()=>runOfflineRecommendationBenchmark({
      ...base,queries:[{query:{...query,task:"mood"},request}],
    }),/Task mismatch/);
    assert.throws(()=>runOfflineRecommendationBenchmark({
      ...base,queries:[{query:{...query,anchorEntityIds:[]},request}],
    }),/anchors must match/);
    assert.throws(()=>runOfflineRecommendationBenchmark({
      ...base,queries:[{query:{...query,asOfDate:"2020-01-01"},request:{...request,anchorIds:[anchor]}}],
    }),/As-of date mismatch/);
    assert.throws(()=>runOfflineRecommendationBenchmark({
      ...base,queries:[{query,request:{...request,requestedAt:"2026-12-13T11:59:00.000Z"}}],
    }),/Request time must fall between snapshot capture/);
  });

  it("resolves AniList provider IDs to benchmark IDs before retrieval",()=>{
    const {snapshot,query,request,anchor}=fixture();
    const providerFixture={
      query:{...query,anchorEntityIds:undefined,anchorProviderIds:[1]},
      request:{...request,anchorIds:undefined,anchorProviderIds:["1"]},
    };
    const result=runOfflineRecommendationBenchmark({
      benchmarkId:"offline-provider-anchor-v1",
      createdAt:"2026-12-13T12:30:00.000Z",
      randomSeed:"provider-anchor-seed",
      randomControlCount:0,
      baselinePopularCount:0,
      snapshot,
      queries:[providerFixture],
    });
    assert.equal(result.queries[0].reviewerPacket.anchors[0].candidateEntityId,anchor);
  });

  it("rejects unknown or conflicting provider anchor references",()=>{
    const {snapshot,query,request}=fixture();
    const base={
      benchmarkId:"offline-provider-anchor-invalid-v1",
      createdAt:"2026-12-13T12:30:00.000Z",
      randomSeed:"provider-anchor-seed",
      randomControlCount:0,
      baselinePopularCount:0,
      snapshot,
    };
    assert.throws(()=>runOfflineRecommendationBenchmark({
      ...base,
      queries:[{
        query:{...query,anchorEntityIds:undefined,anchorProviderIds:[999]},
        request:{...request,anchorIds:undefined,anchorProviderIds:[999]},
      }],
    }),/absent from the frozen snapshot/);
    assert.throws(()=>runOfflineRecommendationBenchmark({
      ...base,
      queries:[{
        query:{...query,anchorEntityIds:undefined,anchorProviderIds:[1]},
        request:{...request,anchorIds:undefined,anchorProviderIds:[2]},
      }],
    }),/anchors must match/);
    assert.throws(()=>runOfflineRecommendationBenchmark({
      ...base,
      queries:[{
        query:{...query,anchorProviderIds:[1]},
        request,
      }],
    }),/must use benchmark IDs or provider IDs, not both/);
  });

  it("builds the preference-profile channel from benchmark preference evidence",()=>{
    const {snapshot,query,request}=fixture();
    const result=runOfflineRecommendationBenchmark({
      benchmarkId:"offline-preference-evidence-v1",
      createdAt:"2026-12-13T12:30:00.000Z",
      randomSeed:"preference-evidence-seed",
      randomControlCount:0,
      baselinePopularCount:0,
      snapshot,
      queries:[{
        query,request,
        preferenceEvidence:[{
          itemProviderId:2,
          feature:"romance",
          event:"explicit-like",
          direction:"positive",
          evidenceClass:"explicit-positive",
          strength:1,
          confidence:0.9,
          occurredAt:capturedAt,
          sourceEventId:"synthetic-like-romance-2",
        }],
      }],
    });
    assert.ok(result.queries[0].retrieval.channelCandidates?.some(channel=>channel.channel==="preference-profile"));
  });

  it("rejects unknown or future-dated preference evidence",()=>{
    const {snapshot,query,request}=fixture();
    const base={
      benchmarkId:"offline-preference-evidence-invalid-v1",
      createdAt:"2026-12-13T12:30:00.000Z",
      randomSeed:"preference-evidence-seed",
      randomControlCount:0,
      baselinePopularCount:0,
      snapshot,
    };
    const evidence={
      feature:"romance" as const,
      event:"explicit-like" as const,
      direction:"positive" as const,
      evidenceClass:"explicit-positive" as const,
      strength:1,
      confidence:0.9,
      occurredAt:capturedAt,
      sourceEventId:"synthetic-like-invalid",
    };
    assert.throws(()=>runOfflineRecommendationBenchmark({
      ...base,queries:[{query,request,preferenceEvidence:[{...evidence,itemProviderId:999}]}],
    }),/absent from the frozen snapshot/);
    assert.throws(()=>runOfflineRecommendationBenchmark({
      ...base,queries:[{query,request,preferenceEvidence:[{
        ...evidence,itemProviderId:2,occurredAt:"2026-12-13T12:01:00.000Z",
      }]}],
    }),/no later than the request/);
  });

  it("requires preference profile and aggregate snapshots together",()=>{
    const {snapshot,query,request}=fixture();
    assert.throws(()=>runOfflineRecommendationBenchmark({
      benchmarkId:"offline-invalid-v1",createdAt:"2026-12-13T12:30:00.000Z",
      randomSeed:"seed",randomControlCount:0,baselinePopularCount:0,snapshot,
      queries:[{query,request,preferences:{} as never}],
    }),/Preference profile and aggregates must be supplied together/);
  });

  it("replays the unified recommendation service with injected scoring while keeping reviewer packets blind",()=>{
    const {snapshot,query,request}=fixture();
    const result=runOfflineRecommendationBenchmark({
      benchmarkId:"offline-service-adapter-v1",
      createdAt:"2026-12-13T12:30:00.000Z",
      randomSeed:"service-adapter-seed",
      randomControlCount:1,
      baselinePopularCount:2,
      snapshot,
      recommendationService:{
        scoringPolicy:{
          policyVersion:"benchmark-explicit-intent-fit-v1",
          score:({evidence})=>evidence.explicitIntent[0]?.fit??0,
        },
        listPolicy:{
          policyVersion:"benchmark-list-v1",maxItems:5,maxPerFranchise:null,
          diversityWeight:0,minimumRelevance:0,relationshipConfidenceThreshold:0.8,
          minimumComparableFeatures:1,
        },
        explanationPolicy:{
          policyVersion:"benchmark-explanation-v1",minimumFit:0.4,
          minimumCandidateConfidence:0.5,minimumCandidateCoverage:0.3,
          minimumPreferenceCoverage:0,horizons:["stable","recent","session"],
          includeClusters:true,includeExplicitIntent:true,maxReasons:5,
        },
        eligibilityFreshnessPolicy,
      },
      queries:[{query,request,lexicalTerms:["romance"]}],
    });
    const output=result.queries[0].recommendationService;
    assert.ok(output);
    assert.equal(output.scoringPolicyVersion,"benchmark-explicit-intent-fit-v1");
    assert.ok(output.diagnostics.scoredCount>0);
    assert.ok(output.diagnostics.selectedCount<=request.limit);
    assert.ok(output.assessments.every(item=>item.relevanceScore>=0&&item.relevanceScore<=1));
    assert.deepEqual(
      [...output.assessments].sort((a,b)=>a.preOptimisationRank-b.preOptimisationRank)
        .map(item=>item.candidateId),
      [...output.assessments].sort((a,b)=>a.relevanceScore===b.relevanceScore
        ? a.candidateId.localeCompare(b.candidateId)
        : b.relevanceScore-a.relevanceScore).map(item=>item.candidateId),
    );
    assert.equal("relevanceScore" in output.retrievalEligibility.retrieval.candidates[0]!,false);
    assert.equal("relevanceScore" in result.queries[0].reviewerPacket.candidates[0]!,false);
  });

  it("keeps candidates with unknown hard-constraint evidence out of the injected scorer",()=>{
    const {snapshot,query,request}=fixture();
    let scoreCalls=0;
    const result=runOfflineRecommendationBenchmark({
      benchmarkId:"offline-service-unknown-eligibility-v1",
      createdAt:"2026-12-13T12:30:00.000Z",
      randomSeed:"service-unknown-seed",
      randomControlCount:0,
      baselinePopularCount:0,
      snapshot,
      recommendationService:{
        scoringPolicy:{
          policyVersion:"must-not-run-v1",
          score:()=>{scoreCalls+=1;return 0.5;},
        },
        listPolicy:{
          policyVersion:"benchmark-list-v1",maxItems:5,maxPerFranchise:null,
          diversityWeight:0,minimumRelevance:0,relationshipConfidenceThreshold:0.8,
          minimumComparableFeatures:1,
        },
        explanationPolicy:{
          policyVersion:"benchmark-explanation-v1",minimumFit:0.4,
          minimumCandidateConfidence:0.5,minimumCandidateCoverage:0.3,
          minimumPreferenceCoverage:0,horizons:["stable","recent","session"],
          includeClusters:true,includeExplicitIntent:true,maxReasons:5,
        },
        eligibilityFreshnessPolicy,
      },
      queries:[{query,request:{...request,hardConstraints:{dubRequired:true}}}],
    });
    const output=result.queries[0].recommendationService!;
    assert.equal(scoreCalls,0);
    assert.equal(output.diagnostics.scoredCount,0);
    assert.ok(output.diagnostics.needsEvidenceCount>0);
    assert.equal(output.diagnostics.selectedCount,0);
  });

});
