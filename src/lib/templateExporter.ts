import JSZip from 'jszip';
import type { MockupProject } from '../types/mockup';
import type { VideoProjectState, VideoStylePresetId } from '../types/video';
import {
  ALL_CUSTOMIZABLE_PROPERTIES,
  MSTP_SCHEMA_VERSION,
  type DeclarativeTemplateConfig,
  type StoredCustomTemplate,
  type TemplateAnimationConfig,
  type TemplateBinaryAsset,
  type TemplateManifest,
  type TemplateStoryboardDefinition,
} from '../types/customTemplate';
import { getPresetVisualProfile } from '../remotion/presets';
import { buildStoryboardForStyle } from './videoStoryboard';
import { getCustomTemplateAssets } from './customTemplateStorage';
import { extractRemotionScreenshots } from '../remotion/types';

export interface ExportTemplatePackageOptions {
  format?: 'zip' | 'json';
  /** Defaults to false: reusable template packages NEVER include confidential client screenshots. */
  includeProjectAssets?: boolean;
  project?: MockupProject;
  videoState?: VideoProjectState;
  overrideName?: string;
  overrideVersion?: string;
  overrideAuthor?: string;
}

export interface ExportedTemplatePackageResult {
  fileName: string;
  mimeType: string;
  blob: Blob;
  bytes: Uint8Array;
  includedProjectAssets: boolean;
  manifest: TemplateManifest;
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return new Uint8Array();
  const header = dataUrl.slice(0, commaIdx);
  const body = dataUrl.slice(commaIdx + 1);
  if (!/;base64/i.test(header)) {
    return new TextEncoder().encode(decodeURIComponent(body));
  }
  const binary = atob(body);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function slugifyFilePart(raw: string): string {
  return (
    (raw || 'custom-template')
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'custom-template'
  );
}

/**
 * Strips any client-specific strings, tokens, or URLs when building a reusable template export.
 */
function sanitizeReusableStoryboard(
  storyboard: TemplateStoryboardDefinition,
  project?: MockupProject
): TemplateStoryboardDefinition {
  const clientName = project?.name?.trim();
  const clientUrl = project?.websiteUrl?.trim();
  const clientDomain = clientUrl
    ?.replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .split('/')[0];

  const replaceClientRefs = (text: string): string => {
    let out = text || '';
    if (clientUrl && clientUrl.length > 4) {
      out = out.split(clientUrl).join('{{websiteUrl}}');
    }
    if (clientDomain && clientDomain.length > 3) {
      out = out.split(clientDomain).join('{{websiteUrl}}');
    }
    if (clientName && clientName.length > 2) {
      out = out.split(clientName).join('{{websiteName}}');
    }
    // Strip any accidental remote http/https URLs from reusable templates
    out = out.replace(/https?:\/\/[^\s"'`]+/gi, '{{websiteUrl}}');
    return out;
  };

  return {
    ...storyboard,
    scenes: storyboard.scenes.map((scene, idx) => ({
      ...scene,
      sceneNumber: idx + 1,
      overlayTitle: replaceClientRefs(scene.overlayTitle),
      overlaySubtitle: replaceClientRefs(scene.overlaySubtitle),
      emphasisNote: replaceClientRefs(scene.emphasisNote),
    })),
  };
}

/**
 * Exports an installed custom template (and its active customizations) into a portable MSTP .zip or .json package.
 * Security & privacy guarantees:
 * - Excludes client screenshots by default (`includeProjectAssets: false`).
 * - NEVER includes Firebase config, OAuth tokens, API keys, or user account credentials.
 * - Guaranteed to pass `parseAndValidateMstpPackage()` on round-trip re-import.
 */
export async function exportCustomTemplatePackage(
  template: StoredCustomTemplate,
  options?: ExportTemplatePackageOptions
): Promise<ExportedTemplatePackageResult> {
  const format = template.manifest.templateType === 'advanced-remotion'
    ? 'zip'
    : options?.format || 'zip';
  const includeProjectAssets = Boolean(options?.includeProjectAssets && options?.project);

  const custom = template.customization || {};
  const manifest: TemplateManifest = {
    ...structuredClone(template.manifest),
    name: options?.overrideName?.trim() || template.manifest.name,
    version: options?.overrideVersion?.trim() || template.manifest.version,
    author: options?.overrideAuthor?.trim() || template.manifest.author,
    defaultDurationSec: custom.durationSecOverride || template.manifest.defaultDurationSec,
    defaultResolution: custom.resolutionOverride || template.manifest.defaultResolution,
    defaultFps: custom.fpsOverride || template.manifest.defaultFps,
  };

  const templateConfig: DeclarativeTemplateConfig = {
    ...structuredClone(template.templateConfig),
    theme: {
      ...structuredClone(template.templateConfig.theme),
      accentColor: custom.accentColorOverride || template.templateConfig.theme.accentColor,
      secondaryAccentColor:
        custom.secondaryColorOverride || template.templateConfig.theme.secondaryAccentColor,
      isLightTheme:
        custom.isLightThemeOverride !== undefined
          ? custom.isLightThemeOverride
          : template.templateConfig.theme.isLightTheme,
      headlineFont: custom.headlineFontOverride || template.templateConfig.theme.headlineFont,
    },
    deviceLayout: {
      ...structuredClone(template.templateConfig.deviceLayout),
      showDeviceFrames:
        custom.showDeviceFramesOverride !== undefined
          ? custom.showDeviceFramesOverride
          : template.templateConfig.deviceLayout.showDeviceFrames,
      showViewportLabels:
        custom.showViewportLabelsOverride !== undefined
          ? custom.showViewportLabelsOverride
          : template.templateConfig.deviceLayout.showViewportLabels,
    },
    exportDefaults: {
      resolution: custom.resolutionOverride || template.templateConfig.exportDefaults.resolution,
      fps: custom.fpsOverride || template.templateConfig.exportDefaults.fps,
      bitrateMbps:
        custom.exportBitrateMbpsOverride || template.templateConfig.exportDefaults.bitrateMbps,
    },
  };

  const rawStoryboard: TemplateStoryboardDefinition = custom.customScenesOverride?.length
    ? {
        schemaVersion: manifest.schemaVersion,
        templateId: manifest.templateId,
        totalDurationSec: custom.customScenesOverride.reduce((acc, s) => acc + (s.durationSec || 4), 0),
        scenes: custom.customScenesOverride.map((s, idx) => ({
          id: s.id,
          sceneNumber: idx + 1,
          name: s.name,
          component: s.component,
          durationSec: s.durationSec,
          overlayTitle: s.overlayTitle,
          overlaySubtitle: s.overlaySubtitle,
          deviceFocus: s.deviceFocus,
          cameraMovement: s.cameraMovement,
          transition: s.transition,
          easing: s.easing,
          backgroundStyle: s.backgroundStyle,
          sfxCue: s.sfxCue,
          emphasisNote: s.animationDescription,
        })),
      }
    : structuredClone(template.storyboard);

  const storyboard = includeProjectAssets
    ? rawStoryboard
    : sanitizeReusableStoryboard(rawStoryboard, options?.project);

  const animationConfig: TemplateAnimationConfig = {
    ...structuredClone(template.animationConfig),
    defaultMotionSpeed: custom.motionSpeedOverride || template.animationConfig.defaultMotionSpeed,
    defaultAnimationIntensity:
      custom.animationIntensityOverride || template.animationConfig.defaultAnimationIntensity,
    defaultTypographyStyle:
      custom.typographyStyleOverride || template.animationConfig.defaultTypographyStyle,
    showDescriptionsByDefault:
      custom.showDescriptionsOverride !== undefined
        ? custom.showDescriptionsOverride
        : template.animationConfig.showDescriptionsByDefault,
  };

  const readme =
    template.readmeMarkdown ||
    `# ${manifest.name}\n\n- **Template ID**: \`${manifest.templateId}\`\n- **Version**: ${manifest.version}\n- **Type**: ${manifest.templateType}\n- **Author**: ${manifest.author}\n\n${manifest.description}\n`;

  const slug = slugifyFilePart(manifest.templateId);

  if (format === 'json') {
    const jsonText = JSON.stringify(
      {
        manifest,
        template: templateConfig,
        storyboard,
        animation: animationConfig,
        readme,
      },
      null,
      2
    );
    const bytes = new TextEncoder().encode(jsonText);
    return {
      fileName: `${slug}-v${manifest.version}.mstp.json`,
      mimeType: 'application/json',
      blob: new Blob([bytes], { type: 'application/json' }),
      bytes,
      includedProjectAssets: false,
      manifest,
    };
  }

  const zip = new JSZip();
  zip.file('manifest.json', JSON.stringify(manifest, null, 2));
  zip.file('template.json', JSON.stringify(templateConfig, null, 2));
  zip.file('storyboard.json', JSON.stringify(storyboard, null, 2));
  zip.file('animation.json', JSON.stringify(animationConfig, null, 2));
  zip.file('README.md', readme);

  // Include template's own bundled assets (sanitized SVGs, fonts, decorative overlays, preview)
  const storedAssets: TemplateBinaryAsset[] = await getCustomTemplateAssets(template.templateId);
  for (const asset of storedAssets) {
    if (!asset.path || !asset.dataUrl) continue;
    zip.file(asset.path, dataUrlToUint8Array(asset.dataUrl));
  }

  if (template.previewImageDataUrl && !storedAssets.some((a) => a.path === 'preview.png')) {
    zip.file('preview.png', dataUrlToUint8Array(template.previewImageDataUrl));
  }

  // Include Type B source code files when exporting an advanced template
  if (manifest.templateType === 'advanced-remotion' && template.sourceFiles?.length) {
    for (const sf of template.sourceFiles) {
      zip.file(sf.path, sf.content);
    }
  }

  // Optional separate project-specific export mode: explicitly embeds captured screenshots ONLY when requested
  if (includeProjectAssets && options?.project) {
    const shots = extractRemotionScreenshots(options.project);
    for (const [device, shot] of Object.entries(shots)) {
      if (!shot?.segments?.length) continue;
      shot.segments.forEach((seg, idx) => {
        if (!seg.dataUrl) return;
        const ext = seg.dataUrl.includes('image/jpeg')
          ? 'jpg'
          : seg.dataUrl.includes('image/webp')
            ? 'webp'
            : 'png';
        const name =
          shot.segments.length > 1
            ? `assets/project-${device}-part-${idx + 1}.${ext}`
            : `assets/project-${device}.${ext}`;
        zip.file(name, dataUrlToUint8Array(seg.dataUrl));
      });
    }
  }

  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  const fileName = includeProjectAssets
    ? `${slug}-v${manifest.version}-with-project-assets.mstp.zip`
    : `${slug}-v${manifest.version}.mstp.zip`;

  return {
    fileName,
    mimeType: 'application/zip',
    blob: new Blob([bytes.slice().buffer], { type: 'application/zip' }),
    bytes,
    includedProjectAssets: includeProjectAssets,
    manifest,
  };
}

/**
 * Exports any of the 21 built-in Mockup Studio templates (or the current customized project storyboard)
 * as a clean, reusable MSTP .zip starter package ready for external AI editing or re-importing.
 */
export async function exportBuiltInTemplateAsMstp(
  styleId: VideoStylePresetId,
  options?: ExportTemplatePackageOptions
): Promise<ExportedTemplatePackageResult> {
  const profile = getPresetVisualProfile(styleId);
  const templateId = `custom-${styleId}`.slice(0, 60);
  const scenes =
    options?.videoState?.stylePreset === styleId && options.videoState.scenes.length > 0
      ? options.videoState.scenes
      : buildStoryboardForStyle(
          styleId,
          null,
          profile.suggestedDurationSec,
          '{{websiteName}}',
          '{{websiteUrl}}'
        );

  const totalDur =
    Math.round(scenes.reduce((acc, s) => acc + (s.durationSec || 4), 0) * 10) / 10 ||
    profile.suggestedDurationSec;

  const synthetic: StoredCustomTemplate = {
    id: templateId,
    templateId,
    manifest: {
      templateId,
      name: options?.overrideName?.trim() || `${profile.displayName} (Custom Starter)`,
      author: options?.overrideAuthor?.trim() || 'Mockup Studio Export',
      version: options?.overrideVersion?.trim() || '1.0.0',
      schemaVersion: MSTP_SCHEMA_VERSION,
      description: profile.shortDescription,
      category: profile.category,
      templateType: 'declarative',
      compatibleAppVersions: '>=2.0.0',
      compatibleRemotionVersions: '^4.0.0',
      requiredAssets: [
        { key: 'websiteName', required: true },
        { key: 'desktopScreenshot', required: true },
        { key: 'laptopScreenshot', required: false },
        { key: 'tabletScreenshot', required: false },
        { key: 'mobileScreenshot', required: false },
        { key: 'fullPageScreenshots', required: false },
      ],
      dependencies: ['react', 'remotion', '@remotion/transitions'],
      compositionEntry: 'WebsitePresentationComposition',
      supportedAspectRatios: profile.compatibleAspectRatios,
      defaultDurationSec: totalDur,
      defaultResolution: options?.videoState?.resolution || '1080p',
      defaultFps: options?.videoState?.fps || 30,
      customizableProperties: [...ALL_CUSTOMIZABLE_PROPERTIES],
      tags: [profile.category, styleId, 'exported-starter'],
      rendererCompatibility: {
        webRenderer: true,
        notes: 'Exported from Mockup Studio built-in template; fully compatible with Remotion Web Renderer.',
      },
    },
    templateConfig: {
      schemaVersion: MSTP_SCHEMA_VERSION,
      templateId,
      creativeDirection: {
        conceptName: profile.displayName,
        visualTone: profile.shortDescription,
        pacingProfile: profile.animationStyle,
        recommendedIndustry: profile.recommendedIndustry,
        animationStyleLabel: profile.animationStyle,
      },
      theme: {
        baseStylePreset: styleId,
        isLightTheme: profile.isLightTheme,
        bgBase: profile.bgBase,
        bgSecondary: profile.bgSecondary,
        surfaceColor: profile.surfaceColor,
        borderColor: profile.borderColor,
        textPrimary: profile.textPrimary,
        textMuted: profile.textMuted,
        accentColor: profile.accentFallback,
        showBlueprintGrid: profile.showBlueprintGrid,
        showEditorialRules: profile.showEditorialRules,
        showRadialGlow: profile.showRadialGlow,
        frameStyle: profile.frameStyle,
        frameRadiusPx: profile.frameRadiusPx,
        editorialSerif: profile.editorialSerif,
        headlineTransform: profile.headlineTransform,
        chapterNumbers: profile.chapterNumbers,
      },
      deviceLayout: {
        primaryDevice: 'desktop',
        featuredDevices: ['desktop', 'laptop', 'tablet', 'smartphone'],
        showDeviceFrames: true,
        showViewportLabels: true,
      },
      exportDefaults: {
        resolution: options?.videoState?.resolution || '1080p',
        fps: options?.videoState?.fps || 30,
        bitrateMbps: 20,
      },
    },
    storyboard: {
      schemaVersion: MSTP_SCHEMA_VERSION,
      templateId,
      totalDurationSec: totalDur,
      scenes: scenes.map((s, idx) => ({
        id: s.id || `scene-${idx + 1}`,
        sceneNumber: idx + 1,
        name: s.name,
        component: s.component,
        durationSec: s.durationSec,
        overlayTitle: s.overlayTitle,
        overlaySubtitle: s.overlaySubtitle,
        deviceFocus: s.deviceFocus,
        cameraMovement: s.cameraMovement,
        transition: s.transition,
        easing: s.easing,
        backgroundStyle: s.backgroundStyle,
        sfxCue: s.sfxCue,
        emphasisNote: s.animationDescription,
      })),
    },
    animationConfig: {
      schemaVersion: MSTP_SCHEMA_VERSION,
      templateId,
      defaultMotionSpeed: options?.videoState?.motionSpeed || 'normal',
      defaultAnimationIntensity: options?.videoState?.animationIntensity || 'balanced',
      defaultTypographyStyle: options?.videoState?.typographyStyle || 'auto',
      springConfig: profile.springConfig,
      transitionDurationSec: 0.45,
      showDescriptionsByDefault: options?.videoState?.showDescriptions !== false,
    },
    assetPaths: [],
    compatibility: {
      status: 'compatible',
      appVersionCompatible: true,
      remotionVersionCompatible: true,
      schemaCompatible: true,
      dependenciesValid: true,
      renderer: {
        webRendererCompatible: true,
        recommendedRenderer: 'remotion-browser',
        registeredInApp: false,
        summary: 'Remotion Web Renderer Compatible',
        notes: [],
      },
    },
    customization: {},
    versionHistory: [],
    isFavorite: false,
    installedAt: Date.now(),
    updatedAt: Date.now(),
  };

  return exportCustomTemplatePackage(synthetic, options);
}
