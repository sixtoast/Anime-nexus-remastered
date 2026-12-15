import type { CanonicalAnimeId } from "./domain/anime-identity.ts";
import type { RecommendationRequest } from "./domain/recommendation.ts";
import type { RecommendationBenchmarkQuery } from "./recommendation-benchmark-annotations.ts";
import {
  validateAniListBenchmarkSnapshot,
  type AniListBenchmarkSnapshot,
} from "./anilist-benchmark-snapshot.ts";
import type { CandidateRetrievalPolicy } from "./recommendation-retrieval.ts";
import type {
  OfflineBenchmarkPreferenceEvidence,
  OfflineRecommendationBenchmarkInput,
  OfflineRecommendationBenchmarkQuery,
} from "./offline-recommendation-benchmark.ts";

export interface OfflineBenchmarkQueryTemplate {
  readonly query: Omit<RecommendationBenchmarkQuery,"asOfDate"|"anchorEntityIds"> & {
    readonly anchorEntityIds?: readonly CanonicalAnimeId[];
    readonly anchorProviderIds?: readonly (string | number)[];
  };
  readonly request: Omit<RecommendationRequest,"requestedAt"|"anchorIds"> & {
    readonly anchorIds?: readonly CanonicalAnimeId[];
    readonly anchorProviderIds?: readonly (string | number)[];
  };
  readonly lexicalTerms?: readonly string[];
  readonly preferenceEvidence?: readonly (
    Omit<OfflineBenchmarkPreferenceEvidence,"occurredAt"> & {
      readonly occurredAt?: string;
      readonly ageDays?: number;
    }
  )[];
  readonly editorialControlIds?: readonly CanonicalAnimeId[];
  readonly editorialControlProviderIds?: readonly (string | number)[];
}

export interface OfflineBenchmarkQuerySuiteTemplate {
  readonly schemaVersion: 1;
  readonly benchmarkId: string;
  readonly randomSeed: string;
  readonly randomControlCount: number;
  readonly baselinePopularCount?: number;
  readonly policy?: CandidateRetrievalPolicy;
  readonly queries: readonly OfflineBenchmarkQueryTemplate[];
}

export interface PreparedOfflineBenchmarkRunFile extends Omit<OfflineRecommendationBenchmarkInput,"snapshot"> {
  readonly schemaVersion: 1;
  readonly snapshotPath: string;
  readonly catalogueSnapshotId: string;
}

/** Verify that the frozen snapshot loaded at execution is the exact snapshot bound during preparation. */
export function assertPreparedRunSnapshotIdentity(
  expectedSnapshotId: string,
  snapshot: AniListBenchmarkSnapshot,
): void {
  validateAniListBenchmarkSnapshot(snapshot);
  if (!expectedSnapshotId || expectedSnapshotId !== snapshot.snapshotId) {
    throw new TypeError("Prepared benchmark run catalogueSnapshotId does not match the loaded frozen snapshot");
  }
}

function assertCanonicalTimestamp(value:string,label:string):void {
  if (!Number.isFinite(Date.parse(value)) || new Date(value).toISOString()!==value) {
    throw new TypeError(`${label} must be a canonical ISO timestamp`);
  }
}

function assertSnapshotIds(
  snapshot:AniListBenchmarkSnapshot,
  canonicalIds:readonly CanonicalAnimeId[]|undefined,
  providerIds:readonly (string|number)[]|undefined,
  label:string,
):readonly CanonicalAnimeId[] {
  if (canonicalIds!==undefined && providerIds!==undefined) {
    throw new TypeError(`${label} must use benchmark IDs or provider IDs, not both`);
  }
  const catalogueIds=new Set(snapshot.items.map(item=>item.benchmarkEntityId));
  if (providerIds===undefined) {
    const ids=canonicalIds??[];
    if (ids.some(id=>!catalogueIds.has(id))) {
      throw new TypeError(`${label} contains an ID absent from the frozen snapshot`);
    }
    return ids;
  }
  const byProviderId=new Map(snapshot.items.map(item=>[item.providerIdentifier.id,item.benchmarkEntityId]));
  return providerIds.map(providerId=>{
    const key=String(providerId).trim();
    if (!/^[1-9][0-9]*$/.test(key)) throw new TypeError(`${label} contains an invalid AniList provider ID`);
    const id=byProviderId.get(key);
    if (!id) throw new TypeError(`${label} provider ID ${key} is absent from the frozen snapshot`);
    return id;
  });
}

function sameIds(left:readonly CanonicalAnimeId[],right:readonly CanonicalAnimeId[]):boolean {
  if (left.length!==right.length) return false;
  const a=[...left].sort((x,y)=>x.localeCompare(y));
  const b=[...right].sort((x,y)=>x.localeCompare(y));
  return a.every((id,index)=>id===b[index]);
}

