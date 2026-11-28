import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { assertSafePublicUrl, UrlValidationError } from './urlSecurity';
import {
  MAX_OUTPUT_IMAGE_DIMENSION,
  fitSegmentsIntoSinglePng,
  planVerticalSegments,
  readPngDimensions,
  stitchPngTilesVertically,
} from './pngTools';

export type DeviceKind = 'desktop' | 'laptop' | 'tablet' | 'smartphone';
export type CaptureMode =
  | 'viewport'
  | 'fullPageSingle'
  | 'fullPageAutoSplit'
  | 'fullPageFit4000';

export interface ViewportSize {
  width: number;
  height: number;
}

export interface ScreenshotSegment {
  partNumber: number; // 1-based
  totalParts: number;
  dataUrl: string;
  width: number; // physical px (<= 4000)
  height: number; // physical px (<= maxSegmentHeight)
  offsetY: number; // physical Y offset from top of document
  cssOffsetY: number;
  cssHeight: number;
}

export interface CaptureRequestOptions {
  url: string;
  devices?: DeviceKind[];
  viewports?: Partial<Record<DeviceKind, ViewportSize>>;
  delayMs?: number;
  fullPage?: boolean;
  captureMode?: CaptureMode | 'fullPage';
  maxSegmentHeight?: number;
  maxFullPageHeight?: number;
  deviceScaleFactor?: 1 | 2;
}

export interface DeviceCaptureOutcome {
  websiteUrl: string;
  device: DeviceKind;
  captureMode: CaptureMode;
  resolvedCaptureMode?: CaptureMode;
  status: 'pending' | 'capturing' | 'completed' | 'failed';
  progressText?: string;
  viewport: ViewportSize;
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

export interface CaptureJobState {
  jobId: string;
  url: string;
  captureMode: CaptureMode;
  maxSegmentHeight: number;
  status: 'queued' | 'running' | 'completed' | 'partial' | 'failed';
  createdAt: number;
  updatedAt: number;
  error?: string;
  errorCode?: string;
  devices: Record<DeviceKind, DeviceCaptureOutcome>;
}

export const DEFAULT_VIEWPORTS: Record<DeviceKind, ViewportSize> = {
  desktop: { width: 1920, height: 1080 },
  laptop: { width: 1440, height: 900 },
  tablet: { width: 768, height: 1024 },
  smartphone: { width: 390, height: 844 },
};

const MAX_VIEWPORT_WIDTH = 2560;
const MAX_VIEWPORT_HEIGHT = 2400;
const DEFAULT_MAX_SEGMENT_HEIGHT = MAX_OUTPUT_IMAGE_DIMENSION; // 4000px
const DEFAULT_MAX_FULL_PAGE_HEIGHT = Math.max(
  2000,
  Math.min(40000, Number(process.env.CAPTURE_MAX_FULL_PAGE_HEIGHT || 24000))
);
const MAX_SCROLL_TIME_MS = Math.max(
  3000,
  Math.min(25000, Number(process.env.CAPTURE_MAX_SCROLL_TIME_MS || 12000))
);
const MAX_CONCURRENT_CAPTURES = Math.max(
  1,
  Math.min(8, Math.round(Number(process.env.CAPTURE_MAX_CONCURRENCY || 2)) || 2)
);
const CAPTURE_TIMEOUT_MS = Math.max(
  15000,
  Math.min(120000, Math.round(Number(process.env.CAPTURE_TIMEOUT_MS || 60000)) || 60000)
);
const JOB_TTL_MS = 5 * 60 * 1000;

export const CAPTURE_RUNTIME_DEFAULTS = {
  maxConcurrency: MAX_CONCURRENT_CAPTURES,
  timeoutMs: CAPTURE_TIMEOUT_MS,
} as const;

let activeCaptures = 0;
const waitQueue: Array<() => void> = [];
const captureJobs = new Map<string, CaptureJobState>();

export function normalizeCaptureMode(
  requestedMode?: string,
  fullPageFlag?: boolean
): CaptureMode {
  if (requestedMode === 'viewport') return 'viewport';
  if (requestedMode === 'fullPageSingle') return 'fullPageSingle';
  if (requestedMode === 'fullPageAutoSplit') return 'fullPageAutoSplit';
  if (requestedMode === 'fullPageFit4000') return 'fullPageFit4000';
  if (requestedMode === 'fullPage') return 'fullPageAutoSplit';
  return fullPageFlag ? 'fullPageAutoSplit' : 'viewport';
}

export function sanitizeMaxSegmentHeight(requested?: number): number {
  if (!requested || !Number.isFinite(requested)) {
    return DEFAULT_MAX_SEGMENT_HEIGHT;
  }
  return Math.max(500, Math.min(MAX_OUTPUT_IMAGE_DIMENSION, Math.round(requested)));
}

function acquireSlot(): Promise<void> {
  if (activeCaptures < MAX_CONCURRENT_CAPTURES) {
    activeCaptures += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    waitQueue.push(() => {
      activeCaptures += 1;
      resolve();
    });
  });
}

function releaseSlot(): void {
  activeCaptures = Math.max(0, activeCaptures - 1);
  const next = waitQueue.shift();
  if (next) {
    next();
  }
}

