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
import { computeSafeTileStep } from './stickyHeaderHelper';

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
      window.dispatchEvent(new Event('scroll'));
      await new Promise((resolve) => setTimeout(resolve, 220));
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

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

export interface StickyNeutralizationStats {
  stickyNeutralized: number;
  fixedAnchored: number;
  hiddenOnScroll: number;
}

/**
 * Temporarily neutralizes `position: sticky` and `position: fixed` elements at scrollY = 0
 * prior to full-page screenshot capture while preserving exact top-of-page layout, dimensions,
 * spacing, colors, and responsive styling. All modified inline styles and temporary style tags
 * are recorded in memory (no DOM attribute pollution) and restored cleanly by
 * `restoreStickyAndFixedAfterCapture`.
 */
export async function neutralizeStickyAndFixedForCapture(
  page: Page,
  viewport: ViewportSize
): Promise<StickyNeutralizationStats> {
  return page.evaluate(
    async ({ vpW, vpH }) => {
      // Note: avoid named nested functions or arrow-function variables here because
      // tsx/esbuild injects __name() helpers that do not exist in the browser context.
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
      window.dispatchEvent(new Event('scroll'));
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

      const win = window as unknown as {
        __mockupCaptureStickyState?: {
          styleEl: HTMLStyleElement | null;
          originals: Map<HTMLElement, Map<string, { value: string; priority: string }>>;
          neutralizedSet: Set<HTMLElement>;
          hideOnScrollElements: Set<HTMLElement>;
          initialInFlowTopElements: Map<
            HTMLElement,
            {
              refEl: HTMLElement | null;
              refInitialDocTop: number;
              marginTop: string;
              marginBottom: string;
              heightPx: number;
            }
          >;
          initialDocHeight: number;
        };
      };

      // Clean up any stale state before initializing
      if (win.__mockupCaptureStickyState) {
        const prev = win.__mockupCaptureStickyState;
        if (prev.styleEl && prev.styleEl.parentNode) {
          prev.styleEl.parentNode.removeChild(prev.styleEl);
        }
        const entries = Array.from(prev.originals.entries()).reverse();
        for (let i = 0; i < entries.length; i++) {
          const el = entries[i][0];
          const propMap = entries[i][1];
          for (const [prop, saved] of propMap.entries()) {
            if (saved.value) {
              el.style.setProperty(prop, saved.value, saved.priority);
            } else {
              el.style.removeProperty(prop);
            }
          }
        }
        delete win.__mockupCaptureStickyState;
      }

      const styleEl = document.createElement('style');
      styleEl.id = '__mockup-capture-helper-style__';
      styleEl.textContent =
        'html, body { scroll-behavior: auto !important; } ' +
        '*, *::before, *::after { transition-duration: 0s !important; transition-delay: 0s !important; }';
      (document.head || document.documentElement).appendChild(styleEl);

      const originals = new Map<HTMLElement, Map<string, { value: string; priority: string }>>();
      const neutralizedSet = new Set<HTMLElement>();
      const hideOnScrollElements = new Set<HTMLElement>();
      const initialInFlowTopElements = new Map<
        HTMLElement,
        {
          refEl: HTMLElement | null;
          refInitialDocTop: number;
          marginTop: string;
          marginBottom: string;
          heightPx: number;
        }
      >();

      const initialDocHeight = Math.max(
        document.documentElement?.scrollHeight || 0,
        document.body?.scrollHeight || 0,
        document.documentElement?.offsetHeight || 0,
        document.body?.offsetHeight || 0,
        window.innerHeight || vpH
      );

      const headerTokenRe =
        /(?:^|[\s_-])(header|navbar|nav-bar|topbar|top-bar|masthead|announcement|promo-bar|banner|site-nav|main-nav|primary-nav|sticky-nav|sticky-header|fixed-header|toolbar|menubar|subnav|sub-nav)(?:$|[\s_-])/i;
      const modalTokenRe =
        /(?:^|[\s_-])(modal|dialog|drawer|backdrop|overlay|lightbox|cookie|consent|toast|snackbar|chat|intercom|crisp|drift|zendesk|hubspot)(?:$|[\s_-])/i;

      // Phase 1: Walk document + open Shadow Roots (outer-to-inner) and snapshot geometry BEFORE mutating
      const allElements: HTMLElement[] = [];
      const rootStack: Array<Document | ShadowRoot> = [document];
      while (rootStack.length > 0) {
        const root = rootStack.pop()!;
        const nodes = root.querySelectorAll('*');
        for (let i = 0; i < nodes.length; i++) {
          const node = nodes[i];
          if (node instanceof HTMLElement) {
            allElements.push(node);
          }
          if (node.shadowRoot) {
            rootStack.push(node.shadowRoot);
          }
        }
      }

      interface SnapshotItem {
        el: HTMLElement;
        pos: 'fixed' | 'sticky';
        rect: {
          top: number;
          left: number;
          right: number;
          bottom: number;
          width: number;
          height: number;
        };
        offsetWidth: number;
        offsetHeight: number;
        hasTransform: boolean;
        headerLike: boolean;
        zIndex: number;
        pointerEvents: string;
      }

      const snapshots: SnapshotItem[] = [];
      for (let i = 0; i < allElements.length; i++) {
        const el = allElements[i];
        if (el === document.documentElement || el === document.body) continue;
        const cs = window.getComputedStyle(el);
        const pos = cs.position;

        const tag = (el.tagName || '').toLowerCase();
        const role = (el.getAttribute('role') || '').toLowerCase();
        const cls = typeof el.className === 'string' ? el.className : '';
        const tokens = `${el.id || ''} ${cls}`;
        const headerLike =
          role !== 'dialog' &&
          role !== 'alertdialog' &&
          (tag === 'header' ||
            tag === 'nav' ||
            role === 'banner' ||
            role === 'navigation' ||
            (headerTokenRe.test(tokens) && (!modalTokenRe.test(tokens) || headerTokenRe.test(tokens))));

        if (pos === 'fixed' || pos === 'sticky') {
          const opacity = Number.parseFloat(cs.opacity || '1');
          const r = el.getBoundingClientRect();
          const isVisible =
            cs.display !== 'none' &&
            cs.visibility !== 'hidden' &&
            cs.visibility !== 'collapse' &&
            Number.isFinite(opacity) &&
            opacity > 0.01 &&
            r.width > 0.5 &&
            r.height > 0.5;
          if (!isVisible) continue;

          const parsedZ = Number.parseInt(cs.zIndex, 10);
          snapshots.push({
            el,
            pos,
            rect: {
              top: r.top,
              left: r.left,
              right: r.right,
              bottom: r.bottom,
              width: r.width,
              height: r.height,
            },
            offsetWidth: el.offsetWidth,
            offsetHeight: el.offsetHeight,
            hasTransform: cs.transform !== 'none' && cs.transform !== '',
            headerLike,
            zIndex: Number.isFinite(parsedZ) ? parsedZ : 0,
            pointerEvents: cs.pointerEvents || 'auto',
          });
        } else if (pos === 'static' || pos === 'relative') {
          // Track visible in-flow header/top-region containers AND their next in-flow sibling's
          // document Y so if JS switches them to `position: fixed` during scrolling we detect
          // the exact layout shift even when bottom-fixed bars pin scrollHeight.
          if (
            cs.display !== 'none' &&
            cs.visibility !== 'hidden' &&
            el.offsetHeight > 0 &&
            el.offsetHeight < vpH * 0.65 &&
            (headerLike || (el.offsetWidth >= vpW * 0.25 && el.offsetTop < Math.max(520, vpH)))
          ) {
            let cursor: HTMLElement | null = el;
            let refEl: HTMLElement | null = null;
            while (cursor && cursor !== document.body && !refEl) {
              let sib = cursor.nextElementSibling;
              while (sib) {
                if (sib instanceof HTMLElement) {
                  const scs = window.getComputedStyle(sib);
                  if (
                    scs.display !== 'none' &&
                    (scs.position === 'static' || scs.position === 'relative') &&
                    sib.offsetHeight > 0
                  ) {
                    refEl = sib;
                    break;
                  }
                }
                sib = sib.nextElementSibling;
              }
              cursor = cursor.parentElement;
            }
            initialInFlowTopElements.set(el, {
              refEl,
              refInitialDocTop: refEl ? refEl.getBoundingClientRect().top : 0,
              marginTop: cs.marginTop || '0px',
              marginBottom: cs.marginBottom || '0px',
              heightPx: Math.round(el.getBoundingClientRect().height * 100) / 100,
            });
          }
        }
      }

      // Phase 2: Neutralize in outer-to-inner DOM order
      let stickyNeutralized = 0;
      let fixedAnchored = 0;

      for (let i = 0; i < snapshots.length; i++) {
        const item = snapshots[i];
        const el = item.el;

        if (item.pos === 'sticky') {
          let propMap = originals.get(el);
          if (!propMap) {
            propMap = new Map();
            originals.set(el, propMap);
          }
          const stickyProps = ['position', 'top', 'bottom', 'left', 'right', 'transition'];
          for (let p = 0; p < stickyProps.length; p++) {
            const prop = stickyProps[p];
            if (!propMap.has(prop)) {
              propMap.set(prop, {
                value: el.style.getPropertyValue(prop),
                priority: el.style.getPropertyPriority(prop),
              });
            }
          }
          el.style.setProperty('position', 'relative', 'important');
          el.style.setProperty('top', 'auto', 'important');
          el.style.setProperty('bottom', 'auto', 'important');
          el.style.setProperty('left', 'auto', 'important');
          el.style.setProperty('right', 'auto', 'important');
          el.style.setProperty('transition', 'none', 'important');
          neutralizedSet.add(el);
          stickyNeutralized += 1;
          continue;
        }

        // Skip full-viewport background layers (e.g. fixed gradient/video backgrounds behind content)
        const coversWidth = item.rect.width >= vpW * 0.9;
        const coversHeight = item.rect.height >= vpH * 0.9;
        if (
          coversWidth &&
          coversHeight &&
          (item.zIndex < 0 || (item.pointerEvents === 'none' && item.zIndex <= 0 && !item.headerLike))
        ) {
          continue;
        }

        // Completely offscreen at y=0 (e.g. hidden slide-in clone): hide on scrolled tiles
        if (
          item.rect.bottom <= 0 ||
          item.rect.top >= vpH ||
          item.rect.right <= 0 ||
          item.rect.left >= vpW
        ) {
          hideOnScrollElements.add(el);
          continue;
        }

        // Full-height fixed sidebars / tall overlays: keep at y=0, hide on y > 0 tiles
        if (item.rect.height >= vpH * 0.65 && item.rect.height > 260) {
          hideOnScrollElements.add(el);
          continue;
        }

        const topThreshold = Math.max(240, vpH * 0.38);
        const nearTop = item.rect.top >= -4 && item.rect.top <= topThreshold;
        const spansMeaningfulWidth = item.rect.width >= vpW * 0.35 || item.headerLike;
        const nearBottom = item.rect.bottom >= vpH - 64 && item.rect.top >= vpH * 0.5;
        const isTopHeaderCandidate =
          !nearBottom &&
          nearTop &&
          spansMeaningfulWidth &&
          item.rect.height <= Math.max(360, vpH * 0.5);

        if (!isTopHeaderCandidate && !nearBottom) {
          hideOnScrollElements.add(el);
          continue;
        }

        const targetDocTop = nearBottom
          ? Math.round(
              Math.max(
                item.rect.top,
                initialDocHeight - Math.max(0, vpH - item.rect.bottom) - item.rect.height
              ) * 100
            ) / 100
          : item.rect.top;

        // Anchor top fixed headers at top of document and bottom-fixed bars/widgets at bottom of document
        // using 2-step probe delta so margins, transforms, RTL, and offsetParent cancel out cleanly.
        let propMap = originals.get(el);
        if (!propMap) {
          propMap = new Map();
          originals.set(el, propMap);
        }
        const fixedProps = [
          'position',
          'top',
          'left',
          'right',
          'bottom',
          'width',
          'height',
          'min-width',
          'max-width',
          'min-height',
          'max-height',
          'box-sizing',
          'transition',
        ];
        for (let p = 0; p < fixedProps.length; p++) {
          const prop = fixedProps[p];
          if (!propMap.has(prop)) {
            propMap.set(prop, {
              value: el.style.getPropertyValue(prop),
              priority: el.style.getPropertyPriority(prop),
            });
          }
        }

        const widthPx =
          item.hasTransform && item.offsetWidth > 0
            ? item.offsetWidth
            : Math.round(item.rect.width * 100) / 100;
        const heightPx =
          item.hasTransform && item.offsetHeight > 0
            ? item.offsetHeight
            : Math.round(item.rect.height * 100) / 100;

        el.style.setProperty('position', 'absolute', 'important');
        el.style.setProperty('top', '0px', 'important');
        el.style.setProperty('left', '0px', 'important');
        el.style.setProperty('right', 'auto', 'important');
        el.style.setProperty('bottom', 'auto', 'important');
        el.style.setProperty('width', `${widthPx}px`, 'important');
        el.style.setProperty('height', `${heightPx}px`, 'important');
        el.style.setProperty('min-width', '0px', 'important');
        el.style.setProperty('max-width', 'none', 'important');
        el.style.setProperty('min-height', '0px', 'important');
        el.style.setProperty('max-height', 'none', 'important');
        el.style.setProperty('box-sizing', 'border-box', 'important');
        el.style.setProperty('transition', 'none', 'important');

        const probeRect = el.getBoundingClientRect();
        const deltaTop = Math.round((targetDocTop - probeRect.top) * 100) / 100;
        const deltaLeft = Math.round((item.rect.left - probeRect.left) * 100) / 100;

        el.style.setProperty('top', `${deltaTop}px`, 'important');
        el.style.setProperty('left', `${deltaLeft}px`, 'important');

        const finalRect = el.getBoundingClientRect();
        let isClippedOrShifted =
          Math.abs(finalRect.top - targetDocTop) > 3 ||
          Math.abs(finalRect.left - item.rect.left) > 3;

        if (!isClippedOrShifted) {
          let ancestor: HTMLElement | null =
            el.parentElement ||
            (el.getRootNode() instanceof ShadowRoot
              ? ((el.getRootNode() as ShadowRoot).host as HTMLElement)
              : null);
          while (ancestor && ancestor !== document.body && ancestor !== document.documentElement) {
            const acs = window.getComputedStyle(ancestor);
            const clipsY =
              acs.overflowY === 'hidden' ||
              acs.overflowY === 'clip' ||
              acs.overflowY === 'scroll' ||
              acs.overflowY === 'auto';
            const clipsX =
              acs.overflowX === 'hidden' ||
              acs.overflowX === 'clip' ||
              acs.overflowX === 'scroll' ||
              acs.overflowX === 'auto';
            if (clipsY || clipsX) {
              const ar = ancestor.getBoundingClientRect();
              if (
                (clipsY && (ar.top > finalRect.top + 2 || ar.bottom < finalRect.bottom - 2)) ||
                (clipsX && (ar.left > finalRect.left + 2 || ar.right < finalRect.right - 2))
              ) {
                isClippedOrShifted = true;
                break;
              }
            }
            ancestor =
              ancestor.parentElement ||
              (ancestor.getRootNode() instanceof ShadowRoot
                ? ((ancestor.getRootNode() as ShadowRoot).host as HTMLElement)
                : null);
          }
        }

        if (isClippedOrShifted) {
          // Revert so it renders unclipped as fixed on Tile 1 (y = 0), and hide on scrolled tiles (y > 0)
          for (const [prop, saved] of propMap.entries()) {
            if (saved.value) {
              el.style.setProperty(prop, saved.value, saved.priority);
            } else {
              el.style.removeProperty(prop);
            }
          }
          originals.delete(el);
          hideOnScrollElements.add(el);
        } else {
          neutralizedSet.add(el);
          fixedAnchored += 1;
        }
      }

      win.__mockupCaptureStickyState = {
        styleEl,
        originals,
        neutralizedSet,
        hideOnScrollElements,
        initialInFlowTopElements,
        initialDocHeight,
      };

      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

      return {
        stickyNeutralized,
        fixedAnchored,
        hiddenOnScroll: hideOnScrollElements.size,
      };
    },
    { vpW: viewport.width, vpH: viewport.height }
  );
}

