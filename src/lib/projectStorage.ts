import { DEVICE_SPECS } from './deviceSpecs';
import {
  cloneTemplateDevices,
  DEFAULT_BACKGROUND,
  DEFAULT_TEMPLATE_ID,
  TEMPLATES,
} from './templates';
import {
  DEFAULT_MORPH_PRO_CONFIG,
  VIDEO_RESOLUTIONS,
  type VideoProjectState,
  type VideoScene,
  type VideoStylePresetId,
  type WebsiteAnalysis,
} from '../types/video';
import type {
  BackgroundConfig,
  CaptureSettings,
  DeviceKind,
  DeviceTransform,
  ExportSettings,
  GeneratedVideoRecord,
  MockupProject,
  ScreenshotAsset,
  ScreenshotSegment,
  SyncQueueItem,
} from '../types/mockup';

const DB_NAME = 'mockup-studio-db';
const DB_VERSION = 3;
const STORE_PROJECTS = 'projects';
const STORE_MEDIA_CACHE = 'mediaCache';
const STORE_MEDIA_BLOBS = 'mediaBlobs';
const STORE_SYNC_QUEUE = 'syncQueue';
const STORE_VIDEO_LIBRARY = 'videoLibrary';

const ACTIVE_PROJECT_KEY = 'mockup-studio-active-project-id';
const SAFE_MODE_STORAGE_KEY = 'mockup-studio-safe-mode';
const AUTO_SYNC_PREF_KEY = 'mockup-studio-auto-sync-enabled';
export const PROJECT_SCHEMA_VERSION = 3;

const MAX_LOCAL_VIDEO_BLOB_BYTES = 90 * 1024 * 1024; // 90 MB safety cap for IndexedDB video caching

const DEVICE_KINDS: DeviceKind[] = ['desktop', 'laptop', 'tablet', 'smartphone'];
const VALID_TEMPLATE_IDS = new Set(TEMPLATES.map((t) => t.id));
const VALID_FINISHES = new Set(['space-black', 'silver', 'titanium']);
const VALID_FIT_MODES = new Set(['cover', 'contain']);
const VALID_BG_TYPES = new Set(['solid', 'linear-gradient', 'radial-gradient', 'transparent']);
const VALID_EXPORT_FORMATS = new Set(['png', 'jpeg', 'webp']);
const VALID_EXPORT_PRESETS = new Set(['720p', '1080p', '1440p', '4k', 'custom']);
const VALID_ASPECT_RATIOS = new Set(['16:9', '4:3', '1:1', '9:16']);
const VALID_CAPTURE_MODES = new Set([
  'viewport',
  'fullPage',
  'fullPageSingle',
  'fullPageAutoSplit',
  'fullPageFit4000',
]);
const VALID_RESOLVED_CAPTURE_MODES = new Set([
  'viewport',
  'fullPageSingle',
  'fullPageAutoSplit',
  'fullPageFit4000',
]);

export interface CorruptedProjectRecord {
  index: number;
  id: string;
  reason: string;
  rawPreview: string;
}

export interface ProjectHydrationResult {
  projects: MockupProject[];
  corruptedRecords: CorruptedProjectRecord[];
  storageError: string | null;
}

export interface SaveProjectResult {
  ok: boolean;
  quotaExceeded?: boolean;
  error?: string;
}

export type StoredMediaBlobKind =
  | 'screenshot'
  | 'screenshot-segment'
  | 'brand-logo'
  | 'brand-asset'
  | 'audio'
  | 'video';

export interface StoredMediaBlobEntry {
  blobKey: string;
  projectId: string;
  kind: StoredMediaBlobKind;
  mimeType: string;
  sizeBytes: number;
  blob: Blob;
  updatedAt: number;
}

export interface MediaBlobStoreDeps {
  put: (entry: StoredMediaBlobEntry) => Promise<boolean>;
  get: (blobKey: string) => Promise<StoredMediaBlobEntry | null>;
}

export interface LocalStorageBreakdown {
  projectCount: number;
  screenshotBlobCount: number;
  brandBlobCount: number;
  videoCount: number;
  projectsBytes: number;
  mediaBlobsBytes: number;
  mediaCacheBytes: number;
  videoLibraryBytes: number;
  totalTrackedBytes: number;
  quotaBytes: number | null;
  usageBytes: number | null;
}

export interface StorageMigrationSummary {
  scanned: number;
  migrated: number;
  alreadyOptimized: number;
  failed: number;
  blobsWritten: number;
}

export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function finiteNumber(value: unknown, fallback: number, min?: number, max?: number): number {
  const num = typeof value === 'number' ? value : Number.NaN;
  if (!Number.isFinite(num)) return fallback;
  let clamped = num;
  if (typeof min === 'number') clamped = Math.max(min, clamped);
  if (typeof max === 'number') clamped = Math.min(max, clamped);
  return clamped;
}

function nonEmptyString(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim().length > 0 ? value : fallback;
}

function safeString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function safeBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/**
 * Lossless data URL -> binary Blob conversion (zero re-encoding, preserves exact original bytes).
 */
export function dataUrlToBinaryBlob(dataUrl: string): Blob {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('Invalid data URL format.');
  }
  const header = dataUrl.slice(0, commaIdx);
  const body = dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/data:([^;]+)/i);
  const mimeType = mimeMatch?.[1] || 'application/octet-stream';
  const isBase64 = /;base64/i.test(header);

  if (!isBase64) {
    const decoded = decodeURIComponent(body);
    return new Blob([decoded], { type: mimeType });
  }

  const binaryStr = atob(body);
  const len = binaryStr.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

/**
 * Lossless binary Blob -> data URL conversion (works identically in Browser and Node.js).
 */
export async function binaryBlobToDataUrl(blob: Blob, fallbackMimeType = 'image/png'): Promise<string> {
  const mimeType = blob.type || fallbackMimeType;
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...chunk);
  }
  return `data:${mimeType};base64,${btoa(binary)}`;
}

/**
 * Fast, deterministic non-cryptographic fingerprint for local Blob deduplication within a project.
 */
