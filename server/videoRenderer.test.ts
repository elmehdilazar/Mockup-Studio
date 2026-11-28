import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  appendFramesToRenderSession,
  deleteRenderedVideoSession,
  finalizeVideoRenderSession,
  getRenderedVideoFile,
  inspectContainerOnDisk,
  startVideoRenderSession,
} from './videoRenderer';

function generateSampleJpeg(width: number, height: number, color: string): Buffer {
  return execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      `color=c=${color}:s=${width}x${height}:d=0.04`,
      '-frames:v',
      '1',
      '-f',
      'image2pipe',
      '-vcodec',
      'mjpeg',
      'pipe:1',
    ],
    { maxBuffer: 10 * 1024 * 1024 }
  );
}

test('videoRenderer encodes and validates a real 1280x720 30fps H.264 MP4 via ffprobe and 3-point decode', async () => {
  const frameA = generateSampleJpeg(1280, 720, '#1d4ed8');
  const frameB = generateSampleJpeg(1280, 720, '#10b981');
  const totalFrames = 60; // 2 seconds at 30fps

  const session = startVideoRenderSession({
    width: 1280,
    height: 720,
    fps: 30,
    format: 'mp4',
    totalFrames,
    projectSlug: 'unit-test-verify',
    sfxEnabled: true,
  });

  try {
    const batch: Buffer[] = [];
    for (let i = 0; i < totalFrames; i++) {
      batch.push(i < 30 ? frameA : frameB);
    }
    const progress = await appendFramesToRenderSession(session.jobId, batch);
    assert.equal(progress.framesReceived, totalFrames);

    const artifact = await finalizeVideoRenderSession(session.jobId);
    assert.equal(artifact.width, 1280);
    assert.equal(artifact.height, 720);
    assert.equal(artifact.fps, 30);
    assert.equal(artifact.exitCode, 0);
    assert.ok(artifact.fileSizeBytes > 5000, 'Expected real non-trivial MP4 size');
    assert.ok(artifact.probe?.valid, 'Expected server FFprobe validation to pass');
    assert.equal(artifact.probe?.videoCodec, 'h264');
    assert.equal(artifact.probe?.pixelFormat, 'yuv420p');
    assert.equal(artifact.probe?.decodedCheckpoints.startOk, true);
    assert.equal(artifact.probe?.decodedCheckpoints.middleOk, true);
    assert.equal(artifact.probe?.decodedCheckpoints.endOk, true);
    assert.ok(artifact.probe?.mp4Boxes.includes('ftyp'));
    assert.ok(artifact.probe?.mp4Boxes.includes('moov'));
    assert.ok(artifact.probe?.mp4Boxes.includes('mdat'));

    const served = getRenderedVideoFile(session.jobId);
    assert.ok(served, 'Expected rendered file to remain available for download');
    assert.equal(served.sizeBytes, artifact.fileSizeBytes);
    assert.equal(served.mimeType, 'video/mp4');

    // Verify inspectContainerOnDisk catches truncation on a truncated copy
    const truncatedPath = path.join(os.tmpdir(), `truncated-${session.jobId}.mp4`);
    try {
      const fullBytes = fs.readFileSync(served.filePath);
      fs.writeFileSync(truncatedPath, fullBytes.subarray(0, Math.min(10240, fullBytes.length - 2048)));
      const truncCheck = inspectContainerOnDisk(truncatedPath, 'mp4');
      assert.equal(truncCheck.valid, false);
    } finally {
      fs.rmSync(truncatedPath, { force: true });
    }
  } finally {
    deleteRenderedVideoSession(session.jobId);
  }
});