function pruneExpiredJobs(): void {
  const cutoff = Date.now() - JOB_TTL_MS;
  for (const [id, job] of captureJobs.entries()) {
    if (job.updatedAt < cutoff) {
      captureJobs.delete(id);
    }
  }
}

function isExecutableFile(candidate?: string): candidate is string {
  if (!candidate) return false;
  const trimmed = candidate.trim();
  if (!trimmed || trimmed.startsWith('MY_')) return false;
  try {
    fs.accessSync(trimmed, fs.constants.X_OK);
    return fs.statSync(trimmed).isFile();
  } catch {
    return false;
  }
}

export function discoverChromiumExecutable(): string | undefined {
  const envPath =
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || process.env.CHROMIUM_EXECUTABLE_PATH;
  if (isExecutableFile(envPath)) {
    return envPath.trim();
  }

  // Prefer Playwright's own resolved Chromium binary when present and executable
  try {
    const playwrightDefault = chromium.executablePath();
    if (isExecutableFile(playwrightDefault)) {
      return playwrightDefault;
    }
  } catch {
    // Ignore when Playwright's default cache path is not installed
  }

  const searchRoots = ['/ms-playwright', path.join(os.homedir(), '.cache', 'ms-playwright')];

  for (const root of searchRoots) {
    if (!fs.existsSync(root)) continue;
    try {
      const entries = fs.readdirSync(root);
      for (const entry of entries) {
        const candidates = [
          path.join(root, entry, 'chrome-linux', 'chrome'),
          path.join(root, entry, 'chrome-linux64', 'chrome'),
          path.join(root, entry, 'chrome-headless-shell-linux64', 'chrome-headless-shell'),
          path.join(root, entry, 'chrome-headless-shell'),
        ];
        for (const c of candidates) {
          if (isExecutableFile(c)) {
            return c;
          }
        }
      }
    } catch {
      // Ignore permission or read errors on search roots
    }
  }

  const systemCandidates = [
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
  ];
  for (const c of systemCandidates) {
    if (isExecutableFile(c)) return c;
  }

  return undefined;
}

function sanitizeViewport(device: DeviceKind, custom?: ViewportSize): ViewportSize {
  const fallback = DEFAULT_VIEWPORTS[device];
  if (!custom) return fallback;
  const width = Math.max(
    280,
    Math.min(MAX_VIEWPORT_WIDTH, Math.round(Number(custom.width) || fallback.width))
  );
  const height = Math.max(
    320,
    Math.min(MAX_VIEWPORT_HEIGHT, Math.round(Number(custom.height) || fallback.height))
  );
  return { width, height };
}

function sanitizeMaxFullPageHeight(requested?: number): number {
  if (!requested || !Number.isFinite(requested)) {
    return DEFAULT_MAX_FULL_PAGE_HEIGHT;
  }
  return Math.max(2000, Math.min(40000, Math.round(requested)));
}

function detectBotOrChallenge(
  statusCode: number | undefined,
  title: string,
  bodySnippet: string
): string | null {
  const t = title.toLowerCase();
  const b = bodySnippet.toLowerCase();

  if (
    t.includes('just a moment') ||
    t.includes('attention required') ||
    b.includes('cf-browser-verification') ||
    b.includes('challenges.cloudflare.com') ||
    b.includes('checking if the site connection is secure') ||
    b.includes('enable javascript and cookies to continue')
  ) {
    return 'This website is protected by a security verification or Cloudflare challenge. Upload screenshots manually to compose your mockup.';
  }

  if (
    b.includes('g-recaptcha') ||
    b.includes('hcaptcha') ||
    b.includes('cf-turnstile') ||
    t.includes('captcha') ||
    t.includes('are you a robot') ||
    t.includes('human verification')
  ) {
    return 'This website requires CAPTCHA or human verification. Please upload screenshots manually instead.';
  }

  if (statusCode === 403 || statusCode === 401 || statusCode === 429) {
    if (
      b.includes('access denied') ||
      b.includes('forbidden') ||
      b.includes('rate limit') ||
      b.includes('blocked')
    ) {
      return `The website blocked automated access (HTTP ${statusCode}). Please upload screenshots manually.`;
    }
  }

  return null;
}

async function installSsrfRouteGuard(context: BrowserContext): Promise<void> {
  const hostSafetyCache = new Map<string, boolean>();

  await context.route('**/*', async (route) => {
    const reqUrl = route.request().url();
    if (reqUrl.startsWith('data:') || reqUrl.startsWith('blob:') || reqUrl === 'about:blank') {
      await route.continue();
      return;
    }

    let parsed: URL;
    try {
      parsed = new URL(reqUrl);
    } catch {
      await route.abort('blockedbyclient');
      return;
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      await route.abort('blockedbyclient');
      return;
    }

    const cacheKey = parsed.hostname.toLowerCase();
    const cached = hostSafetyCache.get(cacheKey);
    if (cached === true) {
      await route.continue();
      return;
    }
    if (cached === false) {
      await route.abort('blockedbyclient');
      return;
    }

    try {
      await assertSafePublicUrl(reqUrl);
      hostSafetyCache.set(cacheKey, true);
      await route.continue();
    } catch {
      hostSafetyCache.set(cacheKey, false);
      await route.abort('blockedbyclient');
    }
  });
}

interface AutoScrollSummary {
  documentHeight: number;
  hitHeightLimit: boolean;
  hitTimeLimit: boolean;
}

