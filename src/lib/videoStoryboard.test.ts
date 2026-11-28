import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addSceneToStoryboard,
  applyEasing,
  buildStoryboardForStyle,
  computeMultiSegmentVisibleSlices,
  getTotalDurationSec,
  regenerateSingleScene,
  removeSceneById,
  reorderScenes,
  resolveActiveSceneAtTime,
  scaleScenesToDuration,
  VIDEO_STYLE_PRESETS,
} from './videoStoryboard';
import type { WebsiteAnalysis } from '../types/video';

const SAMPLE_ANALYSIS: WebsiteAnalysis = {
  url: 'https://example.org/',
  domain: 'example.org',
  siteName: 'Example Studio',
  title: 'Example Studio — Digital Craft',
  tagline: 'Modern web design systems',
  logoText: 'Example Studio',
  brandColors: {
    primary: '#2563EB',
    secondary: '#1D4ED8',
    accent: '#38BDF8',
    background: '#0F1117',
    surface: '#181B24',
    text: '#F8FAFC',
    swatches: ['#2563EB', '#38BDF8', '#0F1117'],
  },
  typography: {
    headingFont: 'Plus Jakarta Sans',
    bodyFont: 'Inter',
    heroHeadline: 'Build Remarkable Digital Products',
    heroSubheadline: 'Design systems crafted for modern teams',
  },
  navLinks: ['Work', 'Studio', 'Contact'],
  ctaButtons: ['Start Project', 'View Work'],
  sections: [
    { id: 's1', kind: 'hero', title: 'Hero', summary: 'Top hero', y: 0, height: 900, yPct: 0, heightPct: 0.15, elementCount: 6 },
    { id: 's2', kind: 'features', title: 'Capabilities', summary: 'Core offerings', y: 900, height: 1200, yPct: 0.15, heightPct: 0.2, elementCount: 8 },
    { id: 's3', kind: 'footer', title: 'Footer', summary: 'Closing', y: 5200, height: 800, yPct: 0.86, heightPct: 0.14, elementCount: 5 },
  ],
  cardTitles: ['Design Systems', 'Motion Direction'],
  galleryImageCount: 4,
  hasFooter: true,
  documentHeight: 6000,
  viewportWidth: 1920,
  visualTone: 'dark-tech',
  recommendedStyle: 'build-reveal',
  extractionQuality: 'full-semantic',
  analyzedAt: Date.now(),
};

test('default Creative Website Build & Reveal 30s storyboard matches canonical 6-scene structure', () => {
  const scenes = buildStoryboardForStyle('build-reveal', SAMPLE_ANALYSIS, 30);
  assert.equal(scenes.length, 6);
  assert.equal(getTotalDurationSec(scenes), 30);
  assert.deepEqual(
    scenes.map((s) => s.durationSec),
    [3, 5, 7, 6, 5, 4]
  );
  assert.deepEqual(
    scenes.map((s) => s.component),
    [
      'CinematicProjectIntro',
      'WebsiteBuildReveal',
      'HeroSectionReveal',
      'WebsiteScroll',
      'ResponsiveShowcase',
      'MultiDeviceFinalReveal',
    ]
  );
  assert.equal(scenes[0].overlayTitle, 'Example Studio');
});

test('all 6 video style presets scale accurately to 10s, 15s, 30s, 45s, 60s, and custom durations', () => {
  for (const preset of VIDEO_STYLE_PRESETS) {
    for (const target of [10, 15, 30, 45, 60, 22]) {
      const scenes = buildStoryboardForStyle(preset.id, SAMPLE_ANALYSIS, target);
      assert.ok(scenes.length >= 5, `${preset.id} should have >= 5 scenes`);
      const total = getTotalDurationSec(scenes);
      assert.ok(
        Math.abs(total - target) <= 0.2,
        `${preset.id} @ ${target}s summed to ${total}s`
      );
    }
  }
});

