import { jsPDF } from 'jspdf';
import JSZip from 'jszip';
import { loadImageElement } from './exportEngine';
import type {
  DeviceKind,
  ExportFormat,
  MockupProject,
  PdfExportOptions,
  PdfPagePreset,
  ScreenshotAsset,
  ScreenshotSegment,
  ScreenshotVariant,
  ZipExportOptions,
} from '../types/mockup';

export const MAX_EXPORT_IMAGE_DIMENSION = 4000;

export const EXPORT_DEVICE_ORDER: DeviceKind[] = ['desktop', 'laptop', 'tablet', 'smartphone'];

export const EXPORT_DEVICE_LABELS: Record<DeviceKind, string> = {
  desktop: 'Desktop',
  laptop: 'Laptop',
  tablet: 'Tablet',
  smartphone: 'Mobile',
};

export const EXPORT_DEVICE_FILENAMES: Record<DeviceKind, string> = {
  desktop: 'desktop',
  laptop: 'laptop',
  tablet: 'tablet',
  smartphone: 'mobile',
};

export const PDF_PAGE_PRESET_MM: Record<
  Exclude<PdfPagePreset, 'custom'>,
  { short: number; long: number; label: string }
> = {
  a4: { short: 210, long: 297, label: 'A4 (210 × 297 mm)' },
  a3: { short: 297, long: 420, label: 'A3 (297 × 420 mm)' },
};

export function isAssetFullPage(asset: ScreenshotAsset): boolean {
  if (asset.captureMode === 'viewport') return false;
  if (
    asset.captureMode === 'fullPage' ||
    asset.captureMode === 'fullPageSingle' ||
    asset.captureMode === 'fullPageAutoSplit' ||
    asset.captureMode === 'fullPageFit4000'
  ) {
    return true;
  }
  return Boolean(asset.isFullPage);
}

/**
 * Returns the ordered vertical segments for an asset.
 * For single-image assets (viewport, Fit-to-4000, or legacy captures), returns a 1-element array.
 */
export function getAssetSegments(asset: ScreenshotAsset): ScreenshotSegment[] {
  if (asset.segments && asset.segments.length > 0) {
    return asset.segments
      .slice()
      .sort((a, b) => a.partNumber - b.partNumber);
  }
  return [
    {
      partNumber: 1,
      totalParts: 1,
      dataUrl: asset.dataUrl,
      width: Math.max(1, Math.round(asset.width || 1)),
      height: Math.max(1, Math.round(asset.height || 1)),
      offsetY: 0,
    },
  ];
}

/**
 * Sanitizes a website URL or project name into a clean filesystem-safe slug.
 */
