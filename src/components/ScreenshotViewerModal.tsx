import { useEffect, useState } from 'react';
import { AlertTriangle, Info, Layers, X } from 'lucide-react';
import { DEVICE_SPECS } from '../lib/deviceSpecs';
import { getAssetSegments, isAssetFullPage } from '../lib/screenshotExport';
import type { ScreenshotAsset } from '../types/mockup';

interface ScreenshotViewerModalProps {
  asset: ScreenshotAsset | null;
  onClose: () => void;
}

function getCaptureModeLabel(asset: ScreenshotAsset): string {
  if (asset.source === 'uploaded') return 'Uploaded Image';
  const mode = asset.resolvedCaptureMode || asset.captureMode;
  if (mode === 'fullPageAutoSplit') return 'Full Page (Auto Split)';
  if (mode === 'fullPageFit4000') return 'Full Page (Fit 4000)';
  if (mode === 'fullPageSingle') return 'Full Page (Single)';
  if (mode === 'fullPage' || asset.isFullPage) return 'Full Page';
  return 'Viewport Only';
}

export function ScreenshotViewerModal({ asset, onClose }: ScreenshotViewerModalProps) {
  // 'all' = continuous seamless vertical stack; number = 1-based individual segment partNumber
  const [selectedPart, setSelectedPart] = useState<'all' | number>('all');

  useEffect(() => {
    setSelectedPart('all');
  }, [asset?.device, asset?.capturedAt]);

  useEffect(() => {
    if (!asset) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [asset, onClose]);

  if (!asset) return null;

  const segments = getAssetSegments(asset);
  const deviceLabel = DEVICE_SPECS[asset.device].label;
  const isFullPage = isAssetFullPage(asset);
  const modeLabel = getCaptureModeLabel(asset);
  const capturedDate = asset.capturedAt
    ? new Date(asset.capturedAt).toLocaleString()
    : 'Unknown';

  const activeSegment =
    selectedPart === 'all'
      ? null
      : segments.find((s) => s.partNumber === selectedPart) || segments[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="screenshot-viewer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-5xl max-h-[92vh] rounded-xl border border-zinc-800 bg-[#111114] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-zinc-800 flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2
                id="screenshot-viewer-title"
                className="text-sm font-semibold text-zinc-100 truncate"
              >
                {deviceLabel} Screenshot Preview
              </h2>
              <span className="text-[11px] font-mono text-blue-400">{modeLabel}</span>
              <span className="text-[11px] font-mono tabular-nums text-zinc-400">
                {asset.width} × {asset.height} px
              </span>
              {segments.length > 1 && (
                <span className="text-[11px] font-mono tabular-nums text-zinc-300 inline-flex items-center gap-1">
                  <Layers className="w-3 h-3 text-blue-400" aria-hidden="true" />
                  {segments.length} segments (max {asset.maxSegmentHeight || 4000}px)
                </span>
              )}
            </div>
            {asset.websiteUrl && (
              <p className="text-xs text-zinc-400 font-mono truncate mt-0.5">
                {asset.websiteUrl}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close full screenshot preview"
            className="h-8 w-8 rounded-lg hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Metadata bar */}
        <div className="px-5 py-2 border-b border-zinc-800/80 bg-[#0D0D10] flex flex-wrap items-center justify-between gap-x-5 gap-y-1 text-[11px] text-zinc-400 shrink-0">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {asset.viewport && (
              <span>
                Viewport:{' '}
                <strong className="font-mono font-medium text-zinc-200 tabular-nums">
                  {asset.viewport.width}×{asset.viewport.height}
                </strong>
              </span>
            )}
            <span>
              Total Output:{' '}
              <strong className="font-mono font-medium text-zinc-200 tabular-nums">
                {asset.width}×{asset.height} px
              </strong>
            </span>
            {asset.documentHeight && isFullPage && (
              <span>
                Document Height:{' '}
                <strong className="font-mono font-medium text-zinc-200 tabular-nums">
                  {asset.documentHeight} px
                </strong>
              </span>
            )}
            <span>
              Status:{' '}
              <strong
                className={`font-medium ${asset.truncated ? 'text-amber-400' : 'text-emerald-400'}`}
              >
                {asset.truncated ? 'Captured (Truncated)' : 'Complete'}
              </strong>
            </span>
          </div>
          <span className="font-mono tabular-nums text-zinc-500">{capturedDate}</span>
        </div>

        {/* Segment View Selector when multi-segment */}
        {segments.length > 1 && (
          <div className="px-5 py-2 border-b border-zinc-800/80 bg-[#0B0B0E] flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => setSelectedPart('all')}
                className={`px-2.5 py-1 rounded-md border text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  selectedPart === 'all'
                    ? 'border-blue-500 bg-blue-950/35 text-zinc-100'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Continuous ({segments.length} Parts)
              </button>
              {segments.map((seg) => {
                const isActive = selectedPart === seg.partNumber;
                const label = `Part ${String(seg.partNumber).padStart(2, '0')}`;
                return (
                  <button
                    key={seg.partNumber}
                    type="button"
                    onClick={() => setSelectedPart(seg.partNumber)}
                    className={`px-2.5 py-1 rounded-md border text-[11px] font-mono tabular-nums whitespace-nowrap cursor-pointer transition-colors ${
                      isActive
                        ? 'border-blue-500 bg-blue-950/35 text-zinc-100'
                        : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {label} ({seg.width}×{seg.height})
                  </button>
                );
              })}
            </div>
            {activeSegment && (
              <span className="text-[11px] font-mono text-zinc-400 tabular-nums shrink-0">
                Y: {activeSegment.offsetY}–{activeSegment.offsetY + activeSegment.height} px
              </span>
            )}
          </div>
        )}

        {/* Transparent notices for fallback / fit / truncation */}
        {asset.fallbackApplied && asset.fallbackReason && (
          <div className="px-5 py-2 border-b border-blue-900/50 bg-blue-950/30 text-xs text-blue-200 flex items-center gap-2 shrink-0">
            <Info className="w-4 h-4 text-blue-400 shrink-0" aria-hidden="true" />
            <span>{asset.fallbackReason}</span>
          </div>
        )}

        {asset.fitWarning && (
          <div className="px-5 py-2 border-b border-amber-900/50 bg-amber-950/30 text-xs text-amber-200 flex items-center gap-2 shrink-0">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
            <span>{asset.fitWarning}</span>
          </div>
        )}

        {asset.truncated && asset.truncationReason && (
          <div className="px-5 py-2 border-b border-amber-900/50 bg-amber-950/30 text-xs text-amber-200 flex items-center gap-2 shrink-0">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
            <span>{asset.truncationReason}</span>
          </div>
        )}

        {/* Vertically scrollable fit-to-width canvas — stacks segments seamlessly with zero gaps */}
        <div
          className="flex-1 overflow-y-auto bg-[#09090B] p-5"
          data-testid="screenshot-viewer-scroll"
        >
          <div className="mx-auto max-w-4xl rounded-md border border-zinc-800 bg-white overflow-hidden shadow-lg">
            {selectedPart === 'all' ? (
              <div className="flex flex-col gap-0 leading-none">
                {segments.map((seg) => (
                  <img
                    key={seg.partNumber}
                    src={seg.dataUrl}
                    alt={`${deviceLabel} ${modeLabel} segment ${seg.partNumber} of ${seg.totalParts}`}
                    loading={seg.partNumber > 2 ? 'lazy' : 'eager'}
                    decoding="async"
                    className="w-full h-auto block select-none align-top"
                  />
                ))}
              </div>
            ) : activeSegment ? (
              <img
                src={activeSegment.dataUrl}
                alt={`${deviceLabel} ${modeLabel} part ${activeSegment.partNumber} of ${activeSegment.totalParts}`}
                decoding="async"
                className="w-full h-auto block select-none"
              />
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
