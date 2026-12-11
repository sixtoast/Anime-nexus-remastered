#!/usr/bin/env python3
"""Deterministic, local artwork profiling for Anime Nexus.

This script measures image composition proxies. It does not identify characters,
understand story content, establish spoiler safety, or grant image-use rights.
Pillow is the only runtime dependency.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
from pathlib import Path
from typing import Any

from PIL import Image, ImageOps, ImageStat

SAMPLE_SIZE = 96
REGION_AREA = {
    "left": 1 / 3,
    "right": 1 / 3,
    "top": 1 / 3,
    "bottom": 1 / 3,
    "centre": 1 / 9,
}


def clamp(value: float, low: float = 0.0, high: float = 1.0) -> float:
    return max(low, min(high, value))


def luminance(rgb: tuple[int, int, int]) -> float:
    r, g, b = (channel / 255 for channel in rgb)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def classify_aspect(width: int, height: int) -> str:
    ratio = width / height
    if ratio >= 1.08:
        return "landscape"
    if ratio <= 0.92:
        return "portrait"
    return "square"


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def analyse(path: Path, composition_override: str = "auto") -> dict[str, Any]:
    with Image.open(path) as original:
        image = ImageOps.exif_transpose(original).convert("RGB")
        width, height = image.size
        if width < 64 or height < 64:
            raise ValueError("Artwork must be at least 64 × 64 pixels.")
        sample = image.copy()
        sample.thumbnail((SAMPLE_SIZE, SAMPLE_SIZE), Image.Resampling.LANCZOS)

    sw, sh = sample.size
    pixels = [sample.getpixel((x, y)) for y in range(sh) for x in range(sw)]
    lum = [luminance(pixel) for pixel in pixels]
    mean_lum = sum(lum) / len(lum)
    variance = sum((value - mean_lum) ** 2 for value in lum) / len(lum)
    brightness = mean_lum
    contrast = clamp(math.sqrt(variance) * 2.5)

    # Saliency proxy: deviation from the global luminance/chroma plus local
    # luminance edges. This is deliberately not described as object detection.
    saliency: list[float] = []
    edge_strength: list[float] = []
    for y in range(sh):
        for x in range(sw):
            index = y * sw + x
            r, g, b = pixels[index]
            chroma = (max(r, g, b) - min(r, g, b)) / 255
            local_edge = 0.0
            neighbours = 0
            if x + 1 < sw:
                local_edge += abs(lum[index] - lum[index + 1])
                neighbours += 1
            if y + 1 < sh:
                local_edge += abs(lum[index] - lum[index + sw])
                neighbours += 1
            edge = local_edge / max(1, neighbours)
            edge_strength.append(edge)
            saliency.append(
                abs(lum[index] - mean_lum) * 0.55 + chroma * 0.15 + edge * 0.9
            )

    total_weight = sum(saliency)
    if total_weight > 1e-9:
        focal_x = sum((i % sw + 0.5) * weight for i, weight in enumerate(saliency)) / total_weight / sw
        focal_y = sum((i // sw + 0.5) * weight for i, weight in enumerate(saliency)) / total_weight / sh
    else:
        focal_x = focal_y = 0.5

    zones: dict[str, list[float]] = {name: [] for name in REGION_AREA}
    for y in range(sh):
        for x in range(sw):
            index = y * sw + x
            if x < sw / 3:
                zones["left"].append(saliency[index])
            if x >= sw * 2 / 3:
                zones["right"].append(saliency[index])
            if y < sh / 3:
                zones["top"].append(saliency[index])
            if y >= sh * 2 / 3:
                zones["bottom"].append(saliency[index])
            if sw / 3 <= x < sw * 2 / 3 and sh / 3 <= y < sh * 2 / 3:
                zones["centre"].append(saliency[index])

    zone_means = {name: sum(values) / max(1, len(values)) for name, values in zones.items()}
    max_zone = max(zone_means.values(), default=0.0)
    safe_regions = []
    for name, score in zone_means.items():
        relative_saliency = score / max(max_zone, 1e-9)
        confidence = clamp(0.98 - relative_saliency * 0.48)
        if confidence >= 0.60:
            safe_regions.append({
                "region": name,
                "area": round(REGION_AREA[name], 4),
                "confidence": round(confidence, 3),
            })
    safe_regions.sort(key=lambda region: region["area"] * region["confidence"], reverse=True)

    if composition_override == "auto":
        composition = classify_aspect(width, height)
    else:
        composition = composition_override

    # This is a technical suitability score, not semantic understanding.
    resolution_score = clamp(min(width, height) / 900)
    contrast_score = clamp(contrast / 0.35)
    profile_confidence = round(0.55 + 0.2 * resolution_score + 0.15 * contrast_score, 3)

    # A compact, reproducible palette summary from Pillow's median-cut quantiser.
    palette_image = image.copy()
    palette_image.thumbnail((256, 256), Image.Resampling.LANCZOS)
    palette = palette_image.quantize(colors=5, method=Image.Quantize.MEDIANCUT).convert("RGB")
    colour_counts = sorted(
        palette.getcolors(maxcolors=65536) or [],
        key=lambda entry: entry[0],
        reverse=True,
    )
    dominant_colours = ["#%02x%02x%02x" % colour for _count, colour in colour_counts[:5]]

    return {
        "schemaVersion": 1,
        "source": {
            "filename": path.name,
            "sha256": sha256_file(path),
            "width": width,
            "height": height,
            "aspectRatio": round(width / height, 4),
        },
        "analysis": {
            "method": "pillow-grid-saliency-v1",
            "sampleWidth": sw,
            "sampleHeight": sh,
            "limitations": [
                "Focal point is a contrast/saliency proxy, not character or object detection.",
                "Safe regions are heuristic estimates and require visual review.",
                "Composition is inferred from aspect ratio unless explicitly overridden.",
                "This analysis does not determine copyright, licensing, or spoiler safety.",
            ],
            "dominantColours": dominant_colours,
            "meanBrightness": round(brightness, 4),
            "contrast": round(contrast, 4),
            "edgeDensity": round(sum(edge_strength) / max(1, len(edge_strength)), 4),
        },
        "visualProfile": {
            "version": 1,
            "composition": composition,
            "focalPoint": {"x": round(focal_x, 4), "y": round(focal_y, 4)},
            "safeRegions": safe_regions,
            "confidence": profile_confidence,
            "brightness": round(brightness, 4),
            "contrast": round(contrast, 4),
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("image", type=Path, help="Local artwork file")
    parser.add_argument("--output", type=Path, help="Write JSON to this path; stdout if omitted")
    parser.add_argument(
        "--composition",
        choices=["auto", "landscape", "portrait", "ensemble", "collage", "square"],
        default="auto",
        help="Override aspect-ratio classification when a human has reviewed the composition",
    )
    args = parser.parse_args()
    result = analyse(args.image, args.composition)
    rendered = json.dumps(result, indent=2) + "\n"
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(rendered, encoding="utf-8")
    else:
        print(rendered, end="")


if __name__ == "__main__":
    main()
