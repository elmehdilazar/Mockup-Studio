import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Img,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import type {
  ActiveCustomTemplateRuntimePayload,
  UniversalScreenshotBinding,
  UniversalTemplateAssetBindings,
} from '../../types/customTemplate';
import type { RemotionWebsiteInputProps } from '../types';

export interface ApprovedAdvancedTemplateProps {
  input: RemotionWebsiteInputProps;
  bindings: UniversalTemplateAssetBindings;
  customTemplate: ActiveCustomTemplateRuntimePayload;
}

/**
 * Renders a real captured website screenshot inside an architectural orthographic plate.
 * If the optional device screenshot was not captured yet, renders a crisp CAD schematic frame
 * explaining which screenshot to capture — NEVER fabricates fictional website UI.
 */
const ArchitecturalPlate: React.FC<{
  binding: UniversalScreenshotBinding | null;
  label: string;
  aspectW: number;
  aspectH: number;
  accent: string;
  isLight: boolean;
  scrollProgress?: number;
  showFrame: boolean;
  showLabel: boolean;
}> = ({
  binding,
  label,
  aspectW,
  aspectH,
  accent,
  isLight,
  scrollProgress = 0,
  showFrame,
  showLabel,
}) => {
  const borderCol = isLight ? 'rgba(15,23,42,0.22)' : 'rgba(226,232,240,0.22)';
  const surfaceBg = isLight ? '#F8FAFC' : '#0B0E17';
  const textCol = isLight ? '#0F172A' : '#E2E8F0';
  const mutedCol = isLight ? '#475569' : '#94A3B8';

  const maxScrollPx =
    binding && binding.isFullPage && binding.totalHeight > binding.viewport.height
      ? Math.min(binding.totalHeight - binding.viewport.height, binding.viewport.height * 1.45)
      : 0;
  const scrollRatio =
    binding && binding.totalHeight > 0 ? (maxScrollPx * scrollProgress) / binding.totalHeight : 0;

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        borderRadius: showFrame ? 6 : 0,
        border: showFrame ? `1px solid ${borderCol}` : 'none',
        backgroundColor: surfaceBg,
        overflow: 'hidden',
        boxShadow: isLight
          ? '0 24px 60px rgba(15,23,42,0.14)'
          : '0 28px 80px rgba(0,0,0,0.65)',
      }}
    >
      {/* Orthographic CAD corner crosshairs */}
      {showFrame && (
        <>
          <div
            style={{
              position: 'absolute',
              top: 6,
              left: 6,
              width: 10,
              height: 10,
              borderTop: `1.5px solid ${accent}`,
              borderLeft: `1.5px solid ${accent}`,
              zIndex: 4,
              pointerEvents: 'none',
            }}
          />
          <div
            style={{
              position: 'absolute',
              bottom: 6,
              right: 6,
              width: 10,
              height: 10,
              borderBottom: `1.5px solid ${accent}`,
              borderRight: `1.5px solid ${accent}`,
              zIndex: 4,
              pointerEvents: 'none',
            }}
          />
        </>
      )}

      {binding && binding.segments.length > 0 ? (
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: '100%',
              transform: `translateY(-${(scrollRatio * 100).toFixed(2)}%)`,
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {binding.segments.slice(0, 4).map((seg) => (
              <Img
                key={`${binding.device}-seg-${seg.partNumber}`}
                src={seg.dataUrl}
                style={{
                  width: '100%',
                  height: 'auto',
                  display: 'block',
                  objectFit: 'cover',
                }}
              />
            ))}
          </div>
        </div>
      ) : (
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            padding: 20,
            backgroundImage: `linear-gradient(to right, ${borderCol} 1px, transparent 1px), linear-gradient(to bottom, ${borderCol} 1px, transparent 1px)`,
            backgroundSize: '28px 28px',
            color: textCol,
            textAlign: 'center',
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
            {label} · {aspectW}×{aspectH}
          </div>
          <div style={{ fontSize: 13, color: mutedCol, maxWidth: 260, lineHeight: 1.45 }}>
            Capture this viewport in Mockup Studio to bind real website pixels here.
          </div>
        </div>
      )}

      {showLabel && (
        <div
          style={{
            position: 'absolute',
            left: 10,
            bottom: 8,
            padding: '3px 7px',
            backgroundColor: isLight ? 'rgba(255,255,255,0.88)' : 'rgba(5,7,13,0.82)',
            border: `1px solid ${borderCol}`,
            fontFamily: '"JetBrains Mono", ui-monospace, monospace',
            fontSize: 10,
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            color: textCol,
            zIndex: 5,
          }}
        >
          {label} · {binding ? `${binding.viewport.width}×${binding.viewport.height}` : `${aspectW}×${aspectH}`}
        </div>
      )}
    </div>
  );
};

