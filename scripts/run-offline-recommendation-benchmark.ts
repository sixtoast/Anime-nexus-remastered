import { access, readFile, mkdir, writeFile, realpath, chmod } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import type { AniListBenchmarkSnapshot } from "../lib/anilist-benchmark-snapshot.ts";
import {
  assertPreparedRunSnapshotIdentity,
  type PreparedOfflineBenchmarkRunFile,
} from "../lib/offline-benchmark-query-suite.ts";
import { runOfflineRecommendationBenchmark } from "../lib/offline-recommendation-benchmark.ts";
import { FANTASY_PROGRESSION_DIAGNOSTIC_SERVICE_CONFIGURATION as fantasyDiagnosticPolicies } from "../lib/fantasy-progression-diagnostic-policy.ts";
import { createFantasyProgressionDiagnosticReport } from "../lib/fantasy-progression-diagnostic-report.ts";

type OfflineBenchmarkRunFile = PreparedOfflineBenchmarkRunFile;

function safeSegment(value:string,label:string):string {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(value) || value==="." || value==="..") {
    throw new TypeError(`${label} must be a safe path segment`);
  }
  return value;
}

function assertWithin(root:string,candidate:string,label:string):void {
  const rel=relative(root,candidate);
  if (!rel || rel.startsWith("..") || isAbsolute(rel)) {
    throw new TypeError(`${label} must remain inside the approved directory`);
  }
}

async function pathExists(path:string):Promise<boolean> {
  try { await access(path); return true; }
  catch (error) {
    if (typeof error==="object" && error!==null && "code" in error && error.code==="ENOENT") return false;
    throw error;
  }
}

async function writeJson(path:string,value:unknown):Promise<void> {
  await writeFile(path,`${JSON.stringify(value,null,2)}\n`,{encoding:"utf8",flag:"wx",mode:0o600});
}

