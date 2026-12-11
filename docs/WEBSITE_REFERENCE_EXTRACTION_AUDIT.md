# Website Reference Research and MiroMiro Extraction Audit

## Status

**Research and selected live-page extractions completed; UI development not started.**

This document records what was actually inspected through MiroMiro, what the extraction could and could not establish, and the design principles to carry into Anime Nexus Remastered. The supplied research brief is treated as a candidate list, not as proof that every described interaction was independently verified.

MiroMiro extraction previews are diagnostic references. Do not paste extracted code wholesale into Anime Nexus. Site copy, imagery, logos, fonts and other assets remain the property of their respective owners. Recreate transferable principles with original layouts and assets.

## Scope and method

Selected public pages were inspected using MiroMiro's live-page section/style extraction. The extraction provides a rendered section, computed styles/tokens and a preview. It does **not** guarantee that it captures the complete JavaScript, WebGL, canvas, physics, video or scroll interaction system.

The following candidates were attempted:

- Zirconia — https://zirconia.mesenka.com
- Landgoed van Maurik — https://landgoedvanmaurik.nl
- Bruno Simon — https://bruno-simon.com
- The Deep Sea — https://neal.fun/the-deep-sea
- The Pudding — https://pudding.cool
- Casa Momo — https://www.casamomo.at
- La Revoltosa — https://larevoltosa.es

Additional previously inspected references retained in the project direction:

- MakeMePulse 2019 — https://2019.makemepulse.com/
- Lando Norris — https://landonorris.com
- Uncommon Studio — https://uncommonstudio.com.au

No assets were copied into the project.

## Extraction results

### 1. La Revoltosa — strongest extracted art-direction reference

**Live site:** https://larevoltosa.es  
**MiroMiro preview:** https://miromiro.app/p/b90b61e6af6ad576  
**Extracted section:** `section.all-components`  
**Extraction signal:** 95% styled coverage; 280 elements and 2,698 declarations reported.

Observed from the extraction:
- A single large, highly art-directed section with a substantial number of visual and layout declarations.
- A strong palette led by coral red (`#fe3e29`), warm off-white (`#f4f2ea`) and black.
- Detected type families: Teko, Vulf Mono and GT America.
- Large display type (including 72px and 120px values), generous spacing and rounded visual motifs.

Design value:
- A page can communicate a distinctive personality through typography, palette, illustration and composition working together.
- Brand storytelling can be expressed through the interface's visual language rather than through generic product cards.
- The lesson for Anime Nexus is not to make every anime page playful or use this palette; it is to let each experience have a coherent art direction with a few strong, repeated motifs.

Caveat:
- The extraction measured the section's styles and structure. It does not independently verify every animation or the full behaviour described in secondary research.

### 2. Landgoed van Maurik — strongest spatial and interactive-layout reference

**Live site:** https://landgoedvanmaurik.nl  
**Hero preview:** https://miromiro.app/p/a6e7ba53dcc42689  
**Interactive selection section preview:** https://miromiro.app/p/9581e68aa6a31744  
**Before/after section preview:** https://miromiro.app/p/da3747a870001925

Extracted sections included:
- `section.absolute` — “Ontdek. Zie. Ontwikkel.”
- `#intro` — “Twee plekken. Eén rivier.”
- `#wensen` — “Wat zoek jij?”
- `#hoe-het-werkt` — “Van wens tot plek.”
- `#impressie` — “Zie het voor je.”
- `#het-anker` and other supporting sections.

Observed from the selected sections:
- Instrument Serif paired with Google Sans.
- Warm natural neutrals, deep green/charcoal and restrained earthy accents.
- Large responsive headings using clamp-based sizing.
- The `#wensen` section was a substantial interactive-selection composition (151 elements; 100% styled coverage).
- The `#impressie` before/after section was much smaller and more focused (16 elements; 93% styled coverage).

Design value:
- Treat the environment as a meaningful navigation and storytelling surface, not just a background image.
- Let the user make a choice that changes what they see.
- Use a clear progression from introduction, to exploration, to practical detail.
- Distinct sections can have very different density and scale while still sharing one art direction.

Caveat:
- These extractions establish the section structure and computed styling, not the complete 3D flight, map, drag or reduced-motion implementation. Those behaviours require separate runtime inspection and device testing before we use them as engineering precedents.

### 3. The Pudding — strongest editorial catalogue reference

**Live site:** https://pudding.cool  
**Homepage listing preview:** https://miromiro.app/p/a64d97ab963eb39d  
**Intro/header preview:** https://miromiro.app/p/be1396ef90883e18

Extracted page structure:
- Intro/header section describing the publication as a place for visual essays.
- A large story listing (`ul.svelte-lc01k1`) with 350+ elements in the initial extraction.
- A load-more region and a distinct footer.

Observed from the extraction:
- The listing gives stories an editorial identity and hierarchy rather than treating every item as an interchangeable tile.
- The page uses restrained typography and neutral foundations, with individual story identifiers/accents supplying variation.
- The listing extraction reported 100% styled coverage and 731 declarations.

