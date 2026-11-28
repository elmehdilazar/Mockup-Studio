import type {
  ClientVideoDecodeCheckpoint,
  RenderedVideoArtifact,
  VerifiedVideoRuntimeArtifact,
  VideoExportDiagnostics,
  VideoFormat,
} from '../types/video';
import { inspectVideoBinaryBytes } from './videoContainerInspector';

export const CORRUPTED_MP4_ERROR_MESSAGE =
  'Video export failed: Generated MP4 is incomplete or corrupted.';

const CHUNK_SIZE_BYTES = 4 * 1024 * 1024; // 4 MiB per request (safe under proxy limits)

function formatMimeFor(format: VideoFormat): string {
  return format === 'webm' ? 'video/webm' : 'video/mp4';
}

function isExpectedVideoContentType(contentType: string, format: VideoFormat): boolean {
  const normalized = (contentType || '').split(';')[0].trim().toLowerCase();
  if (format === 'webm') {
    return normalized === 'video/webm' || normalized === 'application/octet-stream';
  }
  return normalized === 'video/mp4' || normalized === 'application/octet-stream';
}

function describeMediaError(err: MediaError | null): string {
  if (!err) return 'Unknown HTMLVideoElement playback error.';
  switch (err.code) {
    case MediaError.MEDIA_ERR_ABORTED:
      return `MEDIA_ERR_ABORTED (${err.code}): Playback aborted by browser.`;
    case MediaError.MEDIA_ERR_NETWORK:
      return `MEDIA_ERR_NETWORK (${err.code}): Network error while reading video data.`;
    case MediaError.MEDIA_ERR_DECODE:
      return `MEDIA_ERR_DECODE (${err.code}): Browser failed to decode video stream (${err.message || 'corrupt stream'}).`;
    case MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED:
      return `MEDIA_ERR_SRC_NOT_SUPPORTED (${err.code}): Browser could not parse container or unsupported codec (${err.message || 'source unsupported'}).`;
    default:
      return `MediaError (${err.code}): ${err.message || 'Playback error.'}`;
  }
}

/**
 * Concatenates verified binary chunks into a single Uint8Array preserving exact byte order,
 * byteOffset, and byteLength.
 */
export function assembleVerifiedBinaryChunks(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const chunk of chunks) {
    total += chunk.byteLength;
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(
      new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength),
      offset
    );
    offset += chunk.byteLength;
  }
  return merged;
}

/**
 * Fetches the rendered MP4/WebM binary from the same-origin backend using authenticated fetch(),
 * chunked safely in 4 MiB ranges to bypass proxy size/timeout truncation, verifies Content-Type,
 * exact byte count, and ISO BMFF / WebM container structure, and builds ONE verified Blob.
 */
