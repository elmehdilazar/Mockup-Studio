import type {
  BackgroundConfig,
  CaptureSettings,
  DeviceKind,
  DeviceTransform,
  ExportSettings,
  MockupProject,
} from '../types/mockup';
import { DEVICE_SPECS } from './deviceSpecs';
import { cloneTemplateDevices, DEFAULT_BACKGROUND, TEMPLATES } from './templates';
import { PROJECT_SCHEMA_VERSION } from './projectStorage';

const DEFAULT_CAPTURE_SETTINGS: CaptureSettings = {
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
  deviceScaleFactor: 1,
};

const DEFAULT_EXPORT_SETTINGS: ExportSettings = {
  format: 'png',
  presetId: '4k',
  width: 3840,
  height: 2160,
  aspectRatio: '16:9',
  transparent: false,
  quality: 0.94,
};

export const FIRESTORE_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

export const ALLOWED_PROJECT_REQUIRED_KEYS = [
  'id',
  'ownerId',
  'name',
  'websiteUrl',
  'templateId',
  'devices',
  'background',
  'captureSettings',
  'exportSettings',
  'cloudVideoStorageEnabled',
  'schemaVersion',
  'clientUpdatedAt',
  'createdAt',
  'updatedAt',
] as const;

export const ALLOWED_PROJECT_KEYS = new Set<string>([
  ...ALLOWED_PROJECT_REQUIRED_KEYS,
  'videoStoryboard',
  'driveFolderId',
  'driveFolderName',
  'backupFileId',
]);

export const ALLOWED_PROJECT_UPDATE_KEYS = new Set<string>([
  'name',
  'websiteUrl',
  'templateId',
  'devices',
  'background',
  'captureSettings',
  'exportSettings',
  'videoStoryboard',
  'driveFolderId',
  'driveFolderName',
  'backupFileId',
  'cloudVideoStorageEnabled',
  'schemaVersion',
  'clientUpdatedAt',
  'updatedAt',
]);

export const ALLOWED_ASSET_CATEGORIES = [
  'screenshot',
  'screenshot-segment',
  'brand-logo',
  'brand-asset',
  'audio',
  'mockup',
  'video',
  'pdf',
  'zip',
  'backup',
] as const;

export type CloudAssetCategory = (typeof ALLOWED_ASSET_CATEGORIES)[number];

export const ALLOWED_ASSET_DEVICES = ['desktop', 'laptop', 'tablet', 'smartphone'] as const;
export const ALLOWED_ASSET_VARIANTS = ['viewport', 'fullPage', 'active'] as const;

export const ALLOWED_ASSET_REQUIRED_KEYS = [
  'id',
  'projectId',
  'ownerId',
  'driveFileId',
  'driveFolderId',
  'name',
  'category',
  'mimeType',
  'sizeBytes',
  'createdAt',
  'updatedAt',
] as const;

export const ALLOWED_ASSET_KEYS = new Set<string>([
  ...ALLOWED_ASSET_REQUIRED_KEYS,
  'device',
  'variant',
  'partNumber',
  'totalParts',
  'offsetY',
  'contentHash',
  'width',
  'height',
  'webViewLink',
]);

export const ALLOWED_ASSET_UPDATE_KEYS = new Set<string>([
  'driveFileId',
  'driveFolderId',
  'name',
  'mimeType',
  'sizeBytes',
  'contentHash',
  'width',
  'height',
  'partNumber',
  'totalParts',
  'offsetY',
  'webViewLink',
  'updatedAt',
]);

const VALID_TEMPLATE_IDS = new Set(TEMPLATES.map((t) => t.id));
const DEVICE_KINDS: DeviceKind[] = ['desktop', 'laptop', 'tablet', 'smartphone'];

export interface FirestoreValidationIssue {
  code:
    | 'missing-required-field'
    | 'unexpected-field'
    | 'invalid-type'
    | 'bounds-exceeded'
    | 'ownership-mismatch'
    | 'invalid-id'
    | 'invalid-timestamp'
    | 'invalid-category'
    | 'invalid-device'
    | 'invalid-variant';
  field: string;
  message: string;
}

export interface FirestorePayloadValidationReport {
  ok: boolean;
  path: string;
  operation: 'create' | 'update';
  issues: FirestoreValidationIssue[];
}

export function sanitizeFirestoreId(raw: string | null | undefined, fallback = 'item'): string {
  const cleaned = (typeof raw === 'string' ? raw : '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 128);
  return cleaned || fallback;
}

/**
 * Normalizes device identifiers for Cloud Firestore asset metadata:
 * maps legacy 'mobile' -> 'smartphone' while leaving valid device kinds untouched.
 */
export function normalizeCloudDeviceKind(
  device: string | null | undefined
): DeviceKind | undefined {
  if (typeof device !== 'string') return undefined;
  const trimmed = device.trim().toLowerCase();
  if (trimmed === 'mobile' || trimmed === 'phone' || trimmed === 'iphone' || trimmed === 'smartphone') {
    return 'smartphone';
  }
  if (trimmed === 'desktop' || trimmed === 'laptop' || trimmed === 'tablet') {
    return trimmed;
  }
  return undefined;
}

/**
 * Deeply strips undefined and null properties (and NaN/Infinity numbers) so Firestore
 * documents never contain invalid optional values.
 */
export function stripNullishDeep<T>(value: T): T {
  if (value === null || value === undefined) return undefined as unknown as T;
  if (typeof value === 'number') {
    return (Number.isFinite(value) ? value : 0) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value
      .map((item) => stripNullishDeep(item))
      .filter((item) => item !== undefined && item !== null) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined || v === null) continue;
      const cleaned = stripNullishDeep(v);
      if (cleaned !== undefined && cleaned !== null) {
        out[k] = cleaned;
      }
    }
    return out as T;
  }
  return value;
}

