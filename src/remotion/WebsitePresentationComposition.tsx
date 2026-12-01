import React, { useMemo } from 'react';
import { AbsoluteFill, Audio, interpolate, useVideoConfig } from 'remotion';
import { TransitionSeries, linearTiming, springTiming } from '@remotion/transitions';
import { fade } from '@remotion/transitions/fade';
import { slide } from '@remotion/transitions/slide';
import { wipe } from '@remotion/transitions/wipe';
import { flip } from '@remotion/transitions/flip';
import type { TransitionTypeId, VideoScene } from '../types/video';
import { buildLocalizedSceneCopy } from './descriptions';
import {
  getIntensityMultiplier,
  getPresetVisualProfile,
  resolveBrandAccent,
  type RemotionPresetVisualProfile,
} from './presets';
import { getLoadedApprovedAdvancedTemplate } from './customRegistry';
import {
  calculateRemotionTimeline,
  type RemotionScreenshotSource,
  type RemotionWebsiteInputProps,
} from './types';
import { getCreativeFactor, getSpeedFactor } from './motion/MotionPrimitives';
import { SceneBackdrop } from './scenes/SceneBackdrop';
import {
  BrandIntroScene,
  TypographySystemScene,
  WireframeBuildScene,
} from './scenes/IntroAndBuildScenes';
import {
  FullPageScrollScene,
  HeroRevealScene,
  ImageMaskRevealScene,
  UiFeatureHighlightScene,
} from './scenes/HeroAndScrollScenes';
import {
  DeviceTransitionScene,
  MultiDeviceFinaleScene,
  ResponsiveShowcaseScene,
} from './scenes/ResponsiveAndFinaleScenes';
import {
  BrandIdentityRevealScene,
  KineticTypographyHookScene,
} from './scenes/CreativeHookAndTypeScenes';
import {
  BentoGridShowcaseScene,
  CircularSpotlightRevealScene,
  DigitalBlueprintRevealScene,
  ExplodedUiLayersScene,
  ParallaxFloatingCardsScene,
  SplitScreenEditorialScene,
} from './scenes/AdvancedShowcaseScenes';
import { CinematicResponsiveMorphProComposition } from './morphPro/CinematicResponsiveMorphProComposition';

function resolvePrimaryShot(
  screenshots: RemotionWebsiteInputProps['screenshots'],
  scene: VideoScene
): RemotionScreenshotSource | undefined {
  if (scene.deviceFocus && screenshots[scene.deviceFocus]) {
    return screenshots[scene.deviceFocus];
  }
  return (
    screenshots.desktop ||
    screenshots.laptop ||
    screenshots.tablet ||
    screenshots.smartphone
  );
}

function renderSceneTransition(
  transitionType: TransitionTypeId,
  durationInFrames: number,
  isRtl: boolean
) {
  switch (transitionType) {
    case 'slide-push':
    case 'split-reveal':
      return (
        <TransitionSeries.Transition
          presentation={slide({ direction: isRtl ? 'from-left' : 'from-right' })}
          timing={springTiming({
            config: { damping: 200 },
            durationInFrames,
          })}
        />
      );
    case 'diagonal-wipe':
      return (
        <TransitionSeries.Transition
          presentation={wipe({ direction: isRtl ? 'from-top-right' : 'from-top-left' })}
          timing={linearTiming({ durationInFrames })}
        />
      );
    case 'cinematic-wipe':
    case 'editorial-curtain':
      return (
        <TransitionSeries.Transition
          presentation={wipe({ direction: isRtl ? 'from-right' : 'from-left' })}
          timing={linearTiming({ durationInFrames })}
        />
      );
    case 'zoom-through':
    case 'match-cut-zoom':
      return (
        <TransitionSeries.Transition
          presentation={flip({ direction: 'from-right' })}
          timing={springTiming({
            config: { damping: 200 },
            durationInFrames,
          })}
        />
      );
    case 'circular-iris':
      return (
        <TransitionSeries.Transition
          presentation={wipe({ direction: 'from-bottom' })}
          timing={springTiming({
            config: { damping: 180 },
            durationInFrames,
          })}
        />
      );
    case 'blur-morph':
    case 'cross-dissolve':
    default:
      return (
        <TransitionSeries.Transition
          presentation={fade()}
          timing={linearTiming({ durationInFrames })}
        />
      );
  }
}

interface SingleSceneRendererProps {
  scene: VideoScene;
  sceneNumber: number;
  totalScenes: number;
  input: RemotionWebsiteInputProps;
}

