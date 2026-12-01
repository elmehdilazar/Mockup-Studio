import JSZip from 'jszip';
import {
  MSTP_SCHEMA_VERSION,
  type DeclarativeTemplateConfig,
  type TemplateAnimationConfig,
  type TemplateManifest,
  type TemplateStoryboardDefinition,
} from '../types/customTemplate';

export interface BuiltInSampleCustomTemplatePackage {
  id: 'premium-swiss-editorial' | 'cinematic-website-construction' | 'advanced-architectural-motion';
  label: string;
  badge: string;
  format: 'json' | 'zip';
  fileName: string;
  summary: string;
  manifest: TemplateManifest;
  templateConfig: DeclarativeTemplateConfig;
  storyboard: TemplateStoryboardDefinition;
  animationConfig: TemplateAnimationConfig;
  readmeMarkdown: string;
  assets?: Array<{ path: string; content: string }>;
  sourceFiles?: Array<{ path: string; content: string }>;
}

const SWISS_EDITORIAL_MANIFEST: TemplateManifest = {
  templateId: 'custom-swiss-editorial-pro',
  name: 'Premium Swiss Editorial',
  author: 'Mockup Studio Reference Lab',
  version: '1.0.0',
  schemaVersion: MSTP_SCHEMA_VERSION,
  description:
    'International Typographic Style gallery presentation with warm bone-white paper backdrop, surgical hairline rules, staggered kinetic headlines, split-screen editorial scrolling, and disciplined responsive proof.',
  category: 'editorial',
  templateType: 'declarative',
  compatibleAppVersions: '>=2.0.0',
  compatibleRemotionVersions: '^4.0.0',
  requiredAssets: [
    { key: 'websiteName', required: true, description: 'Primary brand or project title' },
    { key: 'desktopScreenshot', required: true, description: 'Primary desktop homepage screenshot' },
    { key: 'fullPageScreenshots', required: false, description: 'Enables smooth full-page editorial scroll' },
    { key: 'mobileScreenshot', required: false, description: 'Shown in responsive comparison plate' },
    { key: 'brandColors', required: false, description: 'Calibrates hairline accent color' },
  ],
  dependencies: ['react', 'remotion', '@remotion/transitions'],
  compositionEntry: 'WebsitePresentationComposition',
  supportedAspectRatios: ['16:9', '1:1', '9:16'],
  defaultDurationSec: 28,
  defaultResolution: '1080p',
  defaultFps: 30,
  customizableProperties: [
    'brandColors',
    'typography',
    'duration',
    'sceneOrder',
    'animationSpeed',
    'motionIntensity',
    'backgroundStyle',
    'textOverlays',
    'pageDescriptions',
    'aspectRatio',
    'resolution',
    'fps',
    'exportBitrate',
  ],
  tags: ['swiss', 'editorial', 'minimal', 'typography', 'light-theme'],
  rendererCompatibility: {
    webRenderer: true,
    notes: '100% compatible with Remotion Live Player and Remotion Browser Renderer (MP4/WebM).',
  },
};

const SWISS_EDITORIAL_TEMPLATE: DeclarativeTemplateConfig = {
  schemaVersion: MSTP_SCHEMA_VERSION,
  templateId: SWISS_EDITORIAL_MANIFEST.templateId,
  creativeDirection: {
    conceptName: 'Swiss Editorial Monograph',
    visualTone: 'High-contrast daylight gallery film with disciplined Swiss margins and crisp editorial curtains.',
    pacingProfile: 'Unhurried editorial cadence with decisive curtain wipes and calm gallery holds.',
    recommendedIndustry: 'Design Studios · Architecture · Publishing · Luxury',
    animationStyleLabel: 'Swiss Grid & Editorial Curtains',
  },
  theme: {
    baseStylePreset: 'minimal-editorial',
    isLightTheme: true,
    bgBase: '#F4F1EA',
    bgSecondary: '#E7E2D7',
    surfaceColor: 'rgba(255, 255, 255, 0.96)',
    borderColor: 'rgba(24, 24, 27, 0.16)',
    textPrimary: '#111113',
    textMuted: '#52525B',
    accentColor: '#D9381E',
    secondaryAccentColor: '#18181B',
    showBlueprintGrid: false,
    showEditorialRules: true,
    showRadialGlow: false,
    frameStyle: 'browser-light',
    frameRadiusPx: 4,
    headlineFont: 'Plus Jakarta Sans',
    bodyFont: 'Inter',
    editorialSerif: false,
    headlineTransform: 'none',
    chapterNumbers: true,
  },
  deviceLayout: {
    primaryDevice: 'desktop',
    featuredDevices: ['desktop', 'tablet', 'smartphone'],
    showDeviceFrames: true,
    showViewportLabels: true,
  },
  exportDefaults: {
    resolution: '1080p',
    fps: 30,
    bitrateMbps: 22,
  },
};

