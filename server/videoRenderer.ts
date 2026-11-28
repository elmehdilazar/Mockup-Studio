import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, type ChildProcess } from 'node:child_process';
import type {
  RenderedVideoArtifact,
  ServerVideoProbeResult,
  VideoFormat,
} from '../src/types/video';

const VIDEO_WORK_DIR = path.join(os.tmpdir(), 'mockup-studio-video-renders');
const AUDIO_WORK_DIR = path.join(os.tmpdir(), 'mockup-studio-video-audio');
const ARTIFACT_TTL_MS = 90 * 60 * 1000; // 90 minutes from last access
const MAX_AUDIO_BYTES = 25 * 1024 * 1024; // 25 MB

interface AudioEntry {
  audioId: string;
  filePath: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: number;
}

export interface VideoRenderSession {
  jobId: string;
  width: number;
  height: number;
  fps: number;
  format: VideoFormat;
  totalFrames: number;
  framesReceived: number;
  outputPath: string;
  filename: string;
  codec: string;
  status: 'streaming' | 'finalizing' | 'validating' | 'completed' | 'failed';
  error?: string;
  fileSizeBytes?: number;
  durationSec?: number;
  exitCode?: number | null;
  ffmpegVersion?: string;
  probe?: ServerVideoProbeResult;
  createdAt: number;
  updatedAt: number;
  lastAccessedAt: number;
  ffmpeg: ChildProcess | null;
  stderrTail: string;
  exitPromise: Promise<{ code: number | null; signal: NodeJS.Signals | null }>;
}

const renderSessions = new Map<string, VideoRenderSession>();
const audioStore = new Map<string, AudioEntry>();

let cachedFfmpegVersion: string | null = null;

