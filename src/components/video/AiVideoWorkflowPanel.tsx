import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Check,
  CheckCircle2,
  Clapperboard,
  Copy,
  Download,
  ExternalLink,
  Film,
  FlaskConical,
  FolderArchive,
  Info,
  Layers,
  Loader2,
  Lock,
  Package,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  StopCircle,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import type { MockupProject } from '../../types/mockup';
import {
  VIDEO_RESOLUTIONS,
  type AiApiErrorDetail,
  type AiApiTestClipResult,
  type AiClipGenerationRecord,
  type AiFullVideoJobStatus,
  type AiProviderDiagnostics,
  type AnimationIntensity,
  type AudioPreference,
  type CameraMovementId,
  type VeoCapabilities,
  type VerifiedVideoRuntimeArtifact,
  type VideoGenerationEngine,
  type VideoProjectState,
  type VideoResolutionPresetId,
  type VideoStylePresetId,
} from '../../types/video';
import {
  AI_TEXT_FIDELITY_DISCLAIMER,
  buildGeneratedAiClipsZip,
  buildGoogleFlowCreativeBrief,
  generateGoogleFlowProductionZip,
  planCoordinatedAiClips,
  renderCoordinatedClipReferenceImages,
  sanitizeGoogleFlowUrl,
  validateImportedVideoFile,
} from '../../lib/googleFlowPackage';
import {
  buildVerifiedVideoRuntimeArtifact,
  triggerVerifiedVideoDownload,
} from '../../lib/videoArtifactVerifier';
import {
  abortFullAiVideoJobApi,
  assembleAiClipsApi,
  fetchAiProviderDiagnosticsApi,
  getFullAiVideoJobApi,
  retryAiJobClipApi,
  runAiVideoTestClipApi,
  startFullAiVideoJobApi,
  verifyAiProviderAccessApi,
  type StructuredApiError,
} from '../../lib/videoClient';
import type { LoadedVideoMediaBank } from '../../lib/videoMotionEngine';
import {
  renderSceneThumbnailDataUrl,
  resolveBestScreenshotsForVideo,
} from '../../lib/videoMotionEngine';
import {
  CAMERA_MOVEMENTS,
  DEFAULT_GOOGLE_FLOW_URL,
  VIDEO_STYLE_PRESETS,
  getStylePresetMeta,
} from '../../lib/videoStoryboard';

interface AiVideoWorkflowPanelProps {
  project: MockupProject;
  projects: MockupProject[];
  videoState: VideoProjectState;
  mediaBank: LoadedVideoMediaBank;
  thumbnails: Record<string, string>;
  veoCapabilities: VeoCapabilities | null;
  isStoryboardBusy: boolean;
  verifiedLocalVideo: VerifiedVideoRuntimeArtifact | null;
  onSelectProject: (projectId: string) => void;
  onUpdateVideoState: (updater: (prev: VideoProjectState) => VideoProjectState) => void;
  onChangeStyle: (styleId: VideoStylePresetId) => void;
  onChangeDuration: (durationSec: number) => void;
  onGenerateStoryboard: () => Promise<void>;
  onStartLocalRender: () => void;
  onSwitchToTimeline: () => void;
}

const AI_DURATION_OPTIONS = [15, 30, 45, 60] as const;

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatAuthStatusLabel(status: AiProviderDiagnostics['authStatus']): string {
  switch (status) {
    case 'authenticated':
      return 'Valid (Server Key Authenticated)';
    case 'configured_unverified':
      return 'Configured on Server (Not Verified Yet)';
    case 'invalid_key':
      return 'Invalid API Key (400/401)';
    case 'permission_denied':
      return 'Permission Denied (403)';
    case 'missing_key':
    default:
      return 'Not Configured (Settings > Secrets)';
  }
}

function formatAccessStatusLabel(status: AiProviderDiagnostics['accessStatus']): string {
  switch (status) {
    case 'accessible':
      return 'Model Accessible on v1beta';
    case 'not_found':
      return 'Model / Endpoint Unavailable (404)';
    case 'restricted':
      return 'Access Restricted / Billing Required';
    case 'rate_limited':
      return 'Rate Limit / Quota Exceeded (429)';
    case 'error':
      return 'Connection or Provider Error';
    case 'unverified':
    default:
      return 'Not Verified Yet';
  }
}

