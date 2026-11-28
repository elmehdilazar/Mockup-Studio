import React from 'react';
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { DeviceKind } from '../../types/mockup';
import type { TypographyStyleId, VideoScene, WebsiteAnalysis } from '../../types/video';
import type { LocalizedSceneCopy } from '../descriptions';
import type { RemotionPresetVisualProfile } from '../presets';
import type { RemotionScreenshotSource } from '../types';
import { SegmentedScreenshotView } from '../SegmentedScreenshotView';
import { DeviceFrame } from './DeviceFrame';
import {
  ArchitecturalCallout,
  BlueprintCoordinateGrid,
  computeCameraStyle,
  KineticHeadline,
  resolveFontFamily,
} from '../motion/MotionPrimitives';

interface AdvancedSceneProps {
  scene: VideoScene;
  copy: LocalizedSceneCopy;
  profile: RemotionPresetVisualProfile;
  accent: string;
  analysis: WebsiteAnalysis | null;
  screenshots: Partial<Record<DeviceKind, RemotionScreenshotSource>>;
  primaryShot?: RemotionScreenshotSource;
  showDescriptions: boolean;
  intensityMul: number;
  typographyStyle?: TypographyStyleId;
  sceneNumber: number;
}

/**
 * ExplodedUiLayers:
 * Slices the real captured website into 3 authentic structural bands (Navigation Header,
 * Above-the-Fold Hero, Primary Content Block), floats them apart in calibrated perspective
 * with architectural callouts, then smoothly reassembles them into the complete live webpage.
 */
