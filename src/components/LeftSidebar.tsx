import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  AlertTriangle,
  AlignCenter,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  Image as ImageIcon,
  Layers,
  Laptop,
  Loader2,
  Maximize2,
  Monitor,
  Palette,
  RefreshCw,
  Smartphone,
  Tablet,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { resolveEffectiveCaptureMode } from '../lib/captureClient';
import { DEVICE_SPECS } from '../lib/deviceSpecs';
import { getAssetSegments, isAssetFullPage } from '../lib/screenshotExport';
import { BACKGROUND_PRESETS, TEMPLATES } from '../lib/templates';
import type {
  BackgroundConfig,
  CaptureMode,
  CaptureSettings,
  DeviceCaptureStatus,
  DeviceKind,
  DeviceTransform,
  ScreenshotAsset,
  TemplateDefinition,
} from '../types/mockup';

export type SidebarTab = 'website' | 'screenshots' | 'templates' | 'devices' | 'background';

interface LeftSidebarProps {
  activeTab: SidebarTab;
  onTabChange: (tab: SidebarTab) => void;
  urlInput: string;
  onUrlInputChange: (val: string) => void;
  captureSettings: CaptureSettings;
  onUpdateCaptureSettings: (next: CaptureSettings) => void;
  captureStatuses: Record<DeviceKind, DeviceCaptureStatus>;
  isCapturing: boolean;
  onCaptureAll: () => void;
  onRefreshDevice: (device: DeviceKind) => void;
  screenshots: Partial<Record<DeviceKind, ScreenshotAsset>>;
  onInspectScreenshot: (asset: ScreenshotAsset) => void;
  onUploadScreenshot: (device: DeviceKind, file: File) => void;
  onRemoveScreenshot: (device: DeviceKind) => void;
  onFocusDeviceCrop: (device: DeviceKind) => void;
  activeTemplateId: string;
  onSelectTemplate: (templateId: string) => void;
  devices: Record<DeviceKind, DeviceTransform>;
  selectedDeviceId: DeviceKind | null;
  onSelectDevice: (id: DeviceKind) => void;
  onToggleDeviceVisibility: (id: DeviceKind) => void;
  onCenterComposition: () => void;
  onResetTemplate: () => void;
  background: BackgroundConfig;
  onChangeBackground: (next: BackgroundConfig) => void;
}

const DEVICE_ORDER: DeviceKind[] = ['desktop', 'laptop', 'tablet', 'smartphone'];

const DEVICE_ICONS: Record<DeviceKind, typeof Monitor> = {
  desktop: Monitor,
  laptop: Laptop,
  tablet: Tablet,
  smartphone: Smartphone,
};

function TemplateMiniPreview({ template }: { template: TemplateDefinition }) {
  return (
    <svg viewBox="0 0 192 108" className="w-full h-16 rounded bg-zinc-950 border border-zinc-800/80">
      {(Object.values(template.devices) as DeviceTransform[])
        .filter((d) => d.visible)
        .sort((a, b) => a.zIndex - b.zIndex)
        .map((dev) => {
          const spec = DEVICE_SPECS[dev.id];
          const x = dev.x / 10;
          const y = dev.y / 10;
          const w = (spec.baseWidth * dev.scale) / 10;
          const h = (spec.baseHeight * dev.scale) / 10;
          return (
            <rect
              key={dev.id}
              x={x}
              y={y}
              width={w}
              height={h}
              rx={2}
              fill={dev.id === 'desktop' ? '#27272A' : dev.id === 'laptop' ? '#3F3F46' : '#52525B'}
              stroke="#71717A"
              strokeWidth="1"
            />
          );
        })}
    </svg>
  );
}

