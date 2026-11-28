import React, { useMemo } from 'react';
import { interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import type { DeviceKind } from '../../types/mockup';
import type {
  MorphProBackdropMode,
  PresentationLanguage,
  TypographyStyleId,
} from '../../types/video';
import type { RemotionScreenshotSource } from '../types';
import { SegmentedScreenshotView } from '../SegmentedScreenshotView';
import { clamp01, easeOutCubic, easeOutExpo, lerp } from './math';

export function resolveMorphFontFamily(
  typographyStyle: TypographyStyleId,
  isRtl: boolean
): string {
  if (isRtl) {
    return '"Noto Sans Arabic", "Cairo", "Plus Jakarta Sans", system-ui, sans-serif';
  }
  switch (typographyStyle) {
    case 'editorial-serif':
      return '"Playfair Display", "Instrument Serif", Georgia, serif';
    case 'tech-mono':
      return '"JetBrains Mono", ui-monospace, monospace';
    case 'bold-display':
      return '"Plus Jakarta Sans", "Space Grotesk", system-ui, sans-serif';
    case 'swiss-grotesk':
    case 'auto':
    default:
      return '"Plus Jakarta Sans", "Inter", system-ui, sans-serif';
  }
}

/**
 * BrandGradientBackdrop:
 * Dark cinematic gradient / Light studio / Brand-inspired gradient backdrop with
 * animated architectural grid, brand-colored radial lighting, subtle floating particles,
 * and refined vignette.
 */
export const BrandGradientBackdrop: React.FC<{
  backdropMode: MorphProBackdropMode;
  accent: string;
  secondaryAccent: string;
  showGrid: boolean;
  particleIntensity: number;
  glowIntensity: number;
}> = ({
  backdropMode,
  accent,
  secondaryAccent,
  showGrid,
  particleIntensity,
  glowIntensity,
}) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const tSec = frame / Math.max(1, fps);
  const isLight = backdropMode === 'light-studio';

  const bgGradient = isLight
    ? 'linear-gradient(135deg, #F6F5F1 0%, #ECEAE2 52%, #E5E2D8 100%)'
    : backdropMode === 'dark-studio'
      ? 'linear-gradient(135deg, #06070B 0%, #0B0D14 55%, #07080D 100%)'
      : `radial-gradient(120% 100% at 15% 15%, ${accent}24 0%, transparent 55%), radial-gradient(95% 90% at 85% 85%, ${secondaryAccent}22 0%, transparent 58%), linear-gradient(145deg, #060810 0%, #0B0F1A 48%, #070910 100%)`;

  const particles = useMemo(() => {
    const list: Array<{
      id: number;
      xPct: number;
      yPct: number;
      size: number;
      speed: number;
      phase: number;
      opacity: number;
    }> = [];
    for (let i = 0; i < 24; i++) {
      const s = (i * 9301 + 49297) % 233280;
      const r1 = s / 233280;
      const r2 = ((s * 3 + 71) % 233280) / 233280;
      const r3 = ((s * 7 + 19) % 233280) / 233280;
      list.push({
        id: i,
        xPct: r1 * 100,
        yPct: r2 * 100,
        size: 1.5 + r3 * 2.5,
        speed: 0.25 + r3 * 0.55,
        phase: r1 * Math.PI * 2,
        opacity: 0.14 + r2 * 0.34,
      });
    }
    return list;
  }, []);

  const gridDriftX = (tSec * 9) % 64;
  const gridDriftY = (tSec * 5) % 64;
  const glowA = Math.max(0, Math.min(1, glowIntensity));
  const partA = Math.max(0, Math.min(1, particleIntensity));

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        background: bgGradient,
        overflow: 'hidden',
      }}
    >
      {/* Animated Architectural Grid (web-renderer safe: no CSS mask-image) */}
      {showGrid && (
        <>
          <div
            style={{
              position: 'absolute',
              inset: -64,
              backgroundImage: isLight
                ? 'linear-gradient(to right, rgba(15,23,42,0.055) 1px, transparent 1px), linear-gradient(to bottom, rgba(15,23,42,0.055) 1px, transparent 1px)'
                : 'linear-gradient(to right, rgba(255,255,255,0.042) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.042) 1px, transparent 1px)',
              backgroundSize: '64px 64px',
              transform: `translate3d(${gridDriftX.toFixed(1)}px, ${gridDriftY.toFixed(1)}px, 0)`,
            }}
          />
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: isLight
                ? 'radial-gradient(ellipse 82% 76% at 50% 50%, transparent 40%, rgba(244,246,251,0.88) 100%)'
                : 'radial-gradient(ellipse 82% 76% at 50% 50%, transparent 40%, rgba(5,7,13,0.82) 100%)',
            }}
          />
        </>
      )}

      {/* Brand-Colored Ambient Radial Lighting */}
      {glowA > 0.02 && (
        <>
          <div
            style={{
              position: 'absolute',
              left: `${(18 + Math.sin(tSec * 0.35) * 6).toFixed(2)}%`,
              top: `${(22 + Math.cos(tSec * 0.28) * 5).toFixed(2)}%`,
              width: Math.round(width * 0.62),
              height: Math.round(width * 0.62),
              borderRadius: '50%',
              background: `radial-gradient(circle, ${accent}${isLight ? '1F' : '30'} 0%, transparent 68%)`,
              transform: 'translate(-50%, -50%)',
              opacity: glowA,
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: `${(82 + Math.cos(tSec * 0.3) * 5).toFixed(2)}%`,
              top: `${(76 + Math.sin(tSec * 0.25) * 6).toFixed(2)}%`,
              width: Math.round(width * 0.56),
              height: Math.round(width * 0.56),
              borderRadius: '50%',
              background: `radial-gradient(circle, ${secondaryAccent}${isLight ? '18' : '2A'} 0%, transparent 70%)`,
              transform: 'translate(-50%, -50%)',
              opacity: glowA * 0.85,
            }}
          />
        </>
      )}

      {/* Subtle Deterministic Floating Particles */}
      {partA > 0.02 &&
        particles.map((p) => {
          const yOffset = ((tSec * p.speed * 16 + p.yPct) % 108) - 4;
          const xOffset = p.xPct + Math.sin(tSec * 0.7 + p.phase) * 1.4;
          return (
            <div
              key={p.id}
              style={{
                position: 'absolute',
                left: `${xOffset.toFixed(2)}%`,
                top: `${(100 - yOffset).toFixed(2)}%`,
                width: p.size,
                height: p.size,
                borderRadius: '50%',
                backgroundColor: p.id % 3 === 0 ? accent : isLight ? '#18181B' : '#FFFFFF',
                opacity: p.opacity * partA,
              }}
            />
          );
        })}

      {/* Cinematic Vignette */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          background: isLight
            ? 'radial-gradient(ellipse 92% 92% at 50% 50%, transparent 62%, rgba(15,23,42,0.12) 100%)'
            : 'radial-gradient(ellipse 88% 88% at 50% 50%, transparent 50%, rgba(0,0,0,0.68) 100%)',
        }}
      />
      <div style={{ position: 'absolute', width: 0, height: height * 0 }} />
    </div>
  );
};

