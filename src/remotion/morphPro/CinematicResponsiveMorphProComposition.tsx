import React, { useMemo } from 'react';
import { AbsoluteFill, Audio, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import type { DeviceKind } from '../../types/mockup';
import {
  DEFAULT_MORPH_PRO_CONFIG,
  type MorphProConfig,
  type PresentationLanguage,
  type WebsiteAnalysis,
} from '../../types/video';
import type { RemotionScreenshotSource, RemotionWebsiteInputProps } from '../types';
import { SegmentedScreenshotView } from '../SegmentedScreenshotView';
import {
  buildSectionScrollCurve,
  clamp01,
  computeMorphProTimeline,
  easeInOutCubic,
  easeOutCubic,
  easeOutExpo,
  evaluateMonotoneSpline,
  lerp,
} from './math';
import {
  AnimatedPhotoPanels,
  AnimatedSectionDescription,
  BrandGradientBackdrop,
  DeviceProgressRail,
  MaskedTypography,
  OversizedGradientWordmark,
  resolveMorphFontFamily,
} from './MorphPrimitives';
import {
  DesktopMonitorMockup,
  LaptopMockup,
  MorphingDeviceFrame,
  SmartphoneMockup,
  TabletMockup,
  type DeviceGeometrySpec,
} from './DeviceMockups';

interface ResolvedSectionDescriptor {
  title: string;
  description: string;
  scrollAnchor: number; // 0..1
}

function getLocalizedStaticLabels(language: PresentationLanguage) {
  if (language === 'fr') {
    return {
      eyebrow: 'PRÉSENTATION DU SITE',
      desktopHero: 'Vue Principale Bureau',
      desktopScroll: 'Architecture & Contenu',
      laptopLabel: 'Expérience Ordinateur Portable',
      tabletWord: 'TABLETTE',
      mobileWord: 'MOBILE',
      tabletDesc: 'Mise en page responsive calibrée pour tablette',
      mobileDesc: 'Navigation fluide optimisée pour smartphone',
      finaleFallback: 'Conçu pour une clarté remarquable sur chaque écran.',
    };
  }
  if (language === 'ar') {
    return {
      eyebrow: 'عرض الموقع الإلكتروني',
      desktopHero: 'الواجهة الرئيسية لسطح المكتب',
      desktopScroll: 'هيكلة الصفحة والمحتوى',
      laptopLabel: 'تجربة الحاسوب المحمول',
      tabletWord: 'TABLET',
      mobileWord: 'MOBILE',
      tabletDesc: 'تصميم متجاوب متوازن للشاشات اللوحية',
      mobileDesc: 'تجربة تصفح سلسة وواضحة على الجوال',
      finaleFallback: 'مصمم بدقة ووضوح استثنائي على جميع الشاشات.',
    };
  }
  return {
    eyebrow: 'WEBSITE PRESENTATION',
    desktopHero: 'Homepage Architecture',
    desktopScroll: 'Page Flow & Sections',
    laptopLabel: 'Laptop Viewport Experience',
    tabletWord: 'TABLET',
    mobileWord: 'MOBILE',
    tabletDesc: 'Responsive tablet grid maintaining layout hierarchy',
    mobileDesc: 'Fluid mobile layout engineered for readability',
    finaleFallback: 'Crafted for clarity and precision across every viewport.',
  };
}

function resolveBrandColors(
  analysis: WebsiteAnalysis | null,
  config: MorphProConfig
): { accent: string; secondary: string } {
  if (!config.useAutoBrandColors && /^#[0-9a-f]{6}$/i.test(config.customAccentColor)) {
    return {
      accent: config.customAccentColor,
      secondary: analysis?.brandColors?.secondary || '#6366F1',
    };
  }
  const candidates = [
    analysis?.brandColors?.accent,
    analysis?.brandColors?.primary,
    analysis?.brandColors?.swatches?.[0],
  ];
  let accent = '#38BDF8';
  for (const hex of candidates) {
    if (typeof hex === 'string' && /^#[0-9a-f]{6}$/i.test(hex.trim())) {
      const clean = hex.trim();
      const r = parseInt(clean.slice(1, 3), 16);
      const g = parseInt(clean.slice(3, 5), 16);
      const b = parseInt(clean.slice(5, 7), 16);
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (config.backdropMode !== 'light-studio' && luma < 45) continue;
      if (config.backdropMode === 'light-studio' && luma > 220) continue;
      accent = clean;
      break;
    }
  }
  const secondary =
    (analysis?.brandColors?.secondary &&
    /^#[0-9a-f]{6}$/i.test(analysis.brandColors.secondary)
      ? analysis.brandColors.secondary
      : analysis?.brandColors?.swatches?.[1]) || '#6366F1';

  return { accent, secondary };
}

function extractRealSections(
  analysis: WebsiteAnalysis | null,
  brandName: string,
  language: PresentationLanguage
): ResolvedSectionDescriptor[] {
  const labels = getLocalizedStaticLabels(language);
  const detected = (analysis?.sections || [])
    .filter((s) => s.title && s.title.trim().length > 0)
    .slice(0, 5);

  if (detected.length >= 2) {
    return detected.map((s, idx) => ({
      title: s.title.trim(),
      description:
        s.summary && s.summary.trim().length > 3
          ? s.summary.trim().slice(0, 96)
          : `${brandName} · ${s.kind}`,
      scrollAnchor:
        typeof s.yPct === 'number' && Number.isFinite(s.yPct)
          ? clamp01(s.yPct)
          : idx / Math.max(1, detected.length - 1),
    }));
  }

  return [
    {
      title: analysis?.typography?.heroHeadline || brandName,
      description: analysis?.tagline || labels.desktopHero,
      scrollAnchor: 0.02,
    },
    {
      title: analysis?.navLinks?.[0] || labels.desktopScroll,
      description: analysis?.typography?.heroSubheadline || labels.desktopScroll,
      scrollAnchor: 0.42,
    },
    {
      title: analysis?.navLinks?.[1] || labels.laptopLabel,
      description: analysis?.domain || brandName,
      scrollAnchor: 0.82,
    },
  ];
}

/**
 * Scene 01 — CinematicBrandIntro (0.0s – 4.4s)
 * Left: Eyebrow + Character-masked brand name + animated accent line + real tagline.
 * Right: Three vertical rounded photo panels from real screenshots with parallax & zoom.
 * Exit: Text glides left while photo panels glide upward.
 */
export const CinematicBrandIntro: React.FC<{
  brandName: string;
  tagline: string;
  domain: string;
  eyebrow: string;
  accent: string;
  isLight: boolean;
  isRtl: boolean;
  fontFamily: string;
  primaryShot?: RemotionScreenshotSource;
  secondaryShot?: RemotionScreenshotSource;
  mobileShot?: RemotionScreenshotSource;
  localSec: number;
  durationSec: number;
  parallaxIntensity: number;
  panelStyle: 'three-crops' | 'hero-focus';
}> = ({
  brandName,
  tagline,
  domain,
  eyebrow,
  accent,
  isLight,
  isRtl,
  fontFamily,
  primaryShot,
  secondaryShot,
  mobileShot,
  localSec,
  durationSec,
  parallaxIntensity,
  panelStyle,
}) => {
  const { width, height } = useVideoConfig();
  const isVertical = height > width;
  const progress = clamp01(localSec / Math.max(0.5, durationSec));

  // Coordinated exit in the final 0.75s: text left, photo panels upward
  const exitStart = Math.max(0.5, durationSec - 0.75);
  const exitProgress = clamp01((localSec - exitStart) / Math.max(0.2, durationSec - exitStart));
  const exitEase = easeInOutCubic(exitProgress);

  const eyebrowP = easeOutExpo(clamp01(localSec / 0.75));
  const titleP = clamp01((localSec - 0.15) / 1.35);
  const lineP = easeOutExpo(clamp01((localSec - 0.65) / 0.9));
  const taglineP = easeOutCubic(clamp01((localSec - 0.95) / 0.85));

  const textExitX = (isRtl ? 1 : -1) * exitEase * Math.round(width * 0.14);
  const textOpacity = clamp01(1 - exitEase * 1.25);

  const padX = Math.round(width * 0.068);
  const padY = Math.round(height * 0.09);
  const panelsW = isVertical ? Math.round(width * 0.86) : Math.round(width * 0.44);
  const panelsH = isVertical ? Math.round(height * 0.4) : Math.round(height * 0.74);

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      style={{
        position: 'absolute',
        inset: 0,
        padding: `${padY}px ${padX}px`,
        display: 'flex',
        flexDirection: isVertical ? 'column' : 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: isVertical ? 32 : 44,
        zIndex: 5,
      }}
    >
      {/* Left Editorial Brand Identity Block */}
      <div
        style={{
          flex: 1,
          minWidth: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: Math.max(14, Math.round(height * 0.02)),
          transform: `translate3d(${textExitX.toFixed(1)}px, 0, 0)`,
          opacity: textOpacity,
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 10,
            fontFamily: '"JetBrains Mono", ui-monospace, monospace',
            fontSize: Math.max(11, Math.round(width * 0.0095)),
            letterSpacing: isRtl ? '0.02em' : '0.24em',
            textTransform: isRtl ? 'none' : 'uppercase',
            color: accent,
            opacity: eyebrowP,
            transform: `translate3d(0, ${((1 - eyebrowP) * 14).toFixed(1)}px, 0)`,
          }}
        >
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              backgroundColor: accent,
              boxShadow: `0 0 12px ${accent}`,
            }}
          />
          <span>{eyebrow}</span>
        </div>

        <MaskedTypography
          text={brandName}
          progress={titleP}
          fontSize={isVertical ? Math.round(width * 0.095) : Math.round(width * 0.052)}
          fontFamily={fontFamily}
          color={isLight ? '#0F172A' : '#F8FAFC'}
          isRtl={isRtl}
          mode="chars"
          fontWeight={800}
        />

        {/* Animated Brand Accent Line */}
        <div
          style={{
            width: Math.round(Math.min(width * 0.16, 180) * lineP),
            height: 3,
            borderRadius: 999,
            background: `linear-gradient(90deg, ${accent} 0%, transparent 100%)`,
            opacity: lineP,
          }}
        />

        {/* Authentic Website Tagline */}
        {tagline && (
          <p
            style={{
              margin: 0,
              maxWidth: isVertical ? '100%' : '88%',
              fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
              fontSize: isVertical ? Math.round(width * 0.032) : Math.round(width * 0.0155),
              lineHeight: 1.55,
              color: isLight ? '#475569' : '#B4B9C6',
              opacity: taglineP,
              transform: `translate3d(0, ${((1 - taglineP) * 18).toFixed(1)}px, 0)`,
            }}
          >
            {tagline}
          </p>
        )}

        <div
          style={{
            fontFamily: '"JetBrains Mono", ui-monospace, monospace',
            fontSize: Math.max(11, Math.round(width * 0.009)),
            color: isLight ? '#64748B' : '#71717A',
            letterSpacing: '0.08em',
            opacity: taglineP * 0.85,
          }}
        >
          {domain}
        </div>
      </div>

      {/* Right: Three Vertical Rounded Real Website Photo Panels */}
      <AnimatedPhotoPanels
        primaryShot={primaryShot}
        secondaryShot={secondaryShot}
        mobileShot={mobileShot}
        accent={accent}
        isLight={isLight}
        progress={progress}
        exitProgress={exitProgress}
        parallaxIntensity={parallaxIntensity}
        widthPx={panelsW}
        heightPx={panelsH}
        panelStyle={panelStyle}
        fallbackLabel={domain || brandName}
      />
    </div>
  );
};

