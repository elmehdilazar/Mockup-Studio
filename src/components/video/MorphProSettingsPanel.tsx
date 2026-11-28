import { useState } from 'react';
import {
  Clock,
  Layers,
  Monitor,
  Palette,
  RotateCcw,
  Sliders,
  Sparkles,
  Type,
} from 'lucide-react';
import type { DeviceKind } from '../../types/mockup';
import {
  DEFAULT_MORPH_PRO_CONFIG,
  type MorphProBackdropMode,
  type MorphProConfig,
  type MorphProDurationPreset,
  type TypographyStyleId,
  type VideoProjectState,
} from '../../types/video';
import { computeMorphProTimeline } from '../../remotion/morphPro/math';

interface MorphProSettingsPanelProps {
  videoState: VideoProjectState;
  onUpdateVideoState: (updater: (prev: VideoProjectState) => VideoProjectState) => void;
  onSelectDurationPreset: (durationSec: MorphProDurationPreset) => void;
}

const DURATION_OPTIONS: Array<{
  value: MorphProDurationPreset;
  label: string;
  sublabel: string;
}> = [
  { value: 15, label: '15s', sublabel: 'Short Social' },
  { value: 30, label: '30s', sublabel: 'Standard Reel' },
  { value: 45.1, label: '45.1s', sublabel: 'Original Storyboard' },
  { value: 60, label: '60s', sublabel: 'Extended Showcase' },
];

const DEVICE_OPTIONS: Array<{ id: DeviceKind; label: string }> = [
  { id: 'desktop', label: 'Desktop' },
  { id: 'laptop', label: 'Laptop' },
  { id: 'tablet', label: 'Tablet' },
  { id: 'smartphone', label: 'Mobile' },
];

type SettingsSectionTab = 'visual' | 'animation' | 'content';

