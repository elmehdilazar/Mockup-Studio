import assert from 'node:assert/strict';
import test from 'node:test';
import {
  coalesceSyncQueueItem,
  computeNextRetryDelayMs,
  computeProjectSyncStatus,
  PROJECT_SYNC_STATUS_LABELS,
} from './autoSyncEngine';
import {
  collectProjectBrandAssetTasks,
  collectProjectScreenshotTasks,
  deduplicateScreenshotTasksByContent,
  detectCrossDeviceConflict,
  hydrateProjectScreenshotsForRemotion,
  reconstructCloudProjectFromDocs,
  type CloudProjectAssetDoc,
  type CloudProjectDoc,
} from './cloudProjectSync';
import {
  binaryBlobToDataUrl,
  createNewProject,
  dataUrlToBinaryBlob,
  dehydrateProjectToBlobs,
  hydrateProjectMediaFromBlobs,
  normalizeHydratedProject,
  projectHasInlineMedia,
  projectHasUnloadedBlobs,
  type StoredMediaBlobEntry,
} from './projectStorage';
import type { GeneratedVideoRecord, MockupProject, SyncQueueItem } from '../types/mockup';

// Valid tiny PNG bytes (1x1 transparent PNG) + distinct variants for lossless byte-for-byte assertions
const PNG_DESKTOP_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const PNG_SEG2_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mNk+M9QzwAEjDAGACcRAwV9M3pKAAAAAElFTkSuQmCC';
const PNG_MOBILE_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const LOGO_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVQI12NgAAIAAAUAAeImBZsAAAAASUVORK5CYII=';
const AUDIO_DATA_URL = 'data:audio/mpeg;base64,SUQzAwAAAAAAF1RTU0UAAAAPAAADTGF2ZjU4Ljc2LjEwMAAAAAAAAAAAAAAA';

function buildTrnomanLegacyProject(): MockupProject {
  const base = createNewProject('trnoman', 'https://trnoman.example');
  base.id = '8da4f6e3-de0e-416e-b6fe-f04edbbf0be1';
  base.screenshots = {
    desktop: {
      device: 'desktop',
      dataUrl: PNG_DESKTOP_DATA_URL,
      source: 'captured',
      websiteUrl: 'https://trnoman.example',
      width: 1920,
      height: 1080,
      capturedAt: 1730000000000,
    },
    smartphone: {
      device: 'smartphone',
      dataUrl: PNG_MOBILE_DATA_URL,
      source: 'captured',
      websiteUrl: 'https://trnoman.example',
      width: 390,
      height: 844,
      capturedAt: 1730000000000,
    },
  };
  base.viewportScreenshots = {
    // Identical to active desktop screenshot -> should deduplicate!
    desktop: {
      device: 'desktop',
      dataUrl: PNG_DESKTOP_DATA_URL,
      source: 'captured',
      websiteUrl: 'https://trnoman.example',
      width: 1920,
      height: 1080,
      capturedAt: 1730000000000,
    },
  };
  base.fullPageScreenshots = {
    desktop: {
      device: 'desktop',
      dataUrl: PNG_DESKTOP_DATA_URL,
      segments: [
        {
          partNumber: 1,
          totalParts: 2,
          dataUrl: PNG_DESKTOP_DATA_URL,
          width: 1920,
          height: 4000,
          offsetY: 0,
        },
        {
          partNumber: 2,
          totalParts: 2,
          dataUrl: PNG_SEG2_DATA_URL,
          width: 1920,
          height: 2200,
          offsetY: 4000,
        },
      ],
      source: 'captured',
      websiteUrl: 'https://trnoman.example',
      width: 1920,
      height: 6200,
      isFullPage: true,
      capturedAt: 1730000000000,
    },
  };
  base.videoState = {
    stylePreset: 'cinematic-responsive-morph-pro',
    creationMode: 'auto',
    targetDurationSec: 30,
    resolution: '1080p',
    format: 'mp4',
    fps: 60,
    scenes: [
      {
        id: 'scene-1',
        sceneNumber: 1,
        name: 'Hero Reveal',
        component: 'HeroSectionReveal',
        durationSec: 5,
        websiteElements: ['hero'],
        cameraMovement: 'dolly-in',
        easing: 'expo-out',
        animationDescription: 'Hero entrance',
        transition: 'cross-dissolve',
        backgroundStyle: 'dark-studio',
        overlayTitle: 'trnoman',
        overlaySubtitle: 'Showcase',
        sfxCue: 'none',
        renderEngine: 'deterministic',
      },
    ],
    analysis: {
      url: 'https://trnoman.example',
      domain: 'trnoman.example',
      siteName: 'trnoman',
      title: 'trnoman',
      tagline: 'Creative Portfolio',
      logoText: 'trnoman',
      logoImageUrl: LOGO_DATA_URL,
      brandColors: {
        primary: '#2563EB',
        secondary: '#6366F1',
        accent: '#38BDF8',
        background: '#09090B',
        surface: '#121218',
        text: '#F4F4F5',
        swatches: ['#2563EB', '#38BDF8'],
      },
      typography: {
        headingFont: 'Plus Jakarta Sans',
        bodyFont: 'DM Sans',
        heroHeadline: 'trnoman',
        heroSubheadline: 'Creative Portfolio',
      },
      navLinks: ['Work', 'About'],
      ctaButtons: ['Contact'],
      sections: [],
      cardTitles: [],
      galleryImageCount: 2,
      hasFooter: true,
      documentHeight: 6200,
      viewportWidth: 1920,
      visualTone: 'dark-tech',
      recommendedStyle: 'cinematic-responsive-morph-pro',
      extractionQuality: 'full-semantic',
      analyzedAt: 1730000000000,
    },
    audioTrack: {
      audioId: 'aud-1',
      filename: 'trnoman-theme.mp3',
      sizeBytes: 42,
      volume: 0.75,
      dataUrl: AUDIO_DATA_URL,
    },
    sfxEnabled: true,
    storyboardSource: 'deterministic',
    lastRender: null,
  };
  return base;
}

