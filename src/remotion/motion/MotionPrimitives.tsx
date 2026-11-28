import React from 'react';
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { CameraMovementId, CreativeLevel, MotionSpeedId, TypographyStyleId } from '../../types/video';
import type { RemotionPresetVisualProfile } from '../presets';

export function resolveFontFamily(
  profile: RemotionPresetVisualProfile,
  typographyStyle: TypographyStyleId = 'auto',
  isRtl = false
): string {
  if (isRtl) {
    return '"Noto Sans Arabic", "Cairo", "Plus Jakarta Sans", sans-serif';
  }
  switch (typographyStyle) {
    case 'editorial-serif':
      return '"Playfair Display", Georgia, "Times New Roman", serif';
    case 'tech-mono':
      return '"JetBrains Mono", "IBM Plex Mono", ui-monospace, monospace';
    case 'bold-display':
      return '"Bricolage Grotesque", "Plus Jakarta Sans", system-ui, sans-serif';
    case 'swiss-grotesk':
      return '"Plus Jakarta Sans", "Manrope", system-ui, sans-serif';
    case 'auto':
    default:
      return profile.editorialSerif
        ? '"Playfair Display", Georgia, serif'
        : '"Plus Jakarta Sans", "Manrope", system-ui, sans-serif';
  }
}

export function getSpeedFactor(speed: MotionSpeedId = 'normal'): number {
  if (speed === 'slow') return 0.72;
  if (speed === 'snappy') return 1.32;
  return 1;
}

export function getCreativeFactor(level: CreativeLevel = 'extra-creative'): number {
  if (level === 'minimal') return 0.55;
  if (level === 'premium') return 0.88;
  return 1.15;
}

/**
 * Word-by-word kinetic masked headline reveal.
 * Deterministic per-frame spring physics — renders identically in Player and WebCodecs export.
 */
export const KineticHeadline: React.FC<{
  text: string;
  fontSize: number;
  color: string;
  accent?: string;
  fontFamily: string;
  fontWeight?: number;
  letterSpacing?: string;
  textTransform?: 'none' | 'uppercase';
  align?: 'left' | 'center' | 'right';
  startFrame?: number;
  staggerFrames?: number;
  maxLines?: number;
  isRtl?: boolean;
  highlightLastWord?: boolean;
}> = ({
  text,
  fontSize,
  color,
  accent,
  fontFamily,
  fontWeight = 800,
  letterSpacing = '-0.035em',
  textTransform = 'none',
  align = 'left',
  startFrame = 2,
  staggerFrames = 4,
  isRtl = false,
  highlightLastWord = false,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const words = (text || '').trim().split(/\s+/).filter(Boolean).slice(0, 14);

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent:
          align === 'center' ? 'center' : align === 'right' ? 'flex-end' : 'flex-start',
        columnGap: Math.max(8, Math.round(fontSize * 0.24)),
        rowGap: Math.max(4, Math.round(fontSize * 0.08)),
        fontFamily,
        fontSize,
        fontWeight,
        letterSpacing: isRtl ? '0em' : letterSpacing,
        textTransform: isRtl ? 'none' : textTransform,
        lineHeight: isRtl ? 1.28 : 1.04,
      }}
    >
      {words.map((word, idx) => {
        const delay = startFrame + idx * staggerFrames;
        const p = spring({
          frame: Math.max(0, frame - delay),
          fps,
          config: { damping: 20, stiffness: 150, mass: 0.85 },
        });
        const translateY = interpolate(p, [0, 1], [fontSize * 0.95, 0]);
        const opacity = interpolate(p, [0, 0.45, 1], [0, 0.85, 1]);
        const isLast = highlightLastWord && idx === words.length - 1 && words.length > 1;

        return (
          <span
            key={`${word}-${idx}`}
            style={{
              display: 'inline-block',
              overflow: 'hidden',
              paddingBottom: Math.round(fontSize * 0.08),
              verticalAlign: 'bottom',
            }}
          >
            <span
              style={{
                display: 'inline-block',
                transform: `translate3d(0, ${translateY}px, 0)`,
                opacity,
                color: isLast && accent ? accent : color,
              }}
            >
              {word}
            </span>
          </span>
        );
      })}
    </div>
  );
};

/**
 * Animated precision architectural blueprint grid with progressive line draw & coordinate ticks.
 */
