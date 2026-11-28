const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
export const MOCKUP_STUDIO_ROOT_FOLDER_NAME = 'Mockup Studio';
const RESUMABLE_THRESHOLD_BYTES = 4 * 1024 * 1024; // 4 MB
const RESUMABLE_CHUNK_SIZE = 2 * 1024 * 1024; // 2 MB (multiple of 256 KB required by Google Drive)

export class DriveAuthExpiredError extends Error {
  readonly statusCode: number;
  constructor(message = 'Google Drive authorization expired. Please reconnect Google Drive.', statusCode = 401) {
    super(message);
    this.name = 'DriveAuthExpiredError';
    this.statusCode = statusCode;
  }
}

export interface DriveFileRecord {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  md5Checksum?: string;
  webViewLink?: string;
  modifiedTime?: string;
  parents?: string[];
  appProperties?: Record<string, string>;
}

export interface DriveStorageQuotaInfo {
  limitBytes: number | null;
  usageBytes: number | null;
  usageInDriveBytes: number | null;
  usageInDriveTrashBytes: number | null;
  userEmail?: string;
  displayName?: string;
}

export interface DriveUploadProgress {
  loadedBytes: number;
  totalBytes: number;
  percent: number;
}

export interface DriveUploadResult {
  file: DriveFileRecord;
  contentHash: string;
  sizeBytes: number;
  skippedDuplicate: boolean;
  uploadMethod: 'duplicate-skip' | 'multipart' | 'resumable';
}

