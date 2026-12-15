import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCanonicalAnimeId } from "./domain/anime-identity.ts";
import { evaluateRecommendationBenchmarkAgreement } from "./recommendation-benchmark-agreement.ts";

const [a,b,c,d]=["01JREVAL1001","01JREVAL1002","01JREVAL1003","01JREVAL1004"].map(createCanonicalAnimeId);
const pools=[{queryId:"q1",candidateEntityIds:[a,b,c,d],blindReview:true as const}];
const base={
  queryId:"q1",
  reviewedAt:"2026-12-13T12:00:00.000Z",
  reasonCodes:["premise-fit" as const],
};
const ratings=[
  {...base,candidateEntityId:a,reviewerId:"reviewer-a",score:3 as const,constraintFit:"pass" as const},
  {...base,candidateEntityId:a,reviewerId:"reviewer-b",score:2 as const,constraintFit:"pass" as const},
  {...base,candidateEntityId:b,reviewerId:"reviewer-a",score:0 as const,constraintFit:"fail" as const},
  {...base,candidateEntityId:b,reviewerId:"reviewer-b",score:0 as const,constraintFit:"fail" as const},
  {...base,candidateEntityId:c,reviewerId:"reviewer-a",score:2 as const,constraintFit:"unknown" as const},
];
describe("recommendation benchmark reviewer agreement",()=>{
  it("reports coverage and independent ordinal/nominal agreement",()=>{
    const report=evaluateRecommendationBenchmarkAgreement({
      benchmarkId:"agreement-v1",catalogueSnapshotId:"snapshot-v1",
      candidatePools:pools,ratings,
    });
    assert.equal(report.candidateCount,4);
    assert.equal(report.fullyReviewedCandidateCount,2);
    assert.equal(report.partiallyReviewedCandidateCount,1);
    assert.equal(report.unreviewedCandidateCount,1);
    assert.equal(report.score.exactAgreementRate,0.5);
    assert.equal(report.constraintFit.exactAgreementRate,1);
    assert.equal(report.constraintFit.cohensKappa,1);
  });
  it("returns null metrics when no candidate has two ratings",()=>{
    const report=evaluateRecommendationBenchmarkAgreement({
      benchmarkId:"agreement-v1",catalogueSnapshotId:"snapshot-v1",
      candidatePools:pools,ratings:[],
    });
    assert.equal(report.score.exactAgreementRate,null);
    assert.equal(report.score.quadraticWeightedKappa,null);
  });
  it("rejects duplicate reviewer identities for a candidate",()=>{
    assert.throws(()=>evaluateRecommendationBenchmarkAgreement({
      benchmarkId:"agreement-v1",catalogueSnapshotId:"snapshot-v1",
      candidatePools:pools,
      ratings:[
        {...base,candidateEntityId:a,reviewerId:"reviewer-a",score:3,constraintFit:"pass"},
        {...base,candidateEntityId:a,reviewerId:"reviewer-a",score:2,constraintFit:"pass"},
      ],
    }),/independent reviewers/);
  });

  it("rejects ratings outside the declared blind review pools",()=>{
    assert.throws(()=>evaluateRecommendationBenchmarkAgreement({
      benchmarkId:"agreement-v1",catalogueSnapshotId:"snapshot-v1",candidatePools:pools,
      ratings:[{...base,candidateEntityId:createCanonicalAnimeId("01JREVAL1999"),reviewerId:"reviewer-a",score:3,constraintFit:"pass"}],
    }),/outside its declared review pool/);
  });
  it("rejects duplicate candidate IDs and duplicate query pools",()=>{
    assert.throws(()=>evaluateRecommendationBenchmarkAgreement({
      benchmarkId:"agreement-v1",catalogueSnapshotId:"snapshot-v1",candidatePools:[{...pools[0],candidateEntityIds:[a,a]}],ratings:[],
    }),/unique within each review pool/);
    assert.throws(()=>evaluateRecommendationBenchmarkAgreement({
      benchmarkId:"agreement-v1",catalogueSnapshotId:"snapshot-v1",candidatePools:[...pools,...pools],ratings:[],
    }),/unique query IDs/);
  });
});
