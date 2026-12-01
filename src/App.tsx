import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { lazyWithRetry } from './lib/lazyWithRetry';
import { AlertTriangle, Download, Loader2, ShieldCheck, X } from 'lucide-react';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { LeftSidebar, type SidebarTab } from './components/LeftSidebar';
import { RightInspector } from './components/RightInspector';
import { StudioCanvas } from './components/StudioCanvas';
import { TopBar, type WorkspaceMode } from './components/TopBar';
import { WorkspaceBar } from './components/WorkspaceBar';
import {
  autoSyncController,
  computeProjectSyncStatus,
  type AutoSyncSnapshot,
} from './lib/autoSyncEngine';
import {
  resolveEffectiveCaptureMode,
  runWebsiteCapture,
  type BackendCaptureJob,
} from './lib/captureClient';
import { DEVICE_SPECS, STAGE_HEIGHT, STAGE_WIDTH } from './lib/deviceSpecs';
import { computeCompositionBounds, isValidPublicUrlInput } from './lib/geometry';
import {
  createNewProject,
  deleteProjectById,
  exportRecoveryBackupJson,
  getActiveProjectId,
  hydrateProjectMediaFromBlobs,
  listProjectsWithRecovery,
  migrateLegacyIndexedDbProjects,
  projectHasUnloadedBlobs,
  readSafeModeFlag,
  saveProject,
  setActiveProjectId,
  setSafeModeFlag,
  type CorruptedProjectRecord,
} from './lib/projectStorage';
import { cloneTemplateDevices, TEMPLATES } from './lib/templates';
import type {
  BackgroundConfig,
  CaptureMode,
  CaptureSettings,
  DeviceCaptureStatus,
  DeviceKind,
  DeviceTransform,
  ExportSettings,
  MockupProject,
  ProjectSyncStatus,
  ScreenshotAsset,
} from './types/mockup';
import type { VideoProjectState } from './types/video';

const VideoStudioWorkspace = lazyWithRetry(() =>
  import('./components/video/VideoStudioWorkspace').then((m) => ({
    default: m.VideoStudioWorkspace,
  }))
);
const ExportModal = lazyWithRetry(() =>
  import('./components/ExportModal').then((m) => ({ default: m.ExportModal }))
);
const ProjectsModal = lazyWithRetry(() =>
  import('./components/ProjectsModal').then((m) => ({ default: m.ProjectsModal }))
);
const ScreenshotViewerModal = lazyWithRetry(() =>
  import('./components/ScreenshotViewerModal').then((m) => ({
    default: m.ScreenshotViewerModal,
  }))
);
const CloudStorageModal = lazyWithRetry(() =>
  import('./components/CloudStorageModal').then((m) => ({
    default: m.CloudStorageModal,
  }))
);

interface HistorySnapshot {
  templateId: string;
  devices: Record<DeviceKind, DeviceTransform>;
  background: BackgroundConfig;
}

const INITIAL_CAPTURE_STATUSES: Record<DeviceKind, DeviceCaptureStatus> = {
  desktop: { device: 'desktop', status: 'idle' },
  laptop: { device: 'laptop', status: 'idle' },
  tablet: { device: 'tablet', status: 'idle' },
  smartphone: { device: 'smartphone', status: 'idle' },
};

const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

function cloneDevices(devices: Record<DeviceKind, DeviceTransform>): Record<DeviceKind, DeviceTransform> {
  return {
    desktop: { ...devices.desktop },
    laptop: { ...devices.laptop },
    tablet: { ...devices.tablet },
    smartphone: { ...devices.smartphone },
  };
}