export function sanitizeExportSlug(websiteUrl: string, projectName?: string): string {
  const trimmedUrl = (websiteUrl || '').trim();
  if (trimmedUrl) {
    try {
      const normalized = /^https?:\/\//i.test(trimmedUrl) ? trimmedUrl : `https://${trimmedUrl}`;
      const host = new URL(normalized).hostname.replace(/^www\./i, '');
      const slug = host
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      if (slug) return slug;
    } catch {
      // Fall through to project name
    }
  }

  const fallbackName = (projectName || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return fallbackName || 'website';
}

export function buildScreenshotsPdfFilename(
  websiteUrl: string,
  projectName?: string,
  variant: ScreenshotVariant = 'viewport'
): string {
  const suffix = variant === 'fullPage' ? 'full-page' : 'screenshots';
  return `${sanitizeExportSlug(websiteUrl, projectName)}-${suffix}.pdf`;
}

export function buildScreenshotsZipFilename(
  websiteUrl: string,
  projectName?: string,
  variant: ScreenshotVariant = 'viewport'
): string {
  const suffix = variant === 'fullPage' ? 'full-page' : 'screenshots';
  return `${sanitizeExportSlug(websiteUrl, projectName)}-${suffix}.zip`;
}

export function getZipImageExtension(format: ExportFormat): string {
  if (format === 'jpeg') return 'jpg';
  return format;
}

export function buildZipEntryFilename(
  device: DeviceKind,
  format: ExportFormat,
  variant: ScreenshotVariant = 'viewport'
): string {
  const suffix = variant === 'fullPage' ? '-full-page' : '';
  return `${EXPORT_DEVICE_FILENAMES[device]}${suffix}.${getZipImageExtension(format)}`;
}

export function buildZipSegmentEntryPath(params: {
  device: DeviceKind;
  partNumber: number;
  totalParts: number;
  format: ExportFormat;
  variant: ScreenshotVariant;
  includeDeviceNamesInFilenames?: boolean;
  useFolderStructure?: boolean;
}): string {
  const ext = getZipImageExtension(params.format);
  const folder = EXPORT_DEVICE_FILENAMES[params.device];
  const includeDevName = params.includeDeviceNamesInFilenames !== false;
  const partStr = `part-${String(params.partNumber).padStart(2, '0')}`;
  const useFolders =
    params.useFolderStructure ?? (params.variant === 'fullPage' || params.totalParts > 1);

  if (useFolders) {
    const filename = includeDevName ? `${folder}-${partStr}.${ext}` : `${partStr}.${ext}`;
    return `${folder}/${filename}`;
  }

  if (params.totalParts > 1) {
    return includeDevName ? `${folder}-${partStr}.${ext}` : `${partStr}.${ext}`;
  }
  return `${folder}.${ext}`;
}

/**
 * Resolves the best available screenshot set for a project & requested variant
 * without recapturing websites unnecessarily.
 */
export function resolveProjectScreenshotsForVariant(
  project: MockupProject,
  variant: ScreenshotVariant
): Partial<Record<DeviceKind, ScreenshotAsset>> {
  const result: Partial<Record<DeviceKind, ScreenshotAsset>> = {};
  const preferredMap =
    variant === 'fullPage' ? project.fullPageScreenshots : project.viewportScreenshots;

  for (const kind of EXPORT_DEVICE_ORDER) {
    const preferred = preferredMap?.[kind];
    if (preferred?.dataUrl) {
      result[kind] = preferred;
      continue;
    }

    const active = project.screenshots[kind];
    if (!active?.dataUrl) continue;

    // Uploaded screenshots have no capture mode restriction and are always available
    if (active.source === 'uploaded') {
      result[kind] = active;
      continue;
    }

    const activeIsFullPage = isAssetFullPage(active);
    if (
      (variant === 'fullPage' && activeIsFullPage) ||
      (variant === 'viewport' && !activeIsFullPage)
    ) {
      result[kind] = active;
    }
  }

  return result;
}

export function getAvailableScreenshotVariants(project: MockupProject): {
  hasViewport: boolean;
  hasFullPage: boolean;
  hasAny: boolean;
} {
  const vp = resolveProjectScreenshotsForVariant(project, 'viewport');
  const fp = resolveProjectScreenshotsForVariant(project, 'fullPage');
  const hasViewport = Object.keys(vp).length > 0;
  const hasFullPage = Object.keys(fp).length > 0;
  return {
    hasViewport,
    hasFullPage,
    hasAny: hasViewport || hasFullPage || Object.keys(project.screenshots).length > 0,
  };
}

export interface PdfSlicePlan {
  pageIndexInDevice: number;
  totalPagesInDevice: number;
  segmentIndex?: number;
  segmentPartNumber?: number;
  totalSegments?: number;
  segmentWidth?: number;
  segmentHeight?: number;
  sx: number;
  sy: number;
  sWidth: number;
  sHeight: number;
  drawXMm: number;
  drawYMm: number;
  drawWidthMm: number;
  drawHeightMm: number;
}

export interface PdfDevicePagePlan {
  device: DeviceKind;
  orientation: 'portrait' | 'landscape';
  pageWidthMm: number;
  pageHeightMm: number;
  marginMm: number;
  headerHeightMm: number;
  slices: PdfSlicePlan[];
}

function resolvePageDimensionsMm(
  orientation: 'portrait' | 'landscape',
  pagePreset: PdfPagePreset,
  customWidthMm: number,
  customHeightMm: number
): { pageWidthMm: number; pageHeightMm: number } {
  if (pagePreset === 'custom') {
    const cW = Math.max(80, Math.min(1200, Number(customWidthMm) || 210));
    const cH = Math.max(80, Math.min(1200, Number(customHeightMm) || 297));
    const shortSide = Math.min(cW, cH);
    const longSide = Math.max(cW, cH);
    return {
      pageWidthMm: orientation === 'landscape' ? longSide : shortSide,
      pageHeightMm: orientation === 'landscape' ? shortSide : longSide,
    };
  }
  const preset = PDF_PAGE_PRESET_MM[pagePreset];
  return {
    pageWidthMm: orientation === 'landscape' ? preset.long : preset.short,
    pageHeightMm: orientation === 'landscape' ? preset.short : preset.long,
  };
}

/**
 * Pure geometry planner for laying out a single screenshot image onto one or more PDF pages.
 * Automatically picks portrait or landscape orientation and never stretches or distorts the image.
 */
export function planPdfPagesForScreenshot(params: {
  device: DeviceKind;
  imgWidth: number;
  imgHeight: number;
  viewportWidth?: number;
  viewportHeight?: number;
  pagePreset: PdfPagePreset;
  customWidthMm: number;
  customHeightMm: number;
  includeLabels: boolean;
  splitLongScreenshots: boolean;
  forceOrientation?: 'portrait' | 'landscape';
}): PdfDevicePagePlan {
  const safeW = Math.max(1, Math.round(params.imgWidth));
  const safeH = Math.max(1, Math.round(params.imgHeight));

  const isLongVertical = safeH / safeW > 1.35;
  let orientation: 'portrait' | 'landscape';
  if (params.forceOrientation) {
    orientation = params.forceOrientation;
  } else if (params.splitLongScreenshots && isLongVertical) {
    if (params.viewportWidth && params.viewportHeight) {
      orientation = params.viewportWidth >= params.viewportHeight ? 'landscape' : 'portrait';
    } else if (params.device === 'desktop' || params.device === 'laptop') {
      orientation = 'landscape';
    } else {
      orientation = 'portrait';
    }
  } else {
    orientation = safeW >= safeH ? 'landscape' : 'portrait';
  }

  const { pageWidthMm, pageHeightMm } = resolvePageDimensionsMm(
    orientation,
    params.pagePreset,
    params.customWidthMm,
    params.customHeightMm
  );

  const marginMm = 12;
  const headerHeightMm = params.includeLabels ? 11 : 0;
  const availWidthMm = Math.max(20, pageWidthMm - marginMm * 2);
  const availHeightMm = Math.max(20, pageHeightMm - marginMm * 2 - headerHeightMm);

  const imgAspect = safeH / safeW;
  const hasViewportRef = Boolean(
    params.viewportWidth &&
      params.viewportHeight &&
      params.viewportWidth > 0 &&
      params.viewportHeight > 0
  );
  const viewportAspect = hasViewportRef
    ? (params.viewportHeight as number) / (params.viewportWidth as number)
    : params.device === 'smartphone'
      ? 844 / 390
      : params.device === 'tablet'
        ? 1024 / 768
        : 1;

  const isLongBeyondViewport = imgAspect > viewportAspect * 1.2;
  const heightIfFitWidthMm = availWidthMm * imgAspect;
  const shouldSplit =
    params.splitLongScreenshots &&
    isLongBeyondViewport &&
    heightIfFitWidthMm > availHeightMm * 1.15;

  const slices: PdfSlicePlan[] = [];

  if (shouldSplit) {
    const sliceSourceHeight = Math.max(1, Math.floor((safeW * availHeightMm) / availWidthMm));
    const totalPages = Math.max(1, Math.ceil(safeH / sliceSourceHeight));

    for (let i = 0; i < totalPages; i++) {
      const sy = i * sliceSourceHeight;
      const sHeight = Math.min(sliceSourceHeight, safeH - sy);
      if (sHeight <= 0) break;

      const drawWidthMm = availWidthMm;
      const drawHeightMm = (sHeight / safeW) * drawWidthMm;
      const drawXMm = marginMm;
      const drawYMm = marginMm + headerHeightMm;

      slices.push({
        pageIndexInDevice: i,
        totalPagesInDevice: totalPages,
        sx: 0,
        sy,
        sWidth: safeW,
        sHeight,
        drawXMm,
        drawYMm,
        drawWidthMm,
        drawHeightMm,
      });
    }
  } else {
    const scale = Math.min(availWidthMm / safeW, availHeightMm / safeH);
    const drawWidthMm = safeW * scale;
    const drawHeightMm = safeH * scale;
    const drawXMm = marginMm + (availWidthMm - drawWidthMm) / 2;
    const drawYMm = marginMm + headerHeightMm + (availHeightMm - drawHeightMm) / 2;

    slices.push({
      pageIndexInDevice: 0,
      totalPagesInDevice: 1,
      sx: 0,
      sy: 0,
      sWidth: safeW,
      sHeight: safeH,
      drawXMm,
      drawYMm,
      drawWidthMm,
      drawHeightMm,
    });
  }

  return {
    device: params.device,
    orientation,
    pageWidthMm,
    pageHeightMm,
    marginMm,
    headerHeightMm,
    slices,
  };
}

/**
 * Multi-segment PDF layout planner for a complete ScreenshotAsset (single or multi-segment).
 * Renders every ordered vertical segment continuously from header through final footer without
 * ever stitching segments into an oversized >4000px image.
 */
export function planPdfPagesForAsset(params: {
  asset: ScreenshotAsset;
  pagePreset: PdfPagePreset;
  customWidthMm: number;
  customHeightMm: number;
  includeLabels: boolean;
  splitLongScreenshots: boolean;
  includeAllSections?: boolean;
}): PdfDevicePagePlan {
  const allSegments = getAssetSegments(params.asset);
  const segments =
    params.includeAllSections === false && allSegments.length > 0
      ? [allSegments[0]]
      : allSegments;

  const totalW = Math.max(1, Math.round(params.asset.width || segments[0]?.width || 1));
  const totalH = segments.reduce((sum, s) => sum + Math.max(1, Math.round(s.height)), 0);

  // Pick one consistent orientation for the entire device across all segments
  const isLongVertical = totalH / totalW > 1.35 || segments.length > 1;
  let orientation: 'portrait' | 'landscape';
  if (params.splitLongScreenshots && isLongVertical) {
    if (params.asset.viewport?.width && params.asset.viewport?.height) {
      orientation =
        params.asset.viewport.width >= params.asset.viewport.height ? 'landscape' : 'portrait';
    } else if (params.asset.device === 'desktop' || params.asset.device === 'laptop') {
      orientation = 'landscape';
    } else {
      orientation = 'portrait';
    }
  } else {
    orientation = totalW >= totalH ? 'landscape' : 'portrait';
  }

  const { pageWidthMm, pageHeightMm } = resolvePageDimensionsMm(
    orientation,
    params.pagePreset,
    params.customWidthMm,
    params.customHeightMm
  );
  const marginMm = 12;
  const headerHeightMm = params.includeLabels ? 11 : 0;

  const combinedSlices: PdfSlicePlan[] = [];

  segments.forEach((seg, segIdx) => {
    const segPlan = planPdfPagesForScreenshot({
      device: params.asset.device,
      imgWidth: seg.width,
      imgHeight: seg.height,
      viewportWidth: params.asset.viewport?.width,
      viewportHeight: params.asset.viewport?.height,
      pagePreset: params.pagePreset,
      customWidthMm: params.customWidthMm,
      customHeightMm: params.customHeightMm,
      includeLabels: params.includeLabels,
      splitLongScreenshots: params.splitLongScreenshots,
      forceOrientation: orientation,
    });

    for (const s of segPlan.slices) {
      combinedSlices.push({
        ...s,
        segmentIndex: segIdx,
        segmentPartNumber: seg.partNumber,
        totalSegments: segments.length,
        segmentWidth: seg.width,
        segmentHeight: seg.height,
      });
    }
  });

  const totalPagesInDevice = combinedSlices.length;
  for (let i = 0; i < totalPagesInDevice; i++) {
    combinedSlices[i].pageIndexInDevice = i;
    combinedSlices[i].totalPagesInDevice = totalPagesInDevice;
  }

  return {
    device: params.asset.device,
    orientation,
    pageWidthMm,
    pageHeightMm,
    marginMm,
    headerHeightMm,
    slices: combinedSlices,
  };
}

/**
 * Safely encodes an image slice onto an offscreen canvas, strictly enforcing
 * the <= 4000 x 4000 physical pixel limit.
 */
async function renderSliceToDataUrl(
  img: HTMLImageElement,
  sx: number,
  sy: number,
  sWidth: number,
  sHeight: number,
  mime: 'image/png' | 'image/jpeg' | 'image/webp',
  quality?: number,
  maxEdge = MAX_EXPORT_IMAGE_DIMENSION
): Promise<string> {
  const safeMaxEdge = Math.max(280, Math.min(MAX_EXPORT_IMAGE_DIMENSION, Math.round(maxEdge)));
  let targetW = Math.max(1, Math.round(sWidth));
  let targetH = Math.max(1, Math.round(sHeight));

  if (targetW > safeMaxEdge || targetH > safeMaxEdge) {
    const ratio = Math.min(safeMaxEdge / targetW, safeMaxEdge / targetH);
    targetW = Math.max(1, Math.round(targetW * ratio));
    targetH = Math.max(1, Math.round(targetH * ratio));
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas memory limit reached while encoding screenshot.');
  }

  if (mime === 'image/jpeg') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sWidth, sHeight, 0, 0, targetW, targetH);

  const dataUrl = canvas.toDataURL(mime, quality);
  canvas.width = 0;
  canvas.height = 0;
  return dataUrl;
}

