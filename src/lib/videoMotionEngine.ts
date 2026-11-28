import type { DeviceKind, MockupProject, ScreenshotAsset } from '../types/mockup';
import type {
  CameraMovementId,
  SceneBackgroundStyle,
  TransitionTypeId,
  VideoProjectState,
  VideoScene,
  WebsiteAnalysis,
} from '../types/video';
import { getAssetSegments, resolveProjectScreenshotsForVariant } from './screenshotExport';
import {
  applyEasing,
  computeMultiSegmentVisibleSlices,
  resolveActiveSceneAtTime,
} from './videoStoryboard';

export interface LoadedDeviceMedia {
  device: DeviceKind;
  totalWidth: number;
  totalHeight: number;
  segments: Array<{
    image: HTMLImageElement;
    width: number;
    height: number;
    offsetY: number;
  }>;
}

export interface LoadedVideoMediaBank {
  devices: Partial<Record<DeviceKind, LoadedDeviceMedia>>;
  veoVideos: Record<string, HTMLVideoElement>;
}

function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function loadVideoEl(src: string): Promise<HTMLVideoElement | null> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.crossOrigin = 'anonymous';
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    const onReady = () => {
      cleanup();
      resolve(video);
    };
    const onErr = () => {
      cleanup();
      resolve(null);
    };
    const cleanup = () => {
      video.removeEventListener('loadeddata', onReady);
      video.removeEventListener('error', onErr);
    };
    video.addEventListener('loadeddata', onReady);
    video.addEventListener('error', onErr);
    video.src = src;
    video.load();
  });
}

/**
 * Resolves the richest available screenshot asset per device (preferring full-page captures
 * so scrolling scenes have complete vertical coverage, falling back cleanly to viewport/uploads).
 */
export function resolveBestScreenshotsForVideo(
  project: MockupProject
): Partial<Record<DeviceKind, ScreenshotAsset>> {
  const full = resolveProjectScreenshotsForVariant(project, 'fullPage');
  const vp = resolveProjectScreenshotsForVariant(project, 'viewport');
  const result: Partial<Record<DeviceKind, ScreenshotAsset>> = {};
  for (const d of ['desktop', 'laptop', 'tablet', 'smartphone'] as DeviceKind[]) {
    result[d] = full[d] || vp[d] || project.screenshots[d];
  }
  return result;
}

export async function preloadVideoMediaBank(
  project: MockupProject,
  scenes: VideoScene[]
): Promise<LoadedVideoMediaBank> {
  const best = resolveBestScreenshotsForVideo(project);
  const bank: LoadedVideoMediaBank = { devices: {}, veoVideos: {} };

  const deviceTasks = (['desktop', 'laptop', 'tablet', 'smartphone'] as DeviceKind[]).map(
    async (device) => {
      const asset = best[device];
      if (!asset?.dataUrl) return;
      const segs = getAssetSegments(asset);
      const loadedSegs: LoadedDeviceMedia['segments'] = [];
      let runningOffset = 0;

      for (const seg of segs) {
        const img = await loadImg(seg.dataUrl);
        if (!img || img.naturalWidth === 0 || img.naturalHeight === 0) continue;
        const w = seg.width || img.naturalWidth;
        const h = seg.height || img.naturalHeight;
        const offsetY = typeof seg.offsetY === 'number' ? seg.offsetY : runningOffset;
        loadedSegs.push({ image: img, width: w, height: h, offsetY });
        runningOffset = offsetY + h;
      }

      if (loadedSegs.length > 0) {
        const totalHeight = loadedSegs.reduce((acc, s) => acc + s.height, 0);
        bank.devices[device] = {
          device,
          totalWidth: loadedSegs[0].width,
          totalHeight,
          segments: loadedSegs,
        };
      }
    }
  );

  const veoTasks = scenes
    .filter((s) => s.renderEngine === 'veo' && s.veoClipUrl)
    .map(async (s) => {
      if (!s.veoClipUrl) return;
      const vid = await loadVideoEl(s.veoClipUrl);
      if (vid) {
        bank.veoVideos[s.id] = vid;
      }
    });

  await Promise.all([...deviceTasks, ...veoTasks]);
  return bank;
}

