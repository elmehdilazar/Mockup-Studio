import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeAndValidateUrl,
  isBlockedIp,
  assertSafePublicUrl,
  UrlValidationError,
} from './urlSecurity';

test('normalizeAndValidateUrl accepts valid http/https URLs and prepends https when omitted', () => {
  const u1 = normalizeAndValidateUrl('https://example.com/path?a=1');
  assert.equal(u1.href, 'https://example.com/path?a=1');

  const u2 = normalizeAndValidateUrl('apple.com');
  assert.equal(u2.href, 'https://apple.com/');
});

test('normalizeAndValidateUrl rejects unsafe protocols and credentials', () => {
  assert.throws(() => normalizeAndValidateUrl('javascript:alert(1)'), UrlValidationError);
  assert.throws(() => normalizeAndValidateUrl('file:///etc/passwd'), UrlValidationError);
  assert.throws(() => normalizeAndValidateUrl('ftp://example.com'), UrlValidationError);
  assert.throws(() => normalizeAndValidateUrl('https://user:pass@example.com'), UrlValidationError);
});

test('normalizeAndValidateUrl blocks localhost and cloud metadata hostnames', () => {
  assert.throws(() => normalizeAndValidateUrl('http://localhost:3000'), UrlValidationError);
  assert.throws(() => normalizeAndValidateUrl('http://metadata.google.internal'), UrlValidationError);
  assert.throws(() => normalizeAndValidateUrl('http://169.254.169.254/latest/meta-data/'), UrlValidationError);
});

test('isBlockedIp correctly classifies private, loopback, metadata, and public IPs', () => {
  assert.equal(isBlockedIp('127.0.0.1'), true);
  assert.equal(isBlockedIp('10.0.0.5'), true);
  assert.equal(isBlockedIp('172.16.0.1'), true);
  assert.equal(isBlockedIp('192.168.1.10'), true);
  assert.equal(isBlockedIp('169.254.169.254'), true);
  assert.equal(isBlockedIp('100.64.0.1'), true);
  assert.equal(isBlockedIp('0.0.0.0'), true);
  assert.equal(isBlockedIp('::1'), true);
  assert.equal(isBlockedIp('fe80::1'), true);
  assert.equal(isBlockedIp('fc00::1'), true);
  assert.equal(isBlockedIp('::ffff:127.0.0.1'), true);
  assert.equal(isBlockedIp('::ffff:7f00:1'), true);

  assert.equal(isBlockedIp('93.184.216.34'), false);
  assert.equal(isBlockedIp('1.1.1.1'), false);
  assert.equal(isBlockedIp('2606:2800:220:1:248:1893:25c8:1946'), false);
});

test('assertSafePublicUrl validates DNS resolution against SSRF rebinding', async () => {
  const ok = await assertSafePublicUrl('https://example.com', async () => [
    { address: '93.184.216.34' },
  ]);
  assert.equal(ok.url.hostname, 'example.com');
  assert.deepEqual(ok.addresses, ['93.184.216.34']);

  await assert.rejects(
    () =>
      assertSafePublicUrl('https://evil-rebind.example', async () => [
        { address: '10.0.0.12' },
      ]),
    (err: unknown) => err instanceof UrlValidationError && err.code === 'SSRF_BLOCKED_DNS'
  );
});
