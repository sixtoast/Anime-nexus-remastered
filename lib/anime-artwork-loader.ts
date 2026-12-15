import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ANIME_ARTWORK_INDEX } from "./anime-artwork-index";
import { parseArtworkManifest, resolveCatalogueArtwork } from "./catalogue-artwork";
import type { ArtworkResolution } from "./catalogue-artwork";

/**
 * Loads the locally generated manifest on the server. Missing or malformed
 * manifests deliberately return null; provider artwork is never a fallback.
 *
 * This loader exposes only approved artwork to its callers. Unavailable
 * resolutions are intentionally collapsed to null at this boundary.
 */
export async function getAnimeArtwork(
  anilistId: number,
): Promise<Extract<ArtworkResolution, { status: "approved" }> | null> {
  const reference = ANIME_ARTWORK_INDEX[anilistId];
  if (!reference) return null;

  try {
    const raw = await readFile(join(process.cwd(), "public", "artwork", "artwork-manifest.json"), "utf8");
    const manifest = parseArtworkManifest(JSON.parse(raw) as unknown);
    if (!manifest) return null;
    const result = resolveCatalogueArtwork(reference, manifest);
    return result.status === "approved" ? result : null;
  } catch {
    return null;
  }
}