function getPrimaryMedia(
  bank: LoadedVideoMediaBank,
  preferred: DeviceKind = 'desktop'
): LoadedDeviceMedia | null {
  return (
    bank.devices[preferred] ||
    bank.devices.desktop ||
    bank.devices.laptop ||
    bank.devices.tablet ||
    bank.devices.smartphone ||
    null
  );
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = (hex || '#2563EB').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0');
  const r = parseInt(full.slice(0, 2), 16) || 37;
  const g = parseInt(full.slice(2, 4), 16) || 99;
  const b = parseInt(full.slice(4, 6), 16) || 235;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/**
 * Composites ONLY the visible slice(s) of a single- or multi-segment (>4000px) capture
 * cleanly inside a target rectangle without distorting aspect ratio or allocating oversized bitmaps.
 */
function drawSegmentedScreenshot(
  ctx: CanvasRenderingContext2D,
  media: LoadedDeviceMedia | null,
  destX: number,
  destY: number,
  destW: number,
  destH: number,
  scrollFraction: number, // 0..1
  zoom = 1,
  focusCenterXPct = 0.5
): void {
  if (!media || media.segments.length === 0) {
    ctx.fillStyle = '#181A22';
    ctx.fillRect(destX, destY, destW, destH);
    ctx.fillStyle = '#52525B';
    ctx.font = `600 ${Math.round(Math.max(14, destW * 0.024))}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Capture website to populate live screen', destX + destW / 2, destY + destH / 2);
    return;
  }

  // How many source pixels of width and height fit the destination box at this zoom
  const srcW = media.totalWidth / Math.max(1, zoom);
  const srcX = Math.max(
    0,
    Math.min(media.totalWidth - srcW, focusCenterXPct * media.totalWidth - srcW / 2)
  );
  const visibleSrcH = Math.min(media.totalHeight, srcW * (destH / Math.max(1, destW)));
  const maxScrollY = Math.max(0, media.totalHeight - visibleSrcH);
  const scrollY = Math.max(0, Math.min(maxScrollY, scrollFraction * maxScrollY));

  const slices = computeMultiSegmentVisibleSlices(media.segments, scrollY, visibleSrcH);

  ctx.save();
  ctx.beginPath();
  ctx.rect(destX, destY, destW, destH);
  ctx.clip();
  ctx.fillStyle = '#0F1117';
  ctx.fillRect(destX, destY, destW, destH);

  for (const slice of slices) {
    const seg = media.segments[slice.segmentIndex];
    if (!seg) continue;
    const dy = destY + slice.destYFraction * destH;
    const dh = slice.destHeightFraction * destH + 0.75; // subtle subpixel overlap prevents hairline seams
    ctx.drawImage(
      seg.image,
      srcX,
      slice.srcY,
      srcW,
      slice.srcHeight,
      destX,
      dy,
      destW,
      dh
    );
  }
  ctx.restore();
}

const studioBackdropCache = new Map<string, HTMLCanvasElement>();

function getCachedStudioBackdrop(
  w: number,
  h: number,
  style: SceneBackgroundStyle,
  primary: string,
  accent: string
): HTMLCanvasElement {
  const key = `${w}x${h}:${style}:${primary}:${accent}`;
  const existing = studioBackdropCache.get(key);
  if (existing) return existing;

  // Keep cache bounded so memory stays lean across resolution switches
  if (studioBackdropCache.size > 12) {
    const firstKey = studioBackdropCache.keys().next().value;
    if (firstKey) studioBackdropCache.delete(firstKey);
  }

  const off = document.createElement('canvas');
  off.width = w;
  off.height = h;
  const octx = off.getContext('2d', { alpha: false, willReadFrequently: true });
  if (!octx) return off;

  if (style === 'swiss-light') {
    octx.fillStyle = '#F5F4F0';
    octx.fillRect(0, 0, w, h);

    // Subtle Swiss architectural grid (single batched path)
    octx.strokeStyle = 'rgba(15, 23, 42, 0.055)';
    octx.lineWidth = Math.max(1, w / 1920);
    const cols = 12;
    const rows = 8;
    octx.beginPath();
    for (let i = 1; i < cols; i++) {
      const gx = (w / cols) * i;
      octx.moveTo(gx, 0);
      octx.lineTo(gx, h);
    }
    for (let j = 1; j < rows; j++) {
      const gy = (h / rows) * j;
      octx.moveTo(0, gy);
      octx.lineTo(w, gy);
    }
    octx.stroke();
    studioBackdropCache.set(key, off);
    return off;
  }

  // Dark studio base
  if (style === 'brand-gradient') {
    const grad = octx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#08090F');
    grad.addColorStop(0.55, hexToRgba(primary, 0.28));
    grad.addColorStop(1, '#090B12');
    octx.fillStyle = '#07080D';
    octx.fillRect(0, 0, w, h);
    octx.fillStyle = grad;
    octx.fillRect(0, 0, w, h);
  } else {
    octx.fillStyle = style === 'obsidian-grid' ? '#08090C' : '#0B0C10';
    octx.fillRect(0, 0, w, h);
  }

  // Volumetric ambient studio glow
  const glow1 = octx.createRadialGradient(
    w * 0.28,
    h * 0.22,
    0,
    w * 0.28,
    h * 0.22,
    Math.max(w, h) * 0.65
  );
  glow1.addColorStop(0, hexToRgba(primary, style === 'cinematic-glow' ? 0.28 : 0.16));
  glow1.addColorStop(1, 'rgba(0,0,0,0)');
  octx.fillStyle = glow1;
  octx.fillRect(0, 0, w, h);

  const glow2 = octx.createRadialGradient(
    w * 0.78,
    h * 0.82,
    0,
    w * 0.78,
    h * 0.82,
    Math.max(w, h) * 0.55
  );
  glow2.addColorStop(0, hexToRgba(accent, style === 'cinematic-glow' ? 0.2 : 0.1));
  glow2.addColorStop(1, 'rgba(0,0,0,0)');
  octx.fillStyle = glow2;
  octx.fillRect(0, 0, w, h);

  // Refined vignette
  const vig = octx.createRadialGradient(
    w / 2,
    h / 2,
    Math.min(w, h) * 0.35,
    w / 2,
    h / 2,
    Math.max(w, h) * 0.78
  );
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.45)');
  octx.fillStyle = vig;
  octx.fillRect(0, 0, w, h);

  studioBackdropCache.set(key, off);
  return off;
}

function drawStudioBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  style: SceneBackgroundStyle,
  analysis: WebsiteAnalysis | null,
  progress: number
): { isLight: boolean; primary: string; accent: string; fg: string; muted: string } {
  const primary = analysis?.brandColors.primary || '#2563EB';
  const accent = analysis?.brandColors.accent || '#38BDF8';
  const isLight = style === 'swiss-light';

  const backdrop = getCachedStudioBackdrop(w, h, style, primary, accent);
  ctx.drawImage(backdrop, 0, 0, w, h);

  if (isLight) {
    return { isLight: true, primary, accent, fg: '#0F172A', muted: '#475569' };
  }

  // Animated subtle architectural grid for obsidian-grid & cinematic-glow (single batched path)
  if (style === 'obsidian-grid' || style === 'cinematic-glow') {
    ctx.save();
    const spacing = Math.max(48, Math.round(Math.min(w, h) / 14));
    const offset = (progress * spacing * 0.4) % spacing;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.038)';
    ctx.lineWidth = Math.max(1, w / 1920);
    ctx.beginPath();
    for (let x = -spacing + offset; x < w + spacing; x += spacing) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let y = -spacing + offset * 0.5; y < h + spacing; y += spacing) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  return { isLight: false, primary, accent, fg: '#F8FAFC', muted: '#94A3B8' };
}

function applyCameraTransform(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  camera: CameraMovementId,
  progress: number
): void {
  const p = progress;
  let scale = 1;
  let tx = 0;
  let ty = 0;
  let rot = 0;

  switch (camera) {
    case 'dolly-in':
      scale = 1 + p * 0.055;
      break;
    case 'dolly-out':
      scale = 1.06 - p * 0.06;
      break;
    case 'pan-left':
      scale = 1.03;
      tx = w * (0.018 - p * 0.036);
      break;
    case 'pan-right':
      scale = 1.03;
      tx = w * (-0.018 + p * 0.036);
      break;
    case 'parallax-drift':
      scale = 1.02 + Math.sin(p * Math.PI) * 0.025;
      tx = Math.sin(p * Math.PI * 1.2) * w * 0.012;
      ty = -Math.sin(p * Math.PI) * h * 0.008;
      break;
    case 'orbital-tilt':
      scale = 1.03 + p * 0.03;
      rot = (0.5 - p) * 0.022;
      tx = (p - 0.5) * w * 0.016;
      break;
    case 'static':
    default:
      break;
  }

  ctx.translate(w / 2 + tx, h / 2 + ty);
  if (rot !== 0) ctx.rotate(rot);
  ctx.scale(scale, scale);
  ctx.translate(-w / 2, -h / 2);
}

function drawBrowserChromeFrame(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  domain: string,
  isLight: boolean,
  drawScreen: (sx: number, sy: number, sw: number, sh: number) => void
): void {
  const radius = Math.max(10, Math.round(w * 0.014));
  const barH = Math.max(26, Math.round(h * 0.052));

  ctx.save();
  // Studio contact shadow (capped blur radius for crisp look & fast 1080p/4K rendering)
  ctx.shadowColor = isLight ? 'rgba(15, 23, 42, 0.18)' : 'rgba(0, 0, 0, 0.62)';
  ctx.shadowBlur = Math.min(22, Math.max(12, w * 0.018));
  ctx.shadowOffsetY = Math.min(18, Math.max(8, h * 0.018));

  roundedRectPath(ctx, x, y, w, h, radius);
  ctx.fillStyle = isLight ? '#FFFFFF' : '#14161D';
  ctx.fill();
  ctx.restore();

  // Outer precision bezel
  ctx.save();
  roundedRectPath(ctx, x, y, w, h, radius);
  ctx.clip();

  // Top browser chrome bar
  ctx.fillStyle = isLight ? '#EAECEF' : '#1B1E28';
  ctx.fillRect(x, y, w, barH);

  // Traffic dots
  const dotR = Math.max(3.5, barH * 0.16);
  const dotY = y + barH / 2;
  const dotColors = isLight ? ['#CBD5E1', '#CBD5E1', '#CBD5E1'] : ['#3F3F46', '#3F3F46', '#3F3F46'];
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(x + barH * 0.65 + i * dotR * 3.1, dotY, dotR, 0, Math.PI * 2);
    ctx.fillStyle = dotColors[i];
    ctx.fill();
  }

  // Domain address bar
  const addrW = Math.min(w * 0.42, 420);
  const addrH = barH * 0.56;
  const addrX = x + (w - addrW) / 2;
  const addrY = y + (barH - addrH) / 2;
  roundedRectPath(ctx, addrX, addrY, addrW, addrH, addrH / 2);
  ctx.fillStyle = isLight ? 'rgba(255,255,255,0.85)' : 'rgba(9,10,14,0.65)';
  ctx.fill();

  ctx.fillStyle = isLight ? '#475569' : '#94A3B8';
  ctx.font = `500 ${Math.max(10, Math.round(barH * 0.34))}px "JetBrains Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(domain.slice(0, 38), x + w / 2, dotY + 0.5);

  // Screen content
  drawScreen(x, y + barH, w, h - barH);

  // Specular glass edge highlight
  const sheen = ctx.createLinearGradient(x, y, x + w * 0.45, y + h * 0.45);
  sheen.addColorStop(0, 'rgba(255,255,255,0.08)');
  sheen.addColorStop(0.5, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(x, y, w, h);

  ctx.restore();

  // Crisp hairline border
  roundedRectPath(ctx, x, y, w, h, radius);
  ctx.strokeStyle = isLight ? 'rgba(15, 23, 42, 0.12)' : 'rgba(255, 255, 255, 0.13)';
  ctx.lineWidth = Math.max(1, w / 1100);
  ctx.stroke();
}

function drawHardwareDevice(
  ctx: CanvasRenderingContext2D,
  kind: DeviceKind,
  cx: number,
  cy: number,
  targetWidth: number,
  media: LoadedDeviceMedia | null,
  scrollFraction: number,
  isLight: boolean
): void {
  ctx.save();
  ctx.shadowColor = isLight ? 'rgba(15,23,42,0.22)' : 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = Math.min(20, Math.max(10, targetWidth * 0.028));
  ctx.shadowOffsetY = Math.min(16, Math.max(8, targetWidth * 0.024));

  if (kind === 'desktop') {
    const w = targetWidth;
    const displayH = w * 0.58;
    const x = cx - w / 2;
    const y = cy - (displayH + w * 0.14) / 2;
    const bezel = Math.max(8, w * 0.022);
    const r = Math.max(10, w * 0.02);

    // Stand neck & base
    ctx.fillStyle = '#9CA3AF';
    ctx.fillRect(cx - w * 0.065, y + displayH - 2, w * 0.13, w * 0.11);
    roundedRectPath(ctx, cx - w * 0.16, y + displayH + w * 0.095, w * 0.32, w * 0.022, 6);
    ctx.fillStyle = '#CBD5E1';
    ctx.fill();

    // Monitor chassis
    roundedRectPath(ctx, x, y, w, displayH, r);
    ctx.fillStyle = '#111318';
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = isLight ? '#94A3B8' : 'rgba(255,255,255,0.22)';
    ctx.lineWidth = Math.max(1.5, w * 0.003);
    ctx.stroke();

    // Chin bar
    const chinH = displayH * 0.075;
    const sx = x + bezel;
    const sy = y + bezel;
    const sw = w - bezel * 2;
    const sh = displayH - bezel - chinH - bezel * 0.4;
    roundedRectPath(ctx, sx, sy, sw, sh, Math.max(4, r * 0.35));
    ctx.save();
    ctx.clip();
    drawSegmentedScreenshot(ctx, media, sx, sy, sw, sh, scrollFraction);
    ctx.restore();
  } else if (kind === 'laptop') {
    const w = targetWidth;
    const lidW = w * 0.82;
    const lidH = lidW * 0.64;
    const x = cx - lidW / 2;
    const y = cy - (lidH + w * 0.055) / 2;
    const bezel = Math.max(6, lidW * 0.026);
    const r = Math.max(8, lidW * 0.026);

    // Lid
    roundedRectPath(ctx, x, y, lidW, lidH, r);
    ctx.fillStyle = '#111318';
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = Math.max(1.2, w * 0.0028);
    ctx.stroke();

    // Base deck
    const deckH = Math.max(10, w * 0.036);
    roundedRectPath(ctx, cx - w / 2, y + lidH - 2, w, deckH, deckH * 0.45);
    const deckGrad = ctx.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
    deckGrad.addColorStop(0, '#94A3B8');
    deckGrad.addColorStop(0.5, '#E2E8F0');
    deckGrad.addColorStop(1, '#94A3B8');
    ctx.fillStyle = deckGrad;
    ctx.fill();

    const sx = x + bezel;
    const sy = y + bezel;
    const sw = lidW - bezel * 2;
    const sh = lidH - bezel * 1.9;
    roundedRectPath(ctx, sx, sy, sw, sh, Math.max(3, r * 0.3));
    ctx.save();
    ctx.clip();
    drawSegmentedScreenshot(ctx, media, sx, sy, sw, sh, scrollFraction);
    ctx.restore();
  } else if (kind === 'tablet') {
    const w = targetWidth;
    const h = w * 1.34;
    const x = cx - w / 2;
    const y = cy - h / 2;
    const bezel = Math.max(7, w * 0.05);
    const r = Math.max(12, w * 0.075);

    roundedRectPath(ctx, x, y, w, h, r);
    ctx.fillStyle = '#12141A';
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = Math.max(1.5, w * 0.006);
    ctx.stroke();

    const sx = x + bezel;
    const sy = y + bezel;
    const sw = w - bezel * 2;
    const sh = h - bezel * 2;
    roundedRectPath(ctx, sx, sy, sw, sh, Math.max(6, r * 0.5));
    ctx.save();
    ctx.clip();
    drawSegmentedScreenshot(ctx, media, sx, sy, sw, sh, scrollFraction);
    ctx.restore();
  } else {
    // smartphone
    const w = targetWidth;
    const h = w * 2.06;
    const x = cx - w / 2;
    const y = cy - h / 2;
    const bezel = Math.max(5, w * 0.055);
    const r = Math.max(16, w * 0.16);

    roundedRectPath(ctx, x, y, w, h, r);
    ctx.fillStyle = '#0D0E12';
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(255,255,255,0.26)';
    ctx.lineWidth = Math.max(1.5, w * 0.01);
    ctx.stroke();

    const sx = x + bezel;
    const sy = y + bezel;
    const sw = w - bezel * 2;
    const sh = h - bezel * 2;
    roundedRectPath(ctx, sx, sy, sw, sh, Math.max(10, r * 0.72));
    ctx.save();
    ctx.clip();
    drawSegmentedScreenshot(ctx, media, sx, sy, sw, sh, scrollFraction);
    ctx.restore();

    // Dynamic Island
    const islW = sw * 0.34;
    const islH = Math.max(6, sw * 0.072);
    roundedRectPath(ctx, cx - islW / 2, sy + islH * 0.65, islW, islH, islH / 2);
    ctx.fillStyle = '#050608';
    ctx.fill();
  }

  ctx.restore();
}

function drawEditorialOverlayCaption(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  title: string,
  subtitle: string,
  sceneNumber: number,
  primaryColor: string,
  isLight: boolean,
  progress: number,
  position: 'top-left' | 'bottom-left' | 'bottom-center' = 'bottom-left'
): void {
  if (!title && !subtitle) return;
  const enter = applyEasing(Math.min(1, progress * 3.5), 'expo-out');
  const exit = progress > 0.88 ? 1 - (progress - 0.88) / 0.12 : 1;
  const alpha = Math.max(0, Math.min(1, enter * exit));
  if (alpha <= 0.01) return;

  const padX = Math.round(w * 0.048);
  const padY = Math.round(h * 0.055);
  const titleSize = Math.round(Math.max(18, Math.min(w, h) * 0.032));
  const subSize = Math.round(Math.max(12, Math.min(w, h) * 0.017));

  ctx.save();
  ctx.globalAlpha = alpha;
  const slideY = (1 - enter) * 18;

  if (position === 'bottom-center') {
    const cy = h - padY * 1.1 + slideY;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = isLight ? '#0F172A' : '#F8FAFC';
    ctx.font = `700 ${titleSize}px "Plus Jakarta Sans", Inter, system-ui, sans-serif`;
    ctx.fillText(title.slice(0, 56), w / 2, cy - subSize * 1.25);

    ctx.fillStyle = isLight ? '#475569' : '#94A3B8';
    ctx.font = `500 ${subSize}px "JetBrains Mono", Inter, monospace`;
    ctx.fillText(subtitle.slice(0, 72), w / 2, cy);
  } else {
    const x = padX;
    const y = position === 'top-left' ? padY + slideY : h - padY * 1.05 + slideY;

    // Accent bar
    ctx.fillStyle = primaryColor;
    ctx.fillRect(x, position === 'top-left' ? y : y - titleSize - subSize * 1.6, Math.max(3, w * 0.0022), titleSize + subSize * 1.5);

    const textX = x + Math.max(14, w * 0.012);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    const topY = position === 'top-left' ? y : y - titleSize - subSize * 1.6;
    ctx.fillStyle = isLight ? '#64748B' : '#94A3B8';
    ctx.font = `600 ${Math.round(subSize * 0.8)}px "JetBrains Mono", monospace`;
    ctx.fillText(`0${sceneNumber} — ${subtitle.slice(0, 58)}`, textX, topY);

    ctx.fillStyle = isLight ? '#0F172A' : '#F8FAFC';
    ctx.font = `700 ${titleSize}px "Plus Jakarta Sans", Inter, system-ui, sans-serif`;
    ctx.fillText(title.slice(0, 54), textX, topY + subSize * 1.15);
  }

  ctx.restore();
}

/**
 * Renders one individual scene deterministically at local progress p in [0, 1].
 */
function renderSceneContent(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: VideoScene,
  localProgress: number,
  analysis: WebsiteAnalysis | null,
  bank: LoadedVideoMediaBank
): void {
  const eased = applyEasing(localProgress, scene.easing);
  const bgMeta = drawStudioBackground(ctx, w, h, scene.backgroundStyle, analysis, localProgress);
  const domain = analysis?.domain || 'website-showcase.com';
  const siteName = analysis?.siteName || scene.overlayTitle || 'Website Presentation';
  const desktopMedia = getPrimaryMedia(bank, scene.deviceFocus || 'desktop');

  // Hybrid Veo clip rendering when scene uses Google Veo and a generated clip is ready
  if (scene.renderEngine === 'veo' && bank.veoVideos[scene.id]) {
    const vid = bank.veoVideos[scene.id];
    const vw = vid.videoWidth || 1920;
    const vh = vid.videoHeight || 1080;
    const coverScale = Math.max(w / vw, h / vh);
    const dw = vw * coverScale;
    const dh = vh * coverScale;
    ctx.drawImage(vid, (w - dw) / 2, (h - dh) / 2, dw, dh);
    drawEditorialOverlayCaption(
      ctx,
      w,
      h,
      scene.overlayTitle,
      scene.overlaySubtitle,
      scene.sceneNumber,
      bgMeta.primary,
      false,
      localProgress,
      'bottom-left'
    );
    return;
  }

  ctx.save();
  applyCameraTransform(ctx, w, h, scene.cameraMovement, localProgress);

  const isVertical = h > w * 1.1;
  const isSquare = !isVertical && Math.abs(w - h) < w * 0.15;

  switch (scene.component) {
    case 'CinematicProjectIntro': {
      const ruleP = applyEasing(Math.min(1, localProgress * 2.2), 'expo-out');
      const titleP = applyEasing(Math.max(0, Math.min(1, (localProgress - 0.12) * 2.1)), 'quint-out');
      const subP = applyEasing(Math.max(0, Math.min(1, (localProgress - 0.3) * 2.2)), 'expo-out');

      // Subtle architectural frame hairlines
      const marginX = w * 0.08;
      const marginY = h * 0.12;
      ctx.strokeStyle = bgMeta.isLight ? 'rgba(15,23,42,0.14)' : 'rgba(255,255,255,0.12)';
      ctx.lineWidth = Math.max(1, w / 1600);
      ctx.beginPath();
      ctx.moveTo(marginX, marginY);
      ctx.lineTo(marginX + (w - marginX * 2) * ruleP, marginY);
      ctx.moveTo(w - marginX, h - marginY);
      ctx.lineTo(w - marginX - (w - marginX * 2) * ruleP, h - marginY);
      ctx.stroke();

      // Brand palette swatch strip
      const swatches = analysis?.brandColors.swatches?.slice(0, 4) || [bgMeta.primary, bgMeta.accent];
      const swSize = Math.max(10, Math.round(Math.min(w, h) * 0.014));
      const swGap = swSize * 0.7;
      const totalSwW = swatches.length * swSize + (swatches.length - 1) * swGap;
      ctx.save();
      ctx.globalAlpha = ruleP;
      swatches.forEach((hex, idx) => {
        roundedRectPath(
          ctx,
          w / 2 - totalSwW / 2 + idx * (swSize + swGap),
          h * 0.36 - swSize / 2,
          swSize,
          swSize,
          swSize * 0.28
        );
        ctx.fillStyle = hex;
        ctx.fill();
      });
      ctx.restore();

      // Masked display title reveal (generous vertical aperture so descenders like g/y/p never clip)
      const headlineSize = Math.round(Math.min(w, h) * (isVertical ? 0.082 : 0.088));
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, h * 0.40, w, headlineSize * 1.9);
      ctx.clip();
      ctx.globalAlpha = titleP;
      ctx.fillStyle = bgMeta.fg;
      ctx.font = `700 ${headlineSize}px "Plus Jakarta Sans", Inter, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        (scene.overlayTitle || siteName).slice(0, 32),
        w / 2,
        h * 0.485 + (1 - titleP) * headlineSize * 0.72
      );
      ctx.restore();

      // Subtitle & domain
      ctx.save();
      ctx.globalAlpha = subP;
      const subSize = Math.round(Math.min(w, h) * 0.024);
      ctx.fillStyle = bgMeta.muted;
      ctx.font = `500 ${subSize}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        (scene.overlaySubtitle || domain).slice(0, 62),
        w / 2,
        h * 0.58 + (1 - subP) * 16
      );
      ctx.restore();

      // Top/bottom editorial indices
      ctx.save();
      ctx.globalAlpha = ruleP * 0.7;
      ctx.fillStyle = bgMeta.muted;
      ctx.font = `500 ${Math.max(11, Math.round(Math.min(w, h) * 0.014))}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'left';
      ctx.fillText('WEBSITE PRESENTATION REEL', marginX, marginY - 14);
      ctx.textAlign = 'right';
      ctx.fillText(domain.toUpperCase(), w - marginX, h - marginY + 22);
      ctx.restore();
      break;
    }

    case 'WebsiteBuildReveal': {
      // Phase 1 (0..0.48): Stylized blueprint wireframe containers assemble sequentially
      // Phase 2 (0.48..0.85): Optical scanline wipe transforms wireframe -> real captured website
      // Phase 3 (0.85..1.0): Full live homepage settle
      const fw = w * (isVertical ? 0.88 : isSquare ? 0.84 : 0.76);
      const fh = Math.min(h * (isVertical ? 0.56 : 0.74), fw * 0.62);
      const fx = (w - fw) / 2;
      const fy = (h - fh) / 2 - h * 0.03;

      const frameP = applyEasing(Math.min(1, localProgress / 0.16), 'expo-out');
      const navP = applyEasing(Math.max(0, Math.min(1, (localProgress - 0.1) / 0.16)), 'expo-out');
      const heroTextP = applyEasing(Math.max(0, Math.min(1, (localProgress - 0.2) / 0.18)), 'expo-out');
      const heroMediaP = applyEasing(Math.max(0, Math.min(1, (localProgress - 0.28) / 0.18)), 'quint-out');
      const cardsP = applyEasing(Math.max(0, Math.min(1, (localProgress - 0.36) / 0.18)), 'expo-out');
      const revealWipe = applyEasing(Math.max(0, Math.min(1, (localProgress - 0.5) / 0.36)), 'cubic-in-out');

      ctx.save();
      ctx.globalAlpha = frameP;
      const scaleIn = 0.94 + frameP * 0.06;
      ctx.translate(w / 2, h / 2);
      ctx.scale(scaleIn, scaleIn);
      ctx.translate(-w / 2, -h / 2);

      drawBrowserChromeFrame(ctx, fx, fy, fw, fh, domain, bgMeta.isLight, (sx, sy, sw, sh) => {
        // Stylized wireframe blueprint background
        ctx.fillStyle = bgMeta.isLight ? '#F8FAFC' : '#0D1018';
        ctx.fillRect(sx, sy, sw, sh);

        // Blueprint drafting grid inside viewport
        ctx.strokeStyle = hexToRgba(bgMeta.primary, 0.14);
        ctx.lineWidth = 1;
        const step = Math.max(24, Math.round(sw / 16));
        for (let gx = sx; gx < sx + sw; gx += step) {
          ctx.beginPath();
          ctx.moveTo(gx, sy);
          ctx.lineTo(gx, sy + sh);
          ctx.stroke();
        }
        for (let gy = sy; gy < sy + sh; gy += step) {
          ctx.beginPath();
          ctx.moveTo(sx, gy);
          ctx.lineTo(sx + sw, gy);
          ctx.stroke();
        }

        // 1. Wireframe Navbar sliding in
        const navH = sh * 0.1;
        ctx.save();
        ctx.globalAlpha = navP;
        const navOffset = (1 - navP) * -navH;
        ctx.fillStyle = hexToRgba(bgMeta.primary, 0.12);
        ctx.fillRect(sx, sy + navOffset, sw, navH);
        ctx.strokeStyle = hexToRgba(bgMeta.primary, 0.45);
        ctx.strokeRect(sx + 0.5, sy + navOffset + 0.5, sw - 1, navH - 1);

        // Brand block & nav pill skeletons (count reflects real navLinks if available)
        const navCount = Math.max(3, Math.min(5, analysis?.navLinks.length || 4));
        roundedRectPath(ctx, sx + sw * 0.05, sy + navOffset + navH * 0.3, sw * 0.12, navH * 0.4, 4);
        ctx.fillStyle = hexToRgba(bgMeta.primary, 0.55);
        ctx.fill();
        for (let i = 0; i < navCount; i++) {
          roundedRectPath(
            ctx,
            sx + sw * 0.48 + i * sw * 0.095,
            sy + navOffset + navH * 0.36,
            sw * 0.068,
            navH * 0.28,
            4
          );
          ctx.fillStyle = bgMeta.isLight ? 'rgba(15,23,42,0.18)' : 'rgba(255,255,255,0.22)';
          ctx.fill();
        }
        ctx.restore();

        // 2. Hero Typography & CTA Wireframe
        ctx.save();
        ctx.globalAlpha = heroTextP;
        const heroY = sy + navH + sh * 0.08;
        const slideX = (1 - heroTextP) * -28;
        // Headline bars
        roundedRectPath(ctx, sx + sw * 0.06 + slideX, heroY, sw * 0.42, sh * 0.065, 6);
        ctx.fillStyle = hexToRgba(bgMeta.fg, 0.22);
        ctx.fill();
        roundedRectPath(ctx, sx + sw * 0.06 + slideX, heroY + sh * 0.09, sw * 0.32, sh * 0.055, 6);
        ctx.fillStyle = hexToRgba(bgMeta.fg, 0.16);
        ctx.fill();
        // Subcopy lines
        roundedRectPath(ctx, sx + sw * 0.06 + slideX, heroY + sh * 0.18, sw * 0.36, sh * 0.025, 4);
        ctx.fillStyle = hexToRgba(bgMeta.muted, 0.35);
        ctx.fill();
        // CTA button wireframe
        roundedRectPath(ctx, sx + sw * 0.06 + slideX, heroY + sh * 0.25, sw * 0.16, sh * 0.065, 8);
        ctx.fillStyle = bgMeta.primary;
        ctx.fill();
        ctx.restore();

        // 3. Hero Media Container Wireframe
        ctx.save();
        ctx.globalAlpha = heroMediaP;
        const mX = sx + sw * 0.54;
        const mY = heroY - sh * 0.01 + (1 - heroMediaP) * 24;
        const mW = sw * 0.4;
        const mH = sh * 0.34;
        roundedRectPath(ctx, mX, mY, mW, mH, 10);
        ctx.fillStyle = hexToRgba(bgMeta.accent, 0.14);
        ctx.fill();
        ctx.strokeStyle = hexToRgba(bgMeta.accent, 0.55);
        ctx.stroke();
        // Cross diagonals inside wireframe media box
        ctx.beginPath();
        ctx.moveTo(mX + 10, mY + 10);
        ctx.lineTo(mX + mW - 10, mY + mH - 10);
        ctx.moveTo(mX + mW - 10, mY + 10);
        ctx.lineTo(mX + 10, mY + mH - 10);
        ctx.strokeStyle = hexToRgba(bgMeta.accent, 0.24);
        ctx.stroke();
        ctx.restore();

        // 4. Lower 3-column section cards assembling
        ctx.save();
        ctx.globalAlpha = cardsP;
        const cY = sy + sh * 0.62;
        const cGap = sw * 0.028;
        const cW = (sw * 0.88 - cGap * 2) / 3;
        const cH = sh * 0.28;
        for (let i = 0; i < 3; i++) {
          const stagger = applyEasing(Math.max(0, Math.min(1, (cardsP - i * 0.12) / 0.7)), 'expo-out');
          const cx = sx + sw * 0.06 + i * (cW + cGap);
          const cy = cY + (1 - stagger) * 32;
          roundedRectPath(ctx, cx, cy, cW, cH, 8);
          ctx.fillStyle = hexToRgba(bgMeta.fg, 0.06);
          ctx.fill();
          ctx.strokeStyle = hexToRgba(bgMeta.primary, 0.35);
          ctx.stroke();
        }
        ctx.restore();

        // 5. Seamless Wipe Reveal into REAL Captured Homepage!
        if (revealWipe > 0.005) {
          const revealH = sh * revealWipe;
          ctx.save();
          ctx.beginPath();
          ctx.rect(sx, sy, sw, revealH);
          ctx.clip();
          drawSegmentedScreenshot(ctx, desktopMedia, sx, sy, sw, sh, 0);
          ctx.restore();

          // Luminous laser scanline at the boundary during active wipe
          if (revealWipe < 0.995) {
            const scanY = sy + revealH;
            const scanGrad = ctx.createLinearGradient(sx, scanY - 22, sx, scanY + 6);
            scanGrad.addColorStop(0, 'rgba(0,0,0,0)');
            scanGrad.addColorStop(0.85, hexToRgba(bgMeta.accent, 0.65));
            scanGrad.addColorStop(1, '#FFFFFF');
            ctx.fillStyle = scanGrad;
            ctx.fillRect(sx, scanY - 22, sw, 26);
          }
        }
      });

      ctx.restore();

      drawEditorialOverlayCaption(
        ctx,
        w,
        h,
        scene.overlayTitle,
        scene.overlaySubtitle,
        scene.sceneNumber,
        bgMeta.primary,
        bgMeta.isLight,
        localProgress,
        'bottom-left'
      );
      break;
    }

    case 'HeroSectionReveal': {
      const fw = w * (isVertical ? 0.9 : isSquare ? 0.84 : 0.78);
      const fh = Math.min(h * (isVertical ? 0.56 : 0.74), fw * 0.62);
      const fx = (w - fw) / 2;
      const fy = (h - fh) / 2 - h * 0.025;

      const enter = applyEasing(Math.min(1, localProgress * 2.4), 'quint-out');
      const scrollStart = scene.scrollStartPct ?? 0;
      const scrollEnd = scene.scrollEndPct ?? 0.14;
      const scrollF = scrollStart + (scrollEnd - scrollStart) * eased;

      ctx.save();
      ctx.globalAlpha = enter;
      drawBrowserChromeFrame(ctx, fx, fy + (1 - enter) * 28, fw, fh, domain, bgMeta.isLight, (sx, sy, sw, sh) => {
        drawSegmentedScreenshot(ctx, desktopMedia, sx, sy, sw, sh, scrollF, 1 + eased * 0.04);
      });
      ctx.restore();

      // Floating glass callout badge (real CTA or font info)
      const badgeP = applyEasing(Math.max(0, Math.min(1, (localProgress - 0.22) * 2.5)), 'expo-out');
      if (badgeP > 0.02) {
        const bw = Math.min(w * 0.26, 300);
        const bh = Math.max(54, h * 0.072);
        const bx = fx + fw - bw * 0.88;
        const by = fy + fh - bh * 1.35 + (1 - badgeP) * 18;
        ctx.save();
        ctx.globalAlpha = badgeP;
        roundedRectPath(ctx, bx, by, bw, bh, 12);
        ctx.fillStyle = bgMeta.isLight ? 'rgba(255,255,255,0.92)' : 'rgba(15,17,24,0.88)';
        ctx.fill();
        ctx.strokeStyle = hexToRgba(bgMeta.primary, 0.55);
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = bgMeta.primary;
        ctx.beginPath();
        ctx.arc(bx + 20, by + bh / 2, 5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = bgMeta.isLight ? '#0F172A' : '#F8FAFC';
        ctx.font = `600 ${Math.max(12, Math.round(bh * 0.26))}px Inter, sans-serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          (analysis?.typography.headingFont || 'Live Interface').slice(0, 22),
          bx + 36,
          by + bh * 0.36
        );
        ctx.fillStyle = bgMeta.muted;
        ctx.font = `500 ${Math.max(10, Math.round(bh * 0.2))}px "JetBrains Mono", monospace`;
        ctx.fillText(
          `${analysis?.viewportWidth || 1920}px · ${analysis?.brandColors.primary || bgMeta.primary}`,
          bx + 36,
          by + bh * 0.68
        );
        ctx.restore();
      }

      drawEditorialOverlayCaption(
        ctx,
        w,
        h,
        scene.overlayTitle,
        scene.overlaySubtitle,
        scene.sceneNumber,
        bgMeta.primary,
        bgMeta.isLight,
        localProgress,
        'bottom-left'
      );
      break;
    }

    case 'TypographyAnimation': {
      // Brand Palette Swatches + Typography Specimen card
      const padX = w * 0.08;
      const topY = h * 0.14;
      const enter = applyEasing(Math.min(1, localProgress * 2.2), 'expo-out');
      const swatches = analysis?.brandColors.swatches?.slice(0, 5) || [
        bgMeta.primary,
        bgMeta.accent,
        '#0F172A',
        '#1E293B',
        '#F8FAFC',
      ];

      ctx.save();
      ctx.globalAlpha = enter;

      // Left column: Kinetic Type Specimen
      ctx.fillStyle = bgMeta.muted;
      ctx.font = `600 ${Math.max(12, Math.round(Math.min(w, h) * 0.015))}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('BRAND TYPOGRAPHY & COLOR SYSTEM', padX, topY);

      const specimenSize = Math.round(Math.min(w, h) * (isVertical ? 0.14 : 0.18));
      ctx.fillStyle = bgMeta.fg;
      ctx.font = `700 ${specimenSize}px "Plus Jakarta Sans", Inter, sans-serif`;
      ctx.fillText('Aa', padX, topY + h * 0.05 + (1 - enter) * 24);

      const fontNameSize = Math.round(Math.min(w, h) * 0.042);
      ctx.font = `700 ${fontNameSize}px "Plus Jakarta Sans", Inter, sans-serif`;
      ctx.fillText(
        (analysis?.typography.headingFont || 'Modern Grotesque').slice(0, 26),
        padX,
        topY + h * 0.08 + specimenSize
      );

      ctx.fillStyle = bgMeta.muted;
      ctx.font = `400 ${Math.round(fontNameSize * 0.48)}px Inter, sans-serif`;
      ctx.fillText(
        `Body: ${analysis?.typography.bodyFont || 'Inter'} · ${(analysis?.typography.heroHeadline || siteName).slice(0, 44)}`,
        padX,
        topY + h * 0.1 + specimenSize + fontNameSize
      );

      // Right / Bottom: Animated Brand Color Swatch Cards
      const swY = isVertical ? h * 0.56 : h * 0.56;
      const swGap = w * 0.016;
      const swTotalW = w - padX * 2;
      const swW = (swTotalW - swGap * (swatches.length - 1)) / swatches.length;
      const swH = h * (isVertical ? 0.18 : 0.24);

      swatches.forEach((hex, idx) => {
        const cardP = applyEasing(Math.max(0, Math.min(1, (localProgress - 0.08 * idx) * 2.3)), 'quint-out');
        const sx = padX + idx * (swW + swGap);
        const sy = swY + (1 - cardP) * 36;
        ctx.save();
        ctx.globalAlpha = cardP;
        roundedRectPath(ctx, sx, sy, swW, swH, 14);
        ctx.fillStyle = hex;
        ctx.fill();
        ctx.strokeStyle = bgMeta.isLight ? 'rgba(15,23,42,0.12)' : 'rgba(255,255,255,0.18)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Hex label pill at bottom of swatch
        const pillH = Math.max(26, swH * 0.22);
        roundedRectPath(ctx, sx + 10, sy + swH - pillH - 10, swW - 20, pillH, 8);
        ctx.fillStyle = 'rgba(9, 10, 14, 0.72)';
        ctx.fill();
        ctx.fillStyle = '#F8FAFC';
        ctx.font = `600 ${Math.max(11, Math.round(pillH * 0.46))}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(hex.toUpperCase(), sx + swW / 2, sy + swH - pillH / 2 - 10);
        ctx.restore();
      });

      ctx.restore();
      break;
    }

    case 'WebsiteScroll': {
      const fw = w * (isVertical ? 0.9 : isSquare ? 0.84 : 0.76);
      const fh = Math.min(h * (isVertical ? 0.62 : 0.75), fw * 0.64);
      const fx = (w - fw) / 2;
      const fy = (h - fh) / 2 - h * 0.025;

      const sStart = scene.scrollStartPct ?? 0.06;
      const sEnd = scene.scrollEndPct ?? 0.95;
      const scrollFrac = sStart + (sEnd - sStart) * eased;

      drawBrowserChromeFrame(ctx, fx, fy, fw, fh, domain, bgMeta.isLight, (sx, sy, sw, sh) => {
        drawSegmentedScreenshot(ctx, desktopMedia, sx, sy, sw, sh, scrollFrac, 1.0);

        // Sleek scrollbar indicator on right edge of browser frame
        const trackH = sh - 24;
        const thumbH = Math.max(36, trackH * 0.18);
        const thumbY = sy + 12 + (trackH - thumbH) * scrollFrac;
        roundedRectPath(ctx, sx + sw - 9, thumbY, 4, thumbH, 2);
        ctx.fillStyle = hexToRgba(bgMeta.primary, 0.78);
        ctx.fill();
      });

      // Dynamic active section indicator from real website analysis
      let activeSectionTitle = scene.overlaySubtitle;
      if (analysis && analysis.sections.length > 0) {
        const matched = analysis.sections.reduce((best, sec) =>
          Math.abs(sec.yPct - scrollFrac) < Math.abs(best.yPct - scrollFrac) ? sec : best
        );
        if (matched?.title) {
          activeSectionTitle = `${matched.title} · ${Math.round(scrollFrac * 100)}% scroll`;
        }
      }

      drawEditorialOverlayCaption(
        ctx,
        w,
        h,
        scene.overlayTitle,
        activeSectionTitle,
        scene.sceneNumber,
        bgMeta.primary,
        bgMeta.isLight,
        localProgress,
        'bottom-left'
      );
      break;
    }

    case 'ImageMaskReveal': {
      const fw = w * (isVertical ? 0.88 : isSquare ? 0.84 : 0.8);
      const fh = Math.min(h * (isVertical ? 0.56 : 0.74), fw * 0.6);
      const fx = (w - fw) / 2;
      const fy = (h - fh) / 2 - h * 0.02;

      const maskP = applyEasing(Math.min(1, localProgress * 1.7), 'quint-out');
      const curW = fw * (0.2 + maskP * 0.8);
      const curH = fh * (0.35 + maskP * 0.65);
      const mx = (w - curW) / 2;
      const my = fy + (fh - curH) / 2;
      const rad = Math.max(12, (1 - maskP * 0.6) * 48);

      ctx.save();
      ctx.shadowColor = bgMeta.isLight ? 'rgba(15,23,42,0.16)' : 'rgba(0,0,0,0.6)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 12;
      roundedRectPath(ctx, mx, my, curW, curH, rad);
      ctx.fillStyle = '#111318';
      ctx.fill();
      ctx.restore();

      ctx.save();
      roundedRectPath(ctx, mx, my, curW, curH, rad);
      ctx.clip();
      drawSegmentedScreenshot(ctx, desktopMedia, fx, fy, fw, fh, eased * 0.16, 1.12 - maskP * 0.12);
      ctx.restore();

      roundedRectPath(ctx, mx, my, curW, curH, rad);
      ctx.strokeStyle = hexToRgba(bgMeta.primary, 0.45);
      ctx.lineWidth = 1.5;
      ctx.stroke();

      drawEditorialOverlayCaption(
        ctx,
        w,
        h,
        scene.overlayTitle,
        scene.overlaySubtitle,
        scene.sceneNumber,
        bgMeta.primary,
        bgMeta.isLight,
        localProgress,
        'bottom-left'
      );
      break;
    }

    case 'UIComponentHighlight': {
      const fw = w * (isVertical ? 0.88 : 0.74);
      const fh = Math.min(h * 0.68, fw * 0.6);
      const fx = (w - fw) / 2 - (isVertical ? 0 : w * 0.05);
      const fy = (h - fh) / 2 - h * 0.02;

      // Dimmed full-page backdrop context
      ctx.save();
      ctx.globalAlpha = 0.42;
      drawBrowserChromeFrame(ctx, fx, fy, fw, fh, domain, bgMeta.isLight, (sx, sy, sw, sh) => {
        drawSegmentedScreenshot(ctx, desktopMedia, sx, sy, sw, sh, (scene.highlightFocus?.yPct ?? 0.28) * 0.4);
      });
      ctx.restore();

      // Elevated crisp magnified UI component spotlight card
      const pop = applyEasing(Math.min(1, localProgress * 2.2), 'expo-out');
      const focus = scene.highlightFocus || {
        label: analysis?.ctaButtons[0] || 'UI Component',
        xPct: 0.5,
        yPct: 0.3,
        widthPct: 0.5,
        heightPct: 0.34,
      };
      const cw = w * (isVertical ? 0.78 : 0.46);
      const ch = cw * 0.56;
      const cx = (w - cw) / 2 + (isVertical ? 0 : w * 0.12);
      const cy = (h - ch) / 2 + (1 - pop) * 32;

      ctx.save();
      ctx.globalAlpha = pop;
      ctx.shadowColor = 'rgba(0,0,0,0.62)';
      ctx.shadowBlur = 20;
      ctx.shadowOffsetY = 14;
      roundedRectPath(ctx, cx, cy, cw, ch, 16);
      ctx.fillStyle = '#0F1117';
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = pop;
      roundedRectPath(ctx, cx, cy, cw, ch, 16);
      ctx.clip();
      drawSegmentedScreenshot(
        ctx,
        desktopMedia,
        cx,
        cy,
        cw,
        ch,
        Math.max(0, Math.min(0.85, focus.yPct + eased * 0.06)),
        1.55 + eased * 0.12,
        focus.xPct
      );
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = pop;
      roundedRectPath(ctx, cx, cy, cw, ch, 16);
      ctx.strokeStyle = bgMeta.primary;
      ctx.lineWidth = 2;
      ctx.stroke();

      // Callout tag
      const tagText = focus.label.slice(0, 28).toUpperCase();
      ctx.font = `600 ${Math.max(11, Math.round(Math.min(w, h) * 0.014))}px "JetBrains Mono", monospace`;
      const tagW = ctx.measureText(tagText).width + 26;
      const tagH = 28;
      roundedRectPath(ctx, cx + 16, cy - tagH / 2, tagW, tagH, 6);
      ctx.fillStyle = bgMeta.primary;
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tagText, cx + 16 + tagW / 2, cy);
      ctx.restore();

      drawEditorialOverlayCaption(
        ctx,
        w,
        h,
        scene.overlayTitle,
        scene.overlaySubtitle,
        scene.sceneNumber,
        bgMeta.primary,
        bgMeta.isLight,
        localProgress,
        'bottom-left'
      );
      break;
    }

    case 'DeviceTransition': {
      // Smooth 4-stage sequence: Desktop -> Laptop -> Tablet -> Smartphone
      const sequence: Array<{ kind: DeviceKind; label: string; spec: string }> = [
        { kind: 'desktop', label: 'Desktop', spec: '1920 × 1080' },
        { kind: 'laptop', label: 'Laptop', spec: '1440 × 900' },
        { kind: 'tablet', label: 'Tablet', spec: '768 × 1024' },
        { kind: 'smartphone', label: 'Smartphone', spec: '390 × 844' },
      ];
      const stageFloat = localProgress * sequence.length;
      const idx = Math.min(sequence.length - 1, Math.floor(stageFloat));
      const stageP = stageFloat - idx;
      const enterP = applyEasing(Math.min(1, stageP * 3), 'expo-out');
      const exitP = stageP > 0.78 && idx < sequence.length - 1 ? 1 - (stageP - 0.78) / 0.22 : 1;

      const active = sequence[idx];
      const media = getPrimaryMedia(bank, active.kind);
      const baseSize =
        active.kind === 'desktop'
          ? Math.min(w * 0.62, h * 0.96)
          : active.kind === 'laptop'
            ? Math.min(w * 0.56, h * 0.88)
            : active.kind === 'tablet'
              ? Math.min(w * 0.34, h * 0.52)
              : Math.min(w * 0.22, h * 0.34);

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, enterP * exitP));
      const slideOffset = (1 - enterP) * 48 - (1 - exitP) * 38;
      drawHardwareDevice(
        ctx,
        active.kind,
        w / 2 + slideOffset,
        h * 0.46,
        baseSize * (0.94 + enterP * 0.06),
        media,
        stageP * 0.22,
        bgMeta.isLight
      );
      ctx.restore();

      // Breakpoint indicator bar at top
      const pillGap = Math.max(12, w * 0.012);
      const pillW = Math.min(w * 0.16, 150);
      const totalBarW = sequence.length * pillW + (sequence.length - 1) * pillGap;
      const startX = (w - totalBarW) / 2;
      const barY = h * 0.065;
      sequence.forEach((item, i) => {
        const isCurrent = i === idx;
        roundedRectPath(ctx, startX + i * (pillW + pillGap), barY, pillW, 30, 8);
        ctx.fillStyle = isCurrent
          ? bgMeta.primary
          : bgMeta.isLight
            ? 'rgba(15,23,42,0.08)'
            : 'rgba(255,255,255,0.07)';
        ctx.fill();
        ctx.fillStyle = isCurrent ? '#FFFFFF' : bgMeta.muted;
        ctx.font = `600 12px "JetBrains Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(item.label, startX + i * (pillW + pillGap) + pillW / 2, barY + 15);
      });

      drawEditorialOverlayCaption(
        ctx,
        w,
        h,
        `${active.label} Breakpoint`,
        `${active.spec} · ${scene.overlaySubtitle}`,
        scene.sceneNumber,
        bgMeta.primary,
        bgMeta.isLight,
        localProgress,
        'bottom-left'
      );
      break;
    }

    case 'ResponsiveShowcase': {
      // Simultaneous staggered trio: Desktop center-left, Tablet right, Smartphone front-right
      const p1 = applyEasing(Math.min(1, localProgress * 2.4), 'expo-out');
      const p2 = applyEasing(Math.max(0, Math.min(1, (localProgress - 0.12) * 2.4)), 'expo-out');
      const p3 = applyEasing(Math.max(0, Math.min(1, (localProgress - 0.24) * 2.4)), 'expo-out');
      const syncScroll = eased * 0.35;

      const desktopW = isVertical ? w * 0.72 : Math.min(w * 0.48, h * 0.76);
      const tabletW = isVertical ? w * 0.34 : Math.min(w * 0.21, h * 0.34);
      const phoneW = isVertical ? w * 0.22 : Math.min(w * 0.125, h * 0.22);

      // Desktop
      ctx.save();
      ctx.globalAlpha = p1;
      drawHardwareDevice(
        ctx,
        'desktop',
        isVertical ? w * 0.5 : w * 0.36,
        isVertical ? h * 0.32 + (1 - p1) * 30 : h * 0.47 + (1 - p1) * 36,
        desktopW,
        getPrimaryMedia(bank, 'desktop'),
        syncScroll,
        bgMeta.isLight
      );
      ctx.restore();

      // Tablet
      ctx.save();
      ctx.globalAlpha = p2;
      drawHardwareDevice(
        ctx,
        'tablet',
        isVertical ? w * 0.35 : w * 0.69,
        isVertical ? h * 0.64 + (1 - p2) * 36 : h * 0.5 + (1 - p2) * 42,
        tabletW,
        getPrimaryMedia(bank, 'tablet'),
        syncScroll * 1.1,
        bgMeta.isLight
      );
      ctx.restore();

      // Smartphone
      ctx.save();
      ctx.globalAlpha = p3;
      drawHardwareDevice(
        ctx,
        'smartphone',
        isVertical ? w * 0.68 : w * 0.82,
        isVertical ? h * 0.66 + (1 - p3) * 44 : h * 0.54 + (1 - p3) * 50,
        phoneW,
        getPrimaryMedia(bank, 'smartphone'),
        syncScroll * 1.2,
        bgMeta.isLight
      );
      ctx.restore();

      drawEditorialOverlayCaption(
        ctx,
        w,
        h,
        scene.overlayTitle,
        scene.overlaySubtitle,
        scene.sceneNumber,
        bgMeta.primary,
        bgMeta.isLight,
        localProgress,
        'bottom-left'
      );
      break;
    }

    case 'MultiDeviceFinalReveal':
    default: {
      // Hero 4-Device Studio Tableau + Closing Lockup
      const enter = applyEasing(Math.min(1, localProgress * 1.9), 'quint-out');
      const dScroll = eased * 0.08;

      const monitorW = isVertical ? w * 0.72 : Math.min(w * 0.46, h * 0.72);
      const laptopW = isVertical ? w * 0.54 : monitorW * 0.66;
      const tabletW = isVertical ? w * 0.3 : monitorW * 0.36;
      const phoneW = isVertical ? w * 0.19 : monitorW * 0.21;

      const baseCy = isVertical ? h * 0.44 : h * 0.44;

      ctx.save();
      ctx.globalAlpha = enter;

      // Subtle floor horizon reflection glow
      const floorGrad = ctx.createRadialGradient(
        w / 2,
        baseCy + monitorW * 0.36,
        10,
        w / 2,
        baseCy + monitorW * 0.36,
        w * 0.42
      );
      floorGrad.addColorStop(0, hexToRgba(bgMeta.primary, bgMeta.isLight ? 0.14 : 0.24));
      floorGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = floorGrad;
      ctx.fillRect(0, baseCy, w, h - baseCy);

      // 1. Desktop Monitor (Center Back)
      drawHardwareDevice(
        ctx,
        'desktop',
        w * 0.5,
        baseCy + (1 - enter) * 20,
        monitorW,
        getPrimaryMedia(bank, 'desktop'),
        dScroll,
        bgMeta.isLight
      );

      // 2. Tablet (Left Mid)
      drawHardwareDevice(
        ctx,
        'tablet',
        w * 0.5 - monitorW * 0.46,
        baseCy + monitorW * 0.12 + (1 - enter) * 32,
        tabletW,
        getPrimaryMedia(bank, 'tablet'),
        dScroll,
        bgMeta.isLight
      );

      // 3. Laptop (Right Front)
      drawHardwareDevice(
        ctx,
        'laptop',
        w * 0.5 + monitorW * 0.42,
        baseCy + monitorW * 0.18 + (1 - enter) * 36,
        laptopW,
        getPrimaryMedia(bank, 'laptop'),
        dScroll,
        bgMeta.isLight
      );

      // 4. Smartphone (Left Front)
      drawHardwareDevice(
        ctx,
        'smartphone',
        w * 0.5 - monitorW * 0.34,
        baseCy + monitorW * 0.22 + (1 - enter) * 44,
        phoneW,
        getPrimaryMedia(bank, 'smartphone'),
        dScroll,
        bgMeta.isLight
      );

      ctx.restore();

      drawEditorialOverlayCaption(
        ctx,
        w,
        h,
        scene.overlayTitle || siteName,
        scene.overlaySubtitle || domain,
        scene.sceneNumber,
        bgMeta.primary,
        bgMeta.isLight,
        localProgress,
        'bottom-center'
      );
      break;
    }
  }

  ctx.restore();
}

export interface TransitionScratchBuffers {
  prevCanvas: HTMLCanvasElement;
  nextCanvas: HTMLCanvasElement;
}

export function createTransitionBuffers(width: number, height: number): TransitionScratchBuffers {
  const prevCanvas = document.createElement('canvas');
  prevCanvas.width = width;
  prevCanvas.height = height;
  const nextCanvas = document.createElement('canvas');
  nextCanvas.width = width;
  nextCanvas.height = height;
  return { prevCanvas, nextCanvas };
}

function compositeTransition(
  ctx: CanvasRenderingContext2D,
  prevCanvas: HTMLCanvasElement,
  nextCanvas: HTMLCanvasElement,
  w: number,
  h: number,
  transition: TransitionTypeId,
  rawProgress: number
): void {
  const p = applyEasing(rawProgress, 'cubic-in-out');

  switch (transition) {
    case 'cinematic-wipe': {
      ctx.drawImage(prevCanvas, 0, 0, w, h);
      const cutX = w * p;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, cutX, h);
      ctx.clip();
      ctx.drawImage(nextCanvas, 0, 0, w, h);
      ctx.restore();
      // Fine luminous leading edge
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fillRect(cutX - 1.5, 0, 3, h);
      break;
    }
    case 'editorial-curtain': {
      ctx.drawImage(prevCanvas, 0, 0, w, h);
      const cutY = h * p;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, h - cutY, w, cutY);
      ctx.clip();
      ctx.drawImage(nextCanvas, 0, 0, w, h);
      ctx.restore();
      break;
    }
    case 'slide-push': {
      const offset = w * p;
      ctx.drawImage(prevCanvas, -offset * 0.45, 0, w, h);
      ctx.drawImage(nextCanvas, w - offset, 0, w, h);
      break;
    }
    case 'zoom-through': {
      const prevScale = 1 + p * 0.18;
      ctx.save();
      ctx.globalAlpha = 1 - p;
      ctx.translate(w / 2, h / 2);
      ctx.scale(prevScale, prevScale);
      ctx.drawImage(prevCanvas, -w / 2, -h / 2, w, h);
      ctx.restore();

      const nextScale = 0.92 + p * 0.08;
      ctx.save();
      ctx.globalAlpha = p;
      ctx.translate(w / 2, h / 2);
      ctx.scale(nextScale, nextScale);
      ctx.drawImage(nextCanvas, -w / 2, -h / 2, w, h);
      ctx.restore();
      break;
    }
    case 'blur-morph': {
      ctx.save();
      ctx.globalAlpha = 1 - p;
      ctx.drawImage(prevCanvas, 0, 0, w, h);
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = p;
      const s = 1.04 - p * 0.04;
      ctx.translate(w / 2, h / 2);
      ctx.scale(s, s);
      ctx.drawImage(nextCanvas, -w / 2, -h / 2, w, h);
      ctx.restore();
      break;
    }
    case 'cross-dissolve':
    default: {
      ctx.drawImage(prevCanvas, 0, 0, w, h);
      ctx.save();
      ctx.globalAlpha = p;
      ctx.drawImage(nextCanvas, 0, 0, w, h);
      ctx.restore();
      break;
    }
  }
}

/**
 * Deterministic master frame renderer: given exact timestamp `timeSec`, renders
 * the exact frame (including active transitions) onto `ctx` at `(width, height)`.
 * Used identically for interactive preview playback AND deterministic FFmpeg MP4/WebM export!
 */
export function renderVideoFrameAtTime(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  timeSec: number;
  videoState: VideoProjectState;
  bank: LoadedVideoMediaBank;
  scratch?: TransitionScratchBuffers;
}): void {
  const { ctx, width, height, timeSec, videoState, bank, scratch } = params;
  const active = resolveActiveSceneAtTime(videoState.scenes, timeSec);
  if (!active) {
    ctx.fillStyle = '#09090B';
    ctx.fillRect(0, 0, width, height);
    return;
  }

  if (active.inTransition && active.previousScene && scratch) {
    if (scratch.prevCanvas.width !== width || scratch.prevCanvas.height !== height) {
      scratch.prevCanvas.width = width;
      scratch.prevCanvas.height = height;
      scratch.nextCanvas.width = width;
      scratch.nextCanvas.height = height;
    }
    const prevCtx = scratch.prevCanvas.getContext('2d', { alpha: false, willReadFrequently: true });
    const nextCtx = scratch.nextCanvas.getContext('2d', { alpha: false, willReadFrequently: true });
    if (prevCtx && nextCtx) {
      renderSceneContent(prevCtx, width, height, active.previousScene, 1, videoState.analysis, bank);
      renderSceneContent(
        nextCtx,
        width,
        height,
        active.scene,
        active.localProgress,
        videoState.analysis,
        bank
      );
      ctx.clearRect(0, 0, width, height);
      compositeTransition(
        ctx,
        scratch.prevCanvas,
        scratch.nextCanvas,
        width,
        height,
        active.scene.transition,
        active.transitionProgress
      );
      return;
    }
  }

  renderSceneContent(
    ctx,
    width,
    height,
    active.scene,
    active.localProgress,
    videoState.analysis,
    bank
  );
}

/**
 * Renders a crisp thumbnail data URL for a specific scene at its signature visual peak (progress = 0.65).
 */
export function renderSceneThumbnailDataUrl(
  scene: VideoScene,
  analysis: WebsiteAnalysis | null,
  bank: LoadedVideoMediaBank,
  thumbWidth = 240,
  thumbHeight = 135
): string {
  const canvas = document.createElement('canvas');
  canvas.width = thumbWidth;
  canvas.height = thumbHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  renderSceneContent(ctx, thumbWidth, thumbHeight, scene, 0.68, analysis, bank);
  return canvas.toDataURL('image/jpeg', 0.8);
}

/**
 * Seeks any loaded Veo HTMLVideoElement to the exact local scene timestamp before frame capture.
 */
export async function syncVeoVideoForTime(
  videoState: VideoProjectState,
  timeSec: number,
  bank: LoadedVideoMediaBank
): Promise<void> {
  const active = resolveActiveSceneAtTime(videoState.scenes, timeSec);
  if (!active || active.scene.renderEngine !== 'veo') return;
  const vid = bank.veoVideos[active.scene.id];
  if (!vid || !Number.isFinite(vid.duration) || vid.duration <= 0) return;

  const targetTime = Math.min(Math.max(0, active.localTimeSec), Math.max(0, vid.duration - 0.05));
  if (Math.abs(vid.currentTime - targetTime) < 0.015) return;

  await new Promise<void>((resolve) => {
    const onSeeked = () => {
      vid.removeEventListener('seeked', onSeeked);
      resolve();
    };
    vid.addEventListener('seeked', onSeeked);
    vid.currentTime = targetTime;
    window.setTimeout(() => {
      vid.removeEventListener('seeked', onSeeked);
      resolve();
    }, 300);
  });
}
