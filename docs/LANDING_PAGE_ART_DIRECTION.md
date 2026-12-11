# Landing Page Art Direction and Reference Study

## Status

**Direction agreed; implementation pending.** This document records the asymmetric landing-page direction and a small reference study. The inspected sites are inspiration for composition and interaction, not designs to copy.

## Product direction

The Anime Nexus landing page should use a deliberate asymmetric editorial composition rather than a conventional, evenly spaced dashboard or uniform card grid.

Asymmetry must be purposeful:
- Establish one dominant visual anchor and supporting secondary anchors.
- Vary section widths, image scale, alignment, density and whitespace.
- Allow selected artwork to overlap or break the grid where it improves the composition.
- Use typography as a structural element, not merely labels above cards.
- Create a distinct visual rhythm as users move down the page.
- Keep navigation and core actions discoverable despite the unconventional composition.
- Avoid random offsets, arbitrary card sizes and asymmetry that damages scanning or usability.

The landing page has its own identity: it introduces the Anime Nexus catalogue and discovery experience. Opening an anime transitions into that anime's separate, title-specific world experience (specified in `ANIME_WORLD_EXPERIENCE.md`).

## Responsive rules

- Desktop may use a broad editorial grid with intentionally unequal columns, overlapping media and offset sections.
- Tablet should simplify the grid while preserving hierarchy and visual rhythm.
- Mobile must be composed deliberately, not treated as a desktop screenshot cropped to a narrow width.
- Reorder content when needed so reading order, focus order and visual order remain coherent.
- Keep touch targets, text contrast, keyboard access and reduced-motion behaviour accessible.
- Motion should clarify transitions and relationships, not exist as decoration that slows the page.

## MiroMiro reference inspection

MiroMiro was used to inspect live page structure, computed styles, section composition and available design tokens. The extracted code is a diagnostic/reference artefact only; do not paste it wholesale into Anime Nexus. Site text, imagery, logos and other brand assets belong to their respective owners.

### 1. Lando Norris — https://landonorris.com

- Awwwards recognition is documented in the external award/research references listed below.
- The inspected home hero uses a staged, scroll-led composition with a large central identity treatment, a race information module and layered/canvas visual regions.
- The page exposes distinct sections for a horizontal track/history sequence, on-track/off-track content, helmet collection and partnerships.
- MiroMiro extraction reported 98% styled coverage for the selected hero section. Detected type included Mona Sans Variable; measured hero colours included `#535450`, `#282c20` and `#f4f4ed`. These are observations of the inspected page, not proposed Anime Nexus brand tokens.
- Useful lessons: make the hero feel like an authored scene; use scroll to reveal a sequence; give different content categories different spatial treatments; use large typography and a small number of strong anchors.
- Preview of the extracted section: https://miromiro.app/p/054dc327c02b1c5f

### 2. Uncommon Studio — https://uncommonstudio.com.au

- The site is referenced as an Awwwards-recognised studio site in the external research references below.
- The inspected hero uses oversized editorial typography ("Love to the hidden"), a featured-project label, a restrained navigation layer and a scroll invitation.
- The wider page moves from the hero into work thumbnails and deeper content sections rather than presenting everything as equal cards.
- MiroMiro reported 100% styled coverage for the extracted hero. Detected type included Neue Montreal and Karla; the observed palette was predominantly charcoal, off-white and grey. These are observations, not Anime Nexus tokens.
- Useful lessons: asymmetry can come from scale, placement and hierarchy rather than visual clutter; let one typographic statement dominate; keep supporting controls quiet.
- Preview of the extracted section: https://miromiro.app/p/9cbe76706b0b0de4

### Inspection limitation

A third candidate, Siena Film Foundation, did not return a usable hero through MiroMiro (the extraction reported that no hero section was found). It is not included as a measured reference. The study therefore relies on the two successful live extractions above rather than pretending every attempted inspection worked.

## Design principles to carry into Anime Nexus

1. **Editorial asymmetry:** unequal columns, staggered blocks and deliberate negative space.
2. **Artwork-led composition:** use real anime artwork as a structural visual anchor, not a generic thumbnail inside a card.
3. **Typographic identity:** strong display typography with restrained supporting metadata.
4. **Scroll as progression:** reveal new content in a coherent sequence; avoid motion that blocks navigation or reading.
5. **Distinct content treatments:** featured anime, continue watching, discovery collections, seasonal highlights and personal activity should not all look like identical cards.
6. **Performance restraint:** prefer CSS transforms, opacity and carefully bounded media; do not require WebGL or expensive runtime effects to make the page feel premium.
7. **Originality:** borrow principles, not site-specific layouts, copy, logos, imagery or branded assets.

## Proposed landing-page composition (exploration, not final wireframe)

- An asymmetric opening scene with a strong visual anchor and an oversized editorial statement.
- A featured/discovery region with one dominant anime feature and smaller supporting selections.
- A horizontal or staggered continuation area for personal activity, where relevant to the signed-in state.
- A visually distinct seasonal/current section.
- A browse/discovery index that becomes more structured for efficient scanning.
- A final navigation/discovery close that does not feel like a generic dashboard footer.

The exact order and modules should be validated against real product priorities and actual available catalogue data. Do not invent personalised sections for signed-out or cold-start users.

## Awwwards reference links

These are external reference/discovery links; award status and dates should be rechecked against the original Awwwards entry before being repeated in public-facing copy:
- Awwwards — Lando Norris site: https://www.awwwards.com/sites/lando-norris.html
- Awwwards — annual awards: https://www.awwwards.com/annual-awards/winners
- Uncommon Studio: https://uncommonstudio.com.au/

## Acceptance criteria

- The landing page is visibly asymmetric but still easy to understand and navigate.
- At least three major sections use meaningfully different compositions.
- Artwork and typography create hierarchy without relying on a uniform grid of cards.
- Mobile has a considered composition and reading order of its own.
- Layout remains useful with missing artwork, slow networks, reduced motion and signed-out users.
- No paid AI inference, AI API calls or token usage is required to generate the landing-page layout.


## Expanded cinematic and editorial reference study

The reference study has been expanded with selected live-page MiroMiro extractions, measured section findings, preview links, extraction limitations and an implementation gate. See [Website Reference Research and MiroMiro Extraction Audit](WEBSITE_REFERENCE_EXTRACTION_AUDIT.md).

The current synthesis is deliberately not a single visual recipe:
- MakeMePulse is the primary cinematic pacing and immersion reference.
- Uncommon Studio and The Pudding inform editorial hierarchy and discovery readability.
- La Revoltosa informs cohesive visual identity and expressive typography.
- Landgoed van Maurik informs progressive exploration and environment-led interaction.
- Casa Momo informs visual restraint and pacing between intense sections.
- Lando Norris informs identity-led hero composition and chapter rhythm.

The landing page should combine editorial discovery with cinematic punctuation. It must not become a full-screen intro that delays search, browsing or other core tasks. The extracted styles are evidence about those sites only; they are not Anime Nexus design tokens.
