import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  sanitizeExportSlug,
  buildScreenshotsPdfFilename,
  buildScreenshotsZipFilename,
  buildZipEntryFilename,
  buildZipSegmentEntryPath,
  estimateZipExportPlan,
  planPdfPagesForScreenshot,
  planPdfPagesForAsset,
  resolveProjectScreenshotsForVariant,
  getAvailableScreenshotVariants,
  MAX_EXPORT_IMAGE_DIMENSION,
} from './screenshotExport';
import { createNewProject } from './projectStorage';

test('sanitizeExportSlug and filename builders produce clean sanitized PDF and ZIP names', () => {
  assert.equal(sanitizeExportSlug('https://www.WordPress.org/plugins/'), 'wordpress-org');
  assert.equal(sanitizeExportSlug('https://salamatic.com.sa/'), 'salamatic-com-sa');
  assert.equal(sanitizeExportSlug('', 'My Client Site! #2'), 'my-client-site-2');
  assert.equal(buildScreenshotsPdfFilename('https://apple.com/'), 'apple-com-screenshots.pdf');
  assert.equal(buildScreenshotsZipFilename('https://apple.com/'), 'apple-com-screenshots.zip');
  assert.equal(buildZipEntryFilename('desktop', 'png'), 'desktop.png');
  assert.equal(buildZipEntryFilename('smartphone', 'png'), 'mobile.png');
  assert.equal(buildZipEntryFilename('laptop', 'jpeg'), 'laptop.jpg');
  assert.equal(buildZipEntryFilename('tablet', 'webp'), 'tablet.webp');
  assert.equal(buildZipEntryFilename('desktop', 'png', 'fullPage'), 'desktop-full-page.png');
  assert.equal(buildZipEntryFilename('laptop', 'png', 'fullPage'), 'laptop-full-page.png');
  assert.equal(buildZipEntryFilename('tablet', 'png', 'fullPage'), 'tablet-full-page.png');
  assert.equal(buildZipEntryFilename('smartphone', 'png', 'fullPage'), 'mobile-full-page.png');
});

test('planPdfPagesForScreenshot auto-selects orientation and preserves exact aspect ratio without stretching', () => {
  const desktopPlan = planPdfPagesForScreenshot({
    device: 'desktop',
    imgWidth: 1920,
    imgHeight: 1080,
    pagePreset: 'a4',
    customWidthMm: 210,
    customHeightMm: 297,
    includeLabels: true,
    splitLongScreenshots: true,
  });

  assert.equal(desktopPlan.orientation, 'landscape');
  assert.equal(desktopPlan.pageWidthMm, 297);
  assert.equal(desktopPlan.pageHeightMm, 210);
  assert.equal(desktopPlan.slices.length, 1);

  const dSlice = desktopPlan.slices[0];
  const srcRatio = 1920 / 1080;
  const drawRatio = dSlice.drawWidthMm / dSlice.drawHeightMm;
  assert.ok(Math.abs(srcRatio - drawRatio) < 0.001, 'Desktop aspect ratio must not be distorted');

  const mobilePlan = planPdfPagesForScreenshot({
    device: 'smartphone',
    imgWidth: 780,
    imgHeight: 1688,
    viewportWidth: 390,
    viewportHeight: 844,
    pagePreset: 'a4',
    customWidthMm: 210,
    customHeightMm: 297,
    includeLabels: true,
    splitLongScreenshots: true,
  });

  assert.equal(mobilePlan.orientation, 'portrait');
  assert.equal(mobilePlan.pageWidthMm, 210);
  assert.equal(mobilePlan.pageHeightMm, 297);
  assert.equal(mobilePlan.slices.length, 1);

  const mSlice = mobilePlan.slices[0];
  const mSrcRatio = 780 / 1688;
  const mDrawRatio = mSlice.drawWidthMm / mSlice.drawHeightMm;
  assert.ok(Math.abs(mSrcRatio - mDrawRatio) < 0.001, 'Mobile aspect ratio must not be distorted');
});

