import express, { type Request, type Response, type NextFunction } from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import {
  CAPTURE_RUNTIME_DEFAULTS,
  startCaptureJob,
  getCaptureJobStatus,
  discoverChromiumExecutable,
  type CaptureRequestOptions,
  type DeviceKind,
} from './server/captureService';
import { UrlValidationError } from './server/urlSecurity';
import { analyzeWebsiteForVideo } from './server/websiteAnalyzer';
import {
  abortFullAiVideoJob,
  assembleAiClipsOnServer,
  generateGeminiStoryboard,
  generateVeoClip,
  getAiVideoClipFile,
  getFullAiVideoJob,
  getProviderDiagnosticsSnapshot,
  getVeoCapabilities,
  regenerateSingleSceneWithGemini,
  retryAiJobClip,
  runGeminiOmniTestClip,
  startFullAiVideoJob,
  verifyGeminiOmniAccess,
  type ProviderTypedError,
} from './server/geminiClient';
import {
  abortVideoRenderSession,
  appendFramesToRenderSession,
  deleteRenderedVideoSession,
  finalizeVideoRenderSession,
  getRenderedVideoFile,
  isFfmpegAvailable,
  startVideoRenderSession,
  storeUploadedAudio,
} from './server/videoRenderer';
import type {
  CreativeGenerationMode,
  CreativeLevel,
  MotionComponentId,
  PresentationLanguage,
  VideoFormat,
  VideoScene,
  VideoStylePresetId,
  WebsiteAnalysis,
} from './src/types/video';
import type {
  AiTemplateComplexity,
  AiTemplateCreativeIntensity,
  AiTemplateGenerationSettings,
  AiTemplateReferenceImage,
  AiTemplateRefinementScope,
  DeclarativeTemplateConfig,
  TemplateAnimationConfig,
  TemplateAspectRatio,
  TemplateManifest,
  TemplateStoryboardDefinition,
} from './src/types/customTemplate';
import {
  AI_TEMPLATE_MODEL,
  AiTemplateGeneratorError,
  generateAiTemplateVariationsWithGemini,
  generateAiTemplateWithGemini,
  getAiTemplateGeneratorStatus,
  refineAiTemplateWithGemini,
  regenerateAiTemplateSceneWithGemini,
} from './server/aiTemplateGenerator';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const RATE_LIMIT_PER_MIN = Math.max(
  1,
  Math.round(Number(process.env.CAPTURE_RATE_LIMIT_PER_MIN || 10)) || 10
);

interface RateEntry {
  count: number;
  resetAt: number;
}
const ipRateMap = new Map<string, RateEntry>();

function captureRateLimiter(req: Request, res: Response, next: NextFunction): void {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const entry = ipRateMap.get(clientIp);
  if (!entry || now > entry.resetAt) {
    ipRateMap.set(clientIp, { count: 1, resetAt: now + 60_000 });
    next();
    return;
  }
  if (entry.count >= RATE_LIMIT_PER_MIN) {
    res.status(429).json({
      error: 'Too many capture requests. Please wait a minute before trying again, or upload screenshots manually.',
      code: 'RATE_LIMITED',
    });
    return;
  }
  entry.count += 1;
  next();
}