function buildFastMediaFingerprint(dataUrl: string): string {
  const len = dataUrl.length;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  // Sample head, middle, and tail evenly so multi-megabyte data URLs fingerprint in <1ms
  const step = Math.max(1, Math.floor(len / 512));
  for (let i = 0; i < len; i += step) {
    const code = dataUrl.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code ^ (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  // Always mix in final 32 chars
  const tailStart = Math.max(0, len - 32);
  for (let i = tailStart; i < len; i += 1) {
    const code = dataUrl.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
  }
  return `${len.toString(36)}_${(h1 >>> 0).toString(36)}_${(h2 >>> 0).toString(36)}`;
}

export function countProjectScreenshots(project: MockupProject): number {
  const devices = new Set<DeviceKind>();
  const inspect = (map: Partial<Record<DeviceKind, ScreenshotAsset>> | undefined) => {
    if (!map) return;
    for (const kind of DEVICE_KINDS) {
      const asset = map[kind];
      if (
        asset &&
        (Boolean(asset.dataUrl) ||
          Boolean(asset.localBlobKey) ||
          Boolean(asset.driveFileId) ||
          (Array.isArray(asset.segments) && asset.segments.length > 0))
      ) {
        devices.add(kind);
      }
    }
  };
  inspect(project.screenshots);
  inspect(project.viewportScreenshots);
  inspect(project.fullPageScreenshots);
  return devices.size;
}

export function projectHasInlineMedia(project: MockupProject): boolean {
  const checkMap = (map: Partial<Record<DeviceKind, ScreenshotAsset>> | undefined): boolean => {
    if (!map) return false;
    for (const kind of DEVICE_KINDS) {
      const asset = map[kind];
      if (!asset) continue;
      if (typeof asset.dataUrl === 'string' && asset.dataUrl.startsWith('data:')) return true;
      if (Array.isArray(asset.segments)) {
        for (const seg of asset.segments) {
          if (typeof seg.dataUrl === 'string' && seg.dataUrl.startsWith('data:')) return true;
        }
      }
    }
    return false;
  };
  if (checkMap(project.screenshots)) return true;
  if (checkMap(project.viewportScreenshots)) return true;
  if (checkMap(project.fullPageScreenshots)) return true;
  if (project.videoState?.analysis?.logoImageUrl?.startsWith('data:')) return true;
  if (project.videoState?.audioTrack?.dataUrl?.startsWith('data:')) return true;
  return false;
}

export function projectHasUnloadedBlobs(project: MockupProject): boolean {
  const checkMap = (map: Partial<Record<DeviceKind, ScreenshotAsset>> | undefined): boolean => {
    if (!map) return false;
    for (const kind of DEVICE_KINDS) {
      const asset = map[kind];
      if (!asset) continue;
      if ((!asset.dataUrl || asset.dataUrl.length === 0) && asset.localBlobKey) return true;
      if (Array.isArray(asset.segments)) {
        for (const seg of asset.segments) {
          if ((!seg.dataUrl || seg.dataUrl.length === 0) && seg.localBlobKey) return true;
        }
      }
    }
    return false;
  };
  if (checkMap(project.screenshots)) return true;
  if (checkMap(project.viewportScreenshots)) return true;
  if (checkMap(project.fullPageScreenshots)) return true;
  if (
    project.videoState?.analysis?.logoBlobKey &&
    !project.videoState.analysis.logoImageUrl
  ) {
    return true;
  }
  if (
    project.videoState?.audioTrack?.audioBlobKey &&
    !project.videoState.audioTrack.dataUrl
  ) {
    return true;
  }
  return false;
}

export function createNewProject(
  name = 'Untitled Website Mockup',
  websiteUrl = ''
): MockupProject {
  const now = Date.now();
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `proj-${now}-${Math.random().toString(36).slice(2, 8)}`;

  return {
    id,
    name,
    websiteUrl,
    templateId: DEFAULT_TEMPLATE_ID,
    devices: cloneTemplateDevices(DEFAULT_TEMPLATE_ID),
    screenshots: {},
    background: { ...DEFAULT_BACKGROUND },
    captureSettings: {
      viewports: {
        desktop: { ...DEVICE_SPECS.desktop.defaultViewport },
        laptop: { ...DEVICE_SPECS.laptop.defaultViewport },
        tablet: { ...DEVICE_SPECS.tablet.defaultViewport },
        smartphone: { ...DEVICE_SPECS.smartphone.defaultViewport },
      },
      delayMs: 350,
      fullPage: false,
      captureMode: 'viewport',
      maxSegmentHeight: 4000,
      maxFullPageHeight: 24000,
    },
    exportSettings: {
      format: 'png',
      presetId: '4k',
      width: 3840,
      height: 2160,
      aspectRatio: '16:9',
      transparent: false,
      quality: 0.94,
    },
    screenshotCount: 0,
    createdAt: now,
    updatedAt: now,
  };
}

function normalizeDeviceTransform(
  kind: DeviceKind,
  raw: unknown,
  fallback: DeviceTransform
): DeviceTransform {
  if (!raw || typeof raw !== 'object') return { ...fallback };
  const src = raw as Partial<DeviceTransform>;
  return {
    id: kind,
    visible: safeBoolean(src.visible, fallback.visible),
    x: finiteNumber(src.x, fallback.x, -4000, 8000),
    y: finiteNumber(src.y, fallback.y, -4000, 8000),
    scale: finiteNumber(src.scale, fallback.scale, 0.05, 5),
    rotation: finiteNumber(src.rotation, fallback.rotation, -360, 360),
    opacity: finiteNumber(src.opacity, fallback.opacity, 0, 1),
    shadowIntensity: finiteNumber(src.shadowIntensity, fallback.shadowIntensity, 0, 1),
    zIndex: finiteNumber(src.zIndex, fallback.zIndex, 0, 100),
    finish:
      typeof src.finish === 'string' && VALID_FINISHES.has(src.finish)
        ? (src.finish as DeviceTransform['finish'])
        : fallback.finish,
    fitMode:
      typeof src.fitMode === 'string' && VALID_FIT_MODES.has(src.fitMode)
        ? (src.fitMode as DeviceTransform['fitMode'])
        : fallback.fitMode,
    cropOffsetX: finiteNumber(src.cropOffsetX, fallback.cropOffsetX, -10, 10),
    cropOffsetY: finiteNumber(src.cropOffsetY, fallback.cropOffsetY, -10, 10),
    cropZoom: finiteNumber(src.cropZoom, fallback.cropZoom, 0.5, 6),
  };
}

function normalizeBackground(raw: unknown): BackgroundConfig {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_BACKGROUND };
  const src = raw as Partial<BackgroundConfig>;
  return {
    presetId: nonEmptyString(src.presetId, DEFAULT_BACKGROUND.presetId),
    type:
      typeof src.type === 'string' && VALID_BG_TYPES.has(src.type)
        ? (src.type as BackgroundConfig['type'])
        : DEFAULT_BACKGROUND.type,
    color: nonEmptyString(src.color, DEFAULT_BACKGROUND.color),
    gradientFrom: nonEmptyString(src.gradientFrom, DEFAULT_BACKGROUND.gradientFrom),
    gradientVia:
      typeof src.gradientVia === 'string' ? src.gradientVia : DEFAULT_BACKGROUND.gradientVia,
    gradientTo: nonEmptyString(src.gradientTo, DEFAULT_BACKGROUND.gradientTo),
    gradientAngle: finiteNumber(src.gradientAngle, DEFAULT_BACKGROUND.gradientAngle, 0, 360),
    opacity: finiteNumber(src.opacity, DEFAULT_BACKGROUND.opacity, 0, 1),
    shadowIntensity: finiteNumber(src.shadowIntensity, DEFAULT_BACKGROUND.shadowIntensity, 0, 1),
    canvasPadding: finiteNumber(src.canvasPadding, DEFAULT_BACKGROUND.canvasPadding, 0, 0.35),
  };
}

function normalizeScreenshotSegment(
  raw: unknown,
  index: number,
  total: number
): ScreenshotSegment | null {
  if (!raw || typeof raw !== 'object') return null;
  const src = raw as Partial<ScreenshotSegment>;
  const hasDataUrl = typeof src.dataUrl === 'string' && src.dataUrl.length > 0;
  const hasBlobKey = typeof src.localBlobKey === 'string' && src.localBlobKey.length > 0;
  const hasDriveId = typeof src.driveFileId === 'string' && src.driveFileId.length > 0;
  if (!hasDataUrl && !hasBlobKey && !hasDriveId) return null;

  return {
    dataUrl: typeof src.dataUrl === 'string' ? src.dataUrl : '',
    partNumber: finiteNumber(src.partNumber, index + 1, 1, 500),
    totalParts: finiteNumber(src.totalParts, total, 1, 500),
    width: finiteNumber(src.width, 1920, 1, 20000),
    height: finiteNumber(src.height, 1080, 1, 40000),
    offsetY: finiteNumber(src.offsetY, 0, 0, 200000),
    cssOffsetY:
      typeof src.cssOffsetY === 'number' && Number.isFinite(src.cssOffsetY)
        ? src.cssOffsetY
        : undefined,
    cssHeight:
      typeof src.cssHeight === 'number' && Number.isFinite(src.cssHeight)
        ? src.cssHeight
        : undefined,
    driveFileId: hasDriveId ? src.driveFileId : undefined,
    driveContentHash:
      typeof src.driveContentHash === 'string' && src.driveContentHash
        ? src.driveContentHash
        : undefined,
    localBlobKey: hasBlobKey ? src.localBlobKey : undefined,
  };
}

function normalizeScreenshotAsset(kind: DeviceKind, raw: unknown): ScreenshotAsset | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const src = raw as Partial<ScreenshotAsset>;
  const segments = Array.isArray(src.segments)
    ? src.segments
        .map((seg, idx) => normalizeScreenshotSegment(seg, idx, src.segments!.length))
        .filter((seg): seg is ScreenshotSegment => seg !== null)
    : undefined;

  const hasDataUrl = typeof src.dataUrl === 'string' && src.dataUrl.length > 0;
  const hasBlobKey = typeof src.localBlobKey === 'string' && src.localBlobKey.length > 0;
  const hasDriveId = typeof src.driveFileId === 'string' && src.driveFileId.length > 0;
  const hasSegments = Boolean(segments && segments.length > 0);
  if (!hasDataUrl && !hasBlobKey && !hasDriveId && !hasSegments) return undefined;

  const defaultVp = DEVICE_SPECS[kind].defaultViewport;

  return {
    device: kind,
    dataUrl: typeof src.dataUrl === 'string' ? src.dataUrl : '',
    segments: hasSegments ? segments : undefined,
    source: src.source === 'uploaded' ? 'uploaded' : 'captured',
    websiteUrl: typeof src.websiteUrl === 'string' ? src.websiteUrl : undefined,
    captureMode:
      typeof src.captureMode === 'string' && VALID_CAPTURE_MODES.has(src.captureMode)
        ? (src.captureMode as ScreenshotAsset['captureMode'])
        : undefined,
    resolvedCaptureMode:
      typeof src.resolvedCaptureMode === 'string' &&
      VALID_RESOLVED_CAPTURE_MODES.has(src.resolvedCaptureMode)
        ? (src.resolvedCaptureMode as ScreenshotAsset['resolvedCaptureMode'])
        : undefined,
    maxSegmentHeight:
      typeof src.maxSegmentHeight === 'number' && Number.isFinite(src.maxSegmentHeight)
        ? src.maxSegmentHeight
        : undefined,
    width: finiteNumber(src.width, defaultVp.width, 1, 20000),
    height: finiteNumber(src.height, defaultVp.height, 1, 80000),
    documentHeight:
      typeof src.documentHeight === 'number' &&
      Number.isFinite(src.documentHeight) &&
      src.documentHeight > 0
        ? src.documentHeight
        : undefined,
    capturedAt: finiteNumber(src.capturedAt, Date.now(), 0),
    viewport:
      src.viewport && typeof src.viewport === 'object'
        ? {
            width: finiteNumber(src.viewport.width, defaultVp.width, 100, 10000),
            height: finiteNumber(src.viewport.height, defaultVp.height, 100, 10000),
          }
        : undefined,
    isFullPage: typeof src.isFullPage === 'boolean' ? src.isFullPage : undefined,
    captureStatus:
      src.captureStatus === 'completed' || src.captureStatus === 'failed'
        ? src.captureStatus
        : undefined,
    truncated: typeof src.truncated === 'boolean' ? src.truncated : undefined,
    truncationReason: typeof src.truncationReason === 'string' ? src.truncationReason : undefined,
    fallbackApplied: typeof src.fallbackApplied === 'boolean' ? src.fallbackApplied : undefined,
    fallbackReason: typeof src.fallbackReason === 'string' ? src.fallbackReason : undefined,
    fitWarning: typeof src.fitWarning === 'string' ? src.fitWarning : undefined,
    tiledCapture: typeof src.tiledCapture === 'boolean' ? src.tiledCapture : undefined,
    driveFileId: hasDriveId ? src.driveFileId : undefined,
    driveContentHash:
      typeof src.driveContentHash === 'string' && src.driveContentHash
        ? src.driveContentHash
        : undefined,
    localBlobKey: hasBlobKey ? src.localBlobKey : undefined,
  };
}

