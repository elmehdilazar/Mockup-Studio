import {
  CloudSyncConflictError,
  projectHasUnsyncedMedia,
  syncProjectMetadataOnly,
  syncProjectToCloud,
  type CloudSyncProgress,
} from './cloudProjectSync';
import { getDriveAuthSnapshot } from './firebaseClient';
import { DriveAuthExpiredError } from './googleDriveClient';
import {
  getAutoSyncPreference,
  getProjectById,
  listSyncQueueItems,
  removeSyncQueueItem,
  saveProject,
  setAutoSyncPreference,
  upsertSyncQueueItem,
} from './projectStorage';
import type { MockupProject, ProjectSyncStatus, SyncQueueItem } from '../types/mockup';

export const PROJECT_SYNC_STATUS_LABELS: Record<ProjectSyncStatus, string> = {
  'saved-locally': 'Saved locally',
  'pending-sync': 'Pending synchronization',
  uploading: 'Uploading',
  synced: 'Fully synchronized',
  offline: 'Offline',
  'auth-required': 'Authorization required',
  'sync-failed': 'Synchronization failed',
};

const KIND_PRIORITY: Record<SyncQueueItem['kind'], number> = {
  metadata: 1,
  screenshots: 2,
  'full-project': 3,
  video: 4,
};

export function computeNextRetryDelayMs(attempts: number): number {
  const safeAttempts = Math.max(1, Math.floor(attempts));
  return Math.min(60_000, 3_000 * Math.pow(2, safeAttempts - 1));
}

export function isAuthRequiredError(err: unknown): boolean {
  if (err instanceof DriveAuthExpiredError) return true;
  const msg = err instanceof Error ? err.message : String(err || '');
  return /drive.*expired|authorization required|sign in with a verified|connect google drive|401/i.test(
    msg
  );
}

/**
 * Coalesces a new sync request into an existing queue item for the same project
 * without duplicating queue entries or downgrading a screenshot/full-project upload to metadata-only.
 */
export function coalesceSyncQueueItem(
  existing: SyncQueueItem | undefined,
  next: {
    projectId: string;
    kind: SyncQueueItem['kind'];
    now?: number;
    videoRecordId?: string;
    maxAttempts?: number;
  }
): SyncQueueItem {
  const now = next.now ?? Date.now();
  const id =
    next.kind === 'video' && next.videoRecordId
      ? `sync:${next.projectId}:video:${next.videoRecordId}`
      : `sync:${next.projectId}:project`;

  if (existing && existing.id === id) {
    const promotedKind =
      KIND_PRIORITY[next.kind] >= KIND_PRIORITY[existing.kind] ? next.kind : existing.kind;
    return {
      ...existing,
      kind: promotedKind,
      status: existing.status === 'running' ? 'running' : 'pending',
      nextRetryAt: now,
      updatedAt: now,
      lastError: undefined,
    };
  }

  return {
    id,
    projectId: next.projectId,
    kind: next.kind,
    status: 'pending',
    attempts: 0,
    maxAttempts: next.maxAttempts ?? 4,
    nextRetryAt: now,
    createdAt: now,
    updatedAt: now,
    videoRecordId: next.videoRecordId,
  };
}

/**
 * Pure, deterministic resolver for the 7 explicit project synchronization states.
 * Guarantees a project is NEVER reported as `synced` while any queue item is pending/running/failed,
 * while a conflict exists, or while local edits/media are newer than the last verified sync.
 */