/**
 * Scrolls to `targetY` and enforces sticky/fixed header suppression AFTER scroll listeners and
 * IntersectionObservers run, catching dynamically activated `.is-fixed` headers, `.sticky-clone`
 * overlays, and JS scroll handlers that override inline styles.
 */
export async function guardScrolledTileStickyElements(
  page: Page,
  viewport: ViewportSize,
  targetY: number
): Promise<{ actualScrollY: number; viewportHeight: number }> {
  return page.evaluate(
    async ({ vpW, vpH, scrollTargetY }) => {
      const win = window as unknown as {
        __mockupCaptureStickyState?: {
          styleEl: HTMLStyleElement | null;
          originals: Map<HTMLElement, Map<string, { value: string; priority: string }>>;
          neutralizedSet: Set<HTMLElement>;
          hideOnScrollElements: Set<HTMLElement>;
          initialInFlowTopElements: Map<
            HTMLElement,
            {
              refEl: HTMLElement | null;
              refInitialDocTop: number;
              marginTop: string;
              marginBottom: string;
              heightPx: number;
            }
          >;
          initialDocHeight: number;
        };
      };

      const state = win.__mockupCaptureStickyState;
      const headerTokenRe =
        /(?:^|[\s_-])(header|navbar|nav-bar|topbar|top-bar|masthead|announcement|promo-bar|banner|site-nav|main-nav|primary-nav|sticky-nav|sticky-header|fixed-header|toolbar|menubar|subnav|sub-nav)(?:$|[\s_-])/i;

      // For y > 0, hide fixed overlays that were deferred from Tile 1 BEFORE scrolling
      if (scrollTargetY > 0 && state) {
        for (const el of state.hideOnScrollElements) {
          let propMap = state.originals.get(el);
          if (!propMap) {
            propMap = new Map();
            state.originals.set(el, propMap);
          }
          const hideProps = ['visibility', 'opacity', 'pointer-events'];
          for (let p = 0; p < hideProps.length; p++) {
            const prop = hideProps[p];
            if (!propMap.has(prop)) {
              propMap.set(prop, {
                value: el.style.getPropertyValue(prop),
                priority: el.style.getPropertyPriority(prop),
              });
            }
          }
          el.style.setProperty('visibility', 'hidden', 'important');
          el.style.setProperty('opacity', '0', 'important');
          el.style.setProperty('pointer-events', 'none', 'important');
        }
      }

      window.scrollTo({ top: scrollTargetY, left: 0, behavior: 'instant' as ScrollBehavior });
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

      if (scrollTargetY > 0 && state) {
        // Run up to 2 passes: pass 1 catches scroll-activated fixed/sticky elements;
        // pass 2 re-verifies if restoring an in-flow header required re-scrolling to targetY.
        for (let pass = 0; pass < 2; pass++) {
          let flowRestored = false;
          const currentDocHeight = Math.max(
            document.documentElement?.scrollHeight || 0,
            document.body?.scrollHeight || 0,
            document.documentElement?.offsetHeight || 0,
            document.body?.offsetHeight || 0,
            window.innerHeight || vpH
          );
          const docHeightShrank = currentDocHeight < state.initialDocHeight - 8;

          const rootStack: Array<Document | ShadowRoot> = [document];
          while (rootStack.length > 0) {
            const root = rootStack.pop()!;
            const nodes = root.querySelectorAll('*');
            for (let i = 0; i < nodes.length; i++) {
              const node = nodes[i];
              if (node.shadowRoot) {
                rootStack.push(node.shadowRoot);
              }
              if (!(node instanceof HTMLElement)) continue;
              if (node === document.documentElement || node === document.body) continue;

              const cs = window.getComputedStyle(node);
              const pos = cs.position;
              if (pos !== 'fixed' && pos !== 'sticky') continue;

              const opacity = Number.parseFloat(cs.opacity || '1');
              const r = node.getBoundingClientRect();
              const isVisible =
                cs.display !== 'none' &&
                cs.visibility !== 'hidden' &&
                cs.visibility !== 'collapse' &&
                Number.isFinite(opacity) &&
                opacity > 0.01 &&
                r.width > 0.5 &&
                r.height > 0.5;
              if (!isVisible) continue;

              // Skip full-viewport background layers
              const tag = (node.tagName || '').toLowerCase();
              const role = (node.getAttribute('role') || '').toLowerCase();
              const cls = typeof node.className === 'string' ? node.className : '';
              const headerLike =
                tag === 'header' ||
                tag === 'nav' ||
                role === 'banner' ||
                role === 'navigation' ||
                headerTokenRe.test(`${node.id || ''} ${cls}`);
              const parsedZ = Number.parseInt(cs.zIndex, 10);
              const zIndex = Number.isFinite(parsedZ) ? parsedZ : 0;
              if (
                pos === 'fixed' &&
                r.width >= vpW * 0.9 &&
                r.height >= vpH * 0.9 &&
                (zIndex < 0 || (cs.pointerEvents === 'none' && zIndex <= 0 && !headerLike))
              ) {
                continue;
              }

              let propMap = state.originals.get(node);
              if (!propMap) {
                propMap = new Map();
                state.originals.set(node, propMap);
              }

              if (pos === 'sticky') {
                const stickyProps = ['position', 'top', 'bottom', 'left', 'right', 'transition'];
                for (let p = 0; p < stickyProps.length; p++) {
                  const prop = stickyProps[p];
                  if (!propMap.has(prop)) {
                    propMap.set(prop, {
                      value: node.style.getPropertyValue(prop),
                      priority: node.style.getPropertyPriority(prop),
                    });
                  }
                }
                node.style.setProperty('position', 'relative', 'important');
                node.style.setProperty('top', 'auto', 'important');
                node.style.setProperty('bottom', 'auto', 'important');
                node.style.setProperty('left', 'auto', 'important');
                node.style.setProperty('right', 'auto', 'important');
                node.style.setProperty('transition', 'none', 'important');
                state.neutralizedSet.add(node);
                continue;
              }

              // `position === 'fixed'` detected at scrollY > 0
              const inFlowMeta = state.initialInFlowTopElements.get(node);
              let shiftedLayout = docHeightShrank;
              if (inFlowMeta && inFlowMeta.refEl && inFlowMeta.refEl.isConnected) {
                const currentRefDocTop = inFlowMeta.refEl.getBoundingClientRect().top + window.scrollY;
                shiftedLayout = currentRefDocTop < inFlowMeta.refInitialDocTop - 4;
              }

              if (inFlowMeta && shiftedLayout) {
                // Element was originally in normal flow and switching to `position: fixed` shifted
                // subsequent content upward (no compensating spacer): restore it back into normal flow
                // with its exact y=0 height and vertical margins so content has zero layout shift.
                const flowProps = [
                  'position',
                  'top',
                  'bottom',
                  'left',
                  'right',
                  'margin-top',
                  'margin-bottom',
                  'height',
                  'box-sizing',
                  'transition',
                ];
                for (let p = 0; p < flowProps.length; p++) {
                  const prop = flowProps[p];
                  if (!propMap.has(prop)) {
                    propMap.set(prop, {
                      value: node.style.getPropertyValue(prop),
                      priority: node.style.getPropertyPriority(prop),
                    });
                  }
                }
                node.style.setProperty('position', 'relative', 'important');
                node.style.setProperty('top', 'auto', 'important');
                node.style.setProperty('bottom', 'auto', 'important');
                node.style.setProperty('left', 'auto', 'important');
                node.style.setProperty('right', 'auto', 'important');
                node.style.setProperty('margin-top', inFlowMeta.marginTop, 'important');
                node.style.setProperty('margin-bottom', inFlowMeta.marginBottom, 'important');
                if (inFlowMeta.heightPx > 0) {
                  node.style.setProperty('height', `${inFlowMeta.heightPx}px`, 'important');
                  node.style.setProperty('box-sizing', 'border-box', 'important');
                }
                node.style.setProperty('transition', 'none', 'important');
                state.neutralizedSet.add(node);
                flowRestored = true;
              } else {
                // Hidden `.sticky-clone` revealed on scroll, spacer-compensated fixed bar,
                // newly injected fixed bar, or JS overriding inline styles: hide on scrolled tiles.
                const hideProps = ['visibility', 'opacity', 'pointer-events'];
                for (let p = 0; p < hideProps.length; p++) {
                  const prop = hideProps[p];
                  if (!propMap.has(prop)) {
                    propMap.set(prop, {
                      value: node.style.getPropertyValue(prop),
                      priority: node.style.getPropertyPriority(prop),
                    });
                  }
                }
                node.style.setProperty('visibility', 'hidden', 'important');
                node.style.setProperty('opacity', '0', 'important');
                node.style.setProperty('pointer-events', 'none', 'important');
                state.hideOnScrollElements.add(node);
              }
            }
          }

          if (!flowRestored) {
            break;
          }
          // Re-align scrollY after restoring document flow height
          window.scrollTo({ top: scrollTargetY, left: 0, behavior: 'instant' as ScrollBehavior });
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        }
      }

      return {
        actualScrollY: Math.round(window.scrollY),
        viewportHeight: window.innerHeight,
      };
    },
    { vpW: viewport.width, vpH: viewport.height, scrollTargetY: targetY }
  );
}

