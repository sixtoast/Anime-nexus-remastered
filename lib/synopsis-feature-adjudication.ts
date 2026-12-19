export const SYNOPSIS_FEATURES = [
  "party-dynamics",
  "adventure-structure",
  "skill-progression",
  "character-growth",
  "humour-prominence",
] as const;
export type SynopsisFeature = typeof SYNOPSIS_FEATURES[number];
export type FeatureJudgement = "yes" | "no" | "unclear";
export type FeatureProminence = "central" | "recurring" | "minor" | "unclear";

export interface SynopsisFeatureAnnotation {
  readonly judgement: FeatureJudgement;
  readonly prominence: FeatureProminence;
  readonly evidence: string;
  readonly notes: string;
}
export interface SynopsisFeatureReviewerFile {
  readonly schemaVersion: 1;
  readonly packetId: string;
  readonly reviewerId: string;
  readonly createdAt: string;
  readonly annotations: readonly {
    readonly caseId: string;
    readonly features: Readonly<Record<SynopsisFeature, SynopsisFeatureAnnotation>>;
  }[];
}
export interface SynopsisFeaturePrivateKey {
  readonly schemaVersion: 1;
  readonly packetId: string;
  readonly cases: readonly {
    readonly caseId: string;
    readonly candidateEntityId: string;
    readonly relevanceRank: number;
    readonly ruleMatches: readonly SynopsisFeature[];
  }[];
}
export interface SynopsisFeatureAgreementReport {
  readonly schemaVersion: 1;
  readonly packetId: string;
  readonly reviewerIds: readonly [string, string];
  readonly caseCount: number;
  readonly featureAgreement: Readonly<Record<SynopsisFeature, {
    readonly reviewedCount: number;
    readonly exactAgreementRate: number;
    readonly cohensKappa: number | null;
    readonly reviewerOneJudgementCounts: Readonly<Record<FeatureJudgement, number>>;
    readonly reviewerTwoJudgementCounts: Readonly<Record<FeatureJudgement, number>>;
    readonly jointlyPresentProminence: {
      readonly jointlyPresentCount: number;
      readonly exactAgreementRate: number | null;
      readonly cohensKappa: number | null;
      readonly reviewerOneCounts: Readonly<Record<FeatureProminence, number>>;
      readonly reviewerTwoCounts: Readonly<Record<FeatureProminence, number>>;
    };
    readonly rulePositive: {
      readonly matchedCaseCount: number;
      readonly bothYesCount: number;
      readonly bothNoCount: number;
      readonly disagreementOrUnclearCount: number;
      readonly reviewerOneYesCount: number;
      readonly reviewerTwoYesCount: number;
      readonly observedValidityAmongMatched: number | null;
    };
    readonly ruleNegative: {
      readonly controlCaseCount: number;
      readonly bothYesCount: number;
    };
  }>>;
  readonly interpretationNotes: readonly string[];
}

const JUDGEMENTS: readonly FeatureJudgement[] = ["yes", "no", "unclear"];
const PROMINENCE: readonly FeatureProminence[] = ["central", "recurring", "minor", "unclear"];
const timestampIsCanonical = (value: string): boolean =>
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;

function nominalKappa<T extends string>(categories: readonly T[], pairs: readonly (readonly [T, T])[]): number | null {
  if (!pairs.length) return null;
  const left = new Map(categories.map(value => [value, 0]));
  const right = new Map(categories.map(value => [value, 0]));
  let observed = 0;
  for (const [a, b] of pairs) {
    left.set(a, left.get(a)! + 1);
    right.set(b, right.get(b)! + 1);
    if (a === b) observed += 1;
  }
  observed /= pairs.length;
  let expected = 0;
  for (const a of categories) for (const b of categories) {
    expected += (left.get(a)! / pairs.length) * (right.get(b)! / pairs.length) * Number(a === b);
  }
  return Math.abs(1 - expected) < Number.EPSILON ? null : (observed - expected) / (1 - expected);
}