function clampFiniteNumber(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
  round = false
): number {
  const num = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  const clamped = Math.min(max, Math.max(min, num));
  return round ? Math.round(clamped) : clamped;
}

function optionalBoundedString(value: unknown, maxLen: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

/**
 * Explicit allowlisted serializer for `devices` map (<= 8 keys, exact 4 canonical devices).
 */
function serializeDevicesMap(
  rawDevices: Partial<Record<DeviceKind, Partial<DeviceTransform>>> | undefined,
  templateId: string
): Record<DeviceKind, DeviceTransform> {
  const defaults = cloneTemplateDevices(VALID_TEMPLATE_IDS.has(templateId) ? templateId : 'studio-hero-4');
  const source = (rawDevices && typeof rawDevices === 'object' ? rawDevices : {}) as Record<
    string,
    Partial<DeviceTransform> | undefined
  >;

  // Support legacy 'mobile' key migration into 'smartphone'
  const legacyMobile = source.mobile;
  const out = {} as Record<DeviceKind, DeviceTransform>;

  for (const kind of DEVICE_KINDS) {
    const fallback = defaults[kind];
    const candidate = source[kind] || (kind === 'smartphone' ? legacyMobile : undefined);
    const d = candidate && typeof candidate === 'object' ? candidate : fallback;
    const finish =
      d.finish === 'space-black' || d.finish === 'silver' || d.finish === 'titanium'
        ? d.finish
        : fallback.finish;
    const fitMode = d.fitMode === 'contain' || d.fitMode === 'cover' ? d.fitMode : fallback.fitMode;

    out[kind] = {
      id: kind,
      visible: typeof d.visible === 'boolean' ? d.visible : fallback.visible,
      x: clampFiniteNumber(d.x, fallback.x, -10000, 10000),
      y: clampFiniteNumber(d.y, fallback.y, -10000, 10000),
      scale: clampFiniteNumber(d.scale, fallback.scale, 0.05, 10),
      rotation: clampFiniteNumber(d.rotation, fallback.rotation, -360, 360),
      opacity: clampFiniteNumber(d.opacity, fallback.opacity, 0, 1),
      shadowIntensity: clampFiniteNumber(d.shadowIntensity, fallback.shadowIntensity, 0, 1),
      zIndex: clampFiniteNumber(d.zIndex, fallback.zIndex, 0, 100, true),
      finish,
      fitMode,
      cropOffsetX: clampFiniteNumber(d.cropOffsetX, fallback.cropOffsetX, -1, 1),
      cropOffsetY: clampFiniteNumber(d.cropOffsetY, fallback.cropOffsetY, -1, 1),
      cropZoom: clampFiniteNumber(d.cropZoom, fallback.cropZoom, 1, 2.5),
    };
  }

  return out;
}

/**
 * Explicit allowlisted serializer for `background` map (<= 16 keys).
 */
function serializeBackgroundMap(rawBg: Partial<BackgroundConfig> | undefined): Record<string, unknown> {
  const bg = rawBg && typeof rawBg === 'object' ? rawBg : DEFAULT_BACKGROUND;
  const type =
    bg.type === 'solid' ||
    bg.type === 'linear-gradient' ||
    bg.type === 'radial-gradient' ||
    bg.type === 'transparent'
      ? bg.type
      : DEFAULT_BACKGROUND.type;

  const result: Record<string, unknown> = {
    presetId: optionalBoundedString(bg.presetId, 80) || DEFAULT_BACKGROUND.presetId,
    type,
    color: optionalBoundedString(bg.color, 64) || DEFAULT_BACKGROUND.color,
    gradientFrom: optionalBoundedString(bg.gradientFrom, 64) || DEFAULT_BACKGROUND.gradientFrom,
    gradientTo: optionalBoundedString(bg.gradientTo, 64) || DEFAULT_BACKGROUND.gradientTo,
    gradientAngle: clampFiniteNumber(bg.gradientAngle, DEFAULT_BACKGROUND.gradientAngle, 0, 360),
    opacity: clampFiniteNumber(bg.opacity, DEFAULT_BACKGROUND.opacity, 0, 1),
    shadowIntensity: clampFiniteNumber(bg.shadowIntensity, DEFAULT_BACKGROUND.shadowIntensity, 0, 1),
    canvasPadding: clampFiniteNumber(bg.canvasPadding, DEFAULT_BACKGROUND.canvasPadding, 0, 500),
  };

  const gradientVia = optionalBoundedString(bg.gradientVia, 64);
  if (gradientVia) {
    result.gradientVia = gradientVia;
  }

  return result;
}

/**
 * Explicit allowlisted serializer for `captureSettings` map (<= 16 keys).
 */
function serializeCaptureSettingsMap(
  rawCap: Partial<CaptureSettings> | undefined
): Record<string, unknown> {
  const cap = rawCap && typeof rawCap === 'object' ? rawCap : DEFAULT_CAPTURE_SETTINGS;
  const rawViewports = (cap.viewports && typeof cap.viewports === 'object' ? cap.viewports : {}) as Record<
    string,
    { width?: number; height?: number } | undefined
  >;

  const viewports: Record<DeviceKind, { width: number; height: number }> = {
    desktop: {
      width: clampFiniteNumber(
        rawViewports.desktop?.width,
        DEVICE_SPECS.desktop.defaultViewport.width,
        320,
        7680,
        true
      ),
      height: clampFiniteNumber(
        rawViewports.desktop?.height,
        DEVICE_SPECS.desktop.defaultViewport.height,
        240,
        4320,
        true
      ),
    },
    laptop: {
      width: clampFiniteNumber(
        rawViewports.laptop?.width,
        DEVICE_SPECS.laptop.defaultViewport.width,
        320,
        7680,
        true
      ),
      height: clampFiniteNumber(
        rawViewports.laptop?.height,
        DEVICE_SPECS.laptop.defaultViewport.height,
        240,
        4320,
        true
      ),
    },
    tablet: {
      width: clampFiniteNumber(
        rawViewports.tablet?.width,
        DEVICE_SPECS.tablet.defaultViewport.width,
        320,
        4096,
        true
      ),
      height: clampFiniteNumber(
        rawViewports.tablet?.height,
        DEVICE_SPECS.tablet.defaultViewport.height,
        240,
        4096,
        true
      ),
    },
    smartphone: {
      width: clampFiniteNumber(
        rawViewports.smartphone?.width ?? rawViewports.mobile?.width,
        DEVICE_SPECS.smartphone.defaultViewport.width,
        240,
        2048,
        true
      ),
      height: clampFiniteNumber(
        rawViewports.smartphone?.height ?? rawViewports.mobile?.height,
        DEVICE_SPECS.smartphone.defaultViewport.height,
        320,
        4096,
        true
      ),
    },
  };

  const result: Record<string, unknown> = {
    viewports,
    delayMs: clampFiniteNumber(cap.delayMs, DEFAULT_CAPTURE_SETTINGS.delayMs, 0, 15000, true),
    fullPage: typeof cap.fullPage === 'boolean' ? cap.fullPage : DEFAULT_CAPTURE_SETTINGS.fullPage,
    captureMode:
      cap.captureMode === 'viewport' ||
      cap.captureMode === 'fullPageSingle' ||
      cap.captureMode === 'fullPageAutoSplit' ||
      cap.captureMode === 'fullPageFit4000'
        ? cap.captureMode
        : DEFAULT_CAPTURE_SETTINGS.captureMode || 'viewport',
    maxSegmentHeight: clampFiniteNumber(cap.maxSegmentHeight, 4000, 800, 4000, true),
    maxFullPageHeight: clampFiniteNumber(cap.maxFullPageHeight, 24000, 1000, 80000, true),
    deviceScaleFactor: cap.deviceScaleFactor === 2 ? 2 : 1,
  };

  return result;
}

/**
 * Explicit allowlisted serializer for `exportSettings` map (<= 16 keys).
 */
function serializeExportSettingsMap(
  rawExp: Partial<ExportSettings> | undefined
): Record<string, unknown> {
  const exp = rawExp && typeof rawExp === 'object' ? rawExp : DEFAULT_EXPORT_SETTINGS;
  const format =
    exp.format === 'png' || exp.format === 'jpeg' || exp.format === 'webp'
      ? exp.format
      : DEFAULT_EXPORT_SETTINGS.format;
  const presetId =
    exp.presetId === '720p' ||
    exp.presetId === '1080p' ||
    exp.presetId === '1440p' ||
    exp.presetId === '4k' ||
    exp.presetId === 'custom'
      ? exp.presetId
      : DEFAULT_EXPORT_SETTINGS.presetId;
  const aspectRatio =
    exp.aspectRatio === '16:9' ||
    exp.aspectRatio === '4:3' ||
    exp.aspectRatio === '1:1' ||
    exp.aspectRatio === '9:16'
      ? exp.aspectRatio
      : DEFAULT_EXPORT_SETTINGS.aspectRatio;

  return {
    format,
    presetId,
    width: clampFiniteNumber(exp.width, DEFAULT_EXPORT_SETTINGS.width, 320, 7680, true),
    height: clampFiniteNumber(exp.height, DEFAULT_EXPORT_SETTINGS.height, 240, 4320, true),
    aspectRatio,
    transparent:
      typeof exp.transparent === 'boolean' ? exp.transparent : DEFAULT_EXPORT_SETTINGS.transparent,
    quality: clampFiniteNumber(exp.quality, DEFAULT_EXPORT_SETTINGS.quality, 0.1, 1),
  };
}

/**
 * Strips raw data URLs from videoState while preserving full storyboard, Remotion config,
 * Morph Pro config, sound design, and website analysis within the 40-key Firestore map limit.
 */
export function serializeVideoStoryboardMap(
  videoState: MockupProject['videoState'],
  brandDriveRefs?: {
    logoDriveFileId?: string;
    audioDriveFileId?: string;
    referenceDriveFileIds?: string[];
  }
): Record<string, unknown> | undefined {
  if (!videoState || typeof videoState !== 'object') return undefined;

  const analysisRaw = videoState.analysis as
    | (NonNullable<MockupProject['videoState']>['analysis'] & {
        logoDriveFileId?: string;
        logoBlobKey?: string;
      })
    | undefined;
  const resolvedLogoDriveId = optionalBoundedString(
    brandDriveRefs?.logoDriveFileId ?? analysisRaw?.logoDriveFileId,
    200
  );
  const resolvedAudioDriveId = optionalBoundedString(
    brandDriveRefs?.audioDriveFileId ??
      (videoState.soundDesign as { uploadedAudioDriveFileId?: string } | undefined)
        ?.uploadedAudioDriveFileId,
    200
  );

  const rawMap: Record<string, unknown> = {
    stylePreset: optionalBoundedString(videoState.stylePreset, 80),
    activeCustomTemplateId: optionalBoundedString(videoState.activeCustomTemplateId, 80),
    activeCustomTemplateName: optionalBoundedString(videoState.activeCustomTemplateName, 100),
    creationMode: optionalBoundedString(videoState.creationMode, 40),
    targetDurationSec: clampFiniteNumber(videoState.targetDurationSec, 30, 5, 300),
    resolution: optionalBoundedString(videoState.resolution, 20),
    format: optionalBoundedString(videoState.format, 20),
    fps: clampFiniteNumber(videoState.fps, 30, 15, 60, true),
    sfxEnabled: Boolean(videoState.sfxEnabled),
    storyboardSource: optionalBoundedString(videoState.storyboardSource, 40),
    renderEngine: optionalBoundedString(videoState.renderEngine, 40),
    language: optionalBoundedString(videoState.language, 16),
    showDescriptions:
      typeof videoState.showDescriptions === 'boolean' ? videoState.showDescriptions : undefined,
    customHeadline: optionalBoundedString(videoState.customHeadline, 300),
    customSubheadline: optionalBoundedString(videoState.customSubheadline, 500),
    animationIntensity: optionalBoundedString(videoState.animationIntensity, 40),
    cameraPreference: optionalBoundedString(videoState.cameraPreference, 40),
    audioPreference: optionalBoundedString(videoState.audioPreference, 40),
    customInstructions: optionalBoundedString(videoState.customInstructions, 1000),
    generationMode: optionalBoundedString(videoState.generationMode, 40),
    creativeLevel: optionalBoundedString(videoState.creativeLevel, 40),
    typographyStyle: optionalBoundedString(videoState.typographyStyle, 40),
    motionSpeed: optionalBoundedString(videoState.motionSpeed, 40),
    sceneComplexity: optionalBoundedString(videoState.sceneComplexity, 40),
    deviceComposition: optionalBoundedString(videoState.deviceComposition, 40),
    exportConfig: videoState.exportConfig ? stripNullishDeep(videoState.exportConfig) : undefined,
    soundDesign: videoState.soundDesign
      ? stripNullishDeep({
          ...videoState.soundDesign,
          ...(resolvedAudioDriveId ? { uploadedAudioDriveFileId: resolvedAudioDriveId } : {}),
        })
      : undefined,
    morphProConfig: videoState.morphProConfig
      ? stripNullishDeep(videoState.morphProConfig)
      : undefined,
    analysis: analysisRaw
      ? stripNullishDeep({
          ...analysisRaw,
          logoBlobKey: undefined,
          logoImageUrl:
            typeof analysisRaw.logoImageUrl === 'string' &&
            !analysisRaw.logoImageUrl.startsWith('data:')
              ? analysisRaw.logoImageUrl.slice(0, 1024)
              : undefined,
          ...(resolvedLogoDriveId ? { logoDriveFileId: resolvedLogoDriveId } : {}),
        })
      : undefined,
    ...(brandDriveRefs?.referenceDriveFileIds && brandDriveRefs.referenceDriveFileIds.length > 0
      ? { referenceDriveFileIds: brandDriveRefs.referenceDriveFileIds.slice(0, 16) }
      : {}),
    scenes: Array.isArray(videoState.scenes)
      ? videoState.scenes.slice(0, 30).map((scene) =>
          stripNullishDeep({
            ...scene,
            veoClipUrl:
              typeof scene.veoClipUrl === 'string' && !scene.veoClipUrl.startsWith('data:')
                ? scene.veoClipUrl.slice(0, 1024)
                : undefined,
          })
        )
      : [],
  };

  const cleaned = stripNullishDeep(rawMap);
  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

export interface SerializedCloudProjectPayload {
  id: string;
  ownerId: string;
  name: string;
  websiteUrl: string;
  templateId: string;
  devices: Record<DeviceKind, DeviceTransform>;
  background: Record<string, unknown>;
  captureSettings: Record<string, unknown>;
  exportSettings: Record<string, unknown>;
  videoStoryboard?: Record<string, unknown>;
  driveFolderId?: string;
  driveFolderName?: string;
  backupFileId?: string;
  cloudVideoStorageEnabled: boolean;
  schemaVersion: number;
  clientUpdatedAt: number;
}

/**
 * Safely normalizes a legacy or current local MockupProject before cloud sync without
 * dropping screenshots, Remotion settings, or local state, and without claiming another
 * account's cloud ownership.
 */
export function normalizeLegacyProjectForCloudSync(project: MockupProject): MockupProject {
  const safeId = sanitizeFirestoreId(project.id, 'project');
  const rawTemplate = typeof project.templateId === 'string' ? project.templateId.trim() : '';
  const safeTemplateId =
    rawTemplate.length > 0 && rawTemplate.length <= 80 ? rawTemplate : 'studio-hero-4';
  const safeName = optionalBoundedString(project.name, 160) || 'Untitled Website Mockup';
  const safeUrl = typeof project.websiteUrl === 'string' ? project.websiteUrl.trim().slice(0, 1024) : '';
  const safeUpdatedAt =
    typeof project.updatedAt === 'number' && Number.isFinite(project.updatedAt) && project.updatedAt >= 0
      ? project.updatedAt
      : Date.now();
  const safeCreatedAt =
    typeof project.createdAt === 'number' && Number.isFinite(project.createdAt) && project.createdAt >= 0
      ? project.createdAt
      : safeUpdatedAt;

  // Migrate legacy 'mobile' screenshot key -> 'smartphone' safely if present
  const normalizeShotMap = (
    map: Partial<Record<DeviceKind, MockupProject['screenshots'][DeviceKind]>> | undefined
  ) => {
    if (!map || typeof map !== 'object') return map;
    const raw = map as Record<string, MockupProject['screenshots'][DeviceKind] | undefined>;
    const next: Partial<Record<DeviceKind, NonNullable<MockupProject['screenshots'][DeviceKind]>>> = {};
    for (const kind of DEVICE_KINDS) {
      const shot = raw[kind] || (kind === 'smartphone' ? raw.mobile : undefined);
      if (shot && typeof shot === 'object') {
        next[kind] = { ...shot, device: kind };
      }
    }
    return next;
  };

  return {
    ...project,
    id: safeId,
    name: safeName,
    websiteUrl: safeUrl,
    templateId: safeTemplateId,
    devices: serializeDevicesMap(project.devices, safeTemplateId),
    background: serializeBackgroundMap(project.background) as unknown as BackgroundConfig,
    captureSettings: serializeCaptureSettingsMap(project.captureSettings) as unknown as CaptureSettings,
    exportSettings: serializeExportSettingsMap(project.exportSettings) as unknown as ExportSettings,
    screenshots: normalizeShotMap(project.screenshots) || {},
    viewportScreenshots: normalizeShotMap(project.viewportScreenshots),
    fullPageScreenshots: normalizeShotMap(project.fullPageScreenshots),
    createdAt: safeCreatedAt,
    updatedAt: safeUpdatedAt,
  };
}

/**
 * Centralized, strictly allowlisted CloudProject serializer matching `firestore.rules`.
 * Never spreads the raw local project object into Firestore.
 */
export function serializeCloudProjectForFirestore(
  project: MockupProject,
  ownerId: string,
  driveMeta?: {
    driveFolderId?: string | null;
    driveFolderName?: string | null;
    backupFileId?: string | null;
    cloudVideoStorageEnabled?: boolean;
    brandDriveRefs?: {
      logoDriveFileId?: string;
      audioDriveFileId?: string;
      referenceDriveFileIds?: string[];
    };
  }
): SerializedCloudProjectPayload {
  const normalized = normalizeLegacyProjectForCloudSync(project);
  const safeId = sanitizeFirestoreId(normalized.id, 'project');
  const safeOwnerId = sanitizeFirestoreId(ownerId, '');
  const rawSchemaVersion = (project as unknown as { schemaVersion?: unknown }).schemaVersion;

  const payload: SerializedCloudProjectPayload = {
    id: safeId,
    ownerId: safeOwnerId,
    name: optionalBoundedString(normalized.name, 160) || 'Untitled Website Mockup',
    websiteUrl:
      typeof normalized.websiteUrl === 'string' ? normalized.websiteUrl.trim().slice(0, 1024) : '',
    templateId: optionalBoundedString(normalized.templateId, 80) || 'studio-hero-4',
    devices: serializeDevicesMap(normalized.devices, normalized.templateId),
    background: serializeBackgroundMap(normalized.background),
    captureSettings: serializeCaptureSettingsMap(normalized.captureSettings),
    exportSettings: serializeExportSettingsMap(normalized.exportSettings),
    cloudVideoStorageEnabled: Boolean(
      driveMeta?.cloudVideoStorageEnabled ?? normalized.cloudSync?.cloudVideoStorageEnabled ?? false
    ),
    schemaVersion: clampFiniteNumber(rawSchemaVersion, PROJECT_SCHEMA_VERSION, 1, 20, true),
    clientUpdatedAt:
      typeof normalized.updatedAt === 'number' &&
      Number.isFinite(normalized.updatedAt) &&
      normalized.updatedAt >= 0
        ? Math.round(normalized.updatedAt)
        : Date.now(),
  };

  const storyboard = serializeVideoStoryboardMap(normalized.videoState, driveMeta?.brandDriveRefs);
  if (storyboard) {
    payload.videoStoryboard = storyboard;
  }

  const folderId = optionalBoundedString(
    driveMeta?.driveFolderId ?? normalized.cloudSync?.driveFolderId,
    200
  );
  if (folderId) {
    payload.driveFolderId = folderId;
  }

  const folderName = optionalBoundedString(
    driveMeta?.driveFolderName ?? normalized.cloudSync?.driveFolderName,
    200
  );
  if (folderName) {
    payload.driveFolderName = folderName;
  }

  const backupId = optionalBoundedString(
    driveMeta?.backupFileId ?? normalized.cloudSync?.backupFileId,
    200
  );
  if (backupId) {
    payload.backupFileId = backupId;
  }

  return payload;
}

/**
 * Builds the exact allowlisted patch object for `updateDoc` on `projects/{projectId}`,
 * omitting immutable `id`, `ownerId`, and `createdAt`.
 */
export function buildCloudProjectUpdatePatch(
  serialized: SerializedCloudProjectPayload
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(serialized)) {
    if (key === 'id' || key === 'ownerId' || key === 'createdAt') continue;
    if (!ALLOWED_PROJECT_UPDATE_KEYS.has(key)) continue;
    if (value === undefined || value === null) continue;
    patch[key] = value;
  }
  return patch;
}

export interface SerializedCloudAssetPayload {
  id: string;
  projectId: string;
  ownerId: string;
  driveFileId: string;
  driveFolderId: string;
  name: string;
  category: CloudAssetCategory;
  device?: DeviceKind;
  variant?: 'viewport' | 'fullPage' | 'active';
  partNumber?: number;
  totalParts?: number;
  offsetY?: number;
  mimeType: string;
  sizeBytes: number;
  contentHash?: string;
  width?: number;
  height?: number;
  webViewLink?: string;
}

/**
 * Centralized, strictly allowlisted CloudProjectAsset serializer matching `isValidProjectAsset()`.
 * Normalizes legacy 'mobile' -> 'smartphone' and omits null/undefined optional properties.
 */
export function serializeCloudAssetForFirestore(params: {
  id: string;
  projectId: string;
  ownerId: string;
  driveFileId: string;
  driveFolderId: string;
  name: string;
  category: string;
  device?: string | null;
  variant?: string | null;
  partNumber?: number | null;
  totalParts?: number | null;
  offsetY?: number | null;
  mimeType: string;
  sizeBytes: number;
  contentHash?: string | null;
  width?: number | null;
  height?: number | null;
  webViewLink?: string | null;
}): SerializedCloudAssetPayload {
  const safeId = sanitizeFirestoreId(params.id, 'asset');
  const safeProjectId = sanitizeFirestoreId(params.projectId, 'project');
  const safeOwnerId = sanitizeFirestoreId(params.ownerId, '');
  const category = (ALLOWED_ASSET_CATEGORIES as readonly string[]).includes(params.category)
    ? (params.category as CloudAssetCategory)
    : 'backup';

  const payload: SerializedCloudAssetPayload = {
    id: safeId,
    projectId: safeProjectId,
    ownerId: safeOwnerId,
    driveFileId: optionalBoundedString(params.driveFileId, 200) || '',
    driveFolderId: optionalBoundedString(params.driveFolderId, 200) || '',
    name: optionalBoundedString(params.name, 255) || 'asset.bin',
    category,
    mimeType: optionalBoundedString(params.mimeType, 120) || 'application/octet-stream',
    sizeBytes: clampFiniteNumber(params.sizeBytes, 0, 0, 5_368_709_120, true),
  };

  const normalizedDevice = normalizeCloudDeviceKind(params.device);
  if (normalizedDevice) {
    payload.device = normalizedDevice;
  }

  if (
    params.variant === 'viewport' ||
    params.variant === 'fullPage' ||
    params.variant === 'active'
  ) {
    payload.variant = params.variant;
  }

  if (typeof params.partNumber === 'number' && Number.isFinite(params.partNumber)) {
    payload.partNumber = clampFiniteNumber(params.partNumber, 1, 1, 500, true);
  }
  if (typeof params.totalParts === 'number' && Number.isFinite(params.totalParts)) {
    payload.totalParts = clampFiniteNumber(params.totalParts, 1, 1, 500, true);
  }
  if (typeof params.offsetY === 'number' && Number.isFinite(params.offsetY)) {
    payload.offsetY = clampFiniteNumber(params.offsetY, 0, 0, 200_000, true);
  }

  const contentHash = optionalBoundedString(params.contentHash, 128);
  if (contentHash) {
    payload.contentHash = contentHash;
  }

  if (typeof params.width === 'number' && Number.isFinite(params.width)) {
    payload.width = clampFiniteNumber(params.width, 0, 0, 20_000, true);
  }
  if (typeof params.height === 'number' && Number.isFinite(params.height)) {
    payload.height = clampFiniteNumber(params.height, 0, 0, 80_000, true);
  }

  const webViewLink = optionalBoundedString(params.webViewLink, 1024);
  if (webViewLink) {
    payload.webViewLink = webViewLink;
  }

  return payload;
}

export function buildCloudAssetUpdatePatch(
  serialized: SerializedCloudAssetPayload
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(serialized)) {
    if (!ALLOWED_ASSET_UPDATE_KEYS.has(key)) continue;
    if (value === undefined || value === null) continue;
    patch[key] = value;
  }
  return patch;
}