function normalizeScreenshotMap(raw: unknown): Partial<Record<DeviceKind, ScreenshotAsset>> {
  if (!raw || typeof raw !== 'object') return {};
  const src = raw as Record<string, unknown>;
  const out: Partial<Record<DeviceKind, ScreenshotAsset>> = {};
  for (const kind of DEVICE_KINDS) {
    const asset = normalizeScreenshotAsset(kind, src[kind]);
    if (asset) out[kind] = asset;
  }
  return out;
}

function normalizeCaptureSettings(
  raw: unknown,
  fallback: CaptureSettings
): CaptureSettings {
  if (!raw || typeof raw !== 'object') return fallback;
  const src = raw as Partial<CaptureSettings>;
  const rawVps = (src.viewports || {}) as Partial<CaptureSettings['viewports']>;
  return {
    viewports: {
      desktop: {
        width: finiteNumber(rawVps.desktop?.width, fallback.viewports.desktop.width, 320, 4096),
        height: finiteNumber(rawVps.desktop?.height, fallback.viewports.desktop.height, 240, 4096),
      },
      laptop: {
        width: finiteNumber(rawVps.laptop?.width, fallback.viewports.laptop.width, 320, 4096),
        height: finiteNumber(rawVps.laptop?.height, fallback.viewports.laptop.height, 240, 4096),
      },
      tablet: {
        width: finiteNumber(rawVps.tablet?.width, fallback.viewports.tablet.width, 320, 4096),
        height: finiteNumber(rawVps.tablet?.height, fallback.viewports.tablet.height, 240, 4096),
      },
      smartphone: {
        width: finiteNumber(
          rawVps.smartphone?.width,
          fallback.viewports.smartphone.width,
          280,
          2048
        ),
        height: finiteNumber(
          rawVps.smartphone?.height,
          fallback.viewports.smartphone.height,
          320,
          4096
        ),
      },
    },
    delayMs: finiteNumber(src.delayMs, fallback.delayMs, 0, 15000),
    fullPage: safeBoolean(src.fullPage, fallback.fullPage),
    captureMode:
      typeof src.captureMode === 'string' && VALID_RESOLVED_CAPTURE_MODES.has(src.captureMode)
        ? (src.captureMode as CaptureSettings['captureMode'])
        : fallback.captureMode,
    maxSegmentHeight: finiteNumber(src.maxSegmentHeight, fallback.maxSegmentHeight ?? 4000, 500, 4000),
    maxFullPageHeight: finiteNumber(
      src.maxFullPageHeight,
      fallback.maxFullPageHeight ?? 24000,
      1000,
      80000
    ),
    deviceScaleFactor: src.deviceScaleFactor === 2 ? 2 : 1,
  };
}

function normalizeExportSettings(raw: unknown, fallback: ExportSettings): ExportSettings {
  if (!raw || typeof raw !== 'object') return fallback;
  const src = raw as Partial<ExportSettings>;
  return {
    format:
      typeof src.format === 'string' && VALID_EXPORT_FORMATS.has(src.format)
        ? (src.format as ExportSettings['format'])
        : fallback.format,
    presetId:
      typeof src.presetId === 'string' && VALID_EXPORT_PRESETS.has(src.presetId)
        ? (src.presetId as ExportSettings['presetId'])
        : fallback.presetId,
    width: finiteNumber(src.width, fallback.width, 256, 8192),
    height: finiteNumber(src.height, fallback.height, 256, 8192),
    aspectRatio:
      typeof src.aspectRatio === 'string' && VALID_ASPECT_RATIOS.has(src.aspectRatio)
        ? (src.aspectRatio as ExportSettings['aspectRatio'])
        : fallback.aspectRatio,
    transparent: safeBoolean(src.transparent, fallback.transparent),
    quality: finiteNumber(src.quality, fallback.quality, 0.1, 1),
  };
}

function normalizeAnalysis(
  raw: unknown,
  fallbackName: string,
  fallbackUrl: string
): WebsiteAnalysis | null {
  if (!raw || typeof raw !== 'object') return null;
  const src = raw as Partial<WebsiteAnalysis>;
  const rawColors = (src.brandColors || {}) as Partial<WebsiteAnalysis['brandColors']>;
  const rawType = (src.typography || {}) as Partial<WebsiteAnalysis['typography']>;

  const primary = nonEmptyString(rawColors.primary, '#2563EB');
  const secondary = nonEmptyString(rawColors.secondary, '#6366F1');
  const accent = nonEmptyString(rawColors.accent, '#38BDF8');
  const background = nonEmptyString(rawColors.background, '#09090B');
  const surface = nonEmptyString(rawColors.surface, '#121218');
  const text = nonEmptyString(rawColors.text, '#F4F4F5');
  const swatches =
    Array.isArray(rawColors.swatches) && rawColors.swatches.length > 0
      ? rawColors.swatches.filter((c): c is string => typeof c === 'string' && c.length > 0)
      : [primary, secondary, accent, background, text];

  return {
    url: safeString(src.url, fallbackUrl),
    domain: safeString(src.domain, ''),
    siteName: nonEmptyString(src.siteName, fallbackName),
    title: nonEmptyString(src.title, fallbackName),
    tagline: safeString(src.tagline, ''),
    logoText: nonEmptyString(src.logoText, fallbackName),
    logoImageUrl: typeof src.logoImageUrl === 'string' ? src.logoImageUrl : undefined,
    logoBlobKey:
      typeof src.logoBlobKey === 'string' && src.logoBlobKey ? src.logoBlobKey : undefined,
    logoDriveFileId:
      typeof src.logoDriveFileId === 'string' && src.logoDriveFileId
        ? src.logoDriveFileId
        : undefined,
    brandColors: {
      primary,
      secondary,
      accent,
      background,
      surface,
      text,
      swatches,
    },
    typography: {
      headingFont: nonEmptyString(rawType.headingFont, 'Plus Jakarta Sans'),
      bodyFont: nonEmptyString(rawType.bodyFont, 'DM Sans'),
      heroHeadline: nonEmptyString(rawType.heroHeadline, fallbackName),
      heroSubheadline: safeString(rawType.heroSubheadline, ''),
    },
    navLinks: Array.isArray(src.navLinks)
      ? src.navLinks.filter((x): x is string => typeof x === 'string')
      : [],
    ctaButtons: Array.isArray(src.ctaButtons)
      ? src.ctaButtons.filter((x): x is string => typeof x === 'string')
      : [],
    sections: Array.isArray(src.sections)
      ? src.sections.filter((s) => Boolean(s && typeof s === 'object'))
      : [],
    cardTitles: Array.isArray(src.cardTitles)
      ? src.cardTitles.filter((x): x is string => typeof x === 'string')
      : [],
    galleryImageCount: finiteNumber(src.galleryImageCount, 0, 0, 1000),
    hasFooter: safeBoolean(src.hasFooter, false),
    documentHeight: finiteNumber(src.documentHeight, 2400, 100, 100000),
    viewportWidth: finiteNumber(src.viewportWidth, 1920, 320, 8192),
    visualTone: src.visualTone || 'dark-tech',
    recommendedStyle: (src.recommendedStyle || 'cinematic-responsive-morph-pro') as VideoStylePresetId,
    extractionQuality: src.extractionQuality || 'screenshot-only',
    extractionNote: typeof src.extractionNote === 'string' ? src.extractionNote : undefined,
    analyzedAt: finiteNumber(src.analyzedAt, Date.now(), 0),
  };
}

