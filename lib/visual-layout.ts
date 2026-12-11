/**
 * Deterministic artwork composition selection.
 *
 * This module deliberately contains no model calls or runtime image analysis.
 * A local ingest pipeline supplies a versioned VisualProfile; this function
 * converts that profile into an explainable layout decision.
 */

export type Composition = "landscape" | "ensemble" | "portrait" | "collage" | "square";
export type Region = "left" | "right" | "top" | "bottom" | "centre";

export interface NormalisedPoint {
  x: number;
  y: number;
}

export interface SafeRegion {
  region: Region;
  /** Estimated usable area, normalised from 0 to 1. */
  area: number;
  /** Confidence that text placed here will not obscure important content. */
  confidence: number;
}

export interface VisualProfile {
  version: number;
  composition: Composition;
  focalPoint: NormalisedPoint;
  safeRegions: SafeRegion[];
  confidence: number;
  brightness: number;
  contrast: number;
}

export type ArtworkLayout =
  | "landscape-copy-left"
  | "landscape-copy-right"
  | "portrait-sidecar"
  | "ensemble-title-band"
  | "collage-editorial"
  | "square-editorial"
  | "artwork-centred";

export interface LayoutDecision {
  layout: ArtworkLayout;
  textRegion: Region | "external";
  confidence: number;
  reason: string;
}

const MIN_PROFILE_CONFIDENCE = 0.55;
const MIN_SAFE_REGION_CONFIDENCE = 0.6;
const MIN_SAFE_REGION_AREA = 0.1;

function isUsableRegion(region: SafeRegion): boolean {
  return (
    region.area >= MIN_SAFE_REGION_AREA &&
    region.confidence >= MIN_SAFE_REGION_CONFIDENCE
  );
}

function chooseSafeRegion(regions: SafeRegion[]): SafeRegion | undefined {
  return regions
    .filter(isUsableRegion)
    .sort((a, b) => {
      const scoreA = a.area * a.confidence;
      const scoreB = b.area * b.confidence;
      return scoreB - scoreA;
    })[0];
}

/**
 * Pick a composition from measured image properties.
 * Low-confidence profiles fall back to a centred artwork treatment instead
 * of pretending that the image analysis knows where text belongs.
 */
export function selectArtworkLayout(profile: VisualProfile): LayoutDecision {
  if (
    profile.version < 1 ||
    profile.confidence < MIN_PROFILE_CONFIDENCE ||
    !Number.isFinite(profile.focalPoint.x) ||
    !Number.isFinite(profile.focalPoint.y)
  ) {
    return {
      layout: "artwork-centred",
      textRegion: "external",
      confidence: Math.max(0, Math.min(1, profile.confidence || 0)),
      reason: "Visual profile confidence is too low for a composition-led overlay.",
    };
  }

  if (profile.composition === "portrait") {
    return {
      layout: "portrait-sidecar",
      textRegion: "external",
      confidence: profile.confidence,
      reason: "Portrait artwork is paired with a separate text column to preserve the subject.",
    };
  }

  const safeRegion = chooseSafeRegion(profile.safeRegions);

  if (!safeRegion) {
    return {
      layout: "artwork-centred",
      textRegion: "external",
      confidence: profile.confidence,
      reason: "No sufficiently large, reliable text-safe region was detected.",
    };
  }

  if (profile.composition === "square") {\n    return {\n      layout: "square-editorial",\n      textRegion: safeRegion.region,\n      confidence: Math.min(profile.confidence, safeRegion.confidence),\n      reason: "Square artwork uses a compact editorial frame and a measured text-safe region.",\n    };\n  }\n\n  if (profile.composition === "ensemble") {
    return {
      layout: "ensemble-title-band",
      textRegion: safeRegion.region,
      confidence: Math.min(profile.confidence, safeRegion.confidence),
      reason: "Ensemble artwork keeps the group intact; title information uses the measured safe region.",
    };
  }

  if (profile.composition === "collage") {
    return {
      layout: "collage-editorial",
      textRegion: safeRegion.region,
      confidence: Math.min(profile.confidence, safeRegion.confidence),
      reason: "Collage artwork receives an editorial frame rather than a forced single-subject crop.",
    };
  }

  const copyOnLeft = safeRegion.region === "left" ||
    ((safeRegion.region === "top" || safeRegion.region === "bottom" || safeRegion.region === "centre") && profile.focalPoint.x > 0.56);

  return {
    layout: copyOnLeft ? "landscape-copy-left" : "landscape-copy-right",
    textRegion: copyOnLeft ? "left" : "right",
    confidence: Math.min(profile.confidence, safeRegion.confidence),
    reason: copyOnLeft
      ? "Landscape focal content is weighted right, so copy uses the measured left-side space."
      : "Landscape focal content is weighted left, so copy uses the measured right-side space.",
  };
}