/**
 * WebsiteConstructionReveal:
 * Progressive website construction inside the floating desktop browser:
 * - Reveals the actual hero section from the center outward
 * - Progressively reveals lower real website strips & staggered 3-column blocks (easeOutCubic)
 * - Cleanly locks into full-resolution live scrolling once construction completes (~2.2s)
 */
export const WebsiteConstructionReveal: React.FC<{
  source?: RemotionScreenshotSource;
  width: number;
  height: number;
  constructionProgress: number; // 0..1 (1 = fully assembled)
  scrollProgress: number;
  accent: string;
  fallbackLabel: string;
}> = ({
  source,
  width,
  height,
  constructionProgress,
  scrollProgress,
  accent,
  fallbackLabel,
}) => {
  const p = clamp01(constructionProgress);

  // Once construction finishes, render the single direct SegmentedScreenshotView for peak performance
  if (p >= 0.995) {
    return (
      <SegmentedScreenshotView
        source={source}
        width={width}
        height={height}
        scrollProgress={scrollProgress}
        fallbackLabel={fallbackLabel}
      />
    );
  }

  // Band geometry: Header (0..14%), Hero center-outward (14..58%), Staggered 3-col content (58..100%)
  const navH = Math.round(height * 0.14);
  const heroTop = navH;
  const heroH = Math.round(height * 0.44);
  const colTop = navH + heroH;
  const colH = Math.max(20, height - colTop);

  const navP = easeOutCubic(clamp01(p / 0.34));
  const heroP = easeOutExpo(clamp01((p - 0.12) / 0.48));
  const heroClipInsetX = ((1 - heroP) * 50).toFixed(2);
  const colW = width / 3;

  return (
    <div style={{ position: 'relative', width, height, overflow: 'hidden', backgroundColor: '#0A0B0F' }}>
      {/* Subtle architectural construction grid underneath while assembling */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: `linear-gradient(to right, ${accent}18 1px, transparent 1px), linear-gradient(to bottom, ${accent}18 1px, transparent 1px)`,
          backgroundSize: '42px 42px',
          opacity: 1 - p,
        }}
      />

      {/* 1) Header strip dropping cleanly into place */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width,
          height: navH,
          overflow: 'hidden',
          opacity: navP,
          transform: `translate3d(0, ${((1 - navP) * -18).toFixed(1)}px, 0)`,
        }}
      >
        <SegmentedScreenshotView
          source={source}
          width={width}
          height={height}
          scrollProgress={scrollProgress}
          fallbackLabel={fallbackLabel}
        />
      </div>

      {/* 2) Real Hero section expanding from the center outward */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: heroTop,
          width,
          height: heroH,
          overflow: 'hidden',
          clipPath: `inset(0 ${heroClipInsetX}% 0 ${heroClipInsetX}%)`,
          opacity: clamp01(heroP * 1.4),
          transform: `scale(${lerp(0.97, 1, heroP).toFixed(4)})`,
        }}
      >
        <div style={{ position: 'absolute', left: 0, top: -heroTop, width, height }}>
          <SegmentedScreenshotView
            source={source}
            width={width}
            height={height}
            scrollProgress={scrollProgress}
            fallbackLabel={fallbackLabel}
          />
        </div>
      </div>

      {/* 3) Staggered 3-column progressive reveal of lower website sections */}
      {[0, 1, 2].map((colIdx) => {
        const colDelay = 0.34 + colIdx * 0.14;
        const colP = easeOutCubic(clamp01((p - colDelay) / 0.38));
        const leftPx = Math.round(colIdx * colW);
        const wPx = colIdx === 2 ? width - leftPx : Math.ceil(colW) + 1;

        return (
          <div
            key={colIdx}
            style={{
              position: 'absolute',
              left: leftPx,
              top: colTop,
              width: wPx,
              height: colH,
              overflow: 'hidden',
              opacity: colP,
              transform: `translate3d(0, ${((1 - colP) * 28).toFixed(1)}px, 0)`,
              clipPath: `inset(${((1 - colP) * 100).toFixed(1)}% 0 0 0)`,
            }}
          >
            <div style={{ position: 'absolute', left: -leftPx, top: -colTop, width, height }}>
              <SegmentedScreenshotView
                source={source}
                width={width}
                height={height}
                scrollProgress={scrollProgress}
                fallbackLabel={fallbackLabel}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};

/**
 * SmoothWebsiteScroll:
 * Pure wrapper rendering a real website capture driven by a precomputed Fritsch–Carlson
 * monotone cubic spline scroll progress value.
 */
export const SmoothWebsiteScroll: React.FC<{
  source?: RemotionScreenshotSource;
  width: number;
  height: number;
  scrollProgress: number;
  fallbackLabel: string;
}> = ({ source, width, height, scrollProgress, fallbackLabel }) => (
  <SegmentedScreenshotView
    source={source}
    width={width}
    height={height}
    scrollProgress={scrollProgress}
    fallbackLabel={fallbackLabel}
  />
);

/**
 * ResponsiveDeviceMorph (Scenes 02 → 03 → 04 → 05 unified stage):
 * Performs physical geometry interpolation across Desktop Browser → Laptop → Tablet → Mobile,
 * glowing scan-line screenshot wipes (zero ghosting), oversized gradient "TABLET"/"MOBILE"
 * typography, Fritsch–Carlson monotone scrolling with pauses, DeviceProgressRail, and
 * synchronized AnimatedSectionDescription.
 */
export const ResponsiveDeviceMorph: React.FC<{
  tSec: number;
  schedule: ReturnType<typeof computeMorphProTimeline>;
  screenshots: RemotionWebsiteInputProps['screenshots'];
  sections: ResolvedSectionDescriptor[];
  domain: string;
  accent: string;
  scanLineColor: string;
  isLight: boolean;
  language: PresentationLanguage;
  fontFamily: string;
  config: MorphProConfig;
}> = ({
  tSec,
  schedule,
  screenshots,
  sections,
  domain,
  accent,
  scanLineColor,
  isLight,
  language,
  fontFamily,
  config,
}) => {
  const { width, height } = useVideoConfig();
  const isVertical = height > width;
  const isRtl = language === 'ar';
  const labels = getLocalizedStaticLabels(language);

  const sDesktop = schedule.scenes.desktop;
  const sLaptop = schedule.scenes.laptop;
  const sTablet = schedule.scenes.tablet;
  const sMobile = schedule.scenes.mobile;
  const sFinale = schedule.scenes.finale;

  // Device geometry specs tuned to canvas dimensions (preserving realistic aspect ratios)
  const geoms = useMemo<Record<DeviceKind, DeviceGeometrySpec>>(() => {
    if (isVertical) {
      return {
        desktop: { width: Math.round(width * 0.9), height: Math.round(height * 0.38), borderRadius: 14, bezelPx: 0, chromeHeight: 30, deckFactor: 0, notchFactor: 0, cameraDotFactor: 0 },
        laptop: { width: Math.round(width * 0.84), height: Math.round(height * 0.34), borderRadius: 12, bezelPx: 8, chromeHeight: 0, deckFactor: 1, notchFactor: 0, cameraDotFactor: 1 },
        tablet: { width: Math.round(width * 0.68), height: Math.round(height * 0.5), borderRadius: 24, bezelPx: 12, chromeHeight: 0, deckFactor: 0, notchFactor: 0, cameraDotFactor: 1 },
        smartphone: { width: Math.round(width * 0.56), height: Math.round(height * 0.62), borderRadius: 40, bezelPx: 9, chromeHeight: 0, deckFactor: 0, notchFactor: 1, cameraDotFactor: 0 },
      };
    }
    return {
      desktop: { width: Math.round(width * 0.72), height: Math.round(height * 0.69), borderRadius: 16, bezelPx: 0, chromeHeight: 36, deckFactor: 0, notchFactor: 0, cameraDotFactor: 0 },
      laptop: { width: Math.round(width * 0.61), height: Math.round(height * 0.6), borderRadius: 14, bezelPx: 10, chromeHeight: 0, deckFactor: 1, notchFactor: 0, cameraDotFactor: 1 },
      tablet: { width: Math.round(width * 0.44), height: Math.round(height * 0.68), borderRadius: 26, bezelPx: 13, chromeHeight: 0, deckFactor: 0, notchFactor: 0, cameraDotFactor: 1 },
      smartphone: { width: Math.round(width * 0.215), height: Math.round(height * 0.74), borderRadius: 42, bezelPx: 9, chromeHeight: 0, deckFactor: 0, notchFactor: 1, cameraDotFactor: 0 },
    };
  }, [width, height, isVertical]);

  // Precomputed Fritsch–Carlson monotone cubic splines for each device stage
  const scrollSplines = useMemo(() => {
    const pauseW = config.sectionPauseWeight;
    return {
      desktop: buildSectionScrollCurve({
        startPct: 0.0,
        endPct: Math.min(0.95, 0.78 * config.scrollSpeed),
        pauseStops: [0.28, 0.62],
        pauseWeight: pauseW,
      }),
      laptop: buildSectionScrollCurve({
        startPct: 0.14,
        endPct: Math.min(0.96, 0.72 * config.scrollSpeed),
        pauseStops: [0.48],
        pauseWeight: pauseW * 0.8,
      }),
      tablet: buildSectionScrollCurve({
        startPct: 0.04,
        endPct: Math.min(0.96, 0.76 * config.scrollSpeed),
        pauseStops: [0.45],
        pauseWeight: pauseW * 0.85,
      }),
      mobile: buildSectionScrollCurve({
        startPct: 0.0,
        endPct: Math.min(0.98, 0.92 * config.scrollSpeed),
        pauseStops: [0.24, 0.54, 0.82],
        pauseWeight: pauseW,
      }),
    };
  }, [config.sectionPauseWeight, config.scrollSpeed]);

  // Authentic screenshot selection (NEVER stretches desktop into smartphone!)
  const desktopShot = screenshots.desktop || screenshots.laptop;
  const laptopShot = screenshots.laptop || screenshots.desktop;
  const tabletShot = screenshots.tablet || screenshots.laptop || screenshots.desktop;
  const mobileShot = screenshots.smartphone;

  // Stage entrance (Scene 02 rising with easeOutExpo) & exit into Finale (Scene 06 overlap)
  const enterDuration = Math.min(1.35, sDesktop.durationSec * 0.25);
  const enterP = easeOutExpo(clamp01((tSec - sDesktop.startSec) / Math.max(0.25, enterDuration)));
  const finaleExitDuration = Math.max(0.4, sMobile.endSec - sFinale.startSec + 0.35);
  const exitP = easeInOutCubic(
    clamp01((tSec - (sFinale.startSec - 0.1)) / Math.max(0.25, finaleExitDuration))
  );

  // Morph transition window duration scaled by deviceMorphSpeed
  const morphDur = 1.25 / Math.max(0.6, Math.min(1.6, config.deviceMorphSpeed));
  const scanDur = 0.85 / Math.max(0.6, Math.min(1.6, config.deviceMorphSpeed));

  // Determine current active device phase and morph interpolation state
  let fromDevice: DeviceKind = 'desktop';
  let toDevice: DeviceKind = 'desktop';
  let morphT = 0;
  let scanT = 1;
  let activeDevice: DeviceKind = 'desktop';

  // Compute monotone spline scroll values for each stage
  const desktopConstructionDur = Math.min(2.3, sDesktop.durationSec * 0.28);
  const desktopConstructionP = clamp01(
    (tSec - (sDesktop.startSec + 0.35)) / Math.max(0.4, desktopConstructionDur)
  );
  const desktopScrollT = clamp01(
    (tSec - (sDesktop.startSec + desktopConstructionDur * 0.72)) /
      Math.max(0.5, sDesktop.durationSec - desktopConstructionDur * 0.72)
  );
  const desktopScroll = evaluateMonotoneSpline(scrollSplines.desktop, desktopScrollT);

  const laptopScrollT = clamp01((tSec - (sLaptop.startSec + morphDur * 0.45)) / Math.max(0.5, sLaptop.durationSec - morphDur * 0.45));
  const laptopScroll = evaluateMonotoneSpline(scrollSplines.laptop, laptopScrollT);

  const tabletScrollT = clamp01((tSec - (sTablet.startSec + morphDur * 0.45)) / Math.max(0.5, sTablet.durationSec - morphDur * 0.45));
  const tabletScroll = evaluateMonotoneSpline(scrollSplines.tablet, tabletScrollT);

  const mobileScrollT = clamp01((tSec - (sMobile.startSec + morphDur * 0.45)) / Math.max(0.5, sMobile.durationSec - morphDur * 0.45));
  const mobileScroll = evaluateMonotoneSpline(scrollSplines.mobile, mobileScrollT);

  let currentScroll = desktopScroll;
  let outgoingShot: RemotionScreenshotSource | undefined = desktopShot;
  let incomingShot: RemotionScreenshotSource | undefined = desktopShot;
  let outgoingScroll = desktopScroll;
  let incomingScroll = desktopScroll;
  let showConstruction = false;

  if (tSec < sLaptop.startSec) {
    // Scene 02: Desktop Website Construction + Smooth Scroll
    activeDevice = 'desktop';
    fromDevice = 'desktop';
    toDevice = 'desktop';
    morphT = 0;
    scanT = 1;
    showConstruction = true;
    incomingShot = desktopShot;
    incomingScroll = desktopScroll;
    currentScroll = desktopScroll;
  } else if (tSec < sTablet.startSec) {
    // Scene 03: Desktop → Laptop Transformation
    activeDevice = 'laptop';
    fromDevice = 'desktop';
    toDevice = 'laptop';
    const local = tSec - sLaptop.startSec;
    morphT = easeInOutCubic(clamp01(local / morphDur));
    scanT = easeInOutCubic(clamp01((local - morphDur * 0.2) / scanDur));
    outgoingShot = desktopShot;
    incomingShot = laptopShot;
    outgoingScroll = desktopScroll;
    incomingScroll = laptopScroll;
    currentScroll = laptopScroll;
  } else if (tSec < sMobile.startSec) {
    // Scene 04: Laptop → Tablet Transformation
    activeDevice = 'tablet';
    fromDevice = 'laptop';
    toDevice = 'tablet';
    const local = tSec - sTablet.startSec;
    morphT = easeInOutCubic(clamp01(local / morphDur));
    scanT = easeInOutCubic(clamp01((local - morphDur * 0.2) / scanDur));
    outgoingShot = laptopShot;
    incomingShot = tabletShot;
    outgoingScroll = laptopScroll;
    incomingScroll = tabletScroll;
    currentScroll = tabletScroll;
  } else {
    // Scene 05: Tablet → Mobile Transformation
    activeDevice = 'smartphone';
    fromDevice = 'tablet';
    toDevice = 'smartphone';
    const local = tSec - sMobile.startSec;
    morphT = easeInOutCubic(clamp01(local / morphDur));
    scanT = easeInOutCubic(clamp01((local - morphDur * 0.2) / scanDur));
    outgoingShot = tabletShot;
    incomingShot = mobileShot;
    outgoingScroll = tabletScroll;
    incomingScroll = mobileScroll;
    currentScroll = mobileScroll;
  }

  const fromGeom = geoms[fromDevice];
  const toGeom = geoms[toDevice];
  const curW = Math.round(lerp(fromGeom.width, toGeom.width, morphT));
  const curH = Math.round(lerp(fromGeom.height, toGeom.height, morphT));
  const curBezel = Math.round(lerp(fromGeom.bezelPx, toGeom.bezelPx, morphT));
  const curChrome = Math.round(lerp(fromGeom.chromeHeight, toGeom.chromeHeight, morphT));
  const innerW = Math.max(60, curW - curBezel * 2);
  const innerH = Math.max(60, curH - curBezel * 2 - curChrome);

  // Subtle floating camera orbit & perspective tilt
  const camMul = config.cameraMovement * config.motionIntensity;
  const floatY = Math.sin(tSec * 1.15) * 6 * camMul;
  const rotY = Math.sin(tSec * 0.55) * 3.8 * camMul;
  const rotX = (1 - enterP) * 14 + Math.cos(tSec * 0.45) * 1.8 * camMul;
  const entranceY = (1 - enterP) * Math.round(height * 0.26);
  const exitY = -exitP * Math.round(height * 0.16);
  const stageScale = lerp(0.92, 1.0, enterP) * lerp(1.0, 0.88, exitP);

  // Active viewport width string (authentic from captured metadata)
  const activeShot =
    activeDevice === 'desktop'
      ? desktopShot
      : activeDevice === 'laptop'
        ? laptopShot
        : activeDevice === 'tablet'
          ? tabletShot
          : mobileShot;
  const fallbackWidthPx =
    activeDevice === 'desktop'
      ? 1920
      : activeDevice === 'laptop'
        ? 1440
        : activeDevice === 'tablet'
          ? 768
          : 390;
  const viewportWidthPx = activeShot?.viewport?.width || fallbackWidthPx;
  const viewportTag = `${viewportWidthPx}px · ${activeDevice.toUpperCase()}`;

  // Determine synchronized section caption from current scroll position
  const activeSectionIdx = useMemo(() => {
    if (sections.length <= 1) return 0;
    let best = 0;
    for (let i = 0; i < sections.length; i++) {
      if (currentScroll >= sections[i].scrollAnchor - 0.08) {
        best = i;
      }
    }
    return best;
  }, [sections, currentScroll]);

  const activeSection = sections[activeSectionIdx] || {
    title: domain,
    description: labels.desktopScroll,
    scrollAnchor: 0,
  };
  const captionTitle =
    activeDevice === 'tablet'
      ? `${labels.tabletWord} · ${activeSection.title}`
      : activeDevice === 'smartphone'
        ? `${labels.mobileWord} · ${activeSection.title}`
        : activeSection.title;
  const captionDesc =
    activeDevice === 'tablet'
      ? labels.tabletDesc
      : activeDevice === 'smartphone'
        ? labels.mobileDesc
        : activeSection.description;

  // Oversized gradient wordmark timing for Scene 04 ("TABLET") and Scene 05 ("MOBILE")
  const tabletWordEnter = clamp01((tSec - (sTablet.startSec + 0.15)) / 0.85);
  const tabletWordExit = clamp01((tSec - (sMobile.startSec - 0.45)) / 0.55);
  const mobileWordEnter = clamp01((tSec - (sMobile.startSec + 0.15)) / 0.85);
  const mobileWordExit = exitP;

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: `${Math.round(height * 0.045)}px ${Math.round(width * 0.055)}px`,
        opacity: clamp01(enterP * 1.4) * clamp01(1 - exitP * 1.2),
        zIndex: 4,
      }}
    >
      {/* Oversized Animated Gradient Background Typography ("TABLET" / "MOBILE") */}
      {tSec >= sTablet.startSec && tSec < sMobile.startSec + 0.4 && (
        <OversizedGradientWordmark
          label={labels.tabletWord}
          viewportWidthLabel={`${tabletShot?.viewport?.width || 768}PX RESPONSIVE VIEWPORT`}
          accent={accent}
          isLight={isLight}
          enterProgress={tabletWordEnter}
          exitProgress={tabletWordExit}
          driftX={Math.sin(tSec * 0.7) * 18}
        />
      )}
      {tSec >= sMobile.startSec && (
        <OversizedGradientWordmark
          label={labels.mobileWord}
          viewportWidthLabel={`${mobileShot?.viewport?.width || 390}PX MOBILE VIEWPORT`}
          accent={accent}
          isLight={isLight}
          enterProgress={mobileWordEnter}
          exitProgress={mobileWordExit}
          driftX={Math.cos(tSec * 0.7) * 18}
        />
      )}

      {/* Top Row: Synchronized Animated Section Description */}
      <div style={{ width: '100%', maxWidth: Math.round(width * 0.88), zIndex: 6, minHeight: 42 }}>
        {config.showSectionDescriptions && (
          <AnimatedSectionDescription
            indexNumber={activeSectionIdx + 1}
            totalCount={Math.max(1, sections.length)}
            title={captionTitle}
            description={captionDesc}
            viewportTag={viewportTag}
            accent={accent}
            isLight={isLight}
            isRtl={isRtl}
            fontFamily={fontFamily}
            opacity={enterP * (1 - exitP)}
          />
        )}
      </div>

      {/* Center Stage: Morphing Physical Device with 3D Perspective */}
      <div
        style={{
          flex: 1,
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          perspective: 1800,
          zIndex: 5,
        }}
      >
        <div
          style={{
            transform: `translate3d(0, ${(entranceY + exitY + floatY).toFixed(1)}px, 0) scale(${stageScale.toFixed(4)}) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`,
            transformStyle: 'preserve-3d',
          }}
        >
          <MorphingDeviceFrame
            fromGeom={fromGeom}
            toGeom={toGeom}
            morphT={morphT}
            scanT={scanT}
            scanLineColor={scanLineColor}
            domain={domain}
            isLight={isLight}
            outgoingContent={
              <SmoothWebsiteScroll
                source={outgoingShot}
                width={innerW}
                height={innerH}
                scrollProgress={outgoingScroll}
                fallbackLabel={domain}
              />
            }
            incomingContent={
              showConstruction ? (
                <WebsiteConstructionReveal
                  source={incomingShot}
                  width={innerW}
                  height={innerH}
                  constructionProgress={desktopConstructionP}
                  scrollProgress={incomingScroll}
                  accent={accent}
                  fallbackLabel={domain}
                />
              ) : (
                <SmoothWebsiteScroll
                  source={incomingShot}
                  width={innerW}
                  height={innerH}
                  scrollProgress={incomingScroll}
                  fallbackLabel={
                    activeDevice === 'smartphone' && !mobileShot
                      ? 'Mobile capture not uploaded'
                      : domain
                  }
                />
              )
            }
          />
        </div>
      </div>

      {/* Bottom Row: Device Navigation Progress Rail */}
      <div style={{ zIndex: 6 }}>
        <DeviceProgressRail
          activeDevice={activeDevice}
          viewportLabel={`${viewportWidthPx}px`}
          accent={accent}
          isLight={isLight}
          language={language}
          opacity={enterP * (1 - exitP)}
        />
      </div>
    </div>
  );
};