test('planPdfPagesForScreenshot splits long full-page screenshots across multiple PDF pages cleanly', () => {
  const longPlan = planPdfPagesForScreenshot({
    device: 'desktop',
    imgWidth: 1920,
    imgHeight: 4800,
    viewportWidth: 1920,
    viewportHeight: 1080,
    pagePreset: 'a4',
    customWidthMm: 210,
    customHeightMm: 297,
    includeLabels: true,
    splitLongScreenshots: true,
  });

  assert.equal(longPlan.orientation, 'landscape');
  assert.ok(longPlan.slices.length >= 3, `Expected >= 3 pages for 1920x4800, got ${longPlan.slices.length}`);

  // Verify slices cover entire source height continuously with zero overlap/gaps and exact aspect ratio
  let coveredHeight = 0;
  for (const slice of longPlan.slices) {
    assert.equal(slice.sy, coveredHeight);
    coveredHeight += slice.sHeight;
    const sliceSrcRatio = slice.sWidth / slice.sHeight;
    const sliceDrawRatio = slice.drawWidthMm / slice.drawHeightMm;
    assert.ok(Math.abs(sliceSrcRatio - sliceDrawRatio) < 0.001);
  }
  assert.equal(coveredHeight, 4800);

  // When splitLongScreenshots is false, fit onto a single page without distortion
  const singlePageLong = planPdfPagesForScreenshot({
    device: 'desktop',
    imgWidth: 1920,
    imgHeight: 4800,
    pagePreset: 'a3',
    customWidthMm: 297,
    customHeightMm: 420,
    includeLabels: false,
    splitLongScreenshots: false,
  });
  assert.equal(singlePageLong.slices.length, 1);
  assert.equal(singlePageLong.pageWidthMm, 297);
  assert.equal(singlePageLong.pageHeightMm, 420);
});

test('resolveProjectScreenshotsForVariant separates viewport and fullPage captures while keeping uploaded screenshots available', () => {
  const project = createNewProject('Test Site', 'https://example.com');
  project.viewportScreenshots = {
    desktop: {
      device: 'desktop',
      dataUrl: 'data:image/png;base64,AAAA',
      source: 'captured',
      width: 1920,
      height: 1080,
      capturedAt: 1,
      isFullPage: false,
    },
  };
  project.fullPageScreenshots = {
    desktop: {
      device: 'desktop',
      dataUrl: 'data:image/png;base64,BBBB',
      source: 'captured',
      width: 1920,
      height: 3600,
      capturedAt: 2,
      isFullPage: true,
    },
  };
  project.screenshots = {
    desktop: project.fullPageScreenshots.desktop,
    smartphone: {
      device: 'smartphone',
      dataUrl: 'data:image/png;base64,CCCC',
      source: 'uploaded',
      width: 390,
      height: 844,
      capturedAt: 3,
    },
  };

  const variants = getAvailableScreenshotVariants(project);
  assert.equal(variants.hasViewport, true);
  assert.equal(variants.hasFullPage, true);

  const vp = resolveProjectScreenshotsForVariant(project, 'viewport');
  assert.equal(vp.desktop?.dataUrl, 'data:image/png;base64,AAAA');
  assert.equal(vp.smartphone?.dataUrl, 'data:image/png;base64,CCCC');

  const fp = resolveProjectScreenshotsForVariant(project, 'fullPage');
  assert.equal(fp.desktop?.dataUrl, 'data:image/png;base64,BBBB');
  assert.equal(fp.smartphone?.dataUrl, 'data:image/png;base64,CCCC');
});

test('JSZip packages valid archive entries that round-trip cleanly', async () => {
  const zip = new JSZip();
  zip.file(buildZipEntryFilename('desktop', 'png'), new Uint8Array([137, 80, 78, 71]));
  zip.file(buildZipEntryFilename('smartphone', 'png'), new Uint8Array([137, 80, 78, 71]));
  const buf = await zip.generateAsync({ type: 'uint8array' });

  const loaded = await JSZip.loadAsync(buf);
  const names = Object.keys(loaded.files).sort();
  assert.deepEqual(names, ['desktop.png', 'mobile.png']);
});

test('buildZipSegmentEntryPath generates structured per-device folder paths and full-page filenames', () => {
  assert.equal(buildScreenshotsPdfFilename('https://wordpress.org/', undefined, 'fullPage'), 'wordpress-org-full-page.pdf');
  assert.equal(buildScreenshotsZipFilename('https://wordpress.org/', undefined, 'fullPage'), 'wordpress-org-full-page.zip');

  assert.equal(
    buildZipSegmentEntryPath({
      device: 'desktop',
      partNumber: 1,
      totalParts: 3,
      format: 'png',
      variant: 'fullPage',
      includeDeviceNamesInFilenames: true,
    }),
    'desktop/desktop-part-01.png'
  );
  assert.equal(
    buildZipSegmentEntryPath({
      device: 'smartphone',
      partNumber: 2,
      totalParts: 4,
      format: 'jpeg',
      variant: 'fullPage',
      includeDeviceNamesInFilenames: true,
    }),
    'mobile/mobile-part-02.jpg'
  );
  assert.equal(
    buildZipSegmentEntryPath({
      device: 'tablet',
      partNumber: 1,
      totalParts: 2,
      format: 'webp',
      variant: 'fullPage',
      includeDeviceNamesInFilenames: false,
    }),
    'tablet/part-01.webp'
  );
});