/**
 * Pre-flight client validation mirroring `isValidProject()` in `firestore.rules`.
 * Surfaces safe structural diagnostics (never logs tokens or private image payloads).
 */
export function validateCloudProjectPayload(
  payload: Record<string, unknown>,
  ctx: {
    projectId: string;
    authUid: string;
    operation: 'create' | 'update';
    hasCreatedAtServerTimestamp?: boolean;
    hasUpdatedAtServerTimestamp?: boolean;
  }
): FirestorePayloadValidationReport {
  const issues: FirestoreValidationIssue[] = [];
  const path = `projects/${ctx.projectId}`;

  if (!FIRESTORE_ID_PATTERN.test(ctx.projectId)) {
    issues.push({
      code: 'invalid-id',
      field: 'projectId',
      message: `Document ID "${ctx.projectId}" does not match ^[a-zA-Z0-9_-]{1,128}$.`,
    });
  }

  if (ctx.operation === 'create') {
    for (const reqKey of ALLOWED_PROJECT_REQUIRED_KEYS) {
      if (reqKey === 'createdAt') {
        if (!ctx.hasCreatedAtServerTimestamp && !(reqKey in payload)) {
          issues.push({
            code: 'invalid-timestamp',
            field: 'createdAt',
            message: 'Create payload must set createdAt to serverTimestamp().',
          });
        }
        continue;
      }
      if (reqKey === 'updatedAt') {
        if (!ctx.hasUpdatedAtServerTimestamp && !(reqKey in payload)) {
          issues.push({
            code: 'invalid-timestamp',
            field: 'updatedAt',
            message: 'Create payload must set updatedAt to serverTimestamp().',
          });
        }
        continue;
      }
      if (!(reqKey in payload) || payload[reqKey] === undefined || payload[reqKey] === null) {
        issues.push({
          code: 'missing-required-field',
          field: reqKey,
          message: `Missing required project field "${reqKey}".`,
        });
      }
    }
  } else {
    if (!ctx.hasUpdatedAtServerTimestamp && !('updatedAt' in payload)) {
      issues.push({
        code: 'invalid-timestamp',
        field: 'updatedAt',
        message: 'Update payload must set updatedAt to serverTimestamp().',
      });
    }
    if ('id' in payload || 'ownerId' in payload || 'createdAt' in payload) {
      issues.push({
        code: 'unexpected-field',
        field: 'id/ownerId/createdAt',
        message: 'Immutable fields (id, ownerId, createdAt) must not be modified in updateDoc.',
      });
    }
  }

  const allowedSet = ctx.operation === 'create' ? ALLOWED_PROJECT_KEYS : ALLOWED_PROJECT_UPDATE_KEYS;
  for (const key of Object.keys(payload)) {
    if (!allowedSet.has(key)) {
      issues.push({
        code: 'unexpected-field',
        field: key,
        message: `Unexpected field "${key}" is not allowed by firestore.rules.`,
      });
    }
    if (payload[key] === null || payload[key] === undefined) {
      issues.push({
        code: 'invalid-type',
        field: key,
        message: `Field "${key}" cannot be null or undefined; omit unavailable optional properties.`,
      });
    }
  }

  if (ctx.operation === 'create') {
    if (payload.id !== ctx.projectId) {
      issues.push({
        code: 'invalid-id',
        field: 'id',
        message: `Payload id "${String(payload.id)}" does not match document ID "${ctx.projectId}".`,
      });
    }
    if (payload.ownerId !== ctx.authUid) {
      issues.push({
        code: 'ownership-mismatch',
        field: 'ownerId',
        message: 'Payload ownerId does not match authenticated Firebase UID.',
      });
    }
  }

  if ('name' in payload) {
    if (typeof payload.name !== 'string' || payload.name.length < 1 || payload.name.length > 160) {
      issues.push({
        code: 'bounds-exceeded',
        field: 'name',
        message: 'name must be a non-empty string with length <= 160.',
      });
    }
  }
  if ('websiteUrl' in payload) {
    if (typeof payload.websiteUrl !== 'string' || payload.websiteUrl.length > 1024) {
      issues.push({
        code: 'bounds-exceeded',
        field: 'websiteUrl',
        message: 'websiteUrl must be a string with length <= 1024.',
      });
    }
  }
  if ('templateId' in payload) {
    if (
      typeof payload.templateId !== 'string' ||
      payload.templateId.length < 1 ||
      payload.templateId.length > 80
    ) {
      issues.push({
        code: 'bounds-exceeded',
        field: 'templateId',
        message: 'templateId must be a non-empty string with length <= 80.',
      });
    }
  }

  const mapLimits: Array<[string, number]> = [
    ['devices', 8],
    ['background', 16],
    ['captureSettings', 16],
    ['exportSettings', 16],
    ['videoStoryboard', 40],
  ];
  for (const [field, maxKeys] of mapLimits) {
    if (field in payload) {
      const val = payload[field];
      if (!val || typeof val !== 'object' || Array.isArray(val)) {
        issues.push({
          code: 'invalid-type',
          field,
          message: `${field} must be a map object.`,
        });
      } else if (Object.keys(val as Record<string, unknown>).length > maxKeys) {
        issues.push({
          code: 'bounds-exceeded',
          field,
          message: `${field} map exceeds maximum of ${maxKeys} keys.`,
        });
      }
    }
  }

  for (const optStr of ['driveFolderId', 'driveFolderName', 'backupFileId'] as const) {
    if (optStr in payload) {
      const val = payload[optStr];
      if (typeof val !== 'string' || val.length > 200) {
        issues.push({
          code: 'bounds-exceeded',
          field: optStr,
          message: `${optStr} must be a string with length <= 200.`,
        });
      }
    }
  }

  if ('cloudVideoStorageEnabled' in payload && typeof payload.cloudVideoStorageEnabled !== 'boolean') {
    issues.push({
      code: 'invalid-type',
      field: 'cloudVideoStorageEnabled',
      message: 'cloudVideoStorageEnabled must be a boolean.',
    });
  }

  if ('schemaVersion' in payload) {
    const sv = payload.schemaVersion;
    if (typeof sv !== 'number' || !Number.isFinite(sv) || sv < 1 || sv > 20) {
      issues.push({
        code: 'bounds-exceeded',
        field: 'schemaVersion',
        message: 'schemaVersion must be a number between 1 and 20.',
      });
    }
  }

  if ('clientUpdatedAt' in payload) {
    const cua = payload.clientUpdatedAt;
    if (typeof cua !== 'number' || !Number.isFinite(cua) || cua < 0) {
      issues.push({
        code: 'bounds-exceeded',
        field: 'clientUpdatedAt',
        message: 'clientUpdatedAt must be a non-negative number.',
      });
    }
  }

  return {
    ok: issues.length === 0,
    path,
    operation: ctx.operation,
    issues,
  };
}

