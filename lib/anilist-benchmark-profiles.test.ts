import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createAniListBenchmarkSnapshot, type AniListBenchmarkMedia } from "./anilist-benchmark-snapshot.ts";
import { DEFAULT_LOCAL_INDEX_POLICY, LocalAnimeIndex } from "./local-anime-index.ts";
import { summariseCandidateFeatures } from "./preference-matching.ts";
import { buildAniListBenchmarkItemProfiles } from "./anilist-benchmark-profiles.ts";

const capturedAt = "2026-12-13T12:00:00.000Z";
function media(id:number, overrides:Partial<AniListBenchmarkMedia> = {}):AniListBenchmarkMedia {
  return {
    id, idMal:null,
    title:{userPreferred:`Title ${id}`,english:`Title ${id}`,romaji:`Title ${id}`,native:null},
    format:"TV",status:"FINISHED",season:"SPRING",seasonYear:2024,startDate:{year:2024},
    episodes:12,duration:24,genres:["Action","Sci-Fi","Fantasy","Adventure","Comedy"],
    averageScore:80,popularity:1000,favourites:50,isAdult:false,
    tags:[
      {id:10,name:"Found Family",category:"Theme",rank:90,isGeneralSpoiler:false,isMediaSpoiler:false,isAdult:false},
      {id:11,name:"Coming of Age",category:"Theme",rank:80,isGeneralSpoiler:false,isMediaSpoiler:false,isAdult:false},
      {id:12,name:"Hidden Spoiler",category:"Theme",rank:70,isGeneralSpoiler:true,isMediaSpoiler:false,isAdult:false},
      {id:13,name:"Adult Theme",category:"Theme",rank:60,isGeneralSpoiler:false,isMediaSpoiler:false,isAdult:true},
      {id:14,name:"Fast-Paced",category:"Technical",rank:55,isGeneralSpoiler:false,isMediaSpoiler:false,isAdult:false},
      {id:15,name:"Rivalry",category:"Theme",rank:17,isGeneralSpoiler:false,isMediaSpoiler:false,isAdult:false},
      {id:16,name:"Tragedy",category:"Theme",rank:90,isGeneralSpoiler:false,isMediaSpoiler:false,isAdult:false},
      {id:17,name:"Iyashikei",category:"Theme",rank:80,isGeneralSpoiler:false,isMediaSpoiler:false,isAdult:false},
      {id:18,name:"Rehabilitation",category:"Theme",rank:75,isGeneralSpoiler:false,isMediaSpoiler:false,isAdult:false},
      {id:23,name:"Character Development",category:"Theme",rank:85,isGeneralSpoiler:false,isMediaSpoiler:false,isAdult:false},
      {id:24,name:"Training",category:"Theme",rank:80,isGeneralSpoiler:false,isMediaSpoiler:false,isAdult:false},
      {id:25,name:"Adventuring Party",category:"Theme",rank:90,isGeneralSpoiler:false,isMediaSpoiler:false,isAdult:false},
      {id:26,name:"Grimdark",category:"Theme",rank:65,isGeneralSpoiler:false,isMediaSpoiler:false,isAdult:false},
      {id:27,name:"Urban Fantasy",category:"Setting",rank:90,isGeneralSpoiler:false,isMediaSpoiler:false,isAdult:false},
      {id:28,name:"Quest",category:"Theme",rank:88,isGeneralSpoiler:false,isMediaSpoiler:false,isAdult:false},
      {id:29,name:"Slapstick",category:"Theme",rank:86,isGeneralSpoiler:false,isMediaSpoiler:false,isAdult:false},
      {id:30,name:"Body Horror",category:"Theme",rank:45,isGeneralSpoiler:false,isMediaSpoiler:false,isAdult:false},
      {id:31,name:"Teamwork",category:"Theme",rank:76,isGeneralSpoiler:false,isMediaSpoiler:false,isAdult:false},
      {id:32,name:"Ensemble Cast",category:"Cast",rank:94,isGeneralSpoiler:false,isMediaSpoiler:false,isAdult:false},
    ],
    relations:{edges:[{relationType:"SEQUEL",node:{id:3}}]},
    siteUrl:`https://anilist.co/anime/${id}`,updatedAt:1,
    ...overrides,
  };
}
function snapshot(records:readonly AniListBenchmarkMedia[]) {
  return createAniListBenchmarkSnapshot({
    capturedAt,pagesPerSliceLimit:10,
    slices:[{id:"popular",sort:"POPULARITY_DESC",perPage:50,pagesRequested:1,pagesFetched:1,hasNextPage:false,records}],
  });
}
describe("AniList benchmark profile builder",()=>{
  it("builds benchmark-only profiles with conservative feature evidence and relationships",()=>{
    const frozen=snapshot([
      media(1),
      media(3,{genres:["Romance"],tags:[],relations:{edges:[]}}),
    ]);
    const profiles=buildAniListBenchmarkItemProfiles(frozen);
    const first=profiles[0];
    const second=profiles[1];
    assert.equal(first.canonicalId,frozen.items[0].benchmarkEntityId);

    assert.ok(first.features.some(item=>item.feature==="action-intensity" && item.source==="structured-metadata"));
    const foundFamily = first.features.find(item=>item.feature==="found-family")!;
    assert.equal(foundFamily.source,"provider-tag");
    assert.equal(foundFamily.value.kind,"scaled");
    if (foundFamily.value.kind === "scaled") assert.equal(foundFamily.value.value,0.9);
    const lowRankRivalry = first.features.find(item=>item.feature==="rivalry")!;
    assert.equal(lowRankRivalry.value.kind,"scaled");
    if (lowRankRivalry.value.kind === "scaled") assert.equal(lowRankRivalry.value.value,0.17);
    assert.ok(first.features.some(item=>item.feature==="character-focus"));
    assert.ok(first.features.some(item=>item.feature==="character-growth"));
    assert.ok(first.features.some(item=>item.feature==="world-building"));
    assert.ok(first.features.some(item=>item.feature==="fantasy-setting"));
    assert.ok(first.features.some(item=>item.feature==="adventure-structure"));
    assert.ok(first.features.some(item=>item.feature==="humour-prominence"));
    assert.ok(first.features.some(item=>item.feature==="grimness-prominence"));
    assert.ok(first.features.some(item=>item.feature==="fantasy-setting" && item.sourceRef.includes(":27:")));
    assert.ok(first.features.some(item=>item.feature==="adventure-structure" && item.sourceRef.includes(":28:")));
    assert.ok(first.features.some(item=>item.feature==="humour-prominence" && item.sourceRef.includes(":29:")));
    assert.ok(first.features.some(item=>item.feature==="grimness-prominence" && item.sourceRef.includes(":30:")));
    assert.ok(first.features.some(item=>item.feature==="adventure-structure"));
    assert.ok(first.features.some(item=>item.feature==="humour-prominence"));
    assert.ok(first.features.some(item=>item.feature==="party-dynamics"));
    assert.ok(first.features.some(item=>item.feature==="skill-progression"));
    assert.ok(first.features.some(item=>item.feature==="grimness-prominence"));
    assert.ok(first.features.some(item=>item.feature==="melancholy"));
    assert.ok(first.features.some(item=>item.feature==="warmth"));
    assert.ok(first.features.some(item=>item.feature==="hope"));

    assert.ok(first.features.some(item=>item.feature==="pacing" && item.value.kind==="scaled" && Math.abs(item.value.value-0.44)<1e-9));
    assert.equal(first.features.some(item=>item.sourceRef.includes(":12:") || item.sourceRef.includes(":13:")),false);
    assert.equal(first.facts.some(item=>item.field==="popularity" || item.field==="averageScore"),false);
    const lexicalTags = String(first.facts.find(item=>item.field==="tags")?.value ?? "");
    assert.equal(lexicalTags.includes("Hidden Spoiler"),false);
    assert.equal(lexicalTags.includes("Adult Theme"),false);
    assert.equal(lexicalTags.includes("Rivalry"),false);
    assert.equal(first.relationships.length,1);
    assert.equal(first.relationships[0].target,second.canonicalId);
    assert.equal(first.relationships[0].relation,"sequel");

    const index=new LocalAnimeIndex(profiles);
    assert.equal(index.searchLexical(["found","family"],10)[0].canonicalId,first.canonicalId);
    assert.equal(index.searchByFeatureTargets([
      {feature:"found-family",direction:"prefer",importance:"strong"},
    ],10)[0].canonicalId,first.canonicalId);
    assert.equal(index.searchRelated([first.canonicalId], undefined, 10)[0].canonicalId,second.canonicalId);
  });

  it("keeps synopsis-rule evidence in shadow and out of matching and retrieval",()=>{
    const candidate = media(88,{
      genres:[],
      tags:[],
      description:"A party of adventurers sets out on a quest to find a relic. The hero trains to master new skills.",
    });
    const [profile]=buildAniListBenchmarkItemProfiles(snapshot([candidate]));
    const shadow = profile.features.filter(item=>item.source==="synopsis-rule");
    assert.deepEqual(shadow.map(item=>item.feature).sort(),[
      "adventure-structure","party-dynamics","skill-progression",
    ]);
    assert.ok(shadow.every(item=>item.evidenceSpan && item.evidenceSpan.length>0));
    assert.equal(summariseCandidateFeatures(profile).size,0);

    const index = new LocalAnimeIndex([profile],{
      ...DEFAULT_LOCAL_INDEX_POLICY,
      minimumFeatureConfidence:0,
      minimumFeatureCoverage:0,
    });
    assert.deepEqual(index.searchByFeatureTargets([
      {feature:"party-dynamics",direction:"prefer",importance:"strong"},
      {feature:"adventure-structure",direction:"prefer",importance:"strong"},
      {feature:"skill-progression",direction:"prefer",importance:"strong"},
    ],10),[]);
  });

  it("does not treat generic fantasy, adventure or comedy genres as proof of narrative features",()=>{
    const generic = media(4,{genres:["Fantasy","Adventure","Comedy"],tags:[]});
    const [profile]=buildAniListBenchmarkItemProfiles(snapshot([generic]));
    assert.equal(profile.features.some(item=>["fantasy-setting","adventure-structure","humour-prominence"].includes(item.feature)),false);
    assert.ok(profile.features.some(item=>item.feature==="humour"));
  });

  it("does not treat a generic ensemble-cast tag as proof of party dynamics",()=>{
    const ensemble = media(5,{genres:[],tags:[{id:99,name:"Ensemble Cast",category:"Cast",rank:90,isGeneralSpoiler:false,isMediaSpoiler:false,isAdult:false}]});
    const [profile]=buildAniListBenchmarkItemProfiles(snapshot([ensemble]));
    assert.ok(profile.features.some(item=>item.feature==="ensemble-focus"));
    assert.equal(profile.features.some(item=>item.feature==="party-dynamics"),false);
  });

  it("does not confuse found family or travel with adventuring-party or quest structure",()=>{
    const tags = [
      {id:1277,name:"Found Family",category:"Theme",rank:99,isGeneralSpoiler:false,isMediaSpoiler:false,isAdult:false},
      {id:1310,name:"Travel",category:"Theme",rank:100,isGeneralSpoiler:false,isMediaSpoiler:false,isAdult:false},
      {id:1500,name:"Adventuring Party",category:"Theme",rank:90,isGeneralSpoiler:false,isMediaSpoiler:false,isAdult:false},
      {id:1501,name:"Quest",category:"Theme",rank:85,isGeneralSpoiler:false,isMediaSpoiler:false,isAdult:false},
    ];
    const [profile]=buildAniListBenchmarkItemProfiles(snapshot([media(8,{genres:[],tags})]));
    assert.ok(profile.features.some(item=>item.feature==="found-family" && item.sourceRef.includes(":1277:")));
    assert.equal(profile.features.some(item=>item.feature==="party-dynamics" && item.sourceRef.includes(":1277:")),false);
    assert.equal(profile.features.some(item=>item.feature==="adventure-structure" && item.sourceRef.includes(":1310:")),false);
    assert.ok(profile.features.some(item=>item.feature==="party-dynamics" && item.sourceRef.includes(":1500:")));
    assert.ok(profile.features.some(item=>item.feature==="adventure-structure" && item.sourceRef.includes(":1501:")));
  });

  it("maps explicit grimness and low-grimness tags as directionally distinct evidence",()=>{
    const tags = [
      {id:40,name:"Gore",category:"Theme",rank:90,isGeneralSpoiler:false,isMediaSpoiler:false,isAdult:false},
      {id:41,name:"Tragedy",category:"Theme",rank:80,isGeneralSpoiler:false,isMediaSpoiler:false,isAdult:false},
      {id:42,name:"Iyashikei",category:"Theme",rank:85,isGeneralSpoiler:false,isMediaSpoiler:false,isAdult:false},
      {id:43,name:"Wholesome",category:"Theme",rank:75,isGeneralSpoiler:false,isMediaSpoiler:false,isAdult:false},
      {id:44,name:"War",category:"Theme",rank:70,isGeneralSpoiler:false,isMediaSpoiler:false,isAdult:false},
    ];
    const [profile]=buildAniListBenchmarkItemProfiles(snapshot([media(7,{genres:[],tags})]));
    const grimness = profile.features.filter(item=>item.feature==="grimness-prominence");
    assert.equal(grimness.length,5);
    assert.ok(grimness.some(item=>item.sourceRef.includes(":40:") && item.value.kind==="scaled" && item.value.value===0.9));
    assert.ok(grimness.some(item=>item.sourceRef.includes(":41:") && item.value.kind==="scaled" && item.value.value===0.8));
    assert.ok(grimness.some(item=>item.sourceRef.includes(":42:") && item.value.kind==="scaled" && item.value.value===0));
    assert.ok(grimness.some(item=>item.sourceRef.includes(":43:") && item.value.kind==="scaled" && item.value.value===0));
    assert.ok(grimness.some(item=>item.sourceRef.includes(":44:") && item.value.kind==="scaled" && item.value.value===0.7));
  });

  it("excludes tags when safety flags or relevance rank are unknown",()=>{
    const unknownSafetyTags = [
      {id:19,name:"Found Family",category:"Theme",rank:95,isGeneralSpoiler:false,isMediaSpoiler:false,isAdult:null},
      {id:20,name:"Coming of Age",category:"Theme",rank:95,isGeneralSpoiler:null,isMediaSpoiler:false,isAdult:false},
      {id:21,name:"Rivalry",category:"Theme",rank:95,isGeneralSpoiler:false,isMediaSpoiler:null,isAdult:false},
      {id:22,name:"Tragedy",category:"Theme",rank:null,isGeneralSpoiler:false,isMediaSpoiler:false,isAdult:false},
    ];
    const frozen=snapshot([media(1,{genres:[],tags:unknownSafetyTags})]);
    const [profile]=buildAniListBenchmarkItemProfiles(frozen);
    assert.equal(profile.features.length,0);
    assert.equal(profile.facts.some(item=>item.field==="tags"),false);
  });

  it("does not infer features from missing tags or genres",()=>{
    const frozen=snapshot([media(1,{genres:null,tags:null,relations:{edges:[]}})]);
    const [profile]=buildAniListBenchmarkItemProfiles(frozen);
    assert.equal(profile.features.length,0);
    assert.equal(profile.facts.some(item=>item.field==="genres" || item.field==="tags"),false);
  });

  it("fails closed when the supplied snapshot is corrupted",()=>{
    const frozen=snapshot([media(1)]);
    const corrupted={...frozen,items:[{...frozen.items[0],popularity:99999}]} as typeof frozen;
    assert.throws(()=>buildAniListBenchmarkItemProfiles(corrupted),/Snapshot ID does not match/);
  });
});
