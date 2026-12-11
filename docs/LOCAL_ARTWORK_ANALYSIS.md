# Local artwork analysis pipeline

## Purpose

The ingest-time analyser creates a versioned visual profile for the adaptive artwork renderer. It runs locally and makes no network requests, model calls or paid API calls.

## Run it

Install the one local dependency:

```bash
python -m pip install -r scripts/requirements.txt
```

Analyse an image and write a sidecar JSON file:

```bash
python scripts/analyse_artwork.py public/artwork/example.webp --output public/artwork/example.visual.json
```

If a human has reviewed the artwork and identified it as an ensemble or collage, preserve that classification explicitly:

```bash
python scripts/analyse_artwork.py public/artwork/group.webp --composition ensemble --output public/artwork/group.visual.json
```

The `visualProfile` object in the output matches the TypeScript `VisualProfile` contract. The rest of the JSON records the source dimensions, SHA-256 checksum, analysis method, palette summary and limitations.

## What is measured

- EXIF-corrected dimensions and aspect ratio.
- Mean luminance and luminance contrast.
- A small dominant-colour summary.
- A low-resolution saliency proxy based on luminance deviation, chroma and local luminance edges.
- A weighted focal-point estimate.
- Candidate text-safe regions based on relative saliency.
- A technical profile-quality score based on source resolution and contrast.

The analysis is deliberately inexpensive: the source is reduced to a maximum 96 × 96 sample for the spatial measurements. It does not run at page-view time.

## What is not inferred

- It does not detect faces, characters, groups, objects or text.
- It does not understand the anime, mood, narrative or genre.
- It does not decide whether an image contains spoilers.
- It does not establish copyright ownership, a licence or permission to use an image.
- It does not guarantee that a proposed text-safe region is visually safe.

Automatic composition classification uses aspect ratio only: landscape, portrait or square. Ensemble and collage are human-reviewed overrides. This avoids pretending that aspect ratio can identify the number of people or the internal structure of an image.

## Confidence and review

The current confidence values and thresholds are heuristic starting points, not validated accuracy claims. A safe-region candidate is a layout suggestion, not an instruction to cover the artwork. Keep human review and manual overrides in the asset-ingest workflow. If the profile is uncertain or no region passes the threshold, the renderer should keep title copy outside the artwork.

Before catalogue-wide use, assemble a representative, rights-cleared image set and measure:
- focal-point distance from a human-reviewed subject/focus point;
- safe-region false-positive rate;
- composition override agreement;
- layout stability across crops and responsive breakpoints;
- fallback frequency by artwork type.

Do not tune thresholds against a handful of hand-picked images and call the result validated.

## Tests

```bash
python -m unittest discover -s scripts -p 'test_*.py'
npm run test:visual
npm run typecheck
npm run build
```


## Batch manifest generation

For a directory containing many assets, generate one sorted manifest rather than running the analyser manually for each file:

```bash
python scripts/build_artwork_manifest.py public/artwork --output public/artwork/artwork-manifest.json
```

Human-reviewed composition overrides can be supplied as a JSON object keyed by paths relative to the artwork directory:

```json
{
  "frieren/group-poster.webp": "ensemble",
  "originals/collage.png": "collage"
}
```

```bash
python scripts/build_artwork_manifest.py public/artwork --overrides artwork-overrides.json
```

The manifest is sorted and deterministic. It includes each asset's relative path, checksum, visual profile and analysis summary. Unreadable images are listed under `failures`; the command exits unsuccessfully if any image fails, while preserving the profiles that were generated successfully. Overrides that refer to missing files are rejected.


## Batch manifest review-state fields

Every manifest entry carries explicit review state. Analysis does not silently approve an asset:

- `rightsReview`: starts as `unknown`, with no permission basis or attribution and `approvedForUse: false`. A human or authorised rights workflow must supply a documented basis before use.
- `spoilerReview`: starts as `unreviewed`; no asset is considered spoiler-safe merely because image analysis succeeded.
- `visualReview`: starts as `unreviewed` and records whether the composition was manually overridden.

These fields are independent. A visual review does not approve rights, and a rights approval does not establish spoiler safety. A production renderer or catalogue query must filter on the relevant approval states for the intended use. Keep unknown, rejected and unreviewed states distinct; do not coerce them to approval.

The manifest is an ingest record, not a rights-management system. The initial values are deliberately conservative defaults and do not replace evidence, attribution requirements, reviewer identity or an auditable approval process.
