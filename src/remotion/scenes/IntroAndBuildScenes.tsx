import React from 'react';
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { LocalizedPresentationCopy } from '../descriptions';
import type { RemotionPresetVisualProfile } from '../presets';
import type { RemotionScreenshotSource } from '../types';
import type { WebsiteAnalysis } from '../../types/video';
import { DeviceFrame } from './DeviceFrame';

interface CommonSceneProps {
  copy: LocalizedPresentationCopy;
  profile: RemotionPresetVisualProfile;
  accent: string;
  analysis: WebsiteAnalysis | null;
  primaryShot: RemotionScreenshotSource | undefined;
  showDescriptions: boolean;
  intensityMul: number;
  sceneNumber: number;
}

/**
 * Scene 1: Brand / Project Introduction with kinetic staggered typography,
 * extracted color swatches, and preset-specific framing (Swiss, Agency, Luxury, Architectural).
 */
export const BrandIntroScene: React.FC<CommonSceneProps> = ({
  copy,
  profile,
  accent,
  analysis,
  showDescriptions,
  intensityMul,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();

  const enter = spring({
    frame,
    fps,
    config: profile.springConfig,
  });

  const subEnter = spring({
    frame: Math.max(0, frame - 9),
    fps,
    config: profile.springConfig,
  });

  const ruleWidthPct = interpolate(frame, [0, Math.min(26, durationInFrames)], [0, 100], {
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic),
  });

  const cameraScale = interpolate(
    frame,
    [0, Math.max(1, durationInFrames)],
    [1, 1 + 0.045 * intensityMul]
  );

  const isVertical = height > width;
  const minDim = Math.min(width, height);
  const titleSize = Math.round(minDim * (isVertical ? 0.088 : 0.082));
  const subSize = Math.round(minDim * (isVertical ? 0.032 : 0.025));
  const eyebrowSize = Math.max(12, Math.round(minDim * 0.015));

  const swatches = (analysis?.brandColors?.swatches || [accent]).slice(0, 5);
  const alignLeft =
    profile.layoutMode === 'swiss-grid' ||
    profile.layoutMode === 'split-agency' ||
    profile.layoutMode === 'architectural-frame';

  const headingFont = profile.editorialSerif
    ? '"Playfair Display", Georgia, serif'
    : copy.fontFamilyStack;

  return (
    <AbsoluteFill
      dir={copy.dir}
      style={{
        padding: `${Math.round(height * 0.12)}px ${Math.round(width * 0.085)}px`,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: alignLeft ? 'flex-start' : 'center',
        textAlign: alignLeft ? (copy.isRtl ? 'right' : 'left') : 'center',
        transform: `scale(${cameraScale})`,
      }}
    >
      {/* Eyebrow + Accent Rule */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          opacity: enter,
          transform: `translateY(${(1 - enter) * 18}px)`,
          marginBottom: Math.round(minDim * 0.028),
        }}
      >
        <div
          style={{
            width: Math.round(44 * (ruleWidthPct / 100)),
            height: 2,
            backgroundColor: accent,
          }}
        />
        <span
          style={{
            fontFamily: copy.isRtl ? copy.fontFamilyStack : '"JetBrains Mono", monospace',
            fontSize: eyebrowSize,
            letterSpacing: copy.isRtl ? '0' : '0.18em',
            color: accent,
            fontWeight: 600,
          }}
        >
          {copy.eyebrow}
        </span>
      </div>

      {/* Masked Kinetic Headline */}
      <div style={{ overflow: 'hidden', maxWidth: '92%' }}>
        <div
          style={{
            fontFamily: headingFont,
            fontSize: titleSize,
            fontWeight: profile.headlineWeight,
            lineHeight: 1.06,
            letterSpacing: copy.isRtl ? '0' : profile.headlineTracking,
            textTransform: copy.isRtl ? 'none' : profile.headlineTransform,
            color: profile.textPrimary,
            transform: `translateY(${(1 - enter) * 105}%)`,
            opacity: enter,
          }}
        >
          {copy.headline}
        </div>
      </div>

      {/* Authentic Website Description */}
      {showDescriptions && copy.description && (
        <div
          style={{
            marginTop: Math.round(minDim * 0.026),
            maxWidth: alignLeft ? '72%' : '68%',
            fontFamily: copy.fontFamilyStack,
            fontSize: subSize,
            lineHeight: 1.45,
            color: profile.textMuted,
            opacity: subEnter,
            transform: `translateY(${(1 - subEnter) * 20}px)`,
          }}
        >
          {copy.description}
        </div>
      )}

      {/* Extracted Brand Color Palette Bar + Metadata */}
      <div
        style={{
          marginTop: Math.round(minDim * 0.05),
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          justifyContent: alignLeft ? 'flex-start' : 'center',
          gap: 16,
          opacity: subEnter,
          transform: `translateY(${(1 - subEnter) * 16}px)`,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {swatches.map((hex, i) => {
            const swatchSpring = spring({
              frame: Math.max(0, frame - (14 + i * 3)),
              fps,
              config: { damping: 18, stiffness: 150, mass: 0.7 },
            });
            return (
              <div
                key={`${hex}-${i}`}
                style={{
                  width: Math.round(minDim * 0.03),
                  height: Math.round(minDim * 0.012),
                  borderRadius: 3,
                  backgroundColor: hex,
                  border: `1px solid ${profile.borderColor}`,
                  transform: `scaleX(${swatchSpring})`,
                }}
              />
            );
          })}
        </div>

        <span
          style={{
            fontFamily: '"JetBrains Mono", monospace',
            fontSize: Math.max(12, Math.round(minDim * 0.015)),
            color: profile.textMuted,
            letterSpacing: '0.04em',
          }}
        >
          {copy.footerLabel}
        </span>

        {copy.detailChips.slice(0, 2).map((chip) => (
          <span
            key={chip}
            style={{
              fontFamily: copy.fontFamilyStack,
              fontSize: Math.max(11, Math.round(minDim * 0.014)),
              color: profile.textPrimary,
              borderLeft: `2px solid ${accent}`,
              paddingLeft: 10,
              paddingRight: 10,
              opacity: 0.85,
            }}
          >
            {chip}
          </span>
        ))}
      </div>
    </AbsoluteFill>
  );
};

/**
 * Scene 2: Wireframe-to-Website Construction Reveal.
 * Draws an animated architectural wireframe layout (navbar, hero copy, CTA, cards),
 * then sweeps a crisp reveal mask unveiling the real captured website screenshot underneath.
 */
export const WireframeBuildScene: React.FC<CommonSceneProps> = ({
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
  const frameW = Math.round(width * (isVertical ? 0.88 : 0.72));
  const frameH = Math.round(
    isVertical ? Math.min(height * 0.56, frameW * 0.72) : Math.min(height * 0.68, frameW * 0.6)
  );

  // Phase 1 (0..38%): Wireframe blocks assemble cleanly with spring stagger
  const navSpring = spring({ frame, fps, config: profile.springConfig });
  const heroSpring = spring({ frame: Math.max(0, frame - 6), fps, config: profile.springConfig });
  const mediaSpring = spring({ frame: Math.max(0, frame - 12), fps, config: profile.springConfig });
  const cardsSpring = spring({ frame: Math.max(0, frame - 18), fps, config: profile.springConfig });

  // Phase 2 (34%..74%): Architectural scanline wipes from wireframe into the REAL captured screenshot
  const wipeStart = Math.round(durationInFrames * 0.34);
  const wipeEnd = Math.round(durationInFrames * 0.74);
  const revealPct = interpolate(frame, [wipeStart, wipeEnd], [0, 100], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic),
  });

  const stageScale = interpolate(
    frame,
    [0, Math.max(1, durationInFrames)],
    [1.04, 1 - 0.015 * intensityMul]
  );

  const wireLine = profile.isLightTheme ? 'rgba(24,24,27,0.22)' : 'rgba(148,163,184,0.34)';
  const wireFill = profile.isLightTheme ? 'rgba(24,24,27,0.06)' : 'rgba(148,163,184,0.09)';

  return (
    <AbsoluteFill
      dir={copy.dir}
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: `${Math.round(height * 0.08)}px ${Math.round(width * 0.06)}px`,
        gap: Math.round(height * 0.03),
      }}
    >
      {/* Top Caption Row */}
      {showDescriptions && (
        <div
          style={{
            width: frameW,
            display: 'flex',
            alignItems: 'baseline',
            justifyContent: 'space-between',
            gap: 24,
            opacity: navSpring,
            transform: `translateY(${(1 - navSpring) * 14}px)`,
          }}
        >
          <div>
            <div
              style={{
                fontFamily: copy.isRtl ? copy.fontFamilyStack : '"JetBrains Mono", monospace',
                fontSize: Math.max(11, Math.round(Math.min(width, height) * 0.013)),
                letterSpacing: copy.isRtl ? '0' : '0.16em',
                color: accent,
                fontWeight: 600,
              }}
            >
              {copy.eyebrow}
            </div>
            <div
              style={{
                fontFamily: copy.fontFamilyStack,
                fontSize: Math.round(Math.min(width, height) * 0.032),
                fontWeight: 700,
                color: profile.textPrimary,
                marginTop: 4,
              }}
            >
              {copy.headline}
            </div>
          </div>
          <div
            style={{
              maxWidth: '46%',
              fontFamily: copy.fontFamilyStack,
              fontSize: Math.max(12, Math.round(Math.min(width, height) * 0.017)),
              color: profile.textMuted,
              textAlign: copy.isRtl ? 'left' : 'right',
            }}
          >
            {copy.description}
          </div>
        </div>
      )}

      {/* Layered Wireframe + Real Screenshot Reveal Stage */}
      <div
        style={{
          position: 'relative',
          width: frameW,
          height: frameH,
          transform: `scale(${stageScale})`,
        }}
      >
        {/* Underlying Architectural Wireframe Skeleton */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: profile.frameRadiusPx,
            border: `1px solid ${wireLine}`,
            backgroundColor: profile.isLightTheme ? '#ECE9E1' : '#0B0E17',
            padding: Math.round(frameW * 0.035),
            boxSizing: 'border-box',
            display: 'flex',
            flexDirection: 'column',
            gap: Math.round(frameH * 0.045),
            opacity: interpolate(revealPct, [82, 100], [1, 0], { extrapolateLeft: 'clamp' }),
          }}
        >
          {/* Wireframe Navbar */}
          <div
            style={{
              height: '10%',
              borderRadius: 6,
              border: `1px solid ${wireLine}`,
              backgroundColor: wireFill,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0 16px',
              transform: `scaleX(${navSpring})`,
              transformOrigin: 'left center',
            }}
          >
            <div style={{ width: '16%', height: 10, borderRadius: 3, backgroundColor: `${accent}88` }} />
            <div style={{ display: 'flex', gap: 12, width: '40%', justifyContent: 'flex-end' }}>
              <div style={{ width: '22%', height: 8, borderRadius: 3, backgroundColor: wireLine }} />
              <div style={{ width: '22%', height: 8, borderRadius: 3, backgroundColor: wireLine }} />
              <div style={{ width: '22%', height: 8, borderRadius: 3, backgroundColor: wireLine }} />
            </div>
          </div>

          {/* Wireframe Hero Split */}
          <div style={{ flex: 1, display: 'flex', gap: Math.round(frameW * 0.03) }}>
            <div
              style={{
                flex: 1.15,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                gap: 14,
                opacity: heroSpring,
                transform: `translateY(${(1 - heroSpring) * 24}px)`,
              }}
            >
              <div style={{ width: '42%', height: 10, borderRadius: 3, backgroundColor: `${accent}77` }} />
              <div style={{ width: '92%', height: 22, borderRadius: 4, backgroundColor: wireLine }} />
              <div style={{ width: '74%', height: 22, borderRadius: 4, backgroundColor: wireLine }} />
              <div style={{ width: '82%', height: 10, borderRadius: 3, backgroundColor: wireFill }} />
              <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
                <div style={{ width: 96, height: 28, borderRadius: 6, backgroundColor: `${accent}AA` }} />
                <div style={{ width: 84, height: 28, borderRadius: 6, border: `1px solid ${wireLine}` }} />
              </div>
            </div>
            <div
              style={{
                flex: 1,
                borderRadius: 10,
                border: `1px dashed ${accent}88`,
                backgroundColor: wireFill,
                opacity: mediaSpring,
                transform: `scale(${0.92 + mediaSpring * 0.08})`,
              }}
            />
          </div>

          {/* Wireframe 3-Column Feature Row */}
          <div
            style={{
              height: '24%',
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: 14,
              opacity: cardsSpring,
              transform: `translateY(${(1 - cardsSpring) * 22}px)`,
            }}
          >
            {[0, 1, 2].map((c) => (
              <div
                key={c}
                style={{
                  borderRadius: 8,
                  border: `1px solid ${wireLine}`,
                  backgroundColor: wireFill,
                }}
              />
            ))}
          </div>
        </div>

        {/* Real Captured Website Revealed via Crisp Clip-Path Wipe */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            clipPath: `inset(0 ${Math.max(0, 100 - revealPct)}% 0 0)`,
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
          />
        </div>

        {/* Luminous Architectural Scanline tracking the reveal wipe */}
        {revealPct > 1 && revealPct < 99 && (
          <div
            style={{
              position: 'absolute',
              top: -8,
              bottom: -8,
              left: `${revealPct}%`,
              width: 3,
              backgroundColor: accent,
              boxShadow: `0 0 22px ${accent}, 0 0 8px #FFFFFF`,
              pointerEvents: 'none',
            }}
          />
        )}
      </div>
    </AbsoluteFill>
  );
};

