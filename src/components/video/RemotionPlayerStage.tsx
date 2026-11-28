import { useEffect, useMemo, useRef, useState } from 'react';
import { Player, type PlayerRef } from '@remotion/player';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Globe2,
  Languages,
  Maximize2,
  Server,
  Sliders,
  Sparkles,
  Type,
} from 'lucide-react';
import type {
  AnimationIntensity,
  PresentationLanguage,
  VideoProjectState,
  VideoRenderEngineId,
  VideoResolutionSpec,
} from '../../types/video';
import { WebsitePresentationComposition } from '../../remotion/WebsitePresentationComposition';
import {
  calculateRemotionTimeline,
  type RemotionWebsiteInputProps,
} from '../../remotion/types';
import { PRESENTATION_LANGUAGE_OPTIONS } from '../../remotion/descriptions';
import {
  resolveEffectiveExportConfig,
  type RemotionBrowserSupportReport,
} from '../../lib/remotionWebRenderer';

export interface RemotionServerCapabilities {
  remotionBrowserSupported: boolean;
  remotionServerSupported: boolean;
  legacyFfmpegSupported: boolean;
  chromiumAvailable: boolean;
  ffmpegAvailable: boolean;
  serverReason: string;
}

const PLAYER_STYLE = { width: '100%', height: '100%' } as const;

interface RemotionPlayerStageProps {
  inputProps: RemotionWebsiteInputProps;
  videoState: VideoProjectState;
  resolutionSpec: VideoResolutionSpec;
  currentTimeSec: number;
  isPlaying: boolean;
  isLooping: boolean;
  browserSupport: RemotionBrowserSupportReport | null;
  serverCapabilities: RemotionServerCapabilities | null;
  activeRenderEngine: VideoRenderEngineId;
  onSelectRenderEngine: (engine: VideoRenderEngineId) => void;
  onUpdateVideoState: (updater: (prev: VideoProjectState) => VideoProjectState) => void;
  onTimeUpdateFromPlayer: (timeSec: number, activeSceneId: string | null) => void;
  onPlayingChangeFromPlayer: (playing: boolean) => void;
  onOpenExistingRender?: () => void;
  hasExistingRender: boolean;
  existingRenderFormat?: string;
}