/**
 * MaskedTypography:
 * Masked character-by-character (for LTR brand names) or masked word-by-word (for Arabic RTL
 * so connected glyphs stay intact!), plus animated accent bar.
 */
export const MaskedTypography: React.FC<{
  text: string;
  progress: number; // 0..1 reveal progress
  fontSize: number;
  fontFamily: string;
  color: string;
  isRtl?: boolean;
  mode?: 'chars' | 'words';
  fontWeight?: number;
  letterSpacing?: string;
  lineHeight?: number;
}> = ({
  text,
  progress,
  fontSize,
  fontFamily,
  color,
  isRtl = false,
  mode = 'chars',
  fontWeight = 700,
  letterSpacing = '-0.035em',
  lineHeight = 1.06,
}) => {
  const cleanText = text.trim() || 'Website Presentation';
  // Never split Arabic/RTL into individual characters because Arabic letters join cursively
  const effectiveMode = isRtl ? 'words' : mode;

  if (effectiveMode === 'words') {
    const words = cleanText.split(/\s+/);
    const total = Math.max(1, words.length);
    return (
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          columnGap: `${Math.round(fontSize * 0.28)}px`,
          rowGap: `${Math.round(fontSize * 0.12)}px`,
          fontFamily,
          fontSize,
          fontWeight,
          letterSpacing: isRtl ? '0' : letterSpacing,
          lineHeight,
          color,
        }}
      >
        {words.map((word, idx) => {
          const delay = (idx / Math.max(1, total)) * 0.45;
          const localP = easeOutExpo(clamp01((progress - delay) / 0.55));
          return (
            <span
              key={`${word}-${idx}`}
              style={{ display: 'inline-block', overflow: 'hidden', paddingBottom: '0.08em' }}
            >
              <span
                style={{
                  display: 'inline-block',
                  transform: `translate3d(0, ${((1 - localP) * 112).toFixed(1)}%, 0)`,
                  opacity: Math.min(1, localP * 1.4),
                }}
              >
                {word}
              </span>
            </span>
          );
        })}
      </div>
    );
  }

  // Character-by-character masked reveal grouped by words so wrapping never breaks mid-word
  const words = cleanText.split(/\s+/);
  let runningCharIdx = 0;
  const totalChars = Math.max(1, cleanText.replace(/\s+/g, '').length);

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        columnGap: `${Math.round(fontSize * 0.28)}px`,
        rowGap: `${Math.round(fontSize * 0.08)}px`,
        fontFamily,
        fontSize,
        fontWeight,
        letterSpacing,
        lineHeight,
        color,
      }}
    >
      {words.map((word, wIdx) => {
        const chars = Array.from(word);
        return (
          <span key={`${word}-${wIdx}`} style={{ display: 'inline-flex', whiteSpace: 'nowrap' }}>
            {chars.map((ch, cIdx) => {
              const globalIdx = runningCharIdx++;
              const stagger = (globalIdx / Math.max(1, totalChars)) * 0.52;
              const localP = easeOutExpo(clamp01((progress - stagger) / 0.48));
              return (
                <span
                  key={`${wIdx}-${cIdx}`}
                  style={{
                    display: 'inline-block',
                    overflow: 'hidden',
                    paddingBottom: '0.06em',
                  }}
                >
                  <span
                    style={{
                      display: 'inline-block',
                      transform: `translate3d(0, ${((1 - localP) * 115).toFixed(1)}%, 0)`,
                      opacity: Math.min(1, localP * 1.5),
                    }}
                  >
                    {ch}
                  </span>
                </span>
              );
            })}
          </span>
        );
      })}
    </div>
  );
};

