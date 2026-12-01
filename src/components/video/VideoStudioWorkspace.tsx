import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { lazyWithRetry } from '../../lib/lazyWithRetry';
import {
  AlertCircle,
  Clapperboard,
  Film,
  Gauge,
  Globe,
  Layers,
  LayoutGrid,
  Loader2,
  Package,
  Palette,
  Plus,
  RefreshCw,
  Sliders,
  Sparkles,
  Type,
  Wand2,
  X,
} from 'lucide-react';
import type {
  ActiveCustomTemplateRuntimePayload,
  StoredCustomTemplate,
} from '../../types/customTemplate';
import { getCustomTemplate, listCustomTemplates } from '../../lib/customTemplateStorage';
import {
  applyCustomTemplateToVideoState,
  buildActiveCustomTemplateRuntimePayload,
} from '../../lib/customTemplateRuntime';
import { buildUniversalTemplateAssetBindings } from '../../lib/templateAssetBindings';
import { ensureApprovedAdvancedTemplateLoaded } from '../../remotion/customRegistry';
import type { MockupProject } from '../../types/mockup';
import {
  DEFAULT_MORPH_PRO_CONFIG,
  VIDEO_RESOLUTIONS,
  type CreativeGenerationMode,
  type MorphProDurationPreset,
  type VeoCapabilities,
  type VerifiedVideoRuntimeArtifact,
  type VideoExportDiagnostics,
  type VideoExportStage,
  type VideoFormat,
  type VideoProjectState,
  type VideoRenderEngineId,
  type VideoResolutionPresetId,
  type VideoScene,
  type VideoStylePresetId,
} from '../../types/video';
import {
  analyzeWebsiteApi,
  deleteRenderedVideoApi,
  fetchVeoCapabilitiesApi,
  generateAiStoryboardApi,
  generateVeoClipApi,
  regenerateSceneWithAiApi,
  uploadAudioTrackApi,
} from '../../lib/videoClient';
import {
  buildVerifiedVideoRuntimeArtifact,
  CORRUPTED_MP4_ERROR_MESSAGE,
} from '../../lib/videoArtifactVerifier';
import {
  renderProjectVideoToServer,
  type VideoRenderProgress,
} from '../../lib/videoExportPipeline';
import {
  probeRemotionWebCapabilities,
  renderWebsiteVideoOnWeb,
  resolveEffectiveExportConfig,
  type RemotionBrowserSupportReport,
} from '../../lib/remotionWebRenderer';
import {
  preloadVideoMediaBank,
  renderSceneThumbnailDataUrl,
  resolveBestScreenshotsForVideo,
  type LoadedVideoMediaBank,
} from '../../lib/videoMotionEngine';
import {
  addSceneToStoryboard,
  buildCreativeRemixStoryboard,
  buildStoryboardForStyle,
  createInitialVideoState,
  DURATION_PRESETS,
  getTotalDurationSec,
  regenerateSingleScene,
  removeSceneById,
  reorderScenes,
  resolveActiveSceneAtTime,
  scaleScenesToDuration,
  VIDEO_STYLE_PRESETS,
} from '../../lib/videoStoryboard';
import { buildProceduralSoundtrackWavBlob } from '../../lib/soundDesign';
import {
  buildRemotionInputProps,
  calculateRemotionTimeline,
} from '../../remotion/types';
import { isValidPublicUrlInput } from '../../lib/geometry';
import { AppErrorBoundary } from '../AppErrorBoundary';
import { AdvancedExportPanel } from './AdvancedExportPanel';
import { CreativeControlsPanel } from './CreativeControlsPanel';
import { MorphProSettingsPanel } from './MorphProSettingsPanel';
import {
  RemotionPlayerStage,
  type RemotionServerCapabilities,
} from './RemotionPlayerStage';
import { VideoRenderModal } from './VideoRenderModal';
import { VideoSceneInspector } from './VideoSceneInspector';
import { VideoTimeline } from './VideoTimeline';

const AiVideoWorkflowPanel = lazyWithRetry(() =>
  import('./AiVideoWorkflowPanel').then((m) => ({ default: m.AiVideoWorkflowPanel }))
);
const TemplateGalleryModal = lazyWithRetry(() =>
  import('./TemplateGalleryModal').then((m) => ({ default: m.TemplateGalleryModal }))
);
const CustomTemplateEditorModal = lazyWithRetry(() =>
  import('./CustomTemplateEditorModal').then((m) => ({ default: m.CustomTemplateEditorModal }))
);

interface VideoStudioWorkspaceProps {
  project: MockupProject;
  projects: MockupProject[];
  videoState: VideoProjectState | null;
  urlInput: string;
  isCapturing: boolean;
  safeMode?: boolean;
  driveConnected?: boolean;
  onOpenCloudStorage?: () => void;
  onProjectCloudUpdated?: (nextProject: MockupProject) => void;
  onSelectProject: (projectId: string) => void;
  onUrlInputChange: (url: string) => void;
  onSetVideoState: (next: VideoProjectState) => void;
  onEnsureScreenshots: (url: string) => Promise<MockupProject | null>;
  onReturnToDashboard?: () => void;
  onEnableSafeMode?: () => void;
}

function hasUnhydratedCloudScreenshots(project: MockupProject): boolean {
  const buckets = [project.screenshots, project.viewportScreenshots, project.fullPageScreenshots];
  for (const bucket of buckets) {
    if (!bucket) continue;
    for (const asset of Object.values(bucket)) {
      if (!asset) continue;
      if (!asset.dataUrl && asset.driveFileId) return true;
      if (asset.segments?.some((seg) => !seg.dataUrl && seg.driveFileId)) return true;
    }
  }
  return false;
}