const SWISS_EDITORIAL_STORYBOARD: TemplateStoryboardDefinition = {
  schemaVersion: MSTP_SCHEMA_VERSION,
  templateId: SWISS_EDITORIAL_MANIFEST.templateId,
  totalDurationSec: 28,
  scenes: [
    {
      id: 'swiss-01-hook',
      sceneNumber: 1,
      name: 'Editorial Type Monograph',
      component: 'KineticTypographyHook',
      durationSec: 4.5,
      overlayTitle: '{{websiteName}}',
      overlaySubtitle: 'Digital Architecture & Editorial Experience',
      deviceFocus: 'desktop',
      cameraMovement: 'static',
      transition: 'editorial-curtain',
      easing: 'expo-out',
      backgroundStyle: 'swiss-light',
      sfxCue: 'minimal-chime',
      emphasisNote: 'Open with razor-sharp Swiss typographic discipline.',
      assetBinding: 'websiteName',
    },
    {
      id: 'swiss-02-split',
      sceneNumber: 2,
      name: 'Split-Screen Homepage Study',
      component: 'SplitScreenEditorial',
      durationSec: 6,
      overlayTitle: 'Visual Hierarchy',
      overlaySubtitle: 'Measured grid proportions and real captured interface clarity.',
      deviceFocus: 'desktop',
      cameraMovement: 'dolly-in',
      transition: 'editorial-curtain',
      easing: 'quint-out',
      backgroundStyle: 'swiss-light',
      sfxCue: 'shutter-reveal',
      emphasisNote: 'Pair editorial commentary directly beside the captured desktop hero.',
      assetBinding: 'desktopScreenshot',
    },
    {
      id: 'swiss-03-scroll',
      sceneNumber: 3,
      name: 'Full-Page Monograph Glide',
      component: 'WebsiteScroll',
      durationSec: 7.5,
      overlayTitle: 'Seamless Narrative Flow',
      overlaySubtitle: 'Continuous inspection of the live full-page layout.',
      deviceFocus: 'desktop',
      cameraMovement: 'static',
      transition: 'cross-dissolve',
      easing: 'cubic-in-out',
      backgroundStyle: 'swiss-light',
      sfxCue: 'none',
      emphasisNote: 'Unhurried vertical scroll honoring real typography and spacing.',
      assetBinding: 'fullPageScreenshots',
    },
    {
      id: 'swiss-04-responsive',
      sceneNumber: 4,
      name: 'Responsive Proof',
      component: 'ResponsiveShowcase',
      durationSec: 5,
      overlayTitle: 'Every Viewport Calibrated',
      overlaySubtitle: 'Consistent visual grammar across desktop, tablet, and mobile.',
      deviceFocus: 'smartphone',
      cameraMovement: 'pan-right',
      transition: 'editorial-curtain',
      easing: 'expo-out',
      backgroundStyle: 'swiss-light',
      sfxCue: 'glass-tap',
      emphasisNote: 'Showcase captured mobile/tablet frames cleanly without fabrication.',
      assetBinding: 'mobileScreenshot',
    },
    {
      id: 'swiss-05-finale',
      sceneNumber: 5,
      name: 'Gallery Finale',
      component: 'MultiDeviceFinalReveal',
      durationSec: 5,
      overlayTitle: '{{websiteName}}',
      overlaySubtitle: '{{websiteUrl}}',
      deviceFocus: 'desktop',
      cameraMovement: 'dolly-out',
      transition: 'cross-dissolve',
      easing: 'quint-out',
      backgroundStyle: 'swiss-light',
      sfxCue: 'minimal-chime',
      emphasisNote: 'Conclude with composed multi-device monograph framing.',
      assetBinding: 'desktopScreenshot',
    },
  ],
};

