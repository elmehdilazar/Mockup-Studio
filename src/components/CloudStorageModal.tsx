import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudDownload,
  CloudOff,
  CloudUpload,
  Download,
  ExternalLink,
  FileArchive,
  FileAudio,
  FileImage,
  FileJson,
  FileText,
  Film,
  FolderOpen,
  HardDrive,
  Loader2,
  LogOut,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  autoSyncController,
  computeProjectSyncStatus,
  PROJECT_SYNC_STATUS_LABELS,
  type AutoSyncSnapshot,
} from '../lib/autoSyncEngine';
import {
  CloudSyncStageError,
  deleteCloudAssetFromDriveAndFirestore,
  downloadCloudAssetToBrowser,
  getOrCreateUserCloudProfile,
  listCloudProjectAssets,
  listCloudProjects,
  restoreProjectFromCloudWithReport,
  restoreVideoFromDriveToBlob,
  syncProjectToCloud,
  updateUserCloudProfile,
  uploadProjectArtifactToDrive,
  type CloudProjectAssetDoc,
  type CloudProjectDoc,
  type CloudSyncProgress,
  type MissingCloudAssetReport,
} from '../lib/cloudProjectSync';
import {
  connectGoogleDrive,
  disconnectGoogleDrive,
  ensureValidDriveAccessToken,
  getCachedDriveAccessToken,
  getDriveAuthSnapshot,
  getFirebaseProjectInfo,
  subscribeDriveAuth,
  testFirestoreConnection,
  type DriveAuthSnapshot,
} from '../lib/firebaseClient';
import {
  formatBytesCompact,
  getDriveStorageQuota,
  type DriveStorageQuotaInfo,
} from '../lib/googleDriveClient';
import {
  countProjectScreenshots,
  deleteVideoLibraryRecord,
  getLocalStorageBreakdown,
  getVideoLibraryBlob,
  listVideoLibrary,
  saveVideoLibraryRecord,
  type LocalStorageBreakdown,
} from '../lib/projectStorage';
import { inspectVideoBinaryBytes } from '../lib/videoContainerInspector';
import type { GeneratedVideoRecord, MockupProject, ProjectSyncStatus } from '../types/mockup';

interface CloudStorageModalProps {
  isOpen: boolean;
  onClose: () => void;
  projects: MockupProject[];
  activeProject: MockupProject;
  autoSyncSnapshot: AutoSyncSnapshot;
  onProjectUpdated: (updated: MockupProject) => void;
  onRestoreProject: (restored: MockupProject) => void;
  onToggleCloudVideoStorage: (enabled: boolean) => void;
  onToggleAutoSync: (enabled: boolean) => void;
}

type ModalTab = 'overview' | 'projects' | 'videos' | 'restore';

function GoogleLogoSvg() {
  return (
    <svg
      version="1.1"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      className="w-4 h-4 shrink-0"
      aria-hidden="true"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
      <path fill="none" d="M0 0h48v48H0z" />
    </svg>
  );
}

function AssetIcon({ category }: { category: CloudProjectAssetDoc['category'] }) {
  switch (category) {
    case 'video':
      return <Film className="w-3.5 h-3.5 text-indigo-400 shrink-0" aria-hidden="true" />;
    case 'pdf':
      return <FileText className="w-3.5 h-3.5 text-rose-400 shrink-0" aria-hidden="true" />;
    case 'zip':
      return <FileArchive className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />;
    case 'backup':
      return <FileJson className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />;
    case 'audio':
      return <FileAudio className="w-3.5 h-3.5 text-purple-400 shrink-0" aria-hidden="true" />;
    case 'brand-logo':
    case 'brand-asset':
      return <Sparkles className="w-3.5 h-3.5 text-cyan-400 shrink-0" aria-hidden="true" />;
    default:
      return <FileImage className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />;
  }
}