function ensureDir(dir: string): void {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function isFfmpegAvailable(): Promise<boolean> {
  return new Promise((resolve) => {
    const proc = spawn('ffmpeg', ['-version'], { shell: false, stdio: 'ignore' });
    proc.on('error', () => resolve(false));
    proc.on('close', (code) => resolve(code === 0));
  });
}

export function getFfmpegVersion(): Promise<string> {
  if (cachedFfmpegVersion) {
    return Promise.resolve(cachedFfmpegVersion);
  }
  return new Promise((resolve) => {
    const proc = spawn('ffmpeg', ['-version'], { shell: false, stdio: ['ignore', 'pipe', 'ignore'] });
    let stdout = '';
    proc.stdout?.on('data', (chunk: Buffer) => {
      if (stdout.length < 512) {
        stdout += chunk.toString('utf8');
      }
    });
    proc.on('error', () => resolve('unknown'));
    proc.on('close', () => {
      const firstLine = stdout.split(/\r?\n/)[0]?.trim() || 'unknown';
      const match = firstLine.match(/ffmpeg version\s+([^\s]+)/i);
      cachedFfmpegVersion = match ? `FFmpeg ${match[1]}` : firstLine.slice(0, 80);
      resolve(cachedFfmpegVersion);
    });
  });
}

function pruneExpiredArtifacts(): void {
  const cutoff = Date.now() - ARTIFACT_TTL_MS;
  for (const [id, session] of renderSessions.entries()) {
    const lastActive = Math.max(session.updatedAt, session.lastAccessedAt);
    if (
      lastActive < cutoff &&
      session.status !== 'streaming' &&
      session.status !== 'finalizing' &&
      session.status !== 'validating'
    ) {
      fs.rmSync(session.outputPath, { force: true });
      renderSessions.delete(id);
    }
  }
  for (const [id, entry] of audioStore.entries()) {
    if (entry.createdAt < cutoff) {
      fs.rmSync(entry.filePath, { force: true });
      audioStore.delete(id);
    }
  }
}

function sanitizeBaseSlug(raw: string): string {
  const cleaned = (raw || 'website-presentation')
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'website-presentation';
}

const ALLOWED_AUDIO_MIMES = new Map<string, string>([
  ['audio/mpeg', 'mp3'],
  ['audio/mp3', 'mp3'],
  ['audio/wav', 'wav'],
  ['audio/x-wav', 'wav'],
  ['audio/wave', 'wav'],
  ['audio/ogg', 'ogg'],
  ['audio/mp4', 'm4a'],
  ['audio/x-m4a', 'm4a'],
  ['audio/aac', 'aac'],
  ['audio/webm', 'webm'],
]);

export function storeUploadedAudio(params: {
  buffer: Buffer;
  mimeType: string;
  originalName: string;
}): { audioId: string; filename: string; sizeBytes: number } {
  ensureDir(AUDIO_WORK_DIR);
  pruneExpiredArtifacts();

  if (!params.buffer || params.buffer.length === 0) {
    throw new Error('Uploaded audio file is empty.');
  }
  if (params.buffer.length > MAX_AUDIO_BYTES) {
    throw new Error('Audio file exceeds the 25 MB upload limit.');
  }

  const normalizedMime = (params.mimeType || '').split(';')[0].trim().toLowerCase();
  const ext = ALLOWED_AUDIO_MIMES.get(normalizedMime);
  if (!ext) {
    throw new Error(
      `Unsupported audio format (${normalizedMime || 'unknown'}). Upload MP3, WAV, M4A, OGG, or AAC.`
    );
  }

  const audioId = crypto.randomUUID();
  const filePath = path.resolve(AUDIO_WORK_DIR, `${audioId}.${ext}`);
  if (!filePath.startsWith(AUDIO_WORK_DIR + path.sep)) {
    throw new Error('Invalid audio file path.');
  }

  fs.writeFileSync(filePath, params.buffer);
  const safeName = path.basename(params.originalName || `soundtrack.${ext}`).slice(0, 80);

  audioStore.set(audioId, {
    audioId,
    filePath,
    filename: safeName,
    mimeType: normalizedMime,
    sizeBytes: params.buffer.length,
    createdAt: Date.now(),
  });

  return {
    audioId,
    filename: safeName,
    sizeBytes: params.buffer.length,
  };
}

export interface StartRenderParams {
  width: number;
  height: number;
  fps: number;
  format: VideoFormat;
  totalFrames: number;
  projectSlug?: string;
  audioId?: string | null;
  audioVolume?: number;
  sfxEnabled?: boolean;
  sceneTransitionTimesSec?: number[];
}

export function startVideoRenderSession(params: StartRenderParams): {
  jobId: string;
  filename: string;
  width: number;
  height: number;
  fps: number;
  format: VideoFormat;
} {
  ensureDir(VIDEO_WORK_DIR);
  pruneExpiredArtifacts();

  // Strict dimension & framerate bounds (must be even for yuv420p H.264)
  const rawWidth = Math.max(320, Math.min(3840, Math.round(Number(params.width) || 1920)));
  const rawHeight = Math.max(320, Math.min(2160, Math.round(Number(params.height) || 1080)));
  const width = rawWidth % 2 === 0 ? rawWidth : rawWidth - 1;
  const height = rawHeight % 2 === 0 ? rawHeight : rawHeight - 1;
  const fps = Math.max(12, Math.min(60, Math.round(Number(params.fps) || 30)));
  const totalFrames = Math.max(1, Math.min(7200, Math.round(Number(params.totalFrames) || 300)));
  const format: VideoFormat = params.format === 'webm' ? 'webm' : 'mp4';

  const jobId = crypto.randomUUID();
  const slug = sanitizeBaseSlug(params.projectSlug || 'website-presentation');
  const filename = `${slug}-video.${format}`;
  const outputPath = path.resolve(VIDEO_WORK_DIR, `${jobId}.${format}`);
  if (!outputPath.startsWith(VIDEO_WORK_DIR + path.sep)) {
    throw new Error('Invalid render output path.');
  }

  const durationSec = totalFrames / fps;
  const args: string[] = [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'image2pipe',
    '-vcodec',
    'mjpeg',
    '-framerate',
    String(fps),
    '-i',
    'pipe:0',
  ];

  let hasAudioInput = false;
  let audioPath: string | null = null;
  if (params.audioId && /^[a-f0-9-]{36}$/i.test(params.audioId)) {
    const entry = audioStore.get(params.audioId);
    if (entry && fs.existsSync(entry.filePath)) {
      const resolvedAudio = path.resolve(entry.filePath);
      if (resolvedAudio.startsWith(AUDIO_WORK_DIR + path.sep)) {
        audioPath = resolvedAudio;
        hasAudioInput = true;
      }
    }
  }

  const fadeOutStart = Math.max(0, durationSec - 1.2).toFixed(2);
  const vol = Math.max(0.05, Math.min(1.0, Number(params.audioVolume ?? 0.65)));

  if (hasAudioInput && audioPath) {
    args.push('-stream_loop', '-1', '-i', audioPath);
    args.push(
      '-filter_complex',
      `[1:a]volume=${vol.toFixed(2)},afade=t=in:st=0:d=0.6,afade=t=out:st=${fadeOutStart}:d=1.1[aout]`,
      '-map',
      '0:v:0',
      '-map',
      '[aout]',
      '-shortest'
    );
  } else if (params.sfxEnabled) {
    args.push(
      '-f',
      'lavfi',
      '-i',
      `sine=frequency=110:sample_rate=44100:duration=${durationSec.toFixed(2)}`
    );
    args.push(
      '-filter_complex',
      `[1:a]lowpass=f=240,volume=0.025,afade=t=in:st=0:d=0.8,afade=t=out:st=${fadeOutStart}:d=1.0[aout]`,
      '-map',
      '0:v:0',
      '-map',
      '[aout]',
      '-shortest'
    );
    hasAudioInput = true;
  }

  let codec = 'H.264 (libx264)';
  const h264Level = width > 1920 || height > 1080 ? '5.1' : '4.1';
  if (format === 'mp4') {
    args.push(
      '-vf',
      `scale=${width}:${height}:flags=lanczos,format=yuv420p`,
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '19',
      '-profile:v',
      'high',
      '-level:v',
      h264Level,
      '-pix_fmt',
      'yuv420p',
      '-g',
      String(fps * 2),
      '-r',
      String(fps),
      '-movflags',
      '+faststart'
    );
    if (hasAudioInput) {
      args.push('-c:a', 'aac', '-b:a', '192k', '-ar', '44100', '-ac', '2');
    }
  } else {
    codec = 'VP9 (libvpx-vp9)';
    args.push(
      '-vf',
      `scale=${width}:${height}:flags=lanczos,format=yuv420p`,
      '-c:v',
      'libvpx-vp9',
      '-deadline',
      'realtime',
      '-cpu-used',
      '6',
      '-crf',
      '28',
      '-b:v',
      '0',
      '-pix_fmt',
      'yuv420p',
      '-g',
      String(fps * 2),
      '-r',
      String(fps)
    );
    if (hasAudioInput) {
      args.push('-c:a', 'libopus', '-b:a', '128k');
    }
  }

  args.push(outputPath);

  const ffmpeg = spawn('ffmpeg', args, {
    shell: false,
    stdio: ['pipe', 'ignore', 'pipe'],
  });

  const now = Date.now();
  let resolveExit!: (val: { code: number | null; signal: NodeJS.Signals | null }) => void;
  const exitPromise = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(
    (resolve) => {
      resolveExit = resolve;
    }
  );

  const session: VideoRenderSession = {
    jobId,
    width,
    height,
    fps,
    format,
    totalFrames,
    framesReceived: 0,
    outputPath,
    filename,
    codec,
    status: 'streaming',
    createdAt: now,
    updatedAt: now,
    lastAccessedAt: now,
    ffmpeg,
    stderrTail: '',
    exitPromise,
  };

  // Mutate session.stderrTail directly so encoding logs are never lost
  ffmpeg.stderr?.on('data', (chunk: Buffer) => {
    session.stderrTail = (session.stderrTail + chunk.toString('utf8')).slice(-3000);
  });

  ffmpeg.on('error', (err) => {
    session.stderrTail = `${session.stderrTail}\n${err.message}`.slice(-3000);
    resolveExit({ code: -1, signal: null });
  });

  ffmpeg.on('close', (code, signal) => {
    session.exitCode = code;
    resolveExit({ code, signal });
  });

  renderSessions.set(jobId, session);

  return { jobId, filename, width, height, fps, format };
}

export async function appendFramesToRenderSession(
  jobId: string,
  frameBuffers: Buffer[]
): Promise<{ framesReceived: number; totalFrames: number }> {
  if (!/^[a-f0-9-]{36}$/i.test(jobId)) {
    throw new Error('Invalid render job ID.');
  }
  const session = renderSessions.get(jobId);
  if (!session || session.status !== 'streaming' || !session.ffmpeg?.stdin) {
    throw new Error('Render session is not active or has already completed.');
  }

  const stdin = session.ffmpeg.stdin;
  for (const frame of frameBuffers) {
    if (!frame || frame.length < 4) continue;
    // Verify JPEG SOI marker (0xFF 0xD8) to keep image2pipe deterministic
    if (frame[0] !== 0xff || frame[1] !== 0xd8) {
      throw new Error('Invalid JPEG frame payload received by video renderer.');
    }
    const ok = stdin.write(frame);
    if (!ok) {
      await new Promise<void>((resolve, reject) => {
        const onDrain = () => {
          stdin.off('error', onErr);
          resolve();
        };
        const onErr = (err: Error) => {
          stdin.off('drain', onDrain);
          reject(err);
        };
        stdin.once('drain', onDrain);
        stdin.once('error', onErr);
      });
    }
    session.framesReceived += 1;
  }

  session.updatedAt = Date.now();
  session.lastAccessedAt = session.updatedAt;
  return {
    framesReceived: session.framesReceived,
    totalFrames: session.totalFrames,
  };
}

/**
 * Walks top-level MP4 boxes directly on disk (O(boxes), zero full-file RAM buffering)
 * to confirm ftyp, moov, mdat exist and box boundaries align cleanly with EOF.
 */
export function inspectContainerOnDisk(
  filePath: string,
  format: VideoFormat
): { valid: boolean; boxes: string[]; reason?: string } {
  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  if (fileSize < 1024) {
    return { valid: false, boxes: [], reason: `Output file too small (${fileSize} bytes).` };
  }

  const fd = fs.openSync(filePath, 'r');
  try {
    if (format === 'webm') {
      const header = Buffer.alloc(16);
      const read = fs.readSync(fd, header, 0, 16, 0);
      const isEbml =
        read >= 4 &&
        header[0] === 0x1a &&
        header[1] === 0x45 &&
        header[2] === 0xdf &&
        header[3] === 0xa3;
      return {
        valid: isEbml,
        boxes: isEbml ? ['EBML'] : [],
        reason: isEbml ? undefined : 'WebM EBML header missing.',
      };
    }

    const boxes: string[] = [];
    const headerBuf = Buffer.alloc(16);
    let offset = 0;
    let truncated = false;

    while (offset + 8 <= fileSize && boxes.length < 256) {
      const read = fs.readSync(fd, headerBuf, 0, Math.min(16, fileSize - offset), offset);
      if (read < 8) {
        truncated = true;
        break;
      }
      const rawSize = headerBuf.readUInt32BE(0);
      const type = headerBuf.subarray(4, 8).toString('ascii');
      if (!/^[\x20-\x7e]{4}$/.test(type)) {
        truncated = true;
        break;
      }

      let boxSize = rawSize;
      let minHeader = 8;
      if (rawSize === 1) {
        if (read < 16) {
          truncated = true;
          break;
        }
        const hi = headerBuf.readUInt32BE(8);
        const lo = headerBuf.readUInt32BE(12);
        boxSize = hi * 4294967296 + lo;
        minHeader = 16;
      } else if (rawSize === 0) {
        boxSize = fileSize - offset;
      }

      if (boxSize < minHeader || offset + boxSize > fileSize) {
        boxes.push(type);
        truncated = true;
        break;
      }

      boxes.push(type);
      offset += boxSize;
    }

    if (offset < fileSize) {
      truncated = true;
    }

    const hasFtyp = boxes.includes('ftyp');
    const hasMoov = boxes.includes('moov');
    const hasMdat = boxes.includes('mdat');

    if (!hasFtyp || !hasMoov || !hasMdat || truncated) {
      const missing: string[] = [];
      if (!hasFtyp) missing.push('ftyp');
      if (!hasMoov) missing.push('moov');
      if (!hasMdat) missing.push('mdat');
      if (truncated) missing.push('complete box EOF');
      return {
        valid: false,
        boxes,
        reason: `MP4 container verification failed (missing ${missing.join(', ')}).`,
      };
    }

    return { valid: true, boxes };
  } finally {
    fs.closeSync(fd);
  }
}

function parseFrameRateFraction(raw?: string): number {
  if (!raw) return 0;
  const parts = raw.split('/');
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) {
      return Math.round((num / den) * 100) / 100;
    }
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

function runFfprobeJson(filePath: string): Promise<{
  format?: {
    format_name?: string;
    duration?: string;
    size?: string;
  };
  streams?: Array<{
    codec_type?: string;
    codec_name?: string;
    pix_fmt?: string;
    width?: number;
    height?: number;
    avg_frame_rate?: string;
    r_frame_rate?: string;
    nb_frames?: string;
    nb_read_frames?: string;
    duration?: string;
  }>;
}> {
  return new Promise((resolve, reject) => {
    const proc = spawn(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_format',
        '-show_streams',
        '-count_frames',
        '-print_format',
        'json',
        filePath,
      ],
      { shell: false, stdio: ['ignore', 'pipe', 'pipe'] }
    );

    let stdout = '';
    let stderr = '';
    proc.stdout?.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    proc.stderr?.on('data', (chunk: Buffer) => {
      stderr = (stderr + chunk.toString('utf8')).slice(-1500);
    });
    proc.on('error', (err) => reject(new Error(`ffprobe unavailable: ${err.message}`)));
    proc.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`ffprobe exited with code ${code}: ${stderr.trim() || 'corrupt file'}`));
        return;
      }
      try {
        resolve(JSON.parse(stdout));
      } catch (err) {
        reject(new Error(`Failed to parse ffprobe output: ${(err as Error).message}`));
      }
    });
  });
}

