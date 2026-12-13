import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCanonicalAnimeId } from "./domain/anime-identity.ts";
import type { ItemProfile, RecommendationRequest } from "./domain/recommendation.ts";
import { LocalAnimeIndex } from "./local-anime-index.ts";
import { retrieveAndFilterRecommendationCandidates } from "./recommendation-retrieval-eligibility.ts";
import type { CandidateEligibilityFacts, RecommendationEligibilityUserState } from "./recommendation-eligibility.ts";

const ids=[1,2,3].map(n=>createCanonicalAnimeId(`01JPIPELINE000${n}`));
const now="2026-12-13T12:00:00.000Z";
function profile(id:typeof ids[number],value:number):ItemProfile{return{
schemaVersion:1,canonicalId:id,facts:[],relationships:[],profileUpdatedAt:now,
features:[{feature:"humour",dimension:"emotional",value:{kind:"scaled",value,scale:"0-1"},confidence:0.95,coverage:0.9,source:"human-annotation",sourceRef:`annotation:${id}`,observedAt:now,ruleVersion:"benchmark-test-v1"}]
};}
const request:RecommendationRequest={task:"mood",limit:10,requestId:"pipeline-test",requestedAt:now,featureTargets:[{feature:"humour",direction:"prefer",importance:"strong"}],hardConstraints:{formats:["TV"]}};
const good:CandidateEligibilityFacts={format:"TV",episodes:12,episodeDurationMinutes:24,totalRuntimeMinutes:null,releaseYear:2024,audioLanguages:["English"],hasDub:true,contentTags:[],availability:null};
const facts=new Map([[ids[0],good],[ids[1],{...good,format:"MOVIE" as const}]]);
const userState:RecommendationEligibilityUserState={blockedIds:[],hiddenIds:[],alreadySeenIds:[],inProgressIds:[],deferred:[]};
describe("retrieval plus eligibility pipeline",()=>{
it("runs candidate retrieval before eligibility and preserves channel evidence",()=>{
const index=new LocalAnimeIndex([profile(ids[0],0.8),profile(ids[1],0.7),profile(ids[2],0.6)]);
const result=retrieveAndFilterRecommendationCandidates({index,request,eligibilityFactsById:facts,userState,now});
assert.equal(result.retrieval.candidates.length,3);
assert.equal(result.eligibleCandidates.length,1);
assert.equal(result.excludedCandidates.length,1);
assert.equal(result.needsEvidenceCandidates.length,1);
assert.equal(result.eligibleCandidates[0].canonicalId,ids[0]);
assert.equal(result.excludedCandidates[0].candidate.canonicalId,ids[1]);
assert.ok(result.excludedCandidates[0].decision.reasons.includes("format-mismatch"));
assert.equal(result.needsEvidenceCandidates[0].candidate.canonicalId,ids[2]);
assert.equal(result.needsEvidenceCandidates[0].decision.reasons[0],"format-unknown");
assert.equal(result.eligibleCandidates[0].contributions[0].channel,"explicit-feature-target");
});
it("does not discard retrieval diagnostics or conflate needs-evidence with excluded",()=>{
const index=new LocalAnimeIndex([profile(ids[0],0.8)]);
const result=retrieveAndFilterRecommendationCandidates({index,request,eligibilityFactsById:new Map(),userState,now});
assert.equal(result.retrieval.diagnostics.task,"mood");
assert.equal(result.diagnostics.retrievedCandidateCount,1);
assert.equal(result.diagnostics.eligibleCandidateCount,0);
assert.equal(result.diagnostics.needsEvidenceCandidateCount,1);
assert.deepEqual(result.diagnostics.unknownEvidenceReasonCounts,{"format-unknown":1});
});
it("retains retrieval order and does not combine channel-local scores",()=>{
const index=new LocalAnimeIndex([profile(ids[0],0.8),profile(ids[1],0.7)]);
const result=retrieveAndFilterRecommendationCandidates({index,request,eligibilityFactsById:new Map([[ids[0],good],[ids[1],good]]),userState,now});
assert.deepEqual(result.eligibleCandidates.map(item=>item.retrievalOrder),[0,1]);
assert.ok(result.eligibleCandidates.every(item=>item.contributions.every(contribution=>contribution.channel==="explicit-feature-target")));
});
});