export function VideoStudioWorkspace({
  project,
  projects,
  videoState: rawVideoState,
  urlInput,
  isCapturing,
  safeMode = false,
  driveConnected = false,
  onOpenCloudStorage,
  onProjectCloudUpdated,
  onSelectProject,
  onUrlInputChange,
  onSetVideoState,
  onEnsureScreenshots,
  onReturnToDashboard,
  onEnableSafeMode,
}: VideoStudioWorkspaceProps) {
  const fallbackStateMapRef = useRef<Map<string, VideoProjectState>>(new Map());

  const videoState: VideoProjectState = useMemo(() => {
    if (rawVideoState) return rawVideoState;
    const cached = fallbackStateMapRef.current.get(project.id);
    if (cached) return cached;
    const created = createInitialVideoState(null, project.name, project.websiteUrl);
    fallbackStateMapRef.current.set(project.id, created);
    return created;
  }, [rawVideoState, project.id, project.name, project.websiteUrl]);

  const latestVideoStateRef = useRef<VideoProjectState>(videoState);
  latestVideoStateRef.current = videoState;

  const onUpdateVideoState = useCallback(
    (updater: (prev: VideoProjectState) => VideoProjectState) => {
      const next = updater(latestVideoStateRef.current);
      latestVideoStateRef.current = next;
      onSetVideoState(next);
    },
    [onSetVideoState]
  );

  const [studioTab, setStudioTab] = useState<'timeline' | 'ai-studio'>('timeline');
  const [selectedSceneId, setSelectedSceneId] = useState<string | null>(
    () => videoState.scenes[0]?.id || null
  );
  const [currentTimeSec, setCurrentTimeSec] = useState(0.5);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLooping, setIsLooping] = useState(true);
  const [customDurationMode, setCustomDurationMode] = useState(false);

  const [isWorkflowRunning, setIsWorkflowRunning] = useState(false);
  const [isRegeneratingScene, setIsRegeneratingScene] = useState(false);
  const [workflowStatus, setWorkflowStatus] = useState<string | null>(null);
  const [workflowError, setWorkflowError] = useState<string | null>(null);
  const [isTemplateGalleryOpen, setIsTemplateGalleryOpen] = useState(false);
  const [activeCustomTemplate, setActiveCustomTemplate] = useState<StoredCustomTemplate | null>(null);
  const [activeCustomRuntime, setActiveCustomRuntime] =
    useState<ActiveCustomTemplateRuntimePayload | null>(null);
  const [customTemplateCount, setCustomTemplateCount] = useState(0);
  const [isActiveCustomEditorOpen, setIsActiveCustomEditorOpen] = useState(false);
  const [showCreativeControls, setShowCreativeControls] = useState(false);
  const [showAdvancedExport, setShowAdvancedExport] = useState(false);
  const [showMorphProSettings, setShowMorphProSettings] = useState(false);

  const [isUploadingAudio, setIsUploadingAudio] = useState(false);
  const [veoCapabilities, setVeoCapabilities] = useState<VeoCapabilities | null>(null);
  const [remotionBrowserSupport, setRemotionBrowserSupport] =
    useState<RemotionBrowserSupportReport | null>(null);
  const [remotionServerCaps, setRemotionServerCaps] =
    useState<RemotionServerCapabilities | null>(null);
  const [synthAudioUrl, setSynthAudioUrl] = useState<string | null>(null);

  // Media bank & thumbnails
  const [mediaBank, setMediaBank] = useState<LoadedVideoMediaBank>({
    devices: {},
    veoVideos: {},
  });
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});

  // Render modal & verified Blob artifact state
  const [isRenderModalOpen, setIsRenderModalOpen] = useState(false);
  const [exportStage, setExportStage] = useState<VideoExportStage>('idle');
  const [isRenderingVideo, setIsRenderingVideo] = useState(false);
  const [renderProgress, setRenderProgress] = useState<VideoRenderProgress | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [verifiedRuntime, setVerifiedRuntime] = useState<VerifiedVideoRuntimeArtifact | null>(null);
  const [failedDiagnostics, setFailedDiagnostics] = useState<VideoExportDiagnostics | null>(null);
  const verifiedRuntimeRef = useRef<VerifiedVideoRuntimeArtifact | null>(null);
  const renderAbortRef = useRef<AbortController | null>(null);

  const replaceVerifiedRuntime = useCallback((next: VerifiedVideoRuntimeArtifact | null) => {
    const prev = verifiedRuntimeRef.current;
    if (prev && prev.objectUrl !== next?.objectUrl) {
      URL.revokeObjectURL(prev.objectUrl);
    }
    verifiedRuntimeRef.current = next;
    setVerifiedRuntime(next);
  }, []);

  useEffect(() => {
    return () => {
      if (verifiedRuntimeRef.current) {
        URL.revokeObjectURL(verifiedRuntimeRef.current.objectUrl);
        verifiedRuntimeRef.current = null;
      }
    };
  }, []);

  const totalDurationSec = useMemo(
    () => getTotalDurationSec(videoState.scenes),
    [videoState.scenes]
  );

  const resolvedExport = useMemo(
    () => resolveEffectiveExportConfig(videoState),
    [videoState]
  );

  const resolutionSpec = VIDEO_RESOLUTIONS[videoState.resolution] || VIDEO_RESOLUTIONS['1080p'];
  const activeRenderEngine: VideoRenderEngineId = videoState.renderEngine || 'remotion-browser';

  const remotionTimeline = useMemo(
    () => calculateRemotionTimeline(videoState.scenes, resolvedExport.fps, videoState.stylePreset),
    [videoState.scenes, resolvedExport.fps, videoState.stylePreset]
  );

  const remotionTimelineRef = useRef(remotionTimeline);
  remotionTimelineRef.current = remotionTimeline;

  const soundTimelineKey = useMemo(
    () =>
      `${remotionTimeline.fps}:${remotionTimeline.totalFrames}:${remotionTimeline.items
        .map(
          (item) =>
            `${item.scene.id}:${item.startFrame}:${item.durationInFrames}:${item.transitionFrames}`
        )
        .join('|')}`,
    [remotionTimeline]
  );

  // Build / clean up procedural studio WAV sound design track whenever Sound Design is enabled
  const soundEnabled = Boolean(
    videoState.soundDesign?.enabled &&
      videoState.soundDesign?.includeSynthAccents &&
      !videoState.soundDesign?.silentExport &&
      !videoState.audioTrack?.audioId
  );
  const soundAccentIntensity = videoState.soundDesign?.accentIntensity ?? 0.55;
  const soundFadeIn = videoState.soundDesign?.fadeInSec ?? 0.8;
  const soundFadeOut = videoState.soundDesign?.fadeOutSec ?? 1.4;

  useEffect(() => {
    if (!soundEnabled) {
      setSynthAudioUrl((prev) => {
        if (!prev) return prev;
        URL.revokeObjectURL(prev);
        return null;
      });
      return;
    }
    const blob = buildProceduralSoundtrackWavBlob({
      timeline: remotionTimelineRef.current,
      accentIntensity: soundAccentIntensity,
      fadeInSec: soundFadeIn,
      fadeOutSec: soundFadeOut,
    });
    const url = URL.createObjectURL(blob);
    setSynthAudioUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return url;
    });
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [soundEnabled, soundTimelineKey, soundAccentIntensity, soundFadeIn, soundFadeOut]);

  const resolvedAudioUrl = useMemo(() => {
    if (videoState.soundDesign?.silentExport) return null;
    if (videoState.audioTrack?.audioId) {
      return `/api/video/audio/${encodeURIComponent(videoState.audioTrack.audioId)}`;
    }
    return soundEnabled ? synthAudioUrl : null;
  }, [videoState.soundDesign?.silentExport, videoState.audioTrack?.audioId, soundEnabled, synthAudioUrl]);

  // Lightweight count of installed custom templates
  useEffect(() => {
    let cancelled = false;
    listCustomTemplates()
      .then((list) => {
        if (!cancelled) setCustomTemplateCount(list.length);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Lazily hydrate ONLY the currently active custom template (plus approved Type B module if needed)
  useEffect(() => {
    const id = videoState.activeCustomTemplateId;
    if (!id) {
      setActiveCustomTemplate(null);
      setActiveCustomRuntime(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const tpl = await getCustomTemplate(id);
        if (cancelled) return;
        if (!tpl) {
          setActiveCustomTemplate(null);
          setActiveCustomRuntime(null);
          return;
        }
        if (
          tpl.manifest.templateType === 'advanced-remotion' &&
          tpl.developerApproval?.approved
        ) {
          await ensureApprovedAdvancedTemplateLoaded(tpl.templateId);
        }
        const runtime = await buildActiveCustomTemplateRuntimePayload(tpl);
        if (cancelled) return;
        setActiveCustomTemplate(tpl);
        setActiveCustomRuntime(runtime);
      } catch {
        if (!cancelled) {
          setActiveCustomTemplate(null);
          setActiveCustomRuntime(null);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [videoState.activeCustomTemplateId]);

  const remotionInputProps = useMemo(
    () =>
      buildRemotionInputProps(project, videoState, {
        resolvedAudioUrl: resolvedAudioUrl || undefined,
        customTemplate: activeCustomRuntime,
      }),
    [project, videoState, resolvedAudioUrl, activeCustomRuntime]
  );

  const sceneIdsKey = useMemo(
    () => videoState.scenes.map((s) => s.id).join('|'),
    [videoState.scenes]
  );

  // Keep selectedSceneId valid whenever scene list membership changes
  useEffect(() => {
    const ids = sceneIdsKey ? sceneIdsKey.split('|') : [];
    if (ids.length === 0) {
      setSelectedSceneId((prev) => (prev === null ? prev : null));
      return;
    }
    setSelectedSceneId((prev) => (prev && ids.includes(prev) ? prev : ids[0]));
  }, [sceneIdsKey]);

  // Query Veo & Remotion Server capabilities once on mount
  useEffect(() => {
    let active = true;
    fetchVeoCapabilitiesApi()
      .then((caps) => {
        if (active) setVeoCapabilities(caps);
      })
      .catch(() => {});
    fetch('/api/video/remotion-capabilities', { credentials: 'same-origin' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) setRemotionServerCaps(data as RemotionServerCapabilities);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Probe live browser WebCodecs / @remotion/web-renderer support whenever export dimensions/bitrate/format change
  useEffect(() => {
    let cancelled = false;
    const bitrateArg =
      resolvedExport.config.bitrateMode === 'remotion-preset'
        ? resolvedExport.config.remotionQualityPreset
        : resolvedExport.config.videoBitrateBps;
    probeRemotionWebCapabilities({
      width: resolvedExport.compositionWidth,
      height: resolvedExport.compositionHeight,
      fps: resolvedExport.fps,
      format: videoState.format,
      scale: resolvedExport.scale,
      videoBitrate: bitrateArg,
      muted: !resolvedAudioUrl,
    }).then((report) => {
      if (!cancelled) setRemotionBrowserSupport(report);
    });
    return () => {
      cancelled = true;
    };
  }, [
    resolvedExport.compositionWidth,
    resolvedExport.compositionHeight,
    resolvedExport.fps,
    resolvedExport.scale,
    resolvedExport.config.bitrateMode,
    resolvedExport.config.remotionQualityPreset,
    resolvedExport.config.videoBitrateBps,
    videoState.format,
    resolvedAudioUrl,
  ]);

  // Preload screenshots & Veo clips whenever project screenshots or scene Veo URLs change
  const mediaSignature = useMemo(() => {
    const best = resolveBestScreenshotsForVideo(project);
    const shotSig = (['desktop', 'laptop', 'tablet', 'smartphone'] as const)
      .map((d) => `${d}:${best[d]?.capturedAt || 0}:${best[d]?.segments?.length || 1}`)
      .join('|');
    const veoSig = videoState.scenes.map((s) => `${s.id}:${s.veoClipUrl || ''}`).join('|');
    return `${project.id}::${shotSig}::${veoSig}`;
  }, [project, videoState.scenes]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let effectiveProject = project;
      if (hasUnhydratedCloudScreenshots(project)) {
        try {
          const { hydrateProjectScreenshotsForRemotion } = await import(
            '../../lib/cloudProjectSync'
          );
          const hydrated = await hydrateProjectScreenshotsForRemotion(project);
          if (cancelled) return;
          effectiveProject = hydrated.project;
          if (hydrated.hydratedFromDrive > 0 || hydrated.hydratedFromCache > 0) {
            onProjectCloudUpdated?.(hydrated.project);
          }
        } catch {
          // Remain usable with available local screenshots if offline
        }
      }
      const bank = await preloadVideoMediaBank(effectiveProject, videoState.scenes);
      if (!cancelled) {
        setMediaBank(bank);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaSignature]);

  const thumbnailSignature = useMemo(() => {
    const scenesSig = videoState.scenes
      .map(
        (s) =>
          `${s.id}:${s.component}:${s.name}:${s.overlayTitle}:${s.durationSec}:${s.backgroundStyle}:${s.deviceFocus || ''}`
      )
      .join('|');
    const analysisSig = videoState.analysis
      ? `${videoState.analysis.analyzedAt ?? ''}:${videoState.analysis.siteName ?? ''}:${videoState.analysis.brandColors?.accent ?? ''}`
      : 'none';
    return `${scenesSig}::${analysisSig}`;
  }, [videoState.scenes, videoState.analysis]);

  const scenesForThumbsRef = useRef(videoState.scenes);
  scenesForThumbsRef.current = videoState.scenes;
  const analysisForThumbsRef = useRef(videoState.analysis);
  analysisForThumbsRef.current = videoState.analysis;

  // Generate crisp storyboard thumbnails whenever scene visuals, analysis, or mediaBank change
  useEffect(() => {
    const nextThumbs: Record<string, string> = {};
    for (const scene of scenesForThumbsRef.current) {
      try {
        nextThumbs[scene.id] = renderSceneThumbnailDataUrl(
          scene,
          analysisForThumbsRef.current,
          mediaBank,
          208,
          117
        );
      } catch {
        // Ignore transient canvas errors
      }
    }
    setThumbnails(nextThumbs);
  }, [thumbnailSignature, mediaBank]);

  const handleTimeUpdateFromPlayer = useCallback(
    (timeSec: number, activeSceneId: string | null) => {
      setCurrentTimeSec(timeSec);
      if (activeSceneId) {
        setSelectedSceneId((prev) => (prev === activeSceneId ? prev : activeSceneId));
      }
    },
    []
  );

  const selectedScene = useMemo(
    () => videoState.scenes.find((s) => s.id === selectedSceneId) || videoState.scenes[0] || null,
    [videoState.scenes, selectedSceneId]
  );

  const capturedDeviceCount = useMemo(() => {
    const best = resolveBestScreenshotsForVideo(project);
    return (['desktop', 'laptop', 'tablet', 'smartphone'] as const).filter(
      (d) => Boolean(best[d]?.dataUrl)
    ).length;
  }, [project]);

  const handleStyleChange = (styleId: VideoStylePresetId, suggestedDurationSec?: number) => {
    const isMorphPro = styleId === 'cinematic-responsive-morph-pro';
    const durationToUse =
      suggestedDurationSec ||
      (isMorphPro ? 45.1 : videoState.targetDurationSec);
    const nextScenes = buildStoryboardForStyle(
      styleId,
      videoState.analysis,
      durationToUse,
      project.name,
      project.websiteUrl || urlInput,
      {
        sceneCount: videoState.sceneCount,
        animationIntensity: videoState.animationIntensity,
        cameraPreference: videoState.cameraPreference,
        customInstructions: videoState.customCreativePrompt || videoState.customInstructions,
      }
    );
    const computedTotal = getTotalDurationSec(nextScenes);
    onUpdateVideoState((prev) => ({
      ...prev,
      stylePreset: styleId,
      activeCustomTemplateId: null,
      activeCustomTemplateName: null,
      generationMode: 'template',
      targetDurationSec: computedTotal,
      fps: isMorphPro ? 60 : prev.fps,
      scenes: nextScenes,
      storyboardSource: 'deterministic',
      morphProConfig: isMorphPro
        ? {
            ...DEFAULT_MORPH_PRO_CONFIG,
            ...(prev.morphProConfig || {}),
            durationPreset:
              computedTotal === 15 || computedTotal === 30 || computedTotal === 45.1 || computedTotal === 60
                ? (computedTotal as MorphProDurationPreset)
                : 45.1,
          }
        : prev.morphProConfig,
    }));
    setActiveCustomTemplate(null);
    setActiveCustomRuntime(null);
    setSelectedSceneId(nextScenes[0]?.id || null);
    setCurrentTimeSec(1.8);
  };

  const handleSelectCustomTemplate = useCallback(
    async (template: StoredCustomTemplate) => {
      if (
        template.manifest.templateType === 'advanced-remotion' &&
        template.developerApproval?.approved
      ) {
        await ensureApprovedAdvancedTemplateLoaded(template.templateId);
      }
      const runtime = await buildActiveCustomTemplateRuntimePayload(template);
      setActiveCustomTemplate(template);
      setActiveCustomRuntime(runtime);
      let firstSceneId: string | null = null;
      onUpdateVideoState((prev) => {
        const bindings = buildUniversalTemplateAssetBindings(project, prev);
        const next = applyCustomTemplateToVideoState(prev, template, bindings);
        firstSceneId = next.scenes[0]?.id || null;
        return next;
      });
      if (firstSceneId) setSelectedSceneId(firstSceneId);
      setCurrentTimeSec(1.2);
      setIsPlaying(false);
    },
    [onUpdateVideoState, project]
  );

  const handleClearCustomTemplate = useCallback(() => {
    setActiveCustomTemplate(null);
    setActiveCustomRuntime(null);
    onUpdateVideoState((prev) => ({
      ...prev,
      activeCustomTemplateId: null,
      activeCustomTemplateName: null,
    }));
  }, [onUpdateVideoState]);

  const handleCustomizeTemplate = (styleId: VideoStylePresetId, suggestedDurationSec?: number) => {
    handleStyleChange(styleId, suggestedDurationSec);
    if (styleId === 'cinematic-responsive-morph-pro') {
      setShowMorphProSettings(true);
      setShowCreativeControls(false);
      setShowAdvancedExport(false);
    } else {
      setShowCreativeControls(true);
      setShowMorphProSettings(false);
      setShowAdvancedExport(false);
    }
  };

  const handleDurationChange = (nextDurationSec: number) => {
    const safe = Math.max(5, Math.min(180, Math.round(nextDurationSec * 10) / 10));
    onUpdateVideoState((prev) => ({
      ...prev,
      targetDurationSec: safe,
      scenes: scaleScenesToDuration(prev.scenes, safe),
    }));
    setCurrentTimeSec(0);
  };

  const handleUpdateScene = (sceneId: string, patch: Partial<VideoScene>) => {
    onUpdateVideoState((prev) => {
      const nextScenes = prev.scenes.map((s) => (s.id === sceneId ? { ...s, ...patch } : s));
      return {
        ...prev,
        scenes: nextScenes,
        targetDurationSec: getTotalDurationSec(nextScenes),
      };
    });
  };

  const handleRegenerateScene = (sceneId: string) => {
    onUpdateVideoState((prev) => ({
      ...prev,
      scenes: regenerateSingleScene(prev.scenes, sceneId, prev.analysis),
    }));
  };

  const handleAiRegenerateScene = async (sceneId: string) => {
    const targetScene = videoState.scenes.find((s) => s.id === sceneId);
    if (!targetScene) return;
    setIsRegeneratingScene(true);
    try {
      if (videoState.analysis) {
        const res = await regenerateSceneWithAiApi({
          analysis: videoState.analysis,
          scene: targetScene,
          stylePreset: videoState.stylePreset,
          creativePrompt: videoState.customCreativePrompt || videoState.customInstructions,
          language: videoState.language || 'en',
        });
        if (res.scene) {
          onUpdateVideoState((prev) => ({
            ...prev,
            scenes: prev.scenes.map((s) => (s.id === sceneId ? res.scene! : s)),
          }));
          return;
        }
      }
      // Graceful deterministic fallback if Gemini key is unavailable
      handleRegenerateScene(sceneId);
    } finally {
      setIsRegeneratingScene(false);
    }
  };

  const handleDuplicateScene = (sceneId: string) => {
    onUpdateVideoState((prev) => {
      const idx = prev.scenes.findIndex((s) => s.id === sceneId);
      if (idx === -1) return prev;
      const source = prev.scenes[idx];
      const copy: VideoScene = {
        ...source,
        id: `copy-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        name: `${source.name} (Copy)`,
        veoClipUrl: undefined,
        veoStatus: 'idle',
      };
      const next = [...prev.scenes];
      next.splice(idx + 1, 0, copy);
      const renumbered = next.map((s, i) => ({ ...s, sceneNumber: i + 1 }));
      setSelectedSceneId(copy.id);
      return {
        ...prev,
        scenes: renumbered,
        targetDurationSec: getTotalDurationSec(renumbered),
      };
    });
  };

  const handleDeleteScene = (sceneId: string) => {
    onUpdateVideoState((prev) => {
      const next = removeSceneById(prev.scenes, sceneId);
      return {
        ...prev,
        scenes: next,
        targetDurationSec: getTotalDurationSec(next),
      };
    });
  };

  const handleAddScene = () => {
    onUpdateVideoState((prev) => {
      const next = addSceneToStoryboard(prev.scenes, prev.analysis, prev.stylePreset);
      const added = next[next.length - 1];
      if (added) setSelectedSceneId(added.id);
      return {
        ...prev,
        scenes: next,
        targetDurationSec: getTotalDurationSec(next),
      };
    });
  };

  const handleReorderScenes = (fromIndex: number, toIndex: number) => {
    onUpdateVideoState((prev) => ({
      ...prev,
      scenes: reorderScenes(prev.scenes, fromIndex, toIndex),
    }));
  };

  const handleUploadAudio = async (file: File) => {
    setWorkflowError(null);
    setIsUploadingAudio(true);
    try {
      const track = await uploadAudioTrackApi(file);
      onUpdateVideoState((prev) => ({
        ...prev,
        audioTrack: track,
      }));
    } catch (err) {
      setWorkflowError(err instanceof Error ? err.message : 'Failed to upload music file.');
    } finally {
      setIsUploadingAudio(false);
    }
  };

  const handleGenerateVeoClip = async (
    sceneId: string,
    options: {
      prompt: string;
      durationSec: number;
      useReferenceImage: boolean;
      costApproved: boolean;
    }
  ) => {
    const best = resolveBestScreenshotsForVideo(project);
    const refImg = options.useReferenceImage
      ? best.desktop?.dataUrl || best.laptop?.dataUrl || undefined
      : undefined;

    handleUpdateScene(sceneId, {
      veoPrompt: options.prompt,
      veoStatus: 'generating',
      veoError: undefined,
    });

    try {
      const res = await generateVeoClipApi({
        prompt: options.prompt,
        durationSec: options.durationSec,
        aspectRatio: videoState.resolution === 'vertical-1080' ? '9:16' : '16:9',
        resolution: videoState.resolution === '4k' ? '4k' : '1080p',
        referenceImageDataUrl: refImg,
        costApproved: options.costApproved,
      });

      handleUpdateScene(sceneId, {
        veoStatus: 'ready',
        veoClipUrl: res.clipUrl,
        veoError: undefined,
      });
    } catch (err) {
      handleUpdateScene(sceneId, {
        veoStatus: 'error',
        veoError: err instanceof Error ? err.message : 'Google Veo clip generation failed.',
      });
    }
  };

  /**
   * Intelligent Website-to-Video Creative Direction Workflow (Modes A / B / C / D):
   * 1) Capture responsive + full-page screenshots if missing or URL changed
   * 2) Analyze visual structure (branding, colors, typography, sections)
   * 3) Direct creative storyboard via Gemini AI Creative Director (or deterministic Creative Remix fallback)
   * 4) Start live Remotion Player preview immediately
   */
  const runAutoWebsiteToVideo = async (
    forceReanalyze = false,
    modeOverride?: CreativeGenerationMode
  ) => {
    const activeMode: CreativeGenerationMode =
      modeOverride || videoState.generationMode || 'ai-director';
    const targetUrlRaw = (urlInput || project.websiteUrl || '').trim();
    const hasPublicUrl = isValidPublicUrlInput(targetUrlRaw);

    if (!hasPublicUrl && capturedDeviceCount === 0) {
      setWorkflowError(
        'Enter a valid public website URL (e.g. https://wordpress.org) to generate a presentation video.'
      );
      return;
    }

    const normalizedUrl = hasPublicUrl
      ? /^https?:\/\//i.test(targetUrlRaw)
        ? targetUrlRaw
        : `https://${targetUrlRaw}`
      : project.websiteUrl || '';

    if (normalizedUrl) {
      onUrlInputChange(normalizedUrl);
    }

    setWorkflowError(null);
    setIsWorkflowRunning(true);
    setIsPlaying(false);

    const nextSeed =
      activeMode === 'creative-remix'
        ? Math.floor(1000 + Math.random() * 8999)
        : videoState.creativeSeed || 1042;

    try {
      // Step 1: Ensure screenshots exist for this URL
      const needsCapture =
        hasPublicUrl &&
        (capturedDeviceCount === 0 ||
          (project.websiteUrl && project.websiteUrl !== normalizedUrl));

      if (needsCapture) {
        setWorkflowStatus('Step 1/3 · Capturing responsive & full-page website screenshots…');
        await onEnsureScreenshots(normalizedUrl);
      }

      // Step 2: Analyze website structure & visual branding
      let analysis = videoState.analysis;
      if (hasPublicUrl && (!analysis || forceReanalyze || analysis.url !== normalizedUrl)) {
        setWorkflowStatus('Step 2/3 · Analyzing branding, color palette, typography & sections…');
        analysis = await analyzeWebsiteApi(normalizedUrl);
      }

      // Step 3: Direct creative storyboard (Gemini Creative Director -> deterministic Remix/Style fallback)
      setWorkflowStatus(
        activeMode === 'creative-remix'
          ? `Step 3/3 · Creating fresh Creative Remix (#${nextSeed}) with distinct scene structure…`
          : activeMode === 'custom-prompt'
            ? 'Step 3/3 · Translating your creative brief into Remotion scenes & transitions…'
            : 'Step 3/3 · AI Creative Director designing custom visual storytelling & camera choreography…'
      );

      const promptText = (videoState.customCreativePrompt || videoState.customInstructions || '').trim();
      const previousComponents = videoState.scenes.map((s) => s.component);

      let aiResult: Awaited<ReturnType<typeof generateAiStoryboardApi>> = {
        scenes: null,
        concept: null,
        source: 'deterministic',
      };

      if (analysis) {
        aiResult = await generateAiStoryboardApi({
          analysis,
          stylePreset: videoState.stylePreset,
          targetDurationSec: videoState.targetDurationSec,
          sceneCount: videoState.sceneCount,
          customInstructions: promptText || undefined,
          generationMode: activeMode,
          creativeLevel: videoState.creativeLevel || 'extra-creative',
          creativeSeed: nextSeed,
          language: videoState.language || 'en',
          previousComponents,
        });
      }

      let nextStylePreset: VideoStylePresetId =
        aiResult.recommendedStylePreset || videoState.stylePreset;
      let finalScenes: VideoScene[];

      if (aiResult.scenes && aiResult.scenes.length >= 3) {
        finalScenes = scaleScenesToDuration(aiResult.scenes, videoState.targetDurationSec);
      } else if (activeMode === 'creative-remix') {
        const remix = buildCreativeRemixStoryboard({
          currentStyleId: videoState.stylePreset,
          analysis,
          targetDurationSec: videoState.targetDurationSec,
          fallbackName: analysis?.siteName || project.name,
          fallbackUrl: normalizedUrl || project.websiteUrl,
          creativeSeed: nextSeed,
          creativeLevel: videoState.creativeLevel || 'extra-creative',
          options: {
            sceneCount: videoState.sceneCount,
            animationIntensity: videoState.animationIntensity,
            cameraPreference: videoState.cameraPreference,
            customInstructions: promptText || undefined,
          },
        });
        nextStylePreset = remix.stylePreset;
        finalScenes = remix.scenes;
      } else {
        finalScenes = buildStoryboardForStyle(
          nextStylePreset,
          analysis,
          videoState.targetDurationSec,
          analysis?.siteName || project.name,
          normalizedUrl || project.websiteUrl,
          {
            sceneCount: videoState.sceneCount,
            animationIntensity: videoState.animationIntensity,
            cameraPreference: videoState.cameraPreference,
            customInstructions: promptText || undefined,
          }
        );
      }

      onUpdateVideoState((prev) => ({
        ...prev,
        analysis,
        stylePreset: nextStylePreset,
        activeCustomTemplateId: null,
        activeCustomTemplateName: null,
        generationMode: activeMode,
        creativeSeed: nextSeed,
        creativeConcept: aiResult.concept || prev.creativeConcept || null,
        scenes: finalScenes,
        storyboardSource: aiResult.scenes ? aiResult.source : 'deterministic',
      }));
      setActiveCustomTemplate(null);
      setActiveCustomRuntime(null);

      setSelectedSceneId(finalScenes[0]?.id || null);
      setCurrentTimeSec(0);
      setIsPlaying(true);
      setWorkflowStatus(null);
    } catch (err) {
      setWorkflowError(
        err instanceof Error ? err.message : 'Unable to generate website video storyboard.'
      );
      setWorkflowStatus(null);
    } finally {
      setIsWorkflowRunning(false);
    }
  };

  const handleCreativeRemix = () => {
    void runAutoWebsiteToVideo(false, 'creative-remix');
  };

  /**
   * Starts real deterministic video rendering using the selected engine:
   * - remotion-browser (Recommended): @remotion/web-renderer (WebCodecs + Mediabunny)
   * - legacy-ffmpeg: Existing Canvas -> Server FFmpeg fallback
   * Always performs full binary container + playback validation before marking ready.
   */
  const handleStartVideoRender = async (overrideEngine?: VideoRenderEngineId) => {
    const engineToUse = overrideEngine || activeRenderEngine;
    setIsPlaying(false);
    setRenderError(null);
    setFailedDiagnostics(null);
    // Clear invalid or stale output before starting a new render
    replaceVerifiedRuntime(null);
    setIsRenderModalOpen(true);
    setIsRenderingVideo(true);
    setExportStage('preparing');
    setRenderProgress({
      phase: 'preparing',
      currentFrame: 0,
      totalFrames: Math.round(totalDurationSec * videoState.fps),
      percent: 1,
      statusText:
        engineToUse === 'remotion-browser'
          ? 'Initializing Remotion Browser Renderer (WebCodecs)…'
          : 'Preparing legacy FFmpeg server export session…',
    });

    renderAbortRef.current?.abort();
    const controller = new AbortController();
    renderAbortRef.current = controller;

    try {
      if (engineToUse === 'remotion-server') {
        throw new Error(
          remotionServerCaps?.serverReason ||
            'Remotion Server Renderer is unavailable in this sandbox runtime. Switch to Remotion Browser Renderer (Recommended).'
        );
      }

      // Pre-render asset hydration: ensure every required screenshot is cached locally
      // in IndexedDB / memory before Remotion renders a single frame (never fetch from Drive per frame).
      let renderProject = project;
      let renderMediaBank = mediaBank;
      if (hasUnhydratedCloudScreenshots(project)) {
        setExportStage('loading-assets');
        setRenderProgress({
          phase: 'loading-assets',
          currentFrame: 0,
          totalFrames: Math.round(totalDurationSec * videoState.fps),
          percent: 3,
          statusText: 'Loading project screenshots from IndexedDB / Google Drive cache…',
        });
        const { hydrateProjectScreenshotsForRemotion } = await import(
          '../../lib/cloudProjectSync'
        );
        const hydrated = await hydrateProjectScreenshotsForRemotion(project);
        renderProject = hydrated.project;
        if (hydrated.hydratedFromDrive > 0 || hydrated.hydratedFromCache > 0) {
          onProjectCloudUpdated?.(hydrated.project);
          renderMediaBank = await preloadVideoMediaBank(renderProject, videoState.scenes);
          setMediaBank(renderMediaBank);
        }
      }

      const verified =
        engineToUse === 'remotion-browser'
          ? await renderWebsiteVideoOnWeb({
              project: renderProject,
              videoState,
              resolvedAudioUrl,
              customTemplate: activeCustomRuntime,
              onProgress: (prog) => {
                setExportStage(prog.phase);
                setRenderProgress(prog);
              },
              signal: controller.signal,
            })
          : await renderProjectVideoToServer({
              project: renderProject,
              videoState,
              bank: renderMediaBank,
              onProgress: (prog) => {
                setExportStage(prog.phase);
                setRenderProgress(prog);
              },
              signal: controller.signal,
            });

      replaceVerifiedRuntime(verified);
      setExportStage('ready');
      onUpdateVideoState((prev) => ({
        ...prev,
        lastRender: verified.artifact,
      }));
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        setExportStage('idle');
        setIsRenderModalOpen(false);
      } else {
        const typedErr = err as Error & { diagnostics?: VideoExportDiagnostics };
        if (typedErr.diagnostics) {
          setFailedDiagnostics(typedErr.diagnostics);
        }
        setExportStage('failed');
        setRenderError(typedErr.message || CORRUPTED_MP4_ERROR_MESSAGE);
      }
    } finally {
      setIsRenderingVideo(false);
    }
  };

  /**
   * Re-opens the latest rendered video, verifying the binary Blob from the server
   * if not already loaded in memory (preventing stale/404 artifacts from showing as verified).
   */
  const handleOpenExistingRender = async () => {
    const saved = videoState.lastRender;
    if (!saved) return;

    setRenderError(null);
    setFailedDiagnostics(null);
    setIsRenderModalOpen(true);

    if (
      verifiedRuntimeRef.current &&
      verifiedRuntimeRef.current.artifact.jobId === saved.jobId &&
      verifiedRuntimeRef.current.diagnostics.validationPassed
    ) {
      setExportStage('ready');
      return;
    }

    // Browser-rendered Blobs live in memory only for the current session
    if (saved.jobId.startsWith('remotion-web-') || saved.downloadUrl.startsWith('blob:')) {
      replaceVerifiedRuntime(null);
      onUpdateVideoState((prev) => ({ ...prev, lastRender: null }));
      setExportStage('failed');
      setRenderError(
        'Browser-rendered video memory cleared after reload. Click Re-Render to generate a fresh MP4 with Remotion.'
      );
      return;
    }

    setIsRenderingVideo(true);
    setExportStage('validating');
    setRenderProgress({
      phase: 'validating',
      currentFrame: saved.frameCount || 0,
      totalFrames: saved.frameCount || 0,
      percent: 90,
      statusText: 'Validating stored video binary before preview and download…',
    });

    renderAbortRef.current?.abort();
    const controller = new AbortController();
    renderAbortRef.current = controller;

    try {
      const verified = await buildVerifiedVideoRuntimeArtifact({
        artifact: saved,
        signal: controller.signal,
      });
      replaceVerifiedRuntime(verified);
      setExportStage('ready');
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        setExportStage('idle');
        setIsRenderModalOpen(false);
      } else {
        replaceVerifiedRuntime(null);
        onUpdateVideoState((prev) => ({ ...prev, lastRender: null }));
        setExportStage('failed');
        setRenderError(
          'Previous rendered video file expired on the server. Click Re-Render to generate a fresh validated MP4.'
        );
      }
    } finally {
      setIsRenderingVideo(false);
    }
  };

  const handleClearRenderArtifact = () => {
    const jobId = verifiedRuntimeRef.current?.artifact.jobId || videoState.lastRender?.jobId;
    replaceVerifiedRuntime(null);
    setFailedDiagnostics(null);
    setRenderError(null);
    setExportStage('idle');
    onUpdateVideoState((prev) => ({ ...prev, lastRender: null }));
    if (jobId) {
      void deleteRenderedVideoApi(jobId);
    }
    setIsRenderModalOpen(false);
  };

  const handleDownloadRecorded = (downloadedBytes: number) => {
    setVerifiedRuntime((prev) => {
      if (!prev) return prev;
      const updated: VerifiedVideoRuntimeArtifact = {
        ...prev,
        diagnostics: {
          ...prev.diagnostics,
          downloadedSizeBytes: downloadedBytes,
        },
      };
      verifiedRuntimeRef.current = updated;
      return updated;
    });
  };

  const handlePlayerError = (message: string) => {
    setVerifiedRuntime((prev) => {
      if (!prev) return prev;
      const updated: VerifiedVideoRuntimeArtifact = {
        ...prev,
        diagnostics: {
          ...prev.diagnostics,
          playerError: message,
        },
      };
      verifiedRuntimeRef.current = updated;
      return updated;
    });
  };

  const handleCancelRender = () => {
    renderAbortRef.current?.abort();
    setIsRenderingVideo(false);
    setExportStage('idle');
    setIsRenderModalOpen(false);
  };

  const bestShots = resolveBestScreenshotsForVideo(project);
  const hasHeroReferenceImage = Boolean(bestShots.desktop?.dataUrl || bestShots.laptop?.dataUrl);

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#09090B] text-zinc-100 overflow-hidden">
      {/* Studio Video Control Bar */}
      <div className="shrink-0 border-b border-zinc-800/90 bg-[#0E0E12] px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2.5">
        {/* Left: URL + Sub-View Switcher */}
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Globe
              className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="url"
              value={urlInput}
              onChange={(e) => onUrlInputChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !isWorkflowRunning && !isCapturing) {
                  runAutoWebsiteToVideo(false);
                }
              }}
              placeholder="https://wordpress.org"
              aria-label="Website URL for video presentation"
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-zinc-800 bg-[#15151A] text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-blue-500"
            />
          </div>

          <button
            type="button"
            disabled={isWorkflowRunning || isCapturing}
            onClick={() => runAutoWebsiteToVideo(false)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            {isWorkflowRunning || isCapturing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                Building…
              </>
            ) : (
              <>
                <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
                {studioTab === 'ai-studio' ? 'Capture & Analyze' : 'Generate Creative Video'}
              </>
            )}
          </button>

          {/* Studio Sub-View Switch: Remotion Video Studio vs AI & Google Flow */}
          <div className="inline-flex rounded-lg border border-zinc-800 bg-[#141418] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setStudioTab('timeline')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                studioTab === 'timeline'
                  ? 'bg-blue-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Clapperboard className="w-3 h-3" aria-hidden="true" />
              Remotion Video Studio
            </button>
            <button
              type="button"
              onClick={() => setStudioTab('ai-studio')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                studioTab === 'ai-studio'
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Sparkles className="w-3 h-3" aria-hidden="true" />
              AI &amp; Google Flow
            </button>
          </div>
        </div>

        {/* Right: Studio 2.0 Controls (Templates Gallery, Creative Studio, Quality Presets & Export) */}
        {studioTab === 'timeline' ? (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setIsTemplateGalleryOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-700 bg-[#17171D] hover:bg-zinc-800 text-zinc-100 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              <LayoutGrid className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
              Templates (21{customTemplateCount > 0 ? ` + ${customTemplateCount}` : ''})
            </button>

            <select
              aria-label="Creative Video Style"
              value={videoState.stylePreset}
              onChange={(e) => handleStyleChange(e.target.value as VideoStylePresetId)}
              className="rounded-lg border border-zinc-800 bg-[#15151A] px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-blue-500 max-w-[205px]"
            >
              {VIDEO_STYLE_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.name}
                </option>
              ))}
            </select>

            {videoState.stylePreset === 'cinematic-responsive-morph-pro' && (
              <button
                type="button"
                onClick={() => {
                  setShowMorphProSettings((v) => !v);
                  setShowCreativeControls(false);
                  setShowAdvancedExport(false);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  showMorphProSettings
                    ? 'border-sky-500 bg-sky-600/15 text-sky-200'
                    : 'border-sky-500/40 bg-[#151720] text-sky-300 hover:text-white'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                Customize Pro
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setShowCreativeControls((v) => !v);
                setShowAdvancedExport(false);
                setShowMorphProSettings(false);
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                showCreativeControls
                  ? 'border-blue-500 bg-blue-600/15 text-blue-200'
                  : 'border-zinc-800 bg-[#15151A] text-zinc-300 hover:text-white'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
              Creative Studio
            </button>

            <button
              type="button"
              onClick={() => {
                setShowAdvancedExport((v) => !v);
                setShowCreativeControls(false);
                setShowMorphProSettings(false);
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap font-mono tabular-nums ${
                showAdvancedExport
                  ? 'border-emerald-500 bg-emerald-600/15 text-emerald-200'
                  : 'border-zinc-800 bg-[#15151A] text-zinc-300 hover:text-white'
              }`}
            >
              <Gauge className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              {resolvedExport.outputHeight}p ·{' '}
              {resolvedExport.config.bitrateMode === 'numeric'
                ? `${Math.round(resolvedExport.config.videoBitrateBps / 1_000_000)}M`
                : resolvedExport.config.remotionQualityPreset}
            </button>

            <div className="flex items-center gap-1">
              <select
                aria-label="Target video duration"
                value={
                  customDurationMode ||
                  (!DURATION_PRESETS.includes(
                    videoState.targetDurationSec as (typeof DURATION_PRESETS)[number]
                  ) &&
                    Math.abs(videoState.targetDurationSec - 45.1) > 0.05)
                    ? 'custom'
                    : Math.abs(videoState.targetDurationSec - 45.1) <= 0.05
                      ? '45.1'
                      : String(videoState.targetDurationSec)
                }
                onChange={(e) => {
                  if (e.target.value === 'custom') {
                    setCustomDurationMode(true);
                  } else {
                    setCustomDurationMode(false);
                    handleDurationChange(Number(e.target.value));
                  }
                }}
                className="rounded-lg border border-zinc-800 bg-[#15151A] px-2 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-blue-500"
              >
                {DURATION_PRESETS.map((d) => (
                  <option key={d} value={String(d)}>
                    {d}s
                  </option>
                ))}
                <option value="45.1">45.1s (Pro)</option>
                <option value="custom">Custom</option>
              </select>

              {(customDurationMode ||
                (!DURATION_PRESETS.includes(
                  videoState.targetDurationSec as (typeof DURATION_PRESETS)[number]
                ) &&
                  Math.abs(videoState.targetDurationSec - 45.1) > 0.05)) && (
                <input
                  type="number"
                  step="0.1"
                  min={5}
                  max={180}
                  aria-label="Custom duration in seconds"
                  value={videoState.targetDurationSec}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= 5 && v <= 180) {
                      handleDurationChange(v);
                    }
                  }}
                  className="w-16 rounded-lg border border-zinc-800 bg-[#15151A] px-2 py-1.5 text-xs font-mono text-zinc-200 focus:outline-none focus:border-blue-500"
                />
              )}
            </div>

            <select
              aria-label="Video resolution"
              value={videoState.resolution}
              onChange={(e) =>
                onUpdateVideoState((prev) => ({
                  ...prev,
                  resolution: e.target.value as VideoResolutionPresetId,
                }))
              }
              className="rounded-lg border border-zinc-800 bg-[#15151A] px-2 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-blue-500 max-w-[155px]"
            >
              {Object.values(VIDEO_RESOLUTIONS).map((res) => (
                <option key={res.id} value={res.id}>
                  {res.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Video output format"
              value={videoState.format}
              onChange={(e) =>
                onUpdateVideoState((prev) => ({
                  ...prev,
                  format: e.target.value as VideoFormat,
                }))
              }
              className="rounded-lg border border-zinc-800 bg-[#15151A] px-2 py-1.5 text-xs text-zinc-200 uppercase focus:outline-none focus:border-blue-500"
            >
              <option value="mp4">MP4</option>
              <option value="webm">WebM</option>
            </select>

            <button
              type="button"
              disabled={isRenderingVideo || isWorkflowRunning}
              onClick={() => void handleStartVideoRender()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <Clapperboard className="w-3.5 h-3.5" aria-hidden="true" />
              Export {videoState.format.toUpperCase()}
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <span className="font-mono text-[11px] text-zinc-400 hidden sm:inline tabular-nums">
              {resolvedExport.outputWidth}×{resolvedExport.outputHeight} · {totalDurationSec.toFixed(0)}s · {videoState.scenes.length} scenes
            </span>
            <button
              type="button"
              disabled={isRenderingVideo || isWorkflowRunning}
              onClick={() => void handleStartVideoRender()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-700 bg-[#17171B] hover:bg-zinc-800 text-zinc-200 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <Clapperboard className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              Remotion Export {videoState.format.toUpperCase()}
            </button>
          </div>
        )}
      </div>

      {/* Active Custom Template Strip */}
      {studioTab === 'timeline' && activeCustomTemplate && (
        <div className="shrink-0 border-b border-blue-500/25 bg-blue-500/8 px-3 sm:px-5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <Package className="w-3.5 h-3.5 text-blue-400 shrink-0" aria-hidden="true" />
            <span className="font-medium text-blue-100 truncate">
              Custom Template: {activeCustomTemplate.manifest.name}
            </span>
            <span className="px-1.5 py-0.5 rounded bg-blue-500/15 border border-blue-500/30 font-mono text-[10px] text-blue-200 shrink-0">
              v{activeCustomTemplate.manifest.version} ·{' '}
              {activeCustomTemplate.manifest.templateType === 'advanced-remotion'
                ? 'Type B Remotion'
                : 'Type A Declarative'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsActiveCustomEditorOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-blue-500/40 bg-blue-600/20 hover:bg-blue-600/30 text-blue-100 text-[11px] font-medium transition-colors cursor-pointer"
            >
              <Sliders className="w-3 h-3" aria-hidden="true" />
              Customize &amp; Export
            </button>
            <button
              type="button"
              onClick={handleClearCustomTemplate}
              title="Revert to built-in template"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-zinc-700 bg-zinc-900/70 hover:bg-zinc-800 text-zinc-300 text-[11px] transition-colors cursor-pointer"
            >
              <X className="w-3 h-3" aria-hidden="true" />
              Exit Custom
            </button>
          </div>
        </div>
      )}

      {/* Expandable Cinematic Responsive Morph — Pro Customization Panel */}
      {studioTab === 'timeline' &&
        showMorphProSettings &&
        videoState.stylePreset === 'cinematic-responsive-morph-pro' && (
          <MorphProSettingsPanel
            videoState={videoState}
            onUpdateVideoState={onUpdateVideoState}
            onSelectDurationPreset={(dur) => handleDurationChange(dur)}
          />
        )}

      {/* Expandable Studio 2.0 Creative Controls & Sound Design Bar */}
      {studioTab === 'timeline' && showCreativeControls && (
        <CreativeControlsPanel
          videoState={videoState}
          isBusy={isWorkflowRunning || isCapturing}
          onUpdateVideoState={onUpdateVideoState}
          onRunAiDirector={(modeOverride) => void runAutoWebsiteToVideo(false, modeOverride)}
          onRunCreativeRemix={handleCreativeRemix}
          onOpenTemplateGallery={() => setIsTemplateGalleryOpen(true)}
        />
      )}

      {/* Expandable Studio 2.0 Advanced Export Quality & Diagnostics Panel */}
      {studioTab === 'timeline' && showAdvancedExport && (
        <AdvancedExportPanel
          project={project}
          videoState={videoState}
          browserSupport={remotionBrowserSupport}
          onUpdateVideoState={onUpdateVideoState}
        />
      )}

      {/* Inline Workflow Status / Error Banner */}
      {(workflowStatus || workflowError) && (
        <div
          className={`shrink-0 px-4 py-2 border-b text-xs flex items-center justify-between gap-3 ${
            workflowError
              ? 'border-red-500/30 bg-red-500/10 text-red-200'
              : 'border-blue-500/30 bg-blue-500/10 text-blue-200'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {workflowError ? (
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" aria-hidden="true" />
            ) : (
              <Loader2 className="w-4 h-4 animate-spin text-blue-400 shrink-0" aria-hidden="true" />
            )}
            <span className="truncate">{workflowError || workflowStatus}</span>
          </div>
          {workflowError && (
            <button
              type="button"
              onClick={() => setWorkflowError(null)}
              className="text-red-300 hover:text-white text-[11px] font-medium cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          )}
        </div>
      )}

      {/* Active Studio Body: AI & Google Flow Studio OR Timeline & Local Renderer */}
      {studioTab === 'ai-studio' ? (
        <AppErrorBoundary
          scopeLabel="AI Video Workflow Studio"
          onReturnToDashboard={() => setStudioTab('timeline')}
          onEnableSafeMode={onEnableSafeMode}
        >
          <Suspense
            fallback={
              <div className="flex-1 flex items-center justify-center gap-2 text-xs text-zinc-400">
                <Loader2 className="w-4 h-4 animate-spin text-blue-400" aria-hidden="true" />
                Loading AI Video Studio…
              </div>
            }
          >
            <AiVideoWorkflowPanel
              project={project}
              projects={projects}
              videoState={videoState}
              mediaBank={mediaBank}
              thumbnails={thumbnails}
              veoCapabilities={veoCapabilities}
              isStoryboardBusy={isWorkflowRunning || isCapturing}
              verifiedLocalVideo={verifiedRuntime}
              onSelectProject={onSelectProject}
              onUpdateVideoState={onUpdateVideoState}
              onChangeStyle={handleStyleChange}
              onChangeDuration={handleDurationChange}
              onGenerateStoryboard={() => runAutoWebsiteToVideo(true)}
              onStartLocalRender={handleStartVideoRender}
              onSwitchToTimeline={() => setStudioTab('timeline')}
            />
          </Suspense>
        </AppErrorBoundary>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
        {/* LEFT PANEL: Website Analysis & Visual Storyboard */}
        <aside className="w-full lg:w-[290px] xl:w-[310px] shrink-0 border-b lg:border-b-0 lg:border-r border-zinc-800/90 bg-[#111114] flex flex-col min-h-0">
          {/* Website Analysis Card */}
          <div className="p-3.5 border-b border-zinc-800/90 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
                <Palette className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
                Website Intelligence
              </div>
              <button
                type="button"
                disabled={isWorkflowRunning}
                onClick={() => runAutoWebsiteToVideo(true)}
                className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className="w-3 h-3" aria-hidden="true" />
                Re-Analyze
              </button>
            </div>

            {videoState.analysis ? (
              <div className="rounded-xl border border-zinc-800 bg-[#0B0B0E] p-3 space-y-2.5 text-[11px]">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-zinc-100 truncate">
                      {videoState.analysis.siteName}
                    </div>
                    <div className="text-zinc-500 truncate">{videoState.analysis.domain}</div>
                  </div>
                  <span className="px-1.5 py-0.5 rounded bg-zinc-800 text-[10px] font-mono text-zinc-300 shrink-0">
                    {(videoState.analysis.sections || []).length} sections
                  </span>
                </div>

                {/* Extracted Brand Swatches */}
                <div className="flex items-center gap-1.5">
                  {(videoState.analysis.brandColors?.swatches || []).slice(0, 5).map((hex, i) => (
                    <div
                      key={`${hex}-${i}`}
                      title={hex}
                      className="h-5 flex-1 rounded border border-white/10"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>

                <div className="flex items-center justify-between text-zinc-400 gap-2">
                  <span className="inline-flex items-center gap-1 truncate">
                    <Type className="w-3 h-3 text-zinc-500 shrink-0" aria-hidden="true" />
                    {videoState.analysis.typography?.headingFont || 'Sans-serif'}
                  </span>
                  <span className="text-[10px] text-zinc-500 shrink-0">
                    {capturedDeviceCount}/4 devices
                  </span>
                </div>

                {videoState.analysis.extractionQuality === 'screenshot-only' && (
                  <p className="text-[10px] text-amber-300/90 leading-snug">
                    {videoState.analysis.extractionNote ||
                      'Live DOM extraction restricted; animating directly from captured screenshots.'}
                  </p>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-zinc-800 bg-[#0B0B0E] p-3 text-[11px] text-zinc-400 space-y-1.5">
                <p>
                  {capturedDeviceCount > 0
                    ? `${capturedDeviceCount} device capture${capturedDeviceCount === 1 ? '' : 's'} ready. Click "Generate Creative Website Video" to analyze branding, fonts, and sections.`
                    : 'Enter any public website URL above and click "Generate Creative Website Video" to capture, analyze, and animate.'}
                </p>
              </div>
            )}
          </div>

          {/* Storyboard Header */}
          <div className="px-3.5 py-2.5 border-b border-zinc-800/80 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
              <span className="text-xs font-semibold text-zinc-200">
                Storyboard ({videoState.scenes.length})
              </span>
              {videoState.storyboardSource === 'gemini' && (
                <span className="px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-300 text-[10px] font-medium">
                  AI Directed
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={handleAddScene}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-zinc-800 bg-[#17171B] hover:border-zinc-700 text-[11px] text-zinc-300 hover:text-white transition-colors cursor-pointer"
            >
              <Plus className="w-3 h-3" aria-hidden="true" />
              Add Scene
            </button>
          </div>

          {/* Scene Cards List */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {videoState.scenes.map((scene, idx) => {
              const startSec = videoState.scenes
                .slice(0, idx)
                .reduce((acc, s) => acc + s.durationSec, 0);
              const isSelected = scene.id === selectedScene?.id;
              const thumb = thumbnails[scene.id];

              return (
                <div
                  key={scene.id}
                  onClick={() => {
                    setSelectedSceneId(scene.id);
                    setIsPlaying(false);
                    setCurrentTimeSec(startSec + Math.min(0.6, scene.durationSec * 0.25));
                  }}
                  className={`group rounded-xl border p-2 transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-blue-500 bg-blue-600/10'
                      : 'border-zinc-800/90 bg-[#151519] hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {/* Live Canvas Thumbnail */}
                    <div className="w-20 h-[46px] rounded-md overflow-hidden border border-zinc-800 bg-black shrink-0 relative">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={`Preview for ${scene.name}`}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-zinc-700">
                          <Film className="w-4 h-4" />
                        </div>
                      )}
                      <span className="absolute bottom-0.5 right-0.5 px-1 rounded bg-black/75 text-[9px] font-mono text-zinc-200">
                        {scene.durationSec}s
                      </span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-mono text-zinc-500">
                          SCENE 0{scene.sceneNumber}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRegenerateScene(scene.id);
                          }}
                          title="Regenerate this scene"
                          aria-label={`Regenerate Scene ${scene.sceneNumber}`}
                          className="p-1 rounded text-zinc-500 hover:text-blue-400 hover:bg-zinc-800 transition-colors cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </div>
                      <div className="text-xs font-medium text-zinc-100 truncate mt-0.5">
                        {scene.name}
                      </div>
                      <div className="flex items-center gap-1.5 mt-1 text-[10px] text-zinc-400">
                        <span className="truncate">{scene.component}</span>
                        {scene.renderEngine === 'veo' && (
                          <span className="inline-flex items-center gap-0.5 text-amber-300 shrink-0">
                            <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
                            Veo
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* CENTER STAGE: Real-Time @remotion/player + Engine Selector + Interactive Timeline */}
        <main className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#09090B]">
          <AppErrorBoundary
            scopeLabel="Remotion Player"
            onReturnToDashboard={onReturnToDashboard}
            onEnableSafeMode={onEnableSafeMode}
          >
            <RemotionPlayerStage
              inputProps={remotionInputProps}
              videoState={videoState}
              resolutionSpec={resolutionSpec}
              currentTimeSec={currentTimeSec}
              isPlaying={isPlaying}
              isLooping={isLooping}
              browserSupport={remotionBrowserSupport}
              serverCapabilities={remotionServerCaps}
              activeRenderEngine={activeRenderEngine}
              onSelectRenderEngine={(engine) =>
                onUpdateVideoState((prev) => ({ ...prev, renderEngine: engine }))
              }
              onUpdateVideoState={onUpdateVideoState}
              onTimeUpdateFromPlayer={handleTimeUpdateFromPlayer}
              onPlayingChangeFromPlayer={setIsPlaying}
              onOpenExistingRender={() => void handleOpenExistingRender()}
              hasExistingRender={Boolean(videoState.lastRender || verifiedRuntime)}
              existingRenderFormat={verifiedRuntime?.artifact.format || videoState.lastRender?.format}
            />
          </AppErrorBoundary>

          {/* Interactive Timeline & Audio/SFX Controls */}
          <VideoTimeline
            scenes={videoState.scenes}
            selectedSceneId={selectedScene?.id || null}
            currentTimeSec={currentTimeSec}
            isPlaying={isPlaying}
            isLooping={isLooping}
            audioTrack={videoState.audioTrack}
            sfxEnabled={videoState.sfxEnabled}
            isUploadingAudio={isUploadingAudio}
            onSelectScene={(sceneId, seekSec) => {
              setSelectedSceneId(sceneId);
              setIsPlaying(false);
              setCurrentTimeSec(seekSec);
            }}
            onSeek={(timeSec) => {
              setCurrentTimeSec(timeSec);
              const active = resolveActiveSceneAtTime(videoState.scenes, timeSec);
              if (active) setSelectedSceneId(active.scene.id);
            }}
            onTogglePlay={() => {
              if (!isPlaying && currentTimeSec >= totalDurationSec - 0.05) {
                setCurrentTimeSec(0);
              }
              setIsPlaying((prev) => !prev);
            }}
            onRestart={() => {
              setCurrentTimeSec(0);
              setIsPlaying(true);
            }}
            onToggleLoop={() => setIsLooping((prev) => !prev)}
            onReorderScenes={handleReorderScenes}
            onUploadAudio={handleUploadAudio}
            onChangeAudioVolume={(volume) =>
              onUpdateVideoState((prev) => ({
                ...prev,
                audioTrack: prev.audioTrack ? { ...prev.audioTrack, volume } : null,
              }))
            }
            onRemoveAudio={() =>
              onUpdateVideoState((prev) => ({
                ...prev,
                audioTrack: null,
              }))
            }
            onToggleSfx={() =>
              onUpdateVideoState((prev) => ({
                ...prev,
                sfxEnabled: !prev.sfxEnabled,
              }))
            }
          />
        </main>

        {/* RIGHT PANEL: Scene Motion & Veo Inspector */}
        <VideoSceneInspector
          scene={selectedScene}
          totalScenes={videoState.scenes.length}
          resolution={videoState.resolution}
          veoCapabilities={veoCapabilities}
          hasHeroReferenceImage={hasHeroReferenceImage}
          onUpdateScene={handleUpdateScene}
          onRegenerateScene={handleRegenerateScene}
          onAiRegenerateScene={(sceneId) => void handleAiRegenerateScene(sceneId)}
          isRegeneratingScene={isRegeneratingScene}
          onDuplicateScene={handleDuplicateScene}
          onDeleteScene={handleDeleteScene}
          onGenerateVeoClip={handleGenerateVeoClip}
        />
        </div>
      )}

      {/* Visual Template Gallery Modal (21 Built-In + Custom Remotion Template Manager) */}
      {isTemplateGalleryOpen && (
        <AppErrorBoundary
          scopeLabel="Template Gallery"
          onReturnToDashboard={() => setIsTemplateGalleryOpen(false)}
          onEnableSafeMode={onEnableSafeMode}
        >
          <Suspense fallback={null}>
            <TemplateGalleryModal
              isOpen={isTemplateGalleryOpen}
              project={project}
              projects={projects}
              videoState={videoState}
              activeStyleId={videoState.stylePreset}
              activeCustomTemplateId={videoState.activeCustomTemplateId}
              safeMode={safeMode}
              driveConnected={driveConnected}
              onSelectTemplate={(styleId, suggestedDurationSec) =>
                handleStyleChange(styleId, suggestedDurationSec)
              }
              onCustomizeTemplate={(styleId, suggestedDurationSec) =>
                handleCustomizeTemplate(styleId, suggestedDurationSec)
              }
              onSelectCustomTemplate={(template) => {
                void handleSelectCustomTemplate(template);
              }}
              onCustomTemplatesChanged={(list) => {
                setCustomTemplateCount(list.length);
                const currentId = latestVideoStateRef.current.activeCustomTemplateId;
                if (currentId) {
                  const updated = list.find((item) => item.templateId === currentId) || null;
                  if (updated) {
                    void (async () => {
                      if (
                        updated.manifest.templateType === 'advanced-remotion' &&
                        updated.developerApproval?.approved
                      ) {
                        await ensureApprovedAdvancedTemplateLoaded(updated.templateId);
                      }
                      const runtime = await buildActiveCustomTemplateRuntimePayload(updated);
                      setActiveCustomTemplate(updated);
                      setActiveCustomRuntime(runtime);
                    })();
                  } else {
                    setActiveCustomTemplate(null);
                    setActiveCustomRuntime(null);
                  }
                }
              }}
              onClose={() => setIsTemplateGalleryOpen(false)}
            />
          </Suspense>
        </AppErrorBoundary>
      )}

      {/* Quick Customize & Export Modal for the Active Custom Template */}
      {isActiveCustomEditorOpen && activeCustomTemplate && (
        <AppErrorBoundary
          scopeLabel="Custom Template Editor"
          onReturnToDashboard={() => setIsActiveCustomEditorOpen(false)}
          onEnableSafeMode={onEnableSafeMode}
        >
          <Suspense fallback={null}>
            <CustomTemplateEditorModal
              isOpen={isActiveCustomEditorOpen}
              mode="edit"
              template={activeCustomTemplate}
              initialTab="customize"
              project={project}
              videoState={videoState}
              onSaved={(saved) => {
                void handleSelectCustomTemplate(saved);
                setIsActiveCustomEditorOpen(false);
              }}
              onClose={() => setIsActiveCustomEditorOpen(false)}
            />
          </Suspense>
        </AppErrorBoundary>
      )}

      {/* Real Remotion / FFmpeg Render Progress, Validated Preview & Download Modal */}
      <VideoRenderModal
        isOpen={isRenderModalOpen}
        stage={exportStage}
        isRendering={isRenderingVideo}
        progress={renderProgress}
        error={renderError}
        verifiedRuntime={verifiedRuntime}
        failedDiagnostics={failedDiagnostics}
        targetFormat={videoState.format}
        targetResolutionLabel={`${resolvedExport.outputWidth}×${resolvedExport.outputHeight} · ${
          resolvedExport.config.bitrateMode === 'numeric'
            ? `${Math.round(resolvedExport.config.videoBitrateBps / 1_000_000)} Mbps`
            : resolvedExport.config.remotionQualityPreset
        }`}
        project={project}
        driveConnected={driveConnected}
        onOpenCloudStorage={onOpenCloudStorage}
        onProjectCloudUpdated={onProjectCloudUpdated}
        onDownloadRecorded={handleDownloadRecorded}
        onPlayerError={handlePlayerError}
        onClearArtifact={handleClearRenderArtifact}
        onCancelRender={handleCancelRender}
        onRetryRender={() => void handleStartVideoRender()}
        onClose={() => setIsRenderModalOpen(false)}
      />
    </div>
  );
}