function verifySingleFrameDecodesAt(filePath: string, timestampSec: number): Promise<boolean> {
  return new Promise((resolve) => {
    const safeTs = Math.max(0, timestampSec).toFixed(3);
    const proc = spawn(
      'ffmpeg',
      [
        '-v',
        'error',
        '-ss',
        safeTs,
        '-i',
        filePath,
        '-frames:v',
        '1',
        '-f',
        'image2pipe',
        '-vcodec',
        'png',
        'pipe:1',
      ],
      { shell: false, stdio: ['ignore', 'pipe', 'pipe'] }
    );

    const chunks: Buffer[] = [];
    let totalLen = 0;
    proc.stdout?.on('data', (chunk: Buffer) => {
      totalLen += chunk.length;
      if (chunks.length < 4) {
        chunks.push(chunk);
      }
    });
    proc.on('error', () => resolve(false));
    proc.on('close', (code) => {
      if (code !== 0 || totalLen < 128) {
        resolve(false);
        return;
      }
      const head = Buffer.concat(chunks);
      // Verify PNG magic signature: 89 50 4E 47 0D 0A 1A 0A
      const isPng =
        head.length >= 8 &&
        head[0] === 0x89 &&
        head[1] === 0x50 &&
        head[2] === 0x4e &&
        head[3] === 0x47;
      resolve(isPng);
    });
  });
}

