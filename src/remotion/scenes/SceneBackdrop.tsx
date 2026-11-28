import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import type { RemotionPresetVisualProfile } from '../presets';
import type { SceneBackgroundStyle } from '../../types/video';

interface SceneBackdropProps {
  profile: RemotionPresetVisualProfile;
  backgroundStyle?: SceneBackgroundStyle;
  accent: string;
  secondaryAccent?: string;
  sceneNumber: number;
  totalScenes: number;
  domain: string;
  isRtl?: boolean;
}

/**
 * Preset-aware studio backdrop providing distinct visual grammar across all 10 presets:
 * Swiss paper rules, architectural blueprint grids, volumetric glow fields, luxury hairlines,
 * and subtle frame-synchronized ambient drift.
 */
export const SceneBackdrop: React.FC<SceneBackdropProps> = ({
  profile,
  backgroundStyle,
  accent,
  secondaryAccent,
  sceneNumber,
  totalScenes,
  domain,
  isRtl = false,
}) => {
  const frame = useCurrentFrame();
  const { width, height, durationInFrames } = useVideoConfig();

  const effectiveLight =
    backgroundStyle === 'swiss-light' || (profile.isLightTheme && backgroundStyle !== 'dark-studio');

  const bgTop = effectiveLight ? '#F5F3ED' : profile.bgBase;
  const bgBottom = effectiveLight ? '#EAE6DC' : profile.bgSecondary;
  const gridColor = effectiveLight ? 'rgba(24,24,27,0.065)' : 'rgba(255,255,255,0.045)';
  const ruleColor = effectiveLight ? 'rgba(24,24,27,0.14)' : profile.borderColor;
  const labelColor = effectiveLight ? 'rgba(24,24,27,0.52)' : 'rgba(255,255,255,0.42)';

  const driftX = interpolate(frame, [0, Math.max(1, durationInFrames)], [-3.5, 3.5]);
  const driftY = interpolate(frame, [0, Math.max(1, durationInFrames)], [2.5, -2.5]);

  const showGrid =
    profile.showBlueprintGrid || backgroundStyle === 'obsidian-grid';
  const showGlow =
    !effectiveLight &&
    (profile.showRadialGlow ||
      backgroundStyle === 'cinematic-glow' ||
      backgroundStyle === 'brand-gradient');

  const marginX = Math.round(width * 0.045);
  const marginY = Math.round(height * 0.045);
  const cornerFontSize = Math.max(11, Math.round(Math.min(width, height) * 0.013));

  return (
    <AbsoluteFill
      style={{
        background: `linear-gradient(155deg, ${bgTop} 0%, ${bgBottom} 100%)`,
        overflow: 'hidden',
      }}
    >
      {/* Volumetric ambient glow calibrated to the real website's extracted accent */}
      {showGlow && (
        <>
          <div
            style={{
              position: 'absolute',
              left: `${18 + driftX}%`,
              top: `${12 + driftY}%`,
              width: '62%',
              height: '62%',
              borderRadius: '50%',
              background: `radial-gradient(circle, ${accent}33 0%, ${accent}0D 42%, transparent 72%)`,
              filter: 'blur(40px)',
              pointerEvents: 'none',
            }}
          />
          <div
            style={{
              position: 'absolute',
              right: `${10 - driftX}%`,
              bottom: `${8 - driftY}%`,
              width: '54%',
              height: '54%',
              borderRadius: '50%',
              background: `radial-gradient(circle, ${(secondaryAccent || accent)}24 0%, transparent 68%)`,
              filter: 'blur(48px)',
              pointerEvents: 'none',
            }}
          />
        </>
      )}

      {/* Architectural / Blueprint Precision Grid */}
      {showGrid && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundImage: `linear-gradient(to right, ${gridColor} 1px, transparent 1px), linear-gradient(to bottom, ${gridColor} 1px, transparent 1px)`,
            backgroundSize: `${Math.round(width / 16)}px ${Math.round(width / 16)}px`,
            opacity: 0.9,
            pointerEvents: 'none',
          }}
        />
      )}

      {/* Swiss / Editorial / Architectural Hairline Framing */}
      {profile.showEditorialRules && (
        <>
          <div
            style={{
              position: 'absolute',
              left: marginX,
              right: marginX,
              top: marginY,
              height: 1,
              backgroundColor: ruleColor,
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: marginX,
              right: marginX,
              bottom: marginY,
              height: 1,
              backgroundColor: ruleColor,
            }}
          />
        </>
      )}

      {/* Subtle top-rail scene counter & domain metadata (clean editorial chrome, zero pills) */}
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        style={{
          position: 'absolute',
          left: marginX,
          right: marginX,
          top: Math.max(12, Math.round(marginY * 0.42)),
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontFamily: '"JetBrains Mono", ui-monospace, monospace',
          fontSize: cornerFontSize,
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
          color: labelColor,
        }}
      >
        <span>{domain}</span>
        <span>
          {String(sceneNumber).padStart(2, '0')} / {String(totalScenes).padStart(2, '0')}
        </span>
      </div>
    </AbsoluteFill>
  );
};