function normalizeScene(raw: unknown, index: number): VideoScene | null {
  if (!raw || typeof raw !== 'object') return null;
  const src = raw as Partial<VideoScene>;
  if (typeof src.id !== 'string' || !src.id.trim()) return null;
  return {
    id: src.id,
    sceneNumber: finiteNumber(src.sceneNumber, index + 1, 1, 100),
    name: nonEmptyString(src.name, `Scene ${index + 1}`),
    component: src.component || 'HeroSectionReveal',
    durationSec: finiteNumber(src.durationSec, 4.5, 0.5, 60),
    websiteElements: Array.isArray(src.websiteElements)
      ? src.websiteElements.filter((x): x is string => typeof x === 'string')
      : [],
    cameraMovement: src.cameraMovement || 'dolly-in',
    easing: src.easing || 'expo-out',
    animationDescription: safeString(src.animationDescription, ''),
    transition: src.transition || 'cross-dissolve',
    backgroundStyle: src.backgroundStyle || 'dark-studio',
    overlayTitle: safeString(src.overlayTitle, ''),
    overlaySubtitle: safeString(src.overlaySubtitle, ''),
    sfxCue: src.sfxCue || 'none',
    renderEngine: src.renderEngine === 'veo' ? 'veo' : 'deterministic',
    deviceFocus: src.deviceFocus,
    scrollStartPct:
      typeof src.scrollStartPct === 'number' && Number.isFinite(src.scrollStartPct)
        ? src.scrollStartPct
        : undefined,
    scrollEndPct:
      typeof src.scrollEndPct === 'number' && Number.isFinite(src.scrollEndPct)
        ? src.scrollEndPct
        : undefined,
    highlightFocus: src.highlightFocus,
    veoPrompt: typeof src.veoPrompt === 'string' ? src.veoPrompt : undefined,
    veoClipUrl: typeof src.veoClipUrl === 'string' ? src.veoClipUrl : undefined,
    veoStatus: src.veoStatus,
    veoError: typeof src.veoError === 'string' ? src.veoError : undefined,
  };
}

function normalizeVideoState(
  raw: unknown,
  projectName: string,
  websiteUrl: string
): VideoProjectState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const src = raw as Partial<VideoProjectState>;
  const scenes = Array.isArray(src.scenes)
    ? src.scenes
        .map((s, idx) => normalizeScene(s, idx))
        .filter((s): s is VideoScene => s !== null)
    : [];

  if (scenes.length === 0) {
    return undefined;
  }

  const analysis = normalizeAnalysis(src.analysis, projectName, websiteUrl);
  const resolution =
    src.resolution && src.resolution in VIDEO_RESOLUTIONS ? src.resolution : '1080p';
  const fps = src.fps === 24 || src.fps === 30 || src.fps === 60 ? src.fps : 30;
  const enabledDevices =
    Array.isArray(src.morphProConfig?.enabledDevices) &&
    src.morphProConfig.enabledDevices.length > 0
      ? src.morphProConfig.enabledDevices.filter((d): d is DeviceKind =>
          DEVICE_KINDS.includes(d as DeviceKind)
        )
      : DEFAULT_MORPH_PRO_CONFIG.enabledDevices;

  return {
    ...src,
    creationMode: src.creationMode === 'manual' ? 'manual' : 'auto',
    stylePreset: (src.stylePreset || 'cinematic-responsive-morph-pro') as VideoStylePresetId,
    targetDurationSec: finiteNumber(src.targetDurationSec, 30, 5, 180),
    resolution,
    format: src.format === 'webm' ? 'webm' : 'mp4',
    fps,
    audioTrack: src.audioTrack && typeof src.audioTrack === 'object' ? src.audioTrack : null,
    sfxEnabled: safeBoolean(src.sfxEnabled, true),
    lastRender: src.lastRender && typeof src.lastRender === 'object' ? src.lastRender : null,
    renderEngine: src.renderEngine || 'remotion-browser',
    language: src.language === 'fr' || src.language === 'ar' ? src.language : 'en',
    animationIntensity:
      src.animationIntensity === 'subtle' || src.animationIntensity === 'dynamic'
        ? src.animationIntensity
        : 'balanced',
    showDescriptions: safeBoolean(src.showDescriptions, true),
    customInstructions: safeString(src.customInstructions, ''),
    analysis,
    scenes,
    storyboardSource: src.storyboardSource === 'gemini' ? 'gemini' : 'deterministic',
    morphProConfig: {
      ...DEFAULT_MORPH_PRO_CONFIG,
      ...(src.morphProConfig || {}),
      enabledDevices:
        enabledDevices.length > 0 ? enabledDevices : DEFAULT_MORPH_PRO_CONFIG.enabledDevices,
    },
  };
}

/**
 * Safely migrates and validates any legacy or partially-saved IndexedDB project record
 * without mutating valid user screenshots or crashing startup.
 */
export function normalizeHydratedProject(raw: unknown): MockupProject | null {
  if (!raw || typeof raw !== 'object') return null;
  const src = raw as Partial<MockupProject>;
  if (typeof src.id !== 'string' || !src.id.trim()) return null;

  const projectName = nonEmptyString(src.name, 'Untitled Website Mockup');
  const websiteUrl = safeString(src.websiteUrl, '');
  const fallback = createNewProject(projectName, websiteUrl);

  const templateId =
    typeof src.templateId === 'string' && VALID_TEMPLATE_IDS.has(src.templateId)
      ? src.templateId
      : DEFAULT_TEMPLATE_ID;
  const defaultDevices = cloneTemplateDevices(templateId);
  const mergedDevices = { ...defaultDevices };
  if (src.devices && typeof src.devices === 'object') {
    for (const kind of DEVICE_KINDS) {
      mergedDevices[kind] = normalizeDeviceTransform(kind, src.devices[kind], defaultDevices[kind]);
    }
  }

  const normalizedScreenshots = normalizeScreenshotMap(src.screenshots);
  const normalizedViewportScreenshots =
    src.viewportScreenshots && typeof src.viewportScreenshots === 'object'
      ? normalizeScreenshotMap(src.viewportScreenshots)
      : undefined;
  const normalizedFullPageScreenshots =
    src.fullPageScreenshots && typeof src.fullPageScreenshots === 'object'
      ? normalizeScreenshotMap(src.fullPageScreenshots)
      : undefined;

  const rawCloud = src.cloudSync && typeof src.cloudSync === 'object' ? src.cloudSync : undefined;
  const cloudSync = rawCloud
    ? {
        driveFolderId:
          typeof rawCloud.driveFolderId === 'string' && rawCloud.driveFolderId
            ? rawCloud.driveFolderId
            : undefined,
        driveFolderName:
          typeof rawCloud.driveFolderName === 'string' && rawCloud.driveFolderName
            ? rawCloud.driveFolderName
            : undefined,
        backupFileId:
          typeof rawCloud.backupFileId === 'string' && rawCloud.backupFileId
            ? rawCloud.backupFileId
            : undefined,
        cloudVideoStorageEnabled:
          typeof rawCloud.cloudVideoStorageEnabled === 'boolean'
            ? rawCloud.cloudVideoStorageEnabled
            : false,
        lastSyncedAt:
          typeof rawCloud.lastSyncedAt === 'number' && Number.isFinite(rawCloud.lastSyncedAt)
            ? rawCloud.lastSyncedAt
            : undefined,
        lastSyncedClientUpdatedAt:
          typeof rawCloud.lastSyncedClientUpdatedAt === 'number' &&
          Number.isFinite(rawCloud.lastSyncedClientUpdatedAt)
            ? rawCloud.lastSyncedClientUpdatedAt
            : undefined,
        ownerUid:
          typeof rawCloud.ownerUid === 'string' && rawCloud.ownerUid ? rawCloud.ownerUid : undefined,
        conflictDetectedAt:
          typeof rawCloud.conflictDetectedAt === 'number' &&
          Number.isFinite(rawCloud.conflictDetectedAt)
            ? rawCloud.conflictDetectedAt
            : undefined,
        remoteUpdatedAt:
          typeof rawCloud.remoteUpdatedAt === 'number' && Number.isFinite(rawCloud.remoteUpdatedAt)
            ? rawCloud.remoteUpdatedAt
            : undefined,
        lastSyncError:
          typeof rawCloud.lastSyncError === 'string' && rawCloud.lastSyncError
            ? rawCloud.lastSyncError
            : undefined,
        storageMigratedV3:
          typeof rawCloud.storageMigratedV3 === 'boolean' ? rawCloud.storageMigratedV3 : undefined,
      }
    : undefined;

  const project: MockupProject = {
    id: src.id,
    name: projectName,
    websiteUrl,
    templateId,
    devices: mergedDevices,
    screenshots: normalizedScreenshots,
    viewportScreenshots: normalizedViewportScreenshots,
    fullPageScreenshots: normalizedFullPageScreenshots,
    background: normalizeBackground(src.background),
    captureSettings: normalizeCaptureSettings(src.captureSettings, fallback.captureSettings),
    exportSettings: normalizeExportSettings(src.exportSettings, fallback.exportSettings),
    videoState: normalizeVideoState(src.videoState, projectName, websiteUrl),
    cloudSync,
    createdAt: finiteNumber(src.createdAt, fallback.createdAt, 0),
    updatedAt: finiteNumber(src.updatedAt, fallback.updatedAt, 0),
  };

  project.screenshotCount =
    typeof src.screenshotCount === 'number' && Number.isFinite(src.screenshotCount)
      ? Math.max(src.screenshotCount, countProjectScreenshots(project))
      : countProjectScreenshots(project);

  return project;
}