/**
 * Full server-side MP4/WebM integrity validation:
 * 1. Disk box structure verification (ftyp + moov + mdat + EOF alignment)
 * 2. ffprobe format/stream/codec/dimensions/duration/frame-count inspection
 * 3. Real FFmpeg frame decode probes at beginning, middle, and near-end timestamps
 */
export async function validateRenderedVideoFile(params: {
  filePath: string;
  format: VideoFormat;
  expectedWidth: number;
  expectedHeight: number;
  expectedFps: number;
  expectedFrames: number;
}): Promise<ServerVideoProbeResult> {
  const notes: string[] = [];
  const boxCheck = inspectContainerOnDisk(params.filePath, params.format);
  if (!boxCheck.valid) {
    notes.push(boxCheck.reason || 'Container structure invalid.');
    return {
      valid: false,
      formatName: 'invalid',
      videoCodec: 'unknown',
      pixelFormat: 'unknown',
      width: 0,
      height: 0,
      durationSec: 0,
      fps: 0,
      frameCount: 0,
      hasAudio: false,
      mp4Boxes: boxCheck.boxes,
      decodedCheckpoints: { startOk: false, middleOk: false, endOk: false },
      validationNotes: notes,
    };
  }

  const probeData = await runFfprobeJson(params.filePath);
  const formatName = String(probeData.format?.format_name || '');
  const streams = Array.isArray(probeData.streams) ? probeData.streams : [];
  const videoStream = streams.find((s) => s.codec_type === 'video');
  const audioStream = streams.find((s) => s.codec_type === 'audio');

  if (!videoStream) {
    notes.push('No recognizable video stream found by ffprobe.');
    return {
      valid: false,
      formatName,
      videoCodec: 'none',
      pixelFormat: 'unknown',
      width: 0,
      height: 0,
      durationSec: 0,
      fps: 0,
      frameCount: 0,
      hasAudio: Boolean(audioStream),
      audioCodec: audioStream?.codec_name,
      mp4Boxes: boxCheck.boxes,
      decodedCheckpoints: { startOk: false, middleOk: false, endOk: false },
      validationNotes: notes,
    };
  }

  const videoCodec = String(videoStream.codec_name || 'unknown');
  const pixelFormat = String(videoStream.pix_fmt || 'unknown');
  const width = Number(videoStream.width || 0);
  const height = Number(videoStream.height || 0);
  const durationSec = Number(probeData.format?.duration || videoStream.duration || 0);
  const fps =
    parseFrameRateFraction(videoStream.avg_frame_rate) ||
    parseFrameRateFraction(videoStream.r_frame_rate) ||
    params.expectedFps;
  const frameCount =
    Number(videoStream.nb_read_frames || videoStream.nb_frames || 0) ||
    Math.round(durationSec * fps);

  if (params.format === 'mp4') {
    if (!formatName.includes('mp4')) {
      notes.push(`Unexpected container format (${formatName}); expected MP4.`);
    }
    if (videoCodec !== 'h264') {
      notes.push(`Unexpected MP4 video codec (${videoCodec}); expected h264.`);
    }
  } else {
    if (!formatName.includes('webm') && !formatName.includes('matroska')) {
      notes.push(`Unexpected WebM container format (${formatName}).`);
    }
    if (videoCodec !== 'vp9') {
      notes.push(`Unexpected WebM video codec (${videoCodec}); expected vp9.`);
    }
  }

  if (width !== params.expectedWidth || height !== params.expectedHeight) {
    notes.push(
      `Resolution mismatch: got ${width}×${height}, expected ${params.expectedWidth}×${params.expectedHeight}.`
    );
  }

  if (!Number.isFinite(durationSec) || durationSec <= 0.1) {
    notes.push(`Invalid or zero duration (${durationSec}s).`);
  }

  const expectedDurationSec = params.expectedFrames / Math.max(1, params.expectedFps);
  if (
    expectedDurationSec >= 1 &&
    durationSec < expectedDurationSec * 0.75
  ) {
    notes.push(
      `Truncated duration: got ${durationSec.toFixed(2)}s vs expected ~${expectedDurationSec.toFixed(2)}s.`
    );
  }

  if (frameCount < Math.max(1, Math.floor(params.expectedFrames * 0.8))) {
    notes.push(
      `Incomplete frame count: got ${frameCount} frames vs expected ${params.expectedFrames}.`
    );
  }

  // Decode 3 representative frames (start, middle, near-end) to prove real media data is intact
  const startTs = 0;
  const middleTs = Math.max(0, durationSec * 0.5);
  const endTs = Math.max(0, durationSec - Math.max(0.15, 2 / Math.max(1, fps)));

  const [startOk, middleOk, endOk] = await Promise.all([
    verifySingleFrameDecodesAt(params.filePath, startTs),
    verifySingleFrameDecodesAt(params.filePath, middleTs),
    verifySingleFrameDecodesAt(params.filePath, endTs),
  ]);

  if (!startOk || !middleOk || !endOk) {
    notes.push(
      `Frame decode verification failed (start=${startOk}, middle=${middleOk}, end=${endOk}).`
    );
  }

  return {
    valid: notes.length === 0,
    formatName,
    videoCodec,
    pixelFormat,
    width,
    height,
    durationSec: Math.round(durationSec * 100) / 100,
    fps: Math.round(fps * 100) / 100,
    frameCount,
    hasAudio: Boolean(audioStream),
    audioCodec: audioStream?.codec_name,
    mp4Boxes: boxCheck.boxes,
    decodedCheckpoints: { startOk, middleOk, endOk },
    validationNotes: notes.length > 0 ? notes : undefined,
  };
}