test('IndexedDB v3 migration dehydrates inline Base64 to lossless Blobs, normalizes safely, and hydrates byte-for-byte', async () => {
  const original = buildTrnomanLegacyProject();
  const blobStore = new Map<string, StoredMediaBlobEntry>();

  const deps = {
    put: async (entry: StoredMediaBlobEntry) => {
      blobStore.set(entry.blobKey, entry);
      return true;
    },
    get: async (blobKey: string) => blobStore.get(blobKey) ?? null,
  };

  assert.equal(projectHasInlineMedia(original), true);
  const dehydrateRes = await dehydrateProjectToBlobs(original, deps);
  assert.equal(dehydrateRes.allVerified, true);
  assert.equal(dehydrateRes.failedCount, 0);
  assert.equal(projectHasInlineMedia(dehydrateRes.project), false);
  assert.equal(projectHasUnloadedBlobs(dehydrateRes.project), true);
  assert.equal(dehydrateRes.project.cloudSync?.storageMigratedV3, true);
  assert.equal(dehydrateRes.project.screenshotCount, 2);

  // Identical active + viewport + fullPage part 1 desktop screenshot reused the same Blob!
  assert.ok(dehydrateRes.blobsReused >= 2);
  // Dehydrated metadata record is dramatically smaller than inline Base64 record
  assert.ok(JSON.stringify(dehydrateRes.project).length < JSON.stringify(original).length);

  // Normalization must accept dehydrated Blob pointers without dropping any screenshots or segments
  const normalized = normalizeHydratedProject(dehydrateRes.project);
  assert.ok(normalized);
  assert.ok(normalized.screenshots.desktop?.localBlobKey);
  assert.equal(normalized.fullPageScreenshots?.desktop?.segments?.length, 2);
  assert.ok(normalized.videoState?.analysis?.logoBlobKey);

  // Hydrate back and verify EXACT lossless byte-for-byte equality
  const hydratedRes = await hydrateProjectMediaFromBlobs(normalized, { get: deps.get });
  assert.equal(hydratedRes.missingBlobKeys.length, 0);
  assert.equal(hydratedRes.project.screenshots.desktop?.dataUrl, PNG_DESKTOP_DATA_URL);
  assert.equal(hydratedRes.project.screenshots.smartphone?.dataUrl, PNG_MOBILE_DATA_URL);
  assert.equal(
    hydratedRes.project.fullPageScreenshots?.desktop?.segments?.[1]?.dataUrl,
    PNG_SEG2_DATA_URL
  );
  assert.equal(hydratedRes.project.videoState?.analysis?.logoImageUrl, LOGO_DATA_URL);
  assert.equal(hydratedRes.project.videoState?.audioTrack?.dataUrl, AUDIO_DATA_URL);

  // Also check raw binary round-trip
  const rawBlob = dataUrlToBinaryBlob(PNG_SEG2_DATA_URL);
  const roundTrip = await binaryBlobToDataUrl(rawBlob, 'image/png');
  assert.equal(roundTrip, PNG_SEG2_DATA_URL);
});

