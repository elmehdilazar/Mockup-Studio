import type {
  AiApiErrorDetail,
  AiApiTestClipResult,
  AiFullVideoJobStatus,
  AiProviderDiagnostics,
  CreativeDirectionConcept,
  CreativeGenerationMode,
  CreativeLevel,
  MotionComponentId,
  PresentationLanguage,
  RenderedVideoArtifact,
  VeoCapabilities,
  VideoAudioTrack,
  VideoFormat,
  VideoScene,
  VideoStylePresetId,
  WebsiteAnalysis,
} from '../types/video';

export interface StructuredApiError extends Error {
  statusCode?: number;
  code?: string;
  troubleshooting?: string;
  retryable?: boolean;
  detail?: AiApiErrorDetail;
}

function buildStructuredError(
  payload: Record<string, unknown>,
  fallbackMessage: string,
  httpStatus: number
): StructuredApiError {
  const err = new Error(
    typeof payload.error === 'string' && payload.error ? payload.error : fallbackMessage
  ) as StructuredApiError;
  err.statusCode = typeof payload.statusCode === 'number' ? payload.statusCode : httpStatus;
  err.code = typeof payload.code === 'string' ? payload.code : undefined;
  err.troubleshooting =
    typeof payload.troubleshooting === 'string' ? payload.troubleshooting : undefined;
  err.retryable = typeof payload.retryable === 'boolean' ? payload.retryable : undefined;
  if (payload.detail && typeof payload.detail === 'object') {
    err.detail = payload.detail as AiApiErrorDetail;
  }
  return err;
}

export async function analyzeWebsiteApi(url: string): Promise<WebsiteAnalysis> {
  const res = await fetch('/api/video/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload.analysis) {
    throw new Error(payload.error || 'Failed to analyze website structure.');
  }
  return payload.analysis as WebsiteAnalysis;
}

export async function generateAiStoryboardApi(params: {
  analysis: WebsiteAnalysis;
  stylePreset: VideoStylePresetId;
  targetDurationSec: number;
  sceneCount?: number;
  customInstructions?: string;
  generationMode?: CreativeGenerationMode;
  creativeLevel?: CreativeLevel;
  creativeSeed?: number;
  language?: PresentationLanguage;
  previousComponents?: MotionComponentId[];
}): Promise<{
  scenes: VideoScene[] | null;
  concept: CreativeDirectionConcept | null;
  recommendedStylePreset?: VideoStylePresetId;
  source: 'gemini' | 'deterministic';
}> {
  const res = await fetch('/api/video/storyboard', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    return { scenes: null, concept: null, source: 'deterministic' };
  }
  const data = await res.json().catch(() => ({ scenes: null, concept: null, source: 'deterministic' }));
  return {
    scenes: Array.isArray(data.scenes) ? (data.scenes as VideoScene[]) : null,
    concept: data.concept && typeof data.concept === 'object' ? (data.concept as CreativeDirectionConcept) : null,
    recommendedStylePreset: typeof data.recommendedStylePreset === 'string'
      ? (data.recommendedStylePreset as VideoStylePresetId)
      : undefined,
    source: data.source === 'gemini' ? 'gemini' : 'deterministic',
  };
}

export async function regenerateSceneWithAiApi(params: {
  analysis: WebsiteAnalysis;
  scene: VideoScene;
  stylePreset: VideoStylePresetId;
  creativePrompt?: string;
  language?: PresentationLanguage;
}): Promise<{ scene: VideoScene | null; source: 'gemini' | 'deterministic' }> {
  const res = await fetch('/api/video/regenerate-scene', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    return { scene: null, source: 'deterministic' };
  }
  const data = await res.json().catch(() => ({ scene: null, source: 'deterministic' }));
  return {
    scene: data.scene && typeof data.scene === 'object' ? (data.scene as VideoScene) : null,
    source: data.source === 'gemini' ? 'gemini' : 'deterministic',
  };
}

export async function fetchVeoCapabilitiesApi(): Promise<VeoCapabilities> {
  const res = await fetch('/api/video/veo/capabilities', { credentials: 'same-origin' });
  if (!res.ok) {
    throw new Error('Unable to query Google AI video capabilities.');
  }
  return (await res.json()) as VeoCapabilities;
}

export async function fetchAiProviderDiagnosticsApi(
  verify = false
): Promise<AiProviderDiagnostics> {
  const res = await fetch(`/api/video/ai/diagnostics${verify ? '?verify=1' : ''}`, {
    credentials: 'same-origin',
    cache: 'no-store',
  });
  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw buildStructuredError(payload, 'Unable to read provider diagnostics.', res.status);
  }
  return payload as unknown as AiProviderDiagnostics;
}

export async function verifyAiProviderAccessApi(): Promise<AiProviderDiagnostics> {
  const res = await fetch('/api/video/ai/verify-access', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
  });
  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw buildStructuredError(payload, 'Failed to verify Gemini Omni API access.', res.status);
  }
  return payload as unknown as AiProviderDiagnostics;
}

export async function runAiVideoTestClipApi(params: {
  prompt?: string;
  referenceImageDataUrl?: string;
  projectSlug?: string;
  costApproved: boolean;
}): Promise<AiApiTestClipResult> {
  const res = await fetch('/api/video/ai/test-clip', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || !payload.clipId) {
    throw buildStructuredError(payload, 'Test Video API request failed.', res.status);
  }
  return payload as unknown as AiApiTestClipResult;
}