/**
 * Validates any provider-generated or assembled MP4/WebM video file on disk without
 * imposing a hardcoded target resolution/fps: verifies container boxes, ffprobe video
 * stream metadata, positive dimensions & duration, and 3-point FFmpeg frame decoding.
 */
export async function probeAndValidateAnyVideoFile(
  filePath: string,
  format: VideoFormat = 'mp4'
): Promise<ServerVideoProbeResult> {
  const notes: string[] = [];
  const boxCheck = inspectContainerOnDisk(filePath, format);
  if (!boxCheck.valid) {
    notes.push(boxCheck.reason || 'Container structure invalid.');
    return {
      valid: false,
      formatName: 'invalid',
      videoCodec: 'unknown',
      pixelFormat: 'unknown',
      width: 0,
      height: 0,
      durationSec: 0,
      fps: 0,
      frameCount: 0,
      hasAudio: false,
      mp4Boxes: boxCheck.boxes,
      decodedCheckpoints: { startOk: false, middleOk: false, endOk: false },
      validationNotes: notes,
    };
  }

  let probeData: Awaited<ReturnType<typeof runFfprobeJson>>;
  try {
    probeData = await runFfprobeJson(filePath);
  } catch (err) {
    notes.push(err instanceof Error ? err.message : 'ffprobe inspection failed.');
    return {
      valid: false,
      formatName: 'invalid',
      videoCodec: 'unknown',
      pixelFormat: 'unknown',
      width: 0,
      height: 0,
      durationSec: 0,
      fps: 0,
      frameCount: 0,
      hasAudio: false,
      mp4Boxes: boxCheck.boxes,
      decodedCheckpoints: { startOk: false, middleOk: false, endOk: false },
      validationNotes: notes,
    };
  }

  const formatName = String(probeData.format?.format_name || '');
  const streams = Array.isArray(probeData.streams) ? probeData.streams : [];
  const videoStream = streams.find((s) => s.codec_type === 'video');
  const audioStream = streams.find((s) => s.codec_type === 'audio');

  if (!videoStream) {
    notes.push('No video stream detected in provider video file.');
    return {
      valid: false,
      formatName,
      videoCodec: 'none',
      pixelFormat: 'unknown',
      width: 0,
      height: 0,
      durationSec: 0,
      fps: 0,
      frameCount: 0,
      hasAudio: Boolean(audioStream),
      audioCodec: audioStream?.codec_name,
      mp4Boxes: boxCheck.boxes,
      decodedCheckpoints: { startOk: false, middleOk: false, endOk: false },
      validationNotes: notes,
    };
  }

  const videoCodec = String(videoStream.codec_name || 'unknown');
  const pixelFormat = String(videoStream.pix_fmt || 'unknown');
  const width = Number(videoStream.width || 0);
  const height = Number(videoStream.height || 0);
  const durationSec = Number(probeData.format?.duration || videoStream.duration || 0);
  const fps =
    parseFrameRateFraction(videoStream.avg_frame_rate) ||
    parseFrameRateFraction(videoStream.r_frame_rate) ||
    24;
  const frameCount =
    Number(videoStream.nb_read_frames || videoStream.nb_frames || 0) ||
    Math.round(durationSec * fps);

  if (width <= 0 || height <= 0) {
    notes.push(`Invalid video dimensions (${width}×${height}).`);
  }
  if (!Number.isFinite(durationSec) || durationSec <= 0.1) {
    notes.push(`Invalid video duration (${durationSec}s).`);
  }

  const startTs = 0;
  const middleTs = Math.max(0, durationSec * 0.5);
  const endTs = Math.max(0, durationSec - Math.max(0.15, 2 / Math.max(1, fps)));
  const [startOk, middleOk, endOk] = await Promise.all([
    verifySingleFrameDecodesAt(filePath, startTs),
    verifySingleFrameDecodesAt(filePath, middleTs),
    verifySingleFrameDecodesAt(filePath, endTs),
  ]);

  if (!startOk || !middleOk || !endOk) {
    notes.push(
      `Frame decode verification failed (start=${startOk}, middle=${middleOk}, end=${endOk}).`
    );
  }

  return {
    valid: notes.length === 0,
    formatName,
    videoCodec,
    pixelFormat,
    width,
    height,
    durationSec: Math.round(durationSec * 100) / 100,
    fps: Math.round(fps * 100) / 100,
    frameCount,
    hasAudio: Boolean(audioStream),
    audioCodec: audioStream?.codec_name,
    mp4Boxes: boxCheck.boxes,
    decodedCheckpoints: { startOk, middleOk, endOk },
    validationNotes: notes.length > 0 ? notes : undefined,
  };
}