export function AiVideoWorkflowPanel({
  project,
  projects,
  videoState,
  mediaBank,
  thumbnails,
  veoCapabilities,
  isStoryboardBusy,
  verifiedLocalVideo,
  onSelectProject,
  onUpdateVideoState,
  onChangeStyle,
  onChangeDuration,
  onGenerateStoryboard,
  onStartLocalRender,
  onSwitchToTimeline,
}: AiVideoWorkflowPanelProps) {
  // Normalize legacy 'google-veo' saved state into the clearly separated 'gemini-omni' API engine
  const rawEngine: VideoGenerationEngine = videoState.generationEngine || 'google-flow';
  const activeEngine: 'google-flow' | 'gemini-omni' | 'local-renderer' =
    rawEngine === 'google-veo' ? 'gemini-omni' : rawEngine;

  const activeIntensity: AnimationIntensity = videoState.animationIntensity || 'balanced';
  const activeCameraPref: 'auto' | CameraMovementId = videoState.cameraPreference || 'auto';
  const activeAudioPref: AudioPreference =
    videoState.audioPreference || (videoState.sfxEnabled ? 'ambient-sfx' : 'silent');
  const activeSceneCount = videoState.sceneCount || videoState.scenes.length || 6;
  const rawFlowUrl = videoState.googleFlowUrl ?? DEFAULT_GOOGLE_FLOW_URL;
  const safeFlowUrl = sanitizeGoogleFlowUrl(rawFlowUrl);

  const brief = useMemo(
    () => buildGoogleFlowCreativeBrief(project, videoState),
    [project, videoState]
  );

  const clipPlan = useMemo(
    () =>
      planCoordinatedAiClips(brief, {
        targetDurationSec: videoState.targetDurationSec,
        maxClipDurationSec: 10,
        minClipDurationSec: 3,
      }),
    [brief, videoState.targetDurationSec]
  );

  const resSpec = VIDEO_RESOLUTIONS[videoState.resolution] || VIDEO_RESOLUTIONS['1080p'];
  const aiAspectRatio: '16:9' | '9:16' = resSpec.aspectRatio === '9:16' ? '9:16' : '16:9';
  const aiResolution: '720p' | '1080p' | '4k' =
    videoState.resolution === '4k'
      ? '4k'
      : videoState.resolution === '720p'
        ? '720p'
        : '1080p';

  const bestShots = useMemo(() => resolveBestScreenshotsForVideo(project), [project]);
  const capturedDeviceCount = useMemo(
    () =>
      (['desktop', 'laptop', 'tablet', 'smartphone'] as const).filter(
        (d) => Boolean(bestShots[d]?.dataUrl)
      ).length,
    [bestShots]
  );

  // Provider Diagnostics state (never contains API key)
  const [diagnostics, setDiagnostics] = useState<AiProviderDiagnostics | null>(null);
  const [isVerifyingAccess, setIsVerifyingAccess] = useState(false);

  // Single-clip "Test Video API" state (must succeed and play before full 6-scene generation is unlocked)
  const [showTestConfirm, setShowTestConfirm] = useState(false);
  const [testCostChecked, setTestCostChecked] = useState(false);
  const [isRunningTestClip, setIsRunningTestClip] = useState(false);
  const [verifiedTestClip, setVerifiedTestClip] = useState<{
    result: AiApiTestClipResult;
    playbackVerified: boolean;
  } | null>(null);

  // Google Flow ZIP export state
  const [isExportingZip, setIsExportingZip] = useState(false);
  const [zipProgress, setZipProgress] = useState<{ status: string; percent: number } | null>(null);
  const [zipSummary, setZipSummary] = useState<{ filename: string; fileCount: number; sizeBytes: number } | null>(null);
  const [zipError, setZipError] = useState<string | null>(null);

  // All-clips ZIP export state (for completed Gemini Omni clips)
  const [isExportingClipsZip, setIsExportingClipsZip] = useState(false);

  // Prompt copy feedback
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Full 6-scene paid confirmation state
  const [showFullCostConfirm, setShowFullCostConfirm] = useState(false);
  const [fullCostChecked, setFullCostChecked] = useState(false);

  // Live coordinated AI video job state
  const [aiJob, setAiJob] = useState<AiFullVideoJobStatus | null>(null);
  const [structuredError, setStructuredError] = useState<{
    message: string;
    statusCode?: number;
    code?: string;
    troubleshooting?: string;
    retryable?: boolean;
  } | null>(null);
  const [isStartingAiJob, setIsStartingAiJob] = useState(false);
  const [retryingClipIndex, setRetryingClipIndex] = useState<number | null>(null);
  const [isAssemblingPartial, setIsAssemblingPartial] = useState(false);
  const [previewingClipIndex, setPreviewingClipIndex] = useState<number | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  // Verified AI or Imported Google Flow Video (zero re-encoding!)
  const [studioVideo, setStudioVideo] = useState<VerifiedVideoRuntimeArtifact | null>(null);
  const [studioVideoSourceLabel, setStudioVideoSourceLabel] = useState<string>('');
  const [isImportingVideo, setIsImportingVideo] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [downloadStatus, setDownloadStatus] = useState<string | null>(null);
  const studioVideoRef = useRef<VerifiedVideoRuntimeArtifact | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const replaceStudioVideo = (next: VerifiedVideoRuntimeArtifact | null, sourceLabel = '') => {
    const prev = studioVideoRef.current;
    if (prev && prev.objectUrl !== next?.objectUrl) {
      URL.revokeObjectURL(prev.objectUrl);
    }
    studioVideoRef.current = next;
    setStudioVideo(next);
    setStudioVideoSourceLabel(sourceLabel);
  };

  // Load initial non-paid provider diagnostics snapshot on mount
  useEffect(() => {
    let active = true;
    fetchAiProviderDiagnosticsApi(false)
      .then((diag) => {
        if (active) setDiagnostics(diag);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current !== null) {
        window.clearInterval(pollTimerRef.current);
      }
      if (studioVideoRef.current) {
        URL.revokeObjectURL(studioVideoRef.current.objectUrl);
        studioVideoRef.current = null;
      }
    };
  }, []);

  const refreshDiagnosticsSnapshot = async () => {
    try {
      const diag = await fetchAiProviderDiagnosticsApi(false);
      setDiagnostics(diag);
    } catch {
      // Ignore transient snapshot fetch failure
    }
  };

  // Poll running AI video job and verify final MP4 as soon as server marks it completed
  useEffect(() => {
    if (!aiJob) return;
    const isActive =
      aiJob.status === 'queued' ||
      aiJob.status === 'generating' ||
      aiJob.status === 'assembling' ||
      aiJob.status === 'validating';

    if (!isActive) {
      if (pollTimerRef.current !== null) {
        window.clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      return;
    }

    const jobId = aiJob.jobId;
    const timer = window.setInterval(async () => {
      try {
        const latest = await getFullAiVideoJobApi(jobId);
        setAiJob(latest);

        if (latest.status === 'completed') {
          window.clearInterval(timer);
          pollTimerRef.current = null;
          void refreshDiagnosticsSnapshot();

          if (latest.finalArtifact) {
            try {
              const verified = await buildVerifiedVideoRuntimeArtifact({
                artifact: latest.finalArtifact,
              });
              replaceStudioVideo(
                verified,
                latest.assemblyMode === 'single-clip-passthrough'
                  ? 'Gemini Omni API (Direct Provider MP4 — Zero Re-Encoding)'
                  : latest.assemblyMode === 'lossless-concat'
                    ? 'Gemini Omni API (Lossless Multi-Clip Concat)'
                    : 'Gemini Omni API (Assembled 6-Scene Video)'
              );
              onUpdateVideoState((prev) => ({
                ...prev,
                lastRender: verified.artifact,
              }));
            } catch (verifyErr) {
              setStructuredError({
                message:
                  verifyErr instanceof Error
                    ? verifyErr.message
                    : 'Generated AI video failed client-side MP4 playback verification.',
              });
            }
          }
        } else if (
          latest.status === 'failed' ||
          latest.status === 'partial' ||
          latest.status === 'aborted'
        ) {
          window.clearInterval(timer);
          pollTimerRef.current = null;
          void refreshDiagnosticsSnapshot();
          if (latest.lastError) {
            setStructuredError({
              message: latest.error || latest.lastError.message,
              statusCode: latest.lastError.statusCode,
              code: latest.lastError.code,
              troubleshooting: latest.lastError.troubleshooting,
              retryable: latest.lastError.retryable,
            });
          } else if (latest.error) {
            setStructuredError({ message: latest.error });
          }
        }
      } catch (pollErr) {
        window.clearInterval(timer);
        pollTimerRef.current = null;
        setStructuredError({
          message:
            pollErr instanceof Error ? pollErr.message : 'Lost connection while polling AI video job.',
        });
      }
    }, 2500);

    pollTimerRef.current = timer;
    return () => {
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiJob?.jobId, aiJob?.status]);

  const activeDownloadableVideo = studioVideo || verifiedLocalVideo;

  const handleCopyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 2000);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 2000);
    }
  };

  /**
   * Free non-paid pre-flight check against `GET /v1beta/models/gemini-omni-1.2-flash`.
   */
  const handleVerifyApiAccess = async () => {
    setIsVerifyingAccess(true);
    setStructuredError(null);
    try {
      const diag = await verifyAiProviderAccessApi();
      setDiagnostics(diag);
      if (diag.lastError) {
        setStructuredError({
          message: diag.lastError.message,
          statusCode: diag.lastError.statusCode,
          code: diag.lastError.code,
          troubleshooting: diag.lastError.troubleshooting,
          retryable: diag.lastError.retryable,
        });
      }
    } catch (err) {
      const e = err as StructuredApiError;
      setStructuredError({
        message: e.message || 'Unable to verify Gemini Omni v1beta access.',
        statusCode: e.statusCode,
        code: e.code,
        troubleshooting: e.troubleshooting,
        retryable: e.retryable,
      });
    } finally {
      setIsVerifyingAccess(false);
    }
  };

  /**
   * Resolves 1 clean website reference image for the 6s single-clip API test.
   */
  const resolveTestClipReferenceImage = (): string | undefined => {
    if (bestShots.desktop?.dataUrl) return bestShots.desktop.dataUrl;
    if (bestShots.laptop?.dataUrl) return bestShots.laptop.dataUrl;
    if (bestShots.tablet?.dataUrl) return bestShots.tablet.dataUrl;
    if (bestShots.smartphone?.dataUrl) return bestShots.smartphone.dataUrl;
    const firstScene = videoState.scenes[0];
    if (firstScene) {
      try {
        return renderSceneThumbnailDataUrl(firstScene, videoState.analysis, mediaBank, 1280, 720);
      } catch {
        return undefined;
      }
    }
    return undefined;
  };

  const testReferencePreviewUrl = useMemo(() => {
    return (
      bestShots.desktop?.dataUrl ||
      bestShots.laptop?.dataUrl ||
      bestShots.tablet?.dataUrl ||
      bestShots.smartphone?.dataUrl ||
      thumbnails[videoState.scenes[0]?.id || ''] ||
      undefined
    );
  }, [bestShots, thumbnails, videoState.scenes]);

  const handleOpenTestVideoApiConfirm = () => {
    setStructuredError(null);
    setTestCostChecked(false);
    setShowFullCostConfirm(false);
    setShowTestConfirm(true);
  };

  /**
   * Executes the verified 1-clip API test:
   * Model: gemini-omni-1.2-flash · API: v1beta · 6s · 720p · 16:9 · 1 website reference image.
   * Validates real MP4 playback in browser before unlocking full 6-scene generation.
   */
  const handleConfirmRunTestClip = async () => {
    setIsRunningTestClip(true);
    setStructuredError(null);
    try {
      const refImage = resolveTestClipReferenceImage();
      const testPrompt = `Smooth cinematic website interface reveal for "${brief.websiteName}" (${brief.domain}). Preserve the authentic website interface layout, brand colors (${brief.brandColors.primary}), and clean typography with a gentle studio dolly push-in and subtle ambient depth.`;

      const result = await runAiVideoTestClipApi({
        prompt: testPrompt,
        referenceImageDataUrl: refImage,
        projectSlug: brief.projectSlug,
        costApproved: true,
      });

      const verified = await buildVerifiedVideoRuntimeArtifact({
        artifact: {
          jobId: result.clipId,
          downloadUrl: result.clipUrl,
          filename: `${brief.projectSlug}-api-test-6s.mp4`,
          format: 'mp4',
          width: result.probe.width,
          height: result.probe.height,
          fps: result.probe.fps,
          durationSec: result.probe.durationSec,
          fileSizeBytes: result.sizeBytes,
          codec: `${result.probe.videoCodec.toUpperCase()} (Original Provider MP4)`,
          renderedAt: result.testedAt,
          renderer: `Gemini Omni (${result.model} · ${result.apiVersion}) — Direct Provider MP4`,
          ffmpegVersion: 'N/A (Zero Re-Encoding)',
          exitCode: 0,
          frameCount: result.probe.frameCount,
          probe: result.probe,
        },
      });

      replaceStudioVideo(
        verified,
        `Verified Test Clip · ${result.model} (${result.apiVersion}) · Zero Re-Encoding`
      );
      setVerifiedTestClip({ result, playbackVerified: true });
      setShowTestConfirm(false);
      await refreshDiagnosticsSnapshot();
    } catch (err) {
      const e = err as StructuredApiError;
      setStructuredError({
        message: e.message || 'Test Video API failed.',
        statusCode: e.statusCode,
        code: e.code,
        troubleshooting: e.troubleshooting,
        retryable: e.retryable,
      });
      await refreshDiagnosticsSnapshot();
    } finally {
      setIsRunningTestClip(false);
    }
  };

  const handleExportGoogleFlowZip = async () => {
    setZipError(null);
    setZipSummary(null);
    setIsExportingZip(true);
    setZipProgress({ status: 'Preparing Google Flow production package…', percent: 5 });

    try {
      const result = await generateGoogleFlowProductionZip({
        project,
        videoState,
        bank: mediaBank,
        onProgress: (status, percent) => setZipProgress({ status, percent }),
      });

      const url = URL.createObjectURL(result.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = result.filename;
      a.rel = 'noopener';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 15000);

      setZipSummary({
        filename: result.filename,
        fileCount: result.fileList.length,
        sizeBytes: result.blob.size,
      });
    } catch (err) {
      setZipError(
        err instanceof Error ? err.message : 'Failed to build Google Flow production package.'
      );
    } finally {
      setIsExportingZip(false);
    }
  };

  const handleImportCompletedVideo = async (file: File) => {
    setImportError(null);
    setDownloadStatus(null);
    setIsImportingVideo(true);
    try {
      const verified = await validateImportedVideoFile(
        file,
        'Imported Google Flow Video'
      );
      replaceStudioVideo(
        verified,
        'Imported Google Flow Video (Direct Original MP4 — Zero Re-Encoding)'
      );
      onUpdateVideoState((prev) => ({
        ...prev,
        lastImportedVideoMeta: {
          filename: verified.artifact.filename,
          sizeBytes: verified.blob.size,
          mimeType: verified.blob.type || 'video/mp4',
          width: verified.artifact.width,
          height: verified.artifact.height,
          durationSec: verified.artifact.durationSec,
          importedAt: Date.now(),
          sourceLabel: 'Google Flow Import',
        },
      }));
    } catch (err) {
      setImportError(
        err instanceof Error
          ? err.message
          : 'Imported file could not be validated as a playable MP4/WebM video.'
      );
    } finally {
      setIsImportingVideo(false);
    }
  };

  const handleClickGenerateFullAiVideo = () => {
    setStructuredError(null);
    if (activeEngine === 'local-renderer') {
      onStartLocalRender();
      return;
    }
    if (!verifiedTestClip?.playbackVerified) {
      setStructuredError({
        message:
          'Run "Test Video API" first to generate and verify one 6-second test clip before starting the full 6-scene generation.',
        troubleshooting:
          'Click "Test Video API" above to validate the v1beta endpoint, API access, and real MP4 playback on 1 short clip first.',
      });
      return;
    }
    setFullCostChecked(false);
    setShowTestConfirm(false);
    setShowFullCostConfirm(true);
  };

  const handleConfirmAndStartAiVideo = async () => {
    setStructuredError(null);
    setIsStartingAiJob(true);
    try {
      const refImages = renderCoordinatedClipReferenceImages({
        project,
        videoState,
        bank: mediaBank,
        clipPlan,
      });
      const refByIndex = new Map(refImages.map((r) => [r.clipIndex, r]));

      const job = await startFullAiVideoJobApi({
        engine: 'gemini-omni',
        aspectRatio: aiAspectRatio,
        resolution: aiResolution,
        targetDurationSec: videoState.targetDurationSec,
        projectSlug: brief.projectSlug,
        costApproved: true,
        clips: clipPlan.map((clip) => {
          const refs = refByIndex.get(clip.clipIndex);
          const refUrls = refs
            ? [refs.startFrameDataUrl, refs.endFrameDataUrl, ...refs.extraReferenceDataUrls].filter(
                Boolean
              )
            : [];
          return {
            clipIndex: clip.clipIndex,
            sceneNumbers: clip.sceneNumbers,
            sceneTitle: clip.sceneTitle,
            prompt: clip.prompt,
            durationSec: clip.durationSec,
            referenceImageDataUrls: refUrls.slice(0, 6),
            useChainedPreviousInteraction: clip.useChainedPreviousInteraction,
          };
        }),
      });

      setAiJob(job);
      setShowFullCostConfirm(false);
    } catch (err) {
      const e = err as StructuredApiError;
      setStructuredError({
        message: e.message || 'Unable to start Gemini Omni video generation.',
        statusCode: e.statusCode,
        code: e.code,
        troubleshooting: e.troubleshooting,
        retryable: e.retryable,
      });
      void refreshDiagnosticsSnapshot();
    } finally {
      setIsStartingAiJob(false);
    }
  };

  const handleRetrySingleClip = async (clipIndex: number) => {
    if (!aiJob) return;
    setRetryingClipIndex(clipIndex);
    setStructuredError(null);
    try {
      const updated = await retryAiJobClipApi(aiJob.jobId, clipIndex, true);
      setAiJob(updated);
      void refreshDiagnosticsSnapshot();
      if (updated.status === 'completed' && updated.finalArtifact) {
        const verified = await buildVerifiedVideoRuntimeArtifact({
          artifact: updated.finalArtifact,
        });
        replaceStudioVideo(
          verified,
          `Gemini Omni API (Completed ${updated.clips.length} Scenes · ${updated.assemblyMode || 'validated'})`
        );
      }
    } catch (err) {
      const e = err as StructuredApiError;
      setStructuredError({
        message: e.message || `Retry failed for Clip ${clipIndex + 1}.`,
        statusCode: e.statusCode,
        code: e.code,
        troubleshooting: e.troubleshooting,
        retryable: e.retryable,
      });
      try {
        const refreshed = await getFullAiVideoJobApi(aiJob.jobId);
        setAiJob(refreshed);
      } catch {
        // ignore
      }
      void refreshDiagnosticsSnapshot();
    } finally {
      setRetryingClipIndex(null);
    }
  };

  const handlePreviewSingleClip = async (clip: AiClipGenerationRecord) => {
    if (!clip.clipUrl || !clip.clipId || !clip.probe) return;
    setPreviewingClipIndex(clip.clipIndex);
    setStructuredError(null);
    try {
      const verified = await buildVerifiedVideoRuntimeArtifact({
        artifact: {
          jobId: clip.clipId,
          downloadUrl: clip.clipUrl,
          filename: `${brief.projectSlug}-scene-${String(clip.clipIndex + 1).padStart(2, '0')}.mp4`,
          format: 'mp4',
          width: clip.probe.width,
          height: clip.probe.height,
          fps: clip.probe.fps,
          durationSec: clip.probe.durationSec,
          fileSizeBytes: clip.sizeBytes || 0,
          codec: `${clip.probe.videoCodec.toUpperCase()} (Original Provider Stream)`,
          renderedAt: clip.completedAt || Date.now(),
          renderer: `Gemini Omni Clip ${clip.clipIndex + 1} (Original Provider MP4 — Zero Re-Encoding)`,
          ffmpegVersion: 'N/A (Zero Re-Encoding)',
          exitCode: 0,
          frameCount: clip.probe.frameCount,
          probe: clip.probe,
        },
      });
      replaceStudioVideo(
        verified,
        `Scene ${clip.clipIndex + 1}: ${clip.sceneTitle} (Original Provider MP4 — Zero Re-Encoding)`
      );
    } catch (err) {
      setStructuredError({
        message: err instanceof Error ? err.message : `Failed to verify Clip ${clip.clipIndex + 1}.`,
      });
    } finally {
      setPreviewingClipIndex(null);
    }
  };

  const handleDownloadAllClipsZip = async () => {
    if (!aiJob) return;
    setIsExportingClipsZip(true);
    setStructuredError(null);
    try {
      const result = await buildGeneratedAiClipsZip({
        clips: aiJob.clips,
        projectSlug: brief.projectSlug,
        model: aiJob.model,
        apiVersion: aiJob.apiVersion,
      });
      const url = URL.createObjectURL(result.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = result.filename;
      a.rel = 'noopener';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 15000);
      setDownloadStatus(
        `Downloaded ${result.filename} with ${result.clipCount} original provider MP4 clip${result.clipCount === 1 ? '' : 's'} (zero re-encoding).`
      );
    } catch (err) {
      setStructuredError({
        message: err instanceof Error ? err.message : 'Failed to build AI clips ZIP archive.',
      });
    } finally {
      setIsExportingClipsZip(false);
    }
  };

  const handleAbortAiJob = async () => {
    if (!aiJob) return;
    await abortFullAiVideoJobApi(aiJob.jobId);
    try {
      const updated = await getFullAiVideoJobApi(aiJob.jobId);
      setAiJob(updated);
    } catch {
      setAiJob((prev) =>
        prev ? { ...prev, status: 'aborted', error: 'Generation cancelled by user.' } : null
      );
    }
  };

  const handleAssembleCompletedClips = async () => {
    if (!aiJob) return;
    const completedIds = aiJob.clips
      .filter((c) => c.status === 'completed' && c.clipId)
      .map((c) => c.clipId as string);
    if (completedIds.length === 0) return;

    setIsAssemblingPartial(true);
    setStructuredError(null);
    try {
      const assembled = await assembleAiClipsApi({
        clipIds: completedIds,
        projectSlug: brief.projectSlug,
        aspectRatio: aiJob.aspectRatio,
        resolution: aiJob.resolution,
        engineLabel: `Google Gemini Omni (${aiJob.model} · ${aiJob.apiVersion})`,
      });
      const verified = await buildVerifiedVideoRuntimeArtifact({
        artifact: assembled.artifact,
      });
      replaceStudioVideo(
        verified,
        `Combined ${completedIds.length} Gemini Omni Clip${completedIds.length === 1 ? '' : 's'} (${assembled.assemblyMode})`
      );
    } catch (err) {
      setStructuredError({
        message: err instanceof Error ? err.message : 'Failed to combine completed AI clips.',
      });
    } finally {
      setIsAssemblingPartial(false);
    }
  };

  const handleDownloadActiveMp4 = () => {
    if (!activeDownloadableVideo) return;
    try {
      const result = triggerVerifiedVideoDownload(activeDownloadableVideo);
      setDownloadStatus(
        `Downloaded ${result.filename} (${formatBytes(result.downloadedBytes)}) directly without re-encoding.`
      );
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to download MP4.');
    }
  };

  const isAiJobRunning =
    aiJob?.status === 'queued' ||
    aiJob?.status === 'generating' ||
    aiJob?.status === 'assembling' ||
    aiJob?.status === 'validating';

  const completedClipCount = aiJob
    ? aiJob.clips.filter((c) => c.status === 'completed').length
    : 0;

  const ffmpegAssemblyAvailable =
    diagnostics?.ffmpegAvailable ?? veoCapabilities?.ffmpegAvailable ?? false;

  const activeStyleMeta = getStylePresetMeta(videoState.stylePreset);
  const lastDiagnosticErr: AiApiErrorDetail | null = diagnostics?.lastError || null;

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden bg-[#09090B]">
      {/* Hidden File Input for Import Completed Video */}
      <input
        ref={importInputRef}
        type="file"
        accept="video/mp4,video/webm,.mp4,.webm"
        className="hidden"
        aria-label="Import completed MP4 or WebM video"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void handleImportCompletedVideo(file);
          }
          e.currentTarget.value = '';
        }}
      />

      {/* LEFT SIDEBAR: Project, Separated Engine Selector & Production Controls */}
      <aside className="w-full lg:w-[345px] xl:w-[375px] shrink-0 border-b lg:border-b-0 lg:border-r border-zinc-800/90 bg-[#111114] overflow-y-auto p-4 space-y-4">
        {/* 1. Website Project Selector */}
        <div className="space-y-1.5">
          <label
            htmlFor="ai-studio-project-select"
            className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400"
          >
            Website Project
          </label>
          <select
            id="ai-studio-project-select"
            value={project.id}
            onChange={(e) => onSelectProject(e.target.value)}
            className="w-full rounded-lg border border-zinc-800 bg-[#17171B] px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-blue-500"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} {p.websiteUrl ? `(${p.websiteUrl.replace(/^https?:\/\//, '')})` : ''}
              </option>
            ))}
          </select>
          <div className="flex items-center justify-between text-[11px] text-zinc-500 pt-0.5">
            <span>{capturedDeviceCount}/4 responsive screenshots ready</span>
            <span className="font-mono text-zinc-400">{brief.domain}</span>
          </div>
        </div>

        {/* 2. Clearly Separated Generation Workflows (Google Flow vs Gemini Omni API vs Local) */}
        <div className="space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Video Generation Workflow
          </div>
          <div className="grid grid-cols-1 gap-1.5">
            {(
              [
                {
                  id: 'google-flow',
                  title: 'Google Flow — External Workflow',
                  subtitle:
                    'Prepare prompts & frames · Export ZIP · Open Google Flow · Import MP4 (uses your Google Flow workspace, no Gemini API billing)',
                  badge: 'External Flow',
                },
                {
                  id: 'gemini-omni',
                  title: 'Gemini Omni — Automatic API Generation',
                  subtitle:
                    'Direct v1beta Interactions API · gemini-omni-1.2-flash (separate Gemini API billing, not Google Flow subscription credits)',
                  badge: 'v1beta API',
                },
                {
                  id: 'local-renderer',
                  title: 'Existing Local Renderer',
                  subtitle:
                    'Pixel-exact deterministic canvas + local FFmpeg MP4 (zero AI API calls)',
                  badge: 'Local',
                },
              ] as Array<{
                id: 'google-flow' | 'gemini-omni' | 'local-renderer';
                title: string;
                subtitle: string;
                badge: string;
              }>
            ).map((eng) => {
              const selected = activeEngine === eng.id;
              return (
                <button
                  key={eng.id}
                  type="button"
                  onClick={() =>
                    onUpdateVideoState((prev) => ({ ...prev, generationEngine: eng.id }))
                  }
                  className={`w-full text-left rounded-xl border px-3 py-2.5 transition-colors cursor-pointer ${
                    selected
                      ? 'border-blue-500 bg-blue-600/12 text-white'
                      : 'border-zinc-800 bg-[#151519] text-zinc-300 hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">{eng.title}</span>
                    <span
                      className={`text-[10px] font-medium px-1.5 py-0.5 rounded shrink-0 ${
                        selected
                          ? 'bg-blue-500/20 text-blue-200'
                          : 'bg-zinc-800 text-zinc-400'
                      }`}
                    >
                      {eng.badge}
                    </span>
                  </div>
                  <div className="text-[11px] text-zinc-400 mt-1 leading-snug">{eng.subtitle}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. Creative Style Selector (All 10 Styles) */}
        <div className="space-y-1.5">
          <label
            htmlFor="ai-studio-style-select"
            className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400"
          >
            Creative Style (10 Presets)
          </label>
          <select
            id="ai-studio-style-select"
            value={videoState.stylePreset}
            onChange={(e) => onChangeStyle(e.target.value as VideoStylePresetId)}
            className="w-full rounded-lg border border-zinc-800 bg-[#17171B] px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-blue-500"
          >
            {VIDEO_STYLE_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.name}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-zinc-400 leading-relaxed">{activeStyleMeta.tagline}</p>
        </div>

        {/* 4. Target Duration + Scene Count */}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label
              htmlFor="ai-studio-duration-select"
              className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400"
            >
              Target Duration
            </label>
            <select
              id="ai-studio-duration-select"
              value={
                AI_DURATION_OPTIONS.includes(
                  Math.round(videoState.targetDurationSec) as (typeof AI_DURATION_OPTIONS)[number]
                )
                  ? String(Math.round(videoState.targetDurationSec))
                  : '30'
              }
              onChange={(e) => onChangeDuration(Number(e.target.value))}
              className="w-full rounded-lg border border-zinc-800 bg-[#17171B] px-2.5 py-2 text-xs text-zinc-100 focus:outline-none focus:border-blue-500"
            >
              {AI_DURATION_OPTIONS.map((sec) => (
                <option key={sec} value={String(sec)}>
                  {sec} seconds
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="ai-studio-scene-count"
              className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400"
            >
              Scene Count
            </label>
            <select
              id="ai-studio-scene-count"
              value={String(Math.max(3, Math.min(8, activeSceneCount)))}
              onChange={(e) => {
                const count = Number(e.target.value);
                onUpdateVideoState((prev) => ({ ...prev, sceneCount: count }));
              }}
              className="w-full rounded-lg border border-zinc-800 bg-[#17171B] px-2.5 py-2 text-xs text-zinc-100 focus:outline-none focus:border-blue-500"
            >
              {[3, 4, 5, 6, 7, 8].map((n) => (
                <option key={n} value={String(n)}>
                  {n} scenes {n === 6 ? '(Default)' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 5. Aspect Ratio / Resolution + Official Model */}
        <div className="grid grid-cols-1 gap-3">
          <div className="space-y-1.5">
            <label
              htmlFor="ai-studio-resolution"
              className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400"
            >
              Aspect Ratio &amp; Resolution
            </label>
            <select
              id="ai-studio-resolution"
              value={videoState.resolution}
              onChange={(e) =>
                onUpdateVideoState((prev) => ({
                  ...prev,
                  resolution: e.target.value as VideoResolutionPresetId,
                }))
              }
              className="w-full rounded-lg border border-zinc-800 bg-[#17171B] px-2.5 py-2 text-xs text-zinc-100 focus:outline-none focus:border-blue-500"
            >
              {Object.values(VIDEO_RESOLUTIONS).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          {activeEngine === 'gemini-omni' && (
            <div className="space-y-1.5">
              <label
                htmlFor="ai-studio-model"
                className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400"
              >
                Gemini Omni Model &amp; Endpoint
              </label>
              <select
                id="ai-studio-model"
                value={videoState.aiModel || 'gemini-omni-1.2-flash'}
                onChange={(e) =>
                  onUpdateVideoState((prev) => ({
                    ...prev,
                    aiModel: e.target.value as 'gemini-omni-1.2-flash',
                  }))
                }
                className="w-full rounded-lg border border-zinc-800 bg-[#17171B] px-2.5 py-2 text-xs text-zinc-100 focus:outline-none focus:border-blue-500"
              >
                <option value="gemini-omni-1.2-flash">
                  gemini-omni-1.2-flash (v1beta Interactions API)
                </option>
              </select>
            </div>
          )}
        </div>

        {/* 6. Animation Intensity, Camera Movement & Audio Preferences */}
        <div className="space-y-3 pt-1 border-t border-zinc-800/80">
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Animation Intensity
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(['subtle', 'balanced', 'dynamic'] as AnimationIntensity[]).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() =>
                    onUpdateVideoState((prev) => ({ ...prev, animationIntensity: lvl }))
                  }
                  className={`py-1.5 rounded-lg border text-xs font-medium capitalize transition-colors cursor-pointer ${
                    activeIntensity === lvl
                      ? 'border-blue-500 bg-blue-600/15 text-blue-200'
                      : 'border-zinc-800 bg-[#17171B] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1.5">
              <label
                htmlFor="ai-studio-camera"
                className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400"
              >
                Camera Motion
              </label>
              <select
                id="ai-studio-camera"
                value={activeCameraPref}
                onChange={(e) =>
                  onUpdateVideoState((prev) => ({
                    ...prev,
                    cameraPreference: e.target.value as 'auto' | CameraMovementId,
                  }))
                }
                className="w-full rounded-lg border border-zinc-800 bg-[#17171B] px-2 py-2 text-xs text-zinc-100 focus:outline-none focus:border-blue-500"
              >
                <option value="auto">Auto (Per Scene)</option>
                {CAMERA_MOVEMENTS.map((cam) => (
                  <option key={cam.id} value={cam.id}>
                    {cam.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="ai-studio-audio"
                className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400"
              >
                Audio Preference
              </label>
              <select
                id="ai-studio-audio"
                value={activeAudioPref}
                onChange={(e) => {
                  const val = e.target.value as AudioPreference;
                  onUpdateVideoState((prev) => ({
                    ...prev,
                    audioPreference: val,
                    sfxEnabled: val === 'ambient-sfx',
                  }));
                }}
                className="w-full rounded-lg border border-zinc-800 bg-[#17171B] px-2 py-2 text-xs text-zinc-100 focus:outline-none focus:border-blue-500"
              >
                <option value="ambient-sfx">Ambient Studio SFX</option>
                <option value="custom-music">Custom Music Track</option>
                <option value="silent">Silent Master</option>
              </select>
            </div>
          </div>
        </div>

        {/* 7. Custom Creative Instructions */}
        <div className="space-y-1.5">
          <label
            htmlFor="ai-studio-custom-instructions"
            className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400"
          >
            Custom Creative Instructions
          </label>
          <textarea
            id="ai-studio-custom-instructions"
            rows={3}
            value={videoState.customInstructions || ''}
            onChange={(e) =>
              onUpdateVideoState((prev) => ({ ...prev, customInstructions: e.target.value }))
            }
            placeholder="e.g. Emphasize the hero typography, keep camera moves slow and gallery-like, spotlight mobile checkout flow…"
            className="w-full rounded-lg border border-zinc-800 bg-[#17171B] px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-blue-500 resize-y"
          />
        </div>

        {/* 8. Custom Google Flow URL (Google Flow workflow) */}
        {activeEngine === 'google-flow' && (
          <div className="space-y-1.5">
            <label
              htmlFor="ai-studio-flow-url"
              className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400"
            >
              Google Flow Workspace URL
            </label>
            <input
              id="ai-studio-flow-url"
              type="url"
              value={rawFlowUrl}
              onChange={(e) =>
                onUpdateVideoState((prev) => ({ ...prev, googleFlowUrl: e.target.value }))
              }
              placeholder={DEFAULT_GOOGLE_FLOW_URL}
              className="w-full rounded-lg border border-zinc-800 bg-[#17171B] px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-blue-500"
            />
            <p className="text-[10px] text-zinc-500 leading-snug">
              Opens your external Google Flow workspace in a new tab. Google Flow runs separately from Gemini API billing.
            </p>
          </div>
        )}
      </aside>

      {/* MAIN AREA: Separated Workflow Actions, Provider Diagnostics, Verification Test, Live Job & Scene Prompts */}
      <main className="flex-1 min-w-0 overflow-y-auto p-4 sm:p-6 space-y-5">
        {/* Primary Context-Aware Action Bar */}
        <section className="rounded-2xl border border-zinc-800 bg-[#111114] p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-blue-400" aria-hidden="true" />
                {activeEngine === 'google-flow'
                  ? 'Google Flow — External Workflow'
                  : activeEngine === 'gemini-omni'
                    ? 'Gemini Omni — Automatic API Generation (v1beta)'
                    : 'Local Deterministic Motion Renderer'}
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                {brief.websiteName} · {activeStyleMeta.name} · {brief.targetDurationSec.toFixed(0)}s ({brief.scenePrompts.length} scenes · {clipPlan.length} clip{clipPlan.length === 1 ? '' : 's'})
              </p>
            </div>
            <button
              type="button"
              onClick={onSwitchToTimeline}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-800 bg-[#17171B] hover:border-zinc-700 text-xs text-zinc-300 hover:text-white transition-colors cursor-pointer"
            >
              <Clapperboard className="w-3.5 h-3.5" aria-hidden="true" />
              Open Timeline Editor
            </button>
          </div>

          {/* Workflow-Specific Action Buttons */}
          {activeEngine === 'google-flow' && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isExportingZip}
                  onClick={() => void handleExportGoogleFlowZip()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isExportingZip ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <FolderArchive className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  Prepare Google Flow Package
                </button>

                <a
                  href={safeFlowUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-500/40 bg-emerald-500/12 hover:bg-emerald-500/20 text-emerald-200 text-xs font-semibold transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  Open Google Flow
                </a>

                <button
                  type="button"
                  disabled={isImportingVideo}
                  onClick={() => importInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-700 bg-[#18181D] hover:bg-zinc-800 text-zinc-100 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isImportingVideo ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Upload className="w-3.5 h-3.5 text-zinc-300" aria-hidden="true" />
                  )}
                  Import Completed Video
                </button>

                <button
                  type="button"
                  disabled={isStoryboardBusy}
                  onClick={() => void onGenerateStoryboard()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-700 bg-[#18181D] hover:bg-zinc-800 text-zinc-100 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isStoryboardBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Wand2 className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
                  )}
                  Generate Storyboard
                </button>

                <button
                  type="button"
                  disabled={!activeDownloadableVideo}
                  onClick={handleDownloadActiveMp4}
                  title={
                    activeDownloadableVideo
                      ? `Download ${activeDownloadableVideo.artifact.filename}`
                      : 'Import a completed Google Flow MP4 first'
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  Download MP4
                </button>
              </div>
              <p className="text-[11px] text-zinc-400">
                External Workflow: Exports your prompts + start/end frames ZIP for Google Flow, then imports your finished Flow MP4 directly with zero re-encoding. Does not call the paid Gemini Video API.
              </p>
            </div>
          )}

          {activeEngine === 'gemini-omni' && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                {/* Step 1: Free Metadata Access Verification */}
                <button
                  type="button"
                  disabled={isVerifyingAccess}
                  onClick={() => void handleVerifyApiAccess()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-700 bg-[#18181D] hover:bg-zinc-800 text-zinc-100 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isVerifyingAccess ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" aria-hidden="true" />
                  ) : (
                    <ShieldCheck className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
                  )}
                  Verify API Access
                </button>

                {/* Step 2: Test One Video Clip First (Required Gate) */}
                <button
                  type="button"
                  disabled={isRunningTestClip || isAiJobRunning}
                  onClick={handleOpenTestVideoApiConfirm}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-500/45 bg-emerald-500/14 hover:bg-emerald-500/22 text-emerald-100 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isRunningTestClip ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <FlaskConical className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                  )}
                  Test Video API
                </button>

                {/* Step 3: Full 6-Scene Generation (Locked until Test Clip verified playable) */}
                <button
                  type="button"
                  disabled={
                    isStartingAiJob ||
                    isAiJobRunning ||
                    !verifiedTestClip?.playbackVerified
                  }
                  onClick={handleClickGenerateFullAiVideo}
                  title={
                    verifiedTestClip?.playbackVerified
                      ? `Generate all ${clipPlan.length} scenes individually via Gemini Omni v1beta`
                      : 'Run "Test Video API" first and verify 1 short 6s test clip plays back before starting the full 6-scene presentation'
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {isStartingAiJob || isAiJobRunning ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : verifiedTestClip?.playbackVerified ? (
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  Generate Full AI Video ({clipPlan.length} Scenes)
                </button>

                <button
                  type="button"
                  disabled={isStoryboardBusy}
                  onClick={() => void onGenerateStoryboard()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-700 bg-[#18181D] hover:bg-zinc-800 text-zinc-100 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isStoryboardBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Wand2 className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
                  )}
                  Generate Storyboard
                </button>

                <button
                  type="button"
                  disabled={!activeDownloadableVideo}
                  onClick={handleDownloadActiveMp4}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  Download MP4
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                {verifiedTestClip?.playbackVerified ? (
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-200">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                    Test clip verified playable ({verifiedTestClip.result.probe.width}×{verifiedTestClip.result.probe.height} · {verifiedTestClip.result.probe.durationSec.toFixed(1)}s) — Full {clipPlan.length}-scene generation unlocked
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-amber-500/12 border border-amber-500/30 text-amber-200">
                    <Lock className="w-3 h-3 text-amber-400" aria-hidden="true" />
                    Safety Gate: Run <strong>Test Video API</strong> (1 short 6s · 720p clip) and verify playback before unlocking full {clipPlan.length}-scene generation.
                  </span>
                )}
              </div>
            </div>
          )}

          {activeEngine === 'local-renderer' && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onStartLocalRender}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <Clapperboard className="w-3.5 h-3.5" aria-hidden="true" />
                Render Local {videoState.format.toUpperCase()}
              </button>
              <button
                type="button"
                disabled={isStoryboardBusy}
                onClick={() => void onGenerateStoryboard()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-700 bg-[#18181D] hover:bg-zinc-800 text-zinc-100 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
              >
                <Wand2 className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
                Generate Storyboard
              </button>
              <button
                type="button"
                disabled={!activeDownloadableVideo}
                onClick={handleDownloadActiveMp4}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Download MP4
              </button>
            </div>
          )}

          {/* Transparent AI Fine-Text Fidelity Note */}
          <div className="rounded-xl border border-zinc-800/90 bg-[#0C0C0F] px-3 py-2 flex items-start gap-2 text-[11px] text-zinc-400">
            <Info className="w-3.5 h-3.5 text-blue-400 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{AI_TEXT_FIDELITY_DISCLAIMER}</span>
          </div>

          {/* ZIP Progress / Completion */}
          {isExportingZip && zipProgress && (
            <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 p-3 space-y-1.5 text-xs text-blue-200">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  {zipProgress.status}
                </span>
                <span className="font-mono">{zipProgress.percent}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-blue-950 overflow-hidden">
                <div
                  className="h-full bg-blue-500 transition-all"
                  style={{ width: `${zipProgress.percent}%` }}
                />
              </div>
            </div>
          )}

          {zipSummary && !isExportingZip && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-200">
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                <span>
                  Exported <strong>{zipSummary.filename}</strong> ({zipSummary.fileCount} files · {formatBytes(zipSummary.sizeBytes)}) with storyboard, prompts, start/end frames, mockups &amp; screenshots.
                </span>
              </div>
              <a
                href={safeFlowUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-emerald-100 underline hover:text-white font-medium"
              >
                Open Google Flow
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            </div>
          )}

          {/* Structured Error Banner with HTTP Status Code & Troubleshooting */}
          {(zipError || importError || structuredError) && (
            <div className="rounded-xl border border-red-500/35 bg-red-500/10 px-3.5 py-3 flex items-start justify-between gap-3 text-xs text-red-200">
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {structuredError?.statusCode && (
                      <span className="px-1.5 py-0.5 rounded bg-red-500/25 border border-red-500/40 font-mono text-[10px] font-semibold text-red-100">
                        HTTP {structuredError.statusCode}
                      </span>
                    )}
                    {structuredError?.code && (
                      <span className="font-mono text-[10px] text-red-300">
                        {structuredError.code}
                      </span>
                    )}
                  </div>
                  <div className="leading-snug">
                    {zipError || importError || structuredError?.message}
                  </div>
                  {structuredError?.troubleshooting && (
                    <div className="text-[11px] text-red-100/85 bg-red-950/50 border border-red-500/25 rounded-lg px-2.5 py-1.5 leading-relaxed">
                      <strong>Troubleshooting:</strong> {structuredError.troubleshooting}
                    </div>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setZipError(null);
                  setImportError(null);
                  setStructuredError(null);
                }}
                className="text-red-300 hover:text-white shrink-0 cursor-pointer"
                aria-label="Dismiss error"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {downloadStatus && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 flex items-center justify-between gap-2 text-xs text-emerald-200">
              <span className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                {downloadStatus}
              </span>
              <button
                type="button"
                onClick={() => setDownloadStatus(null)}
                className="text-emerald-300 hover:text-white cursor-pointer"
                aria-label="Dismiss download confirmation"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </section>

        {/* Provider Diagnostics Panel (Always Inspectable — Never Displays API Key) */}
        <section
          aria-label="Provider Diagnostics"
          className="rounded-2xl border border-zinc-800 bg-[#111114] p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-blue-400" aria-hidden="true" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
                Provider Diagnostics
              </h3>
              <span className="px-1.5 py-0.5 rounded bg-zinc-800 text-[10px] font-mono text-zinc-300">
                {diagnostics?.apiVersion || veoCapabilities?.apiVersion || 'v1beta'}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isVerifyingAccess}
                onClick={() => void handleVerifyApiAccess()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-zinc-700 bg-[#18181D] hover:bg-zinc-800 text-[11px] font-medium text-zinc-200 cursor-pointer disabled:opacity-50"
              >
                {isVerifyingAccess ? (
                  <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="w-3 h-3" aria-hidden="true" />
                )}
                Check Model Access (Free)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2 text-[11px]">
            <div className="rounded-xl border border-zinc-800/90 bg-[#0D0D10] p-2.5 space-y-0.5">
              <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                Selected Provider
              </div>
              <div className="text-zinc-100 font-medium">
                {activeEngine === 'google-flow'
                  ? 'Google Flow (External Workflow)'
                  : activeEngine === 'gemini-omni'
                    ? 'Gemini Omni (Interactions API)'
                    : 'Local Deterministic Renderer'}
              </div>
              <div className="text-[10px] text-zinc-500">
                {diagnostics?.sdkVersion || `@google/genai ${veoCapabilities?.sdkVersion || '3.6.1'}`}
              </div>
            </div>

            <div className="rounded-xl border border-zinc-800/90 bg-[#0D0D10] p-2.5 space-y-0.5">
              <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                Model ID &amp; API Version
              </div>
              <div className="font-mono text-zinc-100">
                {diagnostics?.model || veoCapabilities?.model || 'gemini-omni-1.2-flash'}
              </div>
              <div className="font-mono text-[10px] text-blue-300 truncate" title={diagnostics?.endpoint || 'https://generativelanguage.googleapis.com/v1beta/interactions'}>
                {diagnostics?.endpoint || 'https://generativelanguage.googleapis.com/v1beta/interactions'}
              </div>
            </div>

            <div className="rounded-xl border border-zinc-800/90 bg-[#0D0D10] p-2.5 space-y-0.5">
              <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                Authentication &amp; Access
              </div>
              <div
                className={`font-medium ${
                  diagnostics?.authStatus === 'authenticated'
                    ? 'text-emerald-300'
                    : diagnostics?.authStatus === 'missing_key' ||
                        diagnostics?.authStatus === 'invalid_key' ||
                        diagnostics?.authStatus === 'permission_denied'
                      ? 'text-amber-300'
                      : 'text-zinc-200'
                }`}
              >
                {diagnostics
                  ? formatAuthStatusLabel(diagnostics.authStatus)
                  : veoCapabilities?.apiKeyConfigured
                    ? 'Configured on Server'
                    : 'Not Configured'}
              </div>
              <div className="text-[10px] text-zinc-400">
                {diagnostics ? formatAccessStatusLabel(diagnostics.accessStatus) : 'Click Check Model Access'}
              </div>
            </div>

            <div className="rounded-xl border border-zinc-800/90 bg-[#0D0D10] p-2.5 space-y-0.5">
              <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                Clip &amp; Assembly Status
              </div>
              <div className="text-zinc-100 font-medium">
                Test Clip:{' '}
                <span className={verifiedTestClip?.playbackVerified ? 'text-emerald-300' : 'text-amber-300'}>
                  {verifiedTestClip?.playbackVerified ? 'Verified Playable' : 'Not Tested'}
                </span>
              </div>
              <div className="text-[10px] text-zinc-400">
                {aiJob
                  ? `Presentation: ${completedClipCount}/${aiJob.clips.length} clips · `
                  : ''}
                Assembly Engine: {ffmpegAssemblyAvailable ? 'FFmpeg Verified' : 'Unavailable (Clips/ZIP only)'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px]">
            <div className="rounded-xl border border-zinc-800/80 bg-[#0B0B0E] px-3 py-2 text-zinc-400">
              <span className="text-zinc-300 font-semibold">Quota &amp; Billing: </span>
              {diagnostics?.quotaStatus ||
                'Gemini Omni API uses separate server-side API billing (not Google Flow credits).'}
            </div>
            <div className="rounded-xl border border-zinc-800/80 bg-[#0B0B0E] px-3 py-2 text-zinc-400">
              <span className="text-zinc-300 font-semibold">Last API Error: </span>
              {lastDiagnosticErr ? (
                <span className="text-red-300">
                  HTTP {lastDiagnosticErr.statusCode} ({lastDiagnosticErr.code}) — {lastDiagnosticErr.message}
                </span>
              ) : (
                <span className="text-emerald-300">None recorded</span>
              )}
            </div>
          </div>
        </section>

        {/* Explicit Single-Clip "Test Video API" Confirmation Gate */}
        {showTestConfirm && (
          <section className="rounded-2xl border border-emerald-500/40 bg-emerald-500/8 p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <FlaskConical className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1">
                  <h3 className="text-xs font-semibold text-emerald-100">
                    Confirm Single-Clip Test Video API Request (1 Clip · 6s · 720p · 16:9)
                  </h3>
                  <p className="text-xs text-emerald-200/85 leading-relaxed">
                    Before generating all {clipPlan.length} scenes, this sends <strong>1 small test video request</strong> to{' '}
                    <code className="text-emerald-100">POST /v1beta/interactions</code> using{' '}
                    <code className="text-emerald-100">gemini-omni-1.2-flash</code> and one existing website reference image. Separate Gemini API billing applies (does not use Google Flow credits).
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowTestConfirm(false)}
                className="text-emerald-300 hover:text-white cursor-pointer"
                aria-label="Close test confirmation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-500/20 bg-[#101214] p-3 text-[11px]">
              {testReferencePreviewUrl && (
                <img
                  src={testReferencePreviewUrl}
                  alt="Reference screenshot for 6s API test clip"
                  className="w-24 h-14 rounded-lg object-cover border border-zinc-800 shrink-0"
                />
              )}
              <div className="space-y-0.5 text-zinc-300">
                <div>
                  <strong>Model:</strong> <span className="font-mono">gemini-omni-1.2-flash</span> ·{' '}
                  <strong>API Version:</strong> <span className="font-mono">v1beta</span>
                </div>
                <div>
                  <strong>Format:</strong> 6 seconds · 720p · 16:9 · 1 website reference image
                </div>
                <div className="text-zinc-400">
                  <strong>Prompt:</strong> Smooth cinematic website interface reveal for {brief.websiteName}
                </div>
              </div>
            </div>

            {diagnostics?.authStatus === 'missing_key' && (
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/12 px-3 py-2 text-xs text-amber-200">
                No server-side <strong>GEMINI_API_KEY</strong> is currently configured in{' '}
                <strong>Settings &gt; Secrets</strong>. Configure a billing-enabled API key to test Gemini Omni, or switch to{' '}
                <strong>Google Flow — External Workflow</strong>.
              </div>
            )}

            <label className="flex items-center gap-2 text-xs text-zinc-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={testCostChecked}
                onChange={(e) => setTestCostChecked(e.target.checked)}
                className="rounded border-zinc-700 bg-zinc-900 text-emerald-500"
              />
              I approve submitting 1 paid 6-second 720p test clip request to{' '}
              <code className="text-zinc-100">gemini-omni-1.2-flash</code> (v1beta).
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!testCostChecked || isRunningTestClip}
                onClick={() => void handleConfirmRunTestClip()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {isRunningTestClip ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                {isRunningTestClip ? 'Generating 6s Test Clip…' : 'Run 6s Test Video API'}
              </button>
              <button
                type="button"
                onClick={() => setShowTestConfirm(false)}
                className="px-3 py-2 rounded-lg border border-zinc-700 bg-[#18181D] text-xs text-zinc-300 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </section>
        )}

        {/* Explicit Full 6-Scene Paid Generation Confirmation Gate */}
        {showFullCostConfirm && (
          <section className="rounded-2xl border border-amber-500/40 bg-amber-500/8 p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1">
                  <h3 className="text-xs font-semibold text-amber-100">
                    Confirm Paid Full Website Presentation ({clipPlan.length} Individual Scene Clips)
                  </h3>
                  <p className="text-xs text-amber-200/85 leading-relaxed">
                    This will generate <strong>{clipPlan.length} individual scene clips</strong> ({videoState.targetDurationSec}s total · {aiAspectRatio} · {aiResolution}) via{' '}
                    <code className="text-amber-100">gemini-omni-1.2-flash</code> on{' '}
                    <code className="text-amber-100">v1beta</code>. Every completed clip is preserved individually if a later scene fails, with individual MP4 downloads and a ZIP archive.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowFullCostConfirm(false)}
                className="text-amber-300 hover:text-white cursor-pointer"
                aria-label="Close confirmation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {clipPlan.map((clip) => (
                <div
                  key={clip.clipIndex}
                  className="rounded-lg border border-amber-500/20 bg-[#121216] px-2.5 py-2 text-[11px]"
                >
                  <div className="flex items-center justify-between text-zinc-200 font-medium">
                    <span>Scene {clip.clipIndex + 1}</span>
                    <span className="font-mono text-amber-300">{clip.durationSec}s</span>
                  </div>
                  <div className="text-zinc-400 truncate mt-0.5">{clip.sceneTitle}</div>
                </div>
              ))}
            </div>

            <label className="flex items-center gap-2 text-xs text-zinc-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={fullCostChecked}
                onChange={(e) => setFullCostChecked(e.target.checked)}
                className="rounded border-zinc-700 bg-zinc-900 text-blue-500"
              />
              I approve submitting {clipPlan.length} paid Gemini Omni API clip request{clipPlan.length === 1 ? '' : 's'} (separate API billing, not Google Flow credits).
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!fullCostChecked || isStartingAiJob}
                onClick={() => void handleConfirmAndStartAiVideo()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {isStartingAiJob ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                Confirm &amp; Generate {clipPlan.length} Scene Clips
              </button>
              <button
                type="button"
                onClick={() => setShowFullCostConfirm(false)}
                className="px-3 py-2 rounded-lg border border-zinc-700 bg-[#18181D] text-xs text-zinc-300 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </section>
        )}

        {/* Live AI Video Generation Job Tracker (Preserves Successful Clips, Retries Failed Scenes, ZIP Export) */}
        {aiJob && (
          <section className="rounded-2xl border border-zinc-800 bg-[#111114] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {isAiJobRunning ? (
                  <Loader2 className="w-4 h-4 animate-spin text-blue-400" aria-hidden="true" />
                ) : aiJob.status === 'completed' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-amber-400" aria-hidden="true" />
                )}
                <h3 className="text-xs font-semibold text-zinc-100">
                  Gemini Omni Presentation · {aiJob.model} ({aiJob.apiVersion} · {aiJob.aspectRatio} · {aiJob.resolution})
                </h3>
                <span className="px-2 py-0.5 rounded bg-zinc-800 text-[10px] font-mono uppercase text-zinc-300">
                  {aiJob.status} ({completedClipCount}/{aiJob.clips.length})
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isAiJobRunning && (
                  <button
                    type="button"
                    onClick={() => void handleAbortAiJob()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-red-500/40 bg-red-500/10 text-red-200 hover:bg-red-500/20 text-xs cursor-pointer"
                  >
                    <StopCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    Stop Job
                  </button>
                )}

                {completedClipCount > 0 && (
                  <button
                    type="button"
                    disabled={isExportingClipsZip}
                    onClick={() => void handleDownloadAllClipsZip()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-500/40 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/20 text-xs font-medium cursor-pointer disabled:opacity-50"
                  >
                    {isExportingClipsZip ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <FolderArchive className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    Download {completedClipCount} Clip{completedClipCount === 1 ? '' : 's'} (ZIP)
                  </button>
                )}

                {!isAiJobRunning && completedClipCount > 1 && ffmpegAssemblyAvailable && (
                  <button
                    type="button"
                    disabled={isAssemblingPartial}
                    onClick={() => void handleAssembleCompletedClips()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-blue-500/40 bg-blue-500/15 text-blue-200 hover:bg-blue-500/25 text-xs font-medium cursor-pointer disabled:opacity-50"
                  >
                    {isAssemblingPartial ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Film className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    Combine {completedClipCount} Clips into 1 MP4
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {aiJob.clips.map((clip) => (
                <div
                  key={clip.clipIndex}
                  className="rounded-xl border border-zinc-800 bg-[#0D0D10] p-3 flex items-start justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[10px] text-zinc-500">
                        CLIP {clip.clipIndex + 1}
                      </span>
                      <span className="font-medium text-zinc-100 truncate">
                        {clip.sceneTitle}
                      </span>
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      Scenes {clip.sceneNumbers.join(', ')} · {clip.probe?.durationSec ? `${clip.probe.durationSec.toFixed(1)}s` : `${clip.durationSec}s`}
                      {clip.probe ? ` · ${clip.probe.width}×${clip.probe.height}` : ''}
                      {clip.sizeBytes ? ` · ${formatBytes(clip.sizeBytes)}` : ''}
                    </div>
                    {clip.error && (
                      <div className="space-y-1">
                        <div className="text-[11px] text-red-300 leading-snug">
                          {clip.errorStatusCode ? `[HTTP ${clip.errorStatusCode}] ` : ''}
                          {clip.error}
                        </div>
                        {clip.troubleshooting && (
                          <div className="text-[10px] text-zinc-400 leading-snug">
                            {clip.troubleshooting}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-medium uppercase ${
                        clip.status === 'completed'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : clip.status === 'generating'
                            ? 'bg-blue-500/15 text-blue-300'
                            : clip.status === 'failed'
                              ? 'bg-red-500/15 text-red-300'
                              : 'bg-zinc-800 text-zinc-400'
                      }`}
                    >
                      {clip.status}
                    </span>

                    {clip.clipUrl && clip.status === 'completed' && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={previewingClipIndex === clip.clipIndex}
                          onClick={() => void handlePreviewSingleClip(clip)}
                          className="inline-flex items-center gap-1 text-[11px] text-emerald-300 hover:text-emerald-200 cursor-pointer"
                        >
                          <Play className="w-3 h-3" aria-hidden="true" />
                          Preview
                        </button>
                        <a
                          href={`${clip.clipUrl}?download=1`}
                          download={`${brief.projectSlug}-scene-${String(clip.clipIndex + 1).padStart(2, '0')}.mp4`}
                          className="text-[11px] text-blue-400 hover:text-blue-300 underline"
                        >
                          MP4
                        </a>
                      </div>
                    )}

                    {clip.status === 'failed' && !isAiJobRunning && (
                      <button
                        type="button"
                        disabled={retryingClipIndex === clip.clipIndex}
                        onClick={() => void handleRetrySingleClip(clip.clipIndex)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-amber-500/40 bg-amber-500/12 hover:bg-amber-500/20 text-[11px] text-amber-200 cursor-pointer disabled:opacity-50"
                      >
                        {retryingClipIndex === clip.clipIndex ? (
                          <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                        ) : (
                          <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        )}
                        Retry Scene
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Validated Video Preview & Direct MP4 Download Card (Test Clip, Full AI Video, or Imported Google Flow) */}
        {activeDownloadableVideo && (
          <section className="rounded-2xl border border-emerald-500/35 bg-[#111114] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                  <span>
                    {studioVideo
                      ? studioVideoSourceLabel || 'Validated Video Ready'
                      : 'Validated Local FFmpeg Video Ready'}
                  </span>
                </div>
                <div className="text-[11px] text-zinc-400 font-mono">
                  {activeDownloadableVideo.artifact.filename} ·{' '}
                  {activeDownloadableVideo.artifact.width}×{activeDownloadableVideo.artifact.height} ·{' '}
                  {activeDownloadableVideo.artifact.durationSec.toFixed(1)}s ·{' '}
                  {formatBytes(activeDownloadableVideo.blob.size)} ·{' '}
                  {activeDownloadableVideo.blob.type || 'video/mp4'} ·{' '}
                  {activeDownloadableVideo.diagnostics.mp4Boxes.slice(0, 4).join(' / ')}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadActiveMp4}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  Download MP4
                </button>
                {studioVideo && (
                  <button
                    type="button"
                    onClick={() => replaceStudioVideo(null)}
                    className="px-2.5 py-1.5 rounded-lg border border-zinc-700 text-xs text-zinc-400 hover:text-white cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="rounded-xl overflow-hidden border border-zinc-800 bg-black flex items-center justify-center max-h-[380px]">
              <video
                key={activeDownloadableVideo.objectUrl}
                src={activeDownloadableVideo.objectUrl}
                controls
                playsInline
                preload="metadata"
                className="w-full max-h-[380px] object-contain"
              />
            </div>
          </section>
        )}

        {/* Creative Concept & Brand Intelligence Summary */}
        <section className="rounded-2xl border border-zinc-800 bg-[#111114] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
              Creative Concept &amp; Production Guide
            </h3>
            <button
              type="button"
              onClick={() => void handleCopyText('concept', brief.creativeDirectionMarkdown)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-zinc-800 bg-[#17171B] hover:border-zinc-700 text-[11px] text-zinc-300 hover:text-white cursor-pointer"
            >
              {copiedKey === 'concept' ? (
                <>
                  <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                  Copied Brief
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" aria-hidden="true" />
                  Copy Creative Direction
                </>
              )}
            </button>
          </div>

          <p className="text-xs text-zinc-300 leading-relaxed">{brief.creativeConcept}</p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[11px]">
            <div className="rounded-xl border border-zinc-800/90 bg-[#0D0D10] p-3 space-y-1.5">
              <div className="text-zinc-500 uppercase tracking-wider text-[10px] font-semibold">
                Brand Palette
              </div>
              <div className="flex items-center gap-1.5">
                {brief.brandColors.swatches.slice(0, 5).map((hex, i) => (
                  <span
                    key={`${hex}-${i}`}
                    title={hex}
                    className="h-5 flex-1 rounded border border-white/10"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
              <div className="font-mono text-[10px] text-zinc-400 truncate">
                {brief.brandColors.primary} · {brief.brandColors.accent}
              </div>
            </div>

            <div className="rounded-xl border border-zinc-800/90 bg-[#0D0D10] p-3 space-y-1">
              <div className="text-zinc-500 uppercase tracking-wider text-[10px] font-semibold">
                Typography &amp; Hero
              </div>
              <div className="text-zinc-200 font-medium truncate">
                {brief.typography.headingFont} / {brief.typography.bodyFont}
              </div>
              <div className="text-zinc-400 truncate">{brief.typography.heroHeadline}</div>
            </div>

            <div className="rounded-xl border border-zinc-800/90 bg-[#0D0D10] p-3 space-y-1">
              <div className="text-zinc-500 uppercase tracking-wider text-[10px] font-semibold">
                {activeEngine === 'gemini-omni' ? 'Gemini Omni API Flow' : 'Google Flow External Steps'}
              </div>
              <div className="text-zinc-300 leading-snug">
                {activeEngine === 'gemini-omni'
                  ? '1. Verify v1beta Access · 2. Test Video API (6s) · 3. Generate 6 Scenes · 4. Download Clips/ZIP'
                  : '1. Export ZIP · 2. Open Google Flow · 3. Upload start/end frames + prompts · 4. Import MP4'}
              </div>
            </div>
          </div>
        </section>

        {/* Individually Copyable Scene Prompts List */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                Scene-by-Scene Cinematic Prompts ({brief.scenePrompts.length} Scenes · {brief.targetDurationSec.toFixed(1)}s)
              </h3>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                Each scene prompt is tailored to {brief.websiteName} and paired with rendered start/end reference frames.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyText('all-prompts', brief.storyboardMarkdown)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-800 bg-[#17171B] hover:border-zinc-700 text-xs text-zinc-200 cursor-pointer"
              >
                {copiedKey === 'all-prompts' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                    Copied All Prompts
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    Copy All Prompts
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={isStoryboardBusy}
                onClick={() => void onGenerateStoryboard()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-800 bg-[#17171B] hover:border-zinc-700 text-xs text-zinc-300 hover:text-white cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className="w-3 h-3" aria-hidden="true" />
                Refresh Storyboard
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3">
            {brief.scenePrompts.map((sp) => {
              const thumb = thumbnails[sp.sceneId];
              const isCopied = copiedKey === sp.sceneId;

              return (
                <article
                  key={sp.sceneId}
                  className="rounded-2xl border border-zinc-800/90 bg-[#111114] p-3.5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-24 h-[54px] rounded-lg overflow-hidden border border-zinc-800 bg-black shrink-0">
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={`Keyframe preview for Scene ${sp.sceneNumber}`}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-zinc-700">
                            <Film className="w-4 h-4" />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300">
                            SCENE {String(sp.sceneNumber).padStart(2, '0')}
                          </span>
                          <h4 className="text-xs font-semibold text-zinc-100">{sp.name}</h4>
                          <span className="font-mono text-[11px] text-blue-300">
                            {sp.startTimeSec.toFixed(1)}s – {sp.endTimeSec.toFixed(1)}s ({sp.durationSec.toFixed(1)}s)
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                          <span>Camera: {sp.cameraMovement}</span>
                          <span className="text-zinc-600">·</span>
                          <span>Transition: {sp.transition}</span>
                          <span className="text-zinc-600">·</span>
                          <span className="text-zinc-500">
                            Refs: {sp.recommendedReferences.join(', ')}
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleCopyText(sp.sceneId, sp.prompt)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-700 bg-[#18181D] hover:bg-zinc-800 text-xs font-medium text-zinc-100 transition-colors cursor-pointer shrink-0"
                    >
                      {isCopied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                          Copied Prompt
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          Copy Prompt
                        </>
                      )}
                    </button>
                  </div>

                  <pre className="rounded-xl border border-zinc-800/80 bg-[#0A0A0D] p-3 text-[11px] leading-relaxed text-zinc-300 whitespace-pre-wrap font-sans overflow-x-auto">
                    {sp.prompt}
                  </pre>
                </article>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
