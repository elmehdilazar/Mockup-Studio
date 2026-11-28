import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALLOWED_ASSET_KEYS,
  ALLOWED_ASSET_UPDATE_KEYS,
  ALLOWED_PROJECT_KEYS,
  ALLOWED_PROJECT_REQUIRED_KEYS,
  ALLOWED_PROJECT_UPDATE_KEYS,
  buildCloudAssetUpdatePatch,
  buildCloudProjectUpdatePatch,
  normalizeCloudDeviceKind,
  normalizeLegacyProjectForCloudSync,
  serializeCloudAssetForFirestore,
  serializeCloudProjectForFirestore,
  validateCloudAssetPayload,
  validateCloudProjectPayload,
} from './firestoreSerializer';
import { createNewProject } from './projectStorage';
import type { MockupProject } from '../types/mockup';

const AUTH_UID = '6lNketzZL4SkRRaQrdqA2W6jbUy1';

test('serializeCloudProjectForFirestore produces an exact allowlisted payload with all required fields and valid map limits', () => {
  const project = createNewProject('Acme Launch Showcase');
  project.id = '8da4f6e3-de0e-416e-b6fe-f04edbbf0be1';
  project.websiteUrl = 'https://acme.example';

  const serialized = serializeCloudProjectForFirestore(project, AUTH_UID, {
    driveFolderId: null,
    driveFolderName: undefined,
    backupFileId: '',
    cloudVideoStorageEnabled: false,
  });

  // Every required key (excluding serverTimestamp createdAt/updatedAt) is present
  for (const key of ALLOWED_PROJECT_REQUIRED_KEYS) {
    if (key === 'createdAt' || key === 'updatedAt') continue;
    assert.ok(key in serialized, `Expected required key "${key}"`);
  }

  // Only allowlisted keys are emitted, and no null/undefined optional properties appear
  for (const [key, value] of Object.entries(serialized)) {
    assert.ok(ALLOWED_PROJECT_KEYS.has(key), `Unexpected project key "${key}"`);
    assert.notEqual(value, null, `Key "${key}" must not be null`);
    assert.notEqual(value, undefined, `Key "${key}" must not be undefined`);
  }

  // Exact IDs & map size bounds matching firestore.rules
  assert.equal(serialized.id, '8da4f6e3-de0e-416e-b6fe-f04edbbf0be1');
  assert.equal(serialized.ownerId, AUTH_UID);
  assert.ok(Object.keys(serialized.devices).length <= 8);
  assert.ok(Object.keys(serialized.background).length <= 16);
  assert.ok(Object.keys(serialized.captureSettings).length <= 16);
  assert.ok(Object.keys(serialized.exportSettings).length <= 16);
  if (serialized.videoStoryboard) {
    assert.ok(Object.keys(serialized.videoStoryboard).length <= 40);
  }

  // Empty/null optionals omitted
  assert.equal('driveFolderId' in serialized, false);
  assert.equal('driveFolderName' in serialized, false);
  assert.equal('backupFileId' in serialized, false);

  // Pre-flight create validation passes cleanly
  const report = validateCloudProjectPayload(
    serialized as unknown as Record<string, unknown>,
    {
      projectId: serialized.id,
      authUid: AUTH_UID,
      operation: 'create',
      hasCreatedAtServerTimestamp: true,
      hasUpdatedAtServerTimestamp: true,
    }
  );
  assert.equal(report.ok, true, `Unexpected validation issues: ${JSON.stringify(report.issues)}`);
});

test('buildCloudProjectUpdatePatch strips immutable id, ownerId, and createdAt and passes update validation', () => {
  const project = createNewProject('Updated Showcase');
  project.id = 'proj_existing_42';

  const serialized = serializeCloudProjectForFirestore(project, AUTH_UID, {
    driveFolderId: 'drive_folder_abc',
    driveFolderName: 'Updated Showcase (proj_exi)',
    backupFileId: 'drive_backup_999',
    cloudVideoStorageEnabled: true,
  });

  const patch = buildCloudProjectUpdatePatch(serialized);
  assert.equal('id' in patch, false);
  assert.equal('ownerId' in patch, false);
  assert.equal('createdAt' in patch, false);
  for (const key of Object.keys(patch)) {
    assert.ok(ALLOWED_PROJECT_UPDATE_KEYS.has(key), `Unexpected update key "${key}"`);
  }

  const report = validateCloudProjectPayload(patch, {
    projectId: serialized.id,
    authUid: AUTH_UID,
    operation: 'update',
    hasUpdatedAtServerTimestamp: true,
  });
  assert.equal(report.ok, true, `Unexpected update issues: ${JSON.stringify(report.issues)}`);
});