/**
 * Scene: Typography & Extracted Brand System Specimen.
 * Displays authentic colors, heading/body fonts, and real hero headline from WebsiteAnalysis
 * paired with a live preview of the real captured homepage.
 */
export const TypographySystemScene: React.FC<CommonSceneProps> = ({
  copy,
  profile,
  accent,
  analysis,
  primaryShot,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  const isVertical = height > width;
  const minDim = Math.min(width, height);
  const swatches = (analysis?.brandColors?.swatches || [accent, '#18181B', '#E4E4E7']).slice(0, 5);
  const headingFont = analysis?.typography?.headingFont || 'Display Sans';
  const bodyFont = analysis?.typography?.bodyFont || 'System Sans';

  const leftEnter = spring({ frame, fps, config: profile.springConfig });
  const rightEnter = spring({ frame: Math.max(0, frame - 10), fps, config: profile.springConfig });

  const shotW = isVertical ? Math.round(width * 0.84) : Math.round(width * 0.43);
  const shotH = isVertical ? Math.round(height * 0.34) : Math.round(height * 0.56);

  return (
    <AbsoluteFill
      dir={copy.dir}
      style={{
        padding: `${Math.round(height * 0.11)}px ${Math.round(width * 0.07)}px`,
        display: 'flex',
        flexDirection: isVertical ? 'column' : 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: Math.round(minDim * 0.05),
      }}
    >
      {/* Left: Real Typography & Color System Cards */}
      <div
        style={{
          flex: 1,
          width: isVertical ? '100%' : '46%',
          display: 'flex',
          flexDirection: 'column',
          gap: Math.round(minDim * 0.028),
          opacity: leftEnter,
          transform: `translateY(${(1 - leftEnter) * 28}px)`,
        }}
      >
        <div
          style={{
            fontFamily: copy.isRtl ? copy.fontFamilyStack : '"JetBrains Mono", monospace',
            fontSize: Math.max(12, Math.round(minDim * 0.015)),
            letterSpacing: copy.isRtl ? '0' : '0.16em',
            color: accent,
            fontWeight: 600,
          }}
        >
          {copy.eyebrow}
        </div>

        {/* Big Typeface Specimen */}
        <div
          style={{
            display: 'flex',
            alignItems: 'baseline',
            gap: 20,
            borderBottom: `1px solid ${profile.borderColor}`,
            paddingBottom: Math.round(minDim * 0.024),
          }}
        >
          <span
            style={{
              fontFamily: profile.editorialSerif ? '"Playfair Display", Georgia, serif' : copy.fontFamilyStack,
              fontSize: Math.round(minDim * 0.11),
              fontWeight: 700,
              lineHeight: 0.95,
              color: profile.textPrimary,
            }}
          >
            Aa
          </span>
          <div>
            <div
              style={{
                fontFamily: copy.fontFamilyStack,
                fontSize: Math.round(minDim * 0.032),
                fontWeight: 700,
                color: profile.textPrimary,
              }}
            >
              {headingFont}
            </div>
            <div
              style={{
                fontFamily: '"JetBrains Mono", monospace',
                fontSize: Math.max(11, Math.round(minDim * 0.015)),
                color: profile.textMuted,
                marginTop: 4,
              }}
            >
              Body · {bodyFont}
            </div>
          </div>
        </div>

        <div
          style={{
            fontFamily: copy.fontFamilyStack,
            fontSize: Math.max(13, Math.round(minDim * 0.02)),
            lineHeight: 1.45,
            color: profile.textMuted,
          }}
        >
          {copy.description}
        </div>

        {/* Extracted Hex Swatches */}
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${swatches.length}, 1fr)`, gap: 10 }}>
          {swatches.map((hex, idx) => {
            const s = spring({
              frame: Math.max(0, frame - (12 + idx * 4)),
              fps,
              config: { damping: 18, stiffness: 140, mass: 0.8 },
            });
            return (
              <div
                key={`${hex}-${idx}`}
                style={{
                  borderRadius: 10,
                  overflow: 'hidden',
                  border: `1px solid ${profile.borderColor}`,
                  backgroundColor: profile.surfaceColor,
                  transform: `translateY(${(1 - s) * 20}px)`,
                  opacity: s,
                }}
              >
                <div style={{ height: Math.round(minDim * 0.07), backgroundColor: hex }} />
                <div
                  style={{
                    padding: '6px 8px',
                    fontFamily: '"JetBrains Mono", monospace',
                    fontSize: Math.max(9, Math.round(minDim * 0.011)),
                    color: profile.textMuted,
                    textAlign: 'center',
                  }}
                >
                  {hex.toUpperCase()}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Right: Real Website Frame Proof */}
      <div
        style={{
          opacity: rightEnter,
          transform: `translateX(${(1 - rightEnter) * (copy.isRtl ? -36 : 36)}px)`,
        }}
      >
        <DeviceFrame
          device="desktop"
          source={primaryShot}
          width={shotW}
          height={shotH}
          profile={profile}
          accent={accent}
          domain={copy.footerLabel}
          scrollProgress={0}
        />
      </div>
    </AbsoluteFill>
  );
};
