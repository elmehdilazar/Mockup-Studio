import type { DeviceKind, MockupProject, ScreenshotSegment } from '../types/mockup';
import type { VideoProjectState } from '../types/video';
import type {
  AssetRequirementMappingEntry,
  TemplateAssetMappingResult,
  TemplateAssetRequirement,
  TemplateManifest,
  UniversalAssetBindingKey,
  UniversalScreenshotBinding,
  UniversalTemplateAssetBindings,
} from '../types/customTemplate';
import { extractRemotionScreenshots } from '../remotion/types';

function extractDomain(url: string, fallback: string): string {
  const cleaned = (url || '')
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .split('/')[0]
    ?.trim();
  return cleaned || fallback || 'website';
}

const ASSET_KEY_LABELS: Record<UniversalAssetBindingKey, string> = {
  websiteName: 'Website / Project Name',
  websiteUrl: 'Website URL',
  brandLogo: 'Brand Logo',
  brandColors: 'Brand Color Palette',
  typography: 'Typography Profile',
  desktopScreenshot: 'Desktop Screenshot (1920×1080)',
  laptopScreenshot: 'Laptop Screenshot (1440×900)',
  tabletScreenshot: 'Tablet Screenshot (768×1024)',
  mobileScreenshot: 'Mobile Screenshot (390×844)',
  fullPageScreenshots: 'Full-Page Captures',
  screenshotSegments: 'Segmented Full-Page Strips',
  heroSection: 'Hero Section Headline & Capture',
  websitePageTitles: 'Website Page Titles',
  websiteSections: 'Detected Website Sections',
  creativeReferenceImages: 'Creative Reference Images',
  backgroundMusic: 'Background Music Track',
  soundEffects: 'Sound Effects / Accents',
  projectMetadata: 'Project Metadata',
};

/**
 * Builds the standardized Universal Website Asset Bindings object from any MockupProject.
 * Strictly maps real captured website screenshots and metadata.
 * Missing optional screenshots stay `null` — NEVER fabricates fictional website designs.
 */