test('normalizeLegacyProjectForCloudSync migrates legacy projects (missing fields, mobile -> smartphone, NaN, extra keys) safely', () => {
  const legacyRaw = {
    id: 'legacy project!@#123',
    name: '',
    websiteUrl: null,
    templateId: '',
    devices: {
      mobile: {
        id: 'mobile',
        visible: true,
        x: 120,
        y: Number.NaN,
        scale: 1.1,
        rotation: 0,
        opacity: 1,
        shadowIntensity: 0.7,
        zIndex: 4,
        finish: 'titanium',
        fitMode: 'cover',
        cropOffsetX: 0,
        cropOffsetY: 0,
        cropZoom: 1,
      },
      extraUnknownDevice: { x: 999 },
    },
    screenshots: {
      mobile: {
        device: 'mobile',
        dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
        source: 'captured',
        websiteUrl: 'https://legacy.example',
        width: 390,
        height: 844,
        capturedAt: 1700000000000,
      },
    },
    background: { type: 'invalid', gradientVia: null, rogueKey: 'nope' },
    captureSettings: { delayMs: Number.POSITIVE_INFINITY, rogueField: true },
    exportSettings: { width: -50, quality: 99, extraExportField: 'drop' },
    videoState: {
      stylePreset: 'cinematic-morph-pro',
      customHeadline: null,
      analysis: {
        brandName: 'LegacyCo',
        logoImageUrl: 'data:image/png;base64,HUGE_INLINE_DATA_URL_MUST_BE_STRIPPED',
      },
      scenes: [
        {
          id: 'scene-1',
          veoClipUrl: 'data:video/mp4;base64,INLINE_VIDEO_MUST_BE_STRIPPED',
          title: 'Intro',
        },
      ],
    },
    unexpectedTopLevelField: 'should-never-enter-firestore',
    updatedAt: Number.NaN,
    createdAt: -100,
    schemaVersion: 999,
  } as unknown as MockupProject;

  const normalized = normalizeLegacyProjectForCloudSync(legacyRaw);
  // Local screenshot preserved and migrated from mobile -> smartphone
  assert.equal(normalized.screenshots.smartphone?.dataUrl, 'data:image/png;base64,iVBORw0KGgo=');
  assert.equal(normalized.screenshots.smartphone?.device, 'smartphone');
  assert.equal(normalized.devices.smartphone.x, 120);
  assert.equal(Number.isFinite(normalized.devices.smartphone.y), true);

  const serialized = serializeCloudProjectForFirestore(legacyRaw, AUTH_UID);
  assert.equal('unexpectedTopLevelField' in serialized, false);
  assert.equal('extraUnknownDevice' in serialized.devices, false);
  assert.deepEqual(Object.keys(serialized.devices).sort(), [
    'desktop',
    'laptop',
    'smartphone',
    'tablet',
  ]);
  // Inline data URLs stripped from videoStoryboard while preserving analysis metadata
  const analysis = serialized.videoStoryboard?.analysis as Record<string, unknown>;
  assert.equal(analysis?.brandName, 'LegacyCo');
  assert.equal('logoImageUrl' in analysis, false);

  const report = validateCloudProjectPayload(
    serialized as unknown as Record<string, unknown>,
    {
      projectId: serialized.id,
      authUid: AUTH_UID,
      operation: 'create',
      hasCreatedAtServerTimestamp: true,
      hasUpdatedAtServerTimestamp: true,
    }
  );
  assert.equal(report.ok, true, `Legacy serialized payload failed validation: ${JSON.stringify(report.issues)}`);
});

