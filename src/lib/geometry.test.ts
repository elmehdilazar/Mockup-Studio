import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeScreenshotPlacement,
  computeCompositionBounds,
  computeExportFitTransform,
  buildExportFilename,
  getAspectDimensions,
  isValidPublicUrlInput,
} from './geometry';
import { TEMPLATES } from './templates';

test('computeScreenshotPlacement keeps hero top visible in cover mode and respects aspect ratio in contain mode', () => {
  const cover = computeScreenshotPlacement(
    1920,
    2400,
    { x: 24, y: 24, width: 912, height: 513 },
    'cover',
    0,
    0,
    1
  );
  assert.equal(cover.sx, 0);
  assert.equal(cover.sy, 0);
  assert.equal(cover.sWidth, 1920);
  assert.equal(cover.sHeight, 1080);

  const contain = computeScreenshotPlacement(
    1000,
    1000,
    { x: 0, y: 0, width: 800, height: 400 },
    'contain',
    0,
    0,
    1
  );
  assert.equal(contain.dWidth, 400);
  assert.equal(contain.dHeight, 400);
  assert.equal(contain.dx, 200);
  assert.equal(contain.dy, 0);
});

test('computeCompositionBounds and computeExportFitTransform prevent cropping across 4K and 1:1 exports', () => {
  const classic = TEMPLATES.find((t) => t.id === 'all-four-classic')!;
  const bounds = computeCompositionBounds(classic.devices);
  assert.ok(bounds !== null);
  assert.ok(bounds.width > 1000);
  assert.ok(bounds.height > 400);

  const fit4k = computeExportFitTransform(bounds, 3840, 2160, 0.06);
  const renderedRight = fit4k.offsetX + (bounds.x + bounds.width) * fit4k.scale;
  const renderedLeft = fit4k.offsetX + bounds.x * fit4k.scale;
  assert.ok(renderedLeft >= 0);
  assert.ok(renderedRight <= 3840);

  const fitSquare = computeExportFitTransform(bounds, 2048, 2048, 0.06);
  const sqTop = fitSquare.offsetY + bounds.y * fitSquare.scale;
  const sqBottom = fitSquare.offsetY + (bounds.y + bounds.height) * fitSquare.scale;
  assert.ok(sqTop >= 0);
  assert.ok(sqBottom <= 2048);
});

test('buildExportFilename formats clean domain slug and resolution tag', () => {
  assert.equal(buildExportFilename('https://wordpress.org/', '4k', 3840, 2160, 'png'), 'mockup-wordpress-org-4k.png');
  assert.equal(buildExportFilename('https://www.apple.com/iphone', '1080p', 1920, 1080, 'webp'), 'mockup-apple-com-1080p.webp');
  assert.equal(buildExportFilename('example.com', 'custom', 1600, 1200, 'jpeg'), 'mockup-example-com-1600x1200.jpeg');
});

test('getAspectDimensions computes accurate aspect dimensions and URL input validation checks protocol', () => {
  assert.deepEqual(getAspectDimensions(3840, '16:9'), { width: 3840, height: 2160 });
  assert.deepEqual(getAspectDimensions(2560, '4:3'), { width: 2560, height: 1920 });
  assert.deepEqual(getAspectDimensions(2000, '1:1'), { width: 2000, height: 2000 });
  assert.equal(isValidPublicUrlInput('https://apple.com'), true);
  assert.equal(isValidPublicUrlInput('wordpress.org'), true);
  assert.equal(isValidPublicUrlInput('javascript:alert(1)'), false);
});
