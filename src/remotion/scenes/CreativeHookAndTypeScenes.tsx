import React from 'react';
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { TypographyStyleId, VideoScene, WebsiteAnalysis } from '../../types/video';
import type { LocalizedSceneCopy } from '../descriptions';
import type { RemotionPresetVisualProfile } from '../presets';
import type { RemotionScreenshotSource } from '../types';
import { SegmentedScreenshotView } from '../SegmentedScreenshotView';
import {
  BlueprintCoordinateGrid,
  computeCameraStyle,
  KineticHeadline,
  resolveFontFamily,
} from '../motion/MotionPrimitives';

interface CreativeHookSceneProps {
  scene: VideoScene;
  copy: LocalizedSceneCopy;
  profile: RemotionPresetVisualProfile;
  accent: string;
  analysis: WebsiteAnalysis | null;
  primaryShot?: RemotionScreenshotSource;
  showDescriptions: boolean;
  intensityMul: number;
  typographyStyle?: TypographyStyleId;
  sceneNumber: number;
}

/**
 * KineticTypographyHook:
 * High-impact Awwwards-caliber opening hook pairing oversized staggered kinetic display
 * typography with a diagonally masked preview of the real captured website.
 */
export const KineticTypographyHookScene: React.FC<CreativeHookSceneProps> = ({
  scene,
  copy,
  profile,
  accent,
  primaryShot,
  showDescriptions,
  intensityMul,
  typographyStyle = 'auto',
  sceneNumber,
}) => {
  const frame = useCurrentFrame();
  const { width, height, fps, durationInFrames } = useVideoConfig();
  const isVertical = height > width;
  const isSquare = Math.abs(width - height) < 80;
  const fontFamily = resolveFontFamily(profile, typographyStyle, copy.isRtl);

  const ruleProgress = spring({
    frame,
    fps,
    config: { damping: 24, stiffness: 120, mass: 0.9 },
  });

  const teaserSpring = spring({
    frame: Math.max(0, frame - 10),
    fps,
    config: profile.springConfig,
  });

  const wipePct = interpolate(teaserSpring, [0, 1], [100, 0]);
  const scrollDrift = interpolate(frame, [0, durationInFrames], [0, 0.14], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic),
  });

  const cameraStyle = computeCameraStyle({
    camera: scene.cameraMovement,
    frame,
    durationInFrames,
    intensityMul: intensityMul * 0.75,
  });

  const padX = Math.round(width * 0.065);
  const padY = Math.round(height * 0.09);
  const teaserW = isVertical ? Math.round(width * 0.86) : isSquare ? Math.round(width * 0.54) : Math.round(width * 0.44);
  const teaserH = isVertical ? Math.round(height * 0.36) : Math.round(height * 0.64);
  const headlineSize = isVertical
    ? Math.round(width * 0.088)
    : isSquare
      ? Math.round(width * 0.064)
      : Math.round(width * 0.056);

  return (
    <div
      dir={copy.isRtl ? 'rtl' : 'ltr'}
      style={{
        position: 'absolute',
        inset: 0,
        padding: `${padY}px ${padX}px`,
        display: 'flex',
        flexDirection: isVertical ? 'column' : 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: isVertical ? 32 : Math.round(width * 0.045),
        ...cameraStyle,
      }}
    >
      <BlueprintCoordinateGrid
        accent={accent}
        isLight={profile.isLightTheme}
        progress={ruleProgress}
        columns={6}
        rows={4}
      />

      {/* Left / Top Kinetic Typography Column */}
      <div
        style={{
          flex: 1,
          minWidth: 0,
          zIndex: 2,
          display: 'flex',
          flexDirection: 'column',
          alignItems: isVertical ? 'center' : 'flex-start',
          textAlign: isVertical ? 'center' : copy.isRtl ? 'right' : 'left',
          gap: 18,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            opacity: interpolate(frame, [0, 14], [0, 1], { extrapolateRight: 'clamp' }),
          }}
        >
          <span
            style={{
              width: Math.round(38 * ruleProgress),
              height: 2,
              backgroundColor: accent,
              display: 'inline-block',
            }}
          />
          <span
            style={{
              fontFamily: '"JetBrains Mono", ui-monospace, monospace',
              fontSize: Math.max(11, Math.round(width * 0.011)),
              letterSpacing: '0.16em',
              textTransform: 'uppercase',
              color: accent,
            }}
          >
            {`0${sceneNumber}`} · {copy.kicker}
          </span>
        </div>

        <KineticHeadline
          text={copy.title}
          fontSize={headlineSize}
          color={profile.textPrimary}
          accent={accent}
          fontFamily={fontFamily}
          fontWeight={profile.headlineWeight}
          letterSpacing={profile.headlineTracking}
          textTransform={profile.headlineTransform}
          align={isVertical ? 'center' : copy.isRtl ? 'right' : 'left'}
          startFrame={3}
          staggerFrames={4}
          isRtl={copy.isRtl}
          highlightLastWord
        />

        {showDescriptions && (
          <p
            style={{
              margin: 0,
              maxWidth: isVertical ? '92%' : '90%',
              fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
              fontSize: Math.max(14, Math.round(width * (isVertical ? 0.028 : 0.0145))),
              lineHeight: 1.55,
              color: profile.textMuted,
              opacity: interpolate(frame, [14, 28], [0, 1], { extrapolateRight: 'clamp' }),
              transform: `translate3d(0, ${interpolate(frame, [14, 28], [14, 0], { extrapolateRight: 'clamp' })}px, 0)`,
            }}
          >
            {copy.description}
          </p>
        )}

        <div
          style={{
            marginTop: 8,
            paddingTop: 14,
            borderTop: `1px solid ${profile.borderColor}`,
            width: isVertical ? '70%' : '82%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: isVertical ? 'center' : 'space-between',
            gap: 16,
            fontFamily: '"JetBrains Mono", ui-monospace, monospace',
            fontSize: Math.max(11, Math.round(width * 0.0105)),
            color: profile.textMuted,
            opacity: interpolate(frame, [18, 32], [0, 1], { extrapolateRight: 'clamp' }),
          }}
        >
          <span>{copy.footerLabel}</span>
          <span>{profile.displayName}</span>
        </div>
      </div>

      {/* Right / Bottom Diagonally Masked Live Website Teaser */}
      <div
        style={{
          position: 'relative',
          width: teaserW,
          height: teaserH,
          flexShrink: 0,
          zIndex: 2,
          borderRadius: profile.frameRadiusPx,
          overflow: 'hidden',
          border: `1px solid ${profile.borderColor}`,
          boxShadow: profile.isLightTheme
            ? '0 32px 72px rgba(15,23,42,0.16)'
            : `0 40px 96px rgba(0,0,0,0.72), 0 0 0 1px ${accent}22`,
          clipPath: `polygon(0 ${wipePct}%, 100% ${Math.max(0, wipePct - 14)}%, 100% 100%, 0 100%)`,
          transform: `translate3d(0, ${interpolate(teaserSpring, [0, 1], [28, 0])}px, 0)`,
        }}
      >
        <SegmentedScreenshotView
          source={primaryShot}
          width={teaserW}
          height={teaserH}
          scrollProgress={scrollDrift}
          fallbackBg={profile.bgSecondary}
          fallbackLabel={copy.footerLabel}
          zoom={1.04}
        />
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background:
              'linear-gradient(135deg, rgba(255,255,255,0.08) 0%, transparent 38%, rgba(0,0,0,0.18) 100%)',
            pointerEvents: 'none',
          }}
        />
      </div>
    </div>
  );
};

