import {
  canRenderMediaOnWeb,
  renderMediaOnWeb,
  type CanRenderIssue,
  type WebRendererContainer,
  type WebRendererQuality,
  type WebRendererVideoCodec,
} from '@remotion/web-renderer';
import type { MockupProject } from '../types/mockup';
import {
  DEFAULT_VIDEO_EXPORT_CONFIG,
  VIDEO_QUALITY_PRESETS,
  VIDEO_RESOLUTIONS,
  type VerifiedVideoRuntimeArtifact,
  type VideoExportConfig,
  type VideoFormat,
  type VideoProjectState,
  type VideoResolutionPresetId,
} from '../types/video';
import type { VideoRenderProgress } from './videoExportPipeline';
import { verifyLocalVideoBlob } from './videoArtifactVerifier';
import { WebsitePresentationComposition } from '../remotion/WebsitePresentationComposition';
import type { ActiveCustomTemplateRuntimePayload } from '../types/customTemplate';
import { ensureApprovedAdvancedTemplateLoaded } from '../remotion/customRegistry';
import {
  buildRemotionInputProps,
  calculateRemotionTimeline,
  extractRemotionScreenshots,
} from '../remotion/types';

export interface RemotionBrowserSupportReport {
  supported: boolean;
  webCodecsAvailable: boolean;
  resolvedCodec: WebRendererVideoCodec | null;
  container: WebRendererContainer;
  width: number;
  height: number;
  fps: number;
  scale: number;
  effectiveOutputWidth: number;
  effectiveOutputHeight: number;
  issues: CanRenderIssue[];
  summary: string;
  resolutionSupport: Partial<Record<VideoResolutionPresetId, boolean>>;
}

export interface ExportQualityWarning {
  id: string;
  severity: 'info' | 'warning' | 'error';
  title: string;
  detail: string;
}

export interface ExportQualityAssessment {
  outputWidth: number;
  outputHeight: number;
  compositionWidth: number;
  compositionHeight: number;
  scale: 1 | 2;
  fps: 24 | 30 | 60;
  videoBitrateBps: number;
  audioBitrateBps: number;
  estimatedFileSizeMb: number;
  sourceDesktopWidth: number;
  sourceMobileWidth: number;
  upscaleRatio: number;
  sourceSharpnessLabel: 'Retina / 4K Ready' | 'Sharp Full HD' | 'Standard HD' | 'Low Resolution' | 'No Capture';
  warnings: ExportQualityWarning[];
}

export function resolveEffectiveExportConfig(videoState: VideoProjectState): {
  config: VideoExportConfig;
  compositionWidth: number;
  compositionHeight: number;
  outputWidth: number;
  outputHeight: number;
  fps: 24 | 30 | 60;
  scale: 1 | 2;
} {
  const baseConfig: VideoExportConfig = {
    ...DEFAULT_VIDEO_EXPORT_CONFIG,
    ...(videoState.exportConfig || {}),
  };

  const resSpec = VIDEO_RESOLUTIONS[videoState.resolution] || VIDEO_RESOLUTIONS['1080p'];
  let compositionWidth =
    baseConfig.qualityPreset === 'custom' &&
    typeof baseConfig.customWidth === 'number' &&
    baseConfig.customWidth >= 640 &&
    baseConfig.customWidth <= 3840
      ? Math.round(baseConfig.customWidth / 2) * 2
      : resSpec.width;
  let compositionHeight =
    baseConfig.qualityPreset === 'custom' &&
    typeof baseConfig.customHeight === 'number' &&
    baseConfig.customHeight >= 360 &&
    baseConfig.customHeight <= 2160
      ? Math.round(baseConfig.customHeight / 2) * 2
      : resSpec.height;

  const fps: 24 | 30 | 60 = videoState.fps === 24 ? 24 : videoState.fps === 60 ? 60 : 30;

  // Never accidentally combine a 4K composition with scale: 2 (which would try to encode 8K!)
  let scale: 1 | 2 = baseConfig.exportScale === 2 ? 2 : 1;
  if (compositionWidth * scale > 3840 || compositionHeight * scale > 2160) {
    scale = 1;
  }

  const outputWidth = compositionWidth * scale;
  const outputHeight = compositionHeight * scale;

  // Clamp numeric bitrate within realistic WebCodecs range (2 Mbps .. 120 Mbps)
  const videoBitrateBps = Math.max(
    2_000_000,
    Math.min(120_000_000, Math.round(baseConfig.videoBitrateBps || 20_000_000))
  );
  const audioBitrateBps = Math.max(
    64_000,
    Math.min(320_000, Math.round(baseConfig.audioBitrateBps || 256_000))
  );
  const keyframeIntervalSec = Math.max(
    1,
    Math.min(10, Math.round(baseConfig.keyframeIntervalSec || 2))
  );

  return {
    config: {
      ...baseConfig,
      videoBitrateBps,
      audioBitrateBps,
      exportScale: scale,
      keyframeIntervalSec,
    },
    compositionWidth,
    compositionHeight,
    outputWidth,
    outputHeight,
    fps,
    scale,
  };
}