function validateReviewerFile(file: SynopsisFeatureReviewerFile, packetId: string, caseIds: readonly string[]): void {
  if (file.schemaVersion !== 1 || file.packetId !== packetId) throw new TypeError("Reviewer file does not match the adjudication packet");
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$/.test(file.reviewerId)) throw new TypeError("Reviewer ID must be an opaque code");
  if (!timestampIsCanonical(file.createdAt)) throw new TypeError("Reviewer file requires a canonical createdAt timestamp");
  if (!Array.isArray(file.annotations) || file.annotations.length !== caseIds.length) throw new TypeError("Each reviewer must annotate every packet case exactly once");
  const seen = new Set<string>();
  for (const annotation of file.annotations) {
    if (!caseIds.includes(annotation.caseId) || seen.has(annotation.caseId)) throw new TypeError("Reviewer annotations contain an unknown or duplicate case ID");
    seen.add(annotation.caseId);
    if (!annotation.features || typeof annotation.features !== "object") throw new TypeError("Every case requires feature judgements");
    for (const feature of SYNOPSIS_FEATURES) {
      const value = annotation.features[feature];
      if (!value || !JUDGEMENTS.includes(value.judgement) || !PROMINENCE.includes(value.prominence)) {
        throw new TypeError(`Invalid judgement or prominence for ${feature}`);
      }
      if (typeof value.evidence !== "string" || typeof value.notes !== "string" || value.evidence.length > 500 || value.notes.length > 500) {
        throw new TypeError("Evidence and notes must be strings of at most 500 characters");
      }
      if (value.judgement !== "yes" && value.prominence !== "unclear") {
        throw new TypeError("Prominence must be unclear when a feature is not judged present");
      }
      if (value.judgement === "yes" && !value.evidence.trim()) throw new TypeError("Every yes judgement requires a short evidence span");
      if (value.judgement !== "yes" && value.evidence.trim()) throw new TypeError("Evidence spans are only allowed for yes judgements");
    }
  }
}