test('serializeCloudAssetForFirestore normalizes mobile -> smartphone, strips nulls, and validates cleanly', () => {
  assert.equal(normalizeCloudDeviceKind('mobile'), 'smartphone');
  assert.equal(normalizeCloudDeviceKind('phone'), 'smartphone');
  assert.equal(normalizeCloudDeviceKind('smartphone'), 'smartphone');
  assert.equal(normalizeCloudDeviceKind('desktop'), 'desktop');
  assert.equal(normalizeCloudDeviceKind('smartwatch'), undefined);

  const asset = serializeCloudAssetForFirestore({
    id: 'shot_active_mobile',
    projectId: '8da4f6e3-de0e-416e-b6fe-f04edbbf0be1',
    ownerId: AUTH_UID,
    driveFileId: 'drive_file_123',
    driveFolderId: 'drive_folder_456',
    name: 'screenshot-smartphone-active.png',
    category: 'screenshot',
    device: 'mobile',
    variant: 'active',
    partNumber: null,
    totalParts: undefined,
    offsetY: null,
    mimeType: 'image/png',
    sizeBytes: 245760,
    contentHash: 'abc123def456',
    width: 390,
    height: 844,
    webViewLink: null,
  });

  assert.equal(asset.device, 'smartphone');
  assert.equal('partNumber' in asset, false);
  assert.equal('webViewLink' in asset, false);
  for (const key of Object.keys(asset)) {
    assert.ok(ALLOWED_ASSET_KEYS.has(key));
  }

  const createReport = validateCloudAssetPayload(asset as unknown as Record<string, unknown>, {
    projectId: asset.projectId,
    assetId: asset.id,
    authUid: AUTH_UID,
    operation: 'create',
    hasCreatedAtServerTimestamp: true,
    hasUpdatedAtServerTimestamp: true,
  });
  assert.equal(createReport.ok, true, `Asset create issues: ${JSON.stringify(createReport.issues)}`);

  const updatePatch = buildCloudAssetUpdatePatch(asset);
  for (const key of Object.keys(updatePatch)) {
    assert.ok(ALLOWED_ASSET_UPDATE_KEYS.has(key));
  }
  assert.equal('id' in updatePatch, false);
  assert.equal('projectId' in updatePatch, false);
  assert.equal('ownerId' in updatePatch, false);
  assert.equal('category' in updatePatch, false);

  const updateReport = validateCloudAssetPayload(updatePatch, {
    projectId: asset.projectId,
    assetId: asset.id,
    authUid: AUTH_UID,
    operation: 'update',
    hasUpdatedAtServerTimestamp: true,
  });
  assert.equal(updateReport.ok, true, `Asset update issues: ${JSON.stringify(updateReport.issues)}`);
});

test('pre-flight validators catch missing fields, unexpected fields, ownership mismatch, and invalid device/category', () => {
  const projectReport = validateCloudProjectPayload(
    {
      id: 'wrong-id',
      ownerId: 'different-user',
      name: '',
      rogueField: true,
      driveFolderId: null,
    },
    {
      projectId: 'proj-1',
      authUid: AUTH_UID,
      operation: 'create',
      hasCreatedAtServerTimestamp: false,
      hasUpdatedAtServerTimestamp: false,
    }
  );
  assert.equal(projectReport.ok, false);
  const codes = new Set(projectReport.issues.map((i) => i.code));
  assert.ok(codes.has('missing-required-field'));
  assert.ok(codes.has('unexpected-field'));
  assert.ok(codes.has('ownership-mismatch'));
  assert.ok(codes.has('invalid-timestamp'));

  const assetReport = validateCloudAssetPayload(
    {
      id: 'asset-1',
      projectId: 'proj-1',
      ownerId: AUTH_UID,
      driveFileId: 'f1',
      driveFolderId: 'd1',
      name: 'shot.png',
      category: 'not-allowed',
      device: 'mobile',
      mimeType: 'image/png',
      sizeBytes: 100,
    },
    {
      projectId: 'proj-1',
      assetId: 'asset-1',
      authUid: AUTH_UID,
      operation: 'create',
      hasCreatedAtServerTimestamp: true,
      hasUpdatedAtServerTimestamp: true,
    }
  );
  assert.equal(assetReport.ok, false);
  const assetCodes = new Set(assetReport.issues.map((i) => i.code));
  assert.ok(assetCodes.has('invalid-category'));
  assert.ok(assetCodes.has('invalid-device'));
});