test('scene editing operations (reorder, regenerate single, add, remove, rescale) maintain integrity', () => {
  const base = buildStoryboardForStyle('agency-portfolio', SAMPLE_ANALYSIS, 30);
  const reordered = reorderScenes(base, 0, 2);
  assert.equal(reordered[2].id, base[0].id);
  assert.deepEqual(reordered.map((s) => s.sceneNumber), [1, 2, 3, 4, 5, 6]);

  const targetId = base[2].id;
  const regenerated = regenerateSingleScene(base, targetId, SAMPLE_ANALYSIS);
  assert.notEqual(regenerated[2].component, base[2].component);
  assert.equal(regenerated[0].component, base[0].component);
  assert.equal(regenerated[5].component, base[5].component);

  const added = addSceneToStoryboard(base, SAMPLE_ANALYSIS, 'agency-portfolio');
  assert.equal(added.length, 7);

  const removed = removeSceneById(added, added[6].id);
  assert.equal(removed.length, 6);

  const rescaled = scaleScenesToDuration(removed, 15);
  assert.ok(Math.abs(getTotalDurationSec(rescaled) - 15) <= 0.2);
});

test('resolveActiveSceneAtTime returns accurate progress and transition blending', () => {
  const scenes = buildStoryboardForStyle('build-reveal', SAMPLE_ANALYSIS, 30);
  const t0 = resolveActiveSceneAtTime(scenes, 1.5);
  assert.ok(t0);
  assert.equal(t0.sceneIndex, 0);
  assert.equal(t0.inTransition, false);
  assert.ok(Math.abs(t0.localProgress - 0.5) < 0.01);

  const tTrans = resolveActiveSceneAtTime(scenes, 3.2);
  assert.ok(tTrans);
  assert.equal(tTrans.sceneIndex, 1);
  assert.equal(tTrans.inTransition, true);
  assert.equal(tTrans.previousScene?.id, scenes[0].id);
  assert.ok(tTrans.transitionProgress > 0 && tTrans.transitionProgress < 1);
});

test('computeMultiSegmentVisibleSlices composites >4000px segments seamlessly across boundaries', () => {
  // 3 segments totaling 12000px (each <= 4000px)
  const segments = [
    { width: 1920, height: 4000, offsetY: 0 },
    { width: 1920, height: 4000, offsetY: 4000 },
    { width: 1920, height: 4000, offsetY: 8000 },
  ];

  // Viewport spanning the boundary between segment 0 and segment 1 (y = 3500..4580)
  const boundarySlices = computeMultiSegmentVisibleSlices(segments, 3500, 1080);
  assert.equal(boundarySlices.length, 2);
  assert.equal(boundarySlices[0].segmentIndex, 0);
  assert.equal(boundarySlices[0].srcY, 3500);
  assert.equal(boundarySlices[0].srcHeight, 500);
  assert.equal(boundarySlices[1].segmentIndex, 1);
  assert.equal(boundarySlices[1].srcY, 0);
  assert.equal(boundarySlices[1].srcHeight, 580);
  assert.ok(
    Math.abs(boundarySlices[0].destHeightFraction + boundarySlices[1].destHeightFraction - 1) <
      0.001
  );

  // Clamped bottom scroll lands cleanly at the footer of segment 2
  const footerSlices = computeMultiSegmentVisibleSlices(segments, 15000, 1080);
  assert.equal(footerSlices.length, 1);
  assert.equal(footerSlices[0].segmentIndex, 2);
  assert.equal(footerSlices[0].srcY, 4000 - 1080);
  assert.equal(footerSlices[0].srcHeight, 1080);
});

test('applyEasing produces monotonic bounded curves', () => {
  for (const curve of ['expo-out', 'cubic-in-out', 'quint-out', 'smooth-spring'] as const) {
    assert.equal(applyEasing(0, curve), 0);
    assert.equal(applyEasing(1, curve), 1);
    const mid = applyEasing(0.5, curve);
    assert.ok(mid > 0.2 && mid < 1.2);
  }
});
