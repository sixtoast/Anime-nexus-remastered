import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCanonicalAnimeId } from "./domain/anime-identity.ts";
import type { ItemProfile, RecommendationRequest } from "./domain/recommendation.ts";
import { LocalAnimeIndex } from "./local-anime-index.ts";
import { retrieveAndFilterRecommendationCandidates } from "./recommendation-retrieval-eligibility.ts";
import type { CandidateEligibilityFacts, RecommendationEligibilityUserState } from "./recommendation-eligibility.ts";
import type { SourceAttributedEligibilityRecord } from "./eligibility-metadata.ts";
const ids=[1,2,3].map(n=>createCanonicalAnimeId(`01JPIPELINE000${n}`));
const now="2026-12-13T12:00:00.000Z",snapshotId="catalogue-pipeline-v1";
const freshnessPolicy={policyVersion:"pipeline-freshness-v1",maxAgeMsByField:{format:30*86_400_000,episodes:30*86_400_000,episodeDurationMinutes:30*86_400_000,totalRuntimeMinutes:30*86_400_000,releaseYear:365*86_400_000,releaseStatus:30*86_400_000,audioLanguages:7*86_400_000,hasDub:7*86_400_000,contentTags:30*86_400_000,availability:86_400_000}};
function profile(id:typeof ids[number],value:number):ItemProfile{return{schemaVersion:1,canonicalId:id,facts:[],relationships:[],profileUpdatedAt:now,features:[{feature:"humour",dimension:"emotional",value:{kind:"scaled",value,scale:"0-1"},confidence:0.95,coverage:0.9,source:"human-annotation",sourceRef:`annotation:${id}`,observedAt:now,ruleVersion:"benchmark-test-v1"}]};}
const request:RecommendationRequest={task:"mood",limit:10,requestId:"pipeline-test",requestedAt:now,featureTargets:[{feature:"humour",direction:"prefer",importance:"strong"}],hardConstraints:{formats:["TV"]}};
const good:CandidateEligibilityFacts={format:"TV",episodes:12,episodeDurationMinutes:24,totalRuntimeMinutes:null,releaseYear:2024,audioLanguages:["English"],hasDub:true,contentTags:[],availability:null};
function metadata(id:typeof ids[number],format:"TV"|"MOVIE"="TV"):SourceAttributedEligibilityRecord{return{schemaVersion:1,canonicalId:id,catalogueSnapshotId:snapshotId,capturedAt:now,facts:{...good,format},provenance:{format:{source:"anilist",sourceField:"Media.format",sourceRef:`anilist:${id}`,observedAt:now,retrievedAt:now,freshness:"current"}}};}
const userState:RecommendationEligibilityUserState={blockedIds:[],hiddenIds:[],alreadySeenIds:[],inProgressIds:[],deferred:[]};
describe("retrieval plus eligibility pipeline",()=>{
it("runs retrieval before eligibility and preserves per-channel evidence",()=>{
const index=new LocalAnimeIndex([profile(ids[0],0.8),profile(ids[1],0.7),profile(ids[2],0.6)]);
const records=new Map([[ids[0],metadata(ids[0])],[ids[1],metadata(ids[1],"MOVIE")]]);
const result=retrieveAndFilterRecommendationCandidates({index,request,eligibilityMetadataById:records,catalogueSnapshotId:snapshotId,freshnessPolicy,userState,now});
assert.equal(result.retrieval.candidates.length,3);assert.equal(result.eligibleCandidates.length,1);assert.equal(result.excludedCandidates.length,1);assert.equal(result.needsEvidenceCandidates.length,1);
assert.equal(result.eligibleCandidates[0].canonicalId,ids[0]);assert.equal(result.excludedCandidates[0].candidate.canonicalId,ids[1]);
assert.ok(result.excludedCandidates[0].decision.reasons.includes("format-mismatch"));assert.equal(result.needsEvidenceCandidates[0].candidate.canonicalId,ids[2]);
assert.equal(result.needsEvidenceCandidates[0].decision.reasons[0],"format-unknown");assert.equal(result.eligibleCandidates[0].contributions[0].channel,"explicit-feature-target");
assert.equal(result.diagnostics.metadataHydration.missingRecordCount,1);
});
it("does not discard retrieval diagnostics or treat missing metadata as eligible",()=>{
const index=new LocalAnimeIndex([profile(ids[0],0.8)]);
const result=retrieveAndFilterRecommendationCandidates({index,request,eligibilityMetadataById:new Map(),catalogueSnapshotId:snapshotId,freshnessPolicy,userState,now});
assert.equal(result.retrieval.diagnostics.task,"mood");assert.equal(result.diagnostics.retrievedCandidateCount,1);
assert.equal(result.diagnostics.eligibleCandidateCount,0);assert.equal(result.diagnostics.needsEvidenceCandidateCount,1);
assert.deepEqual(result.diagnostics.unknownEvidenceReasonCounts,{"format-unknown":1});
});
it("retains retrieval order and does not combine channel-local scores",()=>{
const index=new LocalAnimeIndex([profile(ids[0],0.8),profile(ids[1],0.7)]);
const records=new Map([[ids[0],metadata(ids[0])],[ids[1],metadata(ids[1])]]);
const result=retrieveAndFilterRecommendationCandidates({index,request,eligibilityMetadataById:records,catalogueSnapshotId:snapshotId,freshnessPolicy,userState,now});
assert.deepEqual(result.eligibleCandidates.map(item=>item.retrievalOrder),[0,1]);
assert.ok(result.eligibleCandidates.every(item=>item.contributions.every(contribution=>contribution.channel==="explicit-feature-target")));
});
it("rejects eligibility metadata from a different catalogue snapshot",()=>{
const index=new LocalAnimeIndex([profile(ids[0],0.8)]);
assert.throws(()=>retrieveAndFilterRecommendationCandidates({index,request,eligibilityMetadataById:new Map([[ids[0],{...metadata(ids[0]),catalogueSnapshotId:"other"}]]),catalogueSnapshotId:snapshotId,freshnessPolicy,userState,now}),/different catalogue snapshot/);
});

it("moves candidates with expired hard-constraint facts to needs-evidence",()=>{
const index=new LocalAnimeIndex([profile(ids[0],0.8)]);
const old="2026-12-10T12:00:00.000Z";
const item=metadata(ids[0], "TV");
const stale:SourceAttributedEligibilityRecord={
...item,
provenance:{format:{...item.provenance.format!,observedAt:old,retrievedAt:old}}
};
const strictPolicy={...freshnessPolicy,maxAgeMsByField:{...freshnessPolicy.maxAgeMsByField,format:86_400_000}};
const result=retrieveAndFilterRecommendationCandidates({
index,request,eligibilityMetadataById:new Map([[ids[0],stale]]),
catalogueSnapshotId:snapshotId,freshnessPolicy:strictPolicy,userState,now
});
assert.equal(result.eligibleCandidates.length,0);
assert.equal(result.needsEvidenceCandidates.length,1);
assert.ok(result.needsEvidenceCandidates[0].decision.reasons.includes("format-unknown"));
assert.equal(result.diagnostics.metadataHydration.staleFieldCount,1);
});

});
