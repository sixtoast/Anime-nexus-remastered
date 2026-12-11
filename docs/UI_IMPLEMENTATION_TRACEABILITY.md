# UI implementation traceability

## Purpose

This document connects the first implementation decisions to the measured website extractions and the agreed product specifications. It is intended to prevent design decisions from becoming undocumented "vibes".

Primary evidence: [Website reference extraction audit](WEBSITE_REFERENCE_EXTRACTION_AUDIT.md), [Landing page art direction](LANDING_PAGE_ART_DIRECTION.md), and [Anime world experience](ANIME_WORLD_EXPERIENCE.md).

## Reference-to-implementation mapping

| Extracted reference | Verified observation in the audit | Implementation consequence |
|---|---|---|
| MakeMePulse 2019 | Full-screen composition, layered imagery and transition treatment were present in the extracted page/section; full canvas and runtime behaviour was not verified. | Build cinematic transitions as progressive enhancement. Do not require WebGL, sound or an intro gate. |
| Landgoed van Maurik | Instrument Serif + Google Sans; warm natural palette; the `#wensen` section was a dense interactive selection surface; separate sections had very different density. | Allow sections and artwork compositions to use different layout primitives; choices should change the content/state, not merely decorate the page. |
| La Revoltosa | 280 elements and 2,698 declarations in the extracted section; coherent coral/off-white/black identity with expressive type. | Each anime experience needs a coherent, small set of repeated motifs and type rules. Do not copy its colours or fonts as Nexus tokens. |
| The Pudding | Large editorial listing with 350+ elements; neutral foundation and clear story hierarchy. | Discovery must remain scannable and editorially structured after the cinematic opening. |
| Casa Momo | Large statement type, whitespace and restrained photographic/editorial pacing. | Use quiet sections between intense scenes; do not animate every section. |
| Uncommon Studio | Oversized editorial typography, restrained navigation and negative space. | Use scale and placement to create asymmetry rather than random card offsets. |
| Lando Norris | Identity-led hero and distinct content chapters; layered/canvas regions were observed. | Give the opening scene a strong visual anchor and organise the rest of the experience into chapters. |

The audit's limitations remain binding: an extraction is not proof of complete JavaScript, WebGL, physics, video or accessibility behaviour. Runtime patterns must be implemented and tested independently.

## First code foundation: deterministic artwork layout selection

Added `lib/visual-layout.ts`.

The module accepts a versioned visual profile from a future local image-analysis/ingest step and chooses an explainable layout:

- Landscape: place copy opposite the measured focal content, but only where a sufficiently large and confident safe region exists.
- Portrait: use a separate text column rather than covering the subject.
- Ensemble: preserve the group composition and use a measured title-safe region.
- Collage: use an editorial composition rather than forcing a single-subject crop.
- Low-confidence or unsafe profile: use a centred-artwork fallback with text outside the image.

The thresholds are conservative starting values, not empirically validated image-analysis accuracy. They must be tuned against a reviewed sample set before catalogue-wide use.

This code does not analyse images yet. It consumes a profile; the local OpenCV/metadata pipeline that produces the profile is a later implementation step. No model inference, paid API or runtime token use is involved.

## Verification

The accompanying unit tests cover the core deterministic decisions. Run with:

```bash
npm run test:visual
npm run typecheck
npm run build
```

The visual module is a foundation, not a completed adaptive anime page. The landing page still needs its own art-directed implementation and real, rights-reviewed artwork before it can be considered visually complete.


## Motion foundation

The landing page now has an optional CSS scroll-reveal layer for its major editorial chapters. It uses the browser's view timeline behind feature detection and only runs when the operating system has not requested reduced motion. Unsupported browsers keep the complete static layout; motion is not required to understand or navigate the page.

The reveal animates only opacity and transform. The discovery-row hover treatment also uses transform rather than animating padding, avoiding a layout change on hover. This follows the performance and accessibility guidance in [MDN's CSS performance guide](https://developer.mozilla.org/en-US/docs/Learn_web_development/Extensions/Performance/CSS) and [Chrome's scrollytelling guidance](https://developer.chrome.com/docs/modern-web-guidance/guides/ui-behaviors/scrollytelling).

This is an enhancement to the existing landing page, not a recreation of MakeMePulse's runtime. The extracted reference establishes visual ambition and pacing; the browser APIs and fallbacks are implemented and verified separately.


## Local image-analysis pipeline

Added `scripts/analyse_artwork.py` with Pillow as its only runtime dependency. It runs during asset preparation, not during page visits, and writes a JSON sidecar containing the renderer's versioned `VisualProfile`, source dimensions/checksum, a compact palette and method limitations.

The measurements include luminance, contrast, edge density, a contrast/chroma saliency proxy, weighted focal-point estimate and candidate safe regions. Automatic composition is restricted to aspect-ratio categories (landscape, portrait, square). Ensemble and collage require a human-reviewed override; the script does not claim to detect characters or groups.

The thresholds are explicitly provisional. A safe region is a candidate, not a guarantee. The profile records limitations and a technical quality score; it does not establish rights, identify spoilers, or infer emotion/story meaning. See [Local artwork analysis](LOCAL_ARTWORK_ANALYSIS.md) for the command, schema and validation plan.

The TypeScript selector now supports square artwork and preserves the exact measured safe-region position, including top, bottom and centre. The test suite covers those cases. This avoids the earlier mistake of turning a measured top-safe region into a left-side overlay.
