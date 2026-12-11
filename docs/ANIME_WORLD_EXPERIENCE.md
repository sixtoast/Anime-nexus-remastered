# Anime World Experience and Media System

## Status

**Product direction agreed; not implemented.** This document records the intended experience and engineering constraints. It is not evidence that media sources, rights, processing or UI components are already available.

## Product goal

Anime detail pages should feel like entering the anime's world. The visual experience must be distinctive per title, driven by suitable artwork and footage, while remaining fast, responsive, accessible and usable without paid AI services.

The system must not depend on paid AI APIs, cloud model inference, token consumption or recurring AI usage to analyse media or generate layouts. Prefer deterministic local processing, metadata, curated rules and reusable UI primitives.

## 1. Adaptive anime layouts

The page must not be a single fixed template with a different background image. Build a reusable world renderer that can compose and adapt layout primitives based on available media and its visual composition.

### Inputs

- Anime identity and catalogue metadata, with source provenance.
- Approved key visuals, promotional artwork, character/group artwork and backgrounds.
- A visual profile computed through deterministic image processing.
- Optional approved OP, ED and promotional-video sequences.
- User device capabilities, viewport, input method and motion preferences.

### Local visual profile

Where possible, analyse media during catalogue preparation or ingestion, not on every page view. Store a versioned profile containing:

- Dominant and accent colours, brightness and contrast.
- Aspect ratio, dimensions and image orientation.
- Focal-point estimates and subject/region bounding boxes where available.
- Negative-space estimates and likely text-safe regions.
- Composition category such as landscape, ensemble, portrait or collage.
- Confidence/quality indicators and manual overrides.

Use ordinary image processing and computer-vision tools locally. A vision-language model is not required. Do not treat image-derived observations as confirmed story, genre or emotional facts.

### Renderer behaviour

- Select and combine layouts based on the actual media composition.
- Preserve group artwork and character relationships when that is the strongest source image.
- Position titles and controls in genuinely available negative space; do not obscure important subjects.
- Adapt typography, palette, framing, decorative motifs and transitions to the visual material.
- Allow deliberate composition changes between major scenes, not continuous jitter as every frame changes.
- Provide a static-artwork fallback when no suitable video exists.
- Support desktop and mobile compositions independently; do not simply crop desktop layouts.
- Respect reduced-motion preferences, low-power devices, accessibility contrast, keyboard navigation and touch input.
- Avoid generic dashboard cards, gratuitous glass effects and repetitive genre stereotypes.

The same anime may have several visual modes. Genre may inform a design choice, but must not dictate it.

## 2. Scroll-scrub media experience

### Preferred media sources

Discover candidate footage in this order, subject to availability and rights:

1. Anime opening sequences (OP).
2. Anime ending sequences (ED).
3. Official promotional videos (PV), trailers or other authorised promotional footage.

AniList and Jikan may help discover trailer/video identifiers and metadata. AnimeThemes may help discover OP/ED records. A provider's video link is discovery metadata, not a licence to download, modify, host, redistribute or embed the video. Verify the terms and permissions for each source and intended use before processing or serving it.

Do not scrape arbitrary video platforms, rip streams, bypass access controls or assume that publicly viewable footage is reusable. If rights are unclear, do not ingest or host the footage. Prefer permitted embeds where their terms allow them; otherwise use approved still artwork and CSS effects.

### Suitability gate

Do not use the first available video automatically. Each candidate must be assessed for:

- Permission and usage rights for the intended delivery method.
- Stable source availability and technical accessibility.
- Resolution, compression, aspect ratio and visual quality.
- Composition and focal-point stability.
- Whether representative frames look good when paused.
- Motion that remains coherent when scrubbed forwards and backwards.
- Excessive credits, subtitles, logos, promotional text or hard cuts.
- Spoiler risk, including later-season or plot-revealing material.
- Clip length and whether a useful segment can be selected without awkward repetition.
- Mobile performance and reasonable processing/storage cost.

A human review/approval path is required for rights, spoiler safety and borderline suitability. Automated checks are triage, not legal clearance or a guarantee that a clip is spoiler-free.

### Scrubbing modes

Support two processing/rendering strategies and select based on measured quality and resource cost:

- **Video seeking:** use a permitted, optimised video where browser seeking is smooth enough. Map scroll progress to the selected clip's playback time.
- **Frame sequence:** extract a curated sequence locally with FFmpeg where precise reversible scrubbing is more reliable. Optimise dimensions, image format and frame count.

Do not assume normal video playback performance guarantees smooth seeking. Benchmark both strategies on representative low- and mid-range mobile devices, including reverse scrubbing.

### Scroll interaction

- A defined scroll segment controls progress through the selected clip.
- Scrolling forward advances; scrolling backward reverses.
- When scrolling stops, the visual holds its current frame.
- Scene/layout changes happen at intentional composition keyframes.
- Do not cause layout shifts, scroll trapping or unexpected page jumps.
- Provide a visible and accessible non-scroll alternative where practical.
- Pause or release media work when it is off-screen, the page is hidden, or the user has reduced motion enabled.
- If media fails, falls behind or is unsupported, transition to its poster/still artwork gracefully.

### Spoiler policy

- Prefer opening/ending sequences and official promotional footage that do not reveal major plot developments.
- Store season/episode context and spoiler classification when known.
- Do not use later-season footage on an early-season detail experience without explicit spoiler-safe justification.
- Unknown spoiler status must not be treated as safe. Use a reviewed still fallback until approved.

