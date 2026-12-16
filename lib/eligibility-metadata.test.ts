import assert from "node:assert/strict";import{describe,it}from"node:test";
import{createCanonicalAnimeId}from"./domain/anime-identity.ts";
import{hydrateCandidateEligibilityMetadata,type SourceAttributedEligibilityRecord}from"./eligibility-metadata.ts";
import type{CandidateEligibilityFacts}from"./recommendation-eligibility.ts";
const a=createCanonicalAnimeId("01JMETADATA0001"),b=createCanonicalAnimeId("01JMETADATA0002"),now="2026-12-13T12:00:00.000Z",snapshotId="catalogue-snapshot-v1";
const freshnessPolicy={policyVersion:"test-freshness-v1",maxAgeMsByField:{format:86_400_000,episodes:30*86_400_000,episodeDurationMinutes:30*86_400_000,totalRuntimeMinutes:30*86_400_000,releaseYear:365*86_400_000,releaseStatus:30*86_400_000,audioLanguages:7*86_400_000,hasDub:7*86_400_000,contentTags:30*86_400_000,availability:86_400_000}};
const facts:CandidateEligibilityFacts={releaseStatus:"FINISHED",format:"TV",episodes:12,episodeDurationMinutes:24,totalRuntimeMinutes:null,releaseYear:2024,audioLanguages:["English"],hasDub:true,contentTags:["Action"],availability:null};
const provenance=(field:string,freshness:"current"|"stale"|"unknown"="current")=>({source:"anilist",sourceField:field,sourceRef:"anilist:1",observedAt:now,retrievedAt:now,freshness});
function record(id:typeof a,overrides:Partial<SourceAttributedEligibilityRecord>={}):SourceAttributedEligibilityRecord{return{schemaVersion:1,canonicalId:id,catalogueSnapshotId:snapshotId,capturedAt:now,facts,provenance:{releaseStatus:provenance("Media.status"),format:provenance("Media.format"),episodes:provenance("Media.episodes"),audioLanguages:provenance("audioLanguages","current")},...overrides};}
describe("eligibility metadata hydration",()=>{
it("retains current facts only when source and timestamp provenance exist",()=>{const r=hydrateCandidateEligibilityMetadata({candidateIds:[a],recordsById:new Map([[a,record(a)]]),catalogueSnapshotId:snapshotId,freshnessPolicy,now});assert.equal(r.factsById.get(a)?.format,"TV");assert.equal(r.factsById.get(a)?.episodes,12);assert.equal(r.factsById.get(a)?.hasDub,null);assert.equal(r.factsById.get(a)?.releaseStatus,"FINISHED");assert.equal(r.diagnostics.currentFieldCount,4);assert.equal(r.diagnostics.unknownFieldCount,6);});
it("downgrades stale and unknown fields to null",()=>{const item=record(a,{provenance:{format:provenance("Media.format","stale"),episodes:provenance("Media.episodes","unknown")}});const r=hydrateCandidateEligibilityMetadata({candidateIds:[a],recordsById:new Map([[a,item]]),catalogueSnapshotId:snapshotId,freshnessPolicy,now});assert.equal(r.factsById.get(a)?.format,null);assert.equal(r.factsById.get(a)?.episodes,null);assert.equal(r.diagnostics.staleFieldCount,1);assert.equal(r.diagnostics.unknownFieldCount,10);});
it("does not trust non-null facts without provenance",()=>{const r=hydrateCandidateEligibilityMetadata({candidateIds:[a],recordsById:new Map([[a,record(a,{provenance:{}})]]),catalogueSnapshotId:snapshotId,freshnessPolicy,now});assert.equal(r.factsById.get(a)?.format,null);assert.equal(r.diagnostics.missingProvenanceFieldCount,7);});
it("represents missing metadata records as unknown",()=>{const r=hydrateCandidateEligibilityMetadata({candidateIds:[a,b],recordsById:new Map([[a,record(a)]]),catalogueSnapshotId:snapshotId,freshnessPolicy,now});assert.equal(r.factsById.get(b)?.format,null);assert.equal(r.diagnostics.missingRecordCount,1);assert.equal(r.diagnostics.unknownFieldCount,16);});
it("rejects cross-snapshot records and future provenance",()=>{assert.throws(()=>hydrateCandidateEligibilityMetadata({candidateIds:[a],recordsById:new Map([[a,record(a,{catalogueSnapshotId:"other"})]]),catalogueSnapshotId:snapshotId,freshnessPolicy,now}),/different catalogue snapshot/);const future=record(a,{provenance:{format:{...provenance("Media.format"),observedAt:"2026-12-14T00:00:00.000Z"}}});assert.throws(()=>hydrateCandidateEligibilityMetadata({candidateIds:[a],recordsById:new Map([[a,future]]),catalogueSnapshotId:snapshotId,freshnessPolicy,now}),/future/);});
it("rejects duplicate IDs and invalid timestamps",()=>{assert.throws(()=>hydrateCandidateEligibilityMetadata({candidateIds:[a,a],recordsById:new Map(),catalogueSnapshotId:snapshotId,freshnessPolicy,now}),/unique/);assert.throws(()=>hydrateCandidateEligibilityMetadata({candidateIds:[],recordsById:new Map(),catalogueSnapshotId:snapshotId,freshnessPolicy,now:"bad"}),/canonical current timestamp/);});

it("rejects malformed fact values before they can reach eligibility filtering",()=>{
const malformedLanguages=record(a,{facts:{...facts,audioLanguages:"English" as unknown as readonly string[]}});
assert.throws(()=>hydrateCandidateEligibilityMetadata({candidateIds:[a],recordsById:new Map([[a,malformedLanguages]]),catalogueSnapshotId:snapshotId,freshnessPolicy,now}),/array of non-empty strings/);
const invalidFormat=record(a,{facts:{...facts,format:"UNKNOWN" as CandidateEligibilityFacts["format"]}});
assert.throws(()=>hydrateCandidateEligibilityMetadata({candidateIds:[a],recordsById:new Map([[a,invalidFormat]]),catalogueSnapshotId:snapshotId,freshnessPolicy,now}),/format is invalid/);
const negativeEpisodes=record(a,{facts:{...facts,episodes:-2}});
assert.throws(()=>hydrateCandidateEligibilityMetadata({candidateIds:[a],recordsById:new Map([[a,negativeEpisodes]]),catalogueSnapshotId:snapshotId,freshnessPolicy,now}),/positive integer/);
});
it("rejects provenance captured after the frozen catalogue timestamp",()=>{
const earlierCapture="2026-12-13T11:00:00.000Z";
const late=record(a,{
capturedAt:earlierCapture,
provenance:{format:{...provenance("Media.format"),observedAt:"2026-12-13T11:30:00.000Z",retrievedAt:"2026-12-13T11:30:00.000Z"}}
});
assert.throws(()=>hydrateCandidateEligibilityMetadata({candidateIds:[a],recordsById:new Map([[a,late]]),catalogueSnapshotId:snapshotId,freshnessPolicy,now}),/post-date its catalogue snapshot/);
});
it("rejects malformed availability evidence rather than passing malformed records downstream",()=>{
const malformed=record(a,{facts:{...facts,availability:[{region:"ZA"} as never]}});
assert.throws(()=>hydrateCandidateEligibilityMetadata({candidateIds:[a],recordsById:new Map([[a,malformed]]),catalogueSnapshotId:snapshotId,freshnessPolicy,now}),/availability evidence is malformed/);
});


it("downgrades facts whose retrieval age exceeds the field-specific policy",()=>{
const old="2026-12-10T12:00:00.000Z";
const item=record(a,{provenance:{
format:{...provenance("Media.format"),observedAt:old,retrievedAt:old},
episodes:provenance("Media.episodes")
}});
const r=hydrateCandidateEligibilityMetadata({
candidateIds:[a],recordsById:new Map([[a,item]]),catalogueSnapshotId:snapshotId,
freshnessPolicy,now
});
assert.equal(r.factsById.get(a)?.format,null);
assert.equal(r.factsById.get(a)?.episodes,12);
assert.equal(r.diagnostics.staleFieldCount,1);
assert.equal(r.diagnostics.freshnessPolicyVersion,"test-freshness-v1");
});
it("requires a complete versioned positive field-age policy",()=>{
assert.throws(()=>hydrateCandidateEligibilityMetadata({
candidateIds:[a],recordsById:new Map([[a,record(a)]]),catalogueSnapshotId:snapshotId,
freshnessPolicy:{policyVersion:"",maxAgeMsByField:freshnessPolicy.maxAgeMsByField},now
}),/version/);
assert.throws(()=>hydrateCandidateEligibilityMetadata({
candidateIds:[a],recordsById:new Map([[a,record(a)]]),catalogueSnapshotId:snapshotId,
freshnessPolicy:{policyVersion:"bad-policy",maxAgeMsByField:{...freshnessPolicy.maxAgeMsByField,format:0}},now
}),/positive finite/);
assert.throws(()=>hydrateCandidateEligibilityMetadata({
candidateIds:[a],recordsById:new Map([[a,record(a)]]),catalogueSnapshotId:snapshotId,
freshnessPolicy:{policyVersion:"bad-policy",maxAgeMsByField:{format:1000} as never},now
}),/exactly one maximum age/);
});


it("rejects observations that post-date their retrieval timestamp",()=>{
const invalid=record(a,{provenance:{
format:{
...provenance("Media.format"),
observedAt:"2026-12-13T11:30:00.000Z",
retrievedAt:"2026-12-13T11:00:00.000Z"
}
}});
assert.throws(()=>hydrateCandidateEligibilityMetadata({
candidateIds:[a],recordsById:new Map([[a,invalid]]),catalogueSnapshotId:snapshotId,
freshnessPolicy,now
}),/observation cannot post-date its retrieval/);
});

});
