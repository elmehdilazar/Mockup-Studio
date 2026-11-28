import { useMemo, useState, useEffect } from 'react';
import { ChevronLeft, ChevronRight, FileText } from 'lucide-react';
import {
  EXPORT_DEVICE_LABELS,
  getAssetSegments,
  planPdfPagesForAsset,
  type PdfDevicePagePlan,
  type PdfSlicePlan,
} from '../lib/screenshotExport';
import type {
  DeviceKind,
  PdfExportOptions,
  ScreenshotAsset,
  ScreenshotSegment,
} from '../types/mockup';

interface PdfPreviewPaneProps {
  websiteTitle: string;
  filename: string;
  selectedDevices: DeviceKind[];
  screenshots: Partial<Record<DeviceKind, ScreenshotAsset>>;
  options: PdfExportOptions;
}

interface PreviewPageItem {
  globalPageNumber: number;
  device: DeviceKind;
  asset: ScreenshotAsset;
  segment: ScreenshotSegment;
  plan: PdfDevicePagePlan;
  slice: PdfSlicePlan;
}

export function PdfPreviewPane({
  websiteTitle,
  filename,
  selectedDevices,
  screenshots,
  options,
}: PdfPreviewPaneProps) {
  const [activeIndex, setActiveIndex] = useState(0);

  const pages = useMemo<PreviewPageItem[]>(() => {
    const items: PreviewPageItem[] = [];
    let pageCounter = 0;

    for (const device of selectedDevices) {
      const asset = screenshots[device];
      if (!asset?.dataUrl) continue;

      const allSegments = getAssetSegments(asset);
      const activeSegments =
        options.includeAllSections === false && allSegments.length > 0
          ? [allSegments[0]]
          : allSegments;

      const plan = planPdfPagesForAsset({
        asset,
        pagePreset: options.pagePreset,
        customWidthMm: options.customWidthMm,
        customHeightMm: options.customHeightMm,
        includeLabels: options.includeLabels,
        splitLongScreenshots: options.splitLongScreenshots,
        includeAllSections: options.includeAllSections,
      });

      for (const slice of plan.slices) {
        const segment = activeSegments[slice.segmentIndex ?? 0] || activeSegments[0];
        if (!segment) continue;
        pageCounter += 1;
        items.push({
          globalPageNumber: pageCounter,
          device,
          asset,
          segment,
          plan,
          slice,
        });
      }
    }

    return items;
  }, [selectedDevices, screenshots, options]);

  useEffect(() => {
    if (activeIndex >= pages.length) {
      setActiveIndex(Math.max(0, pages.length - 1));
    }
  }, [activeIndex, pages.length]);

  if (pages.length === 0) {
    return (
      <div className="p-6 bg-[#09090B] flex flex-col items-center justify-center text-center gap-3 min-h-[340px]">
        <div className="w-11 h-11 rounded-lg border border-zinc-800 bg-zinc-900/70 flex items-center justify-center text-zinc-500">
          <FileText className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="space-y-1 max-w-xs">
          <div className="text-sm font-semibold text-zinc-200">No Screenshots Selected</div>
          <p className="text-xs text-zinc-400">
            Capture a website URL or upload manual screenshots first, then choose the devices to include in your PDF.
          </p>
        </div>
      </div>
    );
  }

  const current = pages[Math.min(activeIndex, pages.length - 1)];
  const { plan, slice, asset, segment } = current;
  const pageAspect = plan.pageWidthMm / plan.pageHeightMm;

  const marginXPercent = (plan.marginMm / plan.pageWidthMm) * 100;
  const marginYPercent = (plan.marginMm / plan.pageHeightMm) * 100;
  const headerHPercent = (plan.headerHeightMm / plan.pageHeightMm) * 100;
  const drawXPercent = (slice.drawXMm / plan.pageWidthMm) * 100;
  const drawYPercent = (slice.drawYMm / plan.pageHeightMm) * 100;
  const drawWPercent = (slice.drawWidthMm / plan.pageWidthMm) * 100;
  const drawHPercent = (slice.drawHeightMm / plan.pageHeightMm) * 100;

  const fullSegmentHeightPercentOfSlice = (segment.height / Math.max(1, slice.sHeight)) * 100;
  const sliceTopOffsetPercent = -(slice.sy / Math.max(1, slice.sHeight)) * 100;

  const deviceLabel = EXPORT_DEVICE_LABELS[current.device];
  const partSuffix =
    slice.totalPagesInDevice > 1
      ? ` · Page ${slice.pageIndexInDevice + 1}/${slice.totalPagesInDevice}`
      : '';

  return (
    <div className="p-5 bg-[#09090B] flex flex-col justify-between gap-4 min-w-0 overflow-hidden">
      {/* Page navigation header */}
      <div className="flex items-center justify-between gap-2 text-xs">
        <div className="text-zinc-300 font-medium truncate">
          Page {current.globalPageNumber} of {pages.length}
          <span className="text-zinc-500"> · </span>
          <span className="text-zinc-400">
            {deviceLabel}
            {partSuffix} ({plan.orientation})
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
            disabled={activeIndex === 0}
            aria-label="Previous PDF preview page"
            className="h-7 w-7 rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 text-zinc-300 inline-flex items-center justify-center cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setActiveIndex((i) => Math.min(pages.length - 1, i + 1))}
            disabled={activeIndex >= pages.length - 1}
            aria-label="Next PDF preview page"
            className="h-7 w-7 rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 text-zinc-300 inline-flex items-center justify-center cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Paper Sheet Live Preview */}
      <div className="flex-1 min-h-[270px] flex items-center justify-center rounded-lg border border-zinc-800/80 bg-zinc-950/80 p-4">
        <div
          className="relative bg-white shadow-xl rounded-[2px] overflow-hidden ring-1 ring-zinc-700/60"
          style={{
            aspectRatio: `${plan.pageWidthMm} / ${plan.pageHeightMm}`,
            width: pageAspect >= 1 ? '100%' : 'auto',
            height: pageAspect < 1 ? '280px' : 'auto',
            maxWidth: '100%',
            maxHeight: '290px',
          }}
        >
          {options.includeLabels && (
            <div
              className="absolute flex items-center justify-between gap-2 border-b border-zinc-200 text-zinc-900"
              style={{
                left: `${marginXPercent}%`,
                right: `${marginXPercent}%`,
                top: `${marginYPercent}%`,
                height: `${Math.max(4, headerHPercent - 1)}%`,
              }}
            >
              <span className="text-[9px] font-semibold truncate">{websiteTitle}</span>
              <span className="text-[8px] text-zinc-500 font-mono tabular-nums shrink-0">
                {deviceLabel}
                {partSuffix} · {asset.width}×{asset.height}
              </span>
            </div>
          )}

          {/* Clipped raw screenshot slice — preserves exact aspect ratio */}
          <div
            className="absolute overflow-hidden border border-zinc-200/90 bg-zinc-50"
            style={{
              left: `${drawXPercent}%`,
              top: `${drawYPercent}%`,
              width: `${drawWPercent}%`,
              height: `${drawHPercent}%`,
            }}
          >
            <img
              src={segment.dataUrl}
              alt={`${deviceLabel} PDF page ${current.globalPageNumber} preview`}
              className="absolute left-0 w-full max-w-none select-none"
              style={{
                top: `${sliceTopOffsetPercent}%`,
                height: `${fullSegmentHeightPercentOfSlice}%`,
              }}
            />
          </div>
        </div>
      </div>

      {/* Clickable Page Strip */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {pages.map((p, idx) => {
            const isSelected = idx === activeIndex;
            return (
              <button
                key={`${p.device}-${p.slice.pageIndexInDevice}-${idx}`}
                type="button"
                onClick={() => setActiveIndex(idx)}
                className={`px-2.5 py-1.5 rounded-md border text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-blue-500 bg-blue-950/30 text-zinc-100'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                }`}
              >
                <span className="font-mono tabular-nums mr-1">P{p.globalPageNumber}</span>
                <span>{EXPORT_DEVICE_LABELS[p.device]}</span>
                {p.slice.totalPagesInDevice > 1 && (
                  <span className="text-zinc-500 ml-1 font-mono tabular-nums">
                    ({p.slice.pageIndexInDevice + 1}/{p.slice.totalPagesInDevice})
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between text-xs text-zinc-400">
          <span className="font-mono truncate">{filename}</span>
          <span className="font-mono tabular-nums shrink-0">
            {pages.length} {pages.length === 1 ? 'page' : 'pages'} · {Math.round(plan.pageWidthMm)}×
            {Math.round(plan.pageHeightMm)} mm
          </span>
        </div>
      </div>
    </div>
  );
}