/**
 * Restores every inline CSS property (with original priority) and removes temporary style tags
 * applied during full-page capture, leaving the target page cleanly untouched.
 */
export async function restoreStickyAndFixedAfterCapture(page: Page): Promise<void> {
  await page
    .evaluate(() => {
      const win = window as unknown as {
        __mockupCaptureStickyState?: {
          styleEl: HTMLStyleElement | null;
          originals: Map<HTMLElement, Map<string, { value: string; priority: string }>>;
        };
      };
      const state = win.__mockupCaptureStickyState;
      if (state) {
        if (state.styleEl && state.styleEl.parentNode) {
          state.styleEl.parentNode.removeChild(state.styleEl);
        }
        const entries = Array.from(state.originals.entries()).reverse();
        for (let i = 0; i < entries.length; i++) {
          const el = entries[i][0];
          const propMap = entries[i][1];
          for (const [prop, saved] of propMap.entries()) {
            if (saved.value) {
              el.style.setProperty(prop, saved.value, saved.priority);
            } else {
              el.style.removeProperty(prop);
            }
          }
        }
        delete win.__mockupCaptureStickyState;
      }
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
      window.dispatchEvent(new Event('scroll'));
    })
    .catch(() => {});
}

/**
 * Captures the full scrollable page directly into consecutive vertical segments where
 * EVERY individual segment PNG is strictly <= 4000 x maxSegmentHeight physical pixels.
 * Never constructs an oversized intermediate PNG exceeding 4000x4000 in memory.
 * Neutralizes sticky/fixed headers at y=0 and guards against scroll-activated sticky bars
 * on every scrolled tile (y > 0) so headers appear only once at the top of the page.
 */
