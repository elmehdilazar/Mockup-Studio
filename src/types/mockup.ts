import type { VideoProjectState } from './video';

export type DeviceKind = 'desktop' | 'laptop' | 'tablet' | 'smartphone';

export type DeviceFinish = 'space-black' | 'silver' | 'titanium';

export type ScreenshotFitMode = 'cover' | 'contain';

export interface ViewportSize {
  width: number;
  height: number;
}

export interface DeviceTransform {
  id: DeviceKind;
  visible: boolean;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
  shadowIntensity: number;
  zIndex: number;
  finish: DeviceFinish;
  fitMode: ScreenshotFitMode;
  cropOffsetX: number; // -1 to 1 normalized pan offset
  cropOffsetY: number; // -1 to 1 normalized pan offset
  cropZoom: number; // 1 to 2.5
}

export type BackgroundType = 'solid' | 'linear-gradient' | 'radial-gradient' | 'transparent';

export interface BackgroundConfig {
  presetId: string;
  type: BackgroundType;
  color: string;
  gradientFrom: string;
  gradientVia?: string;
  gradientTo: string;
  gradientAngle: number;
  opacity: number;
  shadowIntensity: number;
  canvasPadding: number;
}

export type CaptureMode =
  | 'viewport'
  | 'fullPageSingle'
  | 'fullPageAutoSplit'
  | 'fullPageFit4000';

export interface ScreenshotSegment {
  partNumber: number; // 1-based
  totalParts: number;
  dataUrl: string;
  width: number; // physical px <= 4000
  height: number; // physical px <= maxSegmentHeight
  offsetY: number; // physical Y offset from top of document
  cssOffsetY?: number;
  cssHeight?: number;
  driveFileId?: string;
  driveContentHash?: string;
  localBlobKey?: string;
}

export interface ScreenshotAsset {
  device: DeviceKind;
  dataUrl: string; // Always <= 4000x4000 (segments[0].dataUrl for multi-segment captures); may be empty until hydrated from localBlobKey
  segments?: ScreenshotSegment[];
  source: 'captured' | 'uploaded';
  websiteUrl?: string;
  captureMode?: CaptureMode | ScreenshotVariant;
  resolvedCaptureMode?: CaptureMode;
  maxSegmentHeight?: number;
  width: number;
  height: number;
  documentHeight?: number;
  capturedAt: number;
  viewport?: ViewportSize;
  isFullPage?: boolean;
  captureStatus?: 'completed' | 'failed';
  truncated?: boolean;
  truncationReason?: string;
  fallbackApplied?: boolean;
  fallbackReason?: string;
  fitWarning?: string;
  tiledCapture?: boolean;
  driveFileId?: string;
  driveContentHash?: string;
  localBlobKey?: string;
}

export interface CaptureSettings {
  viewports: Record<DeviceKind, ViewportSize>;
  delayMs: number;
  fullPage: boolean;
  captureMode?: CaptureMode;
  maxSegmentHeight?: number;
  maxFullPageHeight?: number;
  deviceScaleFactor?: 1 | 2;
}

export type ExportMode = 'mockup' | 'pdf' | 'zip';
export type ExportFormat = 'png' | 'jpeg' | 'webp';
export type ExportAspectRatio = '16:9' | '4:3' | '1:1' | '9:16';
export type PdfPagePreset = 'a4' | 'a3' | 'custom';
export type ScreenshotVariant = 'viewport' | 'fullPage';
export type ExportCaptureModeOption = 'viewport' | 'fullPage' | 'fullPageAutoSplit';

export interface ExportSettings {
  format: ExportFormat;
  presetId: '720p' | '1080p' | '1440p' | '4k' | 'custom';
  width: number;
  height: number;
  aspectRatio: ExportAspectRatio;
  transparent: boolean;
  quality: number; // 0.5 to 1.0
}