/**
 * Performs a controlled top-to-bottom scroll routine to trigger WordPress, Elementor,
 * Shopify, and native lazy-loaded content, waits for images & height stabilization,
 * then returns cleanly to the top of the document.
 */
async function preparePageForFullPageCapture(
  page: Page,
  viewport: ViewportSize,
  maxFullPageHeight: number
): Promise<AutoScrollSummary> {
  const result = await page.evaluate(
    async ({ vpHeight, maxHeight, maxDurationMs }) => {
      // Note: avoid named nested functions here because tsx/esbuild injects __name() helpers
      for (const img of Array.from(document.querySelectorAll('img'))) {
        if (img.getAttribute('loading') === 'lazy') {
          img.setAttribute('loading', 'eager');
        }
      }

      const startedAt = Date.now();
      const stepPx = Math.max(300, Math.floor(vpHeight * 0.78));
      let currentY = 0;
      let stableBottomChecks = 0;
      let lastHeight = Math.max(
        document.documentElement?.scrollHeight || 0,
        document.body?.scrollHeight || 0,
        document.documentElement?.offsetHeight || 0,
        document.body?.offsetHeight || 0,
        window.innerHeight || vpHeight
      );
      let hitHeightLimit = false;
      let hitTimeLimit = false;

      while (true) {
        if (Date.now() - startedAt >= maxDurationMs) {
          hitTimeLimit = true;
          break;
        }

        const docH = Math.max(
          document.documentElement?.scrollHeight || 0,
          document.body?.scrollHeight || 0,
          document.documentElement?.offsetHeight || 0,
          document.body?.offsetHeight || 0,
          window.innerHeight || vpHeight
        );
        if (docH > maxHeight) {
          hitHeightLimit = true;
          if (currentY + vpHeight >= maxHeight) {
            break;
          }
        }

        const effectiveTargetLimit = Math.min(docH, maxHeight);
        const nextY = Math.min(currentY + stepPx, Math.max(0, effectiveTargetLimit - vpHeight));
        window.scrollTo({ top: nextY, left: 0, behavior: 'instant' as ScrollBehavior });
        currentY = nextY;

        await new Promise((resolve) => setTimeout(resolve, 140));

        for (const img of Array.from(document.querySelectorAll('img[loading="lazy"]'))) {
          img.setAttribute('loading', 'eager');
        }

        const updatedHeight = Math.max(
          document.documentElement?.scrollHeight || 0,
          document.body?.scrollHeight || 0,
          document.documentElement?.offsetHeight || 0,
          document.body?.offsetHeight || 0,
          window.innerHeight || vpHeight
        );
        const atBottom = currentY + vpHeight >= Math.min(updatedHeight, maxHeight) - 4;

        if (atBottom) {
          if (updatedHeight > maxHeight) {
            hitHeightLimit = true;
            break;
          }
          if (Math.abs(updatedHeight - lastHeight) <= 4) {
            stableBottomChecks += 1;
            if (stableBottomChecks >= 2) {
              break;
            }
          } else {
            stableBottomChecks = 0;
          }
        } else {
          stableBottomChecks = 0;
        }
        lastHeight = updatedHeight;
      }

      // Wait for images across the entire document to finish loading/decoding (bounded)
      const allImages = Array.from(document.images);
      await Promise.race([
        Promise.all(
          allImages.map((img) => {
            if (img.complete && img.naturalWidth > 0) {
              return typeof img.decode === 'function' ? img.decode().catch(() => {}) : Promise.resolve();
            }
            return new Promise<void>((resolve) => {
              img.addEventListener('load', () => resolve(), { once: true });
              img.addEventListener('error', () => resolve(), { once: true });
            });
          })
        ),
        new Promise((resolve) => setTimeout(resolve, 4000)),
      ]);

      // Scroll back to top so sticky/fixed headers return to their natural header position
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
      await new Promise((resolve) => setTimeout(resolve, 180));

      const finalDocHeight = Math.max(
        document.documentElement?.scrollHeight || 0,
        document.body?.scrollHeight || 0,
        document.documentElement?.offsetHeight || 0,
        document.body?.offsetHeight || 0,
        window.innerHeight || vpHeight
      );

      return {
        documentHeight: finalDocHeight,
        hitHeightLimit,
        hitTimeLimit,
      };
    },
    {
      vpHeight: viewport.height,
      maxHeight: maxFullPageHeight,
      maxDurationMs: MAX_SCROLL_TIME_MS,
    }
  );

  return result;
}

interface CapturedSegmentBuffer {
  partNumber: number;
  totalParts: number;
  buffer: Buffer;
  width: number;
  height: number;
  offsetY: number;
  cssOffsetY: number;
  cssHeight: number;
}

/**
 * Captures the full scrollable page directly into consecutive vertical segments where
 * EVERY individual segment PNG is strictly <= 4000 x maxSegmentHeight physical pixels.
 * Never constructs an oversized intermediate PNG exceeding 4000x4000 in memory.
 * Keeps fixed/sticky headers intact at y=0 and hides them for y > 0 to eliminate duplicate headers.
 */