/**
 * Pre-flight client validation mirroring `isValidProjectAsset()` in `firestore.rules`.
 */
export function validateCloudAssetPayload(
  payload: Record<string, unknown>,
  ctx: {
    projectId: string;
    assetId: string;
    authUid: string;
    operation: 'create' | 'update';
    hasCreatedAtServerTimestamp?: boolean;
    hasUpdatedAtServerTimestamp?: boolean;
  }
): FirestorePayloadValidationReport {
  const issues: FirestoreValidationIssue[] = [];
  const path = `projects/${ctx.projectId}/assets/${ctx.assetId}`;

  if (!FIRESTORE_ID_PATTERN.test(ctx.projectId)) {
    issues.push({
      code: 'invalid-id',
      field: 'projectId',
      message: `Parent projectId "${ctx.projectId}" is invalid.`,
    });
  }
  if (!FIRESTORE_ID_PATTERN.test(ctx.assetId)) {
    issues.push({
      code: 'invalid-id',
      field: 'assetId',
      message: `Asset ID "${ctx.assetId}" is invalid.`,
    });
  }

  if (ctx.operation === 'create') {
    for (const reqKey of ALLOWED_ASSET_REQUIRED_KEYS) {
      if (reqKey === 'createdAt') {
        if (!ctx.hasCreatedAtServerTimestamp && !(reqKey in payload)) {
          issues.push({
            code: 'invalid-timestamp',
            field: 'createdAt',
            message: 'Asset create payload must set createdAt to serverTimestamp().',
          });
        }
        continue;
      }
      if (reqKey === 'updatedAt') {
        if (!ctx.hasUpdatedAtServerTimestamp && !(reqKey in payload)) {
          issues.push({
            code: 'invalid-timestamp',
            field: 'updatedAt',
            message: 'Asset create payload must set updatedAt to serverTimestamp().',
          });
        }
        continue;
      }
      if (!(reqKey in payload) || payload[reqKey] === undefined || payload[reqKey] === null) {
        issues.push({
          code: 'missing-required-field',
          field: reqKey,
          message: `Missing required asset field "${reqKey}".`,
        });
      }
    }
    if (payload.id !== ctx.assetId) {
      issues.push({ code: 'invalid-id', field: 'id', message: 'Asset id mismatch.' });
    }
    if (payload.projectId !== ctx.projectId) {
      issues.push({ code: 'invalid-id', field: 'projectId', message: 'Asset projectId mismatch.' });
    }
    if (payload.ownerId !== ctx.authUid) {
      issues.push({
        code: 'ownership-mismatch',
        field: 'ownerId',
        message: 'Asset ownerId does not match authenticated Firebase UID.',
      });
    }
  } else if (!ctx.hasUpdatedAtServerTimestamp && !('updatedAt' in payload)) {
    issues.push({
      code: 'invalid-timestamp',
      field: 'updatedAt',
      message: 'Asset update payload must set updatedAt to serverTimestamp().',
    });
  }

  const allowedSet = ctx.operation === 'create' ? ALLOWED_ASSET_KEYS : ALLOWED_ASSET_UPDATE_KEYS;
  for (const key of Object.keys(payload)) {
    if (!allowedSet.has(key)) {
      issues.push({
        code: 'unexpected-field',
        field: key,
        message: `Unexpected asset field "${key}" is not allowed by firestore.rules.`,
      });
    }
    if (payload[key] === null || payload[key] === undefined) {
      issues.push({
        code: 'invalid-type',
        field: key,
        message: `Asset field "${key}" cannot be null or undefined.`,
      });
    }
  }

  if (
    'category' in payload &&
    !(ALLOWED_ASSET_CATEGORIES as readonly string[]).includes(String(payload.category))
  ) {
    issues.push({
      code: 'invalid-category',
      field: 'category',
      message: `Invalid asset category "${String(payload.category)}".`,
    });
  }

  if (
    'device' in payload &&
    !(ALLOWED_ASSET_DEVICES as readonly string[]).includes(String(payload.device))
  ) {
    issues.push({
      code: 'invalid-device',
      field: 'device',
      message: `Invalid asset device "${String(payload.device)}" (use "smartphone", not "mobile").`,
    });
  }

  if (
    'variant' in payload &&
    !(ALLOWED_ASSET_VARIANTS as readonly string[]).includes(String(payload.variant))
  ) {
    issues.push({
      code: 'invalid-variant',
      field: 'variant',
      message: `Invalid asset variant "${String(payload.variant)}".`,
    });
  }

  if ('driveFileId' in payload && (typeof payload.driveFileId !== 'string' || payload.driveFileId.length < 1 || payload.driveFileId.length > 200)) {
    issues.push({ code: 'bounds-exceeded', field: 'driveFileId', message: 'driveFileId must be 1..200 chars.' });
  }
  if ('driveFolderId' in payload && (typeof payload.driveFolderId !== 'string' || payload.driveFolderId.length < 1 || payload.driveFolderId.length > 200)) {
    issues.push({ code: 'bounds-exceeded', field: 'driveFolderId', message: 'driveFolderId must be 1..200 chars.' });
  }
  if ('sizeBytes' in payload && (typeof payload.sizeBytes !== 'number' || payload.sizeBytes < 0 || payload.sizeBytes > 5_368_709_120)) {
    issues.push({ code: 'bounds-exceeded', field: 'sizeBytes', message: 'sizeBytes must be 0..5368709120.' });
  }

  return {
    ok: issues.length === 0,
    path,
    operation: ctx.operation,
    issues,
  };
}
