import type { MockupProject } from '../types/mockup';
import {
  VIDEO_RESOLUTIONS,
  type VerifiedVideoRuntimeArtifact,
  type VideoExportStage,
  type VideoProjectState,
} from '../types/video';
import {
  abortVideoRenderApi,
  finalizeVideoRenderApi,
  sendRenderFramesChunkApi,
  startVideoRenderApi,
} from './videoClient';
import { buildVerifiedVideoRuntimeArtifact } from './videoArtifactVerifier';
import {
  createTransitionBuffers,
  preloadVideoMediaBank,
  renderVideoFrameAtTime,
  syncVeoVideoForTime,
  type LoadedVideoMediaBank,
} from './videoMotionEngine';
import { getTotalDurationSec } from './videoStoryboard';

export interface VideoRenderProgress {
  phase: VideoExportStage;
  currentFrame: number;
  totalFrames: number;
  percent: number;
  statusText: string;
}

function makeProjectSlug(name: string, websiteUrl: string): string {
  const raw =
    (websiteUrl || name || 'website-presentation')
      .replace(/^https?:\/\//i, '')
      .replace(/^www\./i, '')
      .split('/')[0] || name;
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'website-presentation'
  );
}

/**
 * Deterministic client-to-server FFmpeg render + binary validation pipeline.
 * State machine:
 *   preparing -> loading-assets -> rendering-frames -> encoding -> finalizing -> validating -> ready | failed
 *
 * Returns a VerifiedVideoRuntimeArtifact containing ONE verified Blob and Object URL
 * that serves as the single source of truth for both video preview and file download.
 */
export async function renderProjectVideoToServer(params: {
  project: MockupProject;
  videoState: VideoProjectState;
  bank?: LoadedVideoMediaBank | null;
  onProgress: (progress: VideoRenderProgress) => void;
  signal?: AbortSignal;
}): Promise<VerifiedVideoRuntimeArtifact> {
  const { project, videoState, onProgress, signal } = params;

  const spec = VIDEO_RESOLUTIONS[videoState.resolution] || VIDEO_RESOLUTIONS['1080p'];
  const fps = videoState.fps === 24 ? 24 : 30;
  const durationSec = Math.max(2, getTotalDurationSec(videoState.scenes));
  const totalFrames = Math.max(15, Math.round(durationSec * fps));
  const fmtUpper = videoState.format.toUpperCase();

  onProgress({
    phase: 'preparing',
    currentFrame: 0,
    totalFrames,
    percent: 2,
    statusText: 'Preparing export pipeline and FFmpeg session…',
  });

  if (signal?.aborted) {
    throw new DOMException('Video render cancelled.', 'AbortError');
  }

  onProgress({
    phase: 'loading-assets',
    currentFrame: 0,
    totalFrames,
    percent: 4,
    statusText: 'Loading high-resolution website captures and motion assets…',
  });

  const mediaBank =
    params.bank || (await preloadVideoMediaBank(project, videoState.scenes));

  if (signal?.aborted) {
    throw new DOMException('Video render cancelled.', 'AbortError');
  }

  const startRes = await startVideoRenderApi({
    width: spec.width,
    height: spec.height,
    fps,
    format: videoState.format,
    totalFrames,
    projectSlug: makeProjectSlug(project.name, project.websiteUrl),
    audioId: videoState.audioTrack?.audioId || null,
    audioVolume: videoState.audioTrack?.volume ?? 0.65,
    sfxEnabled: videoState.sfxEnabled,
  });

  const { jobId } = startRes;
  const canvas = document.createElement('canvas');
  canvas.width = spec.width;
  canvas.height = spec.height;
  // willReadFrequently keeps export buffer in CPU memory, avoiding GPU readback stalls
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  if (!ctx) {
    await abortVideoRenderApi(jobId);
    throw new Error('Unable to initialize 2D rendering canvas for video export.');
  }

  const scratch = createTransitionBuffers(spec.width, spec.height);
  const chunkSize = spec.width >= 3840 ? 4 : 10;
  const jpegQuality = spec.width >= 3840 ? 0.84 : 0.88;
  let frameChunk: string[] = [];
  let pendingUpload: Promise<unknown> = Promise.resolve();
  let finalized = false;

  try {
    onProgress({
      phase: 'rendering-frames',
      currentFrame: 0,
      totalFrames,
      percent: 6,
      statusText: `Rendering frame 0 / ${totalFrames} (${spec.width}×${spec.height})…`,
    });

    for (let i = 0; i < totalFrames; i++) {
      if (signal?.aborted) {
        await abortVideoRenderApi(jobId);
        throw new DOMException('Video render cancelled.', 'AbortError');
      }

      const timeSec = i / fps;
      await syncVeoVideoForTime(videoState, timeSec, mediaBank);

      renderVideoFrameAtTime({
        ctx,
        width: spec.width,
        height: spec.height,
        timeSec,
        videoState,
        bank: mediaBank,
        scratch,
      });

      const dataUrl = canvas.toDataURL('image/jpeg', jpegQuality);
      frameChunk.push(dataUrl);

      if (frameChunk.length >= chunkSize || i === totalFrames - 1) {
        await pendingUpload;
        const batchToSend = frameChunk;
        frameChunk = [];
        const sentCount = i + 1;

        pendingUpload = sendRenderFramesChunkApi(jobId, batchToSend, signal).then(() => {
          const pct = Math.min(82, Math.round(6 + (sentCount / totalFrames) * 76));
          onProgress({
            phase: sentCount >= totalFrames ? 'encoding' : 'rendering-frames',
            currentFrame: sentCount,
            totalFrames,
            percent: pct,
            statusText: `Rendering & encoding frame ${sentCount} / ${totalFrames} (${spec.width}×${spec.height})…`,
          });
        });

        await new Promise((resolve) => window.setTimeout(resolve, 0));
      }
    }

    await pendingUpload;

    onProgress({
      phase: 'finalizing',
      currentFrame: totalFrames,
      totalFrames,
      percent: 86,
      statusText: `Finalizing ${fmtUpper} container (moov faststart) and running FFprobe verification…`,
    });

    const artifact = await finalizeVideoRenderApi(jobId, signal);
    finalized = true;

    onProgress({
      phase: 'validating',
      currentFrame: totalFrames,
      totalFrames,
      percent: 91,
      statusText: `Transferring & validating complete ${fmtUpper} binary (${(artifact.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB)…`,
    });

    const verifiedRuntime = await buildVerifiedVideoRuntimeArtifact({
      artifact,
      signal,
      onFetchProgress: (loadedBytes, totalBytes) => {
        const ratio = totalBytes > 0 ? Math.min(1, loadedBytes / totalBytes) : 1;
        const pct = Math.min(98, Math.round(91 + ratio * 7));
        const loadedMb = (loadedBytes / (1024 * 1024)).toFixed(2);
        const totalMb = (totalBytes / (1024 * 1024)).toFixed(2);
        onProgress({
          phase: 'validating',
          currentFrame: totalFrames,
          totalFrames,
          percent: pct,
          statusText:
            ratio < 1
              ? `Verifying ${fmtUpper} binary stream (${loadedMb} / ${totalMb} MB)…`
              : `Decoding start, middle, and end frames to confirm playable ${fmtUpper}…`,
        });
      },
    });

    onProgress({
      phase: 'ready',
      currentFrame: totalFrames,
      totalFrames,
      percent: 100,
      statusText: `Validated ${fmtUpper} ready to preview and download.`,
    });

    return verifiedRuntime;
  } catch (err) {
    if (!finalized) {
      await abortVideoRenderApi(jobId);
    }
    throw err;
  }
}
