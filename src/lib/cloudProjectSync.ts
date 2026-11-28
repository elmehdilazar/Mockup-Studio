import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import {
  db,
  ensureValidDriveAccessToken,
  handleFirestoreError,
  invalidateCachedDriveAccessToken,
  OperationType,
  requireVerifiedFirebaseUser,
} from './firebaseClient';
import {
  buildCloudAssetUpdatePatch,
  buildCloudProjectUpdatePatch,
  normalizeLegacyProjectForCloudSync,
  sanitizeFirestoreId,
  serializeCloudAssetForFirestore,
  serializeCloudProjectForFirestore,
  serializeVideoStoryboardMap,
  validateCloudAssetPayload,
  validateCloudProjectPayload,
  type CloudAssetCategory as SerializerAssetCategory,
} from './firestoreSerializer';
import {
  blobToDataUrl,
  dataUrlToBlob,
  deleteDriveFile,
  downloadDriveFileBlob,
  DriveAuthExpiredError,
  ensureMockupStudioRootFolder,
  ensureProjectDriveFolder,
  uploadFileToDriveSmart,
} from './googleDriveClient';
import {
  getCachedDriveMedia,
  hydrateProjectMediaFromBlobs,
  normalizeHydratedProject,
  PROJECT_SCHEMA_VERSION,
  projectHasUnloadedBlobs,
  putCachedDriveMedia,
  saveVideoLibraryRecord,
} from './projectStorage';
import type {
  DeviceKind,
  GeneratedVideoRecord,
  MockupProject,
  ScreenshotAsset,
  ScreenshotSegment,
} from '../types/mockup';

export type CloudAssetCategory = SerializerAssetCategory;

export class CloudSyncStageError extends Error {
  readonly source: 'auth' | 'firestore' | 'drive' | 'ownership' | 'validation' | 'conflict';
  readonly stage: string;

  constructor(
    source: 'auth' | 'firestore' | 'drive' | 'ownership' | 'validation' | 'conflict',
    stage: string,
    message: string
  ) {
    super(message);
    this.name = 'CloudSyncStageError';
    this.source = source;
    this.stage = stage;
  }
}

export class CloudSyncConflictError extends CloudSyncStageError {
  readonly projectId: string;
  readonly localUpdatedAt: number;
  readonly remoteUpdatedAt: number;
  readonly lastSyncedClientUpdatedAt?: number;

  constructor(params: {
    projectId: string;
    localUpdatedAt: number;
    remoteUpdatedAt: number;
    lastSyncedClientUpdatedAt?: number;
  }) {
    super(
      'conflict',
      'Cross-Device Sync Conflict',
      'A newer version of this project was saved in the cloud from another session or device. Choose whether to restore the cloud version or overwrite it with your local edits.'
    );
    this.name = 'CloudSyncConflictError';
    this.projectId = params.projectId;
    this.localUpdatedAt = params.localUpdatedAt;
    this.remoteUpdatedAt = params.remoteUpdatedAt;
    this.lastSyncedClientUpdatedAt = params.lastSyncedClientUpdatedAt;
  }
}