export function LeftSidebar({
  activeTab,
  onTabChange,
  urlInput,
  onUrlInputChange,
  captureSettings,
  onUpdateCaptureSettings,
  captureStatuses,
  isCapturing,
  onCaptureAll,
  onRefreshDevice,
  screenshots,
  onInspectScreenshot,
  onUploadScreenshot,
  onRemoveScreenshot,
  onFocusDeviceCrop,
  activeTemplateId,
  onSelectTemplate,
  devices,
  selectedDeviceId,
  onSelectDevice,
  onToggleDeviceVisibility,
  onCenterComposition,
  onResetTemplate,
  background,
  onChangeBackground,
}: LeftSidebarProps) {
  const [templateFilter, setTemplateFilter] = useState<'all' | 'multi' | 'single' | 'paired' | 'studio'>('all');
  const [dragOverDevice, setDragOverDevice] = useState<DeviceKind | null>(null);
  const [customMaxHeightSelected, setCustomMaxHeightSelected] = useState(false);
  const fileInputRefs = useRef<Partial<Record<DeviceKind, HTMLInputElement | null>>>({});

  const effectiveCaptureMode: CaptureMode = resolveEffectiveCaptureMode(captureSettings);
  const currentMaxSegHeight = Math.max(
    500,
    Math.min(4000, Math.round(captureSettings.maxSegmentHeight || 4000))
  );
  const isPresetMaxHeight =
    !customMaxHeightSelected &&
    (currentMaxSegHeight === 2000 || currentMaxSegHeight === 3000 || currentMaxSegHeight === 4000);

  const tabs: { id: SidebarTab; label: string; icon: typeof Globe }[] = [
    { id: 'website', label: 'Website', icon: Globe },
    { id: 'screenshots', label: 'Screens', icon: ImageIcon },
    { id: 'templates', label: 'Templates', icon: Layers },
    { id: 'devices', label: 'Devices', icon: Monitor },
    { id: 'background', label: 'Backdrop', icon: Palette },
  ];

  const handleFileDrop = (device: DeviceKind, e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOverDevice(null);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onUploadScreenshot(device, file);
    }
  };

  const handleFileSelect = (device: DeviceKind, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadScreenshot(device, file);
    }
    e.target.value = '';
  };

  const filteredTemplates =
    templateFilter === 'all'
      ? TEMPLATES
      : TEMPLATES.filter((t) => t.category === templateFilter);

  return (
    <aside className="w-full lg:w-[336px] shrink-0 border-b lg:border-b-0 lg:border-r border-zinc-800/90 bg-[#0D0D10] flex flex-col overflow-hidden max-h-[42vh] lg:max-h-none">
      {/* Segmented Studio Sidebar Navigation */}
      <div className="grid grid-cols-5 border-b border-zinc-800/90 bg-[#09090B]">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`py-2.5 px-1.5 flex flex-col items-center gap-1 text-[11px] font-medium transition-colors border-b-2 cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'border-blue-500 text-zinc-100 bg-zinc-900/50'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/30'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Panel Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {activeTab === 'website' && (
          <div className="space-y-5">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">Website Capture</h2>
              <p className="mt-1 text-xs text-zinc-400">
                Captures four independent responsive viewports using headless Chromium.
              </p>
            </div>

            <div className="space-y-2">
              <label htmlFor="sidebar-url-input" className="block text-xs font-medium text-zinc-300">
                Target URL
              </label>
              <input
                id="sidebar-url-input"
                type="text"
                value={urlInput}
                onChange={(e) => onUrlInputChange(e.target.value)}
                placeholder="https://example.com"
                className="w-full h-9 px-3 rounded-lg bg-zinc-950 border border-zinc-800 focus:border-blue-500 text-xs text-zinc-100 outline-none"
              />
              <button
                type="button"
                onClick={onCaptureAll}
                disabled={isCapturing}
                className="w-full h-9 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {isCapturing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    Capturing Viewports...
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    Capture All 4 Devices
                  </>
                )}
              </button>
            </div>

            {/* Per-Device Progress & Refresh */}
            <div className="space-y-2 border-t border-zinc-800/80 pt-4">
              <h3 className="text-xs font-semibold text-zinc-300">Viewport Capture Status</h3>
              <div className="divide-y divide-zinc-800/70 border border-zinc-800/80 rounded-lg bg-zinc-950/60">
                {DEVICE_ORDER.map((kind) => {
                  const Icon = DEVICE_ICONS[kind];
                  const st = captureStatuses[kind];
                  const vp = captureSettings.viewports[kind];
                  const shot = screenshots[kind];
                  const hasShot = Boolean(shot);
                  const isShotFullPage = shot ? isAssetFullPage(shot) : false;
                  const segCount = shot ? getAssetSegments(shot).length : 0;
                  const shotMode = shot?.resolvedCaptureMode || shot?.captureMode;
                  const shotStatusLabel =
                    shot?.source === 'uploaded'
                      ? 'Uploaded'
                      : isShotFullPage
                        ? shot?.truncated
                          ? 'Full Page (Truncated)'
                          : shotMode === 'fullPageFit4000'
                            ? 'Fit 4000'
                            : segCount > 1
                              ? `Split · ${segCount} parts`
                              : 'Full Page'
                        : 'Viewport';
                  return (
                    <div key={kind} className="p-2.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Icon className="w-4 h-4 text-zinc-400 shrink-0" aria-hidden="true" />
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-zinc-200 truncate">
                            {DEVICE_SPECS[kind].label}
                          </div>
                          <div className="text-[11px] font-mono text-zinc-500 tabular-nums truncate">
                            {shot ? `${shot.width}×${shot.height}` : `${vp.width}×${vp.height}`}
                            {st.status === 'failed' && st.error ? (
                              <span className="text-red-400 font-sans"> · Failed</span>
                            ) : st.status === 'capturing' ? (
                              <span className="text-blue-400 font-sans">
                                {' · '}
                                {st.progressText || 'Capturing...'}
                              </span>
                            ) : hasShot ? (
                              <span className="text-emerald-400 font-sans">
                                {' · '}
                                {shotStatusLabel}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {st.status === 'capturing' && (
                          <Loader2 className="w-3.5 h-3.5 text-blue-400 animate-spin" aria-hidden="true" />
                        )}
                        {st.status === 'completed' && !shot?.truncated && !shot?.fitWarning && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                        )}
                        {(shot?.truncated || shot?.fitWarning) && (
                          <span
                            title={
                              shot.truncationReason ||
                              shot.fitWarning ||
                              'Capture notice'
                            }
                          >
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                          </span>
                        )}
                        {st.status === 'failed' && (
                          <XCircle className="w-3.5 h-3.5 text-red-400" aria-hidden="true" />
                        )}
                        {shot && (
                          <button
                            type="button"
                            onClick={() => onInspectScreenshot(shot)}
                            aria-label={`Inspect ${DEVICE_SPECS[kind].label} full screenshot`}
                            title="Inspect full screenshot"
                            className="p-1.5 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 cursor-pointer"
                          >
                            <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onRefreshDevice(kind)}
                          disabled={isCapturing}
                          aria-label={`Refresh ${DEVICE_SPECS[kind].label} screenshot`}
                          title={`Refresh ${DEVICE_SPECS[kind].label}`}
                          className="p-1.5 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 disabled:opacity-40 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Configurable Capture Options */}
            <div className="space-y-3 border-t border-zinc-800/80 pt-4">
              <h3 className="text-xs font-semibold text-zinc-300">Capture Options</h3>

              <div className="space-y-1.5">
                <span className="block text-xs text-zinc-300">Capture Mode</span>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-zinc-950 border border-zinc-800">
                  {(
                    [
                      ['viewport', 'Viewport Only'],
                      ['fullPageSingle', 'Full Page (Single)'],
                      ['fullPageAutoSplit', 'Full Page (Auto Split)'],
                      ['fullPageFit4000', 'Full Page (Fit 4000)'],
                    ] as Array<[CaptureMode, string]>
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      disabled={isCapturing}
                      onClick={() =>
                        onUpdateCaptureSettings({
                          ...captureSettings,
                          captureMode: mode,
                          fullPage: mode !== 'viewport',
                        })
                      }
                      className={`py-1.5 px-2 rounded text-[11px] font-medium transition-colors cursor-pointer text-center ${
                        effectiveCaptureMode === mode
                          ? 'bg-zinc-800 text-white'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-zinc-500">
                  {effectiveCaptureMode === 'viewport'
                    ? 'Captures the visible above-the-fold browser viewport for each device.'
                    : effectiveCaptureMode === 'fullPageSingle'
                      ? 'Captures a single full-page image when within 4000px; automatically falls back to Auto Split for longer pages.'
                      : effectiveCaptureMode === 'fullPageAutoSplit'
                        ? 'Auto-scrolls and splits long pages into consecutive segments (max 4000×4000 px each) with zero missing content.'
                        : 'Scales the complete page proportionally into a single image within 4000×4000 px.'}
                </p>

                {effectiveCaptureMode === 'fullPageFit4000' && (
                  <div className="rounded-md border border-amber-900/60 bg-amber-950/30 p-2 text-[11px] text-amber-200 flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      Very long websites scaled down to fit within {currentMaxSegHeight}px may lose text legibility. Use Auto Split for full resolution.
                    </span>
                  </div>
                )}
              </div>

              {/* Pixel Density / Retina 2x Capture Mode */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-zinc-300">Capture Sharpness (DPR)</span>
                  <span className="text-[10px] font-mono text-zinc-500">
                    {(captureSettings.deviceScaleFactor ?? 1) === 2 ? 'Retina 2× (4K Ready)' : 'Standard 1×'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-zinc-950 border border-zinc-800">
                  {(
                    [
                      [1, '1× Standard'],
                      [2, '2× Retina HiDPI'],
                    ] as Array<[1 | 2, string]>
                  ).map(([dpr, label]) => {
                    const active = (captureSettings.deviceScaleFactor ?? 1) === dpr;
                    return (
                      <button
                        key={dpr}
                        type="button"
                        disabled={isCapturing}
                        onClick={() =>
                          onUpdateCaptureSettings({
                            ...captureSettings,
                            deviceScaleFactor: dpr,
                          })
                        }
                        className={`py-1.5 px-2 rounded text-[11px] font-medium transition-colors cursor-pointer text-center ${
                          active
                            ? 'bg-zinc-800 text-white'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-zinc-500">
                  {(captureSettings.deviceScaleFactor ?? 1) === 2
                    ? 'Captures crisp 2× Retina screenshots (3840px Desktop, 2880px Laptop, 1536px Tablet, 780px Mobile) while preserving CSS layouts and ≤4000px segment limits.'
                    : 'Standard pixel ratio for fast captures. Switch to 2× Retina for ultra-sharp 1080p/1440p/4K Remotion videos.'}
                </p>
              </div>

              {effectiveCaptureMode !== 'viewport' && (
                <div className="space-y-2">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-zinc-300">Max Image Height</span>
                      <span className="text-[10px] font-mono text-zinc-500">Cap: 4000px</span>
                    </div>
                    <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-zinc-950 border border-zinc-800">
                      {[2000, 3000, 4000].map((val) => {
                        const active = isPresetMaxHeight && currentMaxSegHeight === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            disabled={isCapturing}
                            onClick={() => {
                              setCustomMaxHeightSelected(false);
                              onUpdateCaptureSettings({
                                ...captureSettings,
                                maxSegmentHeight: val,
                              });
                            }}
                            className={`py-1 rounded text-[11px] font-mono tabular-nums cursor-pointer ${
                              active
                                ? 'bg-zinc-800 text-white'
                                : 'text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            {val}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        disabled={isCapturing}
                        onClick={() => setCustomMaxHeightSelected(true)}
                        className={`py-1 rounded text-[11px] font-medium cursor-pointer ${
                          !isPresetMaxHeight
                            ? 'bg-zinc-800 text-white'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        Custom
                      </button>
                    </div>
                    {!isPresetMaxHeight && (
                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <label htmlFor="capture-custom-segment-height" className="text-[11px] text-zinc-400">
                          Custom Segment Height (500–4000 px)
                        </label>
                        <input
                          id="capture-custom-segment-height"
                          type="number"
                          min={500}
                          max={4000}
                          step={100}
                          value={currentMaxSegHeight}
                          onChange={(e) =>
                            onUpdateCaptureSettings({
                              ...captureSettings,
                              maxSegmentHeight: Math.max(
                                500,
                                Math.min(4000, Number(e.target.value) || 4000)
                              ),
                            })
                          }
                          className="w-24 h-7 px-2 rounded bg-zinc-950 border border-zinc-800 text-[11px] font-mono text-zinc-200 tabular-nums"
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="capture-max-height" className="text-xs text-zinc-300">
                      Max Full-Page Height (px)
                    </label>
                    <input
                      id="capture-max-height"
                      type="number"
                      min={2000}
                      max={40000}
                      step={1000}
                      value={captureSettings.maxFullPageHeight || 24000}
                      onChange={(e) =>
                        onUpdateCaptureSettings({
                          ...captureSettings,
                          maxFullPageHeight: Math.max(
                            2000,
                            Math.min(40000, Number(e.target.value) || 24000)
                          ),
                        })
                      }
                      className="w-24 h-7 px-2 rounded bg-zinc-950 border border-zinc-800 text-[11px] font-mono text-zinc-200 tabular-nums"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-300">Render delay</span>
                  <span className="font-mono text-zinc-400 tabular-nums">{captureSettings.delayMs} ms</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={3000}
                  step={100}
                  value={captureSettings.delayMs}
                  onChange={(e) =>
                    onUpdateCaptureSettings({
                      ...captureSettings,
                      delayMs: Number(e.target.value),
                    })
                  }
                  className="w-full accent-blue-600 cursor-pointer"
                />
              </div>

              <div className="space-y-2 pt-1">
                <span className="block text-xs text-zinc-400">Viewport Dimensions (px)</span>
                {DEVICE_ORDER.map((kind) => {
                  const vp = captureSettings.viewports[kind];
                  return (
                    <div key={kind} className="grid grid-cols-[90px_1fr_1fr] items-center gap-1.5">
                      <span className="text-[11px] text-zinc-400 truncate">{DEVICE_SPECS[kind].label}</span>
                      <input
                        type="number"
                        min={280}
                        max={2560}
                        aria-label={`${DEVICE_SPECS[kind].label} viewport width`}
                        value={vp.width}
                        onChange={(e) =>
                          onUpdateCaptureSettings({
                            ...captureSettings,
                            viewports: {
                              ...captureSettings.viewports,
                              [kind]: { ...vp, width: Math.max(280, Number(e.target.value) || vp.width) },
                            },
                          })
                        }
                        className="h-7 px-2 rounded bg-zinc-950 border border-zinc-800 text-[11px] font-mono text-zinc-200 tabular-nums"
                      />
                      <input
                        type="number"
                        min={320}
                        max={2400}
                        aria-label={`${DEVICE_SPECS[kind].label} viewport height`}
                        value={vp.height}
                        onChange={(e) =>
                          onUpdateCaptureSettings({
                            ...captureSettings,
                            viewports: {
                              ...captureSettings.viewports,
                              [kind]: { ...vp, height: Math.max(320, Number(e.target.value) || vp.height) },
                            },
                          })
                        }
                        className="h-7 px-2 rounded bg-zinc-950 border border-zinc-800 text-[11px] font-mono text-zinc-200 tabular-nums"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'screenshots' && (
          <div className="space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">Manual Screenshot Uploads</h2>
              <p className="mt-1 text-xs text-zinc-400">
                Drop PNG, JPEG, or WebP screenshots directly into any device frame.
              </p>
            </div>

            {DEVICE_ORDER.map((kind) => {
              const Icon = DEVICE_ICONS[kind];
              const spec = DEVICE_SPECS[kind];
              const shot = screenshots[kind];
              const isOver = dragOverDevice === kind;

              return (
                <div
                  key={kind}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverDevice(kind);
                  }}
                  onDragLeave={() => setDragOverDevice(null)}
                  onDrop={(e) => handleFileDrop(kind, e)}
                  className={`rounded-lg border p-3 transition-colors ${
                    isOver
                      ? 'border-blue-500 bg-blue-950/20'
                      : 'border-zinc-800/90 bg-zinc-950/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Icon className="w-4 h-4 text-zinc-400 shrink-0" aria-hidden="true" />
                      <span className="text-xs font-semibold text-zinc-200 truncate">{spec.label}</span>
                      {shot && (
                        <span className="text-[10px] font-mono text-blue-400 shrink-0">
                          {shot.source === 'uploaded'
                            ? 'Upload'
                            : isAssetFullPage(shot)
                              ? getAssetSegments(shot).length > 1
                                ? `Split · ${getAssetSegments(shot).length} parts`
                                : shot.resolvedCaptureMode === 'fullPageFit4000'
                                  ? 'Fit 4000'
                                  : 'Full Page'
                              : 'Viewport'}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] font-mono text-zinc-500 tabular-nums shrink-0">
                      {shot ? `${shot.width}×${shot.height}` : `${spec.defaultViewport.width}×${spec.defaultViewport.height}`}
                    </span>
                  </div>

                  <input
                    ref={(el) => {
                      fileInputRefs.current[kind] = el;
                    }}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    aria-label={`Upload ${spec.label} screenshot`}
                    onChange={(e) => handleFileSelect(kind, e)}
                    className="hidden"
                  />

                  {shot ? (
                    <div className="space-y-2">
                      {/* Vertically scrollable continuous preview stacking all ordered segments with zero gaps */}
                      <div className="relative max-h-48 w-full rounded bg-zinc-900 overflow-y-auto border border-zinc-800">
                        <div className="flex flex-col gap-0 leading-none">
                          {getAssetSegments(shot).map((seg) => (
                            <img
                              key={seg.partNumber}
                              src={seg.dataUrl}
                              alt={`${spec.label} screenshot part ${seg.partNumber}`}
                              loading={seg.partNumber > 2 ? 'lazy' : 'eager'}
                              decoding="async"
                              className="w-full h-auto block align-top"
                            />
                          ))}
                        </div>
                      </div>
                      {shot.fallbackApplied && shot.fallbackReason && (
                        <div className="text-[11px] text-blue-300 leading-snug">
                          {shot.fallbackReason}
                        </div>
                      )}
                      {shot.fitWarning && (
                        <div className="text-[11px] text-amber-300 flex items-start gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                          <span>{shot.fitWarning}</span>
                        </div>
                      )}
                      {shot.truncated && shot.truncationReason && (
                        <div className="text-[11px] text-amber-300 flex items-start gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                          <span>{shot.truncationReason}</span>
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-1.5">
                        <button
                          type="button"
                          onClick={() => onInspectScreenshot(shot)}
                          className="h-7 px-2 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
                          title="Inspect complete uncropped screenshot"
                        >
                          <Maximize2 className="w-3 h-3" aria-hidden="true" />
                          View
                        </button>
                        <button
                          type="button"
                          onClick={() => fileInputRefs.current[kind]?.click()}
                          className="flex-1 h-7 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Upload className="w-3 h-3" aria-hidden="true" />
                          Replace
                        </button>
                        <button
                          type="button"
                          onClick={() => onFocusDeviceCrop(kind)}
                          className="flex-1 h-7 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-medium cursor-pointer"
                        >
                          Reposition
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveScreenshot(kind)}
                          aria-label={`Remove ${spec.label} screenshot`}
                          title="Remove screenshot"
                          className="h-7 w-7 rounded bg-zinc-900 hover:bg-red-950/60 border border-zinc-800 text-zinc-400 hover:text-red-300 inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => fileInputRefs.current[kind]?.click()}
                      className="w-full py-4 px-3 rounded border border-dashed border-zinc-700 hover:border-zinc-500 bg-zinc-900/40 hover:bg-zinc-900/80 text-center transition-colors cursor-pointer"
                    >
                      <Upload className="w-4 h-4 text-zinc-400 mx-auto mb-1" aria-hidden="true" />
                      <div className="text-xs font-medium text-zinc-300">Drop image or browse</div>
                      <div className="text-[11px] text-zinc-500 mt-0.5">PNG, JPEG, WebP</div>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {activeTab === 'templates' && (
          <div className="space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">Mockup Templates</h2>
              <p className="mt-1 text-xs text-zinc-400">
                15 compositions. Switching templates preserves all screenshots.
              </p>
            </div>

            <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-zinc-950 border border-zinc-800/80">
              {(['all', 'multi', 'single', 'paired', 'studio'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setTemplateFilter(cat)}
                  className={`flex-1 py-1 px-2 rounded text-[11px] font-medium capitalize transition-colors cursor-pointer ${
                    templateFilter === cat
                      ? 'bg-zinc-800 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="space-y-2.5">
              {filteredTemplates.map((tpl) => {
                const isSelected = activeTemplateId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => onSelectTemplate(tpl.id)}
                    className={`w-full text-left rounded-lg border p-2.5 transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-blue-500 bg-blue-950/25'
                        : 'border-zinc-800/80 bg-zinc-950/50 hover:border-zinc-700'
                    }`}
                  >
                    <TemplateMiniPreview template={tpl} />
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-zinc-100 truncate">{tpl.name}</span>
                      {isSelected && (
                        <span className="text-[11px] font-medium text-blue-400 shrink-0">Active</span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-zinc-400 line-clamp-2">{tpl.description}</p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === 'devices' && (
          <div className="space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">Devices & Visibility</h2>
              <p className="mt-1 text-xs text-zinc-400">
                Show, hide, select, or recenter devices on the studio canvas.
              </p>
            </div>

            <div className="divide-y divide-zinc-800/70 border border-zinc-800/90 rounded-lg bg-zinc-950/60">
              {DEVICE_ORDER.map((kind) => {
                const Icon = DEVICE_ICONS[kind];
                const dev = devices[kind];
                const isSelected = selectedDeviceId === kind;
                return (
                  <div
                    key={kind}
                    className={`p-2.5 flex items-center justify-between gap-2 ${
                      isSelected ? 'bg-blue-950/20' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectDevice(kind)}
                      className="flex-1 flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
                    >
                      <Icon className="w-4 h-4 text-zinc-400 shrink-0" aria-hidden="true" />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-zinc-100 truncate">
                          {DEVICE_SPECS[kind].label}
                        </div>
                        <div className="text-[11px] font-mono text-zinc-500 tabular-nums">
                          Layer {dev.zIndex} · {Math.round(dev.scale * 100)}%
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleDeviceVisibility(kind)}
                      aria-label={`${dev.visible ? 'Hide' : 'Show'} ${DEVICE_SPECS[kind].label}`}
                      className={`p-1.5 rounded border text-xs cursor-pointer ${
                        dev.visible
                          ? 'border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-500 hover:text-zinc-300'
                      }`}
                    >
                      {dev.visible ? (
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={onCenterComposition}
                className="h-9 px-3 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <AlignCenter className="w-3.5 h-3.5" aria-hidden="true" />
                Center All
              </button>
              <button
                type="button"
                onClick={onResetTemplate}
                className="h-9 px-3 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Reset Layout
              </button>
            </div>
          </div>
        )}

        {activeTab === 'background' && (
          <div className="space-y-5">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">Background Studio</h2>
              <p className="mt-1 text-xs text-zinc-400">
                Customize backdrop color, gradients, shadow depth, and canvas padding.
              </p>
            </div>

            {/* Presets */}
            <div className="space-y-2">
              <span className="block text-xs font-medium text-zinc-300">Studio Presets</span>
              <div className="grid grid-cols-2 gap-2">
                {BACKGROUND_PRESETS.map((preset) => {
                  const isActive = background.presetId === preset.id;
                  const swatchStyle =
                    preset.config.type === 'transparent'
                      ? {
                          backgroundImage:
                            'linear-gradient(45deg, #27272a 25%, transparent 25%), linear-gradient(-45deg, #27272a 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #27272a 75%), linear-gradient(-45deg, transparent 75%, #27272a 75%)',
                          backgroundSize: '10px 10px',
                          backgroundPosition: '0 0, 0 5px, 5px -5px, -5px 0',
                        }
                      : preset.config.type === 'solid'
                        ? { backgroundColor: preset.config.color }
                        : preset.config.type === 'linear-gradient'
                          ? {
                              backgroundImage: `linear-gradient(${preset.config.gradientAngle}deg, ${preset.config.gradientFrom}, ${preset.config.gradientTo})`,
                            }
                          : {
                              backgroundImage: `radial-gradient(circle at 50% 40%, ${preset.config.gradientFrom}, ${preset.config.gradientTo})`,
                            };
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        onChangeBackground({
                          ...preset.config,
                          shadowIntensity: background.shadowIntensity,
                          canvasPadding: background.canvasPadding,
                        })
                      }
                      className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                        isActive
                          ? 'border-blue-500 bg-blue-950/25'
                          : 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700'
                      }`}
                    >
                      <div className="h-7 w-full rounded border border-zinc-700/60 mb-1.5" style={swatchStyle} />
                      <div className="text-[11px] font-medium text-zinc-200 truncate">{preset.label}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Mode Selector */}
            <div className="space-y-2 border-t border-zinc-800/80 pt-4">
              <span className="block text-xs font-medium text-zinc-300">Fill Mode</span>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-zinc-950 border border-zinc-800">
                {(
                  [
                    ['solid', 'Solid'],
                    ['linear-gradient', 'Linear'],
                    ['radial-gradient', 'Radial'],
                    ['transparent', 'Transparent'],
                  ] as const
                ).map(([type, label]) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() =>
                      onChangeBackground({
                        ...background,
                        presetId: type === 'transparent' ? 'transparent' : 'custom',
                        type,
                        opacity: type === 'transparent' ? 0 : background.opacity === 0 ? 1 : background.opacity,
                      })
                    }
                    className={`py-1.5 rounded text-[11px] font-medium cursor-pointer ${
                      background.type === type
                        ? 'bg-zinc-800 text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Color Pickers */}
            {background.type === 'solid' && (
              <div className="space-y-2">
                <label htmlFor="bg-solid-color" className="block text-xs font-medium text-zinc-300">
                  Solid Color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="bg-solid-color"
                    type="color"
                    value={background.color}
                    onChange={(e) =>
                      onChangeBackground({
                        ...background,
                        presetId: 'custom',
                        color: e.target.value,
                      })
                    }
                    className="h-9 w-12 rounded border border-zinc-700 bg-transparent cursor-pointer"
                  />
                  <input
                    type="text"
                    aria-label="Solid background hex color"
                    value={background.color}
                    onChange={(e) =>
                      onChangeBackground({
                        ...background,
                        presetId: 'custom',
                        color: e.target.value,
                      })
                    }
                    className="flex-1 h-9 px-3 rounded-lg bg-zinc-950 border border-zinc-800 font-mono text-xs text-zinc-200"
                  />
                </div>
              </div>
            )}

            {(background.type === 'linear-gradient' || background.type === 'radial-gradient') && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="bg-grad-from" className="block text-[11px] text-zinc-400 mb-1">
                      Start Color
                    </label>
                    <input
                      id="bg-grad-from"
                      type="color"
                      value={background.gradientFrom}
                      onChange={(e) =>
                        onChangeBackground({
                          ...background,
                          presetId: 'custom',
                          gradientFrom: e.target.value,
                        })
                      }
                      className="h-8 w-full rounded border border-zinc-700 bg-transparent cursor-pointer"
                    />
                  </div>
                  <div>
                    <label htmlFor="bg-grad-to" className="block text-[11px] text-zinc-400 mb-1">
                      End Color
                    </label>
                    <input
                      id="bg-grad-to"
                      type="color"
                      value={background.gradientTo}
                      onChange={(e) =>
                        onChangeBackground({
                          ...background,
                          presetId: 'custom',
                          gradientTo: e.target.value,
                        })
                      }
                      className="h-8 w-full rounded border border-zinc-700 bg-transparent cursor-pointer"
                    />
                  </div>
                </div>

                {background.type === 'linear-gradient' && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-zinc-300">Gradient Angle</span>
                      <span className="font-mono text-zinc-400 tabular-nums">{background.gradientAngle}°</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      value={background.gradientAngle}
                      onChange={(e) =>
                        onChangeBackground({
                          ...background,
                          presetId: 'custom',
                          gradientAngle: Number(e.target.value),
                        })
                      }
                      className="w-full accent-blue-600 cursor-pointer"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Opacity, Shadows & Padding */}
            <div className="space-y-3 border-t border-zinc-800/80 pt-4">
              {background.type !== 'transparent' && (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-zinc-300">Background Opacity</span>
                    <span className="font-mono text-zinc-400 tabular-nums">
                      {Math.round(background.opacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(background.opacity * 100)}
                    onChange={(e) =>
                      onChangeBackground({
                        ...background,
                        opacity: Number(e.target.value) / 100,
                      })
                    }
                    className="w-full accent-blue-600 cursor-pointer"
                  />
                </div>
              )}

              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-zinc-300">Shadow Intensity</span>
                  <span className="font-mono text-zinc-400 tabular-nums">
                    {Math.round(background.shadowIntensity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(background.shadowIntensity * 100)}
                  onChange={(e) =>
                    onChangeBackground({
                      ...background,
                      shadowIntensity: Number(e.target.value) / 100,
                    })
                  }
                  className="w-full accent-blue-600 cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-zinc-300">Export Padding</span>
                  <span className="font-mono text-zinc-400 tabular-nums">
                    {Math.round(background.canvasPadding * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={18}
                  value={Math.round(background.canvasPadding * 100)}
                  onChange={(e) =>
                    onChangeBackground({
                      ...background,
                      canvasPadding: Number(e.target.value) / 100,
                    })
                  }
                  className="w-full accent-blue-600 cursor-pointer"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
