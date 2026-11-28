import { drawBackgroundToContext, drawDeviceToContext } from './deviceRenderer';
import {
  buildExportFilename,
  computeCompositionBounds,
  computeExportFitTransform,
} from './geometry';
import { STAGE_HEIGHT, STAGE_WIDTH } from './deviceSpecs';
import type { DeviceKind, ExportSettings, MockupProject } from '../types/mockup';

export async function loadImageElement(dataUrl: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = async () => {
      try {
        if (typeof img.decode === 'function') {
          await img.decode();
        }
      } catch {
        // Fallback if decode rejects after onload
      }
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

export async function loadProjectImages(
  project: MockupProject
): Promise<Partial<Record<DeviceKind, HTMLImageElement>>> {
  const entries = await Promise.all(
    (['desktop', 'laptop', 'tablet', 'smartphone'] as DeviceKind[]).map(async (kind) => {
      const asset = project.screenshots[kind];
      if (!asset?.dataUrl) return [kind, undefined] as const;
      const img = await loadImageElement(asset.dataUrl);
      return [kind, img || undefined] as const;
    })
  );

  const map: Partial<Record<DeviceKind, HTMLImageElement>> = {};
  for (const [k, img] of entries) {
    if (img) map[k] = img;
  }
  return map;
}

export interface RenderedExportResult {
  blob: Blob;
  dataUrl: string;
  filename: string;
  width: number;
  height: number;
}

export async function renderHighResExport(
  project: MockupProject,
  exportSettings: ExportSettings,
  onProgress?: (stage: string) => void
): Promise<RenderedExportResult> {
  const width = Math.max(320, Math.min(7680, Math.round(exportSettings.width)));
  const height = Math.max(320, Math.min(7680, Math.round(exportSettings.height)));

  onProgress?.('Loading high-resolution screenshots...');
  const images = await loadProjectImages(project);

  onProgress?.(`Rendering ${width} × ${height} studio canvas...`);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) {
    throw new Error('Could not initialize 2D export canvas. Browser memory may be constrained.');
  }

  const forceTransparent = exportSettings.format === 'png' && exportSettings.transparent;
  drawBackgroundToContext(ctx, width, height, project.background, forceTransparent);

  const bounds = computeCompositionBounds(project.devices) ?? {
    x: 0,
    y: 0,
    width: STAGE_WIDTH,
    height: STAGE_HEIGHT,
  };

  const fit = computeExportFitTransform(
    bounds,
    width,
    height,
    project.background.canvasPadding
  );

  const orderedDevices = Object.values(project.devices)
    .filter((d) => d.visible)
    .sort((a, b) => a.zIndex - b.zIndex);

  ctx.save();
  ctx.translate(fit.offsetX, fit.offsetY);
  ctx.scale(fit.scale, fit.scale);

  for (const device of orderedDevices) {
    drawDeviceToContext(
      ctx,
      device,
      images[device.id] || null,
      project.background.shadowIntensity
    );
  }
  ctx.restore();

  onProgress?.(`Encoding ${exportSettings.format.toUpperCase()} output...`);
  const mime =
    exportSettings.format === 'jpeg'
      ? 'image/jpeg'
      : exportSettings.format === 'webp'
        ? 'image/webp'
        : 'image/png';

  const quality = exportSettings.format === 'png' ? undefined : exportSettings.quality;

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (!b) {
          reject(new Error('Failed to encode composition image. Try a slightly lower resolution.'));
          return;
        }
        resolve(b);
      },
      mime,
      quality
    );
  });

  const dataUrl = URL.createObjectURL(blob);
  const filename = buildExportFilename(
    project.websiteUrl,
    exportSettings.presetId,
    width,
    height,
    exportSettings.format
  );

  return {
    blob,
    dataUrl,
    filename,
    width,
    height,
  };
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1500);
}
