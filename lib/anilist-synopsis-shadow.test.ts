import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createProviderIdentifier } from "./domain/anime-identity.ts";
import {
  ANILIST_SYNOPSIS_SHADOW_RULE_VERSION,
  extractAniListSynopsisShadowEvidence,
} from "./anilist-synopsis-shadow.ts";

const capturedAt = "2026-12-16T12:00:00.000Z";

function item(description: string | null) {
  return {
    providerIdentifier: createProviderIdentifier("anilist", 123),
    description,
    capturedAt,
  };
}

function features(description: string | null) {
  return extractAniListSynopsisShadowEvidence(item(description)).map(evidence => evidence.feature);
}

describe("AniList synopsis shadow evidence", () => {
  it("extracts only explicit, evidence-backed target phrases", () => {
    const evidence = extractAniListSynopsisShadowEvidence(item(
      "A party of adventurers embarks on a quest to find a lost relic. The hero trains to master new skills, learns to trust his companions, and the story uses slapstick comedy.",
    ));
    assert.deepEqual(
      evidence.map(entry => entry.feature).sort(),
      ["adventure-structure", "character-growth", "humour-prominence", "party-dynamics", "skill-progression"].sort(),
    );
    assert.ok(evidence.every(entry => entry.source === "synopsis-rule"));
    assert.ok(evidence.every(entry => entry.ruleVersion === ANILIST_SYNOPSIS_SHADOW_RULE_VERSION));
    assert.ok(evidence.every(entry => entry.sourceRef.startsWith("anilist:123:description:")));
    assert.ok(evidence.every(entry => typeof entry.evidenceSpan === "string" && entry.evidenceSpan.length > 0));
    assert.ok(evidence.every(entry => entry.confidence < 0.75 && entry.coverage <= 0.22));
  });

  it("recognises a team explicitly formed from adventurers or heroes", () => {
    assert.ok(features("A team of heroes sets out to protect their kingdom.").includes("party-dynamics"));
  });

  it("does not treat broad travel, friendship or ensemble wording as target evidence", () => {
    assert.deepEqual(features(
      "A group of friends travels to a new country, where they meet a large ensemble of colourful characters.",
    ), []);
  });

  it("does not emit positive evidence for explicitly negated phrases", () => {
    assert.deepEqual(features(
      "This is not a quest to find the crown. He never trains to become stronger and is unable to learn new skills.",
    ), []);
  });

  it("removes AniList spoiler markup before matching and never exposes spoiler spans", () => {
    assert.deepEqual(features(
      "A quiet story. ~!A party of adventurers embarks on a quest to save the world.!~",
    ), []);
    assert.deepEqual(features(
      'A quiet story. <span class="markdown_spoiler">A party of adventurers</span>',
    ), []);
    assert.deepEqual(features("A quiet story. ~!A party of adventurers"), []);
    assert.deepEqual(features('A quiet story. <span class="markdown_spoiler">A party of adventurers'), []);
  });

  it("retains safe synopsis matches after stripping ordinary HTML and Markdown", () => {
    const evidence = extractAniListSynopsisShadowEvidence(item(
      "**A light-hearted comedy** follows a party of adventurers on a journey to find a lost city.",
    ));
    assert.deepEqual(
      evidence.map(entry => entry.feature).sort(),
      ["adventure-structure", "humour-prominence", "party-dynamics"].sort(),
    );
    assert.ok(evidence.every(entry => !entry.evidenceSpan?.includes("**")));
  });

  it("returns one observation per feature even when multiple phrases match", () => {
    const evidence = extractAniListSynopsisShadowEvidence(item(
      "A party of adventurers travels together. Their adventuring party sets out to explore a dungeon.",
    ));
    const party = evidence.filter(entry => entry.feature === "party-dynamics");
    assert.equal(party.length, 1);
  });

  it("returns no evidence for missing or empty descriptions", () => {
    assert.deepEqual(features(null), []);
    assert.deepEqual(features("   "), []);
  });
});