async function captureSegmentedFullPage(
  page: Page,
  viewport: ViewportSize,
  deviceScaleFactor: number,
  documentHeightCss: number,
  maxSegmentHeightPx: number,
  maxFullPageHeightCss: number,
  onProgress?: (text: string) => void,
  manageStickyLifecycle = true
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
  let runningPhysicalOffsetY = 0;

  if (manageStickyLifecycle) {
    await neutralizeStickyAndFixedForCapture(page, viewport);
  }

  try {
    for (const seg of plan.segments) {
      onProgress?.(`Capturing part ${seg.partNumber} of ${seg.totalParts}...`);

      const tiles: Buffer[] = [];
      let y = seg.cssOffsetY;
      const segEndCssY = seg.cssOffsetY + seg.cssHeight;

      while (y < segEndCssY) {
        const scrollState = await guardScrolledTileStickyElements(page, viewport, y);

        // Compute exact clip within viewport so bottom scroll clamping never duplicates pixels
        const tileStep = computeSafeTileStep({
          desiredDocY: y,
          segmentEndDocY: segEndCssY,
          actualScrollY: scrollState.actualScrollY,
          viewportHeight: viewport.height,
        });

        if (tileStep.clipHeight <= 0) {
          break;
        }

        const tileBuffer = await page.screenshot({
          type: 'png',
          fullPage: false,
          clip: {
            x: 0,
            y: tileStep.clipY,
            width: maxClipWidthCss,
            height: tileStep.clipHeight,
          },
          animations: 'disabled',
        });

        tiles.push(tileBuffer);
        y = tileStep.nextDocY;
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
    if (manageStickyLifecycle) {
      await restoreStickyAndFixedAfterCapture(page);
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

      // Neutralize sticky/fixed headers across ALL full-page capture modes (single, auto-split, fit-4000)
      // and always restore original inline styles in finally so the live page is never permanently modified.
      await neutralizeStickyAndFixedForCapture(page, viewport);
      try {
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
            (msg) => onProgress?.(`${msg} (Fit to ${safeMaxSegH})`),
            false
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
            onProgress,
            false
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
      } finally {
        await restoreStickyAndFixedAfterCapture(page);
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