const SWISS_EDITORIAL_ANIMATION: TemplateAnimationConfig = {
  schemaVersion: MSTP_SCHEMA_VERSION,
  templateId: SWISS_EDITORIAL_MANIFEST.templateId,
  defaultMotionSpeed: 'slow',
  defaultAnimationIntensity: 'subtle',
  defaultTypographyStyle: 'swiss-grotesk',
  springConfig: { damping: 28, stiffness: 105, mass: 1.05 },
  transitionDurationSec: 0.45,
  showDescriptionsByDefault: true,
};

const CONSTRUCTION_MANIFEST: TemplateManifest = {
  templateId: 'custom-cinematic-construction',
  name: 'Cinematic Website Construction',
  author: 'Mockup Studio Reference Lab',
  version: '1.0.0',
  schemaVersion: MSTP_SCHEMA_VERSION,
  description:
    'Constructs the live website from calibrated obsidian blueprint coordinates into exploded UI layers, glowing spotlight reveals, full-page walkthrough, and a multi-device dark studio finale.',
  category: 'architecture',
  templateType: 'declarative',
  compatibleAppVersions: '>=2.0.0',
  compatibleRemotionVersions: '^4.0.0',
  requiredAssets: [
    { key: 'websiteName', required: true, description: 'Project headline' },
    { key: 'desktopScreenshot', required: true, description: 'Primary desktop screenshot' },
    { key: 'laptopScreenshot', required: false, description: 'Laptop perspective frame' },
    { key: 'tabletScreenshot', required: false, description: 'Tablet responsive frame' },
    { key: 'mobileScreenshot', required: false, description: 'Mobile responsive frame' },
    { key: 'brandColors', required: false, description: 'Blueprint glow accent' },
  ],
  dependencies: ['react', 'remotion', '@remotion/transitions'],
  compositionEntry: 'WebsitePresentationComposition',
  supportedAspectRatios: ['16:9', '1:1', '9:16'],
  defaultDurationSec: 32,
  defaultResolution: '1080p',
  defaultFps: 30,
  customizableProperties: [
    'brandColors',
    'typography',
    'duration',
    'sceneOrder',
    'animationSpeed',
    'motionIntensity',
    'backgroundStyle',
    'cameraMovements',
    'textOverlays',
    'pageDescriptions',
    'deviceLayout',
    'audio',
    'aspectRatio',
    'resolution',
    'fps',
    'exportBitrate',
  ],
  tags: ['construction', 'blueprint', 'wireframe', 'exploded-ui', 'dark-studio'],
  rendererCompatibility: {
    webRenderer: true,
    notes: 'Declarative MSTP ZIP package with local SVG blueprint asset; renders cleanly in Remotion Browser Renderer.',
  },
};