function openDb(timeoutMs = 5000): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser environment.'));
      return;
    }

    let settled = false;
    const timer =
      typeof window !== 'undefined'
        ? window.setTimeout(() => {
            if (!settled) {
              settled = true;
              reject(new Error('Timed out while opening local project storage.'));
            }
          }, timeoutMs)
        : null;

    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      if (timer !== null && typeof window !== 'undefined') {
        window.clearTimeout(timer);
      }
      fn();
    };

    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
          db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_MEDIA_CACHE)) {
          const mediaStore = db.createObjectStore(STORE_MEDIA_CACHE, { keyPath: 'driveFileId' });
          mediaStore.createIndex('projectId', 'projectId', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_MEDIA_BLOBS)) {
          const blobStore = db.createObjectStore(STORE_MEDIA_BLOBS, { keyPath: 'blobKey' });
          blobStore.createIndex('projectId', 'projectId', { unique: false });
          blobStore.createIndex('kind', 'kind', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_SYNC_QUEUE)) {
          const queueStore = db.createObjectStore(STORE_SYNC_QUEUE, { keyPath: 'id' });
          queueStore.createIndex('projectId', 'projectId', { unique: false });
          queueStore.createIndex('status', 'status', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_VIDEO_LIBRARY)) {
          const videoStore = db.createObjectStore(STORE_VIDEO_LIBRARY, { keyPath: 'id' });
          videoStore.createIndex('projectId', 'projectId', { unique: false });
        }
      };
      req.onblocked = () => {
        finish(() =>
          reject(new Error('Local project storage is blocked by another open tab.'))
        );
      };
      req.onsuccess = () => finish(() => resolve(req.result));
      req.onerror = () =>
        finish(() =>
          reject(req.error || new Error('Failed to open local project storage.'))
        );
    } catch (err) {
      finish(() =>
        reject(
          err instanceof Error
            ? err
            : new Error('Browser storage access is restricted in this context.')
        )
      );
    }
  });
}

// ---------------------------------------------------------------------------
// IndexedDB v3 Binary Blob Store (lossless original media separation)
// ---------------------------------------------------------------------------

export async function putMediaBlob(entry: StoredMediaBlobEntry): Promise<boolean> {
  if (!entry.blobKey || !entry.blob) return false;
  try {
    const db = await openDb();
    if (!db.objectStoreNames.contains(STORE_MEDIA_BLOBS)) return false;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_MEDIA_BLOBS, 'readwrite');
      tx.objectStore(STORE_MEDIA_BLOBS).put(entry);
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error || new Error('Media Blob write aborted.'));
      tx.onerror = () => reject(tx.error || new Error('Failed to write Media Blob.'));
    });
    return true;
  } catch {
    return false;
  }
}

export async function getMediaBlob(blobKey: string): Promise<StoredMediaBlobEntry | null> {
  if (!blobKey) return null;
  try {
    const db = await openDb();
    if (!db.objectStoreNames.contains(STORE_MEDIA_BLOBS)) return null;
    return await new Promise<StoredMediaBlobEntry | null>((resolve, reject) => {
      const tx = db.transaction(STORE_MEDIA_BLOBS, 'readonly');
      const req = tx.objectStore(STORE_MEDIA_BLOBS).get(blobKey);
      req.onsuccess = () => resolve((req.result as StoredMediaBlobEntry | undefined) ?? null);
      req.onerror = () => reject(req.error || new Error('Failed to read Media Blob.'));
    });
  } catch {
    return null;
  }
}

export async function deleteMediaBlob(blobKey: string): Promise<void> {
  if (!blobKey) return;
  try {
    const db = await openDb();
    if (!db.objectStoreNames.contains(STORE_MEDIA_BLOBS)) return;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_MEDIA_BLOBS, 'readwrite');
      tx.objectStore(STORE_MEDIA_BLOBS).delete(blobKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to delete Media Blob.'));
    });
  } catch {
    // Non-fatal cleanup
  }
}

export async function deleteProjectMediaBlobs(projectId: string): Promise<void> {
  if (!projectId) return;
  try {
    const db = await openDb();
    if (!db.objectStoreNames.contains(STORE_MEDIA_BLOBS)) return;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_MEDIA_BLOBS, 'readwrite');
      const store = tx.objectStore(STORE_MEDIA_BLOBS);
      const idx = store.index('projectId');
      const req = idx.openCursor(IDBKeyRange.only(projectId));
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to delete project media Blobs.'));
    });
  } catch {
    // Non-fatal cleanup
  }
}

/**
 * Safely dehydrates inline Base64 screenshots, multi-segment slices, brand logos, and uploaded audio
 * out of a project record into IndexedDB binary Blobs.
 *
 * SAFETY GUARANTEE:
 * Each binary Blob is written AND immediately read back to verify exact byte size (`verified.blob.size === expectedSize`)
 * BEFORE the inline `dataUrl` string is stripped from the project record.
 * If writing or verifying any asset fails, its original inline `dataUrl` is preserved untouched.
 */
export async function dehydrateProjectToBlobs(
  project: MockupProject,
  deps?: MediaBlobStoreDeps
): Promise<{
  project: MockupProject;
  allVerified: boolean;
  blobsWritten: number;
  blobsReused: number;
  failedCount: number;
}> {
  const putBlob = deps?.put ?? putMediaBlob;
  const getBlob = deps?.get ?? getMediaBlob;

  let blobsWritten = 0;
  let blobsReused = 0;
  let failedCount = 0;
  const sessionKeyMap = new Map<string, string>(); // dataUrl -> verified blobKey

  const offloadDataUrl = async (
    dataUrl: string | undefined,
    existingBlobKey: string | undefined,
    kind: StoredMediaBlobKind
  ): Promise<{ dataUrl: string; localBlobKey?: string; verified: boolean }> => {
    if (!dataUrl || !dataUrl.startsWith('data:')) {
      return { dataUrl: dataUrl || '', localBlobKey: existingBlobKey, verified: true };
    }

    const alreadyInPass = sessionKeyMap.get(dataUrl);
    if (alreadyInPass) {
      blobsReused += 1;
      return { dataUrl: '', localBlobKey: alreadyInPass, verified: true };
    }

    let blob: Blob;
    try {
      blob = dataUrlToBinaryBlob(dataUrl);
    } catch {
      failedCount += 1;
      return { dataUrl, localBlobKey: existingBlobKey, verified: false };
    }

    const blobKey = `${project.id}:${kind}:${buildFastMediaFingerprint(dataUrl)}`;

    try {
      // Check if an identical verified Blob already exists under this exact key
      const existing = await getBlob(blobKey);
      if (existing && existing.blob && existing.blob.size === blob.size) {
        blobsReused += 1;
        sessionKeyMap.set(dataUrl, blobKey);
        return { dataUrl: '', localBlobKey: blobKey, verified: true };
      }

      const ok = await putBlob({
        blobKey,
        projectId: project.id,
        kind,
        mimeType: blob.type || 'image/png',
        sizeBytes: blob.size,
        blob,
        updatedAt: Date.now(),
      });
      if (!ok) {
        failedCount += 1;
        return { dataUrl, localBlobKey: existingBlobKey, verified: false };
      }

      // Mandatory integrity verification before stripping inline Base64 data
      const verified = await getBlob(blobKey);
      if (!verified || !verified.blob || verified.blob.size !== blob.size) {
        failedCount += 1;
        return { dataUrl, localBlobKey: existingBlobKey, verified: false };
      }

      blobsWritten += 1;
      sessionKeyMap.set(dataUrl, blobKey);
      return { dataUrl: '', localBlobKey: blobKey, verified: true };
    } catch {
      failedCount += 1;
      return { dataUrl, localBlobKey: existingBlobKey, verified: false };
    }
  };

  const dehydrateMap = async (
    map: Partial<Record<DeviceKind, ScreenshotAsset>> | undefined
  ): Promise<Partial<Record<DeviceKind, ScreenshotAsset>> | undefined> => {
    if (!map) return undefined;
    const out: Partial<Record<DeviceKind, ScreenshotAsset>> = {};
    for (const kind of DEVICE_KINDS) {
      const asset = map[kind];
      if (!asset) continue;

      let nextSegments = asset.segments;
      if (Array.isArray(asset.segments) && asset.segments.length > 0) {
        const updatedSegs: ScreenshotSegment[] = [];
        for (const seg of asset.segments) {
          const res = await offloadDataUrl(seg.dataUrl, seg.localBlobKey, 'screenshot-segment');
          updatedSegs.push({
            ...seg,
            dataUrl: res.dataUrl,
            localBlobKey: res.localBlobKey,
          });
        }
        nextSegments = updatedSegs;
      }

      const mainRes = await offloadDataUrl(asset.dataUrl, asset.localBlobKey, 'screenshot');
      out[kind] = {
        ...asset,
        dataUrl: mainRes.dataUrl,
        localBlobKey: mainRes.localBlobKey,
        segments: nextSegments,
      };
    }
    return out;
  };

  const nextScreenshots = (await dehydrateMap(project.screenshots)) ?? {};
  const nextViewport = await dehydrateMap(project.viewportScreenshots);
  const nextFullPage = await dehydrateMap(project.fullPageScreenshots);

  let nextVideoState = project.videoState;
  if (nextVideoState?.analysis?.logoImageUrl?.startsWith('data:')) {
    const logoRes = await offloadDataUrl(
      nextVideoState.analysis.logoImageUrl,
      nextVideoState.analysis.logoBlobKey,
      'brand-logo'
    );
    nextVideoState = {
      ...nextVideoState,
      analysis: {
        ...nextVideoState.analysis,
        logoImageUrl: logoRes.verified ? undefined : nextVideoState.analysis.logoImageUrl,
        logoBlobKey: logoRes.localBlobKey,
      },
    };
  }
  if (nextVideoState?.audioTrack?.dataUrl?.startsWith('data:')) {
    const audioRes = await offloadDataUrl(
      nextVideoState.audioTrack.dataUrl,
      nextVideoState.audioTrack.audioBlobKey,
      'audio'
    );
    nextVideoState = {
      ...nextVideoState,
      audioTrack: {
        ...nextVideoState.audioTrack,
        dataUrl: audioRes.verified ? undefined : nextVideoState.audioTrack.dataUrl,
        audioBlobKey: audioRes.localBlobKey,
      },
    };
  }

  const allVerified = failedCount === 0;
  const dehydrated: MockupProject = {
    ...project,
    screenshots: nextScreenshots,
    viewportScreenshots: nextViewport,
    fullPageScreenshots: nextFullPage,
    videoState: nextVideoState,
    screenshotCount: countProjectScreenshots(project),
    cloudSync: allVerified
      ? {
          ...(project.cloudSync || {}),
          storageMigratedV3: true,
        }
      : project.cloudSync,
  };

  return {
    project: dehydrated,
    allVerified,
    blobsWritten,
    blobsReused,
    failedCount,
  };
}