export interface PdfExportOptions {
  devices: DeviceKind[];
  screenshotVariant: ScreenshotVariant;
  pagePreset: PdfPagePreset;
  customWidthMm: number;
  customHeightMm: number;
  includeLabels: boolean;
  splitLongScreenshots: boolean;
  maxSegmentHeight?: number;
  includeAllSections?: boolean;
}

export interface ZipExportOptions {
  devices: DeviceKind[];
  screenshotVariant: ScreenshotVariant;
  format: ExportFormat;
  quality: number; // 0.5 to 1.0
  maxSegmentHeight?: number;
  preserveOriginalQuality?: boolean;
  includeDeviceNamesInFilenames?: boolean;
  includeAllSections?: boolean;
  autoSplitOversized?: boolean;
}

export type ProjectSyncStatus =
  | 'saved-locally'
  | 'pending-sync'
  | 'uploading'
  | 'synced'
  | 'offline'
  | 'auth-required'
  | 'sync-failed';

export interface ProjectCloudSyncMeta {
  driveFolderId?: string;
  driveFolderName?: string;
  backupFileId?: string;
  cloudVideoStorageEnabled?: boolean;
  lastSyncedAt?: number;
  lastSyncedClientUpdatedAt?: number;
  ownerUid?: string;
  conflictDetectedAt?: number;
  remoteUpdatedAt?: number;
  lastSyncError?: string;
  storageMigratedV3?: boolean;
}

export interface SyncQueueItem {
  id: string;
  projectId: string;
  kind: 'metadata' | 'full-project' | 'screenshots' | 'video';
  status: 'pending' | 'running' | 'failed';
  attempts: number;
  maxAttempts: number;
  nextRetryAt: number;
  createdAt: number;
  updatedAt: number;
  lastError?: string;
  /** Optional video library record ID when kind === 'video' */
  videoRecordId?: string;
}

export interface GeneratedVideoRecord {
  id: string;
  projectId: string;
  projectName: string;
  filename: string;
  format: 'mp4' | 'webm';
  codec: string;
  mimeType: string;
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  sizeBytes: number;
  createdAt: number;
  localBlobKey?: string;
  driveFileId?: string;
  driveFolderId?: string;
  webViewLink?: string;
  contentHash?: string;
  backupStatus: 'local-only' | 'uploading' | 'synced' | 'failed' | 'cloud-only';
  lastError?: string;
}

export interface MockupProject {
  id: string;
  name: string;
  websiteUrl: string;
  templateId: string;
  devices: Record<DeviceKind, DeviceTransform>;
  screenshots: Partial<Record<DeviceKind, ScreenshotAsset>>;
  viewportScreenshots?: Partial<Record<DeviceKind, ScreenshotAsset>>;
  fullPageScreenshots?: Partial<Record<DeviceKind, ScreenshotAsset>>;
  background: BackgroundConfig;
  captureSettings: CaptureSettings;
  exportSettings: ExportSettings;
  videoState?: VideoProjectState;
  cloudSync?: ProjectCloudSyncMeta;
  /** Lightweight count cached for project lists when screenshots live in IndexedDB mediaBlobs */
  screenshotCount?: number;
  updatedAt: number;
  createdAt: number;
}

export interface TemplateDefinition {
  id: string;
  name: string;
  category: 'multi' | 'single' | 'paired' | 'studio';
  description: string;
  devices: Record<DeviceKind, DeviceTransform>;
  recommendedBackground?: Partial<BackgroundConfig>;
}

export interface DeviceCaptureStatus {
  device: DeviceKind;
  status: 'idle' | 'pending' | 'capturing' | 'completed' | 'failed';
  captureMode?: CaptureMode | ScreenshotVariant;
  resolvedCaptureMode?: CaptureMode;
  segmentCount?: number;
  progressText?: string;
  width?: number;
  height?: number;
  truncated?: boolean;
  truncationReason?: string;
  fallbackApplied?: boolean;
  fallbackReason?: string;
  fitWarning?: string;
  error?: string;
  errorCode?: string;
  durationMs?: number;
}
