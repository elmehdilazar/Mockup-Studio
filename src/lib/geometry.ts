import { DEVICE_SPECS } from './deviceSpecs';
import type {
  DeviceKind,
  DeviceTransform,
  ExportAspectRatio,
  ScreenshotFitMode,
} from '../types/mockup';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ImageDrawPlacement {
  sx: number;
  sy: number;
  sWidth: number;
  sHeight: number;
  dx: number;
  dy: number;
  dWidth: number;
  dHeight: number;
}

/**
 * Computes source & destination rects for drawing a screenshot inside a curved device screen
 * without distortion, supporting 'cover' (crop-to-fill) and 'contain' (fit) modes plus user pan/zoom.
 */
export function computeScreenshotPlacement(
  imgWidth: number,
  imgHeight: number,
  targetRect: Rect,
  fitMode: ScreenshotFitMode,
  cropOffsetX = 0,
  cropOffsetY = 0,
  cropZoom = 1
): ImageDrawPlacement {
  if (imgWidth <= 0 || imgHeight <= 0 || targetRect.width <= 0 || targetRect.height <= 0) {
    return {
      sx: 0,
      sy: 0,
      sWidth: Math.max(1, imgWidth),
      sHeight: Math.max(1, imgHeight),
      dx: targetRect.x,
      dy: targetRect.y,
      dWidth: targetRect.width,
      dHeight: targetRect.height,
    };
  }

  const safeZoom = Math.max(1, Math.min(3, cropZoom));
  const clampedPanX = Math.max(-1, Math.min(1, cropOffsetX));
  const clampedPanY = Math.max(-1, Math.min(1, cropOffsetY));

  const imgAspect = imgWidth / imgHeight;
  const targetAspect = targetRect.width / targetRect.height;

  if (fitMode === 'contain') {
    let dWidth = targetRect.width;
    let dHeight = targetRect.height;

    if (imgAspect > targetAspect) {
      dWidth = targetRect.width * safeZoom;
      dHeight = dWidth / imgAspect;
    } else {
      dHeight = targetRect.height * safeZoom;
      dWidth = dHeight * imgAspect;
    }

    const overflowX = Math.max(0, dWidth - targetRect.width);
    const overflowY = Math.max(0, dHeight - targetRect.height);

    const dx = targetRect.x + (targetRect.width - dWidth) / 2 - clampedPanX * (overflowX / 2);
    const dy = targetRect.y + (targetRect.height - dHeight) / 2 - clampedPanY * (overflowY / 2);

    return {
      sx: 0,
      sy: 0,
      sWidth: imgWidth,
      sHeight: imgHeight,
      dx,
      dy,
      dWidth,
      dHeight,
    };
  }

  // 'cover' mode: align to top-center by default for websites so hero header is visible!
  let sWidth = imgWidth;
  let sHeight = imgHeight;

  if (imgAspect > targetAspect) {
    sWidth = imgHeight * targetAspect;
  } else {
    sHeight = imgWidth / targetAspect;
  }

  sWidth = sWidth / safeZoom;
  sHeight = sHeight / safeZoom;

  const maxShiftX = Math.max(0, imgWidth - sWidth);
  const maxShiftY = Math.max(0, imgHeight - sHeight);

  // Horizontal defaults to centered; vertical defaults to top (0) when cropOffsetY === 0,
  // shifting smoothly across the captured height as cropOffsetY moves in [-1, 1]
  const sx = (maxShiftX / 2) * (1 + clampedPanX);
  const syNormalized = (clampedPanY + 1) / 2; // default cropOffsetY=0 -> 0.5, wait: for websites top-alignment is best!
  // Let's map cropOffsetY = 0 -> top (0) when image is taller than viewport, and allow shifting up/down smoothly:
  const sy =
    clampedPanY >= 0
      ? maxShiftY * clampedPanY * 0.5
      : Math.max(0, maxShiftY * 0.5 + maxShiftY * clampedPanY * 0.5);

  void syNormalized;

  return {
    sx: Math.max(0, Math.min(imgWidth - sWidth, sx)),
    sy: Math.max(0, Math.min(imgHeight - sHeight, sy)),
    sWidth,
    sHeight,
    dx: targetRect.x,
    dy: targetRect.y,
    dWidth: targetRect.width,
    dHeight: targetRect.height,
  };
}

/**
 * Computes the axis-aligned bounding box of all visible devices in stage coordinates.
 */
export function computeCompositionBounds(devices: Record<DeviceKind, DeviceTransform>): Rect | null {
  const visible = (Object.values(devices) as DeviceTransform[]).filter((d) => d.visible);
  if (visible.length === 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const dev of visible) {
    const spec = DEVICE_SPECS[dev.id];
    const w = spec.baseWidth * dev.scale;
    const h = spec.baseHeight * dev.scale;
    const rad = (dev.rotation * Math.PI) / 180;
    const cos = Math.abs(Math.cos(rad));
    const sin = Math.abs(Math.sin(rad));
    const rotW = w * cos + h * sin;
    const rotH = w * sin + h * cos;

    // Rotation in Konva with default top-left pivot or center pivot:
    // We use center pivot in rendering/Stage so rotation is intuitive around device center!
    const cx = dev.x + w / 2;
    const cy = dev.y + h / 2;

    minX = Math.min(minX, cx - rotW / 2);
    minY = Math.min(minY, cy - rotH / 2);
    maxX = Math.max(maxX, cx + rotW / 2);
    maxY = Math.max(maxY, cy + rotH / 2);
  }

  return {
    x: minX,
    y: minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  };
}