function decodeBase64DataUrlToBlob(dataUrl: string, fallbackMime: string): Blob | null {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  const header = dataUrl.slice(0, commaIdx);
  if (!header.includes(';base64')) return null;

  const mimeMatch = header.match(/^data:([^;]+);/i);
  const mime = mimeMatch ? mimeMatch[1] : fallbackMime;
  const binary = atob(dataUrl.slice(commaIdx + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

interface EncodedOutputPart {
  blob: Blob;
  width: number;
  height: number;
  offsetY: number;
}

/**
 * Encodes a single ScreenshotSegment into one or more Blobs each strictly <= 4000 x maxSegmentHeight.
 * If the segment already fits within maxSegmentHeight and is base64 PNG when PNG is requested,
 * it uses the zero-recompression lossless byte decode path.
 * If the segment exceeds maxSegmentHeight (e.g. user selected 2000px limit or uploaded an oversized image),
 * it cleanly splits it vertically into ordered sub-segments without distortion.
 */
async function encodeSegmentWithinLimit(
  segment: ScreenshotSegment,
  deviceLabel: string,
  format: ExportFormat,
  quality: number,
  maxSegmentHeight: number,
  autoSplitOversized: boolean
): Promise<EncodedOutputPart[]> {
  const safeMaxH = Math.max(500, Math.min(MAX_EXPORT_IMAGE_DIMENSION, Math.round(maxSegmentHeight)));
  const targetMime =
    format === 'jpeg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : 'image/png';

  // Zero-recompression fast path for already-bounded PNG segments
  if (
    format === 'png' &&
    segment.dataUrl.startsWith('data:image/png;base64,') &&
    segment.width <= MAX_EXPORT_IMAGE_DIMENSION &&
    segment.height <= safeMaxH
  ) {
    const directBlob = decodeBase64DataUrlToBlob(segment.dataUrl, 'image/png');
    if (directBlob) {
      return [
        {
          blob: directBlob,
          width: segment.width,
          height: segment.height,
          offsetY: segment.offsetY,
        },
      ];
    }
  }

  const img = await loadImageElement(segment.dataUrl);
  if (!img || img.naturalWidth === 0 || img.naturalHeight === 0) {
    throw new Error(`Could not decode ${deviceLabel} screenshot segment ${segment.partNumber}.`);
  }

  const srcW = img.naturalWidth;
  const srcH = img.naturalHeight;

  // If width > 4000, scale down proportionally first to strictly enforce <= 4000 width
  const widthScale = srcW > MAX_EXPORT_IMAGE_DIMENSION ? MAX_EXPORT_IMAGE_DIMENSION / srcW : 1;
  const outW = Math.min(MAX_EXPORT_IMAGE_DIMENSION, Math.max(1, Math.round(srcW * widthScale)));

  const needsVerticalSplit = autoSplitOversized && Math.round(srcH * widthScale) > safeMaxH;
  const results: EncodedOutputPart[] = [];

  if (needsVerticalSplit) {
    const maxSrcSliceH = Math.max(1, Math.floor(safeMaxH / widthScale));
    let cursorY = 0;
    while (cursorY < srcH) {
      const sliceSrcH = Math.min(maxSrcSliceH, srcH - cursorY);
      const outH = Math.min(safeMaxH, Math.max(1, Math.round(sliceSrcH * widthScale)));

      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Could not initialize image canvas. Browser memory may be constrained.');
      }
      if (format === 'jpeg') {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, outW, outH);
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, cursorY, srcW, sliceSrcH, 0, 0, outW, outH);

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => {
            if (!b) {
              reject(new Error(`Failed to encode ${deviceLabel} part as ${format.toUpperCase()}.`));
              return;
            }
            resolve(b);
          },
          targetMime,
          format === 'png' ? undefined : quality
        );
      });
      canvas.width = 0;
      canvas.height = 0;

      results.push({
        blob,
        width: outW,
        height: outH,
        offsetY: segment.offsetY + Math.round(cursorY * widthScale),
      });
      cursorY += sliceSrcH;
    }
    return results;
  }

  // Single bounded output (scale proportionally if non-splitting and exceeds 4000 x safeMaxH)
  const fitScale = Math.min(1, MAX_EXPORT_IMAGE_DIMENSION / srcW, safeMaxH / srcH);
  const finalW = Math.min(MAX_EXPORT_IMAGE_DIMENSION, Math.max(1, Math.round(srcW * fitScale)));
  const finalH = Math.min(safeMaxH, Math.max(1, Math.round(srcH * fitScale)));

  const canvas = document.createElement('canvas');
  canvas.width = finalW;
  canvas.height = finalH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize image conversion canvas. Browser memory may be constrained.');
  }
  if (format === 'jpeg') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, finalW, finalH);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, srcW, srcH, 0, 0, finalW, finalH);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (!b) {
          reject(new Error(`Failed to encode ${deviceLabel} as ${format.toUpperCase()}.`));
          return;
        }
        resolve(b);
      },
      targetMime,
      format === 'png' ? undefined : quality
    );
  });
  canvas.width = 0;
  canvas.height = 0;

  return [
    {
      blob,
      width: finalW,
      height: finalH,
      offsetY: segment.offsetY,
    },
  ];
}

