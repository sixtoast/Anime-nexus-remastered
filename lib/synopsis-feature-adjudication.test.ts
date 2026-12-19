import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluateSynopsisFeatureAdjudication, SYNOPSIS_FEATURES, type SynopsisFeatureReviewerFile } from "./synopsis-feature-adjudication.ts";

const features = Object.fromEntries(SYNOPSIS_FEATURES.map(feature => [feature, {
  judgement: "no" as const, prominence: "unclear" as const, evidence: "", notes: "",
}])) as SynopsisFeatureReviewerFile["annotations"][number]["features"];
function reviewer(reviewerId: string, positive: boolean): SynopsisFeatureReviewerFile {
  return {
    schemaVersion: 1, packetId: "packet-v1", reviewerId, createdAt: "2026-12-17T12:00:00.000Z",
    annotations: [
      { caseId: "CASE-01", features: { ...features, "skill-progression": {
        judgement: positive ? "yes" : "no", prominence: positive ? "central" : "unclear",
        evidence: positive ? "trains to master new skills" : "", notes: "",
      } } },
      { caseId: "CASE-02", features },
    ],
  };
}
const packet = { schemaVersion: 1, packetId: "packet-v1", candidates: [{caseId:"CASE-01"},{caseId:"CASE-02"}] };
const privateKey = { schemaVersion: 1 as const, packetId: "packet-v1", cases: [
  {caseId:"CASE-01",candidateEntityId:"anilist:1",relevanceRank:1,ruleMatches:["skill-progression" as const]},
  {caseId:"CASE-02",candidateEntityId:"anilist:2",relevanceRank:2,ruleMatches:[]},
] };

describe("synopsis feature adjudication evaluator", () => {
  it("reports independent agreement, rule-positive validity and negative-control discoveries", () => {
    const report = evaluateSynopsisFeatureAdjudication({
      packet, privateKey, reviewerOne: reviewer("reviewer-a", true), reviewerTwo: reviewer("reviewer-b", true),
    });
    assert.equal(report.caseCount, 2);
    assert.equal(report.featureAgreement["skill-progression"].exactAgreementRate, 1);
    assert.equal(report.featureAgreement["skill-progression"].rulePositive.matchedCaseCount, 1);
    assert.equal(report.featureAgreement["skill-progression"].rulePositive.bothYesCount, 1);
    assert.equal(report.featureAgreement["skill-progression"].rulePositive.observedValidityAmongMatched, 1);
    assert.equal(report.featureAgreement["skill-progression"].ruleNegative.controlCaseCount, 1);
    assert.equal(report.featureAgreement["skill-progression"].jointlyPresentProminence.jointlyPresentCount, 1);
    assert.equal(report.featureAgreement["skill-progression"].jointlyPresentProminence.exactAgreementRate, 1);
  });
  it("keeps reviewer disagreement visible instead of silently adjudicating it", () => {
    const report = evaluateSynopsisFeatureAdjudication({
      packet, privateKey, reviewerOne: reviewer("reviewer-a", true), reviewerTwo: reviewer("reviewer-b", false),
    });
    assert.equal(report.featureAgreement["skill-progression"].exactAgreementRate, 0.5);
    assert.equal(report.featureAgreement["skill-progression"].rulePositive.bothYesCount, 0);
    assert.equal(report.featureAgreement["skill-progression"].rulePositive.disagreementOrUnclearCount, 1);
    assert.equal(report.featureAgreement["skill-progression"].rulePositive.observedValidityAmongMatched, 0);
    assert.equal(report.featureAgreement["skill-progression"].jointlyPresentProminence.jointlyPresentCount, 0);
    assert.equal(report.featureAgreement["skill-progression"].jointlyPresentProminence.exactAgreementRate, null);
  });
  it("measures prominence agreement only when both reviewers independently confirm presence", () => {
    const first = reviewer("reviewer-a", true);
    const second = reviewer("reviewer-b", true);
    const changed = {
      ...second,
      annotations: second.annotations.map(item => item.caseId === "CASE-01" ? {
        ...item, features: { ...item.features, "skill-progression": {
          ...item.features["skill-progression"], prominence: "recurring" as const,
        } },
      } : item),
    };
    const report = evaluateSynopsisFeatureAdjudication({
      packet, privateKey, reviewerOne: first, reviewerTwo: changed,
    });
    assert.equal(report.featureAgreement["skill-progression"].exactAgreementRate, 1);
    assert.equal(report.featureAgreement["skill-progression"].jointlyPresentProminence.jointlyPresentCount, 1);
    assert.equal(report.featureAgreement["skill-progression"].jointlyPresentProminence.exactAgreementRate, 0);
    assert.equal(report.featureAgreement["skill-progression"].jointlyPresentProminence.cohensKappa, 0);
  });
  it("rejects a reviewer who omits cases or uses the same reviewer identity", () => {
    const incomplete = { ...reviewer("reviewer-a", true), annotations: reviewer("reviewer-a", true).annotations.slice(0,1) };
    assert.throws(() => evaluateSynopsisFeatureAdjudication({
      packet, privateKey, reviewerOne: incomplete, reviewerTwo: reviewer("reviewer-b", true),
    }), /every packet case exactly once/);
    assert.throws(() => evaluateSynopsisFeatureAdjudication({
      packet, privateKey, reviewerOne: reviewer("reviewer-a", true), reviewerTwo: reviewer("reviewer-a", true),
    }), /distinct independent reviewers/);
  });
  it("rejects prominence labels when a feature is not judged present", () => {
    const invalid = reviewer("reviewer-a", true);
    const broken = {
      ...invalid,
      annotations: invalid.annotations.map(item => item.caseId === "CASE-02" ? {
        ...item,
        features: {
          ...item.features,
          "party-dynamics": {
            ...item.features["party-dynamics"],
            prominence: "central" as const,
          },
        },
      } : item),
    };
    assert.throws(() => evaluateSynopsisFeatureAdjudication({
      packet, privateKey, reviewerOne: broken, reviewerTwo: reviewer("reviewer-b", true),
    }), /Prominence must be unclear/);
  });
  it("requires evidence for yes judgements and an exact private-key case map", () => {
    const invalid = reviewer("reviewer-a", true);
    const broken = { ...invalid, annotations: invalid.annotations.map(item => item.caseId === "CASE-01" ? {
      ...item, features: { ...item.features, "skill-progression": { ...item.features["skill-progression"], evidence: "" } },
    } : item) };
    assert.throws(() => evaluateSynopsisFeatureAdjudication({
      packet, privateKey, reviewerOne: broken, reviewerTwo: reviewer("reviewer-b", true),
    }), /requires a short evidence span/);
    assert.throws(() => evaluateSynopsisFeatureAdjudication({
      packet, privateKey: { ...privateKey, cases: privateKey.cases.slice(0,1) },
      reviewerOne: reviewer("reviewer-a", true), reviewerTwo: reviewer("reviewer-b", true),
    }), /map every packet case exactly once/);
  });
});