/**
 * Scene 06 — CinematicMultiDeviceFinale (33.5s – 45.1s)
 * Left: Actual brand name, animated accent line, real website tagline, supporting description.
 * Right: Desktop Monitor (back), Laptop (foreground left), Tablet (mid-right), Smartphone (front)
 * entering staggered from lower-right with perspective rotation, harmonic float, slow dolly,
 * subtle scale drift, and smooth fade to black over the final 1.2 seconds.
 */
export const CinematicMultiDeviceFinale: React.FC<{
  brandName: string;
  tagline: string;
  supportingText: string;
  domain: string;
  accent: string;
  isLight: boolean;
  isRtl: boolean;
  fontFamily: string;
  screenshots: RemotionWebsiteInputProps['screenshots'];
  enabledDevices: DeviceKind[];
  localSec: number;
  durationSec: number;
  motionIntensity: number;
  cameraMovement: number;
}> = ({
  brandName,
  tagline,
  supportingText,
  domain,
  accent,
  isLight,
  isRtl,
  fontFamily,
  screenshots,
  enabledDevices,
  localSec,
  durationSec,
  motionIntensity,
  cameraMovement,
}) => {
  const { width, height } = useVideoConfig();
  const isVertical = height > width;
  const progress = clamp01(localSec / Math.max(1, durationSec));

  const titleP = clamp01((localSec - 0.2) / 1.3);
  const lineP = easeOutExpo(clamp01((localSec - 0.7) / 0.9));
  const bodyP = easeOutCubic(clamp01((localSec - 1.0) / 1.0));

  // Staggered device entrances from lower-right
  const dDesktop = easeOutExpo(clamp01((localSec - 0.15) / 1.35));
  const dLaptop = easeOutExpo(clamp01((localSec - 0.45) / 1.35));
  const dTablet = easeOutExpo(clamp01((localSec - 0.75) / 1.35));
  const dMobile = easeOutExpo(clamp01((localSec - 1.05) / 1.35));

  // Slow cinematic dolly & subtle scale drift
  const dollyScale = lerp(0.96, 1.035, progress) * (1 + (cameraMovement - 1) * 0.01);
  const dollyX = lerp(10, -10, progress) * cameraMovement;
  const floatAmp = 6 * motionIntensity;

  const stageW = isVertical ? Math.round(width * 0.9) : Math.round(width * 0.56);
  const stageH = isVertical ? Math.round(height * 0.44) : Math.round(height * 0.72);

  const showDesktop = enabledDevices.includes('desktop');
  const showLaptop = enabledDevices.includes('laptop');
  const showTablet = enabledDevices.includes('tablet');
  const showMobile = enabledDevices.includes('smartphone');

  const desktopW = Math.round(stageW * 0.68);
  const desktopH = Math.round(desktopW * 0.64);
  const laptopW = Math.round(stageW * 0.52);
  const laptopH = Math.round(laptopW * 0.62);
  const tabletW = Math.round(stageW * 0.29);
  const tabletH = Math.round(tabletW * 1.3);
  const phoneW = Math.round(stageW * 0.175);
  const phoneH = Math.round(phoneW * 2.02);

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      style={{
        position: 'absolute',
        inset: 0,
        padding: `${Math.round(height * 0.08)}px ${Math.round(width * 0.065)}px`,
        display: 'flex',
        flexDirection: isVertical ? 'column' : 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: isVertical ? 28 : 36,
        zIndex: 6,
      }}
    >
      {/* Left Side: Editorial Brand Lockup */}
      <div
        style={{
          width: isVertical ? '100%' : '38%',
          display: 'flex',
          flexDirection: 'column',
          gap: Math.max(14, Math.round(height * 0.018)),
          zIndex: 8,
        }}
      >
        <div
          style={{
            fontFamily: '"JetBrains Mono", ui-monospace, monospace',
            fontSize: Math.max(11, Math.round(width * 0.0095)),
            letterSpacing: '0.2em',
            textTransform: 'uppercase',
            color: accent,
            opacity: clamp01(localSec / 0.7),
          }}
        >
          {domain || 'MULTI-DEVICE EXPERIENCE'}
        </div>

        <MaskedTypography
          text={brandName}
          progress={titleP}
          fontSize={isVertical ? Math.round(width * 0.082) : Math.round(width * 0.044)}
          fontFamily={fontFamily}
          color={isLight ? '#0F172A' : '#F8FAFC'}
          isRtl={isRtl}
          mode="words"
          fontWeight={800}
        />

        <div
          style={{
            width: Math.round(140 * lineP),
            height: 3,
            borderRadius: 999,
            background: `linear-gradient(90deg, ${accent} 0%, transparent 100%)`,
          }}
        />

        {tagline && (
          <p
            style={{
              margin: 0,
              fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
              fontSize: isVertical ? Math.round(width * 0.03) : Math.round(width * 0.015),
              fontWeight: 500,
              lineHeight: 1.5,
              color: isLight ? '#1E293B' : '#E4E4E7',
              opacity: bodyP,
              transform: `translate3d(0, ${((1 - bodyP) * 16).toFixed(1)}px, 0)`,
            }}
          >
            {tagline}
          </p>
        )}

        {supportingText && (
          <p
            style={{
              margin: 0,
              fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
              fontSize: isVertical ? Math.round(width * 0.025) : Math.round(width * 0.0125),
              lineHeight: 1.55,
              color: isLight ? '#475569' : '#9CA3AF',
              opacity: bodyP * 0.9,
              transform: `translate3d(0, ${((1 - bodyP) * 20).toFixed(1)}px, 0)`,
            }}
          >
            {supportingText}
          </p>
        )}
      </div>

      {/* Right Side: 4-Device Calibrated 3D Multi-Device Finale */}
      <div
        style={{
          position: 'relative',
          width: stageW,
          height: stageH,
          perspective: 1800,
          transform: `translate3d(${dollyX.toFixed(1)}px, 0, 0) scale(${dollyScale.toFixed(4)})`,
        }}
      >
        {/* 1) Desktop Monitor in the back */}
        {showDesktop && (
          <div
            style={{
              position: 'absolute',
              right: '8%',
              top: '4%',
              zIndex: 2,
              opacity: dDesktop,
              transform: `translate3d(${((1 - dDesktop) * 110).toFixed(1)}px, ${(((1 - dDesktop) * 90) + Math.sin(localSec * 0.85) * floatAmp * 0.6).toFixed(1)}px, -60px) rotateY(${(-6 + progress * 3).toFixed(2)}deg)`,
            }}
          >
            <DesktopMonitorMockup
              width={desktopW}
              height={desktopH}
              source={screenshots.desktop || screenshots.laptop}
              scrollProgress={progress * 0.14}
              fallbackLabel={domain}
            />
          </div>
        )}

        {/* 2) Laptop in foreground-left */}
        {showLaptop && (
          <div
            style={{
              position: 'absolute',
              left: '0%',
              bottom: '8%',
              zIndex: 4,
              opacity: dLaptop,
              transform: `translate3d(${((1 - dLaptop) * 130).toFixed(1)}px, ${(((1 - dLaptop) * 110) + Math.sin(localSec * 0.95 + 1.2) * floatAmp * 0.8).toFixed(1)}px, 10px) rotateY(${(7 - progress * 2.5).toFixed(2)}deg)`,
            }}
          >
            <LaptopMockup
              width={laptopW}
              height={laptopH}
              source={screenshots.laptop || screenshots.desktop}
              scrollProgress={0.08 + progress * 0.16}
              fallbackLabel={domain}
            />
          </div>
        )}

        {/* 3) Tablet on mid-right */}
        {showTablet && (
          <div
            style={{
              position: 'absolute',
              right: '6%',
              bottom: '10%',
              zIndex: 5,
              opacity: dTablet,
              transform: `translate3d(${((1 - dTablet) * 120).toFixed(1)}px, ${(((1 - dTablet) * 115) + Math.sin(localSec * 1.05 + 2.4) * floatAmp * 0.9).toFixed(1)}px, 28px) rotateY(${(-9 + progress * 3).toFixed(2)}deg)`,
            }}
          >
            <TabletMockup
              width={tabletW}
              height={tabletH}
              source={screenshots.tablet || screenshots.laptop || screenshots.desktop}
              scrollProgress={0.04 + progress * 0.18}
              fallbackLabel={domain}
            />
          </div>
        )}

        {/* 4) Smartphone in the crisp front-center-right */}
        {showMobile && (
          <div
            style={{
              position: 'absolute',
              left: '44%',
              bottom: '3%',
              zIndex: 7,
              opacity: dMobile,
              transform: `translate3d(${((1 - dMobile) * 100).toFixed(1)}px, ${(((1 - dMobile) * 125) + Math.sin(localSec * 1.15 + 3.6) * floatAmp).toFixed(1)}px, 55px) rotateY(${(-5 + progress * 2).toFixed(2)}deg)`,
            }}
          >
            <SmartphoneMockup
              width={phoneW}
              height={phoneH}
              source={screenshots.smartphone}
              scrollProgress={0.02 + progress * 0.22}
              fallbackLabel="Mobile"
            />
          </div>
        )}
      </div>
    </div>
  );
};

