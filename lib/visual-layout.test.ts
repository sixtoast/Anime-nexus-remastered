import test from "node:test";
import assert from "node:assert/strict";
import { selectArtworkLayout, type VisualProfile } from "./visual-layout.ts";

const base: VisualProfile = {
  version: 1,
  composition: "landscape",
  focalPoint: { x: 0.72, y: 0.5 },
  safeRegions: [{ region: "left", area: 0.2, confidence: 0.9 }],
  confidence: 0.92,
  brightness: 0.5,
  contrast: 0.6,
};

test("landscape artwork places copy in the measured safe region", () => {
  const result = selectArtworkLayout(base);
  assert.equal(result.layout, "landscape-copy-left");
  assert.equal(result.textRegion, "left");
});

test("portrait artwork uses a sidecar instead of overlaying the subject", () => {
  const result = selectArtworkLayout({
    ...base,
    composition: "portrait",
    safeRegions: [],
  });
  assert.equal(result.layout, "portrait-sidecar");
  assert.equal(result.textRegion, "external");
});

test("ensemble artwork preserves the group and uses its safe region", () => {
  const result = selectArtworkLayout({ ...base, composition: "ensemble" });
  assert.equal(result.layout, "ensemble-title-band");
  assert.equal(result.textRegion, "left");
});

test("uncertain profiles use the static centred fallback", () => {
  const result = selectArtworkLayout({ ...base, confidence: 0.3 });
  assert.equal(result.layout, "artwork-centred");
  assert.equal(result.textRegion, "external");
});

test("small or uncertain safe regions are rejected", () => {
  const result = selectArtworkLayout({
    ...base,
    safeRegions: [{ region: "left", area: 0.05, confidence: 0.9 }],
  });
  assert.equal(result.layout, "artwork-centred");
});

test("square artwork uses an editorial layout", () => {
  const result = selectArtworkLayout({ ...base, composition: "square" });
  assert.equal(result.layout, "square-editorial");
  assert.equal(result.textRegion, "left");
});

test("landscape copy honours a measured top safe region", () => {
  const result = selectArtworkLayout({
    ...base,
    safeRegions: [{ region: "top", area: 0.2, confidence: 0.88 }],
  });
  assert.equal(result.layout, "landscape-copy-top");
  assert.equal(result.textRegion, "top");
});
