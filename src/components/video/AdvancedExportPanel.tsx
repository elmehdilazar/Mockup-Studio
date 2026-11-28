import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Gauge,
  Info,
  ShieldAlert,
  Sliders,
} from 'lucide-react';
import type { MockupProject } from '../../types/mockup';
import {
  DEFAULT_VIDEO_EXPORT_CONFIG,
  VIDEO_QUALITY_PRESETS,
  type HardwareAccelerationPreference,
  type RemotionQualityString,
  type VideoExportConfig,
  type VideoFormat,
  type VideoProjectState,
  type VideoQualityPresetId,
  type VideoResolutionPresetId,
} from '../../types/video';
import {
  analyzeExportQualityWarnings,
  getRecommendedBitrateBps,
  type RemotionBrowserSupportReport,
} from '../../lib/remotionWebRenderer';

interface AdvancedExportPanelProps {
  project: MockupProject;
  videoState: VideoProjectState;
  browserSupport: RemotionBrowserSupportReport | null;
  onUpdateVideoState: (updater: (prev: VideoProjectState) => VideoProjectState) => void;
}

const PRESET_ORDER: Array<Exclude<VideoQualityPresetId, 'custom'>> = [
  'fast-preview',
  'original-reference',
  'standard-hd',
  'professional-hd',
  'ultra-hd',
  'premium-4k',
];