export async function finalizeVideoRenderSession(jobId: string): Promise<RenderedVideoArtifact> {
  if (!/^[a-f0-9-]{36}$/i.test(jobId)) {
    throw new Error('Invalid render job ID.');
  }
  const session = renderSessions.get(jobId);
  if (!session) {
    throw new Error('Render session not found or expired.');
  }

  if (session.status === 'completed' && session.fileSizeBytes && session.probe?.valid) {
    session.lastAccessedAt = Date.now();
    return {
      jobId: session.jobId,
      downloadUrl: `/api/video/render/${session.jobId}/file`,
      filename: session.filename,
      format: session.format,
      width: session.probe.width || session.width,
      height: session.probe.height || session.height,
      fps: session.probe.fps || session.fps,
      durationSec: session.probe.durationSec || session.durationSec || session.framesReceived / session.fps,
      fileSizeBytes: session.fileSizeBytes,
      codec: session.codec,
      renderedAt: session.updatedAt,
      renderer: 'Native FFmpeg (server-side)',
      ffmpegVersion: session.ffmpegVersion || (await getFfmpegVersion()),
      exitCode: session.exitCode ?? 0,
      frameCount: session.probe.frameCount || session.framesReceived,
      probe: session.probe,
      stderrTail: session.stderrTail,
    };
  }

  session.status = 'finalizing';
  session.updatedAt = Date.now();

  if (session.framesReceived === 0) {
    abortVideoRenderSession(jobId);
    throw new Error('Video export failed: Generated MP4 is incomplete or corrupted. (0 frames received)');
  }

  if (session.ffmpeg?.stdin && !session.ffmpeg.stdin.writableEnded) {
    session.ffmpeg.stdin.end();
  }

  const exit = await session.exitPromise;
  session.exitCode = exit.code;
  session.ffmpeg = null;

  const ffmpegVersion = await getFfmpegVersion();
  session.ffmpegVersion = ffmpegVersion;

  if (exit.code !== 0) {
    session.status = 'failed';
    session.error =
      session.stderrTail.trim() || `FFmpeg exited abnormally with code ${exit.code}.`;
    fs.rmSync(session.outputPath, { force: true });
    throw new Error(
      `Video export failed: Generated ${session.format.toUpperCase()} is incomplete or corrupted. (${session.error})`
    );
  }

  if (!fs.existsSync(session.outputPath)) {
    session.status = 'failed';
    session.error = 'Rendered output file was not written to disk.';
    throw new Error(
      `Video export failed: Generated ${session.format.toUpperCase()} is incomplete or corrupted. (${session.error})`
    );
  }

  session.status = 'validating';
  session.updatedAt = Date.now();

  const stat = fs.statSync(session.outputPath);
  const probe = await validateRenderedVideoFile({
    filePath: session.outputPath,
    format: session.format,
    expectedWidth: session.width,
    expectedHeight: session.height,
    expectedFps: session.fps,
    expectedFrames: session.framesReceived,
  });

  if (!probe.valid) {
    session.status = 'failed';
    session.probe = probe;
    const reason = probe.validationNotes?.join(' ') || 'Output failed FFprobe validation.';
    session.error = reason;
    fs.rmSync(session.outputPath, { force: true });
    throw new Error(
      `Video export failed: Generated ${session.format.toUpperCase()} is incomplete or corrupted. (${reason})`
    );
  }

  session.status = 'completed';
  session.fileSizeBytes = stat.size;
  session.durationSec = Math.round(probe.durationSec * 10) / 10;
  session.probe = probe;
  session.updatedAt = Date.now();
  session.lastAccessedAt = session.updatedAt;

  return {
    jobId: session.jobId,
    downloadUrl: `/api/video/render/${session.jobId}/file`,
    filename: session.filename,
    format: session.format,
    width: probe.width,
    height: probe.height,
    fps: Math.round(probe.fps) || session.fps,
    durationSec: session.durationSec,
    fileSizeBytes: stat.size,
    codec: session.codec,
    renderedAt: session.updatedAt,
    renderer: 'Native FFmpeg (server-side)',
    ffmpegVersion,
    exitCode: exit.code,
    frameCount: probe.frameCount,
    probe,
    stderrTail: session.stderrTail,
  };
}