Design value:
- A discovery catalogue needs strong editorial hierarchy and useful scanning, not only cinematic hero art.
- Story/item identity should survive at index level: title, premise and visual hook need to remain legible.
- A catalogue can transition from expressive featured content into a more structured browsing surface.

Caveat:
- The homepage extraction is not an inspection of every individual interactive essay. Individual Pudding stories should be treated as separate case studies if a particular interaction becomes relevant.

### 4. Casa Momo — strongest restrained photographic/editorial reference

**Live site:** https://www.casamomo.at  
**Hero preview:** https://miromiro.app/p/931444d079101d2e  
**Large statement section preview:** https://miromiro.app/p/7b1cc0083b31b80e

Extracted page structure included a restrained header, a CASA MOMO opening section, a large editorial statement, apartment content and a personal introduction.

Observed from the extraction:
- Warm cream (`#fff0ca`), near-black and muted terracotta tones.
- Inter was detected among the font declarations; some font-family values were incomplete or inherited, so do not treat the extraction as a definitive font inventory.
- Large statement typography and substantial vertical spacing.
- The `#bigtext` section uses whitespace and type scale rather than many decorative elements.

Design value:
- Not every section needs cinematic motion. Stillness and whitespace can create contrast and make the next visual moment feel more important.
- A photographic section can carry atmosphere without a heavy interface layered over it.
- Use quiet sections as pacing between visually intense sequences.

Caveat:
- This is a hospitality/brochure site. Its sparse information density cannot be transferred directly to an anime detail page with cast, episodes, relations and watch actions.

### 5. Zirconia — extracted page did not match the supplied description

**Live site:** https://zirconia.mesenka.com  
**MiroMiro preview:** https://miromiro.app/p/1f3864533b255183  
**Extracted selector:** `#stage`  
**Extraction signal:** 100% styled coverage; approximately 390 elements and 1,874 declarations reported.

Observed from the live extraction:
- The extracted content was headed around “What supports this smile” and contained a schematic/illustration-oriented explanation.
- Georgia and inherited typography were detected.
- The measured colours included warm off-white (`rgb(247, 243, 236)`), dark blue-grey (`rgb(29, 43, 64)`), muted gold, blue-grey and plum.
- The extracted content did **not** establish the crystal-lattice hero described in the supplied research brief.

Decision:
- Keep the page as a possible reference for restrained colour harmony and editorial illustration only.
- Do not use the claimed generative crystal interaction as a verified reference unless it is independently observed on the current live page.

### 6. Bruno Simon — extraction was insufficient to validate the 3D experience

**Live site:** https://bruno-simon.com  
**MiroMiro preview:** https://miromiro.app/p/b1b083966b300a94

Observed from the extraction:
- MiroMiro returned the page body with only eight elements and 86% styled coverage.
- It detected Nunito, Amatic SC and Pally-Medium, but no meaningful section list or interactive scene structure.

Decision:
- This is a useful conceptual reference for experiential navigation and playful interaction, but the extraction did not inspect its 3D world, controls or physics.
- Do not treat the extracted CSS as evidence of how its core experience is implemented.
- For Anime Nexus, borrow the idea that discovery can feel interactive; do not turn basic catalogue navigation into a compulsory game.

### 7. The Deep Sea — no usable MiroMiro hero returned

**Live site:** https://neal.fun/the-deep-sea

MiroMiro returned “No hero section found”. No usable extraction preview was produced.

Decision:
- Retain The Deep Sea as a conceptual reference for scroll progression and depth-as-metaphor, based on the supplied research brief.
- It is **not** a measured MiroMiro reference in this audit. Do not quote token values or claim the extraction verified its implementation.

## Previously inspected references retained

### MakeMePulse 2019

**Live site:** https://2019.makemepulse.com/  
**Extracted page preview:** https://miromiro.app/p/pg-051623aa6594eda7  
**Extracted section preview:** https://miromiro.app/p/dec3dfe6e941349a

This remains the primary cinematic reference by user preference. The earlier extraction showed a full-screen immersive composition, layered imagery, custom cursor elements, animated transitions, a sound/intro treatment and Gotham typography. It is a reference for cinematic pacing and visual ambition, not a template to copy. The extraction does not prove that all canvas/WebGL/JavaScript behaviour was captured.

### Lando Norris

**Live site:** https://landonorris.com  
**Preview:** https://miromiro.app/p/054dc327c02b1c5f

The earlier hero extraction reported 98% styled coverage and Mona Sans Variable. It showed a large identity treatment, a race-information module and layered/canvas visual regions, with other page sections for history, helmets and partnerships. Useful for staged identity-led hero composition and distinct content chapters.

### Uncommon Studio

**Live site:** https://uncommonstudio.com.au  
**Preview:** https://miromiro.app/p/9cbe76706b0b0de4