/**
 * Oversized animated gradient background typography ("TABLET" / "MOBILE")
 * rendered behind the morphing device during responsive transitions.
 */
export const OversizedGradientWordmark: React.FC<{
  label: string;
  viewportWidthLabel: string;
  accent: string;
  isLight: boolean;
  enterProgress: number; // 0..1
  exitProgress: number; // 0..1
  driftX: number;
}> = ({
  label,
  viewportWidthLabel,
  accent,
  isLight,
  enterProgress,
  exitProgress,
  driftX,
}) => {
  const { width } = useVideoConfig();
  const enter = easeOutExpo(enterProgress);
  const exit = easeOutCubic(exitProgress);
  const opacity = clamp01(enter * (1 - exit)) * (isLight ? 0.16 : 0.22);
  if (opacity <= 0.005) return null;

  const fontSize = Math.round(width * 0.165);
  const gradId = `morph-wordmark-grad-${label.replace(/[^a-z0-9]/gi, '').toLowerCase()}`;
  const svgHeight = Math.round(fontSize * 1.15);

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        pointerEvents: 'none',
        overflow: 'hidden',
        zIndex: 1,
      }}
    >
      <div
        style={{
          width: '100%',
          display: 'flex',
          justifyContent: 'center',
          opacity,
          transform: `translate3d(${(driftX + (1 - enter) * 40 - exit * 40).toFixed(1)}px, ${((1 - enter) * 28).toFixed(1)}px, 0) scale(${lerp(0.94, 1.03, enter).toFixed(4)})`,
        }}
      >
        <svg
          width={width}
          height={svgHeight}
          viewBox={`0 0 ${width} ${svgHeight}`}
          style={{ display: 'block', overflow: 'visible' }}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={isLight ? '#0F172A' : '#FFFFFF'} stopOpacity={isLight ? 0.92 : 0.94} />
              <stop offset="100%" stopColor={accent} stopOpacity={1} />
            </linearGradient>
          </defs>
          <text
            x="50%"
            y="54%"
            textAnchor="middle"
            dominantBaseline="middle"
            fill={`url(#${gradId})`}
            style={{
              fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
              fontSize,
              fontWeight: 800,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
            }}
          >
            {label}
          </text>
        </svg>
      </div>
      <div
        style={{
          marginTop: 8,
          fontFamily: '"JetBrains Mono", ui-monospace, monospace',
          fontSize: Math.max(12, Math.round(width * 0.0115)),
          letterSpacing: '0.24em',
          textTransform: 'uppercase',
          color: isLight ? '#334155' : 'rgba(255,255,255,0.52)',
          opacity: clamp01(enter * (1 - exit)) * 0.85,
        }}
      >
        {viewportWidthLabel}
      </div>
    </div>
  );
};