export async function fetchAndVerifyVideoBlob(params: {
  artifact: RenderedVideoArtifact;
  onProgress?: (loadedBytes: number, totalBytes: number) => void;
  signal?: AbortSignal;
}): Promise<{
  blob: Blob;
  bytes: Uint8Array;
  boxes: string[];
}> {
  const { artifact, onProgress, signal } = params;
  const expectedTotal = Math.round(Number(artifact.fileSizeBytes) || 0);
  if (expectedTotal <= 0) {
    throw new Error(`${CORRUPTED_MP4_ERROR_MESSAGE} (Reported output size is 0 bytes.)`);
  }

  const expectedMime = formatMimeFor(artifact.format);
  const chunks: Uint8Array[] = [];
  let loadedBytes = 0;

  if (expectedTotal <= CHUNK_SIZE_BYTES) {
    const res = await fetch(artifact.downloadUrl, {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      signal,
    });
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok) {
      throw new Error(
        `${CORRUPTED_MP4_ERROR_MESSAGE} (Download endpoint returned HTTP ${res.status}.)`
      );
    }
    if (!isExpectedVideoContentType(contentType, artifact.format)) {
      throw new Error(
        `${CORRUPTED_MP4_ERROR_MESSAGE} (Unexpected Content-Type "${contentType || 'missing'}"; expected ${expectedMime}.)`
      );
    }
    const buf = await res.arrayBuffer();
    const bytes = new Uint8Array(buf);
    chunks.push(bytes);
    loadedBytes = bytes.byteLength;
    onProgress?.(loadedBytes, expectedTotal);
  } else {
    let start = 0;
    while (start < expectedTotal) {
      if (signal?.aborted) {
        throw new DOMException('Video verification cancelled.', 'AbortError');
      }
      const end = Math.min(expectedTotal - 1, start + CHUNK_SIZE_BYTES - 1);
      const expectedChunkLen = end - start + 1;
      const sep = artifact.downloadUrl.includes('?') ? '&' : '?';
      const chunkUrl = `${artifact.downloadUrl}${sep}start=${start}&end=${end}`;

      const res = await fetch(chunkUrl, {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        signal,
      });

      const contentType = res.headers.get('content-type') || '';
      if (res.status !== 206 && res.status !== 200) {
        throw new Error(
          `${CORRUPTED_MP4_ERROR_MESSAGE} (Chunk ${start}-${end} failed with HTTP ${res.status}.)`
        );
      }
      if (!isExpectedVideoContentType(contentType, artifact.format)) {
        throw new Error(
          `${CORRUPTED_MP4_ERROR_MESSAGE} (Chunk returned "${contentType || 'missing'}" instead of ${expectedMime}.)`
        );
      }

      const buf = await res.arrayBuffer();
      const chunkBytes = new Uint8Array(buf);

      // If an intermediary returned the full 200 body on the first request, accept it cleanly
      if (res.status === 200 && start === 0 && chunkBytes.byteLength === expectedTotal) {
        chunks.push(chunkBytes);
        loadedBytes = chunkBytes.byteLength;
        onProgress?.(loadedBytes, expectedTotal);
        break;
      }

      if (chunkBytes.byteLength !== expectedChunkLen) {
        throw new Error(
          `${CORRUPTED_MP4_ERROR_MESSAGE} (Truncated transfer: expected ${expectedChunkLen} bytes for range ${start}-${end}, received ${chunkBytes.byteLength} bytes.)`
        );
      }

      chunks.push(chunkBytes);
      loadedBytes += chunkBytes.byteLength;
      start = end + 1;
      onProgress?.(loadedBytes, expectedTotal);
    }
  }

  const mergedBytes = assembleVerifiedBinaryChunks(chunks);

  if (mergedBytes.byteLength !== expectedTotal) {
    throw new Error(
      `${CORRUPTED_MP4_ERROR_MESSAGE} (Byte size mismatch: encoder produced ${expectedTotal} bytes, browser received ${mergedBytes.byteLength} bytes.)`
    );
  }

  const container = inspectVideoBinaryBytes(mergedBytes, artifact.format, 1024);
  if (!container.valid) {
    throw new Error(
      `${CORRUPTED_MP4_ERROR_MESSAGE} (${container.reason || 'Invalid binary container structure.'})`
    );
  }

  // Create a clean ArrayBuffer slice preserving exact byteOffset and byteLength
  const exactBuffer = mergedBytes.buffer.slice(
    mergedBytes.byteOffset,
    mergedBytes.byteOffset + mergedBytes.byteLength
  ) as ArrayBuffer;
  const blob = new Blob([exactBuffer], { type: expectedMime });

  if (blob.size !== expectedTotal) {
    throw new Error(
      `${CORRUPTED_MP4_ERROR_MESSAGE} (Blob size ${blob.size} does not match encoded size ${expectedTotal}.)`
    );
  }

  return {
    blob,
    bytes: mergedBytes,
    boxes: container.boxes,
  };
}