/**
 * Master Composition: Cinematic Responsive Morph — Pro
 * Faithful Remotion implementation of the 6-scene 45.1s (and 15s / 30s / 60s) storyboard
 * with universal website adaptation, EN/FR/AR RTL support, and high-bitrate export parity.
 */
export const CinematicResponsiveMorphProComposition: React.FC<RemotionWebsiteInputProps> = (
  props
) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const tSec = frame / Math.max(1, fps);
  const totalSec = durationInFrames / Math.max(1, fps);

  const config: MorphProConfig = useMemo(
    () => ({
      ...DEFAULT_MORPH_PRO_CONFIG,
      ...(props.morphProConfig || {}),
      typographyStyle:
        props.morphProConfig?.typographyStyle && props.morphProConfig.typographyStyle !== 'auto'
          ? props.morphProConfig.typographyStyle
          : props.typographyStyle || 'auto',
      showSectionDescriptions:
        props.morphProConfig?.showSectionDescriptions !== undefined
          ? props.morphProConfig.showSectionDescriptions && props.showDescriptions
          : props.showDescriptions,
    }),
    [props.morphProConfig, props.typographyStyle, props.showDescriptions]
  );

  const language: PresentationLanguage = props.language || 'en';
  const isRtl = language === 'ar';
  const isLight = config.backdropMode === 'light-studio';
  const labels = getLocalizedStaticLabels(language);

  const schedule = useMemo(
    () => computeMorphProTimeline(totalSec, config),
    [totalSec, config]
  );

  const { accent, secondary } = useMemo(
    () => resolveBrandColors(props.analysis, config),
    [props.analysis, config]
  );

  const scanLineColor =
    config.scanLineColor && /^#[0-9a-f]{6}$/i.test(config.scanLineColor)
      ? config.scanLineColor
      : accent;

  const fontFamily = resolveMorphFontFamily(config.typographyStyle, isRtl);

  const domain =
    props.analysis?.domain ||
    props.websiteUrl
      .replace(/^https?:\/\//i, '')
      .replace(/^www\./i, '')
      .split('/')[0] ||
    'website.com';

  const brandName =
    config.brandNameOverride.trim() ||
    props.customHeadline?.trim() ||
    props.analysis?.siteName ||
    props.projectName ||
    domain;

  const tagline =
    config.taglineOverride.trim() ||
    props.customSubheadline?.trim() ||
    props.analysis?.tagline ||
    props.analysis?.typography?.heroSubheadline ||
    '';

  const supportingText =
    config.supportingTextOverride.trim() ||
    props.analysis?.sections?.[0]?.summary ||
    labels.finaleFallback;

  const sections = useMemo(
    () => extractRealSections(props.analysis, brandName, language),
    [props.analysis, brandName, language]
  );

  const sIntro = schedule.scenes.intro;
  const sDesktop = schedule.scenes.desktop;
  const sMobile = schedule.scenes.mobile;
  const sFinale = schedule.scenes.finale;

  // Smooth fade to black during the final 1.2s (or scaled equivalent)
  const fadeBlackOpacity = clamp01(
    (tSec - schedule.fadeOutStartSec) / Math.max(0.25, schedule.fadeOutDurationSec)
  );

  const baseVol = Math.max(0, Math.min(1, props.audioVolume ?? 0.65));
  const fadeInFrames = Math.max(1, Math.round((props.audioFadeInSec ?? 0.6) * fps));
  const fadeOutFrames = Math.max(1, Math.round((props.audioFadeOutSec ?? 1.2) * fps));

  return (
    <AbsoluteFill style={{ backgroundColor: isLight ? '#F5F4EF' : '#06070B' }}>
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
              { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
            );
            return baseVol * fadeIn * fadeOut;
          }}
        />
      )}

      {/* Persistent Studio Backdrop (animated grid, brand lighting, floating particles, vignette) */}
      <BrandGradientBackdrop
        backdropMode={config.backdropMode}
        accent={accent}
        secondaryAccent={secondary}
        showGrid={config.showGrid}
        particleIntensity={config.particleIntensity}
        glowIntensity={config.glowIntensity}
      />

      {/* Scene 01 — Cinematic Brand Introduction (0.0s – 4.4s) */}
      {tSec <= sIntro.endSec + 0.05 && (
        <CinematicBrandIntro
          brandName={brandName}
          tagline={tagline}
          domain={domain}
          eyebrow={labels.eyebrow}
          accent={accent}
          isLight={isLight}
          isRtl={isRtl}
          fontFamily={fontFamily}
          primaryShot={props.screenshots.desktop || props.screenshots.laptop}
          secondaryShot={props.screenshots.laptop || props.screenshots.tablet || props.screenshots.desktop}
          mobileShot={props.screenshots.smartphone}
          localSec={tSec - sIntro.startSec}
          durationSec={sIntro.durationSec}
          parallaxIntensity={config.parallaxIntensity}
          panelStyle={config.introPanelStyle}
        />
      )}

      {/* Scenes 02 – 05 — Desktop Construction → Laptop → Tablet → Mobile Responsive Morph */}
      {tSec >= sDesktop.startSec && tSec <= sMobile.endSec + 0.35 && (
        <ResponsiveDeviceMorph
          tSec={tSec}
          schedule={schedule}
          screenshots={props.screenshots}
          sections={sections}
          domain={domain}
          accent={accent}
          scanLineColor={scanLineColor}
          isLight={isLight}
          language={language}
          fontFamily={fontFamily}
          config={config}
        />
      )}

      {/* Scene 06 — Grand Multi-Device Finale (33.5s – 45.1s) */}
      {tSec >= sFinale.startSec && (
        <CinematicMultiDeviceFinale
          brandName={brandName}
          tagline={tagline}
          supportingText={supportingText}
          domain={domain}
          accent={accent}
          isLight={isLight}
          isRtl={isRtl}
          fontFamily={fontFamily}
          screenshots={props.screenshots}
          enabledDevices={
            config.enabledDevices.length > 0
              ? config.enabledDevices
              : ['desktop', 'laptop', 'tablet', 'smartphone']
          }
          localSec={tSec - sFinale.startSec}
          durationSec={sFinale.durationSec}
          motionIntensity={config.motionIntensity}
          cameraMovement={config.cameraMovement}
        />
      )}

      {/* Smooth Fade to Black over the final 1.2s */}
      {fadeBlackOpacity > 0.002 && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundColor: '#000000',
            opacity: easeInOutCubic(fadeBlackOpacity),
            pointerEvents: 'none',
            zIndex: 50,
          }}
        />
      )}
    </AbsoluteFill>
  );
};