## 3. Modal thumbnail live previews

Media thumbnails used to represent anime or media inside modal surfaces should behave like a restrained live-preview thumbnail, inspired by Apple-style Live video previews.

### Desktop pointer behaviour

- Show a poster/still image by default.
- Start a short, muted, silent preview only while the user's mouse pointer hovers over the thumbnail.
- Stop playback immediately when the pointer leaves; return to the poster.
- Loop only a short approved preview segment where looping does not create an awkward cut.
- Do not show audio, autoplay sound, or force the user to watch a preview.
- Do not start previews merely because the modal opens or the thumbnail enters the viewport.
- Do not compete with the main scroll-scrub experience.

### Touch, keyboard and accessibility

- Touch devices have no hover: keep the poster still. Do not automatically play previews on touch or tap.
- Tapping/clicking the thumbnail performs its normal selection/open action, not an unexpected preview.
- Keep controls and focus behaviour accessible. A preview is decorative and must not be the only way to understand or select the item.
- Respect reduced-motion settings by disabling animated previews and retaining the poster.
- Ensure preview playback is muted and does not steal focus.

### Performance

- Use a poster as the initial visual and avoid downloading full video files for every thumbnail.
- Lazy-load preview media only when useful; use short, low-resolution preview assets and appropriate preload settings.
- Limit simultaneous previews to one per interface region (ideally one globally); stop the previous preview when another begins.
- Pause and release resources on pointer leave, modal close, route change, document visibility change and component unmount.
- Avoid loading previews for off-screen thumbnails.
- Provide a reliable poster fallback if video decoding or playback fails.

## 4. Media asset and provenance records

Every processed or displayed asset should retain enough information to audit it. Proposed fields:

- Anime ID and, where applicable, season/episode or media role (OP, ED, PV, trailer, preview).
- Source provider, source URL/identifier and retrieval date.
- Rights/permission basis, permitted use (embed, process, host, transform), attribution requirements and review status.
- Original asset checksum and technical metadata.
- Selected clip in/out points and spoiler-review status.
- Processing tool/version, settings, output format, dimensions and frame rate/frame count.
- Visual-profile version, composition keyframes and manual overrides.
- Suitability result, review status and reason for rejection where applicable.

Never infer a licence from the fact that an asset is accessible. Unknown rights mean the asset is not approved for processing or hosting.

## 5. Cost, performance and operational constraints

- No paid AI services or AI API inference for layout generation, media selection, image analysis or thumbnail previews.
- No per-page model calls and no recurring token usage for the visual experience.
- Prefer local/offline processing with open-source tools after checking their licences and operational requirements.
- Cache versioned visual profiles and generated derivatives; do not repeatedly process unchanged media.
- Avoid downloading or storing media that cannot be lawfully used.
- Set explicit limits for clip duration, output resolution, frame count, file size and concurrent processing.
- Use responsive derivatives and mobile-specific quality levels.
- Keep the detail page useful when video is unavailable, blocked, unlicensed or too expensive to serve.
- Measure real device performance before selecting defaults.

## 6. Proposed delivery sequence

1. Define media provenance, rights and review metadata.
2. Build a small, manually approved sample set across different anime and visual styles.
3. Implement local image/video analysis and visual-profile generation.
4. Prototype both video seeking and frame-sequence scrubbing.
5. Benchmark desktop and mobile, including reverse seeking and reduced-motion behaviour.
6. Build the adaptive world renderer and responsive composition rules.
7. Add hover-only modal live previews with poster-first loading and strict resource cleanup.
8. Test source failure, rights rejection, spoiler rejection, touch devices, keyboard access and low-power fallbacks.
9. Expand catalogue coverage only when the pipeline demonstrates reliable quality and permission checks.

## Acceptance criteria

- A page can produce a visually distinctive layout from approved artwork without calling an AI service.
- Layout decisions are explainable from stored image-analysis results and deterministic rules.
- A suitable approved OP, ED or PV can drive a reversible scroll-scrub experience.
- Unsuitable, unavailable, unlicensed or spoiler-uncertain footage is rejected or replaced by a static fallback.
- Modal previews play only on desktop mouse hover, are muted, stop on pointer leave and never autoplay on touch.
- Only one preview plays at a time; media resources are cleaned up on close, navigation and visibility changes.
- Reduced-motion users receive a still experience.
- The feature remains usable when video support, network access or media processing is unavailable.
- No paid AI usage or token consumption is required for the experience.


## Cinematic art-direction references

The reference synthesis is documented in [Website Reference Research and MiroMiro Extraction Audit](WEBSITE_REFERENCE_EXTRACTION_AUDIT.md).

The primary creative reference is MakeMePulse 2019: use its sense of cinematic pacing, scene transitions and visual immersion as an ambition benchmark, not as a page template. Landgoed van Maurik contributes the concept of an environment becoming an exploration surface; La Revoltosa contributes coherent title-specific visual identity; Casa Momo contributes restraint between intense visual sequences.

These references do not justify requiring WebGL, sound, forced landscape orientation or a heavy intro. The experience must remain navigable and useful as a static page. Motion and media are progressive enhancements, with reduced-motion, mobile, low-power and no-video fallbacks. Any video or artwork must pass rights and spoiler review before processing or use.
