import type { CanonicalAnimeId } from "./domain/anime-identity.ts";
import type { CandidateEligibilityFacts } from "./recommendation-eligibility.ts";
export type EligibilityFactField=keyof CandidateEligibilityFacts;
export interface EligibilityFactProvenance{readonly source:string;readonly sourceField:string;readonly sourceRef:string;readonly observedAt:string;readonly retrievedAt:string;readonly freshness:"current"|"stale"|"unknown";}
export interface SourceAttributedEligibilityRecord{readonly schemaVersion:1;readonly canonicalId:CanonicalAnimeId;readonly catalogueSnapshotId:string;readonly capturedAt:string;readonly facts:CandidateEligibilityFacts;readonly provenance:Partial<Record<EligibilityFactField,EligibilityFactProvenance>>;}
export interface EligibilityMetadataHydrationResult{readonly factsById:ReadonlyMap<CanonicalAnimeId,CandidateEligibilityFacts>;readonly diagnostics:{readonly requestedCandidateCount:number;readonly metadataRecordCount:number;readonly missingRecordCount:number;readonly currentFieldCount:number;readonly staleFieldCount:number;readonly unknownFieldCount:number;readonly missingProvenanceFieldCount:number;};}
const FIELDS:readonly EligibilityFactField[]=["format","episodes","episodeDurationMinutes","totalRuntimeMinutes","releaseYear","audioLanguages","hasDub","contentTags","availability"];
const EMPTY:CandidateEligibilityFacts={format:null,episodes:null,episodeDurationMinutes:null,totalRuntimeMinutes:null,releaseYear:null,audioLanguages:null,hasDub:null,contentTags:null,availability:null};
const canonicalTime=(value:string)=>Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value;
function validateProvenance(value:EligibilityFactProvenance,now:string):void{
if(!value.source.trim()||!value.sourceField.trim()||!value.sourceRef.trim())throw new TypeError("Eligibility provenance requires source, sourceField and sourceRef");\nif(!["current","stale","unknown"].includes(value.freshness))throw new TypeError("Eligibility provenance freshness value is invalid");
if(!canonicalTime(value.observedAt)||!canonicalTime(value.retrievedAt))throw new TypeError("Eligibility provenance timestamps must be canonical ISO timestamps");
if(Date.parse(value.observedAt)>Date.parse(now)||Date.parse(value.retrievedAt)>Date.parse(now))throw new TypeError("Eligibility provenance cannot be observed or retrieved in the future");
}
/** Non-null facts without provenance and stale/unknown facts are downgraded to null. */
export function hydrateCandidateEligibilityMetadata(input:{readonly candidateIds:readonly CanonicalAnimeId[];readonly recordsById:ReadonlyMap<CanonicalAnimeId,SourceAttributedEligibilityRecord>;readonly catalogueSnapshotId:string;readonly now:string;}):EligibilityMetadataHydrationResult{
if(!input.catalogueSnapshotId.trim())throw new TypeError("A catalogue snapshot ID is required");
if(!canonicalTime(input.now))throw new TypeError("Eligibility hydration requires a canonical current timestamp");
if(new Set(input.candidateIds).size!==input.candidateIds.length)throw new TypeError("Candidate IDs must be unique during metadata hydration");
const factsById=new Map<CanonicalAnimeId,CandidateEligibilityFacts>();
let metadataRecordCount=0,missingRecordCount=0,currentFieldCount=0,staleFieldCount=0,unknownFieldCount=0,missingProvenanceFieldCount=0;
for(const id of input.candidateIds){
const record=input.recordsById.get(id);
if(!record){factsById.set(id,EMPTY);missingRecordCount++;unknownFieldCount+=FIELDS.length;continue;}
metadataRecordCount++;
if(record.schemaVersion!==1||record.canonicalId!==id)throw new TypeError("Eligibility metadata record identity or schema is invalid");
if(record.catalogueSnapshotId!==input.catalogueSnapshotId)throw new TypeError("Eligibility metadata belongs to a different catalogue snapshot");
if(!canonicalTime(record.capturedAt)||Date.parse(record.capturedAt)>Date.parse(input.now))throw new TypeError("Eligibility metadata capture timestamp is invalid or in the future");
const hydrated={...EMPTY} as CandidateEligibilityFacts;
for(const field of FIELDS){
const value=record.facts[field];
if(value===null||value===undefined){unknownFieldCount++;continue;}
const provenance=record.provenance[field];
if(!provenance){missingProvenanceFieldCount++;unknownFieldCount++;continue;}
validateProvenance(provenance,input.now);
if(provenance.freshness==="stale"){staleFieldCount++;unknownFieldCount++;continue;}
if(provenance.freshness==="unknown"){unknownFieldCount++;continue;}
(hydrated as unknown as Record<EligibilityFactField,unknown>)[field]=value;currentFieldCount++;
}
factsById.set(id,hydrated);
}
return{factsById,diagnostics:{requestedCandidateCount:input.candidateIds.length,metadataRecordCount,missingRecordCount,currentFieldCount,staleFieldCount,unknownFieldCount,missingProvenanceFieldCount}};
}