async function createApp(): Promise<http.Server> {
  const app = express();
  const httpServer = http.createServer(app);
  app.set('trust proxy', 1);
  // Larger payload parser specifically for frame chunks, AI reference frames, and audio uploads
  app.use('/api/video/render', express.json({ limit: '45mb' }));
  app.use('/api/video/ai', express.json({ limit: '45mb' }));
  app.use('/api/video/veo/generate', express.json({ limit: '20mb' }));
  app.use('/api/video/audio/upload', express.raw({ type: ['audio/*', 'application/octet-stream'], limit: '25mb' }));
  app.use(express.json({ limit: '2mb' }));

  // CORS headers when frontend is deployed separately from capture API
  app.use('/api', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', process.env.ALLOWED_ORIGIN || '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Range, X-Audio-Filename');
    res.setHeader(
      'Access-Control-Expose-Headers',
      'Content-Length, Content-Range, Content-Type, Content-Disposition, Accept-Ranges, X-Video-Total-Bytes'
    );
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', async (_req, res) => {
    const chromiumPath = discoverChromiumExecutable();
    const ffmpegAvailable = await isFfmpegAvailable();
    const veoCapabilities = await getVeoCapabilities();
    res.json({
      status: 'ok',
      chromiumAvailable: Boolean(chromiumPath),
      ffmpegAvailable,
      captureDefaults: {
        maxConcurrency: CAPTURE_RUNTIME_DEFAULTS.maxConcurrency,
        rateLimitPerMin: RATE_LIMIT_PER_MIN,
        timeoutMs: CAPTURE_RUNTIME_DEFAULTS.timeoutMs,
      },
      veoCapabilities,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/video/remotion-capabilities', async (_req, res) => {
    const chromiumPath = discoverChromiumExecutable();
    const ffmpegAvailable = await isFfmpegAvailable();
    const serverRendererInstalled = fs.existsSync(
      path.resolve(__dirname, 'node_modules/@remotion/renderer')
    );
    const bundlerInstalled = fs.existsSync(
      path.resolve(__dirname, 'node_modules/@remotion/bundler')
    );
    const serverSupported = Boolean(
      serverRendererInstalled && bundlerInstalled && chromiumPath && ffmpegAvailable
    );
    res.json({
      remotionBrowserSupported: true,
      remotionServerSupported: serverSupported,
      legacyFfmpegSupported: ffmpegAvailable,
      chromiumAvailable: Boolean(chromiumPath),
      ffmpegAvailable,
      serverReason: serverSupported
        ? 'Remotion Node.js SSR renderer available on server.'
        : 'Server-side @remotion/renderer + Webpack bundler is disabled in the Google AI Studio gVisor preview runtime to avoid heavy headless-browser bundling overhead. Use Remotion Browser Renderer (WebCodecs) for native MP4 rendering, or Legacy FFmpeg Server as fallback.',
    });
  });

  app.get('/api/capture', (_req, res) => {
    const chromiumPath = discoverChromiumExecutable();
    res.json({
      available: true,
      chromiumAvailable: Boolean(chromiumPath),
      mode: 'same-origin-integrated-server',
      endpoints: {
        capture: '/api/capture',
        start: '/api/capture/start',
        status: '/api/capture/status/:jobId',
      },
      defaults: {
        maxConcurrency: CAPTURE_RUNTIME_DEFAULTS.maxConcurrency,
        rateLimitPerMin: RATE_LIMIT_PER_MIN,
        timeoutMs: CAPTURE_RUNTIME_DEFAULTS.timeoutMs,
      },
    });
  });

  const handleStartCapture = async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as Partial<CaptureRequestOptions>;
      if (!body.url || typeof body.url !== 'string') {
        res.status(400).json({ error: 'Please provide a valid website URL.', code: 'MISSING_URL' });
        return;
      }

      const allowedDevices = new Set<DeviceKind>(['desktop', 'laptop', 'tablet', 'smartphone']);
      const devices = Array.isArray(body.devices)
        ? body.devices.filter((d): d is DeviceKind => allowedDevices.has(d))
        : undefined;

      const job = await startCaptureJob({
        url: body.url,
        devices,
        viewports: body.viewports,
        delayMs: body.delayMs,
        fullPage: body.fullPage,
        captureMode: body.captureMode,
        maxSegmentHeight: body.maxSegmentHeight,
        maxFullPageHeight: body.maxFullPageHeight,
        deviceScaleFactor:
          body.deviceScaleFactor === 2 ? 2 : body.deviceScaleFactor === 1 ? 1 : undefined,
      });

      res.status(202).json(job);
    } catch (err) {
      if (err instanceof UrlValidationError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      const message = err instanceof Error ? err.message : 'Unable to start capture job.';
      res.status(500).json({ error: message, code: 'SERVER_ERROR' });
    }
  };

  app.post('/api/capture', captureRateLimiter, handleStartCapture);
  app.post('/api/capture/start', captureRateLimiter, handleStartCapture);

  app.get('/api/capture/status/:jobId', (req, res) => {
    const job = getCaptureJobStatus(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Capture job expired or not found.', code: 'JOB_NOT_FOUND' });
      return;
    }
    res.json(job);
  });

  // =========================================================================
  // Creative Website Video Studio API Routes
  // =========================================================================

  app.post('/api/video/analyze', captureRateLimiter, async (req, res) => {
    try {
      const body = (req.body || {}) as { url?: string };
      if (!body.url || typeof body.url !== 'string') {
        res.status(400).json({ error: 'Please provide a valid website URL to analyze.' });
        return;
      }
      const analysis = await analyzeWebsiteForVideo(body.url);
      res.json({ analysis });
    } catch (err) {
      if (err instanceof UrlValidationError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      const message = err instanceof Error ? err.message : 'Website analysis failed.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/video/storyboard', async (req, res) => {
    try {
      const body = (req.body || {}) as {
        analysis?: WebsiteAnalysis;
        stylePreset?: VideoStylePresetId;
        targetDurationSec?: number;
        sceneCount?: number;
        customInstructions?: string;
        generationMode?: CreativeGenerationMode;
        creativeLevel?: CreativeLevel;
        creativeSeed?: number;
        language?: PresentationLanguage;
        previousComponents?: MotionComponentId[];
      };
      if (!body.analysis || !body.stylePreset) {
        res.status(400).json({ error: 'Website analysis and video style preset are required.' });
        return;
      }
      const result = await generateGeminiStoryboard({
        analysis: body.analysis,
        stylePreset: body.stylePreset,
        targetDurationSec: Number(body.targetDurationSec) || 30,
        sceneCount: typeof body.sceneCount === 'number' ? body.sceneCount : undefined,
        customInstructions:
          typeof body.customInstructions === 'string' ? body.customInstructions : undefined,
        generationMode: body.generationMode,
        creativeLevel: body.creativeLevel,
        creativeSeed: typeof body.creativeSeed === 'number' ? body.creativeSeed : undefined,
        language: body.language,
        previousComponents: Array.isArray(body.previousComponents)
          ? body.previousComponents
          : undefined,
      });
      if (!result) {
        res.json({ scenes: null, concept: null, source: 'deterministic' });
        return;
      }
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Storyboard generation failed.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/video/regenerate-scene', async (req, res) => {
    try {
      const body = (req.body || {}) as {
        analysis?: WebsiteAnalysis;
        scene?: VideoScene;
        stylePreset?: VideoStylePresetId;
        creativePrompt?: string;
        language?: PresentationLanguage;
      };
      if (!body.analysis || !body.scene || !body.stylePreset) {
        res.status(400).json({ error: 'Website analysis, scene, and stylePreset are required.' });
        return;
      }
      const updated = await regenerateSingleSceneWithGemini({
        analysis: body.analysis,
        scene: body.scene,
        stylePreset: body.stylePreset,
        creativePrompt: typeof body.creativePrompt === 'string' ? body.creativePrompt : undefined,
        language: body.language,
      });
      if (!updated) {
        res.json({ scene: null, source: 'deterministic' });
        return;
      }
      res.json({ scene: updated, source: 'gemini' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Scene regeneration failed.';
      res.status(500).json({ error: message });
    }
  });

  const serveBinaryVideoFile = (
    req: Request,
    res: Response,
    file: { filePath: string; filename: string; mimeType: string; sizeBytes: number }
  ) => {
    const download = req.query.download === '1';
    res.setHeader(
      'Content-Disposition',
      `${download ? 'attachment' : 'inline'}; filename="${file.filename}"`
    );
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'no-store, no-transform');
    res.setHeader('Content-Encoding', 'identity');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Video-Total-Bytes', String(file.sizeBytes));

    const streamRange = (start: number, end: number, partial: boolean) => {
      const clampedEnd = Math.min(file.sizeBytes - 1, end);
      if (
        !Number.isFinite(start) ||
        !Number.isFinite(clampedEnd) ||
        start < 0 ||
        start > clampedEnd ||
        start >= file.sizeBytes
      ) {
        res.setHeader('Content-Range', `bytes */${file.sizeBytes}`);
        res.status(416).end();
        return;
      }

      const chunkLen = clampedEnd - start + 1;
      if (partial) {
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${clampedEnd}/${file.sizeBytes}`);
      } else {
        res.status(200);
      }
      res.setHeader('Content-Length', String(chunkLen));

      const stream = fs.createReadStream(file.filePath, { start, end: clampedEnd });
      stream.on('error', () => {
        if (!res.headersSent) {
          res.status(500).json({ error: 'Failed to read video file.' });
        } else {
          res.destroy();
        }
      });
      res.on('close', () => {
        stream.destroy();
      });
      stream.pipe(res);
    };

    if (req.query.start !== undefined || req.query.end !== undefined) {
      const qStart = Number(req.query.start ?? 0);
      const qEnd = req.query.end !== undefined ? Number(req.query.end) : file.sizeBytes - 1;
      streamRange(qStart, qEnd, true);
      return;
    }

    const range = req.headers.range;
    if (range) {
      const match = range.match(/^bytes=(\d*)-(\d*)$/);
      if (!match || (!match[1] && !match[2])) {
        res.setHeader('Content-Range', `bytes */${file.sizeBytes}`);
        res.status(416).end();
        return;
      }
      const start = match[1] ? Number(match[1]) : Math.max(0, file.sizeBytes - Number(match[2]));
      const end = match[1]
        ? match[2]
          ? Math.min(file.sizeBytes - 1, Number(match[2]))
          : file.sizeBytes - 1
        : file.sizeBytes - 1;
      streamRange(start, end, true);
      return;
    }

    streamRange(0, file.sizeBytes - 1, false);
  };

  const sendProviderErrorResponse = (res: Response, err: unknown, fallbackMessage: string) => {
    const typed = err as Partial<ProviderTypedError>;
    const statusCode =
      typeof typed.statusCode === 'number' && typed.statusCode >= 400 && typed.statusCode <= 599
        ? typed.statusCode
        : 500;
    res.status(statusCode).json({
      error: typed.message || fallbackMessage,
      code: typed.code || 'PROVIDER_API_ERROR',
      statusCode,
      troubleshooting: typed.troubleshooting,
      retryable: Boolean(typed.retryable),
      detail: typed.detail,
    });
  };

  app.get('/api/video/veo/capabilities', async (_req, res) => {
    res.json(await getVeoCapabilities());
  });

  app.get('/api/video/ai/diagnostics', async (req, res) => {
    try {
      const diagnostics =
        req.query.verify === '1'
          ? await verifyGeminiOmniAccess()
          : await getProviderDiagnosticsSnapshot();
      res.json(diagnostics);
    } catch (err) {
      sendProviderErrorResponse(res, err, 'Failed to read Gemini Omni provider diagnostics.');
    }
  });

  app.post('/api/video/ai/verify-access', async (_req, res) => {
    try {
      const diagnostics = await verifyGeminiOmniAccess();
      res.json(diagnostics);
    } catch (err) {
      sendProviderErrorResponse(res, err, 'Failed to verify Gemini Omni v1beta access.');
    }
  });

  app.post('/api/video/ai/test-clip', captureRateLimiter, async (req, res) => {
    try {
      const body = (req.body || {}) as {
        prompt?: string;
        referenceImageDataUrl?: string;
        projectSlug?: string;
        costApproved?: boolean;
      };
      const result = await runGeminiOmniTestClip({
        prompt: typeof body.prompt === 'string' ? body.prompt : undefined,
        referenceImageDataUrl:
          typeof body.referenceImageDataUrl === 'string' ? body.referenceImageDataUrl : undefined,
        projectSlug: typeof body.projectSlug === 'string' ? body.projectSlug : undefined,
        costApproved: body.costApproved === true,
      });
      res.json(result);
    } catch (err) {
      sendProviderErrorResponse(res, err, 'Gemini Omni single-clip API test failed.');
    }
  });

  app.post('/api/video/veo/generate', captureRateLimiter, async (req, res) => {
    try {
      const body = (req.body || {}) as {
        prompt?: string;
        durationSec?: number;
        aspectRatio?: '16:9' | '9:16';
        resolution?: '720p' | '1080p' | '4k';
        referenceImageDataUrl?: string;
        referenceImageDataUrls?: string[];
        store?: boolean;
        previousInteractionId?: string;
        projectSlug?: string;
        costApproved?: boolean;
      };
      const result = await generateVeoClip({
        prompt: String(body.prompt || ''),
        durationSec: Number(body.durationSec) || 6,
        aspectRatio: body.aspectRatio === '9:16' ? '9:16' : '16:9',
        resolution: body.resolution === '4k' ? '4k' : body.resolution === '1080p' ? '1080p' : '720p',
        referenceImageDataUrl:
          typeof body.referenceImageDataUrl === 'string' ? body.referenceImageDataUrl : undefined,
        referenceImageDataUrls: Array.isArray(body.referenceImageDataUrls)
          ? body.referenceImageDataUrls.filter((u): u is string => typeof u === 'string')
          : undefined,
        store: body.store === true,
        previousInteractionId:
          typeof body.previousInteractionId === 'string' ? body.previousInteractionId : undefined,
        projectSlug: typeof body.projectSlug === 'string' ? body.projectSlug : undefined,
        costApproved: body.costApproved === true,
      });
      res.json(result);
    } catch (err) {
      sendProviderErrorResponse(res, err, 'Google Gemini Omni video generation failed.');
    }
  });

  app.post('/api/video/ai/generate-full', captureRateLimiter, (req, res) => {
    try {
      const body = (req.body || {}) as {
        engine?: 'gemini-omni' | 'google-veo';
        aspectRatio?: '16:9' | '9:16';
        resolution?: '720p' | '1080p' | '4k';
        targetDurationSec?: number;
        projectSlug?: string;
        costApproved?: boolean;
        clips?: Array<{
          clipIndex: number;
          sceneNumbers: number[];
          sceneTitle: string;
          prompt: string;
          durationSec: number;
          referenceImageDataUrls?: string[];
          useChainedPreviousInteraction?: boolean;
        }>;
      };
      const job = startFullAiVideoJob({
        engine: body.engine === 'google-veo' ? 'google-veo' : 'gemini-omni',
        aspectRatio: body.aspectRatio === '9:16' ? '9:16' : '16:9',
        resolution: body.resolution === '4k' ? '4k' : body.resolution === '1080p' ? '1080p' : '720p',
        targetDurationSec: Number(body.targetDurationSec) || 30,
        projectSlug: typeof body.projectSlug === 'string' ? body.projectSlug : undefined,
        costApproved: body.costApproved === true,
        clips: Array.isArray(body.clips) ? body.clips : [],
      });
      res.status(202).json(job);
    } catch (err) {
      sendProviderErrorResponse(res, err, 'Unable to start Gemini Omni video generation job.');
    }
  });

  app.get('/api/video/ai/job/:jobId', (req, res) => {
    const job = getFullAiVideoJob(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'AI video job not found or expired.' });
      return;
    }
    res.json(job);
  });

  app.post('/api/video/ai/job/:jobId/retry-clip/:clipIndex', captureRateLimiter, async (req, res) => {
    try {
      const clipIndex = Number(req.params.clipIndex);
      const body = (req.body || {}) as { costApproved?: boolean };
      if (!Number.isInteger(clipIndex) || clipIndex < 0) {
        res.status(400).json({ error: 'Invalid clip index.', code: 'INVALID_CLIP_INDEX' });
        return;
      }
      const job = await retryAiJobClip({
        jobId: req.params.jobId,
        clipIndex,
        costApproved: body.costApproved === true,
      });
      res.json(job);
    } catch (err) {
      sendProviderErrorResponse(res, err, 'Failed to retry scene clip.');
    }
  });

  app.post('/api/video/ai/job/:jobId/abort', (req, res) => {
    const ok = abortFullAiVideoJob(req.params.jobId);
    res.json({ ok });
  });

  app.post('/api/video/ai/assemble', async (req, res) => {
    try {
      const body = (req.body || {}) as {
        clipIds?: string[];
        projectSlug?: string;
        aspectRatio?: '16:9' | '9:16';
        resolution?: '720p' | '1080p' | '4k';
        engineLabel?: string;
      };
      const result = await assembleAiClipsOnServer({
        clipIds: Array.isArray(body.clipIds)
          ? body.clipIds.filter((c): c is string => typeof c === 'string')
          : [],
        projectSlug: typeof body.projectSlug === 'string' ? body.projectSlug : undefined,
        aspectRatio: body.aspectRatio === '9:16' ? '9:16' : '16:9',
        resolution: body.resolution === '4k' ? '4k' : body.resolution === '1080p' ? '1080p' : '720p',
        engineLabel: typeof body.engineLabel === 'string' ? body.engineLabel : undefined,
      });
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to assemble AI video clips.';
      res.status(400).json({ error: message });
    }
  });

  app.head('/api/video/ai/clip/:clipId', (req, res) => {
    const file = getAiVideoClipFile(req.params.clipId);
    if (!file) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Length', String(file.sizeBytes));
    res.setHeader('X-Video-Total-Bytes', String(file.sizeBytes));
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'no-store, no-transform');
    res.setHeader('Content-Encoding', 'identity');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200).end();
  });

  app.get('/api/video/ai/clip/:clipId', (req, res) => {
    const file = getAiVideoClipFile(req.params.clipId);
    if (!file) {
      res.status(404).json({ error: 'AI video clip not found or expired.', code: 'VIDEO_NOT_FOUND' });
      return;
    }
    serveBinaryVideoFile(req, res, file);
  });

  app.get('/api/video/veo/clip/:clipId', (req, res) => {
    const file = getAiVideoClipFile(req.params.clipId);
    if (!file) {
      res.status(404).json({ error: 'Veo clip not found or expired.' });
      return;
    }
    serveBinaryVideoFile(req, res, file);
  });

  app.post('/api/video/audio/upload', (req, res) => {
    try {
      const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const mimeType = String(req.headers['content-type'] || 'audio/mpeg');
      const originalName = decodeURIComponent(
        String(req.headers['x-audio-filename'] || 'soundtrack.mp3')
      );
      const stored = storeUploadedAudio({ buffer: buf, mimeType, originalName });
      res.json(stored);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Audio upload failed.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/video/render/start', async (req, res) => {
    try {
      const ffmpegOk = await isFfmpegAvailable();
      if (!ffmpegOk) {
        res.status(503).json({ error: 'FFmpeg is not available on the rendering server.' });
        return;
      }
      const body = (req.body || {}) as {
        width?: number;
        height?: number;
        fps?: number;
        format?: VideoFormat;
        totalFrames?: number;
        projectSlug?: string;
        audioId?: string | null;
        audioVolume?: number;
        sfxEnabled?: boolean;
      };
      const session = startVideoRenderSession({
        width: Number(body.width) || 1920,
        height: Number(body.height) || 1080,
        fps: Number(body.fps) || 30,
        format: body.format === 'webm' ? 'webm' : 'mp4',
        totalFrames: Number(body.totalFrames) || 300,
        projectSlug: typeof body.projectSlug === 'string' ? body.projectSlug : undefined,
        audioId: typeof body.audioId === 'string' ? body.audioId : null,
        audioVolume: typeof body.audioVolume === 'number' ? body.audioVolume : 0.65,
        sfxEnabled: body.sfxEnabled === true,
      });
      res.status(201).json(session);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to start video render session.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/video/render/:jobId/frames', async (req, res) => {
    try {
      const body = (req.body || {}) as { frames?: string[] };
      if (!Array.isArray(body.frames) || body.frames.length === 0) {
        res.status(400).json({ error: 'Missing frames array.' });
        return;
      }
      const buffers = body.frames.map((b64) => {
        const clean = typeof b64 === 'string' ? b64.replace(/^data:image\/jpeg;base64,/, '') : '';
        return Buffer.from(clean, 'base64');
      });
      const progress = await appendFramesToRenderSession(req.params.jobId, buffers);
      res.json(progress);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to append rendered frames.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/video/render/:jobId/finalize', async (req, res) => {
    try {
      const artifact = await finalizeVideoRenderSession(req.params.jobId);
      res.json(artifact);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to finalize rendered video.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/video/render/:jobId/abort', (req, res) => {
    abortVideoRenderSession(req.params.jobId);
    res.json({ ok: true });
  });

  app.delete('/api/video/render/:jobId', (req, res) => {
    const removed = deleteRenderedVideoSession(req.params.jobId);
    res.json({ ok: true, removed });
  });

  app.head('/api/video/render/:jobId/file', (req, res) => {
    const file = getRenderedVideoFile(req.params.jobId);
    if (!file) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Length', String(file.sizeBytes));
    res.setHeader('X-Video-Total-Bytes', String(file.sizeBytes));
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'no-store, no-transform');
    res.setHeader('Content-Encoding', 'identity');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200).end();
  });

  app.get('/api/video/render/:jobId/file', (req, res) => {
    const file = getRenderedVideoFile(req.params.jobId);
    if (!file) {
      res.status(404).json({ error: 'Rendered video file not found or expired.', code: 'VIDEO_NOT_FOUND' });
      return;
    }

    const download = req.query.download === '1';
    res.setHeader(
      'Content-Disposition',
      `${download ? 'attachment' : 'inline'}; filename="${file.filename}"`
    );
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'no-store, no-transform');
    res.setHeader('Content-Encoding', 'identity');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Video-Total-Bytes', String(file.sizeBytes));

    const streamRange = (start: number, end: number, partial: boolean) => {
      const clampedEnd = Math.min(file.sizeBytes - 1, end);
      if (
        !Number.isFinite(start) ||
        !Number.isFinite(clampedEnd) ||
        start < 0 ||
        start > clampedEnd ||
        start >= file.sizeBytes
      ) {
        res.setHeader('Content-Range', `bytes */${file.sizeBytes}`);
        res.status(416).end();
        return;
      }

      const chunkLen = clampedEnd - start + 1;
      if (partial) {
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${clampedEnd}/${file.sizeBytes}`);
      } else {
        res.status(200);
      }
      res.setHeader('Content-Length', String(chunkLen));

      const stream = fs.createReadStream(file.filePath, { start, end: clampedEnd });
      stream.on('error', () => {
        if (!res.headersSent) {
          res.status(500).json({ error: 'Failed to read rendered video file.' });
        } else {
          res.destroy();
        }
      });
      res.on('close', () => {
        stream.destroy();
      });
      stream.pipe(res);
    };

    // Proxy-proof explicit byte chunk query parameters (?start=0&end=4194303)
    if (req.query.start !== undefined || req.query.end !== undefined) {
      const qStart = Number(req.query.start ?? 0);
      const qEnd = req.query.end !== undefined ? Number(req.query.end) : file.sizeBytes - 1;
      streamRange(qStart, qEnd, true);
      return;
    }

    const range = req.headers.range;
    if (range) {
      const match = range.match(/^bytes=(\d*)-(\d*)$/);
      if (!match || (!match[1] && !match[2])) {
        res.setHeader('Content-Range', `bytes */${file.sizeBytes}`);
        res.status(416).end();
        return;
      }
      const start = match[1] ? Number(match[1]) : Math.max(0, file.sizeBytes - Number(match[2]));
      const end = match[1]
        ? match[2]
          ? Math.min(file.sizeBytes - 1, Number(match[2]))
          : file.sizeBytes - 1
        : file.sizeBytes - 1;
      streamRange(start, end, true);
      return;
    }

    streamRange(0, file.sizeBytes - 1, false);
  });

  // ============================================================================
  // Native AI Template Generator API Routes (/api/templates/*)
  // ============================================================================
  app.use('/api/templates', express.json({ limit: '15mb' }));

  const ALLOWED_AI_INTENSITIES = new Set<AiTemplateCreativeIntensity>([
    'minimal',
    'premium',
    'extra-creative',
    'experimental',
  ]);
  const ALLOWED_AI_COMPLEXITIES = new Set<AiTemplateComplexity>(['clean', 'layered', 'cinematic']);
  const ALLOWED_AI_ASPECTS = new Set<TemplateAspectRatio>(['16:9', '1:1', '9:16']);
  const ALLOWED_AI_LANGS = new Set(['en', 'fr', 'ar']);
  const ALLOWED_REFINEMENT_SCOPES = new Set<AiTemplateRefinementScope>([
    'entire-template',
    'single-scene',
    'storyboard',
    'animation-sequence',
    'device-composition',
    'typography',
    'background',
    'transitions',
  ]);
  const ALLOWED_REF_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);

  const validateAiTemplateSettings = (
    raw: unknown
  ): { ok: true; settings: AiTemplateGenerationSettings } | { ok: false; error: string } => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'Missing generation settings object.' };
    }
    const obj = raw as Record<string, unknown>;
    const description = typeof obj.description === 'string' ? obj.description.trim() : '';
    if (description.length < 8) {
      return {
        ok: false,
        error: 'Please enter a creative description of at least 8 characters.',
      };
    }
    if (description.length > 4000) {
      return { ok: false, error: 'Creative description must be 4,000 characters or fewer.' };
    }

    const durationSec = Number(obj.durationSec);
    if (!Number.isFinite(durationSec) || durationSec < 5 || durationSec > 180) {
      return { ok: false, error: 'Video duration must be between 5 and 180 seconds.' };
    }

    const creativeIntensity = ALLOWED_AI_INTENSITIES.has(
      obj.creativeIntensity as AiTemplateCreativeIntensity
    )
      ? (obj.creativeIntensity as AiTemplateCreativeIntensity)
      : 'premium';
    const aspectRatio = ALLOWED_AI_ASPECTS.has(obj.aspectRatio as TemplateAspectRatio)
      ? (obj.aspectRatio as TemplateAspectRatio)
      : '16:9';
    const animationComplexity = ALLOWED_AI_COMPLEXITIES.has(
      obj.animationComplexity as AiTemplateComplexity
    )
      ? (obj.animationComplexity as AiTemplateComplexity)
      : 'layered';
    const language = ALLOWED_AI_LANGS.has(String(obj.language))
      ? (obj.language as 'en' | 'fr' | 'ar')
      : 'en';

    const referenceImages: AiTemplateReferenceImage[] = [];
    if (Array.isArray(obj.referenceImages)) {
      if (obj.referenceImages.length > 3) {
        return { ok: false, error: 'Maximum 3 reference images are allowed.' };
      }
      for (const item of obj.referenceImages) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const mimeType = String(rec.mimeType || '');
        const dataUrl = String(rec.dataUrl || '');
        if (!ALLOWED_REF_IMAGE_MIMES.has(mimeType)) {
          return {
            ok: false,
            error: 'Reference images must be PNG, JPEG, or WebP.',
          };
        }
        if (!dataUrl.startsWith(`data:${mimeType};base64,`) || dataUrl.length > 3_600_000) {
          return {
            ok: false,
            error: 'Each reference image must be a valid base64 image under 2.5 MB.',
          };
        }
        referenceImages.push({
          id: String(rec.id || `ref-${referenceImages.length + 1}`).slice(0, 64),
          name: String(rec.name || `reference-${referenceImages.length + 1}`).slice(0, 120),
          mimeType: mimeType as AiTemplateReferenceImage['mimeType'],
          dataUrl,
          sizeBytes: Number(rec.sizeBytes) || dataUrl.length,
        });
      }
    }

    return {
      ok: true,
      settings: {
        templateName:
          typeof obj.templateName === 'string' && obj.templateName.trim()
            ? obj.templateName.trim().slice(0, 80)
            : undefined,
        description,
        creativeIntensity,
        durationSec: Math.round(durationSec),
        aspectRatio,
        animationComplexity,
        language,
        preferredVisualStyle:
          typeof obj.preferredVisualStyle === 'string' && obj.preferredVisualStyle.trim()
            ? obj.preferredVisualStyle.trim().slice(0, 240)
            : undefined,
        referenceTemplateId:
          typeof obj.referenceTemplateId === 'string' && obj.referenceTemplateId.trim()
            ? obj.referenceTemplateId.trim().slice(0, 80)
            : undefined,
        referenceTemplateName:
          typeof obj.referenceTemplateName === 'string' && obj.referenceTemplateName.trim()
            ? obj.referenceTemplateName.trim().slice(0, 120)
            : undefined,
        referenceImages: referenceImages.length > 0 ? referenceImages : undefined,
      },
    };
  };

  const sendAiTemplateError = (res: Response, err: unknown, fallbackMessage: string) => {
    if (err instanceof AiTemplateGeneratorError) {
      res.status(err.statusCode).json({
        error: err.message,
        code: err.code,
        validationErrors: err.validationErrors,
      });
      return;
    }
    const msg = err instanceof Error ? err.message : fallbackMessage;
    res.status(500).json({ error: msg, code: 'AI_TEMPLATE_INTERNAL_ERROR' });
  };

  app.get('/api/templates/ai-status', (_req, res) => {
    res.json(getAiTemplateGeneratorStatus());
  });

  app.post('/api/templates/ai-generate', captureRateLimiter, async (req, res) => {
    try {
      const body = (req.body || {}) as { settings?: unknown };
      const validated = validateAiTemplateSettings(body.settings);
      if (!validated.ok) {
        res.status(400).json({ error: validated.error, code: 'INVALID_REQUEST' });
        return;
      }
      const bundle = await generateAiTemplateWithGemini(validated.settings);
      res.json({ bundle, model: AI_TEMPLATE_MODEL });
    } catch (err) {
      sendAiTemplateError(res, err, 'Failed to generate AI video template.');
    }
  });

  app.post('/api/templates/ai-variations', captureRateLimiter, async (req, res) => {
    try {
      const body = (req.body || {}) as { settings?: unknown; count?: unknown };
      const validated = validateAiTemplateSettings(body.settings);
      if (!validated.ok) {
        res.status(400).json({ error: validated.error, code: 'INVALID_REQUEST' });
        return;
      }
      const requestedCount = Math.max(2, Math.min(3, Number(body.count) || 3));
      const variations = await generateAiTemplateVariationsWithGemini(
        validated.settings,
        requestedCount
      );
      res.json({ variations, model: AI_TEMPLATE_MODEL });
    } catch (err) {
      sendAiTemplateError(res, err, 'Failed to generate creative template variations.');
    }
  });

  app.post('/api/templates/ai-refine', captureRateLimiter, async (req, res) => {
    try {
      const body = (req.body || {}) as {
        currentBundle?: {
          manifest?: TemplateManifest;
          templateConfig?: DeclarativeTemplateConfig;
          storyboard?: TemplateStoryboardDefinition;
          animationConfig?: TemplateAnimationConfig;
          readmeMarkdown?: string;
        };
        instruction?: unknown;
        scope?: unknown;
        targetSceneId?: unknown;
        settings?: unknown;
      };

      const instruction = typeof body.instruction === 'string' ? body.instruction.trim() : '';
      if (instruction.length < 3 || instruction.length > 2000) {
        res.status(400).json({
          error: 'Please enter a refinement instruction between 3 and 2,000 characters.',
          code: 'INVALID_REQUEST',
        });
        return;
      }
      const scope = ALLOWED_REFINEMENT_SCOPES.has(body.scope as AiTemplateRefinementScope)
        ? (body.scope as AiTemplateRefinementScope)
        : 'entire-template';

      const cb = body.currentBundle;
      if (!cb?.manifest || !cb?.templateConfig || !cb?.storyboard || !cb?.animationConfig) {
        res.status(400).json({
          error: 'Current template bundle is required for AI refinement.',
          code: 'INVALID_REQUEST',
        });
        return;
      }

      const validated = validateAiTemplateSettings(body.settings);
      if (!validated.ok) {
        res.status(400).json({ error: validated.error, code: 'INVALID_REQUEST' });
        return;
      }

      const bundle = await refineAiTemplateWithGemini({
        currentBundle: {
          manifest: cb.manifest,
          templateConfig: cb.templateConfig,
          storyboard: cb.storyboard,
          animationConfig: cb.animationConfig,
          readmeMarkdown: cb.readmeMarkdown,
        },
        instruction,
        scope,
        targetSceneId: typeof body.targetSceneId === 'string' ? body.targetSceneId : undefined,
        settings: validated.settings,
      });
      res.json({ bundle, model: AI_TEMPLATE_MODEL });
    } catch (err) {
      sendAiTemplateError(res, err, 'Failed to refine AI video template.');
    }
  });

  app.post('/api/templates/ai-regenerate-scene', captureRateLimiter, async (req, res) => {
    try {
      const body = (req.body || {}) as {
        currentBundle?: {
          manifest?: TemplateManifest;
          templateConfig?: DeclarativeTemplateConfig;
          storyboard?: TemplateStoryboardDefinition;
          animationConfig?: TemplateAnimationConfig;
          readmeMarkdown?: string;
        };
        sceneId?: unknown;
        instruction?: unknown;
        settings?: unknown;
      };
      const cb = body.currentBundle;
      const sceneId = typeof body.sceneId === 'string' ? body.sceneId.trim() : '';
      if (!cb?.manifest || !cb?.templateConfig || !cb?.storyboard || !cb?.animationConfig || !sceneId) {
        res.status(400).json({
          error: 'Current template bundle and target sceneId are required.',
          code: 'INVALID_REQUEST',
        });
        return;
      }
      const validated = validateAiTemplateSettings(body.settings);
      if (!validated.ok) {
        res.status(400).json({ error: validated.error, code: 'INVALID_REQUEST' });
        return;
      }
      const bundle = await regenerateAiTemplateSceneWithGemini({
        currentBundle: {
          manifest: cb.manifest,
          templateConfig: cb.templateConfig,
          storyboard: cb.storyboard,
          animationConfig: cb.animationConfig,
          readmeMarkdown: cb.readmeMarkdown,
        },
        sceneId,
        instruction: typeof body.instruction === 'string' ? body.instruction.trim().slice(0, 1000) : undefined,
        settings: validated.settings,
      });
      res.json({ bundle, model: AI_TEMPLATE_MODEL });
    } catch (err) {
      sendAiTemplateError(res, err, 'Failed to regenerate scene.');
    }
  });

  // In development, mount Vite middleware; in production, serve built dist/
  if (process.env.NODE_ENV !== 'production') {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server: httpServer },
        ws: hmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });

    if (hmrDisabled) {
      app.get('/@vite/client', (_req, res) => {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {}
`);
      });
    }

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  return httpServer;
}

createApp()
  .then((httpServer) => {
    httpServer.listen(PORT, '0.0.0.0', () => {
      console.log(`Mockup Studio server listening on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Failed to start Mockup Studio server:', err);
    process.exit(1);
  });