export function getRecommendedBitrateBps(width: number, height: number, fps: number): number {
  const pixels = width * height;
  const fpsFactor = fps >= 60 ? 1.45 : fps <= 24 ? 0.85 : 1.0;
  if (pixels >= 3840 * 2160) return Math.round(60_000_000 * fpsFactor);
  if (pixels >= 2560 * 1440) return Math.round(35_000_000 * fpsFactor);
  if (pixels >= 1920 * 1080) return Math.round(20_000_000 * fpsFactor);
  return Math.round(8_000_000 * fpsFactor);
}

/**
 * Computes real source-image sharpness, estimated file size, and actionable warnings
 * before rendering starts. Never hides quality or browser compatibility issues.
 */
export function analyzeExportQualityWarnings(params: {
  project: MockupProject;
  videoState: VideoProjectState;
  browserSupport: RemotionBrowserSupportReport | null;
}): ExportQualityAssessment {
  const { project, videoState, browserSupport } = params;
  const resolved = resolveEffectiveExportConfig(videoState);
  const shots = extractRemotionScreenshots(project);
  const timeline = calculateRemotionTimeline(videoState.scenes, resolved.fps, videoState.stylePreset);
  const durationSec = Math.max(1, timeline.totalDurationSec);

  const primaryDesktop = shots.desktop || shots.laptop;
  const sourceDesktopWidth = primaryDesktop?.width || 0;
  const sourceMobileWidth = shots.smartphone?.width || 0;
  const upscaleRatio =
    sourceDesktopWidth > 0
      ? Math.round((resolved.outputWidth / sourceDesktopWidth) * 100) / 100
      : 0;

  const hasAudio = Boolean(
    !videoState.soundDesign?.silentExport &&
      (videoState.soundDesign?.enabled ||
        videoState.audioTrack?.audioId ||
        videoState.soundDesign?.includeSynthAccents)
  );
  const totalBitsPerSec =
    resolved.config.videoBitrateBps + (hasAudio ? resolved.config.audioBitrateBps : 0);
  const estimatedFileSizeMb =
    Math.round(((totalBitsPerSec * durationSec) / 8 / (1024 * 1024)) * 10) / 10;

  let sourceSharpnessLabel: ExportQualityAssessment['sourceSharpnessLabel'] = 'No Capture';
  if (sourceDesktopWidth >= 3200) {
    sourceSharpnessLabel = 'Retina / 4K Ready';
  } else if (sourceDesktopWidth >= 1900) {
    sourceSharpnessLabel = 'Sharp Full HD';
  } else if (sourceDesktopWidth >= 1200) {
    sourceSharpnessLabel = 'Standard HD';
  } else if (sourceDesktopWidth > 0) {
    sourceSharpnessLabel = 'Low Resolution';
  }

  const warnings: ExportQualityWarning[] = [];

  if (sourceDesktopWidth === 0) {
    warnings.push({
      id: 'no-source-capture',
      severity: 'warning',
      title: 'No desktop website screenshot captured yet',
      detail: 'Capture or upload real website screenshots before exporting to avoid placeholder frames.',
    });
  } else if (upscaleRatio > 1.35) {
    warnings.push({
      id: 'source-upscaling',
      severity: 'warning',
      title: `Source screenshot upscaling (${upscaleRatio.toFixed(2)}×)`,
      detail: `Captured desktop image is ${sourceDesktopWidth}px wide while output is ${resolved.outputWidth}px wide. Enable 2× Retina Capture in Screenshot Capture settings for razor-sharp ${resolved.outputWidth >= 3840 ? '4K' : 'Ultra HD'} UI text.`,
    });
  }

  const minSharpBitrate = getRecommendedBitrateBps(
    resolved.outputWidth,
    resolved.outputHeight,
    resolved.fps
  ) * 0.45;
  if (
    resolved.config.bitrateMode === 'numeric' &&
    resolved.config.videoBitrateBps < minSharpBitrate
  ) {
    warnings.push({
      id: 'low-bitrate',
      severity: 'warning',
      title: `Bitrate (${(resolved.config.videoBitrateBps / 1_000_000).toFixed(1)} Mbps) is low for ${resolved.outputWidth}×${resolved.outputHeight}`,
      detail: `UI typography and vertical scrolling can look soft below ${(minSharpBitrate / 1_000_000).toFixed(0)} Mbps. Recommended: ${(getRecommendedBitrateBps(resolved.outputWidth, resolved.outputHeight, resolved.fps) / 1_000_000).toFixed(0)} Mbps.`,
    });
  }

  if (resolved.config.bitrateMode === 'remotion-preset' && resolved.config.remotionQualityPreset !== 'very-high') {
    warnings.push({
      id: 'preset-bitrate-note',
      severity: 'info',
      title: `String quality preset ("${resolved.config.remotionQualityPreset}") uses lower bitrate`,
      detail: 'Numeric bitrate mode (20 Mbps for 1080p, 35 Mbps for 1440p, 60 Mbps for 4K) delivers noticeably sharper website text than Mediabunny string presets.',
    });
  }

  if (resolved.outputWidth >= 3840 || (resolved.outputWidth >= 2560 && resolved.fps >= 60)) {
    warnings.push({
      id: 'memory-4k',
      severity: 'info',
      title: 'High memory & encode workload',
      detail: `Encoding ${resolved.outputWidth}×${resolved.outputHeight} @ ${resolved.fps}fps in browser WebCodecs requires significant RAM and GPU/CPU bandwidth (~${estimatedFileSizeMb} MB output). Keep this tab active while exporting.`,
    });
  }

  if (browserSupport && !browserSupport.supported) {
    warnings.push({
      id: 'browser-unsupported',
      severity: 'error',
      title: 'Browser encoder does not support this configuration',
      detail: browserSupport.summary,
    });
  }

  return {
    outputWidth: resolved.outputWidth,
    outputHeight: resolved.outputHeight,
    compositionWidth: resolved.compositionWidth,
    compositionHeight: resolved.compositionHeight,
    scale: resolved.scale,
    fps: resolved.fps,
    videoBitrateBps: resolved.config.videoBitrateBps,
    audioBitrateBps: resolved.config.audioBitrateBps,
    estimatedFileSizeMb,
    sourceDesktopWidth,
    sourceMobileWidth,
    upscaleRatio,
    sourceSharpnessLabel,
    warnings,
  };
}