const SingleSceneRenderer: React.FC<SingleSceneRendererProps> = ({
  scene,
  sceneNumber,
  totalScenes,
  input,
}) => {
  const profile = useMemo<RemotionPresetVisualProfile>(() => {
    const base = getPresetVisualProfile(input.stylePreset);
    const customTheme = input.customTemplate?.theme;
    if (!customTheme) return base;
    return {
      ...base,
      isLightTheme: customTheme.isLightTheme,
      bgBase: customTheme.bgBase || base.bgBase,
      bgSecondary: customTheme.bgSecondary || base.bgSecondary,
      surfaceColor: customTheme.surfaceColor || base.surfaceColor,
      borderColor: customTheme.borderColor || base.borderColor,
      textPrimary: customTheme.textPrimary || base.textPrimary,
      textMuted: customTheme.textMuted || base.textMuted,
      accentFallback: customTheme.accentColor || base.accentFallback,
      showBlueprintGrid: customTheme.showBlueprintGrid,
      showEditorialRules: customTheme.showEditorialRules,
      showRadialGlow: customTheme.showRadialGlow,
      frameStyle: customTheme.frameStyle || base.frameStyle,
      frameRadiusPx:
        typeof customTheme.frameRadiusPx === 'number'
          ? customTheme.frameRadiusPx
          : base.frameRadiusPx,
      editorialSerif:
        typeof customTheme.editorialSerif === 'boolean'
          ? customTheme.editorialSerif
          : base.editorialSerif,
      headlineTransform: customTheme.headlineTransform || base.headlineTransform,
      chapterNumbers:
        typeof customTheme.chapterNumbers === 'boolean'
          ? customTheme.chapterNumbers
          : base.chapterNumbers,
      springConfig: input.customTemplate?.animationConfig?.springConfig || base.springConfig,
    };
  }, [input.stylePreset, input.customTemplate]);

  const accent = useMemo(() => {
    if (input.customTemplate?.customization?.accentColorOverride) {
      return input.customTemplate.customization.accentColorOverride;
    }
    if (input.customTemplate?.theme?.accentColor) {
      return input.customTemplate.theme.accentColor;
    }
    return resolveBrandAccent(input.analysis, profile);
  }, [input.analysis, input.customTemplate, profile]);

  const secondaryAccent =
    input.customTemplate?.customization?.secondaryColorOverride ||
    input.customTemplate?.theme?.secondaryAccentColor ||
    input.analysis?.brandColors?.secondary ||
    accent;
  const intensityMul =
    getIntensityMultiplier(input.animationIntensity || 'balanced') *
    getCreativeFactor(input.creativeLevel || 'extra-creative') *
    getSpeedFactor(input.motionSpeed || 'normal');
  const typographyStyle = input.typographyStyle || 'auto';

  const copy = useMemo(
    () =>
      buildLocalizedSceneCopy({
        scene,
        analysis: input.analysis,
        projectName: input.projectName,
        websiteUrl: input.websiteUrl,
        screenshots: input.screenshots,
        language: input.language || 'en',
        customHeadline: input.customHeadline,
        customSubheadline: input.customSubheadline,
      }),
    [
      scene,
      input.analysis,
      input.projectName,
      input.websiteUrl,
      input.screenshots,
      input.language,
      input.customHeadline,
      input.customSubheadline,
    ]
  );

  const primaryShot = resolvePrimaryShot(input.screenshots, scene);

  const renderContent = () => {
    switch (scene.component) {
      case 'KineticTypographyHook':
        return (
          <KineticTypographyHookScene
            scene={scene}
            copy={copy}
            profile={profile}
            accent={accent}
            analysis={input.analysis}
            primaryShot={primaryShot}
            showDescriptions={input.showDescriptions}
            intensityMul={intensityMul}
            typographyStyle={typographyStyle}
            sceneNumber={sceneNumber}
          />
        );
      case 'BrandIdentityReveal':
        return (
          <BrandIdentityRevealScene
            scene={scene}
            copy={copy}
            profile={profile}
            accent={accent}
            analysis={input.analysis}
            primaryShot={primaryShot}
            showDescriptions={input.showDescriptions}
            intensityMul={intensityMul}
            typographyStyle={typographyStyle}
            sceneNumber={sceneNumber}
          />
        );
      case 'ExplodedUiLayers':
        return (
          <ExplodedUiLayersScene
            scene={scene}
            copy={copy}
            profile={profile}
            accent={accent}
            analysis={input.analysis}
            screenshots={input.screenshots}
            primaryShot={primaryShot}
            showDescriptions={input.showDescriptions}
            intensityMul={intensityMul}
            typographyStyle={typographyStyle}
            sceneNumber={sceneNumber}
          />
        );
      case 'SplitScreenEditorial':
        return (
          <SplitScreenEditorialScene
            scene={scene}
            copy={copy}
            profile={profile}
            accent={accent}
            analysis={input.analysis}
            screenshots={input.screenshots}
            primaryShot={primaryShot}
            showDescriptions={input.showDescriptions}
            intensityMul={intensityMul}
            typographyStyle={typographyStyle}
            sceneNumber={sceneNumber}
          />
        );
      case 'BentoGridShowcase':
        return (
          <BentoGridShowcaseScene
            scene={scene}
            copy={copy}
            profile={profile}
            accent={accent}
            analysis={input.analysis}
            screenshots={input.screenshots}
            primaryShot={primaryShot}
            showDescriptions={input.showDescriptions}
            intensityMul={intensityMul}
            typographyStyle={typographyStyle}
            sceneNumber={sceneNumber}
          />
        );
      case 'DigitalBlueprintReveal':
        return (
          <DigitalBlueprintRevealScene
            scene={scene}
            copy={copy}
            profile={profile}
            accent={accent}
            analysis={input.analysis}
            screenshots={input.screenshots}
            primaryShot={primaryShot}
            showDescriptions={input.showDescriptions}
            intensityMul={intensityMul}
            typographyStyle={typographyStyle}
            sceneNumber={sceneNumber}
          />
        );
      case 'ParallaxFloatingCards':
        return (
          <ParallaxFloatingCardsScene
            scene={scene}
            copy={copy}
            profile={profile}
            accent={accent}
            analysis={input.analysis}
            screenshots={input.screenshots}
            primaryShot={primaryShot}
            showDescriptions={input.showDescriptions}
            intensityMul={intensityMul}
            typographyStyle={typographyStyle}
            sceneNumber={sceneNumber}
          />
        );
      case 'CircularSpotlightReveal':
        return (
          <CircularSpotlightRevealScene
            scene={scene}
            copy={copy}
            profile={profile}
            accent={accent}
            analysis={input.analysis}
            screenshots={input.screenshots}
            primaryShot={primaryShot}
            showDescriptions={input.showDescriptions}
            intensityMul={intensityMul}
            typographyStyle={typographyStyle}
            sceneNumber={sceneNumber}
          />
        );
      case 'CinematicProjectIntro':
        return (
          <BrandIntroScene
            copy={copy}
            profile={profile}
            accent={accent}
            analysis={input.analysis}
            primaryShot={primaryShot}
            showDescriptions={input.showDescriptions}
            intensityMul={intensityMul}
            sceneNumber={sceneNumber}
          />
        );
      case 'WebsiteBuildReveal':
        return (
          <WireframeBuildScene
            copy={copy}
            profile={profile}
            accent={accent}
            analysis={input.analysis}
            primaryShot={primaryShot}
            showDescriptions={input.showDescriptions}
            intensityMul={intensityMul}
            sceneNumber={sceneNumber}
          />
        );
      case 'TypographyAnimation':
        return (
          <TypographySystemScene
            copy={copy}
            profile={profile}
            accent={accent}
            analysis={input.analysis}
            primaryShot={primaryShot}
            showDescriptions={input.showDescriptions}
            intensityMul={intensityMul}
            sceneNumber={sceneNumber}
          />
        );
      case 'HeroSectionReveal':
        return (
          <HeroRevealScene
            scene={scene}
            copy={copy}
            profile={profile}
            accent={accent}
            analysis={input.analysis}
            primaryShot={primaryShot}
            showDescriptions={input.showDescriptions}
            intensityMul={intensityMul}
          />
        );
      case 'ImageMaskReveal':
        return (
          <ImageMaskRevealScene
            scene={scene}
            copy={copy}
            profile={profile}
            accent={accent}
            analysis={input.analysis}
            primaryShot={primaryShot}
            showDescriptions={input.showDescriptions}
            intensityMul={intensityMul}
          />
        );
      case 'WebsiteScroll':
        return (
          <FullPageScrollScene
            scene={scene}
            copy={copy}
            profile={profile}
            accent={accent}
            analysis={input.analysis}
            primaryShot={primaryShot}
            showDescriptions={input.showDescriptions}
            intensityMul={intensityMul}
          />
        );
      case 'UIComponentHighlight':
        return (
          <UiFeatureHighlightScene
            scene={scene}
            copy={copy}
            profile={profile}
            accent={accent}
            analysis={input.analysis}
            primaryShot={primaryShot}
            showDescriptions={input.showDescriptions}
            intensityMul={intensityMul}
          />
        );
      case 'DeviceTransition':
        return (
          <DeviceTransitionScene
            copy={copy}
            profile={profile}
            accent={accent}
            screenshots={input.screenshots}
            language={input.language || 'en'}
            showDescriptions={input.showDescriptions}
            intensityMul={intensityMul}
          />
        );
      case 'ResponsiveShowcase':
        return (
          <ResponsiveShowcaseScene
            copy={copy}
            profile={profile}
            accent={accent}
            screenshots={input.screenshots}
            language={input.language || 'en'}
            showDescriptions={input.showDescriptions}
            intensityMul={intensityMul}
          />
        );
      case 'MultiDeviceFinalReveal':
      default:
        return (
          <MultiDeviceFinaleScene
            copy={copy}
            profile={profile}
            accent={accent}
            screenshots={input.screenshots}
            language={input.language || 'en'}
            showDescriptions={input.showDescriptions}
            intensityMul={intensityMul}
          />
        );
    }
  };

  return (
    <AbsoluteFill>
      <SceneBackdrop
        profile={profile}
        backgroundStyle={scene.backgroundStyle}
        accent={accent}
        secondaryAccent={secondaryAccent}
        sceneNumber={sceneNumber}
        totalScenes={totalScenes}
        domain={copy.footerLabel}
        isRtl={copy.isRtl}
      />
      {input.customTemplate?.decorativeSvgDataUrl && (
        <img
          src={input.customTemplate.decorativeSvgDataUrl}
          alt=""
          style={{
            position: 'absolute',
            right: 28,
            bottom: 24,
            width: 84,
            height: 84,
            opacity: 0.32,
            pointerEvents: 'none',
          }}
        />
      )}
      {renderContent()}
    </AbsoluteFill>
  );
};