export function buildUniversalTemplateAssetBindings(
  project: MockupProject,
  videoState: VideoProjectState,
  options?: { resolvedAudioUrl?: string | null }
): UniversalTemplateAssetBindings {
  const extracted = extractRemotionScreenshots(project);
  const analysis = videoState.analysis;

  const toBinding = (device: DeviceKind): UniversalScreenshotBinding | null => {
    const src = extracted[device];
    if (!src || src.segments.length === 0 || !src.segments[0]?.dataUrl) {
      return null;
    }
    return {
      device,
      width: src.width,
      height: src.height,
      totalHeight: src.totalHeight,
      viewport: { ...src.viewport },
      isFullPage: src.isFullPage,
      primaryDataUrl: src.segments[0].dataUrl,
      segments: src.segments,
    };
  };

  const desktopScreenshot = toBinding('desktop');
  const laptopScreenshot = toBinding('laptop');
  const tabletScreenshot = toBinding('tablet');
  const mobileScreenshot = toBinding('smartphone');

  const fullPageScreenshots: Partial<Record<DeviceKind, UniversalScreenshotBinding>> = {};
  const screenshotSegments: Partial<Record<DeviceKind, ScreenshotSegment[]>> = {};
  const capturedDevices: DeviceKind[] = [];

  const allBindings: Array<[DeviceKind, UniversalScreenshotBinding | null]> = [
    ['desktop', desktopScreenshot],
    ['laptop', laptopScreenshot],
    ['tablet', tabletScreenshot],
    ['smartphone', mobileScreenshot],
  ];

  for (const [device, binding] of allBindings) {
    if (!binding) continue;
    capturedDevices.push(device);
    screenshotSegments[device] = binding.segments;
    if (binding.isFullPage) {
      fullPageScreenshots[device] = binding;
    }
  }

  const websiteName = (
    project.name ||
    analysis?.siteName ||
    extractDomain(project.websiteUrl, 'Website Project')
  ).trim();
  const websiteUrl = (project.websiteUrl || analysis?.url || '').trim();
  const domain = extractDomain(websiteUrl, websiteName);

  const brandColors = {
    primary: analysis?.brandColors?.primary || '#2563EB',
    secondary: analysis?.brandColors?.secondary || '#1E293B',
    accent: analysis?.brandColors?.accent || analysis?.brandColors?.primary || '#38BDF8',
    background: analysis?.brandColors?.background || '#09090B',
    surface: analysis?.brandColors?.surface || '#141418',
    text: analysis?.brandColors?.text || '#F8FAFC',
    swatches:
      analysis?.brandColors?.swatches && analysis.brandColors.swatches.length > 0
        ? analysis.brandColors.swatches
        : ['#2563EB', '#38BDF8', '#0F172A', '#F8FAFC'],
  };

  const typography = {
    headingFont: analysis?.typography?.headingFont || 'Plus Jakarta Sans',
    bodyFont: analysis?.typography?.bodyFont || 'Inter',
    style: videoState.typographyStyle || 'auto',
  };

  const heroPrimaryShot =
    desktopScreenshot?.primaryDataUrl || laptopScreenshot?.primaryDataUrl || null;

  const websiteSections = (analysis?.sections || []).map((section) => ({
    name: section.title,
    summary: section.summary,
    scrollRatio: section.yPct,
  }));

  const websitePageTitles = [
    analysis?.title || websiteName,
    ...(analysis?.sections || []).map((s) => s.title),
  ].filter((t, idx, arr) => Boolean(t && t.trim()) && arr.indexOf(t) === idx);

  const creativeReferenceImages = [
    desktopScreenshot?.primaryDataUrl,
    laptopScreenshot?.primaryDataUrl,
    tabletScreenshot?.primaryDataUrl,
    mobileScreenshot?.primaryDataUrl,
  ].filter((img): img is string => Boolean(img));

  const allowAudio = !videoState.soundDesign?.silentExport;
  const uploadedAudioUrl = videoState.audioTrack?.audioId
    ? `/api/video/audio/${encodeURIComponent(videoState.audioTrack.audioId)}`
    : null;
  const resolvedMusicUrl = allowAudio
    ? options?.resolvedAudioUrl ?? uploadedAudioUrl
    : null;

  return {
    websiteName,
    websiteUrl,
    brandLogo: analysis?.logoImageUrl || null,
    brandColors,
    typography,
    desktopScreenshot,
    laptopScreenshot,
    tabletScreenshot,
    mobileScreenshot,
    fullPageScreenshots,
    screenshotSegments,
    heroSection: {
      headline:
        videoState.customHeadline?.trim() || analysis?.typography?.heroHeadline || websiteName,
      subheadline:
        videoState.customSubheadline?.trim() ||
        analysis?.typography?.heroSubheadline ||
        analysis?.tagline ||
        domain,
      tagline: analysis?.tagline || domain,
      screenshotDataUrl: heroPrimaryShot,
    },
    websitePageTitles,
    websiteSections,
    creativeReferenceImages,
    backgroundMusic: {
      url: resolvedMusicUrl,
      name: videoState.audioTrack?.filename || (resolvedMusicUrl ? 'Studio Soundtrack' : null),
      volume: videoState.soundDesign?.musicVolume ?? videoState.audioTrack?.volume ?? 0.65,
    },
    soundEffects: {
      enabled: Boolean(videoState.sfxEnabled || videoState.soundDesign?.includeSynthAccents),
      accentIntensity: videoState.soundDesign?.accentIntensity ?? 0.55,
    },
    projectMetadata: {
      projectId: project.id,
      projectName: project.name,
      domain,
      capturedDevices,
      language: videoState.language || 'en',
    },
  };
}

function normalizeAssetRequirements(
  raw: TemplateManifest['requiredAssets']
): TemplateAssetRequirement[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    if (typeof item === 'string') {
      return {
        key: item,
        required: item === 'desktopScreenshot' || item === 'websiteName',
      };
    }
    return {
      key: item.key,
      required: Boolean(item.required),
      description: item.description,
    };
  });
}