export function computeProjectSyncStatus(params: {
  project: MockupProject;
  queueItems: SyncQueueItem[];
  isOnline: boolean;
  isSignedIn: boolean;
  hasDriveToken: boolean;
  autoSyncEnabled: boolean;
  activeUploadingProjectId?: string | null;
}): ProjectSyncStatus {
  const {
    project,
    queueItems,
    isOnline,
    isSignedIn,
    hasDriveToken,
    autoSyncEnabled,
    activeUploadingProjectId,
  } = params;

  const projectItems = queueItems.filter((item) => item.projectId === project.id);
  const runningItem = projectItems.find((item) => item.status === 'running');
  const failedItem = projectItems.find((item) => item.status === 'failed');
  const pendingItem = projectItems.find((item) => item.status === 'pending');

  // 1. Actively uploading
  if (activeUploadingProjectId === project.id || runningItem) {
    return 'uploading';
  }

  const unsyncedMedia = projectHasUnsyncedMedia(project);
  const syncedVersion =
    project.cloudSync?.lastSyncedClientUpdatedAt ?? project.cloudSync?.lastSyncedAt ?? 0;
  const hasUnsyncedLocalEdits =
    syncedVersion === 0 || project.updatedAt > syncedVersion + 1000 || unsyncedMedia;

  // 2. Offline check when sync is queued or expected
  if (!isOnline && (pendingItem || failedItem || (autoSyncEnabled && hasUnsyncedLocalEdits))) {
    return 'offline';
  }

  // 3. Explicit failure or conflict
  if (project.cloudSync?.conflictDetectedAt) {
    return 'sync-failed';
  }
  if (failedItem) {
    if (failedItem.lastError && isAuthRequiredError(new Error(failedItem.lastError))) {
      return 'auth-required';
    }
    return 'sync-failed';
  }
  if (project.cloudSync?.lastSyncError) {
    if (isAuthRequiredError(new Error(project.cloudSync.lastSyncError))) {
      return 'auth-required';
    }
    return 'sync-failed';
  }

  // 4. Queued work pending synchronization
  if (pendingItem) {
    if (!isSignedIn) return 'auth-required';
    const needsDriveToken =
      pendingItem.kind === 'full-project' ||
      pendingItem.kind === 'screenshots' ||
      pendingItem.kind === 'video' ||
      unsyncedMedia;
    if (needsDriveToken && !hasDriveToken) {
      return 'auth-required';
    }
    return 'pending-sync';
  }

  // 5. Verified fully synchronized (strict invariant: zero pending/failed items + no unsynced local changes/media)
  if (project.cloudSync?.lastSyncedAt && !hasUnsyncedLocalEdits) {
    return 'synced';
  }

  // 6. Auto-sync enabled with unsynced edits awaiting debounce or auth
  if (autoSyncEnabled && hasUnsyncedLocalEdits) {
    if (!isOnline) return 'offline';
    if (!isSignedIn) return 'auth-required';
    if (unsyncedMedia && !hasDriveToken) return 'auth-required';
    return 'pending-sync';
  }

  // 7. Default local-only state
  return 'saved-locally';
}

export interface AutoSyncSnapshot {
  autoSyncEnabled: boolean;
  isOnline: boolean;
  queue: SyncQueueItem[];
  activeProjectId: string | null;
  activeProgress: CloudSyncProgress | null;
  authRequiredReason: string | null;
  lastError: string | null;
  lastCompletedAt: number | null;
}

export interface AutoSyncCallbacks {
  getLatestProject: (projectId: string) => MockupProject | undefined;
  onProjectSynced: (project: MockupProject) => void;
  onProjectConflict: (projectId: string, remoteUpdatedAt: number, errorMessage: string) => void;
}

class AutoSyncController {
  private autoSyncEnabled = false;
  private isOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
  private queue: SyncQueueItem[] = [];
  private activeProjectId: string | null = null;
  private activeProgress: CloudSyncProgress | null = null;
  private authRequiredReason: string | null = null;
  private lastError: string | null = null;
  private lastCompletedAt: number | null = null;

  private started = false;
  private draining = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private debounceTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private listeners = new Set<(snap: AutoSyncSnapshot) => void>();
  private callbacks: AutoSyncCallbacks | null = null;

  private handleOnline = () => {
    this.isOnline = true;
    this.emit();
    void this.drainQueue();
  };

  private handleOffline = () => {
    this.isOnline = false;
    this.emit();
  };