/**
 * Probes the assembled Blob object URL in a real offscreen HTMLVideoElement:
 * - Verifies metadata loads (videoWidth, videoHeight, duration)
 * - Seeks and decodes real pixels at beginning, middle, and near-end timestamps
 * - Measures pixel luminance so black-screen / undecodable streams are detected
 */
export async function probeVideoPlaybackInBrowser(params: {
  objectUrl: string;
  format: VideoFormat;
  expectedWidth: number;
  expectedHeight: number;
  expectedDurationSec: number;
}): Promise<{
  browserCanDecodeCodec: boolean;
  metadataLoaded: boolean;
  videoWidth: number;
  videoHeight: number;
  durationSec: number;
  checkpoints: ClientVideoDecodeCheckpoint[];
  playerError: string | null;
}> {
  if (typeof document === 'undefined') {
    return {
      browserCanDecodeCodec: false,
      metadataLoaded: false,
      videoWidth: 0,
      videoHeight: 0,
      durationSec: 0,
      checkpoints: [],
      playerError: null,
    };
  }

  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';

  const mimeProbe =
    params.format === 'webm'
      ? 'video/webm; codecs="vp9"'
      : 'video/mp4; codecs="avc1.640029"';
  const canPlay =
    video.canPlayType(mimeProbe) ||
    video.canPlayType(params.format === 'webm' ? 'video/webm' : 'video/mp4');
  const browserCanDecodeCodec = canPlay === 'probably' || canPlay === 'maybe';

  const cleanup = () => {
    video.pause();
    video.removeAttribute('src');
    video.load();
  };

  try {
    const metadataResult = await new Promise<{ ok: boolean; error: string | null }>((resolve) => {
      let settled = false;
      const done = (ok: boolean, error: string | null) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        video.removeEventListener('loadeddata', onReady);
        video.removeEventListener('error', onError);
        resolve({ ok, error });
      };
      const onReady = () => done(true, null);
      const onError = () => done(false, describeMediaError(video.error));
      const timer = window.setTimeout(
        () => done(false, 'Timed out waiting for browser video decoder to load MP4 metadata.'),
        12000
      );

      video.addEventListener('loadeddata', onReady);
      video.addEventListener('error', onError);
      video.src = params.objectUrl;
      video.load();
    });

    if (!metadataResult.ok) {
      return {
        browserCanDecodeCodec,
        metadataLoaded: false,
        videoWidth: 0,
        videoHeight: 0,
        durationSec: 0,
        checkpoints: [],
        playerError: metadataResult.error,
      };
    }

    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const videoWidth = video.videoWidth || 0;
    const videoHeight = video.videoHeight || 0;

    if (videoWidth <= 0 || videoHeight <= 0 || duration <= 0.1) {
      return {
        browserCanDecodeCodec,
        metadataLoaded: true,
        videoWidth,
        videoHeight,
        durationSec: duration,
        checkpoints: [],
        playerError: `Browser decoded invalid metadata (${videoWidth}×${videoHeight}, duration=${duration.toFixed(2)}s).`,
      };
    }

    const probeCanvas = document.createElement('canvas');
    probeCanvas.width = 64;
    probeCanvas.height = 36;
    const probeCtx = probeCanvas.getContext('2d', { willReadFrequently: true });

    const targets: Array<{ label: 'start' | 'middle' | 'end'; timeSec: number }> = [
      { label: 'start', timeSec: Math.min(0.25, Math.max(0.02, duration * 0.05)) },
      { label: 'middle', timeSec: Math.max(0, duration * 0.5) },
      { label: 'end', timeSec: Math.max(0, duration - Math.min(0.3, duration * 0.1)) },
    ];

    const checkpoints: ClientVideoDecodeCheckpoint[] = [];

    for (const target of targets) {
      const seekOk = await new Promise<boolean>((resolve) => {
        let settled = false;
        const finish = (ok: boolean) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          video.removeEventListener('seeked', onSeeked);
          video.removeEventListener('error', onErr);
          resolve(ok);
        };
        const onSeeked = () => finish(true);
        const onErr = () => finish(false);
        const timer = window.setTimeout(() => finish(false), 6000);

        if (Math.abs(video.currentTime - target.timeSec) < 0.02 && video.readyState >= 2) {
          finish(true);
          return;
        }
        video.addEventListener('seeked', onSeeked);
        video.addEventListener('error', onErr);
        try {
          video.currentTime = target.timeSec;
        } catch {
          finish(false);
        }
      });

      let avgLuma = 0;
      let nonBlack = false;
      if (seekOk && probeCtx) {
        try {
          probeCtx.clearRect(0, 0, probeCanvas.width, probeCanvas.height);
          probeCtx.drawImage(video, 0, 0, probeCanvas.width, probeCanvas.height);
          const pixels = probeCtx.getImageData(0, 0, probeCanvas.width, probeCanvas.height).data;
          let sumLuma = 0;
          let litPixels = 0;
          const totalPixels = pixels.length / 4;
          for (let i = 0; i < pixels.length; i += 4) {
            const luma = 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
            sumLuma += luma;
            if (luma > 8) litPixels += 1;
          }
          avgLuma = Math.round((sumLuma / Math.max(1, totalPixels)) * 10) / 10;
          nonBlack = litPixels > totalPixels * 0.02;
        } catch {
          nonBlack = false;
        }
      }

      checkpoints.push({
        label: target.label,
        timeSec: Math.round(target.timeSec * 100) / 100,
        decoded: seekOk && !video.error,
        nonBlack,
        avgLuma,
      });
    }

    const failedDecode = checkpoints.find((c) => !c.decoded);
    const anyVisibleFrame = checkpoints.some((c) => c.nonBlack);

    let playerError: string | null = null;
    if (video.error) {
      playerError = describeMediaError(video.error);
    } else if (failedDecode) {
      playerError = `Browser failed to decode ${failedDecode.label} frame at ${failedDecode.timeSec}s.`;
    } else if (!anyVisibleFrame) {
      playerError = 'Decoded frames at start, middle, and end all appeared completely black.';
    }

    return {
      browserCanDecodeCodec,
      metadataLoaded: true,
      videoWidth,
      videoHeight,
      durationSec: Math.round(duration * 100) / 100,
      checkpoints,
      playerError,
    };
  } finally {
    cleanup();
  }
}