const CONSTRUCTION_TEMPLATE: DeclarativeTemplateConfig = {
  schemaVersion: MSTP_SCHEMA_VERSION,
  templateId: CONSTRUCTION_MANIFEST.templateId,
  creativeDirection: {
    conceptName: 'Blueprint-to-Production Assembly',
    visualTone: 'Technical obsidian studio combining CAD grid choreography with crisp real-website assembly.',
    pacingProfile: 'Structured snap-to-grid build followed by fluid UI inspection and bold finale.',
    recommendedIndustry: 'Web Agencies · SaaS · Developer Platforms · Engineering',
    animationStyleLabel: 'Wireframe Assembly & Exploded Layers',
  },
  theme: {
    baseStylePreset: 'build-reveal',
    isLightTheme: false,
    bgBase: '#050811',
    bgSecondary: '#0C1428',
    surfaceColor: 'rgba(12, 20, 40, 0.92)',
    borderColor: 'rgba(56, 189, 248, 0.24)',
    textPrimary: '#F0F9FF',
    textMuted: '#94A3B8',
    accentColor: '#38BDF8',
    secondaryAccentColor: '#818CF8',
    showBlueprintGrid: true,
    showEditorialRules: true,
    showRadialGlow: true,
    frameStyle: 'architectural-wire',
    frameRadiusPx: 10,
    headlineFont: 'Plus Jakarta Sans',
    bodyFont: 'JetBrains Mono',
    editorialSerif: false,
    headlineTransform: 'none',
    chapterNumbers: true,
    decorativeSvgAssetPath: 'assets/blueprint-reticle.svg',
  },
  deviceLayout: {
    primaryDevice: 'desktop',
    featuredDevices: ['desktop', 'laptop', 'tablet', 'smartphone'],
    showDeviceFrames: true,
    showViewportLabels: true,
  },
  exportDefaults: {
    resolution: '1080p',
    fps: 30,
    bitrateMbps: 24,
  },
};

const CONSTRUCTION_STORYBOARD: TemplateStoryboardDefinition = {
  schemaVersion: MSTP_SCHEMA_VERSION,
  templateId: CONSTRUCTION_MANIFEST.templateId,
  totalDurationSec: 32,
  scenes: [
    {
      id: 'build-01-blueprint',
      sceneNumber: 1,
      name: 'Blueprint Coordinate Scan',
      component: 'DigitalBlueprintReveal',
      durationSec: 5.5,
      overlayTitle: '{{websiteName}}',
      overlaySubtitle: 'From Wireframe Architecture to Live Experience',
      deviceFocus: 'desktop',
      cameraMovement: 'dolly-in',
      transition: 'diagonal-wipe',
      easing: 'expo-out',
      backgroundStyle: 'obsidian-grid',
      sfxCue: 'shutter-reveal',
      emphasisNote: 'Establish calibrated blueprint grid before revealing live interface.',
      assetBinding: 'desktopScreenshot',
    },
    {
      id: 'build-02-assemble',
      sceneNumber: 2,
      name: 'Modular Website Assembly',
      component: 'WebsiteBuildReveal',
      durationSec: 6,
      overlayTitle: 'Modular System Assembly',
      overlaySubtitle: 'Structured blocks lock seamlessly into the production UI.',
      deviceFocus: 'desktop',
      cameraMovement: 'parallax-drift',
      transition: 'cinematic-wipe',
      easing: 'smooth-spring',
      backgroundStyle: 'obsidian-grid',
      sfxCue: 'glass-tap',
      emphasisNote: 'Transition wireframe placeholders directly into captured desktop pixels.',
      assetBinding: 'desktopScreenshot',
    },
    {
      id: 'build-03-exploded',
      sceneNumber: 3,
      name: 'Exploded UI Layer Study',
      component: 'ExplodedUiLayers',
      durationSec: 6.5,
      overlayTitle: 'Precision Component Craft',
      overlaySubtitle: 'Elevated interface strata showing typography and interactive hierarchy.',
      deviceFocus: 'desktop',
      cameraMovement: 'orbital-tilt',
      transition: 'match-cut-zoom',
      easing: 'expo-out',
      backgroundStyle: 'cinematic-glow',
      sfxCue: 'subtle-whoosh',
      emphasisNote: 'Highlight component craftsmanship in dimensional parallax.',
      assetBinding: 'desktopScreenshot',
    },
    {
      id: 'build-04-scroll',
      sceneNumber: 4,
      name: 'Full-Page Engineering Scroll',
      component: 'WebsiteScroll',
      durationSec: 7.5,
      overlayTitle: 'End-to-End Flow',
      overlaySubtitle: 'Smooth inspection across every section of the live site.',
      deviceFocus: 'desktop',
      cameraMovement: 'dolly-in',
      transition: 'slide-push',
      easing: 'cubic-in-out',
      backgroundStyle: 'dark-studio',
      sfxCue: 'none',
      emphasisNote: 'Traverse full-page screenshot segments smoothly.',
      assetBinding: 'fullPageScreenshots',
    },
    {
      id: 'build-05-finale',
      sceneNumber: 5,
      name: 'Multi-Device Production Launch',
      component: 'MultiDeviceFinalReveal',
      durationSec: 6.5,
      overlayTitle: '{{websiteName}}',
      overlaySubtitle: '{{websiteUrl}}',
      deviceFocus: 'desktop',
      cameraMovement: 'dolly-out',
      transition: 'cross-dissolve',
      easing: 'quint-out',
      backgroundStyle: 'brand-gradient',
      sfxCue: 'deep-swell',
      emphasisNote: 'Unite all captured device viewports in final dark studio hero.',
      assetBinding: 'desktopScreenshot',
    },
  ],
};