export function RemotionPlayerStage({
  inputProps,
  videoState,
  resolutionSpec,
  currentTimeSec,
  isPlaying,
  isLooping,
  browserSupport,
  serverCapabilities,
  activeRenderEngine,
  onSelectRenderEngine,
  onUpdateVideoState,
  onTimeUpdateFromPlayer,
  onPlayingChangeFromPlayer,
  onOpenExistingRender,
  hasExistingRender,
  existingRenderFormat,
}: RemotionPlayerStageProps) {
  const playerRef = useRef<PlayerRef>(null);
  const lastPlayerReportedTimeRef = useRef<number>(-1);
  const lastPlayerReportedFrameRef = useRef<number>(-1);
  const isSeekingFromPropRef = useRef<boolean>(false);
  const [showTextOverrides, setShowTextOverrides] = useState(false);

  const resolvedExport = useMemo(
    () => resolveEffectiveExportConfig(videoState),
    [videoState]
  );
  const fps = resolvedExport.fps;

  const timeline = useMemo(
    () => calculateRemotionTimeline(videoState.scenes, fps, videoState.stylePreset),
    [videoState.scenes, fps, videoState.stylePreset]
  );

  // Keep latest callbacks and timeline items in refs so Player listeners attach once per fps
  const timelineItemsRef = useRef(timeline.items);
  timelineItemsRef.current = timeline.items;
  const isLoopingRef = useRef(isLooping);
  isLoopingRef.current = isLooping;
  const onTimeUpdateRef = useRef(onTimeUpdateFromPlayer);
  onTimeUpdateRef.current = onTimeUpdateFromPlayer;
  const onPlayingChangeRef = useRef(onPlayingChangeFromPlayer);
  onPlayingChangeRef.current = onPlayingChangeFromPlayer;

  // Sync external play/pause toggle (e.g. from VideoTimeline) to Remotion Player
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    const currentlyPlaying = player.isPlaying();
    if (isPlaying && !currentlyPlaying) {
      player.play();
    } else if (!isPlaying && currentlyPlaying) {
      player.pause();
    }
  }, [isPlaying]);

  // Sync external timeline scrubbing / scene clicks into Remotion Player
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    // Skip echo when the time update originated from the Player itself
    if (Math.abs(currentTimeSec - lastPlayerReportedTimeRef.current) < 0.04) {
      return;
    }
    const targetFrame = Math.max(
      0,
      Math.min(timeline.totalFrames - 1, Math.round(currentTimeSec * fps))
    );
    if (targetFrame === lastPlayerReportedFrameRef.current) {
      return;
    }
    const currentFrame = player.getCurrentFrame();
    if (Math.abs(currentFrame - targetFrame) >= 1) {
      lastPlayerReportedFrameRef.current = targetFrame;
      lastPlayerReportedTimeRef.current = targetFrame / fps;
      isSeekingFromPropRef.current = true;
      try {
        player.seekTo(targetFrame);
      } finally {
        isSeekingFromPropRef.current = false;
      }
    }
  }, [currentTimeSec, fps, timeline.totalFrames]);

  // Listen to Remotion Player frameupdate / play / pause events
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;

    const onFrameUpdate = (e: { detail: { frame: number } }) => {
      if (isSeekingFromPropRef.current) {
        return;
      }
      const frame = e.detail.frame;
      if (frame === lastPlayerReportedFrameRef.current) {
        return;
      }
      const sec = frame / fps;
      if (Math.abs(sec - lastPlayerReportedTimeRef.current) < 0.001) {
        return;
      }
      lastPlayerReportedFrameRef.current = frame;
      lastPlayerReportedTimeRef.current = sec;

      const items = timelineItemsRef.current;
      let activeSceneId: string | null = null;
      for (let i = items.length - 1; i >= 0; i--) {
        if (frame >= items[i].startFrame) {
          activeSceneId = items[i].scene.id;
          break;
        }
      }
      onTimeUpdateRef.current(sec, activeSceneId);
    };

    const onPlay = () => onPlayingChangeRef.current(true);
    const onPause = () => onPlayingChangeRef.current(false);
    const onEnded = () => {
      if (!isLoopingRef.current) onPlayingChangeRef.current(false);
    };

    player.addEventListener('frameupdate', onFrameUpdate);
    player.addEventListener('play', onPlay);
    player.addEventListener('pause', onPause);
    player.addEventListener('ended', onEnded);

    return () => {
      player.removeEventListener('frameupdate', onFrameUpdate);
      player.removeEventListener('play', onPlay);
      player.removeEventListener('pause', onPause);
      player.removeEventListener('ended', onEnded);
    };
  }, [fps]);

  const activeLanguage: PresentationLanguage = videoState.language || 'en';
  const activeIntensity: AnimationIntensity = videoState.animationIntensity || 'balanced';
  const showDescriptions = videoState.showDescriptions !== false;

  const engineStatusBadge = useMemo(() => {
    if (activeRenderEngine === 'remotion-browser') {
      if (!browserSupport) {
        return { ok: true, text: 'Checking WebCodecs browser compatibility…' };
      }
      return {
        ok: browserSupport.supported,
        text: browserSupport.summary,
      };
    }
    if (activeRenderEngine === 'remotion-server') {
      return {
        ok: Boolean(serverCapabilities?.remotionServerSupported),
        text:
          serverCapabilities?.serverReason ||
          'Remotion Server Renderer not enabled in this runtime.',
      };
    }
    return {
      ok: serverCapabilities ? serverCapabilities.legacyFfmpegSupported : true,
      text: serverCapabilities?.legacyFfmpegSupported
        ? 'Legacy FFmpeg Server fallback ready (canvas frame upload → H.264/VP9)'
        : 'Legacy FFmpeg binary not detected on server.',
    };
  }, [activeRenderEngine, browserSupport, serverCapabilities]);

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Top Remotion Engine & Live Controls Strip */}
      <div className="shrink-0 px-4 py-2 border-b border-zinc-800/80 bg-[#0D0D11] flex flex-wrap items-center justify-between gap-2 text-[11px]">
        {/* Engine Selector */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 text-zinc-400">
            <Cpu className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
            <span className="font-medium text-zinc-300">Engine:</span>
          </div>

          <select
            aria-label="Video Rendering Engine"
            value={activeRenderEngine}
            onChange={(e) => onSelectRenderEngine(e.target.value as VideoRenderEngineId)}
            className="rounded-md border border-zinc-800 bg-[#15151B] px-2 py-1 text-[11px] text-zinc-100 focus:outline-none focus:border-blue-500"
          >
            <option value="remotion-browser">Remotion Browser Renderer — Recommended</option>
            <option
              value="remotion-server"
              disabled={!serverCapabilities?.remotionServerSupported}
            >
              Remotion Server Renderer {!serverCapabilities?.remotionServerSupported ? '(Unavailable in Sandbox)' : ''}
            </option>
            <option value="legacy-ffmpeg">Existing Renderer — Legacy FFmpeg Fallback</option>
          </select>

          <span
            title={engineStatusBadge.text}
            className={`inline-flex items-center gap-1 text-[11px] max-w-[340px] truncate ${
              engineStatusBadge.ok ? 'text-emerald-400' : 'text-amber-300'
            }`}
          >
            {engineStatusBadge.ok ? (
              <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
            ) : (
              <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
            )}
            <span className="truncate">{engineStatusBadge.text}</span>
          </span>
        </div>

        {/* Right: Language (EN/FR/AR RTL), FPS, Intensity, Text & View Rendered */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Language Switcher */}
          <div className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-[#141419] px-1.5 py-0.5">
            <Languages className="w-3 h-3 text-zinc-400" aria-hidden="true" />
            {PRESENTATION_LANGUAGE_OPTIONS.map((lang) => (
              <button
                key={lang.id}
                type="button"
                onClick={() =>
                  onUpdateVideoState((prev) => ({
                    ...prev,
                    language: lang.id,
                  }))
                }
                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase transition-colors cursor-pointer ${
                  activeLanguage === lang.id
                    ? 'bg-blue-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {lang.id === 'ar' ? 'AR · RTL' : lang.id.toUpperCase()}
              </button>
            ))}
          </div>

          {/* FPS Selector (24 / 30 / 60) */}
          <select
            aria-label="Frame rate (FPS)"
            value={fps}
            onChange={(e) =>
              onUpdateVideoState((prev) => ({
                ...prev,
                fps: Number(e.target.value) as 24 | 30 | 60,
              }))
            }
            className="rounded-md border border-zinc-800 bg-[#15151B] px-2 py-1 text-[11px] font-mono text-zinc-200 focus:outline-none focus:border-blue-500"
          >
            <option value={24}>24 FPS</option>
            <option value={30}>30 FPS</option>
            <option value={60}>60 FPS</option>
          </select>

          {/* Animation Intensity */}
          <select
            aria-label="Animation intensity"
            value={activeIntensity}
            onChange={(e) =>
              onUpdateVideoState((prev) => ({
                ...prev,
                animationIntensity: e.target.value as AnimationIntensity,
              }))
            }
            className="rounded-md border border-zinc-800 bg-[#15151B] px-2 py-1 text-[11px] text-zinc-200 focus:outline-none focus:border-blue-500"
          >
            <option value="subtle">Motion: Subtle</option>
            <option value="balanced">Motion: Balanced</option>
            <option value="dynamic">Motion: Dynamic</option>
          </select>

          {/* Live Text / Descriptions Drawer Toggle */}
          <button
            type="button"
            onClick={() => setShowTextOverrides((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] transition-colors cursor-pointer ${
              showTextOverrides
                ? 'border-blue-500 bg-blue-600/15 text-blue-300'
                : 'border-zinc-800 bg-[#15151B] text-zinc-300 hover:text-white'
            }`}
          >
            <Type className="w-3 h-3" aria-hidden="true" />
            Text &amp; Captions
          </button>

          {hasExistingRender && onOpenExistingRender && (
            <button
              type="button"
              onClick={onOpenExistingRender}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 text-[11px] font-medium transition-colors cursor-pointer"
            >
              <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
              View Rendered {(existingRenderFormat || 'MP4').toUpperCase()}
            </button>
          )}
        </div>
      </div>

      {/* Optional Inline Live Text & Description Editor Bar */}
      {showTextOverrides && (
        <div className="shrink-0 px-4 py-2.5 border-b border-zinc-800/80 bg-[#101016] flex flex-wrap items-center gap-3 text-xs">
          <label className="inline-flex items-center gap-1.5 text-zinc-300 cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={showDescriptions}
              onChange={(e) =>
                onUpdateVideoState((prev) => ({
                  ...prev,
                  showDescriptions: e.target.checked,
                }))
              }
              className="rounded border-zinc-700 bg-zinc-900 accent-blue-600"
            />
            Show Animated Descriptions
          </label>

          <input
            type="text"
            dir={activeLanguage === 'ar' ? 'rtl' : 'ltr'}
            value={videoState.customHeadline || ''}
            onChange={(e) =>
              onUpdateVideoState((prev) => ({
                ...prev,
                customHeadline: e.target.value,
              }))
            }
            placeholder="Custom Headline Override (optional)"
            aria-label="Custom headline override"
            className="flex-1 min-w-[180px] rounded-md border border-zinc-800 bg-[#16161D] px-2.5 py-1 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-blue-500"
          />

          <input
            type="text"
            dir={activeLanguage === 'ar' ? 'rtl' : 'ltr'}
            value={videoState.customSubheadline || ''}
            onChange={(e) =>
              onUpdateVideoState((prev) => ({
                ...prev,
                customSubheadline: e.target.value,
              }))
            }
            placeholder="Custom Subheadline / Tagline Override (optional)"
            aria-label="Custom subheadline override"
            className="flex-1 min-w-[200px] rounded-md border border-zinc-800 bg-[#16161D] px-2.5 py-1 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-blue-500"
          />
        </div>
      )}

      {/* Real-Time Remotion Player Viewport */}
      <div className="flex-1 min-h-[280px] p-4 sm:p-5 flex flex-col items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_center,rgba(37,99,235,0.08),transparent_65%)] gap-2">
        <div
          className="relative max-w-full max-h-full rounded-xl border border-zinc-800 bg-black shadow-2xl overflow-hidden flex items-center justify-center"
          style={{
            aspectRatio: `${resolutionSpec.width} / ${resolutionSpec.height}`,
            height: resolutionSpec.aspectRatio === '9:16' ? '100%' : 'auto',
            width: resolutionSpec.aspectRatio === '9:16' ? 'auto' : '100%',
            maxWidth:
              resolutionSpec.aspectRatio === '16:9'
                ? '960px'
                : resolutionSpec.aspectRatio === '1:1'
                  ? '540px'
                  : '360px',
          }}
        >
          <Player
            ref={playerRef}
            component={WebsitePresentationComposition}
            inputProps={inputProps}
            durationInFrames={timeline.totalFrames}
            fps={fps}
            compositionWidth={resolutionSpec.width}
            compositionHeight={resolutionSpec.height}
            style={PLAYER_STYLE}
            controls
            loop={isLooping}
            clickToPlay
            doubleClickToFullscreen
            allowFullscreen
            spaceKeyToPlayOrPause
            acknowledgeRemotionLicense
          />
        </div>

        {/* Live Composition Telemetry Footer */}
        <div className="flex flex-wrap items-center justify-center gap-3 text-[11px] text-zinc-500 font-mono">
          <span className="inline-flex items-center gap-1 text-zinc-400">
            <Sparkles className="w-3 h-3 text-blue-400" aria-hidden="true" />
            Remotion Live Player
          </span>
          <span>·</span>
          <span className="tabular-nums">
            {resolvedExport.outputWidth}×{resolvedExport.outputHeight} ({resolutionSpec.aspectRatio}) ·{' '}
            {resolvedExport.config.bitrateMode === 'numeric'
              ? `${(resolvedExport.config.videoBitrateBps / 1_000_000).toFixed(0)} Mbps`
              : resolvedExport.config.remotionQualityPreset}
          </span>
          <span>·</span>
          <span className="tabular-nums">
            {fps} FPS · {timeline.totalFrames} frames ({timeline.totalDurationSec.toFixed(1)}s)
          </span>
          <span>·</span>
          <span className="inline-flex items-center gap-1">
            <Globe2 className="w-3 h-3" aria-hidden="true" />
            {activeLanguage.toUpperCase()}
            {activeLanguage === 'ar' ? ' (RTL)' : ''}
          </span>
          {serverCapabilities && !serverCapabilities.remotionServerSupported && (
            <>
              <span>·</span>
              <span
                title={serverCapabilities.serverReason}
                className="inline-flex items-center gap-1 text-zinc-500"
              >
                <Server className="w-3 h-3" aria-hidden="true" />
                Browser WebCodecs Primary
              </span>
            </>
          )}
          <span className="hidden sm:inline">·</span>
          <span className="hidden sm:inline-flex items-center gap-1">
            <Maximize2 className="w-3 h-3" aria-hidden="true" />
            Double-click for fullscreen
          </span>
          <span className="hidden xl:inline">·</span>
          <span className="hidden xl:inline-flex items-center gap-1">
            <Sliders className="w-3 h-3" aria-hidden="true" />
            Same composition renders preview &amp; MP4
          </span>
        </div>
      </div>
    </div>
  );
}