/**
 * AnimatedPhotoPanels:
 * Three tall vertical rounded panels on the right of Scene 01, displaying real crops
 * from the supplied website screenshots with sequential masked reveals, individual
 * layered parallax, subtle internal zoom, and coordinated upward exit.
 */
export const AnimatedPhotoPanels: React.FC<{
  primaryShot?: RemotionScreenshotSource;
  secondaryShot?: RemotionScreenshotSource;
  mobileShot?: RemotionScreenshotSource;
  accent: string;
  isLight: boolean;
  progress: number; // 0..1 over Scene 01
  exitProgress: number; // 0..1 during transition out
  parallaxIntensity: number;
  widthPx: number;
  heightPx: number;
  panelStyle: 'three-crops' | 'hero-focus';
  fallbackLabel: string;
}> = ({
  primaryShot,
  secondaryShot,
  mobileShot,
  accent,
  isLight,
  progress,
  exitProgress,
  parallaxIntensity,
  widthPx,
  heightPx,
  panelStyle,
  fallbackLabel,
}) => {
  const gap = Math.round(widthPx * 0.036);
  const panelW = Math.round((widthPx - gap * 2) / 3);

  const panels: Array<{
    key: string;
    source: RemotionScreenshotSource | undefined;
    scrollPct: number;
    focalX: number;
    heightRatio: number;
    baseYOffset: number;
    delay: number;
    parallaxDir: number;
  }> =
    panelStyle === 'hero-focus'
      ? [
          { key: 'p1', source: primaryShot, scrollPct: 0.0, focalX: 0.18, heightRatio: 0.84, baseYOffset: 24, delay: 0.04, parallaxDir: -1 },
          { key: 'p2', source: primaryShot, scrollPct: 0.04, focalX: 0.5, heightRatio: 0.96, baseYOffset: -12, delay: 0.14, parallaxDir: 0.6 },
          { key: 'p3', source: secondaryShot || primaryShot, scrollPct: 0.12, focalX: 0.82, heightRatio: 0.86, baseYOffset: 20, delay: 0.24, parallaxDir: 1.2 },
        ]
      : [
          { key: 'p1', source: primaryShot, scrollPct: 0.0, focalX: 0.22, heightRatio: 0.84, baseYOffset: 26, delay: 0.04, parallaxDir: -1.1 },
          { key: 'p2', source: secondaryShot || primaryShot, scrollPct: 0.24, focalX: 0.5, heightRatio: 0.96, baseYOffset: -14, delay: 0.14, parallaxDir: 0.55 },
          { key: 'p3', source: mobileShot || primaryShot, scrollPct: mobileShot ? 0.06 : 0.52, focalX: 0.72, heightRatio: 0.86, baseYOffset: 18, delay: 0.24, parallaxDir: 1.25 },
        ];

  const exitEase = easeOutCubic(exitProgress);

  return (
    <div
      style={{
        width: widthPx,
        height: heightPx,
        display: 'flex',
        alignItems: 'center',
        gap,
      }}
    >
      {panels.map((p, idx) => {
        const enterP = easeOutExpo(clamp01((progress - p.delay) / 0.42));
        const panelH = Math.round(heightPx * p.heightRatio);
        const clipBottom = Math.round((1 - enterP) * 100);
        const driftY =
          p.baseYOffset +
          (1 - enterP) * 44 +
          (progress - 0.5) * 24 * p.parallaxDir * parallaxIntensity -
          exitEase * (140 + idx * 38);
        const internalZoom = lerp(1.16, 1.04, clamp01(progress * 1.1));

        return (
          <div
            key={p.key}
            style={{
              width: panelW,
              height: panelH,
              borderRadius: Math.max(16, Math.round(panelW * 0.1)),
              overflow: 'hidden',
              position: 'relative',
              border: `1px solid ${isLight ? 'rgba(15,23,42,0.14)' : 'rgba(255,255,255,0.16)'}`,
              backgroundColor: isLight ? '#E2E8F0' : '#11131B',
              boxShadow: isLight
                ? '0 24px 60px rgba(15,23,42,0.16)'
                : `0 28px 72px rgba(0,0,0,0.62), 0 0 0 1px ${accent}18`,
              clipPath: `inset(${clipBottom}% 0 0 0 round ${Math.max(16, Math.round(panelW * 0.1))}px)`,
              transform: `translate3d(0, ${driftY.toFixed(1)}px, 0)`,
              opacity: clamp01(1 - exitEase * 1.15),
            }}
          >
            <SegmentedScreenshotView
              source={p.source}
              width={panelW}
              height={panelH}
              scrollProgress={p.scrollPct}
              zoom={internalZoom}
              focalX={p.focalX}
              focalY={0.22}
              fallbackBg={isLight ? '#E2E8F0' : '#11131B'}
              fallbackLabel={fallbackLabel}
            />
            {/* Subtle top glass sheen */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                background:
                  'linear-gradient(180deg, rgba(255,255,255,0.12) 0%, transparent 28%, rgba(0,0,0,0.22) 100%)',
                pointerEvents: 'none',
              }}
            />
          </div>
        );
      })}
    </div>
  );
};

