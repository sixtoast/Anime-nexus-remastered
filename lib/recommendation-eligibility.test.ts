import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCanonicalAnimeId } from "./domain/anime-identity.ts";
import type { RecommendationRequest } from "./domain/recommendation.ts";
import { filterRecommendationCandidates, type CandidateEligibilityFacts, type CandidateEligibilityRecord, type RecommendationEligibilityUserState } from "./recommendation-eligibility.ts";
const ids=[1,2,3,4,5,6,7,8].map(n=>createCanonicalAnimeId(`01JELIGIBILITY${String(n).padStart(3,"0")}`));
const now="2026-12-13T12:00:00.000Z";
const facts:CandidateEligibilityFacts={format:"TV",episodes:12,episodeDurationMinutes:24,totalRuntimeMinutes:null,releaseYear:2024,audioLanguages:["Japanese","English"],hasDub:true,contentTags:["Action","Fantasy"],availability:[{region:"ZA",providerId:"stream-a",status:"available",coverage:"provider",source:"verified-catalogue",verifiedAt:"2026-12-13T10:00:00.000Z",expiresAt:"2026-12-14T10:00:00.000Z"}]};
const candidate=(index:number,overrides:Partial<CandidateEligibilityFacts>={}):CandidateEligibilityRecord=>({canonicalId:ids[index],facts:{...facts,...overrides}});
const request=(hardConstraints:RecommendationRequest["hardConstraints"]):RecommendationRequest=>({task:"for_you",limit:10,requestId:"eligibility-test",requestedAt:now,hardConstraints});
const emptyState:RecommendationEligibilityUserState={blockedIds:[],hiddenIds:[],alreadySeenIds:[],inProgressIds:[],deferred:[]};
describe("recommendation eligibility filtering",()=>{
it("applies format, episode, runtime, year, language, dub and content-tag hard constraints",()=>{
const result=filterRecommendationCandidates({request:request({formats:["TV"],maxEpisodes:12,maxRuntimeMinutes:300,releaseYearFrom:2020,languages:["English"],dubRequired:true,excludedContentTags:["Horror"]}),candidates:[candidate(0),candidate(1,{episodes:24}),candidate(2,{audioLanguages:["Japanese"]}),candidate(3,{contentTags:["Horror"]}),candidate(4,{format:"MOVIE"}),candidate(5,{releaseYear:2018}),candidate(6,{hasDub:false})],userState:emptyState,now});
assert.equal(result.eligible.length,1);assert.equal(result.excluded.length,6);assert.equal(result.needsEvidence.length,0);
assert.ok(result.excluded.some(item=>item.reasons.includes("episode-limit-exceeded")));assert.ok(result.excluded.some(item=>item.reasons.includes("language-mismatch")));assert.ok(result.excluded.some(item=>item.reasons.includes("excluded-content-tag")));assert.ok(result.excluded.some(item=>item.reasons.includes("format-mismatch")));assert.ok(result.excluded.some(item=>item.reasons.includes("release-year-outside-range")));assert.ok(result.excluded.some(item=>item.reasons.includes("dub-required-but-unavailable")));
});
it("keeps missing constrained facts in needs-evidence, not as positive or negative matches",()=>{
const result=filterRecommendationCandidates({request:request({formats:["TV"],maxEpisodes:12}),candidates:[candidate(0,{format:null,episodes:null})],userState:emptyState,now});
assert.equal(result.needsEvidence.length,1);assert.deepEqual(result.needsEvidence[0].reasons,["format-unknown","episode-count-unknown"]);
});
it("does not exclude missing metadata when no corresponding hard constraint exists",()=>{
const result=filterRecommendationCandidates({request:request(undefined),candidates:[candidate(0,{format:null,episodes:null,audioLanguages:null,contentTags:null,availability:null})],userState:emptyState,now});
assert.equal(result.eligible.length,1);
});
it("suppresses blocked, hidden, seen, in-progress and actively deferred titles with distinct reasons",()=>{
const state:RecommendationEligibilityUserState={blockedIds:[ids[0]],hiddenIds:[ids[1]],alreadySeenIds:[ids[2]],inProgressIds:[ids[3]],deferred:[{canonicalId:ids[4],deferredUntil:"2026-12-14T00:00:00.000Z"}]};
const result=filterRecommendationCandidates({request:request(undefined),candidates:[0,1,2,3,4].map(i=>candidate(i)),userState:state,now});
assert.deepEqual(result.excluded.map(item=>item.reasons[0]),["explicitly-blocked","hidden","already-seen","already-in-progress","temporarily-deferred"]);
});
it("allows a not-now suppression to expire without converting it into dislike",()=>{
const state={...emptyState,deferred:[{canonicalId:ids[0],deferredUntil:"2026-12-13T11:59:59.000Z"}]};
const result=filterRecommendationCandidates({request:request(undefined),candidates:[candidate(0)],userState:state,now});
assert.equal(result.eligible.length,1);
});
it("requires fresh verified availability and does not mistake stale evidence for availability",()=>{
const constraint={region:"ZA",providerIds:["stream-a"],verifiedOnly:true as const};
const fresh=filterRecommendationCandidates({request:request({availability:constraint}),candidates:[candidate(0)],userState:emptyState,now});
assert.equal(fresh.eligible.length,1);
const stale=filterRecommendationCandidates({request:request({availability:constraint}),candidates:[candidate(1,{availability:[{...facts.availability![0],expiresAt:"2026-12-13T11:00:00.000Z"}]})],userState:emptyState,now});
assert.equal(stale.needsEvidence.length,1);assert.ok(stale.needsEvidence[0].reasons.includes("availability-not-verified"));
});
it("only declares a provider unavailable when every requested provider has fresh negative evidence",()=>{
const constraint={region:"ZA",providerIds:["stream-a","stream-b"],verifiedOnly:true as const};
const partial=[{region:"ZA",providerId:"stream-a",status:"unavailable" as const,coverage:"provider" as const,source:"verified-catalogue",verifiedAt:"2026-12-13T10:00:00.000Z",expiresAt:"2026-12-14T10:00:00.000Z"}];
const unknown=filterRecommendationCandidates({request:request({availability:constraint}),candidates:[candidate(0,{availability:partial})],userState:emptyState,now});
assert.equal(unknown.needsEvidence.length,1);
const all=[...partial,{...partial[0],providerId:"stream-b"}];
const unavailable=filterRecommendationCandidates({request:request({availability:constraint}),candidates:[candidate(1,{availability:all})],userState:emptyState,now});
assert.ok(unavailable.excluded[0].reasons.includes("availability-unavailable"));
});
it("rejects duplicate candidates and invalid hard-constraint ranges",()=>{
assert.throws(()=>filterRecommendationCandidates({request:request(undefined),candidates:[candidate(0),candidate(0)],userState:emptyState,now}),/unique/);
assert.throws(()=>filterRecommendationCandidates({request:request({releaseYearFrom:2030,releaseYearTo:2020}),candidates:[],userState:emptyState,now}),/inverted/);
});
it("does not infer total movie runtime from episode duration",()=>{
const movie=candidate(0,{format:"MOVIE",episodes:1,episodeDurationMinutes:110,totalRuntimeMinutes:null});
const unknown=filterRecommendationCandidates({request:request({maxRuntimeMinutes:120}),candidates:[movie],userState:emptyState,now});
assert.equal(unknown.needsEvidence.length,1);
assert.ok(unknown.needsEvidence[0].reasons.includes("runtime-unknown"));
const unknownFormat=filterRecommendationCandidates({request:request({maxRuntimeMinutes:300}),candidates:[candidate(2,{format:null,episodes:12,episodeDurationMinutes:24,totalRuntimeMinutes:null})],userState:emptyState,now});
assert.equal(unknownFormat.needsEvidence.length,1);
assert.ok(unknownFormat.needsEvidence[0].reasons.includes("runtime-unknown"));
const overflow=filterRecommendationCandidates({request:request({maxRuntimeMinutes:300}),candidates:[candidate(3,{format:"TV",episodes:2,episodeDurationMinutes:Number.MAX_VALUE,totalRuntimeMinutes:null})],userState:emptyState,now});
assert.equal(overflow.needsEvidence.length,1);
assert.ok(overflow.needsEvidence[0].reasons.includes("runtime-unknown"));
const verified=filterRecommendationCandidates({request:request({maxRuntimeMinutes:120}),candidates:[candidate(1,{format:"MOVIE",episodes:1,episodeDurationMinutes:110,totalRuntimeMinutes:110})],userState:emptyState,now});
assert.equal(verified.eligible.length,1);
});
});
