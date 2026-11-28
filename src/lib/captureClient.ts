import type { CaptureMode, CaptureSettings, DeviceKind, ScreenshotSegment } from '../types/mockup';

export interface BackendDeviceOutcome {
  websiteUrl?: string;
  device: DeviceKind;
  captureMode?: CaptureMode;
  resolvedCaptureMode?: CaptureMode;
  status: 'pending' | 'capturing' | 'completed' | 'failed';
  progressText?: string;
  viewport: { width: number; height: number };
  dataUrl?: string;
  segments?: ScreenshotSegment[];
  segmentCount?: number;
  maxSegmentHeight?: number;
  width?: number;
  height?: number;
  documentHeight?: number;
  truncated?: boolean;
  truncationReason?: string;
  fallbackApplied?: boolean;
  fallbackReason?: string;
  fitWarning?: string;
  tiledCapture?: boolean;
  capturedAt?: number;
  error?: string;
  errorCode?: string;
  durationMs?: number;
}

export interface BackendCaptureJob {
  jobId: string;
  url: string;
  captureMode?: CaptureMode;
  maxSegmentHeight?: number;
  status: 'queued' | 'running' | 'completed' | 'partial' | 'failed';
  error?: string;
  errorCode?: string;
  devices: Record<DeviceKind, BackendDeviceOutcome>;
}

/**
 * Resolves the optional external screenshot API base URL.
 * Returns '' (relative same-origin /api/capture requests) unless a valid http/https origin is explicitly configured.
 */
export function resolveCaptureApiBaseUrl(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed || trimmed.startsWith('MY_')) {
    return '';
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

const API_BASE = resolveCaptureApiBaseUrl(
  typeof import.meta !== 'undefined' && import.meta.env
    ? (import.meta.env.VITE_CAPTURE_API_BASE_URL as string | undefined)
    : undefined
);

export function resolveEffectiveCaptureMode(captureSettings: CaptureSettings): CaptureMode {
  if (captureSettings.captureMode) {
    return captureSettings.captureMode;
  }
  return captureSettings.fullPage ? 'fullPageAutoSplit' : 'viewport';
}

export async function checkCaptureBackendHealth(): Promise<{
  available: boolean;
  chromiumAvailable: boolean;
}> {
  try {
    const res = await fetch(`${API_BASE}/api/health`, { method: 'GET' });
    if (!res.ok) return { available: false, chromiumAvailable: false };
    const data = (await res.json()) as { chromiumAvailable?: boolean };
    return { available: true, chromiumAvailable: Boolean(data.chromiumAvailable) };
  } catch {
    return { available: false, chromiumAvailable: false };
  }
}

export async function runWebsiteCapture(
  url: string,
  captureSettings: CaptureSettings,
  devices: DeviceKind[] | undefined,
  onProgress: (job: BackendCaptureJob) => void,
  signal?: AbortSignal
): Promise<BackendCaptureJob> {
  const captureMode = resolveEffectiveCaptureMode(captureSettings);
  const isFullPage = captureMode !== 'viewport';
  const maxSegmentHeight = Math.max(
    500,
    Math.min(4000, Math.round(captureSettings.maxSegmentHeight || 4000))
  );

  const startRes = await fetch(`${API_BASE}/api/capture`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      url,
      devices,
      viewports: captureSettings.viewports,
      delayMs: captureSettings.delayMs,
      fullPage: isFullPage,
      captureMode,
      maxSegmentHeight,
      maxFullPageHeight: captureSettings.maxFullPageHeight || 24000,
      deviceScaleFactor: captureSettings.deviceScaleFactor,
    }),
    signal,
  });

  const startData = await startRes.json().catch(() => ({}));
  if (!startRes.ok) {
    const err = new Error(startData.error || 'Failed to start screenshot capture.') as Error & {
      code?: string;
    };
    err.code = startData.code || 'CAPTURE_START_FAILED';
    throw err;
  }

  let currentJob = startData as BackendCaptureJob;
  onProgress(currentJob);

  const startedAt = Date.now();
  // Full-page segmented capture across 4 devices can take longer on very long sites
  const maxPollWaitMs = isFullPage ? 300_000 : 120_000;

  while (currentJob.status === 'queued' || currentJob.status === 'running') {
    if (signal?.aborted) {
      throw new DOMException('Capture cancelled', 'AbortError');
    }
    if (Date.now() - startedAt > maxPollWaitMs) {
      throw new Error('Capture timed out while waiting for the website to finish rendering.');
    }

    await new Promise((resolve) => setTimeout(resolve, 400));

    const pollRes = await fetch(
      `${API_BASE}/api/capture/status/${encodeURIComponent(currentJob.jobId)}`,
      {
        method: 'GET',
        signal,
      }
    );
    if (!pollRes.ok) {
      const errData = await pollRes.json().catch(() => ({}));
      throw new Error(errData.error || 'Lost connection to capture job.');
    }
    currentJob = (await pollRes.json()) as BackendCaptureJob;
    onProgress(currentJob);
  }

  return currentJob;
}