export function MorphProSettingsPanel({
  videoState,
  onUpdateVideoState,
  onSelectDurationPreset,
}: MorphProSettingsPanelProps) {
  const [activeTab, setActiveTab] = useState<SettingsSectionTab>('visual');

  const cfg: MorphProConfig = {
    ...DEFAULT_MORPH_PRO_CONFIG,
    ...(videoState.morphProConfig || {}),
  };

  const patchConfig = (patch: Partial<MorphProConfig>) => {
    onUpdateVideoState((prev) => ({
      ...prev,
      morphProConfig: {
        ...DEFAULT_MORPH_PRO_CONFIG,
        ...(prev.morphProConfig || {}),
        ...patch,
      },
    }));
  };

  const toggleDevice = (device: DeviceKind) => {
    const current: DeviceKind[] =
      cfg.enabledDevices.length > 0
        ? cfg.enabledDevices
        : ['desktop', 'laptop', 'tablet', 'smartphone'];
    const exists = current.includes(device);
    if (exists && current.length <= 1) return; // Always keep at least one device enabled
    const next: DeviceKind[] = exists
      ? current.filter((d) => d !== device)
      : (['desktop', 'laptop', 'tablet', 'smartphone'] as DeviceKind[]).filter(
          (d) => current.includes(d) || d === device
        );
    patchConfig({ enabledDevices: next });
  };

  const timelinePreview = computeMorphProTimeline(videoState.targetDurationSec || cfg.durationPreset, {
    introDurationScale: cfg.introDurationScale,
    finaleDurationScale: cfg.finaleDurationScale,
    transitionOverlapSec: cfg.transitionOverlapSec,
  });

  return (
    <div className="shrink-0 border-b border-zinc-800/90 bg-[#0C0D12] px-4 sm:px-5 py-3.5 space-y-3 text-xs">
      {/* Header Row: Title + Section Tabs + Duration Mode Selector + Reset */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 text-zinc-100 font-semibold">
            <Sparkles className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
            Cinematic Responsive Morph — Pro
          </div>

          {/* Sub-tabs: Visual / Animation / Content */}
          <div className="inline-flex rounded-lg border border-zinc-800 bg-[#14151B] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setActiveTab('visual')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                activeTab === 'visual' ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Palette className="w-3 h-3" aria-hidden="true" />
              Visual
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('animation')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                activeTab === 'animation' ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Sliders className="w-3 h-3" aria-hidden="true" />
              Animation
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('content')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                activeTab === 'content' ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Type className="w-3 h-3" aria-hidden="true" />
              Content
            </button>
          </div>
        </div>

        {/* Duration Presets (15s / 30s / 45.1s / 60s) + Reset */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 text-zinc-400 text-[11px]">
            <Clock className="w-3 h-3 text-sky-400" aria-hidden="true" />
            <span>Duration:</span>
          </div>
          <div className="inline-flex rounded-lg border border-zinc-800 bg-[#14151B] p-0.5">
            {DURATION_OPTIONS.map((opt) => {
              const active = Math.abs((videoState.targetDurationSec || 45.1) - opt.value) < 0.15;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    patchConfig({ durationPreset: opt.value });
                    onSelectDurationPreset(opt.value);
                  }}
                  title={opt.sublabel}
                  className={`px-2 py-1 rounded-md font-mono text-[11px] tabular-nums transition-colors cursor-pointer ${
                    active
                      ? 'bg-sky-600 text-white font-semibold'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => {
              patchConfig({ ...DEFAULT_MORPH_PRO_CONFIG });
              onSelectDurationPreset(45.1);
            }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-zinc-800 bg-[#15161D] hover:border-zinc-700 text-zinc-400 hover:text-zinc-100 text-[11px] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            Reset Defaults
          </button>
        </div>
      </div>

      {/* Section Body */}
      {activeTab === 'visual' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 pt-2 border-t border-zinc-800/70">
          {/* Backdrop Mode */}
          <div className="space-y-1">
            <label htmlFor="morph-backdrop-select" className="block text-[11px] text-zinc-400 font-medium">
              Backdrop Theme
            </label>
            <select
              id="morph-backdrop-select"
              value={cfg.backdropMode}
              onChange={(e) => patchConfig({ backdropMode: e.target.value as MorphProBackdropMode })}
              className="w-full rounded-md border border-zinc-800 bg-[#15161D] px-2 py-1 text-xs text-zinc-100"
            >
              <option value="brand-gradient">Brand Gradient (Default)</option>
              <option value="dark-studio">Dark Studio Obsidian</option>
              <option value="light-studio">Light Editorial Studio</option>
            </select>
          </div>

          {/* Brand Color Auto vs Custom */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-zinc-400 font-medium">Accent Color</span>
              <label className="inline-flex items-center gap-1 text-[10px] text-zinc-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.useAutoBrandColors}
                  onChange={(e) => patchConfig({ useAutoBrandColors: e.target.checked })}
                  className="accent-sky-500"
                />
                Auto Brand
              </label>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="color"
                aria-label="Custom accent color"
                disabled={cfg.useAutoBrandColors}
                value={cfg.customAccentColor}
                onChange={(e) => patchConfig({ customAccentColor: e.target.value })}
                className="h-7 w-9 rounded border border-zinc-700 bg-transparent cursor-pointer disabled:opacity-40"
              />
              <input
                type="text"
                aria-label="Custom accent hex"
                disabled={cfg.useAutoBrandColors}
                value={cfg.customAccentColor}
                onChange={(e) => patchConfig({ customAccentColor: e.target.value })}
                className="flex-1 min-w-0 rounded-md border border-zinc-800 bg-[#15161D] px-2 py-1 font-mono text-[11px] text-zinc-200 disabled:opacity-40"
              />
            </div>
          </div>

          {/* Typography Style */}
          <div className="space-y-1">
            <label htmlFor="morph-type-select" className="block text-[11px] text-zinc-400 font-medium">
              Typography Style
            </label>
            <select
              id="morph-type-select"
              value={cfg.typographyStyle}
              onChange={(e) => patchConfig({ typographyStyle: e.target.value as TypographyStyleId })}
              className="w-full rounded-md border border-zinc-800 bg-[#15161D] px-2 py-1 text-xs text-zinc-100"
            >
              <option value="auto">Auto (Website Brand)</option>
              <option value="swiss-grotesk">Swiss Grotesk</option>
              <option value="editorial-serif">Editorial Serif</option>
              <option value="bold-display">Bold Display</option>
              <option value="tech-mono">Technical Mono</option>
            </select>
          </div>

          {/* Particle Intensity */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <label htmlFor="morph-particles" className="text-zinc-400 font-medium">
                Floating Particles
              </label>
              <span className="font-mono text-zinc-300 tabular-nums">
                {Math.round(cfg.particleIntensity * 100)}%
              </span>
            </div>
            <input
              id="morph-particles"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={cfg.particleIntensity}
              onChange={(e) => patchConfig({ particleIntensity: Number(e.target.value) })}
              className="w-full accent-sky-500 cursor-pointer"
            />
          </div>

          {/* Radial Glow Intensity */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <label htmlFor="morph-glow" className="text-zinc-400 font-medium">
                Radial Lighting
              </label>
              <span className="font-mono text-zinc-300 tabular-nums">
                {Math.round(cfg.glowIntensity * 100)}%
              </span>
            </div>
            <input
              id="morph-glow"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={cfg.glowIntensity}
              onChange={(e) => patchConfig({ glowIntensity: Number(e.target.value) })}
              className="w-full accent-sky-500 cursor-pointer"
            />
          </div>

          {/* Grid Visibility & Scan-Line Color */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-zinc-400 font-medium">Grid &amp; Scan-Line</span>
              <label className="inline-flex items-center gap-1 text-[10px] text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.showGrid}
                  onChange={(e) => patchConfig({ showGrid: e.target.checked })}
                  className="accent-sky-500"
                />
                Grid
              </label>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="color"
                aria-label="Scan-line beam color"
                value={cfg.scanLineColor || cfg.customAccentColor}
                onChange={(e) => patchConfig({ scanLineColor: e.target.value })}
                className="h-7 w-9 rounded border border-zinc-700 bg-transparent cursor-pointer"
              />
              <button
                type="button"
                onClick={() => patchConfig({ scanLineColor: '' })}
                className="flex-1 rounded-md border border-zinc-800 bg-[#15161D] px-2 py-1 text-[10px] text-zinc-300 hover:text-white cursor-pointer"
              >
                {cfg.scanLineColor ? 'Reset Beam Auto' : 'Beam: Brand Auto'}
              </button>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'animation' && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-2 border-t border-zinc-800/70">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <label htmlFor="morph-motion" className="text-zinc-400">Motion Intensity</label>
              <span className="font-mono text-zinc-300 tabular-nums">{cfg.motionIntensity.toFixed(2)}×</span>
            </div>
            <input
              id="morph-motion"
              type="range"
              min={0.5}
              max={1.5}
              step={0.05}
              value={cfg.motionIntensity}
              onChange={(e) => patchConfig({ motionIntensity: Number(e.target.value) })}
              className="w-full accent-sky-500 cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <label htmlFor="morph-camera" className="text-zinc-400">Camera Dolly</label>
              <span className="font-mono text-zinc-300 tabular-nums">{cfg.cameraMovement.toFixed(2)}×</span>
            </div>
            <input
              id="morph-camera"
              type="range"
              min={0}
              max={1.5}
              step={0.05}
              value={cfg.cameraMovement}
              onChange={(e) => patchConfig({ cameraMovement: Number(e.target.value) })}
              className="w-full accent-sky-500 cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <label htmlFor="morph-parallax" className="text-zinc-400">Parallax Depth</label>
              <span className="font-mono text-zinc-300 tabular-nums">{cfg.parallaxIntensity.toFixed(2)}×</span>
            </div>
            <input
              id="morph-parallax"
              type="range"
              min={0}
              max={1.5}
              step={0.05}
              value={cfg.parallaxIntensity}
              onChange={(e) => patchConfig({ parallaxIntensity: Number(e.target.value) })}
              className="w-full accent-sky-500 cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <label htmlFor="morph-speed" className="text-zinc-400">Morph Speed</label>
              <span className="font-mono text-zinc-300 tabular-nums">{cfg.deviceMorphSpeed.toFixed(2)}×</span>
            </div>
            <input
              id="morph-speed"
              type="range"
              min={0.6}
              max={1.6}
              step={0.05}
              value={cfg.deviceMorphSpeed}
              onChange={(e) => patchConfig({ deviceMorphSpeed: Number(e.target.value) })}
              className="w-full accent-sky-500 cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <label htmlFor="morph-scroll" className="text-zinc-400">Scroll &amp; Pauses</label>
              <span className="font-mono text-zinc-300 tabular-nums">
                {cfg.scrollSpeed.toFixed(1)}× · {Math.round(cfg.sectionPauseWeight * 100)}%
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                id="morph-scroll"
                aria-label="Scroll speed"
                type="range"
                min={0.6}
                max={1.5}
                step={0.05}
                value={cfg.scrollSpeed}
                onChange={(e) => patchConfig({ scrollSpeed: Number(e.target.value) })}
                className="w-1/2 accent-sky-500 cursor-pointer"
              />
              <input
                aria-label="Section pause duration weight"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={cfg.sectionPauseWeight}
                onChange={(e) => patchConfig({ sectionPauseWeight: Number(e.target.value) })}
                className="w-1/2 accent-sky-500 cursor-pointer"
              />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <label htmlFor="morph-overlap" className="text-zinc-400">Overlap / Intro / End</label>
              <span className="font-mono text-zinc-300 tabular-nums">{cfg.transitionOverlapSec.toFixed(2)}s</span>
            </div>
            <div className="flex items-center gap-1">
              <input
                id="morph-overlap"
                aria-label="Transition overlap seconds"
                type="range"
                min={0.25}
                max={0.8}
                step={0.05}
                value={cfg.transitionOverlapSec}
                onChange={(e) => patchConfig({ transitionOverlapSec: Number(e.target.value) })}
                className="w-1/3 accent-sky-500 cursor-pointer"
              />
              <input
                aria-label="Intro duration scale"
                type="range"
                min={0.7}
                max={1.4}
                step={0.05}
                value={cfg.introDurationScale}
                onChange={(e) => patchConfig({ introDurationScale: Number(e.target.value) })}
                className="w-1/3 accent-sky-500 cursor-pointer"
              />
              <input
                aria-label="Finale duration scale"
                type="range"
                min={0.7}
                max={1.4}
                step={0.05}
                value={cfg.finaleDurationScale}
                onChange={(e) => patchConfig({ finaleDurationScale: Number(e.target.value) })}
                className="w-1/3 accent-sky-500 cursor-pointer"
              />
            </div>
          </div>
        </div>
      )}

      {activeTab === 'content' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-2 border-t border-zinc-800/70">
          <div className="space-y-1">
            <label htmlFor="morph-brand-name" className="block text-[11px] text-zinc-400 font-medium">
              Brand Name Override
            </label>
            <input
              id="morph-brand-name"
              type="text"
              value={cfg.brandNameOverride}
              onChange={(e) => patchConfig({ brandNameOverride: e.target.value })}
              placeholder={videoState.analysis?.siteName || 'Auto from website'}
              className="w-full rounded-md border border-zinc-800 bg-[#15161D] px-2.5 py-1 text-xs text-zinc-100 placeholder:text-zinc-500"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="morph-tagline" className="block text-[11px] text-zinc-400 font-medium">
              Tagline Override
            </label>
            <input
              id="morph-tagline"
              type="text"
              value={cfg.taglineOverride}
              onChange={(e) => patchConfig({ taglineOverride: e.target.value })}
              placeholder={videoState.analysis?.tagline || 'Auto from website'}
              className="w-full rounded-md border border-zinc-800 bg-[#15161D] px-2.5 py-1 text-xs text-zinc-100 placeholder:text-zinc-500"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="morph-supporting" className="block text-[11px] text-zinc-400 font-medium">
              Finale Supporting Copy
            </label>
            <input
              id="morph-supporting"
              type="text"
              value={cfg.supportingTextOverride}
              onChange={(e) => patchConfig({ supportingTextOverride: e.target.value })}
              placeholder="Auto localized summary"
              className="w-full rounded-md border border-zinc-800 bg-[#15161D] px-2.5 py-1 text-xs text-zinc-100 placeholder:text-zinc-500"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="morph-intro-panels" className="block text-[11px] text-zinc-400 font-medium">
              Intro Visual Panels
            </label>
            <div className="flex items-center gap-2">
              <select
                id="morph-intro-panels"
                value={cfg.introPanelStyle}
                onChange={(e) =>
                  patchConfig({ introPanelStyle: e.target.value as 'three-crops' | 'hero-focus' })
                }
                className="flex-1 rounded-md border border-zinc-800 bg-[#15161D] px-2 py-1 text-xs text-zinc-100"
              >
                <option value="three-crops">3 Real Crops</option>
                <option value="hero-focus">Hero Focus</option>
              </select>
              <label className="inline-flex items-center gap-1 text-[11px] text-zinc-300 cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={cfg.showSectionDescriptions}
                  onChange={(e) => patchConfig({ showSectionDescriptions: e.target.checked })}
                  className="accent-sky-500"
                />
                Captions
              </label>
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center gap-1 text-[11px] text-zinc-400 font-medium">
              <Monitor className="w-3 h-3 text-sky-400" aria-hidden="true" />
              Included Devices
            </div>
            <div className="flex items-center gap-1">
              {DEVICE_OPTIONS.map((dev) => {
                const enabled = cfg.enabledDevices.includes(dev.id);
                return (
                  <button
                    key={dev.id}
                    type="button"
                    onClick={() => toggleDevice(dev.id)}
                    className={`flex-1 px-1.5 py-1 rounded text-[10px] font-medium border transition-colors cursor-pointer ${
                      enabled
                        ? 'border-sky-500/60 bg-sky-500/15 text-sky-200'
                        : 'border-zinc-800 bg-[#14151B] text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    {dev.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Calibrated 6-Scene Storyboard Timing Strip */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-2 border-t border-zinc-800/70 text-[10px] font-mono text-zinc-500 tabular-nums">
        <span className="inline-flex items-center gap-1 text-zinc-400">
          <Layers className="w-3 h-3 text-sky-400" aria-hidden="true" />
          6-Scene Timing:
        </span>
        <span>01 Intro {timelinePreview.scenes.intro.startSec.toFixed(1)}–{timelinePreview.scenes.intro.endSec.toFixed(1)}s</span>
        <span>·</span>
        <span>02 Desktop {timelinePreview.scenes.desktop.startSec.toFixed(1)}–{timelinePreview.scenes.desktop.endSec.toFixed(1)}s</span>
        <span>·</span>
        <span>03 Laptop {timelinePreview.scenes.laptop.startSec.toFixed(1)}–{timelinePreview.scenes.laptop.endSec.toFixed(1)}s</span>
        <span>·</span>
        <span>04 Tablet {timelinePreview.scenes.tablet.startSec.toFixed(1)}–{timelinePreview.scenes.tablet.endSec.toFixed(1)}s</span>
        <span>·</span>
        <span>05 Mobile {timelinePreview.scenes.mobile.startSec.toFixed(1)}–{timelinePreview.scenes.mobile.endSec.toFixed(1)}s</span>
        <span>·</span>
        <span>06 Finale {timelinePreview.scenes.finale.startSec.toFixed(1)}–{timelinePreview.scenes.finale.endSec.toFixed(1)}s ({timelinePreview.fadeOutDurationSec.toFixed(1)}s fade)</span>
      </div>
    </div>
  );
}
