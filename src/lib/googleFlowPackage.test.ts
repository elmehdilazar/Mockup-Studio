import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import type { MockupProject } from '../types/mockup';
import type { WebsiteAnalysis } from '../types/video';
import {
  buildGoogleFlowCreativeBrief,
  buildGoogleFlowZipArchive,
  planCoordinatedAiClips,
  sanitizeGoogleFlowUrl,
} from './googleFlowPackage';
import {
  buildStoryboardForStyle,
  createInitialVideoState,
  DEFAULT_GOOGLE_FLOW_URL,
  VIDEO_STYLE_PRESETS,
} from './videoStoryboard';

function makeMockProject(overrides: {
  id: string;
  name: string;
  websiteUrl: string;
}): MockupProject {
  return {
    id: overrides.id,
    name: overrides.name,
    websiteUrl: overrides.websiteUrl,
    templateId: 'hero-trio',
    devices: {} as MockupProject['devices'],
    screenshots: {},
    background: {
      presetId: 'studio-dark',
      type: 'solid',
      color: '#09090B',
      gradientFrom: '#09090B',
      gradientTo: '#18181B',
      gradientAngle: 135,
      opacity: 1,
      shadowIntensity: 0.7,
      canvasPadding: 80,
    },
    captureSettings: {
      viewports: {
        desktop: { width: 1920, height: 1080 },
        laptop: { width: 1440, height: 900 },
        tablet: { width: 768, height: 1024 },
        smartphone: { width: 390, height: 844 },
      },
      fullPage: true,
      captureMode: 'fullPageAutoSplit',
      delayMs: 800,
    },
    exportSettings: {
      format: 'png',
      presetId: '1080p',
      width: 1920,
      height: 1080,
      aspectRatio: '16:9',
      quality: 0.95,
      transparent: false,
    },
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

const SITE_A_ANALYSIS: WebsiteAnalysis = {
  url: 'https://aurora-arch.example/',
  domain: 'aurora-arch.example',
  siteName: 'Aurora Architecture',
  title: 'Aurora Architecture — Minimalist Timber & Concrete',
  tagline: 'Bespoke Nordic architecture studio',
  logoText: 'Aurora',
  brandColors: {
    primary: '#C29D6B',
    secondary: '#2A2622',
    accent: '#E6D5B8',
    background: '#141210',
    surface: '#1F1C18',
    text: '#F7F4EF',
    swatches: ['#C29D6B', '#E6D5B8', '#141210'],
  },
  typography: {
    headingFont: 'Cormorant Garamond',
    bodyFont: 'Inter',
    heroHeadline: 'Spaces Shaped by Natural Light',
    heroSubheadline: 'Residential and cultural landmarks across Scandinavia',
  },
  navLinks: ['Projects', 'Studio', 'Journal', 'Contact'],
  ctaButtons: ['Explore Residences'],
  sections: [
    { id: 'a1', kind: 'hero', title: 'Nordic Pavilion Hero', summary: 'Hero', y: 0, height: 900, yPct: 0, heightPct: 0.2, elementCount: 5 },
    { id: 'a2', kind: 'gallery', title: 'Selected Works', summary: 'Portfolio', y: 900, height: 1400, yPct: 0.2, heightPct: 0.35, elementCount: 9 },
    { id: 'a3', kind: 'footer', title: 'Oslo & Copenhagen Studios', summary: 'Footer', y: 4000, height: 600, yPct: 0.85, heightPct: 0.15, elementCount: 4 },
  ],
  cardTitles: ['Fjord House', 'Kanso Museum'],
  galleryImageCount: 8,
  hasFooter: true,
  documentHeight: 4600,
  viewportWidth: 1920,
  visualTone: 'editorial-light',
  recommendedStyle: 'luxury-brand',
  extractionQuality: 'full-semantic',
  analyzedAt: Date.now(),
};

const SITE_B_ANALYSIS: WebsiteAnalysis = {
  url: 'https://quantumpulse.example/',
  domain: 'quantumpulse.example',
  siteName: 'QuantumPulse Cloud',
  title: 'QuantumPulse — Real-Time Telemetry API',
  tagline: 'Sub-millisecond observability for distributed systems',
  logoText: 'QuantumPulse',
  brandColors: {
    primary: '#00E5FF',
    secondary: '#0B1120',
    accent: '#7C3AED',
    background: '#050816',
    surface: '#0F172A',
    text: '#F8FAFC',
    swatches: ['#00E5FF', '#7C3AED', '#050816'],
  },
  typography: {
    headingFont: 'Space Grotesk',
    bodyFont: 'JetBrains Mono',
    heroHeadline: 'Trace Every Microservice in Real Time',
    heroSubheadline: 'Zero-overhead telemetry pipelines at planet scale',
  },
  navLinks: ['Platform', 'Docs', 'Pricing', 'Sign In'],
  ctaButtons: ['Deploy Agent'],
  sections: [
    { id: 'b1', kind: 'hero', title: 'Live Trace Topology', summary: 'Hero', y: 0, height: 900, yPct: 0, heightPct: 0.2, elementCount: 7 },
    { id: 'b2', kind: 'features', title: 'Streaming Metrics Engine', summary: 'Features', y: 900, height: 1200, yPct: 0.2, heightPct: 0.3, elementCount: 12 },
  ],
  cardTitles: ['Distributed Tracing', 'Edge Alerts'],
  galleryImageCount: 2,
  hasFooter: true,
  documentHeight: 4200,
  viewportWidth: 1920,
  visualTone: 'dark-tech',
  recommendedStyle: 'cinematic-tech',
  extractionQuality: 'full-semantic',
  analyzedAt: Date.now(),
};

test('all 21 creative styles are registered and produce tailored briefs', () => {
  assert.equal(VIDEO_STYLE_PRESETS.length, 21);
  const ids = VIDEO_STYLE_PRESETS.map((p) => p.id);
  for (const expected of [
    'cinematic-responsive-morph-pro',
    'build-reveal',
    'agency-portfolio',
    'apple-product',
    'behance-case-study',
    'minimal-editorial',
    'cinematic-dark',
    'cinematic-tech',
    'corporate-clean',
    'responsive-transform',
    'luxury-brand',
    'complete-creative-portfolio',
  ] as const) {
    assert.ok(ids.includes(expected), `Missing creative style: ${expected}`);
  }

  const project = makeMockProject({
    id: 'p-1',
    name: 'Aurora Architecture',
    websiteUrl: 'https://aurora-arch.example/',
  });

  const concepts = new Set<string>();
  for (const style of VIDEO_STYLE_PRESETS) {
    const state = {
      ...createInitialVideoState(SITE_A_ANALYSIS, project.name, project.websiteUrl),
      stylePreset: style.id,
      scenes: buildStoryboardForStyle(style.id, SITE_A_ANALYSIS, 30, project.name, project.websiteUrl),
    };
    const brief = buildGoogleFlowCreativeBrief(project, state);
    assert.ok(brief.scenePrompts.length >= 5, `${style.id} should have >= 5 scene prompts`);
    assert.ok(brief.creativeConcept.includes(style.name));
    concepts.add(brief.creativeConcept);
  }
  assert.equal(concepts.size, 21, 'All 21 styles must produce distinct creative concepts');
});

test('different websites produce website-tailored prompts with authentic brand details', () => {
  const projA = makeMockProject({ id: 'a', name: 'Aurora Architecture', websiteUrl: 'https://aurora-arch.example/' });
  const projB = makeMockProject({ id: 'b', name: 'QuantumPulse Cloud', websiteUrl: 'https://quantumpulse.example/' });

  const stateA = {
    ...createInitialVideoState(SITE_A_ANALYSIS, projA.name, projA.websiteUrl),
    stylePreset: 'build-reveal' as const,
    scenes: buildStoryboardForStyle('build-reveal', SITE_A_ANALYSIS, 30, projA.name, projA.websiteUrl),
  };
  const stateB = {
    ...createInitialVideoState(SITE_B_ANALYSIS, projB.name, projB.websiteUrl),
    stylePreset: 'build-reveal' as const,
    scenes: buildStoryboardForStyle('build-reveal', SITE_B_ANALYSIS, 30, projB.name, projB.websiteUrl),
  };

  const briefA = buildGoogleFlowCreativeBrief(projA, stateA);
  const briefB = buildGoogleFlowCreativeBrief(projB, stateB);

  assert.notEqual(briefA.creativeConcept, briefB.creativeConcept);
  assert.ok(briefA.scenePrompts[1].prompt.includes('Stylized creative reconstruction'));
  assert.ok(briefA.scenePrompts[0].prompt.includes('#C29D6B'));
  assert.ok(briefA.scenePrompts[0].prompt.includes('Cormorant Garamond'));
  assert.ok(briefB.scenePrompts[0].prompt.includes('#00E5FF'));
  assert.ok(briefB.scenePrompts[0].prompt.includes('Space Grotesk'));
  assert.ok(briefA.scenePrompts[briefA.scenePrompts.length - 1].prompt.includes('aurora-arch.example'));
  assert.ok(briefB.scenePrompts[briefB.scenePrompts.length - 1].prompt.includes('quantumpulse.example'));
});

test('planCoordinatedAiClips respects gemini-omni-1.2-flash 3s..10s limits across 15s, 30s, 45s, and 60s', () => {
  const proj = makeMockProject({ id: 'b', name: 'QuantumPulse Cloud', websiteUrl: 'https://quantumpulse.example/' });

  for (const target of [15, 30, 45, 60] as const) {
    const state = {
      ...createInitialVideoState(SITE_B_ANALYSIS, proj.name, proj.websiteUrl),
      targetDurationSec: target,
      scenes: buildStoryboardForStyle('build-reveal', SITE_B_ANALYSIS, target, proj.name, proj.websiteUrl),
    };
    const brief = buildGoogleFlowCreativeBrief(proj, state);
    const clips = planCoordinatedAiClips(brief, {
      targetDurationSec: target,
      minClipDurationSec: 3,
      maxClipDurationSec: 10,
    });

    assert.ok(clips.length >= 2, `${target}s should plan multiple coordinated clips`);
    if (target >= 30) {
      assert.equal(clips.length, 6, `${target}s 6-scene presentation should plan 6 individual clips`);
    }
    const sum = clips.reduce((acc, c) => acc + c.durationSec, 0);
    assert.equal(sum, target, `Planned clips for ${target}s should sum exactly to ${target}s`);
    clips.forEach((clip, idx) => {
      assert.ok(clip.durationSec >= 3 && clip.durationSec <= 10, `Clip ${idx} duration ${clip.durationSec}s out of 3..10s range`);
      assert.equal(clip.useChainedPreviousInteraction, idx > 0);
      assert.ok(clip.prompt.length > 80);
    });
  }
});

test('buildGoogleFlowZipArchive packages storyboard, prompts, creative direction, and brand guidelines cleanly', async () => {
  const proj = makeMockProject({ id: 'a', name: 'Aurora Architecture', websiteUrl: 'https://aurora-arch.example/' });
  const state = createInitialVideoState(SITE_A_ANALYSIS, proj.name, proj.websiteUrl);
  const brief = buildGoogleFlowCreativeBrief(proj, state);

  const fakePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const { zip, fileList } = await buildGoogleFlowZipArchive({
    brief,
    binaryAssets: [
      { path: '05-start-frames/scene-01-start.png', data: fakePng },
      { path: '06-end-frames/scene-01-end.png', data: fakePng },
      { path: '07-mockups/multi-device-composition.png', data: fakePng },
      { path: '08-screenshots/desktop/desktop.png', data: fakePng },
    ],
  });

  const zipBytes = await zip.generateAsync({ type: 'uint8array' });
  const reloaded = await JSZip.loadAsync(zipBytes);

  for (const requiredFile of [
    '00-README-GOOGLE-FLOW-GUIDE.md',
    '01-creative-direction.md',
    '02-storyboard.md',
    '02-storyboard.json',
    '03-brand-guidelines.json',
    '04-prompts/all-scene-prompts.txt',
    '04-prompts/scene-01-prompt.txt',
    '04-prompts/scene-06-prompt.txt',
    '05-start-frames/scene-01-start.png',
    '07-mockups/multi-device-composition.png',
    '08-screenshots/desktop/desktop.png',
  ]) {
    assert.ok(fileList.includes(requiredFile), `Missing ${requiredFile} in fileList`);
    assert.ok(reloaded.file(requiredFile), `Missing ${requiredFile} in reloaded ZIP`);
  }

  const parsedStoryboard = JSON.parse(await reloaded.file('02-storyboard.json')!.async('string'));
  assert.equal(parsedStoryboard.scenes.length, state.scenes.length);
  assert.equal(parsedStoryboard.websiteName, 'Aurora Architecture');
});

test('sanitizeGoogleFlowUrl accepts valid HTTPS URLs and falls back on unsafe protocols', () => {
  assert.equal(sanitizeGoogleFlowUrl(''), DEFAULT_GOOGLE_FLOW_URL);
  assert.equal(sanitizeGoogleFlowUrl('javascript:alert(1)'), DEFAULT_GOOGLE_FLOW_URL);
  assert.equal(sanitizeGoogleFlowUrl('not-a-url'), DEFAULT_GOOGLE_FLOW_URL);
  assert.equal(
    sanitizeGoogleFlowUrl('https://labs.google/fx/tools/flow/project/123'),
    'https://labs.google/fx/tools/flow/project/123'
  );
});