function SyncStatusBadge({ status }: { status: ProjectSyncStatus }) {
  const styles: Record<ProjectSyncStatus, string> = {
    synced: 'border-emerald-500/35 bg-emerald-950/35 text-emerald-300',
    uploading: 'border-blue-500/40 bg-blue-950/40 text-blue-300',
    'pending-sync': 'border-amber-500/35 bg-amber-950/35 text-amber-300',
    'auth-required': 'border-amber-500/45 bg-amber-950/45 text-amber-200',
    'sync-failed': 'border-red-500/40 bg-red-950/40 text-red-300',
    offline: 'border-zinc-700 bg-zinc-900 text-zinc-300',
    'saved-locally': 'border-zinc-700/80 bg-zinc-900/80 text-zinc-300',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-medium whitespace-nowrap ${styles[status]}`}
    >
      {status === 'uploading' && <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />}
      {status === 'offline' && <WifiOff className="w-3 h-3" aria-hidden="true" />}
      {status === 'synced' && <CheckCircle2 className="w-3 h-3" aria-hidden="true" />}
      {(status === 'sync-failed' || status === 'auth-required') && (
        <AlertTriangle className="w-3 h-3" aria-hidden="true" />
      )}
      {PROJECT_SYNC_STATUS_LABELS[status]}
    </span>
  );
}

function formatCloudSyncError(err: unknown, fallback: string): string {
  if (err instanceof CloudSyncStageError) {
    const label =
      err.source === 'drive'
        ? 'Google Drive'
        : err.source === 'firestore'
          ? 'Firestore'
          : err.source === 'ownership'
            ? 'Firestore Ownership'
            : err.source === 'validation'
              ? 'Firestore Validation'
              : err.source === 'conflict'
                ? 'Sync Conflict'
                : 'Authentication';
    return `${label} (${err.stage}): ${err.message}`;
  }
  if (err instanceof Error) {
    const msg = err.message.trim();
    if (msg.startsWith('{') && msg.endsWith('}')) {
      try {
        const parsed = JSON.parse(msg) as {
          error?: string;
          operationType?: string;
          path?: string;
        };
        if (parsed.error && parsed.operationType) {
          return `Firestore ${parsed.operationType} error${parsed.path ? ` on ${parsed.path}` : ''}: ${parsed.error}`;
        }
      } catch {
        // Fall through
      }
    }
    return msg || fallback;
  }
  return fallback;
}

function formatShortTimestamp(ts: number | null | undefined): string {
  if (!ts || !Number.isFinite(ts)) return 'Never';
  const d = new Date(ts);
  return `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

export function CloudStorageModal({
  isOpen,
  onClose,
  projects,
  activeProject,
  autoSyncSnapshot,
  onProjectUpdated,
  onRestoreProject,
  onToggleCloudVideoStorage,
  onToggleAutoSync,
}: CloudStorageModalProps) {
  const [authSnap, setAuthSnap] = useState<DriveAuthSnapshot>(() => getDriveAuthSnapshot());
  const [tab, setTab] = useState<ModalTab>('overview');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [progress, setProgress] = useState<CloudSyncProgress | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [missingRestoreReport, setMissingRestoreReport] = useState<MissingCloudAssetReport[]>([]);

  const [driveQuota, setDriveQuota] = useState<DriveStorageQuotaInfo | null>(null);
  const [rootFolderId, setRootFolderId] = useState<string | null>(null);
  const [cloudProjects, setCloudProjects] = useState<CloudProjectDoc[]>([]);
  const [projectAssets, setProjectAssets] = useState<CloudProjectAssetDoc[]>([]);
  const [videoLibrary, setVideoLibrary] = useState<GeneratedVideoRecord[]>([]);
  const [localBreakdown, setLocalBreakdown] = useState<LocalStorageBreakdown>({
    projectCount: projects.length,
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
  });

  // Inline video preview player state
  const [previewVideo, setPreviewVideo] = useState<{
    record: GeneratedVideoRecord;
    objectUrl: string;
  } | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  // Explicit confirmation dialogs for destructive actions
  const [confirmDeleteAsset, setConfirmDeleteAsset] = useState<CloudProjectAssetDoc | null>(null);
  const [confirmDeleteVideo, setConfirmDeleteVideo] = useState<GeneratedVideoRecord | null>(null);

  const projectInfo = getFirebaseProjectInfo();

  const revokePreviewUrl = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewVideo(null);
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, []);

  const refreshLocalMetrics = useCallback(async () => {
    const [breakdown, videos] = await Promise.all([
      getLocalStorageBreakdown(),
      listVideoLibrary(),
    ]);
    setLocalBreakdown(breakdown);
    setVideoLibrary(videos);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const unsub = subscribeDriveAuth(setAuthSnap);
    void testFirestoreConnection();
    void refreshLocalMetrics();
    return unsub;
  }, [isOpen, refreshLocalMetrics]);

  const refreshCloudState = useCallback(
    async (explicitToken?: string) => {
      await refreshLocalMetrics();
      const uid = authSnap.user?.uid;
      if (!uid) return;
      try {
        const [profile, projectsList] = await Promise.all([
          getOrCreateUserCloudProfile(uid).catch(() => null),
          listCloudProjects(uid).catch(() => []),
        ]);

        const isSyncedInCloud =
          Boolean(activeProject.cloudSync?.driveFolderId) ||
          projectsList.some((p) => p.id === activeProject.id);
        const assetsList = isSyncedInCloud
          ? await listCloudProjectAssets(uid, activeProject.id).catch(() => [])
          : [];

        if (profile?.driveRootFolderId) setRootFolderId(profile.driveRootFolderId);
        setCloudProjects(projectsList);
        setProjectAssets(assetsList);

        const token = explicitToken || getCachedDriveAccessToken();
        if (token) {
          const quota = await getDriveStorageQuota(token).catch(() => null);
          if (quota) setDriveQuota(quota);
        }
      } catch (err) {
        setErrorMessage(formatCloudSyncError(err, 'Unable to refresh cloud metadata.'));
      }
    },
    [authSnap.user?.uid, activeProject.id, activeProject.cloudSync?.driveFolderId, refreshLocalMetrics]
  );

  useEffect(() => {
    if (!isOpen || !authSnap.user) return;
    void refreshCloudState();
  }, [isOpen, authSnap.user?.uid, activeProject.id, refreshCloudState]);

  const getStatusForProject = useCallback(
    (proj: MockupProject): ProjectSyncStatus =>
      computeProjectSyncStatus({
        project: proj,
        queueItems: autoSyncSnapshot.queue,
        isOnline: autoSyncSnapshot.isOnline,
        isSignedIn: Boolean(authSnap.user?.emailVerified),
        hasDriveToken: authSnap.hasDriveToken,
        autoSyncEnabled: autoSyncSnapshot.autoSyncEnabled,
        activeUploadingProjectId: autoSyncSnapshot.activeProjectId,
      }),
    [autoSyncSnapshot, authSnap.user?.emailVerified, authSnap.hasDriveToken]
  );

  const projectStatuses = useMemo(
    () => projects.map((p) => ({ project: p, status: getStatusForProject(p) })),
    [projects, getStatusForProject]
  );

  if (!isOpen) return null;

  const activeSyncStatus = getStatusForProject(activeProject);
  const pendingUploadsCount = autoSyncSnapshot.queue.filter(
    (q) => q.status === 'pending' || q.status === 'running'
  ).length;
  const failedUploadsCount = autoSyncSnapshot.queue.filter((q) => q.status === 'failed').length;
  const unsyncedProjectCount = projectStatuses.filter((item) => item.status !== 'synced').length;

  const latestSyncAt = projects.reduce<number | null>((maxTs, p) => {
    const ts = p.cloudSync?.lastSyncedAt || 0;
    return ts > (maxTs || 0) ? ts : maxTs;
  }, autoSyncSnapshot.lastCompletedAt);

  const handleConnect = async (forceConsent = false) => {
    setBusyAction('connect');
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const { user, accessToken } = await connectGoogleDrive({ forceConsent });
      autoSyncController.notifyAuthChanged();
      setStatusMessage(
        `Connected to Google Drive as ${user.email || user.displayName || 'Google User'}.`
      );
      await refreshCloudState(accessToken);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Google Drive authorization was cancelled or blocked by popup settings.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleRefreshToken = async () => {
    setBusyAction('refresh');
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const token = await ensureValidDriveAccessToken(true);
      autoSyncController.notifyAuthChanged();
      setStatusMessage('Google Drive access token refreshed. Resuming any pending uploads.');
      await refreshCloudState(token);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to refresh Drive access token.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleDisconnect = async () => {
    setBusyAction('disconnect');
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await disconnectGoogleDrive();
      setDriveQuota(null);
      setCloudProjects([]);
      setProjectAssets([]);
      setRootFolderId(null);
      setStatusMessage(
        'Disconnected Google Drive. All your local projects, Blob screenshots, and Video Library remain safe in IndexedDB.'
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to disconnect Google Drive.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncProject = async (target: MockupProject, forceOverwrite = false) => {
    setBusyAction(`sync:${target.id}`);
    setErrorMessage(null);
    setStatusMessage(null);
    setProgress({
      stage: `Starting Google Drive sync for "${target.name}"…`,
      completedFiles: 0,
      totalFiles: 1,
      percent: 5,
    });
    try {
      const result = await syncProjectToCloud(target, {
        allowInteractiveAuth: true,
        checkConflict: !forceOverwrite,
        forceOverwrite,
        onProgress: (p) => setProgress(p),
      });
      await autoSyncController.clearProjectFromQueue(target.id);
      onProjectUpdated(result.project);
      setRootFolderId(result.rootFolderId);
      setStatusMessage(
        `Synced "${target.name}" to "Mockup Studio / ${result.projectFolderName}" (${result.uploadedCount} uploaded, ${result.skippedDuplicateCount} duplicates skipped${result.brandAssetsSyncedCount > 0 ? `, ${result.brandAssetsSyncedCount} brand asset synced` : ''}).`
      );
      await refreshCloudState();
    } catch (err) {
      setErrorMessage(formatCloudSyncError(err, 'Project sync failed.'));
    } finally {
      setBusyAction(null);
      setProgress(null);
    }
  };

  const handleRestoreCloudProject = async (projectId: string, projectName: string) => {
    setBusyAction(`restore:${projectId}`);
    setErrorMessage(null);
    setStatusMessage(null);
    setMissingRestoreReport([]);
    setProgress({
      stage: `Restoring "${projectName}" from Google Drive…`,
      completedFiles: 0,
      totalFiles: 1,
      percent: 10,
    });
    try {
      const result = await restoreProjectFromCloudWithReport(projectId, {
        onProgress: (p) => setProgress(p),
      });
      await autoSyncController.clearProjectFromQueue(result.project.id);
      onRestoreProject(result.project);
      await refreshLocalMetrics();
      setMissingRestoreReport(result.missingAssets);
      setStatusMessage(
        `Restored "${result.project.name}" (${result.restoredScreenshotCount} screenshot set${result.restoredScreenshotCount === 1 ? '' : 's'}, ${result.restoredBrandAssetCount} brand asset${result.restoredBrandAssetCount === 1 ? '' : 's'}${result.restoredVideoCount > 0 ? `, ${result.restoredVideoCount} cloud video linked` : ''}).`
      );
    } catch (err) {
      setErrorMessage(formatCloudSyncError(err, 'Failed to restore project from Google Drive.'));
    } finally {
      setBusyAction(null);
      setProgress(null);
    }
  };

  const handleDownloadAsset = async (asset: CloudProjectAssetDoc) => {
    setBusyAction(`dl:${asset.id}`);
    setErrorMessage(null);
    try {
      await downloadCloudAssetToBrowser(asset);
      setStatusMessage(`Downloaded "${asset.name}" from Google Drive.`);
    } catch (err) {
      setErrorMessage(formatCloudSyncError(err, 'Failed to download file from Google Drive.'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmDeleteAsset = async () => {
    if (!confirmDeleteAsset) return;
    const target = confirmDeleteAsset;
    setConfirmDeleteAsset(null);
    setBusyAction(`del:${target.id}`);
    setErrorMessage(null);
    try {
      await deleteCloudAssetFromDriveAndFirestore(activeProject.id, target);
      setProjectAssets((prev) => prev.filter((item) => item.id !== target.id));
      setStatusMessage(`Deleted "${target.name}" from Google Drive and project index.`);
    } catch (err) {
      setErrorMessage(formatCloudSyncError(err, 'Failed to delete file from Google Drive.'));
    } finally {
      setBusyAction(null);
    }
  };

  const handlePreviewLibraryVideo = async (record: GeneratedVideoRecord) => {
    setBusyAction(`vplay:${record.id}`);
    setErrorMessage(null);
    try {
      revokePreviewUrl();
      let blob = await getVideoLibraryBlob(record);
      if (!blob && record.driveFileId) {
        const restored = await restoreVideoFromDriveToBlob(record);
        blob = restored.blob;
        await refreshLocalMetrics();
      }
      if (!blob) {
        throw new Error(
          'Local video file is no longer cached in this browser and has no Google Drive backup.'
        );
      }
      const objectUrl = URL.createObjectURL(blob);
      previewUrlRef.current = objectUrl;
      setPreviewVideo({ record, objectUrl });
    } catch (err) {
      setErrorMessage(formatCloudSyncError(err, 'Unable to preview generated video.'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadLibraryVideo = async (record: GeneratedVideoRecord) => {
    setBusyAction(`vdl:${record.id}`);
    setErrorMessage(null);
    try {
      let blob = await getVideoLibraryBlob(record);
      if (!blob && record.driveFileId) {
        const restored = await restoreVideoFromDriveToBlob(record);
        blob = restored.blob;
        await refreshLocalMetrics();
      }
      if (!blob) {
        throw new Error('Video file is unavailable locally and not backed up to Google Drive.');
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = record.filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
      setStatusMessage(`Downloaded "${record.filename}" (${formatBytesCompact(blob.size)}).`);
    } catch (err) {
      setErrorMessage(formatCloudSyncError(err, 'Failed to download video.'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleUploadLibraryVideo = async (record: GeneratedVideoRecord) => {
    setBusyAction(`vup:${record.id}`);
    setErrorMessage(null);
    try {
      const blob = await getVideoLibraryBlob(record);
      if (!blob) {
        throw new Error('Local video Blob not found in IndexedDB.');
      }
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const inspection = inspectVideoBinaryBytes(bytes, record.format);
      if (!inspection.valid) {
        throw new Error(
          `Video binary failed integrity validation: ${inspection.reason || 'incomplete container'}`
        );
      }
      const ownerProject = projects.find((p) => p.id === record.projectId) || activeProject;
      const res = await uploadProjectArtifactToDrive({
        project: ownerProject,
        blob,
        fileName: record.filename,
        mimeType: record.mimeType || 'video/mp4',
        category: 'video',
        width: record.width,
        height: record.height,
      });
      await saveVideoLibraryRecord(
        {
          ...record,
          driveFileId: res.asset.driveFileId,
          driveFolderId: res.projectFolderId,
          webViewLink: res.asset.webViewLink,
          contentHash: res.asset.contentHash,
          backupStatus: 'synced',
          lastError: undefined,
        },
        blob
      );
      await refreshCloudState();
      setStatusMessage(`Saved "${record.filename}" to Google Drive.`);
    } catch (err) {
      setErrorMessage(formatCloudSyncError(err, 'Failed to save video to Google Drive.'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmDeleteVideo = async () => {
    if (!confirmDeleteVideo) return;
    const target = confirmDeleteVideo;
    setConfirmDeleteVideo(null);
    if (previewVideo?.record.id === target.id) {
      revokePreviewUrl();
    }
    await deleteVideoLibraryRecord(target.id);
    await refreshLocalMetrics();
    setStatusMessage(`Removed "${target.filename}" from local Video Library.`);
  };

  const handleToggleProjectVideoStorage = async (enabled: boolean) => {
    onToggleCloudVideoStorage(enabled);
    if (authSnap.user) {
      void updateUserCloudProfile(authSnap.user.uid, { autoSyncVideos: enabled }).catch(() => {});
    }
  };

  const handleToggleAutoSyncCheckbox = (enabled: boolean) => {
    onToggleAutoSync(enabled);
    if (authSnap.user) {
      void updateUserCloudProfile(authSnap.user.uid, { autoSyncEnabled: enabled }).catch(() => {});
    }
  };

  const activeShotCount = activeProject.screenshotCount ?? countProjectScreenshots(activeProject);
  const quotaPct =
    driveQuota?.limitBytes && driveQuota.usageBytes !== null
      ? Math.min(100, Math.round((driveQuota.usageBytes / driveQuota.limitBytes) * 100))
      : null;

  const activeProgress = progress || autoSyncSnapshot.activeProgress;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cloud-storage-modal-title"
    >
      <div className="w-full max-w-4xl rounded-xl border border-zinc-800 bg-[#111114] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-lg border border-zinc-800 bg-zinc-950 flex items-center justify-center shrink-0">
              <Cloud className="w-4 h-4 text-blue-400" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="cloud-storage-modal-title"
                className="text-base font-semibold text-zinc-100 truncate"
              >
                Storage &amp; Synchronization Dashboard
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5 truncate">
                IndexedDB v3 binary Blobs locally · Firestore metadata · Google Drive originals
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              revokePreviewUrl();
              onClose();
            }}
            aria-label="Close storage and synchronization dashboard"
            className="h-8 w-8 rounded-lg hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Connection & Account Bar */}
        <div className="px-5 py-3 border-b border-zinc-800/80 bg-[#0C0C0F] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {authSnap.user ? (
              <>
                <span
                  className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                    !autoSyncSnapshot.isOnline
                      ? 'bg-zinc-500'
                      : authSnap.hasDriveToken
                        ? 'bg-emerald-400'
                        : 'bg-amber-400'
                  }`}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-zinc-100 truncate">
                    {authSnap.user.displayName || authSnap.user.email || 'Connected Google Account'}
                  </div>
                  <div className="text-[11px] text-zinc-400 truncate">
                    {authSnap.user.email} ·{' '}
                    {!autoSyncSnapshot.isOnline
                      ? 'Offline — changes queued locally'
                      : authSnap.hasDriveToken
                        ? 'Google Drive Connected (drive.file)'
                        : 'Authorization required — reconnect Drive to upload'}
                  </div>
                </div>
              </>
            ) : (
              <>
                <CloudOff className="w-4 h-4 text-zinc-500 shrink-0" aria-hidden="true" />
                <div>
                  <div className="text-xs font-semibold text-zinc-200">
                    Google Drive Disconnected (Local IndexedDB Mode Active)
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    All local projects, lossless Blob screenshots, exports, and Remotion videos work offline.
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!authSnap.user ? (
              <button
                type="button"
                onClick={() => void handleConnect(false)}
                disabled={busyAction !== null}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white hover:bg-zinc-100 text-zinc-900 text-xs font-semibold shadow-sm transition-colors cursor-pointer disabled:opacity-60"
              >
                {busyAction === 'connect' ? (
                  <Loader2 className="w-4 h-4 animate-spin text-zinc-700" aria-hidden="true" />
                ) : (
                  <GoogleLogoSvg />
                )}
                <span>Sign in with Google &amp; Connect Drive</span>
              </button>
            ) : (
              <>
                {!authSnap.hasDriveToken && (
                  <button
                    type="button"
                    onClick={() => void handleRefreshToken()}
                    disabled={busyAction !== null}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {busyAction === 'refresh' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    Reconnect Google Drive
                  </button>
                )}
                {rootFolderId && (
                  <a
                    href={`https://drive.google.com/drive/folders/${encodeURIComponent(rootFolderId)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white text-xs font-medium"
                  >
                    <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                    Mockup Studio
                    <ExternalLink className="w-3 h-3 text-zinc-500" aria-hidden="true" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => void handleDisconnect()}
                  disabled={busyAction !== null}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-red-950/50 hover:border-red-500/40 text-zinc-300 hover:text-red-200 text-xs font-medium transition-colors cursor-pointer disabled:opacity-60"
                >
                  {busyAction === 'disconnect' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  Disconnect
                </button>
              </>
            )}
          </div>
        </div>

        {/* Storage & Sync Metrics Grid */}
        <div className="px-5 py-3 border-b border-zinc-800/80 grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-[#101014]">
          <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/70 px-3 py-2">
            <div className="text-[11px] text-zinc-400">Projects (Local / Cloud)</div>
            <div className="mt-0.5 text-sm font-semibold font-mono tabular-nums text-zinc-100">
              {projects.length} local · {authSnap.user ? cloudProjects.length : '—'} cloud
            </div>
            <div className="text-[10px] text-zinc-500 mt-0.5">
              {unsyncedProjectCount} unsynchronized
            </div>
          </div>

          <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/70 px-3 py-2">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span>Local IndexedDB</span>
              <HardDrive className="w-3 h-3 text-emerald-400" aria-hidden="true" />
            </div>
            <div className="mt-0.5 text-sm font-semibold font-mono tabular-nums text-zinc-100">
              {formatBytesCompact(localBreakdown.totalTrackedBytes)}
            </div>
            <div className="text-[10px] text-zinc-500 mt-0.5 truncate">
              {localBreakdown.screenshotBlobCount} Blob shot{localBreakdown.screenshotBlobCount === 1 ? '' : 's'}
              {localBreakdown.quotaBytes
                ? ` · ${formatBytesCompact(localBreakdown.quotaBytes)} quota`
                : ''}
            </div>
          </div>

          <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/70 px-3 py-2">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span>Google Drive</span>
              <Cloud className="w-3 h-3 text-blue-400" aria-hidden="true" />
            </div>
            <div className="mt-0.5 text-sm font-semibold font-mono tabular-nums text-zinc-100 truncate">
              {driveQuota && driveQuota.usageBytes !== null
                ? driveQuota.limitBytes
                  ? `${formatBytesCompact(driveQuota.usageBytes)} / ${formatBytesCompact(driveQuota.limitBytes)}`
                  : `${formatBytesCompact(driveQuota.usageBytes)} used`
                : authSnap.hasDriveToken
                  ? 'Connected'
                  : 'Not connected'}
            </div>
            {quotaPct !== null ? (
              <div className="mt-1 h-1 rounded-full bg-zinc-800 overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    quotaPct > 90 ? 'bg-red-500' : quotaPct > 75 ? 'bg-amber-500' : 'bg-blue-500'
                  }`}
                  style={{ width: `${quotaPct}%` }}
                />
              </div>
            ) : (
              <div className="text-[10px] text-zinc-500 mt-0.5">Scope: drive.file</div>
            )}
          </div>

          <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/70 px-3 py-2">
            <div className="text-[11px] text-zinc-400">Videos &amp; Sync Queue</div>
            <div className="mt-0.5 text-sm font-semibold font-mono tabular-nums text-zinc-100">
              {videoLibrary.length} video{videoLibrary.length === 1 ? '' : 's'} · {pendingUploadsCount} queued
            </div>
            <div className="text-[10px] text-zinc-500 mt-0.5 truncate">
              {failedUploadsCount > 0
                ? `${failedUploadsCount} failed`
                : `Last sync: ${formatShortTimestamp(latestSyncAt)}`}
            </div>
          </div>
        </div>

        {/* Live Progress / Auth Required / Status / Error Banners */}
        {activeProgress && (
          <div className="px-5 py-2.5 border-b border-blue-500/30 bg-blue-950/30 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-blue-100">
              <span className="inline-flex items-center gap-2 truncate">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400 shrink-0" aria-hidden="true" />
                <span className="truncate">{activeProgress.stage}</span>
              </span>
              <span className="font-mono tabular-nums shrink-0">{activeProgress.percent}%</span>
            </div>
            <div className="h-1.5 rounded-full bg-zinc-900 overflow-hidden">
              <div
                className="h-full bg-blue-500 transition-all duration-200"
                style={{ width: `${activeProgress.percent}%` }}
              />
            </div>
          </div>
        )}

        {autoSyncSnapshot.authRequiredReason && !activeProgress && (
          <div className="px-5 py-2.5 border-b border-amber-500/35 bg-amber-950/30 text-amber-100 text-xs flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
              <span>{autoSyncSnapshot.authRequiredReason}</span>
            </span>
            <button
              type="button"
              onClick={() => void (authSnap.user ? handleRefreshToken() : handleConnect(false))}
              disabled={busyAction !== null}
              className="px-2.5 py-1 rounded-md bg-amber-500 hover:bg-amber-400 text-zinc-950 text-[11px] font-semibold cursor-pointer"
            >
              Reconnect Google Drive
            </button>
          </div>
        )}

        {statusMessage && !activeProgress && (
          <div className="px-5 py-2.5 border-b border-emerald-500/30 bg-emerald-950/25 text-emerald-200 text-xs flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
              <span>{statusMessage}</span>
            </span>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              className="text-emerald-300/70 hover:text-emerald-100 cursor-pointer"
              aria-label="Dismiss status message"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {errorMessage && (
          <div className="px-5 py-2.5 border-b border-red-500/30 bg-red-950/30 text-red-200 text-xs flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2">
              <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" aria-hidden="true" />
              <span>{errorMessage}</span>
            </span>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="text-red-300/70 hover:text-red-100 cursor-pointer"
              aria-label="Dismiss error message"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Sub-navigation Tabs */}
        <div
          role="tablist"
          aria-label="Storage and Sync Dashboard Tabs"
          className="px-5 pt-2.5 border-b border-zinc-800 flex items-center gap-1.5 bg-[#0E0E12] overflow-x-auto"
        >
          {(
            [
              { id: 'overview', label: `Overview & Sync` },
              { id: 'projects', label: `Projects Status (${projects.length})` },
              { id: 'videos', label: `Generated Videos (${videoLibrary.length})` },
              { id: 'restore', label: `Cloud Restore (${cloudProjects.length})` },
            ] as Array<{ id: ModalTab; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                tab === item.id
                  ? 'border-blue-500 text-white'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {tab === 'overview' && (
            <>
              {/* Active Project Conflict Banner */}
              {activeProject.cloudSync?.conflictDetectedAt && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-4 space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="text-xs text-amber-100 space-y-1">
                      <div className="font-semibold">
                        Cross-Device Sync Conflict Detected for &ldquo;{activeProject.name}&rdquo;
                      </div>
                      <p className="text-amber-200/85">
                        A newer version was saved in Firestore (
                        {formatShortTimestamp(activeProject.cloudSync.remoteUpdatedAt)}) since this
                        browser last synced. Automatic overwrite was paused to protect your work.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pl-6">
                    <button
                      type="button"
                      onClick={() => void handleSyncProject(activeProject, true)}
                      disabled={busyAction !== null}
                      className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                    >
                      Keep Local &amp; Overwrite Cloud
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleRestoreCloudProject(activeProject.id, activeProject.name)
                      }
                      disabled={busyAction !== null}
                      className="px-3 py-1.5 rounded-lg border border-amber-400/40 bg-zinc-900 hover:bg-zinc-800 text-amber-100 text-xs font-medium cursor-pointer"
                    >
                      Restore Cloud Version
                    </button>
                  </div>
                </div>
              )}

              {/* Active Project Sync & Settings Card */}
              <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-4 space-y-3.5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-zinc-100 truncate">
                        {activeProject.name}
                      </span>
                      <SyncStatusBadge status={activeSyncStatus} />
                    </div>
                    <div className="text-xs text-zinc-400 flex flex-wrap items-center gap-2">
                      <span>{activeShotCount}/4 original screenshots</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {activeProject.cloudSync?.driveFolderName
                          ? `Drive: Mockup Studio / ${activeProject.cloudSync.driveFolderName}`
                          : 'Auto-creates folder inside "Mockup Studio"'}
                      </span>
                      {activeProject.cloudSync?.lastSyncedAt && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Last sync: {formatShortTimestamp(activeProject.cloudSync.lastSyncedAt)}</span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {activeProject.cloudSync?.driveFolderId && (
                      <a
                        href={`https://drive.google.com/drive/folders/${encodeURIComponent(
                          activeProject.cloudSync.driveFolderId
                        )}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-xs font-medium"
                      >
                        Open Folder
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleSyncProject(activeProject, false)}
                      disabled={!authSnap.user || busyAction !== null}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      {busyAction === `sync:${activeProject.id}` ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      Backup &amp; Sync to Drive
                    </button>
                  </div>
                </div>

                {/* Automatic Cloud Sync Toggle (Opt-In) */}
                <label className="flex items-center justify-between gap-3 pt-3 border-t border-zinc-800/80 cursor-pointer">
                  <div>
                    <div className="text-xs font-medium text-zinc-200">
                      Automatic Cloud Synchronization (Debounced + Screenshot Auto-Backup)
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      Automatically syncs edited project settings, storyboards, brand assets, and newly captured screenshots with SHA-256 duplicate detection and offline queue recovery.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={autoSyncSnapshot.autoSyncEnabled}
                    onChange={(e) => handleToggleAutoSyncCheckbox(e.target.checked)}
                    className="h-4 w-4 accent-blue-600 rounded cursor-pointer shrink-0 [color-scheme:dark]"
                  />
                </label>

                {/* Optional Automatic Video Backup Toggle (OFF by default) */}
                <label className="flex items-center justify-between gap-3 pt-3 border-t border-zinc-800/80 cursor-pointer">
                  <div>
                    <div className="text-xs font-medium text-zinc-200">
                      Optional Automatic Video Backup to Google Drive
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      Off by default to conserve Drive space. When enabled, validated MP4 renders automatically back up via chunked resumable upload after rendering.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(activeProject.cloudSync?.cloudVideoStorageEnabled)}
                    onChange={(e) => void handleToggleProjectVideoStorage(e.target.checked)}
                    className="h-4 w-4 accent-blue-600 rounded cursor-pointer shrink-0 [color-scheme:dark]"
                  />
                </label>
              </div>

              {/* Persistent Synchronization Queue */}
              {autoSyncSnapshot.queue.length > 0 && (
                <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-zinc-200">
                      Synchronization Queue ({autoSyncSnapshot.queue.length})
                    </h3>
                    <button
                      type="button"
                      onClick={() => void autoSyncController.retryFailedItems()}
                      className="inline-flex items-center gap-1 text-[11px] text-blue-400 hover:text-blue-300 font-medium cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" aria-hidden="true" />
                      Retry Pending &amp; Failed
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {autoSyncSnapshot.queue.map((item) => {
                      const proj = projects.find((p) => p.id === item.projectId);
                      return (
                        <div
                          key={item.id}
                          className="rounded-lg border border-zinc-800/80 bg-[#0E0E12] px-3 py-2 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-zinc-200 truncate">
                              {proj?.name || item.projectId}{' '}
                              <span className="text-zinc-500 font-normal">({item.kind})</span>
                            </div>
                            {item.lastError && (
                              <div className="text-[11px] text-amber-300/90 truncate mt-0.5">
                                {item.lastError}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0 text-[11px] font-mono">
                            <span
                              className={
                                item.status === 'failed'
                                  ? 'text-red-400'
                                  : item.status === 'running'
                                    ? 'text-blue-400'
                                    : 'text-amber-300'
                              }
                            >
                              {item.status} ({item.attempts}/{item.maxAttempts})
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Active Project Linked Drive Files */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-zinc-300">
                    Google Drive Files Linked to This Project ({projectAssets.length})
                  </h3>
                  {authSnap.user && (
                    <button
                      type="button"
                      onClick={() => void refreshCloudState()}
                      disabled={busyAction !== null}
                      className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" aria-hidden="true" />
                      Refresh
                    </button>
                  )}
                </div>

                {!authSnap.user ? (
                  <div className="rounded-lg border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
                    Connect Google Drive above to sync screenshots, brand logos, mockups, PDFs, ZIPs, and optional videos into your &ldquo;Mockup Studio&rdquo; folder.
                  </div>
                ) : projectAssets.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
                    No Google Drive files linked for this project yet. Click &ldquo;Backup &amp; Sync to Drive&rdquo; or enable Automatic Cloud Synchronization.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {projectAssets.map((asset) => (
                      <div
                        key={asset.id}
                        className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 px-3 py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <AssetIcon category={asset.category} />
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-zinc-100 truncate">
                              {asset.name}
                            </div>
                            <div className="text-[11px] text-zinc-400 font-mono tabular-nums truncate">
                              {asset.category} · {formatBytesCompact(asset.sizeBytes)}
                              {asset.width && asset.height ? ` · ${asset.width}×${asset.height}` : ''}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleDownloadAsset(asset)}
                            disabled={busyAction !== null}
                            title="Download from Google Drive"
                            className="h-7 px-2.5 rounded-md border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                          >
                            {busyAction === `dl:${asset.id}` ? (
                              <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                            ) : (
                              <CloudDownload className="w-3 h-3" aria-hidden="true" />
                            )}
                            Download
                          </button>
                          {asset.webViewLink && (
                            <a
                              href={asset.webViewLink}
                              target="_blank"
                              rel="noreferrer"
                              title="Open in Google Drive"
                              className="h-7 w-7 rounded-md border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 inline-flex items-center justify-center"
                            >
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteAsset(asset)}
                            disabled={busyAction !== null}
                            title="Delete from Google Drive"
                            aria-label={`Delete ${asset.name} from Google Drive`}
                            className="h-7 w-7 rounded-md border border-zinc-800 bg-zinc-900 hover:bg-red-950/60 text-zinc-400 hover:text-red-300 inline-flex items-center justify-center cursor-pointer"
                          >
                            {busyAction === `del:${asset.id}` ? (
                              <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                            ) : (
                              <Trash2 className="w-3 h-3" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {tab === 'projects' && (
            <div className="space-y-2.5">
              {projectStatuses.map(({ project: proj, status }) => {
                const shots = proj.screenshotCount ?? countProjectScreenshots(proj);
                return (
                  <div
                    key={proj.id}
                    className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-zinc-100 truncate">
                          {proj.name}
                        </span>
                        {proj.id === activeProject.id && (
                          <span className="text-[11px] font-medium text-blue-400">· Active</span>
                        )}
                        <SyncStatusBadge status={status} />
                      </div>
                      <div className="text-xs text-zinc-400 flex flex-wrap items-center gap-2">
                        <span className="truncate max-w-[240px]">
                          {proj.websiteUrl || 'No URL captured'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{shots}/4 screens</span>
                        <span aria-hidden="true">·</span>
                        <span>Last sync: {formatShortTimestamp(proj.cloudSync?.lastSyncedAt)}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleSyncProject(proj, false)}
                      disabled={!authSnap.user || busyAction !== null}
                      className="h-8 px-3 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 text-zinc-100 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      {busyAction === `sync:${proj.id}` ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      Sync Now
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'videos' && (
            <div className="space-y-3">
              {previewVideo && (
                <div className="rounded-xl border border-blue-500/35 bg-black overflow-hidden">
                  <div className="px-3.5 py-2 bg-[#0E0E12] border-b border-zinc-800 flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-zinc-200 truncate">
                      Preview: {previewVideo.record.filename}
                    </span>
                    <button
                      type="button"
                      onClick={revokePreviewUrl}
                      className="text-zinc-400 hover:text-white cursor-pointer"
                      aria-label="Close video preview"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                  <video
                    key={previewVideo.objectUrl}
                    src={previewVideo.objectUrl}
                    controls
                    playsInline
                    className="w-full max-h-[38vh] bg-black mx-auto block"
                  />
                </div>
              )}

              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>
                  Local Video Library Usage:{' '}
                  <strong className="text-zinc-200 font-mono">
                    {formatBytesCompact(localBreakdown.videoLibraryBytes)}
                  </strong>
                </span>
                <span>Validated MP4/WebM renders saved locally or backed up to Drive</span>
              </div>

              {videoLibrary.length === 0 ? (
                <div className="rounded-lg border border-dashed border-zinc-800 p-8 text-center text-xs text-zinc-500">
                  No generated videos saved yet. Render a presentation in Video Studio to store it in your persistent Video Library and optionally back it up to Google Drive.
                </div>
              ) : (
                <div className="space-y-2">
                  {videoLibrary.map((vid) => (
                    <div
                      key={vid.id}
                      className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Film className="w-4 h-4 text-indigo-400 shrink-0" aria-hidden="true" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-zinc-100 truncate">
                            {vid.filename}
                          </div>
                          <div className="text-[11px] text-zinc-400 font-mono tabular-nums truncate">
                            {vid.projectName} · {vid.width}×{vid.height} · {formatBytesCompact(vid.sizeBytes)} ·{' '}
                            <span
                              className={
                                vid.backupStatus === 'synced'
                                  ? 'text-emerald-400'
                                  : vid.backupStatus === 'cloud-only'
                                    ? 'text-blue-400'
                                    : vid.backupStatus === 'failed'
                                      ? 'text-red-400'
                                      : 'text-zinc-400'
                              }
                            >
                              {vid.backupStatus === 'synced'
                                ? 'Synced to Drive'
                                : vid.backupStatus === 'cloud-only'
                                  ? 'Cloud only (Drive)'
                                  : vid.backupStatus === 'uploading'
                                    ? 'Uploading'
                                    : vid.backupStatus === 'failed'
                                      ? 'Backup failed'
                                      : 'Local only'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handlePreviewLibraryVideo(vid)}
                          disabled={busyAction !== null}
                          className="h-7 px-2.5 rounded-md border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          {busyAction === `vplay:${vid.id}` ? (
                            <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                          ) : (
                            <Play className="w-3 h-3" aria-hidden="true" />
                          )}
                          Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDownloadLibraryVideo(vid)}
                          disabled={busyAction !== null}
                          className="h-7 px-2.5 rounded-md border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          {busyAction === `vdl:${vid.id}` ? (
                            <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                          ) : (
                            <Download className="w-3 h-3" aria-hidden="true" />
                          )}
                          Download
                        </button>
                        {!vid.driveFileId && vid.localBlobKey && (
                          <button
                            type="button"
                            onClick={() => void handleUploadLibraryVideo(vid)}
                            disabled={!authSnap.user || busyAction !== null}
                            className="h-7 px-2.5 rounded-md bg-blue-600 hover:bg-blue-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            {busyAction === `vup:${vid.id}` ? (
                              <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                            ) : (
                              <CloudUpload className="w-3 h-3" aria-hidden="true" />
                            )}
                            Save to Drive
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteVideo(vid)}
                          disabled={busyAction !== null}
                          aria-label={`Remove ${vid.filename} from local library`}
                          className="h-7 w-7 rounded-md border border-zinc-800 bg-zinc-900 hover:bg-red-950/60 text-zinc-400 hover:text-red-300 inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'restore' && (
            <div className="space-y-3">
              {missingRestoreReport.length > 0 && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-3.5 space-y-1.5 text-xs text-amber-100">
                  <div className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                    Missing Google Drive Assets Detected During Restoration ({missingRestoreReport.length})
                  </div>
                  <p className="text-[11px] text-amber-200/85">
                    The project metadata and all available media were restored, but the following files could not be downloaded from Google Drive:
                  </p>
                  <ul className="list-disc pl-5 text-[11px] text-amber-200 space-y-0.5">
                    {missingRestoreReport.map((m) => (
                      <li key={m.assetId}>
                        <span className="font-mono">{m.name}</span> ({m.category}) — {m.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {!authSnap.user ? (
                <div className="rounded-lg border border-dashed border-zinc-800 p-8 text-center text-xs text-zinc-500">
                  Sign in with Google to view your Cloud Firestore project backups and restore projects, multi-segment screenshots, brand logos, storyboards, and cloud videos from Google Drive.
                </div>
              ) : cloudProjects.length === 0 ? (
                <div className="rounded-lg border border-dashed border-zinc-800 p-8 text-center text-xs text-zinc-500">
                  No cloud backups found yet. Back up a project from Overview &amp; Sync to restore it across devices.
                </div>
              ) : (
                cloudProjects.map((cp) => (
                  <div
                    key={cp.id}
                    className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-zinc-100 truncate">{cp.name}</div>
                      <div className="text-xs text-zinc-400 mt-0.5 truncate">
                        {cp.websiteUrl || 'No URL'} · Folder:{' '}
                        {cp.driveFolderName || 'Mockup Studio'} · Updated{' '}
                        {formatShortTimestamp(cp.clientUpdatedAt)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRestoreCloudProject(cp.id, cp.name)}
                      disabled={busyAction !== null}
                      className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:bg-zinc-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      {busyAction === `restore:${cp.id}` ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <CloudDownload className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      Restore Project
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Footer Security & Runtime Summary */}
        <div className="px-5 py-2.5 border-t border-zinc-800 bg-[#0C0C0F] flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" aria-hidden="true" />
            Scope: drive.file (app files only) · In-memory token · Spark Tier (zero Blaze cost) · {projectInfo.projectId}
          </span>
          <span className="font-mono">
            {projectInfo.oauthMode === 'manual-env-client-id'
              ? 'OAuth: VITE_GOOGLE_CLIENT_ID'
              : 'OAuth: Native AI Studio'}
          </span>
        </div>
      </div>

      {/* Explicit Confirmation Modal for Destructive Google Drive File Deletion */}
      {confirmDeleteAsset && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="confirm-drive-delete-title"
        >
          <div className="w-full max-w-md rounded-xl border border-zinc-800 bg-[#141418] p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="h-9 w-9 rounded-lg bg-red-950/60 border border-red-500/30 flex items-center justify-center shrink-0">
                <Trash2 className="w-4 h-4 text-red-400" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h3
                  id="confirm-drive-delete-title"
                  className="text-sm font-semibold text-zinc-100"
                >
                  Delete file from Google Drive?
                </h3>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  This will permanently remove{' '}
                  <span className="text-zinc-100 font-medium">{confirmDeleteAsset.name}</span> from
                  your Google Drive folder and unlink it from this project&apos;s cloud index. Your
                  local IndexedDB project will not be deleted.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteAsset(null)}
                className="px-3.5 py-2 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteAsset()}
                className="px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Explicit Confirmation Modal for Local Video Library Deletion */}
      {confirmDeleteVideo && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="confirm-video-delete-title"
        >
          <div className="w-full max-w-md rounded-xl border border-zinc-800 bg-[#141418] p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="h-9 w-9 rounded-lg bg-red-950/60 border border-red-500/30 flex items-center justify-center shrink-0">
                <Trash2 className="w-4 h-4 text-red-400" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h3
                  id="confirm-video-delete-title"
                  className="text-sm font-semibold text-zinc-100"
                >
                  Remove video from local Video Library?
                </h3>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Removes <span className="text-zinc-100 font-medium">{confirmDeleteVideo.filename}</span>{' '}
                  from browser IndexedDB storage. Any copy already uploaded to Google Drive will remain untouched in Drive.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteVideo(null)}
                className="px-3.5 py-2 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteVideo()}
                className="px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer"
              >
                Remove Locally
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
