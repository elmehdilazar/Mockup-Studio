import type { DeviceKind, MockupProject, ScreenshotAsset, ScreenshotSegment } from '../types/mockup';
import type {
  AnimationIntensity,
  CreativeLevel,
  MorphProConfig,
  MotionSpeedId,
  PresentationLanguage,
  TypographyStyleId,
  VideoProjectState,
  VideoScene,
  VideoStylePresetId,
  WebsiteAnalysis,
} from '../types/video';
import type {
  ActiveCustomTemplateRuntimePayload,
  UniversalTemplateAssetBindings,
} from '../types/customTemplate';
import { getAssetSegments, isAssetFullPage } from '../lib/screenshotExport';
import { buildUniversalTemplateAssetBindings } from '../lib/templateAssetBindings';

export interface RemotionScreenshotSource {
  device: DeviceKind;
  width: number;
  height: number;
  totalHeight: number;
  viewport: { width: number; height: number };
  isFullPage: boolean;
  segments: ScreenshotSegment[];
}

export interface RemotionWebsiteInputProps extends Record<string, unknown> {
  projectName: string;
  websiteUrl: string;
  analysis: WebsiteAnalysis | null;
  screenshots: Partial<Record<DeviceKind, RemotionScreenshotSource>>;
  scenes: VideoScene[];
  stylePreset: VideoStylePresetId;
  language: PresentationLanguage;
  animationIntensity: AnimationIntensity;
  showDescriptions: boolean;
  customHeadline?: string;
  customSubheadline?: string;
  // Studio 2.0 Creative Controls & Optional Audio
  creativeLevel?: CreativeLevel;
  typographyStyle?: TypographyStyleId;
  motionSpeed?: MotionSpeedId;
  audioSrcUrl?: string;
  audioVolume?: number;
  audioFadeInSec?: number;
  audioFadeOutSec?: number;
  morphProConfig?: MorphProConfig;
  customTemplate?: ActiveCustomTemplateRuntimePayload | null;
  assetBindings?: UniversalTemplateAssetBindings;
}

export interface RemotionSceneTiming {
  scene: VideoScene;
  index: number;
  startFrame: number;
  durationInFrames: number;
  transitionFrames: number;
}

export interface RemotionTimelinePlan {
  fps: number;
  totalFrames: number;
  totalDurationSec: number;
  items: RemotionSceneTiming[];
}

const DEFAULT_DEVICE_VIEWPORTS: Record<DeviceKind, { width: number; height: number }> = {
  desktop: { width: 1920, height: 1080 },
  laptop: { width: 1440, height: 900 },
  tablet: { width: 768, height: 1024 },
  smartphone: { width: 390, height: 844 },
};

/**
 * Extracts a clean, deterministic, serializable screenshot map from a MockupProject.
 * Strictly preserves each device's highest-resolution captured screenshot(s) and ordered vertical segments.
 * Never fabricates screenshots or stretches desktop screenshots into mobile frames.
 */
export function extractRemotionScreenshots(
  project: MockupProject
): Partial<Record<DeviceKind, RemotionScreenshotSource>> {
  const result: Partial<Record<DeviceKind, RemotionScreenshotSource>> = {};
  const devices: DeviceKind[] = ['desktop', 'laptop', 'tablet', 'smartphone'];

  for (const device of devices) {
    const full = project.fullPageScreenshots?.[device];
    const active = project.screenshots[device];
    const vp = project.viewportScreenshots?.[device];

    // Prefer full-page capture (ordered segments) when available so full-page scroll scenes
    // can traverse the complete website at full native resolution.
    const chosen: ScreenshotAsset | undefined =
      (full?.dataUrl ? full : undefined) ||
      (active?.dataUrl ? active : undefined) ||
      (vp?.dataUrl ? vp : undefined);

    if (!chosen?.dataUrl) continue;

    const rawSegments = getAssetSegments(chosen);
    let runningOffsetY = 0;
    const normalizedSegments: ScreenshotSegment[] = rawSegments.map((seg, idx) => {
      const safeW = Math.max(
        1,
        Math.round(seg.width || chosen.width || DEFAULT_DEVICE_VIEWPORTS[device].width)
      );
      const safeH = Math.max(
        1,
        Math.round(seg.height || chosen.height || DEFAULT_DEVICE_VIEWPORTS[device].height)
      );
      const normalized: ScreenshotSegment = {
        ...seg,
        partNumber: idx + 1,
        totalParts: rawSegments.length,
        width: safeW,
        height: safeH,
        offsetY: runningOffsetY,
      };
      runningOffsetY += safeH;
      return normalized;
    });

    const totalHeight = Math.max(1, runningOffsetY);
    const width =
      normalizedSegments[0]?.width || chosen.width || DEFAULT_DEVICE_VIEWPORTS[device].width;
    const viewport =
      chosen.viewport?.width && chosen.viewport?.height
        ? { width: chosen.viewport.width, height: chosen.viewport.height }
        : DEFAULT_DEVICE_VIEWPORTS[device];

    result[device] = {
      device,
      width,
      height: Math.max(1, Math.round(chosen.height || totalHeight)),
      totalHeight,
      viewport,
      isFullPage: isAssetFullPage(chosen) || totalHeight > width * 1.15,
      segments: normalizedSegments,
    };
  }

  return result;
}