/**
 * Type B — Developer-Approved Advanced Remotion Composition:
 * "Advanced Architectural Motion Design" (`custom-architectural-motion-v1`).
 *
 * Distinct custom motion architecture outside built-in scenes:
 * - Act 1 (0%–26%): Orthographic CAD blueprint drafting grid, axis rulers, and masked architectural title elevation.
 * - Act 2 (26%–62%): Isometric floating elevation plate with calibrated vertical scroll & animated dimension callouts.
 * - Act 3 (62%–100%): Tri-elevation responsive architecture wall (Desktop + Tablet + Mobile) with synchronized shutter reveals.
 */
export const ArchitecturalMotionComposition: React.FC<ApprovedAdvancedTemplateProps> = ({
  input,
  bindings,
  customTemplate,
}) => {
  const frame = useCurrentFrame();
  const { width, height, fps, durationInFrames } = useVideoConfig();

  const custom = customTemplate.customization;
  const theme = customTemplate.theme;
  const isLight = custom.isLightThemeOverride ?? theme.isLightTheme;
  const accent = custom.accentColorOverride || bindings.brandColors.accent || theme.accentColor || '#38BDF8';
  const secondary = custom.secondaryColorOverride || bindings.brandColors.secondary || theme.secondaryAccentColor || '#94A3B8';

  const bgBase = isLight ? '#F2F0EA' : theme.bgBase || '#06080E';
  const bgSecondary = isLight ? '#E6E2D8' : theme.bgSecondary || '#0E1422';
  const textPrimary = isLight ? '#0F172A' : theme.textPrimary || '#F8FAFC';
  const textMuted = isLight ? '#475569' : theme.textMuted || '#94A3B8';
  const gridLine = isLight ? 'rgba(15,23,42,0.08)' : 'rgba(148,163,184,0.10)';
  const ruleLine = isLight ? 'rgba(15,23,42,0.2)' : 'rgba(226,232,240,0.18)';

  const speedMul =
    (custom.motionSpeedOverride || customTemplate.animationConfig.defaultMotionSpeed) === 'snappy'
      ? 1.28
      : (custom.motionSpeedOverride || customTemplate.animationConfig.defaultMotionSpeed) === 'slow'
        ? 0.78
        : 1;

  const intensityMul =
    (custom.animationIntensityOverride || customTemplate.animationConfig.defaultAnimationIntensity) === 'dynamic'
      ? 1.3
      : (custom.animationIntensityOverride || customTemplate.animationConfig.defaultAnimationIntensity) === 'subtle'
        ? 0.6
        : 1;

  const headline =
    custom.customHeadlineOverride?.trim() ||
    input.customHeadline?.trim() ||
    bindings.heroSection.headline ||
    bindings.websiteName;

  const subheadline =
    custom.customSubheadlineOverride?.trim() ||
    input.customSubheadline?.trim() ||
    bindings.heroSection.subheadline ||
    bindings.projectMetadata.domain;

  const showDescriptions =
    custom.showDescriptionsOverride !== undefined
      ? custom.showDescriptionsOverride
      : input.showDescriptions;

  const showFrames = custom.showDeviceFramesOverride ?? true;
  const showLabels = custom.showViewportLabelsOverride ?? true;

  const act1End = Math.round(durationInFrames * 0.26);
  const act2End = Math.round(durationInFrames * 0.64);
  const fadeFrames = Math.max(8, Math.round(fps * 0.45));

  const act1Opacity = interpolate(frame, [0, fadeFrames, act1End - fadeFrames, act1End], [0, 1, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const act2Opacity = interpolate(
    frame,
    [act1End - fadeFrames, act1End, act2End - fadeFrames, act2End],
    [0, 1, 1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );
  const act3Opacity = interpolate(
    frame,
    [act2End - fadeFrames, act2End, durationInFrames - Math.round(fps * 0.6), durationInFrames],
    [0, 1, 1, 0.04],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  const act1Spring = spring({
    frame: Math.round(frame * speedMul),
    fps,
    config: { damping: 24, stiffness: 115, mass: 1 },
  });

  const act2Frame = Math.max(0, frame - act1End);
  const act2Duration = Math.max(1, act2End - act1End);
  const act2Spring = spring({
    frame: Math.round(act2Frame * speedMul),
    fps,
    config: { damping: 22, stiffness: 108, mass: 1 },
  });
  const act2ScrollProgress = interpolate(
    act2Frame,
    [Math.round(act2Duration * 0.16), Math.round(act2Duration * 0.88)],
    [0, 1],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  const act3Frame = Math.max(0, frame - act2End);
  const act3Spring = spring({
    frame: Math.round(act3Frame * speedMul),
    fps,
    config: { damping: 20, stiffness: 110, mass: 1 },
  });

  const blueprintDraw = interpolate(frame, [0, Math.round(fps * 1.1)], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const margin = Math.round(Math.min(width, height) * 0.055);
  const isVertical = height > width;
  const headingFont =
    custom.headlineFontOverride ||
    theme.headlineFont ||
    bindings.typography.headingFont ||
    '"Plus Jakarta Sans", Inter, sans-serif';

  const baseVol = Math.max(0, Math.min(1, input.audioVolume ?? 0.65));
  const audioFadeIn = Math.max(1, Math.round((input.audioFadeInSec ?? 0.45) * fps));
  const audioFadeOut = Math.max(1, Math.round((input.audioFadeOutSec ?? 0.9) * fps));

  const primaryDesktop = bindings.desktopScreenshot || bindings.laptopScreenshot;

  return (
    <AbsoluteFill
      style={{
        background: `linear-gradient(155deg, ${bgBase} 0%, ${bgSecondary} 100%)`,
        color: textPrimary,
        fontFamily: headingFont,
        overflow: 'hidden',
      }}
    >
      {input.audioSrcUrl && (custom.audioEnabledOverride ?? true) && (
        <Audio
          src={input.audioSrcUrl}
          volume={(f) => {
            const fin = interpolate(f, [0, audioFadeIn], [0, 1], {
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp',
            });
            const fout = interpolate(
              f,
              [Math.max(0, durationInFrames - audioFadeOut), durationInFrames],
              [1, 0],
              { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
            );
            return baseVol * fin * fout;
          }}
        />
      )}

      {/* Orthographic Blueprint Coordinate Grid */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: `linear-gradient(to right, ${gridLine} 1px, transparent 1px), linear-gradient(to bottom, ${gridLine} 1px, transparent 1px)`,
          backgroundSize: `${Math.round(width / 18)}px ${Math.round(width / 18)}px`,
          opacity: 0.95,
          pointerEvents: 'none',
        }}
      />

      {/* Animated SVG Architectural Dimension Axes */}
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
      >
        <line
          x1={margin}
          y1={margin}
          x2={margin + (width - margin * 2) * blueprintDraw}
          y2={margin}
          stroke={ruleLine}
          strokeWidth={1}
        />
        <line
          x1={margin}
          y1={height - margin}
          x2={margin + (width - margin * 2) * blueprintDraw}
          y2={height - margin}
          stroke={ruleLine}
          strokeWidth={1}
        />
        <line
          x1={margin}
          y1={margin}
          x2={margin}
          y2={margin + (height - margin * 2) * blueprintDraw}
          stroke={ruleLine}
          strokeWidth={1}
        />
        <line
          x1={width - margin}
          y1={margin}
          x2={width - margin}
          y2={margin + (height - margin * 2) * blueprintDraw}
          stroke={ruleLine}
          strokeWidth={1}
        />
        {/* Accent elevation datum ticks */}
        {[0.25, 0.5, 0.75].map((ratio, i) => (
          <g key={`tick-${i}`} opacity={blueprintDraw}>
            <line
              x1={margin - 6}
              y1={height * ratio}
              x2={margin + 6}
              y2={height * ratio}
              stroke={accent}
              strokeWidth={1.5}
            />
            <line
              x1={width * ratio}
              y1={margin - 6}
              x2={width * ratio}
              y2={margin + 6}
              stroke={accent}
              strokeWidth={1.5}
            />
          </g>
        ))}
      </svg>

      {/* Top Architectural Telemetry Rail */}
      <div
        style={{
          position: 'absolute',
          top: Math.max(10, Math.round(margin * 0.35)),
          left: margin,
          right: margin,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontFamily: '"JetBrains Mono", ui-monospace, monospace',
          fontSize: Math.max(10, Math.round(Math.min(width, height) * 0.013)),
          letterSpacing: '0.12em',
          textTransform: 'uppercase',
          color: textMuted,
        }}
      >
        <span>
          ARCH // {bindings.projectMetadata.domain}
        </span>
        <span style={{ color: accent }}>
          {frame < act1End ? '01 · ELEVATION' : frame < act2End ? '02 · SECTION SCROLL' : '03 · MULTI-VIEWPORT'}
        </span>
      </div>

      {/* ACT 1: Orthographic Blueprint Title & Hero Aperture */}
      {act1Opacity > 0.01 && (
        <AbsoluteFill
          style={{
            opacity: act1Opacity,
            padding: `${margin * 1.4}px ${margin * 1.3}px`,
            display: 'flex',
            flexDirection: isVertical ? 'column' : 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: Math.round(margin * 0.8),
          }}
        >
          <div
            style={{
              flex: isVertical ? '0 0 auto' : '0 0 46%',
              transform: `translateY(${(1 - act1Spring) * 32 * intensityMul}px)`,
            }}
          >
            <div
              style={{
                fontFamily: '"JetBrains Mono", ui-monospace, monospace',
                fontSize: Math.max(11, Math.round(Math.min(width, height) * 0.015)),
                letterSpacing: '0.16em',
                textTransform: 'uppercase',
                color: accent,
                marginBottom: 14,
              }}
            >
              ARCHITECTURAL MOTION SPEC · {bindings.projectMetadata.capturedDevices.length}/4 VIEWPORTS
            </div>
            <h1
              style={{
                fontSize: Math.round(Math.min(width, height) * (isVertical ? 0.072 : 0.068)),
                fontWeight: 700,
                lineHeight: 1.04,
                letterSpacing: '-0.03em',
                margin: 0,
              }}
            >
              {headline}
            </h1>
            {showDescriptions && (
              <p
                style={{
                  marginTop: 18,
                  fontSize: Math.round(Math.min(width, height) * 0.024),
                  lineHeight: 1.48,
                  color: textMuted,
                  maxWidth: 520,
                }}
              >
                {subheadline}
              </p>
            )}
            <div style={{ display: 'flex', gap: 8, marginTop: 22 }}>
              {[accent, secondary, ...bindings.brandColors.swatches.slice(0, 2)].map((sw, idx) => (
                <div
                  key={`sw-${idx}`}
                  style={{
                    width: 28,
                    height: 6,
                    backgroundColor: sw,
                    border: `1px solid ${ruleLine}`,
                  }}
                />
              ))}
            </div>
          </div>

          <div
            style={{
              flex: 1,
              width: '100%',
              height: isVertical ? '48%' : '76%',
              transform: `scale(${0.92 + act1Spring * 0.08}) translateX(${(1 - act1Spring) * 36 * intensityMul}px)`,
            }}
          >
            <ArchitecturalPlate
              binding={primaryDesktop}
              label="ELEVATION A · DESKTOP"
              aspectW={1920}
              aspectH={1080}
              accent={accent}
              isLight={isLight}
              showFrame={showFrames}
              showLabel={showLabels}
            />
          </div>
        </AbsoluteFill>
      )}

      {/* ACT 2: Isometric Depth Elevation & Controlled Vertical Scroll */}
      {act2Opacity > 0.01 && (
        <AbsoluteFill
          style={{
            opacity: act2Opacity,
            padding: `${margin * 1.35}px ${margin * 1.4}px`,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            alignItems: 'center',
            gap: 18,
          }}
        >
          <div
            style={{
              width: isVertical ? '96%' : '82%',
              height: isVertical ? '66%' : '78%',
              transform: `perspective(1600px) rotateX(${(1 - act2Spring) * 6 * intensityMul}deg) rotateY(${interpolate(act2ScrollProgress, [0, 1], [-3 * intensityMul, 3 * intensityMul])}deg) scale(${0.94 + act2Spring * 0.06})`,
            }}
          >
            <ArchitecturalPlate
              binding={primaryDesktop}
              label="PRIMARY SECTION · LIVE SCROLL"
              aspectW={1920}
              aspectH={1080}
              accent={accent}
              isLight={isLight}
              scrollProgress={act2ScrollProgress}
              showFrame={showFrames}
              showLabel={showLabels}
            />
          </div>

          {showDescriptions && (
            <div
              style={{
                width: isVertical ? '96%' : '82%',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontFamily: '"JetBrains Mono", ui-monospace, monospace',
                fontSize: Math.max(11, Math.round(Math.min(width, height) * 0.015)),
                color: textMuted,
              }}
            >
              <span>{bindings.websiteName.toUpperCase()} — FULL ARCHITECTURE WALKTHROUGH</span>
              <span style={{ color: accent }}>
                SCROLL {Math.round(act2ScrollProgress * 100)}%
              </span>
            </div>
          )}
        </AbsoluteFill>
      )}

      {/* ACT 3: Tri-Elevation Multi-Device Architecture Wall */}
      {act3Opacity > 0.01 && (
        <AbsoluteFill
          style={{
            opacity: act3Opacity,
            padding: `${margin * 1.4}px ${margin * 1.25}px`,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 20,
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-end',
              gap: 16,
            }}
          >
            <div>
              <div
                style={{
                  fontFamily: '"JetBrains Mono", ui-monospace, monospace',
                  fontSize: Math.max(10, Math.round(Math.min(width, height) * 0.014)),
                  letterSpacing: '0.14em',
                  color: accent,
                }}
              >
                RESPONSIVE GEOMETRY MATRIX
              </div>
              <div
                style={{
                  fontSize: Math.round(Math.min(width, height) * 0.044),
                  fontWeight: 700,
                  letterSpacing: '-0.025em',
                  marginTop: 4,
                }}
              >
                {bindings.websiteName}
              </div>
            </div>
            <div
              style={{
                fontFamily: '"JetBrains Mono", ui-monospace, monospace',
                fontSize: Math.max(11, Math.round(Math.min(width, height) * 0.015)),
                color: textMuted,
              }}
            >
              {bindings.projectMetadata.domain}
            </div>
          </div>

          <div
            style={{
              flex: 1,
              display: 'grid',
              gridTemplateColumns: isVertical ? '1fr' : '1.9fr 1fr 0.65fr',
              gap: Math.round(margin * 0.45),
              minHeight: 0,
            }}
          >
            <div
              style={{
                transform: `translateY(${(1 - act3Spring) * 28 * intensityMul}px)`,
                minHeight: 0,
              }}
            >
              <ArchitecturalPlate
                binding={primaryDesktop}
                label="DESKTOP"
                aspectW={1920}
                aspectH={1080}
                accent={accent}
                isLight={isLight}
                showFrame={showFrames}
                showLabel={showLabels}
              />
            </div>

            {!isVertical && (
              <div
                style={{
                  transform: `translateY(${(1 - act3Spring) * 44 * intensityMul}px)`,
                  minHeight: 0,
                }}
              >
                <ArchitecturalPlate
                  binding={bindings.tabletScreenshot}
                  label="TABLET"
                  aspectW={768}
                  aspectH={1024}
                  accent={accent}
                  isLight={isLight}
                  showFrame={showFrames}
                  showLabel={showLabels}
                />
              </div>
            )}

            <div
              style={{
                transform: `translateY(${(1 - act3Spring) * 58 * intensityMul}px)`,
                minHeight: 0,
              }}
            >
              <ArchitecturalPlate
                binding={bindings.mobileScreenshot}
                label="MOBILE"
                aspectW={390}
                aspectH={844}
                accent={accent}
                isLight={isLight}
                showFrame={showFrames}
                showLabel={showLabels}
              />
            </div>
          </div>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};