async function main():Promise<void> {
  const args=process.argv.slice(2);
  if ((args.length!==2 && args.length!==4) || args[0]!=="--input" ||
      (args.length===4 && args[2]!=="--diagnostic")) {
    throw new TypeError("Usage: npm run benchmark:run:offline -- --input <run-file.json> [--diagnostic fantasy-progression]");
  }
  const diagnosticProfile=args.length===4 ? args[3] : undefined;
  if (diagnosticProfile!==undefined && diagnosticProfile!=="fantasy-progression") {
    throw new TypeError("Unsupported diagnostic profile; supported profile: fantasy-progression");
  }
  const cwd=process.cwd();
  const inputPath=resolve(cwd,args[1]);
  const input=JSON.parse(await readFile(inputPath,"utf8")) as OfflineBenchmarkRunFile;
  if (input.schemaVersion!==1 || typeof input.snapshotPath!=="string") {
    throw new TypeError("Unsupported offline benchmark run file");
  }
  safeSegment(input.benchmarkId,"benchmarkId");
  for (const fixture of input.queries) safeSegment(fixture.query.queryId,"queryId");

  const snapshotRoot=resolve(cwd,"data/benchmarks/catalogue-snapshots");
  const snapshotPath=resolve(cwd,input.snapshotPath);
  const [snapshotRootReal,snapshotPathReal]=await Promise.all([realpath(snapshotRoot),realpath(snapshotPath)]);
  assertWithin(snapshotRootReal,snapshotPathReal,"snapshotPath");
  const snapshot=JSON.parse(await readFile(snapshotPathReal,"utf8")) as AniListBenchmarkSnapshot;
  assertPreparedRunSnapshotIdentity(input.catalogueSnapshotId, snapshot);
  const {schemaVersion:_schemaVersion,snapshotPath:_snapshotPath,catalogueSnapshotId:_catalogueSnapshotId,...runInput}=input;
  const result=runOfflineRecommendationBenchmark({...runInput,snapshot});

  // Run the query-specific experimental scorer separately so it cannot affect
  // other benchmark queries or the blinded reviewer packet.
  let diagnosticReport:ReturnType<typeof createFantasyProgressionDiagnosticReport>|undefined;
  if (diagnosticProfile==="fantasy-progression") {
    const fixture=runInput.queries.find(query=>query.query.queryId==="for-you-fantasy-progression");
    if (!fixture) throw new TypeError("The run file does not contain for-you-fantasy-progression");
    if (fixture.request.hardConstraints?.releasedOnly!==true) {
      throw new TypeError("Fantasy progression diagnostics require releasedOnly=true in the prepared query");
    }
    const diagnosticRun=runOfflineRecommendationBenchmark({
      ...runInput,
      queries:[fixture],
      snapshot,
      recommendationService:fantasyDiagnosticPolicies,
    });
    const diagnosticQuery=diagnosticRun.queries[0];
    if (!diagnosticQuery?.recommendationService) {
      throw new TypeError("Fantasy progression diagnostic scoring did not produce a ranked service result");
    }
    const standardQuery=result.queries.find(query=>query.queryId==="for-you-fantasy-progression");
    if (!standardQuery ||
        JSON.stringify(standardQuery.retrieval.candidates)!==JSON.stringify(diagnosticQuery.retrieval.candidates)) {
      throw new TypeError("Diagnostic retrieval differs from the blinded benchmark retrieval");
    }
    diagnosticReport=createFantasyProgressionDiagnosticReport({
      benchmarkId:input.benchmarkId,
      createdAt:input.createdAt,
      queryId:diagnosticQuery.queryId,
      snapshot,
      service:diagnosticQuery.recommendationService,
      privateSidecar:diagnosticQuery.privateSidecar,
      listPolicy:fantasyDiagnosticPolicies.listPolicy,
      explanationPolicy:fantasyDiagnosticPolicies.explanationPolicy,
      eligibilityFreshnessPolicy:fantasyDiagnosticPolicies.eligibilityFreshnessPolicy,
    });
  }

  const retrievalBase=resolve(cwd,"data/benchmarks/retrieval-results");
  const annotationsBase=resolve(cwd,"data/benchmarks/annotations");
  const diagnosticBase=resolve(cwd,"data/benchmarks/diagnostic-results");
  const diagnosticRunDir=diagnosticReport ? resolve(diagnosticBase,input.benchmarkId) : undefined;
  await mkdir(retrievalBase,{recursive:true,mode:0o700});
  await mkdir(annotationsBase,{recursive:true,mode:0o700});
  if (diagnosticReport) {
    await mkdir(diagnosticBase,{recursive:true,mode:0o700});
    await chmod(diagnosticBase,0o700);
  }
  const retrievalRunDir=resolve(retrievalBase,input.benchmarkId);
  const annotationsRunDir=resolve(annotationsBase,input.benchmarkId);
  assertWithin(retrievalBase,retrievalRunDir,"retrieval output");
  assertWithin(annotationsBase,annotationsRunDir,"annotation output");
  if (diagnosticRunDir) assertWithin(diagnosticBase,diagnosticRunDir,"diagnostic output");
  if (await pathExists(retrievalRunDir) || await pathExists(annotationsRunDir) ||
      (diagnosticRunDir && await pathExists(diagnosticRunDir))) {
    throw new Error("Benchmark output already exists; refusing to overwrite an earlier run");
  }
  await mkdir(retrievalRunDir,{mode:0o700});
  if (diagnosticRunDir) await mkdir(diagnosticRunDir,{mode:0o700});
  await mkdir(annotationsRunDir,{mode:0o700});

  const summaries=[];
  let diagnosticReportPath:string|undefined;
  for (const queryResult of result.queries) {
    const queryId=safeSegment(queryResult.queryId,"queryId");
    const retrievalDir=resolve(retrievalRunDir,queryId);
    const annotationDir=resolve(annotationsRunDir,queryId);
    assertWithin(retrievalRunDir,retrievalDir,"retrieval query output");
    assertWithin(annotationsRunDir,annotationDir,"annotation query output");
    await mkdir(retrievalDir,{mode:0o700});
    await mkdir(annotationDir,{mode:0o700});
    const privateDir=resolve(annotationDir,"private");
    await mkdir(privateDir,{mode:0o700});

    await writeJson(resolve(retrievalDir,"retrieval-result.json"),queryResult.retrieval);
    if (diagnosticReport && diagnosticRunDir && queryId==="for-you-fantasy-progression") {
      const diagnosticQueryDir=resolve(diagnosticRunDir,queryId);
      assertWithin(diagnosticRunDir,diagnosticQueryDir,"diagnostic query output");
      await mkdir(diagnosticQueryDir,{mode:0o700});
      const diagnosticPrivateDir=resolve(diagnosticQueryDir,"private");
      await mkdir(diagnosticPrivateDir,{mode:0o700});
      const diagnosticPath=resolve(diagnosticPrivateDir,"fantasy-progression-diagnostic-report.json");
      await writeJson(diagnosticPath,diagnosticReport);
      diagnosticReportPath=relative(cwd,diagnosticPath);
    }
    await writeJson(resolve(annotationDir,"reviewer-pool.json"),queryResult.reviewerPacket);
    await writeJson(resolve(annotationDir,"annotation-template.json"),queryResult.annotationTemplate);
    await writeJson(resolve(privateDir,"provenance-sidecar.json"),queryResult.privateSidecar);
    summaries.push({
      queryId,
      finalCandidateCount:queryResult.retrieval.candidates.length,
      reviewerPoolCount:queryResult.reviewerPacket.candidates.length,
      baselinePopularCount:queryResult.baselinePopularIds.length,
      channels:queryResult.retrieval.diagnostics.channels,
    });
  }

  await writeJson(resolve(retrievalRunDir,"manifest.json"),{
    schemaVersion:1,
    benchmarkId:result.benchmarkId,
    catalogueSnapshotId:result.catalogueSnapshotId,
    snapshotProvenance: {
      capturedAt: snapshot.capturedAt,
      asOfDate: snapshot.asOfDate,
      provider: snapshot.source.provider,
      endpoint: snapshot.source.endpoint,
      querySha256: snapshot.source.querySha256,
      selection: snapshot.selection,
    },
    createdAt:result.createdAt,
    indexDiagnostics:result.indexDiagnostics,
    queries:summaries,
  });
  console.log(`Offline benchmark ${result.benchmarkId} prepared for ${result.queries.length} queries.`);
  console.log(`Private retrieval results: ${relative(cwd,retrievalRunDir)}`);
  console.log(`Reviewer packets: ${relative(cwd,annotationsRunDir)}`);
  if (diagnosticReportPath) console.log(`Private diagnostic report: ${diagnosticReportPath}`);
}

main().catch(error=>{
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode=1;
});
