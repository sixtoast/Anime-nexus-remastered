import type { CatalogueArtworkRef } from "./catalogue-artwork.ts";

/**
 * Human-maintained association between canonical AniList IDs and reviewed local
 * artwork. Keep empty until an asset has passed rights, spoiler and visual review.
 * Never populate this from provider cover URLs or guessed filenames.
 */
export const ANIME_ARTWORK_INDEX: Readonly<Record<number, CatalogueArtworkRef>> = {};