test('Safe migration rollback preserves original inline Base64 screenshots if Blob verification fails', async () => {
  const original = buildTrnomanLegacyProject();

  // Simulate corrupted / failing IndexedDB Blob verification (get returns truncated blob)
  const failingDeps = {
    put: async () => true,
    get: async (blobKey: string): Promise<StoredMediaBlobEntry | null> => ({
      blobKey,
      projectId: original.id,
      kind: 'screenshot',
      mimeType: 'image/png',
      sizeBytes: 1,
      blob: new Blob([new Uint8Array([0])], { type: 'image/png' }),
      updatedAt: Date.now(),
    }),
  };

  const res = await dehydrateProjectToBlobs(original, failingDeps);
  assert.equal(res.allVerified, false);
  assert.ok(res.failedCount > 0);
  // Original Base64 data MUST remain intact — zero data loss!
  assert.equal(res.project.screenshots.desktop?.dataUrl, PNG_DESKTOP_DATA_URL);
  assert.equal(res.project.screenshots.smartphone?.dataUrl, PNG_MOBILE_DATA_URL);
  assert.equal(res.project.videoState?.analysis?.logoImageUrl, LOGO_DATA_URL);
  assert.equal(res.project.cloudSync?.storageMigratedV3, undefined);
});

test('Duplicate active/viewport/fullPage screenshots collapse into unique Drive uploads and brand assets extract cleanly', () => {
  const project = buildTrnomanLegacyProject();
  const shotTasks = collectProjectScreenshotTasks(project);
  // desktop active + smartphone active + desktop viewport + desktop fullPage (2 parts) = 5 tasks
  assert.equal(shotTasks.length, 5);

  const deduped = deduplicateScreenshotTasksByContent(shotTasks);
  // 3 unique PNG payloads: PNG_DESKTOP_DATA_URL (shared by 3 slots), PNG_MOBILE_DATA_URL, PNG_SEG2_DATA_URL
  assert.equal(deduped.length, 3);
  const desktopGroup = deduped.find((g) => g.primary.dataUrl === PNG_DESKTOP_DATA_URL);
  assert.ok(desktopGroup);
  assert.equal(desktopGroup.aliases.length, 2);

  const brandTasks = collectProjectBrandAssetTasks(project);
  assert.equal(brandTasks.length, 2);
  assert.deepEqual(
    brandTasks.map((t) => t.category).sort(),
    ['audio', 'brand-logo']
  );
});

