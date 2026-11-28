import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  CloudUpload,
  Download,
  FileArchive,
  FileJson,
  FileText,
  Image as ImageIcon,
  Info,
  Loader2,
  X,
} from 'lucide-react';
import { renderHighResExport, triggerBlobDownload } from '../lib/exportEngine';
import { buildExportFilename, getAspectDimensions } from '../lib/geometry';
import {
  buildScreenshotsPdfFilename,
  buildScreenshotsZipFilename,
  estimateZipExportPlan,
  EXPORT_DEVICE_LABELS,
  EXPORT_DEVICE_ORDER,
  generateScreenshotsPdf,
  generateScreenshotsZip,
  getAssetSegments,
  getAvailableScreenshotVariants,
  PDF_PAGE_PRESET_MM,
  planPdfPagesForAsset,
  resolveProjectScreenshotsForVariant,
} from '../lib/screenshotExport';
import { PdfPreviewPane } from './PdfPreviewPane';
import type {
  DeviceKind,
  ExportAspectRatio,
  ExportCaptureModeOption,
  ExportFormat,
  ExportMode,
  ExportSettings,
  MockupProject,
  PdfExportOptions,
  PdfPagePreset,
  ScreenshotVariant,
  ZipExportOptions,
} from '../types/mockup';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: MockupProject;
  onUpdateExportSettings: (settings: ExportSettings) => void;
  driveConnected?: boolean;
  onOpenCloudStorage?: () => void;
  onProjectCloudUpdated?: (nextProject: MockupProject) => void;
}

const RESOLUTION_PRESETS: Array<{
  id: ExportSettings['presetId'];
  label: string;
  baseWidth: number;
}> = [
  { id: '720p', label: 'HD · 1280×720', baseWidth: 1280 },
  { id: '1080p', label: 'Full HD · 1920×1080', baseWidth: 1920 },
  { id: '1440p', label: 'QHD · 2560×1440', baseWidth: 2560 },
  { id: '4k', label: '4K UHD · 3840×2160', baseWidth: 3840 },
];