/**
 * ScanLineTransition:
 * Reveals incoming screenshot cleanly from top to bottom via a sharp clipPath partition
 * paired with a glowing horizontal scan line — ZERO ghosting between outgoing & incoming views.
 */
export const ScanLineTransition: React.FC<{
  outgoing: React.ReactNode;
  incoming: React.ReactNode;
  progress: number; // 0 = 100% outgoing, 1 = 100% incoming
  scanLineColor: string;
}> = ({ outgoing, incoming, progress, scanLineColor }) => {
  const p = clamp01(progress);
  const pct = p * 100;
  const showBeam = p > 0.01 && p < 0.99;

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }}>
      {/* Outgoing layer cleanly clipped BELOW the scan line */}
      {p < 0.995 && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            clipPath: p <= 0.005 ? undefined : `inset(${pct.toFixed(2)}% 0 0 0)`,
          }}
        >
          {outgoing}
        </div>
      )}

      {/* Incoming layer cleanly clipped ABOVE the scan line */}
      {p > 0.005 && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            clipPath: p >= 0.995 ? undefined : `inset(0 0 ${(100 - pct).toFixed(2)}% 0)`,
          }}
        >
          {incoming}
        </div>
      )}

      {/* Glowing horizontal scan-line bar */}
      {showBeam && (
        <>
          <div
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: `${pct.toFixed(2)}%`,
              height: 3,
              transform: 'translateY(-50%)',
              backgroundColor: scanLineColor,
              boxShadow: `0 0 14px ${scanLineColor}, 0 0 32px ${scanLineColor}`,
              zIndex: 8,
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: `${pct.toFixed(2)}%`,
              height: 44,
              transform: 'translateY(-100%)',
              background: `linear-gradient(180deg, transparent 0%, ${scanLineColor}33 100%)`,
              pointerEvents: 'none',
              zIndex: 7,
            }}
          />
        </>
      )}
    </div>
  );
};

/**
 * DeviceProgressRail:
 * Minimal horizontal/vertical device stage indicator showing active device
 * (Desktop -> Laptop -> Tablet -> Mobile) and real responsive viewport width.
 */