async function captureSegmentedFullPage(
  page: Page,
  viewport: ViewportSize,
  deviceScaleFactor: number,
  documentHeightCss: number,
  maxSegmentHeightPx: number,
  maxFullPageHeightCss: number,
  onProgress?: (text: string) => void
): Promise<{
  segments: CapturedSegmentBuffer[];
  totalWidth: number;
  totalHeight: number;
  capturedCssHeight: number;
  truncatedByHeightLimit: boolean;
}> {
  const plan = planVerticalSegments({
    documentHeightCss,
    viewportWidthCss: viewport.width,
    deviceScaleFactor,
    maxSegmentWidthPx: MAX_OUTPUT_IMAGE_DIMENSION,
    maxSegmentHeightPx,
    maxFullPageHeightCss,
  });

  const maxClipWidthCss = Math.min(
    viewport.width,
    Math.max(1, Math.floor(MAX_OUTPUT_IMAGE_DIMENSION / deviceScaleFactor))
  );

  const capturedSegments: CapturedSegmentBuffer[] = [];
  let hiddenStickyApplied = false;
  let runningPhysicalOffsetY = 0;

  try {
    for (const seg of plan.segments) {
      onProgress?.(`Capturing part ${seg.partNumber} of ${seg.totalParts}...`);

      const tiles: Buffer[] = [];
      let y = seg.cssOffsetY;
      const segEndCssY = seg.cssOffsetY + seg.cssHeight;

      while (y < segEndCssY) {
        const remainingCss = segEndCssY - y;
        const desiredTileCss = Math.min(viewport.height, remainingCss);

        // Keep sticky/fixed headers visible only at the very top of the page (y === 0);
        // hide them once scrolling past the first viewport so headers never repeat across tiles/segments.
        if (y > 0 && !hiddenStickyApplied) {
          await page.evaluate(() => {
            const elements = Array.from(document.querySelectorAll<HTMLElement>('*'));
            for (const el of elements) {
              const style = window.getComputedStyle(el);
              if (style.position === 'fixed' || style.position === 'sticky') {
                if (style.visibility !== 'hidden' && style.display !== 'none') {
                  el.dataset.mockupPrevVisibility = el.style.visibility || '';
                  el.dataset.mockupHiddenSticky = '1';
                  el.style.setProperty('visibility', 'hidden', 'important');
                }
              }
            }
          });
          hiddenStickyApplied = true;
        }

        const scrollState = await page.evaluate(async (targetY) => {
          window.scrollTo({ top: targetY, left: 0, behavior: 'instant' as ScrollBehavior });
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          return {
            actualScrollY: Math.round(window.scrollY),
            viewportHeight: window.innerHeight,
          };
        }, y);

        // Compute exact clip within viewport so bottom scroll clamping never duplicates pixels
        const clipY = Math.max(0, y - scrollState.actualScrollY);
        const maxAvailableInViewport = Math.max(0, viewport.height - clipY);
        const clipHeight = Math.min(desiredTileCss, maxAvailableInViewport);

        if (clipHeight <= 0) {
          break;
        }

        const tileBuffer = await page.screenshot({
          type: 'png',
          fullPage: false,
          clip: {
            x: 0,
            y: clipY,
            width: maxClipWidthCss,
            height: clipHeight,
          },
          animations: 'disabled',
        });

        tiles.push(tileBuffer);
        y += clipHeight;
      }

      if (tiles.length === 0) {
        continue;
      }

      const stitched = stitchPngTilesVertically(tiles);
      if (stitched.width > MAX_OUTPUT_IMAGE_DIMENSION || stitched.height > maxSegmentHeightPx) {
        throw new Error(
          `Segment ${seg.partNumber} (${stitched.width}×${stitched.height}px) exceeded maximum allowed dimensions (${MAX_OUTPUT_IMAGE_DIMENSION}×${maxSegmentHeightPx}px).`
        );
      }

      capturedSegments.push({
        partNumber: capturedSegments.length + 1,
        totalParts: plan.segments.length,
        buffer: stitched.buffer,
        width: stitched.width,
        height: stitched.height,
        offsetY: runningPhysicalOffsetY,
        cssOffsetY: seg.cssOffsetY,
        cssHeight: Math.round(stitched.height / deviceScaleFactor),
      });
      runningPhysicalOffsetY += stitched.height;
    }
  } finally {
    if (hiddenStickyApplied) {
      await page
        .evaluate(() => {
          for (const el of Array.from(
            document.querySelectorAll<HTMLElement>('[data-mockup-hidden-sticky="1"]')
          )) {
            el.style.visibility = el.dataset.mockupPrevVisibility || '';
            delete el.dataset.mockupPrevVisibility;
            delete el.dataset.mockupHiddenSticky;
          }
          window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
        })
        .catch(() => {});
    }
  }

  if (capturedSegments.length === 0) {
    throw new Error('Segmented full-page capture produced no image segments.');
  }

  // Normalize totalParts in case trailing empty region was skipped
  const actualTotalParts = capturedSegments.length;
  for (let i = 0; i < actualTotalParts; i++) {
    capturedSegments[i].partNumber = i + 1;
    capturedSegments[i].totalParts = actualTotalParts;
  }

  return {
    segments: capturedSegments,
    totalWidth: capturedSegments[0].width,
    totalHeight: runningPhysicalOffsetY,
    capturedCssHeight: plan.effectiveCssHeight,
    truncatedByHeightLimit: plan.truncatedByHeightLimit,
  };
}