export function sanitizeDriveFolderName(rawName: string, fallback = 'Untitled Project'): string {
  const cleaned = (rawName || '')
    .replace(/[<>:"/\\|?*\x00-\x1F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
  return cleaned || fallback;
}

export function escapeDriveQueryLiteral(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export function buildProjectDriveFolderName(projectName: string, projectId: string): string {
  const safeName = sanitizeDriveFolderName(projectName, 'Website Project');
  const shortId = projectId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6) || 'proj';
  return `${safeName} (${shortId})`;
}

export function formatBytesCompact(bytes: number | null | undefined): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export async function computeBlobSha256(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  if (typeof crypto !== 'undefined' && crypto.subtle?.digest) {
    const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Deterministic fallback hash when subtle crypto is unavailable (non-secure contexts)
  const bytes = new Uint8Array(buffer);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < bytes.length; i++) {
    h1 = Math.imul(h1 ^ bytes[i], 0x01000193);
    h2 = Math.imul(h2 ^ bytes[i], 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}-${bytes.length}`;
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('Invalid image data URL.');
  }
  const header = dataUrl.slice(0, commaIdx);
  const body = dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/data:([^;]+)/i);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/png';
  const isBase64 = /;base64/i.test(header);
  if (!isBase64) {
    return new Blob([decodeURIComponent(body)], { type: mimeType });
  }
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  if (typeof FileReader !== 'undefined') {
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error || new Error('Failed to decode downloaded media.'));
      reader.readAsDataURL(blob);
    });
  }
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `data:${blob.type || 'application/octet-stream'};base64,${btoa(binary)}`;
}

async function parseDriveError(res: Response): Promise<Error> {
  let detail = `Google Drive request failed (${res.status})`;
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    if (body?.error?.message) {
      detail = body.error.message;
    }
  } catch {
    // Ignore non-JSON error bodies
  }
  if (res.status === 401) {
    return new DriveAuthExpiredError(
      'Google Drive access token expired. Click "Connect Google Drive" to refresh authorization.',
      401
    );
  }
  if (res.status === 403 && /insufficient|scope|permission|unauthorized/i.test(detail)) {
    return new DriveAuthExpiredError(detail, 403);
  }
  return new Error(detail);
}

async function driveJsonFetch<T>(
  url: string,
  accessToken: string,
  init: RequestInit = {},
  fetchImpl: typeof fetch = fetch
): Promise<T> {
  const res = await fetchImpl(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init.headers || {}),
    },
  });
  if (!res.ok) {
    throw await parseDriveError(res);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export async function getDriveStorageQuota(
  accessToken: string,
  fetchImpl: typeof fetch = fetch
): Promise<DriveStorageQuotaInfo> {
  const data = await driveJsonFetch<{
    storageQuota?: {
      limit?: string;
      usage?: string;
      usageInDrive?: string;
      usageInDriveTrash?: string;
    };
    user?: {
      emailAddress?: string;
      displayName?: string;
    };
  }>(`${DRIVE_API_BASE}/about?fields=storageQuota,user`, accessToken, {}, fetchImpl);

  const parseNum = (val?: string): number | null => {
    if (!val) return null;
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 ? n : null;
  };

  return {
    limitBytes: parseNum(data.storageQuota?.limit),
    usageBytes: parseNum(data.storageQuota?.usage),
    usageInDriveBytes: parseNum(data.storageQuota?.usageInDrive),
    usageInDriveTrashBytes: parseNum(data.storageQuota?.usageInDriveTrash),
    userEmail: data.user?.emailAddress,
    displayName: data.user?.displayName,
  };
}

export async function ensureMockupStudioRootFolder(
  accessToken: string,
  preferredFolderId?: string,
  fetchImpl: typeof fetch = fetch
): Promise<DriveFileRecord> {
  if (preferredFolderId) {
    try {
      const existing = await driveJsonFetch<DriveFileRecord & { trashed?: boolean }>(
        `${DRIVE_API_BASE}/files/${encodeURIComponent(preferredFolderId)}?fields=id,name,mimeType,trashed,webViewLink`,
        accessToken,
        {},
        fetchImpl
      );
      if (existing.id && existing.mimeType === FOLDER_MIME && !existing.trashed) {
        return existing;
      }
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) throw err;
    }
  }

  const query = `name='${escapeDriveQueryLiteral(MOCKUP_STUDIO_ROOT_FOLDER_NAME)}' and mimeType='${FOLDER_MIME}' and 'root' in parents and trashed=false`;
  const search = await driveJsonFetch<{ files?: DriveFileRecord[] }>(
    `${DRIVE_API_BASE}/files?q=${encodeURIComponent(query)}&fields=files(id,name,mimeType,webViewLink,appProperties)&pageSize=5`,
    accessToken,
    {},
    fetchImpl
  );
  if (search.files && search.files.length > 0) {
    return search.files[0];
  }

  return await driveJsonFetch<DriveFileRecord>(
    `${DRIVE_API_BASE}/files?fields=id,name,mimeType,webViewLink,appProperties`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: MOCKUP_STUDIO_ROOT_FOLDER_NAME,
        mimeType: FOLDER_MIME,
        appProperties: {
          mockupStudioRoot: 'true',
        },
      }),
    },
    fetchImpl
  );
}

export async function ensureProjectDriveFolder(
  accessToken: string,
  rootFolderId: string,
  projectId: string,
  projectName: string,
  preferredFolderId?: string,
  fetchImpl: typeof fetch = fetch
): Promise<DriveFileRecord> {
  if (preferredFolderId) {
    try {
      const existing = await driveJsonFetch<DriveFileRecord & { trashed?: boolean }>(
        `${DRIVE_API_BASE}/files/${encodeURIComponent(preferredFolderId)}?fields=id,name,mimeType,trashed,webViewLink,parents,appProperties`,
        accessToken,
        {},
        fetchImpl
      );
      if (existing.id && existing.mimeType === FOLDER_MIME && !existing.trashed) {
        return existing;
      }
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) throw err;
    }
  }

  // Match by appProperties.mockupProjectId first so renaming a project reuses its existing folder
  const byPropQuery = `'${escapeDriveQueryLiteral(rootFolderId)}' in parents and mimeType='${FOLDER_MIME}' and trashed=false and appProperties has { key='mockupProjectId' and value='${escapeDriveQueryLiteral(projectId)}' }`;
  const byProp = await driveJsonFetch<{ files?: DriveFileRecord[] }>(
    `${DRIVE_API_BASE}/files?q=${encodeURIComponent(byPropQuery)}&fields=files(id,name,mimeType,webViewLink,appProperties)&pageSize=5`,
    accessToken,
    {},
    fetchImpl
  );
  if (byProp.files && byProp.files.length > 0) {
    return byProp.files[0];
  }

  const folderName = buildProjectDriveFolderName(projectName, projectId);
  const byNameQuery = `'${escapeDriveQueryLiteral(rootFolderId)}' in parents and mimeType='${FOLDER_MIME}' and trashed=false and name='${escapeDriveQueryLiteral(folderName)}'`;
  const byName = await driveJsonFetch<{ files?: DriveFileRecord[] }>(
    `${DRIVE_API_BASE}/files?q=${encodeURIComponent(byNameQuery)}&fields=files(id,name,mimeType,webViewLink,appProperties)&pageSize=5`,
    accessToken,
    {},
    fetchImpl
  );
  if (byName.files && byName.files.length > 0) {
    return byName.files[0];
  }

  return await driveJsonFetch<DriveFileRecord>(
    `${DRIVE_API_BASE}/files?fields=id,name,mimeType,webViewLink,appProperties`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: folderName,
        mimeType: FOLDER_MIME,
        parents: [rootFolderId],
        appProperties: {
          mockupProjectId: projectId.slice(0, 100),
        },
      }),
    },
    fetchImpl
  );
}

export async function listDriveFolderFiles(
  accessToken: string,
  folderId: string,
  fetchImpl: typeof fetch = fetch
): Promise<DriveFileRecord[]> {
  const query = `'${escapeDriveQueryLiteral(folderId)}' in parents and trashed=false`;
  const data = await driveJsonFetch<{ files?: DriveFileRecord[] }>(
    `${DRIVE_API_BASE}/files?q=${encodeURIComponent(query)}&fields=files(id,name,mimeType,size,md5Checksum,webViewLink,modifiedTime,appProperties)&orderBy=modifiedTime desc&pageSize=100`,
    accessToken,
    {},
    fetchImpl
  );
  return Array.isArray(data.files) ? data.files : [];
}

export async function findDuplicateDriveFile(
  accessToken: string,
  folderId: string,
  fileName: string,
  contentHash: string,
  assetKey?: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ exactDuplicate: DriveFileRecord | null; existingByKeyOrName: DriveFileRecord | null }> {
  const files = await listDriveFolderFiles(accessToken, folderId, fetchImpl);
  let exactDuplicate: DriveFileRecord | null = null;
  let existingByKeyOrName: DriveFileRecord | null = null;

  for (const file of files) {
    const fileHash = file.appProperties?.contentHash;
    const fileAssetKey = file.appProperties?.mockupAssetKey;
    if (fileHash && fileHash === contentHash && (file.name === fileName || (assetKey && fileAssetKey === assetKey))) {
      exactDuplicate = file;
      break;
    }
    if (!existingByKeyOrName && ((assetKey && fileAssetKey === assetKey) || file.name === fileName)) {
      existingByKeyOrName = file;
    }
  }

  return { exactDuplicate, existingByKeyOrName };
}

function buildMultipartBody(
  metadata: Record<string, unknown>,
  blob: Blob,
  boundary: string
): Blob {
  const delimiter = `--${boundary}\r\n`;
  const closeDelimiter = `\r\n--${boundary}--`;
  const metaPart =
    `${delimiter}Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `${delimiter}Content-Type: ${blob.type || 'application/octet-stream'}\r\n\r\n`;

  return new Blob([metaPart, blob, closeDelimiter], {
    type: `multipart/related; boundary=${boundary}`,
  });
}

export async function uploadFileMultipart(params: {
  accessToken: string;
  folderId: string;
  fileName: string;
  blob: Blob;
  mimeType: string;
  appProperties?: Record<string, string>;
  replaceFileId?: string;
  onProgress?: (progress: DriveUploadProgress) => void;
  fetchImpl?: typeof fetch;
}): Promise<DriveFileRecord> {
  const {
    accessToken,
    folderId,
    fileName,
    blob,
    mimeType,
    appProperties,
    replaceFileId,
    onProgress,
    fetchImpl = fetch,
  } = params;

  const boundary = `mockup_studio_${Math.random().toString(36).slice(2, 12)}`;
  const metadata: Record<string, unknown> = {
    name: fileName,
    mimeType,
    ...(replaceFileId ? {} : { parents: [folderId] }),
    ...(appProperties ? { appProperties } : {}),
  };
  const multipartBlob = buildMultipartBody(metadata, blob, boundary);
  const endpoint = replaceFileId
    ? `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(replaceFileId)}?uploadType=multipart&fields=id,name,mimeType,size,md5Checksum,webViewLink,modifiedTime,appProperties`
    : `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,mimeType,size,md5Checksum,webViewLink,modifiedTime,appProperties`;
  const method = replaceFileId ? 'PATCH' : 'POST';

  // Use XMLHttpRequest in browser when progress tracking is requested and default fetch is active
  if (typeof XMLHttpRequest !== 'undefined' && fetchImpl === fetch && onProgress) {
    return await new Promise<DriveFileRecord>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open(method, endpoint, true);
      xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
      xhr.setRequestHeader('Content-Type', `multipart/related; boundary=${boundary}`);
      xhr.upload.onprogress = (ev) => {
        const total = ev.lengthComputable && ev.total > 0 ? ev.total : multipartBlob.size;
        const loaded = Math.min(total, ev.loaded);
        onProgress({
          loadedBytes: loaded,
          totalBytes: total,
          percent: total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0,
        });
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          onProgress({ loadedBytes: blob.size, totalBytes: blob.size, percent: 100 });
          try {
            resolve(JSON.parse(xhr.responseText) as DriveFileRecord);
          } catch {
            reject(new Error('Invalid JSON response from Google Drive upload.'));
          }
        } else if (xhr.status === 401) {
          reject(new DriveAuthExpiredError());
        } else {
          reject(new Error(`Google Drive upload failed (${xhr.status}): ${xhr.responseText.slice(0, 200)}`));
        }
      };
      xhr.onerror = () => reject(new Error('Network error while uploading to Google Drive.'));
      xhr.send(multipartBlob);
    });
  }

  const res = await fetchImpl(endpoint, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartBlob,
  });
  if (!res.ok) {
    throw await parseDriveError(res);
  }
  onProgress?.({ loadedBytes: blob.size, totalBytes: blob.size, percent: 100 });
  return (await res.json()) as DriveFileRecord;
}