export interface PdfGenerationResult {
  blob: Blob;
  filename: string;
  totalPages: number;
  includedDevices: DeviceKind[];
}

/**
 * Generates a multi-page PDF document containing raw selected website screenshots
 * (no device bezels/frames), rendering all ordered vertical segments seamlessly through the footer.
 */
export async function generateScreenshotsPdf(
  project: MockupProject,
  options: PdfExportOptions,
  onProgress?: (stage: string) => void
): Promise<PdfGenerationResult> {
  const variantShots = resolveProjectScreenshotsForVariant(project, options.screenshotVariant);
  const selectedAssets = options.devices
    .map((d) => variantShots[d])
    .filter((a): a is ScreenshotAsset => Boolean(a?.dataUrl));

  if (selectedAssets.length === 0) {
    throw new Error('No screenshots available for the selected devices.');
  }

  let doc: jsPDF | null = null;
  let totalPages = 0;
  const includedDevices: DeviceKind[] = [];

  const displaySiteTitle =
    (project.websiteUrl || '').replace(/^https?:\/\//i, '').replace(/\/+$/, '') ||
    project.name ||
    'Website Screenshots';

  for (let idx = 0; idx < selectedAssets.length; idx++) {
    const asset = selectedAssets[idx];
    const label = EXPORT_DEVICE_LABELS[asset.device];
    const allSegments = getAssetSegments(asset);
    const activeSegments =
      options.includeAllSections === false && allSegments.length > 0
        ? [allSegments[0]]
        : allSegments;

    onProgress?.(
      `Preparing ${label} (${activeSegments.length} ${activeSegments.length === 1 ? 'part' : 'parts'})...`
    );

    const plan = planPdfPagesForAsset({
      asset,
      pagePreset: options.pagePreset,
      customWidthMm: options.customWidthMm,
      customHeightMm: options.customHeightMm,
      includeLabels: options.includeLabels,
      splitLongScreenshots: options.splitLongScreenshots,
      includeAllSections: options.includeAllSections,
    });

    // Cache loaded HTMLImageElement per segment index so multi-slice segments decode only once
    const loadedSegImages = new Map<number, HTMLImageElement>();
    let deviceAdded = false;

    for (const slice of plan.slices) {
      const segIdx = slice.segmentIndex ?? 0;
      const seg = activeSegments[segIdx];
      if (!seg?.dataUrl) continue;

      let img = loadedSegImages.get(segIdx);
      if (!img) {
        const loaded = await loadImageElement(seg.dataUrl);
        if (!loaded || loaded.naturalWidth === 0 || loaded.naturalHeight === 0) {
          continue;
        }
        loadedSegImages.set(segIdx, loaded);
        img = loaded;
      }

      if (!deviceAdded) {
        includedDevices.push(asset.device);
        deviceAdded = true;
      }

      if (!doc) {
        doc = new jsPDF({
          orientation: plan.orientation,
          unit: 'mm',
          format: [plan.pageWidthMm, plan.pageHeightMm],
          compress: true,
        });
      } else {
        doc.addPage([plan.pageWidthMm, plan.pageHeightMm], plan.orientation);
      }

      totalPages += 1;

      // Subtle white paper background
      doc.setFillColor(255, 255, 255);
      doc.rect(0, 0, plan.pageWidthMm, plan.pageHeightMm, 'F');

      if (options.includeLabels) {
        const headerY = plan.marginMm + 4.5;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(24, 24, 27);
        doc.text(displaySiteTitle.slice(0, 80), plan.marginMm, headerY);

        const partSuffix =
          slice.totalPagesInDevice > 1
            ? ` · Page ${slice.pageIndexInDevice + 1}/${slice.totalPagesInDevice}`
            : '';
        const rightMeta = `${label}${partSuffix} · ${asset.width}×${asset.height}px`;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(113, 113, 122);
        doc.text(rightMeta, plan.pageWidthMm - plan.marginMm, headerY, { align: 'right' });

        doc.setDrawColor(228, 228, 231);
        doc.setLineWidth(0.25);
        doc.line(
          plan.marginMm,
          plan.marginMm + plan.headerHeightMm - 2.5,
          plan.pageWidthMm - plan.marginMm,
          plan.marginMm + plan.headerHeightMm - 2.5
        );
      }

      const coversWholeSegment =
        slice.sx === 0 &&
        slice.sy === 0 &&
        slice.sWidth === img.naturalWidth &&
        slice.sHeight === img.naturalHeight;

      const isDirectBoundedPng =
        coversWholeSegment &&
        seg.dataUrl.startsWith('data:image/png;') &&
        img.naturalWidth <= MAX_EXPORT_IMAGE_DIMENSION &&
        img.naturalHeight <= MAX_EXPORT_IMAGE_DIMENSION;

      const imgDataUrl = isDirectBoundedPng
        ? seg.dataUrl
        : await renderSliceToDataUrl(
            img,
            slice.sx,
            slice.sy,
            slice.sWidth,
            slice.sHeight,
            'image/png',
            undefined,
            MAX_EXPORT_IMAGE_DIMENSION
          );

      doc.addImage(
        imgDataUrl,
        'PNG',
        slice.drawXMm,
        slice.drawYMm,
        slice.drawWidthMm,
        slice.drawHeightMm,
        undefined,
        'FAST'
      );

      // Subtle hairline border around screenshot for crisp white-on-white separation
      doc.setDrawColor(228, 228, 231);
      doc.setLineWidth(0.2);
      doc.rect(slice.drawXMm, slice.drawYMm, slice.drawWidthMm, slice.drawHeightMm, 'S');
    }
  }

  if (!doc || totalPages === 0) {
    throw new Error('Failed to load any valid screenshots for PDF generation.');
  }

  onProgress?.('Finalizing PDF document...');
  const blob = doc.output('blob');
  const filename = buildScreenshotsPdfFilename(
    project.websiteUrl,
    project.name,
    options.screenshotVariant
  );

  return {
    blob,
    filename,
    totalPages,
    includedDevices,
  };
}

export interface ZipManifestSegmentEntry {
  partNumber: number;
  totalParts: number;
  file: string;
  width: number;
  height: number;
  offsetY: number;
  cssOffsetY?: number;
  cssHeight?: number;
}

export interface ZipManifestDeviceEntry {
  device: DeviceKind;
  label: string;
  folder: string;
  viewport: { width: number; height: number } | null;
  captureMode: string;
  resolvedCaptureMode: string;
  totalWidth: number;
  totalHeight: number;
  documentHeight?: number;
  maxSegmentHeight: number;
  segmentCount: number;
  status: 'complete' | 'truncated';
  truncated: boolean;
  truncationReason?: string;
  fallbackApplied: boolean;
  fallbackReason?: string;
  fitWarning?: string;
  parts: ZipManifestSegmentEntry[];
}

export interface ZipExportManifest {
  schemaVersion: '1.0';
  generatedAt: string;
  websiteUrl: string;
  projectName: string;
  exportVariant: ScreenshotVariant;
  format: ExportFormat;
  maxImageResolution: {
    width: number;
    height: number;
  };
  preserveOriginalQuality: boolean;
  includeAllSections: boolean;
  devices: ZipManifestDeviceEntry[];
}

export interface EstimatedZipPlan {
  totalImages: number;
  entries: Array<{
    device: DeviceKind;
    partNumber: number;
    totalParts: number;
    path: string;
    width: number;
    height: number;
  }>;
  perDevicePartCounts: Partial<Record<DeviceKind, number>>;
}

/**
 * Pure estimator that predicts the exact output filenames, folder structure, and part counts
 * for a ZIP export before invoking browser canvas encoding.
 */
export function estimateZipExportPlan(
  project: MockupProject,
  options: ZipExportOptions
): EstimatedZipPlan {
  const variantShots = resolveProjectScreenshotsForVariant(project, options.screenshotVariant);
  const maxSegH = Math.max(
    500,
    Math.min(MAX_EXPORT_IMAGE_DIMENSION, Math.round(options.maxSegmentHeight || MAX_EXPORT_IMAGE_DIMENSION))
  );
  const autoSplit = options.autoSplitOversized !== false;
  const includeAll = options.includeAllSections !== false;
  const includeDevName = options.includeDeviceNamesInFilenames !== false;

  const entries: EstimatedZipPlan['entries'] = [];
  const perDevicePartCounts: Partial<Record<DeviceKind, number>> = {};

  for (const device of options.devices) {
    const asset = variantShots[device];
    if (!asset?.dataUrl) continue;

    const rawSegments = getAssetSegments(asset);
    const activeSegments = includeAll ? rawSegments : [rawSegments[0]];
    const plannedParts: Array<{ width: number; height: number }> = [];

    for (const seg of activeSegments) {
      const widthScale = seg.width > MAX_EXPORT_IMAGE_DIMENSION ? MAX_EXPORT_IMAGE_DIMENSION / seg.width : 1;
      const scaledW = Math.min(MAX_EXPORT_IMAGE_DIMENSION, Math.max(1, Math.round(seg.width * widthScale)));
      const scaledH = Math.max(1, Math.round(seg.height * widthScale));

      if (autoSplit && scaledH > maxSegH) {
        let rem = scaledH;
        while (rem > 0) {
          const h = Math.min(maxSegH, rem);
          plannedParts.push({ width: scaledW, height: h });
          rem -= h;
        }
      } else {
        const fitScale = Math.min(1, MAX_EXPORT_IMAGE_DIMENSION / seg.width, maxSegH / seg.height);
        plannedParts.push({
          width: Math.min(MAX_EXPORT_IMAGE_DIMENSION, Math.max(1, Math.round(seg.width * fitScale))),
          height: Math.min(maxSegH, Math.max(1, Math.round(seg.height * fitScale))),
        });
      }
    }

    const totalParts = plannedParts.length;
    perDevicePartCounts[device] = totalParts;
    const useFolderStructure = options.screenshotVariant === 'fullPage' || totalParts > 1;

    plannedParts.forEach((p, idx) => {
      entries.push({
        device,
        partNumber: idx + 1,
        totalParts,
        path: buildZipSegmentEntryPath({
          device,
          partNumber: idx + 1,
          totalParts,
          format: options.format,
          variant: options.screenshotVariant,
          includeDeviceNamesInFilenames: includeDevName,
          useFolderStructure,
        }),
        width: p.width,
        height: p.height,
      });
    });
  }

  return {
    totalImages: entries.length,
    entries,
    perDevicePartCounts,
  };
}

export interface ZipGenerationResult {
  blob: Blob;
  filename: string;
  fileList: string[];
  imageCount: number;
  manifest: ZipExportManifest;
}

/**
 * Packages selected raw website screenshots (no bezels/frames) into a structured ZIP archive
 * with per-device folders, ordered vertical segments each strictly <= 4000 x maxSegmentHeight,
 * and a root manifest.json containing complete capture metadata.
 */
export async function generateScreenshotsZip(
  project: MockupProject,
  options: ZipExportOptions,
  onProgress?: (stage: string) => void
): Promise<ZipGenerationResult> {
  const variantShots = resolveProjectScreenshotsForVariant(project, options.screenshotVariant);
  const selectedAssets = options.devices
    .map((d) => variantShots[d])
    .filter((a): a is ScreenshotAsset => Boolean(a?.dataUrl));

  if (selectedAssets.length === 0) {
    throw new Error('No screenshots available for the selected devices.');
  }

  const maxSegmentHeight = Math.max(
    500,
    Math.min(
      MAX_EXPORT_IMAGE_DIMENSION,
      Math.round(options.maxSegmentHeight || MAX_EXPORT_IMAGE_DIMENSION)
    )
  );
  const preserveOriginalQuality = options.preserveOriginalQuality !== false;
  const includeDeviceNamesInFilenames = options.includeDeviceNamesInFilenames !== false;
  const includeAllSections = options.includeAllSections !== false;
  const autoSplitOversized = options.autoSplitOversized !== false;
  const effectiveQuality = preserveOriginalQuality ? Math.max(0.96, options.quality) : options.quality;

  const zip = new JSZip();
  const fileList: string[] = [];
  const manifestDevices: ZipManifestDeviceEntry[] = [];
  let imageCount = 0;

  for (let idx = 0; idx < selectedAssets.length; idx++) {
    const asset = selectedAssets[idx];
    const label = EXPORT_DEVICE_LABELS[asset.device];
    const folder = EXPORT_DEVICE_FILENAMES[asset.device];
    const rawSegments = getAssetSegments(asset);
    const activeSegments = includeAllSections ? rawSegments : [rawSegments[0]];

    const encodedParts: EncodedOutputPart[] = [];
    for (let s = 0; s < activeSegments.length; s++) {
      onProgress?.(
        `Encoding ${label} segment ${s + 1}/${activeSegments.length} (${idx + 1}/${selectedAssets.length})...`
      );
      const outParts = await encodeSegmentWithinLimit(
        activeSegments[s],
        label,
        options.format,
        effectiveQuality,
        maxSegmentHeight,
        autoSplitOversized
      );
      encodedParts.push(...outParts);
    }

    const totalParts = encodedParts.length;
    const useFolderStructure = options.screenshotVariant === 'fullPage' || totalParts > 1;
    const manifestParts: ZipManifestSegmentEntry[] = [];

    for (let pIdx = 0; pIdx < totalParts; pIdx++) {
      const part = encodedParts[pIdx];
      const partNumber = pIdx + 1;
      const entryPath = buildZipSegmentEntryPath({
        device: asset.device,
        partNumber,
        totalParts,
        format: options.format,
        variant: options.screenshotVariant,
        includeDeviceNamesInFilenames,
        useFolderStructure,
      });

      zip.file(entryPath, part.blob);
      fileList.push(entryPath);
      imageCount += 1;

      manifestParts.push({
        partNumber,
        totalParts,
        file: entryPath,
        width: part.width,
        height: part.height,
        offsetY: part.offsetY,
      });
    }

    const totalEncodedWidth = manifestParts[0]?.width || asset.width;
    const totalEncodedHeight = manifestParts.reduce((sum, p) => sum + p.height, 0);

    manifestDevices.push({
      device: asset.device,
      label,
      folder,
      viewport: asset.viewport ? { ...asset.viewport } : null,
      captureMode: asset.captureMode || options.screenshotVariant,
      resolvedCaptureMode: asset.resolvedCaptureMode || asset.captureMode || options.screenshotVariant,
      totalWidth: totalEncodedWidth,
      totalHeight: totalEncodedHeight,
      documentHeight: asset.documentHeight,
      maxSegmentHeight,
      segmentCount: totalParts,
      status: asset.truncated ? 'truncated' : 'complete',
      truncated: Boolean(asset.truncated),
      truncationReason: asset.truncationReason,
      fallbackApplied: Boolean(asset.fallbackApplied),
      fallbackReason: asset.fallbackReason,
      fitWarning: asset.fitWarning,
      parts: manifestParts,
    });
  }

  if (imageCount === 0) {
    throw new Error('No valid screenshot images could be packaged into the ZIP archive.');
  }

  const manifest: ZipExportManifest = {
    schemaVersion: '1.0',
    generatedAt: new Date().toISOString(),
    websiteUrl: project.websiteUrl || '',
    projectName: project.name || 'Website Mockup',
    exportVariant: options.screenshotVariant,
    format: options.format,
    maxImageResolution: {
      width: MAX_EXPORT_IMAGE_DIMENSION,
      height: maxSegmentHeight,
    },
    preserveOriginalQuality,
    includeAllSections,
    devices: manifestDevices,
  };

  zip.file('manifest.json', JSON.stringify(manifest, null, 2));
  fileList.push('manifest.json');

  onProgress?.('Compressing ZIP archive...');
  const zipBlob = await zip.generateAsync(
    {
      type: 'blob',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    },
    (metadata) => {
      onProgress?.(`Compressing ZIP archive (${Math.round(metadata.percent)}%)...`);
    }
  );

  const filename = buildScreenshotsZipFilename(
    project.websiteUrl,
    project.name,
    options.screenshotVariant
  );

  return {
    blob: zipBlob,
    filename,
    fileList,
    imageCount,
    manifest,
  };
}