test('Cloud project restoration reconstructs multi-segment screenshots, brand assets, videos, and reports missing Drive files', async () => {
  const base = buildTrnomanLegacyProject();
  const cloudDoc: CloudProjectDoc = {
    id: base.id,
    ownerId: 'uid_owner_1',
    name: base.name,
    websiteUrl: base.websiteUrl,
    templateId: base.templateId,
    devices: base.devices,
    background: base.background,
    captureSettings: base.captureSettings,
    exportSettings: base.exportSettings,
    videoStoryboard: {
      ...base.videoState,
      analysis: {
        ...base.videoState!.analysis,
        logoImageUrl: undefined,
        logoDriveFileId: 'drive_logo_file',
      },
    },
    driveFolderId: 'drive_folder_trnoman',
    driveFolderName: 'trnoman',
    cloudVideoStorageEnabled: false,
    schemaVersion: 3,
    clientUpdatedAt: 1730000100000,
  };

  const assets: CloudProjectAssetDoc[] = [
    {
      id: 'shot_fullPage_desktop_p1',
      projectId: base.id,
      ownerId: 'uid_owner_1',
      driveFileId: 'drive_fp_p1',
      driveFolderId: 'drive_folder_trnoman',
      name: 'screenshot-desktop-fullPage-part-1.png',
      category: 'screenshot-segment',
      device: 'desktop',
      variant: 'fullPage',
      partNumber: 1,
      totalParts: 2,
      offsetY: 0,
      mimeType: 'image/png',
      sizeBytes: 68,
      width: 1920,
      height: 4000,
    },
    {
      id: 'shot_fullPage_desktop_p2',
      projectId: base.id,
      ownerId: 'uid_owner_1',
      driveFileId: 'drive_fp_p2',
      driveFolderId: 'drive_folder_trnoman',
      name: 'screenshot-desktop-fullPage-part-2.png',
      category: 'screenshot-segment',
      device: 'desktop',
      variant: 'fullPage',
      partNumber: 2,
      totalParts: 2,
      offsetY: 4000,
      mimeType: 'image/png',
      sizeBytes: 75,
      width: 1920,
      height: 2200,
    },
    {
      id: 'shot_active_smartphone',
      projectId: base.id,
      ownerId: 'uid_owner_1',
      driveFileId: 'drive_deleted_mobile',
      driveFolderId: 'drive_folder_trnoman',
      name: 'screenshot-smartphone-active.png',
      category: 'screenshot',
      device: 'smartphone',
      variant: 'active',
      mimeType: 'image/png',
      sizeBytes: 70,
      width: 390,
      height: 844,
    },
    {
      id: 'brand_logo',
      projectId: base.id,
      ownerId: 'uid_owner_1',
      driveFileId: 'drive_logo_file',
      driveFolderId: 'drive_folder_trnoman',
      name: 'brand-logo.png',
      category: 'brand-logo',
      mimeType: 'image/png',
      sizeBytes: 67,
    },
    {
      id: 'video_showcase',
      projectId: base.id,
      ownerId: 'uid_owner_1',
      driveFileId: 'drive_video_mp4',
      driveFolderId: 'drive_folder_trnoman',
      name: 'trnoman-1080p.mp4',
      category: 'video',
      mimeType: 'video/mp4',
      sizeBytes: 4_500_000,
      width: 1920,
      height: 1080,
    },
  ];

  const driveFiles = new Map<string, Blob>([
    ['drive_fp_p1', dataUrlToBinaryBlob(PNG_DESKTOP_DATA_URL)],
    ['drive_fp_p2', dataUrlToBinaryBlob(PNG_SEG2_DATA_URL)],
    ['drive_logo_file', dataUrlToBinaryBlob(LOGO_DATA_URL)],
    // Intentionally omit 'drive_deleted_mobile' to test missing-asset detection!
  ]);

  const savedVideos: GeneratedVideoRecord[] = [];
  const localCache = new Map<string, string>();

  const result = await reconstructCloudProjectFromDocs({
    cloudDoc,
    assets,
    deps: {
      readCache: async (id) => (localCache.has(id) ? { dataUrl: localCache.get(id)! } : null),
      writeCache: async (entry) => {
        localCache.set(entry.driveFileId, entry.dataUrl);
        return true;
      },
      downloadBlob: async (id) => {
        const blob = driveFiles.get(id);
        if (!blob) throw new Error('404 File not found in Google Drive');
        return blob;
      },
      saveVideoRecord: async (rec) => {
        savedVideos.push(rec);
        return rec;
      },
    },
  });

  // Multi-segment full-page screenshot reconstructed cleanly
  assert.equal(result.project.fullPageScreenshots?.desktop?.segments?.length, 2);
  assert.equal(
    result.project.fullPageScreenshots?.desktop?.segments?.[1]?.dataUrl,
    PNG_SEG2_DATA_URL
  );
  // Active desktop falls back to fullPage desktop cleanly
  assert.equal(result.project.screenshots.desktop?.dataUrl, PNG_DESKTOP_DATA_URL);
  // Brand logo restored back into videoState.analysis
  assert.equal(result.project.videoState?.analysis?.logoImageUrl, LOGO_DATA_URL);
  assert.equal(result.restoredBrandAssetCount, 1);
  // Cloud video registered into local Video Library
  assert.equal(result.restoredVideoCount, 1);
  assert.equal(savedVideos.length, 1);
  assert.equal(savedVideos[0].backupStatus, 'cloud-only');
  assert.equal(savedVideos[0].driveFileId, 'drive_video_mp4');
  // Missing Drive file detected and reported clearly without crashing restoration
  assert.equal(result.missingAssets.length, 1);
  assert.equal(result.missingAssets[0].driveFileId, 'drive_deleted_mobile');
  assert.match(result.missingAssets[0].reason, /404/);
});