/**
 * Computes exact frame-accurate timing for TransitionSeries so <Player>, VideoTimeline,
 * procedural sound design, and renderMediaOnWeb() share the exact same frame boundaries.
 */
export function calculateRemotionTimeline(
  scenes: VideoScene[],
  fps: number,
  stylePreset?: VideoStylePresetId
): RemotionTimelinePlan {
  const safeFps = Math.max(12, Math.min(60, Math.round(fps || 30)));
  if (scenes.length === 0) {
    return {
      fps: safeFps,
      totalFrames: safeFps * 5,
      totalDurationSec: 5,
      items: [],
    };
  }

  // Cinematic Responsive Morph — Pro manages its own exact overlapping 6-scene choreography
  // (e.g. exact 45.1s master storyboard = 2706 frames @ 60fps or 1353 frames @ 30fps)
  if (stylePreset === 'cinematic-responsive-morph-pro') {
    const items: RemotionSceneTiming[] = [];
    let cursor = 0;
    for (let i = 0; i < scenes.length; i++) {
      const scene = scenes[i];
      const frames = Math.max(
        Math.round(safeFps * 1.2),
        Math.round((scene.durationSec || 4) * safeFps)
      );
      items.push({
        scene,
        index: i,
        startFrame: cursor,
        durationInFrames: frames,
        transitionFrames: 0,
      });
      cursor += frames;
    }
    const totalFrames = Math.max(safeFps, cursor);
    return {
      fps: safeFps,
      totalFrames,
      totalDurationSec: Math.round((totalFrames / safeFps) * 100) / 100,
      items,
    };
  }

  const baseTransitionFrames = Math.max(8, Math.round(safeFps * 0.45));
  const items: RemotionSceneTiming[] = [];
  let cursor = 0;

  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i];
    const nominalFrames = Math.max(
      Math.round(safeFps * 1.2),
      Math.round((scene.durationSec || 3) * safeFps)
    );
    const hasNext = i < scenes.length - 1;
    const transitionFrames = hasNext
      ? Math.min(baseTransitionFrames, Math.floor(nominalFrames * 0.25))
      : 0;

    const durationInFrames = nominalFrames + (hasNext ? Math.round(transitionFrames * 0.5) : 0);

    items.push({
      scene,
      index: i,
      startFrame: cursor,
      durationInFrames,
      transitionFrames,
    });

    cursor += durationInFrames - transitionFrames;
  }

  const totalFrames = Math.max(safeFps, cursor);
  return {
    fps: safeFps,
    totalFrames,
    totalDurationSec: Math.round((totalFrames / safeFps) * 100) / 100,
    items,
  };
}

/**
 * Builds the exact Remotion inputProps object passed identically to <Player>, <Thumbnail>, and renderMediaOnWeb().
 */
export function buildRemotionInputProps(
  project: MockupProject,
  videoState: VideoProjectState,
  options?: {
    resolvedAudioUrl?: string;
    customTemplate?: ActiveCustomTemplateRuntimePayload | null;
  }
): RemotionWebsiteInputProps {
  const soundDesign = videoState.soundDesign;
  const allowAudio = Boolean(!soundDesign?.silentExport);
  const uploadedAudioUrl = videoState.audioTrack?.audioId
    ? `/api/video/audio/${encodeURIComponent(videoState.audioTrack.audioId)}`
    : undefined;
  const resolvedAudio = allowAudio
    ? options?.resolvedAudioUrl || uploadedAudioUrl
    : undefined;
  const assetBindings = buildUniversalTemplateAssetBindings(project, videoState, {
    resolvedAudioUrl: resolvedAudio,
  });

  return {
    projectName: project.name || videoState.analysis?.siteName || 'Website Presentation',
    websiteUrl: project.websiteUrl || videoState.analysis?.url || '',
    analysis: videoState.analysis,
    screenshots: extractRemotionScreenshots(project),
    scenes: videoState.scenes,
    stylePreset: videoState.stylePreset,
    language: videoState.language || 'en',
    animationIntensity: videoState.animationIntensity || 'balanced',
    showDescriptions: videoState.showDescriptions !== false,
    customHeadline: videoState.customHeadline || '',
    customSubheadline: videoState.customSubheadline || '',
    creativeLevel: videoState.creativeLevel || 'extra-creative',
    typographyStyle: videoState.typographyStyle || 'auto',
    motionSpeed: videoState.motionSpeed || 'normal',
    audioSrcUrl: resolvedAudio,
    audioVolume: soundDesign?.musicVolume ?? videoState.audioTrack?.volume ?? 0.65,
    audioFadeInSec: soundDesign?.fadeInSec ?? 0.45,
    audioFadeOutSec: soundDesign?.fadeOutSec ?? 0.9,
    morphProConfig: videoState.morphProConfig,
    customTemplate: options?.customTemplate || null,
    assetBindings,
  };
}
