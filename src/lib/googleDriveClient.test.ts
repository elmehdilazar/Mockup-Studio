import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildProjectDriveFolderName,
  computeBlobSha256,
  DriveAuthExpiredError,
  ensureMockupStudioRootFolder,
  ensureProjectDriveFolder,
  MOCKUP_STUDIO_ROOT_FOLDER_NAME,
  sanitizeDriveFolderName,
  uploadFileResumable,
  uploadFileToDriveSmart,
} from './googleDriveClient';
import { createNewProject } from './projectStorage';

test('sanitizeDriveFolderName and buildProjectDriveFolderName strip invalid Drive characters cleanly', () => {
  assert.equal(sanitizeDriveFolderName('  Acme: /Web* | Studio?  '), 'Acme Web Studio');
  assert.equal(sanitizeDriveFolderName('   ', 'Fallback'), 'Fallback');
  assert.equal(
    buildProjectDriveFolderName('Lumina Portfolio', 'abc12345-6789'),
    'Lumina Portfolio (abc123)'
  );
});

test('ensureMockupStudioRootFolder and ensureProjectDriveFolder create folders when missing and reuse existing ones', async () => {
  const calls: Array<{ url: string; method: string; body?: string }> = [];
  const fakeFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method || 'GET';
    calls.push({ url, method, body: typeof init?.body === 'string' ? init.body : undefined });

    if (method === 'GET' && url.includes('files?q=')) {
      return new Response(JSON.stringify({ files: [] }), { status: 200 });
    }
    if (method === 'POST' && url.includes('/files?fields=')) {
      const payload = JSON.parse(String(init?.body || '{}')) as { name: string };
      return new Response(
        JSON.stringify({
          id: payload.name === MOCKUP_STUDIO_ROOT_FOLDER_NAME ? 'root-folder-1' : 'proj-folder-42',
          name: payload.name,
          mimeType: 'application/vnd.google-apps.folder',
        }),
        { status: 200 }
      );
    }
    return new Response(JSON.stringify({ error: { message: 'Unexpected call' } }), { status: 500 });
  };

  const root = await ensureMockupStudioRootFolder('test-token', undefined, fakeFetch);
  assert.equal(root.id, 'root-folder-1');
  assert.equal(root.name, 'Mockup Studio');

  const projectFolder = await ensureProjectDriveFolder(
    'test-token',
    root.id,
    'proj-abc-123',
    'Acme Website',
    undefined,
    fakeFetch
  );
  assert.equal(projectFolder.id, 'proj-folder-42');
  assert.equal(projectFolder.name, 'Acme Website (projab)');
  assert.equal(calls.filter((c) => c.method === 'POST').length, 2);
});

test('uploadFileToDriveSmart detects identical SHA-256 duplicates and skips redundant upload', async () => {
  const blob = new Blob(['identical-screenshot-bytes'], { type: 'image/png' });
  const hash = await computeBlobSha256(blob);
  let uploadAttempted = false;

  const fakeFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    if ((init?.method || 'GET') === 'GET' && url.includes('files?q=')) {
      return new Response(
        JSON.stringify({
          files: [
            {
              id: 'existing-file-99',
              name: 'screenshot-desktop-active.png',
              mimeType: 'image/png',
              appProperties: {
                contentHash: hash,
                mockupAssetKey: 'shot_active_desktop',
              },
            },
          ],
        }),
        { status: 200 }
      );
    }
    uploadAttempted = true;
    return new Response(JSON.stringify({ id: 'should-not-upload' }), { status: 200 });
  };

  const res = await uploadFileToDriveSmart({
    accessToken: 'test-token',
    folderId: 'proj-folder-42',
    fileName: 'screenshot-desktop-active.png',
    blob,
    mimeType: 'image/png',
    assetKey: 'shot_active_desktop',
    fetchImpl: fakeFetch,
  });

  assert.equal(res.skippedDuplicate, true);
  assert.equal(res.uploadMethod, 'duplicate-skip');
  assert.equal(res.file.id, 'existing-file-99');
  assert.equal(uploadAttempted, false);
});