export function evaluateSynopsisFeatureAdjudication(input: {
  readonly packet: { readonly schemaVersion: number; readonly packetId: string; readonly candidates: readonly { readonly caseId: string }[] };
  readonly privateKey: SynopsisFeaturePrivateKey;
  readonly reviewerOne: SynopsisFeatureReviewerFile;
  readonly reviewerTwo: SynopsisFeatureReviewerFile;
}): SynopsisFeatureAgreementReport {
  const { packet, privateKey, reviewerOne, reviewerTwo } = input;
  if (packet.schemaVersion !== 1 || privateKey.schemaVersion !== 1 || packet.packetId !== privateKey.packetId) {
    throw new TypeError("Packet and private key versions or IDs do not match");
  }
  if (reviewerOne.reviewerId === reviewerTwo.reviewerId) throw new TypeError("Two distinct independent reviewers are required");
  const caseIds = packet.candidates.map(item => item.caseId);
  if (!caseIds.length || new Set(caseIds).size !== caseIds.length) throw new TypeError("Packet case IDs must be non-empty and unique");
  if (privateKey.cases.length !== caseIds.length || new Set(privateKey.cases.map(item => item.caseId)).size !== caseIds.length ||
      privateKey.cases.some(item => !caseIds.includes(item.caseId) || !item.candidateEntityId || !Number.isInteger(item.relevanceRank) || item.relevanceRank < 1 ||
      !Array.isArray(item.ruleMatches) || item.ruleMatches.some(feature => !SYNOPSIS_FEATURES.includes(feature)))) {
    throw new TypeError("Private key must map every packet case exactly once with valid provenance");
  }
  validateReviewerFile(reviewerOne, packet.packetId, caseIds);
  validateReviewerFile(reviewerTwo, packet.packetId, caseIds);
  const first = new Map(reviewerOne.annotations.map(item => [item.caseId, item]));
  const second = new Map(reviewerTwo.annotations.map(item => [item.caseId, item]));
  const keyByCase = new Map(privateKey.cases.map(item => [item.caseId, item]));

  const featureAgreement = Object.fromEntries(SYNOPSIS_FEATURES.map(feature => {
    const pairs: (readonly [FeatureJudgement, FeatureJudgement])[] = [];
    const countsOne: Record<FeatureJudgement, number> = { yes: 0, no: 0, unclear: 0 };
    const countsTwo: Record<FeatureJudgement, number> = { yes: 0, no: 0, unclear: 0 };
    const prominencePairs: (readonly [FeatureProminence, FeatureProminence])[] = [];
    const prominenceOne: Record<FeatureProminence, number> = { central: 0, recurring: 0, minor: 0, unclear: 0 };
    const prominenceTwo: Record<FeatureProminence, number> = { central: 0, recurring: 0, minor: 0, unclear: 0 };
    const matched = { bothYesCount: 0, bothNoCount: 0, disagreementOrUnclearCount: 0, reviewerOneYesCount: 0, reviewerTwoYesCount: 0 };
    let matchedCaseCount = 0, controlCaseCount = 0, controlBothYes = 0;
    for (const caseId of caseIds) {
      const annotationOne = first.get(caseId)!.features[feature];
      const annotationTwo = second.get(caseId)!.features[feature];
      const a = annotationOne.judgement;
      const b = annotationTwo.judgement;
      pairs.push([a, b]);
      countsOne[a] += 1;
      countsTwo[b] += 1;
      if (a === "yes" && b === "yes") {
        prominencePairs.push([annotationOne.prominence, annotationTwo.prominence]);
        prominenceOne[annotationOne.prominence] += 1;
        prominenceTwo[annotationTwo.prominence] += 1;
      }
      const rulePositive = keyByCase.get(caseId)!.ruleMatches.includes(feature);
      if (rulePositive) {
        matchedCaseCount += 1;
        if (a === "yes") matched.reviewerOneYesCount += 1;
        if (b === "yes") matched.reviewerTwoYesCount += 1;
        if (a === "yes" && b === "yes") matched.bothYesCount += 1;
        else if (a === "no" && b === "no") matched.bothNoCount += 1;
        else matched.disagreementOrUnclearCount += 1;
      } else {
        controlCaseCount += 1;
        if (a === "yes" && b === "yes") controlBothYes += 1;
      }
    }
    const bothAgreement = pairs.filter(([a,b]) => a === b).length;
    const prominenceAgreement = prominencePairs.filter(([a,b]) => a === b).length;
    return [feature, {
      reviewedCount: pairs.length,
      exactAgreementRate: bothAgreement / pairs.length,
      cohensKappa: nominalKappa(JUDGEMENTS, pairs),
      reviewerOneJudgementCounts: countsOne,
      reviewerTwoJudgementCounts: countsTwo,
      jointlyPresentProminence: {
        jointlyPresentCount: prominencePairs.length,
        exactAgreementRate: prominencePairs.length ? prominenceAgreement / prominencePairs.length : null,
        cohensKappa: nominalKappa(PROMINENCE, prominencePairs),
        reviewerOneCounts: prominenceOne,
        reviewerTwoCounts: prominenceTwo,
      },
      rulePositive: {
        matchedCaseCount,
        ...matched,
        observedValidityAmongMatched: matchedCaseCount ? matched.bothYesCount / matchedCaseCount : null,
      },
      ruleNegative: { controlCaseCount, bothYesCount: controlBothYes },
    }];
  })) as SynopsisFeatureAgreementReport["featureAgreement"];

  return {
    schemaVersion: 1,
    packetId: packet.packetId,
    reviewerIds: [reviewerOne.reviewerId, reviewerTwo.reviewerId],
    caseCount: caseIds.length,
    featureAgreement,
    interpretationNotes: [
      "Agreement and rule-positive validity are calculated from two independent initial reviewers; no consensus labels are fabricated.",
      "Prominence agreement is calculated only for cases both reviewers independently judged present; it does not include presence disagreements.",
      "Observed validity among matched cases is the proportion where both reviewers judged the feature present; disagreements and unclear judgements remain visible.",
      "Both-yes control cases are possible missed-rule candidates, not a recall estimate: the controls are a small rank-stratified sample, not a representative sample of all negatives.",
      "The packet is enriched with every current rule-positive case. Do not infer feature prevalence, candidate recall, recommendation relevance, or ranking quality from these results.",
      "Cohen's kappa is null when chance-expected agreement is 1; always inspect exact agreement and judgement counts alongside it.",
    ],
  };
}