/**
 * Progressively hydrates ONLY the target project's binary Blobs from IndexedDB `mediaBlobs`
 * back into lossless `dataUrl` strings for canvas rendering, export, and Remotion playback.
 */
export async function hydrateProjectMediaFromBlobs(
  project: MockupProject,
  deps?: Pick<MediaBlobStoreDeps, 'get'>
): Promise<{
  project: MockupProject;
  hydratedCount: number;
  missingBlobKeys: string[];
}> {
  const getBlob = deps?.get ?? getMediaBlob;
  let hydratedCount = 0;
  const missingBlobKeys: string[] = [];
  const dataUrlMemo = new Map<string, string>();

  const resolveBlobKey = async (
    currentDataUrl: string | undefined,
    blobKey: string | undefined
  ): Promise<string> => {
    if (currentDataUrl && currentDataUrl.length > 0) return currentDataUrl;
    if (!blobKey) return currentDataUrl || '';
    const cached = dataUrlMemo.get(blobKey);
    if (cached) {
      hydratedCount += 1;
      return cached;
    }
    const entry = await getBlob(blobKey);
    if (!entry?.blob) {
      missingBlobKeys.push(blobKey);
      return '';
    }
    const restored = await binaryBlobToDataUrl(entry.blob, entry.mimeType || 'image/png');
    dataUrlMemo.set(blobKey, restored);
    hydratedCount += 1;
    return restored;
  };

  const hydrateMap = async (
    map: Partial<Record<DeviceKind, ScreenshotAsset>> | undefined
  ): Promise<Partial<Record<DeviceKind, ScreenshotAsset>> | undefined> => {
    if (!map) return undefined;
    let mutated = false;
    const next: Partial<Record<DeviceKind, ScreenshotAsset>> = { ...map };
    for (const kind of DEVICE_KINDS) {
      const asset = map[kind];
      if (!asset) continue;
      let assetMutated = false;

      let nextDataUrl = asset.dataUrl;
      if ((!nextDataUrl || nextDataUrl.length === 0) && asset.localBlobKey) {
        const resolved = await resolveBlobKey(nextDataUrl, asset.localBlobKey);
        if (resolved) {
          nextDataUrl = resolved;
          assetMutated = true;
        }
      }

      let nextSegments = asset.segments;
      if (Array.isArray(asset.segments) && asset.segments.length > 0) {
        const updatedSegs: ScreenshotSegment[] = [];
        let segMutated = false;
        for (const seg of asset.segments) {
          if ((!seg.dataUrl || seg.dataUrl.length === 0) && seg.localBlobKey) {
            const resolvedSeg = await resolveBlobKey(seg.dataUrl, seg.localBlobKey);
            if (resolvedSeg) {
              updatedSegs.push({ ...seg, dataUrl: resolvedSeg });
              segMutated = true;
              continue;
            }
          }
          updatedSegs.push(seg);
        }
        if (segMutated) {
          nextSegments = updatedSegs;
          if (!nextDataUrl && updatedSegs[0]?.dataUrl) {
            nextDataUrl = updatedSegs[0].dataUrl;
          }
          assetMutated = true;
        }
      }

      if (assetMutated) {
        next[kind] = {
          ...asset,
          dataUrl: nextDataUrl,
          segments: nextSegments,
        };
        mutated = true;
      }
    }
    return mutated ? next : map;
  };

  const nextScreenshots = (await hydrateMap(project.screenshots)) ?? project.screenshots;
  const nextViewport = await hydrateMap(project.viewportScreenshots);
  const nextFullPage = await hydrateMap(project.fullPageScreenshots);

  let nextVideoState = project.videoState;
  if (
    nextVideoState?.analysis?.logoBlobKey &&
    !nextVideoState.analysis.logoImageUrl
  ) {
    const restoredLogo = await resolveBlobKey(
      nextVideoState.analysis.logoImageUrl,
      nextVideoState.analysis.logoBlobKey
    );
    if (restoredLogo) {
      nextVideoState = {
        ...nextVideoState,
        analysis: {
          ...nextVideoState.analysis,
          logoImageUrl: restoredLogo,
        },
      };
    }
  }
  if (
    nextVideoState?.audioTrack?.audioBlobKey &&
    !nextVideoState.audioTrack.dataUrl
  ) {
    const restoredAudio = await resolveBlobKey(
      nextVideoState.audioTrack.dataUrl,
      nextVideoState.audioTrack.audioBlobKey
    );
    if (restoredAudio) {
      nextVideoState = {
        ...nextVideoState,
        audioTrack: {
          ...nextVideoState.audioTrack,
          dataUrl: restoredAudio,
        },
      };
    }
  }

  const changed =
    nextScreenshots !== project.screenshots ||
    nextViewport !== project.viewportScreenshots ||
    nextFullPage !== project.fullPageScreenshots ||
    nextVideoState !== project.videoState;

  return {
    project: changed
      ? {
          ...project,
          screenshots: nextScreenshots,
          viewportScreenshots: nextViewport,
          fullPageScreenshots: nextFullPage,
          videoState: nextVideoState,
        }
      : project,
    hydratedCount,
    missingBlobKeys,
  };
}

// ---------------------------------------------------------------------------
// Projects CRUD & Background Safe v2 -> v3 Migration
// ---------------------------------------------------------------------------

export async function listProjectsWithRecovery(): Promise<ProjectHydrationResult> {
  try {
    const db = await openDb();
    return await new Promise<ProjectHydrationResult>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const store = tx.objectStore(STORE_PROJECTS);
      const req = store.getAll();
      req.onsuccess = () => {
        const rawItems = Array.isArray(req.result) ? req.result : [];
        const projects: MockupProject[] = [];
        const corruptedRecords: CorruptedProjectRecord[] = [];

        rawItems.forEach((entry, index) => {
          try {
            const normalized = normalizeHydratedProject(entry);
            if (normalized) {
              projects.push(normalized);
            } else {
              corruptedRecords.push({
                index,
                id:
                  entry &&
                  typeof entry === 'object' &&
                  typeof (entry as { id?: unknown }).id === 'string'
                    ? (entry as { id: string }).id
                    : `record-${index + 1}`,
                reason: 'Record is missing a valid project ID or object structure.',
                rawPreview: JSON.stringify(entry ?? null).slice(0, 240),
              });
            }
          } catch (err) {
            corruptedRecords.push({
              index,
              id: `record-${index + 1}`,
              reason: err instanceof Error ? err.message : 'Failed to parse project record.',
              rawPreview: String(entry).slice(0, 240),
            });
          }
        });

        projects.sort((a, b) => b.updatedAt - a.updatedAt);
        resolve({ projects, corruptedRecords, storageError: null });
      };
      req.onerror = () =>
        reject(req.error || new Error('Failed to read saved projects from IndexedDB.'));
    });
  } catch (err) {
    return {
      projects: [],
      corruptedRecords: [],
      storageError:
        err instanceof Error
          ? err.message
          : 'Unable to access local browser storage; running with in-memory session.',
    };
  }
}