test('uploadFileResumable streams multi-chunk video uploads across 308 Resume Incomplete responses', async () => {
  const payload = new Uint8Array(640 * 1024);
  for (let i = 0; i < payload.length; i++) payload[i] = i % 251;
  const blob = new Blob([payload], { type: 'video/mp4' });

  const rangesSeen: string[] = [];
  const progressPercentages: number[] = [];

  const fakeFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method || 'GET';
    if (method === 'POST' && url.includes('uploadType=resumable')) {
      return new Response(null, {
        status: 200,
        headers: { Location: 'https://upload.example.test/session-123' },
      });
    }
    if (method === 'PUT' && url === 'https://upload.example.test/session-123') {
      const headers = new Headers(init?.headers);
      const range = headers.get('Content-Range') || '';
      rangesSeen.push(range);
      const match = range.match(/bytes (\d+)-(\d+)\/(\d+)/);
      assert.ok(match);
      const end = Number(match[2]);
      const total = Number(match[3]);
      if (end + 1 < total) {
        return new Response(null, {
          status: 308,
          headers: { Range: `bytes=0-${end}` },
        });
      }
      return new Response(
        JSON.stringify({
          id: 'drive-video-777',
          name: 'presentation.mp4',
          mimeType: 'video/mp4',
          size: String(total),
        }),
        { status: 200 }
      );
    }
    return new Response('unexpected', { status: 500 });
  };

  const file = await uploadFileResumable({
    accessToken: 'test-token',
    folderId: 'proj-folder-42',
    fileName: 'presentation.mp4',
    blob,
    mimeType: 'video/mp4',
    chunkSize: 256 * 1024,
    onProgress: (p) => progressPercentages.push(p.percent),
    fetchImpl: fakeFetch,
  });

  assert.equal(file.id, 'drive-video-777');
  assert.equal(rangesSeen.length, 3);
  assert.equal(progressPercentages[progressPercentages.length - 1], 100);
});

test('Drive 401 responses throw DriveAuthExpiredError so UI can refresh authorization cleanly', async () => {
  const fakeFetch: typeof fetch = async () =>
    new Response(JSON.stringify({ error: { message: 'Invalid Credentials' } }), { status: 401 });

  await assert.rejects(
    () => ensureMockupStudioRootFolder('expired-token', undefined, fakeFetch),
    (err: unknown) => err instanceof DriveAuthExpiredError && err.statusCode === 401
  );
});

test('Remotion pre-render asset hydration uses IndexedDB cache first and downloads missing screenshots from Drive once', async () => {
  // Import dynamically to avoid requiring browser DOM globals at module load
  const { hydrateProjectScreenshotsForRemotion } = await import('./cloudProjectSync');
  const project = createNewProject('Hydration Test', 'https://example.com');
  project.screenshots = {
    desktop: {
      device: 'desktop',
      dataUrl: '',
      driveFileId: 'drive-cached-desktop',
      source: 'captured',
      width: 1920,
      height: 1080,
      capturedAt: Date.now(),
    },
    smartphone: {
      device: 'smartphone',
      dataUrl: '',
      driveFileId: 'drive-remote-mobile',
      source: 'captured',
      width: 390,
      height: 844,
      capturedAt: Date.now(),
    },
  };

  const localCache = new Map<string, { dataUrl: string }>([
    ['drive-cached-desktop', { dataUrl: 'data:image/png;base64,CACHED_DESKTOP' }],
  ]);
  const driveDownloads: string[] = [];

  const result = await hydrateProjectScreenshotsForRemotion(project, {
    readCache: async (id) => localCache.get(id) ?? null,
    writeCache: async (entry) => {
      localCache.set(entry.driveFileId, { dataUrl: entry.dataUrl });
      return true;
    },
    fetchFromDrive: async (id) => {
      driveDownloads.push(id);
      return {
        dataUrl: 'data:image/png;base64,DOWNLOADED_MOBILE',
        mimeType: 'image/png',
        sizeBytes: 1234,
      };
    },
  });

  assert.equal(result.hydratedFromCache, 1);
  assert.equal(result.hydratedFromDrive, 1);
  assert.deepEqual(driveDownloads, ['drive-remote-mobile']);
  assert.equal(result.project.screenshots.desktop?.dataUrl, 'data:image/png;base64,CACHED_DESKTOP');
  assert.equal(result.project.screenshots.smartphone?.dataUrl, 'data:image/png;base64,DOWNLOADED_MOBILE');
  assert.equal(localCache.get('drive-remote-mobile')?.dataUrl, 'data:image/png;base64,DOWNLOADED_MOBILE');
});
