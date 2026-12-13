import { mkdir, readFile, writeFile } from "node:fs/promises";
import { relative, resolve, sep } from "node:path";
import type { RecommendationBenchmarkAnnotationSet } from "../lib/recommendation-benchmark-annotations.ts";
import { validateRecommendationBenchmarkAnnotations } from "../lib/recommendation-benchmark-annotations.ts";
import { evaluateRecommendationBenchmarkAgreement } from "../lib/recommendation-benchmark-agreement.ts";
import { validateAniListBenchmarkSnapshot, type AniListBenchmarkSnapshot } from "../lib/anilist-benchmark-snapshot.ts";

function required(args:readonly string[],name:string):string {
  const index=args.indexOf(name);
  if(index<0||!args[index+1]||args[index+1].startsWith("--")) throw new TypeError(`Missing required argument ${name}`);
  return args[index+1];
}
function within(root:string,path:string):boolean {
  const rel=relative(root,path);
  return rel!==""&&rel!==".."&&!rel.startsWith(`..${sep}`)&&!rel.startsWith(sep);
}
async function main():Promise<void> {
  const args=process.argv.slice(2);
  const root=resolve(process.cwd());
  const snapshotRoot=resolve(root,"data/benchmarks/catalogue-snapshots");
  const annotationRoot=resolve(root,"data/benchmarks/annotations");
  const snapshotPath=resolve(root,required(args,"--snapshot"));
  const annotationPath=resolve(root,required(args,"--annotations"));
  if(!within(snapshotRoot,snapshotPath)) throw new TypeError("Snapshot must be inside data/benchmarks/catalogue-snapshots");
  if(!within(annotationRoot,annotationPath)||annotationPath.split(sep).includes("private")) {
    throw new TypeError("Annotations must be inside the local annotations directory, not private sidecars");
  }
  const snapshot=JSON.parse(await readFile(snapshotPath,"utf8")) as AniListBenchmarkSnapshot;
  const annotations=JSON.parse(await readFile(annotationPath,"utf8")) as RecommendationBenchmarkAnnotationSet;
  validateAniListBenchmarkSnapshot(snapshot);
  validateRecommendationBenchmarkAnnotations(annotations,snapshot,false);
  const report=evaluateRecommendationBenchmarkAgreement(annotations);
  const outputDirectory=resolve(annotationRoot,annotations.benchmarkId);
  if(!within(annotationRoot,outputDirectory)) throw new TypeError("Benchmark ID resolves outside the annotations directory");
  await mkdir(outputDirectory,{recursive:true,mode:0o700});
  const outputPath=resolve(outputDirectory,"agreement-report.json");
  await writeFile(outputPath,`${JSON.stringify(report,null,2)}\n`,{encoding:"utf8",flag:"wx",mode:0o600});
  console.log(`Reviewer agreement report: ${relative(root,outputPath)}`);
  console.log(`Fully reviewed: ${report.fullyReviewedCandidateCount}/${report.candidateCount}; score agreement: ${report.score.exactAgreementRate}; constraint agreement: ${report.constraintFit.exactAgreementRate}`);
}
main().catch(error=>{
  console.error(error instanceof Error?error.message:String(error));
  process.exitCode=1;
});