test('planPdfPagesForAsset spans all ordered segments cleanly with consistent orientation', () => {
  const asset = {
    device: 'desktop' as const,
    dataUrl: 'data:image/png;base64,PART1',
    source: 'captured' as const,
    captureMode: 'fullPageAutoSplit' as const,
    resolvedCaptureMode: 'fullPageAutoSplit' as const,
    width: 1920,
    height: 10500,
    viewport: { width: 1920, height: 1080 },
    isFullPage: true,
    capturedAt: 1,
    segments: [
      { partNumber: 1, totalParts: 3, dataUrl: 'data:image/png;base64,P1', width: 1920, height: 4000, offsetY: 0 },
      { partNumber: 2, totalParts: 3, dataUrl: 'data:image/png;base64,P2', width: 1920, height: 4000, offsetY: 4000 },
      { partNumber: 3, totalParts: 3, dataUrl: 'data:image/png;base64,P3', width: 1920, height: 2500, offsetY: 8000 },
    ],
  };

  const plan = planPdfPagesForAsset({
    asset,
    pagePreset: 'a4',
    customWidthMm: 210,
    customHeightMm: 297,
    includeLabels: true,
    splitLongScreenshots: true,
  });

  assert.equal(plan.orientation, 'landscape');
  assert.ok(plan.slices.length >= 6);
  assert.equal(plan.slices[0].segmentIndex, 0);
  assert.equal(plan.slices[plan.slices.length - 1].segmentIndex, 2);
  assert.equal(plan.slices[plan.slices.length - 1].pageIndexInDevice, plan.slices.length - 1);
  assert.equal(plan.slices[0].totalPagesInDevice, plan.slices.length);
});

test('estimateZipExportPlan enforces maxSegmentHeight <= 4000 and splits oversized segments cleanly', () => {
  const project = createNewProject('Long Site', 'https://example.com');
  project.fullPageScreenshots = {
    desktop: {
      device: 'desktop',
      dataUrl: 'data:image/png;base64,P1',
      source: 'captured',
      captureMode: 'fullPageAutoSplit',
      width: 1920,
      height: 12000,
      capturedAt: 1,
      isFullPage: true,
      segments: [
        { partNumber: 1, totalParts: 3, dataUrl: 'data:image/png;base64,P1', width: 1920, height: 4000, offsetY: 0 },
        { partNumber: 2, totalParts: 3, dataUrl: 'data:image/png;base64,P2', width: 1920, height: 4000, offsetY: 4000 },
        { partNumber: 3, totalParts: 3, dataUrl: 'data:image/png;base64,P3', width: 1920, height: 4000, offsetY: 8000 },
      ],
    },
    smartphone: {
      device: 'smartphone',
      dataUrl: 'data:image/png;base64,M1',
      source: 'captured',
      captureMode: 'fullPageAutoSplit',
      width: 780,
      height: 6000,
      capturedAt: 1,
      isFullPage: true,
      segments: [
        { partNumber: 1, totalParts: 2, dataUrl: 'data:image/png;base64,M1', width: 780, height: 4000, offsetY: 0 },
        { partNumber: 2, totalParts: 2, dataUrl: 'data:image/png;base64,M2', width: 780, height: 2000, offsetY: 4000 },
      ],
    },
  };

  // With 4000px cap
  const plan4000 = estimateZipExportPlan(project, {
    devices: ['desktop', 'smartphone'],
    screenshotVariant: 'fullPage',
    format: 'png',
    quality: 0.95,
    maxSegmentHeight: 4000,
  });
  assert.equal(plan4000.totalImages, 5);
  assert.equal(plan4000.perDevicePartCounts.desktop, 3);
  assert.equal(plan4000.perDevicePartCounts.smartphone, 2);
  for (const e of plan4000.entries) {
    assert.ok(e.width <= MAX_EXPORT_IMAGE_DIMENSION);
    assert.ok(e.height <= 4000);
  }

  // With 2000px custom cap -> desktop splits into 6 parts, mobile splits into 3 parts
  const plan2000 = estimateZipExportPlan(project, {
    devices: ['desktop', 'smartphone'],
    screenshotVariant: 'fullPage',
    format: 'png',
    quality: 0.95,
    maxSegmentHeight: 2000,
  });
  assert.equal(plan2000.totalImages, 9);
  assert.equal(plan2000.perDevicePartCounts.desktop, 6);
  assert.equal(plan2000.perDevicePartCounts.smartphone, 3);
  for (const e of plan2000.entries) {
    assert.ok(e.height <= 2000);
  }
});