function inspectAssetAvailability(
  key: UniversalAssetBindingKey,
  bindings: UniversalTemplateAssetBindings
): { available: boolean; detail: string } {
  switch (key) {
    case 'websiteName':
      return {
        available: Boolean(bindings.websiteName),
        detail: bindings.websiteName || 'Using project fallback title',
      };
    case 'websiteUrl':
      return {
        available: Boolean(bindings.websiteUrl),
        detail: bindings.websiteUrl || 'No public URL entered yet',
      };
    case 'brandLogo':
      return {
        available: Boolean(bindings.brandLogo),
        detail: bindings.brandLogo ? 'Favicon / brand mark bound' : 'Optional — monogram fallback will be used',
      };
    case 'brandColors':
      return {
        available: Boolean(bindings.brandColors?.accent),
        detail: `Accent ${bindings.brandColors.accent} · ${bindings.brandColors.swatches.length} swatches`,
      };
    case 'typography':
      return {
        available: Boolean(bindings.typography?.headingFont),
        detail: `${bindings.typography.headingFont} / ${bindings.typography.bodyFont}`,
      };
    case 'desktopScreenshot':
      return bindings.desktopScreenshot
        ? {
            available: true,
            detail: `${bindings.desktopScreenshot.width}×${bindings.desktopScreenshot.totalHeight} (${bindings.desktopScreenshot.segments.length} segment${bindings.desktopScreenshot.segments.length === 1 ? '' : 's'})`,
          }
        : {
            available: false,
            detail: 'Not captured yet — capture Desktop screenshot for real UI visuals',
          };
    case 'laptopScreenshot':
      return bindings.laptopScreenshot
        ? {
            available: true,
            detail: `${bindings.laptopScreenshot.width}×${bindings.laptopScreenshot.totalHeight}`,
          }
        : {
            available: false,
            detail: 'Optional — falls back cleanly to Desktop frame or schematic guide',
          };
    case 'tabletScreenshot':
      return bindings.tabletScreenshot
        ? {
            available: true,
            detail: `${bindings.tabletScreenshot.width}×${bindings.tabletScreenshot.totalHeight}`,
          }
        : {
            available: false,
            detail: 'Optional — responsive tablet slot degrades gracefully when absent',
          };
    case 'mobileScreenshot':
      return bindings.mobileScreenshot
        ? {
            available: true,
            detail: `${bindings.mobileScreenshot.width}×${bindings.mobileScreenshot.totalHeight}`,
          }
        : {
            available: false,
            detail: 'Optional — mobile slot degrades gracefully without fabricating UI',
          };
    case 'fullPageScreenshots': {
      const devices = Object.keys(bindings.fullPageScreenshots);
      return devices.length > 0
        ? {
            available: true,
            detail: `Full-page captures ready (${devices.join(', ')})`,
          }
        : {
            available: false,
            detail: 'Optional — viewport screenshots will be framed without vertical scroll',
          };
    }
    case 'screenshotSegments': {
      const totalSegs = Object.values(bindings.screenshotSegments).reduce(
        (acc, segs) => acc + (segs?.length || 0),
        0
      );
      return {
        available: totalSegs > 0,
        detail: totalSegs > 0 ? `${totalSegs} ordered screenshot segments available` : 'No segments captured yet',
      };
    }
    case 'heroSection':
      return {
        available: Boolean(bindings.heroSection.headline),
        detail: bindings.heroSection.screenshotDataUrl
          ? `"${bindings.heroSection.headline.slice(0, 40)}" + hero capture`
          : `"${bindings.heroSection.headline.slice(0, 40)}" (capture screenshot for hero visual)`,
      };
    case 'websitePageTitles':
      return {
        available: bindings.websitePageTitles.length > 0,
        detail: `${bindings.websitePageTitles.length} page / section titles detected`,
      };
    case 'websiteSections':
      return {
        available: bindings.websiteSections.length > 0,
        detail:
          bindings.websiteSections.length > 0
            ? `${bindings.websiteSections.length} sections mapped`
            : 'Run website analysis for automatic section captions',
      };
    case 'creativeReferenceImages':
      return {
        available: bindings.creativeReferenceImages.length > 0,
        detail: `${bindings.creativeReferenceImages.length} captured viewport images available`,
      };
    case 'backgroundMusic':
      return {
        available: Boolean(bindings.backgroundMusic.url),
        detail: bindings.backgroundMusic.name || 'Optional — silent or procedural studio audio',
      };
    case 'soundEffects':
      return {
        available: bindings.soundEffects.enabled,
        detail: bindings.soundEffects.enabled ? 'Sound accents enabled' : 'Optional — disabled',
      };
    case 'projectMetadata':
      return {
        available: Boolean(bindings.projectMetadata.projectId),
        detail: `${bindings.projectMetadata.domain} (${bindings.projectMetadata.capturedDevices.length}/4 devices captured)`,
      };
  }
}

/**
 * Evaluates a template's declared `requiredAssets` against a website project's live bindings.
 */
export function evaluateTemplateAssetRequirements(
  manifest: TemplateManifest,
  bindings: UniversalTemplateAssetBindings
): TemplateAssetMappingResult {
  const reqs = normalizeAssetRequirements(manifest.requiredAssets);
  const entries: AssetRequirementMappingEntry[] = reqs.map((req) => {
    const check = inspectAssetAvailability(req.key, bindings);
    return {
      key: req.key,
      required: req.required,
      available: check.available,
      label: ASSET_KEY_LABELS[req.key] || req.key,
      detail: req.description ? `${check.detail} — ${req.description}` : check.detail,
    };
  });

  const missingRequired = entries.filter((e) => e.required && !e.available);
  const missingOptional = entries.filter((e) => !e.required && !e.available);

  return {
    allRequiredSatisfied: missingRequired.length === 0,
    entries,
    missingRequired,
    missingOptional,
  };
}