  getSnapshot(): AutoSyncSnapshot {
    return {
      autoSyncEnabled: this.autoSyncEnabled,
      isOnline: this.isOnline,
      queue: [...this.queue],
      activeProjectId: this.activeProjectId,
      activeProgress: this.activeProgress,
      authRequiredReason: this.authRequiredReason,
      lastError: this.lastError,
      lastCompletedAt: this.lastCompletedAt,
    };
  }

  subscribe(listener: (snap: AutoSyncSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit() {
    const snap = this.getSnapshot();
    this.listeners.forEach((listener) => {
      try {
        listener(snap);
      } catch {
        // Isolate UI subscriber errors
      }
    });
  }

  async start(callbacks: AutoSyncCallbacks): Promise<void> {
    this.callbacks = callbacks;
    this.autoSyncEnabled = getAutoSyncPreference();
    this.isOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;

    if (!this.started && typeof window !== 'undefined') {
      window.addEventListener('online', this.handleOnline);
      window.addEventListener('offline', this.handleOffline);
      this.started = true;
    }

    // Load persisted queue from IndexedDB and recover any stale 'running' items from an interrupted tab close
    const persisted = await listSyncQueueItems();
    const recovered: SyncQueueItem[] = [];
    for (const item of persisted) {
      if (item.status === 'running') {
        const resetItem: SyncQueueItem = {
          ...item,
          status: 'pending',
          nextRetryAt: Date.now(),
          updatedAt: Date.now(),
        };
        await upsertSyncQueueItem(resetItem);
        recovered.push(resetItem);
      } else {
        recovered.push(item);
      }
    }
    this.queue = recovered;
    this.emit();

    if (this.queue.some((q) => q.status === 'pending')) {
      void this.drainQueue();
    }
  }

  stop() {
    if (this.started && typeof window !== 'undefined') {
      window.removeEventListener('online', this.handleOnline);
      window.removeEventListener('offline', this.handleOffline);
      this.started = false;
    }
    this.debounceTimers.forEach((timer) => clearTimeout(timer));
    this.debounceTimers.clear();
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  setAutoSyncEnabled(enabled: boolean) {
    this.autoSyncEnabled = enabled;
    setAutoSyncPreference(enabled);
    this.emit();
    if (enabled) {
      void this.drainQueue();
    }
  }

  notifyAuthChanged() {
    const authSnap = getDriveAuthSnapshot();
    if (authSnap.user?.emailVerified && authSnap.hasDriveToken) {
      this.authRequiredReason = null;
      this.emit();
      void this.drainQueue();
    } else {
      this.emit();
    }
  }

  /**
   * Schedules a debounced or immediate sync operation for a project.
   * Metadata edits debounce for 2.5s; newly captured screenshots debounce for 400ms to batch multi-device captures.
   */
  scheduleProjectSync(
    projectId: string,
    kind: 'metadata' | 'screenshots' | 'full-project',
    options?: { immediate?: boolean; bypassAutoSyncCheck?: boolean }
  ) {
    if (!projectId) return;
    if (!this.autoSyncEnabled && !options?.bypassAutoSyncCheck) return;

    const existingTimer = this.debounceTimers.get(projectId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      this.debounceTimers.delete(projectId);
    }

    const delayMs = options?.immediate ? 0 : kind === 'metadata' ? 2500 : 400;
    const runEnqueue = () => {
      this.debounceTimers.delete(projectId);
      void this.enqueueProjectSyncNow(projectId, kind);
    };

    if (delayMs === 0) {
      runEnqueue();
    } else {
      const timer = setTimeout(runEnqueue, delayMs);
      this.debounceTimers.set(projectId, timer);
    }
  }

  private async enqueueProjectSyncNow(
    projectId: string,
    kind: 'metadata' | 'screenshots' | 'full-project'
  ) {
    const existing = this.queue.find((q) => q.id === `sync:${projectId}:project`);
    const nextItem = coalesceSyncQueueItem(existing, { projectId, kind });
    await upsertSyncQueueItem(nextItem);
    const idx = this.queue.findIndex((q) => q.id === nextItem.id);
    if (idx >= 0) {
      this.queue[idx] = nextItem;
    } else {
      this.queue.push(nextItem);
    }
    this.emit();
    void this.drainQueue();
  }

  async clearProjectFromQueue(projectId: string): Promise<void> {
    const toRemove = this.queue.filter((q) => q.projectId === projectId);
    for (const item of toRemove) {
      await removeSyncQueueItem(item.id);
    }
    this.queue = this.queue.filter((q) => q.projectId !== projectId);
    this.emit();
  }

  async retryFailedItems(): Promise<void> {
    const now = Date.now();
    let changed = false;
    for (let i = 0; i < this.queue.length; i += 1) {
      const item = this.queue[i];
      if (item.status === 'failed' || item.status === 'pending') {
        const reset: SyncQueueItem = {
          ...item,
          status: 'pending',
          attempts: 0,
          nextRetryAt: now,
          updatedAt: now,
          lastError: undefined,
        };
        await upsertSyncQueueItem(reset);
        this.queue[i] = reset;
        changed = true;
      }
    }
    this.authRequiredReason = null;
    this.lastError = null;
    if (changed) this.emit();
    void this.drainQueue();
  }

  private scheduleNextDrain(delayMs: number) {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.drainQueue();
    }, Math.max(500, delayMs));
  }

  async drainQueue(): Promise<void> {
    if (this.draining) return;
    if (!this.isOnline) return;

    const now = Date.now();
    const readyItems = this.queue.filter(
      (item) => item.status === 'pending' && item.nextRetryAt <= now
    );

    if (readyItems.length === 0) {
      const futurePending = this.queue
        .filter((item) => item.status === 'pending' && item.nextRetryAt > now)
        .sort((a, b) => a.nextRetryAt - b.nextRetryAt);
      if (futurePending.length > 0) {
        this.scheduleNextDrain(futurePending[0].nextRetryAt - now);
      }
      return;
    }

    const authSnap = getDriveAuthSnapshot();
    if (!authSnap.user || !authSnap.user.emailVerified) {
      this.authRequiredReason = 'Sign in with a verified Google account to resume automatic sync.';
      this.emit();
      return;
    }

    this.draining = true;
    try {
      for (const candidate of readyItems) {
        if (!this.isOnline) break;

        // Re-read item from live queue in case it was cleared
        const idx = this.queue.findIndex((q) => q.id === candidate.id);
        if (idx === -1) continue;

        const runningItem: SyncQueueItem = {
          ...this.queue[idx],
          status: 'running',
          updatedAt: Date.now(),
        };
        this.queue[idx] = runningItem;
        this.activeProjectId = runningItem.projectId;
        this.activeProgress = {
          stage: 'Preparing cloud sync…',
          completedFiles: 0,
          totalFiles: 1,
          percent: 5,
        };
        await upsertSyncQueueItem(runningItem);
        this.emit();

        const project =
          this.callbacks?.getLatestProject(runningItem.projectId) ??
          (await getProjectById(runningItem.projectId));

        if (!project) {
          // Project was deleted locally
          await removeSyncQueueItem(runningItem.id);
          this.queue = this.queue.filter((q) => q.id !== runningItem.id);
          continue;
        }

        const needsDriveUpload =
          runningItem.kind === 'full-project' ||
          runningItem.kind === 'screenshots' ||
          projectHasUnsyncedMedia(project);

        if (needsDriveUpload && !getDriveAuthSnapshot().hasDriveToken) {
          const pausedItem: SyncQueueItem = {
            ...runningItem,
            status: 'pending',
            nextRetryAt: Date.now() + 5_000,
            updatedAt: Date.now(),
            lastError:
              'Google Drive authorization required to upload screenshots or project files.',
          };
          await upsertSyncQueueItem(pausedItem);
          const curIdx = this.queue.findIndex((q) => q.id === pausedItem.id);
          if (curIdx >= 0) this.queue[curIdx] = pausedItem;
          this.authRequiredReason =
            'Google Drive session expired or not connected. Click "Connect Google Drive" to resume pending uploads.';
          this.activeProjectId = null;
          this.activeProgress = null;
          this.emit();
          break;
        }

        try {
          let syncedProject: MockupProject;
          if (!needsDriveUpload) {
            this.activeProgress = {
              stage: 'Syncing project metadata & storyboard…',
              completedFiles: 0,
              totalFiles: 1,
              percent: 50,
            };
            this.emit();
            syncedProject = await syncProjectMetadataOnly(project, {
              checkConflict: true,
              forceOverwrite: false,
            });
          } else {
            const summary = await syncProjectToCloud(project, {
              allowInteractiveAuth: false,
              checkConflict: true,
              forceOverwrite: false,
              onProgress: (p) => {
                this.activeProgress = p;
                this.emit();
              },
            });
            syncedProject = summary.project;
          }

          await saveProject(syncedProject, { preserveUpdatedAt: true });
          await removeSyncQueueItem(runningItem.id);
          this.queue = this.queue.filter((q) => q.id !== runningItem.id);
          this.authRequiredReason = null;
          this.lastError = null;
          this.lastCompletedAt = Date.now();
          this.callbacks?.onProjectSynced(syncedProject);
        } catch (err) {
          if (err instanceof CloudSyncConflictError) {
            const failedItem: SyncQueueItem = {
              ...runningItem,
              status: 'failed',
              attempts: runningItem.maxAttempts,
              updatedAt: Date.now(),
              lastError: err.message,
            };
            await upsertSyncQueueItem(failedItem);
            const curIdx = this.queue.findIndex((q) => q.id === failedItem.id);
            if (curIdx >= 0) this.queue[curIdx] = failedItem;
            this.lastError = err.message;
            this.callbacks?.onProjectConflict(
              runningItem.projectId,
              err.remoteUpdatedAt,
              err.message
            );
          } else if (isAuthRequiredError(err)) {
            const pausedItem: SyncQueueItem = {
              ...runningItem,
              status: 'pending',
              nextRetryAt: Date.now() + 5_000,
              updatedAt: Date.now(),
              lastError:
                err instanceof Error
                  ? err.message
                  : 'Google Drive authorization required.',
            };
            await upsertSyncQueueItem(pausedItem);
            const curIdx = this.queue.findIndex((q) => q.id === pausedItem.id);
            if (curIdx >= 0) this.queue[curIdx] = pausedItem;
            this.authRequiredReason = pausedItem.lastError || 'Google Drive authorization required.';
            break;
          } else {
            const nextAttempts = runningItem.attempts + 1;
            const exhausted = nextAttempts >= runningItem.maxAttempts;
            const message = err instanceof Error ? err.message : String(err);
            const nextItem: SyncQueueItem = {
              ...runningItem,
              status: exhausted ? 'failed' : 'pending',
              attempts: nextAttempts,
              nextRetryAt: exhausted
                ? Date.now()
                : Date.now() + computeNextRetryDelayMs(nextAttempts),
              updatedAt: Date.now(),
              lastError: message,
            };
            await upsertSyncQueueItem(nextItem);
            const curIdx = this.queue.findIndex((q) => q.id === nextItem.id);
            if (curIdx >= 0) this.queue[curIdx] = nextItem;
            this.lastError = message;
          }
        }
      }
    } finally {
      this.draining = false;
      this.activeProjectId = null;
      this.activeProgress = null;
      this.emit();

      // Schedule next drain if any pending items have a future backoff retry time
      const nowAfter = Date.now();
      const nextFuture = this.queue
        .filter((item) => item.status === 'pending' && item.nextRetryAt > nowAfter)
        .sort((a, b) => a.nextRetryAt - b.nextRetryAt)[0];
      if (nextFuture && !this.authRequiredReason && this.isOnline) {
        this.scheduleNextDrain(nextFuture.nextRetryAt - nowAfter);
      }
    }
  }
}

export const autoSyncController = new AutoSyncController();
