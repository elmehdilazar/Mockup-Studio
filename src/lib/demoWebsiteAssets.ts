import type { DeviceKind, MockupProject, ScreenshotAsset } from '../types/mockup';

export interface DemoOverlayResult {
  project: MockupProject;
  usingDemoAssets: boolean;
  reason: string | null;
}

function encodeSvgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

function buildDemoSvg(device: DeviceKind, width: number, height: number, siteTitle: string): string {
  const safeTitle = (siteTitle || 'Demo Studio').replace(/[<>&"']/g, '').slice(0, 32);
  const isCompact = device === 'smartphone';
  const pad = isCompact ? 28 : 56;
  const heroY = isCompact ? 116 : 124;
  const heroH = isCompact ? 290 : 340;
  const cardY = heroY + heroH + 34;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0B0D14"/>
      <stop offset="100%" stop-color="#141824"/>
    </linearGradient>
    <linearGradient id="heroCard" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1A2236"/>
      <stop offset="100%" stop-color="#0F1524"/>
    </linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#3B82F6"/>
      <stop offset="100%" stop-color="#38BDF8"/>
    </linearGradient>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#bg)"/>
  <g opacity="0.16" stroke="#94A3B8" stroke-width="1">
    <line x1="${pad}" y1="0" x2="${pad}" y2="${height}"/>
    <line x1="${width - pad}" y1="0" x2="${width - pad}" y2="${height}"/>
    <line x1="0" y1="84" x2="${width}" y2="84"/>
  </g>
  <!-- Top Bar -->
  <rect x="${pad}" y="28" width="120" height="24" rx="6" fill="#1E293B"/>
  <text x="${pad + 14}" y="44" fill="#E2E8F0" font-family="Inter, system-ui, sans-serif" font-size="12" font-weight="600">${safeTitle}</text>
  <rect x="${width - pad - 210}" y="26" width="210" height="28" rx="6" fill="#2563EB" opacity="0.22" stroke="#60A5FA" stroke-width="1"/>
  <text x="${width - pad - 105}" y="44" text-anchor="middle" fill="#93C5FD" font-family="ui-monospace, monospace" font-size="10" font-weight="600">DEMO PREVIEW · NOT A CAPTURED SITE</text>
  <!-- Hero Plate -->
  <rect x="${pad}" y="${heroY}" width="${width - pad * 2}" height="${heroH}" rx="18" fill="url(#heroCard)" stroke="#334155" stroke-width="1.5"/>
  <rect x="${pad + 34}" y="${heroY + 38}" width="118" height="14" rx="4" fill="url(#accent)" opacity="0.9"/>
  <text x="${pad + 34}" y="${heroY + 104}" fill="#F8FAFC" font-family="Inter, system-ui, sans-serif" font-size="${isCompact ? 28 : 44}" font-weight="700">Architectural Digital Showcase</text>
  <text x="${pad + 34}" y="${heroY + 142}" fill="#94A3B8" font-family="Inter, system-ui, sans-serif" font-size="${isCompact ? 14 : 18}">Placeholder demonstration canvas — capture any live website to replace.</text>
  <rect x="${pad + 34}" y="${heroY + 178}" width="144" height="40" rx="10" fill="url(#accent)"/>
  <text x="${pad + 106}" y="${heroY + 203}" text-anchor="middle" fill="#FFFFFF" font-family="Inter, system-ui, sans-serif" font-size="13" font-weight="600">Explore Work</text>
  <rect x="${pad + 194}" y="${heroY + 178}" width="126" height="40" rx="10" fill="#1E293B" stroke="#475569"/>
  <text x="${pad + 257}" y="${heroY + 203}" text-anchor="middle" fill="#CBD5E1" font-family="Inter, system-ui, sans-serif" font-size="13">Specifications</text>
  <!-- Feature Grid -->
  <rect x="${pad}" y="${cardY}" width="${isCompact ? width - pad * 2 : Math.floor((width - pad * 2 - 24) / 2)}" height="210" rx="14" fill="#111827" stroke="#1F2937"/>
  <rect x="${pad + 24}" y="${cardY + 28}" width="92" height="10" rx="4" fill="#38BDF8" opacity="0.7"/>
  <rect x="${pad + 24}" y="${cardY + 54}" width="210" height="18" rx="4" fill="#E2E8F0" opacity="0.85"/>
  <rect x="${pad + 24}" y="${cardY + 86}" width="260" height="12" rx="4" fill="#64748B" opacity="0.6"/>
  <rect x="${pad + 24}" y="${cardY + 108}" width="230" height="12" rx="4" fill="#64748B" opacity="0.45"/>
  ${
    !isCompact
      ? `<rect x="${pad + Math.floor((width - pad * 2 - 24) / 2) + 24}" y="${cardY}" width="${Math.floor((width - pad * 2 - 24) / 2)}" height="210" rx="14" fill="#111827" stroke="#1F2937"/>
  <rect x="${pad + Math.floor((width - pad * 2 - 24) / 2) + 48}" y="${cardY + 28}" width="104" height="10" rx="4" fill="#818CF8" opacity="0.75"/>
  <rect x="${pad + Math.floor((width - pad * 2 - 24) / 2) + 48}" y="${cardY + 54}" width="220" height="18" rx="4" fill="#E2E8F0" opacity="0.85"/>
  <rect x="${pad + Math.floor((width - pad * 2 - 24) / 2) + 48}" y="${cardY + 86}" width="250" height="12" rx="4" fill="#64748B" opacity="0.6"/>`
      : ''
  }
  <!-- Lower Scroll Section -->
  <rect x="${pad}" y="${cardY + 240}" width="${width - pad * 2}" height="${Math.max(180, height - (cardY + 280))}" rx="16" fill="#0F172A" stroke="#1E293B"/>
  <text x="${width / 2}" y="${cardY + 315}" text-anchor="middle" fill="#64748B" font-family="ui-monospace, monospace" font-size="13">DEMO WIREFRAME PLATE (${device.toUpperCase()} · ${width}×${height})</text>
</svg>`;
}

function hasAnyRealScreenshot(project: MockupProject): boolean {
  const buckets = [project.screenshots, project.viewportScreenshots, project.fullPageScreenshots];
  for (const bucket of buckets) {
    if (!bucket) continue;
    for (const shot of Object.values(bucket)) {
      if (shot && (shot.dataUrl || (shot.segments && shot.segments.length > 0))) {
        return true;
      }
    }
  }
  return false;
}

function makeDemoCapture(
  device: DeviceKind,
  width: number,
  height: number,
  siteTitle: string,
  fullPage: boolean
): ScreenshotAsset {
  const dataUrl = encodeSvgDataUrl(buildDemoSvg(device, width, height, siteTitle));
  return {
    device,
    source: 'captured',
    dataUrl,
    width,
    height,
    capturedAt: 0,
    isFullPage: fullPage,
    captureMode: fullPage ? 'fullPageAutoSplit' : 'viewport',
    segments: [
      {
        partNumber: 1,
        totalParts: 1,
        dataUrl,
        width,
        height,
        offsetY: 0,
      },
    ],
  };
}

/**
 * Returns a preview-only MockupProject overlay.
 * - When the project ALREADY has real captured screenshots, returns the real project untouched.
 * - ONLY when the project has zero captured screenshots, injects clearly labeled demonstration SVG plates
 *   so users can immediately preview generated AI templates before capturing a live site.
 */
export function createDemoProjectOverlay(baseProject: MockupProject): DemoOverlayResult {
  if (hasAnyRealScreenshot(baseProject)) {
    return {
      project: baseProject,
      usingDemoAssets: false,
      reason: null,
    };
  }

  const label = baseProject.name || 'Demo Showcase';
  const desktop = makeDemoCapture('desktop', 1440, 1800, label, true);
  const laptop = makeDemoCapture('laptop', 1280, 1440, label, true);
  const tablet = makeDemoCapture('tablet', 834, 1280, label, true);
  const smartphone = makeDemoCapture('smartphone', 390, 1120, label, true);

  return {
    usingDemoAssets: true,
    reason:
      'Active project has no captured website screenshots yet. Showing clearly labeled Demo Preview plates — capture any website or switch projects to preview with real screenshots.',
    project: {
      ...baseProject,
      name: baseProject.name || 'Demo Website Preview',
      websiteUrl: baseProject.websiteUrl || 'https://demo-preview.local',
      screenshots: {
        desktop,
        laptop,
        tablet,
        smartphone,
      },
      viewportScreenshots: {
        desktop,
        laptop,
        tablet,
        smartphone,
      },
      fullPageScreenshots: {
        desktop,
        laptop,
        tablet,
        smartphone,
      },
    },
  };
}