function compilePreferenceEvidence(
  snapshot:AniListBenchmarkSnapshot,
  events:OfflineBenchmarkQueryTemplate["preferenceEvidence"],
  requestAt:string,
):OfflineBenchmarkPreferenceEvidence[]|undefined {
  if (events===undefined) return undefined;
  if (!events.length) throw new TypeError("preferenceEvidence must contain at least one event");
  const catalogueIds=new Set(snapshot.items.map(item=>item.benchmarkEntityId));
  const byProviderId=new Map(snapshot.items.map(item=>[item.providerIdentifier.id,item.benchmarkEntityId]));
  const requestAtMs=Date.parse(requestAt);
  return events.map((event,index)=>{
    if (event.itemId!==undefined && event.itemProviderId!==undefined) {
      throw new TypeError(`Preference event ${index} must use a benchmark ID or provider ID, not both`);
    }
    if (event.ageDays!==undefined && event.occurredAt!==undefined) {
      throw new TypeError(`Preference event ${index} cannot specify both ageDays and occurredAt`);
    }
    let itemId=event.itemId;
    if (event.itemProviderId!==undefined) {
      const key=String(event.itemProviderId).trim();
      if (!/^[1-9][0-9]*$/.test(key)) throw new TypeError(`Preference event ${index} has an invalid AniList provider ID`);
      itemId=byProviderId.get(key);
      if (!itemId) throw new TypeError(`Preference event provider ID ${key} is absent from the frozen snapshot`);
    }
    if (!itemId || !catalogueIds.has(itemId)) {
      throw new TypeError(`Preference event ${index} item is absent from the frozen snapshot`);
    }
    const ageDays=event.ageDays??0;
    if (!Number.isInteger(ageDays)||ageDays<0||ageDays>3650) {
      throw new RangeError(`Preference event ${index} ageDays must be an integer from 0 to 3650`);
    }
    const occurredAt=event.occurredAt??new Date(requestAtMs-ageDays*86_400_000).toISOString();
    assertCanonicalTimestamp(occurredAt,`Preference event ${index} occurredAt`);
    if (Date.parse(occurredAt)>requestAtMs) {
      throw new TypeError(`Preference event ${index} cannot occur after the request time`);
    }
    const {
      ageDays:_ageDays,
      itemProviderId:_itemProviderId,
      itemId:_sourceItemId,
      occurredAt:_sourceOccurredAt,
      ...fields
    }=event;
    return {...fields,itemId,occurredAt};
  });
}

/**
 * Compiles a reusable query-suite template into a timestamped run file for one
 * frozen catalogue snapshot. Provider IDs are resolved here, before retrieval.
 */
export function compileOfflineBenchmarkRunFile(input:{
  readonly suite:OfflineBenchmarkQuerySuiteTemplate;
  readonly snapshot:AniListBenchmarkSnapshot;
  readonly snapshotPath:string;
  readonly createdAt:string;
}):PreparedOfflineBenchmarkRunFile {
  validateAniListBenchmarkSnapshot(input.snapshot);
  assertCanonicalTimestamp(input.createdAt,"createdAt");
  if (Date.parse(input.createdAt)<Date.parse(input.snapshot.capturedAt)) {
    throw new TypeError("Benchmark creation cannot precede snapshot capture");
  }
  if (!input.snapshotPath.trim()) throw new TypeError("snapshotPath must be non-empty");
  const suite=input.suite;
  if (suite.schemaVersion!==1) throw new TypeError("Unsupported query suite schema version");
  if (!suite.benchmarkId.trim()||!suite.randomSeed.trim()) {
    throw new TypeError("benchmarkId and randomSeed must be non-empty");
  }
  if (!suite.queries.length) throw new TypeError("Query suite must contain at least one query");

  const seenQueryIds=new Set<string>();
  const seenRequestIds=new Set<string>();
  const queries:OfflineRecommendationBenchmarkQuery[]=suite.queries.map(template=>{
    const {anchorEntityIds:_queryIds,anchorProviderIds:_queryProviderIds,...queryFields}=template.query;
    const {anchorIds:_requestIds,anchorProviderIds:_requestProviderIds,...requestFields}=template.request;
    const queryAnchorIds=assertSnapshotIds(
      input.snapshot,template.query.anchorEntityIds,template.query.anchorProviderIds,
      `Query anchors for ${template.query.queryId}`,
    );
    const requestAnchorIds=assertSnapshotIds(
      input.snapshot,template.request.anchorIds,template.request.anchorProviderIds,
      `Request anchors for ${template.query.queryId}`,
    );
    if (!sameIds(queryAnchorIds,requestAnchorIds)) {
      throw new TypeError(`Query and request anchors do not match for ${template.query.queryId}`);
    }
    if (template.query.task!==template.request.task) {
      throw new TypeError(`Task mismatch for query ${template.query.queryId}`);
    }
    if (!template.query.queryId.trim()||seenQueryIds.has(template.query.queryId)) {
      throw new TypeError("Query IDs must be unique and non-empty");
    }
    if (!template.request.requestId.trim()||seenRequestIds.has(template.request.requestId)) {
      throw new TypeError("Request IDs must be unique and non-empty");
    }
    seenQueryIds.add(template.query.queryId);
    seenRequestIds.add(template.request.requestId);

    const editorialControlIds=assertSnapshotIds(
      input.snapshot,
      template.editorialControlIds,
      template.editorialControlProviderIds,
      `Editorial controls for ${template.query.queryId}`,
    );
    const preferenceEvidence=compilePreferenceEvidence(
      input.snapshot,
      template.preferenceEvidence,
      input.snapshot.capturedAt,
    );
    const query:RecommendationBenchmarkQuery={
      ...queryFields,
      asOfDate:input.snapshot.asOfDate,
      anchorEntityIds:queryAnchorIds,
    };
    const request:RecommendationRequest={
      ...requestFields,
      requestedAt:input.snapshot.capturedAt,
      anchorIds:requestAnchorIds,
    };
    return {
      query,
      request,
      lexicalTerms:template.lexicalTerms,
      preferenceEvidence,
      editorialControlIds,
    };
  });

  return {
    schemaVersion:1,
    benchmarkId:suite.benchmarkId,
    createdAt:input.createdAt,
    snapshotPath:input.snapshotPath,
    catalogueSnapshotId:input.snapshot.snapshotId,
    randomSeed:suite.randomSeed,
    randomControlCount:suite.randomControlCount,
    baselinePopularCount:suite.baselinePopularCount,
    policy:suite.policy,
    queries,
  };
}