export async function listProjects(): Promise<MockupProject[]> {
  const result = await listProjectsWithRecovery();
  return result.projects;
}

export async function getProjectById(id: string): Promise<MockupProject | null> {
  if (!id) return null;
  try {
    const db = await openDb();
    const raw = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS).get(id);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error || new Error('Failed to read project record.'));
    });
    return normalizeHydratedProject(raw);
  } catch {
    return null;
  }
}

export async function saveProject(
  project: MockupProject,
  options?: { preserveUpdatedAt?: boolean }
): Promise<SaveProjectResult> {
  try {
    const updated: MockupProject = {
      ...project,
      screenshotCount: countProjectScreenshots(project),
      updatedAt: options?.preserveUpdatedAt ? project.updatedAt : Date.now(),
    };

    // Safely offload inline Base64 screenshots & brand logos into verified binary Blobs
    // If any Blob write/verify fails, dehydrateProjectToBlobs keeps the original inline data intact
    let recordToPersist = updated;
    if (projectHasInlineMedia(updated)) {
      try {
        const dehydrated = await dehydrateProjectToBlobs(updated);
        recordToPersist = dehydrated.project;
      } catch {
        recordToPersist = updated;
      }
    }

    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readwrite');
      const store = tx.objectStore(STORE_PROJECTS);
      store.put(recordToPersist);
      tx.oncomplete = () => resolve();
      tx.onabort = () =>
        reject(tx.error || new Error('Storage transaction was aborted (possibly out of quota).'));
      tx.onerror = () =>
        reject(tx.error || new Error('Failed to save project to local browser storage.'));
    });
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const name = err instanceof DOMException ? err.name : '';
    const quotaExceeded =
      name === 'QuotaExceededError' || /quota|storage.*full|disk/i.test(message);
    return {
      ok: false,
      quotaExceeded,
      error: quotaExceeded
        ? 'Browser storage quota exceeded. Export a recovery backup or remove unused full-page screenshots to free space.'
        : message,
    };
  }
}

/**
 * Resumable, non-destructive background migration for legacy IndexedDB v2 projects that
 * still store inline Base64 screenshot strings inside the `projects` object store.
 * Preserves original timestamps and never deletes inline data before Blob verification succeeds.
 */
export async function migrateLegacyIndexedDbProjects(): Promise<StorageMigrationSummary> {
  const summary: StorageMigrationSummary = {
    scanned: 0,
    migrated: 0,
    alreadyOptimized: 0,
    failed: 0,
    blobsWritten: 0,
  };
  try {
    const { projects } = await listProjectsWithRecovery();
    summary.scanned = projects.length;
    for (const proj of projects) {
      if (!projectHasInlineMedia(proj)) {
        summary.alreadyOptimized += 1;
        continue;
      }
      const res = await dehydrateProjectToBlobs(proj);
      summary.blobsWritten += res.blobsWritten;
      if (res.allVerified) {
        const saved = await saveProject(res.project, { preserveUpdatedAt: true });
        if (saved.ok) summary.migrated += 1;
        else summary.failed += 1;
      } else {
        summary.failed += 1;
      }
    }
  } catch {
    // Migration is strictly best-effort and resumable on next load
  }
  return summary;
}

export async function deleteProjectById(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    const store = tx.objectStore(STORE_PROJECTS);
    store.delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to delete project.'));
  });
  await Promise.allSettled([deleteProjectMediaBlobs(id), clearSyncQueueForProject(id)]);
}

/**
 * Non-destructively exports ALL IndexedDB projects (hydrating binary Blobs back into self-contained
 * data URLs so the backup JSON is 100% portable) plus UI settings.
 */