export const DeviceProgressRail: React.FC<{
  activeDevice: DeviceKind;
  viewportLabel: string;
  accent: string;
  isLight: boolean;
  language: PresentationLanguage;
  opacity?: number;
}> = ({ activeDevice, viewportLabel, accent, isLight, language, opacity = 1 }) => {
  const labels: Record<PresentationLanguage, Record<DeviceKind, string>> = {
    en: { desktop: 'Desktop', laptop: 'Laptop', tablet: 'Tablet', smartphone: 'Mobile' },
    fr: { desktop: 'Bureau', laptop: 'Portable', tablet: 'Tablette', smartphone: 'Mobile' },
    ar: { desktop: 'سطح المكتب', laptop: 'محمول', tablet: 'لوحي', smartphone: 'جوال' },
  };
  const order: DeviceKind[] = ['desktop', 'laptop', 'tablet', 'smartphone'];
  const activeIdx = order.indexOf(activeDevice);

  return (
    <div
      dir={language === 'ar' ? 'rtl' : 'ltr'}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        padding: '7px 14px',
        borderRadius: 999,
        border: `1px solid ${isLight ? 'rgba(15,23,42,0.12)' : 'rgba(255,255,255,0.12)'}`,
        backgroundColor: isLight ? 'rgba(255,255,255,0.78)' : 'rgba(10,12,18,0.72)',
        opacity,
      }}
    >
      {order.map((dev, idx) => {
        const isCurrent = dev === activeDevice;
        const isDone = idx < activeIdx;
        return (
          <div
            key={dev}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontFamily: '"JetBrains Mono", ui-monospace, monospace',
              fontSize: 11,
              letterSpacing: '0.06em',
              textTransform: language === 'ar' ? 'none' : 'uppercase',
              color: isCurrent
                ? isLight
                  ? '#0F172A'
                  : '#FFFFFF'
                : isDone
                  ? accent
                  : isLight
                    ? 'rgba(15,23,42,0.42)'
                    : 'rgba(255,255,255,0.38)',
              fontWeight: isCurrent ? 700 : 500,
            }}
          >
            <span
              style={{
                width: isCurrent ? 18 : 6,
                height: 6,
                borderRadius: 999,
                backgroundColor: isCurrent || isDone ? accent : isLight ? '#CBD5E1' : '#3F3F46',
              }}
            />
            <span>{labels[language][dev]}</span>
          </div>
        );
      })}
      <span
        style={{
          height: 12,
          width: 1,
          backgroundColor: isLight ? 'rgba(15,23,42,0.15)' : 'rgba(255,255,255,0.16)',
        }}
      />
      <span
        style={{
          fontFamily: '"JetBrains Mono", ui-monospace, monospace',
          fontSize: 11,
          color: accent,
          fontWeight: 600,
        }}
      >
        {viewportLabel}
      </span>
    </div>
  );
};

/**
 * AnimatedSectionDescription:
 * Synchronized cross-fading editorial caption showing real detected section title,
 * concise authentic description, numbered indicator, and responsive viewport label.
 */
export const AnimatedSectionDescription: React.FC<{
  indexNumber: number;
  totalCount: number;
  title: string;
  description: string;
  viewportTag: string;
  accent: string;
  isLight: boolean;
  isRtl: boolean;
  fontFamily: string;
  opacity?: number;
}> = ({
  indexNumber,
  totalCount,
  title,
  description,
  viewportTag,
  accent,
  isLight,
  isRtl,
  fontFamily,
  opacity = 1,
}) => {
  const { width } = useVideoConfig();
  const clampedOpacity = clamp01(opacity);
  if (clampedOpacity <= 0.01) return null;

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 18,
        width: '100%',
        opacity: clampedOpacity,
        transform: `translate3d(0, ${interpolate(clampedOpacity, [0, 1], [8, 0]).toFixed(1)}px, 0)`,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
        <span
          style={{
            fontFamily: '"JetBrains Mono", ui-monospace, monospace',
            fontSize: Math.max(11, Math.round(width * 0.0095)),
            fontWeight: 700,
            color: accent,
            letterSpacing: '0.14em',
            flexShrink: 0,
          }}
        >
          {String(indexNumber).padStart(2, '0')} / {String(totalCount).padStart(2, '0')}
        </span>
        <div
          style={{
            width: 22,
            height: 1.5,
            backgroundColor: accent,
            opacity: 0.75,
            flexShrink: 0,
          }}
        />
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              fontFamily,
              fontSize: Math.max(15, Math.round(width * 0.014)),
              fontWeight: 700,
              color: isLight ? '#0F172A' : '#F8FAFC',
              letterSpacing: isRtl ? '0' : '-0.02em',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {title}
          </div>
          {description && (
            <div
              style={{
                fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
                fontSize: Math.max(11, Math.round(width * 0.0095)),
                color: isLight ? '#475569' : '#A1A1AA',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                marginTop: 2,
              }}
            >
              {description}
            </div>
          )}
        </div>
      </div>

      <span
        style={{
          fontFamily: '"JetBrains Mono", ui-monospace, monospace',
          fontSize: Math.max(10, Math.round(width * 0.0085)),
          color: isLight ? '#475569' : '#94A3B8',
          letterSpacing: '0.1em',
          textTransform: 'uppercase',
          flexShrink: 0,
        }}
      >
        {viewportTag}
      </span>
    </div>
  );
};
