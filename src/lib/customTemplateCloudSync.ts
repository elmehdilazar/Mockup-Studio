import type { StoredCustomTemplate, TemplateValidationReport } from '../types/customTemplate';
import {
  computeBlobSha256,
  downloadDriveFileBlob,
  ensureMockupStudioRootFolder,
  escapeDriveQueryLiteral,
  listDriveFolderFiles,
  uploadFileMultipart,
  type DriveFileRecord,
} from './googleDriveClient';
import { exportCustomTemplatePackage } from './templateExporter';
import { parseAndValidateMstpPackage } from './templatePackageValidator';
import {
  installCustomTemplatePackage,
  listCustomTemplates,
  updateCustomTemplateCloudSyncMeta,
} from './customTemplateStorage';
import { getApprovedAdvancedTemplateIds } from '../remotion/customRegistry';

const CUSTOM_TEMPLATES_DRIVE_FOLDER_NAME = 'Custom Templates';
const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';

async function ensureCustomTemplatesDriveFolder(
  accessToken: string,
  fetchImpl: typeof fetch = fetch
): Promise<DriveFileRecord> {
  const root = await ensureMockupStudioRootFolder(accessToken, undefined, fetchImpl);
  const query = `'${escapeDriveQueryLiteral(root.id)}' in parents and mimeType='${FOLDER_MIME}' and trashed=false and name='${escapeDriveQueryLiteral(CUSTOM_TEMPLATES_DRIVE_FOLDER_NAME)}'`;
  const listRes = await fetchImpl(
    `${DRIVE_API_BASE}/files?q=${encodeURIComponent(query)}&fields=files(id,name,mimeType,webViewLink)&pageSize=5`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (listRes.ok) {
    const data = (await listRes.json()) as { files?: DriveFileRecord[] };
    if (data.files && data.files.length > 0) {
      return data.files[0];
    }
  }

  const createRes = await fetchImpl(
    `${DRIVE_API_BASE}/files?fields=id,name,mimeType,webViewLink`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: CUSTOM_TEMPLATES_DRIVE_FOLDER_NAME,
        mimeType: FOLDER_MIME,
        parents: [root.id],
        appProperties: {
          mockupStudioCustomTemplatesFolder: 'true',
        },
      }),
    }
  );
  if (!createRes.ok) {
    throw new Error(`Unable to create "${CUSTOM_TEMPLATES_DRIVE_FOLDER_NAME}" folder in Google Drive (${createRes.status}).`);
  }
  return (await createRes.json()) as DriveFileRecord;
}

/**
 * Backs up a portable, privacy-clean MSTP .zip package (never including client screenshots)
 * to Google Drive under "Mockup Studio / Custom Templates".
 */
export async function backupCustomTemplateToDrive(
  template: StoredCustomTemplate,
  accessToken: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ driveFileId: string; driveFolderId: string; contentHash: string }> {
  const folder = await ensureCustomTemplatesDriveFolder(accessToken, fetchImpl);
  const exported = await exportCustomTemplatePackage(template, {
    format: 'zip',
    includeProjectAssets: false,
  });
  const contentHash = await computeBlobSha256(exported.blob);

  const uploaded = await uploadFileMultipart({
    accessToken,
    folderId: folder.id,
    fileName: exported.fileName,
    blob: exported.blob,
    mimeType: 'application/zip',
    replaceFileId: template.cloudSync?.driveFileId,
    appProperties: {
      mstpTemplateId: template.templateId.slice(0, 100),
      mstpVersion: template.manifest.version.slice(0, 32),
      mstpType: template.manifest.templateType,
      contentHash,
    },
    fetchImpl,
  });

  await updateCustomTemplateCloudSyncMeta(template.templateId, {
    driveFileId: uploaded.id,
    driveFolderId: folder.id,
    lastBackedUpAt: Date.now(),
    contentHash,
  });

  return {
    driveFileId: uploaded.id,
    driveFolderId: folder.id,
    contentHash,
  };
}

/**
 * Lists backed-up MSTP packages stored in "Mockup Studio / Custom Templates" on Google Drive.
 */
export async function listDriveCustomTemplateBackups(
  accessToken: string,
  fetchImpl: typeof fetch = fetch
): Promise<DriveFileRecord[]> {
  const folder = await ensureCustomTemplatesDriveFolder(accessToken, fetchImpl);
  const files = await listDriveFolderFiles(accessToken, folder.id, fetchImpl);
  return files.filter(
    (f) => f.name.endsWith('.zip') || f.name.endsWith('.json') || Boolean(f.appProperties?.mstpTemplateId)
  );
}

/**
 * Downloads a backed-up MSTP package from Google Drive, runs full security & schema validation,
 * and installs declarative templates automatically while gating unapproved Type B templates.
 */
export async function restoreCustomTemplateFromDrive(
  driveFile: DriveFileRecord,
  accessToken: string,
  fetchImpl: typeof fetch = fetch
): Promise<{
  validation: TemplateValidationReport;
  installed: StoredCustomTemplate | null;
  requiresReview: boolean;
}> {
  const blob = await downloadDriveFileBlob(accessToken, driveFile.id, fetchImpl);
  const existing = await listCustomTemplates();
  const validation = await parseAndValidateMstpPackage(blob, driveFile.name, {
    existingTemplates: existing.map((t) => ({
      templateId: t.templateId,
      version: t.manifest.version,
    })),
    approvedRegistryIds: getApprovedAdvancedTemplateIds(),
  });

  if (!validation.ok || !validation.parsed) {
    return { validation, installed: null, requiresReview: false };
  }

  // Never auto-approve unverified Type B packages restored from external storage
  const isUnregisteredTypeB =
    validation.parsed.manifest.templateType === 'advanced-remotion' &&
    !validation.compatibility.renderer.registeredInApp;

  if (isUnregisteredTypeB) {
    return { validation, installed: null, requiresReview: true };
  }

  const installed = await installCustomTemplatePackage(
    validation.parsed,
    validation.compatibility,
    {
      duplicateStrategy: 'update',
      versionNote: `Restored from Google Drive (${driveFile.name})`,
      developerApproval:
        validation.parsed.manifest.templateType === 'advanced-remotion' &&
        validation.compatibility.renderer.registeredInApp
          ? {
              approved: true,
              approvedAt: Date.now(),
              approvedVersion: validation.parsed.manifest.version,
              sourceDigest: validation.parsed.sourceDigest || '',
              registeredInApp: true,
              reviewerNote: 'Matched developer-approved composition in customRegistry.ts',
            }
          : undefined,
    }
  );

  await updateCustomTemplateCloudSyncMeta(installed.templateId, {
    driveFileId: driveFile.id,
    lastBackedUpAt: Date.now(),
  });

  return { validation, installed, requiresReview: false };
}