/**
 * Master Remotion Website Presentation Composition (Studio 2.0).
 * Shared identically by @remotion/player (live preview), @remotion/player <Thumbnail>
 * (Template Gallery), and @remotion/web-renderer renderMediaOnWeb() (high-bitrate MP4/WebM export).
 */
export const WebsitePresentationComposition: React.FC<RemotionWebsiteInputProps> = (props) => {
  const { fps, durationInFrames } = useVideoConfig();
  const plan = useMemo(
    () => calculateRemotionTimeline(props.scenes || [], fps, props.stylePreset),
    [props.scenes, fps, props.stylePreset]
  );

  // Developer-approved Type B Advanced Remotion Composition dispatch (zero eval)
  if (
    props.customTemplate &&
    props.customTemplate.templateType === 'advanced-remotion' &&
    props.customTemplate.approvedForExecution &&
    props.assetBindings
  ) {
    const ApprovedComponent = getLoadedApprovedAdvancedTemplate(props.customTemplate.templateId);
    if (ApprovedComponent) {
      return (
        <ApprovedComponent
          input={props}
          bindings={props.assetBindings}
          customTemplate={props.customTemplate}
        />
      );
    }
  }

  // Dedicated Cinematic Responsive Morph — Pro continuous 6-scene composition
  if (!props.customTemplate && props.stylePreset === 'cinematic-responsive-morph-pro') {
    return <CinematicResponsiveMorphProComposition {...props} />;
  }

  const isRtl = props.language === 'ar';
  const baseVol = Math.max(0, Math.min(1, props.audioVolume ?? 0.65));
  const fadeInFrames = Math.max(1, Math.round((props.audioFadeInSec ?? 0.45) * fps));
  const fadeOutFrames = Math.max(1, Math.round((props.audioFadeOutSec ?? 0.9) * fps));

  if (plan.items.length === 0) {
    return (
      <AbsoluteFill
        style={{
          backgroundColor: '#09090B',
          color: '#E4E4E7',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: '"Plus Jakarta Sans", sans-serif',
          fontSize: 28,
        }}
      >
        {props.projectName || 'Website Presentation'}
      </AbsoluteFill>
    );
  }

  return (
    <AbsoluteFill style={{ backgroundColor: '#050507' }}>
      {props.audioSrcUrl && (
        <Audio
          src={props.audioSrcUrl}
          volume={(f) => {
            const fadeIn = interpolate(f, [0, fadeInFrames], [0, 1], {
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp',
            });
            const fadeOut = interpolate(
              f,
              [Math.max(0, durationInFrames - fadeOutFrames), durationInFrames],
              [1, 0],
              {
                extrapolateLeft: 'clamp',
                extrapolateRight: 'clamp',
              }
            );
            return baseVol * fadeIn * fadeOut;
          }}
        />
      )}
      <TransitionSeries>
        {plan.items.map((item, idx) => (
          <React.Fragment key={item.scene.id || `scene-${idx}`}>
            <TransitionSeries.Sequence durationInFrames={item.durationInFrames}>
              <SingleSceneRenderer
                scene={item.scene}
                sceneNumber={idx + 1}
                totalScenes={plan.items.length}
                input={props}
              />
            </TransitionSeries.Sequence>
            {item.transitionFrames > 0 &&
              renderSceneTransition(item.scene.transition, item.transitionFrames, isRtl)}
          </React.Fragment>
        ))}
      </TransitionSeries>
    </AbsoluteFill>
  );
};