/**
 * BrandIdentityReveal:
 * Showcases the real extracted brand colors, typography hierarchy, and domain lockup
 * transitioning directly into the live website interface.
 */
export const BrandIdentityRevealScene: React.FC<CreativeHookSceneProps> = ({
  scene,
  copy,
  profile,
  accent,
  analysis,
  primaryShot,
  showDescriptions,
  intensityMul,
  typographyStyle = 'auto',
}) => {
  const frame = useCurrentFrame();
  const { width, height, fps, durationInFrames } = useVideoConfig();
  const isVertical = height > width;
  const fontFamily = resolveFontFamily(profile, typographyStyle, copy.isRtl);

  const swatches = (
    analysis?.brandColors?.swatches && analysis.brandColors.swatches.length >= 3
      ? analysis.brandColors.swatches
      : [
          analysis?.brandColors?.primary || accent,
          analysis?.brandColors?.secondary || '#1E293B',
          analysis?.brandColors?.accent || accent,
          analysis?.brandColors?.background || profile.bgSecondary,
          analysis?.brandColors?.text || profile.textPrimary,
        ]
  ).slice(0, 5);

  const headingFont = analysis?.typography?.headingFont || 'Display Sans';
  const bodyFont = analysis?.typography?.bodyFont || 'Editorial Sans';
  const padX = Math.round(width * 0.065);
  const padY = Math.round(height * 0.085);

  const cameraStyle = computeCameraStyle({
    camera: scene.cameraMovement,
    frame,
    durationInFrames,
    intensityMul: intensityMul * 0.65,
  });

  const previewW = isVertical ? Math.round(width * 0.86) : Math.round(width * 0.48);
  const previewH = isVertical ? Math.round(height * 0.34) : Math.round(height * 0.58);
  const previewSpring = spring({
    frame: Math.max(0, frame - 14),
    fps,
    config: profile.springConfig,
  });

  return (
    <div
      dir={copy.isRtl ? 'rtl' : 'ltr'}
      style={{
        position: 'absolute',
        inset: 0,
        padding: `${padY}px ${padX}px`,
        display: 'flex',
        flexDirection: isVertical ? 'column' : 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: isVertical ? 28 : Math.round(width * 0.045),
        ...cameraStyle,
      }}
    >
      {/* Left: Brand Palette Spectrum & Typography Specimen */}
      <div
        style={{
          flex: 1,
          minWidth: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: isVertical ? 18 : 24,
        }}
      >
        <div
          style={{
            fontFamily: '"JetBrains Mono", ui-monospace, monospace',
            fontSize: Math.max(11, Math.round(width * 0.0105)),
            letterSpacing: '0.16em',
            textTransform: 'uppercase',
            color: accent,
          }}
        >
          {copy.kicker}
        </div>

        <KineticHeadline
          text={copy.title}
          fontSize={isVertical ? Math.round(width * 0.072) : Math.round(width * 0.04)}
          color={profile.textPrimary}
          accent={accent}
          fontFamily={fontFamily}
          fontWeight={profile.headlineWeight}
          letterSpacing={profile.headlineTracking}
          isRtl={copy.isRtl}
          startFrame={2}
        />

        {/* Real Extracted Color Swatch Bars */}
        <div style={{ display: 'flex', gap: 10, width: '100%' }}>
          {swatches.map((hex, i) => {
            const p = spring({
              frame: Math.max(0, frame - (6 + i * 3)),
              fps,
              config: { damping: 20, stiffness: 140 },
            });
            return (
              <div
                key={`${hex}-${i}`}
                style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  opacity: p,
                  transform: `translate3d(0, ${interpolate(p, [0, 1], [18, 0])}px, 0)`,
                }}
              >
                <div
                  style={{
                    height: isVertical ? 54 : 74,
                    borderRadius: Math.min(12, profile.frameRadiusPx),
                    backgroundColor: hex,
                    border: `1px solid ${profile.borderColor}`,
                    boxShadow: '0 10px 24px rgba(0,0,0,0.22)',
                  }}
                />
                <span
                  style={{
                    fontFamily: '"JetBrains Mono", ui-monospace, monospace',
                    fontSize: Math.max(9, Math.round(width * 0.0085)),
                    color: profile.textMuted,
                    textTransform: 'uppercase',
                  }}
                >
                  {hex}
                </span>
              </div>
            );
          })}
        </div>

        {/* Real Typography Specimen Row */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 20,
            paddingTop: 14,
            borderTop: `1px solid ${profile.borderColor}`,
            opacity: interpolate(frame, [16, 30], [0, 1], { extrapolateRight: 'clamp' }),
          }}
        >
          <div
            style={{
              fontFamily,
              fontSize: isVertical ? 48 : 62,
              fontWeight: 700,
              lineHeight: 1,
              color: profile.textPrimary,
              letterSpacing: '-0.04em',
            }}
          >
            Aa
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
            <div
              style={{
                fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
                fontSize: Math.max(13, Math.round(width * 0.013)),
                fontWeight: 600,
                color: profile.textPrimary,
              }}
            >
              {headingFont} / {bodyFont}
            </div>
            {showDescriptions && (
              <div
                style={{
                  fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
                  fontSize: Math.max(12, Math.round(width * 0.0115)),
                  color: profile.textMuted,
                  lineHeight: 1.45,
                }}
              >
                {copy.description}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Right: Live Website Translating Brand System into Interface */}
      <div
        style={{
          width: previewW,
          height: previewH,
          flexShrink: 0,
          borderRadius: profile.frameRadiusPx,
          overflow: 'hidden',
          border: `1px solid ${profile.borderColor}`,
          boxShadow: profile.isLightTheme
            ? '0 30px 70px rgba(15,23,42,0.14)'
            : `0 36px 90px rgba(0,0,0,0.68), 0 0 0 1px ${accent}22`,
          opacity: previewSpring,
          transform: `translate3d(${interpolate(previewSpring, [0, 1], [36, 0])}px, 0, 0) scale(${interpolate(previewSpring, [0, 1], [0.95, 1])})`,
        }}
      >
        <SegmentedScreenshotView
          source={primaryShot}
          width={previewW}
          height={previewH}
          scrollProgress={interpolate(frame, [0, durationInFrames], [0, 0.12], {
            extrapolateRight: 'clamp',
          })}
          fallbackBg={profile.bgSecondary}
          fallbackLabel={copy.footerLabel}
        />
      </div>
    </div>
  );
};