export const BlueprintCoordinateGrid: React.FC<{
  accent: string;
  isLight: boolean;
  progress: number; // 0..1
  columns?: number;
  rows?: number;
}> = ({ accent, isLight, progress, columns = 6, rows = 4 }) => {
  const lineCol = isLight ? 'rgba(24,24,27,0.12)' : 'rgba(255,255,255,0.09)';
  const accentLine = `${accent}55`;

  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }}>
      {Array.from({ length: columns - 1 }).map((_, i) => {
        const pct = ((i + 1) / columns) * 100;
        const lineScale = interpolate(progress, [i * 0.06, Math.min(1, i * 0.06 + 0.5)], [0, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
        return (
          <div
            key={`col-${i}`}
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: `${pct}%`,
              width: 1,
              backgroundColor: i === Math.floor(columns / 2) - 1 ? accentLine : lineCol,
              transform: `scaleY(${lineScale})`,
              transformOrigin: 'top center',
            }}
          />
        );
      })}
      {Array.from({ length: rows - 1 }).map((_, i) => {
        const pct = ((i + 1) / rows) * 100;
        const lineScale = interpolate(progress, [i * 0.08, Math.min(1, i * 0.08 + 0.55)], [0, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
        return (
          <div
            key={`row-${i}`}
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: `${pct}%`,
              height: 1,
              backgroundColor: lineCol,
              transform: `scaleX(${lineScale})`,
              transformOrigin: 'left center',
            }}
          />
        );
      })}
    </div>
  );
};

/**
 * Computes subtle deterministic camera transform from CameraMovementId.
 */
export function computeCameraStyle(params: {
  camera: CameraMovementId;
  frame: number;
  durationInFrames: number;
  intensityMul: number;
}): React.CSSProperties {
  const { camera, frame, durationInFrames, intensityMul } = params;
  const t = interpolate(frame, [0, Math.max(1, durationInFrames - 1)], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic),
  });
  const amp = Math.max(0.4, Math.min(1.4, intensityMul));

  switch (camera) {
    case 'dolly-in': {
      const s = 1 + t * 0.055 * amp;
      return { transform: `scale(${s.toFixed(4)})` };
    }
    case 'dolly-out': {
      const s = 1 + (1 - t) * 0.06 * amp;
      return { transform: `scale(${s.toFixed(4)})` };
    }
    case 'pan-left': {
      const tx = interpolate(t, [0, 1], [18 * amp, -18 * amp]);
      return { transform: `translate3d(${tx.toFixed(2)}px, 0, 0) scale(${(1 + 0.025 * amp).toFixed(4)})` };
    }
    case 'pan-right': {
      const tx = interpolate(t, [0, 1], [-18 * amp, 18 * amp]);
      return { transform: `translate3d(${tx.toFixed(2)}px, 0, 0) scale(${(1 + 0.025 * amp).toFixed(4)})` };
    }
    case 'parallax-drift': {
      const tx = interpolate(t, [0, 1], [-12 * amp, 12 * amp]);
      const ty = interpolate(t, [0, 1], [8 * amp, -8 * amp]);
      const s = 1 + t * 0.035 * amp;
      return { transform: `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${s.toFixed(4)})` };
    }
    case 'orbital-tilt': {
      const rotY = interpolate(t, [0, 1], [-5.5 * amp, 4.5 * amp]);
      const rotX = interpolate(t, [0, 1], [2.4 * amp, -1.2 * amp]);
      const s = 1 + t * 0.03 * amp;
      return {
        transform: `perspective(1600px) rotateY(${rotY.toFixed(2)}deg) rotateX(${rotX.toFixed(2)}deg) scale(${s.toFixed(4)})`,
      };
    }
    case 'static':
    default:
      return {};
  }
}

/**
 * Clean architectural callout pointer with hairline leader line and coordinate dot.
 */
export const ArchitecturalCallout: React.FC<{
  index: string;
  label: string;
  detail?: string;
  accent: string;
  isLight: boolean;
  opacity: number;
  slidePx?: number;
  align?: 'left' | 'right';
}> = ({ index, label, detail, accent, isLight, opacity, slidePx = 0, align = 'left' }) => {
  const textCol = isLight ? '#18181B' : '#F4F4F5';
  const mutedCol = isLight ? '#52525B' : '#A1A1AA';
  const lineCol = isLight ? 'rgba(24,24,27,0.22)' : 'rgba(255,255,255,0.2)';

  return (
    <div
      style={{
        opacity,
        transform: `translate3d(${slidePx}px, 0, 0)`,
        display: 'flex',
        flexDirection: align === 'right' ? 'row-reverse' : 'row',
        alignItems: 'center',
        gap: 12,
      }}
    >
      <div
        style={{
          width: 8,
          height: 8,
          borderRadius: '50%',
          backgroundColor: accent,
          boxShadow: `0 0 0 4px ${accent}33`,
          flexShrink: 0,
        }}
      />
      <div style={{ width: 34, height: 1, backgroundColor: lineCol, flexShrink: 0 }} />
      <div style={{ textAlign: align }}>
        <div
          style={{
            fontFamily: '"JetBrains Mono", ui-monospace, monospace',
            fontSize: 11,
            letterSpacing: '0.14em',
            color: accent,
            textTransform: 'uppercase',
          }}
        >
          {index}
        </div>
        <div
          style={{
            fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
            fontSize: 15,
            fontWeight: 600,
            color: textCol,
            letterSpacing: '-0.01em',
          }}
        >
          {label}
        </div>
        {detail && (
          <div
            style={{
              fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
              fontSize: 12,
              color: mutedCol,
              marginTop: 2,
            }}
          >
            {detail}
          </div>
        )}
      </div>
    </div>
  );
};
