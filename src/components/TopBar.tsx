import { Clapperboard, Cloud, Download, FolderOpen, Layers, Loader2, Monitor, Plus } from 'lucide-react';
import { PROJECT_SYNC_STATUS_LABELS } from '../lib/autoSyncEngine';
import type { ProjectSyncStatus } from '../types/mockup';

export type WorkspaceMode = 'mockup' | 'video';

interface TopBarProps {
  workspaceMode: WorkspaceMode;
  onChangeWorkspaceMode: (mode: WorkspaceMode) => void;
  onNewProject: () => void;
  onOpenProjects: () => void;
  onOpenTemplates: () => void;
  onOpenExport: () => void;
  onOpenCloudStorage: () => void;
  driveStatus?: 'connected' | 'token-expired' | 'disconnected';
  activeSyncStatus?: ProjectSyncStatus;
  pendingSyncCount?: number;
}

export function TopBar({
  workspaceMode,
  onChangeWorkspaceMode,
  onNewProject,
  onOpenProjects,
  onOpenTemplates,
  onOpenExport,
  onOpenCloudStorage,
  driveStatus = 'disconnected',
  activeSyncStatus = 'saved-locally',
  pendingSyncCount = 0,
}: TopBarProps) {
  const statusLabel = PROJECT_SYNC_STATUS_LABELS[activeSyncStatus];
  const buttonStyle =
    activeSyncStatus === 'uploading'
      ? 'border-blue-500/40 bg-blue-950/35 text-blue-200 hover:bg-blue-950/55'
      : activeSyncStatus === 'sync-failed'
        ? 'border-red-500/40 bg-red-950/35 text-red-200 hover:bg-red-950/55'
        : activeSyncStatus === 'auth-required' || driveStatus === 'token-expired'
          ? 'border-amber-500/40 bg-amber-950/30 text-amber-200 hover:bg-amber-950/50'
          : activeSyncStatus === 'synced' || driveStatus === 'connected'
            ? 'border-emerald-500/35 bg-emerald-950/30 text-emerald-200 hover:bg-emerald-950/50'
            : 'border-zinc-800 bg-zinc-900/70 text-zinc-300 hover:text-white hover:border-zinc-700';

  const dotColor =
    activeSyncStatus === 'uploading'
      ? 'bg-blue-400'
      : activeSyncStatus === 'sync-failed'
        ? 'bg-red-400'
        : activeSyncStatus === 'auth-required' ||
            activeSyncStatus === 'pending-sync' ||
            driveStatus === 'token-expired'
          ? 'bg-amber-400'
          : activeSyncStatus === 'synced' || driveStatus === 'connected'
            ? 'bg-emerald-400'
            : 'bg-zinc-500';

  return (
    <header className="h-14 shrink-0 border-b border-zinc-800/90 bg-[#0C0C0F] px-3 sm:px-5 flex items-center justify-between gap-3 sm:gap-6">
      {/* Zone 1: Brand wordmark + Workspace switcher */}
      <div className="flex items-center gap-3 sm:gap-5 min-w-0">
        <a
          href="#workspace"
          onClick={(e) => {
            e.preventDefault();
          }}
          className="font-display text-base sm:text-[17px] font-semibold tracking-tight text-zinc-100 whitespace-nowrap shrink-0"
        >
          Mockup Studio
        </a>

        <div
          className="inline-flex items-center rounded-lg border border-zinc-800 bg-[#141418] p-0.5"
          role="tablist"
          aria-label="Studio Workspace Mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={workspaceMode === 'mockup'}
            onClick={() => onChangeWorkspaceMode('mockup')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              workspaceMode === 'mockup'
                ? 'bg-zinc-800 text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Mockup Studio</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={workspaceMode === 'video'}
            onClick={() => onChangeWorkspaceMode('video')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              workspaceMode === 'video'
                ? 'bg-blue-600 text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Clapperboard className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Video Studio</span>
          </button>
        </div>
      </div>

      {/* Zone 2: Clean single-line navigation links */}
      <nav className="flex items-center gap-3 sm:gap-5 text-sm font-medium text-zinc-400" aria-label="Primary Navigation">
        <button
          type="button"
          onClick={onNewProject}
          aria-label="New Project"
          className="inline-flex items-center gap-1.5 text-zinc-300 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4 text-zinc-400" aria-hidden="true" />
          <span className="hidden md:inline">New Project</span>
        </button>
        <button
          type="button"
          onClick={onOpenProjects}
          aria-label="My Projects"
          className="inline-flex items-center gap-1.5 text-zinc-300 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <FolderOpen className="w-4 h-4 text-zinc-400" aria-hidden="true" />
          <span className="hidden md:inline">My Projects</span>
        </button>
        {workspaceMode === 'mockup' && (
          <button
            type="button"
            onClick={onOpenTemplates}
            aria-label="Templates"
            className="inline-flex items-center gap-1.5 text-zinc-300 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Layers className="w-4 h-4 text-zinc-400" aria-hidden="true" />
            <span className="hidden md:inline">Templates</span>
          </button>
        )}
        <button
          type="button"
          onClick={onOpenCloudStorage}
          aria-label={`Google Drive Storage — ${statusLabel}`}
          title={`Storage & Sync: ${statusLabel}`}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${buttonStyle}`}
        >
          {activeSyncStatus === 'uploading' ? (
            <Loader2 className="w-3 h-3 animate-spin text-blue-400 shrink-0" aria-hidden="true" />
          ) : (
            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotColor}`} aria-hidden="true" />
          )}
          <Cloud className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">
            {activeSyncStatus === 'uploading'
              ? 'Uploading…'
              : activeSyncStatus === 'auth-required'
                ? 'Auth required'
                : activeSyncStatus === 'sync-failed'
                  ? 'Sync failed'
                  : activeSyncStatus === 'offline'
                    ? 'Offline'
                    : pendingSyncCount > 0
                      ? `Drive (${pendingSyncCount})`
                      : 'Google Drive'}
          </span>
        </button>
      </nav>

      {/* Zone 3: Single primary CTA */}
      <div className="shrink-0">
        <button
          type="button"
          onClick={onOpenExport}
          className="inline-flex items-center gap-2 px-3 sm:px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          Export
        </button>
      </div>
    </header>
  );
}