export default function App() {
  const [projects, setProjects] = useState<MockupProject[]>(() => [createNewProject()]);
  const [activeProjectId, setActiveId] = useState<string>(() => projects[0].id);
  const [isStorageReady, setIsStorageReady] = useState(false);

  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('mockup');
  const [activeTab, setActiveTab] = useState<SidebarTab>('website');
  const [selectedDeviceId, setSelectedDeviceId] = useState<DeviceKind | null>(null);
  const [panScreenMode, setPanScreenMode] = useState(false);

  const [urlInput, setUrlInput] = useState('');
  const [isCapturing, setIsCapturing] = useState(false);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [captureStatuses, setCaptureStatuses] = useState<Record<DeviceKind, DeviceCaptureStatus>>(
    INITIAL_CAPTURE_STATUSES
  );

  const [historyPast, setHistoryPast] = useState<HistorySnapshot[]>([]);
  const [historyFuture, setHistoryFuture] = useState<HistorySnapshot[]>([]);

  const [isProjectsOpen, setIsProjectsOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isCloudModalOpen, setIsCloudModalOpen] = useState(false);
  const [driveStatus, setDriveStatus] = useState<'connected' | 'token-expired' | 'disconnected'>(
    'disconnected'
  );
  const [isFirebaseSignedIn, setIsFirebaseSignedIn] = useState(false);
  const [autoSyncSnapshot, setAutoSyncSnapshot] = useState<AutoSyncSnapshot>(() =>
    autoSyncController.getSnapshot()
  );
  const [inspectingAsset, setInspectingAsset] = useState<ScreenshotAsset | null>(null);
  const [safeMode, setSafeMode] = useState<boolean>(() => readSafeModeFlag());
  const [corruptedRecords, setCorruptedRecords] = useState<CorruptedProjectRecord[]>([]);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);

  const captureAbortRef = useRef<AbortController | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const dirtyProjectIdRef = useRef<string | null>(null);
  const projectsRef = useRef<MockupProject[]>(projects);
  projectsRef.current = projects;

  const activeProject = projects.find((p) => p.id === activeProjectId) || projects[0];

  // Deferred Firebase Firestore connection check + Drive auth subscription (never blocks startup)
  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | null = null;

    const timer = window.setTimeout(() => {
      import('./lib/firebaseClient')
        .then((fb) => {
          if (!active) return;
          void fb.testFirestoreConnection();
          unsubscribe = fb.subscribeDriveAuth((snap) => {
            if (!active) return;
            setIsFirebaseSignedIn(Boolean(snap.user?.emailVerified));
            if (snap.hasDriveToken && snap.user) {
              setDriveStatus('connected');
            } else if (snap.user) {
              setDriveStatus('token-expired');
            } else {
              setDriveStatus('disconnected');
            }
            autoSyncController.notifyAuthChanged();
          });
        })
        .catch(() => {
          // Stay cleanly in offline local mode if Firebase client cannot initialize
        });
    }, 150);

    return () => {
      active = false;
      window.clearTimeout(timer);
      unsubscribe?.();
    };
  }, []);

  // Start persistent automatic cloud synchronization controller (stable single mount)
  useEffect(() => {
    const unsub = autoSyncController.subscribe(setAutoSyncSnapshot);
    void autoSyncController.start({
      getLatestProject: (projectId) => projectsRef.current.find((p) => p.id === projectId),
      onProjectSynced: (syncedProject) => {
        setProjects((prevList) =>
          prevList.map((p) => (p.id === syncedProject.id ? syncedProject : p))
        );
      },
      onProjectConflict: (projectId, remoteUpdatedAt, errorMessage) => {
        setProjects((prevList) =>
          prevList.map((p) => {
            if (p.id !== projectId) return p;
            const flagged: MockupProject = {
              ...p,
              cloudSync: {
                ...(p.cloudSync || {}),
                conflictDetectedAt: Date.now(),
                remoteUpdatedAt,
                lastSyncError: errorMessage,
              },
            };
            void saveProject(flagged, { preserveUpdatedAt: true });
            return flagged;
          })
        );
      },
    });
    return () => {
      unsub();
      autoSyncController.stop();
    };
  }, []);

  const handleToggleSafeMode = useCallback((next: boolean) => {
    setSafeModeFlag(next);
    setSafeMode(next);
  }, []);

  const handleToggleAutoSync = useCallback((enabled: boolean) => {
    autoSyncController.setAutoSyncEnabled(enabled);
  }, []);

  // Progressive startup hydration: load lightweight list, hydrate ONLY active project Blobs,
  // then run non-blocking resumable v2 -> v3 background migration.
  useEffect(() => {
    let mounted = true;
    let migrationTimer: number | null = null;

    (async () => {
      const hydration = await listProjectsWithRecovery();
      if (!mounted) return;
      if (hydration.corruptedRecords.length > 0) {
        setCorruptedRecords(hydration.corruptedRecords);
      }
      if (hydration.storageError) {
        setStorageWarning(hydration.storageError);
      }
      if (hydration.projects.length > 0) {
        const storedActive = getActiveProjectId();
        const target =
          hydration.projects.find((p) => p.id === storedActive) || hydration.projects[0];

        let hydratedTarget = target;
        if (projectHasUnloadedBlobs(target)) {
          const blobRes = await hydrateProjectMediaFromBlobs(target);
          hydratedTarget = blobRes.project;
        }
        if (!mounted) return;

        const mergedList = hydration.projects.map((p) =>
          p.id === hydratedTarget.id ? hydratedTarget : p
        );
        setProjects(mergedList);
        setActiveId(hydratedTarget.id);
        setUrlInput(hydratedTarget.websiteUrl || '');
      } else {
        const initial = createNewProject('Untitled Website Mockup', '');
        const saveRes = await saveProject(initial);
        if (!saveRes.ok && saveRes.error && mounted) {
          setStorageWarning(saveRes.error);
        }
        setActiveProjectId(initial.id);
        setProjects([initial]);
        setActiveId(initial.id);
      }
      setIsStorageReady(true);

      // Non-blocking, resumable v2 -> v3 IndexedDB Blob migration (never blocks startup)
      migrationTimer = window.setTimeout(() => {
        void migrateLegacyIndexedDbProjects();
      }, 1500);
    })();

    return () => {
      mounted = false;
      if (migrationTimer !== null) {
        window.clearTimeout(migrationTimer);
      }
    };
  }, []);

  // Persist active project pointer immediately on switch; ONLY save payload when edited (dirty)
  useEffect(() => {
    if (!isStorageReady || !activeProject) return;
    setActiveProjectId(activeProject.id);

    if (dirtyProjectIdRef.current !== activeProject.id) {
      return;
    }

    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
    }
    const projectToSave = activeProject;
    saveTimerRef.current = window.setTimeout(() => {
      dirtyProjectIdRef.current = null;
      saveProject(projectToSave, { preserveUpdatedAt: true }).then((res) => {
        if (!res.ok && res.error) {
          setStorageWarning(res.error);
        } else {
          setStorageWarning((prev) => (prev && /quota|storage/i.test(prev) ? null : prev));
          // Debounced automatic cloud synchronization (opt-in; no-op when disabled)
          autoSyncController.scheduleProjectSync(projectToSave.id, 'metadata');
        }
      });
    }, 300);

    return () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, [activeProject, isStorageReady]);

  const updateActiveProject = useCallback(
    (updater: (prev: MockupProject) => MockupProject) => {
      dirtyProjectIdRef.current = activeProjectId;
      setProjects((prevList) =>
        prevList.map((p) =>
          p.id === activeProjectId
            ? { ...updater(p), updatedAt: Date.now() }
            : p
        )
      );
    },
    [activeProjectId]
  );

  const handleSetVideoState = useCallback(
    (nextVideoState: VideoProjectState) => {
      updateActiveProject((p) => ({
        ...p,
        videoState: nextVideoState,
      }));
    },
    [updateActiveProject]
  );

  const handleProjectCloudUpdated = useCallback((updatedProject: MockupProject) => {
    setProjects((prevList) =>
      prevList.map((p) => (p.id === updatedProject.id ? updatedProject : p))
    );
    void saveProject(updatedProject, { preserveUpdatedAt: true });
  }, []);

  const handleRestoreCloudProject = useCallback((restoredProject: MockupProject) => {
    setProjects((prevList) => {
      const exists = prevList.some((p) => p.id === restoredProject.id);
      if (exists) {
        return prevList.map((p) => (p.id === restoredProject.id ? restoredProject : p));
      }
      return [restoredProject, ...prevList];
    });
    setActiveId(restoredProject.id);
    setActiveProjectId(restoredProject.id);
    setUrlInput(restoredProject.websiteUrl || '');
    setCaptureError(null);
    setHistoryPast([]);
    setHistoryFuture([]);
    setSelectedDeviceId(null);
    setPanScreenMode(false);
    void saveProject(restoredProject, { preserveUpdatedAt: true });
  }, []);

  const handleToggleCloudVideoStorage = useCallback(
    (enabled: boolean) => {
      updateActiveProject((p) => ({
        ...p,
        cloudSync: {
          ...(p.cloudSync || {}),
          cloudVideoStorageEnabled: enabled,
        },
      }));
    },
    [updateActiveProject]
  );

  const pushHistory = useCallback(() => {
    setHistoryPast((prev) => [
      ...prev.slice(-29),
      {
        templateId: activeProject.templateId,
        devices: cloneDevices(activeProject.devices),
        background: { ...activeProject.background },
      },
    ]);
    setHistoryFuture([]);
  }, [activeProject]);

  const handleUndo = useCallback(() => {
    setHistoryPast((past) => {
      if (past.length === 0) return past;
      const previous = past[past.length - 1];
      setHistoryFuture((future) => [
        {
          templateId: activeProject.templateId,
          devices: cloneDevices(activeProject.devices),
          background: { ...activeProject.background },
        },
        ...future,
      ]);
      updateActiveProject((p) => ({
        ...p,
        templateId: previous.templateId,
        devices: cloneDevices(previous.devices),
        background: { ...previous.background },
      }));
      return past.slice(0, -1);
    });
  }, [activeProject, updateActiveProject]);

  const handleRedo = useCallback(() => {
    setHistoryFuture((future) => {
      if (future.length === 0) return future;
      const next = future[0];
      setHistoryPast((past) => [
        ...past,
        {
          templateId: activeProject.templateId,
          devices: cloneDevices(activeProject.devices),
          background: { ...activeProject.background },
        },
      ]);
      updateActiveProject((p) => ({
        ...p,
        templateId: next.templateId,
        devices: cloneDevices(next.devices),
        background: { ...next.background },
      }));
      return future.slice(1);
    });
  }, [activeProject, updateActiveProject]);

  // Global keyboard shortcuts (Undo/Redo & Arrow nudge)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !isInput) {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y' && !isInput) {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (!isInput && selectedDeviceId && activeProject.devices[selectedDeviceId]?.visible) {
        const step = e.shiftKey ? 10 : 1;
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          pushHistory();
          updateActiveProject((p) => ({
            ...p,
            devices: {
              ...p.devices,
              [selectedDeviceId]: {
                ...p.devices[selectedDeviceId],
                x: p.devices[selectedDeviceId].x - step,
              },
            },
          }));
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          pushHistory();
          updateActiveProject((p) => ({
            ...p,
            devices: {
              ...p.devices,
              [selectedDeviceId]: {
                ...p.devices[selectedDeviceId],
                x: p.devices[selectedDeviceId].x + step,
              },
            },
          }));
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          pushHistory();
          updateActiveProject((p) => ({
            ...p,
            devices: {
              ...p.devices,
              [selectedDeviceId]: {
                ...p.devices[selectedDeviceId],
                y: p.devices[selectedDeviceId].y - step,
              },
            },
          }));
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          pushHistory();
          updateActiveProject((p) => ({
            ...p,
            devices: {
              ...p.devices,
              [selectedDeviceId]: {
                ...p.devices[selectedDeviceId],
                y: p.devices[selectedDeviceId].y + step,
              },
            },
          }));
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleUndo, handleRedo, selectedDeviceId, activeProject, pushHistory, updateActiveProject]);

  const handleCaptureDevices = async (
    targetDevices?: DeviceKind[],
    overrideUrl?: string,
    overrideCaptureMode?: CaptureMode
  ) => {
    const trimmed = (overrideUrl ?? urlInput).trim();
    if (!isValidPublicUrlInput(trimmed)) {
      setCaptureError('Please enter a valid public HTTP or HTTPS website URL (e.g. https://example.com).');
      return;
    }

    const normalizedUrl = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    setUrlInput(normalizedUrl);
    setCaptureError(null);
    setIsCapturing(true);

    // Derive clean project name if still default
    let autoProjectName = activeProject.name;
    if (
      activeProject.name === 'Untitled Website Mockup' ||
      activeProject.name.startsWith('New Project')
    ) {
      try {
        autoProjectName = new URL(normalizedUrl).hostname.replace(/^www\./i, '');
      } catch {
        // Keep current name
      }
    }

    updateActiveProject((p) => ({
      ...p,
      name: autoProjectName,
      websiteUrl: normalizedUrl,
    }));

    captureAbortRef.current?.abort();
    const controller = new AbortController();
    captureAbortRef.current = controller;

    const deviceList: DeviceKind[] = targetDevices || ['desktop', 'laptop', 'tablet', 'smartphone'];
    setCaptureStatuses((prev) => {
      const next = { ...prev };
      for (const d of deviceList) {
        next[d] = { device: d, status: 'pending' };
      }
      return next;
    });

    const effectiveCaptureSettings: CaptureSettings = overrideCaptureMode
      ? {
          ...activeProject.captureSettings,
          captureMode: overrideCaptureMode,
          fullPage: overrideCaptureMode !== 'viewport',
        }
      : activeProject.captureSettings;
    const requestedCaptureMode = resolveEffectiveCaptureMode(effectiveCaptureSettings);

    const applyJobUpdate = (job: BackendCaptureJob) => {
      setCaptureStatuses((prev) => {
        const next = { ...prev };
        for (const d of deviceList) {
          const outcome = job.devices[d];
          if (outcome) {
            next[d] = {
              device: d,
              status: outcome.status,
              captureMode: outcome.captureMode || job.captureMode || requestedCaptureMode,
              resolvedCaptureMode: outcome.resolvedCaptureMode,
              segmentCount: outcome.segmentCount ?? outcome.segments?.length,
              progressText: outcome.progressText,
              width: outcome.width,
              height: outcome.height,
              truncated: outcome.truncated,
              truncationReason: outcome.truncationReason,
              fallbackApplied: outcome.fallbackApplied,
              fallbackReason: outcome.fallbackReason,
              fitWarning: outcome.fitWarning,
              error: outcome.error,
              errorCode: outcome.errorCode,
              durationMs: outcome.durationMs,
            };
          }
        }
        return next;
      });

      const resolvedFullPage = (job.captureMode || requestedCaptureMode) !== 'viewport';
      const newShots: Partial<Record<DeviceKind, ScreenshotAsset>> = {};
      let hasNewShot = false;
      for (const d of deviceList) {
        const outcome = job.devices[d];
        if (outcome?.status === 'completed' && outcome.dataUrl) {
          const outcomeMode = outcome.captureMode || job.captureMode || requestedCaptureMode;
          const isOutcomeFullPage = outcomeMode !== 'viewport';
          hasNewShot = true;
          newShots[d] = {
            device: d,
            dataUrl: outcome.dataUrl,
            segments: outcome.segments,
            source: 'captured',
            websiteUrl: outcome.websiteUrl || job.url,
            captureMode: outcomeMode,
            resolvedCaptureMode: outcome.resolvedCaptureMode || outcomeMode,
            maxSegmentHeight: outcome.maxSegmentHeight || job.maxSegmentHeight || 4000,
            width: outcome.width || outcome.viewport.width,
            height: outcome.height || outcome.viewport.height,
            documentHeight: outcome.documentHeight,
            capturedAt: outcome.capturedAt || Date.now(),
            viewport: outcome.viewport,
            isFullPage: isOutcomeFullPage,
            captureStatus: 'completed',
            truncated: Boolean(outcome.truncated),
            truncationReason: outcome.truncationReason,
            fallbackApplied: Boolean(outcome.fallbackApplied),
            fallbackReason: outcome.fallbackReason,
            fitWarning: outcome.fitWarning,
            tiledCapture: Boolean(outcome.tiledCapture),
          };
        }
      }

      if (hasNewShot) {
        updateActiveProject((p) => ({
          ...p,
          websiteUrl: job.url,
          screenshots: {
            ...p.screenshots,
            ...newShots,
          },
          viewportScreenshots: resolvedFullPage
            ? p.viewportScreenshots
            : { ...(p.viewportScreenshots || {}), ...newShots },
          fullPageScreenshots: resolvedFullPage
            ? { ...(p.fullPageScreenshots || {}), ...newShots }
            : p.fullPageScreenshots,
        }));
      }
    };

    try {
      const finalJob = await runWebsiteCapture(
        normalizedUrl,
        effectiveCaptureSettings,
        targetDevices,
        applyJobUpdate,
        controller.signal
      );

      applyJobUpdate(finalJob);

      if (finalJob.status === 'completed' || finalJob.status === 'partial') {
        // Automatic screenshot backup when opt-in Auto-Sync is enabled (debounced 400ms)
        autoSyncController.scheduleProjectSync(activeProjectId, 'screenshots');
      }

      if (finalJob.status === 'failed') {
        setCaptureError(
          finalJob.error ||
            'Could not capture screenshots for this URL. Try uploading screenshots manually.'
        );
      } else if (finalJob.status === 'partial') {
        const failed = deviceList
          .filter((d) => finalJob.devices[d]?.status === 'failed')
          .map((d) => DEVICE_SPECS[d].label);
        setCaptureError(
          `Captured with partial errors (${failed.join(', ')} failed). You can retry individual devices or upload manually.`
        );
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      const msg =
        err instanceof Error
          ? err.message
          : 'Screenshot backend unavailable. You can still upload screenshots manually.';
      setCaptureError(msg);
      setCaptureStatuses((prev) => {
        const next = { ...prev };
        for (const d of deviceList) {
          if (next[d].status === 'pending' || next[d].status === 'capturing') {
            next[d] = { device: d, status: 'failed', error: msg };
          }
        }
        return next;
      });
    } finally {
      setIsCapturing(false);
    }
  };

  const handleEnsureScreenshotsForVideo = async (url: string): Promise<MockupProject | null> => {
    await handleCaptureDevices(undefined, url, 'fullPageAutoSplit');
    return activeProject;
  };

  const handleUploadScreenshot = (device: DeviceKind, file: File) => {
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setCaptureError(`Unsupported file format (${file.type || 'unknown'}). Please upload PNG, JPEG, or WebP.`);
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => {
      setCaptureError('Failed to read the selected screenshot file.');
    };
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        setCaptureError(null);
        updateActiveProject((p) => {
          const uploadedAsset: ScreenshotAsset = {
            device,
            dataUrl,
            source: 'uploaded',
            width: img.naturalWidth,
            height: img.naturalHeight,
            capturedAt: Date.now(),
          };
          const nextViewport = p.viewportScreenshots ? { ...p.viewportScreenshots } : undefined;
          const nextFullPage = p.fullPageScreenshots ? { ...p.fullPageScreenshots } : undefined;
          if (nextViewport) delete nextViewport[device];
          if (nextFullPage) delete nextFullPage[device];
          return {
            ...p,
            screenshots: {
              ...p.screenshots,
              [device]: uploadedAsset,
            },
            viewportScreenshots: nextViewport,
            fullPageScreenshots: nextFullPage,
          };
        });
        autoSyncController.scheduleProjectSync(activeProjectId, 'screenshots');
      };
      img.onerror = () => {
        setCaptureError('The uploaded image appears corrupted or cannot be decoded.');
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveScreenshot = (device: DeviceKind) => {
    updateActiveProject((p) => {
      const nextShots = { ...p.screenshots };
      delete nextShots[device];
      const nextViewport = p.viewportScreenshots ? { ...p.viewportScreenshots } : undefined;
      if (nextViewport) delete nextViewport[device];
      const nextFullPage = p.fullPageScreenshots ? { ...p.fullPageScreenshots } : undefined;
      if (nextFullPage) delete nextFullPage[device];
      return {
        ...p,
        screenshots: nextShots,
        viewportScreenshots: nextViewport,
        fullPageScreenshots: nextFullPage,
      };
    });
  };

  const handleUpdateDevice = (
    id: DeviceKind,
    patch: Partial<DeviceTransform>,
    recordHistory = true
  ) => {
    if (recordHistory) {
      pushHistory();
    }
    updateActiveProject((p) => ({
      ...p,
      devices: {
        ...p.devices,
        [id]: {
          ...p.devices[id],
          ...patch,
        },
      },
    }));
  };

  const handleSelectTemplate = (templateId: string) => {
    const tpl = TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    pushHistory();

    updateActiveProject((p) => ({
      ...p,
      templateId,
      devices: cloneTemplateDevices(templateId),
      background: tpl.recommendedBackground
        ? { ...p.background, ...tpl.recommendedBackground }
        : p.background,
    }));
    setSelectedDeviceId(null);
    setPanScreenMode(false);
  };

  const handleResetTemplate = () => {
    pushHistory();
    updateActiveProject((p) => ({
      ...p,
      devices: cloneTemplateDevices(p.templateId),
    }));
    setPanScreenMode(false);
  };

  const handleCenterComposition = () => {
    const bounds = computeCompositionBounds(activeProject.devices);
    if (!bounds) return;
    pushHistory();

    const targetCx = STAGE_WIDTH / 2;
    const targetCy = STAGE_HEIGHT / 2;
    const currentCx = bounds.x + bounds.width / 2;
    const currentCy = bounds.y + bounds.height / 2;
    const dx = Math.round(targetCx - currentCx);
    const dy = Math.round(targetCy - currentCy);

    updateActiveProject((p) => {
      const next = cloneDevices(p.devices);
      for (const k of ['desktop', 'laptop', 'tablet', 'smartphone'] as DeviceKind[]) {
        next[k].x = Math.round(next[k].x + dx);
        next[k].y = Math.round(next[k].y + dy);
      }
      return { ...p, devices: next };
    });
  };

  const handleReorderLayer = (
    id: DeviceKind,
    action: 'forward' | 'backward' | 'front' | 'back'
  ) => {
    pushHistory();
    updateActiveProject((p) => {
      const sorted = (Object.values(p.devices) as DeviceTransform[])
        .slice()
        .sort((a, b) => a.zIndex - b.zIndex)
        .map((d) => d.id);

      const idx = sorted.indexOf(id);
      if (idx === -1) return p;

      const reordered = sorted.slice();
      if (action === 'forward' && idx < reordered.length - 1) {
        [reordered[idx], reordered[idx + 1]] = [reordered[idx + 1], reordered[idx]];
      } else if (action === 'backward' && idx > 0) {
        [reordered[idx], reordered[idx - 1]] = [reordered[idx - 1], reordered[idx]];
      } else if (action === 'front') {
        reordered.splice(idx, 1);
        reordered.push(id);
      } else if (action === 'back') {
        reordered.splice(idx, 1);
        reordered.unshift(id);
      }

      const nextDevices = cloneDevices(p.devices);
      reordered.forEach((devId, i) => {
        nextDevices[devId].zIndex = i + 1;
      });
      return { ...p, devices: nextDevices };
    });
  };

  const handleCreateProject = () => {
    const newProj = createNewProject(`Project ${projects.length + 1}`, '');
    setProjects((prev) => [newProj, ...prev]);
    setActiveId(newProj.id);
    setUrlInput('');
    setCaptureError(null);
    setCaptureStatuses(INITIAL_CAPTURE_STATUSES);
    setHistoryPast([]);
    setHistoryFuture([]);
    setSelectedDeviceId(null);
    saveProject(newProj).catch(() => {});
  };

  const handleSwitchProject = (id: string) => {
    const target = projects.find((p) => p.id === id);
    if (!target) return;
    setActiveId(target.id);
    setUrlInput(target.websiteUrl || '');
    setCaptureError(null);
    setCaptureStatuses(INITIAL_CAPTURE_STATUSES);
    setHistoryPast([]);
    setHistoryFuture([]);
    setSelectedDeviceId(null);
    setPanScreenMode(false);

    // Progressive on-demand Blob hydration for the newly selected project
    if (projectHasUnloadedBlobs(target)) {
      void hydrateProjectMediaFromBlobs(target).then(({ project: hydrated }) => {
        setProjects((prev) => prev.map((p) => (p.id === hydrated.id ? hydrated : p)));
      });
    }
  };

  const handleDuplicateProject = async (id: string) => {
    const rawSource = projects.find((p) => p.id === id);
    if (!rawSource) return;
    const source = projectHasUnloadedBlobs(rawSource)
      ? (await hydrateProjectMediaFromBlobs(rawSource)).project
      : rawSource;
    const base = createNewProject(`${source.name} (Copy)`, source.websiteUrl);
    const duplicated: MockupProject = {
      ...source,
      id: base.id,
      name: `${source.name} (Copy)`,
      devices: cloneDevices(source.devices),
      screenshots: { ...source.screenshots },
      viewportScreenshots: source.viewportScreenshots ? { ...source.viewportScreenshots } : undefined,
      fullPageScreenshots: source.fullPageScreenshots ? { ...source.fullPageScreenshots } : undefined,
      background: { ...source.background },
      captureSettings: { ...source.captureSettings },
      exportSettings: { ...source.exportSettings },
      cloudSync: undefined,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    setProjects((prev) => [duplicated, ...prev]);
    setActiveId(duplicated.id);
    setUrlInput(duplicated.websiteUrl);
    saveProject(duplicated).catch(() => {});
  };

  const handleDeleteProject = (id: string) => {
    if (projects.length <= 1) return;
    const remaining = projects.filter((p) => p.id !== id);
    setProjects(remaining);
    deleteProjectById(id).catch(() => {});
    if (activeProjectId === id && remaining[0]) {
      handleSwitchProject(remaining[0].id);
    }
  };

  const getProjectSyncStatus = useCallback(
    (proj: MockupProject): ProjectSyncStatus =>
      computeProjectSyncStatus({
        project: proj,
        queueItems: autoSyncSnapshot.queue,
        isOnline: autoSyncSnapshot.isOnline,
        isSignedIn: isFirebaseSignedIn,
        hasDriveToken: driveStatus === 'connected',
        autoSyncEnabled: autoSyncSnapshot.autoSyncEnabled,
        activeUploadingProjectId: autoSyncSnapshot.activeProjectId,
      }),
    [autoSyncSnapshot, isFirebaseSignedIn, driveStatus]
  );

  const activeSyncStatus = useMemo(
    () => getProjectSyncStatus(activeProject),
    [getProjectSyncStatus, activeProject]
  );
  const pendingSyncCount = autoSyncSnapshot.queue.filter(
    (item) => item.status === 'pending' || item.status === 'running'
  ).length;

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#09090B] text-zinc-100">
      <TopBar
        workspaceMode={workspaceMode}
        onChangeWorkspaceMode={setWorkspaceMode}
        onNewProject={handleCreateProject}
        onOpenProjects={() => setIsProjectsOpen(true)}
        onOpenTemplates={() => {
          setWorkspaceMode('mockup');
          setActiveTab('templates');
        }}
        onOpenExport={() => setIsExportOpen(true)}
        onOpenCloudStorage={() => setIsCloudModalOpen(true)}
        driveStatus={driveStatus}
        activeSyncStatus={activeSyncStatus}
        pendingSyncCount={pendingSyncCount}
      />

      {(safeMode || corruptedRecords.length > 0 || storageWarning) && (
        <div className="shrink-0 px-4 py-2 border-b border-amber-500/30 bg-amber-950/35 text-amber-100 text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {safeMode ? (
              <ShieldCheck className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
            )}
            <span className="truncate">
              {safeMode
                ? 'Safe Mode active — heavy template thumbnail previews are paused while preserving all saved projects.'
                : corruptedRecords.length > 0
                  ? `${corruptedRecords.length} malformed local project record${corruptedRecords.length === 1 ? ' was' : 's were'} isolated so startup stayed safe. Your valid projects are untouched.`
                  : storageWarning}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void exportRecoveryBackupJson()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-amber-400/35 bg-amber-500/15 hover:bg-amber-500/25 text-amber-100 text-[11px] font-medium cursor-pointer"
            >
              <Download className="w-3 h-3" aria-hidden="true" />
              Export Backup
            </button>
            {safeMode ? (
              <button
                type="button"
                onClick={() => handleToggleSafeMode(false)}
                className="px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold cursor-pointer"
              >
                Exit Safe Mode
              </button>
            ) : (
              <button
                type="button"
                aria-label="Dismiss storage notice"
                onClick={() => {
                  setCorruptedRecords([]);
                  setStorageWarning(null);
                }}
                className="p-1 rounded hover:bg-amber-500/20 text-amber-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}

      {workspaceMode === 'video' ? (
        <AppErrorBoundary
          scopeLabel="Creative Video Studio"
          resetButtonLabel="Reset Current Video Timeline"
          onReturnToDashboard={() => setWorkspaceMode('mockup')}
          onEnableSafeMode={() => handleToggleSafeMode(true)}
          onResetWorkspace={() => {
            updateActiveProject((p) => ({
              ...p,
              videoState: undefined,
            }));
          }}
        >
          <Suspense
            fallback={
              <div className="flex-1 flex flex-col items-center justify-center gap-3 bg-[#09090B] text-zinc-400 text-xs">
                <Loader2 className="w-5 h-5 animate-spin text-blue-400" aria-hidden="true" />
                <span>Loading Creative Video Studio &amp; Remotion Engine…</span>
              </div>
            }
          >
            <VideoStudioWorkspace
              project={activeProject}
              projects={projects}
              videoState={activeProject.videoState ?? null}
              urlInput={urlInput}
              isCapturing={isCapturing}
              safeMode={safeMode}
              driveConnected={driveStatus === 'connected'}
              onOpenCloudStorage={() => setIsCloudModalOpen(true)}
              onProjectCloudUpdated={handleProjectCloudUpdated}
              onSelectProject={handleSwitchProject}
              onUrlInputChange={setUrlInput}
              onSetVideoState={handleSetVideoState}
              onEnsureScreenshots={handleEnsureScreenshotsForVideo}
              onReturnToDashboard={() => setWorkspaceMode('mockup')}
              onEnableSafeMode={() => handleToggleSafeMode(true)}
            />
          </Suspense>
        </AppErrorBoundary>
      ) : (
        <AppErrorBoundary
          scopeLabel="Website Mockup Studio"
          onEnableSafeMode={() => handleToggleSafeMode(true)}
        >
          <WorkspaceBar
            projectName={activeProject.name}
            onRenameProject={(name) =>
              updateActiveProject((p) => ({ ...p, name }))
            }
            urlInput={urlInput}
            onUrlInputChange={setUrlInput}
            captureMode={resolveEffectiveCaptureMode(activeProject.captureSettings)}
            onChangeCaptureMode={(captureMode: CaptureMode) =>
              updateActiveProject((p) => ({
                ...p,
                captureSettings: {
                  ...p.captureSettings,
                  captureMode,
                  fullPage: captureMode !== 'viewport',
                },
              }))
            }
            onGenerate={() => handleCaptureDevices()}
            isCapturing={isCapturing}
            captureError={captureError}
            onClearError={() => setCaptureError(null)}
            onSwitchToUpload={() => setActiveTab('screenshots')}
            canUndo={historyPast.length > 0}
            canRedo={historyFuture.length > 0}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onResetTemplate={handleResetTemplate}
          />

          <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
            <LeftSidebar
              activeTab={activeTab}
              onTabChange={setActiveTab}
              urlInput={urlInput}
              onUrlInputChange={setUrlInput}
              captureSettings={activeProject.captureSettings}
              onUpdateCaptureSettings={(captureSettings: CaptureSettings) =>
                updateActiveProject((p) => ({ ...p, captureSettings }))
              }
              captureStatuses={captureStatuses}
              isCapturing={isCapturing}
              onCaptureAll={() => handleCaptureDevices()}
              onRefreshDevice={(device) => handleCaptureDevices([device])}
              screenshots={activeProject.screenshots}
              onInspectScreenshot={(asset) => setInspectingAsset(asset)}
              onUploadScreenshot={handleUploadScreenshot}
              onRemoveScreenshot={handleRemoveScreenshot}
              onFocusDeviceCrop={(device) => {
                setSelectedDeviceId(device);
                setPanScreenMode(true);
              }}
              activeTemplateId={activeProject.templateId}
              onSelectTemplate={handleSelectTemplate}
              devices={activeProject.devices}
              selectedDeviceId={selectedDeviceId}
              onSelectDevice={(id) => {
                setSelectedDeviceId(id);
                setPanScreenMode(false);
              }}
              onToggleDeviceVisibility={(id) =>
                handleUpdateDevice(id, { visible: !activeProject.devices[id].visible }, true)
              }
              onCenterComposition={handleCenterComposition}
              onResetTemplate={handleResetTemplate}
              background={activeProject.background}
              onChangeBackground={(background: BackgroundConfig) => {
                pushHistory();
                updateActiveProject((p) => ({ ...p, background }));
              }}
            />

            <StudioCanvas
              templateId={activeProject.templateId}
              devices={activeProject.devices}
              screenshots={activeProject.screenshots}
              background={activeProject.background}
              selectedDeviceId={selectedDeviceId}
              onSelectDevice={(id) => {
                setSelectedDeviceId(id);
                if (!id) setPanScreenMode(false);
              }}
              onUpdateDevice={handleUpdateDevice}
              onCenterComposition={handleCenterComposition}
              panScreenMode={panScreenMode}
              onTogglePanScreenMode={setPanScreenMode}
              isCapturing={isCapturing}
              captureStatuses={captureStatuses}
            />

            <RightInspector
              devices={activeProject.devices}
              selectedDeviceId={selectedDeviceId}
              onSelectDevice={(id) => {
                setSelectedDeviceId(id);
                setPanScreenMode(false);
              }}
              onUpdateDevice={handleUpdateDevice}
              onReorderLayer={handleReorderLayer}
              onResetDevice={(id) => {
                const defaults = cloneTemplateDevices(activeProject.templateId)[id];
                handleUpdateDevice(id, defaults, true);
              }}
              screenshots={activeProject.screenshots}
              panScreenMode={panScreenMode}
              onTogglePanScreenMode={setPanScreenMode}
            />
          </div>
        </AppErrorBoundary>
      )}

      {isProjectsOpen && (
        <AppErrorBoundary
          scopeLabel="Project Manager"
          onReturnToDashboard={() => setIsProjectsOpen(false)}
          onEnableSafeMode={() => handleToggleSafeMode(true)}
        >
          <Suspense fallback={null}>
            <ProjectsModal
              isOpen={isProjectsOpen}
              onClose={() => setIsProjectsOpen(false)}
              projects={projects}
              activeProjectId={activeProject.id}
              onSelectProject={handleSwitchProject}
              onCreateProject={handleCreateProject}
              onRenameProject={(id, newName) => {
                dirtyProjectIdRef.current = id;
                setProjects((prev) =>
                  prev.map((p) => {
                    if (p.id !== id) return p;
                    const next = { ...p, name: newName, updatedAt: Date.now() };
                    if (id !== activeProject.id) {
                      void saveProject(next);
                    }
                    return next;
                  })
                );
              }}
              onDuplicateProject={handleDuplicateProject}
              onDeleteProject={handleDeleteProject}
              driveConnected={driveStatus === 'connected'}
              onOpenCloudStorage={() => setIsCloudModalOpen(true)}
              getProjectSyncStatus={getProjectSyncStatus}
            />
          </Suspense>
        </AppErrorBoundary>
      )}

      {isExportOpen && (
        <AppErrorBoundary
          scopeLabel="Export Studio"
          onReturnToDashboard={() => setIsExportOpen(false)}
          onEnableSafeMode={() => handleToggleSafeMode(true)}
        >
          <Suspense fallback={null}>
            <ExportModal
              isOpen={isExportOpen}
              onClose={() => setIsExportOpen(false)}
              project={activeProject}
              onUpdateExportSettings={(exportSettings: ExportSettings) =>
                updateActiveProject((p) => ({ ...p, exportSettings }))
              }
              driveConnected={driveStatus === 'connected'}
              onOpenCloudStorage={() => setIsCloudModalOpen(true)}
              onProjectCloudUpdated={handleProjectCloudUpdated}
            />
          </Suspense>
        </AppErrorBoundary>
      )}

      {isCloudModalOpen && (
        <AppErrorBoundary
          scopeLabel="Google Drive & Cloud Storage"
          onReturnToDashboard={() => setIsCloudModalOpen(false)}
          onEnableSafeMode={() => handleToggleSafeMode(true)}
        >
          <Suspense fallback={null}>
            <CloudStorageModal
              isOpen={isCloudModalOpen}
              onClose={() => setIsCloudModalOpen(false)}
              projects={projects}
              activeProject={activeProject}
              autoSyncSnapshot={autoSyncSnapshot}
              onProjectUpdated={handleProjectCloudUpdated}
              onRestoreProject={handleRestoreCloudProject}
              onToggleCloudVideoStorage={handleToggleCloudVideoStorage}
              onToggleAutoSync={handleToggleAutoSync}
            />
          </Suspense>
        </AppErrorBoundary>
      )}

      {inspectingAsset && (
        <Suspense fallback={null}>
          <ScreenshotViewerModal
            asset={inspectingAsset}
            onClose={() => setInspectingAsset(null)}
          />
        </Suspense>
      )}
    </div>
  );
}