/**
 * Google Drive v3 Resumable Upload Protocol for videos, ZIPs, PDFs, and large images.
 * Uploads in 2 MB aligned chunks with 308 Resume Incomplete handling and automatic chunk retry.
 */
export async function uploadFileResumable(params: {
  accessToken: string;
  folderId: string;
  fileName: string;
  blob: Blob;
  mimeType: string;
  appProperties?: Record<string, string>;
  replaceFileId?: string;
  chunkSize?: number;
  signal?: AbortSignal;
  onProgress?: (progress: DriveUploadProgress) => void;
  fetchImpl?: typeof fetch;
}): Promise<DriveFileRecord> {
  const {
    accessToken,
    folderId,
    fileName,
    blob,
    mimeType,
    appProperties,
    replaceFileId,
    chunkSize = RESUMABLE_CHUNK_SIZE,
    signal,
    onProgress,
    fetchImpl = fetch,
  } = params;

  const initUrl = replaceFileId
    ? `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(replaceFileId)}?uploadType=resumable&fields=id,name,mimeType,size,md5Checksum,webViewLink,modifiedTime,appProperties`
    : `${DRIVE_UPLOAD_BASE}/files?uploadType=resumable&fields=id,name,mimeType,size,md5Checksum,webViewLink,modifiedTime,appProperties`;

  const initRes = await fetchImpl(initUrl, {
    method: replaceFileId ? 'PATCH' : 'POST',
    signal,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': mimeType,
      'X-Upload-Content-Length': String(blob.size),
    },
    body: JSON.stringify({
      name: fileName,
      mimeType,
      ...(replaceFileId ? {} : { parents: [folderId] }),
      ...(appProperties ? { appProperties } : {}),
    }),
  });

  if (!initRes.ok) {
    throw await parseDriveError(initRes);
  }

  const uploadSessionUri = initRes.headers.get('Location') || initRes.headers.get('location');
  if (!uploadSessionUri) {
    throw new Error('Google Drive resumable upload did not return a session Location URL.');
  }

  const totalBytes = blob.size;
  if (totalBytes === 0) {
    const emptyRes = await fetchImpl(uploadSessionUri, {
      method: 'PUT',
      signal,
      headers: {
        'Content-Type': mimeType,
        'Content-Length': '0',
      },
      body: blob,
    });
    if (!emptyRes.ok) throw await parseDriveError(emptyRes);
    onProgress?.({ loadedBytes: 0, totalBytes: 0, percent: 100 });
    return (await emptyRes.json()) as DriveFileRecord;
  }

  let offset = 0;
  let retries = 0;
  const maxRetries = 3;

  while (offset < totalBytes) {
    if (signal?.aborted) {
      throw new Error('Google Drive upload cancelled.');
    }

    const endExclusive = Math.min(offset + chunkSize, totalBytes);
    const chunk = blob.slice(offset, endExclusive);
    const contentRange = `bytes ${offset}-${endExclusive - 1}/${totalBytes}`;

    const putRes = await fetchImpl(uploadSessionUri, {
      method: 'PUT',
      signal,
      headers: {
        'Content-Type': mimeType,
        'Content-Range': contentRange,
      },
      body: chunk,
    });

    if (putRes.status === 200 || putRes.status === 201) {
      onProgress?.({ loadedBytes: totalBytes, totalBytes, percent: 100 });
      return (await putRes.json()) as DriveFileRecord;
    }

    if (putRes.status === 308) {
      retries = 0;
      const rangeHeader = putRes.headers.get('Range') || putRes.headers.get('range');
      if (rangeHeader) {
        const match = rangeHeader.match(/bytes=0-(\d+)/);
        offset = match ? Number(match[1]) + 1 : endExclusive;
      } else {
        offset = endExclusive;
      }
      onProgress?.({
        loadedBytes: offset,
        totalBytes,
        percent: Math.min(99, Math.round((offset / totalBytes) * 100)),
      });
      continue;
    }

    if (putRes.status >= 500 && retries < maxRetries) {
      retries += 1;
      await new Promise((r) => setTimeout(r, 400 * retries));
      continue;
    }

    throw await parseDriveError(putRes);
  }

  throw new Error('Google Drive resumable upload ended unexpectedly before completion.');
}