export interface SingleCaptureResult {
  websiteUrl: string;
  captureMode: CaptureMode;
  resolvedCaptureMode: CaptureMode;
  dataUrl: string;
  segments: ScreenshotSegment[];
  segmentCount: number;
  maxSegmentHeight: number;
  width: number;
  height: number;
  documentHeight: number;
  truncated: boolean;
  truncationReason?: string;
  fallbackApplied: boolean;
  fallbackReason?: string;
  fitWarning?: string;
  tiledCapture: boolean;
  capturedAt: number;
}

export async function captureSingleViewport(
  browser: Browser,
  targetUrl: string,
  device: DeviceKind,
  viewport: ViewportSize,
  delayMs: number,
  captureMode: CaptureMode,
  maxFullPageHeight: number,
  maxSegmentHeight = DEFAULT_MAX_SEGMENT_HEIGHT,
  onProgress?: (text: string) => void,
  options?: { allowLocalhostForTest?: boolean; deviceScaleFactor?: 1 | 2 }
): Promise<SingleCaptureResult> {
  const safeMaxSegH = sanitizeMaxSegmentHeight(maxSegmentHeight);
  const isFullPage = captureMode !== 'viewport';
  const isTouchDevice = device === 'smartphone' || device === 'tablet';
  // Allow optional 2x Retina capture for crisp 1080p/1440p/4K video rendering while keeping
  // physical width <= 4000px (e.g., 1920*2 = 3840px <= 4000px; if viewport > 2000px, cap DPR to 1)
  const requestedDpr = options?.deviceScaleFactor === 2 ? 2 : options?.deviceScaleFactor === 1 ? 1 : null;
  const maxSafeDprForWidth = viewport.width * 2 <= MAX_OUTPUT_IMAGE_DIMENSION ? 2 : 1;
  const deviceScaleFactor =
    requestedDpr !== null
      ? Math.min(requestedDpr, maxSafeDprForWidth)
      : device === 'smartphone'
        ? 2
        : 1;

  const userAgent =
    device === 'smartphone'
      ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
      : device === 'tablet'
        ? 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
        : 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';

  const context = await browser.newContext({
    viewport,
    deviceScaleFactor,
    isMobile: isTouchDevice,
    hasTouch: isTouchDevice,
    userAgent,
    ignoreHTTPSErrors: false,
    javaScriptEnabled: true,
    locale: 'en-US',
  });

  try {
    if (!options?.allowLocalhostForTest) {
      await installSsrfRouteGuard(context);
    }

    const page: Page = await context.newPage();
    page.setDefaultTimeout(CAPTURE_TIMEOUT_MS);
    page.setDefaultNavigationTimeout(CAPTURE_TIMEOUT_MS);

    onProgress?.('Loading website...');
    let mainStatus: number | undefined;
    const response = await page.goto(targetUrl, {
      waitUntil: 'domcontentloaded',
      timeout: CAPTURE_TIMEOUT_MS,
    });
    mainStatus = response?.status();

    const finalUrl = page.url() && page.url() !== 'about:blank' ? page.url() : targetUrl;
    if (!options?.allowLocalhostForTest && finalUrl !== targetUrl) {
      await assertSafePublicUrl(finalUrl);
    }

    await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {});
    await page
      .evaluate(async () => {
        if (document.fonts) {
          await document.fonts.ready;
        }
      })
      .catch(() => {});

    let documentHeight = viewport.height;
    let truncated = false;
    let truncationReason: string | undefined;

    if (isFullPage) {
      onProgress?.('Scrolling & hydrating lazy content...');
      const scrollSummary = await preparePageForFullPageCapture(page, viewport, maxFullPageHeight);
      documentHeight = scrollSummary.documentHeight;

      if (scrollSummary.hitHeightLimit || documentHeight > maxFullPageHeight) {
        truncated = true;
        truncationReason = `Document height (${documentHeight}px) exceeded the configured maximum full-page capture limit (${maxFullPageHeight}px).`;
      } else if (scrollSummary.hitTimeLimit) {
        truncated = true;
        truncationReason = `Auto-scroll stopped after ${Math.round(MAX_SCROLL_TIME_MS / 1000)}s (possible infinite-scroll website); captured up to ${documentHeight}px.`;
      }

      await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});
    } else {
      await page
        .evaluate(async () => {
          const imgs = Array.from(document.images).slice(0, 32);
          await Promise.race([
            Promise.all(
              imgs.map((img) =>
                img.complete
                  ? Promise.resolve()
                  : new Promise<void>((res) => {
                      img.addEventListener('load', () => res(), { once: true });
                      img.addEventListener('error', () => res(), { once: true });
                    })
              )
            ),
            new Promise((res) => setTimeout(res, 2500)),
          ]);
        })
        .catch(() => {});
    }

    if (delayMs > 0) {
      await page.waitForTimeout(delayMs);
    }

    const inspection = await page
      .evaluate(() => ({
        title: document.title || '',
        bodyText: (document.body?.innerText || '').slice(0, 1200),
        htmlSnippet: (document.documentElement?.innerHTML || '').slice(0, 1800),
        scrollHeight: Math.max(
          document.documentElement?.scrollHeight || 0,
          document.body?.scrollHeight || 0,
          window.innerHeight
        ),
      }))
      .catch(() => ({
        title: '',
        bodyText: '',
        htmlSnippet: '',
        scrollHeight: documentHeight || viewport.height,
      }));

    documentHeight = Math.max(documentHeight, inspection.scrollHeight);

    const blockedMsg = detectBotOrChallenge(
      mainStatus,
      inspection.title,
      `${inspection.bodyText}\n${inspection.htmlSnippet}`
    );
    if (blockedMsg) {
      const err = new Error(blockedMsg) as Error & { code?: string };
      err.code = 'BLOCKED_ACCESS';
      throw err;
    }

    let resolvedCaptureMode: CaptureMode = captureMode;
    let fallbackApplied = false;
    let fallbackReason: string | undefined;
    let fitWarning: string | undefined;
    let tiledCapture = false;
    let resultSegments: ScreenshotSegment[] = [];
    let totalWidth = 0;
    let totalHeight = 0;

    if (captureMode === 'viewport') {
      onProgress?.('Capturing viewport...');
      const maxClipW = Math.min(
        viewport.width,
        Math.floor(MAX_OUTPUT_IMAGE_DIMENSION / deviceScaleFactor)
      );
      const maxClipH = Math.min(viewport.height, Math.floor(safeMaxSegH / deviceScaleFactor));
      const needsClip = maxClipW < viewport.width || maxClipH < viewport.height;

      const buf = await page.screenshot({
        type: 'png',
        fullPage: false,
        clip: needsClip ? { x: 0, y: 0, width: maxClipW, height: maxClipH } : undefined,
        animations: 'disabled',
      });
      const dims = readPngDimensions(buf);
      totalWidth = dims.width;
      totalHeight = dims.height;
      resultSegments = [
        {
          partNumber: 1,
          totalParts: 1,
          dataUrl: `data:image/png;base64,${buf.toString('base64')}`,
          width: dims.width,
          height: dims.height,
          offsetY: 0,
          cssOffsetY: 0,
          cssHeight: Math.round(dims.height / deviceScaleFactor),
        },
      ];
    } else {
      const targetCssHeight = Math.min(documentHeight, maxFullPageHeight);
      if (documentHeight > maxFullPageHeight && !truncated) {
        truncated = true;
        truncationReason = `Document height (${documentHeight}px) exceeded the configured maximum full-page capture limit (${maxFullPageHeight}px).`;
      }

      const estimatedPhysicalW = Math.round(viewport.width * deviceScaleFactor);
      const estimatedPhysicalH = Math.round(targetCssHeight * deviceScaleFactor);
      const fitsInSingleImageLimit =
        !truncated &&
        estimatedPhysicalW <= MAX_OUTPUT_IMAGE_DIMENSION &&
        estimatedPhysicalH <= safeMaxSegH;

      // Fast path when the entire full page naturally fits within 4000 x maxSegmentHeight
      let nativeSingleBuffer: Buffer | null = null;
      if (fitsInSingleImageLimit) {
        onProgress?.('Capturing full page (1 of 1)...');
        try {
          const candidate = await page.screenshot({
            type: 'png',
            fullPage: true,
            animations: 'disabled',
          });
          const dims = readPngDimensions(candidate);
          const actualCssH = Math.round(dims.height / deviceScaleFactor);
          if (
            dims.width <= MAX_OUTPUT_IMAGE_DIMENSION &&
            dims.height <= safeMaxSegH &&
            actualCssH >= targetCssHeight - 32
          ) {
            nativeSingleBuffer = candidate;
          }
        } catch {
          nativeSingleBuffer = null;
        }
      }

      if (nativeSingleBuffer) {
        const dims = readPngDimensions(nativeSingleBuffer);
        totalWidth = dims.width;
        totalHeight = dims.height;
        resultSegments = [
          {
            partNumber: 1,
            totalParts: 1,
            dataUrl: `data:image/png;base64,${nativeSingleBuffer.toString('base64')}`,
            width: dims.width,
            height: dims.height,
            offsetY: 0,
            cssOffsetY: 0,
            cssHeight: Math.round(dims.height / deviceScaleFactor),
          },
        ];
      } else if (captureMode === 'fullPageFit4000') {
        // Mode D: Capture safely in <= 4000x4000 chunks, then resize proportionally into a single <= 4000 x maxSegmentHeight PNG
        tiledCapture = true;
        const segmented = await captureSegmentedFullPage(
          page,
          viewport,
          deviceScaleFactor,
          targetCssHeight,
          MAX_OUTPUT_IMAGE_DIMENSION,
          maxFullPageHeight,
          (msg) => onProgress?.(`${msg} (Fit to ${safeMaxSegH})`)
        );
        onProgress?.(`Scaling full page to fit within ${MAX_OUTPUT_IMAGE_DIMENSION}×${safeMaxSegH}px...`);
        const fitted = fitSegmentsIntoSinglePng(
          segmented.segments.map((s) => s.buffer),
          MAX_OUTPUT_IMAGE_DIMENSION,
          safeMaxSegH
        );
        const verifiedDims = readPngDimensions(fitted.buffer);
        totalWidth = verifiedDims.width;
        totalHeight = verifiedDims.height;
        resultSegments = [
          {
            partNumber: 1,
            totalParts: 1,
            dataUrl: `data:image/png;base64,${fitted.buffer.toString('base64')}`,
            width: verifiedDims.width,
            height: verifiedDims.height,
            offsetY: 0,
            cssOffsetY: 0,
            cssHeight: Math.round(verifiedDims.height / deviceScaleFactor),
          },
        ];
        if (
          fitted.originalWidth > verifiedDims.width ||
          fitted.originalHeight > verifiedDims.height
        ) {
          fitWarning = `Proportionally scaled from ${fitted.originalWidth}×${fitted.originalHeight} px to ${verifiedDims.width}×${verifiedDims.height} px to stay within the ${MAX_OUTPUT_IMAGE_DIMENSION}×${safeMaxSegH} px resolution limit. Long pages may appear smaller; use Auto Split for full native detail.`;
        }
      } else {
        // Mode C (fullPageAutoSplit) or Mode B (fullPageSingle) automatic fallback when page exceeds limit
        tiledCapture = true;
        const segmented = await captureSegmentedFullPage(
          page,
          viewport,
          deviceScaleFactor,
          targetCssHeight,
          safeMaxSegH,
          maxFullPageHeight,
          onProgress
        );

        totalWidth = segmented.totalWidth;
        totalHeight = segmented.totalHeight;
        resultSegments = segmented.segments.map((seg) => ({
          partNumber: seg.partNumber,
          totalParts: seg.totalParts,
          dataUrl: `data:image/png;base64,${seg.buffer.toString('base64')}`,
          width: seg.width,
          height: seg.height,
          offsetY: seg.offsetY,
          cssOffsetY: seg.cssOffsetY,
          cssHeight: seg.cssHeight,
        }));

        if (captureMode === 'fullPageSingle' && resultSegments.length > 1) {
          resolvedCaptureMode = 'fullPageAutoSplit';
          fallbackApplied = true;
          fallbackReason = `Full-page dimensions (${totalWidth}×${totalHeight} px) exceed the ${MAX_OUTPUT_IMAGE_DIMENSION}×${safeMaxSegH} px single-image limit. Automatically switched to Full Page (Auto Split) across ${resultSegments.length} ordered segments to preserve complete page quality.`;
        } else if (captureMode === 'fullPageSingle') {
          resolvedCaptureMode = 'fullPageSingle';
        }
      }
    }

    return {
      websiteUrl: finalUrl,
      captureMode,
      resolvedCaptureMode,
      dataUrl: resultSegments[0].dataUrl,
      segments: resultSegments,
      segmentCount: resultSegments.length,
      maxSegmentHeight: safeMaxSegH,
      width: totalWidth,
      height: totalHeight,
      documentHeight,
      truncated,
      truncationReason,
      fallbackApplied,
      fallbackReason,
      fitWarning,
      tiledCapture,
      capturedAt: Date.now(),
    };
  } finally {
    await context.close().catch(() => {});
  }
}

