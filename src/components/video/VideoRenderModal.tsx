import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  CloudUpload,
  Download,
  Film,
  Loader2,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type { GeneratedVideoRecord, MockupProject } from '../../types/mockup';
import type {
  VerifiedVideoRuntimeArtifact,
  VideoExportDiagnostics,
  VideoExportStage,
  VideoFormat,
} from '../../types/video';
import type { VideoRenderProgress } from '../../lib/videoExportPipeline';
import { triggerVerifiedVideoDownload } from '../../lib/videoArtifactVerifier';
import { inspectVideoBinaryBytes } from '../../lib/videoContainerInspector';
import { saveVideoLibraryRecord } from '../../lib/projectStorage';

interface VideoRenderModalProps {
  isOpen: boolean;
  stage: VideoExportStage;
  isRendering: boolean;
  progress: VideoRenderProgress | null;
  error: string | null;
  verifiedRuntime: VerifiedVideoRuntimeArtifact | null;
  failedDiagnostics: VideoExportDiagnostics | null;
  targetFormat: VideoFormat;
  targetResolutionLabel: string;
  project?: MockupProject;
  driveConnected?: boolean;
  onOpenCloudStorage?: () => void;
  onProjectCloudUpdated?: (nextProject: MockupProject) => void;
  onDownloadRecorded: (downloadedBytes: number) => void;
  onPlayerError: (message: string) => void;
  onClearArtifact: () => void;
  onCancelRender: () => void;
  onRetryRender: () => void;
  onClose: () => void;
}

const STAGE_LABELS: Record<VideoExportStage, string> = {
  idle: 'Idle',
  preparing: 'Preparing',
  'loading-assets': 'Loading assets',
  'rendering-frames': 'Rendering frames',
  encoding: 'Encoding',
  finalizing: 'Finalizing MP4',
  validating: 'Validating output',
  ready: 'Ready for download',
  failed: 'Failed',
};

