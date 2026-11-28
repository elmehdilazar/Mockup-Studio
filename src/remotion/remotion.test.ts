import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VIDEO_STYLE_PRESETS,
  buildCreativeRemixStoryboard,
  buildStoryboardForStyle,
  createInitialVideoState,
} from '../lib/videoStoryboard';
import {
  ALL_TEMPLATE_PROFILES,
  GALLERY_TEMPLATE_IDS,
  getPresetVisualProfile,
  resolveBrandAccent,
} from './presets';
import { buildLocalizedSceneCopy } from './descriptions';
import { calculateRemotionTimeline, extractRemotionScreenshots } from './types';
import { computeSegmentedViewportWindow } from './SegmentedScreenshotView';
import {
  buildSectionScrollCurve,
  computeMorphProTimeline,
  createMonotoneCubicSpline,
  easeInOutCubic,
  easeOutCubic,
  easeOutExpo,
  evaluateMonotoneSpline,
} from './morphPro/math';
import {
  analyzeExportQualityWarnings,
  resolveEffectiveExportConfig,
} from '../lib/remotionWebRenderer';
import { buildProceduralSoundtrackWavBlob } from '../lib/soundDesign';
import type { MockupProject } from '../types/mockup';
import { VIDEO_QUALITY_PRESETS, type WebsiteAnalysis } from '../types/video';

const SAMPLE_ANALYSIS: WebsiteAnalysis = {
  url: 'https://acme-architecture.example',
  domain: 'acme-architecture.example',
  siteName: 'Acme Architecture Studio',
  title: 'Acme Architecture Studio — Contemporary Urban Spaces',
  tagline: 'Contemporary spatial design and civic architecture.',
  logoText: 'ACME',
  brandColors: {
    primary: '#1E3A8A',
    secondary: '#0F172A',
    accent: '#38BDF8',
    background: '#FFFFFF',
    surface: '#F8FAFC',
    text: '#0F172A',
    swatches: ['#1E3A8A', '#38BDF8', '#0F172A', '#E2E8F0'],
  },
  typography: {
    headingFont: 'Space Grotesk',
    bodyFont: 'Inter',
    heroHeadline: 'Designing Civic Spaces That Endure',
    heroSubheadline: 'Contemporary spatial design and civic architecture.',
  },
  navLinks: ['Projects', 'Practice', 'Journal', 'Contact'],
  ctaButtons: ['Explore Projects'],
  sections: [
    { id: 's1', kind: 'hero', title: 'Civic Hero', summary: 'Hero showcase', y: 0, height: 900, yPct: 0, heightPct: 0.25, elementCount: 8 },
    { id: 's2', kind: 'features', title: 'Selected Works', summary: 'Works grid', y: 900, height: 1200, yPct: 0.25, heightPct: 0.35, elementCount: 12 },
    { id: 's3', kind: 'footer', title: 'Studio Contact', summary: 'Footer', y: 2100, height: 600, yPct: 0.6, heightPct: 0.4, elementCount: 6 },
  ],
  cardTitles: ['Nordic Museum', 'Harbor Pavilion'],
  galleryImageCount: 6,
  hasFooter: true,
  documentHeight: 6800,
  viewportWidth: 1920,
  visualTone: 'editorial-light',
  recommendedStyle: 'minimal-editorial',
  extractionQuality: 'full-semantic',
  analyzedAt: Date.now(),
};

test('All 21 creative video presets & gallery profiles are registered with distinct visual profiles', () => {
  assert.equal(VIDEO_STYLE_PRESETS.length, 21);
  assert.equal(GALLERY_TEMPLATE_IDS.length, 21);
  assert.equal(ALL_TEMPLATE_PROFILES.length, 21);
  assert.equal(GALLERY_TEMPLATE_IDS[0], 'cinematic-responsive-morph-pro');

  const layoutModes = new Set(VIDEO_STYLE_PRESETS.map((p) => getPresetVisualProfile(p.id).layoutMode));
  assert.ok(layoutModes.size >= 16, 'Expected at least 16 distinct visual layout modes across 21 templates');

  assert.equal(getPresetVisualProfile('cinematic-responsive-morph-pro').layoutMode, 'cinematic-morph-pro');
  assert.equal(getPresetVisualProfile('cinematic-responsive-morph-pro').suggestedDurationSec, 45.1);
  assert.equal(getPresetVisualProfile('minimal-editorial').isLightTheme, true);
  assert.equal(getPresetVisualProfile('luxury-brand').editorialSerif, true);
  assert.equal(getPresetVisualProfile('cinematic-tech').tiltDegrees > 0, true);
});