export async function startCaptureJob(options: CaptureRequestOptions): Promise<CaptureJobState> {
  pruneExpiredJobs();

  const { url: validatedUrl } = await assertSafePublicUrl(options.url);
  const requestedDevices: DeviceKind[] =
    options.devices && options.devices.length > 0
      ? options.devices
      : ['desktop', 'laptop', 'tablet', 'smartphone'];

  const delayMs = Math.max(0, Math.min(5000, Math.round(Number(options.delayMs) || 350)));
  const captureMode = normalizeCaptureMode(options.captureMode, options.fullPage);
  const maxSegmentHeight = sanitizeMaxSegmentHeight(options.maxSegmentHeight);
  const maxFullPageHeight = sanitizeMaxFullPageHeight(options.maxFullPageHeight);

  const jobId = crypto.randomUUID();
  const initialDevices = {} as Record<DeviceKind, DeviceCaptureOutcome>;
  for (const d of ['desktop', 'laptop', 'tablet', 'smartphone'] as DeviceKind[]) {
    const vp = sanitizeViewport(d, options.viewports?.[d]);
    initialDevices[d] = {
      websiteUrl: validatedUrl.href,
      device: d,
      captureMode,
      maxSegmentHeight,
      status: requestedDevices.includes(d) ? 'pending' : 'completed',
      viewport: vp,
    };
  }

  const job: CaptureJobState = {
    jobId,
    url: validatedUrl.href,
    captureMode,
    maxSegmentHeight,
    status: 'queued',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    devices: initialDevices,
  };
  captureJobs.set(jobId, job);

  const requestedDpr: 1 | 2 | undefined =
    options.deviceScaleFactor === 2 ? 2 : options.deviceScaleFactor === 1 ? 1 : undefined;

  void executeCaptureJob(
    job,
    validatedUrl.href,
    requestedDevices,
    delayMs,
    captureMode,
    maxFullPageHeight,
    maxSegmentHeight,
    requestedDpr
  );

  return job;
}

