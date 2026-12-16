import type { CanonicalAnimeId } from "./domain/anime-identity.ts";
import type { AnimeFormat } from "./domain/recommendation.ts";
import type { CandidateReleaseStatus } from "./recommendation-eligibility.ts";
import { validateAniListBenchmarkSnapshot, type AniListBenchmarkSnapshot, type AniListBenchmarkItem } from "./anilist-benchmark-snapshot.ts";
import type { EligibilityFactField, SourceAttributedEligibilityRecord } from "./eligibility-metadata.ts";

const FORMATS = new Set<string>(["TV","TV_SHORT","MOVIE","SPECIAL","OVA","ONA","MUSIC","MANGA"]);
const RELEASE_STATUSES = new Set<string>(["FINISHED","RELEASING","NOT_YET_RELEASED","CANCELLED","HIATUS"]);
function canonicalTimestamp(value:string):boolean{return Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value;}
function factProvenance(item:AniListBenchmarkItem,sourceField:string,freshness:"current"|"stale"|"unknown"){
return{source:"anilist",sourceField,sourceRef:item.sourceUrl,observedAt:item.capturedAt,retrievedAt:item.capturedAt,freshness};
}
function mapItem(item:AniListBenchmarkItem,snapshot:AniListBenchmarkSnapshot,asOfTimestamp:string):SourceAttributedEligibilityRecord{
const freshness=asOfTimestamp===snapshot.capturedAt?"current":Date.parse(asOfTimestamp)<Date.parse(snapshot.capturedAt)?"unknown":"stale";
const releaseStatus=item.status!==null&&RELEASE_STATUSES.has(item.status)?item.status as CandidateReleaseStatus:null;
const format=item.format!==null&&FORMATS.has(item.format)?item.format as AnimeFormat:null;
const episodes=item.episodes!==null&&Number.isInteger(item.episodes)&&item.episodes>0?item.episodes:null;
const episodeDurationMinutes=format!=="MOVIE"&&item.episodeDurationMinutes!==null&&Number.isFinite(item.episodeDurationMinutes)&&item.episodeDurationMinutes>0?item.episodeDurationMinutes:null;
const totalRuntimeMinutes=null;
const releaseYear=item.releaseYear!==null&&Number.isInteger(item.releaseYear)&&item.releaseYear>=1900?item.releaseYear:null;
const contentTags=null;
const facts={
releaseStatus,format,episodes,episodeDurationMinutes,totalRuntimeMinutes,releaseYear,
audioLanguages:null,hasDub:null,contentTags,availability:null,
};
const provenance:Partial<Record<EligibilityFactField,ReturnType<typeof factProvenance>>>={};
if(releaseStatus!==null)provenance.releaseStatus=factProvenance(item,"Media.status",freshness);
if(format!==null)provenance.format=factProvenance(item,"Media.format",freshness);
if(episodes!==null)provenance.episodes=factProvenance(item,"Media.episodes",freshness);
if(episodeDurationMinutes!==null)provenance.episodeDurationMinutes=factProvenance(item,"Media.duration",freshness);
if(totalRuntimeMinutes!==null)provenance.totalRuntimeMinutes=factProvenance(item,"Media.duration (MOVIE runtime)",freshness);
if(releaseYear!==null)provenance.releaseYear=factProvenance(item,"Media.startDate.year",freshness);
if(contentTags!==null)provenance.contentTags=factProvenance(item,"Media.tags[].name",freshness);
return{schemaVersion:1,canonicalId:item.benchmarkEntityId,catalogueSnapshotId:snapshot.snapshotId,capturedAt:item.capturedAt,facts,provenance};
}
/**
 * Maps only fields actually supplied by the AniList snapshot. Audio language,
 * dub and streaming availability remain unknown; AniList catalogue metadata
 * does not prove those facts.
 */
export function createAniListEligibilityMetadata(snapshot:AniListBenchmarkSnapshot,asOfTimestamp:string):ReadonlyMap<CanonicalAnimeId,SourceAttributedEligibilityRecord>{
validateAniListBenchmarkSnapshot(snapshot);
if(!canonicalTimestamp(asOfTimestamp))throw new TypeError("AniList eligibility mapping requires a canonical as-of timestamp");
const records=new Map<CanonicalAnimeId,SourceAttributedEligibilityRecord>();
for(const item of snapshot.items){
if(records.has(item.benchmarkEntityId))throw new TypeError("AniList snapshot contains duplicate benchmark entity IDs");
records.set(item.benchmarkEntityId,mapItem(item,snapshot,asOfTimestamp));
}
return records;
}