test('brand-logo, brand-asset, and audio categories validate cleanly and brandDriveRefs persist inside videoStoryboard', () => {
  const project = createNewProject('trnoman');
  project.id = 'trnoman-brand-test';
  project.videoState = {
    stylePreset: 'cinematic-responsive-morph-pro',
    creationMode: 'auto',
    targetDurationSec: 30,
    resolution: '1080p',
    format: 'mp4',
    fps: 60,
    scenes: [],
    analysis: {
      url: 'https://trnoman.example',
      domain: 'trnoman.example',
      siteName: 'trnoman',
      title: 'trnoman Studio',
      tagline: 'Design Showcase',
      logoText: 'trnoman',
      logoImageUrl: 'data:image/png;base64,iVBORw0KGgo=',
      brandColors: {
        primary: '#2563EB',
        secondary: '#6366F1',
        accent: '#38BDF8',
        background: '#09090B',
        surface: '#121218',
        text: '#F4F4F5',
        swatches: ['#2563EB'],
      },
      typography: {
        headingFont: 'Plus Jakarta Sans',
        bodyFont: 'DM Sans',
        heroHeadline: 'trnoman',
        heroSubheadline: 'Showcase',
      },
      navLinks: [],
      ctaButtons: [],
      sections: [],
      cardTitles: [],
      galleryImageCount: 0,
      hasFooter: true,
      documentHeight: 3200,
      viewportWidth: 1920,
      visualTone: 'dark-tech',
      recommendedStyle: 'cinematic-responsive-morph-pro',
      extractionQuality: 'full-semantic',
      analyzedAt: Date.now(),
    },
    audioTrack: {
      audioId: 'aud-1',
      filename: 'theme.mp3',
      sizeBytes: 12000,
      volume: 0.8,
      dataUrl: 'data:audio/mpeg;base64,SUQzAw==',
    },
    sfxEnabled: true,
    storyboardSource: 'deterministic',
    lastRender: null,
  };

  const serialized = serializeCloudProjectForFirestore(project, AUTH_UID, {
    driveFolderId: 'folder_trnoman',
    driveFolderName: 'trnoman',
    brandDriveRefs: {
      logoDriveFileId: 'drive_logo_123',
      audioDriveFileId: 'drive_audio_456',
    },
  });

  const analysis = serialized.videoStoryboard?.analysis as Record<string, unknown>;
  const audioTrack = serialized.videoStoryboard?.audioTrack as Record<string, unknown>;
  assert.equal('logoImageUrl' in analysis, false);
  assert.equal(analysis.logoDriveFileId, 'drive_logo_123');
  assert.equal('dataUrl' in audioTrack, false);
  assert.equal(audioTrack.audioDriveFileId, 'drive_audio_456');

  for (const cat of ['brand-logo', 'brand-asset', 'audio'] as const) {
    const asset = serializeCloudAssetForFirestore({
      id: `asset_${cat.replace('-', '_')}`,
      projectId: project.id,
      ownerId: AUTH_UID,
      driveFileId: `drive_${cat}`,
      driveFolderId: 'folder_trnoman',
      name: `${cat}.bin`,
      category: cat,
      mimeType: cat === 'audio' ? 'audio/mpeg' : 'image/png',
      sizeBytes: 1024,
    });
    const report = validateCloudAssetPayload(asset as unknown as Record<string, unknown>, {
      projectId: project.id,
      assetId: asset.id,
      authUid: AUTH_UID,
      operation: 'create',
      hasCreatedAtServerTimestamp: true,
      hasUpdatedAtServerTimestamp: true,
    });
    assert.equal(report.ok, true, `Category ${cat} failed validation: ${JSON.stringify(report.issues)}`);
  }
});