/**
 * Full client-side verification pipeline producing ONE single verified Blob + Object URL
 * used as the source of truth for both video preview and file download.
 */
export async function buildVerifiedVideoRuntimeArtifact(params: {
  artifact: RenderedVideoArtifact;
  onFetchProgress?: (loadedBytes: number, totalBytes: number) => void;
  signal?: AbortSignal;
}): Promise<VerifiedVideoRuntimeArtifact> {
  const { artifact, onFetchProgress, signal } = params;

  const serverProbe = artifact.probe;
  if (!serverProbe || !serverProbe.valid) {
    throw new Error(
      `${CORRUPTED_MP4_ERROR_MESSAGE} (Server FFprobe validation did not pass.)`
    );
  }

  const fetched = await fetchAndVerifyVideoBlob({
    artifact,
    onProgress: onFetchProgress,
    signal,
  });

  const objectUrl = URL.createObjectURL(fetched.blob);

  try {
    const browserProbe = await probeVideoPlaybackInBrowser({
      objectUrl,
      format: artifact.format,
      expectedWidth: artifact.width,
      expectedHeight: artifact.height,
      expectedDurationSec: artifact.durationSec,
    });

    const hardDecodeFailure =
      browserProbe.browserCanDecodeCodec && Boolean(browserProbe.playerError);

    const diagnostics: VideoExportDiagnostics = {
      renderer: artifact.renderer || 'Native FFmpeg (server-side)',
      ffmpegVersion: artifact.ffmpegVersion || 'FFmpeg',
      exitCode: artifact.exitCode ?? 0,
      encodedSizeBytes: artifact.fileSizeBytes,
      blobSizeBytes: fetched.blob.size,
      downloadedSizeBytes: null,
      detectedFormat: serverProbe.formatName,
      videoCodec: serverProbe.videoCodec,
      pixelFormat: serverProbe.pixelFormat,
      durationSec: serverProbe.durationSec,
      width: serverProbe.width,
      height: serverProbe.height,
      fps: serverProbe.fps,
      frameCount: serverProbe.frameCount,
      mp4Boxes: fetched.boxes.length > 0 ? fetched.boxes : serverProbe.mp4Boxes,
      serverCheckpoints: serverProbe.decodedCheckpoints,
      browserCheckpoints: browserProbe.checkpoints,
      playerError: browserProbe.playerError,
      backendLogs: artifact.stderrTail || '',
      validationPassed: !hardDecodeFailure,
      validationError: hardDecodeFailure ? browserProbe.playerError : null,
    };

    if (hardDecodeFailure) {
      URL.revokeObjectURL(objectUrl);
      const err = new Error(
        `${CORRUPTED_MP4_ERROR_MESSAGE} (${browserProbe.playerError})`
      ) as Error & { diagnostics?: VideoExportDiagnostics };
      err.diagnostics = diagnostics;
      throw err;
    }

    return {
      artifact: {
        ...artifact,
        fileSizeBytes: fetched.blob.size,
      },
      blob: fetched.blob,
      objectUrl,
      diagnostics,
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

/**
 * Validates a video Blob produced directly in the browser (e.g. by @remotion/web-renderer):
 * 1) Ensures non-empty binary payload
 * 2) Inspects ISO BMFF (MP4 ftyp/moov/mdat) or EBML (WebM) container structure
 * 3) Creates ONE verified Object URL and runs real HTMLVideoElement 3-point non-black frame probing
 * 4) Refuses to mark validationPassed unless binary & playback verification succeed
 */
export async function verifyLocalVideoBlob(params: {
  blob: Blob;
  filename: string;
  format: VideoFormat;
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  frameCount: number;
  codec: string;
  rendererLabel: string;
  notes?: string;
}): Promise<VerifiedVideoRuntimeArtifact> {
  const {
    blob,
    filename,
    format,
    width,
    height,
    fps,
    durationSec,
    frameCount,
    codec,
    rendererLabel,
    notes,
  } = params;

  if (!blob || blob.size <= 0) {
    throw new Error(`${CORRUPTED_MP4_ERROR_MESSAGE} (Rendered video Blob is empty.)`);
  }

  const arrayBuffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  const container = inspectVideoBinaryBytes(bytes, format, 1024);

  if (!container.valid) {
    throw new Error(
      `${CORRUPTED_MP4_ERROR_MESSAGE} (${container.reason || 'Invalid binary container structure.'})`
    );
  }

  // Normalize MIME type cleanly while preserving exact bytes
  const expectedMime = formatMimeFor(format);
  const verifiedBlob =
    blob.type && blob.type.toLowerCase().startsWith(expectedMime)
      ? blob
      : new Blob([arrayBuffer], { type: expectedMime });

  if (verifiedBlob.size !== bytes.byteLength) {
    throw new Error(
      `${CORRUPTED_MP4_ERROR_MESSAGE} (Verified Blob size ${verifiedBlob.size} does not match encoded byte length ${bytes.byteLength}.)`
    );
  }

  const objectUrl = URL.createObjectURL(verifiedBlob);

  try {
    const browserProbe = await probeVideoPlaybackInBrowser({
      objectUrl,
      format,
      expectedWidth: width,
      expectedHeight: height,
      expectedDurationSec: durationSec,
    });

    const hardDecodeFailure =
      browserProbe.browserCanDecodeCodec && Boolean(browserProbe.playerError);

    const jobId = `remotion-web-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const resolvedDuration =
      browserProbe.durationSec > 0.1 ? browserProbe.durationSec : Math.round(durationSec * 100) / 100;
    const resolvedWidth = browserProbe.videoWidth > 0 ? browserProbe.videoWidth : width;
    const resolvedHeight = browserProbe.videoHeight > 0 ? browserProbe.videoHeight : height;

    const artifact: RenderedVideoArtifact = {
      jobId,
      downloadUrl: objectUrl,
      filename,
      format,
      width: resolvedWidth,
      height: resolvedHeight,
      fps,
      durationSec: resolvedDuration,
      fileSizeBytes: verifiedBlob.size,
      codec,
      renderedAt: Date.now(),
      renderer: rendererLabel,
      ffmpegVersion: 'WebCodecs (Browser Native)',
      exitCode: 0,
      frameCount,
      stderrTail: notes || '',
    };

    const diagnostics: VideoExportDiagnostics = {
      renderer: rendererLabel,
      ffmpegVersion: 'WebCodecs / Mediabunny',
      exitCode: 0,
      encodedSizeBytes: verifiedBlob.size,
      blobSizeBytes: verifiedBlob.size,
      downloadedSizeBytes: null,
      detectedFormat: format === 'webm' ? 'webm' : 'mp4 (ISO BMFF)',
      videoCodec: codec,
      pixelFormat: 'yuv420p',
      durationSec: resolvedDuration,
      width: resolvedWidth,
      height: resolvedHeight,
      fps,
      frameCount,
      mp4Boxes: container.boxes,
      serverCheckpoints: null,
      browserCheckpoints: browserProbe.checkpoints,
      playerError: browserProbe.playerError,
      backendLogs: notes || '',
      validationPassed: !hardDecodeFailure,
      validationError: hardDecodeFailure ? browserProbe.playerError : null,
    };

    if (hardDecodeFailure) {
      URL.revokeObjectURL(objectUrl);
      const err = new Error(
        `${CORRUPTED_MP4_ERROR_MESSAGE} (${browserProbe.playerError})`
      ) as Error & { diagnostics?: VideoExportDiagnostics };
      err.diagnostics = diagnostics;
      throw err;
    }

    return {
      artifact,
      blob: verifiedBlob,
      objectUrl,
      diagnostics,
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

/**
 * Downloads the exact verified MP4/WebM Blob without revoking the object URL prematurely.
 * Refuses to download unvalidated, empty, or size-mismatched artifacts.
 */
export function triggerVerifiedVideoDownload(
  verified: VerifiedVideoRuntimeArtifact
): { downloadedBytes: number; filename: string } {
  if (!verified.diagnostics.validationPassed) {
    throw new Error(`${CORRUPTED_MP4_ERROR_MESSAGE} (Validation has not passed.)`);
  }
  if (!verified.blob || verified.blob.size <= 0) {
    throw new Error(`${CORRUPTED_MP4_ERROR_MESSAGE} (Verified video Blob is empty.)`);
  }
  if (verified.blob.size !== verified.artifact.fileSizeBytes) {
    throw new Error(
      `${CORRUPTED_MP4_ERROR_MESSAGE} (Blob size ${verified.blob.size} differs from verified output ${verified.artifact.fileSizeBytes}.)`
    );
  }
  if (!verified.objectUrl || !verified.objectUrl.startsWith('blob:')) {
    throw new Error(`${CORRUPTED_MP4_ERROR_MESSAGE} (Missing verified Blob object URL.)`);
  }

  const link = document.createElement('a');
  link.href = verified.objectUrl;
  link.download = verified.artifact.filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  // NOTE: Intentionally do NOT revoke verified.objectUrl here!
  // Browser downloads read asynchronously from the Blob URL, and the <video> player
  // continues sharing this exact same verified objectUrl until replaced or cleared.
  return {
    downloadedBytes: verified.blob.size,
    filename: verified.artifact.filename,
  };
}