const CONSTRUCTION_ANIMATION: TemplateAnimationConfig = {
  schemaVersion: MSTP_SCHEMA_VERSION,
  templateId: CONSTRUCTION_MANIFEST.templateId,
  defaultMotionSpeed: 'normal',
  defaultAnimationIntensity: 'dynamic',
  defaultTypographyStyle: 'tech-mono',
  springConfig: { damping: 20, stiffness: 132, mass: 0.95 },
  transitionDurationSec: 0.42,
  showDescriptionsByDefault: true,
};

const CONSTRUCTION_RETICLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120" fill="none">
  <circle cx="60" cy="60" r="46" stroke="#38BDF8" stroke-opacity="0.35" stroke-width="1" stroke-dasharray="4 6"/>
  <line x1="60" y1="4" x2="60" y2="22" stroke="#38BDF8" stroke-opacity="0.6" stroke-width="1.2"/>
  <line x1="60" y1="98" x2="60" y2="116" stroke="#38BDF8" stroke-opacity="0.6" stroke-width="1.2"/>
  <line x1="4" y1="60" x2="22" y2="60" stroke="#38BDF8" stroke-opacity="0.6" stroke-width="1.2"/>
  <line x1="98" y1="60" x2="116" y2="60" stroke="#38BDF8" stroke-opacity="0.6" stroke-width="1.2"/>
