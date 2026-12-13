import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createInterpretedFeatureEvidence } from "./domain/recommendation.ts";
import { summariseFeatureEvidence } from "./feature-evidence-summary.ts";

const time = "2026-12-12T12:00:00.000Z";
function feature(value:number,sourceRef:string,source:"provider-tag"|"human-annotation",observedAt=time,confidence=0.9,coverage=0.8) {
  return createInterpretedFeatureEvidence({
    feature:"romance",dimension:"emotional",value:{kind:"scaled",value,scale:"0-1"},
    confidence,coverage,source,sourceRef,observedAt,ruleVersion:"test-v1",
  });
}
describe("shared feature evidence summary",()=>{
  it("uses confidence and coverage weighted values, conservative coverage and explicit disagreement",()=>{
    const result=summariseFeatureEvidence({observations:[
      feature(0.8,"provider:tag:romance","provider-tag",time,0.9,0.8),
      feature(0.7,"annotation:romance","human-annotation",time,0.8,0.9),
    ]});
    const summary=result.features.get("romance")!;
    assert.ok(Math.abs(summary.value-0.75)<1e-9);
    assert.ok(Math.abs(summary.confidence-0.85)<1e-9);
    assert.equal(summary.coverage,0.9);
    assert.ok(Math.abs(summary.disagreement-0.05)<1e-9);
    assert.equal(summary.observationCount,2);
    assert.deepEqual(summary.sourceRefs,["annotation:romance","provider:tag:romance"]);
    assert.equal(result.diagnostics.multiSourceFeatureCount,1);
  });
  it("uses only the newest observation for a repeated source reference",()=>{
    const result=summariseFeatureEvidence({observations:[
      feature(0.2,"provider:tag:romance","provider-tag",time),
      feature(0.9,"provider:tag:romance","provider-tag","2026-12-13T12:00:00.000Z"),
      feature(0.9,"annotation:romance","human-annotation"),
    ]});
    const summary=result.features.get("romance")!;
    assert.equal(summary.value,0.9);
    assert.equal(summary.observationCount,2);
    assert.equal(result.diagnostics.acceptedObservationCount,3);
    assert.equal(result.diagnostics.deduplicatedObservationCount,1);
  });
  it("applies source allow-lists and keeps categorical values non-comparable",()=>{
    const result=summariseFeatureEvidence({observations:[
      feature(0.9,"provider:tag:romance","provider-tag"),
      createInterpretedFeatureEvidence({
        feature:"romance",dimension:"emotional",value:{kind:"categorical",value:"high"},
        confidence:0.9,coverage:0.9,source:"human-annotation",sourceRef:"categorical:romance",observedAt:time,ruleVersion:"test-v1",
      }),
    ],eligibleSources:["human-annotation"]});
    assert.equal(result.features.size,0);
    assert.equal(result.diagnostics.acceptedObservationCount,0);
  });
});