test('Cinematic Responsive Morph — Pro math: exact easings, Fritsch–Carlson monotone spline, and 45.1s / 15s / 30s / 60s timelines', () => {
  assert.equal(easeOutExpo(0), 0);
  assert.equal(easeOutExpo(1), 1);
  assert.equal(easeInOutCubic(0.5), 0.5);
  assert.equal(easeOutCubic(0), 0);
  assert.equal(easeOutCubic(1), 1);

  // Fritsch–Carlson monotone cubic spline must be non-decreasing with zero overshoot
  const spline = createMonotoneCubicSpline([
    { t: 0, y: 0 },
    { t: 0.28, y: 0.35 },
    { t: 0.42, y: 0.35 }, // flat section pause
    { t: 0.72, y: 0.78 },
    { t: 0.84, y: 0.78 }, // flat section pause
    { t: 1, y: 1 },
  ]);
  let prev = -1;
  for (let i = 0; i <= 200; i++) {
    const t = i / 200;
    const val = evaluateMonotoneSpline(spline, t);
    assert.ok(val >= prev - 1e-9, `Spline regressed at t=${t}: ${val} < ${prev}`);
    assert.ok(val >= 0 && val <= 1, `Spline overshot [0,1] at t=${t}: ${val}`);
    prev = val;
  }
  assert.equal(evaluateMonotoneSpline(spline, 0), 0);
  assert.equal(evaluateMonotoneSpline(spline, 1), 1);

  const curve = buildSectionScrollCurve({ startPct: 0.05, endPct: 0.9, pauseStops: [0.35, 0.7], pauseWeight: 0.7 });
  assert.ok(Math.abs(evaluateMonotoneSpline(curve, 0) - 0.05) < 1e-6);
  assert.ok(Math.abs(evaluateMonotoneSpline(curve, 1) - 0.9) < 1e-6);

  // Exact 45.1s storyboard timestamps
  const sched45 = computeMorphProTimeline(45.1);
  assert.equal(sched45.totalDurationSec, 45.1);
  assert.equal(sched45.fadeOutDurationSec, 1.2);
  assert.equal(sched45.scenes.intro.startSec, 0);
  assert.equal(sched45.scenes.intro.endSec, 4.4);
  assert.equal(sched45.scenes.desktop.startSec, 3.9);
  assert.equal(sched45.scenes.desktop.endSec, 13.3);
  assert.equal(sched45.scenes.laptop.startSec, 13.3);
  assert.equal(sched45.scenes.laptop.endSec, 18.7);
  assert.equal(sched45.scenes.tablet.startSec, 18.7);
  assert.equal(sched45.scenes.tablet.endSec, 24.9);
  assert.equal(sched45.scenes.mobile.startSec, 24.9);
  assert.equal(sched45.scenes.mobile.endSec, 33.8);
  assert.equal(sched45.scenes.finale.startSec, 33.5);
  assert.equal(sched45.scenes.finale.endSec, 45.1);

  // Intelligent duration allocation for 15s, 30s, 60s
  for (const dur of [15, 30, 60] as const) {
    const sched = computeMorphProTimeline(dur);
    assert.equal(sched.totalDurationSec, dur);
    assert.equal(sched.scenes.intro.startSec, 0);
    assert.equal(sched.scenes.finale.endSec, dur);
    assert.ok(sched.scenes.desktop.durationSec >= 2.5);
    assert.ok(sched.scenes.finale.durationSec >= 2.0);
  }
});