export async function generateVeoClipApi(params: {
  prompt: string;
  durationSec: number;
  aspectRatio: '16:9' | '9:16';
  resolution: '720p' | '1080p' | '4k';
  referenceImageDataUrl?: string;
  referenceImageDataUrls?: string[];
  store?: boolean;
  previousInteractionId?: string;
  projectSlug?: string;
  costApproved: boolean;
}): Promise<{ clipId: string; clipUrl: string; interactionId?: string; mimeType: string; sizeBytes: number }> {
  const res = await fetch('/api/video/veo/generate', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw buildStructuredError(payload, 'Google Gemini Omni generation failed.', res.status);
  }
  return payload as {
    clipId: string;
    clipUrl: string;
    interactionId?: string;
    mimeType: string;
    sizeBytes: number;
  };
}

export async function startFullAiVideoJobApi(params: {
  engine: 'gemini-omni' | 'google-veo';
  aspectRatio: '16:9' | '9:16';
  resolution: '720p' | '1080p' | '4k';
  targetDurationSec: number;
  projectSlug?: string;
  costApproved: boolean;
  clips: Array<{
    clipIndex: number;
    sceneNumbers: number[];
    sceneTitle: string;
    prompt: string;
    durationSec: number;
    referenceImageDataUrls?: string[];
    useChainedPreviousInteraction?: boolean;
  }>;
}): Promise<AiFullVideoJobStatus> {
  const res = await fetch('/api/video/ai/generate-full', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || !payload.jobId) {
    throw buildStructuredError(
      payload,
      'Failed to start coordinated AI video generation.',
      res.status
    );
  }
  return payload as unknown as AiFullVideoJobStatus;
}

export async function getFullAiVideoJobApi(jobId: string): Promise<AiFullVideoJobStatus> {
  const res = await fetch(`/api/video/ai/job/${jobId}`, {
    credentials: 'same-origin',
    cache: 'no-store',
  });
  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || !payload.jobId) {
    throw buildStructuredError(payload, 'AI video job not found or expired.', res.status);
  }
  return payload as unknown as AiFullVideoJobStatus;
}

export async function retryAiJobClipApi(
  jobId: string,
  clipIndex: number,
  costApproved: boolean
): Promise<AiFullVideoJobStatus> {
  const res = await fetch(`/api/video/ai/job/${jobId}/retry-clip/${clipIndex}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ costApproved }),
  });
  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || !payload.jobId) {
    throw buildStructuredError(payload, `Failed to retry clip ${clipIndex + 1}.`, res.status);
  }
  return payload as unknown as AiFullVideoJobStatus;
}

export async function abortFullAiVideoJobApi(jobId: string): Promise<void> {
  await fetch(`/api/video/ai/job/${jobId}/abort`, {
    method: 'POST',
    credentials: 'same-origin',
  }).catch(() => {});
}

export async function assembleAiClipsApi(params: {
  clipIds: string[];
  projectSlug?: string;
  aspectRatio?: '16:9' | '9:16';
  resolution?: '720p' | '1080p' | '4k';
  engineLabel?: string;
}): Promise<{
  artifact: RenderedVideoArtifact;
  assemblyMode: 'single-clip-passthrough' | 'lossless-concat' | 'normalized-h264';
}> {
  const res = await fetch('/api/video/ai/assemble', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload.artifact) {
    throw new Error(payload.error || 'Failed to assemble AI video clips.');
  }
  return payload;
}

export async function uploadAudioTrackApi(file: File): Promise<VideoAudioTrack> {
  const arrayBuf = await file.arrayBuffer();
  const res = await fetch('/api/video/audio/upload', {
    method: 'POST',
    headers: {
      'Content-Type': file.type || 'audio/mpeg',
      'X-Audio-Filename': encodeURIComponent(file.name),
    },
    body: arrayBuf,
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload.audioId) {
    throw new Error(payload.error || 'Failed to upload music file.');
  }
  return {
    audioId: payload.audioId,
    filename: payload.filename || file.name,
    sizeBytes: payload.sizeBytes || file.size,
    volume: 0.65,
  };
}

export async function startVideoRenderApi(params: {
  width: number;
  height: number;
  fps: number;
  format: VideoFormat;
  totalFrames: number;
  projectSlug: string;
  audioId?: string | null;
  audioVolume?: number;
  sfxEnabled?: boolean;
}): Promise<{ jobId: string; filename: string; width: number; height: number; fps: number; format: VideoFormat }> {
  const res = await fetch('/api/video/render/start', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload.jobId) {
    throw new Error(payload.error || 'Unable to start FFmpeg render session.');
  }
  return payload;
}

export async function sendRenderFramesChunkApi(
  jobId: string,
  frames: string[],
  signal?: AbortSignal
): Promise<{ framesReceived: number; totalFrames: number }> {
  const res = await fetch(`/api/video/render/${jobId}/frames`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ frames }),
    signal,
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload.error || 'Failed to stream rendered frames to FFmpeg.');
  }
  return payload;
}

export async function finalizeVideoRenderApi(
  jobId: string,
  signal?: AbortSignal
): Promise<RenderedVideoArtifact> {
  const res = await fetch(`/api/video/render/${jobId}/finalize`, {
    method: 'POST',
    credentials: 'same-origin',
    signal,
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload.downloadUrl) {
    throw new Error(
      payload.error || 'Video export failed: Generated MP4 is incomplete or corrupted.'
    );
  }
  return payload as RenderedVideoArtifact;
}

export async function abortVideoRenderApi(jobId: string): Promise<void> {
  await fetch(`/api/video/render/${jobId}/abort`, {
    method: 'POST',
    credentials: 'same-origin',
  }).catch(() => {});
}

export async function deleteRenderedVideoApi(jobId: string): Promise<void> {
  await fetch(`/api/video/render/${jobId}`, {
    method: 'DELETE',
    credentials: 'same-origin',
  }).catch(() => {});
}
