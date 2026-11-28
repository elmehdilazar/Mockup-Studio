import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectTextErrorPayload,
  inspectVideoBinaryBytes,
  parseMp4TopLevelBoxes,
} from './videoContainerInspector';
import { assembleVerifiedBinaryChunks } from './videoArtifactVerifier';

function buildMp4Box(type: string, payloadBytes: Uint8Array): Uint8Array {
  const totalSize = 8 + payloadBytes.byteLength;
  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);
  view.setUint32(0, totalSize, false);
  for (let i = 0; i < 4; i++) {
    out[4 + i] = type.charCodeAt(i);
  }
  out.set(payloadBytes, 8);
  return out;
}

test('inspectVideoBinaryBytes accepts valid ftyp+moov+mdat MP4 respecting Uint8Array byteOffset', () => {
  const ftyp = buildMp4Box('ftyp', new Uint8Array(24));
  const moov = buildMp4Box('moov', new Uint8Array(512));
  const mdat = buildMp4Box('mdat', new Uint8Array(2048));
  const combined = assembleVerifiedBinaryChunks([ftyp, moov, mdat]);

  // Wrap inside a larger ArrayBuffer with leading/trailing padding to verify byteOffset/byteLength handling
  const padded = new Uint8Array(combined.byteLength + 64);
  padded.fill(0xaa);
  padded.set(combined, 32);
  const slicedView = new Uint8Array(padded.buffer, 32, combined.byteLength);

  const result = inspectVideoBinaryBytes(slicedView, 'mp4', 1024);
  assert.equal(result.valid, true);
  assert.equal(result.detectedPayloadKind, 'mp4');
  assert.deepEqual(result.boxes, ['ftyp', 'moov', 'mdat']);
  assert.equal(result.truncated, false);
});

test('inspectVideoBinaryBytes immediately rejects 10.1 KB HTML auth/proxy page masquerading as MP4', () => {
  const html =
    '<!DOCTYPE html><html><head><title>Sign in</title></head><body>' +
    'x'.repeat(10300) +
    '</body></html>';
  const bytes = new TextEncoder().encode(html);

  assert.equal(detectTextErrorPayload(bytes), 'html');
  const result = inspectVideoBinaryBytes(bytes, 'mp4', 1024);
  assert.equal(result.valid, false);
  assert.equal(result.detectedPayloadKind, 'html');
  assert.match(result.reason || '', /HTML/i);
});

test('inspectVideoBinaryBytes immediately rejects JSON error response masquerading as MP4', () => {
  const json = JSON.stringify({
    error: 'Rendered video file not found or expired.',
    code: 'VIDEO_NOT_FOUND',
  });
  const bytes = new TextEncoder().encode(json);

  assert.equal(detectTextErrorPayload(bytes), 'json');
  const result = inspectVideoBinaryBytes(bytes, 'mp4', 16);
  assert.equal(result.valid, false);
  assert.equal(result.detectedPayloadKind, 'json');
});

test('inspectVideoBinaryBytes rejects truncated MP4 where mdat exceeds actual buffer length', () => {
  const ftyp = buildMp4Box('ftyp', new Uint8Array(24));
  const moov = buildMp4Box('moov', new Uint8Array(512));
  const mdat = buildMp4Box('mdat', new Uint8Array(2048));
  const full = assembleVerifiedBinaryChunks([ftyp, moov, mdat]);
  const truncated = full.subarray(0, full.byteLength - 500);

  const parsed = parseMp4TopLevelBoxes(truncated);
  assert.equal(parsed.truncated, true);

  const result = inspectVideoBinaryBytes(truncated, 'mp4', 1024);
  assert.equal(result.valid, false);
  assert.equal(result.truncated, true);
});

test('inspectVideoBinaryBytes rejects MP4 missing moov atom (unfinalized recording)', () => {
  const ftyp = buildMp4Box('ftyp', new Uint8Array(24));
  const mdat = buildMp4Box('mdat', new Uint8Array(2048));
  const unfinalized = assembleVerifiedBinaryChunks([ftyp, mdat]);

  const result = inspectVideoBinaryBytes(unfinalized, 'mp4', 1024);
  assert.equal(result.valid, false);
  assert.equal(result.hasMoov, false);
  assert.match(result.reason || '', /moov/i);
});

test('assembleVerifiedBinaryChunks preserves exact bytes across subarray views', () => {
  const backing = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const viewA = backing.subarray(2, 5); // [2, 3, 4]
  const viewB = backing.subarray(6, 9); // [6, 7, 8]
  const merged = assembleVerifiedBinaryChunks([viewA, viewB]);
  assert.deepEqual(Array.from(merged), [2, 3, 4, 6, 7, 8]);
});