</svg>`;

const ARCHITECTURAL_MANIFEST: TemplateManifest = {
  templateId: 'custom-architectural-motion-v1',
  name: 'Advanced Architectural Motion Design',
  author: 'Mockup Studio Reference Lab',
  version: '1.0.0',
  schemaVersion: MSTP_SCHEMA_VERSION,
  description:
    'Type B developer-approved Remotion composition featuring custom SVG orthographic CAD axes, datum elevation ticks, isometric depth scroll, and a tri-elevation multi-viewport architectural wall.',
  category: 'architecture',
  templateType: 'advanced-remotion',
  compatibleAppVersions: '>=2.0.0',
  compatibleRemotionVersions: '^4.0.0',
  requiredAssets: [
    { key: 'websiteName', required: true, description: 'Architectural title elevation' },
    { key: 'desktopScreenshot', required: true, description: 'Primary elevation plate' },
    { key: 'tabletScreenshot', required: false, description: 'Center responsive elevation plate' },
    { key: 'mobileScreenshot', required: false, description: 'Right mobile elevation plate' },
    { key: 'brandColors', required: false, description: 'Datum tick & accent rail color' },
  ],
  dependencies: ['react', 'remotion'],
  compositionEntry: 'src/Composition.tsx',
  supportedAspectRatios: ['16:9', '1:1', '9:16'],
  defaultDurationSec: 24,
  defaultResolution: '1080p',
  defaultFps: 30,
  customizableProperties: [
    'brandColors',
    'typography',
    'duration',
    'animationSpeed',
    'motionIntensity',
    'backgroundStyle',
    'textOverlays',
    'pageDescriptions',
    'deviceLayout',
    'audio',
    'aspectRatio',
    'resolution',
    'fps',
    'exportBitrate',
  ],
  tags: ['advanced-remotion', 'architectural', 'cad', 'isometric', 'type-b'],
  rendererCompatibility: {
    webRenderer: true,
    notes: 'Developer-approved in src/remotion/customRegistry.ts; renders identically in Remotion Player and Browser WebCodecs MP4 export.',
  },
};

const ARCHITECTURAL_TEMPLATE: DeclarativeTemplateConfig = {
  schemaVersion: MSTP_SCHEMA_VERSION,
  templateId: ARCHITECTURAL_MANIFEST.templateId,
  creativeDirection: {
    conceptName: 'Orthographic CAD Elevation Film',
    visualTone: 'Bespoke architectural blueprint motion system with animated vector datum axes and isometric screen planes.',
    pacingProfile: 'Three-act architectural cadence: Elevation Intro → Isometric Section Scroll → Tri-Viewport Matrix.',
    recommendedIndustry: 'Architecture · Industrial Design · Premium Digital Products',
    animationStyleLabel: 'Custom TSX Orthographic Motion',
  },
  theme: {
    baseStylePreset: 'cinematic-dark',
    isLightTheme: false,
    bgBase: '#06080E',
    bgSecondary: '#0E1422',
    surfaceColor: 'rgba(11, 14, 23, 0.94)',
    borderColor: 'rgba(226, 232, 240, 0.18)',
    textPrimary: '#F8FAFC',
    textMuted: '#94A3B8',
    accentColor: '#38BDF8',
    secondaryAccentColor: '#94A3B8',
    showBlueprintGrid: true,
    showEditorialRules: true,
    showRadialGlow: false,
    frameStyle: 'architectural-wire',
    frameRadiusPx: 6,
    headlineFont: 'Plus Jakarta Sans',
    bodyFont: 'JetBrains Mono',
    editorialSerif: false,
    headlineTransform: 'none',
    chapterNumbers: true,
  },
  deviceLayout: {
    primaryDevice: 'desktop',
    featuredDevices: ['desktop', 'tablet', 'smartphone'],
    showDeviceFrames: true,
    showViewportLabels: true,
  },
  exportDefaults: {
    resolution: '1080p',
    fps: 30,
    bitrateMbps: 24,
  },
};

const ARCHITECTURAL_STORYBOARD: TemplateStoryboardDefinition = {
  schemaVersion: MSTP_SCHEMA_VERSION,
  templateId: ARCHITECTURAL_MANIFEST.templateId,
  totalDurationSec: 24,
  scenes: [
    {
      id: 'arch-act-1',
      sceneNumber: 1,
      name: 'Act I · Elevation Blueprint',
      component: 'DigitalBlueprintReveal',
      durationSec: 6.5,
      overlayTitle: '{{websiteName}}',
      overlaySubtitle: 'Orthographic Elevation & Brand Geometry',
      deviceFocus: 'desktop',
      cameraMovement: 'static',
      transition: 'editorial-curtain',
      easing: 'expo-out',
      backgroundStyle: 'obsidian-grid',
      sfxCue: 'shutter-reveal',
      emphasisNote: 'Custom SVG CAD axis drawing + hero elevation reveal.',
      assetBinding: 'desktopScreenshot',
    },
    {
      id: 'arch-act-2',
      sceneNumber: 2,
      name: 'Act II · Isometric Section Scroll',
      component: 'WebsiteScroll',
      durationSec: 9,
      overlayTitle: 'Full Section Architecture',
      overlaySubtitle: 'Calibrated isometric tilt with deterministic scroll telemetry.',
      deviceFocus: 'desktop',
      cameraMovement: 'parallax-drift',
      transition: 'cross-dissolve',
      easing: 'cubic-in-out',
      backgroundStyle: 'obsidian-grid',
      sfxCue: 'none',
      emphasisNote: 'Isometric perspective plate traversing real full-page capture.',
      assetBinding: 'fullPageScreenshots',
    },
    {
      id: 'arch-act-3',
      sceneNumber: 3,
      name: 'Act III · Tri-Viewport Wall',
      component: 'ResponsiveShowcase',
      durationSec: 8.5,
      overlayTitle: '{{websiteName}}',
      overlaySubtitle: 'Desktop · Tablet · Mobile Geometry Matrix',
      deviceFocus: 'smartphone',
      cameraMovement: 'dolly-out',
      transition: 'cross-dissolve',
      easing: 'quint-out',
      backgroundStyle: 'obsidian-grid',
      sfxCue: 'minimal-chime',
      emphasisNote: 'Tri-column architectural elevation wall using real captures.',
      assetBinding: 'mobileScreenshot',
    },
  ],
};

const ARCHITECTURAL_ANIMATION: TemplateAnimationConfig = {
  schemaVersion: MSTP_SCHEMA_VERSION,
  templateId: ARCHITECTURAL_MANIFEST.templateId,
  defaultMotionSpeed: 'normal',
  defaultAnimationIntensity: 'balanced',
  defaultTypographyStyle: 'tech-mono',
  springConfig: { damping: 24, stiffness: 115, mass: 1 },
  transitionDurationSec: 0.45,
  showDescriptionsByDefault: true,
};

const ARCHITECTURAL_SOURCE_TSX = `import React from 'react';
import { AbsoluteFill, Img, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';

/**
 * Advanced Architectural Motion Design (Type B MSTP Composition)
 * Bound to Mockup Studio UniversalTemplateAssetBindings.
 * Developer-approved in src/remotion/customRegistry.ts under "custom-architectural-motion-v1".
 */
export const ArchitecturalMotionComposition: React.FC<{
  bindings: {
    websiteName: string;
    websiteUrl: string;
    brandColors: { accent: string; secondary: string; swatches: string[] };
    desktopScreenshot: { primaryDataUrl: string; viewport: { width: number; height: number } } | null;
    tabletScreenshot: { primaryDataUrl: string; viewport: { width: number; height: number } } | null;
    mobileScreenshot: { primaryDataUrl: string; viewport: { width: number; height: number } } | null;
    projectMetadata: { domain: string; capturedDevices: string[] };
  };
}> = ({ bindings }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const progress = spring({ frame, fps, config: { damping: 24, stiffness: 115, mass: 1 } });
  const accent = bindings.brandColors.accent || '#38BDF8';
  const draw = interpolate(frame, [0, Math.round(fps * 1.1)], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill style={{ backgroundColor: '#06080E', color: '#F8FAFC', padding: 64 }}>
      <div style={{ fontFamily: 'monospace', color: accent, letterSpacing: '0.14em', fontSize: 14 }}>
        ARCH // {bindings.projectMetadata.domain} · {Math.round(draw * 100)}%
      </div>
      <h1 style={{ fontSize: Math.round(height * 0.065), margin: '12px 0 24px', transform: \`translateY(\${(1 - progress) * 28}px)\` }}>
        {bindings.websiteName}
      </h1>
      {bindings.desktopScreenshot && (
        <Img
          src={bindings.desktopScreenshot.primaryDataUrl}
          style={{ width: width * 0.72, borderRadius: 6, border: '1px solid rgba(226,232,240,0.2)' }}
        />
      )}
    </AbsoluteFill>
  );
};
`;

export const SAMPLE_CUSTOM_TEMPLATES: BuiltInSampleCustomTemplatePackage[] = [
  {
    id: 'premium-swiss-editorial',
    label: 'Premium Swiss Editorial',
    badge: 'Type A · Declarative JSON',
    format: 'json',
    fileName: 'premium-swiss-editorial.mstp.json',
    summary: 'Warm bone-white Swiss typographic grid with surgical hairline rules & editorial curtain reveals.',
    manifest: SWISS_EDITORIAL_MANIFEST,
    templateConfig: SWISS_EDITORIAL_TEMPLATE,
    storyboard: SWISS_EDITORIAL_STORYBOARD,
    animationConfig: SWISS_EDITORIAL_ANIMATION,
    readmeMarkdown:
      '# Premium Swiss Editorial\n\nDeclarative MSTP v1.0.0 reference template built on International Typographic Style proportions.',
  },
  {
    id: 'cinematic-website-construction',
    label: 'Cinematic Website Construction',
    badge: 'Type A · Declarative ZIP',
    format: 'zip',
    fileName: 'cinematic-website-construction.mstp.zip',
    summary: 'Obsidian CAD blueprint scan, wireframe assembly, exploded UI layers & bundled SVG reticle asset.',
    manifest: CONSTRUCTION_MANIFEST,
    templateConfig: CONSTRUCTION_TEMPLATE,
    storyboard: CONSTRUCTION_STORYBOARD,
    animationConfig: CONSTRUCTION_ANIMATION,
    readmeMarkdown:
      '# Cinematic Website Construction\n\nDeclarative MSTP ZIP package combining DigitalBlueprintReveal, WebsiteBuildReveal, ExplodedUiLayers, WebsiteScroll, and MultiDeviceFinalReveal with a local sanitized SVG reticle.',
    assets: [
      {
        path: 'assets/blueprint-reticle.svg',
        content: CONSTRUCTION_RETICLE_SVG,
      },
    ],
  },
  {
    id: 'advanced-architectural-motion',
    label: 'Advanced Architectural Motion Design',
    badge: 'Type B · Approved Remotion TSX',
    format: 'zip',
    fileName: 'advanced-architectural-motion.mstp.zip',
    summary: 'Developer-approved custom Remotion composition with animated SVG CAD datum axes, isometric scroll & tri-viewport wall.',
    manifest: ARCHITECTURAL_MANIFEST,
    templateConfig: ARCHITECTURAL_TEMPLATE,
    storyboard: ARCHITECTURAL_STORYBOARD,
    animationConfig: ARCHITECTURAL_ANIMATION,
    readmeMarkdown:
      '# Advanced Architectural Motion Design\n\nType B developer-approved Remotion composition registered in `src/remotion/customRegistry.ts` under `custom-architectural-motion-v1`.',
    sourceFiles: [
      {
        path: 'src/Composition.tsx',
        content: ARCHITECTURAL_SOURCE_TSX,
      },
    ],
  },
];

/**
 * Materializes any of the 3 reference custom templates into a real portable `.json` string or `.zip` Uint8Array
 * so it passes through the exact same MSTP validator, security scanner, and import wizard as user-uploaded files.
 */
export async function buildSampleCustomTemplateArtifact(
  sampleId: BuiltInSampleCustomTemplatePackage['id']
): Promise<{ fileName: string; mimeType: string; data: Uint8Array | string }> {
  const sample = SAMPLE_CUSTOM_TEMPLATES.find((s) => s.id === sampleId);
  if (!sample) {
    throw new Error(`Unknown sample template "${sampleId}".`);
  }

  if (sample.format === 'json') {
    const jsonPayload = JSON.stringify(
      {
        manifest: sample.manifest,
        template: sample.templateConfig,
        storyboard: sample.storyboard,
        animation: sample.animationConfig,
        readme: sample.readmeMarkdown,
      },
      null,
      2
    );
    return {
      fileName: sample.fileName,
      mimeType: 'application/json',
      data: jsonPayload,
    };
  }

  const zip = new JSZip();
  zip.file('manifest.json', JSON.stringify(sample.manifest, null, 2));
  zip.file('template.json', JSON.stringify(sample.templateConfig, null, 2));
  zip.file('storyboard.json', JSON.stringify(sample.storyboard, null, 2));
  zip.file('animation.json', JSON.stringify(sample.animationConfig, null, 2));
  zip.file('README.md', sample.readmeMarkdown);

  for (const asset of sample.assets || []) {
    zip.file(asset.path, asset.content);
  }
  for (const src of sample.sourceFiles || []) {
    zip.file(src.path, src.content);
  }

  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  return {
    fileName: sample.fileName,
    mimeType: 'application/zip',
    data: bytes,
  };
}
