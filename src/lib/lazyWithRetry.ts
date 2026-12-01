import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

const RELOAD_GUARD_KEY = 'mockup-studio-dynamic-import-reload-ts';
const RELOAD_COOLDOWN_MS = 15_000;
const DEFAULT_RETRY_DELAYS_MS = [350, 900];

const DYNAMIC_IMPORT_ERROR_PATTERNS = [
  /failed to fetch dynamically imported module/i,
  /importing a module script failed/i,
  /error loading dynamically imported module/i,
  /unable to preload css/i,
  /loading chunk [\w-]+ failed/i,
  /chunkloaderror/i,
  /outdated optimize dep/i,
];

/**
 * Returns true when an error indicates a failed ESM dynamic import, stale Vite
 * optimize-deps hash (504 Outdated Optimize Dep), or stale production chunk.
 */
export function isDynamicImportError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? `${error.name}: ${error.message}`
      : typeof error === 'string'
        ? error
        : '';
  if (!message) return false;
  return DYNAMIC_IMPORT_ERROR_PATTERNS.some((pattern) => pattern.test(message));
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface ImportWithRetryOptions {
  retryDelaysMs?: number[];
  reloadOnStaleChunk?: boolean;
  cooldownMs?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  storage?: StorageLike | null;
  triggerReload?: () => void;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getBrowserSessionStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage;
    }
  } catch {
    // Ignore storage access errors in restricted frames
  }
  return null;
}

function canTriggerGuardedReload(
  storage: StorageLike | null,
  nowMs: number,
  cooldownMs: number
): boolean {
  if (!storage) return false;
  try {
    const raw = storage.getItem(RELOAD_GUARD_KEY);
    if (raw) {
      const lastReloadTs = Number(raw);
      if (Number.isFinite(lastReloadTs) && nowMs - lastReloadTs < cooldownMs) {
        return false;
      }
    }
    storage.setItem(RELOAD_GUARD_KEY, String(nowMs));
    return true;
  } catch {
    return false;
  }
}

export function clearDynamicImportReloadGuard(
  storage: StorageLike | null = getBrowserSessionStorage()
): void {
  try {
    storage?.removeItem?.(RELOAD_GUARD_KEY);
  } catch {
    // Ignore
  }
}

/**
 * Retries a dynamic `import()` factory on transient module-fetch failures and
 * optionally performs a single cooldown-guarded page reload if the running page
 * references an outdated module graph (e.g. after dev server restart or deploy).
 */
export async function importWithRetry<T>(
  importer: () => Promise<T>,
  options: ImportWithRetryOptions = {}
): Promise<T> {
  const {
    retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
    reloadOnStaleChunk = true,
    cooldownMs = RELOAD_COOLDOWN_MS,
    now = () => Date.now(),
    sleep = defaultSleep,
    storage = getBrowserSessionStorage(),
    triggerReload = () => {
      if (typeof window !== 'undefined') {
        window.location.reload();
      }
    },
  } = options;

  let lastError: unknown;

  for (let attempt = 0; attempt <= retryDelaysMs.length; attempt += 1) {
    try {
      const mod = await importer();
      clearDynamicImportReloadGuard(storage);
      return mod;
    } catch (error) {
      lastError = error;
      if (!isDynamicImportError(error)) {
        throw error;
      }
      const delayMs = retryDelaysMs[attempt];
      if (delayMs !== undefined) {
        await sleep(delayMs);
      }
    }
  }

  if (
    reloadOnStaleChunk &&
    isDynamicImportError(lastError) &&
    canTriggerGuardedReload(storage, now(), cooldownMs)
  ) {
    triggerReload();
    // Keep Suspense pending briefly while the browser navigates/reloads so the
    // error boundary doesn't flash unnecessarily during reload.
    await sleep(4_000);
  }

  throw lastError;
}

/**
 * Drop-in replacement for React.lazy() that automatically retries transient
 * dynamic module fetch errors instead of permanently caching a rejected import.
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>
): LazyExoticComponent<T> {
  return lazy(() => importWithRetry(importer));
}

let vitePreloadListenerInstalled = false;

/**
 * Handles Vite's `vite:preloadError` event (fired when a dynamic chunk preload
 * fails after a rebuild or dev server restart) using the same guarded reload.
 */
export function installVitePreloadErrorRecovery(): void {
  if (vitePreloadListenerInstalled || typeof window === 'undefined') {
    return;
  }
  vitePreloadListenerInstalled = true;
  window.addEventListener('vite:preloadError', (event) => {
    const storage = getBrowserSessionStorage();
    if (canTriggerGuardedReload(storage, Date.now(), RELOAD_COOLDOWN_MS)) {
      event.preventDefault();
      window.location.reload();
    }
  });
}

installVitePreloadErrorRecovery();
