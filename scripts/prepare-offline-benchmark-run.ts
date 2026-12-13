import { access, mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import type { AniListBenchmarkSnapshot } from "../lib/anilist-benchmark-snapshot.ts";
import {
  compileOfflineBenchmarkRunFile,
  type OfflineBenchmarkQuerySuiteTemplate,
} from "../lib/offline-benchmark-query-suite.ts";

function assertWithin(root:string,candidate:string,label:string):void {
  const rel=relative(root,candidate);
  if (!rel||rel.startsWith("..")||isAbsolute(rel)) {
    throw new TypeError(`${label} must remain inside the approved directory`);
  }
}

function safeSegment(value:string,label:string):string {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(value)||value==="."||value==="..") {
    throw new TypeError(`${label} must be a safe path segment`);
  }
  return value;
}

function parseArgs(args:readonly string[]):Map<string,string> {
  const values=new Map<string,string>();
  for (let index=0;index<args.length;index+=2) {
    const key=args[index];
    const value=args[index+1];
    if (!["--suite","--snapshot","--output","--created-at"].includes(key)||!value||value.startsWith("--")) {
      throw new TypeError("Usage: npm run benchmark:run:prepare -- --suite <suite.json> --snapshot <snapshot.json> [--output <run.json>] [--created-at <ISO timestamp>]");
    }
    if (values.has(key)) throw new TypeError(`Duplicate argument ${key}`);
    values.set(key,value);
  }
  if (!values.has("--suite")||!values.has("--snapshot")) {
    throw new TypeError("Both --suite and --snapshot are required");
  }
  return values;
}

async function main():Promise<void> {
  const args=parseArgs(process.argv.slice(2));
  const cwd=process.cwd();
  const suiteRoot=resolve(cwd,"data/benchmarks/query-suites");
  const snapshotRoot=resolve(cwd,"data/benchmarks/catalogue-snapshots");
  const preparedRoot=resolve(cwd,"data/benchmarks/queries/prepared");
  const suitePath=resolve(cwd,args.get("--suite")!);
  const snapshotPath=resolve(cwd,args.get("--snapshot")!);
  const [suiteRootReal,snapshotRootReal,suitePathReal,snapshotPathReal]=await Promise.all([
    realpath(suiteRoot),realpath(snapshotRoot),realpath(suitePath),realpath(snapshotPath),
  ]);
  assertWithin(suiteRootReal,suitePathReal,"suite path");
  assertWithin(snapshotRootReal,snapshotPathReal,"snapshot path");

  const suite=JSON.parse(await readFile(suitePathReal,"utf8")) as OfflineBenchmarkQuerySuiteTemplate;
  const snapshot=JSON.parse(await readFile(snapshotPathReal,"utf8")) as AniListBenchmarkSnapshot;
  safeSegment(suite.benchmarkId,"benchmarkId");
  const createdAt=args.get("--created-at")??new Date().toISOString();
  const runFile=compileOfflineBenchmarkRunFile({
    suite,
    snapshot,
    snapshotPath:relative(cwd,snapshotPathReal),
    createdAt,
  });

  const defaultOutput=resolve(preparedRoot,`${suite.benchmarkId}-${snapshot.asOfDate}.json`);
  const outputPath=resolve(cwd,args.get("--output")??relative(cwd,defaultOutput));
  assertWithin(preparedRoot,outputPath,"prepared run output");
  if (!outputPath.endsWith(".json")) throw new TypeError("Prepared run output must be a .json file");
  await mkdir(preparedRoot,{recursive:true,mode:0o700});
  try { await access(outputPath); throw new Error("Prepared run file already exists; refusing to overwrite"); }
  catch (error) {
    if (error instanceof Error && error.message.includes("already exists")) throw error;
    if (typeof error==="object"&&error!==null&&"code" in error&&error.code==="ENOENT") {
      // Expected: exclusive creation below.
    } else if (!(error instanceof Error&&error.message.includes("ENOENT"))) {
      throw error;
    }
  }
  await writeFile(outputPath,`${JSON.stringify(runFile,null,2)}\\n`,{
    encoding:"utf8",flag:"wx",mode:0o600,
  });
  console.log(`Prepared offline benchmark run: ${relative(cwd,outputPath)}`);
  console.log(`Snapshot: ${snapshot.snapshotId} (${snapshot.items.length} items)`);
  console.log(`Queries: ${runFile.queries.length}`);
}

main().catch(error=>{
  console.error(error instanceof Error?error.message:String(error));
  process.exitCode=1;
});