async function executeCaptureJob(
  job: CaptureJobState,
  targetUrl: string,
  requestedDevices: DeviceKind[],
  delayMs: number,
  captureMode: CaptureMode,
  maxFullPageHeight: number,
  maxSegmentHeight: number,
  deviceScaleFactor?: 1 | 2
): Promise<void> {
  await acquireSlot();
  job.status = 'running';
  job.updatedAt = Date.now();

  let browser: Browser | null = null;
  try {
    const executablePath = discoverChromiumExecutable();
    if (!executablePath) {
      throw Object.assign(
        new Error(
          'Headless Chromium is not installed or executable in this server runtime. You can continue using Mockup Studio by uploading screenshots manually in the Screens tab.'
        ),
        { code: 'BROWSER_UNAVAILABLE' }
      );
    }

    browser = await chromium.launch({
      executablePath,
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--disable-background-networking',
        '--disable-default-apps',
        '--disable-extensions',
        '--disable-sync',
        '--no-first-run',
      ],
    });

    let successCount = 0;
    let failCount = 0;

    for (const device of requestedDevices) {
      const outcome = job.devices[device];
      outcome.status = 'capturing';
      outcome.progressText = 'Initializing viewport...';
      job.updatedAt = Date.now();
      const startedAt = Date.now();

      try {
        const result = await captureSingleViewport(
          browser,
          targetUrl,
          device,
          outcome.viewport,
          delayMs,
          captureMode,
          maxFullPageHeight,
          maxSegmentHeight,
          (progressText) => {
            outcome.progressText = progressText;
            job.updatedAt = Date.now();
          },
          { deviceScaleFactor }
        );
        outcome.websiteUrl = result.websiteUrl;
        outcome.captureMode = result.captureMode;
        outcome.resolvedCaptureMode = result.resolvedCaptureMode;
        outcome.status = 'completed';
        outcome.progressText =
          result.segmentCount > 1
            ? `Completed (${result.segmentCount} parts)`
            : 'Completed';
        outcome.dataUrl = result.dataUrl;
        outcome.segments = result.segments;
        outcome.segmentCount = result.segmentCount;
        outcome.maxSegmentHeight = result.maxSegmentHeight;
        outcome.width = result.width;
        outcome.height = result.height;
        outcome.documentHeight = result.documentHeight;
        outcome.truncated = result.truncated;
        outcome.truncationReason = result.truncationReason;
        outcome.fallbackApplied = result.fallbackApplied;
        outcome.fallbackReason = result.fallbackReason;
        outcome.fitWarning = result.fitWarning;
        outcome.tiledCapture = result.tiledCapture;
        outcome.capturedAt = result.capturedAt;
        outcome.durationMs = Date.now() - startedAt;
        successCount += 1;
      } catch (err) {
        const errorObj = err as Error & { code?: string };
        outcome.status = 'failed';
        outcome.progressText = undefined;
        outcome.durationMs = Date.now() - startedAt;

        if (errorObj instanceof UrlValidationError) {
          outcome.errorCode = errorObj.code;
          outcome.error = errorObj.message;
        } else if (errorObj.code === 'BLOCKED_ACCESS') {
          outcome.errorCode = 'BLOCKED_ACCESS';
          outcome.error = errorObj.message;
        } else if (/timeout/i.test(errorObj.message)) {
          outcome.errorCode = 'CAPTURE_TIMEOUT';
          outcome.error = `Timed out waiting for ${device} ${captureMode !== 'viewport' ? 'full-page ' : ''}view to finish rendering.`;
        } else if (
          /ERR_NAME_NOT_RESOLVED|ERR_CONNECTION_REFUSED|ERR_ADDRESS_UNREACHABLE|ERR_CONNECTION_TIMED_OUT/i.test(
            errorObj.message
          )
        ) {
          outcome.errorCode = 'SITE_UNREACHABLE';
          outcome.error = 'Website could not be reached from the capture server.';
        } else {
          outcome.errorCode = 'CAPTURE_ERROR';
          outcome.error =
            errorObj.message || `Failed to capture ${device} ${captureMode} screenshot.`;
        }
        failCount += 1;

        if (outcome.errorCode === 'BLOCKED_ACCESS') {
          for (const remaining of requestedDevices) {
            if (job.devices[remaining].status === 'pending') {
              job.devices[remaining].status = 'failed';
              job.devices[remaining].errorCode = 'BLOCKED_ACCESS';
              job.devices[remaining].error = outcome.error;
              failCount += 1;
            }
          }
          job.errorCode = 'BLOCKED_ACCESS';
          job.error = outcome.error;
          break;
        }
      }
      job.updatedAt = Date.now();
    }

    if (successCount > 0 && failCount === 0) {
      job.status = 'completed';
    } else if (successCount > 0 && failCount > 0) {
      job.status = 'partial';
    } else {
      job.status = 'failed';
      if (!job.error) {
        const firstErr = requestedDevices.map((d) => job.devices[d]).find((d) => d.error);
        job.error = firstErr?.error || 'Failed to capture screenshots for this URL.';
        job.errorCode = firstErr?.errorCode || 'CAPTURE_FAILED';
      }
    }
  } catch (err) {
    const errorObj = err as Error & { code?: string };
    job.status = 'failed';
    job.error = errorObj.message || 'Capture browser failed to start.';
    job.errorCode = errorObj.code || 'BROWSER_ERROR';
    for (const d of requestedDevices) {
      if (job.devices[d].status === 'pending' || job.devices[d].status === 'capturing') {
        job.devices[d].status = 'failed';
        job.devices[d].error = job.error;
        job.devices[d].errorCode = job.errorCode;
      }
    }
  } finally {
    job.updatedAt = Date.now();
    if (browser) {
      await browser.close().catch(() => {});
    }
    releaseSlot();
  }
}

export function getCaptureJobStatus(jobId: string): CaptureJobState | null {
  pruneExpiredJobs();
  const job = captureJobs.get(jobId);
  if (!job) return null;
  job.updatedAt = Date.now();
  return job;
}