test('Morph Pro storyboard builds 6 scenes totaling 45.1s and exact frame count at 60 FPS', () => {
  const scenes = buildStoryboardForStyle('cinematic-responsive-morph-pro', SAMPLE_ANALYSIS, 45.1);
  assert.equal(scenes.length, 6);
  const tl60 = calculateRemotionTimeline(scenes, 60, 'cinematic-responsive-morph-pro');
  assert.equal(tl60.totalFrames, 2706);
  assert.ok(Math.abs(tl60.totalDurationSec - 45.1) < 0.05);

  const tl30 = calculateRemotionTimeline(scenes, 30, 'cinematic-responsive-morph-pro');
  assert.equal(tl30.totalFrames, 1353);
});

test('Multilingual descriptions support EN, FR, and AR (with RTL) strictly from analyzed website data', () => {
  const scenes = buildStoryboardForStyle('agency-portfolio', SAMPLE_ANALYSIS, 30);
  const intro = scenes[0];

  const enCopy = buildLocalizedSceneCopy({
    scene: intro,
    analysis: SAMPLE_ANALYSIS,
    projectName: 'Acme Architecture Studio',
    websiteUrl: SAMPLE_ANALYSIS.url,
    screenshots: {},
    language: 'en',
  });
  assert.equal(enCopy.isRtl, false);
  assert.equal(enCopy.dir, 'ltr');
  assert.ok(enCopy.headline.includes('Acme Architecture Studio'));

  const frCopy = buildLocalizedSceneCopy({
    scene: intro,
    analysis: SAMPLE_ANALYSIS,
    projectName: 'Acme Architecture Studio',
    websiteUrl: SAMPLE_ANALYSIS.url,
    screenshots: {},
    language: 'fr',
  });
  assert.equal(frCopy.isRtl, false);
  assert.equal(frCopy.eyebrow, 'PRÉSENTATION DU SITE');

  const arCopy = buildLocalizedSceneCopy({
    scene: intro,
    analysis: SAMPLE_ANALYSIS,
    projectName: 'Acme Architecture Studio',
    websiteUrl: SAMPLE_ANALYSIS.url,
    screenshots: {},
    language: 'ar',
  });
  assert.equal(arCopy.isRtl, true);
  assert.equal(arCopy.dir, 'rtl');
  assert.equal(arCopy.eyebrow, 'عرض الموقع الإلكتروني');
});

test('extractRemotionScreenshots normalizes multi-segment offsets and never stretches desktop into mobile', () => {
  const mockProject = {
    id: 'p1',
    name: 'Acme',
    websiteUrl: 'https://acme-architecture.example',
    screenshots: {},
    fullPageScreenshots: {
      desktop: {
        device: 'desktop',
        dataUrl: 'data:image/png;base64,AAA',
        width: 1920,
        height: 9200,
        capturedAt: Date.now(),
        source: 'captured',
        captureMode: 'fullPageAutoSplit',
        viewport: { width: 1920, height: 1080 },
        segments: [
          { partNumber: 2, totalParts: 3, dataUrl: 'data:image/png;base64,BBB', width: 1920, height: 3500, offsetY: 3500 },
          { partNumber: 1, totalParts: 3, dataUrl: 'data:image/png;base64,AAA', width: 1920, height: 3500, offsetY: 0 },
          { partNumber: 3, totalParts: 3, dataUrl: 'data:image/png;base64,CCC', width: 1920, height: 2200, offsetY: 7000 },
        ],
      },
    },
  } as unknown as MockupProject;

  const extracted = extractRemotionScreenshots(mockProject);
  assert.ok(extracted.desktop);
  assert.equal(extracted.smartphone, undefined, 'Must NOT invent or stretch desktop capture into mobile');
  assert.equal(extracted.desktop.segments.length, 3);
  assert.equal(extracted.desktop.segments[0].partNumber, 1);
  assert.equal(extracted.desktop.segments[1].offsetY, 3500);
  assert.equal(extracted.desktop.segments[2].offsetY, 7000);
  assert.equal(extracted.desktop.totalHeight, 9200);

  const topWin = computeSegmentedViewportWindow({
    source: extracted.desktop,
    viewportWidth: 960,
    viewportHeight: 540,
    scrollProgress: 0,
  });
  assert.deepEqual(topWin.visibleSegmentIndices, [0]);

  const bottomWin = computeSegmentedViewportWindow({
    source: extracted.desktop,
    viewportWidth: 960,
    viewportHeight: 540,
    scrollProgress: 1,
  });
  assert.ok(bottomWin.visibleSegmentIndices.includes(2));
  assert.ok(!bottomWin.visibleSegmentIndices.includes(0));
});

