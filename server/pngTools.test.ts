import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodePngToRgba,
  encodeRgbaToPng,
  fitSegmentsIntoSinglePng,
  MAX_OUTPUT_IMAGE_DIMENSION,
  planVerticalSegments,
  readPngDimensions,
  stitchPngTilesVertically,
} from './pngTools';

function createSolidRgbaPng(width: number, height: number, r: number, g: number, b: number, a = 255): Buffer {
  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const off = i * 4;
    rgba[off] = r;
    rgba[off + 1] = g;
    rgba[off + 2] = b;
    rgba[off + 3] = a;
  }
  return encodeRgbaToPng(width, height, rgba);
}

test('readPngDimensions reads exact width and height from PNG IHDR header', () => {
  const png = createSolidRgbaPng(320, 480, 12, 34, 56);
  const dims = readPngDimensions(png);
  assert.equal(dims.width, 320);
  assert.equal(dims.height, 480);
  assert.equal(dims.bitDepth, 8);
  assert.equal(dims.colorType, 6);
});

test('stitchPngTilesVertically preserves exact vertical ordering, pixel colors, and total height', () => {
  const tile1 = createSolidRgbaPng(40, 20, 255, 0, 0);
  const tile2 = createSolidRgbaPng(40, 35, 0, 200, 50);
  const tile3 = createSolidRgbaPng(40, 15, 20, 60, 240);

  const stitched = stitchPngTilesVertically([tile1, tile2, tile3]);
  assert.equal(stitched.width, 40);
  assert.equal(stitched.height, 70);

  const dims = readPngDimensions(stitched.buffer);
  assert.equal(dims.width, 40);
  assert.equal(dims.height, 70);

  const decoded = decodePngToRgba(stitched.buffer);
  const pixelAt = (x: number, y: number) => {
    const off = (y * decoded.width + x) * 4;
    return [decoded.rgba[off], decoded.rgba[off + 1], decoded.rgba[off + 2], decoded.rgba[off + 3]];
  };

  assert.deepEqual(pixelAt(10, 0), [255, 0, 0, 255]);
  assert.deepEqual(pixelAt(10, 19), [255, 0, 0, 255]);
  assert.deepEqual(pixelAt(10, 20), [0, 200, 50, 255]);
  assert.deepEqual(pixelAt(10, 54), [0, 200, 50, 255]);
  assert.deepEqual(pixelAt(10, 55), [20, 60, 240, 255]);
  assert.deepEqual(pixelAt(10, 69), [20, 60, 240, 255]);
});

test('planVerticalSegments enforces 4000x4000 physical limit across 2000, 4000, 6000, 12000, 20000px and DPR=2 mobile', () => {
  // Desktop 1920x12000 at DPR=1 -> exact 3 parts of 1920x4000
  const plan12k = planVerticalSegments({
    documentHeightCss: 12000,
    viewportWidthCss: 1920,
    deviceScaleFactor: 1,
    maxSegmentHeightPx: 4000,
    maxFullPageHeightCss: 24000,
  });
  assert.equal(plan12k.segments.length, 3);
  assert.deepEqual(
    plan12k.segments.map((s) => s.expectedPhysicalHeight),
    [4000, 4000, 4000]
  );
  assert.equal(plan12k.expectedTotalPhysicalHeight, 12000);

  // Desktop 1920x6500 at DPR=1 -> 4000 + 2500 remainder
  const plan6500 = planVerticalSegments({
    documentHeightCss: 6500,
    viewportWidthCss: 1920,
    deviceScaleFactor: 1,
    maxSegmentHeightPx: 4000,
    maxFullPageHeightCss: 24000,
  });
  assert.equal(plan6500.segments.length, 2);
  assert.deepEqual(
    plan6500.segments.map((s) => s.expectedPhysicalHeight),
    [4000, 2500]
  );

  // Mobile 390x6000 CSS at DPR=2 (12000 physical px) -> 3 parts of 2000 CSS px (4000 physical px each!)
  const planMob = planVerticalSegments({
    documentHeightCss: 6000,
    viewportWidthCss: 390,
    deviceScaleFactor: 2,
    maxSegmentHeightPx: 4000,
    maxFullPageHeightCss: 24000,
  });
  assert.equal(planMob.segments.length, 3);
  for (const seg of planMob.segments) {
    assert.ok(seg.expectedPhysicalWidth <= MAX_OUTPUT_IMAGE_DIMENSION);
    assert.ok(seg.expectedPhysicalHeight <= MAX_OUTPUT_IMAGE_DIMENSION);
    assert.equal(seg.expectedPhysicalWidth, 780);
    assert.equal(seg.expectedPhysicalHeight, 4000);
  }

  // 20000px Desktop -> 5 parts of 4000px each, zero gaps/overlaps
  const plan20k = planVerticalSegments({
    documentHeightCss: 20000,
    viewportWidthCss: 1920,
    deviceScaleFactor: 1,
    maxSegmentHeightPx: 4000,
    maxFullPageHeightCss: 24000,
  });
  assert.equal(plan20k.segments.length, 5);
  let y = 0;
  for (const seg of plan20k.segments) {
    assert.equal(seg.cssOffsetY, y);
    y += seg.cssHeight;
    assert.ok(seg.expectedPhysicalHeight <= 4000);
  }
  assert.equal(y, 20000);
});

test('fitSegmentsIntoSinglePng scales tall multi-segment capture proportionally within maxHeight while preserving colors', () => {
  const seg1 = createSolidRgbaPng(100, 200, 240, 20, 20); // Red top half
  const seg2 = createSolidRgbaPng(100, 200, 20, 40, 240); // Blue bottom half

  const fitted = fitSegmentsIntoSinglePng([seg1, seg2], 4000, 100);
  assert.equal(fitted.height, 100);
  assert.equal(fitted.width, 25); // 100x400 scaled by 0.25 -> 25x100 exact aspect ratio
  assert.equal(fitted.originalWidth, 100);
  assert.equal(fitted.originalHeight, 400);

  const decoded = decodePngToRgba(fitted.buffer);
  // Top pixel should be red, bottom pixel should be blue
  const topR = decoded.rgba[(5 * decoded.width + 12) * 4];
  const topB = decoded.rgba[(5 * decoded.width + 12) * 4 + 2];
  const botR = decoded.rgba[(95 * decoded.width + 12) * 4];
  const botB = decoded.rgba[(95 * decoded.width + 12) * 4 + 2];
  assert.ok(topR > 200 && topB < 50, `Expected red top, got R=${topR} B=${topB}`);
  assert.ok(botB > 200 && botR < 50, `Expected blue bottom, got R=${botR} B=${botB}`);
});