export const ExplodedUiLayersScene: React.FC<AdvancedSceneProps> = ({
  scene,
  copy,
  profile,
  accent,
  primaryShot,
  showDescriptions,
  intensityMul,
  typographyStyle = 'auto',
}) => {
  const frame = useCurrentFrame();
  const { width, height, durationInFrames } = useVideoConfig();
  const isVertical = height > width;
  const fontFamily = resolveFontFamily(profile, typographyStyle, copy.isRtl);

  // Explode out during frames 0..38%, hold inspected layers 38..68%, snap back together 68..94%
  const t = frame / Math.max(1, durationInFrames - 1);
  const explodeAmount =
    t < 0.35
      ? interpolate(t, [0.05, 0.35], [0, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
          easing: Easing.out(Easing.cubic),
        })
      : t < 0.68
        ? 1
        : interpolate(t, [0.68, 0.92], [1, 0], {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
            easing: Easing.inOut(Easing.cubic),
          });

  const frameW = isVertical ? Math.round(width * 0.84) : Math.round(width * 0.56);
  const frameH = isVertical ? Math.round(height * 0.42) : Math.round(height * 0.56);
  const gapPx = Math.round((isVertical ? 26 : 34) * explodeAmount * Math.min(1.2, intensityMul));
  const tiltDeg = 14 * explodeAmount;

  const bands: Array<{
    key: string;
    index: string;
    label: string;
    detail: string;
    topPct: number;
    heightPct: number;
    zOffset: number;
  }> = [
    {
      key: 'nav',
      index: '01',
      label: 'Header & Navigation',
      detail: copy.footerLabel,
      topPct: 0,
      heightPct: 16,
      zOffset: 42,
    },
    {
      key: 'hero',
      index: '02',
      label: 'Primary Hero Viewport',
      detail: copy.title,
      topPct: 16,
      heightPct: 48,
      zOffset: 16,
    },
    {
      key: 'body',
      index: '03',
      label: 'Content Architecture',
      detail: 'Native responsive layout blocks',
      topPct: 64,
      heightPct: 36,
      zOffset: -12,
    },
  ];

  const cameraStyle = computeCameraStyle({
    camera: scene.cameraMovement,
    frame,
    durationInFrames,
    intensityMul: intensityMul * 0.5,
  });

  return (
    <div
      dir={copy.isRtl ? 'rtl' : 'ltr'}
      style={{
        position: 'absolute',
        inset: 0,
        padding: `${Math.round(height * 0.08)}px ${Math.round(width * 0.06)}px`,
        display: 'flex',
        flexDirection: isVertical ? 'column' : 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: isVertical ? 26 : 36,
        ...cameraStyle,
      }}
    >
      {/* Left Header + Live Callouts */}
      <div
        style={{
          width: isVertical ? '100%' : '34%',
          display: 'flex',
          flexDirection: 'column',
          gap: 18,
          zIndex: 4,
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
          fontSize={isVertical ? Math.round(width * 0.068) : Math.round(width * 0.036)}
          color={profile.textPrimary}
          accent={accent}
          fontFamily={fontFamily}
          fontWeight={profile.headlineWeight}
          letterSpacing={profile.headlineTracking}
          isRtl={copy.isRtl}
          startFrame={2}
        />
        {showDescriptions && (
          <p
            style={{
              margin: 0,
              fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
              fontSize: Math.max(13, Math.round(width * 0.0125)),
              lineHeight: 1.55,
              color: profile.textMuted,
            }}
          >
            {copy.description}
          </p>
        )}

        {!isVertical && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 8 }}>
            {bands.map((b, i) => (
              <ArchitecturalCallout
                key={b.key}
                index={b.index}
                label={b.label}
                detail={b.detail}
                accent={accent}
                isLight={profile.isLightTheme}
                opacity={interpolate(explodeAmount, [0.15 + i * 0.12, 0.55 + i * 0.12], [0.25, 1], {
                  extrapolateLeft: 'clamp',
                  extrapolateRight: 'clamp',
                })}
                slidePx={interpolate(explodeAmount, [0, 1], [-10, 0])}
              />
            ))}
          </div>
        )}
      </div>

      {/* Right: Exploded & Reassembling Real Website Layers */}
      <div
        style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          perspective: 1800,
        }}
      >
        <div
          style={{
            position: 'relative',
            width: frameW,
            height: frameH + gapPx * 2,
            transform: `rotateX(${tiltDeg.toFixed(2)}deg) rotateY(${(-tiltDeg * 0.72).toFixed(2)}deg)`,
            transformStyle: 'preserve-3d',
          }}
        >
          {bands.map((band, idx) => {
            const bandTopPx = Math.round((band.topPct / 100) * frameH);
            const bandHeightPx = Math.round((band.heightPct / 100) * frameH);
            const explodedTop = bandTopPx + idx * gapPx;
            const translateX = (idx - 1) * 14 * explodeAmount;

            return (
              <div
                key={band.key}
                style={{
                  position: 'absolute',
                  left: 0,
                  top: explodedTop,
                  width: frameW,
                  height: bandHeightPx,
                  overflow: 'hidden',
                  borderRadius:
                    explodeAmount > 0.08
                      ? Math.min(12, profile.frameRadiusPx)
                      : idx === 0
                        ? `${profile.frameRadiusPx}px ${profile.frameRadiusPx}px 0 0`
                        : idx === 2
                          ? `0 0 ${profile.frameRadiusPx}px ${profile.frameRadiusPx}px`
                          : 0,
                  border: `1px solid ${explodeAmount > 0.08 ? `${accent}55` : profile.borderColor}`,
                  boxShadow:
                    explodeAmount > 0.08
                      ? `0 ${18 + idx * 6}px 44px rgba(0,0,0,${profile.isLightTheme ? 0.16 : 0.62})`
                      : 'none',
                  transform: `translate3d(${translateX}px, 0, ${band.zOffset * explodeAmount}px)`,
                  backgroundColor: profile.bgSecondary,
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: -bandTopPx,
                    width: frameW,
                    height: frameH,
                  }}
                >
                  <SegmentedScreenshotView
                    source={primaryShot}
                    width={frameW}
                    height={frameH}
                    scrollProgress={0}
                    fallbackBg={profile.bgSecondary}
                    fallbackLabel={copy.footerLabel}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/**
 * SplitScreenEditorial:
 * Coordinated asymmetric dual-panel split screen pairing Swiss/agency editorial typography
 * on one half with full-bleed continuous vertical scroll of the real captured website on the other.
 */
export const SplitScreenEditorialScene: React.FC<AdvancedSceneProps> = ({
  scene,
  copy,
  profile,
  accent,
  analysis,
  primaryShot,
  showDescriptions,
  typographyStyle = 'auto',
  sceneNumber,
}) => {
  const frame = useCurrentFrame();
  const { width, height, fps, durationInFrames } = useVideoConfig();
  const isVertical = height > width;
  const fontFamily = resolveFontFamily(profile, typographyStyle, copy.isRtl);

  const splitEnter = spring({
    frame,
    fps,
    config: { damping: 24, stiffness: 120 },
  });

  const scrollProgress = interpolate(
    frame,
    [0, durationInFrames],
    [scene.scrollStartPct ?? 0.04, scene.scrollEndPct ?? 0.68],
    {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
      easing: Easing.inOut(Easing.cubic),
    }
  );

  const panelW = isVertical ? width : Math.round(width * 0.56);
  const panelH = isVertical ? Math.round(height * 0.56) : height;
  const sections = (analysis?.sections || []).slice(0, 4);

  return (
    <div
      dir={copy.isRtl ? 'rtl' : 'ltr'}
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: isVertical ? 'column' : 'row',
      }}
    >
      {/* Editorial Narrative Half */}
      <div
        style={{
          flex: 1,
          padding: `${Math.round(height * 0.08)}px ${Math.round(width * 0.055)}px`,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          borderRight: !isVertical && !copy.isRtl ? `1px solid ${profile.borderColor}` : undefined,
          borderLeft: !isVertical && copy.isRtl ? `1px solid ${profile.borderColor}` : undefined,
          borderBottom: isVertical ? `1px solid ${profile.borderColor}` : undefined,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontFamily: '"JetBrains Mono", ui-monospace, monospace',
            fontSize: Math.max(11, Math.round(width * 0.0105)),
            color: profile.textMuted,
            letterSpacing: '0.12em',
            textTransform: 'uppercase',
          }}
        >
          <span style={{ color: accent }}>{`0${sceneNumber}`} · {copy.kicker}</span>
          <span>{copy.footerLabel}</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <KineticHeadline
            text={copy.title}
            fontSize={isVertical ? Math.round(width * 0.068) : Math.round(width * 0.038)}
            color={profile.textPrimary}
            accent={accent}
            fontFamily={fontFamily}
            fontWeight={profile.headlineWeight}
            letterSpacing={profile.headlineTracking}
            isRtl={copy.isRtl}
            startFrame={4}
          />
          {showDescriptions && (
            <p
              style={{
                margin: 0,
                fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
                fontSize: Math.max(13, Math.round(width * 0.013)),
                lineHeight: 1.55,
                color: profile.textMuted,
              }}
            >
              {copy.description}
            </p>
          )}
        </div>

        {/* Real Detected Page Architecture Index */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {sections.length > 0 ? (
            sections.map((sec, idx) => (
              <div
                key={sec.id || idx}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingTop: 8,
                  borderTop: `1px solid ${profile.borderColor}`,
                  fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
                  fontSize: Math.max(11, Math.round(width * 0.011)),
                  color: idx === 0 ? profile.textPrimary : profile.textMuted,
                  opacity: interpolate(frame, [10 + idx * 4, 22 + idx * 4], [0, 1], {
                    extrapolateLeft: 'clamp',
                    extrapolateRight: 'clamp',
                  }),
                }}
              >
                <span style={{ fontWeight: idx === 0 ? 600 : 400 }}>{sec.title}</span>
                <span
                  style={{
                    fontFamily: '"JetBrains Mono", ui-monospace, monospace',
                    fontSize: 10,
                    color: accent,
                    textTransform: 'uppercase',
                  }}
                >
                  {sec.kind}
                </span>
              </div>
            ))
          ) : (
            <div
              style={{
                height: 2,
                width: `${Math.round(splitEnter * 100)}%`,
                backgroundColor: accent,
              }}
            />
          )}
        </div>
      </div>

      {/* Live Website Full-Bleed Split Panel */}
      <div
        style={{
          width: panelW,
          height: panelH,
          position: 'relative',
          overflow: 'hidden',
          backgroundColor: profile.bgSecondary,
          clipPath: `inset(0 0 ${Math.round((1 - splitEnter) * 100)}% 0)`,
        }}
      >
        <SegmentedScreenshotView
          source={primaryShot}
          width={panelW}
          height={panelH}
          scrollProgress={scrollProgress}
          fallbackBg={profile.bgSecondary}
          fallbackLabel={copy.footerLabel}
        />
      </div>
    </div>
  );
};

/**
 * BentoGridShowcase:
 * Dynamic modular Bento mosaic combining the real captured Desktop view, real Smartphone view
 * (only when captured—never stretching desktop into mobile), brand color spectrum, and real
 * website navigation/architecture metadata.
 */
export const BentoGridShowcaseScene: React.FC<AdvancedSceneProps> = ({
  scene,
  copy,
  profile,
  accent,
  analysis,
  screenshots,
  primaryShot,
  showDescriptions,
  intensityMul,
  typographyStyle = 'auto',
}) => {
  const frame = useCurrentFrame();
  const { width, height, fps, durationInFrames } = useVideoConfig();
  const isVertical = height > width;
  const fontFamily = resolveFontFamily(profile, typographyStyle, copy.isRtl);

  const desktopShot = screenshots.desktop || screenshots.laptop || primaryShot;
  const mobileShot = screenshots.smartphone;
  const padX = Math.round(width * 0.05);
  const padY = Math.round(height * 0.075);
  const gap = Math.round(Math.min(width, height) * 0.018);

  const gridW = width - padX * 2;
  const gridH = height - padY * 2;
  const heroTileW = isVertical ? gridW : Math.round((gridW - gap) * 0.64);
  const heroTileH = isVertical ? Math.round((gridH - gap * 2) * 0.44) : Math.round((gridH - gap) * 0.66);
  const sideTileW = isVertical ? Math.round((gridW - gap) * 0.5) : gridW - heroTileW - gap;
  const sideTileH = isVertical ? Math.round((gridH - gap * 2) * 0.34) : gridH;
  const bottomTileH = isVertical ? Math.round((gridH - gap * 2) * 0.22) : gridH - heroTileH - gap;

  const tileSpring = (delay: number) =>
    spring({
      frame: Math.max(0, frame - delay),
      fps,
      config: { damping: 20, stiffness: 135, mass: 0.9 },
    });

  const s0 = tileSpring(0);
  const s1 = tileSpring(6);
  const s2 = tileSpring(11);
  const s3 = tileSpring(16);

  const scrollDesktop = interpolate(frame, [0, durationInFrames], [0, 0.28], {
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic),
  });
  const scrollMobile = interpolate(frame, [0, durationInFrames], [0.05, 0.45], {
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic),
  });

  const swatches = (
    analysis?.brandColors?.swatches?.length
      ? analysis.brandColors.swatches
      : [accent, profile.bgSecondary, profile.textPrimary, profile.textMuted]
  ).slice(0, 4);

  const cameraStyle = computeCameraStyle({
    camera: scene.cameraMovement,
    frame,
    durationInFrames,
    intensityMul: intensityMul * 0.45,
  });

  const tileRadius = Math.max(12, profile.frameRadiusPx);

  return (
    <div
      dir={copy.isRtl ? 'rtl' : 'ltr'}
      style={{
        position: 'absolute',
        inset: 0,
        padding: `${padY}px ${padX}px`,
        display: 'flex',
        flexDirection: isVertical ? 'column' : 'row',
        gap,
        ...cameraStyle,
      }}
    >
      {/* Left Main Column */}
      <div style={{ display: 'flex', flexDirection: 'column', gap, width: heroTileW }}>
        {/* Primary Desktop Capture Bento Tile */}
        <div
          style={{
            width: heroTileW,
            height: heroTileH,
            borderRadius: tileRadius,
            overflow: 'hidden',
            border: `1px solid ${profile.borderColor}`,
            backgroundColor: profile.bgSecondary,
            opacity: s0,
            transform: `translate3d(0, ${interpolate(s0, [0, 1], [24, 0])}px, 0) scale(${interpolate(s0, [0, 1], [0.97, 1])})`,
            boxShadow: profile.isLightTheme
              ? '0 24px 60px rgba(15,23,42,0.12)'
              : '0 28px 70px rgba(0,0,0,0.55)',
          }}
        >
          <SegmentedScreenshotView
            source={desktopShot}
            width={heroTileW}
            height={heroTileH}
            scrollProgress={scrollDesktop}
            fallbackBg={profile.bgSecondary}
            fallbackLabel={copy.footerLabel}
          />
        </div>

        {/* Bottom Dual Info Tiles */}
        <div style={{ display: 'flex', gap, height: bottomTileH }}>
          {/* Editorial Title Tile */}
          <div
            style={{
              flex: 1.45,
              borderRadius: tileRadius,
              border: `1px solid ${profile.borderColor}`,
              backgroundColor: profile.surfaceColor,
              padding: Math.max(16, Math.round(width * 0.018)),
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              opacity: s1,
              transform: `translate3d(0, ${interpolate(s1, [0, 1], [20, 0])}px, 0)`,
            }}
          >
            <div
              style={{
                fontFamily: '"JetBrains Mono", ui-monospace, monospace',
                fontSize: 11,
                letterSpacing: '0.14em',
                textTransform: 'uppercase',
                color: accent,
              }}
            >
              {copy.kicker}
            </div>
            <div>
              <div
                style={{
                  fontFamily,
                  fontSize: Math.max(18, Math.round(width * 0.021)),
                  fontWeight: profile.headlineWeight,
                  color: profile.textPrimary,
                  letterSpacing: '-0.025em',
                }}
              >
                {copy.title}
              </div>
              {showDescriptions && (
                <div
                  style={{
                    fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
                    fontSize: Math.max(11, Math.round(width * 0.0105)),
                    color: profile.textMuted,
                    marginTop: 6,
                    lineHeight: 1.4,
                  }}
                >
                  {copy.description}
                </div>
              )}
            </div>
          </div>

          {/* Palette & Typography Tile */}
          <div
            style={{
              flex: 1,
              borderRadius: tileRadius,
              border: `1px solid ${profile.borderColor}`,
              backgroundColor: profile.surfaceColor,
              padding: Math.max(16, Math.round(width * 0.018)),
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              opacity: s2,
              transform: `translate3d(0, ${interpolate(s2, [0, 1], [20, 0])}px, 0)`,
            }}
          >
            <div
              style={{
                fontFamily: '"JetBrains Mono", ui-monospace, monospace',
                fontSize: 10,
                letterSpacing: '0.14em',
                textTransform: 'uppercase',
                color: profile.textMuted,
              }}
            >
              Design System · {analysis?.typography?.headingFont || 'Sans'}
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              {swatches.map((hex, i) => (
                <div
                  key={`${hex}-${i}`}
                  style={{
                    flex: 1,
                    height: 36,
                    borderRadius: 6,
                    backgroundColor: hex,
                    border: `1px solid ${profile.borderColor}`,
                  }}
                />
              ))}
            </div>
            <div
              style={{
                fontFamily: '"JetBrains Mono", ui-monospace, monospace',
                fontSize: 11,
                color: profile.textPrimary,
              }}
            >
              {copy.footerLabel}
            </div>
          </div>
        </div>
      </div>

      {/* Right Tall Responsive Mobile / Secondary Section Bento Tile */}
      <div
        style={{
          flex: 1,
          height: isVertical ? sideTileH : gridH,
          borderRadius: tileRadius,
          border: `1px solid ${profile.borderColor}`,
          backgroundColor: profile.surfaceColor,
          padding: Math.max(16, Math.round(width * 0.018)),
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 14,
          overflow: 'hidden',
          opacity: s3,
          transform: `translate3d(0, ${interpolate(s3, [0, 1], [24, 0])}px, 0)`,
        }}
      >
        {mobileShot ? (
          <DeviceFrame
            device="smartphone"
            source={mobileShot}
            width={Math.min(Math.round(sideTileW * 0.62), 270)}
            height={Math.min(Math.round((isVertical ? sideTileH : gridH) * 0.8), 540)}
            profile={profile}
            accent={accent}
            scrollProgress={scrollMobile}
            label="Mobile 390px"
          />
        ) : (
          <div
            style={{
              width: '100%',
              height: '100%',
              borderRadius: Math.max(8, tileRadius - 4),
              overflow: 'hidden',
              border: `1px solid ${profile.borderColor}`,
            }}
          >
            <SegmentedScreenshotView
              source={desktopShot}
              width={Math.max(200, sideTileW - 36)}
              height={Math.max(200, (isVertical ? sideTileH : gridH) - 36)}
              scrollProgress={0.55}
              fallbackBg={profile.bgSecondary}
              fallbackLabel={copy.footerLabel}
            />
          </div>
        )}
      </div>
    </div>
  );
};

