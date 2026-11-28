import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveCaptureApiBaseUrl } from './captureClient';
import { CAPTURE_RUNTIME_DEFAULTS, discoverChromiumExecutable } from '../../server/captureService';

test('resolveCaptureApiBaseUrl defaults cleanly to relative same-origin path when unset or placeholder', () => {
  assert.equal(resolveCaptureApiBaseUrl(undefined), '');
  assert.equal(resolveCaptureApiBaseUrl(''), '');
  assert.equal(resolveCaptureApiBaseUrl('   '), '');
  assert.equal(resolveCaptureApiBaseUrl('MY_CAPTURE_API_URL'), '');
  assert.equal(resolveCaptureApiBaseUrl('not-a-valid-url'), '');
  assert.equal(resolveCaptureApiBaseUrl('javascript:alert(1)'), '');
});

test('resolveCaptureApiBaseUrl normalizes valid external https/http API base URLs', () => {
  assert.equal(
    resolveCaptureApiBaseUrl('https://capture.example.com/'),
    'https://capture.example.com'
  );
  assert.equal(
    resolveCaptureApiBaseUrl('https://capture.example.com/v1///'),
    'https://capture.example.com/v1'
  );
});

test('capture runtime defaults match safe concurrency (2) and timeout (60000ms) without env vars', () => {
  assert.equal(CAPTURE_RUNTIME_DEFAULTS.maxConcurrency, 2);
  assert.equal(CAPTURE_RUNTIME_DEFAULTS.timeoutMs, 60000);
});

test('discoverChromiumExecutable auto-detects Chromium without PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH', () => {
  const prev = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  delete process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  try {
    const detected = discoverChromiumExecutable();
    assert.ok(typeof detected === 'string' && detected.length > 0, 'Expected auto-detected Chromium binary');
  } finally {
    if (prev !== undefined) {
      process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH = prev;
    }
  }
});