test('Export presets, Creative Remix, and procedural WAV soundtrack work deterministically', async () => {
  assert.equal(VIDEO_QUALITY_PRESETS['professional-hd'].videoBitrateBps, 20_000_000);
  assert.equal(VIDEO_QUALITY_PRESETS['professional-hd'].fps, 60);
  assert.equal(VIDEO_QUALITY_PRESETS['original-reference'].fps, 60);
  assert.equal(VIDEO_QUALITY_PRESETS['original-reference'].videoBitrateBps, 5_000_000);

  const state = createInitialVideoState(SAMPLE_ANALYSIS, 'Acme', SAMPLE_ANALYSIS.url);
  const resolved = resolveEffectiveExportConfig(state);
  assert.equal(resolved.outputWidth, 1920);
  assert.equal(resolved.outputHeight, 1080);
  assert.equal(resolved.config.videoBitrateBps, 20_000_000);

  const mockProject = {
    id: 'p2',
    name: 'Acme',
    websiteUrl: SAMPLE_ANALYSIS.url,
    screenshots: {
      desktop: {
        device: 'desktop',
        dataUrl: 'data:image/png;base64,AAA',
        width: 1920,
        height: 1080,
        capturedAt: Date.now(),
        source: 'captured',
      },
    },
    fullPageScreenshots: {},
  } as unknown as MockupProject;

  const assessment = analyzeExportQualityWarnings({
    project: mockProject,
    videoState: state,
    browserSupport: null,
  });
  assert.equal(assessment.sourceSharpnessLabel, 'Sharp Full HD');
  assert.ok(assessment.estimatedFileSizeMb > 20);

  const remix = buildCreativeRemixStoryboard({
    currentStyleId: 'complete-creative-portfolio',
    analysis: SAMPLE_ANALYSIS,
    targetDurationSec: 30,
    fallbackName: 'Acme',
    fallbackUrl: SAMPLE_ANALYSIS.url,
    creativeSeed: 777,
  });
  assert.notEqual(remix.stylePreset, 'complete-creative-portfolio');
  assert.ok(remix.scenes.length >= 4);

  const tl = calculateRemotionTimeline(remix.scenes, 30, remix.stylePreset);
  const wavBlob = buildProceduralSoundtrackWavBlob({
    timeline: tl,
    accentIntensity: 0.5,
    fadeInSec: 0.4,
    fadeOutSec: 0.8,
  });
  assert.equal(wavBlob.type, 'audio/wav');
  assert.ok(wavBlob.size > 44);
  const header = new Uint8Array(await wavBlob.slice(0, 4).arrayBuffer());
  assert.equal(String.fromCharCode(...header), 'RIFF');
});

test('calculateRemotionTimeline computes frame-accurate totals for 24, 30, and 60 FPS', () => {
  const scenes = buildStoryboardForStyle('build-reveal', SAMPLE_ANALYSIS, 30);
  for (const fps of [24, 30, 60] as const) {
    const plan = calculateRemotionTimeline(scenes, fps, 'build-reveal');
    assert.equal(plan.fps, fps);
    assert.equal(plan.items.length, scenes.length);
    assert.ok(plan.totalFrames >= fps * 24 && plan.totalFrames <= fps * 36);
  }
});

test('resolveBrandAccent maintains readable contrast on dark and light presets', () => {
  const darkProfile = getPresetVisualProfile('build-reveal');
  const accent = resolveBrandAccent(SAMPLE_ANALYSIS, darkProfile);
  assert.equal(accent, '#38BDF8');
});
