import React from 'react';
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { LocalizedPresentationCopy } from '../descriptions';
import type { RemotionPresetVisualProfile } from '../presets';
import type { RemotionScreenshotSource } from '../types';
import type { VideoScene, WebsiteAnalysis } from '../../types/video';
import { DeviceFrame } from './DeviceFrame';
import { SegmentedScreenshotView } from '../SegmentedScreenshotView';

interface HeroScrollProps {
  scene: VideoScene;
  copy: LocalizedPresentationCopy;
  profile: RemotionPresetVisualProfile;
  accent: string;
  analysis: WebsiteAnalysis | null;
  primaryShot: RemotionScreenshotSource | undefined;
  showDescriptions: boolean;
  intensityMul: number;
}

/**
 * Hero Reveal Scene — genuinely adapts composition layout by preset:
 * - split-agency / behance-editorial / swiss-grid: Asymmetric editorial split-screen with bold kinetic typography on one side and crisp website showcase on the other
 * - floating-ui: Perspective-angled floating plane with ambient parallax drift
 * - keynote-studio / luxury-monograph / architectural-frame / blueprint-build / executive-portfolio: Centered architectural hero stage with refined animated description rail
 */
export const HeroRevealScene: React.FC<HeroScrollProps> = ({
  scene,
  copy,
  profile,
  accent,
  primaryShot,
  showDescriptions,
  intensityMul,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();

  const isVertical = height > width;
  const minDim = Math.min(width, height);
  const enter = spring({ frame, fps, config: profile.springConfig });
  const textEnter = spring({ frame: Math.max(0, frame - 8), fps, config: profile.springConfig });

  const scrollStart = scene.scrollStartPct ?? 0;
  const scrollEnd = scene.scrollEndPct ?? 0.16;
  const scrollProgress = interpolate(
    frame,
    [Math.round(durationInFrames * 0.2), durationInFrames],
    [scrollStart, scrollEnd],
    {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
      easing: Easing.inOut(Easing.cubic),
    }
  );

  const zoom = interpolate(
    frame,
    [0, Math.max(1, durationInFrames)],
    [1, 1 + 0.045 * intensityMul]
  );

  const useSplitLayout =
    !isVertical &&
    (profile.layoutMode === 'split-agency' ||
      profile.layoutMode === 'behance-editorial' ||
      profile.layoutMode === 'swiss-grid');

  const tiltDeg =
    profile.layoutMode === 'floating-ui'
      ? interpolate(frame, [0, durationInFrames], [profile.tiltDegrees, -profile.tiltDegrees * 0.45])
      : 0;

  if (useSplitLayout) {
    const frameW = Math.round(width * 0.54);
    const frameH = Math.round(height * 0.68);
    return (
      <AbsoluteFill
        dir={copy.dir}
        style={{
          padding: `${Math.round(height * 0.11)}px ${Math.round(width * 0.06)}px`,
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: Math.round(width * 0.045),
        }}
      >
        {/* Editorial Left Rail */}
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            gap: Math.round(minDim * 0.024),
            opacity: textEnter,
            transform: `translateY(${(1 - textEnter) * 24}px)`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {profile.chapterNumbers && (
              <span
                style={{
                  fontFamily: '"JetBrains Mono", monospace',
                  fontSize: Math.max(11, Math.round(minDim * 0.015)),
                  color: accent,
                  fontWeight: 700,
                }}
              >
                {String(scene.sceneNumber).padStart(2, '0')}
              </span>
            )}
            <span
              style={{
                fontFamily: copy.isRtl ? copy.fontFamilyStack : '"JetBrains Mono", monospace',
                fontSize: Math.max(11, Math.round(minDim * 0.014)),
                letterSpacing: copy.isRtl ? '0' : '0.16em',
                color: accent,
                fontWeight: 600,
              }}
            >
              {copy.eyebrow}
            </span>
          </div>

          <div
            style={{
              fontFamily: profile.editorialSerif ? '"Playfair Display", Georgia, serif' : copy.fontFamilyStack,
              fontSize: Math.round(minDim * 0.052),
              fontWeight: profile.headlineWeight,
              lineHeight: 1.1,
              letterSpacing: copy.isRtl ? '0' : profile.headlineTracking,
              color: profile.textPrimary,
            }}
          >
            {copy.headline}
          </div>

          {showDescriptions && copy.description && (
            <div
              style={{
                fontFamily: copy.fontFamilyStack,
                fontSize: Math.max(13, Math.round(minDim * 0.02)),
                lineHeight: 1.5,
                color: profile.textMuted,
              }}
            >
              {copy.description}
            </div>
          )}

          {copy.detailChips.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
              {copy.detailChips.slice(0, 3).map((chip, idx) => {
                const s = spring({
                  frame: Math.max(0, frame - (16 + idx * 5)),
                  fps,
                  config: profile.springConfig,
                });
                return (
                  <div
                    key={chip}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      opacity: s,
                      transform: `translateX(${(1 - s) * (copy.isRtl ? 18 : -18)}px)`,
                    }}
                  >
                    <span
                      style={{
                        width: 18,
                        height: 2,
                        backgroundColor: accent,
                        flexShrink: 0,
                      }}
                    />
                    <span
                      style={{
                        fontFamily: copy.fontFamilyStack,
                        fontSize: Math.max(12, Math.round(minDim * 0.017)),
                        color: profile.textPrimary,
                        fontWeight: 500,
                      }}
                    >
                      {chip}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Real Website Screenshot Showcase */}
        <div
          style={{
            transform: `translateY(${(1 - enter) * 34}px) scale(${0.95 + enter * 0.05})`,
            opacity: enter,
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
            scrollProgress={scrollProgress}
            zoom={zoom}
          />
        </div>
      </AbsoluteFill>
    );
  }

  // Centered / Keynote / Floating-UI / Vertical Stage
  const frameW = Math.round(width * (isVertical ? 0.88 : 0.76));
  const frameH = Math.round(
    isVertical ? Math.min(height * 0.52, frameW * 0.78) : Math.min(height * 0.65, frameW * 0.58)
  );

  return (
    <AbsoluteFill
      dir={copy.dir}
      style={{
        padding: `${Math.round(height * 0.085)}px ${Math.round(width * 0.06)}px`,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: Math.round(height * 0.03),
      }}
    >
      {showDescriptions && (
        <div
          style={{
            width: frameW,
            display: 'flex',
            flexDirection: isVertical ? 'column' : 'row',
            alignItems: isVertical ? 'flex-start' : 'flex-end',
            justifyContent: 'space-between',
            gap: 14,
            opacity: textEnter,
            transform: `translateY(${(1 - textEnter) * 16}px)`,
          }}
        >
          <div>
            <div
              style={{
                fontFamily: copy.isRtl ? copy.fontFamilyStack : '"JetBrains Mono", monospace',
                fontSize: Math.max(11, Math.round(minDim * 0.013)),
                letterSpacing: copy.isRtl ? '0' : '0.16em',
                color: accent,
                fontWeight: 600,
              }}
            >
              {copy.eyebrow}
            </div>
            <div
              style={{
                fontFamily: profile.editorialSerif ? '"Playfair Display", Georgia, serif' : copy.fontFamilyStack,
                fontSize: Math.round(minDim * 0.036),
                fontWeight: profile.headlineWeight,
                color: profile.textPrimary,
                marginTop: 4,
              }}
            >
              {copy.headline}
            </div>
          </div>

          {copy.description && (
            <div
              style={{
                maxWidth: isVertical ? '100%' : '45%',
                fontFamily: copy.fontFamilyStack,
                fontSize: Math.max(12, Math.round(minDim * 0.017)),
                color: profile.textMuted,
                textAlign: isVertical ? (copy.isRtl ? 'right' : 'left') : copy.isRtl ? 'left' : 'right',
              }}
            >
              {copy.description}
            </div>
          )}
        </div>
      )}

      <div
        style={{
          perspective: 1400,
          opacity: enter,
          transform: `translateY(${(1 - enter) * 32}px)`,
        }}
      >
        <div
          style={{
            transform:
              tiltDeg !== 0
                ? `rotateY(${tiltDeg}deg) rotateX(${Math.abs(tiltDeg) * 0.35}deg)`
                : undefined,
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
            scrollProgress={scrollProgress}
            zoom={zoom}
          />
        </div>
      </div>
    </AbsoluteFill>
  );
};

/**
 * Image Mask Reveal Scene: Geometric aperture / editorial curtain clip-path reveal
 * unveiling the real captured website with synchronized scale pull-back.
 */
export const ImageMaskRevealScene: React.FC<HeroScrollProps> = ({
  copy,
  profile,
  accent,
  primaryShot,
  showDescriptions,
  intensityMul,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();

  const isVertical = height > width;
  const minDim = Math.min(width, height);
  const frameW = Math.round(width * (isVertical ? 0.88 : 0.78));
  const frameH = Math.round(
    isVertical ? Math.min(height * 0.54, frameW * 0.78) : Math.min(height * 0.67, frameW * 0.58)
  );

  const maskProgress = interpolate(frame, [0, Math.round(durationInFrames * 0.42)], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.exp),
  });

  const insetY = (1 - maskProgress) * 38;
  const insetX = (1 - maskProgress) * 16;
  const innerZoom = interpolate(
    frame,
    [0, Math.max(1, durationInFrames)],
    [1 + 0.1 * intensityMul, 1]
  );

  const captionEnter = spring({
    frame: Math.max(0, frame - 12),
    fps,
    config: profile.springConfig,
  });

  return (
    <AbsoluteFill
      dir={copy.dir}
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: `${Math.round(height * 0.085)}px ${Math.round(width * 0.06)}px`,
        gap: Math.round(height * 0.028),
      }}
    >
      <div
        style={{
          clipPath: `inset(${insetY}% ${insetX}% ${insetY}% ${insetX}% round ${profile.frameRadiusPx}px)`,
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
          scrollProgress={0}
          zoom={innerZoom}
        />
      </div>

      {showDescriptions && (
        <div
          style={{
            width: frameW,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 24,
            opacity: captionEnter,
            transform: `translateY(${(1 - captionEnter) * 16}px)`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{ width: 28, height: 2, backgroundColor: accent }} />
            <span
              style={{
                fontFamily: profile.editorialSerif ? '"Playfair Display", Georgia, serif' : copy.fontFamilyStack,
                fontSize: Math.round(minDim * 0.03),
                fontWeight: profile.headlineWeight,
                color: profile.textPrimary,
              }}
            >
              {copy.headline}
            </span>
          </div>
          <span
            style={{
              fontFamily: copy.fontFamilyStack,
              fontSize: Math.max(12, Math.round(minDim * 0.017)),
              color: profile.textMuted,
              maxWidth: '46%',
              textAlign: copy.isRtl ? 'left' : 'right',
            }}
          >
            {copy.description}
          </span>
        </div>
      )}
    </AbsoluteFill>
  );
};

/**
 * Full-Page Multi-Segment Scroll Scene:
 * Smoothly traverses ordered full-page segments (>4000px) from scrollStartPct to scrollEndPct
 * with live section progress rail and zero visual seams.
 */
export const FullPageScrollScene: React.FC<HeroScrollProps> = ({
  scene,
  copy,
  profile,
  accent,
  analysis,
  primaryShot,
  showDescriptions,
  intensityMul,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();

  const isVertical = height > width;
  const minDim = Math.min(width, height);

  const enter = spring({ frame, fps, config: profile.springConfig });
  const startPct = scene.scrollStartPct ?? 0.04;
  const endPct = scene.scrollEndPct ?? 0.95;

  // Smooth S-curve scroll with short opening hold and gentle landing ease
  const scrollT = interpolate(
    frame,
    [Math.round(durationInFrames * 0.08), Math.round(durationInFrames * 0.92)],
    [0, 1],
    {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
      easing: Easing.inOut(Easing.cubic),
    }
  );
  const scrollProgress = startPct + (endPct - startPct) * scrollT;

  const driftScale = interpolate(
    frame,
    [0, Math.max(1, durationInFrames)],
    [1, 1 + 0.025 * intensityMul]
  );

  const frameW = isVertical ? Math.round(width * 0.88) : Math.round(width * 0.65);
  const frameH = isVertical ? Math.round(height * 0.58) : Math.round(height * 0.72);
  const sections = (analysis?.sections || []).slice(0, 5);
  const activeSectionIdx = Math.min(
    Math.max(0, sections.length - 1),
    Math.floor(scrollProgress * Math.max(1, sections.length))
  );

  return (
    <AbsoluteFill
      dir={copy.dir}
      style={{
        padding: `${Math.round(height * 0.095)}px ${Math.round(width * 0.055)}px`,
        display: 'flex',
        flexDirection: isVertical ? 'column' : 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: Math.round(minDim * 0.04),
      }}
    >
      {/* Side Narrative & Live Scroll Depth Rail */}
      {showDescriptions && (
        <div
          style={{
            width: isVertical ? '100%' : '26%',
            display: 'flex',
            flexDirection: 'column',
            gap: Math.round(minDim * 0.02),
            opacity: enter,
            transform: `translateY(${(1 - enter) * 20}px)`,
          }}
        >
          <div
            style={{
              fontFamily: copy.isRtl ? copy.fontFamilyStack : '"JetBrains Mono", monospace',
              fontSize: Math.max(11, Math.round(minDim * 0.013)),
              letterSpacing: copy.isRtl ? '0' : '0.16em',
              color: accent,
              fontWeight: 600,
            }}
          >
            {copy.eyebrow}
          </div>

          <div
            style={{
              fontFamily: profile.editorialSerif ? '"Playfair Display", Georgia, serif' : copy.fontFamilyStack,
              fontSize: Math.round(minDim * 0.036),
              fontWeight: profile.headlineWeight,
              lineHeight: 1.15,
              color: profile.textPrimary,
            }}
          >
            {copy.headline}
          </div>

          <div
            style={{
              fontFamily: copy.fontFamilyStack,
              fontSize: Math.max(12, Math.round(minDim * 0.017)),
              lineHeight: 1.45,
              color: profile.textMuted,
            }}
          >
            {copy.description}
          </div>

          {/* Scroll Progress Track */}
          <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div
              style={{
                width: '100%',
                height: 3,
                borderRadius: 2,
                backgroundColor: profile.borderColor,
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${Math.round(scrollProgress * 100)}%`,
                  height: '100%',
                  backgroundColor: accent,
                }}
              />
            </div>

            {!isVertical && sections.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 6 }}>
                {sections.map((sec, idx) => {
                  const isActive = idx === activeSectionIdx;
                  return (
                    <div
                      key={sec.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        opacity: isActive ? 1 : 0.42,
                      }}
                    >
                      <span
                        style={{
                          width: isActive ? 16 : 8,
                          height: 2,
                          backgroundColor: isActive ? accent : profile.textMuted,
                        }}
                      />
                      <span
                        style={{
                          fontFamily: copy.fontFamilyStack,
                          fontSize: Math.max(11, Math.round(minDim * 0.015)),
                          fontWeight: isActive ? 600 : 400,
                          color: isActive ? profile.textPrimary : profile.textMuted,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {sec.title}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            {primaryShot && primaryShot.segments.length > 1 && (
              <div
                style={{
                  fontFamily: '"JetBrains Mono", monospace',
                  fontSize: Math.max(10, Math.round(minDim * 0.012)),
                  color: profile.textMuted,
                  marginTop: 4,
                }}
              >
                {primaryShot.segments.length} FULL-PAGE SEGMENTS · {Math.round(scrollProgress * 100)}%
              </div>
            )}
          </div>
        </div>
      )}

      {/* Continuous Full-Page Viewport */}
      <div
        style={{
          transform: `scale(${driftScale}) translateY(${(1 - enter) * 24}px)`,
          opacity: enter,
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
          scrollProgress={scrollProgress}
        />
      </div>
    </AbsoluteFill>
  );
};

/**
 * UI Component Highlight Scene:
 * Pairs the real full website context in the background with an elevated magnified crop card
 * zooming directly into a real captured UI region (never fabricating UI elements).
 */
export const UiFeatureHighlightScene: React.FC<HeroScrollProps> = ({
  scene,
  copy,
  profile,
  accent,
  primaryShot,
  showDescriptions,
  intensityMul,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();

  const isVertical = height > width;
  const minDim = Math.min(width, height);
  const enter = spring({ frame, fps, config: profile.springConfig });
  const cardEnter = spring({ frame: Math.max(0, frame - 10), fps, config: profile.springConfig });

  const focusX = scene.highlightFocus?.xPct ?? 0.5;
  const focusY = scene.highlightFocus?.yPct ?? 0.34;

  const baseW = isVertical ? Math.round(width * 0.88) : Math.round(width * 0.64);
  const baseH = isVertical ? Math.round(height * 0.4) : Math.round(height * 0.64);

  const loupeW = isVertical ? Math.round(width * 0.82) : Math.round(width * 0.42);
  const loupeH = isVertical ? Math.round(height * 0.28) : Math.round(height * 0.38);

  const loupeZoom = interpolate(
    frame,
    [0, Math.max(1, durationInFrames)],
    [1.45, 1.45 + 0.25 * intensityMul]
  );

  return (
    <AbsoluteFill
      dir={copy.dir}
      style={{
        padding: `${Math.round(height * 0.095)}px ${Math.round(width * 0.06)}px`,
        display: 'flex',
        flexDirection: isVertical ? 'column' : 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: Math.round(minDim * 0.04),
      }}
    >
      {/* Left/Background Real Website Context + Elevated Magnified Loupe */}
      <div
        style={{
          position: 'relative',
          width: baseW,
          height: baseH,
          opacity: enter,
        }}
      >
        <div style={{ opacity: 0.42, filter: 'saturate(0.85)' }}>
          <DeviceFrame
            device="desktop"
            source={primaryShot}
            width={baseW}
            height={baseH}
            profile={profile}
            accent={accent}
            domain={copy.footerLabel}
            scrollProgress={Math.max(0, Math.min(0.6, focusY - 0.15))}
          />
        </div>

        {/* Elevated Real Magnified Crop Card */}
        <div
          style={{
            position: 'absolute',
            right: isVertical ? Math.round((baseW - loupeW) / 2) : -Math.round(width * 0.03),
            bottom: isVertical ? -Math.round(height * 0.05) : Math.round(baseH * 0.1),
            width: loupeW,
            height: loupeH,
            borderRadius: profile.frameRadiusPx,
            overflow: 'hidden',
            border: `2px solid ${accent}`,
            boxShadow: `0 32px 84px rgba(0,0,0,0.72), 0 0 0 1px rgba(255,255,255,0.12)`,
            transform: `translateY(${(1 - cardEnter) * 40}px) scale(${0.92 + cardEnter * 0.08})`,
            opacity: cardEnter,
            backgroundColor: '#0B0C10',
          }}
        >
          <SegmentedScreenshotView
            source={primaryShot}
            width={loupeW}
            height={loupeH}
            scrollProgress={Math.max(0, Math.min(0.75, focusY * 0.65))}
            zoom={loupeZoom}
            focalX={focusX}
            focalY={Math.max(0.12, Math.min(0.85, focusY))}
          />
        </div>
      </div>

      {/* Right Description Column */}
      {showDescriptions && (
        <div
          style={{
            flex: 1,
            width: isVertical ? '100%' : '30%',
            display: 'flex',
            flexDirection: 'column',
            gap: Math.round(minDim * 0.022),
            marginTop: isVertical ? Math.round(height * 0.06) : 0,
            opacity: cardEnter,
            transform: `translateX(${(1 - cardEnter) * (copy.isRtl ? -24 : 24)}px)`,
          }}
        >
          <div
            style={{
              fontFamily: copy.isRtl ? copy.fontFamilyStack : '"JetBrains Mono", monospace',
              fontSize: Math.max(11, Math.round(minDim * 0.013)),
              letterSpacing: copy.isRtl ? '0' : '0.16em',
              color: accent,
              fontWeight: 600,
            }}
          >
            {copy.eyebrow}
          </div>
          <div
            style={{
              fontFamily: profile.editorialSerif ? '"Playfair Display", Georgia, serif' : copy.fontFamilyStack,
              fontSize: Math.round(minDim * 0.042),
              fontWeight: profile.headlineWeight,
              lineHeight: 1.12,
              color: profile.textPrimary,
            }}
          >
            {copy.headline}
          </div>
          <div
            style={{
              fontFamily: copy.fontFamilyStack,
              fontSize: Math.max(13, Math.round(minDim * 0.019)),
              lineHeight: 1.5,
              color: profile.textMuted,
            }}
          >
            {copy.description}
          </div>
          {scene.highlightFocus?.label && (
            <div
              style={{
                marginTop: 6,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 10,
                fontFamily: '"JetBrains Mono", monospace',
                fontSize: Math.max(11, Math.round(minDim * 0.014)),
                color: profile.textPrimary,
                borderLeft: `3px solid ${accent}`,
                paddingLeft: 12,
                paddingRight: 12,
              }}
            >
              {scene.highlightFocus.label}
            </div>
          )}
        </div>
      )}
    </AbsoluteFill>
  );
};