function makeExportFilename(
  project: MockupProject,
  format: VideoFormat,
  width: number,
  height: number,
  bitrateMbps: number
): string {
  const raw =
    (project.websiteUrl || project.name || 'website-presentation')
      .replace(/^https?:\/\//i, '')
      .replace(/^www\./i, '')
      .split('/')[0] || project.name;
  const slug =
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'website-presentation';
  const ext = format === 'webm' ? 'webm' : 'mp4';
  return `${slug}-${width}x${height}-${Math.round(bitrateMbps)}mbps-remotion.${ext}`;
}

function selectCodecForFormat(format: VideoFormat): {
  container: WebRendererContainer;
  videoCodec: WebRendererVideoCodec;
} {
  if (format === 'webm') {
    return { container: 'webm', videoCodec: 'vp9' };
  }
  return { container: 'mp4', videoCodec: 'h264' };
}

/**
 * Probes real browser WebCodecs + Remotion Web Renderer compatibility for the exact
 * requested dimensions, scale, bitrate, and container/codec, plus checks 720p / 1080p / 1440p / 4K.
 * Never fakes support or silently downgrades settings.
 */
export async function probeRemotionWebCapabilities(params: {
  width: number;
  height: number;
  fps: number;
  format: VideoFormat;
  scale?: number;
  videoBitrate?: number | WebRendererQuality;
  muted?: boolean;
}): Promise<RemotionBrowserSupportReport> {
  const { width, height, fps, format } = params;
  const scale = params.scale === 2 ? 2 : 1;
  const effectiveOutputWidth = width * scale;
  const effectiveOutputHeight = height * scale;
  const { container, videoCodec } = selectCodecForFormat(format);
  const webCodecsAvailable =
    typeof window !== 'undefined' &&
    typeof (window as unknown as { VideoEncoder?: unknown }).VideoEncoder === 'function';

  if (!webCodecsAvailable) {
    return {
      supported: false,
      webCodecsAvailable: false,
      resolvedCodec: null,
      container,
      width,
      height,
      fps,
      scale,
      effectiveOutputWidth,
      effectiveOutputHeight,
      issues: [
        {
          type: 'webcodecs-unavailable',
          severity: 'error',
          message:
            'This browser does not expose the WebCodecs VideoEncoder API required for @remotion/web-renderer. Use Chrome, Edge, or Safari 16.4+, or switch to the Legacy FFmpeg Server Renderer.',
        },
      ],
      summary: 'WebCodecs unavailable in this browser (use Chrome/Edge or Legacy FFmpeg fallback)',
      resolutionSupport: { '720p': false, '1080p': false, '1440p': false, '4k': false },
    };
  }

  try {
    const primaryCheck = await canRenderMediaOnWeb({
      width,
      height,
      scale,
      container,
      videoCodec,
      videoBitrate: params.videoBitrate,
      muted: params.muted ?? true,
    });

    const [hd720, fhd1080, qhd1440, uhd4k] = await Promise.all([
      canRenderMediaOnWeb({ width: 1280, height: 720, container, videoCodec, muted: true }).catch(
        () => ({ canRender: false })
      ),
      canRenderMediaOnWeb({ width: 1920, height: 1080, container, videoCodec, muted: true }).catch(
        () => ({ canRender: false })
      ),
      canRenderMediaOnWeb({ width: 2560, height: 1440, container, videoCodec, muted: true }).catch(
        () => ({ canRender: false })
      ),
      canRenderMediaOnWeb({ width: 3840, height: 2160, container, videoCodec, muted: true }).catch(
        () => ({ canRender: false })
      ),
    ]);

    const errorIssues = primaryCheck.issues.filter((i) => i.severity === 'error');
    const summary = primaryCheck.canRender
      ? `Ready · WebCodecs ${String(primaryCheck.resolvedVideoCodec || videoCodec).toUpperCase()} (${container.toUpperCase()}) · ${effectiveOutputWidth}×${effectiveOutputHeight}${scale > 1 ? ` (${scale}× scale)` : ''}`
      : errorIssues[0]?.message ||
        `Browser WebCodecs cannot encode ${effectiveOutputWidth}×${effectiveOutputHeight} ${videoCodec.toUpperCase()} (${container.toUpperCase()}).`;

    return {
      supported: primaryCheck.canRender,
      webCodecsAvailable: true,
      resolvedCodec: primaryCheck.resolvedVideoCodec,
      container,
      width,
      height,
      fps,
      scale,
      effectiveOutputWidth,
      effectiveOutputHeight,
      issues: primaryCheck.issues,
      summary,
      resolutionSupport: {
        '720p': hd720.canRender,
        '1080p': fhd1080.canRender,
        '1440p': qhd1440.canRender,
        '4k': uhd4k.canRender,
        'vertical-1080': fhd1080.canRender,
        'square-1080': fhd1080.canRender,
      },
    };
  } catch (err) {
    return {
      supported: false,
      webCodecsAvailable,
      resolvedCodec: null,
      container,
      width,
      height,
      fps,
      scale,
      effectiveOutputWidth,
      effectiveOutputHeight,
      issues: [
        {
          type: 'webcodecs-unavailable',
          severity: 'error',
          message: err instanceof Error ? err.message : 'Unable to probe WebCodecs encoder.',
        },
      ],
      summary: 'WebCodecs probe failed; fallback renderer available.',
      resolutionSupport: { '720p': false, '1080p': false, '1440p': false, '4k': false },
    };
  }
}

/**
 * Renders the exact same WebsitePresentationComposition shown in @remotion/player
 * directly in the browser using @remotion/web-renderer (WebCodecs + Mediabunny).
 *
 * Studio 2.0 Quality Upgrades:
 * - Numeric videoBitrate in bits/sec (default 20 Mbps for 1080p, 35 Mbps 1440p, 60 Mbps 4K)
 * - Configurable scale (1x / 2x), keyframeIntervalInSeconds (default 2s), hardwareAcceleration
 * - Optional audio encoding when user enables soundtrack / synthesized transition accents
 * - Never silently downgrades resolution, FPS, or bitrate
 * - Full ISO BMFF box check + 3-point non-black browser playback verification
 */
export async function renderWebsiteVideoOnWeb(params: {
  project: MockupProject;
  videoState: VideoProjectState;
  resolvedAudioUrl?: string | null;
  customTemplate?: ActiveCustomTemplateRuntimePayload | null;
  onProgress: (progress: VideoRenderProgress) => void;
  signal?: AbortSignal;
}): Promise<VerifiedVideoRuntimeArtifact> {
  const { project, videoState, resolvedAudioUrl, customTemplate, onProgress, signal } = params;
  const resolved = resolveEffectiveExportConfig(videoState);
  const {
    config,
    compositionWidth,
    compositionHeight,
    outputWidth,
    outputHeight,
    fps,
    scale,
  } = resolved;

  const format = videoState.format;
  const fmtUpper = format.toUpperCase();
  const { container, videoCodec } = selectCodecForFormat(format);

  const shouldIncludeAudio = Boolean(
    resolvedAudioUrl && !videoState.soundDesign?.silentExport
  );

  if (
    customTemplate &&
    customTemplate.templateType === 'advanced-remotion' &&
    customTemplate.approvedForExecution
  ) {
    await ensureApprovedAdvancedTemplateLoaded(customTemplate.templateId);
  }

  const inputProps = buildRemotionInputProps(project, videoState, {
    resolvedAudioUrl: shouldIncludeAudio ? resolvedAudioUrl || undefined : undefined,
    customTemplate: customTemplate || null,
  });
  const timeline = calculateRemotionTimeline(videoState.scenes, fps, videoState.stylePreset);
  const totalFrames = timeline.totalFrames;

  const effectiveVideoBitrate: number | WebRendererQuality =
    config.bitrateMode === 'remotion-preset'
      ? config.remotionQualityPreset
      : config.videoBitrateBps;

  const bitrateDisplay =
    typeof effectiveVideoBitrate === 'number'
      ? `${(effectiveVideoBitrate / 1_000_000).toFixed(1)} Mbps`
      : `preset:${effectiveVideoBitrate}`;

  onProgress({
    phase: 'preparing',
    currentFrame: 0,
    totalFrames,
    percent: 2,
    statusText: `Verifying WebCodecs ${videoCodec.toUpperCase()} for ${outputWidth}×${outputHeight} @ ${fps}fps (${bitrateDisplay})…`,
  });

  if (signal?.aborted) {
    throw new DOMException('Remotion video render cancelled.', 'AbortError');
  }

  const support = await probeRemotionWebCapabilities({
    width: compositionWidth,
    height: compositionHeight,
    fps,
    format,
    scale,
    videoBitrate: effectiveVideoBitrate,
    muted: !shouldIncludeAudio,
  });

  if (!support.supported) {
    const firstIssue =
      support.issues.find((i) => i.severity === 'error')?.message ||
      `Browser WebCodecs does not support ${outputWidth}×${outputHeight} ${videoCodec.toUpperCase()} (${fmtUpper}).`;
    throw new Error(
      `${firstIssue} Adjust resolution/bitrate in Advanced Export Settings or switch Rendering Engine to Legacy FFmpeg Server.`
    );
  }

  onProgress({
    phase: 'loading-assets',
    currentFrame: 0,
    totalFrames,
    percent: 5,
    statusText: `Loading full-resolution website captures & initializing Remotion Web Renderer (${outputWidth}×${outputHeight} · ${bitrateDisplay})…`,
  });

  const renderStartMs = performance.now();

  const result = await renderMediaOnWeb({
    composition: {
      id: 'WebsitePresentation',
      component: WebsitePresentationComposition,
      width: compositionWidth,
      height: compositionHeight,
      fps,
      durationInFrames: totalFrames,
      defaultProps: inputProps,
    },
    inputProps,
    container,
    videoCodec: support.resolvedCodec || videoCodec,
    videoBitrate: effectiveVideoBitrate,
    scale,
    keyframeIntervalInSeconds: config.keyframeIntervalSec,
    hardwareAcceleration: config.hardwareAcceleration,
    muted: !shouldIncludeAudio,
    audioBitrate: shouldIncludeAudio ? config.audioBitrateBps : undefined,
    licenseKey: 'free-license',
    signal: signal ?? null,
    delayRenderTimeoutInMilliseconds: 30000,
    onProgress: (prog) => {
      const encoded = Math.max(0, Math.min(totalFrames, prog.encodedFrames));
      const pct = Math.min(90, Math.max(6, Math.round(6 + prog.progress * 84)));
      const elapsedSec = Math.max(0.1, (performance.now() - renderStartMs) / 1000);
      const avgFps = encoded > 0 ? (encoded / elapsedSec).toFixed(1) : '0.0';
      const remainingSec =
        encoded > 5 && encoded < totalFrames
          ? Math.max(1, Math.round((totalFrames - encoded) / Math.max(0.5, encoded / elapsedSec)))
          : null;

      onProgress({
        phase: encoded >= totalFrames ? 'finalizing' : 'rendering-frames',
        currentFrame: encoded,
        totalFrames,
        percent: pct,
        statusText:
          encoded >= totalFrames
            ? `Finalizing ${fmtUpper} container (${outputWidth}×${outputHeight} · ${bitrateDisplay})…`
            : `Remotion Web Renderer (${bitrateDisplay}) · Frame ${encoded} / ${totalFrames} (${avgFps} fps${remainingSec ? ` · ~${remainingSec}s left` : ''})`,
      });
    },
  });

  if (signal?.aborted) {
    throw new DOMException('Remotion video render cancelled.', 'AbortError');
  }

  onProgress({
    phase: 'finalizing',
    currentFrame: totalFrames,
    totalFrames,
    percent: 92,
    statusText: `Finalizing ${fmtUpper} binary output…`,
  });

  const blob = await result.getBlob();
  const elapsedTotalSec = Math.round(((performance.now() - renderStartMs) / 1000) * 10) / 10;

  if (signal?.aborted) {
    throw new DOMException('Remotion video render cancelled.', 'AbortError');
  }

  onProgress({
    phase: 'validating',
    currentFrame: totalFrames,
    totalFrames,
    percent: 96,
    statusText: `Validating ${fmtUpper} container boxes and probing decoded frames (${(blob.size / (1024 * 1024)).toFixed(2)} MB)…`,
  });

  const bitrateMbps =
    typeof effectiveVideoBitrate === 'number' ? effectiveVideoBitrate / 1_000_000 : 12;
  const filename = makeExportFilename(project, format, outputWidth, outputHeight, bitrateMbps);
  const codecLabel =
    (support.resolvedCodec || videoCodec) === 'h264'
      ? `H.264 (avc1 WebCodecs · ${bitrateDisplay})`
      : `${String(support.resolvedCodec || videoCodec).toUpperCase()} (${bitrateDisplay})`;

  const actualBitrateMbps =
    timeline.totalDurationSec > 0
      ? ((blob.size * 8) / timeline.totalDurationSec / 1_000_000).toFixed(2)
      : '0.00';

  const verified = await verifyLocalVideoBlob({
    blob,
    filename,
    format,
    width: outputWidth,
    height: outputHeight,
    fps,
    durationSec: timeline.totalDurationSec,
    frameCount: totalFrames,
    codec: codecLabel,
    rendererLabel: 'Remotion Browser Renderer (@remotion/web-renderer)',
    notes: `Rendered ${totalFrames} frames (${outputWidth}×${outputHeight} @ ${fps}fps, target ${bitrateDisplay}, actual ${actualBitrateMbps} Mbps, scale ${scale}×, keyframe ${config.keyframeIntervalSec}s${shouldIncludeAudio ? ', with audio' : ', silent'}) in ${elapsedTotalSec}s (${(totalFrames / Math.max(0.1, elapsedTotalSec)).toFixed(1)} fps avg).`,
  });

  onProgress({
    phase: 'ready',
    currentFrame: totalFrames,
    totalFrames,
    percent: 100,
    statusText: `Validated ${fmtUpper} (${outputWidth}×${outputHeight} · ${actualBitrateMbps} Mbps) ready to preview and download.`,
  });

  return verified;
}

export { VIDEO_QUALITY_PRESETS };