/**
 * DigitalBlueprintReveal:
 * Draws architectural grid lines, technical wireframe boxes, and live coordinate hairlines,
 * then sweeps diagonally into the crisp real captured website interface.
 */
export const DigitalBlueprintRevealScene: React.FC<AdvancedSceneProps> = ({
  scene,
  copy,
  profile,
  accent,
  primaryShot,
  showDescriptions,
  intensityMul,
  typographyStyle = 'auto',
}) => {
  const frame = useCurrentFrame();
  const { width, height, durationInFrames } = useVideoConfig();
  const isVertical = height > width;
  const fontFamily = resolveFontFamily(profile, typographyStyle, copy.isRtl);

  const gridProgress = interpolate(frame, [0, 22], [0, 1], { extrapolateRight: 'clamp' });
  const revealPct = interpolate(frame, [20, Math.min(durationInFrames - 8, 56)], [0, 100], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic),
  });

  const frameW = isVertical ? Math.round(width * 0.86) : Math.round(width * 0.72);
  const frameH = isVertical ? Math.round(height * 0.44) : Math.round(height * 0.62);

  const cameraStyle = computeCameraStyle({
    camera: scene.cameraMovement,
    frame,
    durationInFrames,
    intensityMul: intensityMul * 0.55,
  });

  return (
    <div
      dir={copy.isRtl ? 'rtl' : 'ltr'}
      style={{
        position: 'absolute',
        inset: 0,
        padding: `${Math.round(height * 0.065)}px ${Math.round(width * 0.06)}px`,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'space-between',
        ...cameraStyle,
      }}
    >
      <BlueprintCoordinateGrid
        accent={accent}
        isLight={profile.isLightTheme}
        progress={gridProgress}
        columns={8}
        rows={5}
      />

      {/* Top Architectural Header */}
      <div
        style={{
          width: frameW,
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: 20,
          zIndex: 2,
        }}
      >
        <div>
          <div
            style={{
              fontFamily: '"JetBrains Mono", ui-monospace, monospace',
              fontSize: 11,
              letterSpacing: '0.16em',
              color: accent,
              textTransform: 'uppercase',
            }}
          >
            {copy.kicker}
          </div>
          <KineticHeadline
            text={copy.title}
            fontSize={isVertical ? Math.round(width * 0.056) : Math.round(width * 0.028)}
            color={profile.textPrimary}
            fontFamily={fontFamily}
            fontWeight={profile.headlineWeight}
            isRtl={copy.isRtl}
            startFrame={2}
          />
        </div>
        <div
          style={{
            fontFamily: '"JetBrains Mono", ui-monospace, monospace',
            fontSize: 11,
            color: profile.textMuted,
          }}
        >
          {primaryShot ? `${primaryShot.viewport.width}×${primaryShot.viewport.height} CSS` : 'GRID SYSTEM'}
        </div>
      </div>

      {/* Blueprint Wireframe -> Real Website Sweep */}
      <div
        style={{
          position: 'relative',
          width: frameW,
          height: frameH,
          borderRadius: profile.frameRadiusPx,
          border: `1px solid ${accent}66`,
          overflow: 'hidden',
          zIndex: 2,
          backgroundColor: profile.bgBase,
          boxShadow: '0 32px 88px rgba(0,0,0,0.58)',
        }}
      >
        {/* Stylized Blueprint Wireframe Underlay */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            padding: 28,
            display: 'flex',
            flexDirection: 'column',
            gap: 18,
          }}
        >
          <div
            style={{
              height: 36,
              border: `1px dashed ${accent}66`,
              borderRadius: 6,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0 14px',
              fontFamily: '"JetBrains Mono", ui-monospace, monospace',
              fontSize: 10,
              color: accent,
            }}
          >
            <span>NAV · 12-COL GRID</span>
            <span>{copy.footerLabel}</span>
          </div>
          <div
            style={{
              flex: 1.4,
              border: `1px solid ${accent}44`,
              borderRadius: 8,
              background: `repeating-linear-gradient(45deg, ${accent}0D, ${accent}0D 10px, transparent 10px, transparent 20px)`,
            }}
          />
          <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14 }}>
            {[0, 1, 2].map((c) => (
              <div
                key={c}
                style={{
                  border: `1px solid ${accent}44`,
                  borderRadius: 8,
                }}
              />
            ))}
          </div>
        </div>

        {/* Real Website Sweeping Across Wireframe */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            clipPath: `polygon(0 0, ${revealPct}% 0, ${Math.max(0, revealPct - 10)}% 100%, 0 100%)`,
          }}
        >
          <SegmentedScreenshotView
            source={primaryShot}
            width={frameW}
            height={frameH}
            scrollProgress={0}
            fallbackBg={profile.bgSecondary}
            fallbackLabel={copy.footerLabel}
          />
        </div>

        {/* Glowing Scan Hairline */}
        {revealPct > 1 && revealPct < 99 && (
          <div
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: `${revealPct}%`,
              width: 2,
              backgroundColor: accent,
              boxShadow: `0 0 18px ${accent}`,
              transform: 'skewX(-6deg)',
            }}
          />
        )}
      </div>

      {showDescriptions && (
        <div
          style={{
            fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
            fontSize: Math.max(12, Math.round(width * 0.012)),
            color: profile.textMuted,
            textAlign: 'center',
            zIndex: 2,
          }}
        >
          {copy.description}
        </div>
      )}
    </div>
  );
};