export async function exportRecoveryBackupJson(): Promise<{
  exportedCount: number;
  filename: string;
}> {
  let rawProjects: unknown[] = [];
  let dbReadError: string | null = null;
  try {
    const db = await openDb();
    const stored = await new Promise<unknown[]>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const store = tx.objectStore(STORE_PROJECTS);
      const req = store.getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => reject(req.error || new Error('Failed to read IndexedDB records.'));
    });

    const hydratedProjects: unknown[] = [];
    for (const entry of stored) {
      const normalized = normalizeHydratedProject(entry);
      if (normalized && projectHasUnloadedBlobs(normalized)) {
        try {
          const { project: full } = await hydrateProjectMediaFromBlobs(normalized);
          hydratedProjects.push(full);
          continue;
        } catch {
          // Fall back to raw record
        }
      }
      hydratedProjects.push(entry);
    }
    rawProjects = hydratedProjects;
  } catch (err) {
    dbReadError = err instanceof Error ? err.message : String(err);
  }

  let activeProjectId: string | null = null;
  let favoriteTemplates: unknown = null;
  try {
    activeProjectId = localStorage.getItem(ACTIVE_PROJECT_KEY);
    favoriteTemplates = safeJsonParse(
      localStorage.getItem('mockup-studio-favorite-templates'),
      null
    );
  } catch {
    // Ignore restricted localStorage in sandboxed contexts
  }

  const payload = {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    activeProjectId,
    favoriteTemplates,
    dbReadError,
    projects: rawProjects,
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const filename = `mockup-studio-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);

  return {
    exportedCount: rawProjects.length,
    filename,
  };
}

// ---------------------------------------------------------------------------
// Persistent Synchronization Queue Store (`syncQueue`)
// ---------------------------------------------------------------------------

export async function listSyncQueueItems(): Promise<SyncQueueItem[]> {
  try {
    const db = await openDb();
    if (!db.objectStoreNames.contains(STORE_SYNC_QUEUE)) return [];
    const items = await new Promise<SyncQueueItem[]>((resolve, reject) => {
      const tx = db.transaction(STORE_SYNC_QUEUE, 'readonly');
      const req = tx.objectStore(STORE_SYNC_QUEUE).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => reject(req.error || new Error('Failed to read sync queue.'));
    });
    items.sort((a, b) => a.createdAt - b.createdAt);
    return items;
  } catch {
    return [];
  }
}

export async function upsertSyncQueueItem(item: SyncQueueItem): Promise<void> {
  try {
    const db = await openDb();
    if (!db.objectStoreNames.contains(STORE_SYNC_QUEUE)) return;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SYNC_QUEUE, 'readwrite');
      tx.objectStore(STORE_SYNC_QUEUE).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to write sync queue item.'));
    });
  } catch {
    // Non-fatal
  }
}

export async function removeSyncQueueItem(id: string): Promise<void> {
  if (!id) return;
  try {
    const db = await openDb();
    if (!db.objectStoreNames.contains(STORE_SYNC_QUEUE)) return;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SYNC_QUEUE, 'readwrite');
      tx.objectStore(STORE_SYNC_QUEUE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to remove sync queue item.'));
    });
  } catch {
    // Non-fatal
  }
}

export async function clearSyncQueueForProject(projectId: string): Promise<void> {
  if (!projectId) return;
  try {
    const db = await openDb();
    if (!db.objectStoreNames.contains(STORE_SYNC_QUEUE)) return;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SYNC_QUEUE, 'readwrite');
      const store = tx.objectStore(STORE_SYNC_QUEUE);
      const idx = store.index('projectId');
      const req = idx.openCursor(IDBKeyRange.only(projectId));
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to clear project sync queue.'));
    });
  } catch {
    // Non-fatal
  }
}

// ---------------------------------------------------------------------------
// Persistent Generated Video Library (`videoLibrary`)
// ---------------------------------------------------------------------------

export async function listVideoLibrary(projectId?: string): Promise<GeneratedVideoRecord[]> {
  try {
    const db = await openDb();
    if (!db.objectStoreNames.contains(STORE_VIDEO_LIBRARY)) return [];
    const items = await new Promise<GeneratedVideoRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_VIDEO_LIBRARY, 'readonly');
      const store = tx.objectStore(STORE_VIDEO_LIBRARY);
      const req = projectId
        ? store.index('projectId').getAll(IDBKeyRange.only(projectId))
        : store.getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => reject(req.error || new Error('Failed to read generated video library.'));
    });
    items.sort((a, b) => b.createdAt - a.createdAt);
    return items;
  } catch {
    return [];
  }
}

export async function saveVideoLibraryRecord(
  record: GeneratedVideoRecord,
  videoBlob?: Blob
): Promise<GeneratedVideoRecord> {
  let finalRecord: GeneratedVideoRecord = { ...record };

  if (videoBlob && videoBlob.size > 0 && videoBlob.size <= MAX_LOCAL_VIDEO_BLOB_BYTES) {
    const blobKey = `video:${record.projectId}:${record.id}`;
    const stored = await putMediaBlob({
      blobKey,
      projectId: record.projectId,
      kind: 'video',
      mimeType: videoBlob.type || record.mimeType || 'video/mp4',
      sizeBytes: videoBlob.size,
      blob: videoBlob,
      updatedAt: Date.now(),
    });
    if (stored) {
      const verified = await getMediaBlob(blobKey);
      if (verified && verified.blob && verified.blob.size === videoBlob.size) {
        finalRecord = {
          ...finalRecord,
          localBlobKey: blobKey,
          sizeBytes: videoBlob.size,
        };
      }
    }
  }

  try {
    const db = await openDb();
    if (db.objectStoreNames.contains(STORE_VIDEO_LIBRARY)) {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_VIDEO_LIBRARY, 'readwrite');
        tx.objectStore(STORE_VIDEO_LIBRARY).put(finalRecord);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('Failed to save video library record.'));
      });
    }
  } catch {
    // Non-fatal
  }

  return finalRecord;
}

export async function getVideoLibraryBlob(record: GeneratedVideoRecord): Promise<Blob | null> {
  if (!record.localBlobKey) return null;
  const entry = await getMediaBlob(record.localBlobKey);
  return entry?.blob ?? null;
}

export async function deleteVideoLibraryRecord(id: string): Promise<void> {
  if (!id) return;
  try {
    const db = await openDb();
    if (!db.objectStoreNames.contains(STORE_VIDEO_LIBRARY)) return;
    const existing = await new Promise<GeneratedVideoRecord | null>((resolve) => {
      const tx = db.transaction(STORE_VIDEO_LIBRARY, 'readonly');
      const req = tx.objectStore(STORE_VIDEO_LIBRARY).get(id);
      req.onsuccess = () => resolve((req.result as GeneratedVideoRecord | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_VIDEO_LIBRARY, 'readwrite');
      tx.objectStore(STORE_VIDEO_LIBRARY).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to delete video record.'));
    });
    if (existing?.localBlobKey) {
      await deleteMediaBlob(existing.localBlobKey);
    }
  } catch {
    // Non-fatal
  }
}

// ---------------------------------------------------------------------------
// Storage Preferences & Local Storage Breakdown
// ---------------------------------------------------------------------------

export function getActiveProjectId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_PROJECT_KEY);
  } catch {
    return null;
  }
}

export function setActiveProjectId(id: string): void {
  try {
    localStorage.setItem(ACTIVE_PROJECT_KEY, id);
  } catch {
    // Ignore storage quota or iframe security restrictions
  }
}

export function getAutoSyncPreference(): boolean {
  try {
    return localStorage.getItem(AUTO_SYNC_PREF_KEY) === '1';
  } catch {
    return false;
  }
}

export function setAutoSyncPreference(enabled: boolean): void {
  try {
    localStorage.setItem(AUTO_SYNC_PREF_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore restricted localStorage
  }
}

export function readSafeModeFlag(): boolean {
  try {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('safeMode') === '1' || params.get('safeMode') === 'true') {
        return true;
      }
      if (params.get('safeMode') === '0') {
        sessionStorage.removeItem(SAFE_MODE_STORAGE_KEY);
        return false;
      }
      return sessionStorage.getItem(SAFE_MODE_STORAGE_KEY) === '1';
    }
  } catch {
    // Ignore restricted storage contexts
  }
  return false;
}

export function setSafeModeFlag(enabled: boolean): void {
  try {
    if (enabled) {
      sessionStorage.setItem(SAFE_MODE_STORAGE_KEY, '1');
    } else {
      sessionStorage.removeItem(SAFE_MODE_STORAGE_KEY);
    }
  } catch {
    // Ignore restricted storage contexts
  }
}

export interface CachedDriveMediaEntry {
  driveFileId: string;
  projectId: string;
  mimeType: string;
  dataUrl: string;
  sizeBytes: number;
  contentHash?: string;
  cachedAt: number;
}

export async function getCachedDriveMedia(
  driveFileId: string
): Promise<CachedDriveMediaEntry | null> {
  if (!driveFileId) return null;
  try {
    const db = await openDb();
    if (!db.objectStoreNames.contains(STORE_MEDIA_CACHE)) return null;
    return await new Promise<CachedDriveMediaEntry | null>((resolve, reject) => {
      const tx = db.transaction(STORE_MEDIA_CACHE, 'readonly');
      const req = tx.objectStore(STORE_MEDIA_CACHE).get(driveFileId);
      req.onsuccess = () => resolve((req.result as CachedDriveMediaEntry | undefined) ?? null);
      req.onerror = () => reject(req.error || new Error('Failed to read local media cache.'));
    });
  } catch {
    return null;
  }
}

export async function putCachedDriveMedia(entry: CachedDriveMediaEntry): Promise<boolean> {
  if (!entry.driveFileId || !entry.dataUrl) return false;
  try {
    const db = await openDb();
    if (!db.objectStoreNames.contains(STORE_MEDIA_CACHE)) return false;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_MEDIA_CACHE, 'readwrite');
      tx.objectStore(STORE_MEDIA_CACHE).put(entry);
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error || new Error('Local media cache write aborted.'));
      tx.onerror = () => reject(tx.error || new Error('Failed to write local media cache.'));
    });
    return true;
  } catch {
    return false;
  }
}

export async function getLocalMediaCacheStats(): Promise<{
  itemCount: number;
  totalBytes: number;
}> {
  try {
    const db = await openDb();
    if (!db.objectStoreNames.contains(STORE_MEDIA_CACHE)) {
      return { itemCount: 0, totalBytes: 0 };
    }
    const items = await new Promise<CachedDriveMediaEntry[]>((resolve, reject) => {
      const tx = db.transaction(STORE_MEDIA_CACHE, 'readonly');
      const req = tx.objectStore(STORE_MEDIA_CACHE).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => reject(req.error || new Error('Failed to inspect media cache.'));
    });
    const totalBytes = items.reduce(
      (sum, item) => sum + (typeof item.sizeBytes === 'number' ? item.sizeBytes : 0),
      0
    );
    return { itemCount: items.length, totalBytes };
  } catch {
    return { itemCount: 0, totalBytes: 0 };
  }
}

export async function getLocalStorageBreakdown(): Promise<LocalStorageBreakdown> {
  const result: LocalStorageBreakdown = {
    projectCount: 0,
    screenshotBlobCount: 0,
    brandBlobCount: 0,
    videoCount: 0,
    projectsBytes: 0,
    mediaBlobsBytes: 0,
    mediaCacheBytes: 0,
    videoLibraryBytes: 0,
    totalTrackedBytes: 0,
    quotaBytes: null,
    usageBytes: null,
  };

  try {
    const db = await openDb();

    if (db.objectStoreNames.contains(STORE_PROJECTS)) {
      const projects = await new Promise<unknown[]>((resolve) => {
        const tx = db.transaction(STORE_PROJECTS, 'readonly');
        const req = tx.objectStore(STORE_PROJECTS).getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
        req.onerror = () => resolve([]);
      });
      result.projectCount = projects.length;
      for (const p of projects) {
        try {
          result.projectsBytes += JSON.stringify(p).length;
        } catch {
          // ignore
        }
      }
    }

    if (db.objectStoreNames.contains(STORE_MEDIA_BLOBS)) {
      const blobs = await new Promise<StoredMediaBlobEntry[]>((resolve) => {
        const tx = db.transaction(STORE_MEDIA_BLOBS, 'readonly');
        const req = tx.objectStore(STORE_MEDIA_BLOBS).getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
        req.onerror = () => resolve([]);
      });
      for (const b of blobs) {
        const size = typeof b.sizeBytes === 'number' ? b.sizeBytes : b.blob?.size || 0;
        if (b.kind === 'video') {
          result.videoLibraryBytes += size;
        } else {
          result.mediaBlobsBytes += size;
          if (b.kind === 'screenshot' || b.kind === 'screenshot-segment') {
            result.screenshotBlobCount += 1;
          } else {
            result.brandBlobCount += 1;
          }
        }
      }
    }

    const cacheStats = await getLocalMediaCacheStats();
    result.mediaCacheBytes = cacheStats.totalBytes;

    if (db.objectStoreNames.contains(STORE_VIDEO_LIBRARY)) {
      const videos = await new Promise<GeneratedVideoRecord[]>((resolve) => {
        const tx = db.transaction(STORE_VIDEO_LIBRARY, 'readonly');
        const req = tx.objectStore(STORE_VIDEO_LIBRARY).getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
        req.onerror = () => resolve([]);
      });
      result.videoCount = videos.length;
    }

    result.totalTrackedBytes =
      result.projectsBytes +
      result.mediaBlobsBytes +
      result.mediaCacheBytes +
      result.videoLibraryBytes;

    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      const estimate = await navigator.storage.estimate();
      result.quotaBytes = typeof estimate.quota === 'number' ? estimate.quota : null;
      result.usageBytes = typeof estimate.usage === 'number' ? estimate.usage : null;
    }
  } catch {
    // Non-fatal breakdown inspection
  }

  return result;
}
