import type { MockupProject } from '../types/mockup';
import type { VideoProjectState, VideoScene } from '../types/video';
import type {
  ActiveCustomTemplateRuntimePayload,
  CustomTemplateCustomizationState,
  StoredCustomTemplate,
  UniversalTemplateAssetBindings,
} from '../types/customTemplate';
import { getCustomTemplateAssets } from './customTemplateStorage';
import { isAdvancedTemplateRegistered } from '../remotion/customRegistry';
import { scaleScenesToDuration } from './videoStoryboard';

/**
 * Replaces universal template text tokens ({{websiteName}}, {{websiteUrl}}) with the active project's real values.
 */
export function resolveTemplateTextTokens(
  rawText: string,
  bindings: UniversalTemplateAssetBindings
): string {
  if (!rawText) return '';
  return rawText
    .replace(/\{\{\s*websiteName\s*\}\}/gi, bindings.websiteName || 'Website Project')
    .replace(
      /\{\{\s*websiteUrl\s*\}\}/gi,
      bindings.projectMetadata.domain || bindings.websiteUrl || bindings.websiteName
    );
}

/**
 * Builds deterministic VideoScene[] for a custom template bound to ANY website project's real assets.
 * Applies duration, camera, background, and scene-order overrides declared by the user's customization state.
 */
export function buildScenesForCustomTemplate(
  template: StoredCustomTemplate,
  bindings: UniversalTemplateAssetBindings,
  customizationOverride?: CustomTemplateCustomizationState
): VideoScene[] {
  const custom = customizationOverride || template.customization || {};
  const sourceScenes: VideoScene[] = custom.customScenesOverride?.length
    ? custom.customScenesOverride
    : template.storyboard.scenes.map((spec, idx) => ({
        id: spec.id || `${template.templateId}-scene-${idx + 1}`,
        sceneNumber: idx + 1,
        name: spec.name,
        component: spec.component,
        durationSec: spec.durationSec,
        websiteElements: [spec.name],
        animationDescription: spec.emphasisNote || spec.name,
        overlayTitle: resolveTemplateTextTokens(spec.overlayTitle, bindings),
        overlaySubtitle: resolveTemplateTextTokens(spec.overlaySubtitle, bindings),
        deviceFocus: spec.deviceFocus,
        cameraMovement: spec.cameraMovement,
        transition: spec.transition,
        easing: spec.easing,
        backgroundStyle: spec.backgroundStyle,
        sfxCue: spec.sfxCue,
        renderEngine: 'deterministic' as const,
      }));

  const decorated: VideoScene[] = sourceScenes.map((scene, idx) => ({
    ...scene,
    sceneNumber: idx + 1,
    overlayTitle: resolveTemplateTextTokens(scene.overlayTitle, bindings),
    overlaySubtitle: resolveTemplateTextTokens(scene.overlaySubtitle, bindings),
    cameraMovement:
      custom.cameraMovementOverride && custom.cameraMovementOverride !== 'auto'
        ? custom.cameraMovementOverride
        : scene.cameraMovement,
    backgroundStyle: custom.backgroundStyleOverride || scene.backgroundStyle,
  }));

  const targetDur = custom.durationSecOverride || template.manifest.defaultDurationSec;
  const currentTotal = decorated.reduce((acc, s) => acc + (s.durationSec || 4), 0);
  if (targetDur && Math.abs(targetDur - currentTotal) > 0.25) {
    return scaleScenesToDuration(decorated, targetDur);
  }
  return decorated;
}

/**
 * Resolves a StoredCustomTemplate into the lightweight, deterministic runtime payload passed identically
 * into Remotion <Player>, <Thumbnail>, and renderMediaOnWeb().
 */
export async function buildActiveCustomTemplateRuntimePayload(
  template: StoredCustomTemplate,
  customizationOverride?: CustomTemplateCustomizationState
): Promise<ActiveCustomTemplateRuntimePayload> {
  const custom = customizationOverride || template.customization || {};
  let decorativeSvgDataUrl: string | undefined;

  if (template.templateConfig.theme.decorativeSvgAssetPath) {
    try {
      const assets = await getCustomTemplateAssets(template.templateId);
      const match = assets.find(
        (a) => a.path === template.templateConfig.theme.decorativeSvgAssetPath
      );
      if (match?.dataUrl) {
        decorativeSvgDataUrl = match.dataUrl;
      }
    } catch {
      // Optional decorative asset; continue safely
    }
  }

  const registeredInApp =
    template.manifest.templateType === 'advanced-remotion' &&
    isAdvancedTemplateRegistered(template.templateId);
  const approvedForExecution =
    template.manifest.templateType === 'declarative' ||
    Boolean(registeredInApp && template.developerApproval?.approved);

  return {
    templateId: template.templateId,
    name: template.manifest.name,
    version: template.manifest.version,
    templateType: template.manifest.templateType,
    compositionEntry: template.manifest.compositionEntry,
    approvedForExecution,
    registeredInApp,
    theme: {
      ...template.templateConfig.theme,
      accentColor: custom.accentColorOverride || template.templateConfig.theme.accentColor,
      secondaryAccentColor:
        custom.secondaryColorOverride || template.templateConfig.theme.secondaryAccentColor,
      isLightTheme:
        custom.isLightThemeOverride !== undefined
          ? custom.isLightThemeOverride
          : template.templateConfig.theme.isLightTheme,
      headlineFont: custom.headlineFontOverride || template.templateConfig.theme.headlineFont,
    },
    animationConfig: template.animationConfig,
    customization: custom,
    decorativeSvgDataUrl,
  };
}

/**
 * Helper applying a StoredCustomTemplate onto a VideoProjectState so timeline, Player, and MP4 renderer stay in sync.
 */
export function applyCustomTemplateToVideoState(
  prev: VideoProjectState,
  template: StoredCustomTemplate,
  bindings: UniversalTemplateAssetBindings,
  customizationOverride?: CustomTemplateCustomizationState
): VideoProjectState {
  const custom = customizationOverride || template.customization || {};
  const nextScenes = buildScenesForCustomTemplate(template, bindings, custom);
  const totalDur =
    Math.round(nextScenes.reduce((acc, s) => acc + (s.durationSec || 4), 0) * 10) / 10;

  return {
    ...prev,
    activeCustomTemplateId: template.templateId,
    activeCustomTemplateName: template.manifest.name,
    stylePreset: template.templateConfig.theme.baseStylePreset || 'complete-creative-portfolio',
    generationMode: 'template',
    targetDurationSec: totalDur,
    resolution: custom.resolutionOverride || template.manifest.defaultResolution || prev.resolution,
    fps: custom.fpsOverride || template.manifest.defaultFps || prev.fps,
    motionSpeed: custom.motionSpeedOverride || template.animationConfig.defaultMotionSpeed,
    animationIntensity:
      custom.animationIntensityOverride || template.animationConfig.defaultAnimationIntensity,
    typographyStyle:
      custom.typographyStyleOverride || template.animationConfig.defaultTypographyStyle,
    showDescriptions:
      custom.showDescriptionsOverride !== undefined
        ? custom.showDescriptionsOverride
        : template.animationConfig.showDescriptionsByDefault,
    customHeadline:
      custom.customHeadlineOverride !== undefined
        ? custom.customHeadlineOverride
        : prev.customHeadline,
    customSubheadline:
      custom.customSubheadlineOverride !== undefined
        ? custom.customSubheadlineOverride
        : prev.customSubheadline,
    scenes: nextScenes,
    storyboardSource: 'deterministic',
  };
}