The earlier hero extraction reported 100% styled coverage and detected Neue Montreal and Karla. Useful for oversized editorial typography, restrained navigation, negative space and asymmetric hierarchy.

## Synthesis: what Anime Nexus should take from this

The references should not collapse into one visual style. Anime Nexus needs two related but distinct design systems:

### A. Landing page: editorial discovery with cinematic punctuation

- Use Uncommon Studio and The Pudding for hierarchy, asymmetry and catalogue readability.
- Use MakeMePulse and Lando Norris for scene-setting, transitions and a strong opening identity.
- Use Casa Momo as a reminder to create quieter sections and visual breathing room.
- Use La Revoltosa as a reference for cohesive art direction, distinctive type and personality.
- Use Landgoed van Maurik for progressive exploration and meaningful user choices.

The landing page should alternate visual intensity and clarity: an authored opening scene, distinctive featured discovery, editorial collections, useful browse controls and quieter intervals. It must remain a discovery product, not a cinematic intro that users have to endure before finding anime.

### B. Anime detail pages: enter a title-specific world

- MakeMePulse supplies the strongest reference for cinematic pacing and the feeling of entering an experience.
- Landgoed van Maurik suggests that an environment can become an exploration surface.
- La Revoltosa suggests that a coherent motif, palette and typographic voice can make an experience feel authored.
- Casa Momo demonstrates the value of restraint between richer scenes.
- The Pudding suggests ways to present deeper information as a sequence of clear, readable editorial chapters.

Each anime should have its own composition derived from approved artwork and actual image composition. The result must not be a generic dark template with a different poster.

## Engineering principles

1. **Composition before effects.** A strong layout must work as a still image before animation is added.
2. **Motion with a job.** Every transition must reveal, connect, orient or emphasise something. Remove motion that does none of these.
3. **Local and deterministic first.** Analyse approved artwork with local image processing; store focal points, palette, contrast, negative space and composition metadata. Do not use paid AI inference or recurring model calls for UI generation.
4. **Progressive enhancement.** A static, complete page is the baseline. Scroll-scrub media, hover previews and advanced effects enhance it when supported.
5. **Responsive by composition.** Desktop, tablet and mobile need intentional arrangements, not only scaled dimensions.
6. **Accessible controls.** No forced sound, no hover-only essential information, keyboard/touch alternatives, adequate contrast and reduced-motion fallbacks.
7. **Performance budgets.** Avoid requiring WebGL. Use it only where a measured benefit justifies the cost and provide a non-WebGL path. Lazy-load media, cap preview resources and stop off-screen work.
8. **Rights and provenance.** A public URL is not a licence. Do not copy third-party images, video, fonts, code, logos or text. Verify permission for any media that will be processed, hosted or embedded.
9. **Originality.** Transfer principles and interaction patterns, not page layouts or branded visual assets.
10. **Truthful evidence.** Keep measured extraction findings separate from claims in secondary research. A failed or thin extraction is not proof that a site lacks a feature.

## Reference priority for design work

| Priority | Reference | Best use |
|---|---|---|
| 1 | MakeMePulse 2019 | Cinematic art direction, transitions and immersive pacing |
| 2 | Landgoed van Maurik | Environment-led exploration and progressive interaction |
| 3 | La Revoltosa | Distinctive visual identity, typography and cohesive motifs |
| 4 | Uncommon Studio | Asymmetric editorial landing-page hierarchy |
| 5 | The Pudding | Readable discovery catalogue and information storytelling |
| 6 | Lando Norris | Identity-led hero and chapter-based page rhythm |
| 7 | Casa Momo | Restraint, whitespace and photographic pacing |
| 8 | The Deep Sea | Scroll-story concept; not extracted successfully |
| 9 | Bruno Simon | Experiential navigation concept; extraction insufficient |
| 10 | Zirconia | Colour/illustration reference only; supplied hero description not verified |

## MiroMiro limitations and usage

- A successful extraction means MiroMiro could resolve a page/section's rendered structure and styles; it does not mean it reconstructed the full runtime experience.
- Bruno Simon returned a thin body-only extraction. The Deep Sea returned no usable hero. Zirconia's extracted content differed from the supplied description.
- The Landgoed, Pudding and Casa Momo follow-up section extractions provided useful additional layout detail.
- The final MiroMiro usage report during this audit showed 110 of 300 monthly credits remaining. Further extraction was stopped rather than spending credits on low-value or duplicate inspections.

## Gate before UI implementation

UI development can begin only after the product team agrees on:
- The landing page's information hierarchy and core discovery tasks.
- The distinction between landing-page editorial art direction and per-anime world art direction.
- A small set of original layout primitives and responsive composition rules.
- The local artwork-analysis profile and fallback behaviour.
- Motion, media, rights, accessibility and performance acceptance criteria.

The next step is to turn this synthesis into a small number of original low-fidelity composition explorations, then validate those before implementing the UI. No reference site's extracted code should become the product implementation.
