import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildScreenshotOnlyAnalysis,
  classifyVisualTone,
  extractDomainName,
  normalizeHexColor,
  recommendVideoStyle,
} from './websiteAnalyzer';

test('normalizeHexColor converts rgb/rgba/3-char hex cleanly and respects transparent fallback', () => {
  assert.equal(normalizeHexColor('#38f', '#000000'), '#3388FF');
  assert.equal(normalizeHexColor('rgb(37, 99, 235)', '#000000'), '#2563EB');
  assert.equal(normalizeHexColor('rgba(0, 0, 0, 0)', '#112233'), '#112233');
  assert.equal(normalizeHexColor('not-a-color', '#ABCDEF'), '#ABCDEF');
});

test('classifyVisualTone and recommendVideoStyle tailor style presets to website aesthetics', () => {
  assert.equal(
    classifyVisualTone({
      backgroundHex: '#09090B',
      primaryHex: '#3B82F6',
      headingFont: 'Inter',
      sectionCount: 5,
    }),
    'dark-tech'
  );
  assert.equal(recommendVideoStyle('dark-tech', 5, 2), 'cinematic-tech');

  assert.equal(
    classifyVisualTone({
      backgroundHex: '#FAF9F6',
      primaryHex: '#1F2937',
      headingFont: 'Playfair Display Serif',
      sectionCount: 4,
    }),
    'editorial-light'
  );
  assert.equal(recommendVideoStyle('editorial-light', 4, 2), 'minimal-editorial');
  assert.equal(recommendVideoStyle('vibrant-brand', 4, 8), 'premium-showcase');
  assert.equal(recommendVideoStyle('corporate-clean', 6, 2), 'build-reveal');
});

test('buildScreenshotOnlyAnalysis preserves honesty without fabricating nav/CTA elements', () => {
  const fallback = buildScreenshotOnlyAnalysis('https://wordpress.org/', 5400, 1920);
  assert.equal(fallback.extractionQuality, 'screenshot-only');
  assert.equal(fallback.domain, 'wordpress.org');
  assert.equal(fallback.siteName, 'Wordpress');
  assert.equal(fallback.navLinks.length, 0);
  assert.equal(fallback.ctaButtons.length, 0);
  assert.ok(fallback.extractionNote && fallback.extractionNote.includes('screenshots'));

  const parsed = extractDomainName('https://www.apple.com/iphone');
  assert.equal(parsed.domain, 'apple.com');
  assert.equal(parsed.siteName, 'Apple');
});