export interface UserCloudProfileDoc {
  uid: string;
  driveRootFolderId?: string;
  autoSyncVideos: boolean;
  autoSyncEnabled?: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CloudProjectDoc {
  id: string;
  ownerId: string;
  name: string;
  websiteUrl: string;
  templateId: string;
  devices: MockupProject['devices'];
  background: MockupProject['background'];
  captureSettings: MockupProject['captureSettings'];
  exportSettings: MockupProject['exportSettings'];
  videoStoryboard?: Record<string, unknown>;
  driveFolderId?: string;
  driveFolderName?: string;
  backupFileId?: string;
  cloudVideoStorageEnabled: boolean;
  schemaVersion: number;
  clientUpdatedAt: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CloudProjectAssetDoc {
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
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CloudSyncProgress {
  stage: string;
  currentFile?: string;
  completedFiles: number;
  totalFiles: number;
  percent: number;
}

export interface CloudProjectSyncSummary {
  project: MockupProject;
  rootFolderId: string;
  projectFolderId: string;
  projectFolderName: string;
  uploadedCount: number;
  skippedDuplicateCount: number;
  brandAssetsSyncedCount: number;
  assets: CloudProjectAssetDoc[];
}

export interface MissingCloudAssetReport {
  assetId: string;
  name: string;
  category: CloudAssetCategory;
  driveFileId: string;
  reason: string;
}

export interface RestoreCloudProjectResult {
  project: MockupProject;
  missingAssets: MissingCloudAssetReport[];
  restoredScreenshotCount: number;
  restoredBrandAssetCount: number;
  restoredVideoCount: number;
}

const DEVICE_KINDS: DeviceKind[] = ['desktop', 'laptop', 'tablet', 'smartphone'];

export { sanitizeFirestoreId };

export function detectCrossDeviceConflict(params: {
  localUpdatedAt: number;
  lastSyncedClientUpdatedAt?: number;
  remoteClientUpdatedAt?: number;
}): boolean {
  const { localUpdatedAt, lastSyncedClientUpdatedAt, remoteClientUpdatedAt } = params;
  if (typeof remoteClientUpdatedAt !== 'number' || !Number.isFinite(remoteClientUpdatedAt)) {
    return false;
  }
  if (
    typeof lastSyncedClientUpdatedAt === 'number' &&
    Number.isFinite(lastSyncedClientUpdatedAt) &&
    lastSyncedClientUpdatedAt > 0
  ) {
    // Remote was modified after our last known synced timestamp
    return remoteClientUpdatedAt > lastSyncedClientUpdatedAt + 1000;
  }
  // Never synced from this device yet, but remote already has a newer version
  return remoteClientUpdatedAt > localUpdatedAt + 2000;
}

export function buildFirestoreVideoStoryboardPayload(
  videoState: MockupProject['videoState'],
  brandDriveRefs?: {
    logoDriveFileId?: string;
    audioDriveFileId?: string;
    referenceDriveFileIds?: string[];
  }
): Record<string, unknown> | undefined {
  return serializeVideoStoryboardMap(videoState, brandDriveRefs);
}

/**
 * Builds a strictly blueprint-compliant CloudProject payload via the centralized allowlisted serializer.
 */
export function buildCloudProjectPayload(
  project: MockupProject,
  ownerId: string,
  driveMeta: {
    driveFolderId?: string;
    driveFolderName?: string;
    backupFileId?: string;
    cloudVideoStorageEnabled?: boolean;
    brandDriveRefs?: {
      logoDriveFileId?: string;
      audioDriveFileId?: string;
      referenceDriveFileIds?: string[];
    };
  }
): Omit<CloudProjectDoc, 'createdAt' | 'updatedAt'> {
  return serializeCloudProjectForFirestore(project, ownerId, driveMeta) as unknown as Omit<
    CloudProjectDoc,
    'createdAt' | 'updatedAt'
  >;
}

function logDevValidationDiagnostics(report: {
  ok: boolean;
  path: string;
  operation: 'create' | 'update';
  issues: Array<{ code: string; field: string; message: string }>;
}): void {
  if (report.ok) return;
  // Safe diagnostics only: logs structural field metadata, NEVER tokens or media contents
  console.error(
    '[Firestore Pre-Flight Validation Failed]',
    JSON.stringify({
      path: report.path,
      operation: report.operation,
      issues: report.issues,
    })
  );
}

async function requireVerifiedUid(): Promise<string> {
  try {
    const user = await requireVerifiedFirebaseUser();
    return user.uid;
  } catch (err) {
    throw new CloudSyncStageError(
      'auth',
      'Firebase Authentication',
      err instanceof Error ? err.message : 'Sign in with a verified Google account first.'
    );
  }
}

async function runWithTokenRefresh<T>(
  operation: (accessToken: string) => Promise<T>,
  initialToken?: string,
  allowInteractiveAuth = true
): Promise<T> {
  let token: string;
  try {
    token = initialToken || (await ensureValidDriveAccessToken(allowInteractiveAuth));
  } catch (err) {
    if (!allowInteractiveAuth) {
      throw new DriveAuthExpiredError(
        err instanceof Error
          ? err.message
          : 'Google Drive authorization required. Reconnect Google Drive to resume sync.'
      );
    }
    throw new CloudSyncStageError(
      'drive',
      'Google Drive Authorization',
      err instanceof Error ? err.message : 'Google Drive authorization failed.'
    );
  }
  try {
    return await operation(token);
  } catch (err) {
    if (err instanceof DriveAuthExpiredError) {
      invalidateCachedDriveAccessToken();
      if (!allowInteractiveAuth) {
        throw err;
      }
      const refreshedToken = await ensureValidDriveAccessToken(true);
      return await operation(refreshedToken);
    }
    throw err;
  }
}

export async function getOrCreateUserCloudProfile(
  uid: string
): Promise<UserCloudProfileDoc> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserCloudProfileDoc;
    }
    const payload = {
      uid,
      autoSyncVideos: false,
      autoSyncEnabled: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return { uid, autoSyncVideos: false, autoSyncEnabled: false };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserCloudProfile(
  uid: string,
  updates: {
    driveRootFolderId?: string;
    autoSyncVideos?: boolean;
    autoSyncEnabled?: boolean;
  }
): Promise<void> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        autoSyncVideos: Boolean(updates.autoSyncVideos),
        ...(typeof updates.autoSyncEnabled === 'boolean'
          ? { autoSyncEnabled: updates.autoSyncEnabled }
          : {}),
        ...(updates.driveRootFolderId
          ? { driveRootFolderId: updates.driveRootFolderId.slice(0, 200) }
          : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return;
    }
    const patch: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (typeof updates.driveRootFolderId === 'string') {
      patch.driveRootFolderId = updates.driveRootFolderId.slice(0, 200);
    }
    if (typeof updates.autoSyncVideos === 'boolean') {
      patch.autoSyncVideos = updates.autoSyncVideos;
    }
    if (typeof updates.autoSyncEnabled === 'boolean') {
      patch.autoSyncEnabled = updates.autoSyncEnabled;
    }
    await updateDoc(ref, patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function upsertCloudProjectMetadata(
  project: MockupProject,
  driveMeta: {
    driveFolderId?: string;
    driveFolderName?: string;
    backupFileId?: string;
    cloudVideoStorageEnabled?: boolean;
    brandDriveRefs?: {
      logoDriveFileId?: string;
      audioDriveFileId?: string;
      referenceDriveFileIds?: string[];
    };
  },
  options?: {
    checkConflict?: boolean;
    forceOverwrite?: boolean;
  }
): Promise<{ operation: 'create' | 'update'; projectId: string }> {
  const uid = await requireVerifiedUid();
  const normalized = normalizeLegacyProjectForCloudSync(project);
  const safeProjectId = sanitizeFirestoreId(normalized.id, 'project');
  const path = `projects/${safeProjectId}`;
  const ref = doc(db, 'projects', safeProjectId);

  const brandDriveRefs = driveMeta.brandDriveRefs ?? {
    logoDriveFileId: normalized.videoState?.analysis?.logoDriveFileId,
    audioDriveFileId: normalized.videoState?.audioTrack?.audioDriveFileId,
  };

  const serialized = serializeCloudProjectForFirestore(
    { ...normalized, id: safeProjectId },
    uid,
    {
      ...driveMeta,
      brandDriveRefs,
    }
  );

  // Step 1: Check existing document ownership & cross-device conflict before creating or updating
  let exists = false;
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const existingData = snap.data() as Partial<CloudProjectDoc> | undefined;
      if (existingData?.ownerId && existingData.ownerId !== uid) {
        throw new CloudSyncStageError(
          'ownership',
          'Firestore Project Ownership',
          'Cannot overwrite this cloud project because it belongs to another Google account.'
        );
      }
      if (
        options?.checkConflict &&
        !options?.forceOverwrite &&
        detectCrossDeviceConflict({
          localUpdatedAt: normalized.updatedAt,
          lastSyncedClientUpdatedAt: normalized.cloudSync?.lastSyncedClientUpdatedAt,
          remoteClientUpdatedAt: existingData?.clientUpdatedAt,
        })
      ) {
        throw new CloudSyncConflictError({
          projectId: safeProjectId,
          localUpdatedAt: normalized.updatedAt,
          remoteUpdatedAt: existingData?.clientUpdatedAt || Date.now(),
          lastSyncedClientUpdatedAt: normalized.cloudSync?.lastSyncedClientUpdatedAt,
        });
      }
      exists = true;
    }
  } catch (error) {
    if (error instanceof CloudSyncStageError) throw error;
    handleFirestoreError(error, OperationType.GET, path);
  }

  // Step 2: Pre-flight schema validation + create or update with exact serverTimestamp()
  if (!exists) {
    const report = validateCloudProjectPayload(
      serialized as unknown as Record<string, unknown>,
      {
        projectId: safeProjectId,
        authUid: uid,
        operation: 'create',
        hasCreatedAtServerTimestamp: true,
        hasUpdatedAtServerTimestamp: true,
      }
    );
    if (!report.ok) {
      logDevValidationDiagnostics(report);
      throw new CloudSyncStageError(
        'validation',
        'Firestore Project Create Validation',
        `Project payload failed validation (${report.issues.map((i) => `${i.field}: ${i.message}`).join('; ')}).`
      );
    }
    try {
      await setDoc(ref, {
        ...serialized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { operation: 'create', projectId: safeProjectId };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  } else {
    const updatePatch = buildCloudProjectUpdatePatch(serialized);
    const report = validateCloudProjectPayload(updatePatch, {
      projectId: safeProjectId,
      authUid: uid,
      operation: 'update',
      hasUpdatedAtServerTimestamp: true,
    });
    if (!report.ok) {
      logDevValidationDiagnostics(report);
      throw new CloudSyncStageError(
        'validation',
        'Firestore Project Update Validation',
        `Project update failed validation (${report.issues.map((i) => `${i.field}: ${i.message}`).join('; ')}).`
      );
    }
    try {
      await updateDoc(ref, {
        ...updatePatch,
        updatedAt: serverTimestamp(),
      });
      return { operation: 'update', projectId: safeProjectId };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
}

export async function upsertCloudProjectAsset(
  projectId: string,
  asset: Omit<CloudProjectAssetDoc, 'ownerId' | 'projectId' | 'createdAt' | 'updatedAt'>
): Promise<CloudProjectAssetDoc> {
  const uid = await requireVerifiedUid();
  const safeProjectId = sanitizeFirestoreId(projectId, 'project');
  const safeAssetId = sanitizeFirestoreId(asset.id, 'asset');
  const path = `projects/${safeProjectId}/assets/${safeAssetId}`;
  const ref = doc(db, 'projects', safeProjectId, 'assets', safeAssetId);

  const serialized = serializeCloudAssetForFirestore({
    ...asset,
    id: safeAssetId,
    projectId: safeProjectId,
    ownerId: uid,
  });

  let exists = false;
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const existingData = snap.data() as Partial<CloudProjectAssetDoc> | undefined;
      if (existingData?.ownerId && existingData.ownerId !== uid) {
        throw new CloudSyncStageError(
          'ownership',
          'Firestore Asset Ownership',
          'Cannot overwrite cloud asset metadata belonging to another account.'
        );
      }
      exists = true;
    }
  } catch (error) {
    if (error instanceof CloudSyncStageError) throw error;
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!exists) {
    const report = validateCloudAssetPayload(
      serialized as unknown as Record<string, unknown>,
      {
        projectId: safeProjectId,
        assetId: safeAssetId,
        authUid: uid,
        operation: 'create',
        hasCreatedAtServerTimestamp: true,
        hasUpdatedAtServerTimestamp: true,
      }
    );
    if (!report.ok) {
      logDevValidationDiagnostics(report);
      throw new CloudSyncStageError(
        'validation',
        'Firestore Asset Create Validation',
        `Asset metadata failed validation (${report.issues.map((i) => `${i.field}: ${i.message}`).join('; ')}).`
      );
    }
    try {
      await setDoc(ref, {
        ...serialized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  } else {
    const updatePatch = buildCloudAssetUpdatePatch(serialized);
    const report = validateCloudAssetPayload(updatePatch, {
      projectId: safeProjectId,
      assetId: safeAssetId,
      authUid: uid,
      operation: 'update',
      hasUpdatedAtServerTimestamp: true,
    });
    if (!report.ok) {
      logDevValidationDiagnostics(report);
      throw new CloudSyncStageError(
        'validation',
        'Firestore Asset Update Validation',
        `Asset update failed validation (${report.issues.map((i) => `${i.field}: ${i.message}`).join('; ')}).`
      );
    }
    try {
      await updateDoc(ref, {
        ...updatePatch,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  return serialized as unknown as CloudProjectAssetDoc;
}

export async function listCloudProjects(uid: string): Promise<CloudProjectDoc[]> {
  const path = 'projects';
  try {
    const q = query(collection(db, 'projects'), where('ownerId', '==', uid));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as CloudProjectDoc);
    items.sort((a, b) => (b.clientUpdatedAt || 0) - (a.clientUpdatedAt || 0));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listCloudProjectAssets(
  uid: string,
  projectId: string
): Promise<CloudProjectAssetDoc[]> {
  const safeProjectId = sanitizeFirestoreId(projectId, 'project');
  const path = `projects/${safeProjectId}/assets`;
  try {
    const q = query(
      collection(db, 'projects', safeProjectId, 'assets'),
      where('ownerId', '==', uid)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as CloudProjectAssetDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface ScreenshotUploadTask {
  assetId: string;
  device: DeviceKind;
  variant: 'active' | 'viewport' | 'fullPage';
  fileName: string;
  dataUrl: string;
  width: number;
  height: number;
  category: 'screenshot' | 'screenshot-segment';
  partNumber?: number;
  totalParts?: number;
  offsetY?: number;
  existingDriveFileId?: string;
}

export interface BrandAssetUploadTask {
  assetId: string;
  fileName: string;
  dataUrl: string;
  category: 'brand-logo' | 'brand-asset' | 'audio';
  mimeType: string;
  existingDriveFileId?: string;
}

export function collectProjectScreenshotTasks(project: MockupProject): ScreenshotUploadTask[] {
  const tasks: ScreenshotUploadTask[] = [];
  const collectMap = (
    map: Partial<Record<DeviceKind, ScreenshotAsset>> | undefined,
    variant: 'active' | 'viewport' | 'fullPage'
  ) => {
    if (!map) return;
    for (const device of DEVICE_KINDS) {
      const asset = map[device];
      if (!asset) continue;
      if (Array.isArray(asset.segments) && asset.segments.length > 1) {
        asset.segments.forEach((seg, idx) => {
          if (!seg?.dataUrl) return;
          const partNum = seg.partNumber || idx + 1;
          tasks.push({
            assetId: sanitizeFirestoreId(`shot_${variant}_${device}_p${partNum}`),
            device,
            variant,
            fileName: `screenshot-${device}-${variant}-part-${partNum}.png`,
            dataUrl: seg.dataUrl,
            width: seg.width || asset.width,
            height: seg.height || asset.height,
            category: 'screenshot-segment',
            partNumber: partNum,
            totalParts: seg.totalParts || asset.segments!.length,
            offsetY: seg.offsetY || 0,
            existingDriveFileId: seg.driveFileId,
          });
        });
      } else if (asset.dataUrl) {
        tasks.push({
          assetId: sanitizeFirestoreId(`shot_${variant}_${device}`),
          device,
          variant,
          fileName: `screenshot-${device}-${variant}.png`,
          dataUrl: asset.dataUrl,
          width: asset.width,
          height: asset.height,
          category: 'screenshot',
          existingDriveFileId: asset.driveFileId,
        });
      }
    }
  };

  collectMap(project.screenshots, 'active');
  collectMap(project.viewportScreenshots, 'viewport');
  collectMap(project.fullPageScreenshots, 'fullPage');
  return tasks;
}

/**
 * Collapses duplicate screenshots across `active` / `viewport` / `fullPage` maps that share
 * identical `dataUrl` bytes so Google Drive only uploads each unique image ONCE while still
 * recording Firestore asset references for every variant slot.
 */
export function deduplicateScreenshotTasksByContent(tasks: ScreenshotUploadTask[]): Array<{
  primary: ScreenshotUploadTask;
  aliases: ScreenshotUploadTask[];
}> {
  const groups = new Map<string, { primary: ScreenshotUploadTask; aliases: ScreenshotUploadTask[] }>();
  for (const task of tasks) {
    const existing = groups.get(task.dataUrl);
    if (existing) {
      existing.aliases.push(task);
    } else {
      groups.set(task.dataUrl, { primary: task, aliases: [] });
    }
  }
  return Array.from(groups.values());
}

function extensionFromMime(mimeType: string, fallback: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('png')) return 'png';
  if (lower.includes('jpeg') || lower.includes('jpg')) return 'jpg';
  if (lower.includes('webp')) return 'webp';
  if (lower.includes('svg')) return 'svg';
  if (lower.includes('mpeg') || lower.includes('mp3')) return 'mp3';
  if (lower.includes('wav')) return 'wav';
  if (lower.includes('ogg')) return 'ogg';
  return fallback;
}

export function collectProjectBrandAssetTasks(project: MockupProject): BrandAssetUploadTask[] {
  const tasks: BrandAssetUploadTask[] = [];
  const logoUrl = project.videoState?.analysis?.logoImageUrl;
  if (typeof logoUrl === 'string' && logoUrl.startsWith('data:')) {
    const mimeMatch = logoUrl.match(/^data:([^;]+)/i);
    const mimeType = mimeMatch?.[1] || 'image/png';
    tasks.push({
      assetId: 'brand_logo',
      fileName: `brand-logo.${extensionFromMime(mimeType, 'png')}`,
      dataUrl: logoUrl,
      category: 'brand-logo',
      mimeType,
      existingDriveFileId: project.videoState?.analysis?.logoDriveFileId,
    });
  }

  const audioTrack = project.videoState?.audioTrack;
  if (audioTrack?.dataUrl && audioTrack.dataUrl.startsWith('data:')) {
    const mimeMatch = audioTrack.dataUrl.match(/^data:([^;]+)/i);
    const mimeType = mimeMatch?.[1] || 'audio/mpeg';
    tasks.push({
      assetId: 'storyboard_audio',
      fileName: audioTrack.filename || `storyboard-audio.${extensionFromMime(mimeType, 'mp3')}`,
      dataUrl: audioTrack.dataUrl,
      category: 'audio',
      mimeType,
      existingDriveFileId: audioTrack.audioDriveFileId,
    });
  }

  return tasks;
}

/**
 * Returns true if the project has screenshots, segments, or inline brand/audio binaries
 * that do not yet have a Google Drive file ID or have not been synced to a Drive folder yet.
 */
export function projectHasUnsyncedMedia(project: MockupProject): boolean {
  if (!project.cloudSync?.driveFolderId) {
    // Has local screenshots or brand data that have never been backed up to Drive
    const hasAnyShot =
      Object.keys(project.screenshots || {}).length > 0 ||
      Object.keys(project.viewportScreenshots || {}).length > 0 ||
      Object.keys(project.fullPageScreenshots || {}).length > 0;
    if (hasAnyShot) return true;
  }

  const checkMap = (map: Partial<Record<DeviceKind, ScreenshotAsset>> | undefined): boolean => {
    if (!map) return false;
    for (const kind of DEVICE_KINDS) {
      const asset = map[kind];
      if (!asset) continue;
      if (Array.isArray(asset.segments) && asset.segments.length > 1) {
        if (asset.segments.some((seg) => (seg.dataUrl || seg.localBlobKey) && !seg.driveFileId)) {
          return true;
        }
      } else if ((asset.dataUrl || asset.localBlobKey) && !asset.driveFileId) {
        return true;
      }
    }
    return false;
  };

  if (checkMap(project.screenshots)) return true;
  if (checkMap(project.viewportScreenshots)) return true;
  if (checkMap(project.fullPageScreenshots)) return true;

  const analysis = project.videoState?.analysis;
  if (
    analysis &&
    (analysis.logoImageUrl?.startsWith('data:') || analysis.logoBlobKey) &&
    !analysis.logoDriveFileId
  ) {
    return true;
  }
  const audio = project.videoState?.audioTrack;
  if (audio && (audio.dataUrl?.startsWith('data:') || audio.audioBlobKey) && !audio.audioDriveFileId) {
    return true;
  }

  return false;
}

/**
 * Lightweight metadata-only Firestore sync (layout, background, capture/export settings,
 * storyboard & animation config) for debounced auto-sync when no new binary media needs uploading.
 */
export async function syncProjectMetadataOnly(
  project: MockupProject,
  options?: {
    checkConflict?: boolean;
    forceOverwrite?: boolean;
  }
): Promise<MockupProject> {
  const uid = await requireVerifiedUid();
  const normalizedProject = normalizeLegacyProjectForCloudSync(project);

  await upsertCloudProjectMetadata(
    normalizedProject,
    {
      driveFolderId: normalizedProject.cloudSync?.driveFolderId,
      driveFolderName: normalizedProject.cloudSync?.driveFolderName,
      backupFileId: normalizedProject.cloudSync?.backupFileId,
      cloudVideoStorageEnabled: Boolean(normalizedProject.cloudSync?.cloudVideoStorageEnabled),
      brandDriveRefs: {
        logoDriveFileId: normalizedProject.videoState?.analysis?.logoDriveFileId,
        audioDriveFileId: normalizedProject.videoState?.audioTrack?.audioDriveFileId,
      },
    },
    {
      checkConflict: options?.checkConflict ?? true,
      forceOverwrite: options?.forceOverwrite ?? false,
    }
  );

  const syncedAt = Date.now();
  return {
    ...normalizedProject,
    cloudSync: {
      ...(normalizedProject.cloudSync || {}),
      cloudVideoStorageEnabled: Boolean(normalizedProject.cloudSync?.cloudVideoStorageEnabled),
      lastSyncedAt: syncedAt,
      lastSyncedClientUpdatedAt: normalizedProject.updatedAt,
      ownerUid: uid,
      conflictDetectedAt: undefined,
      remoteUpdatedAt: undefined,
      lastSyncError: undefined,
    },
  };
}

/**
 * Full 12-step verified project backup & sync workflow:
 * 1. Verify Firebase authentication (emailVerified).
 * 2. Hydrate any local IndexedDB v3 Blobs so background sync never misses dehydrated screenshots.
 * 3. Verify Google Drive authorization (respecting `allowInteractiveAuth` for background auto-sync).
 * 4. Validate & check ownership + cross-device conflict in Firestore BEFORE uploading to Drive.
 * 5. Create or reuse "Mockup Studio" root & project folder in Google Drive (idempotent).
 * 6. Deduplicate identical active/viewport/fullPage screenshots and upload unique binaries with SHA-256 duplicate detection.
 * 7. Upload inline brand logos & storyboard audio to Drive and link Drive file IDs in Firestore.
 * 8. Save validated asset metadata to Firestore.
 * 9. Upload complete `project-backup.json` manifest to Google Drive.
 * 10. Update Firestore parent project with Drive folder, backup file ID, and brand asset pointers.
 * 11. Verify the saved Firestore parent project record matches owner & Drive folder.
 * 12. Return updated project with verified `lastSyncedAt` & `lastSyncedClientUpdatedAt`.
 */
export async function syncProjectToCloud(
  project: MockupProject,
  options?: {
    accessToken?: string;
    allowInteractiveAuth?: boolean;
    checkConflict?: boolean;
    forceOverwrite?: boolean;
    onProgress?: (progress: CloudSyncProgress) => void;
  }
): Promise<CloudProjectSyncSummary> {
  const uid = await requireVerifiedUid();
  const allowInteractiveAuth = options?.allowInteractiveAuth ?? true;

  // Hydrate any locally dehydrated IndexedDB v3 Blobs before syncing
  let workingProject = project;
  if (projectHasUnloadedBlobs(workingProject)) {
    const hydrated = await hydrateProjectMediaFromBlobs(workingProject);
    workingProject = hydrated.project;
  }

  const normalizedProject = normalizeLegacyProjectForCloudSync(workingProject);
  const safeProjectId = sanitizeFirestoreId(normalizedProject.id, 'project');

  return await runWithTokenRefresh(
    async (accessToken) => {
      options?.onProgress?.({
        stage: 'Validating Firestore project ownership & metadata…',
        completedFiles: 0,
        totalFiles: 1,
        percent: 5,
      });

      // Validate, verify ownership, and check cross-device conflicts BEFORE touching Drive
      await upsertCloudProjectMetadata(
        normalizedProject,
        {
          driveFolderId: normalizedProject.cloudSync?.driveFolderId,
          driveFolderName: normalizedProject.cloudSync?.driveFolderName,
          backupFileId: normalizedProject.cloudSync?.backupFileId,
          cloudVideoStorageEnabled: Boolean(normalizedProject.cloudSync?.cloudVideoStorageEnabled),
          brandDriveRefs: {
            logoDriveFileId: normalizedProject.videoState?.analysis?.logoDriveFileId,
            audioDriveFileId: normalizedProject.videoState?.audioTrack?.audioDriveFileId,
          },
        },
        {
          checkConflict: options?.checkConflict ?? false,
          forceOverwrite: options?.forceOverwrite ?? false,
        }
      );

      options?.onProgress?.({
        stage: 'Locating or creating project folder in Google Drive…',
        completedFiles: 0,
        totalFiles: 1,
        percent: 10,
      });

      const userProfile = await getOrCreateUserCloudProfile(uid);
      let rootFolder: { id: string; name: string };
      let projectFolder: { id: string; name: string };
      try {
        rootFolder = await ensureMockupStudioRootFolder(
          accessToken,
          userProfile.driveRootFolderId
        );
        if (userProfile.driveRootFolderId !== rootFolder.id) {
          await updateUserCloudProfile(uid, { driveRootFolderId: rootFolder.id });
        }
        projectFolder = await ensureProjectDriveFolder(
          accessToken,
          rootFolder.id,
          safeProjectId,
          normalizedProject.name,
          normalizedProject.cloudSync?.driveFolderId
        );
      } catch (err) {
        if (err instanceof DriveAuthExpiredError || err instanceof CloudSyncStageError) throw err;
        throw new CloudSyncStageError(
          'drive',
          'Google Drive Folder Setup',
          `Google Drive error: ${err instanceof Error ? err.message : String(err)}`
        );
      }

      const rawShotTasks = collectProjectScreenshotTasks(normalizedProject);
      const dedupedShotGroups = deduplicateScreenshotTasksByContent(rawShotTasks);
      const brandTasks = collectProjectBrandAssetTasks(normalizedProject);

      const totalFiles = dedupedShotGroups.length + brandTasks.length + 1; // unique screenshots + brand assets + project-backup.json
      let completedFiles = 0;
      let uploadedCount = 0;
      let skippedDuplicateCount = 0;
      let brandAssetsSyncedCount = 0;
      const savedAssets: CloudProjectAssetDoc[] = [];

      const nextProject: MockupProject = {
        ...normalizedProject,
        screenshots: { ...normalizedProject.screenshots },
        viewportScreenshots: normalizedProject.viewportScreenshots
          ? { ...normalizedProject.viewportScreenshots }
          : undefined,
        fullPageScreenshots: normalizedProject.fullPageScreenshots
          ? { ...normalizedProject.fullPageScreenshots }
          : undefined,
        videoState: normalizedProject.videoState
          ? {
              ...normalizedProject.videoState,
              analysis: normalizedProject.videoState.analysis
                ? { ...normalizedProject.videoState.analysis }
                : null,
              audioTrack: normalizedProject.videoState.audioTrack
                ? { ...normalizedProject.videoState.audioTrack }
                : null,
            }
          : undefined,
      };

      const applyDriveRefToProjectShot = (
        task: ScreenshotUploadTask,
        driveFileId: string,
        contentHash: string
      ) => {
        const targetMap =
          task.variant === 'viewport'
            ? nextProject.viewportScreenshots
            : task.variant === 'fullPage'
              ? nextProject.fullPageScreenshots
              : nextProject.screenshots;
        const existingShot = targetMap?.[task.device];
        if (!targetMap || !existingShot) return;

        if (task.category === 'screenshot-segment' && Array.isArray(existingShot.segments)) {
          const updatedSegments = existingShot.segments.map((seg, idx) =>
            (seg.partNumber || idx + 1) === task.partNumber
              ? { ...seg, driveFileId, driveContentHash: contentHash }
              : seg
          );
          targetMap[task.device] = {
            ...existingShot,
            segments: updatedSegments,
            driveFileId: task.partNumber === 1 ? driveFileId : existingShot.driveFileId,
            driveContentHash:
              task.partNumber === 1 ? contentHash : existingShot.driveContentHash,
          };
        } else {
          targetMap[task.device] = {
            ...existingShot,
            driveFileId,
            driveContentHash: contentHash,
          };
        }
      };

      // Upload unique original screenshots & link aliases without duplicate Drive uploads
      for (const group of dedupedShotGroups) {
        const { primary, aliases } = group;
        options?.onProgress?.({
          stage: `Syncing ${primary.fileName}…`,
          currentFile: primary.fileName,
          completedFiles,
          totalFiles,
          percent: Math.min(84, Math.round(((completedFiles + 0.2) / totalFiles) * 72) + 12),
        });

        const blob = dataUrlToBlob(primary.dataUrl);
        const mimeType = blob.type || 'image/png';
        let uploadRes: Awaited<ReturnType<typeof uploadFileToDriveSmart>>;
        try {
          uploadRes = await uploadFileToDriveSmart({
            accessToken,
            folderId: projectFolder.id,
            fileName: primary.fileName,
            blob,
            mimeType,
            assetKey: primary.assetId,
            onProgress: (p) => {
              const fractional = (completedFiles + p.percent / 100) / totalFiles;
              options?.onProgress?.({
                stage: `Uploading ${primary.fileName} (${p.percent}%)…`,
                currentFile: primary.fileName,
                completedFiles,
                totalFiles,
                percent: Math.min(86, Math.round(fractional * 72) + 12),
              });
            },
          });
        } catch (err) {
          if (err instanceof DriveAuthExpiredError) throw err;
          throw new CloudSyncStageError(
            'drive',
            `Google Drive Upload (${primary.fileName})`,
            `Google Drive upload failed for ${primary.fileName}: ${err instanceof Error ? err.message : String(err)}`
          );
        }

        if (uploadRes.skippedDuplicate) skippedDuplicateCount += 1;
        else uploadedCount += 1;
        if (aliases.length > 0) skippedDuplicateCount += aliases.length;

        const allTasksForFile = [primary, ...aliases];
        for (const task of allTasksForFile) {
          const assetDoc = await upsertCloudProjectAsset(safeProjectId, {
            id: task.assetId,
            driveFileId: uploadRes.file.id,
            driveFolderId: projectFolder.id,
            name: task === primary ? uploadRes.file.name || task.fileName : task.fileName,
            category: task.category,
            device: task.device,
            variant: task.variant,
            partNumber: task.partNumber,
            totalParts: task.totalParts,
            offsetY: task.offsetY,
            mimeType,
            sizeBytes: uploadRes.sizeBytes,
            contentHash: uploadRes.contentHash,
            width: task.width,
            height: task.height,
            webViewLink: uploadRes.file.webViewLink,
          });
          savedAssets.push(assetDoc);
          applyDriveRefToProjectShot(task, uploadRes.file.id, uploadRes.contentHash);
        }

        await putCachedDriveMedia({
          driveFileId: uploadRes.file.id,
          projectId: safeProjectId,
          mimeType,
          dataUrl: primary.dataUrl,
          sizeBytes: uploadRes.sizeBytes,
          contentHash: uploadRes.contentHash,
          cachedAt: Date.now(),
        });

        completedFiles += 1;
      }

      // Upload inline brand assets (brand logo & custom storyboard audio) to Drive
      let logoDriveFileId = nextProject.videoState?.analysis?.logoDriveFileId;
      let audioDriveFileId = nextProject.videoState?.audioTrack?.audioDriveFileId;

      for (const brandTask of brandTasks) {
        options?.onProgress?.({
          stage: `Syncing brand asset ${brandTask.fileName}…`,
          currentFile: brandTask.fileName,
          completedFiles,
          totalFiles,
          percent: Math.min(90, Math.round(((completedFiles + 0.3) / totalFiles) * 76) + 12),
        });

        const blob = dataUrlToBlob(brandTask.dataUrl);
        let uploadRes: Awaited<ReturnType<typeof uploadFileToDriveSmart>>;
        try {
          uploadRes = await uploadFileToDriveSmart({
            accessToken,
            folderId: projectFolder.id,
            fileName: brandTask.fileName,
            blob,
            mimeType: brandTask.mimeType,
            assetKey: brandTask.assetId,
          });
        } catch (err) {
          if (err instanceof DriveAuthExpiredError) throw err;
          throw new CloudSyncStageError(
            'drive',
            `Google Drive Upload (${brandTask.fileName})`,
            `Brand asset upload failed for ${brandTask.fileName}: ${err instanceof Error ? err.message : String(err)}`
          );
        }

        if (uploadRes.skippedDuplicate) skippedDuplicateCount += 1;
        else uploadedCount += 1;
        brandAssetsSyncedCount += 1;

        const assetDoc = await upsertCloudProjectAsset(safeProjectId, {
          id: brandTask.assetId,
          driveFileId: uploadRes.file.id,
          driveFolderId: projectFolder.id,
          name: uploadRes.file.name || brandTask.fileName,
          category: brandTask.category,
          mimeType: brandTask.mimeType,
          sizeBytes: uploadRes.sizeBytes,
          contentHash: uploadRes.contentHash,
          webViewLink: uploadRes.file.webViewLink,
        });
        savedAssets.push(assetDoc);

        await putCachedDriveMedia({
          driveFileId: uploadRes.file.id,
          projectId: safeProjectId,
          mimeType: brandTask.mimeType,
          dataUrl: brandTask.dataUrl,
          sizeBytes: uploadRes.sizeBytes,
          contentHash: uploadRes.contentHash,
          cachedAt: Date.now(),
        });

        if (brandTask.category === 'brand-logo' && nextProject.videoState?.analysis) {
          logoDriveFileId = uploadRes.file.id;
          nextProject.videoState.analysis.logoDriveFileId = uploadRes.file.id;
        } else if (brandTask.category === 'audio' && nextProject.videoState?.audioTrack) {
          audioDriveFileId = uploadRes.file.id;
          nextProject.videoState.audioTrack.audioDriveFileId = uploadRes.file.id;
        }

        completedFiles += 1;
      }

      const brandDriveRefs = {
        logoDriveFileId,
        audioDriveFileId,
      };

      // Upload complete project backup manifest JSON to Google Drive
      options?.onProgress?.({
        stage: 'Saving complete project backup JSON to Google Drive…',
        currentFile: 'project-backup.json',
        completedFiles,
        totalFiles,
        percent: 92,
      });

      const backupPayload = {
        schemaVersion: PROJECT_SCHEMA_VERSION,
        backedUpAt: new Date().toISOString(),
        project: buildCloudProjectPayload(nextProject, uid, {
          driveFolderId: projectFolder.id,
          driveFolderName: projectFolder.name,
          cloudVideoStorageEnabled: Boolean(nextProject.cloudSync?.cloudVideoStorageEnabled),
          brandDriveRefs,
        }),
        assets: savedAssets,
      };
      const backupBlob = new Blob([JSON.stringify(backupPayload, null, 2)], {
        type: 'application/json',
      });

      let backupUpload: Awaited<ReturnType<typeof uploadFileToDriveSmart>>;
      try {
        backupUpload = await uploadFileToDriveSmart({
          accessToken,
          folderId: projectFolder.id,
          fileName: 'project-backup.json',
          blob: backupBlob,
          mimeType: 'application/json',
          assetKey: 'project_backup_manifest',
        });
      } catch (err) {
        if (err instanceof DriveAuthExpiredError) throw err;
        throw new CloudSyncStageError(
          'drive',
          'Google Drive Backup Manifest Upload',
          `Google Drive backup manifest upload failed: ${err instanceof Error ? err.message : String(err)}`
        );
      }

      if (backupUpload.skippedDuplicate) skippedDuplicateCount += 1;
      else uploadedCount += 1;

      const backupAssetDoc = await upsertCloudProjectAsset(safeProjectId, {
        id: 'project_backup_manifest',
        driveFileId: backupUpload.file.id,
        driveFolderId: projectFolder.id,
        name: 'project-backup.json',
        category: 'backup',
        mimeType: 'application/json',
        sizeBytes: backupUpload.sizeBytes,
        contentHash: backupUpload.contentHash,
        webViewLink: backupUpload.file.webViewLink,
      });
      savedAssets.push(backupAssetDoc);

      await upsertCloudProjectMetadata(
        nextProject,
        {
          driveFolderId: projectFolder.id,
          driveFolderName: projectFolder.name,
          backupFileId: backupUpload.file.id,
          cloudVideoStorageEnabled: Boolean(nextProject.cloudSync?.cloudVideoStorageEnabled),
          brandDriveRefs,
        },
        { checkConflict: false, forceOverwrite: true }
      );

      // Verify saved Firestore project record before marking synchronization complete
      options?.onProgress?.({
        stage: 'Verifying saved cloud metadata in Firestore…',
        completedFiles: totalFiles,
        totalFiles,
        percent: 97,
      });

      const verifyPath = `projects/${safeProjectId}`;
      try {
        const verifiedSnap = await getDoc(doc(db, 'projects', safeProjectId));
        if (!verifiedSnap.exists()) {
          throw new CloudSyncStageError(
            'firestore',
            'Firestore Post-Sync Verification',
            'Project metadata could not be verified in Firestore after sync.'
          );
        }
        const verifiedData = verifiedSnap.data() as Partial<CloudProjectDoc>;
        if (verifiedData.ownerId !== uid || verifiedData.driveFolderId !== projectFolder.id) {
          throw new CloudSyncStageError(
            'firestore',
            'Firestore Post-Sync Verification',
            'Saved Firestore project record does not match the synced Google Drive folder or owner.'
          );
        }
      } catch (err) {
        if (err instanceof CloudSyncStageError) throw err;
        handleFirestoreError(err, OperationType.GET, verifyPath);
      }

      const syncedAt = Date.now();
      nextProject.cloudSync = {
        driveFolderId: projectFolder.id,
        driveFolderName: projectFolder.name,
        backupFileId: backupUpload.file.id,
        cloudVideoStorageEnabled: Boolean(nextProject.cloudSync?.cloudVideoStorageEnabled),
        lastSyncedAt: syncedAt,
        lastSyncedClientUpdatedAt: nextProject.updatedAt,
        ownerUid: uid,
        conflictDetectedAt: undefined,
        remoteUpdatedAt: undefined,
        lastSyncError: undefined,
        storageMigratedV3: nextProject.cloudSync?.storageMigratedV3,
      };

      options?.onProgress?.({
        stage: 'Cloud sync complete & verified',
        completedFiles: totalFiles,
        totalFiles,
        percent: 100,
      });

      return {
        project: nextProject,
        rootFolderId: rootFolder.id,
        projectFolderId: projectFolder.id,
        projectFolderName: projectFolder.name,
        uploadedCount,
        skippedDuplicateCount,
        brandAssetsSyncedCount,
        assets: savedAssets,
      };
    },
    options?.accessToken,
    allowInteractiveAuth
  );
}

/**
 * Uploads an exported mockup image, PDF, ZIP archive, or rendered Remotion MP4/WebM video
 * into the project's Google Drive folder (using resumable uploads for videos/large files)
 * and registers the Drive file ID in Cloud Firestore.
 */
export async function uploadProjectArtifactToDrive(params: {
  project: MockupProject;
  blob: Blob;
  fileName: string;
  mimeType: string;
  category: 'mockup' | 'video' | 'pdf' | 'zip';
  width?: number;
  height?: number;
  accessToken?: string;
  allowInteractiveAuth?: boolean;
  signal?: AbortSignal;
  onProgress?: (percent: number, stage: string) => void;
}): Promise<{
  asset: CloudProjectAssetDoc;
  skippedDuplicate: boolean;
  projectFolderId: string;
  projectFolderName: string;
}> {
  const {
    project,
    blob,
    fileName,
    mimeType,
    category,
    width,
    height,
    signal,
    onProgress,
    allowInteractiveAuth = true,
  } = params;
  const uid = await requireVerifiedUid();
  const normalized = normalizeLegacyProjectForCloudSync(project);
  const safeProjectId = sanitizeFirestoreId(normalized.id, 'project');

  return await runWithTokenRefresh(
    async (accessToken) => {
      onProgress?.(5, 'Verifying Firestore project ownership & folder…');
      await upsertCloudProjectMetadata(normalized, {
        driveFolderId: normalized.cloudSync?.driveFolderId,
        driveFolderName: normalized.cloudSync?.driveFolderName,
        backupFileId: normalized.cloudSync?.backupFileId,
        cloudVideoStorageEnabled: Boolean(normalized.cloudSync?.cloudVideoStorageEnabled),
      });

      const profile = await getOrCreateUserCloudProfile(uid);
      const rootFolder = await ensureMockupStudioRootFolder(accessToken, profile.driveRootFolderId);
      if (profile.driveRootFolderId !== rootFolder.id) {
        await updateUserCloudProfile(uid, { driveRootFolderId: rootFolder.id });
      }
      const projectFolder = await ensureProjectDriveFolder(
        accessToken,
        rootFolder.id,
        safeProjectId,
        normalized.name,
        normalized.cloudSync?.driveFolderId
      );

      await upsertCloudProjectMetadata(normalized, {
        driveFolderId: projectFolder.id,
        driveFolderName: projectFolder.name,
        backupFileId: normalized.cloudSync?.backupFileId,
        cloudVideoStorageEnabled: Boolean(normalized.cloudSync?.cloudVideoStorageEnabled),
      });

      const assetKey = sanitizeFirestoreId(`${category}_${fileName.replace(/\.[^.]+$/, '')}`);
      const uploadRes = await uploadFileToDriveSmart({
        accessToken,
        folderId: projectFolder.id,
        fileName,
        blob,
        mimeType,
        assetKey,
        forceResumable: category === 'video' || category === 'zip' || category === 'pdf',
        signal,
        onProgress: (p) => {
          onProgress?.(
            Math.max(8, Math.min(96, p.percent)),
            p.percent >= 100
              ? 'Finalizing metadata in Firestore…'
              : `Uploading ${fileName} (${p.percent}%)…`
          );
        },
      });

      const assetDoc = await upsertCloudProjectAsset(safeProjectId, {
        id: assetKey,
        driveFileId: uploadRes.file.id,
        driveFolderId: projectFolder.id,
        name: uploadRes.file.name || fileName,
        category,
        mimeType,
        sizeBytes: uploadRes.sizeBytes,
        contentHash: uploadRes.contentHash,
        width,
        height,
        webViewLink: uploadRes.file.webViewLink,
      });

      onProgress?.(
        100,
        uploadRes.skippedDuplicate
          ? 'Identical file already exists in Google Drive (duplicate skipped).'
          : 'Uploaded to Google Drive & linked in Firestore.'
      );

      return {
        asset: assetDoc,
        skippedDuplicate: uploadRes.skippedDuplicate,
        projectFolderId: projectFolder.id,
        projectFolderName: projectFolder.name,
      };
    },
    params.accessToken,
    allowInteractiveAuth
  );
}

export interface RestoreCloudProjectDeps {
  readCache?: typeof getCachedDriveMedia;
  writeCache?: typeof putCachedDriveMedia;
  downloadBlob?: (driveFileId: string) => Promise<Blob>;
  saveVideoRecord?: typeof saveVideoLibraryRecord;
}

/**
 * Pure, testable cloud restoration builder that reconstructs screenshots, multi-segment slices,
 * brand logo/audio, and cloud video library records from a Firestore project doc + asset docs,
 * detecting and reporting missing Google Drive files cleanly without aborting the entire restore.
 */
export async function reconstructCloudProjectFromDocs(params: {
  cloudDoc: CloudProjectDoc;
  assets: CloudProjectAssetDoc[];
  deps: {
    readCache: (driveFileId: string) => Promise<{ dataUrl: string } | null>;
    writeCache: typeof putCachedDriveMedia;
    downloadBlob: (driveFileId: string) => Promise<Blob>;
    saveVideoRecord?: typeof saveVideoLibraryRecord;
  };
  onProgress?: (progress: CloudSyncProgress) => void;
}): Promise<RestoreCloudProjectResult> {
  const { cloudDoc, assets, deps, onProgress } = params;
  const safeProjectId = sanitizeFirestoreId(cloudDoc.id, 'project');

  const screenshotAssets = assets.filter(
    (a) => a.category === 'screenshot' || a.category === 'screenshot-segment'
  );
  const brandAssets = assets.filter(
    (a) => a.category === 'brand-logo' || a.category === 'brand-asset' || a.category === 'audio'
  );
  const videoAssets = assets.filter((a) => a.category === 'video');

  const restoredActive: Partial<Record<DeviceKind, ScreenshotAsset>> = {};
  const restoredViewport: Partial<Record<DeviceKind, ScreenshotAsset>> = {};
  const restoredFullPage: Partial<Record<DeviceKind, ScreenshotAsset>> = {};
  const missingAssets: MissingCloudAssetReport[] = [];

  // Deduplicate downloads within a single restore pass when active/viewport share one Drive file ID
  const downloadedInPass = new Map<string, string>();

  const resolveMediaDataUrl = async (asset: CloudProjectAssetDoc): Promise<string | null> => {
    const memo = downloadedInPass.get(asset.driveFileId);
    if (memo) return memo;

    const cached = await deps.readCache(asset.driveFileId);
    if (cached?.dataUrl) {
      downloadedInPass.set(asset.driveFileId, cached.dataUrl);
      return cached.dataUrl;
    }

    try {
      const blob = await deps.downloadBlob(asset.driveFileId);
      const dataUrl = await blobToDataUrl(blob);
      await deps.writeCache({
        driveFileId: asset.driveFileId,
        projectId: safeProjectId,
        mimeType: asset.mimeType || blob.type || 'image/png',
        dataUrl,
        sizeBytes: blob.size || asset.sizeBytes,
        contentHash: asset.contentHash,
        cachedAt: Date.now(),
      });
      downloadedInPass.set(asset.driveFileId, dataUrl);
      return dataUrl;
    } catch (err) {
      missingAssets.push({
        assetId: asset.id,
        name: asset.name,
        category: asset.category,
        driveFileId: asset.driveFileId,
        reason:
          err instanceof Error
            ? err.message
            : 'File could not be retrieved from Google Drive (possibly deleted or moved).',
      });
      return null;
    }
  };

  // Group screenshot assets by variant + device
  const grouped = new Map<string, CloudProjectAssetDoc[]>();
  for (const item of screenshotAssets) {
    if (!item.device) continue;
    const variant = item.variant || 'active';
    const key = `${variant}:${item.device}`;
    const list = grouped.get(key) || [];
    list.push(item);
    grouped.set(key, list);
  }

  const totalFiles = screenshotAssets.length + brandAssets.length;
  let completedFiles = 0;
  let restoredScreenshotCount = 0;
  let restoredBrandAssetCount = 0;

  for (const [key, list] of grouped.entries()) {
    const [variant, device] = key.split(':') as ['active' | 'viewport' | 'fullPage', DeviceKind];
    list.sort((a, b) => (a.partNumber || 1) - (b.partNumber || 1));

    const segments: ScreenshotSegment[] = [];
    for (const item of list) {
      onProgress?.({
        stage: `Restoring ${item.name}…`,
        currentFile: item.name,
        completedFiles,
        totalFiles: Math.max(1, totalFiles),
        percent: totalFiles > 0 ? Math.round((completedFiles / totalFiles) * 90) : 90,
      });

      const dataUrl = await resolveMediaDataUrl(item);
      completedFiles += 1;
      if (!dataUrl) continue;

      segments.push({
        partNumber: item.partNumber || 1,
        totalParts: item.totalParts || list.length,
        dataUrl,
        width: item.width || 1920,
        height: item.height || 1080,
        offsetY: item.offsetY || 0,
        driveFileId: item.driveFileId,
        driveContentHash: item.contentHash,
      });
    }

    const first = segments[0];
    if (!first) continue;
    restoredScreenshotCount += 1;
    const built: ScreenshotAsset = {
      device,
      dataUrl: first.dataUrl,
      segments: segments.length > 1 ? segments : undefined,
      source: 'captured',
      websiteUrl: cloudDoc.websiteUrl,
      width: first.width,
      height: segments.reduce((sum, s) => sum + s.height, 0),
      capturedAt: cloudDoc.clientUpdatedAt || Date.now(),
      isFullPage: variant === 'fullPage' || segments.length > 1,
      driveFileId: first.driveFileId,
      driveContentHash: first.driveContentHash,
    };

    if (variant === 'viewport') restoredViewport[device] = built;
    else if (variant === 'fullPage') restoredFullPage[device] = built;
    else restoredActive[device] = built;
  }

  for (const device of DEVICE_KINDS) {
    if (!restoredActive[device]) {
      restoredActive[device] = restoredViewport[device] || restoredFullPage[device];
    }
  }

  // Restore brand assets (brand-logo & audio) back into videoStoryboard
  const nextVideoState = cloudDoc.videoStoryboard
    ? JSON.parse(JSON.stringify(cloudDoc.videoStoryboard))
    : undefined;

  for (const brandAsset of brandAssets) {
    onProgress?.({
      stage: `Restoring brand asset ${brandAsset.name}…`,
      currentFile: brandAsset.name,
      completedFiles,
      totalFiles: Math.max(1, totalFiles),
      percent: totalFiles > 0 ? Math.round((completedFiles / totalFiles) * 95) : 95,
    });

    const dataUrl = await resolveMediaDataUrl(brandAsset);
    completedFiles += 1;
    if (!dataUrl) continue;
    restoredBrandAssetCount += 1;

    if (brandAsset.category === 'brand-logo' && nextVideoState?.analysis) {
      nextVideoState.analysis.logoImageUrl = dataUrl;
      nextVideoState.analysis.logoDriveFileId = brandAsset.driveFileId;
    } else if (brandAsset.category === 'audio' && nextVideoState) {
      nextVideoState.audioTrack = {
        ...(nextVideoState.audioTrack || {
          audioId: brandAsset.id,
          filename: brandAsset.name,
          sizeBytes: brandAsset.sizeBytes,
          volume: 0.8,
        }),
        dataUrl,
        audioDriveFileId: brandAsset.driveFileId,
      };
    }
  }

  // Register any cloud-backed videos into local Video Library for preview/download
  let restoredVideoCount = 0;
  if (deps.saveVideoRecord && videoAssets.length > 0) {
    for (const vid of videoAssets) {
      const record: GeneratedVideoRecord = {
        id: `drive-${vid.driveFileId}`,
        projectId: cloudDoc.id,
        projectName: cloudDoc.name,
        filename: vid.name,
        format: vid.mimeType?.includes('webm') ? 'webm' : 'mp4',
        codec: vid.mimeType?.includes('webm') ? 'vp9' : 'h264',
        mimeType: vid.mimeType || 'video/mp4',
        width: vid.width || 1920,
        height: vid.height || 1080,
        fps: 30,
        durationSec: 0,
        sizeBytes: vid.sizeBytes || 0,
        createdAt: cloudDoc.clientUpdatedAt || Date.now(),
        driveFileId: vid.driveFileId,
        driveFolderId: vid.driveFolderId,
        webViewLink: vid.webViewLink,
        contentHash: vid.contentHash,
        backupStatus: 'cloud-only',
      };
      await deps.saveVideoRecord(record);
      restoredVideoCount += 1;
    }
  }

  const clientUpdatedAt = cloudDoc.clientUpdatedAt || Date.now();
  const normalized = normalizeHydratedProject({
    id: cloudDoc.id,
    name: cloudDoc.name,
    websiteUrl: cloudDoc.websiteUrl,
    templateId: cloudDoc.templateId,
    devices: cloudDoc.devices,
    screenshots: restoredActive,
    viewportScreenshots: Object.keys(restoredViewport).length > 0 ? restoredViewport : undefined,
    fullPageScreenshots: Object.keys(restoredFullPage).length > 0 ? restoredFullPage : undefined,
    background: cloudDoc.background,
    captureSettings: cloudDoc.captureSettings,
    exportSettings: cloudDoc.exportSettings,
    videoState: nextVideoState,
    cloudSync: {
      driveFolderId: cloudDoc.driveFolderId,
      driveFolderName: cloudDoc.driveFolderName,
      backupFileId: cloudDoc.backupFileId,
      cloudVideoStorageEnabled: cloudDoc.cloudVideoStorageEnabled,
      lastSyncedAt: Date.now(),
      lastSyncedClientUpdatedAt: clientUpdatedAt,
      ownerUid: cloudDoc.ownerId,
    },
    updatedAt: clientUpdatedAt,
    createdAt: clientUpdatedAt,
  });

  if (!normalized) {
    throw new Error('Restored project payload could not be normalized.');
  }

  onProgress?.({
    stage:
      missingAssets.length > 0
        ? `Project restored with ${missingAssets.length} missing Drive file${missingAssets.length === 1 ? '' : 's'}`
        : 'Project restored into local workspace',
    completedFiles: totalFiles,
    totalFiles: Math.max(1, totalFiles),
    percent: 100,
  });

  return {
    project: normalized,
    missingAssets,
    restoredScreenshotCount,
    restoredBrandAssetCount,
    restoredVideoCount,
  };
}

/**
 * Restores a cloud project from Firestore + Google Drive and returns both the hydrated project
 * and a detailed missing-asset report if any referenced Drive files could not be retrieved.
 */
export async function restoreProjectFromCloudWithReport(
  projectId: string,
  options?: {
    accessToken?: string;
    onProgress?: (progress: CloudSyncProgress) => void;
  }
): Promise<RestoreCloudProjectResult> {
  const uid = await requireVerifiedUid();
  const safeProjectId = sanitizeFirestoreId(projectId, 'project');
  const projectPath = `projects/${safeProjectId}`;

  let cloudDoc: CloudProjectDoc | null = null;
  try {
    const snap = await getDoc(doc(db, 'projects', safeProjectId));
    if (!snap.exists()) {
      throw new Error('Cloud project was not found in Firestore.');
    }
    cloudDoc = snap.data() as CloudProjectDoc;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, projectPath);
  }

  const assets = await listCloudProjectAssets(uid, safeProjectId);

  return await reconstructCloudProjectFromDocs({
    cloudDoc,
    assets,
    onProgress: options?.onProgress,
    deps: {
      readCache: getCachedDriveMedia,
      writeCache: putCachedDriveMedia,
      saveVideoRecord: saveVideoLibraryRecord,
      downloadBlob: async (driveFileId: string) =>
        await runWithTokenRefresh(
          async (token) => await downloadDriveFileBlob(token, driveFileId),
          options?.accessToken,
          true
        ),
    },
  });
}

/**
 * Backward-compatible wrapper returning only the restored MockupProject.
 */
export async function restoreProjectFromCloud(
  projectId: string,
  options?: {
    accessToken?: string;
    onProgress?: (progress: CloudSyncProgress) => void;
  }
): Promise<MockupProject> {
  const result = await restoreProjectFromCloudWithReport(projectId, options);
  return result.project;
}

/**
 * Downloads a cloud-backed generated video from Google Drive into a local Blob (and caches it
 * in the IndexedDB Video Library when within the local size cap) for inline playback or download.
 */
export async function restoreVideoFromDriveToBlob(
  record: GeneratedVideoRecord,
  accessToken?: string
): Promise<{ blob: Blob; updatedRecord: GeneratedVideoRecord }> {
  if (!record.driveFileId) {
    throw new Error('This video does not have a Google Drive file ID.');
  }
  const blob = await runWithTokenRefresh(
    async (token) => await downloadDriveFileBlob(token, record.driveFileId!),
    accessToken,
    true
  );
  const updatedRecord = await saveVideoLibraryRecord(
    {
      ...record,
      sizeBytes: blob.size || record.sizeBytes,
      backupStatus: 'synced',
    },
    blob
  );
  return { blob, updatedRecord };
}

/**
 * Deletes an asset from Google Drive and removes its Firestore registry record.
 * Callers MUST present an explicit user confirmation dialog before invoking this function.
 */
export async function deleteCloudAssetFromDriveAndFirestore(
  projectId: string,
  asset: CloudProjectAssetDoc,
  accessToken?: string
): Promise<void> {
  const safeProjectId = sanitizeFirestoreId(projectId, 'project');
  const safeAssetId = sanitizeFirestoreId(asset.id, 'asset');
  await runWithTokenRefresh(async (token) => {
    try {
      await deleteDriveFile(token, asset.driveFileId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!/404|not found/i.test(msg)) {
        throw err;
      }
    }
  }, accessToken);

  const assetPath = `projects/${safeProjectId}/assets/${safeAssetId}`;
  try {
    await deleteDoc(doc(db, 'projects', safeProjectId, 'assets', safeAssetId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, assetPath);
  }
}

/**
 * Downloads a Google Drive file and triggers a browser file download.
 */
export async function downloadCloudAssetToBrowser(
  asset: CloudProjectAssetDoc,
  accessToken?: string
): Promise<void> {
  const blob = await runWithTokenRefresh(
    async (token) => await downloadDriveFileBlob(token, asset.driveFileId),
    accessToken
  );
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = asset.name || `drive-asset-${asset.id}`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export interface RemotionAssetHydrationDeps {
  readLocalBlob?: (blobKey: string) => Promise<{ blob: Blob; mimeType?: string } | null>;
  readCache?: (driveFileId: string) => Promise<{ dataUrl: string } | null>;
  writeCache?: (entry: {
    driveFileId: string;
    projectId: string;
    mimeType: string;
    dataUrl: string;
    sizeBytes: number;
    cachedAt: number;
  }) => Promise<boolean>;
  fetchFromDrive?: (
    driveFileId: string
  ) => Promise<{ dataUrl: string; mimeType: string; sizeBytes: number }>;
}

/**
 * Remotion pre-render asset hydration:
 * 1. Hydrates any locally dehydrated IndexedDB v3 `mediaBlobs` first (zero network traffic).
 * 2. Resolves any remaining Google Drive asset pointers (screenshots, multi-segment slices,
 *    and brand logos) from IndexedDB `mediaCache` first, downloading from Drive once and caching locally.
 * Remotion components therefore NEVER fetch from Google Drive during animation frames.
 */
export async function hydrateProjectScreenshotsForRemotion(
  project: MockupProject,
  deps?: RemotionAssetHydrationDeps
): Promise<{
  project: MockupProject;
  hydratedFromLocalBlobs: number;
  hydratedFromCache: number;
  hydratedFromDrive: number;
}> {
  let workingProject = project;
  let hydratedFromLocalBlobs = 0;

  if (projectHasUnloadedBlobs(workingProject)) {
    const localRes = await hydrateProjectMediaFromBlobs(
      workingProject,
      deps?.readLocalBlob
        ? {
            get: async (blobKey: string) => {
              const found = await deps.readLocalBlob!(blobKey);
              if (!found) return null;
              return {
                blobKey,
                projectId: workingProject.id,
                kind: 'screenshot',
                mimeType: found.mimeType || found.blob.type || 'image/png',
                sizeBytes: found.blob.size,
                blob: found.blob,
                updatedAt: Date.now(),
              };
            },
          }
        : undefined
    );
    workingProject = localRes.project;
    hydratedFromLocalBlobs = localRes.hydratedCount;
  }

  const readCache = deps?.readCache ?? getCachedDriveMedia;
  const writeCache = deps?.writeCache ?? putCachedDriveMedia;
  const fetchFromDrive =
    deps?.fetchFromDrive ??
    (async (driveFileId: string) => {
      return await runWithTokenRefresh(async (token) => {
        const blob = await downloadDriveFileBlob(token, driveFileId);
        const dataUrl = await blobToDataUrl(blob);
        return {
          dataUrl,
          mimeType: blob.type || 'image/png',
          sizeBytes: blob.size,
        };
      });
    });

  let hydratedFromCache = 0;
  let hydratedFromDrive = 0;

  const hydrateDataUrl = async (
    currentDataUrl: string | undefined,
    driveFileId: string | undefined
  ): Promise<string | undefined> => {
    if (currentDataUrl && currentDataUrl.length > 0) return currentDataUrl;
    if (!driveFileId) return currentDataUrl;

    const cached = await readCache(driveFileId);
    if (cached?.dataUrl) {
      hydratedFromCache += 1;
      return cached.dataUrl;
    }

    const downloaded = await fetchFromDrive(driveFileId);
    hydratedFromDrive += 1;
    await writeCache({
      driveFileId,
      projectId: workingProject.id,
      mimeType: downloaded.mimeType,
      dataUrl: downloaded.dataUrl,
      sizeBytes: downloaded.sizeBytes,
      cachedAt: Date.now(),
    });
    return downloaded.dataUrl;
  };

  const hydrateMap = async (
    map: Partial<Record<DeviceKind, ScreenshotAsset>> | undefined
  ): Promise<Partial<Record<DeviceKind, ScreenshotAsset>> | undefined> => {
    if (!map) return map;
    let mutated = false;
    const next: Partial<Record<DeviceKind, ScreenshotAsset>> = { ...map };
    for (const device of DEVICE_KINDS) {
      const asset = map[device];
      if (!asset) continue;
      let assetMutated = false;
      let nextDataUrl = asset.dataUrl;
      if ((!nextDataUrl || nextDataUrl.length === 0) && asset.driveFileId) {
        const resolved = await hydrateDataUrl(nextDataUrl, asset.driveFileId);
        if (resolved && resolved !== nextDataUrl) {
          nextDataUrl = resolved;
          assetMutated = true;
        }
      }
      let nextSegments = asset.segments;
      if (Array.isArray(asset.segments) && asset.segments.length > 0) {
        const updatedSegs: ScreenshotSegment[] = [];
        let segMutated = false;
        for (const seg of asset.segments) {
          if ((!seg.dataUrl || seg.dataUrl.length === 0) && seg.driveFileId) {
            const resolvedSeg = await hydrateDataUrl(seg.dataUrl, seg.driveFileId);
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
        next[device] = {
          ...asset,
          dataUrl: nextDataUrl,
          segments: nextSegments,
        };
        mutated = true;
      }
    }
    return mutated ? next : map;
  };

  const nextScreenshots = (await hydrateMap(workingProject.screenshots)) ?? workingProject.screenshots;
  const nextViewport = await hydrateMap(workingProject.viewportScreenshots);
  const nextFullPage = await hydrateMap(workingProject.fullPageScreenshots);

  let nextVideoState = workingProject.videoState;
  if (
    nextVideoState?.analysis &&
    !nextVideoState.analysis.logoImageUrl &&
    nextVideoState.analysis.logoDriveFileId
  ) {
    const resolvedLogo = await hydrateDataUrl(
      nextVideoState.analysis.logoImageUrl,
      nextVideoState.analysis.logoDriveFileId
    );
    if (resolvedLogo) {
      nextVideoState = {
        ...nextVideoState,
        analysis: {
          ...nextVideoState.analysis,
          logoImageUrl: resolvedLogo,
        },
      };
    }
  }

  const changed =
    nextScreenshots !== workingProject.screenshots ||
    nextViewport !== workingProject.viewportScreenshots ||
    nextFullPage !== workingProject.fullPageScreenshots ||
    nextVideoState !== workingProject.videoState;

  return {
    project: changed
      ? {
          ...workingProject,
          screenshots: nextScreenshots,
          viewportScreenshots: nextViewport,
          fullPageScreenshots: nextFullPage,
          videoState: nextVideoState,
        }
      : workingProject,
    hydratedFromLocalBlobs,
    hydratedFromCache,
    hydratedFromDrive,
  };
}
