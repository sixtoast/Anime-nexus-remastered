import {
  createInterpretedFeatureEvidence,
  type FeatureDimension,
  type InterpretedFeatureEvidence,
  type ItemFeatureKey,
} from "./domain/recommendation.ts";
import type { AniListBenchmarkItem } from "./anilist-benchmark-snapshot.ts";

export const ANILIST_SYNOPSIS_SHADOW_RULE_VERSION = "anilist-synopsis-shadow-v1";

type SynopsisRule = {
  readonly feature: ItemFeatureKey;
  readonly dimension: FeatureDimension;
  readonly confidence: number;
  readonly coverage: number;
  readonly value: number;
  readonly patterns: readonly RegExp[];
};

const RULES: readonly SynopsisRule[] = [
  {
    feature: "party-dynamics",
    dimension: "relationship",
    confidence: 0.72,
    coverage: 0.22,
    value: 0.78,
    patterns: [
      /\badventuring party\b/gi,
      /\bparty of (?:adventurers|heroes|companions)\b/gi,
      /\b(?:guild|band|group|team) of (?:adventurers|heroes|companions)\b/gi,
      /\bjoin(?:s|ed)? (?:an? )?adventuring party\b/gi,
      /\bform(?:s|ed)? (?:an? )?adventuring party\b/gi,
    ],
  },
  {
    feature: "adventure-structure",
    dimension: "narrative",
    confidence: 0.68,
    coverage: 0.22,
    value: 0.76,
    patterns: [
      /\b(?:embark(?:s|ed)?|set(?:s)? out|set(?:s)? off) on (?:an? )?(?:quest|journey|expedition|adventure)\b/gi,
      /\b(?:quest|journey|expedition) to (?:find|save|rescue|defeat|discover|reach|protect)\b/gi,
      /\bexplor(?:e|es|ing) (?:the|a) (?:dungeon|world|land|continent|kingdom)\b/gi,
      /\b(?:journey|quest|expedition) across (?:the|a) [a-z-]+\b/gi,
    ],
  },
  {
    feature: "skill-progression",
    dimension: "narrative",
    confidence: 0.64,
    coverage: 0.20,
    value: 0.74,
    patterns: [
      /\btrain(?:s|ed|ing)? to (?:become|be|master|improve)\b/gi,
      /\btraining to\b/gi,
      /\blevel(?:s|ing)? up\b/gi,
      /\bgain(?:s|ing)? (?:new )?(?:skills|abilities|experience)\b/gi,
      /\blearn(?:s|ing)? (?:new )?(?:skills|techniques|abilities)\b/gi,
      /\bmaster(?:s|ing)? (?:new )?(?:skills|techniques|abilities)\b/gi,
      /\bbecome(?:s|ing)? stronger\b/gi,
      /\bimprove(?:s|ing)? (?:their|his|her|one's) (?:skills|abilities|techniques|strength)\b/gi,
    ],
  },
  {
    feature: "character-growth",
    dimension: "narrative",
    confidence: 0.60,
    coverage: 0.20,
    value: 0.72,
    patterns: [
      /\b(?:personal growth|character development|coming of age)\b/gi,
      /\blearn(?:s|ing)? to (?:trust|accept|forgive|understand)\b/gi,
      /\bovercome(?:s|ing)? (?:their|his|her|one's) (?:fears|past|insecurities|weaknesses)\b/gi,
      /\bgrow(?:s|ing)? as a person\b/gi,
      /\bmature(?:s|d|ing)? as (?:a|an) person\b/gi,
      /\bfind(?:s|ing)? (?:their|his|her) (?:own )?(?:confidence|purpose|identity)\b/gi,
    ],
  },
  {
    feature: "humour-prominence",
    dimension: "emotional",
    confidence: 0.66,
    coverage: 0.20,
    value: 0.74,
    patterns: [
      /\b(?:slapstick|surreal comedy|parody|satire|comedic antics|hilarious|humorous|humourous|humour|humor)\b/gi,
      /\blight[- ]hearted (?:comedy|adventure|story|series)\b/gi,
      /\b(?:filled|packed|full) with (?:comedy|humour|humor|gags)\b/gi,
    ],
  },
];

function removeSpoilerMarkup(value: string): string {
  return value
    .replace(/~![\s\S]*?(?:!~|$)/g, " ")
    .replace(/<span\b[^>]*class=["'][^"']*markdown_spoiler[^"']*["'][^>]*>[\s\S]*?(?:<\/span>|$)/gi, " ");
}

function plainSynopsis(description: string): string {
  return removeSpoilerMarkup(description)
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/[*_~`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function isNegated(text: string, matchIndex: number): boolean {
  const preceding = text.slice(Math.max(0, matchIndex - 48), matchIndex);
  return /\b(?:no|not|never|without|cannot|can't|does not|doesn't|fails? to|unable to)\s+(?:[a-z'-]+\s+){0,3}$/i.test(preceding);
}

function bestRuleMatch(text: string, rule: SynopsisRule): string | null {
  let best: string | null = null;
  for (const sourcePattern of rule.patterns) {
    const pattern = new RegExp(sourcePattern.source, sourcePattern.flags);
    for (const match of text.matchAll(pattern)) {
      if (match.index === undefined || isNegated(text, match.index)) continue;
      const span = match[0].trim();
      if (!best || span.length > best.length) best = span;
    }
  }
  return best;
}

/**
 * Produces private, low-confidence synopsis evidence for audit only.
 * Callers must not add these observations to preference matching, retrieval or ranking.
 * Missing descriptions and unmatched rules produce no evidence, never negative evidence.
 */
export function extractAniListSynopsisShadowEvidence(
  item: Pick<AniListBenchmarkItem, "providerIdentifier" | "description" | "capturedAt">,
): readonly InterpretedFeatureEvidence[] {
  if (item.providerIdentifier.provider !== "anilist") {
    throw new TypeError("Synopsis shadow evidence requires an AniList provider identifier");
  }
  if (item.description === null || item.description === undefined || !item.description.trim()) return [];

  const text = plainSynopsis(item.description);
  if (!text) return [];

  const evidence: InterpretedFeatureEvidence[] = [];
  for (const rule of RULES) {
    const evidenceSpan = bestRuleMatch(text, rule);
    if (!evidenceSpan) continue;
    evidence.push(createInterpretedFeatureEvidence({
      feature: rule.feature,
      dimension: rule.dimension,
      value: { kind: "scaled", value: rule.value, scale: "0-1" },
      confidence: rule.confidence,
      coverage: rule.coverage,
      source: "synopsis-rule",
      sourceRef: `anilist:${item.providerIdentifier.id}:description:${rule.feature}`,
      observedAt: item.capturedAt,
      ruleVersion: ANILIST_SYNOPSIS_SHADOW_RULE_VERSION,
      evidenceSpan,
    }));
  }
  return evidence;
}