export function ExportModal({
  isOpen,
  onClose,
  project,
  onUpdateExportSettings,
  driveConnected = false,
  onOpenCloudStorage,
  onProjectCloudUpdated,
}: ExportModalProps) {
  const settings = project.exportSettings;

  // Export mode tab: existing Mockup Image + new Export PDF + new Export Images ZIP
  const [exportMode, setExportMode] = useState<ExportMode>('mockup');

  // Existing mockup image preview state
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);

  // Shared export execution state
  const [isExporting, setIsExporting] = useState(false);
  const [isUploadingDrive, setIsUploadingDrive] = useState(false);
  const [exportProgress, setExportProgress] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportSuccess, setExportSuccess] = useState<string | null>(null);

  // Shared raw-screenshot export controls (PDF & ZIP)
  const [exportCaptureMode, setExportCaptureMode] =
    useState<ExportCaptureModeOption>('fullPageAutoSplit');
  const [selectedDevices, setSelectedDevices] = useState<DeviceKind[]>(EXPORT_DEVICE_ORDER);
  const [maxSegmentHeight, setMaxSegmentHeight] = useState<number>(4000);
  const [customMaxHeightOpen, setCustomMaxHeightOpen] = useState<boolean>(false);
  const [includeAllSections, setIncludeAllSections] = useState<boolean>(true);
  const [preserveOriginalQuality, setPreserveOriginalQuality] = useState<boolean>(true);
  const [includeDeviceNamesInFilenames, setIncludeDeviceNamesInFilenames] = useState<boolean>(true);
  const [showSegmentPreview, setShowSegmentPreview] = useState<boolean>(true);

  const screenshotVariant: ScreenshotVariant =
    exportCaptureMode === 'viewport' ? 'viewport' : 'fullPage';
  const autoSplitOversized = exportCaptureMode === 'fullPageAutoSplit';

  // PDF specific options
  const [pdfPagePreset, setPdfPagePreset] = useState<PdfPagePreset>('a4');
  const [pdfCustomWidthMm, setPdfCustomWidthMm] = useState<number>(210);
  const [pdfCustomHeightMm, setPdfCustomHeightMm] = useState<number>(297);
  const [pdfIncludeLabels, setPdfIncludeLabels] = useState<boolean>(true);
  const [pdfSplitLongScreenshots, setPdfSplitLongScreenshots] = useState<boolean>(true);

  // ZIP specific options
  const [zipFormat, setZipFormat] = useState<ExportFormat>('png');
  const [zipQuality, setZipQuality] = useState<number>(0.94);

  const variantAvailability = useMemo(() => getAvailableScreenshotVariants(project), [project]);

  const variantScreenshots = useMemo(
    () => resolveProjectScreenshotsForVariant(project, screenshotVariant),
    [project, screenshotVariant]
  );

  const availableDevicesForVariant = useMemo(
    () => EXPORT_DEVICE_ORDER.filter((d) => Boolean(variantScreenshots[d]?.dataUrl)),
    [variantScreenshots]
  );

  // Sync default export capture mode & maxSegmentHeight when modal opens
  useEffect(() => {
    if (!isOpen) return;
    setExportError(null);
    setExportSuccess(null);
    setExportProgress(null);

    const projectMaxH = Math.max(
      500,
      Math.min(4000, Math.round(project.captureSettings.maxSegmentHeight || 4000))
    );
    setMaxSegmentHeight(projectMaxH);
    setCustomMaxHeightOpen(projectMaxH !== 2000 && projectMaxH !== 3000 && projectMaxH !== 4000);

    const prefersFullPage = Boolean(project.captureSettings.fullPage);
    if (prefersFullPage && variantAvailability.hasFullPage) {
      setExportCaptureMode('fullPageAutoSplit');
    } else if (!prefersFullPage && variantAvailability.hasViewport) {
      setExportCaptureMode('viewport');
    } else if (variantAvailability.hasFullPage) {
      setExportCaptureMode('fullPageAutoSplit');
    } else {
      setExportCaptureMode('viewport');
    }
  }, [
    isOpen,
    project.id,
    project.captureSettings.fullPage,
    project.captureSettings.maxSegmentHeight,
    variantAvailability.hasViewport,
    variantAvailability.hasFullPage,
  ]);

  // Keep selectedDevices synced to available devices whenever modal opens, project switches, or variant changes
  useEffect(() => {
    if (!isOpen) return;
    setSelectedDevices(availableDevicesForVariant);
  }, [isOpen, project.id, screenshotVariant, availableDevicesForVariant.join(',')]);

  // Generate crisp live preview for existing Mockup Image mode
  useEffect(() => {
    if (!isOpen || exportMode !== 'mockup') return;
    let active = true;
    let createdUrl: string | null = null;

    const buildPreview = async () => {
      setIsPreviewLoading(true);
      try {
        const aspectRatioScale = settings.width / Math.max(1, settings.height);
        const previewW = aspectRatioScale >= 1 ? 960 : Math.round(960 * aspectRatioScale);
        const previewH = Math.round(previewW / aspectRatioScale);

        const res = await renderHighResExport(project, {
          ...settings,
          width: previewW,
          height: previewH,
        });
        if (!active) {
          URL.revokeObjectURL(res.dataUrl);
          return;
        }
        createdUrl = res.dataUrl;
        setPreviewUrl(res.dataUrl);
      } catch {
        // Preview fallback handled gracefully
      } finally {
        if (active) setIsPreviewLoading(false);
      }
    };

    void buildPreview();

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [isOpen, exportMode, project, settings]);

  const activeSelectedDevices = useMemo(
    () => selectedDevices.filter((d) => Boolean(variantScreenshots[d]?.dataUrl)),
    [selectedDevices, variantScreenshots]
  );

  const pdfOptions: PdfExportOptions = useMemo(
    () => ({
      devices: activeSelectedDevices,
      screenshotVariant,
      pagePreset: pdfPagePreset,
      customWidthMm: pdfCustomWidthMm,
      customHeightMm: pdfCustomHeightMm,
      includeLabels: pdfIncludeLabels,
      splitLongScreenshots: pdfSplitLongScreenshots,
      maxSegmentHeight,
      includeAllSections,
    }),
    [
      activeSelectedDevices,
      screenshotVariant,
      pdfPagePreset,
      pdfCustomWidthMm,
      pdfCustomHeightMm,
      pdfIncludeLabels,
      pdfSplitLongScreenshots,
      maxSegmentHeight,
      includeAllSections,
    ]
  );

  const zipOptions: ZipExportOptions = useMemo(
    () => ({
      devices: activeSelectedDevices,
      screenshotVariant,
      format: zipFormat,
      quality: zipQuality,
      maxSegmentHeight,
      preserveOriginalQuality,
      includeDeviceNamesInFilenames,
      includeAllSections,
      autoSplitOversized,
    }),
    [
      activeSelectedDevices,
      screenshotVariant,
      zipFormat,
      zipQuality,
      maxSegmentHeight,
      preserveOriginalQuality,
      includeDeviceNamesInFilenames,
      includeAllSections,
      autoSplitOversized,
    ]
  );

  const zipPlan = useMemo(
    () => estimateZipExportPlan(project, zipOptions),
    [project, zipOptions]
  );

  const pdfTotalPlannedPages = useMemo(() => {
    let total = 0;
    for (const device of activeSelectedDevices) {
      const asset = variantScreenshots[device];
      if (!asset?.dataUrl) continue;
      const plan = planPdfPagesForAsset({
        asset,
        pagePreset: pdfPagePreset,
        customWidthMm: pdfCustomWidthMm,
        customHeightMm: pdfCustomHeightMm,
        includeLabels: pdfIncludeLabels,
        splitLongScreenshots: pdfSplitLongScreenshots,
        includeAllSections,
      });
      total += plan.slices.length;
    }
    return total;
  }, [
    activeSelectedDevices,
    variantScreenshots,
    pdfPagePreset,
    pdfCustomWidthMm,
    pdfCustomHeightMm,
    pdfIncludeLabels,
    pdfSplitLongScreenshots,
    includeAllSections,
  ]);

  if (!isOpen) return null;

  const handleModeChange = (mode: ExportMode) => {
    setExportMode(mode);
    setExportError(null);
    setExportSuccess(null);
    setExportProgress(null);
  };

  const toggleDeviceSelection = (device: DeviceKind) => {
    setSelectedDevices((prev) => {
      if (prev.includes(device)) {
        return prev.filter((d) => d !== device);
      }
      const next = [...prev, device];
      return EXPORT_DEVICE_ORDER.filter((d) => next.includes(d));
    });
  };

  const handleSelectAllDevices = () => {
    if (activeSelectedDevices.length === availableDevicesForVariant.length) {
      setSelectedDevices([]);
    } else {
      setSelectedDevices(availableDevicesForVariant);
    }
  };

  const updateResolutionPreset = (
    presetId: ExportSettings['presetId'],
    aspectRatio: ExportAspectRatio
  ) => {
    const preset = RESOLUTION_PRESETS.find((p) => p.id === presetId);
    if (!preset) {
      onUpdateExportSettings({ ...settings, presetId: 'custom', aspectRatio });
      return;
    }
    const dims = getAspectDimensions(preset.baseWidth, aspectRatio);
    onUpdateExportSettings({
      ...settings,
      presetId,
      aspectRatio,
      width: dims.width,
      height: dims.height,
    });
  };

  const handleDownloadMockup = async () => {
    setExportError(null);
    setExportSuccess(null);
    setIsExporting(true);

    try {
      const result = await renderHighResExport(project, settings, (stage) => {
        setExportProgress(stage);
      });
      triggerBlobDownload(result.blob, result.filename);
      URL.revokeObjectURL(result.dataUrl);
      setExportSuccess(`Downloaded ${result.filename} (${result.width}×${result.height})`);
    } catch (err) {
      setExportError(
        err instanceof Error
          ? err.message
          : 'Export failed. Check available browser memory or try a smaller resolution.'
      );
    } finally {
      setIsExporting(false);
      setExportProgress(null);
    }
  };

  const handleDownloadPdf = async () => {
    if (activeSelectedDevices.length === 0) {
      setExportError('Select at least one device with an available screenshot.');
      return;
    }

    setExportError(null);
    setExportSuccess(null);
    setIsExporting(true);

    try {
      const result = await generateScreenshotsPdf(project, pdfOptions, (stage) => {
        setExportProgress(stage);
      });
      triggerBlobDownload(result.blob, result.filename);
      setExportSuccess(
        `Downloaded ${result.filename} (${result.totalPages} ${result.totalPages === 1 ? 'page' : 'pages'})`
      );
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'PDF export failed. Please try again.'
      );
    } finally {
      setIsExporting(false);
      setExportProgress(null);
    }
  };

  const handleDownloadZip = async () => {
    if (activeSelectedDevices.length === 0) {
      setExportError('Select at least one device with an available screenshot.');
      return;
    }

    setExportError(null);
    setExportSuccess(null);
    setIsExporting(true);

    try {
      const result = await generateScreenshotsZip(project, zipOptions, (stage) => {
        setExportProgress(stage);
      });
      triggerBlobDownload(result.blob, result.filename);
      setExportSuccess(
        `Downloaded ${result.filename} (${result.imageCount} ${result.imageCount === 1 ? 'image' : 'images'} + manifest.json)`
      );
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'ZIP archive export failed. Please try again.'
      );
    } finally {
      setIsExporting(false);
      setExportProgress(null);
    }
  };

  const handleSaveToGoogleDrive = async () => {
    if ((exportMode === 'pdf' || exportMode === 'zip') && activeSelectedDevices.length === 0) {
      setExportError('Select at least one device with an available screenshot.');
      return;
    }

    setExportError(null);
    setExportSuccess(null);

    try {
      const [{ getDriveAuthSnapshot }, { uploadProjectArtifactToDrive }] = await Promise.all([
        import('../lib/firebaseClient'),
        import('../lib/cloudProjectSync'),
      ]);

      const authSnap = getDriveAuthSnapshot();
      if (!authSnap.hasDriveToken || !authSnap.user) {
        setExportError(
          'Google Drive is not connected. Connect your Google Drive account to upload exports directly into your "Mockup Studio" project folder.'
        );
        if (onOpenCloudStorage) {
          onClose();
          onOpenCloudStorage();
        }
        return;
      }

      setIsUploadingDrive(true);
      let blob: Blob;
      let filename: string;
      let mimeType: string;
      let category: 'mockup' | 'pdf' | 'zip';
      let width: number | undefined;
      let height: number | undefined;

      if (exportMode === 'mockup') {
        const result = await renderHighResExport(project, settings, (stage) => {
          setExportProgress(stage);
        });
        blob = result.blob;
        filename = result.filename;
        mimeType = blob.type || (settings.format === 'jpeg' ? 'image/jpeg' : settings.format === 'webp' ? 'image/webp' : 'image/png');
        category = 'mockup';
        width = result.width;
        height = result.height;
        URL.revokeObjectURL(result.dataUrl);
      } else if (exportMode === 'pdf') {
        const result = await generateScreenshotsPdf(project, pdfOptions, (stage) => {
          setExportProgress(stage);
        });
        blob = result.blob;
        filename = result.filename;
        mimeType = 'application/pdf';
        category = 'pdf';
      } else {
        const result = await generateScreenshotsZip(project, zipOptions, (stage) => {
          setExportProgress(stage);
        });
        blob = result.blob;
        filename = result.filename;
        mimeType = 'application/zip';
        category = 'zip';
      }

      setExportProgress(`Uploading ${filename} to Google Drive…`);
      const uploadRes = await uploadProjectArtifactToDrive({
        project,
        blob,
        fileName: filename,
        mimeType,
        category,
        width,
        height,
        onProgress: (percent, stage) => {
          setExportProgress(stage || `Uploading ${filename} to Google Drive (${percent}%)…`);
        },
      });

      if (onProjectCloudUpdated) {
        onProjectCloudUpdated({
          ...project,
          cloudSync: {
            ...(project.cloudSync || {}),
            driveFolderId: uploadRes.projectFolderId,
            driveFolderName: uploadRes.projectFolderName,
            lastSyncedAt: Date.now(),
          },
          updatedAt: Date.now(),
        });
      }

      setExportSuccess(
        uploadRes.skippedDuplicate
          ? `Already in Google Drive (duplicate skipped): ${filename}`
          : `Saved ${filename} to Google Drive ("Mockup Studio" / ${uploadRes.projectFolderName})`
      );
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Failed to upload export to Google Drive.'
      );
    } finally {
      setIsUploadingDrive(false);
      setExportProgress(null);
    }
  };

  const mockupFilenamePreview = buildExportFilename(
    project.websiteUrl,
    settings.presetId,
    settings.width,
    settings.height,
    settings.format
  );
  const pdfFilenamePreview = buildScreenshotsPdfFilename(
    project.websiteUrl,
    project.name,
    screenshotVariant
  );
  const zipFilenamePreview = buildScreenshotsZipFilename(
    project.websiteUrl,
    project.name,
    screenshotVariant
  );
  const displayWebsiteTitle =
    (project.websiteUrl || '').replace(/^https?:\/\//i, '').replace(/\/+$/, '') ||
    project.name ||
    'Website Screenshots';

  const modalSubtitle =
    exportMode === 'mockup'
      ? 'Renders your composed mockup scene with vector device hardware at target dimensions.'
      : exportMode === 'pdf'
      ? 'Exports raw responsive website screenshots into a multi-page PDF without device frames.'
      : 'Packages raw responsive website screenshots at original resolution into a ZIP archive without device frames.';

  const renderDeviceSelectionSection = () => (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-zinc-300">Included Devices</span>
        {availableDevicesForVariant.length > 0 && (
          <button
            type="button"
            onClick={handleSelectAllDevices}
            className="text-[11px] font-medium text-blue-400 hover:text-blue-300 cursor-pointer"
          >
            {activeSelectedDevices.length === availableDevicesForVariant.length
              ? 'Deselect All'
              : 'Select All'}
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-1.5">
        {EXPORT_DEVICE_ORDER.map((device) => {
          const asset = variantScreenshots[device];
          const available = Boolean(asset?.dataUrl);
          const checked = available && activeSelectedDevices.includes(device);
          const checkboxId = `export-device-${exportMode}-${device}`;
          const estParts =
            exportMode === 'zip'
              ? zipPlan.perDevicePartCounts[device] ?? (asset ? getAssetSegments(asset).length : 0)
              : asset
                ? getAssetSegments(asset).length
                : 0;

          return (
            <label
              key={device}
              htmlFor={checkboxId}
              className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border transition-colors ${
                !available
                  ? 'border-zinc-800/60 bg-zinc-950/40 opacity-50 cursor-not-allowed'
                  : checked
                    ? 'border-blue-500/70 bg-blue-950/20 cursor-pointer'
                    : 'border-zinc-800 bg-zinc-950 hover:border-zinc-700 cursor-pointer'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <input
                  id={checkboxId}
                  type="checkbox"
                  checked={checked}
                  disabled={!available || isExporting}
                  onChange={() => toggleDeviceSelection(device)}
                  className="h-4 w-4 accent-blue-600 rounded cursor-pointer disabled:cursor-not-allowed"
                />
                <span className="text-xs font-medium text-zinc-200">
                  {EXPORT_DEVICE_LABELS[device]}
                </span>
              </div>

              <span className="text-[11px] font-mono tabular-nums text-zinc-400 shrink-0">
                {available && asset
                  ? `${asset.width}×${asset.height}${estParts > 1 ? ` · ${estParts} parts` : ''}${asset.source === 'uploaded' ? ' · Upload' : ''}`
                  : 'Not captured'}
              </span>
            </label>
          );
        })}
      </div>
    </div>
  );

  const isPresetMaxHeight =
    !customMaxHeightOpen &&
    (maxSegmentHeight === 2000 || maxSegmentHeight === 3000 || maxSegmentHeight === 4000);

  const renderFullPageExportSettings = () => (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-zinc-200">Full Page Export Settings</span>
        <span className="text-[10px] font-mono text-zinc-500">Max 4000×4000 px</span>
      </div>

      {/* Capture Mode: Viewport | Full Page | Full Page — Auto Split */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-zinc-950 border border-zinc-800">
        <button
          type="button"
          disabled={!variantAvailability.hasViewport || isExporting}
          onClick={() => setExportCaptureMode('viewport')}
          className={`py-1.5 px-1.5 rounded text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
            exportCaptureMode === 'viewport'
              ? 'bg-zinc-800 text-white'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          Viewport
        </button>
        <button
          type="button"
          disabled={!variantAvailability.hasFullPage || isExporting}
          onClick={() => setExportCaptureMode('fullPage')}
          className={`py-1.5 px-1.5 rounded text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
            exportCaptureMode === 'fullPage'
              ? 'bg-zinc-800 text-white'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          Full Page
        </button>
        <button
          type="button"
          disabled={!variantAvailability.hasFullPage || isExporting}
          onClick={() => {
            setExportCaptureMode('fullPageAutoSplit');
            setPdfSplitLongScreenshots(true);
          }}
          className={`py-1.5 px-1.5 rounded text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
            exportCaptureMode === 'fullPageAutoSplit'
              ? 'bg-zinc-800 text-white'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          Auto Split
        </button>
      </div>

      {!variantAvailability.hasFullPage && variantAvailability.hasViewport && (
        <p className="text-[11px] text-zinc-500">
          Switch Capture Mode to Full Page and recapture to export full-page segments.
        </p>
      )}
      {!variantAvailability.hasViewport && variantAvailability.hasFullPage && (
        <p className="text-[11px] text-zinc-500">
          Switch Capture Mode to Viewport Only and recapture to also store viewport screenshots.
        </p>
      )}

      {/* Max Image Height (2000 / 3000 / 4000 / Custom <= 4000) */}
      {exportMode === 'zip' && screenshotVariant === 'fullPage' && (
        <div className="space-y-1.5 pt-0.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-zinc-300 font-medium">Max Image Height (px)</span>
            <span className="font-mono text-zinc-500 tabular-nums">{maxSegmentHeight}px max</span>
          </div>
          <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-zinc-950 border border-zinc-800">
            {[2000, 3000, 4000].map((val) => {
              const active = isPresetMaxHeight && maxSegmentHeight === val;
              return (
                <button
                  key={val}
                  type="button"
                  disabled={isExporting}
                  onClick={() => {
                    setCustomMaxHeightOpen(false);
                    setMaxSegmentHeight(val);
                  }}
                  className={`py-1 rounded text-[11px] font-mono tabular-nums cursor-pointer ${
                    active ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {val}
                </button>
              );
            })}
            <button
              type="button"
              disabled={isExporting}
              onClick={() => setCustomMaxHeightOpen(true)}
              className={`py-1 rounded text-[11px] font-medium cursor-pointer ${
                !isPresetMaxHeight ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Custom
            </button>
          </div>
          {!isPresetMaxHeight && (
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="export-custom-max-height" className="text-[11px] text-zinc-400">
                Custom Height (500–4000 px)
              </label>
              <input
                id="export-custom-max-height"
                type="number"
                min={500}
                max={4000}
                step={100}
                value={maxSegmentHeight}
                disabled={isExporting}
                onChange={(e) =>
                  setMaxSegmentHeight(
                    Math.max(500, Math.min(4000, Number(e.target.value) || 4000))
                  )
                }
                className="w-24 h-7 px-2 rounded bg-zinc-950 border border-zinc-800 font-mono text-xs text-zinc-100 tabular-nums"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
    >
      <div className="w-full max-w-4xl rounded-xl border border-zinc-800 bg-[#111114] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header + Mode Switcher */}
        <div className="px-5 py-4 border-b border-zinc-800 space-y-3">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 id="export-modal-title" className="text-base font-semibold text-zinc-100">
                Export Project
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">{modalSubtitle}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close export modal"
              className="h-8 w-8 rounded-lg hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 inline-flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div
            role="tablist"
            aria-label="Export type"
            className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-zinc-950 border border-zinc-800"
          >
            <button
              type="button"
              role="tab"
              aria-selected={exportMode === 'mockup'}
              onClick={() => handleModeChange('mockup')}
              disabled={isExporting}
              className={`h-8 px-3 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                exportMode === 'mockup'
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Mockup Image</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={exportMode === 'pdf'}
              onClick={() => handleModeChange('pdf')}
              disabled={isExporting}
              className={`h-8 px-3 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                exportMode === 'pdf'
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Export PDF</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={exportMode === 'zip'}
              onClick={() => handleModeChange('zip')}
              disabled={isExporting}
              className={`h-8 px-3 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                exportMode === 'zip'
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <FileArchive className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Export Images ZIP</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-[1.3fr_1fr] divide-y md:divide-y-0 md:divide-x divide-zinc-800">
          {/* LEFT PREVIEW COLUMN */}
          {exportMode === 'mockup' && (
            <div className="p-5 bg-[#09090B] flex flex-col items-center justify-center gap-3 min-w-0">
              <div
                className="w-full aspect-video rounded-lg border border-zinc-800 overflow-hidden flex items-center justify-center relative"
                style={{
                  backgroundImage:
                    settings.transparent && settings.format === 'png'
                      ? 'linear-gradient(45deg, #1f1f24 25%, transparent 25%), linear-gradient(-45deg, #1f1f24 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1f1f24 75%), linear-gradient(-45deg, transparent 75%, #1f1f24 75%)'
                      : undefined,
                  backgroundSize: '18px 18px',
                  backgroundPosition: '0 0, 0 9px, 9px -9px, -9px 0',
                }}
              >
                {isPreviewLoading && !previewUrl ? (
                  <Loader2 className="w-6 h-6 text-blue-500 animate-spin" aria-hidden="true" />
                ) : previewUrl ? (
                  <img
                    src={previewUrl}
                    alt="Mockup export preview"
                    className="max-w-full max-h-full object-contain"
                  />
                ) : null}
              </div>
              <div className="w-full flex items-center justify-between text-xs text-zinc-400 gap-2">
                <span className="font-mono truncate">{mockupFilenamePreview}</span>
                <span className="font-mono tabular-nums shrink-0">
                  {settings.width} × {settings.height} px
                </span>
              </div>
            </div>
          )}

          {exportMode === 'pdf' && (
            <PdfPreviewPane
              websiteTitle={displayWebsiteTitle}
              filename={pdfFilenamePreview}
              selectedDevices={activeSelectedDevices}
              screenshots={variantScreenshots}
              options={pdfOptions}
            />
          )}

          {exportMode === 'zip' && (
            <div className="p-5 bg-[#09090B] flex flex-col justify-between gap-4 min-w-0">
              {activeSelectedDevices.length === 0 ? (
                <div className="flex-1 min-h-[320px] flex flex-col items-center justify-center text-center gap-3">
                  <div className="w-11 h-11 rounded-lg border border-zinc-800 bg-zinc-900/70 flex items-center justify-center text-zinc-500">
                    <FileArchive className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div className="space-y-1 max-w-xs">
                    <div className="text-sm font-semibold text-zinc-200">
                      No Screenshots Selected
                    </div>
                    <p className="text-xs text-zinc-400">
                      Capture a website URL or upload manual screenshots first, then select the devices to include in your ZIP archive.
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-medium text-zinc-300 truncate">
                        Archive Contents ({screenshotVariant === 'fullPage' ? 'Full Page' : 'Viewport'} · Max {maxSegmentHeight}px)
                      </span>
                      <span className="font-mono tabular-nums text-zinc-400 shrink-0">
                        {zipPlan.totalImages} {zipPlan.totalImages === 1 ? 'image' : 'images'} + manifest.json
                      </span>
                    </div>

                    {showSegmentPreview ? (
                      <div className="grid grid-cols-2 gap-2.5">
                        {activeSelectedDevices.map((device) => {
                          const asset = variantScreenshots[device];
                          if (!asset) return null;
                          const rawSegs = getAssetSegments(asset);
                          const displaySegs = includeAllSections ? rawSegs : [rawSegs[0]];
                          const deviceEntries = zipPlan.entries.filter((e) => e.device === device);
                          const firstPath = deviceEntries[0]?.path || `${device}.${zipFormat}`;
                          const partCount = deviceEntries.length;
                          const isTallImage =
                            displaySegs.length > 1 || asset.height / Math.max(1, asset.width) > 1.5;

                          return (
                            <div
                              key={device}
                              className="rounded-lg border border-zinc-800 bg-zinc-950 overflow-hidden flex flex-col"
                            >
                              {isTallImage ? (
                                <div
                                  className="h-36 bg-zinc-900/90 overflow-y-auto p-1.5"
                                  title="Scroll vertically to preview all ordered segments"
                                >
                                  <div className="flex flex-col gap-0 leading-none rounded-[2px] overflow-hidden border border-zinc-800">
                                    {displaySegs.map((seg) => (
                                      <img
                                        key={seg.partNumber}
                                        src={seg.dataUrl}
                                        alt={`${EXPORT_DEVICE_LABELS[device]} part ${seg.partNumber}`}
                                        loading={seg.partNumber > 2 ? 'lazy' : 'eager'}
                                        decoding="async"
                                        className="w-full h-auto block align-top"
                                      />
                                    ))}
                                  </div>
                                </div>
                              ) : (
                                <div className="h-36 bg-zinc-900/80 flex items-center justify-center p-2 overflow-hidden">
                                  <img
                                    src={displaySegs[0].dataUrl}
                                    alt={`${EXPORT_DEVICE_LABELS[device]} raw screenshot`}
                                    className="max-w-full max-h-full object-contain rounded-[2px] border border-zinc-800"
                                  />
                                </div>
                              )}
                              <div className="px-2.5 py-2 border-t border-zinc-800/80 space-y-0.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-mono text-[11px] text-zinc-100 truncate">
                                    {partCount > 1
                                      ? `${EXPORT_DEVICE_LABELS[device]} (${partCount} parts)`
                                      : firstPath}
                                  </span>
                                  <span className="font-mono text-[11px] tabular-nums text-zinc-400 shrink-0">
                                    {asset.width}×{asset.height}
                                  </span>
                                </div>
                                {partCount > 1 && (
                                  <div className="font-mono text-[10px] text-zinc-500 truncate">
                                    {firstPath} … {deviceEntries[partCount - 1]?.path}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-3 max-h-64 overflow-y-auto font-mono text-[11px] text-zinc-300 space-y-1">
                        {zipPlan.entries.map((entry) => (
                          <div key={entry.path} className="flex items-center justify-between gap-2">
                            <span className="truncate">{entry.path}</span>
                            <span className="text-zinc-500 tabular-nums shrink-0">
                              {entry.width}×{entry.height}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Manifest indicator */}
                    <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/70 px-3 py-2 flex items-center justify-between gap-2 text-[11px] text-zinc-400">
                      <span className="inline-flex items-center gap-1.5 font-mono text-zinc-300">
                        <FileJson className="w-3.5 h-3.5 text-blue-400 shrink-0" aria-hidden="true" />
                        manifest.json
                      </span>
                      <span className="truncate">
                        URL, viewports, segment parts & resolution metadata
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs text-zinc-400 pt-2 border-t border-zinc-800/80 gap-2">
                    <span className="font-mono truncate">{zipFilenamePreview}</span>
                    <span className="font-mono uppercase shrink-0">
                      {zipFormat} · ≤ 4000×{maxSegmentHeight}
                    </span>
                  </div>
                </>
              )}
            </div>
          )}

          {/* RIGHT CONTROLS COLUMN */}
          <div className="p-5 space-y-4 min-w-0">
            {exportMode === 'mockup' && (
              <>
                {/* File Format */}
                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-zinc-300">File Format</span>
                  <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-zinc-950 border border-zinc-800">
                    {(['png', 'jpeg', 'webp'] as ExportFormat[]).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() =>
                          onUpdateExportSettings({
                            ...settings,
                            format: fmt,
                            transparent: fmt === 'png' ? settings.transparent : false,
                          })
                        }
                        className={`py-1.5 rounded text-xs font-semibold uppercase cursor-pointer ${
                          settings.format === fmt
                            ? 'bg-zinc-800 text-white'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {fmt}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Aspect Ratio */}
                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-zinc-300">Aspect Ratio</span>
                  <div className="grid grid-cols-4 gap-1.5 p-1 rounded-lg bg-zinc-950 border border-zinc-800">
                    {(['16:9', '4:3', '1:1', '9:16'] as ExportAspectRatio[]).map((ratio) => (
                      <button
                        key={ratio}
                        type="button"
                        onClick={() => updateResolutionPreset(settings.presetId, ratio)}
                        className={`py-1.5 rounded text-xs font-mono cursor-pointer ${
                          settings.aspectRatio === ratio
                            ? 'bg-zinc-800 text-white'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {ratio}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Resolution Presets */}
                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-zinc-300">
                    Output Resolution
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {RESOLUTION_PRESETS.map((preset) => {
                      const dims = getAspectDimensions(preset.baseWidth, settings.aspectRatio);
                      const active = settings.presetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => updateResolutionPreset(preset.id, settings.aspectRatio)}
                          className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                            active
                              ? 'border-blue-500 bg-blue-950/25 text-zinc-100'
                              : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700'
                          }`}
                        >
                          <div className="text-xs font-semibold uppercase">{preset.id}</div>
                          <div className="text-[11px] font-mono text-zinc-400 tabular-nums">
                            {dims.width}×{dims.height}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Custom Dimensions */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="export-width" className="block text-[11px] text-zinc-400 mb-1">
                      Width (px)
                    </label>
                    <input
                      id="export-width"
                      type="number"
                      min={320}
                      max={7680}
                      value={settings.width}
                      onChange={(e) =>
                        onUpdateExportSettings({
                          ...settings,
                          presetId: 'custom',
                          width: Math.max(
                            320,
                            Math.min(7680, Number(e.target.value) || settings.width)
                          ),
                        })
                      }
                      className="w-full h-8 px-2.5 rounded bg-zinc-950 border border-zinc-800 font-mono text-xs text-zinc-100 tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="export-height" className="block text-[11px] text-zinc-400 mb-1">
                      Height (px)
                    </label>
                    <input
                      id="export-height"
                      type="number"
                      min={320}
                      max={7680}
                      value={settings.height}
                      onChange={(e) =>
                        onUpdateExportSettings({
                          ...settings,
                          presetId: 'custom',
                          height: Math.max(
                            320,
                            Math.min(7680, Number(e.target.value) || settings.height)
                          ),
                        })
                      }
                      className="w-full h-8 px-2.5 rounded bg-zinc-950 border border-zinc-800 font-mono text-xs text-zinc-100 tabular-nums"
                    />
                  </div>
                </div>

                {/* Transparency & Quality */}
                <div className="space-y-3 border-t border-zinc-800/80 pt-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <label
                        htmlFor="export-transparent"
                        className="text-xs font-medium text-zinc-200"
                      >
                        Transparent Background
                      </label>
                      <div className="text-[11px] text-zinc-500">Exports PNG with alpha channel</div>
                    </div>
                    <input
                      id="export-transparent"
                      type="checkbox"
                      checked={settings.transparent}
                      onChange={(e) =>
                        onUpdateExportSettings({
                          ...settings,
                          format: e.target.checked ? 'png' : settings.format,
                          transparent: e.target.checked,
                        })
                      }
                      className="h-4 w-4 accent-blue-600 rounded cursor-pointer"
                    />
                  </div>

                  {settings.format !== 'png' && (
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-zinc-300">Compression Quality</span>
                        <span className="font-mono text-zinc-400 tabular-nums">
                          {Math.round(settings.quality * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={55}
                        max={100}
                        value={Math.round(settings.quality * 100)}
                        onChange={(e) =>
                          onUpdateExportSettings({
                            ...settings,
                            quality: Number(e.target.value) / 100,
                          })
                        }
                        className="w-full accent-blue-600 cursor-pointer"
                      />
                    </div>
                  )}
                </div>
              </>
            )}

            {exportMode === 'pdf' && (
              <>
                {renderFullPageExportSettings()}
                {renderDeviceSelectionSection()}

                {/* PDF Page Dimensions */}
                <div className="space-y-2 border-t border-zinc-800/80 pt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-300">Page Size</span>
                    <span className="text-[11px] text-zinc-500">Auto portrait / landscape</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-zinc-950 border border-zinc-800">
                    {(['a4', 'a3', 'custom'] as PdfPagePreset[]).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        disabled={isExporting}
                        onClick={() => setPdfPagePreset(preset)}
                        className={`py-1.5 rounded text-xs font-semibold uppercase cursor-pointer ${
                          pdfPagePreset === preset
                            ? 'bg-zinc-800 text-white'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>

                  {pdfPagePreset !== 'custom' ? (
                    <div className="text-[11px] font-mono text-zinc-500">
                      {PDF_PAGE_PRESET_MM[pdfPagePreset].label}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div>
                        <label
                          htmlFor="pdf-custom-width"
                          className="block text-[11px] text-zinc-400 mb-1"
                        >
                          Short / Width (mm)
                        </label>
                        <input
                          id="pdf-custom-width"
                          type="number"
                          min={80}
                          max={1200}
                          value={pdfCustomWidthMm}
                          onChange={(e) =>
                            setPdfCustomWidthMm(
                              Math.max(80, Math.min(1200, Number(e.target.value) || 210))
                            )
                          }
                          className="w-full h-8 px-2.5 rounded bg-zinc-950 border border-zinc-800 font-mono text-xs text-zinc-100 tabular-nums"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="pdf-custom-height"
                          className="block text-[11px] text-zinc-400 mb-1"
                        >
                          Long / Height (mm)
                        </label>
                        <input
                          id="pdf-custom-height"
                          type="number"
                          min={80}
                          max={1200}
                          value={pdfCustomHeightMm}
                          onChange={(e) =>
                            setPdfCustomHeightMm(
                              Math.max(80, Math.min(1200, Number(e.target.value) || 297))
                            )
                          }
                          className="w-full h-8 px-2.5 rounded bg-zinc-950 border border-zinc-800 font-mono text-xs text-zinc-100 tabular-nums"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* PDF Layout Options */}
                <div className="space-y-2.5 border-t border-zinc-800/80 pt-3">
                  <label
                    htmlFor="pdf-include-labels"
                    className="flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div>
                      <div className="text-xs font-medium text-zinc-200">
                        Website & Device Labels
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        Show site title, device name, and resolution header
                      </div>
                    </div>
                    <input
                      id="pdf-include-labels"
                      type="checkbox"
                      checked={pdfIncludeLabels}
                      disabled={isExporting}
                      onChange={(e) => setPdfIncludeLabels(e.target.checked)}
                      className="h-4 w-4 accent-blue-600 rounded cursor-pointer shrink-0"
                    />
                  </label>

                  <label
                    htmlFor="pdf-split-long"
                    className="flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div>
                      <div className="text-xs font-medium text-zinc-200">
                        Split Long Screenshots
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        Slice tall full-page captures across readable pages
                      </div>
                    </div>
                    <input
                      id="pdf-split-long"
                      type="checkbox"
                      checked={pdfSplitLongScreenshots}
                      disabled={isExporting}
                      onChange={(e) => setPdfSplitLongScreenshots(e.target.checked)}
                      className="h-4 w-4 accent-blue-600 rounded cursor-pointer shrink-0"
                    />
                  </label>
                  <label
                    htmlFor="pdf-include-all-sections"
                    className="flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div>
                      <div className="text-xs font-medium text-zinc-200">
                        Include All Page Sections
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        Export every ordered vertical segment through the footer
                      </div>
                    </div>
                    <input
                      id="pdf-include-all-sections"
                      type="checkbox"
                      checked={includeAllSections}
                      disabled={isExporting}
                      onChange={(e) => setIncludeAllSections(e.target.checked)}
                      className="h-4 w-4 accent-blue-600 rounded cursor-pointer shrink-0"
                    />
                  </label>
                </div>

                {/* Export Details */}
                <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-[11px] text-zinc-400 space-y-1">
                  <div className="flex justify-between gap-2">
                    <span>Output File</span>
                    <span className="font-mono text-zinc-200 truncate">{pdfFilenamePreview}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span>Estimated Pages</span>
                    <span className="font-mono tabular-nums text-zinc-200">
                      {pdfTotalPlannedPages} {pdfTotalPlannedPages === 1 ? 'page' : 'pages'}
                    </span>
                  </div>
                </div>
              </>
            )}

            {exportMode === 'zip' && (
              <>
                {renderFullPageExportSettings()}
                {renderDeviceSelectionSection()}

                {/* ZIP Image Format */}
                <div className="space-y-1.5 border-t border-zinc-800/80 pt-3">
                  <span className="block text-xs font-semibold text-zinc-300">Image Format</span>
                  <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-zinc-950 border border-zinc-800">
                    {(['png', 'jpeg', 'webp'] as ExportFormat[]).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        disabled={isExporting}
                        onClick={() => setZipFormat(fmt)}
                        className={`py-1.5 rounded text-xs font-semibold uppercase cursor-pointer ${
                          zipFormat === fmt
                            ? 'bg-zinc-800 text-white'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {fmt}
                      </button>
                    ))}
                  </div>
                </div>

                {zipFormat !== 'png' && !preserveOriginalQuality && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-zinc-300">Compression Quality</span>
                      <span className="font-mono text-zinc-400 tabular-nums">
                        {Math.round(zipQuality * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={60}
                      max={100}
                      value={Math.round(zipQuality * 100)}
                      disabled={isExporting}
                      onChange={(e) => setZipQuality(Number(e.target.value) / 100)}
                      className="w-full accent-blue-600 cursor-pointer"
                    />
                  </div>
                )}

                {/* Additional Full Page ZIP Options */}
                <div className="space-y-2 border-t border-zinc-800/80 pt-3">
                  <label
                    htmlFor="zip-preserve-quality"
                    className="flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <span className="text-xs text-zinc-200">Preserve original quality</span>
                    <input
                      id="zip-preserve-quality"
                      type="checkbox"
                      checked={preserveOriginalQuality}
                      disabled={isExporting}
                      onChange={(e) => setPreserveOriginalQuality(e.target.checked)}
                      className="h-4 w-4 accent-blue-600 rounded cursor-pointer shrink-0"
                    />
                  </label>

                  <label
                    htmlFor="zip-include-device-names"
                    className="flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <span className="text-xs text-zinc-200">Include device names in filenames</span>
                    <input
                      id="zip-include-device-names"
                      type="checkbox"
                      checked={includeDeviceNamesInFilenames}
                      disabled={isExporting}
                      onChange={(e) => setIncludeDeviceNamesInFilenames(e.target.checked)}
                      className="h-4 w-4 accent-blue-600 rounded cursor-pointer shrink-0"
                    />
                  </label>

                  <label
                    htmlFor="zip-include-all-sections"
                    className="flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <span className="text-xs text-zinc-200">Include all page sections</span>
                    <input
                      id="zip-include-all-sections"
                      type="checkbox"
                      checked={includeAllSections}
                      disabled={isExporting}
                      onChange={(e) => setIncludeAllSections(e.target.checked)}
                      className="h-4 w-4 accent-blue-600 rounded cursor-pointer shrink-0"
                    />
                  </label>

                  <label
                    htmlFor="zip-show-segment-preview"
                    className="flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <span className="text-xs text-zinc-200">Show segment preview</span>
                    <input
                      id="zip-show-segment-preview"
                      type="checkbox"
                      checked={showSegmentPreview}
                      disabled={isExporting}
                      onChange={(e) => setShowSegmentPreview(e.target.checked)}
                      className="h-4 w-4 accent-blue-600 rounded cursor-pointer shrink-0"
                    />
                  </label>
                </div>

                {/* Export Details */}
                <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-[11px] text-zinc-400 space-y-1">
                  <div className="flex justify-between gap-2">
                    <span>Archive File</span>
                    <span className="font-mono text-zinc-200 truncate">{zipFilenamePreview}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span>Estimated Segments</span>
                    <span className="font-mono tabular-nums text-zinc-200">
                      {zipPlan.totalImages} {zipPlan.totalImages === 1 ? 'image' : 'images'} + manifest.json
                    </span>
                  </div>
                </div>
              </>
            )}

            {/* Transparent fallback notice if Mode B fell back to Auto Split */}
            {(exportMode === 'pdf' || exportMode === 'zip') &&
              activeSelectedDevices.some((d) => variantScreenshots[d]?.fallbackApplied) && (
                <div className="rounded-lg border border-blue-900/60 bg-blue-950/35 p-2.5 text-xs text-blue-200 flex items-start gap-2">
                  <Info
                    className="w-4 h-4 text-blue-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>
                    Auto Split was automatically applied for devices exceeding the 4,000 × 4,000 px single-image limit so every section exports at full resolution.
                  </span>
                </div>
              )}

            {/* Explicit truncation warning if any selected capture hit limits */}
            {(exportMode === 'pdf' || exportMode === 'zip') &&
              activeSelectedDevices.some((d) => variantScreenshots[d]?.truncated) && (
                <div className="rounded-lg border border-amber-900/60 bg-amber-950/35 p-2.5 text-xs text-amber-200 flex items-start gap-2">
                  <AlertTriangle
                    className="w-4 h-4 text-amber-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>
                    One or more selected screenshots were truncated at the configured capture height limit and do not represent the full document length.
                  </span>
                </div>
              )}

            {/* Shared Export Status / Errors */}
            {exportError && (
              <div className="rounded-lg border border-red-900/60 bg-red-950/35 p-2.5 text-xs text-red-200 flex items-start gap-2">
                <AlertCircle
                  className="w-4 h-4 text-red-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>{exportError}</span>
              </div>
            )}
            {exportSuccess && (
              <div className="rounded-lg border border-emerald-900/60 bg-emerald-950/35 p-2.5 text-xs text-emerald-200 flex items-start gap-2">
                <CheckCircle2
                  className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>{exportSuccess}</span>
              </div>
            )}

            {/* Primary Download Button */}
            {exportMode === 'mockup' && (
              <button
                type="button"
                onClick={handleDownloadMockup}
                disabled={isExporting || isUploadingDrive}
                className="w-full h-10 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {isExporting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    {exportProgress || 'Rendering Export...'}
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" aria-hidden="true" />
                    Download {settings.presetId === '4k' ? '4K ' : ''}
                    {settings.format.toUpperCase()}
                  </>
                )}
              </button>
            )}

            {exportMode === 'pdf' && (
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={isExporting || isUploadingDrive || activeSelectedDevices.length === 0}
                className="w-full h-10 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {isExporting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    {exportProgress || 'Generating PDF...'}
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" aria-hidden="true" />
                    Download PDF
                    {pdfTotalPlannedPages > 0
                      ? ` (${pdfTotalPlannedPages} ${pdfTotalPlannedPages === 1 ? 'Page' : 'Pages'})`
                      : ''}
                  </>
                )}
              </button>
            )}

            {exportMode === 'zip' && (
              <button
                type="button"
                onClick={handleDownloadZip}
                disabled={isExporting || isUploadingDrive || activeSelectedDevices.length === 0}
                className="w-full h-10 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {isExporting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    {exportProgress || 'Building ZIP Archive...'}
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" aria-hidden="true" />
                    Download ZIP
                    {zipPlan.totalImages > 0
                      ? ` (${zipPlan.totalImages} ${zipPlan.totalImages === 1 ? 'Image' : 'Images'})`
                      : ''}
                  </>
                )}
              </button>
            )}

            {/* Optional Save to Google Drive Action */}
            <button
              type="button"
              onClick={() => void handleSaveToGoogleDrive()}
              disabled={
                isExporting ||
                isUploadingDrive ||
                ((exportMode === 'pdf' || exportMode === 'zip') &&
                  activeSelectedDevices.length === 0)
              }
              className="w-full h-9 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 disabled:cursor-not-allowed text-zinc-200 text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {isUploadingDrive ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" aria-hidden="true" />
                  {exportProgress || 'Uploading to Google Drive…'}
                </>
              ) : (
                <>
                  <CloudUpload className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
                  {driveConnected
                    ? `Save ${exportMode === 'mockup' ? settings.format.toUpperCase() : exportMode.toUpperCase()} to Google Drive`
                    : 'Connect Google Drive to Save in Cloud'}
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
