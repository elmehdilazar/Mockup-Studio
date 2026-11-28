import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createNewProject,
  normalizeHydratedProject,
  safeJsonParse,
} from './projectStorage';

test('safeJsonParse handles valid JSON, malformed JSON, empty strings, and null safely', () => {
  assert.deepEqual(safeJsonParse('{"ok":true}', { ok: false }), { ok: true });
  assert.deepEqual(safeJsonParse('{broken json', { ok: false }), { ok: false });
  assert.deepEqual(safeJsonParse('', ['fallback']), ['fallback']);
  assert.deepEqual(safeJsonParse(null, 42), 42);
});

test('normalizeHydratedProject isolates malformed/null/missing-id records by returning null', () => {
  assert.equal(normalizeHydratedProject(null), null);
  assert.equal(normalizeHydratedProject(undefined), null);
  assert.equal(normalizeHydratedProject('corrupted-string'), null);
  assert.equal(normalizeHydratedProject({}), null);
  assert.equal(normalizeHydratedProject({ id: '   ' }), null);
});

test('normalizeHydratedProject upgrades legacy schemas with NaN/null fields without losing original screenshots', () => {
  const rawLegacy = {
    id: 'legacy-proj-01',
    name: 'Client Architecture Site',
    websiteUrl: 'https://example.com',
    templateId: 'deleted-nonexistent-template',
    devices: {
      desktop: { x: Number.NaN, y: null, scale: undefined, visible: true, finish: 'invalid' },
      // laptop, tablet, smartphone missing completely
    },
    screenshots: {
      desktop: {
        device: 'desktop',
        dataUrl: 'data:image/png;base64,AAAA',
        width: Number.NaN,
        height: 1080,
        source: 'captured',
        capturedAt: 1700000000000,
      },
      smartphone: {
        // corrupted screenshot missing dataUrl -> safely dropped without crashing
        device: 'smartphone',
        dataUrl: '',
      },
    },
    background: {
      type: 'broken-type',
      color: null,
      opacity: Number.NaN,
    },
    captureSettings: {
      viewports: {
        desktop: { width: 0, height: null },
      },
      delayMs: Number.NaN,
    },
    videoState: {
      stylePreset: 'cinematic-responsive-morph-pro',
      resolution: 'obsolete-res',
      analysis: {
        siteName: 'Client Site',
        domain: 'example.com',
        // brandColors, typography, sections missing completely
      },
      scenes: [
        { id: 'scene-1', name: 'Intro', durationSec: Number.NaN },
        { notAScene: true },
      ],
    },
  };

  const normalized = normalizeHydratedProject(rawLegacy);
  assert.ok(normalized);
  assert.equal(normalized.id, 'legacy-proj-01');
  assert.equal(normalized.name, 'Client Architecture Site');
  // All 4 devices guaranteed with finite numbers
  for (const kind of ['desktop', 'laptop', 'tablet', 'smartphone'] as const) {
    assert.ok(Number.isFinite(normalized.devices[kind].x));
    assert.ok(Number.isFinite(normalized.devices[kind].y));
    assert.ok(Number.isFinite(normalized.devices[kind].scale));
    assert.ok(normalized.devices[kind].scale > 0);
  }
  // Original valid screenshot preserved verbatim
  assert.equal(normalized.screenshots.desktop?.dataUrl, 'data:image/png;base64,AAAA');
  assert.equal(normalized.screenshots.desktop?.width, 1920);
  assert.equal(normalized.screenshots.smartphone, undefined);
  // Valid viewport dimensions restored
  assert.ok(normalized.captureSettings.viewports.desktop.width >= 320);
  assert.ok(normalized.captureSettings.viewports.desktop.height >= 240);
  // Valid videoState analysis & scenes restored
  assert.ok(normalized.videoState);
  assert.equal(normalized.videoState?.resolution, '1080p');
  assert.equal(normalized.videoState?.scenes.length, 1);
  assert.ok(Number.isFinite(normalized.videoState?.scenes[0].durationSec));
  assert.ok(normalized.videoState?.analysis?.brandColors.accent);
  assert.ok(normalized.videoState?.analysis?.typography.headingFont);
  assert.ok(Array.isArray(normalized.videoState?.analysis?.sections));
});

test('normalizeHydratedProject is idempotent on already-valid projects', () => {
  const fresh = createNewProject('Studio Portfolio', 'https://veloris.studio');
  const first = normalizeHydratedProject(fresh);
  assert.ok(first);
  const second = normalizeHydratedProject(first);
  assert.deepEqual(second, first);
});