export function abortVideoRenderSession(jobId: string): void {
  if (!/^[a-f0-9-]{36}$/i.test(jobId)) return;
  const session = renderSessions.get(jobId);
  if (!session) return;
  if (session.ffmpeg) {
    try {
      session.ffmpeg.stdin?.destroy();
      session.ffmpeg.kill('SIGKILL');
    } catch {
      // ignore
    }
    session.ffmpeg = null;
  }
  session.status = 'failed';
  session.error = 'Cancelled by user.';
  fs.rmSync(session.outputPath, { force: true });
  renderSessions.delete(jobId);
}

export function deleteRenderedVideoSession(jobId: string): boolean {
  if (!/^[a-f0-9-]{36}$/i.test(jobId)) return false;
  const session = renderSessions.get(jobId);
  if (!session) return false;
  if (session.status === 'streaming' || session.status === 'finalizing') {
    abortVideoRenderSession(jobId);
    return true;
  }
  fs.rmSync(session.outputPath, { force: true });
  renderSessions.delete(jobId);
  return true;
}

export function getRenderedVideoFile(
  jobId: string
): { filePath: string; filename: string; mimeType: string; sizeBytes: number } | null {
  pruneExpiredArtifacts();
  if (!/^[a-f0-9-]{36}$/i.test(jobId)) return null;
  const session = renderSessions.get(jobId);
  if (!session || session.status !== 'completed' || !session.probe?.valid) return null;
  const resolved = path.resolve(session.outputPath);
  if (!resolved.startsWith(VIDEO_WORK_DIR + path.sep) || !fs.existsSync(resolved)) {
    return null;
  }
  const stat = fs.statSync(resolved);
  if (stat.size <= 0) return null;
  session.lastAccessedAt = Date.now();
  return {
    filePath: resolved,
    filename: session.filename,
    mimeType: session.format === 'webm' ? 'video/webm' : 'video/mp4',
    sizeBytes: stat.size,
  };
}