test('Auto-sync queue coalescing, backoff, conflict detection, and 7-state sync status invariants', () => {
  const now = 1_730_000_000_000;

  // Queue coalescing promotes metadata -> screenshots without duplicating queue entries
  const first = coalesceSyncQueueItem(undefined, {
    projectId: 'p1',
    kind: 'metadata',
    now,
  });
  const second = coalesceSyncQueueItem(first, {
    projectId: 'p1',
    kind: 'screenshots',
    now: now + 500,
  });
  assert.equal(second.id, first.id);
  assert.equal(second.kind, 'screenshots');
  assert.equal(second.status, 'pending');

  // Exponential backoff is bounded
  assert.equal(computeNextRetryDelayMs(1), 3000);
  assert.equal(computeNextRetryDelayMs(2), 6000);
  assert.equal(computeNextRetryDelayMs(3), 12000);
  assert.equal(computeNextRetryDelayMs(10), 60000);

  // Cross-device conflict detection
  assert.equal(
    detectCrossDeviceConflict({
      localUpdatedAt: now + 5000,
      lastSyncedClientUpdatedAt: now,
      remoteClientUpdatedAt: now + 2000,
    }),
    true
  );
  assert.equal(
    detectCrossDeviceConflict({
      localUpdatedAt: now + 5000,
      lastSyncedClientUpdatedAt: now,
      remoteClientUpdatedAt: now,
    }),
    false
  );

  // All 7 statuses & strict invariant: NEVER 'synced' while queue items are pending/running/failed
  assert.equal(Object.keys(PROJECT_SYNC_STATUS_LABELS).length, 7);

  const syncedProj = createNewProject('Synced Project');
  syncedProj.updatedAt = now;
  syncedProj.cloudSync = {
    driveFolderId: 'folder_1',
    lastSyncedAt: now,
    lastSyncedClientUpdatedAt: now,
  };

  assert.equal(
    computeProjectSyncStatus({
      project: syncedProj,
      queueItems: [],
      isOnline: true,
      isSignedIn: true,
      hasDriveToken: true,
      autoSyncEnabled: true,
    }),
    'synced'
  );

  // Pending item MUST prevent 'synced'
  const pendingItem: SyncQueueItem = coalesceSyncQueueItem(undefined, {
    projectId: syncedProj.id,
    kind: 'metadata',
    now,
  });
  assert.equal(
    computeProjectSyncStatus({
      project: syncedProj,
      queueItems: [pendingItem],
      isOnline: true,
      isSignedIn: true,
      hasDriveToken: true,
      autoSyncEnabled: true,
    }),
    'pending-sync'
  );

  // Running item -> 'uploading'
  assert.equal(
    computeProjectSyncStatus({
      project: syncedProj,
      queueItems: [{ ...pendingItem, status: 'running' }],
      isOnline: true,
      isSignedIn: true,
      hasDriveToken: true,
      autoSyncEnabled: true,
    }),
    'uploading'
  );

  // Offline with pending item -> 'offline'
  assert.equal(
    computeProjectSyncStatus({
      project: syncedProj,
      queueItems: [pendingItem],
      isOnline: false,
      isSignedIn: true,
      hasDriveToken: true,
      autoSyncEnabled: true,
    }),
    'offline'
  );

  // Expired Drive token with screenshot upload queued -> 'auth-required'
  assert.equal(
    computeProjectSyncStatus({
      project: syncedProj,
      queueItems: [{ ...pendingItem, kind: 'screenshots' }],
      isOnline: true,
      isSignedIn: true,
      hasDriveToken: false,
      autoSyncEnabled: true,
    }),
    'auth-required'
  );

  // Failed item -> 'sync-failed'
  assert.equal(
    computeProjectSyncStatus({
      project: syncedProj,
      queueItems: [{ ...pendingItem, status: 'failed', lastError: 'Network error' }],
      isOnline: true,
      isSignedIn: true,
      hasDriveToken: true,
      autoSyncEnabled: true,
    }),
    'sync-failed'
  );

  // Unsynced local-only project with autoSync off -> 'saved-locally'
  const localOnly = createNewProject('Local Only');
  assert.equal(
    computeProjectSyncStatus({
      project: localOnly,
      queueItems: [],
      isOnline: true,
      isSignedIn: false,
      hasDriveToken: false,
      autoSyncEnabled: false,
    }),
    'saved-locally'
  );
});

test('Remotion pre-render hydration loads local IndexedDB v3 Blobs with zero Google Drive calls', async () => {
  const original = buildTrnomanLegacyProject();
  const blobStore = new Map<string, StoredMediaBlobEntry>();
  const dehydrated = await dehydrateProjectToBlobs(original, {
    put: async (entry) => {
      blobStore.set(entry.blobKey, entry);
      return true;
    },
    get: async (blobKey) => blobStore.get(blobKey) ?? null,
  });

  let driveCalls = 0;
  const res = await hydrateProjectScreenshotsForRemotion(dehydrated.project, {
    readLocalBlob: async (blobKey) => blobStore.get(blobKey) ?? null,
    readCache: async () => null,
    writeCache: async () => true,
    fetchFromDrive: async () => {
      driveCalls += 1;
      throw new Error('Remotion must not call Drive when local Blobs are present');
    },
  });

  assert.equal(driveCalls, 0);
  assert.ok(res.hydratedFromLocalBlobs > 0);
  assert.equal(res.project.screenshots.desktop?.dataUrl, PNG_DESKTOP_DATA_URL);
  assert.equal(res.project.videoState?.analysis?.logoImageUrl, LOGO_DATA_URL);
});