export async function uploadFileToDriveSmart(params: {
  accessToken: string;
  folderId: string;
  fileName: string;
  blob: Blob;
  mimeType: string;
  assetKey?: string;
  forceResumable?: boolean;
  skipDuplicateCheck?: boolean;
  signal?: AbortSignal;
  onProgress?: (progress: DriveUploadProgress) => void;
  fetchImpl?: typeof fetch;
}): Promise<DriveUploadResult> {
  const {
    accessToken,
    folderId,
    fileName,
    blob,
    mimeType,
    assetKey,
    forceResumable = false,
    skipDuplicateCheck = false,
    signal,
    onProgress,
    fetchImpl = fetch,
  } = params;

  const contentHash = await computeBlobSha256(blob);
  let replaceFileId: string | undefined;

  if (!skipDuplicateCheck) {
    const { exactDuplicate, existingByKeyOrName } = await findDuplicateDriveFile(
      accessToken,
      folderId,
      fileName,
      contentHash,
      assetKey,
      fetchImpl
    );
    if (exactDuplicate) {
      onProgress?.({ loadedBytes: blob.size, totalBytes: blob.size, percent: 100 });
      return {
        file: exactDuplicate,
        contentHash,
        sizeBytes: blob.size,
        skippedDuplicate: true,
        uploadMethod: 'duplicate-skip',
      };
    }
    if (existingByKeyOrName) {
      replaceFileId = existingByKeyOrName.id;
    }
  }

  const appProperties: Record<string, string> = {
    contentHash: contentHash.slice(0, 100),
    ...(assetKey ? { mockupAssetKey: assetKey.slice(0, 100) } : {}),
  };

  const useResumable = forceResumable || blob.size >= RESUMABLE_THRESHOLD_BYTES;
  const file = useResumable
    ? await uploadFileResumable({
        accessToken,
        folderId,
        fileName,
        blob,
        mimeType,
        appProperties,
        replaceFileId,
        signal,
        onProgress,
        fetchImpl,
      })
    : await uploadFileMultipart({
        accessToken,
        folderId,
        fileName,
        blob,
        mimeType,
        appProperties,
        replaceFileId,
        onProgress,
        fetchImpl,
      });

  return {
    file,
    contentHash,
    sizeBytes: blob.size,
    skippedDuplicate: false,
    uploadMethod: useResumable ? 'resumable' : 'multipart',
  };
}

export async function downloadDriveFileBlob(
  accessToken: string,
  fileId: string,
  fetchImpl: typeof fetch = fetch
): Promise<Blob> {
  const res = await fetchImpl(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );
  if (!res.ok) {
    throw await parseDriveError(res);
  }
  return await res.blob();
}

export async function deleteDriveFile(
  accessToken: string,
  fileId: string,
  fetchImpl: typeof fetch = fetch
): Promise<void> {
  await driveJsonFetch<void>(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`,
    accessToken,
    { method: 'DELETE' },
    fetchImpl
  );
}