function formatFileSize(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes <= 0) {
    return '0 KB';
  }
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function VideoRenderModal({
  isOpen,
  stage,
  isRendering,
  progress,
  error,
  verifiedRuntime,
  failedDiagnostics,
  targetFormat,
  targetResolutionLabel,
  project,
  driveConnected = false,
  onOpenCloudStorage,
  onProjectCloudUpdated,
  onDownloadRecorded,
  onPlayerError,
  onClearArtifact,
  onCancelRender,
  onRetryRender,
  onClose,
}: VideoRenderModalProps) {
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [livePlayerError, setLivePlayerError] = useState<string | null>(null);
  const [playerMetadataReady, setPlayerMetadataReady] = useState(false);
  const [isUploadingVideoDrive, setIsUploadingVideoDrive] = useState(false);
  const [driveUploadPercent, setDriveUploadPercent] = useState(0);
  const [driveUploadNotice, setDriveUploadNotice] = useState<string | null>(null);
  const [driveUploadError, setDriveUploadError] = useState<string | null>(null);
  const [savedVideoRecord, setSavedVideoRecord] = useState<GeneratedVideoRecord | null>(null);

  const recordedJobIdRef = useRef<string | null>(null);
  const autoBackedUpJobIdRef = useRef<string | null>(null);

  const jobId = verifiedRuntime?.artifact.jobId || null;

  useEffect(() => {
    setDownloadNotice(null);
    setDownloadError(null);
    setLivePlayerError(null);
    setPlayerMetadataReady(false);
    setIsUploadingVideoDrive(false);
    setDriveUploadPercent(0);
    setDriveUploadNotice(null);
    setDriveUploadError(null);
  }, [jobId, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isRendering) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isRendering, onClose]);

  if (!isOpen) return null;

  const isValidatedReady =
    stage === 'ready' &&
    !isRendering &&
    !error &&
    Boolean(verifiedRuntime) &&
    verifiedRuntime!.diagnostics.validationPassed &&
    verifiedRuntime!.blob.size > 0 &&
    verifiedRuntime!.blob.size === verifiedRuntime!.artifact.fileSizeBytes;

  const activeDiagnostics = verifiedRuntime?.diagnostics || failedDiagnostics;
  const artifact = verifiedRuntime?.artifact || null;
  const stageLabel =
    stage === 'finalizing' && targetFormat === 'webm'
      ? 'Finalizing WebM'
      : STAGE_LABELS[stage] || 'Preparing';

  const handleDownloadClick = () => {
    if (!verifiedRuntime || !isValidatedReady) {
      setDownloadError(
        'Cannot download until video encoding and output validation have completed.'
      );
      return;
    }
    setDownloadError(null);
    try {
      const result = triggerVerifiedVideoDownload(verifiedRuntime);
      onDownloadRecorded(result.downloadedBytes);
      setDownloadNotice(
        `Downloaded ${result.filename} (${formatFileSize(result.downloadedBytes)} · ${result.downloadedBytes.toLocaleString()} bytes)`
      );
    } catch (err) {
      setDownloadError(
        err instanceof Error
          ? err.message
          : 'Video export failed: Generated MP4 is incomplete or corrupted.'
      );
    }
  };

  const buildVideoRecord = useCallback(
    (
      runtime: VerifiedVideoRuntimeArtifact,
      proj: MockupProject,
      overrides?: Partial<GeneratedVideoRecord>
    ): GeneratedVideoRecord => {
      const ext = runtime.artifact.format === 'webm' ? 'webm' : 'mp4';
      const filename =
        runtime.artifact.filename ||
        `${proj.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${runtime.artifact.width}x${runtime.artifact.height}.${ext}`;
      return {
        id: runtime.artifact.jobId || `video-${Date.now()}`,
        projectId: proj.id,
        projectName: proj.name,
        filename,
        format: ext,
        codec: runtime.artifact.codec || (ext === 'webm' ? 'vp9' : 'h264'),
        mimeType: runtime.blob.type || (ext === 'webm' ? 'video/webm' : 'video/mp4'),
        width: runtime.artifact.width,
        height: runtime.artifact.height,
        fps: runtime.artifact.fps,
        durationSec: runtime.artifact.durationSec,
        sizeBytes: runtime.blob.size,
        createdAt: runtime.artifact.renderedAt || Date.now(),
        backupStatus: 'local-only',
        ...overrides,
      };
    },
    []
  );

  // Persist every validated generated video to IndexedDB Video Library immediately (no /tmp reliance)
  useEffect(() => {
    if (!isValidatedReady || !verifiedRuntime || !project) return;
    if (recordedJobIdRef.current === verifiedRuntime.artifact.jobId) return;
    recordedJobIdRef.current = verifiedRuntime.artifact.jobId;

    const record = buildVideoRecord(verifiedRuntime, project);
    void saveVideoLibraryRecord(record, verifiedRuntime.blob).then((saved) => {
      setSavedVideoRecord(saved);
    });
  }, [isValidatedReady, verifiedRuntime, project, buildVideoRecord]);

  const handleUploadVideoToDrive = useCallback(async () => {
    if (!verifiedRuntime || !isValidatedReady || !project) return;
    setDriveUploadError(null);
    setDriveUploadNotice(null);

    try {
      // Mandatory complete binary validation before uploading to Google Drive
      const binaryBytes = new Uint8Array(await verifiedRuntime.blob.arrayBuffer());
      const inspection = inspectVideoBinaryBytes(binaryBytes, verifiedRuntime.artifact.format);
      if (!inspection.valid) {
        throw new Error(
          `Blocked Google Drive upload: ${inspection.reason || 'Rendered video binary failed container validation.'}`
        );
      }

      const [{ getDriveAuthSnapshot }, { uploadProjectArtifactToDrive }] = await Promise.all([
        import('../../lib/firebaseClient'),
        import('../../lib/cloudProjectSync'),
      ]);

      const snap = getDriveAuthSnapshot();
      if (!snap.hasDriveToken || !snap.user) {
        setDriveUploadError(
          'Connect Google Drive first to upload rendered videos using resumable upload.'
        );
        if (onOpenCloudStorage) {
          onOpenCloudStorage();
        }
        return;
      }

      setIsUploadingVideoDrive(true);
      setDriveUploadPercent(2);
      const baseRecord = savedVideoRecord || buildVideoRecord(verifiedRuntime, project);
      const ext = verifiedRuntime.artifact.format === 'webm' ? 'webm' : 'mp4';
      const filename = baseRecord.filename;

      await saveVideoLibraryRecord({ ...baseRecord, backupStatus: 'uploading' });

      const uploadRes = await uploadProjectArtifactToDrive({
        project,
        blob: verifiedRuntime.blob,
        fileName: filename,
        mimeType: verifiedRuntime.blob.type || (ext === 'webm' ? 'video/webm' : 'video/mp4'),
        category: 'video',
        width: verifiedRuntime.artifact.width,
        height: verifiedRuntime.artifact.height,
        onProgress: (percent) => {
          setDriveUploadPercent(percent);
        },
      });

      const updatedRecord = await saveVideoLibraryRecord(
        {
          ...baseRecord,
          driveFileId: uploadRes.asset.driveFileId,
          driveFolderId: uploadRes.projectFolderId,
          webViewLink: uploadRes.asset.webViewLink,
          contentHash: uploadRes.asset.contentHash,
          backupStatus: 'synced',
          lastError: undefined,
        },
        verifiedRuntime.blob
      );
      setSavedVideoRecord(updatedRecord);

      if (onProjectCloudUpdated) {
        onProjectCloudUpdated({
          ...project,
          cloudSync: {
            ...(project.cloudSync || {}),
            driveFolderId: uploadRes.projectFolderId,
            driveFolderName: uploadRes.projectFolderName,
            lastSyncedAt: Date.now(),
          },
        });
      }

      setDriveUploadNotice(
        uploadRes.skippedDuplicate
          ? `Video already exists in Google Drive (duplicate skipped): ${filename}`
          : `Saved ${filename} (${formatFileSize(verifiedRuntime.blob.size)}) to Google Drive & Video Library.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to upload video to Google Drive.';
      setDriveUploadError(msg);
      if (savedVideoRecord) {
        void saveVideoLibraryRecord({
          ...savedVideoRecord,
          backupStatus: 'failed',
          lastError: msg,
        });
      }
    } finally {
      setIsUploadingVideoDrive(false);
    }
  }, [
    verifiedRuntime,
    isValidatedReady,
    project,
    savedVideoRecord,
    buildVideoRecord,
    onOpenCloudStorage,
    onProjectCloudUpdated,
  ]);

  // Optional automatic video backup (STRICTLY OFF by default; only runs when user enabled cloudVideoStorageEnabled)
  useEffect(() => {
    if (!isValidatedReady || !verifiedRuntime || !project) return;
    if (!project.cloudSync?.cloudVideoStorageEnabled || !driveConnected) return;
    if (autoBackedUpJobIdRef.current === verifiedRuntime.artifact.jobId) return;
    autoBackedUpJobIdRef.current = verifiedRuntime.artifact.jobId;
    void handleUploadVideoToDrive();
  }, [isValidatedReady, verifiedRuntime, project, driveConnected, handleUploadVideoToDrive]);

  const handleDownloadAndSaveToDrive = async () => {
    handleDownloadClick();
    await handleUploadVideoToDrive();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Render Presentation Video"
    >
      <div className="w-full max-w-3xl rounded-2xl border border-zinc-800 bg-[#111114] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-800/90 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-600/15 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
              <Film className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-zinc-100 truncate">
                {isRendering
                  ? 'Rendering Presentation Video'
                  : isValidatedReady && !livePlayerError
                    ? 'Video Render Complete'
                    : error || livePlayerError
                      ? 'Video Export Failed'
                      : 'Video Render'}
              </h2>
              <p className="text-xs text-zinc-400 truncate">
                {targetResolutionLabel} · {targetFormat.toUpperCase()} · {stageLabel}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={isRendering ? onCancelRender : onClose}
            aria-label={isRendering ? 'Cancel Render' : 'Close Modal'}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5">
          {isRendering && (
            <div className="rounded-xl border border-zinc-800 bg-[#0B0B0E] p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-sm font-medium text-zinc-100 min-w-0">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-400 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {progress?.statusText || 'Initializing Remotion video encoder…'}
                  </span>
                </div>
                <span className="text-xs font-mono text-zinc-300 tabular-nums shrink-0">
                  {progress?.percent ?? 0}%
                </span>
              </div>

              <div className="w-full h-2 rounded-full bg-zinc-800 overflow-hidden">
                <div
                  className="h-full bg-blue-500 transition-all duration-150"
                  style={{ width: `${Math.max(3, progress?.percent ?? 3)}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-xs text-zinc-400 gap-2">
                <span>
                  Stage: <strong className="text-zinc-200 font-medium">{stageLabel}</strong>
                  {progress && progress.totalFrames > 0
                    ? ` · Frame ${progress.currentFrame} of ${progress.totalFrames}`
                    : ''}
                </span>
                <span>Encoding &amp; validating real {targetFormat.toUpperCase()}</span>
              </div>
            </div>
          )}

          {(error || downloadError) && !isRendering && (
            <div
              role="alert"
              className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 flex items-start gap-3"
            >
              <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1 min-w-0">
                <p className="text-sm font-medium text-red-200">
                  Video export failed: Generated {targetFormat.toUpperCase()} is incomplete or corrupted.
                </p>
                <p className="text-xs text-red-300/90 break-words">{error || downloadError}</p>
              </div>
            </div>
          )}

          {isValidatedReady && verifiedRuntime && artifact && (
            <div className="space-y-4">
              {livePlayerError ? (
                <div
                  role="alert"
                  className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 flex items-start gap-2.5 text-xs text-amber-200"
                >
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="space-y-0.5">
                    <p className="font-medium">Browser preview warning</p>
                    <p className="text-amber-200/90">{livePlayerError}</p>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-xs font-medium text-emerald-400">
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    Validated {artifact.format.toUpperCase()} ({artifact.codec}) ·{' '}
                    {artifact.width}×{artifact.height} · {artifact.durationSec}s ·{' '}
                    {formatFileSize(verifiedRuntime.blob.size)}
                    {playerMetadataReady ? ' · Playable' : ''}
                  </span>
                </div>
              )}

              <div className="rounded-xl border border-zinc-800 bg-black overflow-hidden">
                <video
                  key={verifiedRuntime.objectUrl}
                  src={verifiedRuntime.objectUrl}
                  controls
                  playsInline
                  preload="auto"
                  onLoadedMetadata={() => {
                    setPlayerMetadataReady(true);
                    setLivePlayerError(null);
                  }}
                  onError={(e) => {
                    const mediaErr = e.currentTarget.error;
                    const msg = mediaErr
                      ? `Video player error (code ${mediaErr.code}): ${mediaErr.message || 'Unable to decode media in this browser.'}`
                      : 'Video player failed to load verified Blob.';
                    setLivePlayerError(msg);
                    onPlayerError(msg);
                  }}
                  className="w-full max-h-[52vh] bg-black mx-auto block"
                />
              </div>

              {downloadNotice && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{downloadNotice}</span>
                </div>
              )}

              {isUploadingVideoDrive && (
                <div className="rounded-lg border border-blue-500/30 bg-blue-950/25 px-3 py-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-blue-200">
                    <span className="inline-flex items-center gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" aria-hidden="true" />
                      Resumable upload to Google Drive…
                    </span>
                    <span className="font-mono tabular-nums">{driveUploadPercent}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                    <div
                      className="h-full bg-blue-500 transition-all duration-150"
                      style={{ width: `${Math.max(4, driveUploadPercent)}%` }}
                    />
                  </div>
                </div>
              )}

              {driveUploadNotice && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{driveUploadNotice}</span>
                </div>
              )}

              {driveUploadError && (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200 flex items-center gap-2">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 text-red-400" aria-hidden="true" />
                  <span>{driveUploadError}</span>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="rounded-lg border border-zinc-800/90 bg-[#0B0B0E] px-3 py-2">
                  <div className="text-[11px] text-zinc-500">Resolution</div>
                  <div className="font-mono text-zinc-200 mt-0.5">
                    {artifact.width}×{artifact.height}
                  </div>
                </div>
                <div className="rounded-lg border border-zinc-800/90 bg-[#0B0B0E] px-3 py-2">
                  <div className="text-[11px] text-zinc-500">Frame Rate</div>
                  <div className="font-mono text-zinc-200 mt-0.5">{artifact.fps} fps</div>
                </div>
                <div className="rounded-lg border border-zinc-800/90 bg-[#0B0B0E] px-3 py-2">
                  <div className="text-[11px] text-zinc-500">Duration</div>
                  <div className="font-mono text-zinc-200 mt-0.5">{artifact.durationSec}s</div>
                </div>
                <div className="rounded-lg border border-zinc-800/90 bg-[#0B0B0E] px-3 py-2">
                  <div className="text-[11px] text-zinc-500">Verified File Size</div>
                  <div className="font-mono text-zinc-200 mt-0.5">
                    {formatFileSize(verifiedRuntime.blob.size)}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Collapsible Export Diagnostics */}
          {activeDiagnostics && !isRendering && (
            <details className="rounded-xl border border-zinc-800/90 bg-[#0B0B0E] text-xs">
              <summary className="px-3.5 py-2.5 cursor-pointer select-none flex items-center justify-between text-zinc-300 hover:text-white font-medium list-none">
                <span>Export & Media Validation Diagnostics</span>
                <ChevronDown className="w-3.5 h-3.5 text-zinc-500" aria-hidden="true" />
              </summary>
              <div className="px-3.5 pb-3.5 pt-1 border-t border-zinc-800/70 space-y-2.5 font-mono text-[11px] text-zinc-400">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
                  <div>
                    <span className="text-zinc-500">Renderer:</span>{' '}
                    <span className="text-zinc-200">{activeDiagnostics.renderer}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500">FFmpeg:</span>{' '}
                    <span className="text-zinc-200">{activeDiagnostics.ffmpegVersion}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Exit code:</span>{' '}
                    <span className="text-zinc-200">
                      {activeDiagnostics.exitCode === null ? 'n/a' : activeDiagnostics.exitCode}
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Format:</span>{' '}
                    <span className="text-zinc-200">{activeDiagnostics.detectedFormat}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Codec / PixFmt:</span>{' '}
                    <span className="text-zinc-200">
                      {activeDiagnostics.videoCodec} / {activeDiagnostics.pixelFormat}
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Dimensions / FPS:</span>{' '}
                    <span className="text-zinc-200">
                      {activeDiagnostics.width}×{activeDiagnostics.height} @ {activeDiagnostics.fps}fps
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Duration / Frames:</span>{' '}
                    <span className="text-zinc-200">
                      {activeDiagnostics.durationSec}s ({activeDiagnostics.frameCount} frames)
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Container boxes:</span>{' '}
                    <span className="text-zinc-200">
                      {activeDiagnostics.mp4Boxes.join(', ') || 'none'}
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Encoded bytes:</span>{' '}
                    <span className="text-zinc-200">
                      {activeDiagnostics.encodedSizeBytes.toLocaleString()} B (
                      {formatFileSize(activeDiagnostics.encodedSizeBytes)})
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Blob bytes:</span>{' '}
                    <span className="text-zinc-200">
                      {activeDiagnostics.blobSizeBytes.toLocaleString()} B (
                      {formatFileSize(activeDiagnostics.blobSizeBytes)})
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Downloaded bytes:</span>{' '}
                    <span className="text-zinc-200">
                      {activeDiagnostics.downloadedSizeBytes !== null
                        ? `${activeDiagnostics.downloadedSizeBytes.toLocaleString()} B (${formatFileSize(activeDiagnostics.downloadedSizeBytes)})`
                        : 'Not downloaded yet'}
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Server decode (S/M/E):</span>{' '}
                    <span className="text-zinc-200">
                      {activeDiagnostics.serverCheckpoints
                        ? `${activeDiagnostics.serverCheckpoints.startOk ? 'OK' : 'FAIL'} / ${activeDiagnostics.serverCheckpoints.middleOk ? 'OK' : 'FAIL'} / ${activeDiagnostics.serverCheckpoints.endOk ? 'OK' : 'FAIL'}`
                        : 'n/a'}
                    </span>
                  </div>
                </div>

                {activeDiagnostics.browserCheckpoints.length > 0 && (
                  <div>
                    <span className="text-zinc-500">Browser frame probe:</span>{' '}
                    <span className="text-zinc-200">
                      {activeDiagnostics.browserCheckpoints
                        .map(
                          (c) =>
                            `${c.label}@${c.timeSec}s=${c.decoded ? (c.nonBlack ? `OK(luma ${c.avgLuma})` : 'BLACK') : 'FAIL'}`
                        )
                        .join(' · ')}
                    </span>
                  </div>
                )}

                {(activeDiagnostics.playerError || livePlayerError) && (
                  <div className="text-amber-300 break-words">
                    <span className="text-zinc-500">Player notice:</span>{' '}
                    {livePlayerError || activeDiagnostics.playerError}
                  </div>
                )}

                {activeDiagnostics.backendLogs && (
                  <pre className="p-2 rounded bg-black/60 border border-zinc-800 text-[10px] text-zinc-300 overflow-x-auto whitespace-pre-wrap">
                    {activeDiagnostics.backendLogs}
                  </pre>
                )}
              </div>
            </details>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-zinc-800/90 bg-[#0D0D10] flex items-center justify-between gap-3">
          {isRendering ? (
            <>
              <span className="text-xs text-zinc-400">
                Keep this window open while frames encode and validate.
              </span>
              <button
                type="button"
                onClick={onCancelRender}
                className="px-3.5 py-2 rounded-lg border border-zinc-700 text-xs font-medium text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                Cancel Render
              </button>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onRetryRender}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-700 text-xs font-medium text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  Re-Render
                </button>
                {verifiedRuntime && (
                  <button
                    type="button"
                    onClick={onClearArtifact}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-800 text-xs font-medium text-zinc-400 hover:text-red-300 hover:border-red-500/40 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Clear
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-2 rounded-lg border border-zinc-700 text-xs font-medium text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  Close
                </button>
                {project && isValidatedReady && (
                  <>
                    <button
                      type="button"
                      disabled={isUploadingVideoDrive}
                      onClick={() => void handleUploadVideoToDrive()}
                      title="Upload validated video to Google Drive using resumable transfer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 text-zinc-200 text-xs font-medium transition-colors cursor-pointer"
                    >
                      {isUploadingVideoDrive ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" aria-hidden="true" />
                      ) : (
                        <CloudUpload className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
                      )}
                      {driveConnected ? 'Save to Drive' : 'Connect Drive'}
                    </button>
                    {driveConnected && (
                      <button
                        type="button"
                        disabled={isUploadingVideoDrive}
                        onClick={() => void handleDownloadAndSaveToDrive()}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-blue-500/40 bg-blue-950/40 hover:bg-blue-950/70 disabled:opacity-50 text-blue-200 text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        Download &amp; Save
                      </button>
                    )}
                  </>
                )}
                <button
                  type="button"
                  disabled={!isValidatedReady}
                  onClick={handleDownloadClick}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                    isValidatedReady
                      ? 'bg-blue-600 hover:bg-blue-500 text-white cursor-pointer'
                      : 'bg-zinc-800 text-zinc-500 cursor-not-allowed'
                  }`}
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  Download {(artifact?.format || targetFormat).toUpperCase()}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
