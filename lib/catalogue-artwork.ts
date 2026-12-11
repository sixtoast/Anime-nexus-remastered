import type { VisualProfile } from "./visual-layout.ts";

export type ArtworkRole = "key-visual" | "poster" | "character" | "ensemble" | "background";

export interface CatalogueArtworkRef {
  assetPath: string;
  sha256?: string;
  role: ArtworkRole;
  alt: string;
}

export interface ArtworkManifestEntry {
  assetPath: string;
  sha256: string;
  visualProfile: VisualProfile;
  rightsReview: {
    status: string;
    basis: string | null;
    attribution: string | null;
    approvedForUse: boolean;
  };
  spoilerReview: {
    status: string;
    reviewedAt: string | null;
  };
  visualReview: {
    status: string;
    compositionWasOverridden: boolean;
  };
}

export interface ArtworkManifest {
  schemaVersion: 1;
  assets: ArtworkManifestEntry[];
}

export type ArtworkResolution =
  | {
      status: "approved";
      src: string;
      alt: string;
      role: ArtworkRole;
      profile: VisualProfile;
      sha256: string;
    }
  | {
      status: "unavailable";
      reason:
        | "invalid-reference"
        | "not-in-manifest"
        | "checksum-mismatch"
        | "rights-not-approved"
        | "spoiler-not-reviewed";
    };

const COMPOSITIONS = new Set(["landscape", "portrait", "square", "ensemble", "collage"]);
const ROLES = new Set<ArtworkRole>(["key-visual", "poster", "character", "ensemble", "background"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSafeAssetPath(path: unknown): path is string {
  return typeof path === "string" &&
    path.length > 0 &&
    !path.startsWith("/") &&
    !path.includes("\\") &&
    !path.split("/").some((part) => part === "" || part === "." || part === "..");
}

function isVisualProfile(value: unknown): value is VisualProfile {
  if (!isRecord(value) || !isRecord(value.focalPoint) || !Array.isArray(value.safeRegions)) return false;
  return typeof value.version === "number" &&
    typeof value.composition === "string" &&
    COMPOSITIONS.has(value.composition) &&
    typeof value.focalPoint.x === "number" &&
    typeof value.focalPoint.y === "number" &&
    typeof value.confidence === "number" &&
    typeof value.brightness === "number" &&
    typeof value.contrast === "number";
}

/** Validate the versioned ingest manifest at the boundary; never trust parsed JSON by assertion. */
export function parseArtworkManifest(input: unknown): ArtworkManifest | null {
  if (!isRecord(input) || input.schemaVersion !== 1 || !Array.isArray(input.assets)) return null;

  const seen = new Set<string>();
  const assets: ArtworkManifestEntry[] = [];

  for (const candidate of input.assets) {
    if (!isRecord(candidate) ||
      !isSafeAssetPath(candidate.assetPath) ||
      typeof candidate.sha256 !== "string" ||
      !/^[a-f0-9]{64}$/i.test(candidate.sha256) ||
      !isVisualProfile(candidate.visualProfile) ||
      !isRecord(candidate.rightsReview) ||
      typeof candidate.rightsReview.status !== "string" ||
      typeof candidate.rightsReview.approvedForUse !== "boolean" ||
      !isRecord(candidate.spoilerReview) ||
      typeof candidate.spoilerReview.status !== "string" ||
      !isRecord(candidate.visualReview) ||
      typeof candidate.visualReview.status !== "string" ||
      typeof candidate.visualReview.compositionWasOverridden !== "boolean") {
      return null;
    }

    if (seen.has(candidate.assetPath)) return null;
    seen.add(candidate.assetPath);

    assets.push({
      assetPath: candidate.assetPath,
      sha256: candidate.sha256,
      visualProfile: candidate.visualProfile,
      rightsReview: {
        status: candidate.rightsReview.status,
        basis: typeof candidate.rightsReview.basis === "string" ? candidate.rightsReview.basis : null,
        attribution: typeof candidate.rightsReview.attribution === "string" ? candidate.rightsReview.attribution : null,
        approvedForUse: candidate.rightsReview.approvedForUse,
      },
      spoilerReview: {
        status: candidate.spoilerReview.status,
        reviewedAt: typeof candidate.spoilerReview.reviewedAt === "string" ? candidate.spoilerReview.reviewedAt : null,
      },
      visualReview: {
        status: candidate.visualReview.status,
        compositionWasOverridden: candidate.visualReview.compositionWasOverridden,
      },
    });
  }

  return { schemaVersion: 1, assets };
}

/**
 * Resolve a catalogue reference only when its checksum matches and both rights
 * and spoiler reviews explicitly approve display. Unknown is never treated as safe.
 */
export function resolveCatalogueArtwork(
  reference: CatalogueArtworkRef,
  manifest: ArtworkManifest,
): ArtworkResolution {
  if (!isSafeAssetPath(reference.assetPath) ||
    typeof reference.alt !== "string" ||
    reference.alt.trim().length === 0 ||
    !ROLES.has(reference.role) ||
    (reference.sha256 !== undefined && !/^[a-f0-9]{64}$/i.test(reference.sha256))) {
    return { status: "unavailable", reason: "invalid-reference" };
  }

  const asset = manifest.assets.find((candidate) => candidate.assetPath === reference.assetPath);
  if (!asset) return { status: "unavailable", reason: "not-in-manifest" };
  if (reference.sha256 && reference.sha256.toLowerCase() !== asset.sha256.toLowerCase()) {
    return { status: "unavailable", reason: "checksum-mismatch" };
  }
  if (asset.rightsReview.status !== "approved" || !asset.rightsReview.approvedForUse) {
    return { status: "unavailable", reason: "rights-not-approved" };
  }
  if (asset.spoilerReview.status !== "safe") {
    return { status: "unavailable", reason: "spoiler-not-reviewed" };
  }

  return {
    status: "approved",
    src: `/${reference.assetPath.split("/").map(encodeURIComponent).join("/")}`,
    alt: reference.alt,
    role: reference.role,
    profile: asset.visualProfile,
    sha256: asset.sha256,
  };
}