/**
 * ParallaxFloatingCards:
 * Layered spatial showcase with a primary centered interface flanked by floating real
 * section views moving at distinct parallax depths.
 */
export const ParallaxFloatingCardsScene: React.FC<AdvancedSceneProps> = ({
  copy,
  profile,
  accent,
  primaryShot,
  screenshots,
  showDescriptions,
  intensityMul,
  typographyStyle = 'auto',
}) => {
  const frame = useCurrentFrame();
  const { width, height, durationInFrames } = useVideoConfig();
  const isVertical = height > width;
  const fontFamily = resolveFontFamily(profile, typographyStyle, copy.isRtl);

  const progress = interpolate(frame, [0, durationInFrames], [0, 1], {
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic),
  });

  const centerW = isVertical ? Math.round(width * 0.8) : Math.round(width * 0.52);
  const centerH = isVertical ? Math.round(height * 0.38) : Math.round(height * 0.56);
  const sideW = Math.round(centerW * 0.44);
  const sideH = Math.round(centerH * 0.54);
  const drift = 26 * Math.min(1.25, intensityMul);

  return (
    <div
      dir={copy.isRtl ? 'rtl' : 'ltr'}
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: `${Math.round(height * 0.07)}px ${Math.round(width * 0.06)}px`,
        gap: 24,
      }}
    >
      <div style={{ textAlign: 'center', maxWidth: '75%', zIndex: 5 }}>
        <div
          style={{
            fontFamily: '"JetBrains Mono", ui-monospace, monospace',
            fontSize: 11,
            letterSpacing: '0.16em',
            color: accent,
            textTransform: 'uppercase',
            marginBottom: 6,
          }}
        >
          {copy.kicker}
        </div>
        <KineticHeadline
          text={copy.title}
          fontSize={isVertical ? Math.round(width * 0.06) : Math.round(width * 0.03)}
          color={profile.textPrimary}
          fontFamily={fontFamily}
          fontWeight={profile.headlineWeight}
          align="center"
          isRtl={copy.isRtl}
          startFrame={2}
        />
      </div>

      {/* Multi-depth Floating Real UI Planes */}
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: centerH + 40,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          perspective: 1600,
        }}
      >
        {/* Left Parallax Detail Plane */}
        {!isVertical && (
          <div
            style={{
              position: 'absolute',
              left: '4%',
              top: '14%',
              width: sideW,
              height: sideH,
              borderRadius: profile.frameRadiusPx,
              overflow: 'hidden',
              border: `1px solid ${profile.borderColor}`,
              boxShadow: '0 26px 64px rgba(0,0,0,0.52)',
              opacity: 0.92,
              transform: `translate3d(${interpolate(progress, [0, 1], [-drift, drift * 0.6])}px, ${interpolate(progress, [0, 1], [14, -18])}px, -40px) rotateY(10deg)`,
              zIndex: 2,
            }}
          >
            <SegmentedScreenshotView
              source={primaryShot}
              width={sideW}
              height={sideH}
              scrollProgress={0.32}
              fallbackBg={profile.bgSecondary}
            />
          </div>
        )}

        {/* Center Hero Hardware Frame */}
        <div
          style={{
            zIndex: 4,
            transform: `translate3d(0, ${interpolate(progress, [0, 1], [10, -10])}px, 0) scale(${interpolate(progress, [0, 1], [0.98, 1.03])})`,
          }}
        >
          <DeviceFrame
            device="desktop"
            source={primaryShot}
            width={centerW}
            height={centerH}
            profile={profile}
            accent={accent}
            domain={copy.footerLabel}
            scrollProgress={interpolate(progress, [0, 1], [0.02, 0.25])}
          />
        </div>

        {/* Right Parallax Mobile / Lower Section Plane */}
        {!isVertical && (
          <div
            style={{
              position: 'absolute',
              right: '4%',
              bottom: '8%',
              width: screenshots.smartphone ? Math.round(sideW * 0.56) : sideW,
              height: screenshots.smartphone ? Math.round(centerH * 0.72) : sideH,
              zIndex: 5,
              transform: `translate3d(${interpolate(progress, [0, 1], [drift, -drift * 0.5])}px, ${interpolate(progress, [0, 1], [-12, 16])}px, 30px) rotateY(-8deg)`,
            }}
          >
            {screenshots.smartphone ? (
              <DeviceFrame
                device="smartphone"
                source={screenshots.smartphone}
                width={Math.round(sideW * 0.56)}
                height={Math.round(centerH * 0.72)}
                profile={profile}
                accent={accent}
                scrollProgress={interpolate(progress, [0, 1], [0, 0.35])}
              />
            ) : (
              <div
                style={{
                  width: sideW,
                  height: sideH,
                  borderRadius: profile.frameRadiusPx,
                  overflow: 'hidden',
                  border: `1px solid ${profile.borderColor}`,
                  boxShadow: '0 26px 64px rgba(0,0,0,0.52)',
                }}
              >
                <SegmentedScreenshotView
                  source={primaryShot}
                  width={sideW}
                  height={sideH}
                  scrollProgress={0.62}
                  fallbackBg={profile.bgSecondary}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {showDescriptions && (
        <div
          style={{
            fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
            fontSize: Math.max(12, Math.round(width * 0.012)),
            color: profile.textMuted,
            textAlign: 'center',
            zIndex: 5,
          }}
        >
          {copy.description}
        </div>
      )}
    </div>
  );
};

/**
 * CircularSpotlightReveal:
 * Dramatic circular iris aperture reveal expanding smoothly into the real website
 * surrounded by sculpted studio lighting.
 */
export const CircularSpotlightRevealScene: React.FC<AdvancedSceneProps> = ({
  copy,
  profile,
  accent,
  primaryShot,
  showDescriptions,
  typographyStyle = 'auto',
}) => {
  const frame = useCurrentFrame();
  const { width, height, durationInFrames } = useVideoConfig();
  const isVertical = height > width;
  const fontFamily = resolveFontFamily(profile, typographyStyle, copy.isRtl);

  const irisPct = interpolate(frame, [0, Math.min(36, Math.round(durationInFrames * 0.45))], [12, 110], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.exp),
  });

  const scrollP = interpolate(frame, [10, durationInFrames], [0, 0.22], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic),
  });

  const frameW = isVertical ? Math.round(width * 0.86) : Math.round(width * 0.72);
  const frameH = isVertical ? Math.round(height * 0.46) : Math.round(height * 0.64);

  return (
    <div
      dir={copy.isRtl ? 'rtl' : 'ltr'}
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 22,
        padding: `${Math.round(height * 0.06)}px ${Math.round(width * 0.06)}px`,
      }}
    >
      <div style={{ textAlign: 'center' }}>
        <div
          style={{
            fontFamily: '"JetBrains Mono", ui-monospace, monospace',
            fontSize: 11,
            letterSpacing: '0.18em',
            color: accent,
            textTransform: 'uppercase',
            marginBottom: 6,
          }}
        >
          {copy.kicker}
        </div>
        <KineticHeadline
          text={copy.title}
          fontSize={isVertical ? Math.round(width * 0.062) : Math.round(width * 0.032)}
          color={profile.textPrimary}
          fontFamily={fontFamily}
          fontWeight={profile.headlineWeight}
          align="center"
          isRtl={copy.isRtl}
          startFrame={2}
        />
      </div>

      <div
        style={{
          clipPath: `circle(${irisPct}% at 50% 50%)`,
          transform: `scale(${interpolate(irisPct, [12, 110], [0.92, 1])})`,
        }}
      >
        <DeviceFrame
          device="desktop"
          source={primaryShot}
          width={frameW}
          height={frameH}
          profile={profile}
          accent={accent}
          domain={copy.footerLabel}
          scrollProgress={scrollP}
          showDesktopStand
        />
      </div>

      {showDescriptions && (
        <div
          style={{
            fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
            fontSize: Math.max(12, Math.round(width * 0.012)),
            color: profile.textMuted,
            textAlign: 'center',
            opacity: interpolate(frame, [16, 30], [0, 1], { extrapolateRight: 'clamp' }),
          }}
        >
          {copy.description}
        </div>
      )}
    </div>
  );
};