export function AdvancedExportPanel({
  project,
  videoState,
  browserSupport,
  onUpdateVideoState,
}: AdvancedExportPanelProps) {
  const exportConfig: VideoExportConfig = {
    ...DEFAULT_VIDEO_EXPORT_CONFIG,
    ...(videoState.exportConfig || {}),
  };

  const assessment = analyzeExportQualityWarnings({
    project,
    videoState,
    browserSupport,
  });

  const patchExportConfig = (
    patch: Partial<VideoExportConfig>,
    extraStatePatch?: Partial<VideoProjectState>
  ) => {
    onUpdateVideoState((prev) => ({
      ...prev,
      ...(extraStatePatch || {}),
      exportConfig: {
        ...DEFAULT_VIDEO_EXPORT_CONFIG,
        ...(prev.exportConfig || {}),
        ...patch,
      },
    }));
  };

  const applyQualityPreset = (presetId: VideoQualityPresetId) => {
    if (presetId === 'custom') {
      patchExportConfig({ qualityPreset: 'custom' });
      return;
    }
    const spec = VIDEO_QUALITY_PRESETS[presetId];
    patchExportConfig(
      {
        qualityPreset: presetId,
        bitrateMode: 'numeric',
        videoBitrateBps: spec.videoBitrateBps,
        audioBitrateBps: spec.audioBitrateBps,
        exportScale: spec.scale,
      },
      {
        resolution: spec.resolution,
        fps: spec.fps,
      }
    );
  };

  const bitrateMbps = Math.round((exportConfig.videoBitrateBps / 1_000_000) * 10) / 10;
  const recommendedMbps = Math.round(
    getRecommendedBitrateBps(assessment.outputWidth, assessment.outputHeight, assessment.fps) /
      1_000_000
  );

  const resMatrix: Array<{ id: VideoResolutionPresetId; label: string }> = [
    { id: '720p', label: '720p' },
    { id: '1080p', label: '1080p' },
    { id: '1440p', label: '1440p' },
    { id: '4k', label: '4K UHD' },
  ];

  return (
    <div className="shrink-0 border-b border-zinc-800/90 bg-[#0D0D12] px-4 sm:px-5 py-3.5 space-y-3.5 text-xs">
      {/* Top Row: Presets + Live Diagnostic Summary */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5 flex-1 min-w-[280px]">
          <div className="flex items-center gap-2 text-zinc-200 font-semibold">
            <Gauge className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
            Export Quality Presets
            <span className="font-mono text-[10px] font-normal text-zinc-400">
              Numeric WebCodecs bitrate eliminates UI text blur
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {PRESET_ORDER.map((id) => {
              const spec = VIDEO_QUALITY_PRESETS[id];
              const active = exportConfig.qualityPreset === id;
              const browserSupported =
                browserSupport?.resolutionSupport?.[spec.resolution] !== false;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => applyQualityPreset(id)}
                  className={`text-left rounded-lg border px-2.5 py-2 transition-colors cursor-pointer ${
                    active
                      ? 'border-blue-500 bg-blue-600/15 text-white'
                      : 'border-zinc-800 bg-[#14141A] text-zinc-300 hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-semibold text-[11px] truncate">{spec.shortLabel}</span>
                    {spec.isDefault && (
                      <span className="text-[9px] font-mono text-blue-300 uppercase">Default</span>
                    )}
                  </div>
                  <div className="font-mono text-[10px] text-zinc-400 tabular-nums mt-0.5">
                    {spec.height}p · {spec.fps}fps · {(spec.videoBitrateBps / 1_000_000).toFixed(0)}M
                  </div>
                  {!browserSupported && (
                    <div className="text-[9px] text-amber-400 mt-0.5">Browser limit</div>
                  )}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => applyQualityPreset('custom')}
              className={`text-left rounded-lg border px-2.5 py-2 transition-colors cursor-pointer ${
                exportConfig.qualityPreset === 'custom'
                  ? 'border-blue-500 bg-blue-600/15 text-white'
                  : 'border-zinc-800 bg-[#14141A] text-zinc-300 hover:border-zinc-700'
              }`}
            >
              <div className="flex items-center gap-1 font-semibold text-[11px]">
                <Sliders className="w-3 h-3 text-zinc-400" aria-hidden="true" />
                Custom
              </div>
              <div className="font-mono text-[10px] text-zinc-400 tabular-nums mt-0.5">
                Manual tuning
              </div>
            </button>
          </div>
        </div>

        {/* Live Output & Source Sharpness Readout */}
        <div className="w-full xl:w-[360px] rounded-xl border border-zinc-800 bg-[#121218] p-3 space-y-2 shrink-0">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-zinc-400 font-medium">Output Master</span>
            <span className="font-mono text-zinc-100 tabular-nums font-semibold">
              {assessment.outputWidth}×{assessment.outputHeight} · {assessment.fps} FPS ·{' '}
              {exportConfig.bitrateMode === 'numeric'
                ? `${bitrateMbps} Mbps`
                : exportConfig.remotionQualityPreset}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-1 border-t border-zinc-800/80 text-[10px]">
            <div>
              <div className="text-zinc-500">Source Capture</div>
              <div className="font-mono text-zinc-200 tabular-nums mt-0.5">
                {assessment.sourceDesktopWidth > 0
                  ? `${assessment.sourceDesktopWidth}px`
                  : 'None'}
              </div>
              <div
                className={`mt-0.5 ${
                  assessment.sourceSharpnessLabel === 'Retina / 4K Ready' ||
                  assessment.sourceSharpnessLabel === 'Sharp Full HD'
                    ? 'text-emerald-400'
                    : 'text-amber-300'
                }`}
              >
                {assessment.sourceSharpnessLabel}
              </div>
            </div>

            <div>
              <div className="text-zinc-500">Scale Ratio</div>
              <div className="font-mono text-zinc-200 tabular-nums mt-0.5">
                {assessment.upscaleRatio > 0 ? `${assessment.upscaleRatio.toFixed(2)}×` : '—'}
              </div>
              <div className="text-zinc-500 mt-0.5">
                {assessment.upscaleRatio <= 1.1 ? 'Native crisp' : 'Upscaled'}
              </div>
            </div>

            <div>
              <div className="text-zinc-500">Est. Size</div>
              <div className="font-mono text-zinc-200 tabular-nums mt-0.5">
                ~{assessment.estimatedFileSizeMb.toFixed(1)} MB
              </div>
              <div className="text-zinc-500 mt-0.5">
                {videoState.format.toUpperCase()} · {assessment.scale}× DPR
              </div>
            </div>
          </div>

          {/* Browser WebCodecs Resolution Support Matrix */}
          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-zinc-800/80 text-[10px]">
            <span className="inline-flex items-center gap-1 text-zinc-400">
              <Cpu className="w-3 h-3 text-blue-400" aria-hidden="true" />
              WebCodecs
            </span>
            <div className="flex items-center gap-2 font-mono">
              {resMatrix.map((item) => {
                const ok = browserSupport?.resolutionSupport?.[item.id];
                return (
                  <span
                    key={item.id}
                    className={`inline-flex items-center gap-0.5 ${
                      ok === undefined
                        ? 'text-zinc-500'
                        : ok
                          ? 'text-emerald-400'
                          : 'text-zinc-600 line-through'
                    }`}
                  >
                    {ok && <CheckCircle2 className="w-2.5 h-2.5" aria-hidden="true" />}
                    {item.label}
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Advanced Encoding Controls Row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-2 border-t border-zinc-800/70">
        {/* Bitrate Control */}
        <div className="col-span-2 space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <label htmlFor="export-bitrate-range" className="text-zinc-400 font-medium">
              Video Bitrate
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  patchExportConfig({
                    qualityPreset: 'custom',
                    bitrateMode:
                      exportConfig.bitrateMode === 'numeric' ? 'remotion-preset' : 'numeric',
                  })
                }
                className="text-[10px] text-blue-400 hover:text-blue-300 cursor-pointer"
              >
                {exportConfig.bitrateMode === 'numeric' ? 'Use Preset Mode' : 'Use Numeric Mbps'}
              </button>
              <span className="font-mono text-zinc-200 tabular-nums">
                {exportConfig.bitrateMode === 'numeric'
                  ? `${bitrateMbps} Mbps`
                  : exportConfig.remotionQualityPreset}
              </span>
            </div>
          </div>

          {exportConfig.bitrateMode === 'numeric' ? (
            <div className="flex items-center gap-2">
              <input
                id="export-bitrate-range"
                type="range"
                min={4}
                max={80}
                step={2}
                value={Math.min(80, Math.max(4, Math.round(bitrateMbps)))}
                onChange={(e) =>
                  patchExportConfig({
                    qualityPreset: 'custom',
                    bitrateMode: 'numeric',
                    videoBitrateBps: Number(e.target.value) * 1_000_000,
                  })
                }
                className="flex-1 accent-blue-500 cursor-pointer"
              />
              <button
                type="button"
                onClick={() =>
                  patchExportConfig({
                    qualityPreset: 'custom',
                    bitrateMode: 'numeric',
                    videoBitrateBps: recommendedMbps * 1_000_000,
                  })
                }
                className="px-2 py-1 rounded border border-zinc-800 bg-[#15151C] text-[10px] font-mono text-zinc-300 hover:text-white cursor-pointer whitespace-nowrap"
              >
                Rec: {recommendedMbps}M
              </button>
            </div>
          ) : (
            <select
              aria-label="Remotion quality preset"
              value={exportConfig.remotionQualityPreset}
              onChange={(e) =>
                patchExportConfig({
                  qualityPreset: 'custom',
                  bitrateMode: 'remotion-preset',
                  remotionQualityPreset: e.target.value as RemotionQualityString,
                })
              }
              className="w-full rounded-md border border-zinc-800 bg-[#15151C] px-2 py-1 text-xs text-zinc-200"
            >
              <option value="medium">medium (Web Draft)</option>
              <option value="high">high (~2 Mbps)</option>
              <option value="very-high">very-high (Sharpest Preset)</option>
            </select>
          )}
        </div>

        {/* Scale Factor */}
        <div className="space-y-1">
          <label htmlFor="export-scale-select" className="block text-[11px] text-zinc-400 font-medium">
            Render Scale
          </label>
          <select
            id="export-scale-select"
            value={exportConfig.exportScale}
            onChange={(e) =>
              patchExportConfig({
                qualityPreset: 'custom',
                exportScale: Number(e.target.value) === 2 ? 2 : 1,
              })
            }
            className="w-full rounded-md border border-zinc-800 bg-[#15151C] px-2 py-1 text-xs text-zinc-200"
          >
            <option value={1}>1× Native</option>
            <option value={2} disabled={videoState.resolution === '4k'}>
              2× HiDPI Supersample {videoState.resolution === '4k' ? '(Max 4K)' : ''}
            </option>
          </select>
        </div>

        {/* Codec / Format */}
        <div className="space-y-1">
          <label htmlFor="export-codec-select" className="block text-[11px] text-zinc-400 font-medium">
            Container &amp; Codec
          </label>
          <select
            id="export-codec-select"
            value={videoState.format}
            onChange={(e) =>
              onUpdateVideoState((prev) => ({
                ...prev,
                format: e.target.value as VideoFormat,
              }))
            }
            className="w-full rounded-md border border-zinc-800 bg-[#15151C] px-2 py-1 text-xs text-zinc-200"
          >
            <option value="mp4">MP4 · H.264 (AVC)</option>
            <option value="webm">WebM · VP9</option>
          </select>
        </div>

        {/* Hardware Acceleration */}
        <div className="space-y-1">
          <label htmlFor="export-hw-select" className="block text-[11px] text-zinc-400 font-medium">
            Encoder Acceleration
          </label>
          <select
            id="export-hw-select"
            value={exportConfig.hardwareAcceleration}
            onChange={(e) =>
              patchExportConfig({
                hardwareAcceleration: e.target.value as HardwareAccelerationPreference,
              })
            }
            className="w-full rounded-md border border-zinc-800 bg-[#15151C] px-2 py-1 text-xs text-zinc-200"
          >
            <option value="no-preference">Auto (Balanced)</option>
            <option value="prefer-hardware">Prefer Hardware GPU</option>
            <option value="prefer-software">Prefer Software (Sharpest)</option>
          </select>
        </div>

        {/* Keyframe Interval & Audio Bitrate */}
        <div className="space-y-1">
          <label htmlFor="export-kf-select" className="block text-[11px] text-zinc-400 font-medium">
            Keyframe / Audio
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            <select
              id="export-kf-select"
              aria-label="Keyframe interval"
              value={exportConfig.keyframeIntervalSec}
              onChange={(e) =>
                patchExportConfig({ keyframeIntervalSec: Number(e.target.value) })
              }
              className="rounded-md border border-zinc-800 bg-[#15151C] px-1.5 py-1 text-[11px] font-mono text-zinc-200"
            >
              <option value={1}>KF 1s</option>
              <option value={2}>KF 2s</option>
              <option value={3}>KF 3s</option>
              <option value={5}>KF 5s</option>
            </select>
            <select
              aria-label="Audio bitrate"
              value={exportConfig.audioBitrateBps}
              onChange={(e) =>
                patchExportConfig({ audioBitrateBps: Number(e.target.value) })
              }
              className="rounded-md border border-zinc-800 bg-[#15151C] px-1.5 py-1 text-[11px] font-mono text-zinc-200"
            >
              <option value={128_000}>128k</option>
              <option value={192_000}>192k</option>
              <option value={256_000}>256k</option>
              <option value={320_000}>320k</option>
            </select>
          </div>
        </div>
      </div>

      {/* Live Warnings & Recommendations */}
      {assessment.warnings.length > 0 && (
        <div className="flex flex-wrap gap-2 pt-1">
          {assessment.warnings.map((w) => (
            <div
              key={w.id}
              className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-[11px] flex-1 min-w-[260px] ${
                w.severity === 'error'
                  ? 'border-red-500/40 bg-red-500/10 text-red-200'
                  : w.severity === 'warning'
                    ? 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                    : 'border-blue-500/30 bg-blue-500/10 text-blue-200'
              }`}
            >
              {w.severity === 'error' ? (
                <ShieldAlert className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
              ) : w.severity === 'warning' ? (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <Info className="w-3.5 h-3.5 text-blue-400 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <div className="min-w-0">
                <div className="font-semibold">{w.title}</div>
                <div className="text-zinc-300/90 mt-0.5 leading-snug">{w.detail}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