/**
 * Computes a transform (scale & offset) to fit the composition inside an export canvas
 * with padding so no device is ever cropped regardless of output resolution or aspect ratio.
 */
export function computeExportFitTransform(
  compositionBounds: Rect,
  exportWidth: number,
  exportHeight: number,
  paddingFraction = 0.06
): { scale: number; offsetX: number; offsetY: number } {
  const safePad = Math.max(0, Math.min(0.25, paddingFraction));
  const availW = exportWidth * (1 - safePad * 2);
  const availH = exportHeight * (1 - safePad * 2);

  const scale = Math.min(availW / compositionBounds.width, availH / compositionBounds.height);
  const renderedW = compositionBounds.width * scale;
  const renderedH = compositionBounds.height * scale;

  const offsetX = (exportWidth - renderedW) / 2 - compositionBounds.x * scale;
  const offsetY = (exportHeight - renderedH) / 2 - compositionBounds.y * scale;

  return { scale, offsetX, offsetY };
}

export function getAspectDimensions(baseWidth: number, aspect: ExportAspectRatio): { width: number; height: number } {
  switch (aspect) {
    case '16:9':
      return { width: baseWidth, height: Math.round((baseWidth * 9) / 16) };
    case '4:3':
      return { width: baseWidth, height: Math.round((baseWidth * 3) / 4) };
    case '1:1':
      return { width: baseWidth, height: baseWidth };
    case '9:16':
      return { width: Math.round((baseWidth * 9) / 16), height: baseWidth };
  }
}

export function buildExportFilename(websiteUrl: string, presetId: string, width: number, height: number, format: string): string {
  let slug = 'website';
  try {
    const normalized = /^https?:\/\//i.test(websiteUrl.trim()) ? websiteUrl.trim() : `https://${websiteUrl.trim()}`;
    const host = new URL(normalized).hostname.replace(/^www\./i, '');
    slug = host.replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'website';
  } catch {
    slug = 'website';
  }

  const resTag = presetId === 'custom' ? `${width}x${height}` : presetId;
  return `mockup-${slug}-${resTag}.${format}`;
}

export function isValidPublicUrlInput(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (/^(javascript|data|file|ftp|blob|about):/i.test(trimmed)) return false;
  try {
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const u = new URL(withScheme);
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname.includes('.');
  } catch {
    return false;
  }
}

export interface SnapGuide {
  orientation: 'vertical' | 'horizontal';
  position: number;
}

/**
 * Calculates snap position and alignment guide lines when dragging a device on the 1920x1080 stage.
 */
export function computeSnapAlignment(
  movingId: DeviceKind,
  rawX: number,
  rawY: number,
  devices: Record<DeviceKind, DeviceTransform>,
  stageWidth: number,
  stageHeight: number,
  threshold = 10
): { x: number; y: number; guides: SnapGuide[] } {
  const moving = devices[movingId];
  const spec = DEVICE_SPECS[movingId];
  const w = spec.baseWidth * moving.scale;
  const h = spec.baseHeight * moving.scale;

  const verticalTargets = [stageWidth / 2];
  const horizontalTargets = [stageHeight / 2];

  for (const other of Object.values(devices) as DeviceTransform[]) {
    if (other.id === movingId || !other.visible) continue;
    const os = DEVICE_SPECS[other.id];
    const ow = os.baseWidth * other.scale;
    const oh = os.baseHeight * other.scale;
    verticalTargets.push(other.x, other.x + ow / 2, other.x + ow);
    horizontalTargets.push(other.y, other.y + oh / 2, other.y + oh);
  }

  let snappedX = rawX;
  let snappedY = rawY;
  const guides: SnapGuide[] = [];

  // Check left, center, right edges of moving box
  let bestDx = threshold + 1;
  let bestVGuide: number | null = null;
  for (const target of verticalTargets) {
    for (const anchorOffset of [0, w / 2, w]) {
      const diff = Math.abs(rawX + anchorOffset - target);
      if (diff < bestDx) {
        bestDx = diff;
        snappedX = target - anchorOffset;
        bestVGuide = target;
      }
    }
  }
  if (bestVGuide !== null) {
    guides.push({ orientation: 'vertical', position: bestVGuide });
  }

  let bestDy = threshold + 1;
  let bestHGuide: number | null = null;
  for (const target of horizontalTargets) {
    for (const anchorOffset of [0, h / 2, h]) {
      const diff = Math.abs(rawY + anchorOffset - target);
      if (diff < bestDy) {
        bestDy = diff;
        snappedY = target - anchorOffset;
        bestHGuide = target;
      }
    }
  }
  if (bestHGuide !== null) {
    guides.push({ orientation: 'horizontal', position: bestHGuide });
  }

  return { x: snappedX, y: snappedY, guides };
}
